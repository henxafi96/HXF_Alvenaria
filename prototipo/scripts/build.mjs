// Monta o protótipo num único HTML (prototipo/dist/index.html).
// O motor de cálculo vem de @hxf/core (packages/core/src/motor), empacotado com esbuild e exposto como
// variáveis globais para a interface, que continua em scripts clássicos (prototipo/src/ui*.js).
import {readFileSync, writeFileSync, mkdirSync} from 'node:fs';
import {dirname, join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {build} from 'esbuild';
const root = join(dirname(fileURLToPath(import.meta.url)), '..'), r = n => readFileSync(join(root, 'src', n), 'utf8');
const UI = ['ui_calc.js', 'ui_conc.js', 'ui_fund.js', 'ui.js'];
const motor = await build({
  stdin: {contents: "import * as M from './index.js'; Object.assign(globalThis, M);", resolveDir: join(root, '..', 'packages', 'core', 'src', 'motor'), loader: 'js'},
  bundle: true, format: 'iife', target: 'es2020', write: false, legalComments: 'none'
});
const motorJs = motor.outputFiles[0].text;
const ui = UI.map(r).join('\n');
const html = r('head.html') + '<style>' + r('style.css') + '</style>\n</head>\n<body>' + r('body.html') +
  '<script src="https://cdnjs.cloudflare.com/ajax/libs/three.js/r128/three.min.js"></script>\n' +
  '<script>\n' + motorJs + '</script>\n<script>\n' + ui + '\n</script>\n</body>\n</html>\n';
mkdirSync(join(root, 'dist'), {recursive: true});
writeFileSync(join(root, 'dist', 'index.html'), html);
new Function(ui); // falha se houver erro de sintaxe na interface
console.log(`prototipo/dist/index.html: ${html.length} bytes`);
