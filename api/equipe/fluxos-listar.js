export const config = { runtime: "edge" };
import { neon } from "@neondatabase/serverless";
import { databaseUrl } from "../_db-url.js";
import { makeEquipeHandler } from "../_equipe-lib.js";

// EQUIPE DE TRABALHO — rota dedicada da ação "fluxos_listar" (mesma lógica de /api/equipe?action=fluxos_listar).
export default makeEquipeHandler({ getSql: () => neon(databaseUrl()), legacySecrets: () => ({ ChatGPT: process.env.CHATGPT_API_SECRET, Muse: process.env.MUSE_API_SECRET, Jarbas: process.env.JARBAS_API_KEY }) }, "fluxos_listar");
