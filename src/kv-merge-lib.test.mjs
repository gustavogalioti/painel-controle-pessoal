import assert from "node:assert/strict";
import { mergeLists, canMerge } from "./kv-merge-lib.js";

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
  assert.deepEqual(mergeLists({ a: 0 }, { a: 1 }, { a: 2 }), { a: 1 }, "objetos: fica o meu");
  assert.deepEqual(mergeLists([], ["x"], ["y"]), ["x"], "itens sem id: fica o meu");
}
console.log("casos de borda: OK");

console.log("kv-merge-lib.test.mjs: todos os testes passaram");
