// Integração da Toqi: credencial, escopos, auditoria sem conteúdo, idempotência,
// escrita com verificação de versão, feed de novidades e agenda (Google simulado).
import assert from "node:assert/strict";
import { makeToqiHandler } from "./toqi.js";
import { createToken, revokeToken, _resetTablesFlagForTests, kvMutate } from "./_toqi-lib.js";
import { kvCasWrite } from "./_kv-cas.js";
import { makeDb, makeGoogle } from "./_fake-env.mjs";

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
  assert.equal(all.json.already_gone, true, "instância já cancelada: cancelar de novo (confirmado) é sucesso inofensivo");
  assert.equal((await post(full, "agenda_cancel", { id: "g_rec_20261215" }, "idem-ag-0014")).status, 404, "sem confirm, inexistente continua 404");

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


// ───────────── 9. falhas parciais ─────────────
const fresh = async (name = "t") => (await createToken(db.sql, { name, scopes: ALL })).token;
{
  // 9a. a ação executa, mas gravar o registro de idempotência falha → NÃO vira erro; repetir não duplica
  full = await fresh();
  db.setList("diary_v1", []);
  db.hooks.beforeQuery = async (q) => { if (q.startsWith("UPDATE integration_idem SET status")) throw new Error("banco indisponível"); };
  const r1 = await post(full, "diary_append", { text: "uma vez só" }, "idem-parc-0001");
  db.hooks.beforeQuery = null;
  assert.equal(r1.status, 201, "a ação aconteceu: responde sucesso mesmo sem conseguir registrar a idempotência");
  assert.equal(db.getList("diary_v1").length, 1);
  assert.equal((await post(full, "diary_append", { text: "uma vez só" }, "idem-parc-0001")).status, 409, "enquanto a primeira ainda pode estar rodando: request_in_progress");
  const claim = [...db.idem.entries()].find(([k]) => k.endsWith("|idem-parc-0001"))[1];
  claim.created_at = new Date(Date.now() - 60000).toISOString(); // a reserva ficou velha (a primeira morreu/perdeu a resposta)
  const r2 = await post(full, "diary_append", { text: "uma vez só" }, "idem-parc-0001");
  assert.equal(r2.json.deduplicated, true, "repetição reconhece a marca gravada no item");
  assert.equal(db.getList("diary_v1").length, 1, "nenhuma duplicata");
  assert.equal(r2.json.item.id, r1.json.item.id);

  // 9b. tarefa e avanço: mesma coisa
  db.setList("tasks_v1", []);
  const t1 = await post(full, "task_create", { text: "tarefa única" }, "idem-parc-0002");
  for (const [k, v] of db.idem) if (k.endsWith("|idem-parc-0002")) { v.status = 0; v.response = null; v.created_at = new Date(Date.now() - 60000).toISOString(); }
  const t2 = await post(full, "task_create", { text: "tarefa única" }, "idem-parc-0002");
  assert.equal(db.getList("tasks_v1").length, 1);
  assert.equal(t2.json.item.id, t1.json.item.id);
  await post(full, "task_progress", { id: t1.json.item.id, text: "avanço" }, "idem-parc-0003");
  for (const [k, v] of db.idem) if (k.endsWith("|idem-parc-0003")) { v.status = 0; v.response = null; v.created_at = new Date(Date.now() - 60000).toISOString(); }
  const p2 = await post(full, "task_progress", { id: t1.json.item.id, text: "avanço" }, "idem-parc-0003");
  assert.equal(p2.status, 200);
  assert.equal(db.getList("tasks_v1")[0].updates.length, 1, "avanço não duplica");
}
console.log("falha ao registrar idempotência (sem duplicar): OK");

{
  // 9c. agenda_create: criou no Google, falhou ao gravar local → repetir não cria 2º evento no Google
  full = await fresh();
  db.setList("events_v1", []);
  google.events.clear();
  let fail = 1;
  db.hooks.beforeQuery = async (q, v) => { if (q.startsWith("UPDATE sync_kv") && v[2] === "events_v1" && fail-- > 0) throw new Error("banco caiu"); if (q.startsWith("INSERT INTO sync_kv") && v[0] === "events_v1" && fail-- > 0) throw new Error("banco caiu"); };
  const a = await post(full, "agenda_create", { title: "Consulta", date: "2026-12-18", time: "10:00" }, "idem-pf-0001");
  db.hooks.beforeQuery = null;
  assert.equal(a.status, 500);
  assert.equal(google.events.size, 1, "o evento chegou a ser criado no Google");
  assert.equal(db.getList("events_v1").length, 0, "mas o local não foi gravado");
  const b = await post(full, "agenda_create", { title: "Consulta", date: "2026-12-18", time: "10:00" }, "idem-pf-0001");
  assert.equal(b.status, 201);
  assert.equal(google.events.size, 1, "repetição reaproveita o evento do Google (id determinístico)");
  assert.equal(db.getList("events_v1").length, 1);
  assert.equal(db.getList("events_v1")[0].googleId, [...google.events.keys()][0]);
  assert.equal(b.json.google, "synced");
}
console.log("agenda_create: falha parcial Google→local: OK");

{
  // 9d. agenda_update: Google alterado, espelho local falha → 503 claro; repetir conclui sem alterar/avisar o Google de novo
  full = await fresh();
  db.setList("events_v1", []);
  google.events.clear(); google.calls.length = 0;
  const c = await post(full, "agenda_create", { title: "Reunião", date: "2026-12-19", time: "09:00" }, "idem-pf-0002");
  const id = c.json.item.id, gid = db.getList("events_v1")[0].googleId;
  google.events.get(gid).attendees = [{ email: "a@x" }, { email: "me@x", self: true }];
  let fail = 1;
  db.hooks.beforeQuery = async (q, v) => { if (q.startsWith("UPDATE sync_kv") && v[2] === "events_v1" && fail-- > 0) throw new Error("banco caiu"); };
  const u1 = await post(full, "agenda_update", { id, confirm: true, fields: { time: "11:00" } }, "idem-pf-0003");
  db.hooks.beforeQuery = null;
  assert.equal(u1.status, 503);
  assert.equal(u1.json.error, "local_mirror_failed");
  assert.equal(u1.json.google, "updated");
  assert.equal(google.events.get(gid).start.dateTime, "2026-12-19T11:00:00");
  assert.equal(db.getList("events_v1")[0].time, "09:00", "local ainda desatualizado");
  // enquanto isso, agenda_list sinaliza a divergência
  const lst = await get(full, "agenda_list", { from: "2026-12-19", to: "2026-12-19" });
  assert.equal(lst.json.items[0].out_of_sync, true, "divergência Google × local é sinalizada");
  const patches = google.calls.filter((x) => x.method === "PATCH").length;
  const u2 = await post(full, "agenda_update", { id, confirm: true, fields: { time: "11:00" } }, "idem-pf-0003");
  assert.equal(u2.status, 200);
  assert.equal(google.calls.filter((x) => x.method === "PATCH").length, patches, "Google não é alterado (nem convidados reavisados) na repetição");
  assert.equal(u2.json.guests_notified, 0);
  assert.equal(db.getList("events_v1")[0].time, "11:00", "espelho local reconciliado");
}
console.log("agenda_update: falha parcial e reconciliação: OK");

{
  // 9e. agenda_cancel: Google removeu, local falhou → repetir conclui; cancelar o que já não existe (confirmado) é inofensivo
  full = await fresh();
  db.setList("events_v1", []); db.setList("events_v1_trash_v1", []);
  google.events.clear();
  const c = await post(full, "agenda_create", { title: "Cancelável", date: "2026-12-21", time: "08:00" }, "idem-pf-0004");
  const id = c.json.item.id, gid = db.getList("events_v1")[0].googleId;
  let fail = 1;
  db.hooks.beforeQuery = async (q, v) => { if (q.startsWith("UPDATE sync_kv") && v[2] === "events_v1" && fail-- > 0) throw new Error("banco caiu"); };
  const x1 = await post(full, "agenda_cancel", { id, confirm: true }, "idem-pf-0005");
  db.hooks.beforeQuery = null;
  assert.equal(x1.json.error, "local_mirror_failed");
  assert.equal(google.events.has(gid), false);
  assert.equal(db.getList("events_v1").length, 1, "local ainda tem o espelho");
  const x2 = await post(full, "agenda_cancel", { id, confirm: true }, "idem-pf-0005");
  assert.equal(x2.status, 200);
  assert.equal(x2.json.google, "already_gone");
  assert.equal(db.getList("events_v1").length, 0);
  assert.equal(db.getList("events_v1_trash_v1").length, 1);
  assert.equal(db.getList("events_v1_trash_v1")[0].title, "Cancelável");
  const x3 = await post(full, "agenda_cancel", { id, confirm: true }, "idem-pf-0006");
  assert.equal(x3.json.already_gone, true);
  assert.equal(db.getList("events_v1_trash_v1").length, 1, "lixeira sem duplicata");
}
console.log("agenda_cancel: falha parcial e repetição: OK");

// ───────────── 10. paginação do Google ─────────────
{
  full = await fresh();
  db.setList("events_v1", []);
  google.events.clear(); google.calls.length = 0; google.pages.length = 0;
  const day = (i) => `2026-12-${String(10 + (i % 15)).padStart(2, "0")}`;
  for (let i = 0; i < 600; i++) google.events.set("e" + i, { id: "e" + i, summary: "Evento " + i, start: { dateTime: `${day(i)}T10:00:00-03:00` }, end: { dateTime: `${day(i)}T11:00:00-03:00` } });

  const all = await get(full, "agenda_list", { from: "2026-12-10", to: "2026-12-24" });
  assert.equal(all.json.total, 600, "os 600 eventos aparecem (antes só os 250 primeiros)");
  assert.deepEqual(google.pages, [0, 250, 500], "3 páginas lidas");
  assert.ok(!all.json.google_error);

  // página do meio falha → nunca devolve lista parcial como se fosse completa
  google.failPage = 2; google.pages.length = 0;
  const part = await get(full, "agenda_list", { from: "2026-12-10", to: "2026-12-24" });
  assert.equal(part.json.google_error, true);
  assert.equal(part.json.total, 0, "nada de resultado parcial");
  google.failPage = 0;
}
console.log("agenda_list lê todas as páginas e nunca devolve parcial: OK");

{
  // novidades da agenda: lista incompleta do Google NÃO vira "compromissos apagados"
  full = await fresh();
  const today = new Date().toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });
  db.setList("events_v1", []); google.events.clear();
  for (let i = 0; i < 300; i++) google.events.set("n" + i, { id: "n" + i, summary: "N" + i, start: { dateTime: `${today}T10:00:00-03:00` }, end: { dateTime: `${today}T11:00:00-03:00` } });
  const first = await get(full, "changes", { source: "agenda" });
  assert.equal(first.json.initial, true);
  assert.equal(first.json.total, 300, "mais de 250 eventos entram no retrato");
  await post(full, "changes_ack", { source: "agenda", cursor: first.json.cursor });

  google.failPage = 2;
  const bad = await get(full, "changes", { source: "agenda" });
  assert.equal(bad.status, 502, "leitura incompleta é recusada");
  assert.equal(bad.json.error, "google_incomplete");
  google.failPage = 0;

  google.events.delete("n7"); google.events.get("n8").summary = "N8 renomeado";
  google.events.set("novo", { id: "novo", summary: "Novo", start: { dateTime: `${today}T12:00:00-03:00` }, end: { dateTime: `${today}T13:00:00-03:00` } });
  const ch = await get(full, "changes", { source: "agenda" });
  assert.deepEqual(ch.json.created.map((x) => x.title), ["Novo"]);
  assert.deepEqual(ch.json.updated.map((x) => x.title), ["N8 renomeado"]);
  assert.deepEqual(ch.json.deleted, [{ id: "g_n7" }]);
  google.connected = false;
  assert.equal((await get(full, "changes", { source: "agenda" })).status, 409, "Google desconectado: não inventa exclusões");
  google.connected = true;
}
console.log("novidades da agenda com paginação: OK");

console.log("_toqi.test.mjs: todos os testes passaram");
