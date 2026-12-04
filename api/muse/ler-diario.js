export const config = { runtime: "edge" };
import { makeMuseHandler, lerDiario } from "../_gusos-lib.js";

// Leitura, baixo risco.
export default makeMuseHandler("ler_diario", lerDiario);
