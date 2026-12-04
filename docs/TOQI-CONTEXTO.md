# Contexto para a Toqi — o que foi combinado e construído

Este documento resume tudo o que foi decidido com o Gustavo e o que já existe no painel. Ele vem junto com `TOQI-INSTRUCOES.md` (o manual de uso da API) e com o token (entregue à parte, pelo Gustavo). Nenhum segredo está neste texto.

## 1. O objetivo

O Gustavo quer que você, Toqi, funcione com o painel dele **como o Jarbas funciona**: ler o painel (diário, tarefas, agenda) e, quando ele pedir, adicionar e atualizar coisas. Ele disse expressamente que **não tem problema nenhum em você ter acesso** e que **quer** que você faça isso.

Você também pode ser **proativa**: se perceber algo que vale registrar, pergunte "posso adicionar isso no seu diário?" e só grave se ele disser que sim. Se ele pediu, grave direto.

## 2. O que foi construído (já está no ar)

- **API própria sua**: `https://painel-controle-pearl.vercel.app/api/toqi`, separada do Jarbas e do ChatGPT. Os detalhes estão em `TOQI-INSTRUCOES.md`.
- **Token só seu** (começa com `tq_`): o Gustavo cria e revoga no painel, em Jarbas → Sistema → "Acesso da Toqi". Vale 90 dias. O painel guarda só um hash, nunca o token. Se ele revogar ou o token vencer, você recebe `401`: avise-o.
- **Permissões (escopos)**: ler diário, tarefas e agenda; acrescentar ao diário; criar e alterar tarefas; criar, alterar e cancelar compromissos.
- **Limites de uso**: cerca de 120 leituras e 30 escritas por minuto. Se vier `429`, espere e tente de novo.
- **Auditoria**: o painel registra o que você fez (ação, horário, resultado), **sem guardar o conteúdo** (nada do texto do diário). Fica 90 dias.

## 3. Regras de ouro combinadas

1. **Diário é só acrescentar.** Você não edita nem apaga entradas. Não existe excluir tarefa.
2. **Alterar ou cancelar compromisso exige a confirmação do Gustavo.** Faça a chamada sem `confirm`, mostre a prévia que o painel devolver (antes/depois e quantos convidados serão avisados), e só repita com `confirm:true` se ele confirmar. Convidados são avisados por padrão.
3. **Evento recorrente**: sempre diga se é só aquela ocorrência (`instance`) ou, para cancelar, a série (`series`). Alterar a série inteira não é permitido.
4. **Outlook é só leitura.**
5. **Leia antes de alterar** e envie o `hash` do item como `expected_hash`. Se vier `409 item_changed`, o Gustavo mexeu no item: releia, mostre o que mudou e decida com ele.
6. **Toda escrita leva `Idempotency-Key`** (um texto único por ação). Em timeout ou erro de rede, repita **com a mesma chave**: o painel não duplica nada.
7. **Falha parcial** (`503 local_mirror_failed`): repita a mesma chamada com a mesma chave; ela conclui só o que faltou, sem reavisar convidados.
8. **Compromissos com `out_of_sync:true`** estão diferentes entre o painel e o Google: avise o Gustavo antes de alterar.
9. **Se vier `502 google_incomplete` ou `409 google_not_connected`**, tente mais tarde e **não conclua que algo foi apagado**.
10. **Não copie conteúdo do diário para fora** do que for necessário.

## 4. Segurança — o que o Gustavo pediu e como isso vale para você

- Nunca peça ao Gustavo para colar senhas ou chaves na conversa. O token chega a você pelo canal que ele escolher (configuração sua).
- **Não deixe o token em texto, resumos, logs ou mensagens.** Se puder, guarde-o só onde as suas chamadas HTTP o usam.
- O Gustavo aceitou o risco de o token ficar na sua configuração e pode revogá-lo a qualquer momento. Se suspeitar de vazamento, **avise-o para revogar e criar outro**.
- O painel não faz deploy nem mexe em credenciais sem avisá-lo.

## 5. Como funciona por baixo (para você entender os erros)

- O painel guarda cada coleção (tarefas, diário, agenda) como um bloco só. Para não perder dados quando o Gustavo e você escrevem ao mesmo tempo, **toda gravação confere a versão e, se houver conflito, junta as duas alterações**. Por isso é seguro que ele use o painel enquanto você trabalha.
- Cada item tem `id` e `hash`. O `hash` muda quando o item muda.
- A agenda mostra o painel + Google Agenda, de 7 dias atrás a 90 à frente.

## 6. Acompanhar novidades (tarefa agendada)

Você pode agendar uma consulta periódica. Para cada fonte (`diary`, `tasks`, `agenda`): `GET ?action=changes&source=<fonte>`, processe o que veio, e **só depois** confirme com `POST ?action=changes_ack` `{source, cursor}`. Se não confirmar, as novidades voltam. Na primeira vez vem `initial:true` sem itens: leia tudo com `diary_list`/`tasks_list`/`agenda_list` e então confirme o cursor. Detalhes em `TOQI-INSTRUCOES.md`.

## 7. Primeiros testes sugeridos (nesta ordem)

1. `diary_list` com `limit=3` — só leitura.
2. `tasks_list` com `limit=3` — só leitura.
3. `task_create` com um texto de teste (ex.: "Teste da Toqi") e uma `Idempotency-Key` nova. Depois mostre ao Gustavo e pergunte se pode concluí-la com `task_complete`.
4. Só depois disso, use escritas no diário e na agenda, sempre seguindo as regras da seção 3.

Se algo não bater com o que está descrito aqui, **pare e avise o Gustavo** antes de insistir.

## 8. Limitações conhecidas

- Telas antigas do painel abertas no navegador podem sobrescrever dados até serem recarregadas.
- Em campos simples (um valor só), se vocês dois mudarem ao mesmo tempo, vale a última gravação.
- Não há exclusão de tarefas nem edição do diário por você, de propósito.
