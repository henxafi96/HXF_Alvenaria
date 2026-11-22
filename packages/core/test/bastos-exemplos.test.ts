/**
 * Valores de referência: exemplos numéricos de Bastos, P. S. S., Alvenaria Estrutural, UNESP Bauru, jul/2021
 * (NBR 16868-1:2020). Itens 10.2.7 (compressão simples), 10.4.7 (flexão) e 10.5.4 (cisalhamento).
 * As tolerâncias seguem os arredondamentos da apostila (2 ou 3 algarismos significativos).
 */
import {describe, expect, it} from 'vitest';
import {prismaNecessario, redutorEsbeltez, armaduraCisalhamento, escolherEstribo, fvkArmada, taxaMinimaCisalhamento, escolherArmaduraHorizontal, aswNecessaria, BARRAS_ESTRIBO, fiadasCisalhamento, fiadasSemCanaleta} from '../src';
import {designBeam, ARG} from '../src/motor/alvenaria';

/** valor da apostila: confere com 1 % de tolerância (a apostila arredonda os passos intermediários) */
const ref = (v: number, alvo: number, tol = 0.01) => expect(Math.abs(v / alvo - 1), `${v} ≈ ${alvo}`).toBeLessThanOrEqual(tol);

describe('Bastos 10.2.7, exemplo 1: compressão simples', () => {
  it('t = 14, h = 280, p = 80 kN/m, 4 pavimentos → f_pk,mín = 2,61 MPa', () => {
    // N_d = 1,4·80·3,0 = 336 kN; σ_d na área bruta = 336/(14·300) = 0,08 kN/cm² = 0,80 MPa; R = 1 − (20/40)³ = 0,875
    expect(redutorEsbeltez(280, 14)).toBeCloseTo(0.875, 12);
    const sd = 1.4 * 80 * 3.0 / (14 * 300) * 10;
    expect(prismaNecessario(sd, {hef: 280, tef: 14})).toBeCloseTo(2.61, 2);
  });
});

describe('Bastos 10.4.7: flexão de vergas e vigas (designBeam)', () => {
  const arg = ARG[1]!;
  it('exemplo 1: verga 19×19, d = 14,5, f_d = 2,4 MPa, M_d = 251 kN·cm → x = 5,62 cm; A_s = 0,47 cm²; A_s,mín = 0,41', () => {
    const r = designBeam(251, 0, 19, 19, 0.24, 'barras', 4.5, arg);
    ref(r.x!, 5.62); expect(r.AsCalc!).toBeCloseTo(0.47, 2); expect(r.AsMin!).toBeCloseTo(0.41, 2);
    expect(r.x!).toBeLessThanOrEqual(0.45 * 14.5); expect(r.sol!.txt).toBe('1Ø8 CA-50');
  });
  it('exemplo 2: viga 14×39, d = 33, f_d = 3,15 MPa, M_d = 945 kN·cm → x = 9,10 cm; A_s = 0,74 cm²', () => {
    const r = designBeam(945, 0, 14, 39, 0.315, 'barras', 6, arg);
    expect(r.x!).toBeCloseTo(9.10, 1); expect(r.AsCalc!).toBeCloseTo(0.74, 2); expect(r.AsMin!).toBeCloseTo(0.69, 2);
  });
  it('exemplo 3: viga 14×69, d = 63, f_d = 4,0 MPa, M_d = 5.797 kN·cm → x = 24,28 cm; A_s = 2,50 cm²', () => {
    const r = designBeam(5797, 0, 14, 69, 0.40, 'barras', 6, arg);
    expect(r.x!).toBeCloseTo(24.28, 1); expect(r.AsCalc!).toBeCloseTo(2.50, 2); expect(r.AsMin!).toBeCloseTo(1.32, 2);
  });
});

describe('Bastos 10.5.4: armadura de cisalhamento', () => {
  it('ρ_w mínima: 0,07 % (f_gk 15), 0,098 % (f_gk 25), 0,14 % (f_gk 40)', () => {
    expect(taxaMinimaCisalhamento(15)).toBeCloseTo(0.0007, 12);
    expect(taxaMinimaCisalhamento(25)).toBeCloseTo(0.00098, 12);
    expect(taxaMinimaCisalhamento(40)).toBeCloseTo(0.0014, 12);
    expect(taxaMinimaCisalhamento(60)).toBeCloseTo(0.0014, 12);
  });
  it('exemplo 1: viga 19×39 de 2 fiadas, V_d = 12,6 kN → τ_vd = 0,201 < f_vd = 0,209; só a armadura mínima, 0,0133 cm²/cm', () => {
    const fvd = fvkArmada(2.40 / (19 * 33)) / 2;
    expect(fvkArmada(2.40 / (19 * 33))).toBeCloseTo(0.417, 3); ref(fvd, 0.209);
    const c = armaduraCisalhamento({Vd: 12.6, b: 19, d: 33, fvd, fpk: 8, fgk: 15, elemento: 'viga', minimaObrigatoria: true});
    expect(c.tau).toBeCloseTo(0.201, 3); expect(c.Vs).toBe(0); expect(c.asw).toBeCloseTo(0.0133, 4); expect(c.sMax).toBeCloseTo(16.5, 9);
    // s ≤ d/2 = 16,5: dois estribos de um ramo por furo de bloco de 39 cm → c/10; Ø5,0 dá 0,0196 cm²/cm
    const e = escolherEstribo({Vs: c.Vs, d: 33, aswMin: c.aswMin}, c.sMax, 20)!;
    expect(e.txt).toBe('estribo Ø5 c/10 (1 ramo)'); expect(e.aco).toBe('CA-60'); expect(e.aswNec).toBeCloseTo(0.0133, 4);
  });
  it('exemplo 2: verga 19×19 de 1 fiada, V_d = 5,92 kN → V_a = 5,26; V_s = 0,66 ≤ 12,1 kN; A_sw/s = 0,0014', () => {
    const fvd = fvkArmada(0.50 / (19 * 14.5)) / 2;
    expect(fvd).toBeCloseTo(0.191, 3);
    const c = armaduraCisalhamento({Vd: 5.92, b: 19, d: 14.5, fvd, fpk: 4.8, fgk: 15, elemento: 'viga', minimaObrigatoria: false});
    expect(c.tau).toBeCloseTo(0.215, 3); expect(c.Va).toBeCloseTo(5.26, 2); expect(c.Vs).toBeCloseTo(0.66, 2);
    expect(c.VsMax).toBeCloseTo(12.1, 1); expect(c.aswCalc).toBeCloseTo(0.0014, 4); expect(c.asw).toBeCloseTo(0.0133, 4);
  });
  it('exemplo 2, alternativa sem estribos: aumentar A_s da verga de 1 fiada eleva f_vd acima de τ_vd', () => {
    // Bastos: 1Ø8 + 1Ø10 (1,30 cm²) → f_vd = 0,217 ≥ 0,215. O programa usa barras iguais: a menor que atende é 2Ø10 (1,57 cm²).
    ref(fvkArmada(1.30 / (19 * 14.5)) / 2, 0.217);
    const r = designBeam(251, 5.92, 19, 19, 0.24, 'barras', 4.5, ARG[1]!, {fiadas: 1, fpk: 4.8, fgk: 15, passo: 15});
    expect(r.ok).toBe(true); expect(r.sol!.txt).toBe('2Ø10 CA-50'); expect(r.est).toBeUndefined();
    // limite de Ø12,5 (revisor, 22/11/2026): com V_d maior, nem 2Ø12,5 atende e a verga de 1 fiada reprova (sobe para 2)
    const r2 = designBeam(251, 7, 19, 19, 0.24, 'barras', 4.5, ARG[1]!, {fiadas: 1, fpk: 4.8, fgk: 15, passo: 15});
    expect(r2.ok).toBe(false); expect(r2.why).toMatch(/τ_vd/);
    expect(r.tau!).toBeLessThanOrEqual(r.fvd! + 1e-9);
  });
  it('exemplo 3: viga 14×69, V_d = 54 kN → V_a = 17,6; V_s = 36,4 ≤ 49,9 kN; A_sw/s = 0,0177 > mín 0,0137 → Ø8 c/20', () => {
    const fvd = fvkArmada(2.40 / (14 * 63)) / 2;
    expect(fvd).toBeCloseTo(0.199, 3);
    const c = armaduraCisalhamento({Vd: 54, b: 14, d: 63, fvd, fpk: 8, fgk: 25, elemento: 'viga', minimaObrigatoria: true});
    expect(c.tau).toBeCloseTo(0.612, 3); ref(c.Va, 17.6); ref(c.Vs, 36.4);
    ref(c.VsMax, 49.9); ref(c.aswCalc, 0.0177); expect(c.aswMin).toBeCloseTo(0.0137, 4);
    expect(c.sMax).toBeCloseTo(31.5, 9);
    // Bastos: Ø6,3 c/20 (0,0155) não atende; Ø8 c/20 (0,025) atende. Com o Ø5 em CA-60 (f_yd = 521,7 MPa):
    // A_sw/s = 36,4/(0,75·52,17·63) = 0,0148 > 0,196/20 = 0,0098, também não atende; a escolha continua Ø8 c/20
    const e = escolherEstribo({Vs: c.Vs, d: 63, aswMin: c.aswMin}, c.sMax, 20)!;
    expect(e.txt).toBe('estribo Ø8 c/20 (1 ramo)'); expect(e.aco).toBe('CA-50'); ref(e.aswNec, 0.0177);
    expect(aswNecessaria({Vs: c.Vs, d: 63, aswMin: c.aswMin}, BARRAS_ESTRIBO[0]!)).toBeCloseTo(c.Vs / (0.75 * 60 / 1.15 * 63), 9);
  });
  it('parede: taxa mínima de 0,05 %·t (revisor, 22/11/2026), só quando há V_s', () => {
    const c = armaduraCisalhamento({Vd: 60, b: 14, d: 290, fvd: 0.12, fpk: 4.5, fgk: 25, elemento: 'parede', minimaObrigatoria: false});
    // V_a = 0,012·14·290 = 48,72 kN; V_s = 11,28 kN; A_sw/s = 11,28/(0,75·43,48·290) = 0,00119 < mín 0,0005·14 = 0,007
    expect(c.Va).toBeCloseTo(48.72, 9); expect(c.aswMin).toBeCloseTo(0.007, 12); expect(c.asw).toBeCloseTo(0.007, 12); expect(c.sMax).toBe(60);
    // 1Ø8 a cada 3 fiadas: 0,503/60 = 0,0084 ≥ 0,007 (com 0,07 % seria 1Ø10)
    expect(escolherArmaduraHorizontal({Vs: c.Vs, d: 290, aswMin: c.aswMin}, c.sMax, 20)!.txt).toBe('1Ø8 em canaleta a cada 3 fiadas (s = 60 cm)');
    expect(armaduraCisalhamento({Vd: 40, b: 14, d: 290, fvd: 0.12, fpk: 4.5, fgk: 25, elemento: 'parede', minimaObrigatoria: false}).asw).toBe(0);
  });
  it('V_s acima do limite reprova', () => {
    const c = armaduraCisalhamento({Vd: 80, b: 14, d: 63, fvd: 0.199, fpk: 8, fgk: 25, elemento: 'viga', minimaObrigatoria: true});
    expect(c.ok).toBe(false); expect(c.why).toMatch(/0,4·b·d·√f_pk/);
  });
  it('parede: armadura horizontal em canaleta a cada n fiadas com s ≤ 60 cm', () => {
    // A_sw/s = 0,0098 cm²/cm (0,07 %·14): 1Ø8 a cada 2 fiadas (s = 40, 0,0126); 1Ø10 a cada 3 fiadas daria 0,0131, mas
    // a escolha é pelo maior espaçamento: 3 fiadas (60 cm) com Ø10 (0,785/60 = 0,0131 ≥ 0,0098)
    expect(escolherArmaduraHorizontal({Vs: 0, d: 300, aswMin: 0.0098}, 60, 20)!.txt).toBe('1Ø10 em canaleta a cada 3 fiadas (s = 60 cm)');
    expect(escolherArmaduraHorizontal({Vs: 0, d: 300, aswMin: 0.0098}, 30, 20)!.txt).toBe('1Ø8 em canaleta a cada 1 fiada (s = 20 cm)');
    expect(escolherArmaduraHorizontal({Vs: 0, d: 300, aswMin: 0.1}, 60, 20)).toBeNull();
  });
});

describe('fiadas da canaleta armada ao cisalhamento', () => {
  it('a cada 3 fiadas abaixo do respaldo de uma parede de 14 fiadas: 3, 6, 9, 12', () => {
    expect(fiadasCisalhamento(14, 3, true)).toEqual([3, 6, 9, 12]);
    expect(fiadasCisalhamento(12, 3, true)).toEqual([3, 6, 9]);
    expect(fiadasCisalhamento(12, 3, false)).toEqual([3, 6, 9, 12]);
  });
  it('fiada já com canaleta corrida no trecho não falta', () => {
    const bandas = [{k: 2, a: -14, b: 400}, {k: 5, a: 100, b: 200}];
    expect(fiadasSemCanaleta([3, 6, 9], bandas, 0, 300)).toEqual([6, 9]);
  });
});
