// Lê TODAS as páginas de uma listagem do Google Agenda (nextPageToken). Nunca devolve resultado
// parcial como se fosse completo: se uma página falhar ou passar do limite, `ok` é false.
// (O painel apaga a cópia local de eventos que não aparecem na listagem do Google — um resultado
// cortado em 250 faria compromissos reais sumirem.)
export async function fetchAllGoogleEvents(baseUrl, token, { maxPages = 10, pageSize = 250, fetchImpl = fetch } = {}) {
  const items = [];
  let pageToken = null;
  for (let page = 0; page < maxPages; page++) {
    const url = `${baseUrl}&maxResults=${pageSize}${pageToken ? `&pageToken=${encodeURIComponent(pageToken)}` : ""}`;
    const r = await fetchImpl(url, { headers: { Authorization: `Bearer ${token}` } });
    if (!r.ok) return { ok: false, status: r.status, detail: await r.text().catch(() => ""), items: [] };
    const d = await r.json();
    items.push(...(d.items || []));
    pageToken = d.nextPageToken;
    if (!pageToken) return { ok: true, items };
  }
  return { ok: false, status: 413, detail: "too_many_events", truncated: true, items: [] };
}
