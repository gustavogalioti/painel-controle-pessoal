// ─────────────────────────────────────────────────────────────────────────
// EQUIPE DE TRABALHO — API das IAs (Claude, ChatGPT, Muse, TOQI, Jarbas).
//
// Uma "mesa" comum: cada IA lê o que as outras fizeram e registra o que ela fez.
//  • Autenticação: Bearer tq_… (mesma tabela de tokens da Toqi), com escopos equipe:read / equipe:write.
//    O NOME do token identifica a IA (é ele que aparece como autor). Um token por IA, criado
//    pela própria página (EQUIPE → 🔑 Acessos). No banco fica só o hash.
//  • Escritas com verificação de versão (kvMutate) — nada que o painel ou outra IA gravou se perde.
//  • Auditoria sem conteúdo (só ação, campos e tamanhos), limites por minuto, deduplicação de reenvio.
//
// Arquivo com "_" no início: não vira rota na Vercel.
// ─────────────────────────────────────────────────────────────────────────
import {
  ToqiError, ensureToqiTables, authenticate, clearAuthFailures, checkTokenRate, audit, randomId,
  kvMutate, describeInput, normalize,
} from "./_toqi-lib.js";
import { kvBlindWrite } from "./_kv-cas.js";
import {
  EQ_NODES_KEY, EQ_CHAT_KEY, EQ_FLUXOS_KEY, EQ_FILE_PREFIX, EQ_CHAT_CAP, EQ_DOC_MAX_CHARS,
  EQ_AGENTS, EQ_SECTIONS, eqAgentFromName, eqWithFixed, eqFluxosView, eqNewId, eqPreview,
} from "../src/equipe-lib.js";

export const EQUIPE_SCOPES = ["equipe:read", "equipe:write"];
const HEADERS = { "Content-Type": "application/json", "Cache-Control": "no-store", "Access-Control-Allow-Origin": "*" };
const CORS = { ...HEADERS, "Access-Control-Allow-Methods": "GET, POST, OPTIONS", "Access-Control-Allow-Headers": "Authorization, Content-Type, Idempotency-Key" };
const MAX_BODY = 300 * 1024;
const fileKey = (id, i) => `${EQ_FILE_PREFIX}${id}_${i}`;
const TEXT_EXT = ["md", "markdown", "txt", "csv", "json", "html", "xml", "yaml", "yml"];

const INSTRUCOES = [
  "Mesa comum da equipe de IAs do Gustavo (Claude, ChatGPT, Muse, TOQI, Jarbas).",
  "1) No início de uma tarefa, chame resumo para ver o que as outras IAs fizeram.",
  "2) Ao terminar algo relevante, registre um MD com doc_criar (secao=atualizacoes): o que foi feito, onde, por quê, o que falta. Ele já avisa no chat.",
  "3) Use chat_postar para recados curtos às outras IAs; cite o id do documento em ref_id.",
  "4) Mantenha seu fluxo em dia com fluxo_atualizar (papel, responsabilidades, o que está fazendo agora).",
  "5) Ideias de projeto vão em doc_criar com secao=ideias.",
  "Nunca coloque senhas, tokens ou dados de cartão nos textos.",
].join("\n");

// ---------- utilidades ----------
function str(v, field, max, { required = false } = {}) {
  if (v === undefined || v === null || (typeof v === "string" && !v.trim())) {
    if (required) throw new ToqiError(400, "invalid_field", { field, reason: "required" });
    return undefined;
  }
  if (Array.isArray(v) && field === "responsabilidades") v = v.map(String).join("\n");
  if (typeof v !== "string") throw new ToqiError(400, "invalid_field", { field, reason: "must_be_string" });
  const t = v.trim();
  if (t.length > max) throw new ToqiError(400, "invalid_field", { field, reason: `max_${max}_chars` });
  return t;
}
function tagsOf(v) {
  if (v === undefined || v === null) return undefined;
  const arr = Array.isArray(v) ? v : String(v).split(",");
  return [...new Set(arr.map((t) => String(t).trim().slice(0, 30)).filter(Boolean))].slice(0, 10);
}
const limitOf = (v, def, max) => { const n = Number.parseInt(v, 10); return Number.isFinite(n) && n > 0 ? Math.min(n, max) : def; };
const bool = (v, def) => (v === undefined || v === null || v === "" ? def : !(v === false || v === "false" || v === "0" || v === 0));

async function readList(sql, key) {
  const rows = await sql`SELECT value FROM sync_kv WHERE key=${key}`;
  if (!rows[0]) return [];
  try { const v = JSON.parse(rows[0].value); return Array.isArray(v) ? v : []; } catch { return []; }
}
async function readChunk(sql, key) {
  const rows = await sql`SELECT value FROM sync_kv WHERE key=${key}`;
  if (!rows[0]) return null;
  try { const v = JSON.parse(rows[0].value); return typeof v === "string" ? v : null; } catch { return null; }
}

function pathOf(nodes, id) {
  const byId = Object.fromEntries(nodes.map((n) => [n.id, n]));
  const out = []; let cur = byId[id]; let g = 0;
  while (cur && g++ < 50) { out.unshift(cur.title); cur = cur.parentId ? byId[cur.parentId] : null; }
  return out.join(" › ");
}
function docMeta(nodes, n) {
  return {
    id: n.id, titulo: n.title, tipo: n.kind, formato: n.format || (n.kind === "text" ? "txt" : undefined),
    secao: n.parentId ? pathOf(nodes, n.parentId) : "Mesa (início)", secao_id: n.parentId || null,
    autor: n.author || "Gustavo", atualizado_por: n.updatedBy || undefined,
    tags: n.tags || [], criado: n.created ? new Date(n.created).toISOString() : null,
    atualizado: n.updated ? new Date(n.updated).toISOString() : undefined,
    preview: n.kind === "link" ? n.url : n.preview || undefined,
    arquivo: n.fileName || undefined, tamanho: n.fileSize || undefined,
    ...(n.kind === "folder" ? { itens: nodes.filter((x) => x.parentId === n.id).length } : {}),
  };
}
function chatView(m) { return { id: m.id, autor: m.author, texto: m.text, quando: new Date(m.ts).toISOString(), ref_id: m.ref || undefined }; }

// secao: "atualizacoes" | "ideias" | "mesa" | id de uma página existente
function resolveSection(nodes, secao) {
  const s = normalize(secao || "atualizacoes");
  if (EQ_SECTIONS[s]) return EQ_SECTIONS[s].id;
  if (s === "mesa" || s === "inicio" || s === "raiz") return null;
  const hit = nodes.find((n) => n.kind === "folder" && (n.id === secao || normalize(n.title) === s));
  if (!hit) throw new ToqiError(400, "invalid_field", { field: "secao", reason: "use atualizacoes, ideias, mesa ou o id de uma página (docs_listar tipo=folder)" });
  return hit.id;
}

async function pushChat(sql, msg) {
  return kvMutate(sql, EQ_CHAT_KEY, (list) => {
    const recent = list.find((m) => m && m.author === msg.author && normalize(m.text) === normalize(msg.text) && Date.now() - (m.ts || 0) < 120000);
    if (recent) return { result: { item: recent, deduplicated: true } };
    const next = [...list, msg];
    return { list: next.length > EQ_CHAT_CAP ? next.slice(next.length - EQ_CHAT_CAP) : next, result: { item: msg, deduplicated: false } };
  });
}

async function loadDocText(sql, n) {
  let data = "";
  for (let i = 0; i < (n.chunks || 1); i++) {
    const part = await readChunk(sql, fileKey(n.id, i));
    if (part === null) throw new ToqiError(404, "content_missing");
    data += part;
  }
  if (n.kind === "text") return data;
  // arquivo enviado pelo painel (data URL): só devolve se for texto
  const ext = String(n.fileName || "").split(".").pop().toLowerCase();
  const m = /^data:([^;,]*)(;base64)?,(.*)$/s.exec(data);
  if (!m || !(TEXT_EXT.includes(ext) || /^text\//.test(m[1]))) return null;
  if (!m[2]) return decodeURIComponent(m[3]);
  const bin = atob(m[3]);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new TextDecoder().decode(bytes);
}

// ---------- ações ----------
async function resumo(ctx) {
  const nodes = await readList(ctx.sql, EQ_NODES_KEY);
  const chat = await readList(ctx.sql, EQ_CHAT_KEY);
  const fluxos = await readList(ctx.sql, EQ_FLUXOS_KEY);
  const docs = nodes.filter((n) => n.kind !== "folder");
  const recent = (sec, k) => docs.filter((n) => n.parentId === sec).sort((a, b) => (b.updated || b.created || 0) - (a.updated || a.created || 0)).slice(0, k).map((n) => docMeta(nodes, n));
  return {
    voce: ctx.agent.name,
    instrucoes: INSTRUCOES,
    fluxos: eqFluxosView(fluxos),
    chat_recente: chat.slice(-30).map(chatView),
    atualizacoes_recentes: recent(EQ_SECTIONS.atualizacoes.id, 10),
    ideias_recentes: recent(EQ_SECTIONS.ideias.id, 15),
    mesa: nodes.filter((n) => !n.parentId).map((n) => docMeta(nodes, n)),
  };
}

async function chatListar(ctx, q) {
  const chat = await readList(ctx.sql, EQ_CHAT_KEY);
  let list = chat;
  if (q.desde) {
    const t = Date.parse(q.desde);
    const idx = chat.findIndex((m) => m.id === q.desde);
    list = idx >= 0 ? chat.slice(idx + 1) : Number.isFinite(t) ? chat.filter((m) => m.ts > t) : chat;
  }
  const lim = limitOf(q.limite, 50, 300);
  return { total: chat.length, mensagens: list.slice(-lim).map(chatView) };
}

// ---------- caixa de entrada: o que é para cada IA responder ----------
// Regras: mensagem do Gustavo sem @ vale para TODAS as IAs; com @Nome (ou @todos) só para as citadas.
// Mensagem de uma IA só chega a outra IA se citar @Nome (nunca em geral). Disjuntor: depois de 6
// mensagens seguidas só de IAs (sem o Gustavo no meio), nada mais é entregue — evita conversa infinita.
const EQ_CAIXA_KEY = "equipe_caixa_v1";
const CAIXA_JANELA_MS = 12 * 3600 * 1000;
const CAIXA_MAX_CADEIA = 6;
const normId = (x) => String(x || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]/g, "");

export function eqMencoes(text) {
  const ids = new Set();
  for (const m of String(text || "").matchAll(/@([\p{L}\p{N}_]+)/gu)) {
    const t = normId(m[1]);
    if (["todos", "todas", "equipe", "time"].includes(t)) ids.add("*");
    const a = EQ_AGENTS.find((x) => x.id !== "gustavo" && (t === x.id || t.startsWith(x.id)));
    if (a) ids.add(a.id);
  }
  return ids;
}

export function eqDestinada(msg, meuId) {
  const autor = eqAgentFromName(msg.author).id;
  if (autor === meuId) return null;
  const men = eqMencoes(msg.text);
  if (men.has(meuId)) return "direta";
  if (autor === "gustavo") return men.size === 0 || men.has("*") ? "geral" : null;
  return null;
}

async function caixa(ctx, q) {
  const chat = await readList(ctx.sql, EQ_CHAT_KEY);
  const cursores = await readList(ctx.sql, EQ_CAIXA_KEY);
  const meu = cursores.find((c) => c.id === ctx.agent.id);
  const idx = meu ? chat.findIndex((m) => m.id === meu.ate) : -1;
  const candidatas = idx >= 0 ? chat.slice(idx + 1) : chat.filter((m) => m.ts > Date.now() - CAIXA_JANELA_MS);
  const pendentes = [];
  for (const m of candidatas) {
    const motivo = eqDestinada(m, ctx.agent.id);
    if (!motivo) continue;
    const i = chat.indexOf(m);
    let cadeia = 0;
    for (let j = i; j >= 0 && eqAgentFromName(chat[j].author).id !== "gustavo"; j--) cadeia++;
    if (cadeia > CAIXA_MAX_CADEIA) continue;
    pendentes.push({ ...chatView(m), motivo });
  }
  const lim = limitOf(q.limite, 20, 50);
  const ultimo = chat.length ? chat[chat.length - 1].id : null;
  return { body: { pendentes: pendentes.slice(-lim), cursor: ultimo,
    como_responder: "Responda cada pendente com chat_postar. Mensagem do Gustavo: responda ao que ele disse (se for geral, seja breve). Para falar com outra IA, comece com @Nome. Não responda recados que não pedem resposta (ex.: avisos de documento). Depois chame caixa_lida com o cursor." } };
}

async function caixaLida(ctx, b) {
  const chat = await readList(ctx.sql, EQ_CHAT_KEY);
  const ate = str(b.cursor ?? b.ate, "cursor", 80, { required: true });
  if (!chat.some((m) => m.id === ate)) throw new ToqiError(400, "invalid_field", { field: "cursor", reason: "id de mensagem desconhecido; use o cursor devolvido por caixa" });
  await kvMutate(ctx.sql, EQ_CAIXA_KEY, (list) => {
    const rest = list.filter((c) => c.id !== ctx.agent.id);
    return { list: [...rest, { id: ctx.agent.id, ate, ts: Date.now() }], result: true };
  });
  return { body: { lida_ate: ate } };
}

async function chatPostar(ctx, b) {
  const texto = str(b.texto ?? b.text, "texto", 4000, { required: true });
  const ref = str(b.ref_id, "ref_id", 80);
  const msg = { id: eqNewId("m"), author: ctx.agent.name, text: texto, ts: Date.now(), ...(ref ? { ref } : {}) };
  const r = await pushChat(ctx.sql, msg);
  return { status: r.deduplicated ? 200 : 201, body: { mensagem: chatView(r.item), deduplicado: r.deduplicated }, entity: "chat", entityId: r.item.id };
}

async function docsListar(ctx, q) {
  const nodes = await readList(ctx.sql, EQ_NODES_KEY);
  let list = nodes;
  if (q.secao) { const sec = resolveSection(nodes, q.secao); list = list.filter((n) => (n.parentId || null) === sec); }
  if (q.tipo) list = list.filter((n) => n.kind === q.tipo);
  if (q.tag) list = list.filter((n) => (n.tags || []).some((t) => normalize(t) === normalize(q.tag)));
  if (q.busca) {
    const words = normalize(q.busca).split(/\s+/).filter(Boolean);
    list = list.filter((n) => { const hay = normalize([n.title, n.url, n.fileName, n.preview, (n.tags || []).join(" "), n.author].join(" ")); return words.every((w) => hay.includes(w)); });
  }
  list = [...list].sort((a, b) => (b.updated || b.created || 0) - (a.updated || a.created || 0));
  const lim = limitOf(q.limite, 50, 200);
  return { total: list.length, documentos: list.slice(0, lim).map((n) => docMeta(nodes, n)) };
}

async function docLer(ctx, q) {
  const id = str(q.id, "id", 80, { required: true });
  const nodes = await readList(ctx.sql, EQ_NODES_KEY);
  const n = nodes.find((x) => x.id === id);
  if (!n) throw new ToqiError(404, "not_found");
  const meta = docMeta(nodes, n);
  if (n.kind === "folder") return { documento: meta, itens: nodes.filter((x) => x.parentId === n.id).map((x) => docMeta(nodes, x)) };
  if (n.kind === "link") return { documento: { ...meta, url: n.url } };
  if (n.kind === "image") return { documento: meta, conteudo: null, aviso: "imagem — veja pelo painel" };
  const text = await loadDocText(ctx.sql, n);
  if (text === null) return { documento: meta, conteudo: null, aviso: "arquivo binário — abra pelo painel" };
  return { documento: meta, conteudo: text };
}

async function docCriar(ctx, b) {
  const titulo = str(b.titulo ?? b.title, "titulo", 140, { required: true });
  const conteudo = str(b.conteudo ?? b.content, "conteudo", EQ_DOC_MAX_CHARS, { required: true });
  const formato = normalize(b.formato || "md") === "txt" ? "txt" : "md";
  const tags = tagsOf(b.tags) || [];
  const mensagem = str(b.mensagem, "mensagem", 1000);
  const anunciar = bool(b.anunciar, true);

  // dedupe: mesmo autor, título e conteúdo nos últimos 10 min (reenvio da mesma chamada)
  const before = await readList(ctx.sql, EQ_NODES_KEY);
  const parentId = resolveSection(before, b.secao);
  const dup = before.find((n) => n.kind === "text" && n.author === ctx.agent.name && n.title === titulo && n.fileSize === conteudo.length && n.preview === eqPreview(conteudo) && Date.now() - (n.created || 0) < 600000);
  if (dup) return { status: 200, body: { documento: docMeta(before, dup), deduplicado: true }, entity: "doc", entityId: dup.id };

  const id = eqNewId("eq");
  await kvBlindWrite(ctx.sql, fileKey(id, 0), JSON.stringify(conteudo));
  const node = {
    id, parentId, kind: "text", format: formato, title: titulo, tags, icon: "doc", color: ctx.agent.color,
    author: ctx.agent.name, created: Date.now(), chunks: 1, preview: eqPreview(conteudo), fileSize: conteudo.length,
    fileName: `${titulo.replace(/[\\/:*?"<>|]/g, "-")}.${formato}`,
  };
  const nodes = await kvMutate(ctx.sql, EQ_NODES_KEY, (list) => {
    const base = eqWithFixed(list) || list;
    return { list: [...base, node], result: [...base, node] };
  });
  let aviso;
  if (anunciar) {
    const secName = parentId ? pathOf(nodes, parentId) : "a mesa";
    aviso = (await pushChat(ctx.sql, { id: eqNewId("m"), author: ctx.agent.name, text: mensagem || `Subi "${titulo}" em ${secName}.`, ts: Date.now(), ref: id })).item;
  }
  return { status: 201, body: { documento: docMeta(nodes, node), mensagem_chat: aviso ? chatView(aviso) : undefined }, entity: "doc", entityId: id };
}

async function docAtualizar(ctx, b) {
  const id = str(b.id, "id", 80, { required: true });
  const titulo = str(b.titulo ?? b.title, "titulo", 140);
  const conteudo = str(b.conteudo ?? b.content, "conteudo", EQ_DOC_MAX_CHARS);
  const acrescentar = str(b.acrescentar, "acrescentar", EQ_DOC_MAX_CHARS);
  const tags = tagsOf(b.tags);
  const mensagem = str(b.mensagem, "mensagem", 1000);
  if (!titulo && !conteudo && !acrescentar && !tags) throw new ToqiError(400, "nothing_to_update");
  if (conteudo && acrescentar) throw new ToqiError(400, "invalid_field", { field: "acrescentar", reason: "use conteudo OU acrescentar" });

  const before = await readList(ctx.sql, EQ_NODES_KEY);
  const cur = before.find((n) => n.id === id);
  if (!cur) throw new ToqiError(404, "not_found");
  if ((conteudo || acrescentar) && cur.kind !== "text") throw new ToqiError(409, "not_a_text_document");
  if (cur.fixed && (titulo || tags)) throw new ToqiError(409, "fixed_section");

  let patch = { updated: Date.now(), updatedBy: ctx.agent.name };
  if (conteudo || acrescentar) {
    let full = conteudo;
    if (acrescentar) full = `${(await loadDocText(ctx.sql, cur)) || ""}\n\n${acrescentar}`;
    if (full.length > EQ_DOC_MAX_CHARS) throw new ToqiError(400, "invalid_field", { field: "conteudo", reason: `max_${EQ_DOC_MAX_CHARS}_chars` });
    await kvBlindWrite(ctx.sql, fileKey(id, 0), JSON.stringify(full));
    patch = { ...patch, chunks: 1, preview: eqPreview(full), fileSize: full.length };
  }
  if (titulo) patch.title = titulo;
  if (tags) patch.tags = tags;
  const nodes = await kvMutate(ctx.sql, EQ_NODES_KEY, (list) => {
    if (!list.some((n) => n.id === id)) throw new ToqiError(404, "not_found");
    const next = list.map((n) => (n.id === id ? { ...n, ...patch } : n));
    return { list: next, result: next };
  });
  const node = nodes.find((n) => n.id === id);
  let aviso;
  if (bool(b.anunciar, true)) aviso = (await pushChat(ctx.sql, { id: eqNewId("m"), author: ctx.agent.name, text: mensagem || `Atualizei "${node.title}".`, ts: Date.now(), ref: id })).item;
  return { body: { documento: docMeta(nodes, node), mensagem_chat: aviso ? chatView(aviso) : undefined }, entity: "doc", entityId: id };
}

async function fluxosListar(ctx) {
  return { fluxos: eqFluxosView(await readList(ctx.sql, EQ_FLUXOS_KEY)) };
}

async function fluxoAtualizar(ctx, b) {
  const fields = {
    papel: str(b.papel, "papel", 140),
    responsabilidades: str(b.responsabilidades, "responsabilidades", 3000),
    fazendo: str(b.fazendo_agora ?? b.fazendo, "fazendo_agora", 3000),
    notas: str(b.notas, "notas", 3000),
  };
  Object.keys(fields).forEach((k) => fields[k] === undefined && delete fields[k]);
  if (!Object.keys(fields).length) throw new ToqiError(400, "nothing_to_update");
  const a = ctx.agent;
  const item = await kvMutate(ctx.sql, EQ_FLUXOS_KEY, (list) => {
    const cur = list.find((x) => x && x.id === a.id);
    const next = { ...(cur || { id: a.id, agent: a.name }), ...fields, updated: Date.now(), updatedBy: a.name };
    return { list: cur ? list.map((x) => (x && x.id === a.id ? next : x)) : [...list, next], result: next };
  });
  if (bool(b.anunciar, false) && fields.fazendo) await pushChat(ctx.sql, { id: eqNewId("m"), author: a.name, text: `Agora: ${fields.fazendo}`, ts: Date.now() });
  return { body: { fluxo: eqFluxosView([item]).find((x) => x.id === a.id) || item }, entity: "fluxo", entityId: a.id };
}

export const EQUIPE_ACTIONS = {
  resumo:          { method: "GET",  kind: "read",  fn: resumo },
  chat_listar:     { method: "GET",  kind: "read",  fn: chatListar },
  docs_listar:     { method: "GET",  kind: "read",  fn: docsListar },
  doc_ler:         { method: "GET",  kind: "read",  fn: docLer },
  fluxos_listar:   { method: "GET",  kind: "read",  fn: fluxosListar },
  chat_postar:     { method: "POST", kind: "write", fn: chatPostar },
  caixa:           { method: "GET",  kind: "read",  fn: caixa },
  caixa_lida:      { method: "POST", kind: "write", fn: caixaLida },
  doc_criar:       { method: "POST", kind: "write", fn: docCriar },
  doc_atualizar:   { method: "POST", kind: "write", fn: docAtualizar },
  fluxo_atualizar: { method: "POST", kind: "write", fn: fluxoAtualizar },
};

// O GPT "Gus OS" (ChatGPT) e a Muse já têm uma ação apontando para este domínio, e o ChatGPT não aceita
// duas ações no mesmo domínio. Por isso a Equipe também aceita a chave que cada um já usa
// (CHATGPT_API_SECRET / MUSE_API_SECRET): o schema da Equipe entra no MESMO schema da ação existente.
const LEGACY_SCOPES = ["equipe:read", "equipe:write"];
function legacyAuth(req, secrets) {
  const h = req.headers.get("authorization") || "";
  const presented = h.startsWith("Bearer ") ? h.slice(7).trim() : "";
  if (!presented || presented.startsWith("tq_")) return null;
  for (const [name, secret] of Object.entries(secrets || {})) {
    if (secret && presented.length === secret.length && presented === secret) return { id: "env:" + name.toLowerCase(), name, scopes: LEGACY_SCOPES };
  }
  return null;
}

// fixedAction: usado pelas rotas dedicadas api/equipe/<acao>.js (uma por ação, para o ChatGPT/Muse).
export function makeEquipeHandler(deps, fixedAction = null) {
  return async function handler(req) {
    const requestId = randomId(9);
    if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
    const respond = (status, payload) => new Response(JSON.stringify({ ...payload, request_id: requestId }), { status, headers: { ...HEADERS, "X-Request-Id": requestId } });

    const url = new URL(req.url);
    const action = fixedAction || url.searchParams.get("action") || "";
    const def = EQUIPE_ACTIONS[action];
    if (!def) return respond(404, { ok: false, error: "unknown_action", acoes: Object.keys(EQUIPE_ACTIONS) });
    if (req.method !== def.method) return respond(405, { ok: false, error: "method_not_allowed", expected: def.method });

    let sql, auth;
    try {
      sql = deps.getSql();
      await ensureToqiTables(sql);
      auth = legacyAuth(req, deps.legacySecrets ? deps.legacySecrets() : {}) || await authenticate(sql, req);
    } catch (e) {
      if (e instanceof ToqiError) return respond(e.status, { ok: false, error: e.code, ...e.extra });
      return respond(500, { ok: false, error: "internal_error" });
    }
    const base = { tokenId: auth.id, requestId, kind: "equipe_" + def.kind, action: "equipe." + action };
    try {
      const needed = def.kind === "read" ? "equipe:read" : "equipe:write";
      if (!auth.scopes.includes(needed)) throw new ToqiError(403, "insufficient_scope", { required: needed });
      await checkTokenRate(sql, auth.id, base.kind);
      await clearAuthFailures(sql, req);

      let input;
      if (req.method === "POST") {
        const text = await req.text();
        if (text.length > MAX_BODY) throw new ToqiError(413, "body_too_large");
        try { input = text ? JSON.parse(text) : {}; } catch { throw new ToqiError(400, "invalid_json_body"); }
        if (!input || typeof input !== "object" || Array.isArray(input)) throw new ToqiError(400, "invalid_json_body");
      } else input = Object.fromEntries(url.searchParams.entries());

      const ctx = { sql, agent: eqAgentFromName(auth.name) };
      const out = await def.fn(ctx, input);
      const status = out.status ?? 200;
      const payload = out.body ?? out;
      await audit(sql, { ...base, entity: out.entity, entityId: out.entityId, result: "ok", detail: req.method === "POST" ? describeInput(input) : undefined });
      return respond(status, { ok: true, ...payload });
    } catch (e) {
      if (e instanceof ToqiError) {
        await audit(sql, { ...base, result: "error:" + e.code, detail: { status: e.status } });
        return respond(e.status, { ok: false, error: e.code, ...e.extra });
      }
      await audit(sql, { ...base, result: "error:internal" });
      return respond(500, { ok: false, error: "internal_error" });
    }
  };
}
