export const config = { runtime: "edge" };
import { makeMuseHandler, lerAgenda } from "../_gusos-lib.js";

// Leitura, baixo risco. Funde eventos locais (events_v1) com eventos
// ao vivo do Google Calendar, igual à tela de Agenda do painel.
export default makeMuseHandler("ler_agenda", lerAgenda);
