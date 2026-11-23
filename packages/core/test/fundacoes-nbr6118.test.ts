/**
 * Fundações: conferência da parte estrutural contra a NBR 6118:2026, 22.6 (sapatas) e 22.7 (blocos sobre estacas),
 * e da parte geotécnica e executiva contra a NBR 6122:2022 (7.6.2, 7.7.1, 7.7.3, 8.6.3 e Tabela 4).
 */
import {describe, expect, it} from 'vitest';
import {areaComprimida, armaduraEstaca, blockDesign, EST_TIPOS, estType, FUND_DEF, normFund, sapataDesign} from '../src/motor/fundacoes';
import {mat} from '../src/motor/concreto';
import {readFileSync} from 'node:fs';
import {calcStructure, floorView, fundAll, fundAutoEls, migrate, paginate} from '../src/motor';

const Fp = normFund({...FUND_DEF, estacas: [{id: 'e', nome: 'E1', tipo: 'escavada', D: 25, L: 8, Padm: 300}], estDef: 'e'});
const E = estType(Fp, 'e'), M = mat({fck: 25, fyk: 500}), M0 = mat({fck: 25, fyk: 500, nbr2026: false});

describe('blocos (22.7)', () => {
  it('4 estacas: distribuição com 20 % de 2R_s em cada direção; bloco rígido; suspensão dispensada', () => {
    const b = blockDesign('B', 600, 4, Fp, E, M, 15, 25);
    expect(b.dist!.Fx).toBeCloseTo(2 * b.Rs!, 9); expect(b.dist!.Fy).toBeCloseTo(2 * b.Rs!, 9);
    expect(b.dist!.Ax).toBeCloseTo(0.2 * 2 * b.Rs! / (50 / 1.15 / 1), 6);   // f_yd em kN/cm² = 43,48
    // malha: o maior entre a área por metro e Ø8 c/15 (3,35 cm²/m)
    expect(b.dist!.mx.A).toBeGreaterThanOrEqual(Math.max(b.dist!.Ax / (b.b! / 100), 3.35) - 1e-6);
    const rig = b.checks.find(c => c.k === 'bloco rígido')!;
    expect(rig.ok).toBe(b.h! >= (b.a! - 15) / 3 - 1e-6);
    expect(b.checks.find(c => c.k === 'armadura de suspensão')!.ok).toBe(true);   // e = 85 ≤ 3h
  });
  it('3 estacas: trações 2R_s em x e √3·R_s em y; 2 estacas: R_s nas duas, com malha inferior', () => {
    const b3 = blockDesign('B', 400, 3, Fp, E, M, 15, 25), b2 = blockDesign('B', 250, 2, Fp, E, M, 15, 25);
    expect(b3.dist!.Fy / b3.dist!.Fx).toBeCloseTo(Math.sqrt(3) / 2, 9);
    expect(b2.dist!.Fx).toBeCloseTo(b2.Rs!, 9); expect(b2.arm).toMatch(/malha inferior/);
  });
  it('chave nbr2026 = false: sem as verificações novas (0.11.0)', () => {
    const b = blockDesign('B', 600, 4, Fp, E, M0, 15, 25);
    expect(b.dist).toBeUndefined(); expect(b.checks.some(c => c.k === 'bloco rígido')).toBe(false);
  });
});

describe('NBR 6122:2022', () => {
  const Fs = normFund({...FUND_DEF, estacas: [{id: 's', nome: 'S1', tipo: 'strauss', D: 32, L: 8, Padm: 300}], estDef: 's'});
  it('Tabela 4: Strauss 5,0 MPa (4,0 na 0.11.0) → P_str = 0,5·π·32²/4 = 402,1 kN', () => {
    expect(estType(Fs, 's', true).Pstr).toBeCloseTo(0.5 * Math.PI * 32 * 32 / 4, 9);   // 402,12 kN
    expect(estType(Fs, 's').Pstr).toBeCloseTo(0.4 * Math.PI * 32 * 32 / 4, 9);         // 321,70 kN (0.11.0)
  });
  it('Tabela 4: armadura de ligação 0,4 % da seção, mín. 4 barras, 2 m (escavada, Strauss) ou 4 m (hélice)', () => {
    // Ø25: 0,004·490,87 = 1,963 cm² → 4Ø8 (2,01 cm²) × 2 m
    const a = armaduraEstaca({T: EST_TIPOS.escavada!, Ae: Math.PI * 25 * 25 / 4})!;
    expect(a.As).toBeCloseTo(1.9635, 4); expect([a.n, a.d, a.L]).toEqual([4, 8, 200]);
    // Ø50 hélice: 0,004·1963,5 = 7,854 cm² → Ø8: 16 barras (> 8); Ø10: ⌈7,854/0,785⌉ = 10 (> 8); Ø12,5: ⌈7,854/1,227⌉ = 7 → 7Ø12,5 × 4 m
    const h = armaduraEstaca({T: EST_TIPOS.helice!, Ae: Math.PI * 50 * 50 / 4})!;
    expect([h.n, h.d, h.L]).toEqual([7, 12.5, 400]);
    expect(armaduraEstaca({T: EST_TIPOS.premoldada!, Ae: 900})).toBeNull();
  });
  it('7.7.1: sapata com B informado abaixo de 60 cm não passa', () => {
    const sp = sapataDesign('S', 50, 50, 25, {sigma: 200, sapHmin: 25, cob: 4.5}, M, 15, 25);
    expect(sp.checks.find(c => c.k === 'dimensão mínima')!.ok).toBe(false); expect(sp.ok).toBe(false);
    expect(sapataDesign('S', 50, 50, 25, {sigma: 200, sapHmin: 25, cob: 4.5}, M0, 15, 25).checks.some(c => c.k === 'dimensão mínima')).toBe(false);
  });
  it('7.6.2: área comprimida de base rígida sem tração', () => {
    // σ_mín ≥ 0: toda comprimida
    expect(areaComprimida({x: 50, y: 0}, 600, 400, 1)).toBe(1);
    // e = B/4 numa direção: 3·(1/2 − 1/4) = 0,75 ≥ 2/3
    expect(areaComprimida({x: 150, y: 0}, 600, 400, -5)).toBeCloseTo(0.75, 12);
    // e = 0,3·B: 3·(0,5 − 0,3) = 0,6 < 2/3; nas duas direções e = B/5: (3·0,3)² = 0,81
    expect(areaComprimida({x: 180, y: 0}, 600, 400, -5)).toBeCloseTo(0.6, 12);
    expect(areaComprimida({x: 120, y: 80}, 600, 400, -5)).toBeCloseTo(0.81, 12);
  });
  it('Tabela 4: tensão da estaca descrita como limite para dispensar armadura', () => {
    const b = blockDesign('B', 600, 4, Fp, estType(Fp, 'e', true), M, 15, 25);
    expect(b.checks.find(c => c.k === 'tensão na estaca (estrutural)')!.txt).toMatch(/dispensa armadura/);
  });
});

describe('NBR 6122:2022 no cálculo da fundação lançada (casa-29, 11 blocos de 1 estaca Ø25)', () => {
  it('armadura de ligação no quadro (4Ø8 × 2 m por estaca) e lastro de 5 cm sob os blocos (11 × 0,60² = 3,96 m²)', () => {
    const S = migrate(JSON.parse(readFileSync(new URL('../../../prototipo/test/fixtures/casa-29.json', import.meta.url), 'utf8')));
    const pag: Record<string, any> = Object.fromEntries(S.floors.map((f: any) => [f.id, paginate(floorView(S, f))]));
    let alv = calcStructure(S, pag); S.fund.els = fundAutoEls(S, pag, alv, 'estaca'); alv = calcStructure(S, pag);
    const F = fundAll(S, pag, alv), est = F.bars.filter(b => b.el.startsWith('Estacas '));
    expect(est.map(b => [b.phi, b.n, b.comp])).toEqual([[8, 44, 200]]);
    expect(F.lastro).toBeCloseTo(11 * 0.36, 9);
    expect(F.quant.find(q => q[0]!.startsWith('Lastro'))![2]).toBe('—');   // fora do volume estrutural
    S.conc = {...(S.conc || {}), nbr2026: false};
    const F0 = fundAll(S, pag, alv);
    expect(F0.bars.some(b => b.el.startsWith('Estacas '))).toBe(false); expect(F0.lastro).toBeUndefined();
  });
});
