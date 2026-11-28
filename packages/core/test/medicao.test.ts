/* Medição na planta: valores de referência calculados à mão (família 29: t = 14 cm). */
import {describe, expect, it} from 'vitest';
import {medir, larguraMedida, pontosDeMedida, encaixarMedida, pavimentoVazio, novaParede, novaLaje, type PavimentoL} from '../src';
import {defaultConfig} from '../src/motor';

const C = defaultConfig('29');

describe('medir', () => {
  it('triângulo 3-4-5: (0, 0) a (300, 400) → 500 cm, Δx 300, Δy 400', () => {
    expect(medir({x: 0, y: 0}, {x: 300, y: 400})).toEqual({d: 500, dx: 300, dy: 400});
  });
  it('ordem dos pontos não importa; componentes em valor absoluto', () => {
    expect(medir({x: 300, y: 400}, {x: 0, y: 0})).toEqual({d: 500, dx: 300, dy: 400});
  });
  it('arredonda a 0,1 cm: √(100² + 100²) = 141,42 → 141,4; ruído do DXF 79,99999 → 80', () => {
    expect(medir({x: 0, y: 0}, {x: 100, y: 100}).d).toBe(141.4);
    expect(medir({x: 10.00001, y: 5}, {x: 89.99999, y: 5})).toEqual({d: 80, dx: 80, dy: 0});
  });
});

describe('larguraMedida', () => {
  it('cantos em faces opostas da parede: (0, 0) a (80, 15) → 80 (a espessura não entra)', () => {
    expect(larguraMedida({x: 0, y: 0}, {x: 80, y: 15})).toBe(80);
  });
  it('vão vertical: (50, 120) a (64, 210) → 90', () => {
    expect(larguraMedida({x: 50, y: 120}, {x: 64, y: 210})).toBe(90);
  });
});

describe('pontos de encaixe da medição', () => {
  const f: PavimentoL = pavimentoVazio('F1', 'Térreo');
  f.walls.push(novaParede(f, {x: 0, y: 0}, {x: 600, y: 0}, 'estrutural', 'w1')!);
  f.walls.push(novaParede(f, {x: 0, y: 0}, {x: 0, y: 450}, 'estrutural', 'w2')!);
  f.openings.push({id: 'o1', wallId: 'w1', type: 'porta', pos: 100, w: 80, sill: 0, h: 210} as PavimentoL['openings'][number]);
  f.slabs.push(novaLaje(f, {x: 0, y: 0}, {x: 600, y: 450}, C, 'l1')!);
  f.pillars.push({id: 'p1', name: 'P1', x: 600, y: 450, bx: 20, by: 30, mat: 'concreto', base: 0, top: null});
  const P = pontosDeMedida(f, C);
  const tem = (x: number, y: number) => P.some(p => p.x === x && p.y === y);
  it('pontas do eixo e cantos das faces (t = 14 → ±7)', () => {
    expect(tem(600, 0)).toBe(true); expect(tem(0, -7)).toBe(true); expect(tem(600, 7)).toBe(true);
    expect(tem(-7, 450)).toBe(true); expect(tem(7, 0)).toBe(true);
  });
  it('ombreiras da porta (pos 100, largura 80) nas duas faces: x = 100 e 180, y = ±7', () => {
    for (const x of [100, 180]) for (const y of [-7, 7]) expect(tem(x, y)).toBe(true);
  });
  it('cantos da laje e do pilar 20 × 30 centrado em (600, 450)', () => {
    expect(tem(600, 450)).toBe(true); expect(tem(590, 435)).toBe(true); expect(tem(610, 465)).toBe(true);
  });
  it('prende no ponto a até a tolerância; longe de todos, fica onde foi clicado (sem malha)', () => {
    expect(encaixarMedida({x: 103, y: -5}, P, 5)).toEqual({x: 100, y: -7, preso: true});
    expect(encaixarMedida({x: 333.3, y: 222.2}, P, 5)).toEqual({x: 333.3, y: 222.2, preso: false});
  });
});
