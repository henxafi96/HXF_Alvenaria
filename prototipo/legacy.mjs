// Carrega o motor de cálculo do protótipo (JS concatenado) num objeto, para testes de caracterização.
import {readFileSync} from 'node:fs';
import {dirname, join} from 'node:path';
import {fileURLToPath} from 'node:url';
const dir = join(dirname(fileURLToPath(import.meta.url)), 'src');
const FILES = ['engine.js', 'calc.js', 'conc.js', 'norma.js', 'fund.js'];
const EXPORTS = ['migrate', 'defaultConfig', 'paginate', 'floorView', 'calcStructure', 'concAll', 'fundAll', 'fundAutoEls', 'matSpec', 'mat', 'flexRect', 'lbBasic', 'lbNec', 'l0t', 'crackW', 'crackCheck', 'CONC_DEF', 'CALC_VERSION', 'SCHEMA_VERSION', 'validateProject', 'stairInfo', 'slabLoads', 'contBeam', 'psiOf', 'CAA', 'PSI', 'TAB32', 'FAMILIES'];
export function loadLegacy(){
  const src = FILES.map(f => readFileSync(join(dir, f), 'utf8').replace(/if \(typeof module[^\n]*/, '')).join('\n');
  const ctx = {};
  new Function('ctx', src + `\nctx.E = {${EXPORTS.join(', ')}};`)(ctx);
  return ctx.E;
}
