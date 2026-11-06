/**
 * GUIA DE LEITURA — vite.config.js
 * Função: Configuração do Vite para desenvolvimento e prévia técnica.
 * Efeitos: Define portas e proxy /api; não cria nem hospeda o backend por conta própria.
 * Manutenção: API_PROXY_TARGET e portas de desenvolvimento. O fluxo integrado de npm start usa o
 *   servidor Node.
 * Mapa completo e limites: docs/GUIA-DO-CODIGO.md.
 */
import { defineConfig } from "vite";
export default defineConfig({
  server: {
    host: "0.0.0.0",
    port: 5173,
    strictPort: true,
    proxy: {
      "/api": {
        target: process.env.API_PROXY_TARGET || "http://127.0.0.1:3001",
        changeOrigin: false,
      },
    },
  },
  preview: {
    host: "0.0.0.0",
    port: 4173,
    strictPort: true,
    proxy: {
      "/api": {
        target: process.env.API_PROXY_TARGET || "http://127.0.0.1:3001",
        changeOrigin: false,
      },
    },
  },
});
