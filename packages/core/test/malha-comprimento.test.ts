/* Encaixe com a malha desligada e comprimento digitado: valores de referência calculados à mão. */
import {describe, expect, it} from 'vitest';
import {encaixar, referenciasDeEncaixe, pontoPeloComprimento} from '../src';

const ref = referenciasDeEncaixe([{x1: 0, y1: 0, x2: 600, y2: 0}, {x1: 300, y1: 0, x2: 300, y2: 450}]);

describe('encaixar com a malha desligada (malha = 0)', () => {
  it('longe de tudo: o ponto fica onde está, a 0,1 cm (157,34; 233,96 → 157,3; 234)', () => {
    expect(encaixar({x: 157.34, y: 233.96}, ref, 2, 0)).toEqual({x: 157.3, y: 234, tipo: 'malha'});
  });
  it('as pontas e os alinhamentos continuam valendo', () => {
    expect(encaixar({x: 598, y: 3}, ref, 10, 0)).toEqual({x: 600, y: 0, tipo: 'ponta'});
    expect(encaixar({x: 297, y: 212.27}, ref, 10, 0)).toEqual({x: 300, y: 212.3, tipo: 'alinhamento'});
  });
  it('com a malha de 15, o mesmo ponto vai para (150, 240)', () => {
    expect(encaixar({x: 157.34, y: 233.96}, ref, 2, 15)).toEqual({x: 150, y: 240, tipo: 'malha'});
  });
});

describe('pontoPeloComprimento', () => {
  const a = {x: 100, y: 50};
  it('cursor mais para baixo que para o lado: vertical, para +y (100, 50) + 250 → (100, 300)', () => {
    expect(pontoPeloComprimento(a, {x: 90, y: 300}, 250)).toEqual({x: 100, y: 300});
  });
  it('cursor à esquerda: horizontal, para −x (100, 50) − 87,5 → (12,5; 50)', () => {
    expect(pontoPeloComprimento(a, {x: -200, y: 80}, 87.5)).toEqual({x: 12.5, y: 50});
  });
  it('cursor acima: para −y; cursor sobre o início: +x', () => {
    expect(pontoPeloComprimento(a, {x: 100, y: -10}, 40)).toEqual({x: 100, y: 10});
    expect(pontoPeloComprimento(a, a, 40)).toEqual({x: 140, y: 50});
  });
});
