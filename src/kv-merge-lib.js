// Mescla de três vias para valores do sync_kv.
//
// Usada quando alguém tenta gravar uma coleção e descobre (409/conflito) que outro escritor
// — outra aba, o Jarbas, o ChatGPT, a Toqi — gravou antes. Em vez de sobrescrever, junta:
//   base  = o que o escritor tinha lido da nuvem
//   mine  = o que ele quer gravar agora
//   cloud = o que a nuvem tem agora
// Regra: o que EU mudei vale; o que SÓ a nuvem mudou também vale. Isso vale em todos os níveis:
//  • listas de objetos com `id`: por item; se os dois mexeram no MESMO item, mescla campo a campo
//    (ex.: eu editei o texto da tarefa e a Toqi acrescentou um avanço → ficam os dois);
//  • objetos: por chave, recursivamente;
//  • outras listas (sem id): por conteúdo — o que eu apaguei sai, o que eu acrescentei entra;
//  • mesmo campo simples alterado pelos dois: o meu vence. Se eu apaguei algo, continua apagado.
// `base` ausente (null/undefined) = não sei o que eu mudei: nada é considerado apagado por mim
// (nada da nuvem some) e, em empate no mesmo campo, o meu vence.

function stable(v) {
  if (v === null || typeof v !== "object") return JSON.stringify(v) ?? "undefined";
  if (Array.isArray(v)) return "[" + v.map(stable).join(",") + "]";
  return "{" + Object.keys(v).filter((k) => v[k] !== undefined).sort().map((k) => JSON.stringify(k) + ":" + stable(v[k])).join(",") + "}";
}
const same = (a, b) => stable(a) === stable(b);
const isPlain = (x) => x !== null && typeof x === "object" && !Array.isArray(x);
const isItem = (x) => isPlain(x) && x.id !== undefined && x.id !== null;
const isIdList = (l) => Array.isArray(l) && l.length > 0 && l.every(isItem);
const has = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
const noBase = (b) => b === undefined || b === null;

export function canMerge(base, mine, cloud) {
  // ids repetidos dentro da mesma lista (não deveria acontecer): mesclar por id perderia itens → usa o modo por conteúdo
  const ok = (l) => Array.isArray(l) && l.every(isItem) && new Set(l.map((i) => String(i.id))).size === l.length;
  return ok(mine) && ok(cloud) && (noBase(base) || ok(base));
}

// Insere os itens "só meus" mantendo a posição de quem foi acrescentado no começo da lista.
function placeAdded(out, mineList, isAdded) {
  let leading = true, front = 0;
  for (const it of mineList) {
    if (isAdded(it)) {
      if (leading) out.splice(front++, 0, it);
      else out.push(it);
    } else leading = false;
  }
  return out;
}

function mergeIdLists(base, mine, cloud, hasBase) {
  const key = (it) => String(it.id);
  const bMap = new Map(base.map((i) => [key(i), i]));
  const mMap = new Map(mine.map((i) => [key(i), i]));
  const out = [];
  const seen = new Set();
  const collided = [];
  for (const c of cloud) {
    const id = key(c);
    if (seen.has(id)) continue;
    seen.add(id);
    if (mMap.has(id)) {
      const m = mMap.get(id), b = bMap.get(id);
      if (hasBase && b === undefined && !same(m, c)) {
        // O mesmo id nasceu nos dois lados sem existir na base: são itens DIFERENTES criados no mesmo
        // instante (ids vêm de Date.now()). Mantém os dois; o meu ganha um id novo.
        out.push(c);
        collided.push(m);
        continue;
      }
      out.push(b !== undefined && same(m, b) ? c : mergeValues(b, m, c)); // não mexi → vale a nuvem
    } else if (!bMap.has(id)) {
      out.push(c); // criado só na nuvem
    }
    // estava na base e sumiu do meu → eu apaguei → continua apagado
  }
  const onlyMine = new Set();
  for (const m of mine) {
    const id = key(m);
    if (seen.has(id)) continue;
    seen.add(id);
    const b = bMap.get(id);
    if (b !== undefined && same(m, b)) continue; // a nuvem apagou e eu não toquei → continua apagado
    onlyMine.add(m); // criado por mim, ou editado por mim (a edição vence a exclusão alheia)
  }
  if (collided.length) {
    const nums = [...cloud, ...mine].map((i) => Number(i.id)).filter(Number.isFinite);
    let next = (nums.length ? Math.max(...nums) : Date.now()) + 1;
    const fixed = new Map(collided.map((m) => [m, { ...m, id: next++ }]));
    const placed = placeAdded(out, mine.map((m) => fixed.get(m) || m), (it) => onlyMine.has(it) || [...fixed.values()].includes(it));
    return placed;
  }
  return placeAdded(out, mine, (it) => onlyMine.has(it));
}

function mergeObjects(base, mine, cloud) {
  const out = {};
  const keys = [...Object.keys(cloud), ...Object.keys(mine).filter((k) => !has(cloud, k))];
  for (const k of keys) {
    const inM = has(mine, k), inC = has(cloud, k), inB = has(base, k);
    if (inM && inC) out[k] = mergeValues(inB ? base[k] : undefined, mine[k], cloud[k]);
    else if (inM) { if (!inB || !same(mine[k], base[k])) out[k] = mine[k]; } // nuvem apagou: só sobrevive se eu editei
    else if (!inB) out[k] = cloud[k]; // criado só na nuvem (se eu apaguei, continua apagado)
  }
  return out;
}

function mergeSets(base, mine, cloud) {
  const bKeys = new Set(base.map(stable)), mKeys = new Set(mine.map(stable)), cKeys = new Set(cloud.map(stable));
  const removedByMe = new Set([...bKeys].filter((k) => !mKeys.has(k)));
  const out = cloud.filter((x) => !removedByMe.has(stable(x)));
  const added = new Set(mine.filter((x) => !bKeys.has(stable(x)) && !cKeys.has(stable(x))));
  return placeAdded(out, mine, (x) => added.has(x));
}

export function mergeValues(base, mine, cloud) {
  if (same(mine, cloud)) return mine;
  if (!noBase(base)) {
    if (same(mine, base)) return cloud; // não mexi em nada → vale a nuvem
    if (same(cloud, base)) return mine; // a nuvem não mudou → vale o meu
  }
  if (Array.isArray(mine) && Array.isArray(cloud) && (noBase(base) || Array.isArray(base))) {
    const b = noBase(base) ? [] : base;
    if (canMerge(b, mine, cloud) && (mine.length || cloud.length)) return mergeIdLists(b, mine, cloud, !noBase(base));
    return mergeSets(b, mine, cloud);
  }
  if (isPlain(mine) && isPlain(cloud) && (noBase(base) || isPlain(base))) return mergeObjects(noBase(base) ? {} : base, mine, cloud);
  return mine; // mesmo valor simples alterado pelos dois (ou tipos diferentes): o meu vence
}

// Nome antigo (listas), mantido por compatibilidade.
export const mergeLists = mergeValues;
