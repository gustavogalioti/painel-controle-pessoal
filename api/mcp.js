export const config = { runtime: "edge" };
import { neon } from "@neondatabase/serverless";
import { databaseUrl } from "./_db-url.js";
import { makeMcpHandler } from "./_mcp-lib.js";

// Servidor MCP do painel: https://painel-controle-pearl.vercel.app/api/mcp?k=tq_…
// (chave criada em EQUIPE → 🔑 Acessos, tipo "Completo (MCP)"). Detalhes em api/_mcp-lib.js e docs/EQUIPE-IAS.md.
export default makeMcpHandler({
  getSql: () => neon(databaseUrl()),
  gusos: () => import("./_gusos-lib.js"),
});
