import { describe, expect, it } from 'vitest';
import { toSnapshots, type PainelAgent } from './painelData.ts';

const base = (id: string, estado: PainelAgent['estado'], extra: Partial<PainelAgent> = {}): PainelAgent => ({ id, name: id, color: '#123456', estado, ...extra });
const team = (estado: PainelAgent['estado']) => ['claude', 'chatgpt', 'muse', 'toqi', 'jarbas', 'gustavo'].map((id) => base(id, estado));

describe('painelData', () => {
  it('de dia todos ficam no escritório; ociosos e ausentes em rotina na própria mesa', () => {
    const snaps = toSnapshots(team('ausente'), Date.now(), 10);
    expect(snaps).toHaveLength(6);
    expect(snaps.every((s) => s.state === 'available' && s.routine)).toBe(true);
    expect(new Set(snaps.map((s) => s.deskIndex)).size).toBe(6);
    expect(snaps.find((s) => s.persona === 'toqi')!.key).toBe('painel:toqi');
  });
  it('à noite só fica quem está ativo de verdade', () => {
    const list = team('ocioso');
    list[0] = base('claude', 'trabalhando', { fazendo: 'Escritório 3D' });
    list[5] = base('gustavo', 'falando', { fala: { texto: 'Boa noite, time' } });
    const snaps = toSnapshots(list, Date.now(), 23);
    expect(snaps.map((s) => s.persona).sort()).toEqual(['claude', 'gustavo']);
    const g = snaps.find((s) => s.persona === 'gustavo')!;
    expect(g.state).toBe('working');
    expect(g.routine).toBe(false);
    expect(g.speech).toBe('Boa noite, time');
    expect(snaps.find((s) => s.persona === 'claude')!.currentTask).toBe('Escritório 3D');
  });
  it('horário de expediente: 7h entra, 22h sai', () => {
    expect(toSnapshots(team('ausente'), Date.now(), 7)).toHaveLength(6);
    expect(toSnapshots(team('ausente'), Date.now(), 6)).toHaveLength(0);
    expect(toSnapshots(team('ausente'), Date.now(), 22)).toHaveLength(0);
  });
});
