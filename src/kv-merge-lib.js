// Mescla de três vias para listas do sync_kv (coleções de itens com `id`).
//
// Usada quando o painel tenta gravar uma coleção e descobre (409) que outro escritor
// — outra aba, o Jarbas, a Toqi — gravou antes. Em vez de sobrescrever, junta:
//   base  = o que a nuvem tinha na última leitura deste cliente
//   mine  = o que este cliente quer gravar agora
//   cloud = o que a nuvem tem agora
// Regra por item (id): o que EU mudei/criei/apaguei vale; o que só a nuvem mudou/criou/
// apagou também vale. Se os dois mudaram o mesmo item, o meu vence.
// Valores que não são lista de objetos com id: sem como mesclar — fica o meu (igual ao
// comportamento anterior).

const isItem = (x) => x !== null && typeof x === "object" && !Array.isArray(x) && x.id !== undefined && x.id !== null;

function mapById(list) {
  const m = new Map();
  for (const it of list) m.set(String(it.id), it);
  return m;
}

export function canMerge(base, mine, cloud) {
  const okList = (l) => Array.isArray(l) && l.every(isItem);
  return okList(mine) && okList(cloud) && (base == null || okList(base));
}

export function mergeLists(base, mine, cloud) {
  if (!canMerge(base, mine, cloud)) return mine;
  const baseMap = mapById(base || []);
  const mineMap = mapById(mine);
  const cloudMap = mapById(cloud);
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const changedByMe = (id) => {
    const b = baseMap.get(id);
    return b === undefined || !same(b, mineMap.get(id));
  };

  const out = [];
  const seen = new Set();
  for (const c of cloud) {
    const id = String(c.id);
    if (seen.has(id)) continue;
    seen.add(id);
    if (mineMap.has(id)) {
      out.push(changedByMe(id) ? mineMap.get(id) : c);
    } else if (!baseMap.has(id)) {
      out.push(c); // criado só na nuvem
    }
    // estava na base e sumiu do meu → eu apaguei → não volta
  }

  // Itens que só eu tenho: criados por mim (voltam) ou apagados na nuvem (só voltam se eu os editei).
  let front = 0;
  mine.forEach((it, idx) => {
    const id = String(it.id);
    if (seen.has(id)) return;
    seen.add(id);
    const deletedInCloud = baseMap.has(id);
    if (deletedInCloud && !changedByMe(id)) return;
    if (idx === 0) out.splice(front++, 0, it);
    else out.push(it);
  });
  return out;
}
