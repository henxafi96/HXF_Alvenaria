import {describe, expect, it} from 'vitest';
import * as N from '../src/motor/index';
import {ambienteEm, novaParede, pavimentoVazio, novaLaje} from '../src';

/**
 * Laje em L lançada em partes (dono, 12/11/2026: "a laje em L não teria bordo livre, ela teria apenas um vão menor
 * numa região do que em outra"). Planta: 600 × 450 sem o canto 400–600 × 250–450, laje maciça de 10 cm a 280.
 * Partes: L001 400 × 450 e L002 200 × 250, ligação em x = 400 de y 0 a 250 (sem apoio).
 *  · L001, borda direita: 200 cm de parede (y 250–450, 44 %) + 250 cm de ligação com L002 (56 %) → contínua (E);
 *  · L002, borda esquerda: toda na ligação → contínua (E);
 *  · antes: borda livre → L001 armada só em y (4,5 m) e flecha 57 mm > ℓ/250 = 16 mm.
 */
const montar = (tipo = 'macica', dir = 'bi') => {
  const f: any = pavimentoVazio('F1', 'T');
  const p = (a: [number, number], b: [number, number]) => f.walls.push(novaParede(f, {x: a[0], y: a[1]}, {x: b[0], y: b[1]}, 'estrutural', 'w' + f.walls.length)!);
  p([0, 0], [600, 0]); p([600, 0], [600, 250]); p([400, 250], [600, 250]); p([400, 250], [400, 450]); p([0, 450], [400, 450]); p([0, 0], [0, 450]);
  const a: any = ambienteEm(f, {x: 100, y: 100}), C = N.defaultConfig('29') as any;
  a.partes.forEach((r: any, i: number) => f.slabs.push({...novaLaje(f, {x: r.x1, y: r.y1}, {x: r.x2, y: r.y2}, C, 's' + i), tipo, dir, ...(tipo === 'tre1' ? {esp: 12} : {})}));
  const S: any = N.migrate({config: {family: '29'}, floors: [f]});
  const RES: any = {F1: N.paginate(N.floorView(S, S.floors[0]))};
  const K: any = N.concAll(S, RES, N.calcStructure(S, RES));
  return (n: string) => K.slabs.find((s: any) => s.p.name === n);
};

describe('laje em L: ligação contínua entre as partes', () => {
  it('maciça: as duas partes armadas em cruz, ligação contínua, flecha atende', () => {
    const laje = montar();
    const a = laje('L001'), b = laje('L002');
    expect(a.p.edges.R).toMatchObject({t: 'E', junta: true});
    expect(b.p.edges.L).toMatchObject({t: 'E', junta: true});
    expect([a.dir, b.dir]).toEqual(['bi', 'bi']);
    expect(a.edgesTxt).toBe('esq A · dir E · inf A · sup A');
    expect(a.flecha.ainf).toBeLessThanOrEqual(a.flecha.lim);
    expect([a.ok, b.ok]).toEqual([true, true]);
  });
  it('treliçada com nervuras atravessando a ligação: pendência pedindo dividir no sentido das nervuras', () => {
    const a = montar('tre1', 'x')('L001');
    expect(a.ok).toBe(false);
    expect(a.checks.find((c: any) => c.k === 'ligação')).toBeTruthy();
  });
  it('treliçada com nervuras paralelas à ligação (dir y): sem a pendência da ligação', () => {
    const a = montar('tre1', 'y')('L001');
    expect(a.checks.find((c: any) => c.k === 'ligação')).toBeUndefined();
  });
});
