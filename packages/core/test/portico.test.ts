/**
 * Item 13 do plano Bastos: pórtico plano com diafragma rígido (Bastos 12.4.2). Valores de referência: fórmulas
 * clássicas de deslocamento de barras (Timoshenko) e pórticos simples.
 */
import {describe, expect, it} from 'vitest';
import {resolverPorticos, type PlanoPortico} from '../src';

const E = 1000, G = 400;
const pilar = (I: number, A = 1, As = A / 1.2) => ({E, G, A, I, As});

describe('resolvedor de pórtico plano', () => {
  it('pilar em balanço: δ = F·L³/(3EI) + F·L/(G·As) = 1,08 + 0,09 = 1,17; M na base = F·L = 30', () => {
    const pl: PlanoPortico = {nos: [{x: 0, z: 0, fixo: true}, {x: 0, z: 3, nivel: 0}], barras: [{i: 0, j: 1, ...pilar(1 / 12)}]};
    const r = resolverPorticos([pl], [10]);
    expect(r.desloc[0]).toBeCloseTo(10 * 27 / (3 * E / 12) + 10 * 3 / (G / 1.2), 9);
    const e = r.esforcos[0]![0]!; expect(Math.abs(e.M1)).toBeCloseTo(30, 9); expect(Math.abs(e.M2)).toBeCloseTo(0, 9); expect(Math.abs(e.V)).toBeCloseTo(10, 9);
  });
  it('dois planos ligados pelo diafragma: rateio pela rigidez (sem deformação por cisalhamento, I na razão 2:1)', () => {
    const p = (I: number): PlanoPortico => ({nos: [{x: 0, z: 0, fixo: true}, {x: 0, z: 3, nivel: 0}], barras: [{i: 0, j: 1, ...pilar(I, 1, 1e9)}]});
    const r = resolverPorticos([p(2), p(1)], [30]);
    expect(Math.abs(r.esforcos[0]![0]!.V)).toBeCloseTo(20, 6); expect(Math.abs(r.esforcos[1]![0]!.V)).toBeCloseTo(10, 6);
  });
  it('pórtico com viga rígida: pilares biengastados, k = 2·12EI/h³', () => {
    const viga = {E, G, A: 1e6, I: 1e6, As: 1e6};
    const pl: PlanoPortico = {nos: [{x: 0, z: 0, fixo: true}, {x: 4, z: 0, fixo: true}, {x: 0, z: 3, nivel: 0}, {x: 4, z: 3, nivel: 0}],
      barras: [{i: 0, j: 2, ...pilar(1, 1e6, 1e9)}, {i: 1, j: 3, ...pilar(1, 1e6, 1e9)}, {i: 2, j: 3, ...viga}]};
    const r = resolverPorticos([pl], [10]);
    expect(r.desloc[0]).toBeCloseTo(10 / (2 * 12 * E * 1 / 27), 6);
    // momento nas pontas do pilar biengastado: V·h/2 = 5·1,5 = 7,5
    expect(Math.abs(r.esforcos[0]![0]!.M1)).toBeCloseTo(7.5, 4); expect(Math.abs(r.esforcos[0]![0]!.M2)).toBeCloseTo(7.5, 4);
  });
  it('trecho rígido no topo do pilar (0,5): só 2,5 deformam, k = 2·12EI/2,5³', () => {
    const viga = {E, G, A: 1e6, I: 1e6, As: 1e6};
    const pl: PlanoPortico = {nos: [{x: 0, z: 0, fixo: true}, {x: 4, z: 0, fixo: true}, {x: 0, z: 3, nivel: 0}, {x: 4, z: 3, nivel: 0}],
      barras: [{i: 0, j: 2, ...pilar(1, 1e6, 1e9), b: 0.5}, {i: 1, j: 3, ...pilar(1, 1e6, 1e9), b: 0.5}, {i: 2, j: 3, ...viga}]};
    expect(resolverPorticos([pl], [10]).desloc[0]).toBeCloseTo(10 / (2 * 12 * E / 2.5 ** 3), 6);
  });
  it('força normal nos pilares pelo efeito de pórtico (equilíbrio global: N·vão = momento de tombamento menos os dos pilares)', () => {
    const viga = {E, G, A: 1e6, I: 1e6, As: 1e6};
    const pl: PlanoPortico = {nos: [{x: 0, z: 0, fixo: true}, {x: 4, z: 0, fixo: true}, {x: 0, z: 3, nivel: 0}, {x: 4, z: 3, nivel: 0}],
      barras: [{i: 0, j: 2, ...pilar(1, 1e6, 1e9)}, {i: 1, j: 3, ...pilar(1, 1e6, 1e9)}, {i: 2, j: 3, ...viga}]};
    const e = resolverPorticos([pl], [10]).esforcos[0]!;
    // F·h = ΣM_base + N·4 → 30 = 7,5 + 7,5 + N·4 → N = 3,75, um tracionado e o outro comprimido
    expect(Math.abs(e[0]!.N)).toBeCloseTo(3.75, 5); expect(e[0]!.N).toBeCloseTo(-e[1]!.N, 9);
  });
});
