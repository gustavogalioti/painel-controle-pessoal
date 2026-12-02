#!/usr/bin/env node
// Gerencia os tokens da Toqi. Roda NA SUA MÁQUINA, com DATABASE_URL no ambiente
// (ex.: `vercel env pull .env.local` e `set -a; . ./.env.local; set +a`).
// O token aparece UMA vez, na tela, e só o hash fica no banco. Nunca cole o token no chat
// nem no GitHub: copie direto para o cofre de segredos da Toqi.
//
//   node scripts/toqi-token.mjs create --name Toqi [--scopes a,b,c] [--days 365]
//   node scripts/toqi-token.mjs list
//   node scripts/toqi-token.mjs revoke <id>
import { neon } from "@neondatabase/serverless";
import { SCOPES, ensureToqiTables, createToken, revokeToken, listTokens } from "../api/_toqi-lib.js";

const DEFAULT_SCOPES = SCOPES; // leitura de tudo + escritas descritas em docs/TOQI-INTEGRACAO.md
const [cmd, ...rest] = process.argv.slice(2);
const flag = (n) => { const i = rest.indexOf("--" + n); return i >= 0 ? rest[i + 1] : undefined; };

if (!process.env.DATABASE_URL) { console.error("Defina DATABASE_URL no ambiente (não cole em chat/GitHub)."); process.exit(1); }
const sql = neon(process.env.DATABASE_URL);
await ensureToqiTables(sql);

if (cmd === "create") {
  const name = flag("name");
  const scopes = flag("scopes") ? flag("scopes").split(",").map((s) => s.trim()) : DEFAULT_SCOPES;
  const days = Number(flag("days") || 0);
  if (!name) { console.error("Use --name <nome>"); process.exit(1); }
  const expiresAt = days > 0 ? new Date(Date.now() + days * 86400000).toISOString() : null;
  const { id, token } = await createToken(sql, { name, scopes, expiresAt });
  console.log(`Token criado. id=${id} escopos=${scopes.join(",")} expira=${expiresAt || "nunca"}`);
  console.log("Copie AGORA (não será mostrado de novo):\n");
  console.log(token + "\n");
} else if (cmd === "list") {
  for (const t of await listTokens(sql)) console.log(`${t.id}  ${t.name}  [${t.scopes}]  criado=${t.created_at}  expira=${t.expires_at || "-"}  revogado=${t.revoked_at || "-"}  último uso=${t.last_used_at || "-"}`);
} else if (cmd === "revoke") {
  const id = rest[0];
  if (!id) { console.error("Use: revoke <id>"); process.exit(1); }
  console.log((await revokeToken(sql, id)) ? "Revogado (vale imediatamente)." : "Token não encontrado ou já revogado.");
} else {
  console.error("Comandos: create | list | revoke <id>");
  process.exit(1);
}
