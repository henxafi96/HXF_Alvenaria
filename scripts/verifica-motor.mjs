// Verificação de tipos do motor em JS (packages/core/src/motor), enquanto ele não migra para TypeScript estrito.
// Falha só nos erros que indicam defeito real (nome inexistente, uso antes da declaração, chamada com número
// errado de argumentos, valor não chamável). Os demais avisos vêm de objetos montados dinamicamente e somem
// conforme cada módulo é convertido.
import {execSync} from 'node:child_process';
const GRAVES = {
  TS2304: 'nome não encontrado', TS2552: 'nome não encontrado (parecido com outro)', TS2448: 'usado antes da declaração',
  TS2454: 'usado antes de receber valor', TS2554: 'número errado de argumentos', TS2349: 'não é função', TS18004: 'propriedade abreviada sem variável', TS2305: 'importação inexistente', TS2724: 'importação inexistente'
};
let out = '';
try { execSync('npx tsc -p packages/core/tsconfig.motor.json', {encoding: 'utf8', stdio: 'pipe'}); } catch (e) { out = e.stdout || ''; }
const linhas = out.split('\n').filter(l => /error TS\d+/.test(l));
const graves = linhas.filter(l => Object.keys(GRAVES).some(c => l.includes(c)));
console.log(`motor: ${linhas.length} avisos de tipo (dívida de migração), ${graves.length} erros graves`);
if (graves.length) { console.error(graves.join('\n')); process.exit(1); }
