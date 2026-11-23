// Valores de referência (conta à mão) para as rotinas de fundação do motor (motor/fundacoes.ts).
import {describe, expect, it} from 'vitest';
import {blockDesign, sapataDesign, settle, contBeam, iwRigid, estType, normFund, pickMesh, ceil5} from '../src/motor/fundacoes';
import {mat} from '../src/motor/concreto';

const M = mat({fck: 25, fyk: 500}), M0 = mat({fck: 25, fyk: 500, nbr2026: false});
const Fp = normFund({estacas: [{id: 'e', nome: 'E1', tipo: 'escavada', D: 25, L: 8, Padm: 250}], estDef: 'e'} as any);
const E = estType(Fp, 'e');

describe('motor/fundacoes: estaca do cadastro', () => {
  it('área, limite estrutural (5 MPa, NBR 6122) e carga informada', () => {
    expect(E.Ae).toBeCloseTo(Math.PI * 25 * 25 / 4, 12); expect(E.Pstr).toBeCloseTo(0.5 * E.Ae, 9); expect(E.Pa).toBe(250);
  });
});

describe('motor/fundacoes: blocos', () => {
  it('2 estacas Ø25, R = 200 kN, baldrame 15 cm (Blévot)', () => {
    // e = máx(3·25; 25 + 60) = 85; d = máx(ceil5(0,6·77,5); ceil5(0,5·77,5)) = 50; h = 60; 140 × 60 cm
    // (largura ⌈25 + 30⌉₅ = 55 → 60 cm, NBR 6122:2022, 7.7.1)
    // tg θ = 50/(42,5 − 3,75) = 1,290 → θ = 52,2°; R_s = 1,15·280·(170 − 15)/(8·50) = 1,15·108,5 = 124,775 kN
    // (acréscimo de 15 % de Blévot, Bastos, Blocos 6.3) → A_s = 124,775/43,48 = 2,87 cm²
    const b = blockDesign('B1', 200, 2, {cob: 4.5}, E, M, 15, 25);
    expect([b.e, b.d, b.h, b.a, b.b]).toEqual([85, 50, 60, 140, 60]);
    expect(b.Rs!).toBeCloseTo(124.775, 9); expect(b.As!).toBeCloseTo(124.775 / (50 / 1.15), 9);
    expect(b.checks.find(c => c.k === 'ângulo das bielas')!.ok).toBe(true);
    // (200 + peso do bloco 25·1,4·0,60·0,6 = 12,6)/2 = 106,3 ≤ 250
    expect(b.w!).toBeCloseTo(12.6, 9); expect(b.ok).toBe(true);
    // 0.11.0 (chave nbr2026 = false): 140 × 55 cm e R_s = 108,5 kN
    const b0 = blockDesign('B1', 200, 2, {cob: 4.5}, E, M0, 15, 25);
    expect(b0.b).toBe(55); expect(b0.Rs!).toBeCloseTo(108.5, 9); expect(b0.w!).toBeCloseTo(11.55, 9);
  });
  it('1 estaca: fendilhamento T = 0,25·N_d·(1 − b/a), A_s mínimo 1,6 cm²', () => {
    // a = máx(⌈25 + 30⌉₅; ⌈15 + 20⌉₅; 60) = 60 (NBR 6122:2022, 7.7.1); 55 na 0.11.0
    const b = blockDesign('B2', 200, 1, {cob: 4.5}, E, M, 15, 25);
    expect([b.a, b.h]).toEqual([60, 40]); expect(b.As).toBe(1.6);
    expect(blockDesign('B2', 200, 1, {cob: 4.5}, E, M0, 15, 25).a).toBe(55);
  });
  it('sem carga admissível informada o bloco não passa e pede o dado', () => {
    const b = blockDesign('B3', 50, 1, {cob: 4.5}, {...E, Pa: null}, M, 15, 25);
    expect(b.ok).toBe(false); expect(b.checks[0]!.txt).toMatch(/não informada/);
  });
  it('estacas necessárias: R = 600 kN com P_adm 250 → 3', () => {
    expect(blockDesign('B4', 600, 2, {cob: 4.5}, E, M, 15, 25).nNeed).toBe(3);
  });
});

describe('motor/fundacoes: sapata isolada e recalque', () => {
  it('N = 300 kN, σ = 150 kPa → B = 150 cm, h = 45 cm (iteração com peso próprio)', () => {
    // B = 60 → 145 → 150 → 150: N = 300 + 25·1,5²·0,45 = 325,3 kN; σ = 325,3/2,25 = 144,6 kPa
    const s = sapataDesign('S1', 300, null, null, {sigma: 150, sapHmin: 25, cob: 4.5}, M, 15, 25);
    expect([s.B, s.h]).toEqual([150, 45]); expect(s.sigE).toBeCloseTo(325.3125 / 2.25, 9); expect(s.ok).toBe(true);
  });
  it('recalque elástico: σ = 100 kPa, B = 1,5 m, E_s = 10 MPa, ν = 0,3 → 11,2 mm', () => {
    expect(settle(100, 1.5, 1, {nu: 0.3, Es: 10})).toBeCloseTo(100 * 1.5 * 0.91 * 0.82 / 10, 9);
    expect(iwRigid(2)).toBe(1.2); expect(iwRigid(4)).toBeCloseTo(1.56, 12);
  });
});

describe('motor/fundacoes: viga contínua (MEF)', () => {
  it('dois vãos iguais com carga uniforme: reações 3/8·wL, 10/8·wL, 3/8·wL; M sobre o apoio = −wL²/8', () => {
    const r = contBeam(800, [0, 400, 800], [{a: 0, b: 800, w: 0.1}]);
    expect(r.R[0]!).toBeCloseTo(15, 6); expect(r.R[1]!).toBeCloseTo(50, 6); expect(r.R[2]!).toBeCloseTo(15, 6);
    expect(Math.min(...r.M)).toBeCloseTo(-0.1 * 400 ** 2 / 8, 3);
  });
  it('malha e arredondamento', () => {
    expect(pickMesh(3.0, false)).toMatchObject({txt: 'Ø8 c/16', s: 16}); // 0,503/3,0·100 = 16,7 → 16
    expect(ceil5(40.0000000001)).toBe(40); expect(ceil5(40.1)).toBe(45);
  });
});
