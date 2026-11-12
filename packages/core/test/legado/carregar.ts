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
  // modulação a partir dos cantos e encontros (apontamento do dono de 12/11/2026, modulacao-cantos.md): mesma regra do
  // motor novo em fill() — peça de canto preferida no canto em que a parede passa, ajuste longe dos encontros
  {arq: 'engine', motivo: 'modulação pelos cantos — pesos e posição das peças de ajuste',
    de: "  cost[0] = 0;\n  let best = Infinity, bx = -1, bv = null;\n  const edge = (x, Lu, c, v) => {\n    const e = x + Lu; if (e > Ru) return;\n    const cc = cost[x] + c;",
    para: `  cost[0] = 0;
  let best = Infinity, bx = -1, bv = null;
  const PONTA_PEN = 2, CANTO_L_PEN = 10, JUNCAO = new Set(['canto', 'enc', 'no', 'tela']);
  const bL = cands.find(c => c.b.uso === 'L');
  const cantoA = !!bL && !sp.canalFull && eo[0] === 'canto' && bL.Lu <= Ru, cantoB = !!bL && !sp.canalFull && eo[1] === 'canto' && bL.Lu <= Ru;
  const regraCantos = ju > 0 && !sp.canalFull;
  const jA = regraCantos && JUNCAO.has(eo[0] ?? ''), jB = regraCantos && JUNCAO.has(eo[1] ?? '');
  const pontaPen = (x, Lu) => {
    if (!jA && !jB) return 0;
    const c = x + Lu / 2, d = Math.min(jA ? c : Infinity, jB ? Ru - c : Infinity), meio = (jA && jB ? Ru / 2 : Ru) || 1;
    return PONTA_PEN * Math.max(0, 1 - d / meio);
  };
  const edge = (x, Lu, c, v) => {
    const e = x + Lu; if (e > Ru) return;
    let pl = 0;
    if (x === 0 && cantoA && v !== bL) pl += CANTO_L_PEN;
    if (e === Ru && cantoB && v !== bL) pl += CANTO_L_PEN;
    const cc = cost[x] + c + pl;`},
  {arq: 'engine', motivo: 'modulação pelos cantos — meio bloco na ponta só junto de abertura ou borda livre; ajuste paga pela posição',
    de: "      if (cd.b.kind === 'meio') {\n        if (x === 0) bonus = eo[0] === 'ab' ? 0.5 : 0.1;\n        else if (x + cd.Lu === Ru) bonus = eo[1] === 'ab' ? 0.5 : 0.1;\n      }\n      edge(x, cd.Lu, cd.c + uc - bonus + (gp.length ? gpen(x, cd) : 0), cd);",
    para: `      if (cd.b.kind === 'meio') {
        if (x === 0 && !jA) bonus = eo[0] === 'ab' ? 0.5 : 0.1;
        else if (x + cd.Lu === Ru && !jB) bonus = eo[1] === 'ab' ? 0.5 : 0.1;
      }
      const ajuste = cd.b.kind !== 'inteiro' && !(cd.b.uso === 'L' && uc + cd.c === USO_COST.ok) && !(cd.b.uso === 'T' && uc + cd.c === USO_COST.ok);
      edge(x, cd.Lu, cd.c + uc - bonus + (gp.length ? gpen(x, cd) : 0) + (ajuste ? pontaPen(x, cd.Lu) : 0), cd);`},
  {arq: 'engine', motivo: 'modulação pelos cantos — graute de preenchimento também paga pela posição',
    de: "    if (x === 0) for (let Lu = 1; Lu <= Math.min(maxLu, Ru); Lu++) edge(0, Lu, COMP_COST + 3 * Lu / U, {Lu, comp:true});\n    const rest = Ru - x; if (rest <= 2 * maxLu) edge(x, rest, COMP_COST + 3 * rest / U, {Lu:rest, comp:true});",
    para: "    if (x === 0) for (let Lu = 1; Lu <= Math.min(maxLu, Ru); Lu++) edge(0, Lu, COMP_COST + 3 * Lu / U + pontaPen(0, Lu), {Lu, comp:true});\n    const rest = Ru - x; if (rest <= 2 * maxLu) edge(x, rest, COMP_COST + 3 * rest / U + pontaPen(x, rest), {Lu:rest, comp:true});"},
  {arq: 'engine', motivo: 'graute de preenchimento no meio do trecho que encosta em canto ou encontro (cálculo 0.17.0)',
    de: "    if (x === 0) for (let Lu = 1; Lu <= Math.min(maxLu, Ru); Lu++) edge(0, Lu, COMP_COST + 3 * Lu / U + pontaPen(0, Lu), {Lu, comp:true});",
    para: "    if (x > 0 && (jA || jB)) for (let Lu = 1; Lu < minLu && x + Lu < Ru; Lu++) edge(x, Lu, COMP_COST + 3 * Lu / U + pontaPen(x, Lu), {Lu, comp:true});\n    if (x === 0) for (let Lu = 1; Lu <= Math.min(maxLu, Ru); Lu++) edge(0, Lu, COMP_COST + 3 * Lu / U + pontaPen(0, Lu), {Lu, comp:true});"},
  {arq: 'engine', motivo: 'graute de preenchimento no meio — menor peça do trecho',
    de: "  const maxLu = Math.max(...cands.map(c => c.Lu), 20 * U);",
    para: "  const maxLu = Math.max(...cands.map(c => c.Lu), 20 * U);\n  const minLu = Math.min(...cands.map(c => c.Lu));"},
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
