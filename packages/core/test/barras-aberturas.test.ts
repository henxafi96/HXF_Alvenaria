/**
 * Regra do dono (23/11/2026): nenhuma barra atravessa uma abertura.
 * - Alvenaria estrutural: ponto de graute dentro do vão vai para o furo junto da borda mais próxima (o.pos − h0 ou
 *   o.pos + o.w + h0) ou sai, se já houver ponto ali.
 * - Tijolo ecológico: a barra nasce abaixo da abertura e morre no peitoril; em porta (peitoril 0), como na estrutural.
 * Valores de referência: casa-29, P1 (janela de 412 a 518 cm, encontro com a P6 em x = 450; h0 = (15 − 1)/2 = 7);
 * eco-125, P1 (janela de 93,75 a 218,75 cm com peitoril de 98 cm).
 */
import {describe, expect, it} from 'vitest';
import {readFileSync} from 'node:fs';
import {barrasDaParede, barrasHorizontais} from '../src';
import {barrasNasAberturas, floorView, migrate, paginate, type Linha} from '../src/motor';

const ler = (n: string): any => migrate(JSON.parse(readFileSync(new URL(`../../../prototipo/test/fixtures/${n}.json`, import.meta.url), 'utf8')));
const linhaFalsa = (pts: number[], ops: {pos: number; w: number; sill: number}[]): Linha => ({L: 600, t: 14, pts: pts.map(d => ({d, manual: true, bar: '1Ø10'})), ops: ops.map((o, i) => ({id: 'o' + i, wallId: 'w', type: o.sill ? 'janela' : 'porta', h: 100, ...o}))} as unknown as Linha);

describe('barrasNasAberturas', () => {
  it('estrutural: ponto no meio do vão vai para a borda mais próxima; com ponto já na borda, sai', () => {
    const l = linhaFalsa([150], [{pos: 100, w: 120, sill: 100}]);
    const av = barrasNasAberturas(l, false, 7);
    expect(l.pts.map(p => p.d)).toEqual([93]);        // 150 − 100 = 50 < 70: borda esquerda, 100 − 7
    expect(av[0]).toMatch(/levado para a borda, x = 93 cm/);
    const l2 = linhaFalsa([93, 190], [{pos: 100, w: 120, sill: 100}]);
    barrasNasAberturas(l2, false, 7);
    expect(l2.pts.map(p => p.d)).toEqual([93, 227]); // 190: borda direita, 220 + 7
    const l3 = linhaFalsa([93, 120], [{pos: 100, w: 120, sill: 100}]);
    expect(barrasNasAberturas(l3, false, 7)[0]).toMatch(/retirado/); expect(l3.pts.map(p => p.d)).toEqual([93]);
  });
  it('ecológico: sob a janela a barra morre no peitoril; sob a porta (peitoril 0), vai para a borda', () => {
    const l = linhaFalsa([150, 330], [{pos: 100, w: 120, sill: 98}, {pos: 300, w: 80, sill: 0}]);
    barrasNasAberturas(l, true, 6.25);
    expect(l.pts.map(p => [p.d, p.ate])).toEqual([[150, 98], [293.75, undefined]]);
  });
  it('ponto na borda (fora do vão) não muda', () => {
    const l = linhaFalsa([93, 227], [{pos: 100, w: 120, sill: 100}]);
    expect(barrasNasAberturas(l, false, 7)).toEqual([]); expect(l.pts.map(p => p.d)).toEqual([93, 227]);
  });
});

describe('na paginação', () => {
  it('casa-29, P1: o ponto do encontro com a P6 (x = 450, dentro da janela 412–518) sai, com aviso; nenhum ponto no vão', () => {
    const S = ler('casa-29'), R = paginate(floorView(S, S.floors[0])), l = R.lines.find(x => x.label === 'P1')!;
    for (const p of l.pts) for (const o of l.ops) expect(p.d > o.pos + 0.5 && p.d < o.pos + o.w - 0.5).toBe(false);
    expect(R.warnings.some(w => w.line === 'P1' && /x = 450 cm cai dentro de uma abertura/.test(w.msg))).toBe(true);
    // sem a regra (0.11.0), o ponto atravessava a janela
    S.config.barrasForaDosVaos = false;
    expect(paginate(floorView(S, S.floors[0])).lines.find(x => x.label === 'P1')!.pts.some(p => p.d === 450)).toBe(true);
  });
  it('eco-125, P1: ponto lançado sob a janela morre no peitoril (98 cm): graute só abaixo, barra com 98 cm no quadro', () => {
    const S = ler('eco-125'), f = S.floors[0], w = f.walls.find((x: any) => x.name === 'P1');
    f.grout.push({id: 'g1', wallId: w.id, type: 'ponto', pos: 150});
    const R = paginate(floorView(S, f)), l = R.lines.find(x => x.label === 'P1')!, p = l.pts.find(q => Math.abs(q.d - 150) < 1)!;
    expect(p.ate).toBe(98);
    const ch = R.ch;
    l.courses.forEach((c, k) => {
      const pc = c.pieces.find(q => q.x0 <= 150 && q.x1 >= 150); if (!pc || pc.gall) return;
      if (k * ch >= 98) expect(pc.gc.length, `fiada ${k + 1}`).toBe(0);
    });
    const A = barrasDaParede(l, 'P1', {temAcima: false});
    expect(A.linhas.some(r => r.comp === 98 && /até o peitoril/.test(r.obs))).toBe(true);
  });
});

describe('barras horizontais', () => {
  it('canaleta lançada numa fiada que corta a janela (casa-29, P1, fiada 8): a barra para nos dois lados do vão', () => {
    const S = ler('casa-29'), f = S.floors[0]; f.walls.find((x: any) => x.name === 'P1').cf = '8';
    const R = paginate(floorView(S, f)), l = R.lines.find(x => x.label === 'P1')!;
    const hs = barrasHorizontais(l, 'P1', {inicio: 1, apoio: 30, vergas: [], contras: []}).barras;
    const k = 7, z = k * R.ch + 9.5, cort = l.ops.filter(o => z > o.sill && z < o.sill + o.h);
    expect(cort.length).toBeGreaterThan(0); expect(hs.filter(x => x.k === k).length).toBeGreaterThan(1);
    for (const h of hs.filter(x => x.k === k)) for (const o of cort) expect(h.a >= o.pos + o.w - 0.5 || h.b <= o.pos + 0.5, `${h.a}–${h.b} × vão ${o.pos}–${o.pos + o.w}`).toBe(true);
  });
});

describe('ponto lançado com barra própria', () => {
  it('vai para a borda no lugar do automático e mantém a barra especificada (casa-29: 1Ø12,5 lançado em 450 → 405)', () => {
    const S = ler('casa-29'), R = paginate(floorView(S, S.floors[0])), l = R.lines.find(x => x.label === 'P1')!;
    const p = l.pts.find(q => Math.abs(q.d - 405) < 0.01)!;
    expect(p).toMatchObject({manual: true, bar: '1Ø12.5'});
    expect(l.pts.filter(q => Math.abs(q.d - 405) < 5)).toHaveLength(1);
  });
  it('linha falsa: ponto lançado com 1Ø16 no vão, automático na borda direita (depois dele na lista) sai', () => {
    const l = linhaFalsa([190, 227], [{pos: 100, w: 120, sill: 100}]); l.pts[0]!.bar = '1Ø16'; l.pts[1]!.manual = false;
    barrasNasAberturas(l, false, 7);
    expect(l.pts.map(p => [p.d, p.bar, p.manual])).toEqual([[227, '1Ø16', true]]);
  });
});
