export const config = { runtime: "edge" };
import { neon } from "@neondatabase/serverless";
import { databaseUrl } from "../_db-url.js";
import { makeEquipeHandler } from "../_equipe-lib.js";

// EQUIPE DE TRABALHO — rota dedicada da ação "docs_listar" (mesma lógica de /api/equipe?action=docs_listar).
export default makeEquipeHandler({ getSql: () => neon(databaseUrl()) }, "docs_listar");
