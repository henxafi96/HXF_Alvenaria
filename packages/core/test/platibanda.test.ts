import {describe, expect, it} from 'vitest';
import * as N from '../src/motor/index';
import {alturaPlatibanda, pressaoDinamica} from '../src/motor/alvenaria';

/**
 * Platibanda (pedido do dono de 12/11/2026): parede contínua acima da laje de cobertura. Contas à mão, família 39
 * (t = 14 cm), laje a 280 cm, paredes de borda com respaldo a 380 (platibanda de 100 cm), parede interna até a laje:
 *  · trecho de baixo travado pela laje: h = 2,80 m → λ = 2,80/0,14 = 20 (antes usava 3,80 → λ = 27,1 > 24, reprovava);
 *  · platibanda em balanço, topo livre: h_ef = 2·1,00 = 2,00 m → λ = 2,00/0,14 = 14,29;
 *  · vento: M_k = w·h_p²/2 = w/2 (kN·m/m), w = q(z)·c_p na cota do nível;
 *    σ_t = (1,4·M_k/(t²/6) − 0,9·p_par·h_p/t)/1000 MPa, p_par = 2,4 kN/m².
 */
const w = (id: string, x1: number, y1: number, x2: number, y2: number, h: number | null) => ({id, name: id.toUpperCase(), x1, y1, x2, y2, kind: 'estrutural', h});
const calcular = (hBorda: number | null) => {
  const S: any = N.migrate({config: {family: 'blc39'}, floors: [{id: 'F1', name: 'T', repeat: 1,
    walls: [w('p1', 0, 0, 600, 0, hBorda), w('p2', 600, 0, 600, 440, hBorda), w('p3', 0, 440, 600, 440, hBorda), w('p4', 0, 0, 0, 440, hBorda), w('p5', 300, 0, 300, 440, null)],
    openings: [], slabs: [{id: 's1', name: 'L1', x1: 0, y1: 0, x2: 600, y2: 440, esp: 10, level: 280}], beams: [], stairs: [], grout: [], pillars: [], niveis: []}]});
  const RES: any = {F1: N.paginate(N.floorView(S, S.floors[0]))};
  return {S, RES, A: N.calcStructure(S, RES) as any};
};
const linha = (A: any, n: string) => A.levels[0].rows.find((r: any) => r.p.l.label === n);

describe('platibanda acima da laje', () => {
  it('paginação: parede contínua até 380 com cinta de apoio da laje na fiada 14', () => {
    const l = calcular(380).RES.F1.lines.find((x: any) => x.label === 'P1');
    expect([l.top, l.nC]).toEqual([380, 19]);
    expect(l.bands.some((b: any) => b.k === 13 && b.lab === 'cinta de apoio L1')).toBe(true);
    expect(alturaPlatibanda(l)).toEqual({laje: 280, hp: 100});
  });
  it('sem platibanda nada muda; parede interna até a laje não tem platibanda', () => {
    const {RES} = calcular(null);
    for (const l of RES.F1.lines) expect(alturaPlatibanda(l)).toBeNull();
    expect(alturaPlatibanda(calcular(380).RES.F1.lines.find((x: any) => x.label === 'P5'))).toBeNull();
  });
  it('esbeltez do trecho de baixo pela laje e da platibanda com h_ef = 2·h_p', () => {
    const {A} = calcular(380), r = linha(A, 'P1');
    expect(r.h).toBeCloseTo(2.8, 12);
    expect(r.lam).toBeCloseTo(20, 12);
    expect(r.plat.lam).toBeCloseTo(2 / 0.14, 12);
    expect(r.checks.find((c: any) => c.k === 'esbeltez').ok).toBe(true);
    expect(r.checks.find((c: any) => c.k === 'platibanda: esbeltez')).toMatchObject({ok: true});
  });
  it('vento na platibanda em balanço: M_k = w·h_p²/2 e tração na base', () => {
    const {S, A} = calcular(380), r = linha(A, 'P1'), P = S.calc ?? N.defaultCalc('concreto');
    const Pc = {...N.defaultCalc('concreto'), ...P};
    const q = pressaoDinamica(Pc), z1 = A.levelsMeta[0].z1, wk = q(z1) * Pc.cp;
    expect(r.plat.w).toBeCloseTo(wk, 12);
    expect(r.plat.Mk).toBeCloseTo(wk / 2, 12);
    expect(r.plat.tens).toBeCloseTo((1.4 * (wk / 2) / (0.14 ** 2 / 6) - 0.9 * Pc.pPar * 1 / 0.14) / 1000, 12);
    expect(r.checks.some((c: any) => c.k === 'platibanda: vento (balanço)')).toBe(true);
  });
  it('platibanda de 170 cm armada no balanço: 2·170/14 = 24,3 ≤ 30 (alvenaria armada; revisor, 23/11/2026); com a chave desligada, > 24 reprova', () => {
    const r = linha(calcular(450).A, 'P1');
    expect(r.plat.lam).toBeCloseTo(340 / 14, 12);
    expect(r.checks.some((c: any) => c.k === 'platibanda: vento (balanço)' && c.arm)).toBe(true);
    expect(r.checks.find((c: any) => c.k === 'platibanda: esbeltez').ok).toBe(true);
    const {S} = calcular(450); S.calc = {...S.calc, esbeltezArmada: false};
    const r0 = linha(N.calcStructure(S, {F1: N.paginate(N.floorView(S, S.floors[0]))}) as any, 'P1');
    expect(r0.checks.find((c: any) => c.k === 'platibanda: esbeltez').ok).toBe(false);
  });
  it('platibanda alta demais reprova na esbeltez mesmo armada: 2·220/14 = 31,4 > 30', () => {
    const r = linha(calcular(500).A, 'P1');
    expect(r.plat.lam).toBeCloseTo(440 / 14, 12);
    expect(r.checks.find((c: any) => c.k === 'platibanda: esbeltez').ok).toBe(false);
  });
});
