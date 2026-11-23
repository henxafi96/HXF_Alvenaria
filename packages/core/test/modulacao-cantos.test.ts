import {describe, expect, it} from 'vitest';
import * as N from '../src/motor/index';

/**
 * Modulação a partir dos cantos e encontros (apontamento do dono de 12/11/2026, modulacao-cantos.md): no canto em que
 * a parede passa vai a peça de canto do catálogo (14×34 na família 39 comercial); o ajuste de comprimento (meio bloco,
 * compensador, especial fora da função, graute) fica no meio do trecho, nunca encostado num canto ou encontro.
 */
const w = (id: string, x1: number, y1: number, x2: number, y2: number) => ({id, name: id.toUpperCase(), x1, y1, x2, y2, kind: 'estrutural'});
const paginar = (family: string, A: number, B: number, mod: (S: any) => void = () => {}) => {
  const S: any = N.migrate({config: {family}, floors: [{id: 'F1', name: 'T', repeat: 1,
    walls: [w('p1', 0, 0, A, 0), w('p2', A, 0, A, B), w('p3', 0, B, A, B), w('p4', 0, 0, 0, B)],
    openings: [], slabs: [{id: 's1', name: 'L1', x1: 0, y1: 0, x2: A, y2: B, esp: 10, level: 280}], beams: [], stairs: [], grout: [], pillars: [], niveis: []}]});
  mod(S);
  return N.paginate(N.floorView(S, S.floors[0])) as any;
};
const JUNCAO = ['canto', 'enc', 'no'];
/** peça de ajuste: tudo o que não é bloco inteiro nem a peça de canto no próprio canto (sem encontros em T aqui) */
const ajuste = (p: any) => p.kind !== 'inteiro' && !(p.uso === 'L' && (p.endA === 'canto' || p.endB === 'canto'));
/**
 * Regra do revisor (23/11/2026, config.amarracaoT): peça de T ou de L fora da função só entra quando nenhuma outra
 * fecha a modulação, e então a partir da extremidade do trecho. O meio bloco e os compensadores continuam no meio.
 */
const ajusteMeio = (p: any) => ajuste(p) && !p.uso;
/**
 * Fiadas sujeitas à regra: abaixo das duas últimas. A de respaldo é toda de canaleta/J de 19 (juntas a cada 20 cm) e
 * fica fora; na de baixo dela um canto pode ceder o 34 para não formar junta a prumo com os J.
 */
const fiadas = (R: any) => R.lines.flatMap((l: any) => l.courses.filter((c: any) => c.k < l.nC - 2).map((c: any) => ({l, c})));

describe('modulação a partir dos cantos', () => {
  it('família 39 comercial fora do módulo (eixos 600 × 400): 14×34 em todo canto em que a parede passa; ajuste longe das quinas', () => {
    const R = paginar('blc39', 600, 400);
    let cantos = 0;
    for (const {c} of fiadas(R)) for (const p of c.pieces) {
      if (p.endA === 'canto' || p.endB === 'canto') { cantos++; expect(p.name).toBe('14×34'); }
      if (JUNCAO.includes(p.endA) || JUNCAO.includes(p.endB)) expect(ajusteMeio(p), `${p.name} encostado no encontro`).toBe(false);
    }
    expect(cantos).toBe(4 * 12); // 4 cantos × 12 fiadas: em cada fiada uma das duas paredes passa
    expect(R.lines.reduce((a: number, l: any) => a + l.prumo.filter((p: any) => p.tipo !== 'semT').length, 0)).toBe(0);
  });
  it('família 29 (600 × 450): as quinas só com blocos de 29; o 14 e os compensadores vão para o meio', () => {
    const R = paginar('29', 600, 450);
    for (const {c} of fiadas(R)) for (const p of c.pieces) if (JUNCAO.includes(p.endA) || JUNCAO.includes(p.endB)) expect(p.L, p.name).toBe(29);
    expect(R.lines.reduce((a: number, l: any) => a + l.prumo.filter((p: any) => p.tipo !== 'semT').length, 0)).toBe(0);
  });
  it('parede que passa nos dois cantos fora do módulo: 34 nas duas pontas, ajuste no meio (P1, fiada 1, 600 × 400)', () => {
    const f1 = paginar('blc39', 600, 400).lines.find((l: any) => l.label === 'P1').courses[0].pieces;
    // faces externas: 600 + 14 = 614 = soma das peças + juntas (1 cm nominal, ou ajustadas entre 0,8 e 1,2 cm)
    expect(f1[f1.length - 1].x1 - f1[0].x0).toBe(614);
    for (let i = 1; i < f1.length; i++) { const g = f1[i].x0 - f1[i - 1].x1; expect(g).toBeGreaterThanOrEqual(0.8 - 1e-9); expect(g).toBeLessThanOrEqual(1.2 + 1e-9); }
    expect([f1[0].name, f1[f1.length - 1].name]).toEqual(['14×34', '14×34']);
    const idx = f1.map((p: any, i: number) => (ajusteMeio(p) ? i : -1)).filter((i: number) => i >= 0);
    for (const i of idx) { expect(i).toBeGreaterThan(2); expect(i).toBeLessThan(f1.length - 3); }
    // peça de encontro fora da função: a partir das pontas (regra do revisor)
    const fora = f1.map((p: any, i: number) => (p.uso && ajuste(p) ? i : -1)).filter((i: number) => i >= 0);
    for (const i of fora) expect(Math.min(i, f1.length - 1 - i)).toBeLessThanOrEqual(2);
    expect(idx.length + fora.length + (f1.some((p: any) => p.junta != null) ? 1 : 0)).toBeGreaterThan(0);
  });
  it('linha 19 só com 19×39 e 19×19 (sem compensador), fora do módulo (610 × 550): o vão de 9 cm vira graute no meio da parede, não na quina', () => {
    const R = paginar('blc19', 610, 550, S => { S.config.blocks = S.config.blocks.filter((b: any) => b.name === '19×39' || b.name === '19×19'); });
    const p1 = R.lines.find((l: any) => l.label === 'P1');
    // faces externas 610 + 19 = 629 = 15 × 39 + 19 + 9 (graute) + 16 juntas de 1 cm; módulo 20 deixa sobra de 9 cm
    for (const {l, c} of fiadas(R)) for (const p of c.pieces) if (p.kind === 'comp') {
      expect(JUNCAO.includes(p.endA) || JUNCAO.includes(p.endB), `${l.label} fiada ${c.k + 1}: graute na quina`).toBe(false);
      expect(p.L).toBe(9);
    }
    const f1 = p1.courses[0].pieces, g = f1.findIndex((p: any) => p.kind === 'comp');
    expect(f1.map((p: any) => p.L).reduce((a: number, b: number) => a + b, 0) + (f1.length - 1)).toBe(629);
    expect(g).toBeGreaterThan(2); expect(g).toBeLessThan(f1.length - 3);
    expect(R.lines.reduce((a: number, l: any) => a + l.prumo.filter((p: any) => p.tipo !== 'semT').length, 0)).toBe(0);
  });
});
