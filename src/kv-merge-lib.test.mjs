import assert from "node:assert/strict";
import { mergeLists, mergeValues, canMerge } from "./kv-merge-lib.js";

const t = (id, text, extra = {}) => ({ id, text, ...extra });

// Toqi criou um item enquanto a aba tinha cópia antiga; a aba também criou outro.
{
  const base = [t(1, "a")];
  const mine = [t(3, "da aba"), t(1, "a")];
  const cloud = [t(2, "da Toqi"), t(1, "a")];
  const r = mergeLists(base, mine, cloud);
  assert.deepEqual(r.map(x => x.id).sort(), [1, 2, 3], "nenhum item some");
  assert.equal(r[0].id, 3, "item novo da aba continua no topo");
}
console.log("criações simultâneas se somam: OK");

// Eu apaguei um item; a nuvem mudou outro.
{
  const base = [t(1, "a"), t(2, "b")];
  const mine = [t(2, "b")];
  const cloud = [t(1, "a"), t(2, "b editado pela Toqi")];
  const r = mergeLists(base, mine, cloud);
  assert.deepEqual(r, [t(2, "b editado pela Toqi")], "meu apagar vale; edição alheia em item que não toquei vale");
}
console.log("apagar meu + edição alheia: OK");

// Os dois editaram o mesmo item: o meu vence.
{
  const base = [t(1, "a")];
  const r = mergeLists(base, [t(1, "meu")], [t(1, "dela")]);
  assert.equal(r[0].text, "meu");
}
console.log("mesmo item editado nos dois: meu vence: OK");

// A nuvem apagou um item que eu não toquei → continua apagado; se eu editei, volta com minha edição.
{
  const base = [t(1, "a"), t(2, "b")];
  const r1 = mergeLists(base, [t(1, "a"), t(2, "b")], [t(1, "a")]);
  assert.deepEqual(r1.map(x => x.id), [1], "apagado pela nuvem e não editado por mim: some");
  const r2 = mergeLists(base, [t(1, "a"), t(2, "b editado")], [t(1, "a")]);
  assert.deepEqual(r2.map(x => x.id), [1, 2], "editei algo que a nuvem apagou: mantém minha edição");
}
console.log("apagado na nuvem: OK");

// Base desconhecida (primeira leitura nula) e valores não mescláveis.
{
  assert.deepEqual(mergeLists(null, [t(1, "x")], [t(2, "y")]).map(x => x.id).sort(), [1, 2]);
  assert.equal(canMerge(null, { a: 1 }, { a: 2 }), false);
  assert.deepEqual(mergeLists({ a: 0 }, { a: 1 }, { a: 2 }), { a: 1 }, "mesmo campo nos dois: fica o meu");
  assert.deepEqual(mergeLists([], ["x"], ["y"]), ["x", "y"], "listas sem id: união (nada se perde)");
}
console.log("casos de borda: OK");

// Mesmo item mexido pelos dois, em campos diferentes: os dois valem (eu editei o texto, a Toqi acrescentou avanço).
{
  const base = [t(1, "tarefa", { updates: [], prio: "normal" })];
  const mine = [t(1, "tarefa renomeada", { updates: [], prio: "normal" })];
  const cloud = [t(1, "tarefa", { updates: [{ text: "avanço da Toqi" }], prio: "alta" })];
  const [r] = mergeValues(base, mine, cloud);
  assert.equal(r.text, "tarefa renomeada", "minha edição");
  assert.deepEqual(r.updates, [{ text: "avanço da Toqi" }], "avanço da Toqi preservado");
  assert.equal(r.prio, "alta", "campo que só a nuvem mudou");
}
console.log("mesmo item, campos diferentes: OK");

// Avanços acrescentados nos dois lados (lista sem id dentro do item): união.
{
  const base = [t(1, "x", { updates: [{ text: "a" }] })];
  const mine = [t(1, "x", { updates: [{ text: "a" }, { text: "meu" }] })];
  const cloud = [t(1, "x", { updates: [{ text: "a" }, { text: "dela" }] })];
  const [r] = mergeValues(base, mine, cloud);
  assert.deepEqual(r.updates.map((u) => u.text).sort(), ["a", "dela", "meu"]);
}
console.log("listas dentro do item (união): OK");

// Objetos (ex.: logs por dia): mescla por chave, recursivamente.
{
  const base = { logs: { "2026-12-01": { a: 1 } } };
  const mine = { logs: { "2026-12-01": { a: 1 }, "2026-12-02": { a: 5 } } };
  const cloud = { logs: { "2026-12-01": { a: 1, b: 2 } } };
  assert.deepEqual(mergeValues(base, mine, cloud), { logs: { "2026-12-01": { a: 1, b: 2 }, "2026-12-02": { a: 5 } } });
  // o que eu apaguei continua apagado
  assert.deepEqual(mergeValues({ k1: 1, k2: 2 }, { k1: 1 }, { k1: 1, k2: 2, k3: 3 }), { k1: 1, k3: 3 });
}
console.log("objetos aninhados: OK");

// Sem base (versão desconhecida): nada da nuvem some.
{
  const r = mergeValues(undefined, [t(1, "meu")], [t(2, "nuvem 2"), t(3, "nuvem 3")]);
  assert.deepEqual(r.map((x) => x.id).sort(), [1, 2, 3]);
}
console.log("sem base: nada da nuvem some: OK");

// Dois escritores criaram itens DIFERENTES com o mesmo id (Date.now() no mesmo milissegundo): os dois ficam.
{
  const base = [t(1, "base")];
  const r = mergeValues(base, [t(500, "meu"), t(1, "base")], [t(500, "da Toqi"), t(1, "base")]);
  assert.equal(r.length, 3);
  assert.deepEqual(r.map((x) => x.text).sort(), ["base", "da Toqi", "meu"]);
  assert.equal(new Set(r.map((x) => x.id)).size, 3, "ids distintos");
  assert.equal(r.find((x) => x.text === "da Toqi").id, 500, "o item que já estava na nuvem mantém o id");
}
console.log("colisão de id entre escritores: OK");

console.log("kv-merge-lib.test.mjs: todos os testes passaram");
