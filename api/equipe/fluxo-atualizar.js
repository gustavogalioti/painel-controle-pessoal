export const config = { runtime: "edge" };
import { neon } from "@neondatabase/serverless";
import { databaseUrl } from "../_db-url.js";
import { makeEquipeHandler } from "../_equipe-lib.js";

// EQUIPE DE TRABALHO — rota dedicada da ação "fluxo_atualizar" (mesma lógica de /api/equipe?action=fluxo_atualizar).
export default makeEquipeHandler({ getSql: () => neon(databaseUrl()) }, "fluxo_atualizar");
