/**
 * Arquivo .hxfd (formato HXF Desenhos, packages/formato/FORMATO.md) do projeto, para o HXF_OPD montar as pranchas
 * sem reconhecer os desenhos (decisão do dono de 22/11/2026):
 *  - desenhos com as entidades na geometria neutra do HXF_CAD/OPD, cada traço com a função de plotagem e, nas
 *    barras, o tipo de armadura;
 *  - pavimentos, elementos com as propriedades, barras do quadro de ferros (sem perdas, com as repetições do
 *    pavimento tipo), tabelas prontas (resumo do aço, treliças, telas, concreto e forma, quantitativo de alvenaria,
 *    legenda dos blocos, pinos de dobramento), notas de projeto e a situação (pendências que impedem a emissão).
 * Coordenadas em cm de obra, y para cima; textos com o corpo da fonte em cm para a escala recomendada (§2).
 */
import {FORMATO_HXFD, VERSAO_HXFD, gravarHxfd, type ArquivoHxfd, type Barra, type Elemento, type Entidade, type Funcao, type Propriedade, type Tabela, type DesenhoHxfd} from '@hxf/formato';
import {fmt} from '../unidades';
import {CALC_VERSION} from '../versao';
import {quantitativoAlvenaria} from '../resultados/quantitativo';
import {ARRANQUES, arranquesDoTerreo, basesDosPavimentos, barrasDoProjeto, desenhosDoProjeto, elementoId, escadasParaDetalhe, patamaresParaDetalhe, type DesenhoDoProjeto, type EntradaEntregaveis} from './entregaveis';
import {concretoEForma, resumoComPerdas, vigasParaDetalhe} from './estrutura';
import {quantidadeTelas, telasNegativas, TELA_NEGATIVA} from './trelicadas';
import {legendaBlocos, notasDeProjeto, tabelaPinos} from './notas';
import type {CamadaId, Cor, Primitiva} from './desenho';
import type {DadosProjeto, ModeloExportacao} from './modelo';

const hex = (c: Cor): string => '#' + c.map(v => Math.round(Math.max(0, Math.min(1, v)) * 255).toString(16).padStart(2, '0')).join('');
const PT_MM = 25.4 / 72;
/** tracejado padrão (mm de papel) */
const TRACEJADO: [number, number] = [1.5, 0.75];
const ALINHA = {esq: 'left', centro: 'center', dir: 'right'} as const;

/**
 * Função de plotagem de um traço (FORMATO.md §6.2): armadura pelo tipo; tracejado é "oculto"; cotas, eixos e
 * referências pela camada; alvenaria, concreto e fundação com o contorno do desenho (cortado nas plantas de fiada e
 * nas seções, em vista no resto).
 */
export function funcaoDoTraco(c: CamadaId, tracejado: boolean, contorno: 'corte' | 'vista'): Funcao {
  if (c === 'armadura') return 'armadura';
  if (tracejado) return 'oculto';
  if (c === 'cota') return 'cota';
  if (c === 'eixo') return 'eixo';
  if (c === 'referencia' || c === 'texto') return 'auxiliar';
  if (c === 'vao') return 'vista';
  return contorno;
}

/** primitivas do desenho em entidades do .hxfd */
export function entidadesHxfd(prims: readonly Primitiva[], contorno: 'corte' | 'vista'): Entidade[] {
  const out: Entidade[] = [];
  const pares = (v: readonly number[]): [number, number][] => { const r: [number, number][] = []; for (let i = 0; i + 1 < v.length; i += 2) r.push([v[i]!, v[i + 1]!]); return r; };
  for (const q of prims) {
    const sem = {camada: q.c, ...(q.c === 'armadura' ? {kind: q.arm ?? 'long'} : {})};
    if (q.t === 'texto') {
      out.push({k: 'text', p: [q.x, q.y], s: q.s.replace(/[\r\n]+/g, ' '), h: q.h, ...(q.al && q.al !== 'esq' ? {align: ALINHA[q.al]} : {}), ...(q.rot ? {rot: q.rot} : {}),
        ...(q.negrito ? {bold: true} : {}), ...(q.fonte === 'titulo' ? {font: 'title' as const} : {}), ...(q.cor ? {color: hex(q.cor)} : {}), funcao: 'texto', ...sem});
      continue;
    }
    const tracejado = q.t === 'linha' && !!q.tracejado, funcao = funcaoDoTraco(q.c, tracejado, contorno);
    const tr = {...(tracejado ? {dash: TRACEJADO} : {}), ...(q.t !== 'circulo' && q.espessura != null ? {w: Math.round(q.espessura * PT_MM * 100) / 100} : {})};
    if (q.t === 'linha') out.push({k: 'pl', pts: [[q.x1, q.y1], [q.x2, q.y2]], ...tr, ...(q.cor ? {color: hex(q.cor)} : {}), funcao, ...sem});
    else if (q.t === 'poli') {
      const pts = pares(q.pts);
      if (q.fundo && pts.length >= 3) out.push({k: 'fill', pts, ...(q.aneis?.length ? {rings: q.aneis.map(pares).filter(r => r.length >= 3)} : {}), color: hex(q.fundo), funcao: q.c === 'armadura' ? 'armadura' : 'hachura', ...sem});
      if (!(q.fundo && q.semContorno) && pts.length >= 2) out.push({k: 'pl', pts, ...(q.fechada ? {closed: true} : {}), ...tr, funcao, ...sem});
    } else out.push({k: 'circle', c: [q.x, q.y], r: q.r, ...(q.fundo ? {fill: true, color: hex(q.fundo)} : {}), funcao, ...sem});
  }
  return out;
}

/** contorno de um desenho: cortado nas plantas das fiadas, nos cortes e nas seções; em vista no resto */
const contornoDe = (d: Pick<DesenhoDoProjeto, 'familia' | 'tipo'>): 'corte' | 'vista' => (d.tipo === 'secao' || d.tipo === 'corte' || (d.tipo === 'planta' && d.familia === 'Paredes') ? 'corte' : 'vista');

const P = (chave: string, rotulo: string, valor: number | string | boolean | null | undefined, unidade?: string): Propriedade[] =>
  valor === null || valor === undefined || (typeof valor === 'number' && !Number.isFinite(valor)) || valor === '' ? [] : [{chave, rotulo, valor: typeof valor === 'number' ? Math.round(valor * 100) / 100 : valor, ...(unidade ? {unidade} : {})}];
const barra = (b: {n: number; d: number} | null | undefined) => (b ? `${b.n}Ø${fmt(b.d, 1)}` : null);

/** elementos do projeto com as propriedades (paredes, lajes, vigas, escadas, patamares e fundação) */
export function elementosDoProjeto(E: EntradaEntregaveis): Elemento[] {
  const out: Elemento[] = [], multi = E.S.floors.length > 1, pre = (f: {name: string}) => (multi ? f.name + ' · ' : '');
  const vistos = new Set<string>();
  const add = (tipo: string, nomeNoQuadro: string, nome: string, pavimento: string | null, propriedades: Propriedade[]) => {
    const id = elementoId(tipo, nomeNoQuadro); if (vistos.has(id)) return; vistos.add(id);
    out.push({id, tipo, nome, pavimento, propriedades});
  };
  const fbk = (fid: string) => Math.max(0, ...(E.alv?.levels ?? []).filter(L => L.f?.id === fid && L.spec).map(L => L.spec!.fbk ?? 0));
  for (const f of E.S.floors) {
    const R = E.pag[f.id]; if (!R) continue;
    for (const l of R.lines) add('parede', pre(f) + l.label, l.label, f.id, [
      ...P('tipo', 'Tipo', l.kind === 'vedacao' ? 'vedação' : 'estrutural'), ...P('comprimento', 'Comprimento (eixo)', l.L, 'cm'), ...P('espessura', 'Espessura', l.t, 'cm'),
      ...P('respaldo', 'Respaldo', l.top, 'cm'), ...P('fiadas', 'Fiadas', l.nC), ...P('aberturas', 'Aberturas', l.ops.length), ...P('graute', 'Pontos de graute', l.pts.length),
      ...(l.kind === 'vedacao' ? [] : P('fbk', 'f_bk do pavimento', fbk(f.id) || null, 'MPa'))]);
  }
  for (const r of E.conc?.slabs ?? []) {
    const f = r.p?.f; if (!f) continue;
    const dirs = r.dirs ?? [];
    add('laje', pre(f) + r.p.name, r.p.name, f.id, [
      ...P('tipo', 'Tipo', r.tipo), ...P('h', 'Espessura', r.h, 'cm'), ...P('lx', 'Vão x', r.p.Lx, 'cm'), ...P('ly', 'Vão y', r.p.Ly, 'cm'),
      ...dirs.flatMap(d => [...P(`pos-${d.dd}`, `${d.dist ? 'Distribuição' : 'Positiva'} ${d.dd}`, d.mp?.txt), ...P(`neg-${d.dd}`, `Negativa ${d.dd}`, d.mn?.txt), ...P(`trel-${d.dd}`, `Treliça ${d.dd}`, d.tr?.nome)]),
      ...P('atende', 'Atende às verificações', r.checks.every(c => c.ok))]);
  }
  const bases = basesDosPavimentos(E), baldrames = new Set(((E.S.fund?.els?.baldrames ?? []) as {name: string}[]).map(b => b.name));
  const pavDe = (el: string) => (multi ? E.S.floors.find(f => el.startsWith(f.name + ' · '))?.id ?? null : E.S.floors[0]?.id ?? null);
  const semPav = (el: string) => (multi ? el.replace(/^.*? · /, '') : el);
  for (const V of vigasParaDetalhe(E.S, E.conc, E.fund ?? null, bases)) {
    const bal = baldrames.has(V.el);
    add(bal ? 'baldrame' : 'viga', V.el, semPav(V.el), bal ? null : pavDe(V.el), [
      ...P('b', 'Largura', V.b, 'cm'), ...P('h', 'Altura', V.h, 'cm'), ...P('L', 'Comprimento', V.L, 'cm'), ...P('cob', 'Cobrimento', V.c, 'cm'),
      ...P('inf', 'Armadura inferior', barra(V.inf)), ...P('sup', 'Armadura superior', barra(V.sup)), ...P('est', 'Estribos', V.est ? `Ø${fmt(V.est.d, 1)} c/${fmt(V.est.s, 0)}` : null),
      ...P('pele', 'Armadura de pele', barra(V.pele)), ...P('topo', 'Nível do topo', V.topo, 'cm')]);
  }
  for (const {g} of escadasParaDetalhe(E)) add('escada', g.el, semPav(g.el), pavDe(g.el), [
    ...P('degraus', 'Degraus', g.n), ...P('espelho', 'Espelho', g.espelho, 'cm'), ...P('piso', 'Piso', g.piso, 'cm'), ...P('h', 'Espessura', g.h, 'cm'), ...P('largura', 'Largura', g.largura, 'cm'),
    ...P('base', 'Nível da base', g.base, 'cm'), ...P('topo', 'Nível do topo', g.top, 'cm')]);
  for (const Pt of patamaresParaDetalhe(E, bases)) add('patamar', Pt.el, semPav(Pt.el), pavDe(Pt.el), [
    ...P('lx', 'Dimensão x', Math.abs(Pt.r.x2 - Pt.r.x1), 'cm'), ...P('ly', 'Dimensão y', Math.abs(Pt.r.y2 - Pt.r.y1), 'cm')]);
  const els = E.S.fund?.els, dim = (x: {x1?: number; y1?: number; x2?: number; y2?: number}) => [...P('lx', 'Dimensão x', x.x1 != null && x.x2 != null ? Math.abs(x.x2 - x.x1) : null, 'cm'), ...P('ly', 'Dimensão y', x.y1 != null && x.y2 != null ? Math.abs(x.y2 - x.y1) : null, 'cm')];
  for (const r of (els?.radiers ?? []) as {id: string; name: string; h?: number; x1: number; y1: number; x2: number; y2: number}[]) {
    const R = (E.fund?.radiers ?? []).find(q => q.el?.id === r.id);
    add('radier', r.name, r.name, null, [...dim(r), ...P('h', 'Espessura', R?.h ?? r.h, 'cm'), ...P('atende', 'Atende às verificações', R ? R.ok !== false && (R.checks ?? []).every(c => c.ok) : null)]);
  }
  // esperas das paredes do térreo, ancoradas na fundação: um elemento para as linhas delas no quadro de ferros
  const arr = arranquesDoTerreo(E);
  if (arr.length) add('arranque', ARRANQUES, ARRANQUES, null, [...P('barras', 'Barras', arr.reduce((a, r) => a + r.n, 0)), ...P('bitolas', 'Bitolas', [...new Set(arr.map(r => `Ø${fmt(r.phi, 1)}`))].join(', '))]);
  for (const [k, tipo] of [['blocos', 'bloco'], ['sapatas', 'sapata'], ['baldrames', 'baldrame']] as const)
    for (const x of (els?.[k] ?? []) as {name: string; x1?: number; y1?: number; x2?: number; y2?: number}[]) add(tipo, x.name, x.name, null, dim(x));
  return out;
}

/** elemento de uma linha do quadro de ferros: pelo nome ("V1"), sem o complemento entre parênteses ("R1 (viga de borda)") */
function elementoDaBarra(el: string, ids: ReadonlyMap<string, string>): string | null {
  return ids.get(el) ?? ids.get(el.replace(/\s*\(.*\)\s*$/, '')) ?? null;
}

/** tabelas prontas do projeto (FORMATO.md §9) */
export function tabelasDoProjeto(E: EntradaEntregaveis): Tabela[] {
  const out: Tabela[] = [], rows = barrasDoProjeto(E);
  if (rows.length) {
    const resumo = resumoComPerdas(rows), tot = resumo.reduce((a, r) => a + r.kg, 0);
    out.push({id: 'resumo-aco', titulo: 'Resumo do aço (+10% de perdas, barras de 12 m)', pavimento: null,
      colunas: [{titulo: 'Aço', tipo: 'texto'}, {titulo: 'Ø', unidade: 'mm', tipo: 'numero', casas: 1}, {titulo: 'Comprimento', unidade: 'm', tipo: 'numero', casas: 1}, {titulo: 'Com +10%', unidade: 'm', tipo: 'numero', casas: 1}, {titulo: 'Barras de 12 m', tipo: 'numero', casas: 0}, {titulo: 'Peso', unidade: 'kg', tipo: 'numero', casas: 1}],
      linhas: resumo.map(r => [r.aco, r.phi, r.m, r.mPerda, r.barras, r.kg]), total: ['Total', null, null, null, resumo.reduce((a, r) => a + r.barras, 0), tot]});
  }
  const tm = new Map<string, number>();
  for (const t of E.conc?.trel ?? []) tm.set(t.nome, (tm.get(t.nome) ?? 0) + t.m);
  if (tm.size) out.push({id: 'trelicas', titulo: 'Treliças (+10%, peças de 6 m)', pavimento: null, colunas: [{titulo: 'Treliça', tipo: 'texto'}, {titulo: 'Comprimento', unidade: 'm', tipo: 'numero', casas: 1}, {titulo: 'Peças de 6 m', tipo: 'numero', casas: 0}],
    linhas: [...tm.entries()].map(([n, m]) => [n, m, Math.ceil(m * 1.1 / 6 - 1e-9)])});
  const telasA = E.S.floors.reduce((a, f) => a + telasNegativas((E.conc?.slabs ?? []).filter(r => r.p?.f?.id === f.id)).reduce((s, t) => s + t.area, 0) * (f.repeat ?? 1), 0);
  if (telasA > 0) { const q = quantidadeTelas(telasA); out.push({id: 'telas', titulo: 'Telas soldadas (+10%, painéis 2,45 × 6,00 m)', pavimento: null, colunas: [{titulo: 'Tela', tipo: 'texto'}, {titulo: 'Área', unidade: 'm²', tipo: 'numero', casas: 2}, {titulo: 'Painéis', tipo: 'numero', casas: 0}, {titulo: 'Peso', unidade: 'kg', tipo: 'numero', casas: 1}], linhas: [[TELA_NEGATIVA.nome, telasA, q.paineis, q.kg]]}); }
  const cf = concretoEForma(E.conc, E.S.config.t);
  if (cf.length) out.push({id: 'concreto-forma', titulo: 'Concreto e forma', pavimento: null, colunas: [{titulo: 'Elemento', tipo: 'texto'}, {titulo: 'Concreto', unidade: 'm³', tipo: 'numero', casas: 2}, {titulo: 'Forma', unidade: 'm²', tipo: 'numero', casas: 2}], linhas: cf.map(x => [x.item, x.concreto, x.forma])});
  const Q = quantitativoAlvenaria(E.S as Parameters<typeof quantitativoAlvenaria>[0], E.pag);
  if (Q.nomes.length) {
    out.push({id: 'alvenaria-pecas', titulo: 'Alvenaria: peças (sem perdas)', pavimento: null, colunas: [{titulo: 'Peça', tipo: 'texto'}, {titulo: 'Quantidade', tipo: 'numero', casas: 0}], linhas: Q.nomes.map(k => [k, Q.totais[k] ?? 0]), total: ['Total de peças', Q.total]});
    out.push({id: 'alvenaria-graute-aco', titulo: 'Graute, aço e telas da alvenaria', pavimento: null, colunas: [{titulo: 'Item', tipo: 'texto'}, {titulo: 'Quantidade', tipo: 'numero', casas: 1}, {titulo: 'Unidade', tipo: 'texto'}],
      linhas: [['Graute nos furos', Q.grauteL, 'L'], ['Armadura vertical', Q.acoM, 'm'], ['Telas de ligação', Q.telas, 'un'], ['Área de alvenaria', Q.areaM2, 'm²']]});
  }
  if (E.aco?.length) out.push({id: 'aco-concreto-fundacao', titulo: 'Aço do concreto e da fundação (sem perdas)', pavimento: null, colunas: [{titulo: 'Aço', tipo: 'texto'}, {titulo: 'Ø', unidade: 'mm', tipo: 'numero', casas: 1}, {titulo: 'Comprimento', unidade: 'm', tipo: 'numero', casas: 1}, {titulo: 'Peso', unidade: 'kg', tipo: 'numero', casas: 1}],
    linhas: E.aco.map(r => [r.aco, r.phi, r.m, r.kg]), total: ['Total', null, null, E.aco.reduce((a, r) => a + r.kg, 0)]});
  const leg = legendaBlocos(E.S.config);
  if (leg.length) out.push({id: 'legenda-blocos', titulo: 'Legenda dos blocos', pavimento: null, colunas: [{titulo: 'Cor', tipo: 'cor'}, {titulo: 'Peça', tipo: 'texto'}], linhas: leg.map(x => [hex(x.cor), x.nome])});
  const pinos = tabelaPinos();
  out.push({id: 'pinos-dobramento', titulo: 'Pinos de dobramento (NBR 6118, Tabelas 9.1 e 9.2)', pavimento: null, colunas: pinos[0]!.map(t => ({titulo: t, tipo: 'texto' as const})), linhas: pinos.slice(1)});
  return out;
}

export interface OpcoesHxfd {
  gerador?: {programa: string; versao: string};
  /** pendências que impedem a emissão final (o OPD marca as pranchas como PRELIMINAR) */
  pendencias?: string[];
  criado?: Date;
}

/** arquivo .hxfd do projeto (objeto); gravar com gravarHxfd ou textoHxfd */
export function arquivoHxfd(E: EntradaEntregaveis, M: ModeloExportacao, D: DadosProjeto, o: OpcoesHxfd = {}): ArquivoHxfd {
  const elementos = elementosDoProjeto(E), ids = new Map(elementos.map(e => [e.id.slice(e.id.indexOf('|') + 1), e.id]));
  const existe = new Set(elementos.map(e => e.id)), bases = basesDosPavimentos(E);
  const desenhos: DesenhoHxfd[] = desenhosDoProjeto(E, M).map(d => ({
    id: d.chave, titulo: d.desenho.titulo, familia: d.familia, tipo: d.tipo, pavimento: d.pavimento, grupo: d.grupo, escala: d.escala,
    limites: d.desenho.limites, elementos: d.elementos.filter(x => existe.has(x)), entidades: entidadesHxfd(d.desenho.prims, contornoDe(d))
  }));
  const barras: Barra[] = barrasDoProjeto(E).map(r => ({elemento: elementoDaBarra(r.el, ids), nomeElemento: r.el, posicao: String(r.pos), aco: r.aco, diametro: r.phi, quantidade: r.n, comprimento: r.comp, total: Math.round(r.n * r.comp) / 100, ...(r.obs ? {obs: r.obs} : {})}));
  const pend = o.pendencias ?? [];
  const projeto = Object.fromEntries(Object.entries({nome: D.obra, cliente: D.cliente, endereco: D.endereco, revisao: D.revisao, data: D.data, empresa: M.empresa, responsavel: M.responsavel, registro: M.registro, contato: M.contato ?? ''}).filter(([, v]) => v)) as ArquivoHxfd['projeto'];
  return {
    formato: FORMATO_HXFD, versao: VERSAO_HXFD,
    gerador: {...(o.gerador ?? {programa: 'HXF Alvenaria', versao: CALC_VERSION}), calculo: CALC_VERSION, disciplina: 'alvenaria-estrutural'},
    criado: (o.criado ?? new Date()).toISOString(), projeto,
    situacao: {preliminar: D.preliminar || pend.length > 0, pendencias: pend},
    pavimentos: E.S.floors.map((f, i) => ({id: f.id, nome: f.name, ordem: i, repeticoes: Math.max(1, Math.round(f.repeat ?? 1)), ...(Number.isFinite(bases[f.id]) ? {cota: bases[f.id]!} : {})})),
    desenhos, elementos, barras, tabelas: tabelasDoProjeto(E), notas: notasDeProjeto(E.S, E.alv ?? null, M.notas ?? '')
  };
}

/** texto do arquivo .hxfd */
export const textoHxfd = (E: EntradaEntregaveis, M: ModeloExportacao, D: DadosProjeto, o?: OpcoesHxfd): string => gravarHxfd(arquivoHxfd(E, M, D, o));
