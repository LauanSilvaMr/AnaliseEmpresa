/**
 * GUIA DE LEITURA — scripts/dev.mjs
 * Função: Inicialização conjunta da API e do Vite durante desenvolvimento.
 * Efeitos: Abre processos filhos e encerra ambos ao sair ou detectar falha.
 * Manutenção: Opções do Vite por argumentos. Instalação integrada utiliza npm start.
 * Mapa completo e limites: docs/GUIA-DO-CODIGO.md.
 */
import { spawn } from "node:child_process";
const args = process.argv.slice(2);
const children = [
  spawn(process.execPath, ["server/index.mjs"], { stdio: "inherit" }),
  spawn(process.execPath, ["node_modules/vite/bin/vite.js", ...args], {
    stdio: "inherit",
  }),
];
let closing = false;
function close(code = 0) {
  if (closing) return;
  closing = true;
  for (const child of children) child.kill("SIGTERM");
  setTimeout(() => process.exit(code), 500).unref();
}
for (const child of children) {
  child.on("error", () => close(1));
  child.on("exit", (code) => close(code || 0));
}
process.on("SIGINT", () => close());
process.on("SIGTERM", () => close());
