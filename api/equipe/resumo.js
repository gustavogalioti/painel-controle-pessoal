export const config = { runtime: "edge" };
import { neon } from "@neondatabase/serverless";
import { databaseUrl } from "../_db-url.js";
import { makeEquipeHandler } from "../_equipe-lib.js";

// EQUIPE DE TRABALHO — rota dedicada da ação "resumo" (mesma lógica de /api/equipe?action=resumo).
export default makeEquipeHandler({ getSql: () => neon(databaseUrl()) }, "resumo");
