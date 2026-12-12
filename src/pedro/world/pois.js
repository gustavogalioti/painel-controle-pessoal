// Dados do mundo (sala + quintal): pontos de interesse (POIs) onde o Pedro pode estar. Sem three — só dados,
// compartilhados pela cena (RoomScene), pelo comportamento (brain) e, na Fase 4, pelo simulador do servidor.
// Metros. x: direita, z: em direção à câmera, parede dos fundos (janela) em z = -ROOM.d/2. Heading 0 olha +z.
export const ROOM = { w: 3.8, d: 3.8, h: 2.6 };
// Quintal/varanda: continua a sala pela PORTA da parede direita (x = ROOM.w/2). Mesmo sistema de coordenadas (mundo único).
export const YARD = { x0: ROOM.w / 2, x1: ROOM.w / 2 + 5.0, z0: -2.6, z1: 2.6 };
export const DOOR = { z0: 0.35, z1: 1.05, zc: 0.7, h: 2.0, dentro: { x: 1.45, z: 0.7 }, fora: { x: 2.45, z: 0.7 } };

export const POIS = {
  centro:   { id: "centro",   x: 0.1,   z: 0.9,   heading: 0,    ativ: ["sentar", "limpar"] },
  sol:      { id: "sol",      x: -0.1,  z: -0.2,  heading: 2.6,  ativ: ["descansar_janela", "dormir", "limpar"] },
  janela:   { id: "janela",   x: -0.25, z: -1.35, heading: Math.PI, ativ: ["descansar_janela"] },
  tapete:   { id: "tapete",   x: 0.35,  z: 0.6,   heading: 0.4,  ativ: ["amassar", "brincar", "limpar", "dormir"] },
  caminha:  { id: "caminha",  x: -1.05, z: 0.75,  heading: 0.9,  ativ: ["dormir", "amassar"] },
  caixa:    { id: "caixa",    x: -1.4,  z: -0.15, heading: 1.3,  ativ: ["dormir", "esconder"] },
  mala:     { id: "mala",     x: -1.25, z: 1.55,  heading: 0.6,  ativ: ["dormir", "esconder"] },
  poltrona: { id: "poltrona", x: -1.35, z: -1.1,  heading: 1.57, ativ: ["dormir", "descansar_janela"] }, // NO assento (altura: ver groundHeight)
  papeis:   { id: "papeis",   x: 1.0,   z: -0.45, heading: -1.2, ativ: ["dormir", "limpar"] },
  comida:   { id: "comida",   x: 0.7,   z: -1.4,  heading: Math.PI, ativ: ["comer"] },
  agua:     { id: "agua",     x: 1.05,  z: -1.4,  heading: Math.PI, ativ: ["beber"] },
  arranhador: { id: "arranhador", x: 1.2, z: 1.25, heading: -1.5, ativ: ["arranhar", "explorar"] },
  // ---- quintal
  varanda:  { id: "varanda",  x: 2.7, z: 1.4,   heading: 0.6,  ativ: ["tomar_sol", "dormir", "limpar"] },
  gramado:  { id: "gramado",  x: 4.3, z: 1.0,   heading: 1.0,  ativ: ["passear", "cacar", "cheirar"] },
  vaso:     { id: "vaso",     x: 3.3, z: -1.9,  heading: Math.PI, ativ: ["cheirar"] },
  arvore:   { id: "arvore",   x: 5.5, z: -1.1,  heading: -2.2, ativ: ["dormir", "observar_passaro"] },
  comedouro: { id: "comedouro", x: 4.5, z: -1.9, heading: Math.PI, ativ: ["observar_passaro"] },
  pedra:    { id: "pedra",    x: 4.3, z: -0.1,  heading: 0.3,  ativ: ["tomar_sol"] },
  cerca:    { id: "cerca",    x: 6.1, z: 1.1,   heading: 1.5,  ativ: ["passear", "cheirar"] },
};
for (const p of Object.values(POIS)) p.ambiente = p.x > ROOM.w / 2 ? "quintal" : "sala";

export const POI_IDS = Object.keys(POIS);

// Em que ambiente o ponto (x) está.
export const ambienteDe = (x) => (x > ROOM.w / 2 ? "quintal" : "sala");

// Altura do chão (para os pés do gato) em (x, z): caminha afunda um pouco, tapete e papéis elevam um fio; a varanda é um deque.
const smooth = (e0, e1, x) => { const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0))); return t * t * (3 - 2 * t); };
// distância de (x,z) até o retângulo (0 se dentro)
const distRect = (x, z, x0, x1, z0, z1) => Math.hypot(Math.max(x0 - x, 0, x - x1), Math.max(z0 - z, 0, z - z1));
export const ASSENTO = { x0: -1.72, x1: -1.08, z0: -1.34, z1: -0.88, h: 0.37 }; // assento da poltrona (entre os braços); o gato SOBE nele pela frente
export function groundHeight(x, z) {
  if (x > ROOM.w / 2) { // quintal
    const deck = Math.max(Math.abs(x - 2.75) / 0.9, Math.abs(z - 1.1) / 1.2);
    const rock = Math.hypot(x - POIS.pedra.x, z - POIS.pedra.z); // pedra de sol: ele sobe nela
    return 0.03 * smooth(1.0, 0.9, deck) + 0.12 * smooth(0.45, 0.28, rock);
  }
  const seat = distRect(x, z, ASSENTO.x0, ASSENTO.x1, ASSENTO.z0, ASSENTO.z1);
  const mala = distRect(x, z, -1.55, -0.95, 1.38, 1.72); // forro da mala aberta
  if (seat < 0.3) return ASSENTO.h * smooth(0.3, 0.0, seat);
  if (mala < 0.1) return 0.06 * smooth(0.1, 0.0, mala);
  const bed = Math.hypot(x - POIS.caminha.x, z - POIS.caminha.z);
  const rug = Math.hypot((x - 0.3) / 0.75, (z - 0.55) / 0.5);
  const paper = Math.max(Math.abs(x - POIS.papeis.x) / 0.32, Math.abs(z - POIS.papeis.z) / 0.28);
  return 0.075 * smooth(0.42, 0.28, bed) + 0.012 * smooth(1.0, 0.9, rug) + 0.02 * smooth(1.0, 0.85, paper);
}

// Mantém o gato dentro da sala (margem das paredes e dos móveis encostados).
export function clampToRoom(x, z, margin = 0.25) {
  return [Math.min(ROOM.w / 2 - margin, Math.max(-ROOM.w / 2 + margin, x)), Math.min(ROOM.d / 2 - margin, Math.max(-ROOM.d / 2 + margin, z))];
}

// Limites do mundo todo: sala OU quintal (depende de onde o ponto está).
export function clampToWorld(x, z, margin = 0.25) {
  if (x > ROOM.w / 2) return [Math.min(YARD.x1 - 0.3, Math.max(YARD.x0 + 0.15, x)), Math.min(YARD.z1 - 0.3, Math.max(YARD.z0 + 0.3, z))];
  return clampToRoom(x, z, margin);
}

// ---------------------------------------------------------------------------------------------
// Obstáculos (móveis/plantas): o gato NÃO atravessa. Mesmo "mundo único": coordenadas de mundo, em metros.
// Móveis "enterráveis" (caixa de papelão, mala, caminha, tapete) não entram aqui: ele pode entrar neles.
// (Os valores precisam casar com RoomScene/YardScene; o assento da poltrona é acessível só pela frente, entre os braços.)
export const R_GATO = 0.12; // meia-largura do gato + folga
export const OBSTACULOS = [
  { id: "poltrona_costas", t: "aabb", x0: -1.95, x1: -1.72, z0: -1.5, z1: -0.7 },
  { id: "poltrona_braco_fundo", t: "aabb", x0: -1.72, x1: -1.05, z0: -1.46, z1: -1.34 },
  { id: "poltrona_braco_frente", t: "aabb", x0: -1.72, x1: -1.05, z0: -0.86, z1: -0.74 },
  { id: "planta", t: "circ", x: 1.65, z: -1.55, r: 0.17 },
  { id: "caixa_areia", t: "aabb", x0: 1.4, x1: 1.8, z0: 1.5, z1: 1.86 },
  { id: "arranhador", t: "aabb", x0: 1.38, x1: 1.78, z0: 1.05, z1: 1.45 },
  { id: "abajur", t: "circ", x: -1.6, z: -1.72, r: 0.18 },
  { id: "tronco", t: "circ", x: 5.95, z: -1.2, r: 0.17 },
  { id: "banco", t: "aabb", x0: 2.0, x1: 2.4, z0: 1.75, z1: 2.3 }, { id: "banho_passaros", t: "circ", x: 4.0, z: -1.4, r: 0.2 },
  { id: "arbusto_a", t: "circ", x: 2.3, z: -2.1, r: 0.4 }, { id: "arbusto_b", t: "circ", x: 6.4, z: -2.1, r: 0.55 }, { id: "arbusto_c", t: "circ", x: 6.45, z: 1.9, r: 0.5 },
  { id: "vasos", t: "aabb", x0: 2.77, x1: 3.93, z0: -2.43, z1: -2.17 }, // os 3 vasos de flor juntos (sem círculos sobrepostos)
];

const infla = (o, r) => (o.t === "aabb" ? { ...o, x0: o.x0 - r, x1: o.x1 + r, z0: o.z0 - r, z1: o.z1 + r } : { ...o, r: o.r + r });
const dentro = (o, p) => (o.t === "aabb" ? p.x > o.x0 && p.x < o.x1 && p.z > o.z0 && p.z < o.z1 : Math.hypot(p.x - o.x, p.z - o.z) < o.r);
function segBate(o, a, b) { // o segmento a→b atravessa o INTERIOR do obstáculo (já inflado)?
  if (o.t === "circ") {
    const dx = b.x - a.x, dz = b.z - a.z, L2 = dx * dx + dz * dz || 1e-9;
    const t = Math.max(0, Math.min(1, ((o.x - a.x) * dx + (o.z - a.z) * dz) / L2));
    return Math.hypot(a.x + dx * t - o.x, a.z + dz * t - o.z) < o.r - 1e-4;
  }
  let t0 = 0, t1 = 1; const dx = b.x - a.x, dz = b.z - a.z;
  for (const [p, q, lo, hi] of [[a.x, dx, o.x0, o.x1], [a.z, dz, o.z0, o.z1]]) {
    if (Math.abs(q) < 1e-9) { if (p <= lo + 1e-4 || p >= hi - 1e-4) return false; continue; }
    let ta = (lo - p) / q, tb = (hi - p) / q; if (ta > tb) [ta, tb] = [tb, ta];
    t0 = Math.max(t0, ta); t1 = Math.min(t1, tb); if (t0 >= t1 - 1e-4) return false;
  }
  return true;
}

// Restrição física (a cada frame): o gato nunca fica dentro de parede, móvel ou fora do mundo. A parede entre sala e
// quintal só tem passagem na PORTA. Devolve [x, z] válido (o mesmo ponto se já era válido).
export function constrainPos(x, z, m = 0.24) {
  const wx = ROOM.w / 2, noPorta = z > DOOR.z0 + 0.08 && z < DOOR.z1 - 0.08;
  if (!noPorta && Math.abs(x - wx) < m) x = x < wx ? wx - m : wx + m; // parede divisória
  if (x <= wx) { x = Math.max(-wx + m, x); if (!noPorta) x = Math.min(wx - m, x); z = Math.min(ROOM.d / 2 - m, Math.max(-ROOM.d / 2 + m, z)); }
  else { x = Math.min(YARD.x1 - 0.3, x); z = Math.min(YARD.z1 - 0.3, Math.max(YARD.z0 + 0.3, z)); }
  return pushOut(x, z);
}

// Empurra um ponto pra fora dos obstáculos (alvo digitado/tocado dentro de um móvel).
export function pushOut(x, z, r = R_GATO, obst = OBSTACULOS) {
  let p = { x, z };
  for (let it = 0; it < 3; it++) {
    for (const o0 of obst) {
      const o = infla(o0, r); if (!dentro(o, p)) continue;
      if (o.t === "circ") { const d = Math.hypot(p.x - o.x, p.z - o.z), ux = d > 1e-6 ? (p.x - o.x) / d : 1, uz = d > 1e-6 ? (p.z - o.z) / d : 0; p = { x: o.x + ux * (o.r + 0.02), z: o.z + uz * (o.r + 0.02) }; }
      else { const c = [[p.x - o.x0, "x0"], [o.x1 - p.x, "x1"], [p.z - o.z0, "z0"], [o.z1 - p.z, "z1"]].sort((a, b) => a[0] - b[0])[0][1]; p = c === "x0" ? { x: o.x0 - 0.02, z: p.z } : c === "x1" ? { x: o.x1 + 0.02, z: p.z } : c === "z0" ? { x: p.x, z: o.z0 - 0.02 } : { x: p.x, z: o.z1 + 0.02 }; }
    }
  }
  return [p.x, p.z];
}

// Caminho curto de `from` até `to` desviando dos obstáculos (grafo de visibilidade + Dijkstra). Devolve os pontos APÓS `from`.
// `lim` = limites do ambiente da perna (sala ou quintal). Se nada for possível, vai em linha reta.
export function planPath(from, to, { obst = OBSTACULOS, r = R_GATO, lim = null } = {}) {
  const E = obst.map((o) => infla(o, r));
  const livre = (a, b) => E.every((o) => dentro(o, a) || dentro(o, b) || !segBate(o, a, b));
  const L = lim || (ambienteDe(to.x) === "quintal" ? { x0: YARD.x0 + 0.2, x1: YARD.x1 - 0.3, z0: YARD.z0 + 0.3, z1: YARD.z1 - 0.3 } : { x0: -ROOM.w / 2 + 0.15, x1: ROOM.w / 2 - 0.15, z0: -ROOM.d / 2 + 0.15, z1: ROOM.d / 2 - 0.15 });
  if (livre(from, to)) return [{ x: to.x, z: to.z }];
  const nos = [from, to];
  for (const o of E) {
    const pts = o.t === "aabb" ? [[o.x0, o.z0], [o.x1, o.z0], [o.x1, o.z1], [o.x0, o.z1]].map(([x, z]) => ({ x: x + Math.sign(x - (o.x0 + o.x1) / 2) * 0.03, z: z + Math.sign(z - (o.z0 + o.z1) / 2) * 0.03 }))
      : Array.from({ length: 8 }, (_, k) => ({ x: o.x + Math.cos((k * Math.PI) / 4) * (o.r / Math.cos(Math.PI / 8)) * 1.03, z: o.z + Math.sin((k * Math.PI) / 4) * (o.r / Math.cos(Math.PI / 8)) * 1.03 }));
    for (const q of pts) if (q.x > L.x0 && q.x < L.x1 && q.z > L.z0 && q.z < L.z1 && !E.some((e) => dentro(e, q))) nos.push(q);
  }
  const n = nos.length, dist = new Array(n).fill(Infinity), prev = new Array(n).fill(-1), vis = new Array(n).fill(false); dist[0] = 0;
  for (let it = 0; it < n; it++) {
    let u = -1; for (let i = 0; i < n; i++) if (!vis[i] && (u < 0 || dist[i] < dist[u])) u = i;
    if (u < 0 || dist[u] === Infinity) break; vis[u] = true; if (u === 1) break;
    for (let v = 0; v < n; v++) if (!vis[v] && livre(nos[u], nos[v])) { const d = dist[u] + Math.hypot(nos[u].x - nos[v].x, nos[u].z - nos[v].z); if (d < dist[v]) { dist[v] = d; prev[v] = u; } }
  }
  if (prev[1] < 0) return [{ x: to.x, z: to.z }];
  const out = []; for (let i = 1; i >= 0 && i !== 0; i = prev[i]) out.unshift({ x: nos[i].x, z: nos[i].z });
  return out;
}

// Rota completa: passa pela PORTA quando muda de ambiente e desvia dos móveis em cada trecho.
export function routePoints(from, to) {
  const a = ambienteDe(from.x), b = ambienteDe(to.x);
  const dent = { x: DOOR.dentro.x, z: DOOR.zc }, fora = { x: DOOR.fora.x, z: DOOR.zc };
  const passos = a === b ? [to] : b === "quintal" ? [dent, fora, to] : [fora, dent, to];
  const pts = []; let cur = { x: from.x, z: from.z };
  for (const p of passos) { pts.push(...planPath(cur, p)); cur = p; }
  return pts;
}
