import { describe, expect, it } from 'vitest';
import { NavGrid } from '../nav/grid.ts';
import { Crowd, type CrowdAgent } from './crowd.ts';

// Equipe do painel: 6 agentes em expediente (rotina) nas mesas 2, 9, 6, 4, 8 e 0 (bloco A).
const grid = new NavGrid();
const DESKS_PAINEL = [2, 9, 6, 4, 8, 0];
const team = (routine = true): CrowdAgent[] =>
  DESKS_PAINEL.map((d, i) => ({ key: `a${i}`, state: 'available', deskIndex: d, routine }));

function simulate(crowd: Crowd, seconds: number, onTick?: (t: number) => void) {
  const dt = 0.1;
  for (let t = 0; t < seconds; t += dt) {
    crowd.update(dt, { animate: true, speed: 1 });
    onTick?.(t);
  }
}

describe('Rotina de expediente (painel)', () => {
  it('fica a maior parte do tempo na mesa, faz pausas e visita colegas', () => {
    const crowd = new Crowd(grid);
    crowd.sync(team());
    let atDesk = 0, samples = 0, breaks = 0, visits = 0, says = 0;
    const seenOuting = new Map<string, string | null>();
    simulate(crowd, 3 * 3600, () => {
      for (const s of crowd.list()) {
        samples++;
        if (s.spot?.id === `desk:${s.deskIndex}:seat` && s.phase === 'idle') atDesk++;
        const prev = seenOuting.get(s.key) ?? null;
        if (s.outing !== prev) {
          if (s.outing === 'break') breaks++;
          if (s.outing === 'visit') visits++;
          seenOuting.set(s.key, s.outing);
        }
        if (s.say) says++;
        // ninguém pode estar fora do mapa caminhável enquanto anda
        if (s.phase === 'walking') expect(grid.isWalkable(s.x, s.z)).toBe(true);
      }
      // lugares reservados nunca são compartilhados
      const ids = crowd.list().filter((s) => s.phase === 'idle' && s.spot?.res).map((s) => s.spot!.res);
      expect(new Set(ids).size).toBe(ids.length);
    });
    console.log("ROTINA", { mesa: (atDesk / samples).toFixed(2), breaks, visits, says, samples });
    expect(atDesk / samples).toBeGreaterThan(0.7);
    expect(breaks).toBeGreaterThanOrEqual(6);
    expect(visits).toBeGreaterThanOrEqual(8);
    expect(says).toBeGreaterThan(0);
  });

  it('quem passa a trabalhar de verdade larga a pausa e volta para a mesa', () => {
    const crowd = new Crowd(grid);
    crowd.sync(team());
    let who: string | null = null;
    simulate(crowd, 3600, () => {
      if (!who) who = crowd.list().find((s) => s.outing)?.key ?? null;
    });
    // força: todos começam a trabalhar
    const list = team().map((a) => ({ ...a, state: 'working' as const, routine: false }));
    crowd.sync(list);
    simulate(crowd, 60);
    for (const s of crowd.list()) {
      expect(s.outing).toBeNull();
      expect(s.visitor).toBeNull();
      expect(s.spot?.id).toBe(`desk:${s.deskIndex}:seat`);
      expect(s.activity).toBe('type');
    }
  });

  it('agente removido (fim do expediente) sai pela porta e libera o colega', () => {
    const crowd = new Crowd(grid);
    crowd.sync(team());
    simulate(crowd, 1800);
    crowd.sync(team().slice(0, 3));
    simulate(crowd, 60);
    expect(crowd.size).toBe(3);
    for (const s of crowd.list()) if (s.visitor) expect(crowd.get(s.visitor)).toBeDefined();
  });
});
