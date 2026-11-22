import {describe, expect, it} from 'vitest';
import {ambienteEm, novaBarra, novaParede, novaViga, pavimentoVazio, excluirElemento, copiarPavimento} from '../src';
import {defaultConfig} from '../src/motor';

/**
 * Laje lançada com um clique dentro do ambiente (pedido do dono, 12/11/2026). Planta de referência (eixos, cm):
 *   retângulo 600 × 450, parede interna em x = 300 de 0 a 450 e parede de 300 a 600 em y = 250 (sala à esquerda,
 *   dois quartos à direita); vedação em x = 150 (não limita); uma varanda de 600 × 150 abaixo (y 450 a 600) aberta.
 */
const C = defaultConfig('29') as any;
const planta = () => {
  const f = pavimentoVazio('F1', 'Térreo');
  const p = (a: [number, number], b: [number, number], k: 'estrutural' | 'vedacao' = 'estrutural') => f.walls.push(novaParede(f, {x: a[0], y: a[1]}, {x: b[0], y: b[1]}, k, 'w' + f.walls.length)!);
  p([0, 0], [600, 0]); p([0, 0], [0, 450]); p([600, 0], [600, 450]); p([0, 450], [600, 450]); p([300, 0], [300, 450]); p([300, 250], [600, 250]);
  p([150, 0], [150, 450], 'vedacao');
  return f;
};

describe('laje por ambiente', () => {
  it('sala e quartos: o retângulo pelos eixos das paredes estruturais; a vedação não limita', () => {
    const f = planta();
    expect(ambienteEm(f, {x: 80, y: 200})).toEqual({ret: {x1: 0, y1: 0, x2: 300, y2: 450}});
    expect(ambienteEm(f, {x: 450, y: 100})).toEqual({ret: {x1: 300, y1: 0, x2: 600, y2: 250}});
    expect(ambienteEm(f, {x: 450, y: 400})).toEqual({ret: {x1: 300, y1: 250, x2: 600, y2: 450}});
  });
  it('fora das paredes: aberto; com barras fechando a varanda em balanço: retângulo', () => {
    const f = planta();
    expect(ambienteEm(f, {x: 300, y: 520})).toEqual({erro: 'aberto'});
    f.barras = [novaBarra(f, {x: 0, y: 600}, {x: 600, y: 600}, 'b1')!, novaBarra(f, {x: 0, y: 450}, {x: 0, y: 600}, 'b2')!, novaBarra(f, {x: 600, y: 450}, {x: 600, y: 600}, 'b3')!];
    expect(f.barras.map(b => b.name)).toEqual(['BR001', 'BR001', 'BR001']); // nome pelo que já está no pavimento (lista montada de uma vez)
    expect(ambienteEm(f, {x: 300, y: 520})).toEqual({ret: {x1: 0, y1: 450, x2: 600, y2: 600}});
  });
  it('ambiente em L não é retangular; uma barra divide em dois retângulos; viga também limita', () => {
    const f = pavimentoVazio('F1', 'T');
    const p = (a: [number, number], b: [number, number]) => f.walls.push(novaParede(f, {x: a[0], y: a[1]}, {x: b[0], y: b[1]}, 'estrutural', 'w' + f.walls.length)!);
    // L: 600 × 450 sem o canto (400–600, 250–450)
    p([0, 0], [600, 0]); p([600, 0], [600, 250]); p([400, 250], [600, 250]); p([400, 250], [400, 450]); p([0, 450], [400, 450]); p([0, 0], [0, 450]);
    // em L: faixas verticais (corte x = 400 de 250 cm) vencem as horizontais (corte y = 250 de 400 cm), mesmo nº de lajes
    expect(ambienteEm(f, {x: 100, y: 100})).toEqual({erro: 'nao-retangular', partes: [{x1: 0, x2: 400, y1: 0, y2: 450}, {x1: 400, x2: 600, y1: 0, y2: 250}]});
    f.barras = [novaBarra(f, {x: 400, y: 0}, {x: 400, y: 250}, 'b')!];
    expect(ambienteEm(f, {x: 100, y: 100})).toEqual({ret: {x1: 0, y1: 0, x2: 400, y2: 450}});
    expect(ambienteEm(f, {x: 500, y: 100})).toEqual({ret: {x1: 400, y1: 0, x2: 600, y2: 250}});
    f.barras = [];
    f.beams.push(novaViga(f, {x: 400, y: 0}, {x: 400, y: 250}, C, 'v')!);
    expect(ambienteEm(f, {x: 500, y: 100})).toEqual({ret: {x1: 400, y1: 0, x2: 600, y2: 250}});
  });
  it('barra só ortogonal; exclui e copia com o pavimento', () => {
    const f = planta();
    expect(novaBarra(f, {x: 0, y: 0}, {x: 10, y: 10}, 'b')).toBeNull();
    f.barras = [novaBarra(f, {x: 0, y: 600}, {x: 600, y: 600}, 'b')!];
    expect(copiarPavimento(f, 'Superior', () => 'n' + Math.random()).barras).toHaveLength(1);
    expect(excluirElemento(f, 'barra', 'b')).toBe(true);
    expect(f.barras).toEqual([]);
    expect(excluirElemento(pavimentoVazio('F2', 'X'), 'barra', 'b')).toBe(false); // pavimento sem barras
  });
  it('ambiente em T e em U: o menor número de retângulos', () => {
    const f = pavimentoVazio('F1', 'T');
    const p = (a: [number, number], b: [number, number]) => f.walls.push(novaParede(f, {x: a[0], y: a[1]}, {x: b[0], y: b[1]}, 'estrutural', 'w' + f.walls.length)!);
    // U aberto para cima: 0–600 × 0–400, sem o miolo 200–400 × 0–200
    p([0, 0], [200, 0]); p([200, 0], [200, 200]); p([200, 200], [400, 200]); p([400, 0], [400, 200]); p([400, 0], [600, 0]);
    p([600, 0], [600, 400]); p([0, 400], [600, 400]); p([0, 0], [0, 400]);
    const a: any = ambienteEm(f, {x: 100, y: 300});
    expect(a.erro).toBe('nao-retangular');
    expect(a.partes).toHaveLength(3);
    const area = a.partes.reduce((t: number, r: any) => t + (r.x2 - r.x1) * (r.y2 - r.y1), 0);
    expect(area).toBe(600 * 400 - 200 * 200);
  });
});
