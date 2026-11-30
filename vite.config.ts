import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

const rootDir = dirname(fileURLToPath(import.meta.url));
const frontendDir = resolve(rootDir, 'frontend');

export default defineConfig(({ command }) => ({
  root: frontendDir,
  base: command === 'build' ? '/v3/' : '/',
  plugins: [react()],
  resolve: {
    alias: {
      '@v3': resolve(frontendDir, 'src'),
    },
  },
  server: {
    port: 4174,
    strictPort: true,
    open: '/v3-homologacao.html',
  },
  build: {
    outDir: resolve(frontendDir, 'dist/v3'),
    emptyOutDir: true,
    rollupOptions: {
      input: {
        homologacao: resolve(frontendDir, 'v3-homologacao.html'),
        acompanhamento360: resolve(frontendDir, 'v3-acompanhamento-360.html'),
      },
    },
  },
}));
