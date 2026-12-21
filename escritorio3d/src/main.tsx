import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource-variable/space-grotesk';
import '@fontsource-variable/jetbrains-mono';
import './styles/index.css';
import PainelOffice from './painel/PainelOffice.tsx';

// Painel: só o escritório (sem landing page, servidor local nem hooks do Claude Code).
createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <PainelOffice />
  </StrictMode>,
);
