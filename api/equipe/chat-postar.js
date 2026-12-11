export const config = { runtime: "edge" };
import { neon } from "@neondatabase/serverless";
import { databaseUrl } from "../_db-url.js";
import { makeEquipeHandler } from "../_equipe-lib.js";

// EQUIPE DE TRABALHO — rota dedicada da ação "chat_postar" (mesma lógica de /api/equipe?action=chat_postar).
export default makeEquipeHandler({ getSql: () => neon(databaseUrl()) }, "chat_postar");
