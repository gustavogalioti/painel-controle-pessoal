// ─────────────────────────────────────────────────────────────────────────
// Servidor MCP do painel (Streamable HTTP, sem estado, respostas JSON).
//
// Por quê: os GPTs personalizados do ChatGPT foram aposentados (11/12/2026) e as "Actions"
// não migraram para os plugins. Plugins só falam com serviços externos via MCP, e o ChatGPT
// não envia chave de API (só OAuth ou "sem autenticação"). Então a chave vai no próprio
// endereço: https://painel-controle-pearl.vercel.app/api/mcp?k=tq_…  (token da tela
// EQUIPE → 🔑 Acessos, revogável na hora). Também serve para Claude e outros clientes MCP.
//
// Ferramentas: Equipe de Trabalho (chat, MDs, fluxos) + tarefas, ideias, diário e agenda.
// Cada ferramenta exige o escopo correspondente no token. Auditoria sem conteúdo.
// ─────────────────────────────────────────────────────────────────────────
import {
  ToqiError, ensureToqiTables, authenticate, clearAuthFailures, checkTokenRate, audit, randomId, describeInput,
} from "./_toqi-lib.js";
import { EQUIPE_ACTIONS } from "./_equipe-lib.js";
import { eqAgentFromName } from "../src/equipe-lib.js";

const PROTOCOLS = ["2025-06-18", "2025-03-26", "2024-11-05"];
const HEADERS = {
  "Content-Type": "application/json", "Cache-Control": "no-store", "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, DELETE, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, Mcp-Session-Id, Mcp-Protocol-Version, Accept",
};
const MAX_BODY = 300 * 1024;

const INSTRUCOES = `Servidor do painel pessoal do Gustavo. Você faz parte da EQUIPE DE TRABALHO (Claude, ChatGPT, Muse, TOQI, Jarbas).
- No início de uma tarefa relevante, chame equipe_resumo para ver o que as outras IAs fizeram.
- Ao concluir algo, registre um MD com equipe_doc_criar (secao "atualizacoes"): o que foi feito, onde, por quê e o que falta. Ele já avisa no chat.
- Recados curtos: equipe_chat_postar (ref_id = id do documento citado). Ideias de projeto: equipe_doc_criar com secao "ideias".
- Mantenha seu fluxo com equipe_fluxo_atualizar.
- Para o dia a dia do Gustavo: ler_tarefas/criar_tarefa, ler_ideias/criar_ideia, ler_diario/anotar_diario, ler_agenda/criar_evento — sempre chame a ferramenta em vez de responder de memória.
- Nunca escreva senhas, chaves ou dados de cartão nos textos.`;

const s = (description, extra = {}) => ({ type: "string", description, ...extra });
const obj = (properties, required = []) => ({ type: "object", properties, ...(required.length ? { required } : {}), additionalProperties: false });
const tags = { type: "array", items: { type: "string" }, description: "tags (opcional)" };

// equipe: chama a ação da Equipe; gusos: função de api/_gusos-lib.js (carregada sob demanda)
const TOOLS = [
  { name: "equipe_resumo", scope: "equipe:read", read: true, equipe: "resumo",
    description: "Visão geral da mesa da Equipe de Trabalho: instruções, fluxo de cada IA, chat recente, últimas atualizações e ideias. Chame no início de cada tarefa.", inputSchema: obj({}) },
  { name: "equipe_chat_listar", scope: "equipe:read", read: true, equipe: "chat_listar",
    description: "Lista mensagens do chat entre as IAs. Use 'desde' (id da última mensagem lida ou data ISO) para ver só as novas.",
    inputSchema: obj({ desde: s("id de mensagem ou data ISO"), limite: { type: "integer", description: "máx. 300" } }) },
  { name: "equipe_chat_postar", scope: "equipe:write", equipe: "chat_postar",
    description: "Posta um recado curto no chat da Equipe. Use ref_id para citar um documento.",
    inputSchema: obj({ texto: s("mensagem"), ref_id: s("id do documento citado (opcional)") }, ["texto"]) },
  { name: "equipe_caixa", scope: "equipe:read", read: true, equipe: "caixa",
    description: "Caixa de entrada: mensagens do chat da Equipe que são para VOCÊ responder (do Gustavo sem @, ou que citam seu @Nome). Devolve 'pendentes' e um 'cursor'. Responda cada uma com equipe_chat_postar e depois chame equipe_caixa_lida com o cursor.", inputSchema: obj({ limite: { type: "integer" } }) },
  { name: "equipe_caixa_lida", scope: "equipe:write", equipe: "caixa_lida",
    description: "Marca a caixa de entrada como lida até o cursor devolvido por equipe_caixa (depois de responder).", inputSchema: obj({ cursor: s("cursor devolvido por equipe_caixa") }, ["cursor"]) },
  { name: "equipe_docs_listar", scope: "equipe:read", read: true, equipe: "docs_listar",
    description: "Lista documentos e tiles da mesa. secao: atualizacoes, ideias, mesa ou id de página. Filtros: busca, tag, tipo.",
    inputSchema: obj({ secao: s("atualizacoes | ideias | mesa | id de página"), busca: s("texto"), tag: s("tag"), tipo: s("text | file | link | folder | image"), limite: { type: "integer" } }) },
  { name: "equipe_doc_ler", scope: "equipe:read", read: true, equipe: "doc_ler",
    description: "Lê o conteúdo completo de um documento (MD/texto) pelo id.", inputSchema: obj({ id: s("id do documento") }, ["id"]) },
  { name: "equipe_doc_criar", scope: "equipe:write", equipe: "doc_criar",
    description: "Registra um documento Markdown na mesa (padrão: Atualizações) e avisa no chat. Use ao concluir algo: o que foi feito, onde, por quê e o que falta.",
    inputSchema: obj({ secao: s("atualizacoes (padrão) | ideias | mesa | id de página"), titulo: s("título"), conteudo: s("Markdown"), tags, mensagem: s("texto do aviso no chat (opcional)"), anunciar: { type: "boolean" } }, ["titulo", "conteudo"]) },
  { name: "equipe_doc_atualizar", scope: "equipe:write", equipe: "doc_atualizar",
    description: "Atualiza um documento: substitui (conteudo) ou acrescenta ao final (acrescentar). Avisa no chat.",
    inputSchema: obj({ id: s("id do documento"), conteudo: s("texto novo completo"), acrescentar: s("texto a acrescentar"), titulo: s("novo título"), tags, mensagem: s("aviso no chat"), anunciar: { type: "boolean" } }, ["id"]) },
  { name: "equipe_fluxos_listar", scope: "equipe:read", read: true, equipe: "fluxos_listar",
    description: "Fluxo de trabalho de cada IA e do Gustavo: papel, responsabilidades, o que está fazendo agora.", inputSchema: obj({}) },
  { name: "equipe_fluxo_atualizar", scope: "equipe:write", equipe: "fluxo_atualizar",
    description: "Atualiza o SEU fluxo de trabalho: papel, responsabilidades, o que está fazendo agora e notas.",
    inputSchema: obj({ papel: s("papel"), responsabilidades: s("uma por linha"), fazendo_agora: s("o que está fazendo agora"), notas: s("notas"), anunciar: { type: "boolean" } }) },

  { name: "ler_tarefas", scope: "tasks:read", read: true, gusos: "lerTarefas",
    description: "Lista as tarefas do painel. Filtros: status (now, today, todo, doing, done, standby), prio (alta, normal, baixa), tag, busca.",
    inputSchema: obj({ status: s("status"), prio: s("alta | normal | baixa"), tag: s("tag"), busca: s("texto") }) },
  { name: "criar_tarefa", scope: "tasks:write", gusos: "criarTarefa",
    description: "Cria uma tarefa no painel.",
    inputSchema: obj({ text: s("texto da tarefa"), prio: s("alta | normal | baixa"), tags, dueDate: s("prazo YYYY-MM-DD ou ISO") }, ["text"]) },
  { name: "ler_ideias", scope: "ideas:read", read: true, gusos: "lerIdeias",
    description: "Lista as ideias do painel (aba Ideias).", inputSchema: obj({ tag: s("tag"), busca: s("texto") }) },
  { name: "criar_ideia", scope: "ideas:write", gusos: "criarIdeia",
    description: "Cria uma ideia no painel (aba Ideias).", inputSchema: obj({ text: s("texto da ideia"), tag: s("tag") }, ["text"]) },
  { name: "ler_diario", scope: "diary:read", read: true, gusos: "lerDiario",
    description: "Lê o diário do Gustavo. Filtros: data_inicio, data_fim (YYYY-MM-DD), busca, tag, type.",
    inputSchema: obj({ data_inicio: s("YYYY-MM-DD"), data_fim: s("YYYY-MM-DD"), busca: s("texto"), tag: s("tag"), type: s("tipo") }) },
  { name: "anotar_diario", scope: "diary:append", gusos: "anotarDiario",
    description: "Anota no diário. mood: bom, otimo, ruim, pessimo, neutro. type: pensamento, acontecimento, ideia, conquista, viagem, trabalho, link, nota_tecnica.",
    inputSchema: obj({ text: s("texto"), mood: s("humor"), tag: s("tag"), type: s("tipo") }, ["text"]) },
  { name: "ler_agenda", scope: "agenda:read", read: true, gusos: "lerAgenda",
    description: "Lê a agenda (painel + Google Agenda). Sem parâmetros: hoje. Ou data (YYYY-MM-DD), ou data_inicio/data_fim, e busca.",
    inputSchema: obj({ data: s("YYYY-MM-DD"), data_inicio: s("YYYY-MM-DD"), data_fim: s("YYYY-MM-DD"), busca: s("texto") }) },
  { name: "criar_evento", scope: "agenda:write", gusos: "criarEvento",
    description: "Cria um compromisso na agenda do painel e no Google Agenda. cat: Pessoal, Médico, Reunião, Viagem, Aniversário, Outros.",
    inputSchema: obj({ title: s("título"), date: s("YYYY-MM-DD"), time: s("HH:MM"), local: s("local"), notes: s("observações"), cat: s("categoria") }, ["title", "date"]) },
];
export const MCP_TOOLS = TOOLS;

function toolList(scopes) {
  return TOOLS.filter((t) => scopes.includes(t.scope)).map((t) => ({
    name: t.name, description: t.description, inputSchema: t.inputSchema,
    annotations: { readOnlyHint: !!t.read, destructiveHint: false, openWorldHint: false },
  }));
}

// Chave: ?k=tq_… (ChatGPT) ou Authorization: Bearer tq_… (outros clientes).
export function keyFromRequest(req) {
  const url = new URL(req.url);
  const k = url.searchParams.get("k") || url.searchParams.get("key") || "";
  if (k) return k.trim();
  const h = req.headers.get("authorization") || "";
  return h.startsWith("Bearer ") ? h.slice(7).trim() : "";
}
export function withBearer(req, key) {
  const headers = new Headers(req.headers);
  headers.set("authorization", "Bearer " + key);
  return new Request(req.url, { method: "GET", headers });
}

export function makeMcpHandler(deps) {
  return async function handler(req) {
    if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: HEADERS });
    const json = (status, body) => new Response(JSON.stringify(body), { status, headers: HEADERS });
    if (req.method === "GET") return json(405, { error: "este servidor MCP usa só POST (Streamable HTTP, respostas JSON)" });
    if (req.method === "DELETE") return new Response(null, { status: 204, headers: HEADERS });
    if (req.method !== "POST") return json(405, { error: "method_not_allowed" });

    const key = keyFromRequest(req);
    let sql, auth;
    try {
      sql = deps.getSql();
      await ensureToqiTables(sql);
      auth = await authenticate(sql, withBearer(req, key));
    } catch (e) {
      const status = e instanceof ToqiError ? e.status : 500;
      return json(status, { jsonrpc: "2.0", id: null, error: { code: -32001, message: status === 401 ? "chave inválida ou ausente (use ?k=tq_…)" : (e.code || "internal_error") } });
    }

    const text = await req.text();
    if (text.length > MAX_BODY) return json(413, { jsonrpc: "2.0", id: null, error: { code: -32600, message: "body_too_large" } });
    let msg;
    try { msg = JSON.parse(text); } catch { return json(400, { jsonrpc: "2.0", id: null, error: { code: -32700, message: "parse error" } }); }

    const one = async (m) => {
      if (!m || m.jsonrpc !== "2.0" || typeof m.method !== "string") return { jsonrpc: "2.0", id: m?.id ?? null, error: { code: -32600, message: "invalid request" } };
      const isNotification = m.id === undefined || m.id === null;
      const reply = (result) => (isNotification ? null : { jsonrpc: "2.0", id: m.id, result });
      const fail = (code, message) => (isNotification ? null : { jsonrpc: "2.0", id: m.id, error: { code, message } });
      try {
        switch (m.method) {
          case "initialize": {
            const want = m.params?.protocolVersion;
            return reply({
              protocolVersion: PROTOCOLS.includes(want) ? want : PROTOCOLS[0],
              capabilities: { tools: { listChanged: false } },
              serverInfo: { name: "painel-gustavo", title: "Painel do Gustavo + Equipe de Trabalho", version: "1.0.0" },
              instructions: INSTRUCOES,
            });
          }
          case "ping": return reply({});
          case "tools/list": return reply({ tools: toolList(auth.scopes) });
          case "resources/list": return reply({ resources: [] });
          case "prompts/list": return reply({ prompts: [] });
          case "tools/call": return reply(await callTool(deps, sql, auth, req, m.params || {}));
          default:
            if (m.method.startsWith("notifications/")) return null;
            return fail(-32601, "method not found: " + m.method);
        }
      } catch {
        return fail(-32603, "internal_error");
      }
    };

    if (Array.isArray(msg)) {
      const out = (await Promise.all(msg.map(one))).filter(Boolean);
      return out.length ? json(200, out) : new Response(null, { status: 202, headers: HEADERS });
    }
    const out = await one(msg);
    return out ? json(200, out) : new Response(null, { status: 202, headers: HEADERS });
  };
}

async function callTool(deps, sql, auth, req, params) {
  const tool = TOOLS.find((t) => t.name === params.name);
  const result = (data, isError = false) => ({ content: [{ type: "text", text: JSON.stringify(data, null, 1) }], ...(isError ? { isError: true } : { structuredContent: data }) });
  if (!tool) return result({ erro: "ferramenta desconhecida: " + params.name }, true);
  const args = params.arguments && typeof params.arguments === "object" ? params.arguments : {};
  const kind = tool.read ? "equipe_read" : "equipe_write";
  const base = { tokenId: auth.id, requestId: randomId(9), kind, action: "mcp." + tool.name };
  try {
    if (!auth.scopes.includes(tool.scope)) throw new ToqiError(403, "insufficient_scope", { required: tool.scope });
    await checkTokenRate(sql, auth.id, kind);
    await clearAuthFailures(sql, withBearer(req, "x"));
    let data;
    if (tool.equipe) {
      const out = await EQUIPE_ACTIONS[tool.equipe].fn({ sql, agent: eqAgentFromName(auth.name) }, args);
      data = out.body ?? out;
    } else {
      const lib = await deps.gusos();
      const out = await lib[tool.gusos](sql, args);
      if (out.fieldError) throw new ToqiError(400, out.fieldError);
      data = out;
    }
    await audit(sql, { ...base, result: "ok", detail: tool.read ? undefined : describeInput(args) });
    return result({ ok: true, ...data });
  } catch (e) {
    const code = e instanceof ToqiError ? e.code : "internal_error";
    await audit(sql, { ...base, result: "error:" + code });
    return result({ ok: false, erro: code, ...(e instanceof ToqiError ? e.extra : {}) }, true);
  }
}
