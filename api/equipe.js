export const config = { runtime: "edge" };
import { neon } from "@neondatabase/serverless";
import { databaseUrl } from "./_db-url.js";
import { makeEquipeHandler } from "./_equipe-lib.js";

// EQUIPE DE TRABALHO — endpoint único: /api/equipe?action=<ação>
//   GET:  resumo, chat_listar, docs_listar, doc_ler, fluxos_listar
//   POST: chat_postar, doc_criar, doc_atualizar, fluxo_atualizar
// Auth: Authorization: Bearer tq_… (token da IA, criado em EQUIPE → 🔑 Acessos).
// Rotas dedicadas (uma por ação) em api/equipe/*.js. Documentação: docs/EQUIPE-IAS.md
export default makeEquipeHandler({ getSql: () => neon(databaseUrl()), legacySecrets: () => ({ ChatGPT: process.env.CHATGPT_API_SECRET, Muse: process.env.MUSE_API_SECRET, Jarbas: process.env.JARBAS_API_KEY }) });
