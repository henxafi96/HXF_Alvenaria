/**
 * Apoios indicados na elevação (pedido do dono, 23/11/2026): nicho da viga, coxim e laje nos blocos J.
 * Valores de referência: casa-29, P4 (V1 apoiada na parede, nicho de 352 a 368 cm, fiadas 12 a 14; coxim na fiada 12,
 * 337,5 a 382,5 cm) e respaldo com J sob a laje L1 (nível 280 = topo).
 */
import {describe, expect, it} from 'vitest';
import {readFileSync} from 'node:fs';
import {apoiosNaElevacao} from '../src';
import {floorView, migrate, paginate} from '../src/motor';

const casa = () => { const S = migrate(JSON.parse(readFileSync(new URL('../../../prototipo/test/fixtures/casa-29.json', import.meta.url), 'utf8'))); return paginate(floorView(S, S.floors[0])); };
const ch = 20, bh = 19;

describe('apoiosNaElevacao', () => {
  it('casa P4: nicho e coxim da V1, e a laje L1 sobre os J do respaldo', () => {
    const l = casa().lines.find(x => x.label === 'P4')!, A = apoiosNaElevacao(l, ch, bh);
    expect(A.find(a => a.tipo === 'nicho')).toEqual({tipo: 'nicho', u0: 352, u1: 368, z0: 240, z1: 280, nome: 'V1'});
    // coxim na fiada 12 (k = 11): z = 11·20 = 220 a 220 + 19 = 239
    expect(A.find(a => a.tipo === 'coxim')).toEqual({tipo: 'coxim', u0: 337.5, u1: 382.5, z0: 220, z1: 239, nome: 'V1'});
    const J = A.filter(a => a.tipo === 'lajeJ');
    expect(J.length).toBeGreaterThan(0);
    for (const j of J) { expect(j.nome).toBe('L1'); expect([j.z0, j.z1]).toEqual([13 * ch, 13 * ch + bh]); }
    // os trechos de J cobrem exatamente as peças J do respaldo (interrompidos só pelo nicho e pelos encontros)
    const somaJ = l.courses[13]!.pieces.filter(p => p.lb).reduce((s, p) => s + p.L, 0);
    expect(J.reduce((s, j) => s + (j.u1 - j.u0), 0)).toBeGreaterThanOrEqual(somaJ - 1e-9);
  });
  it('parede sem J, sem viga: nenhum apoio (casa P5 tem só o nicho e o coxim)', () => {
    const A = apoiosNaElevacao(casa().lines.find(x => x.label === 'P5')!, ch, bh);
    expect(A.map(a => a.tipo).sort()).toEqual(['coxim', 'nicho']);
  });
});

describe('na modulação da parede (prancha)', () => {
  it('casa P4: nome da viga no nicho (texto vertical) e contorno do coxim com a chamada "COXIM V1"; laje L1 no topo', async () => {
    const {desenhoModulacao, barrasDaParede} = await import('../src');
    const R = casa(), l = R.lines.find(x => x.label === 'P4')!;
    const d = desenhoModulacao(l, R, {bh: 19, sistema: 'bloco', junta: 1, titulo: 'M', el: 'P4', aco: barrasDaParede(l, 'P4', {temAcima: true})});
    const tx = d.prims.filter((p): p is any => p.t === 'texto');
    expect(tx.some(t => t.s === 'V1' && t.rot === 90 && t.x === 362.5 && t.y === 260)).toBe(true);
    expect(tx.some(t => t.s === 'COXIM V1' && t.x === 360 && t.y === 212)).toBe(true);
    expect(d.prims.some((p: any) => p.t === 'poli' && p.c === 'texto' && p.fechada && p.pts.join() === [337.5, 220, 382.5, 220, 382.5, 239, 337.5, 239].join())).toBe(true);
    expect(tx.some(t => t.s === 'LAJE L1')).toBe(true);
  });
});
