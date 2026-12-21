// ESCRITÓRIO LIVE em 3D: o escritório (adaptado do Agent Office 3D, MIT) roda num iframe em
// /escritorio-3d/ (build de escritorio3d/), com React e three.js próprios, isolado do painel.
// Conversa com o painel por postMessage (ver escritorio3d/src/painel/PainelOffice.tsx).
// Sem WebGL — ou se o Gustavo escolher — mostra a versão 2D (EscritorioLive) no lugar.
import React, { useEffect, useRef, useState } from "react";

const SRC = "/escritorio-3d/index.html";
const PREF = "eq_escritorio_modo";

export default function Escritorio3D({ agents, selectedId, onSelect, onActivity, fallback }) {
  const frame = useRef(null);
  const ready = useRef(false);
  const agentsRef = useRef(agents);
  const [modo, setModo] = useState(() => { try { return localStorage.getItem(PREF) || "3d"; } catch { return "3d"; } });
  const [semWebgl, setSemWebgl] = useState(false);
  agentsRef.current = agents;
  const usar3d = modo === "3d" && !semWebgl;

  const send = (msg) => { try { frame.current?.contentWindow?.postMessage(msg, window.location.origin); } catch { /* iframe fechando */ } };
  const payload = () => agentsRef.current.map(({ id, name, color, papel, estado, fazendo, fala, ultima }) => ({ id, name, color, papel, estado, fazendo, fala, ultima }));

  useEffect(() => {
    if (!usar3d) return undefined;
    const onMsg = (e) => {
      if (e.origin !== window.location.origin || e.source !== frame.current?.contentWindow || !e.data) return;
      const d = e.data;
      if (d.type === "equipe:ready") { ready.current = true; send({ type: "equipe:agents", agents: payload() }); }
      else if (d.type === "equipe:select") onSelect(d.id || null, "3d");
      else if (d.type === "equipe:activity" && d.acts && onActivity) for (const [id, label] of Object.entries(d.acts)) onActivity(id, label);
      else if (d.type === "equipe:webgl" && d.ok === false) setSemWebgl(true);
    };
    window.addEventListener("message", onMsg);
    return () => { window.removeEventListener("message", onMsg); ready.current = false; };
  }, [usar3d]); // eslint-disable-line

  const key = agents.map((a) => `${a.id}|${a.estado}|${a.fazendo || ""}|${a.fala?.texto || ""}`).join("~");
  useEffect(() => { if (usar3d && ready.current) send({ type: "equipe:agents", agents: payload() }); }, [key, usar3d]); // eslint-disable-line
  useEffect(() => { if (usar3d && ready.current && selectedId) send({ type: "equipe:focus", id: selectedId }); }, [selectedId, usar3d]); // eslint-disable-line

  const trocar = (m) => { setModo(m); try { localStorage.setItem(PREF, m); } catch { /* sem storage */ } };
  const toggle = (
    <div style={{ position: "absolute", top: 8, left: 8, zIndex: 5, display: "flex", borderRadius: 9, overflow: "hidden", border: "1px solid rgba(255,255,255,.18)", background: "rgba(10,11,10,.72)" }}>
      {["3d", "2d"].map((m) => (
        <button key={m} onClick={() => trocar(m)} disabled={m === "3d" && semWebgl} title={m === "3d" && semWebgl ? "Este aparelho não tem WebGL" : undefined}
          style={{ padding: "3px 9px", fontSize: 11, fontWeight: 800, cursor: "pointer", border: "none", color: (m === "3d" ? usar3d : !usar3d) ? "#0a0b0a" : "#e5e7eb", background: (m === "3d" ? usar3d : !usar3d) ? "#77dd77" : "transparent" }}>
          {m.toUpperCase()}
        </button>
      ))}
    </div>
  );

  if (!usar3d) return <div style={{ position: "relative" }}>{toggle}{fallback}</div>;
  return (
    <div className="eq-office3d" style={{ position: "relative", width: "100%", borderRadius: 14, overflow: "hidden", border: "1px solid var(--border)", background: "#0a0b0a" }}>
      {toggle}
      <iframe ref={frame} src={SRC} title="Escritório 3D da Equipe" loading="lazy" style={{ display: "block", width: "100%", height: "100%", border: 0 }} allow="fullscreen" />
    </div>
  );
}
