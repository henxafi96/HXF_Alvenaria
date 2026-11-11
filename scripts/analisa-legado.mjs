// Analisa os motores do protótipo: declarações de topo e identificadores livres usados de outros arquivos.
import ts from 'typescript';
import {readFileSync} from 'node:fs';
const DIR = 'prototipo/src/', FILES = ['engine.js', 'calc.js', 'conc.js', 'norma.js', 'fund.js'];
export function analisar(files = FILES, dir = DIR) {
  const info = {};
  for (const f of files) {
    const src = readFileSync(dir + f, 'utf8'), sf = ts.createSourceFile(f, src, ts.ScriptTarget.ES2022, true, ts.ScriptKind.JS);
    const decl = new Set();
    for (const st of sf.statements) {
      if (ts.isFunctionDeclaration(st) && st.name) decl.add(st.name.text);
      else if (ts.isVariableStatement(st)) for (const d of st.declarationList.declarations) {
        const add = n => { if (ts.isIdentifier(n)) decl.add(n.text); else if (ts.isObjectBindingPattern(n) || ts.isArrayBindingPattern(n)) n.elements.forEach(e => e.name && add(e.name)); };
        add(d.name);
      } else if (ts.isClassDeclaration(st) && st.name) decl.add(st.name.text);
    }
    const used = new Set();
    const visit = n => {
      if (ts.isIdentifier(n)) {
        const p = n.parent;
        const isProp = p && ((ts.isPropertyAccessExpression(p) && p.name === n) || (ts.isPropertyAssignment(p) && p.name === n) || (ts.isPropertyDeclaration?.(p) && p.name === n) || (ts.isMethodDeclaration(p) && p.name === n) || (ts.isBindingElement(p) && p.propertyName === n));
        if (!isProp) used.add(n.text);
      }
      ts.forEachChild(n, visit);
    };
    visit(sf);
    info[f] = {src, sf, decl, used};
  }
  for (const f of files) {
    info[f].imports = {};
    for (const g of files) if (g !== f) {
      const names = [...info[g].decl].filter(n => info[f].used.has(n) && !info[f].decl.has(n));
      if (names.length) info[f].imports[g] = names;
    }
  }
  return info;
}
if (import.meta.url === `file://${process.argv[1]}`) {
  const I = analisar();
  for (const f of FILES) { console.log(f, 'declara', I[f].decl.size); for (const [g, n] of Object.entries(I[f].imports)) console.log('   de', g, n.length, n.join(' ')); }
}
