import {defineConfig} from 'vite';
import react from '@vitejs/plugin-react';
// worker do cálculo (src/estado/calculo.worker.ts) como módulo ES
export default defineConfig({plugins: [react()], base: './', worker: {format: 'es'}, build: {outDir: 'dist', chunkSizeWarningLimit: 1500}});
