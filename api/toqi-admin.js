export const config = { runtime: "edge" };
import { neon } from "@neondatabase/serverless";
import { databaseUrl } from "./_db-url.js";
import { hasValidSession } from "./_auth-lib.js";
import { SCOPES, ensureToqiTables, createToken, revokeToken, listTokens, audit, randomId } from "./_toqi-lib.js";

// ─────────────────────────────────────────────────────────────────────────
// Gerenciar os tokens da Toqi pela tela do painel (Jarbas → Sistema → "Acesso da Toqi").
// Exige SESSÃO válida do painel (verificação estrita: vale mesmo com AUTH_ENFORCE desligado) e o
// cabeçalho x-painel (impede envio de formulário de outro site). O token em claro só aparece na
// resposta de "create", uma única vez; no banco fica só o hash. Sem CORS.
//   GET                          → lista (sem segredo)
//   POST {action:"create", name?, preset?: read|write|full, days?: 1–365}
//   POST {action:"revoke", id}
// ─────────────────────────────────────────────────────────────────────────
const HEADERS = { "Content-Type": "application/json", "Cache-Control": "no-store" };
const PRESETS = {
  read: ["diary:read", "tasks:read", "agenda:read"],
  write: ["diary:append", "tasks:write", "agenda:write"],
  full: SCOPES,
  equipe: ["equipe:read", "equipe:write"], // EQUIPE DE TRABALHO: um token por IA (o nome do token é o autor)
  // Servidor MCP (/api/mcp?k=…): Equipe + tarefas, ideias, diário e agenda — para o ChatGPT (plugins) e outros clientes MCP
  mcp: ["equipe:read", "equipe:write", "tasks:read", "tasks:write", "ideas:read", "ideas:write", "diary:read", "diary:append", "agenda:read", "agenda:write"],
};
const MAX_ACTIVE = 20;

const json = (status, body) => new Response(JSON.stringify(body), { status, headers: HEADERS });

export function makeAdminHandler(deps) {
  return async function handler(req) {
    if (req.method === "OPTIONS") return new Response(null, { status: 204 });
    if (!(await deps.isAuthed(req))) return json(401, { ok: false, error: "unauthorized" });
    if (req.headers.get("x-painel") !== "1") return json(403, { ok: false, error: "missing_header" });

    try {
      const sql = deps.getSql();
      await ensureToqiTables(sql);

      if (req.method === "GET") {
        return json(200, { ok: true, tokens: await listTokens(sql) });
      }
      if (req.method !== "POST") return json(405, { ok: false, error: "method_not_allowed" });

      let body;
      try { body = await req.json(); } catch { return json(400, { ok: false, error: "invalid_json_body" }); }
      const requestId = randomId(9);

      if (body?.action === "create") {
        const preset = body.preset || "full";
        if (!PRESETS[preset]) return json(400, { ok: false, error: "invalid_preset" });
        const days = body.days === undefined ? (preset === "equipe" || preset === "mcp" ? 365 : 90) : Number(body.days);
        if (!Number.isInteger(days) || days < 1 || days > 365) return json(400, { ok: false, error: "invalid_days" });
        const name = String(body.name || "Toqi").trim().slice(0, 40) || "Toqi";
        const active = (await listTokens(sql)).filter((t) => !t.revoked_at && (!t.expires_at || Date.parse(t.expires_at) > Date.now()));
        if (active.length >= MAX_ACTIVE) return json(409, { ok: false, error: "too_many_active_tokens", hint: "revogue algum token antigo" });
        const expiresAt = new Date(Date.now() + days * 86400000).toISOString();
        const { id, token } = await createToken(sql, { name, scopes: PRESETS[preset], expiresAt });
        await audit(sql, { requestId, kind: "admin", action: "token_create", entity: "token", entityId: id, result: "ok", detail: { preset, days } });
        return json(201, { ok: true, id, token, name, scopes: PRESETS[preset], expires_at: expiresAt });
      }
      if (body?.action === "revoke") {
        if (typeof body.id !== "string" || !body.id) return json(400, { ok: false, error: "invalid_id" });
        const done = await revokeToken(sql, body.id);
        await audit(sql, { requestId, kind: "admin", action: "token_revoke", entity: "token", entityId: body.id, result: done ? "ok" : "not_found" });
        return json(done ? 200 : 404, { ok: done, ...(done ? {} : { error: "not_found" }) });
      }
      return json(400, { ok: false, error: "unknown_action" });
    } catch (e) {
      if (e && e.message === "preview_sem_banco_isolado") return json(503, { ok: false, error: "preview_sem_banco_isolado" });
      return json(500, { ok: false, error: "internal_error" });
    }
  };
}

export default makeAdminHandler({
  isAuthed: hasValidSession,
  getSql: () => neon(databaseUrl()),
});
