/**
 * Conjunto de pranchas do projeto a partir do modelo de exportação: plantas da 1ª fiada (marcação) e da 2ª fiada
 * por pavimento, elevações das paredes, locação da fundação, formas e armação das lajes por pavimento, armação das
 * vigas, quadro de ferros e quantitativo de materiais.
 */
import {fmt} from '../unidades';
import {steelSummary, type LinhaFerro} from '../motor/norma';
import {decimais, desenhoArmacaoLajes, desenhoFormas, desenhoViga, linhasQuadroFerros, vigasParaDetalhe} from './estrutura';
import type {ResultadoPaginacao} from '../motor/paginacao';
import {quantitativoAlvenaria} from '../resultados/quantitativo';
import {desenhoFiada, desenhoElevacao, desenhoFundacao, type Desenho, type Primitiva} from './desenho';
import {distribuir, distribuirItens, papelDaPrancha, tabelaPapel, tabelasEmFolhas, areaUtil, tituloDaVista, type ModeloExportacao, type DadosProjeto, type Prancha} from './prancha';
import {legendaBlocos, notasDeProjeto, tabelaPinos} from './notas';

export interface EntradaEntregaveis {
  S: {config: {system?: string; bh: number; cola?: number; t: number; apoio: number; espelho?: number}; floors: {id: string; name: string; repeat?: number; stairs?: any[]}[]; fund?: {els?: any; [k: string]: unknown}};
  /** resultado de concAll (pode faltar) */ conc?: any;
  /** resultado de calcStructure (para as notas: f_bk, f_a e f_gk adotados) */ alv?: any;
  pag: Record<string, ResultadoPaginacao>;
  /** resultado de fundAll (pode faltar) */ fund?: any;
  /** resumos de aço do concreto e da fundação (steelSummary) */ aco?: {aco: string; phi: number; m: number; kg: number}[];
}

/** desenhos de cada grupo de prancha, na ordem de emissão */
export function desenhosDoProjeto(E: EntradaEntregaveis, M: ModeloExportacao): {grupo: string; escala: number; desenhos: Desenho[]}[] {
  const out: {grupo: string; escala: number; desenhos: Desenho[]}[] = [];
  const multi = E.S.floors.length > 1, nome = (f: {name: string}) => (multi ? ` · ${f.name}` : '');
  for (const f of E.S.floors) {
    const R = E.pag[f.id]; if (!R || !R.lines.length) continue;
    if (M.pranchas.fiada1) out.push({grupo: `Planta da 1ª fiada (marcação)${nome(f)}`, escala: M.escalaPlanta, desenhos: [desenhoFiada(R, 0, `Planta da 1ª fiada${nome(f)}`, M.medidas)]});
    if (M.pranchas.fiada2 && R.maxC > 1) out.push({grupo: `Planta da 2ª fiada${nome(f)}`, escala: M.escalaPlanta, desenhos: [desenhoFiada(R, 1, `Planta da 2ª fiada${nome(f)}`, M.medidas)]});
  }
  if (M.pranchas.elevacoes) for (const f of E.S.floors) {
    const R = E.pag[f.id]; if (!R || !R.lines.length) continue;
    out.push({grupo: `Elevações das paredes${nome(f)}`, escala: M.escalaElevacao, desenhos: R.lines.map(l => desenhoElevacao(l, R.ch, E.S.config.bh, M.medidas))});
  }
  const els = E.S.fund?.els, f0 = E.S.floors[0], R0 = f0 ? E.pag[f0.id] : undefined;
  if (M.pranchas.fundacao && R0 && els && [els.blocos, els.sapatas, els.baldrames, els.radiers].some((a: unknown[] | undefined) => a?.length))
    out.push({grupo: 'Locação da fundação', escala: M.escalaPlanta, desenhos: [desenhoFundacao(R0, {blocos: [], sapatas: [], baldrames: [], radiers: [], ...els}, E.fund ?? null, E.S.fund)]});
  const conc = E.conc, multi2 = multi, pre = (f: {name: string}) => (multi2 ? f.name + ' · ' : '');
  if (M.pranchas.formas) for (const f of E.S.floors) {
    const R = E.pag[f.id]; if (!R || (!R.slabs.length && !R.beams.length && !R.pillars.length && !f.stairs?.length)) continue;
    out.push({grupo: `Planta de formas${nome(f)}`, escala: M.escalaPlanta, desenhos: [desenhoFormas(R, f, `Planta de formas${nome(f)}`, E.S.config)]});
  }
  if (M.pranchas.armacao && conc) {
    for (const f of E.S.floors) {
      const R = E.pag[f.id], lajes = (conc.slabs ?? []).filter((r: any) => r.p?.f?.id === f.id && r.dirs);
      if (R && lajes.length) out.push({grupo: `Armação das lajes${nome(f)}`, escala: M.escalaPlanta, desenhos: [desenhoArmacaoLajes(R, lajes, conc.bars ?? [], pre(f), `Armação das lajes${nome(f)}`)]});
    }
    const rows = barrasDoProjeto(E), vigas = vigasParaDetalhe(E.S, conc, E.fund ?? null);
    if (vigas.length) out.push({grupo: 'Armação das vigas', escala: M.escalaElevacao, desenhos: vigas.map(v => desenhoViga(v, rows))});
  }
  return out;
}

/** linhas do quadro de ferros do concreto e da fundação */
export const barrasDoProjeto = (E: Pick<EntradaEntregaveis, 'conc' | 'fund'>): LinhaFerro[] => [...(E.conc?.bars ?? []), ...(E.fund?.bars ?? [])];

/** pranchas numeradas (folha n de N), com carimbo, títulos das vistas e tabelas */
export function gerarPranchas(E: EntradaEntregaveis, M: ModeloExportacao, D: DadosProjeto): Prancha[] {
  const base: Omit<Prancha, 'folha' | 'total' | 'papel'>[] = [];
  const grupos = desenhosDoProjeto(E, M);
  if ((M.leiaute ?? 'nbr') === 'coluna') {
    // padrão do escritório: os grupos seguem um atrás do outro e dividem a folha (ex.: 1ª e 2ª fiadas e formas
    // do mesmo pavimento numa A1); o conteúdo da folha lista os grupos que estão nela
    const grupoDe = new Map<Desenho, string>();
    const itens = grupos.flatMap(g => g.desenhos.map(desenho => { grupoDe.set(desenho, g.grupo); return {desenho, escala: g.escala}; }));
    for (const fl of distribuirItens(itens, M)) {
      const nomes = [...new Set(fl.vistas.map(v => grupoDe.get(v.desenho)!))];
      const mi = nomes.map((n, i) => (i ? n.charAt(0).toLowerCase() + n.slice(1) : n));
      const titulo = mi.length === 1 ? mi[0]! : `${mi.slice(0, -1).join(', ')} e ${mi[mi.length - 1]}`;
      base.push({titulo, formato: M.formato, vistas: fl.vistas, escalas: fl.escalas, avisos: fl.avisos});
    }
  } else for (const g of grupos) {
    const folhas = distribuir(g.desenhos, g.escala, M);
    folhas.forEach((fl, i) => base.push({titulo: folhas.length > 1 ? `${g.grupo} (${i + 1}/${folhas.length})` : g.grupo, formato: M.formato, vistas: fl.vistas, escalas: fl.escalas, avisos: fl.avisos}));
  }
  const extras = new Map<number, Primitiva[]>();
  const rows = barrasDoProjeto(E);
  if (M.pranchas.ferros && rows.length) {
    const resumo = steelSummary(rows), tot = resumo.reduce((a, r) => a + r.kg, 0);
    const obs = (s: string) => (s.length > 44 ? s.slice(0, 43) + '…' : s);
    const folhas = tabelasEmFolhas([
      {titulo: 'Quadro de ferros', linhas: linhasQuadroFerros(rows).map((l, i) => [...l, i ? obs(rows[i - 1]!.obs) : 'Observação']), larguras: [62, 11, 14, 13, 13, 17, 17, 62]},
      {titulo: 'Resumo do aço (sem perdas)', linhas: [['Aço', 'Ø (mm)', 'Comprimento (m)', 'Peso (kg)'], ...resumo.map(r => [r.aco, fmt(r.phi, 1), decimais(r.m, 1), decimais(r.kg, 1)]), ['Total', '', '', decimais(tot, 1)]], larguras: [30, 20, 35, 30]}
    ], M.formato, 2.5, M.leiaute);
    folhas.forEach((fl, i) => { extras.set(base.length, fl); base.push({titulo: folhas.length > 1 ? `Quadro de ferros (${i + 1}/${folhas.length})` : 'Quadro de ferros', formato: M.formato, vistas: [], escalas: [], avisos: []}); });
  }
  if (M.pranchas.quantitativo) {
    const Q = quantitativoAlvenaria(E.S, E.pag), A = areaUtil(M.formato, M.leiaute), pr: Primitiva[] = [];
    const n = (v: number, c = 0) => fmt(v, c);
    let y = A.y1;
    const t1 = tabelaPapel([['Peça', 'Quantidade'], ...Q.nomes.map(k => [k, n(Q.totais[k]!)]), ['Total de peças', n(Q.total)]], [90, 30], A.x0, y);
    pr.push({t: 'texto', c: 'texto', x: A.x0, y: y + 2, h: 4, s: 'Alvenaria (sem perdas)', negrito: true}, ...t1.prims);
    y -= t1.altura + 14;
    const t2 = tabelaPapel([['Item', 'Quantidade'], ['Graute nos furos (L)', n(Q.grauteL)], ['Armadura vertical (m)', n(Q.acoM)], ['Telas de ligação', n(Q.telas)], ['Área de alvenaria (m²)', n(Q.areaM2, 1)]], [90, 30], A.x0, y);
    pr.push({t: 'texto', c: 'texto', x: A.x0, y: y + 2, h: 4, s: 'Graute, aço e telas', negrito: true}, ...t2.prims);
    if (E.aco?.length) {
      const xa = A.x0 + 140, tot = E.aco.reduce((a, r) => a + r.kg, 0);
      const t3 = tabelaPapel([['Aço', 'Bitola', 'Comprimento (m)', 'Peso (kg)'], ...E.aco.map(r => [r.aco, `Ø${fmt(r.phi)}`, n(r.m, 1), n(r.kg, 1)]), ['Total', '', '', n(tot, 1)]], [30, 25, 35, 30], xa, A.y1);
      pr.push({t: 'texto', c: 'texto', x: xa, y: A.y1 + 2, h: 4, s: 'Aço do concreto e da fundação (sem perdas)', negrito: true}, ...t3.prims);
    }
    extras.set(base.length, pr);
    base.push({titulo: 'Quantitativo de materiais', formato: M.formato, vistas: [], escalas: [], avisos: []});
  }
  const total = base.length;
  const coluna = {notas: notasDeProjeto(E.S, E.alv ?? null, M.notas ?? ''), pinos: tabelaPinos(), legenda: legendaBlocos(E.S.config as any)};
  return base.map((p, i) => {
    const papel = papelDaPrancha({...p, folha: i + 1, total}, M, D, coluna);
    p.vistas.forEach((v, j) => papel.push(...tituloDaVista(v, j + 1, M)));
    papel.push(...(extras.get(i) ?? []));
    return {...p, papel, folha: i + 1, total};
  });
}
