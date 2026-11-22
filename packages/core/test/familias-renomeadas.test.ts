import {describe, expect, it} from 'vitest';
import {readFileSync} from 'node:fs';
import * as N from '../src/motor/index';

/**
 * Identificadores das famílias comerciais: "blb" → "blc", de bloco (decisão do dono de 22/11/2026, para abrir o
 * código sem nome de fabricante). Um arquivo antigo abre com o identificador novo e dá exatamente o mesmo projeto e a
 * mesma paginação que o arquivo gravado já com o novo.
 */
const fixture = () => JSON.parse(readFileSync(new URL('../../../prototipo/test/fixtures/sobrado-blc39.json', import.meta.url), 'utf8'));
const copia = <T>(x: T): T => JSON.parse(JSON.stringify(x));

describe('famílias comerciais renomeadas (blb → blc)', () => {
  it('a tabela cobre as três famílias e todo identificador novo existe no catálogo', () => {
    expect(N.FAMILIAS_RENOMEADAS).toEqual({blb29: 'blc29', blb39: 'blc39', blb19: 'blc19'});
    for (const novo of Object.values(N.FAMILIAS_RENOMEADAS)) expect(N.FAMILIES[novo]).toBeDefined();
    for (const velho of Object.keys(N.FAMILIAS_RENOMEADAS)) expect(N.FAMILIES[velho]).toBeUndefined();
  });

  it('arquivo antigo do sobrado (family "blb39") abre como "blc39", com o mesmo projeto e a mesma paginação', () => {
    const novo = fixture(), antigo = copia(novo);
    expect(novo.config.family).toBe('blc39');
    antigo.config.family = 'blb39';
    const A = N.migrate(antigo), B = N.migrate(copia(novo));
    expect(A.config.family).toBe('blc39');
    expect(A).toEqual(B);
    for (let i = 0; i < A.floors.length; i++) expect(N.paginate(N.floorView(A, A.floors[i]))).toEqual(N.paginate(N.floorView(B, B.floors[i])));
  });

  it('famílias 29 e 19 antigas também são convertidas; identificador desconhecido continua caindo na família 29', () => {
    expect(N.migrate({config: {family: 'blb29'}, floors: []}).config.family).toBe('blc29');
    expect(N.migrate({config: {family: 'blb19'}, floors: []}).config.family).toBe('blc19');
    expect(N.migrate({config: {family: 'xx'}, floors: []}).config.blocks).toEqual(N.defaultConfig('29').blocks);
  });
});
