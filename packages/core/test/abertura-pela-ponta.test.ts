import {describe, expect, it} from 'vitest';
import {aberturaPelaPonta, medidasPadrao, novaParede, pavimentoVazio} from '../src';
import {defaultConfig} from '../src/motor';

/**
 * Abertura lançada pela ponta (pedido do dono de 12/11/2026): clique numa ponta, clique no sentido;
 * medidas escolhidas antes. Conta à mão, família 29 (M = 15, junta 1, t = 14), parede de 600 cm:
 *  · porta padrão 6·15 + 1 = 91 × 220 (topo 220 = 11 fiadas de 20);
 *  · ponta em 100, para a direita: 100 − 7 = 93 → malha 90 → início 90 + 7 = 97, fim 188;
 *  · ponta em 200, para a esquerda: 200 − 91 − 7 = 102 → malha 105 → início 112, fim 203;
 *  · ponta em 590 para a direita: o vão não sai da parede → início = 600 − 91 − 7 = 502.
 */
const C = defaultConfig('29') as any;
const f = pavimentoVazio('F1', 'Térreo');
const w = novaParede(f, {x: 0, y: 0}, {x: 600, y: 0}, 'estrutural', 'p')!;

describe('abertura lançada pela ponta', () => {
  it('padrões de cada tipo', () => {
    expect(medidasPadrao(C, 'porta')).toEqual({w: 91, h: 220, sill: 0});
    expect(medidasPadrao(C, 'janela')).toEqual({w: 121, h: 120, sill: 100});
  });
  it('ponta e sentido na malha de juntas', () => {
    expect(aberturaPelaPonta(C, w, 'porta', 100, 1, {}, 'a')).toMatchObject({pos: 97, w: 91, h: 220, sill: 0, wallId: 'p', type: 'porta'});
    expect(aberturaPelaPonta(C, w, 'porta', 200, -1, {}, 'a')).toMatchObject({pos: 112, w: 91});
    expect(aberturaPelaPonta(C, w, 'porta', 590, 1, {}, 'a').pos).toBe(502);
    expect(aberturaPelaPonta(C, w, 'porta', 3, -1, {}, 'a').pos).toBe(7);
  });
  it('medidas escolhidas antes: largura, altura e peitoril; peitoril sem altura mantém o topo padrão', () => {
    expect(aberturaPelaPonta(C, w, 'janela', 100, 1, {w: 151, h: 100, sill: 120}, 'a')).toMatchObject({w: 151, h: 100, sill: 120});
    expect(aberturaPelaPonta(C, w, 'janela', 100, 1, {sill: 60}, 'a')).toMatchObject({w: 121, sill: 60, h: 160}); // topo 220
    expect(aberturaPelaPonta(C, w, 'porta', 100, 1, {w: 81, sill: 50}, 'a')).toMatchObject({w: 81, sill: 0, h: 220}); // porta sem peitoril
  });
});

describe('abertura pela ponta com a malha desligada (dono, 29/11/2026)', () => {
  it('a ponta fica onde foi clicada: 107,3 para a direita → início 107,3; 200 para a esquerda → 200 − 91 = 109', () => {
    expect(aberturaPelaPonta(C, w, 'porta', 107.3, 1, {}, 'a', false).pos).toBe(107.3);
    expect(aberturaPelaPonta(C, w, 'porta', 200, -1, {}, 'a', false).pos).toBe(109);
  });
  it('com a malha ligada, a mesma ponta vai para a junta: 107,3 − 7 = 100,3 → 105 → 112', () => {
    expect(aberturaPelaPonta(C, w, 'porta', 107.3, 1, {}, 'a').pos).toBe(112);
  });
  it('sem malha o vão continua dentro da parede (590 para a direita → 502; 3 para a esquerda → 7)', () => {
    expect(aberturaPelaPonta(C, w, 'porta', 590, 1, {}, 'a', false).pos).toBe(502);
    expect(aberturaPelaPonta(C, w, 'porta', 3, -1, {}, 'a', false).pos).toBe(7);
  });
});
