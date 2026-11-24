/**
 * Detalhamento dos blocos, sapatas e sapatas corridas (pedido do dono, 23/11/2026). Casa-29 com fundação gerada:
 * blocos de 1 a 4 estacas Ø25 (e = max(3D, D + 60) = 85 cm), sapatas isoladas e corridas. Conferências à mão:
 * estacas do bloco de 3 em triângulo equilátero de lado e; de 4 em quadrado de lado e; barras desenhadas = quadro.
 */
import {describe, expect, it} from 'vitest';
import {readFileSync} from 'node:fs';
import {desenhoBloco, desenhoSapata, desenhoSapataCorrida, desenhosDoProjeto, estacasDoBloco, gruposDeBlocos, gruposDeSapatas, modeloPadrao, type Primitiva} from '../src';
import {migrate, paginate, floorView, calcStructure, concAll, fundAll, fundAutoEls} from '../src/motor';

const base = () => {
  const S: any = migrate(JSON.parse(readFileSync(new URL('../../../prototipo/test/fixtures/casa-29.json', import.meta.url), 'utf8')));
  const pag: any = Object.fromEntries(S.floors.map((f: any) => [f.id, paginate(floorView(S, f))]));
  return {S, pag, alv: calcStructure(S, pag)};
};
const blocos = () => {
  const {S, pag, alv: a0} = base();
  S.fund.els = fundAutoEls(S, pag, a0, 'estaca'); S.fund.els.blocos.forEach((b: any, i: number) => { b.n = [1, 2, 3, 4][i % 4]; });
  const alv = calcStructure(S, pag);
  return {S, pag, alv, F: fundAll(S, pag, alv)};
};
const textos = (ps: Primitiva[]) => ps.filter((p): p is Extract<Primitiva, {t: 'texto'}> => p.t === 'texto').map(p => p.s);
const dist = (p: number[], q: number[]) => Math.hypot(p[0]! - q[0]!, p[1]! - q[1]!);

describe('estacas do bloco', () => {
  it('3 estacas: triângulo equilátero de lado e; 4: quadrado de lado e; 2: ±e/2', () => {
    const t = estacasDoBloco(3, 85); expect(dist(t[0]!, t[1]!)).toBeCloseTo(85, 9); expect(dist(t[1]!, t[2]!)).toBeCloseTo(85, 9); expect(dist(t[2]!, t[0]!)).toBeCloseTo(85, 9);
    const q = estacasDoBloco(4, 85); expect(q).toEqual([[-42.5, -42.5], [42.5, -42.5], [42.5, 42.5], [-42.5, 42.5]]);
    expect(estacasDoBloco(2, 85)).toEqual([[-42.5, 0], [42.5, 0]]); expect(estacasDoBloco(1, 85)).toEqual([[0, 0]]);
  });
});

describe('desenho dos blocos', () => {
  const {F} = blocos(), G = gruposDeBlocos(F.blocks, F.bars);
  it('blocos iguais num desenho só: 11 blocos em 4 grupos (1, 2, 3 e 4 estacas)', () => {
    expect(G.map(g => [g.bl.n, g.nomes.length])).toEqual([[1, 3], [2, 3], [3, 3], [4, 2]]);
    expect(desenhoBloco(G[0]!.nomes, G[0]!.bl, F.bars, F.Fp.cob).titulo).toBe(`Bloco ${G[0]!.nomes[0]} (iguais: ${G[0]!.nomes.join(', ')})`);
  });
  it('bloco de 2 estacas: estacas a ±e/2 na planta, tirante com as n barras do cálculo e chamadas do quadro', () => {
    const g = G.find(x => x.bl.n === 2)!, d = desenhoBloco(g.nomes, g.bl, F.bars, F.Fp.cob);
    const circ = d.prims.filter((p: any) => p.t === 'circulo' && p.c === 'estaca') as any[];
    expect(circ.map(c => [c.x, c.y, c.r])).toEqual([[-42.5, 0, 12.5], [42.5, 0, 12.5]]);
    const tir = d.prims.filter((p: any) => p.t === 'linha' && p.c === 'armadura' && p.arm === 'pos');
    expect(tir.length).toBe(g.bl.bars!.n);
    for (const r of F.bars.filter(r => r.el === g.bl.name)) expect(textos(d.prims).some(s => s.startsWith(`${r.pos} ${r.n}Ø`))).toBe(true);
  });
  it('blocos de 3 e 4 estacas: uma faixa de N1 por lado', () => {
    for (const n of [3, 4]) {
      const g = G.find(x => x.bl.n === n)!, d = desenhoBloco(g.nomes, g.bl, F.bars, F.Fp.cob);
      expect(d.prims.filter((p: any) => p.t === 'linha' && p.c === 'armadura' && p.arm === 'pos').length).toBe(n * g.bl.bars!.n);
    }
  });
});

describe('sapatas', () => {
  it('sapata isolada: malha com todas as barras nas duas direções (= quantidade N1 do quadro)', () => {
    const {S, pag, alv} = base(); S.fund.tipo = 'sapata'; S.fund.sapModo = 'isolada'; S.fund.els = fundAutoEls(S, pag, alv, 'sapata', 'isolada');
    const F = fundAll(S, pag, alv), G = gruposDeSapatas(F.sapatas, F.bars);
    expect(G.reduce((s, g) => s + g.nomes.length, 0)).toBe(F.sapatas.length);
    const g = G[0]!, d = desenhoSapata(g.nomes, g.sp, F.bars, F.Fp.cob, F.Fp.bB), n1 = F.bars.find(r => r.el === g.sp.name && r.pos === 'N1')!;
    const planta = d.prims.filter((p: any) => p.t === 'linha' && p.c === 'armadura');
    expect(planta.length).toBe(n1.n);
    expect(textos(d.prims)).toContain(`N1 ${n1.n}Ø${String(n1.phi).replace('.', ',')} C=${n1.comp} - ${n1.obs}`);
  });
  it('sapata corrida: N5 transversal com ganchos, N6 em seção (n barras) e a baldrame com as barras', () => {
    const {S, pag, alv} = base(); S.fund.tipo = 'sapata'; S.fund.sapModo = 'corrida'; S.fund.els = fundAutoEls(S, pag, alv, 'sapata', 'corrida');
    const F = fundAll(S, pag, alv), r = F.beams.find(b => b.corr && b.Bc && b.mt)!, d = desenhoSapataCorrida(r, F.bars, F.Fp.cob);
    expect(d.prims.filter((p: any) => p.t === 'circulo' && p.arm === 'dist').length).toBe(r.ml!.n);
    expect(textos(d.prims).some(s => s.startsWith('N5 ') && s.includes('transversal'))).toBe(true);
    expect(textos(d.prims).some(s => s.startsWith('N1 ') && s.includes('inferior'))).toBe(true);
  });
});

describe('nos entregáveis', () => {
  it('família Fundação com um desenho por grupo de blocos (estacas fora)', () => {
    const {S, pag, alv, F} = blocos();
    const L = desenhosDoProjeto({S, pag, alv, conc: concAll(S, pag, alv), fund: F}, modeloPadrao()).filter(d => d.familia === 'Fundação');
    expect(L.filter(d => d.chave.startsWith('bloco|')).length).toBe(4);
    expect(L.some(d => /estaca/i.test(d.desenho.titulo) && !/^Bloco/.test(d.desenho.titulo))).toBe(false);
  });
});
