// Quintal/varanda do Pedro — primitivas do three + texturas procedurais (nada de assets de terceiros).
// Liga-se à sala pela PORTA da parede direita (ver RoomScene). Tem varanda (deque), gramado, cerca, árvore com sombra,
// vasos de flores, comedouro de passarinhos, pedra, borboletas e passarinhos animados, nuvens, chuva e vento.
import * as THREE from "three";
import { ROOM, YARD, POIS } from "./pois.js";
import { decorarQuintal, makeBorboleta, blob } from "./detalhes.js";

const rnd = (seed) => { let a = seed; return () => (a = (a * 16807) % 2147483647) / 2147483647; };
function canvasTex(w, h, draw, repeat) {
  const c = document.createElement("canvas"); c.width = w; c.height = h; draw(c.getContext("2d"), w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(repeat[0], repeat[1]); }
  t.anisotropy = 4; return t;
}
const grassTexture = () => canvasTex(256, 256, (g, w, h) => {
  const r = rnd(21); g.fillStyle = "#5cb84a"; g.fillRect(0, 0, w, h);
  for (let i = 0; i < 5000; i++) { const t = r(); g.fillStyle = t > 0.6 ? `rgba(150,220,80,${0.25 + r() * 0.3})` : `rgba(40,130,50,${0.2 + r() * 0.3})`; g.fillRect(r() * w, r() * h, 1.5, 3 + r() * 5); }
}, [3, 3]);
const deckTexture = () => canvasTex(256, 256, (g, w, h) => {
  const r = rnd(8); const n = 6, ph = h / n;
  for (let i = 0; i < n; i++) { const t = 150 + r() * 30; g.fillStyle = `rgb(${t},${t - 40},${t - 80})`; g.fillRect(0, i * ph, w, ph); g.fillStyle = "rgba(60,38,20,0.55)"; g.fillRect(0, i * ph, w, 2); for (let k = 0; k < 20; k++) { g.strokeStyle = `rgba(80,50,25,${0.05 + r() * 0.1})`; g.beginPath(); const y = i * ph + r() * ph; g.moveTo(0, y); g.lineTo(w, y + r() * 3 - 1.5); g.stroke(); } }
}, [1, 1.2]);
const std = (color, rough = 0.9, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness: rough, ...extra });

export function buildYard() {
  const root = new THREE.Group(); root.name = "yard";
  const sway = []; // { obj, base, amp, ph } balançam com o vento
  const add = (mesh, { x = 0, y = 0, z = 0, ry = 0, cast = true, receive = true, parent = root } = {}) => { mesh.position.set(x, y, z); mesh.rotation.y = ry; mesh.castShadow = cast; mesh.receiveShadow = receive; parent.add(mesh); return mesh; };
  const box = (w, h, d, mat, o) => add(new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat), { ...o, y: (o?.y ?? 0) + h / 2 });
  const cyl = (rt, rb, h, mat, o, seg = 16) => add(new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg), mat), { ...o, y: (o?.y ?? 0) + h / 2 });
  const W = YARD.x1 - YARD.x0, D = YARD.z1 - YARD.z0, cx = (YARD.x0 + YARD.x1) / 2;

  // ---- gramado
  const grass = new THREE.Mesh(new THREE.PlaneGeometry(W + 2.6, D + 2.2), std(0xffffff, 1, { map: grassTexture() }));
  grass.rotation.x = -Math.PI / 2; grass.position.set(cx + 0.6, -0.002, 0); grass.receiveShadow = true; root.add(grass);
  { const longe = new THREE.Mesh(new THREE.PlaneGeometry(160, 160), new THREE.MeshBasicMaterial({ color: 0x4c9f55, fog: false })); longe.rotation.x = -Math.PI / 2; longe.position.set(cx, -0.05, 0); root.add(longe); root.userData.chaoLonge = longe; }
  // caminho de pedras da porta ao gramado
  const stone = std(0xb9b2a4, 0.95);
  [[3.9, 0.9], [4.35, 0.55], [4.8, 0.2]].forEach(([x, z]) => add(new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.19, 0.03, 12), stone), { x, y: 0.012, z, cast: false }));

  // ---- varanda (deque) junto da porta + degrau
  const deck = box(YARD.x0 + 1.75 - YARD.x0, 0.03, 2.5, std(0xffffff, 0.8, { map: deckTexture() }), { x: YARD.x0 + 0.875, z: 1.1 });
  box(0.35, 0.015, 2.5, std(0xd6b98a, 0.8), { x: YARD.x0 + 1.9, z: 1.1, cast: false });
  // capacho
  box(0.7, 0.012, 0.45, std(0xa8483c, 1), { x: 2.5, y: 0.03, z: 0.7, cast: false });

  // ---- cerca (fundos e direita)
  const wood = std(0xfff0d0, 0.85);
  for (let x = YARD.x0 + 0.1; x <= YARD.x1; x += 0.22) box(0.14, 1.15 + ((x * 7) % 0.1), 0.03, wood, { x, z: YARD.z0 });
  for (let z = YARD.z0; z <= YARD.z1; z += 0.22) box(0.03, 1.15 + ((z * 7) % 0.1), 0.14, wood, { x: YARD.x1, z });
  box(W, 0.05, 0.05, wood, { x: cx, y: 0.3, z: YARD.z0 - 0.02, cast: false }); box(W, 0.05, 0.05, wood, { x: cx, y: 0.8, z: YARD.z0 - 0.02, cast: false });

  // ---- árvore frutífera (sombra) em POIS.arvore: tronco com galhos, copa em vários tufos e frutinhas
  { const t = POIS.arvore, tx = t.x + 0.45, tz = t.z - 0.1, casca = std(0x7a5232, 0.95);
    const tronco = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.17, 1.7, 10), casca); add(tronco, { x: tx, y: 0.85, z: tz });
    [[0.5, 1.35, 0.1, 0.6], [-0.45, 1.5, -0.15, -0.55], [0.1, 1.6, 0.45, 0.2]].forEach(([dx, y, dz, rz]) => { const ramo = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.05, 0.7, 6), casca); ramo.position.set(tx + dx * 0.5, y, tz + dz * 0.5); ramo.rotation.set(dz * 1.2, 0, -rz); ramo.castShadow = true; root.add(ramo); });
    const leaves = new THREE.Group(); leaves.position.set(tx, 1.95, tz); root.add(leaves);
    const verdes = [0x3fae4a, 0x58c24f, 0x2f9a45, 0x6fd45a, 0x49b94f];
    [[0, 0.25, 0, 0.78], [0.6, -0.05, 0.1, 0.58], [-0.55, 0.0, -0.2, 0.62], [0.1, 0.55, 0.4, 0.5], [-0.25, 0.1, 0.6, 0.5], [0.4, 0.35, -0.5, 0.46], [-0.1, 0.62, -0.3, 0.42]].forEach(([x, y, z, r], i) => {
      const m = new THREE.Mesh(new THREE.IcosahedronGeometry(r, 1), std(verdes[i % verdes.length], 0.85)); add(m, { x, y, z, parent: leaves }); });
    const frutas = new THREE.InstancedMesh(new THREE.SphereGeometry(0.045, 8, 6), std(0xe63946, 0.5), 9), fm = new THREE.Matrix4(), rr = rnd(13);
    for (let i = 0; i < 9; i++) { const a = rr() * 6.28, rad = 0.55 + rr() * 0.25; fm.makeTranslation(Math.cos(a) * rad, 0.1 + rr() * 0.5, Math.sin(a) * rad); frutas.setMatrixAt(i, fm); }
    frutas.castShadow = true; leaves.add(frutas);
    sway.push({ obj: leaves, amp: 0.05, ph: 0.3 }); }

  // ---- vasos de flores ao longo da cerca dos fundos
  const potMat = std(0xf2724a, 0.7), flowerCols = [0xffd23f, 0xff4f9a, 0xffffff, 0xa86bff];
  [2.9, 3.35, 3.8].forEach((x, i) => {
    const g = new THREE.Group(); g.position.set(x, 0, -2.3); root.add(g);
    cyl(0.12, 0.09, 0.2, potMat, { parent: g }); cyl(0.105, 0.105, 0.02, std(0x3a2a1f, 1), { y: 0.19, parent: g, cast: false });
    const stems = new THREE.Group(); g.add(stems);
    for (let k = 0; k < 6; k++) { const a = (k / 6) * 6.28, h = 0.28 + (k % 3) * 0.07; const s = cyl(0.006, 0.006, h, std(0x3f8f4a), { x: Math.cos(a) * 0.05, z: Math.sin(a) * 0.05, y: 0.2, parent: stems }, 5); const f = new THREE.Mesh(new THREE.SphereGeometry(0.048, 10, 8), std(flowerCols[(i + k) % 4], 0.6)); f.position.set(Math.cos(a) * 0.05, 0.2 + h, Math.sin(a) * 0.05); f.castShadow = true; stems.add(f); }
    sway.push({ obj: stems, amp: 0.1, ph: i });
  });
  // arbustos
  [[2.3, -2.1, 0.4], [6.4, -2.1, 0.55], [6.45, 1.9, 0.5]].forEach(([x, z, r], i) => add(new THREE.Mesh(new THREE.SphereGeometry(r, 12, 9), std(0x468c3d, 1)), { x, y: r * 0.7, z }));
  // pedra de sol
  { const p = POIS.pedra; const m = new THREE.Mesh(new THREE.SphereGeometry(0.34, 12, 8), std(0x9a9a98, 0.95)); m.scale.set(1.2, 0.35, 0.95); add(m, { x: p.x, y: 0.1, z: p.z }); }

  // ---- comedouro de passarinhos
  const feederPos = new THREE.Vector3(POIS.comedouro.x, 0, POIS.comedouro.z - 0.15);
  cyl(0.025, 0.025, 1.0, std(0x6b4a2f), { x: feederPos.x, z: feederPos.z }, 8);
  box(0.34, 0.03, 0.26, std(0xb98a52), { x: feederPos.x, y: 1.0, z: feederPos.z });
  box(0.44, 0.03, 0.34, std(0xa8483c), { x: feederPos.x, y: 1.28, z: feederPos.z, ry: 0 });
  [[-0.15, -0.11], [0.15, -0.11], [-0.15, 0.11], [0.15, 0.11]].forEach(([dx, dz]) => cyl(0.006, 0.006, 0.26, std(0x6b4a2f), { x: feederPos.x + dx, y: 1.02, z: feederPos.z + dz }, 4));
  root.userData.feederTop = new THREE.Vector3(feederPos.x, 1.05, feederPos.z);

  // ---- borboletas (asas com formato, nervuras e borda; ver detalhes.js)
  const butterflies = [];
  ["monarca", "azul", "limao", "rosa"].forEach((nome, i) => {
    const g = makeBorboleta(nome, 1.15); root.add(g);
    butterflies.push({ g, ph: i * 1.7, cx: 3.9 + i * 0.6, cz: 0.6 + (i - 1.5) * 0.7, r: 0.7 + i * 0.2, h: 0.45 + i * 0.15, sp: 0.45 + i * 0.1 });
  });

  // ---- passarinhos (pousam no comedouro, na cerca e na árvore; saem voando de vez em quando)
  const perches = [root.userData.feederTop.clone().add(new THREE.Vector3(0.1, 0.03, 0)), new THREE.Vector3(5.0, 1.2, YARD.z0), new THREE.Vector3(6.2, 1.2, YARD.z0), new THREE.Vector3(POIS.arvore.x + 0.2, 2.6, POIS.arvore.z + 0.2), new THREE.Vector3(YARD.x1, 1.2, -0.5)];
  const birds = [0, 1].map((k) => {
    const g = new THREE.Group(); const col = k ? 0x6a7fa8 : 0xa8673a;
    const body = new THREE.Mesh(new THREE.SphereGeometry(0.05, 10, 8), std(col, 0.8)); body.scale.set(1, 0.9, 1.4);
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.03, 8, 6), std(col, 0.8)); head.position.set(0, 0.04, 0.06);
    const beak = new THREE.Mesh(new THREE.ConeGeometry(0.01, 0.03, 5), std(0xf0a82a)); beak.rotation.x = Math.PI / 2; beak.position.set(0, 0.04, 0.095);
    const tail = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.01, 0.07), std(col * 0.7 | 0)); tail.position.set(0, 0.0, -0.1);
    g.add(body, head, beak, tail); g.traverse((o) => { if (o.isMesh) o.castShadow = true; }); root.add(g);
    return { g, from: perches[k].clone(), to: perches[k].clone(), t: 1, wait: 3 + k * 4, idx: k };
  });

  // ---- nuvens e chuva
  const clouds = new THREE.Group(); root.add(clouds);
  const cloudMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.9, fog: false });
  for (let i = 0; i < 7; i++) { const c = new THREE.Group(); for (let k = 0; k < 4; k++) { const s = new THREE.Mesh(new THREE.SphereGeometry(0.9 + k * 0.15, 10, 8), cloudMat); s.scale.set(1.6, 0.6, 0.9); s.position.set(k * 0.9 - 1.3, (k % 2) * 0.15, 0); c.add(s); } c.position.set(-6 + i * 3.4, 4.2 + (i % 3) * 0.6, -9 - (i % 2) * 2); clouds.add(c); }
  const N = 700, rainPos = new Float32Array(N * 3), rr = rnd(77);
  for (let i = 0; i < N; i++) { rainPos[i * 3] = -3 + rr() * 11; rainPos[i * 3 + 1] = rr() * 4.5; rainPos[i * 3 + 2] = -4 + rr() * 8; }
  const rainGeo = new THREE.BufferGeometry(); rainGeo.setAttribute("position", new THREE.BufferAttribute(rainPos, 3));
  const rain = new THREE.Points(rainGeo, new THREE.PointsMaterial({ color: 0xbfd7ee, size: 0.035, transparent: true, opacity: 0.0, depthWrite: false, fog: false }));
  rain.frustumCulled = false; rain.visible = false; root.add(rain);

  let t = 0;
  const state = { vento: 0.15, chuva: false };
  root.userData.butterflyPositions = () => butterflies.map((b) => b.g.position.clone());
  root.userData.setWeather = (w) => {
    const tipo = w?.tipo || "sol", f = w?.forca ?? 0.6;
    state.vento = tipo === "vento" ? 0.9 + 0.5 * f : 0.12 + 0.1 * f; state.chuva = tipo === "chuva";
    rain.visible = state.chuva; rain.material.opacity = state.chuva ? 0.35 + 0.35 * f : 0;
    cloudMat.color.setHex(tipo === "chuva" ? 0x6c7684 : tipo === "nublado" ? 0xb9bfc8 : 0xffffff); cloudMat.opacity = tipo === "sol" ? 0.75 : tipo === "vento" ? 0.85 : 0.95;
    clouds.children.forEach((c, i) => { c.visible = tipo === "sol" ? i % 3 === 0 : tipo === "vento" ? i % 2 === 0 : true; });
    state.tipo = tipo;
  };
  root.userData.update = (dt, { reduced = false } = {}) => {
    t += dt; const k = reduced ? 0.4 : 1;
    for (const s of sway) { s.obj.rotation.z = Math.sin(t * (1.2 + state.vento * 2) + s.ph) * s.amp * (0.4 + state.vento * 1.6) * k; s.obj.rotation.x = Math.cos(t * 0.9 + s.ph) * s.amp * 0.5 * state.vento * k; }
    for (const b of butterflies) {
      const a = t * b.sp + b.ph; b.g.position.set(b.cx + Math.cos(a) * b.r, b.h + Math.sin(a * 2.3) * 0.12, b.cz + Math.sin(a * 1.3) * b.r * 0.8);
      b.g.rotation.y = -a + Math.PI; b.g.rotation.z = Math.sin(a * 1.3) * 0.25; b.g.userData.batida(t + b.ph, 1);
      b.g.visible = state.tipo !== "chuva";
    }
    for (const b of birds) { // máquina de estados simples: pousa -> espera -> voa pra outro poleiro
      if (state.tipo === "chuva") { b.g.visible = false; continue; }
      b.g.visible = true;
      if (b.t < 1) { b.t = Math.min(1, b.t + dt / 0.9); const u = b.t; b.g.position.lerpVectors(b.from, b.to, u); b.g.position.y += Math.sin(u * Math.PI) * 0.35; b.g.lookAt(b.to.x, b.g.position.y, b.to.z); }
      else { b.wait -= dt; b.g.position.copy(b.to); b.g.rotation.x = Math.sin(t * 3 + b.idx) * 0.05; if (b.wait <= 0) { b.from.copy(b.to); b.to.copy(perches[(Math.random() * perches.length) | 0]); b.t = 0; b.wait = 5 + Math.random() * 9; } }
    }
    clouds.children.forEach((c, i) => { c.position.x += dt * (0.12 + state.vento * 0.5) * (1 + (i % 3) * 0.2); if (c.position.x > 14) c.position.x = -9; });
    if (rain.visible) { const p = rainGeo.attributes.position.array; for (let i = 0; i < N; i++) { p[i * 3 + 1] -= dt * 5.5; p[i * 3] -= dt * state.vento * 0.8; if (p[i * 3 + 1] < 0) { p[i * 3 + 1] = 4.5; } } rainGeo.attributes.position.needsUpdate = true; }
  };
  decorarQuintal(root, { add, box, cyl }); // grama em lâminas, flores, revestimento da casa, banco, banho de passarinhos
  root.userData.setWeather({ tipo: "sol", forca: 0.6 });
  return root;
}
