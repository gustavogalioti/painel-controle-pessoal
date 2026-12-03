import assert from "node:assert/strict";
import { databaseUrl } from "./_db-url.js";
assert.equal(databaseUrl({ DATABASE_URL: "prod" }), "prod", "sem VERCEL_ENV (local): DATABASE_URL");
assert.equal(databaseUrl({ VERCEL_ENV: "production", DATABASE_URL: "prod", PREVIEW_DATABASE_URL: "prev" }), "prod");
assert.equal(databaseUrl({ VERCEL_ENV: "preview", DATABASE_URL: "prod", PREVIEW_DATABASE_URL: "prev" }), "prev", "preview usa o banco próprio");
assert.throws(() => databaseUrl({ VERCEL_ENV: "preview", DATABASE_URL: "prod" }), /preview_sem_banco_isolado/, "preview sem banco isolado NÃO cai na produção");
console.log("_db-url.test.mjs: todos os testes passaram");
