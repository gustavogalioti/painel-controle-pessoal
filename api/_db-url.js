// Qual banco este deploy usa.
// Produção e desenvolvimento local: DATABASE_URL. Preview da Vercel (VERCEL_ENV=preview): SOMENTE
// PREVIEW_DATABASE_URL — e se ela não existir, recusa em vez de cair no banco de produção
// (o preview roda código ainda não revisado e não pode tocar nos dados reais).
export function databaseUrl(env = process.env) {
  if (env.VERCEL_ENV === "preview") {
    if (!env.PREVIEW_DATABASE_URL) throw new Error("preview_sem_banco_isolado");
    return env.PREVIEW_DATABASE_URL;
  }
  return env.DATABASE_URL;
}
