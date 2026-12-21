import assert from "node:assert/strict";
import { createSim, findPath, isBlocked, SLOTS, FURNITURE, DESKS, AGENT_IDS, COLS, ROWS, TILE } from "./escritorio-engine.js";

// mulberry32 para rodadas reproduzíveis
const mk = (seed) => () => { seed |= 0; seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };

// 1) todo assento é alcançável a partir de uma mesa e vice-versa (nada preso atrás de móvel)
const from = SLOTS.find((s) => s.id === "mesa-claude");
for (const s of SLOTS) {
  const p = findPath(from.col, from.row, s.col, s.row);
  assert.ok(p, `sem caminho até ${s.id}`);
  const back = findPath(s.col, s.row, from.col, from.row);
  assert.ok(back, `sem volta de ${s.id}`);
}
// 2) assentos não ficam em cima de parede/linha de parede e móveis não se sobrepõem
const seen = new Map();
for (const f of FURNITURE) for (let r = f.row; r < f.row + f.h; r++) for (let c = f.col; c < f.col + f.w; c++) {
  const k = `${c},${r}`; assert.ok(!seen.has(k), `móveis sobrepostos em ${k}: ${f.t} x ${seen.get(k)}`); seen.set(k, f.t);
  assert.ok(c > 0 && c < COLS - 1 && r >= 3 && r < ROWS, `móvel fora do piso: ${f.t} ${k}`);
}
for (const s of SLOTS) assert.ok(s.row >= 3 && s.col > 0 && s.col < COLS - 1, `assento fora do piso ${s.id}`);
// assentos "em pé" não podem estar dentro de móvel
for (const s of SLOTS.filter((x) => x.kind === "stand")) assert.ok(!isBlocked(s.col, s.row), `lugar em pé bloqueado ${s.id}`);

// 3) simulação: três situações e 20 min simulados, sem dois no mesmo lugar nem fora do mapa
const A = (estados) => AGENT_IDS.map((id) => ({ id, estado: estados[id] || "ausente", fala: null }));
const sim = createSim({ rng: mk(7) });
sim.setAgents(A({ claude: "trabalhando", gustavo: "falando", toqi: "ocioso", jarbas: "ocioso", muse: "ocioso", chatgpt: "ausente" }));
for (let i = 0; i < 20; i++) sim.step(0.1);
const at = (id) => sim.chars.get(id);
assert.equal(at("claude").act, "work"); assert.equal(at("claude").slot.id, "mesa-claude");
assert.equal(at("gustavo").act, "work");
assert.equal(at("chatgpt").act, "doze");
for (const id of ["toqi", "jarbas", "muse"]) assert.ok(at(id).act && at(id).act !== "work", `${id} devia estar no lazer: ${at(id).act}`);

const acts = new Set();
for (let t = 0; t < 12000; t++) { // 1200 s
  sim.step(0.1);
  const occ = new Set();
  for (const ch of sim.chars.values()) {
    assert.ok(ch.x >= 0 && ch.x <= COLS * TILE && ch.y >= 0 && ch.y <= ROWS * TILE, "fora do mapa");
    if (ch.slot) { assert.ok(!occ.has(ch.slot.id), `dois no mesmo lugar: ${ch.slot.id}`); occ.add(ch.slot.id); assert.equal(ch.slot.occ, ch.id); }
    if (ch.act && ch.id !== "claude" && ch.id !== "gustavo" && ch.id !== "chatgpt") acts.add(ch.act);
  }
}
assert.ok(acts.size >= 5, `pouca variedade de atividades: ${[...acts]}`);
// 4) mudança de estado: quem estava no lazer volta para a mesa; quem trabalhava vai para a sala
sim.setAgents(A({ toqi: "trabalhando", claude: "ocioso" }));
for (let i = 0; i < 900; i++) sim.step(0.1); // 90 s
assert.equal(at("toqi").act, "work"); assert.equal(at("toqi").slot.id, "mesa-toqi");
assert.ok(at("claude").act && at("claude").act !== "work", "claude devia ter ido para a sala");
assert.equal(at("claude").slot.owner, undefined);
// 5) TV acompanha quem está diante dela
const sim2 = createSim({ rng: mk(3) });
sim2.setAgents(A({ jarbas: "ocioso" }));
assert.ok(["off", "show", "game"].includes(sim2.tvMode()));
// 6) todos ausentes: seis cochilando em lugares distintos, sofá primeiro
const sim3 = createSim({ rng: mk(1) });
sim3.setAgents(A({}));
const ids = new Set([...sim3.chars.values()].map((c) => c.slot.id));
assert.equal(ids.size, 6); assert.ok(["sofa-1", "sofa-2", "sofa-3"].every((s) => ids.has(s)));
// 7) mesa de cada um existe
for (const id of Object.keys(DESKS)) assert.ok(SLOTS.some((s) => s.id === `mesa-${id}`));
console.log("escritorio-engine: ok");
