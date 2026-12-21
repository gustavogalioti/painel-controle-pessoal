import type { AgentSnapshot } from '../../shared/protocol.ts';
import type { AgentSim, Crowd } from '../office/characters/crowd.ts';

/** Painel: referência à simulação ativa (criada pelo OfficeCanvas). */
export const painelBridge: { crowd: Crowd<AgentSnapshot> | null } = { crowd: null };

const BREAK_LABEL: Record<string, string> = {
  relax: 'no sofá, vendo TV',
  read: 'lendo um livro',
  mug: 'lanchando na cozinha',
  drink: 'pegando água',
  play: 'jogando ping-pong',
  type: 'no fliperama',
  look: 'olhando a janela',
  idle: 'dando uma volta',
};

/** O que o personagem está fazendo agora, em português, para a lista da aba. */
export function activityLabel(s: AgentSim<AgentSnapshot>, crowd: Crowd<AgentSnapshot>): string {
  if (s.leaving) return 'indo embora';
  if (s.phase === 'entering') return 'chegando';
  const nameOf = (k: string | null) => (k ? crowd.get(k)?.data.name ?? '' : '');
  if (s.state === 'working') return s.data.speech ? 'falando no chat' : 'trabalhando';
  if (s.outing === 'visit') return s.phase === 'idle' ? `conversando com ${nameOf(s.partner)}` : `indo até ${nameOf(s.partner)}`;
  if (s.outing === 'break') return s.phase === 'idle' ? `pausa: ${BREAK_LABEL[s.activity] ?? 'descansando'}` : 'saindo para uma pausa';
  if (s.visitor) return `conversando com ${nameOf(s.visitor)}`;
  if (s.phase !== 'idle') return 'voltando para a mesa';
  return 'na mesa';
}
