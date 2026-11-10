/**
 * Cópia congelada do motor do protótipo na versão de cálculo 0.11.0 (antes da migração), carregada como os
 * scripts concatenados originais. Serve de referência para os testes de equivalência de cada módulo migrado.
 * Não editar estes arquivos.
 */
import {readFileSync} from 'node:fs';
const ARQS = ['engine', 'calc', 'conc', 'norma', 'fund'];
let cache: Record<string, any> | null = null;
export function legado(): Record<string, any> {
  if (cache) return cache;
  const src = ARQS.map(f => readFileSync(new URL(`./${f}.js`, import.meta.url), 'utf8').replace(/if \(typeof module[^\n]*/, '')).join('\n');
  const nomes = [...src.matchAll(/^(?:function\s+(\w+)|const\s+(\w+)\s*=)/gm)].map(m => m[1] ?? m[2]);
  const O: Record<string, any> = {};
  new Function('O', `${src}\nObject.assign(O, {${[...new Set(nomes)].join(', ')}});`)(O);
  return (cache = O);
}
