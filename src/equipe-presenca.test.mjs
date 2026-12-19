import assert from "node:assert/strict";
import { eqPresenca } from "./equipe-lib.js";

const now = Date.UTC(2026, 11, 19, 16, 0, 0);
const min = 60000;
const by = (r, id) => r.find((x) => x.id === id);

// sem nada: todos ausentes, mas os 6 existem
let r = eqPresenca({ chat: [], fluxos: [], nodes: [], now });
assert.deepEqual(r.map((x) => x.id), ["claude", "chatgpt", "muse", "toqi", "jarbas", "gustavo"]);
assert.ok(r.every((x) => x.estado === "ausente" && x.fala === null));

const chat = [
  { id: "m1", author: "Gustavo", text: "Bom dia time", ts: now - 30 * 1000 },
  { id: "m2", author: "Claude", text: "Subi o doc", ts: now - 5 * min },
  { id: "m3", author: "TOQI", text: "oi", ts: now - 2 * 3600 * 1000 },
];
const fluxos = [{ id: "jarbas", fazendo: "briefing da manhã", updated: now - 40 * min, updatedBy: "Jarbas" }];
const nodes = [{ id: "d1", author: "ChatGPT", created: now - 3600 * 1000, kind: "text" }, { id: "d2", author: "Muse", created: now - 10 * 3600 * 1000, kind: "text" }];
r = eqPresenca({ chat, fluxos, nodes, now });
assert.equal(by(r, "gustavo").estado, "falando");
assert.equal(by(r, "gustavo").fala.texto, "Bom dia time");
assert.equal(by(r, "claude").estado, "trabalhando", "mensagem há 5 min");
assert.equal(by(r, "toqi").estado, "ocioso", "2 h atrás");
assert.equal(by(r, "chatgpt").estado, "ocioso", "documento há 1 h");
assert.equal(by(r, "muse").estado, "ausente", "10 h atrás");
assert.equal(by(r, "jarbas").estado, "trabalhando", "fluxo 'fazendo agora' recente");
assert.equal(by(r, "jarbas").fazendo, "briefing da manhã");
assert.equal(by(r, "claude").papel, "Analista e desenvolvedor", "papel padrão");

// fluxo antigo não segura a presença; 'fazendo' some quando ocioso
r = eqPresenca({ chat: [], fluxos: [{ id: "toqi", fazendo: "x", updated: now - 4 * 3600 * 1000, updatedBy: "TOQI" }], nodes: [], now });
assert.equal(by(r, "toqi").estado, "ocioso");
assert.equal(by(r, "toqi").fazendo, "");
console.log("presenca: ok");
