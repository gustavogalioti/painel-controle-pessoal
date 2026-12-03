export const config = { runtime: "edge" };
import { makeMuseHandler, lerIdeias } from "../_gusos-lib.js";

// Leitura, baixo risco.
export default makeMuseHandler("ler_ideias", lerIdeias);
