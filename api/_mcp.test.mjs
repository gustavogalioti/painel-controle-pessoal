// Servidor MCP: chave no endereço, initialize, lista filtrada por escopo, ferramentas da Equipe e do painel.
import assert from "node:assert/strict";
import { makeMcpHandler } from "./_mcp-lib.js";
import { createToken, _resetTablesFlagForTests } from "./_toqi-lib.js";
import { makeDb } from "./_fake-env.mjs";

const db = makeDb();
_resetTablesFlagForTests();
const handler = makeMcpHandler({ getSql: () => db.sql, gusos: () => import("./_gusos-lib.js") });
const ALL = ["equipe:read", "equipe:write", "tasks:read", "tasks:write", "ideas:read", "ideas:write", "diary:read", "diary:append", "agenda:read", "agenda:write"];
const full = (await createToken(db.sql, { name: "ChatGPT", scopes: ALL })).token;
const eqOnly = (await createToken(db.sql, { name: "Muse", scopes: ["equipe:read"] })).token;

let ip = 1, id = 1;
async function rpc(key, method, params, { notify = false } = {}) {
  const body = { jsonrpc: "2.0", method, ...(params ? { params } : {}), ...(notify ? {} : { id: id++ }) };
  const res = await handler(new Request(`https://painel.test/api/mcp${key ? "?k=" + key : ""}`, { method: "POST", headers: { "content-type": "application/json", accept: "application/json, text/event-stream", "x-forwarded-for": `10.2.0.${ip++}` }, body: JSON.stringify(body) }));
  return { status: res.status, json: res.status === 202 ? null : await res.json() };
}
const call = async (key, name, args = {}) => { const r = await rpc(key, "tools/call", { name, arguments: args }); return { ...r.json.result, data: JSON.parse(r.json.result.content[0].text) }; };

assert.equal((await rpc(null, "initialize", {})).status, 401);
assert.equal((await rpc("tq_errado", "initialize", {})).status, 401);
{
  const r = await rpc(full, "initialize", { protocolVersion: "2025-03-26", capabilities: {}, clientInfo: { name: "t", version: "1" } });
  assert.equal(r.json.result.protocolVersion, "2025-03-26");
  assert.ok(r.json.result.capabilities.tools && r.json.result.instructions.includes("EQUIPE"));
  assert.equal((await rpc(full, "notifications/initialized", undefined, { notify: true })).status, 202);
  assert.deepEqual((await rpc(full, "ping")).json.result, {});
  assert.equal((await rpc(full, "nada/disso")).json.error.code, -32601);
}
{
  const t = (await rpc(full, "tools/list")).json.result.tools;
  assert.equal(t.length, 19);
  assert.equal(t.find((x) => x.name === "ler_tarefas").annotations.readOnlyHint, true);
  assert.equal(t.find((x) => x.name === "criar_tarefa").annotations.readOnlyHint, false);
  const t2 = (await rpc(eqOnly, "tools/list")).json.result.tools.map((x) => x.name);
  assert.deepEqual(t2, ["equipe_resumo", "equipe_chat_listar", "equipe_caixa", "equipe_docs_listar", "equipe_doc_ler", "equipe_fluxos_listar"]);
}
{
  const p = await call(full, "equipe_chat_postar", { texto: "ChatGPT conectado via MCP" });
  assert.ok(!p.isError, JSON.stringify(p.data)); assert.equal(p.data.mensagem.autor, "ChatGPT");
  const d = await call(full, "equipe_doc_criar", { titulo: "Teste MCP", conteudo: "# ok" });
  assert.equal(d.data.documento.secao, "Atualizações");
  const r = await call(eqOnly, "equipe_resumo");
  assert.equal(r.data.chat_recente.length, 2);
  const no = await call(eqOnly, "equipe_chat_postar", { texto: "x" });
  assert.equal(no.isError, true); assert.equal(no.data.erro, "insufficient_scope");
  assert.equal((await call(full, "nao_existe")).isError, true);
}
{
  const c = await call(full, "criar_tarefa", { text: "Revisar Equipe", prio: "alta" });
  assert.ok(!c.isError, JSON.stringify(c.data));
  const l = await call(full, "ler_tarefas", { busca: "equipe" });
  assert.equal(l.data.count, 1);
  const i = await call(full, "criar_ideia", { text: "App X" });
  assert.ok(!i.isError);
  const bad = await call(full, "criar_tarefa", {});
  assert.equal(bad.isError, true);
}
assert.ok(!JSON.stringify(db.audit).includes("Revisar Equipe"), "auditoria sem conteúdo");
console.log("mcp: ok");
