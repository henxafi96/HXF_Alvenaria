/**
 * Item 13 do plano Bastos: pórtico plano com diafragma rígido (Bastos 12.4.2). Valores de referência: fórmulas
 * clássicas de deslocamento de barras (Timoshenko) e pórticos simples.
 */
import {describe, expect, it} from 'vitest';
import {resolverPorticos, resolverPorticosTorcao, type PlanoPortico} from '../src';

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

describe('diafragma com rotação (contraventamento assimétrico, Bastos 12.5)', () => {
  // quatro paredes iguais em balanço (k = 3EI/L³), duas em x nas posições y = ±2 e duas em y em x = ±2; F = 12 em x
  // com excentricidade e = 0,5 para +y: translação F/2k, rotação θ = −F·e/(Σk·d²) = −F·e/(4k·4)
  const cant = (): PlanoPortico => ({nos: [{x: 0, z: 0, fixo: true}, {x: 0, z: 3, nivel: 0}], barras: [{i: 0, j: 1, E, G, A: 1, I: 1, As: 1e9}]});
  const planos = [{pl: cant(), dir: 'x' as const, pos: 2}, {pl: cant(), dir: 'x' as const, pos: -2}, {pl: cant(), dir: 'y' as const, pos: 2}, {pl: cant(), dir: 'y' as const, pos: -2}];
  it('cortantes: x em +y: F/2 + F·e/(4a) = 6,75; x em −y: 5,25; paredes em y: ±F·e/(4a) = ±0,75', () => {
    const r = resolverPorticosTorcao(planos, [{x: 0, y: 0}], [{dir: 'x', F: [12], ecc: [0.5]}]);
    const V = r.planos[0]!.map(p => Math.abs(p.esforcos[0]!.V));
    expect(V[0]).toBeCloseTo(6.75, 6); expect(V[1]).toBeCloseTo(5.25, 6); expect(V[2]).toBeCloseTo(0.75, 6); expect(V[3]).toBeCloseTo(0.75, 6);
    const k = 3 * E / 27; expect(r.U[0]![0]![0]).toBeCloseTo(12 / (2 * k), 9); expect(r.U[0]![0]![2]).toBeCloseTo(-12 * 0.5 / (4 * k * 4), 9);
  });
  it('sem excentricidade e simétrico: sem rotação, igual ao resolvedor de uma direção', () => {
    const r = resolverPorticosTorcao(planos, [{x: 0, y: 0}], [{dir: 'y', F: [10], ecc: [0]}]);
    expect(Math.abs(r.U[0]![0]![2])).toBeLessThan(1e-12);
    expect(Math.abs(r.planos[0]![2]!.esforcos[0]!.V)).toBeCloseTo(5, 9); expect(Math.abs(r.planos[0]![0]!.esforcos[0]!.V)).toBeCloseTo(0, 9);
  });
  it('assimetria de rigidez: parede em x mais rígida em +y puxa o centro de rigidez e gira mesmo sem excentricidade', () => {
    const rig = (I: number): PlanoPortico => ({nos: [{x: 0, z: 0, fixo: true}, {x: 0, z: 3, nivel: 0}], barras: [{i: 0, j: 1, E, G, A: 1, I, As: 1e9}]});
    const ps = [{pl: rig(3), dir: 'x' as const, pos: 2}, {pl: rig(1), dir: 'x' as const, pos: -2}, {pl: rig(1), dir: 'y' as const, pos: 2}, {pl: rig(1), dir: 'y' as const, pos: -2}];
    const r = resolverPorticosTorcao(ps, [{x: 0, y: 0}], [{dir: 'x', F: [12], ecc: [0]}]);
    // centro de rigidez em y = (3·2 − 1·2)/4 = 1: excentricidade de −1 em relação à força; soma das cortantes em x = 12
    expect(Math.abs(r.U[0]![0]![2])).toBeGreaterThan(1e-9);
    expect(Math.abs(r.planos[0]![0]!.esforcos[0]!.V + r.planos[0]![1]!.esforcos[0]!.V)).toBeCloseTo(12, 6);
  });
});
