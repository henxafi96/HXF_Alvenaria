import {describe, expect, it} from 'vitest';
import casa from '../src/exemplos/casa-29.json';
import {analisar, prepararProjeto} from '../src/estado/analise';

describe('análise do projeto para a interface', () => {
  const A = analisar(prepararProjeto(casa));
  it('seis etapas na ordem do fluxo', () => {
    expect(A.etapas.map(e => e.nome)).toEqual(['Lançamento', 'Paginação', 'Alvenaria', 'Concreto', 'Fundações', 'Entregáveis']);
  });
  it('pendências ordenadas por gravidade', () => {
    const g = A.pendencias.map(p => p.gravidade), ordem = {bloqueia: 0, decisao: 1, conferir: 2};
    expect(g.every((x, i) => i === 0 || ordem[g[i - 1]!] <= ordem[x])).toBe(true);
  });
  it('entregáveis bloqueados enquanto houver pendência que bloqueia', () => {
    const b = A.pendencias.some(p => p.gravidade === 'bloqueia');
    expect(A.etapas[5]!.estado).toBe(b ? 'bloqueada' : 'ok');
  });
  it('resumos da casa de exemplo (mesmos números do protótipo)', () => {
    expect(A.etapas.map(e => e.resumo).slice(0, 5)).toEqual(['7 paredes · 1 pavimento(s)', '1.305 peças · 0 prumo(s)' /* 0.16.0: modulação pelos cantos (antes 1.227); regra do T do revisor, 23/11/2026: 14×44 centrado no T e compensadores no lugar do 14×44 fora do T (antes 1.228); ordem do revisor com ajuste de junta, 23/11/2026 (antes 1.338) */, 'f_bk 4 MPa', '4 painéis · 1 viga(s)', 'ainda não lançada']);
    // lote 2 do plano Bastos (22/11/2026): as duas fachadas de 6 m passam do espaçamento entre juntas de controle da
    // NBR 16868-1 (Tabela 10) e viram pendências "conferir" da alvenaria
    // S2 da NBR 6123:2023 (23/11/2026): abaixo de 5 m vale o S2 de 5 m (Tabela 3). Na casa térrea (topo a 2,9 m,
    // categoria IV, classe A) q sobe de 0,413 para 0,470 kN/m², e 10 trechos passam a pedir armadura vertical contra a
    // flexão fora do plano (antes 2: P2·2 e P3·3, que continuam)
    // peso do graute nas paredes (NBR 6120:2019, Tabela 2, nota; revisor, 23/11/2026): a pré-compressão a mais dispensa
    // a armadura vertical de P1·2 (n_g de P1·1 passa de 13,17 para 14,55 kN/m); ficam 9 trechos
    // conferir da paginação (regra do dono de 23/11/2026): o ponto lançado em x = 450 cai dentro da janela da P1
    // armadura vertical: só os 3 trechos sem ponto de graute com a barra (os outros 6 já têm os pontos no espaçamento pedido)
    expect(A.pendencias.map(p => [p.gravidade, p.etapa, p.itens?.length])).toEqual([['bloqueia', 'fundacoes', 7], ['decisao', 'alvenaria', 3], ['conferir', 'paginacao', undefined], ['conferir', 'alvenaria', undefined], ['conferir', 'alvenaria', undefined]]);
    expect(A.pendencias[2]!.titulo).toMatch(/^P1: Ponto de graute lançado em x = 450 cm cai dentro de uma abertura/);
    expect(A.pendencias.slice(3).every(p => /juntas verticais de controle/.test(p.titulo))).toBe(true);
    expect(A.pendencias[1]!.itens!.map(i => i.rotulo)).toEqual(['P2·2', 'P4·1', 'P4·2']);
    expect(A.alv!.wind!.q).toBeCloseTo(0.4703, 4);
  });
  it('sem fundação lançada, uma pendência agregada', () => {
    const S = prepararProjeto(casa); S.fund.els = {blocos: [], sapatas: [], baldrames: [], radiers: []};
    const B = analisar(S);
    expect(B.pendencias.filter(p => p.etapa === 'fundacoes' && p.gravidade === 'bloqueia')).toHaveLength(1);
    expect(B.etapas[4]!.estado).toBe('vazia');
  });
  it('tijolo ecológico: só paginação', () => {
    const S = prepararProjeto({...casa, config: {family: 'e125', system: 'ecologico'}});
    const B = analisar(S);
    expect(B.alv).toBeNull(); expect(B.calculoBloqueado).toMatch(/ecológico/);
    expect(B.etapas.slice(2, 5).every(e => e.estado === 'bloqueada')).toBe(true);
  });
});

describe('proteção do cálculo (verificação geral de 11/11/2026)', () => {
  it('entrada inválida: não calcula e cada problema vira pendência que bloqueia', () => {
    const S = prepararProjeto(casa); S.floors[0].slabs[0].esp = 0;
    const A = analisar(S);
    expect(A.alv).toBeNull(); expect(A.conc).toBeNull();
    expect(A.calculoBloqueado).toMatch(/^Dados de entrada inválidos \(1\)/);
    expect(A.pendencias[0]).toMatchObject({gravidade: 'bloqueia', etapa: 'lancamento', titulo: 'Térreo: laje L1 sem espessura válida'});
    expect(A.etapas[2]!.resumo).toBe('não calculado');
  });
  it('projeto que não se deixa ler: pendência que bloqueia, sem exceção', () => {
    const S = prepararProjeto(casa);
    Object.defineProperty(S, 'conc', {get() { throw new Error('falha simulada'); }, enumerable: true, configurable: true});
    let A: ReturnType<typeof analisar> | null = null;
    expect(() => { A = analisar(S); }).not.toThrow();
    expect(A!.alv).toBeNull();
    expect(A!.pendencias[0]).toMatchObject({gravidade: 'bloqueia', titulo: 'Projeto ilegível: falha simulada'});
  });
});
