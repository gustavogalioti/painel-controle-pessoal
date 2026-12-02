// Integração da Toqi: credencial, escopos, auditoria sem conteúdo, idempotência,
// escrita com verificação de versão, feed de novidades e agenda (Google simulado).
import assert from "node:assert/strict";
import { makeToqiHandler } from "./toqi.js";
import { createToken, revokeToken, _resetTablesFlagForTests, kvMutate } from "./_toqi-lib.js";
import { kvCasWrite } from "./_kv-cas.js";

// ───────────── banco falso (só os comandos SQL que o código usa) ─────────────
function makeDb() {
  const db = { kv: new Map(), tokens: [], audit: [], idem: new Map(), cursors: new Map(), hooks: {} };
  const sql = async (strings, ...v) => {
    const q = strings.join("?").replace(/\s+/g, " ").trim();
    const has = (s) => q.includes(s);
    if (has("CREATE TABLE") || has("CREATE INDEX")) return [];
    if (db.hooks.beforeQuery) await db.hooks.beforeQuery(q, v);

    // sync_kv
    if (q.startsWith("SELECT value, updated_at FROM sync_kv")) { const r = db.kv.get(v[0]); return r ? [{ value: r.value, updated_at: r.updated_at }] : []; }
    if (q.startsWith("SELECT value FROM sync_kv")) { const r = db.kv.get(v[0]); return r ? [{ value: r.value }] : []; }
    if (q.startsWith("INSERT INTO sync_kv") && has("DO NOTHING")) {
      if (db.kv.has(v[0])) return [];
      db.kv.set(v[0], { value: v[1], updated_at: v[2] }); return [{ key: v[0] }];
    }
    if (q.startsWith("INSERT INTO sync_kv") && has("DO UPDATE")) { db.kv.set(v[0], { value: v[1], updated_at: v[2] }); return []; }
    if (q.startsWith("UPDATE sync_kv") && has("updated_at IS NULL")) {
      const r = db.kv.get(v[2]); if (!r || r.updated_at != null) return [];
      db.kv.set(v[2], { value: v[0], updated_at: v[1] }); return [{ key: v[2] }];
    }
    if (q.startsWith("UPDATE sync_kv")) {
      const r = db.kv.get(v[2]); if (!r || r.updated_at !== v[3]) return [];
      db.kv.set(v[2], { value: v[0], updated_at: v[1] }); return [{ key: v[2] }];
    }
    // tokens
    if (q.startsWith("INSERT INTO integration_tokens")) { db.tokens.push({ id: v[0], name: v[1], token_hash: v[2], scopes: v[3], created_at: v[4], expires_at: v[5], revoked_at: null, last_used_at: null }); return []; }
    if (q.startsWith("SELECT id, name, scopes, expires_at, revoked_at")) return db.tokens.filter((t) => t.token_hash === v[0]);
    if (q.startsWith("UPDATE integration_tokens SET last_used_at")) { const t = db.tokens.find((x) => x.id === v[1]); if (t) t.last_used_at = v[0]; return []; }
    if (q.startsWith("UPDATE integration_tokens SET revoked_at")) { const t = db.tokens.find((x) => x.id === v[1] && !x.revoked_at); if (!t) return []; t.revoked_at = v[0]; return [{ id: t.id }]; }
    // audit
    if (q.startsWith("INSERT INTO integration_audit")) { db.audit.push({ ts: v[0], token_id: v[1], request_id: v[2], kind: v[3], action: v[4], entity: v[5], entity_id: v[6], result: v[7], detail: v[8] }); return []; }
    if (q.startsWith("SELECT COUNT(*) AS n FROM integration_audit")) return [{ n: db.audit.filter((a) => a.token_id === v[0] && a.kind === v[1] && a.ts > v[2]).length }];
    if (q.startsWith("DELETE FROM integration_audit") || (q.startsWith("DELETE FROM integration_idem") && has("created_at <"))) return [];
    // idempotência
    if (q.startsWith("INSERT INTO integration_idem")) {
      const k = v[0] + "|" + v[1]; if (db.idem.has(k)) return [];
      db.idem.set(k, { action: v[2], status: 0, response: null, created_at: v[3] }); return [{ idem_key: v[1] }];
    }
    if (q.startsWith("SELECT action, status, response, created_at FROM integration_idem")) { const r = db.idem.get(v[0] + "|" + v[1]); return r ? [r] : []; }
    if (q.startsWith("UPDATE integration_idem SET status")) { const r = db.idem.get(v[2] + "|" + v[3]); if (r) { r.status = v[0]; r.response = v[1]; } return []; }
    if (q.startsWith("DELETE FROM integration_idem")) { const k = v[0] + "|" + v[1]; const r = db.idem.get(k); if (r && r.status === 0) db.idem.delete(k); return []; }
    // cursores
    if (q.startsWith("SELECT committed, committed_cursor FROM integration_cursors")) { const r = db.cursors.get(v[0] + "|" + v[1]); return r ? [r] : []; }
    if (q.startsWith("INSERT INTO integration_cursors")) {
      const k = v[0] + "|" + v[1]; const r = db.cursors.get(k) || { committed: v[2], committed_cursor: v[3] };
      db.cursors.set(k, { ...r, pending: v[4], pending_cursor: v[5] }); return [];
    }
    if (q.startsWith("SELECT pending, pending_cursor, committed_cursor FROM integration_cursors")) { const r = db.cursors.get(v[0] + "|" + v[1]); return r ? [r] : []; }
    if (q.startsWith("UPDATE integration_cursors SET committed=pending")) {
      const r = db.cursors.get(v[1] + "|" + v[2]); if (r && r.pending_cursor === v[3]) { r.committed = r.pending; r.committed_cursor = r.pending_cursor; r.pending = null; r.pending_cursor = null; } return [];
    }
    throw new Error("SQL não previsto no teste: " + q.slice(0, 90));
  };
  db.sql = sql;
  let tick = Date.now();
  db.setList = (key, list) => db.kv.set(key, { value: JSON.stringify(list), updated_at: new Date(++tick + 1e6).toISOString() }); // sempre crescente (o painel real também usa nextTimestamp)
  db.getList = (key) => (db.kv.has(key) ? JSON.parse(db.kv.get(key).value) : null);
  return db;
}

// ───────────── Google falso ─────────────
function makeGoogle() {
  const g = { events: new Map(), calls: [], connected: true, failNext: null, seq: 1 };
  g.fn = async (method, path = "", { body, params } = {}) => {
    if (!g.connected) return null;
    g.calls.push({ method, path, body, params });
    if (g.failNext) { const status = g.failNext; g.failNext = null; return { status, data: {} }; }
    const id = decodeURIComponent(path.replace(/^\//, ""));
    if (method === "GET" && !id) return { status: 200, data: { items: [...g.events.values()] } };
    if (method === "GET") { const e = g.events.get(id); return e ? { status: 200, data: e } : { status: 404, data: {} }; }
    if (method === "POST") { const e = { id: "gid" + g.seq++, ...body }; g.events.set(e.id, e); return { status: 200, data: e }; }
    if (method === "PATCH") { const e = g.events.get(id); if (!e) return { status: 404, data: {} }; Object.assign(e, body); return { status: 200, data: e }; }
    if (method === "DELETE") { if (!g.events.has(id)) return { status: 410, data: {} }; g.events.delete(id); return { status: 204, data: null }; }
    return { status: 400, data: {} };
  };
  return g;
}

const db = makeDb();
const google = makeGoogle();
const handler = makeToqiHandler({ getSql: () => db.sql, getGcal: () => google.fn });
_resetTablesFlagForTests();

let ipCounter = 1;
async function call(token, method, action, { query = {}, body, idem, ip } = {}) {
  const qs = new URLSearchParams({ action, ...query }).toString();
  const headers = { "x-forwarded-for": ip || `10.0.0.${ipCounter}` };
  if (token) headers.authorization = "Bearer " + token;
  if (idem) headers["idempotency-key"] = idem;
  if (body !== undefined) headers["content-type"] = "application/json";
  const res = await handler(new Request("https://painel.test/api/toqi?" + qs, { method, headers, body: body !== undefined ? JSON.stringify(body) : undefined }));
  return { status: res.status, json: await res.json(), headers: res.headers };
}
const post = (t, a, body, idem) => call(t, "POST", a, { body, idem });
const get = (t, a, query) => call(t, "GET", a, { query });

const ALL = ["diary:read", "diary:append", "tasks:read", "tasks:write", "agenda:read", "agenda:write"];
let full = (await createToken(db.sql, { name: "Toqi", scopes: ALL })).token;
const readOnly = (await createToken(db.sql, { name: "leitura", scopes: ["diary:read", "tasks:read", "agenda:read"] })).token;

// ───────────── 1. autenticação, escopo, revogação ─────────────
{
  assert.equal((await get(null, "diary_list")).status, 401, "sem token");
  assert.equal((await get("tq_errado", "diary_list")).status, 401, "token inválido");
  assert.equal((await get("segredo-do-gpt", "diary_list")).status, 401, "chave de outro formato nunca vale");
  assert.equal((await get(full, "diary_list")).status, 200);
  assert.equal((await post(readOnly, "diary_append", { text: "x" }, "idem-ro-0001")).status, 403, "token só de leitura não escreve");
  assert.equal((await call(full, "GET", "diary_append")).status, 405, "método errado");
  assert.equal((await get(full, "nao_existe")).status, 404);

  const temp = await createToken(db.sql, { name: "temp", scopes: ["diary:read"] });
  assert.equal((await get(temp.token, "diary_list")).status, 200);
  await revokeToken(db.sql, temp.id);
  assert.equal((await get(temp.token, "diary_list")).status, 401, "revogação vale na hora");

  const expired = await createToken(db.sql, { name: "exp", scopes: ["diary:read"], expiresAt: new Date(Date.now() - 1000).toISOString() });
  assert.equal((await get(expired.token, "diary_list")).status, 401, "token vencido");
  // o banco só guarda hash
  assert.ok(!JSON.stringify(db.tokens).includes(full), "token em claro nunca é gravado");
}
console.log("autenticação/escopos/revogação: OK");

// bloqueio por tentativas erradas (5 / 10 min / IP)
{
  for (let i = 0; i < 5; i++) await call("tq_x" + i, "GET", "diary_list", { ip: "9.9.9.9" });
  const r = await call(full, "GET", "diary_list", { ip: "9.9.9.9" });
  assert.equal(r.status, 429, "IP com muitas falhas fica bloqueado");
}
console.log("limite de tentativas por IP: OK");

// ───────────── 2. diário: só acrescenta; leitura completa e paginada ─────────────
const SEGREDO = "SEGREDO-DO-DIARIO-123";
{
  db.setList("diary_v1", Array.from({ length: 5 }, (_, i) => ({ id: 1000 + i, text: "entrada " + i, mood: "🙂", date: `2026-11-0${i + 1}T10:00:00.000Z` })));
  const r1 = await post(full, "diary_append", { text: SEGREDO, mood: "bom", tag: "toqi" }, "idem-diario-001");
  assert.equal(r1.status, 201);
  assert.equal(r1.json.item.by, "toqi");
  const r2 = await post(full, "diary_append", { text: SEGREDO, mood: "bom", tag: "toqi" }, "idem-diario-001");
  assert.equal(r2.headers.get("idempotent-replay"), "true", "mesma chave = replay");
  assert.equal(r2.json.item.id, r1.json.item.id);
  assert.equal(db.getList("diary_v1").length, 6, "retry não duplica");
  assert.equal((await post(full, "diary_append", { text: "x" })).json.error, "idempotency_key_required", "sem chave de idempotência, recusa");
  assert.equal((await post(full, "diary_append", { text: "" }, "idem-diario-002")).status, 400);
  assert.equal((await post(full, "task_create", { text: "x" }, "idem-diario-001")).status, 422, "chave reaproveitada em outra ação");

  const page = await get(full, "diary_list", { limit: "4" });
  assert.equal(page.json.total, 6);
  assert.equal(page.json.items.length, 4);
  assert.equal(page.json.next_offset, 4);
  assert.equal(page.json.items[0].text, SEGREDO, "leitura devolve o texto inteiro");
  const rest = await get(full, "diary_list", { limit: "4", offset: "4" });
  assert.equal(rest.json.items.length, 2);
  assert.equal(rest.json.next_offset, null);
  assert.equal((await get(full, "diary_list", { q: "entrada 3" })).json.total, 1);
  assert.equal((await get(full, "diary_list", { from: "2026-11-04", to: "2026-11-05" })).json.items.filter((e) => e.by !== "toqi").length, 2);

  // não existe como editar ou apagar diário
  assert.equal((await post(full, "diary_delete", {}, "idem-diario-003")).status, 404);
}
console.log("diário (ler tudo, acrescentar, idempotência): OK");

// ───────────── 3. tarefas ─────────────
let taskId;
{
  db.setList("tasks_v1", []);
  const c = await post(full, "task_create", { text: "Comprar café", prio: "alta" }, "idem-task-0001");
  assert.equal(c.status, 201);
  taskId = c.json.item.id;
  assert.equal(db.getList("tasks_v1")[0].inbox, true, "sem tag/prazo → Caixa de Entrada");

  const u = await post(full, "task_update", { id: taskId, fields: { tags: ["casa"], status: "doing" } }, "idem-task-0002");
  assert.equal(u.status, 200);
  const stored = db.getList("tasks_v1")[0];
  assert.equal(stored.inbox, undefined, "classificada sai da Caixa de Entrada");
  assert.equal(stored.status, "doing");
  assert.equal((await post(full, "task_update", { id: taskId, fields: { id: 5 } }, "idem-task-0003")).status, 400, "campos fora da lista são recusados");
  assert.equal((await post(full, "task_update", { id: taskId, fields: { status: "xyz" } }, "idem-task-0004")).status, 400);

  const p = await post(full, "task_progress", { id: taskId, text: "Fui ao mercado" }, "idem-task-0005");
  assert.equal(p.json.item.updates.length, 1);
  assert.equal(p.json.item.updates[0].by, "toqi");

  // o item mudou desde a leitura da Toqi → 409 e nada é gravado
  const stale = (await get(full, "tasks_list")).json.items[0].hash;
  db.setList("tasks_v1", db.getList("tasks_v1").map((t) => ({ ...t, text: "Comprar café e pão" }))); // você editou no painel
  const c409 = await post(full, "task_update", { id: taskId, expected_hash: stale, fields: { prio: "baixa" } }, "idem-task-0006");
  assert.equal(c409.status, 409);
  assert.equal(c409.json.error, "item_changed");
  assert.equal(db.getList("tasks_v1")[0].text, "Comprar café e pão");
  assert.equal(db.getList("tasks_v1")[0].prio, "alta", "alteração conflitante não foi aplicada");
  // falha não "queima" a chave: pode repetir depois de reler
  const okAgain = await post(full, "task_update", { id: taskId, fields: { prio: "baixa" } }, "idem-task-0006");
  assert.equal(okAgain.status, 200);

  const done = await post(full, "task_complete", { id: taskId }, "idem-task-0007");
  assert.equal(done.json.item.status, "done");
  assert.equal((await post(full, "task_complete", { id: 424242 }, "idem-task-0008")).status, 404);
}
console.log("tarefas (criar, atualizar, avanço, conflito, concluir): OK");

// ───────────── 4. alterações simultâneas: nada se perde ─────────────
{
  db.setList("tasks_v1", []);
  // a cada leitura da Toqi, "o painel" grava outra tarefa no meio → CAS falha e refaz
  let injected = 0;
  db.hooks.beforeQuery = async (q) => {
    if (q.startsWith("UPDATE sync_kv") && injected < 2) {
      injected++;
      const cur = db.getList("tasks_v1");
      db.setList("tasks_v1", [{ id: 900 + injected, text: "do painel " + injected, status: "todo" }, ...cur]);
    }
  };
  const r = await post(full, "task_create", { text: "da Toqi" }, "idem-conc-0001");
  db.hooks.beforeQuery = null;
  assert.equal(r.status, 201);
  const texts = db.getList("tasks_v1").map((t) => t.text).sort();
  assert.deepEqual(texts, ["da Toqi", "do painel 1", "do painel 2"], "o que o painel gravou no meio foi preservado");

  // CAS direto: gravação com versão velha é recusada
  const first = await kvCasWrite(db.sql, "k_cas", "[1]", null);
  assert.ok(first.ok);
  assert.equal((await kvCasWrite(db.sql, "k_cas", "[2]", null)).ok, false, "chave já existe");
  assert.equal((await kvCasWrite(db.sql, "k_cas", "[2]", "versao-velha")).ok, false);
  assert.ok((await kvCasWrite(db.sql, "k_cas", "[2]", first.updatedAt)).ok);

  // coleção corrompida nunca é sobrescrita
  db.kv.set("tasks_v1", { value: "{lixo", updated_at: "2026-01-01T00:00:00.000Z" });
  const bad = await post(full, "task_create", { text: "x" }, "idem-conc-0002");
  assert.equal(bad.status, 500);
  assert.equal(db.kv.get("tasks_v1").value, "{lixo", "valor ilegível não é sobrescrito");
  db.setList("tasks_v1", []);

  // disputa que nunca acaba → erro claro (503), sem gravar
  db.hooks.beforeQuery = async (q) => { if (q.startsWith("UPDATE sync_kv")) db.setList("tasks_v1", [{ id: 5, text: "do painel" }]); };
  await assert.rejects(kvMutate(db.sql, "tasks_v1", (l) => ({ list: [...l, { id: 6 }], result: 1 }), 2), (e) => e.code === "write_conflict" && e.status === 503);
  db.hooks.beforeQuery = null;
  assert.deepEqual(db.getList("tasks_v1"), [{ id: 5, text: "do painel" }]);
}
console.log("escritas próximas no tempo / versão / coleção corrompida: OK");

// ───────────── 5. agenda + Google ─────────────
{
  full = (await createToken(db.sql, { name: "Toqi-2", scopes: ALL })).token; // token novo: o limite de escritas por minuto é por token
  db.setList("events_v1", []);
  const c = await post(full, "agenda_create", { title: "Dentista", date: "2026-12-10", time: "14:30", local: "Centro" }, "idem-ag-0001");
  assert.equal(c.status, 201);
  assert.equal(c.json.google, "synced");
  const evId = c.json.item.id;
  const gid = db.getList("events_v1")[0].googleId;
  assert.ok(gid, "id do Google fica gravado no item local");
  assert.equal(google.events.get(gid).start.dateTime, "2026-12-10T14:30:00");
  assert.equal(google.events.get(gid).end.dateTime, "2026-12-10T15:30:00");

  const dup = await post(full, "agenda_create", { title: "dentista", date: "2026-12-10", time: "14:30" }, "idem-ag-0002");
  assert.equal(dup.json.deduplicated, true, "duplicata exata não cria outro");
  assert.equal(google.events.size, 1);

  // Google com falha ao criar: salva local e AVISA (não esconde)
  google.failNext = 500;
  const f = await post(full, "agenda_create", { title: "Sem Google", date: "2026-12-11" }, "idem-ag-0003");
  assert.equal(f.status, 201);
  assert.equal(f.json.google, "failed");

  // alterar: pede confirmação antes; nada muda sem ela
  const before = google.events.get(gid).start.dateTime;
  const need = await post(full, "agenda_update", { id: evId, fields: { time: "16:00" } }, "idem-ag-0004");
  assert.equal(need.status, 409);
  assert.equal(need.json.error, "confirmation_required");
  assert.equal(need.json.preview.after.time, "16:00");
  assert.equal(google.events.get(gid).start.dateTime, before, "sem confirm nada foi alterado");

  // convidados: aviso "all" e contagem
  google.events.get(gid).attendees = [{ email: "a@x" }, { email: "b@x" }, { email: "eu@x", self: true }];
  const up = await post(full, "agenda_update", { id: evId, confirm: true, fields: { time: "16:00", notes: "levar exames" } }, "idem-ag-0004");
  assert.equal(up.status, 200);
  assert.equal(up.json.guests_notified, 2);
  const patch = google.calls.filter((x) => x.method === "PATCH").at(-1);
  assert.equal(patch.params.sendUpdates, "all", "convidados são avisados");
  assert.equal(google.events.get(gid).start.dateTime, "2026-12-10T16:00:00");
  assert.equal(google.events.get(gid).end.dateTime, "2026-12-10T17:00:00", "preserva a duração de 1h");
  assert.equal(db.getList("events_v1")[0].time, "16:00", "espelho local acompanha");

  // Google recusa → o local NÃO muda (não ficam divergentes)
  google.failNext = 500;
  const fail = await post(full, "agenda_update", { id: evId, confirm: true, fields: { title: "Outro título" } }, "idem-ag-0005");
  assert.equal(fail.status, 502);
  assert.equal(db.getList("events_v1")[0].title, "Dentista");

  // cancelar: exige confirmação; vai pro Google com aviso e para a lixeira
  assert.equal((await post(full, "agenda_cancel", { id: evId }, "idem-ag-0006")).json.error, "confirmation_required");
  assert.equal(google.events.has(gid), true);
  const cancel = await post(full, "agenda_cancel", { id: evId, confirm: true }, "idem-ag-0006");
  assert.equal(cancel.status, 200);
  assert.equal(cancel.json.guests_notified, 2);
  assert.equal(google.events.has(gid), false, "removido no Google");
  assert.equal(db.getList("events_v1").some((e) => e.id === evId), false, "removido da agenda local");
  assert.equal(db.getList("events_v1_trash_v1")[0].title, "Dentista", "cópia fica na lixeira");
  assert.equal(db.getList("events_v1_trash_v1")[0].deletedBy, "toqi");
  // replay do cancelamento não faz nada de novo
  const calls = google.calls.length;
  const rep = await post(full, "agenda_cancel", { id: evId, confirm: true }, "idem-ag-0006");
  assert.equal(rep.headers.get("idempotent-replay"), "true");
  assert.equal(google.calls.length, calls);

  // Outlook é só leitura
  db.setList("events_v1", [{ id: 77, title: "Reunião Outlook", date: "2026-12-12", outlookId: "o1", outlookAccount: "corporate" }]);
  assert.equal((await post(full, "agenda_cancel", { id: 77, confirm: true }, "idem-ag-0007")).json.error, "outlook_read_only");

  // evento só do Google (sem cópia local) pode ser cancelado pelo id "g_…"
  google.events.set("solo1", { id: "solo1", summary: "Só no Google", start: { dateTime: "2026-12-13T09:00:00-03:00" }, end: { dateTime: "2026-12-13T10:00:00-03:00" } });
  const solo = await post(full, "agenda_cancel", { id: "g_solo1", confirm: true }, "idem-ag-0008");
  assert.equal(solo.status, 200);
  assert.equal(google.events.has("solo1"), false);

  // recorrente: precisa dizer instância ou série; alterar a série não é permitido
  google.events.set("rec_20261215", { id: "rec_20261215", recurringEventId: "rec", summary: "Pilates", start: { dateTime: "2026-12-15T07:00:00-03:00" }, end: { dateTime: "2026-12-15T08:00:00-03:00" } });
  google.events.set("rec", { id: "rec", summary: "Pilates", start: { dateTime: "2026-12-01T07:00:00-03:00" }, end: { dateTime: "2026-12-01T08:00:00-03:00" } });
  assert.equal((await post(full, "agenda_cancel", { id: "g_rec_20261215", confirm: true }, "idem-ag-0009")).json.error, "recurrence_scope_required");
  assert.equal((await post(full, "agenda_update", { id: "g_rec_20261215", confirm: true, fields: { time: "08:00" }, recurrence_scope: "series" }, "idem-ag-0010")).json.error, "series_update_not_supported");
  const one = await post(full, "agenda_cancel", { id: "g_rec_20261215", confirm: true, recurrence_scope: "instance" }, "idem-ag-0011");
  assert.equal(one.status, 200);
  assert.equal(google.events.has("rec_20261215"), false);
  assert.equal(google.events.has("rec"), true, "a série continua");
  const all = await post(full, "agenda_cancel", { id: "g_rec_20261215", confirm: true, recurrence_scope: "series" }, "idem-ag-0012");
  assert.equal(all.status, 404, "instância já cancelada: não existe mais");

  // Google desconectado: criar salva local e avisa
  google.connected = false;
  const nc = await post(full, "agenda_create", { title: "Offline", date: "2026-12-20" }, "idem-ag-0013");
  assert.equal(nc.json.google, "not_connected");
  google.connected = true;
}
console.log("agenda (Google primeiro, convidados, recorrência, lixeira, Outlook): OK");

// ───────────── 6. feed de novidades ─────────────
{
  full = (await createToken(db.sql, { name: "Toqi-3", scopes: ALL })).token;
  db.setList("diary_v1", [{ id: 1, text: "um", date: "2026-11-01T10:00:00.000Z" }, { id: 2, text: "dois", date: "2026-11-02T10:00:00.000Z" }]);
  const first = await get(full, "changes", { source: "diary" });
  assert.equal(first.json.initial, true);
  assert.equal((await post(full, "changes_ack", { source: "diary", cursor: first.json.cursor })).status, 200);

  // você edita o texto de um, cria outro e apaga um
  db.setList("diary_v1", [{ id: 3, text: "três", date: "2026-11-03T10:00:00.000Z" }, { id: 2, text: "dois, com um parágrafo novo bem depois do começo do texto", date: "2026-11-02T10:00:00.000Z" }]);
  const ch = await get(full, "changes", { source: "diary" });
  assert.deepEqual(ch.json.created.map((x) => x.id), [3]);
  assert.deepEqual(ch.json.updated.map((x) => x.id), [2], "edição no meio do texto é detectada");
  assert.deepEqual(ch.json.deleted, [{ id: 1 }]);

  // sem confirmar, a mesma novidade volta (nada se perde)
  const again = await get(full, "changes", { source: "diary" });
  assert.deepEqual(again.json.created.map((x) => x.id), [3]);
  assert.equal((await post(full, "changes_ack", { source: "diary", cursor: "cursor-falso" })).status, 409);
  assert.equal((await post(full, "changes_ack", { source: "diary", cursor: again.json.cursor })).status, 200);
  assert.equal((await post(full, "changes_ack", { source: "diary", cursor: again.json.cursor })).json.already, true, "ack repetido é inofensivo");
  const quiet = await get(full, "changes", { source: "diary" });
  assert.equal(quiet.json.created.length + quiet.json.updated.length + quiet.json.deleted.length, 0);

  // escopo: token sem tasks:read não vê changes de tarefas
  assert.equal((await get((await createToken(db.sql, { name: "d", scopes: ["diary:read"] })).token, "changes", { source: "tasks" })).status, 403);
  assert.equal((await get(full, "changes", { source: "outra" })).status, 400);
}
console.log("novidades (criado/alterado/apagado, cursor, ack): OK");

// ───────────── 7. auditoria: sem conteúdo ─────────────
{
  const dump = JSON.stringify(db.audit);
  assert.ok(db.audit.length > 20, "ações foram registradas");
  assert.ok(!dump.includes(SEGREDO), "texto do diário não aparece na auditoria");
  assert.ok(!dump.includes("Dentista") && !dump.includes("Comprar café") && !dump.includes("Fui ao mercado"), "títulos/textos não aparecem na auditoria");
  assert.ok(!dump.includes(full), "token não aparece na auditoria");
  const diaryAdd = db.audit.find((a) => a.action === "diary_append" && a.result === "ok");
  assert.ok(diaryAdd.token_id && diaryAdd.request_id && diaryAdd.entity === "diary" && diaryAdd.entity_id);
  assert.deepEqual(JSON.parse(diaryAdd.detail).fields.sort(), ["mood", "tag", "text"], "só nomes de campos");
  assert.equal(JSON.parse(diaryAdd.detail).lengths.text, SEGREDO.length, "e tamanhos");
}
console.log("auditoria sem conteúdo sensível: OK");

// ───────────── 8. limite de escritas por minuto ─────────────
{
  const t = (await createToken(db.sql, { name: "rl", scopes: ["diary:append"] })).token;
  let last;
  for (let i = 0; i < 31; i++) last = await post(t, "diary_append", { text: "n" + i }, "idem-rl-" + String(i).padStart(4, "0"));
  assert.equal(last.status, 429, "31ª escrita no minuto é limitada");
}
console.log("limite de taxa por token: OK");

console.log("_toqi.test.mjs: todos os testes passaram");
