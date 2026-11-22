/* Entregáveis: desenhos, lista de desenhos com os metadados do .hxfd, arquivo .hxfd (formato HXF Desenhos) e opções de exportação. */
import {describe, expect, it} from 'vitest';
import {readFileSync} from 'node:fs';
import {
  desenhoFiada, desenhoElevacao, modeloPadrao, normalizarModelo, desenhosDoProjeto, arquivoHxfd, entidadesHxfd, funcaoDoTraco, textoHxfd,
  novaParede, novaLaje, novaAbertura, pavimentoVazio, type DadosProjeto, CALC_VERSION
} from '../src';
import {lerHxfd, validarHxfd} from '@hxf/formato';
import {defaultConfig, migrate, paginate, floorView, calcStructure, concAll, fundAll, fundAutoEls} from '../src/motor';

const C = defaultConfig('29');
function casa() {
  const f = pavimentoVazio('F1', 'Térreo');
  const p = (id: string, x1: number, y1: number, x2: number, y2: number) => f.walls.push(novaParede(f, {x: x1, y: y1}, {x: x2, y: y2}, 'estrutural', id)!);
  p('a', 0, 0, 600, 0); p('b', 0, 0, 0, 450); p('c', 600, 0, 600, 450); p('d', 0, 450, 600, 450);
  f.openings.push(novaAbertura(C, f.walls[0]!, 'porta', null, 'o'));
  f.slabs.push(novaLaje(f, {x: 0, y: 0}, {x: 600, y: 450}, C, 'l')!);
  const S = migrate({config: C, floors: [f]});
  return {S, pag: {F1: paginate(floorView(S, S.floors[0]))}};
}
const D: DadosProjeto = {obra: 'Casa A', cliente: 'João', endereco: '', revisao: '0', data: '10/11/2026', preliminar: false};

describe('desenhos', () => {
  it('planta da 1ª fiada: um polígono por peça; y para cima (a parede em y = 450 da planta fica em y = −450)', () => {
    const {pag} = casa(), R = pag.F1, d = desenhoFiada(R, 0, '1ª fiada');
    const nPecas = R.lines.reduce((a, l) => a + (l.courses[0]?.pieces.length ?? 0), 0);
    expect(d.prims.filter(p => p.t === 'poli' && p.c !== 'graute').length).toBe(nPecas);
    expect(d.limites.y0).toBeLessThan(-450);
    expect(d.prims.some(p => p.t === 'texto' && p.s === 'PAR001')).toBe(true);
  });
  it('elevação: altura do desenho cobre o topo da parede (280) e o vão aparece', () => {
    const {pag} = casa(), l = pag.F1.lines[0]!, d = desenhoElevacao(l, pag.F1.ch, C.bh);
    expect(d.limites.y1).toBeGreaterThanOrEqual(l.top);
    expect(d.prims.some(p => p.t === 'poli' && p.c === 'vao')).toBe(true);
  });
});

/** projeto-exemplo calculado (paginação, alvenaria, concreto e fundação), como a interface faz */
function exemplo(nome: string) {
  const S = migrate(JSON.parse(readFileSync(new URL(`../../../prototipo/test/fixtures/${nome}.json`, import.meta.url), 'utf8')));
  const pag: Record<string, any> = Object.fromEntries(S.floors.map((f: any) => [f.id, paginate(floorView(S, f))]));
  let alv = calcStructure(S, pag);
  if (!S.fund.els?.radiers?.length && !S.fund.els?.blocos?.length) { S.fund.els = fundAutoEls(S, pag, alv, 'radier'); alv = calcStructure(S, pag); }
  return {S, pag, alv, conc: concAll(S, pag, alv), fund: fundAll(S, pag, alv)} as any;
}

describe('lista de desenhos (metadados do .hxfd)', () => {
  it('casa sem concreto calculado: plantas das fiadas e modulações (Paredes), formas e vistas 3D; chaves únicas e estáveis', () => {
    const {S, pag} = casa(), L = desenhosDoProjeto({S, pag}, modeloPadrao());
    expect(L.map(d => d.chave).slice(0, 3)).toEqual(['fiada1|F1', 'fiada2|F1', 'fiada-canaleta|F1']);
    expect(new Set(L.map(d => d.chave)).size).toBe(L.length);
    expect(L.filter(d => d.tipo === 'elevacao').map(d => d.chave)).toEqual(pag.F1.lines.map(l => `modulacao|F1|${l.label}`));
    expect([...new Set(L.map(d => d.familia))]).toEqual(['Paredes', 'Formas', 'Vistas 3D']);
    // seções da canaleta numa viewport de grupo, a 1:5
    expect(L.filter(d => d.grupo === 'canaleta|F1').every(d => d.escala === 5 && d.tipo === 'secao')).toBe(true);
    // mesma entrada, mesmas chaves (o OPD casa pelo id para manter as posições)
    expect(desenhosDoProjeto(casa(), modeloPadrao()).map(d => d.chave)).toEqual(L.map(d => d.chave));
    // perspectivas: escala só para dimensionar
    expect(L.filter(d => d.familia === 'Vistas 3D').every(d => d.tipo === 'perspectiva' && d.pavimento === null && d.escala > 0)).toBe(true);
  });
  it('desenhos desligados nas opções não entram; escalas das plantas e elevações vêm das opções', () => {
    const {S, pag} = casa(), M = modeloPadrao();
    M.desenhos = {...M.desenhos, fiada2: false, vistas3d: false}; M.escalaPlanta = 75; M.escalaElevacao = 50;
    const L = desenhosDoProjeto({S, pag}, M);
    expect(L.some(d => d.chave.startsWith('fiada2') || d.familia === 'Vistas 3D')).toBe(false);
    expect(L.find(d => d.chave === 'fiada1|F1')!.escala).toBe(75);
    expect(L.find(d => d.tipo === 'elevacao')!.escala).toBe(50);
  });
});

describe('arquivo .hxfd', () => {
  const E = exemplo('escada-patamar'), M = {...modeloPadrao(), responsavel: 'Eng. Fulano', registro: 'CREA 000'};
  const A = arquivoHxfd(E, M, D, {criado: new Date('2026-11-22T18:00:00Z'), pendencias: ['VP1: ancoragem no apoio']});
  it('válido pelo validador do formato, com o gerador, o projeto e a situação', () => {
    expect(validarHxfd(JSON.parse(JSON.stringify(A)))).toEqual({ok: true, erros: []});
    expect(A.gerador).toMatchObject({programa: 'HXF Alvenaria', calculo: CALC_VERSION, disciplina: 'alvenaria-estrutural'});
    expect(A.projeto).toEqual({nome: 'Casa A', cliente: 'João', revisao: '0', data: '10/11/2026', responsavel: 'Eng. Fulano', registro: 'CREA 000'});
    expect(A.situacao).toEqual({preliminar: true, pendencias: ['VP1: ancoragem no apoio']});
    expect(A.pavimentos).toEqual([{id: 'F1', nome: 'Térreo', ordem: 0, repeticoes: 1, cota: 0}]);
  });
  it('todo desenho tem os elementos que existem; as barras apontam para o elemento do quadro de ferros', () => {
    const ids = new Set(A.elementos!.map(e => e.id));
    expect(A.desenhos.flatMap(d => d.elementos ?? []).every(x => ids.has(x))).toBe(true);
    expect(A.desenhos.find(d => d.id === 'viga|VP1')!.elementos).toEqual(['viga|VP1']);
    // uma viewport de vigas e uma de seções por pavimento
    for (const d of A.desenhos.filter(x => x.familia === 'Vigas')) expect(d.grupo).toBe(`${d.tipo === 'secao' ? 'secoes-vigas' : 'vigas'}|${d.pavimento ?? 'fundacao'}`);
    expect(A.desenhos.find(d => d.id === 'viga|VP1')!.grupo).toBe('vigas|F1');
    expect(A.desenhos.find(d => d.id === 'modulacao|F1|P1')!.elementos).toEqual(['parede|P1']);
    // toda barra tem elemento; os arranques das paredes têm o seu, mostrado na locação e na seção do radier (o OPD monta a
    // tabela de aço de cada viewport pelas peças dos desenhos dela)
    expect(A.barras!.filter(b => !b.elemento)).toEqual([]);
    expect(A.barras!.filter(b => b.elemento === 'arranque|Arranques das paredes').length).toBeGreaterThan(0);
    expect(A.desenhos.find(d => d.id === 'radier-secao')!.elementos).toEqual(['arranque|Arranques das paredes']);
    expect(A.desenhos.find(d => d.id === 'locacao')!.elementos).toContain('arranque|Arranques das paredes');
    for (const b of A.barras!) expect(b.total).toBeCloseTo(b.quantidade * b.comprimento / 100, 9);
    expect(A.elementos!.find(e => e.id === 'viga|VP1')!.propriedades.map(p => p.chave)).toEqual(expect.arrayContaining(['b', 'h', 'inf', 'est']));
  });
  it('função dos traços: planta de fiada cortada, modulação em vista; barras com o tipo (viga: pos, neg, est; parede: long)', () => {
    const fiada = A.desenhos.find(d => d.id === 'fiada1|F1')!, mod = A.desenhos.find(d => d.id === 'modulacao|F1|P1')!;
    expect(fiada.entidades.some(e => e.camada === 'bloco' && e.funcao === 'corte')).toBe(true);
    expect(mod.entidades.some(e => e.camada === 'bloco' && e.funcao === 'vista')).toBe(true);
    expect(new Set(mod.entidades.filter(e => e.funcao === 'armadura').map(e => e.kind))).toEqual(new Set(['long', 'pos']));
    const viga = A.desenhos.find(d => d.id === 'viga|VP1')!;
    expect(new Set(viga.entidades.filter(e => e.funcao === 'armadura').map(e => e.kind))).toEqual(new Set(['pos', 'neg', 'est']));
    const corte = A.desenhos.find(d => d.id === 'escada-corte|E1')!;
    expect(new Set(corte.entidades.filter(e => e.funcao === 'armadura').map(e => e.kind))).toEqual(new Set(['pos', 'dist', 'neg', 'long']));
  });
  it('tabelas e notas: resumo do aço com o total, legenda dos blocos com cor, pinos e as notas de projeto', () => {
    const t = (id: string) => A.tabelas!.find(x => x.id === id)!;
    expect(t('resumo-aco').total![5]).toBeCloseTo(t('resumo-aco').linhas.reduce((a, l) => a + (l[5] as number), 0), 9);
    expect(t('legenda-blocos').colunas[0]!.tipo).toBe('cor');
    expect(t('pinos-dobramento').linhas.length).toBeGreaterThan(0);
    expect(A.notas!.length).toBeGreaterThan(3);
  });
  it('texto gravado: lido de volta pelo leitor do formato', () => {
    const B = lerHxfd(textoHxfd(E, M, D));
    expect(B.desenhos.map(d => d.id)).toEqual(A.desenhos.map(d => d.id));
  });
});

describe('entidades do .hxfd', () => {
  it('linha tracejada vira "oculto" com tracejado; poli com fundo vira fill + contorno; círculo cheio; texto com alinhamento e negrito', () => {
    const E = entidadesHxfd([
      {t: 'linha', c: 'concreto', x1: 0, y1: 0, x2: 10, y2: 0, tracejado: true},
      {t: 'poli', c: 'bloco', pts: [0, 0, 39, 0, 39, 14, 0, 14], fechada: true, fundo: [1, 0, 0]},
      {t: 'circulo', c: 'armadura', arm: 'long', x: 5, y: 5, r: 0.5, fundo: [0, 0, 0]},
      {t: 'texto', c: 'texto', x: 1, y: 2, h: 9, s: 'P1', al: 'centro', negrito: true, fonte: 'titulo'}
    ], 'corte');
    expect(E[0]).toMatchObject({k: 'pl', funcao: 'oculto', dash: [1.5, 0.75], camada: 'concreto'});
    expect(E[1]).toMatchObject({k: 'fill', color: '#ff0000', funcao: 'hachura'}); expect(E[2]).toMatchObject({k: 'pl', closed: true, funcao: 'corte'});
    expect(E[3]).toMatchObject({k: 'circle', fill: true, funcao: 'armadura', kind: 'long'});
    expect(E[4]).toEqual({k: 'text', p: [1, 2], s: 'P1', h: 9, align: 'center', bold: true, font: 'title', funcao: 'texto', camada: 'texto'});
  });
  it('função pela camada: cota, eixo, referência auxiliar, vão em vista; armadura sem tipo cai em long', () => {
    expect(['cota', 'eixo', 'referencia', 'vao'].map(c => funcaoDoTraco(c as never, false, 'corte'))).toEqual(['cota', 'eixo', 'auxiliar', 'vista']);
    expect(entidadesHxfd([{t: 'linha', c: 'armadura', x1: 0, y1: 0, x2: 1, y2: 0}], 'vista')[0]).toMatchObject({funcao: 'armadura', kind: 'long'});
  });
});

describe('opções de exportação', () => {
  it('modelo antigo (das pranchas): fica o que serve, sai o que era da folha, "pranchas" vira "desenhos"', () => {
    const M = normalizarModelo({empresa: 'HXF', formato: 'A3', leiaute: 'nbr', folhaPropria: {}, escalaPlanta: 75, escalaAuto: false, pranchas: {fiada1: false, ferros: true}, camadas: {texto: {nome: 'TXT', cor: 2}}});
    expect(M.empresa).toBe('HXF'); expect(M.escalaPlanta).toBe(75); expect(M.desenhos.fiada1).toBe(false); expect(M.desenhos.fiada2).toBe(true);
    expect(M.camadas.texto).toEqual({nome: 'TXT', cor: 2});
    expect(Object.keys(M)).not.toEqual(expect.arrayContaining(['formato', 'leiaute', 'folhaPropria', 'escalaAuto']));
    expect(normalizarModelo(null)).toEqual(modeloPadrao());
  });
});
