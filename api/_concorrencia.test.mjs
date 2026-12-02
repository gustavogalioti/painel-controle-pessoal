// Concorrência entre TODOS os escritores das coleções do painel (painel/useKV, Toqi, Jarbas, ChatGPT):
// quando um deles grava no meio da operação do outro, nada pode se perder.
import assert from "node:assert/strict";
import { makeToqiHandler } from "./toqi.js";
import { createToken } from "./_toqi-lib.js";
import { kvCasWrite } from "./_kv-cas.js";
import { mergeValues } from "../src/kv-merge-lib.js";
import { cmdPainelGerenciar } from "./jarbas.js";
import { criarTarefa } from "./_gusos-lib.js";
import { makeDb, makeGoogle } from "./_fake-env.mjs";

const db = makeDb();
const google = makeGoogle();
const handler = makeToqiHandler({ getSql: () => db.sql, getGcal: () => google.fn });
const KEY = "tasks_v1";
// Em produção cada requisição abre a própria conexão (neon()); aqui, uma "conexão" nova por escritor.
const conexao = () => (strings, ...v) => db.sql(strings, ...v);
const WORDS = ["abacate", "bicicleta", "cometa", "dromedario", "esquilo", "farol", "girassol", "hortela", "iglu", "jabuti", "kiwi", "lanterna", "mochila", "nuvem", "oceano", "pipoca"];
let w = 0;
const nextWord = () => WORDS[w++ % WORDS.length] + "x" + w;

// ── os quatro escritores ──
let n = 0;
const toqiTok = (await createToken(db.sql, { name: "Toqi", scopes: ["tasks:read", "tasks:write"] })).token;
let toqiTok2 = toqiTok, toqiCount = 0;
async function toqiPost(action, body) {
  if (++toqiCount % 25 === 0) toqiTok2 = (await createToken(db.sql, { name: "Toqi" + toqiCount, scopes: ["tasks:read", "tasks:write"] })).token;
  const res = await handler(new Request(`https://painel.test/api/toqi?action=${action}`, {
    method: "POST", headers: { authorization: "Bearer " + toqiTok2, "content-type": "application/json", "idempotency-key": "conc-" + (++n) + "-" + Date.now(), "x-forwarded-for": "10.1.1.1" },
    body: JSON.stringify(body),
  }));
  const j = await res.json();
  assert.ok(res.status < 300, `toqi ${action}: ${res.status} ${JSON.stringify(j)}`);
  return j;
}
// ids dos escritores legados vêm de Date.now(): escritores de verdade nunca criam no mesmo milissegundo
const tick = () => new Promise((r) => setTimeout(r, 3));
const writers = {
  toqi: async (text) => { await tick(); await toqiPost("task_create", { text }); },
  jarbas: async (text) => { await tick(); const r = await cmdPainelGerenciar(conexao(), { dominio: "tarefa", acao: "criar", params: { texto: text } }); assert.equal(r.ok, true, JSON.stringify(r)); },
  chatgpt: async (text) => { await tick(); const r = await criarTarefa(conexao(), { text }); assert.ok(r.item); },
  // Painel (useKV): lê a versão, monta a lista local e grava com a versão; em conflito mescla (três vias) e repete.
  painel: async (text) => {
    await tick();
    const row = db.kv.get(KEY);
    const base = JSON.parse(row.value);
    let version = row.updated_at;
    let mine = [{ id: Date.now() + Math.floor(Math.random() * 1e6), text, status: "todo" }, ...base];
    let baseNow = base;
    for (let i = 0; i < 6; i++) {
      const res = await kvCasWrite(db.sql, KEY, JSON.stringify(mine), version);
      if (res.ok) return;
      const cur = db.kv.get(KEY);
      const cloud = JSON.parse(cur.value);
      mine = mergeValues(baseNow, mine, cloud); baseNow = cloud; version = cur.updated_at;
    }
    throw new Error("painel: não conseguiu gravar");
  },
};

const texts = () => db.getList(KEY).map((t) => t.text);

// Roda `A` e, no instante exato em que A vai gravar a coleção, `B` (e opcionalmente `C`) grava antes.
async function interleave(A, injected, textA = nextWord()) {
  db.setList(KEY, [{ id: 1, text: "base", status: "todo" }]);
  const pending = injected.map((name) => ({ name, text: nextWord() }));
  let fired = false;
  db.hooks.beforeQuery = async (q, v) => {
    if (fired) return;
    const isWrite = (q.startsWith("UPDATE sync_kv") && v[2] === KEY) || (q.startsWith("INSERT INTO sync_kv") && v[0] === KEY && q.includes("DO NOTHING"));
    if (!isWrite) return;
    fired = true;
    db.hooks.beforeQuery = null;
    for (const p of pending) await writers[p.name](p.text);
  };
  try { await writers[A](textA); } finally { db.hooks.beforeQuery = null; }
  assert.ok(fired, `${A}: a gravação concorrente foi injetada`);
  const got = texts();
  const want = ["base", textA, ...pending.map((p) => p.text)];
  assert.deepEqual([...got].sort(), [...want].sort(), `${A} ← ${injected.join("+")}: nada se perde nem duplica (obtido: ${got.join(", ")})`);
}

// ── todos os pares (A grava; B grava no meio) ──
const names = Object.keys(writers);
for (const A of names) for (const B of names) {
  if (A === B) continue;
  await interleave(A, [B]);
}
console.log("todos os pares de escritores (painel, Toqi, Jarbas, ChatGPT): OK");

// ── três escritores ao mesmo tempo ──
for (const A of names) {
  const others = names.filter((x) => x !== A);
  await interleave(A, others.slice(0, 2));
  await interleave(A, others.slice(1, 3));
}
console.log("três escritores na mesma janela: OK");

// ── mesmo item: o painel edita o texto, a Toqi registra avanço, ao mesmo tempo ──
{
  db.setList(KEY, [{ id: 1, text: "original", prio: "normal", status: "todo", updates: [] }]);
  const row = db.kv.get(KEY);
  const base = JSON.parse(row.value);
  const mine = [{ ...base[0], text: "editado no painel" }];
  await toqiPost("task_progress", { id: 1, text: "avanço da Toqi" }); // grava depois que o painel leu
  const res = await kvCasWrite(db.sql, KEY, JSON.stringify(mine), row.updated_at);
  assert.equal(res.ok, false, "o painel é recusado (versão velha)");
  const cur = db.kv.get(KEY);
  const merged = mergeValues(base, mine, JSON.parse(cur.value));
  assert.ok((await kvCasWrite(db.sql, KEY, JSON.stringify(merged), cur.updated_at)).ok);
  const [t] = db.getList(KEY);
  assert.equal(t.text, "editado no painel");
  assert.equal(t.updates.length, 1, "avanço da Toqi preservado no mesmo item");
  assert.equal(t.updates[0].text, "avanço da Toqi");
}
console.log("mesmo item (painel edita × Toqi registra avanço): OK");

// ── Jarbas atualiza o texto enquanto a Toqi registra avanço no mesmo item ──
{
  db.setList(KEY, [{ id: 1, text: "original", prio: "normal", status: "todo", updates: [] }]);
  let fired = false;
  db.hooks.beforeQuery = async (q, v) => {
    if (fired || !(q.startsWith("UPDATE sync_kv") && v[2] === KEY)) return;
    fired = true; db.hooks.beforeQuery = null;
    await toqiPost("task_progress", { id: 1, text: "avanço da Toqi" });
  };
  const r = await cmdPainelGerenciar(conexao(), { dominio: "tarefa", acao: "atualizar", params: { id: 1, campos: { text: "renomeada pelo Jarbas" } } });
  db.hooks.beforeQuery = null;
  assert.equal(r.ok, true);
  const [t] = db.getList(KEY);
  assert.equal(t.text, "renomeada pelo Jarbas");
  assert.equal(t.updates.length, 1, "avanço da Toqi não foi apagado pelo Jarbas");
}
console.log("mesmo item (Jarbas atualiza × Toqi registra avanço): OK");

// ── exclusão do painel × criação da Toqi: o que a Toqi criou sobrevive, o que o painel apagou continua apagado ──
{
  db.setList(KEY, [{ id: 1, text: "apagar" }, { id: 2, text: "manter" }]);
  const row = db.kv.get(KEY);
  const base = JSON.parse(row.value);
  await writers.toqi(nextWord());
  const mine = base.filter((t) => t.id !== 1);
  let cur = db.kv.get(KEY);
  assert.equal((await kvCasWrite(db.sql, KEY, JSON.stringify(mine), row.updated_at)).ok, false);
  const merged = mergeValues(base, mine, JSON.parse(cur.value));
  assert.ok((await kvCasWrite(db.sql, KEY, JSON.stringify(merged), cur.updated_at)).ok);
  const t = texts();
  assert.ok(!t.includes("apagar"), "exclusão do painel vale");
  assert.ok(t.includes("manter") && t.length === 2, "criação da Toqi preservada");
}
console.log("exclusão do painel × criação da Toqi: OK");

// ── a MESMA conexão lê duas vezes antes de gravar: a gravação parte da 1ª leitura, não da 2ª ──
{
  const { kvReadTracked, kvWriteTracked } = await import("./_kv-cas.js");
  db.setList(KEY, [{ id: 1, text: "base" }]);
  const c = conexao();
  const lista = await kvReadTracked(c, KEY);              // 1ª leitura
  await writers.toqi(nextWord());                          // outro escritor grava
  await kvReadTracked(c, KEY);                             // 2ª leitura (dados mais novos)
  await kvWriteTracked(c, KEY, [{ id: 7, text: "meu" }, ...lista]);
  const t = texts();
  assert.equal(t.length, 3, "nada se perdeu: " + t.join(","));
  assert.ok(t.includes("meu") && t.includes("base"));
}
console.log("releitura na mesma requisição não esconde a escrita alheia: OK");

// ── escritor legado sem leitura prévia segue "no escuro" (comportamento antigo, documentado) ──
{
  const { kvWriteTracked } = await import("./_kv-cas.js");
  db.setList(KEY, [{ id: 1, text: "x" }]);
  await kvWriteTracked(db.sql, KEY, [{ id: 9, text: "sobrescreve" }]); // sem kvReadTracked antes
  assert.deepEqual(texts(), ["sobrescreve"]);
}
console.log("gravação sem leitura prévia (legado): OK");

console.log("_concorrencia.test.mjs: todos os testes passaram");
