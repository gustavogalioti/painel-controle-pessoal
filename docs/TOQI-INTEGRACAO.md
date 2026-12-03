# Integração da Toqi com o painel

Endpoint único: `https://<painel>/api/toqi?action=<ação>` — chamada de servidor para servidor (sem CORS).
Código: `api/toqi.js` (rota), `api/_toqi-lib.js` (regras), `api/_kv-cas.js` (gravação com versão), `scripts/toqi-token.mjs` (tokens).
Testes: `node api/_toqi.test.mjs` (também em `npm test`).

## Credencial

- Token próprio `tq_…`, enviado em `Authorization: Bearer tq_…`. **Não** reaproveita `CHATGPT_API_SECRET`, `JARBAS_API_KEY` nem a sessão do painel. Nunca vai na URL.
- No banco fica só o **hash SHA-256** (tabela `integration_tokens`), com escopos, validade opcional, `revoked_at` e `last_used_at`. Revogar vale **na hora**, sem deploy.
- Nenhuma variável de ambiente nova. As tabelas são criadas sozinhas no primeiro uso.
- Gerar/listar/revogar — na sua máquina, com `DATABASE_URL` no ambiente (ex.: `vercel env pull .env.local`):

```bash
node scripts/toqi-token.mjs create --name Toqi --days 365
node scripts/toqi-token.mjs list
node scripts/toqi-token.mjs revoke <id>
```

O token aparece uma única vez na tela. Copie direto para o cofre de segredos da Toqi (nunca para chat/GitHub).

### Escopos

| Escopo | Permite |
|---|---|
| `diary:read` | ler todo o diário (paginado) e as novidades do diário |
| `diary:append` | **acrescentar** entradas (sem editar nem apagar) |
| `tasks:read` / `tasks:write` | ler / criar, atualizar, concluir e registrar avanço (sem apagar) |
| `agenda:read` / `agenda:write` | ler / criar, alterar e cancelar compromissos |

Fora do alcance: contas, documentos, ideias, tokens do Google/Outlook, `/api/db`, exclusão de tarefas e de diário.

## Ações

Leitura (`GET`): `diary_list`, `tasks_list`, `agenda_list`, `changes`
Escrita (`POST` JSON; exige `Idempotency-Key`): `diary_append`, `task_create`, `task_update`, `task_complete`, `task_progress`, `agenda_create`, `agenda_update`, `agenda_cancel`; `changes_ack` não precisa de chave.

- **Leitura**: `limit` (até 200) e `offset`; `diary_list` aceita `from`, `to` (AAAA-MM-DD), `q`, `tag`; `tasks_list` aceita `status`, `tag`, `q`; `agenda_list` aceita `from`, `to` (até 120 dias), `q`. Todo item vem com `id` e `hash`.
- **Idempotência**: `Idempotency-Key` (8–128 caracteres). Repetir a mesma chamada devolve a mesma resposta (`Idempotent-Replay: true`) sem refazer a ação. Uma chave só vale para uma ação. Erros não "queimam" a chave. Se a chamada ainda estiver rodando: `409 request_in_progress`.
  - **Falha ao registrar a resposta**: a ação já aconteceu, então a Toqi recebe o sucesso mesmo assim (o registro é tentado 3 vezes). Se mesmo assim ela repetir a chamada depois de 30 s, **nada duplica**: cada item criado guarda uma marca derivada da chave (`ik`) e a repetição devolve o item existente (`deduplicated:true`); avanços de tarefa têm a mesma marca; atualizar/concluir/cancelar são idempotentes por natureza (já estar como pedido = sucesso); o evento do Google é criado com um id derivado da chave, então repetir não cria um segundo.
- **Conflito com o que você mexe**: `task_update`, `task_*`, `agenda_update` e `agenda_cancel` aceitam `expected_hash` (o `hash` lido). Se o item mudou desde então: `409 item_changed` com a versão atual, e nada é gravado.
- **Diário**: `diary_append {text, mood?, tag?, type?}`. A entrada fica marcada `by:"toqi"`.
- **Tarefas**: `task_create {text, prio?, tags?, dueDate?}` (sem tag e sem prazo vai para a Caixa de Entrada); `task_update {id, fields:{text,prio,tags,dueDate,status}}`; `task_complete {id}`; `task_progress {id, text}` (grava em `updates`, o mesmo campo da tela).
- **Agenda**: `agenda_create {title, date, time?, local?, notes?, cat?}`; `agenda_update {id, fields, confirm, recurrence_scope?, notify_guests?}`; `agenda_cancel {id, confirm, recurrence_scope?, notify_guests?}`.
  - Sem `confirm:true`, responde `409 confirmation_required` com uma prévia (antes/depois, quantos convidados serão avisados). A Toqi mostra isso a você e só repete com `confirm:true` se você confirmar.
  - O **Google Agenda é alterado primeiro**; se ele recusar, nada muda no painel (não ficam divergentes). Só depois o espelho local é atualizado.
  - Convidados são avisados (`sendUpdates=all`) quando existem; `notify_guests:false` desliga.
  - **Falha parcial**: se o Google foi alterado mas o espelho local falhou, a resposta é `503 local_mirror_failed` dizendo o que já aconteceu (`google: updated|deleted`). Repetir a mesma chamada (mesma `Idempotency-Key`) conclui só o que falta — o Google não é alterado nem os convidados reavisados de novo. Enquanto isso, `agenda_list` marca `out_of_sync:true` nos compromissos cujo título/dia/hora diferem entre o painel e o Google. Cancelar algo que já não existe (com `confirm:true`) responde sucesso com `already_gone:true`; sem `confirm`, continua `404`.
  - Evento recorrente: `recurrence_scope:"instance"` (só esta ocorrência) é obrigatório; para cancelar a série inteira, `"series"`. Alterar a série não é permitido por aqui.
  - Cancelado = removido do Google e movido para `events_v1_trash_v1` (recuperável), marcado `deletedBy:"toqi"`.
  - Compromissos do **Outlook são só leitura** (`outlook_read_only`).
  - Eventos que só existem no Google têm id `g_<id>` e também podem ser alterados/cancelados.
- **Novidades**: `changes?source=diary|tasks|agenda` devolve `created`, `updated` e `deleted` desde o último `changes_ack`, mais um `cursor`. A Toqi processa e envia `changes_ack {source, cursor}`; se não confirmar, a próxima consulta repete os mesmos itens (nada se perde; cada item tem `id` e `hash`, então reprocessar é seguro). Na primeira consulta (`initial:true`) faça a leitura completa pelas ações `*_list` e confirme o cursor. A agenda considera de 7 dias atrás a 90 dias à frente e **só é comparada com a lista completa do Google**: se o Google estiver desconectado (`409 google_not_connected`) ou a leitura vier incompleta (`502 google_incomplete`), a consulta é recusada em vez de inventar compromissos apagados. Detecta qualquer edição, inclusive no meio de textos longos.

## Segurança e registro

- Auditoria na tabela `integration_audit` (90 dias): horário, token, id da requisição, ação, tipo e id do item, resultado, **nomes dos campos e tamanhos** — nunca o conteúdo. Erros inesperados respondem só `internal_error`.
- Limites: 120 leituras e 30 escritas por minuto por token; 5 tentativas com token inválido por 10 min por IP.
- Corpo máximo de 64 KB. Coleção ilegível no banco nunca é sobrescrita (`corrupt_collection`).

## Gravação concorrente (painel × Toqi)

- Cada coleção é um JSON em `sync_kv`. A Toqi grava com **compare-and-swap** em `updated_at` e refaz se o painel gravou no meio.
- O painel (`useKV`) agora também grava informando a versão que leu. Se outra escrita passou na frente, o servidor responde `409` e o painel **mescla por id** (`src/kv-merge-lib.js`) em vez de sobrescrever. Itens que a Toqi criou aparecem na aba aberta; o que você apagou ou editou continua valendo.
- **Todos os escritores** passam pela mesma regra: painel (`useKV`), Toqi, Jarbas e ChatGPT. Os dois últimos usam `kvReadTracked`/`kvWriteTracked` (`api/_kv-cas.js`): a leitura guarda a versão (a *primeira* leitura da requisição) e a gravação só vale se a linha ainda estiver nela; se não, relê e mescla em vez de sobrescrever.
- A mescla (`src/kv-merge-lib.js`, a mesma no navegador e no servidor) é de três vias e recursiva: por item (`id`), por campo dentro do mesmo item (você renomeia a tarefa e a Toqi registra um avanço → ficam os dois), por chave em objetos e por conteúdo em listas sem `id`. O que você apagou continua apagado. Se dois escritores criarem itens diferentes com o mesmo `id` (`Date.now()` no mesmo milissegundo), os dois ficam e o novo recebe outro `id`.
- Se o painel ainda não sabe a versão da nuvem (gravou antes da primeira leitura), ele **lê primeiro e mescla** — nunca grava às cegas.
- Limites conhecidos: (1) uma aba **antiga**, aberta antes deste deploy, ainda grava sem versão até ser recarregada (o service worker não guarda o app em cache, então basta recarregar); (2) `api/migrate.js` (rota de migração antiga) e as chaves do Pedro não usam essa regra; (3) para valores que não são listas/objetos (números, textos), se os dois mudarem o mesmo valor, vale o de quem gravou por último.

## Google Agenda: paginação

A API do Google devolve no máximo 250 eventos por página. Antes, `api/google-calendar.js` (usada pelo painel), `api/_gusos-lib.js` e a Toqi liam só a primeira página — e o painel **apaga a cópia local** de compromissos ligados ao Google que não aparecem na listagem. Agora todas leem todas as páginas (`api/_google-pages.js`, até 10 páginas = 2.500 eventos). Se uma página falhar ou o limite estourar, a resposta é **erro** (nunca uma lista cortada), e o painel não apaga nada. `api/jarbas.js` consulta um dia por vez (20 eventos) e não foi alterada.

## Entrega segura da credencial (a resolver antes de gerar qualquer token)

Nenhum token foi gerado. O que se sabe sobre a Toqi: faz chamadas HTTP com `Authorization: Bearer` e `Idempotency-Key`, agenda tarefas e pede sua confirmação. **Não confirmado:** onde ela guarda uma credencial para alimentar essas chamadas. Caminhos, do melhor para o pior:

1. **Cofre de segredos da Toqi** (campo de credencial que ela injeta no cabeçalho sem mostrá-lo ao modelo nem gravá-lo no histórico). É o caminho a confirmar com a Toqi: o mesmo formulário seguro usado no login do painel aceita um segredo do tipo "chave de API" e o injeta como `Authorization: Bearer`? Os valores nunca passam pela conversa; você cola o token direto no formulário.
2. **Dois tokens de menor poder**, se o cofre existir: um `--preset read` (monitoramento agendado) e um `--preset write` (ações pedidas), ambos com validade curta (padrão 90 dias) e troca por sobreposição (criar o novo → atualizar a Toqi → revogar o antigo).
3. **Sem cofre confirmado: não usar token de longa duração.** Alternativas a avaliar com a Toqi: (a) só o token `read`, com validade de poucos dias, enquanto não houver cofre; (b) um adaptador (como o Worker do Jarbas) que guarda o token do painel e expõe à Toqi um acesso mais restrito — só desloca o problema, pois a Toqi ainda precisaria de uma credencial para falar com ele; (c) autenticação por **sessão de formulário** (o fluxo que a Toqi já usa para o painel), emitindo um cookie com os escopos da Toqi e revogável — exige confirmar se tarefas agendadas (sem navegador) conseguem usar esse cookie.

Perguntas para a Toqi: o formulário seguro guarda segredos arbitrários (não só usuário/senha)? O valor pode ser usado como cabeçalho em chamadas HTTP e em tarefas agendadas? Aparece em logs, histórico ou prompts? Dá para rotacionar/apagar? Qual a retenção dos dados lidos (o diário passará por ela)? Quais os IPs de saída e as políticas de repetição/timeout?

## Preview e produção: banco isolado e `AUTH_ENFORCE`

- **`AUTH_ENFORCE`**: confira, sem expor valores, em *Project → Settings → Environment Variables*, que `AUTH_ENFORCE` é `1` em **Production e Preview**. Verificação sem segredo (a chave consultada não existe, então nada é lido): `curl -s -o /dev/null -w "%{http_code}\n" "https://<url>/api/db?table=sync_kv&key=__sonda__"` deve dar **401**. (Se o preview estiver atrás da "Deployment Protection" da Vercel, o 401 pode ser da Vercel e não prova nada — teste com o bypass ou confira a variável.)
- **Banco do preview — trava no código** (`api/_db-url.js`): em deploys de Preview (`VERCEL_ENV=preview`) o painel **só** usa `PREVIEW_DATABASE_URL`; se ela não existir, as rotas recusam (`preview_sem_banco_isolado`) em vez de usar o banco de produção. Para testar no preview: no Neon crie um **projeto novo e vazio**, e na Vercel adicione a variável `PREVIEW_DATABASE_URL` (marque só *Preview*, e *Sensitive*) com a connection string dele; depois faça Redeploy. A `DATABASE_URL` gerenciada pela integração Neon (Production e Preview) pode ficar como está — o Preview a ignora. **Atenção:** um branch do Neon copiado da produção traz junto as tabelas `google_auth` e `outlook_auth` (tokens de acesso à sua agenda real) — prefira um banco vazio; se copiar, apague essas linhas antes. Teste a agenda com uma conta Google de teste.
- Variáveis do preview que mexem no mundo real (`GOOGLE_*`, `OUTLOOK_*`, `VAPID_*`, `GROQ_API_KEY`, `CRON_SECRET`): use valores de teste ou deixe-os ausentes no ambiente Preview.

## O que a Toqi precisa suportar (a confirmar)

1. ✅ Chamadas HTTP personalizadas com `Authorization: Bearer` e `Idempotency-Key` (testadas com valor fictício).
2. ✅ Tarefas agendadas e pedido de confirmação antes de cancelar/alterar.
3. ❓ Cofre de credenciais que alimente essas chamadas (ver "Entrega segura da credencial").
4. ❓ Conexão permanente por MCP/OAuth (não necessária para este desenho), retenção de dados, IPs de saída, limites e política de novas tentativas.
