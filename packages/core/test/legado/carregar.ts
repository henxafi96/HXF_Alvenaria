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
    para: "for (const bb of BARS_ALV) if (n * bb.A >= As - 1e-9)"},
  // catálogo comercial revisto com o segundo catálogo de mercado (decisão do dono de 12/11/2026): é dado, não conta;
  // a cópia recebe as mesmas peças para que a comparação continue medindo o algoritmo
  {arq: 'engine', motivo: 'catálogo comercial — compensador 14×5 na família 29',
    de: "    {name:'14×44', L:44, kind:'especial', uso:'T'},\n    {name:'14×9 (compensador)', L:9, kind:'compensador'} ],",
    para: "    {name:'14×44', L:44, kind:'especial', uso:'T'},\n    {name:'14×9 (compensador)', L:9, kind:'compensador'}, {name:'14×5 (compensador)', L:5, kind:'compensador'} ],"},
  {arq: 'engine', motivo: 'catálogo comercial — 14×34 de altura cheia e compensador 14×5 na família 39',
    de: "    {name:'14×34', L:34, kind:'especial', uso:'L', can:true, soCan:true},\n    {name:'14×9 (compensador)', L:9, kind:'compensador'} ],",
    para: "    {name:'14×34', L:34, kind:'especial', uso:'L', can:true},\n    {name:'14×9 (compensador)', L:9, kind:'compensador'}, {name:'14×5 (compensador)', L:5, kind:'compensador'} ],"},
  {arq: 'engine', motivo: 'catálogo comercial — linha 14 da família da linha 19',
    de: "{name:'14×54', L:54, kind:'especial', uso:'T'}, {name:'14×9 (compensador)', L:9, kind:'compensador'}],",
    para: "{name:'14×54', L:54, kind:'especial', uso:'T'}, {name:'14×34', L:34, kind:'especial', uso:'L', can:true}, {name:'14×9 (compensador)', L:9, kind:'compensador'}, {name:'14×5 (compensador)', L:5, kind:'compensador'}],"},
  {arq: 'engine', motivo: 'catálogo comercial — arquivos gravados antes da revisão (migrate)',
    de: "    defs.forEach(d => { if (!S.config.blocks.some(b => b.L === d.L)) S.config.blocks.push({...d, active:true}); });\n  }",
    para: `    defs.forEach(d => { if (!S.config.blocks.some(b => b.L === d.L)) S.config.blocks.push({...d, active:true}); });
  }
  const famC = FAMILIES[S.config.family];
  if (famC && famC.cat) {
    const sinc = (bs, defs) => (bs || []).map(b => { const d = (defs || []).find(x => x.L === b.L && x.kind === b.kind); if (!d || !b.soCan || d.soCan) return b; const {soCan, ...r} = b; return r; });
    if (Array.isArray(S.config.blocks)) S.config.blocks = sinc(S.config.blocks, famC.blocks);
    if (S.config.lines && famC.lines) S.config.lines = {...S.config.lines};
    if (S.config.lines && famC.lines) for (const [t, defs] of Object.entries(famC.lines)) {
      const atual = sinc(S.config.lines[t], defs);
      defs.forEach(d => { if (!atual.some(b => b.L === d.L)) atual.push({...d, active:true}); });
      S.config.lines[t] = atual;
    }
  }`}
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
