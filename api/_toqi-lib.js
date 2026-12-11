// ─────────────────────────────────────────────────────────────────────────
// Integração da Toqi (assistente pessoal) com o painel — biblioteca.
//
// Princípios:
//  • Credencial PRÓPRIA da Toqi: token aleatório "tq_…", guardado só como hash SHA-256
//    na tabela integration_tokens, com escopos, validade opcional e revogação imediata.
//    Nunca reaproveita CHATGPT_API_SECRET / JARBAS_API_KEY nem a sessão do painel.
//  • Escopos mínimos: ler diário/tarefas/agenda; acrescentar ao diário (sem editar nem
//    apagar); criar/atualizar/concluir tarefas e registrar avanços (sem apagar);
//    criar/alterar/cancelar compromissos (cancelar e alterar pedem confirmação).
//  • Auditoria em tabela própria SEM conteúdo: só ação, tipo/id do item, nomes dos campos
//    e tamanhos. Nunca texto de diário, título de compromisso, etc.
//  • Escritas com verificação de versão (compare-and-swap no sync_kv) e chave de
//    idempotência: retries não duplicam e alterações simultâneas do painel não se perdem.
//  • Agenda: Google Calendar é atualizado ANTES do espelho local; convidados são avisados;
//    eventos recorrentes exigem escolher instância/série; Outlook é só leitura.
//
// Arquivo com "_" no início do nome — não vira rota na Vercel.
// ─────────────────────────────────────────────────────────────────────────
import { kvCasWrite } from "./_kv-cas.js";
import { checkRateLimit, recordFailedAttempt, clearRateLimit, getClientIp } from "./_auth-lib.js";

export const SCOPES = ["diary:read", "diary:append", "tasks:read", "tasks:write", "agenda:read", "agenda:write"];
// Escopos da EQUIPE DE TRABALHO (api/equipe.js). Ficam fora de SCOPES para o preset "full" da Toqi não mudar.
export const EXTRA_SCOPES = ["equipe:read", "equipe:write", "ideas:read", "ideas:write"];

export class ToqiError extends Error {
  constructor(status, code, extra = {}) {
    super(code);
    this.status = status;
    this.code = code;
    this.extra = extra;
  }
}

// ---------- utilidades ----------
const enc = new TextEncoder();

export async function sha256Hex(str) {
  const buf = await crypto.subtle.digest("SHA-256", enc.encode(String(str)));
  return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, "0")).join("");
}

function b64url(bytes) {
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export function randomId(nBytes = 8) {
  return b64url(crypto.getRandomValues(new Uint8Array(nBytes)));
}

function stableStringify(v) {
  if (v === null || typeof v !== "object") return JSON.stringify(v) ?? "null";
  if (Array.isArray(v)) return "[" + v.map(stableStringify).join(",") + "]";
  return "{" + Object.keys(v).filter((k) => v[k] !== undefined).sort().map((k) => JSON.stringify(k) + ":" + stableStringify(v[k])).join(",") + "}";
}

export async function itemHash(obj) {
  return (await sha256Hex(stableStringify(obj))).slice(0, 16);
}

export function normalize(text) {
  return (text || "").toString().toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").trim();
}

function todayBR(offsetDays = 0) {
  return new Date(Date.now() + offsetDays * 86400000).toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });
}

const isoDate = (s) => typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s + "T12:00:00Z"));
const isoTime = (s) => typeof s === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(s);

function reqString(v, name, max, { required = false, allowEmpty = false } = {}) {
  if (v === undefined || v === null) {
    if (required) throw new ToqiError(400, "invalid_field", { field: name, reason: "required" });
    return undefined;
  }
  if (typeof v !== "string") throw new ToqiError(400, "invalid_field", { field: name, reason: "must_be_string" });
  const t = v.trim();
  if (!t && !allowEmpty) {
    if (required) throw new ToqiError(400, "invalid_field", { field: name, reason: "required" });
    return undefined;
  }
  if (t.length > max) throw new ToqiError(400, "invalid_field", { field: name, reason: `max_${max}_chars` });
  return t;
}

function parseLimit(v, def = 50, max = 200) {
  const n = Number.parseInt(v, 10);
  return Number.isFinite(n) && n > 0 ? Math.min(n, max) : def;
}
function parseOffset(v) {
  const n = Number.parseInt(v, 10);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

// ---------- tabelas ----------
let tablesReady = false;
export async function ensureToqiTables(sql) {
  if (tablesReady) return;
  await sql`CREATE TABLE IF NOT EXISTS integration_tokens (
    id TEXT PRIMARY KEY, name TEXT NOT NULL, token_hash TEXT NOT NULL UNIQUE, scopes TEXT NOT NULL,
    created_at TEXT NOT NULL, expires_at TEXT, revoked_at TEXT, last_used_at TEXT)`;
  await sql`CREATE TABLE IF NOT EXISTS integration_audit (
    id BIGSERIAL PRIMARY KEY, ts TEXT NOT NULL, token_id TEXT, request_id TEXT, kind TEXT,
    action TEXT, entity TEXT, entity_id TEXT, result TEXT, detail TEXT)`;
  await sql`CREATE INDEX IF NOT EXISTS integration_audit_token_ts ON integration_audit (token_id, ts)`;
  await sql`CREATE TABLE IF NOT EXISTS integration_idem (
    token_id TEXT NOT NULL, idem_key TEXT NOT NULL, action TEXT NOT NULL, status INT NOT NULL,
    response TEXT, created_at TEXT NOT NULL, PRIMARY KEY (token_id, idem_key))`;
  await sql`CREATE TABLE IF NOT EXISTS integration_cursors (
    token_id TEXT NOT NULL, source TEXT NOT NULL, committed TEXT, committed_cursor TEXT,
    pending TEXT, pending_cursor TEXT, updated_at TEXT, PRIMARY KEY (token_id, source))`;
  tablesReady = true;
}
export function _resetTablesFlagForTests() { tablesReady = false; }

// ---------- tokens ----------
export async function createToken(sql, { name, scopes, expiresAt = null }) {
  const bad = (scopes || []).filter((s) => !SCOPES.includes(s) && !EXTRA_SCOPES.includes(s));
  if (!name || !scopes || !scopes.length || bad.length) throw new Error("name e scopes válidos são obrigatórios");
  const id = randomId(6);
  const token = "tq_" + randomId(32);
  await sql`INSERT INTO integration_tokens (id, name, token_hash, scopes, created_at, expires_at)
            VALUES (${id}, ${name}, ${await sha256Hex(token)}, ${scopes.join(",")}, ${new Date().toISOString()}, ${expiresAt})`;
  return { id, token };
}

export async function revokeToken(sql, id) {
  const rows = await sql`UPDATE integration_tokens SET revoked_at=${new Date().toISOString()} WHERE id=${id} AND revoked_at IS NULL RETURNING id`;
  return rows.length > 0;
}

export async function listTokens(sql) {
  return sql`SELECT id, name, scopes, created_at, expires_at, revoked_at, last_used_at FROM integration_tokens ORDER BY created_at`;
}

// Devolve { token:{id,name,scopes[]} } ou lança ToqiError. Falhas repetidas por IP são limitadas.
export async function authenticate(sql, req) {
  const ip = "toqi:" + getClientIp(req);
  const rl = await checkRateLimit(sql, ip);
  if (rl.blocked) throw new ToqiError(429, "too_many_attempts", { retry_after_seconds: rl.retryAfterSeconds });

  const auth = req.headers.get("authorization") || "";
  const presented = auth.startsWith("Bearer ") ? auth.slice(7).trim() : "";
  const fail = async () => {
    await recordFailedAttempt(sql, ip);
    return new ToqiError(401, "unauthorized");
  };
  if (!presented.startsWith("tq_") || presented.length > 200) throw await fail();

  const rows = await sql`SELECT id, name, scopes, expires_at, revoked_at FROM integration_tokens WHERE token_hash=${await sha256Hex(presented)}`;
  const row = rows[0];
  if (!row || row.revoked_at || (row.expires_at && Date.parse(row.expires_at) < Date.now())) throw await fail();

  await sql`UPDATE integration_tokens SET last_used_at=${new Date().toISOString()} WHERE id=${row.id}`;
  return { id: row.id, name: row.name, scopes: String(row.scopes).split(",").filter(Boolean) };
}

export async function clearAuthFailures(sql, req) {
  try { await clearRateLimit(sql, "toqi:" + getClientIp(req)); } catch {}
}

// Limites por token (anti-laço): leituras e escritas por minuto.
const LIMITS = { read: 120, write: 30, equipe_read: 120, equipe_write: 40 };
export async function checkTokenRate(sql, tokenId, kind) {
  const since = new Date(Date.now() - 60000).toISOString();
  const rows = await sql`SELECT COUNT(*) AS n FROM integration_audit WHERE token_id=${tokenId} AND kind=${kind} AND ts > ${since}`;
  if (Number(rows[0]?.n || 0) >= LIMITS[kind]) throw new ToqiError(429, "rate_limited", { retry_after_seconds: 60 });
}

// ---------- auditoria (sem conteúdo) ----------
export function describeInput(obj) {
  // Só nomes dos campos e tamanhos de texto. Nunca valores.
  const fields = [], lengths = {};
  for (const [k, v] of Object.entries(obj || {})) {
    fields.push(k);
    if (typeof v === "string") lengths[k] = v.length;
    else if (Array.isArray(v)) lengths[k] = v.length;
  }
  return { fields, lengths };
}

export async function audit(sql, e) {
  try {
    await sql`INSERT INTO integration_audit (ts, token_id, request_id, kind, action, entity, entity_id, result, detail)
              VALUES (${new Date().toISOString()}, ${e.tokenId ?? null}, ${e.requestId ?? null}, ${e.kind ?? null},
                      ${e.action ?? null}, ${e.entity ?? null}, ${e.entityId != null ? String(e.entityId) : null},
                      ${e.result ?? null}, ${e.detail ? JSON.stringify(e.detail) : null})`;
  } catch { /* auditoria é best-effort: nunca derruba a ação */ }
}

export async function pruneOld(sql) {
  try {
    const audCut = new Date(Date.now() - 90 * 86400000).toISOString();
    const idemCut = new Date(Date.now() - 7 * 86400000).toISOString();
    await sql`DELETE FROM integration_audit WHERE ts < ${audCut}`;
    await sql`DELETE FROM integration_idem WHERE created_at < ${idemCut}`;
  } catch {}
}

// ---------- idempotência ----------
// Reserva a chave antes de executar (evita duplo envio simultâneo). Resultado:
//  { state:"new" } | { state:"replay", status, body } | lança 409/422.
export async function idemClaim(sql, tokenId, key, action) {
  const now = new Date().toISOString();
  const rows = await sql`INSERT INTO integration_idem (token_id, idem_key, action, status, response, created_at)
                         VALUES (${tokenId}, ${key}, ${action}, 0, NULL, ${now}) ON CONFLICT (token_id, idem_key) DO NOTHING RETURNING idem_key`;
  if (rows.length) return { state: "new" };
  const cur = (await sql`SELECT action, status, response, created_at FROM integration_idem WHERE token_id=${tokenId} AND idem_key=${key}`)[0];
  if (!cur) return { state: "new" };
  if (cur.action !== action) throw new ToqiError(422, "idempotency_key_reused", { hint: "use uma chave nova para outra ação" });
  if (Number(cur.status) === 0) {
    // outra tentativa ainda em andamento (ou morreu há mais de 30s: libera)
    if (Date.now() - Date.parse(cur.created_at) < 30000) throw new ToqiError(409, "request_in_progress");
    await sql`DELETE FROM integration_idem WHERE token_id=${tokenId} AND idem_key=${key} AND status=0`;
    return idemClaim(sql, tokenId, key, action);
  }
  return { state: "replay", status: Number(cur.status), body: cur.response };
}
export async function idemFinish(sql, tokenId, key, status, bodyStr) {
  await sql`UPDATE integration_idem SET status=${status}, response=${bodyStr} WHERE token_id=${tokenId} AND idem_key=${key}`;
}
export async function idemRelease(sql, tokenId, key) {
  await sql`DELETE FROM integration_idem WHERE token_id=${tokenId} AND idem_key=${key} AND status=0`;
}

// ---------- sync_kv com verificação de versão ----------
export async function kvRead(sql, key) {
  const rows = await sql`SELECT value, updated_at FROM sync_kv WHERE key=${key}`;
  if (!rows[0]) return { list: [], updatedAt: null, exists: false };
  let parsed;
  try { parsed = JSON.parse(rows[0].value); } catch { parsed = undefined; }
  // Valor ilegível/não-lista: nunca "consertar" sobrescrevendo.
  if (!Array.isArray(parsed)) throw new ToqiError(500, "corrupt_collection");
  return { list: parsed, updatedAt: rows[0].updated_at ?? null, exists: true };
}

// Lê → aplica `mutator(list)` → grava só se ninguém gravou no meio; senão relê e refaz.
// mutator devolve { list?: novaLista, result } (sem `list` = nada a gravar).
export async function kvMutate(sql, key, mutator, retries = 6) {
  for (let i = 0; i < retries; i++) {
    const cur = await kvRead(sql, key);
    const out = await mutator(cur.list);
    if (!out.list) return out.result;
    const w = await kvCasWrite(sql, key, JSON.stringify(out.list), cur.exists ? cur.updatedAt : null);
    if (w.ok) return out.result;
    await new Promise((r) => setTimeout(r, 15 + Math.random() * 60 * (i + 1)));
  }
  throw new ToqiError(503, "write_conflict", { hint: "tente de novo" });
}

function nextId(list) {
  const used = new Set(list.map((i) => String(i?.id)));
  let id = Date.now();
  while (used.has(String(id))) id++;
  return id;
}

// ---------- visões (o que a Toqi enxerga) ----------
const isObj = (x) => x && typeof x === "object";

export async function diaryView(e) {
  return { id: e.id, text: e.text, mood: e.mood ?? null, tag: e.tag ?? null, type: e.type ?? null, date: e.date ?? null, by: e.by ?? null, hash: await itemHash(e) };
}
export async function taskView(t) {
  return {
    id: t.id, text: t.text, prio: t.prio ?? "normal", status: t.status || (t.done ? "done" : "todo"),
    tags: Array.isArray(t.tags) ? t.tags : [], dueDate: t.dueDate ?? null, date: t.date ?? null,
    notes: Array.isArray(t.notes) ? t.notes : [], updates: Array.isArray(t.updates) ? t.updates : [],
    hash: await itemHash(t),
  };
}

const AGENDA_CORE = ["title", "date", "time", "local", "notes", "cat"];
async function agendaCoreHash(v) {
  const o = {};
  for (const k of AGENDA_CORE) o[k] = v[k] ?? "";
  return itemHash(o);
}
function googleToView(g) {
  const allDay = !!g.start?.date;
  return {
    id: "g_" + g.id, googleId: g.id, title: g.summary || "(Sem título)",
    date: allDay ? g.start.date : String(g.start?.dateTime || "").slice(0, 10),
    time: allDay ? "" : String(g.start?.dateTime || "").slice(11, 16),
    local: g.location || "", notes: g.description || "", cat: "Google", source: "google",
    guests: (g.attendees || []).filter((a) => !a.self).length,
    recurring: !!g.recurringEventId, recurringEventId: g.recurringEventId || null,
  };
}
async function agendaView(v) {
  return { ...v, hash: await agendaCoreHash(v) };
}

// ---------- Google Calendar ----------
// ctx.gcal(method, path, { body, params }) → { status, data }  |  null se o Google não está conectado.
const GCAL_BASE = "/calendar/v3/calendars/primary/events";
export function makeGcal(getToken, fetchImpl = fetch) {
  return async (method, path = "", { body, params } = {}) => {
    const token = await getToken();
    if (!token) return null;
    const qs = params && Object.keys(params).length ? "?" + new URLSearchParams(params).toString() : "";
    const r = await fetchImpl(`https://www.googleapis.com${GCAL_BASE}${path}${qs}`, {
      method,
      headers: { Authorization: `Bearer ${token}`, ...(body ? { "Content-Type": "application/json" } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
    let data = null;
    try { data = r.status === 204 ? null : await r.json(); } catch {}
    return { status: r.status, data };
  };
}

// Lê TODAS as páginas do Google (nextPageToken). Nunca devolve lista parcial como se fosse completa:
// página com erro ou limite de páginas estourado → { error:true } (quem usa não conclui nada disso).
const GOOGLE_MAX_PAGES = 10;
async function googleWindow(ctx, from, to) {
  const base = {
    timeMin: new Date(from + "T00:00:00-03:00").toISOString(), timeMax: new Date(to + "T23:59:59-03:00").toISOString(),
    singleEvents: "true", orderBy: "startTime", maxResults: "250",
  };
  const items = [];
  let pageToken;
  for (let page = 0; page < GOOGLE_MAX_PAGES; page++) {
    const res = await ctx.gcal("GET", "", { params: pageToken ? { ...base, pageToken } : base }).catch(() => undefined);
    if (res === null) return { connected: false, events: [] };
    if (!res || res.status !== 200) return { connected: true, events: [], error: true };
    items.push(...(res.data.items || []));
    pageToken = res.data.nextPageToken;
    if (!pageToken) return { connected: true, events: items.filter((g) => g.status !== "cancelled") };
  }
  return { connected: true, events: [], error: true };
}

// Marca estável desta chamada (token + Idempotency-Key). Vai gravada no item criado e serve para
// reconhecer "isto já foi criado por esta mesma chamada" se a operação for repetida depois de uma
// falha parcial (resposta perdida, erro ao gravar o registro de idempotência etc.).
async function opMarker(ctx) {
  return ctx.idemKey ? (await sha256Hex(`${ctx.tokenId}|${ctx.idemKey}`)).slice(0, 32) : null;
}

// ---------- leitura ----------
export async function diaryList(ctx, q = {}) {
  const { list } = await kvRead(ctx.sql, "diary_v1");
  let items = list.filter(isObj);
  if (q.from) items = items.filter((e) => String(e.date || "").slice(0, 10) >= q.from);
  if (q.to) items = items.filter((e) => String(e.date || "").slice(0, 10) <= q.to);
  if (q.tag) items = items.filter((e) => normalize(e.tag).includes(normalize(q.tag)));
  if (q.q) items = items.filter((e) => normalize(e.text).includes(normalize(q.q)));
  items.sort((a, b) => Number(b.id) - Number(a.id));
  const total = items.length;
  const limit = parseLimit(q.limit), offset = parseOffset(q.offset);
  const page = await Promise.all(items.slice(offset, offset + limit).map(diaryView));
  return { items: page, total, next_offset: offset + limit < total ? offset + limit : null };
}

export async function tasksList(ctx, q = {}) {
  const { list } = await kvRead(ctx.sql, "tasks_v1");
  let items = list.filter(isObj);
  if (q.status) items = items.filter((t) => (t.status || (t.done ? "done" : "todo")) === q.status);
  if (q.tag) items = items.filter((t) => (t.tags || []).some((x) => normalize(x).includes(normalize(q.tag))));
  if (q.q) items = items.filter((t) => normalize(t.text).includes(normalize(q.q)));
  const total = items.length;
  const limit = parseLimit(q.limit), offset = parseOffset(q.offset);
  const page = await Promise.all(items.slice(offset, offset + limit).map(taskView));
  return { items: page, total, next_offset: offset + limit < total ? offset + limit : null };
}

async function agendaMerged(ctx, from, to) {
  const { list } = await kvRead(ctx.sql, "events_v1");
  const g = await googleWindow(ctx, from, to);
  const gById = new Map(g.events.map((e) => [e.id, e]));
  const linked = new Set(list.filter((e) => e?.googleId).map((e) => e.googleId));
  const views = [];
  for (const e of list.filter(isObj)) {
    if (!e.date || e.date < from || e.date > to) continue;
    const gv = e.googleId ? gById.get(e.googleId) : null;
    views.push({
      id: e.id, title: e.title, date: e.date, time: e.time || "", local: e.local || "", notes: e.notes || "", cat: e.cat || "Pessoal",
      source: e.outlookId ? "outlook" : "local", googleId: e.googleId || null, read_only: !!e.outlookId,
      guests: gv ? (gv.attendees || []).filter((a) => !a.self).length : 0,
      recurring: !!(gv && gv.recurringEventId), recurringEventId: gv?.recurringEventId || null,
      ...(gv && (() => { const g2 = googleToView(gv); return g2.title !== e.title || g2.date !== e.date || g2.time !== (e.time || ""); })() ? { out_of_sync: true } : {}),
    });
  }
  for (const ge of g.events) {
    if (linked.has(ge.id)) continue;
    views.push({ ...googleToView(ge), read_only: false });
  }
  views.sort((a, b) => (a.date + "T" + (a.time || "00:00")).localeCompare(b.date + "T" + (b.time || "00:00")));
  return { views, googleConnected: g.connected, googleError: !!g.error };
}

export async function agendaList(ctx, q = {}) {
  const from = q.from || todayBR(), to = q.to || (q.from || todayBR());
  if (!isoDate(from) || !isoDate(to) || to < from) throw new ToqiError(400, "invalid_field", { field: "from/to", reason: "use YYYY-MM-DD e to >= from" });
  if ((Date.parse(to) - Date.parse(from)) / 86400000 > 120) throw new ToqiError(400, "invalid_field", { field: "to", reason: "intervalo máximo de 120 dias" });
  const { views, googleConnected, googleError } = await agendaMerged(ctx, from, to);
  let items = views;
  if (q.q) items = items.filter((v) => normalize(v.title).includes(normalize(q.q)));
  const out = await Promise.all(items.map(agendaView));
  return { items: out, total: out.length, google_connected: googleConnected, ...(googleError ? { google_error: true } : {}) };
}

// ---------- novidades (changes feed) ----------
// Por token e por fonte guardamos o último "retrato" CONFIRMADO (id → hash do conteúdo).
// GET changes compara o estado atual com ele e devolve criados/alterados/apagados, mais um
// cursor; o retrato novo fica pendente até POST changes_ack com esse cursor. Se a Toqi não
// confirmar (falha, timeout), a próxima consulta devolve os mesmos itens de novo — nunca se
// perde nada; processar duas vezes é seguro porque cada item traz id e hash.
const SOURCES = ["diary", "tasks", "agenda"];

async function currentSnapshot(ctx, source) {
  const map = {}, views = new Map();
  if (source === "diary" || source === "tasks") {
    const { list } = await kvRead(ctx.sql, source === "diary" ? "diary_v1" : "tasks_v1");
    for (const it of list.filter(isObj)) {
      const v = source === "diary" ? await diaryView(it) : await taskView(it);
      map[String(it.id)] = v.hash;
      views.set(String(it.id), v);
    }
  } else {
    const from = todayBR(-7), to = todayBR(90);
    const { views: vs, googleConnected, googleError } = await agendaMerged(ctx, from, to);
    // Lista incompleta/ausente do Google viraria "compromissos apagados" falsos: melhor recusar.
    if (!googleConnected) throw new ToqiError(409, "google_not_connected", { hint: "reconecte o Google Agenda no painel" });
    if (googleError) throw new ToqiError(502, "google_incomplete", { hint: "não foi possível ler toda a agenda do Google; tente de novo" });
    for (const v of vs) {
      const full = await agendaView(v);
      const h = await itemHash({ ...full, hash: undefined });
      map[String(v.id)] = `${h}|${v.date}`;
      views.set(String(v.id), full);
    }
  }
  return { map, views };
}

export async function changes(ctx, q = {}) {
  const source = q.source;
  if (!SOURCES.includes(source)) throw new ToqiError(400, "invalid_field", { field: "source", reason: `use ${SOURCES.join("|")}` });
  const { map, views } = await currentSnapshot(ctx, source);
  const row = (await ctx.sql`SELECT committed, committed_cursor FROM integration_cursors WHERE token_id=${ctx.tokenId} AND source=${source}`)[0];
  const committed = row?.committed ? JSON.parse(row.committed) : null;
  const cursor = (await sha256Hex(JSON.stringify(Object.entries(map).sort()))).slice(0, 24) + "." + randomId(4);
  await ctx.sql`INSERT INTO integration_cursors (token_id, source, committed, committed_cursor, pending, pending_cursor, updated_at)
                VALUES (${ctx.tokenId}, ${source}, ${row?.committed ?? null}, ${row?.committed_cursor ?? null}, ${JSON.stringify(map)}, ${cursor}, ${new Date().toISOString()})
                ON CONFLICT (token_id, source) DO UPDATE SET pending=${JSON.stringify(map)}, pending_cursor=${cursor}, updated_at=${new Date().toISOString()}`;

  if (!committed) {
    // Primeira vez: não despeja tudo aqui. Faça a leitura completa (diary_list/tasks_list/agenda_list)
    // e depois confirme este cursor; o que mudar durante a leitura aparece na próxima consulta.
    return { source, initial: true, cursor, total: Object.keys(map).length, created: [], updated: [], deleted: [] };
  }
  const created = [], updated = [], deleted = [];
  const inWindow = (val) => { // agenda: itens que saíram da janela de datas não contam como apagados
    if (source !== "agenda") return true;
    const d = String(val).split("|")[1];
    return d >= todayBR(-7) && d <= todayBR(90);
  };
  for (const [id, h] of Object.entries(map)) {
    if (!(id in committed)) created.push(views.get(id));
    else if (committed[id] !== h) updated.push(views.get(id));
  }
  for (const [id, h] of Object.entries(committed)) {
    if (!(id in map) && inWindow(h)) deleted.push({ id: Number.isNaN(Number(id)) ? id : Number(id) });
  }
  return { source, initial: false, cursor, created, updated, deleted };
}

export async function changesAck(ctx, body = {}) {
  const source = body.source, cursor = body.cursor;
  if (!SOURCES.includes(source)) throw new ToqiError(400, "invalid_field", { field: "source" });
  if (typeof cursor !== "string" || !cursor) throw new ToqiError(400, "invalid_field", { field: "cursor", reason: "required" });
  const row = (await ctx.sql`SELECT pending, pending_cursor, committed_cursor FROM integration_cursors WHERE token_id=${ctx.tokenId} AND source=${source}`)[0];
  if (row && row.committed_cursor === cursor) return { source, acknowledged: true, already: true };
  if (!row || row.pending_cursor !== cursor) throw new ToqiError(409, "unknown_cursor", { hint: "consulte changes de novo" });
  await ctx.sql`UPDATE integration_cursors SET committed=pending, committed_cursor=pending_cursor, pending=NULL, pending_cursor=NULL, updated_at=${new Date().toISOString()}
                WHERE token_id=${ctx.tokenId} AND source=${source} AND pending_cursor=${cursor}`;
  return { source, acknowledged: true };
}

// ---------- diário (só acrescentar) ----------
const MOOD_MAP = { bom: "🙂", otimo: "😄", ótimo: "😄", ruim: "😔", pessimo: "😤", péssimo: "😤", neutro: "🙂" };
const DIARY_TYPES = ["pensamento", "acontecimento", "ideia", "conquista", "viagem", "trabalho", "link", "nota_tecnica"];

export async function diaryAppend(ctx, body = {}) {
  const text = reqString(body.text, "text", 5000, { required: true });
  const mood = MOOD_MAP[normalize(body.mood || "")] || "🙂";
  const tag = reqString(body.tag, "tag", 60);
  if (body.type !== undefined && !DIARY_TYPES.includes(body.type)) throw new ToqiError(400, "invalid_field", { field: "type", reason: `use ${DIARY_TYPES.join("|")}` });
  const ik = await opMarker(ctx);
  const { item, dup } = await kvMutate(ctx.sql, "diary_v1", (list) => {
    const ex = ik && list.find((i) => i?.ik === ik);
    if (ex) return { result: { item: ex, dup: true } }; // esta mesma chamada já gravou → não duplica
    const it = { id: nextId(list), text, mood, date: new Date().toISOString(), ...(tag ? { tag } : {}), ...(body.type ? { type: body.type } : {}), by: "toqi", ...(ik ? { ik } : {}) };
    return { list: [it, ...list], result: { item: it } };
  });
  return { status: dup ? 200 : 201, body: { item: await diaryView(item), ...(dup ? { deduplicated: true } : {}) }, entity: "diary", entityId: item.id, detail: { ...describeInput(body), ...(dup ? { deduplicated: true } : {}) } };
}

// ---------- tarefas ----------
const TASK_STATUS = ["now", "today", "todo", "doing", "done", "standby"];
const PRIOS = ["alta", "normal", "baixa"];

function cleanTags(v) {
  if (v === undefined) return undefined;
  if (!Array.isArray(v) || v.length > 20) throw new ToqiError(400, "invalid_field", { field: "tags", reason: "lista de até 20 textos" });
  return v.map((t) => {
    if (typeof t !== "string" || !t.trim() || t.trim().length > 40) throw new ToqiError(400, "invalid_field", { field: "tags", reason: "cada tag: texto de até 40 caracteres" });
    return t.trim();
  });
}
function cleanDue(v) {
  if (v === undefined) return undefined;
  if (v === null || v === "") return null;
  const d = new Date(v);
  if (typeof v !== "string" || Number.isNaN(d.getTime())) throw new ToqiError(400, "invalid_field", { field: "dueDate", reason: "data ISO ou null" });
  return d.toISOString();
}

export async function taskCreate(ctx, body = {}) {
  const text = reqString(body.text, "text", 1000, { required: true });
  if (body.prio !== undefined && !PRIOS.includes(body.prio)) throw new ToqiError(400, "invalid_field", { field: "prio", reason: PRIOS.join("|") });
  const tags = cleanTags(body.tags) || [];
  const dueDate = cleanDue(body.dueDate) ?? null;
  const ik = await opMarker(ctx);
  const { item, dup } = await kvMutate(ctx.sql, "tasks_v1", (list) => {
    const ex = ik && list.find((i) => i?.ik === ik);
    if (ex) return { result: { item: ex, dup: true } };
    const it = {
      id: nextId(list), text, prio: body.prio || "normal", status: "todo", done: false, date: new Date().toISOString(),
      notes: [], updates: [], tags, dueDate, by: "toqi", ...(ik ? { ik } : {}),
      ...(tags.length === 0 && !dueDate ? { inbox: true } : {}), // sem tag e sem prazo → Caixa de Entrada
    };
    return { list: [it, ...list], result: { item: it } };
  });
  return { status: dup ? 200 : 201, body: { item: await taskView(item), ...(dup ? { deduplicated: true } : {}) }, entity: "task", entityId: item.id, detail: { ...describeInput(body), ...(dup ? { deduplicated: true } : {}) } };
}

async function mutateTask(ctx, body, apply) {
  const id = body.id;
  if (id === undefined || id === null) throw new ToqiError(400, "invalid_field", { field: "id", reason: "required" });
  const out = await kvMutate(ctx.sql, "tasks_v1", async (list) => {
    const idx = list.findIndex((t) => String(t?.id) === String(id));
    if (idx < 0) throw new ToqiError(404, "not_found");
    const cur = list[idx];
    const next = apply(cur);
    // Já está como pedido (ex.: a chamada anterior chegou a gravar e foi repetida): nada a fazer.
    if (stableStringify(next) === stableStringify(cur)) return { result: cur };
    if (body.expected_hash && body.expected_hash !== (await itemHash(cur))) {
      throw new ToqiError(409, "item_changed", { current: await taskView(cur), hint: "o item mudou desde a sua leitura; releia e decida" });
    }
    const copy = list.slice();
    copy[idx] = next;
    return { list: copy, result: next };
  });
  return out;
}

export async function taskUpdate(ctx, body = {}) {
  const f = body.fields;
  if (!isObj(f) || Array.isArray(f) || !Object.keys(f).length) throw new ToqiError(400, "invalid_field", { field: "fields", reason: "required" });
  const allowed = ["text", "prio", "tags", "dueDate", "status"];
  const extra = Object.keys(f).filter((k) => !allowed.includes(k));
  if (extra.length) throw new ToqiError(400, "invalid_field", { field: "fields", reason: `campos permitidos: ${allowed.join(", ")}` });
  const patch = {};
  if (f.text !== undefined) patch.text = reqString(f.text, "text", 1000, { required: true });
  if (f.prio !== undefined) { if (!PRIOS.includes(f.prio)) throw new ToqiError(400, "invalid_field", { field: "prio" }); patch.prio = f.prio; }
  if (f.status !== undefined) { if (!TASK_STATUS.includes(f.status)) throw new ToqiError(400, "invalid_field", { field: "status", reason: TASK_STATUS.join("|") }); patch.status = f.status; patch.done = f.status === "done"; }
  if (f.tags !== undefined) patch.tags = cleanTags(f.tags);
  if (f.dueDate !== undefined) patch.dueDate = cleanDue(f.dueDate);
  const next = await mutateTask(ctx, body, (cur) => {
    const n = { ...cur, ...patch };
    if ((patch.tags && patch.tags.length) || patch.dueDate) delete n.inbox; // classificada: sai da Caixa de Entrada
    return n;
  });
  return { status: 200, body: { item: await taskView(next) }, entity: "task", entityId: body.id, detail: describeInput(f) };
}

export async function taskComplete(ctx, body = {}) {
  const next = await mutateTask(ctx, body, (cur) => ({ ...cur, status: "done", done: true }));
  return { status: 200, body: { item: await taskView(next) }, entity: "task", entityId: body.id, detail: { fields: ["status"] } };
}

// "Registrar avanço": acrescenta em `updates` (o mesmo campo que a tela de tarefas usa).
export async function taskProgress(ctx, body = {}) {
  const text = reqString(body.text, "text", 2000, { required: true });
  const ik = await opMarker(ctx);
  const entry = { text, date: new Date().toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" }), by: "toqi", ...(ik ? { ik } : {}) };
  const next = await mutateTask(ctx, body, (cur) => {
    const ups = Array.isArray(cur.updates) ? cur.updates : [];
    if (ik && ups.some((u) => u?.ik === ik)) return cur; // este avanço já foi registrado por esta mesma chamada
    return { ...cur, updates: [...ups, entry] };
  });
  return { status: 200, body: { item: await taskView(next) }, entity: "task", entityId: body.id, detail: { fields: ["updates"], lengths: { text: text.length } } };
}

// ---------- agenda ----------
const CATS = ["Pessoal", "Médico", "Reunião", "Viagem", "Aniversário", "Outros"];

function addMinutes(dateStr, timeStr, mins) {
  const [y, m, d] = dateStr.split("-").map(Number);
  const [hh, mm] = timeStr.split(":").map(Number);
  const t = new Date(Date.UTC(y, m - 1, d, hh, mm) + mins * 60000);
  const p = (n) => String(n).padStart(2, "0");
  return `${t.getUTCFullYear()}-${p(t.getUTCMonth() + 1)}-${p(t.getUTCDate())}T${p(t.getUTCHours())}:${p(t.getUTCMinutes())}:00`;
}
function nextDay(dateStr) {
  const t = new Date(Date.parse(dateStr + "T12:00:00Z") + 86400000);
  return t.toISOString().slice(0, 10);
}
const TZ = "America/Sao_Paulo";

// Corpo do Google para criação.
function googleBodyFor(ev) {
  const base = { summary: ev.title, location: ev.local || undefined, description: ev.notes || undefined };
  if (ev.time) {
    return { ...base, start: { dateTime: `${ev.date}T${ev.time}:00`, timeZone: TZ }, end: { dateTime: addMinutes(ev.date, ev.time, 60), timeZone: TZ } };
  }
  return { ...base, start: { date: ev.date }, end: { date: nextDay(ev.date) } };
}

function parseAgendaFields(f, { partial }) {
  const out = {};
  if (f.title !== undefined || !partial) out.title = reqString(f.title, "title", 300, { required: true });
  if (f.date !== undefined || !partial) { if (!isoDate(f.date)) throw new ToqiError(400, "invalid_field", { field: "date", reason: "YYYY-MM-DD" }); out.date = f.date; }
  if (f.time !== undefined) { if (f.time !== "" && !isoTime(f.time)) throw new ToqiError(400, "invalid_field", { field: "time", reason: "HH:MM ou vazio (dia inteiro)" }); out.time = f.time; }
  if (f.local !== undefined) out.local = reqString(f.local, "local", 300, { allowEmpty: true }) ?? "";
  if (f.notes !== undefined) out.notes = reqString(f.notes, "notes", 5000, { allowEmpty: true }) ?? "";
  if (f.cat !== undefined) { if (!CATS.includes(f.cat)) throw new ToqiError(400, "invalid_field", { field: "cat", reason: CATS.join("|") }); out.cat = f.cat; }
  return out;
}

export async function agendaCreate(ctx, body = {}) {
  const f = parseAgendaFields(body, { partial: false });
  const ev = { title: f.title, date: f.date, time: f.time || "", local: f.local || "", notes: f.notes || "", cat: f.cat || "Pessoal" };
  const ik = await opMarker(ctx);

  // Duplicata (mesma chamada repetida, ou mesmo título/dia/hora) — devolve o existente em vez de criar outro.
  const existing = (await kvRead(ctx.sql, "events_v1")).list.find((e) => (ik && e?.ik === ik) || (normalize(e?.title) === normalize(ev.title) && e.date === ev.date && (e.time || "") === ev.time));
  if (existing) {
    return { status: 200, body: { item: await agendaView({ ...existing, source: "local", googleId: existing.googleId || null }), deduplicated: true }, entity: "event", entityId: existing.id, detail: { deduplicated: true } };
  }

  // Google primeiro, com id DETERMINÍSTICO (derivado da chave de idempotência): se a chamada for repetida
  // depois de uma falha parcial (criou no Google mas não gravou local), o Google responde 409 e reaproveitamos
  // o mesmo evento — nunca cria um segundo.
  let googleId = null, google = "not_connected";
  const wanted = ik ? { id: ik } : {}; // hex minúsculo 0-9a-f: válido como id de evento do Google
  const g = await ctx.gcal("POST", "", { body: { ...googleBodyFor(ev), ...wanted } }).catch(() => undefined);
  if (g === undefined) google = "failed";
  else if (g) {
    if (g.status < 300) { googleId = g.data?.id || null; google = googleId ? "synced" : "failed"; }
    else if (g.status === 409 && ik) {
      const cur = await ctx.gcal("GET", "/" + ik).catch(() => undefined);
      if (cur && cur.status === 200 && cur.data?.status !== "cancelled") { googleId = ik; google = "synced"; } else google = "failed";
    } else google = "failed";
  }

  const { item, dup } = await kvMutate(ctx.sql, "events_v1", (list) => {
    const ex = ik && list.find((e) => e?.ik === ik);
    if (ex) return { result: { item: ex, dup: true } };
    const it = { id: nextId(list), ...ev, ...(googleId ? { googleId } : {}), by: "toqi", ...(ik ? { ik } : {}) };
    return { list: [...list, it], result: { item: it } };
  });
  const view = await agendaView({ ...item, source: "local", googleId: item.googleId || googleId, guests: 0, recurring: false, read_only: false });
  return { status: dup ? 200 : 201, body: { item: view, google, ...(dup ? { deduplicated: true } : {}) }, entity: "event", entityId: item.id, detail: { ...describeInput(body), google } };
}

// Localiza o compromisso (local e/ou Google). Outlook: só leitura.
async function resolveEvent(ctx, id) {
  if (id === undefined || id === null || id === "") throw new ToqiError(400, "invalid_field", { field: "id", reason: "required" });
  const sid = String(id);
  const { list } = await kvRead(ctx.sql, "events_v1");
  let local = null, googleId = null;
  if (sid.startsWith("g_")) {
    googleId = sid.slice(2);
    local = list.find((e) => e?.googleId === googleId) || null;
  } else {
    local = list.find((e) => String(e?.id) === sid) || null;
    if (!local) throw new ToqiError(404, "not_found");
    googleId = local.googleId || null;
  }
  if (local?.outlookId) throw new ToqiError(400, "outlook_read_only", { hint: "compromissos do Outlook só podem ser alterados pelo painel/Outlook" });

  let gEvent = null;
  if (googleId) {
    const r = await ctx.gcal("GET", "/" + encodeURIComponent(googleId));
    if (r === null) throw new ToqiError(409, "google_not_connected", { hint: "reconecte o Google Agenda no painel" });
    if (r.status === 404 || r.status === 410 || r.data?.status === "cancelled") {
      if (!local) throw new ToqiError(404, "not_found");
      gEvent = null; // já não existe no Google; o espelho local pode ser tratado
    } else if (r.status !== 200) throw new ToqiError(502, "google_error", { upstream_status: r.status });
    else gEvent = r.data;
  }
  if (!local && !gEvent) throw new ToqiError(404, "not_found");
  const view = gEvent ? googleToView(gEvent) : null;
  const current = local
    ? { id: local.id, title: local.title, date: local.date, time: local.time || "", local: local.local || "", notes: local.notes || "", cat: local.cat || "Pessoal" }
    : view;
  return { local, googleId, gEvent, view, current, guests: view ? view.guests : 0, recurring: !!gEvent?.recurringEventId, recurringEventId: gEvent?.recurringEventId || null };
}

function sendUpdatesFor(guests, notify) {
  return guests > 0 && notify !== false ? "all" : "none";
}

function confirmationRequired(preview) {
  return new ToqiError(409, "confirmation_required", { preview, hint: "mostre isso ao usuário e reenvie com confirm:true se ele confirmar" });
}

// Remove do corpo do PATCH o que o evento do Google já tem.
function dropUnchanged(gBody, gEvent) {
  for (const k of ["summary", "location", "description"]) {
    if (k in gBody && (gEvent[k] || "") === (gBody[k] || "")) delete gBody[k];
  }
  const sameMoment = (want, have) => !!want && !!have && (want.dateTime ? String(have.dateTime || "").slice(0, 19) === want.dateTime : have.date === want.date && !have.dateTime);
  if (gBody.start && gBody.end && sameMoment(gBody.start, gEvent.start) && sameMoment(gBody.end, gEvent.end)) { delete gBody.start; delete gBody.end; }
}

export async function agendaUpdate(ctx, body = {}) {
  const f = body.fields;
  if (!isObj(f) || Array.isArray(f) || !Object.keys(f).length) throw new ToqiError(400, "invalid_field", { field: "fields", reason: "required" });
  const extra = Object.keys(f).filter((k) => !AGENDA_CORE.includes(k));
  if (extra.length) throw new ToqiError(400, "invalid_field", { field: "fields", reason: `campos permitidos: ${AGENDA_CORE.join(", ")}` });
  const patch = parseAgendaFields(f, { partial: true });

  const ev = await resolveEvent(ctx, body.id);
  if (body.expected_hash && body.expected_hash !== (await agendaCoreHash(ev.current))) {
    throw new ToqiError(409, "item_changed", { current: await agendaView({ ...ev.current, guests: ev.guests, recurring: ev.recurring }), hint: "o compromisso mudou desde a sua leitura; releia e decida" });
  }
  if (ev.recurring && body.recurrence_scope !== "instance") {
    if (body.recurrence_scope === "series") throw new ToqiError(400, "series_update_not_supported", { hint: "alterar a série inteira não é permitido por aqui; faça pelo Google Agenda" });
    throw new ToqiError(400, "recurrence_scope_required", { hint: "evento recorrente: envie recurrence_scope:\"instance\" para alterar só esta ocorrência" });
  }
  const after = { ...ev.current, ...patch };
  const notify = sendUpdatesFor(ev.guests, body.notify_guests);
  if (body.confirm !== true) {
    throw confirmationRequired({ action: "update", before: pick(ev.current), after: pick(after), guests_to_notify: notify === "all" ? ev.guests : 0, recurring_instance: ev.recurring, external_calendar: !!ev.googleId });
  }

  let google = ev.googleId ? "synced" : "not_linked";
  let googleChanged = false;
  if (ev.googleId && ev.gEvent) {
    const gBody = {};
    if (patch.title !== undefined) gBody.summary = patch.title;
    if (patch.local !== undefined) gBody.location = patch.local;
    if (patch.notes !== undefined) gBody.description = patch.notes;
    if (patch.date !== undefined || patch.time !== undefined) {
      const date = after.date, time = after.time || "";
      if (time) {
        // preserva a duração original quando o evento já tinha hora; senão 1h
        let mins = 60;
        const s = ev.gEvent.start?.dateTime, e = ev.gEvent.end?.dateTime;
        if (s && e && Date.parse(e) > Date.parse(s)) mins = Math.round((Date.parse(e) - Date.parse(s)) / 60000);
        gBody.start = { dateTime: `${date}T${time}:00`, timeZone: TZ };
        gBody.end = { dateTime: addMinutes(date, time, mins), timeZone: TZ };
      } else {
        gBody.start = { date };
        gBody.end = { date: nextDay(date) };
      }
    }
    dropUnchanged(gBody, ev.gEvent); // retry depois de falha parcial: o Google já está como pedido → não altera nem avisa de novo
    if (Object.keys(gBody).length) {
      const r = await ctx.gcal("PATCH", "/" + encodeURIComponent(ev.googleId), { body: gBody, params: { sendUpdates: notify } });
      if (r === null) throw new ToqiError(409, "google_not_connected");
      if (r.status === 403) throw new ToqiError(403, "google_forbidden", { hint: "você não é o organizador deste evento" });
      if (r.status >= 300) throw new ToqiError(502, "google_error", { upstream_status: r.status }); // nada local foi alterado
      googleChanged = true;
    } else google = "unchanged";
  }

  if (ev.local) {
    try {
      await kvMutate(ctx.sql, "events_v1", (list) => {
        const idx = list.findIndex((e) => String(e?.id) === String(ev.local.id));
        if (idx < 0) return { result: null };
        const copy = list.slice();
        copy[idx] = { ...list[idx], ...patch };
        return { list: copy, result: copy[idx] };
      });
    } catch (e) {
      // Google já está alterado; o espelho local não. Repetir a MESMA chamada conclui só o que falta.
      throw new ToqiError(503, "local_mirror_failed", { google: googleChanged ? "updated" : "unchanged", hint: "o Google Agenda já foi alterado (e os convidados avisados); repita a mesma chamada com a mesma Idempotency-Key para concluir o espelho local" });
    }
  }
  const view = await agendaView({ ...ev.current, ...patch, guests: ev.guests, recurring: ev.recurring });
  return { status: 200, body: { item: view, google, guests_notified: googleChanged && notify === "all" ? ev.guests : 0 }, entity: "event", entityId: body.id, detail: { ...describeInput(f), google, guests_notified: googleChanged && notify === "all" ? ev.guests : 0 } };
}

function pick(v) {
  return { title: v.title, date: v.date, time: v.time || "", local: v.local || "", notes: v.notes || "", cat: v.cat || "" };
}

export async function agendaCancel(ctx, body = {}) {
  let ev;
  try {
    ev = await resolveEvent(ctx, body.id);
  } catch (e) {
    // Cancelar é idempotente: se já não existe (ex.: a chamada anterior concluiu e foi repetida), é sucesso —
    // mas só depois do usuário confirmar; sem confirm, "não existe" continua sendo 404 (nada a confirmar).
    if (e instanceof ToqiError && e.code === "not_found" && body.confirm === true) {
      return { status: 200, body: { cancelled: true, already_gone: true, google: "already_gone", guests_notified: 0 }, entity: "event", entityId: body.id, detail: { already_gone: true } };
    }
    throw e;
  }
  if (body.expected_hash && body.expected_hash !== (await agendaCoreHash(ev.current))) {
    throw new ToqiError(409, "item_changed", { current: await agendaView({ ...ev.current, guests: ev.guests, recurring: ev.recurring }), hint: "o compromisso mudou desde a sua leitura; releia e decida" });
  }
  let scope = null;
  if (ev.recurring) {
    scope = body.recurrence_scope;
    if (scope !== "instance" && scope !== "series") throw new ToqiError(400, "recurrence_scope_required", { hint: "evento recorrente: recurrence_scope deve ser \"instance\" (só esta) ou \"series\" (todas)" });
  }
  const notify = sendUpdatesFor(ev.guests, body.notify_guests);
  if (body.confirm !== true) {
    throw confirmationRequired({ action: "cancel", event: pick(ev.current), recurrence_scope: scope, guests_to_notify: notify === "all" ? ev.guests : 0, external_calendar: !!ev.googleId });
  }

  // 1) Google primeiro. Se falhar, nada local muda (o evento não "some" só do painel e volta depois).
  let google = ev.googleId ? "deleted" : "not_linked";
  let notified = 0;
  if (ev.googleId && ev.gEvent) {
    const targetId = scope === "series" ? ev.recurringEventId : ev.googleId;
    const r = await ctx.gcal("DELETE", "/" + encodeURIComponent(targetId), { params: { sendUpdates: notify } });
    if (r === null) throw new ToqiError(409, "google_not_connected");
    if (r.status === 403) throw new ToqiError(403, "google_forbidden", { hint: "você não é o organizador deste evento" });
    if (r.status >= 300 && r.status !== 404 && r.status !== 410) throw new ToqiError(502, "google_error", { upstream_status: r.status });
    notified = notify === "all" ? ev.guests : 0;
  } else if (ev.googleId) google = "already_gone"; // já removido no Google (ex.: tentativa anterior); só falta o espelho local

  // 2) Espelho local: guarda na lixeira (recuperável) e remove da agenda.
  if (ev.local) {
    try {
      const removed = await kvMutate(ctx.sql, "events_v1", (list) => {
        const idx = list.findIndex((e) => String(e?.id) === String(ev.local.id));
        if (idx < 0) return { result: null };
        return { list: list.filter((_, i) => i !== idx), result: list[idx] };
      });
      if (removed) {
        await kvMutate(ctx.sql, "events_v1_trash_v1", (trash) => ({
          list: [{ ...removed, deletedAt: new Date().toISOString(), deletedBy: "toqi" }, ...trash.filter((t) => String(t?.id) !== String(removed.id))].slice(0, 500), result: true,
        }));
      }
    } catch (e) {
      throw new ToqiError(503, "local_mirror_failed", { google: google === "deleted" ? "deleted" : google, hint: "o Google Agenda já foi atualizado; repita a mesma chamada (mesma Idempotency-Key) para concluir a remoção local" });
    }
  }
  return { status: 200, body: { cancelled: true, google, guests_notified: notified, recurrence_scope: scope }, entity: "event", entityId: body.id, detail: { google, guests_notified: notified, recurrence_scope: scope } };
}

// ---------- tabela de ações ----------
// kind: read|write — define o limite de taxa; idem: exige Idempotency-Key.
export const ACTIONS = {
  diary_list:     { method: "GET",  scope: "diary:read",    kind: "read",  fn: diaryList },
  tasks_list:     { method: "GET",  scope: "tasks:read",    kind: "read",  fn: tasksList },
  agenda_list:    { method: "GET",  scope: "agenda:read",   kind: "read",  fn: agendaList },
  changes:        { method: "GET",  scope: null,            kind: "read",  fn: changes, scopeBy: (q) => ({ diary: "diary:read", tasks: "tasks:read", agenda: "agenda:read" })[q.source] },
  changes_ack:    { method: "POST", scope: null,            kind: "write", fn: changesAck, scopeBy: (b) => ({ diary: "diary:read", tasks: "tasks:read", agenda: "agenda:read" })[b.source] },
  diary_append:   { method: "POST", scope: "diary:append",  kind: "write", fn: diaryAppend, idem: true },
  task_create:    { method: "POST", scope: "tasks:write",   kind: "write", fn: taskCreate, idem: true },
  task_update:    { method: "POST", scope: "tasks:write",   kind: "write", fn: taskUpdate, idem: true },
  task_complete:  { method: "POST", scope: "tasks:write",   kind: "write", fn: taskComplete, idem: true },
  task_progress:  { method: "POST", scope: "tasks:write",   kind: "write", fn: taskProgress, idem: true },
  agenda_create:  { method: "POST", scope: "agenda:write",  kind: "write", fn: agendaCreate, idem: true },
  agenda_update:  { method: "POST", scope: "agenda:write",  kind: "write", fn: agendaUpdate, idem: true },
  agenda_cancel:  { method: "POST", scope: "agenda:write",  kind: "write", fn: agendaCancel, idem: true },
};
