export const config = { runtime: "edge" };
import { makeMuseHandler, anotarDiario } from "../_gusos-lib.js";

// Criação, reversível manualmente pelo painel.
export default makeMuseHandler("anotar_diario", anotarDiario);
