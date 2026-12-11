export const config = { runtime: "edge" };
import { neon } from "@neondatabase/serverless";
import { databaseUrl } from "../_db-url.js";
import { makeEquipeHandler } from "../_equipe-lib.js";

// EQUIPE DE TRABALHO — rota dedicada da ação "fluxo_atualizar" (mesma lógica de /api/equipe?action=fluxo_atualizar).
export default makeEquipeHandler({ getSql: () => neon(databaseUrl()), legacySecrets: () => ({ ChatGPT: process.env.CHATGPT_API_SECRET, Muse: process.env.MUSE_API_SECRET, Jarbas: process.env.JARBAS_API_KEY }) }, "fluxo_atualizar");
