export const config = { runtime: "edge" };
import { makeMuseHandler, lerTarefas } from "../_gusos-lib.js";

// Leitura, baixo risco — dados do próprio usuário, sem efeito colateral.
export default makeMuseHandler("ler_tarefas", lerTarefas);
