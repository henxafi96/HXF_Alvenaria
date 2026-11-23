import {defineConfig} from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
// worker do cálculo (src/estado/calculo.worker.ts) como módulo ES; Tailwind v4 com os tokens do tema (src/tema.css)
export default defineConfig({plugins: [react(), tailwindcss()], base: './', worker: {format: 'es'}, build: {outDir: 'dist', chunkSizeWarningLimit: 1500}});
