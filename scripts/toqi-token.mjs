#!/usr/bin/env node
// Gerencia os tokens da Toqi. Roda NA SUA MÁQUINA, com DATABASE_URL no ambiente
// (ex.: `vercel env pull .env.local` e `set -a; . ./.env.local; set +a`).
// O token aparece UMA vez, na tela, e só o hash fica no banco. Nunca cole o token no chat
// nem no GitHub: copie direto para o cofre de segredos da Toqi.
//
//   node scripts/toqi-token.mjs create --name Toqi [--preset read|write|full] [--scopes a,b,c] [--days 90]
//     read  = só leitura (diário, tarefas, agenda) — bom para tarefas agendadas de acompanhamento
//     write = tudo que escreve (diário só acrescenta, tarefas, agenda)
//     full  = leitura + escrita (padrão)
//   Recomendado: um token read para o monitoramento automático e um write para quando você pedir uma ação.
//   Validade padrão: 90 dias (--days 0 = sem validade). Para trocar: crie o novo, atualize a Toqi, revogue o antigo.
//   node scripts/toqi-token.mjs list
//   node scripts/toqi-token.mjs revoke <id>
import { neon } from "@neondatabase/serverless";
import { SCOPES, ensureToqiTables, createToken, revokeToken, listTokens } from "../api/_toqi-lib.js";

const PRESETS = {
  read: ["diary:read", "tasks:read", "agenda:read"],
  write: ["diary:append", "tasks:write", "agenda:write"],
  full: SCOPES,
};
const [cmd, ...rest] = process.argv.slice(2);
const flag = (n) => { const i = rest.indexOf("--" + n); return i >= 0 ? rest[i + 1] : undefined; };

if (!process.env.DATABASE_URL) { console.error("Defina DATABASE_URL no ambiente (não cole em chat/GitHub)."); process.exit(1); }
const sql = neon(process.env.DATABASE_URL);
await ensureToqiTables(sql);

if (cmd === "create") {
  const name = flag("name");
  const preset = flag("preset") || "full";
  if (!flag("scopes") && !PRESETS[preset]) { console.error("--preset deve ser read, write ou full"); process.exit(1); }
  const scopes = flag("scopes") ? flag("scopes").split(",").map((s) => s.trim()) : PRESETS[preset];
  const days = flag("days") !== undefined ? Number(flag("days")) : 90;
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
