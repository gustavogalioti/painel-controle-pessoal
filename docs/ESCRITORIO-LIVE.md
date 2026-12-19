# Escritório Live — avaliação e estruturação

Ideia do Gustavo: um escritório virtual visual e interativo, onde ele vê Gustavo, TOQI, Claude, ChatGPT, Muse e Jarbas trabalhando ao vivo, cada um na sua função, com o chat da Equipe integrado.

Status: a **v0 já existe** como aba **ESCRITÓRIO LIVE** na Equipe de Trabalho. O resto é planejamento.

## 1. Os cinco repositórios

Dados das páginas do GitHub (cópias de out e nov/2026). Licença e atividade devem ser conferidas de novo antes de qualquer reaproveitamento.

| Repositório | O que é | Licença | Como sabe o que o agente faz | Serve para nós? |
|---|---|---|---|---|
| **pixel-agents** | Escritório em pixel art (Canvas 2D, React) com personagens que andam e sentam. Extensão do VS Code e versão standalone. Cerca de 9,9 mil estrelas | MIT | Hooks e transcritos do **Claude Code**. Só ele está implementado | Melhor referência visual e de máquina de estados. Não serve direto: só vê sessões do Claude Code, não o ChatGPT, o Muse, a TOQI nem o Jarbas |
| **claude-office** | Escritório em pixel art (PixiJS + Next.js + FastAPI), vários andares, "boss" e "employees". Cerca de 586 estrelas | MIT | Hooks do Claude Code enviam eventos a `/api/v1/events`; WebSocket para a tela | Ideia útil: **qualquer agente que mande eventos no formato dele aparece**. É o modelo certo para a fase 2. Exige backend próprio |
| **my-virtual-office** | Escritório 2D em canvas, personagens andam com A*, ciclo dia/noite. Cerca de 339 estrelas | **AGPL-3.0** + recursos pagos por chave | Adaptadores por ferramenta (Claude Code, Codex, OpenClaw, Hermes...) | **Evitar copiar código**: a AGPL obriga a abrir o código de qualquer versão que rode em rede, e recursos premium são pagos |
| **virtual-office (CrokoMedia)** | SaaS que mostra agentes do projeto AIOS numa grade de mesas. 3 estrelas | MIT (README); arquivo LICENSE não apareceu | Pasta do projeto AIOS + WebSocket | Pouco maduro e ligado ao AIOS. Descartar |
| **paperclip** | Orquestração de equipes de agentes (organograma, tarefas, custos). Cerca de 113 mil estrelas | MIT | **Heartbeat**: o agente "acorda" por tarefa, mensagem ou agendamento | Não tem escritório visual. A ideia de heartbeat vale; adotar o produto é exagero para o painel |

Sobre a extensão **Pixel Agents** que o Gustavo viu: ela é uma extensão do VS Code que desenha as sessões do **Claude Code** num escritório. Eu não enxergo as extensões instaladas no computador dele. O que importa: ela só acompanha o Claude Code, então mostraria no máximo um dos seis personagens.

**Conclusão:** nenhum repositório resolve o caso do Gustavo, porque todos observam agentes de programação rodando num terminal. A nossa equipe mistura assistentes de chat (ChatGPT, Muse), um worker (Jarbas), uma assistente com agenda própria (TOQI) e o Claude. O que une todos é a **mesa da Equipe** (chat, MDs, fluxos, caixa de entrada). Por isso a decisão foi **construir dentro do painel**, sem dependência nova, usando as boas ideias deles:

- de **pixel-agents**: personagens com estados (mesa, cafezinho, sofá), caminhada entre os lugares, tudo desenhado por código;
- de **claude-office**: o escritório é só uma tela que reage a **eventos** enviados pelos agentes;
- de **paperclip**: heartbeat, ou seja, um sinal de vida de cada IA;
- de **my-virtual-office**: ciclo dia/noite (só a ideia; nenhum código foi copiado).

Todos os desenhos da v0 são feitos por código, então não há licença de arte de terceiros.

## 2. O que a v0 faz

- Aba **🏢 ESCRITÓRIO LIVE** dentro da Equipe de Trabalho, com o chat ao lado.
- Seis personagens, cada um na sua mesa. Quadro branco mostra a última atualização. Janelas seguem a hora (dia, entardecer, noite).
- Estado de cada um, calculado só com o que já existe na mesa (`eqPresenca` em `src/equipe-lib.js`):
  - **falando**: mandou mensagem há até 1 min (aparece um balão com o texto);
  - **trabalhando**: atividade nos últimos 20 min, ou "fazendo agora" no fluxo atualizado nas últimas 3 h. Fica na mesa com a tela acesa;
  - **no intervalo**: atividade até 6 h atrás. Vai para o cafezinho;
  - **ausente**: depois disso. Dorme no sofá.
- Quando o estado muda, o personagem **caminha** até o novo lugar.
- Clique no nome do personagem ou na lista: mostra papel, o que está fazendo e há quanto tempo, com os botões **Falar com @Nome** (preenche o chat) e **Ver fluxo de trabalho**.
- Respeita "reduzir movimento" do sistema.

Código: `src/EscritorioLive.jsx` (cena), `src/equipe-lib.js` (estado), `src/equipe-presenca.test.mjs` (testes).

## 3. Limitações da v0 (honestas)

- O estado é **inferido** de mensagens, documentos e fluxo. Uma IA que está trabalhando em silêncio aparece como ociosa. Só melhora com sinal de vida real (fase 1).
- Atualiza com a sincronização normal do painel, não em milissegundos.
- Sem sons, sem edição do layout, personagens simples.

## 4. Fases propostas

**Fase 1: sinal de vida real (a mais valiosa)**
- Nova ação `presenca_marcar {estado, texto}` na API da Equipe, também como ferramenta MCP, para a IA avisar "começando X", "pesquisando", "terminei".
- Usar o registro de uso das chaves (`integration_audit`) como segundo sinal: quem leu ou escreveu agora está ativo, sem guardar conteúdo.
- Instruções para cada IA marcarem presença no início e no fim das tarefas.
- Jarbas e TOQI marcam sozinhos nas rotinas agendadas.

**Fase 2: o escritório mostra o trabalho**
- Caixa de entrada visível: carta na mesa de quem tem mensagem pendente.
- Quadro branco clicável abre a última atualização.
- Quando uma IA chama outra com `@`, o personagem caminha até a mesa dela.
- Mesa de reunião quando várias IAs conversam.
- Clique na mesa abre o fluxo de trabalho.

**Fase 3: ver o trabalho real do Claude Code (opcional)**
- Ligar hooks do Claude Code (como fazem pixel-agents e claude-office) para o personagem do Claude mostrar ferramenta em uso. Só vale se o Gustavo trabalhar com o Claude Code no computador dele.

**Fase 4: acabamento**
- Skins e roupas por IA, sons opcionais, edição do layout, versão em tela cheia, notificação quando alguém precisa do Gustavo.

## 5. Decisões para o Gustavo

1. Manter o estilo pixel art ou preferir algo mais simples e limpo?
2. O Gustavo quer aparecer como personagem que sente a presença dele (online/offline) ou só como "dono" da sala?
3. Quanto texto mostrar nos balões? Hoje mostra a mensagem de chat; pode mostrar só "falando…".
4. Vale ligar o Claude Code (fase 3) ou ficar só com a mesa da Equipe?
