// Ação direta de cada pendência (interface, parte 4): rótulo do botão pela pendência e pela etapa.
import {describe, expect, it} from 'vitest';
import {acaoPendencia} from '../src/componentes/Partes';
import type {Pendencia} from '../src/estado/analise';

const P = (id: string, etapa: Pendencia['etapa']): Pendencia => ({id, etapa, gravidade: 'conferir', titulo: 't'});
describe('ação das pendências', () => {
  it('fundação sem lançamento leva ao nível Fundação; vergas à revisão; o resto à página da etapa', () => {
    expect(acaoPendencia(P('fund-vazia', 'fundacoes'))).toBe('Lançar no nível Fundação');
    expect(acaoPendencia(P('fund-livre', 'fundacoes'))).toBe('Lançar no nível Fundação');
    expect(acaoPendencia(P('alv-vergas', 'alvenaria'))).toBe('Revisar as vergas');
    expect(acaoPendencia(P('conc-falha', 'concreto'))).toBe('Abrir Concreto');
    expect(acaoPendencia(P('pag-x', 'paginacao'))).toBe('Ver as fiadas');
  });
});
