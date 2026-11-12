import {describe, expect, it} from 'vitest';
import * as N from '../src/motor/index';

/**
 * Linha 19 pelo catálogo do QiBuilder, família 19×39×19 (decisão do dono de 12/11/2026). Contas à mão, módulo 20 e
 * junta 1 cm, parede de 19:
 *  · canto L: a parede que passa começa no próprio 19×39 (19 da outra parede + 1 + 19) → "contrafiamento L";
 *  · encontro em T: 19×59 centrado no nó (20 + 19 + 20);
 *  · retângulo de eixos 600 × 440: faces 619 = 39 + 1 + 14 × 40 + 19 → só 39, com 59 sobre o T; nenhum ajuste;
 *  · eixos 610 × 550: faces 629, sobra de 9 cm sobre o módulo → contrafiamento compensador 19×24 ou pastilha, sem graute;
 *  · respaldo a 292 com laje de 10: 14 fiadas (280) e sobra 12 = 11 + 1 → J 19/11 numa 15ª fiada nas bordas e fiada de
 *    compensação de altura 11 na parede interna; a 288: 8 = 7 + 1 → J 19/7;
 *  · J da borda pela laje: aba alta ≥ 19 + e − 1 → laje 8: 27/19; laje 10: 29/19; laje 12: 31/19.
 */
const w = (id: string, x1: number, y1: number, x2: number, y2: number) => ({id, name: id.toUpperCase(), x1, y1, x2, y2, kind: 'estrutural'});
const projeto = (A: number, B: number, level = 280, esp = 10, config: any = {family: 'blb19'}) => N.migrate({config, floors: [{id: 'F1', name: 'T', repeat: 1,
  walls: [w('p1', 0, 0, A, 0), w('p2', A, 0, A, B), w('p3', 0, B, A, B), w('p4', 0, 0, 0, B), w('p5', 300, 0, 300, B)],
  openings: [], slabs: [{id: 's1', name: 'L1', x1: 0, y1: 0, x2: A, y2: B, esp, level}], beams: [], stairs: [], grout: [], pillars: [], niveis: []}]});
const paginar = (...a: Parameters<typeof projeto>) => { const S: any = projeto(...a); return N.paginate(N.floorView(S, S.floors[0])) as any; };
const linha = (R: any, n: string) => R.lines.find((l: any) => l.label === n);
const JUNCAO = ['canto', 'enc', 'no'];
const prumos = (R: any) => R.lines.reduce((a: number, l: any) => a + l.prumo.filter((p: any) => p.tipo !== 'semT').length, 0);
const tiposJ = (l: any) => [...new Set(l.courses.flatMap((c: any) => c.pieces).filter((p: any) => p.jTipo).map((p: any) => p.jTipo))];

describe('linha 19 pelo catálogo do QiBuilder', () => {
  it('peças da família 19×39×19', () => {
    const c = N.defaultConfig('blb19');
    expect(c.blocks.map(b => [b.name, b.L, b.uso ?? null])).toEqual([['19×39', 39, null], ['19×19', 19, null], ['19×39 (contrafiamento L)', 39, 'L'], ['19×59 (contrafiamento T)', 59, 'T'],
      ['19×24 (contrafiamento compensador)', 24, null], ['19×9 (pastilha)', 9, null], ['19×6,5 (pastilha)', 6.5, null], ['19×4 (pastilha)', 4, null]]);
    expect(c.blocks.filter(b => b.can).map(b => b.L)).toEqual([39, 19, 39, 59]); // canaleta, meia canaleta e canaleta T
    expect(c.blocks.filter(b => b.j).map(b => b.L)).toEqual([39, 19]); // canaleta J e meia canaleta J
    expect(c.jotas!.map(b => b.nome)).toEqual(['27/19', '29/19', '31/19', '19/11', '19/9', '19/7']);
    expect([...new Set(c.alt9!.map(b => b.h))]).toEqual([11, 9, 7]);
  });
  it('planta no módulo (600 × 440): contrafiamento L nos cantos, 59 no T, só blocos inteiros no resto, sem prumo', () => {
    const R = paginar(600, 440);
    const f1 = linha(R, 'P1').courses[0].pieces;
    expect([f1[0].name, f1[f1.length - 1].name]).toEqual(['19×39 (contrafiamento L)', '19×39 (contrafiamento L)']);
    expect(f1.find((p: any) => p.uso === 'T')).toMatchObject({name: '19×59 (contrafiamento T)', x0: 270.5, x1: 329.5}); // nó em 300 ± 29,5
    expect(f1.map((p: any) => p.L).reduce((a: number, b: number) => a + b, 0) + f1.length - 1).toBe(619);
    for (const l of R.lines) for (const c of l.courses) for (const p of c.pieces) expect(p.grf, `${l.label} graute`).toBeFalsy();
    expect(prumos(R)).toBe(0);
  });
  it('fora do módulo (610 × 550): ajuste com 19×24 / pastilha, longe das quinas, sem graute nem prumo', () => {
    const R = paginar(610, 550);
    for (const l of R.lines) for (const c of l.courses) {
      for (const p of c.pieces) expect(p.grf, `${l.label} fiada ${c.k + 1}: graute`).toBeFalsy();
      if (c.k >= l.nC - 2) continue; // respaldo e a de baixo dele ficam fora da regra dos cantos
      for (const p of c.pieces) if (p.kind !== 'inteiro' && p.uso == null && p.kind !== 'meio') expect(JUNCAO.includes(p.endA) || JUNCAO.includes(p.endB), `${l.label} fiada ${c.k + 1}: ${p.name} na quina`).toBe(false);
    }
    const f1 = linha(R, 'P1').courses[0].pieces;
    expect(f1.map((p: any) => p.L).reduce((a: number, b: number) => a + b, 0) + f1.length - 1).toBe(629);
    expect(prumos(R)).toBe(0);
  });
  it('J da borda pela espessura da laje: 27/19, 29/19 e 31/19', () => {
    expect(tiposJ(linha(paginar(600, 440, 280, 8), 'P1'))).toEqual(['27/19']);
    expect(tiposJ(linha(paginar(600, 440, 280, 10), 'P1'))).toEqual(['29/19']);
    expect(tiposJ(linha(paginar(600, 440, 280, 12), 'P1'))).toEqual(['31/19']);
  });
  it('respaldo a 292: J 19/11 numa 15ª fiada na borda; interna com fiada de compensação de altura 11', () => {
    const R = paginar(600, 440, 292);
    expect([linha(R, 'P1').nC, linha(R, 'P1').jBaixo]).toEqual([15, '19/11']);
    expect(tiposJ(linha(R, 'P1'))).toEqual(['19/11']);
    expect([linha(R, 'P5').nC, linha(R, 'P5').ajuste, linha(R, 'P5').ajusteBlocos.name]).toEqual([14, 12, '19×39×11']);
    expect(R.warnings.some((x: any) => x.line === 'P5' && x.msg.includes('blocos de altura 11 (19×39×11 / 19×19×11)'))).toBe(true);
  });
  it('respaldo a 288: J 19/7', () => {
    const R = paginar(600, 440, 288);
    expect([linha(R, 'P1').nC, tiposJ(linha(R, 'P1'))]).toEqual([15, ['19/7']]);
  });
  it('arquivo gravado com a linha 19 antiga (só 19×39 e 19×19, sem J) ganha as peças novas ao abrir', () => {
    const S: any = projeto(600, 440, 280, 10, {family: 'blb19', jotas: null, alt9: null, lines: {}, blocks: [{name: '19×39', L: 39, kind: 'inteiro', can: true, active: true}, {name: '19×19', L: 19, kind: 'meio', can: true, active: true}]});
    expect(S.config.blocks.map((b: any) => b.name).sort()).toEqual(N.defaultConfig('blb19').blocks.map(b => b.name).sort());
    expect(S.config.blocks.filter((b: any) => b.j).length).toBe(2);
    expect(S.config.jotas.length).toBe(6);
    expect(S.config.alt9.length).toBe(6);
  });
});
