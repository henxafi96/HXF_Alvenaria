/**
 * Fundações: conferência da parte estrutural contra a NBR 6118:2026, 22.6 (sapatas) e 22.7 (blocos sobre estacas).
 */
import {describe, expect, it} from 'vitest';
import {blockDesign, estType, FUND_DEF, normFund} from '../src/motor/fundacoes';
import {mat} from '../src/motor/concreto';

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
