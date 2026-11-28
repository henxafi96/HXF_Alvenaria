/* Armadura vertical do cálculo levada ao projeto (pontos de graute): valores de referência à mão, M = 15 cm, t = 14 cm. */
import {describe, expect, it} from 'vitest';
import {readFileSync} from 'node:fs';
import {armadurasParaAplicar, distribuidaDoTrecho, barraParaArea, areaEspec, armadurasDoProjeto, gravarArmaduras, type LinhaArmadura, type TrechoArmadura} from '../src';
import * as N from '../src/motor/index';

const parede = {id: 'w1', x1: 0, y1: 0, x2: 600, y2: 0};
const linha = (extra: Partial<LinhaArmadura> = {}): LinhaArmadura => ({key: 'w1', ids: ['w1'], o: 'H', x1: 0, y1: 0, L: 600, t: 14,
  pts: [{d: 0, bar: '1Ø10'}, {d: 600, bar: '1Ø10'}], nodes: [], ops: [], ...extra});
const trecho = (o: Partial<TrechoArmadura> = {}): TrechoArmadura => ({p: {key: 'w1#0', name: 'PAR001', a: 0, b: 600, l: {key: 'w1'}}, ...o});

describe('especificações', () => {
  it('área: 1Ø10 = 0,785; 2Ø12,5 = 2,454 cm²', () => { expect(areaEspec('1Ø10')).toBeCloseTo(0.7854, 4); expect(areaEspec('2Ø12,5')).toBeCloseTo(2.4544, 4); });
  it('barra para a área: 0,2 → 1Ø8; 1,0 → 1Ø12,5; 3,0 → 2Ø16 (uma Ø16 tem 2,01)', () => {
    expect(barraParaArea(0.2)).toBe('1Ø8'); expect(barraParaArea(1.0)).toBe('1Ø12,5'); expect(barraParaArea(3.0)).toBe('2Ø16');
  });
  it('a distribuída de maior área por metro governa: Ø10/120 (0,654 cm²/m) contra Ø8/60 (0,838 cm²/m) → Ø8 a cada 60', () => {
    expect(distribuidaDoTrecho(trecho({foraBar: 'Ø10 a cada 120 cm', fora: {sp: 120}, armEsbeltez: {sp: 60, barra: 'Ø8 a cada 60 cm'}})))
      .toMatchObject({phi: 8, sp: 60});
  });
});

describe('armadurasParaAplicar', () => {
  it('Ø10 a cada 120 cm em 600 cm com pontos nas pontas: entram 120, 240, 360 e 480', () => {
    const A = armadurasParaAplicar('F1', [trecho({foraBar: 'Ø10 a cada 120 cm', fora: {sp: 120}})], [linha()], [parede], 15);
    expect(A.map(a => [a.pos, a.bar, a.id])).toEqual([[120, '1Ø10', undefined], [240, '1Ø10', undefined], [360, '1Ø10', undefined], [480, '1Ø10', undefined]]);
    expect(A[0]).toMatchObject({pavimento: 'F1', wallId: 'w1', trecho: 'PAR001', motivo: 'vento fora do plano'});
  });
  it('s = 100 com módulo 15: cada ponto o mais longe possível sem passar de 100 → 90, 180, …, 540 (último vão 60)', () => {
    const A = armadurasParaAplicar('F1', [trecho({foraBar: 'Ø10 a cada 100 cm', fora: {sp: 100}})], [linha()], [parede], 15);
    expect(A.map(a => a.pos)).toEqual([90, 180, 270, 360, 450, 540]);
  });
  it('ponto lançado no meio conta e, com barra menor, troca para a pedida (Ø8 → Ø10)', () => {
    const l = linha({pts: [{d: 0, bar: '1Ø10'}, {d: 300, bar: '1Ø8', manual: true, id: 'g1'}, {d: 600, bar: '1Ø10'}]});
    const A = armadurasParaAplicar('F1', [trecho({foraBar: 'Ø10 a cada 120 cm', fora: {sp: 120}})], [l], [parede], 15);
    expect(A.find(a => a.id === 'g1')).toMatchObject({pos: 300, bar: '1Ø10'});
    expect(A.filter(a => !a.id).map(a => a.pos)).toEqual([120, 240, 420, 540]);
  });
  it('com a armadura já lançada, não há nada a aplicar', () => {
    const l = linha({pts: [0, 120, 240, 360, 480, 600].map(d => ({d, bar: '1Ø10', manual: d > 0 && d < 600, id: 'g' + d}))});
    expect(armadurasParaAplicar('F1', [trecho({foraBar: 'Ø10 a cada 120 cm', fora: {sp: 120}})], [l], [parede], 15)).toEqual([]);
  });
  it('tração no plano A_s = 1,0 cm² com 1Ø10 (0,785) nos encontros: o complemento 0,215 → 1Ø8 no furo seguinte (15 e 585)', () => {
    const A = armadurasParaAplicar('F1', [trecho({plano: {As: 1.0}})], [linha()], [parede], 15);
    expect(A.map(a => [a.pos, a.bar])).toEqual([[15, '1Ø8'], [585, '1Ø8']]);
  });
  it('borda de vão com ponto automático: ganha um ponto lançado no lugar, com a barra da área (1Ø12,5)', () => {
    const l = linha({ops: [{pos: 300, w: 90}], pts: [{d: 0, bar: '1Ø10'}, {d: 292.5, bar: '1Ø10'}, {d: 397.5, bar: '1Ø10'}, {d: 600, bar: '1Ø10'}]});
    const t: TrechoArmadura = {p: {key: 'w1#0', name: 'PAR001·1', a: 0, b: 300, l: {key: 'w1'}}, plano: {As: 1.0}};
    const A = armadurasParaAplicar('F1', [t], [l], [parede], 15);
    expect(A.map(a => [a.pos, a.bar])).toEqual([[15, '1Ø8'], [292.5, '1Ø12,5']]);
  });
  it('linha de duas paredes: a posição vai para a parede que contém o ponto (480 na linha → 180 na segunda)', () => {
    const l = linha({ids: ['w1', 'w2'], key: 'w1|w2'});
    const ps = [{id: 'w1', x1: 0, y1: 0, x2: 300, y2: 0}, {id: 'w2', x1: 300, y1: 0, x2: 600, y2: 0}];
    const A = armadurasParaAplicar('F1', [{...trecho({foraBar: 'Ø10 a cada 120 cm', fora: {sp: 120}}), p: {key: 'k', name: 'PAR001 + PAR002', a: 0, b: 600, l: {key: 'w1|w2'}}}], [l], ps, 15);
    expect(A.map(a => [a.wallId, a.pos])).toEqual([['w1', 120], ['w1', 240], ['w2', 60], ['w2', 180]]);
  });
});

describe('no motor (sobrado-blc39, V₀ = 45 m/s)', () => {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const rodar = (S: any): any => { const RES: any = {}; for (const f of S.floors) RES[f.id] = N.paginate(N.floorView(S, f)); return {RES, C: (N as any).calcStructure(S, RES)}; };
  it('aplicar e recalcular: os trechos continuam atendendo e não sobra nada a aplicar', () => {
    const S: any = N.migrate(JSON.parse(readFileSync(new URL('../../../prototipo/test/fixtures/sobrado-blc39.json', import.meta.url), 'utf8')));
    S.calc = {...S.calc, vento: true, V0: 45};
    const a = rodar(S), M = N.moduleOf(S.config);
    const armar = a.C.levels.flatMap((L: any) => L.rows).filter((r: any) => r.checks.some((c: any) => c.arm && c.k !== 'cisalhamento'));
    expect(armar.length).toBeGreaterThan(0);
    const acoes = armadurasDoProjeto(S, a.C.levels, a.RES, M);
    expect(acoes.length).toBeGreaterThan(0);
    let k = 0; gravarArmaduras(S, acoes, () => 'arm' + ++k);
    const b = rodar(S);
    expect(b.C.levels.flatMap((L: any) => L.rows).every((r: any) => r.ok)).toBe(true);
    expect(armadurasDoProjeto(S, b.C.levels, b.RES, M)).toEqual([]);
  });
});

describe('envoltória dos níveis', () => {
  it('o mesmo trecho em dois níveis (Ø10/120 e Ø10/100): só os pontos de s = 100, sem somar os de 120', () => {
    const A = armadurasParaAplicar('F1', [trecho({foraBar: 'Ø10 a cada 120 cm', fora: {sp: 120}}), trecho({foraBar: 'Ø10 a cada 100 cm', fora: {sp: 100}})], [linha()], [parede], 15);
    expect(A.map(a => a.pos)).toEqual([90, 180, 270, 360, 450, 540]);
  });
});
