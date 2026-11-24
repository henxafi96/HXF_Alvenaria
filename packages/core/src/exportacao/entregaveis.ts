/**
 * Desenhos do projeto para exportação (arquivo .hxfd para o HXF_OPD e DXF dos desenhos): plantas da 1ª fiada
 * (marcação), da 2ª fiada e da fiada de canaleta por pavimento (com eixos, indicação das elevações e vãos), modulação
 * das paredes e seções da canaleta, locação da fundação e radier, formas e armação das lajes por pavimento, escadas,
 * armação das vigas e vistas 3D. As pranchas são montadas no HXF_OPD (decisão do dono de 22/11/2026).
 */
import {fmt} from '../unidades';
import {type LinhaFerro} from '../motor/norma';
import {BARRA_CINTA_PADRAO, barrasDaParede, barrasHorizontais, desenhoModulacao, desenhoSecaoCanaleta, lerBarra, type AcoDaParede, fiadaDeCanaleta, leituraDaPlanta} from './modulacao';
import {concretoEForma, decimais, desenhoArmacaoLajes, desenhoFormas, desenhoSecaoViga, desenhoViga, ESCALA_SECAO, vigasParaDetalhe, type VigaDetalhe} from './estrutura';
import {floorHeight} from '../motor/paginacao';
import {arranquesDasParedes, desenhoArmaduraRadier, desenhoSecaoRadier, embutimentoArranque} from './fundacao';
import {desenhoBloco, desenhoSapata, desenhoSapataCorrida, gruposDeBlocos, gruposDeSapatas} from './detalheFundacao';
import {arranqueDaEscada, desenhoCorteEscada, desenhoPatamar, desenhoPlantaEscada, geometriaLance, linhaArranqueEscada, type ArranqueEscada, type GeometriaLance, type PatamarDetalhe} from './escada';
import {desenhoPlantaVigotas, desenhoSecaoTrelicada, desenhoTabelasTrelicadas, desenhoVigota, tabelasTrelicadas, telasNegativas, vigotasDosPaineis} from './trelicadas';
import type {BlocoJ, Linha, ResultadoPaginacao} from '../motor/paginacao';
import type {ParamConc, ResultadoConcreto} from '../motor/concreto';
import type {Escada} from '../tipos';
import type {ResultadoAlvenaria} from '../motor/alvenaria';
import type {ElementosFundacao, ParamFund, ResultadoFundacao} from '../motor/fundacoes';
import {desenhoFiada, desenhoFundacao, limitesDe, type Desenho} from './desenho';
import type {ModeloExportacao} from './modelo';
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

/** famílias dos desenhos (formato .hxfd, FORMATO.md §5), na ordem de emissão */
export type FamiliaDesenho = 'Paredes' | 'Fundação' | 'Formas' | 'Lajes' | 'Escadas' | 'Vigas' | 'Vistas 3D';
export type TipoDesenho = 'planta' | 'elevacao' | 'corte' | 'secao' | 'detalhe' | 'perspectiva' | 'tabela';

/**
 * Desenho do projeto com o que o HXF_OPD precisa para montar as pranchas: chave estável (para manter a posição ao
 * reimportar), família, tipo, pavimento, grupo de viewport, escala recomendada e os elementos que ele mostra.
 */
export interface DesenhoDoProjeto {
  chave: string;
  desenho: Desenho;
  /** 1:n recomendada (nas perspectivas, só dimensiona: o título leva "SEM ESCALA") */
  escala: number;
  familia: FamiliaDesenho;
  tipo: TipoDesenho;
  /** id do pavimento; null para a obra toda */
  pavimento: string | null;
  /** desenhos com o mesmo grupo vão na mesma viewport (vigas, seções das vigas, seções da canaleta de um pavimento) */
  grupo: string | null;
  /** ids dos elementos (elementoId) mostrados */
  elementos: string[];
}

/**
 * Id de um elemento no arquivo .hxfd: o tipo e o nome que o quadro de ferros usa para ele (com o prefixo do
 * pavimento quando há mais de um: "Térreo · P1").
 */
export const elementoId = (tipo: string, nomeNoQuadro: string): string => `${tipo}|${nomeNoQuadro}`;
/** elemento das esperas das paredes do térreo na fundação (linhas "Arranques das paredes (fundação)" do quadro) */
export const ARRANQUES = 'Arranques das paredes';

/** escalas das vistas 3D: a maior em que a vista cabe em 380 × 270 mm (meia folha A1) */
const ESCALAS_3D = [20, 25, 30, 40, 50, 60, 75, 100, 125, 150, 200, 250, 300, 400, 500];
const escalaQueCabe = (d: Desenho, w = 380, h = 270) => ESCALAS_3D.find(e => (d.limites.x1 - d.limites.x0) * 10 / e <= w && (d.limites.y1 - d.limites.y0) * 10 / e <= h) ?? 500;

/** desenhos do projeto, na ordem de emissão, com os metadados do arquivo .hxfd */
export function desenhosDoProjeto(E: EntradaEntregaveis, M: Pick<ModeloExportacao, 'desenhos' | 'escalaPlanta' | 'escalaElevacao' | 'medidas'>): DesenhoDoProjeto[] {
  const out: DesenhoDoProjeto[] = [];
  const add = (x: Omit<DesenhoDoProjeto, 'grupo' | 'elementos'> & Partial<Pick<DesenhoDoProjeto, 'grupo' | 'elementos'>>) => { out.push({grupo: null, elementos: [], ...x}); };
  const inc = M.desenhos, bases = basesDosPavimentos(E);
  const multi = E.S.floors.length > 1, nome = (f: {name: string}) => (multi ? ` · ${f.name}` : '');
  const pre = (f: {name: string}) => (multi ? f.name + ' · ' : '');
  const paredesDe = (f: {id: string; name: string}) => (E.pag[f.id]?.lines ?? []).map(l => elementoId('parede', pre(f) + l.label));
  const lajesDe = (f: {id: string; name: string}) => (E.conc?.slabs ?? []).filter(r => r.p?.f?.id === f.id).map(r => elementoId('laje', pre(f) + r.p.name));
  const vigasDe = (f: {id: string; name: string}) => (E.conc?.beams ?? []).filter(v => v.floor?.id === f.id).map(v => elementoId('viga', pre(f) + v.name));
  // Paredes: plantas das fiadas (com eixos, indicação das elevações e vãos), modulações e seções da canaleta
  for (const f of E.S.floors) {
    const R = E.pag[f.id]; if (!R || !R.lines.length) continue;
    const planta = (k: number, titulo: string): Desenho => { const d = desenhoFiada(R, k, titulo, M.medidas); leituraDaPlanta(R, d.prims); return {...d, limites: limitesDe(d.prims)}; };
    const base = {familia: 'Paredes' as const, tipo: 'planta' as const, pavimento: f.id, escala: M.escalaPlanta, elementos: paredesDe(f)};
    if (inc.fiada1) add({...base, chave: `fiada1|${f.id}`, desenho: planta(0, `Planta da 1ª fiada das paredes${nome(f)}`)});
    if (inc.fiada2 && R.maxC > 1) {
      add({...base, chave: `fiada2|${f.id}`, desenho: planta(1, `Planta da 2ª fiada das paredes${nome(f)}`)});
      const kc = fiadaDeCanaleta(R);
      if (kc != null) add({...base, chave: `fiada-canaleta|${f.id}`, desenho: planta(kc, `Planta da ${kc + 1}ª fiada das paredes (canaletas)${nome(f)}`)});
    }
  }
  const aco = inc.elevacoes ? acoDasParedes(E) : null;
  if (aco) E.S.floors.forEach(f => {
    const R = E.pag[f.id]; if (!R || !R.lines.length) return;
    for (const l of R.lines) add({
      chave: `modulacao|${f.id}|${l.label}`, familia: 'Paredes', tipo: 'elevacao', pavimento: f.id, escala: M.escalaElevacao, elementos: [elementoId('parede', pre(f) + l.label)],
      desenho: desenhoModulacao(l, R, {bh: E.S.config.bh, sistema: String(E.S.config.system ?? 'bloco'), junta: E.S.config.joint ?? 1, medidas: M.medidas,
        titulo: `Modulação da parede ${l.label}${multi ? ` - ${f.name}` : ''}`, el: pre(f) + l.label, aco: aco.get(f.id + '|' + l.key)!})
    });
    // seções da canaleta a 1:5, com as peças realmente usadas (sistema de blocos; o tijolo ecológico tem canaleta
    // própria): U nas vergas, contravergas e cintas; J no respaldo com laje de um lado só; U com fôrma lateral quando
    // a família não tem J
    if (E.S.config.system !== 'ecologico') {
      const tipos = secoesDeCanaleta(R, E.S.config.jotas);
      const fgk = Math.max(0, ...(E.alv?.levels ?? []).filter(L => L.f?.id === f.id && L.spec).map(L => L.spec!.fgk ?? 0));
      const base = {t: E.S.config.t, bh: E.S.config.bh, cob: E.S.calc?.cob ?? COB_ALVENARIA_PADRAO, barra: lerBarra(E.S.config.barraCinta ?? BARRA_CINTA_PADRAO) ?? {n: 1, phi: 10}, ...(fgk > 0 ? {fgk} : {})};
      const sec = {familia: 'Paredes' as const, tipo: 'secao' as const, pavimento: f.id, escala: 5, grupo: `canaleta|${f.id}`};
      for (const sj of tipos.Js) add({...sec, chave: `canaleta-J|${f.id}|${sj.nome}`, desenho: desenhoSecaoCanaleta({...base, tipo: 'J', laje: {nome: sj.nome, esp: sj.esp}, ...(sj.jota ? {jota: sj.jota} : {})}, `Seção do respaldo com bloco J${sj.jota ? ` ${sj.jota.nome}` : ''}${nome(f)}`)});
      if (tipos.forma) add({...sec, chave: `canaleta-U-forma|${f.id}`, desenho: desenhoSecaoCanaleta({...base, tipo: 'U-forma', laje: tipos.forma}, `Seção do respaldo em canaleta U com fôrma lateral${nome(f)}`)});
      if (tipos.U) add({...sec, chave: `canaleta-U|${f.id}`, desenho: desenhoSecaoCanaleta({...base, tipo: 'U'}, `Seção da canaleta U${nome(f)}`)});
    }
  });
  // Fundação: locação, radier (planta de armaduras) e seção típica com o arranque da alvenaria (1:20)
  const els = E.S.fund?.els, f0 = E.S.floors[0], R0 = f0 ? E.pag[f0.id] : undefined;
  const nomes = (k: 'radiers' | 'blocos' | 'sapatas' | 'baldrames', tipo: string) => ((els?.[k] ?? []) as {name: string}[]).map(x => elementoId(tipo, x.name));
  const fundIds = [...nomes('radiers', 'radier'), ...nomes('blocos', 'bloco'), ...nomes('sapatas', 'sapata'), ...nomes('baldrames', 'baldrame'), ...(arranquesDoTerreo(E).length ? [elementoId('arranque', ARRANQUES)] : [])];
  if (inc.fundacao && R0 && els && [els.blocos, els.sapatas, els.baldrames, els.radiers].some((a: unknown[] | undefined) => a?.length))
    add({chave: 'locacao', familia: 'Fundação', tipo: 'planta', pavimento: null, escala: M.escalaPlanta, elementos: fundIds,
      desenho: desenhoFundacao(R0, {blocos: [], sapatas: [], baldrames: [], radiers: [], ...(els as Partial<ElementosFundacao>)}, E.fund ?? null, E.S.fund as ParamFund)});
  if (inc.fundacao && R0 && els?.radiers?.length) {
    const Fp = E.S.fund!, arr = arranquesDasParedes(R0, Fp, E.S.config.esperaPhi).detalhe[0] ?? null;
    for (const el of els.radiers) {
      const R = (E.fund?.radiers ?? []).find(r => r.el?.id === el.id);
      add({chave: `radier|${el.name}`, familia: 'Fundação', tipo: 'planta', pavimento: null, escala: M.escalaPlanta, elementos: [elementoId('radier', el.name)], desenho: desenhoArmaduraRadier(el, R, R0, Fp, `Planta de armaduras do radier ${el.name}`)});
    }
    const r0 = els.radiers[0]!, R = (E.fund?.radiers ?? []).find(r => r.el?.id === r0.id);
    add({chave: 'radier-secao', familia: 'Fundação', tipo: 'secao', pavimento: null, escala: 20, elementos: fundIds.filter(x => x.startsWith('arranque|')),
      desenho: desenhoSecaoRadier({h: R?.h ?? r0.h ?? Fp.radH ?? 12, bb: Fp.radBb ?? 25, hb: Fp.radHb ?? 30, cob: Fp.cob ?? 4.5, t: E.S.config.t, arranque: arr}, 'Seção típica do radier com o arranque da alvenaria')});
  }
  // Detalhamento dos blocos, sapatas e sapatas corridas (pedido do dono, 23/11/2026; as estacas ficam fora)
  if (inc.fundacao && E.fund) {
    const F = E.fund, rowsF = F.bars ?? [], cobF = F.Fp?.cob ?? 4.5, bBF = F.Fp?.bB ?? 20;
    for (const g of gruposDeBlocos(F.blocks ?? [], rowsF)) add({chave: `bloco|${g.nomes.join(',')}`, familia: 'Fundação', tipo: 'secao', pavimento: null, escala: ESCALA_SECAO, elementos: g.nomes.map(n => elementoId('bloco', n)), desenho: desenhoBloco(g.nomes, g.bl, rowsF, cobF)});
    for (const g of gruposDeSapatas(F.sapatas ?? [], rowsF)) add({chave: `sapata|${g.nomes.join(',')}`, familia: 'Fundação', tipo: 'secao', pavimento: null, escala: ESCALA_SECAO, elementos: g.nomes.map(n => elementoId('sapata', n)), desenho: desenhoSapata(g.nomes, g.sp, rowsF, cobF, bBF)});
    for (const r of (F.beams ?? []).filter(b => b.corr && b.Bc && b.mt)) add({chave: `corrida|${r.vb.name}`, familia: 'Fundação', tipo: 'secao', pavimento: null, escala: ESCALA_SECAO, elementos: [elementoId('baldrame', r.vb.name)], desenho: desenhoSapataCorrida(r, rowsF, cobF)});
  }
  // Formas por pavimento
  const conc = E.conc;
  if (inc.formas) for (const f of E.S.floors) {
    const R = E.pag[f.id]; if (!R || (!R.slabs.length && !R.beams.length && !R.pillars.length && !f.stairs?.length)) continue;
    add({chave: `formas|${f.id}`, familia: 'Formas', tipo: 'planta', pavimento: f.id, escala: M.escalaPlanta, elementos: [...lajesDe(f), ...vigasDe(f)],
      desenho: desenhoFormas(R, f, `Planta de formas${nome(f)}`, E.S.config, {base: bases[f.id], lajes: (E.conc?.slabs ?? []).filter(r => r.p?.f?.id === f.id)})});
  }
  if (inc.armacao && conc) {
    // Lajes: armação por pavimento; treliçadas com planta de vigotas, seção típica (1:10), tabelas e o detalhe de cada vigota
    for (const f of E.S.floors) {
      const R = E.pag[f.id], lajes = (conc.slabs ?? []).filter(r => r.p?.f?.id === f.id && r.dirs);
      if (!R || !lajes.length) continue;
      const lj = {familia: 'Lajes' as const, pavimento: f.id, elementos: lajesDe(f)};
      add({...lj, chave: `armacao|${f.id}`, tipo: 'planta', escala: M.escalaPlanta, desenho: desenhoArmacaoLajes(R, lajes, conc.bars ?? [], pre(f), `Armação das lajes${nome(f)}`)});
      const tipos = vigotasDosPaineis(lajes, pre(f), conc.bars ?? []);
      if (tipos.length) {
        add({...lj, chave: `vigotas|${f.id}`, tipo: 'planta', escala: M.escalaPlanta, desenho: desenhoPlantaVigotas(R, tipos, `Planta de vigotas${nome(f)}`, telasNegativas(lajes))});
        add({...lj, chave: `trelicada-secao|${f.id}`, tipo: 'secao', escala: 10, desenho: desenhoSecaoTrelicada(tipos[0]!, `Seção típica da laje treliçada${nome(f)}`)});
        add({...lj, chave: `trelicada-tabelas|${f.id}`, tipo: 'tabela', escala: M.escalaPlanta, desenho: desenhoTabelasTrelicadas(tabelasTrelicadas(tipos, lajes), `Quantitativos da laje treliçada${nome(f)}`)});
        for (const t of tipos) add({...lj, chave: `vigota|${f.id}|${t.nome}`, tipo: 'detalhe', escala: M.escalaPlanta, grupo: `vigotas|${f.id}`, elementos: [elementoId('laje', pre(f) + t.laje)], desenho: desenhoVigota(t)});
      }
    }
    // Escadas: planta do lance na escala das plantas e o corte longitudinal a 1:25; patamares em planta a 1:25
    const rows = barrasDoProjeto(E), vigas = vigasParaDetalhe(E.S, conc, E.fund ?? null, bases);
    const pavDe = (el: string) => (multi ? E.S.floors.find(f => el.startsWith(f.name + ' · '))?.id ?? null : f0?.id ?? null);
    for (const {g, arr} of escadasParaDetalhe(E)) {
      const x = {familia: 'Escadas' as const, pavimento: pavDe(g.el), elementos: [elementoId('escada', g.el)]};
      add({...x, chave: `escada-planta|${g.el}`, tipo: 'planta', escala: M.escalaPlanta, desenho: desenhoPlantaEscada(g, rows, `Planta da escada ${g.el}`)});
      add({...x, chave: `escada-corte|${g.el}`, tipo: 'corte', escala: ESCALA_SECAO, desenho: desenhoCorteEscada(g, rows, `Corte longitudinal da escada ${g.el}`, arr)});
    }
    for (const P of patamaresParaDetalhe(E, bases)) add({chave: `patamar|${P.el}`, familia: 'Escadas', tipo: 'planta', pavimento: pavDe(P.el), escala: ESCALA_SECAO, elementos: [elementoId('patamar', P.el)], desenho: desenhoPatamar(P, rows, `Patamar ${P.el}`)});
    // Vigas: elevação na escala das plantas e a seção A-A a 1:25 (padrão do escritório), em duas viewports de grupo
    const baldrames = new Set(((els?.baldrames ?? []) as {name: string}[]).map(b => b.name));
    const daViga = (V: VigaDetalhe) => (baldrames.has(V.el) ? {pavimento: null, elementos: [elementoId('baldrame', V.el)]} : {pavimento: pavDe(V.el), elementos: [elementoId('viga', V.el)]});
    // uma viewport de vigas e uma de seções por pavimento (os baldrames, na da fundação)
    const grupoViga = (V: VigaDetalhe, g: string) => `${g}|${daViga(V).pavimento ?? 'fundacao'}`;
    for (const V of vigas) add({chave: `viga|${V.el}`, familia: 'Vigas', tipo: 'elevacao', escala: M.escalaPlanta, grupo: grupoViga(V, 'vigas'), ...daViga(V), desenho: desenhoViga(V, rows)});
    for (const V of vigas) add({chave: `viga-secao|${V.el}`, familia: 'Vigas', tipo: 'secao', escala: ESCALA_SECAO, grupo: grupoViga(V, 'secoes-vigas'), ...daViga(V), desenho: desenhoSecaoViga(V, rows)});
  }
  // Vistas 3D (opacas e transparentes, de sudeste e de noroeste), sem escala
  if (inc.vistas3d) vistas3D(cenaDoProjeto(E)).forEach((d, i) => add({chave: `vista3d|${i}`, familia: 'Vistas 3D', tipo: 'perspectiva', pavimento: null, escala: escalaQueCabe(d), desenho: d}));
  return out;
}

/**
 * Armadura de cada parede (chave "pavimento|linha"): verticais (com a espera para o pavimento de cima quando há) e
 * horizontais (cintas, vergas e contravergas de alvenaria armada). O mesmo cálculo alimenta o desenho da modulação
 * e o quadro de ferros. Pontos de graute de quina ou encontro contam só na parede dona (a primeira, como marca o
 * motor); nas outras, o desenho indica a dona.
 */
export function acoDasParedes(E: Pick<EntradaEntregaveis, 'S' | 'pag'> & {alv?: (Pick<ResultadoAlvenaria, 'vergas' | 'contra'> & Partial<Pick<ResultadoAlvenaria, 'levels'>>) | null}): Map<string, AcoDaParede> {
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
      // canaletas armadas ao cisalhamento no plano (motor: plano.canaletas e plano.hor), em qualquer nível deste pavimento
      const cisalhamento = new Map<number, {phi: number; A: number}>();
      for (const L of E.alv?.levels ?? []) if (L.f?.id === f.id) for (const r of L.rows) {
        const pl = r.plano; if (r.p.l?.key !== l.key || !pl?.hor || !pl.canaletas) continue;
        for (const j of pl.canaletas.fiadas) { const v = cisalhamento.get(j - 1); if (!v || pl.hor.A > v.A) cisalhamento.set(j - 1, {phi: pl.hor.phi, A: pl.hor.A}); }
      }
      const H = barrasHorizontais(l, el, {inicio: V.linhas.length + 1, esperaPhi: C.esperaPhi, barraCinta: C.barraCinta, cob: E.S.calc?.cob, apoio: C.apoio, rep,
        vergas: daParede(E.alv?.vergas, l), contras: daParede(E.alv?.contra, l), cisalhamento});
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

/** cena das vistas 3D: pavimentos paginados (com as repetições) e a fundação lançada */
export function cenaDoProjeto(E: EntradaEntregaveis): Cena3D {
  const C = E.S.config, fund = E.S.fund;
  return {
    pavs: E.S.floors.filter(f => E.pag[f.id]).map(f => ({id: f.id, nome: f.name, repete: f.repeat || 1, R: E.pag[f.id]!, escadas: f.stairs ?? []})),
    C: {bh: C.bh, joint: C.joint ?? 1, wallH: C.wallH ?? 280, espelho: C.espelho},
    fund: fund?.els ? {els: {blocos: [], sapatas: [], baldrames: [], radiers: [], ...(fund.els as Partial<ElementosFundacao>)}, K: E.fund ?? null, Fp: fund as ParamFund} : null
  };
}
