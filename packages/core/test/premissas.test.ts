/* Catálogo de premissas: padrões do motor 0.11.0, faixas, avisos da NBR 6118 (Tabelas 7.1 e 7.2) e regras de ligação. */
import {describe, expect, it} from 'vitest';
import {PREMISSAS, GRUPOS, premissa, valorDe, padraoDe, alterada, visiveis, validar, avisoDe, definirPremissa, restaurarPremissa, buscarPremissas, opcoesDe, FAIXAS, type ProjetoPremissas} from '../src';
import {migrate, defaultConfig} from '../src/motor';

const novo = (fam = '29'): ProjetoPremissas => migrate({config: defaultConfig(fam), floors: [{id: 'F1', name: 'Térreo', repeat: 1}]});
const P = (id: string) => premissa(id)!;

describe('catálogo', () => {
  it('ids únicos, todo grupo existe, todo número tem faixa válida e o padrão dentro dela', () => {
    const S = novo();
    expect(new Set(PREMISSAS.map(p => p.id)).size).toBe(PREMISSAS.length);
    for (const p of PREMISSAS) {
      expect(GRUPOS.some(g => g.id === p.grupo), p.id).toBe(true);
      if (p.tipo !== 'numero') continue;
      expect(FAIXAS[p.faixa ?? p.chave], `${p.id} sem faixa`).toBeDefined();
      const v = padraoDe(S, p);
      if (v !== null) expect(validar(S, p, v), `${p.id} = ${v}`).toBeNull();
    }
  });
  it('cerca de 20 essenciais (proposta, item 4)', () => {
    const n = PREMISSAS.filter(p => p.essencial).length;
    expect(n).toBeGreaterThanOrEqual(18); expect(n).toBeLessThanOrEqual(26);
  });
  it('projeto novo: nada alterado', () => {
    const S = novo();
    expect(PREMISSAS.filter(p => alterada(S, p)).map(p => p.id)).toEqual([]);
  });
  it('padrões dependem do sistema: vergas até 2 fiadas no bloco e 3 no tijolo ecológico; parede 2,4 e 2,1 kN/m²', () => {
    expect(padraoDe(novo('29'), P('calc.vergaMax'))).toBe(2); expect(padraoDe(novo('e125'), P('calc.vergaMax'))).toBe(3);
    expect(padraoDe(novo('29'), P('calc.pPar'))).toBe(2.4); expect(padraoDe(novo('e125'), P('calc.pPar'))).toBe(2.1);
  });
  it('visíveis: f_bk só em blocos, f_pk do prisma só no tijolo ecológico; parâmetros do vento somem sem vento', () => {
    const ids = (S: ProjetoPremissas) => visiveis(S).map(p => p.id);
    expect(ids(novo())).toContain('calc.fbkMin'); expect(ids(novo())).not.toContain('calc.fpkEco');
    expect(ids(novo('e125'))).toContain('calc.fpkEco');
    const semVento = definirPremissa(novo(), 'calc.vento', false);
    expect(ids(semVento)).not.toContain('calc.V0'); expect(ids(semVento)).toContain('calc.vento');
  });
});

describe('validação e avisos', () => {
  const S = novo();
  it('faixas do core', () => {
    expect(validar(S, P('conc.fck'), 15)).toBe('Fora da faixa 20 a 50');
    expect(validar(S, P('calc.V0'), 30)).toBeNull();
    expect(validar(S, P('fund.Es'), null)).toBeNull();
    expect(validar(S, P('fund.sigma'), null)).toBe('Informe um valor');
    expect(validar(S, P('calc.cat'), 'VI')).toBe('Opção inválida');
  });
  it('cobrimento da laje 2,0 na classe II (mínimo 2,5) e 2,5 na classe III (mínimo 3,5): Tabela 7.2', () => {
    let N = definirPremissa(S, 'conc.cLaje', 2);
    expect(avisoDe(N, P('conc.cLaje'))).toBe('Abaixo do mínimo da classe II para lajes (2,5 cm, NBR 6118, Tabela 7.2)');
    N = definirPremissa(definirPremissa(S, 'conc.caa', 'III'), 'conc.cLaje', 2.5);
    expect(avisoDe(N, P('conc.cLaje'))).toMatch(/classe III .*3,5 cm/);
    expect(avisoDe(S, P('conc.cViga'))).toBeNull();
  });
  it('f_ck 25 na classe III (mínimo C30, Tabela 7.1)', () => {
    expect(avisoDe(definirPremissa(S, 'conc.caa', 'III'), P('conc.fck'))).toBe('Abaixo do f_ck mínimo da classe III (C30, NBR 6118, Tabela 7.1)');
    expect(avisoDe(S, P('conc.fck'))).toBeNull();
  });
});

describe('gravar e restaurar', () => {
  it('não altera o original; marca como alterada; restaurar volta ao padrão', () => {
    const S = novo(), antes = JSON.stringify(S);
    const N = definirPremissa(S, 'calc.qUso', 2);
    expect(JSON.stringify(S)).toBe(antes);
    expect(valorDe(N, P('calc.qUso'))).toBe(2); expect(alterada(N, P('calc.qUso'))).toBe(true);
    expect(alterada(restaurarPremissa(N, 'calc.qUso'), P('calc.qUso'))).toBe(false);
  });
  it('uma classe de concreto: o f_ck das fundações acompanha enquanto for igual; depois de separado, não', () => {
    let S = definirPremissa(novo(), 'conc.fck', 30);
    expect(valorDe(S, P('fund.fck'))).toBe(30); expect(alterada(S, P('fund.fck'))).toBe(false);
    S = definirPremissa(S, 'fund.fck', 25); expect(alterada(S, P('fund.fck'))).toBe(true);
    S = definirPremissa(S, 'conc.fck', 35); expect(valorDe(S, P('fund.fck'))).toBe(25);
  });
  it('opções numéricas gravam número: f_bk 6 e faixa da argamassa 1; "auto" continua texto', () => {
    const S = definirPremissa(definirPremissa(novo(), 'calc.fbkMin', '6'), 'calc.arg', '1');
    expect(S.calc.fbkMin).toBe(6); expect(S.calc.arg).toBe(1);
    expect(definirPremissa(S, 'calc.arg', 'auto').calc.arg).toBe('auto');
  });
  it('trocar a família 29 → 39: malha 20, blocos da família; o resto fica', () => {
    const S = definirPremissa(definirPremissa(novo(), 'config.wallH', 300), 'config.family', '39');
    expect(S.config).toMatchObject({family: '39', grid: 20, wallH: 300});
    expect((S.config.blocks as {L: number}[]).map(b => b.L)).toContain(39);
    expect(opcoesDe(S, P('config.family')).map(o => o[0])).toContain('29');
  });
  it('trocar o sistema reinicia a paginação com os padrões do tijolo ecológico (mantém o pé-direito)', () => {
    const S = definirPremissa(definirPremissa(novo(), 'config.wallH', 300), 'config.system', 'ecologico');
    expect(S.config).toMatchObject({system: 'ecologico', wallH: 300, cintasCorridas: true, pilMax: 100});
  });
});

describe('busca', () => {
  it('sem acentos e pela norma', () => {
    expect(buscarPremissas(PREMISSAS, 'agressividade').map(p => p.id)).toEqual(['conc.caa']);
    expect(buscarPremissas(PREMISSAS, 'tensao admissivel').map(p => p.id)).toEqual(['fund.sigma']);
    expect(buscarPremissas(PREMISSAS, '6123').length).toBeGreaterThan(5);
    // pelo nome do grupo: todas as do vento (e as de outros grupos que falam de vento, como o pórtico equivalente)
    const vento = buscarPremissas(PREMISSAS, 'vento').map(p => p.id);
    expect(vento).toEqual(expect.arrayContaining(PREMISSAS.filter(p => p.grupo === 'vento').map(p => p.id)));
    expect(vento.filter(id => premissa(id)!.grupo !== 'vento')).toEqual(['calc.porticos', 'calc.combinacoesNbr']);
  });
});

describe('grupos Análise e pórticos e Normas e critérios (interface, 23/11/2026)', () => {
  it('chaves de critério: padrão ligado, ausentes contam como ligadas e só false conta como alterada', () => {
    const S = migrate({config: {family: '29'}, floors: [{id: 'F1', name: 'Térreo'}]}) as unknown as ProjetoPremissas;
    const normas = PREMISSAS.filter(p => p.grupo === 'normas');
    expect(normas.map(p => p.id)).toContain('conc.nbr2026');
    for (const p of normas) { expect(padraoDe(S, p)).toBe(true); expect(valorDe(S, p)).toBe(true); expect(alterada(S, p)).toBe(false); }
    const N = definirPremissa(S, 'conc.nbr2026', false);
    expect((N.conc as {nbr2026?: unknown}).nbr2026).toBe(false); expect(alterada(N, premissa('conc.nbr2026')!)).toBe(true);
    expect(PREMISSAS.filter(p => p.grupo === 'analise').map(p => p.id)).toEqual(expect.arrayContaining(['calc.porticos', 'calc.rodadasPorticoMax', 'calc.gruposNbr', 'calc.taxaInteracao']));
    expect(GRUPOS.map(g => g.id)).toEqual(expect.arrayContaining(['analise', 'normas']));
  });
});
