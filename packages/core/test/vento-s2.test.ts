/**
 * Fator S2 da NBR 6123:2023 (5.3.3, Tabelas 1 a 3): patamar abaixo de 5 m e categoria V constante até 10 m.
 */
import {describe, expect, it} from 'vitest';
import {pressaoDinamica} from '../src/motor/alvenaria';

describe('S2 da NBR 6123:2023 (Tabela 3 e 5.3.3)', () => {
  // categoria IV, classe A: b_m = 0,86, F_r = 1,00, p = 0,12; Tabela 3: z < 5 m → 0,79; 10 m → 0,86
  const S2 = (q: number, V0: number) => Math.sqrt(q * 1000 / 0.613) / V0;
  it('abaixo de 5 m vale o S2 de 5 m; acima, a fórmula', () => {
    const q = pressaoDinamica({cat: 'IV', classe: 'A', V0: 40, S1: 1, S3: 1});
    expect(S2(q(2.9), 40)).toBeCloseTo(0.86 * Math.pow(0.5, 0.12), 9);   // 0,790 (Tabela 3: 0,79)
    expect(S2(q(2.9), 40)).toBeCloseTo(0.79, 2);
    expect(S2(q(10), 40)).toBeCloseTo(0.86, 9);
    // categoria V: constante até 10 m (Tabela 3: 0,74 em < 5 e em 10 m, classe A)
    const qV = pressaoDinamica({cat: 'V', classe: 'A', V0: 40, S1: 1, S3: 1});
    expect(S2(qV(3), 40)).toBeCloseTo(0.74, 9); expect(S2(qV(8), 40)).toBeCloseTo(0.74, 9);
    // 0.11.0: pela fórmula até 1 m
    const q0 = pressaoDinamica({cat: 'IV', classe: 'A', V0: 40, S1: 1, S3: 1, s2Nbr2023: false});
    expect(S2(q0(2.9), 40)).toBeCloseTo(0.86 * Math.pow(0.29, 0.12), 9);
  });
});
