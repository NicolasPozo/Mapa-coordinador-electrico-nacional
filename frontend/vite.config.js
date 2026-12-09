// Vite: compila la app React a frontend/dist (lo sirve FastAPI) y, en desarrollo,
// reenvía /api al servidor de Python para que el mapa tenga datos reales.
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

const API = process.env.NODOS_API || 'http://127.0.0.1:8001';

export default defineConfig({
  plugins: [react()],
  base: './', // rutas relativas: la app funciona aunque se publique bajo un subdirectorio
  server: { port: 5173, proxy: { '/api': API } },
  build: { outDir: 'dist', chunkSizeWarningLimit: 2500 },
  test: {
    environment: 'jsdom',
    setupFiles: ['./src/pruebas/preparar.js'],
    css: false,
  },
});
