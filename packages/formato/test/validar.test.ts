import {describe, expect, it} from 'vitest';
import {readFileSync} from 'node:fs';
import {gravarHxfd, lerHxfd, validarHxfd, type ArquivoHxfd} from '../src';

/** arquivo mínimo com um de cada coisa, seguindo FORMATO.md */
function exemplo(): ArquivoHxfd {
  return {
    formato: 'HXF-DESENHOS', versao: 1, gerador: {programa: 'Teste', versao: '1'}, criado: '2026-11-22T18:00:00.000Z',
    projeto: {nome: 'Casa'}, situacao: {preliminar: false, pendencias: []},
    pavimentos: [{id: 'F1', nome: 'Térreo', ordem: 0, repeticoes: 1}],
    elementos: [{id: 'vig|F1|V1', tipo: 'viga', nome: 'V1', pavimento: 'F1', propriedades: [{chave: 'b', rotulo: 'Largura', valor: 14, unidade: 'cm'}]}],
    desenhos: [{
      id: 'viga|V1', titulo: 'V1', familia: 'Vigas', tipo: 'elevacao', pavimento: 'F1', grupo: 'vigas', escala: 50,
      limites: {x0: 0, y0: 0, x1: 400, y1: 40}, elementos: ['vig|F1|V1'],
      entidades: [
        {k: 'pl', pts: [[0, 0], [400, 0], [400, 40], [0, 40]], closed: true, funcao: 'vista', elemento: 'vig|F1|V1'},
        {k: 'pl', pts: [[3, 4], [397, 4]], funcao: 'armadura', kind: 'pos', elemento: 'vig|F1|V1'},
        {k: 'fill', pts: [[0, 0], [10, 0], [10, 10]], color: '#b4b4b4', funcao: 'hachura'},
        {k: 'circle', c: [5, 5], r: 0.5, fill: true, funcao: 'armadura', kind: 'long'},
        {k: 'text', p: [200, 50], s: 'N1 2Ø10 C=412', h: 9, align: 'center', funcao: 'texto', kind: 'pos'}
      ]
    }],
    barras: [{elemento: 'vig|F1|V1', nomeElemento: 'V1', posicao: 'N1', aco: 'CA-50', diametro: 10, quantidade: 2, comprimento: 412, total: 8.24}],
    tabelas: [{id: 'resumo', titulo: 'Resumo', colunas: [{titulo: 'Ø', unidade: 'mm', tipo: 'numero', casas: 1}, {titulo: 'Cor', tipo: 'cor'}], linhas: [[10, '#7c1614']], total: ['Total', null]}],
    notas: ['1. Dimensões em centímetros.']
  };
}

describe('formato .hxfd: validação', () => {
  it('o exemplo da especificação é válido, e campos desconhecidos (extensões x-) são aceitos', () => {
    expect(validarHxfd(exemplo())).toEqual({ok: true, erros: []});
    expect(validarHxfd({...exemplo(), 'x-hxf-alvenaria': {qualquer: 1}}).ok).toBe(true);
  });

  it('identificação: outro formato e versão mais nova são recusados', () => {
    expect(validarHxfd({...exemplo(), formato: 'OUTRO'}).erros).toContain('formato: esperado "HXF-DESENHOS"');
    expect(validarHxfd({...exemplo(), versao: 2}).erros[0]).toMatch(/versão mais nova/);
    expect(validarHxfd(null).ok).toBe(false);
  });

  it('referências: pavimento e elemento inexistentes; ids repetidos', () => {
    const A = exemplo(); A.desenhos[0]!.pavimento = 'F9'; A.desenhos[0]!.entidades[0]!.elemento = 'nada';
    A.desenhos.push({...A.desenhos[0]!, pavimento: 'F1', entidades: []});
    const e = validarHxfd(A).erros.join('\n');
    expect(e).toMatch(/desenhos\[0\]\.pavimento: pavimento inexistente/);
    expect(e).toMatch(/desenhos\[0\]\.entidades\[0\]\.elemento: elemento inexistente/);
    expect(e).toMatch(/desenhos\[1\]\.id: repetido/);
  });

  it('entidades: armadura sem kind, função fora do vocabulário, texto com quebra de linha, ponto com NaN', () => {
    const A = exemplo(), E = A.desenhos[0]!.entidades as any[];
    delete E[1].kind; E[0].funcao = 'grossa'; E[4].s = 'a\nb'; E[2].pts[0] = [NaN, 0];
    const e = validarHxfd(A).erros.join('\n');
    expect(e).toMatch(/entidades\[1\]\.kind: obrigatório quando a função é armadura/);
    expect(e).toMatch(/entidades\[0\]\.funcao: uma de/);
    expect(e).toMatch(/entidades\[4\]\.s: uma linha por entidade/);
    expect(e).toMatch(/entidades\[2\]\.pts\[0\]: ponto/);
  });

  it('barras: total conferido com quantidade × comprimento / 100; tabelas: uma célula por coluna e cor #rrggbb', () => {
    const A = exemplo(); A.barras![0]!.total = 9; A.tabelas![0]!.linhas = [[10], [10, 'vermelho']];
    const e = validarHxfd(A).erros.join('\n');
    expect(e).toMatch(/barras\[0\]\.total: diferente/);
    expect(e).toMatch(/tabelas\[0\]\.linhas\[0\]: 2 valores/);
    expect(e).toMatch(/tabelas\[0\]\.linhas\[1\]\[1\]: #rrggbb/);
  });

  it('gravar e ler de volta: números arredondados a 0,01 e o mesmo conteúdo', () => {
    const A = exemplo(); (A.desenhos[0]!.entidades[0] as any).pts[1] = [400.123456, 0.004];
    const B = lerHxfd(gravarHxfd(A));
    expect((B.desenhos[0]!.entidades[0] as any).pts[1]).toEqual([400.12, 0]);
    expect(B.barras).toEqual(A.barras);
    expect(() => lerHxfd('{')).toThrow(/não é JSON/);
    expect(() => lerHxfd(JSON.stringify({...A, versao: 3}))).toThrow(/versão mais nova/);
  });

  it('o esquema JSON lista os mesmos vocabulários do validador', () => {
    const S = JSON.parse(readFileSync(new URL('../esquema/hxfd-1.schema.json', import.meta.url), 'utf8'));
    expect(S.$defs.comum.properties.funcao.enum).toEqual(['corte', 'vista', 'oculto', 'armadura', 'cota', 'eixo', 'auxiliar', 'hachura', 'texto']);
    expect(S.$defs.comum.properties.kind.enum).toEqual(['pos', 'neg', 'est', 'long', 'dist', 'trel']);
    expect(S.$defs.desenho.properties.tipo.enum).toEqual(['planta', 'elevacao', 'corte', 'secao', 'detalhe', 'perspectiva', 'tabela']);
  });
});
