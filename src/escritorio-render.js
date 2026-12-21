// ESCRITÓRIO LIVE — desenho em pixel art (tudo por código, sem imagens de terceiros).
// Vista de cima em 3/4, tiles de 16px, móveis de frente como em pixel-agents e habblaud.
import { TILE, COLS, ROWS, DOWN, UP, LEFT, RIGHT, DIV_COL, DOOR_ROWS, FURNITURE, WALL_ROWS } from "./escritorio-engine.js";

export const W = COLS * TILE; // 576
export const H = ROWS * TILE; // 288
// câmera um pouco mais perto: corta a borda (só as paredes laterais e a faixa de cima da parede; nada de móvel ou personagem)
export const VIEW = { x: 16, y: 6, w: 544, h: 282 };

export const LOOK = {
  claude:  { skin: "#f2c9a0", hair: "#5a3420", shirt: "#d9622b", pants: "#374151", style: "short" },
  chatgpt: { skin: "#d9a27a", hair: "#161a22", shirt: "#10a37f", pants: "#1f2937", style: "short", glasses: true },
  muse:    { skin: "#fbd3b0", hair: "#7c3aed", shirt: "#8b5cf6", pants: "#312e81", style: "long" },
  toqi:    { skin: "#c68e63", hair: "#1f2937", shirt: "#0284c7", pants: "#1e3a5f", style: "cap", cap: "#0ea5e9" },
  jarbas:  { skin: "#9aa6b2", hair: "#9aa6b2", shirt: "#d97706", pants: "#292524", style: "robot" },
  gustavo: { skin: "#e8b88f", hair: "#3b2f2a", shirt: "#1e3a5f", pants: "#111827", style: "short", tie: "#b91c1c" },
};

const hex = (h, a) => { const n = parseInt(h.slice(1), 16); return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`; };
const shade = (h, f) => { const n = parseInt(h.slice(1), 16); const c = (v) => Math.max(0, Math.min(255, Math.round(v * f))); return `rgb(${c((n >> 16) & 255)},${c((n >> 8) & 255)},${c(n & 255)})`; };
const R = (ctx, x, y, w, h, c) => { ctx.fillStyle = c; ctx.fillRect(x, y, w, h); };
const period = (h) => (h >= 7 && h < 17 ? "day" : h >= 17 && h < 19 ? "dusk" : h >= 5 && h < 7 ? "dawn" : "night");

export function createRenderer() {
  const cache = new Map();
  const mk = (name, w, h, fn) => {
    let c = cache.get(name);
    if (!c) { c = document.createElement("canvas"); c.width = w; c.height = h; const x = c.getContext("2d"); x.imageSmoothingEnabled = false; fn(x); cache.set(name, c); }
    return c;
  };

  // ── cenário fixo (piso, paredes, tapetes, decoração de parede) ───────────
  function background(per) {
    return mk("bg-" + per, W, H, (g) => {
      // pisos
      for (let r = WALL_ROWS; r < ROWS; r++) for (let c = 1; c < COLS - 1; c++) {
        const x = c * TILE, y = r * TILE;
        if (c < DIV_COL) { // escritório: carpete
          R(g, x, y, TILE, TILE, (c + r) % 2 ? "#697896" : "#65748f");
          R(g, x, y, TILE, 1, "rgba(255,255,255,0.05)"); R(g, x + 3, y + 5, 1, 1, "rgba(0,0,0,0.12)"); R(g, x + 10, y + 11, 1, 1, "rgba(0,0,0,0.12)");
        } else if (c > DIV_COL) {
          if (c <= 23 && r <= 6) { R(g, x, y, TILE, TILE, (c + r) % 2 ? "#e8e9ec" : "#cfd3d9"); } // cozinha
          else { // madeira
            const row = r % 2, off = row ? 8 : 0;
            R(g, x, y, TILE, TILE, row ? "#b6855a" : "#bd8e62");
            R(g, x, y + 15, TILE, 1, "#9a6e46"); R(g, x + ((off + (c * 5)) % 16), y, 1, 15, "#a67a50");
          }
        } else R(g, x, y, TILE, TILE, "#7f6d58");
      }
      // tapete da sala de estar
      const rx = 23 * TILE, ry = 4 * TILE, rw = 9 * TILE, rh = 6 * TILE;
      R(g, rx, ry, rw, rh, "#6f2c3a"); R(g, rx + 3, ry + 3, rw - 6, rh - 6, "#e5c07b"); R(g, rx + 5, ry + 5, rw - 10, rh - 10, "#58232f");
      for (let i = 0; i < 8; i++) for (let j = 0; j < 5; j++) { const dx = rx + 14 + i * 16, dy = ry + 14 + j * 16; R(g, dx + 3, dy, 2, 8, "rgba(229,192,123,0.28)"); R(g, dx, dy + 3, 8, 2, "rgba(229,192,123,0.28)"); }
      // paredes do fundo
      const wallFace = (x0, w, face, mid, base, cap) => {
        R(g, x0, 0, w, 48, face); R(g, x0, 0, w, 3, cap); R(g, x0, 30, w, 16, mid); R(g, x0, 30, w, 1, "rgba(255,255,255,0.35)"); R(g, x0, 46, w, 2, base);
        for (let x = x0; x < x0 + w; x += 16) R(g, x + 15, 31, 1, 15, "rgba(0,0,0,0.08)");
      };
      wallFace(0, DIV_COL * TILE, "#cfd6e4", "#a5b4d0", "#6f7e9b", "#b6c1d6");
      wallFace((DIV_COL + 1) * TILE, (COLS - 1 - DIV_COL) * TILE, "#ead7bd", "#c4986f", "#8c6a49", "#d5bf9f");
      R(g, 0, 48, W, 3, "rgba(0,0,0,0.16)");
      // paredes laterais e divisória
      const vwall = (c, r0, r1) => { for (let r = r0; r <= r1; r++) { R(g, c * TILE, r * TILE, TILE, TILE, "#8b7a66"); R(g, c * TILE, r * TILE, 3, TILE, "#a39080"); R(g, c * TILE + 13, r * TILE, 3, TILE, "#6b5c4b"); } R(g, c * TILE, r0 * TILE, TILE, 3, "#b3a290"); R(g, c * TILE, r1 * TILE + 13, TILE, 3, "#5d4f40"); };
      vwall(0, 0, ROWS - 1); vwall(COLS - 1, 0, ROWS - 1); vwall(DIV_COL, 0, DOOR_ROWS[0] - 1); vwall(DIV_COL, DOOR_ROWS[DOOR_ROWS.length - 1] + 1, ROWS - 1);
      R(g, DIV_COL * TILE, DOOR_ROWS[0] * TILE, TILE, TILE * DOOR_ROWS.length, "#7f6d58"); // soleira
      // janelas do escritório
      const win = (x, y, w, h) => {
        R(g, x - 2, y - 2, w + 4, h + 4, "#f1f2f5"); R(g, x, y, w, h, "#000");
        const sky = { day: ["#7fc4f2", "#d4ecfb"], dawn: ["#f6b48a", "#fbe4c9"], dusk: ["#f08a5d", "#f7c9a0"], night: ["#0f1a35", "#26365f"] }[per];
        const grd = g.createLinearGradient(0, y, 0, y + h); grd.addColorStop(0, sky[0]); grd.addColorStop(1, sky[1]); g.fillStyle = grd; g.fillRect(x, y, w, h);
        if (per === "night") { for (let i = 0; i < 9; i++) R(g, x + 3 + ((i * 17) % (w - 6)), y + 2 + ((i * 7) % 12), 1, 1, "#fff"); R(g, x + w - 12, y + 5, 6, 4, "#f8f4d0"); R(g, x + w - 11, y + 4, 4, 6, "#f8f4d0"); R(g, x + w - 9, y + 5, 2, 2, "#e4dfb4"); }
        else { R(g, x + 6, y + 6, 14, 4, "rgba(255,255,255,0.9)"); R(g, x + 10, y + 4, 10, 3, "rgba(255,255,255,0.9)"); R(g, x + w - 22, y + 10, 12, 3, "rgba(255,255,255,0.8)"); }
        const bld = per === "night" ? "#0b1222" : "#5b6b8c";
        for (let i = 0, bx = x; bx < x + w; i++) { const bw = 6 + (i * 3) % 5, bh = 8 + (i * 5) % 9; R(g, bx, y + h - bh, bw, bh, bld); if (per === "night" || per === "dusk") for (let k = 0; k < 3; k++) R(g, bx + 1 + (k % 2) * 3, y + h - bh + 2 + k * 3, 1, 1, "#ffd479"); bx += bw + 1; }
        R(g, x + w / 2 - 1, y, 2, h, "#f1f2f5"); R(g, x - 3, y + h + 1, w + 6, 3, "#dfe2e8");
      };
      win(24, 8, 44, 28); win(244, 8, 44, 28);
      // quadro branco
      R(g, 84, 6, 116, 34, "#8d97a8"); R(g, 86, 8, 112, 30, "#f7f8fa"); R(g, 86, 36, 112, 2, "#c9ced8"); R(g, 100, 38, 14, 2, "#555");
      // relógio (ponteiros são dinâmicos)
      g.fillStyle = "#f7f8fa"; g.beginPath(); g.arc(220, 22, 8, 0, 7); g.fill(); g.strokeStyle = "#5a6478"; g.lineWidth = 1.5; g.stroke();
      // cozinha: armário de parede
      R(g, 336, 8, 48, 24, "#dcd0ba"); R(g, 336, 8, 48, 2, "#f0e6d2"); R(g, 336, 30, 48, 2, "#a89a80"); for (const x of [351, 367]) R(g, x, 10, 1, 20, "#a89a80"); for (const x of [347, 355, 363, 371]) R(g, x, 18, 2, 5, "#7a6a50");
      // quadro na parede da sala
      R(g, 481, 10, 14, 18, "#6b4423"); R(g, 483, 12, 10, 14, "#f6e7c1"); R(g, 484, 20, 8, 5, "#4f9d8f"); R(g, 486, 14, 4, 4, "#e07a5f");
    });
  }

  // ── móveis ───────────────────────────────────────────────────────────────
  const S = {
    desk: () => mk("desk", 48, 30, (g) => {
      R(g, 0, 19, 48, 11, "#9a6a3f"); R(g, 0, 28, 48, 2, "#6f4a2a"); R(g, 0, 11, 48, 8, "#d9a86c"); R(g, 0, 11, 48, 1, "#ecc591"); R(g, 0, 18, 48, 1, "#b88450");
      for (const x of [16, 32]) R(g, x, 21, 1, 7, "#7b5230"); for (const x of [8, 24, 40]) R(g, x, 24, 4, 1, "#d9a86c");
      R(g, 3, 0, 15, 12, "#1f2430"); R(g, 9, 11, 3, 1, "#2b303b"); R(g, 6, 12, 9, 1, "#2b303b");
      R(g, 22, 13, 14, 4, "#2f343f"); R(g, 23, 14, 12, 1, "#5a6479"); R(g, 23, 16, 12, 1, "#5a6479"); R(g, 39, 14, 3, 3, "#2f343f");
      R(g, 43, 8, 4, 4, "#fafafa"); R(g, 47, 9, 1, 2, "#fafafa"); R(g, 44, 8, 2, 1, "#5b3a1e");
    }),
    plant: () => mk("plant", 16, 26, (g) => {
      R(g, 4, 17, 8, 9, "#b5651d"); R(g, 3, 17, 10, 2, "#cf7e2f"); R(g, 5, 24, 6, 2, "#8a4a14");
      for (const [x, y, w, h, c] of [[2, 8, 12, 4, "#3f9142"], [4, 4, 8, 5, "#4aa04d"], [1, 11, 5, 4, "#3f9142"], [10, 11, 5, 4, "#3f9142"], [6, 1, 4, 4, "#5cb85c"], [5, 9, 6, 4, "#2f7a35"], [3, 6, 3, 2, "#5cb85c"]]) R(g, x, y, w, h, c);
    }),
    cooler: () => mk("cooler", 16, 28, (g) => {
      R(g, 3, 12, 10, 16, "#e5e9f0"); R(g, 3, 12, 10, 2, "#fff"); R(g, 5, 4, 6, 9, "#7cc4f0"); R(g, 4, 1, 8, 5, "#8dd0f7"); R(g, 6, 2, 1, 6, "rgba(255,255,255,0.7)");
      R(g, 6, 17, 4, 2, "#3b82f6"); R(g, 6, 20, 4, 1, "#c7ccd6"); R(g, 4, 26, 8, 2, "#b7bdc9");
    }),
    cabinet: () => mk("cabinet", 14, 32, (g) => {
      R(g, 0, 2, 14, 30, "#9aa3b2"); R(g, 0, 0, 14, 3, "#b6bfcd"); for (const y of [5, 14, 23]) { R(g, 1, y, 12, 8, "#8a93a3"); R(g, 5, y + 3, 4, 1, "#e3e7ee"); }
    }),
    fridge: () => mk("fridge", 16, 34, (g) => {
      R(g, 0, 0, 16, 34, "#dfe5ec"); R(g, 0, 0, 16, 2, "#f4f7fa"); R(g, 0, 13, 16, 1, "#9aa6b5"); R(g, 12, 4, 2, 7, "#8a96a6"); R(g, 12, 16, 2, 10, "#8a96a6"); R(g, 0, 31, 16, 3, "#b6c0cc");
      R(g, 3, 6, 3, 3, "#e07a5f"); R(g, 4, 19, 4, 4, "#fde68a");
    }),
    counter: () => mk("counter", 48, 30, (g) => {
      R(g, 0, 14, 48, 16, "#7b5a3c"); R(g, 0, 14, 48, 5, "#e0dbd0"); R(g, 0, 14, 48, 1, "#fff"); R(g, 0, 28, 48, 2, "#5a3f26"); for (const x of [15, 31]) R(g, x, 21, 1, 7, "#5a3f26");
      R(g, 4, 1, 14, 14, "#2b2f3a"); R(g, 4, 1, 14, 2, "#454b5a"); R(g, 6, 4, 10, 4, "#10131a"); R(g, 7, 5, 2, 1, "#ef4444"); R(g, 8, 10, 6, 5, "#14171e"); R(g, 9, 12, 4, 3, "#fafafa");
      R(g, 28, 6, 15, 9, "#d4d9df"); R(g, 29, 8, 9, 6, "#262b34"); R(g, 40, 8, 2, 5, "#9aa6b5");
    }),
    bookshelf: () => mk("bookshelf", 64, 56, (g) => {
      R(g, 0, 0, 64, 56, "#5e3b1d"); R(g, 2, 2, 60, 52, "#3a2412");
      const cols = ["#e63946", "#457b9d", "#f4a261", "#2a9d8f", "#e9c46a", "#8d5fd3", "#4f9d8f", "#c1121f", "#264653", "#f77f00"];
      for (let s = 0; s < 3; s++) { const y = 3 + s * 17; let x = 4; let i = s * 3; while (x < 58) { const w = 3 + ((i * 7) % 3), h = 10 + ((i * 5) % 5); R(g, x, y + 14 - h, w, h, cols[i % cols.length]); R(g, x, y + 14 - h, 1, h, "rgba(255,255,255,0.25)"); x += w + ((i % 4 === 0) ? 2 : 0); i++; } R(g, 2, y + 14, 60, 3, "#6b4423"); }
    }),
    lamp: () => mk("lamp", 16, 32, (g) => { R(g, 7, 10, 2, 21, "#8a8a8a"); R(g, 4, 29, 8, 3, "#5b5b5b"); R(g, 3, 1, 10, 10, "#f4d58d"); R(g, 3, 1, 10, 2, "#fbe7b3"); R(g, 5, 4, 2, 5, "rgba(255,255,255,0.4)"); }),
    tvwall: () => mk("tvwall", 80, 34, (g) => { R(g, 0, 0, 80, 34, "#12151c"); R(g, 0, 0, 80, 1, "#2a2f3c"); R(g, 36, 31, 8, 1, "#3b4252"); }),
    rack: () => mk("rack", 80, 13, (g) => {
      R(g, 0, 0, 80, 13, "#7a5636"); R(g, 0, 0, 80, 2, "#9a7048"); R(g, 0, 11, 80, 2, "#4a3320"); R(g, 8, 3, 16, 6, "#1f232b"); R(g, 10, 5, 2, 1, "#22c55e"); R(g, 30, 3, 10, 6, "#2a2f3a"); R(g, 56, 3, 14, 7, "#d9d4c9");
    }),
    sofaBase: () => mk("sofaBase", 80, 24, (g) => {
      R(g, 0, 2, 10, 22, "#8f3f2a"); R(g, 70, 2, 10, 22, "#8f3f2a"); R(g, 0, 2, 10, 3, "#b4573b"); R(g, 70, 2, 10, 3, "#b4573b");
      for (let i = 0; i < 3; i++) { R(g, 10 + i * 20, 8, 20, 16, "#c0643b"); R(g, 10 + i * 20, 8, 20, 2, "#d9835a"); R(g, 29 + i * 20, 8, 1, 16, "#8f3f2a"); }
    }),
    sofaBack: () => mk("sofaBack", 80, 19, (g) => {
      R(g, 0, 0, 80, 19, "#b4553a"); R(g, 0, 0, 80, 3, "#d9835a"); R(g, 0, 15, 80, 4, "#7d3322"); for (const x of [10, 30, 50, 70]) R(g, x, 3, 1, 12, "#8f3f2a");
      R(g, 0, 0, 10, 19, "#9c4630"); R(g, 70, 0, 10, 19, "#9c4630"); R(g, 0, 0, 10, 3, "#c0643b"); R(g, 70, 0, 10, 3, "#c0643b"); R(g, 0, 15, 10, 4, "#7d3322"); R(g, 70, 15, 10, 4, "#7d3322");
    }),
    coffeetable: () => mk("coffeetable", 48, 18, (g) => {
      R(g, 0, 0, 48, 10, "#7a5a3a"); R(g, 0, 0, 48, 2, "#a07a52"); R(g, 0, 10, 48, 8, "#5a3f26"); R(g, 4, 3, 7, 4, "#252a33"); R(g, 5, 4, 2, 1, "#ef4444");
      R(g, 22, 2, 5, 5, "#fafafa"); R(g, 23, 3, 3, 2, "#6b4423"); R(g, 33, 3, 9, 5, "#e9c46a"); R(g, 35, 2, 2, 2, "#f4a261"); R(g, 39, 2, 2, 2, "#e76f51");
    }),
    armchair: () => mk("armchair", 48, 32, (g) => {
      R(g, 4, 0, 40, 20, "#3f6d8f"); R(g, 4, 0, 40, 3, "#5d8db0"); R(g, 0, 10, 9, 22, "#335a78"); R(g, 39, 10, 9, 22, "#335a78"); R(g, 0, 10, 9, 3, "#4b7c9f"); R(g, 39, 10, 9, 3, "#4b7c9f");
      R(g, 9, 19, 30, 11, "#5a86ab"); R(g, 9, 19, 30, 2, "#77a3c8"); R(g, 0, 28, 48, 4, "#274760");
    }),
    dining: () => mk("dining", 64, 36, (g) => {
      R(g, 0, 2, 64, 24, "#c9a26b"); R(g, 0, 2, 64, 2, "#e1bf8e"); R(g, 0, 26, 64, 8, "#8f6a3c"); R(g, 2, 33, 3, 3, "#6f4f2a"); R(g, 59, 33, 3, 3, "#6f4f2a");
      for (const x of [6, 22, 38, 54]) for (const y of [5, 16]) { R(g, x - 4, y, 9, 5, "#f3f4f6"); R(g, x - 3, y + 1, 7, 3, "#e5e7eb"); }
      R(g, 22, 9, 22, 9, "#d4a373"); R(g, 24, 11, 8, 6, "#e63946"); R(g, 34, 11, 7, 6, "#fde68a"); R(g, 2, 9, 4, 8, "#34d399"); R(g, 57, 9, 4, 8, "#fbbf24");
    }),
  };
  const beanbag = (color) => mk("bean" + color, 16, 14, (g) => {
    R(g, 1, 6, 14, 8, color); R(g, 3, 3, 10, 5, color); R(g, 5, 1, 6, 3, color); R(g, 3, 4, 3, 2, "rgba(255,255,255,0.28)"); R(g, 1, 12, 14, 2, "rgba(0,0,0,0.25)"); R(g, 0, 8, 1, 4, color); R(g, 15, 8, 1, 4, color);
  });
  const arcadeBody = (color) => mk("arc" + color, 16, 34, (g) => {
    R(g, 1, 0, 14, 34, shade(color, 0.7)); R(g, 1, 0, 14, 2, color); R(g, 2, 2, 12, 5, "#fde047"); R(g, 3, 3, 10, 1, "#f59e0b"); R(g, 3, 5, 10, 1, "#ef4444");
    R(g, 3, 8, 10, 10, "#05060a"); R(g, 2, 19, 12, 6, "#1f2937"); R(g, 4, 20, 2, 3, "#ef4444"); R(g, 7, 21, 2, 2, "#22c55e"); R(g, 10, 21, 2, 2, "#3b82f6"); R(g, 1, 30, 14, 4, shade(color, 0.45));
  });

  // ── pessoa ───────────────────────────────────────────────────────────────
  function person(ctx, ch, look, t) {
    const moving = ch.path.length > 0, D = ch.dir, f = ch.frame;
    const act = moving ? "walk" : ch.act;
    const sitting = ["work", "doze", "read", "eat", "tv", "game"].includes(act);
    const sitOff = sitting ? (ch.slot?.kind === "beanbag" ? 7 : 4) : 0;
    const ox = Math.round(ch.x), oy = Math.round(ch.y) - 24 + sitOff;
    const bounce = ch.bubble && ch.bubble.text === "😂" && f === 1 ? -1 : 0;
    const walkBob = moving && (f === 1 || f === 3) ? -1 : 0;
    R(ctx, ox - 6, Math.round(ch.y) - 2, 12, 2, "rgba(0,0,0,0.18)");
    ctx.save(); ctx.translate(ox, oy + bounce + walkBob); if (D === LEFT) ctx.scale(-1, 1);
    const r = (x, y, w, h, c) => R(ctx, x - 8, y, w, h, c);
    const side = D === LEFT || D === RIGHT, back = D === UP;
    const robot = look.style === "robot";
    const sh = shade(look.shirt, 0.78), skinD = shade(look.skin, 0.85);
    const talking = ch.bubble?.fala && f === 1;
    // pernas
    if (!sitting || D === DOWN) {
      if (act === "walk" && !side) { const la = f === 0 ? 1 : 0, ra = f === 2 ? 1 : 0; r(5, 17, 3, 5 - la, look.pants); r(8, 17, 3, 5 - ra, look.pants); r(4, 22 - la, 4, 2, "#1f2937"); r(8, 22 - ra, 4, 2, "#1f2937"); }
      else if (side) { const s = act === "walk" ? [3, 0, -3, 0][f] : 0; r(6 - s, 17, 3, 5, shade(look.pants, 0.85)); r(7 + s, 17, 3, 5, look.pants); r(6 - s, 22, 4, 2, "#1f2937"); r(7 + s, 22, 4, 2, "#1f2937"); }
      else if (sitting) { r(5, 17, 6, 3, look.pants); r(4, 20, 3, 2, "#1f2937"); r(9, 20, 3, 2, "#1f2937"); }
      else { r(5, 17, 3, 5, look.pants); r(8, 17, 3, 5, look.pants); r(4, 22, 4, 2, "#1f2937"); r(8, 22, 4, 2, "#1f2937"); }
    } else { r(5, 17, 6, 4, look.pants); }
    // tronco
    if (side) { r(5, 10, 6, 7, look.shirt); r(5, 10, 6, 1, shade(look.shirt, 1.12)); }
    else { r(4, 10, 8, 7, look.shirt); r(4, 10, 8, 1, shade(look.shirt, 1.12)); r(4, 16, 8, 1, sh); if (look.tie && !back) { r(7, 10, 2, 6, look.tie); r(6, 10, 4, 1, "#f3f4f6"); } }
    // braços por pose
    const arm = (x, y, w, h) => r(x, y, w, h, look.shirt), hand = (x, y) => r(x, y, 2, 2, look.skin);
    if (act === "work" && D === DOWN) { arm(3, 11, 2, 5); arm(11, 11, 2, 5); hand(5 - 0, 15 + f); hand(9, 16 - f); }
    else if (act === "read") { arm(3, 11, 2, 4); arm(11, 11, 2, 4); r(4, 12, 8, 6, "#7c3f58"); r(5, 13, 6, 4, "#f3ead3"); r(f ? 7 : 8, 13, 1, 4, "#c9bd9b"); hand(3, 15); hand(11, 15); }
    else if (act === "eat" && !back) { arm(3, 11, 2, 6); hand(3, 16); if (f) { arm(11, 8, 2, 5); hand(10, 7); r(9, 7, 1, 2, "#d1d5db"); } else { arm(11, 11, 2, 5); hand(11, 15); r(12, 17, 1, 2, "#d1d5db"); } }
    else if (act === "eat" && back) { arm(3, 11 + f, 2, 5); arm(11, 12 - f, 2, 4); }
    else if (act === "game") { arm(3, 11 + f, 2, 5); arm(11, 12 - f, 2, 4); }
    else if (act === "arcade") { arm(3, 8 + f, 2, 7); arm(11, 9 - f, 2, 7); hand(3, 7 + f); hand(11, 8 - f); }
    else if (act === "cafe") { arm(3, 11, 2, 6); arm(11, 8, 2, 7); hand(11, 7); if (f) r(10, 8, 3, 2, "#fafafa"); }
    else if (act === "agua") { arm(5, 10, 4, 3); r(9, 8, 3, 3, "#fafafa"); r(9, 8, 3, 1, "#7cc4f0"); }
    else if (act === "chat") { if (f) { arm(7, 7, 3, 5); hand(8, 6); } else arm(6, 11, 3, 5); }
    else if (side) { const sw = act === "walk" ? [2, 0, -2, 0][f] : 0; arm(6 + sw, 11, 3, 5); }
    else if (act === "doze") { arm(3, 12, 2, 4); arm(11, 12, 2, 4); }
    else { const sw = act === "walk" ? (f === 0 ? 1 : f === 2 ? -1 : 0) : 0; arm(2, 11 + sw, 2, 5); arm(12, 11 - sw, 2, 5); if (!sitting) { hand(2, 16 + sw); hand(12, 16 - sw); } }
    if (ch.hold === "cup") { const hx = side ? 10 : 12; r(hx, 14, 3, 4, "#fafafa"); r(hx, 14, 3, 1, "#6b4423"); }
    // cabeça
    const hy = act === "doze" ? 2 : 0, hx = act === "doze" ? (back ? 0 : 1) : (act === "game" && !back ? 0 : act === "game" ? (f ? 1 : -1) : 0);
    if (robot) {
      r(4 + hx, 2 + hy, 8, 8, "#aab4c0"); r(4 + hx, 2 + hy, 8, 1, "#d3dae2"); r(4 + hx, 9 + hy, 8, 1, "#7d8896"); r(7 + hx, 0 + hy, 2, 2, "#7d8896"); r(7 + hx, 0 + hy, 2, 1, f ? "#22d3ee" : "#ef4444");
      if (!back) { r((side ? 6 : 5) + hx, 4 + hy, side ? 5 : 6, 3, "#0b1220"); if (act === "doze") r(6 + hx, 5 + hy, 4, 1, "#22d3ee"); else { r(6 + hx, 5 + hy, 1, 1, "#22d3ee"); r((side ? 9 : 9) + hx, 5 + hy, 1, 1, "#22d3ee"); } }
      else { r(6 + hx, 5 + hy, 4, 1, "#7d8896"); r(6 + hx, 7 + hy, 4, 1, "#7d8896"); }
    } else {
      r(7, 9 + hy, 2, 1, look.skin); // pescoço
      if (side) {
        r(5 + hx, 3 + hy, 7, 7, look.skin); r(4 + hx, 1 + hy, 7, 3, look.hair); r(4 + hx, 2 + hy, 3, 8, look.hair);
        if (look.style === "long") r(3 + hx, 3 + hy, 3, 11, look.hair);
        r(10 + hx, act === "read" ? 7 : 6 + hy, 1, 2, "#1b1b1b"); r(12 + hx, 8 + hy, 1, 1, skinD);
        if (look.glasses) r(9 + hx, 6 + hy, 3, 1, "#111827");
        if (look.style === "cap") { r(4 + hx, 1 + hy, 8, 3, look.cap); r(11 + hx, 3 + hy, 3, 1, look.cap); }
        if (act === "chat" && f) r(11 + hx, 9 + hy, 2, 1, "#8b2635");
      } else if (back) {
        r(4 + hx, 2 + hy, 8, 8, look.hair); r(5 + hx, 1 + hy, 6, 2, look.hair); r(4 + hx, 3 + hy, 8, 1, shade(look.hair, 1.2));
        if (look.style === "long") r(3 + hx, 3 + hy, 10, 11, look.hair);
        if (look.style === "cap") { r(3 + hx, 1 + hy, 10, 5, look.cap); r(4 + hx, 6 + hy, 8, 1, shade(look.cap, 0.75)); }
      } else {
        r(4 + hx, 3 + hy, 8, 7, look.skin); r(4 + hx, 1 + hy, 8, 3, look.hair); r(3 + hx, 2 + hy, 1, 5, look.hair); r(12 + hx, 2 + hy, 1, 5, look.hair);
        if (look.style === "long") { r(3 + hx, 2 + hy, 2, 12, look.hair); r(11 + hx, 2 + hy, 2, 12, look.hair); r(4 + hx, 3 + hy, 3, 2, look.hair); }
        if (look.style === "cap") { r(3 + hx, 1 + hy, 10, 3, look.cap); r(3 + hx, 4 + hy, 10, 1, shade(look.cap, 0.75)); r(5 + hx, 0 + hy, 6, 1, look.cap); }
        const ey = act === "read" ? 7 : 6;
        if (act === "doze") { r(6 + hx, 7 + hy, 2, 1, "#1b1b1b"); r(9 + hx, 7 + hy, 2, 1, "#1b1b1b"); }
        else { r(6 + hx, ey + hy, 1, 2, "#1b1b1b"); r(9 + hx, ey + hy, 1, 2, "#1b1b1b"); }
        if (look.glasses) { r(5 + hx, ey - 1 + hy, 3, 3, "rgba(17,24,39,0.55)"); r(8 + hx, ey - 1 + hy, 3, 3, "rgba(17,24,39,0.55)"); r(8 + hx, ey + hy, 0, 1, "#111"); }
        r(7 + hx, 8 + hy, 2, 1, talking || (act === "eat" && f) ? "#8b2635" : skinD);
      }
    }
    ctx.restore();
  }

  // ── tela da TV ───────────────────────────────────────────────────────────
  function tvScreen(ctx, x, y, w, h, mode, t) {
    if (mode === "off") { R(ctx, x, y, w, h, "#0a0b10"); R(ctx, x + 4, y + 3, 14, 2, "rgba(255,255,255,0.08)"); return; }
    ctx.save(); ctx.beginPath(); ctx.rect(x, y, w, h); ctx.clip();
    if (mode === "game") {
      R(ctx, x, y, w, h, "#0d1233");
      for (let i = 0; i < 40; i++) R(ctx, x + ((i * 37) % w), y + ((i * 11 + Math.floor(t * 20)) % h), 1, 1, "#9db4ff");
      const sway = Math.sin(t * 0.9) * 12;
      for (let r = 0; r < 3; r++) for (let c = 0; c < 8; c++) { const ex = x + 10 + c * 8 + sway + 12, ey = y + 3 + r * 5 + Math.floor((t * 1.5) % 2); R(ctx, ex, ey, 5, 3, r === 0 ? "#f472b6" : r === 1 ? "#34d399" : "#fbbf24"); R(ctx, ex + 1, ey + 3, 1, 1, "#fff"); R(ctx, ex + 3, ey + 3, 1, 1, "#fff"); }
      const sx = x + w / 2 + Math.sin(t * 1.7) * 26; R(ctx, sx - 3, y + h - 6, 7, 3, "#22d3ee"); R(ctx, sx, y + h - 9, 1, 3, "#22d3ee");
      const by = y + h - 10 - ((t * 40) % (h - 10)); R(ctx, sx, by, 1, 3, "#fff");
    } else {
      const sc = Math.floor(t / 7) % 3;
      if (sc === 0) { R(ctx, x, y, w, h, "#78c6f0"); R(ctx, x, y + 14, w, 12, "#2f80c9"); R(ctx, x + 50, y + 3, 8, 8, "#ffe27a"); for (let i = 0; i < 5; i++) R(ctx, x + ((i * 17 + t * 8) % w), y + 16 + (i * 2) % 8, 6, 1, "rgba(255,255,255,0.7)"); }
      else if (sc === 1) { R(ctx, x, y, w, h, "#2f8f46"); for (let i = 0; i < 8; i++) R(ctx, x + i * 10, y, 5, h, "rgba(255,255,255,0.07)"); R(ctx, x + w / 2, y, 1, h, "#e8f5e9"); const bx = x + w / 2 + Math.sin(t * 1.3) * 28, by = y + h / 2 + Math.cos(t * 2.1) * 7; R(ctx, bx, by, 3, 3, "#fff"); R(ctx, bx - 20, y + 8, 3, 5, "#ef4444"); R(ctx, bx + 18, y + 14, 3, 5, "#3b82f6"); }
      else { R(ctx, x, y, w, h, "#3b3a7a"); for (let i = 0; i < 9; i++) { const bh = 4 + ((i * 7 + Math.floor(t * 4) * (i % 3 + 1)) % 16); R(ctx, x + 4 + i * 8, y + h - 2 - bh, 6, bh, ["#f472b6", "#fbbf24", "#34d399"][i % 3]); } R(ctx, x + 4, y + 3, 30, 3, "rgba(255,255,255,0.8)"); }
    }
    R(ctx, x, y + ((t * 12) % h), w, 1, "rgba(255,255,255,0.07)");
    ctx.restore();
  }

  // ── desenho do quadro ────────────────────────────────────────────────────
  function draw(ctx, sim, agents, t, hour, opts = {}) {
    const per = period(hour);
    ctx.imageSmoothingEnabled = false;
    ctx.clearRect(0, 0, W, H);
    ctx.drawImage(background(per), 0, 0);
    // ponteiros do relógio
    const now = new Date(), mm = now.getMinutes() + now.getSeconds() / 60, hh = (now.getHours() % 12) + mm / 60;
    ctx.strokeStyle = "#2d3445"; ctx.lineWidth = 1;
    for (const [len, ang] of [[4, (hh / 12) * 6.283], [6, (mm / 60) * 6.283]]) { ctx.beginPath(); ctx.moveTo(220, 22); ctx.lineTo(220 + Math.sin(ang) * len, 22 - Math.cos(ang) * len); ctx.stroke(); }
    // texto padrão do quadro branco (rabiscos) — o texto real vem em HTML por cima
    for (let i = 0; i < 5; i++) R(ctx, 160 + i * 6, 30, 4, 1, hex(["#ef4444", "#3b82f6", "#10b981", "#f59e0b", "#8b5cf6"][i], 0.8));

    const colorOf = Object.fromEntries(agents.map((a) => [a.id, a.color]));
    const items = [];
    const push = (z, fn) => items.push({ z, fn });
    const tvMode = sim.tvMode();
    const occupied = (id) => sim.byId[id]?.occ;
    for (const f of FURNITURE) {
      const x0 = f.col * TILE, yb = (f.row + f.h) * TILE;
      switch (f.t) {
        case "desk": {
          const ownerCh = sim.chars.get(f.owner), on = ownerCh && ownerCh.act === "work" && !ownerCh.path.length;
          const col = colorOf[f.owner] || "#60a5fa";
          push(yb, () => {
            ctx.drawImage(S.desk(), x0, yb - 30);
            const sx = x0 + 4, sy = yb - 30 + 1;
            if (on) {
              R(ctx, sx, sy, 13, 10, "#0b1220");
              for (let i = 0; i < 4; i++) { const wd = 3 + ((i * 5 + Math.floor(t * 2.5 + i)) % 8); R(ctx, sx + 1, sy + 1 + i * 2, wd, 1, col); }
              R(ctx, sx + 11, sy + 8, 1, 1, "#fff");
            } else R(ctx, sx, sy, 13, 10, "#121722");
          });
          const [sc, sr] = [f.col + 1, f.row - 1];
          push((sr + 1) * TILE - 1, () => { R(ctx, sc * TILE + 1, sr * TILE + 4, 14, 12, "#39414f"); R(ctx, sc * TILE + 1, sr * TILE + 4, 14, 2, "#4a5466"); });
          break;
        }
        case "plant": push(yb, () => ctx.drawImage(S.plant(), x0, yb - 26)); break;
        case "cooler": push(yb, () => ctx.drawImage(S.cooler(), x0, yb - 28)); break;
        case "cabinet": push(yb, () => ctx.drawImage(S.cabinet(), x0 + 1, yb - 32)); break;
        case "fridge": push(yb, () => ctx.drawImage(S.fridge(), x0, yb - 34)); break;
        case "counter": push(yb, () => {
          ctx.drawImage(S.counter(), x0, yb - 30);
          if (occupied("cafe-1") || occupied("cafe-2")) for (let i = 0; i < 3; i++) { const p = (t * 1.2 + i * 0.33) % 1; R(ctx, x0 + 10 + (i - 1) * 2 + Math.round(Math.sin(t * 3 + i) * 1), yb - 34 - Math.round(p * 7), 1, 2, `rgba(255,255,255,${0.7 * (1 - p)})`); }
        }); break;
        case "tv":
          push(yb - 1, () => {
            ctx.drawImage(S.tvwall(), x0, 16); tvScreen(ctx, x0 + 3, 19, 74, 24, tvMode, t);
            ctx.drawImage(S.rack(), x0, yb - 13);
          });
          break;
        case "sofa":
          push(120, () => ctx.drawImage(S.sofaBase(), x0, 108));
          push(144, () => ctx.drawImage(S.sofaBack(), x0, 125));
          break;
        case "beanbag": push(yb - 2, () => ctx.drawImage(beanbag(f.color), x0, yb - 14)); break;
        case "coffeetable": push(yb, () => ctx.drawImage(S.coffeetable(), x0, yb - 18)); break;
        case "bookshelf": push(yb, () => ctx.drawImage(S.bookshelf(), x0, yb - 56)); break;
        case "lamp": push(yb, () => ctx.drawImage(S.lamp(), x0, yb - 32)); break;
        case "armchair": push(yb - 1, () => ctx.drawImage(S.armchair(), x0, yb - 32)); break;
        case "dining": push(yb, () => ctx.drawImage(S.dining(), x0, yb - 36)); break;
        case "arcade": {
          const slot = f.col === 29 ? "arcade-1" : "arcade-2";
          push(yb, () => {
            ctx.drawImage(arcadeBody(f.color), x0, yb - 34);
            const sx = x0 + 3, sy = yb - 34 + 8;
            if (occupied(slot)) { R(ctx, sx, sy, 10, 10, "#05060a"); for (let i = 0; i < 6; i++) R(ctx, sx + ((i * 5 + Math.floor(t * 6)) % 8), sy + ((i * 3 + Math.floor(t * 4)) % 8), 2, 2, ["#f472b6", "#34d399", "#fbbf24", "#60a5fa"][i % 4]); }
            else if (Math.floor(t * 1.5) % 2) { R(ctx, sx + 2, sy + 4, 6, 1, "#fde047"); }
          });
          break;
        }
        default: break;
      }
    }
    // cadeiras da mesa de jantar
    for (let i = 0; i < 4; i++) {
      push(13 * TILE - 1, () => { R(ctx, (24 + i) * TILE + 1, 12 * TILE + 3, 14, 11, "#8a5a34"); R(ctx, (24 + i) * TILE + 1, 12 * TILE + 3, 14, 2, "#a8744a"); });
      push(16 * TILE + 0.5, () => { R(ctx, (24 + i) * TILE + 1, 15 * TILE + 9, 14, 7, "#8a5a34"); R(ctx, (24 + i) * TILE + 1, 15 * TILE + 9, 14, 2, "#a8744a"); });
    }
    // pessoas
    let k = 0;
    for (const ch of sim.chars.values()) { const look = LOOK[ch.id] || LOOK.claude; push(ch.y + 0.01 * k++, () => person(ctx, ch, look, t)); }
    items.sort((a, b) => a.z - b.z).forEach((it) => it.fn());

    // luz: noite escurece, telas e TV acendem
    const night = per === "night" ? 0.34 : per === "dusk" ? 0.14 : per === "dawn" ? 0.1 : 0;
    if (night) { ctx.fillStyle = `rgba(8,14,44,${night})`; ctx.fillRect(0, 0, W, H); }
    ctx.save(); ctx.globalCompositeOperation = "lighter";
    const glow = (x, y, r, color, a) => { const g = ctx.createRadialGradient(x, y, 1, x, y, r); g.addColorStop(0, hex(color, a)); g.addColorStop(1, hex(color, 0)); ctx.fillStyle = g; ctx.fillRect(x - r, y - r, r * 2, r * 2); };
    const k0 = night ? 1 : 0.45;
    if (tvMode !== "off") glow(440, 100, 80, tvMode === "game" ? "#5b6bff" : "#7ec8f0", 0.22 * k0 * (0.85 + 0.15 * Math.sin(t * 7)));
    glow(504, 76, 34, "#ffd479", 0.3 * k0);
    for (const f of FURNITURE) if (f.t === "desk") { const c = sim.chars.get(f.owner); if (c && c.act === "work" && !c.path.length) glow(f.col * TILE + 12, (f.row + 1) * TILE - 18, 28, colorOf[f.owner] || "#60a5fa", 0.26 * k0); }
    ctx.restore();
  }

  return { draw };
}
