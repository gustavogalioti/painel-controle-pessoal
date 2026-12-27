// Lógica pura do Daily Command Center (sem React) — fácil de testar.
// Preserva o modelo atual de tarefas (tasks_v1): status now/today/doing/todo/done/standby.
// Campos novos, todos opcionais e retrocompatíveis:
//   plannedDate  "YYYY-MM-DD"  dia em que a tarefa foi planejada (≠ dueDate, o prazo real)
//   focusDate / focusOrder     uma das 3 prioridades de um dia específico (expira sozinha)
//   estimatedMinutes, nextAction, steps[{id,text,done}]
//   inbox (bool)               capturada sem classificação
//   deferredCount, deferrals[{at,from,to}]   adiamentos (histórico)
//   doneAt                     já existia

export const MAX_FOCUS = 3;
export const ACTIVE = ["now", "today", "doing"];

const pad = n => String(n).padStart(2, "0");
export const dateStr = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const addDays = (str, n) => { const d = new Date(str + "T12:00:00"); d.setDate(d.getDate() + n); return dateStr(d); };
export const localDay = iso => { if (!iso) return null; const d = new Date(iso); return isNaN(d.getTime()) ? null : dateStr(d); };
export const getStatus = t => t.status || (t.done ? "done" : "todo");
export const isDone = t => getStatus(t) === "done";
const nowISO = () => new Date().toISOString();

// Onde a tarefa "mora" em relação ao dia `today`.
// today | standby | future | backlog | archive(concluída em outro dia)
export function bucketOf(t, today) {
  const s = getStatus(t);
  if (s === "done") return localDay(t.doneAt) === today ? "today" : "archive";
  if (s === "standby") return "standby";
  const pd = t.plannedDate;
  if (pd) {
    if (pd === today) return "today";
    if (pd > today) return "future";
    return "today"; // rolagem automática: o que não foi concluído de um dia anterior passa a ser do dia atual
  }
  return ACTIVE.includes(s) ? "today" : "backlog";
}

export const isFocus = (t, today) => t.focusDate === today && Number(t.focusOrder) >= 1;

export function focusTasks(tasks, today) {
  return tasks
    .filter(t => isFocus(t, today) && bucketOf(t, today) === "today")
    .sort((a, b) => a.focusOrder - b.focusOrder)
    .slice(0, MAX_FOCUS);
}

export function daySummary(tasks, today) {
  const day = tasks.filter(t => bucketOf(t, today) === "today");
  const done = day.filter(isDone).length;
  const planned = day.length;
  return { planned, done, remaining: planned - done, pct: planned ? Math.round((done / planned) * 100) : 0, day };
}

// Atrasadas ou com prazo até hoje, mas fora do dia
export function needsAttention(tasks, today) {
  return tasks.filter(t => {
    if (isDone(t) || !t.dueDate) return false;
    const b = bucketOf(t, today);
    if (b === "today" || b === "standby" || b === "archive") return false;
    const dd = localDay(t.dueDate);
    return dd !== null && dd <= today;
  });
}

const upd = (tasks, id, fn) => tasks.map(t => (t.id === id ? fn(t) : t));
const noFocus = { focusDate: null, focusOrder: null };

// ── Rolagem automática de dias ──
// Tarefa não concluída (e fora do Stand By) planejada para um dia anterior passa a ser do dia atual.
// `rolledFrom` guarda o dia original (o mais antigo) para a tela mostrar "veio de dd/mm".
export const needsRoll = (t, today) => {
  const s = getStatus(t);
  return s !== "done" && s !== "standby" && !!t.plannedDate && t.plannedDate < today;
};
export function rollOver(tasks, today) {
  if (!tasks.some(t => needsRoll(t, today))) return tasks;
  return tasks.map(t => {
    if (!needsRoll(t, today)) return t;
    const s = getStatus(t);
    return {
      ...t, plannedDate: today, status: s === "todo" ? "today" : s, inbox: false,
      rolledFrom: t.rolledFrom || t.plannedDate, rolledCount: (t.rolledCount || 0) + 1,
      ...(t.focusDate && t.focusDate < today ? noFocus : {}),
    };
  });
}
// Visão de um dia específico
export const doneOn = (tasks, day) => tasks.filter(t => isDone(t) && localDay(t.doneAt) === day).sort((a, b) => new Date(a.doneAt) - new Date(b.doneAt));
export const plannedOn = (tasks, day) => tasks.filter(t => !isDone(t) && getStatus(t) !== "standby" && t.plannedDate === day);

// normaliza focusOrder do dia para 1..n
export function normalizeFocus(tasks, today) {
  const ids = tasks.filter(t => isFocus(t, today)).sort((a, b) => a.focusOrder - b.focusOrder).map(t => t.id);
  return tasks.map(t => (ids.includes(t.id) ? { ...t, focusOrder: ids.indexOf(t.id) + 1 } : t));
}

export function planForToday(tasks, id, today) {
  return upd(tasks, id, t => {
    const s = getStatus(t);
    return { ...t, inbox: false, plannedDate: today, status: s === "todo" || s === "standby" ? "today" : s, done: false };
  });
}

// null quando já existem 3 prioridades
export function setFocus(tasks, id, today) {
  const curAll = tasks.filter(t => isFocus(t, today) && t.id !== id && bucketOf(t, today) === "today");
  if (curAll.length >= MAX_FOCUS) return null;
  const next = planForToday(tasks, id, today);
  const order = curAll.length ? Math.max(...curAll.map(t => t.focusOrder)) + 1 : 1;
  return normalizeFocus(upd(next, id, t => ({ ...t, focusDate: today, focusOrder: order })), today);
}

export const removeFocus = (tasks, id, today) =>
  normalizeFocus(upd(tasks, id, t => ({ ...t, ...noFocus })), today);

export function moveFocus(tasks, id, dir, today) {
  const list = focusTasks(tasks, today);
  const i = list.findIndex(t => t.id === id);
  const j = i + dir;
  if (i < 0 || j < 0 || j >= list.length) return tasks;
  const order = list.map(t => t.id);
  [order[i], order[j]] = [order[j], order[i]];
  return tasks.map(t => (order.includes(t.id) ? { ...t, focusOrder: order.indexOf(t.id) + 1 } : t));
}

export function reorderFocus(tasks, fromId, toId, today) {
  const order = focusTasks(tasks, today).map(t => t.id);
  const i = order.indexOf(fromId), j = order.indexOf(toId);
  if (i < 0 || j < 0 || i === j) return tasks;
  order.splice(j, 0, order.splice(i, 1)[0]);
  return tasks.map(t => (order.includes(t.id) ? { ...t, focusOrder: order.indexOf(t.id) + 1 } : t));
}

export const startTask = (tasks, id, today) =>
  upd(tasks, id, t => ({ ...t, inbox: false, status: "doing", done: false, plannedDate: today, startedAt: t.startedAt || nowISO() }));

export const completeTask = (tasks, id) =>
  upd(tasks, id, t => ({ ...t, status: "done", done: true, doneAt: nowISO() }));

// Reabrir preserva doneAt (histórico) e volta para o dia de hoje
export const reopenTask = (tasks, id, today) =>
  upd(tasks, id, t => ({ ...t, status: "today", done: false, plannedDate: today, reopenedAt: nowISO() }));

// Adiar: muda só o planejamento — o prazo real (dueDate) continua intacto
export function deferTask(tasks, id, toDate, today) {
  return upd(tasks, id, t => {
    const s = getStatus(t);
    return {
      ...t, ...noFocus, inbox: false,
      plannedDate: toDate,
      status: ACTIVE.includes(s) ? "todo" : s,
      deferredCount: (t.deferredCount || 0) + 1,
      deferrals: [...(t.deferrals || []), { at: nowISO(), from: t.plannedDate || today, to: toDate }],
    };
  });
}

// Tira do dia sem contar como adiamento (volta para "Pendente")
export const unplanTask = (tasks, id) =>
  upd(tasks, id, t => ({ ...t, ...noFocus, plannedDate: null, status: ACTIVE.includes(getStatus(t)) ? "todo" : getStatus(t) }));

export const patchTask = (tasks, id, patch) => upd(tasks, id, t => ({ ...t, ...patch }));

export function restoreTask(tasks, old) {
  return tasks.some(t => t.id === old.id) ? tasks.map(t => (t.id === old.id ? old : t)) : [old, ...tasks];
}

export function newInboxTask({ text, tag, due }) {
  return {
    id: Date.now(), text: text.trim(), prio: "normal", status: "todo", done: false, date: nowISO(),
    notes: [], updates: [], tags: tag ? [tag] : [], dueDate: due ? `${due}T23:59` : null, inbox: true,
  };
}

export const fmtMin = m => {
  m = Number(m);
  if (!m || m < 0) return "";
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60), r = m % 60;
  return r ? `${h}h${pad(r)}` : `${h}h`;
};

// ── temporizador do Modo Foco: baseado em timestamps (sobrevive a reload/navegação) ──
export function timerElapsedMs(tm, nowMs = Date.now()) {
  if (!tm) return 0;
  return (tm.accumMs || 0) + (tm.running && tm.startedAt ? Math.max(0, nowMs - tm.startedAt) : 0);
}

// Soma de minutos de foco por hora do dia (para o tracker)
export function focusByHour(log, day) {
  const out = {};
  (log || []).forEach(e => {
    if (localDay(e.at) !== day) return;
    const h = new Date(e.at).getHours();
    out[h] = (out[h] || 0) + (Number(e.minutes) || 0);
  });
  return out;
}

// ── compromisso ↔ tarefa ──
// Vínculo leve: guarda uma cópia mínima do compromisso na tarefa (a agenda continua sendo a fonte da verdade).
export const eventLinkOf = e => ({ id: String(e.id), title: e.title, time: e.time || "", date: e.date });

export function newEventTask(e, today) {
  return {
    id: Date.now(), text: e.title, prio: "normal", status: "today", done: false, date: nowISO(),
    notes: [], updates: [], tags: [], dueDate: null, plannedDate: today, eventLink: eventLinkOf(e),
  };
}

// Contadores do cabeçalho do Meu Dia — espelham as colunas do Kanban.
// "Concluídas" conta só as concluídas hoje (o total histórico cresce sem parar e não diz nada sobre o dia).
export function statusCounts(tasks, today) {
  const out = { now: 0, today: 0, todo: 0, doing: 0, done: 0 };
  tasks.forEach(t => {
    const s = getStatus(t);
    if (s === "done") { if (localDay(t.doneAt) === today) out.done++; }
    else if (s in out) out[s]++;
  });
  return out;
}

// ── mover entre colunas / destino da tarefa nova / atualizações ──
export const STATUS_LABEL = { now: "De agora", today: "De hoje", todo: "Pendente", doing: "Em andamento" };
export const MOVE_OPTIONS = ["now", "today", "todo", "doing"];

// Mesmas regras do Kanban: agora/hoje/andamento = planejada para hoje; pendente = fora do dia.
export function moveToStatus(tasks, id, status, today) {
  return upd(tasks, id, t => {
    const n = { ...t, status, done: false, inbox: false }; // escolheu uma coluna = já foi triada
    if (ACTIVE.includes(status)) {
      n.plannedDate = today;
      if (status === "doing" && !t.startedAt) n.startedAt = nowISO();
    } else {
      n.plannedDate = null; n.focusDate = null; n.focusOrder = null;
    }
    return n;
  });
}

// Mesmo formato que o Kanban já usa em `updates` ({text, date}); `at` (ISO) permite ordenar.
export function addUpdate(tasks, id, text, now = new Date()) {
  const clean = String(text || "").trim();
  if (!clean) return tasks;
  return upd(tasks, id, t => ({ ...t, updates: [...(t.updates || []), { text: clean, date: now.toLocaleString("pt-BR"), at: now.toISOString() }] }));
}

// dest: now|today|todo (padrão)|doing
export function newTask({ text, tag, due, dest = "todo" }, today) {
  const t = newInboxTask({ text, tag, due });
  return moveToStatus([t], t.id, MOVE_OPTIONS.includes(dest) ? dest : "todo", today)[0];
}

// ── aba Em Andamento: editar / remover atualizações, atividade recente ──
// O índice é o da lista original (`updates` guarda em ordem cronológica; a tela mostra do mais novo para o mais antigo).
export function editUpdate(tasks, id, idx, text, now = new Date()) {
  const clean = String(text || "").trim();
  if (!clean) return tasks;
  return upd(tasks, id, t => {
    const list = t.updates || [];
    if (idx < 0 || idx >= list.length) return t;
    return { ...t, updates: list.map((u, i) => (i === idx ? { ...u, text: clean, editedAt: now.toISOString() } : u)) };
  });
}

export const removeUpdate = (tasks, id, idx) =>
  upd(tasks, id, t => ((t.updates || [])[idx] === undefined ? t : { ...t, updates: t.updates.filter((_, i) => i !== idx) }));

// Última movimentação da tarefa (atualização, início ou criação) — para ordenar por "atividade recente"
export function lastActivity(t) {
  const times = [t.startedAt, t.date, ...(t.updates || []).map(u => u.at)].filter(Boolean).map(x => new Date(x).getTime()).filter(n => !isNaN(n));
  return times.length ? Math.max(...times) : 0;
}

// ── aba Visão Geral: uma lista só, por status, sem concluídas ──
export const OVERVIEW_ORDER = ["now", "today", "doing", "todo", "standby"];
const PRIO_RANK = { alta: 0, normal: 1, baixa: 2 };

// De agora → De hoje → Em andamento → Pendente → Stand by; dentro de cada status: prioridade, depois atividade mais recente.
export function overviewRows(tasks) {
  const rank = t => { const i = OVERVIEW_ORDER.indexOf(getStatus(t)); return i < 0 ? OVERVIEW_ORDER.length : i; };
  return tasks
    .filter(t => getStatus(t) !== "done" && OVERVIEW_ORDER.includes(getStatus(t)))
    .sort((a, b) => rank(a) - rank(b) || (PRIO_RANK[a.prio] ?? 1) - (PRIO_RANK[b.prio] ?? 1) || lastActivity(b) - lastActivity(a));
}

// Atualização mais recente da tarefa (as atualizações ficam em ordem cronológica) ou null
export const lastUpdate = t => { const u = t.updates || []; return u.length ? u[u.length - 1] : null; };

// ── aba One Pager: quadros por tag ──
const norm = x => String(x || "").trim().toLowerCase();
export const hasTag = (t, tag) => !!norm(tag) && (t.tags || []).some(x => norm(x) === norm(tag));
export const rowsWithTag = (rows, tag) => rows.filter(t => hasTag(t, tag));

// Tag padrão de um quadro: a que bate exatamente (sem diferenciar maiúsculas) com o nome desejado;
// senão uma que comece com ele (ex.: "c2" → "C2LZ"); senão o próprio nome desejado.
export function pickDefaultTag(allTags, want) {
  const w = norm(want);
  return allTags.find(x => norm(x) === w) || allTags.find(x => norm(x).startsWith(w)) || want;
}

// ── aba Rotinas: tarefas recorrentes + linha do tempo do dia ──
// Rotina: { id, title, time:"HH:mm", days:[0..6] (0 = domingo), doneDates:["YYYY-MM-DD"], createdAt }
export const WEEKDAYS = [["D", "Dom", "Domingo"], ["S", "Seg", "Segunda"], ["T", "Ter", "Terça"], ["Q", "Qua", "Quarta"], ["Q", "Qui", "Quinta"], ["S", "Sex", "Sexta"], ["S", "Sáb", "Sábado"]];
export const BLOCK_MIN = 30; // duração exibida de cada item na régua

export function timeToMin(hhmm) {
  const m = /^(\d{1,2}):(\d{2})$/.exec(String(hhmm || "").trim());
  if (!m) return null;
  const h = Number(m[1]), mi = Number(m[2]);
  return h > 23 || mi > 59 ? null : h * 60 + mi;
}
export const minToTime = min => `${pad(Math.floor(min / 60))}:${pad(min % 60)}`;
export const weekdayOf = dateStr => new Date(dateStr + "T12:00:00").getDay();

export function newRoutine({ title, time, days }) {
  const t = String(title || "").trim();
  const ds = [...new Set((days || []).map(Number))].filter(d => d >= 0 && d <= 6).sort((a, b) => a - b);
  if (!t || timeToMin(time) === null || ds.length === 0) return null;
  return { id: Date.now() + Math.floor(Math.random() * 1000), title: t, time: minToTime(timeToMin(time)), days: ds, doneDates: [], createdAt: nowISO() };
}

export const routinesFor = (routines, dateStr) =>
  (Array.isArray(routines) ? routines : [])
    .filter(r => (r.days || []).includes(weekdayOf(dateStr)) && timeToMin(r.time) !== null)
    .sort((a, b) => timeToMin(a.time) - timeToMin(b.time) || String(a.title).localeCompare(String(b.title), "pt-BR"));

export const isRoutineDone = (r, dateStr) => (r.doneDates || []).includes(dateStr);

// Marca/desmarca a rotina como feita no dia (guarda só os últimos 90 dias)
export const toggleRoutineDone = (routines, id, dateStr) =>
  routines.map(r => {
    if (r.id !== id) return r;
    const has = isRoutineDone(r, dateStr);
    const next = has ? r.doneDates.filter(d => d !== dateStr) : [...(r.doneDates || []), dateStr];
    return { ...r, doneDates: next.sort().slice(-90) };
  });

export function daysLabel(days) {
  const d = [...new Set(days || [])].sort((a, b) => a - b).join(",");
  if (d === "0,1,2,3,4,5,6") return "Todos os dias";
  if (d === "1,2,3,4,5") return "Dias úteis";
  if (d === "0,6") return "Fins de semana";
  return (days || []).slice().sort((a, b) => a - b).map(x => WEEKDAYS[x][1]).join(", ");
}

// Tarefa com horário definido para o dia: prazo (dueDate) no dia, com hora, não concluída.
// Convenção do painel: "23:59" é o prazo só com data (captura rápida) — não conta como horário.
export function taskMinuteOn(t, dateStr) {
  if (isDone(t) || !t.dueDate) return null;
  const d = new Date(t.dueDate);
  if (isNaN(d.getTime()) || localDay(t.dueDate) !== dateStr) return null;
  const min = d.getHours() * 60 + d.getMinutes();
  return min === 23 * 60 + 59 ? null : min;
}

// Tudo o que entra na régua do dia: rotinas, compromissos da agenda e tarefas com horário.
// timed: com horário (ordenados); allDay: compromissos sem hora.
export function dayItems({ routines, events, tasks, dateStr }) {
  const timed = [], allDay = [];
  routinesFor(routines, dateStr).forEach(r => timed.push({ kind: "routine", key: `r${r.id}`, id: r.id, title: r.title, min: timeToMin(r.time), done: isRoutineDone(r, dateStr) }));
  (Array.isArray(events) ? events : []).filter(e => e.date === dateStr).forEach(e => {
    const min = timeToMin(e.time);
    const base = { kind: "event", key: `e${e.id}`, id: e.id, title: e.title, source: e.source, outlookAccount: e.outlookAccount, local: e.local };
    if (min === null) allDay.push(base); else timed.push({ ...base, min });
  });
  (Array.isArray(tasks) ? tasks : []).forEach(t => {
    const min = taskMinuteOn(t, dateStr);
    if (min !== null) timed.push({ kind: "task", key: `t${t.id}`, id: t.id, title: t.text, min, status: getStatus(t) });
  });
  const order = { event: 0, routine: 1, task: 2 };
  timed.sort((a, b) => a.min - b.min || order[a.kind] - order[b.kind] || String(a.title).localeCompare(String(b.title), "pt-BR"));
  return { timed, allDay };
}

// Faixas para a linha do tempo HORIZONTAL: cada item vira um cartão centrado no seu horário, acima ou abaixo da linha.
// Cartões que se tocariam vão para outra faixa. Ordem das faixas: acima 0, abaixo 0, acima 1, abaixo 1…
// Devolve os itens com { side: "above"|"below", level } e quantos níveis há de cada lado.
export function layoutLanes(items, { pxPerMin = 2.4, cardPx = 168, gap = 8, start = 0, padX = 0, width = Infinity } = {}) {
  const ends = []; // borda direita (px) do último cartão de cada faixa
  const out = items.map(i => ({ ...i }));
  out.forEach(it => {
    let left = padX + (it.min - start) * pxPerMin - cardPx / 2;
    // com largura definida (dia inteiro na tela), o cartão não vaza: a haste continua no horário exato
    if (Number.isFinite(width)) left = Math.max(2, Math.min(left, width - cardPx - 2));
    let idx = ends.findIndex(e => e <= left - gap);
    if (idx === -1) { idx = ends.length; ends.push(-Infinity); }
    ends[idx] = left + cardPx;
    it.left = left;
    it.side = idx % 2 === 0 ? "above" : "below";
    it.level = Math.floor(idx / 2);
  });
  return { items: out, above: Math.ceil(ends.length / 2), below: Math.floor(ends.length / 2) };
}

// Ícone do item pelo assunto do título (para bater o olho e reconhecer); sem correspondência, pelo tipo.
const ICON_RULES = [
  [/\b(academia|treino|treinar|musculacao|crossfit)\b/, "🏋️"],
  [/\b(corrida|correr)\b/, "🏃"],
  [/\b(cachorro|cao|dog)\b/, "🐕"],
  [/\b(caminhada|caminhar)\b/, "🚶"],
  [/\b(cafe)\b/, "☕"],
  [/\b(almoco|almocar|jantar|janta|lanche|refeicao)\b/, "🍽️"],
  [/\b(agua)\b/, "💧"],
  [/\b(remedio|vitamina|creatina|suplemento)s?\b/, "💊"],
  [/\b(e-?mails?)\b/, "📧"],
  [/\b(mercado|abertura|fechamento|bolsa|pregao|carteira)\b/, "📈"],
  [/\b(reuniao|call|ligar|ligacao)\b/, "📞"],
  [/\b(ler|leitura|livro|estudar|estudo|curso|aula)\b/, "📚"],
  [/\b(dormir|sono)\b/, "😴"],
  [/\b(acordar|despertar)\b/, "⏰"],
  [/\b(banho)\b/, "🚿"],
  [/\b(meditar|meditacao|oracao|orar|rezar)\b/, "🧘"],
  [/\b(pagar|pagamento|boleto)\b/, "💳"],
];
export function itemIcon(title, kind) {
  const t = String(title || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  const hit = ICON_RULES.find(([re]) => re.test(t));
  return hit ? hit[1] : kind === "event" ? "📅" : kind === "task" ? "✅" : "🔁";
}

// Períodos do dia (fundo colorido da linha do tempo), recortados na faixa visível
export const dayPeriods = ({ start, end }) =>
  [["dawn", "Madrugada", "🌌", 0, 360], ["morning", "Manhã", "🌅", 360, 720], ["afternoon", "Tarde", "☀️", 720, 1080], ["night", "Noite", "🌙", 1080, 1440]]
    .map(([key, label, icon, a, b]) => ({ key, label, icon, from: Math.max(a, start), to: Math.min(b, end) }))
    .filter(p => p.to > p.from);

// Faixa visível da linha do tempo, alinhada em horas cheias: padrão 06:00–23:00, ampliada para caber itens e o "agora".
export function timelineRange(items, nowMin, { defStart = 6 * 60, defEnd = 23 * 60 } = {}) {
  const mins = items.map(i => i.min);
  const first = Math.min(defStart, nowMin ?? defStart, ...(mins.length ? [Math.min(...mins)] : []));
  const last = Math.max(defEnd, nowMin ?? defEnd, ...(mins.length ? [Math.max(...mins) + BLOCK_MIN] : []));
  return { start: Math.floor(first / 60) * 60, end: Math.min(24 * 60, Math.ceil(last / 60) * 60) };
}
