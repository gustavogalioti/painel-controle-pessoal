# Escritório Live — avaliação e estruturação

Ideia do Gustavo: um escritório virtual visual e interativo, onde ele vê Gustavo, TOQI, Claude, ChatGPT, Muse e Jarbas trabalhando ao vivo, cada um na sua função, com o chat da Equipe integrado.

Status: a **v2 (3D) está no ar** na aba **ESCRITÓRIO LIVE** da Equipe de Trabalho; a v1 (2D) ficou como reserva. O resto é planejamento.

## 0. Versão atual: v2 em 3D (21/12/2026)

O Gustavo pediu para **copiar o layout e as mecânicas do [Agent Office 3D](https://github.com/vitormenoli/agent-office-3d)** (Vitor Menoli, licença MIT, modelos 3D gerados por código). A aba ESCRITÓRIO LIVE agora mostra esse escritório 3D isométrico, adaptado à Equipe:

- **Como roda:** mini-app próprio em `escritorio3d/` (React 19 + three.js + React Three Fiber), isolado do painel num iframe em `/escritorio-3d/`. O build fica versionado em `public/escritorio-3d/`; para atualizar, use `npm run build:escritorio3d`. O painel envia a presença (`eqPresenca`) por `postMessage`. O 3D devolve o clique no personagem e o que cada um está fazendo, que aparece na lista abaixo da cena.
- **Rotina pedida pelo Gustavo:**
  - das 7h às 22h todos ficam **na própria mesa trabalhando**;
  - a cada 20 a 40 min, cada um faz uma **pausa** de 1,5 a 4 min: sofá e TV, livro, cozinha, água, ping-pong em dupla, fliperama ou janela;
  - a cada 6 a 14 min, cada um **visita a mesa de um colega** e os dois conversam em balões;
  - quem fala ou trabalha de verdade no chat da Equipe fica na mesa sem pausa e mostra a mensagem em balão;
  - depois das 22h só fica quem estiver ativo; os outros saem pela porta.
- **Personagens:**
  - Claude: cacheado e de óculos.
  - ChatGPT: de headset.
  - **Muse: menina**, cabelo comprido roxo.
  - **TOQI: menina**, rabo de cavalo e headset.
  - **Jarbas: robô**, com visor ciano e antena.
  - Gustavo: de gravata.
- **Mesas:** bloco A, frente a frente. Claude, ChatGPT e Muse ficam de um lado; TOQI, Jarbas e Gustavo do outro.
- **Câmera:** cerca de 1,3x mais perto que o original, centrada nas mesas da equipe. Tem zoom, giro e arrastar.
- **Reserva:** a versão 2D (pixel art, seções 2 e 3) continua no botão **2D** e aparece sozinha em aparelhos sem WebGL. Ela também deixou de mandar a equipe dormir no sofá durante o dia.
- **Peso:** cerca de 1,4 MB de JavaScript, carregados só quando a aba é aberta.

Detalhes técnicos em `escritorio3d/README.md`. As seções abaixo registram a avaliação inicial e as versões 2D.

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

Todos os desenhos (v0 e v1) são feitos por código, então não há licença de arte de terceiros.

## 2. O que a v1 faz (21/12/2026)

A v1 refez a v0 depois do pedido do Gustavo: escritório maior, sala de descanso de verdade e mecânicas no estilo pixel-agents e habblaud.

- Aba **🏢 ESCRITÓRIO LIVE**: a cena ocupa **3/4** da largura e o chat da Equipe **1/4**. No celular a cena vem primeiro e o chat embaixo.
- Mapa de **36×18 tiles** (16 px cada), tudo desenhado por código:
  - **Escritório** (esquerda): 6 mesas com monitor, quadro branco com a última atualização, relógio real, janelas que seguem a hora, bebedouro, arquivo e plantas.
  - **Sala de descanso** (direita): TV na parede (mostra programas ou o jogo), sofá de 3 lugares virado para a TV, 2 puffs, poltrona de leitura com estante e abajur, mesa de jantar para 8, 2 fliperamas, cozinha com café e geladeira, tapete e mesa de centro.
  - Porta no meio. Passagens e móveis bloqueiam o caminho.
- **Mecânica** (`src/escritorio-engine.js`, testada em Node):
  - busca de caminho em tiles (BFS), assentos com direção do olhar e 24 lugares reservados, então dois personagens nunca ocupam o mesmo lugar;
  - máquina de estados: andando, sentado trabalhando, em atividade;
  - quem acabou uma atividade sorteia a próxima (com preferência de cada um) e caminha até ela.
- **Presença** (continua em `eqPresenca`, `src/equipe-lib.js`):
  - **falando / trabalhando**: na mesa, tela acesa na cor da IA; falando mostra a mensagem num balão;
  - **ocioso** (20 min a 6 h): vai para a sala de descanso e alterna atividades de 6 a 60 s: **ver TV**, **jogar videogame** (a TV passa a mostrar o jogo), **ler**, **comer** (mesa de jantar), **tomar café** (sai andando com o copo), **fliperama**, **papo** (dois em pé, de frente um para o outro) e **beber água**;
  - **ausente** (mais de 6 h): cochila sentado no sofá, depois nos puffs e na poltrona se faltar lugar.
- Gostos: Claude lê, ChatGPT toma café, Muse vê TV, TOQI joga fliperama, Jarbas joga videogame, Gustavo come.
- Balões de emoji reagem à atividade (😂 na TV, GG! no jogo, 📖 na leitura, 💤 no sono).
- Dia, entardecer e noite: janelas, escurecimento do ambiente e brilho das telas.
- Rótulos com o nome (clicáveis) seguem o personagem e se empilham quando dois estão juntos. Clicar abre o cartão com papel, o que está fazendo e os botões **Falar com @Nome** e **Ver fluxo de trabalho**.
- A lista abaixo da cena mostra a atividade de cada um ("lendo um livro", "no fliperama").

Código: `src/escritorio-engine.js` (mapa e simulação), `src/escritorio-render.js` (pixel art), `src/EscritorioLive.jsx` (canvas, rótulos e balões), `src/equipe-presenca.test.mjs` e `src/escritorio-engine.test.mjs` (testes).

**O que veio de cada referência** (só ideias; nenhum código nem sprite foi copiado):

- **pixel-agents** (MIT): mapa em grade de tiles, personagens que andam por caminho e sentam em cadeiras com direção, editor de layout em JSON. Os sprites deles são baseados no pacote Metro City (JIK-A-4), cuja licença a página não informa; por isso não foram reaproveitados.
- **habblaud** (MIT): a sala de estar como lugar de convivência (TV, videogame, café, sofá), personagens que escolhem o que fazer quando ociosos e dormem após um tempo parados. A arte dele é gerada por código, o mesmo caminho que seguimos.

## 3. Limitações da v1 (honestas)

- O estado ainda é **inferido** de mensagens, documentos e fluxo. Uma IA que está trabalhando em silêncio aparece na sala de descanso. Só melhora com sinal de vida real (fase 1).
- As atividades da sala são **teatro**: representam "ociosa", não o que a IA de fato faz fora da mesa.
- Atualiza com a sincronização normal do painel, não em milissegundos.
- Sem som, sem zoom e arrastar a câmera, sem editor de layout (o pixel-agents tem editor com mapas de até 64×64) e sem temas de época (o habblaud tem Natal e Halloween).
- No celular a cena fica pequena, porque cabe inteira na largura da tela.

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
- Tema de Natal (estamos em dezembro), zoom e arrastar a câmera, sons sintetizados no navegador, editor de layout em JSON, skins e roupas por IA, versão em tela cheia, notificação quando alguém precisa do Gustavo.

## 5. Decisões para o Gustavo

Já decidido (21/12): cena em 3/4 da tela; layout e mecânicas copiados do Agent Office 3D (v2); durante o dia todos nas mesas, com pausas e visitas a colegas; TOQI e Muse meninas. A v1 em pixel art ficou como reserva.

Em aberto:

1. O Gustavo quer aparecer como personagem que sente a presença dele (online/offline) ou só como "dono" da sala? Hoje ele aparece como os outros, pelo que faz no chat.
2. Quanto texto mostrar nos balões? Hoje mostra a mensagem de chat; pode mostrar só "falando…".
3. Vale o tema de Natal agora (árvore, luzes, enfeites)? É a época e cabe em poucas horas.
4. Vale ligar o Claude Code (fase 3) ou ficar só com a mesa da Equipe?
5. Prefere a fase 1 (sinal de vida real, cada IA avisa o que está fazendo) antes de mais acabamento visual?
