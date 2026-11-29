import {defineConfig, type Plugin} from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import {execSync} from 'node:child_process';
import {readFileSync} from 'node:fs';

/**
 * Identificação do build da interface (pedido do dono, 29/11/2026, como no HXF_OPD): a interface sabe qual build é
 * (__HXF_BUILD__) e grava o marcador hxf-interface.json ao lado do index.html. O app desktop usa a interface de uma
 * pasta quando o marcador pede o lado nativo dele (`nativo`) e avisa "Recarregar" quando o build da pasta muda.
 * NATIVO tem de acompanhar a constante de packages/desktop/src-tauri/src/main.rs.
 */
const NATIVO = 2;
const versao = JSON.parse(readFileSync(new URL('../../package.json', import.meta.url), 'utf8')).version as string;
let commit = process.env.GITHUB_SHA?.slice(0, 7) ?? '';
if (!commit) try { commit = execSync('git rev-parse --short HEAD', {stdio: ['ignore', 'pipe', 'ignore']}).toString().trim(); } catch { commit = ''; }
const data = new Date().toISOString();
const build = `${versao}+${commit || 'local'}.${data.replace(/[-:TZ.]/g, '').slice(0, 14)}`;

const marcador = (): Plugin => ({
  name: 'hxf-marcador-interface',
  apply: 'build',
  generateBundle() { this.emitFile({type: 'asset', fileName: 'hxf-interface.json', source: JSON.stringify({build, versao, commit, data, nativo: NATIVO}, null, 2) + '\n'}); }
});

// worker do cálculo (src/estado/calculo.worker.ts) como módulo ES; Tailwind v4 com os tokens do tema (src/tema.css)
export default defineConfig({
  plugins: [react(), tailwindcss(), marcador()], base: './', worker: {format: 'es'},
  define: {__HXF_BUILD__: JSON.stringify(build), __HXF_NATIVO__: String(NATIVO)},
  build: {outDir: 'dist', chunkSizeWarningLimit: 1500}
});
