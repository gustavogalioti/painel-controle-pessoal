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
- **Idempotência**: `Idempotency-Key` (8–128 caracteres). Repetir a mesma chamada devolve a mesma resposta (`Idempotent-Replay: true`) sem refazer a ação. Uma chave só vale para uma ação. Erros não "queimam" a chave.
- **Conflito com o que você mexe**: `task_update`, `task_*`, `agenda_update` e `agenda_cancel` aceitam `expected_hash` (o `hash` lido). Se o item mudou desde então: `409 item_changed` com a versão atual, e nada é gravado.
- **Diário**: `diary_append {text, mood?, tag?, type?}`. A entrada fica marcada `by:"toqi"`.
- **Tarefas**: `task_create {text, prio?, tags?, dueDate?}` (sem tag e sem prazo vai para a Caixa de Entrada); `task_update {id, fields:{text,prio,tags,dueDate,status}}`; `task_complete {id}`; `task_progress {id, text}` (grava em `updates`, o mesmo campo da tela).
- **Agenda**: `agenda_create {title, date, time?, local?, notes?, cat?}`; `agenda_update {id, fields, confirm, recurrence_scope?, notify_guests?}`; `agenda_cancel {id, confirm, recurrence_scope?, notify_guests?}`.
  - Sem `confirm:true`, responde `409 confirmation_required` com uma prévia (antes/depois, quantos convidados serão avisados). A Toqi mostra isso a você e só repete com `confirm:true` se você confirmar.
  - O **Google Agenda é alterado primeiro**; se ele recusar, nada muda no painel (não ficam divergentes). Só depois o espelho local é atualizado.
  - Convidados são avisados (`sendUpdates=all`) quando existem; `notify_guests:false` desliga.
  - Evento recorrente: `recurrence_scope:"instance"` (só esta ocorrência) é obrigatório; para cancelar a série inteira, `"series"`. Alterar a série não é permitido por aqui.
  - Cancelado = removido do Google e movido para `events_v1_trash_v1` (recuperável), marcado `deletedBy:"toqi"`.
  - Compromissos do **Outlook são só leitura** (`outlook_read_only`).
  - Eventos que só existem no Google têm id `g_<id>` e também podem ser alterados/cancelados.
- **Novidades**: `changes?source=diary|tasks|agenda` devolve `created`, `updated` e `deleted` desde o último `changes_ack`, mais um `cursor`. A Toqi processa e envia `changes_ack {source, cursor}`; se não confirmar, a próxima consulta repete os mesmos itens (nada se perde; cada item tem `id` e `hash`, então reprocessar é seguro). Na primeira consulta (`initial:true`) faça a leitura completa pelas ações `*_list` e confirme o cursor. A agenda considera de 7 dias atrás a 90 dias à frente. Detecta qualquer edição, inclusive no meio de textos longos.

## Segurança e registro

- Auditoria na tabela `integration_audit` (90 dias): horário, token, id da requisição, ação, tipo e id do item, resultado, **nomes dos campos e tamanhos** — nunca o conteúdo. Erros inesperados respondem só `internal_error`.
- Limites: 120 leituras e 30 escritas por minuto por token; 5 tentativas com token inválido por 10 min por IP.
- Corpo máximo de 64 KB. Coleção ilegível no banco nunca é sobrescrita (`corrupt_collection`).

## Gravação concorrente (painel × Toqi)

- Cada coleção é um JSON em `sync_kv`. A Toqi grava com **compare-and-swap** em `updated_at` e refaz se o painel gravou no meio.
- O painel (`useKV`) agora também grava informando a versão que leu. Se outra escrita passou na frente, o servidor responde `409` e o painel **mescla por id** (`src/kv-merge-lib.js`) em vez de sobrescrever. Itens que a Toqi criou aparecem na aba aberta; o que você apagou ou editou continua valendo.
- Limite conhecido: `api/jarbas.js` e `api/_gusos-lib.js` (Jarbas/ChatGPT) ainda leem-alteram-gravam sem verificar versão (janela de milissegundos dentro de uma mesma chamada); o painel e a Toqi já se protegem contra isso.

## O que a Toqi precisa suportar (a confirmar)

1. Chamar uma API HTTP personalizada (OpenAPI/ferramenta HTTP, MCP ou webhook).
2. Enviar `Authorization: Bearer <token>` e o cabeçalho `Idempotency-Key`; guardar o token num cofre de segredos (não no texto de instruções).
3. Executar GET e POST com JSON, ler cabeçalhos/códigos de status (409 de confirmação).
4. Opcional: tarefas agendadas para consultar `changes`.
