// Banco (sync_kv + tabelas da Toqi) e Google Agenda falsos, em memória, para os testes.
// ───────────── banco falso (só os comandos SQL que o código usa) ─────────────
export function makeDb() {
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
    // log do Jarbas (append atômico via jsonb) e listagem por prefixo
    if (has("COALESCE(sync_kv.value::jsonb")) {
      const cur = db.kv.get(v[0]); const existing = cur ? JSON.parse(cur.value) : [];
      db.kv.set(v[0], { value: JSON.stringify([...existing, ...JSON.parse(v[1])]), updated_at: v[2] }); return [];
    }
    if (q.startsWith("SELECT key, value FROM sync_kv WHERE key LIKE")) {
      const prefix = v[0].replace(/%$/, "");
      return [...db.kv.entries()].filter(([k]) => k.startsWith(prefix)).map(([key, r]) => ({ key, value: r.value }));
    }
    // tokens
    if (q.startsWith("INSERT INTO integration_tokens")) { db.tokens.push({ id: v[0], name: v[1], token_hash: v[2], scopes: v[3], created_at: v[4], expires_at: v[5], revoked_at: null, last_used_at: null }); return []; }
    if (q.startsWith("SELECT id, name, scopes, created_at")) return db.tokens.map(({ token_hash, ...t }) => t);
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
export function makeGoogle() {
  const g = { events: new Map(), calls: [], pages: [], connected: true, failNext: null, failPage: 0, seq: 1 };
  g.fn = async (method, path = "", { body, params } = {}) => {
    if (!g.connected) return null;
    g.calls.push({ method, path, body, params });
    if (g.failNext) { const status = g.failNext; g.failNext = null; return { status, data: {} }; }
    const id = decodeURIComponent(path.replace(/^\//, ""));
    if (method === "GET" && !id) {
      // listagem paginada (maxResults + pageToken numérico); g.failPage = nº da página (1,2…) que deve falhar
      const size = Number(params?.maxResults || 250), start = Number(params?.pageToken || 0);
      g.pages.push(start);
      if (g.failPage && start / size + 1 === g.failPage) return { status: 500, data: {} };
      const all = [...g.events.values()], items = all.slice(start, start + size);
      return { status: 200, data: { items, ...(start + size < all.length ? { nextPageToken: String(start + size) } : {}) } };
    }
    if (method === "GET") { const e = g.events.get(id); return e ? { status: 200, data: e } : { status: 404, data: {} }; }
    if (method === "POST") {
      const id2 = body.id || "gid" + g.seq++;
      if (g.events.has(id2)) return { status: 409, data: {} };
      const e = { ...body, id: id2 }; g.events.set(id2, e); return { status: 200, data: e };
    }
    if (method === "PATCH") { const e = g.events.get(id); if (!e) return { status: 404, data: {} }; Object.assign(e, body); return { status: 200, data: e }; }
    if (method === "DELETE") { if (!g.events.has(id)) return { status: 410, data: {} }; g.events.delete(id); return { status: 204, data: null }; }
    return { status: 400, data: {} };
  };
  return g;
}

