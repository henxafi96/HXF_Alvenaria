// Valores de referência (conta à mão) para a paginação (motor/paginacao.ts).
import {describe, expect, it} from 'vitest';
import {defaultConfig, moduleOf, cellsOf, holeCenters, fill, stairInfo, parseFiadas, onLine, slabContact, migrate, floorView, paginate} from '../src/motor/paginacao';

const C39 = defaultConfig('39'), B39 = C39.blocks.filter(b => b.active);

describe('motor/paginacao: geometria e módulo', () => {
  it('módulo = menor bloco (sem compensadores) + junta', () => {
    expect(moduleOf(defaultConfig('29'))).toBe(15); expect(moduleOf(C39)).toBe(20); expect(moduleOf(defaultConfig('e125'))).toBe(12.5);
  });
  it('furos por comprimento e centros', () => {
    expect([cellsOf(39), cellsOf(29), cellsOf(19), cellsOf(54)]).toEqual([2, 2, 1, 3]);
    expect(holeCenters(0, 39)).toEqual([9.75, 29.25]);
  });
  it('posição sobre a linha e contato com laje', () => {
    const l = {o: 'H' as const, x1: 0, y1: 0, x2: 500, y2: 0};
    expect(onLine(l, 120, 0)).toBe(120); expect(onLine(l, 120, 1)).toBeNull();
    expect(slabContact(l, {x1: 100, y1: 0, x2: 300, y2: 400})).toEqual([100, 300]);
  });
  it('escada: 280 cm de altura com espelho alvo 17,5 → 16 degraus', () => {
    const si = stairInfo({x1: 0, y1: 0, x2: 100, y2: 448, dir: '+y', base: 0, top: 280}, {espelho: 17.5});
    expect(si.n).toBe(16); expect(si.espelho).toBe(17.5); expect(si.piso).toBe(28); expect(si.topEdge).toEqual([0, 448, 100, 448]);
  });
  it('lista de fiadas digitada', () => { expect(parseFiadas('5, 2 e 9; 2')).toEqual([2, 5, 9]); expect(parseFiadas('')).toEqual([]); });
});

describe('motor/paginacao: escolha de blocos (fill)', () => {
  it('79 cm = 39 + 1 + 39 → dois inteiros', () => {
    expect(fill(79, B39, 1, []).map(p => p.name)).toEqual(['14×39', '14×39']);
  });
  it('59 cm = 39 + 1 + 19 → inteiro e meio', () => {
    expect(fill(59, B39, 1, []).map(p => p.L).sort()).toEqual([19, 39]);
  });
  it('junta a prumo evitada: com junta da fiada de baixo em 39,5 a solução muda', () => {
    const livre = fill(79, B39, 1, []), comVizinha = fill(79, B39, 1, [39.5]);
    expect(livre.map(p => p.L)).toEqual([39, 39]);
    expect(comVizinha.some(p => Math.abs(p.x1 + 0.5 - 39.5) < 0.01)).toBe(false);
  });
  it('trecho que não modula recebe graute nas pontas (4 cm sem pastilha)', () => {
    const r = fill(43, B39.filter(b => b.kind !== 'compensador'), 1, []);
    expect(r.some(p => p.kind === 'comp')).toBe(true); expect(r.reduce((a, p) => a + p.L, 0) + (r.length - 1)).toBeCloseTo(43, 9);
  });
});

describe('motor/paginacao: sala retangular família 39', () => {
  // 4 paredes com eixos 605 × 405: faces externas 619 × 419 cm = 31 e 21 módulos de 20 cm menos a junta; laje a 280 cm
  const S = migrate({config: {family: '39'}, floors: [{id: 'F', name: 'T', repeat: 1,
    walls: [{id: 'a', name: 'P1', x1: 0, y1: 0, x2: 605, y2: 0}, {id: 'b', name: 'P2', x1: 605, y1: 0, x2: 605, y2: 405}, {id: 'c', name: 'P3', x1: 0, y1: 405, x2: 605, y2: 405}, {id: 'd', name: 'P4', x1: 0, y1: 0, x2: 0, y2: 405}],
    openings: [], slabs: [{id: 's', name: 'L1', x1: 0, y1: 0, x2: 605, y2: 405, esp: 10, level: 280}], beams: [], stairs: [], grout: [], pillars: [], niveis: []}]});
  const R = paginate(floorView(S, S.floors[0]));
  it('14 fiadas de 20 cm até o respaldo a 280 cm, sem ajuste', () => {
    expect(R.maxC).toBe(14); expect(R.lines.every(l => l.nC === 14 && l.ajuste === 0)).toBe(true);
  });
  it('sem juntas a prumo e sem preenchimento com graute', () => {
    expect(R.lines.reduce((a, l) => a + l.prumo.length, 0)).toBe(0);
    expect(R.lines.some(l => l.courses.some(c => c.pieces.some(p => p.grf)))).toBe(false);
  });
  it('última fiada em canaleta (respaldo) e graute automático nos 4 cantos', () => {
    expect(R.lines.every(l => l.courses[13]!.pieces.every(p => p.can))).toBe(true);
    expect(R.lines.flatMap(l => l.pts).filter(p => !p.dup).length).toBe(4);
  });
});
