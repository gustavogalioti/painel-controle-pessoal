// ─────────────────────────────────────────────────────────────────────────
// Escrita condicional no sync_kv (compare-and-swap por `updated_at`).
//
// Cada coleção do painel é um JSON único numa linha do sync_kv. Quem lê, altera e
// grava a lista inteira "no escuro" apaga o que outro escritor gravou no meio
// (aba antiga do painel, Jarbas, Toqi). Aqui a gravação só vale se a linha ainda
// estiver na versão (updated_at) que o escritor leu; senão devolve { ok:false } e
// quem chamou relê e refaz. Usado por api/db.js e api/_toqi-lib.js.
// ─────────────────────────────────────────────────────────────────────────

// Timestamp sempre estritamente maior que o anterior — duas gravações no mesmo
// milissegundo não podem ficar com o mesmo updated_at (a comparação perderia o conflito).
export function nextTimestamp(prev) {
  const now = new Date().toISOString();
  if (typeof prev === "string" && prev && now <= prev) {
    const t = Date.parse(prev);
    if (!Number.isNaN(t)) return new Date(t + 1).toISOString();
  }
  return now;
}

// base === null → a linha não deveria existir ainda (ou existe com updated_at nulo).
// base === string → só grava se updated_at continuar igual.
export async function kvCasWrite(sql, key, value, base) {
  const ts = nextTimestamp(base);
  if (base === null) {
    let rows = await sql`INSERT INTO sync_kv (key, value, updated_at) VALUES (${key}, ${value}, ${ts})
                         ON CONFLICT (key) DO NOTHING RETURNING key`;
    if (rows.length) return { ok: true, updatedAt: ts };
    rows = await sql`UPDATE sync_kv SET value=${value}, updated_at=${ts} WHERE key=${key} AND updated_at IS NULL RETURNING key`;
    return rows.length ? { ok: true, updatedAt: ts } : { ok: false };
  }
  const rows = await sql`UPDATE sync_kv SET value=${value}, updated_at=${ts} WHERE key=${key} AND updated_at=${base} RETURNING key`;
  return rows.length ? { ok: true, updatedAt: ts } : { ok: false };
}

// Gravação "no escuro" (comportamento antigo) — só para clientes que ainda não
// mandam a versão que leram.
export async function kvBlindWrite(sql, key, value) {
  const ts = new Date().toISOString();
  await sql`INSERT INTO sync_kv (key, value, updated_at) VALUES (${key}, ${value}, ${ts})
            ON CONFLICT (key) DO UPDATE SET value=${value}, updated_at=${ts}`;
  return ts;
}

// ─────────────────────────────────────────────────────────────────────────
// Escritores "ler → alterar → gravar" (Jarbas, ChatGPT) sem reescrever cada comando:
// a leitura registra a versão (updated_at) e o conteúdo lido; a gravação só vale se a linha
// ainda estiver nessa versão. Se outro escritor passou na frente (painel, Toqi, outra chamada),
// relê e MESCLA (três vias, src/kv-merge-lib.js) em vez de sobrescrever. Gravação sem leitura
// prévia na mesma requisição segue "no escuro", como antes.
// ─────────────────────────────────────────────────────────────────────────
import { mergeValues } from "../src/kv-merge-lib.js";

const tracked = new WeakMap(); // sql → Map(key → { raw, updatedAt })

function trackerFor(sql) {
  let m = tracked.get(sql);
  if (!m) { m = new Map(); tracked.set(sql, m); }
  return m;
}

// Devolve o valor já interpretado (null se a chave não existe ou está ilegível).
export async function kvReadTracked(sql, key) {
  const rows = await sql`SELECT value, updated_at FROM sync_kv WHERE key=${key}`;
  const t = trackerFor(sql);
  // Vale a PRIMEIRA leitura desde a última gravação: reler no meio do caminho devolve dados mais novos,
  // mas a lista que o código está editando partiu da primeira — gravar contra a versão da segunda leitura
  // sobrescreveria o que outro escritor gravou entre as duas.
  if (!t.has(key)) t.set(key, rows[0] ? { raw: rows[0].value, updatedAt: rows[0].updated_at ?? null } : { raw: null, updatedAt: null });
  if (!rows[0]) return null;
  try { return JSON.parse(rows[0].value); } catch { return null; }
}

export async function kvWriteTracked(sql, key, value, maxTries = 5) {
  const t = trackerFor(sql);
  const snap = t.get(key);
  if (!snap) { await kvBlindWrite(sql, key, JSON.stringify(value)); return value; }
  let base;
  try { base = snap.raw === null ? undefined : JSON.parse(snap.raw); } catch { base = undefined; }
  let version = snap.updatedAt;
  let mine = value;
  for (let i = 0; i < maxTries; i++) {
    const str = JSON.stringify(mine);
    const w = await kvCasWrite(sql, key, str, version);
    if (w.ok) { t.set(key, { raw: str, updatedAt: w.updatedAt }); return mine; }
    const rows = await sql`SELECT value, updated_at FROM sync_kv WHERE key=${key}`;
    if (!rows[0]) { base = undefined; version = null; continue; }
    let cloud;
    try { cloud = JSON.parse(rows[0].value); } catch { throw new Error("write_conflict_unreadable"); }
    mine = mergeValues(base, mine, cloud);
    base = cloud;
    version = rows[0].updated_at ?? null;
  }
  throw new Error("write_conflict");
}
