import assert from "node:assert/strict";
import { makeAdminHandler } from "./toqi-admin.js";
import { makeToqiHandler } from "./toqi.js";
import { _resetTablesFlagForTests } from "./_toqi-lib.js";
import { makeDb, makeGoogle } from "./_fake-env.mjs";

const db = makeDb();
const google = makeGoogle();
_resetTablesFlagForTests();
let logged = true;
const admin = makeAdminHandler({ isAuthed: async () => logged, getSql: () => db.sql });
const toqi = makeToqiHandler({ getSql: () => db.sql, getGcal: () => google.fn });

const adm = async (method, body, headers = { "x-painel": "1" }) => {
  const res = await admin(new Request("https://painel.test/api/toqi-admin", { method, headers: { "content-type": "application/json", ...headers }, body: body ? JSON.stringify(body) : undefined }));
  return { status: res.status, json: await res.json() };
};

// exige sessão do painel e o cabeçalho
logged = false;
assert.equal((await adm("GET")).status, 401, "sem sessão do painel: recusa");
assert.equal((await adm("POST", { action: "create" })).status, 401);
logged = true;
assert.equal((await adm("GET", undefined, {})).status, 403, "sem x-painel: recusa");
assert.equal((await adm("POST", { action: "create" }, {})).status, 403);

// cria: o token aparece uma vez e funciona na API da Toqi
const c = await adm("POST", { action: "create", name: "Toqi", preset: "full", days: 90 });
assert.equal(c.status, 201);
assert.ok(c.json.token.startsWith("tq_"));
assert.equal(c.json.scopes.length, 6);
assert.ok(!JSON.stringify(db.tokens).includes(c.json.token), "só o hash fica no banco");
const list = await adm("GET");
assert.equal(list.json.tokens.length, 1);
assert.ok(!JSON.stringify(list.json).includes(c.json.token), "a listagem nunca mostra o token");
assert.ok(!("token_hash" in list.json.tokens[0]), "nem o hash");
const use = await toqi(new Request("https://painel.test/api/toqi?action=diary_list&limit=1", { headers: { authorization: "Bearer " + c.json.token, "x-forwarded-for": "10.9.9.9" } }));
assert.equal(use.status, 200, "o token criado pela tela funciona na API");

// validações
assert.equal((await adm("POST", { action: "create", preset: "x" })).status, 400);
assert.equal((await adm("POST", { action: "create", days: 0 })).status, 400);
assert.equal((await adm("POST", { action: "create", days: 9999 })).status, 400);
const ro = await adm("POST", { action: "create", name: "só leitura", preset: "read", days: 7 });
assert.deepEqual(ro.json.scopes, ["diary:read", "tasks:read", "agenda:read"]);
const w = await toqi(new Request("https://painel.test/api/toqi?action=diary_append", { method: "POST", headers: { authorization: "Bearer " + ro.json.token, "idempotency-key": "admin-test-0001", "content-type": "application/json", "x-forwarded-for": "10.9.9.8" }, body: JSON.stringify({ text: "x" }) }));
assert.equal(w.status, 403, "token de leitura não escreve");

// revoga: vale na hora
assert.equal((await adm("POST", { action: "revoke", id: c.json.id })).status, 200);
const dead = await toqi(new Request("https://painel.test/api/toqi?action=diary_list", { headers: { authorization: "Bearer " + c.json.token, "x-forwarded-for": "10.9.9.7" } }));
assert.equal(dead.status, 401, "revogado: 401 imediato");
assert.equal((await adm("POST", { action: "revoke", id: "naoexiste" })).status, 404);

// limite de tokens ativos
for (let i = 0; i < 20; i++) { const r = await adm("POST", { action: "create", name: "t" + i }); if (r.status === 409) break; }
assert.equal((await adm("POST", { action: "create" })).status, 409, "no máximo 20 tokens ativos");

// auditoria sem segredo
const dump = JSON.stringify(db.audit);
assert.ok(db.audit.some((a) => a.action === "token_create") && db.audit.some((a) => a.action === "token_revoke"));
assert.ok(!dump.includes(c.json.token) && !dump.includes(ro.json.token), "auditoria não guarda token");
console.log("_toqi-admin.test.mjs: todos os testes passaram");
