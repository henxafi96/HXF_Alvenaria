import {describe, expect, it} from 'vitest';
import * as N from '../src/motor/index';

/**
 * Catálogo comercial genérico conferido com o segundo catálogo de mercado (decisão do dono de 12/11/2026): o 14×34
 * existe com altura cheia e a amarração da família 39 usa "nos cantos, blocos especiais 14×34 em todas as fiadas";
 * há também o compensador 14×5.
 */
const w = (id: string, x1: number, y1: number, x2: number, y2: number) => ({id, name: id.toUpperCase(), x1, y1, x2, y2, kind: 'estrutural'});
const retangulo = (config: any, A = 575, B = 375) => N.migrate({config, floors: [{id: 'F1', name: 'Térreo', repeat: 1,
  walls: [w('p1', 0, 0, A, 0), w('p2', A, 0, A, B), w('p3', 0, B, A, B), w('p4', 0, 0, 0, B)],
  openings: [], slabs: [{id: 's1', name: 'L1', x1: 0, y1: 0, x2: A, y2: B, esp: 10, level: 280}], beams: [], stairs: [], grout: [], pillars: [], niveis: []}]});

describe('catálogo comercial: 14×34 de altura cheia nos cantos da família 39', () => {
  it('retângulo modular (eixos 575 × 375 → faces 589 × 389 = 34 + 1 + 40n + 34): 14×34 nas duas pontas da parede que passa, alternando a cada fiada', () => {
    const S = retangulo({family: 'blc39'});
    const R: any = N.paginate(N.floorView(S, S.floors[0]));
    const fiada = (n: string, k: number) => R.lines.find((l: any) => l.label === n).courses[k].pieces.map((p: any) => p.L);
    // fiada 1: P1 e P3 passam (34 + 13 × 39 + 34 + 14 juntas = 589 = 575 + 14), P2 e P4 encostam (9 × 39 + 9 juntas = 360 = 375 − 14 − 1)
    expect(fiada('P1', 0)).toEqual([34, ...Array(13).fill(39), 34]);
    expect(fiada('P2', 0)).toEqual(Array(9).fill(39));
    // fiada 2: inverte
    expect(fiada('P1', 1)).toEqual(Array(14).fill(39));
    expect(fiada('P2', 1)).toEqual([34, ...Array(8).fill(39), 34]);
    // 4 cantos × 13 fiadas abaixo do respaldo = 52 blocos 14×34, nenhum 14×54 nem aviso de "só canaleta"
    const comuns = R.lines.flatMap((l: any) => l.courses.filter((c: any) => c.k < 13).flatMap((c: any) => c.pieces.filter((p: any) => !p.can && !p.lb)));
    expect(comuns.filter((p: any) => p.name === '14×34')).toHaveLength(52);
    expect(comuns.filter((p: any) => p.name === '14×54')).toHaveLength(0);
    expect(R.warnings.some((x: any) => x.msg.includes('só existe como canaleta'))).toBe(false);
  });
  it('arquivo gravado antes da revisão: 14×34 "só canaleta" passa a peça inteira e a linha 14 ganha 14×34 e 14×5', () => {
    const S = retangulo({family: 'blc19', blocks: [{name: '19×39', L: 39, kind: 'inteiro', can: true, active: true}, {name: '19×19', L: 19, kind: 'meio', can: true, active: true}],
      lines: {'14': [{name: '14×39', L: 39, kind: 'inteiro', can: true, active: true}, {name: '14×34', L: 34, kind: 'especial', uso: 'L', can: true, soCan: true, active: true}], '9': []}});
    const l14 = S.config.lines['14'];
    expect(l14.find((b: any) => b.L === 34).soCan).toBeUndefined();
    expect(l14.map((b: any) => b.name)).toEqual(expect.arrayContaining(['14×34', '14×5 (compensador)', '14×9 (compensador)', '14×54', '14×19']));
    const S39 = retangulo({family: 'blc39', blocks: [{name: '14×34', L: 34, kind: 'especial', uso: 'L', can: true, soCan: true, active: true}]});
    expect(S39.config.blocks.find((b: any) => b.L === 34).soCan).toBeUndefined();
    expect(S39.config.blocks.some((b: any) => b.L === 5 && b.kind === 'compensador')).toBe(true);
  });
  it('o catálogo da família não é alterado pelo migrate', () => {
    retangulo({family: 'blc19', lines: {'14': []}});
    expect(N.defaultConfig('blc19').lines!['14']!.length).toBe(6);
  });
});
