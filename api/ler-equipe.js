export const config = { runtime: "edge" };
import { neon } from "@neondatabase/serverless";
import { databaseUrl } from "./_db-url.js";
import { ensureToqiTables, authenticate, ToqiError, audit, randomId } from "./_toqi-lib.js";
import { EQUIPE_ACTIONS } from "./_equipe-lib.js";
import { keyFromRequest, withBearer } from "./_mcp-lib.js";
import { eqAgentFromName } from "../src/equipe-lib.js";

// ─────────────────────────────────────────────────────────────────────────
// Link de LEITURA da Equipe, em texto (Markdown), para IAs que só conseguem abrir links
// (ex.: ChatGPT no plano Go, sem servidor MCP). Só lê, nunca grava.
//   /api/ler-equipe?k=tq_…            → resumo da mesa (fluxos, chat, atualizações com conteúdo)
//   /api/ler-equipe?k=tq_…&doc=<id>   → um documento completo
// ─────────────────────────────────────────────────────────────────────────
const H = { "Content-Type": "text/markdown; charset=utf-8", "Cache-Control": "no-store", "X-Robots-Tag": "noindex, nofollow" };
const fmt = (iso) => (iso ? new Date(iso).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "short" }) : "");

export default async function handler(req) {
  const url = new URL(req.url);
  let sql, auth;
  try {
    sql = neon(databaseUrl());
    await ensureToqiTables(sql);
    auth = await authenticate(sql, withBearer(req, keyFromRequest(req)));
    if (!auth.scopes.includes("equipe:read")) throw new ToqiError(403, "insufficient_scope");
  } catch (e) {
    return new Response("Acesso negado: chave inválida ou sem permissão de leitura da Equipe.", { status: e instanceof ToqiError ? e.status : 500, headers: H });
  }
  const ctx = { sql, agent: eqAgentFromName(auth.name) };
  await audit(sql, { tokenId: auth.id, requestId: randomId(9), kind: "equipe_read", action: "link.ler", result: "ok" });
  try {
    const docId = url.searchParams.get("doc");
    if (docId) {
      const d = await EQUIPE_ACTIONS.doc_ler.fn(ctx, { id: docId });
      const m = d.documento;
      return new Response(`# ${m.titulo}\n\n_${m.secao} · por ${m.autor} · ${fmt(m.criado)}${m.atualizado_por ? ` · atualizado por ${m.atualizado_por}` : ""}_\n\n${d.conteudo ?? d.aviso ?? ""}\n`, { headers: H });
    }
    const r = await EQUIPE_ACTIONS.resumo.fn(ctx, {});
    const out = [`# Equipe de Trabalho — mesa do Gustavo`, `_Lido por ${r.voce} em ${fmt(new Date().toISOString())}. Este link só lê; para registrar algo, entregue o texto ao Gustavo._`, ""];
    out.push("## Fluxos de trabalho");
    for (const f of r.fluxos) {
      if (!f.papel && !f.responsabilidades && !f.fazendo) continue;
      out.push(`### ${f.agent}${f.papel ? ` — ${f.papel}` : ""}`);
      if (f.responsabilidades) out.push("Responsável por: " + f.responsabilidades.split("\n").filter(Boolean).join("; "));
      if (f.fazendo) out.push("Fazendo agora: " + f.fazendo);
      if (f.notas) out.push("Notas: " + f.notas);
      out.push("");
    }
    out.push("## Chat recente");
    for (const m of r.chat_recente) out.push(`- **${m.autor}** (${fmt(m.quando)}): ${m.texto}${m.ref_id ? ` [doc ${m.ref_id}]` : ""}`);
    out.push("", "## Atualizações recentes");
    for (const d of r.atualizacoes_recentes.slice(0, 6)) {
      const full = await EQUIPE_ACTIONS.doc_ler.fn(ctx, { id: d.id }).catch(() => null);
      out.push(`### ${d.titulo}`, `_id ${d.id} · por ${d.autor} · ${fmt(d.criado)}_`, "", (full && full.conteudo) || d.preview || "", "");
    }
    if (r.atualizacoes_recentes.length > 6) out.push(`_(mais ${r.atualizacoes_recentes.length - 6} — abra com &doc=<id>)_`, "");
    out.push("## Ideias");
    for (const d of r.ideias_recentes) out.push(`- ${d.titulo} (por ${d.autor}, id ${d.id}): ${d.preview || ""}`);
    return new Response(out.join("\n") + "\n", { headers: H });
  } catch (e) {
    return new Response("Erro ao ler a Equipe: " + (e instanceof ToqiError ? e.code : "internal_error"), { status: e instanceof ToqiError ? e.status : 500, headers: H });
  }
}
