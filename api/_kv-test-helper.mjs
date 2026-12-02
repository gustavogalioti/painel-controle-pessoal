// Ajuda dos testes: faz um `store` (Map chave → texto JSON) responder também aos comandos de
// leitura com versão e gravação condicional do sync_kv (api/_kv-cas.js), como o Postgres faria.
// Devolve um array (resultado) quando trata o comando, ou undefined quando não é com ele.
export function casHandler(store) {
  const versions = new Map();
  let tick = Date.now();
  return function handle(text, v) {
    const q = String(text).replace(/\s+/g, " ");
    if (q.includes("SELECT value, updated_at FROM sync_kv")) {
      return store.has(v[0]) ? [{ value: store.get(v[0]), updated_at: versions.get(v[0]) ?? null }] : [];
    }
    if (q.includes("INSERT INTO sync_kv") && q.includes("DO NOTHING")) {
      if (store.has(v[0])) return [];
      store.set(v[0], v[1]); versions.set(v[0], v[2]); return [{ key: v[0] }];
    }
    if (q.includes("UPDATE sync_kv") && q.includes("updated_at IS NULL")) {
      if (!store.has(v[2]) || versions.get(v[2]) != null) return [];
      store.set(v[2], v[0]); versions.set(v[2], v[1]); return [{ key: v[2] }];
    }
    if (q.includes("UPDATE sync_kv") && q.includes("AND updated_at=")) {
      if (!store.has(v[2]) || (versions.get(v[2]) ?? null) !== v[3]) return [];
      store.set(v[2], v[0]); versions.set(v[2], v[1]); return [{ key: v[2] }];
    }
    return undefined;
  };
}
