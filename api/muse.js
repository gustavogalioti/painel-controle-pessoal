export const config = { runtime: "edge" };
import {
  CORS, err, ok, requireMuseAuth,
  lerTarefas, criarTarefa, lerIdeias, criarIdeia, lerDiario, anotarDiario,
  lerAgenda, criarEvento,
} from "./_gusos-lib.js";

// ─────────────────────────────────────────────────────────────────────────
// MUSE — endpoint GENÉRICO, para testes manuais e como fallback.
// Multiplexa as 8 ações via {action, params}.
// Os endpoints DEDICADOS em api/muse/*.js são os preferidos (mesma lógica,
// um por ação), este aqui é só o dispatcher do formato multiplexado.
// Auth: Bearer MUSE_API_SECRET (variável na Vercel, separada do ChatGPT).
// Toda a lógica de negócio vive em api/_gusos-lib.js.
// ─────────────────────────────────────────────────────────────────────────

const ACTIONS = {
  ler_tarefas: lerTarefas,
  criar_tarefa: criarTarefa,
  ler_ideias: lerIdeias,
  criar_ideia: criarIdeia,
  ler_diario: lerDiario,
  anotar_diario: anotarDiario,
  ler_agenda: lerAgenda,
  criar_evento: criarEvento,
};

export default async function handler(req) {
  if (req.method === "OPTIONS") return new Response(null, { headers: CORS });
  if (req.method !== "POST") return err(405, "method_not_allowed");
  if (!requireMuseAuth(req)) return err(401, "unauthorized");

  let body;
  try {
    body = await req.json();
  } catch {
    return err(400, "invalid_json_body");
  }

  const { action, params } = body || {};
  const fn = ACTIONS[action];
  if (!fn) return err(400, "unknown_action");

  try {
    const { neon } = await import("@neondatabase/serverless");
    const sql = neon(process.env.DATABASE_URL);
    const result = await fn(sql, params);
    if (result.fieldError) return err(400, result.fieldError);
    if (result.items !== undefined) return ok({ action, count: result.count, items: result.items });
    return ok({ action, item: result.item, deduplicated: !!result.deduplicated });
  } catch (e) {
    return err(500, "internal_error");
  }
}
