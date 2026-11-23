/**
 * Regras de amarração do revisor (23/11/2026, config.amarracaoT):
 * - nos encontros a peça de encontro é obrigatória: T (14×44, 14×54, 19×59) centrada no nó em que a parede passa;
 *   L (14×34) no canto;
 * - ordem para fechar o trecho: meio bloco, compensador, ajuste da junta vertical (0,8 a 1,2 cm), peça de encontro fora
 *   da função (a partir das pontas do trecho), ajuste da junta + peça de encontro, graute puro e, por último, junta a prumo;
 * - o ajuste (meio bloco, compensador) vai para o meio de cada lado do T, não para junto dele.
 */
import {describe, expect, it} from 'vitest';
import {readFileSync} from 'node:fs';
import {defaultConfig, fill, floorView, migrate, paginate} from '../src/motor';

const casa = () => { const S = migrate(JSON.parse(readFileSync(new URL('../../../prototipo/test/fixtures/casa-29.json', import.meta.url), 'utf8'))); return paginate(floorView(S, S.floors[0])); };
const sobrado = () => { const S = migrate(JSON.parse(readFileSync(new URL('../../../prototipo/test/fixtures/sobrado-blc39.json', import.meta.url), 'utf8'))); return paginate(floorView(S, S.floors[0])); };

describe('peça de T no encontro', () => {
  it('fill: trecho de 614 cm com T em 302 (família 39) → 14×54 centrado no nó, de 275 a 329', () => {
    const bl = defaultConfig('blc39').blocks;
    const sol = fill(614, bl, 1, [], [], ['canto', 'canto'], {nodes: [302], nodesT: [302], t: 14, amarracaoT: true});
    expect(sol.find(p => p.uso === 'T')).toMatchObject({x0: 275, x1: 329, L: 54});
    // sem a regra (0.11.0), a peça de T pode ficar fora do nó
    const leg = fill(614, bl, 1, [], [], ['canto', 'canto'], {nodes: [302], t: 14});
    expect(leg.reduce((a, p) => a + p.L, 0) + leg.length - 1).toBe(614);
  });
  it('fill: com a paridade pedindo peça de encontro fora da função, o trecho fecha ajustando a junta vertical (0,8 a 1,2 cm)', () => {
    // trecho de 609 cm entre cantos, T em 302: depois do 14×54 sobram 245 cm até a peça de canto; com junta de 1 cm,
    // 245 = 40a + 20b + 10c só fecha com número ímpar de peças de 35/55 (nível 2 da ordem do revisor). Ajustando a
    // junta (nível 1) fecha só com 14×39, 14×19 e compensadores, e o 14×54 continua centrado no nó (275 a 329)
    const bl = defaultConfig('blc39').blocks;
    const sol = fill(609, bl, 1, [], [], ['canto', 'canto'], {nodes: [302], nodesT: [302], t: 14, amarracaoT: true});
    expect(sol.filter(p => p.uso === 'L').map(p => [p.x0, p.x1])).toEqual([[0, 34], [575, 609]]);
    expect(sol.find(p => p.uso === 'T')).toMatchObject({x0: 275, x1: 329});
    expect(sol.some(p => p.kind === 'comp')).toBe(false);
    const juntas = sol.slice(1).map((p, i) => p.x0 - sol[i]!.x1);
    expect(juntas.some(g => Math.abs(g - 1) > 1e-6)).toBe(true);
    for (const g of juntas) { expect(g).toBeGreaterThanOrEqual(0.8 - 1e-9); expect(g).toBeLessThanOrEqual(1.2 + 1e-9); }
    expect(sol[sol.length - 1]!.x1).toBe(609);
  });
  it('fill: sem a regra do revisor, a junta fica a nominal (1 cm) em todo o trecho', () => {
    const bl = defaultConfig('blc39').blocks;
    const sol = fill(609, bl, 1, [], [], ['canto', 'canto'], {nodes: [302], t: 14});
    for (let i = 1; i < sol.length; i++) expect(sol[i]!.x0 - sol[i - 1]!.x1).toBeCloseTo(1, 9);
  });
  it('fill: graute puro antes da junta a prumo (último nível da ordem do revisor)', () => {
    // só 14×39, trecho de 79 cm entre vãos, junta da fiada vizinha em 39,5: 39 + 39 cai a prumo (mesmo com a junta
    // ajustada a junta fica entre 39,4 e 39,6); com a regra entra graute nas pontas, sem a regra (0.11.0) fica o prumo
    const bl = defaultConfig('blc39').blocks.filter(b => b.name === '14×39');
    const com = fill(79, bl, 1, [[39.5, 1]], [], ['ab', 'ab'], {t: 14, amarracaoT: true});
    expect(com.some(p => p.kind === 'comp')).toBe(true);
    expect(com.slice(1).some((p, i) => Math.abs((p.x0 + com[i]!.x1) / 2 - 39.5) < 2)).toBe(false);
    const sem = fill(79, bl, 1, [[39.5, 1]], [], ['ab', 'ab'], {t: 14});
    expect(sem.map(p => p.L)).toEqual([39, 39]);
  });
  it('sobrado: na fiada em que a P1 passa, 14×54 centrado no T com a P5 (x = 295)', () => {
    const l = sobrado().lines.find(x => x.label === 'P1')!, f1 = l.courses[0]!.pieces;
    expect(f1.find(p => p.uso === 'T')).toMatchObject({x0: 268, x1: 322});
  });
  it('casa: 14×44 só nos T de paredes estruturais (fora do respaldo), nunca no nó da vedação P7', () => {
    const R = casa();
    for (const l of R.lines) for (const c of l.courses.slice(0, -1)) for (const p of c.pieces) if (p.uso === 'T') {
      const meio = (p.x0 + p.x1) / 2, no = l.nodes.find(n => Math.abs(n.d - meio) < 1);
      expect(no, `${l.label}: 14×44 em ${p.x0}-${p.x1} fora de um nó`).toBeTruthy();
      expect(no!.others.some(o => o.kind === l.kind)).toBe(true);
    }
  });
  it('casa: P1, fiada 1 (passa no T com a P5): meio blocos no meio de cada lado, não colados ao 14×44', () => {
    const ps = casa().lines.find(x => x.label === 'P1')!.courses[0]!.pieces, iT = ps.findIndex(p => p.uso === 'T');
    expect(ps[iT]).toMatchObject({x0: 278, x1: 322});
    expect(ps[iT - 1]!.kind).toBe('inteiro'); expect(ps[iT + 1]!.kind).toBe('inteiro');
    const meios = ps.map((p, i) => (p.kind === 'meio' ? i : -1)).filter(i => i >= 0);
    expect(meios.length).toBe(2);
    for (const i of meios) expect(Math.min(Math.abs(i - iT), i, ps.length - 1 - i)).toBeGreaterThanOrEqual(3);
  });
  it('sem junta a prumo nos exemplos', () => {
    for (const R of [casa(), sobrado()]) expect(R.lines.reduce((a, l) => a + l.prumo.filter(p => p.tipo !== 'semT').length, 0)).toBe(0);
  });
});
