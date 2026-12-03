export const config = { runtime: "edge" };
import { makeMuseHandler, criarIdeia } from "../_gusos-lib.js";

// Criação, reversível manualmente pelo painel.
export default makeMuseHandler("criar_ideia", criarIdeia);
