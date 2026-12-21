// ESCRITÓRIO LIVE — motor da simulação (sem desenho, testável em Node).
// Mecânica inspirada em pixel-agents (MIT, pixel-agents-hq) e habblaud (MIT, marmottajr):
// mapa em tiles, busca de caminho, cadeiras com direção, máquina de estados por personagem
// (andando / sentado trabalhando / atividade de lazer) e "hangouts" na sala de estar.
// Layout, código e arte são nossos; só as ideias foram emprestadas.

export const TILE = 16;
export const COLS = 36;
export const ROWS = 18;
export const DOWN = 0, UP = 1, LEFT = 2, RIGHT = 3;
export const WALL_ROWS = 3; // linhas 0-2: parede do fundo
export const DOOR_ROWS = [13, 14, 15, 16]; // passagem entre escritório e sala (coluna 19)
export const DIV_COL = 19;

export const AGENT_IDS = ["claude", "chatgpt", "muse", "toqi", "jarbas", "gustavo"];

// Mesas: [coluna do assento, linha do assento]. A mesa ocupa 3 tiles na linha de baixo.
export const DESKS = {
  gustavo: [4, 5], claude: [10, 5], chatgpt: [16, 5],
  muse: [4, 9], toqi: [10, 9], jarbas: [16, 9],
};

// Móveis (w,h = pegada em tiles; bloqueiam a passagem). t = tipo de desenho.
export const FURNITURE = [
  ...Object.entries(DESKS).map(([id, [c, r]]) => ({ t: "desk", col: c - 1, row: r + 1, w: 3, h: 1, owner: id })),
  { t: "plant", col: 1, row: 4, w: 1, h: 1 }, { t: "plant", col: 18, row: 4, w: 1, h: 1 },
  { t: "plant", col: 1, row: 17, w: 1, h: 1 }, { t: "plant", col: 18, row: 17, w: 1, h: 1 },
  { t: "cooler", col: 1, row: 14, w: 1, h: 1 },
  { t: "cabinet", col: 1, row: 7, w: 1, h: 2 },
  // cozinha (parede do fundo da sala)
  { t: "fridge", col: 20, row: 3, w: 1, h: 1 },
  { t: "counter", col: 21, row: 3, w: 3, h: 1 },
  // TV na parede + rack
  { t: "tv", col: 25, row: 3, w: 5, h: 1 },
  // sofá virado para a TV: assentos na linha 7, encosto na 8
  { t: "sofa", col: 25, row: 7, w: 5, h: 2 },
  { t: "beanbag", col: 23, row: 7, w: 1, h: 1, color: "#e07a5f" },
  { t: "beanbag", col: 31, row: 8, w: 1, h: 1, color: "#4f9d8f" },
  { t: "coffeetable", col: 26, row: 10, w: 3, h: 1 },
  // cantinho de leitura
  { t: "bookshelf", col: 31, row: 3, w: 4, h: 1 },
  { t: "lamp", col: 31, row: 5, w: 1, h: 1 },
  { t: "armchair", col: 32, row: 5, w: 3, h: 2 },
  // refeições
  { t: "dining", col: 24, row: 13, w: 4, h: 2 },
  // fliperamas
  { t: "arcade", col: 29, row: 16, w: 1, h: 1, color: "#7c3aed" },
  { t: "arcade", col: 32, row: 16, w: 1, h: 1, color: "#0ea5e9" },
  { t: "plant", col: 34, row: 10, w: 1, h: 1 }, { t: "plant", col: 20, row: 17, w: 1, h: 1 }, { t: "plant", col: 34, row: 17, w: 1, h: 1 },
];

// Lugares onde alguém pode ficar. acts: atividade -> direção do olhar.
const S = (id, col, row, acts, extra = {}) => ({ id, col, row, acts, occ: null, ...extra });
export const SLOTS = [
  ...Object.entries(DESKS).map(([id, [c, r]]) => S(`mesa-${id}`, c, r, { work: DOWN }, { owner: id, kind: "desk" })),
  S("sofa-1", 26, 7, { tv: UP, game: UP, doze: UP }, { kind: "sofa" }),
  S("sofa-2", 27, 7, { tv: UP, game: UP, doze: UP }, { kind: "sofa" }),
  S("sofa-3", 28, 7, { tv: UP, game: UP, doze: UP }, { kind: "sofa" }),
  S("puff-1", 23, 7, { tv: UP, game: UP, doze: UP }, { kind: "beanbag" }),
  S("puff-2", 31, 8, { tv: UP, game: UP, read: DOWN, doze: DOWN }, { kind: "beanbag" }),
  S("poltrona", 33, 6, { read: DOWN, doze: DOWN }, { kind: "armchair" }),
  ...[24, 25, 26, 27].map((c, i) => S(`mesa-n${i}`, c, 12, { eat: DOWN, doze: DOWN }, { kind: "chair" })),
  ...[24, 25, 26, 27].map((c, i) => S(`mesa-s${i}`, c, 15, { eat: UP }, { kind: "chair" })),
  S("cafe-1", 21, 4, { cafe: UP }, { kind: "stand" }),
  S("cafe-2", 22, 4, { cafe: UP }, { kind: "stand" }),
  S("arcade-1", 29, 17, { arcade: UP }, { kind: "stand" }),
  S("arcade-2", 32, 17, { arcade: UP }, { kind: "stand" }),
  S("papo-1", 22, 11, { chat: RIGHT }, { kind: "stand" }),
  S("papo-2", 23, 11, { chat: LEFT }, { kind: "stand" }),
  S("agua", 2, 14, { agua: LEFT }, { kind: "stand" }),
];

// Quanto tempo cada atividade dura (segundos) e o peso base de sorteio.
export const ACTS = {
  tv: { dur: [28, 55], w: 3 }, game: { dur: [28, 55], w: 3 }, read: { dur: [32, 62], w: 2 },
  eat: { dur: [20, 34], w: 2 }, cafe: { dur: [9, 15], w: 2 }, arcade: { dur: [22, 40], w: 2 },
  chat: { dur: [16, 28], w: 1.5 }, agua: { dur: [6, 10], w: 1 },
};
// o que cada um mais gosta de fazer
export const AFFINITY = { claude: "read", chatgpt: "cafe", muse: "tv", toqi: "arcade", jarbas: "game", gustavo: "eat" };

const REACT = {
  tv: ["😂", "👀", "📺", "😮", "🍿"], game: ["🎮", "GG!", "😤", "🏆", "💥"], read: ["📖", "🤔", "📚", "💡"],
  eat: ["😋", "🍕", "🍔", "🥤"], cafe: ["☕", "😌"], arcade: ["🕹️", "🏆", "😤", "💥"],
  chat: ["💬", "😄", "🤔", "👍", "😅"], agua: ["💧"], doze: ["💤"],
};

// ── mapa ────────────────────────────────────────────────────────────────────
const key = (c, r) => r * COLS + c;
export function buildBlocked() {
  const b = new Set();
  for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
    const wall = r < WALL_ROWS || c === 0 || c === COLS - 1 || (c === DIV_COL && !DOOR_ROWS.includes(r));
    if (wall) b.add(key(c, r));
  }
  for (const f of FURNITURE) for (let r = f.row; r < f.row + f.h; r++) for (let c = f.col; c < f.col + f.w; c++) b.add(key(c, r));
  return b;
}
const BLOCKED = buildBlocked();
export const isBlocked = (c, r) => c < 0 || r < 0 || c >= COLS || r >= ROWS || BLOCKED.has(key(c, r));

// BFS em 4 direções. O destino pode estar "bloqueado" (assento dentro do sofá).
export function findPath(c0, r0, c1, r1) {
  if (c0 === c1 && r0 === r1) return [];
  const start = key(c0, r0), goal = key(c1, r1);
  const prev = new Map([[start, -1]]);
  const q = [start];
  for (let i = 0; i < q.length; i++) {
    const cur = q[i];
    if (cur === goal) break;
    const c = cur % COLS, r = (cur - c) / COLS;
    for (const [dc, dr] of [[0, -1], [1, 0], [0, 1], [-1, 0]]) {
      const nc = c + dc, nr = r + dr, nk = key(nc, nr);
      if (nc < 0 || nr < 0 || nc >= COLS || nr >= ROWS || prev.has(nk)) continue;
      if (nk !== goal && BLOCKED.has(nk)) continue;
      prev.set(nk, cur); q.push(nk);
    }
  }
  if (!prev.has(goal)) return null;
  const out = [];
  for (let k = goal; k !== start; k = prev.get(k)) out.push({ c: k % COLS, r: (k - (k % COLS)) / COLS });
  return out.reverse();
}

// ── simulação ───────────────────────────────────────────────────────────────
const WALK_SPEED = 46; // px/s
const rnd = (rng, [a, b]) => a + rng() * (b - a);
const pick = (rng, arr) => arr[Math.floor(rng() * arr.length) % arr.length];

export function footOf(col, row) { return { x: col * TILE + TILE / 2, y: (row + 1) * TILE }; }

export function createSim({ rng = Math.random } = {}) {
  const slots = SLOTS.map((s) => ({ ...s, occ: null }));
  const byId = Object.fromEntries(slots.map((s) => [s.id, s]));
  const chars = new Map();

  const release = (ch) => { if (ch.slot) { ch.slot.occ = null; ch.slot = null; } };
  const claim = (ch, slot) => { release(ch); slot.occ = ch.id; ch.slot = slot; };

  function placeAt(ch, slot, act) {
    const f = footOf(slot.col, slot.row);
    claim(ch, slot);
    Object.assign(ch, { col: slot.col, row: slot.row, x: f.x, y: f.y, path: [], dir: slot.acts[act] ?? DOWN });
    startAct(ch, act);
  }

  function startAct(ch, act) {
    ch.act = act; ch.hold = null; ch.frame = 0; ch.frameT = 0;
    ch.dir = ch.slot?.acts[act] ?? ch.dir;
    ch.actT = act === "work" || act === "doze" ? Infinity : rnd(rng, ACTS[act].dur);
    ch.reactT = rnd(rng, [3, 9]);
    ch.bubble = act === "doze" ? { text: "💤", t: Infinity } : null;
  }

  function goTo(ch, slot, act) {
    const p = findPath(ch.col, ch.row, slot.col, slot.row);
    if (!p) { ch.retry = 2; return false; }
    claim(ch, slot);
    ch.path = p; ch.wantAct = act; ch.act = null; ch.bubble = null;
    if (!p.length) { startAct(ch, act); }
    return true;
  }

  function freeSlots(act) { return slots.filter((s) => s.acts[act] !== undefined && (s.occ === null) && (!s.owner)); }

  function chooseLeisure(ch) {
    const opts = [];
    for (const [act, cfg] of Object.entries(ACTS)) {
      if (act === ch.lastAct) continue;
      const fs = freeSlots(act);
      if (!fs.length) continue;
      opts.push({ act, fs, w: cfg.w * (AFFINITY[ch.id] === act ? 2.6 : 1) });
    }
    if (!opts.length) { ch.retry = 3; return; }
    let x = rng() * opts.reduce((s, o) => s + o.w, 0), o = opts[0];
    for (const it of opts) { x -= it.w; if (x <= 0) { o = it; break; } }
    // fica com o assento livre mais perto
    o.fs.sort((a, b) => Math.hypot(a.col - ch.col, a.row - ch.row) - Math.hypot(b.col - ch.col, b.row - ch.row));
    const slot = o.fs.length > 1 && rng() < 0.35 ? o.fs[1] : o.fs[0];
    ch.lastAct = o.act;
    goTo(ch, slot, o.act);
  }

  function chooseDoze(ch) {
    const fs = freeSlots("doze");
    fs.sort((a, b) => (a.kind === "sofa" ? 0 : 1) - (b.kind === "sofa" ? 0 : 1) || Math.hypot(a.col - ch.col, a.row - ch.row) - Math.hypot(b.col - ch.col, b.row - ch.row));
    if (!fs.length) { ch.retry = 3; return; }
    ch.lastAct = "doze";
    goTo(ch, fs[0], "doze");
  }

  function intend(ch, want) {
    if (ch.want === want) return;
    ch.want = want; ch.retry = 0;
    if (want === "work") goTo(ch, byId[`mesa-${ch.id}`], "work");
    else if (want === "leisure") { ch.lastAct = ch.act; chooseLeisure(ch); }
    else chooseDoze(ch);
  }

  function ensure(id) {
    let ch = chars.get(id);
    if (ch) return ch;
    ch = { id, col: 1, row: 1, x: 0, y: 0, dir: DOWN, path: [], act: null, want: null, slot: null, hold: null, bubble: null, frame: 0, frameT: 0, actT: 0, reactT: 5, retry: 0, estado: "ausente", fala: null, lastAct: null };
    chars.set(id, ch);
    return ch;
  }

  // lista de agentes vinda de eqPresenca(): [{id, estado, fala}]
  function setAgents(list) {
    for (const a of list) {
      const ch = ensure(a.id);
      const first = ch.want === null;
      ch.estado = a.estado; ch.fala = a.fala || null;
      const want = a.estado === "trabalhando" || a.estado === "falando" ? "work" : a.estado === "ocioso" ? "leisure" : "doze";
      if (first) {
        // primeira vez: já aparece no lugar, sem desfile pelo corredor
        ch.want = want;
        if (want === "work") placeAt(ch, byId[`mesa-${ch.id}`], "work");
        else if (want === "doze") { const s = freeSlots("doze").sort((x, y) => (x.kind === "sofa" ? 0 : 1) - (y.kind === "sofa" ? 0 : 1))[0]; placeAt(ch, s, "doze"); }
        else { chooseLeisureNow(ch); }
      } else intend(ch, want);
    }
  }
  function chooseLeisureNow(ch) {
    // aparece direto na atividade escolhida
    const opts = Object.keys(ACTS).filter((a) => freeSlots(a).length);
    const act = opts.includes(AFFINITY[ch.id]) && rng() < 0.5 ? AFFINITY[ch.id] : pick(rng, opts);
    placeAt(ch, freeSlots(act)[0], act); ch.lastAct = act;
  }

  function step(dt) {
    for (const ch of chars.values()) {
      if (ch.retry > 0) {
        ch.retry -= dt;
        const mismatch = !ch.act || (ch.want === "leisure" && (ch.act === "work" || ch.act === "doze")) || (ch.want === "doze" && ch.act !== "doze") || (ch.want === "work" && ch.act !== "work");
        if (ch.retry <= 0 && !ch.path.length && mismatch) { if (ch.want === "leisure") chooseLeisure(ch); else if (ch.want === "doze") chooseDoze(ch); else if (ch.want === "work") goTo(ch, byId[`mesa-${ch.id}`], "work"); }
      }
      if (ch.path.length) {
        // caminhando
        const nxt = ch.path[0], tx = nxt.c * TILE + TILE / 2, ty = (nxt.r + 1) * TILE;
        const dx = tx - ch.x, dy = ty - ch.y, d = Math.hypot(dx, dy), mv = WALK_SPEED * dt;
        ch.dir = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? RIGHT : LEFT) : (dy > 0 ? DOWN : UP);
        ch.frameT += dt; if (ch.frameT > 0.17) { ch.frameT = 0; ch.frame = (ch.frame + 1) % 4; }
        if (d <= mv) { ch.x = tx; ch.y = ty; ch.col = nxt.c; ch.row = nxt.r; ch.path.shift(); if (!ch.path.length) startAct(ch, ch.wantAct); }
        else { ch.x += (dx / d) * mv; ch.y += (dy / d) * mv; }
        continue;
      }
      if (!ch.act) continue;
      ch.frameT += dt; if (ch.frameT > 0.38) { ch.frameT = 0; ch.frame = (ch.frame + 1) % 2; }
      // falando no chat tem prioridade sobre qualquer balão de lazer
      if (ch.act === "work" && ch.estado === "falando" && ch.fala) { ch.bubble = { text: ch.fala.texto, t: Infinity, fala: true }; }
      else if (ch.bubble?.fala) ch.bubble = null;
      if (ch.act !== "work" && ch.act !== "doze") {
        ch.reactT -= dt;
        if (ch.reactT <= 0) { ch.bubble = { text: pick(rng, REACT[ch.act]), t: 2.6 }; ch.reactT = rnd(rng, [6, 13]); }
        ch.actT -= dt;
        if (ch.actT <= 0) { if (ch.act === "cafe") ch.hold = "cup"; if (ch.want === "leisure") { ch.lastAct = ch.act; chooseLeisure(ch); if (ch.act && ch.actT <= 0) ch.actT = 3; } else ch.actT = 5; }
      }
      if (ch.bubble && ch.bubble.t !== Infinity) { ch.bubble.t -= dt; if (ch.bubble.t <= 0) ch.bubble = null; }
    }
  }

  // o que a TV mostra depende de quem está sentado diante dela
  function tvMode() {
    let show = false;
    for (const ch of chars.values()) {
      if (ch.path.length) continue;
      if (ch.act === "game") return "game";
      if (ch.act === "tv") show = true;
    }
    return show ? "show" : "off";
  }

  return { chars, slots, step, setAgents, tvMode, byId };
}
