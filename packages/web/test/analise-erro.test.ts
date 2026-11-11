/* Exceção dentro do motor: a análise devolve a pendência em vez de propagar o erro (verificação geral de 11/11/2026). */
import {describe, expect, it, vi} from 'vitest';
import casa from '../src/exemplos/casa-29.json';

vi.mock('@hxf/core/motor', async orig => ({...(await orig<Record<string, unknown>>()), concAll: () => { throw new Error('falha simulada no concreto'); }}));
const {analisar, prepararProjeto} = await import('../src/estado/analise');

describe('exceção no motor', () => {
  it('vira pendência que bloqueia e o cálculo fica marcado como não feito', () => {
    const A = analisar(prepararProjeto(casa));
    expect(A.calculoBloqueado).toBe('Erro no cálculo: falha simulada no concreto');
    expect(A.alv).toBeNull(); expect(A.conc).toBeNull(); expect(A.fund).toBeNull();
    expect(A.pendencias[0]).toMatchObject({id: 'erro-calculo', gravidade: 'bloqueia', titulo: 'O cálculo parou com um erro'});
    expect(A.etapas.map(e => e.estado).slice(2)).toEqual(['bloqueada', 'bloqueada', 'bloqueada', 'bloqueada']);
    expect(Object.keys(A.pag)).toHaveLength(1);
  });
});
