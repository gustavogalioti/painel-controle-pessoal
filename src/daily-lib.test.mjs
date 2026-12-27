import assert from "node:assert/strict";
import * as L from "./daily-lib.js";
// "hoje" é o dia real: completeTask/deferTask gravam a hora atual, então datas fixas quebrariam com o tempo
const T = L.dateStr(), TM = L.addDays(T, 1), YD = L.addDays(T, -1), IN5 = L.addDays(T, 5);
const at = (day, h = 10) => { const [y, m, d] = day.split("-").map(Number); return new Date(y, m - 1, d, h, 20).toISOString(); };
const mk = (id, o = {}) => ({ id, text: "t" + id, status: "todo", done: false, date: "2026-09-01T10:00:00Z", ...o });

// bucket
assert.equal(L.bucketOf(mk(1, { status: "today" }), T), "today");
assert.equal(L.bucketOf(mk(2), T), "backlog");
assert.equal(L.bucketOf(mk(3, { plannedDate: TM }), T), "future");
assert.equal(L.bucketOf(mk(4, { plannedDate: YD }), T), "today", "pendência de dia anterior rola para hoje");
assert.equal(L.bucketOf(mk(5, { status: "standby" }), T), "standby");
assert.equal(L.bucketOf(mk(6, { inbox: true }), T), "backlog", "sem aba Caixa de Entrada: vale como pendente");
assert.equal(L.bucketOf(mk(6, { inbox: true, status: "today" }), T), "today"); // triada por fora (Kanban/Pedro)
assert.equal(L.bucketOf(mk(6, { inbox: true, status: "standby" }), T), "standby");
assert.equal(L.bucketOf(mk(7, { status: "done", doneAt: at(T) }), T), "today");
assert.equal(L.bucketOf(mk(8, { status: "done", doneAt: at(YD) }), T), "archive");
assert.equal(L.bucketOf({ id: 9, text: "x", done: true }, T), "archive"); // legado: só done:true, sem status/doneAt

// resumo sem divisão por zero
assert.equal(L.daySummary([], T).pct, 0);
let ts = [mk(1, { status: "today" }), mk(2, { status: "doing" }), mk(3, { status: "today" }), mk(4)];
assert.deepEqual([L.daySummary(ts, T).planned, L.daySummary(ts, T).remaining], [3, 3]);
ts = L.completeTask(ts, 1);
assert.equal(L.daySummary(ts, T).pct, 33);

// foco: máx 3, reordenar, remover
ts = [mk(1), mk(2), mk(3), mk(4)];
ts = L.setFocus(ts, 1, T); ts = L.setFocus(ts, 2, T); ts = L.setFocus(ts, 3, T);
assert.equal(L.setFocus(ts, 4, T), null);
assert.deepEqual(L.focusTasks(ts, T).map(t => t.id), [1, 2, 3]);
ts = L.moveFocus(ts, 3, -1, T);
assert.deepEqual(L.focusTasks(ts, T).map(t => t.id), [1, 3, 2]);
ts = L.reorderFocus(ts, 2, 1, T);
assert.deepEqual(L.focusTasks(ts, T).map(t => t.id), [2, 1, 3]);
ts = L.removeFocus(ts, 2, T);
assert.deepEqual(L.focusTasks(ts, T).map(t => t.id), [1, 3]);
assert.deepEqual(L.focusTasks(ts, T).map(t => t.focusOrder), [1, 2]);
assert.equal(L.focusTasks(ts, TM).length, 0); // expira no dia seguinte
assert.equal(L.getStatus(ts.find(t => t.id === 1)), "today");

// adiar preserva prazo real, registra histórico, sai do foco
ts = [mk(1, { status: "today", dueDate: `${T}T18:00`, focusDate: T, focusOrder: 1 })];
ts = L.deferTask(ts, 1, TM, T);
const d = ts[0];
assert.equal(d.dueDate, `${T}T18:00`);
assert.equal(d.plannedDate, TM); assert.equal(d.status, "todo");
assert.equal(d.deferredCount, 1); assert.equal(d.deferrals[0].to, TM); assert.equal(d.focusOrder, null);
assert.equal(L.bucketOf(d, T), "future");

// concluir/reabrir preservam doneAt
ts = L.completeTask([mk(1, { status: "today" })], 1);
const doneAtBefore = ts[0].doneAt;
ts = L.reopenTask(ts, 1, T);
assert.equal(ts[0].doneAt, doneAtBefore); assert.equal(ts[0].done, false); assert.equal(L.bucketOf(ts[0], T), "today");

// restore (desfazer exclusão)
const old = mk(9);
assert.equal(L.restoreTask([], old).length, 1);

// atenção
ts = [mk(1, { dueDate: `${YD}T10:00` }), mk(2, { dueDate: `${IN5}T10:00` }), mk(3, { status: "today", dueDate: `${YD}T10:00` })];
assert.deepEqual(L.needsAttention(ts, T).map(t => t.id), [1]);

// captura rápida
const q = L.newInboxTask({ text: " ligar ", tag: "", due: "" });
assert.equal(q.inbox, true); assert.equal(q.text, "ligar"); assert.deepEqual(q.tags, []);
assert.equal(L.newInboxTask({ text: "x", tag: "C2LZ", due: `${IN5}` }).dueDate, `${IN5}T23:59`);

// compromisso ↔ tarefa
const ev = { id: "g_abc", title: "Reunião", time: "14:00", date: T };
const et = L.newEventTask(ev, T);
assert.equal(et.eventLink.id, "g_abc"); assert.equal(et.plannedDate, T); assert.equal(L.bucketOf(et, T), "today");

// triagem: só pendentes soltos (sem tag/prazo/plano), nunca concluídas/standby/já na caixa

// contadores por status (Kanban); concluídas = só hoje; standby fora
ts = [mk(1, { status: "now" }), mk(2, { status: "today" }), mk(3, { status: "today" }), mk(4), mk(5, { inbox: true }), mk(6, { status: "doing" }),
      mk(7, { status: "standby" }), mk(8, { status: "done", done: true, doneAt: at(T, 9) }),
      mk(9, { status: "done", done: true, doneAt: at(YD, 9) })];
assert.deepEqual(L.statusCounts(ts, T), { now: 1, today: 2, todo: 2, doing: 1, done: 1 });

// mover para (regras do Kanban)
ts = [mk(1, { inbox: true, focusDate: T, focusOrder: 1 }), mk(2, { status: "today" })];
let mvd = L.moveToStatus(ts, 1, "doing", T).find(t => t.id === 1);
assert.equal(mvd.status, "doing"); assert.equal(mvd.plannedDate, T); assert.ok(mvd.startedAt); assert.equal(mvd.inbox, false);
assert.equal(L.bucketOf(mvd, T), "today");
const startedOnce = mvd.startedAt;
assert.equal(L.moveToStatus([mvd], 1, "doing", T)[0].startedAt, startedOnce, "não reinicia startedAt");
mvd = L.moveToStatus(L.moveToStatus(ts, 2, "now", T), 2, "todo", T).find(t => t.id === 2);
assert.equal(mvd.status, "todo"); assert.equal(mvd.plannedDate, null); assert.equal(L.bucketOf(mvd, T), "backlog");
assert.equal(L.moveToStatus(ts, 1, "todo", T).find(t => t.id === 1).focusOrder, null, "sair do dia tira do foco");
assert.equal(L.moveToStatus(ts, 1, "now", T).find(t => t.id === 1).focusOrder, 1, "continuar no dia mantém o foco");

// atualizações: acumulam no mesmo formato do Kanban; vazio é ignorado
const when = new Date(2026, 9, 6, 14, 32);
ts = L.addUpdate([mk(1, { updates: [{ text: "antiga", date: "01/10/2026, 09:00:00" }] })], 1, "  falei com o fornecedor  ", when);
assert.equal(ts[0].updates.length, 2); assert.equal(ts[0].updates[1].text, "falei com o fornecedor");
assert.equal(ts[0].updates[1].at, when.toISOString()); assert.match(ts[0].updates[1].date, /06\/10\/2026/);
assert.equal(L.addUpdate(ts, 1, "   ")[0].updates.length, 2);
assert.equal(L.addUpdate([mk(2)], 2, "primeira")[0].updates.length, 1); // tarefa sem `updates`

// destino da tarefa nova
assert.equal(L.newTask({ text: "a" }, T).status, "todo"); assert.equal(L.newTask({ text: "a" }, T).inbox, false);
const nd = L.newTask({ text: "b", dest: "now", tag: "C2LZ" }, T);
assert.equal(nd.status, "now"); assert.equal(nd.plannedDate, T); assert.equal(nd.inbox, false); assert.deepEqual(nd.tags, ["C2LZ"]); assert.equal(L.bucketOf(nd, T), "today");
assert.equal(L.newTask({ text: "c", dest: "todo" }, T).plannedDate, null);
assert.ok(L.newTask({ text: "d", dest: "doing" }, T).startedAt);
assert.equal(L.newTask({ text: "e", dest: "lixo" }, T).status, "todo", "destino inválido cai em Pendente");

// editar / remover atualização (por índice da lista original)
ts = [mk(1, { updates: [{ text: "a", date: "d1", at: "2026-10-01T10:00:00.000Z" }, { text: "b", date: "d2", at: "2026-10-02T10:00:00.000Z" }, { text: "legado", date: "d3" }] })];
let eu = L.editUpdate(ts, 1, 1, "  b corrigida ", when);
assert.equal(eu[0].updates[1].text, "b corrigida"); assert.equal(eu[0].updates[1].editedAt, when.toISOString());
assert.equal(eu[0].updates[0].text, "a"); assert.equal(eu[0].updates[1].date, "d2", "mantém a data original");
assert.equal(L.editUpdate(ts, 1, 1, "  ")[0].updates[1].text, "b", "texto vazio não apaga");
assert.equal(L.editUpdate(ts, 1, 9, "x")[0].updates.length, 3, "índice inválido é ignorado");
assert.deepEqual(L.removeUpdate(ts, 1, 0)[0].updates.map(u => u.text), ["b", "legado"]);
assert.equal(L.removeUpdate(ts, 1, 7)[0].updates.length, 3);
assert.equal(L.removeUpdate([mk(2)], 2, 0)[0].updates, undefined); // sem `updates`: tarefa intacta
assert.equal(L.lastActivity(ts[0]), Math.max(new Date(ts[0].date).getTime(), new Date("2026-10-02T10:00:00.000Z").getTime()));
assert.equal(L.lastActivity({}), 0);

// visão geral: ordem dos status, sem concluídas; prioridade e atividade dentro do status
ts = [
  mk(1, { status: "standby" }), mk(2), mk(3, { status: "doing" }), mk(4, { status: "today" }), mk(5, { status: "now" }),
  mk(6, { status: "done", done: true }), mk(7, { status: "today", prio: "alta" }), mk(8, { status: "now", prio: "baixa" }),
  mk(9, { status: "today", updates: [{ text: "x", date: "d", at: "2099-01-01T00:00:00.000Z" }] }),
  { id: 10, text: "legado", done: true }, // só done:true (sem status) → concluída
  { id: 11, text: "legado pendente" },      // sem status → todo
];
assert.deepEqual(L.overviewRows(ts).map(t => t.id), [5, 8, 7, 9, 4, 3, 2, 11, 1], "now(normal, baixa) → today(alta, mais recente, resto) → doing → todo → standby");
assert.ok(!L.overviewRows(ts).some(t => t.id === 6 || t.id === 10), "concluídas fora");
assert.equal(L.lastUpdate(mk(1, { updates: [{ text: "a" }, { text: "b" }] })).text, "b");
assert.equal(L.lastUpdate(mk(1)), null);
assert.equal(L.lastUpdate({ id: 1 }), null);

// one pager: filtro por tag (sem diferenciar maiúsculas) e tag padrão
const tg = [mk(1, { tags: ["Pessoal"] }), mk(2, { tags: ["C2LZ", "pessoal"] }), mk(3, { tags: [] }), { id: 4, text: "sem campo tags" }, mk(5, { tags: ["c2"] })];
assert.deepEqual(L.rowsWithTag(tg, "PESSOAL").map(t => t.id), [1, 2], "ignora maiúsculas e aceita mais de uma tag na tarefa");
assert.deepEqual(L.rowsWithTag(tg, " c2 ").map(t => t.id), [5], "exato: c2 não casa com C2LZ");
assert.deepEqual(L.rowsWithTag(tg, "").map(t => t.id), [], "tag vazia não casa com nada");
assert.equal(L.hasTag({ id: 9 }, "x"), false);
assert.equal(L.pickDefaultTag(["Pessoal", "c2", "C2LZ"], "C2"), "c2", "prefere o nome exato");
assert.equal(L.pickDefaultTag(["Pessoal", "C2LZ"], "c2"), "C2LZ", "sem exato, usa a que começa com c2");
assert.equal(L.pickDefaultTag(["Estudos"], "Pessoal"), "Pessoal", "sem nenhuma, mantém o nome desejado");
assert.equal(L.pickDefaultTag([], "C2"), "C2");

// ── rotinas / régua do dia ──
assert.equal(L.timeToMin("08:30"), 510); assert.equal(L.timeToMin("0:05"), 5); assert.equal(L.timeToMin("23:59"), 1439);
assert.equal(L.timeToMin("24:00"), null); assert.equal(L.timeToMin("8h30"), null); assert.equal(L.timeToMin(""), null); assert.equal(L.timeToMin(undefined), null);
assert.equal(L.minToTime(510), "08:30"); assert.equal(L.minToTime(5), "00:05");
assert.equal(L.weekdayOf("2026-12-08"), 2, "08/12/2026 é terça");
assert.equal(L.weekdayOf("2026-12-06"), 0, "06/12/2026 é domingo");

// criar rotina valida os campos
assert.equal(L.newRoutine({ title: "  ", time: "08:00", days: [1] }), null, "sem título");
assert.equal(L.newRoutine({ title: "x", time: "", days: [1] }), null, "sem horário");
assert.equal(L.newRoutine({ title: "x", time: "08:00", days: [] }), null, "sem dias");
const rt = L.newRoutine({ title: " Academia ", time: "6:30", days: [5, 1, 1, 3, 9] });
assert.equal(rt.title, "Academia"); assert.equal(rt.time, "06:30"); assert.deepEqual(rt.days, [1, 3, 5], "ordena, remove repetidos e inválidos");
assert.deepEqual(rt.doneDates, []);

// rotinas do dia: só nos dias escolhidos, ordenadas por horário
const R = [{ id: 1, title: "B", time: "09:00", days: [2] }, { id: 2, title: "A", time: "07:00", days: [2, 3] }, { id: 3, title: "C", time: "08:00", days: [0, 6] }, { id: 4, title: "D", time: "xx", days: [2] }];
assert.deepEqual(L.routinesFor(R, "2026-12-08").map(r => r.id), [2, 1], "terça: 07:00 antes de 09:00; ignora horário inválido e outros dias");
assert.deepEqual(L.routinesFor(R, "2026-12-09").map(r => r.id), [2], "quarta");
assert.deepEqual(L.routinesFor(null, "2026-12-08"), []);

// feita por dia (não vaza para outros dias) e limite de histórico
let R2 = L.toggleRoutineDone(R, 1, "2026-12-08");
assert.equal(L.isRoutineDone(R2.find(r => r.id === 1), "2026-12-08"), true);
assert.equal(L.isRoutineDone(R2.find(r => r.id === 1), "2026-12-15"), false, "outro dia segue pendente");
assert.equal(L.isRoutineDone(L.toggleRoutineDone(R2, 1, "2026-12-08").find(r => r.id === 1), "2026-12-08"), false, "desmarcar");
let many = [{ id: 1, title: "x", time: "08:00", days: [1], doneDates: Array.from({ length: 95 }, (_, i) => `2026-01-${String(i % 28 + 1).padStart(2, "0")}-${i}`) }];
assert.equal(L.toggleRoutineDone(many, 1, "2026-12-08")[0].doneDates.length, 90);

// rótulo dos dias
assert.equal(L.daysLabel([0, 1, 2, 3, 4, 5, 6]), "Todos os dias"); assert.equal(L.daysLabel([5, 4, 3, 2, 1]), "Dias úteis");
assert.equal(L.daysLabel([6, 0]), "Fins de semana"); assert.equal(L.daysLabel([5, 1, 3]), "Seg, Qua, Sex");

// tarefa com horário: prazo no dia com hora (23:59 = só data), não concluída
const D = "2026-12-08";
assert.equal(L.taskMinuteOn(mk(1, { dueDate: `${D}T14:30` }), D), 870);
assert.equal(L.taskMinuteOn(mk(1, { dueDate: `${D}T23:59` }), D), null, "23:59 é prazo só com data");
assert.equal(L.taskMinuteOn(mk(1, { dueDate: `${D}T00:00` }), D), 0, "meia-noite é horário válido");
assert.equal(L.taskMinuteOn(mk(1, { dueDate: "2026-12-09T14:30" }), D), null, "outro dia");
assert.equal(L.taskMinuteOn(mk(1, { dueDate: `${D}T14:30`, status: "done", done: true }), D), null, "concluída não aparece");
assert.equal(L.taskMinuteOn(mk(1), D), null); assert.equal(L.taskMinuteOn(mk(1, { dueDate: "lixo" }), D), null);

// itens do dia: rotinas + agenda + tarefas, ordenados; dia todo separado
const evs = [{ id: "g1", title: "Reunião", date: D, time: "09:00", source: "google" }, { id: "g2", title: "Feriado", date: D, time: "" }, { id: "g3", title: "Outro dia", date: "2026-12-09", time: "10:00" }];
const tks = [mk(1, { text: "Ligar", dueDate: `${D}T07:00` }), mk(2, { text: "Sem hora", dueDate: `${D}T23:59` }), mk(3, { text: "Feita", dueDate: `${D}T08:00`, status: "done", done: true })];
const di = L.dayItems({ routines: R, events: evs, tasks: tks, dateStr: D });
assert.deepEqual(di.timed.map(i => `${i.kind}:${L.minToTime(i.min)}`), ["routine:07:00", "task:07:00", "event:09:00", "routine:09:00"], "por horário; no mesmo horário: compromisso, rotina, tarefa");
assert.deepEqual(di.allDay.map(i => i.title), ["Feriado"], "compromisso sem hora vai para 'dia todo'");
assert.equal(L.dayItems({ routines: null, events: null, tasks: null, dateStr: D }).timed.length, 0);

// faixas da linha do tempo horizontal (cartão de 168px centrado no horário, 2,4 px/min)
const mkI = (min, k) => ({ key: k, min });
let lanes = L.layoutLanes([mkI(540, "a"), mkI(540, "b"), mkI(545, "c"), mkI(700, "d")]);
assert.deepEqual(lanes.items.map(i => [i.key, i.side, i.level]), [["a", "above", 0], ["b", "below", 0], ["c", "above", 1], ["d", "above", 0]], "a/b/c se tocam → 3 faixas; d está longe e volta para a faixa de cima");
assert.deepEqual([lanes.above, lanes.below], [2, 1]);
lanes = L.layoutLanes([mkI(540, "a"), mkI(540 + 75, "b")]);
assert.deepEqual(lanes.items.map(i => [i.side, i.level]), [["above", 0], ["above", 0]], "75 min × 2,4px = 180px: cabem na mesma faixa, com respiro de 8px");
lanes = L.layoutLanes([mkI(540, "a"), mkI(540 + 70, "b")]);
assert.deepEqual(lanes.items.map(i => [i.side, i.level]), [["above", 0], ["below", 0]], "70 min = 168px: cartões encostariam sem respiro → outra faixa");
lanes = L.layoutLanes([mkI(540, "a"), mkI(540 + 60, "b")]);
assert.deepEqual(lanes.items.map(i => [i.side, i.level]), [["above", 0], ["below", 0]], "60 min = 144px < 168px: cartões se tocariam → outra faixa");
assert.deepEqual(L.layoutLanes([]), { items: [], above: 0, below: 0 });
assert.deepEqual(L.layoutLanes([mkI(0, "x")]).items[0].side, "above");
// o tamanho do cartão e a escala mudam o resultado (parâmetros respeitados)
assert.deepEqual(L.layoutLanes([mkI(540, "a"), mkI(570, "b")], { pxPerMin: 10, cardPx: 100 }).items.map(i => i.side), ["above", "above"], "30 min × 10px = 300px: cabem na mesma faixa");

// faixa visível
{
  const fit = L.layoutLanes([{ min: 360 }, { min: 1380 }], { pxPerMin: 0.3, cardPx: 80, start: 360, padX: 18, width: 342 });
  assert.deepEqual(fit.items.map(i => i.left), [2, 260], "cartões das pontas ficam dentro da largura");
  assert.equal(L.itemIcon("Revisar e-mails", "routine"), "📧");
  assert.equal(L.itemIcon("Tomar remédio", "routine"), "💊");
  assert.equal(L.itemIcon("Qualquer", "task"), "✅");
  assert.deepEqual(L.dayPeriods({ start: 360, end: 1380 }).map(p => p.key), ["morning", "afternoon", "night"]);
}
assert.deepEqual(L.timelineRange([], 600), { start: 360, end: 1380 }, "padrão 06–23");
assert.deepEqual(L.timelineRange([{ min: 5 * 60 + 10 }], 600), { start: 300, end: 1380 }, "estende para cima");
assert.deepEqual(L.timelineRange([{ min: 22 * 60 + 45 }], 600), { start: 360, end: 1440 }, "estende para baixo (22:45 + bloco) e limita em 24h");
assert.deepEqual(L.timelineRange([], 30), { start: 0, end: 1380 }, "o agora (00:30) entra na faixa");

// util
assert.equal(L.fmtMin(10), "10 min"); assert.equal(L.fmtMin(90), "1h30"); assert.equal(L.fmtMin(120), "2h"); assert.equal(L.fmtMin(""), "");
assert.equal(L.addDays("2026-10-31", 1), "2026-11-01"); // virada de mês com data fixa (função pura)
assert.equal(L.timerElapsedMs({ accumMs: 1000, running: true, startedAt: 5000 }, 8000), 4000);
console.log("daily-lib OK");

// rolagem automática de dias
{
  const base = [mk(1, { status: "today", plannedDate: YD }), mk(2, { status: "todo", plannedDate: IN5 }), mk(3, { status: "todo", plannedDate: YD }),
    mk(4, { status: "done", doneAt: at(YD), plannedDate: YD }), mk(5, { status: "standby", plannedDate: YD }), mk(6, { status: "doing", plannedDate: L.addDays(T, -3) }), mk(7)];
  const r = L.rollOver(base, T);
  assert.equal(r[0].plannedDate, T); assert.equal(r[0].rolledFrom, YD); assert.equal(r[0].status, "today");
  assert.equal(r[1].plannedDate, IN5, "futuro não mexe");
  assert.equal(r[2].status, "today", "pendente planejada p/ ontem vira De hoje"); assert.equal(r[2].plannedDate, T);
  assert.equal(r[3], base[3], "concluída não rola"); assert.equal(r[4], base[4], "stand by não rola"); assert.equal(r[6], base[6], "sem data não rola");
  assert.equal(r[5].status, "doing"); assert.equal(r[5].rolledFrom, L.addDays(T, -3));
  assert.equal(L.rollOver(r, T), r, "idempotente (mesma referência)");
  const r2 = L.rollOver(r, L.addDays(T, 1));
  assert.equal(r2[0].rolledFrom, YD, "mantém o dia de origem"); assert.equal(r2[0].rolledCount, 2);
  assert.deepEqual(L.doneOn(base, YD).map(t => t.id), [4]);
  assert.deepEqual(L.plannedOn(base, IN5).map(t => t.id), [2]);
}
console.log("daily-lib: rolagem ok");
