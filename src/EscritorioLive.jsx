// ESCRITÓRIO LIVE (v0) — o escritório da Equipe de Trabalho em pixel art.
// Gustavo, Claude, ChatGPT, Muse, TOQI e Jarbas aparecem em suas mesas. O estado de cada um vem de
// eqPresenca() (src/equipe-lib.js): falando, trabalhando (mesa), ocioso (cafezinho) ou ausente (sofá).
// Tudo é desenhado por código num <canvas> (sem imagens, sem dependências, sem licenças de terceiros);
// nomes e balões de fala são HTML por cima, para ficarem nítidos em qualquer tela.
import React, { useEffect, useRef, useMemo } from "react";

const W = 320, H = 200, SC = 3; // cena lógica 320x200, desenhada 3x

const PAL = {
  claude:  { skin: "#f2c9a0", hair: "#5a3420", shirt: "#c2410c", pants: "#374151" },
  chatgpt: { skin: "#e0ac82", hair: "#111827", shirt: "#0f766e", pants: "#1f2937" },
  muse:    { skin: "#fbd3b0", hair: "#7c3aed", shirt: "#6d28d9", pants: "#312e81" },
  toqi:    { skin: "#c68e63", hair: "#1f2937", shirt: "#0369a1", pants: "#1e3a5f" },
  jarbas:  { skin: "#1f2937", hair: "#0b1220", shirt: "#b45309", pants: "#292524", robot: true },
  gustavo: { skin: "#e8b88f", hair: "#3b2f2a", shirt: "#1e3a5f", pants: "#111827", tie: true },
};
const SEATS = {
  claude: { x: 40, y: 78 }, chatgpt: { x: 105, y: 78 }, muse: { x: 170, y: 78 }, gustavo: { x: 250, y: 78 },
  toqi: { x: 40, y: 124 }, jarbas: { x: 105, y: 124 },
};
const DESKS = [
  { id: "claude", x: 40, y: 74, w: 50 }, { id: "chatgpt", x: 105, y: 74, w: 50 }, { id: "muse", x: 170, y: 74, w: 50 },
  { id: "gustavo", x: 250, y: 74, w: 60 }, { id: "toqi", x: 40, y: 120, w: 50 }, { id: "jarbas", x: 105, y: 120, w: 50 },
];
const IDLE_SPOTS = [{ x: 282, y: 134 }, { x: 262, y: 142 }, { x: 244, y: 134 }, { x: 226, y: 142 }, { x: 206, y: 134 }, { x: 188, y: 142 }];
const SOFA_SPOTS = [{ x: 192, y: 170 }, { x: 220, y: 170 }, { x: 248, y: 170 }, { x: 276, y: 170 }];
const GAPS = [72, 137, 207, 296]; // corredores livres entre as mesas
const LANE_Y = 148;
const SPEED = 58;
const ESTADO = {
  falando: { emoji: "💬", label: "falando" }, trabalhando: { emoji: "⌨️", label: "trabalhando" },
  ocioso: { emoji: "☕", label: "no intervalo" }, ausente: { emoji: "💤", label: "ausente" },
};
export const eqEstadoInfo = (e) => ESTADO[e] || ESTADO.ausente;

const nearestGap = (x) => GAPS.reduce((b, g) => (Math.abs(g - x) < Math.abs(b - x) ? g : b), GAPS[0]);

function targetsFor(agents) {
  let idle = 0, sleep = 0;
  const out = {};
  for (const a of agents) {
    if (a.estado === "trabalhando" || a.estado === "falando") out[a.id] = { ...SEATS[a.id], mode: "seated" };
    else if (a.estado === "ocioso") out[a.id] = { ...IDLE_SPOTS[idle++ % IDLE_SPOTS.length], mode: "standing" };
    else out[a.id] = { ...SOFA_SPOTS[sleep++ % SOFA_SPOTS.length], mode: "sleeping" };
  }
  return out;
}

function buildPath(from, to) {
  const laneFrom = from.mode === "seated" ? from.y - 6 : from.y;
  const laneTo = to.mode === "seated" ? to.y - 6 : to.y;
  const g0 = nearestGap(from.x), g1 = nearestGap(to.x);
  const pts = [{ x: from.x, y: laneFrom }, { x: g0, y: laneFrom }, { x: g0, y: LANE_Y }, { x: g1, y: LANE_Y }, { x: g1, y: laneTo }, { x: to.x, y: laneTo }, { x: to.x, y: to.y }];
  const out = []; let prev = { x: from.x, y: from.y };
  for (const p of pts) { if (p.x !== prev.x || p.y !== prev.y) { out.push(p); prev = p; } }
  return out;
}

const R = (ctx, x, y, w, h, c) => { ctx.fillStyle = c; ctx.fillRect(Math.round(x), Math.round(y), w, h); };

function drawPerson(ctx, id, x, y, o) {
  const P = PAL[id] || PAL.claude;
  const r = (dx, dy, w, h, c) => R(ctx, x + dx, y + dy, w, h, c);
  const bob = o.bob || 0;
  if (o.sleeping) {
    r(-6, -6, 12, 5, P.shirt); r(5, -5, 7, 3, P.pants); r(-13, -8, 7, 7, P.robot ? "#334155" : P.skin);
    if (!P.robot) r(-13, -8, 7, 2, P.hair); else r(-11, -5, 3, 1, "#38bdf8");
    return;
  }
  if (!o.seated) {
    const s = o.walking ? (o.step ? 1 : -1) : 0;
    r(-3, -5, 3, 5 - (s > 0 ? 1 : 0), P.pants); r(1, -5, 3, 5 - (s < 0 ? 1 : 0), P.pants);
  }
  r(-4, -12 + bob, 8, 7, P.shirt);
  if (P.tie) r(0, -11 + bob, 1, 4, "#b91c1c");
  if (o.seated) { const a = o.typing ? o.step : 0; r(-6, -8 + bob + (a ? 1 : 0), 2, 3, P.skin); r(4, -8 + bob + (a ? 0 : 1), 2, 3, P.skin); }
  else { r(-6, -11 + bob, 2, 5, P.shirt); r(4, -11 + bob, 2, 5, P.shirt); if (o.cup) r(5, -7 + bob, 3, 3, "#f8fafc"); }
  r(-3, -18 + bob, 6, 6, P.robot ? "#334155" : P.skin);
  if (P.robot) { r(-2, -16 + bob, 1, 2, "#38bdf8"); r(1, -16 + bob, 1, 2, "#38bdf8"); r(-1, -19 + bob, 2, 1, "#64748b"); }
  else { r(-3, -18 + bob, 6, 2, P.hair); r(-2, -15 + bob, 1, 1, "#1f2937"); r(1, -15 + bob, 1, 1, "#1f2937"); if (o.talk) r(-1, -13 + bob, 2, 1, "#7a2e2e"); }
}

function skyOf(hour) {
  if (hour >= 19 || hour < 6) return { c: "#101a3c", night: true };
  if (hour >= 17 || hour < 8) return { c: "#f0a878", night: false };
  return { c: "#8fd0ff", night: false };
}

function drawStatic(ctx, hour, t) {
  const sky = skyOf(hour);
  // parede e piso
  R(ctx, 0, 0, W, 56, "#ece5d6"); R(ctx, 0, 52, W, 4, "#bfae8f");
  for (let ty = 56; ty < H; ty += 16) for (let tx = 0; tx < W; tx += 16) R(ctx, tx, ty, 16, 16, ((tx + ty) / 16) % 2 ? "#d9c9a6" : "#cfbd98");
  // janelas
  for (const wx of [14, 208]) {
    R(ctx, wx - 2, 6, 44, 40, "#f6f2e8"); R(ctx, wx, 8, 40, 36, sky.c);
    ctx.save(); ctx.beginPath(); ctx.rect(wx, 8, 40, 36); ctx.clip();
    if (sky.night) { for (const [sx, sy] of [[6, 6], [20, 14], [31, 5], [12, 24], [28, 28]]) R(ctx, wx + sx, 8 + sy, 1, 1, "#e2e8f0"); R(ctx, wx + 27, 14, 7, 7, "#f1f5f9"); R(ctx, wx + 29, 13, 6, 7, sky.c); }
    else { const cx = ((t * 3 + wx * 2) % 70) - 20; R(ctx, wx + cx, 18, 16, 5, "#fff"); R(ctx, wx + cx + 4, 15, 9, 4, "#fff"); }
    ctx.restore();
    R(ctx, wx + 19, 8, 2, 36, "#f6f2e8"); R(ctx, wx, 25, 40, 2, "#f6f2e8");
  }
  // quadro branco (o texto é HTML por cima)
  R(ctx, 98, 6, 84, 42, "#9ca3af"); R(ctx, 100, 8, 80, 38, "#fbfbfb");
  // estante
  R(ctx, 262, 6, 42, 44, "#7a5230"); R(ctx, 264, 8, 38, 40, "#5d3d22");
  [["#ef4444", "#3b82f6", "#22c55e", "#f59e0b", "#a855f7"], ["#0ea5e9", "#f97316", "#64748b", "#84cc16", "#ec4899"]].forEach((row, i) => {
    R(ctx, 264, 8 + i * 20 + 17, 38, 3, "#7a5230");
    row.forEach((c, j) => R(ctx, 267 + j * 7, 8 + i * 20 + 4 + (j % 2), 5, 13 - (j % 2), c));
  });
  // tapete da área de descanso
  R(ctx, 168, 128, 140, 62, "#4b4a73"); R(ctx, 171, 131, 134, 56, "#5a5985");
}

function drawProps(ctx, t, working) {
  const items = [];
  for (const d of DESKS) {
    items.push({ y: d.y + 18, draw: () => {
      const x0 = d.x - d.w / 2;
      R(ctx, x0, d.y, d.w, 6, "#d1a066"); R(ctx, x0, d.y + 6, d.w, 12, "#8a5f32"); R(ctx, x0 + 2, d.y + 18, 3, 4, "#5b3d1f"); R(ctx, x0 + d.w - 5, d.y + 18, 3, 4, "#5b3d1f");
      R(ctx, d.x - 5, d.y - 4, 10, 6, "#c9ced6"); R(ctx, d.x - 5, d.y + 1, 10, 1, "#9ca3af"); // notebook (costas)
      R(ctx, x0 + 3, d.y + 1, 3, 3, "#f8fafc"); // caneca
      if (d.id === "gustavo") { R(ctx, x0 + d.w - 14, d.y - 4, 10, 4, "#b45309"); R(ctx, x0 + d.w - 14, d.y - 5, 10, 1, "#fbbf24"); }
    } });
  }
  // máquina de café
  items.push({ y: 121, draw: () => { R(ctx, 306, 96, 14, 24, "#374151"); R(ctx, 308, 99, 10, 6, "#111827"); R(ctx, 311, 107, 4, 5, "#f8fafc"); R(ctx, 309, 100, 2, 2, "#ef4444"); } });
  // plantas
  for (const [px, py] of [[8, 66], [296, 58]]) items.push({ y: py + 14, draw: () => { R(ctx, px, py + 8, 10, 8, "#9a3412"); R(ctx, px + 1, py, 8, 9, "#16a34a"); R(ctx, px + 3, py - 4, 4, 6, "#22c55e"); } });
  // sofá: encosto e frente em camadas, para quem dorme ficar "dentro"
  items.push({ y: 156, draw: () => { R(ctx, 176, 150, 128, 12, "#475569"); R(ctx, 172, 152, 6, 26, "#334155"); R(ctx, 302, 152, 6, 26, "#334155"); R(ctx, 178, 160, 124, 16, "#64748b"); } });
  items.push({ y: 180, draw: () => { R(ctx, 172, 174, 136, 6, "#334155"); } });
  return items;
}

export default function EscritorioLive({ agents, onSelect, selectedId, board }) {
  const cvRef = useRef(null);
  const tagRefs = useRef({});
  const chars = useRef({});
  const agentsRef = useRef(agents);
  const reduce = useMemo(() => typeof window !== "undefined" && !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches, []);
  agentsRef.current = agents;
  const key = agents.map((a) => a.id + a.estado).join("|");

  // alvos novos quando o estado muda: cada um caminha até o novo lugar
  useEffect(() => {
    const tg = targetsFor(agents);
    for (const a of agents) {
      const t = tg[a.id]; let c = chars.current[a.id];
      if (!c) { chars.current[a.id] = { x: t.x, y: t.y, mode: t.mode, path: [], target: t }; continue; }
      if (c.target.x === t.x && c.target.y === t.y && c.target.mode === t.mode) continue;
      c.target = t;
      if (reduce) { c.x = t.x; c.y = t.y; c.mode = t.mode; c.path = []; }
      else { c.path = buildPath({ x: c.x, y: c.y, mode: c.mode }, t); c.mode = "walking"; }
    }
  }, [key, reduce]); // eslint-disable-line

  useEffect(() => {
    const cv = cvRef.current; if (!cv) return;
    const ctx = cv.getContext("2d"); ctx.imageSmoothingEnabled = false;
    let raf = 0, last = performance.now(), hour = new Date().getHours(), hourAt = last;
    const tick = (nowMs) => {
      const dt = Math.min(0.1, (nowMs - last) / 1000); last = nowMs; const t = nowMs / 1000;
      if (nowMs - hourAt > 30000) { hour = new Date().getHours(); hourAt = nowMs; }
      const ag = agentsRef.current;
      // movimento
      for (const a of ag) {
        const c = chars.current[a.id]; if (!c || !c.path.length) { if (c && c.mode === "walking") c.mode = c.target.mode; continue; }
        let left = SPEED * dt;
        while (left > 0 && c.path.length) {
          const p = c.path[0], dx = p.x - c.x, dy = p.y - c.y, d = Math.hypot(dx, dy);
          if (d <= left) { c.x = p.x; c.y = p.y; c.path.shift(); left -= d; } else { c.x += (dx / d) * left; c.y += (dy / d) * left; left = 0; }
        }
        if (!c.path.length) c.mode = c.target.mode;
      }
      // desenho
      ctx.setTransform(SC, 0, 0, SC, 0, 0); ctx.clearRect(0, 0, W, H);
      drawStatic(ctx, hour, t);
      const items = drawProps(ctx, t, ag);
      const step = Math.floor(t * 6) % 2 === 0, slow = Math.floor(t * 1.4) % 2 === 0;
      for (const a of ag) {
        const c = chars.current[a.id]; if (!c) continue;
        const seated = c.mode === "seated", sleeping = c.mode === "sleeping", walking = c.mode === "walking";
        items.push({ y: sleeping ? c.y : c.y, draw: () => {
          drawPerson(ctx, a.id, c.x, c.y, {
            seated, sleeping, walking, step, typing: a.estado === "trabalhando" || a.estado === "falando",
            bob: reduce ? 0 : walking ? (step ? 0 : -1) : (!seated && !sleeping && slow ? -1 : 0), talk: a.estado === "falando" && step,
            cup: !seated && !sleeping && !walking,
          });
          if (sleeping && !reduce) { ctx.fillStyle = "rgba(255,255,255,0.9)"; ctx.font = "bold 7px monospace"; ctx.fillText("z", c.x + 4, c.y - 12 - ((t * 5) % 8)); ctx.fillText("Z", c.x + 9, c.y - 18 - ((t * 5 + 3) % 8)); }
        } });
      }
      items.sort((p, q) => p.y - q.y).forEach((it) => it.draw());
      // noite: escurece o ambiente e acende as telas de quem trabalha
      if (skyOf(hour).night) { ctx.fillStyle = "rgba(8,14,44,0.34)"; ctx.fillRect(0, 0, W, H); }
      const pulse = 0.55 + 0.25 * Math.sin(t * 3);
      for (const a of ag) {
        if (a.estado !== "trabalhando" && a.estado !== "falando") continue;
        const d = DESKS.find((x) => x.id === a.id); if (!d) continue;
        const g = ctx.createRadialGradient(d.x, d.y - 1, 1, d.x, d.y - 1, 18);
        g.addColorStop(0, hexA(a.color, 0.5 * pulse)); g.addColorStop(1, hexA(a.color, 0));
        ctx.fillStyle = g; ctx.fillRect(d.x - 20, d.y - 20, 40, 40);
        R(ctx, d.x - 1, d.y - 2, 2, 2, a.color); // logo aceso
      }
      // nomes e balões acompanham quem anda
      for (const a of ag) {
        const c = chars.current[a.id], el = tagRefs.current[a.id]; if (!c || !el) continue;
        el.style.left = (c.x / W) * 100 + "%"; el.style.top = ((c.y - (c.mode === "sleeping" ? 14 : 24)) / H) * 100 + "%";
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [reduce]);

  return (
    <div style={{ position: "relative", width: "100%", aspectRatio: `${W}/${H}`, borderRadius: 16, overflow: "hidden", border: "1px solid var(--border)", background: "#ece5d6" }}>
      <canvas ref={cvRef} width={W * SC} height={H * SC} style={{ width: "100%", height: "100%", display: "block" }} aria-label="Escritório virtual da equipe"/>
      <div style={{ position: "absolute", left: "31%", top: "4%", width: "26%", height: "19%", padding: "2px 5px", overflow: "hidden", color: "#111827", fontSize: "clamp(8px,1.5vw,11px)", lineHeight: 1.25, pointerEvents: "none" }}>
        <b style={{ display: "block", fontSize: "1.05em" }}>📌 Atualizações</b>
        <span style={{ display: "-webkit-box", WebkitLineClamp: 3, WebkitBoxOrient: "vertical", overflow: "hidden" }}>{board || "Nada novo ainda."}</span>
      </div>
      {agents.map((a) => {
        const info = eqEstadoInfo(a.estado);
        return (
          <div key={a.id} ref={(el) => { tagRefs.current[a.id] = el; }} style={{ position: "absolute", transform: "translate(-50%,-100%)", display: "flex", flexDirection: "column", alignItems: "center", pointerEvents: "none", zIndex: selectedId === a.id ? 3 : 2 }}>
            {a.fala && (
              <div style={{ maxWidth: 132, marginBottom: 3, padding: "3px 7px", borderRadius: 9, background: "#fff", color: "#111827", fontSize: 10.5, lineHeight: 1.3, boxShadow: "0 1px 4px rgba(0,0,0,0.25)", display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical", overflow: "hidden", wordBreak: "break-word" }}>{a.fala.texto}</div>
            )}
            <button onClick={() => onSelect(a.id)} title={`${a.name} — ${info.label}`} style={{ pointerEvents: "auto", cursor: "pointer", display: "flex", alignItems: "center", gap: 4, padding: "1px 7px 1px 5px", borderRadius: 10, whiteSpace: "nowrap",
              border: `1.5px solid ${selectedId === a.id ? "#fff" : "rgba(0,0,0,0.25)"}`, background: a.color, color: "#fff", fontSize: 10.5, fontWeight: 800, boxShadow: selectedId === a.id ? "0 0 0 2px " + a.color : "none" }}>
              <span style={{ fontSize: 10 }}>{info.emoji}</span>{a.name}
            </button>
          </div>
        );
      })}
    </div>
  );
}

function hexA(hex, a) {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}
