/**
 * Painel: escritório 3D embutido (iframe) na aba ESCRITÓRIO LIVE da Equipe de Trabalho.
 *
 * Protocolo com o painel (postMessage, mesma origem):
 *  - painel → 3D  {type:'equipe:agents', agents: PainelAgent[]}   presença atual da equipe
 *  - painel → 3D  {type:'equipe:focus', id}                       seleciona e centraliza alguém
 *  - 3D → painel  {type:'equipe:ready'}                           pronto para receber dados
 *  - 3D → painel  {type:'equipe:select', id|null}                 clique num personagem
 *  - 3D → painel  {type:'equipe:webgl', ok:false}                 sem WebGL: o painel mostra a versão 2D
 *  - 3D → painel  {type:'equipe:activity', acts:{id:texto}}        o que cada um está fazendo na cena
 */
import { useEffect, useRef } from 'react';
import { CameraControls } from '../app/CameraControls.tsx';
import { acelerarRotina } from '../office/characters/crowd.ts';
import OfficeCanvas from '../office/OfficeCanvas.tsx';
import { detectWebGL } from '../office/webgl.ts';
import { useOfficeStore } from '../state/store.ts';
import { activityLabel, painelBridge } from './bridge.ts';
import { toSnapshots, type PainelAgent } from './painelData.ts';

function post(msg: unknown) {
  try {
    if (window.parent !== window) window.parent.postMessage(msg, location.origin);
  } catch {
    // painel fechado / outra origem: ignora
  }
}

export default function PainelOffice() {
  const lastList = useRef<PainelAgent[]>([]);

  useEffect(() => {
    acelerarRotina(Number(new URLSearchParams(location.search).get('acelerar')) || 1);
    const st = useOfficeStore.getState();
    st.updateSettings({ locale: 'pt-BR', sidebarOpen: false, showLabels: true });
    st.setConnection({ mode: 'live', status: 'open', providers: [], lastMessageAt: Date.now() });
    document.documentElement.lang = 'pt-BR';
    if (!detectWebGL()) post({ type: 'equipe:webgl', ok: false });

    const apply = () => {
      useOfficeStore.getState().applySnapshot({ agents: toSnapshots(lastList.current), activity: [], serverTime: Date.now() });
    };
    const onMsg = (e: MessageEvent) => {
      if (e.origin !== location.origin || !e.data || typeof e.data !== 'object') return;
      const d = e.data as { type?: string; agents?: PainelAgent[]; id?: string };
      if (d.type === 'equipe:agents' && Array.isArray(d.agents)) {
        lastList.current = d.agents;
        apply();
      } else if (d.type === 'equipe:focus' && d.id) {
        const key = `painel:${d.id}`;
        const s = useOfficeStore.getState();
        if (s.agents[key]) {
          s.select(key);
          s.focus(key);
        }
      }
    };
    window.addEventListener('message', onMsg);
    // a hora muda o expediente: reavalia a cada minuto
    const tick = window.setInterval(apply, 60_000);
    // seleção → painel
    let prevSel: string | null = null;
    const unsub = useOfficeStore.subscribe((s) => {
      if (s.selectedKey === prevSel) return;
      prevSel = s.selectedKey;
      post({ type: 'equipe:select', id: prevSel ? prevSel.replace(/^painel:/, '') : null });
    });
    // atividade de cada um → lista da aba
    let lastActs = '';
    const actTimer = window.setInterval(() => {
      const crowd = painelBridge.crowd;
      if (!crowd) return;
      const acts: Record<string, string> = {};
      for (const sim of crowd.list()) acts[sim.key.replace(/^painel:/, '')] = activityLabel(sim, crowd);
      const json = JSON.stringify(acts);
      if (json !== lastActs) {
        lastActs = json;
        post({ type: 'equipe:activity', acts });
      }
    }, 1000);
    post({ type: 'equipe:ready' });
    return () => {
      window.removeEventListener('message', onMsg);
      window.clearInterval(tick);
      window.clearInterval(actTimer);
      unsub();
    };
  }, []);

  return (
    <div className="relative h-dvh w-full overflow-hidden bg-ink-950 text-ink-100">
      <OfficeCanvas variant="app" className="absolute inset-0 h-full w-full" />
      <CameraControls className="absolute right-2 bottom-2 z-10 origin-bottom-right scale-90" />
    </div>
  );
}
