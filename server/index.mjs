/**
 * GUIA DE LEITURA — server/index.mjs
 * Função: Inicializador da API separada utilizado no desenvolvimento.
 * Efeitos: Inicia o mesmo runtime sem servir a interface compilada.
 * Manutenção: Configuração de desenvolvimento. Para aplicação integrada, usar server/start.mjs.
 * Mapa completo e limites: docs/GUIA-DO-CODIGO.md.
 */
import { startApplication } from "./runtime.mjs";
await startApplication();
