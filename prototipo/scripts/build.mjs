// Monta o protótipo num único HTML (prototipo/dist/index.html), na mesma ordem usada até a etapa 0.
import {readFileSync, writeFileSync, mkdirSync} from 'node:fs';
import {dirname, join} from 'node:path';
import {fileURLToPath} from 'node:url';
const root = join(dirname(fileURLToPath(import.meta.url)), '..'), r = n => readFileSync(join(root, 'src', n), 'utf8');
export const ENGINE = ['engine.js', 'calc.js', 'conc.js', 'norma.js', 'fund.js'];
const UI = ['ui_calc.js', 'ui_conc.js', 'ui_fund.js', 'ui.js'];
const html = r('head.html') + '<style>' + r('style.css') + '</style>\n</head>\n<body>' + r('body.html') +
  '<script src="https://cdnjs.cloudflare.com/ajax/libs/three.js/r128/three.min.js"></script>\n<script>\n' +
  [...ENGINE, ...UI].map(r).join('\n') + '\n</script>\n</body>\n</html>\n';
mkdirSync(join(root, 'dist'), {recursive:true});
writeFileSync(join(root, 'dist', 'index.html'), html);
new Function(html.match(/<script>\n([\s\S]*)<\/script>/)[1]); // falha se houver erro de sintaxe
console.log(`prototipo/dist/index.html: ${html.length} bytes`);
