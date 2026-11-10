// Valores de referência (conta à mão) para as rotinas de concreto do motor (motor/concreto.ts).
import {describe, expect, it} from 'vitest';
import {mat, mesh, ssBeam, deflect, designRCBeam, crackedI, C_DEF, M_POS, M_NEG, TRS, CONC_DEF, esc0} from '../src/motor/concreto';

const M = mat({fck: 25, fyk: 500});

describe('motor/concreto: auxiliares', () => {
  it('malha por metro: 2,0 cm²/m em laje de 10 cm → Ø6,3 c/15', () => {
    // Ø5: s = ⌊0,196/2,0·100⌋ = 9 < 10 → Ø6,3: s = ⌊0,312/2,0·100⌋ = 15 ≤ mín(20; 20)
    expect(mesh(2.0, 10)).toMatchObject({txt: 'Ø6,3 c/15', d: 6.3, s: 15});
    expect(mesh(0.5, 8).s).toBe(16); // Ø5 c/39 limitado a 2h = 16
  });
  it('viga biapoiada: reações de carga pontual e momento máximo de carga uniforme', () => {
    const r = ssBeam(400, [{a: 100, F: 40}], 0);
    expect(r.R0).toBeCloseTo(30, 12); expect(r.R1).toBeCloseTo(10, 12);
    const u = ssBeam(400, [], 0.1); // 10 kN/m em 4 m: M = qL²/8 = 2000 kN·cm
    expect(Math.max(...u.M)).toBeCloseTo(2000, 9);
  });
  it('flecha numérica ≈ 5qL⁴/384EI (erro < 0,1%)', () => {
    const L = 500, q = 0.15, EI = 2.4e3 * 14 * 40 ** 3 / 12, u = ssBeam(L, [], q);
    expect(deflect(u.xs, u.M, EI) / (5 * q * L ** 4 / (384 * EI))).toBeCloseTo(1, 3);
  });
  it('coeficientes de Grashof por número de engastes', () => {
    expect([C_DEF(0), C_DEF(1), C_DEF(2)]).toEqual([5 / 384, 2 / 384, 1 / 384]);
    expect([M_POS(0), M_POS(2), M_NEG(1), M_NEG(2)]).toEqual([8, 24, 8, 12]);
  });
  it('estádio II de seção retangular', () => {
    // b = 100, d = 7,5, As = 2, αe = 8: A = 16; x = (−16 + √(256 + 2·100·16·7,5))/100 = (−16 + 155,743)/100 = 1,3974 cm
    expect(crackedI(100, 7.5, 2, 8).x).toBeCloseTo(1.3974, 4);
  });
  it('treliças em ordem de altura e defaults do concreto', () => {
    expect(TRS.map(t => t.h)).toEqual([...TRS.map(t => t.h)].sort((a, b) => a - b));
    expect(CONC_DEF).toMatchObject({fck: 25, caa: 'II', cViga: 3});
    expect(esc0('<V1 & V2>')).toBe('&lt;V1 &amp; V2&gt;');
  });
});

describe('motor/concreto: viga biapoiada (designRCBeam)', () => {
  // 14×40, vão 4 m, g = 8 kN/m, q = 3 kN/m: M_d = 1,4·11·4²/8 = 30,8 kN·m; V_d = 1,4·11·2 = 30,8 kN
  const Pc = {...CONC_DEF};
  const r = designRCBeam({name: 'V1', L: 400, b: 14, h: 40, wg: 0.08, wq: 0.03, pts: [], hasWalls: false, apoio: 19}, Pc, M);
  it('esforços', () => { expect(r.Md / 100).toBeCloseTo(30.8, 6); expect(r.Vd).toBeCloseTo(30.8, 6); expect(r.R[0]).toBeCloseTo(22, 9); });
  it('d = h − c − φt − φ/2 e armadura', () => {
    expect(r.d).toBeCloseTo(40 - 3 - 0.5 - 0.6, 12);
    // x = 1,25d(1 − √(1 − 3080/(0,425·14·35,9²·1,7857))) = 1,25·35,9·(1 − 0,8804) = 5,37 cm;
    // As = 3080/(43,478·(35,9 − 0,4·5,37)) = 2,10 cm²; Ø8 e Ø10 não cabem numa camada em b = 14 → 2Ø12,5
    expect(r.fl.x!).toBeCloseTo(5.37, 2); expect(r.As).toBeCloseTo(2.10, 2);
    expect(r.bars!.txt).toBe('2Ø12,5'); expect(r.ok).toBe(true);
  });
  it('ancoragem no apoio com gancho: ℓb,nec = máx(0,7·48·A_s,calc/A_s,ef; 0,3·48) → 15 cm', () => {
    expect(r.anc!.lb).toBe(48); expect(r.anc!.lbn).toBe(15); expect(r.anc!.avail).toBe(16);
    const curto = designRCBeam({...r.spec, apoio: 14}, Pc, M); // 14 − 3 = 11 cm < 15 cm
    expect(curto.checks.find(c => c.k === 'ancoragem no apoio')!.ok).toBe(false);
  });
  it('estribo mínimo: ρsw = 0,2·fctm/fywk', () => { expect(r.asw * 100).toBeCloseTo(0.2 * 2.565 / 500 * 14 * 100, 2); });
});
