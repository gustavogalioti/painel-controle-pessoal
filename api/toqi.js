export const config = { runtime: "edge" };
import { neon } from "@neondatabase/serverless";
import { databaseUrl } from "./_db-url.js";
import { getValidToken } from "./google-calendar.js";
import {
  ACTIONS, ToqiError, ensureToqiTables, authenticate, clearAuthFailures, checkTokenRate, audit, pruneOld,
  idemClaim, idemFinish, idemRelease, makeGcal, randomId,
} from "./_toqi-lib.js";

// ─────────────────────────────────────────────────────────────────────────
// API da Toqi — um único endpoint: /api/toqi?action=<ação>
//   Leitura  (GET):  diary_list, tasks_list, agenda_list, changes
//   Escrita  (POST, JSON, exige cabeçalho Idempotency-Key):
//                    diary_append, task_create, task_update, task_complete, task_progress,
//                    agenda_create, agenda_update, agenda_cancel, changes_ack
// Autenticação: Authorization: Bearer tq_…  (token próprio, ver scripts/toqi-token.mjs).
// Sem CORS: chamada de servidor para servidor. Nada de conteúdo vai para logs.
// Documentação: docs/TOQI-INTEGRACAO.md
// ─────────────────────────────────────────────────────────────────────────

const HEADERS = { "Content-Type": "application/json", "Cache-Control": "no-store" };
const MAX_BODY = 64 * 1024;
const IDEM_RE = /^[A-Za-z0-9_.:-]{8,128}$/;

function respond(status, payload, requestId, extraHeaders = {}) {
  return new Response(JSON.stringify({ ...payload, request_id: requestId }), { status, headers: { ...HEADERS, "X-Request-Id": requestId, ...extraHeaders } });
}

// Fábrica com dependências injetáveis (os testes passam um banco e um Google falsos).
export function makeToqiHandler(deps) {
  return async function handler(req) {
  const requestId = randomId(9);
  if (req.method === "OPTIONS") return new Response(null, { status: 204 });

  const url = new URL(req.url);
  const action = url.searchParams.get("action") || "";
  const def = ACTIONS[action];
  if (!def) return respond(404, { ok: false, error: "unknown_action" }, requestId);
  if (req.method !== def.method) return respond(405, { ok: false, error: "method_not_allowed", expected: def.method }, requestId, { Allow: def.method });

  let sql, auth;
  try {
    sql = deps.getSql();
    await ensureToqiTables(sql);
    auth = await authenticate(sql, req);
  } catch (e) {
    if (e instanceof ToqiError) return respond(e.status, { ok: false, error: e.code, ...e.extra }, requestId);
    return respond(500, { ok: false, error: "internal_error" }, requestId);
  }

  const base = { tokenId: auth.id, requestId, kind: def.kind, action };
  try {
    // corpo (POST) — limitado
    let body = {};
    if (req.method === "POST") {
      const text = await req.text();
      if (text.length > MAX_BODY) throw new ToqiError(413, "body_too_large");
      try { body = text ? JSON.parse(text) : {}; } catch { throw new ToqiError(400, "invalid_json_body"); }
      if (body === null || typeof body !== "object" || Array.isArray(body)) throw new ToqiError(400, "invalid_json_body");
    }
    const input = req.method === "POST" ? body : Object.fromEntries(url.searchParams.entries());

    const needed = def.scope || (def.scopeBy && def.scopeBy(input));
    if (!needed) throw new ToqiError(400, "invalid_field", { field: "source" });
    if (!auth.scopes.includes(needed)) throw new ToqiError(403, "insufficient_scope", { required: needed });
    await checkTokenRate(sql, auth.id, def.kind);
    await clearAuthFailures(sql, req);
    if (Math.random() < 0.02) pruneOld(sql); // faxina eventual (auditoria 90 dias, idempotência 7 dias)

    // idempotência (só escritas de dados)
    const idemKey = req.headers.get("idempotency-key") || "";
    let claimed = false;
    if (def.idem) {
      if (!IDEM_RE.test(idemKey)) throw new ToqiError(400, "idempotency_key_required", { hint: "envie o cabeçalho Idempotency-Key (8–128 caracteres, único por ação pretendida; reutilize-o ao repetir a mesma chamada)" });
      const claim = await idemClaim(sql, auth.id, idemKey, action);
      if (claim.state === "replay") {
        await audit(sql, { ...base, result: "replay" });
        return new Response(claim.body, { status: claim.status, headers: { ...HEADERS, "X-Request-Id": requestId, "Idempotent-Replay": "true" } });
      }
      claimed = true;
    }

    const ctx = { sql, tokenId: auth.id, idemKey: claimed ? idemKey : undefined, gcal: deps.getGcal(sql) };
    let out;
    try {
      out = await def.fn(ctx, input);
    } catch (e) {
      if (claimed) await idemRelease(sql, auth.id, idemKey).catch(() => {});
      throw e;
    }
    const status = out.status ?? 200;
    const payload = out.body ?? out;
    const text = JSON.stringify({ ok: true, ...payload, request_id: requestId });
    if (claimed) {
      // A ação JÁ aconteceu: falhar aqui não pode virar erro para quem chamou (ele repetiria e a ação seria feita de novo).
      // Tenta guardar a resposta; se não conseguir, devolve o sucesso mesmo assim — e, se a chamada for repetida,
      // as marcas gravadas nos itens (ik) e as operações idempotentes impedem duplicação.
      let saved = false;
      for (let i = 0; i < 3 && !saved; i++) {
        try { await idemFinish(sql, auth.id, idemKey, status, text); saved = true; } catch { await new Promise((r) => setTimeout(r, 40 * (i + 1))); }
      }
      if (!saved) out.detail = { ...(out.detail || {}), idem_record_failed: true };
    }
    await audit(sql, { ...base, entity: out.entity, entityId: out.entityId, result: "ok", detail: out.detail });
    return new Response(text, { status, headers: { ...HEADERS, "X-Request-Id": requestId } });
  } catch (e) {
    if (e instanceof ToqiError) {
      await audit(sql, { ...base, result: "error:" + e.code, detail: { status: e.status } });
      return respond(e.status, { ok: false, error: e.code, ...e.extra }, requestId);
    }
    // Nunca devolve nem registra a mensagem do erro: pode conter trechos de conteúdo.
    await audit(sql, { ...base, result: "error:internal" });
    return respond(500, { ok: false, error: "internal_error" }, requestId);
  }
}
}

export default makeToqiHandler({
  getSql: () => neon(databaseUrl()),
  getGcal: (sql) => makeGcal(() => getValidToken(sql)),
});
