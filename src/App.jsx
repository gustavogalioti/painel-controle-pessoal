import { useState, useEffect, useRef, useCallback, useMemo, lazy, Suspense } from "react";
import { createPortal } from "react-dom";
import DailyCenter from "./DailyCenter.jsx";
import { PEDRO_ATIVO } from "./pedro-standby.js";
import { temMencaoJarbas, montarRecadoDeMencao } from "./jarbas-mention-lib.js";
import { mergeValues } from "./kv-merge-lib.js";
import { parseWhen, fmtWhen, reminderGroup, snooze as snoozeWhen, isReminderPhrase, dueOf } from "./quick-lib.js";
import { newTask as newDailyTask } from "./daily-lib.js";
import { EQ_NODES_KEY, EQ_CHAT_KEY, EQ_FLUXOS_KEY, EQ_FILE_PREFIX, EQ_CHAT_CAP, EQ_AGENTS, eqAgentFromName, eqWithFixed, eqFluxosView, eqNewId, EQ_SECTIONS, eqPresenca } from "./equipe-lib.js";
import EscritorioLive, { eqEstadoInfo } from "./EscritorioLive.jsx";
import Escritorio3D from "./Escritorio3D.jsx";

// ─── ICONS ───────────────────────────────────────────────────────────────────
const Icon = ({ path, size = 18, color = "currentColor" }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none"
    stroke={color} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
    <path d={path} />
  </svg>
);
// ─── LOGO (anéis verdes animados) ────────────────────────────────────────────
// [raio, espessura, cor, arcos[[início°, varredura°]], duração(s, sinal = sentido)] — viewBox 100
const BRAND_RINGS = [
  [37, 4.2, "#26962b", [[-10, 150], [170, 110]], 46],
  [31, 4.2, "#35b238", [[40, 200]], -34],
  [25, 4.2, "#157a17", [[205, 140], [10, 100]], 52],
  [19.5, 4.0, "#52d855", [[100, 230]], -26],
  [14.5, 3.6, "#35b238", [[-30, 170], [170, 90]], 38],
  [10, 3.2, "#6cf56c", [[60, 240]], -22],
  [6, 2.6, "#52d855", [[220, 200]], 30],
  [3, 2.4, "#6cf56c", [[0, 280]], -18],
];
const brandArc = (r, s, sw) => {
  const a0 = s * Math.PI / 180, a1 = (s + sw) * Math.PI / 180, f = n => n.toFixed(2);
  return `M${f(r * Math.sin(a0))} ${f(-r * Math.cos(a0))}A${r} ${r} 0 ${sw > 180 ? 1 : 0} 1 ${f(r * Math.sin(a1))} ${f(-r * Math.cos(a1))}`;
};
const BrandMark = ({ size = 32 }) => {
  const ref = useRef(null);
  useEffect(() => {
    const reduce = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduce && ref.current) { try { ref.current.pauseAnimations(); } catch (e) {} }
  }, []);
  return (
    <svg ref={ref} width={size} height={size} viewBox="0 0 100 100" role="img" aria-label="Painel de Controle" style={{borderRadius:size*0.22,background:"#000",display:"block"}}>
      <g transform="translate(50 50)" fill="none" strokeLinecap="butt">
        {BRAND_RINGS.map(([r, w, c, arcs, dur], i) => (
          <g key={i}>
            {arcs.map(([s, sw], j) => <path key={j} d={brandArc(r, s, sw)} stroke={c} strokeWidth={w} />)}
            <animateTransform attributeName="transform" type="rotate" from="0 0 0" to={`${dur > 0 ? 360 : -360} 0 0`} dur={`${Math.abs(dur)}s`} repeatCount="indefinite" />
          </g>
        ))}
      </g>
    </svg>
  );
};

const I = {
  x:       "M18 6 6 18 M6 6l12 12",
  trash:   "M3 6h18 M19 6l-1 14H6L5 6 M8 6V4h8v2",
  check:   "M20 6 9 17l-5-5",
  plus:    "M12 5v14 M5 12h14",
  edit:    "M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7 M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z",
  bell:    "M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9 M13.73 21a2 2 0 0 1-3.46 0",
  back:    "M19 12H5 M12 19l-7-7 7-7",
  next:    "M5 12h14 M12 5l7 7-7 7",
  refresh: "M23 4v6h-6 M1 20v-6h6 M3.51 9a9 9 0 0 1 14.85-3.36L23 10 M1 14l4.64 4.36A9 9 0 0 0 20.49 15",
  monitor: "M8 21h8 M12 17v4 M2 3h20v14H2z",
  link:    "M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71 M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71",
  folder:  "M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z",
  down:    "M6 9l6 6 6-6",
  up:      "M18 15l-6-6-6 6",
  book:    "M4 19V5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0-2 2 M6 21h13",
  checkSq: "M9 12l2 2 4-4 M4 5a1 1 0 0 1 1-1h14a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1z",
  card:    "M2 6a1 1 0 0 1 1-1h18a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H3a1 1 0 0 1-1-1z M2 10h20 M5 15h4",
  calendar:"M4 5a1 1 0 0 1 1-1h14a1 1 0 0 1 1 1v15a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1z M4 9h16 M8 2v4 M16 2v4",
  list:    "M7 4h10v3H7z M6 7h12v14a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1z M9 12h6 M9 16h6",
  trend:   "M3 17l6-6 4 4 8-8 M15 6h6v6",
  terminal:"M3 4a1 1 0 0 1 1-1h16a1 1 0 0 1 1 1v16a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1z M6 8l4 4-4 4 M12 16h6",
  marquee: "M3 10v4h4l5 4V6l-5 4H3z M16 8a5 5 0 0 1 0 8 M19 5a9 9 0 0 1 0 14",
  resize:  "M15 3h6v6 M9 21H3v-6 M21 3l-7 7 M3 21l7-7",
  image:   "M3 5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z M8.5 10a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3 M21 15l-5-5L5 21",
  lock:    "M5 11a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2z M7 9V6a5 5 0 0 1 10 0v3",
  search:  "M11 19a8 8 0 1 0 0-16 8 8 0 0 0 0 16z M21 21l-4.35-4.35",
  bulb:    "M9 18h6 M10 22h4 M12 2a7 7 0 0 0-4 12.6c.6.5 1 1.2 1 2.4h6c0-1.2.4-1.9 1-2.4A7 7 0 0 0 12 2z",
  play:    "M7 4l13 8-13 8V4z",
  pause:   "M6 4h4v16H6z M14 4h4v16h-4z",
  stop:    "M5 5h14v14H5z",
  disc:    "M9 18V5l12-2v13 M9 18a3 3 0 1 0 0 6 3 3 0 0 0 0-6z M21 16a3 3 0 1 0 0 6 3 3 0 0 0 0-6z",
  upload:  "M12 16V4 M7 9l5-5 5 5 M5 21h14",
  shift:   "M12 19V6 M5 13l7-7 7 7",
  record:  "M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16z",
  scissors:"M6 9a3 3 0 1 0 0-6 3 3 0 0 0 0 6z M6 21a3 3 0 1 0 0-6 3 3 0 0 0 0 6z M20 4L8.12 15.88 M14.47 14.48 20 20 M8.12 8.12 12 12",
  printer:"M6 9V2h12v7 M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2 M6 14h12v8H6z",
  heart:"M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z",
  headphones:"M3 18v-6a9 9 0 0 1 18 0v6 M21 19a2 2 0 0 1-2 2h-1a2 2 0 0 1-2-2v-3a2 2 0 0 1 2-2h3v5z M3 19a2 2 0 0 0 2 2h1a2 2 0 0 0 2-2v-3a2 2 0 0 0-2-2H3v5z",
  gear:    "M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z",
  weather: "M17 18a4 4 0 0 0 0-8 5 5 0 0 0-9.6-1.5A4.5 4.5 0 0 0 7 18h10z M12 2v2 M4.2 4.2l1.4 1.4 M2 11h2",
  skipBack:"M19 20 9 12l10-8v16z M5 19V5",
  skipFwd: "M5 4l10 8-10 8V4z M19 5v14",
  bolt:    "M13 2 3 14h9l-1 8 10-12h-9l1-8z",
  clock:   "M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20z M12 6v6l4 2",
  hash:    "M4 9h16 M4 15h16 M10 3 8 21 M16 3l-2 18",
  home:    "M3 11l9-8 9 8 M5 10v10h14V10 M10 20v-6h4v6",
  code:    "M16 18l6-6-6-6 M8 6l-6 6 6 6",
  doc:     "M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z M14 2v6h6 M8 13h8 M8 17h8",
  funnel:  "M22 3H2l8 9.46V19l4 2v-8.54L22 3z",
  sort:    "M7 4v16 M3 8l4-4 4 4 M17 20V4 M13 16l4 4 4-4",
  eye:     "M1 12s4-8 11-8 11 8 11 8-4 8-11 8S1 12 1 12z M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z",
  grid:    "M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z",
  rows:    "M3 5h18 M3 12h18 M3 19h18",
  pin:     "M12 2a7 7 0 0 0-7 7c0 5.25 7 13 7 13s7-7.75 7-13a7 7 0 0 0-7-7z M12 12a3 3 0 1 0 0-6 3 3 0 0 0 0 6z",
};

// ─── HELPERS ─────────────────────────────────────────────────────────────────
const now     = () => new Date().toLocaleString("pt-BR");
const nowISO  = () => new Date().toISOString();
const daysSinceLabel = (dateStr) => {
  const created = new Date(dateStr);
  const diffMs = Date.now() - created.getTime();
  const days = Math.floor(diffMs / 86400000);
  if (days <= 0) return "Criada hoje";
  if (days === 1) return "Criada há 1 dia";
  return `Criada há ${days} dias`;
};
const fmtMoney= (v) => Number(v).toLocaleString("pt-BR",{style:"currency",currency:"BRL"});

// ─── STORAGE ─────────────────────────────────────────────────────────────────
const S = {
  get:(k,d)=>{ try{ const v=localStorage.getItem(k); return v?JSON.parse(v):d; }catch{return d;} },
  set:(k,v)=>{ try{ localStorage.setItem(k,JSON.stringify(v)); }catch{} },
};

// ─── DB SYNC ─────────────────────────────────────────────────────────────────
const DB = {
  list:  async (t)=>{ try{ const r=await fetch(`/api/db?table=${t}`); return await r.json(); }catch{return null;} },
  insert:async (t,row)=>{ try{ await fetch(`/api/db?table=${t}`,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(row)}); }catch{} },
  update:async (t,row)=>{ try{ await fetch(`/api/db?table=${t}`,{method:"PUT",headers:{"Content-Type":"application/json"},body:JSON.stringify(row)}); }catch{} },
  delete:async (t,id)=>{
    const r=await fetch(`/api/db?table=${t}&id=${id}`,{method:"DELETE"});
    if(!r.ok) throw new Error(`Delete failed ${r.status}`);
  },
};

// ── Generic key/value cloud sync (whiteboard, dayboard, letreiro, dj banks) ──
const KV = {
  get: async (key) => {
    try {
      const r = await fetch(`/api/db?table=sync_kv&key=${encodeURIComponent(key)}`);
      const v = await r.json();
      return v ? JSON.parse(v) : null;
    } catch { return null; }
  },
  // Como get, mas distingue "não existe" (null) de "falhou" (lança) — usado para exibir estado de erro
  getStrict: async (key) => {
    const r = await fetch(`/api/db?table=sync_kv&key=${encodeURIComponent(key)}`);
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    const v = await r.json();
    if (v && typeof v === "object") throw new Error("resposta inesperada");
    return v ? JSON.parse(v) : null;
  },
  set: async (key, value) => {
    try {
      const r = await fetch(`/api/db?table=sync_kv`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ key, value: JSON.stringify(value) }),
      });
      return r.ok;
    } catch { return false; }
  },
  del: async (key) => {
    try { await fetch(`/api/db?table=sync_kv&key=${encodeURIComponent(key)}`, { method: "DELETE" }); } catch {}
  },
  // Leitura com versão: { value, updatedAt } (value null = chave ainda não existe). Lança se falhar.
  getMeta: async (key) => {
    const r = await fetch(`/api/db?table=sync_kv&key=${encodeURIComponent(key)}&meta=1`);
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    const j = await r.json();
    if (!j || typeof j !== "object" || !("value" in j)) throw new Error("resposta inesperada");
    return { value: j.value ? JSON.parse(j.value) : null, updatedAt: j.updated_at ?? null };
  },
  // Grava só se a nuvem ainda estiver na versão `base` (null = ainda não existia; undefined = grava por cima).
  // Devolve { ok, updatedAt } | { ok:false, conflict:true, cloud, updatedAt } | { ok:false }.
  setCas: async (key, value, base) => {
    try {
      const payload = { key, value: JSON.stringify(value) };
      if (base !== undefined) payload.baseUpdatedAt = base;
      const r = await fetch(`/api/db?table=sync_kv`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (r.status === 409) {
        const j = await r.json();
        return { ok: false, conflict: true, cloud: j.value ? JSON.parse(j.value) : null, updatedAt: j.updated_at ?? null };
      }
      if (!r.ok) return { ok: false };
      const j = await r.json().catch(() => ({}));
      return { ok: true, updatedAt: j.updated_at ?? null };
    } catch { return { ok: false }; }
  },
  // Lê-altera-grava com verificação de versão, repetindo se alguém gravou no meio.
  update: async (key, fn, tries = 5) => {
    try {
      for (let i = 0; i < tries; i++) {
        const { value, updatedAt } = await KV.getMeta(key);
        const res = await KV.setCas(key, fn(value), updatedAt);
        if (res.ok) return true;
        if (!res.conflict) return false;
      }
    } catch {}
    return false;
  },
};


// ── PAINEL-3 PARTE B.3: "@jarbas" em campos de texto existentes vira recado pro
// Jarbas — reaproveita o MESMO armazenamento (jarbas_recados_v1) que a aba "Rotina e
// avisos" já lê/escreve com useKV, só que gravado direto via KV (sem precisar que o
// componente que chama tenha o hook de recados por perto). `origem` é opcional e só
// serve pra contexto (de onde veio), nunca muda o formato do recado existente. A
// detecção/montagem em si (temMencaoJarbas/montarRecadoDeMencao) vive em
// jarbas-mention-lib.js — só o I/O com o KV fica aqui. ──────
async function pushJarbasRecadoFromMention(texto, origem) {
  const recado = montarRecadoDeMencao(texto, origem, { id: Date.now(), at: nowISO() });
  if (!recado) return;
  try {
    await KV.update("jarbas_recados_v1", (atual) => [recado, ...(Array.isArray(atual) ? atual : [])]);
  } catch {}
}
// Realce visual simples (chip ciano) pra quando o campo contém "@jarbas" — aparece
// logo abaixo do campo, confirmando que aquele texto vai virar um recado ao salvar.
function JarbasMentionHint({ texto }) {
  if (!temMencaoJarbas(texto)) return null;
  return (
    <div style={{display:"inline-flex",alignItems:"center",gap:5,fontSize:11,fontWeight:700,color:"#00E0FF",
      background:"rgba(0,224,255,0.12)",border:"1px solid rgba(0,224,255,0.4)",borderRadius:20,padding:"3px 10px",marginTop:2}}>
      @jarbas · vira um recado pra ele quando você salvar
    </div>
  );
}

// ── Sessão expirada/ausente: intercepta qualquer fetch('/api/...') que volte
// 401 e avisa o AuthGate pra voltar pra tela de login, sem precisar tocar em
// cada chamada (DB, KV, useKV e qualquer outra espalhadas pelo arquivo). ──────
if (typeof window !== "undefined" && !window.__painelFetchPatched) {
  window.__painelFetchPatched = true;
  const originalFetch = window.fetch.bind(window);
  window.fetch = async (...args) => {
    const res = await originalFetch(...args);
    try {
      const url = typeof args[0] === "string" ? args[0] : args[0]?.url;
      if (res.status === 401 && url && url.includes("/api/")) {
        window.dispatchEvent(new CustomEvent("painel:unauthorized"));
      }
    } catch {}
    return res;
  };
}


// useKV — like useState but synced to cloud + localStorage, with polling
function useKV(key, def) {
  const [data, setData] = useState(() => {
    try { const v = localStorage.getItem(key); return v ? JSON.parse(v) : def; } catch { return def; }
  });
  const [synced, setSynced] = useState(false);
  const [syncError, setSyncError] = useState(false);
  const dataRef = useRef(data);
  dataRef.current = data;
  const savingRef = useRef(false); // true briefly after a local save, to avoid self-clobber
  const dirtyRef = useRef(false);  // true quando a última escrita na nuvem falhou (não sobrescrever o local)
  // Versão da nuvem que este cliente conhece (updated_at) e o valor dessa versão. A gravação só vale
  // se a nuvem ainda estiver nessa versão; se outro escritor (outra aba, Jarbas, Toqi) passou na frente,
  // o servidor responde 409 e mesclamos em vez de apagar o trabalho dele. undefined = versão ainda
  // desconhecida → grava por cima como antes.
  const versionRef = useRef(undefined);
  const baseRef = useRef(null);
  const queueRef = useRef(Promise.resolve()); // uma gravação por vez, sempre do estado local mais recente
  const inflightRef = useRef(0); // gravações em andamento/na fila: enquanto houver, pull não sobrescreve o local

  const adoptLocal = (value) => {
    dataRef.current = value;
    setData(value);
    try { localStorage.setItem(key, JSON.stringify(value)); } catch {}
  };

  // Grava o estado local atual; em conflito, mescla com a nuvem e tenta de novo (até 5 vezes).
  // Nunca grava "no escuro": se a versão da nuvem ainda é desconhecida, lê primeiro e mescla.
  const writeNow = async () => {
    inflightRef.current++;
    try {
      for (let attempt = 0; attempt < 6; attempt++) {
        if (versionRef.current === undefined) {
          let meta;
          try { meta = await KV.getMeta(key); } catch { break; } // sem versão não grava; fica pendente e tenta de novo
          versionRef.current = meta.updatedAt;
          baseRef.current = undefined; // não sei o que EU mudei → nada da nuvem some
          if (meta.value !== null) {
            const merged = mergeValues(undefined, dataRef.current, meta.value);
            if (JSON.stringify(merged) !== JSON.stringify(dataRef.current)) adoptLocal(merged);
            baseRef.current = meta.value;
          }
        }
        const local = dataRef.current;
        const res = await KV.setCas(key, local, versionRef.current);
        if (res.ok) {
          versionRef.current = res.updatedAt ?? undefined;
          baseRef.current = local;
          dirtyRef.current = false; setSyncError(false);
          return true;
        }
        if (!res.conflict) break;
        const merged = mergeValues(baseRef.current, local, res.cloud);
        versionRef.current = res.updatedAt;
        baseRef.current = res.cloud;
        if (JSON.stringify(merged) !== JSON.stringify(local)) adoptLocal(merged);
      }
      dirtyRef.current = true; setSyncError(true);
      return false;
    } finally {
      inflightRef.current--;
    }
  };
  const enqueueWrite = () => {
    inflightRef.current++; // conta já na fila (decrementa quando a gravação termina)
    const p = queueRef.current.then(writeNow, writeNow).finally(() => { inflightRef.current--; });
    queueRef.current = p.catch(() => {});
    return p;
  };

  const pull = () => {
    // Escrita pendente que falhou: reenvia o local em vez de sobrescrevê-lo com o valor antigo da nuvem
    if (dirtyRef.current) {
      return enqueueWrite().finally(() => setSynced(true));
    }
    return KV.getMeta(key).then(({ value: cloud, updatedAt }) => {
      setSyncError(false);
      if (!savingRef.current && inflightRef.current === 0) {
        versionRef.current = updatedAt;
        baseRef.current = cloud;
        if (cloud !== null) {
          // Only update if actually different (avoid needless re-renders)
          const cloudStr = JSON.stringify(cloud);
          const localStr = JSON.stringify(dataRef.current);
          if (cloudStr !== localStr) {
            setData(cloud);
            try { localStorage.setItem(key, cloudStr); } catch {}
          }
        }
      }
    }).catch(() => { setSyncError(true); }).finally(() => setSynced(true));
  };

  // On mount: pull from cloud
  useEffect(() => { pull(); }, [key]);

  // Poll so other devices' changes appear without reload.
  // 60s e só com a aba visível (antes: 20s mesmo em segundo plano — estourou o limite de CPU da Vercel)
  useEffect(() => {
    const id = setInterval(() => { if (!document.hidden) pull(); }, 60000);
    return () => clearInterval(id);
  }, [key]);

  // Also re-sync when tab/app regains focus (covers app switching on mobile)
  useEffect(() => {
    const onFocus = () => pull();
    const onVis = () => { if(!document.hidden) pull(); };
    window.addEventListener('focus', onFocus);
    document.addEventListener('visibilitychange', onVis);
    return () => { window.removeEventListener('focus', onFocus); document.removeEventListener('visibilitychange', onVis); };
  }, [key]);

  const save = (next) => {
    const value = typeof next === 'function' ? next(dataRef.current) : next;
    dataRef.current = value; // escritas seguidas no mesmo tick partem do estado mais novo
    setData(value);
    try { localStorage.setItem(key, JSON.stringify(value)); } catch {}
    savingRef.current = true;
    enqueueWrite().finally(() => {
      setTimeout(() => { savingRef.current = false; }, 1000);
    });
    return value;
  };

  // 4º item (opcional): { error, retry } — quem não precisa, ignora
  return [data, save, synced, { error: syncError, retry: pull }];
}

function useDB(table, localKey, def=[]) {
  // localStorage é apenas cache de exibição rápida — banco é a única fonte da verdade
  const [data, setData] = useState(()=>{ try{ const v=localStorage.getItem(localKey); return v?JSON.parse(v):def; }catch{return def;} });
  const [synced, setSynced] = useState(false);
  const dataRef    = useRef(data);
  dataRef.current  = data;
  const writingRef = useRef(false); // bloqueia poll enquanto operação local está em andamento
  const timerRef   = useRef(null);

  const lock = () => {
    writingRef.current = true;
    clearTimeout(timerRef.current);
    // desbloqueia após tempo suficiente para o banco confirmar (6s é seguro)
    timerRef.current = setTimeout(() => { writingRef.current = false; }, 6000);
  };

  const applyRows = (rows) => {
    // Normaliza id para Number — banco pode retornar string, local usa Number
    const normalized = rows.map(r => ({...r, id: Number(r.id)}));
    const sorted = [...normalized].sort((a,b)=>b.id-a.id);
    setData(sorted);
    try { localStorage.setItem(localKey, JSON.stringify(sorted)); } catch {}
    setSynced(true);
  };

  const pull = async () => {
    if (writingRef.current) return; // operação local em andamento — não sobrescrever
    const rows = await DB.list(table);
    if (writingRef.current) return; // re-checagem pós-await
    if (!rows || !Array.isArray(rows)) return;
    applyRows(rows);
  };

  // Mount: carrega do banco (sem re-inserir nada do localStorage)
  useEffect(() => {
    DB.list(table).then(rows => {
      if (rows && Array.isArray(rows)) applyRows(rows);
      else setSynced(true);
    });
  }, [table]);

  // Pull ref garante que o setInterval sempre chama a versão atual de pull
  const pullRef = useRef(pull);
  pullRef.current = pull;

  // Poll a cada 5s
  useEffect(() => {
    const id = setInterval(() => { if (!document.hidden) pullRef.current(); }, 60000);
    return () => clearInterval(id);
  }, [table]);

  // Re-sync ao focar/retornar ao app
  useEffect(() => {
    const onVisible = () => { if (!document.hidden && !writingRef.current) pull(); };
    window.addEventListener('focus', onVisible);
    document.addEventListener('visibilitychange', onVisible);
    return () => { window.removeEventListener('focus', onVisible); document.removeEventListener('visibilitychange', onVisible); };
  }, [table]);

  // setData que bloqueia o poll temporariamente — usado por toda operação de escrita/delete
  const setDataSafe = (next) => {
    lock();
    const value = typeof next === 'function' ? next(dataRef.current) : next;
    setData(value);
    try { localStorage.setItem(localKey, JSON.stringify(value)); } catch {}
  };

  return [data, setDataSafe, synced];
}

// ─── SHARED UI ───────────────────────────────────────────────────────────────
const inp = { width:"100%",background:"var(--bg-input)",border:"1px solid var(--border)",borderRadius:10,padding:"10px 14px",color:"var(--text-1)",fontSize:14,outline:"none",boxSizing:"border-box",fontFamily:"inherit" };
const btn = (c="var(--accent)") => ({ background:c,border:"none",borderRadius:10,padding:"10px 20px",color:"#fff",fontWeight:700,fontSize:14,cursor:"pointer",fontFamily:"inherit" });

function Modal({ title, onClose, children, wide }) {
  return createPortal(
    <div style={{position:"fixed",inset:0,background:"rgba(0,0,0,0.7)",backdropFilter:"blur(8px)",zIndex:1000,display:"flex",alignItems:"center",justifyContent:"center",padding:24}}>
      <div style={{background:"var(--bg-card)",border:"1px solid var(--border)",borderRadius:20,width:"100%",maxWidth:wide?760:520,maxHeight:"85vh",overflow:"auto",animation:"fadeIn .2s ease"}}>
        <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",padding:"20px 24px",borderBottom:"1px solid var(--border)"}}>
          <span style={{fontWeight:700,fontSize:16}}>{title}</span>
          <button onClick={onClose} style={{background:"none",border:"none",color:"var(--text-3)",cursor:"pointer"}}><Icon path={I.x} size={20}/></button>
        </div>
        <div style={{padding:24}}>{children}</div>
      </div>
    </div>,
    document.body
  );
}

const Empty = ({text})=><div style={{textAlign:"center",color:"var(--text-3)",padding:"40px 0",fontSize:14}}>{text}</div>;
const LiveBadge = ({label="LIVE"})=>(
  <div style={{display:"flex",gap:6,alignItems:"center",color:"var(--green)",fontSize:12,fontWeight:600}}>
    <span style={{width:6,height:6,borderRadius:"50%",background:"var(--green)",display:"inline-block",animation:"pulse 2s infinite"}}/>
    {label}
  </div>
);

// ─── INDICADORES MACRO (BCB): Selic, IPCA e próxima reunião do Copom ─────────
const INDIC_CACHE_KEY = "indicadores_v1";
const INDIC_TTL = 12*60*60*1000; // 12h — esses números mudam no máximo 1x/mês (IPCA) ou em 8 reuniões/ano (Selic)

// Calendário oficial do Copom (reunião de 2 dias; decisão às 18h30 do 2º dia).
// 2026: BC divulgou em 24/06/2025 · 2027: BC divulgou em 23/06/2026.
// Atualizar quando o BC divulgar o calendário de 2028 (costuma sair em junho de 2027).
const COPOM_MEETINGS = [
  ["2026-01-27","2026-01-28"], ["2026-03-17","2026-03-18"], ["2026-04-28","2026-04-29"], ["2026-06-16","2026-06-17"],
  ["2026-08-04","2026-08-05"], ["2026-09-15","2026-09-16"], ["2026-11-03","2026-11-04"], ["2026-12-08","2026-12-09"],
  ["2027-01-26","2027-01-27"], ["2027-03-16","2027-03-17"], ["2027-04-27","2027-04-28"], ["2027-06-15","2027-06-16"],
  ["2027-08-03","2027-08-04"], ["2027-09-21","2027-09-22"], ["2027-10-26","2027-10-27"], ["2027-12-07","2027-12-08"],
];

function nextCopom(now = new Date()) {
  const todayStr = toDateStr(now);
  const m = COPOM_MEETINGS.find(([, end]) => end >= todayStr);
  if (!m) return null;
  const [a, b] = m;
  const days = Math.round((new Date(a+"T12:00:00") - new Date(todayStr+"T12:00:00")) / 86400000);
  return { start:a, end:b, days };
}

// Cálculo sobre as séries do BCB (formato da API: [{data:"dd/mm/aaaa", valor:"x"}]).
const parseBRDate = s => { const [d,m,y] = String(s).split("/").map(Number); return new Date(y, m-1, d); };
const ymOf = s => { const d = parseBRDate(s); return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}`; };
const toPts = arr => (Array.isArray(arr) ? arr : [])
  .map(p => ({ date:p.data, value:parseFloat(String(p.valor).replace(",", ".")) }))
  .filter(p => p.date && Number.isFinite(p.value));

function computeIndicadores(selicRaw, ipca12Raw, ipcaMRaw) {
  const out = { selic:null, ipca12m:null, ipcaAno:null };
  const selic = toPts(selicRaw);
  if (selic.length) {
    // a série 432 traz datas à frente (até a próxima reunião): pega o último ponto que já vigora
    const end = new Date(); end.setHours(23,59,59,999);
    const vig = selic.filter(p => parseBRDate(p.date) <= end);
    const p = (vig.length ? vig : selic).slice(-1)[0];
    out.selic = { value:p.value, asOf:p.date };
  }
  const i12 = toPts(ipca12Raw);
  if (i12.length) { const p = i12.slice(-1)[0]; out.ipca12m = { value:p.value, ref:ymOf(p.date) }; }
  const im = toPts(ipcaMRaw);
  if (im.length) {
    const last = im.slice(-1)[0];
    const year = parseBRDate(last.date).getFullYear();
    const acc = (im.filter(p => parseBRDate(p.date).getFullYear()===year).reduce((a,p) => a*(1+p.value/100), 1) - 1) * 100;
    out.ipcaAno = { value:acc, ref:ymOf(last.date) };
  }
  return out;
}

const bcbFromBrowser = async (code, n) => {
  const r = await fetch(`https://api.bcb.gov.br/dados/serie/bcdata.sgs.${code}/dados/ultimos/${n}?formato=json`);
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return r.json();
};

// 1º tenta direto do navegador (o BCB libera CORS); só o que faltar vem do servidor (/api/indicadores).
async function fetchIndicadores() {
  const errors = [];
  const names = ["Selic","IPCA 12m","IPCA mensal"];
  const res = await Promise.allSettled([bcbFromBrowser(432,10), bcbFromBrowser(13522,2), bcbFromBrowser(433,12)]);
  res.forEach((x,i) => { if (x.status==="rejected") errors.push(`navegador/${names[i]}: ${x.reason?.message||x.reason}`); });
  let data = computeIndicadores(res[0].value, res[1].value, res[2].value);

  if (!(data.selic && data.ipca12m && data.ipcaAno)) {
    try {
      const r = await fetch("/api/indicadores");
      const d = await r.json().catch(() => ({}));
      if (r.ok) data = { selic:data.selic||d.selic||null, ipca12m:data.ipca12m||d.ipca12m||null, ipcaAno:data.ipcaAno||d.ipcaAno||null };
      else errors.push(`servidor: HTTP ${r.status}${d.detail ? " "+JSON.stringify(d.detail) : ""}`);
    } catch (e) { errors.push(`servidor: ${e.message}`); }
  }
  const ok = !!(data.selic || data.ipca12m || data.ipcaAno);
  return { data: ok ? data : null, errors };
}

let indicLastTry = 0;
function useIndicadores() {
  const readCache = () => { try { return JSON.parse(localStorage.getItem(INDIC_CACHE_KEY)); } catch { return null; } };
  const [data, setData] = useState(() => readCache()?.data || null);
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      const c = readCache();
      if (c && Date.now() - c.ts < INDIC_TTL) return;                 // cache ainda vale — nenhuma requisição
      if (Date.now() - indicLastTry < 10*60*1000) return;             // falhou há pouco — não insiste
      indicLastTry = Date.now();
      const { data:d, errors } = await fetchIndicadores();
      if (cancelled) return;
      if (d) {
        try { localStorage.setItem(INDIC_CACHE_KEY, JSON.stringify({ ts: Date.now(), data: d })); } catch {}
        setData(d); setError(errors.length ? errors.join(" · ") : "");
      } else {
        setError(errors.join(" · ") || "sem resposta");
      }
    };
    load();
    // painel fica aberto por dias: ao voltar pra aba, revalida só se o cache venceu
    const onVis = () => { if (!document.hidden) load(); };
    document.addEventListener("visibilitychange", onVis);
    return () => { cancelled = true; document.removeEventListener("visibilitychange", onVis); };
  }, []);

  return { data, error };
}

function IndicatorPill({ label, value, sub, color, icon, title }) {
  return (
    <div title={title} style={{display:"flex",alignItems:"center",gap:10,background:"var(--bg-card)",border:"1px solid var(--border)",
      borderRadius:24,padding:"6px 16px 6px 6px",flexShrink:0}}>
      <div style={{width:26,height:26,borderRadius:"50%",background:color,display:"flex",alignItems:"center",justifyContent:"center",flexShrink:0}}>{icon}</div>
      <div style={{display:"flex",flexDirection:"column",lineHeight:1.15}}>
        <span style={{fontSize:9,fontWeight:800,letterSpacing:0.8,color:"var(--text-3)"}}>{label}</span>
        <span style={{fontSize:13,fontWeight:800,color:"var(--text-1)",fontFamily:"'DM Mono',monospace",whiteSpace:"nowrap"}}>
          {value}{sub && <span style={{marginLeft:6,fontSize:10,fontWeight:600,color:"var(--text-3)",fontFamily:"inherit"}}>{sub}</span>}
        </span>
      </div>
    </div>
  );
}

function IndicatorsRow({ data, error }) {
  const pct = v => v==null ? "--" : Number(v).toLocaleString("pt-BR",{minimumFractionDigits:2,maximumFractionDigits:2})+"%";
  const refLabel = ym => { if(!ym) return ""; const [y,m]=ym.split("-"); return `Ref.: ${new Date(+y,+m-1,1).toLocaleDateString("pt-BR",{month:"short"}).replace(".","")}/${y}`; };
  const fail = !data && !!error;
  const failSub = fail ? "sem dados" : "";
  const failTitle = fail ? `Não consegui buscar no Banco Central. Detalhe: ${error}` : "";
  const cop = nextCopom();
  let copValue = "--", copSub = "", copTitle = "Calendário oficial do Copom";
  if (cop) {
    const d1 = new Date(cop.start+"T12:00:00"), d2 = new Date(cop.end+"T12:00:00");
    const mon = d2.toLocaleDateString("pt-BR",{month:"short"}).replace(".","");
    copValue = d1.getMonth()===d2.getMonth() ? `${d1.getDate()}–${d2.getDate()} ${mon}` : `${d1.getDate()}/${d1.getMonth()+1}–${d2.getDate()}/${d2.getMonth()+1}`;
    copSub = cop.days<=0 ? "em andamento" : cop.days===1 ? "amanhã" : `em ${cop.days} dias`;
    copTitle = `Reunião de ${d1.toLocaleDateString("pt-BR")} a ${d2.toLocaleDateString("pt-BR")} — decisão no 2º dia, 18h30`;
  }
  return (
    <div style={{display:"flex",gap:10,overflowX:"auto",scrollbarWidth:"none"}}>
      <IndicatorPill label="SELIC HOJE" value={pct(data?.selic?.value)} sub={failSub} color="#0891b2"
        title={failTitle||"Meta Selic vigente (Banco Central)"} icon={<Icon path={I.card} size={12} color="#fff"/>}/>
      <IndicatorPill label="IPCA 12M" value={pct(data?.ipca12m?.value)} sub={failSub} color="#be185d"
        title={failTitle||refLabel(data?.ipca12m?.ref)||"IPCA acumulado em 12 meses"} icon={<Icon path={I.trend} size={12} color="#fff"/>}/>
      <IndicatorPill label="IPCA NO ANO" value={pct(data?.ipcaAno?.value)} sub={failSub} color="#9333ea"
        title={failTitle||refLabel(data?.ipcaAno?.ref)||"IPCA acumulado no ano"} icon={<Icon path={I.trend} size={12} color="#fff"/>}/>
      <IndicatorPill label="PRÓX. COPOM" value={copValue} sub={copSub} color="#d97706"
        title={copTitle} icon={<Icon path={I.calendar} size={12} color="#fff"/>}/>
    </div>
  );
}

// ─── WEATHER ─────────────────────────────────────────────────────────────────
const WEATHER_CACHE_KEY = "weather_cache_v1";
const WEATHER_TTL = 20*60*1000;        // refresh temperature every 20min
const COORDS_CACHE_KEY = "weather_coords_v1";
const COORDS_TTL = 24*60*60*1000;      // only re-ask GPS once a day
let weatherMemCache = null;
let coordsMemCache = null;

function loadWeatherCache() {
  if (weatherMemCache) return weatherMemCache;
  try {
    const raw = localStorage.getItem(WEATHER_CACHE_KEY);
    if (raw) weatherMemCache = JSON.parse(raw);
  } catch {}
  return weatherMemCache;
}
function saveWeatherCache(data) {
  weatherMemCache = { data, ts: Date.now() };
  try { localStorage.setItem(WEATHER_CACHE_KEY, JSON.stringify(weatherMemCache)); } catch {}
}
function loadCoordsCache() {
  if (coordsMemCache) return coordsMemCache;
  try {
    const raw = localStorage.getItem(COORDS_CACHE_KEY);
    if (raw) coordsMemCache = JSON.parse(raw);
  } catch {}
  return coordsMemCache;
}
function saveCoordsCache(lat, lon) {
  coordsMemCache = { lat, lon, ts: Date.now() };
  try { localStorage.setItem(COORDS_CACHE_KEY, JSON.stringify(coordsMemCache)); } catch {}
}

const WEATHER_CODES = {0:"☀️ Céu limpo",1:"🌤 Quase limpo",2:"⛅ Parcialmente nublado",3:"☁️ Nublado",45:"🌫 Névoa",48:"🌫 Névoa com gelo",51:"🌦 Chuvisco leve",61:"🌧 Chuva leve",63:"🌧 Chuva moderada",65:"🌧 Chuva forte",71:"❄️ Neve leve",80:"🌦 Aguaceiros",95:"⛈ Tempestade"};

async function fetchWeatherForCoords(lat, lon, setWeather) {
  try {
    const r = await fetch(`https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&current=temperature_2m,relative_humidity_2m,weather_code,wind_speed_10m&timezone=auto`);
    const d = await r.json();
    const cur = d.current;
    let data = { temp:cur.temperature_2m, humidity:cur.relative_humidity_2m, wind:cur.wind_speed_10m, desc:WEATHER_CODES[cur.weather_code]||"🌡 Variável", unit:d.current_units?.temperature_2m||"°C" };
    saveWeatherCache(data); setWeather(data);
    // Reverse geocode (city name) — reuse cached city if we already have one to save a call
    const prevCity = loadWeatherCache()?.data?.city;
    if (prevCity) { data = { ...data, city: prevCity }; saveWeatherCache(data); setWeather(data); return; }
    const geo = await fetch(`https://nominatim.openstreetmap.org/reverse?lat=${lat}&lon=${lon}&format=json`);
    const gd  = await geo.json();
    data = { ...data, city: gd.address?.city||gd.address?.town||gd.address?.county||"Sua localização" };
    saveWeatherCache(data); setWeather(data);
  } catch { const d={error:"Erro ao buscar clima"}; saveWeatherCache(d); setWeather(d); }
}

function useWeather() {
  const cached = loadWeatherCache();
  const [weather, setWeather] = useState(cached?.data || null);
  useEffect(()=>{
    const w = loadWeatherCache();
    const freshWeather = w && (Date.now()-w.ts < WEATHER_TTL);
    if (freshWeather) { setWeather(w.data); return; }

    const coords = loadCoordsCache();
    const freshCoords = coords && (Date.now()-coords.ts < COORDS_TTL);
    if (freshCoords) {
      // We already have the user's location — just refresh the temperature, no new GPS prompt
      fetchWeatherForCoords(coords.lat, coords.lon, setWeather);
      return;
    }

    if(!navigator.geolocation){ const d={error:"GPS indisponível"}; saveWeatherCache(d); setWeather(d); return; }
    navigator.geolocation.getCurrentPosition(pos=>{
      const {latitude:lat,longitude:lon} = pos.coords;
      saveCoordsCache(lat,lon);
      fetchWeatherForCoords(lat,lon,setWeather);
    }, ()=>{ const d={error:"Permissão negada"}; saveWeatherCache(d); setWeather(d); });
  },[]);
  return weather;
}

// ─── DIARY CARDS ─────────────────────────────────────────────────────────────
function NoteColumn({ storageKey, title, placeholder, accent, emoji, hasCheck }) {
  const [entries, setEntries, synced] = useKV(storageKey+"_v1",[]);
  const [text, setText] = useState("");
  const [mood, setMood] = useState("🙂");
  const moods = ["😄","🙂","😐","😔","😤","🤔","🎉"];
  const showMoods = storageKey === "diary";

  const add = () => {
    if(!text.trim()) return;
    const e = {id:Date.now(), text, mood, done:false, date:nowISO()};
    const n = [e, ...entries];
    setEntries(n); setText("");
  };
  const del  = id => { setEntries(p=>p.filter(e=>e.id!==id)); };
  const tick = id => {
    const cur = entries.find(e=>e.id===id);
    const n = entries.map(e=>e.id===id?{...e,done:!e.done}:e);
    setEntries(n);
  };

  // Group by day
  const grouped = entries.reduce((acc, e) => {
    const d = new Date(e.date).toLocaleDateString("pt-BR",{weekday:"long",day:"numeric",month:"long",year:"numeric"});
    (acc[d] = acc[d] || []).push(e); return acc;
  }, {});

  return (
    <div>
      {/* Input box */}
      <div style={{background:"var(--bg-card)",border:"1px solid var(--border)",borderRadius:14,padding:16,marginBottom:24}}>
        <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:10}}>
          {showMoods && (
            <div style={{display:"flex",gap:5,flexWrap:"wrap"}}>
              {moods.map(m=><button key={m} onClick={()=>setMood(m)} style={{fontSize:20,background:mood===m?"var(--bg-input)":"none",border:mood===m?`1px solid ${accent}`:"1px solid transparent",borderRadius:8,padding:"3px 7px",cursor:"pointer"}}>{m}</button>)}
            </div>
          )}
          <span style={{fontSize:9,color:synced?"var(--green)":"var(--text-3)",marginLeft:"auto"}}>
            {synced?"☁ sync":"syncing..."}
          </span>
        </div>
        <textarea value={text} onChange={e=>setText(e.target.value)} placeholder={placeholder} rows={3}
          style={{...inp,resize:"vertical",marginBottom:10,fontSize:13}}
          onKeyDown={e=>{if(e.ctrlKey&&e.key==="Enter")add();}}/>
        <div style={{display:"flex",justifyContent:"space-between",alignItems:"center"}}>
          <span style={{fontSize:10,color:"var(--text-3)"}}>{entries.length} registro{entries.length!==1?"s":""}</span>
          <button onClick={add} style={{...btn(accent),padding:"8px 20px"}}>+ Salvar</button>
        </div>
      </div>

      {/* Cards grouped by day */}
      {Object.entries(grouped).map(([date, es]) => (
        <div key={date} style={{marginBottom:28}}>
          {/* Day header */}
          <div style={{display:"flex",alignItems:"center",gap:10,marginBottom:12}}>
            <div style={{height:1,flex:1,background:"var(--border-2)"}}/>
            <span style={{fontSize:10,color:accent,letterSpacing:2,fontWeight:800,whiteSpace:"nowrap"}}>{date.toUpperCase()}</span>
            <div style={{height:1,flex:1,background:"var(--border-2)"}}/>
          </div>
          {/* Cards row — masonry-like, no stretching */}
          <div style={{columns:"300px",columnGap:12}}>
            {es.map(e=>(
              <div key={e.id} style={{
                breakInside:"avoid",
                background:"var(--bg-card)",
                border:"1px solid var(--border)",
                borderRadius:12,
                padding:"12px 14px",
                marginBottom:12,
                display:"flex",
                gap:10,
                alignItems:"flex-start",
                opacity: e.done ? 0.55 : 1,
              }}>
                {hasCheck && (
                  <button onClick={()=>tick(e.id)} style={{width:20,height:20,borderRadius:5,border:`2px solid ${e.done?"var(--green)":"var(--border)"}`,background:e.done?"var(--green)":"transparent",cursor:"pointer",display:"flex",alignItems:"center",justifyContent:"center",flexShrink:0,marginTop:2}}>
                    {e.done&&<Icon path={I.check} size={11} color="#fff"/>}
                  </button>
                )}
                {showMoods && <span style={{fontSize:20,flexShrink:0,lineHeight:1.4}}>{e.mood}</span>}
                <div style={{flex:1,minWidth:0}}>
                  <p style={{margin:0,color:"var(--text-1)",lineHeight:1.65,fontSize:13,whiteSpace:"pre-wrap",wordBreak:"break-word",textDecoration:e.done?"line-through":"none"}}>{e.text}</p>
                  <span style={{fontSize:10,color:"var(--text-3)",marginTop:5,display:"block"}}>
                    🕐 {new Date(e.date).toLocaleTimeString("pt-BR",{hour:"2-digit",minute:"2-digit"})}
                  </span>
                </div>
                <button onClick={()=>del(e.id)} style={{background:"none",border:"none",color:"var(--text-3)",cursor:"pointer",flexShrink:0,marginTop:2}}>
                  <Icon path={I.trash} size={12}/>
                </button>
              </div>
            ))}
          </div>
        </div>
      ))}
      {entries.length===0&&<Empty text="Nenhum registro ainda"/>}
    </div>
  );
}


// ─── DAY BOARD (whiteboard de post-its por dia) ───────────────────────────────
const DB_BOARD_KEY = 'dayboard_v1';

// Cores dos post-its
const POST_COLORS = [
  '#FFE066','#FFB347','#FF6B6B','#C3E88D','#89DDFF','#C792EA','#F78C6C','#80CBC4',
];

// loadBoards / saveBoards — localStorage only (fast local access)
// Cloud sync is handled by useKV inside DayBoardPage
function loadBoards() {
  try { const r = localStorage.getItem(DB_BOARD_KEY); return r ? JSON.parse(r) : {}; } catch { return {}; }
}
function saveBoards(boards) {
  try { localStorage.setItem(DB_BOARD_KEY, JSON.stringify(boards)); } catch {}
}

function todayKey() {
  return new Date().toISOString().slice(0, 10); // YYYY-MM-DD
}

function fmtBoardDate(key) {
  const [y,m,d] = key.split('-');
  const dt = new Date(Number(y), Number(m)-1, Number(d));
  return dt.toLocaleDateString('pt-BR', {weekday:'long', day:'numeric', month:'long', year:'numeric'});
}

function DayBoardCanvas({ dayKey, readOnly, onAddNode }) {
  const [nodes,      setNodes]      = useState([]);
  const [edges,      setEdges]      = useState([]);
  const [selected,   setSelected]   = useState(null);
  const [editing,    setEditing]    = useState(null);
  const [connecting, setConnecting] = useState(null);
  const [pan,        setPan]        = useState({ x:40, y:40 });
  const [scale,      setScale]      = useState(1);

  const ref = useRef({});
  ref.current = { nodes, edges, pan, scale, selected, editing, connecting, readOnly };

  const containerRef = useRef(null);
  const mouseDrag    = useRef(null);
  const savingRef    = useRef(false); // true briefly after local save — avoid self-clobber from poll
  const loadedOnceRef = useRef(false);

  // Initial load: localStorage first (instant), then cloud (authoritative)
  useEffect(() => {
    loadedOnceRef.current = false;
    const b = loadBoards()[dayKey] || { nodes:[], edges:[] };
    setNodes(b.nodes||[]); setEdges(b.edges||[]);
    setSelected(null); setEditing(null); setConnecting(null);
    setPan({x:40,y:40}); setScale(1);

    KV.get(DB_BOARD_KEY).then(cloud => {
      if (cloud && cloud[dayKey]) {
        const cb = cloud[dayKey];
        setNodes(cb.nodes||[]);
        setEdges(cb.edges||[]);
        const all = loadBoards(); all[dayKey] = cb;
        try { localStorage.setItem(DB_BOARD_KEY, JSON.stringify(all)); } catch {}
      }
      loadedOnceRef.current = true;
    });
  }, [dayKey]);

  // Save to localStorage + cloud whenever nodes/edges change (debounced via savingRef)
  useEffect(() => {
    if (!loadedOnceRef.current) return; // don't save before initial cloud pull completes
    const boards = loadBoards();
    boards[dayKey] = { nodes, edges };
    try { localStorage.setItem(DB_BOARD_KEY, JSON.stringify(boards)); } catch {}
    savingRef.current = true;
    KV.set(DB_BOARD_KEY, boards).finally(() => {
      setTimeout(() => { savingRef.current = false; }, 1200);
    });
  }, [nodes, edges, dayKey]);

  // Poll cloud every 5s for this specific day — pick up changes from other devices
  useEffect(() => {
    const id = setInterval(() => {
      if (document.hidden) return; // aba oculta: não gasta função
      if (savingRef.current) return; // don't clobber an in-flight local save
      // Don't interrupt active editing
      if (ref.current.editing) return;
      KV.get(DB_BOARD_KEY).then(cloud => {
        if (!cloud || !cloud[dayKey]) return;
        const cb = cloud[dayKey];
        const newStr = JSON.stringify({nodes:cb.nodes||[], edges:cb.edges||[]});
        const curStr = JSON.stringify({nodes:ref.current.nodes, edges:ref.current.edges});
        if (newStr !== curStr) {
          setNodes(cb.nodes||[]);
          setEdges(cb.edges||[]);
          const all = loadBoards(); all[dayKey] = cb;
          try { localStorage.setItem(DB_BOARD_KEY, JSON.stringify(all)); } catch {}
        }
      });
    }, 30000);
    return () => clearInterval(id);
  }, [dayKey]);

  // Re-sync on focus/visibility change
  useEffect(() => {
    const onFocus = () => {
      if (ref.current.editing) return;
      KV.get(DB_BOARD_KEY).then(cloud => {
        if (!cloud || !cloud[dayKey]) return;
        const cb = cloud[dayKey];
        setNodes(cb.nodes||[]);
        setEdges(cb.edges||[]);
      });
    };
    window.addEventListener('focus', onFocus);
    document.addEventListener('visibilitychange', () => { if(!document.hidden) onFocus(); });
    return () => window.removeEventListener('focus', onFocus);
  }, [dayKey]);

  const nextColor = n => POST_COLORS[n % POST_COLORS.length];
  const makeNode  = (x, y, color, text) => ({
    id: Date.now()+Math.random(), x, y, w:160, h:110,
    color: color||nextColor(0), text:text||'',
  });
  const toWorld = (cx, cy) => ({
    x:(cx-ref.current.pan.x)/ref.current.scale,
    y:(cy-ref.current.pan.y)/ref.current.scale,
  });

  // Expose addNode to parent button
  useEffect(() => {
    if (!onAddNode) return;
    onAddNode(() => {
      const { pan, scale, nodes } = ref.current;
      const col = nodes.length % 4;
      const row = Math.floor(nodes.length / 4);
      const node = makeNode(
        (-pan.x/scale)+40+col*200,
        (-pan.y/scale)+40+row*140,
        nextColor(nodes.length)
      );
      setNodes(n => [...n, node]);
      setSelected(node.id); setEditing(node.id);
    });
  }, [onAddNode]);

  // Mouse wheel zoom
  useEffect(() => {
    const el = containerRef.current; if(!el) return;
    const onWheel = (e) => {
      e.preventDefault();
      const factor = e.deltaY < 0 ? 1.12 : 0.9;
      const rect = el.getBoundingClientRect();
      const cx = e.clientX - rect.left;
      const cy = e.clientY - rect.top;
      setScale(prev => {
        const next = Math.min(3, Math.max(0.25, prev * factor));
        const ratio = next / prev;
        setPan(p => ({ x: cx-(cx-p.x)*ratio, y: cy-(cy-p.y)*ratio }));
        return next;
      });
    };
    el.addEventListener('wheel', onWheel, { passive:false });
    return () => el.removeEventListener('wheel', onWheel);
  }, []);

  // Global mouse move/up
  useEffect(() => {
    const onMove = (e) => {
      const d = mouseDrag.current; if(!d) return;
      const dx = e.clientX-d.sx, dy = e.clientY-d.sy;
      if (d.kind==='pan') setPan({ x:d.ox+dx, y:d.oy+dy });
      else if (d.kind==='node') {
        const s = ref.current.scale;
        setNodes(ns => ns.map(n => n.id===d.id ? {...n,x:d.ox+dx/s,y:d.oy+dy/s} : n));
      }
    };
    const onUp = () => { mouseDrag.current = null; };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup',   onUp);
    return () => { window.removeEventListener('mousemove',onMove); window.removeEventListener('mouseup',onUp); };
  }, []);

  // Touch events — completely separate from mouse/pointer
  useEffect(() => {
    const el = containerRef.current; if(!el) return;
    const dist  = (a,b) => Math.hypot(a.clientX-b.clientX, a.clientY-b.clientY);
    const midXY = (a,b,r) => ({ x:(a.clientX+b.clientX)/2-r.left, y:(a.clientY+b.clientY)/2-r.top });

    const ts = {
      fingers:0, panOx:0, panOy:0, t0x:0, t0y:0,
      lastDist:0, lastMidX:0, lastMidY:0,
      nodeDrag:null, isPanning:false, moved:false,
    };

    const onTouchStart = (e) => {
      ts.fingers = e.touches.length;
      ts.moved   = false;
      if (e.touches.length === 2) {
        e.preventDefault();
        ts.nodeDrag = null; ts.isPanning = false;
        const [a,b] = [e.touches[0],e.touches[1]];
        const r = el.getBoundingClientRect();
        ts.lastDist = dist(a,b);
        const m = midXY(a,b,r); ts.lastMidX=m.x; ts.lastMidY=m.y;
        ts.panOx = ref.current.pan.x; ts.panOy = ref.current.pan.y;
      } else if (e.touches.length === 1) {
        const t = e.touches[0];
        ts.t0x=t.clientX; ts.t0y=t.clientY;
        ts.panOx=ref.current.pan.x; ts.panOy=ref.current.pan.y;
        const nodeEl = t.target.closest('[data-nid]');
        if (nodeEl && !ref.current.readOnly && !ref.current.editing) {
          const nid  = nodeEl.getAttribute('data-nid');
          const node = ref.current.nodes.find(n => String(n.id)===nid);
          if (node) { ts.nodeDrag={id:node.id,ox:node.x,oy:node.y}; ts.isPanning=false; return; }
        }
        ts.nodeDrag = null; ts.isPanning = !ref.current.editing;
      }
    };

    const onTouchMove = (e) => {
      e.preventDefault();
      ts.fingers = e.touches.length;
      if (e.touches.length === 2) {
        const [a,b] = [e.touches[0],e.touches[1]];
        const r = el.getBoundingClientRect();
        const newDist = dist(a,b);
        const m = midXY(a,b,r);
        if (ts.lastDist > 0) {
          const f = newDist/ts.lastDist;
          const pdx=m.x-ts.lastMidX, pdy=m.y-ts.lastMidY;
          setScale(prev => {
            const next = Math.min(3, Math.max(0.25, prev*f));
            const ratio = next/prev;
            setPan(p => ({
              x: m.x-(ts.lastMidX-p.x)*ratio+pdx,
              y: m.y-(ts.lastMidY-p.y)*ratio+pdy,
            }));
            return next;
          });
        }
        ts.lastDist=newDist; ts.lastMidX=m.x; ts.lastMidY=m.y;
      } else if (e.touches.length === 1) {
        const t = e.touches[0];
        const dx = t.clientX-ts.t0x, dy = t.clientY-ts.t0y;
        if (!ts.moved && Math.hypot(dx,dy)>8) ts.moved=true;
        if (!ts.moved) return;
        if (ts.nodeDrag) {
          const s=ref.current.scale;
          setNodes(ns=>ns.map(n=>n.id===ts.nodeDrag.id?{...n,x:ts.nodeDrag.ox+dx/s,y:ts.nodeDrag.oy+dy/s}:n));
        } else if (ts.isPanning && !ref.current.editing) {
          setPan({ x:ts.panOx+dx, y:ts.panOy+dy });
        }
      }
    };

    const onTouchEnd = (e) => {
      ts.fingers = e.touches.length;
      if (e.touches.length < 2) ts.lastDist=0;
      // Tap detection
      if (!ts.moved && e.changedTouches.length===1) {
        const t = e.changedTouches[0];
        const nodeEl = t.target.closest('[data-nid]');
        if (nodeEl) {
          const nid = nodeEl.getAttribute('data-nid');
          if (ref.current.connecting) connectNodes(nid);
          else setSelected(prev => String(prev)===nid ? null : nid);
        } else {
          setSelected(null);
          if (ref.current.connecting) setConnecting(null);
        }
      }
      if (e.touches.length===0) { ts.nodeDrag=null; ts.isPanning=false; ts.moved=false; }
      if (e.touches.length===1) { const t=e.touches[0]; ts.t0x=t.clientX; ts.t0y=t.clientY; ts.panOx=ref.current.pan.x; ts.panOy=ref.current.pan.y; ts.nodeDrag=null; ts.isPanning=!ref.current.editing; }
    };

    el.addEventListener('touchstart', onTouchStart, {passive:false});
    el.addEventListener('touchmove',  onTouchMove,  {passive:false});
    el.addEventListener('touchend',   onTouchEnd,   {passive:true});
    el.addEventListener('touchcancel',onTouchEnd,   {passive:true});
    return () => {
      el.removeEventListener('touchstart', onTouchStart);
      el.removeEventListener('touchmove',  onTouchMove);
      el.removeEventListener('touchend',   onTouchEnd);
      el.removeEventListener('touchcancel',onTouchEnd);
    };
  }, []);

  const onBgMouseDown = (e) => {
    if (e.button!==0||e.target!==e.currentTarget) return;
    if (ref.current.connecting) { setConnecting(null); return; }
    setSelected(null);
    mouseDrag.current = { kind:'pan', ox:ref.current.pan.x, oy:ref.current.pan.y, sx:e.clientX, sy:e.clientY };
  };

  const onBgDblClick = (e) => {
    if (e.target!==e.currentTarget||readOnly) return;
    const r=containerRef.current.getBoundingClientRect();
    const {x,y}=toWorld(e.clientX-r.left, e.clientY-r.top);
    const node=makeNode(x-80,y-55,nextColor(ref.current.nodes.length));
    setNodes(n=>[...n,node]); setSelected(node.id); setEditing(node.id);
  };

  const onNodeMouseDown = (e, node) => {
    if (e.button!==0) return;
    const {editing,connecting,readOnly}=ref.current;
    if (readOnly) return;
    if (editing===node.id) return;
    if (connecting) { connectNodes(String(node.id)); return; }
    e.stopPropagation();
    mouseDrag.current = { kind:'node', id:node.id, ox:node.x, oy:node.y, sx:e.clientX, sy:e.clientY };
  };

  const deleteNode = (id) => {
    setNodes(n=>n.filter(x=>x.id!==id));
    setEdges(e=>e.filter(x=>x.from!==id&&x.to!==id));
    setSelected(s=>s===id?null:s);
    setEditing(v=>v===id?null:v);
  };

  const addConnectedNode = (src) => {
    if (readOnly) return;
    const child=makeNode(src.x+src.w+50,src.y,src.color);
    setNodes(n=>[...n,child]);
    setEdges(e=>[...e,{id:Date.now()+Math.random(),from:src.id,to:child.id}]);
    setSelected(child.id); setEditing(child.id);
  };

  const connectNodes = (toId) => {
    const fromId = ref.current.connecting;
    if (!fromId) return;
    setConnecting(null);
    if (String(fromId)===String(toId)) return;
    setEdges(prev => {
      const dup=prev.find(e=>(String(e.from)===String(fromId)&&String(e.to)===String(toId))||(String(e.from)===String(toId)&&String(e.to)===String(fromId)));
      return dup ? prev : [...prev,{id:Date.now()+Math.random(),from:fromId,to:toId}];
    });
  };

  const changeColor = (id,c) => setNodes(n=>n.map(x=>x.id===id?{...x,color:c}:x));
  const updateText  = (id,t) => setNodes(n=>n.map(x=>x.id===id?{...x,text:t}:x));
  const getCenter   = n => ({cx:n.x+n.w/2,cy:n.y+n.h/2});

  return (
    <div ref={containerRef} style={{
        position:'relative',width:'100%',height:'100%',overflow:'hidden',
        background:'#eef3f8',
        backgroundImage:'radial-gradient(circle,#b8cedd 1px,transparent 1px)',
        backgroundSize:'28px 28px',
        touchAction:'none', userSelect:'none', cursor:'default',
      }}
      onMouseDown={onBgMouseDown}
      onDoubleClick={onBgDblClick}
    >
      {connecting && (
        <div style={{position:'absolute',top:10,left:'50%',transform:'translateX(-50%)',zIndex:40,
            background:'#7c3aed',color:'#fff',borderRadius:20,padding:'7px 18px',
            fontSize:13,fontWeight:600,pointerEvents:'none',boxShadow:'0 4px 20px #7c3aed55'}}>
          Toque no post-it destino para conectar 🔗
        </div>
      )}
      <div style={{position:'absolute',bottom:8,right:8,zIndex:20,display:'flex',gap:6,alignItems:'center'}}>
        <button onClick={()=>{setPan({x:40,y:40});setScale(1);}}
          style={{background:'rgba(255,255,255,0.9)',border:'1px solid #dde',borderRadius:8,
            color:'#64748b',fontSize:11,padding:'3px 9px',cursor:'pointer'}}>↺</button>
        <div style={{background:'rgba(255,255,255,0.85)',border:'1px solid #e2e8f0',borderRadius:8,
            padding:'3px 8px',fontSize:10,color:'#94a3b8',pointerEvents:'none'}}>
          {Math.round(scale*100)}% · {nodes.length} post-it{nodes.length!==1?'s':''}
        </div>
      </div>
      <svg style={{position:'absolute',inset:0,width:'100%',height:'100%',pointerEvents:'none',zIndex:1,overflow:'visible'}}>
        <defs>
          <marker id="dbArr" markerWidth="7" markerHeight="7" refX="6" refY="3" orient="auto">
            <path d="M0,0 L0,6 L7,3 z" fill="#94a3b8"/>
          </marker>
        </defs>
        <g transform={"translate("+pan.x+","+pan.y+") scale("+scale+")"}>
          {edges.map(e=>{
            const f=nodes.find(n=>n.id===e.from),t=nodes.find(n=>n.id===e.to);
            if(!f||!t) return null;
            const fc=getCenter(f),tc=getCenter(t),mx=(fc.cx+tc.cx)/2;
            return <path key={e.id} d={"M"+fc.cx+" "+fc.cy+" C"+mx+" "+fc.cy+","+mx+" "+tc.cy+","+tc.cx+" "+tc.cy}
              stroke="#94a3b8" strokeWidth={1.5/scale} fill="none"
              strokeDasharray={(5/scale)+","+(3/scale)} markerEnd="url(#dbArr)" opacity={0.75}/>;
          })}
        </g>
      </svg>
      {nodes.map(node=>{
        const isSel  = String(selected)===String(node.id);
        const isEdit = String(editing)===String(node.id);
        const isConn = String(connecting)===String(node.id);
        const tx=pan.x+node.x*scale, ty=pan.y+node.y*scale;
        const nw=node.w*scale, nh=node.h*scale;
        const fz=Math.max(11*scale,10);
        const br=Math.max(9*scale,8);
        return (
          <div key={node.id} data-nid={String(node.id)} style={{
              position:'absolute',left:tx,top:ty,width:nw,height:nh,
              background:node.color, borderRadius:br,
              boxShadow:isSel?'0 0 0 3px #3a8fd4,0 6px 24px #0003':isConn?'0 0 0 3px #7c3aed,0 6px 24px #0003':'0 2px 10px #0002',
              display:'flex',flexDirection:'column',zIndex:isSel?20:3,transition:'box-shadow .1s',
            }}
            onMouseDown={e=>onNodeMouseDown(e,node)}
            onClick={e=>{e.stopPropagation();if(ref.current.connecting)connectNodes(String(node.id));else setSelected(s=>String(s)===String(node.id)?null:node.id);}}
            onDoubleClick={e=>{e.stopPropagation();if(!readOnly)setEditing(node.id);}}
          >
            <div style={{height:Math.max(20*scale,20),flexShrink:0,background:'rgba(0,0,0,0.10)',
                borderRadius:br+"px "+br+"px 0 0",display:'flex',alignItems:'center',
                justifyContent:isSel&&!readOnly?'space-between':'flex-start',
                padding:"0 "+Math.max(6*scale,6)+"px",gap:4}}>
              <span style={{fontSize:Math.max(9*scale,9),opacity:.35}}>⠿</span>
              {isSel&&!readOnly&&(
                <div style={{display:'flex',gap:Math.max(3*scale,3),flexWrap:'wrap',justifyContent:'flex-end'}}>
                  {POST_COLORS.map(c=>(
                    <div key={c}
                      onMouseDown={e=>{e.stopPropagation();changeColor(node.id,c);}}
                      onTouchEnd={e=>{e.stopPropagation();e.preventDefault();changeColor(node.id,c);}}
                      style={{width:Math.max(10*scale,10),height:Math.max(10*scale,10),borderRadius:'50%',background:c,cursor:'pointer',flexShrink:0,
                        border:node.color===c?Math.max(1.5*scale,1.5)+"px solid rgba(0,0,0,0.55)":"1px solid rgba(0,0,0,0.15)"}}/>
                  ))}
                </div>
              )}
            </div>
            <div style={{flex:1,padding:Math.max(5*scale,5)+"px "+Math.max(8*scale,7)+"px",overflow:'hidden'}}>
              {isEdit&&!readOnly?(
                <textarea autoFocus value={node.text}
                  onChange={e=>updateText(node.id,e.target.value)}
                  onBlur={()=>setEditing(null)}
                  onKeyDown={e=>{if(e.key==='Escape')setEditing(null);e.stopPropagation();}}
                  onMouseDown={e=>e.stopPropagation()}
                  onTouchStart={e=>e.stopPropagation()}
                  style={{width:'100%',height:'100%',background:'transparent',border:'none',outline:'none',
                    resize:'none',fontSize:fz,fontFamily:'inherit',color:'rgba(0,0,0,0.78)',lineHeight:1.45,padding:0}}/>
              ):(
                <div style={{fontSize:fz,color:'rgba(0,0,0,0.75)',lineHeight:1.45,wordBreak:'break-word',whiteSpace:'pre-wrap',height:'100%',overflow:'hidden'}}>
                  {node.text||<span style={{opacity:.3,fontStyle:'italic'}}>toque 2× para editar</span>}
                </div>
              )}
            </div>
            {!readOnly&&!isEdit&&(
              <div style={{display:'flex',gap:Math.max(3*scale,3),
                  padding:Math.max(3*scale,4)+"px "+Math.max(5*scale,5)+"px "+Math.max(4*scale,5)+"px",
                  flexShrink:0,borderTop:"1px solid rgba(0,0,0,0.08)",background:'rgba(0,0,0,0.05)',
                  borderRadius:"0 0 "+br+"px "+br+"px"}}
                onMouseDown={e=>e.stopPropagation()}
                onTouchStart={e=>e.stopPropagation()}>
                <button
                  onTouchEnd={e=>{e.stopPropagation();e.preventDefault();addConnectedNode(node);}}
                  onClick={e=>{e.stopPropagation();addConnectedNode(node);}}
                  style={{flex:1,background:'rgba(58,143,212,0.85)',border:'none',borderRadius:Math.max(5*scale,5),
                    color:'#fff',fontSize:Math.max(9*scale,10),fontWeight:700,
                    padding:Math.max(2*scale,4)+"px "+Math.max(4*scale,4)+"px",cursor:'pointer',whiteSpace:'nowrap'}}>
                  + Fio
                </button>
                <button
                  onTouchEnd={e=>{e.stopPropagation();e.preventDefault();setConnecting(node.id);}}
                  onClick={e=>{e.stopPropagation();setConnecting(node.id);}}
                  style={{background:'rgba(124,58,237,0.8)',border:'none',borderRadius:Math.max(5*scale,5),
                    color:'#fff',fontSize:Math.max(9*scale,10),
                    padding:Math.max(2*scale,4)+"px "+Math.max(5*scale,6)+"px",cursor:'pointer'}}>
                  🔗
                </button>
                <button
                  onTouchEnd={e=>{e.stopPropagation();e.preventDefault();deleteNode(node.id);}}
                  onClick={e=>{e.stopPropagation();deleteNode(node.id);}}
                  style={{background:'rgba(220,38,38,0.7)',border:'none',borderRadius:Math.max(5*scale,5),
                    color:'#fff',fontSize:Math.max(9*scale,10),
                    padding:Math.max(2*scale,4)+"px "+Math.max(5*scale,6)+"px",cursor:'pointer'}}>
                  ✕
                </button>
              </div>
            )}
          </div>
        );
      })}
      {nodes.length===0&&!readOnly&&(
        <div style={{position:'absolute',inset:0,display:'flex',flexDirection:'column',
            alignItems:'center',justifyContent:'center',pointerEvents:'none',gap:8}}>
          <div style={{fontSize:44,opacity:.1}}>📌</div>
          <div style={{fontSize:13,color:'#94a3b8',textAlign:'center',lineHeight:1.8}}>
            Toque em <b>+ Post-it</b> para começar<br/>
            <span style={{fontSize:11,opacity:.7}}>Desktop: duplo clique no fundo</span>
          </div>
        </div>
      )}
      {nodes.length===0&&readOnly&&(
        <div style={{position:'absolute',inset:0,display:'flex',alignItems:'center',justifyContent:'center',pointerEvents:'none'}}>
          <span style={{fontSize:12,color:'#94a3b8'}}>Board vazio neste dia</span>
        </div>
      )}
    </div>
  );
}

function DayBoardPage() {
  const [allBoards, setAllBoards] = useState(loadBoards);
  const today  = todayKey();
  const [viewKey, setViewKey] = useState(today);
  const [showHistory, setShowHistory] = useState(false);
  const [kvSynced, setKvSynced] = useState(false);

  // On mount: pull boards from cloud, merge with local
  useEffect(() => {
    KV.get(DB_BOARD_KEY).then(cloud => {
      if (cloud && typeof cloud === 'object') {
        const local = loadBoards();
        // Merge: cloud wins for same day, local adds days cloud doesn't have
        const merged = { ...local, ...cloud };
        saveBoards(merged);
        setAllBoards(merged);
      }
      setKvSynced(true);
    });
  }, []);

  const refreshBoards = () => setAllBoards(loadBoards());

  // All days that have data, sorted desc
  const historyKeys = Object.keys(allBoards)
    .filter(k => (allBoards[k]?.nodes||[]).length > 0)
    .sort((a,b) => b.localeCompare(a));

  const isToday = viewKey === today;

  const addNodeFnRef = useRef(null);
  const handleAddNode = () => { if(addNodeFnRef.current) addNodeFnRef.current(); };

  return (
    <div style={{ display:'flex', flexDirection:'column', height:'calc(100vh - 196px)', minHeight:400 }}>
      {/* Header bar */}
      <div style={{ display:'flex', alignItems:'center', gap:8, marginBottom:8, flexWrap:'wrap' }}>
        {/* Today / History toggle */}
        <button onClick={()=>{setViewKey(today);setShowHistory(false);}} style={{...btn(isToday&&!showHistory?'var(--accent)':'var(--bg-card)'),border:`1px solid ${isToday&&!showHistory?'var(--accent)':'var(--border)'}`,color:isToday&&!showHistory?'#fff':'var(--text-2)',padding:'7px 16px',fontSize:13,borderRadius:20}}>
          📌 Hoje
        </button>
        <button onClick={()=>setShowHistory(h=>!h)} style={{...btn(showHistory?'var(--purple)':'var(--bg-card)'),border:`1px solid ${showHistory?'var(--purple)':'var(--border)'}`,color:showHistory?'#fff':'var(--text-2)',padding:'7px 16px',fontSize:13,borderRadius:20}}>
          🗂 {historyKeys.length>0?`(${historyKeys.length})`:''}
        </button>
        {/* External Add button — only on today's board */}
        {isToday && !showHistory && (
          <button onClick={handleAddNode}
            style={{background:'#3a8fd4',border:'none',borderRadius:20,color:'#fff',
              fontSize:13,fontWeight:700,padding:'7px 18px',cursor:'pointer',
              boxShadow:'0 2px 10px #3a8fd433',display:'flex',alignItems:'center',gap:6}}>
            📌 + Post-it
          </button>
        )}
        {/* Reset view */}
        {isToday && !showHistory && (
          <button onClick={()=>{ if(addNodeFnRef.current) { /* trigger reset via canvas */ } }}
            style={{background:'transparent',border:'1px solid var(--border)',borderRadius:20,
              color:'var(--text-3)',fontSize:12,padding:'6px 12px',cursor:'pointer'}}
            title="Centralizar vista"
            id="wb-reset-btn">
            ↺
          </button>
        )}
        {/* Date label */}
        <span style={{fontSize:12,color:'var(--text-3)',marginLeft:2}}>
          {isToday&&!showHistory?new Date().toLocaleDateString('pt-BR',{weekday:'short',day:'numeric',month:'short'}):showHistory?'Selecione um dia':fmtBoardDate(viewKey)}
        </span>

        {/* Nav arrows when viewing history */}
        {!showHistory && viewKey !== today && (
          <div style={{ marginLeft: 'auto', display: 'flex', gap: 6 }}>
            {(() => {
              const idx = historyKeys.indexOf(viewKey);
              return (<>
                {idx > 0 && <button onClick={()=>setViewKey(historyKeys[idx-1])} style={{ ...btn('var(--bg-card)'), border:'1px solid var(--border)', color:'var(--text-2)', padding:'6px 14px', borderRadius:12, fontSize:12 }}>← Mais recente</button>}
                {idx < historyKeys.length-1 && <button onClick={()=>setViewKey(historyKeys[idx+1])} style={{ ...btn('var(--bg-card)'), border:'1px solid var(--border)', color:'var(--text-2)', padding:'6px 14px', borderRadius:12, fontSize:12 }}>Mais antigo →</button>}
                <button onClick={()=>{setViewKey(today);setShowHistory(false);}} style={{ ...btn('var(--accent)'), padding:'6px 14px', borderRadius:12, fontSize:12 }}>Ir para Hoje</button>
              </>);
            })()}
          </div>
        )}
      </div>

      {/* History grid */}
      {showHistory && (
        <div style={{ marginBottom: 14 }}>
          {historyKeys.length === 0 && <Empty text="Nenhum dia registrado ainda"/>}
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
            {historyKeys.map(k => {
              const board = allBoards[k] || {};
              const count = (board.nodes||[]).length;
              const isActive = k === viewKey && !showHistory;
              return (
                <button key={k} onClick={() => { setViewKey(k); setShowHistory(false); }}
                  style={{ background: 'var(--bg-card)', border: `1px solid ${isActive?'var(--accent)':'var(--border)'}`, borderRadius: 12, padding: '10px 16px', cursor: 'pointer', textAlign: 'left', minWidth: 160 }}>
                  <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-1)', marginBottom: 3 }}>{fmtBoardDate(k)}</div>
                  <div style={{ fontSize: 11, color: 'var(--text-3)' }}>📌 {count} post-it{count!==1?'s':''}</div>
                  {/* Mini preview: colored dots */}
                  <div style={{ display:'flex', gap:3, marginTop:6, flexWrap:'wrap' }}>
                    {(board.nodes||[]).slice(0,8).map(n=>(
                      <div key={n.id} style={{ width:10,height:10,borderRadius:3,background:n.color,flexShrink:0 }} title={n.text?.slice(0,30)}/>
                    ))}
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Canvas */}
      {!showHistory && (
        <div style={{ flex: 1, border: '1px solid var(--border)', borderRadius: 16, overflow: 'hidden', position: 'relative' }}
          onMouseUp={refreshBoards}>
          <DayBoardCanvas key={viewKey} dayKey={viewKey} readOnly={!isToday}
          onAddNode={fn=>{addNodeFnRef.current=fn;}}/>
          {!isToday && (
            <div style={{ position:'absolute', top:10, right:14, background:'var(--purple)', color:'#fff', fontSize:11, fontWeight:700, padding:'4px 12px', borderRadius:20, letterSpacing:1, pointerEvents:'none', zIndex:30 }}>
              📖 LEITURA — {fmtBoardDate(viewKey)}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

// ─── IDEIAS — CARDS ──────────────────────────────────────────────────────────
function IdeasCards({ storageKey="ideas_v1" }) {
  const [entries, setEntries, synced] = useKV(storageKey,[]);
  const [text, setText]   = useState("");
  const [tag, setTag]     = useState("");
  const [editing, setEditing] = useState(null);
  const [editText, setEditText] = useState("");
  const [editTag, setEditTag]   = useState("");

  const add = () => {
    if(!text.trim()) return;
    const e={id:Date.now(),text,tag,mood:"💡",date:nowISO()};
    const n=[e,...entries]; setEntries(n); setText(""); setTag("");
    pushJarbasRecadoFromMention(text, { pagina:"ideas", itemId:e.id });
  };
  const del = id=>{ setEntries(p=>p.filter(e=>e.id!==id)); };
  const openEdit = e=>{ setEditing(e); setEditText(e.text); setEditTag(e.tag||""); };
  const saveEdit = ()=>{
    const n=entries.map(e=>e.id===editing.id?{...e,text:editText,tag:editTag}:e);
    setEntries(n); setEditing(null);
  };

  return (
    <div>
      <div style={{background:"var(--bg-card)",border:"1px solid var(--border)",borderRadius:14,padding:18,marginBottom:20}}>
        <textarea value={text} onChange={e=>setText(e.target.value)} placeholder="Anote uma ideia..." rows={3}
          style={{...inp,resize:"none",marginBottom:10}} onKeyDown={e=>{if(e.ctrlKey&&e.key==="Enter")add();}}/>
        <JarbasMentionHint texto={text}/>
        <div style={{display:"flex",gap:10,alignItems:"center",marginTop:10}}>
          <input style={{...inp,flex:1}} placeholder="Tag (opcional)" value={tag} onChange={e=>setTag(e.target.value)}/>
          <button onClick={add} style={{...btn("var(--purple)"),padding:"10px 20px",whiteSpace:"nowrap"}}>+ Salvar</button>
        </div>
      </div>
      <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fill,minmax(260px,1fr))",gap:14}}>
        {entries.map(e=>(
          <div key={e.id} style={{background:"var(--bg-card)",border:"1px solid rgba(160,112,224,0.3)",borderRadius:14,padding:16,display:"flex",flexDirection:"column",gap:10}}>
            {e.tag&&<span style={{background:"rgba(160,112,224,0.15)",border:"1px solid rgba(160,112,224,0.3)",borderRadius:20,padding:"2px 10px",fontSize:10,color:"var(--purple)",fontWeight:700,letterSpacing:1,alignSelf:"flex-start"}}>{e.tag.toUpperCase()}</span>}
            <p style={{margin:0,color:"var(--text-1)",lineHeight:1.7,fontSize:14,whiteSpace:"pre-wrap",flex:1}}>{e.text}</p>
            <div style={{display:"flex",justifyContent:"space-between",alignItems:"center"}}>
              <span style={{fontSize:10,color:"var(--text-3)"}}>{new Date(e.date).toLocaleDateString("pt-BR")} {new Date(e.date).toLocaleTimeString("pt-BR",{hour:"2-digit",minute:"2-digit"})}</span>
              <div style={{display:"flex",gap:6}}>
                <button onClick={()=>openEdit(e)} style={{background:"var(--accent-dim)",border:"1px solid var(--accent-bdr)",borderRadius:8,padding:"4px 10px",color:"var(--accent)",fontSize:11,cursor:"pointer"}}>✏️ Editar</button>
                <button onClick={()=>del(e.id)} style={{background:"none",border:"none",color:"var(--text-3)",cursor:"pointer"}}><Icon path={I.trash} size={14}/></button>
              </div>
            </div>
          </div>
        ))}
        {entries.length===0&&<div style={{gridColumn:"1/-1",textAlign:"center",color:"var(--text-3)",padding:"40px 0",fontSize:14}}>Nenhuma ideia ainda. Anote a primeira! 💡</div>}
      </div>
      {editing&&<Modal title="Editar Ideia" onClose={()=>setEditing(null)}>
        <div style={{display:"flex",flexDirection:"column",gap:14}}>
          <textarea style={{...inp,resize:"vertical"}} rows={6} value={editText} onChange={e=>setEditText(e.target.value)}/>
          <input style={inp} placeholder="Tag" value={editTag} onChange={e=>setEditTag(e.target.value)}/>
          <button onClick={saveEdit} style={btn()}>Salvar</button>
        </div>
      </Modal>}
    </div>
  );
}

// ─── LEMBRETES — CARDS ───────────────────────────────────────────────────────
function RemindersCards() {
  const [entries, setEntries, synced] = useKV("reminders_v1",[]);
  const [text, setText]   = useState("");
  const [editing, setEditing] = useState(null);
  const [editText, setEditText] = useState("");
  const [filter, setFilter]   = useState("all");

  const add = () => {
    if(!text.trim()) return;
    const e={id:Date.now(),text,mood:"🔔",done:false,date:nowISO()};
    const n=[e,...entries]; setEntries(n); setText("");
  };
  const tick = id=>{
    const cur=entries.find(e=>e.id===id);
    const n=entries.map(e=>e.id===id?{...e,done:!e.done}:e);
    setEntries(n);
  };
  const del = id=>{ setEntries(p=>p.filter(e=>e.id!==id)); };
  const openEdit = e=>{ setEditing(e); setEditText(e.text); };
  const saveEdit = ()=>{
    const n=entries.map(e=>e.id===editing.id?{...e,text:editText}:e);
    setEntries(n); setEditing(null);
  };
  const filtered = filter==="all"?entries: filter==="done"?entries.filter(e=>e.done): entries.filter(e=>!e.done);

  return (
    <div>
      <div style={{background:"var(--bg-card)",border:"1px solid var(--border)",borderRadius:14,padding:18,marginBottom:16}}>
        <textarea value={text} onChange={e=>setText(e.target.value)} placeholder="Adicione um lembrete..." rows={2}
          style={{...inp,resize:"none",marginBottom:10}} onKeyDown={e=>{if(e.ctrlKey&&e.key==="Enter")add();}}/>
        <div style={{display:"flex",justifyContent:"flex-end"}}>
          <button onClick={add} style={{...btn("var(--yellow)"),padding:"10px 20px",color:"#000"}}>+ Salvar</button>
        </div>
      </div>
      <div style={{display:"flex",gap:6,marginBottom:16}}>
        {[["all","Todos"],["todo","Pendentes"],["done","Feitos"]].map(([id,l])=>(
          <button key={id} onClick={()=>setFilter(id)} style={{background:filter===id?"var(--yellow)":"var(--bg-card)",border:"none",borderRadius:20,padding:"5px 14px",color:filter===id?"#000":"var(--text-2)",fontSize:12,fontWeight:600,cursor:"pointer"}}>{l}</button>
        ))}
        <span style={{marginLeft:"auto",fontSize:11,color:"var(--text-3)",alignSelf:"center"}}>{entries.filter(e=>!e.done).length} pendentes</span>
      </div>
      <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fill,minmax(260px,1fr))",gap:14}}>
        {filtered.map(e=>(
          <div key={e.id} style={{background:"var(--bg-card)",border:`1px solid ${e.done?"var(--border-2)":"rgba(240,192,64,0.3)"}`,borderRadius:14,padding:16,opacity:e.done?0.6:1,transition:"opacity .2s"}}>
            <div style={{display:"flex",gap:10,alignItems:"flex-start",marginBottom:10}}>
              <button onClick={()=>tick(e.id)} style={{width:24,height:24,borderRadius:6,border:`2px solid ${e.done?"var(--green)":"var(--yellow)"}`,background:e.done?"var(--green)":"transparent",cursor:"pointer",display:"flex",alignItems:"center",justifyContent:"center",flexShrink:0,marginTop:1}}>
                {e.done&&<Icon path={I.check} size={13} color="#fff"/>}
              </button>
              <p style={{margin:0,color:"var(--text-1)",lineHeight:1.7,fontSize:14,flex:1,textDecoration:e.done?"line-through":"none",whiteSpace:"pre-wrap"}}>{e.text}</p>
            </div>
            <div style={{display:"flex",justifyContent:"space-between",alignItems:"center"}}>
              <span style={{fontSize:10,color:"var(--text-3)"}}>{new Date(e.date).toLocaleDateString("pt-BR")} {new Date(e.date).toLocaleTimeString("pt-BR",{hour:"2-digit",minute:"2-digit"})}</span>
              <div style={{display:"flex",gap:6}}>
                <button onClick={()=>openEdit(e)} style={{background:"var(--accent-dim)",border:"1px solid var(--accent-bdr)",borderRadius:8,padding:"4px 10px",color:"var(--accent)",fontSize:11,cursor:"pointer"}}>✏️</button>
                <button onClick={()=>del(e.id)} style={{background:"none",border:"none",color:"var(--text-3)",cursor:"pointer"}}><Icon path={I.trash} size={14}/></button>
              </div>
            </div>
          </div>
        ))}
        {filtered.length===0&&<div style={{gridColumn:"1/-1",textAlign:"center",color:"var(--text-3)",padding:"40px 0",fontSize:14}}>Nenhum lembrete aqui.</div>}
      </div>
      {editing&&<Modal title="Editar Lembrete" onClose={()=>setEditing(null)}>
        <div style={{display:"flex",flexDirection:"column",gap:14}}>
          <textarea style={{...inp,resize:"vertical"}} rows={4} value={editText} onChange={e=>setEditText(e.target.value)}/>
          <button onClick={saveEdit} style={btn()}>Salvar</button>
        </div>
      </Modal>}
    </div>
  );
}

// ─── DIARY PAGE ───────────────────────────────────────────────────────────────
// ─── TEMAS PAGE ───────────────────────────────────────────────────────────────
// ─── CONTAGEM REGRESSIVA (página à esquerda do Menu) ────────────────────────────────────
function CountdownPanel() {
  const [items, setItems] = useKV("countdowns_v1", []);
  const list = Array.isArray(items) ? items : [];
  const [now, setNow] = useState(Date.now());
  const [adding, setAdding] = useState(false);
  const [title, setTitle] = useState("");
  const [date, setDate] = useState("");
  const [time, setTime] = useState("");
  useEffect(() => { const t = setInterval(()=>setNow(Date.now()), 1000); return () => clearInterval(t); }, []);

  const targetOf = (c) => new Date(`${c.date}T${c.time || "00:00"}:00`).getTime();
  const add = () => {
    if (!title.trim() || !date) return;
    setItems(prev => [...(Array.isArray(prev)?prev:[]), { id:"cd_"+Date.now(), title:title.trim(), date, time: time || "" }]);
    setTitle(""); setDate(""); setTime(""); setAdding(false);
  };
  const remove = (id) => setItems(prev => (Array.isArray(prev)?prev:[]).filter(c=>c.id!==id));

  const sorted = [...list].sort((a,b) => {
    const ta = targetOf(a), tb = targetOf(b);
    const pa = ta < now, pb = tb < now;
    if (pa !== pb) return pa ? 1 : -1;
    return pa ? tb - ta : ta - tb;
  });
  const pad2 = n => String(n).padStart(2,"0");
  const COLORS = ["#2563eb","#7c3aed","#059669","#d97706","#dc2626","#0891b2","#be185d","#065f46"];

  return (
    <div style={{display:"flex",flexDirection:"column",gap:16}}>
      <div>
        <button onClick={()=>setAdding(a=>!a)}
          style={{...btn(),display:"flex",alignItems:"center",gap:8,padding:"10px 20px",borderRadius:30}}>
          <Icon path={I.plus} size={14}/> Nova contagem
        </button>
      </div>
      {adding && (
        <div style={{background:"var(--bg-card)",border:"1px solid var(--border)",borderRadius:14,padding:16,
          display:"flex",gap:10,flexWrap:"wrap",alignItems:"flex-end"}}>
          <div style={{flex:"2 1 200px"}}>
            <label style={{fontSize:11,color:"var(--text-3)",letterSpacing:2,fontWeight:700,display:"block",marginBottom:6}}>O QUE É</label>
            <input autoFocus style={inp} placeholder="Ex: Viagem, Aniversário, Entrega..." value={title}
              onChange={e=>setTitle(e.target.value)} onKeyDown={e=>{ if(e.key==="Enter") add(); }}/>
          </div>
          <div style={{flex:"1 1 150px"}}>
            <label style={{fontSize:11,color:"var(--text-3)",letterSpacing:2,fontWeight:700,display:"block",marginBottom:6}}>DATA</label>
            <input type="date" style={inp} value={date} onChange={e=>setDate(e.target.value)}/>
          </div>
          <div style={{flex:"1 1 110px"}}>
            <label style={{fontSize:11,color:"var(--text-3)",letterSpacing:2,fontWeight:700,display:"block",marginBottom:6}}>HORA (opcional)</label>
            <input type="time" style={inp} value={time} onChange={e=>setTime(e.target.value)}/>
          </div>
          <button onClick={add} disabled={!title.trim()||!date} style={{...btn(),padding:"10px 24px",fontWeight:700}}>Adicionar</button>
        </div>
      )}

      {sorted.length===0 ? (
        <div style={{textAlign:"center",padding:"60px 0",color:"var(--text-3)"}}>
          <div style={{fontSize:48,opacity:.15,marginBottom:12}}>⏳</div>
          <div style={{fontSize:14}}>Nenhuma contagem ainda. Clique em + Nova contagem.</div>
        </div>
      ) : (
        <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fill,minmax(300px,1fr))",gap:14}}>
          {sorted.map((c, idx) => {
            const color = COLORS[idx % COLORS.length];
            const target = targetOf(c);
            const diff = target - now;
            const passed = diff < 0;
            const abs = Math.abs(diff);
            const d = Math.floor(abs/86400000);
            const h = Math.floor(abs%86400000/3600000);
            const m = Math.floor(abs%3600000/60000);
            const sec = Math.floor(abs%60000/1000);
            const label = new Date(target).toLocaleString("pt-BR", c.time
              ? {weekday:"short",day:"2-digit",month:"long",year:"numeric",hour:"2-digit",minute:"2-digit"}
              : {weekday:"short",day:"2-digit",month:"long",year:"numeric"});
            return (
              <div key={c.id} style={{background:"var(--bg-card)",border:"1px solid var(--border)",borderTop:`4px solid ${color}`,
                borderRadius:14,padding:18,display:"flex",flexDirection:"column",gap:12,boxShadow:"0 2px 8px #0001",position:"relative",opacity:passed?0.7:1}}>
                <button onClick={()=>remove(c.id)} title="Apagar"
                  style={{position:"absolute",top:10,right:10,width:22,height:22,borderRadius:"50%",background:"var(--bg-input)",
                    border:"1px solid var(--border)",display:"flex",alignItems:"center",justifyContent:"center",cursor:"pointer"}}>
                  <Icon path={I.x} size={11} color="var(--text-3)"/>
                </button>
                <div style={{paddingRight:24}}>
                  <h3 style={{margin:0,fontSize:16,fontWeight:800,color:"var(--text-1)",lineHeight:1.3}}>{c.title}</h3>
                  <div className="cap1" style={{fontSize:12,color:"var(--text-3)",marginTop:4,textTransform:"none"}}>{label}</div>
                </div>
                <div style={{display:"grid",gridTemplateColumns:"repeat(4,1fr)",gap:8}}>
                  {[[d,"dias"],[h,"horas"],[m,"min"],[sec,"seg"]].map(([v,l])=>(
                    <div key={l} style={{background:"var(--bg-sub)",borderRadius:10,padding:"10px 4px",textAlign:"center"}}>
                      <div style={{fontSize:24,fontWeight:800,color,lineHeight:1,fontVariantNumeric:"tabular-nums"}}>{l==="dias"?v:pad2(v)}</div>
                      <div style={{fontSize:10,color:"var(--text-3)",marginTop:4,letterSpacing:1,textTransform:"uppercase"}}>{l}</div>
                    </div>
                  ))}
                </div>
                <div style={{fontSize:11,color:passed?"var(--text-3)":color,fontWeight:700}}>
                  {passed ? "Já passou (tempo decorrido)" : "Faltam"}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

function CountdownPage({ onBackToMenu }) {
  return (
    <div style={{padding:"20px"}}>
      <CountdownPanel/>
    </div>
  );
}


// ─── DIÁRIO V2 — timeline pessoal ──────────────────────────────────────────────
const DIARY_SECRET_PATTERNS = [
  /gh[pousr]_[A-Za-z0-9]{20,}/g,           // GitHub tokens
  /sk-[A-Za-z0-9]{20,}/g,                  // OpenAI-style keys
  /AIza[0-9A-Za-z\-_]{30,}/g,              // Google API keys
  /xox[baprs]-[A-Za-z0-9-]{10,}/g,         // Slack tokens
  /\b[A-Za-z0-9+/]{40,}={0,2}\b/g,         // long base64-like blobs
  /\b(?=[A-Za-z0-9]{32,}\b)(?=[a-zA-Z]*[0-9])(?=[0-9]*[a-zA-Z])[A-Za-z0-9]{32,}\b/g, // long alnum mixed strings
];
function maskDiarySecrets(text) {
  let masked = text, found = false;
  DIARY_SECRET_PATTERNS.forEach(re => {
    masked = masked.replace(re, () => { found = true; return "••••••••••••"; });
  });
  return { masked, found };
}

function computeStreak(entries) {
  const days = new Set(entries.map(e=>toDateStr(new Date(e.date))));
  let streak = 0, d = new Date();
  while (days.has(toDateStr(d))) { streak++; d.setDate(d.getDate()-1); }
  return streak;
}

const DIARY_MOODS = ["😄","🙂","😐","😔","😤","🤔","🎉"];
const DIARY_PAGE_SIZE = 15; // day-groups per page

const DIARY_TYPES = [
  { id:"pensamento",    icon:"💭", label:"Pensamento" },
  { id:"acontecimento", icon:"📍", label:"Acontecimento" },
  { id:"ideia",         icon:"💡", label:"Ideia" },
  { id:"conquista",     icon:"🏆", label:"Conquista" },
  { id:"viagem",        icon:"✈️", label:"Viagem" },
  { id:"trabalho",      icon:"💼", label:"Trabalho" },
  { id:"link",          icon:"🔗", label:"Link" },
  { id:"nota_tecnica",  icon:"💻", label:"Nota técnica" },
];

// Conteúdo de um dia no livro: registros, o que foi concluído/agendado e campo para escrever naquele dia.
function DiaryDayBody({ ds, isToday, items, done, evs, onAdd, onEdit, onDelete, onPin, openWrite }) {
  const [open, setOpen] = useState(!!openWrite);
  const [txt, setTxt] = useState("");
  const [mood, setMood] = useState("🙂");
  const save = () => { if (!txt.trim()) return; onAdd(ds, txt, mood); setTxt(""); if (!openWrite) setOpen(false); };
  return (
    <>
      {items.map(e=><DiaryEntryRow key={e.id} e={e} isToday={isToday} onEdit={onEdit} onDelete={onDelete} onPin={onPin}/>)}
      {done.map(t=><div key={"t"+t.id} className="wbook-done">✓ {t.text}</div>)}
      {evs.map(e=><div key={"e"+e.id} className="wbook-done">📅 {e.time?`${e.time} · `:""}{e.title}</div>)}
      {open ? (
        <div className="wbook-write">
          <div style={{display:"flex",gap:4,flexWrap:"wrap",marginBottom:6}}>
            {DIARY_MOODS.map(m=>(
              <button key={m} onClick={()=>setMood(m)} style={{fontSize:15,background:mood===m?"var(--bg-input)":"none",border:mood===m?"1px solid var(--accent)":"1px solid transparent",borderRadius:8,padding:"1px 5px",cursor:"pointer"}}>{m}</button>
            ))}
          </div>
          <textarea value={txt} onChange={e=>setTxt(e.target.value)} rows={3} placeholder="Escreva neste dia..." autoFocus={!openWrite}
            style={{...inp,fontSize:13,resize:"vertical",marginBottom:6}} onKeyDown={e=>{ if (e.ctrlKey&&e.key==="Enter") save(); }}/>
          <div style={{display:"flex",gap:8}}>
            <button onClick={save} style={{...btn("var(--accent)"),padding:"5px 16px",fontSize:12}}>Salvar</button>
            {!openWrite && <button onClick={()=>{setOpen(false);setTxt("");}} style={{background:"none",border:"none",color:"var(--text-3)",fontSize:12,cursor:"pointer"}}>Cancelar</button>}
          </div>
        </div>
      ) : (
        <button className="wbook-add" onClick={()=>setOpen(true)}>+ escrever</button>
      )}
      {items.length===0 && done.length===0 && evs.length===0 && !open && <div className="wbook-lines" aria-hidden="true"/>}
    </>
  );
}

function DiaryEntryRow({ e, isToday, onEdit, onDelete, onPin }) {
  const [expanded, setExpanded] = useState(false);
  const [revealed, setRevealed] = useState(false);
  const [editing, setEditing] = useState(false);
  const [editText, setEditText] = useState(e.text);
  const { masked, found } = maskDiarySecrets(e.text);
  const showText = found && !revealed ? masked : e.text;
  const time = new Date(e.date).toLocaleTimeString("pt-BR",{hour:"2-digit",minute:"2-digit"});
  const typeDef = DIARY_TYPES.find(t=>t.id===e.type);

  const saveEdit = () => {
    if (!editText.trim()) return;
    onEdit(e.id, editText.trim());
    setEditing(false);
  };

  return (
    <div style={{display:"flex",gap:12,position:"relative"}}>
      <div style={{display:"flex",flexDirection:"column",alignItems:"center",width:44,flexShrink:0}}>
        <span style={{fontSize:10,color:"var(--text-3)",whiteSpace:"nowrap"}}>{time}</span>
        <div style={{width:8,height:8,borderRadius:"50%",background:isToday?"var(--accent)":"var(--border-2)",margin:"4px 0"}}/>
        <div style={{width:2,flex:1,background:"var(--border-2)",minHeight:14}}/>
      </div>
      <div style={{flex:1,minWidth:0,paddingBottom:16}}>
        <div onClick={()=>!editing && setExpanded(x=>!x)}
          style={{cursor:editing?"default":"pointer",display:"flex",gap:8,alignItems:"flex-start"}}>
          <span style={{fontSize:16,flexShrink:0,lineHeight:1.4}}>{e.mood}</span>
          <div style={{flex:1,minWidth:0}}>
            <div style={{display:"flex",alignItems:"center",gap:6,flexWrap:"wrap"}}>
              {e.pinned && <Icon path={I.pin} size={11} color="var(--yellow)"/>}
              {typeDef && <span style={{fontSize:11,color:"var(--text-3)"}}>{typeDef.icon} {typeDef.label}</span>}
            </div>
            {editing ? (
              <textarea value={editText} onChange={ev=>setEditText(ev.target.value)} rows={3}
                onClick={ev=>ev.stopPropagation()}
                style={{...inp,fontSize:13,resize:"vertical",marginBottom:6}}/>
            ) : (
              <p style={{margin:0,color:"var(--text-1)",lineHeight:1.55,fontSize:13,whiteSpace:"pre-wrap",wordBreak:"break-word",
                display: expanded?"block":"-webkit-box", WebkitLineClamp: expanded?"unset":1, WebkitBoxOrient:"vertical", overflow: expanded?"visible":"hidden"}}>
                {showText}
              </p>
            )}
            {found && !editing && (
              <button onClick={ev=>{ev.stopPropagation();setRevealed(r=>!r);}}
                style={{display:"flex",alignItems:"center",gap:4,background:"none",border:"none",color:"var(--text-3)",
                  fontSize:10,cursor:"pointer",padding:0,marginTop:4}}>
                <Icon path={I.lock} size={10}/> {revealed?"Ocultar":"🔐 Informação técnica protegida — mostrar"}
              </button>
            )}
            {e.tag && !editing && (
              <span style={{display:"inline-block",fontSize:10,color:"var(--accent)",background:"var(--accent-dim)",
                borderRadius:8,padding:"1px 8px",marginTop:6}}>#{e.tag}</span>
            )}
            {expanded && !editing && (
              <div style={{display:"flex",gap:14,marginTop:8,flexWrap:"wrap"}}>
                <button onClick={ev=>{ev.stopPropagation();onPin(e.id);}}
                  style={{background:"none",border:"none",color:e.pinned?"var(--yellow)":"var(--text-3)",fontSize:11,cursor:"pointer",padding:0,display:"flex",alignItems:"center",gap:4}}>
                  <Icon path={I.pin} size={11}/> {e.pinned?"Desafixar":"Fixar"}
                </button>
                <button onClick={ev=>{ev.stopPropagation();setEditText(e.text);setEditing(true);}}
                  style={{background:"none",border:"none",color:"var(--text-3)",fontSize:11,cursor:"pointer",padding:0,display:"flex",alignItems:"center",gap:4}}>
                  <Icon path={I.edit} size={11}/> Editar
                </button>
                <button onClick={ev=>{ev.stopPropagation();onDelete(e.id);}}
                  style={{background:"none",border:"none",color:"var(--red)",fontSize:11,cursor:"pointer",padding:0,display:"flex",alignItems:"center",gap:4}}>
                  <Icon path={I.trash} size={11}/> Excluir
                </button>
              </div>
            )}
            {editing && (
              <div style={{display:"flex",gap:8}}>
                <button onClick={saveEdit} style={{...btn(),padding:"5px 14px",fontSize:12}}>Salvar</button>
                <button onClick={()=>setEditing(false)} style={{background:"none",border:"1px solid var(--border)",borderRadius:10,padding:"5px 14px",fontSize:12,color:"var(--text-2)",cursor:"pointer"}}>Cancelar</button>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

function DiaryStatBar({ label, count, max, color }) {
  const pct = max>0 ? Math.round((count/max)*100) : 0;
  return (
    <div style={{marginBottom:10}}>
      <div style={{display:"flex",justifyContent:"space-between",fontSize:12,marginBottom:4}}>
        <span style={{color:"var(--text-2)"}}>{label}</span>
        <span style={{color:"var(--text-3)",fontWeight:700}}>{count}</span>
      </div>
      <div style={{height:8,borderRadius:4,background:"var(--bg-input)",overflow:"hidden"}}>
        <div style={{width:`${pct}%`,height:"100%",background:color,borderRadius:4}}/>
      </div>
    </div>
  );
}

function DiaryResumoModal({ entries, onClose }) {
  const total = entries.length;

  const typeCounts = {};
  entries.forEach(e=>{ const t = e.type || "outros"; typeCounts[t] = (typeCounts[t]||0)+1; });
  const typeLabel = (id) => id==="outros" ? "Sem tipo" : (DIARY_TYPES.find(t=>t.id===id)?.label || id);
  const typeList = Object.entries(typeCounts).sort((a,b)=>b[1]-a[1]);
  const maxType = typeList[0]?.[1] || 1;

  const moodCounts = {};
  entries.forEach(e=>{ moodCounts[e.mood] = (moodCounts[e.mood]||0)+1; });
  const moodList = Object.entries(moodCounts).sort((a,b)=>b[1]-a[1]);
  const maxMood = moodList[0]?.[1] || 1;

  const dayCounts = {};
  entries.forEach(e=>{ const k=toDateStr(new Date(e.date)); dayCounts[k]=(dayCounts[k]||0)+1; });
  const topDays = Object.entries(dayCounts).sort((a,b)=>b[1]-a[1]).slice(0,5);
  const maxDay = topDays[0]?.[1] || 1;

  const tagCounts = {};
  entries.forEach(e=>{ if (e.tag) tagCounts[e.tag] = (tagCounts[e.tag]||0)+1; });
  const topTags = Object.entries(tagCounts).sort((a,b)=>b[1]-a[1]).slice(0,8);

  const firstDate = entries.length ? new Date(Math.min(...entries.map(e=>new Date(e.date).getTime()))) : null;

  return (
    <Modal title="Resumo do Diário" onClose={onClose} wide>
      <div style={{fontSize:12,color:"var(--text-3)",marginBottom:20}}>
        {total} registro{total!==1?"s":""}{firstDate?` desde ${firstDate.toLocaleDateString("pt-BR",{day:"2-digit",month:"long",year:"numeric"})}`:""}
      </div>

      {total===0 ? <Empty text="Ainda não há registros suficientes para gerar um resumo."/> : (
        <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:28}}>
          <div>
            <div style={{fontSize:11,fontWeight:800,color:"var(--text-3)",letterSpacing:1,marginBottom:12}}>TIPOS DE REGISTRO</div>
            {typeList.map(([id,count])=>(
              <DiaryStatBar key={id} label={typeLabel(id)} count={count} max={maxType} color="var(--accent)"/>
            ))}
          </div>

          <div>
            <div style={{fontSize:11,fontWeight:800,color:"var(--text-3)",letterSpacing:1,marginBottom:12}}>HUMOR</div>
            {moodList.map(([m,count])=>(
              <DiaryStatBar key={m} label={m} count={count} max={maxMood} color="var(--yellow)"/>
            ))}
          </div>

          <div>
            <div style={{fontSize:11,fontWeight:800,color:"var(--text-3)",letterSpacing:1,marginBottom:12}}>DIAS MAIS ATIVOS</div>
            {topDays.map(([d,count])=>(
              <DiaryStatBar key={d} label={new Date(d+"T12:00").toLocaleDateString("pt-BR",{day:"2-digit",month:"short"})} count={count} max={maxDay} color="var(--green)"/>
            ))}
          </div>

          <div>
            <div style={{fontSize:11,fontWeight:800,color:"var(--text-3)",letterSpacing:1,marginBottom:12}}>TAGS RECORRENTES</div>
            {topTags.length===0
              ? <div style={{fontSize:12,color:"var(--text-3)"}}>Nenhuma tag usada ainda.</div>
              : (
                <div style={{display:"flex",flexWrap:"wrap",gap:8}}>
                  {topTags.map(([t,count])=>(
                    <span key={t} style={{fontSize:11,background:"var(--accent-dim)",color:"var(--accent)",borderRadius:12,padding:"4px 12px",fontWeight:600}}>
                      #{t} <span style={{opacity:0.7}}>({count})</span>
                    </span>
                  ))}
                </div>
              )}
          </div>
        </div>
      )}
    </Modal>
  );
}

// ─── ANOTAÇÕES — várias notas com título, busca e fixar (ao lado do Diário) ────
const noteText = html => { const d = document.createElement("div"); d.innerHTML = (html || "").replace(/<br\s*\/?>|<\/(?:div|p|li|h\d)>/gi, " "); return (d.textContent || "").replace(/\s+/g, " ").trim(); };
const escHtml = s => String(s).replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;");
const dockToolBtn = { background:"var(--bg-input)", border:"1px solid var(--border)", borderRadius:8, width:32, height:28,
  display:"flex", alignItems:"center", justifyContent:"center", cursor:"pointer", color:"var(--text-2)", fontSize:13, padding:0 };

function NoteEditor({ note, onChange, onBack }) {
  const edRef = useRef(null);
  const timer = useRef(null);
  const dirty = useRef(false);
  const [title, setTitle] = useState(note.title || "");
  const titleRef = useRef(title); titleRef.current = title;
  useEffect(() => { if (edRef.current) edRef.current.innerHTML = note.html || ""; }, [note.id]); // eslint-disable-line
  const flush = () => {
    if (timer.current) { clearTimeout(timer.current); timer.current = null; }
    if (!dirty.current) return;
    dirty.current = false;
    onChange({ title: titleRef.current, html: edRef.current ? edRef.current.innerHTML : "" });
  };
  const flushRef = useRef(flush); flushRef.current = flush;
  const schedule = () => { dirty.current = true; if (timer.current) clearTimeout(timer.current); timer.current = setTimeout(() => flushRef.current(), 600); };
  useEffect(() => () => flushRef.current(), []);
  const exec = (cmd, val=null) => { edRef.current?.focus(); try { document.execCommand(cmd, false, val); } catch {} schedule(); };
  const highlight = () => { edRef.current?.focus(); try { document.execCommand("hiliteColor", false, "#fde68a"); } catch { try { document.execCommand("backColor", false, "#fde68a"); } catch {} } schedule(); };
  return (
    <div>
      <div style={{display:"flex",alignItems:"center",gap:8,marginBottom:8}}>
        <button onClick={()=>{ flush(); onBack(); }} style={{background:"none",border:"none",color:"var(--accent)",fontSize:12.5,fontWeight:700,cursor:"pointer",padding:0}}>← Notas</button>
        <input value={title} onChange={e=>{ setTitle(e.target.value); schedule(); }} placeholder="Título da nota"
          style={{...inp,flex:1,fontSize:13,fontWeight:700,padding:"6px 10px"}}/>
      </div>
      <div style={{display:"flex",gap:6,marginBottom:8,flexWrap:"wrap"}}>
        <button onClick={()=>exec("bold")} title="Negrito" style={{...dockToolBtn,fontWeight:800}}>B</button>
        <button onClick={()=>exec("underline")} title="Sublinhado" style={{...dockToolBtn,textDecoration:"underline"}}>S</button>
        <button onClick={highlight} title="Grifar" style={{...dockToolBtn,width:"auto",padding:"0 6px"}}><span style={{background:"#fde68a",color:"#000",padding:"0 4px",borderRadius:3,fontSize:11}}>abc</span></button>
        <button onClick={()=>exec("insertUnorderedList")} title="Lista" style={dockToolBtn}><Icon path={I.list} size={13}/></button>
      </div>
      <div ref={edRef} contentEditable suppressContentEditableWarning onInput={schedule} onBlur={()=>flushRef.current()}
        className="diary-notes-editor"
        style={{minHeight:260,maxHeight:"52vh",overflowY:"auto",fontSize:13,lineHeight:1.6,color:"var(--text-1)",
          background:"var(--bg-input)",border:"1px solid var(--border)",borderRadius:10,padding:12,outline:"none"}}/>
    </div>
  );
}

function DiaryNotesPanel({ notes: kv, bare }) {
  const [list, setList, synced] = kv;
  const arr = Array.isArray(list) ? list : [];
  const [openId, setOpenId] = useState(null);
  const [q, setQ] = useState("");
  const [confirmId, setConfirmId] = useState(null);
  const ql = q.trim().toLowerCase();
  const shown = arr.filter(n => !ql || `${n.title||""} ${noteText(n.html)}`.toLowerCase().includes(ql))
    .sort((a,b) => (b.pinned?1:0)-(a.pinned?1:0) || new Date(b.updated||0)-new Date(a.updated||0));
  const create = () => {
    const n = { id:Date.now(), title:"", html:"", pinned:false, created:nowISO(), updated:nowISO() };
    setList(prev => [n, ...(Array.isArray(prev)?prev:[])]); setOpenId(n.id);
  };
  const cur = arr.find(n => n.id === openId);
  const wrapStyle = bare ? {} : {background:"var(--bg-card)",border:"1px solid var(--border)",borderRadius:16,padding:14};
  const head = !bare && (
    <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:8}}>
      <div style={{fontSize:14,fontWeight:800,color:"var(--text-1)"}}>Anotações / Rascunhos</div>
      <span style={{fontSize:9,color:synced?"var(--green)":"var(--text-3)"}}>{synced?"☁ sync":"syncing..."}</span>
    </div>
  );
  if (cur) {
    return (
      <div style={wrapStyle}>{head}
        <NoteEditor key={cur.id} note={cur}
          onChange={patch=>setList(prev=>(Array.isArray(prev)?prev:[]).map(n=>n.id===cur.id?{...n,...patch,updated:nowISO()}:n))}
          onBack={()=>{ setList(prev=>(Array.isArray(prev)?prev:[]).filter(n=>n.id!==cur.id || (n.title||"").trim() || noteText(n.html))); setOpenId(null); }}/>
      </div>
    );
  }
  return (
    <div style={wrapStyle}>{head}
      <div style={{display:"flex",gap:6,marginBottom:10}}>
        <input value={q} onChange={e=>setQ(e.target.value)} placeholder="Buscar nas notas..." style={{...inp,flex:1,fontSize:12,padding:"7px 10px"}}/>
        <button onClick={create} style={{...btn(),padding:"6px 12px",fontSize:12}}>+ Nova</button>
      </div>
      <div style={{display:"flex",flexDirection:"column",gap:7,maxHeight:"58vh",overflowY:"auto"}}>
        {shown.map(n=>{
          const txt = noteText(n.html);
          return (
            <div key={n.id} onClick={()=>setOpenId(n.id)} className="hov-host"
              style={{background:"var(--bg-input)",border:"1px solid var(--border)",borderRadius:10,padding:"8px 10px",cursor:"pointer"}}>
              <div style={{display:"flex",alignItems:"center",gap:6}}>
                <div style={{flex:1,minWidth:0,fontSize:13,fontWeight:800,color:"var(--text-1)",overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>{n.pinned?"📌 ":""}{n.title||txt.slice(0,40)||"Sem título"}</div>
                <button className="hov-x" title={n.pinned?"Desafixar":"Fixar no topo"} onClick={e=>{e.stopPropagation(); setList(prev=>(Array.isArray(prev)?prev:[]).map(x=>x.id===n.id?{...x,pinned:!x.pinned}:x));}}
                  style={{background:"none",border:"none",cursor:"pointer",fontSize:12,padding:0}}>📌</button>
                {confirmId===n.id
                  ? <button onClick={e=>{e.stopPropagation(); setList(prev=>(Array.isArray(prev)?prev:[]).filter(x=>x.id!==n.id)); setConfirmId(null);}} style={{background:"var(--red,#dc2626)",color:"#fff",border:"none",borderRadius:6,fontSize:10.5,fontWeight:700,padding:"2px 7px",cursor:"pointer"}}>Apagar?</button>
                  : <button className="hov-x" title="Apagar" onClick={e=>{e.stopPropagation(); setConfirmId(n.id); setTimeout(()=>setConfirmId(c=>c===n.id?null:c),3000);}} style={{background:"none",border:"none",color:"var(--text-3)",cursor:"pointer",padding:0}}><Icon path={I.trash} size={12}/></button>}
              </div>
              {txt && <div style={{fontSize:11.5,color:"var(--text-2)",marginTop:3,lineHeight:1.4,display:"-webkit-box",WebkitLineClamp:2,WebkitBoxOrient:"vertical",overflow:"hidden"}}>{txt}</div>}
              <div style={{fontSize:10,color:"var(--text-3)",marginTop:4}}>{n.updated?new Date(n.updated).toLocaleDateString("pt-BR",{day:"2-digit",month:"2-digit"}):""}</div>
            </div>
          );
        })}
        {shown.length===0 && <div style={{textAlign:"center",color:"var(--text-3)",fontSize:12,padding:"18px 0"}}>{ql?"Nenhuma nota encontrada.":"Nenhuma nota ainda. Toque em “+ Nova”."}</div>}
      </div>
    </div>
  );
}

// ─── LEMBRETES — agrupados por quando vencem, com adiar; agenda quando tem data ─────
const REM_GROUPS = [["atrasado","Atrasados","var(--red,#dc2626)"],["hoje","Hoje","var(--accent)"],["amanha","Amanhã","var(--text-2)"],["proximos","Próximos","var(--text-2)"],["sem","Sem data","var(--text-3)"]];
function DiaryRemindersPanel({ rem: kv, setEvents, onAdd, bare }) {
  const [raw, setEntries, synced] = kv;
  const entries = Array.isArray(raw) ? raw : [];
  const [text, setText] = useState("");
  const [mDate, setMDate] = useState("");
  const [mTime, setMTime] = useState("");
  const [showSched, setShowSched] = useState(false);
  const [filter, setFilter] = useState("todo");
  const [editing, setEditing] = useState(null);
  const [editText, setEditText] = useState("");
  const [editDate, setEditDate] = useState("");
  const [editTime, setEditTime] = useState("");
  const now = new Date();
  const parsed = parseWhen(text, now);

  const add = () => {
    const base = parsed.text || text.trim();
    if (!base) return;
    onAdd(base, mDate || parsed.date || "", mDate ? mTime : (mTime || parsed.time || ""));
    setText(""); setMDate(""); setMTime(""); setShowSched(false);
  };
  const evs = fn => setEvents(prev => fn(Array.isArray(prev) ? prev : []));
  const tick = id => setEntries(prev => (Array.isArray(prev)?prev:[]).map(e=>e.id===id?{...e,done:!e.done}:e));
  const del = id => {
    const r = entries.find(e=>e.id===id);
    if (r?.eventId) evs(prev => prev.filter(ev=>ev.id!==r.eventId));
    setEntries(prev => (Array.isArray(prev)?prev:[]).filter(e=>e.id!==id));
  };
  const reschedule = (r, date, time) => {
    let eventId = r.eventId || null;
    if (eventId) evs(prev => prev.map(ev=>ev.id===eventId?{...ev,date,time:time||""}:ev));
    else { eventId = Date.now()+7; evs(prev => [...prev, { id:eventId, title:r.text, date, time:time||"", local:"", cat:"Pessoal", notes:"🔔 Lembrete" }]); }
    setEntries(prev => (Array.isArray(prev)?prev:[]).map(e=>e.id===r.id?{...e,schedDate:date,schedTime:time||"",eventId}:e));
  };
  const openEdit = e => { setEditing(e); setEditText(e.text); setEditDate(e.schedDate||""); setEditTime(e.schedTime||""); };
  const saveEdit = () => {
    const r = editing; let eventId = r.eventId || null;
    if (editDate) {
      if (eventId) evs(prev => prev.map(ev=>ev.id===eventId?{...ev,title:editText,date:editDate,time:editTime||""}:ev));
      else { eventId = Date.now()+7; evs(prev => [...prev, { id:eventId, title:editText, date:editDate, time:editTime||"", local:"", cat:"Pessoal", notes:"🔔 Lembrete" }]); }
    } else if (eventId) { evs(prev => prev.filter(ev=>ev.id!==eventId)); eventId = null; }
    setEntries(prev => (Array.isArray(prev)?prev:[]).map(e => {
      if (e.id !== r.id) return e;
      const base = { ...e, text:editText }; delete base.schedDate; delete base.schedTime; delete base.eventId;
      if (editDate) { base.schedDate = editDate; base.schedTime = editTime; base.eventId = eventId; }
      return base;
    }));
    setEditing(null);
  };

  const pending = entries.filter(e=>!e.done);
  const done = entries.filter(e=>e.done);
  const byGroup = {};
  pending.forEach(e => { const g = reminderGroup(e, now); (byGroup[g]=byGroup[g]||[]).push(e); });
  Object.values(byGroup).forEach(l => l.sort((a,b)=>(dueOf(a)||0)-(dueOf(b)||0) || b.id-a.id));

  const Row = ({ e, g }) => (
    <div className="hov-host" style={{display:"flex",gap:8,alignItems:"flex-start",padding:"5px 0"}}>
      <button onClick={()=>tick(e.id)} aria-label={e.done?"Reabrir":"Concluir"}
        style={{width:20,height:20,borderRadius:6,border:`2px solid ${e.done?"var(--green)":"var(--yellow)"}`,background:e.done?"var(--green)":"transparent",cursor:"pointer",display:"flex",alignItems:"center",justifyContent:"center",flexShrink:0,marginTop:1,padding:0}}>
        {e.done && <Icon path={I.check} size={11} color="#fff"/>}
      </button>
      <div style={{flex:1,minWidth:0}}>
        <div style={{fontSize:13,color:"var(--text-1)",lineHeight:1.4,textDecoration:e.done?"line-through":"none",opacity:e.done?0.6:1,wordBreak:"break-word"}}>{e.text}</div>
        {e.schedDate && <div style={{fontSize:11,fontWeight:700,marginTop:1,color:g==="atrasado"?"var(--red,#dc2626)":"var(--accent)"}}>{fmtWhen(e.schedDate, e.schedTime, now)}</div>}
        {!e.done && (g==="atrasado"||g==="hoje"||g==="amanha"||g==="proximos"||g==="sem") && (
          <div style={{display:"flex",gap:5,marginTop:4}}>
            <button className="rem-snz" onClick={()=>{ const s=snoozeWhen(e,"1h",new Date()); reschedule(e,s.date,s.time); }}>+1h</button>
            <button className="rem-snz" onClick={()=>{ const s=snoozeWhen(e,"amanha",new Date()); reschedule(e,s.date,s.time); }}>amanhã</button>
          </div>
        )}
      </div>
      <div style={{display:"flex",gap:6,flexShrink:0}}>
        <button className="hov-x" onClick={()=>openEdit(e)} aria-label="Editar" style={{background:"none",border:"none",color:"var(--text-3)",cursor:"pointer",padding:0}}><Icon path={I.edit} size={12}/></button>
        <button className="hov-x" onClick={()=>del(e.id)} aria-label="Apagar" style={{background:"none",border:"none",color:"var(--text-3)",cursor:"pointer",padding:0}}><Icon path={I.trash} size={12}/></button>
      </div>
    </div>
  );

  return (
    <div style={bare ? {} : {background:"var(--bg-card)",border:"1px solid var(--border)",borderRadius:16,padding:14,marginTop:16}}>
      {!bare && (
        <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:10}}>
          <div style={{fontSize:14,fontWeight:800,color:"var(--text-1)",display:"flex",alignItems:"center",gap:6}}><Icon path={I.bell} size={14} color="var(--yellow)"/> Lembretes</div>
          <span style={{fontSize:9,color:synced?"var(--green)":"var(--text-3)"}}>{synced?"☁ sync":"syncing..."}</span>
        </div>
      )}
      <div style={{display:"flex",gap:6}}>
        <input value={text} onChange={e=>setText(e.target.value)} placeholder="Novo lembrete… ex.: amanhã 15h ligar pro Bruno"
          style={{...inp,flex:1,fontSize:12.5,padding:"8px 10px"}} onKeyDown={e=>{ if (e.key==="Enter") add(); }}/>
        <button onClick={()=>setShowSched(s=>!s)} title="Escolher data e hora" aria-label="Escolher data e hora"
          style={{background:showSched||mDate?"var(--accent-dim)":"var(--bg-input)",border:"1px solid var(--border)",borderRadius:10,width:36,cursor:"pointer",color:showSched||mDate?"var(--accent)":"var(--text-3)",padding:0}}><Icon path={I.calendar} size={14}/></button>
        <button onClick={add} aria-label="Adicionar lembrete" style={{...btn("var(--yellow)"),padding:"0 14px",fontSize:16,color:"#000",fontWeight:800}}>+</button>
      </div>
      {showSched && (
        <div style={{display:"flex",gap:6,marginTop:6}}>
          <input type="date" value={mDate} onChange={e=>setMDate(e.target.value)} style={{...inp,fontSize:12,flex:1}}/>
          <input type="time" value={mTime} onChange={e=>setMTime(e.target.value)} style={{...inp,fontSize:12,width:100}}/>
        </div>
      )}
      {!mDate && (parsed.date || parsed.time) && <div style={{fontSize:11.5,color:"var(--accent)",fontWeight:700,marginTop:5}}>→ {fmtWhen(parsed.date, parsed.time, now)} · vai para a Agenda</div>}

      <div className="lsw" style={{margin:"12px 0 6px"}}>
        {[["todo",`Pendentes${pending.length?` (${pending.length})`:""}`],["done","Feitos"]].map(([k,l])=><button key={k} className={filter===k?"on":""} onClick={()=>setFilter(k)} style={{padding:"4px 12px",fontSize:12}}>{l}</button>)}
      </div>

      <div style={{maxHeight:"54vh",overflowY:"auto"}}>
        {filter==="todo" ? (
          <>
            {REM_GROUPS.filter(([g])=>byGroup[g]?.length).map(([g,label,color])=>(
              <div key={g}>
                <div style={{fontSize:10.5,fontWeight:800,letterSpacing:.8,textTransform:"uppercase",color,margin:"10px 0 2px"}}>{label} · {byGroup[g].length}</div>
                {byGroup[g].map(e=><Row key={e.id} e={e} g={g}/>)}
              </div>
            ))}
            {pending.length===0 && <div style={{textAlign:"center",color:"var(--text-3)",fontSize:12,padding:"18px 0"}}>Tudo em dia. 🎉</div>}
          </>
        ) : (
          <>
            {done.map(e=><Row key={e.id} e={e} g="feito"/>)}
            {done.length===0 && <div style={{textAlign:"center",color:"var(--text-3)",fontSize:12,padding:"18px 0"}}>Nada concluído ainda.</div>}
          </>
        )}
      </div>

      {editing && (
        <Modal title="Editar lembrete" onClose={()=>setEditing(null)}>
          <div style={{display:"flex",flexDirection:"column",gap:14}}>
            <textarea value={editText} onChange={e=>setEditText(e.target.value)} rows={3} style={{...inp,resize:"vertical"}}/>
            <div>
              <label style={{fontSize:11,color:"var(--text-3)",display:"block",marginBottom:6}}>Data/Hora (opcional — aparece na Agenda se preenchido)</label>
              <div style={{display:"flex",gap:8}}>
                <input type="date" value={editDate} onChange={e=>setEditDate(e.target.value)} style={{...inp,flex:1}}/>
                <input type="time" value={editTime} onChange={e=>setEditTime(e.target.value)} style={{...inp,width:110}}/>
              </div>
            </div>
            <button onClick={saveEdit} style={btn()}>Salvar</button>
          </div>
        </Modal>
      )}
    </div>
  );
}

// ─── LANÇAMENTO RÁPIDO — uma linha para registrar o dia, criar lembrete, anotação ou tarefa ─────
function DiaryQuickBar({ onRegistro, onReminder, onNote, onTask }) {
  const [kind, setKind] = useState("reg");
  const [text, setText] = useState("");
  const [mood, setMood] = useState("🙂");
  const [msg, setMsg] = useState("");
  const timer = useRef(null);
  useEffect(() => () => clearTimeout(timer.current), []);
  const flash = m => { setMsg(m); clearTimeout(timer.current); timer.current = setTimeout(() => setMsg(""), 4500); };
  const eff = kind==="reg" && isReminderPhrase(text) ? "lem" : kind;
  const p = (eff==="lem"||eff==="task") && text.trim() ? parseWhen(text) : null;
  const submit = () => {
    const raw = text.trim(); if (!raw) return;
    const hhmm = new Date().toTimeString().slice(0,5);
    if (eff==="reg") { onRegistro(raw, mood); flash(`✓ Registrado hoje às ${hhmm}`); }
    else if (eff==="lem") { const pr = parseWhen(raw); onReminder(pr.text||raw, pr.date||"", pr.time||""); flash(`🔔 Lembrete criado${pr.date?` para ${fmtWhen(pr.date, pr.time)} — já está na Agenda`:""}`); }
    else if (eff==="nota") { onNote(raw); flash("📝 Anotação salva na gaveta"); }
    else { const pr = parseWhen(raw); onTask(pr.text||raw, pr.date||""); flash(`✅ Tarefa criada ${pr.date?`para ${fmtWhen(pr.date,"")}`:"em De hoje"}`); }
    setText("");
  };
  const KINDS = [["reg","📓 Registro de hoje"],["lem","🔔 Lembrete"],["nota","📝 Anotação"],["task","✅ Tarefa"]];
  return (
    <div className="quickbar">
      <div style={{display:"flex",gap:10,alignItems:"flex-start"}}>
        <textarea value={text} onChange={e=>setText(e.target.value)} rows={1} className="quickbar-in"
          placeholder={eff==="lem"?"Lembrete… ex.: amanhã 15h ligar pro Bruno":eff==="nota"?"Anotação rápida…":eff==="task"?"Nova tarefa… (pode dizer o dia: sexta, 05/01)":"O que está acontecendo agora?"}
          onKeyDown={e=>{ if (e.key==="Enter" && !e.shiftKey) { e.preventDefault(); submit(); } }}/>
        <button className="quickbar-go" onClick={submit}>Lançar ↵</button>
      </div>
      <div className="quickbar-chips">
        {KINDS.map(([k,l])=><button key={k} className={`quickbar-chip${eff===k?" on":""}`} onClick={()=>setKind(k)}>{l}</button>)}
        {p && (p.date||p.time) && <span className="quickbar-hint" style={{color:"var(--accent)",fontWeight:700}}>→ {fmtWhen(p.date,p.time)}</span>}
        {!p && !msg && <span className="quickbar-hint">dica: “lembrar amanhã 15h …” já cria o lembrete sozinho</span>}
        {msg && <span className="quickbar-hint" style={{color:"var(--green)",fontWeight:700}}>{msg}</span>}
        {eff==="reg" && <span className="quickbar-moods">{DIARY_MOODS.map(m=><button key={m} onClick={()=>setMood(m)} aria-label={`Humor ${m}`} style={{opacity:mood===m?1:0.45,transform:mood===m?"scale(1.18)":"none"}}>{m}</button>)}</span>}
      </div>
    </div>
  );
}

function DiaryPage() {
  const [entries, setEntries, synced] = useKV("diary_v1", []);
  const [text, setText] = useState("");
  const [mood, setMood] = useState("🙂");
  const [tag, setTag] = useState("");
  const [type, setType] = useState("");
  const [showTagInput, setShowTagInput] = useState(false);
  const [showTypePicker, setShowTypePicker] = useState(false);
  const [period, setPeriod] = useState("hoje");
  const [search, setSearch] = useState("");
  const [tagFilter, setTagFilter] = useState("Todas");
  const [visibleDays, setVisibleDays] = useState(DIARY_PAGE_SIZE);
  const [showCalendar, setShowCalendar] = useState(false);
  const [calendarDate, setCalendarDate] = useState(null); // "YYYY-MM-DD" | null
  const [calYear, setCalYear] = useState(new Date().getFullYear());
  const [calMonth, setCalMonth] = useState(new Date().getMonth());
  const [showResumo, setShowResumo] = useState(false);

  const todayStr = toDateStr(new Date());
  const [dLayout, setDLayout] = useState(()=>readLayout("diary_layout","semana",["semana","dia","lista"]));
  const chooseDLayout = v => { setDLayout(v); saveLayout("diary_layout", v); };
  const [dWeek, setDWeek] = useState(()=>mondayOf(todayStr));
  const [dDay, setDDay] = useState(todayStr);
  const [tasksAll, setTasksAll] = useKV("tasks_v1", []);
  const [eventsAll, setEventsAll] = useKV("events_v1", []);
  const [remAll, setRemAll, remSynced] = useKV("reminders_v1", []);
  const [notesAll, setNotesAll, notesSynced] = useKV("diario_notas_v2", []);
  const [notesV1] = useKV("diario_notas_v1", { html: "" });
  const [dockOpen, setDockOpen] = useState(()=>window.innerWidth>900 && readLayout("diary_dock","1",["1","0"])==="1");
  const [dockTab, setDockTab] = useState("lem");
  const chooseDock = v => { setDockOpen(v); if (window.innerWidth>900) saveLayout("diary_dock", v?"1":"0"); };
  // Migração única: o texto único de "Anotações / Rascunhos" vira a primeira nota (fixada)
  useEffect(()=>{
    if (!notesSynced || !Array.isArray(notesAll) || notesAll.length>0) return;
    if (!notesV1 || typeof notesV1.html!=="string" || !noteText(notesV1.html)) return;
    try { if (localStorage.getItem("diario_notas_v2_migrated")) return; localStorage.setItem("diario_notas_v2_migrated","1"); } catch {}
    setNotesAll([{ id:Date.now(), title:"Anotações", html:notesV1.html, pinned:true, created:nowISO(), updated:nowISO() }]);
  },[notesSynced, notesAll, notesV1]); // eslint-disable-line

  const add = () => {
    if (!text.trim()) return;
    const e = { id:Date.now(), text:text.trim(), mood, date:nowISO(),
      ...(tag.trim()?{tag:tag.trim()}:{}), ...(type?{type}:{}) };
    setEntries(prev => [e, ...prev]);
    pushJarbasRecadoFromMention(text, { pagina:"diary", itemId:e.id });
    setText(""); setTag(""); setType(""); setShowTagInput(false); setShowTypePicker(false);
  };
  const addAt = (ds, txt, md) => {
    if (!txt.trim()) return;
    const iso = ds===todayStr ? nowISO() : new Date(`${ds}T${new Date().toTimeString().slice(0,5)}:00`).toISOString();
    const e = { id:Date.now(), text:txt.trim(), mood:md, date:iso };
    setEntries(prev => [e, ...prev]);
    pushJarbasRecadoFromMention(txt, { pagina:"diary", itemId:e.id });
  };
  const addReminderFull = (txt, date, time) => {
    const id = Date.now(); let eventId = null;
    if (date) { eventId = id + 1; setEventsAll(prev => [...(Array.isArray(prev)?prev:[]), { id:eventId, title:txt, date, time:time||"", local:"", cat:"Pessoal", notes:"🔔 Lembrete" }]); }
    setRemAll(prev => [{ id, text:txt, mood:"🔔", done:false, date:nowISO(), ...(date?{schedDate:date,schedTime:time||"",eventId}:{}) }, ...(Array.isArray(prev)?prev:[])]);
  };
  const addNoteQuick = txt => {
    const n = { id:Date.now(), title:txt.split("\n")[0].trim().slice(0,48), html:escHtml(txt).replace(/\n/g,"<br>"), pinned:false, created:nowISO(), updated:nowISO() };
    setNotesAll(prev => [n, ...(Array.isArray(prev)?prev:[])]);
  };
  const addTaskQuick = (txt, date) => {
    const t = newDailyTask({ text:txt, due:date||undefined, dest: date && date>todayStr ? "todo" : "today" }, todayStr);
    setTasksAll(prev => [...(Array.isArray(prev)?prev:[]), t]);
  };
  const editEntry = (id, newText) => setEntries(prev => prev.map(e=>e.id===id?{...e,text:newText}:e));
  const delEntry = (id) => setEntries(prev => prev.filter(e=>e.id!==id));
  const pinEntry = (id) => setEntries(prev => prev.map(e=>e.id===id?{...e,pinned:!e.pinned}:e));

  const hojeCount = entries.filter(e=>toDateStr(new Date(e.date))===todayStr).length;
  const streak = computeStreak(entries);
  const pinned = entries.filter(e=>e.pinned);
  const allTags = Array.from(new Set(entries.filter(e=>e.tag).map(e=>e.tag))).sort();

  // Stats
  const moodCounts = {};
  entries.forEach(e=>{ moodCounts[e.mood] = (moodCounts[e.mood]||0)+1; });
  const topMood = Object.entries(moodCounts).sort((a,b)=>b[1]-a[1])[0];
  const dayCounts = {};
  entries.forEach(e=>{ const k=toDateStr(new Date(e.date)); dayCounts[k]=(dayCounts[k]||0)+1; });
  const topDay = Object.entries(dayCounts).sort((a,b)=>b[1]-a[1])[0];
  const entryDaySet = new Set(Object.keys(dayCounts));

  // Period / calendar filter
  const now = new Date();
  const weekAgo = new Date(now.getTime()-7*86400000);
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
  let filtered = entries;
  if (calendarDate) filtered = entries.filter(e=>toDateStr(new Date(e.date))===calendarDate);
  else if (period==="hoje") filtered = entries.filter(e=>toDateStr(new Date(e.date))===todayStr);
  else if (period==="semana") filtered = entries.filter(e=>new Date(e.date)>=weekAgo);
  else if (period==="mes") filtered = entries.filter(e=>new Date(e.date)>=monthStart);

  if (tagFilter!=="Todas") filtered = filtered.filter(e=>e.tag===tagFilter);

  // Search filter
  if (search.trim()) {
    const q = search.trim().toLowerCase();
    filtered = filtered.filter(e=>e.text.toLowerCase().includes(q) || (e.tag||"").toLowerCase().includes(q));
  }

  // Group by day (already roughly sorted desc since entries are prepended)
  const sorted = [...filtered].sort((a,b)=>new Date(b.date)-new Date(a.date));
  const groups = [];
  const groupIndex = {};
  sorted.forEach(e=>{
    const key = toDateStr(new Date(e.date));
    if (groupIndex[key]===undefined) { groupIndex[key]=groups.length; groups.push({key,date:new Date(e.date),items:[]}); }
    groups[groupIndex[key]].items.push(e);
  });
  const visibleGroups = groups.slice(0, visibleDays);

  const periods = [["hoje","Hoje"],["semana","Semana"],["mes","Mês"],["todos","Todos"]];
  const selectPeriod = (id) => { setCalendarDate(null); setPeriod(id); };
  const calCells = buildMonthGrid(calYear, calMonth);

  // ── Livro aberto (semana) e visão de um dia ──
  if (dLayout!=="lista") {
    const byDay = {};
    entries.forEach(e=>{ const k=toDateStr(new Date(e.date)); (byDay[k]=byDay[k]||[]).push(e); });
    Object.values(byDay).forEach(l=>l.sort((a,b)=>new Date(a.date)-new Date(b.date)));
    const doneOn = ds => (Array.isArray(tasksAll)?tasksAll:[]).filter(t=>(t.status==="done"||t.done) && t.doneAt && toDateStr(new Date(t.doneAt))===ds);
    const evOn = ds => (Array.isArray(eventsAll)?eventsAll:[]).filter(e=>e.date===ds).sort((a,b)=>(a.time||"99").localeCompare(b.time||"99"));
    const pendRem = (Array.isArray(remAll)?remAll:[]).filter(r=>!r.done && ["atrasado","hoje"].includes(reminderGroup(r))).length;
    const sw = <LayoutSwitch value={dLayout} onChange={chooseDLayout} options={[["semana","Semana"],["dia","Dia"],["lista","Lista"]]}/>;
    const dayLabel = new Date(dDay+"T12:00").toLocaleDateString("pt-BR",{weekday:"long",day:"numeric",month:"long",year:"numeric"});
    const wdI = (new Date(dDay+"T12:00").getDay()+6)%7;
    return (
      <div>
        <div style={{display:"flex",flexWrap:"wrap",justifyContent:"space-between",alignItems:"flex-end",gap:16,marginBottom:16}}>
          <div>
            <div style={{fontSize:26,fontWeight:800,color:"var(--text-1)"}}>Diário</div>
            <div className="cap1" style={{fontSize:13,color:"var(--text-3)",textTransform:"none",marginTop:2}}>
              {now.toLocaleDateString("pt-BR",{weekday:"long",day:"numeric",month:"long",year:"numeric"})}
            </div>
          </div>
          <div style={{display:"flex",gap:20,alignItems:"center"}}>
            <div style={{textAlign:"center"}}><div style={{fontSize:20,fontWeight:800,color:"var(--text-1)"}}>{entries.length}</div><div style={{fontSize:10,color:"var(--text-3)"}}>registros</div></div>
            <div style={{textAlign:"center"}}><div style={{fontSize:20,fontWeight:800,color:"var(--accent)"}}>{hojeCount}</div><div style={{fontSize:10,color:"var(--text-3)"}}>hoje</div></div>
            <div style={{textAlign:"center"}}><div style={{fontSize:20,fontWeight:800,color:"var(--green)"}}>{streak}</div><div style={{fontSize:10,color:"var(--text-3)"}}>dias seguidos</div></div>
            <span style={{fontSize:9,color:synced?"var(--green)":"var(--text-3)"}}>{synced?"☁ sync":"syncing..."}</span>
            <button className="wbook-today" onClick={()=>chooseDock(!dockOpen)} aria-pressed={dockOpen}>🗂 Gaveta{pendRem>0?` · ${pendRem}`:""}</button>
          </div>
        </div>

        <DiaryQuickBar onRegistro={(t,m)=>addAt(todayStr,t,m)} onReminder={addReminderFull} onNote={addNoteQuick} onTask={addTaskQuick}/>

        <div className="diary-main">
        <div style={{minWidth:0}}>
        {dLayout==="semana" && (
          <WeekBook weekStart={dWeek} onWeek={setDWeek} extra={sw} renderDay={(ds)=>(
            <DiaryDayBody ds={ds} isToday={ds===todayStr} items={byDay[ds]||[]} done={doneOn(ds)} evs={evOn(ds)}
              onAdd={addAt} onEdit={editEntry} onDelete={delEntry} onPin={pinEntry}/>
          )}/>
        )}

        {dLayout==="dia" && (
          <div>
            <div className="wbook-bar">
              <button className="wbook-nav" aria-label="Dia anterior" onClick={()=>setDDay(dstrAdd(dDay,-1))}><Icon path={I.back} size={14}/></button>
              <div className="wbook-title"><b className="cap1" style={{textTransform:"none"}}>{dayLabel}</b><span>{dDay===todayStr?"Hoje":dDay<todayStr?"Dia passado":"Dia futuro"} · semana {String(isoWeekNum(dDay)).padStart(2,"0")}</span></div>
              <button className="wbook-nav" aria-label="Próximo dia" onClick={()=>setDDay(dstrAdd(dDay,1))}><Icon path={I.next} size={14}/></button>
              <button className="wbook-today" onClick={()=>setDDay(todayStr)}>Hoje</button>
              <input type="date" aria-label="Ir para o dia" value={dDay} onChange={e=>{ if (e.target.value) setDDay(e.target.value); }}/>
              {sw}
            </div>
            <div className="wbook">
              <div className="wbook-page">
                <div className="wbook-day today" style={{borderTop:"none",minHeight:320}}>
                  <div className="wbook-dh"><span className="wbook-dn">{dDay.slice(8)}</span><span className="wbook-dw">{WD_LONG[wdI]} · registros</span></div>
                  <DiaryDayBody ds={dDay} isToday={dDay===todayStr} items={byDay[dDay]||[]} done={[]} evs={[]} openWrite
                    onAdd={addAt} onEdit={editEntry} onDelete={delEntry} onPin={pinEntry}/>
                </div>
              </div>
              <div className="wbook-page">
                <div className="wbook-day" style={{borderTop:"none",minHeight:320}}>
                  <div className="wbook-dh"><span className="wbook-dw">O que fiz neste dia</span></div>
                  {doneOn(dDay).length===0 && evOn(dDay).length===0 && <div className="wbook-empty">Nenhuma tarefa concluída nem compromisso neste dia.</div>}
                  {doneOn(dDay).map(t=><div key={t.id} className="wbook-done">✓ {t.text}</div>)}
                  {evOn(dDay).map(e=><div key={e.id} className="wbook-done">📅 {e.time?`${e.time} · `:""}{e.title}</div>)}
                  <div className="wbook-lines" aria-hidden="true"/>
                </div>
              </div>
            </div>
          </div>
        )}

        </div>
        <aside className={`diary-dock${dockOpen?" open":""}`} aria-label="Gaveta de lembretes e anotações">
          <div className="diary-dock-head">
            <div className="lsw" role="tablist" style={{flex:1}}>
              <button role="tab" aria-selected={dockTab==="lem"} className={dockTab==="lem"?"on":""} onClick={()=>setDockTab("lem")} style={{flex:1}}>🔔 Lembretes{pendRem>0 && <span className="diary-badge">{pendRem}</span>}</button>
              <button role="tab" aria-selected={dockTab==="nota"} className={dockTab==="nota"?"on":""} onClick={()=>setDockTab("nota")} style={{flex:1}}>📝 Anotações</button>
            </div>
            <button className="diary-dock-x" onClick={()=>chooseDock(false)} aria-label="Fechar gaveta">✕</button>
          </div>
          {dockTab==="lem"
            ? <DiaryRemindersPanel bare rem={[remAll,setRemAll,remSynced]} setEvents={setEventsAll} onAdd={addReminderFull}/>
            : <DiaryNotesPanel bare notes={[notesAll,setNotesAll,notesSynced]}/>}
        </aside>
        </div>
        <button className="diary-fab" onClick={()=>chooseDock(!dockOpen)} aria-label="Abrir gaveta de lembretes e anotações">🗂{pendRem>0 && <span className="diary-badge">{pendRem}</span>}</button>
      </div>
    );
  }

  return (
    <div className="diary-split">
    <div className="diary-col-left">
      {/* Header */}
      <div style={{display:"flex",flexWrap:"wrap",justifyContent:"space-between",alignItems:"flex-end",gap:16,marginBottom:18}}>
        <div>
          <div style={{fontSize:26,fontWeight:800,color:"var(--text-1)"}}>Diário</div>
          <div className="cap1" style={{fontSize:13,color:"var(--text-3)",textTransform:"none",marginTop:2}}>
            {now.toLocaleDateString("pt-BR",{weekday:"long",day:"numeric",month:"long",year:"numeric"})}
          </div>
        </div>
        <div style={{display:"flex",gap:20}}>
          <div style={{textAlign:"center"}}><div style={{fontSize:20,fontWeight:800,color:"var(--text-1)"}}>{entries.length}</div><div style={{fontSize:10,color:"var(--text-3)"}}>registros</div></div>
          <div style={{textAlign:"center"}}><div style={{fontSize:20,fontWeight:800,color:"var(--accent)"}}>{hojeCount}</div><div style={{fontSize:10,color:"var(--text-3)"}}>hoje</div></div>
          <div style={{textAlign:"center"}}><div style={{fontSize:20,fontWeight:800,color:"var(--green)"}}>{streak}</div><div style={{fontSize:10,color:"var(--text-3)"}}>dias seguidos</div></div>
        </div>
      </div>

      <div style={{marginBottom:12}}><LayoutSwitch value={dLayout} onChange={chooseDLayout} options={[["semana","Semana"],["dia","Dia"],["lista","Lista"]]}/></div>

      {/* Period + search + calendar toggle */}
      <div style={{display:"flex",flexWrap:"wrap",gap:8,marginBottom:12,alignItems:"center"}}>
        {periods.map(([id,label])=>(
          <button key={id} onClick={()=>selectPeriod(id)}
            style={{background:(!calendarDate&&period===id)?"var(--accent)":"var(--bg-card)",border:`1px solid ${(!calendarDate&&period===id)?"var(--accent)":"var(--border)"}`,
              borderRadius:20,padding:"7px 16px",color:(!calendarDate&&period===id)?"#fff":"var(--text-2)",fontSize:12.5,fontWeight:700,cursor:"pointer"}}>
            {label}
          </button>
        ))}
        <button onClick={()=>setShowCalendar(s=>!s)}
          style={{background:showCalendar||calendarDate?"var(--accent)":"var(--bg-card)",border:`1px solid ${showCalendar||calendarDate?"var(--accent)":"var(--border)"}`,
            borderRadius:20,padding:"7px 14px",color:showCalendar||calendarDate?"#fff":"var(--text-2)",fontSize:12.5,fontWeight:700,cursor:"pointer",display:"flex",alignItems:"center",gap:6}}>
          <Icon path={I.calendar} size={13}/> {calendarDate ? new Date(calendarDate+"T12:00").toLocaleDateString("pt-BR",{day:"2-digit",month:"short"}) : "Calendário"}
        </button>
        <button onClick={()=>setShowResumo(true)}
          style={{background:"var(--bg-card)",border:"1px solid var(--border)",borderRadius:20,padding:"7px 14px",
            color:"var(--text-2)",fontSize:12.5,fontWeight:700,cursor:"pointer",display:"flex",alignItems:"center",gap:6}}>
          <Icon path={I.trend} size={13}/> Resumo
        </button>
        <div style={{position:"relative",marginLeft:"auto",minWidth:200,flex:"0 1 260px"}}>
          <span style={{position:"absolute",left:12,top:"50%",transform:"translateY(-50%)"}}>
            <Icon path={I.search} size={13} color="var(--text-3)"/>
          </span>
          <input value={search} onChange={e=>setSearch(e.target.value)} placeholder="Buscar no diário..."
            style={{...inp,paddingLeft:34,fontSize:13}}/>
        </div>
      </div>

      {showCalendar && (
        <div style={{background:"var(--bg-card)",border:"1px solid var(--border)",borderRadius:16,padding:16,marginBottom:16,maxWidth:320}}>
          <div style={{display:"flex",alignItems:"center",justifyContent:"space-between",marginBottom:10}}>
            <button onClick={()=>{ if(calMonth===0){setCalMonth(11);setCalYear(y=>y-1);} else setCalMonth(m=>m-1); }}
              style={{background:"none",border:"none",cursor:"pointer",color:"var(--text-2)"}}><Icon path={I.back} size={14}/></button>
            <span className="cap1" style={{fontSize:13,fontWeight:700,textTransform:"none"}}>{new Date(calYear,calMonth,1).toLocaleDateString("pt-BR",{month:"long",year:"numeric"})}</span>
            <button onClick={()=>{ if(calMonth===11){setCalMonth(0);setCalYear(y=>y+1);} else setCalMonth(m=>m+1); }}
              style={{background:"none",border:"none",cursor:"pointer",color:"var(--text-2)"}}><Icon path={I.next} size={14}/></button>
          </div>
          <div className="cal-grid">
            {["D","S","T","Q","Q","S","S"].map((d,i)=><div key={i} className="cal-weekday">{d}</div>)}
            {calCells.map((c,i)=>{
              const ds = toDateStr(c.date);
              const has = entryDaySet.has(ds);
              return (
                <div key={i}
                  className={`cal-day${c.inMonth?"":" other-month"}${ds===todayStr?" today":""}${ds===calendarDate?" selected":""}${has?" has-events":""}`}
                  onClick={()=>{ setCalendarDate(ds); setShowCalendar(false); }}>
                  {c.date.getDate()}
                </div>
              );
            })}
          </div>
          {calendarDate && (
            <button onClick={()=>setCalendarDate(null)}
              style={{marginTop:10,background:"none",border:"none",color:"var(--text-3)",fontSize:11,cursor:"pointer",padding:0,textDecoration:"underline"}}>
              Limpar seleção
            </button>
          )}
        </div>
      )}

      {allTags.length>0 && (
        <div style={{display:"flex",gap:6,flexWrap:"wrap",marginBottom:18}}>
          {["Todas",...allTags].map(t=>(
            <button key={t} onClick={()=>setTagFilter(t)}
              style={{background:tagFilter===t?"var(--accent)":"var(--bg-input)",border:"none",borderRadius:16,padding:"4px 12px",
                color:tagFilter===t?"#fff":"var(--text-3)",fontSize:11,fontWeight:600,cursor:"pointer"}}>
              {t==="Todas"?"Todas":`#${t}`}
            </button>
          ))}
        </div>
      )}

      {/* Composer (compact) */}
      <div style={{background:"var(--bg-card)",border:"1px solid var(--border)",borderRadius:16,padding:14,marginBottom:22}}>
        <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:8}}>
          <div style={{display:"flex",gap:4,flexWrap:"wrap"}}>
            {DIARY_MOODS.map(m=>(
              <button key={m} onClick={()=>setMood(m)}
                style={{fontSize:17,background:mood===m?"var(--bg-input)":"none",border:mood===m?"1px solid var(--accent)":"1px solid transparent",
                  borderRadius:8,padding:"2px 6px",cursor:"pointer"}}>{m}</button>
            ))}
          </div>
          <span style={{fontSize:9,color:synced?"var(--green)":"var(--text-3)"}}>{synced?"☁ sync":"syncing..."}</span>
        </div>
        <textarea value={text} onChange={e=>setText(e.target.value)} placeholder="O que está em sua mente hoje?" rows={2}
          style={{...inp,resize:"vertical",marginBottom:8,fontSize:13}}
          onKeyDown={e=>{if(e.ctrlKey&&e.key==="Enter")add();}}/>
        <JarbasMentionHint texto={text}/>
        {showTagInput && (
          <input value={tag} onChange={e=>setTag(e.target.value)} placeholder="tag (opcional)"
            style={{...inp,fontSize:12,marginBottom:8,maxWidth:200}}/>
        )}
        {showTypePicker && (
          <div style={{display:"flex",gap:6,flexWrap:"wrap",marginBottom:8}}>
            {DIARY_TYPES.map(t=>(
              <button key={t.id} onClick={()=>setType(type===t.id?"":t.id)}
                style={{background:type===t.id?"var(--accent)":"var(--bg-input)",border:"none",borderRadius:14,padding:"4px 10px",
                  color:type===t.id?"#fff":"var(--text-2)",fontSize:11,cursor:"pointer",display:"flex",alignItems:"center",gap:4}}>
                {t.icon} {t.label}
              </button>
            ))}
          </div>
        )}
        <div style={{display:"flex",justifyContent:"space-between",alignItems:"center"}}>
          <div style={{display:"flex",gap:14}}>
            <button onClick={()=>setShowTagInput(s=>!s)}
              style={{background:"none",border:"none",color:"var(--text-3)",fontSize:11.5,cursor:"pointer",padding:0,display:"flex",alignItems:"center",gap:4}}>
              <Icon path={I.plus} size={11}/> Tag
            </button>
            <button onClick={()=>setShowTypePicker(s=>!s)}
              style={{background:"none",border:"none",color:"var(--text-3)",fontSize:11.5,cursor:"pointer",padding:0,display:"flex",alignItems:"center",gap:4}}>
              <Icon path={I.plus} size={11}/> Tipo
            </button>
          </div>
          <button onClick={add} style={{...btn("var(--accent)"),padding:"7px 20px",fontSize:13}}>+ Salvar</button>
        </div>
      </div>

      {/* Quick stats */}
      {entries.length>0 && (topMood || topDay) && (
        <div style={{display:"flex",gap:20,flexWrap:"wrap",marginBottom:22,fontSize:12,color:"var(--text-3)"}}>
          {topMood && <span>Emoji mais usado: <b style={{color:"var(--text-1)"}}>{topMood[0]}</b> ({topMood[1]})</span>}
          {topDay && <span>Dia mais ativo: <b style={{color:"var(--text-1)"}}>{new Date(topDay[0]+"T12:00").toLocaleDateString("pt-BR",{day:"2-digit",month:"short"})}</b> — {topDay[1]} registros</span>}
        </div>
      )}

      {/* Pinned */}
      {pinned.length>0 && (
        <div style={{marginBottom:26}}>
          <div style={{fontSize:13,fontWeight:800,color:"var(--yellow)",marginBottom:12,display:"flex",alignItems:"center",gap:6}}>
            <Icon path={I.pin} size={13}/> FIXADOS
          </div>
          {pinned.sort((a,b)=>new Date(b.date)-new Date(a.date)).map(e=>(
            <DiaryEntryRow key={e.id} e={e} isToday={toDateStr(new Date(e.date))===todayStr} onEdit={editEntry} onDelete={delEntry} onPin={pinEntry}/>
          ))}
          <div style={{height:1,background:"var(--border-2)",marginTop:4}}/>
        </div>
      )}

      {/* Timeline */}
      {visibleGroups.length===0 && <Empty text={search||calendarDate?"Nenhum registro encontrado.":"Nenhum registro ainda."}/>}
      {visibleGroups.map(g=>{
        const isToday = g.key===todayStr;
        const dayLabel = g.date.toLocaleDateString("pt-BR",{day:"2-digit",month:"short"}).toUpperCase().replace(".","");
        const weekday = g.date.toLocaleDateString("pt-BR",{weekday:"long"});
        return (
          <div key={g.key} style={{marginBottom:20}}>
            <div style={{display:"flex",alignItems:"baseline",gap:8,marginBottom:4}}>
              <span style={{fontSize:13,fontWeight:800,color:isToday?"var(--accent)":"var(--text-1)",letterSpacing:0.5}}>
                {isToday?"HOJE · ":""}{dayLabel}
              </span>
            </div>
            <div className="cap1" style={{fontSize:11.5,color:"var(--text-3)",textTransform:"none",marginBottom:12}}>
              {weekday} · {g.items.length} {g.items.length===1?"momento":"momentos"}
            </div>
            <div>
              {g.items.map((e,i)=>(
                <DiaryEntryRow key={e.id} e={e} isToday={isToday} onEdit={editEntry} onDelete={delEntry} onPin={pinEntry}/>
              ))}
            </div>
            <div style={{height:1,background:"var(--border-2)",marginTop:4}}/>
          </div>
        );
      })}
      {groups.length>visibleDays && (
        <button onClick={()=>setVisibleDays(v=>v+DIARY_PAGE_SIZE)}
          style={{display:"block",margin:"0 auto",background:"var(--bg-card)",border:"1px solid var(--border)",borderRadius:20,
            padding:"9px 22px",color:"var(--text-2)",fontSize:12.5,fontWeight:700,cursor:"pointer"}}>
          Mostrar mais dias
        </button>
      )}

      {showResumo && <DiaryResumoModal entries={entries} onClose={()=>setShowResumo(false)}/>}
    </div>
    <div className="diary-col-right">
      <DiaryNotesPanel notes={[notesAll,setNotesAll,notesSynced]}/>
      <DiaryRemindersPanel rem={[remAll,setRemAll,remSynced]} setEvents={setEventsAll} onAdd={addReminderFull}/>
    </div>
    </div>
  );
}


// ─── TASKS PAGE ───────────────────────────────────────────────────────────────
// Kanban completo (visão "Todas as Tarefas"). Recebe as tarefas do TasksPage para que
// o Meu Dia e o Kanban compartilhem exatamente o mesmo estado sincronizado (tasks_v1).
function TasksBoard({ tasks, setTasks }) {
  const [text, setText]   = useState("");
  const [prio, setPrio]   = useState("normal");
  const [editModal, setEditModal] = useState(null);
  const [addNote, setAddNote] = useState("");
  const [addOpen, setAddOpen] = useState(false);
  const [newTaskTags, setNewTaskTags] = useState([]);
  const [tagInput, setTagInput] = useState("");
  const [tagFilter, setTagFilter] = useState("");
  const [editTagInput, setEditTagInput] = useState("");
  const [newTaskDue, setNewTaskDue] = useState("");
  const [dateFilter, setDateFilter] = useState("");
  const [focusedCol, setFocusedCol] = useState(null);

  const prioColor = {alta:"var(--red)",normal:"var(--accent)",baixa:"var(--text-3)"};
  const prioLabel = {alta:"🔴 Alta",normal:"🔵 Normal",baixa:"⚪ Baixa"};

  const COLS = [
    { id:"now",     label:"🔥 Para Agora",   color:"#dc2626" },
    { id:"today",   label:"🌟 De Hoje",      color:"var(--accent)" },
    { id:"doing",   label:"⚡ Em Andamento", color:"var(--yellow)" },
    { id:"todo",    label:"📋 Pendente",     color:"var(--text-3)" },
    { id:"done",    label:"✅ Concluído",    color:"var(--green)"  },
    { id:"standby", label:"⏸ Stand By",     color:"var(--purple)" },
  ];

  const getStatus = (t) => t.status || (t.done ? "done" : "todo");
  const tasksRef = useRef(tasks);
  tasksRef.current = tasks;

  const save = n => { setTasks(n); };

  const add = () => {
    if (!text.trim()) return;
    const t = { id:Date.now(), text, prio, status:"todo", done:false, date:nowISO(), notes:[], updates:[], tags:newTaskTags, dueDate: newTaskDue || null };
    const n = [t, ...tasks];
    save(n);
    setText(""); setAddOpen(false); setNewTaskTags([]); setTagInput(""); setNewTaskDue("");
  };

  const addNewTaskTag = () => {
    const clean = tagInput.trim();
    if (!clean) return;
    if (!newTaskTags.some(x=>x.toLowerCase()===clean.toLowerCase())) setNewTaskTags([...newTaskTags, clean]);
    setTagInput("");
  };
  const removeNewTaskTag = (tag) => setNewTaskTags(newTaskTags.filter(t=>t!==tag));

  const addTagToTask = (id, tag) => {
    const clean = tag.trim();
    if (!clean) return;
    const prevTask = tasksRef.current.find(t=>t.id===id);
    if ((prevTask?.tags||[]).some(x=>x.toLowerCase()===clean.toLowerCase())) return;
    const n = tasksRef.current.map(t => t.id===id ? { ...t, tags:[...(t.tags||[]), clean] } : t);
    save(n);
    setEditModal(n.find(t=>t.id===id));
  };
  const removeTagFromTask = (id, tag) => {
    const n = tasksRef.current.map(t => t.id===id ? { ...t, tags:(t.tags||[]).filter(x=>x!==tag) } : t);
    save(n);
    setEditModal(n.find(t=>t.id===id));
  };

  const setTaskDue = (id, dueDate) => {
    const n = tasksRef.current.map(t => t.id===id ? { ...t, dueDate: dueDate || null } : t);
    save(n);
    setEditModal(n.find(t=>t.id===id));
  };

  const fmtDue = (iso) => {
    if (!iso) return null;
    const d = new Date(iso);
    if (isNaN(d.getTime())) return null;
    const datePart = d.toLocaleDateString("pt-BR",{day:"2-digit",month:"2-digit",year:"2-digit"});
    const timePart = d.toLocaleTimeString("pt-BR",{hour:"2-digit",minute:"2-digit"});
    return `${datePart} ${timePart}`;
  };
  const isOverdue = (t) => t.dueDate && t.status!=="done" && new Date(t.dueDate).getTime() < Date.now();

  // Todas as datas de vencimento existentes (para sugestões de busca)
  const allDueDates = useMemo(() => {
    const s = new Set();
    tasks.forEach(t => { if (t.dueDate) s.add(t.dueDate.split("T")[0]); });
    return Array.from(s).sort();
  }, [tasks]);

  const dateFilterActive = dateFilter.trim().length > 0;
  const matchesDateFilter = (t) => {
    if (!dateFilterActive) return true;
    if (!t.dueDate) return false;
    return t.dueDate.split("T")[0] === dateFilter;
  };

  // Todas as tags existentes (para sugestões de busca)
  const allTags = useMemo(() => {
    const s = new Set();
    tasks.forEach(t => (t.tags||[]).forEach(tag => s.add(tag)));
    return Array.from(s).sort((a,b)=>a.localeCompare(b,"pt-BR"));
  }, [tasks]);

  const tagFilterActive = tagFilter.trim().length > 0;
  const matchesTagFilter = (t) => {
    if (!tagFilterActive) return true;
    const q = tagFilter.trim().toLowerCase();
    return (t.tags||[]).some(tag => tag.toLowerCase().includes(q));
  };

  const setStatus = (id, status) => {
    const prevTask = tasksRef.current.find(t => t.id===id);
    // Daily Command Center: "Para Agora/De Hoje/Em Andamento" = planejada para hoje; Pendente/Stand By = fora do dia.
    const changed = getStatus(prevTask||{}) !== status;
    const todayS = toDateStr(new Date());
    const plan = !changed || status==="done" ? {}
      : ["now","today","doing"].includes(status) ? { plannedDate: todayS, inbox:false }
      : { plannedDate:null, focusDate:null, focusOrder:null, ...(status==="standby" ? { inbox:false } : {}) };
    const n = tasksRef.current.map(t => t.id===id ? { ...t, ...plan, status, done: status==="done", doneAt: status==="done" ? nowISO() : t.doneAt } : t);
    save(n);
  };

  const del = (id) => { setTasks(p=>p.filter(t=>t.id!==id)); };

  const addTaskNote = (id) => {
    if (!addNote.trim()) return;
    const note = { text:addNote, date:now() };
    const n = tasksRef.current.map(t => t.id===id ? { ...t, updates:[...(t.updates||[]), note] } : t);
    save(n);
    const updated = n.find(t=>t.id===id);
    DB.update("tasks", { id, updates:updated.updates });
    setEditModal(updated);
    pushJarbasRecadoFromMention(addNote, { pagina:"tasks", itemId:id });
    setAddNote("");
  };

  // ════════════════════════════════════════════════════════════════
  // DRAG AND DROP — simplified, reliable: separate "tap" vs "drag"
  // using a ref that is read synchronously (no stale-closure / event-
  // ordering issues). Click handler is NOT used at all — open/drag
  // decision happens entirely inside pointerup.
  // ════════════════════════════════════════════════════════════════
  const [dragId, setDragId]   = useState(null);
  const [overCol, setOverCol] = useState(null);
  const drag = useRef(null); // { id, startX, startY, moved, task }
  const colRefs = useRef({});

  const findColAt = (x, y) => {
    for (const col of COLS) {
      const el = colRefs.current[col.id];
      if (!el) continue;
      const r = el.getBoundingClientRect();
      if (x >= r.left && x <= r.right && y >= r.top && y <= r.bottom) return col.id;
    }
    return null;
  };

  const onCardPointerDown = (e, task) => {
    if (e.button !== undefined && e.button !== 0) return;
    const point = e.touches ? e.touches[0] : e;
    drag.current = { id: task.id, task, startX: point.clientX, startY: point.clientY, moved: false };
  };

  useEffect(() => {
    const onMove = (e) => {
      const d = drag.current; if (!d) return;
      const point = e.touches ? e.touches[0] : e;
      const dx = point.clientX - d.startX, dy = point.clientY - d.startY;
      if (!d.moved && Math.hypot(dx, dy) > 8) {
        d.moved = true;
        setDragId(d.id); // only now show drag visuals — avoids flicker on simple taps
      }
      if (!d.moved) return;
      if (e.cancelable) e.preventDefault();
      const col = findColAt(point.clientX, point.clientY);
      setOverCol(col);
    };

    const onUp = (e) => {
      const d = drag.current;
      if (!d) return;
      if (d.moved) {
        // It was a drag — drop into the column under the pointer
        if (overCol && getStatus(d.task) !== overCol) {
          setStatus(d.id, overCol);
        }
      } else {
        // It was a tap/click — open the modal
        const fresh = tasksRef.current.find(t => t.id === d.id) || d.task;
        setEditModal(fresh);
      }
      drag.current = null;
      setDragId(null);
      setOverCol(null);
    };

    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
    window.addEventListener('touchmove', onMove, { passive: false });
    window.addEventListener('touchend', onUp);
    window.addEventListener('touchcancel', onUp);
    return () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
      window.removeEventListener('touchmove', onMove);
      window.removeEventListener('touchend', onUp);
      window.removeEventListener('touchcancel', onUp);
    };
  }, [overCol]);

  const grouped = Object.fromEntries(COLS.map(c=>[c.id,[]]));
  tasks.filter(t=>matchesTagFilter(t) && matchesDateFilter(t)).forEach(t => { const s = getStatus(t); (grouped[s] || grouped.todo).push(t); });
  grouped.done = [...grouped.done].sort((a,b) => new Date(b.doneAt||b.date) - new Date(a.doneAt||a.date));
  const COL_PREVIEW_LIMIT = 6;

  const TaskCard = ({ t }) => {
    const isDragging = dragId === t.id;
    return (
      <div
        onMouseDown={e => onCardPointerDown(e, t)}
        onTouchStart={e => onCardPointerDown(e, t)}
        style={{
          background:"var(--bg-card)",
          border:`1px solid ${prioColor[t.prio]}33`,
          borderLeft:`3px solid ${prioColor[t.prio]}`,
          borderRadius:14, padding:"10px 12px", marginBottom:8,
          cursor: isDragging ? "grabbing" : "pointer",
          opacity: isDragging ? 0.4 : 1,
          touchAction:"pan-y", userSelect:"none",
          transition: isDragging ? "none" : "opacity .15s",
          boxShadow: isDragging ? "0 8px 24px #0003" : "0 1px 4px #0001",
          height:140, overflow:"hidden", display:"flex", flexDirection:"column",
        }}
      >
        <p style={{
          margin:0,fontSize:12.5,color:"var(--text-1)",lineHeight:1.4,marginBottom:6,pointerEvents:"none",
          display:"-webkit-box", WebkitLineClamp:3, WebkitBoxOrient:"vertical", overflow:"hidden",
        }}>{t.text}</p>
        <div style={{marginTop:"auto"}}>
          <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",fontSize:10,color:"var(--text-3)",pointerEvents:"none"}}>
            <span style={{color:prioColor[t.prio],fontWeight:700}}>{prioLabel[t.prio]}</span>
            <span>{new Date(t.date).toLocaleDateString("pt-BR",{day:"2-digit",month:"2-digit"})}</span>
          </div>
          <div style={{fontSize:9.5,color:"var(--text-3)",marginTop:3,pointerEvents:"none"}}>
            {daysSinceLabel(t.date)}
          </div>
          {t.dueDate && (
            <div style={{fontSize:10.5,fontWeight:700,marginTop:6,pointerEvents:"none",color: isOverdue(t) ? "var(--red)" : "var(--text-2)"}}>
              {isOverdue(t) ? "⚠️ " : "📅 "}{fmtDue(t.dueDate)}
            </div>
          )}
          {t.tags?.length>0 && (
            <div style={{display:"flex",flexWrap:"wrap",gap:5,marginTop:8,pointerEvents:"none",overflow:"hidden",maxHeight:22}}>
              {t.tags.map(tag=>(
                <span key={tag} style={{
                  fontSize:9.5, fontWeight:700, color:"var(--accent)", background:"var(--accent-dim)",
                  borderRadius:8, padding:"2px 7px",
                }}>🏷 {tag}</span>
              ))}
            </div>
          )}
          {t.updates?.length>0 && <div style={{fontSize:10,color:"var(--accent)",marginTop:6,pointerEvents:"none"}}>💬 {t.updates.length}</div>}
        </div>
      </div>
    );
  };

  return (
    <div>
      {/* Add task bar */}
      <div style={{ background:"var(--bg-card)", border:"1px solid var(--border)", borderRadius:20, padding:16, marginBottom:18 }}>
        {!addOpen ? (
          <button onClick={()=>setAddOpen(true)} style={{...btn(),display:"flex",alignItems:"center",gap:8,width:"100%",justifyContent:"center"}}>
            <Icon path={I.plus} size={14}/> Nova Tarefa
          </button>
        ) : (
          <div>
            <textarea autoFocus value={text} onChange={e=>setText(e.target.value)} placeholder="Descreva a tarefa..." rows={2}
              style={{...inp,resize:"none",marginBottom:12}} onKeyDown={e=>{if(e.ctrlKey&&e.key==="Enter")add();}}/>
            <div style={{display:"flex",alignItems:"center",gap:8,flexWrap:"wrap",marginBottom:8}}>
              {newTaskTags.map(tag=>(
                <span key={tag} style={{display:"flex",alignItems:"center",gap:5,fontSize:11,fontWeight:700,color:"var(--accent)",background:"var(--accent-dim)",borderRadius:20,padding:"4px 6px 4px 10px"}}>
                  🏷 {tag}
                  <span onClick={()=>removeNewTaskTag(tag)} style={{cursor:"pointer",opacity:.7,padding:"0 2px"}}>✕</span>
                </span>
              ))}
              <input value={tagInput} onChange={e=>setTagInput(e.target.value)}
                onKeyDown={e=>{ if(e.key==="Enter"){e.preventDefault();addNewTaskTag();} }}
                placeholder="+ tag" style={{...inp,width:100,padding:"5px 10px",fontSize:11}}/>
            </div>
            {allTags.length>0 && (
              <div style={{display:"flex",flexWrap:"wrap",gap:6,marginBottom:12}}>
                {allTags.map(tag=>{
                  const selected = newTaskTags.some(x=>x.toLowerCase()===tag.toLowerCase());
                  return (
                    <span key={tag}
                      onClick={()=>selected ? removeNewTaskTag(tag) : setNewTaskTags([...newTaskTags,tag])}
                      style={{
                        cursor:"pointer", fontSize:11, fontWeight:700,
                        color: selected ? "#fff" : "var(--text-3)",
                        background: selected ? "var(--accent)" : "var(--bg-input)",
                        border: `1px solid ${selected ? "var(--accent)" : "var(--border)"}`,
                        borderRadius:20, padding:"3px 10px",
                      }}>🏷 {tag}</span>
                  );
                })}
              </div>
            )}
            <div style={{display:"flex",alignItems:"center",gap:8,marginBottom:12}}>
              <span style={{fontSize:11,color:"var(--text-3)",fontWeight:700}}>📅 Finalizar em:</span>
              <input type="datetime-local" value={newTaskDue} onChange={e=>setNewTaskDue(e.target.value)}
                style={{...inp,width:"auto",padding:"6px 10px",fontSize:12}}/>
              {newTaskDue && (
                <span onClick={()=>setNewTaskDue("")} style={{cursor:"pointer",fontSize:11,color:"var(--text-3)",textDecoration:"underline"}}>limpar</span>
              )}
            </div>
            <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",flexWrap:"wrap",gap:10}}>
              <div style={{display:"flex",gap:8}}>
                {["alta","normal","baixa"].map(p=>(
                  <button key={p} onClick={()=>setPrio(p)} style={{background:prio===p?prioColor[p]+"22":"var(--bg-input)",border:`1px solid ${prio===p?prioColor[p]:"var(--border)"}`,borderRadius:20,padding:"5px 12px",color:prio===p?prioColor[p]:"var(--text-3)",fontSize:11,fontWeight:700,cursor:"pointer"}}>{prioLabel[p]}</button>
                ))}
              </div>
              <div style={{display:"flex",gap:8}}>
                <button onClick={()=>setAddOpen(false)} style={{...btn("var(--bg-input)"),color:"var(--text-2)",padding:"8px 16px"}}>Cancelar</button>
                <button onClick={add} style={{...btn(),padding:"8px 20px"}}>+ Adicionar</button>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Busca por tags e por data */}
      <div style={{ background:"var(--bg-card)", border:"1px solid var(--border)", borderRadius:20, padding:14, marginBottom:18 }}>
        <div style={{display:"flex",alignItems:"center",gap:10,flexWrap:"wrap"}}>
          <Icon path={I.search} size={14} color="var(--text-3)"/>
          <input value={tagFilter} onChange={e=>setTagFilter(e.target.value)}
            placeholder="Buscar tarefas por tag..." style={{...inp,flex:1,minWidth:160,padding:"8px 12px"}}/>
          <span style={{fontSize:11,color:"var(--text-3)",fontWeight:700}}>📅</span>
          <input type="date" value={dateFilter} onChange={e=>setDateFilter(e.target.value)}
            style={{...inp,width:"auto",padding:"7px 10px",fontSize:12}}/>
          {(tagFilterActive || dateFilterActive) && (
            <button onClick={()=>{setTagFilter("");setDateFilter("");}} style={{...btn("var(--bg-input)"),color:"var(--text-2)",padding:"7px 14px",fontSize:12}}>Limpar</button>
          )}
        </div>
        {allTags.length>0 && (
          <div style={{display:"flex",flexWrap:"wrap",gap:6,marginTop:12}}>
            {allTags.map(tag=>{
              const selected = tagFilter.trim().toLowerCase()===tag.toLowerCase();
              return (
                <span key={tag} onClick={()=>setTagFilter(selected?"":tag)} style={{
                  cursor:"pointer", fontSize:11, fontWeight:700,
                  color: selected ? "#fff" : "var(--accent)",
                  background: selected ? "var(--accent)" : "var(--accent-dim)",
                  borderRadius:20, padding:"4px 11px",
                }}>🏷 {tag}</span>
              );
            })}
          </div>
        )}
        {allDueDates.length>0 && (
          <div style={{display:"flex",flexWrap:"wrap",gap:6,marginTop:10}}>
            {allDueDates.map(d=>{
              const selected = dateFilter===d;
              const label = new Date(d+"T00:00:00").toLocaleDateString("pt-BR",{day:"2-digit",month:"2-digit",year:"2-digit"});
              return (
                <span key={d} onClick={()=>setDateFilter(selected?"":d)} style={{
                  cursor:"pointer", fontSize:11, fontWeight:700,
                  color: selected ? "#fff" : "var(--text-2)",
                  background: selected ? "var(--accent)" : "var(--bg-input)",
                  borderRadius:20, padding:"4px 11px",
                }}>📅 {label}</span>
              );
            })}
          </div>
        )}
        {(tagFilterActive || dateFilterActive) && (
          <div style={{fontSize:11,color:"var(--text-3)",marginTop:10}}>
            {tasks.filter(t=>matchesTagFilter(t)&&matchesDateFilter(t)).length} tarefa(s) encontrada(s)
            {tagFilterActive && ` com "${tagFilter.trim()}"`}
            {tagFilterActive && dateFilterActive && " e"}
            {dateFilterActive && ` na data ${new Date(dateFilter+"T00:00:00").toLocaleDateString("pt-BR")}`}
          </div>
        )}
      </div>

      {/* Kanban board */}
      <div style={{ display:"grid", gridTemplateColumns:"repeat(6, 1fr)", gap:14 }} className="kanban-grid">
        {COLS.map(col => (
          <div key={col.id} ref={el => colRefs.current[col.id]=el}
            style={{
              background: overCol===col.id ? "var(--accent-dim)" : "var(--bg-card)",
              border: `2px ${overCol===col.id ? "dashed var(--accent)" : "solid var(--border)"}`,
              borderRadius:18, padding:10, minHeight:220,
              transition:"background .15s, border-color .15s",
              display:"flex", flexDirection:"column",
            }}>
            <div style={{display:"flex",alignItems:"center",justifyContent:"space-between",marginBottom:10,
                background:col.color, borderRadius:12, padding:"7px 12px", cursor:"pointer"}}
              onClick={()=>setFocusedCol(col.id)}>
              <span style={{fontSize:11.5,fontWeight:800,color:"#fff"}}>{col.label}</span>
              <span style={{fontSize:10,fontWeight:700,color:"#fff",background:"rgba(255,255,255,0.25)",borderRadius:10,padding:"2px 7px"}}>{grouped[col.id].length}</span>
            </div>
            <div style={{flex:1}}>
              {grouped[col.id].slice(0,COL_PREVIEW_LIMIT).map(t => <TaskCard key={t.id} t={t}/>)}
              {grouped[col.id].length>COL_PREVIEW_LIMIT && (
                <button onClick={()=>setFocusedCol(col.id)} style={{
                  width:"100%", background:"var(--bg-input)", border:"1px solid var(--border)",
                  borderRadius:10, padding:"10px", color:"var(--text-2)", fontSize:12, fontWeight:700,
                  cursor:"pointer", marginTop:4,
                }}>Ver mais ({grouped[col.id].length - COL_PREVIEW_LIMIT})</button>
              )}
              {grouped[col.id].length===0 && (
                <div style={{textAlign:"center",color:"var(--text-3)",fontSize:12,padding:"30px 0",opacity:.6}}>
                  {overCol===col.id ? "Solte aqui" : "Vazio"}
                </div>
              )}
            </div>
          </div>
        ))}
      </div>
      <style>{`
        @media (max-width: 599px) {
          .kanban-grid { grid-template-columns: 1fr !important; }
        }
        @media (min-width:600px) and (max-width:1300px) {
          .kanban-grid { grid-template-columns: repeat(4,1fr) !important; }
        }
        @media (min-width:1301px) and (max-width:1750px) {
          .kanban-grid { grid-template-columns: repeat(6,1fr) !important; }
        }
      `}</style>

      {focusedCol && (() => {
        const col = COLS.find(c=>c.id===focusedCol);
        const colTasks = grouped[focusedCol] || [];
        return (
          <Modal title={col.label} wide onClose={()=>setFocusedCol(null)}>
            <div style={{fontSize:11,color:"var(--text-3)",marginBottom:14}}>{colTasks.length} tarefa(s)</div>
            {colTasks.length===0 ? (
              <Empty text="Nenhuma tarefa nesta etapa."/>
            ) : (
              <div className="focused-col-grid" style={{display:"grid",gridTemplateColumns:"repeat(4,1fr)",gap:12}}>
                {colTasks.map(t => (
                  <TaskCard key={t.id} t={t}/>
                ))}
              </div>
            )}
          </Modal>
        );
      })()}
      <style>{`
        @media (max-width: 700px) {
          .focused-col-grid { grid-template-columns: repeat(2,1fr) !important; }
        }
        @media (max-width: 420px) {
          .focused-col-grid { grid-template-columns: 1fr !important; }
        }
      `}</style>

      {editModal && (
        <Modal title={editModal.text.slice(0,40)+(editModal.text.length>40?"...":"")} onClose={()=>{setEditModal(null);setAddNote("");setEditTagInput("");}}>
          <div style={{marginBottom:16}}>
            <div style={{display:"flex",gap:8,alignItems:"center",marginBottom:12,flexWrap:"wrap"}}>
              {COLS.map(col=>(
                <button key={col.id} onClick={()=>{setStatus(editModal.id,col.id);setEditModal({...editModal,status:col.id,done:col.id==="done"});}}
                  style={{
                    background: getStatus(editModal)===col.id ? col.color+"22" : "var(--bg-input)",
                    border:`1px solid ${getStatus(editModal)===col.id?col.color:"var(--border)"}`,
                    borderRadius:20, padding:"6px 14px", fontSize:12, fontWeight:700,
                    color: getStatus(editModal)===col.id ? col.color : "var(--text-3)",
                    cursor:"pointer",
                  }}>
                  {col.label}
                </button>
              ))}
            </div>
            <span style={{fontSize:11,color:prioColor[editModal.prio],fontWeight:700}}>{prioLabel[editModal.prio]}</span>
            <p style={{color:"var(--text-2)",lineHeight:1.7,fontSize:14,margin:"12px 0 16px"}}>{editModal.text}</p>
            <div style={{fontSize:10,color:"var(--text-3)",marginBottom:16}}>Criada em {new Date(editModal.date).toLocaleString("pt-BR")}</div>

            <div style={{marginBottom:16}}>
              <div style={{fontSize:10,color:"var(--accent)",letterSpacing:2,fontWeight:700,marginBottom:10}}>PRÓXIMA AÇÃO · TEMPO ESTIMADO</div>
              <div style={{display:"flex",gap:10,flexWrap:"wrap"}}>
                <input key={"na"+editModal.id} defaultValue={editModal.nextAction||""} placeholder="Primeira ação concreta..."
                  onBlur={e=>{ const v=e.target.value.trim()||null; if(v!==(editModal.nextAction||null)){ const n=tasksRef.current.map(t=>t.id===editModal.id?{...t,nextAction:v}:t); save(n); setEditModal(n.find(t=>t.id===editModal.id)); } }}
                  style={{...inp,flex:1,minWidth:200,padding:"6px 10px",fontSize:12}}/>
                <input key={"em"+editModal.id} type="number" min="1" defaultValue={editModal.estimatedMinutes||""} placeholder="min"
                  onBlur={e=>{ const v=e.target.value?Math.max(1,Math.round(Number(e.target.value))):null; if(v!==(editModal.estimatedMinutes||null)){ const n=tasksRef.current.map(t=>t.id===editModal.id?{...t,estimatedMinutes:v}:t); save(n); setEditModal(n.find(t=>t.id===editModal.id)); } }}
                  style={{...inp,width:80,padding:"6px 10px",fontSize:12}}/>
              </div>
            </div>

            <div style={{marginBottom:16}}>
              <div style={{fontSize:10,color:"var(--accent)",letterSpacing:2,fontWeight:700,marginBottom:10}}>TAGS</div>
              <div style={{display:"flex",flexWrap:"wrap",gap:8,alignItems:"center"}}>
                {(editModal.tags||[]).map(tag=>(
                  <span key={tag} style={{display:"flex",alignItems:"center",gap:5,fontSize:11,fontWeight:700,color:"var(--accent)",background:"var(--accent-dim)",borderRadius:20,padding:"4px 6px 4px 10px"}}>
                    🏷 {tag}
                    <span onClick={()=>removeTagFromTask(editModal.id,tag)} style={{cursor:"pointer",opacity:.7,padding:"0 2px"}}>✕</span>
                  </span>
                ))}
                <input value={editTagInput} onChange={e=>setEditTagInput(e.target.value)}
                  onKeyDown={e=>{ if(e.key==="Enter"){ e.preventDefault(); addTagToTask(editModal.id, editTagInput); setEditTagInput(""); } }}
                  placeholder="+ tag" style={{...inp,width:100,padding:"5px 10px",fontSize:11}}/>
              </div>
              {allTags.filter(tag=>!(editModal.tags||[]).some(x=>x.toLowerCase()===tag.toLowerCase())).length>0 && (
                <div style={{display:"flex",flexWrap:"wrap",gap:6,marginTop:10}}>
                  {allTags.filter(tag=>!(editModal.tags||[]).some(x=>x.toLowerCase()===tag.toLowerCase())).map(tag=>(
                    <span key={tag} onClick={()=>addTagToTask(editModal.id,tag)}
                      style={{
                        cursor:"pointer", fontSize:11, fontWeight:700, color:"var(--text-3)",
                        background:"var(--bg-input)", border:"1px solid var(--border)",
                        borderRadius:20, padding:"3px 10px",
                      }}>🏷 {tag}</span>
                  ))}
                </div>
              )}
            </div>

            <div style={{marginBottom:16}}>
              <div style={{fontSize:10,color:"var(--accent)",letterSpacing:2,fontWeight:700,marginBottom:10}}>DATA / HORÁRIO PARA FINALIZAR</div>
              <div style={{display:"flex",alignItems:"center",gap:10,flexWrap:"wrap"}}>
                <input type="datetime-local"
                  value={editModal.dueDate ? editModal.dueDate.slice(0,16) : ""}
                  onChange={e=>setTaskDue(editModal.id, e.target.value)}
                  style={{...inp,width:"auto",padding:"6px 10px",fontSize:12}}/>
                {editModal.dueDate && (
                  <span onClick={()=>setTaskDue(editModal.id,"")} style={{cursor:"pointer",fontSize:11,color:"var(--text-3)",textDecoration:"underline"}}>limpar</span>
                )}
                {editModal.dueDate && (
                  <span style={{fontSize:11,fontWeight:700,color: isOverdue(editModal) ? "var(--red)" : "var(--text-2)"}}>
                    {isOverdue(editModal) ? "⚠️ Atrasada" : "📅 " + fmtDue(editModal.dueDate)}
                  </span>
                )}
              </div>
            </div>

            <div style={{borderTop:"1px solid var(--border)",paddingTop:16}}>
              <div style={{fontSize:10,color:"var(--accent)",letterSpacing:2,fontWeight:700,marginBottom:12}}>ATUALIZAÇÕES</div>
              {(editModal.updates||[]).map((u,i)=>(
                <div key={i} style={{background:"var(--bg-input)",borderRadius:10,padding:"10px 14px",marginBottom:10}}>
                  <div style={{color:"var(--text-2)",fontSize:13,lineHeight:1.6}}>{u.text}</div>
                  <div style={{fontSize:10,color:"var(--text-3)",marginTop:4}}>🕐 {u.date}</div>
                </div>
              ))}
              <div style={{display:"flex",gap:10,marginTop:12}}>
                <textarea style={{...inp,flex:1,resize:"none"}} rows={2} placeholder="Adicionar atualização..." value={addNote} onChange={e=>setAddNote(e.target.value)}/>
                <button onClick={()=>addTaskNote(editModal.id)} style={{...btn("var(--green)"),alignSelf:"flex-end",padding:"10px 16px"}}>+</button>
              </div>
              <JarbasMentionHint texto={addNote}/>
            </div>
            <button onClick={()=>{del(editModal.id);setEditModal(null);}} style={{marginTop:16,background:"rgba(240,112,112,0.1)",border:"1px solid rgba(240,112,112,0.3)",borderRadius:10,padding:"8px 16px",color:"var(--red)",fontSize:13,cursor:"pointer"}}>Excluir tarefa</button>
          </div>
        </Modal>
      )}
    </div>
  );
}

// ─── TASKS PAGE — Daily Command Center ────────────────────────────────────────
// Meu Dia é a tela padrão; o Kanban original continua em "Todas as Tarefas".
function TasksPage() {
  const [tasks, setTasks, synced, sync] = useKV("tasks_v1",[]);
  return (
    <DailyCenter
      tasks={tasks} setTasks={setTasks} synced={synced} sync={sync}
      ui={{ useKV, fromGoogleEvent, fromOutlookEvent }}
      board={<TasksBoard tasks={tasks} setTasks={setTasks}/>}
    />
  );
}

// ─── LISTS PAGE ───────────────────────────────────────────────────────────────
function ListsPage() {
  const [lists, setLists, listsSynced] = useKV("lists_v1", []);
  const [modal, setModal] = useState(false);
  const [detail, setDetail] = useState(null);
  const [form, setForm]   = useState({title:"",text:""});
  const [addText, setAddText] = useState("");

  const save = n=>{ setLists(n); };
  const add  = ()=>{
    if(!form.title.trim()) return;
    const l={id:Date.now(),...form,items:[],created:now()};
    save([l,...lists]); setModal(false); setForm({title:"",text:""});
  };
  const addItem = id=>{
    if(!addText.trim()) return;
    const item={id:Date.now(),text:addText,done:false,date:now()};
    const n=lists.map(l=>l.id===id?{...l,items:[...(l.items||[]),item]}:l);
    save(n); setDetail(n.find(l=>l.id===id)); setAddText("");
  };
  const tickItem = (lid,iid)=>{
    const n=lists.map(l=>l.id===lid?{...l,items:l.items.map(i=>i.id===iid?{...i,done:!i.done}:i)}:l);
    save(n); setDetail(n.find(l=>l.id===lid));
  };
  const delList = id=>{ save(lists.filter(l=>l.id!==id)); setDetail(null); };

  return (
    <div>
      <div style={{display:"flex",justifyContent:"flex-end",marginBottom:20}}>
        <button onClick={()=>setModal(true)} style={{...btn(),display:"flex",alignItems:"center",gap:6}}><Icon path={I.plus} size={14}/> Nova Lista</button>
      </div>
      <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fill,minmax(240px,1fr))",gap:14}}>
        {lists.map(l=>(
          <div key={l.id} onClick={()=>setDetail(l)} style={{background:"var(--bg-card)",border:"1px solid var(--border)",borderRadius:14,padding:16,cursor:"pointer"}}>
            <div style={{fontWeight:700,fontSize:15,marginBottom:6}}>📋 {l.title}</div>
            {l.text&&<p style={{fontSize:12,color:"var(--text-3)",marginBottom:8,lineHeight:1.5}}>{l.text.slice(0,80)}{l.text.length>80?"...":""}</p>}
            <div style={{fontSize:11,color:"var(--text-3)"}}>{l.items?.length||0} itens · {l.created}</div>
          </div>
        ))}
      </div>
      {lists.length===0&&<Empty text="Nenhuma lista ainda. Crie a primeira!"/>}

      {modal&&(
        <Modal title="Nova Lista" onClose={()=>setModal(false)}>
          <div style={{display:"flex",flexDirection:"column",gap:14}}>
            <input style={inp} placeholder="Título da lista" value={form.title} onChange={e=>setForm({...form,title:e.target.value})}/>
            <textarea style={{...inp,resize:"vertical"}} rows={4} placeholder="Descrição / conteúdo inicial..." value={form.text} onChange={e=>setForm({...form,text:e.target.value})}/>
            <button onClick={add} style={btn()}>Criar Lista</button>
          </div>
        </Modal>
      )}

      {detail&&(
        <Modal title={detail.title} onClose={()=>setDetail(null)} wide>
          {detail.text&&<p style={{color:"var(--text-2)",lineHeight:1.7,fontSize:14,marginBottom:16}}>{detail.text}</p>}
          <div style={{marginBottom:16}}>
            {(detail.items||[]).map(item=>(
              <div key={item.id} style={{display:"flex",gap:10,alignItems:"center",padding:"8px 0",borderBottom:"1px solid var(--border-2)"}}>
                <button onClick={()=>tickItem(detail.id,item.id)} style={{width:20,height:20,borderRadius:5,border:`2px solid ${item.done?"var(--green)":"var(--border)"}`,background:item.done?"var(--green)":"transparent",cursor:"pointer",display:"flex",alignItems:"center",justifyContent:"center",flexShrink:0}}>
                  {item.done&&<Icon path={I.check} size={11} color="#fff"/>}
                </button>
                <span style={{flex:1,fontSize:14,color:"var(--text-1)",textDecoration:item.done?"line-through":"none",opacity:item.done?0.6:1}}>{item.text}</span>
                <span style={{fontSize:10,color:"var(--text-3)"}}>{item.date}</span>
              </div>
            ))}
          </div>
          <div style={{display:"flex",gap:10}}>
            <input style={{...inp,flex:1}} placeholder="Adicionar item..." value={addText} onChange={e=>setAddText(e.target.value)} onKeyDown={e=>{if(e.key==="Enter")addItem(detail.id);}}/>
            <button onClick={()=>addItem(detail.id)} style={{...btn("var(--green)"),padding:"10px 16px"}}>+</button>
          </div>
          <button onClick={()=>delList(detail.id)} style={{marginTop:16,background:"rgba(240,112,112,0.08)",border:"1px solid rgba(240,112,112,0.25)",borderRadius:10,padding:"8px 16px",color:"var(--red)",fontSize:13,cursor:"pointer"}}>Excluir lista</button>
        </Modal>
      )}
    </div>
  );
}

// ─── JARBAS — Diário (Fase 2 / F2-0) ────────────────────────────────────────
// Registro permanente (conversas, ações pedidas/espontâneas, leituras, avisos,
// erros) que o Worker grava via POST /api/jarbas?action=log_append. Esta aba só
// LÊ, via GET /api/jarbas?action=log_read — nunca pelo useKV, porque o log não é
// um blob único: é uma chave por dia, carregada sob demanda conforme navega.
const JARBAS_LOG_TIPOS = [
  { id: "conversa", label: "Conversa", icon: "💬" },
  { id: "acao_pedida", label: "Ação pedida", icon: "🎯" },
  { id: "acao_espontanea", label: "Ação espontânea", icon: "✨" },
  { id: "observacao_painel", label: "Mudança no painel", icon: "👀" },
  { id: "leitura", label: "Leitura", icon: "📖" },
  { id: "aviso_enviado", label: "Aviso enviado", icon: "🔔" },
  { id: "erro", label: "Erro", icon: "⚠️" },
];
const JARBAS_LOG_ORIGEM_LABELS = { usuario: "você", jarbas: "Jarbas", cron: "automático", painel: "painel" };
const todayISODate = () => new Date().toLocaleDateString("en-CA");

function JarbasDiarioTab() {
  const [dia, setDia] = useState(todayISODate());
  const [tipo, setTipo] = useState("");
  const [qInput, setQInput] = useState("");
  const [q, setQ] = useState("");
  const [eventos, setEventos] = useState([]);
  const [loading, setLoading] = useState(false);
  const [erro, setErro] = useState(false);
  const [expanded, setExpanded] = useState(null);

  const load = useCallback(async () => {
    setLoading(true);
    setErro(false);
    try {
      const params = new URLSearchParams({ action: "log_read", desde: dia, ate: dia, limite: "300" });
      if (tipo) params.set("tipo", tipo);
      if (q.trim()) params.set("q", q.trim());
      const r = await fetch(`/api/jarbas?${params.toString()}`);
      const data = await r.json();
      setEventos(Array.isArray(data?.eventos) ? data.eventos : []);
    } catch {
      setErro(true);
    } finally {
      setLoading(false);
    }
  }, [dia, tipo, q]);

  useEffect(() => { load(); }, [load]);

  const changeDia = (delta) => {
    const d = new Date(dia + "T12:00:00");
    d.setDate(d.getDate() + delta);
    setDia(d.toLocaleDateString("en-CA"));
  };
  const diaLabel = new Date(dia + "T12:00:00").toLocaleDateString("pt-BR", { weekday: "long", day: "2-digit", month: "long", year: "numeric" });
  const isToday = dia >= todayISODate();

  return (
    <div>

      <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 14, flexWrap: "wrap" }}>
        <button onClick={() => changeDia(-1)} style={{ background: "var(--bg-card)", border: "1px solid var(--border)", borderRadius: 10, width: 36, height: 36, cursor: "pointer", color: "var(--text-2)" }}><Icon path={I.back} size={14} /></button>
        <input type="date" value={dia} max={todayISODate()} onChange={e => setDia(e.target.value || todayISODate())} style={{ ...inp, width: "auto" }} />
        <button onClick={() => changeDia(1)} disabled={isToday} style={{ background: "var(--bg-card)", border: "1px solid var(--border)", borderRadius: 10, width: 36, height: 36, cursor: isToday ? "default" : "pointer", color: "var(--text-2)", opacity: isToday ? 0.4 : 1 }}><Icon path={I.next} size={14} /></button>
        <span className="cap1" style={{ fontSize: 13, color: "var(--text-3)", textTransform:"none" }}>{diaLabel}</span>
        {!isToday && <button onClick={() => setDia(todayISODate())} style={{ marginLeft: "auto", background: "none", border: "1px solid var(--border)", borderRadius: 10, padding: "6px 12px", color: "var(--text-3)", fontSize: 12, cursor: "pointer" }}>Hoje</button>}
      </div>

      <div style={{ display: "flex", gap: 10, marginBottom: 18, flexWrap: "wrap" }}>
        <select style={{ ...inp, width: "auto" }} value={tipo} onChange={e => setTipo(e.target.value)}>
          <option value="">Todos os tipos</option>
          {JARBAS_LOG_TIPOS.map(t => <option key={t.id} value={t.id}>{t.icon} {t.label}</option>)}
        </select>
        <input style={{ ...inp, flex: 1, minWidth: 180 }} placeholder="Buscar no texto..." value={qInput}
          onChange={e => setQInput(e.target.value)} onKeyDown={e => { if (e.key === "Enter") setQ(qInput); }} />
        <button onClick={() => setQ(qInput)} style={{ ...btn(), padding: "10px 16px" }}>Buscar</button>
      </div>

      {loading && <div style={{ textAlign: "center", color: "var(--text-3)", padding: "30px 0", fontSize: 13 }}>Carregando...</div>}
      {!loading && erro && <Empty text="Não consegui carregar o registro agora." />}
      {!loading && !erro && eventos.length === 0 && <Empty text="Nada registrado nesse dia (com esses filtros)." />}

      {!loading && !erro && eventos.map(ev => {
        const tipoInfo = JARBAS_LOG_TIPOS.find(t => t.id === ev.tipo);
        const hora = ev.at ? new Date(ev.at).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" }) : "";
        const isOpen = expanded === ev.id;
        const temDetalhes = ev.detalhes && Object.keys(ev.detalhes).length > 0;
        return (
          <div key={ev.id} style={{ padding: "10px 0", borderBottom: "1px solid var(--border-2)" }}>
            <div style={{ display: "flex", alignItems: "flex-start", gap: 10, cursor: temDetalhes ? "pointer" : "default" }}
              onClick={() => temDetalhes && setExpanded(isOpen ? null : ev.id)}>
              <span style={{ fontSize: 16, flexShrink: 0 }}>{tipoInfo?.icon || "•"}</span>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ display: "flex", gap: 8, alignItems: "baseline", flexWrap: "wrap" }}>
                  <span style={{ fontSize: 12, color: "var(--text-3)", fontFamily: "monospace" }}>{hora}</span>
                  <span style={{ fontSize: 11, color: "var(--text-3)", background: "var(--bg-card)", border: "1px solid var(--border)", borderRadius: 6, padding: "1px 6px" }}>{tipoInfo?.label || ev.tipo}</span>
                  <span style={{ fontSize: 11, color: "var(--text-3)" }}>· {JARBAS_LOG_ORIGEM_LABELS[ev.origem] || ev.origem}</span>
                </div>
                <div style={{ fontSize: 14, marginTop: 2 }}>{ev.resumo}</div>
                {isOpen && temDetalhes && (
                  <pre style={{ fontSize: 11, color: "var(--text-3)", background: "var(--bg-input)", borderRadius: 8, padding: 10, marginTop: 8, overflowX: "auto", whiteSpace: "pre-wrap", wordBreak: "break-word" }}>
                    {JSON.stringify(ev.detalhes, null, 2)}
                  </pre>
                )}
              </div>
              {temDetalhes && <Icon path={isOpen ? I.up : I.down} size={14} color="var(--text-3)" />}
            </div>
          </div>
        );
      })}
    </div>
  );
}

// ─── JARBAS — página do companheiro de voz (Item 10, Evolução 2 + reforma F3) ──
// Lê/escreve jarbas_memory_v1 (mesma memória que o companion de voz sincroniza,
// migrada do Cloudflare KV) e jarbas_recados_v1. Nunca sobrescreve o blob
// inteiro: sempre parte do que já existe (prev) e só atualiza o campo editado,
// pra não perder history/memory/timeline/msgCount que o companion também guarda ali.
const JARBAS_INGREDIENT_LABELS = { clima: "Clima", noticias: "Notícias", agenda: "Agenda", tarefas: "Tarefas", contas: "Contas" };
const JARBAS_KNOWLEDGE_FIELDS = [
  { id: "identidade", label: "Identidade" },
  { id: "pessoas", label: "Pessoas" },
  { id: "rotina", label: "Rotina & Preferências" },
  { id: "trabalho", label: "Trabalho" },
  { id: "outros", label: "Outros" },
];

const JARBAS_ATALHO_ACOES = [
  { id: "agenda_hoje", label: "Agenda de hoje" },
  { id: "agenda_amanha", label: "Agenda de amanhã" },
  { id: "tarefas_hoje", label: "Tarefas de hoje" },
  { id: "tarefas_pendentes", label: "Tarefas pendentes" },
  { id: "tarefas_andamento", label: "Tarefas em andamento" },
  { id: "tarefas_geral", label: "Todas as tarefas" },
  { id: "contas", label: "Contas pendentes" },
  { id: "resposta_fixa", label: "Resposta fixa (texto livre)" },
];

// mem.items (memória v2, F2-2 do companion) — mesmos tipos/rótulos usados lá.
const JARBAS_ITEM_KIND_LABELS = { duradouro: "Duradouro", episodico: "Episódico", correcao: "Correção", pendencia: "Pendência", insight: "Insight" };
const JARBAS_ITEM_KIND_ORDER = ["duradouro", "episodico", "correcao", "pendencia", "insight"];

function jarbasItemAgeLabel(at) {
  if (!at) return "";
  const dias = Math.floor((Date.now() - new Date(at).getTime()) / 86400000);
  if (dias <= 0) return "hoje";
  if (dias === 1) return "há 1 dia";
  if (dias < 30) return `há ${dias} dias`;
  const meses = Math.floor(dias / 30);
  return meses === 1 ? "há 1 mês" : `há ${meses} meses`;
}

// mem.config (sono/avisos/briefing) — mesmos padrões do Worker (SONO_DEFAULTS +
// BRIEFING_DEFAULTS em worker/index.js do repo lumeco-bichinho-virtual) e do app
// (SLEEP_CONFIG_DEFAULTS/BRIEFING_CONFIG_DEFAULTS no companion) — se mudar aqui,
// mudar lá também.
const JARBAS_CONFIG_DEFAULTS = {
  sonoInicio: "23:00", sonoFim: "07:00",
  maxAvisosDia: 5, antecedenciaCompromissoMin: 30, vigiaAtivo: true,
  briefingHora: "07:30", briefingAtivo: true, pendenciasAtivas: true,
};

// mem.config.aparencia (rosto/cenário do Jarbas) — ainda não consumido pelo app
// (etapa futura); o painel só guarda a configuração desejada.
const JARBAS_EXPRESSOES = [
  { id: "neutro", label: "Neutro", emoji: "😐", help: "Estado de repouso, sem nada de especial acontecendo." },
  { id: "feliz", label: "Feliz", emoji: "🙂", help: "Quando algo bom é dito ou acontece." },
  { id: "pensando", label: "Pensando", emoji: "🤔", help: "Enquanto processa uma pergunta ou uma ação." },
  { id: "surpreso", label: "Surpreso", emoji: "😮", help: "Reação a algo inesperado." },
  { id: "focado", label: "Focado", emoji: "🎯", help: "Prestando atenção séria em algo específico." },
  { id: "bravo", label: "Bravo", emoji: "😠", help: "Quando algo o incomoda de leve." },
  { id: "muito_bravo", label: "Muito bravo", emoji: "🔥", help: "Irritação forte — o cenário ao fundo pega fogo." },
  { id: "confirmado", label: "Confirmado", emoji: "✅", help: "Concordando ou confirmando algo que você disse." },
  { id: "dormindo", label: "Dormindo", emoji: "😴", help: "Enquanto o Jarbas está no modo sono." },
  { id: "acordando", label: "Acordando", emoji: "🌅", help: "Na transição ao sair do modo sono." },
  { id: "alerta", label: "Alerta", emoji: "⚠️", help: "Quando precisa chamar sua atenção pra algo importante." },
  { id: "curioso", label: "Curioso", emoji: "🧐", help: "Interessado em saber mais sobre algo que você contou." },
  { id: "piscadinha", label: "Piscadinha", emoji: "😉", help: "Um toque de humor ou cumplicidade." },
  { id: "empatico", label: "Empático", emoji: "🥺", help: "Quando reage com carinho a algo difícil que você contou." },
];
const JARBAS_APARENCIA_DEFAULTS = {
  velocidade: 1, elasticidade: 0.5, intensidadeExpressoes: 1,
  olharVivo: true, piscadas: true, voltarAoNeutro: true,
  fundoIntensidade: 0.3, fundoSegueHumor: true,
  particulas: 12000, tamanhoTriangulos: 4.5, girar: 0.5, manterSegundos: 9, manterAteDissolver: false, coresMateriais: "neon",
  qualidadeAutomatica: true, efeitosReduzidos: false,
  materializacaoEspontanea: { ativa: true, maxPorDia: 4, intervaloMinimoMin: 20 },
  expressoesAtivas: JARBAS_EXPRESSOES.map(e => e.id),
  // Telas ao redor, balões de conversa, sinapses, lousa real e quadro de pensamento
  // (Lab 3+4, já no app via lumeco-bichinho-virtual#35 e #36) — mesmas chaves que
  // companion/index.html lê em mem.config.aparencia (default true nas 5).
  telas: true, baloes: true, sinapses: true, lousa: true, pensamento: true,
};

// mem.config.voz (ativação por voz em mãos livres) — mesmos padrões que o app
// companion usa quando a chave não existe (ver VOZ_CONFIG_DEFAULTS no
// companion/index.html do repo lumeco-bichinho-virtual); se mudar aqui, mudar lá também.
const JARBAS_VOZ_DEFAULTS = {
  apelidos: ["jarbas", "jarbinhas", "jarbuxo", "jarbera", "jarbo", "jarbleatles"],
  janelaConversaSeg: 20,
  exigirApelidoSempre: false,
};

const JARBAS_NAV = [
  { id: "geral", label: "Visão geral", items: [{ id: "visao", label: "Visão geral" }] },
  { id: "memoria", label: "Memória", items: [
    { id: "itens", label: "O que o Jarbas lembra" },
    { id: "perfil", label: "O que o Jarbas sabe de mim" },
    { id: "conhecimento", label: "Conhecimento" },
    { id: "diario", label: "Diário do Jarbas" },
  ] },
  { id: "comportamento", label: "Comportamento", items: [
    { id: "regras", label: "Regras" },
    { id: "atalhos", label: "Atalhos" },
    { id: "rotinas", label: "Rotinas de voz" },
    { id: "voz", label: "Voz e ativação" },
    { id: "recados", label: "Recados" },
  ] },
  { id: "rotina", label: "Rotina e avisos", items: [{ id: "config", label: "Rotina e avisos" }] },
  { id: "aparencia", label: "Aparência", items: [{ id: "aparencia", label: "Aparência" }] },
  { id: "criacoes", label: "Criações", items: [{ id: "criacoes", label: "Criações" }] },
  { id: "sistema", label: "Sistema", items: [{ id: "sistema", label: "Sistema" }] },
];

function useSaveFlash() {
  const [saved, setSaved] = useState(false);
  const flash = () => { setSaved(true); setTimeout(() => setSaved(false), 2000); };
  return [saved, flash];
}

// Cartão padrão das seções do Jarbas: título + subtítulo curto + conteúdo, com
// rodapé "Salvar" opcional (só habilita se `dirty`, mostra "Salvo" depois de clicar).
function JarbasSectionCard({ title, subtitle, children, onSave, dirty, saved }) {
  return (
    <div style={{ background: "var(--bg-card)", border: "1px solid var(--border)", borderRadius: 14, padding: 20, marginBottom: 20 }}>
      <div style={{ fontWeight: 800, fontSize: 15, marginBottom: subtitle ? 4 : 16 }}>{title}</div>
      {subtitle && <div style={{ fontSize: 12.5, color: "var(--text-3)", marginBottom: 16 }}>{subtitle}</div>}
      <div>{children}</div>
      {onSave && (
        <div style={{ display: "flex", alignItems: "center", gap: 10, marginTop: 16, paddingTop: 16, borderTop: "1px solid var(--border-2)" }}>
          <button onClick={onSave} disabled={!dirty}
            style={{ ...btn(dirty ? "var(--accent)" : "var(--border)"), cursor: dirty ? "pointer" : "default", opacity: dirty ? 1 : 0.6 }}>
            Salvar
          </button>
          {saved && <span style={{ fontSize: 12, color: "var(--green)" }}>Salvo</span>}
        </div>
      )}
    </div>
  );
}

// ─── Visão geral: status de tudo que o Jarbas guarda, sem precisar abrir cada aba ───
// ─── ADMIN-1 PARTE B.4: bloco "Janelas de verificação" — última execução por
// janela, o que o Jarbas achou (leitura), botão "Verificar agora" e edição de
// horário/liga-desliga, gravando em mem.config.janelas (mesma convenção
// setMem(prev => ({...(prev||{}), ...})) usada no resto da página do Jarbas). ───
const JARBAS_JANELAS_PADRAO = ["07:00", "12:00", "16:00", "20:00"];

function JarbasJanelasBlock({ mem, setMem }) {
  const janelasConfig = mem?.config?.janelas || {};
  const painelLeitura = mem?.painelLeitura || {};
  const horarios = [...new Set([...JARBAS_JANELAS_PADRAO, ...Object.keys(janelasConfig)])].sort();
  const [verificando, setVerificando] = useState(null);
  const [erro, setErro] = useState("");

  const ativa = (h) => janelasConfig[h] !== false; // padrão: ativa, salvo escolha explícita

  const toggleAtiva = (h) => {
    setMem(prev => ({ ...(prev || {}), config: { ...(prev?.config || {}), janelas: { ...(prev?.config?.janelas || {}), [h]: !ativa(h) } } }));
  };

  const editarHorario = (horarioAntigo, novoHorario) => {
    if (!novoHorario || novoHorario === horarioAntigo) return;
    setMem(prev => {
      const atuais = { ...(prev?.config?.janelas || {}) };
      const estavaAtiva = atuais[horarioAntigo] !== false;
      delete atuais[horarioAntigo];
      atuais[novoHorario] = estavaAtiva;
      return { ...(prev || {}), config: { ...(prev?.config || {}), janelas: atuais } };
    });
  };

  const verificarAgora = async (h) => {
    setVerificando(h); setErro("");
    try {
      const r = await fetch("/api/jarbas?action=verificar_janela", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ janelaId: h }),
      });
      const d = await r.json();
      if (!r.ok) throw new Error(d?.error || "falhou");
      // A leitura já foi gravada em jarbas_memory_v1 pelo Worker — relê pra mostrar na hora,
      // sem esperar o próximo poll de 60s do useKV.
      const fresco = await KV.get("jarbas_memory_v1");
      if (fresco) setMem(fresco);
    } catch {
      setErro("O Jarbas não respondeu; tente de novo.");
    } finally {
      setVerificando(null);
    }
  };

  return (
    <div style={{ background: "var(--bg-card)", border: "1px solid var(--border)", borderRadius: 14, padding: 16, marginBottom: 24 }}>
      <div style={{ fontSize: 13, fontWeight: 700, marginBottom: 10 }}>🔎 Janelas de verificação</div>
      <p style={{ fontSize: 12, color: "var(--text-3)", marginBottom: 12 }}>Nesses horários o Jarbas lê o painel inteiro e anota uma opinião sobre o que merece atenção — sem alterar nada por conta própria.</p>
      {erro && <div style={{ fontSize: 12, color: "var(--red)", marginBottom: 10 }}>{erro}</div>}
      <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
        {horarios.map((h) => {
          const entrada = painelLeitura[h];
          return (
            <div key={h} style={{ border: "1px solid var(--border)", borderRadius: 10, padding: 12 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
                <input type="checkbox" checked={ativa(h)} onChange={() => toggleAtiva(h)} title="Ligar/desligar esta janela" />
                <input type="time" defaultValue={h} onBlur={(e) => editarHorario(h, e.target.value)} style={{ ...inp, width: 110, padding: "4px 8px" }} />
                <button onClick={() => verificarAgora(h)} disabled={verificando === h}
                  style={{ ...btn(), padding: "4px 10px", fontSize: 12, opacity: verificando === h ? 0.6 : 1 }}>
                  {verificando === h ? "Verificando..." : "Verificar agora"}
                </button>
                <span style={{ fontSize: 11, color: "var(--text-3)" }}>
                  {entrada?.em ? `última leitura: ${new Date(entrada.em).toLocaleString("pt-BR")}` : "ainda não rodou"}
                </span>
              </div>
              {entrada?.texto && <div style={{ fontSize: 13, color: "var(--text-2)", marginTop: 8 }}>{entrada.texto}</div>}
              {!entrada?.texto && Array.isArray(entrada?.achados) && entrada.achados.length > 0 && (
                <div style={{ fontSize: 12, color: "var(--text-3)", marginTop: 8 }}>{entrada.achados.length} ponto(s) encontrados (sem leitura ainda, orçamento de IA do dia esgotado).</div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

function JarbasVisaoGeralTab({ mem, setMem, recados, onNavigate }) {
  const items = mem?.items || [];
  const hojeISO = todayISODate();
  const ativos = items.filter(i => i.status === "ativo");
  const porTipo = JARBAS_ITEM_KIND_ORDER.map(k => ({ k, label: JARBAS_ITEM_KIND_LABELS[k], n: ativos.filter(i => i.kind === k).length }));
  const pendenciasVencidas = ativos.filter(i => i.kind === "pendencia" && i.followUpAt && i.followUpAt <= hojeISO).length;
  const creations = mem?.creations || [];
  const ultimaCriacao = creations[0] || null;

  const [ultimoEvento, setUltimoEvento] = useState(null);
  const [eventoCarregado, setEventoCarregado] = useState(false);
  useEffect(() => {
    let vivo = true;
    fetch("/api/jarbas?action=log_read&limite=1").then(r => r.json()).then(data => {
      if (vivo) setUltimoEvento(Array.isArray(data?.eventos) ? data.eventos[0] || null : null);
    }).catch(() => {}).finally(() => { if (vivo) setEventoCarregado(true); });
    return () => { vivo = false; };
  }, []);

  const Stat = ({ label, value, accent }) => (
    <div style={{ background: "var(--bg-card)", border: "1px solid var(--border)", borderRadius: 14, padding: 16 }}>
      <div style={{ fontSize: 11.5, color: "var(--text-3)", marginBottom: 6 }}>{label}</div>
      <div style={{ fontSize: 22, fontWeight: 800, color: accent || "var(--text-1)" }}>{value}</div>
    </div>
  );

  return (
    <div>
      <p style={{ color: "var(--text-3)", fontSize: 13, marginBottom: 16 }}>Um resumo rápido do que o Jarbas sabe e tem feito — clique em qualquer atalho abaixo pra ver os detalhes.</p>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))", gap: 12, marginBottom: 20 }}>
        {porTipo.map(t => <Stat key={t.k} label={t.label} value={t.n} />)}
        <Stat label="Pendências vencidas hoje" value={pendenciasVencidas} accent={pendenciasVencidas > 0 ? "var(--orange)" : "var(--green)"} />
        <Stat label="Regras ensinadas" value={(mem?.learned || []).length} />
        <Stat label="Atalhos" value={(mem?.shortcuts || []).length} />
        <Stat label="Recados pendentes" value={(recados || []).filter(r => !r.done).length} />
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))", gap: 12, marginBottom: 24 }}>
        <div style={{ background: "var(--bg-card)", border: "1px solid var(--border)", borderRadius: 14, padding: 16 }}>
          <div style={{ fontSize: 12, color: "var(--text-3)", marginBottom: 6 }}>Última consolidação de memória</div>
          <div style={{ fontSize: 14 }}>{mem?.lastConsolidationAt ? new Date(mem.lastConsolidationAt).toLocaleString("pt-BR") : "ainda não rodou"}</div>
        </div>
        <div style={{ background: "var(--bg-card)", border: "1px solid var(--border)", borderRadius: 14, padding: 16 }}>
          <div style={{ fontSize: 12, color: "var(--text-3)", marginBottom: 6 }}>Último evento do Diário</div>
          <div style={{ fontSize: 14 }}>
            {!eventoCarregado ? "carregando..." : ultimoEvento ? `${ultimoEvento.resumo} (${new Date(ultimoEvento.at).toLocaleString("pt-BR")})` : "nada registrado ainda"}
          </div>
        </div>
        <div style={{ background: "var(--bg-card)", border: "1px solid var(--border)", borderRadius: 14, padding: 16 }}>
          <div style={{ fontSize: 12, color: "var(--text-3)", marginBottom: 6 }}>Última criação</div>
          <div style={{ fontSize: 14 }}>{ultimaCriacao ? `${ultimaCriacao.title || "sem título"}${ultimaCriacao.at ? ` (${new Date(ultimaCriacao.at).toLocaleDateString("pt-BR")})` : ""}` : "nenhuma ainda"}</div>
        </div>
      </div>

      <JarbasJanelasBlock mem={mem} setMem={setMem} />

      <div style={{ display: "flex", flexWrap: "wrap", gap: 10 }}>
        {[
          ["itens", "💭 Ver memória"], ["perfil", "🪞 O que o Jarbas sabe de mim"], ["config", "🌙 Rotina e avisos"], ["aparencia", "🎨 Aparência"],
          ["criacoes", "🖼️ Criações"], ["diario", "📖 Diário do Jarbas"],
        ].map(([id, label]) => (
          <button key={id} onClick={() => onNavigate(id)}
            style={{ background: "var(--bg-input)", border: "1px solid var(--border)", borderRadius: 10, padding: "9px 14px", fontSize: 13, color: "var(--text-2)", cursor: "pointer" }}>
            {label}
          </button>
        ))}
      </div>
    </div>
  );
}

// ─── Memória: "O que o Jarbas lembra" — nunca apaga, só arquiva/restaura ───
function JarbasMemoriaItensTab({ mem, setMem }) {
  const items = mem?.items || [];
  const [q, setQ] = useState("");
  const [tipo, setTipo] = useState("");
  const [status, setStatus] = useState("ativo");

  const toggleStatus = (id) => {
    setMem(prev => ({
      ...(prev || {}),
      items: (prev?.items || []).map(it => it.id === id ? { ...it, status: it.status === "ativo" ? "arquivado" : "ativo" } : it),
    }));
  };

  const nq = q.trim().toLowerCase();
  const filtered = items.filter(it => {
    if (tipo && it.kind !== tipo) return false;
    if (status && it.status !== status) return false;
    if (nq && !(it.text || "").toLowerCase().includes(nq) && !(it.entidades || []).some(e => e.toLowerCase().includes(nq))) return false;
    return true;
  }).sort((a, b) => new Date(b.at) - new Date(a.at));

  return (
    <JarbasSectionCard title="O que o Jarbas lembra" subtitle="Memória de longo prazo (fatos, correções, pendências, insights) — nada aqui é apagado, só arquivado.">
      <div style={{ display: "flex", gap: 10, marginBottom: 16, flexWrap: "wrap" }}>
        <input style={{ ...inp, flex: 1, minWidth: 160 }} placeholder="Buscar por texto ou entidade..." value={q} onChange={e => setQ(e.target.value)} />
        <select style={{ ...inp, width: "auto" }} value={tipo} onChange={e => setTipo(e.target.value)}>
          <option value="">Todos os tipos</option>
          {JARBAS_ITEM_KIND_ORDER.map(k => <option key={k} value={k}>{JARBAS_ITEM_KIND_LABELS[k]}</option>)}
        </select>
        <select style={{ ...inp, width: "auto" }} value={status} onChange={e => setStatus(e.target.value)}>
          <option value="">Ativos e arquivados</option>
          <option value="ativo">Só ativos</option>
          <option value="arquivado">Só arquivados</option>
        </select>
      </div>

      {filtered.length === 0 && <Empty text="Nada encontrado." />}
      {filtered.map(it => {
        const arquivado = it.status === "arquivado";
        return (
          <div key={it.id} style={{ padding: "12px 0", borderBottom: "1px solid var(--border-2)", opacity: arquivado ? 0.6 : 1 }}>
            <div style={{ display: "flex", justifyContent: "space-between", gap: 10, alignItems: "flex-start" }}>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap", marginBottom: 4 }}>
                  <span style={{ fontSize: 11, color: "var(--text-3)", background: "var(--bg-input)", border: "1px solid var(--border)", borderRadius: 6, padding: "1px 6px" }}>{JARBAS_ITEM_KIND_LABELS[it.kind] || it.kind}</span>
                  <span style={{ fontSize: 11, color: "var(--text-3)" }}>{jarbasItemAgeLabel(it.at)}</span>
                  {arquivado && <span style={{ fontSize: 11, color: "var(--text-3)" }}>· arquivado</span>}
                  {it.kind === "pendencia" && it.followUpAt && <span style={{ fontSize: 11, color: "var(--orange)" }}>· retorno em {new Date(it.followUpAt + "T12:00").toLocaleDateString("pt-BR")}</span>}
                </div>
                <div style={{ fontSize: 14 }}>{it.text}</div>
                {it.entidades?.length > 0 && <div style={{ fontSize: 11.5, color: "var(--text-3)", marginTop: 3 }}>{it.entidades.join(", ")}</div>}
              </div>
              <button onClick={() => toggleStatus(it.id)}
                style={{ background: "none", border: "1px solid var(--border)", borderRadius: 8, padding: "5px 10px", color: "var(--text-3)", cursor: "pointer", fontSize: 12, flexShrink: 0 }}>
                {arquivado ? "Restaurar" : "Arquivar"}
              </button>
            </div>
          </div>
        );
      })}
    </JarbasSectionCard>
  );
}

// ─── Perfil vivo: "O que o Jarbas sabe de mim" ───────────────────────────────
// mem.perfil é montado pelo PRÓPRIO Worker (consolidação diária) — aqui o Gustavo
// edita por cima: item novo/editado vira fonte:"manual" (a consolidação nunca toca),
// item apagado vira entrada em mem.perfilVetos (a consolidação nunca volta a trazer
// algo equivalente). Mesmas 5 categorias e mesmo limite de 1.500 caracteres que o
// Worker usa (ver worker/index.js PARTE H) — reimplementado aqui só pro aviso da UI,
// a garantia de verdade continua sendo o corte do lado do Worker na consolidação.
const JARBAS_PERFIL_CATEGORIAS = [
  { id: "pessoal", label: "Pessoal" },
  { id: "profissional", label: "Profissional" },
  { id: "emFoco", label: "Em foco agora" },
  { id: "planos", label: "Planos" },
  { id: "preocupacoes", label: "Preocupações" },
];
const JARBAS_PERFIL_LIMITE_CHARS = 1500;
const JARBAS_PERFIL_FONTE_LABELS = { conversa: "conversa", painel: "painel", diario: "diário", manual: "você" };

function perfilVazioLocal() {
  return { pessoal: [], profissional: [], emFoco: [], planos: [], preocupacoes: [], humorRecente: "", atualizadoEm: null };
}

// Mesma normalização do Worker (normalizeText): minúsculas, sem acento, sem pontuação.
function normalizarTextoPerfil(s) {
  return String(s || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9\s]/g, " ").replace(/\s+/g, " ").trim();
}

// Mesma regra do Worker (adicionarVeto): normaliza, deduplica pelo texto, mais
// recente primeiro, capado em 100.
function adicionarVetoLocal(vetosBrutos, textoCru, hojeISO) {
  const n = normalizarTextoPerfil(textoCru);
  const atuais = (Array.isArray(vetosBrutos) ? vetosBrutos : [])
    .filter(v => v && typeof v.texto === "string")
    .map(v => ({ texto: v.texto, data: v.data || null }));
  if (!n) return atuais;
  const semDuplicata = atuais.filter(v => v.texto !== n);
  return [{ texto: n, data: hojeISO }, ...semDuplicata].slice(0, 100);
}

function JarbasPerfilTab({ mem, setMem }) {
  const perfil = mem?.perfil || perfilVazioLocal();
  const vetos = Array.isArray(mem?.perfilVetos) ? mem.perfilVetos : [];
  const ideias = Array.isArray(mem?.ideias) ? mem.ideias : [];
  const vazio = !mem?.perfil || (JARBAS_PERFIL_CATEGORIAS.every(c => !(perfil[c.id] || []).length) && !perfil.humorRecente);

  const [editing, setEditing] = useState(null); // { cat, idx } | null
  const [editText, setEditText] = useState("");
  const [addingCat, setAddingCat] = useState(null); // id da categoria com o form de "+ Adicionar" aberto
  const [addText, setAddText] = useState("");
  const [erro, setErro] = useState("");
  const [confirmandoZerar, setConfirmandoZerar] = useState(false);

  const avisarSeCheio = (perfilCandidato) => {
    if (JSON.stringify(perfilCandidato).length > JARBAS_PERFIL_LIMITE_CHARS) {
      setErro("Perfil cheio (limite de 1.500 caracteres) — apague algo antes de adicionar mais.");
      return true;
    }
    setErro("");
    return false;
  };

  const confirmAdd = (catId) => {
    const texto = addText.trim().slice(0, 200);
    if (!texto) { setAddingCat(null); return; }
    const candidato = { ...perfil, [catId]: [...(perfil[catId] || []), { texto, data: todayISODate(), fonte: "manual" }] };
    if (avisarSeCheio(candidato)) return;
    setMem(prev => {
      const p = (prev && prev.perfil) || perfilVazioLocal();
      return { ...(prev || {}), perfil: { ...p, [catId]: [...(p[catId] || []), { texto, data: todayISODate(), fonte: "manual" }], atualizadoEm: new Date().toISOString() } };
    });
    setAddText("");
    setAddingCat(null);
  };

  const startEdit = (catId, idx, textoAtual) => { setErro(""); setEditing({ cat: catId, idx }); setEditText(textoAtual); };

  const confirmEdit = () => {
    const { cat, idx } = editing;
    const novoTexto = editText.trim().slice(0, 200);
    if (!novoTexto) { setEditing(null); return; }
    const antigo = (perfil[cat] || [])[idx];
    if (!antigo) { setEditing(null); return; }
    const candidato = { ...perfil, [cat]: (perfil[cat] || []).map((it, i) => (i === idx ? { texto: novoTexto, data: todayISODate(), fonte: "manual" } : it)) };
    if (antigo.texto !== novoTexto && avisarSeCheio(candidato)) return;
    setMem(prev => {
      const p = (prev && prev.perfil) || perfilVazioLocal();
      const lista = [...(p[cat] || [])];
      const antigoReal = lista[idx];
      if (!antigoReal) return prev || {};
      lista[idx] = { texto: novoTexto, data: todayISODate(), fonte: "manual" };
      // Edição = item novo "manual" + veta o texto antigo (PARTE A.3) — só quando o
      // texto de fato mudou; só corrigir maiúscula/data não precisa vetar nada.
      const novosVetos = antigoReal.texto !== novoTexto ? adicionarVetoLocal(prev?.perfilVetos, antigoReal.texto, todayISODate()) : (prev?.perfilVetos || []);
      return { ...(prev || {}), perfil: { ...p, [cat]: lista, atualizadoEm: new Date().toISOString() }, perfilVetos: novosVetos };
    });
    setEditing(null);
  };

  const delItem = (catId, idx) => {
    const item = (perfil[catId] || [])[idx];
    if (!item) return;
    if (!confirm(`Apagar "${item.texto}"? O Jarbas não vai mais registrar algo parecido com isso de novo.`)) return;
    setMem(prev => {
      const p = (prev && prev.perfil) || perfilVazioLocal();
      const lista = [...(p[catId] || [])];
      const removido = lista[idx];
      if (!removido) return prev || {};
      lista.splice(idx, 1);
      const novosVetos = adicionarVetoLocal(prev?.perfilVetos, removido.texto, todayISODate());
      return { ...(prev || {}), perfil: { ...p, [catId]: lista, atualizadoEm: new Date().toISOString() }, perfilVetos: novosVetos };
    });
  };

  const liberarVeto = (textoNorm) => {
    setMem(prev => ({ ...(prev || {}), perfilVetos: (prev?.perfilVetos || []).filter(v => v.texto !== textoNorm) }));
  };

  const delIdeia = (idx) => {
    if (!confirm("Apagar essa ideia?")) return;
    setMem(prev => ({ ...(prev || {}), ideias: (prev?.ideias || []).filter((_, i) => i !== idx) }));
  };

  const zerarPerfil = () => {
    if (!confirmandoZerar) { setConfirmandoZerar(true); return; }
    setConfirmandoZerar(false);
    setMem(prev => {
      const p = (prev && prev.perfil) || perfilVazioLocal();
      const todosTextos = JARBAS_PERFIL_CATEGORIAS.flatMap(c => (p[c.id] || []).map(i => i.texto));
      let novosVetos = Array.isArray(prev?.perfilVetos) ? prev.perfilVetos : [];
      for (const t of todosTextos) novosVetos = adicionarVetoLocal(novosVetos, t, todayISODate());
      return { ...(prev || {}), perfil: { ...perfilVazioLocal(), atualizadoEm: new Date().toISOString() }, perfilVetos: novosVetos };
    });
  };

  const touchBtn = { background: "none", border: "1px solid var(--border)", borderRadius: 8, padding: "7px 9px", color: "var(--text-3)", cursor: "pointer", display: "flex", alignItems: "center" };

  return (
    <div>
      <JarbasSectionCard title="O que o Jarbas sabe de mim" subtitle='O Jarbas monta isto sozinho a partir das nossas conversas e do painel, uma vez por dia. O que você apagar ele não volta a registrar. O que você escrever aqui ele trata como verdade.'>
        {vazio ? (
          <Empty text="O Jarbas ainda não montou seu perfil; ele faz isso uma vez por dia, depois de conversar com você." />
        ) : (
          <div style={{ display: "flex", gap: 16, flexWrap: "wrap", fontSize: 13, color: "var(--text-3)" }}>
            <span>Atualizado em {perfil.atualizadoEm ? new Date(perfil.atualizadoEm).toLocaleString("pt-BR") : "nunca"}</span>
            {perfil.humorRecente && <span>· Humor recente: <strong style={{ color: "var(--text-1)" }}>{perfil.humorRecente}</strong></span>}
          </div>
        )}
        {erro && <div style={{ fontSize: 12.5, color: "var(--orange)", marginTop: 10 }}>{erro}</div>}
      </JarbasSectionCard>

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(280px, 1fr))", gap: 16, marginBottom: 20 }}>
        {JARBAS_PERFIL_CATEGORIAS.map(cat => {
          const itens = perfil[cat.id] || [];
          return (
            <div key={cat.id} style={{ background: "var(--bg-card)", border: "1px solid var(--border)", borderRadius: 14, padding: 16 }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 10 }}>
                <div style={{ fontWeight: 800, fontSize: 14 }}>{cat.label}</div>
                <button onClick={() => { setErro(""); setAddingCat(addingCat === cat.id ? null : cat.id); setAddText(""); }}
                  aria-label={`Adicionar em ${cat.label}`} style={{ ...touchBtn, color: "var(--accent)", borderColor: "var(--accent)" }}>
                  <Icon path={I.plus} size={14} />
                </button>
              </div>

              {itens.length === 0 && <div style={{ fontSize: 12.5, color: "var(--text-3)" }}>Nada aqui ainda.</div>}

              {itens.map((item, idx) => (
                <div key={idx} style={{ padding: "10px 0", borderBottom: "1px solid var(--border-2)" }}>
                  {editing && editing.cat === cat.id && editing.idx === idx ? (
                    <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                      <input autoFocus style={inp} maxLength={200} value={editText} onChange={e => setEditText(e.target.value)}
                        onKeyDown={e => { if (e.key === "Enter") confirmEdit(); if (e.key === "Escape") setEditing(null); }} />
                      <div style={{ display: "flex", gap: 8 }}>
                        <button onClick={confirmEdit} style={{ ...touchBtn, color: "var(--green)", borderColor: "var(--green)" }} aria-label="Salvar"><Icon path={I.check} size={14} /></button>
                        <button onClick={() => setEditing(null)} style={touchBtn} aria-label="Cancelar"><Icon path={I.x} size={14} /></button>
                      </div>
                    </div>
                  ) : (
                    <div style={{ display: "flex", justifyContent: "space-between", gap: 10, alignItems: "flex-start" }}>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ fontSize: 14 }}>{item.texto}</div>
                        <div style={{ fontSize: 11, color: "var(--text-3)", marginTop: 3 }}>
                          {item.data ? new Date(item.data + "T12:00").toLocaleDateString("pt-BR") : "sem data"} · {JARBAS_PERFIL_FONTE_LABELS[item.fonte] || item.fonte || "painel"}
                        </div>
                      </div>
                      <div style={{ display: "flex", gap: 6, flexShrink: 0 }}>
                        <button onClick={() => startEdit(cat.id, idx, item.texto)} style={touchBtn} aria-label="Editar"><Icon path={I.edit} size={13} /></button>
                        <button onClick={() => delItem(cat.id, idx)} style={touchBtn} aria-label="Apagar"><Icon path={I.trash} size={13} /></button>
                      </div>
                    </div>
                  )}
                </div>
              ))}

              {addingCat === cat.id && (
                <div style={{ display: "flex", flexDirection: "column", gap: 8, marginTop: 10 }}>
                  <input autoFocus style={inp} maxLength={200} placeholder="Escrever algo novo..." value={addText}
                    onChange={e => setAddText(e.target.value)} onKeyDown={e => { if (e.key === "Enter") confirmAdd(cat.id); if (e.key === "Escape") setAddingCat(null); }} />
                  <div style={{ display: "flex", gap: 8 }}>
                    <button onClick={() => confirmAdd(cat.id)} style={btn("var(--accent)")}>Adicionar</button>
                    <button onClick={() => setAddingCat(null)} style={{ background: "transparent", border: "1px solid var(--border)", borderRadius: 10, padding: "10px 20px", color: "var(--text-3)", cursor: "pointer" }}>Cancelar</button>
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>

      <JarbasSectionCard title="Ideias do dia" subtitle="O que o Jarbas trouxe sozinho, cruzando o que sabe de você com sua agenda e tarefas.">
        {ideias.length === 0 && <Empty text="Nenhuma ideia ainda." />}
        {ideias.map((ideia, idx) => (
          <div key={idx} style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 10, padding: "10px 0", borderBottom: "1px solid var(--border-2)" }}>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontSize: 14 }}>{ideia.texto}</div>
              <div style={{ fontSize: 11, color: "var(--text-3)", marginTop: 3 }}>{ideia.data ? new Date(ideia.data + "T12:00").toLocaleDateString("pt-BR") : ""}</div>
            </div>
            <button onClick={() => delIdeia(idx)} style={touchBtn} aria-label="Apagar ideia"><Icon path={I.trash} size={13} /></button>
          </div>
        ))}
      </JarbasSectionCard>

      <JarbasSectionCard title={`Vetos ativos: ${vetos.length}`} subtitle="Textos que você apagou — o Jarbas não volta a registrar nada parecido com eles. Expiram sozinhos depois de 180 dias.">
        {vetos.length === 0 && <Empty text="Nenhum veto ativo." />}
        {vetos.map((v) => (
          <div key={v.texto} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, padding: "8px 0", borderBottom: "1px solid var(--border-2)" }}>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontSize: 13 }}>{v.texto}</div>
              <div style={{ fontSize: 11, color: "var(--text-3)" }}>{v.data ? new Date(v.data + "T12:00").toLocaleDateString("pt-BR") : ""}</div>
            </div>
            <button onClick={() => liberarVeto(v.texto)} style={{ background: "none", border: "1px solid var(--border)", borderRadius: 8, padding: "7px 12px", color: "var(--text-3)", cursor: "pointer", fontSize: 12, flexShrink: 0 }}>Liberar</button>
          </div>
        ))}

        <div style={{ marginTop: 20, paddingTop: 16, borderTop: "1px solid var(--border-2)", display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
          <button onClick={zerarPerfil} style={btn(confirmandoZerar ? "var(--red)" : "var(--border)")}>
            {confirmandoZerar ? "Confirmar: apagar tudo?" : "Zerar perfil"}
          </button>
          {confirmandoZerar && (
            <button onClick={() => setConfirmandoZerar(false)} style={{ background: "transparent", border: "1px solid var(--border)", borderRadius: 10, padding: "10px 20px", color: "var(--text-3)", cursor: "pointer" }}>Cancelar</button>
          )}
          <span style={{ fontSize: 12, color: "var(--text-3)" }}>Apaga tudo, inclusive o que você escreveu — e veta tudo até o limite de 100.</span>
        </div>
      </JarbasSectionCard>
    </div>
  );
}

// ─── Rotina e avisos: sono, orçamento de avisos, briefing matinal, pendências ───
// Só os campos de sono/avisos/briefing — nunca inclui `aparencia` (campo irmão
// dentro de mem.config, editado por JarbasAparenciaTab), pra essa aba nunca
// sobrescrever a aparência com um valor antigo ao salvar.
const JARBAS_CONFIG_KEYS = ["sonoInicio", "sonoFim", "maxAvisosDia", "antecedenciaCompromissoMin", "vigiaAtivo", "briefingHora", "briefingAtivo", "pendenciasAtivas"];

function JarbasRotinaAvisosTab({ mem, setMem }) {
  const current = JARBAS_CONFIG_KEYS.reduce((acc, k) => ({ ...acc, [k]: (mem?.config || {})[k] !== undefined ? mem.config[k] : JARBAS_CONFIG_DEFAULTS[k] }), {});
  const [form, setForm] = useState(current);
  useEffect(() => { setForm(current); }, [JSON.stringify(current)]);
  const [saved, flash] = useSaveFlash();

  const dirty = JSON.stringify(form) !== JSON.stringify(current);
  const save = () => {
    const clean = {
      ...form,
      maxAvisosDia: Math.max(0, parseInt(form.maxAvisosDia, 10) || 0),
      antecedenciaCompromissoMin: Math.max(1, parseInt(form.antecedenciaCompromissoMin, 10) || JARBAS_CONFIG_DEFAULTS.antecedenciaCompromissoMin),
      sonoInicio: /^\d{2}:\d{2}$/.test(form.sonoInicio || "") ? form.sonoInicio : JARBAS_CONFIG_DEFAULTS.sonoInicio,
      sonoFim: /^\d{2}:\d{2}$/.test(form.sonoFim || "") ? form.sonoFim : JARBAS_CONFIG_DEFAULTS.sonoFim,
      briefingHora: /^\d{2}:\d{2}$/.test(form.briefingHora || "") ? form.briefingHora : JARBAS_CONFIG_DEFAULTS.briefingHora,
    };
    // Merge explícito só dos campos conhecidos desta aba — nunca `{...clean}` por
    // cima de todo o config, pra nunca arrastar um `aparencia` antigo de volta.
    setMem(prev => ({ ...(prev || {}), config: { ...(prev?.config || {}), ...JARBAS_CONFIG_KEYS.reduce((acc, k) => ({ ...acc, [k]: clean[k] }), {}) } }));
    flash();
  };

  const Field = ({ label, help, children }) => (
    <div style={{ marginBottom: 16 }}>
      <label style={{ fontSize: 13, fontWeight: 600, display: "block", marginBottom: 4 }}>{label}</label>
      {help && <div style={{ fontSize: 12, color: "var(--text-3)", marginBottom: 6 }}>{help}</div>}
      {children}
    </div>
  );

  return (
    <JarbasSectionCard title="Rotina e avisos" subtitle="Quando o Jarbas dorme, quantos avisos manda por dia, e o resumo matinal." onSave={save} dirty={dirty} saved={saved}>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 16 }}>
        <Field label="Início do sono" help="A partir desse horário, o Jarbas só avisa sobre compromissos muito próximos.">
          <input type="time" style={inp} value={form.sonoInicio} onChange={e => setForm(f => ({ ...f, sonoInicio: e.target.value }))} />
        </Field>
        <Field label="Fim do sono" help="Depois desse horário, o Jarbas volta ao normal.">
          <input type="time" style={inp} value={form.sonoFim} onChange={e => setForm(f => ({ ...f, sonoFim: e.target.value }))} />
        </Field>
      </div>
      <Field label="Máximo de avisos espontâneos por dia" help="Não conta compromissos, lembretes nem alarmes que você mesmo marcou.">
        <input type="number" min={0} max={50} style={inp} value={form.maxAvisosDia} onChange={e => setForm(f => ({ ...f, maxAvisosDia: e.target.value }))} />
      </Field>
      <Field label="Avisar compromisso com quantos minutos de antecedência" help="Quanto tempo antes do horário marcado o Jarbas te lembra.">
        <input type="number" min={1} max={180} style={inp} value={form.antecedenciaCompromissoMin} onChange={e => setForm(f => ({ ...f, antecedenciaCompromissoMin: e.target.value }))} />
      </Field>
      <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13, marginBottom: 20 }}>
        <input type="checkbox" checked={form.vigiaAtivo !== false} onChange={e => setForm(f => ({ ...f, vigiaAtivo: e.target.checked }))} />
        Vigia ligado (avisos proativos e observação do painel)
      </label>

      <hr style={{ border: "none", borderTop: "1px solid var(--border-2)", margin: "4px 0 20px" }} />

      <Field label="Horário do resumo matinal" help="Todo dia, nesse horário, o Jarbas te cumprimenta sem você chamar — com clima, agenda, tarefas, contas e pendências do dia.">
        <input type="time" style={inp} value={form.briefingHora} onChange={e => setForm(f => ({ ...f, briefingHora: e.target.value }))} />
      </Field>
      <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13, marginBottom: 10 }}>
        <input type="checkbox" checked={form.briefingAtivo !== false} onChange={e => setForm(f => ({ ...f, briefingAtivo: e.target.checked }))} />
        Resumo matinal ligado
      </label>
      <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13 }}>
        <input type="checkbox" checked={form.pendenciasAtivas !== false} onChange={e => setForm(f => ({ ...f, pendenciasAtivas: e.target.checked }))} />
        Lembrar de coisas que você disse que ia fazer
      </label>
    </JarbasSectionCard>
  );
}

function normalizarApelido(raw) {
  return String(raw || "").trim().toLowerCase();
}

// ─── Voz e ativação: apelidos e janela de continuidade do modo mãos livres ───
// Só o campo `voz` dentro de mem.config — salva com merge explícito (nunca
// `{...form}` por cima de todo o config), pra nunca arrastar de volta um valor
// antigo de sono/avisos/briefing nem de aparencia.
function JarbasVozTab({ mem, setMem }) {
  const current = { ...JARBAS_VOZ_DEFAULTS, ...(mem?.config?.voz || {}) };
  const [form, setForm] = useState(current);
  useEffect(() => { setForm(current); }, [JSON.stringify(current)]);
  const [saved, flash] = useSaveFlash();
  const [apelidoInput, setApelidoInput] = useState("");
  const [apelidoErr, setApelidoErr] = useState("");

  const dirty = JSON.stringify(form) !== JSON.stringify(current);
  const save = () => {
    const janela = Math.max(0, Math.min(60, parseInt(form.janelaConversaSeg, 10) || 0));
    setMem(prev => ({
      ...(prev || {}),
      config: {
        ...(prev?.config || {}),
        voz: {
          apelidos: (form.apelidos || []).length ? form.apelidos : JARBAS_VOZ_DEFAULTS.apelidos,
          janelaConversaSeg: janela,
          exigirApelidoSempre: !!form.exigirApelidoSempre,
        },
      },
    }));
    flash();
  };

  const addApelido = () => {
    const limpo = normalizarApelido(apelidoInput);
    if (!limpo) { setApelidoErr(""); return; }
    if (limpo.length < 4 || limpo.length > 20) { setApelidoErr("O apelido precisa ter entre 4 e 20 letras."); return; }
    if ((form.apelidos || []).includes(limpo)) { setApelidoErr("Esse apelido já está na lista."); return; }
    if ((form.apelidos || []).length >= 12) { setApelidoErr("Máximo de 12 apelidos."); return; }
    setApelidoErr("");
    setForm(f => ({ ...f, apelidos: [...(f.apelidos || []), limpo] }));
    setApelidoInput("");
  };
  const delApelido = (ap) => setForm(f => ({ ...f, apelidos: (f.apelidos || []).filter(a => a !== ap) }));
  const restaurarApelidos = () => { setForm(f => ({ ...f, apelidos: [...JARBAS_VOZ_DEFAULTS.apelidos] })); setApelidoErr(""); };

  return (
    <JarbasSectionCard title="Voz e ativação" subtitle='Como o Jarbas sabe que você está chamando ele em mãos livres — nesse modo, ele só leva em conta o que você fala depois de te ouvir dizer um dos apelidos abaixo, e ignora a própria voz (pra não se confundir ouvindo a si mesmo falar).' onSave={save} dirty={dirty} saved={saved}>
      <div style={{ marginBottom: 24 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 4 }}>
          <label style={{ fontSize: 13, fontWeight: 600 }}>Como chamar o Jarbas</label>
          <button onClick={restaurarApelidos} style={{ background: "none", border: "1px solid var(--border)", borderRadius: 8, padding: "5px 10px", color: "var(--text-3)", cursor: "pointer", fontSize: 11.5 }}>Restaurar padrão</button>
        </div>
        <div style={{ fontSize: 12, color: "var(--text-3)", marginBottom: 10 }}>Qualquer uma dessas palavras, ditas no início da frase, chama o Jarbas em mãos livres.</div>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginBottom: 10 }}>
          {(form.apelidos || []).length === 0 && <Empty text="Nenhum apelido — o Jarbas não vai responder em mãos livres." />}
          {(form.apelidos || []).map(ap => (
            <span key={ap} style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12.5, padding: "6px 6px 6px 12px", borderRadius: 20, border: "1px solid var(--border)", background: "var(--bg-input)" }}>
              {ap}
              <button onClick={() => delApelido(ap)} aria-label={`Remover "${ap}"`}
                style={{ background: "none", border: "none", color: "var(--text-3)", cursor: "pointer", fontSize: 14, lineHeight: 1, padding: "0 4px" }}>×</button>
            </span>
          ))}
        </div>
        <div style={{ display: "flex", gap: 10 }}>
          <input style={{ ...inp, flex: 1 }} placeholder="Adicionar apelido (ex: jarbinho)" value={apelidoInput}
            onChange={e => setApelidoInput(e.target.value)} onKeyDown={e => { if (e.key === "Enter") addApelido(); }} />
          <button onClick={addApelido} style={{ ...btn(), padding: "10px 20px", whiteSpace: "nowrap" }}>+ Adicionar</button>
        </div>
        {apelidoErr && <div style={{ fontSize: 12, color: "var(--orange)", marginTop: 6 }}>{apelidoErr}</div>}
      </div>

      <hr style={{ border: "none", borderTop: "1px solid var(--border-2)", margin: "4px 0 20px" }} />

      <div style={{ marginBottom: 16 }}>
        <label style={{ fontSize: 13, fontWeight: 600, display: "flex", justifyContent: "space-between" }}>
          <span>Janela de continuidade</span><span style={{ color: "var(--text-3)", fontWeight: 400 }}>{form.janelaConversaSeg}s</span>
        </label>
        <div style={{ fontSize: 12, color: "var(--text-3)", margin: "4px 0 6px" }}>Depois que o Jarbas termina de falar, você pode continuar por esse tempo sem repetir o nome. 0 = sempre dizer o nome.</div>
        <input type="range" min={0} max={60} step={1} value={form.janelaConversaSeg} disabled={!!form.exigirApelidoSempre}
          onChange={e => setForm(f => ({ ...f, janelaConversaSeg: Number(e.target.value) }))} style={{ width: "100%", opacity: form.exigirApelidoSempre ? 0.5 : 1 }} />
      </div>
      <label style={{ display: "flex", alignItems: "flex-start", gap: 8, fontSize: 13 }}>
        <input type="checkbox" checked={!!form.exigirApelidoSempre} onChange={e => setForm(f => ({ ...f, exigirApelidoSempre: e.target.checked }))} style={{ marginTop: 2 }} />
        <span>Sempre exigir o nome<div style={{ fontSize: 12, color: "var(--text-3)", marginTop: 2 }}>Ignora a janela de continuidade acima — todo pedido precisa começar com um dos apelidos.</div></span>
      </label>
    </JarbasSectionCard>
  );
}

// ─── Aparência: rosto e cenário do Jarbas (ainda não consumido pelo app) ───
function JarbasAparenciaTab({ mem, setMem, isDesktop }) {
  const current = { ...JARBAS_APARENCIA_DEFAULTS, ...(mem?.config?.aparencia || {}), materializacaoEspontanea: { ...JARBAS_APARENCIA_DEFAULTS.materializacaoEspontanea, ...(mem?.config?.aparencia?.materializacaoEspontanea || {}) } };
  const [form, setForm] = useState(current);
  useEffect(() => { setForm(current); }, [JSON.stringify(current)]);
  const [saved, flash] = useSaveFlash();

  const dirty = JSON.stringify(form) !== JSON.stringify(current);
  const save = () => {
    setMem(prev => ({ ...(prev || {}), config: { ...(prev?.config || {}), aparencia: form } }));
    flash();
  };
  const restaurarPadroes = () => setForm(JARBAS_APARENCIA_DEFAULTS);

  const setNum = (key) => (e) => setForm(f => ({ ...f, [key]: Number(e.target.value) }));
  const setBool = (key) => (e) => setForm(f => ({ ...f, [key]: e.target.checked }));
  const setMat = (key) => (e) => setForm(f => ({ ...f, materializacaoEspontanea: { ...f.materializacaoEspontanea, [key]: key === "ativa" ? e.target.checked : Number(e.target.value) } }));
  const toggleExpressao = (id) => setForm(f => {
    const ativas = f.expressoesAtivas || [];
    return { ...f, expressoesAtivas: ativas.includes(id) ? ativas.filter(x => x !== id) : [...ativas, id] };
  });

  const Slider = ({ label, help, keyName, min, max, step }) => (
    <div style={{ marginBottom: 16 }}>
      <label style={{ fontSize: 13, fontWeight: 600, display: "flex", justifyContent: "space-between" }}>
        <span>{label}</span><span style={{ color: "var(--text-3)", fontWeight: 400 }}>{form[keyName]}</span>
      </label>
      {help && <div style={{ fontSize: 12, color: "var(--text-3)", margin: "4px 0 6px" }}>{help}</div>}
      <input type="range" min={min} max={max} step={step} value={form[keyName]} onChange={setNum(keyName)} style={{ width: "100%" }} />
    </div>
  );
  const Toggle = ({ label, help, keyName }) => (
    <label style={{ display: "flex", alignItems: "flex-start", gap: 8, fontSize: 13, marginBottom: 14 }}>
      <input type="checkbox" checked={!!form[keyName]} onChange={setBool(keyName)} style={{ marginTop: 2 }} />
      <span>{label}{help && <div style={{ fontSize: 12, color: "var(--text-3)", marginTop: 2 }}>{help}</div>}</span>
    </label>
  );

  return (
    <div style={{ display: "grid", gridTemplateColumns: isDesktop ? "minmax(0,1fr) 320px" : "1fr", gap: 20, alignItems: "flex-start" }}>
      <JarbasSectionCard title="Aparência" subtitle="Configurações do rosto e do cenário do Jarbas. Aplicado quando o app do Jarbas for atualizado com o novo rosto." onSave={save} dirty={dirty} saved={saved}>
        <div style={{ display: "flex", justifyContent: "flex-end", marginBottom: 10 }}>
          <button onClick={restaurarPadroes} style={{ background: "none", border: "1px solid var(--border)", borderRadius: 8, padding: "6px 12px", color: "var(--text-3)", cursor: "pointer", fontSize: 12 }}>Restaurar padrões</button>
        </div>

        <div style={{ fontSize: 12, fontWeight: 800, color: "var(--text-3)", textTransform: "uppercase", letterSpacing: 1, margin: "10px 0 6px" }}>Movimento</div>
        <Slider label="Velocidade" help="Quão rápido o Jarbas se move e reage." keyName="velocidade" min={0.6} max={1.8} step={0.1} />
        <Slider label="Elasticidade" help="Quanto o rosto 'balança' antes de assentar." keyName="elasticidade" min={0} max={1} step={0.05} />
        <Slider label="Intensidade das expressões" help="Quão exagerada cada expressão aparece." keyName="intensidadeExpressoes" min={0.4} max={1.4} step={0.1} />
        <Toggle label="Olhar vivo" help="O olhar acompanha sutilmente o que está acontecendo na tela." keyName="olharVivo" />
        <Toggle label="Piscadas" help="Pisca de vez em quando, como um ser vivo." keyName="piscadas" />
        <Toggle label="Voltar ao neutro" help="Depois de uma expressão, volta sozinho pro estado neutro." keyName="voltarAoNeutro" />

        <div style={{ fontSize: 12, fontWeight: 800, color: "var(--text-3)", textTransform: "uppercase", letterSpacing: 1, margin: "20px 0 6px" }}>Cenário de fundo</div>
        <Slider label="Intensidade do fundo" help="Quão visível é o cenário atrás do rosto." keyName="fundoIntensidade" min={0} max={1} step={0.05} />
        <Toggle label="Fundo segue o humor" help="As cores do cenário mudam com a emoção do momento." keyName="fundoSegueHumor" />

        <div style={{ fontSize: 12, fontWeight: 800, color: "var(--text-3)", textTransform: "uppercase", letterSpacing: 1, margin: "20px 0 6px" }}>Partículas</div>
        <Slider label="Quantidade de partículas" keyName="particulas" min={3000} max={20000} step={500} />
        <Slider label="Tamanho dos triângulos" keyName="tamanhoTriangulos" min={2} max={9} step={0.5} />
        <Slider label="Velocidade de giro" keyName="girar" min={0} max={1.6} step={0.1} />
        <Slider label="Segundos até dissolver" keyName="manterSegundos" min={3} max={30} step={1} />
        <Toggle label="Manter até dissolver manualmente" help="As partículas só se desfazem quando você pedir, nunca por tempo." keyName="manterAteDissolver" />
        <div style={{ marginBottom: 16 }}>
          <label style={{ fontSize: 13, fontWeight: 600, display: "block", marginBottom: 6 }}>Cores dos materiais</label>
          <select style={{ ...inp, width: "auto" }} value={form.coresMateriais} onChange={e => setForm(f => ({ ...f, coresMateriais: e.target.value }))}>
            <option value="neon">Neon</option>
            <option value="reais">Reais</option>
          </select>
        </div>

        <div style={{ fontSize: 12, fontWeight: 800, color: "var(--text-3)", textTransform: "uppercase", letterSpacing: 1, margin: "20px 0 6px" }}>Telas, conversa e quadros</div>
        <Toggle label="Telas ao redor" help="Agenda, tarefas e contas aparecem em telas flutuando perto do rosto." keyName="telas" />
        <Toggle label="Balões de conversa" help="Cada fala (sua e do Jarbas) aparece num balão, além da legenda." keyName="baloes" />
        <Toggle label="Linhas de sinapse" help="Linhas pulsantes ligando as telas e balões ao rosto." keyName="sinapses" />
        <Toggle label="Lousa real" help="Quando pedir uma conta, equação ou esquema, o Jarbas desenha numa lousa ao lado do rosto." keyName="lousa" />
        <Toggle label="Quadro de pensamento" help="Enquanto ocioso, pode mostrar uma cena curta (praia, fogos, flor, sofá) conforme o humor." keyName="pensamento" />

        <div style={{ fontSize: 12, fontWeight: 800, color: "var(--text-3)", textTransform: "uppercase", letterSpacing: 1, margin: "20px 0 6px" }}>Desempenho</div>
        <Toggle label="Qualidade automática" help="Reduz detalhes sozinho em aparelhos mais fracos." keyName="qualidadeAutomatica" />
        <Toggle label="Efeitos reduzidos" help="Menos movimento — pra aparelhos fracos ou se você preferir uma tela mais quieta." keyName="efeitosReduzidos" />

        <div style={{ fontSize: 12, fontWeight: 800, color: "var(--text-3)", textTransform: "uppercase", letterSpacing: 1, margin: "20px 0 6px" }}>Materialização espontânea</div>
        <label style={{ display: "flex", alignItems: "flex-start", gap: 8, fontSize: 13, marginBottom: 14 }}>
          <input type="checkbox" checked={!!form.materializacaoEspontanea?.ativa} onChange={setMat("ativa")} style={{ marginTop: 2 }} />
          <span>Ativa<div style={{ fontSize: 12, color: "var(--text-3)", marginTop: 2 }}>O Jarbas pode criar algo (forma/cena) espontaneamente, sem você pedir.</div></span>
        </label>
        <div style={{ marginBottom: 6 }}>
          <label style={{ fontSize: 13, fontWeight: 600, display: "flex", justifyContent: "space-between" }}>
            <span>Máximo por dia</span><span style={{ color: "var(--text-3)", fontWeight: 400 }}>{form.materializacaoEspontanea?.maxPorDia}</span>
          </label>
          <input type="range" min={0} max={12} step={1} value={form.materializacaoEspontanea?.maxPorDia ?? 0} onChange={setMat("maxPorDia")} style={{ width: "100%" }} />
        </div>
        <div style={{ marginBottom: 16 }}>
          <label style={{ fontSize: 13, fontWeight: 600, display: "flex", justifyContent: "space-between" }}>
            <span>Intervalo mínimo (minutos)</span><span style={{ color: "var(--text-3)", fontWeight: 400 }}>{form.materializacaoEspontanea?.intervaloMinimoMin}</span>
          </label>
          <input type="range" min={5} max={120} step={5} value={form.materializacaoEspontanea?.intervaloMinimoMin ?? 5} onChange={setMat("intervaloMinimoMin")} style={{ width: "100%" }} />
        </div>

        <div style={{ fontSize: 12, fontWeight: 800, color: "var(--text-3)", textTransform: "uppercase", letterSpacing: 1, margin: "20px 0 10px" }}>Expressões ativas</div>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
          {JARBAS_EXPRESSOES.map(ex => {
            const on = (form.expressoesAtivas || []).includes(ex.id);
            return (
              <label key={ex.id} title={ex.help}
                style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12.5, padding: "6px 10px", borderRadius: 8, border: `1px solid ${on ? "var(--accent)" : "var(--border)"}`, background: on ? "var(--accent-dim)" : "transparent", cursor: "pointer" }}>
                <input type="checkbox" checked={on} onChange={() => toggleExpressao(ex.id)} />
                {ex.emoji} {ex.label}
              </label>
            );
          })}
        </div>
      </JarbasSectionCard>

      <div style={{ background: "var(--bg-card)", border: "1px solid var(--border)", borderRadius: 14, padding: 18, position: "sticky", top: 20 }}>
        <div style={{ fontWeight: 800, fontSize: 14, marginBottom: 10 }}>Como o Jarbas fica</div>
        <div style={{ fontSize: 12, color: "var(--text-3)", marginBottom: 14 }}>Pré-visualização estática (sem WebGL) — o rosto de verdade varia bem mais que isso.</div>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 10 }}>
          {JARBAS_EXPRESSOES.map(ex => {
            const on = (form.expressoesAtivas || []).includes(ex.id);
            return (
              <div key={ex.id} style={{ textAlign: "center", opacity: on ? 1 : 0.3, width: 64 }} title={ex.help}>
                <div style={{ fontSize: 28 }}>{ex.emoji}</div>
                <div style={{ fontSize: 10.5, color: "var(--text-3)", marginTop: 2 }}>{ex.label}</div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

// ─── Criações: galeria somente leitura do que o Jarbas criar (mem.creations) ───
function JarbasCenaCanvas({ data }) {
  const ref = useRef(null);
  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    const w = canvas.width, h = canvas.height;
    ctx.clearRect(0, 0, w, h);
    (Array.isArray(data) ? data : []).forEach(item => {
      const size = Math.max(10, Number(item.s) || 1) * 18;
      ctx.font = `${size}px sans-serif`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(item.e || "✨", (Number(item.x) || 0.5) * w, (Number(item.y) || 0.5) * h);
    });
  }, [data]);
  return <canvas ref={ref} width={260} height={160} style={{ width: "100%", height: 160, background: "var(--bg-input)", borderRadius: 10 }} />;
}

function JarbasCriacaoPreview({ c }) {
  // Criações mais antigas podem ter perdido o `data` do SVG (companion limita o peso do
  // blob sincronizado — só as 15 criações SVG mais recentes guardam o desenho; ver
  // registerCreation em companion/index.html no repo lumeco-bichinho-virtual). Nunca
  // tenta montar uma prévia a partir de data nulo — título/origem/data continuam vindo
  // de JarbasCriacoesTab, aqui só a prévia em si vira esse aviso.
  if (c.semPrevia || c.data == null) {
    return (
      <div style={{ height: 160, background: "var(--bg-input)", borderRadius: 10, display: "flex", alignItems: "center", justifyContent: "center", color: "var(--text-3)", fontSize: 13 }}>
        sem prévia
      </div>
    );
  }
  if (c.kind === "cena") return <JarbasCenaCanvas data={c.data} />;
  if (c.kind === "svg") {
    const svg = String(c.data || "");
    if (/<script/i.test(svg)) return <Empty text="Prévia bloqueada (conteúdo suspeito)." />;
    const dataUri = "data:image/svg+xml;base64," + btoa(unescape(encodeURIComponent(svg)));
    return <img src={dataUri} alt={c.title || "criação"} style={{ width: "100%", height: 160, objectFit: "contain", background: "var(--bg-input)", borderRadius: 10 }} />;
  }
  // "forma" ou "emoji": texto/emoji simples
  return (
    <div style={{ height: 160, background: "var(--bg-input)", borderRadius: 10, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 48 }}>
      {c.data || "✨"}
    </div>
  );
}

const JARBAS_CRIACAO_ORIGEM_LABELS = { pedido: "a pedido", conversa: "durante a conversa", espontaneo: "espontâneo" };

function JarbasCriacoesTab({ mem, setMem }) {
  const creations = mem?.creations || [];
  const remove = (id) => {
    if (!confirm("Remover essa criação da galeria?")) return;
    setMem(prev => ({ ...(prev || {}), creations: (prev?.creations || []).filter(c => c.id !== id) }));
  };
  return (
    <JarbasSectionCard title="Criações" subtitle="Galeria do que o Jarbas já criou (formas, cenas, desenhos) — só leitura, o app preenche isso numa etapa futura.">
      {creations.length === 0 && <Empty text="Ainda não há criações — elas vão aparecer aqui quando o Jarbas criar algo." />}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(220px, 1fr))", gap: 16 }}>
        {creations.map(c => (
          <div key={c.id} style={{ border: "1px solid var(--border)", borderRadius: 12, padding: 12, background: "var(--bg-input)" }}>
            <JarbasCriacaoPreview c={c} />
            <div style={{ fontWeight: 700, fontSize: 13, marginTop: 10 }}>{c.title || "Sem título"}</div>
            <div style={{ fontSize: 11, color: "var(--text-3)", marginTop: 2 }}>
              {c.at ? new Date(c.at).toLocaleString("pt-BR") : ""} · {JARBAS_CRIACAO_ORIGEM_LABELS[c.origem] || c.origem || "origem desconhecida"}
            </div>
            <button onClick={() => remove(c.id)} style={{ marginTop: 10, background: "none", border: "1px solid var(--border)", borderRadius: 8, padding: "5px 10px", color: "var(--text-3)", cursor: "pointer", fontSize: 12 }}>Remover</button>
          </div>
        ))}
      </div>
    </JarbasSectionCard>
  );
}

// ─── Acesso da Toqi: criar/revogar o token da assistente (API /api/toqi) pela tela ───
// O token aparece UMA vez (só fica na memória desta tela); no banco guardamos apenas o hash.
function ToqiAcessoCard() {
  const [tokens, setTokens] = useState(null);
  const [novo, setNovo] = useState(null);
  const [preset, setPreset] = useState("full");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [copiado, setCopiado] = useState(false);

  const call = async (method, body) => {
    const r = await fetch("/api/toqi-admin", {
      method,
      headers: { "Content-Type": "application/json", "x-painel": "1" },
      body: body ? JSON.stringify(body) : undefined,
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.hint || j.error || `HTTP ${r.status}`);
    return j;
  };
  const load = async () => {
    try { setTokens((await call("GET")).tokens); setErr(""); } catch (e) { setErr("Não consegui carregar: " + e.message); }
  };
  useEffect(() => { load(); }, []);

  const criar = async () => {
    setBusy(true); setErr(""); setCopiado(false);
    try {
      const j = await call("POST", { action: "create", name: "Toqi", preset, days: 90 });
      setNovo(j);
      await load();
    } catch (e) { setErr("Não foi possível criar: " + e.message); }
    setBusy(false);
  };
  const revogar = async (id) => {
    if (!window.confirm("Revogar este token? A Toqi perde o acesso na hora.")) return;
    try { await call("POST", { action: "revoke", id }); await load(); } catch (e) { setErr("Não foi possível revogar: " + e.message); }
  };
  const copiar = async () => {
    try { await navigator.clipboard.writeText(novo.token); setCopiado(true); } catch { setErr("Não consegui copiar automaticamente: selecione o texto e copie."); }
  };
  const fmt = (iso) => iso ? new Date(iso).toLocaleDateString("pt-BR") : "—";
  const ativo = (t) => !t.revoked_at && (!t.expires_at || Date.parse(t.expires_at) > Date.now());
  const btn = { background: "var(--accent)", color: "#fff", border: "none", borderRadius: 8, padding: "8px 14px", fontWeight: 700, cursor: "pointer", fontSize: 13 };

  return (
    <JarbasSectionCard title="Acesso da Toqi" subtitle="Crie o token que a Toqi usa para ler e atualizar o painel. Vale 90 dias, você revoga quando quiser e o painel registra o que ela fez (sem guardar o texto).">
      {novo && (
        <div style={{ border: "1px solid var(--accent)", borderRadius: 10, padding: 12, marginBottom: 14 }}>
          <div style={{ fontWeight: 700, fontSize: 13, marginBottom: 6 }}>Token criado — copie agora, ele não será mostrado de novo</div>
          <div style={{ fontFamily: "monospace", fontSize: 13, wordBreak: "break-all", background: "var(--bg-sub)", padding: 10, borderRadius: 8, userSelect: "all" }}>{novo.token}</div>
          <div style={{ display: "flex", gap: 8, marginTop: 10, alignItems: "center", flexWrap: "wrap" }}>
            <button onClick={copiar} style={btn}>{copiado ? "Copiado ✓" : "Copiar token"}</button>
            <button onClick={() => setNovo(null)} style={{ ...btn, background: "transparent", color: "var(--text-2)", border: "1px solid var(--border)" }}>Já copiei, fechar</button>
          </div>
          <div style={{ fontSize: 12, color: "var(--text-3)", marginTop: 8 }}>Cole na configuração da Toqi. Vence em {fmt(novo.expires_at)}.</div>
        </div>
      )}
      <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap", marginBottom: 12 }}>
        <select value={preset} onChange={(e) => setPreset(e.target.value)} style={{ padding: "8px 10px", borderRadius: 8, border: "1px solid var(--border)", background: "var(--bg-sub)", color: "var(--text-1)", fontSize: 13 }}>
          <option value="full">Ler e escrever (recomendado)</option>
          <option value="read">Só ler</option>
          <option value="write">Só escrever</option>
        </select>
        <button onClick={criar} disabled={busy} style={{ ...btn, opacity: busy ? 0.6 : 1 }}>{busy ? "Criando…" : "Criar token da Toqi"}</button>
      </div>
      {err && <div style={{ color: "#f07070", fontSize: 13, marginBottom: 10 }}>{err}</div>}
      {tokens === null ? <div style={{ fontSize: 13, color: "var(--text-3)" }}>Carregando…</div> : tokens.length === 0 ? (
        <div style={{ fontSize: 13, color: "var(--text-3)" }}>Nenhum token criado ainda.</div>
      ) : (
        <div style={{ display: "grid", gap: 8 }}>
          {[...tokens].reverse().map((t) => (
            <div key={t.id} style={{ display: "flex", justifyContent: "space-between", gap: 10, alignItems: "center", border: "1px solid var(--border)", borderRadius: 8, padding: "8px 12px", opacity: ativo(t) ? 1 : 0.5, flexWrap: "wrap" }}>
              <div style={{ fontSize: 13 }}>
                <b>{t.name}</b> · {String(t.scopes).split(",").length === 6 ? "ler e escrever" : String(t.scopes).includes("append") || String(t.scopes).includes("write") ? "só escrever" : "só ler"}
                <div style={{ fontSize: 11, color: "var(--text-3)" }}>
                  criado {fmt(t.created_at)} · {t.revoked_at ? `revogado ${fmt(t.revoked_at)}` : `vence ${fmt(t.expires_at)}`} · último uso: {t.last_used_at ? new Date(t.last_used_at).toLocaleString("pt-BR") : "nunca"}
                </div>
              </div>
              {ativo(t) && <button onClick={() => revogar(t.id)} style={{ background: "none", border: "1px solid var(--border)", borderRadius: 8, padding: "5px 10px", color: "var(--text-2)", cursor: "pointer", fontSize: 12 }}>Revogar</button>}
            </div>
          ))}
        </div>
      )}
    </JarbasSectionCard>
  );
}

// ─── Sistema: só leitura do que já existe no blob ───
function JarbasSistemaTab({ mem }) {
  return (
    <div>
      <JarbasSectionCard title="URL do Worker (Cloudflare)" subtitle="Onde o app do Jarbas fala com o modelo.">
        <div style={{ fontSize: 14, fontFamily: "monospace" }}>{mem?.workerUrl || "ainda não sincronizado"}</div>
      </JarbasSectionCard>
      <JarbasSectionCard title="Localização atual" subtitle="Usada pra clima e pro briefing matinal.">
        <div style={{ fontSize: 14 }}>{mem?.location?.cidade || "ainda não configurada"}</div>
      </JarbasSectionCard>
      <ToqiAcessoCard />
      <p style={{ color: "var(--text-3)", fontSize: 12 }}>Pra trocar a URL do Worker ou a senha de sincronização, use o menu Configurações dentro do próprio app do Jarbas (companion).</p>
    </div>
  );
}

function JarbasPage() {
  const [mem, setMem, memSynced] = useKV("jarbas_memory_v1", null);
  const [recados, setRecados] = useKV("jarbas_recados_v1", []);
  const [tab, setTab] = useState("visao");
  const isDesktop = useIsDesktop();

  const knowledge = mem?.knowledge || {};
  const routines = mem?.routines || [];
  const learned = mem?.learned || [];
  const shortcuts = mem?.shortcuts || [];

  const [kForm, setKForm] = useState(null);
  useEffect(() => { if (memSynced && !kForm) setKForm(knowledge); }, [memSynced]);
  const [knowledgeSaved, flashKnowledgeSaved] = useSaveFlash();
  const knowledgeDirty = !!kForm && JSON.stringify(kForm) !== JSON.stringify(knowledge);

  const saveKnowledge = () => {
    setMem(prev => ({ ...(prev || {}), knowledge: { ...(prev?.knowledge || {}), ...kForm } }));
    flashKnowledgeSaved();
  };

  const [routineForm, setRoutineForm] = useState(null);
  const addRoutine = () => {
    if (!routineForm?.trigger?.trim() || !routineForm.ingredients?.length) return;
    const r = {
      id: "r" + Date.now(),
      trigger: routineForm.trigger.trim(),
      ingredients: routineForm.ingredients,
      links: (routineForm.linksText || "").split("\n").map(s => s.trim()).filter(Boolean),
    };
    setMem(prev => ({ ...(prev || {}), routines: [...(prev?.routines || []), r] }));
    setRoutineForm(null);
  };
  const delRoutine = (id) => {
    if (!confirm("Apagar essa rotina?")) return;
    setMem(prev => ({ ...(prev || {}), routines: (prev?.routines || []).filter(r => r.id !== id) }));
  };

  const [recadoText, setRecadoText] = useState("");
  const addRecado = () => {
    if (!recadoText.trim()) return;
    setRecados(prev => [{ id: Date.now(), text: recadoText.trim(), at: nowISO(), done: false }, ...prev]);
    setRecadoText("");
  };
  const delRecado = (id) => setRecados(prev => prev.filter(r => r.id !== id));
  const toggleRecado = (id) => setRecados(prev => prev.map(r => r.id === id ? { ...r, done: !r.done } : r));

  const [learnedText, setLearnedText] = useState("");
  const addLearned = () => {
    if (!learnedText.trim()) return;
    setMem(prev => ({ ...(prev || {}), learned: [...(prev?.learned || []), { id: Date.now(), text: learnedText.trim(), at: nowISO() }] }));
    setLearnedText("");
  };
  const delLearned = (id) => setMem(prev => ({ ...(prev || {}), learned: (prev?.learned || []).filter(r => r.id !== id) }));

  const [shortcutForm, setShortcutForm] = useState(null);
  const addShortcut = () => {
    if (!shortcutForm?.gatilho?.trim() || !shortcutForm?.acao) return;
    if (shortcutForm.acao === "resposta_fixa" && !shortcutForm.texto?.trim()) return;
    const s = {
      id: "atl" + Date.now(),
      gatilho: shortcutForm.gatilho.trim(),
      acao: shortcutForm.acao,
      texto: shortcutForm.acao === "resposta_fixa" ? shortcutForm.texto.trim() : "",
    };
    setMem(prev => ({ ...(prev || {}), shortcuts: [...(prev?.shortcuts || []), s] }));
    setShortcutForm(null);
  };
  const delShortcut = (id) => setMem(prev => ({ ...(prev || {}), shortcuts: (prev?.shortcuts || []).filter(s => s.id !== id) }));

  if (!memSynced) return <div style={{ textAlign: "center", padding: "60px 0", color: "var(--text-3)", fontSize: 14 }}>Carregando memória do Jarbas...</div>;

  const navItems = JARBAS_NAV.flatMap(g => g.items);

  const renderTab = () => {
    if (tab === "visao") return <JarbasVisaoGeralTab mem={mem} setMem={setMem} recados={recados} onNavigate={setTab} />;
    if (tab === "itens") return <JarbasMemoriaItensTab mem={mem} setMem={setMem} />;
    if (tab === "perfil") return <JarbasPerfilTab mem={mem} setMem={setMem} />;
    if (tab === "conhecimento" && kForm) {
      return (
        <JarbasSectionCard title="Conhecimento" subtitle='Mesmo conteúdo da tela "Conhecimento" do companion de voz — sincroniza direto com o Jarbas.' onSave={saveKnowledge} dirty={knowledgeDirty} saved={knowledgeSaved}>
          <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
            {JARBAS_KNOWLEDGE_FIELDS.map(f => (
              <div key={f.id}>
                <label style={{ fontSize: 12, color: "var(--text-3)", display: "block", marginBottom: 6 }}>{f.label}</label>
                <textarea style={{ ...inp, resize: "vertical" }} rows={3} value={kForm[f.id] || ""}
                  onChange={e => setKForm({ ...kForm, [f.id]: e.target.value })} />
              </div>
            ))}
          </div>
        </JarbasSectionCard>
      );
    }
    if (tab === "diario") return <JarbasSectionCard title="Diário do Jarbas" subtitle="Tudo que o Jarbas ouviu, fez e viu fica registrado aqui."><JarbasDiarioTab /></JarbasSectionCard>;

    if (tab === "regras") {
      return (
        <JarbasSectionCard title="Regras" subtitle='Regras de comportamento que o Jarbas aprendeu (por voz, dizendo "Jarbas, aprenda que...") ou que você escreve aqui direto — ele segue à risca em toda conversa futura.'>
          <div style={{ display: "flex", gap: 10, marginBottom: 20 }}>
            <input style={{ ...inp, flex: 1 }} placeholder="Ex: quando eu perguntar da agenda, responder só a agenda" value={learnedText}
              onChange={e => setLearnedText(e.target.value)} onKeyDown={e => { if (e.key === "Enter") addLearned(); }} />
            <button onClick={addLearned} style={{ ...btn(), padding: "10px 20px", whiteSpace: "nowrap" }}>+ Adicionar</button>
          </div>
          {learned.length === 0 && <Empty text="Nenhuma regra ensinada ainda." />}
          {[...learned].reverse().map(r => (
            <div key={r.id} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "10px 0", borderBottom: "1px solid var(--border-2)" }}>
              <span style={{ fontSize: 14 }}>{r.text}</span>
              <button onClick={() => delLearned(r.id)} style={{ background: "none", border: "none", color: "var(--text-3)", cursor: "pointer", flexShrink: 0, marginLeft: 10 }}><Icon path={I.trash} size={14} /></button>
            </div>
          ))}
        </JarbasSectionCard>
      );
    }

    if (tab === "atalhos") {
      return (
        <JarbasSectionCard title="Atalhos" subtitle="Atalhos sem IA: quando a frase gatilho aparecer no que você disser, o Jarbas responde direto (agenda, tarefas, contas ou um texto fixo), sem depender do modelo — mais rápido e nunca falha.">
          {shortcuts.length === 0 && <Empty text="Nenhum atalho criado ainda." />}
          {shortcuts.map(s => (
            <div key={s.id} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "10px 0", borderBottom: "1px solid var(--border-2)" }}>
              <div>
                <div style={{ fontWeight: 700, fontSize: 14 }}>"{s.gatilho}"</div>
                <div style={{ fontSize: 12, color: "var(--text-3)" }}>
                  {JARBAS_ATALHO_ACOES.find(a => a.id === s.acao)?.label || s.acao}
                  {s.acao === "resposta_fixa" && s.texto ? `: "${s.texto}"` : ""}
                </div>
              </div>
              <button onClick={() => delShortcut(s.id)} style={{ background: "none", border: "none", color: "var(--text-3)", cursor: "pointer", flexShrink: 0, marginLeft: 10 }}><Icon path={I.trash} size={14} /></button>
            </div>
          ))}

          {!shortcutForm ? (
            <button onClick={() => setShortcutForm({ gatilho: "", acao: "agenda_hoje", texto: "" })}
              style={{ ...btn("var(--purple)"), marginTop: 16, display: "flex", alignItems: "center", gap: 6, width: "auto" }}>
              <Icon path={I.plus} size={14} /> Novo atalho
            </button>
          ) : (
            <div style={{ marginTop: 16, background: "var(--bg-input)", border: "1px solid var(--border)", borderRadius: 14, padding: 16, display: "flex", flexDirection: "column", gap: 12 }}>
              <input style={inp} placeholder='Gatilho (ex: "início do dia")' value={shortcutForm.gatilho}
                onChange={e => setShortcutForm({ ...shortcutForm, gatilho: e.target.value })} />
              <select style={inp} value={shortcutForm.acao} onChange={e => setShortcutForm({ ...shortcutForm, acao: e.target.value })}>
                {JARBAS_ATALHO_ACOES.map(a => <option key={a.id} value={a.id}>{a.label}</option>)}
              </select>
              {shortcutForm.acao === "resposta_fixa" && (
                <textarea style={{ ...inp, resize: "vertical" }} rows={2} placeholder="Texto que o Jarbas deve responder"
                  value={shortcutForm.texto} onChange={e => setShortcutForm({ ...shortcutForm, texto: e.target.value })} />
              )}
              <div style={{ display: "flex", gap: 10 }}>
                <button onClick={addShortcut} style={btn("var(--purple)")}>Salvar atalho</button>
                <button onClick={() => setShortcutForm(null)} style={{ background: "transparent", border: "1px solid var(--border)", borderRadius: 10, padding: "10px 20px", color: "var(--text-3)", cursor: "pointer" }}>Cancelar</button>
              </div>
            </div>
          )}
        </JarbasSectionCard>
      );
    }

    if (tab === "rotinas") {
      return (
        <JarbasSectionCard title="Rotinas de voz" subtitle='Gatilhos de voz que juntam várias fontes numa fala só (ex: "bom dia" → clima + notícias + agenda).'>
          {routines.length === 0 && <Empty text="Nenhuma rotina ainda." />}
          {routines.map(r => (
            <div key={r.id} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "10px 0", borderBottom: "1px solid var(--border-2)" }}>
              <div>
                <div style={{ fontWeight: 700, fontSize: 14 }}>"{r.trigger}"</div>
                <div style={{ fontSize: 12, color: "var(--text-3)" }}>
                  {(r.ingredients || []).map(i => JARBAS_INGREDIENT_LABELS[i] || i).join(", ")}
                  {r.links?.length ? ` + ${r.links.length} link(s)` : ""}
                </div>
              </div>
              <button onClick={() => delRoutine(r.id)} style={{ background: "none", border: "none", color: "var(--text-3)", cursor: "pointer" }}><Icon path={I.trash} size={14} /></button>
            </div>
          ))}

          {!routineForm ? (
            <button onClick={() => setRoutineForm({ trigger: "", ingredients: [], linksText: "" })}
              style={{ ...btn("var(--purple)"), marginTop: 16, display: "flex", alignItems: "center", gap: 6, width: "auto" }}>
              <Icon path={I.plus} size={14} /> Nova rotina
            </button>
          ) : (
            <div style={{ marginTop: 16, background: "var(--bg-input)", border: "1px solid var(--border)", borderRadius: 14, padding: 16, display: "flex", flexDirection: "column", gap: 12 }}>
              <input style={inp} placeholder="Gatilho (ex: bom dia)" value={routineForm.trigger} onChange={e => setRoutineForm({ ...routineForm, trigger: e.target.value })} />
              <div style={{ display: "flex", flexWrap: "wrap", gap: 10 }}>
                {Object.entries(JARBAS_INGREDIENT_LABELS).map(([id, label]) => (
                  <label key={id} style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 13 }}>
                    <input type="checkbox" checked={routineForm.ingredients.includes(id)}
                      onChange={e => {
                        const on = e.target.checked;
                        setRoutineForm(f => ({ ...f, ingredients: on ? [...f.ingredients, id] : f.ingredients.filter(x => x !== id) }));
                      }} />
                    {label}
                  </label>
                ))}
              </div>
              <textarea style={{ ...inp, resize: "vertical" }} rows={2} placeholder="Links pra verificar (opcional, um por linha)"
                value={routineForm.linksText} onChange={e => setRoutineForm({ ...routineForm, linksText: e.target.value })} />
              <div style={{ display: "flex", gap: 10 }}>
                <button onClick={addRoutine} style={btn("var(--purple)")}>Salvar rotina</button>
                <button onClick={() => setRoutineForm(null)} style={{ background: "transparent", border: "1px solid var(--border)", borderRadius: 10, padding: "10px 20px", color: "var(--text-3)", cursor: "pointer" }}>Cancelar</button>
              </div>
            </div>
          )}
        </JarbasSectionCard>
      );
    }

    if (tab === "recados") {
      return (
        <JarbasSectionCard title="Recados" subtitle="Deixe recados pro Jarbas tratar numa conversa futura — ele lê e comenta sozinho, e marca como tratado depois.">
          <div style={{ display: "flex", gap: 10, marginBottom: 20 }}>
            <input style={{ ...inp, flex: 1 }} placeholder="Escrever um recado..." value={recadoText}
              onChange={e => setRecadoText(e.target.value)} onKeyDown={e => { if (e.key === "Enter") addRecado(); }} />
            <button onClick={addRecado} style={{ ...btn(), padding: "10px 20px", whiteSpace: "nowrap" }}>+ Adicionar</button>
          </div>
          {recados.length === 0 && <Empty text="Nenhum recado ainda." />}
          {recados.map(r => (
            <div key={r.id} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "10px 0", borderBottom: "1px solid var(--border-2)" }}>
              <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                <button onClick={() => toggleRecado(r.id)}
                  style={{ width: 20, height: 20, borderRadius: 5, border: `2px solid ${r.done ? "var(--green)" : "var(--border)"}`, background: r.done ? "var(--green)" : "transparent", cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
                  {r.done && <Icon path={I.check} size={11} color="#fff" />}
                </button>
                <span style={{ fontSize: 14, textDecoration: r.done ? "line-through" : "none", opacity: r.done ? 0.6 : 1 }}>{r.text}</span>
              </div>
              <button onClick={() => delRecado(r.id)} style={{ background: "none", border: "none", color: "var(--text-3)", cursor: "pointer" }}><Icon path={I.trash} size={14} /></button>
            </div>
          ))}
        </JarbasSectionCard>
      );
    }

    if (tab === "voz") return <JarbasVozTab mem={mem} setMem={setMem} />;
    if (tab === "config") return <JarbasRotinaAvisosTab mem={mem} setMem={setMem} />;
    if (tab === "aparencia") return <JarbasAparenciaTab mem={mem} setMem={setMem} isDesktop={isDesktop} />;
    if (tab === "criacoes") return <JarbasCriacoesTab mem={mem} setMem={setMem} />;
    if (tab === "sistema") return <JarbasSistemaTab mem={mem} />;
    return null;
  };

  return (
    <div style={{ maxWidth: 1400, margin: "0 auto" }}>
      {isDesktop ? (
        <div style={{ display: "flex", gap: 24, alignItems: "flex-start" }}>
          <nav style={{ width: 210, flexShrink: 0 }}>
            {JARBAS_NAV.map(group => (
              <div key={group.id} style={{ marginBottom: 18 }}>
                <div style={{ fontSize: 11, fontWeight: 800, color: "var(--text-3)", letterSpacing: 1, textTransform: "uppercase", padding: "0 10px", marginBottom: 6 }}>{group.label}</div>
                {group.items.map(item => (
                  <button key={item.id} onClick={() => setTab(item.id)}
                    style={{
                      display: "block", width: "100%", textAlign: "left",
                      background: tab === item.id ? "var(--accent)" : "transparent",
                      color: tab === item.id ? "#fff" : "var(--text-2)",
                      border: "none", borderRadius: 10, padding: "9px 10px", fontSize: 13.5,
                      fontWeight: tab === item.id ? 700 : 500, cursor: "pointer", marginBottom: 2,
                    }}>
                    {item.label}
                  </button>
                ))}
              </div>
            ))}
          </nav>
          <div style={{ flex: 1, minWidth: 0 }}>{renderTab()}</div>
        </div>
      ) : (
        <div>
          <div style={{ display: "flex", gap: 8, overflowX: "auto", scrollbarWidth: "none", marginBottom: 20, paddingBottom: 4 }}>
            {navItems.map(item => (
              <button key={item.id} onClick={() => setTab(item.id)}
                style={{
                  flexShrink: 0, whiteSpace: "nowrap",
                  background: tab === item.id ? "var(--accent)" : "var(--bg-card)",
                  border: `1px solid ${tab === item.id ? "var(--accent)" : "var(--border)"}`,
                  color: tab === item.id ? "#fff" : "var(--text-2)",
                  borderRadius: 10, padding: "8px 14px", fontSize: 13, fontWeight: 700, cursor: "pointer",
                }}>
                {item.label}
              </button>
            ))}
          </div>
          {renderTab()}
        </div>
      )}
    </div>
  );
}
// ─── WEATHER PAGE ─────────────────────────────────────────────────────────────
function WeatherPage() {
  const w = useWeather();
  if(!w) return <div style={{textAlign:"center",padding:"60px 0",color:"var(--text-3)",fontSize:14}}>📍 Obtendo localização...</div>;
  if(w.error) return <div style={{textAlign:"center",padding:"60px 0",color:"var(--text-3)",fontSize:14}}>⚠️ {w.error}</div>;
  return (
    <div style={{maxWidth:600,margin:"0 auto"}}>
      <div style={{background:"var(--bg-card)",border:"1px solid var(--border)",borderRadius:20,padding:32,textAlign:"center",marginBottom:20}}>
        <div style={{fontSize:64,marginBottom:8}}>{w.desc?.split(" ")[0]||"🌡"}</div>
        <div style={{fontSize:72,fontWeight:800,color:"var(--accent)",fontFamily:"'DM Mono',monospace"}}>{w.temp}{w.unit}</div>
        <div style={{fontSize:18,color:"var(--text-2)",marginTop:8}}>{w.desc?.split(" ").slice(1).join(" ")}</div>
        <div style={{fontSize:14,color:"var(--text-3)",marginTop:6}}>📍 {w.city||"Carregando..."}</div>
      </div>
      <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:12}}>
        <div style={{background:"var(--bg-card)",border:"1px solid var(--border)",borderRadius:14,padding:20,textAlign:"center"}}>
          <div style={{fontSize:11,color:"var(--text-3)",letterSpacing:1.5,fontWeight:700,marginBottom:8}}>UMIDADE</div>
          <div style={{fontSize:32,fontWeight:800,color:"var(--text-1)"}}>{w.humidity}%</div>
        </div>
        <div style={{background:"var(--bg-card)",border:"1px solid var(--border)",borderRadius:14,padding:20,textAlign:"center"}}>
          <div style={{fontSize:11,color:"var(--text-3)",letterSpacing:1.5,fontWeight:700,marginBottom:8}}>VENTO</div>
          <div style={{fontSize:32,fontWeight:800,color:"var(--text-1)"}}>{w.wind} <span style={{fontSize:14}}>km/h</span></div>
        </div>
      </div>
    </div>
  );
}

// ─── DOCS PAGE ────────────────────────────────────────────────────────────────
// ─── DADOS TAB (password-protected personal backup cards) ────────────────────
function DadosCard({ card, onOpen }) {
  return (
    <div onClick={onOpen}
      style={{background:"var(--bg-card)",border:"1px solid var(--border)",borderRadius:14,padding:16,cursor:"pointer"}}>
      <div style={{display:"flex",alignItems:"center",gap:8,marginBottom:6}}>
        {card.hasImage && <Icon path={I.image} size={13} color="var(--text-3)"/>}
        <div style={{fontWeight:700,fontSize:14}}>{card.title}</div>
      </div>
      {card.text && <div style={{fontSize:12,color:"var(--text-3)",lineHeight:1.4,
        display:"-webkit-box",WebkitLineClamp:3,WebkitBoxOrient:"vertical",overflow:"hidden"}}>{card.text}</div>}
      <div style={{fontSize:10,color:"var(--text-3)",marginTop:8}}>{card.date}</div>
    </div>
  );
}

function DadosTab() {
  const [unlocked, setUnlocked] = useState(false);
  const [pwd, setPwd] = useState("");
  const [err, setErr] = useState(false);

  const [cards, setCards] = useKV("dados_cards_v1", []);
  const [search, setSearch] = useState("");
  const [modal, setModal] = useState(false);
  const [detailId, setDetailId] = useState(null);
  const [editingId, setEditingId] = useState(null);
  const [form, setForm] = useState({title:"",text:""});
  const [imgData, setImgData] = useState(null);
  const [detailImg, setDetailImg] = useState(null);
  const [detailImgLoading, setDetailImgLoading] = useState(false);
  const fileRef = useRef(null);

  const unlock = () => {
    if (pwd===".") { setUnlocked(true); setErr(false); }
    else { setErr(true); setPwd(""); }
  };

  if (!unlocked) {
    return (
      <div style={{display:"flex",flexDirection:"column",alignItems:"center",justifyContent:"center",padding:"80px 20px",gap:14}}>
        <div style={{width:56,height:56,borderRadius:"50%",background:"var(--bg-card)",border:"1px solid var(--border)",display:"flex",alignItems:"center",justifyContent:"center"}}>
          <Icon path={I.lock} size={22} color="var(--text-2)"/>
        </div>
        <div style={{fontSize:14,color:"var(--text-2)",fontWeight:700}}>Área protegida</div>
        <input type="password" value={pwd} autoFocus
          onChange={e=>{setPwd(e.target.value);setErr(false);}}
          onKeyDown={e=>e.key==="Enter"&&unlock()}
          placeholder="Senha"
          style={{...inp,width:200,textAlign:"center"}}/>
        {err && <div style={{fontSize:12,color:"var(--red)"}}>Senha incorreta</div>}
        <button onClick={unlock} style={btn()}>Entrar</button>
      </div>
    );
  }

  const handleImg = e => {
    const file = e.target.files[0]; if(!file) return;
    const reader = new FileReader();
    reader.onload = ev => setImgData(ev.target.result);
    reader.readAsDataURL(file);
  };

  const openNew = () => { setEditingId(null); setForm({title:"",text:""}); setImgData(null); setModal(true); };

  const openEdit = async (c) => {
    setEditingId(c.id); setForm({title:c.title,text:c.text||""}); setImgData(null); setDetailId(null);
    if (c.hasImage) {
      const d = await KV.get("dados_img_"+c.id);
      if (d) setImgData(d);
    }
    setModal(true);
  };

  const save = async () => {
    if (!form.title.trim()) return;
    if (editingId) {
      if (imgData) await KV.set("dados_img_"+editingId, imgData);
      setCards(prev => prev.map(c=>c.id===editingId?{...c,...form,hasImage:!!(imgData||c.hasImage)}:c));
    } else {
      const id = Date.now();
      if (imgData) await KV.set("dados_img_"+id, imgData);
      setCards(prev => [{id,date:now(),...form,hasImage:!!imgData}, ...prev]);
    }
    setModal(false); setEditingId(null); setImgData(null); setForm({title:"",text:""});
  };

  const del = (id) => { setCards(prev=>prev.filter(c=>c.id!==id)); KV.del("dados_img_"+id); setDetailId(null); };

  const openDetail = async (c) => {
    setDetailId(c.id); setDetailImg(null);
    if (c.hasImage) {
      setDetailImgLoading(true);
      const d = await KV.get("dados_img_"+c.id);
      setDetailImg(d); setDetailImgLoading(false);
    }
  };

  const filtered = cards.filter(c=>{
    const q = search.toLowerCase().trim();
    return !q || c.title.toLowerCase().includes(q) || (c.text||"").toLowerCase().includes(q);
  });
  const detailCard = cards.find(c=>c.id===detailId);

  return (
    <div>
      <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:20,flexWrap:"wrap",gap:10}}>
        <div style={{position:"relative",flex:1,maxWidth:320}}>
          <span style={{position:"absolute",left:12,top:"50%",transform:"translateY(-50%)"}}>
            <Icon path={I.search} size={14} color="var(--text-3)"/>
          </span>
          <input value={search} onChange={e=>setSearch(e.target.value)} placeholder="Pesquisar..." style={{...inp,paddingLeft:36}}/>
        </div>
        <button onClick={openNew} style={{...btn(),display:"flex",alignItems:"center",gap:6}}>
          <Icon path={I.plus} size={14}/> Novo Card
        </button>
      </div>

      {filtered.length===0 && <Empty text="Nenhum registro encontrado."/>}
      <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fill,minmax(220px,1fr))",gap:14}}>
        {filtered.map(c=><DadosCard key={c.id} card={c} onOpen={()=>openDetail(c)}/>)}
      </div>

      {modal && (
        <Modal title={editingId?"Editar Card":"Novo Card"} onClose={()=>{setModal(false);setEditingId(null);setImgData(null);}}>
          <div style={{display:"flex",flexDirection:"column",gap:14}}>
            <input style={inp} placeholder="Título" value={form.title} onChange={e=>setForm({...form,title:e.target.value})}/>
            <textarea style={{...inp,resize:"vertical"}} rows={5} placeholder="Texto / informações" value={form.text} onChange={e=>setForm({...form,text:e.target.value})}/>
            <div>
              <button onClick={()=>fileRef.current?.click()}
                style={{...btn("var(--bg-input)"),color:"var(--text-2)",display:"flex",alignItems:"center",gap:6}}>
                <Icon path={I.image} size={14}/> {imgData?"Trocar imagem":"Adicionar imagem"}
              </button>
              <input ref={fileRef} type="file" accept="image/*" onChange={handleImg} style={{display:"none"}}/>
              {imgData && <img src={imgData} alt="preview" style={{marginTop:10,maxWidth:"100%",borderRadius:10,display:"block"}}/>}
            </div>
            <button onClick={save} style={btn()}>Salvar</button>
          </div>
        </Modal>
      )}

      {detailCard && (
        <Modal title={detailCard.title} onClose={()=>setDetailId(null)}>
          <div style={{display:"flex",flexDirection:"column",gap:14,marginBottom:20}}>
            {detailCard.text && <div style={{fontSize:13,color:"var(--text-1)",lineHeight:1.6,whiteSpace:"pre-wrap"}}>{detailCard.text}</div>}
            {detailCard.hasImage && (
              detailImgLoading
                ? <div style={{fontSize:12,color:"var(--text-3)"}}>Carregando imagem...</div>
                : detailImg && <img src={detailImg} alt="" style={{maxWidth:"100%",borderRadius:10}}/>
            )}
            <div style={{fontSize:10,color:"var(--text-3)"}}>{detailCard.date}</div>
          </div>
          <div style={{display:"flex",gap:10}}>
            <button onClick={()=>openEdit(detailCard)}
              style={{...btn(),flex:1,display:"flex",alignItems:"center",justifyContent:"center",gap:6}}>
              <Icon path={I.edit} size={13}/> Editar
            </button>
            <button onClick={()=>del(detailCard.id)}
              style={{...btn("var(--red)"),flex:1,display:"flex",alignItems:"center",justifyContent:"center",gap:6}}>
              <Icon path={I.trash} size={13}/> Excluir
            </button>
          </div>
        </Modal>
      )}
    </div>
  );
}

// ─── RASCUNHO & IMAGENS PAGE ───────────────────────────────────────────────────
// Dados: useKV("rascunhos_v1") = [{id,date,title,notes,tags[],hasImage,imgName,imgType,imgSize, ...}]
// Binário (imagem ou arquivo) em KV "rascunho_img_<id>" (data URL). Campos novos e opcionais:
// kind ("image"|"file"|"link"|"note"|"code"), url, lang, hasFile, fileName, fileType, fileSize.
// Registros antigos (sem kind) continuam válidos: o tipo é derivado de rscType().
const RSC_MAX_BYTES = 3*1024*1024; // o corpo da API tem limite ~4MB e o data URL é ~33% maior
const RSC_FILE_EXT = ["pdf","txt","md","csv","json","doc","docx","xls","xlsx","ppt","pptx"];
const RSC_CODE_LANGS = ["JavaScript","TypeScript","Python","HTML","CSS","SQL","Bash","JSON","Java","C#","PHP","Outra"];
const RSC_CANON_TAGS = [
  { key:"casa",       label:"Casa",        icon:"home" },
  { key:"referencia", label:"Referências", icon:"book" },
  { key:"token",      label:"Token",       icon:"hash" },
  { key:"manual",     label:"Manuais",     icon:"doc" },
  { key:"outro",      label:"Outros",      icon:"folder" },
];
const RSC_TYPE_LABEL = { image:"Imagens", link:"Links", text:"Textos", code:"Códigos", file:"Arquivos" };
const RSC_IMG_CACHE = new Map();
let _rscLastId = 0;
const rscNewId = () => (_rscLastId = Math.max(Date.now(), _rscLastId+1));

const rscPlain = s => String(s||"").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g,"").trim();
const rscNorm = s => {
  let t = rscPlain(s).replace(/^#/,"");
  if (t.endsWith("ais")) t = t.slice(0,-3)+"al";
  else if (t.length>3 && t.endsWith("s")) t = t.slice(0,-1);
  return t;
};
const rscTime = (it) => {
  if (typeof it.id==="number" && it.id>1e12) return it.id;
  const m = String(it.date||"").match(/(\d{1,2})\/(\d{1,2})\/(\d{4})(?:,?\s+(\d{1,2}):(\d{2})(?::(\d{2}))?)?/);
  if (m) return new Date(+m[3],+m[2]-1,+m[1],+(m[4]||0),+(m[5]||0),+(m[6]||0)).getTime();
  const d = Date.parse(it.date); return isNaN(d) ? 0 : d;
};
const RSC_URL_RE = /https?:\/\/[^\s]+/i;
const rscNormUrl = (raw) => {
  let u = String(raw||"").trim(); if (!u || /\s/.test(u)) return null;
  if (!/^https?:\/\//i.test(u)) u = "https://"+u;
  try { const p = new URL(u); return (/^https?:$/.test(p.protocol) && p.hostname.includes(".")) ? p.href : null; } catch { return null; }
};
const rscDomain = (u) => { try { return new URL(u).hostname.replace(/^www\./,""); } catch { return ""; } };
const rscLinkParts = (it) => {
  const notes = (it.notes||"").trim();
  const url = it.url || (notes.match(RSC_URL_RE)||[])[0] || "";
  const rest = notes.replace(url,"").replace(/\s+\n/g,"\n").trim();
  if (it.kind==="link") return { url, title: it.title || rscDomain(url) || url, desc: rest };
  return { url, title: rscDomain(url) || url, desc: rest || it.title || "" };
};
const RSC_CODE_TAGS = ["codigo","snippet","code"];
const rscType = (it) => {
  if (it.kind) return it.kind==="note" ? "text" : it.kind;
  if (it.hasImage) return "image";
  if (it.hasFile) return "file";
  const norm = (it.tags||[]).map(rscNorm);
  if (norm.some(t=>RSC_CODE_TAGS.includes(t))) return "code";
  if (RSC_URL_RE.test(it.notes||"") || norm.includes("link")) return "link";
  return "text";
};
const RSC_SECRET_TAGS = ["token","senha","password","segredo","secret"];
const RSC_SECRET_RE = /\b(senha|password|passwd|pwd|token|secret|segredo|api[_ -]?key)\b|\b(ghp_|gho_|ghs_|sk-|AKIA|xox[bp]-)[A-Za-z0-9_-]{8,}/i;
const rscSensitive = (it) => {
  if ((it.tags||[]).some(t=>RSC_SECRET_TAGS.includes(rscNorm(t)))) return true;
  return RSC_SECRET_RE.test([it.title,it.notes].join(" "));
};
const rscDeriveTitle = (t) => {
  const first = String(t||"").split("\n")[0].trim();
  return first.length>60 ? first.slice(0,60)+"…" : (first || "Sem título");
};
const rscSize = (n) => n>=1048576 ? (n/1048576).toFixed(1)+" MB" : Math.max(1,Math.round(n/1024))+" KB";
const rscCopy = async (text) => {
  try { await navigator.clipboard.writeText(text); return true; } catch {
    try { const ta=document.createElement("textarea"); ta.value=text; ta.style.position="fixed"; ta.style.opacity="0"; document.body.appendChild(ta); ta.select(); const ok=document.execCommand("copy"); ta.remove(); return ok; } catch { return false; }
  }
};
const rscReadFile = (file, onPct) => new Promise((res,rej)=>{
  const r = new FileReader();
  r.onprogress = e => { if (e.lengthComputable && onPct) onPct(e.loaded/e.total); };
  r.onload = () => res(r.result); r.onerror = () => rej(new Error("não foi possível ler o arquivo"));
  r.readAsDataURL(file);
});
const rscShrinkImage = (dataUrl) => new Promise((res,rej)=>{
  const img = new Image();
  img.onload = () => {
    for (const [max,q] of [[2000,0.85],[1400,0.75],[1000,0.7]]) {
      const k = Math.min(1, max/Math.max(img.width,img.height));
      const c = document.createElement("canvas"); c.width=Math.round(img.width*k); c.height=Math.round(img.height*k);
      const g = c.getContext("2d"); g.fillStyle="#fff"; g.fillRect(0,0,c.width,c.height); g.drawImage(img,0,0,c.width,c.height);
      const out = c.toDataURL("image/jpeg",q);
      if (out.length*0.75 <= RSC_MAX_BYTES) return res({data:out,type:"image/jpeg",size:Math.round(out.length*0.75)});
    }
    rej(new Error("imagem grande demais mesmo após reduzir"));
  };
  img.onerror = () => rej(new Error("imagem inválida"));
  img.src = dataUrl;
});
// Valida formato/limite, lê e (se for imagem grande) reduz. Lança Error com mensagem amigável.
const rscPrepare = async (file, onPct) => {
  const ext = (file.name.split(".").pop()||"").toLowerCase();
  const isImg = file.type.startsWith("image/");
  if (!isImg && !RSC_FILE_EXT.includes(ext)) throw new Error("formato não permitido");
  let data = await rscReadFile(file, onPct), type = file.type || "application/octet-stream", size = file.size;
  if (size > RSC_MAX_BYTES) {
    if (isImg && /^image\/(png|jpe?g|webp)$/.test(file.type)) ({data,type,size} = await rscShrinkImage(data));
    else throw new Error(`maior que ${RSC_MAX_BYTES/1048576} MB`);
  }
  return { data, type, size, name:file.name, isImg };
};

function RscMenu({ actions }) {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  useEffect(() => {
    if (!open) return;
    const h = (e) => { if (ref.current && !ref.current.contains(e.target)) setOpen(false); };
    document.addEventListener("mousedown", h); document.addEventListener("touchstart", h);
    return () => { document.removeEventListener("mousedown", h); document.removeEventListener("touchstart", h); };
  }, [open]);
  return (
    <div className="rsc-menu" ref={ref} onClick={e=>e.stopPropagation()}>
      <button className="rsc-dots" aria-label="Mais opções" aria-expanded={open} onClick={()=>setOpen(o=>!o)}>
        <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor"><circle cx="12" cy="5" r="1.8"/><circle cx="12" cy="12" r="1.8"/><circle cx="12" cy="19" r="1.8"/></svg>
      </button>
      {open && (
        <div className="rsc-pop">
          {actions.filter(a=>a).map(a=>(
            <button key={a.label} className={a.danger?"danger":""} onClick={()=>{setOpen(false);a.run();}}>{a.label}</button>
          ))}
        </div>
      )}
    </div>
  );
}

function RscThumb({ item, fit="cover" }) {
  const ref = useRef(null);
  const [vis, setVis] = useState(false);
  const [img, setImg] = useState(() => RSC_IMG_CACHE.get(item.id) || null);
  const [state, setState] = useState(img ? "ok" : "idle");
  useEffect(() => {
    if (vis || !ref.current) return;
    if (typeof IntersectionObserver === "undefined") { setVis(true); return; }
    const io = new IntersectionObserver(es => { if (es.some(e=>e.isIntersecting)) { setVis(true); io.disconnect(); } }, { rootMargin:"300px" });
    io.observe(ref.current);
    return () => io.disconnect();
  }, [vis]);
  useEffect(() => {
    if (!vis || img) return;
    let cancelled = false; setState("loading");
    KV.get("rascunho_img_"+item.id).then(d => {
      if (cancelled) return;
      if (d) {
        if (RSC_IMG_CACHE.size > 40) RSC_IMG_CACHE.delete(RSC_IMG_CACHE.keys().next().value);
        RSC_IMG_CACHE.set(item.id, d); setImg(d); setState("ok");
      } else setState("error");
    });
    return () => { cancelled = true; };
  }, [vis, item.id]);
  return (
    <div ref={ref} className="rsc-thumb">
      {state==="ok" && img
        ? <img src={img} alt={item.title||""} loading="lazy" style={{objectFit:fit}}/>
        : <span className="rsc-thumb-ph">{state==="error" ? <Icon path={I.image} size={26} color="#9db6d3"/> : "Carregando..."}</span>}
      <span className="rsc-badge"><Icon path={I.image} size={14} color="#fff"/></span>
    </div>
  );
}

function RscTags({ tags }) {
  if (!tags?.length) return null;
  return <div className="rsc-tags">{tags.map(t=><span key={t}>#{t}</span>)}</div>;
}

const RSC_FILE_ICON = { pdf:"#d64545", doc:"#2b6cd4", docx:"#2b6cd4", xls:"#1f9d63", xlsx:"#1f9d63", csv:"#1f9d63", ppt:"#d9822b", pptx:"#d9822b" };

function RscCard({ e, view, onOpen, actions }) {
  const { it, type, sens } = e;
  const lp = type==="link" ? rscLinkParts(it) : null;
  const ext = type==="file" ? (it.fileName||"").split(".").pop().toUpperCase().slice(0,4) : "";
  const body = type==="link" ? (lp.desc || lp.url) : type==="file" ? (it.notes || "") : (it.notes || it.title || "");
  const heading = type==="link" ? lp.title : (type==="code" || type==="file" ? (it.title || it.fileName || "") : "");
  const iconPath = type==="link" ? I.link : type==="code" ? I.code : type==="file" ? I.doc : I.doc;
  const showThumb = type==="image";
  const key = (ev) => { if (ev.key==="Enter" || ev.key===" ") { ev.preventDefault(); onOpen(); } };
  return (
    <div className={`rsc-card ${view==="list"?"list":""}`} role="button" tabIndex={0} onClick={onOpen} onKeyDown={key}>
      <RscMenu actions={actions}/>
      {showThumb && <RscThumb item={it}/>}
      <div className="rsc-card-body">
        {!showThumb && (
          sens ? <div className="rsc-ico"><Icon path={I.lock} size={22} color="#16315c"/></div>
          : type==="code" ? <pre className="rsc-code">{(it.notes||"").split("\n").slice(0,6).join("\n")}</pre>
          : type==="file" ? <div className="rsc-ico" style={{color:RSC_FILE_ICON[(it.fileName||"").split(".").pop().toLowerCase()]||"#16315c"}}><span className="rsc-ext">{ext||"ARQ"}</span></div>
          : <div className="rsc-ico"><Icon path={iconPath} size={22} color="#16315c"/></div>
        )}
        {sens ? (
          <div className="rsc-txt rsc-masked">{"•".repeat(14)} <small>conteúdo sensível oculto</small></div>
        ) : (
          <>
            {type==="link" && <div className="rsc-domain"><Icon path={I.link} size={12} color="#2563eb"/> {rscDomain(lp.url)}</div>}
            {heading && type!=="link" && <div className="rsc-h">{heading}</div>}
            {type==="link" && lp.title!==rscDomain(lp.url) && <div className="rsc-h">{lp.title}</div>}
            {type!=="code" && body && <div className="rsc-txt">{body}</div>}
          </>
        )}
        <RscTags tags={it.tags}/>
        <div className="rsc-date">{it.date}</div>
      </div>
    </div>
  );
}

function RscTagPicker({ value, onChange, all }) {
  const [v, setV] = useState("");
  const toggle = (t) => onChange(value.some(x=>rscNorm(x)===rscNorm(t)) ? value.filter(x=>rscNorm(x)!==rscNorm(t)) : [...value, t]);
  const add = () => { const t = v.trim().replace(/^#/,""); if (!t) return; if (!value.some(x=>rscNorm(x)===rscNorm(t))) onChange([...value, t]); setV(""); };
  const shown = Array.from(new Set([...all, ...value]));
  return (
    <div>
      <label className="rsc-lbl">Tags</label>
      {shown.length>0 && (
        <div className="rsc-pick">
          {shown.map(t=>{ const on = value.some(x=>rscNorm(x)===rscNorm(t)); return (
            <button type="button" key={t} className={on?"on":""} onClick={()=>toggle(t)}>#{t}</button>
          ); })}
        </div>
      )}
      <div style={{display:"flex",gap:8}}>
        <input style={{...inp,fontSize:13,flex:1}} value={v} onChange={e=>setV(e.target.value)} placeholder="Nova tag..."
          onKeyDown={e=>{ if (e.key==="Enter") { e.preventDefault(); add(); } }}/>
        <button type="button" onClick={add} style={{...btn("var(--bg-input)"),color:"var(--text-2)",padding:"0 16px"}}>+</button>
      </div>
    </div>
  );
}

// mode: "link" | "note" | "code" | "image" | "file"
function RscEditor({ mode, item, prefill, allTags, onSave, onClose }) {
  const lp = item && mode==="link" ? rscLinkParts(item) : null;
  const [title, setTitle] = useState(item ? (item.kind ? (item.title||"") : "") : "");
  const [url, setUrl] = useState(lp ? lp.url : (prefill?.url||""));
  const [text, setText] = useState(item ? (mode==="link" ? lp.desc : (item.notes || (item.kind?"":item.title) || "")) : (prefill?.text||""));
  const [lang, setLang] = useState(item?.lang || "JavaScript");
  const [tags, setTags] = useState(item?.tags || []);
  const [img, setImg] = useState(null);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const fileRef = useRef(null);
  const titles = { link:"Link da web", note:"Nota de texto", code:"Código / Snippet", image:"Imagem", file:"Arquivo" };

  const pick = async (ev) => {
    const f = ev.target.files[0]; ev.target.value=""; if (!f) return;
    try { setErr(""); const p = await rscPrepare(f); if (!p.isImg) throw new Error("escolha uma imagem"); setImg(p); }
    catch (e) { setErr(`Imagem inválida: ${e.message}.`); }
  };
  const submit = async () => {
    setErr("");
    let patch;
    if (mode==="link") {
      const u = rscNormUrl(url);
      if (!u) return setErr("Informe um endereço válido (ex.: https://exemplo.com).");
      patch = { kind:"link", url:u, title:title.trim() || rscDomain(u), notes:text.trim(), tags, hasImage:false };
    } else if (mode==="code") {
      if (!text.trim()) return setErr("Cole ou escreva o código.");
      patch = { kind:"code", lang, title:title.trim() || rscDeriveTitle(text), notes:text.replace(/\s+$/,""), tags };
    } else if (mode==="note") {
      if (!text.trim()) return setErr("Escreva o conteúdo da nota.");
      patch = { kind:"note", title:title.trim() || rscDeriveTitle(text), notes:text.trim(), tags };
    } else {
      if (!text.trim() && !img && !item?.hasImage && !item?.hasFile) return setErr("Escreva uma descrição ou anexe uma imagem.");
      patch = { notes:text.trim(), title:title.trim() || (text.trim() ? rscDeriveTitle(text) : (item?.title||"Sem título")), tags };
      if (img) Object.assign(patch, { kind:"image", hasImage:true, imgName:img.name, imgType:img.type, imgSize:img.size });
    }
    setBusy(true);
    const ok = await onSave(patch, item||null, img);
    setBusy(false);
    if (ok) onClose();
  };
  return (
    <Modal title={(item?"Editar — ":"Adicionar — ")+titles[mode]} onClose={onClose}>
      <div style={{display:"flex",flexDirection:"column",gap:14}}>
        {mode==="link" && (<div><label className="rsc-lbl">Endereço (URL)</label>
          <input style={inp} autoFocus value={url} onChange={e=>setUrl(e.target.value)} placeholder="https://..."/></div>)}
        <div><label className="rsc-lbl">Título {mode==="link"||mode==="image"||mode==="file"?"(opcional)":"(opcional — usa a 1ª linha)"}</label>
          <input style={inp} value={title} onChange={e=>setTitle(e.target.value)} placeholder="Título"/></div>
        {mode==="code" && (<div><label className="rsc-lbl">Linguagem</label>
          <select style={inp} value={lang} onChange={e=>setLang(e.target.value)}>{RSC_CODE_LANGS.map(l=><option key={l}>{l}</option>)}</select></div>)}
        <div><label className="rsc-lbl">{mode==="link"?"Descrição (opcional)":mode==="code"?"Código":mode==="note"?"Conteúdo":"Descrição"}</label>
          <textarea style={{...inp,resize:"vertical",fontSize:mode==="code"?13:14,fontFamily:mode==="code"?"'DM Mono',monospace":"inherit",whiteSpace:mode==="code"?"pre":"pre-wrap"}}
            rows={mode==="code"?9:5} autoFocus={mode!=="link"} value={text} onChange={e=>setText(e.target.value)}
            onKeyDown={e=>{ if (mode==="code" && e.key==="Tab") { e.preventDefault(); const t=e.target,s=t.selectionStart; setText(text.slice(0,s)+"  "+text.slice(t.selectionEnd)); requestAnimationFrame(()=>{t.selectionStart=t.selectionEnd=s+2;}); } }}
            placeholder={mode==="code"?"Cole seu trecho de código aqui...":mode==="link"?"Sobre o que é este link?":"Escreva..."}/></div>
        {mode==="image" && (<div>
          <button type="button" onClick={()=>fileRef.current?.click()} style={{...btn("var(--bg-input)"),color:"var(--text-2)",display:"flex",alignItems:"center",gap:6}}>
            <Icon path={I.image} size={14}/> {img ? `Trocar imagem (${img.name})` : (item?.hasImage ? "Substituir imagem" : "Anexar imagem")}
          </button>
          <input ref={fileRef} type="file" accept="image/*" style={{display:"none"}} onChange={pick}/>
          {img && <img src={img.data} alt="" style={{marginTop:10,maxWidth:"100%",maxHeight:180,borderRadius:10,display:"block"}}/>}
        </div>)}
        <RscTagPicker value={tags} onChange={setTags} all={allTags}/>
        {err && <div role="alert" style={{fontSize:12.5,color:"var(--red)",fontWeight:600}}>{err}</div>}
        <button onClick={submit} disabled={busy} style={{...btn(),opacity:busy?0.6:1}}>{busy?"Salvando...":"Salvar"}</button>
      </div>
    </Modal>
  );
}

function RscDetail({ e, onClose, onEdit, onDelete, onCopy }) {
  const { it, type, sens } = e;
  const [img, setImg] = useState(RSC_IMG_CACHE.get(it.id) || null);
  const [loading, setLoading] = useState((type==="image") && !img);
  const [reveal, setReveal] = useState(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (type!=="image" || img) return;
    let c = false;
    KV.get("rascunho_img_"+it.id).then(d => { if (!c) { setImg(d); setLoading(false); } });
    return () => { c = true; };
  }, [it.id]);
  const lp = type==="link" ? rscLinkParts(it) : null;
  const download = async () => {
    setBusy(true);
    try {
      const data = img || await KV.get("rascunho_img_"+it.id);
      if (!data) { alert("Arquivo não encontrado na nuvem."); }
      else { const a=document.createElement("a"); a.href=data; a.download = it.fileName||it.imgName||it.title||"arquivo"; a.click(); }
    } catch { alert("Erro ao baixar o arquivo."); }
    setBusy(false);
  };
  const hidden = sens && !reveal;
  return (
    <Modal title={hidden ? "Conteúdo sensível" : (type==="link" ? lp.title : (it.title||"Sem título"))} onClose={onClose} wide={type==="code"}>
      <div style={{display:"flex",flexDirection:"column",gap:14,marginBottom:20}}>
        {type==="image" && (loading ? <div style={{fontSize:12,color:"var(--text-3)"}}>Carregando imagem...</div> : img && <img src={img} alt="" style={{maxWidth:"100%",borderRadius:10}}/>)}
        {type==="file" && <div style={{fontSize:13,color:"var(--text-1)"}}>📎 {it.fileName} <span style={{color:"var(--text-3)"}}>· {rscSize(it.fileSize||0)}</span></div>}
        {hidden ? (
          <div style={{display:"flex",alignItems:"center",gap:12,background:"var(--bg-input)",borderRadius:10,padding:14}}>
            <Icon path={I.lock} size={20} color="var(--text-2)"/>
            <div style={{flex:1,fontSize:13,color:"var(--text-2)"}}>Este item parece conter uma senha, token ou segredo e está oculto.</div>
            <button onClick={()=>setReveal(true)} style={{...btn(),padding:"8px 14px",fontSize:12.5,display:"flex",alignItems:"center",gap:6}}><Icon path={I.eye} size={14}/> Mostrar</button>
          </div>
        ) : (<>
          {type==="link" && <a href={lp.url} target="_blank" rel="noopener noreferrer" style={{color:"var(--accent)",fontSize:13.5,wordBreak:"break-all"}}>{lp.url}</a>}
          {type==="code" && (<div>{it.lang && <div style={{fontSize:11,color:"var(--text-3)",marginBottom:6,fontWeight:700}}>{it.lang}</div>}
            <pre style={{background:"#0f1b2d",color:"#dbe7f7",borderRadius:10,padding:14,fontSize:12.5,fontFamily:"'DM Mono',monospace",overflow:"auto",maxHeight:380,margin:0,whiteSpace:"pre"}}>{it.notes}</pre></div>)}
          {type==="link" ? (lp.desc && <div style={{fontSize:13,color:"var(--text-1)",lineHeight:1.6,whiteSpace:"pre-wrap"}}>{lp.desc}</div>)
            : type!=="code" && it.notes && <div style={{fontSize:13,color:"var(--text-1)",lineHeight:1.6,whiteSpace:"pre-wrap"}}>{it.notes}</div>}
        </>)}
        <RscTags tags={it.tags}/>
        <div style={{fontSize:10,color:"var(--text-3)"}}>{it.date}</div>
      </div>
      <div style={{display:"flex",gap:10,flexWrap:"wrap"}}>
        {type==="link" && !hidden && <a href={lp.url} target="_blank" rel="noopener noreferrer" style={{...btn(),flex:"1 1 120px",textDecoration:"none",textAlign:"center"}}>Abrir link</a>}
        {(type==="image"||type==="file") && (
          <button onClick={download} disabled={busy} style={{...btn("var(--bg-input)"),color:"var(--text-2)",flex:"1 1 120px",cursor:busy?"wait":"pointer"}}>{busy?"Baixando...":"⬇ Baixar"}</button>)}
        {!hidden && type!=="image" && type!=="file" && <button onClick={onCopy} style={{...btn("var(--bg-input)"),color:"var(--text-2)",flex:"1 1 100px"}}>Copiar</button>}
        <button onClick={onEdit} style={{...btn(),flex:"1 1 100px",display:"flex",alignItems:"center",justifyContent:"center",gap:6}}><Icon path={I.edit} size={13}/> Editar</button>
        <button onClick={onDelete} style={{...btn("var(--red)"),flex:"1 1 100px",display:"flex",alignItems:"center",justifyContent:"center",gap:6}}><Icon path={I.trash} size={13}/> Excluir</button>
      </div>
    </Modal>
  );
}

function RscSelect({ icon, label, value, onChange, options }) {
  const cur = options.find(o=>o.v===value) || options[0];
  return (
    <label className="rsc-select">
      {icon && <Icon path={I[icon]} size={20} color="#16315c"/>}
      <span className="rsc-sel-txt"><small>{label}</small><b>{cur.l}</b></span>
      <Icon path={I.down} size={16} color="#16315c"/>
      <select value={value} onChange={e=>onChange(e.target.value)} aria-label={label}>
        {options.map(o=><option key={o.v} value={o.v}>{o.l}</option>)}
      </select>
    </label>
  );
}

function RascunhosPage() {
  const [items, setItems, synced] = useKV("rascunhos_v1", []);
  const [search, setSearch] = useState("");
  const [typeSel, setTypeSel] = useState("all");
  const [dateSel, setDateSel] = useState("any");
  const [sortSel, setSortSel] = useState("recent");
  const [cat, setCat] = useState("all");            // "all" | "type:<t>" | "tag:<norm>"
  const [extraTags, setExtraTags] = useState([]);   // filtro avançado (funil), combinável (E)
  const [showTags, setShowTags] = useState(false);
  const [view, setView] = useState(() => S.get("rsc_view","grid"));
  const [editor, setEditor] = useState(null);       // {mode,item?,prefill?}
  const [detailId, setDetailId] = useState(null);
  const [tagEditId, setTagEditId] = useState(null);
  const [tagDraft, setTagDraft] = useState([]);
  const [uploads, setUploads] = useState([]);
  const [toast, setToast] = useState(null);
  const [dragOver, setDragOver] = useState(false);
  const fileRef = useRef(null);

  const notify = (msg, kind="ok") => { setToast({msg,kind,k:Date.now()}); };
  useEffect(() => { if (!toast) return; const t = setTimeout(()=>setToast(null), 3000); return () => clearTimeout(t); }, [toast]);
  useEffect(() => { S.set("rsc_view", view); }, [view]);

  const enriched = useMemo(() => items.map(it => ({ it, type:rscType(it), t:rscTime(it), sens:rscSensitive(it), ntags:(it.tags||[]).map(rscNorm) })), [items]);
  const allTags = useMemo(() => {
    const seen = new Map();
    items.forEach(i => (i.tags||[]).forEach(t => { const k = rscNorm(t); if (!seen.has(k)) seen.set(k, t); }));
    return [...seen.values()].sort((a,b)=>a.localeCompare(b,"pt-BR"));
  }, [items]);
  const canonKeys = RSC_CANON_TAGS.map(c=>c.key);
  const extraCats = useMemo(() => allTags.filter(t=>!canonKeys.includes(rscNorm(t))).map(t=>({key:rscNorm(t),label:t.charAt(0).toUpperCase()+t.slice(1),icon:"hash"})), [allTags]);

  const startToday = new Date(); startToday.setHours(0,0,0,0);
  const DAY = 86400000;
  const inDate = (t, d) => d==="any" ? true : d==="today" ? t>=startToday.getTime() : d==="7d" ? t>=Date.now()-7*DAY : d==="30d" ? t>=Date.now()-30*DAY : d==="year" ? t>=new Date(new Date().getFullYear(),0,1).getTime() : true;
  const count = {
    type: (ty) => enriched.filter(e=>e.type===ty).length,
    tag: (k) => enriched.filter(e=>e.ntags.includes(k)).length,
    date: (d) => enriched.filter(e=>inDate(e.t,d)).length,
  };

  const nq = rscPlain(search);
  const filtered = useMemo(() => {
    let list = enriched.filter(e => {
      if (typeSel!=="all" && e.type!==typeSel) return false;
      if (cat.startsWith("type:") && e.type!==cat.slice(5)) return false;
      if (cat.startsWith("tag:") && !e.ntags.includes(cat.slice(4))) return false;
      if (extraTags.length && !extraTags.every(k=>e.ntags.includes(k))) return false;
      if (!inDate(e.t, dateSel)) return false;
      if (nq) {
        const i = e.it;
        const hay = rscPlain([i.title,i.notes,i.url,i.fileName,i.imgName,i.lang,(i.tags||[]).join(" ")].join(" "));
        if (!hay.includes(nq)) return false;
      }
      return true;
    });
    const label = e => rscPlain(e.it.title || e.it.notes || "");
    list = [...list].sort((a,b) => sortSel==="old" ? a.t-b.t : sortSel==="az" ? label(a).localeCompare(label(b),"pt-BR") : sortSel==="za" ? label(b).localeCompare(label(a),"pt-BR") : b.t-a.t);
    return list;
  }, [enriched, typeSel, cat, extraTags, dateSel, sortSel, nq]);

  const active = !!(search || typeSel!=="all" || dateSel!=="any" || cat!=="all" || extraTags.length || sortSel!=="recent");
  const clearAll = () => { setSearch(""); setTypeSel("all"); setDateSel("any"); setCat("all"); setExtraTags([]); setSortSel("recent"); };
  const quick = (patch) => { clearAll(); if (patch.cat) setCat(patch.cat); if (patch.date) setDateSel(patch.date); };

  // ── persistência ──
  const saveItem = async (patch, editing, img) => {
    const id = editing ? editing.id : rscNewId();
    if (img?.data) {
      const ok = await KV.set("rascunho_img_"+id, img.data);
      if (!ok) { notify("Não foi possível salvar a imagem. Tente novamente.","err"); return false; }
      RSC_IMG_CACHE.delete(id);
    }
    if (editing) setItems(prev => prev.map(i => i.id===id ? {...i,...patch} : i));
    else setItems(prev => [{ id, date:now(), ...patch }, ...prev]);
    notify(editing ? "Alterações salvas" : "Item adicionado");
    return true;
  };
  const delItem = (it) => {
    if (!confirm("Excluir este item? Essa ação não pode ser desfeita.")) return;
    setItems(prev => prev.filter(i=>i.id!==it.id));
    KV.del("rascunho_img_"+it.id); RSC_IMG_CACHE.delete(it.id);
    setDetailId(null); notify("Item excluído");
  };
  const copyItem = async (e) => {
    const it = e.it, lp = e.type==="link" ? rscLinkParts(it) : null;
    const text = e.type==="link" ? lp.url : (it.notes || it.title || "");
    notify((await rscCopy(text)) ? "Copiado" : "Não foi possível copiar", "ok");
  };
  const editorFor = (e) => setEditor({ mode: e.type==="text" ? "note" : e.type, item:e.it });

  const processFiles = async (fileList) => {
    for (const f of [...fileList]) {
      const uid = rscNewId()+Math.random();
      const patch = (p) => setUploads(u=>u.map(x=>x.uid===uid?{...x,...p}:x));
      const drop = (ms) => setTimeout(()=>setUploads(u=>u.filter(x=>x.uid!==uid)), ms);
      setUploads(u=>[...u,{uid,name:f.name,pct:0,status:"reading"}]);
      try {
        const p = await rscPrepare(f, pc=>patch({pct:Math.round(pc*60)}));
        patch({status:"sending",pct:75});
        const id = rscNewId();
        if (!(await KV.set("rascunho_img_"+id, p.data))) throw new Error("falha ao enviar");
        const base = { id, date:now(), title:f.name.replace(/\.[^.]+$/,""), notes:"", tags:[] };
        setItems(prev => [p.isImg ? {...base,kind:"image",hasImage:true,imgName:f.name,imgType:p.type,imgSize:p.size}
                                  : {...base,kind:"file",hasFile:true,fileName:f.name,fileType:p.type,fileSize:p.size}, ...prev]);
        patch({status:"done",pct:100}); drop(2500);
      } catch (err) { patch({status:"error",msg:err.message}); drop(6000); }
    }
  };
  const fromText = (raw) => {
    const u = RSC_URL_RE.test(raw) && !/\s/.test(raw) ? rscNormUrl(raw) : null;
    setEditor(u ? {mode:"link",prefill:{url:u}} : {mode:"note",prefill:{text:raw}});
  };
  const onDrop = (ev) => {
    ev.preventDefault(); setDragOver(false);
    if (ev.dataTransfer.files?.length) return processFiles(ev.dataTransfer.files);
    const raw = (ev.dataTransfer.getData("text/uri-list") || ev.dataTransfer.getData("text/plain") || "").trim();
    if (raw) fromText(raw);
  };
  useEffect(() => {
    const onPaste = (ev) => {
      const t = ev.target;
      if (t && (/^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) || t.isContentEditable)) return;
      if (editor || detailId || tagEditId) return;
      if (ev.clipboardData?.files?.length) { ev.preventDefault(); processFiles(ev.clipboardData.files); return; }
      const txt = (ev.clipboardData?.getData("text/plain")||"").trim();
      if (txt) { ev.preventDefault(); fromText(txt); }
    };
    document.addEventListener("paste", onPaste);
    return () => document.removeEventListener("paste", onPaste);
  });

  const chips = [
    { id:"all", label:"Todos", n:items.length },
    ...["image","link","text","code"].map(ty=>({ id:"type:"+ty, label:RSC_TYPE_LABEL[ty], icon:{image:"image",link:"link",text:"doc",code:"code"}[ty], n:count.type(ty) })),
    ...RSC_CANON_TAGS.map(c=>({ id:"tag:"+c.key, label:c.label, icon:c.icon, n:count.tag(c.key) })),
    ...extraCats.map(c=>({ id:"tag:"+c.key, label:c.label, icon:c.icon, n:count.tag(c.key) })),
  ];
  const quickItems = [
    { k:"today", label:"Hoje",          icon:"clock",    n:count.date("today"), tone:"#e8f0ff", fg:"#2563eb", on:dateSel==="today" && cat==="all", run:()=>quick({date:"today"}) },
    { k:"7d",    label:"Últimos 7 dias",icon:"calendar", n:count.date("7d"),    tone:"#efe9ff", fg:"#4f46e5", on:dateSel==="7d" && cat==="all",    run:()=>quick({date:"7d"}) },
    { k:"img",   label:"Imagens",       icon:"image",    n:count.type("image"), tone:"#e3f6ec", fg:"#1f9d63", on:cat==="type:image",               run:()=>quick({cat:"type:image"}) },
    { k:"link",  label:"Links",         icon:"link",     n:count.type("link"),  tone:"#e8f0ff", fg:"#2563eb", on:cat==="type:link",                run:()=>quick({cat:"type:link"}) },
    { k:"token", label:"Token",         icon:"hash",     n:count.tag("token"),  tone:"#f0e8ff", fg:"#7c3aed", on:cat==="tag:token",                run:()=>quick({cat:"tag:token"}) },
    { k:"casa",  label:"Casa",          icon:"home",     n:count.tag("casa"),   tone:"#e8f0ff", fg:"#2563eb", on:cat==="tag:casa",                 run:()=>quick({cat:"tag:casa"}) },
  ];
  const openUpload = () => fileRef.current?.click();
  const addOpts = [
    { icon:"image", title:"Upload de arquivo", desc:"Imagens, PDFs, docs...", run:openUpload },
    { icon:"link",  title:"Link da web",       desc:"Salvar um link externo", run:()=>setEditor({mode:"link"}) },
    { icon:"doc",   title:"Nota de texto",     desc:"Ideias, notas rápidas...", run:()=>setEditor({mode:"note"}) },
    { icon:"code",  title:"Código / Snippet",  desc:"Salvar um trecho de código", run:()=>setEditor({mode:"code"}) },
  ];
  const detail = items.find(i=>i.id===detailId);
  const detailE = detail ? enriched.find(e=>e.it.id===detail.id) : null;
  const tagEditItem = items.find(i=>i.id===tagEditId);

  return (
    <div className="rsc-page">
      <header className="rsc-head">
        <div className="rsc-head-ico"><Icon path={I.image} size={34} color="#fff"/></div>
        <div className="rsc-head-txt">
          <h1>Rascunho &amp; Imagens</h1>
          <p>Sua central de ideias, rascunhos e referências. Organize, encontre e use seus materiais com mais agilidade.</p>
        </div>
        <div className="rsc-head-right">
          <span style={{fontSize:11,color:synced?"var(--green)":"var(--text-3)"}}>{synced?"☁ sync":"sincronizando..."}</span>
          <div className="rsc-seg" role="group" aria-label="Modo de exibição">
            <button className={view==="grid"?"on":""} onClick={()=>setView("grid")} aria-label="Grade" title="Grade"><Icon path={I.grid} size={16}/></button>
            <button className={view==="list"?"on":""} onClick={()=>setView("list")} aria-label="Lista" title="Lista"><Icon path={I.rows} size={16}/></button>
          </div>
        </div>
      </header>

      <div className="rsc-filters">
        <label className="rsc-search">
          <Icon path={I.search} size={18} color="#6b86a8"/>
          <input value={search} onChange={e=>setSearch(e.target.value)} placeholder="Buscar por palavra-chave, link, nota ou tag..." aria-label="Buscar"/>
        </label>
        <button className={`rsc-funnel ${showTags||extraTags.length?"on":""}`} onClick={()=>setShowTags(s=>!s)} aria-label="Filtrar por tags" title="Filtrar por tags">
          <Icon path={I.funnel} size={20}/>{extraTags.length>0 && <span className="rsc-funnel-n">{extraTags.length}</span>}
        </button>
        <RscSelect label="Tipo" value={typeSel} onChange={setTypeSel} options={[{v:"all",l:"Todos"},{v:"image",l:"Imagens"},{v:"link",l:"Links"},{v:"text",l:"Textos"},{v:"code",l:"Códigos"},{v:"file",l:"Arquivos"}]}/>
        <RscSelect icon="calendar" label="Data" value={dateSel} onChange={setDateSel} options={[{v:"any",l:"Qualquer data"},{v:"today",l:"Hoje"},{v:"7d",l:"Últimos 7 dias"},{v:"30d",l:"Últimos 30 dias"},{v:"year",l:"Este ano"}]}/>
        <RscSelect icon="sort" label="Ordenar por" value={sortSel} onChange={setSortSel} options={[{v:"recent",l:"Mais recentes"},{v:"old",l:"Mais antigos"},{v:"az",l:"A → Z"},{v:"za",l:"Z → A"}]}/>
        <button className="rsc-clear" onClick={clearAll} disabled={!active}>Limpar</button>
      </div>
      {showTags && (
        <div className="rsc-tagbar">
          {allTags.length===0 && <span style={{fontSize:12.5,color:"var(--text-3)"}}>Nenhuma tag criada ainda.</span>}
          {allTags.map(t=>{ const k=rscNorm(t), on=extraTags.includes(k); return (
            <button key={k} className={on?"on":""} onClick={()=>setExtraTags(p=>on?p.filter(x=>x!==k):[...p,k])}>#{t}</button>
          ); })}
        </div>
      )}

      <div className="rsc-panels">
        <section className={`rsc-add ${dragOver?"over":""}`}
          onDragOver={e=>{e.preventDefault(); setDragOver(true);}} onDragLeave={e=>{ if(!e.currentTarget.contains(e.relatedTarget)) setDragOver(false); }} onDrop={onDrop}>
          <div className="rsc-add-head">
            <div className="rsc-plus"><Icon path={I.plus} size={30} color="#fff"/></div>
            <div><h2>Adicionar novo item</h2><p>Solte arquivos aqui, cole um link ou escreva uma nota</p></div>
          </div>
          <div className="rsc-add-opts">
            {addOpts.map(o=>(
              <button key={o.title} onClick={o.run}>
                <Icon path={I[o.icon]} size={26} color="#16315c"/>
                <b>{o.title}</b><span>{o.desc}</span>
              </button>
            ))}
          </div>
          <input ref={fileRef} type="file" multiple accept="image/*,.pdf,.txt,.md,.csv,.json,.doc,.docx,.xls,.xlsx,.ppt,.pptx" style={{display:"none"}}
            onChange={e=>{ if (e.target.files?.length) processFiles(e.target.files); e.target.value=""; }}/>
        </section>

        <section className="rsc-quick">
          <div className="rsc-quick-head">
            <div className="rsc-bolt"><Icon path={I.bolt} size={22} color="#f5a623"/></div>
            <div><h2>Acesso rápido</h2><p>Filtros salvos para o seu dia a dia</p></div>
          </div>
          <div className="rsc-quick-grid">
            {quickItems.map(q=>(
              <button key={q.k} className={q.on?"on":""} onClick={()=>q.on?clearAll():q.run()}>
                <span className="rsc-q-ico" style={{background:q.tone}}><Icon path={I[q.icon]} size={20} color={q.fg}/></span>
                <span className="rsc-q-txt"><b>{q.label}</b><small>{q.n} {q.n===1?"item":"itens"}</small></span>
              </button>
            ))}
          </div>
        </section>
      </div>

      <nav className="rsc-chips" aria-label="Categorias">
        {chips.map(c=>(
          <button key={c.id} className={cat===c.id?"on":""} onClick={()=>setCat(c.id)}>
            {c.icon && <Icon path={I[c.icon]} size={16}/>}
            {c.label} <span>({c.n})</span>
          </button>
        ))}
      </nav>

      {!synced && items.length===0 ? (
        <div className={`rsc-grid ${view}`}>{[0,1,2,3,4].map(i=><div key={i} className="rsc-skel"/>)}</div>
      ) : filtered.length===0 ? (
        <div className="rsc-empty">
          {items.length===0 ? "Nada por aqui ainda — adicione um arquivo, link, nota ou trecho de código acima."
            : <>Nenhum item encontrado com esses filtros. <button onClick={clearAll}>Limpar filtros</button></>}
        </div>
      ) : (
        <div className={`rsc-grid ${view}`}>
          {filtered.map(e=>(
            <RscCard key={e.it.id} e={e} view={view} onOpen={()=>setDetailId(e.it.id)}
              actions={[
                { label:"Abrir", run:()=>setDetailId(e.it.id) },
                e.type==="link" ? { label:"Abrir link", run:()=>window.open(rscLinkParts(e.it).url,"_blank","noopener,noreferrer") } : null,
                { label:"Editar", run:()=>editorFor(e) },
                { label:"Copiar", run:()=>copyItem(e) },
                { label:"Alterar tags", run:()=>{ setTagDraft(e.it.tags||[]); setTagEditId(e.it.id); } },
                { label:"Excluir", danger:true, run:()=>delItem(e.it) },
              ]}/>
          ))}
        </div>
      )}

      {editor && <RscEditor mode={editor.mode} item={editor.item} prefill={editor.prefill} allTags={allTags} onSave={saveItem} onClose={()=>setEditor(null)}/>}
      {detailE && <RscDetail e={detailE} onClose={()=>setDetailId(null)} onCopy={()=>copyItem(detailE)}
        onEdit={()=>{ setDetailId(null); editorFor(detailE); }} onDelete={()=>delItem(detailE.it)}/>}
      {tagEditItem && (
        <Modal title="Alterar tags" onClose={()=>setTagEditId(null)}>
          <div style={{display:"flex",flexDirection:"column",gap:14}}>
            <RscTagPicker value={tagDraft} onChange={setTagDraft} all={allTags}/>
            <button style={btn()} onClick={()=>{ setItems(prev=>prev.map(i=>i.id===tagEditId?{...i,tags:tagDraft}:i)); setTagEditId(null); notify("Tags atualizadas"); }}>Salvar</button>
          </div>
        </Modal>
      )}

      {uploads.length>0 && (
        <div className="rsc-uploads" role="status">
          {uploads.map(u=>(
            <div key={u.uid} className={u.status}>
              <div className="rsc-up-name">{u.name}</div>
              <div className="rsc-up-bar"><i style={{width:u.pct+"%"}}/></div>
              <small>{u.status==="reading"?"Lendo...":u.status==="sending"?"Enviando...":u.status==="done"?"Concluído":`Erro: ${u.msg}`}</small>
            </div>
          ))}
        </div>
      )}
      {toast && <div className={`rsc-toast ${toast.kind}`} role="status">{toast.msg}</div>}
    </div>
  );
}

function DocsPage() {
  const [pageTab, setPageTab] = useState("documentos");
  const [docs, setDocs, synced] = useKV("docs_v1",[]);
  const [modal, setModal] = useState(false);
  const [form, setForm]   = useState({name:"",cat:"Pessoal",tags:"",notes:""});
  const [filter, setFilter] = useState("Todos");
  const [fileData, setFileData] = useState(null); // {name,size,type,data:base64}
  const [fileName, setFileName] = useState("");
  const fileRef = useRef(null);
  const [editingId, setEditingId] = useState(null);
  const [downloading, setDownloading] = useState(null); // id being downloaded
  const cats = ["Pessoal","Financeiro","Saúde","Legal","Trabalho","Outros"];
  const icons = {pdf:"📕",doc:"📘",docx:"📘",xls:"📗",xlsx:"📗",png:"🖼️",jpg:"🖼️",jpeg:"🖼️",default:"📄"};
  const getIcon = n=>{ const e=n.split(".").pop().toLowerCase(); return icons[e]||icons.default; };

  const handleFile = e=>{
    const file=e.target.files[0]; if(!file) return;
    setFileName(file.name);
    if(!form.name) setForm(f=>({...f,name:file.name.replace(/\.[^.]+$/,"")}));
    const reader=new FileReader();
    reader.onload=ev=>setFileData({name:file.name,size:file.size,type:file.type,data:ev.target.result});
    reader.readAsDataURL(file);
  };

  const add = async ()=>{
    if(!form.name.trim()) return;
    const tags = form.tags.split(",").map(t=>t.trim()).filter(Boolean);
    if(editingId) {
      // Se trocou o arquivo, salva novo na nuvem
      if(fileData && fileData.data) {
        await KV.set("doc_file_"+editingId, fileData.data);
      }
      const n=docs.map(d=>d.id===editingId?{...d,...form,tags,
        hasFile:!!(fileData||d.hasFile),
        fileName:fileData?.name||d.fileName,
        fileSize:fileData?.size||d.fileSize,
        fileType:fileData?.type||d.fileType,
      }:d);
      setDocs(n);
    } else {
      const id=Date.now();
      // Salva arquivo em chave separada para não sobrecarregar a lista
      if(fileData?.data) {
        await KV.set("doc_file_"+id, fileData.data);
      }
      const doc={id,date:now(),...form,tags,
        hasFile:!!fileData?.data,
        fileName:fileData?.name||"",
        fileSize:fileData?.size||0,
        fileType:fileData?.type||"",
      };
      setDocs([doc,...docs]);
    }
    setModal(false); setEditingId(null);
    setForm({name:"",cat:"Pessoal",tags:"",notes:""});
    setFileData(null); setFileName("");
  };

  const del = id=>{
    setDocs(p=>p.filter(d=>d.id!==id));
    KV.del("doc_file_"+id); // apaga arquivo da nuvem também
  };

  const edit = id=>{
    const d=docs.find(d=>d.id===id);
    if(!d) return;
    setForm({name:d.name,cat:d.cat,tags:Array.isArray(d.tags)?d.tags.join(", "):"",notes:d.notes||""});
    // Arquivo será re-carregado na hora do download, não precisa pré-carregar aqui
    setFileData(null); setFileName(d.fileName||"");
    setEditingId(id); setModal(true);
  };

  // Download: busca o base64 da chave separada na nuvem
  const download = async (doc)=>{
    if(!doc.hasFile) return;
    setDownloading(doc.id);
    try {
      // Tenta primeiro no cache local (se acabou de subir nesta sessão)
      let data = null;
      // Busca da nuvem
      data = await KV.get("doc_file_"+doc.id);
      if(!data) { alert("Arquivo não encontrado na nuvem."); setDownloading(null); return; }
      const a=document.createElement("a");
      a.href=data;
      a.download=doc.fileName||doc.name;
      a.click();
    } catch(e) {
      alert("Erro ao baixar arquivo.");
    }
    setDownloading(null);
  };

  const filtered = filter==="Todos"?docs:docs.filter(d=>d.cat===filter);

  return (
    <div>
      <div style={{display:"flex",gap:8,marginBottom:20,flexWrap:"wrap"}}>
        {[["documentos","📁 Documentos"],["dados","🔒 Dados"]].map(([id,label])=>(
          <button key={id} onClick={()=>setPageTab(id)}
            style={{background:pageTab===id?"var(--accent)":"var(--bg-card)",
              border:`1px solid ${pageTab===id?"var(--accent)":"var(--border)"}`,
              borderRadius:24,padding:"10px 24px",color:pageTab===id?"#fff":"var(--text-2)",
              fontSize:14,fontWeight:700,cursor:"pointer"}}>
            {label}
          </button>
        ))}
      </div>

      {pageTab==="dados" ? <DadosTab/> : (
      <div>
      <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:20,flexWrap:"wrap",gap:10}}>
        <div style={{display:"flex",gap:6,flexWrap:"wrap"}}>
          {["Todos",...cats].map(c=>(
            <button key={c} onClick={()=>setFilter(c)} style={{background:filter===c?"var(--accent)":"var(--bg-card)",border:"none",borderRadius:20,padding:"6px 14px",color:filter===c?"#fff":"var(--text-2)",fontSize:12,cursor:"pointer",fontWeight:600}}>{c}</button>
          ))}
        </div>
        <div style={{display:"flex",gap:8,alignItems:"center"}}>
          <span style={{fontSize:10,color:synced?"var(--green)":"var(--text-3)"}}>{synced?"☁ sync":"syncing..."}</span>
          <button onClick={()=>setModal(true)} style={{...btn(),display:"flex",alignItems:"center",gap:6}}><Icon path={I.plus} size={14}/> Adicionar</button>
        </div>
      </div>
      <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fill,minmax(200px,1fr))",gap:12}}>
        {filtered.map(d=>(
          <div key={d.id} style={{background:"var(--bg-card)",border:"1px solid var(--border)",borderRadius:14,padding:16,position:"relative"}}>
            <div style={{fontSize:28,marginBottom:10}}>{getIcon(d.fileName||d.name)}</div>
            <div style={{fontWeight:700,marginBottom:4,fontSize:14}}>{d.name}</div>
            <div style={{fontSize:11,color:"var(--accent)",marginBottom:6}}>{d.cat}</div>
            {d.notes&&<div style={{fontSize:11,color:"var(--text-3)",marginBottom:6,lineHeight:1.4}}>{d.notes}</div>}
            <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginTop:8}}>
              <span style={{fontSize:10,color:"var(--text-3)"}}>{d.date}</span>
              {d.hasFile&&<button onClick={()=>download(d)} disabled={downloading===d.id} style={{background:"var(--accent-dim)",border:"1px solid var(--accent-bdr)",borderRadius:6,padding:"3px 8px",color:"var(--accent)",fontSize:10,cursor:downloading===d.id?"wait":"pointer",fontWeight:600}}>{downloading===d.id?"⏳...":"⬇ Baixar"}</button>}
            </div>
            <div style={{position:"absolute",top:10,right:10,display:"flex",gap:4}}>
              <button onClick={()=>edit(d.id)} style={{background:"var(--accent-dim)",border:"1px solid var(--accent-bdr)",borderRadius:6,padding:"3px 8px",color:"var(--accent)",fontSize:10,cursor:"pointer"}}>✏️</button>
              <button onClick={()=>del(d.id)} style={{background:"none",border:"none",color:"var(--text-3)",cursor:"pointer"}}><Icon path={I.trash} size={13}/></button>
            </div>
          </div>
        ))}
      </div>
      {filtered.length===0&&<Empty text="Nenhum documento nesta categoria."/>}
      {modal&&(
        <Modal title="Adicionar Documento" onClose={()=>{setModal(false);setFileData(null);setFileName("");}}>
          <div style={{display:"flex",flexDirection:"column",gap:14}}>
            <div onClick={()=>fileRef.current?.click()} style={{border:"2px dashed var(--border)",borderRadius:12,padding:"20px",textAlign:"center",cursor:"pointer",background:fileData?"var(--accent-dim)":"transparent"}}>
              <div style={{fontSize:24,marginBottom:8}}>{fileData?"✅":"📎"}</div>
              <div style={{fontSize:13,color:fileData?"var(--accent)":"var(--text-3)"}}>{fileName||"Clique para anexar um arquivo"}</div>
              {fileData&&<div style={{fontSize:10,color:"var(--text-3)",marginTop:4}}>{(fileData.size/1024).toFixed(0)} KB</div>}
              <input ref={fileRef} type="file" style={{display:"none"}} onChange={handleFile}/>
            </div>
            <input style={inp} placeholder="Nome do documento" value={form.name} onChange={e=>setForm({...form,name:e.target.value})}/>
            <select style={inp} value={form.cat} onChange={e=>setForm({...form,cat:e.target.value})}>{cats.map(c=><option key={c}>{c}</option>)}</select>
            <input style={inp} placeholder="Tags (separadas por vírgula)" value={form.tags} onChange={e=>setForm({...form,tags:e.target.value})}/>
            <textarea style={{...inp,resize:"vertical"}} rows={2} placeholder="Observações" value={form.notes} onChange={e=>setForm({...form,notes:e.target.value})}/>
            <button onClick={add} style={btn()}>Salvar</button>
          </div>
        </Modal>
      )}
      </div>
      )}
    </div>
  );
}

// ─── BILLS PAGE ───────────────────────────────────────────────────────────────
function BillsPage() {
  const [bills, setBills, synced] = useKV("bills_v1",[]);
  const [modal, setModal] = useState(false);
  const [form, setForm]   = useState({name:"",value:"",dueDay:"",cat:"Fixo",recurrent:true});
  const cats = ["Fixo","Variável","Cartão","Imposto","Assinatura"];

  const add = ()=>{
    if(!form.name.trim()||!form.dueDay) return;
    const b={id:Date.now(),...form,value:parseFloat(form.value)||0,paid:false};
    const n=[...bills,b]; setBills(n); DB.insert("bills",{...b,due_day:b.dueDay});
    setModal(false); setForm({name:"",value:"",dueDay:"",cat:"Fixo",recurrent:true});
  };
  const toggle = id=>{
    const b=bills.find(b=>b.id===id);
    const n=bills.map(b=>b.id===id?{...b,paid:!b.paid}:b); setBills(n); DB.update("bills",{id,paid:!b.paid});
  };
  const del = id=>{ setBills(p=>p.filter(b=>b.id!==id)); };
  const day = new Date().getDate();
  const upcoming = bills.filter(b=>!b.paid&&+b.dueDay>=day&&+b.dueDay<=day+5);
  const total    = bills.filter(b=>!b.paid).reduce((s,b)=>s+b.value,0);

  return (
    <div>
      {upcoming.length>0&&(
        <div style={{background:"rgba(240,192,64,0.07)",border:"1px solid rgba(240,192,64,0.25)",borderRadius:14,padding:16,marginBottom:20}}>
          <div style={{display:"flex",gap:8,alignItems:"center",marginBottom:10,color:"var(--yellow)",fontWeight:700,fontSize:13}}>
            <Icon path={I.bell} size={16} color="var(--yellow)"/> Vencem em breve ({upcoming.length})
          </div>
          {upcoming.map(b=><div key={b.id} style={{display:"flex",justifyContent:"space-between",fontSize:13,padding:"4px 0"}}><span>{b.name}</span><span style={{color:"var(--yellow)"}}>Dia {b.dueDay} · {fmtMoney(b.value)}</span></div>)}
        </div>
      )}
      <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:20}}>
        <div style={{color:"var(--text-3)",fontSize:13}}>Total pendente: <span style={{color:"var(--red)",fontWeight:700}}>{fmtMoney(total)}</span></div>
        <button onClick={()=>setModal(true)} style={{...btn(),display:"flex",alignItems:"center",gap:6}}><Icon path={I.plus} size={14}/> Nova Conta</button>
      </div>
      <div style={{display:"flex",flexDirection:"column",gap:10}}>
        {bills.map(b=>(
          <div key={b.id} style={{background:"var(--bg-card)",border:`1px solid ${b.paid?"var(--border-2)":"var(--border)"}`,borderRadius:12,padding:"14px 18px",display:"flex",alignItems:"center",gap:14,opacity:b.paid?0.5:1}}>
            <button onClick={()=>toggle(b.id)} style={{width:22,height:22,borderRadius:6,border:`2px solid ${b.paid?"var(--green)":"var(--border)"}`,background:b.paid?"var(--green)":"transparent",cursor:"pointer",display:"flex",alignItems:"center",justifyContent:"center",flexShrink:0}}>
              {b.paid&&<Icon path={I.check} size={12} color="#fff"/>}
            </button>
            <div style={{flex:1}}>
              <div style={{fontWeight:600,fontSize:14,textDecoration:b.paid?"line-through":"none"}}>{b.name}</div>
              <div style={{fontSize:11,color:"var(--text-3)"}}>{b.cat} · Vence dia {b.dueDay}{b.recurrent?" · Recorrente":""}</div>
            </div>
            <div style={{fontWeight:700,color:b.paid?"var(--green)":"var(--text-1)",fontSize:15,fontFamily:"'DM Mono',monospace"}}>{fmtMoney(b.value)}</div>
            <button onClick={()=>del(b.id)} style={{background:"none",border:"none",color:"var(--text-3)",cursor:"pointer"}}><Icon path={I.trash} size={14}/></button>
          </div>
        ))}
      </div>
      {bills.length===0&&<Empty text="Nenhuma conta cadastrada."/>}
      {modal&&(
        <Modal title="Nova Conta" onClose={()=>setModal(false)}>
          <div style={{display:"flex",flexDirection:"column",gap:14}}>
            <input style={inp} placeholder="Nome da conta" value={form.name} onChange={e=>setForm({...form,name:e.target.value})}/>
            <input style={inp} type="number" placeholder="Valor (R$)" value={form.value} onChange={e=>setForm({...form,value:e.target.value})}/>
            <input style={inp} type="number" min="1" max="31" placeholder="Dia do vencimento" value={form.dueDay} onChange={e=>setForm({...form,dueDay:e.target.value})}/>
            <select style={inp} value={form.cat} onChange={e=>setForm({...form,cat:e.target.value})}>{cats.map(c=><option key={c}>{c}</option>)}</select>
            <label style={{display:"flex",gap:10,alignItems:"center",color:"var(--text-2)",fontSize:14,cursor:"pointer"}}>
              <input type="checkbox" checked={form.recurrent} onChange={e=>setForm({...form,recurrent:e.target.checked})}/>
              Conta recorrente (mensal)
            </label>
            <button onClick={add} style={btn()}>Salvar</button>
          </div>
        </Modal>
      )}
    </div>
  );
}

// ─── EVENTS PAGE ──────────────────────────────────────────────────────────────
const toDateStr = (d) => `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`;

function buildMonthGrid(year, month) {
  const first = new Date(year, month, 1);
  const startWeekday = first.getDay();
  const daysInMonth = new Date(year, month+1, 0).getDate();
  const daysInPrevMonth = new Date(year, month, 0).getDate();
  const cells = [];
  for (let i=startWeekday-1;i>=0;i--) cells.push({ date:new Date(year,month-1,daysInPrevMonth-i), inMonth:false });
  for (let d=1;d<=daysInMonth;d++) cells.push({ date:new Date(year,month,d), inMonth:true });
  while (cells.length%7!==0) {
    const last = cells[cells.length-1].date;
    cells.push({ date:new Date(last.getFullYear(),last.getMonth(),last.getDate()+1), inMonth:false });
  }
  return cells;
}

// ── Visões "planner": livro aberto (semana), mês amplo e alternador de visões ─────────────
const WD_SHORT = ["Seg","Ter","Qua","Qui","Sex","Sáb","Dom"];
const WD_LONG = ["segunda","terça","quarta","quinta","sexta","sábado","domingo"];
const dstrAdd = (ds,n) => { const d=new Date(ds+"T12:00:00"); d.setDate(d.getDate()+n); return toDateStr(d); };
const mondayOf = ds => { const d=new Date(ds+"T12:00:00"); d.setDate(d.getDate()-((d.getDay()+6)%7)); return toDateStr(d); };
const isoWeekNum = ds => { const d=new Date(ds+"T12:00:00"); d.setDate(d.getDate()+3-((d.getDay()+6)%7)); const w1=new Date(d.getFullYear(),0,4); return 1+Math.round(((d-w1)/86400000-3+((w1.getDay()+6)%7))/7); };
const monthShort = d => d.toLocaleDateString("pt-BR",{month:"short"}).replace(".","");
const weekRangeLabel = ws => { const a=new Date(ws+"T12:00:00"), b=new Date(dstrAdd(ws,6)+"T12:00:00");
  return a.getMonth()===b.getMonth() ? `${a.getDate()}–${b.getDate()} ${monthShort(b)}` : `${a.getDate()} ${monthShort(a)} – ${b.getDate()} ${monthShort(b)}`; };
function monthGridMon(year, month) { // semana começando na segunda, como no planner
  const lead=(new Date(year,month,1).getDay()+6)%7, days=new Date(year,month+1,0).getDate(), total=Math.ceil((lead+days)/7)*7, cells=[];
  for (let i=0;i<total;i++) { const d=new Date(year,month,1-lead+i); cells.push({ date:d, inMonth:d.getMonth()===month }); }
  return cells;
}
const readLayout = (key, def, allowed) => { try { const v=localStorage.getItem(key); return allowed.includes(v)?v:def; } catch { return def; } };
const saveLayout = (key, v) => { try { localStorage.setItem(key, v); } catch {} };

function LayoutSwitch({ value, onChange, options }) {
  return (
    <div className="lsw" role="tablist">
      {options.map(([k,l])=><button key={k} role="tab" aria-selected={value===k} className={value===k?"on":""} onClick={()=>onChange(k)}>{l}</button>)}
    </div>
  );
}

// Livro aberto de uma semana: página esquerda = seg/ter/qua; página direita = qui/sex + sáb|dom lado a lado.
function WeekBook({ weekStart, onWeek, renderDay, extra }) {
  const todayStr = toDateStr(new Date());
  const days = Array.from({length:7},(_,i)=>dstrAdd(weekStart,i));
  const year = new Date(dstrAdd(weekStart,3)+"T12:00:00").getFullYear();
  const day = (ds,i) => (
    <div key={ds} className={`wbook-day${ds===todayStr?" today":""}${i>=5?" wk":""}`}>
      <div className="wbook-dh"><span className="wbook-dn">{ds.slice(8)}</span><span className="wbook-dw">{WD_LONG[i]}{ds===todayStr?" · hoje":""}</span></div>
      {renderDay(ds,i)}
    </div>
  );
  return (
    <div>
      <div className="wbook-bar">
        <button className="wbook-nav" aria-label="Semana anterior" onClick={()=>onWeek(dstrAdd(weekStart,-7))}><Icon path={I.back} size={14}/></button>
        <div className="wbook-title"><b>Semana {String(isoWeekNum(weekStart)).padStart(2,"0")}</b><span>{weekRangeLabel(weekStart)} · {year}</span></div>
        <button className="wbook-nav" aria-label="Próxima semana" onClick={()=>onWeek(dstrAdd(weekStart,7))}><Icon path={I.next} size={14}/></button>
        <button className="wbook-today" onClick={()=>onWeek(mondayOf(todayStr))}>Esta semana</button>
        <input type="date" aria-label="Ir para a semana de" value={weekStart} onChange={e=>{ if (e.target.value) onWeek(mondayOf(e.target.value)); }}/>
        {extra}
      </div>
      <div className="wbook">
        <div className="wbook-page">{days.slice(0,3).map((d,i)=>day(d,i))}</div>
        <div className="wbook-page">
          {days.slice(3,5).map((d,i)=>day(d,i+3))}
          <div className="wbook-pair">{days.slice(5).map((d,i)=>day(d,i+5))}</div>
        </div>
      </div>
    </div>
  );
}

// Mês amplo: células grandes com os compromissos dentro (no celular vira pontinhos + lista do dia selecionado).
function AgendaMonthBig({ cells, eventsByDate, catColors, todayStr, selectedDate, onSelect, onNew, onOpen, monthLabel, onPrev, onNext, onToday }) {
  const colorOf = e => catColors[e.cat] || "var(--accent)";
  const MAX = 3;
  return (
    <div>
      <div className="wbook-bar">
        <button className="wbook-nav" aria-label="Mês anterior" onClick={onPrev}><Icon path={I.back} size={14}/></button>
        <div className="wbook-title"><b className="cap1" style={{textTransform:"none"}}>{monthLabel}</b><span>duplo clique num dia cria um compromisso</span></div>
        <button className="wbook-nav" aria-label="Próximo mês" onClick={onNext}><Icon path={I.next} size={14}/></button>
        <button className="wbook-today" onClick={onToday}>Hoje</button>
      </div>
      <div className="amonth">
        {WD_SHORT.map(d=><div key={d} className="amonth-h">{d}</div>)}
        {cells.map((c,i)=>{
          const ds = toDateStr(c.date), list = eventsByDate[ds]||[], wk = c.date.getDay()===0||c.date.getDay()===6;
          return (
            <div key={i} className={`amonth-c${c.inMonth?"":" out"}${wk?" wk":""}${ds===todayStr?" today":""}${ds===selectedDate?" sel":""}`}
              onClick={()=>onSelect(ds)} onDoubleClick={()=>onNew(ds)}>
              <div className="amonth-n"><span>{c.date.getDate()}</span></div>
              {list.slice(0,MAX).map(e=>(
                <div key={e.id} className="amonth-e" style={{"--ec":colorOf(e)}} title={`${e.time?e.time+" · ":""}${e.title}`} onClick={ev=>{ev.stopPropagation(); onOpen(e.id);}}>
                  {e.time && <b>{e.time}</b>} {e.title}
                </div>
              ))}
              {list.length>MAX && <div className="amonth-more">+{list.length-MAX} mais</div>}
              {list.length>0 && <div className="amonth-dots">{list.slice(0,4).map(e=><i key={e.id} style={{background:colorOf(e)}}/>)}</div>}
            </div>
          );
        })}
      </div>
    </div>
  );
}

function toGoogleEvent(form) {
  if (form.time) {
    const start = new Date(`${form.date}T${form.time}:00`);
    const end = new Date(start.getTime() + 60*60*1000);
    const toISO = d => `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}T${String(d.getHours()).padStart(2,"0")}:${String(d.getMinutes()).padStart(2,"0")}:00`;
    return {
      summary: form.title, location: form.local||undefined, description: form.notes||undefined,
      start: { dateTime: toISO(start), timeZone: "America/Sao_Paulo" },
      end:   { dateTime: toISO(end),   timeZone: "America/Sao_Paulo" },
    };
  }
  const d = new Date(form.date+"T12:00:00"); d.setDate(d.getDate()+1);
  return {
    summary: form.title, location: form.local||undefined, description: form.notes||undefined,
    start: { date: form.date }, end: { date: toDateStr(d) },
  };
}

function fromGoogleEvent(g) {
  const isAllDay = !!g.start?.date;
  return {
    id: "g_"+g.id,
    googleId: g.id,
    title: g.summary || "(Sem título)",
    date: isAllDay ? g.start.date : g.start.dateTime.slice(0,10),
    time: isAllDay ? "" : g.start.dateTime.slice(11,16),
    local: g.location || "",
    notes: g.description || "",
    cat: "Google",
    source: "google",
    htmlLink: g.htmlLink,
  };
}

function toOutlookEvent(form) {
  if (form.time) {
    const start = new Date(`${form.date}T${form.time}:00`);
    const end = new Date(start.getTime() + 60*60*1000);
    const toISO = d => `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}T${String(d.getHours()).padStart(2,"0")}:${String(d.getMinutes()).padStart(2,"0")}:00`;
    return {
      subject: form.title,
      location: form.local ? { displayName: form.local } : undefined,
      body: { contentType: "text", content: form.notes || "" },
      start: { dateTime: toISO(start), timeZone: "America/Sao_Paulo" },
      end:   { dateTime: toISO(end),   timeZone: "America/Sao_Paulo" },
    };
  }
  const d = new Date(form.date+"T12:00:00"); d.setDate(d.getDate()+1);
  return {
    subject: form.title,
    location: form.local ? { displayName: form.local } : undefined,
    body: { contentType: "text", content: form.notes || "" },
    isAllDay: true,
    start: { dateTime: `${form.date}T00:00:00`, timeZone: "America/Sao_Paulo" },
    end:   { dateTime: `${toDateStr(d)}T00:00:00`, timeZone: "America/Sao_Paulo" },
  };
}

function fromOutlookEvent(o, account) {
  const isAllDay = !!o.isAllDay;
  const startDT = o.start?.dateTime || "";
  return {
    id: "o_"+account+"_"+o.id,
    outlookId: o.id,
    outlookAccount: account,
    title: o.subject || "(Sem título)",
    date: startDT.slice(0,10),
    time: isAllDay ? "" : startDT.slice(11,16),
    local: o.location?.displayName || "",
    notes: o.bodyPreview || "",
    cat: account==="corporate" ? "Outlook Corporativo" : "Outlook Pessoal",
    source: "outlook",
    outlookAccountLabel: account==="corporate" ? "Corporativo" : "Pessoal",
    htmlLink: o.webLink,
  };
}

function AgendaEventCard({ e, onClick }) {
  const dotColor = e.source==="google" ? "#4285F4" : e.source==="outlook" ? "#0078D4" : "var(--accent)";
  return (
    <div onClick={onClick}
      style={{background:"var(--bg-card)",border:"1px solid var(--border)",borderRadius:12,padding:"12px 16px",
        display:"flex",gap:12,alignItems:"flex-start",marginBottom:8,cursor:"pointer"}}>
      <div style={{width:4,borderRadius:4,background:dotColor,alignSelf:"stretch",flexShrink:0}}/>
      <div style={{flex:1}}>
        <div style={{fontWeight:700,fontSize:14,display:"flex",alignItems:"center",gap:6}}>
          {e.title}
          {e.source==="google" && <span style={{fontSize:9,fontWeight:700,color:"#4285F4",border:"1px solid #4285F4",borderRadius:6,padding:"1px 5px"}}>G</span>}
          {e.source==="outlook" && <span style={{fontSize:9,fontWeight:700,color:"#0078D4",border:"1px solid #0078D4",borderRadius:6,padding:"1px 5px"}}>{e.outlookAccount==="corporate"?"OC":"OP"}</span>}
        </div>
        <div style={{fontSize:12,color:"var(--text-3)",marginTop:2}}>
          {e.time&&`⏰ ${e.time}`}{e.local&&` · 📍 ${e.local}`}
        </div>
      </div>
    </div>
  );
}

function AgendaPage() {
  const [events, setEvents] = useKV("events_v1",[]);
  const [modal, setModal] = useState(false);
  const [editId, setEditId] = useState(null);
  const [detailId, setDetailId] = useState(null);
  const [form, setForm] = useState({title:"",date:"",time:"",local:"",cat:"Pessoal",notes:""});
  const today = new Date();
  const todayStr = toDateStr(today);
  const [viewYear, setViewYear] = useState(today.getFullYear());
  const [viewMonth, setViewMonth] = useState(today.getMonth());
  const [selectedDate, setSelectedDate] = useState(todayStr);
  const [dayFilter, setDayFilter] = useState(null);
  const [showPast, setShowPast] = useState(false);
  const [agLayout, setAgLayout] = useState(()=>readLayout("agenda_layout","mes",["mes","semana","lista"]));
  const chooseAgLayout = v => { setAgLayout(v); saveLayout("agenda_layout", v); };
  const [agWeek, setAgWeek] = useState(()=>mondayOf(todayStr));

  const [googleConnected, setGoogleConnected] = useState(null); // null=loading
  const [googleEvents, setGoogleEvents] = useState([]);
  const [googleSyncing, setGoogleSyncing] = useState(false);
  const [googleError, setGoogleError] = useState("");
  const backfillRan = useRef(false);
  const [googleLoaded, setGoogleLoaded] = useState(false);

  // Cria/atualiza no Google e devolve o id; lança erro se a API recusar.
  const pushGoogle = async (formData, gid) => {
    const body = toGoogleEvent(formData);
    const r = await fetch(gid ? `/api/google-calendar?id=${encodeURIComponent(gid)}` : `/api/google-calendar`, {
      method: gid ? "PUT" : "POST", headers:{"Content-Type":"application/json"}, body: JSON.stringify(body),
    });
    const d = await r.json().catch(()=>({}));
    if (!r.ok || !d.id) throw new Error(d?.error || `HTTP ${r.status}`);
    return d.id;
  };

  const [outlookStatus, setOutlookStatus] = useState({ personal:null, corporate:null });
  const [outlookEvents, setOutlookEvents] = useState({ personal:[], corporate:[] });
  const [outlookSyncing, setOutlookSyncing] = useState(false);

  const fetchGoogleEvents = async () => {
    try {
      const minDate = new Date(Date.now()-60*86400000);
      const maxDate = new Date(Date.now()+365*86400000);
      const timeMin = minDate.toISOString();
      const timeMax = maxDate.toISOString();
      const r = await fetch(`/api/google-calendar?timeMin=${encodeURIComponent(timeMin)}&timeMax=${encodeURIComponent(timeMax)}`);
      if (!r.ok) { setGoogleEvents([]); return; }
      const items = await r.json();
      const parsed = Array.isArray(items) ? items.map(fromGoogleEvent) : [];
      setGoogleEvents(parsed);
      setGoogleLoaded(true);

      // If a local event was linked to a Google event that no longer exists
      // (deleted directly in Google Calendar, on any device), drop the local copy too.
      const liveIds = new Set(parsed.map(g=>g.googleId));
      const minStr = toDateStr(minDate), maxStr = toDateStr(maxDate);
      setEvents(prev => prev.filter(e => {
        if (!e.googleId) return true;               // never synced — keep
        if (e.date < minStr || e.date > maxStr) return true; // outside the fetched window — can't verify, keep
        return liveIds.has(e.googleId);              // drop if Google no longer has it
      }));
    } catch { setGoogleEvents([]); }
  };

  const fetchOutlookEvents = async (account) => {
    try {
      const minDate = new Date(Date.now()-60*86400000);
      const maxDate = new Date(Date.now()+365*86400000);
      const timeMin = minDate.toISOString();
      const timeMax = maxDate.toISOString();
      const r = await fetch(`/api/outlook-calendar?account=${account}&timeMin=${encodeURIComponent(timeMin)}&timeMax=${encodeURIComponent(timeMax)}`);
      if (!r.ok) { setOutlookEvents(prev=>({...prev,[account]:[]})); return; }
      const items = await r.json();
      const parsed = Array.isArray(items) ? items.map(o=>fromOutlookEvent(o,account)) : [];
      setOutlookEvents(prev=>({...prev,[account]:parsed}));

      const liveIds = new Set(parsed.map(o=>o.outlookId));
      const minStr = toDateStr(minDate), maxStr = toDateStr(maxDate);
      setEvents(prev => prev.filter(e => {
        if (e.outlookAccount !== account || !e.outlookId) return true;
        if (e.date < minStr || e.date > maxStr) return true;
        return liveIds.has(e.outlookId);
      }));
    } catch { setOutlookEvents(prev=>({...prev,[account]:[]})); }
  };

  useEffect(()=>{
    (async () => {
      try {
        const r = await fetch("/api/google-calendar?action=status");
        const d = await r.json();
        setGoogleConnected(!!d.connected);
        if (d.connected) fetchGoogleEvents();
      } catch { setGoogleConnected(false); }
    })();
    ["personal","corporate"].forEach(async (account) => {
      try {
        const r = await fetch(`/api/outlook-calendar?account=${account}&action=status`);
        const d = await r.json();
        setOutlookStatus(prev=>({...prev,[account]: !!d.connected}));
        if (d.connected) fetchOutlookEvents(account);
      } catch { setOutlookStatus(prev=>({...prev,[account]: false})); }
    });
  },[]);

  // Envia ao Google todo compromisso local que ainda não tem googleId
  // (criado com falha, offline, ou pelo Jarbas/Pedro que gravam só no painel).
  useEffect(()=>{
    if (googleConnected !== true || !googleLoaded || backfillRan.current) return;
    if (!events.some(e=>!e.googleId&&!e.outlookId)) return;
    backfillRan.current = true;
    (async () => {
      const key = e => `${e.date}|${(e.time||"").slice(0,5)}|${(e.title||"").trim().toLowerCase()}`;
      const remote = new Map(googleEvents.map(g=>[key(g),g.googleId]));
      const pending = events.filter(e=>!e.googleId && !e.outlookId && e.date && e.title);
      if (!pending.length) return;
      const links = {}; let failed = 0;
      for (const e of pending) {
        try { links[e.id] = remote.get(key(e)) || await pushGoogle(e, null); }
        catch { failed++; }
      }
      if (Object.keys(links).length) {
        setEvents(prev => prev.map(e => links[e.id] ? {...e, googleId: links[e.id]} : e));
        fetchGoogleEvents();
      }
      if (failed) setGoogleError(failed+" compromisso(s) não puderam ser enviados ao Google Agenda.");
    })();
  },[googleConnected, googleLoaded, googleEvents, events]);

  const connectGoogle = () => { window.location.href = "/api/google-auth"; };
  const disconnectGoogle = async () => {
    await fetch("/api/google-calendar?action=disconnect", { method:"DELETE" });
    setGoogleConnected(false); setGoogleEvents([]);
  };

  const connectOutlook = (account) => { window.location.href = `/api/outlook-auth?account=${account}`; };
  const disconnectOutlook = async (account) => {
    await fetch(`/api/outlook-calendar?account=${account}&action=disconnect`, { method:"DELETE" });
    setOutlookStatus(prev=>({...prev,[account]:false}));
    setOutlookEvents(prev=>({...prev,[account]:[]}));
  };

  const cats = ["Pessoal","Médico","Reunião","Viagem","Aniversário","Outros"];
  const catColors = {Pessoal:"var(--accent)",Médico:"var(--red)",Reunião:"var(--purple)",Viagem:"var(--green)",Aniversário:"var(--yellow)",Outros:"var(--text-3)",Google:"#4285F4","Outlook Pessoal":"#0078D4","Outlook Corporativo":"#0078D4"};

  const sortFn = (a,b)=>new Date(a.date+"T"+(a.time||"00:00"))-new Date(b.date+"T"+(b.time||"00:00"));

  const linkedGoogleIds = new Set(events.filter(e=>e.googleId).map(e=>e.googleId));
  const dedupedGoogleEvents = googleEvents.filter(g=>!linkedGoogleIds.has(g.googleId));
  const linkedOutlookKeys = new Set(events.filter(e=>e.outlookId).map(e=>e.outlookAccount+":"+e.outlookId));
  const dedupedOutlookEvents = [...outlookEvents.personal, ...outlookEvents.corporate].filter(o=>!linkedOutlookKeys.has(o.outlookAccount+":"+o.outlookId));
  const allEvents = [...events, ...dedupedGoogleEvents, ...dedupedOutlookEvents];
  const eventsByDate = {};
  allEvents.forEach(e => { (eventsByDate[e.date] = eventsByDate[e.date]||[]).push(e); });
  Object.values(eventsByDate).forEach(list=>list.sort(sortFn));

  const openNew = (dateStr) => {
    setEditId(null);
    setForm({title:"",date:dateStr||selectedDate,time:"",local:"",cat:"Pessoal",notes:""});
    setModal(true);
  };
  const openEdit = (e) => {
    setEditId(e.id);
    const genericCats = ["Google","Outlook Pessoal","Outlook Corporativo"];
    setForm({title:e.title,date:e.date,time:e.time||"",local:e.local||"",cat:(e.cat&&!genericCats.includes(e.cat))?e.cat:"Pessoal",notes:e.notes||""});
    setDetailId(null);
    setModal(true);
  };
  const save = async () => {
    if(!form.title.trim()||!form.date) return;
    const existing = editId ? allEvents.find(e=>e.id===editId) : null;
    const wasLocal = editId ? events.some(e=>e.id===editId) : false;
    let googleId = existing?.googleId || null;
    const outlookId = existing?.outlookId || null;
    const outlookAccount = existing?.outlookAccount || null;

    if (outlookId && outlookAccount) {
      // evento vindo do Outlook — sincroniza a edição de volta pra lá
      setOutlookSyncing(true);
      if (outlookStatus[outlookAccount]) {
        try {
          const oBody = toOutlookEvent(form);
          await fetch(`/api/outlook-calendar?account=${outlookAccount}&id=${encodeURIComponent(outlookId)}`, {
            method:"PUT", headers:{"Content-Type":"application/json"}, body: JSON.stringify(oBody),
          });
          fetchOutlookEvents(outlookAccount);
        } catch {}
      }
      setOutlookSyncing(false);
    } else if (googleConnected === false) {
      setGoogleError("Google Agenda desconectado: este compromisso ficou só no painel. Reconecte o Google para enviá-lo.");
    } else if (googleConnected) {
      setGoogleSyncing(true);
      try {
        googleId = await pushGoogle(form, googleId);
        setGoogleError("");
        fetchGoogleEvents();
      } catch (err) {
        setGoogleError("Não consegui enviar \""+form.title+"\" ao Google Agenda ("+err.message+"). Ele ficou salvo só no painel e será reenviado automaticamente.");
      }
      setGoogleSyncing(false);
    }

    if (editId && wasLocal) {
      // evento já existia localmente — atualiza
      setEvents(prev => prev.map(e=>e.id===editId?{...e,...form,googleId,outlookId,outlookAccount}:e).sort(sortFn));
    } else if (editId && existing) {
      // evento vindo apenas de fora (Google/Outlook), agora editado — passa a ser rastreado localmente também
      setEvents(prev => [...prev,{id:Date.now(),...form,googleId,outlookId,outlookAccount}].sort(sortFn));
    } else {
      setEvents(prev => [...prev,{id:Date.now(),...form,googleId}].sort(sortFn));
    }
    pushJarbasRecadoFromMention(form.notes, { pagina:"events", itemId: editId || null });
    setModal(false); setEditId(null);
  };
  const del = async (id) => {
    const existing = allEvents.find(e=>e.id===id);
    const isLocal = events.some(e=>e.id===id);
    if (existing?.outlookId && existing?.outlookAccount) {
      if (outlookStatus[existing.outlookAccount]) {
        try {
          await fetch(`/api/outlook-calendar?account=${existing.outlookAccount}&id=${encodeURIComponent(existing.outlookId)}`, { method:"DELETE" });
          fetchOutlookEvents(existing.outlookAccount);
        } catch {}
      }
    } else if (googleConnected && existing?.googleId) {
      try {
        await fetch(`/api/google-calendar?id=${encodeURIComponent(existing.googleId)}`, { method:"DELETE" });
        fetchGoogleEvents();
      } catch {}
    }
    if (isLocal) setEvents(prev=>prev.filter(e=>e.id!==id));
    setDetailId(null);
  };

  const cells = buildMonthGrid(viewYear, viewMonth);
  const cellsMon = monthGridMon(viewYear, viewMonth);
  const monthLabel = new Date(viewYear,viewMonth,1).toLocaleDateString("pt-BR",{month:"long",year:"numeric"});

  const prevMonth = () => { if(viewMonth===0){setViewMonth(11);setViewYear(y=>y-1);} else setViewMonth(m=>m-1); };
  const nextMonth = () => { if(viewMonth===11){setViewMonth(0);setViewYear(y=>y+1);} else setViewMonth(m=>m+1); };
  const goToday = () => { setViewYear(today.getFullYear()); setViewMonth(today.getMonth()); setSelectedDate(todayStr); setDayFilter(null); };

  const navBtn = { background:"var(--bg-card)",border:"1px solid var(--border)",borderRadius:8,width:30,height:30,
    display:"flex",alignItems:"center",justifyContent:"center",cursor:"pointer",color:"var(--text-2)" };

  const sortedDates = Object.keys(eventsByDate).sort();
  const detailEvent = allEvents.find(e=>e.id===detailId);

  return (
    <div>
      {(googleError || googleConnected===false) && (
        <div style={{background:"var(--bg-card)",border:"1px solid var(--red)",borderRadius:10,padding:"10px 14px",marginBottom:14,fontSize:12,color:"var(--text-2)",display:"flex",gap:10,alignItems:"center",flexWrap:"wrap"}}>
          <span>{googleError || "Google Agenda desconectado — compromissos novos não vão para o Google até reconectar."}</span>
          {googleConnected===false && <button onClick={connectGoogle} style={{background:"var(--accent)",border:"none",borderRadius:14,padding:"5px 12px",color:"#fff",fontSize:12,fontWeight:700,cursor:"pointer"}}>Reconectar Google</button>}
          {googleError && <button onClick={()=>setGoogleError("")} style={{background:"none",border:"none",color:"var(--text-3)",textDecoration:"underline",cursor:"pointer",fontSize:12}}>Fechar</button>}
        </div>
      )}
      <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:20,flexWrap:"wrap",gap:10}}>
        <div style={{display:"flex",flexWrap:"wrap",gap:14,alignItems:"center"}}>
          {googleConnected===true && (
            <div style={{display:"flex",alignItems:"center",gap:8,fontSize:12,color:"var(--text-3)"}}>
              <span style={{width:8,height:8,borderRadius:"50%",background:"var(--green)",display:"inline-block"}}/>
              Google Agenda conectado{googleSyncing?" · sincronizando...":""}
              <button onClick={disconnectGoogle}
                style={{background:"none",border:"none",color:"var(--text-3)",textDecoration:"underline",cursor:"pointer",fontSize:12,padding:0}}>
                Desconectar
              </button>
            </div>
          )}
          {googleConnected===false && (
            <button onClick={connectGoogle}
              style={{background:"var(--bg-card)",border:"1px solid var(--border)",borderRadius:20,padding:"8px 16px",
                color:"var(--text-2)",fontSize:12,fontWeight:700,cursor:"pointer",display:"flex",alignItems:"center",gap:6}}>
              <Icon path={I.link} size={13}/> Conectar Google (Agenda + E-mail)
            </button>
          )}

          {outlookStatus.personal===true && (
            <div style={{display:"flex",alignItems:"center",gap:8,fontSize:12,color:"var(--text-3)"}}>
              <span style={{width:8,height:8,borderRadius:"50%",background:"var(--green)",display:"inline-block"}}/>
              Outlook Pessoal conectado{outlookSyncing?" · sincronizando...":""}
              <button onClick={()=>disconnectOutlook("personal")}
                style={{background:"none",border:"none",color:"var(--text-3)",textDecoration:"underline",cursor:"pointer",fontSize:12,padding:0}}>
                Desconectar
              </button>
            </div>
          )}
          {outlookStatus.personal===false && (
            <button onClick={()=>connectOutlook("personal")}
              style={{background:"var(--bg-card)",border:"1px solid var(--border)",borderRadius:20,padding:"8px 16px",
                color:"var(--text-2)",fontSize:12,fontWeight:700,cursor:"pointer",display:"flex",alignItems:"center",gap:6}}>
              <Icon path={I.link} size={13}/> Conectar Outlook Pessoal (Agenda + E-mail)
            </button>
          )}

          {outlookStatus.corporate===true && (
            <div style={{display:"flex",alignItems:"center",gap:8,fontSize:12,color:"var(--text-3)"}}>
              <span style={{width:8,height:8,borderRadius:"50%",background:"var(--green)",display:"inline-block"}}/>
              Outlook Corporativo conectado{outlookSyncing?" · sincronizando...":""}
              <button onClick={()=>disconnectOutlook("corporate")}
                style={{background:"none",border:"none",color:"var(--text-3)",textDecoration:"underline",cursor:"pointer",fontSize:12,padding:0}}>
                Desconectar
              </button>
            </div>
          )}
          {outlookStatus.corporate===false && (
            <button onClick={()=>connectOutlook("corporate")}
              style={{background:"var(--bg-card)",border:"1px solid var(--border)",borderRadius:20,padding:"8px 16px",
                color:"var(--text-2)",fontSize:12,fontWeight:700,cursor:"pointer",display:"flex",alignItems:"center",gap:6}}>
              <Icon path={I.link} size={13}/> Conectar Outlook Corporativo (Agenda + E-mail)
            </button>
          )}
        </div>
        <div style={{display:"flex",gap:10,alignItems:"center",flexWrap:"wrap"}}>
          <LayoutSwitch value={agLayout} onChange={chooseAgLayout} options={[["mes","Mês"],["semana","Semana"],["lista","Lista"]]}/>
          <button onClick={()=>openNew()} style={{...btn(),display:"flex",alignItems:"center",gap:6}}>
            <Icon path={I.plus} size={14}/> Novo Compromisso
          </button>
        </div>
      </div>

      {agLayout==="mes" && (
        <>
          <AgendaMonthBig cells={cellsMon} eventsByDate={eventsByDate} catColors={catColors} todayStr={todayStr} selectedDate={selectedDate}
            onSelect={setSelectedDate} onNew={openNew} onOpen={setDetailId} monthLabel={monthLabel} onPrev={prevMonth} onNext={nextMonth} onToday={goToday}/>
          <div style={{marginTop:18}}>
            <div style={{display:"flex",alignItems:"center",justifyContent:"space-between",marginBottom:10,gap:10,flexWrap:"wrap"}}>
              <div className="cap1" style={{fontSize:13,color:"var(--accent)",fontWeight:800,textTransform:"none"}}>
                {new Date(selectedDate+"T12:00").toLocaleDateString("pt-BR",{weekday:"long",day:"numeric",month:"long"})}{selectedDate===todayStr?" · Hoje":""}
              </div>
              <button onClick={()=>openNew(selectedDate)} style={{...btn(),padding:"6px 14px",fontSize:12}}>+ Neste dia</button>
            </div>
            {(eventsByDate[selectedDate]||[]).length===0 && <Empty text="Nenhum compromisso neste dia."/>}
            {(eventsByDate[selectedDate]||[]).map(e=><AgendaEventCard key={e.id} e={e} onClick={()=>setDetailId(e.id)}/>)}
          </div>
        </>
      )}

      {agLayout==="semana" && (
        <WeekBook weekStart={agWeek} onWeek={setAgWeek} renderDay={(ds)=>{
          const list = eventsByDate[ds]||[];
          return (
            <>
              {list.map(e=>(
                <div key={e.id} className="wbook-ev" style={{"--ec":catColors[e.cat]||"var(--accent)"}} onClick={()=>setDetailId(e.id)}>
                  <div><b>{e.time||"Dia todo"}</b> {e.title}</div>
                  {e.local && <div className="wbook-ev-s">📍 {e.local}</div>}
                  {e.notes && <div className="wbook-ev-s wbook-ev-n">{e.notes}</div>}
                </div>
              ))}
              <button className="wbook-add" onClick={()=>openNew(ds)}>+ compromisso</button>
              {list.length===0 && <div className="wbook-lines" aria-hidden="true"/>}
            </>
          );
        }}/>
      )}

      {agLayout==="lista" && (
      <div className="agenda-layout">
        <div className="agenda-calendar">
          <div style={{display:"flex",alignItems:"center",justifyContent:"space-between",marginBottom:12}}>
            <button onClick={prevMonth} style={navBtn}><Icon path={I.back} size={14}/></button>
            <div className="cap1" style={{textTransform:"none",fontWeight:700,fontSize:14}}>{monthLabel}</div>
            <button onClick={nextMonth} style={navBtn}><Icon path={I.next} size={14}/></button>
          </div>
          <button onClick={goToday}
            style={{fontSize:11,color:"var(--accent)",background:"none",border:"none",cursor:"pointer",marginBottom:10,fontWeight:700,padding:0}}>
            Hoje
          </button>
          <div className="cal-grid">
            {["Dom","Seg","Ter","Qua","Qui","Sex","Sáb"].map(d=><div key={d} className="cal-weekday">{d}</div>)}
            {cells.map((c,i)=>{
              const ds = toDateStr(c.date);
              const has = !!eventsByDate[ds];
              const isToday = ds===todayStr;
              const isSel = ds===selectedDate;
              return (
                <div key={i}
                  className={`cal-day${c.inMonth?"":" other-month"}${isToday?" today":""}${isSel?" selected":""}${has?" has-events":""}`}
                  onClick={()=>{ setSelectedDate(ds); setDayFilter(prev => prev===ds ? null : ds); }}
                  onDoubleClick={()=>openNew(ds)}>
                  {c.date.getDate()}
                </div>
              );
            })}
          </div>
          <div style={{fontSize:10.5,color:"var(--text-3)",marginTop:10,textAlign:"center"}}>
            Toque para selecionar · 2 toques para novo compromisso
          </div>
        </div>

        <div className="agenda-list">
          {sortedDates.length===0 && <Empty text="Nenhum compromisso cadastrado."/>}

          {dayFilter ? (
            <div>
              <div style={{display:"flex",alignItems:"center",justifyContent:"space-between",marginBottom:12}}>
                <div className="cap1" style={{fontSize:12,color:"var(--accent)",letterSpacing:1.5,fontWeight:700,textTransform:"none"}}>
                  {new Date(dayFilter+"T12:00").toLocaleDateString("pt-BR",{weekday:"long",day:"numeric",month:"long"})}{dayFilter===todayStr?" · Hoje":""}
                </div>
                <button onClick={()=>setDayFilter(null)}
                  style={{fontSize:11,color:"var(--text-3)",background:"none",border:"none",cursor:"pointer",fontWeight:700}}>
                  Ver todos
                </button>
              </div>
              {(eventsByDate[dayFilter]||[]).length===0 && <Empty text="Nenhum compromisso neste dia."/>}
              {(eventsByDate[dayFilter]||[]).map(e=>(
                <AgendaEventCard key={e.id} e={e} onClick={()=>setDetailId(e.id)}/>
              ))}
            </div>
          ) : (
            <>
              {sortedDates.filter(ds=>ds>=todayStr).map(ds=>(
                <div key={ds} style={{marginBottom:18}}>
                  <div className="cap1" style={{fontSize:11,color: ds===todayStr?"var(--accent)":"var(--text-3)",letterSpacing:1.5,fontWeight:700,
                    marginBottom:8,paddingBottom:6,borderBottom:"1px solid var(--border-2)",textTransform:"none"}}>
                    {new Date(ds+"T12:00").toLocaleDateString("pt-BR",{weekday:"long",day:"numeric",month:"long"})}{ds===todayStr?" · Hoje":""}
                  </div>
                  {eventsByDate[ds].map(e=>(
                    <AgendaEventCard key={e.id} e={e} onClick={()=>setDetailId(e.id)}/>
                  ))}
                </div>
              ))}

              {sortedDates.filter(ds=>ds<todayStr).length>0 && (
                <div style={{marginTop:8}}>
                  <button onClick={()=>setShowPast(p=>!p)}
                    style={{display:"flex",alignItems:"center",gap:6,background:"none",border:"none",cursor:"pointer",
                      color:"var(--text-3)",fontSize:12,fontWeight:700,letterSpacing:1,padding:0,marginBottom:showPast?12:0}}>
                    <Icon path={showPast?I.up:I.down} size={12}/>
                    Eventos passados ({sortedDates.filter(ds=>ds<todayStr).length})
                  </button>
                  {showPast && sortedDates.filter(ds=>ds<todayStr).sort().reverse().map(ds=>(
                    <div key={ds} style={{marginBottom:18, opacity:0.75}}>
                      <div className="cap1" style={{fontSize:11,color:"var(--text-3)",letterSpacing:1.5,fontWeight:700,
                        marginBottom:8,paddingBottom:6,borderBottom:"1px solid var(--border-2)",textTransform:"none"}}>
                        {new Date(ds+"T12:00").toLocaleDateString("pt-BR",{weekday:"long",day:"numeric",month:"long"})}
                      </div>
                      {eventsByDate[ds].map(e=>(
                        <AgendaEventCard key={e.id} e={e} onClick={()=>setDetailId(e.id)}/>
                      ))}
                    </div>
                  ))}
                </div>
              )}
            </>
          )}
        </div>
      </div>
      )}

      {modal&&(
        <Modal title={editId?"Editar Compromisso":"Novo Compromisso"} onClose={()=>{setModal(false);setEditId(null);}}>
          <div style={{display:"flex",flexDirection:"column",gap:14}}>
            <input style={inp} placeholder="Título" value={form.title} onChange={e=>setForm({...form,title:e.target.value})}/>
            <input style={inp} type="date" value={form.date} onChange={e=>setForm({...form,date:e.target.value})}/>
            <input style={inp} type="time" value={form.time} onChange={e=>setForm({...form,time:e.target.value})}/>
            <input style={inp} placeholder="Local (opcional)" value={form.local} onChange={e=>setForm({...form,local:e.target.value})}/>
            <select style={inp} value={form.cat} onChange={e=>setForm({...form,cat:e.target.value})}>{cats.map(c=><option key={c}>{c}</option>)}</select>
            <textarea style={{...inp,resize:"vertical"}} rows={3} placeholder="Descrição" value={form.notes} onChange={e=>setForm({...form,notes:e.target.value})}/>
            <JarbasMentionHint texto={form.notes}/>
            <button onClick={save} style={btn()}>Salvar</button>
          </div>
        </Modal>
      )}

      {detailEvent && (
        <Modal title={detailEvent.title} onClose={()=>setDetailId(null)}>
          <div style={{display:"flex",flexDirection:"column",gap:10,marginBottom:20}}>
            <div style={{fontSize:13,color:"var(--text-2)"}}>
              📅 {new Date(detailEvent.date+"T12:00").toLocaleDateString("pt-BR",{weekday:"long",day:"numeric",month:"long",year:"numeric"})}
            </div>
            {detailEvent.time && <div style={{fontSize:13,color:"var(--text-2)"}}>⏰ {detailEvent.time}</div>}
            {detailEvent.local && <div style={{fontSize:13,color:"var(--text-2)"}}>📍 {detailEvent.local}</div>}
            <div style={{fontSize:12,color:"var(--text-3)"}}>Categoria: {detailEvent.cat}</div>
            {detailEvent.notes && <div style={{fontSize:13,color:"var(--text-1)",marginTop:6,lineHeight:1.5}}>{detailEvent.notes}</div>}
          </div>
          <div style={{display:"flex",gap:10,flexWrap:"wrap"}}>
            {detailEvent.source==="google" && detailEvent.htmlLink && (
              <a href={detailEvent.htmlLink} target="_blank" rel="noopener noreferrer"
                style={{...btn("#4285F4"),flex:"1 1 100%",display:"flex",alignItems:"center",justifyContent:"center",gap:6,textDecoration:"none"}}>
                <Icon path={I.link} size={13}/> Abrir no Google Agenda
              </a>
            )}
            {detailEvent.source==="outlook" && detailEvent.htmlLink && (
              <a href={detailEvent.htmlLink} target="_blank" rel="noopener noreferrer"
                style={{...btn("#0078D4"),flex:"1 1 100%",display:"flex",alignItems:"center",justifyContent:"center",gap:6,textDecoration:"none"}}>
                <Icon path={I.link} size={13}/> Abrir no Outlook ({detailEvent.outlookAccountLabel})
              </a>
            )}
            <button onClick={()=>openEdit(detailEvent)}
              style={{...btn(),flex:1,display:"flex",alignItems:"center",justifyContent:"center",gap:6}}>
              <Icon path={I.edit} size={13}/> Editar
            </button>
            <button onClick={()=>del(detailEvent.id)}
              style={{...btn("var(--red)"),flex:1,display:"flex",alignItems:"center",justifyContent:"center",gap:6}}>
              <Icon path={I.trash} size={13}/> Excluir
            </button>
          </div>
        </Modal>
      )}
    </div>
  );
}

// ─── WHITEBOARD ───────────────────────────────────────────────────────────────
function WhiteboardCanvas({ boardId }) {
  const canvasRef = useRef(null);
  const [drawing, setDrawing] = useState(false);
  const [color, setColor]     = useState("#3a8fd4");
  const [size, setSize]       = useState(3);
  const [tool, setTool]       = useState("pen");
  const last    = useRef(null);
  const history = useRef([]);
  const storKey = `whiteboard_${boardId}`;

  useEffect(()=>{
    const canvas=canvasRef.current; if(!canvas) return;
    canvas.width=canvas.offsetWidth;
    canvas.height=Math.max(600, window.innerHeight-300);
    const ctx=canvas.getContext("2d");
    ctx.fillStyle="#091828"; ctx.fillRect(0,0,canvas.width,canvas.height);
    // Try cloud first, fall back to localStorage
    KV.get(storKey).then(cloud => {
      const src = cloud || localStorage.getItem(storKey);
      if(src){ const img=new Image(); img.onload=()=>ctx.drawImage(img,0,0); img.src=src; }
    });
  },[boardId]);

  const getPos=e=>{ const r=canvasRef.current.getBoundingClientRect(); const src=e.touches?e.touches[0]:e; return [src.clientX-r.left,src.clientY-r.top]; };

  const startDraw=e=>{
    // Save snapshot for undo
    history.current.push(canvasRef.current.toDataURL());
    if(history.current.length>20) history.current.shift();
    setDrawing(true); last.current=getPos(e);
  };
  const endDraw=()=>{
    setDrawing(false); last.current=null;
    const dataUrl = canvasRef.current.toDataURL();
    localStorage.setItem(storKey, dataUrl);
    KV.set(storKey, dataUrl);
  };
  const draw=e=>{
    if(!drawing||!last.current) return;
    e.preventDefault();
    const canvas=canvasRef.current, ctx=canvas.getContext("2d");
    const [x,y]=getPos(e);
    ctx.beginPath(); ctx.moveTo(last.current[0],last.current[1]); ctx.lineTo(x,y);
    ctx.strokeStyle=tool==="eraser"?"#091828":color;
    ctx.lineWidth=tool==="eraser"?size*8:size;
    ctx.lineCap="round"; ctx.stroke();
    last.current=[x,y];
  };
  const undo=()=>{
    if(!history.current.length) return;
    const prev=history.current.pop();
    const img=new Image(); img.onload=()=>{ const ctx=canvasRef.current.getContext("2d"); ctx.drawImage(img,0,0); }; img.src=prev;
    localStorage.setItem(storKey, prev);
    KV.set(storKey, prev);
  };
  const clear=()=>{
    history.current.push(canvasRef.current.toDataURL());
    const canvas=canvasRef.current, ctx=canvas.getContext("2d");
    ctx.fillStyle="#091828"; ctx.fillRect(0,0,canvas.width,canvas.height);
    localStorage.setItem(storKey, canvas.toDataURL());
  };
  const colors=["#3a8fd4","#f07070","#2ecc8a","#f0c040","#a070e0","#f09050","#ffffff","#7ab0d8"];

  return (
    <div>
      <div style={{display:"flex",gap:10,alignItems:"center",marginBottom:12,flexWrap:"wrap",background:"var(--bg-card)",padding:"10px 16px",borderRadius:12,border:"1px solid var(--border)"}}>
        <div style={{display:"flex",gap:6}}>
          {[["pen","✏️"],["eraser","🧹"]].map(([t,l])=>(
            <button key={t} onClick={()=>setTool(t)} style={{background:tool===t?"var(--accent)":"var(--bg-input)",border:"none",borderRadius:8,padding:"6px 12px",color:tool===t?"#fff":"var(--text-2)",fontSize:12,cursor:"pointer",fontWeight:600}}>{l} {t==="pen"?"Caneta":"Borracha"}</button>
          ))}
        </div>
        <div style={{display:"flex",gap:4}}>
          {colors.map(c=><button key={c} onClick={()=>{setColor(c);setTool("pen");}} style={{width:22,height:22,borderRadius:"50%",background:c,border:`2px solid ${color===c?"white":"transparent"}`,cursor:"pointer"}}/>)}
        </div>
        <input type="range" min="1" max="20" value={size} onChange={e=>setSize(+e.target.value)} style={{width:70}}/>
        <span style={{fontSize:11,color:"var(--text-2)"}}>{size}px</span>
        <button onClick={undo} style={{background:"var(--bg-input)",border:"1px solid var(--border)",borderRadius:8,padding:"6px 12px",color:"var(--text-2)",fontSize:12,cursor:"pointer"}}>↩ Desfazer</button>
        <button onClick={clear} style={{background:"rgba(240,112,112,0.1)",border:"1px solid rgba(240,112,112,0.3)",borderRadius:8,padding:"6px 12px",color:"var(--red)",fontSize:12,cursor:"pointer",marginLeft:"auto"}}>🗑 Limpar</button>
      </div>
      <canvas ref={canvasRef} className="wb-canvas"
        style={{width:"100%",borderRadius:12,border:"1px solid var(--border)",touchAction:"none",display:"block"}}
        onMouseDown={startDraw} onMouseMove={draw} onMouseUp={endDraw} onMouseLeave={endDraw}
        onTouchStart={startDraw} onTouchMove={draw} onTouchEnd={endDraw}/>
    </div>
  );
}

function WhiteboardPage() {
  const [boards, setBoards, _wbSync] = useKV("wb_boards_v1", [{id:"wb_default",name:"Lousa 1"}]);
  const [active, setActive] = useState("wb_default");

  const newBoard=()=>{
    const id=`wb_${Date.now()}`;
    const name=`Lousa ${boards.length+1}`;
    const n=[...boards,{id,name}]; setBoards(n); setActive(id);
  };
  const delBoard=id=>{
    if(boards.length===1) return;
    localStorage.removeItem(`whiteboard_${id}`);
    KV.del(`whiteboard_${id}`);
    const n=boards.filter(b=>Number(b.id)!==Number(id)); setBoards(n);
    setActive(n[n.length-1].id);
  };

  return (
    <div>
      {/* Board tabs */}
      <div style={{display:"flex",gap:6,marginBottom:16,alignItems:"center",flexWrap:"wrap"}}>
        {boards.map(b=>(
          <div key={b.id} style={{display:"flex",alignItems:"center",gap:4,background:active===b.id?"var(--accent)":"var(--bg-card)",borderRadius:20,padding:"5px 12px",cursor:"pointer",border:`1px solid ${active===b.id?"var(--accent)":"var(--border)"}`}}
            onClick={()=>setActive(b.id)}>
            <span style={{fontSize:12,fontWeight:600,color:active===b.id?"#fff":"var(--text-2)"}}>{b.name}</span>
            {boards.length>1&&<button onClick={e=>{e.stopPropagation();delBoard(b.id);}} style={{background:"none",border:"none",color:active===b.id?"rgba(255,255,255,0.6)":"var(--text-3)",cursor:"pointer",fontSize:12,lineHeight:1}}>×</button>}
          </div>
        ))}
        <button onClick={newBoard} style={{background:"var(--bg-input)",border:"1px solid var(--border)",borderRadius:20,padding:"5px 14px",color:"var(--text-2)",fontSize:12,cursor:"pointer"}}>+ Nova Lousa</button>
      </div>
      <WhiteboardCanvas key={active} boardId={active}/>
    </div>
  );
}

// ─── MACRO CARDS PAGE ─────────────────────────────────────────────────────────
function MacroPage() {
  const [cards, setCards, _macSync] = useKV("macro_cards_v1", []);
  const [modal, setModal] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState({ title:"", content:"", link:"", tag:"", color:"#1a3d5c" });

  const COLORS = ["#1a3d5c","#2d1a5c","#1a4a2e","#5c2d1a","#1a4a4a","#3d1a1a"];

  const save = n => { setCards(n); };
  const add = () => {
    if(!form.title.trim()) return;
    const c = { id:Date.now(), ...form, created:now(), updates:[] };
    save([c, ...cards]);
    setModal(false); setForm({ title:"", content:"", link:"", tag:"", color:"#1a3d5c" });
  };
  const del = id => save(cards.filter(c => c.id !== id));
  const openEdit = c => { setEditing({...c}); };
  const saveEdit = () => {
    save(cards.map(c => c.id === editing.id ? { ...editing, lastEdit: now() } : c));
    setEditing(null);
  };
  const addUpdate = (id, text) => {
    if(!text.trim()) return;
    const upd = { text, date: now() };
    save(cards.map(c => c.id === id ? { ...c, updates: [...(c.updates||[]), upd] } : c));
  };

  return (
    <div>
      <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:20}}>
        <div style={{fontSize:12,color:"var(--text-3)"}}>Cards estratégicos, projetos e contexto macro</div>
        <button onClick={()=>setModal(true)} style={{...btn(),display:"flex",alignItems:"center",gap:6}}>
          <Icon path={I.plus} size={14}/> Novo Card
        </button>
      </div>

      <div style={{columns:"320px",columnGap:14}}>
        {cards.map(c => (
          <div key={c.id} style={{breakInside:"avoid",background:c.color||"var(--bg-card)",border:"1px solid rgba(255,255,255,0.1)",borderRadius:14,padding:18,marginBottom:14}}>
            <div style={{display:"flex",justifyContent:"space-between",alignItems:"flex-start",marginBottom:10}}>
              <div style={{flex:1}}>
                {c.tag && <span style={{background:"rgba(255,255,255,0.15)",borderRadius:20,padding:"2px 10px",fontSize:10,color:"rgba(255,255,255,0.8)",fontWeight:700,letterSpacing:1,display:"inline-block",marginBottom:6}}>{c.tag.toUpperCase()}</span>}
                <div style={{fontWeight:700,fontSize:15,color:"#fff"}}>{c.title}</div>
              </div>
              <div style={{display:"flex",gap:6,marginLeft:10}}>
                <button onClick={()=>openEdit(c)} style={{background:"rgba(255,255,255,0.1)",border:"none",borderRadius:8,padding:"5px 8px",color:"rgba(255,255,255,0.7)",fontSize:11,cursor:"pointer"}}>✏️</button>
                <button onClick={()=>del(c.id)} style={{background:"none",border:"none",color:"rgba(255,255,255,0.4)",cursor:"pointer"}}><Icon path={I.trash} size={13}/></button>
              </div>
            </div>
            {c.content && <p style={{fontSize:13,color:"rgba(255,255,255,0.8)",lineHeight:1.7,marginBottom:10,whiteSpace:"pre-wrap"}}>{c.content}</p>}
            {c.link && <a href={c.link} target="_blank" rel="noreferrer" style={{fontSize:11,color:"rgba(255,255,255,0.6)",display:"flex",alignItems:"center",gap:4,marginBottom:8,textDecoration:"none"}}>🔗 {c.link.replace(/https?:\/\//,"").slice(0,40)}</a>}
            {c.updates?.length > 0 && (
              <div style={{borderTop:"1px solid rgba(255,255,255,0.1)",paddingTop:8,marginTop:8}}>
                {c.updates.slice(-2).map((u,i) => (
                  <div key={i} style={{fontSize:11,color:"rgba(255,255,255,0.6)",marginBottom:4}}>
                    <span style={{color:"rgba(255,255,255,0.4)",marginRight:6}}>↳ {u.date}</span>{u.text}
                  </div>
                ))}
              </div>
            )}
            <div style={{fontSize:10,color:"rgba(255,255,255,0.35)",marginTop:8}}>{c.lastEdit||c.created}</div>
          </div>
        ))}
      </div>
      {cards.length===0&&<Empty text="Nenhum card ainda. Crie o primeiro!"/>}

      {modal && <Modal title="Novo Card Macro" onClose={()=>setModal(false)} wide>
        <div style={{display:"flex",flexDirection:"column",gap:14}}>
          <input style={inp} placeholder="Título" value={form.title} onChange={e=>setForm({...form,title:e.target.value})}/>
          <input style={inp} placeholder="Tag (ex: Estratégia, Mercado, Projeto)" value={form.tag} onChange={e=>setForm({...form,tag:e.target.value})}/>
          <textarea style={{...inp,resize:"vertical"}} rows={5} placeholder="Conteúdo, contexto, análise..." value={form.content} onChange={e=>setForm({...form,content:e.target.value})}/>
          <input style={inp} placeholder="Link (opcional)" value={form.link} onChange={e=>setForm({...form,link:e.target.value})}/>
          <div style={{display:"flex",gap:8,alignItems:"center"}}>
            <span style={{fontSize:12,color:"var(--text-3)"}}>Cor:</span>
            {COLORS.map(c=><button key={c} onClick={()=>setForm({...form,color:c})} style={{width:24,height:24,borderRadius:6,background:c,border:`2px solid ${form.color===c?"white":"transparent"}`,cursor:"pointer"}}/>)}
          </div>
          <button onClick={add} style={btn()}>Criar Card</button>
        </div>
      </Modal>}

      {editing && <Modal title="Editar Card" onClose={()=>setEditing(null)} wide>
        <div style={{display:"flex",flexDirection:"column",gap:14}}>
          <input style={inp} value={editing.title} onChange={e=>setEditing({...editing,title:e.target.value})}/>
          <input style={inp} value={editing.tag||""} onChange={e=>setEditing({...editing,tag:e.target.value})}/>
          <textarea style={{...inp,resize:"vertical"}} rows={6} value={editing.content||""} onChange={e=>setEditing({...editing,content:e.target.value})}/>
          <input style={inp} placeholder="Link" value={editing.link||""} onChange={e=>setEditing({...editing,link:e.target.value})}/>
          <div style={{display:"flex",gap:8,alignItems:"center"}}>
            <span style={{fontSize:12,color:"var(--text-3)"}}>Cor:</span>
            {COLORS.map(c=><button key={c} onClick={()=>setEditing({...editing,color:c})} style={{width:24,height:24,borderRadius:6,background:c,border:`2px solid ${editing.color===c?"white":"transparent"}`,cursor:"pointer"}}/>)}
          </div>
          <div style={{borderTop:"1px solid var(--border)",paddingTop:14}}>
            <div style={{fontSize:10,color:"var(--text-3)",letterSpacing:2,marginBottom:10,fontWeight:700}}>ADICIONAR ATUALIZAÇÃO</div>
            <UpdateInput onSave={text=>addUpdate(editing.id,text)}/>
          </div>
          <button onClick={saveEdit} style={btn()}>Salvar</button>
        </div>
      </Modal>}
    </div>
  );
}

function UpdateInput({ onSave }) {
  const [text, setText] = useState("");
  return (
    <div style={{display:"flex",gap:10}}>
      <input style={{...inp,flex:1}} placeholder="Adicionar atualização..." value={text} onChange={e=>setText(e.target.value)}
        onKeyDown={e=>{ if(e.key==="Enter"&&text.trim()){ onSave(text); setText(""); } }}/>
      <button onClick={()=>{ if(text.trim()){ onSave(text); setText(""); } }} style={{...btn("var(--green)"),padding:"10px 16px"}}>+</button>
    </div>
  );
}

// ─── FERRAMENTAS / SIMULADORES ────────────────────────────────────────────────
function PortfolioSimulator() {
  const [assets, setAssets, _s1] = useKV("sim_assets_v1", []);
  const [form, setForm] = useState({ name:"", ticker:"", qty:"", price:"", type:"Ação" });
  const types = ["Ação","FII","Cripto","Renda Fixa","ETF","Outro"];

  const save = n => { setAssets(n); };
  const add = () => {
    if(!form.name||!form.qty||!form.price) return;
    save([...assets, { id:Date.now(), ...form, qty:+form.qty, price:+form.price }]);
    setForm({ name:"", ticker:"", qty:"", price:"", type:"Ação" });
  };
  const del = id => save(assets.filter(a => a.id !== id));

  const total = assets.reduce((s,a) => s + a.qty*a.price, 0);
  const byType = types.map(t => ({ type:t, value:assets.filter(a=>a.type===t).reduce((s,a)=>s+a.qty*a.price,0) })).filter(t=>t.value>0);

  return (
    <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:16}}>
      {/* Input */}
      <div>
        <div style={{background:"var(--bg-card)",border:"1px solid var(--border)",borderRadius:14,padding:18,marginBottom:16}}>
          <div style={{fontSize:11,color:"var(--accent)",letterSpacing:2,fontWeight:800,marginBottom:14}}>📊 ADICIONAR ATIVO</div>
          <div style={{display:"flex",flexDirection:"column",gap:10}}>
            <input style={inp} placeholder="Nome (ex: Petrobras)" value={form.name} onChange={e=>setForm({...form,name:e.target.value})}/>
            <input style={inp} placeholder="Ticker (ex: PETR4)" value={form.ticker} onChange={e=>setForm({...form,ticker:e.target.value})}/>
            <div style={{display:"flex",gap:10}}>
              <input style={{...inp,flex:1}} placeholder="Qtd" type="number" value={form.qty} onChange={e=>setForm({...form,qty:e.target.value})}/>
              <input style={{...inp,flex:1}} placeholder="Preço R$" type="number" value={form.price} onChange={e=>setForm({...form,price:e.target.value})}/>
            </div>
            <select style={inp} value={form.type} onChange={e=>setForm({...form,type:e.target.value})}>{types.map(t=><option key={t}>{t}</option>)}</select>
            <button onClick={add} style={btn()}>+ Adicionar</button>
          </div>
        </div>
        {/* Summary */}
        <div style={{background:"var(--bg-card)",border:"1px solid var(--border)",borderRadius:14,padding:18}}>
          <div style={{fontSize:11,color:"var(--accent)",letterSpacing:2,fontWeight:800,marginBottom:14}}>DISTRIBUIÇÃO</div>
          {byType.map(t => (
            <div key={t.type} style={{marginBottom:10}}>
              <div style={{display:"flex",justifyContent:"space-between",fontSize:12,marginBottom:4}}>
                <span style={{color:"var(--text-2)"}}>{t.type}</span>
                <span style={{fontWeight:700}}>{total>0?((t.value/total)*100).toFixed(1):0}%</span>
              </div>
              <div style={{height:6,background:"var(--bg-input)",borderRadius:3,overflow:"hidden"}}>
                <div style={{height:"100%",width:`${total>0?(t.value/total)*100:0}%`,background:"var(--accent)",borderRadius:3,transition:"width .3s"}}/>
              </div>
            </div>
          ))}
          <div style={{marginTop:14,paddingTop:14,borderTop:"1px solid var(--border)",display:"flex",justifyContent:"space-between"}}>
            <span style={{color:"var(--text-3)",fontSize:13}}>Total carteira</span>
            <span style={{fontWeight:800,fontSize:16,color:"var(--green)",fontFamily:"'DM Mono',monospace"}}>{fmtMoney(total)}</span>
          </div>
        </div>
      </div>
      {/* Asset list */}
      <div>
        <div style={{fontSize:11,color:"var(--text-3)",letterSpacing:2,fontWeight:700,marginBottom:12}}>ATIVOS</div>
        <div style={{display:"flex",flexDirection:"column",gap:8}}>
          {assets.map(a => (
            <div key={a.id} style={{background:"var(--bg-card)",border:"1px solid var(--border)",borderRadius:12,padding:"12px 16px",display:"flex",alignItems:"center",gap:12}}>
              <div style={{flex:1}}>
                <div style={{fontWeight:700,fontSize:14}}>{a.ticker||a.name}</div>
                <div style={{fontSize:11,color:"var(--text-3)"}}>{a.type} · {a.qty} cotas · {fmtMoney(a.price)} cada</div>
              </div>
              <div style={{fontWeight:700,color:"var(--green)",fontFamily:"'DM Mono',monospace",fontSize:14}}>{fmtMoney(a.qty*a.price)}</div>
              <button onClick={()=>del(a.id)} style={{background:"none",border:"none",color:"var(--text-3)",cursor:"pointer"}}><Icon path={I.trash} size={14}/></button>
            </div>
          ))}
          {assets.length===0&&<Empty text="Adicione ativos para simular"/>}
        </div>
      </div>
    </div>
  );
}

function CashFlowSimulator() {
  const [items, setItems, _s2] = useKV("sim_cashflow_v1", []);
  const [form, setForm] = useState({ desc:"", value:"", type:"entrada", month:"", recurrent:false });

  const save = n => { setItems(n); };
  const add = () => {
    if(!form.desc||!form.value) return;
    save([...items, { id:Date.now(), ...form, value:+form.value }]);
    setForm({ desc:"", value:"", type:"entrada", month:"", recurrent:false });
  };
  const del = id => save(items.filter(i => i.id !== id));

  const entradas = items.filter(i=>i.type==="entrada").reduce((s,i)=>s+i.value,0);
  const saidas   = items.filter(i=>i.type==="saida").reduce((s,i)=>s+i.value,0);
  const saldo    = entradas - saidas;

  return (
    <div>
      <div style={{display:"grid",gridTemplateColumns:"repeat(3,1fr)",gap:12,marginBottom:20}}>
        {[["Entradas",entradas,"var(--green)","📈"],["Saídas",saidas,"var(--red)","📉"],["Saldo",saldo,saldo>=0?"var(--green)":"var(--red)","💰"]].map(([l,v,c,e])=>(
          <div key={l} style={{background:"var(--bg-card)",border:"1px solid var(--border)",borderRadius:12,padding:"14px 18px",textAlign:"center"}}>
            <div style={{fontSize:20,marginBottom:4}}>{e}</div>
            <div style={{fontSize:11,color:"var(--text-3)",letterSpacing:1,marginBottom:4}}>{l.toUpperCase()}</div>
            <div style={{fontSize:20,fontWeight:800,color:c,fontFamily:"'DM Mono',monospace"}}>{fmtMoney(Math.abs(v))}</div>
          </div>
        ))}
      </div>
      <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:16}}>
        <div>
          <div style={{background:"var(--bg-card)",border:"1px solid var(--border)",borderRadius:14,padding:18,marginBottom:16}}>
            <div style={{fontSize:11,color:"var(--accent)",letterSpacing:2,fontWeight:800,marginBottom:14}}>ADICIONAR ITEM</div>
            <div style={{display:"flex",flexDirection:"column",gap:10}}>
              <input style={inp} placeholder="Descrição" value={form.desc} onChange={e=>setForm({...form,desc:e.target.value})}/>
              <input style={inp} type="number" placeholder="Valor R$" value={form.value} onChange={e=>setForm({...form,value:e.target.value})}/>
              <select style={inp} value={form.type} onChange={e=>setForm({...form,type:e.target.value})}>
                <option value="entrada">📈 Entrada</option>
                <option value="saida">📉 Saída</option>
              </select>
              <input style={inp} placeholder="Mês (ex: Jan 2026)" value={form.month} onChange={e=>setForm({...form,month:e.target.value})}/>
              <button onClick={add} style={btn()}>+ Adicionar</button>
            </div>
          </div>
        </div>
        <div style={{display:"flex",flexDirection:"column",gap:8}}>
          {items.map(i=>(
            <div key={i.id} style={{background:"var(--bg-card)",border:`1px solid ${i.type==="entrada"?"rgba(46,204,138,0.3)":"rgba(240,112,112,0.3)"}`,borderRadius:12,padding:"12px 16px",display:"flex",alignItems:"center",gap:10}}>
              <span style={{fontSize:18}}>{i.type==="entrada"?"📈":"📉"}</span>
              <div style={{flex:1}}>
                <div style={{fontWeight:600,fontSize:13}}>{i.desc}</div>
                {i.month&&<div style={{fontSize:10,color:"var(--text-3)"}}>{i.month}</div>}
              </div>
              <span style={{fontWeight:700,color:i.type==="entrada"?"var(--green)":"var(--red)",fontFamily:"'DM Mono',monospace",fontSize:14}}>{i.type==="saida"?"-":""}{fmtMoney(i.value)}</span>
              <button onClick={()=>del(i.id)} style={{background:"none",border:"none",color:"var(--text-3)",cursor:"pointer"}}><Icon path={I.trash} size={13}/></button>
            </div>
          ))}
          {items.length===0&&<Empty text="Nenhum item ainda"/>}
        </div>
      </div>
    </div>
  );
}

function ProfessionalPortfolioSim() {
  const [projects, setProjects, _s3] = useKV("sim_portfolio_v1", []);
  const [modal, setModal] = useState(false);
  const [form, setForm] = useState({ name:"", desc:"", status:"Em andamento", client:"", value:"", tags:"" });
  const statuses = ["Em andamento","Concluído","Pausado","Proposta"];
  const statusColor = {"Em andamento":"var(--accent)","Concluído":"var(--green)","Pausado":"var(--yellow)","Proposta":"var(--purple)"};

  const save = n => { setProjects(n); };
  const add = () => {
    if(!form.name) return;
    save([{ id:Date.now(), ...form, value:+form.value||0, tags:form.tags.split(",").map(t=>t.trim()).filter(Boolean), date:now() }, ...projects]);
    setModal(false); setForm({ name:"", desc:"", status:"Em andamento", client:"", value:"", tags:"" });
  };
  const del = id => save(projects.filter(p => p.id !== id));

  return (
    <div>
      <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:20}}>
        <div style={{display:"flex",gap:8}}>
          {statuses.map(s => <span key={s} style={{fontSize:11,color:statusColor[s],fontWeight:700}}>{projects.filter(p=>p.status===s).length} {s}</span>)}
        </div>
        <button onClick={()=>setModal(true)} style={{...btn(),display:"flex",alignItems:"center",gap:6}}><Icon path={I.plus} size={14}/> Novo Projeto</button>
      </div>
      <div style={{columns:"300px",columnGap:14}}>
        {projects.map(p => (
          <div key={p.id} style={{breakInside:"avoid",background:"var(--bg-card)",border:`1px solid ${statusColor[p.status]}44`,borderRadius:14,padding:16,marginBottom:14}}>
            <div style={{display:"flex",justifyContent:"space-between",alignItems:"flex-start",marginBottom:8}}>
              <div style={{flex:1}}>
                <span style={{fontSize:10,color:statusColor[p.status],fontWeight:700,letterSpacing:1}}>{p.status.toUpperCase()}</span>
                <div style={{fontWeight:700,fontSize:15,marginTop:2}}>{p.name}</div>
                {p.client&&<div style={{fontSize:11,color:"var(--text-3)"}}>👤 {p.client}</div>}
              </div>
              <button onClick={()=>del(p.id)} style={{background:"none",border:"none",color:"var(--text-3)",cursor:"pointer"}}><Icon path={I.trash} size={13}/></button>
            </div>
            {p.desc&&<p style={{fontSize:13,color:"var(--text-2)",lineHeight:1.6,marginBottom:8}}>{p.desc}</p>}
            {p.value>0&&<div style={{fontSize:13,fontWeight:700,color:"var(--green)",fontFamily:"'DM Mono',monospace",marginBottom:6}}>{fmtMoney(p.value)}</div>}
            {p.tags?.length>0&&<div style={{display:"flex",gap:4,flexWrap:"wrap"}}>
              {p.tags.map(t=><span key={t} style={{background:"var(--bg-input)",borderRadius:4,padding:"2px 8px",fontSize:10,color:"var(--text-3)"}}>{t}</span>)}
            </div>}
          </div>
        ))}
      </div>
      {projects.length===0&&<Empty text="Nenhum projeto no portfólio ainda."/>}
      {modal&&<Modal title="Novo Projeto" onClose={()=>setModal(false)}>
        <div style={{display:"flex",flexDirection:"column",gap:14}}>
          <input style={inp} placeholder="Nome do projeto" value={form.name} onChange={e=>setForm({...form,name:e.target.value})}/>
          <input style={inp} placeholder="Cliente" value={form.client} onChange={e=>setForm({...form,client:e.target.value})}/>
          <textarea style={{...inp,resize:"vertical"}} rows={3} placeholder="Descrição" value={form.desc} onChange={e=>setForm({...form,desc:e.target.value})}/>
          <select style={inp} value={form.status} onChange={e=>setForm({...form,status:e.target.value})}>{statuses.map(s=><option key={s}>{s}</option>)}</select>
          <input style={inp} type="number" placeholder="Valor R$" value={form.value} onChange={e=>setForm({...form,value:e.target.value})}/>
          <input style={inp} placeholder="Tags (separadas por vírgula)" value={form.tags} onChange={e=>setForm({...form,tags:e.target.value})}/>
          <button onClick={add} style={btn()}>Adicionar</button>
        </div>
      </Modal>}
    </div>
  );
}

function ToolsPage() {
  const [sim, setSim] = useState("portfolio");
  const sims = [
    { id:"portfolio", label:"📊 Carteira de Investimentos" },
    { id:"cashflow",  label:"💰 Fluxo de Caixa"           },
    { id:"projetos",  label:"🗂 Portfólio Profissional"    },
  ];
  return (
    <div>
      <div style={{display:"flex",gap:6,marginBottom:24,flexWrap:"wrap"}}>
        {sims.map(s=>(
          <button key={s.id} onClick={()=>setSim(s.id)} style={{background:sim===s.id?"var(--accent)":"var(--bg-card)",border:`1px solid ${sim===s.id?"var(--accent)":"var(--border)"}`,borderRadius:24,padding:"9px 20px",color:sim===s.id?"#fff":"var(--text-2)",fontSize:13,fontWeight:700,cursor:"pointer"}}>
            {s.label}
          </button>
        ))}
      </div>
      {sim==="portfolio" && <PortfolioSimulator/>}
      {sim==="cashflow"  && <CashFlowSimulator/>}
      {sim==="projetos"  && <ProfessionalPortfolioSim/>}
    </div>
  );
}

// ─── BEDROCK PAGE ─────────────────────────────────────────────────────────────
function BedrockPage() {
  const [info, setInfo, _brSync] = useKV("bedrock_info_v1", { name:"BEDROCK", desc:"", mission:"", vision:"", site:"", status:"Ativo" });
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState({});
  const [notes, setNotes] = useState(() => S.get("bedrock_notes", []));
  const [noteText, setNoteText] = useState("");

  const saveInfo = () => { S.set("bedrock_info", draft); setInfo(draft); setEditing(false); };
  const addNote  = () => {
    if(!noteText.trim()) return;
    const n = [...notes, { id:Date.now(), text:noteText, date:now() }];
    setNotes(n); S.set("bedrock_notes", n); setNoteText("");
  };
  const delNote = id => { const n=notes.filter(n=>n.id!==id); setNotes(n); S.set("bedrock_notes",n); };

  return (
    <div style={{maxWidth:900,margin:"0 auto"}}>
      {/* Header */}
      <div style={{background:"linear-gradient(135deg,#0a1628,#1a3d5c)",border:"1px solid var(--border)",borderRadius:20,padding:28,marginBottom:20,position:"relative",overflow:"hidden"}}>
        <div style={{position:"absolute",top:-20,right:-20,fontSize:120,opacity:0.05}}>🪨</div>
        <div style={{display:"flex",alignItems:"center",gap:16,marginBottom:16}}>
          <div style={{width:56,height:56,borderRadius:14,background:"linear-gradient(135deg,#1a78c2,#0a4a8c)",display:"flex",alignItems:"center",justifyContent:"center",fontSize:28,boxShadow:"0 4px 20px rgba(26,120,194,0.4)"}}>🪨</div>
          <div>
            <div style={{fontSize:26,fontWeight:900,letterSpacing:2,color:"#fff"}}>{info.name||"BEDROCK"}</div>
            <div style={{fontSize:12,color:"rgba(255,255,255,0.5)",letterSpacing:3}}>PROJETO · {info.status||"ATIVO"}</div>
          </div>
          <button onClick={()=>{ setDraft({...info}); setEditing(true); }} style={{marginLeft:"auto",background:"rgba(255,255,255,0.1)",border:"1px solid rgba(255,255,255,0.2)",borderRadius:10,padding:"8px 16px",color:"rgba(255,255,255,0.8)",fontSize:12,cursor:"pointer"}}>✏️ Editar</button>
        </div>
        {info.desc&&<p style={{color:"rgba(255,255,255,0.7)",lineHeight:1.7,fontSize:14,marginBottom:12}}>{info.desc}</p>}
        <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:16}}>
          {info.mission&&<div><div style={{fontSize:10,color:"rgba(255,255,255,0.4)",letterSpacing:2,marginBottom:4}}>MISSÃO</div><p style={{color:"rgba(255,255,255,0.8)",fontSize:13,lineHeight:1.6}}>{info.mission}</p></div>}
          {info.vision&&<div><div style={{fontSize:10,color:"rgba(255,255,255,0.4)",letterSpacing:2,marginBottom:4}}>VISÃO</div><p style={{color:"rgba(255,255,255,0.8)",fontSize:13,lineHeight:1.6}}>{info.vision}</p></div>}
        </div>
        {info.site&&<a href={info.site} target="_blank" rel="noreferrer" style={{display:"inline-flex",alignItems:"center",gap:6,marginTop:12,color:"rgba(100,180,255,0.8)",fontSize:12,textDecoration:"none"}}>🔗 {info.site}</a>}
      </div>

      {/* Notes */}
      <div style={{background:"var(--bg-card)",border:"1px solid var(--border)",borderRadius:14,padding:20}}>
        <div style={{fontSize:11,color:"var(--accent)",letterSpacing:2,fontWeight:800,marginBottom:16}}>📋 NOTAS DO PROJETO</div>
        <div style={{display:"flex",gap:10,marginBottom:16}}>
          <textarea style={{...inp,flex:1,resize:"none"}} rows={2} placeholder="Adicionar nota, ideia ou atualização..." value={noteText} onChange={e=>setNoteText(e.target.value)}/>
          <button onClick={addNote} style={{...btn("var(--green)"),alignSelf:"flex-end",padding:"10px 16px"}}>+</button>
        </div>
        <div style={{columns:"280px",columnGap:12}}>
          {notes.map(n=>(
            <div key={n.id} style={{breakInside:"avoid",background:"var(--bg-input)",borderRadius:10,padding:"10px 14px",marginBottom:10}}>
              <p style={{margin:0,color:"var(--text-1)",fontSize:13,lineHeight:1.6,whiteSpace:"pre-wrap"}}>{n.text}</p>
              <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginTop:6}}>
                <span style={{fontSize:10,color:"var(--text-3)"}}>{n.date}</span>
                <button onClick={()=>delNote(n.id)} style={{background:"none",border:"none",color:"var(--text-3)",cursor:"pointer"}}><Icon path={I.trash} size={12}/></button>
              </div>
            </div>
          ))}
          {notes.length===0&&<div style={{color:"var(--text-3)",fontSize:13,textAlign:"center",padding:"20px 0"}}>Nenhuma nota ainda</div>}
        </div>
      </div>

      {editing&&<Modal title="Editar BEDROCK" onClose={()=>setEditing(false)} wide>
        <div style={{display:"flex",flexDirection:"column",gap:14}}>
          <input style={inp} placeholder="Nome" value={draft.name||""} onChange={e=>setDraft({...draft,name:e.target.value})}/>
          <select style={inp} value={draft.status||"Ativo"} onChange={e=>setDraft({...draft,status:e.target.value})}>
            {["Ativo","Em desenvolvimento","Pausado","Lançado"].map(s=><option key={s}>{s}</option>)}
          </select>
          <textarea style={{...inp,resize:"vertical"}} rows={3} placeholder="Descrição do projeto" value={draft.desc||""} onChange={e=>setDraft({...draft,desc:e.target.value})}/>
          <textarea style={{...inp,resize:"vertical"}} rows={2} placeholder="Missão" value={draft.mission||""} onChange={e=>setDraft({...draft,mission:e.target.value})}/>
          <textarea style={{...inp,resize:"vertical"}} rows={2} placeholder="Visão" value={draft.vision||""} onChange={e=>setDraft({...draft,vision:e.target.value})}/>
          <input style={inp} placeholder="Site / URL" value={draft.site||""} onChange={e=>setDraft({...draft,site:e.target.value})}/>
          <button onClick={saveInfo} style={btn()}>Salvar</button>
        </div>
      </Modal>}
    </div>
  );
}

// ─── PROFESSIONAL PAGE ────────────────────────────────────────────────────────
// ─── CUSTOM TILES (user-added shortcut tiles) ─────────────────────────────────
const TILE_ICON_CHOICES = ["monitor","link","trend","book","checkSq","card","calendar","list","terminal","marquee","folder","edit","image","bell"];
const TILE_COLOR_PALETTE = ["#1a3a5c","#3a1a5c","#1a5c3a","#5c3a1a","#5c1a3a","#1a4a5c","#4a1a5c","#2a5c1a","#5c4a1a","#1a1a5c"];
function nextTileColor(count){ return TILE_COLOR_PALETTE[count % TILE_COLOR_PALETTE.length]; }

function CustomTileModal({ onSave, onClose, icons }) {
  const iconChoices = icons || TILE_ICON_CHOICES;
  const [title, setTitle] = useState("");
  const [url, setUrl] = useState("");
  const [icon, setIcon] = useState((icons || TILE_ICON_CHOICES)[0]);

  const save = () => {
    if (!title.trim() || !url.trim()) return;
    let finalUrl = url.trim();
    if (!/^https?:\/\//i.test(finalUrl)) finalUrl = "https://"+finalUrl;
    onSave({ title: title.trim(), url: finalUrl, icon });
  };

  return (
    <Modal title="Novo Tile" onClose={onClose}>
      <div style={{display:"flex",flexDirection:"column",gap:14}}>
        <div>
          <label style={{fontSize:12,color:"var(--text-3)",display:"block",marginBottom:6}}>Título</label>
          <input style={inp} placeholder="Ex: Meu Site" value={title} onChange={e=>setTitle(e.target.value)}/>
        </div>
        <div>
          <label style={{fontSize:12,color:"var(--text-3)",display:"block",marginBottom:6}}>Link</label>
          <input style={inp} placeholder="https://..." value={url} onChange={e=>setUrl(e.target.value)}/>
        </div>
        <div>
          <label style={{fontSize:12,color:"var(--text-3)",display:"block",marginBottom:8}}>Emblema</label>
          <div style={{display:"grid",gridTemplateColumns:"repeat(7,1fr)",gap:8}}>
            {iconChoices.map(ic=>(
              <button key={ic} onClick={()=>setIcon(ic)}
                style={{aspectRatio:"1/1",borderRadius:10,background: icon===ic?"var(--accent)":"var(--bg-input)",
                  border:"none",cursor:"pointer",display:"flex",alignItems:"center",justifyContent:"center"}}>
                <Icon path={I[ic]} size={18} color={icon===ic?"#fff":"var(--text-2)"}/>
              </button>
            ))}
          </div>
        </div>
        <button onClick={save} style={btn()}>Adicionar</button>
      </div>
    </Modal>
  );
}

const TILE_DEFS = [
  { id:"diary",     color:"var(--tile-diary)",  icon:"book",     label:"Diário",               sub:"Registros e lembretes" },
  { id:"tasks",     color:"var(--tile-tasks)",  icon:"checkSq",  label:"Tarefas",               sub:"Cards editáveis" },
  { id:"docs",      color:"var(--tile-docs)",   icon:"folder",   label:"Documentos",            sub:"Arquivos e anexos" },
  { id:"rascunhos", color:"#0a3a3a",            icon:"bulb",     label:"Rascunho, Imagens & Ideias",    sub:"Cards com tags e imagens" },
  { id:"bills",     color:"var(--tile-bills)",  icon:"card",     label:"Contas",                sub:"Vencimentos e pagamentos" },
  { id:"events",    color:"var(--tile-events)", icon:"calendar", label:"Agenda",                sub:"Calendário e compromissos" },
  { id:"lists",     color:"var(--tile-lists)",  icon:"list",     label:"Listas",                sub:"Checklists e anotações" },
  { id:"weather",   color:"var(--tile-weather)",icon:null,       label:"Clima",                 sub:"" },
  { id:"whiteboard",color:"var(--tile-white)",  icon:"edit",     label:"Whiteboard",            sub:"Lousa digital" },
  { id:"letreiro",  color:"#1a0a2a",            icon:"marquee",  label:"Letreiro",              sub:"Mensagem em tela cheia" },
  { id:"dj",        color:"#2a0a3a",            icon:"disc",     label:"DJ Mix",                sub:"Pads, mixagem e efeitos" },
];
const DEFAULT_ORDER = TILE_DEFS.map(t=>t.id);
const DEFAULT_SIZES = { diary:"wide" };
const SIZE_CYCLE = ["normal","wide","tall","large"];

function TileFrame({ tileRef, children, color, size, editMode, isDragging, onPointerDown, onResize, onClick, onDelete }) {
  const sizeClass = size==="wide" ? " wide" : size==="tall" ? " tall" : size==="large" ? " large" : "";
  return (
    <div ref={tileRef}
      className={`tile${sizeClass}${editMode?" edit-mode":""}${isDragging?" dragging":""}`}
      style={{background:color, touchAction: editMode?"none":"auto", cursor: editMode?(isDragging?"grabbing":"grab"):"pointer"}}
      onMouseDown={onPointerDown} onTouchStart={onPointerDown} onClick={onClick}>
      {children}
      {onDelete && (
        <button className="tile-delete-btn"
          onClick={e=>{e.stopPropagation();onDelete();}}
          onTouchEnd={e=>{e.stopPropagation();e.preventDefault();onDelete();}}>
          <Icon path={I.x} size={12} color="#fff"/>
        </button>
      )}
      {editMode && onResize && (
        <button className="tile-resize-btn"
          onClick={e=>{e.stopPropagation();onResize();}}
          onTouchEnd={e=>{e.stopPropagation();e.preventDefault();onResize();}}>
          <Icon path={I.resize} size={13} color="#fff"/>
        </button>
      )}
    </div>
  );
}

function MenuTile({ color, icon, label, sub, ...frameProps }) {
  return (
    <TileFrame color={color} {...frameProps}>
      <div className="tile-icon-wrap">
        {icon && <Icon path={I[icon]} size={52} color="#fff"/>}
      </div>
      <div className="tile-text">
        <div className="tile-label">{label}</div>
        {sub&&<div className="tile-sub">{sub}</div>}
      </div>
    </TileFrame>
  );
}

function WeatherTile({ ...frameProps }) {
  const w = useWeather();
  return (
    <TileFrame color="var(--tile-weather)" {...frameProps}>
      <span className="tile-live">CLIMA</span>
      <div className="tile-icon-wrap" style={{fontSize:44}}>{w?.desc?.split(" ")[0]||"🌡"}</div>
      <div className="tile-text">
        {w&&!w.error
          ? <><div className="tile-label" style={{fontSize:26,fontFamily:"'DM Mono',monospace"}}>{w.temp}{w.unit}</div><div className="tile-sub">{w.city||"..."}</div></>
          : <div className="tile-label">Clima</div>}
      </div>
    </TileFrame>
  );
}

function BackgroundModal({ current, onSave, onClose }) {
  const [type,  setType]  = useState(current.type  || "default");
  const [color, setColor] = useState(current.type==="color" ? current.value : "#0d1b2e");
  const [image, setImage] = useState(current.type==="image" ? current.value : null);
  const [dim,   setDim]   = useState(current.dim ?? 40);
  const fileRef = useRef(null);
  const COLORS = ["#0d1b2e","#102a43","#1a0a2e","#0a1e0f","#1a1a1a","#0f2540","#2d0a2e","#1e0505"];

  const handleFile = (e) => {
    const file = e.target.files[0]; if(!file) return;
    const reader = new FileReader();
    reader.onload = ev => { setImage(ev.target.result); };
    reader.readAsDataURL(file);
  };

  const save = () => {
    if (type==="color") onSave({ type:"color", value:color });
    else if (type==="image" && image) onSave({ type:"image", value:image, dim });
    else onSave({ type:"default" });
  };

  return (
    <Modal title="Fundo do Painel" onClose={onClose}>
      <div style={{display:"flex",gap:8,marginBottom:20}}>
        {[["default","Padrão"],["color","Cor"],["image","Imagem"]].map(([k,l])=>(
          <button key={k} onClick={()=>setType(k)}
            style={{flex:1,background:type===k?"var(--accent)":"var(--bg-input)",border:"none",borderRadius:10,
              padding:"8px 0",color:type===k?"#fff":"var(--text-2)",fontSize:13,fontWeight:700,cursor:"pointer"}}>
            {l}
          </button>
        ))}
      </div>

      {type==="color" && (
        <>
          <div style={{display:"grid",gridTemplateColumns:"repeat(4,1fr)",gap:10,marginBottom:16}}>
            {COLORS.map(c=>(
              <div key={c} onClick={()=>setColor(c)}
                style={{aspectRatio:"1/1",borderRadius:10,background:c,cursor:"pointer",
                  border: color===c ? "3px solid var(--accent)" : "3px solid transparent"}}/>
            ))}
          </div>
          <label style={{fontSize:12,color:"var(--text-3)",display:"block",marginBottom:6}}>Cor personalizada</label>
          <input type="color" value={color} onChange={e=>setColor(e.target.value)} style={{width:"100%",height:44,border:"none",borderRadius:10,cursor:"pointer"}}/>
        </>
      )}

      {type==="image" && (
        <>
          <div onClick={()=>fileRef.current?.click()}
            style={{border:"2px dashed var(--border)",borderRadius:12,padding:20,textAlign:"center",cursor:"pointer",
              backgroundImage:image?`url(${image})`:"none",backgroundSize:"cover",backgroundPosition:"center",
              minHeight:120,display:"flex",alignItems:"center",justifyContent:"center",marginBottom:16}}>
            {!image && <div style={{fontSize:13,color:"var(--text-3)"}}>Toque para escolher uma imagem</div>}
          </div>
          <input ref={fileRef} type="file" accept="image/*" onChange={handleFile} style={{display:"none"}}/>
          <label style={{fontSize:12,color:"var(--text-3)",display:"block",marginBottom:6}}>Escurecer para legibilidade ({dim}%)</label>
          <input type="range" min="0" max="80" value={dim} onChange={e=>setDim(Number(e.target.value))} style={{width:"100%",marginBottom:16}}/>
        </>
      )}

      <button onClick={save} style={{...btn(),width:"100%",marginTop:8}}>Salvar</button>
    </Modal>
  );
}

// ─── SAÚDE (treinos, checks diários, estatísticas e conquistas) ───────────────
// Dados em sync_kv, chave "saude_v1": { exercises:[{id,label,emoji,unit,base?}], logs:{ "AAAA-MM-DD": { [exId]: {v:number, note?:string} } } }
const SAUDE_DEFAULT_EX = [
  { id:"abs",    label:"Abdominais",         emoji:"💪", unit:"reps", base:true, color:"#e0533d" },
  { id:"flex",   label:"Flexões",            emoji:"🏋️", unit:"reps", base:true, color:"#2878c8" },
  { id:"agach",  label:"Agachamentos",       emoji:"🦵", unit:"reps", base:true, color:"#7c50d0" },
  { id:"corrida",label:"Corrida/Caminhada",  emoji:"🏃", unit:"km",   base:true, color:"#18a870" },
];
const SAUDE_EXTRA_COLORS = ["#d4980a","#0891b2","#d07030","#c026d3","#65a30d"];
const saudeKey = (d) => `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`;
const saudeDate = (k) => new Date(k+"T12:00:00");
const saudeAdd = (k, n) => { const d = saudeDate(k); d.setDate(d.getDate()+n); return saudeKey(d); };
const saudeFmt = (n) => Number.isInteger(n) ? String(n) : (Math.round(n*10)/10).toString().replace(".",",");
const saudeLabel = (k) => saudeDate(k).toLocaleDateString("pt-BR",{day:"2-digit",month:"short"}).replace(".","");
// aceita "90", "12,5", "3x10", "3 x 12"
function saudeParse(str) {
  const s = String(str||"").trim().toLowerCase().replace(",",".");
  if (!s) return null;
  const m = s.match(/^(\d+(?:\.\d+)?)\s*[x*×]\s*(\d+(?:\.\d+)?)$/);
  if (m) return { v: parseFloat(m[1])*parseFloat(m[2]), note: s.replace(".",",") };
  const n = parseFloat(s);
  return isNaN(n) || n < 0 ? null : { v: n };
}
const saudeDayHas = (day) => !!day && Object.values(day).some(e => e && e.v > 0);

// ─── ÁGUA: sync_kv "saude_agua_v1" = { "AAAA-MM-DD": [ { id, ml, t?:"HH:MM" } ] } (chave separada de saude_v1 p/ não competir com o registro de treinos)
const SAUDE_BOTTLES = [500, 1000, 1500, 2000]; // "rodada" = 1 garrafa inteira
const aguaFmt = (ml) => (ml/1000).toLocaleString("pt-BR",{maximumFractionDigits:2}) + " L";
const aguaBottle = (ml) => ml<1000 ? `${ml} ml` : aguaFmt(ml);
const aguaTotal = (rounds) => (rounds||[]).reduce((a,r)=>a+(Number(r?.ml)||0),0);
// diferença entre um dia e o anterior → {arrow,color,text}
function aguaCompare(days, k, vsLabel) {
  const t = aguaTotal(days[k]), pt = aguaTotal(days[saudeAdd(k,-1)]), diff = t - pt;
  if (t===0 && pt===0) return null;
  if (pt===0) return { arrow:"•", color:"var(--text-3)", text:`${vsLabel}: sem registro` };
  if (diff>0) return { arrow:"▲", color:"var(--green)", text:`+${aguaFmt(diff)} que ${vsLabel} (${aguaFmt(pt)})` };
  if (diff<0) return { arrow:"▼", color:"var(--red)", text:`−${aguaFmt(-diff)} que ${vsLabel} (${aguaFmt(pt)})` };
  return { arrow:"=", color:"var(--text-3)", text:`igual a ${vsLabel} (${aguaFmt(pt)})` };
}

function SaudeAgua({ date, today, card }) {
  const [days, setDays] = useKV("saude_agua_v1", {});
  const rounds = days?.[date] || [];
  const total = aguaTotal(rounds);
  const vs = date===today ? "ontem" : "o dia anterior";
  const cmp = aguaCompare(days||{}, date, vs);
  const add = (ml) => setDays(prev => {
    const base = prev || {};
    const entry = { id: Date.now()+"-"+Math.random().toString(36).slice(2,6), ml,
      ...(date===today ? { t: new Date().toLocaleTimeString("pt-BR",{hour:"2-digit",minute:"2-digit"}) } : {}) };
    return { ...base, [date]: [...(base[date]||[]), entry] };
  });
  const remove = (id) => setDays(prev => {
    const base = { ...(prev||{}) };
    const nxt = (base[date]||[]).filter(r=>r.id!==id);
    if (nxt.length) base[date] = nxt; else delete base[date];
    return base;
  });
  const hist = Array.from({length:7},(_,i)=>{ const k = saudeAdd(date,-i); return { k, t:aguaTotal(days?.[k]), c:aguaCompare(days||{},k,"") }; });
  const maxT = Math.max(1, ...hist.map(h=>h.t));
  const anyHist = hist.some(h=>h.t>0);
  return (
    <div style={{...card,display:"grid",gap:12}}>
      <div style={{fontWeight:800,fontSize:15}}>💧 Água</div>
      <div style={{textAlign:"center"}}>
        <div style={{fontSize:40,fontWeight:800,lineHeight:1.1,color:"#0891b2"}}>{aguaFmt(total)}</div>
        <div style={{fontSize:12,color:"var(--text-3)",marginTop:2}}>{rounds.length===0?"nenhuma rodada ainda":`${rounds.length} rodada${rounds.length===1?"":"s"}`}{date===today?" hoje":""}</div>
        {cmp && <div style={{fontSize:12.5,fontWeight:700,color:cmp.color,marginTop:6}}>{cmp.arrow} {cmp.text}</div>}
      </div>
      <div>
        <div style={{fontSize:11.5,color:"var(--text-3)",marginBottom:6}}>Adicionar uma garrafa inteira:</div>
        <div style={{display:"grid",gridTemplateColumns:"repeat(2,minmax(0,1fr))",gap:8}}>
          {SAUDE_BOTTLES.map(ml=>(
            <button key={ml} onClick={()=>add(ml)} aria-label={`Adicionar garrafa de ${aguaBottle(ml)}`}
              style={{...btn("#0891b2"),padding:"12px 8px",fontSize:15}}>+ {aguaBottle(ml)}</button>
          ))}
        </div>
      </div>
      {rounds.length>0 && (
        <div style={{display:"flex",flexWrap:"wrap",gap:6}}>
          {rounds.map(r=>(
            <span key={r.id} style={{display:"inline-flex",alignItems:"center",gap:6,background:"var(--bg-input)",border:"1px solid var(--border)",borderRadius:14,padding:"3px 6px 3px 10px",fontSize:12,fontWeight:600}}>
              💧 {aguaBottle(r.ml)}{r.t && <span style={{color:"var(--text-3)",fontWeight:500}}>{r.t}</span>}
              <button onClick={()=>remove(r.id)} title="Remover esta rodada" aria-label="Remover esta rodada"
                style={{background:"none",border:"none",color:"var(--text-3)",cursor:"pointer",fontSize:12,padding:"0 2px"}}>✕</button>
            </span>
          ))}
        </div>
      )}
      {anyHist && (
        <div>
          <div style={{fontSize:11.5,color:"var(--text-3)",marginBottom:6}}>Últimos 7 dias</div>
          <div style={{display:"grid",gap:5}}>
            {hist.map(h=>(
              <div key={h.k} style={{display:"grid",gridTemplateColumns:"58px minmax(0,1fr) 52px 14px",gap:6,alignItems:"center",fontSize:12}}>
                <span style={{color:"var(--text-3)",whiteSpace:"nowrap"}}>{saudeLabel(h.k)}</span>
                <div style={{height:7,background:"var(--bg-input)",borderRadius:4,overflow:"hidden"}}><div style={{width:`${h.t/maxT*100}%`,height:"100%",background:"#0891b2"}}/></div>
                <b style={{textAlign:"right"}}>{h.t>0?aguaFmt(h.t):"—"}</b>
                <span style={{color:h.c?.color,fontWeight:800,fontSize:10}} title={h.c?.text}>{h.t>0 && h.c ? h.c.arrow : ""}</span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

function saudeStreaks(logs, today) {
  const has = (k) => saudeDayHas(logs[k]);
  let cur = 0, k = has(today) ? today : saudeAdd(today, -1);
  while (has(k)) { cur++; k = saudeAdd(k, -1); }
  const dates = Object.keys(logs).filter(has).sort();
  let best = 0, run = 0, prev = null;
  for (const d of dates) { run = (prev && saudeAdd(prev,1)===d) ? run+1 : 1; best = Math.max(best, run); prev = d; }
  return { cur, best, days: dates.length };
}

// ── Conquistas ──
const _tot = (id) => (s) => s.tot[id]||0;
const _day = (id) => (s) => s.maxDay[id]||0;
const SAUDE_ACH = [
  { id:"first",  emoji:"🌱", title:"Primeiro passo",       desc:"Registrar o 1º dia de treino",      tier:"bronze", val:s=>s.days, goal:1 },
  { id:"days10", emoji:"📆", title:"Dedicação",            desc:"10 dias de treino registrados",     tier:"bronze", val:s=>s.days, goal:10 },
  { id:"days50", emoji:"📚", title:"Rotina de aço",        desc:"50 dias de treino registrados",     tier:"prata",  val:s=>s.days, goal:50 },
  { id:"days100",emoji:"🏛️", title:"Centurião",            desc:"100 dias de treino registrados",    tier:"ouro",   val:s=>s.days, goal:100 },
  { id:"st3",    emoji:"🔥", title:"Pegando fogo",         desc:"3 dias seguidos",                   tier:"bronze", val:s=>s.best, goal:3 },
  { id:"st7",    emoji:"⚡", title:"Semana perfeita",      desc:"7 dias seguidos",                   tier:"prata",  val:s=>s.best, goal:7 },
  { id:"st14",   emoji:"🚀", title:"Duas semanas firmes",  desc:"14 dias seguidos",                  tier:"prata",  val:s=>s.best, goal:14 },
  { id:"st30",   emoji:"👑", title:"Mês imbatível",        desc:"30 dias seguidos",                  tier:"ouro",   val:s=>s.best, goal:30 },
  { id:"abs500", emoji:"💪", title:"Abdômen em obras",     desc:"500 abdominais no total",           tier:"bronze", val:_tot("abs"), goal:500 },
  { id:"abs2k",  emoji:"💪", title:"Abdômen de aço",       desc:"2.000 abdominais no total",         tier:"prata",  val:_tot("abs"), goal:2000 },
  { id:"abs5k",  emoji:"💪", title:"Tanquinho lendário",   desc:"5.000 abdominais no total",         tier:"ouro",   val:_tot("abs"), goal:5000 },
  { id:"fl250",  emoji:"🏋️", title:"Peito aberto",         desc:"250 flexões no total",              tier:"bronze", val:_tot("flex"), goal:250 },
  { id:"fl1k",   emoji:"🏋️", title:"Braço de ferro",       desc:"1.000 flexões no total",            tier:"prata",  val:_tot("flex"), goal:1000 },
  { id:"fl25k",  emoji:"🏋️", title:"Mestre das flexões",   desc:"2.500 flexões no total",            tier:"ouro",   val:_tot("flex"), goal:2500 },
  { id:"ag500",  emoji:"🦵", title:"Pernas firmes",        desc:"500 agachamentos no total",         tier:"bronze", val:_tot("agach"), goal:500 },
  { id:"ag2k",   emoji:"🦵", title:"Coxas de atleta",      desc:"2.000 agachamentos no total",       tier:"prata",  val:_tot("agach"), goal:2000 },
  { id:"ag5k",   emoji:"🦵", title:"Titã dos agachamentos",desc:"5.000 agachamentos no total",       tier:"ouro",   val:_tot("agach"), goal:5000 },
  { id:"km10",   emoji:"👟", title:"Primeiros 10 km",      desc:"10 km acumulados",                  tier:"bronze", val:_tot("corrida"), goal:10 },
  { id:"km50",   emoji:"🏃", title:"Maratonista em treino",desc:"50 km acumulados",                  tier:"prata",  val:_tot("corrida"), goal:50 },
  { id:"km150",  emoji:"🌍", title:"Volta ao mundo",       desc:"150 km acumulados",                 tier:"ouro",   val:_tot("corrida"), goal:150 },
  { id:"d100abs",emoji:"💯", title:"Centena de abdominais",desc:"100 abdominais em um único dia",    tier:"prata",  val:_day("abs"), goal:100 },
  { id:"d100fl", emoji:"💯", title:"Centena de flexões",   desc:"100 flexões em um único dia",       tier:"ouro",   val:_day("flex"), goal:100 },
  { id:"d100ag", emoji:"💯", title:"Centena de agachamentos",desc:"100 agachamentos em um único dia",tier:"prata",  val:_day("agach"), goal:100 },
  { id:"d5km",   emoji:"🎽", title:"5 km de uma vez",      desc:"5 km em um único dia",              tier:"prata",  val:_day("corrida"), goal:5 },
  { id:"d10km",  emoji:"🏅", title:"10 km de uma vez",     desc:"10 km em um único dia",             tier:"ouro",   val:_day("corrida"), goal:10 },
  { id:"full1",  emoji:"✅", title:"Dia completo",         desc:"Os 4 exercícios base no mesmo dia", tier:"bronze", val:s=>s.fullDays, goal:1 },
  { id:"full7",  emoji:"🎯", title:"Atleta completo",      desc:"7 dias completos (4 exercícios)",   tier:"prata",  val:s=>s.fullDays, goal:7 },
  { id:"pr1",    emoji:"📈", title:"Superação",            desc:"Bater um recorde pessoal",          tier:"bronze", val:s=>s.prs, goal:1 },
  { id:"pr10",   emoji:"🚀", title:"Máquina de recordes",  desc:"Bater 10 recordes pessoais",        tier:"ouro",   val:s=>s.prs, goal:10 },
];
const SAUDE_TIER = { bronze:{c:"#b0703a",label:"Bronze"}, prata:{c:"#8fa3b5",label:"Prata"}, ouro:{c:"#d4a80a",label:"Ouro"} };

function saudeCompute(logs) {
  const dates = Object.keys(logs).filter(k=>saudeDayHas(logs[k])).sort();
  const base = ["abs","flex","agach","corrida"];
  const s = { tot:{}, maxDay:{}, exDays:{}, days:0, best:0, fullDays:0, prs:0 };
  const unlocked = {};
  let run = 0, prev = null;
  for (const d of dates) {
    s.days++;
    run = (prev && saudeAdd(prev,1)===d) ? run+1 : 1; prev = d;
    s.best = Math.max(s.best, run);
    let full = true;
    for (const id of base) {
      const v = logs[d][id]?.v || 0;
      if (v > 0) {
        if ((s.exDays[id]||0) >= 3 && v > (s.maxDay[id]||0)) s.prs++;
        s.exDays[id] = (s.exDays[id]||0)+1;
        s.tot[id] = (s.tot[id]||0)+v;
        s.maxDay[id] = Math.max(s.maxDay[id]||0, v);
      } else full = false;
    }
    if (full) s.fullDays++;
    for (const a of SAUDE_ACH) if (!unlocked[a.id] && a.val(s) >= a.goal) unlocked[a.id] = d;
  }
  return { state:s, unlocked };
}

function SaudeBars({ data, color, unit }) {
  // data: [{k, v}] — barras diárias + linha de média móvel de 7 dias
  const W = 620, H = 190, pl = 34, pb = 22, pt = 12, pr = 8;
  const max = Math.max(1, ...data.map(d=>d.v));
  const bw = (W-pl-pr)/data.length;
  const y = (v) => pt + (H-pt-pb) * (1 - v/max);
  const avg = data.map((_,i)=>{ const sl = data.slice(Math.max(0,i-6), i+1); return sl.reduce((a,b)=>a+b.v,0)/sl.length; });
  const best = Math.max(...data.map(d=>d.v));
  return (
    <svg viewBox={`0 0 ${W} ${H}`} style={{width:"100%",height:"auto",display:"block"}}>
      {[0,0.5,1].map(f=>(
        <g key={f}>
          <line x1={pl} x2={W-pr} y1={y(max*f)} y2={y(max*f)} stroke="var(--border)" strokeWidth="1" strokeDasharray={f?"3 4":"0"}/>
          <text x={pl-6} y={y(max*f)+4} fontSize="10" fill="var(--text-3)" textAnchor="end">{saudeFmt(Math.round(max*f*10)/10)}</text>
        </g>
      ))}
      {data.map((d,i)=>(
        <g key={d.k}>
          {d.v>0 && <rect x={pl+i*bw+1.5} y={y(d.v)} width={Math.max(2,bw-3)} height={H-pb-y(d.v)} rx="3" fill={color} opacity={d.v===best?1:0.55}><title>{saudeLabel(d.k)}: {saudeFmt(d.v)} {unit}</title></rect>}
          {i%Math.ceil(data.length/6)===0 && <text x={pl+i*bw+bw/2} y={H-6} fontSize="10" fill="var(--text-3)" textAnchor="middle">{saudeLabel(d.k)}</text>}
        </g>
      ))}
      <polyline fill="none" stroke="var(--text-1)" strokeWidth="1.8" strokeLinejoin="round" opacity="0.7"
        points={avg.map((v,i)=>`${pl+i*bw+bw/2},${y(v)}`).join(" ")}/>
    </svg>
  );
}

// ─── RAIO X: peso, IMC e peso ideal (dentro de saude_v1 → body:{height, weights:[{k,v}]}) ───
const RX_DEFAULT_H = 1.79;
const rxParse = (s) => { const n = parseFloat(String(s||"").trim().replace(",",".")); return isNaN(n) ? null : n; };
const rxImc = (kg, h) => kg / (h*h);
const rxClass = (imc) =>
  imc < 18.5 ? { t:"Abaixo do peso",   c:"#d4980a" } :
  imc < 25   ? { t:"Peso normal",      c:"#18a870" } :
  imc < 30   ? { t:"Sobrepeso",        c:"#d07030" } :
  imc < 35   ? { t:"Obesidade grau I", c:"#d95050" } :
  imc < 40   ? { t:"Obesidade grau II",c:"#c03030" } :
               { t:"Obesidade grau III",c:"#9b1c1c" };

function SaudeRaioX({ store, setStore, chip, card }) {
  const body = store?.body || {};
  const h = body.height || RX_DEFAULT_H;
  const weights = useMemo(() => [...(body.weights||[])].sort((a,b)=>a.k<b.k?-1:1), [body.weights]);
  const today = saudeKey(new Date());
  const [date, setDate] = useState(today);
  const [wIn, setWIn] = useState("");
  const [hIn, setHIn] = useState(String(h).replace(".",","));
  const [editH, setEditH] = useState(false);

  const last = weights[weights.length-1];
  const prev = weights[weights.length-2];
  const first = weights[0];
  const lo = 18.5*h*h, hi = 24.9*h*h, ideal = 22*h*h;

  const patchBody = (fn) => setStore(p => {
    const b = { height:h, weights:[], ...((p||{}).body||{}) };
    return { ...(p||{}), exercises:(p||{}).exercises, logs:(p||{}).logs||{}, body: fn(b) };
  });
  const saveWeight = () => {
    const v = rxParse(wIn);
    if (v===null || v<20 || v>400) return;
    patchBody(b => ({ ...b, weights: [...b.weights.filter(x=>x.k!==date), { k:date, v:Math.round(v*10)/10 }] }));
    setWIn("");
  };
  const delWeight = (k) => patchBody(b => ({ ...b, weights: b.weights.filter(x=>x.k!==k) }));
  const saveHeight = () => {
    let v = rxParse(hIn); if (v===null) return;
    if (v > 3) v = v/100;
    if (v < 1 || v > 2.5) return;
    patchBody(b => ({ ...b, height: Math.round(v*100)/100 }));
    setEditH(false);
  };

  const imc = last ? rxImc(last.v, h) : null;
  const cls = imc ? rxClass(imc) : null;
  const toTarget = last ? last.v - ideal : null;
  const toBand = !last ? null : last.v > hi ? last.v - hi : last.v < lo ? last.v - lo : 0;

  // barra do IMC (15 → 40)
  const gMin = 15, gMax = 40, pos = imc ? Math.min(100, Math.max(0, (imc-gMin)/(gMax-gMin)*100)) : null;
  const seg = (a,b,c) => ({ left:`${(a-gMin)/(gMax-gMin)*100}%`, width:`${(b-a)/(gMax-gMin)*100}%`, background:c });

  const chart = () => {
    const pts = weights.slice(-60);
    if (pts.length < 2) return <div style={{fontSize:12.5,color:"var(--text-3)",textAlign:"center",padding:"18px 0"}}>Registre pelo menos 2 pesagens para ver a evolução.</div>;
    const W=620,H=210,pl=40,pr=10,pt=12,pb=24;
    const vmin = Math.min(lo, ...pts.map(p=>p.v)) - 2, vmax = Math.max(hi, ...pts.map(p=>p.v)) + 2;
    const t0 = saudeDate(pts[0].k).getTime(), t1 = saudeDate(pts[pts.length-1].k).getTime() || t0+1;
    const x = (k) => pl + (t1===t0 ? 0.5 : (saudeDate(k).getTime()-t0)/(t1-t0)) * (W-pl-pr);
    const y = (v) => pt + (H-pt-pb) * (1 - (v-vmin)/(vmax-vmin));
    return (
      <svg viewBox={`0 0 ${W} ${H}`} style={{width:"100%",height:"auto",display:"block"}}>
        <rect x={pl} y={y(hi)} width={W-pl-pr} height={y(lo)-y(hi)} fill="#18a870" opacity="0.14"/>
        <text x={W-pr-4} y={y(hi)+12} fontSize="10" fill="#18a870" textAnchor="end">faixa saudável ({saudeFmt(Math.round(lo*10)/10)}–{saudeFmt(Math.round(hi*10)/10)} kg)</text>
        {[vmin,(vmin+vmax)/2,vmax].map((v,i)=>(
          <g key={i}><line x1={pl} x2={W-pr} y1={y(v)} y2={y(v)} stroke="var(--border)" strokeDasharray="3 4"/>
          <text x={pl-6} y={y(v)+4} fontSize="10" fill="var(--text-3)" textAnchor="end">{saudeFmt(Math.round(v))}</text></g>
        ))}
        <line x1={pl} x2={W-pr} y1={y(ideal)} y2={y(ideal)} stroke="#18a870" strokeWidth="1.4" strokeDasharray="6 4"/>
        <polyline fill="none" stroke="var(--accent)" strokeWidth="2.4" strokeLinejoin="round" points={pts.map(p=>`${x(p.k)},${y(p.v)}`).join(" ")}/>
        {pts.map(p=>(<circle key={p.k} cx={x(p.k)} cy={y(p.v)} r="3.8" fill="var(--accent)"><title>{saudeLabel(p.k)}: {saudeFmt(p.v)} kg</title></circle>))}
        <text x={x(pts[0].k)} y={H-6} fontSize="10" fill="var(--text-3)" textAnchor="start">{saudeLabel(pts[0].k)}</text>
        <text x={x(pts[pts.length-1].k)} y={H-6} fontSize="10" fill="var(--text-3)" textAnchor="end">{saudeLabel(pts[pts.length-1].k)}</text>
      </svg>
    );
  };

  const stat = (label, val, sub, color) => (
    <div style={{...card,padding:14,textAlign:"center"}}>
      <div style={{fontSize:22,fontWeight:800,color:color||"var(--text-1)"}}>{val}</div>
      <div style={{fontSize:11.5,color:"var(--text-3)",marginTop:2}}>{label}</div>
      {sub && <div style={{fontSize:11,color:"var(--text-3)",marginTop:2}}>{sub}</div>}
    </div>
  );
  const sgn = (n) => `${n>0?"+":""}${saudeFmt(Math.round(n*10)/10)}`;

  return (
    <div style={{display:"grid",gap:14}}>
      <div style={card}>
        <div style={{fontWeight:800,fontSize:15,marginBottom:10}}>⚖️ Nova pesagem</div>
        <div style={{display:"flex",gap:10,flexWrap:"wrap",alignItems:"center"}}>
          <input value={wIn} onChange={e=>setWIn(e.target.value)} inputMode="decimal" placeholder="Peso em kg (ex: 82,5)"
            onKeyDown={e=>{ if(e.key==="Enter") saveWeight(); }} style={{...inp,flex:1,minWidth:150,width:"auto"}}/>
          <input type="date" value={date} max={today} onChange={e=>setDate(e.target.value||today)} style={{...inp,width:160}}/>
          <button onClick={saveWeight} style={btn("var(--green)")}>Salvar peso</button>
        </div>
        <div style={{fontSize:11.5,color:"var(--text-3)",marginTop:8,display:"flex",alignItems:"center",gap:8,flexWrap:"wrap"}}>
          {!editH ? <>Altura: <b>{saudeFmt(h*100)} cm</b> <button onClick={()=>setEditH(true)} style={{...chip(false),padding:"2px 10px",fontSize:11}}>alterar</button></>
          : <>Altura (m ou cm): <input value={hIn} onChange={e=>setHIn(e.target.value)} style={{...inp,width:90,padding:"4px 8px"}}/> <button onClick={saveHeight} style={{...chip(true),padding:"3px 10px",fontSize:11}}>ok</button></>}
          <span>· Uma pesagem por dia (salvar de novo na mesma data corrige).</span>
        </div>
      </div>

      {last ? (<>
        <div style={{...card,textAlign:"center"}}>
          <div style={{fontSize:12,color:"var(--text-3)",fontWeight:700,letterSpacing:1}}>SEU IMC</div>
          <div style={{fontSize:46,fontWeight:800,color:cls.c,lineHeight:1.1}}>{saudeFmt(Math.round(imc*10)/10)}</div>
          <div style={{fontSize:15,fontWeight:800,color:cls.c}}>{cls.t}</div>
          <div style={{position:"relative",height:14,borderRadius:8,overflow:"hidden",marginTop:16,background:"var(--bg-input)"}}>
            {[[15,18.5,"#d4980a"],[18.5,25,"#18a870"],[25,30,"#d07030"],[30,35,"#d95050"],[35,40,"#9b1c1c"]].map(([a,b,c])=>(
              <div key={a} style={{position:"absolute",top:0,bottom:0,opacity:0.85,...seg(a,b,c)}}/>))}
          </div>
          <div style={{position:"relative",height:14}}>
            <div style={{position:"absolute",left:`${pos}%`,transform:"translateX(-50%)",fontSize:14,lineHeight:1}}>▲</div>
          </div>
          <div style={{display:"flex",justifyContent:"space-between",fontSize:10.5,color:"var(--text-3)"}}><span>15</span><span>18,5</span><span>25</span><span>30</span><span>35</span><span>40</span></div>
        </div>

        <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(150px,1fr))",gap:10}}>
          {stat("peso atual", `${saudeFmt(last.v)} kg`, saudeLabel(last.k))}
          {stat("vs pesagem anterior", prev?`${sgn(last.v-prev.v)} kg`:"—", prev?saudeLabel(prev.k):"", prev?(last.v-prev.v<=0?"var(--green)":"var(--red)"):undefined)}
          {stat("desde a primeira", weights.length>1?`${sgn(last.v-first.v)} kg`:"—", weights.length>1?saudeLabel(first.k):"")}
          {stat("faixa saudável (IMC 18,5–24,9)", `${saudeFmt(Math.round(lo*10)/10)}–${saudeFmt(Math.round(hi*10)/10)} kg`)}
          {stat("peso ideal (IMC 22)", `${saudeFmt(Math.round(ideal*10)/10)} kg`,
            toTarget===null?"":Math.abs(toTarget)<0.5?"você está nele 🎯":toTarget>0?`faltam ${saudeFmt(Math.round(toTarget*10)/10)} kg para baixar`:`faltam ${saudeFmt(Math.round(-toTarget*10)/10)} kg para subir`)}
          {stat("para entrar na faixa", toBand===0?"Dentro ✔":`${sgn(-toBand)} kg`, toBand===0?"":toBand>0?"para chegar ao limite superior":"para chegar ao limite inferior", toBand===0?"var(--green)":undefined)}
        </div>

        <div style={card}>
          <div style={{fontWeight:800,fontSize:15,marginBottom:8}}>📉 Evolução do peso</div>
          {chart()}
          <div style={{fontSize:11,color:"var(--text-3)",marginTop:6}}>Faixa verde = peso saudável para {saudeFmt(h*100)} cm · linha tracejada = alvo IMC 22</div>
        </div>

        <div style={card}>
          <div style={{fontWeight:800,fontSize:15,marginBottom:8}}>🗂 Histórico</div>
          <div style={{display:"grid",gap:6}}>
            {[...weights].reverse().slice(0,30).map((w,i,arr)=>{
              const older = arr[i+1];
              return (
                <div key={w.k} style={{display:"flex",alignItems:"center",gap:10,fontSize:13.5,padding:"6px 0",borderBottom:"1px solid var(--border-2)"}}>
                  <span style={{width:70,color:"var(--text-3)"}}>{saudeLabel(w.k)}</span>
                  <b style={{width:80}}>{saudeFmt(w.v)} kg</b>
                  <span style={{width:90,color:"var(--text-3)"}}>IMC {saudeFmt(Math.round(rxImc(w.v,h)*10)/10)}</span>
                  {older && <span style={{color:w.v-older.v<=0?"var(--green)":"var(--red)",fontWeight:700}}>{sgn(w.v-older.v)}</span>}
                  <button onClick={()=>delWeight(w.k)} title="Apagar" style={{marginLeft:"auto",background:"none",border:"none",color:"var(--text-3)",cursor:"pointer"}}>✕</button>
                </div>
              );
            })}
          </div>
        </div>
      </>) : (
        <div style={{...card,textAlign:"center",color:"var(--text-3)",fontSize:14}}>
          Registre seu primeiro peso acima e o Raio X calcula IMC, faixa saudável e peso ideal para {saudeFmt(h*100)} cm.
          <div style={{marginTop:10,fontSize:12.5}}>Para {saudeFmt(h*100)} cm: faixa saudável <b>{saudeFmt(Math.round(lo*10)/10)}–{saudeFmt(Math.round(hi*10)/10)} kg</b> · alvo IMC 22 = <b>{saudeFmt(Math.round(ideal*10)/10)} kg</b></div>
        </div>
      )}
      <div style={{fontSize:11,color:"var(--text-3)",textAlign:"center"}}>IMC é uma referência populacional (OMS) e não distingue massa muscular de gordura — como você treina, use junto com medidas e como se sente.</div>
    </div>
  );
}

function SaudePage() {
  const [store, setStore, synced] = useKV("saude_v1", { exercises: SAUDE_DEFAULT_EX, logs: {} });
  const exercises = (store?.exercises?.length ? store.exercises : SAUDE_DEFAULT_EX);
  const logs = store?.logs || {};
  const today = saudeKey(new Date());
  const [tab, setTab] = useState("hoje");
  const [date, setDate] = useState(today);
  const [draft, setDraft] = useState({});
  const [flash, setFlash] = useState(false);
  const [modal, setModal] = useState(false);
  const [form, setForm] = useState({ label:"", emoji:"⭐", unit:"reps" });
  const [statEx, setStatEx] = useState("abs");
  const [range, setRange] = useState(30);
  const [month, setMonth] = useState(() => { const d = new Date(); return { y:d.getFullYear(), m:d.getMonth() }; });

  // rascunho do dia selecionado (só reinicia ao trocar de data — não briga com o polling)
  useEffect(() => {
    const day = logs[date] || {};
    const d = {};
    exercises.forEach(e => { const en = day[e.id]; d[e.id] = en ? (en.note && /x/.test(en.note) ? en.note : saudeFmt(en.v)) : ""; });
    setDraft(d);
  }, [date, synced]);

  const streak = useMemo(() => saudeStreaks(logs, today), [logs, today]);
  const ach = useMemo(() => saudeCompute(logs), [logs]);
  const exColor = (e, i) => e.color || SAUDE_EXTRA_COLORS[i % SAUDE_EXTRA_COLORS.length];

  const prevOf = (exId) => {
    const ks = Object.keys(logs).filter(k => k < date && logs[k]?.[exId]?.v > 0).sort();
    const k = ks[ks.length-1];
    return k ? { k, v: logs[k][exId].v } : null;
  };

  const saveDay = () => {
    const day = {};
    for (const e of exercises) {
      const p = saudeParse(draft[e.id]);
      if (p && p.v > 0) day[e.id] = p.note ? { v:p.v, note:p.note } : { v:p.v };
    }
    setStore(prev => {
      const base = { exercises, logs: {}, ...(prev||{}) };
      const nl = { ...(base.logs||{}) };
      if (Object.keys(day).length) nl[date] = day; else delete nl[date];
      return { ...base, exercises, logs: nl };
    });
    setFlash(true); setTimeout(()=>setFlash(false), 1600);
  };

  const addExercise = () => {
    const label = form.label.trim();
    if (!label) return;
    const id = "x" + Date.now();
    setStore(prev => ({ ...(prev||{}), logs: (prev?.logs||{}), exercises: [...exercises, { id, label, emoji: form.emoji||"⭐", unit: form.unit.trim()||"reps" }] }));
    setForm({ label:"", emoji:"⭐", unit:"reps" }); setModal(false);
  };
  const delExercise = (id) => {
    if (!confirm("Remover este exercício da lista? Os registros antigos ficam guardados.")) return;
    setStore(prev => ({ ...(prev||{}), logs: (prev?.logs||{}), exercises: exercises.filter(e=>e.id!==id) }));
  };

  if (!synced && !Object.keys(logs).length) return <div style={{textAlign:"center",padding:"60px 0",color:"var(--text-3)",fontSize:14}}>Carregando treinos...</div>;

  const chip = (active, color="var(--accent)") => ({
    background: active ? color : "var(--bg-card)", color: active ? "#fff" : "var(--text-2)",
    border:`1px solid ${active?color:"var(--border)"}`, borderRadius:20, padding:"7px 14px", fontSize:13, fontWeight:700, cursor:"pointer", fontFamily:"inherit",
  });
  const card = { background:"var(--bg-card)", border:"1px solid var(--border)", borderRadius:16, padding:18 };
  const dayTitle = saudeDate(date).toLocaleDateString("pt-BR",{weekday:"long",day:"numeric",month:"long"});
  const unlockedCount = Object.keys(ach.unlocked).length;

  // ── Aba HOJE / editor do dia ──
  const renderDay = () => (
    <div style={{display:"grid",gap:14}}>
      <div style={{...card,display:"flex",alignItems:"center",justifyContent:"space-between",gap:10,flexWrap:"wrap"}}>
        <button onClick={()=>setDate(saudeAdd(date,-1))} style={chip(false)}>‹</button>
        <div style={{textAlign:"center",flex:1,minWidth:160}}>
          <div className="cap1" style={{fontWeight:800,fontSize:16,textTransform:"none"}}>{dayTitle}</div>
          <div style={{fontSize:12,color:"var(--text-3)"}}>{date===today?"Hoje":saudeDayHas(logs[date])?"Registrado":"Sem registro"}{saudeDayHas(logs[date])?" ✔":""}</div>
        </div>
        <button onClick={()=>setDate(saudeAdd(date,1))} disabled={date>=today} style={{...chip(false),opacity:date>=today?0.4:1}}>›</button>
        {date!==today && <button onClick={()=>setDate(today)} style={chip(true)}>Hoje</button>}
      </div>

      <div className="sau-cols">
      <div style={{...card,display:"grid",gap:12}}>
        {exercises.map((e,i)=>{
          const p = prevOf(e.id);
          const cur = saudeParse(draft[e.id]);
          const diff = p && cur ? cur.v - p.v : null;
          return (
            <div key={e.id} style={{display:"grid",gridTemplateColumns:"minmax(0,1fr) 120px",gap:10,alignItems:"center"}}>
              <div style={{minWidth:0}}>
                <div style={{fontWeight:700,fontSize:14}}>{e.emoji} {e.label} <span style={{fontWeight:500,color:"var(--text-3)",fontSize:12}}>({e.unit})</span>
                  {!e.base && <button onClick={()=>delExercise(e.id)} title="Remover" style={{background:"none",border:"none",color:"var(--text-3)",cursor:"pointer",marginLeft:6}}>✕</button>}
                </div>
                <div style={{fontSize:11.5,color:"var(--text-3)",marginTop:2}}>
                  {p ? <>último: {saudeFmt(p.v)} em {saudeLabel(p.k)}</> : "sem registro anterior"}
                  {diff!==null && <b style={{marginLeft:6,color:diff>=0?"var(--green)":"var(--red)"}}>{diff>=0?"+":""}{saudeFmt(diff)}</b>}
                </div>
              </div>
              <input value={draft[e.id]??""} inputMode="decimal" placeholder="ex: 90 ou 3x10"
                onChange={ev=>setDraft(d=>({...d,[e.id]:ev.target.value}))}
                style={{...inp,textAlign:"center",borderColor:cur?exColor(e,i):"var(--border)"}}/>
            </div>
          );
        })}
        <div style={{fontSize:11.5,color:"var(--text-3)"}}>Dica: digite <b>3x10</b> e o total (30) é calculado sozinho.</div>
        <div style={{display:"flex",gap:10,alignItems:"center",flexWrap:"wrap"}}>
          <button onClick={saveDay} style={{...btn("var(--green)"),flex:1,minWidth:160}}>{flash?"Salvo ✓":"Salvar dia"}</button>
          <button onClick={()=>setModal(true)} style={{...btn("var(--bg-sub)"),color:"var(--text-1)",border:"1px solid var(--border)"}}>+ Exercício</button>
        </div>
      </div>
      <SaudeAgua date={date} today={today} card={card}/>
      </div>
    </div>
  );

  // ── Aba CALENDÁRIO ──
  const renderCal = () => {
    const first = new Date(month.y, month.m, 1);
    const daysIn = new Date(month.y, month.m+1, 0).getDate();
    const cells = [...Array(first.getDay()).fill(null), ...Array.from({length:daysIn},(_,i)=>i+1)];
    const monthKeyPrefix = `${month.y}-${String(month.m+1).padStart(2,"0")}`;
    const doneCount = Object.keys(logs).filter(k=>k.startsWith(monthKeyPrefix)&&saudeDayHas(logs[k])).length;
    const nav = (n) => setMonth(({y,m}) => { const d = new Date(y, m+n, 1); return { y:d.getFullYear(), m:d.getMonth() }; });
    return (
      <div style={card}>
        <div style={{display:"flex",alignItems:"center",justifyContent:"space-between",marginBottom:12}}>
          <button onClick={()=>nav(-1)} style={chip(false)}>‹</button>
          <div style={{textAlign:"center"}}>
            <div className="cap1" style={{fontWeight:800,fontSize:16,textTransform:"none"}}>{first.toLocaleDateString("pt-BR",{month:"long",year:"numeric"})}</div>
            <div style={{fontSize:12,color:"var(--text-3)"}}>{doneCount} de {daysIn} dias com check</div>
          </div>
          <button onClick={()=>nav(1)} style={chip(false)}>›</button>
        </div>
        <div style={{display:"grid",gridTemplateColumns:"repeat(7,1fr)",gap:5}}>
          {["D","S","T","Q","Q","S","S"].map((w,i)=><div key={i} style={{textAlign:"center",fontSize:11,fontWeight:700,color:"var(--text-3)"}}>{w}</div>)}
          {cells.map((n,i)=>{
            if (!n) return <div key={i}/>;
            const k = `${monthKeyPrefix}-${String(n).padStart(2,"0")}`;
            const day = logs[k]; const has = saudeDayHas(day);
            const cnt = has ? Object.values(day).filter(e=>e?.v>0).length : 0;
            const full = has && ["abs","flex","agach","corrida"].every(id=>day[id]?.v>0);
            return (
              <button key={i} onClick={()=>{setDate(k);setTab("hoje");}} title={has?`${cnt} exercício(s)`:""}
                style={{aspectRatio:"1",borderRadius:10,cursor:"pointer",fontFamily:"inherit",fontSize:13,fontWeight:700,position:"relative",
                  background: has ? (full?"var(--green)":"rgba(24,168,112,0.28)") : "var(--bg-input)",
                  color: has ? (full?"#fff":"var(--text-1)") : "var(--text-3)",
                  border: k===today ? "2px solid var(--accent)" : "1px solid var(--border)",
                  opacity: k>today ? 0.45 : 1}}>
                {n}
                {has && <span style={{position:"absolute",right:3,bottom:1,fontSize:10}}>✔</span>}
              </button>
            );
          })}
        </div>
        <div style={{display:"flex",gap:14,marginTop:12,fontSize:11.5,color:"var(--text-3)",flexWrap:"wrap"}}>
          <span>▪ verde claro: treinou</span><span>▪ verde forte: dia completo (4 exercícios)</span><span>▪ contorno azul: hoje</span>
        </div>
      </div>
    );
  };

  // ── Aba ESTATÍSTICAS ──
  const renderStats = () => {
    const ex = exercises.find(e=>e.id===statEx) || exercises[0];
    const ei = exercises.indexOf(ex);
    const color = exColor(ex, ei);
    const series = Array.from({length:range},(_,i)=>{ const k = saudeAdd(today, -(range-1-i)); return { k, v: logs[k]?.[ex.id]?.v || 0 }; });
    const all = Object.keys(logs).filter(k=>logs[k]?.[ex.id]?.v>0).sort();
    const total = all.reduce((a,k)=>a+logs[k][ex.id].v,0);
    const bestK = all.reduce((b,k)=> (!b || logs[k][ex.id].v > logs[b][ex.id].v) ? k : b, null);
    const sum = (from,to) => Array.from({length:to-from+1},(_,i)=>logs[saudeAdd(today,-(from+i))]?.[ex.id]?.v||0).reduce((a,b)=>a+b,0);
    const w1 = sum(0,6), w0 = sum(7,13);
    const pct = w0>0 ? Math.round((w1-w0)/w0*100) : null;
    const first3 = all.slice(0,3), last3 = all.slice(-3);
    const avgOf = (ks) => ks.length ? ks.reduce((a,k)=>a+logs[k][ex.id].v,0)/ks.length : 0;
    const evo = (first3.length>=3 && avgOf(first3)>0) ? Math.round((avgOf(last3)-avgOf(first3))/avgOf(first3)*100) : null;
    const stat = (label, val, sub) => (
      <div style={{...card,padding:14,textAlign:"center"}}>
        <div style={{fontSize:22,fontWeight:800,color:"var(--text-1)"}}>{val}</div>
        <div style={{fontSize:11.5,color:"var(--text-3)",marginTop:2}}>{label}</div>
        {sub && <div style={{fontSize:11,color:"var(--text-3)",marginTop:2}}>{sub}</div>}
      </div>
    );
    return (
      <div style={{display:"grid",gap:14}}>
        <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(130px,1fr))",gap:10}}>
          {stat("🔥 sequência atual", `${streak.cur} dia${streak.cur===1?"":"s"}`)}
          {stat("🏆 melhor sequência", `${streak.best} dia${streak.best===1?"":"s"}`)}
          {stat("📆 dias treinados", streak.days)}
          {stat("🏅 conquistas", `${unlockedCount}/${SAUDE_ACH.length}`)}
        </div>
        <div style={{display:"flex",gap:8,flexWrap:"wrap"}}>
          {exercises.map((e,i)=><button key={e.id} onClick={()=>setStatEx(e.id)} style={chip(ex.id===e.id, exColor(e,i))}>{e.emoji} {e.label}</button>)}
        </div>
        <div style={card}>
          <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:10,flexWrap:"wrap",gap:8}}>
            <div style={{fontWeight:800,fontSize:15}}>{ex.emoji} {ex.label} — últimos {range} dias</div>
            <div style={{display:"flex",gap:6}}>{[7,30,90].map(r=><button key={r} onClick={()=>setRange(r)} style={{...chip(range===r),padding:"4px 10px",fontSize:12}}>{r}d</button>)}</div>
          </div>
          <SaudeBars data={series} color={color} unit={ex.unit}/>
          <div style={{fontSize:11,color:"var(--text-3)",marginTop:6}}>Barras = valor do dia · linha = média móvel de 7 dias</div>
        </div>
        <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(130px,1fr))",gap:10}}>
          {stat(`total (${ex.unit})`, saudeFmt(total))}
          {stat("média por treino", saudeFmt(avgOf(all)), `${all.length} dia(s)`)}
          {stat("melhor dia", bestK?saudeFmt(logs[bestK][ex.id].v):"—", bestK?saudeLabel(bestK):"")}
          {stat("7 dias vs 7 anteriores", pct===null?"—":`${pct>=0?"+":""}${pct}%`, `${saudeFmt(w1)} vs ${saudeFmt(w0)}`)}
          {stat("evolução (início → agora)", evo===null?"—":`${evo>=0?"+":""}${evo}%`, "3 primeiros vs 3 últimos")}
        </div>
      </div>
    );
  };

  // ── Aba CONQUISTAS ──
  const renderAch = () => (
    <div style={{display:"grid",gap:14}}>
      <div style={{...card,display:"flex",alignItems:"center",gap:14}}>
        <div style={{fontSize:34}}>🏅</div>
        <div style={{flex:1}}>
          <div style={{fontWeight:800,fontSize:16}}>{unlockedCount} de {SAUDE_ACH.length} conquistas</div>
          <div style={{height:8,background:"var(--bg-input)",borderRadius:6,marginTop:6,overflow:"hidden"}}>
            <div style={{width:`${unlockedCount/SAUDE_ACH.length*100}%`,height:"100%",background:"var(--green)"}}/>
          </div>
        </div>
      </div>
      <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fill,minmax(210px,1fr))",gap:12}}>
        {[...SAUDE_ACH].sort((a,b)=>(ach.unlocked[b.id]?1:0)-(ach.unlocked[a.id]?1:0)).map(a=>{
          const got = ach.unlocked[a.id]; const t = SAUDE_TIER[a.tier];
          const cur = Math.min(a.val(ach.state), a.goal);
          return (
            <div key={a.id} style={{...card,padding:14,opacity:got?1:0.6,borderColor:got?t.c:"var(--border)",borderWidth:got?2:1,position:"relative"}}>
              <div style={{display:"flex",alignItems:"center",gap:10}}>
                <div style={{width:46,height:46,borderRadius:"50%",display:"flex",alignItems:"center",justifyContent:"center",fontSize:24,
                  background:got?t.c:"var(--bg-input)",filter:got?"none":"grayscale(1)"}}>{got?a.emoji:"🔒"}</div>
                <div style={{minWidth:0}}>
                  <div style={{fontWeight:800,fontSize:13.5,lineHeight:1.2}}>{a.title}</div>
                  <div style={{fontSize:10.5,fontWeight:800,letterSpacing:0.8,color:t.c,marginTop:2}}>{t.label.toUpperCase()}</div>
                </div>
              </div>
              <div style={{fontSize:12,color:"var(--text-3)",marginTop:8}}>{a.desc}</div>
              {got
                ? <div style={{fontSize:11.5,color:"var(--green)",fontWeight:700,marginTop:6}}>Desbloqueada em {saudeLabel(got)}</div>
                : <div style={{marginTop:8}}>
                    <div style={{height:5,background:"var(--bg-input)",borderRadius:4,overflow:"hidden"}}><div style={{width:`${cur/a.goal*100}%`,height:"100%",background:t.c}}/></div>
                    <div style={{fontSize:11,color:"var(--text-3)",marginTop:3}}>{saudeFmt(cur)} / {saudeFmt(a.goal)}</div>
                  </div>}
            </div>
          );
        })}
      </div>
    </div>
  );

  return (
    <div style={{maxWidth:900,margin:"0 auto"}}>
      <div style={{display:"flex",gap:8,marginBottom:16,flexWrap:"wrap"}}>
        {[["hoje","📝 Registrar"],["cal","📅 Calendário"],["stats","📊 Estatísticas"],["ach","🏅 Conquistas"],["rx","🩻 Raio X"]].map(([k,l])=>(
          <button key={k} onClick={()=>setTab(k)} style={chip(tab===k)}>{l}</button>
        ))}
        <div style={{marginLeft:"auto",fontSize:13,fontWeight:700,color:"var(--text-2)",alignSelf:"center"}}>🔥 {streak.cur} dia{streak.cur===1?"":"s"} seguidos</div>
      </div>
      {tab==="hoje" && renderDay()}
      {tab==="cal" && renderCal()}
      {tab==="stats" && renderStats()}
      {tab==="ach" && renderAch()}
      {tab==="rx" && <SaudeRaioX store={store} setStore={setStore} chip={chip} card={card}/>}

      {modal && (
        <Modal title="Novo exercício" onClose={()=>setModal(false)}>
          <div style={{display:"flex",flexDirection:"column",gap:12}}>
            <input style={inp} placeholder="Nome (ex: Prancha, Barra fixa)" value={form.label} onChange={e=>setForm({...form,label:e.target.value})}/>
            <div style={{display:"flex",gap:10}}>
              <input style={{...inp,width:80,textAlign:"center"}} placeholder="😀" value={form.emoji} onChange={e=>setForm({...form,emoji:e.target.value})}/>
              <input style={inp} placeholder="Unidade (reps, min, km...)" value={form.unit} onChange={e=>setForm({...form,unit:e.target.value})}/>
            </div>
            <button onClick={addExercise} style={btn()}>Adicionar</button>
          </div>
        </Modal>
      )}
    </div>
  );
}

function SaudeCard({ onClick }) {
  const [store] = useKV("saude_v1", { exercises: SAUDE_DEFAULT_EX, logs: {} });
  const logs = store?.logs || {};
  const today = saudeKey(new Date());
  const st = saudeStreaks(logs, today);
  const done = saudeDayHas(logs[today]);
  const [water] = useKV("saude_agua_v1", {});
  const waterMl = aguaTotal(water?.[today]);
  return (
    <div onClick={onClick} style={{...homeCardStyle("#8a1c3a"), height:"100%"}}>
      <CardHeader icon="heart" label="Saúde"/>
      <div style={{display:"flex",justifyContent:"space-between",alignItems:"flex-end",gap:8}}>
        <div>
          <div style={{fontSize:36,fontWeight:800,lineHeight:1}}>🔥 {st.cur}</div>
          <div style={{fontSize:12,color:"rgba(255,255,255,0.8)",marginTop:4}}>dia{st.cur===1?"":"s"} seguido{st.cur===1?"":"s"}</div>
        </div>
        <div style={{textAlign:"right"}}>
          <div style={{fontSize:22,lineHeight:1}}>💧</div>
          <div style={{fontSize:15,fontWeight:800,marginTop:2}}>{aguaFmt(waterMl)}</div>
          <div style={{fontSize:10.5,color:"rgba(255,255,255,0.75)"}}>hoje</div>
        </div>
      </div>
      <CardFooter><span>{done?"✔ treino de hoje feito":"Hoje: ainda sem registro"}</span></CardFooter>
    </div>
  );
}

// ─── HOME DASHBOARD (v4 design) ────────────────────────────────────────────────
function homeCardStyle(color) {
  return {
    backgroundColor:color,
    backgroundImage:`linear-gradient(160deg, rgba(255,255,255,0.16), rgba(255,255,255,0) 46%), linear-gradient(160deg, color-mix(in srgb, ${color} 90%, #fff), color-mix(in srgb, ${color} 84%, #000))`,
    boxShadow:"0 1px 0 rgba(255,255,255,0.2) inset, 0 10px 24px -14px rgba(10,25,45,0.55)",
    borderRadius:20, padding:20, color:"#fff", position:"relative",
    display:"flex", flexDirection:"column", cursor:"pointer", overflow:"hidden", minHeight:170,
  };
}
function CardHeader({ icon, label }) {
  return (
    <div style={{display:"flex",alignItems:"center",gap:8,marginBottom:14}}>
      {icon && <Icon path={I[icon]} size={18} color="rgba(255,255,255,0.9)"/>}
      <span style={{fontSize:11,fontWeight:800,letterSpacing:1.2,color:"rgba(255,255,255,0.85)"}}>{label.toUpperCase()}</span>
    </div>
  );
}
// Mede o espaço útil do tile para adaptar o conteúdo (1x1 mostra menos que 2x2)
function useCardBox() {
  const ref = useRef(null);
  const [box, setBox] = useState({ w: 999, h: 999 });
  useEffect(() => {
    const el = ref.current; if (!el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(([e]) => setBox({ w: e.contentRect.width, h: e.contentRect.height }));
    ro.observe(el); return () => ro.disconnect();
  }, []);
  return [ref, box];
}

function CardFooter({ children }) {
  return (
    <div style={{marginTop:"auto",paddingTop:12,borderTop:"1px solid rgba(255,255,255,0.18)",
      fontSize:11.5,color:"rgba(255,255,255,0.8)",display:"flex",alignItems:"center",justifyContent:"space-between",gap:6}}>
      {children}
    </div>
  );
}

function DiarioCard({ onClick }) {
  const [entries] = useKV("diary_v1", []);
  const last = entries[0];
  const lastLabel = last ? new Date(last.date).toLocaleDateString("pt-BR",{day:"2-digit",month:"2-digit"})+", "+new Date(last.date).toLocaleTimeString("pt-BR",{hour:"2-digit",minute:"2-digit"}) : "Nenhum registro";
  return (
    <div onClick={onClick} style={{...homeCardStyle("var(--tile-diary)"), height:"100%"}}>
      <CardHeader icon="book" label="Diário"/>
      <div style={{fontWeight:800,fontSize:19,marginBottom:8,marginTop:6,lineHeight:1.2}}>Momento de foco</div>
      <div style={{fontSize:12.5,lineHeight:1.6,color:"rgba(255,255,255,0.85)"}}>
        Comece o dia registrando ideias, aprendizados e prioridades. Pequenos passos constroem grandes resultados.
      </div>
      <CardFooter>
        <span style={{display:"flex",alignItems:"center",gap:6}}><Icon path={I.edit} size={12}/> Última edição</span>
        <span>{lastLabel}</span>
      </CardFooter>
    </div>
  );
}

function LembretesCard({ onClick }) {
  const [entries] = useKV("reminders_v1", []);
  const pending = entries.filter(e=>!e.done).length;
  return (
    <div onClick={onClick} style={{...homeCardStyle("var(--yellow)"), height:"100%"}}>
      <CardHeader icon="bell" label="Lembretes"/>
      <div style={{display:"flex",justifyContent:"center",margin:"6px 0 18px"}}><Icon path={I.bell} size={40} color="rgba(255,255,255,0.85)"/></div>
      <div style={{fontSize:36,fontWeight:800,lineHeight:1}}>{pending}</div>
      <div style={{fontSize:12,color:"rgba(255,255,255,0.8)",marginTop:4}}>pendentes</div>
    </div>
  );
}

function TarefasCard({ onClick }) {
  const [tasks] = useKV("tasks_v1", []);
  const getStatus = t => t.status || (t.done?"done":"todo");
  const nowTasks = tasks.filter(t=>getStatus(t)==="now");
  const todayCount = tasks.filter(t=>getStatus(t)==="today").length;
  const doingCount = tasks.filter(t=>getStatus(t)==="doing").length;
  const todoCount = tasks.filter(t=>getStatus(t)==="todo").length;
  const [boxRef, box] = useCardBox();
  const rows = Math.max(1, Math.min(3, Math.floor((box.h - 92) / 41)));
  const narrow = box.w < 200;
  return (
    <div ref={boxRef} onClick={onClick} style={{...homeCardStyle("#7c3aed"), height:"100%"}}>
      <CardHeader icon="checkSq" label={narrow ? "Tarefas" : "Tarefas · Para agora"}/>
      {nowTasks.length>0 ? (
        <div style={{display:"flex",flexDirection:"column",gap:7}}>
          {nowTasks.slice(0,rows).map(t=>(
            <div key={t.id} style={{display:"flex",alignItems:"center",gap:9,fontSize:13,fontWeight:600,background:"rgba(255,255,255,0.12)",borderRadius:10,padding:"8px 10px"}}>
              <i style={{width:8,height:8,borderRadius:"50%",background:"#ffd37a",flex:"none"}}/>
              <span style={{overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>{t.text}</span>
            </div>
          ))}
          {nowTasks.length>rows && rows>1 && <div style={{fontSize:11,color:"rgba(255,255,255,0.7)",paddingLeft:4}}>+{nowTasks.length-rows} outra{nowTasks.length-rows===1?"":"s"}</div>}
        </div>
      ) : (
        <div style={{fontSize:13,color:"rgba(255,255,255,0.75)"}}>Nada em “Para agora”.</div>
      )}
      <div style={{display:"flex",gap:8,marginTop:"auto"}}>
        {[[todayCount,"hoje"],[doingCount,narrow?"andam.":"em andamento"],[todoCount,narrow?"pend.":"pendentes"]].map(([n,l])=>(
          <div key={l} style={{flex:1,background:"rgba(255,255,255,0.12)",borderRadius:10,padding:"8px 9px"}}>
            <div style={{fontSize:20,fontWeight:800,lineHeight:1.1}}>{n}</div>
            <div style={{fontSize:10,color:"rgba(255,255,255,0.8)"}}>{l}</div>
          </div>
        ))}
      </div>
    </div>
  );
}

function RascunhosCard({ onClick }) {
  const [items] = useKV("rascunhos_v1", []);
  const withImg = items.filter(i=>i.hasImage);
  return (
    <div onClick={onClick} style={{...homeCardStyle("#0a3a3a"), height:"100%"}}>
      <CardHeader icon="bulb" label="Rascunho, Imagens & Ideias"/>
      <div style={{display:"flex",gap:28,marginTop:"auto"}}>
        <div><div style={{fontSize:34,fontWeight:800,lineHeight:1,letterSpacing:-1}}>{items.length-withImg.length}</div><div style={{fontSize:12,color:"rgba(255,255,255,0.78)",marginTop:4}}>rascunhos e ideias</div></div>
        <div><div style={{fontSize:34,fontWeight:800,lineHeight:1,letterSpacing:-1}}>{withImg.length}</div><div style={{fontSize:12,color:"rgba(255,255,255,0.78)",marginTop:4}}>imagens</div></div>
      </div>
    </div>
  );
}

function ListasCard({ onClick }) {
  const [lists] = useKV("lists_v1", []);
  const first = lists[0];
  const items = (first?.items||[]).slice(0,3);
  return (
    <div onClick={onClick} style={{...homeCardStyle("var(--tile-lists)"), height:"100%"}}>
      <CardHeader icon="list" label="Listas"/>
      {items.length>0 ? (
        <div style={{display:"flex",flexDirection:"column",gap:9,marginTop:4}}>
          {items.map(it=>(
            <div key={it.id} style={{display:"flex",alignItems:"center",gap:8,fontSize:12.5}}>
              <div style={{width:16,height:16,borderRadius:5,border:"1.5px solid rgba(255,255,255,0.7)",
                background: it.done?"rgba(255,255,255,0.9)":"transparent",display:"flex",alignItems:"center",justifyContent:"center",flexShrink:0}}>
                {it.done && <Icon path={I.check} size={11} color="var(--tile-lists)"/>}
              </div>
              <span style={{textDecoration:it.done?"line-through":"none",opacity:it.done?0.7:1}}>{it.text}</span>
            </div>
          ))}
        </div>
      ) : (
        <div style={{fontSize:12,color:"rgba(255,255,255,0.7)",marginTop:4}}>Nenhuma lista ainda</div>
      )}
    </div>
  );
}

function DocumentosCard({ onClick }) {
  const [docs] = useKV("docs_v1", []);
  const parseBr = (s) => { // "DD/MM/YYYY, HH:MM:SS" -> Date
    const m = String(s).match(/(\d{2})\/(\d{2})\/(\d{4})/);
    return m ? new Date(+m[3], +m[2]-1, +m[1]) : null;
  };
  const weekAgo = Date.now() - 7*86400000;
  const recent = docs.filter(d=>{ const dt = parseBr(d.date); return dt && dt.getTime()>=weekAgo; }).length;
  return (
    <div onClick={onClick} style={{...homeCardStyle("var(--tile-docs)"), height:"100%"}}>
      <CardHeader icon="folder" label="Documentos"/>
      <div style={{marginTop:"auto"}}>
        <div style={{fontSize:36,fontWeight:800,lineHeight:1,letterSpacing:-1}}>{docs.length}<small style={{fontSize:13,fontWeight:600,opacity:0.8,letterSpacing:0,marginLeft:5}}>{docs.length===1?"documento":"documentos"}</small></div>
        <div style={{fontSize:11.5,color:"rgba(255,255,255,0.8)",marginTop:6,overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>{docs.length ? `Último: ${docs[docs.length-1].name||"—"}` : "Nenhum ainda"}</div>
        <div style={{fontSize:11,color:"rgba(255,255,255,0.65)",marginTop:2}}>{recent} nesta semana</div>
      </div>
    </div>
  );
}

function AgendaCard({ onClick }) {
  const [events] = useKV("events_v1", []);
  const todayStr = toDateStr(new Date());
  const upcoming = events.filter(e=>new Date(e.date+"T"+(e.time||"23:59"))>=new Date()).sort((a,b)=>new Date(a.date+"T"+(a.time||"00:00"))-new Date(b.date+"T"+(b.time||"00:00")));
  const next = upcoming[0];
  const todayCount = events.filter(e=>e.date===todayStr).length;
  const [boxRef, box] = useCardBox();
  const narrow = box.w < 200;
  return (
    <div ref={boxRef} onClick={onClick} style={{...homeCardStyle("var(--tile-events)"), height:"100%"}}>
      <CardHeader icon="calendar" label="Agenda"/>
      <div style={{display:"flex",gap:14,alignItems:"center",flex:1}}>
        {!narrow && <Icon path={I.calendar} size={34} color="rgba(255,255,255,0.75)"/>}
        <div>
          {next ? (<>
            <div style={{fontSize:11,color:"rgba(255,255,255,0.75)"}}>Próximo:</div>
            <div style={{fontSize:26,fontWeight:800,lineHeight:1.1}}>{next.time||"—"}</div>
            <div style={{fontSize:12,color:"rgba(255,255,255,0.85)"}}>{next.title}</div>
          </>) : <div style={{fontSize:13,color:"rgba(255,255,255,0.8)"}}>Nada agendado</div>}
        </div>
      </div>
      <CardFooter>
        <span style={{display:"flex",alignItems:"center",gap:6,whiteSpace:"nowrap"}}><Icon path={I.bell} size={12}/> {todayCount} hoje</span>
        {!narrow && <span style={{display:"flex",alignItems:"center",gap:4,whiteSpace:"nowrap"}}>Ver agenda <Icon path={I.next} size={11}/></span>}
      </CardFooter>
    </div>
  );
}

function ContasCard({ onClick }) {
  const [bills] = useKV("bills_v1", []);
  const unpaid = bills.filter(b=>!b.paid);
  const total = unpaid.reduce((s,b)=>s+(b.value||0),0);
  const day = new Date().getDate();
  const upcoming = unpaid.filter(b=>+b.dueDay>=day && +b.dueDay<=day+5).length;
  const [boxRef, box] = useCardBox();
  const narrow = box.w < 200;
  return (
    <div ref={boxRef} onClick={onClick} style={{...homeCardStyle("var(--tile-bills)"), height:"100%"}}>
      <CardHeader icon="card" label="Contas"/>
      <div style={{fontSize:12,color:"rgba(255,255,255,0.8)",marginTop:"auto"}}>Total a pagar</div>
      <div style={{fontSize:24,fontWeight:800}}>{fmtMoney(total)}</div>
      <CardFooter>
        <span style={{whiteSpace:"nowrap"}}>{upcoming} {narrow?"a vencer":"vencendo em breve"}</span>
        {!narrow && <span style={{display:"flex",alignItems:"center",gap:4,whiteSpace:"nowrap"}}>Ver detalhes <Icon path={I.next} size={11}/></span>}
      </CardFooter>
    </div>
  );
}

const PANORAMA_URL = "https://jonasesteves.com/personalizado/";

function PanoramaCard({ onClick }) {
  return (
    <div onClick={onClick} style={{...homeCardStyle("var(--tile-market)"), height:"100%"}}>
      <CardHeader icon="trend" label="Panorama Mercado"/>
      <div style={{display:"flex",justifyContent:"center",margin:"6px 0 18px"}}><Icon path={I.trend} size={40} color="rgba(255,255,255,0.85)"/></div>
      <div style={{fontSize:13,fontWeight:800}}>Jonas Esteves</div>
      <div style={{fontSize:11,color:"rgba(255,255,255,0.7)",marginTop:4,display:"flex",alignItems:"center",gap:5}}>
        <Icon path={I.link} size={11}/> Abrir em nova aba
      </div>
    </div>
  );
}

function DJMixCard({ onClick }) {
  return (
    <div onClick={onClick} style={{...homeCardStyle("#4a1030"), height:"100%", alignItems:"center", justifyContent:"center", textAlign:"center"}}>
      <Icon path={I.headphones} size={40} color="rgba(255,255,255,0.85)"/>
      <div style={{fontWeight:800,fontSize:14,marginTop:12}}>DJ Mix</div>
      <div style={{fontSize:11,color:"rgba(255,255,255,0.7)",marginTop:4}}>Abrir mixer</div>
    </div>
  );
}

function JarbasCard({ onClick }) {
  const [recados] = useKV("jarbas_recados_v1", []);
  const pending = recados.filter(r=>!r.done).length;
  return (
    <div onClick={onClick} style={{...homeCardStyle("#0a2a1a"), height:"100%"}}>
      <CardHeader icon="headphones" label="Jarbas"/>
      {/* PAINEL-3 PARTE A: desenho do rosto (mesmas cores/formas do app de voz — olhos
          arredondados em ciano com furo, boca tracejada) no lugar do ícone de fone. O
          SVG já carrega seu próprio fundo escuro, então funciona igual em tema claro/escuro. */}
      <img src="/jarbas-tile.svg" alt="Jarbas" width={40} height={40}
        style={{position:"absolute",top:14,right:14,borderRadius:12,objectFit:"cover",boxShadow:"0 2px 10px rgba(0,0,0,0.35)"}}/>
      <div style={{marginTop:"auto"}}>
        <div style={{fontSize:36,fontWeight:800,lineHeight:1,letterSpacing:-1}}>{pending}<small style={{fontSize:13,fontWeight:600,opacity:0.8,letterSpacing:0,marginLeft:5}}>recado{pending===1?"":"s"}</small></div>
        <div style={{fontSize:12,color:"rgba(255,255,255,0.8)",marginTop:6}}>pendente{pending===1?"":"s"} para você</div>
      </div>
    </div>
  );
}

// A TP-450 só imprime certo no Edge (o driver tem papel padrão de 3276 mm e o Chrome imprime a página inteira).
// No Windows, abre sempre no Edge, seja qual for o navegador atual.
function openTP450() {
  const url = window.location.origin + "/tanca-print-tp450.html";
  const ua = navigator.userAgent;
  if (/Windows/.test(ua) && !/Edg\//.test(ua)) {
    const a = document.createElement("a");
    a.href = "microsoft-edge:" + url;
    document.body.appendChild(a); a.click(); a.remove();
  } else {
    window.open(url, "_blank", "noopener,noreferrer");
  }
}

function TP450Card({ onClick }) {
  return (
    <div onClick={onClick} style={{...homeCardStyle("#1f2937"), height:"100%", alignItems:"center", justifyContent:"center", textAlign:"center"}}>
      <Icon path={I.printer} size={40} color="rgba(255,255,255,0.85)"/>
      <div style={{fontWeight:800,fontSize:14,marginTop:12}}>Impressão TP450</div>
      <div style={{fontSize:11,color:"rgba(255,255,255,0.7)",marginTop:4,display:"flex",alignItems:"center",justifyContent:"center",gap:5}}>
        <Icon path={I.link} size={11}/> Abre no Edge
      </div>
    </div>
  );
}

function TempoCard({ onClick }) {
  const w = useWeather();
  return (
    <div onClick={onClick} style={{...homeCardStyle("var(--tile-weather)"), height:"100%", alignItems:"center", textAlign:"center"}}>
      <CardHeader icon={null} label="Tempo"/>
      <Icon path={I.weather} size={38} color="rgba(255,255,255,0.9)"/>
      {w && !w.error ? (<>
        <div style={{fontSize:32,fontWeight:800,marginTop:8}}>{w.temp}°</div>
        <div style={{fontSize:12,color:"rgba(255,255,255,0.8)"}}>{w.city||"..."}</div>
        <div style={{display:"flex",gap:12,marginTop:10,fontSize:10.5,color:"rgba(255,255,255,0.75)"}}>
          <span>💧 {w.humidity}%</span>
          <span>🌬 {w.wind} km/h</span>
        </div>
      </>) : <div style={{fontSize:12,color:"rgba(255,255,255,0.75)",marginTop:8}}>Carregando...</div>}
    </div>
  );
}

// ─── C2LZ — ambiente à parte: tiles de link, subpáginas e arquivos na nuvem ────
// Dados: useKV("c2lz_nodes_v1") = [{id,parentId|null,kind:"link"|"folder"|"file",title,tags[],icon,color,
//   url?, fileName?,fileSize?,fileType?,chunks?, created}]. O conteúdo dos arquivos fica em partes
// (data URL fatiado) nas chaves "c2lz_file_<id>_<n>" para passar do limite de corpo da API.
const C2LZ_CHUNK = 2000000;            // caracteres por parte
const C2LZ_MAX_BYTES = 25*1024*1024;   // 25 MB por arquivo
const C2LZ_ACCEPT = ".pdf,.doc,.docx,.txt,.md,.ppt,.pptx,.xls,.xlsx,.csv";
const C2LZ_ICONS = ["link","folder","monitor","trend","book","card","calendar","list","terminal","image","heart","bulb","play","bell"];
const C2LZ_EXT_COLOR = { pdf:"#b91c1c", doc:"#1d4ed8", docx:"#1d4ed8", ppt:"#c2410c", pptx:"#c2410c", xls:"#15803d", xlsx:"#15803d", csv:"#15803d", txt:"#475569", md:"#6d28d9" };
const c2lzFileKey = (id,i,p="c2lz_file_") => `${p}${id}_${i}`;
const c2lzSize = b => b<1024 ? `${b} B` : b<1048576 ? `${Math.round(b/1024)} KB` : `${(b/1048576).toFixed(1)} MB`;
const c2lzExt = n => (String(n||"").split(".").pop()||"").toLowerCase();
const c2lzNorm = s => String(s||"").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g,"");
const c2lzSaveBlob = (blob,name) => { const href=URL.createObjectURL(blob); const a=document.createElement("a"); a.href=href; a.download=name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(()=>URL.revokeObjectURL(href),10000); };
async function c2lzLoad(n,p) { let data=""; for (let i=0;i<(n.chunks||1);i++) { const part = await KV.getStrict(c2lzFileKey(n.id,i,p)); if (!part) throw new Error("parte ausente"); data += part; } return data; }
const c2lzThumb = (file,max=240) => new Promise(res=>{ const u=URL.createObjectURL(file); const im=new Image();
  im.onload=()=>{ const k=Math.min(1,max/Math.max(im.width,im.height)); const c=document.createElement("canvas"); c.width=Math.max(1,Math.round(im.width*k)); c.height=Math.max(1,Math.round(im.height*k));
    c.getContext("2d").drawImage(im,0,0,c.width,c.height); URL.revokeObjectURL(u); try{res(c.toDataURL("image/jpeg",0.7));}catch{res("");} };
  im.onerror=()=>{URL.revokeObjectURL(u);res("");}; im.src=u; });
const c2lzParseTags = s => [...new Set(String(s||"").split(",").map(t=>t.trim()).filter(Boolean))];

// ─── Markdown simples (sem HTML cru): títulos, listas, código, citações, tabelas, links ───
const isMdNode = n => n && n.kind==="text" && (n.format==="md" || /\.(md|markdown)$/i.test(n.fileName||""));
const MD_INLINE_RE = /(`[^`\n]+`|\*\*[^*\n]+\*\*|__[^_\n]+__|\[[^\]\n]+\]\([^)\s]+\)|https?:\/\/[^\s<>()]+[^\s<>().,;:!?]|\*[^*\s][^*\n]*\*)/g;
function mdInline(str, kp="i") {
  const out = []; let last = 0, m, k = 0;
  const re = new RegExp(MD_INLINE_RE.source, "g"); // regex própria por chamada: a recursão não pode mexer no lastIndex desta
  while ((m = re.exec(str))) {
    if (m.index > last) out.push(str.slice(last, m.index));
    const t = m[0], key = `${kp}${k++}`;
    if (t[0]==="`") out.push(<code key={key}>{t.slice(1,-1)}</code>);
    else if (t.startsWith("**")||t.startsWith("__")) out.push(<strong key={key}>{mdInline(t.slice(2,-2), key)}</strong>);
    else if (t[0]==="[") { const mm = /^\[([^\]]+)\]\(([^)\s]+)\)$/.exec(t); const safe = /^https?:\/\//i.test(mm[2]); out.push(safe ? <a key={key} href={mm[2]} target="_blank" rel="noopener noreferrer">{mm[1]}</a> : mm[1]); }
    else if (t.startsWith("http")) out.push(<a key={key} href={t} target="_blank" rel="noopener noreferrer">{t}</a>);
    else out.push(<em key={key}>{mdInline(t.slice(1,-1), key)}</em>);
    last = m.index + t.length;
  }
  if (last < str.length) out.push(str.slice(last));
  return out;
}
function MiniMarkdown({ text }) {
  const lines = String(text||"").replace(/\r\n?/g,"\n").split("\n");
  const blocks = []; let i = 0, k = 0;
  while (i < lines.length) {
    const l = lines[i];
    if (/^\s*```/.test(l)) { const buf=[]; i++; while (i<lines.length && !/^\s*```/.test(lines[i])) buf.push(lines[i++]); i++; blocks.push(<pre key={k++}><code>{buf.join("\n")}</code></pre>); continue; }
    if (!l.trim()) { i++; continue; }
    let m;
    if ((m = /^(#{1,6})\s+(.*)$/.exec(l))) { const H = `h${Math.min(4,m[1].length)}`; blocks.push(<H key={k++}>{mdInline(m[2])}</H>); i++; continue; }
    if (/^\s*([-*_])(\s*\1){2,}\s*$/.test(l)) { blocks.push(<hr key={k++}/>); i++; continue; }
    if (/^\s*\|.*\|\s*$/.test(l)) {
      const rows=[]; while (i<lines.length && /^\s*\|.*\|\s*$/.test(lines[i])) rows.push(lines[i++]);
      const cells = r => r.trim().replace(/^\||\|$/g,"").split("|").map(c=>c.trim());
      const body = rows.filter(r=>!/^\s*\|[\s:|-]+\|\s*$/.test(r)).map(cells);
      blocks.push(<table key={k++}><tbody>{body.map((r,ri)=><tr key={ri}>{r.map((c,ci)=>ri===0&&rows.length>1&&/^\s*\|[\s:|-]+\|\s*$/.test(rows[1])?<th key={ci}>{mdInline(c)}</th>:<td key={ci}>{mdInline(c)}</td>)}</tr>)}</tbody></table>);
      continue;
    }
    if (/^\s*>/.test(l)) { const buf=[]; while (i<lines.length && /^\s*>/.test(lines[i])) buf.push(lines[i++].replace(/^\s*>\s?/,"")); blocks.push(<blockquote key={k++}>{mdInline(buf.join(" "))}</blockquote>); continue; }
    if (/^\s*([-*+]|\d+[.)])\s+/.test(l)) {
      const ordered = /^\s*\d+[.)]/.test(l); const items=[];
      while (i<lines.length && /^\s*([-*+]|\d+[.)])\s+/.test(lines[i])) items.push(lines[i++].replace(/^\s*([-*+]|\d+[.)])\s+/,"").replace(/^\[( |x|X)\]\s*/,(a,b)=>b===" "?"☐ ":"☑ "));
      const L = ordered ? "ol" : "ul";
      blocks.push(<L key={k++}>{items.map((t,j)=><li key={j}>{mdInline(t)}</li>)}</L>); continue;
    }
    const buf=[]; while (i<lines.length && lines[i].trim() && !/^(#{1,6}\s|\s*```|\s*>|\s*([-*+]|\d+[.)])\s+|\s*\|)/.test(lines[i])) buf.push(lines[i++]);
    if (!buf.length) { buf.push(lines[i++]); }
    blocks.push(<p key={k++}>{buf.map((b,j)=><span key={j}>{j>0&&<br/>}{mdInline(b,`p${k}_${j}_`)}</span>)}</p>);
  }
  return <div className="eq-md">{blocks}</div>;
}

function C2LZNodeModal({ node, folders, allTags, parentId, onSave, onClose, rootLabel="C2LZ", filePrefix }) {
  const editing = !!node;
  const [kind, setKind] = useState(node?.kind || "link");
  const [title, setTitle] = useState(node?.title || "");
  const [url, setUrl] = useState(node?.url || "");
  const [tags, setTags] = useState((node?.tags||[]).join(", "));
  const [icon, setIcon] = useState(node?.icon || "link");
  const [parent, setParent] = useState(node ? (node.parentId||"") : (parentId||""));
  const [file, setFile] = useState(null);
  const [err, setErr] = useState("");
  const [body, setBody] = useState("");
  const [bodyReady, setBodyReady] = useState(!(node && node.kind==="text"));
  const fileRef = useRef(null);
  useEffect(()=>{ if (node && node.kind==="text") c2lzLoad(node,filePrefix).then(t=>{setBody(t);setBodyReady(true);}).catch(()=>setErr("Não foi possível carregar o texto.")); },[]); // eslint-disable-line
  const pickImage = f => {
    if (!f) return;
    if (f.size > C2LZ_MAX_BYTES) { setErr(`Imagem de ${c2lzSize(f.size)} — o limite é ${c2lzSize(C2LZ_MAX_BYTES)}.`); return; }
    setErr(""); setFile(f); setKind("image");
    if (!title.trim()) setTitle((f.name||"Imagem").replace(/\.[^.]+$/,"") || "Imagem");
  };
  const onPaste = e => {
    if (editing) return;
    const it = [...(e.clipboardData?.items||[])].find(x=>x.type && x.type.startsWith("image/"));
    if (it) { e.preventDefault(); pickImage(it.getAsFile()); }
  };

  const pickFile = e => {
    const f = e.target.files && e.target.files[0]; if (!f) return;
    if (f.size > C2LZ_MAX_BYTES) { setErr(`Arquivo de ${c2lzSize(f.size)} — o limite é ${c2lzSize(C2LZ_MAX_BYTES)}.`); e.target.value=""; return; }
    setErr(""); setFile(f);
    if (!title.trim()) setTitle(f.name.replace(/\.[^.]+$/,""));
  };
  const save = () => {
    if (!title.trim()) { setErr("Dê um título."); return; }
    if (kind==="link" && !url.trim()) { setErr("Informe o link."); return; }
    if (kind==="file" && !editing && !file) { setErr("Escolha um arquivo."); return; }
    if (kind==="image" && !editing && !file) { setErr("Escolha ou cole uma imagem."); return; }
    if (kind==="text" && !bodyReady) { setErr("Aguarde o texto carregar."); return; }
    if (kind==="text" && !body.trim()) { setErr("Escreva o texto."); return; }
    let finalUrl = url.trim();
    if (kind==="link" && !/^https?:\/\//i.test(finalUrl)) finalUrl = "https://"+finalUrl;
    onSave({ kind, title:title.trim(), url:finalUrl, tags:c2lzParseTags(tags), icon, parentId:parent||null, file, body });
  };
  const addTag = t => { const cur = c2lzParseTags(tags); if (!cur.includes(t)) setTags([...cur,t].join(", ")); };
  const lbl = {fontSize:12,color:"var(--text-3)",display:"block",marginBottom:6};

  return (
    <Modal title={editing ? "Editar tile" : `Novo tile ${rootLabel}`} onClose={onClose}>
      <div style={{display:"flex",flexDirection:"column",gap:14}} onPaste={onPaste}>
        {!editing && (
          <div style={{display:"flex",gap:8,flexWrap:"wrap"}}>
            {[["link","🔗 Link"],["folder","📂 Página"],["file","📎 Arquivo"],["text","📝 Texto"],["image","🖼 Imagem"]].map(([k,l])=>(
              <button key={k} onClick={()=>{setKind(k); setFile(null); setErr(""); if(k==="folder"&&icon==="link") setIcon("folder"); if(k==="link"&&icon==="folder") setIcon("link"); if(k==="text"&&(icon==="link"||icon==="folder")) setIcon("list"); if((k==="link")&&icon==="list") setIcon("link");}}
                style={{flex:"1 1 30%",padding:"10px 6px",borderRadius:10,border:`1px solid ${kind===k?"var(--accent)":"var(--border)"}`,
                  background:kind===k?"var(--accent)":"var(--bg-input)",color:kind===k?"#fff":"var(--text-2)",fontWeight:700,fontSize:13,cursor:"pointer"}}>{l}</button>
            ))}
          </div>
        )}
        <div>
          <label style={lbl}>Título</label>
          <input style={inp} value={title} onChange={e=>setTitle(e.target.value)} placeholder={kind==="file"?"Nome do arquivo":kind==="image"?"Nome da imagem":kind==="text"?"Título do texto":kind==="folder"?"Ex: Clientes":"Ex: Meu Site"}/>
        </div>
        {kind==="link" && (
          <div>
            <label style={lbl}>Link</label>
            <input style={inp} value={url} onChange={e=>setUrl(e.target.value)} placeholder="https://..."/>
          </div>
        )}
        {kind==="file" && !editing && (
          <div>
            <label style={lbl}>Arquivo (Word, TXT, PowerPoint, MD, PDF, Excel — até {c2lzSize(C2LZ_MAX_BYTES)})</label>
            <input ref={fileRef} type="file" accept={C2LZ_ACCEPT} onChange={pickFile} style={{display:"none"}}/>
            <button onClick={()=>fileRef.current&&fileRef.current.click()} style={{...inp,textAlign:"left",cursor:"pointer"}}>
              {file ? `📎 ${file.name} (${c2lzSize(file.size)})` : "Escolher arquivo..."}
            </button>
          </div>
        )}
        {kind==="text" && (
          <div>
            <label style={lbl}>Texto</label>
            <textarea style={{...inp,minHeight:180,resize:"vertical",fontFamily:"inherit",lineHeight:1.5}} value={body} onChange={e=>setBody(e.target.value)} placeholder={bodyReady?"Escreva ou cole aqui...":"Carregando..."} disabled={!bodyReady}/>
          </div>
        )}
        {kind==="image" && !editing && (
          <div>
            <label style={lbl}>Imagem (até {c2lzSize(C2LZ_MAX_BYTES)}) — dá para colar com Ctrl+V</label>
            <input ref={fileRef} type="file" accept="image/*" onChange={e=>{pickImage(e.target.files&&e.target.files[0]); e.target.value="";}} style={{display:"none"}}/>
            <button onClick={()=>fileRef.current&&fileRef.current.click()} style={{...inp,textAlign:"left",cursor:"pointer"}}>
              {file ? `🖼 ${file.name||"imagem colada"} (${c2lzSize(file.size)})` : "Escolher imagem..."}
            </button>
          </div>
        )}
        {kind!=="file" && kind!=="image" && (
          <div>
            <label style={lbl}>Emblema</label>
            <div style={{display:"grid",gridTemplateColumns:"repeat(7,1fr)",gap:8}}>
              {C2LZ_ICONS.map(ic=>(
                <button key={ic} onClick={()=>setIcon(ic)}
                  style={{aspectRatio:"1/1",borderRadius:10,background:icon===ic?"var(--accent)":"var(--bg-input)",border:"none",cursor:"pointer",display:"flex",alignItems:"center",justifyContent:"center"}}>
                  <Icon path={I[ic]} size={18} color={icon===ic?"#fff":"var(--text-2)"}/>
                </button>
              ))}
            </div>
          </div>
        )}
        <div>
          <label style={lbl}>Tags (separadas por vírgula)</label>
          <input style={inp} value={tags} onChange={e=>setTags(e.target.value)} placeholder="Ex: cliente, contrato, modelo"/>
          {allTags.length>0 && (
            <div style={{display:"flex",gap:6,flexWrap:"wrap",marginTop:8}}>
              {allTags.slice(0,12).map(t=>(
                <button key={t} onClick={()=>addTag(t)} style={{padding:"3px 10px",borderRadius:12,border:"1px solid var(--border)",background:"var(--bg-input)",color:"var(--text-2)",fontSize:11,cursor:"pointer"}}>+ {t}</button>
              ))}
            </div>
          )}
        </div>
        {(editing || folders.length>0) && (
          <div>
            <label style={lbl}>Local</label>
            <select style={inp} value={parent} onChange={e=>setParent(e.target.value)}>
              <option value="">{rootLabel} (início)</option>
              {folders.map(f=><option key={f.id} value={f.id}>{f.path}</option>)}
            </select>
          </div>
        )}
        {err && <div style={{fontSize:12,color:"var(--red,#dc2626)"}}>{err}</div>}
        <button onClick={save} style={btn()}>{editing?"Salvar":"Adicionar"}</button>
      </div>
    </Modal>
  );
}

function C2LZViewer({ node, onClose, onEdit, filePrefix }) {
  const [data, setData] = useState(null);
  const [err, setErr] = useState("");
  const [copied, setCopied] = useState(false);
  useEffect(()=>{
    let on = true, href = null;
    c2lzLoad(node,filePrefix).then(async d=>{
      if (!on) return;
      if (node.kind==="image") { const b = await (await fetch(d)).blob(); if (!on) return; href = URL.createObjectURL(b); setData({blob:b, href}); }
      else setData({text:d});
    }).catch(()=>{ if (on) setErr("Conteúdo não encontrado."); });
    return ()=>{ on=false; if (href) URL.revokeObjectURL(href); };
  },[node.id]); // eslint-disable-line
  const dl = () => {
    if (!data) return;
    if (node.kind==="image") c2lzSaveBlob(data.blob, node.fileName||`${node.title}.png`);
    else { const md = isMdNode(node); c2lzSaveBlob(new Blob([data.text],{type:(md?"text/markdown":"text/plain")+";charset=utf-8"}), node.fileName || `${node.title.replace(/[\\/:*?"<>|]/g,"-")}.${md?"md":"txt"}`); }
  };
  const copy = async () => { try { await navigator.clipboard.writeText(data.text); setCopied(true); setTimeout(()=>setCopied(false),1500); } catch { alert("Não foi possível copiar."); } };
  return (
    <Modal title={node.title} onClose={onClose} wide>
      <div style={{display:"flex",flexDirection:"column",gap:14}}>
        {err && <div style={{fontSize:13,color:"var(--red,#dc2626)"}}>{err}</div>}
        {!err && !data && <div style={{fontSize:13,color:"var(--text-3)"}}>⏳ carregando...</div>}
        {data && node.kind==="image" && <img src={data.href} alt={node.title} style={{maxWidth:"100%",maxHeight:"60vh",objectFit:"contain",borderRadius:12,alignSelf:"center"}}/>}
        {data && node.kind==="text" && isMdNode(node) && (
          <div style={{fontSize:14,lineHeight:1.6,color:"var(--text-1)",background:"var(--bg-input)",borderRadius:12,padding:"6px 16px",maxHeight:"55vh",overflowY:"auto",wordBreak:"break-word"}}><MiniMarkdown text={data.text}/></div>
        )}
        {(node.author || node.updatedBy) && <div style={{fontSize:11,color:"var(--text-3)"}}>{node.author?`por ${node.author}`:""}{node.created?` · ${new Date(node.created).toLocaleString("pt-BR",{dateStyle:"short",timeStyle:"short"})}`:""}{node.updatedBy?` · atualizado por ${node.updatedBy}${node.updated?` em ${new Date(node.updated).toLocaleString("pt-BR",{dateStyle:"short",timeStyle:"short"})}`:""}`:""}</div>}
        {data && node.kind==="text" && !isMdNode(node) && (
          <div style={{whiteSpace:"pre-wrap",wordBreak:"break-word",fontSize:14,lineHeight:1.6,color:"var(--text-1)",background:"var(--bg-input)",borderRadius:12,padding:14,maxHeight:"55vh",overflowY:"auto"}}>{data.text}</div>
        )}
        {(node.tags||[]).length>0 && <div style={{display:"flex",gap:6,flexWrap:"wrap"}}>{node.tags.map(t=><span key={t} style={{fontSize:11,background:"var(--bg-input)",borderRadius:10,padding:"2px 10px",color:"var(--text-2)"}}>#{t}</span>)}</div>}
        <div style={{display:"flex",gap:8,flexWrap:"wrap"}}>
          <button onClick={dl} disabled={!data} style={{...btn(),flex:"1 1 120px"}}>⬇ Baixar{node.kind==="text"?(isMdNode(node)?" .md":" .txt"):""}</button>
          {node.kind==="text" && <button onClick={copy} disabled={!data} style={{...btn(),flex:"1 1 120px"}}>{copied?"✓ Copiado":"Copiar"}</button>}
          <button onClick={onEdit} style={{...btn(),flex:"1 1 120px"}}>Editar</button>
        </div>
      </div>
    </Modal>
  );
}

function C2LZPage() {
  return <NodeSpace nodesKey="c2lz_nodes_v1" filePrefix="c2lz_file_" rootLabel="C2LZ" rootEmoji="🏢"/>;
}

// Espaço de tiles reaproveitável (C2LZ, Equipe de Trabalho): links, páginas, arquivos, textos e imagens.
//  author: grava quem criou; textify: .md/.txt viram texto legível (pelas IAs também);
//  seed(list)→lista|null: garante tiles fixos; extraRootTiles: tiles especiais no início;
//  onCreated(node): avisado após criar; viewRequest {id,n}: abre um item por fora (ex.: link do chat).
function NodeSpace({ nodesKey, filePrefix, rootLabel, rootEmoji, author, textify, seed, extraRootTiles, onCreated, viewRequest, showAuthor }) {
  const [nodes, setNodes, synced] = useKV(nodesKey, []);
  const list = Array.isArray(nodes) ? nodes : [];
  const [folderId, setFolderId] = useState(null);
  const [q, setQ] = useState("");
  const [tagF, setTagF] = useState(null);
  const [modal, setModal] = useState(null); // {node?}
  const [busy, setBusy] = useState(null);   // texto de progresso
  const [dlId, setDlId] = useState(null);
  const [viewerId, setViewerId] = useState(null);
  useEffect(()=>{ if (synced && seed) { const next = seed(list); if (next) setNodes(next); } },[synced]); // eslint-disable-line
  useEffect(()=>{ if (!viewRequest) return; const n = list.find(x=>x.id===viewRequest.id); if (!n) return;
    if (n.kind==="folder") { setFolderId(n.id); setQ(""); setTagF(null); } else { setFolderId(n.parentId||null); open(n); } },[viewRequest]); // eslint-disable-line

  const byId = useMemo(()=>Object.fromEntries(list.map(n=>[n.id,n])),[list]);
  const pathOf = id => { const out=[]; let cur=byId[id]; let g=0; while(cur && g++<50){ out.unshift(cur); cur=cur.parentId?byId[cur.parentId]:null; } return out; };
  const crumbs = folderId ? pathOf(folderId) : [];
  const folderOptions = (excludeId) => {
    const bad = new Set(); if (excludeId) { const walk = id=>{ bad.add(id); list.filter(n=>n.parentId===id).forEach(c=>walk(c.id)); }; walk(excludeId); }
    return list.filter(n=>n.kind==="folder" && !bad.has(n.id)).map(f=>({ id:f.id, path:pathOf(f.id).map(x=>x.title).join(" › ") }));
  };
  const allTags = useMemo(()=>{ const m={}; list.forEach(n=>(n.tags||[]).forEach(t=>{m[t]=(m[t]||0)+1;})); return Object.entries(m).sort((a,b)=>b[1]-a[1]).map(([t])=>t); },[list]);

  const searching = !!(q.trim() || tagF);
  const order = {folder:0, link:1, text:2, image:3, file:4};
  const visible = (searching
    ? list.filter(n=>{
        if (tagF && !(n.tags||[]).includes(tagF)) return false;
        if (!q.trim()) return true;
        const hay = c2lzNorm([n.title,n.url,n.fileName,n.preview,(n.tags||[]).join(" ")].join(" "));
        return q.trim().split(/\s+/).every(w=>hay.includes(c2lzNorm(w)));
      })
    : list.filter(n=>(n.parentId||null)===folderId)
  ).sort((a,b)=>((b.fixed?1:0)-(a.fixed?1:0)) || (order[a.kind]-order[b.kind]) || ((a.created||0)-(b.created||0)));

  const uploadString = async (id, str, label) => {
    const total = Math.max(1, Math.ceil(str.length / C2LZ_CHUNK));
    for (let i=0;i<total;i++) {
      setBusy(`Enviando ${label} (${i+1}/${total})...`);
      const ok = await KV.set(c2lzFileKey(id,i,filePrefix), str.slice(i*C2LZ_CHUNK,(i+1)*C2LZ_CHUNK));
      if (!ok) { for (let j=0;j<=i;j++) KV.del(c2lzFileKey(id,j,filePrefix)); throw new Error("falha no envio"); }
    }
    return total;
  };
  const uploadFile = async (id, f) => {
    const dataUrl = await new Promise((res,rej)=>{ const r=new FileReader(); r.onload=()=>res(r.result); r.onerror=rej; r.readAsDataURL(f); });
    return uploadString(id, dataUrl, f.name||"imagem");
  };

  const handleSave = async (d) => {
    const m = modal; setModal(null);
    if (m && m.node) {
      let extra = {};
      if (m.node.kind==="text") {
        try {
          const total = await uploadString(m.node.id, d.body, "texto");
          for (let i=total;i<(m.node.chunks||1);i++) KV.del(c2lzFileKey(m.node.id,i,filePrefix));
          extra = { chunks:total, preview:d.body.slice(0,140), fileSize:d.body.length, icon:d.icon, ...(author?{updated:Date.now(),updatedBy:author}:{}) };
        } catch { alert("Não foi possível salvar o texto. Tente novamente."); setBusy(null); return; }
        setBusy(null);
      }
      setNodes(prev=>(Array.isArray(prev)?prev:[]).map(n=>n.id===m.node.id ? { ...n, title:d.title, tags:d.tags, parentId:d.parentId,
        ...(n.kind==="link" ? {url:d.url, icon:d.icon} : n.kind==="folder" ? {icon:d.icon} : {}), ...extra } : n));
      return;
    }
    const id = "c2_"+Date.now();
    const base = { id, parentId:d.parentId, kind:d.kind, title:d.title, tags:d.tags, created:Date.now(), ...(author?{author}:{}) };
    try {
      let node;
      const tx = d.kind==="file" && textify ? c2lzExt(d.file.name) : "";
      if (tx==="md" || tx==="txt" || tx==="markdown") {
        const body = await d.file.text();
        const chunks = await uploadString(id, body, d.file.name);
        node = { ...base, kind:"text", format:tx==="txt"?"txt":"md", icon:"doc", color:nextTileColor(list.length), fileName:d.file.name, chunks, preview:body.replace(/^#+\s*/gm,"").replace(/\s+/g," ").trim().slice(0,140), fileSize:body.length };
      } else if (d.kind==="file") {
        const chunks = await uploadFile(id, d.file);
        node = { ...base, icon:"doc", fileName:d.file.name, fileSize:d.file.size, fileType:d.file.type, chunks };
      } else if (d.kind==="image") {
        setBusy("Preparando imagem...");
        const thumb = await c2lzThumb(d.file);
        const chunks = await uploadFile(id, d.file);
        node = { ...base, icon:"image", color:nextTileColor(list.length), fileName:d.file.name||(d.title+".png"), fileSize:d.file.size, fileType:d.file.type, chunks, thumb };
      } else if (d.kind==="text") {
        const chunks = await uploadString(id, d.body, "texto");
        node = { ...base, icon:d.icon, color:nextTileColor(list.length), chunks, preview:d.body.slice(0,140), fileSize:d.body.length };
      } else {
        node = { ...base, icon:d.icon, color:nextTileColor(list.length), ...(d.kind==="link"?{url:d.url}:{}) };
      }
      setNodes(prev=>[...(Array.isArray(prev)?prev:[]), node]);
      if (onCreated) onCreated(node, node.parentId ? pathOf(node.parentId).map(x=>x.title).join(" › ") : rootLabel);
    } catch { alert("Não foi possível enviar. Tente novamente."); }
    setBusy(null);
  };

  const removeNode = (n) => {
    if (n.fixed) return;
    const ids = []; const walk = id=>{ ids.push(id); list.filter(x=>x.parentId===id).forEach(c=>walk(c.id)); }; walk(n.id);
    const extra = ids.length-1;
    if (!confirm(n.kind==="folder" ? `Apagar a página "${n.title}"${extra?` e os ${extra} itens dentro dela`:""}?` : `Apagar "${n.title}"?`)) return;
    ids.forEach(id=>{ const x=byId[id]; if (x && x.kind!=="link" && x.kind!=="folder") for (let i=0;i<(x.chunks||1);i++) KV.del(c2lzFileKey(id,i,filePrefix)); });
    setNodes(prev=>(Array.isArray(prev)?prev:[]).filter(x=>!ids.includes(x.id)));
  };

  const download = async (n) => {
    setDlId(n.id);
    try {
      const data = await c2lzLoad(n,filePrefix);
      const blob = await (await fetch(data)).blob();
      c2lzSaveBlob(blob, n.fileName||n.title);
    } catch { alert("Arquivo não encontrado ou falha ao baixar."); }
    setDlId(null);
  };

  const open = (n) => {
    if (n.kind==="folder") { setFolderId(n.id); setQ(""); setTagF(null); }
    else if (n.kind==="link") window.open(n.url,"_blank","noopener,noreferrer");
    else if (n.kind==="text" || n.kind==="image") setViewerId(n.id);
    else download(n);
  };

  const smallBtn = {width:22,height:22,borderRadius:"50%",background:"rgba(0,0,0,0.35)",border:"1px solid rgba(255,255,255,0.45)",display:"flex",alignItems:"center",justifyContent:"center",cursor:"pointer"};
  const subOf = n => n.kind==="folder" ? `${list.filter(x=>x.parentId===n.id).length} itens`
    : n.kind==="file" ? `${c2lzExt(n.fileName).toUpperCase()} · ${c2lzSize(n.fileSize||0)}`
    : n.kind==="image" ? `Imagem · ${c2lzSize(n.fileSize||0)}`
    : n.kind==="text" ? (n.preview||"Texto").replace(/\s+/g," ").slice(0,60)
    : (()=>{ try { return new URL(n.url).hostname.replace(/^www\./,""); } catch { return n.url; } })();

  return (
    <div style={{padding:"4px 0"}}>
      {/* barra: breadcrumb + busca */}
      <div style={{display:"flex",gap:10,alignItems:"center",flexWrap:"wrap",marginBottom:14}}>
        <div style={{display:"flex",alignItems:"center",gap:6,flexWrap:"wrap",flex:"1 1 240px",fontSize:14,fontWeight:700}}>
          {folderId && (
            <button onClick={()=>setFolderId(crumbs.length>1?crumbs[crumbs.length-2].id:null)} title="Voltar"
              style={{background:"var(--bg-card)",border:"1px solid var(--border)",borderRadius:8,padding:"4px 8px",cursor:"pointer",color:"var(--text-2)",display:"flex"}}>
              <Icon path={I.back} size={14}/>
            </button>
          )}
          <button onClick={()=>{setFolderId(null);setQ("");setTagF(null);}} style={{background:"none",border:"none",cursor:"pointer",color:folderId?"var(--accent)":"var(--text-1)",fontWeight:800,fontSize:14,padding:0}}>{rootEmoji} {rootLabel}</button>
          {crumbs.map((c,i)=>(
            <span key={c.id} style={{display:"flex",alignItems:"center",gap:6}}>
              <span style={{color:"var(--text-3)"}}>›</span>
              <button onClick={()=>setFolderId(c.id)} style={{background:"none",border:"none",cursor:"pointer",color:i===crumbs.length-1?"var(--text-1)":"var(--accent)",fontWeight:700,fontSize:14,padding:0}}>{c.title}</button>
            </span>
          ))}
        </div>
        <div style={{position:"relative",flex:"1 1 220px",maxWidth:360}}>
          <span style={{position:"absolute",left:12,top:"50%",transform:"translateY(-50%)",display:"flex"}}><Icon path={I.search} size={15} color="var(--text-3)"/></span>
          <input style={{...inp,paddingLeft:36}} placeholder="Buscar em tudo (título, tag, arquivo)..." value={q} onChange={e=>setQ(e.target.value)}/>
        </div>
        <span style={{fontSize:10,color:synced?"var(--green)":"var(--text-3)"}}>{synced?"☁ sync":"syncing..."}</span>
        <button onClick={()=>setModal({})} style={{...btn(),display:"flex",alignItems:"center",gap:6}}><Icon path={I.plus} size={14}/> Novo</button>
      </div>

      {/* tags */}
      {allTags.length>0 && (
        <div style={{display:"flex",gap:6,flexWrap:"wrap",marginBottom:16}}>
          {allTags.map(t=>(
            <button key={t} onClick={()=>setTagF(tagF===t?null:t)}
              style={{padding:"4px 12px",borderRadius:14,border:`1px solid ${tagF===t?"var(--accent)":"var(--border)"}`,
                background:tagF===t?"var(--accent)":"var(--bg-card)",color:tagF===t?"#fff":"var(--text-2)",fontSize:12,fontWeight:600,cursor:"pointer"}}>
              # {t}
            </button>
          ))}
        </div>
      )}

      {busy && <div style={{fontSize:13,color:"var(--accent)",marginBottom:12,fontWeight:700}}>⏳ {busy}</div>}
      {searching && <div style={{fontSize:12,color:"var(--text-3)",marginBottom:10}}>{visible.length} resultado(s){tagF?` com a tag #${tagF}`:""} em todo o {rootLabel}</div>}

      <div className="project-grid">
        {!searching && !folderId && (extraRootTiles||[]).map(t=>(
          <div key={t.id} onClick={t.onClick} style={{...homeCardStyle(t.color), minHeight:150, alignItems:"center", justifyContent:"center", textAlign:"center", cursor:"pointer"}}>
            <Icon path={I[t.icon]} size={32} color="rgba(255,255,255,0.9)"/>
            <div style={{fontWeight:800,fontSize:14,marginTop:12}}>{t.title}</div>
            {t.sub && <div style={{fontSize:11,color:"rgba(255,255,255,0.7)",marginTop:2}}>{t.sub}</div>}
          </div>
        ))}
        {visible.map(n=>{
          const ext = c2lzExt(n.fileName);
          const color = n.kind==="file" ? (C2LZ_EXT_COLOR[ext]||"#334155") : (n.color||"#1a3a5c");
          return (
            <div key={n.id} className="hov-host" onClick={()=>open(n)} style={{...homeCardStyle(color), ...(n.thumb?{backgroundImage:`linear-gradient(rgba(8,16,28,0.25),rgba(8,16,28,0.75)), url(${n.thumb})`,backgroundSize:"cover",backgroundPosition:"center"}:{}), minHeight:150, alignItems:"center", justifyContent:"center", textAlign:"center", cursor:"pointer"}}>
              {!n.fixed && <div className="hov-x" style={{position:"absolute",top:10,right:10,display:"flex",gap:6,zIndex:5}}>
                <button title="Editar" onClick={e=>{e.stopPropagation();setModal({node:n});}} style={smallBtn}><Icon path={I.edit} size={11} color="#fff"/></button>
                <button title="Apagar" onClick={e=>{e.stopPropagation();removeNode(n);}} style={smallBtn}><Icon path={I.x} size={11} color="#fff"/></button>
              </div>}
              {!n.thumb && <Icon path={I[n.kind==="file"?"doc":(n.icon||"link")]} size={32} color="rgba(255,255,255,0.9)"/>}
              <div style={{fontWeight:800,fontSize:14,marginTop:12,wordBreak:"break-word"}}>{n.title}</div>
              <div style={{fontSize:11,color:"rgba(255,255,255,0.7)",marginTop:2}}>
                {dlId===n.id ? "⏳ baixando..." : n.kind==="file" ? `⬇ ${subOf(n)}` : subOf(n)}
              </div>
              {(n.tags||[]).length>0 && (
                <div style={{display:"flex",gap:4,flexWrap:"wrap",justifyContent:"center",marginTop:8}}>
                  {n.tags.slice(0,3).map(t=><span key={t} style={{fontSize:10,background:"rgba(255,255,255,0.18)",borderRadius:10,padding:"1px 8px"}}>#{t}</span>)}
                </div>
              )}
              {showAuthor && n.author && !n.fixed && <div style={{fontSize:10,color:"rgba(255,255,255,0.75)",marginTop:6,fontWeight:700}}>por {n.author}{n.updatedBy&&n.updatedBy!==n.author?` · ✎ ${n.updatedBy}`:""}</div>}
              {searching && n.parentId && <div style={{fontSize:10,color:"rgba(255,255,255,0.55)",marginTop:6}}>{pathOf(n.parentId).map(x=>x.title).join(" › ")}</div>}
            </div>
          );
        })}
        {!searching && (
          <div onClick={()=>setModal({})}
            style={{minHeight:150,borderRadius:20,background:"transparent",border:"2px dashed var(--border-2)",display:"flex",alignItems:"center",justifyContent:"center",cursor:"pointer"}}>
            <Icon path={I.plus} size={28} color="var(--text-3)"/>
          </div>
        )}
      </div>
      {searching && visible.length===0 && <div style={{textAlign:"center",padding:"40px 0",color:"var(--text-3)",fontSize:14}}>Nada encontrado.</div>}

      {viewerId && byId[viewerId] && (
        <C2LZViewer node={byId[viewerId]} filePrefix={filePrefix} onClose={()=>setViewerId(null)} onEdit={()=>{ const n=byId[viewerId]; setViewerId(null); setModal({node:n}); }}/>
      )}
      {modal && (
        <C2LZNodeModal key={modal.node?modal.node.id:"new"} node={modal.node} allTags={allTags} rootLabel={rootLabel} filePrefix={filePrefix}
          folders={folderOptions(modal.node?modal.node.id:null)} parentId={folderId}
          onSave={handleSave} onClose={()=>setModal(null)}/>
      )}
    </div>
  );
}

function C2LZCard({ onClick }) {
  const [nodes] = useKV("c2lz_nodes_v1", []);
  const arr = Array.isArray(nodes) ? nodes : [];
  const files = arr.filter(n=>n.kind==="file"||n.kind==="image").length;
  return (
    <div onClick={onClick} style={{...homeCardStyle("#0f2b46"), height:"100%"}}>
      <CardHeader icon="folder" label="C2LZ"/>
      <div style={{marginTop:"auto"}}>
        <div style={{fontSize:36,fontWeight:800,lineHeight:1,letterSpacing:-1}}>{arr.length}<small style={{fontSize:13,fontWeight:600,opacity:0.8,letterSpacing:0,marginLeft:5}}>{arr.length===1?"item":"itens"}</small></div>
        <div style={{fontSize:11.5,color:"rgba(255,255,255,0.8)",marginTop:6,overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>{arr.length ? `${files} arquivo${files===1?"":"s"} · último: ${[...arr].sort((a,b)=>(b.created||0)-(a.created||0))[0].title}` : "Nada criado ainda"}</div>
      </div>
    </div>
  );
}

// ─── EQUIPE DE TRABALHO — mesa comum do Gustavo com as IAs (Claude, ChatGPT, Muse, TOQI, Jarbas) ───
// Esquerda: tiles (mesma lógica do C2LZ) com as seções fixas Atualizações e Ideias + Fluxos de Trabalho.
// Direita: comunicação entre IAs (equipe_chat_v1). As IAs entram pela API /api/equipe (docs/EQUIPE-IAS.md).
const eqAgent = name => eqAgentFromName(name);
const eqWhen = ts => { const d = new Date(ts); const today = new Date().toDateString()===d.toDateString();
  return today ? d.toLocaleTimeString("pt-BR",{hour:"2-digit",minute:"2-digit"}) : d.toLocaleString("pt-BR",{day:"2-digit",month:"2-digit",hour:"2-digit",minute:"2-digit"}); };

function EquipeChat({ msgs, setMsgs, synced, nodesById, onOpenRef, prefill }) {
  const list = Array.isArray(msgs) ? msgs : [];
  const [txt, setTxt] = useState("");
  const [who, setWho] = useState(null);
  const boxRef = useRef(null);
  const stick = useRef(true);
  useEffect(()=>{ if (prefill && prefill.text) setTxt(t => t.includes(prefill.text.trim()) ? t : (prefill.text + t)); },[prefill && prefill.n]); // eslint-disable-line
  const shown = who ? list.filter(m=>eqAgent(m.author).id===who) : list;
  useEffect(()=>{ const el = boxRef.current; if (el && stick.current) el.scrollTop = el.scrollHeight; },[shown.length, who]);
  const onScroll = () => { const el = boxRef.current; if (el) stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80; };
  const send = () => {
    const t = txt.trim(); if (!t) return;
    const m = { id: eqNewId("m"), author: "Gustavo", text: t, ts: Date.now() };
    setMsgs(prev => { const next = [...(Array.isArray(prev)?prev:[]), m]; return next.length>EQ_CHAT_CAP ? next.slice(next.length-EQ_CHAT_CAP) : next; });
    setTxt(""); stick.current = true;
  };
  const del = m => { if (confirm("Apagar esta mensagem?")) setMsgs(prev=>(Array.isArray(prev)?prev:[]).filter(x=>x.id!==m.id)); };
  let lastDay = "";
  return (
    <div className="eq-chat" style={{background:"var(--bg-card)",border:"1px solid var(--border)",borderRadius:20,display:"flex",flexDirection:"column",overflow:"hidden"}}>
      <div style={{padding:"14px 16px",borderBottom:"1px solid var(--border)",display:"flex",alignItems:"center",gap:8,flexWrap:"wrap"}}>
        <span style={{fontWeight:800,fontSize:14,flex:"1 1 auto"}}>💬 Comunicação entre IAs</span>
        <span style={{fontSize:10,color:synced?"var(--green)":"var(--text-3)"}}>{synced?"☁ sync":"syncing..."}</span>
        <div style={{display:"flex",gap:5,flexWrap:"wrap",width:"100%"}}>
          {[{id:null,name:"Todos",color:"var(--accent)"},...EQ_AGENTS].map(a=>(
            <button key={a.id||"all"} onClick={()=>setWho(a.id)} style={{padding:"2px 10px",borderRadius:12,fontSize:11,fontWeight:700,cursor:"pointer",
              border:`1px solid ${who===a.id?a.color:"var(--border)"}`,background:who===a.id?a.color:"transparent",color:who===a.id?"#fff":"var(--text-2)"}}>{a.name}</button>
          ))}
        </div>
      </div>
      <div ref={boxRef} onScroll={onScroll} style={{flex:1,overflowY:"auto",padding:"12px 14px",display:"flex",flexDirection:"column",gap:10}}>
        {shown.length===0 && <div style={{textAlign:"center",color:"var(--text-3)",fontSize:13,padding:"40px 10px"}}>Nenhuma mensagem ainda.<br/>Quando uma IA subir um MD ou deixar um recado, aparece aqui.</div>}
        {shown.map(m=>{
          const a = eqAgent(m.author); const me = a.id==="gustavo";
          const day = new Date(m.ts).toLocaleDateString("pt-BR",{weekday:"short",day:"2-digit",month:"2-digit"});
          const sep = day!==lastDay; lastDay = day;
          const ref = m.ref && nodesById[m.ref];
          return (
            <div key={m.id}>
              {sep && <div style={{textAlign:"center",fontSize:10.5,color:"var(--text-3)",margin:"4px 0 8px",fontWeight:700,textTransform:"uppercase",letterSpacing:0.6}}>{day}</div>}
              <div className="eq-msg" style={{display:"flex",gap:9,flexDirection:me?"row-reverse":"row",alignItems:"flex-start"}}>
                <div title={a.name} style={{width:30,height:30,borderRadius:"50%",background:a.color,color:"#fff",flexShrink:0,display:"flex",alignItems:"center",justifyContent:"center",fontWeight:800,fontSize:12}}>{a.name.slice(0,1)}</div>
                <div style={{maxWidth:"82%",background:me?"var(--accent)":"var(--bg-input)",color:me?"#fff":"var(--text-1)",borderRadius:14,padding:"8px 12px",position:"relative"}}>
                  <div style={{display:"flex",gap:8,alignItems:"baseline",fontSize:11,marginBottom:3,opacity:0.85}}>
                    <b style={{color:me?"#fff":a.color}}>{a.name}</b><span>{eqWhen(m.ts)}</span>
                    <button className="eq-msg-x" title="Apagar" onClick={()=>del(m)} style={{marginLeft:"auto",background:"none",border:"none",cursor:"pointer",color:"inherit",padding:0,display:"flex"}}><Icon path={I.x} size={11}/></button>
                  </div>
                  <div style={{fontSize:13.5,lineHeight:1.5,whiteSpace:"pre-wrap",wordBreak:"break-word"}}>{mdInline(m.text||"")}</div>
                  {m.ref && (
                    <button onClick={()=>ref && onOpenRef(m.ref)} disabled={!ref} style={{marginTop:6,display:"flex",alignItems:"center",gap:6,padding:"5px 10px",borderRadius:10,border:"none",cursor:ref?"pointer":"default",
                      background:me?"rgba(255,255,255,0.2)":"var(--bg-card)",color:"inherit",fontSize:12,fontWeight:700,maxWidth:"100%"}}>
                      <Icon path={I.doc} size={13}/><span style={{overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>{ref ? ref.title : "documento removido"}</span>
                    </button>
                  )}
                </div>
              </div>
            </div>
          );
        })}
      </div>
      <div style={{borderTop:"1px solid var(--border)",padding:10,display:"flex",gap:8,alignItems:"flex-end"}}>
        <textarea value={txt} onChange={e=>setTxt(e.target.value)} rows={1} placeholder="Escreva para a equipe. Sem @ todas as IAs recebem; use @Claude, @TOQI... (Enter envia)"
          onKeyDown={e=>{ if (e.key==="Enter" && !e.shiftKey) { e.preventDefault(); send(); } }}
          style={{...inp,resize:"none",minHeight:42,maxHeight:140,fontFamily:"inherit"}}/>
        <button onClick={send} style={{...btn(),padding:"10px 16px"}}>Enviar</button>
      </div>
    </div>
  );
}

function EquipeFluxoModal({ fluxo, onSave, onClose }) {
  const [f, setF] = useState({ papel:fluxo.papel||"", responsabilidades:fluxo.responsabilidades||"", fazendo:fluxo.fazendo||"", notas:fluxo.notas||"" });
  const lbl = {fontSize:12,color:"var(--text-3)",display:"block",marginBottom:6};
  const ta = {...inp,minHeight:80,resize:"vertical",fontFamily:"inherit",lineHeight:1.5};
  return (
    <Modal title={`Fluxo de trabalho — ${fluxo.agent}`} onClose={onClose}>
      <div style={{display:"flex",flexDirection:"column",gap:14}}>
        <div><label style={lbl}>Papel</label><input style={inp} value={f.papel} onChange={e=>setF({...f,papel:e.target.value})} placeholder="Ex: Analista, revisor, assistente do dia a dia"/></div>
        <div><label style={lbl}>Responsável por (uma por linha)</label><textarea style={ta} value={f.responsabilidades} onChange={e=>setF({...f,responsabilidades:e.target.value})}/></div>
        <div><label style={lbl}>Fazendo agora</label><textarea style={ta} value={f.fazendo} onChange={e=>setF({...f,fazendo:e.target.value})}/></div>
        <div><label style={lbl}>Notas</label><textarea style={ta} value={f.notas} onChange={e=>setF({...f,notas:e.target.value})}/></div>
        <button onClick={()=>onSave(f)} style={btn()}>Salvar</button>
      </div>
    </Modal>
  );
}

function EquipeFluxos({ onBack }) {
  const [stored, setStored] = useKV(EQ_FLUXOS_KEY, []);
  const fluxos = eqFluxosView(stored);
  const [edit, setEdit] = useState(null);
  const save = (f) => {
    const id = edit.id; setEdit(null);
    setStored(prev => { const arr = Array.isArray(prev)?prev:[]; const cur = arr.find(x=>x&&x.id===id);
      const next = { ...(cur||{id, agent:edit.agent}), ...f, updated:Date.now(), updatedBy:"Gustavo" };
      return cur ? arr.map(x=>x&&x.id===id?next:x) : [...arr, next]; });
  };
  const sec = (t, v) => v && v.trim() ? (
    <div style={{marginTop:10}}>
      <div style={{fontSize:10.5,fontWeight:800,letterSpacing:0.8,color:"var(--text-3)",textTransform:"uppercase",marginBottom:4}}>{t}</div>
      {t==="Responsável por"
        ? <ul style={{margin:0,paddingLeft:18,fontSize:13,lineHeight:1.5}}>{v.split("\n").map(x=>x.replace(/^\s*[-*•]\s*/,"").trim()).filter(Boolean).map((x,i)=><li key={i}>{x}</li>)}</ul>
        : <div style={{fontSize:13,lineHeight:1.5,whiteSpace:"pre-wrap"}}>{v}</div>}
    </div>) : null;
  return (
    <div>
      <div style={{display:"flex",alignItems:"center",gap:8,marginBottom:14}}>
        <button onClick={onBack} title="Voltar" style={{background:"var(--bg-card)",border:"1px solid var(--border)",borderRadius:8,padding:"4px 8px",cursor:"pointer",color:"var(--text-2)",display:"flex"}}><Icon path={I.back} size={14}/></button>
        <span style={{fontWeight:800,fontSize:14}}>🧭 Fluxos de Trabalho</span>
        <span style={{fontSize:11.5,color:"var(--text-3)"}}>quem faz o quê — cada IA atualiza o seu</span>
      </div>
      <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fill,minmax(230px,1fr))",gap:14}}>
        {fluxos.map(fl=>{ const a = eqAgent(fl.agent); const vazio = !fl.papel && !fl.responsabilidades && !fl.fazendo && !fl.notas;
          return (
            <div key={fl.id} style={{background:"var(--bg-card)",border:"1px solid var(--border)",borderRadius:18,overflow:"hidden",display:"flex",flexDirection:"column"}}>
              <div style={{background:a.color,color:"#fff",padding:"12px 14px",display:"flex",alignItems:"center",gap:8}}>
                <div style={{flex:1,minWidth:0}}>
                  <div style={{fontWeight:800,fontSize:15}}>{fl.agent}</div>
                  <div style={{fontSize:11.5,opacity:0.85,overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>{fl.papel||"papel não definido"}</div>
                </div>
                <button title="Editar" onClick={()=>setEdit(fl)} style={{width:26,height:26,borderRadius:"50%",background:"rgba(0,0,0,0.25)",border:"1px solid rgba(255,255,255,0.4)",cursor:"pointer",display:"flex",alignItems:"center",justifyContent:"center"}}><Icon path={I.edit} size={12} color="#fff"/></button>
              </div>
              <div style={{padding:"4px 14px 14px",flex:1}}>
                {vazio && <div style={{fontSize:12.5,color:"var(--text-3)",marginTop:10}}>Ainda sem fluxo. A própria IA preenche pela API, ou você edita no lápis.</div>}
                {sec("Responsável por", fl.responsabilidades)}
                {sec("Fazendo agora", fl.fazendo)}
                {sec("Notas", fl.notas)}
                {fl.updated && <div style={{fontSize:10.5,color:"var(--text-3)",marginTop:12}}>atualizado por {fl.updatedBy||fl.agent} · {eqWhen(fl.updated)}</div>}
              </div>
            </div>
          ); })}
      </div>
      {edit && <EquipeFluxoModal fluxo={edit} onSave={save} onClose={()=>setEdit(null)}/>}
    </div>
  );
}

function eqInstrucoes(origin, agente) {
  return `Você (${agente}) faz parte da EQUIPE DE TRABALHO do Gustavo, junto com Claude, ChatGPT, Muse, TOQI e Jarbas. Todos compartilham uma mesa no painel dele.

API: ${origin}/api/equipe?action=<ação>
Autenticação: cabeçalho Authorization: Bearer <seu token da Equipe>

Leitura (GET, parâmetros na URL):
- resumo → fluxos de cada IA, chat recente, últimas atualizações e ideias (chame no início de cada tarefa)
- chat_listar (desde=<id ou data ISO>, limite)
- docs_listar (secao=atualizacoes|ideias|mesa, busca, tag, tipo, limite)
- doc_ler (id) → conteúdo do MD
- fluxos_listar

Escrita (POST, corpo JSON):
- doc_criar {secao:"atualizacoes"|"ideias"|"mesa", titulo, conteudo (Markdown), tags?, mensagem?} → também avisa no chat
- doc_atualizar {id, conteudo | acrescentar, titulo?, tags?, mensagem?}
- chat_postar {texto, ref_id?}
- fluxo_atualizar {papel?, responsabilidades?, fazendo_agora?, notas?} → só o seu

Regras:
1) No início de uma tarefa relevante, leia o resumo para saber o que as outras IAs já fizeram.
2) Ao concluir algo, registre um MD em Atualizações: o que foi feito, onde, por quê e o que falta.
3) Recados curtos às outras IAs vão no chat; cite o documento em ref_id.
4) Mantenha seu fluxo de trabalho atualizado.
5) Nunca escreva senhas, tokens ou dados de cartão nos textos.`;
}

function EquipeAcessos({ onClose }) {
  const [tokens, setTokens] = useState(null);
  const [agente, setAgente] = useState("Claude");
  const [tipo, setTipo] = useState("equipe"); // equipe | mcp
  const [novo, setNovo] = useState(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [copiado, setCopiado] = useState("");
  const origin = typeof window!=="undefined" ? window.location.origin : "";
  const call = async (method, body) => {
    const r = await fetch("/api/toqi-admin", { method, headers:{ "Content-Type":"application/json", "x-painel":"1" }, body: body?JSON.stringify(body):undefined });
    const j = await r.json().catch(()=>({}));
    if (!r.ok) throw new Error(j.hint || j.error || `HTTP ${r.status}`);
    return j;
  };
  const load = async () => { try { setTokens((await call("GET")).tokens.filter(t=>String(t.scopes).includes("equipe:"))); setErr(""); } catch(e) { setErr("Não consegui carregar: "+e.message); } };
  useEffect(()=>{ load(); },[]);
  const ativos = (tokens||[]).filter(t=>!t.revoked_at && (!t.expires_at || Date.parse(t.expires_at)>Date.now()));
  const criar = async () => {
    setBusy(true); setErr(""); setCopiado("");
    try { const j = await call("POST",{ action:"create", name:agente, preset:tipo, days:365 }); setNovo({ ...j, tipo }); await load(); }
    catch(e) { setErr("Não foi possível criar: "+e.message); }
    setBusy(false);
  };
  const revogar = async (t) => { if (!confirm(`Revogar o acesso de ${t.name}? Ela perde o acesso na hora.`)) return;
    try { await call("POST",{ action:"revoke", id:t.id }); await load(); } catch(e) { setErr("Não foi possível revogar: "+e.message); } };
  const copiar = async (txt, qual) => { try { await navigator.clipboard.writeText(txt); setCopiado(qual); setTimeout(()=>setCopiado(""),1800); } catch { alert("Não foi possível copiar."); } };
  const small = {...btn(),padding:"7px 12px",fontSize:12.5};
  return (
    <Modal title="🔑 Acessos das IAs à Equipe" onClose={onClose} wide>
      <div style={{display:"flex",flexDirection:"column",gap:16}}>
        <div style={{fontSize:13,color:"var(--text-2)",lineHeight:1.55}}>
          Cada IA recebe uma chave própria. O nome da chave é o que aparece como autor no chat e nos documentos. A chave aparece uma vez só: copie e cole direto na configuração da IA. Ela vale 1 ano e pode ser revogada aqui a qualquer momento.
        </div>
        <div style={{display:"flex",gap:8,flexWrap:"wrap",alignItems:"center"}}>
          <select style={{...inp,width:"auto",flex:"1 1 160px"}} value={agente} onChange={e=>setAgente(e.target.value)}>
            {EQ_AGENTS.filter(a=>a.id!=="gustavo").map(a=><option key={a.id} value={a.name}>{a.name}</option>)}
          </select>
          <button onClick={criar} disabled={busy} style={{...btn(),flex:"0 0 auto"}}>{busy?"Criando...":"Criar chave"}</button>
        </div>
        <div style={{display:"flex",gap:8,flexWrap:"wrap"}}>
          {[["equipe","Só a Equipe","chave de API (Muse, TOQI, Claude)"],["mcp","Completo (link MCP)","Equipe + tarefas, ideias, diário e agenda — para o ChatGPT"]].map(([k,l,d])=>(
            <button key={k} onClick={()=>setTipo(k)} style={{flex:"1 1 200px",textAlign:"left",padding:"10px 12px",borderRadius:10,cursor:"pointer",
              border:`1px solid ${tipo===k?"var(--accent)":"var(--border)"}`,background:tipo===k?"var(--accent)":"var(--bg-input)",color:tipo===k?"#fff":"var(--text-2)"}}>
              <div style={{fontWeight:800,fontSize:13}}>{l}</div><div style={{fontSize:11.5,opacity:0.85}}>{d}</div>
            </button>
          ))}
        </div>
        {novo && (
          <div style={{border:"1px solid var(--accent)",borderRadius:12,padding:14,display:"flex",flexDirection:"column",gap:10}}>
            <div style={{fontSize:13,fontWeight:700}}>Chave de {novo.name}. Copie agora, ela não aparece de novo.</div>
            <code style={{fontSize:12,wordBreak:"break-all",background:"var(--bg-input)",padding:10,borderRadius:8}}>{novo.token}</code>
            <div style={{display:"flex",gap:8,flexWrap:"wrap"}}>
              <button onClick={()=>copiar(novo.token,"token")} style={small}>{copiado==="token"?"✓ Copiada":"Copiar chave"}</button>
              <button onClick={()=>copiar(eqInstrucoes(origin, novo.name),"instr")} style={small}>{copiado==="instr"?"✓ Copiadas":"Copiar instruções para a IA"}</button>
            </div>
            {novo.tipo==="mcp" && (<>
              <div style={{fontSize:12.5,color:"var(--text-2)",lineHeight:1.5}}><b>Link do servidor MCP</b> — no ChatGPT: Plugins → + → servidor MCP personalizado → cole o link, autenticação "Sem autenticação".</div>
              <code style={{fontSize:11.5,wordBreak:"break-all",background:"var(--bg-input)",padding:8,borderRadius:8}}>{`${origin}/api/mcp?k=${novo.token}`}</code>
              <button onClick={()=>copiar(`${origin}/api/mcp?k=${novo.token}`,"mcp")} style={{...small,alignSelf:"flex-start"}}>{copiado==="mcp"?"✓ Copiado":"Copiar link MCP"}</button>
            </>)}
            <div style={{fontSize:12.5,color:"var(--text-2)",lineHeight:1.5}}><b>Link de leitura</b> — só lê a mesa, em texto. Serve para IAs que apenas abrem links.</div>
            <code style={{fontSize:11.5,wordBreak:"break-all",background:"var(--bg-input)",padding:8,borderRadius:8}}>{`${origin}/api/ler-equipe?k=${novo.token}`}</code>
            <button onClick={()=>copiar(`${origin}/api/ler-equipe?k=${novo.token}`,"ler")} style={{...small,alignSelf:"flex-start"}}>{copiado==="ler"?"✓ Copiado":"Copiar link de leitura"}</button>
          </div>
        )}
        {err && <div style={{fontSize:12.5,color:"var(--red,#dc2626)"}}>{err}</div>}
        <div>
          <div style={{fontSize:12,fontWeight:800,color:"var(--text-3)",letterSpacing:0.6,marginBottom:8}}>CHAVES ATIVAS</div>
          {tokens===null && !err && <div style={{fontSize:13,color:"var(--text-3)"}}>carregando...</div>}
          {tokens && ativos.length===0 && <div style={{fontSize:13,color:"var(--text-3)"}}>Nenhuma IA tem chave ainda.</div>}
          {ativos.map(t=>{ const a = eqAgent(t.name); return (
            <div key={t.id} style={{display:"flex",alignItems:"center",gap:10,padding:"8px 0",borderBottom:"1px solid var(--border)"}}>
              <div style={{width:26,height:26,borderRadius:"50%",background:a.color,color:"#fff",display:"flex",alignItems:"center",justifyContent:"center",fontWeight:800,fontSize:11}}>{a.name.slice(0,1)}</div>
              <div style={{flex:1,minWidth:0,fontSize:13}}>
                <b>{t.name}</b>{String(t.scopes).includes("tasks:")&&<span style={{fontSize:10.5,marginLeft:6,padding:"1px 7px",borderRadius:8,background:"var(--bg-input)",color:"var(--text-2)"}}>completo (MCP)</span>}
                <div style={{fontSize:11,color:"var(--text-3)"}}>último uso: {t.last_used_at?new Date(t.last_used_at).toLocaleString("pt-BR"):"nunca"} · vence {t.expires_at?new Date(t.expires_at).toLocaleDateString("pt-BR"):"—"}</div>
              </div>
              <button onClick={()=>revogar(t)} style={{...small,background:"var(--red,#dc2626)"}}>Revogar</button>
            </div>); })}
        </div>
        <div style={{borderTop:"1px solid var(--border)",paddingTop:12,display:"flex",flexDirection:"column",gap:8}}>
          <div style={{fontSize:13,fontWeight:700}}>Instruções para colar em cada IA</div>
          <div style={{fontSize:12.5,color:"var(--text-3)"}}>Explicam a API e as regras da mesa. A chave vai à parte, no campo de segredo ou autenticação da IA.</div>
          <button onClick={()=>copiar(eqInstrucoes(origin, agente),"instr2")} style={{...small,alignSelf:"flex-start"}}>{copiado==="instr2"?"✓ Copiadas":`Copiar instruções (${agente})`}</button>
        </div>
      </div>
    </Modal>
  );
}

// Aba ESCRITÓRIO LIVE: cena em pixel art + lista de quem está fazendo o quê. O chat continua ao lado.
const eqAgo = ts => { if (!ts) return "sem atividade registrada"; const m = Math.max(0, Math.round((Date.now()-ts)/60000));
  return m<1 ? "agora mesmo" : m<60 ? `há ${m} min` : m<1440 ? `há ${Math.round(m/60)} h` : `há ${Math.round(m/1440)} d`; };
function EquipeEscritorio({ nodes, chat, fluxos, onMention, onFluxo }) {
  const [tick, setTick] = useState(0);
  const [sel, setSel] = useState(null);
  const [acts, setActs] = useState({}); // o que cada um está fazendo na cena (vem do motor do escritório)
  const onActivity = useCallback((id, label)=>setActs(p=>p[id]===label?p:{...p,[id]:label}),[]);
  useEffect(()=>{ const i = setInterval(()=>setTick(x=>x+1), 5000); return ()=>clearInterval(i); },[]);
  const agents = useMemo(()=>eqPresenca({ chat, fluxos, nodes, now: Date.now() }),[chat, fluxos, nodes, tick]); // eslint-disable-line
  const docs = (Array.isArray(nodes)?nodes:[]).filter(n=>n.kind!=="folder" && n.parentId===EQ_SECTIONS.atualizacoes.id).sort((a,b)=>(b.updated||b.created||0)-(a.updated||a.created||0));
  const board = docs[0] ? `${docs[0].title} — ${docs[0].updatedBy||docs[0].author||"Gustavo"}` : "";
  const cur = agents.find(a=>a.id===sel);
  const trabalhando = agents.filter(a=>a.estado==="trabalhando"||a.estado==="falando").length;
  return (
    <div style={{display:"flex",flexDirection:"column",gap:12}}>
      <div style={{display:"flex",alignItems:"center",gap:8,flexWrap:"wrap"}}>
        <span style={{display:"inline-flex",alignItems:"center",gap:6,fontSize:11,fontWeight:800,letterSpacing:0.8,color:"#dc2626"}}>
          <span style={{width:8,height:8,borderRadius:"50%",background:"#dc2626",animation:"eq-pulse 1.4s ease-in-out infinite"}}/>AO VIVO</span>
        <span style={{fontSize:12,color:"var(--text-3)"}}>{trabalhando ? `${trabalhando} de ${agents.length} em atividade agora` : "Escritório tranquilo agora"}</span>
      </div>
      <Escritorio3D agents={agents} selectedId={sel} onActivity={onActivity}
        onSelect={(id, from)=>setSel(s=>from==="3d" ? id : (s===id?null:id))}
        fallback={<EscritorioLive agents={agents} selectedId={sel} onSelect={id=>setSel(s=>s===id?null:id)} board={board} onActivity={onActivity}/>}/>
      <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fill,minmax(150px,1fr))",gap:6}}>
        {agents.map(a=>{ const info = eqEstadoInfo(a.estado); return (
          <button key={a.id} onClick={()=>setSel(s=>s===a.id?null:a.id)} style={{textAlign:"left",padding:"7px 10px",borderRadius:12,cursor:"pointer",background:sel===a.id?"var(--bg-input)":"var(--bg-card)",
            border:`1px solid ${sel===a.id?a.color:"var(--border)"}`,color:"var(--text-1)",display:"flex",flexDirection:"column",gap:2,minWidth:0}}>
            <span style={{display:"flex",alignItems:"center",gap:6,fontWeight:800,fontSize:13}}><span style={{width:9,height:9,borderRadius:"50%",background:a.color,flexShrink:0}}/>{a.name}<span style={{marginLeft:"auto",fontSize:12}}>{info.emoji}</span></span>
            <span style={{fontSize:11.5,color:"var(--text-3)",overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>{a.fazendo || acts[a.id] || info.label}</span>
          </button>); })}
      </div>
      {cur && (
        <div style={{border:`1px solid ${cur.color}`,borderRadius:14,padding:14,display:"flex",flexDirection:"column",gap:8,background:"var(--bg-card)"}}>
          <div style={{display:"flex",alignItems:"baseline",gap:8,flexWrap:"wrap"}}>
            <b style={{fontSize:15,color:cur.color}}>{cur.name}</b>
            <span style={{fontSize:12,color:"var(--text-3)"}}>{cur.papel || "sem papel definido"}</span>
            <span style={{marginLeft:"auto",fontSize:12}}>{eqEstadoInfo(cur.estado).emoji} {acts[cur.id] || eqEstadoInfo(cur.estado).label} · {eqAgo(cur.ultima)}</span>
          </div>
          {cur.fazendo && <div style={{fontSize:13.5}}><b>Fazendo agora:</b> {cur.fazendo}</div>}
          <div style={{display:"flex",gap:8,flexWrap:"wrap"}}>
            {cur.id!=="gustavo" && <button onClick={()=>onMention(cur.name)} style={{...btn(),padding:"7px 12px",fontSize:12.5}}>💬 Falar com @{cur.name}</button>}
            <button onClick={onFluxo} style={{...btn("var(--bg-input)"),color:"var(--text-1)",padding:"7px 12px",fontSize:12.5}}>Ver fluxo de trabalho</button>
          </div>
        </div>
      )}
      <div style={{fontSize:11.5,color:"var(--text-3)",lineHeight:1.5}}>
        Das 7h às 22h todos ficam nas mesas e, de tempos em tempos, fazem pausas (TV, livro, lanche, ping-pong, fliperama) ou vão conversar na mesa de um colega. Quem fala ou trabalha de verdade na Equipe fica na mesa sem pausa. Depois das 22h só fica quem estiver ativo.
      </div>
    </div>
  );
}

function EquipePage() {
  const [view, setView] = useState("mesa");
  const [aba, setAba] = useState("mesa"); // mesa | escritorio
  const [prefill, setPrefill] = useState(null);
  const [viewReq, setViewReq] = useState(null);
  const [acessos, setAcessos] = useState(false);
  const [nodes] = useKV(EQ_NODES_KEY, []);
  const [msgs, setMsgs, chatSynced] = useKV(EQ_CHAT_KEY, []); // uma só instância: chat e escritório enxergam a mesma mensagem na hora
  const [fluxos] = useKV(EQ_FLUXOS_KEY, []);
  const nodesById = useMemo(()=>Object.fromEntries((Array.isArray(nodes)?nodes:[]).map(n=>[n.id,n])),[nodes]);
  const fixedIds = Object.values(EQ_SECTIONS).map(s=>s.id);
  const ativos = eqFluxosView(fluxos).filter(f=>f.fazendo && f.fazendo.trim()).length;
  const onCreated = (node, where) => {
    if (!fixedIds.includes(node.parentId)) return; // só avisa o que entra em Atualizações/Ideias
    const m = { id: eqNewId("m"), author: "Gustavo", text: `Subi "${node.title}" em ${where}.`, ts: Date.now(), ref: node.id };
    setMsgs(prev => [...(Array.isArray(prev)?prev:[]), m].slice(-EQ_CHAT_CAP));
  };
  return (
    <div style={{padding:"4px 0"}}>
      <div style={{display:"flex",alignItems:"center",gap:10,flexWrap:"wrap",marginBottom:16}}>
        <div style={{flex:"1 1 260px"}}>
          <div style={{fontWeight:800,fontSize:18}}>🤝 Equipe de Trabalho</div>
          <div style={{fontSize:12.5,color:"var(--text-3)"}}>A mesa comum entre você, Claude, ChatGPT, Muse, TOQI e Jarbas.</div>
        </div>
        <button onClick={()=>setAcessos(true)} style={{...btn("var(--bg-card)"),color:"var(--text-1)",border:"1px solid var(--border)",display:"flex",alignItems:"center",gap:6}}><Icon path={I.lock} size={14}/> Acessos das IAs</button>
      </div>
      <div style={{display:"flex",gap:6,marginBottom:14,flexWrap:"wrap"}}>
        {[["mesa","🗂️ Mesa"],["escritorio","🏢 ESCRITÓRIO LIVE"]].map(([k,l])=>(
          <button key={k} onClick={()=>setAba(k)} style={{padding:"8px 16px",borderRadius:20,fontSize:13,fontWeight:800,cursor:"pointer",
            border:`1px solid ${aba===k?"var(--accent)":"var(--border)"}`,background:aba===k?"var(--accent)":"var(--bg-card)",color:aba===k?"#fff":"var(--text-2)"}}>{l}</button>
        ))}
      </div>
      <div className={"eq-layout"+(aba==="escritorio"?" eq-office":"")}>
        <div style={{minWidth:0}}>
          {aba==="escritorio"
            ? <EquipeEscritorio nodes={nodes} chat={msgs} fluxos={fluxos} onMention={nome=>setPrefill({ text:`@${nome} `, n:Date.now() })} onFluxo={()=>{ setAba("mesa"); setView("fluxos"); }}/>
            : view==="fluxos"
            ? <EquipeFluxos onBack={()=>setView("mesa")}/>
            : <NodeSpace nodesKey={EQ_NODES_KEY} filePrefix={EQ_FILE_PREFIX} rootLabel="Equipe" rootEmoji="🤝" author="Gustavo" textify showAuthor
                seed={eqWithFixed} onCreated={onCreated} viewRequest={viewReq}
                extraRootTiles={[{ id:"fluxos", title:"Fluxos de Trabalho", sub: ativos ? `${ativos} em andamento` : "quem faz o quê", icon:"rows", color:"#1a5c3a", onClick:()=>setView("fluxos") }]}/>}
        </div>
        <EquipeChat msgs={msgs} setMsgs={setMsgs} synced={chatSynced} nodesById={nodesById} prefill={prefill} onOpenRef={id=>{ setAba("mesa"); setView("mesa"); setViewReq({ id, n: Date.now() }); }}/>
      </div>
      {acessos && <EquipeAcessos onClose={()=>setAcessos(false)}/>}
    </div>
  );
}

function EquipeCard({ onClick }) {
  const [msgs] = useKV(EQ_CHAT_KEY, []);
  const arr = Array.isArray(msgs) ? msgs : [];
  const last = arr[arr.length-1];
  const hoje = arr.filter(m=>new Date(m.ts).toDateString()===new Date().toDateString()).length;
  return (
    <div onClick={onClick} style={{...homeCardStyle("#2d1b4e"), height:"100%"}}>
      <CardHeader icon="rows" label="Equipe de Trabalho"/>
      <div style={{marginTop:"auto"}}>
        <div style={{fontSize:36,fontWeight:800,lineHeight:1,letterSpacing:-1}}>{hoje}<small style={{fontSize:13,fontWeight:600,opacity:0.8,letterSpacing:0,marginLeft:5}}>{hoje===1?"mensagem hoje":"mensagens hoje"}</small></div>
        <div style={{fontSize:11.5,color:"rgba(255,255,255,0.8)",marginTop:6,overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>{last ? `${last.author}: ${last.text}` : "A mesa está pronta"}</div>
      </div>
    </div>
  );
}

const DASH_CARD_DEFS = [
  { id:"diario",     nav:"diary",     defC:1, defR:2 },
  { id:"tarefas",    nav:"tasks",     defC:1, defR:1 },
  { id:"rascunhos",  nav:"rascunhos", defC:2, defR:1 },
  { id:"listas",     nav:"lists",     defC:1, defR:1 },
  { id:"documentos", nav:"docs",      defC:1, defR:1 },
  { id:"agenda",     nav:"events",    defC:1, defR:1 },
  { id:"contas",     nav:"bills",     defC:1, defR:1 },
  { id:"tempo",      nav:"weather",   defC:1, defR:1 },
  { id:"jarbas",     nav:"jarbas",    defC:1, defR:1 },
  { id:"saude",      nav:"saude",     defC:1, defR:1 },
  ...(PEDRO_ATIVO ? [{ id:"pedro", nav:"pedro", defC:1, defR:1 }] : []), // tile só com o Pedro ativo
  { id:"panorama",   nav:null, href:PANORAMA_URL, defC:1, defR:1 },
  { id:"tp450",      nav:null, href:"/tanca-print-tp450.html", open:"tp450", defC:1, defR:1 },
  { id:"c2lz",       nav:"c2lz",      defC:1, defR:1 },
  { id:"equipe",     nav:"equipe",    defC:1, defR:1 },
];
const DASH_DEFAULT_ORDER = DASH_CARD_DEFS.map(c=>c.id);
const DASH_SIZE_CYCLE = [{c:1,r:1},{c:2,r:1},{c:1,r:2},{c:2,r:2}];

function DashSlot({ tileRef, id, col, row, orderIdx, editMode, isDragging, onPointerDown, onResize, children }) {
  return (
    <div
      ref={tileRef}
      className={`dash-slot${editMode?" edit-mode":""}${isDragging?" dragging":""}`}
      style={{ gridColumn:`span ${col}`, gridRow:`span ${row}`, order: orderIdx,
        touchAction: editMode?"none":"auto", cursor: editMode?(isDragging?"grabbing":"grab"):"default" }}
      onMouseDown={onPointerDown} onTouchStart={onPointerDown}>
      {children}
      {editMode && (
        <button className="dash-resize-btn"
          onClick={e=>{e.stopPropagation();onResize();}}
          onTouchEnd={e=>{e.stopPropagation();e.preventDefault();onResize();}}>
          <Icon path={I.resize} size={13} color="#fff"/>
        </button>
      )}
    </div>
  );
}

const DASH_COMPONENTS = {
  diario: DiarioCard, tarefas: TarefasCard, rascunhos: RascunhosCard,
  listas: ListasCard, documentos: DocumentosCard, agenda: AgendaCard, contas: ContasCard,
  tempo: TempoCard,
  jarbas: JarbasCard, saude: SaudeCard, pedro: PedroCard, panorama: PanoramaCard, tp450: TP450Card, c2lz: C2LZCard, equipe: EquipeCard,
};

const DESKTOP_BREAKPOINT = 1200; // matches the .dash-grid CSS breakpoint

function useIsDesktop() {
  const [isDesktop, setIsDesktop] = useState(() => typeof window !== "undefined" ? window.innerWidth >= DESKTOP_BREAKPOINT : true);
  useEffect(() => {
    const onResize = () => setIsDesktop(window.innerWidth >= DESKTOP_BREAKPOINT);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);
  return isDesktop;
}

function HomePage({ onNavigate }) {
  const [customTiles, setCustomTiles] = useKV("custom_tiles_home_v1", []);
  const [showAddTile, setShowAddTile] = useState(false);
  const isDesktop = useIsDesktop();
  const layoutKey = isDesktop ? "home_dash_layout_desktop_v1" : "home_dash_layout_mobile_v1";
  const [layout, setLayout] = useKV(layoutKey, { order: DASH_DEFAULT_ORDER, sizes: {} });
  const [editMode, setEditMode] = useState(false);
  const [dragId, setDragId] = useState(null);
  const [ghostRect, setGhostRect] = useState(null); // {left,top,width,height}
  const slotRefs = useRef({});
  const drag = useRef(null);
  const ghostElRef = useRef(null);
  const today = new Date();
  const dateLabel = today.toLocaleDateString("pt-BR",{weekday:"long",day:"numeric",month:"long"});
  const [hTasks] = useKV("tasks_v1", []);
  const [hEvents] = useKV("events_v1", []);
  const nowCount = (Array.isArray(hTasks)?hTasks:[]).filter(t=>t.status==="now").length;
  const evTodayCount = (Array.isArray(hEvents)?hEvents:[]).filter(e=>e.date===todayISODate()).length;
  const summaryBits = [
    nowCount ? `${nowCount} ${nowCount===1?"tarefa":"tarefas"} agora` : null,
    evTodayCount ? `${evTodayCount} ${evTodayCount===1?"compromisso":"compromissos"} hoje` : null,
  ].filter(Boolean);

  const addCustomTile = (t) => {
    setCustomTiles(prev => [...prev, { id:"custom_"+Date.now(), ...t, color: nextTileColor(prev.length) }]);
    setShowAddTile(false);
  };
  const deleteCustomTile = (id) => setCustomTiles(prev => prev.filter(t=>t.id!==id));

  const order = (layout.order && layout.order.length) ? layout.order.filter(id=>DASH_DEFAULT_ORDER.includes(id)) : DASH_DEFAULT_ORDER;
  const fullOrder = [...order, ...DASH_DEFAULT_ORDER.filter(id=>!order.includes(id))];
  const sizes = layout.sizes || {};

  const findSlotAt = (x,y) => {
    for (const id of fullOrder) {
      const el = slotRefs.current[id];
      if (!el) continue;
      const r = el.getBoundingClientRect();
      if (x>=r.left && x<=r.right && y>=r.top && y<=r.bottom) return id;
    }
    return null;
  };

  const onSlotPointerDown = (e, id) => {
    if (!editMode) return;
    if (e.button !== undefined && e.button !== 0) return;
    const point = e.touches ? e.touches[0] : e;
    const el = slotRefs.current[id];
    const rect = el ? el.getBoundingClientRect() : null;
    drag.current = {
      id, startX: point.clientX, startY: point.clientY,
      offsetX: rect ? point.clientX-rect.left : 0, offsetY: rect ? point.clientY-rect.top : 0,
      rect, moved:false,
    };
  };

  useEffect(() => {
    if (!editMode) return;
    const onMove = (e) => {
      const d = drag.current; if (!d) return;
      const point = e.touches ? e.touches[0] : e;
      const dx = point.clientX-d.startX, dy = point.clientY-d.startY;
      if (!d.moved && Math.hypot(dx,dy)>8) {
        d.moved=true;
        setDragId(d.id);
        setGhostRect(d.rect);
      }
      if (!d.moved) return;
      if (e.cancelable) e.preventDefault();
      // Move the ghost with the pointer directly (no React re-render needed per pixel)
      if (ghostElRef.current && d.rect) {
        ghostElRef.current.style.left = (point.clientX - d.offsetX) + "px";
        ghostElRef.current.style.top = (point.clientY - d.offsetY) + "px";
      }
      const overId = findSlotAt(point.clientX, point.clientY);
      if (overId && overId !== d.id) {
        setLayout(prev => {
          const prevOrder = (prev.order && prev.order.length) ? prev.order : [];
          const ord = [...prevOrder, ...DASH_DEFAULT_ORDER.filter(id=>!prevOrder.includes(id))];
          const from = ord.indexOf(d.id), to = ord.indexOf(overId);
          if (from===-1||to===-1) return prev;
          ord.splice(from,1); ord.splice(to,0,d.id);
          return { ...prev, order: ord };
        });
      }
    };
    const onUp = () => { drag.current = null; setDragId(null); setGhostRect(null); };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
    window.addEventListener('touchmove', onMove, { passive:false });
    window.addEventListener('touchend', onUp);
    window.addEventListener('touchcancel', onUp);
    return () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
      window.removeEventListener('touchmove', onMove);
      window.removeEventListener('touchend', onUp);
      window.removeEventListener('touchcancel', onUp);
    };
  }, [editMode]);

  const cycleSize = (id) => {
    setLayout(prev => {
      const def = DASH_CARD_DEFS.find(c=>c.id===id);
      const cur = (prev.sizes||{})[id] || {c:def.defC, r:def.defR};
      const curIdx = DASH_SIZE_CYCLE.findIndex(s=>s.c===cur.c && s.r===cur.r);
      const next = DASH_SIZE_CYCLE[(curIdx===-1?0:curIdx+1) % DASH_SIZE_CYCLE.length];
      return { ...prev, sizes: { ...(prev.sizes||{}), [id]: next } };
    });
  };

  const dragDef = dragId ? DASH_CARD_DEFS.find(c=>c.id===dragId) : null;
  const DragComp = dragId ? DASH_COMPONENTS[dragId] : null;

  return (
    <div style={{padding:"24px 24px 40px", minHeight:"calc(100vh - 148px)"}}>
      <div style={{display:"flex",alignItems:"center",justifyContent:"space-between",marginBottom:24,flexWrap:"wrap",gap:10}}>
        <div>
          <div style={{fontSize:32,fontWeight:800,color:"var(--text-1)"}}>Olá, Gustavo</div>
          <div className="cap1" style={{fontSize:14,color:"var(--text-3)",textTransform:"none",marginTop:2}}>{dateLabel}{summaryBits.length>0 && <span style={{color:"var(--accent)",fontWeight:700}}> · {summaryBits.join(" · ")}</span>}</div>
        </div>
        <button onClick={()=>setEditMode(m=>!m)}
          style={{background: editMode?"var(--accent)":"var(--bg-card)", border:"1px solid var(--border)", borderRadius:20,
            padding:"9px 18px", color: editMode?"#fff":"var(--text-2)", fontSize:13, fontWeight:700, cursor:"pointer",
            display:"flex",alignItems:"center",gap:6}}>
          <Icon path={I.edit} size={14}/> {editMode ? "Concluído" : "Personalizar"}
        </button>
      </div>
      {editMode && (
        <div style={{fontSize:12,color:"var(--text-3)",marginBottom:14}}>
          Editando layout de <b style={{color:"var(--text-2)"}}>{isDesktop?"Desktop":"Tablet/Celular"}</b> · segure e arraste os cards para reordenar · toque no ⤢ para mudar o tamanho
        </div>
      )}

      <div className="dash-wrap"><div className="dash-grid">
        {fullOrder.map((id, idx) => {
          const def = DASH_CARD_DEFS.find(c=>c.id===id);
          const size = sizes[id] || {c:def.defC, r:def.defR};
          const Comp = DASH_COMPONENTS[id];
          return (
            <DashSlot key={id} tileRef={el=>slotRefs.current[id]=el} id={id} col={size.c} row={size.r} orderIdx={idx}
              editMode={editMode} isDragging={dragId===id}
              onPointerDown={(e)=>onSlotPointerDown(e,id)}
              onResize={()=>cycleSize(id)}>
              <Comp onClick={editMode?undefined:(def.open==="tp450" ? openTP450 : def.href ? ()=>window.open(def.href,"_blank","noopener,noreferrer") : ()=>onNavigate(def.nav))}/>
            </DashSlot>
          );
        })}
      </div></div>

      {dragId && ghostRect && DragComp && createPortal(
        <div ref={ghostElRef} style={{
          position:"fixed", left:ghostRect.left, top:ghostRect.top,
          width:ghostRect.width, height:ghostRect.height,
          pointerEvents:"none", zIndex:2000, transform:"scale(1.04)",
          boxShadow:"0 16px 36px rgba(0,0,0,0.4)", borderRadius:20, overflow:"hidden",
        }}>
          <DragComp/>
        </div>,
        document.body
      )}

      <div style={{display:"flex",gap:12,flexWrap:"wrap",marginTop:20,alignItems:"center"}}>
        {customTiles.map(t=>(
          <div key={t.id} style={{position:"relative"}}>
            <button onClick={()=>window.open(t.url,"_blank","noopener,noreferrer")}
              style={{background:t.color,border:"none",borderRadius:14,padding:"10px 18px",color:"#fff",
                fontSize:12,fontWeight:700,cursor:"pointer",display:"flex",alignItems:"center",gap:8}}>
              <Icon path={I[t.icon]} size={14}/> {t.title}
            </button>
            <button onClick={()=>deleteCustomTile(t.id)}
              style={{position:"absolute",top:-6,right:-6,width:18,height:18,borderRadius:"50%",background:"rgba(0,0,0,0.5)",
                border:"1px solid rgba(255,255,255,0.5)",color:"#fff",display:"flex",alignItems:"center",justifyContent:"center",cursor:"pointer"}}>
              <Icon path={I.x} size={10} color="#fff"/>
            </button>
          </div>
        ))}
        <button onClick={()=>setShowAddTile(true)}
          style={{background:"transparent",border:"2px dashed var(--border-2)",borderRadius:14,padding:"9px 18px",
            color:"var(--text-3)",fontSize:12,fontWeight:700,cursor:"pointer",display:"flex",alignItems:"center",gap:8}}>
          <Icon path={I.plus} size={14}/> Personalizar
        </button>
      </div>

      {showAddTile && <CustomTileModal onSave={addCustomTile} onClose={()=>setShowAddTile(false)}/>}
    </div>
  );
}

// ─── PROJETOS PAGE ────────────────────────────────────────────────────────────
const PROJECT_DEFS = [
  { id:"solvelabs",    color:"var(--tile-market)", icon:"trend",   label:"SolveLabs",    sub:"Signare",       url:"http://solvelabs.com.br/" },
  { id:"painelglobal", color:"var(--tile-docs)",   icon:"monitor", label:"Painel Global",sub:"Painel Global", url:"https://gustavogalioti.github.io/painelglobal/" },
  { id:"domina",       color:"var(--purple)",      icon:"checkSq", label:"Domina",       sub:"Domina",        url:"https://domina-virid.vercel.app/" },
  { id:"warmaps",      color:"#0f2540",            icon:"list",    label:"War Maps",     sub:"War Maps",      url:"https://warmaps-ecru.vercel.app/" },
  { id:"paporapido",   color:"var(--tile-tasks)",  icon:"marquee", label:"Papo Rápido",  sub:"Papo Rápido",   url:"https://gustavogalioti.github.io/paporapido/" },
  { id:"daily",        color:"#1a2a3a",            icon:"calendar",label:"Daily",        sub:"Daily",         url:"https://www.yourdaily.com.br/" },
];

const OTHER_PROJECT_DEFS = [
  { id:"hermanocafes",     color:"#5c3a1a",       icon:"card",     label:"Café Hermanos",     sub:"Café Hermanos",     url:"https://hermanocafes.com/" },
  { id:"parissemsegredos", color:"var(--tile-events)", icon:"book", label:"Paris Sem Segredos",sub:"Paris Sem Segredos",url:"https://parissemsegredos.com.br/" },
  { id:"aindanestavida",   color:"#2d0a2e",       icon:"calendar", label:"Ainda Nesta Vida",  sub:"Ainda Nesta Vida",  url:"https://gustavogalioti.github.io/aindanestavida/" },
];

function ProjectCard({ color, icon, label, sub, onClick, onDelete }) {
  return (
    <div className="hov-host" onClick={onClick} style={{...homeCardStyle(color), minHeight:150, alignItems:"center", justifyContent:"center", textAlign:"center"}}>
      {onDelete && (
        <button className="hov-x" onClick={e=>{e.stopPropagation();onDelete();}}
          style={{position:"absolute",top:10,right:10,width:22,height:22,borderRadius:"50%",background:"rgba(0,0,0,0.35)",
            border:"1px solid rgba(255,255,255,0.45)",color:"#fff",display:"flex",alignItems:"center",justifyContent:"center",cursor:"pointer",zIndex:5}}>
          <Icon path={I.x} size={11} color="#fff"/>
        </button>
      )}
      <Icon path={I[icon]} size={32} color="rgba(255,255,255,0.9)"/>
      <div style={{fontWeight:800,fontSize:14,marginTop:12}}>{label}</div>
      {sub && sub!==label && <div style={{fontSize:11,color:"rgba(255,255,255,0.7)",marginTop:2}}>{sub}</div>}
    </div>
  );
}

function ProjectsPage() {
  const [tab, setTab] = useState("projects");
  const [customTiles, setCustomTiles] = useKV("custom_tiles_projects_v1", []);
  const [showAddTile, setShowAddTile] = useState(false);
  const tabs = [
    {id:"projects", label:"🗂 Projetos"},
    {id:"others",   label:"🤝 Projetos de Outros"},
    {id:"ideas",    label:"💡 Ideias/Atualizações"},
  ];

  const addCustomTile = (t) => {
    setCustomTiles(prev => [...prev, { id:"custom_"+Date.now(), ...t, color: nextTileColor(prev.length) }]);
    setShowAddTile(false);
  };
  const deleteCustomTile = (id) => setCustomTiles(prev => prev.filter(t=>t.id!==id));

  return (
    <div style={{padding:"20px"}}>
      <div style={{display:"flex",gap:8,marginBottom:24,flexWrap:"wrap"}}>
        {tabs.map(t=>(
          <button key={t.id} onClick={()=>setTab(t.id)}
            style={{background:tab===t.id?"var(--accent)":"var(--bg-card)",
              border:`1px solid ${tab===t.id?"var(--accent)":"var(--border)"}`,
              borderRadius:24,padding:"10px 24px",color:tab===t.id?"#fff":"var(--text-2)",
              fontSize:14,fontWeight:700,cursor:"pointer",transition:"all .2s"}}>
            {t.label}
          </button>
        ))}
      </div>

      {tab==="projects" && (
        <div className="project-grid">
          {PROJECT_DEFS.map(p=>(
            <ProjectCard key={p.id} color={p.color} icon={p.icon} label={p.label} sub={p.sub}
              onClick={()=>window.open(p.url,"_blank","noopener,noreferrer")}/>
          ))}
          {customTiles.map(t=>(
            <ProjectCard key={t.id} color={t.color} icon={t.icon} label={t.title} sub=""
              onDelete={()=>deleteCustomTile(t.id)}
              onClick={()=>window.open(t.url,"_blank","noopener,noreferrer")}/>
          ))}
          <div onClick={()=>setShowAddTile(true)}
            style={{minHeight:150,borderRadius:20,background:"transparent",border:"2px dashed var(--border-2)",
              display:"flex",alignItems:"center",justifyContent:"center",cursor:"pointer"}}>
            <Icon path={I.plus} size={28} color="var(--text-3)"/>
          </div>
        </div>
      )}
      {tab==="others" && (
        <div className="project-grid">
          {OTHER_PROJECT_DEFS.map(p=>(
            <ProjectCard key={p.id} color={p.color} icon={p.icon} label={p.label} sub={p.sub}
              onClick={()=>window.open(p.url,"_blank","noopener,noreferrer")}/>
          ))}
        </div>
      )}
      {tab==="ideas" && (
        <IdeasCards storageKey="project_ideas_v1"/>
      )}

      {showAddTile && (
        <CustomTileModal onSave={addCustomTile} onClose={()=>setShowAddTile(false)}/>
      )}
    </div>
  );
}


// Desliza na vertical entre 3 painéis: Jogos (acima), Menu/Projetos (meio) e DJ Mix/Raporizador (abaixo)
function VerticalSlide({ mode, above, bottom, children }) {
  const aboveRef = useRef(null);
  const topRef = useRef(null);
  const botRef = useRef(null);
  const [h, setH] = useState({ above:null, top:null, bot:null });
  useEffect(() => {
    const measure = () => setH({ above: aboveRef.current?.offsetHeight ?? null, top: topRef.current?.offsetHeight ?? null, bot: botRef.current?.offsetHeight ?? null });
    measure();
    const ro = new ResizeObserver(measure);
    [aboveRef, topRef, botRef].forEach(r => { if (r.current) ro.observe(r.current); });
    return () => ro.disconnect();
  }, []);
  const ready = h.above != null && h.top != null && h.bot != null;
  const view = mode==="games" ? h.above : mode==="below" ? h.bot : h.top;
  const offset = mode==="games" ? 0 : mode==="below" ? h.above + h.top : h.above;
  return (
    <div style={{overflow:"hidden", height: ready ? view : undefined, transition:"height .35s ease"}}>
      <div style={{transform: ready ? `translateY(-${offset}px)` : "none", transition:"transform .35s ease"}}>
        <div ref={aboveRef} style={{minHeight: h.top || undefined}}>{above}</div>
        <div ref={topRef}>{children}</div>
        <div ref={botRef} style={{minHeight: h.top || undefined}}>{bottom}</div>
      </div>
    </div>
  );
}

// Tela "de cima" do Menu: jogos (acessada pela setinha para cima) — tiles criáveis/apagáveis
const DEFAULT_GAME_TILES = [
  { id:"game_geofs",  title:"GEO FS",     url:"https://www.geo-fs.com/",      icon:"play", color:"#1a3a5c" },
  { id:"game_eagler", title:"EAGLERCRAFT",url:"https://eaglercraft.com/",     icon:"play", color:"#1a5c3a" },
  { id:"game_retro",  title:"RETRÔ GAMES",url:"https://classicgamezone.com/", icon:"play", color:"#5c1a3a" },
];
const GAME_ICON_CHOICES = ["play","link","monitor","disc","headphones","trend","heart","bulb","terminal","image","calendar","book","folder","bell"];
function GamesPage({ onBackToMenu }) {
  const [tiles, setTiles] = useKV("custom_tiles_games_v1", DEFAULT_GAME_TILES);
  const [showAdd, setShowAdd] = useState(false);
  const list = Array.isArray(tiles) ? tiles : DEFAULT_GAME_TILES;
  const addTile = (t) => {
    setTiles(prev => { const cur = Array.isArray(prev) ? prev : DEFAULT_GAME_TILES; return [...cur, { id:"game_"+Date.now(), ...t, color: nextTileColor(cur.length) }]; });
    setShowAdd(false);
  };
  const deleteTile = (id) => setTiles(prev => (Array.isArray(prev) ? prev : DEFAULT_GAME_TILES).filter(t=>t.id!==id));
  return (
    <div style={{padding:"20px"}}>
      <div className="project-grid">
        {list.map(t=>(
          <ProjectCard key={t.id} color={t.color} icon={t.icon} label={t.title} sub=""
            onDelete={()=>deleteTile(t.id)}
            onClick={()=>window.open(t.url,"_blank","noopener,noreferrer")}/>
        ))}
        <div onClick={()=>setShowAdd(true)}
          style={{minHeight:150,borderRadius:20,background:"transparent",border:"2px dashed var(--border-2)",
            display:"flex",alignItems:"center",justifyContent:"center",cursor:"pointer"}}>
          <Icon path={I.plus} size={28} color="var(--text-3)"/>
        </div>
      </div>
      {showAdd && <CustomTileModal icons={GAME_ICON_CHOICES} onSave={addTile} onClose={()=>setShowAdd(false)}/>}
    </div>
  );
}

// Tela "de baixo" do Menu: DJ Mix e Raporizador (acessada pela setinha para baixo)
function BelowPage({ onNavigate }) {
  return (
    <div style={{padding:"20px"}}>
      <div className="project-grid">
        <div style={{display:"grid"}}><DJMixCard onClick={()=>onNavigate("dj")}/></div>
        <ProjectCard color="var(--tile-white)" icon="edit" label="Whiteboard" sub="Lousa digital"
          onClick={()=>onNavigate("whiteboard")}/>
        <ProjectCard color="#1a0a2a" icon="marquee" label="Letreiro" sub="Mensagem em tela cheia"
          onClick={()=>onNavigate("letreiro")}/>
        <ProjectCard color="#3a1a1a" icon="terminal" label="Raporizador" sub=""
          onClick={()=>window.open("https://gustavogalioti.github.io/raporizador/","_blank","noopener,noreferrer")}/>
      </div>
    </div>
  );
}

// ─── LETREIRO PAGE ────────────────────────────────────────────────────────────
function LetreirPage() {
  const PRESETS = [
    { label:'Branco',   value:'#ffffff' },
    { label:'Amarelo',  value:'#ffe030' },
    { label:'Ciano',    value:'#00e5ff' },
    { label:'Verde',    value:'#00ff88' },
    { label:'Rosa',     value:'#ff2d78' },
    { label:'Laranja',  value:'#ff8c00' },
    { label:'Roxo',     value:'#c084fc' },
    { label:'Vermelho', value:'#ff4444' },
  ];
  const BG_PRESETS = [
    { label:'Preto',    value:'#000000' },
    { label:'Azul esc', value:'#0d1b2e' },
    { label:'Roxo esc', value:'#1a0a2e' },
    { label:'Verde esc',value:'#0a1e0f' },
    { label:'Vermelho', value:'#1e0505' },
    { label:'Cinza',    value:'#1a1a1a' },
  ];

  const [kvConfig, setKvConfig, kvSynced] = useKV('letreiro_v1', {});

  const [text,     setText]     = useState(kvConfig.text     || 'Bem-vindo ao Painel!');
  const [color,    setColor]    = useState(kvConfig.color    || '#ffe030');
  const [bgColor,  setBgColor]  = useState(kvConfig.bgColor  || '#000000');
  const [fontSize, setFontSize] = useState(kvConfig.fontSize || 96);
  const [speed,    setSpeed]    = useState(kvConfig.speed    || 60);
  const [bold,     setBold]     = useState(kvConfig.bold     ?? true);
  const [italic,   setItalic]   = useState(kvConfig.italic   || false);

  // When cloud config arrives, sync local state
  useEffect(() => {
    if (!kvSynced || !kvConfig || Object.keys(kvConfig).length === 0) return;
    if (kvConfig.text     !== undefined) setText(kvConfig.text);
    if (kvConfig.color    !== undefined) setColor(kvConfig.color);
    if (kvConfig.bgColor  !== undefined) setBgColor(kvConfig.bgColor);
    if (kvConfig.fontSize !== undefined) setFontSize(kvConfig.fontSize);
    if (kvConfig.speed    !== undefined) setSpeed(kvConfig.speed);
    if (kvConfig.bold     !== undefined) setBold(kvConfig.bold);
    if (kvConfig.italic   !== undefined) setItalic(kvConfig.italic);
  }, [kvSynced]);
  const [running,  setRunning]  = useState(false);
  const [draft,    setDraft]    = useState(kvConfig.text  || 'Bem-vindo ao Painel!');

  // fullscreen marquee state
  const [fullscreen, setFullscreen] = useState(false);
  const posRef      = useRef(null);   // pixel position (starts offscreen right)
  const animRef     = useRef(null);
  const spanRef     = useRef(null);
  const lastTimeRef = useRef(null);
  const [pos, setPos] = useState(0);  // left px

  const save = (patch) => {
    const next = { text, color, bgColor, fontSize, speed, bold, italic, ...patch };
    setKvConfig(next);  // syncs to cloud + localStorage via useKV
  };

  const startMarquee = () => {
    save({ text: draft });
    setText(draft);
    setRunning(true);
    setFullscreen(true);
  };

  const stopMarquee = () => {
    setRunning(false);
    setFullscreen(false);
    cancelAnimationFrame(animRef.current);
    lastTimeRef.current = null;
  };

  // Animation loop — runs whenever fullscreen + running
  useEffect(() => {
    if (!fullscreen || !running) return;

    // Init position: start from the right edge of screen
    const screenW = window.innerWidth;
    posRef.current = screenW;
    setPos(screenW);
    lastTimeRef.current = null;

    const tick = (ts) => {
      if (lastTimeRef.current === null) lastTimeRef.current = ts;
      const dt = (ts - lastTimeRef.current) / 1000; // seconds
      lastTimeRef.current = ts;

      const spanW = spanRef.current ? spanRef.current.offsetWidth : 800;
      posRef.current -= speed * dt;

      // Reset when fully off left edge
      if (posRef.current < -spanW - 40) {
        posRef.current = window.innerWidth + 40;
      }

      setPos(posRef.current);
      animRef.current = requestAnimationFrame(tick);
    };

    animRef.current = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(animRef.current);
  }, [fullscreen, running, speed]);

  // ESC to exit fullscreen
  useEffect(() => {
    const handler = (e) => { if (e.key === 'Escape') stopMarquee(); };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, []);

  // ── FULLSCREEN OVERLAY ──
  if (fullscreen) {
    return (
      <div
        onClick={stopMarquee}
        style={{
          position: 'fixed', inset: 0, zIndex: 9999,
          background: bgColor,
          display: 'flex', alignItems: 'center',
          overflow: 'hidden', cursor: 'pointer',
          userSelect: 'none',
        }}
        title="Clique ou ESC para fechar"
      >
        <span
          ref={spanRef}
          style={{
            position: 'absolute',
            left: pos,
            whiteSpace: 'nowrap',
            fontSize: fontSize,
            fontWeight: bold ? 800 : 400,
            fontStyle: italic ? 'italic' : 'normal',
            color: color,
            fontFamily: "'DM Sans', sans-serif",
            textShadow: `0 0 40px ${color}88, 0 0 80px ${color}44`,
            lineHeight: 1.1,
            letterSpacing: '0.02em',
          }}
        >
          {text}
        </span>
        {/* Close hint */}
        <div style={{
          position: 'absolute', top: 16, right: 20,
          color: 'rgba(255,255,255,0.25)', fontSize: 11,
          fontFamily: 'monospace', letterSpacing: 2,
          pointerEvents: 'none',
        }}>
          ESC ou clique para sair
        </div>
      </div>
    );
  }

  // ── CONFIGURAÇÃO ──
  return (
    <div style={{ maxWidth: 680, margin: '0 auto' }}>
      {/* Preview mini */}
      <div style={{
        background: bgColor,
        borderRadius: 14, marginBottom: 24, overflow: 'hidden',
        height: 120, display: 'flex', alignItems: 'center',
        border: '1px solid var(--border)',
        position: 'relative',
      }}>
        <div style={{
          animation: 'marqueePreview 8s linear infinite',
          whiteSpace: 'nowrap',
          fontSize: Math.min(fontSize, 52),
          fontWeight: bold ? 800 : 400,
          fontStyle: italic ? 'italic' : 'normal',
          color: color,
          fontFamily: "'DM Sans', sans-serif",
          textShadow: `0 0 20px ${color}66`,
          paddingLeft: '100%',
        }}>
          {draft || 'Digite seu texto…'}
        </div>
        <style>{`
          @keyframes marqueePreview {
            0%   { transform: translateX(0); }
            100% { transform: translateX(-100%); }
          }
        `}</style>
      </div>

      {/* Text input */}
      <div style={{ background: 'var(--bg-card)', border: '1px solid var(--border)', borderRadius: 14, padding: 20, marginBottom: 16 }}>
        <label style={{ fontSize: 11, fontWeight: 700, color: 'var(--text-3)', letterSpacing: 2, display: 'block', marginBottom: 8 }}>TEXTO DO LETREIRO</label>
        <textarea
          value={draft}
          onChange={e => setDraft(e.target.value)}
          rows={2}
          placeholder="Digite a mensagem aqui..."
          style={{ ...inp, resize: 'vertical', fontSize: 16, fontWeight: 700 }}
        />
      </div>

      {/* Controls grid */}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14, marginBottom: 16 }}>

        {/* Cor do texto */}
        <div style={{ background: 'var(--bg-card)', border: '1px solid var(--border)', borderRadius: 14, padding: 16 }}>
          <label style={{ fontSize: 11, fontWeight: 700, color: 'var(--text-3)', letterSpacing: 2, display: 'block', marginBottom: 10 }}>COR DO TEXTO</label>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 10 }}>
            {PRESETS.map(p => (
              <div key={p.value}
                onClick={() => { setColor(p.value); save({ color: p.value }); }}
                style={{
                  width: 28, height: 28, borderRadius: '50%', background: p.value,
                  border: color === p.value ? '3px solid var(--accent)' : '2px solid var(--border)',
                  cursor: 'pointer', transition: 'transform .12s',
                  transform: color === p.value ? 'scale(1.2)' : 'scale(1)',
                }}
                title={p.label}
              />
            ))}
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <input type="color" value={color} onChange={e => { setColor(e.target.value); save({ color: e.target.value }); }}
              style={{ width: 36, height: 36, border: 'none', background: 'none', cursor: 'pointer', padding: 0 }}/>
            <span style={{ fontSize: 12, color: 'var(--text-2)', fontFamily: 'monospace' }}>{color}</span>
          </div>
        </div>

        {/* Cor de fundo */}
        <div style={{ background: 'var(--bg-card)', border: '1px solid var(--border)', borderRadius: 14, padding: 16 }}>
          <label style={{ fontSize: 11, fontWeight: 700, color: 'var(--text-3)', letterSpacing: 2, display: 'block', marginBottom: 10 }}>COR DE FUNDO</label>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 10 }}>
            {BG_PRESETS.map(p => (
              <div key={p.value}
                onClick={() => { setBgColor(p.value); save({ bgColor: p.value }); }}
                style={{
                  width: 28, height: 28, borderRadius: '50%', background: p.value,
                  border: bgColor === p.value ? '3px solid var(--accent)' : '2px solid var(--border)',
                  cursor: 'pointer', transition: 'transform .12s',
                  transform: bgColor === p.value ? 'scale(1.2)' : 'scale(1)',
                }}
                title={p.label}
              />
            ))}
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <input type="color" value={bgColor} onChange={e => { setBgColor(e.target.value); save({ bgColor: e.target.value }); }}
              style={{ width: 36, height: 36, border: 'none', background: 'none', cursor: 'pointer', padding: 0 }}/>
            <span style={{ fontSize: 12, color: 'var(--text-2)', fontFamily: 'monospace' }}>{bgColor}</span>
          </div>
        </div>

        {/* Tamanho da fonte */}
        <div style={{ background: 'var(--bg-card)', border: '1px solid var(--border)', borderRadius: 14, padding: 16 }}>
          <label style={{ fontSize: 11, fontWeight: 700, color: 'var(--text-3)', letterSpacing: 2, display: 'block', marginBottom: 10 }}>TAMANHO — {fontSize}px</label>
          <input type="range" min={32} max={240} value={fontSize}
            onChange={e => { setFontSize(Number(e.target.value)); save({ fontSize: Number(e.target.value) }); }}
            style={{ width: '100%', accentColor: 'var(--accent)' }}/>
          <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 6 }}>
            {[32, 72, 120, 180, 240].map(s => (
              <button key={s} onClick={() => { setFontSize(s); save({ fontSize: s }); }}
                style={{ ...btn(fontSize===s?'var(--accent)':'var(--bg-input)'), padding: '4px 8px', fontSize: 11, borderRadius: 8, color: fontSize===s?'#fff':'var(--text-2)', border: `1px solid ${fontSize===s?'var(--accent)':'var(--border)'}` }}>
                {s}
              </button>
            ))}
          </div>
        </div>

        {/* Velocidade */}
        <div style={{ background: 'var(--bg-card)', border: '1px solid var(--border)', borderRadius: 14, padding: 16 }}>
          <label style={{ fontSize: 11, fontWeight: 700, color: 'var(--text-3)', letterSpacing: 2, display: 'block', marginBottom: 10 }}>VELOCIDADE — {speed}px/s</label>
          <input type="range" min={10} max={400} value={speed}
            onChange={e => { setSpeed(Number(e.target.value)); save({ speed: Number(e.target.value) }); }}
            style={{ width: '100%', accentColor: 'var(--accent)' }}/>
          <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 6 }}>
            {[{ l:'Lenta', v:30 },{ l:'Normal', v:80 },{ l:'Rápida', v:160 },{ l:'Turbo', v:320 }].map(o => (
              <button key={o.v} onClick={() => { setSpeed(o.v); save({ speed: o.v }); }}
                style={{ ...btn(speed===o.v?'var(--accent)':'var(--bg-input)'), padding: '4px 8px', fontSize: 11, borderRadius: 8, color: speed===o.v?'#fff':'var(--text-2)', border: `1px solid ${speed===o.v?'var(--accent)':'var(--border)'}` }}>
                {o.l}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Style toggles */}
      <div style={{ background: 'var(--bg-card)', border: '1px solid var(--border)', borderRadius: 14, padding: 16, marginBottom: 20, display: 'flex', gap: 12 }}>
        <label style={{ fontSize: 11, fontWeight: 700, color: 'var(--text-3)', letterSpacing: 2, alignSelf: 'center', marginRight: 4 }}>ESTILO</label>
        {[
          { lbl: 'Negrito', val: bold, set: v => { setBold(v); save({ bold: v }); }, icon: 'B' },
          { lbl: 'Itálico', val: italic, set: v => { setItalic(v); save({ italic: v }); }, icon: 'I' },
        ].map(o => (
          <button key={o.lbl} onClick={() => o.set(!o.val)}
            style={{
              background: o.val ? 'var(--accent)' : 'var(--bg-input)',
              border: `1px solid ${o.val ? 'var(--accent)' : 'var(--border)'}`,
              color: o.val ? '#fff' : 'var(--text-2)',
              borderRadius: 10, padding: '8px 18px', fontSize: 14,
              fontWeight: o.lbl==='Negrito' ? 800 : 400,
              fontStyle: o.lbl==='Itálico' ? 'italic' : 'normal',
              cursor: 'pointer', transition: 'all .15s',
            }}>
            {o.icon} {o.lbl}
          </button>
        ))}
      </div>

      {/* Launch button */}
      <button onClick={startMarquee} style={{
        ...btn('var(--accent)'),
        width: '100%', fontSize: 16, fontWeight: 800,
        padding: '16px', borderRadius: 14, letterSpacing: 2,
        boxShadow: '0 4px 24px rgba(40,120,200,0.35)',
        display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 10,
      }}>
        <span style={{ fontSize: 22 }}>📺</span> EXIBIR LETREIRO EM TELA CHEIA
      </button>
      <div style={{ textAlign: 'center', fontSize: 11, color: 'var(--text-3)', marginTop: 10 }}>
        Clique na tela ou pressione ESC para fechar
      </div>
    </div>
  );
}

// ─── PAGE TITLES ─────────────────────────────────────────────────────────────
const PAGE_META = {
  home:       {label:"Menu",                emoji:""},
  projects:   {label:"Projetos",            emoji:"🗂"},
  below:      {label:"DJ Mix & Raporizador",emoji:"🎧"},
  diary:      {label:"Diário",              emoji:"📓"},
  tasks:      {label:"Tarefas",             emoji:"✅"},
  docs:       {label:"Documentos",          emoji:"📁"},
  rascunhos:  {label:"Rascunho, Imagens & Ideias",  emoji:"💡"},
  bills:      {label:"Contas",              emoji:"💳"},
  events:     {label:"Agenda",              emoji:"📅"},
  lists:      {label:"Listas",              emoji:"📋"},
  weather:    {label:"Clima",               emoji:"🌤"},
  whiteboard: {label:"Whiteboard",          emoji:"🖊️"},
  bat:          {label:".BAT / Scripts",     emoji:"💻"},
  letreiro:     {label:"Letreiro",             emoji:"📺"},
  dj:           {label:"DJ Mix",               emoji:"🎧"},
  saude:        {label:"Saúde",                emoji:"❤️"},
  c2lz:         {label:"C2LZ",                 emoji:"🏢"},
  equipe:       {label:"Equipe de Trabalho",   emoji:"🤝"},
  countdown:    {label:"Contagem Regressiva",  emoji:"⏳"},
  games:        {label:"Jogos",                emoji:"🎮"},
};

// ─── BAT PAGE ─────────────────────────────────────────────────────────────────
function BatPage() {
  const [scripts, setScripts] = useState(()=>S.get("bat_scripts",[
    {id:1, name:"Olá Mundo", code:"@echo off\necho Olá Mundo!\npause", desc:"Script de exemplo"},
    {id:2, name:"Info do Sistema", code:"@echo off\nsysteminfo\npause", desc:"Exibe informações do sistema"},
  ]));
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState({name:"",code:"",desc:""});
  const [modal, setModal] = useState(false);

  const save = n=>{ setScripts(n); S.set("bat_scripts",n); };
  const add  = ()=>{
    if(!form.name.trim()) return;
    const s={id:Date.now(),...form};
    save([...scripts,s]); setModal(false); setForm({name:"",code:"",desc:""});
  };
  const del  = id=>save(scripts.filter(s=>Number(s.id)!==Number(id)));
  const download = s=>{
    const blob=new Blob([s.code.replace(/\\n/g,"\n")],{type:"text/plain"});
    const a=document.createElement("a"); a.href=URL.createObjectURL(blob); a.download=s.name+".bat"; a.click();
  };

  return (
    <div>
      <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:20}}>
        <div style={{fontSize:13,color:"var(--text-3)"}}>Scripts .BAT para Windows — edite, salve e baixe</div>
        <button onClick={()=>setModal(true)} style={{...btn(),display:"flex",alignItems:"center",gap:6}}><Icon path={I.plus} size={14}/> Novo Script</button>
      </div>
      <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fill,minmax(320px,1fr))",gap:14}}>
        {scripts.map(s=>(
          <div key={s.id} style={{background:"var(--bg-card)",border:"1px solid var(--border)",borderRadius:14,overflow:"hidden"}}>
            <div style={{padding:"12px 16px",borderBottom:"1px solid var(--border)",display:"flex",justifyContent:"space-between",alignItems:"center"}}>
              <div>
                <div style={{fontWeight:700,fontSize:14}}>💻 {s.name}</div>
                {s.desc&&<div style={{fontSize:11,color:"var(--text-3)",marginTop:2}}>{s.desc}</div>}
              </div>
              <div style={{display:"flex",gap:6}}>
                <button onClick={()=>setEditing(s)} style={{background:"var(--accent-dim)",border:"1px solid var(--accent-bdr)",borderRadius:8,padding:"5px 10px",color:"var(--accent)",fontSize:11,cursor:"pointer"}}>✏️ Editar</button>
                <button onClick={()=>download(s)} style={{background:"rgba(46,204,138,0.1)",border:"1px solid rgba(46,204,138,0.3)",borderRadius:8,padding:"5px 10px",color:"var(--green)",fontSize:11,cursor:"pointer"}}>⬇ .bat</button>
                <button onClick={()=>del(s.id)} style={{background:"none",border:"none",color:"var(--text-3)",cursor:"pointer"}}><Icon path={I.trash} size={14}/></button>
              </div>
            </div>
            <pre style={{padding:"12px 16px",fontSize:12,color:"var(--text-2)",overflowX:"auto",fontFamily:"'DM Mono',monospace",lineHeight:1.6,maxHeight:160,overflowY:"auto",background:"var(--bg-input)",margin:0}}>{s.code}</pre>
          </div>
        ))}
      </div>

      {modal&&<Modal title="Novo Script .BAT" onClose={()=>setModal(false)} wide>
        <div style={{display:"flex",flexDirection:"column",gap:14}}>
          <input style={inp} placeholder="Nome do script" value={form.name} onChange={e=>setForm({...form,name:e.target.value})}/>
          <input style={inp} placeholder="Descrição (opcional)" value={form.desc} onChange={e=>setForm({...form,desc:e.target.value})}/>
          <textarea style={{...inp,fontFamily:"'DM Mono',monospace",fontSize:13,resize:"vertical"}} rows={10} placeholder={"@echo off\necho Seu script aqui\npause"} value={form.code} onChange={e=>setForm({...form,code:e.target.value})}/>
          <button onClick={add} style={btn()}>Salvar Script</button>
        </div>
      </Modal>}

      {editing&&<Modal title={`Editar: ${editing.name}`} onClose={()=>setEditing(null)} wide>
        <div style={{display:"flex",flexDirection:"column",gap:14}}>
          <input style={inp} value={editing.name} onChange={e=>setEditing({...editing,name:e.target.value})}/>
          <input style={inp} value={editing.desc} onChange={e=>setEditing({...editing,desc:e.target.value})}/>
          <textarea style={{...inp,fontFamily:"'DM Mono',monospace",fontSize:13,resize:"vertical"}} rows={12} value={editing.code} onChange={e=>setEditing({...editing,code:e.target.value})}/>
          <button onClick={()=>{ save(scripts.map(s=>s.id===editing.id?editing:s)); setEditing(null); }} style={btn()}>Salvar alterações</button>
        </div>
      </Modal>}
    </div>
  );
}


// ─── DJ MIX ──────────────────────────────────────────────────────────────────
function bufferToWav(buffer) {
  const numCh = buffer.numberOfChannels, len = buffer.length * numCh * 2 + 44;
  const ab = new ArrayBuffer(len), view = new DataView(ab);
  const writeStr = (o,s)=>{ for(let i=0;i<s.length;i++) view.setUint8(o+i, s.charCodeAt(i)); };
  writeStr(0,"RIFF"); view.setUint32(4, len-8, true); writeStr(8,"WAVE");
  writeStr(12,"fmt "); view.setUint32(16,16,true); view.setUint16(20,1,true);
  view.setUint16(22,numCh,true); view.setUint32(24,buffer.sampleRate,true);
  view.setUint32(28,buffer.sampleRate*numCh*2,true); view.setUint16(32,numCh*2,true); view.setUint16(34,16,true);
  writeStr(36,"data"); view.setUint32(40, len-44, true);
  let off=44;
  const chans=[]; for(let c=0;c<numCh;c++) chans.push(buffer.getChannelData(c));
  for(let i=0;i<buffer.length;i++){
    for(let c=0;c<numCh;c++){
      let s = Math.max(-1, Math.min(1, chans[c][i]));
      view.setInt16(off, s<0? s*0x8000 : s*0x7FFF, true); off+=2;
    }
  }
  return new Blob([ab], {type:"audio/wav"});
}

function useDeck() {
  const ctxRef = useRef(null);
  const bufferRef = useRef(null);
  const sourceRef = useRef(null);
  const gainRef = useRef(null);
  const startedAtRef = useRef(0);
  const offsetRef = useRef(0);
  const loopRef = useRef(null); // {start,end} or null
  const rateRef = useRef(1);
  const [isPlaying, setIsPlaying] = useState(false);
  const [duration, setDuration] = useState(0);
  const [name, setName] = useState("");

  const getCtx = () => { if(!ctxRef.current){ ctxRef.current = new (window.AudioContext||window.webkitAudioContext)(); gainRef.current = ctxRef.current.createGain(); gainRef.current.connect(ctxRef.current.destination); } return ctxRef.current; };

  const load = async (arrayBuffer, fname) => {
    const ctx = getCtx();
    const buf = await ctx.decodeAudioData(arrayBuffer.slice(0));
    bufferRef.current = buf; setDuration(buf.duration); offsetRef.current = 0; setName(fname||""); loopRef.current=null;
    stop();
    return buf;
  };

  const stopInternal = () => { if(sourceRef.current){ try{ sourceRef.current.onended=null; sourceRef.current.stop(); }catch{} sourceRef.current=null; } };

  const currentTime = () => {
    if(!bufferRef.current) return 0;
    if(!isPlaying) return offsetRef.current;
    const ctx = getCtx();
    let t = ctx.currentTime - startedAtRef.current;
    if(loopRef.current && t > loopRef.current.end) {
      const span = loopRef.current.end - loopRef.current.start;
      t = loopRef.current.start + ((t - loopRef.current.start) % span);
    }
    return Math.min(t, bufferRef.current.duration);
  };

  const play = (from=null) => {
    const ctx = getCtx(); if(!bufferRef.current) return;
    stopInternal();
    const src = ctx.createBufferSource();
    src.buffer = bufferRef.current;
    src.playbackRate.value = rateRef.current;
    if(loopRef.current){ src.loop=true; src.loopStart=loopRef.current.start; src.loopEnd=loopRef.current.end; }
    src.connect(gainRef.current);
    const startOffset = from!=null ? from : offsetRef.current;
    src.start(0, startOffset);
    startedAtRef.current = ctx.currentTime - startOffset;
    sourceRef.current = src;
    setIsPlaying(true);
    src.onended = () => { setIsPlaying(false); };
  };

  const pause = () => { if(!isPlaying) return; offsetRef.current = currentTime(); stopInternal(); setIsPlaying(false); };
  const stop = () => { offsetRef.current = 0; stopInternal(); setIsPlaying(false); };
  const seek = (t) => { offsetRef.current = Math.max(0, Math.min(t, duration)); if(isPlaying) play(offsetRef.current); };
  const setLoop = (region) => { loopRef.current = region; if(isPlaying) play(currentTime()); };
  const setRate = (r) => { rateRef.current = r; if(isPlaying) play(currentTime()); };
  const setVolume = (v) => { getCtx(); gainRef.current.gain.value = v; };

  const exportRegion = (start, end) => {
    const buf = bufferRef.current; if(!buf) return null;
    const ctx = getCtx();
    const startSample = Math.floor(start*buf.sampleRate), endSample = Math.floor(end*buf.sampleRate);
    const len = Math.max(1, endSample-startSample);
    const out = ctx.createBuffer(buf.numberOfChannels, len, buf.sampleRate);
    for(let c=0;c<buf.numberOfChannels;c++){
      out.getChannelData(c).set(buf.getChannelData(c).subarray(startSample, endSample));
    }
    return bufferToWav(out);
  };

  return { getCtx, load, play, pause, stop, seek, setLoop, setRate, setVolume, currentTime, exportRegion, isPlaying, duration, name, bufferRef, rateRef };
}

function Waveform({ deck, selection, onSelection, tick }) {
  const canvasRef = useRef(null);
  const peaksRef = useRef(null);
  const draggingRef = useRef(null);

  useEffect(() => {
    if(!deck.bufferRef.current) { peaksRef.current=null; return; }
    const buf = deck.bufferRef.current;
    const data = buf.getChannelData(0);
    const W = 1200, step = Math.ceil(data.length/W), peaks = new Float32Array(W);
    for(let i=0;i<W;i++){
      let max=0; const s=i*step, e=Math.min(s+step, data.length);
      for(let j=s;j<e;j++){ const v=Math.abs(data[j]); if(v>max) max=v; }
      peaks[i]=max;
    }
    peaksRef.current = peaks;
    draw();
  }, [deck.name]);

  const draw = () => {
    const canvas = canvasRef.current; if(!canvas) return;
    const ctx2d = canvas.getContext("2d");
    const W = canvas.width, H = canvas.height;
    ctx2d.clearRect(0,0,W,H);
    ctx2d.fillStyle = "var(--bg-input)" || "#0d2137";
    ctx2d.fillStyle = "#0a1a2a"; ctx2d.fillRect(0,0,W,H);
    const peaks = peaksRef.current;
    if(peaks){
      ctx2d.fillStyle = "#3a7bd5";
      const mid = H/2;
      for(let i=0;i<peaks.length;i++){
        const x = (i/peaks.length)*W;
        const h = Math.max(1, peaks[i]*mid);
        ctx2d.fillRect(x, mid-h, W/peaks.length+0.5, h*2);
      }
    }
    // selection
    if(selection && deck.duration){
      const x1 = (selection.start/deck.duration)*W, x2 = (selection.end/deck.duration)*W;
      ctx2d.fillStyle = "rgba(255,193,7,0.25)";
      ctx2d.fillRect(x1,0,x2-x1,H);
      ctx2d.strokeStyle = "#ffc107"; ctx2d.lineWidth=2;
      ctx2d.beginPath(); ctx2d.moveTo(x1,0); ctx2d.lineTo(x1,H); ctx2d.stroke();
      ctx2d.beginPath(); ctx2d.moveTo(x2,0); ctx2d.lineTo(x2,H); ctx2d.stroke();
    }
    // playhead
    if(deck.duration){
      const t = deck.currentTime();
      const x = (t/deck.duration)*W;
      ctx2d.strokeStyle = "#fff"; ctx2d.lineWidth=1.5;
      ctx2d.beginPath(); ctx2d.moveTo(x,0); ctx2d.lineTo(x,H); ctx2d.stroke();
    }
  };

  useEffect(() => { draw(); }, [tick, selection]);

  const xToTime = (clientX) => {
    const rect = canvasRef.current.getBoundingClientRect();
    const frac = Math.max(0, Math.min(1, (clientX-rect.left)/rect.width));
    return frac * (deck.duration||0);
  };

  const onDown = (e) => {
    if(!deck.duration) return;
    const t = xToTime(e.touches? e.touches[0].clientX : e.clientX);
    draggingRef.current = t;
    onSelection({start:t, end:t});
  };
  const onMove = (e) => {
    if(draggingRef.current==null) return;
    const t = xToTime(e.touches? e.touches[0].clientX : e.clientX);
    const start = Math.min(draggingRef.current, t), end = Math.max(draggingRef.current, t);
    onSelection({start, end});
  };
  const onUp = () => { draggingRef.current = null; };

  return (
    <canvas ref={canvasRef} width={1200} height={110}
      style={{width:"100%",height:110,borderRadius:10,cursor:"crosshair",display:"block",touchAction:"none"}}
      onMouseDown={onDown} onMouseMove={onMove} onMouseUp={onUp} onMouseLeave={onUp}
      onTouchStart={onDown} onTouchMove={onMove} onTouchEnd={onUp}
    />
  );
}

const DJ_DEFAULT_PADS = Array.from({length:16},(_,i)=>({
  id:i, label:`PAD ${i+1}`, type:"empty", url:null, action:null, color:null
}));

function DJPage() {
  const [presets, savePresets] = useKV("dj_pad_presets", [{id:"a", name:"Preset A", pads: DJ_DEFAULT_PADS}]);
  const [activePresetId, setActivePresetId] = useState(presets[0]?.id || "a");
  const [tab, setTab] = useState("mixer"); // mixer | efeitos
  const [editMode, setEditMode] = useState(false);
  const [selection, setSelection] = useState(null);
  const [tick, setTick] = useState(0);
  const [freesoundKey, setFreesoundKey] = useKV("dj_freesound_key", "");
  const [fsQuery, setFsQuery] = useState("");
  const [fsResults, setFsResults] = useState([]);
  const [fsLoading, setFsLoading] = useState(false);
  const [jamendoKey, setJamendoKey] = useKV("dj_jamendo_client_id", "");
  const [jmQuery, setJmQuery] = useState("");
  const [jmResults, setJmResults] = useState([]);
  const [jmLoading, setJmLoading] = useState(false);
  const [jmLoadingId, setJmLoadingId] = useState(null);
  const [streamOnly, setStreamOnly] = useState(null); // {url,label} quando CORS bloqueia decode
  const [library, setLibrary] = useState([]);
  const [libSearch, setLibSearch] = useState("");
  const [libLoading, setLibLoading] = useState(false);
  const [libUploading, setLibUploading] = useState(false);
  const [libPlayingId, setLibPlayingId] = useState(null);
  const previewAudioRef = useRef(null);
  const [libPickerOpen, setLibPickerOpen] = useState(false); // abre picker dentro do modal do pad
  const libraryInputRef = useRef(null);
  const [volA, setVolA] = useState(1);
  const [rateA, setRateA] = useState(1);
  const [cutClips, setCutClips] = useState([]); // faixas cortadas: {id,label,url,dur}
  const deckB = useDeck();
  const [volB, setVolB] = useState(1);
  const [crossfade, setCrossfade] = useState(0); // 0 = so A, 100 = so B
  const fileInputBRef = useRef(null);
  const [clipboardClip, setClipboardClip] = useState(null); // {url,label} pending to paste onto a pad
  const [pendingPad, setPendingPad] = useState(null); // pad being edited in modal
  const fileInputRef = useRef(null);
  const effectInputRef = useRef(null);
  const deck = useDeck();
  useEffect(() => {
    const gA = volA * (1 - crossfade/100);
    const gB = volB * (crossfade/100);
    deck.setVolume(gA);
    deckB.setVolume(gB);
  }, [volA, volB, crossfade]);
  const [isNarrow, setIsNarrow] = useState(()=> typeof window!=="undefined" && window.innerWidth < 720);
  useEffect(()=>{
    const mq = window.matchMedia("(max-width: 720px)");
    const onChange = () => setIsNarrow(mq.matches);
    onChange();
    mq.addEventListener ? mq.addEventListener("change", onChange) : mq.addListener(onChange);
    return () => { mq.removeEventListener ? mq.removeEventListener("change", onChange) : mq.removeListener(onChange); };
  }, []);

  const activePreset = presets.find(p=>p.id===activePresetId) || presets[0];
  const pads = activePreset?.pads || DJ_DEFAULT_PADS;

  // animation tick for waveform/playhead
  useEffect(()=>{
    let raf;
    const loop = ()=>{ setTick(t=>t+1); raf=requestAnimationFrame(loop); };
    raf=requestAnimationFrame(loop);
    return ()=>cancelAnimationFrame(raf);
  },[]);

  const updatePads = (newPads) => {
    savePresets(prev => prev.map(p => p.id===activePresetId ? {...p, pads:newPads} : p));
  };

  const addPreset = () => {
    const name = prompt("Nome do novo preset de pads:");
    if(!name) return;
    const id = "p"+Date.now();
    savePresets(prev => [...prev, {id, name, pads: DJ_DEFAULT_PADS.map(p=>({...p}))}]);
    setActivePresetId(id);
  };
  const renamePreset = () => {
    const name = prompt("Renomear preset:", activePreset.name);
    if(!name) return;
    savePresets(prev => prev.map(p=>p.id===activePresetId?{...p,name}:p));
  };
  const deletePreset = () => {
    if(presets.length<=1) return alert("Precisa manter pelo menos 1 preset.");
    if(!confirm(`Apagar "${activePreset.name}"?`)) return;
    savePresets(prev => prev.filter(p=>p.id!==activePresetId));
    setActivePresetId(presets.find(p=>p.id!==activePresetId)?.id);
  };

  const onUploadTrack = async (e) => {
    const file = e.target.files[0]; if(!file) return;
    const ab = await file.arrayBuffer();
    await deck.load(ab, file.name);
    setSelection(null);
  };

  const onCopySelection = () => {
    if(!selection || selection.end<=selection.start) return alert("Selecione um trecho na waveform primeiro.");
    const blob = deck.exportRegion(selection.start, selection.end);
    const url = URL.createObjectURL(blob);
    const dur = selection.end-selection.start;
    const label = `Trecho ${selection.start.toFixed(1)}s–${selection.end.toFixed(1)}s`;
    setClipboardClip({url, label});
    setCutClips(prev => [...prev, {id:Date.now(), label, url, dur}]);
  };

  const removeCutClip = (id) => setCutClips(prev => prev.filter(c=>c.id!==id));

  const changeSpeed = (delta) => {
    const next = Math.max(0.25, Math.min(3, +(rateA+delta).toFixed(2)));
    setRateA(next); deck.setRate(next);
  };
  const resetSpeed = () => { setRateA(1); deck.setRate(1); };

  const onUploadTrackB = async (e) => {
    const file = e.target.files[0]; if(!file) return;
    const ab = await file.arrayBuffer();
    await deckB.load(ab, file.name);
  };

  const assignClipToPad = (padId, url, label) => {
    const newPads = pads.map(p => p.id===padId ? {...p, type:"sound", url, label: label||p.label} : p);
    updatePads(newPads);
    setClipboardClip(null);
  };

  const triggerPad = (pad) => {
    if(pad.type==="sound" && pad.url){
      const a = new Audio(pad.url); a.play().catch(()=>{});
      return;
    }
    if(pad.type==="control"){
      if(pad.action==="loop_toggle") deck.setLoop(selection ? {start:selection.start,end:selection.end} : null);
      if(pad.action==="transpose_down") deck.setRate(Math.max(0.25, (deck.rateRef.current||1) - 0.1));
      if(pad.action==="transpose_up") deck.setRate((deck.rateRef.current||1) + 0.1);
      if(pad.action==="octave_down") deck.setRate(0.5);
      if(pad.action==="octave_up") deck.setRate(2);
      if(pad.action==="normal_speed") deck.setRate(1);
      return;
    }
    if(clipboardClip){ assignClipToPad(pad.id, clipboardClip.url, clipboardClip.label); return; }
    setPendingPad(pad);
  };

  const searchJamendo = async () => {
    if(!jamendoKey) return alert("Cole seu Client ID gratuito do Jamendo acima primeiro.");
    if(!jmQuery.trim()) return;
    setJmLoading(true);
    try {
      const r = await fetch(`https://api.jamendo.com/v3.0/tracks/?client_id=${encodeURIComponent(jamendoKey)}&format=json&limit=12&namesearch=${encodeURIComponent(jmQuery)}&include=musicinfo&audioformat=mp32`);
      const data = await r.json();
      setJmResults(data.results||[]);
    } catch { alert("Erro ao buscar no Jamendo. Confira o Client ID."); }
    setJmLoading(false);
  };

  const loadJamendoTrack = async (track) => {
    setJmLoadingId(track.id); setStreamOnly(null);
    try {
      const r = await fetch(track.audio);
      if(!r.ok) throw new Error("fetch-failed");
      const ab = await r.arrayBuffer();
      await deck.load(ab, `${track.artist_name} - ${track.name}`);
      setSelection(null); setTab("mixer");
    } catch {
      // CORS ou bloqueio: cai pro modo streaming simples (toca, mas sem waveform/edicao)
      setStreamOnly({url: track.audio, label: `${track.artist_name} - ${track.name}`});
      setTab("mixer");
    }
    setJmLoadingId(null);
  };

  const loadLibrary = async () => {
    setLibLoading(true);
    try {
      const r = await fetch(`/api/db?table=music`);
      const data = await r.json();
      setLibrary(data || []);
    } catch { alert("Erro ao carregar a biblioteca."); }
    setLibLoading(false);
  };
  useEffect(() => { if(tab==="biblioteca") loadLibrary(); }, [tab]);

  const uploadToLibrary = async (file) => {
    if(file.size > 9*1024*1024 && !confirm(`"${file.name}" tem ${(file.size/1024/1024).toFixed(1)}MB. Arquivos grandes podem falhar no upload (limite do servidor). Enviar mesmo assim?`)) return;
    setLibUploading(true);
    try {
      const dataUrl = await new Promise((res,rej)=>{ const r=new FileReader(); r.onload=()=>res(r.result); r.onerror=rej; r.readAsDataURL(file); });
      const base64 = dataUrl.split(",")[1];
      const id = Date.now();
      const r = await fetch(`/api/db?table=music`, { method:"POST", headers:{"Content-Type":"application/json"},
        body: JSON.stringify({ id, name: file.name.replace(/\.[^.]+$/,""), artist:"", file_data: base64, file_name: file.name, file_size: file.size, mime_type: file.type||"audio/mpeg", date: new Date().toISOString() }) });
      if(!r.ok) throw new Error();
      await loadLibrary();
    } catch { alert("Falha ao subir o arquivo — pode ter passado do limite do servidor."); }
    setLibUploading(false);
  };

  const fetchLibraryAudioUrl = async (track) => {
    const r = await fetch(`/api/db?table=music&id=${track.id}`);
    const full = await r.json();
    if(!full || !full.file_data) throw new Error("sem dados");
    return `data:${full.mime_type||"audio/mpeg"};base64,${full.file_data}`;
  };

  const playLibraryTrack = async (track) => {
    if(libPlayingId===track.id){ previewAudioRef.current?.pause(); setLibPlayingId(null); return; }
    if(previewAudioRef.current){ previewAudioRef.current.pause(); }
    try {
      const url = await fetchLibraryAudioUrl(track);
      const a = new Audio(url);
      previewAudioRef.current = a;
      a.onended = () => setLibPlayingId(null);
      await a.play();
      setLibPlayingId(track.id);
    } catch { alert("Erro ao tocar a faixa."); }
  };

  const loadLibraryTrackToDeck = async (track) => {
    setJmLoadingId("lib-"+track.id);
    try {
      const url = await fetchLibraryAudioUrl(track);
      const ab = await (await fetch(url)).arrayBuffer();
      await deck.load(ab, `${track.name}`);
      setSelection(null); setTab("mixer");
    } catch { alert("Erro ao carregar a faixa no deck."); }
    setJmLoadingId(null);
  };

  const deleteFromLibrary = async (id) => {
    if(!confirm("Apagar essa faixa da biblioteca?")) return;
    if(libPlayingId===id){ previewAudioRef.current?.pause(); setLibPlayingId(null); }
    try { await fetch(`/api/db?table=music&id=${id}`, {method:"DELETE"}); setLibrary(prev=>prev.filter(t=>t.id!==id)); } catch {}
  };

  const assignLibraryTrackToPad = async (track) => {
    if(!pendingPad) return;
    try {
      const url = await fetchLibraryAudioUrl(track);
      updatePads(pads.map(p => p.id===pendingPad.id ? {...p, type:"sound", url, label: track.name} : p));
      setLibPickerOpen(false); setPendingPad(null);
    } catch { alert("Erro ao carregar a faixa da biblioteca."); }
  };

  const filteredLibrary = library.filter(t => (t.name+" "+(t.artist||"")).toLowerCase().includes(libSearch.toLowerCase()));

  const searchFreesound = async () => {
    if(!freesoundKey) return alert("Cole sua API key gratuita do freesound.org acima primeiro.");
    if(!fsQuery.trim()) return;
    setFsLoading(true);
    try {
      const r = await fetch(`https://freesound.org/apiv2/search/text/?query=${encodeURIComponent(fsQuery)}&fields=id,name,previews&token=${encodeURIComponent(freesoundKey)}`);
      const data = await r.json();
      setFsResults(data.results||[]);
    } catch { alert("Erro ao buscar no Freesound."); }
    setFsLoading(false);
  };

  const onUploadEffect = async (e) => {
    const file = e.target.files[0]; if(!file) return;
    const url = URL.createObjectURL(file);
    setClipboardClip({url, label: file.name.replace(/\.[^.]+$/,"")});
  };

  const fmtT = (s) => `${Math.floor(s/60)}:${String(Math.floor(s%60)).padStart(2,"0")}`;

  const sideBtn = (icon, label, onClick, active) => (
    <button onClick={onClick} title={label}
      style={{width: isNarrow? undefined:52, height:44, flex: isNarrow? "1 1 68px":"none", minWidth: isNarrow? 60:undefined,
        borderRadius:10,border:"1px solid var(--border)",
        background: active?"var(--accent)":"var(--bg-input)", color: active?"#fff":"var(--text-1)",
        display:"flex",alignItems:"center",justifyContent:"center",cursor:"pointer"}}>
      <Icon path={I[icon]} size={18}/>
    </button>
  );

  return (
    <div style={{display:"flex",flexDirection:"column",gap:14,height:"100%"}}>
      {/* ABAS DE PRESETS / SEÇÃO */}
      <div style={{display:"flex",alignItems:"center",gap:8,flexWrap:"wrap"}}>
        <div style={{display:"flex",gap:6,background:"var(--bg-sub)",padding:4,borderRadius:10}}>
          <button onClick={()=>setTab("mixer")} style={{padding:"7px 14px",borderRadius:8,border:"none",cursor:"pointer",fontWeight:700,fontSize:13,background:tab==="mixer"?"var(--accent)":"transparent",color:tab==="mixer"?"#fff":"var(--text-2)"}}>🎛 Mixer</button>
          <button onClick={()=>setTab("buscar")} style={{padding:"7px 14px",borderRadius:8,border:"none",cursor:"pointer",fontWeight:700,fontSize:13,background:tab==="buscar"?"var(--accent)":"transparent",color:tab==="buscar"?"#fff":"var(--text-2)"}}>🔎 Buscar Música</button>
          <button onClick={()=>setTab("biblioteca")} style={{padding:"7px 14px",borderRadius:8,border:"none",cursor:"pointer",fontWeight:700,fontSize:13,background:tab==="biblioteca"?"var(--accent)":"transparent",color:tab==="biblioteca"?"#fff":"var(--text-2)"}}>📚 Biblioteca</button>
          <button onClick={()=>setTab("efeitos")} style={{padding:"7px 14px",borderRadius:8,border:"none",cursor:"pointer",fontWeight:700,fontSize:13,background:tab==="efeitos"?"var(--accent)":"transparent",color:tab==="efeitos"?"#fff":"var(--text-2)"}}>🔊 Efeitos Sonoros</button>
        </div>
        {tab==="mixer" && (
          <div style={{display:"flex",gap:6,alignItems:"center",marginLeft:"auto",flexWrap:"wrap"}}>
            {presets.map(p=>(
              <button key={p.id} onClick={()=>setActivePresetId(p.id)}
                style={{padding:"6px 12px",borderRadius:20,border:`1px solid ${p.id===activePresetId?"var(--accent)":"var(--border)"}`,
                  background:p.id===activePresetId?"var(--accent)":"transparent",color:p.id===activePresetId?"#fff":"var(--text-2)",
                  fontSize:12,fontWeight:600,cursor:"pointer"}}>{p.name}</button>
            ))}
            <button onClick={addPreset} title="Novo preset" style={{width:28,height:28,borderRadius:"50%",border:"1px solid var(--border)",background:"transparent",color:"var(--text-2)",cursor:"pointer"}}><Icon path={I.plus} size={14}/></button>
            <button onClick={renamePreset} title="Renomear" style={{width:28,height:28,borderRadius:"50%",border:"1px solid var(--border)",background:"transparent",color:"var(--text-2)",cursor:"pointer"}}><Icon path={I.edit} size={13}/></button>
            <button onClick={deletePreset} title="Apagar" style={{width:28,height:28,borderRadius:"50%",border:"1px solid var(--border)",background:"transparent",color:"var(--text-3)",cursor:"pointer"}}><Icon path={I.trash} size={13}/></button>
            <button onClick={()=>setEditMode(v=>!v)} style={{padding:"6px 12px",borderRadius:20,border:"1px solid var(--border)",background:editMode?"var(--accent)":"transparent",color:editMode?"#fff":"var(--text-2)",fontSize:12,fontWeight:600,cursor:"pointer"}}>{editMode?"Concluir edição":"Editar pads"}</button>
          </div>
        )}
      </div>

      {tab==="mixer" ? (
        <div style={{display:"flex",flexDirection:"column",gap:14}}>
        <div style={{display:"flex",gap:14,flex:1,minHeight:0,flexWrap:"wrap"}}>
          {/* GRID DE PADS */}
          <div style={{display:"grid",gridTemplateColumns:"repeat(4,1fr)",gap:8,flex:"1 1 480px",alignContent:"start"}}>
            {pads.map(pad=>(
              <button key={pad.id} onClick={()=>editMode? setPendingPad(pad) : triggerPad(pad)}
                style={{aspectRatio:"1.3",borderRadius:10,border:`1px solid ${pad.type!=="empty"?"var(--accent)":"var(--border)"}`,
                  background: pad.type==="sound" ? "linear-gradient(135deg,#3a7bd5,#2a5aa5)" : pad.type==="control" ? "var(--bg-input)" : "var(--bg-sub)",
                  color:"#fff",cursor:"pointer",display:"flex",flexDirection:"column",alignItems:"center",justifyContent:"center",
                  padding:6,gap:2, boxShadow: pad.type!=="empty" ? "0 2px 8px rgba(0,0,0,.25)" : "none"}}>
                <span style={{fontSize:11,fontWeight:800,opacity:.7}}>PAD{pad.id+1}</span>
                <span style={{fontSize:12,fontWeight:700,textAlign:"center",lineHeight:1.15}}>{pad.label}</span>
              </button>
            ))}
          </div>

          {/* BOTOES LATERAIS */}
          <div style={{display:"flex",flexDirection:isNarrow?"row":"column",flexWrap:"wrap",gap:8,
            flex: isNarrow? "1 1 100%":"0 0 60px", order: isNarrow? 2:0}}>
            {sideBtn("play","Play",()=>deck.play(deck.currentTime()),deck.isPlaying)}
            {sideBtn("pause","Pause",()=>deck.pause())}
            {sideBtn("stop","Stop",()=>deck.stop())}
            {sideBtn("refresh","Loop seleção",()=>deck.setLoop(selection?{start:selection.start,end:selection.end}:null))}
            {sideBtn("scissors","Cortar/Salvar trecho",onCopySelection)}
            {sideBtn("record","Gravar (em breve)",()=>alert("Gravação da mixagem final: próxima etapa."))}
          </div>
        </div>

        {/* VOLUME + VELOCIDADE (Deck A) */}
        <div style={{background:"var(--bg-sub)",borderRadius:14,padding:14,display:"flex",gap:24,flexWrap:"wrap"}}>
          <div style={{display:"flex",flexDirection:"column",gap:6,flex:"1 1 200px"}}>
            <span style={{fontSize:11,fontWeight:700,color:"var(--text-2)"}}>🔊 Volume — {(volA*100).toFixed(0)}%</span>
            <input type="range" min={0} max={1.5} step={0.01} value={volA}
              onChange={e=>{ const v=+e.target.value; setVolA(v); }}
              style={{width:"100%"}}/>
          </div>
          <div style={{display:"flex",flexDirection:"column",gap:6,flex:"1 1 240px"}}>
            <span style={{fontSize:11,fontWeight:700,color:"var(--text-2)"}}>🎚 Velocidade/Tom — {rateA.toFixed(2)}x</span>
            <div style={{display:"flex",gap:8,alignItems:"center"}}>
              <button onClick={()=>changeSpeed(-0.05)} style={btn("var(--bg-input)")}>−</button>
              <input type="range" min={0.5} max={2} step={0.01} value={rateA}
                onChange={e=>{ const v=+e.target.value; setRateA(v); deck.setRate(v); }} style={{flex:1}}/>
              <button onClick={()=>changeSpeed(0.05)} style={btn("var(--bg-input)")}>+</button>
              <button onClick={resetSpeed} style={{...btn("var(--bg-input)"),fontSize:11}}>1x</button>
            </div>
          </div>
        </div>

        {/* FAIXAS CORTADAS */}
        {cutClips.length>0 && (
          <div style={{background:"var(--bg-sub)",borderRadius:14,padding:14,display:"flex",flexDirection:"column",gap:8}}>
            <span style={{fontSize:11,fontWeight:700,color:"var(--text-2)"}}>✂️ Faixas cortadas</span>
            <div style={{display:"flex",gap:8,overflowX:"auto",paddingBottom:4}}>
              {cutClips.map(c=>(
                <div key={c.id} style={{border:"1px solid var(--border)",borderRadius:10,padding:8,minWidth:150,flexShrink:0,display:"flex",flexDirection:"column",gap:6}}>
                  <span style={{fontSize:11,fontWeight:600,whiteSpace:"nowrap",overflow:"hidden",textOverflow:"ellipsis"}}>{c.label}</span>
                  <div style={{display:"flex",gap:4}}>
                    <button onClick={()=>new Audio(c.url).play()} style={{...btn("var(--bg-input)"),padding:"4px 8px",fontSize:10}}>▶</button>
                    <button onClick={()=>setClipboardClip({url:c.url,label:c.label})} style={{...btn(),padding:"4px 8px",fontSize:10}}>No pad</button>
                    <button onClick={()=>removeCutClip(c.id)} style={{...btn("var(--bg-input)"),padding:"4px 8px",fontSize:10,color:"#e57373"}}>🗑</button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* DECK B + CROSSFADER (TRANSIÇÃO) */}
        <div style={{background:"var(--bg-sub)",borderRadius:14,padding:14,display:"flex",flexDirection:"column",gap:10}}>
          <span style={{fontSize:11,fontWeight:700,color:"var(--text-2)"}}>🔀 Transição — Deck B</span>
          <div style={{display:"flex",gap:8,alignItems:"center",flexWrap:"wrap"}}>
            <button onClick={()=>fileInputBRef.current.click()} style={btn("var(--bg-input)")}>📤 Carregar Faixa B</button>
            <input ref={fileInputBRef} type="file" accept="audio/*" style={{display:"none"}} onChange={onUploadTrackB}/>
            <span style={{fontSize:12,color:"var(--text-2)",fontWeight:600}}>{deckB.name||"Nenhuma faixa B carregada"}</span>
            {sideBtn("play","Play B",()=>deckB.play(deckB.currentTime()),deckB.isPlaying)}
            {sideBtn("pause","Pause B",()=>deckB.pause())}
            {sideBtn("stop","Stop B",()=>deckB.stop())}
          </div>
          <div style={{display:"flex",flexDirection:"column",gap:4}}>
            <div style={{display:"flex",justifyContent:"space-between",fontSize:11,color:"var(--text-2)",fontWeight:700}}>
              <span>A {crossfade<50?`(${(100-crossfade)}%)`:""}</span>
              <span>{crossfade===0?"Só A":crossfade===100?"Só B":"Mixando"}</span>
              <span>B {crossfade>=50?`(${crossfade}%)`:""}</span>
            </div>
            <input type="range" min={0} max={100} step={1} value={crossfade} onChange={e=>setCrossfade(+e.target.value)} style={{width:"100%"}}/>
          </div>
        </div>
        </div>
      ) : tab==="buscar" ? (
        <div style={{display:"flex",flexDirection:"column",gap:12}}>
          <div style={{fontSize:12,color:"var(--text-3)",lineHeight:1.5}}>
            Catálogo Jamendo: milhares de faixas completas com licença Creative Commons, streaming gratuito e legal. Pegue seu Client ID grátis em <b>devportal.jamendo.com</b> (cadastro instantâneo) e cole abaixo.
          </div>
          <div style={{display:"flex",gap:8,flexWrap:"wrap"}}>
            <input style={inp} placeholder="Jamendo Client ID" value={jamendoKey} onChange={e=>setJamendoKey(e.target.value)}/>
            <input style={{...inp,flex:1,minWidth:160}} placeholder="Buscar faixa, artista ou estilo (ex: lofi, rock, samba)" value={jmQuery} onChange={e=>setJmQuery(e.target.value)} onKeyDown={e=>e.key==="Enter"&&searchJamendo()}/>
            <button onClick={searchJamendo} style={btn()}>{jmLoading?"Buscando...":"Buscar"}</button>
          </div>
          <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fill,minmax(220px,1fr))",gap:10}}>
            {jmResults.map(t=>(
              <div key={t.id} style={{border:"1px solid var(--border)",borderRadius:10,padding:10,display:"flex",gap:10,alignItems:"center"}}>
                {t.image && <img src={t.image} alt="" style={{width:44,height:44,borderRadius:8,objectFit:"cover",flexShrink:0}}/>}
                <div style={{flex:1,minWidth:0}}>
                  <div style={{fontSize:12,fontWeight:700,whiteSpace:"nowrap",overflow:"hidden",textOverflow:"ellipsis"}}>{t.name}</div>
                  <div style={{fontSize:11,color:"var(--text-3)",whiteSpace:"nowrap",overflow:"hidden",textOverflow:"ellipsis"}}>{t.artist_name}</div>
                  <div style={{display:"flex",gap:6,marginTop:6}}>
                    <button onClick={()=>new Audio(t.audio).play()} style={{...btn("var(--bg-input)"),padding:"5px 10px",fontSize:11}}>▶ Ouvir</button>
                    <button onClick={()=>loadJamendoTrack(t)} style={{...btn(),padding:"5px 10px",fontSize:11}}>{jmLoadingId===t.id?"Carregando...":"Carregar no deck"}</button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      ) : tab==="biblioteca" ? (
        <div style={{display:"flex",flexDirection:"column",gap:12}}>
          <div style={{fontSize:12,color:"var(--text-3)",lineHeight:1.5}}>
            Suas próprias músicas, enviadas do celular/computador. Ficam salvas no banco e disponíveis em qualquer dispositivo.
          </div>
          <div style={{display:"flex",gap:8,alignItems:"center",flexWrap:"wrap"}}>
            <div style={{position:"relative",flex:1,minWidth:180}}>
              <span style={{position:"absolute",left:10,top:"50%",transform:"translateY(-50%)",opacity:.5}}><Icon path={I.search} size={15}/></span>
              <input style={{...inp,width:"100%",paddingLeft:32}} placeholder="Pesquisar na biblioteca..." value={libSearch} onChange={e=>setLibSearch(e.target.value)}/>
            </div>
            <button onClick={()=>libraryInputRef.current.click()} style={btn()}>{libUploading?"Enviando...":"📤 Subir MP3"}</button>
            <input ref={libraryInputRef} type="file" accept="audio/*" multiple style={{display:"none"}}
              onChange={async e=>{ const files=[...e.target.files]; for(const f of files) await uploadToLibrary(f); e.target.value=""; }}/>
          </div>
          {libLoading ? <div style={{fontSize:12,color:"var(--text-3)"}}>Carregando...</div> : (
            <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fill,minmax(220px,1fr))",gap:10}}>
              {filteredLibrary.length===0 && <div style={{fontSize:12,color:"var(--text-3)"}}>Nenhuma música na biblioteca ainda.</div>}
              {filteredLibrary.map(t=>(
                <div key={t.id} style={{border:"1px solid var(--border)",borderRadius:10,padding:10,display:"flex",flexDirection:"column",gap:6}}>
                  <div style={{fontSize:12,fontWeight:700,whiteSpace:"nowrap",overflow:"hidden",textOverflow:"ellipsis"}}>{t.name}</div>
                  <div style={{fontSize:11,color:"var(--text-3)"}}>{(t.file_size/1024/1024).toFixed(1)}MB</div>
                  <div style={{display:"flex",gap:6,flexWrap:"wrap"}}>
                    <button onClick={()=>playLibraryTrack(t)} style={{...btn("var(--bg-input)"),padding:"5px 10px",fontSize:11}}>{libPlayingId===t.id?"⏸ Pausar":"▶ Ouvir"}</button>
                    <button onClick={()=>loadLibraryTrackToDeck(t)} style={{...btn(),padding:"5px 10px",fontSize:11}}>{jmLoadingId==="lib-"+t.id?"Carregando...":"Carregar no deck"}</button>
                    <button onClick={()=>deleteFromLibrary(t.id)} style={{...btn("var(--bg-input)"),padding:"5px 10px",fontSize:11,color:"#e57373"}}>🗑</button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      ) : (
        <div style={{display:"flex",flexDirection:"column",gap:12}}>
          <div style={{fontSize:12,color:"var(--text-3)",lineHeight:1.5}}>
            Efeitos sonoros próprios (upload) ou buscados via Freesound.org (biblioteca gratuita, licença Creative Commons). Cole sua API key gratuita (freesound.org/apiv2/apply/) para habilitar a busca.
          </div>
          <div style={{display:"flex",gap:8,flexWrap:"wrap"}}>
            <input style={inp} placeholder="Freesound API key" value={freesoundKey} onChange={e=>setFreesoundKey(e.target.value)}/>
            <input style={{...inp,flex:1,minWidth:160}} placeholder="Buscar efeito (ex: airhorn, applause, buzina)" value={fsQuery} onChange={e=>setFsQuery(e.target.value)} onKeyDown={e=>e.key==="Enter"&&searchFreesound()}/>
            <button onClick={searchFreesound} style={btn()}>{fsLoading?"Buscando...":"Buscar"}</button>
            <button onClick={()=>effectInputRef.current.click()} style={btn("var(--bg-input)")}>📤 Upload próprio</button>
            <input ref={effectInputRef} type="file" accept="audio/*" style={{display:"none"}} onChange={onUploadEffect}/>
          </div>
          <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fill,minmax(140px,1fr))",gap:8}}>
            {fsResults.map(r=>(
              <div key={r.id} style={{border:"1px solid var(--border)",borderRadius:10,padding:10,display:"flex",flexDirection:"column",gap:6}}>
                <span style={{fontSize:12,fontWeight:600}}>{r.name}</span>
                <div style={{display:"flex",gap:6}}>
                  <button onClick={()=>new Audio(r.previews["preview-hq-mp3"]).play()} style={{...btn("var(--bg-input)"),padding:"5px 10px",fontSize:11}}>▶ Ouvir</button>
                  <button onClick={()=>setClipboardClip({url:r.previews["preview-hq-mp3"], label:r.name})} style={{...btn(),padding:"5px 10px",fontSize:11}}>Usar</button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* AREA INFERIOR: WAVEFORM */}
      <div style={{background:"var(--bg-sub)",borderRadius:14,padding:14,display:"flex",flexDirection:"column",gap:8}}>
        <div style={{display:"flex",alignItems:"center",gap:10,flexWrap:"wrap"}}>
          <button onClick={()=>fileInputRef.current.click()} style={btn("var(--bg-input)")}>
            <span style={{display:"flex",alignItems:"center",gap:6}}><Icon path={I.upload} size={14}/> Carregar música</span>
          </button>
          <input ref={fileInputRef} type="file" accept="audio/*" style={{display:"none"}} onChange={onUploadTrack}/>
          <span style={{fontSize:12,color:"var(--text-2)",fontWeight:600}}>{deck.name||"Nenhuma faixa carregada"}</span>
          <span style={{fontSize:12,color:"var(--text-3)",marginLeft:"auto"}}>{fmtT(deck.currentTime())} / {fmtT(deck.duration||0)}</span>
        </div>
        {streamOnly && (
          <div style={{background:"var(--bg-input)",borderRadius:8,padding:8,display:"flex",flexDirection:"column",gap:6}}>
            <span style={{fontSize:11,color:"var(--text-3)"}}>🌐 Streaming direto (sem CORS pra edição de waveform): <b>{streamOnly.label}</b></span>
            <audio src={streamOnly.url} controls style={{width:"100%"}}/>
          </div>
        )}
        <Waveform deck={deck} selection={selection} onSelection={setSelection} tick={tick}/>
        {selection && <div style={{fontSize:11,color:"var(--text-3)"}}>Seleção: {selection.start.toFixed(2)}s → {selection.end.toFixed(2)}s ({(selection.end-selection.start).toFixed(2)}s) — use "Copiar trecho" pra virar um pad, ou "Loop seleção" pra repetir ao vivo.</div>}
      </div>

      {clipboardClip && (
        <div style={{position:"fixed",bottom:20,left:"50%",transform:"translateX(-50%)",background:"var(--accent)",color:"#fff",padding:"10px 18px",borderRadius:30,fontSize:13,fontWeight:600,display:"flex",gap:10,alignItems:"center",zIndex:50,boxShadow:"0 4px 20px rgba(0,0,0,.3)"}}>
          🎵 {clipboardClip.label} — toque em um pad pra colar
          <button onClick={()=>setClipboardClip(null)} style={{background:"rgba(255,255,255,.2)",border:"none",borderRadius:20,color:"#fff",padding:"3px 10px",cursor:"pointer",fontSize:12}}>cancelar</button>
        </div>
      )}

      {pendingPad && (
        <Modal title={`Editar ${pendingPad.label}`} onClose={()=>{ setPendingPad(null); setLibPickerOpen(false); }}>
          <div style={{display:"flex",flexDirection:"column",gap:12}}>
            <input style={inp} placeholder="Nome do pad" defaultValue={pendingPad.label}
              onBlur={e=>updatePads(pads.map(p=>p.id===pendingPad.id?{...p,label:e.target.value}:p))}/>
            <div style={{display:"flex",gap:8,flexWrap:"wrap"}}>
              {["loop_toggle","transpose_down","transpose_up","octave_down","octave_up","normal_speed"].map(a=>(
                <button key={a} onClick={()=>{ updatePads(pads.map(p=>p.id===pendingPad.id?{...p,type:"control",action:a,url:null}:p)); setPendingPad(null); }}
                  style={{...btn("var(--bg-input)"),fontSize:11,padding:"6px 10px"}}>{a.replace("_"," ")}</button>
              ))}
              <button onClick={()=>{ updatePads(pads.map(p=>p.id===pendingPad.id?{...p,type:"empty",url:null,action:null}:p)); setPendingPad(null); }}
                style={{...btn("var(--bg-input)"),fontSize:11,padding:"6px 10px"}}>limpar pad</button>
            </div>
            <button onClick={()=>{ setLibPickerOpen(true); loadLibrary(); }} style={{...btn(),fontSize:12,alignSelf:"flex-start"}}>🎵 Adicionar música da biblioteca</button>
            {libPickerOpen && (
              <div style={{border:"1px solid var(--border)",borderRadius:10,padding:10,display:"flex",flexDirection:"column",gap:8,maxHeight:260,overflow:"auto"}}>
                <div style={{position:"relative"}}>
                  <span style={{position:"absolute",left:10,top:"50%",transform:"translateY(-50%)",opacity:.5}}><Icon path={I.search} size={14}/></span>
                  <input style={{...inp,width:"100%",paddingLeft:30}} placeholder="Pesquisar..." value={libSearch} onChange={e=>setLibSearch(e.target.value)}/>
                </div>
                {libLoading && <span style={{fontSize:11,color:"var(--text-3)"}}>Carregando...</span>}
                {!libLoading && filteredLibrary.length===0 && <span style={{fontSize:11,color:"var(--text-3)"}}>Nenhuma música encontrada. Suba na aba Biblioteca primeiro.</span>}
                {filteredLibrary.map(t=>(
                  <button key={t.id} onClick={()=>assignLibraryTrackToPad(t)}
                    style={{...btn("var(--bg-input)"),fontSize:12,textAlign:"left",justifyContent:"flex-start"}}>{t.name}</button>
                ))}
              </div>
            )}
            <div style={{fontSize:11,color:"var(--text-3)"}}>Dica: pra colocar um som/efeito no pad, feche este modal, copie um trecho da waveform ou use um efeito da aba "Efeitos Sonoros" e toque no pad.</div>
          </div>
        </Modal>
      )}
    </div>
  );
}

// ─── PEDRO — bichinho virtual do Gustavo (ver docs/PEDRO-VIRTUAL.md) ────────

// Chave pública VAPID (é seguro expor no client — a privada fica só no servidor)
const VAPID_PUBLIC_KEY = "BKahJboZrxGOHO9eiJ3Xd0yCllKiltvv14ZnhTsA9aQNRhQb6lLK16SmStsZrwDnAL5bixW1PUSIaT7QPnAY0wM";
function urlBase64ToUint8Array(base64String) {
  const padding = "=".repeat((4 - base64String.length % 4) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const raw = atob(base64);
  const arr = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) arr[i] = raw.charCodeAt(i);
  return arr;
}

function PedroAdminModal({ onClose }) {
  const [tab, setTab] = useState("memory");
  const [memories, setMemories] = useState(null);
  const [learned, setLearned] = useState(null);
  const [diary, setDiary] = useState(null);
  const [petAdm, setPetAdm] = useState(null);
  const [necEdit, setNecEdit] = useState({});

  const jpost = (action, body) => fetch(`/api/pedro?action=${action}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const loadMemories = async () => {
    try { const d = await fetch("/api/pedro?action=admin_memory").then(r => r.json()); setMemories(d.memories || []); } catch { setMemories([]); }
  };
  const loadLearned = async () => {
    try { const d = await fetch("/api/pedro?action=admin_learned").then(r => r.json()); setLearned(d.learned || []); } catch { setLearned([]); }
  };
  const loadDiary = async () => {
    try { const d = await fetch("/api/pedro?action=admin_diary").then(r => r.json()); setDiary(d.entradas || []); } catch { setDiary([]); }
  };
  const loadPetAdm = async () => {
    try { const d = await fetch("/api/pedro?action=admin_pet").then(r => r.json()); setPetAdm(d.pet || null); setNecEdit(d.pet?.necessidades || {}); } catch { setPetAdm(null); }
  };
  useEffect(() => { loadMemories(); loadLearned(); loadDiary(); loadPetAdm(); }, []);

  const delMemory = async (id) => { if (!confirm("Apagar esta memória do Pedro?")) return; await jpost("admin_memory_delete", { id }); loadMemories(); };
  const delLearned = async (id) => { if (!confirm("Apagar esta regra ensinada?")) return; await jpost("admin_learned_delete", { id }); loadLearned(); };

  const row = { display:"flex",alignItems:"flex-start",justifyContent:"space-between",gap:10,background:"var(--bg-sub)",border:"1px solid var(--border)",borderRadius:8,padding:"8px 12px" };
  const delBtn = { background:"none",border:"none",color:"var(--text-3)",cursor:"pointer",flexShrink:0 };
  const delDiary = async (id) => { if (!confirm("Apagar esta entrada do diário?")) return; await jpost("admin_diary_delete", { id }); loadDiary(); };
  const savePetAdm = async (body) => { await jpost("admin_pet_set", body); loadPetAdm(); };
  const tabs = [["memory", "Memória"], ["learned", "Ensinado"], ["diary", "Diário"], ["state", "Estado"]];

  return (
    <Modal title="🐾 Cérebro do Pedro" onClose={onClose} wide>
      <div style={{display:"flex",gap:8,marginBottom:16,flexWrap:"wrap"}}>
        {tabs.map(([k, label]) => <button key={k} onClick={() => setTab(k)} style={btn(tab === k ? "var(--accent)" : "var(--bg-sub)")}>{label}</button>)}
      </div>

      {tab === "memory" && (
        <div style={{display:"flex",flexDirection:"column",gap:6}}>
          <div style={{fontSize:12,color:"var(--text-3)",marginBottom:4}}>O que o Pedro sabe sobre você e sobre ele mesmo. Ele guarda sozinho quando você conta algo marcante.</div>
          {memories === null && <div style={{color:"var(--text-3)",fontSize:13}}>Carregando...</div>}
          {memories && memories.length === 0 && <div style={{color:"var(--text-3)",fontSize:13}}>Nenhuma memória ainda 🐾</div>}
          {(memories || []).map(m => (
            <div key={m.id} style={row}>
              <div>
                <div style={{fontSize:13}}>{m.text}</div>
                <div style={{fontSize:10,color:"var(--text-3)"}}>
                  {m.at ? new Date(m.at).toLocaleString("pt-BR") : ""}{m.categoria ? ` · ${m.categoria.replace(/_/g, " ")}` : ""}
                </div>
              </div>
              <button onClick={() => delMemory(m.id)} title="Apagar" style={delBtn}><Icon path={I.trash} size={14}/></button>
            </div>
          ))}
        </div>
      )}

      {tab === "learned" && (
        <div style={{display:"flex",flexDirection:"column",gap:6}}>
          <div style={{fontSize:12,color:"var(--text-3)",marginBottom:4}}>Regras que você ensinou no chat com <b>aprenda: …</b></div>
          {learned === null && <div style={{color:"var(--text-3)",fontSize:13}}>Carregando...</div>}
          {learned && learned.length === 0 && <div style={{color:"var(--text-3)",fontSize:13}}>Nada ensinado ainda. Escreva "aprenda: ..." pro Pedro 🐾</div>}
          {(learned || []).map(l => (
            <div key={l.id} style={row}>
              <div>
                <div style={{fontSize:13}}>{l.text}</div>
                <div style={{fontSize:10,color:"var(--text-3)"}}>{l.at ? new Date(l.at).toLocaleString("pt-BR") : ""}</div>
              </div>
              <button onClick={() => delLearned(l.id)} title="Apagar" style={delBtn}><Icon path={I.trash} size={14}/></button>
            </div>
          ))}
        </div>
      )}

      {tab === "diary" && (
        <div style={{display:"flex",flexDirection:"column",gap:6}}>
          <div style={{fontSize:12,color:"var(--text-3)",marginBottom:4}}>O que o Pedro anotou sobre a vida dele (gerado pela simulação; textos de modelo, e IA só nos momentos marcantes).</div>
          {diary === null && <div style={{color:"var(--text-3)",fontSize:13}}>Carregando...</div>}
          {diary && diary.length === 0 && <div style={{color:"var(--text-3)",fontSize:13}}>Nenhuma entrada ainda 🐾</div>}
          {(diary || []).slice(0, 80).map(e => (
            <div key={e.id} style={row}>
              <div>
                <div style={{fontSize:13}}>{e.texto}</div>
                <div style={{fontSize:10,color:"var(--text-3)"}}>{new Date(e.quando).toLocaleString("pt-BR")} · {e.tipo}{e.marcante ? " · marcante" : ""} · {e.fonte}{e.reacao ? " · 💛" : ""}</div>
              </div>
              <button onClick={() => delDiary(e.id)} title="Apagar" style={delBtn}><Icon path={I.trash} size={14}/></button>
            </div>
          ))}
        </div>
      )}
      {tab === "state" && (
        <div style={{display:"flex",flexDirection:"column",gap:10,fontSize:13}}>
          {!petAdm && <div style={{color:"var(--text-3)"}}>Carregando...</div>}
          {petAdm && (<>
            <div style={{color:"var(--text-3)",fontSize:12,lineHeight:1.6}}>
              Último tick: <b>{petAdm.ultimoTick ? new Date(petAdm.ultimoTick).toLocaleString("pt-BR") : "—"}</b> · Visto: {petAdm.visto ? new Date(petAdm.visto).toLocaleString("pt-BR") : "—"}<br/>
              Onde: <b>{petAdm.local?.poi}</b> · Fazendo: <b>{petAdm.atividade?.tipo || "—"}</b>{petAdm.atividade?.ate ? ` (até ${new Date(petAdm.atividade.ate).toLocaleTimeString("pt-BR")})` : ""} · Humor: <b>{petAdm.humor}</b><br/>
              Push hoje: {petAdm.push?.n || 0}/{petAdm.config?.push?.max ?? 3}{petAdm.push?.ultimoTipo ? ` (último: ${petAdm.push.ultimoTipo})` : ""} · Biscoitos: {petAdm.inventario?.moedas}
            </div>
            <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(130px,1fr))",gap:8}}>
              {["fome","sede","energia","diversao","afeto","higiene"].map(k => (
                <label key={k} style={{display:"flex",flexDirection:"column",gap:2,fontSize:11,color:"var(--text-3)",textTransform:"capitalize"}}>{k} (0–100, 100 = satisfeito)
                  <input type="number" min="8" max="100" value={Math.round(necEdit[k] ?? 0)} onChange={e => setNecEdit({ ...necEdit, [k]: e.target.value })} style={{...inp,fontSize:13,padding:"6px 8px"}}/>
                </label>
              ))}
            </div>
            <div style={{display:"flex",gap:8,flexWrap:"wrap"}}>
              <button onClick={() => savePetAdm({ necessidades: necEdit })} style={btn()}>Salvar necessidades</button>
              <button onClick={() => { if (confirm("Voltar as necessidades ao padrão?")) savePetAdm({ reset: true }); }} style={btn("var(--bg-sub)")}>Resetar</button>
              <button onClick={loadPetAdm} style={btn("var(--bg-sub)")}>Atualizar</button>
            </div>
          </>)}
        </div>
      )}
    </Modal>
  );
}

// Cena 3D do Pedro (three.js + gato procedural): carregada só quando a tela do Pedro abre.
const PedroScreen = lazy(() => import("./pedro/PedroScreen.jsx"));

// Tela própria do Pedro ("Pedro" na Home). Sem botão flutuante nas outras telas: ele só vive aqui dentro.
function PedroPage({ onBack, abrirMsg }) {
  const [adminOpen, setAdminOpen] = useState(false);
  const [notifPerm, setNotifPerm] = useState(() => (typeof Notification !== "undefined" ? Notification.permission : "unsupported"));

  const subscribePush = async () => {
    try {
      if (!("serviceWorker" in navigator) || !("PushManager" in window)) return;
      const reg = await navigator.serviceWorker.ready;
      let sub = await reg.pushManager.getSubscription();
      if (!sub) {
        sub = await reg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: urlBase64ToUint8Array(VAPID_PUBLIC_KEY),
        });
      }
      await fetch("/api/pedro?action=push_subscribe", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ subscription: sub }),
      });
    } catch (e) { console.error("Pedro push subscribe:", e); }
  };

  useEffect(() => {
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js").then(() => {
        if (typeof Notification !== "undefined" && Notification.permission === "granted") subscribePush();
      }).catch(() => {});
    }
  }, []);

  const requestNotifPerm = async () => {
    if (typeof Notification === "undefined") return;
    const perm = await Notification.requestPermission();
    setNotifPerm(perm);
    if (perm === "granted") subscribePush();
  };

  return (
    <>
      <Suspense fallback={<div style={{position:"fixed",inset:0,zIndex:1500,background:"#f3e3c8",color:"#4a3524",display:"flex",alignItems:"center",justifyContent:"center",fontSize:14}}>Acordando o Pedro… 🐾</div>}>
        <PedroScreen useKV={useKV} onBack={onBack} onOpenAdmin={() => setAdminOpen(true)} notifPerm={notifPerm} onEnableNotif={requestNotifPerm} abrirMsg={abrirMsg}/>
      </Suspense>
      {adminOpen && <div style={{position:"relative",zIndex:1600}}><PedroAdminModal onClose={() => setAdminOpen(false)}/></div>}
    </>
  );
}

// Tile "Pedro" da Home (só aparece com o Pedro ativo — ver src/pedro-standby.js).
function PedroCard({ onClick }) {
  return (
    <div onClick={onClick} style={{...homeCardStyle("#7a4a22"), height:"100%"}}>
      <CardHeader icon={null} label="Pedro"/>
      <div style={{display:"flex",justifyContent:"center",margin:"4px 0 14px"}}>
        <img src="/pedro-avatar.jpg" alt="Pedro" width={64} height={64} style={{borderRadius:"50%",objectFit:"cover",boxShadow:"0 2px 10px rgba(0,0,0,0.35)"}}/>
      </div>
      <div style={{fontSize:13,color:"rgba(255,255,255,0.9)",textAlign:"center"}}>Vem ver o que o Pedro tá fazendo 🐾</div>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────
// PAINEL-3: barra de comando global do Jarbas — "@jarbas" em qualquer lugar.
// Ícone flutuante discreto (canto esquerdo, pra nunca colidir com o do Pedro)
// + atalho Ctrl/⌘+J, abrindo um painel de conversa compacto (mesmo padrão do
// PedroWidget acima, mas conversando com o companion de verdade via
// /api/jarbas?action=chat — mesmas ferramentas do chat de voz, execução ao
// vivo). Histórico fica só neste painel (jarbas_painel_chat_v1), separado da
// conversa do app de voz (mem.history) — são dois lugares diferentes.
// ─────────────────────────────────────────────────────────────────────────
function JarbasCardMini({ card }) {
  if (!card || typeof card !== "object") return null;
  return (
    <div style={{background:"var(--bg-input)",border:"1px solid var(--border)",borderRadius:10,padding:"10px 12px",fontSize:12.5,marginTop:4}}>
      {card.titulo && <div style={{fontWeight:700,marginBottom:card.valor||card.linhas?4:0,color:"var(--text-2)"}}>{card.titulo}</div>}
      {card.valor && <div style={{fontSize:18,fontWeight:800,color:"var(--accent)"}}>{card.valor}{card.sub ? <span style={{fontSize:11,fontWeight:400,color:"var(--text-3)",marginLeft:6}}>{card.sub}</span> : null}</div>}
      {Array.isArray(card.linhas) && card.linhas.length > 0 && (
        <ul style={{margin:"4px 0 0",paddingLeft:16,color:"var(--text-2)"}}>
          {card.linhas.map((l, i) => <li key={i}>{l}</li>)}
        </ul>
      )}
    </div>
  );
}

function JarbasCommandBar() {
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useKV("jarbas_painel_chat_v1", []);
  const [input, setInput] = useState("");
  const [thinking, setThinking] = useState(false);
  const [unread, setUnread] = useState(false);
  const scrollRef = useRef(null);
  const inputRef = useRef(null);

  // Atalho global Ctrl/⌘+J, em qualquer página — abre/fecha o painel.
  useEffect(() => {
    const onKeyDown = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "j") {
        e.preventDefault();
        setOpen(o => !o);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  useEffect(() => {
    if (open) {
      setUnread(false);
      setTimeout(() => inputRef.current?.focus(), 50);
      scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: "smooth" });
    }
  }, [open, messages]);

  const pushJarbas = (patch) => {
    setMessages(prev => [...prev, { from: "jarbas", at: Date.now(), ...patch }].slice(-60));
    if (!open) setUnread(true);
  };

  const falar = (texto) => {
    try {
      if (!("speechSynthesis" in window) || !texto) return;
      speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(texto);
      u.lang = "pt-BR";
      speechSynthesis.speak(u);
    } catch {}
  };

  const desfazer = async (undoId, msgIdx) => {
    try {
      const r = await fetch("/api/jarbas?action=desfazer", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: undoId }),
      });
      const d = await r.json();
      setMessages(prev => prev.map((m, i) => i === msgIdx ? { ...m, undoUsado: !!d?.ok, undoErro: d?.ok ? null : (d?.error || "falhou") } : m));
    } catch {
      setMessages(prev => prev.map((m, i) => i === msgIdx ? { ...m, undoErro: "sem conexão" } : m));
    }
  };

  const send = async () => {
    const text = input.trim();
    if (!text || thinking) return;
    const userMsg = { from: "user", text, at: Date.now() };
    const history = [...messages, userMsg];
    setMessages(prev => [...prev, userMsg].slice(-60));
    setInput("");
    setThinking(true);
    try {
      const r = await fetch("/api/jarbas?action=chat", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ messages: history.slice(-12).map(m => ({ role: m.from === "jarbas" ? "assistant" : "user", content: m.text || "", at: m.at ? new Date(m.at).toISOString() : null })) }),
      });
      if (!r.ok) {
        const d = await r.json().catch(() => ({}));
        const msg = d?.error === "rate_limited" ? "Calma, muitas mensagens em pouco tempo — espera um minuto e tenta de novo."
          : d?.error === "message_too_long" ? "Essa mensagem ficou grande demais (máximo 2.000 caracteres)."
          : "O Jarbas não respondeu; tente de novo.";
        pushJarbas({ text: msg, erro: true });
        return;
      }
      const d = await r.json();
      pushJarbas({ text: d.reply, emotion: d.emotion, cards: d.cards, undo: Array.isArray(d.undo) && d.undo.length ? d.undo : null });
    } catch {
      pushJarbas({ text: "O Jarbas não respondeu; tente de novo.", erro: true });
    } finally {
      setThinking(false);
    }
  };

  return createPortal(
    <>
      <button onClick={() => setOpen(o => !o)} title="Falar com o Jarbas (Ctrl/⌘+J)"
        style={{position:"fixed",left:20,bottom:20,width:56,height:56,borderRadius:"50%",background:"#050709",
          border:"1px solid rgba(0,224,255,0.4)",boxShadow:"0 4px 16px rgba(0,0,0,0.35)",cursor:"pointer",zIndex:1200,
          display:"flex",alignItems:"center",justifyContent:"center",overflow:"hidden",padding:0}}>
        <img src="/jarbas-tile.svg" alt="Jarbas" style={{width:"78%",height:"78%",objectFit:"contain"}}/>
        {unread && !open && <span style={{position:"absolute",top:2,right:2,width:12,height:12,borderRadius:"50%",background:"#00E0FF",border:"2px solid var(--bg-card)"}}/>}
      </button>
      {open && (
        <div style={{position:"fixed",left:20,bottom:86,width:340,maxWidth:"calc(100vw - 40px)",height:440,
          maxHeight:"calc(100vh - 140px)",background:"var(--bg-card)",border:"1px solid var(--border)",borderRadius:16,
          boxShadow:"0 8px 32px rgba(0,0,0,0.4)",zIndex:1200,display:"flex",flexDirection:"column",overflow:"hidden",animation:"fadeIn .2s ease"}}>
          <div style={{padding:"12px 16px",borderBottom:"1px solid var(--border)",display:"flex",alignItems:"center",justifyContent:"space-between",flexShrink:0}}>
            <span style={{fontWeight:700,fontSize:14,display:"flex",alignItems:"center",gap:8}}>
              <img src="/jarbas-tile.svg" alt="Jarbas" style={{width:22,height:22,borderRadius:6,objectFit:"cover"}}/>
              Jarbas
            </span>
            <button onClick={() => setOpen(false)} style={{background:"none",border:"none",color:"var(--text-3)",cursor:"pointer"}}><Icon path={I.x} size={18}/></button>
          </div>
          <div ref={scrollRef} style={{flex:1,overflowY:"auto",padding:"12px 14px",display:"flex",flexDirection:"column",gap:8}}>
            {messages.length === 0 && (
              <div style={{color:"var(--text-3)",fontSize:12,textAlign:"center",marginTop:20,lineHeight:1.6}}>
                Oi! Eu sou o Jarbas 🔵<br/>Pode escrever direto (tudo aqui já vai pra mim) ou começar com "@jarbas" — "marca reunião amanhã às 10", "cria tarefa X em De Hoje"...
              </div>
            )}
            {messages.map((m, i) => (
              <div key={i} style={{alignSelf: m.from === "jarbas" ? "flex-start" : "flex-end", maxWidth:"88%"}}>
                <div style={{background: m.erro ? "rgba(240,112,112,0.15)" : (m.from === "jarbas" ? "var(--bg-sub)" : "var(--accent)"),
                  color: m.from === "jarbas" ? "var(--text-1)" : "#fff",
                  border: m.erro ? "1px solid rgba(240,112,112,0.4)" : "none",
                  borderRadius:12,padding:"8px 12px",fontSize:13,whiteSpace:"pre-wrap"}}>
                  {m.text}
                </div>
                {m.from === "jarbas" && !m.erro && (
                  <div style={{display:"flex",gap:8,marginTop:4,alignItems:"center",flexWrap:"wrap"}}>
                    <button onClick={() => falar(m.text)} title="Ouvir (voz do navegador)"
                      style={{background:"none",border:"none",color:"var(--text-3)",cursor:"pointer",fontSize:11,padding:0}}>🔊 Ouvir</button>
                    {m.undo && !m.undoUsado && (
                      <button onClick={() => desfazer(m.undo[0].id, i)}
                        style={{background:"none",border:"1px solid var(--border)",borderRadius:8,padding:"2px 8px",color:"var(--text-2)",cursor:"pointer",fontSize:11}}>
                        ↩ Desfazer {m.undo[0].label}
                      </button>
                    )}
                    {m.undoUsado && <span style={{fontSize:11,color:"var(--green)"}}>✓ desfeito</span>}
                    {m.undoErro && <span style={{fontSize:11,color:"var(--red)"}}>desfazer falhou: {m.undoErro}</span>}
                  </div>
                )}
                {Array.isArray(m.cards) && m.cards.map((c, ci) => <JarbasCardMini key={ci} card={c}/>)}
              </div>
            ))}
            {thinking && <div style={{alignSelf:"flex-start",color:"var(--text-3)",fontSize:12}}>Jarbas está pensando...</div>}
          </div>
          <div style={{padding:10,borderTop:"1px solid var(--border)",display:"flex",gap:8,flexShrink:0}}>
            <input ref={inputRef} value={input} onChange={e => setInput(e.target.value)} onKeyDown={e => { if (e.key === "Enter") send(); }}
              placeholder="@jarbas ou qualquer coisa..." maxLength={2000} style={{...inp, fontSize:13, padding:"8px 12px"}}/>
            <button onClick={send} disabled={thinking} style={{...btn(), opacity: thinking ? 0.6 : 1}}><Icon path={I.next} size={16}/></button>
          </div>
        </div>
      )}
    </>,
    document.body
  );
}

function AppContent() {
  const [page, setPageRaw] = useState(()=>{
    try { const p = localStorage.getItem("current_page"); return (p && PAGE_META[p]) ? p : "home"; } catch { return "home"; }
  });
  const setPage = (p) => {
    setPageRaw(p);
    try { localStorage.setItem("current_page", p); } catch {}
  };
  const [viewMode, setViewMode] = useState(()=>localStorage.getItem("view_mode")||"auto");
  const { data:indicData, error:indicError } = useIndicadores();

  // Limpeza única: o tile Ideias foi removido (conteúdo migrado para Rascunho, Imagens & Ideias)
  useEffect(()=>{
    try {
      if (localStorage.getItem("ideas_v1_purged")) return;
      KV.del("ideas_v1").then(()=>KV.getStrict("ideas_v1")).then(v=>{ if (v==null || v==="null") { try { localStorage.removeItem("ideas_v1"); localStorage.setItem("ideas_v1_purged","1"); } catch {} } }).catch(()=>{});
    } catch {}
  },[]);

  // Pedro: tocar num push abre a tela dele já com a mensagem na bolha (?pedro=1&msg=...), ou via postMessage do service worker
  const [pedroMsg, setPedroMsg] = useState(null);
  useEffect(()=>{
    if (!PEDRO_ATIVO) return;
    const params = new URLSearchParams(window.location.search);
    if (params.get("pedro")) {
      setPedroMsg(params.get("msg") || null); setPage("pedro");
      window.history.replaceState({}, "", window.location.pathname);
    }
    const onMsg = (e) => { if (e.data && e.data.type === "pedro-open") { setPedroMsg(e.data.msg || null); setPage("pedro"); } };
    if ("serviceWorker" in navigator) navigator.serviceWorker.addEventListener("message", onMsg);
    return () => { if ("serviceWorker" in navigator) navigator.serviceWorker.removeEventListener("message", onMsg); };
  },[]);

  // After returning from the Google Calendar OAuth flow, jump straight to Agenda
  useEffect(()=>{
    const params = new URLSearchParams(window.location.search);
    if (params.get("google")) {
      setPage("events");
      window.history.replaceState({}, "", window.location.pathname);
    }
  },[]);

  // Apply viewport meta based on mode
  useEffect(()=>{
    let meta = document.querySelector("meta[name=viewport]");
    if(!meta){ meta=document.createElement("meta"); meta.name="viewport"; document.head.appendChild(meta); }
    if(viewMode==="desktop"){
      meta.content="width=1280";
    } else if(viewMode==="mobile"){
      meta.content="width=device-width, initial-scale=1.0, maximum-scale=1.0";
    } else {
      meta.content="width=device-width, initial-scale=1.0";
    }
    localStorage.setItem("view_mode", viewMode);
  },[viewMode]);
  const meta = PAGE_META[page]||PAGE_META.home;

  const ViewToggle = () => (
    <div style={{display:"flex",gap:3,alignItems:"center",flexShrink:0}}>
      {[
        {k:"auto",   icon:"⚡", title:"Automático"},
        {k:"mobile", icon:"📱", title:"Mobile"},
        {k:"desktop",icon:"🖥", title:"Desktop"},
      ].map(o=>(
        <button key={o.k} onClick={()=>setViewMode(o.k)}
          title={o.title}
          style={{background:viewMode===o.k?"var(--accent)":"transparent",
            border:`1px solid ${viewMode===o.k?"var(--accent)":"var(--border)"}`,
            color:viewMode===o.k?"#fff":"var(--text-3)",
            borderRadius:8, padding:"4px 9px", cursor:"pointer",
            fontSize:13, lineHeight:1, transition:"all .15s"}}>
          {o.icon}
        </button>
      ))}
    </div>
  );

  const renderPage = () => {
    switch(page) {
      case "diary":      return <DiaryPage/>;
      case "tasks":      return <TasksPage/>;
      case "docs":       return <DocsPage/>;
      case "c2lz":       return <C2LZPage/>;
      case "equipe":     return <EquipePage/>;
      case "rascunhos":  return <RascunhosPage/>;
      case "bills":      return <BillsPage/>;
      case "events":     return <AgendaPage/>;
      case "lists":      return <ListsPage/>;
      case "weather":    return <WeatherPage/>;
      case "whiteboard": return <WhiteboardPage/>;
      case "bat":          return <BatPage/>;
      case "letreiro":      return <LetreirPage/>;
      case "dj":         return <DJPage/>;
      case "projects":   return <ProjectsPage/>;
      case "jarbas":     return <JarbasPage/>;
      case "saude":      return <SaudePage/>;
      case "pedro":      return null; // a tela do Pedro é um overlay em tela cheia (PedroPage)
      default:           return <HomePage onNavigate={setPage}/>;
    }
  };

  return (
    <div style={{minHeight:"100vh",display:"flex",flexDirection:"column"}}>
      {/* TOP BAR */}
      <header style={{background:"var(--bg-bar)",borderBottom:"1px solid var(--border)",padding:"0 20px",height:64,flexShrink:0,display:"flex",alignItems:"center",justifyContent:"space-between",gap:16,minWidth:0}}>
        <div style={{display:"flex",alignItems:"center",gap:10,flexShrink:0}}>
          <div style={{width:32,height:32,display:"flex",alignItems:"center",justifyContent:"center"}}>
            <BrandMark size={32}/>
          </div>
          <div className="app-brand-title" style={{fontWeight:800,fontSize:14,letterSpacing:0.5,lineHeight:1}}>PAINEL DE CONTROLE</div>
        </div>
        <div style={{flex:1,minWidth:0,overflow:"hidden",display:"flex"}}>
          <div style={{margin:"0 auto",minWidth:0,maxWidth:"100%",display:"flex"}}>
            <IndicatorsRow data={indicData} error={indicError}/>
          </div>
        </div>
        <div style={{display:"flex",alignItems:"center",gap:6,flexShrink:0}}>
          {(page==="home"||page==="projects"||page==="below"||page==="games"||page==="countdown") && <PageCompass page={page} setPage={setPage}/>}
          {[["search",()=>{}],["bell",()=>{}],["calendar",()=>setPage("events")],["gear",()=>{}]].map(([ic,fn])=>(
            <button key={ic} onClick={fn}
              style={{width:34,height:34,borderRadius:"50%",background:"var(--bg-card)",border:"1px solid var(--border)",
                display:"flex",alignItems:"center",justifyContent:"center",cursor:"pointer",color:"var(--text-2)"}}>
              <Icon path={I[ic]} size={15}/>
            </button>
          ))}
          <button key="logout" title="Sair" onClick={async ()=>{
              try { await fetch("/api/auth", { method: "DELETE" }); } catch {}
              window.dispatchEvent(new CustomEvent("painel:unauthorized"));
            }}
            style={{width:34,height:34,borderRadius:"50%",background:"var(--bg-card)",border:"1px solid var(--border)",
              display:"flex",alignItems:"center",justifyContent:"center",cursor:"pointer",color:"var(--text-2)",fontSize:13}}>
            🔒
          </button>
        </div>
      </header>

      {/* BREADCRUMB BAR */}
      {page!=="home" && (
      <div style={{background:"var(--bg-sub)",borderBottom:"1px solid var(--border-2)",padding:"0 20px",height:40,display:"flex",alignItems:"center",gap:10}}>
        <button onClick={()=>setPage("home")} style={{background:"none",border:"none",color:"var(--text-3)",cursor:"pointer",display:"flex",alignItems:"center",gap:4,fontSize:12}}>
          <Icon path={I.back} size={14}/> Menu
        </button>
        <span style={{color:"var(--border)",fontSize:12}}>/</span>
        <span style={{fontSize:13,fontWeight:700,color:"var(--text-1)"}}>{meta.emoji?`${meta.emoji} `:""}{meta.label}</span>
        <div style={{marginLeft:"auto",display:"flex",alignItems:"center",gap:8}}>
          <ViewToggle/>
          <LiveBadge label=""/>
          <span style={{fontSize:10,color:"var(--text-3)"}}>v3.0</span>
        </div>
      </div>
      )}

      {/* CONTENT */}
      <main style={{flex:1,padding: (page==="home"||page==="projects"||page==="below"||page==="games"||page==="countdown")?"0":"24px 20px",maxWidth: page==="home"||page==="projects"||page==="below"||page==="games"||page==="countdown"||page==="tasks"||page==="jarbas"?"100%":page==="rascunhos"?1600:1280,width:"100%",margin:"0 auto",animation:"fadeIn .2s ease",overflow:(page==="home"||page==="projects"||page==="below"||page==="games"||page==="countdown")?"hidden":"visible",position:"relative"}}>
        {(page==="home"||page==="projects"||page==="below"||page==="games"||page==="countdown") ? (
          <VerticalSlide mode={page} above={<GamesPage onBackToMenu={()=>setPage("home")}/>} bottom={
            <div style={{position:"relative"}}>
              <BelowPage onNavigate={setPage}/>
            </div>
          }>
          <div style={{display:"flex",width:"300%",transform:`translateX(${page==="projects"?"-66.6667%":page==="countdown"?"0%":"-33.3333%"})`,transition:"transform .35s ease"}}>
            <div style={{width:"33.3333%",flexShrink:0,position:"relative"}}>
              <CountdownPage/>
            </div>
            <div style={{width:"33.3333%",flexShrink:0,position:"relative"}}>
              <HomePage onNavigate={setPage}/>
            </div>
            <div style={{width:"33.3333%",flexShrink:0,position:"relative"}}>
              <ProjectsPage/>
            </div>
          </div>
          </VerticalSlide>
        ) : renderPage()}
      </main>


      <footer style={{borderTop:"1px solid var(--border-2)",padding:"8px 20px",display:"flex",justifyContent:"space-between",alignItems:"center"}}>
        <span style={{fontSize:10,color:"var(--border)",letterSpacing:1}}>PAINEL DE CONTROLE PESSOAL · v3.0</span>
        <span style={{fontSize:10,color:"var(--border)"}}>{new Date().toLocaleDateString("pt-BR")}</span>
      </footer>

      {PEDRO_ATIVO && page==="pedro" && <PedroPage onBack={()=>{setPedroMsg(null);setPage("home");}} abrirMsg={pedroMsg}/>}
      <JarbasCommandBar/>
    </div>
  );
}

// ── Login (sessão única, só o Gustavo) — a aba "Dados" com a senha antiga
// continua existindo no painel, mas quem protege de verdade agora é isto. ──
// ─── Bússola de páginas (substitui as setas laterais) ─────────────────────────
function PageCompass({ page, setPage }) {
  const grid = [
    [null, {k:"games",t:"Jogos"}, null],
    [{k:"countdown",t:"Contagem Regressiva"}, {k:"home",t:"Menu"}, {k:"projects",t:"Projetos"}],
    [null, {k:"below",t:"Ferramentas"}, null],
  ];
  return (
    <div className="page-compass" aria-label="Navegação entre páginas">
      {grid.flat().map((c,i)=> c ? (
        <button key={i} title={c.t} aria-label={c.t} onClick={()=>setPage(c.k)} className={page===c.k?"on":""}><i/></button>
      ) : <span key={i}/>)}
    </div>
  );
}

function AuthGate({ children }) {
  const [status, setStatus] = useState("checking"); // checking | authed | login
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const checkSession = () => {
    fetch("/api/auth")
      .then(r => r.json())
      .then(d => setStatus(d.authenticated ? "authed" : "login"))
      .catch(() => setStatus("login"));
  };

  useEffect(() => { checkSession(); }, []);

  useEffect(() => {
    const onUnauthorized = () => setStatus("login");
    window.addEventListener("painel:unauthorized", onUnauthorized);
    return () => window.removeEventListener("painel:unauthorized", onUnauthorized);
  }, []);

  const submit = async (e) => {
    e.preventDefault();
    if (busy || !password) return;
    setBusy(true);
    setError("");
    try {
      const r = await fetch("/api/auth", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password }),
      });
      if (r.ok) {
        setPassword("");
        setStatus("authed");
      } else if (r.status === 429) {
        const d = await r.json().catch(() => ({}));
        setError(`Muitas tentativas. Tente de novo em ${d.retryAfterSeconds || 60}s.`);
      } else {
        setError("Senha incorreta.");
      }
    } catch {
      setError("Falha ao conectar.");
    } finally {
      setBusy(false);
    }
  };

  if (status === "checking") return null;

  if (status === "login") {
    return (
      <div style={{minHeight:"100vh",display:"flex",alignItems:"center",justifyContent:"center",background:"var(--bg-main)"}}>
        <form onSubmit={submit} style={{background:"var(--bg-card)",border:"1px solid var(--border)",borderRadius:16,padding:32,width:300,display:"flex",flexDirection:"column",gap:14}}>
          <div style={{fontWeight:800,fontSize:15,textAlign:"center",marginBottom:4}}>🔒 Painel de Controle</div>
          <input
            type="password"
            autoFocus
            placeholder="Senha"
            value={password}
            onChange={e=>setPassword(e.target.value)}
            style={{padding:"10px 12px",borderRadius:8,border:"1px solid var(--border)",background:"var(--bg-main)",color:"var(--text-1)",fontSize:14}}
          />
          {error && <div style={{color:"#e5484d",fontSize:12}}>{error}</div>}
          <button type="submit" disabled={busy}
            style={{padding:"10px 12px",borderRadius:8,border:"none",background:"var(--accent)",color:"#fff",fontWeight:700,cursor:busy?"default":"pointer",opacity:busy?0.7:1}}>
            {busy ? "Entrando..." : "Entrar"}
          </button>
        </form>
      </div>
    );
  }

  return children;
}

export default function App() {
  return <AuthGate><AppContent/></AuthGate>;
}





























