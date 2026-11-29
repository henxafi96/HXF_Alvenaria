/* Letra do tipo de peça no desenho (dono, 29/11/2026). */
import {describe, expect, it} from 'vitest';
import {siglaPeca, rotuloPeca} from '../src';
import * as N from '../src/motor/index';
import {readFileSync} from 'node:fs';

const pc = (o: Record<string, unknown>) => ({kind: 'inteiro', lb: false, can: false, uso: null, x0: 0, x1: 39, ...o}) as Parameters<typeof rotuloPeca>[0];

describe('siglaPeca', () => {
  it('uma letra por tipo, na ordem da legenda: J e U antes do tamanho da peça', () => {
    expect(rotuloPeca(pc({}))).toBe('I39');
    expect(rotuloPeca(pc({kind: 'meio', x1: 19}))).toBe('M19');
    expect(rotuloPeca(pc({kind: 'especial', uso: 'T', x1: 54}))).toBe('T54');
    expect(rotuloPeca(pc({kind: 'especial', uso: 'L', x1: 34}))).toBe('L34');
    expect(rotuloPeca(pc({kind: 'especial', x1: 44}))).toBe('E44');
    expect(rotuloPeca(pc({kind: 'compensador', x1: 9}))).toBe('C9');
    expect(rotuloPeca(pc({can: true}))).toBe('U39');
    expect(rotuloPeca(pc({can: true, lb: true}))).toBe('J39');
    expect(rotuloPeca(pc({kind: 'comp', grf: true, x1: 4.5}))).toBe('G4,5');
  });
  it('no sobrado (família 39): T54 nos encontros, U na fiada de canaleta e só letras conhecidas', () => {
    const S: any = N.migrate(JSON.parse(readFileSync(new URL('../../web/src/exemplos/sobrado-blc39.json', import.meta.url), 'utf8')));
    const R = N.paginate(N.floorView(S, S.floors[0]));
    const todas = R.lines.flatMap(l => l.courses.flatMap(c => c.pieces));
    expect(new Set(todas.map(siglaPeca)).size).toBeGreaterThan(2);
    for (const p of todas) expect('IMLTECUJG').toContain(siglaPeca(p));
    expect(todas.some(p => rotuloPeca(p) === 'T54')).toBe(true);
    expect(todas.some(p => siglaPeca(p) === 'U' || siglaPeca(p) === 'J')).toBe(true);
  });
});
