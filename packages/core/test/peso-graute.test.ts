/**
 * Peso do graute nas paredes (NBR 6120:2019, Tabela 2: os pesos de alvenaria são "sem preenchimento de vazios";
 * revisor, 23/11/2026).
 */
import {describe, expect, it} from 'vitest';
import {readFileSync} from 'node:fs';
import * as N from '../src/motor/index';

const rodar = (nome: string, calc: Record<string, unknown> = {}, fbk?: number): any => {
  const S: any = N.migrate(JSON.parse(readFileSync(new URL(`../../../prototipo/test/fixtures/${nome}.json`, import.meta.url), 'utf8')));
  S.calc = {...S.calc, ...calc};
  if (fbk) S.calc.matLv = Object.fromEntries(S.floors.flatMap((f: any) => Array.from({length: f.repeat}, (_, r) => [f.id + '#' + r, {fbk}])));
  const RES: any = {}; for (const f of S.floors) RES[f.id] = N.paginate(N.floorView(S, f));
  return {S, RES, C: (N as any).calcStructure(S, RES)};
};
const soma = (a?: Float64Array) => (a ? a.reduce((x, v) => x + v, 0) : 0);

describe('peso do graute', () => {
  it('canaleta: γ·(1 − área líquida)·t·h_fiada por metro; furo: γ·(t − 5)·(passo − 4)·h_fiada', () => {
    // γ = 22 kN/m³, área líquida 0,5, t = 14, fiada 19 cm: canaleta 22·0,5·0,14·0,19 = 0,2926 kN/m
    // furo de bloco de 39 cm com 2 células: 22·(0,09)·(0,155)·0,19 = 0,0583 kN por fiada
    const {S, RES, C} = rodar('casa-29'), f = S.floors[0], pr = C.prep[f.id], P = C.P, ch = S.config.bh;
    let esperado = 0;
    for (const l of RES[f.id].lines) for (const cr of l.courses) for (const pc of cr.pieces) {
      if (pc.grf) continue;
      if (pc.can) esperado += P.gGraute * (1 - P.aliq) * l.t * ch * pc.L / 1e6;
      else if (pc.gc?.length && pc.cells > 0) esperado += P.gGraute * pc.gc.length * (l.t - 5) * (pc.L / pc.cells - 4) * ch / 1e6;
    }
    const total = [...pr.own.values()].reduce((a: number, o: any) => a + soma(o.Wg), 0);
    expect(total).toBeCloseTo(esperado, 6);
    expect(22 * 0.5 * 14 * 19 / 1e4).toBeCloseTo(0.2926, 4);
    // a carga das paredes sobe exatamente o peso do graute (casa térrea, sem graute para compressão)
    const sem = rodar('casa-29', {pesoGraute: false}).C;
    const paredes = (X: any) => [...X.prep[f.id].own.values()].reduce((a: number, o: any) => a + soma(o.Wl), 0);
    expect(paredes(C) - paredes(sem)).toBeCloseTo(total, 6);
    expect(C.levels[0].rows.every((r: any) => !r.graute)).toBe(true);
  });
  it('graute para compressão entra por rodadas e o graute mantido continua pesando', () => {
    // sobrado com paredes pesadas e bloco fixado em 4 MPa: trechos grauteados para compressão
    const C = rodar('sobrado-blc39', {pPar: 8}, 4).C, C0 = rodar('sobrado-blc39', {pPar: 8, pesoGraute: false}, 4).C;
    const g = C.levels.flatMap((lv: any) => lv.rows).filter((r: any) => r.graute);
    expect(g.length).toBeGreaterThan(0);
    expect(C.rodadasPortico).toBeGreaterThanOrEqual(2);
    const nTot = (X: any) => X.levels[0].rows.reduce((a: number, r: any) => a + (r.nG ?? 0) * r.p.L, 0);
    expect(nTot(C)).toBeGreaterThan(nTot(C0));
  });
});
