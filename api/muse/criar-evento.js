export const config = { runtime: "edge" };
import { makeMuseHandler, criarEvento } from "../_gusos-lib.js";

// Criação, reversível manualmente pelo painel/Google Calendar.
// Sincroniza com o Google Calendar automaticamente se estiver conectado.
export default makeMuseHandler("criar_evento", criarEvento);
