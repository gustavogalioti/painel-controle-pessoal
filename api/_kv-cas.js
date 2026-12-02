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
