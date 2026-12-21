// ESCRITÓRIO LIVE — o escritório da Equipe de Trabalho em pixel art.
// Motor (tiles, caminhos, atividades): escritorio-engine.js · desenho: escritorio-render.js.
// Aqui ficam só o <canvas>, a ligação com a presença (eqPresenca) e os rótulos/balões em HTML.
// Mecânica inspirada em pixel-agents (MIT) e habblaud (MIT); arte e código próprios.
import React, { useEffect, useRef, useMemo } from "react";
import { createSim } from "./escritorio-engine.js";
import { createRenderer, W, H, VIEW } from "./escritorio-render.js";

const ESTADO = {
  falando: { emoji: "💬", label: "falando" }, trabalhando: { emoji: "⌨️", label: "trabalhando" },
  ocioso: { emoji: "🙂", label: "disponível" }, ausente: { emoji: "💤", label: "ausente" },
};
export const eqEstadoInfo = (e) => ESTADO[e] || ESTADO.ausente;

const ACT_LABEL = { work: "na mesa", tv: "vendo TV", game: "jogando videogame", read: "lendo um livro", eat: "comendo", cafe: "tomando café", arcade: "no fliperama", chat: "de papo", agua: "bebendo água", doze: "cochilando no sofá" };
export const eqAtividade = (act) => ACT_LABEL[act] || "";

export default function EscritorioLive({ agents, onSelect, selectedId, board, onActivity }) {
  const boxRef = useRef(null), cvRef = useRef(null), tagRefs = useRef({}), bubRefs = useRef({}), actRef = useRef({});
  const agentsRef = useRef(agents);
  const simRef = useRef(null), rendRef = useRef(null), offRef = useRef(null);
  if (!simRef.current) simRef.current = createSim();
  const reduce = useMemo(() => typeof window !== "undefined" && !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches, []);
  agentsRef.current = agents;
  const key = agents.map((a) => a.id + a.estado + (a.fala?.texto || "")).join("|");

  // Mesmo critério do 3D: das 7h às 22h quem não está ativo fica na mesa (sem dormir no sofá o dia todo).
  useEffect(() => {
    const h = new Date().getHours(), expediente = h >= 7 && h < 22;
    simRef.current.setAgents(agents.map((a) => ({ id: a.id, estado: expediente && (a.estado === "ocioso" || a.estado === "ausente") ? "trabalhando" : a.estado, fala: a.fala })));
  }, [key]); // eslint-disable-line

  useEffect(() => {
    const box = boxRef.current, cv = cvRef.current; if (!box || !cv) return;
    if (!rendRef.current) rendRef.current = createRenderer();
    if (!offRef.current) { const o = document.createElement("canvas"); o.width = W; o.height = H; offRef.current = o; }
    const off = offRef.current, octx = off.getContext("2d"), ctx = cv.getContext("2d");
    const fit = () => {
      const w = box.clientWidth, dpr = Math.min(2, window.devicePixelRatio || 1);
      cv.width = Math.round(w * dpr); cv.height = Math.round((w * VIEW.h / VIEW.w) * dpr);
      box.style.setProperty("--u", (w / VIEW.w).toFixed(4));
    };
    fit();
    const ro = new ResizeObserver(fit); ro.observe(box);
    let raf = 0, last = performance.now(), hour = new Date().getHours(), hourAt = last, acc = 0;
    const SITTING = new Set(["work", "doze", "read", "eat", "tv", "game"]);
    const tick = (nowMs) => {
      const dt = Math.min(0.1, (nowMs - last) / 1000); last = nowMs; acc += dt;
      if (reduce && acc < 0.25) { raf = requestAnimationFrame(tick); return; }
      const step = reduce ? acc : dt; acc = 0;
      if (nowMs - hourAt > 30000) { hour = new Date().getHours(); hourAt = nowMs; }
      const sim = simRef.current;
      sim.step(step);
      rendRef.current.draw(octx, sim, agentsRef.current, nowMs / 1000, hour);
      ctx.imageSmoothingEnabled = false; ctx.drawImage(off, VIEW.x, VIEW.y, VIEW.w, VIEW.h, 0, 0, cv.width, cv.height);
      // posição dos rótulos; quem está colado em outro sobe um degrau para o nome não ficar por cima
      const pos = [];
      for (const a of agentsRef.current) {
        const ch = sim.chars.get(a.id); if (!ch) continue;
        const moving = ch.path.length > 0, sit = !moving && SITTING.has(ch.act);
        pos.push({ a, ch, x: ch.x, top: ch.y - 24 + (sit ? (ch.slot?.kind === "beanbag" ? 7 : 4) : 0) - 2, w: 6 + a.name.length * 3.4 });
      }
      pos.sort((p, q) => p.x - q.x);
      for (let i = 0; i < pos.length; i++) for (let j = 0; j < i; j++) if (Math.abs(pos[i].x - pos[j].x) < (pos[i].w + pos[j].w) / 2 && Math.abs(pos[i].top - pos[j].top) < 9) pos[i].top -= 10;
      for (const { a, ch, x, top } of pos) {
        const el = tagRefs.current[a.id], bub = bubRefs.current[a.id]; if (!el) continue;
        const moving = ch.path.length > 0;
        el.style.left = ((x - VIEW.x) / VIEW.w) * 100 + "%"; el.style.top = ((top - VIEW.y) / VIEW.h) * 100 + "%";
        const b = ch.bubble;
        if (bub) {
          if (b) { if (bub.dataset.t !== b.text) { bub.textContent = b.text; bub.dataset.t = b.text; } bub.dataset.fala = b.fala ? "1" : ""; bub.style.display = b.fala ? "-webkit-box" : "block"; }
          else if (bub.style.display !== "none") { bub.style.display = "none"; bub.dataset.t = ""; }
        }
        const label = moving ? "andando" : eqAtividade(ch.act);
        if (actRef.current[a.id] !== label) { actRef.current[a.id] = label; if (onActivity) onActivity(a.id, label); }
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => { cancelAnimationFrame(raf); ro.disconnect(); };
  }, [reduce]); // eslint-disable-line

  return (
    <div ref={boxRef} style={{ position: "relative", width: "100%", aspectRatio: `${VIEW.w}/${VIEW.h}`, borderRadius: 14, overflow: "hidden", border: "1px solid var(--border)", background: "#65748f", "--u": 1.4 }}>
      <canvas ref={cvRef} style={{ width: "100%", height: "100%", display: "block", imageRendering: "pixelated" }} aria-label="Escritório virtual da equipe"/>
      <div style={{ position: "absolute", left: "12.9%", top: "0.4%", width: "20.6%", height: "12%", padding: "calc(var(--u)*1px) calc(var(--u)*3px)", overflow: "hidden", color: "#111827", fontSize: "calc(var(--u)*5.6px)", lineHeight: 1.2, pointerEvents: "none" }}>
        <b style={{ display: "block" }}>📌 Atualizações</b>
        <span style={{ display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical", overflow: "hidden" }}>{board || "Nada novo ainda."}</span>
      </div>
      {agents.map((a) => {
        const info = eqEstadoInfo(a.estado);
        return (
          <div key={a.id} ref={(el) => { tagRefs.current[a.id] = el; }} style={{ position: "absolute", left: "-20%", top: 0, transform: "translate(-50%,-100%)", display: "flex", flexDirection: "column", alignItems: "center", pointerEvents: "none", zIndex: selectedId === a.id ? 4 : 2 }}>
            <div ref={(el) => { bubRefs.current[a.id] = el; }} className="eq-bub" style={{ display: "none" }}/>
            <button onClick={() => onSelect(a.id)} title={`${a.name} — ${info.label}`} style={{ pointerEvents: "auto", cursor: "pointer", display: "flex", alignItems: "center", gap: 3, padding: "0 calc(var(--u)*3px)", borderRadius: 8, whiteSpace: "nowrap", lineHeight: 1.35,
              border: `1.5px solid ${selectedId === a.id ? "#fff" : "rgba(0,0,0,0.3)"}`, background: a.color, color: "#fff", fontSize: "max(9.5px, calc(var(--u)*5.4px))", fontWeight: 800, boxShadow: selectedId === a.id ? "0 0 0 2px " + a.color : "0 1px 2px rgba(0,0,0,0.3)" }}>
              {a.name}
            </button>
          </div>
        );
      })}
    </div>
  );
}
