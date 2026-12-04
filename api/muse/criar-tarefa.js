export const config = { runtime: "edge" };
import { makeMuseHandler, criarTarefa } from "../_gusos-lib.js";

// Criação, reversível manualmente pelo painel (lixeira no card).
export default makeMuseHandler("criar_tarefa", criarTarefa);
