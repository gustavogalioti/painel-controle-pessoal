import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

// Escritório 3D do painel: build estático servido em /escritorio-3d/ pelo painel
// (saída em ../public/escritorio-3d, versionada no repositório; ver README.md).
export default defineConfig({
  base: '/escritorio-3d/',
  plugins: [react(), tailwindcss()],
  define: {
    __DEPLOY_TARGET__: JSON.stringify('pages'),
    __APP_VERSION__: JSON.stringify('painel'),
  },
  build: {
    outDir: '../public/escritorio-3d',
    emptyOutDir: true,
    chunkSizeWarningLimit: 1600,
    sourcemap: false,
  },
});
