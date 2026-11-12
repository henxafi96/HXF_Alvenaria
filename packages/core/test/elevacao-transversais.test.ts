import {describe, expect, it} from 'vitest';
import * as N from '../src/motor/index';
import {blocosTransversais, desenhoElevacao} from '../src/exportacao/desenho';

/**
 * Blocos das paredes perpendiculares na elevação (pedido do dono de 12/11/2026, convenção do QiBuilder: bloco com X).
 * Referência por geometria: retângulo 600 × 450 com parede interna em x = 300, família 39, parede de 14. Em cada fiada
 * sem vão, as peças da P1 mais os blocos das outras paredes cobrem a face inteira (−7 a 607) com juntas de 1 cm.
 */
const w = (id: string, x1: number, y1: number, x2: number, y2: number) => ({id, name: id.toUpperCase(), x1, y1, x2, y2, kind: 'estrutural'});
const R: any = (() => {
  const S: any = N.migrate({config: {family: '39'}, floors: [{id: 'F1', name: 'T', repeat: 1,
    walls: [w('p1', 0, 0, 600, 0), w('p2', 600, 0, 600, 450), w('p3', 0, 450, 600, 450), w('p4', 0, 0, 0, 450), w('p5', 300, 0, 300, 450)],
    openings: [], slabs: [{id: 's1', name: 'L1', x1: 0, y1: 0, x2: 600, y2: 450, esp: 10, level: 280}], beams: [], stairs: [], grout: [], pillars: [], niveis: []}]});
  return N.paginate(N.floorView(S, S.floors[0]));
})();
const P1 = R.lines.find((l: any) => l.label === 'P1');

describe('blocos das paredes perpendiculares na elevação', () => {
  it('cantos e encontro em T: a fiada fecha de face a face com os blocos das outras paredes', () => {
    const bx = blocosTransversais(P1);
    expect(bx.length).toBeGreaterThan(0);
    for (const c of P1.courses) {
      const iv = [...c.pieces.map((p: any) => [p.x0, p.x1]), ...bx.filter(b => b.k === c.k).map(b => [b.u0, b.u1])].sort((a, b) => a[0] - b[0]);
      expect(iv[0][0], `fiada ${c.k + 1}`).toBeCloseTo(-7, 6);
      expect(iv[iv.length - 1][1], `fiada ${c.k + 1}`).toBeCloseTo(607, 6);
      for (let i = 1; i < iv.length; i++) expect(iv[i][0] - iv[i - 1][1], `fiada ${c.k + 1}, junta ${i}`).toBeCloseTo(1, 6);
    }
  });
  it('bloco do canto na espessura da outra parede (14 cm, centrado no eixo dela) e nome da parede', () => {
    const b = blocosTransversais(P1).find(x => x.u0 < 0)!;
    expect([b.u0, b.u1, b.parede]).toEqual([-7, 7, 'P4']);
    expect(blocosTransversais(P1).some(x => x.u0 === 293 && x.u1 === 307 && x.parede === 'P5')).toBe(true);
  });
  it('a elevação exportada desenha o retângulo e as duas diagonais de cada bloco', () => {
    const n = blocosTransversais(P1).length;
    const ref = desenhoElevacao(P1, R.ch, 19).prims.filter(p => p.c === 'referencia');
    expect(ref.filter(p => p.t === 'poli')).toHaveLength(n);
    expect(ref.filter(p => p.t === 'linha')).toHaveLength(2 * n);
  });
});
