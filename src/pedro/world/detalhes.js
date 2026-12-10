// Detalhes gráficos do mundo do Pedro (PR B): paisagem lá fora, céu em degradê, borboletas de verdade, quadros, prateleira
// com livros, planta folhosa, lambris, sombras de contato; no quintal: grama em lâminas, flores, árvore frutífera, banco,
// banho de passarinhos, revestimento da casa. Tudo modelado aqui (three.js) + texturas procedurais — zero assets de terceiros.
import * as THREE from "three";
import { ROOM, YARD, DOOR } from "./pois.js";

export const rnd = (seed) => { let a = seed; return () => (a = (a * 16807) % 2147483647) / 2147483647; };
export function canvasTex(w, h, draw, { repeat = null, srgb = true } = {}) {
  const c = document.createElement("canvas"); c.width = w; c.height = h; draw(c.getContext("2d"), w, h);
  const t = new THREE.CanvasTexture(c); if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(repeat[0], repeat[1]); }
  t.anisotropy = 4; return t;
}
const std = (color, rough = 0.85, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: 0, ...extra });

// ---------------------------------------------------------------------------------------------
// Céu: cúpula com degradê (zênite -> horizonte), cores trocadas a cada mudança de luz (hora/clima)
export function buildCeu() {
  const geo = new THREE.SphereGeometry(70, 24, 16), n = geo.attributes.position.count;
  geo.setAttribute("color", new THREE.BufferAttribute(new Float32Array(n * 3), 3));
  const mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, fog: false, depthWrite: false }));
  mesh.renderOrder = -10; mesh.frustumCulled = false; mesh.position.set(2, 0, 0);
  const top = new THREE.Color(), hor = new THREE.Color(), c = new THREE.Color();
  mesh.userData.setCores = (topHex, horHex) => {
    top.setHex(topHex); hor.setHex(horHex);
    const p = geo.attributes.position, col = geo.attributes.color;
    for (let i = 0; i < n; i++) { const y = p.getY(i) / 70; const t = Math.pow(Math.min(1, Math.max(0, y)), 0.55); c.copy(hor).lerp(top, t); if (y < 0) c.copy(hor).multiplyScalar(0.8); col.setXYZ(i, c.r, c.g, c.b); }
    col.needsUpdate = true;
  };
  mesh.userData.setCores(0x7ec8ff, 0xdff3ff);
  return mesh;
}

// Paisagem distante (colinas, mata, casinhas) pintada num plano atrás da janela/cerca. `setLuz(f)` escurece à noite.
export function buildPaisagem() {
  const tex = canvasTex(2048, 512, (g, w, h) => {
    const r = rnd(41);
    const hill = (y0, amp, col, seed, fade) => { const rr = rnd(seed); g.fillStyle = col; g.beginPath(); g.moveTo(0, h); for (let x = 0; x <= w; x += 8) { const y = y0 + Math.sin(x * 0.004 + seed) * amp + Math.sin(x * 0.011 + seed * 2) * amp * 0.4; g.lineTo(x, y); } g.lineTo(w, h); g.closePath(); g.fill(); void rr; void fade; };
    hill(300, 40, "#9cc7a8", 1); hill(340, 35, "#7fb98c", 2); hill(385, 28, "#5fa56b", 3);
    // mata: copas arredondadas
    for (let i = 0; i < 90; i++) { const x = r() * w, y = 395 + r() * 40, rad = 18 + r() * 24; g.fillStyle = `hsl(${105 + r() * 30},${38 + r() * 18}%,${24 + r() * 14}%)`; g.beginPath(); g.arc(x, y, rad, 0, 7); g.fill(); g.fillStyle = `hsla(${95 + r() * 25},55%,45%,0.5)`; g.beginPath(); g.arc(x - rad * 0.25, y - rad * 0.3, rad * 0.55, 0, 7); g.fill(); }
    // casinhas distantes
    [[300, 372], [980, 366], [1620, 376]].forEach(([x, y]) => { g.fillStyle = "#f2e6d0"; g.fillRect(x, y, 34, 22); g.fillStyle = "#c8553d"; g.beginPath(); g.moveTo(x - 4, y); g.lineTo(x + 17, y - 14); g.lineTo(x + 38, y); g.fill(); });
    g.fillStyle = "#4a8a58"; g.fillRect(0, 440, w, 72);
  });
  const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, fog: false, depthWrite: false });
  const m = new THREE.Mesh(new THREE.PlaneGeometry(48, 12), mat); m.position.set(2, 2.6, -9); m.renderOrder = -5;
  m.userData.setLuz = (f) => mat.color.setScalar(Math.max(0.06, Math.min(1, f)));
  return m;
}

// ---------------------------------------------------------------------------------------------
// Borboleta de verdade: 2 pares de asas com formato (anterior grande / posterior com "cauda"), nervuras, borda escura com
// pintinhas, corpo com tórax/abdômen/cabeça e antenas. `batida(t)` bate as asas em torno do eixo do corpo (+z = frente).
const PALETAS = {
  monarca: { base: "#f08a1c", borda: "#1a120c", veia: "#2a1a0e", pinta: "#fff6e0", ponta: "#ffb347" },
  azul: { base: "#2f7fe0", borda: "#0c1a3a", veia: "#12306a", pinta: "#d8ecff", ponta: "#7fc4ff" },
  limao: { base: "#f6e24a", borda: "#2a2410", veia: "#3a3010", pinta: "#fffbe0", ponta: "#fff08a" },
  rosa: { base: "#f278b5", borda: "#3a1030", veia: "#7a2060", pinta: "#ffe4f2", ponta: "#ffb0d8" },
};
function texturaAsa(p) {
  return canvasTex(256, 256, (g, w, h) => {
    const gr = g.createRadialGradient(0, h / 2, 10, w * 0.35, h / 2, w * 0.95); gr.addColorStop(0, p.ponta); gr.addColorStop(0.55, p.base); gr.addColorStop(1, p.base);
    g.fillStyle = gr; g.fillRect(0, 0, w, h);
    g.strokeStyle = p.veia; g.lineWidth = 3; g.lineCap = "round";
    for (let k = -4; k <= 4; k++) { g.beginPath(); g.moveTo(8, h / 2 + k * 3); g.quadraticCurveTo(w * 0.5, h / 2 + k * 26, w - 20, h / 2 + k * 46); g.stroke(); }
    g.strokeStyle = p.borda; g.lineWidth = 34; g.strokeRect(-20, -20, w + 12, h + 40);
    g.fillStyle = p.borda; g.fillRect(w - 56, 0, 56, h);
    g.fillStyle = p.pinta; for (let i = 0; i < 9; i++) { g.beginPath(); g.arc(w - 26 - (i % 2) * 9, 16 + i * 27, 4.5 - (i % 2), 0, 7); g.fill(); }
  });
}
function geoAsa(tipo) {
  const s = new THREE.Shape(); // x: pra fora do corpo, y: pra frente (será deitada no plano XZ)
  if (tipo === "frente") { s.moveTo(0, -0.004); s.bezierCurveTo(0.03, 0.05, 0.085, 0.085, 0.135, 0.07); s.bezierCurveTo(0.15, 0.04, 0.13, 0.0, 0.1, -0.012); s.bezierCurveTo(0.06, -0.02, 0.02, -0.014, 0, -0.004); }
  else { s.moveTo(0, -0.008); s.bezierCurveTo(0.05, -0.002, 0.1, -0.012, 0.108, -0.045); s.bezierCurveTo(0.112, -0.085, 0.095, -0.115, 0.07, -0.11); s.bezierCurveTo(0.045, -0.1, 0.02, -0.06, 0, -0.03); }
  const g = new THREE.ShapeGeometry(s, 12), pos = g.attributes.position, uv = g.attributes.uv;
  for (let i = 0; i < pos.count; i++) uv.setXY(i, pos.getX(i) / 0.15, (pos.getY(i) + 0.12) / 0.22);
  g.rotateX(Math.PI / 2); return g;
}
export function makeBorboleta(nome = "monarca", escala = 1) {
  const p = PALETAS[nome] || PALETAS.monarca, tex = texturaAsa(p);
  const mat = new THREE.MeshBasicMaterial({ map: tex, side: THREE.DoubleSide });
  const g = new THREE.Group(), gf = geoAsa("frente"), gh = geoAsa("tras");
  const asa = (lado) => { const piv = new THREE.Group(); piv.position.x = lado * 0.008; const a = new THREE.Mesh(gf, mat), b = new THREE.Mesh(gh, mat); a.scale.x = b.scale.x = lado; piv.add(a, b); return piv; };
  const dir = asa(1), esq = asa(-1); g.add(dir, esq);
  const corpo = new THREE.MeshBasicMaterial({ color: 0x2a1c12 });
  const torax = new THREE.Mesh(new THREE.SphereGeometry(0.011, 8, 6), corpo); torax.scale.set(1, 1, 1.5); torax.position.z = 0.012;
  const abd = new THREE.Mesh(new THREE.CapsuleGeometry(0.0065, 0.05, 4, 6), corpo); abd.rotation.x = Math.PI / 2; abd.position.z = -0.032;
  const cab = new THREE.Mesh(new THREE.SphereGeometry(0.0075, 8, 6), corpo); cab.position.z = 0.03;
  g.add(torax, abd, cab);
  [1, -1].forEach((l) => { const a = new THREE.Mesh(new THREE.CylinderGeometry(0.0008, 0.0008, 0.034, 4), corpo); a.position.set(l * 0.008, 0.008, 0.05); a.rotation.set(1.0, 0, -l * 0.5); g.add(a); const b = new THREE.Mesh(new THREE.SphereGeometry(0.0024, 6, 4), corpo); b.position.set(l * 0.0145, 0.022, 0.064); g.add(b); });
  g.scale.setScalar(escala);
  g.userData.batida = (t, vel = 1) => { const f = 0.15 + Math.abs(Math.sin(t * 15 * vel)) * 1.15; dir.rotation.z = f; esq.rotation.z = -f; };
  return g;
}

// ---------------------------------------------------------------------------------------------
// Sombra de contato (blob): escurece o chão sob móveis/vasos e "assenta" os objetos
let _blobTex = null;
function blobTex() {
  return (_blobTex ||= canvasTex(128, 128, (g, w, h) => { const gr = g.createRadialGradient(w / 2, h / 2, 4, w / 2, h / 2, w / 2); gr.addColorStop(0, "rgba(30,18,8,0.55)"); gr.addColorStop(0.6, "rgba(30,18,8,0.22)"); gr.addColorStop(1, "rgba(30,18,8,0)"); g.fillStyle = gr; g.fillRect(0, 0, w, h); }));
}
export function blob(parent, x, z, rx, rz, op = 1) {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(rx * 2, rz * 2), new THREE.MeshBasicMaterial({ map: blobTex(), transparent: true, opacity: op, depthWrite: false, fog: false }));
  m.rotation.x = -Math.PI / 2; m.position.set(x, 0.006, z); m.renderOrder = -1; parent.add(m); return m;
}

// ---------------------------------------------------------------------------------------------
// Decoração da sala: lambris coloridos, quadros, prateleira com livros, planta folhosa, almofada
export function decorarSala(root) {
  const W = ROOM.w, D = ROOM.d;
  const add = (mesh, x, y, z, ry = 0, cast = true) => { mesh.position.set(x, y, z); mesh.rotation.y = ry; mesh.castShadow = cast; mesh.receiveShadow = true; root.add(mesh); return mesh; };
  const box = (w, h, d, mat, x, y, z, ry, cast) => add(new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat), x, y + h / 2, z, ry, cast);

  // lambri verde-sálvia com friso (fundos, esquerda, direita sem a porta)
  const lamb = std(0xffffff, 0.8, { map: canvasTex(256, 256, (g, w, h) => { g.fillStyle = "#74c4aa"; g.fillRect(0, 0, w, h); g.fillStyle = "rgba(0,0,0,0.12)"; for (let x = 0; x < w; x += 64) g.fillRect(x, 0, 2, h); g.fillStyle = "rgba(255,255,255,0.14)"; for (let x = 2; x < w; x += 64) g.fillRect(x, 0, 2, h); }, { repeat: [6, 1] }) });
  const friso = std(0xfff4dc, 0.6), HL = 0.72;
  box(W, HL, 0.02, lamb, 0, 0, -D / 2 + 0.012, 0, false); box(W, 0.035, 0.04, friso, 0, HL, -D / 2 + 0.02, 0, false);
  box(0.02, HL, D, lamb, -W / 2 + 0.012, 0, 0, 0, false); box(0.04, 0.035, D, friso, -W / 2 + 0.02, HL, 0, 0, false);
  { const a = DOOR.z0 + D / 2, b = D / 2 - DOOR.z1;
    box(0.02, HL, a, lamb, W / 2 - 0.012, 0, -D / 2 + a / 2, 0, false); box(0.04, 0.035, a, friso, W / 2 - 0.02, HL, -D / 2 + a / 2, 0, false);
    box(0.02, HL, b, lamb, W / 2 - 0.012, 0, DOOR.z1 + b / 2, 0, false); box(0.04, 0.035, b, friso, W / 2 - 0.02, HL, DOOR.z1 + b / 2, 0, false); }

  // quadros coloridos (fundos, em cima da poltrona)
  const quadro = (cx, cy, w, h, ry, x, y, z, desenho) => {
    const moldura = std(0x8a5a2b, 0.5), t = canvasTex(256, Math.round(256 * h / w), desenho);
    box(w + 0.05, h + 0.05, 0.03, moldura, x, y - h / 2 - 0.025, z, ry); const tela = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: t })); tela.position.set(x + (ry ? 0.017 * Math.sign(ry) : 0), y, z + (ry ? 0 : 0.017)); tela.rotation.y = ry; root.add(tela);
  };
  quadro(0, 0, 0.5, 0.36, 0, -1.35, 1.55, -D / 2 + 0.03, (g, w, h) => { const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, "#ffd36b"); gr.addColorStop(1, "#ff8a5c"); g.fillStyle = gr; g.fillRect(0, 0, w, h); g.fillStyle = "#fff3c4"; g.beginPath(); g.arc(w * 0.7, h * 0.35, h * 0.16, 0, 7); g.fill(); g.fillStyle = "#3a8f6a"; g.beginPath(); g.moveTo(0, h); g.lineTo(w * 0.35, h * 0.5); g.lineTo(w * 0.7, h); g.fill(); g.fillStyle = "#2a6f55"; g.beginPath(); g.moveTo(w * 0.4, h); g.lineTo(w * 0.75, h * 0.58); g.lineTo(w, h); g.fill(); });
  quadro(0, 0, 0.3, 0.38, 0, 1.25, 1.4, -D / 2 + 0.03, (g, w, h) => { g.fillStyle = "#e9f5ff"; g.fillRect(0, 0, w, h); g.fillStyle = "#f0872a"; g.beginPath(); g.ellipse(w / 2, h * 0.62, w * 0.28, h * 0.22, 0, 0, 7); g.fill(); g.beginPath(); g.arc(w / 2, h * 0.38, w * 0.2, 0, 7); g.fill(); g.beginPath(); g.moveTo(w * 0.34, h * 0.28); g.lineTo(w * 0.38, h * 0.12); g.lineTo(w * 0.47, h * 0.24); g.fill(); g.beginPath(); g.moveTo(w * 0.66, h * 0.28); g.lineTo(w * 0.62, h * 0.12); g.lineTo(w * 0.53, h * 0.24); g.fill(); g.fillStyle = "#fff"; g.beginPath(); g.ellipse(w / 2, h * 0.44, w * 0.09, h * 0.06, 0, 0, 7); g.fill(); g.fillStyle = "#3a2a1a"; g.beginPath(); g.arc(w * 0.43, h * 0.35, 4, 0, 7); g.arc(w * 0.57, h * 0.35, 4, 0, 7); g.fill(); });

  // prateleira na parede direita (acima da mesa) com livros coloridos e um vasinho
  { const x = W / 2 - 0.1, z = -0.75, wood = std(0xc98a4a, 0.6);
    box(0.2, 0.035, 1.1, wood, x, 1.45, z, 0); box(0.04, 0.12, 0.04, wood, x + 0.02, 1.35, z - 0.45, 0, false); box(0.04, 0.12, 0.04, wood, x + 0.02, 1.35, z + 0.45, 0, false);
    const r = rnd(9), cores = [0xe4572e, 0x29a8a0, 0xffc857, 0x9b5de5, 0x3a86ff, 0xf15bb5, 0x2ec27e]; let zz = z - 0.5;
    for (let i = 0; i < 9 && zz < z + 0.2; i++) { const bw = 0.035 + r() * 0.03, bh = 0.18 + r() * 0.09; box(0.14, bh, bw, std(cores[i % cores.length], 0.7), x, 1.4675, zz + bw / 2, 0); zz += bw + 0.004; }
    const vaso = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.035, 0.08, 12), std(0xf2e2c0, 0.6)); add(vaso, x, 1.5, z + 0.38); const folhas = new THREE.Mesh(new THREE.SphereGeometry(0.07, 10, 8), std(0x3fae5a, 0.8)); folhas.scale.set(1, 0.8, 1); add(folhas, x, 1.6, z + 0.38); }

  // planta folhosa grande (substitui o "balde": folhas largas de verdade) em (1.65, -1.55)
  { const g = new THREE.Group(); g.position.set(W / 2 - 0.3, 0, -1.55); root.add(g);
    const vaso = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.1, 0.27, 20), std(0x2a9d8f, 0.5)); vaso.position.y = 0.135; vaso.castShadow = vaso.receiveShadow = true; g.add(vaso);
    const aro = new THREE.Mesh(new THREE.TorusGeometry(0.15, 0.015, 8, 24), std(0xf4a261, 0.5)); aro.rotation.x = Math.PI / 2; aro.position.y = 0.26; g.add(aro);
    const terra = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.02, 16), std(0x3a2418, 1)); terra.position.y = 0.25; g.add(terra);
    const tronco = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.018, 0.5, 6), std(0x6b4a2f, 0.9)); tronco.position.y = 0.5; tronco.castShadow = true; g.add(tronco);
    const folha = canvasTex(128, 192, (c, w, h) => { const gr = c.createLinearGradient(0, 0, w, 0); gr.addColorStop(0, "#2f9e4f"); gr.addColorStop(0.5, "#46c26a"); gr.addColorStop(1, "#2f9e4f"); c.fillStyle = gr; c.beginPath(); c.moveTo(w / 2, 4); c.bezierCurveTo(w + 6, h * 0.3, w * 0.9, h * 0.85, w / 2, h - 2); c.bezierCurveTo(w * 0.1, h * 0.85, -6, h * 0.3, w / 2, 4); c.fill(); c.strokeStyle = "rgba(255,255,255,0.45)"; c.lineWidth = 3; c.beginPath(); c.moveTo(w / 2, 8); c.lineTo(w / 2, h - 8); c.stroke(); c.lineWidth = 1.5; for (let i = 1; i < 6; i++) { c.beginPath(); c.moveTo(w / 2, h * i / 7 + 10); c.lineTo(w * 0.85, h * i / 7 - 8); c.moveTo(w / 2, h * i / 7 + 10); c.lineTo(w * 0.15, h * i / 7 - 8); c.stroke(); } });
    const fm = new THREE.MeshStandardMaterial({ map: folha, roughness: 0.55, side: THREE.DoubleSide, alphaTest: 0.4, transparent: false });
    const r = rnd(33);
    for (let i = 0; i < 16; i++) { const a = (i / 16) * Math.PI * 2 + r() * 0.4, y = 0.42 + r() * 0.42, m = new THREE.Mesh(new THREE.PlaneGeometry(0.16 + r() * 0.06, 0.24 + r() * 0.08), fm); m.position.set(Math.cos(a) * 0.1, y, Math.sin(a) * 0.1); m.rotation.set(-0.5 - r() * 0.5, -a + Math.PI / 2, 0, "YXZ"); m.castShadow = true; g.add(m); }
    blob(root, g.position.x, g.position.z, 0.28, 0.28, 0.9); }

  // almofada mostarda encostada no fundo do assento da poltrona
  { const m = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.3, 0.3), std(0xf0b429, 0.9)); m.rotation.z = -0.25; add(m, -1.64, 0.55, -1.1); }

  // sombras de contato sob os móveis
  blob(root, -1.4, -1.1, 0.55, 0.62, 0.9); blob(root, -1.48, -0.15, 0.4, 0.42, 0.8); blob(root, -1.25, 1.55, 0.5, 0.36, 0.8); blob(root, 1.58, 1.25, 0.32, 0.32, 0.8); blob(root, 1.6, 1.68, 0.3, 0.28, 0.7);
  blob(root, 0.7, -1.4, 0.16, 0.16, 0.8); blob(root, 1.05, -1.4, 0.16, 0.16, 0.8); blob(root, -1.6, -1.72, 0.2, 0.2, 0.8);
}

// ---------------------------------------------------------------------------------------------
// Decoração do quintal: grama em lâminas (cor variada), flores no chão, revestimento da casa, banco, banho de passarinhos
export function decorarQuintal(root, { add, box, cyl }) {
  const W = YARD.x1 - YARD.x0;
  // lâminas de grama: instanciadas, cor por instância, dobradas
  { const geo = new THREE.ConeGeometry(0.0075, 0.085, 3); geo.translate(0, 0.0425, 0);
    const N = 3800, im = new THREE.InstancedMesh(geo, new THREE.MeshStandardMaterial({ roughness: 0.9, side: THREE.DoubleSide }), N); const r = rnd(71), m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), c = new THREE.Color();
    for (let i = 0; i < N; i++) {
      const x = YARD.x0 + 1.0 + r() * (W - 1.2), z = YARD.z0 + 0.15 + r() * (YARD.z1 - YARD.z0 - 0.3);
      if (x < 3.75 && z > -0.2 && z < 2.4) { im.setMatrixAt(i, m.makeScale(0, 0, 0)); im.setColorAt(i, c.setHex(0x3a8f3a)); continue; } // não nasce grama no deque
      e.set((r() - 0.5) * 0.7, r() * 6.28, (r() - 0.5) * 0.7); q.setFromEuler(e); m.compose(new THREE.Vector3(x, 0, z), q, new THREE.Vector3(1, 0.5 + r() * 0.9, 1)); im.setMatrixAt(i, m);
      c.setHSL(0.24 + r() * 0.09, 0.62 + r() * 0.2, 0.28 + r() * 0.2); im.setColorAt(i, c);
    }
    im.receiveShadow = false; im.castShadow = false; root.add(im); }
  // florzinhas espalhadas (brancas, amarelas, rosas)
  { const geo = new THREE.SphereGeometry(0.02, 6, 5), N = 170, im = new THREE.InstancedMesh(geo, new THREE.MeshBasicMaterial({}), N), r = rnd(5), m = new THREE.Matrix4(), c = new THREE.Color(), pal = [0xffffff, 0xffe066, 0xff8fb8, 0xc59bff];
    for (let i = 0; i < N; i++) { let x = YARD.x0 + 1.0 + r() * (W - 1.3), z = YARD.z0 + 0.2 + r() * (YARD.z1 - YARD.z0 - 0.4); if (x < 3.8 && z > -0.2 && z < 2.45) x += 1.9; m.makeTranslation(x, 0.05 + r() * 0.025, z); im.setMatrixAt(i, m); c.setHex(pal[(r() * pal.length) | 0]); im.setColorAt(i, c); }
    root.add(im); }
  // revestimento (madeira azul-clara) na face externa da casa, em volta da porta
  { const tex = canvasTex(256, 256, (g, w, h) => { g.fillStyle = "#8fc7e8"; g.fillRect(0, 0, w, h); for (let y = 0; y < h; y += 32) { g.fillStyle = "rgba(0,0,0,0.18)"; g.fillRect(0, y, w, 3); g.fillStyle = "rgba(255,255,255,0.18)"; g.fillRect(0, y + 3, w, 2); } }, { repeat: [2, 2] });
    const mat = std(0xffffff, 0.8, { map: tex }), x = ROOM.w / 2 + 0.125;
    const painel = (z0, z1, y0, y1) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(z1 - z0, y1 - y0), mat); m.rotation.y = Math.PI / 2; m.position.set(x, (y0 + y1) / 2, (z0 + z1) / 2); m.receiveShadow = true; root.add(m); };
    painel(-1.95, DOOR.z0, 0, ROOM.h); painel(DOOR.z1, 1.95, 0, ROOM.h); painel(DOOR.z0, DOOR.z1, DOOR.h, ROOM.h); }
  // banco de madeira na varanda (obstáculo em pois.js: x 2.0..2.4, z 1.75..2.3)
  { const wd = std(0xd9953f, 0.6), g = new THREE.Group(); g.position.set(2.2, 0.03, 2.02); root.add(g);
    const b = (w, h, d, x, y, z) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), wd); m.position.set(x, y + h / 2, z); m.castShadow = m.receiveShadow = true; g.add(m); };
    b(0.36, 0.04, 0.5, 0, 0.3, 0); b(0.04, 0.3, 0.5, 0.15, 0.32, 0); b(0.04, 0.04, 0.5, -0.12, 0.62, 0); b(0.04, 0.04, 0.5, 0.1, 0.62, 0);
    [[-0.15, -0.21], [0.15, -0.21], [-0.15, 0.21], [0.15, 0.21]].forEach(([x, z]) => b(0.04, 0.3, 0.04, x, 0, z));
    const almo = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.07, 0.34), std(0xe4572e, 0.9)); almo.position.set(-0.02, 0.37, 0); almo.castShadow = true; g.add(almo); }
  // banho de passarinhos (obstáculo em pois.js: circ r 0.2 em (4.0, -1.4))
  { const g = new THREE.Group(); g.position.set(4.0, 0, -1.4); root.add(g); const pedra = std(0xb8b2a6, 0.9);
    const haste = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.08, 0.5, 10), pedra); haste.position.y = 0.25; haste.castShadow = true; g.add(haste);
    const bacia = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.12, 0.08, 20), pedra); bacia.position.y = 0.54; bacia.castShadow = true; g.add(bacia);
    const agua = new THREE.Mesh(new THREE.CylinderGeometry(0.19, 0.19, 0.01, 20), new THREE.MeshStandardMaterial({ color: 0x5fc4ee, roughness: 0.05, metalness: 0.1, transparent: true, opacity: 0.85 })); agua.position.y = 0.585; g.add(agua); }
  // sombras de contato
  blob(root, 4.0, -1.4, 0.3, 0.3, 0.8); blob(root, 2.2, 2.02, 0.35, 0.4, 0.8); blob(root, 5.95, -1.2, 0.5, 0.5, 0.9); blob(root, 4.5, -2.05, 0.15, 0.15, 0.7);
  [2.9, 3.35, 3.8].forEach((x) => blob(root, x, -2.3, 0.17, 0.17, 0.8));
  void add; void box; void cyl;
}
