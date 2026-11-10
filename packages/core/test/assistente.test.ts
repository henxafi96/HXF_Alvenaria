/* Assistente de novo projeto: tradução das respostas pelas tabelas da NBR 6118, 6120 e 6123. */
import {describe, expect, it} from 'vitest';
import {criarProjeto, respostasPadrao, conferirRespostas, resumoAssistente, lerDxf, type RespostasAssistente} from '../src';
import {paginate, floorView} from '../src/motor';

let k = 0; const id = () => 'p' + ++k;
const R = (o: Partial<RespostasAssistente> = {}): RespostasAssistente => ({...respostasPadrao(), nome: 'Casa A', ...o});

describe('criarProjeto', () => {
  it('padrão: família 29, 1 pavimento, urbano (classe II, C25, 2,5/3,0/4,5 cm), bairro urbano (categoria IV), V₀ 35', () => {
    const S: any = criarProjeto(R(), id, new Date('2026-11-10T12:00:00Z'));
    expect(S.config).toMatchObject({family: '29', wallH: 280, system: 'bloco'});
    expect(S.floors.map((f: any) => f.name)).toEqual(['Térreo']);
    expect(S.conc).toMatchObject({fck: 25, caa: 'II', cLaje: 2.5, cViga: 3, grupo: 'res'});
    expect(S.fund).toMatchObject({fck: 25, cob: 4.5});
    expect(S.calc).toMatchObject({V0: 35, cat: 'IV', qUso: 1.5});
    expect(S.meta).toMatchObject({descricao: 'Casa A', criado: '2026-11-10T12:00:00.000Z'});
    expect(S.active).toBe(S.floors[0].id);
  });
  it('marinho → classe III: C30, lajes 3,5, vigas 4,0, fundação 4,5 (padrão já maior que 4,0) — Tabelas 7.1 e 7.2', () => {
    const S: any = criarProjeto(R({ambiente: 'marinho'}), id);
    expect(S.conc).toMatchObject({caa: 'III', fck: 30, cLaje: 3.5, cViga: 4});
    expect(S.fund).toMatchObject({fck: 30, cob: 4.5});
  });
  it('rural → classe I: continua C25 e os cobrimentos padrão (não baixa o que o programa usa)', () => {
    expect((criarProjeto(R({ambiente: 'rural'}), id) as any).conc).toMatchObject({caa: 'I', fck: 25, cLaje: 2.5, cViga: 3});
  });
  it('escritórios: 2,5 kN/m² e ψ do grupo comercial; centro de cidade → categoria V', () => {
    const S: any = criarProjeto(R({uso: 'escritorio', vizinhanca: 'centro'}), id);
    expect(S.calc).toMatchObject({qUso: 2.5, cat: 'V'}); expect(S.conc.grupo).toBe('com');
  });
  it('3 pavimentos separados ou térreo + tipo ×2', () => {
    expect((criarProjeto(R({pavimentos: 3}), id) as any).floors.map((f: any) => [f.name, f.repeat])).toEqual([['Térreo', 1], ['1º pavimento', 1], ['2º pavimento', 1]]);
    expect((criarProjeto(R({pavimentos: 3, tipo: true}), id) as any).floors.map((f: any) => [f.name, f.repeat])).toEqual([['Térreo', 1], ['Pavimento tipo', 2]]);
  });
  it('tijolo ecológico e125: padrões do sistema (cintas corridas, pilaretes a 100 cm)', () => {
    const S: any = criarProjeto(R({sistema: 'ecologico', familia: 'e125'}), id);
    expect(S.config).toMatchObject({system: 'ecologico', family: 'e125', cintasCorridas: true, pilMax: 100});
  });
  it('fundação e solo conhecidos; planta base no térreo; o projeto pagina sem paredes', () => {
    const base = lerDxf('0\nSECTION\n2\nENTITIES\n0\nLINE\n8\nA\n10\n0\n20\n0\n11\n600\n21\n0\n0\nENDSEC\n0\nEOF', 'p.dxf');
    const S: any = criarProjeto(R({fundacao: 'estaca', sigma: 180, Padm: 200, base}), id);
    expect(S.fund).toMatchObject({tipo: 'estaca', sigma: 180});
    expect(S.fund.estacas[0].Padm).toBe(200);
    expect(S.floors[0].base.nome).toBe('p.dxf');
    expect(paginate(floorView(S, S.floors[0])).lines).toEqual([]);
  });
});

describe('conferir e resumir', () => {
  it('família de outro sistema, pé-direito, pavimentos e V₀ fora da faixa', () => {
    expect(conferirRespostas(R())).toEqual([]);
    expect(conferirRespostas(R({sistema: 'ecologico', familia: '29', peDireito: 150, pavimentos: 4, V0: 60}))).toHaveLength(4);
  });
  it('o resumo diz de onde veio cada decisão', () => {
    const r = Object.fromEntries(resumoAssistente(R({ambiente: 'marinho'})));
    expect(r.Agressividade).toBe('Classe III (NBR 6118, Tabela 6.1) · C30 · cobrimentos lajes 3,5, vigas 4 e fundação 4,5 cm');
    expect(r.Vento).toBe('V₀ = 35 m/s · categoria IV (bairro urbano, NBR 6123)');
  });
});
