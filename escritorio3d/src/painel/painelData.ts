/**
 * Painel: converte a presença da Equipe de Trabalho (eqPresenca, no painel) em agentes do escritório 3D.
 *
 * Regras (pedido do Gustavo, 21/12/2026):
 *  - falando / trabalhando → na mesa digitando (estado real, sem pausas); falando mostra a mensagem em balão;
 *  - expediente (EXPEDIENTE.inicio..fim) sem tarefa → na própria mesa "trabalhando", com pausas e visitas
 *    a colegas de tempos em tempos (rotina do crowd.ts);
 *  - fora do expediente sem tarefa → vai embora pela porta (o escritório fica vazio à noite).
 */
import type { AgentSnapshot } from '../../shared/protocol.ts';

export type Estado = 'falando' | 'trabalhando' | 'ocioso' | 'ausente';

export interface PainelAgent {
  id: string;
  name: string;
  color: string;
  papel?: string;
  estado: Estado;
  fazendo?: string;
  fala?: { texto: string; ts?: number } | null;
  ultima?: number | null;
}

/** Mesas do bloco A (frente a frente): Claude, ChatGPT e Muse de um lado; TOQI, Jarbas e Gustavo do outro. */
export const PAINEL_DESKS: Record<string, number> = { claude: 2, chatgpt: 9, muse: 6, toqi: 4, jarbas: 8, gustavo: 0 };

export const EXPEDIENTE = { inicio: 7, fim: 22 };

export function noExpediente(hour: number): boolean {
  return hour >= EXPEDIENTE.inicio && hour < EXPEDIENTE.fim;
}

export function toSnapshots(list: PainelAgent[], now = Date.now(), hour = new Date(now).getHours()): AgentSnapshot[] {
  const out: AgentSnapshot[] = [];
  const used = new Set<number>();
  for (const a of list) {
    const ativo = a.estado === 'falando' || a.estado === 'trabalhando';
    if (!ativo && !noExpediente(hour)) continue;
    let desk = PAINEL_DESKS[a.id] ?? -1;
    if (desk < 0 || used.has(desk)) desk = [1, 3, 5, 7].find((d) => !used.has(d)) ?? -1;
    if (desk >= 0) used.add(desk);
    const since = a.ultima ?? now;
    out.push({
      key: `painel:${a.id}`,
      provider: 'demo',
      kind: 'main',
      sessionId: a.id,
      shortId: a.id,
      name: a.name,
      role: a.papel,
      color: a.color,
      deskIndex: desk,
      state: ativo ? 'working' : 'available',
      stateSince: since,
      currentTool: a.estado === 'falando' ? 'Falando no chat' : ativo ? 'Trabalhando' : undefined,
      currentTask: a.fazendo || a.papel,
      createdAt: since,
      lastEventAt: since,
      toolCount: 0,
      errorCount: 0,
      recent: [],
      simulated: false,
      routine: !ativo,
      speech: a.estado === 'falando' && a.fala?.texto ? a.fala.texto : undefined,
      persona: a.id,
    });
  }
  return out;
}
