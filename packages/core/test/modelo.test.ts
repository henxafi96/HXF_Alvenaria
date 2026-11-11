import {describe, expect, it} from 'vitest';
import {readFileSync, readdirSync} from 'node:fs';
import {validarProjeto, type Projeto} from '../src';
import {legado} from './legado/carregar';
const L: any = legado(), dir = new URL('../../../prototipo/test/fixtures/', import.meta.url);

describe('modelo e validação', () => {
  for (const f of readdirSync(dir).filter(n => n.endsWith('.json'))) {
    it(`${f}: válido e igual ao protótipo`, () => {
      const p = JSON.parse(readFileSync(new URL(f, dir), 'utf8')) as Projeto;
      expect(validarProjeto(p)).toEqual([]);
      expect(p.floors.every(fl => Array.isArray(fl.walls))).toBe(true);
    });
  }
  it('mesmos erros que validateProject para arquivo ruim', () => {
    const ruim = {config: {t: 2, bh: 0}, floors: [{name: 'T', walls: [{name: 'P1', x1: 0, y1: 0, x2: 10, y2: 10}, {x1: 'a'}], slabs: [{name: 'L1', esp: 0}], openings: [{w: 0, h: 1}]}], meta: {schema: 9}};
    // única diferença: o esquema lido subiu de 2 para 3 (calc.cob 4 → 5, atualizarCriterios, 11/11/2026)
    expect(validarProjeto(ruim)).toEqual(L.validateProject(structuredClone(ruim)).map((m: string) => m.replace('lê até 2)', 'lê até 3)')));
    expect(validarProjeto(null)).toEqual(['arquivo vazio']);
  });
});
