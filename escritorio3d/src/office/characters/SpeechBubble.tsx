import { useRef, useState } from 'react';
import { Html } from '@react-three/drei';
import { useFrame } from '@react-three/fiber';
import type { AgentSnapshot } from '../../../shared/protocol.ts';
import type { AgentSim } from './crowd.ts';

/**
 * Painel: balão de fala acima do personagem.
 *  - `agent.speech`: mensagem real do chat da Equipe (enquanto o agente está "falando");
 *  - `sim.say`: conversa curta da rotina (visita a um colega, reações nas pausas).
 * O texto vem da simulação, então é lido por quadro e só re-renderiza quando muda.
 */
export function SpeechBubble({ agent, sim, y }: { agent: AgentSnapshot; sim: AgentSim<AgentSnapshot>; y: number }) {
  const [text, setText] = useState<string | null>(null);
  const last = useRef<string | null>(null);
  useFrame(() => {
    const next = agent.speech && agent.state === 'working' ? agent.speech : sim.say?.text ?? null;
    if (next !== last.current) {
      last.current = next;
      setText(next);
    }
  });
  if (!text) return null;
  const real = !!agent.speech && text === agent.speech;
  const shown = text.length > 140 ? `${text.slice(0, 139)}…` : text;
  const emoji = !real && [...text].length <= 3;
  return (
    <group position={[0, y, 0]}>
      <Html zIndexRange={[44, 41]} pointerEvents="none">
        <div style={{ transform: 'translate(-50%, -100%)' }} className="pointer-events-none flex flex-col items-center pb-7">
          <div
            className={`w-max rounded-2xl border border-white/15 bg-white/95 text-ink-950 shadow-lg shadow-black/40 ${
              emoji ? 'px-2 py-0.5 text-[18px] leading-tight' : real ? 'max-w-[220px] px-3 py-1.5 text-[12px] leading-snug' : 'max-w-[180px] px-2.5 py-1 text-[11.5px] leading-snug'
            }`}
            style={real ? { display: '-webkit-box', WebkitLineClamp: 3, WebkitBoxOrient: 'vertical', overflow: 'hidden' } : undefined}
          >
            {shown}
          </div>
          <span className="-mt-px size-0 border-x-[7px] border-t-[7px] border-x-transparent border-t-white/95" aria-hidden="true" />
        </div>
      </Html>
    </group>
  );
}
