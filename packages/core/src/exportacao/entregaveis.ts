/**
 * Conjunto de pranchas do projeto a partir do modelo de exportação: plantas da 1ª fiada (marcação), da 2ª fiada e
 * da fiada de canaleta por pavimento (com eixos, indicação das elevações e vãos), modulação das paredes, locação da fundação, formas e armação das lajes por pavimento, armação das
 * vigas, quadro de ferros e quantitativo de materiais.
 */
import {fmt} from '../unidades';
import {type LinhaFerro} from '../motor/norma';
import {BARRA_CINTA_PADRAO, barrasDaParede, barrasHorizontais, desenhoModulacao, desenhoSecaoCanaleta, lerBarra, type AcoDaParede, fiadaDeCanaleta, leituraDaPlanta} from './modulacao';
import {concretoEForma, decimais, desenhoArmacaoLajes, desenhoFormas, desenhoSecaoViga, desenhoViga, ESCALA_SECAO, linhasQuadroFerros, resumoComPerdas, vigasParaDetalhe} from './estrutura';
import {floorHeight} from '../motor/paginacao';
import {arranquesDasParedes, desenhoArmaduraRadier, desenhoSecaoRadier, embutimentoArranque} from './fundacao';
import {arranqueDaEscada, desenhoCorteEscada, desenhoPatamar, desenhoPlantaEscada, geometriaLance, linhaArranqueEscada, type ArranqueEscada, type GeometriaLance, type PatamarDetalhe} from './escada';
import {desenhoPlantaVigotas, desenhoSecaoTrelicada, desenhoTabelasTrelicadas, desenhoVigota, quantidadeTelas, tabelasTrelicadas, telasNegativas, TELA_NEGATIVA, vigotasDosPaineis} from './trelicadas';
import type {BlocoJ, Linha, ResultadoPaginacao} from '../motor/paginacao';
import type {ParamConc, ResultadoConcreto} from '../motor/concreto';
import type {Escada} from '../tipos';
import type {ResultadoAlvenaria} from '../motor/alvenaria';
import type {ElementosFundacao, ParamFund, ResultadoFundacao} from '../motor/fundacoes';
import {quantitativoAlvenaria} from '../resultados/quantitativo';
import {desenhoFiada, desenhoFundacao, limitesDe, type Desenho, type Primitiva} from './desenho';
import {distribuirItens, papelDaPrancha, tabelaPapel, tabelasEmFolhas, areaDoModelo, tituloEmbaixo, limitesNaFolha, ordemDeLeitura, tituloDaViewport, type ModeloExportacao, type DadosProjeto, type Prancha, type ViewportPrancha, type Vista} from './prancha';
import {conciliarArranjo, problemasDoArranjo, type ArranjoPranchas, type ItemCatalogo} from './arranjo';
import {legendaBlocos, notasDeProjeto, tabelaPinos} from './notas';
import {vistas3D, type Cena3D} from './vistas3d';

/** dados do arquivo de projeto usados pelos entregáveis */
export interface ProjetoEntregaveis {
  config: {system?: string; bh: number; wallH?: number; blocks?: {name: string; kind: string; active: boolean; L: number}[]; cola?: number; t: number; apoio: number; espelho?: number; joint?: number; esperaPhi?: number; barraCinta?: string; jotas?: BlocoJ[] | null};
  calc?: {cob?: number}; conc?: Partial<ParamConc>;
  /** parâmetros da fundação e elementos lançados (o arquivo pode não trazer todas as listas) */
  /** depois de migrate vem completo (padrões, cadastro de estacas e as quatro listas de elementos) */ fund?: Partial<ParamFund>;
  floors: {id: string; name: string; repeat?: number; stairs?: Escada[]; slabs?: unknown[]; beams?: unknown[]}[];
}
export interface EntradaEntregaveis {
  S: ProjetoEntregaveis;
  /** resultado de concAll (pode faltar) */ conc?: ResultadoConcreto | null;
  /** resultado de calcStructure (para as notas: f_bk, f_a e f_gk adotados) */ alv?: ResultadoAlvenaria | null;
  pag: Record<string, ResultadoPaginacao>;
  /** resultado de fundAll (pode faltar) */ fund?: ResultadoFundacao | null;
  /** resumos de aço do concreto e da fundação (steelSummary) */ aco?: {aco: string; phi: number; m: number; kg: number}[];
}

/** desenhos de cada grupo de prancha, na ordem de emissão */
export function desenhosDoProjeto(E: EntradaEntregaveis, M: ModeloExportacao): {grupo: string; escala: number; desenhos: Desenho[]; escalas?: number[]}[] {
  const out: {grupo: string; escala: number; desenhos: Desenho[]; escalas?: number[]}[] = [];
  const bases = basesDosPavimentos(E);
  const multi = E.S.floors.length > 1, nome = (f: {name: string}) => (multi ? ` · ${f.name}` : '');
  const pre = (f: {name: string}) => (multi ? f.name + ' · ' : '');
  for (const f of E.S.floors) {
    const R = E.pag[f.id]; if (!R || !R.lines.length) continue;
    // planta da fiada com eixos, indicação das elevações e vãos
    const planta = (k: number, titulo: string): Desenho => { const d = desenhoFiada(R, k, titulo, M.medidas); leituraDaPlanta(R, d.prims); return {...d, limites: limitesDe(d.prims)}; };
    if (M.pranchas.fiada1) out.push({grupo: `Planta da 1ª fiada (marcação)${nome(f)}`, escala: M.escalaPlanta, desenhos: [planta(0, `Planta da 1ª fiada das paredes${nome(f)}`)]});
    if (M.pranchas.fiada2 && R.maxC > 1) {
      const kc = fiadaDeCanaleta(R), ds = [planta(1, `Planta da 2ª fiada das paredes${nome(f)}`)];
      if (kc != null) ds.push(planta(kc, `Planta da ${kc + 1}ª fiada das paredes (canaletas)${nome(f)}`));
      out.push({grupo: `Plantas das fiadas${nome(f)}`, escala: M.escalaPlanta, desenhos: ds});
    }
  }
  const aco = M.pranchas.elevacoes ? acoDasParedes(E) : null;
  if (aco) E.S.floors.forEach(f => {
    const R = E.pag[f.id]; if (!R || !R.lines.length) return;
    const ds = R.lines.map(l => desenhoModulacao(l, R, {
      bh: E.S.config.bh, sistema: String(E.S.config.system ?? 'bloco'), junta: E.S.config.joint ?? 1, medidas: M.medidas,
      titulo: `Modulação da parede ${l.label}${multi ? ` - ${f.name}` : ''}`, el: pre(f) + l.label, aco: aco.get(f.id + '|' + l.key)!}));
    // seções da canaleta a 1:5, ao lado das modulações, com as peças realmente usadas (sistema de blocos; o tijolo
    // ecológico tem canaleta própria): U nas vergas, contravergas e cintas; J no respaldo com laje de um lado só;
    // U com fôrma lateral quando a família não tem J
    if (E.S.config.system !== 'ecologico') {
      const tipos = secoesDeCanaleta(R, E.S.config.jotas);
      const fgk = Math.max(0, ...(E.alv?.levels ?? []).filter(L => L.f?.id === f.id && L.spec).map(L => L.spec!.fgk ?? 0));
      const base = {t: E.S.config.t, bh: E.S.config.bh, cob: E.S.calc?.cob ?? COB_ALVENARIA_PADRAO, barra: lerBarra(E.S.config.barraCinta ?? BARRA_CINTA_PADRAO) ?? {n: 1, phi: 10}, ...(fgk > 0 ? {fgk} : {})};
      for (const sj of tipos.Js) ds.push(desenhoSecaoCanaleta({...base, tipo: 'J', laje: {nome: sj.nome, esp: sj.esp}, ...(sj.jota ? {jota: sj.jota} : {})}, `Seção do respaldo com bloco J${sj.jota ? ` ${sj.jota.nome}` : ''}${nome(f)}`));
      if (tipos.forma) ds.push(desenhoSecaoCanaleta({...base, tipo: 'U-forma', laje: tipos.forma}, `Seção do respaldo em canaleta U com fôrma lateral${nome(f)}`));
      if (tipos.U) ds.push(desenhoSecaoCanaleta({...base, tipo: 'U'}, `Seção da canaleta U${nome(f)}`));
    }
    out.push({grupo: `Modulação das paredes${nome(f)}`, escala: M.escalaElevacao, desenhos: ds, escalas: ds.map((_, i) => (i < R.lines.length ? M.escalaElevacao : 5))});
  });
  const els = E.S.fund?.els, f0 = E.S.floors[0], R0 = f0 ? E.pag[f0.id] : undefined;
  if (M.pranchas.fundacao && R0 && els && [els.blocos, els.sapatas, els.baldrames, els.radiers].some((a: unknown[] | undefined) => a?.length))
    out.push({grupo: 'Locação da fundação', escala: M.escalaPlanta, desenhos: [desenhoFundacao(R0, {blocos: [], sapatas: [], baldrames: [], radiers: [], ...(els as Partial<ElementosFundacao>)}, E.fund ?? null, E.S.fund as ParamFund)]});
  // radier: planta de armaduras e seção típica com o arranque da alvenaria (1:20)
  if (M.pranchas.fundacao && R0 && els?.radiers?.length) {
    const Fp = E.S.fund!, arr = arranquesDasParedes(R0, Fp, E.S.config.esperaPhi).detalhe[0] ?? null, ds: Desenho[] = [], esc: number[] = [];
    for (const el of els.radiers) {
      const R = (E.fund?.radiers ?? []).find(r => r.el?.id === el.id);
      ds.push(desenhoArmaduraRadier(el, R, R0, Fp, `Planta de armaduras do radier ${el.name}`)); esc.push(M.escalaPlanta);
    }
    const r0 = els.radiers[0]!, R = (E.fund?.radiers ?? []).find(r => r.el?.id === r0.id);
    ds.push(desenhoSecaoRadier({h: R?.h ?? r0.h ?? Fp.radH ?? 12, bb: Fp.radBb ?? 25, hb: Fp.radHb ?? 30, cob: Fp.cob ?? 4.5, t: E.S.config.t, arranque: arr}, 'Seção típica do radier com o arranque da alvenaria')); esc.push(20);
    out.push({grupo: 'Detalhamento do radier', escala: M.escalaPlanta, desenhos: ds, escalas: esc});
  }
  const conc = E.conc;
  if (M.pranchas.formas) for (const f of E.S.floors) {
    const R = E.pag[f.id]; if (!R || (!R.slabs.length && !R.beams.length && !R.pillars.length && !f.stairs?.length)) continue;
    out.push({grupo: `Planta de formas${nome(f)}`, escala: M.escalaPlanta, desenhos: [desenhoFormas(R, f, `Planta de formas${nome(f)}`, E.S.config, {base: bases[f.id], lajes: (E.conc?.slabs ?? []).filter(r => r.p?.f?.id === f.id)})]});
  }
  if (M.pranchas.armacao && conc) {
    for (const f of E.S.floors) {
      const R = E.pag[f.id], lajes = (conc.slabs ?? []).filter(r => r.p?.f?.id === f.id && r.dirs);
      if (R && lajes.length) out.push({grupo: `Armação das lajes${nome(f)}`, escala: M.escalaPlanta, desenhos: [desenhoArmacaoLajes(R, lajes, conc.bars ?? [], pre(f), `Armação das lajes${nome(f)}`)]});
      // lajes treliçadas: planta de vigotas, seção típica (1:10), tabelas e o detalhe de cada tipo de vigota
      const tipos = R ? vigotasDosPaineis(lajes, pre(f), conc.bars ?? []) : [];
      if (R && tipos.length) {
        const ds: Desenho[] = [desenhoPlantaVigotas(R, tipos, `Planta de vigotas${nome(f)}`, telasNegativas(lajes)), desenhoSecaoTrelicada(tipos[0]!, `Seção típica da laje treliçada${nome(f)}`), desenhoTabelasTrelicadas(tabelasTrelicadas(tipos, lajes), `Quantitativos da laje treliçada${nome(f)}`), ...tipos.map(desenhoVigota)];
        out.push({grupo: `Lajes treliçadas${nome(f)}`, escala: M.escalaPlanta, desenhos: ds, escalas: ds.map((_, i) => (i === 1 ? 10 : M.escalaPlanta))});
      }
    }
    // elevação na escala das plantas e a seção A-A em 1:25, lado a lado (padrão do escritório)
    const rows = barrasDoProjeto(E), vigas = vigasParaDetalhe(E.S, conc, E.fund ?? null, bases);
    // escadas: planta do lance na escala das plantas e o corte longitudinal com as armaduras a 1:25
    const esc = escadasParaDetalhe(E);
    // patamares: armaduras inferiores e superiores em planta a 1:25, depois dos lances
    const pats = patamaresParaDetalhe(E, bases);
    if (esc.length || pats.length) out.push({grupo: 'Escadas', escala: M.escalaPlanta,
      desenhos: [...esc.flatMap(({g, arr}) => [desenhoPlantaEscada(g, rows, `Planta da escada ${g.el}`), desenhoCorteEscada(g, rows, `Corte longitudinal da escada ${g.el}`, arr)]), ...pats.map(P => desenhoPatamar(P, rows, `Patamar ${P.el}`))],
      escalas: [...esc.flatMap(() => [M.escalaPlanta, ESCALA_SECAO]), ...pats.map(() => ESCALA_SECAO)]});
    if (vigas.length) out.push({grupo: 'Armação das vigas', escala: M.escalaPlanta, desenhos: vigas.flatMap(v => [desenhoViga(v, rows), desenhoSecaoViga(v, rows)]), escalas: vigas.flatMap(() => [M.escalaPlanta, ESCALA_SECAO])});
  }
  return out;
}

/**
 * Armadura de cada parede (chave "pavimento|linha"): verticais (com a espera para o pavimento de cima quando há) e
 * horizontais (cintas, vergas e contravergas de alvenaria armada). O mesmo cálculo alimenta o desenho da modulação
 * e o quadro de ferros. Pontos de graute de quina ou encontro contam só na parede dona (a primeira, como marca o
 * motor); nas outras, o desenho indica a dona.
 */
export function acoDasParedes(E: Pick<EntradaEntregaveis, 'S' | 'pag'> & {alv?: Pick<ResultadoAlvenaria, 'vergas' | 'contra'> | null}): Map<string, AcoDaParede> {
  const out = new Map<string, AcoDaParede>(), n = E.S.floors.length, multi = n > 1, C = E.S.config;
  E.S.floors.forEach((f, i) => {
    const R = E.pag[f.id]; if (!R) return;
    const fisico = (l: Linha, d: number) => (l.o === 'H' ? `${l.x1 + d},${l.y1}` : `${l.x1},${l.y1 + d}`);
    const donos = new Map<string, string>();
    for (const l of R.lines) for (const p of l.pts) if (!p.dup) donos.set(fisico(l, p.d), l.label);
    const daParede = <T extends {l?: Linha; floor?: {id: string}}>(lista: T[] | undefined, l: Linha) => (lista ?? []).filter(v => v.l?.key === l.key && v.floor?.id === f.id);
    for (const l of R.lines) {
      const el = (multi ? f.name + ' · ' : '') + l.label, rep = f.repeat ?? 1;
      const V = barrasDaParede(l, el, {esperaPhi: C.esperaPhi, temAcima: i < n - 1 || rep > 1, rep});
      const H = barrasHorizontais(l, el, {inicio: V.linhas.length + 1, esperaPhi: C.esperaPhi, barraCinta: C.barraCinta, cob: E.S.calc?.cob, apoio: C.apoio, rep,
        vergas: daParede(E.alv?.vergas, l), contras: daParede(E.alv?.contra, l)});
      const donoDoPonto = new Map<number, string>();
      l.pts.forEach((p, j) => { if (p.dup) { const d = donos.get(fisico(l, p.d)); if (d && d !== l.label) donoDoPonto.set(j, d); } });
      out.set(f.id + '|' + l.key, {linhas: [...V.linhas, ...H.linhas], posDoPonto: V.posDoPonto, horizontais: H.barras, notas: H.notas, donoDoPonto});
    }
  });
  return out;
}

/** cota da base de cada pavimento (cm, a partir da base do térreo), somando as alturas dos de baixo com as repetições */
export function basesDosPavimentos(E: Pick<EntradaEntregaveis, 'S' | 'pag'>): Record<string, number> {
  const out: Record<string, number> = {};
  let z = 0;
  for (const f of E.S.floors) { out[f.id] = z; const R = E.pag[f.id]; if (R) z += floorHeight(R, E.S.config as {wallH: number}) * (f.repeat ?? 1); }
  return out;
}

/** linhas do quadro de ferros: armadura vertical das paredes, concreto e fundação */
export const barrasDoProjeto = (E: Pick<EntradaEntregaveis, 'conc' | 'fund'> & Partial<Pick<EntradaEntregaveis, 'S' | 'pag' | 'alv'>>): LinhaFerro[] =>
  [...(E.S && E.pag ? [...acoDasParedes(E as Pick<EntradaEntregaveis, 'S' | 'pag' | 'alv'>).values()].flatMap(a => a.linhas) : []), ...(E.conc?.bars ?? []), ...(E.fund?.bars ?? []), ...arranquesDoTerreo(E),
    ...escadasParaDetalhe(E).flatMap(({g, arr}) => (arr ? [linhaArranqueEscada(g, arr)] : []))];
/** lances de escada calculados, com o arranque quando o lance do térreo nasce no piso e há fundação lançada */
export function escadasParaDetalhe(E: Pick<EntradaEntregaveis, 'conc'> & Partial<Pick<EntradaEntregaveis, 'S'>>): {g: GeometriaLance; arr: ArranqueEscada | null}[] {
  const stairs = E.conc?.stairs ?? []; if (!stairs.length || !E.S) return [];
  const S = E.S, multi = S.floors.length > 1, c = S.conc?.cLaje ?? 2.5, els = S.fund?.els, f0 = S.floors[0];
  const temFund = !!els && [els.blocos, els.sapatas, els.baldrames, els.radiers].some((a: unknown[] | undefined) => a?.length);
  return stairs.map(r => {
    const f = r.rec.f, g = geometriaLance(r, multi ? f.name + ' · ' : '', S.config, c);
    const arr = temFund && f.id === f0?.id && g.base <= 1 && g.apoios.saida === 'piso do pavimento' ? arranqueDaEscada(g, E.conc?.bars ?? [], embutimentoArranque(S.fund), S.config.esperaPhi) : null;
    return {g, arr};
  });
}
/** arranques das paredes do térreo, quando há fundação lançada */
export function arranquesDoTerreo(E: Partial<Pick<EntradaEntregaveis, 'S' | 'pag'>>): LinhaFerro[] {
  const els = E.S?.fund?.els, f0 = E.S?.floors[0], R0 = f0 && E.pag ? E.pag[f0.id] : undefined;
  if (!R0 || !els || ![els.blocos, els.sapatas, els.baldrames, els.radiers].some((a: unknown[] | undefined) => a?.length)) return [];
  return arranquesDasParedes(R0, E.S!.fund, E.S!.config.esperaPhi).linhas;
}

/**
 * Patamares das escadas: lajes de nível intermediário que encostam num lance do mesmo pavimento (o lance chega nelas
 * ou sai delas). Para o detalhe a 1:25 vão o retângulo, o nível da face superior, as paredes de apoio em volta e os
 * lances que tocam o patamar.
 */
export function patamaresParaDetalhe(E: Pick<EntradaEntregaveis, 'S' | 'pag' | 'conc'>, bases: Record<string, number> = {}): PatamarDetalhe[] {
  const out: PatamarDetalhe[] = [], multi = E.S.floors.length > 1, tol = 1;
  const toca = (a: {x1: number; y1: number; x2: number; y2: number}, b: typeof a) => a.x1 <= b.x2 + tol && b.x1 <= a.x2 + tol && a.y1 <= b.y2 + tol && b.y1 <= a.y2 + tol;
  for (const f of E.S.floors) {
    const R = E.pag[f.id]; if (!R) continue;
    const lances = (E.conc?.stairs ?? []).filter(s => s.rec.f.id === f.id).map(s => ({nome: s.name, r: s.rec.si.r}));
    for (const lj of E.conc?.slabs ?? []) {
      if (lj.p.f?.id !== f.id || !lj.p.sl.nv || !lj.dirs) continue;
      const r = {x1: lj.p.x1, y1: lj.p.y1, x2: lj.p.x2, y2: lj.p.y2}, junto = lances.filter(l => toca(l.r, r));
      if (!junto.length) continue;
      const perto = {x1: r.x1 - 30, y1: r.y1 - 30, x2: r.x2 + 30, y2: r.y2 + 30};
      const paredes = R.lines.filter(l => toca(l.o === 'H' ? {x1: l.x1, y1: l.y1, x2: l.x1 + l.L, y2: l.y1} : {x1: l.x1, y1: l.y1, x2: l.x1, y2: l.y1 + l.L}, perto))
        .map(l => ({label: l.label, o: l.o, x1: l.x1, y1: l.y1, L: l.L, t: l.t}));
      // vigas que tocam o patamar também são apoio (ex.: viga do nível onde o lance chega)
      for (const v of R.beams) {
        const bm = v.bm, hz = bm.y1 === bm.y2, x1 = Math.min(bm.x1, bm.x2), y1 = Math.min(bm.y1, bm.y2), L = hz ? Math.abs(bm.x2 - bm.x1) : Math.abs(bm.y2 - bm.y1);
        if (toca(hz ? {x1, y1, x2: x1 + L, y2: y1} : {x1, y1, x2: x1, y2: y1 + L}, perto)) paredes.push({label: String(bm.name), o: hz ? 'H' : 'V', x1, y1, L, t: +bm.b || 14});
      }
      const t = E.S.config.t; // a mesma espessura que slabBars usa no comprimento e na quantidade das barras
      out.push({nome: lj.p.name, el: (multi ? f.name + ' · ' : '') + lj.p.name, r, h: lj.h, nivel: (bases[f.id] ?? 0) + lj.p.level + lj.h, t, paredes, lances: junto});
    }
  }
  return out;
}

/** cobrimento + Ø/2 padrão da alvenaria armada (calc.cob; 5 cm desde 11/11/2026, decisão do revisor) */
export const COB_ALVENARIA_PADRAO = 5;

/**
 * Peças de canaleta usadas no pavimento, para as seções ao lado da modulação: U (canaleta comum), J (respaldo com laje
 * de um lado só) e U com fôrma (mesma situação numa família sem J). Para J e fôrma, a laje que se apoia no respaldo
 * (a mais espessa no nível do topo das paredes com essas peças; sem laje encontrada, 10 cm).
 */
export function secoesDeCanaleta(R: Pick<ResultadoPaginacao, 'lines' | 'slabs'>, jotas?: readonly BlocoJ[] | null): {U: boolean; J: SecaoJ | null; Js: SecaoJ[]; forma: {nome: string; esp: number} | null} {
  let U = false, forma = false; const tops = new Set<number>(), tiposJ = new Map<string, number>();
  for (const l of R.lines) for (const c of l.courses) for (const p of c.pieces) {
    if (p.lb) { const k = p.jTipo ?? ''; tiposJ.set(k, (tiposJ.get(k) ?? 0) + 1); tops.add(l.top); } else if (p.semJ) { forma = true; tops.add(l.top); } else if (p.can) U = true;
  }
  const lajes = R.slabs.filter(sl => [...tops].some(tp => Math.abs(sl.level - tp) <= 1.5)).sort((a, b) => b.esp - a.esp);
  const laje = lajes[0] ? {nome: lajes[0].name, esp: lajes[0].esp} : {nome: 'Laje', esp: 10};
  // uma seção por bloco J comercial usado (o mais usado primeiro)
  const Js: SecaoJ[] = [...tiposJ.entries()].sort((a, b) => b[1] - a[1]).map(([k]) => { const jota = (jotas ?? []).find(x => x.nome === k); return jota ? {...laje, jota} : {...laje}; });
  return {U, J: Js[0] ?? null, Js, forma: forma ? laje : null};
}
/** seção do respaldo com bloco J: laje e, se houver, o bloco J comercial (alturas da aba e do lado da laje) */
export interface SecaoJ { nome: string; esp: number; jota?: BlocoJ; }

const ESCALAS_3D = [20, 25, 30, 40, 50, 60, 75, 100, 125, 150, 200, 250, 300, 400, 500];
/** cena das vistas 3D: pavimentos paginados (com as repetições) e a fundação lançada */
export function cenaDoProjeto(E: EntradaEntregaveis): Cena3D {
  const C = E.S.config, fund = E.S.fund;
  return {
    pavs: E.S.floors.filter(f => E.pag[f.id]).map(f => ({id: f.id, nome: f.name, repete: f.repeat || 1, R: E.pag[f.id]!, escadas: f.stairs ?? []})),
    C: {bh: C.bh, joint: C.joint ?? 1, wallH: C.wallH ?? 280, espelho: C.espelho},
    fund: fund?.els ? {els: {blocos: [], sapatas: [], baldrames: [], radiers: [], ...(fund.els as Partial<ElementosFundacao>)}, K: E.fund ?? null, Fp: fund as ParamFund} : null
  };
}

/**
 * Catálogo dos desenhos do projeto (Prancha → Viewport → Desenho): uma chave estável por desenho ("grupo|título"),
 * a família (o grupo de prancha), a escala padrão e o grupo de viewport. Vigas, seções das vigas e seções da
 * canaleta de cada pavimento vão em viewports de grupo; o resto, uma viewport por desenho.
 */
export function catalogoDesenhos(E: EntradaEntregaveis, M: ModeloExportacao): ItemCatalogo[] {
  const out: ItemCatalogo[] = [], vistas = new Map<string, number>();
  for (const g of desenhosDoProjeto(E, M)) {
    const [base, pav] = g.grupo.split(' · ') as [string, string | undefined];
    const itens = g.desenhos.map((desenho, i) => {
      const escala = g.escalas?.[i] ?? g.escala;
      let vp: ItemCatalogo['vp'] = null;
      if (base === 'Armação das vigas') vp = desenho.titulo.startsWith('Seção A-A') ? {gid: 'secoes-vigas', nome: 'Seções das vigas'} : {gid: 'vigas', nome: 'Vigas'};
      else if (base.startsWith('Modulação das paredes') && escala === 5) vp = {gid: `canaleta|${pav ?? ''}`, nome: `Seções da canaleta${pav ? ` - ${pav}` : ''}`};
      const k0 = `${g.grupo}|${desenho.titulo}`, n = (vistas.get(k0) ?? 0) + 1; vistas.set(k0, n);
      return {chave: n > 1 ? `${k0}#${n}` : k0, desenho, escala, familia: g.grupo, vp};
    });
    // nas vigas, as elevações primeiro e as seções depois (duas viewports)
    out.push(...(base === 'Armação das vigas' ? [...itens.filter(x => x.vp?.gid === 'vigas'), ...itens.filter(x => x.vp?.gid !== 'vigas')] : itens));
  }
  return out;
}

/** título da prancha pelas famílias dos desenhos dela, sem repetir o pavimento: "Plantas das fiadas e modulação das paredes - Térreo e Superior" */
function tituloDasFamilias(nomes: string[]): string {
  const e = (xs: string[]) => (xs.length === 1 ? xs[0]! : `${xs.slice(0, -1).join(', ')} e ${xs[xs.length - 1]}`);
  const bases = [...new Set(nomes.map(n => n.split(' · ')[0]!))].map((n, i) => (i ? n.charAt(0).toLowerCase() + n.slice(1) : n));
  const pavs = [...new Set(nomes.map(n => n.split(' · ')[1]).filter((x): x is string => !!x))];
  return e(bases) + (pavs.length ? ` - ${e(pavs)}` : '');
}

/** pranchas (ainda sem papel nem numeração) a partir do arranjo: vistas, viewports, título, escalas e avisos */
export function pranchasDoArranjo(arr: ArranjoPranchas, catalogo: readonly ItemCatalogo[], M: ModeloExportacao): Omit<Prancha, 'folha' | 'total' | 'papel'>[] {
  const cat = new Map(catalogo.map(i => [i.chave, i])), prob = problemasDoArranjo(arr, catalogo);
  const titulos = arr.folhas.map(f => tituloDasFamilias([...new Set(f.viewports.flatMap(v => v.desenhos.map(d => cat.get(d.chave)!.familia)))]));
  return arr.folhas.map((f, i) => {
    const vistas: Vista[] = [], viewports: ViewportPrancha[] = [];
    for (const v of f.viewports) {
      const idx: number[] = [];
      for (const d of v.desenhos) { idx.push(vistas.length); vistas.push({desenho: cat.get(d.chave)!.desenho, escala: v.escala, x: d.x, y: d.y}); }
      viewports.push({id: v.id, nome: v.nome, escala: v.escala, vistas: idx, grupo: !!v.gid});
    }
    // folhas seguidas com o mesmo título, no leiaute NBR: "(1/3)"
    const iguais = titulos.map((t, j) => [t, j] as const).filter(([t]) => t === titulos[i]), n = iguais.findIndex(([, j]) => j === i);
    const titulo = (M.leiaute ?? 'nbr') === 'nbr' && iguais.length > 1 ? `${titulos[i]} (${n + 1}/${iguais.length})` : titulos[i]!;
    const escalas = [...new Set(f.viewports.filter(v => !v.desenhos.every(d => cat.get(d.chave)!.desenho.semEscala)).map(v => v.escala))];
    return {titulo, formato: M.formato, vistas, viewports, escalas, avisos: prob[i] ?? []};
  });
}

/** pranchas numeradas (folha n de N), com carimbo, títulos das vistas e tabelas; arranjo: o guardado no projeto (conciliado) */
export function gerarPranchas(E: EntradaEntregaveis, M: ModeloExportacao, D: DadosProjeto, arranjo?: ArranjoPranchas | null, cat?: readonly ItemCatalogo[]): Prancha[] {
  const catalogo = cat ?? catalogoDesenhos(E, M);
  const base: Omit<Prancha, 'folha' | 'total' | 'papel'>[] = pranchasDoArranjo(conciliarArranjo(arranjo, catalogo, M), catalogo, M);
  const extras = new Map<number, Primitiva[]>();
  const rows = barrasDoProjeto(E);
  if (M.pranchas.ferros && (rows.length || (E.conc?.trel ?? []).length)) {
    const resumo = resumoComPerdas(rows), tot = resumo.reduce((a, r) => a + r.kg, 0), cf = concretoEForma(E.conc, E.S.config.t);
    // treliças das lajes (conc.trel, com as repetições do pavimento tipo): metros e peças de 6 m com +10%
    const tm = new Map<string, number>();
    for (const t of E.conc?.trel ?? []) tm.set(t.nome, (tm.get(t.nome) ?? 0) + t.m);
    // telas negativas das treliçadas, com as repetições do pavimento tipo
    const telasA = E.S.floors.reduce((a, f) => a + telasNegativas((E.conc?.slabs ?? []).filter(r => r.p?.f?.id === f.id)).reduce((s2, t) => s2 + t.area, 0) * (f.repeat ?? 1), 0);
    const trel = [['Treliça', 'Comprimento (m)', 'Peças de 6 m'], ...[...tm.entries()].map(([n, m]) => [n, decimais(m, 1), String(Math.ceil(m * 1.1 / 6 - 1e-9))])];
    const obs = (s: string) => (s.length > 44 ? s.slice(0, 43) + '…' : s);
    const folhas = tabelasEmFolhas([
      {titulo: 'Quadro de ferros', linhas: linhasQuadroFerros(rows).map((l, i) => [...l, i ? obs(rows[i - 1]!.obs) : 'Observação']), larguras: [62, 11, 14, 13, 13, 17, 17, 62]},
      {titulo: 'Resumo do aço (+10% de perdas, barras de 12 m)', linhas: [['Aço', 'Ø (mm)', 'Comprimento (m)', 'Com +10% (m)', 'Barras 12 m', 'Peso (kg)'], ...resumo.map(r => [r.aco, fmt(r.phi, 1), decimais(r.m, 1), decimais(r.mPerda, 1), String(r.barras), decimais(r.kg, 1)]), ['Total', '', '', '', String(resumo.reduce((a, r) => a + r.barras, 0)), decimais(tot, 1)]], larguras: [22, 18, 30, 30, 26, 26]},
      ...(trel.length > 1 ? [{titulo: 'Treliças (+10%, peças de 6 m)', linhas: trel, larguras: [40, 40, 40]}] : []),
      ...(telasA > 0 ? [{titulo: `Telas soldadas (+10%, painéis 2,45 x 6,00)`, linhas: [['Tela', 'Área (m²)', 'Painéis', 'Peso (kg)'], [TELA_NEGATIVA.nome, decimais(telasA, 2), String(quantidadeTelas(telasA).paineis), decimais(quantidadeTelas(telasA).kg, 1)]], larguras: [30, 30, 30, 30]}] : []),
      ...(cf.length ? [{titulo: 'Concreto e forma', linhas: [['Elemento', 'Concreto (m³)', 'Forma (m²)'], ...cf.map(x => [x.item, decimais(x.concreto, 2), decimais(x.forma, 2)])], larguras: [70, 40, 40]}] : [])
    ], M.formato, 2.5, M.leiaute, areaDoModelo(M));
    folhas.forEach((fl, i) => { extras.set(base.length, fl); base.push({titulo: folhas.length > 1 ? `Quadro de ferros (${i + 1}/${folhas.length})` : 'Quadro de ferros', formato: M.formato, vistas: [], escalas: [], avisos: []}); });
  }
  if (M.pranchas.quantitativo) {
    const Q = quantitativoAlvenaria(E.S, E.pag), A = areaDoModelo(M), pr: Primitiva[] = [];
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
  // perspectivas na última folha, como no projeto de referência: as 4 vistas numa grade 2 × 2, centradas nas
  // células, na maior escala em que cabem (são sem escala; a escala só dimensiona o desenho na folha)
  if (M.pranchas.vistas3d) {
    const ds = vistas3D(cenaDoProjeto(E));
    if (ds.length) {
      const lei = M.leiaute ?? 'nbr', A = areaDoModelo(M), TIT = tituloEmbaixo(lei) ? 16 : 8;
      const cw = (A.x1 - A.x0) / 2, chh = (A.y1 - A.y0) / 2, tam = (d: Desenho, e: number) => [(d.limites.x1 - d.limites.x0) * 10 / e, (d.limites.y1 - d.limites.y0) * 10 / e] as const;
      const cabe = (e: number) => ds.every(d => { const [w, h] = tam(d, e); return w <= cw - 10 && h + TIT <= chh - 10; });
      const esc = ESCALAS_3D.find(cabe) ?? ESCALAS_3D[ESCALAS_3D.length - 1]!;
      const vistas = ds.map((desenho, i) => {
        const [w, h] = tam(desenho, esc), col = i % 2, lin = Math.floor(i / 2), base0 = A.y1 - (lin + 1) * chh;
        return {desenho, escala: esc, x: A.x0 + col * cw + (cw - w) / 2, y: tituloEmbaixo(lei) ? base0 + TIT + (chh - TIT - h) / 2 : base0 + (chh - TIT - h) / 2};
      });
      base.push({titulo: 'Vistas 3D', formato: M.formato, vistas, escalas: [], avisos: cabe(esc) ? [] : [`As vistas 3D não cabem na folha ${M.formato}: use uma folha maior.`]});
    }
  }
  const total = base.length;
  const coluna = {notas: notasDeProjeto(E.S, E.alv ?? null, M.notas ?? ''), pinos: tabelaPinos(), legenda: legendaBlocos(E.S.config)};
  return base.map((p, i) => {
    const papel = papelDaPrancha({...p, folha: i + 1, total}, M, D, coluna);
    // títulos: um por viewport, numerados na ordem de leitura (fileiras de cima para baixo, da esquerda para a
    // direita); nas viewports de grupo, o nome de cada desenho acima dele
    const vps = p.viewports ?? p.vistas.map((v, j) => ({id: String(j), nome: v.desenho.titulo, escala: v.escala, vistas: [j], grupo: false}));
    const caixas = vps.map(vp => ({vp, L: vp.vistas.map(j => limitesNaFolha(p.vistas[j]!)).reduce((a, b) => ({x0: Math.min(a.x0, b.x0), y0: Math.min(a.y0, b.y0), x1: Math.max(a.x1, b.x1), y1: Math.max(a.y1, b.y1)}))}));
    ordemDeLeitura(caixas).forEach(({vp, L}, j) => {
      const semEscala = vp.vistas.every(k => p.vistas[k]!.desenho.semEscala);
      papel.push(...tituloDaViewport(L, vp.nome, vp.escala, semEscala, j + 1, M));
      if (vp.grupo) for (const k of vp.vistas) { const Lk = limitesNaFolha(p.vistas[k]!); papel.push({t: 'texto', c: 'texto', x: Lk.x0, y: Lk.y1 + 2, h: 3, s: p.vistas[k]!.desenho.titulo.toUpperCase(), al: 'esq', negrito: true, fonte: 'titulo'}); }
    });
    papel.push(...(extras.get(i) ?? []));
    return {...p, papel, folha: i + 1, total};
  });
}
