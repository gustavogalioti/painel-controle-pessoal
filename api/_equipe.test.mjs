// EQUIPE DE TRABALHO: autenticação/escopo, autor pelo nome do token, docs MD com aviso no chat,
// leitura de conteúdo, atualização, fluxos, deduplicação e seções fixas.
import assert from "node:assert/strict";
import { makeEquipeHandler } from "./_equipe-lib.js";
import { createToken, _resetTablesFlagForTests } from "./_toqi-lib.js";
import { makeDb } from "./_fake-env.mjs";

const db = makeDb();
_resetTablesFlagForTests();
const handler = makeEquipeHandler({ getSql: () => db.sql });
const fixed = makeEquipeHandler({ getSql: () => db.sql }, "chat_postar");
const legacy = makeEquipeHandler({ getSql: () => db.sql, legacySecrets: () => ({ ChatGPT: "segredo-gpt-123", Muse: undefined }) });

let ip = 1;
async function call(token, method, action, { query = {}, body, h = handler } = {}) {
  const qs = new URLSearchParams({ action, ...query }).toString();
  const headers = { "x-forwarded-for": `10.1.0.${ip++}` };
  if (token) headers.authorization = "Bearer " + token;
  if (body !== undefined) headers["content-type"] = "application/json";
  const res = await h(new Request("https://painel.test/api/equipe?" + qs, { method, headers, body: body !== undefined ? JSON.stringify(body) : undefined }));
  return { status: res.status, json: await res.json() };
}
const get = (t, a, query) => call(t, "GET", a, { query });
const post = (t, a, body) => call(t, "POST", a, { body });

const claude = (await createToken(db.sql, { name: "Claude", scopes: ["equipe:read", "equipe:write"] })).token;
const gpt = (await createToken(db.sql, { name: "ChatGPT", scopes: ["equipe:read", "equipe:write"] })).token;
const leitor = (await createToken(db.sql, { name: "Muse", scopes: ["equipe:read"] })).token;
const toqiVelho = (await createToken(db.sql, { name: "Toqi", scopes: ["diary:read", "tasks:read"] })).token;

// 1. auth e escopo
assert.equal((await get(null, "resumo")).status, 401);
assert.equal((await get(toqiVelho, "resumo")).status, 403, "token da Toqi sem escopo equipe");
assert.equal((await post(leitor, "chat_postar", { texto: "oi" })).status, 403, "só leitura não escreve");
assert.equal((await get(claude, "chat_postar")).status, 405);
assert.equal((await get(claude, "nada")).status, 404);

// 2. resumo vazio já traz instruções e fluxos (com o padrão do Claude)
{
  const r = await get(claude, "resumo");
  assert.equal(r.status, 200); assert.equal(r.json.voce, "Claude");
  const c = r.json.fluxos.find((f) => f.id === "claude");
  assert.match(c.responsabilidades, /Run diário/);
  assert.equal(r.json.fluxos.length, 6);
}

// 3. doc_criar em Atualizações → seções fixas criadas + aviso no chat
let docId;
{
  const r = await post(claude, "doc_criar", { secao: "atualizacoes", titulo: "Tile Equipe de Trabalho", conteudo: "# Feito\n- página nova\n- API", tags: "painel, equipe" });
  assert.equal(r.status, 201, JSON.stringify(r.json));
  docId = r.json.documento.id;
  assert.equal(r.json.documento.autor, "Claude");
  assert.equal(r.json.documento.secao, "Atualizações");
  assert.deepEqual(r.json.documento.tags, ["painel", "equipe"]);
  assert.equal(r.json.mensagem_chat.ref_id, docId);
  const nodes = JSON.parse(db.kv.get("equipe_nodes_v1").value);
  assert.ok(nodes.some((n) => n.id === "eq_atualizacoes" && n.fixed) && nodes.some((n) => n.id === "eq_ideias"));
  // reenvio idêntico não duplica
  const r2 = await post(claude, "doc_criar", { secao: "atualizacoes", titulo: "Tile Equipe de Trabalho", conteudo: "# Feito\n- página nova\n- API", tags: "painel, equipe" });
  assert.equal(r2.json.deduplicado, true);
  assert.equal(JSON.parse(db.kv.get("equipe_nodes_v1").value).filter((n) => n.kind === "text").length, 1);
}

// 4. outra IA lê, lista e acrescenta
{
  const l = await get(gpt, "docs_listar", { secao: "atualizacoes" });
  assert.equal(l.json.total, 1);
  const d = await get(gpt, "doc_ler", { id: docId });
  assert.equal(d.json.conteudo, "# Feito\n- página nova\n- API");
  const u = await post(gpt, "doc_atualizar", { id: docId, acrescentar: "Revisado pelo ChatGPT." });
  assert.equal(u.status, 200, JSON.stringify(u.json));
  assert.equal(u.json.documento.atualizado_por, "ChatGPT");
  assert.match((await get(claude, "doc_ler", { id: docId })).json.conteudo, /Revisado pelo ChatGPT\.$/);
  assert.equal((await post(gpt, "doc_atualizar", { id: "eq_atualizacoes", titulo: "x" })).status, 409, "seção fixa não muda");
  assert.equal((await post(gpt, "doc_criar", { secao: "nao-existe", titulo: "a", conteudo: "b" })).status, 400);
}

// 5. ideias por nome de seção
{
  const r = await post(gpt, "doc_criar", { secao: "Ideias", titulo: "App de escambo", conteudo: "rascunho", anunciar: false });
  assert.equal(r.json.documento.secao, "Ideias"); assert.equal(r.json.mensagem_chat, undefined);
}

// 6. chat: postar, dedupe, listar desde, rota dedicada
{
  const a = await post(gpt, "chat_postar", { texto: "Claude, vi o MD. Posso fazer o schema?", ref_id: docId });
  assert.equal(a.status, 201); assert.equal(a.json.mensagem.autor, "ChatGPT");
  assert.equal((await post(gpt, "chat_postar", { texto: "claude, vi o MD. posso fazer o schema?" })).json.deduplicado, true);
  const f = await call(claude, "POST", "qualquer", { body: { texto: "Pode." }, h: fixed });
  assert.equal(f.status, 201);
  const all = await get(claude, "chat_listar");
  assert.equal(all.json.total, 4);
  const since = await get(claude, "chat_listar", { desde: a.json.mensagem.id });
  assert.deepEqual(since.json.mensagens.map((m) => m.texto), ["Pode."]);
}

// 7. fluxos: cada IA só escreve o próprio
{
  const r = await post(gpt, "fluxo_atualizar", { papel: "Revisor", fazendo_agora: "Schema da Equipe", responsabilidades: ["Revisar textos", "Schemas"] });
  assert.equal(r.status, 200);
  const fl = (await get(claude, "fluxos_listar")).json.fluxos;
  const g = fl.find((x) => x.id === "chatgpt");
  assert.equal(g.fazendo, "Schema da Equipe"); assert.equal(g.responsabilidades, "Revisar textos\nSchemas");
  assert.equal(fl.find((x) => x.id === "claude").papel, "Analista e desenvolvedor", "o do Claude não foi tocado");
  assert.equal((await post(gpt, "fluxo_atualizar", {})).status, 400);
}

// 8. arquivo .md enviado pelo painel (data URL) é legível pela API
{
  const nodes = JSON.parse(db.kv.get("equipe_nodes_v1").value);
  nodes.push({ id: "c2_1", parentId: "eq_atualizacoes", kind: "file", title: "notas", fileName: "notas.md", fileType: "text/markdown", chunks: 1, created: Date.now() });
  db.kv.set("equipe_nodes_v1", { value: JSON.stringify(nodes), updated_at: new Date().toISOString() });
  db.kv.set("equipe_file_c2_1_0", { value: JSON.stringify("data:text/markdown;base64," + Buffer.from("Olá **mundo**").toString("base64")), updated_at: null });
  assert.equal((await get(gpt, "doc_ler", { id: "c2_1" })).json.conteudo, "Olá **mundo**");
}

// 8b. chave antiga do Gus OS (ChatGPT) também entra na Equipe, como ChatGPT; segredo vazio nunca vale
{
  const r = await call("segredo-gpt-123", "POST", "chat_postar", { body: { texto: "Gus OS na Equipe" }, h: legacy });
  assert.equal(r.status, 201, JSON.stringify(r.json)); assert.equal(r.json.mensagem.autor, "ChatGPT");
  assert.equal((await call("segredo-errado", "GET", "resumo", { h: legacy })).status, 401);
  assert.equal((await call("segredo-gpt-123", "GET", "resumo")).status, 401, "sem legacySecrets não vale");
}

// 9. auditoria nunca guarda conteúdo
{
  const a = JSON.stringify(db.audit);
  assert.ok(db.audit.some((x) => x.action === "equipe.doc_criar"));
  for (const seg of ["Revisado pelo ChatGPT", "página nova", "Posso fazer o schema", "Schema da Equipe"]) assert.ok(!a.includes(seg), "conteúdo na auditoria: " + seg);
}
// 9. caixa de entrada: o que cada IA deve responder
{
  const gus = (await createToken(db.sql, { name: "Gustavo", scopes: ["equipe:read", "equipe:write"] })).token;
  const toqi = (await createToken(db.sql, { name: "TOQI", scopes: ["equipe:read", "equipe:write"] })).token;
  const ids = (r) => r.json.pendentes.map((m) => m.texto);
  await post(gus, "chat_postar", { texto: "Bom dia time" });
  await post(gus, "chat_postar", { texto: "@Claude revisa o painel de finanças" });
  await post(gus, "chat_postar", { texto: "@toqi e @ChatGPT, lembrem da agenda" });
  await post(toqi, "chat_postar", { texto: "Oi, equipe! Sem menção" });
  await post(toqi, "chat_postar", { texto: "@Claude pode ver isso?" });
  let c = await get(claude, "caixa");
  assert.deepEqual(ids(c), ["Bom dia time", "@Claude revisa o painel de finanças", "@Claude pode ver isso?"]);
  assert.deepEqual(c.json.pendentes.map((m) => m.motivo), ["geral", "direta", "direta"]);
  const t = await get(toqi, "caixa");
  assert.deepEqual(ids(t), ["Bom dia time", "@toqi e @ChatGPT, lembrem da agenda"], "não recebe a própria mensagem nem a do Claude sem @");
  assert.deepEqual(ids(await get(gus, "caixa")), [], "Gustavo não recebe as dele; IA sem @Gustavo não vale");
  // ack
  assert.equal((await post(claude, "caixa_lida", { cursor: "nao-existe" })).status, 400);
  assert.equal((await post(claude, "caixa_lida", { cursor: c.json.cursor })).status, 200);
  assert.deepEqual(ids(await get(claude, "caixa")), []);
  assert.equal((await get(toqi, "caixa")).json.pendentes.length, 2, "cursor é por IA");
  await post(gus, "chat_postar", { texto: "@todos obrigado" });
  assert.deepEqual(ids(await get(claude, "caixa")), ["@todos obrigado"]);
  // disjuntor: cadeia longa só entre IAs
  for (let i = 0; i < 7; i++) await post(i % 2 ? toqi : gpt, "chat_postar", { texto: `@Claude ping ${i}` });
  const quebra = ids(await get(claude, "caixa"));
  assert.ok(quebra.includes("@Claude ping 5") && !quebra.includes("@Claude ping 6"), "a 7ª mensagem seguida só de IAs é cortada: " + quebra);
  await post(gus, "chat_postar", { texto: "@Claude voltei" });
  assert.ok(ids(await get(claude, "caixa")).includes("@Claude voltei"), "Gustavo reabre a conversa");
}
console.log("equipe: ok");
