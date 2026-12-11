export const config = { runtime: "edge" };
import { neon } from "@neondatabase/serverless";
import { databaseUrl } from "../_db-url.js";
import { makeEquipeHandler } from "../_equipe-lib.js";

// EQUIPE DE TRABALHO — rota dedicada da ação "doc_criar" (mesma lógica de /api/equipe?action=doc_criar).
export default makeEquipeHandler({ getSql: () => neon(databaseUrl()) }, "doc_criar");
