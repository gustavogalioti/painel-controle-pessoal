# Escritório 3D da Equipe de Trabalho

Escritório 3D da aba **🏢 ESCRITÓRIO LIVE** (tile Equipe de Trabalho do painel).

Adaptado do **[Agent Office 3D](https://github.com/vitormenoli/agent-office-3d)**, de Vitor Menoli, sob licença MIT (ver `LICENSE` e `ATTRIBUTIONS.md`). Layout, móveis, personagens, câmera e caminhada são do projeto original. Todos os modelos 3D são gerados por código, sem arte de terceiros.

## O que mudou em relação ao original

- **Removidos:** landing page, servidor local, hooks do Claude Code, conversa com agente e modo demonstração.
- **Dados:** vêm do painel por `postMessage`, com a presença calculada por `eqPresenca`. O protocolo está em `src/painel/PainelOffice.tsx`.
- **Rotina de expediente** (`src/office/characters/crowd.ts`, constante `ROUTINE`):
  - das 7h às 22h todos ficam na própria mesa;
  - a cada 20 a 40 min, cada um faz uma pausa de 1,5 a 4 min: sofá e TV, leitura, cozinha, água, ping-pong (sempre em dupla), fliperama ou janela;
  - a cada 6 a 14 min, cada um visita a mesa de um colega para conversar por 40 a 90 s, com balões;
  - quem fala ou trabalha de verdade no chat fica na mesa, sem pausa;
  - depois das 22h só fica quem estiver ativo; os outros saem pela porta.
- **Personagens fixos** (`look.ts`):
  - Claude: cacheado e de óculos.
  - ChatGPT: de headset.
  - Muse: menina, cabelo comprido roxo.
  - TOQI: menina, rabo de cavalo e headset.
  - Jarbas: robô, com visor ciano e antena.
  - Gustavo: de gravata.
- **Câmera** cerca de 1,3x mais perto e centrada no bloco de mesas da equipe.
- **Textos** em português.

## Como atualizar

O painel serve o build pronto em `public/escritorio-3d/`, que fica versionado no repositório. O Vercel não compila esta pasta. Depois de mudar algo aqui:

```bash
npm run build:escritorio3d   # na raiz do painel: instala e gera public/escritorio-3d
cd escritorio3d && npx vitest run && npx tsc -p tsconfig.json --noEmit
```

Para testar a rotina sem esperar, abra `/escritorio-3d/index.html?acelerar=40` dentro de uma página que envie os agentes. Esse parâmetro deixa todos os tempos 40 vezes mais curtos.
