import assert from "node:assert/strict";
import { fetchAllGoogleEvents } from "./_google-pages.js";

const mkFetch = (total, { failPage = 0, infinite = false } = {}) => {
  const calls = [];
  const fn = async (url) => {
    calls.push(url);
    const u = new URL(url);
    const size = Number(u.searchParams.get("maxResults")), start = Number(u.searchParams.get("pageToken") || 0);
    if (failPage && start / size + 1 === failPage) return { ok: false, status: 500, text: async () => "boom" };
    const items = Array.from({ length: Math.max(0, Math.min(size, total - start)) }, (_, i) => ({ id: "e" + (start + i) }));
    const more = infinite || start + size < total;
    return { ok: true, json: async () => ({ items, ...(more ? { nextPageToken: String(start + size) } : {}) }) };
  };
  return { fn, calls };
};
const base = "https://www.googleapis.com/calendar/v3/calendars/primary/events?timeMin=a&timeMax=b&singleEvents=true";

{
  const { fn, calls } = mkFetch(600);
  const r = await fetchAllGoogleEvents(base, "tok", { fetchImpl: fn });
  assert.equal(r.ok, true);
  assert.equal(r.items.length, 600, "todas as páginas (antes: 250)");
  assert.equal(calls.length, 3);
  assert.equal(new Set(r.items.map((i) => i.id)).size, 600, "sem repetidos");
}
{
  const { fn } = mkFetch(250);
  const r = await fetchAllGoogleEvents(base, "tok", { fetchImpl: fn });
  assert.equal(r.items.length, 250);
  assert.equal(r.ok, true, "exatamente 250 e sem próxima página: completo");
}
{
  const { fn } = mkFetch(600, { failPage: 2 });
  const r = await fetchAllGoogleEvents(base, "tok", { fetchImpl: fn });
  assert.equal(r.ok, false, "página com erro → incompleto");
  assert.deepEqual(r.items, [], "nunca devolve parcial");
}
{
  const { fn } = mkFetch(0, { infinite: true });
  const r = await fetchAllGoogleEvents(base, "tok", { fetchImpl: fn, maxPages: 3 });
  assert.equal(r.ok, false, "passou do limite de páginas → incompleto, nunca cortado em silêncio");
  assert.equal(r.truncated, true);
}
console.log("_google-pages.test.mjs: todos os testes passaram");
