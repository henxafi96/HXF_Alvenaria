/**
 * Lote 3 do plano Bastos: flexocompressão (NBR 16868-1, 11.5.2 a 11.5.4) e armadura mínima de parede armada (12.2).
 * Valores de referência: contas à mão abaixo, com as fórmulas da norma (Bastos 10.6 reproduz as mesmas).
 */
import {describe, expect, it} from 'vitest';
import {readFileSync} from 'node:fs';
import {fatorK, momentoSegundaOrdem, armaduraTracaoFlexao, armaduraParedeArmada, secaoComAbas, balancoAba} from '../src';
import * as N from '../src/motor/index';

describe('fator K (11.5.2)', () => {
  it('fora do plano: 1,5 sem graute, 2,0 grauteado; sem flange na extremidade, K·R', () => {
    expect(fatorK({foraDoPlano: true, grauteado: false, travadaPorFlange: true, R: 0.875})).toBe(1.5);
    expect(fatorK({foraDoPlano: true, grauteado: true, travadaPorFlange: true, R: 0.875})).toBe(2.0);
    expect(fatorK({foraDoPlano: true, grauteado: true, travadaPorFlange: false, R: 0.875})).toBeCloseTo(1.75, 12);
  });
  it('no plano: 1,5, e 1,5·R sem flange', () => {
    expect(fatorK({foraDoPlano: false, grauteado: true, travadaPorFlange: true, R: 0.875})).toBe(1.5);
    expect(fatorK({foraDoPlano: false, grauteado: false, travadaPorFlange: false, R: 0.875})).toBeCloseTo(1.3125, 12);
  });
});

describe('2ª ordem (11.5.4) e armadura (11.5.3, 12.2)', () => {
  it('M_2d = N_d·h_e²/(3600·t): 50 kN, h_e = 280, t = 14 (λ = 20) → 77,78 kN·cm; λ ≤ 16 → 0', () => {
    expect(momentoSegundaOrdem(50, 280, 14)).toBeCloseTo(50 * 280 * 280 / (3600 * 14), 9);
    expect(momentoSegundaOrdem(50, 280, 14)).toBeCloseTo(77.78, 2);
    expect(momentoSegundaOrdem(50, 224, 14)).toBe(0);
  });
  it('faixa de 1 m, t = 14, N = 10 kN, M = 200 kN·cm → σ_t = 0,541 MPa, x_t = 6,18 cm, T = 16,72 kN, A_s = 0,769 cm²', () => {
    // A = 1400 cm², W = 100·14²/6 = 3266,7 cm³; σ = 200/3266,7 ∓ 10/1400 = 0,06122 ∓ 0,00714 kN/cm²
    // x_t = 14·0,5408/(0,5408 + 0,6837) = 6,183; T = ½·0,05408·6,183·100 = 16,72 kN; A_s = 16,72/(0,5·43,48) = 0,769
    const r = armaduraTracaoFlexao(10, 200, 100, 14);
    expect(r.sigT).toBeCloseTo(0.5408, 4); expect(r.sigC).toBeCloseTo(0.6837, 4); expect(r.xt).toBeCloseTo(6.183, 3);
    expect(r.T).toBeCloseTo(16.72, 2); expect(r.As).toBeCloseTo(0.769, 3);
    expect(armaduraTracaoFlexao(30, 50, 100, 14).As).toBe(0);
  });
  it('12.2: max(A_s,nec, min(0,10 %·A, 1,4·A_s,nec))', () => {
    expect(armaduraParedeArmada(0.769, 1400)).toBeCloseTo(1.4 * 0.769, 12); // 1,077 < 1,4 (mínima dispensada)
    expect(armaduraParedeArmada(1.2, 1400)).toBeCloseTo(1.4, 12);          // 1,68 > 1,4: governa a mínima
    expect(armaduraParedeArmada(2, 1400)).toBe(2);
    expect(armaduraParedeArmada(0, 1400)).toBe(0);
  });
});

describe('no motor (sobrado-blc39 com vento de 45 m/s)', () => {
  const rodar = (calc: Record<string, unknown>): any => {
    const S: any = N.migrate(JSON.parse(readFileSync(new URL('../../../prototipo/test/fixtures/sobrado-blc39.json', import.meta.url), 'utf8')));
    S.calc = {...S.calc, vento: true, V0: 45, ...calc};
    const RES: any = {}; for (const f of S.floors) RES[f.id] = N.paginate(N.floorView(S, f));
    return (N as any).calcStructure(S, RES);
  };
  const linhas = (C: any) => C.levels.flatMap((L: any) => L.rows.map((r: any) => ({...r, nivel: L.name})));
  it('fora do plano: espaçamento menor (f_s = 0,5·f_yd, 2ª ordem, mínima), nunca maior que o da 0.11.0', () => {
    const a = linhas(rodar({flexoArmada: false})), b = linhas(rodar({}));
    let menor = 0;
    a.forEach((r: any, i: number) => {
      const q = b[i]; if (!r.fora?.sp || !q.fora?.sp) return;
      expect(q.fora.sp).toBeLessThanOrEqual(r.fora.sp); if (q.fora.sp < r.fora.sp) menor++;
      expect(q.fora.AsM).toBeGreaterThan(r.fora.AsM);
    });
    expect(menor).toBeGreaterThan(0);
  });
  it('no plano: A_s por borda pelo menos o dobro (0,5·f_yd) e tensão de compressão com K·R nos trechos sem flange', () => {
    const a = linhas(rodar({flexoArmada: false, abasContraventamento: false, porticos: false})), b = linhas(rodar({abasContraventamento: false, porticos: false}));
    let comAs = 0;
    a.forEach((r: any, i: number) => {
      const q = b[i]; if (!r.plano || !q.plano) return;
      expect(q.plano.sc).toBeGreaterThanOrEqual(r.plano.sc - 1e-12);
      if (r.plano.As > 0) { comAs++; expect(q.plano.As).toBeGreaterThanOrEqual(2 * r.plano.As - 1e-9); }
    });
    expect(comAs).toBeGreaterThan(0);
  });
});

describe('abas nos painéis de contraventamento (10.1.3)', () => {
  it('balanço até 6·t', () => { expect(balancoAba(120, 14)).toBe(84); expect(balancoAba(50, 14)).toBe(50); expect(balancoAba(-3, 14)).toBe(0); });
  it('alma 14 × 300 sem abas: I = t·L³/12 = 31,5·10⁶ cm⁴, W = t·L²/6 = 210.000 cm³', () => {
    const s0 = secaoComAbas(0, 300, 14, []);
    expect(s0.I).toBeCloseTo(31.5e6, 3); expect(s0.W).toBeCloseTo(210000, 3); expect(s0.xg).toBe(150);
  });
  it('aba em T numa ponta (14 × 168, eixo em x = 7): centroide 98,67 cm, I = 62,37·10⁶ cm⁴', () => {
    // A_w = 4200 (x = 150), A_f = 2352 (x = 7): x_g = (630.000 + 16.464)/6552 = 98,666
    // I = 31,5·10⁶ + 4200·(51,334)² + 168·14³/12 + 2352·(91,666)² = 62,37·10⁶ cm⁴; W pela fibra mais distante (300 − 98,666)
    const s1 = secaoComAbas(0, 300, 14, [{x: 7, t: 14, b: 168}]);
    const xg = (4200 * 150 + 2352 * 7) / 6552, I = 31.5e6 + 4200 * (150 - xg) ** 2 + 168 * 14 ** 3 / 12 + 2352 * (7 - xg) ** 2;
    expect(s1.xg).toBeCloseTo(98.667, 3); expect(s1.I).toBeCloseTo(I, 3); expect(s1.I / 1e6).toBeCloseTo(62.37, 2);
    expect(s1.W).toBeCloseTo(I / (300 - xg), 3);
  });
  it('no motor: com abas, a inércia de cada trecho não diminui e o rateio de cada direção soma 1', () => {
    const S: any = N.migrate(JSON.parse(readFileSync(new URL('../../../prototipo/test/fixtures/sobrado-blc39.json', import.meta.url), 'utf8')));
    S.calc = {...S.calc, vento: true, V0: 45};
    const RES: any = {}; for (const f of S.floors) RES[f.id] = N.paginate(N.floorView(S, f));
    const C: any = (N as any).calcStructure(S, RES);
    let comAbas = 0;
    for (const p of C.panels) { expect(p.secao.I).toBeGreaterThanOrEqual(p.t * p.L ** 3 / 12 - 1e-12); if (p.secao.abas) comAbas++; }
    expect(comAbas).toBeGreaterThan(0);
    for (const f of S.floors) for (const d of ['x', 'y']) {
      const ps = C.prep[f.id].allP.filter((p: any) => p.lat?.dir === d);
      if (ps.length) expect(ps.reduce((a: number, p: any) => a + p.lat.share, 0)).toBeCloseTo(1, 9);
    }
  });
});

describe('decisões do revisor no lote 3 (22/11/2026)', () => {
  const rodar = (calc: Record<string, unknown>): any => {
    const S: any = N.migrate(JSON.parse(readFileSync(new URL('../../../prototipo/test/fixtures/casa-29.json', import.meta.url), 'utf8')));
    S.calc = {...S.calc, vento: true, V0: 100, cat: 'I', classe: 'C', cp: 1.5, matLv: {[S.floors[0].id + '#0']: {fbk: 4}}, ...calc};
    const RES: any = {}; for (const f of S.floors) RES[f.id] = N.paginate(N.floorView(S, f));
    return (N as any).calcStructure(S, RES);
  };
  it('K = 2,0 fora do plano no trecho totalmente grauteado: f_pk,nec acima do prisma cheio com K = 1,5 passa com K = 2,0', () => {
    // casa-29, vento de 100 m/s (caso de teste), f_bk 4 fixado: f_pk* = 6,4 MPa; f_pk,nec ≈ 7,5 (K = 1,5) e ≈ 5,7 (K = 2,0)
    const L = rodar({}).levels[0], L0 = rodar({flexoArmada: false}).levels[0];
    const ext = L.rows.filter((r: any) => r.fora);
    expect(ext.length).toBeGreaterThan(0);
    for (const r of ext) {
      expect(r.fpkReq).toBeGreaterThan(L.spec.fpks); expect(r.fpkReqG).toBeLessThanOrEqual(L.spec.fpks);
      expect(r.graute).toBe(1); expect(r.okC).toBe(true);
      expect(r.checks.find((c: any) => c.k === 'compressão').txt).toMatch(/K = 2,0/);
    }
    for (const r of L0.rows.filter((x: any) => x.fora)) expect(r.okC).toBe(false);
  });
  it('2ª ordem na mesma combinação da tração (0,9·G + 1,4·W): A_s entre o sem 2ª ordem e o com N_d máximo', () => {
    // trecho com λ = h_e/t > 16 (com h_e menor pelo travamento lateral, λ ≤ 16 dispensa a 2ª ordem)
    const r = rodar({}).levels[0].rows.find((x: any) => x.fora?.AsNec && (x.he ?? x.h) / x.p.t > 16);
    const t = r.p.t * 100, h = (r.he ?? r.h) * 100, Md = 1.4 * r.fora.Mk * 100; // M_2d com a altura efetiva (9.4.1)
    const sem = armaduraTracaoFlexao(0.9 * r.nG, Md, 100, t).As, comMax = armaduraTracaoFlexao(0.9 * r.nG, Md + momentoSegundaOrdem(1.4 * (r.nG + r.nQ), h, t), 100, t).As;
    expect(r.fora.AsNec).toBeCloseTo(armaduraTracaoFlexao(0.9 * r.nG, Md + momentoSegundaOrdem(0.9 * r.nG, h, t), 100, t).As, 9);
    expect(r.fora.AsNec).toBeGreaterThan(sem); expect(r.fora.AsNec).toBeLessThan(comMax);
  });
});
