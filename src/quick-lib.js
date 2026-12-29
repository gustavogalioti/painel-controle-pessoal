// Lançamento rápido do Diário: reconhece dia/hora em português dentro do texto ("lembrar amanhã 15h ligar pro Bruno").
const pad = n => String(n).padStart(2, "0");
export const ymd = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const addDays = (d, n) => { const x = new Date(d.getFullYear(), d.getMonth(), d.getDate() + n); return x; };
const WD = { domingo: 0, segunda: 1, terca: 2, quarta: 3, quinta: 4, sexta: 5, sabado: 6 };
const WD_NAMES = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"];
const norm = s => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

export const isReminderPhrase = s => /^\s*(me\s+)?lembr(ar|e|ete)\b/i.test(s);

// → { text, date: "YYYY-MM-DD"|null, time: "HH:MM"|null, matched }
export function parseWhen(input, now = new Date()) {
  let t = String(input || "");
  let date = null, time = null, matched = false;
  const cut = re => { const m = t.match(re); if (m) { t = t.replace(re, " "); matched = true; } return m; };

  t = t.replace(/^\s*(?:me\s+)?lembr(?:ar|e|ete)(?:\s*[:\-–])?\s*(?:de\s+|que\s+|para\s+|pra\s+)?/i, "");

  // relativo: "daqui a 2 horas", "daqui 30 min"
  let m = cut(/(?<![\p{L}\d])daqui\s+a?\s*(\d{1,3})\s*(min(?:utos?)?|h(?:oras?)?)(?![\p{L}\d])/iu);
  if (m) {
    const n = parseInt(m[1], 10), mins = /^h/i.test(m[2]) ? n * 60 : n;
    const d = new Date(now.getTime() + mins * 60000);
    return { text: clean(t), date: ymd(d), time: `${pad(d.getHours())}:${pad(d.getMinutes())}`, matched: true };
  }

  // hora
  if (cut(/(?<![\p{L}\d])meio[\s-]?dia(?![\p{L}\d])/iu)) time = "12:00";
  else {
    m = cut(/(?:(?<![\p{L}\d])[àa]s?\s+)?(?<![\p{L}\d])([01]?\d|2[0-3])(?::([0-5]\d)|\s?h(?:\s?([0-5]\d))?)(?![\p{L}\d])/iu);
    if (m) time = `${pad(parseInt(m[1], 10))}:${m[2] || m[3] || "00"}`;
  }

  // dia
  if (cut(/(?<![\p{L}\d])depois\s+de\s+amanh[ãa](?![\p{L}\d])/iu)) date = ymd(addDays(now, 2));
  else if (cut(/(?<![\p{L}\d])amanh[ãa](?![\p{L}\d])/iu)) date = ymd(addDays(now, 1));
  else if (cut(/(?<![\p{L}\d])hoje(?![\p{L}\d])/iu)) date = ymd(now);
  else {
    m = cut(/(?<![\p{L}\d])(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?(?![\p{L}\d])/u);
    if (m) {
      const dd = parseInt(m[1], 10), mm = parseInt(m[2], 10) - 1;
      let yy = m[3] ? parseInt(m[3], 10) : now.getFullYear(); if (yy < 100) yy += 2000;
      let d = new Date(yy, mm, dd);
      if (!m[3] && d < new Date(now.getFullYear(), now.getMonth(), now.getDate())) d = new Date(yy + 1, mm, dd);
      date = ymd(d);
    } else if ((m = cut(/(?<![\p{L}\d])dia\s+(\d{1,2})(?![\p{L}\d])/iu))) {
      const dd = parseInt(m[1], 10);
      let d = new Date(now.getFullYear(), now.getMonth(), dd);
      if (d < new Date(now.getFullYear(), now.getMonth(), now.getDate())) d = new Date(now.getFullYear(), now.getMonth() + 1, dd);
      date = ymd(d);
    } else {
      const re = /(?<![\p{L}\d])(?:(?:na|no|pr[óo]xim[ao])\s+)?(segunda|ter[çc]a|quarta|quinta|sexta|s[áa]bado|domingo)(?:-feira)?(?![\p{L}\d])/iu;
      m = t.match(re);
      if (m) {
        t = t.replace(re, " "); matched = true;
        const target = WD[norm(m[1])];
        let diff = (target - now.getDay() + 7) % 7; if (diff === 0) diff = 7;
        date = ymd(addDays(now, diff));
      }
    }
  }

  // só hora → hoje se ainda não passou, senão amanhã
  if (time && !date) {
    const [h, mi] = time.split(":").map(Number);
    const at = new Date(now.getFullYear(), now.getMonth(), now.getDate(), h, mi);
    date = ymd(at > now ? now : addDays(now, 1));
  }
  return { text: clean(t), date, time, matched };
}

function clean(s) {
  return s.replace(/\s+/g, " ").replace(/^\s*(?:[,;:\-–]|\bàs?\b|\bde\b|\bpara\b|\bpra\b)\s*/i, "").replace(/\s*(?:[,;:\-–]|\bàs?\b|\bpara\b)\s*$/i, "").trim();
}

// "hoje · 15:00", "amanhã", "sex 01/01 · 10:00"
export function fmtWhen(date, time, now = new Date()) {
  if (!date) return time || "";
  const today = ymd(now), tom = ymd(addDays(now, 1));
  const d = new Date(date + "T12:00:00");
  const label = date === today ? "hoje" : date === tom ? "amanhã" : `${WD_NAMES[d.getDay()]} ${pad(d.getDate())}/${pad(d.getMonth() + 1)}`;
  return time ? `${label} · ${time}` : label;
}

// Para o card do lembrete: quando vence (Date) ou null
export const dueOf = r => (r && r.schedDate ? new Date(`${r.schedDate}T${r.schedTime || "23:59"}:00`) : null);

// Em que grupo o lembrete pendente cai
export function reminderGroup(r, now = new Date()) {
  const due = dueOf(r);
  if (!due) return "sem";
  if (due < now) return "atrasado";
  const today = ymd(now), tom = ymd(addDays(now, 1));
  if (r.schedDate === today) return "hoje";
  if (r.schedDate === tom) return "amanha";
  return "proximos";
}

// Adiar: "1h" (daqui a uma hora) ou "amanha" (amanhã, mesma hora ou 09:00)
export function snooze(r, kind, now = new Date()) {
  if (kind === "1h") { const d = new Date(now.getTime() + 3600000); return { date: ymd(d), time: `${pad(d.getHours())}:${pad(d.getMinutes())}` }; }
  return { date: ymd(addDays(now, 1)), time: r.schedTime || "09:00" };
}
