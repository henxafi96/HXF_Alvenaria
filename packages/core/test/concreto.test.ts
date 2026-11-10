import {describe, expect, it} from 'vitest';
import {materiaisConcreto, flexaoRetangular, flexaoT, ancoragemBasica, ancoragemNecessaria, traspasse, verificaFissuracao, aberturaFissura, inerciaBranson, rhoMin, CAA} from '../src';
import {loadLegacy} from '../../../prototipo/legacy.mjs';

const C25 = materiaisConcreto(25);
const L = loadLegacy();

describe('materiais (NBR 6118, 8.2)', () => {
  it('C25 / CA-50', () => {
    expect(C25.fcd).toBeCloseTo(17.857, 3);
    expect(C25.fyd).toBeCloseTo(434.78, 2);
    expect(C25.fctm).toBeCloseTo(2.565, 3);
    expect(C25.Ecs).toBeCloseTo(24150, -1); // 0,8625 × 28000
  });
  it('rejeita fck fora do grupo I', () => {
    expect(() => materiaisConcreto(15)).toThrow(RangeError);
    expect(() => materiaisConcreto(60)).toThrow(RangeError);
  });
  it('ρmín Tabela 17.3', () => { expect(rhoMin(25)).toBe(0.0015); expect(rhoMin(40)).toBe(0.00179); });
});

describe('flexão (17.2)', () => {
  it('20×45, d = 41, C25, Md = 100 kN·m → As = 6,30 cm²', () => {
    const r = flexaoRetangular(100, 20, 41, C25);
    expect(r.ok).toBe(true);
    // cálculo manual: x = 1,25d(1 − √(1 − Md/(0,425 b d² fcd))) = 11,29 cm; As = Md/(fyd(d − 0,4x)) = 6,30 cm²
    expect(r.x!).toBeCloseTo(11.29, 2);
    expect(r.As!).toBeCloseTo(6.30, 2);
  });
  it('acusa x/d > 0,45 e momento acima da capacidade', () => {
    expect(flexaoRetangular(180, 20, 41, C25).ok).toBe(false);
    expect(flexaoRetangular(500, 20, 41, C25).motivo).toMatch(/capacidade/);
  });
  it('seção T com LN na mesa = retangular bf', () => {
    const t = flexaoT(60, 100, 15, 10, 36, C25), r = flexaoRetangular(60, 100, 36, C25);
    expect(t.mesa).toBe(true); expect(t.As).toBeCloseTo(r.As!, 9);
  });
  it('Branson limitado a Ic', () => { expect(inerciaBranson(5, 10, 1000, 300)).toBe(1000); expect(inerciaBranson(20, 10, 1000, 300)).toBeCloseTo(387.5, 6); });
});

describe('ancoragem e traspasse (9.4, 9.5)', () => {
  it('ℓb C25 boa aderência: Ø10 = 38 cm, Ø12,5 = 48 cm', () => {
    expect(ancoragemBasica(10, C25)).toBe(38);
    expect(ancoragemBasica(12.5, C25)).toBe(48);
  });
  it('má aderência aumenta 1/0,7', () => { expect(ancoragemBasica(10, C25, false)).toBe(54); });
  it('ℓb,nec respeita o mínimo', () => { expect(ancoragemNecessaria(10, C25, 0.1, 10, true).lbNec).toBe(12); });
  it('traspasse 100% emendado Ø10 = 2·38 = 76 cm', () => { expect(traspasse(10, C25, 1, 1)).toBe(76); });
});

describe('fissuração (17.3.3.2)', () => {
  it('w1/w2 conferidos à mão', () => {
    // φ10, σ = 250 MPa, ρr = 2%, fctm = 2,565: w1 = 10/28,125·250/210000·3·250/2,565 = 0,124; w2 = …(200 + 45) = 0,104
    const w = aberturaFissura(10, 250, 0.02, 2.565);
    expect(w.w1).toBeCloseTo(0.1238, 3); expect(w.w2).toBeCloseTo(0.1037, 3); expect(w.wk).toBe(w.w2);
  });
  it('seção T: compressão na mesa (bc) reduz σs em relação a usar só a alma', () => {
    // o protótipo usava b_w também na zona comprimida (conservador); o core aceita b_c = b_f para momento positivo
    const base = {b: 15, h: 40, d: 36, As: 3, phi: 10, n: 2};
    expect(verificaFissuracao(30, {...base, bc: 60}, C25, 0.3).sigma).toBeLessThan(verificaFissuracao(30, base, C25, 0.3).sigma);
  });
  it('sem tensão não fissura', () => { expect(aberturaFissura(10, 0, 0.01, 2.5).wk).toBe(0); });
});

describe('equivalência com o protótipo', () => {
  const casos = [20, 25, 30, 35, 40, 50];
  it('mat()', () => {
    for (const fck of casos) {
      const a = materiaisConcreto(fck), b = L.mat({fck, fyk: 500});
      expect(a.fcd / 10).toBeCloseTo(b.fcd, 10); expect(a.fctd / 10).toBeCloseTo(b.fctd, 10); expect(a.Ecs / 10).toBeCloseTo(b.Ecs, 8);
    }
  });
  it('flexRect, ancoragens, fissuração', () => {
    for (const fck of casos) {
      const a = materiaisConcreto(fck), b = L.mat({fck, fyk: 500});
      for (const Md of [10, 40, 80, 120]) {
        const r1 = flexaoRetangular(Md, 20, 41, a), r2 = L.flexRect(Md * 100, 20, 41, b);
        expect(r1.ok).toBe(r2.ok); if (r2.As !== undefined) expect(r1.As!).toBeCloseTo(r2.As, 10);
      }
      for (const phi of [5, 6.3, 8, 10, 12.5, 16, 20, 25]) {
        expect(ancoragemBasica(phi, a)).toBe(L.lbBasic(phi, b));
        expect(ancoragemNecessaria(phi, a, 2, 3, true).lbNec).toBe(L.lbNec(phi, b, 2, 3, true).lbn);
        for (const pct of [20, 33, 50, 100]) expect(traspasse(phi, a, 2, 3, pct)).toBe(L.l0t(phi, b, 2, 3, pct));
        const sec = {b: 20, h: 45, d: 41, As: 4, phi, n: 3};
        const c1 = verificaFissuracao(25, sec, a, CAA.II.wk), c2 = L.crackCheck(2500, sec, b, {caa: 'II'});
        expect(c1.wk).toBeCloseTo(c2.wk, 10); expect(c1.ok).toBe(c2.ok);
      }
    }
  });
});
