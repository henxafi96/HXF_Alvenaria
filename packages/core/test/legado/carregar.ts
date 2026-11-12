/**
 * Cópia congelada do motor do protótipo na versão de cálculo 0.11.0 (antes da migração), carregada como os
 * scripts concatenados originais. Serve de referência para os testes de equivalência de cada módulo migrado.
 * Não editar estes arquivos.
 */
import {readFileSync} from 'node:fs';
const ARQS = ['engine', 'calc', 'conc', 'norma', 'fund'];
/**
 * Correções intencionais de cálculo feitas depois da 0.11.0, aplicadas na cópia congelada (em memória, os arquivos
 * continuam intactos) para que os testes de equivalência comparem só o que não mudou de propósito. Cada correção
 * precisa casar exatamente uma vez com o texto original; senão o carregamento falha.
 */
const CORRECOES: {arq: string; de: string; para: string; motivo: string}[] = [
  {arq: 'calc', motivo: 'barra mínima Ø8 na alvenaria armada (decisão do revisor de 11/11/2026, PR #32)',
    de: "const TRELICAS = [", para: "const BARS_ALV = BARS.filter(b => b.d >= 8);\nconst TRELICAS = ["},
  {arq: 'calc', motivo: 'barra mínima Ø8 — armadura de vento fora do plano',
    de: "const bar = BARS.find(b => AsM <= 0 || b.A / AsM * 100 >= 40) || BARS[BARS.length - 1];",
    para: "const bar = BARS_ALV.find(b => AsM <= 0 || b.A / AsM * 100 >= 40) || BARS_ALV[BARS_ALV.length - 1];"},
  {arq: 'calc', motivo: 'barra mínima Ø8 — verga armada (designBeam)',
    de: "for (const bb of BARS) if (n * bb.A >= As - 1e-9 && (n === 1 || bb.d >= 8))",
    para: "for (const bb of BARS_ALV) if (n * bb.A >= As - 1e-9)"}
];
function corrigir(f: string, src: string): string {
  for (const c of CORRECOES.filter(c => c.arq === f)) {
    const n = src.split(c.de).length - 1;
    if (n !== 1) throw new Error(`correção do legado não casou (${n}×): ${c.motivo}`);
    src = src.replace(c.de, () => c.para);
  }
  return src;
}
let cache: Record<string, any> | null = null;
export function legado(): Record<string, any> {
  if (cache) return cache;
  const src = ARQS.map(f => corrigir(f, readFileSync(new URL(`./${f}.js`, import.meta.url), 'utf8')).replace(/if \(typeof module[^\n]*/, '')).join('\n');
  const nomes = [...src.matchAll(/^(?:function\s+(\w+)|const\s+(\w+)\s*=)/gm)].map(m => m[1] ?? m[2]);
  const O: Record<string, any> = {};
  new Function('O', `${src}\nObject.assign(O, {${[...new Set(nomes)].join(', ')}});`)(O);
  return (cache = O);
}
