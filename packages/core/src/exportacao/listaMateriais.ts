/**
 * Lista de materiais no formato da planilha "LM" do escritório (claude/referencia-detalhamento.md):
 * - hierarquia: 1 FUNDAÇÕES → 1.1 RADIER; 2 PAVIMENTO TÉRREO → 2.1 paredes, 2.2 vigas, 2.3 escada, 2.4 lajes; 3 …;
 * - itens com a descrição de compra e até três pares quantidade/unidade;
 * - aço por bitola: metros → vergalhões de 12 m com +10% de perdas (ROUNDUP(m·1,1/12)) → kg = vergalhões·12·kg/m
 *   (massa nominal da NBR 7480, tabela KGM do core);
 * - telas soldadas: área → painéis 2,45 × 6,00 com +10% → kg (Q92 1,48 kg/m², NBR 7481);
 * - treliças: metros → peças de 6 m com +10%.
 * As colunas derivadas vão como fórmulas no .xlsx (com o valor já calculado), como na LM.
 *
 * Correções em relação à planilha de exemplo (listadas na referência): o aço das paredes segue a mesma conta dos
 * demais; graute em m³; subgrupos com o nome do próprio pavimento; quantidades de blocos sem perdas.
 *
 * Volumes e formas (nada de cálculo estrutural novo; só geometria do lançamento):
 * - radier: A·h + viga de borda b·(h_b − h)·perímetro (mesma conta do motor); forma lateral perímetro·h_b; lastro de
 *   brita de 10 cm (seção típica do radier); lona = área;
 * - vigas aéreas: b·h·(L + t), forma fundo + 2 laterais; vigas e cintas nas canaletas: b·h·comprimento, sem forma;
 *   vergas de concreto fora de canaleta com forma, dentro sem;
 * - lajes maciças: A·h, forma = A; treliçadas: capa + nervuras, A·(capa + (h − capa)·b_w/intereixo), sem forma
 *   (escoramento das vigotas);
 * - escadas: largura·(ℓ_inclinado·h + n·e·p/2); forma = fundo + espelhos + 2 laterais.
 */
import {fmt} from '../unidades';
import {CALC_VERSION} from '../versao';
import {KGM, type LinhaFerro} from '../motor/norma';
import type {ElementosFundacao} from '../motor/fundacoes';
import {nomePeca} from '../resultados/quantitativo';
import {acoDasParedes, arranquesDoTerreo, escadasParaDetalhe, type EntradaEntregaveis} from './entregaveis';
import {linhaArranqueEscada} from './escada';
import {materiaisDaParede} from './modulacao';
import type {DadosProjeto, ModeloExportacao} from './modelo';
import {quantidadesTrelicadas, vigotasDosPaineis, TELA_NEGATIVA} from './trelicadas';
import {colunaXlsx, escreverXlsx, type CelulaXlsx, type PlanilhaXlsx} from './xlsx';

/** uma quantidade da linha; f usa {0}, {1}, {2} para as quantidades da mesma linha (colunas C, E, G) */
export interface QuantLM { v: number; un: string; f?: string; casas?: number; }
export interface ItemLM { num: string; desc: string; nivel: 1 | 2 | 3; q: QuantLM[]; }

const dec = (v: number, c = 1) => v.toFixed(c).replace('.', ',');
const kgm = (phi: number) => KGM[String(phi)] ?? 0.00617 * phi * phi;
const up = (v: number) => Math.ceil(v - 1e-9);

/** aço por bitola: metros, vergalhões de 12 m (+10%) e kg */
export function itensDeAco(rows: readonly LinhaFerro[]): {desc: string; q: QuantLM[]}[] {
  const por = new Map<string, {aco: string; phi: number; m: number}>();
  for (const r of rows) { const k = r.aco + '|' + r.phi, o = por.get(k) ?? {aco: r.aco, phi: r.phi, m: 0}; o.m += r.tot; por.set(k, o); }
  return [...por.values()].filter(o => o.m > 0).sort((a, b) => a.aco.localeCompare(b.aco) || a.phi - b.phi).map(o => {
    const barras = up(o.m * 1.1 / 12), k = kgm(o.phi);
    return {
      desc: o.aco === 'CA-60' ? `BARRA DE AÇO CA-60, COMPRIMENTO 12 METROS, DIÂMETRO ${dec(o.phi)} MM` : `VERGALHÃO NERVURADO, AÇO CA-50, COMPRIMENTO 12 METROS, DIÂMETRO ${dec(o.phi)} MM`,
      q: [{v: o.m, un: 'm', casas: 2}, {v: barras, un: 'barras', f: 'ROUNDUP({0}*1.1/12,0)', casas: 0}, {v: barras * 12 * k, un: 'kg', f: `{1}*12*${k}`, casas: 2}]
    };
  });
}

/** concreto, forma e itens fixos */
const concreto = (fck: number, v: number) => ({desc: `CONCRETO USINADO OU PRODUZIDO IN-LOCO FCK MAIOR OU IGUAL A ${fmt(fck)} MPA`, q: [{v, un: 'm³', casas: 2}]});
const forma = (v: number) => ({desc: 'FORMA DE MADEIRA PARA CONCRETO ARMADO OU SIMILAR', q: [{v, un: 'm²', casas: 2}]});
const tela = (area: number) => {
  const A = TELA_NEGATIVA.painel[0] * TELA_NEGATIVA.painel[1], n = up(area * 1.1 / A);
  return {desc: `TELA ELETROSOLDADA NERVURADA, AÇO CA-60, TIPO ${TELA_NEGATIVA.nome}, DIMENSÕES DE 2,45x6,00`, q: [{v: area, un: 'm²', casas: 2}, {v: n, un: 'un', f: `ROUNDUP({0}*1.1/${A},0)`, casas: 0}, {v: n * A * TELA_NEGATIVA.kgm2, un: 'kg', f: `{1}*${A}*${TELA_NEGATIVA.kgm2}`, casas: 2}]};
};

/** descrição de compra do bloco a partir da peça da paginação */
function descricaoBloco(p: {kind: string; name: string; can: boolean; lb: boolean}, sistema: string, fbk: number | undefined): string {
  const mat = sistema === 'ceramico' ? 'BLOCO CERÂMICO ESTRUTURAL' : sistema === 'bloco' ? 'BLOCO DE CONCRETO PARA ALVENARIA ESTRUTURAL' : nomePeca({...p, L: 0}, sistema).split(' ')[0]!.toUpperCase();
  const dim = String(p.name).replace(/×/g, 'x'), alt = /x\d+x\d+$/.test(dim) ? '' : 'x19';
  const tipo = p.lb ? 'BLOCO J' : p.can ? (p.kind === 'meio' ? 'MEIA CANALETA' : 'CANALETA') : ({inteiro: 'INTEIRO', meio: 'MEIO BLOCO', especial: 'ESPECIAL (AMARRAÇÃO)', compensador: 'COMPENSADOR'} as Record<string, string>)[p.kind] ?? p.kind.toUpperCase();
  return `${mat}${fbk ? `, FBK ${fmt(fbk)} MPA` : ''}, ${dim}${alt}, ${tipo}`;
}

/** lista hierárquica (sem perdas nos blocos; aço, telas e treliças com +10% nas colunas derivadas) */
export function listaDeMateriais(E: EntradaEntregaveis): ItemLM[] {
  const S = E.S, conc = E.conc, fund = E.fund, multi = S.floors.length > 1, t = S.config.t;
  const pre = (f: {name: string}) => (multi ? f.name + ' · ' : '');
  const fckC = S.conc?.fck ?? conc?.Pc?.fck ?? 25, fckF = S.fund?.fck ?? fckC;
  const out: ItemLM[] = [];
  let n1 = 0;
  const secao = (titulo: string, subs: [string, {desc: string; q: QuantLM[]}[]][]) => {
    const cheios = subs.filter(s => s[1].length); if (!cheios.length) return;
    n1++; out.push({num: String(n1), desc: titulo, nivel: 1, q: []});
    cheios.forEach(([st, its], i) => {
      out.push({num: `${n1}.${i + 1}`, desc: st, nivel: 2, q: []});
      its.forEach((it, j) => out.push({num: `${n1}.${i + 1}.${j + 1}`, desc: it.desc, nivel: 3, q: it.q}));
    });
  };

  // linhas de ferro do concreto: pavimento e grupo pelo nome do elemento (mesmo prefixo do quadro)
  const grupo = new Map<string, {f: string; g: 'vigas' | 'escada' | 'lajes'}>();
  for (const r of conc?.slabs ?? []) if (r.p?.f) grupo.set(pre(r.p.f) + r.p.name, {f: r.p.f.id, g: 'lajes'});
  for (const v of conc?.beams ?? []) grupo.set(pre(v.floor) + v.name, {f: v.floor.id, g: 'vigas'});
  for (const c of conc?.cintas ?? []) grupo.set(pre(c.floor) + c.name, {f: c.floor.id, g: 'vigas'});
  for (const r of conc?.stairs ?? []) grupo.set(pre(r.rec.f) + r.rec.st.name, {f: r.rec.f.id, g: 'escada'});
  const daConc = (fid: string, g: string): LinhaFerro[] => (conc?.bars ?? []).filter(b => {
    const k = grupo.get(b.el); if (k) return k.f === fid && k.g === g;
    // vergas de concreto e o que mais vier: vigas do pavimento pelo prefixo
    const f = S.floors.find(x => !multi || b.el.startsWith(x.name + ' · '));
    return g === 'vigas' && f?.id === fid;
  });

  // 1 FUNDAÇÕES
  const els: Partial<ElementosFundacao> = S.fund?.els ?? {}, Fp = S.fund ?? {};
  const radier: {desc: string; q: QuantLM[]}[] = [];
  if (els.radiers?.length) {
    let vol = 0, fo = 0, A = 0;
    for (const r of els.radiers) {
      const a = Math.abs(r.x2 - r.x1), b = Math.abs(r.y2 - r.y1), h = r.h ?? Fp.radH ?? 12, per = 2 * (a + b), bb = Fp.radBb ?? 25, hb = Fp.radHb ?? 30;
      A += a * b / 1e4; vol += a * b * h / 1e6 + bb * Math.max(0, hb - h) * per / 1e6; fo += per * hb / 1e4;
    }
    radier.push(concreto(fckF, vol), forma(fo), {desc: 'BRITA Nº 3 PARA LASTRO DA BASE DO RADIER (ESPESSURA 10 CM)', q: [{v: A * 0.1, un: 'm³', casas: 2}]}, {desc: 'LONA PLÁSTICA PRETA PARA BASE DO RADIER', q: [{v: A, un: 'm²', casas: 2}]});
  }
  const outros: {desc: string; q: QuantLM[]}[] = [];
  // concreto dos blocos, sapatas, baldrames e sapatas corridas, com as mesmas contas do quadro de quantitativos do
  // motor (fundAll → quant): bloco a·b·h; sapata e baldrame pelo vol; sapata corrida pelo volC
  const volOutros = (fund?.blocks ?? []).reduce((a: number, x) => a + (x.a ?? 0) * (x.b ?? 0) * (x.h ?? 0) / 1e6, 0)
    + (fund?.sapatas ?? []).reduce((a: number, x) => a + (x.vol || 0), 0)
    + (fund?.beams ?? []).reduce((a: number, x) => a + (x.vol || 0) + (x.volC || 0), 0);
  if (volOutros > 0) outros.push(concreto(fckF, volOutros));
  // lastro de concreto magro de 5 cm sob blocos e sapatas (NBR 6122:2022, 7.7.3 e 8.5.5), calculado em fundAll
  if (fund?.lastro) outros.push({desc: 'CONCRETO MAGRO PARA LASTRO SOB BLOCOS E SAPATAS (ESPESSURA 5 CM)', q: [{v: fund.lastro * 0.05, un: 'm³', casas: 2}]});
  const acoFund = [...(fund?.bars ?? []), ...arranquesDoTerreo(E)];
  if (els.radiers?.length) radier.push(...itensDeAco(acoFund)); else outros.push(...itensDeAco(acoFund));
  secao('FUNDAÇÕES', [['RADIER', radier], ['ELEMENTOS DE FUNDAÇÃO', outros]]);

  // pavimentos
  const aco = acoDasParedes(E), escadas = escadasParaDetalhe(E), sis = String(S.config.system ?? 'bloco');
  S.floors.forEach((f, i) => {
    const R = E.pag[f.id]; if (!R) return;
    const rep = Math.max(1, f.repeat ?? 1), lv = (E.alv?.levels ?? []).filter(l => l.f?.id === f.id && l.spec);
    const fbk = lv.length ? Math.max(...lv.map(l => l.spec!.fbk ?? 0)) : undefined, fa = lv.length ? Math.max(...lv.map(l => l.spec!.fa ?? 0)) : 0, fgk = lv.length ? Math.max(...lv.map(l => l.spec!.fgk ?? 0)) : 0;
    // paredes: blocos por tipo, argamassa, graute, telas de ligação e aço
    const blocos = new Map<string, number>();
    let arg = 0, gr = 0, telas = 0;
    const rowsPar: LinhaFerro[] = [];
    for (const l of R.lines) {
      if (l.kind === 'vedacao') continue;
      for (const c of l.courses) for (const p of c.pieces) if (p.kind !== 'comp') { const d = descricaoBloco(p, sis, fbk); blocos.set(d, (blocos.get(d) ?? 0) + rep); }
      const m = materiaisDaParede(l, sis, S.config.joint ?? 1); arg += m.argamassaM3 * rep; gr += m.grauteM3 * rep; telas += (l.telas ?? 0) * rep;
      rowsPar.push(...(aco.get(f.id + '|' + l.key)?.linhas ?? []));
    }
    const paredes: {desc: string; q: QuantLM[]}[] = [
      ...[...blocos.entries()].sort((a, b) => b[1] - a[1]).map(([desc, v]) => ({desc, q: [{v, un: 'un', casas: 0}]})),
      ...(arg > 0 ? [{desc: `ARGAMASSA DE ASSENTAMENTO${fa ? ` FA ≥ ${fmt(fa)} MPA` : ''}`, q: [{v: arg, un: 'm³', casas: 2}]}] : []),
      ...(gr > 0 ? [{desc: `GRAUTE ESTRUTURAL${fgk ? ` FGK ≥ ${fmt(fgk)} MPA` : ''}`, q: [{v: gr, un: 'm³', casas: 2}]}] : []),
      ...(telas > 0 ? [{desc: 'TELA SOLDADA GALVANIZADA PARA ALVENARIA 12x50 (LIGAÇÃO DE PAREDES)', q: [{v: telas, un: 'un', casas: 0}]}] : []),
      ...itensDeAco(rowsPar)
    ];
    // vigas e cintas de concreto
    let vv = 0, vf = 0;
    for (const v of (conc?.beams ?? []).filter(v => v.floor?.id === f.id)) { const L = v.spec.L + t; vv += v.spec.b * v.spec.h * L / 1e6 * rep; vf += (2 * v.spec.h + v.spec.b) * L / 1e4 * rep; }
    for (const c of (conc?.cintas ?? []).filter(c => c.floor?.id === f.id)) vv += (c.vol ?? 0) * rep;
    for (const v of (conc?.vergas ?? []).filter(v => v.floor?.id === f.id && !v.viaViga)) { const L = v.v.o.w + 2 * S.config.apoio; vv += v.spec.b * v.spec.h * L / 1e6 * rep; if (!v.canaleta) vf += (2 * v.spec.h + v.spec.b) * L / 1e4 * rep; }
    const vigas = [...(vv > 0 ? [concreto(fckC, vv)] : []), ...(vf > 0 ? [forma(vf)] : []), ...itensDeAco(daConc(f.id, 'vigas'))];
    // escadas
    let ev = 0, ef = 0;
    const escF = escadas.filter(x => (conc?.stairs ?? []).some(r => r.rec.f.id === f.id && r.rec.st.name === x.g.nome && (!multi || x.g.el.startsWith(f.name + ' · '))));
    for (const {g} of escF) { const Lin = g.Lh / g.cosA, sec = Lin * g.h + g.n * g.espelho * g.piso / 2; ev += g.largura * sec / 1e6 * rep; ef += (g.largura * Lin + g.n * g.espelho * g.largura + 2 * sec) / 1e4 * rep; }
    const escada = [...(ev > 0 ? [concreto(fckC, ev), forma(ef)] : []), ...itensDeAco([...daConc(f.id, 'escada'), ...escF.flatMap(x => (x.arr ? [linhaArranqueEscada(x.g, x.arr)] : []))])];
    // lajes
    const lajesF = (conc?.slabs ?? []).filter(r => r.p?.f?.id === f.id && r.dirs), lajes: {desc: string; q: QuantLM[]}[] = [];
    let mv = 0, mf = 0;
    for (const r of lajesF.filter(r => r.tipo === 'macica')) { const A = r.p.Lx * r.p.Ly / 1e4; mv += A * r.h / 100 * rep; mf += A * rep; }
    const qt = quantidadesTrelicadas(vigotasDosPaineis(lajesF, pre(f), conc?.bars ?? []), lajesF);
    for (const a of qt.area) lajes.push({desc: `ÁREA DE LAJE TRELIÇADA ${a.tipo.toUpperCase()} H${fmt(a.h)}`, q: [{v: a.A * rep, un: 'm²', casas: 2}]});
    for (const e of qt.enchimento) lajes.push({desc: `ENCHIMENTO ${e.tipo} ${e.dim}`, q: [{v: e.n * rep, un: 'un', casas: 0}]});
    for (const tr of qt.trelicas) lajes.push({desc: `TRELIÇA H${fmt(tr.h)} ${tr.nome.replace(' ', '')} 6 M`, q: [{v: tr.m * rep, un: 'm', casas: 2}, {v: up(tr.m * rep * 1.1 / 6), un: 'treliças', f: 'ROUNDUP({0}*1.1/6,0)', casas: 0}]});
    if (qt.telas > 0) lajes.push(tela(qt.telas * rep));
    const vt = qt.area.reduce((s, a) => s + a.A * (a.capa + (a.h - a.capa) * a.bw / a.ie) / 100, 0) * rep;
    if (mv + vt > 0) lajes.push(concreto(fckC, mv + vt));
    if (mf > 0) lajes.push(forma(mf));
    lajes.push(...itensDeAco(daConc(f.id, 'lajes')));
    const nome = `PAVIMENTO ${String(f.name).toUpperCase()}${rep > 1 ? ` (${rep} VEZES)` : ''}`;
    secao(i === 0 && !/t[ée]rreo/i.test(f.name) ? nome : nome, [
      [`PAREDES DE ALVENARIA ESTRUTURAL - ${String(f.name).toUpperCase()}`, paredes], [`VIGAS DE CONCRETO - ${String(f.name).toUpperCase()}`, vigas],
      [`ESCADA - ${String(f.name).toUpperCase()}`, escada], [`LAJES - ${String(f.name).toUpperCase()}`, lajes]
    ]);
  });
  return out;
}

/** planilha "FOLHAS" no leiaute da LM: cabeçalho do projeto repetido na impressão, colunas item | descrição | 3 × (quant., unid.) */
export function planilhaListaMateriais(itens: readonly ItemLM[], D: DadosProjeto, M: Pick<ModeloExportacao, 'empresa' | 'responsavel' | 'registro'>): PlanilhaXlsx {
  const L: (CelulaXlsx | null)[][] = [];
  const cab = (r: string, v: string) => L.push([{v: r, e: 'rotulo'}, {v, e: 'texto'}]);
  L.push([{v: M.empresa || 'PROJETO ESTRUTURAL', e: 'titulo'}, null, {v: 'LISTA DE MATERIAIS', e: 'tituloDir'}]);
  cab('PROJETO:', D.obra || '—'); cab('LOCAL:', D.endereco || '—'); cab('CLIENTE:', D.cliente || '—');
  cab('PROJETISTA:', [M.responsavel, M.registro].filter(Boolean).join(' - ') || '—');
  L.push([{v: 'REVISÃO:', e: 'rotulo'}, {v: `${D.revisao || '0'}${D.data ? ` - ${D.data}` : ''}`, e: 'texto'}]);
  L.push([]);
  L.push(['ITEM Nº', 'DESCRIÇÃO', 'QUANT.', 'UNID.', 'QUANT.', 'UNID.', 'QUANT.', 'UNID.'].map(v => ({v, e: 'cabecalho' as const})));
  const topo = L.length;
  for (const it of itens) {
    const row = L.length + 1;
    if (it.nivel < 3) { const e = it.nivel === 1 ? 'secao' : 'subsecao'; L.push([{v: it.num, e}, {v: it.desc, e}, ...Array.from({length: 6}, () => ({v: null, e} as CelulaXlsx))]); continue; }
    const cel: (CelulaXlsx | null)[] = [{v: it.num, e: 'normal'}, {v: it.desc, e: 'descricao'}];
    for (let k = 0; k < 3; k++) {
      const q = it.q[k];
      if (!q) { cel.push({v: null, e: 'normal'}, {v: null, e: 'normal'}); continue; }
      const f = q.f?.replace(/\{(\d)\}/g, (_, j) => `${colunaXlsx(2 + 2 * +j)}${row}`);
      cel.push({v: q.casas === 0 ? Math.round(q.v) : +q.v.toFixed(6), f, e: q.casas === 0 ? 'num0' : q.casas === 1 ? 'num1' : 'num2'}, {v: q.un, e: 'unidade'});
    }
    L.push(cel);
  }
  return {nome: 'FOLHAS', linhas: L, larguras: [12, 56, 10, 7, 10, 8, 10, 7], mesclar: ['A1:B1', 'C1:H1', ...[2, 3, 4, 5, 6].map(r => `B${r}:H${r}`)], titulosImpressao: [1, topo], rodape: `${D.obra ? D.obra + ' - ' : ''}HXF Alvenaria ${CALC_VERSION}`};
}

/** arquivo .xlsx da lista de materiais */
export const xlsxListaMateriais = (E: EntradaEntregaveis, D: DadosProjeto, M: Pick<ModeloExportacao, 'empresa' | 'responsavel' | 'registro'>): Uint8Array =>
  escreverXlsx([planilhaListaMateriais(listaDeMateriais(E), D, M)]);
