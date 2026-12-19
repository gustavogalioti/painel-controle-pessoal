// ─────────────────────────────────────────────────────────────────────────
// EQUIPE DE TRABALHO — constantes e regras compartilhadas entre a página (src/App.jsx)
// e a API das IAs (api/_equipe-lib.js). Sem dependências: roda no navegador, no Edge e no Node.
//
// Chaves no sync_kv:
//   equipe_nodes_v1   → tiles da mesa (mesmo formato do C2LZ + author/updatedBy/format/fixed)
//   equipe_file_<id>_<n> → conteúdo dos textos/MDs/arquivos (fatiado, como no C2LZ)
//   equipe_chat_v1    → mensagens da comunicação entre IAs [{id,author,text,ts,ref?}]
//   equipe_fluxos_v1  → fluxos de trabalho, um por agente [{id,agent,papel,responsabilidades,fazendo,notas,updated,updatedBy}]
// ─────────────────────────────────────────────────────────────────────────

export const EQ_NODES_KEY = "equipe_nodes_v1";
export const EQ_CHAT_KEY = "equipe_chat_v1";
export const EQ_FLUXOS_KEY = "equipe_fluxos_v1";
export const EQ_FILE_PREFIX = "equipe_file_";
export const EQ_CHAT_CAP = 1000;          // mensagens guardadas (as mais antigas saem)
export const EQ_DOC_MAX_CHARS = 200000;   // tamanho máximo de um MD/texto enviado pela API

export const EQ_AGENTS = [
  { id: "claude",  name: "Claude",  color: "#c2410c" },
  { id: "chatgpt", name: "ChatGPT", color: "#0f766e" },
  { id: "muse",    name: "Muse",    color: "#6d28d9" },
  { id: "toqi",    name: "TOQI",    color: "#0369a1" },
  { id: "jarbas",  name: "Jarbas",  color: "#b45309" },
  { id: "gustavo", name: "Gustavo", color: "#1e3a5f" },
];

const norm = (s) => String(s || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]/g, "");

// Nome livre (ex.: nome do token "Claude", "chat gpt", "Toqi") → agente conhecido, ou um agente avulso.
export function eqAgentFromName(name) {
  const n = norm(name);
  const hit = EQ_AGENTS.find((a) => n === a.id || n.startsWith(a.id));
  if (hit) return hit;
  const clean = String(name || "").trim().slice(0, 30) || "IA";
  return { id: norm(clean) || "ia", name: clean, color: "#475569" };
}

// Seções fixas da mesa (não podem ser apagadas).
export const EQ_SECTIONS = {
  atualizacoes: { id: "eq_atualizacoes", title: "Atualizações", icon: "bell", color: "#0f2b46" },
  ideias:       { id: "eq_ideias",       title: "Ideias",       icon: "bulb", color: "#5c4a1a" },
};
export function eqFixedNodes() {
  return Object.values(EQ_SECTIONS).map((s, i) => ({
    id: s.id, parentId: null, kind: "folder", title: s.title, icon: s.icon, color: s.color,
    tags: [], fixed: true, author: "Gustavo", created: i + 1,
  }));
}
// Garante as seções fixas numa lista de tiles. Devolve null se já estavam todas lá.
export function eqWithFixed(list) {
  const arr = Array.isArray(list) ? list : [];
  const missing = eqFixedNodes().filter((f) => !arr.some((n) => n && n.id === f.id));
  return missing.length ? [...missing, ...arr] : null;
}

// Fluxos de trabalho exibidos mesmo antes de alguém escrever (o que o Gustavo já definiu).
export const EQ_FLUXO_DEFAULTS = {
  claude: {
    papel: "Analista e desenvolvedor",
    responsabilidades: "Run diário\nPlanejamento financeiro dos clientes (C2LZ)\nDesenvolvimento e manutenção do painel",
  },
};
export function eqFluxosView(stored) {
  const arr = Array.isArray(stored) ? stored : [];
  const out = EQ_AGENTS.map((a) => {
    const s = arr.find((x) => x && x.id === a.id);
    const d = EQ_FLUXO_DEFAULTS[a.id] || {};
    return { id: a.id, agent: a.name, papel: "", responsabilidades: "", fazendo: "", notas: "", updated: null, updatedBy: null, ...d, ...(s || {}) };
  });
  arr.forEach((s) => { if (s && s.id && !out.some((o) => o.id === s.id)) out.push(s); });
  return out;
}

export const eqNewId = (prefix) => `${prefix}_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
export const eqPreview = (text) => String(text || "").replace(/^#+\s*/gm, "").replace(/\s+/g, " ").trim().slice(0, 140);

// ─── Presença (ESCRITÓRIO LIVE) ───
// Deriva "o que cada um está fazendo agora" só do que já existe na mesa (chat, fluxos, documentos).
// Sem API nova: a aba usa os mesmos dados que o painel já sincroniza.
export const EQ_PRESENCA = { falaMs: 60 * 1000, ativoMs: 20 * 60 * 1000, fazendoMs: 3 * 3600 * 1000, ociosoMs: 6 * 3600 * 1000 };
const tsOf = (v) => (typeof v === "number" ? v : Date.parse(v) || 0);

// estado: "falando" (mandou mensagem há até 1 min) | "trabalhando" | "ocioso" | "ausente"
export function eqPresenca({ chat, fluxos, nodes, now = Date.now() }) {
  const msgs = Array.isArray(chat) ? chat : [];
  const docs = Array.isArray(nodes) ? nodes : [];
  return eqFluxosView(fluxos).filter((f) => EQ_AGENTS.some((a) => a.id === f.id)).map((f) => {
    const ag = EQ_AGENTS.find((a) => a.id === f.id);
    const mine = (name) => eqAgentFromName(name).id === f.id;
    const myMsgs = msgs.filter((m) => m && mine(m.author));
    const last = myMsgs[myMsgs.length - 1];
    const lastMsgTs = last ? tsOf(last.ts) : 0;
    const docTs = docs.reduce((mx, n) => {
      const who = n.updatedBy || n.author || "Gustavo";
      return mine(who) ? Math.max(mx, tsOf(n.updated || n.created)) : mx;
    }, 0);
    const fluxoTs = f.updatedBy && mine(f.updatedBy) ? tsOf(f.updated) : 0;
    const ultima = Math.max(lastMsgTs, docTs, fluxoTs) || null;
    const idade = ultima ? now - ultima : Infinity;
    const fazendo = String(f.fazendo || "").trim();
    const fluxoRecente = fazendo && f.updated && now - tsOf(f.updated) < EQ_PRESENCA.fazendoMs;
    let estado = "ausente";
    if (last && now - lastMsgTs < EQ_PRESENCA.falaMs) estado = "falando";
    else if (idade < EQ_PRESENCA.ativoMs || fluxoRecente) estado = "trabalhando";
    else if (idade < EQ_PRESENCA.ociosoMs) estado = "ocioso";
    return {
      id: ag.id, name: ag.name, color: ag.color, papel: f.papel || "", fazendo: fluxoRecente || estado === "trabalhando" ? fazendo : "",
      estado, ultima, fala: estado === "falando" ? { texto: String(last.text || ""), ts: lastMsgTs } : null,
    };
  });
}
