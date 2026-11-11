// Converte os motores do protótipo (scripts concatenados com variáveis globais) em módulos ES
// com importações e exportações explícitas, em packages/core/src/motor/. Executado uma única vez na migração.
import ts from 'typescript';
import {writeFileSync, mkdirSync} from 'node:fs';
import {analisar} from './analisa-legado.mjs';
const NOMES = {'engine.js': 'paginacao', 'calc.js': 'alvenaria', 'conc.js': 'concreto', 'norma.js': 'norma', 'fund.js': 'fundacoes'};
const I = analisar(), OUT = 'packages/core/src/motor/';
mkdirSync(OUT, {recursive: true});
for (const [f, nome] of Object.entries(NOMES)) {
  const {src, sf, imports} = I[f];
  const pos = [];
  for (const st of sf.statements) {
    if (ts.isFunctionDeclaration(st) || ts.isVariableStatement(st) || ts.isClassDeclaration(st)) pos.push(st.getStart(sf));
  }
  let out = src;
  for (const p of pos.sort((a, b) => b - a)) out = out.slice(0, p) + 'export ' + out.slice(p);
  out = out.replace(/^if \(typeof module !== 'undefined'\) module\.exports = .*$/m, '').trimEnd() + '\n';
  const imp = Object.entries(imports).map(([g, ns]) => `import {${ns.sort().join(', ')}} from './${NOMES[g]}.js';`).join('\n');
  writeFileSync(OUT + nome + '.js', `// @ts-check\n// Gerado a partir de prototipo/src/${f} (scripts/modulariza-legado.mjs). A partir daqui este é o código-fonte.\n${imp}\n${out}`);
  console.log(nome, Object.keys(imports).length, 'dependências');
}
