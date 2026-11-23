/**
 * Descida de cargas e dimensionamento da alvenaria estrutural (NBR 16868-1:2020, NBR 6120:2019, NBR 6123:2023):
 * cargas de lajes, escadas e vigas, grupos de paredes, vento e desaprumo, compressão, flexão fora do plano,
 * cisalhamento e tração no plano, especificação de materiais por nível, vergas, contravergas e coxins.
 *
 * Convertido de motor/alvenaria.js (protótipo 0.11.0) para TypeScript estrito, com as mesmas contas na mesma ordem
 * (resultado idêntico, conferido em teste). Unidades do motor: geometria em cm, esforços em m e kN, tensões em MPa.
 * As paredes vêm tipadas da paginação (Linha); o arquivo de projeto e alguns resultados intermediários seguem como `any`.
 */
/* eslint-disable @typescript-eslint/no-explicit-any */
import {fmt} from '../unidades';
import {FBK_COMERCIAIS, TABELA_3_2, especificacao, faixaArgamassa} from '../alvenaria/materiais';
import {armaduraParedeArmada, armaduraTracaoFlexao, balancoAba, fatorK, momentoSegundaOrdem, secaoComAbas, type Aba} from '../alvenaria/flexocompressao';
import {verificarCargaConcentrada} from '../alvenaria/concentradas';
import {coeficientes, tipoDeEdificacao, type Coeficientes} from '../alvenaria/combinacoes';
import {armaduraJuntasVigaParede, armaduraVigaParede, bracoVigaParede, ehVigaParede, type JuntasVigaParede} from '../alvenaria/vigaParede';
import {aberturaDesprezivel, encontroAmarrado, interacaoEntreGrupos, verificarInterfaceGrupo, type InterfaceGrupo} from '../alvenaria/grupos';
import {RODADAS_PORTICO_PADRAO, resolverPorticos, resolverPorticosTorcao, type BarraPortico, type CasoTorcao, type EsforcosBarra, type NoPortico, type PlanoPortico} from '../alvenaria/portico';
import {alturaEfetiva, comprimentoMinimoTravamento, esbeltezMaxima} from '../alvenaria/compressao';
import {paredeDoBloco, areaBarra, armaduraMinimaParede, areaGrauteCanaleta, areaGrauteFuro, verificarAncoragemApoio, verificarArmaduraMaxima, verificarArmaduraMinimaParede, verificarCobrimento, verificarDiametro, verificarEspacoEntreBarras, type VerifDetalhe} from '../alvenaria/detalhamento';
import {DILATACAO_MAXIMA, espacamentoMaximoJuntaControle, lerBarraTexto, taxaArmaduraHorizontal} from '../alvenaria/juntas';
import {armaduraCisalhamento, escolherArmaduraHorizontal, escolherEstribo, fiadasCisalhamento, fiadasSemCanaleta, type EstriboAlvenaria, type ResultadoCisalhamento} from '../alvenaria/cisalhamento';
import {FAMILIES, floorHeight, inRect, lineAt, onLine, stairInfo, type AberturaLinha, type InfoEscada, type Linha} from './paginacao';
import type {Escada, Pavimento, Viga} from '../tipos';

/** Linha (parede) produzida pela paginação. */
type LinhaPag = Linha;
/** Pavimento do arquivo de projeto. */
type Pav = any;

// ---------------------------------------------------------------------------------------------------------------
// materiais (Parsekian & Medeiros, Tabela 3.2; NBR 16868-1)

export const FBK_LIST: number[] = [...FBK_COMERCIAIS];
/** [f_bk, f_a, f_gk, f_pk, f_pk*] em MPa — Tabela 3.2 (blocos de concreto, valores indicativos a confirmar por ensaio) */
export const TAB32: number[][] = TABELA_3_2.map(r => [...r]);
export interface EspecMat { fbk: number; fa: number; fgk: number; fpk: number; fpks: number; tab: boolean; }
/** especificação de referência para um f_bk (interpola f_pk e f_pk* entre linhas) */
export function matSpec(fbk: number): EspecMat {
  const e = especificacao(fbk);
  return {fbk, fa: e.fa, fgk: e.fgk, fpk: e.fpk, fpks: e.fpkCheio, tab: e.tabelado};
}
export const fpkRatio = (fbk: number): number => matSpec(fbk).fpk / fbk;
/** faixa da argamassa (tabela de f_vk e f_tk da NBR 16868-1) */
export const argOf = (fa: number): number => faixaArgamassa(fa);
export interface FaixaArgamassa { lab: string; fv0: number; fvMax: number; ftN: number; ftP: number; }
/** f_vk0, f_vk,máx e f_tk (normal e paralela às juntas) por faixa de resistência da argamassa (NBR 16868-1) */
export const ARG: FaixaArgamassa[] = [
  {lab: '1,5 a 3,4 MPa', fv0: 0.10, fvMax: 1.0, ftN: 0.10, ftP: 0.20},
  {lab: '3,5 a 7,0 MPa', fv0: 0.15, fvMax: 1.4, ftN: 0.20, ftP: 0.40},
  {lab: 'acima de 7,0 MPa', fv0: 0.35, fvMax: 1.7, ftN: 0.25, ftP: 0.50}
];
/** barras CA-50 usadas na alvenaria (cm²) */
export const BARS: {d: number; A: number}[] = [{d: 6.3, A: 0.312}, {d: 8, A: 0.503}, {d: 10, A: 0.785}, {d: 12.5, A: 1.227}, {d: 16, A: 2.011}];
/** barras da alvenaria armada: mínimo Ø8 (decisão do revisor de 11/11/2026: não se usa Ø6,3 em alvenaria estrutural) */
export const BARS_ALVENARIA = BARS.filter(b => b.d >= 8);
/**
 * Platibanda: a parede passa da laje principal que a apoia (sem laje no topo). Devolve o nível da laje mais alta que
 * apoia a parede abaixo do topo e a altura da platibanda acima dela (cm), ou null (parede com laje no topo, sem laje,
 * ou só lajes de nível intermediário). Lajes de nível intermediário (patamares) não contam como travamento.
 */
export function alturaPlatibanda(l: Pick<Linha, 'top' | 'sup'>): {laje: number; hp: number} | null {
  const princ = (l.sup ?? []).filter(x => !x.s.nv);
  if (!princ.length || princ.some(x => x.s.level >= l.top - 1)) return null;
  const laje = Math.max(...princ.map(x => x.s.level));
  return laje > 0 ? {laje, hp: l.top - laje} : null;
}
/** treliça plana de junta (CA-60), 2 fios longitudinais */
export const TRELICAS: {nome: string; d: number; A: number}[] = [
  {nome: 'treliça plana Ø4,2', d: 4.2, A: 2 * 0.139}, {nome: 'treliça plana Ø5,0', d: 5.0, A: 2 * 0.196}, {nome: 'treliça plana Ø6,0', d: 6.0, A: 2 * 0.283}
];
/** NBR 6123, Tabela 1: parâmetros b e p por categoria de rugosidade e classe da edificação */
export const S2TAB: Record<string, Record<string, [number, number]>> = {
  I: {A: [1.10, 0.06], B: [1.11, 0.065], C: [1.12, 0.07]}, II: {A: [1.00, 0.085], B: [1.00, 0.09], C: [1.00, 0.10]},
  III: {A: [0.94, 0.10], B: [0.94, 0.105], C: [0.93, 0.115]}, IV: {A: [0.86, 0.12], B: [0.85, 0.125], C: [0.84, 0.135]},
  V: {A: [0.74, 0.15], B: [0.73, 0.16], C: [0.71, 0.175]}
};
/** fator de rajada F_r (categoria II) por classe */
export const FR: Record<string, number> = {A: 1.00, B: 0.98, C: 0.95};

// ---------------------------------------------------------------------------------------------------------------
// lajes: peso próprio, direção e cargas (NBR 6120:2019)

export interface UsoLaje { k: string; lab: string; q: number | null; }
/** cargas variáveis (kN/m²) da NBR 6120:2019; conferir a Tabela 10 para outros usos */
export const USOS: UsoLaje[] = [
  {k: '', lab: 'Padrão do projeto', q: null},
  {k: 'res', lab: 'Residencial: dormitório, sala, cozinha (1,5)', q: 1.5},
  {k: 'serv', lab: 'Banheiro, área de serviço, lavanderia (2,0)', q: 2.0},
  {k: 'corr', lab: 'Corredor / escada de uso comum (3,0)', q: 3.0},
  {k: 'cob', lab: 'Cobertura só com acesso para manutenção (1,0)', q: 1.0},
  {k: 'gar', lab: 'Garagem de veículos leves (3,0)', q: 3.0}
];
/** kN/m² típicos de painel alveolar por altura — conferir catálogo */
export const ALV_PP: Record<string, number> = {15: 2.4, 20: 3.0, 26.5: 3.8, 32: 4.4};
/** tipos de laje armados numa direção */
export const ONEWAY = ['tre1', 'prelaje', 'alveolar', 'premoldada'];

export interface LajeMotor {
  id: string; name: string; tipo?: string; esp: number; level: number; uso?: string; dir?: string;
  x1: number; y1: number; x2: number; y2: number;
  g?: number | null; q?: number | null; pp?: number | null;
  /** treliçadas e alveolares */ capa?: number; ie?: number; bw?: number; ench?: string;
  /** alveolar: capacidade do catálogo (kN/m²) */ capAdm?: number | string | null;
  nv?: string;
  /**
   * laje unidirecional: borda engastada na direção das nervuras (Bastos 11.1 b; revisor, 23/11/2026). 'ini' = borda de
   * menor coordenada (x1 ou y1), 'fim' = a de maior, 'ambos'. Sem o campo, apoiada nas duas bordas (p·ℓ/2 de cada lado)
   */
  engaste?: 'ini' | 'fim' | 'ambos';
}
/**
 * fração do vão de uma laje unidirecional que descarrega na borda de menor coordenada (Bastos 11.1): apoiada-apoiada e
 * engastada-engastada 0,5 (p·ℓ/2); engastada-apoiada 0,62 no engaste e 0,38 no apoio (5/8 e 3/8 da viga contínua)
 */
export function fracaoBordaInicial(engaste?: LajeMotor['engaste']): number {
  return engaste === 'ini' ? 0.62 : engaste === 'fim' ? 0.38 : 0.5;
}
export interface CargasLaje { pp: number; g: number; G: number; Q: number; escada?: {G: number; Q: number}; }

/** peso próprio da laje (kN/m²) */
export function slabPP(sl: Partial<LajeMotor>, P: ParamCalc): number {
  const t = sl.tipo || 'macica', h = sl.esp!;
  if (sl.pp != null && t !== 'macica' && t !== 'prelaje') return sl.pp;
  if (t === 'premoldada') return 2.0;
  if (t === 'tre1' || t === 'tre2') {
    const hf = sl.capa ?? 4, e = sl.ie ?? 42, bw = sl.bw ?? 9, hn = Math.max(0, h - hf);
    const fr = t === 'tre1' ? bw / e : (2 * bw / e - bw * bw / (e * e));
    const ench = (sl.ench === 'ceramica' ? 0.08 : 0.003) * hn * (1 - fr);
    return P.gConc * (hf + hn * fr) / 100 + ench;
  }
  if (t === 'alveolar') return (ALV_PP[h] ?? 0.155 * h) + P.gConc * (sl.capa ?? 0) / 100;
  return P.gConc * h / 100;
}
/** direção de armação: a escolhida, a do menor vão para lajes unidirecionais, ou em cruz */
export function slabDir(sl: LajeMotor): 'bi' | 'x' | 'y' {
  if (sl.dir === 'x' || sl.dir === 'y') return sl.dir;
  if (ONEWAY.includes(sl.tipo!)) return Math.abs(sl.x2 - sl.x1) <= Math.abs(sl.y2 - sl.y1) ? 'x' : 'y';
  return 'bi';
}
/** cargas características da laje (kN/m²) */
export function slabLoads(sl: LajeMotor, P: ParamCalc): CargasLaje {
  const pp = slabPP(sl, P);
  const g = sl.g ?? P.gRev;
  const u = USOS.find(x => x.k === sl.uso);
  const q = sl.q ?? (u && u.q != null ? u.q : P.qUso);
  return {pp, g, G: pp + g, Q: q};
}

// ---------------------------------------------------------------------------------------------------------------
// parâmetros

export interface ParamCalc {
  gRev: number; qUso: number; pPar: number; grupos: boolean; vento: boolean; V0: number; S1: number; S3: number; cat: string; classe: string;
  Ca: number; cp: number; arco: boolean; contraMode: string; armPref: string; cob: number; arg: string | number; argLateral: boolean; aliq: number;
  grautComp: boolean; matLv: Record<string, Record<string, number | string>>; gConc: number; gGraute: number; fpkEco: number; fbkMin: number;
  qEscada: number; vergaMax: number; desaprumo: boolean;
  /**
   * cisalhamento armado (NBR 16868-1, 11.4.3): estribos nas vergas de 2 ou mais fiadas e armadura horizontal nas
   * paredes de contraventamento. Ausente = ligado; false só reproduz o critério da 0.11.0 (testes de equivalência).
   */
  cisalhamentoArmado?: boolean;
  /**
   * avisos de disposições construtivas da NBR 16868-1 (juntas de controle e de dilatação, detalhamento da seção 12).
   * Ausente = ligado; false só reproduz os avisos da 0.11.0 (testes de equivalência).
   */
  avisosConstrutivos?: boolean;
  /**
   * flexocompressão pela NBR 16868-1:2020 (lote 3): K·R no plano quando a extremidade não é travada por flange (11.5.2),
   * armadura com f_s = 0,5·f_yd e 2ª ordem para λ > 16 (11.5.3 e 11.5.4) e armadura mínima de parede armada (12.2).
   * Ausente = ligado; false só reproduz o critério da 0.11.0 (testes de equivalência).
   */
  flexoArmada?: boolean;
  /**
   * abas nos painéis de contraventamento (NBR 16868-1, 10.1.3): paredes transversais amarradas nas pontas do trecho
   * entram na inércia (rateio das ações horizontais) e no módulo resistente, com balanço até 6·t de cada lado.
   * Ausente = ligado; false só reproduz o critério da 0.11.0 (t·L³/12, testes de equivalência).
   */
  abasContraventamento?: boolean;
  /**
   * coxins pela NBR 16868-1, 11.2.4 (lote 4): σ_d com a tensão já aplicada à parede e k = √(A2/A1) ≤ 2,0 no coxim
   * grauteado. Ausente = ligado; false só reproduz o critério da 0.11.0 (1,2·f_pk* / γm, sem a tensão prévia).
   */
  concentradaNbr?: boolean;
  /**
   * altura efetiva com travamento lateral transversal (NBR 16868-1, 9.4.1 b, lote 4): h_e = min(h; 0,7·√(h·α_h·ℓ)) nos
   * trechos com parede de travamento numa ou nas duas pontas. Ausente = ligado; false reproduz a 0.11.0 (h_e = h).
   */
  alturaEfetivaLateral?: boolean;
  /**
   * esbeltez máxima de 30 no trecho armado (NBR 16868-1:2020; Bastos, Tabela 20), decisão do revisor de 23/11/2026:
   * o trecho que recebe armadura vertical de cálculo passa a λ ≤ 30 (24 na não armada). Ausente = ligado; false
   * reproduz a 0.11.0 (λ ≤ 24 em toda parede, 30 só na casa térrea de 9 cm).
   */
  esbeltezArmada?: boolean;
  /**
   * combinações últimas pela NBR 16868-1 (8.9.8, Tabelas 6 e 7, lote 4): tipo da edificação ('auto' pela maior carga
   * acidental, 1 ou 2) e ψ0 das cargas acidentais pelo grupo de uso do projeto. 'auto' é o padrão; combinacoesNbr =
   * false reproduz a 0.11.0 (γ = 1,4 em tudo, ψ0 = 0,5, e só o vento como principal no plano).
   */
  tipoEdificacao?: 1 | 2 | 'auto'; combinacoesNbr?: boolean;
  /**
   * contraventamento por pórtico equivalente (Bastos 12.4.2, lote 4): trechos como pilares, faixas sobre as aberturas
   * como vigas, planos ligados pelas lajes; dá V, M e a força normal dos trechos e os esforços do vento nas vergas.
   * Ausente = ligado; false reproduz a 0.11.0 (paredes isoladas, rateio pela inércia).
   */
  porticos?: boolean;
  /**
   * vigas-parede (NBR 16868-1, 11.3.6; item 15 do plano Bastos): vergas e faixas sobre as aberturas com vão/altura < 3
   * usam braço 2/3·h ≤ 0,7 do vão livre, verificam a compressão no topo e recebem a recomendação de armadura nas juntas.
   * Ausente = ligado; false reproduz a 0.11.0.
   */
  vigasParede?: boolean;
  /**
   * S2 com o patamar da NBR 6123:2023 (Tabela 3 e 5.3.3): abaixo de 5 m vale o de 5 m, e na categoria V o S2 é constante
   * até 10 m. Ausente = ligado; false reproduz a 0.11.0 (S2 pela fórmula até 1 m).
   */
  s2Nbr2023?: boolean;
  /**
   * grupos de paredes pela NBR 16868-1, 9.6 (conferência de 23/11/2026): só encontros com amarração direta (sem junta a
   * prumo na paginação) ligam paredes no grupo e dão aba ao contraventamento, e o cisalhamento nas interfaces do grupo
   * é verificado (f_vk = 0,60 MPa). Ausente = ligado; false reproduz a 0.11.0.
   */
  gruposNbr?: boolean;
  /**
   * peso do graute somado ao das paredes (NBR 6120:2019, Tabela 2, nota; revisor, 23/11/2026): furos e canaletas
   * grauteados da paginação e, por rodadas, o grauteamento para compressão. Ausente = ligado; false reproduz a 0.11.0
   */
  pesoGraute?: boolean;
  /** uso interno: graute para compressão por trecho ("nível|trecho") da rodada anterior, para o peso */ _grautePeso?: Record<string, number>;
  /** aberturas pequenas desconsideradas na interação dos grupos (NBR 16868-1, 9.6). Ausente = ligado */ aberturasPequenas?: boolean;
  /**
   * taxa de interação entre grupos ligados por aberturas (Bastos 11.4.3), de 0 (grupos isolados, padrão) a 1: fração da
   * diferença de carga por metro entre os grupos que é uniformizada em cada pavimento
   */
  taxaInteracao?: number;
  /** uso interno: rigidez relativa por trecho ("nível|trecho") e das vigas por nível, da rodada anterior do pórtico */ _Eporticos?: Record<string, number>; _EvigaNivel?: Record<number, number>; _EscalaPortico?: number;
  /** uso interno: graute mínimo por trecho ("nível|trecho") na última rodada do pórtico (não tirar o graute da anterior) */ _grauteMin?: Record<string, number>;
  /** número máximo de rodadas do pórtico equivalente (decisão do revisor, 23/11/2026: o usuário escolhe; padrão 3, entre 2 e 10) */ rodadasPorticoMax?: number;
  /** efeitos de vizinhança no vento (NBR 6123:2023, 6.1.4): excentricidade 0,15 em vez de 0,075 da dimensão perpendicular ao vento */ vizinhancaVento?: boolean;
  [k: string]: unknown;
}
/** nome usado pelo módulo de concreto */
export type ParamAlvenaria = ParamCalc;
/** valores padrão da aba Alvenaria */
export function defaultCalc(sys?: string): ParamCalc {
  return {gRev: 1.0, qUso: 1.5, pPar: sys === 'ecologico' ? 2.1 : 2.4,
    grupos: true, vento: true, V0: 35, S1: 1.0, S3: 1.0, cat: 'IV', classe: 'A', Ca: 1.3, cp: 1.0,
    arco: false, contraMode: 'minima', armPref: 'barras', cob: 5, arg: 'auto', argLateral: false, aliq: 0.5, grautComp: true, matLv: {}, gConc: 25, gGraute: 22,
    fpkEco: 1.5, fbkMin: 4, qEscada: 2.5, vergaMax: sys === 'ecologico' ? 3 : 2, desaprumo: true};
}

// ---------------------------------------------------------------------------------------------------------------
// apoios das lajes e faixas de carga

export interface Faixas { G: Float64Array; Q: Float64Array; }
export interface ApoioLaje {
  type: 'line' | 'beam'; o: 'H' | 'V'; x1: number; y1: number; x2: number; y2: number; L: number; off: number; slab: Faixas;
  /** parede (type = 'line') */ l?: LinhaPag;
  /** viga da paginação (type = 'beam'): {bm, bo, top, loads} */ b?: any;
  /** extremidades da viga: paredes de apoio */ ends?: {l: LinhaPag; d: number; share: number}[][];
}
/** um apoio só sustenta a laje se estiver na altura dela: parede que chega ao nível da laje; viga com topo nesse nível */
export const supOK = (s: Pick<ApoioLaje, 'type' | 'b' | 'l'>, sl: {level: number}): boolean => s.type === 'beam' ? Math.abs(s.b.top - sl.level) <= 1.5 : s.l!.top >= sl.level - 1.5;

export const fmt3 = (n: number): string => String(Math.round(n * 1000) / 1000).replace('.', ',');

// ---------------------------------------------------------------------------------------------------------------
// vento (NBR 6123)

/** pressão dinâmica q(z) em kN/m², com S2 = b·F_r·(z/10)^p */
/**
 * Pressão dinâmica q = 0,613·V_k² (N/m², devolvida em kN/m²), V_k = V0·S1·S2·S3, S2 = b_m·F_r·(z/10)^p (NBR 6123:2023,
 * 4.2 e 5.3.3, Tabelas 1 e 2). Altura mínima de S2 (Tabela 3 e 5.3.3): 5 m (linha "< 5" da tabela) e, na categoria V,
 * S2 constante até 10 m; com s2Nbr2023 = false, a 0.11.0 (sem o patamar, z ≥ 1 m).
 */
export function pressaoDinamica(P: Pick<ParamCalc, 'cat' | 'classe' | 'V0' | 'S1' | 'S3'> & {s2Nbr2023?: boolean}): (z: number) => number {
  const [bS2, pS2] = (S2TAB[P.cat] || S2TAB.IV!)[P.classe] || [0.86, 0.12];
  const zMin = P.s2Nbr2023 === false ? 1 : P.cat === 'V' ? 10 : 5;
  return zz => { const S2 = bS2 * FR[P.classe]! * Math.pow(Math.max(zz, zMin) / 10, pS2); return 0.613 * Math.pow(P.V0 * P.S1 * S2 * P.S3, 2) / 1000; };
}

// ---------------------------------------------------------------------------------------------------------------
// vergas e contravergas armadas (NBR 16868-1, flexão simples e cisalhamento)

export interface ResVergaArmada {
  b: number; h: number; d: number; Md: number; Vd: number; fd: number; ok: boolean; why?: string;
  Mmax?: number; x?: number; z?: number; fyd?: number; AsCalc?: number; AsMin?: number; As?: number;
  sol?: {txt: string; A: number}; rho?: number; fvk?: number; tau?: number; fvd?: number;
  /** A_s necessária com o tirante do vento na faixa sobre a abertura (pórtico equivalente) */ AsVento?: number;
  /** armadura de cisalhamento (vigas de 2 ou mais fiadas, ou quando τ_vd > f_vd) */
  cis?: ResultadoCisalhamento; est?: EstriboAlvenaria;
  /**
   * viga-parede (NBR 16868-1, 11.3.6): vão efetivo/altura < 3. Braço z = 2/3·h ≤ 0,7 do vão livre, compressão na região
   * superior (y ≤ 2·(d − z)), mínima 0,10 %·b·d e a armadura recomendada nas juntas da zona inferior
   */
  vigaParede?: {lef: number; vao: number; z: number; yNec: number; yDisp: number; juntas: JuntasVigaParede};
}
/** vão da viga para a verificação de viga-parede (cm): efetivo para a razão vão/altura, livre para o limite 0,7 do braço */
export interface VaoViga { lef: number; vao: number; fiada: number; }
/**
 * Dados para o cisalhamento armado (NBR 16868-1, 11.4.3). Sem eles, designBeam mantém o critério da versão 0.11.0
 * (cisalhamento sem armadura transversal), usado pelos testes de equivalência.
 */
export interface OpcCisalhamento {
  /** fiadas da verga: com 2 ou mais, estribo mínimo obrigatório (11.4.3) */ fiadas: number;
  /** f_pk do prisma cheio (MPa), para V_s ≤ 0,4·b·d·√f_pk/γm */ fpk: number;
  /** f_gk do graute (MPa), para a armadura mínima */ fgk: number;
  /** passo dos furos (módulo da malha, cm): estribos dentro dos furos */ passo: number;
}
const GM = 2.0, FYD50 = 50 / 1.15, FYD60 = 60 / 1.15;
/** maior barra ao aumentar A_s da verga de 1 fiada só para o cisalhamento (mm; revisor, 22/11/2026) */
export const PHI_MAX_VERGA_1_FIADA = 12.5;
/**
 * Dimensiona verga ou contraverga de alvenaria armada: Md em kN·cm, Vd em kN, b e h em cm, f_d em kN/cm².
 * M_Rd,máx = 0,3·f_d·b·d²; z ≤ 0,95d; A_s,mín = 0,15%·b·d; f_vk = 0,35 + 17,5ρ ≤ 0,7 MPa (barras) ou f_vk0 (treliça).
 * Com `cis` (barras em canaleta): verga de 2 ou mais fiadas leva estribo, no mínimo a armadura mínima, e o calculado
 * quando τ_vd > f_vd (NBR 16868-1, 11.4.3; Bastos 10.5.4, exemplos 1 e 3); verga de 1 fiada com τ_vd > f_vd tenta
 * primeiro aumentar A_s, o que eleva f_vk e dispensa estribos (Bastos 10.5.4, exemplo 2, observação).
 */
export function designBeam(Md: number, Vd: number, b: number, h: number, fd: number, tipo: 'trelica' | 'barras', cob: number, arg: FaixaArgamassa, cis?: OpcCisalhamento, vao?: VaoViga): ResVergaArmada {
  const d = h - cob, res: ResVergaArmada = {b, h, d, Md, Vd, fd, ok: false};
  if (d <= 2) return {...res, ok: false, why: 'altura útil insuficiente'};
  const Mmax = 0.3 * fd * b * d * d; res.Mmax = Mmax;
  if (Md > Mmax) return {...res, ok: false, why: `M_d > M_Rd,máx = 0,3·f_d·b·d² = ${fmt(Mmax / 100)} kN·m`};
  const x = 1.25 * d * (1 - Math.sqrt(Math.max(0, 1 - Md / (0.5 * b * d * d * fd))));
  const fyd = tipo === 'trelica' ? FYD60 : FYD50;
  let z = Math.min(d - 0.4 * x, 0.95 * d), AsCalc = Md / (fyd * z), AsMin = 0.0015 * b * d;
  // viga-parede (NBR 16868-1, 11.3.6; Bastos 10.4.6): o M_Rd,máx de cima continua valendo (a favor da segurança)
  if (vao && ehVigaParede(vao.lef, h)) {
    const vp = armaduraVigaParede({Md: Md / 100, b, h, d, vao: vao.vao, fd: fd * 10, fyd: fyd * 10});
    // mínima de viga alta, 0,10 %·b·d (12.2; decisão do revisor de 23/11/2026: seguir a norma)
    z = vp.z; AsCalc = vp.AsCalc; AsMin = vp.AsMin;
    res.vigaParede = {lef: vao.lef, vao: vao.vao, z: vp.z, yNec: vp.yNec, yDisp: vp.yDisp, juntas: armaduraJuntasVigaParede(b, d, vao.lef, vao.fiada)};
    if (!vp.ok) { Object.assign(res, {x, z, fyd, AsCalc, AsMin, As: Math.max(AsCalc, AsMin)}); return {...res, ok: false, why: vp.why}; }
  }
  const As = Math.max(AsCalc, AsMin);
  Object.assign(res, {x, z, fyd, AsCalc, AsMin, As});
  let sol: {txt: string; A: number} | null = null;
  if (tipo === 'trelica') { tl: for (let n = 1; n <= 2; n++) for (const tr of TRELICAS) if (n * tr.A >= As - 1e-9) { sol = {txt: `${n} ${tr.nome} (CA-60)${n > 1 ? ' em juntas consecutivas' : ''}`, A: n * tr.A}; break tl; } }
  else { ob: for (const n of [1, 2]) for (const bb of BARS_ALVENARIA) if (n * bb.A >= As - 1e-9) { sol = {txt: `${n}Ø${String(bb.d).replace('.', ',')} CA-50`, A: n * bb.A}; break ob; } }
  if (!sol) return {...res, ok: false, why: 'armadura necessária acima do que cabe na peça'};
  res.sol = sol;
  const rho = Math.min(sol.A / (b * d), 0.02), fvk = tipo === 'trelica' ? arg.fv0 : Math.min(0.35 + 17.5 * rho, 0.7), tau = Vd / (b * d) * 10;
  Object.assign(res, {rho, fvk, tau, fvd: fvk / GM});
  if (cis && tipo === 'barras') {
    if (cis.fiadas >= 2) {
      const c = armaduraCisalhamento({Vd, b, d, fvd: fvk / GM, fpk: cis.fpk, fgk: cis.fgk, elemento: 'viga', minimaObrigatoria: true, gamaM: GM});
      res.cis = c;
      if (!c.ok) return {...res, ok: false, why: c.why};
      const est = escolherEstribo({Vs: c.Vs, d, aswMin: c.aswMin}, c.sMax, cis.passo);
      if (!est) return {...res, ok: false, why: `estribo de um ramo não atende A_sw/s = ${fmt(c.asw, 4)} cm²/cm com s ≤ ${fmt(c.sMax)} cm`};
      res.est = est; res.ok = true; return res;
    }
    if (tau > fvk / GM + 1e-9) {
      // 1 fiada: a menor armadura de barras iguais, até Ø12,5 (decisão do revisor, 22/11/2026), que leva f_vd ≥ τ_vd
      // (sem estribo na canaleta); se nada atende, a verga sobe para 2 fiadas
      let melhor: {txt: string; A: number} | null = null;
      for (const n of [1, 2]) for (const bb of BARS_ALVENARIA.filter(x => x.d <= PHI_MAX_VERGA_1_FIADA)) {
        const A = n * bb.A;
        if (A >= As - 1e-9 && Math.min(0.35 + 17.5 * Math.min(A / (b * d), 0.02), 0.7) / GM >= tau - 1e-9 && (!melhor || A < melhor.A)) melhor = {txt: `${n}Ø${String(bb.d).replace('.', ',')} CA-50`, A};
      }
      if (melhor) {
        const rho2 = Math.min(melhor.A / (b * d), 0.02), fvk2 = Math.min(0.35 + 17.5 * rho2, 0.7);
        Object.assign(res, {sol: melhor, rho: rho2, fvk: fvk2, fvd: fvk2 / GM, ok: true}); return res;
      }
    }
  }
  if (tau > fvk / GM + 1e-9) return {...res, ok: false, why: `τ_vd = ${fmt3(tau)} > f_vd = ${fmt3(fvk / GM)} MPa`};
  res.ok = true; return res;
}

// ---------------------------------------------------------------------------------------------------------------
// tipos do resultado

export interface Verif { k: string; ok: boolean; txt: string; arm?: boolean; warnOnly?: boolean; }
/** trecho de parede entre aberturas (painel de cálculo) */
export interface PainelCalc {
  key: string; l: LinhaPag; a: number; b: number; L: number; t: number; name: string;
  group?: GrupoParedes; ext?: boolean; lat?: {dir: 'x' | 'y'; share: number};
  /** seção no plano com abas (NBR 16868-1, 10.1.3): inércia (m⁴), menor módulo resistente (m³) e se há abas */
  secao?: {I: number; W: number; abas: boolean};
}
export interface GrupoParedes { name: string; panels: PainelCalc[]; }
export interface EscadaCargas {
  f: Pavimento; st: Escada; si: InfoEscada; Lh: number; width: number; cosA: number; pp: number; G: number; Q: number;
  edges: {nm: string; lev: number; Gk: number; Qk: number; apoio: string | null}[];
}
interface Lateral { B: number; ps: PainelCalc[]; sumI?: number; }
export interface PavimentoPreparado {
  f: Pav; res: any; lines: LinhaPag[]; Hf: number; own: Map<LinhaPag, Faixas & {Wl: Float64Array; n: number; /** parcela do graute em Wl (kN por faixa) */ Wg?: Float64Array}>;
  pts: {l: LinhaPag; d: number; G: number; Q: number; beam: any; b: number}[];
  allP: PainelCalc[]; groups: GrupoParedes[]; lat: {x: Lateral; y: Lateral}; Gself: number; sup: ApoioLaje[];
}
interface Nivel { i: number; f: Pav; F: PavimentoPreparado; r: number; name: string; z0: number; z1: number; Fx?: number; Fy?: number; }
/** verificação de um painel num nível */
export interface LinhaVerif {
  p: PainelCalc; NG: number; NQ: number; nG?: number; nQ?: number;
  h?: number; /** altura efetiva com travamento lateral (9.4.1 b), quando menor que h, e quantas pontas travadas */ he?: number; travadas?: number; lam?: number; R?: number; gmW?: number; checks: Verif[]; sd?: number; fpkReq?: number;
  /** f_pk necessário com o trecho totalmente grauteado: K = 2,0 na flexão fora do plano (NBR 16868-1, 11.5.2) */ fpkReqG?: number;
  fora?: {w: number; Mk: number; sc: number; tens: number; ftd: number; AsM: number; sp: number | null;
    /** armadura necessária (cm²/m), antes da mínima do 12.2; AsM é a armadura a dispor */ AsNec?: number} | null; foraBar?: string;
  /** platibanda acima da laje que trava a parede: altura (cm), nível da laje (cm), esbeltez e vento em balanço */
  /** trecho armado só para a esbeltez (24 < λ ≤ 30): armadura vertical mínima do 12.2 */ armEsbeltez?: {AsM: number; sp: number; barra: string};
  plat?: {hp: number; laje: number; lam: number; w: number; Mk: number; tens: number; ftd: number; AsM: number; sp: number | null} | null; platBar?: string;
  plano?: {V: number; M: number; tau: number; fvd: number; fvk: number; sc: number; st: number; ftd: number; As: number;
    /** pórtico equivalente: força normal do efeito de pórtico por metro de trecho (kN/m) */ N?: number; portico?: boolean;
    /** τ_vd > f_vd: armadura horizontal de cisalhamento (NBR 16868-1, 11.4.3) */ cis?: ResultadoCisalhamento; hor?: EstriboAlvenaria & {fiadas: number} | null;
    /** fiadas da parede (a partir de 1) com a canaleta armada ao cisalhamento, e as que ainda não foram lançadas */ canaletas?: {fiadas: number[]; faltam: number[]}} | null;
  fbk?: number | null; okC?: boolean; graute?: number; fpkEf?: number; ok?: boolean;
  /** graute mantido da rodada anterior do pórtico (última rodada), acima do que a compressão pede */ grauteMantido?: boolean;
}
type EspecNivel = Partial<EspecMat> & {fpk: number; fpks: number; [k: string]: unknown};
export interface NivelResultado {
  i: number; name: string; f: Pav; rows: LinhaVerif[]; fbkReq: number | null; gov: string | null;
  fbkAuto?: number; override?: boolean; spec?: EspecNivel; arg?: FaixaArgamassa; lkey?: string; nGraute?: number;
  fbkGraute?: number | null; matChecks?: Verif[];
  /** cisalhamento nas interfaces de cada grupo de paredes (NBR 16868-1, 9.6) */ interfaces?: ({grupo: string; paredes: string[]} & InterfaceGrupo)[];
}
/** viga aérea com as cargas do nível mais solicitado (entrada do concreto, concAll) */
export interface CargasVigaAerea {
  floor: Pavimento; level: string; bm: Viga; sb: ApoioLaje; Lc: number; BIN: number; G: Float64Array; Q: Float64Array;
  P: {a: number; G: number; Q: number}[]; self: number; walls: string[]; total: number; hasWalls: boolean; R: number[][];
}
/** armadura da verga quando a verga é de concreto (dimensionada em concAll) ou a contraverga leva a armadura mínima */
export interface ArmaduraSimples extends Partial<Omit<ResVergaArmada, 'ok' | 'As' | 'AsMin' | 'sol' | 'why'>> { ok: boolean; As: number; AsMin: number; sol: {txt: string; A?: number}; why?: undefined; }
export type ArmaduraVerga = ResVergaArmada | ArmaduraSimples;
/** tentativa de verga com n fiadas (n = 0: viga de concreto do respaldo ou intermediária) */
export interface TentativaVerga {
  n: number; hv: number; lef: number; qd: number; qWall: number; qSlab: number; qSelf: number; arch: boolean; Md: number; Vd: number;
  /** cargas características separadas (kN/m): permanente e variável, para a verga de concreto (NBR 6118) */ qG?: number; qQ?: number;
  r: ArmaduraVerga; alt: ResVergaArmada | null; tipo: string; gUp: number;
  /**
   * vento no pórtico equivalente (item 13): esforços característicos na faixa sobre a abertura (M em kN·m, V em kN), os de
   * cálculo combinados com as cargas verticais (já em Md e Vd) e o momento negativo nas pontas, com o vento nos dois
   * sentidos, e como ele é resistido: pela alvenaria (σ_t ≤ f_td paralela às juntas), pela cinta de respaldo ou por
   * barra superior na verga
   */
  vento?: {M: number; V: number; Msup: number; sup: {modo: 'alvenaria' | 'cinta' | 'barra'; txt: string; A?: number};
    /** altura da faixa (cm), força de tração de cálculo do tirante (kN) e profundidade da compressão (cm) */ faixa: number; T: number; y: number;
    /** faixa como viga-parede (NBR 16868-1, 11.3.6): braço (cm), profundidade de compressão disponível (cm) e juntas armadas */
    vigaParede?: {z: number; yMax: number; juntas: JuntasVigaParede}};
}
export interface VergaAlvenaria {
  o: AberturaLinha; l: LinhaPag; floor: Pavimento; name: string; trial: TentativaVerga[]; rec: TentativaVerga; ok: boolean;
  concreto: boolean; viaViga?: string; canaleta?: boolean; sugereConcreto: boolean; nSug: number;
  /** verga que vai a concreto: tentativas de 1 em 1 fiada (cargas com γ do concreto); concAll escolhe a primeira que atende */
  trialConc?: TentativaVerga[];
}
export interface ContravergaAlvenaria {
  o: AberturaLinha; l: LinhaPag; floor: Pavimento; name: string; /** comprimento (m) */ comp: number;
  rec: {mode: string; Md: number; r: ArmaduraVerga}; ok: boolean;
  /** a contraverga é sempre de alvenaria armada (campo existe só nas vergas) */ concreto?: undefined;
}
/** coxim sob o apoio de viga aérea (nomes do pavimento, da viga e da parede) */
export interface Coxim { floor: string; beam: string; line: string; Rk: number; Rd: number; sd: number; lim: number; ok: boolean;
  /** NBR 16868-1, 11.2.4: tensão só da carga concentrada, tensão prévia na parede, fator k e áreas A1 e A2 (cm²) */ sc?: number; sigma0?: number; k?: number; A1?: number; A2?: number; }
/** vento e desaprumo por nível */
export interface NivelMeta {
  i: number; name: string; f: Pavimento; z0: number; z1: number; Fx?: number; Fy?: number;
  B: {x: number; y: number}; sumI: {x: number | undefined; y: number | undefined}; n: {x: number; y: number};
}
export interface ResultadoAlvenaria {
  /** coeficientes das combinações adotados (NBR 16868-1, Tabelas 6 e 7) */ coef?: Coeficientes;
  /** pórtico equivalente: esforços por trecho ("direção|nível|trecho") e por verga ("nível|abertura"), kN e kN·m */ porticos?: {trechos: Record<string, {V: number; M: number; N: number; /** cortante com sinal (eixo do pilar) */ Vs: number}>; vergas: Record<string, {V: number; M: number}>};
  /** rodadas do pórtico equivalente (a segunda com a rigidez de cada trecho) */ rodadasPortico?: number;
  /** γz por direção (NBR 16868-1, 9.1.3), da rodada com a rigidez absoluta */ gamaZ?: {x?: number; y?: number};
  P: ParamCalc; levels: NivelResultado[]; floors: NivelResultado[]; panels: PainelCalc[]; vergas: VergaAlvenaria[]; contra: ContravergaAlvenaria[]; coxins: Coxim[];
  warnings: string[]; infl: Record<string, {cells: [number, number, number][]; cell: number}>; prep: Record<string, PavimentoPreparado>;
  found: {line: string; a: number; b: number; nG: number; nQ: number; l: LinhaPag}[] | null; stairs: EscadaCargas[];
  wind?: {Htot: number; theta: number; q: number}; info?: string[]; beams?: CargasVigaAerea[];
  fbkAt?: (i: number) => number | null; fpkAt?: (i: number) => number; specAt?: (i: number) => EspecNivel; kArg?: number;
  levelsMeta?: NivelMeta[];
}

// ---------------------------------------------------------------------------------------------------------------
// descida de cargas e dimensionamento

export function calcStructure(S: any, RESALL: Record<string, any>): ResultadoAlvenaria {
  const C = S.config, P: ParamCalc = {...defaultCalc(C.system), ...(S.calc || {})};
  const eco = C.system === 'ecologico';
  const ch: number = C.bh + C.joint, gm = 2.0, gs = 1.15;
  // coeficientes das combinações (NBR 16868-1, Tabela 7): tipo 1 com carga acidental acima de 5 kN/m², tipo 2 nas demais;
  // ψ0 das cargas acidentais pelo grupo de uso (Tabela 6). Definidos depois de ler as lajes (ver coef)
  let coef: Coeficientes = coeficientes(2), gG = 1.4, gQ = 1.4, psiQ = 0.5;
  if (P.combinacoesNbr !== false) {
    const qMax = Math.max(P.qUso, ...(S.floors as {slabs?: unknown[]}[]).flatMap(f => (f.slabs ?? []).map(sl => slabLoads(sl as unknown as LajeMotor, P).Q)));
    const ti = String(P.tipoEdificacao ?? 'auto'); // a premissa grava '1' ou '2' como texto
    coef = coeficientes(tipoDeEdificacao(qMax, ti === '1' ? 1 : ti === '2' ? 2 : 'auto'), String((S as {conc?: {grupo?: string}}).conc?.grupo ?? 'res'));
    gG = coef.gG; gQ = coef.gQ; psiQ = coef.psiQ;
  }
  const psiW = coef.psiW, g = Math.max(gG, gQ);
  /** valor de cálculo de G + Q (a 0.11.0 fazia 1,4·(G + Q); a ordem da conta fica a mesma com a chave desligada) */
  const fd = (G: number, Q: number) => (P.combinacoesNbr === false ? g * (G + Q) : gG * G + gQ * Q);
  let arg: FaixaArgamassa = ARG[P.arg as number] || ARG[1]!; // trocada por nível quando P.arg = 'auto' (pela f_a especificada)
  const kArg = P.argLateral ? 0.8 : 1; // argamassa só em cordões laterais: −20% na resistência (manual, item 3.2)
  const nPav = (S.floors || []).reduce((a: number, f: Pav) => a + Math.max(1, f.repeat || 1), 0);
  const BIN = 5, CELL = 10;
  /**
   * ponta u (cm, no eixo da linha) do trecho travada por parede transversal estrutural (NBR 16868-1, 9.4.1): na ponta
   * da linha ou num encontro, com a parede de travamento indo além da face da parede travada pelo menos h/5 e t, até a
   * ponta dela ou uma abertura, de um dos lados
   */
  const pontaTravada = (l: LinhaPag, u: number, hcm: number): boolean => {
    let xs: number | null = null, os: LinhaPag[] = [];
    if (Math.abs(u + l.t / 2) < 2 && l.startO.length) { xs = 0; os = l.startO; }
    else if (Math.abs(u - (l.L + l.t / 2)) < 2 && l.endO.length) { xs = l.L; os = l.endO; }
    else { const nd = l.nodes.find(nd => Math.abs(nd.d - u) <= l.t / 2 + 2); if (nd) { xs = nd.d; os = nd.others; } }
    if (xs == null) return false;
    const [X, Y] = lineAt(l, xs, 0), min = comprimentoMinimoTravamento(hcm, l.t);
    return os.some(o => {
      if (o.o === l.o || o.kind !== 'estrutural') return false;
      const sj = o.o === 'H' ? X - o.x1 : Y - o.y1;
      const esq = Math.max(-o.t / 2, ...o.ops.filter(op => op.pos + op.w <= sj + 1).map(op => op.pos + op.w));
      const dir = Math.min(o.L + o.t / 2, ...o.ops.filter(op => op.pos >= sj - 1).map(op => op.pos));
      if (Math.max(sj - esq, dir - sj) - l.t / 2 < min - 1e-9) return false;
      // a parede de travamento precisa estar travada em cima e embaixo (9.4.1): embaixo, a fundação ou a laje do
      // pavimento; em cima, laje apoiada no topo ou viga de respaldo. Sem isso, não trava, e sai um aviso.
      const topo = o.sup.some(x => Math.abs(x.s.level - o.top) <= 1) || o.cbeams.some(cb => cb.tipo === 'resp');
      if (!topo) semTravamentoNoTopo.add(`${o.label}|${l.label}`);
      return topo;
    });
  };
  /** paredes que travariam outra pela geometria mas não têm travamento no topo (pares "travamento|travada") */
  const semTravamentoNoTopo = new Set<string>();
  const out: ResultadoAlvenaria = {P, levels: [], floors: [], panels: [], vergas: [], contra: [], coxins: [], warnings: [], infl: {}, prep: {}, found: null, stairs: []};
  const infoPrep: string[] = [];   // informações da preparação dos pavimentos (antes de out.info)
  if (P.combinacoesNbr !== false) out.coef = coef;
  const W = (msg: string) => { if (!out.warnings.includes(msg)) out.warnings.push(msg); };
  const somaFaixas = (arr: Float64Array, Lm: number): [number, number] => { let t = 0, m = 0; arr.forEach((v, i) => { t += v; m += v * (i + 0.5) * BIN / 100; }); return [t - m / Lm, m / Lm]; };

  // ------------------------------------------------------------------
  // preparação por pavimento (geometria e cargas próprias por faixa de 5 cm)
  const prep = (f: Pav): PavimentoPreparado => {
    if (out.prep[f.id]) return out.prep[f.id]!;
    const res = RESALL[f.id];
    const lines: LinhaPag[] = res.lines.filter((l: LinhaPag) => l.kind !== 'vedacao');
    const Hf: number = floorHeight(res, C);
    const mk = (n: number): Faixas => ({G: new Float64Array(n), Q: new Float64Array(n)});
    const sup: ApoioLaje[] = [];
    for (const l of lines) { const n = Math.ceil((l.L + l.t) / BIN) + 2; sup.push({type: 'line', l, o: l.o, x1: l.x1, y1: l.y1, x2: l.x2, y2: l.y2, L: l.L, off: l.t / 2, slab: mk(n)}); }
    for (const b of res.beams) {
      const bm = b.bm, x1 = Math.min(bm.x1, bm.x2), x2 = Math.max(bm.x1, bm.x2), y1 = Math.min(bm.y1, bm.y2), y2 = Math.max(bm.y1, bm.y2);
      const L = (x2 - x1) + (y2 - y1);
      sup.push({type: 'beam', b, o: b.bo, x1, y1, x2, y2, L, off: 0, slab: mk(Math.ceil(L / BIN) + 2)});
    }
    // escadas: laje inclinada biapoiada nas bordas de saída e de chegada; cada borda descarrega em
    // paredes/vigas colineares (na altura certa), numa laje de patamar ou no piso do pavimento
    const slabExtra = new Map<string, {G: number; Q: number}>();
    for (const st of (f.stairs || [])) {
      const si = stairInfo(st, C), r = si.r, rise = st.top - st.base, hz = st.dir === '+x' || st.dir === '-x';
      const width = (hz ? r.y2 - r.y1 : r.x2 - r.x1) / 100, Lh = si.along / 100, cosA = si.along / Math.hypot(si.along, rise);
      const pp = P.gConc * (st.esp / 100) / cosA + P.gConc * (si.espelho / 100) / 2, G = pp + P.gRev, Q = P.qEscada;
      const rec: EscadaCargas = {f, st, si, Lh, width, cosA, pp, G, Q, edges: []};
      const bordas: [number[], number, string][] = [[si.botEdge, st.base, 'saída'], [si.topEdge, st.top, 'chegada']];
      for (const [eg, lev, nm] of bordas) {
        const [ex1, ey1, ex2, ey2] = eg as [number, number, number, number], eo = ex1 === ex2 ? 'V' : 'H', c = eo === 'V' ? ex1 : ey1, e0 = eo === 'V' ? Math.min(ey1, ey2) : Math.min(ex1, ex2), e1 = eo === 'V' ? Math.max(ey1, ey2) : Math.max(ex1, ex2);
        const Gk = G * width * Lh / 2, Qk = Q * width * Lh / 2, ed: EscadaCargas['edges'][number] = {nm, lev, Gk, Qk, apoio: null};
        const sl0 = lev - st.esp; // face inferior da laje da escada na borda
        const hits = sup.filter(s => s.o === eo && Math.abs((eo === 'V' ? s.x1 : s.y1) - c) <= (s.type === 'beam' ? s.b.bm.b : s.l!.t) / 2 + 10)
          .filter(s => s.type === 'beam' ? Math.abs(s.b.top - sl0) <= 30 : s.l!.top >= sl0 - 2 && lev > 1)
          .map(s => { const a0 = Math.max(e0, eo === 'V' ? s.y1 : s.x1), a1 = Math.min(e1, eo === 'V' ? s.y2 : s.x2); return {s, a0, a1}; }).filter(h => h.a1 - h.a0 > 1);
        const tot = hits.reduce((a, h) => a + h.a1 - h.a0, 0);
        if (tot > 0.5 * (e1 - e0)) {
          for (const h of hits) {
            const share = (h.a1 - h.a0) / tot, n = Math.max(1, Math.ceil((h.a1 - h.a0) / BIN));
            for (let k = 0; k < n; k++) {
              const pos = h.a0 + (k + 0.5) * (h.a1 - h.a0) / n, a = pos - (eo === 'V' ? h.s.y1 : h.s.x1), bi = Math.max(0, Math.min(h.s.slab.G.length - 1, Math.floor((a + h.s.off) / BIN)));
              h.s.slab.G[bi]! += Gk * share / n; h.s.slab.Q[bi]! += Qk * share / n;
            }
          }
          ed.apoio = hits.map(h => h.s.type === 'beam' ? 'viga ' + h.s.b.bm.name : h.s.l!.label).join(', ');
        } else {
          const mx = (ex1 + ex2) / 2, my = (ey1 + ey2) / 2;
          const pat = (res.slabs as LajeMotor[]).find(sl => Math.abs(sl.level + sl.esp - lev) <= 3 && mx >= sl.x1 - 2 && mx <= sl.x2 + 2 && my >= sl.y1 - 2 && my <= sl.y2 + 2);
          if (pat) { const A = (pat.x2 - pat.x1) * (pat.y2 - pat.y1) / 1e4, x = slabExtra.get(pat.id) || {G: 0, Q: 0}; x.G += Gk / A; x.Q += Qk / A; slabExtra.set(pat.id, x); ed.apoio = 'laje ' + pat.name; }
          else if (lev <= 1) ed.apoio = 'piso do pavimento';
          else W(`${f.name}: escada ${st.name} — borda de ${nm} (+${fmt(lev)} cm) sem apoio: lance parede, viga ou laje de patamar no nível ${fmt(sl0)} cm.`);
        }
        rec.edges.push(ed);
      }
      out.stairs.push(rec);
    }
    // lajes: cada célula de 10 cm vai para o apoio mais próximo (na direção de armação, se unidirecional)
    const cellsOut: [number, number, number][] = [];
    for (const sl of res.slabs as LajeMotor[]) {
      const ld0 = slabLoads(sl, P), ex = slabExtra.get(sl.id), ld = ex ? {...ld0, G: ld0.G + ex.G, Q: ld0.Q + ex.Q, escada: ex} : ld0;
      const cand = sup.filter(s => supOK(s, sl)).filter(s => s.type === 'beam' ? (s.x2 >= sl.x1 - 1 && s.x1 <= sl.x2 + 1 && s.y2 >= sl.y1 - 1 && s.y1 <= sl.y2 + 1) : s.l!.sup.some((x: any) => x.s.id === sl.id));
      if (!cand.length) { W(`${f.name}: laje ${sl.name} sem apoio em parede estrutural ou viga.`); continue; }
      for (let x = sl.x1 + CELL / 2; x < sl.x2; x += CELL) for (let y = sl.y1 + CELL / 2; y < sl.y2; y += CELL) {
        let best: ApoioLaje | null = null, bd = Infinity, ba = 0;
        const sdir = slabDir(sl), one = sdir !== 'bi';
        const pool = one ? cand.filter(s => (sdir === 'x' ? s.o === 'V' && y >= s.y1 - 1 && y <= s.y2 + 1 : s.o === 'H' && x >= s.x1 - 1 && x <= s.x2 + 1)) : cand;
        const posA = (s: ApoioLaje) => (s.o === 'H' ? Math.max(s.x1, Math.min(s.x2, x)) - s.x1 : Math.max(s.y1, Math.min(s.y2, y)) - s.y1);
        // unidirecional com borda engastada (Bastos 11.1 b): no tramo entre os dois apoios da faixa, a divisa fica a 0,62·ℓ
        // do engaste. O engaste vale só nas bordas da laje marcadas; apoio intermediário é apoio simples, como antes
        if (one && sl.engaste && pool.length) {
          const c = sdir === 'x' ? x : y, co = (s: ApoioLaje) => (sdir === 'x' ? s.x1 : s.y1), b0 = sdir === 'x' ? sl.x1 : sl.y1, b1 = sdir === 'x' ? sl.x2 : sl.y2;
          const ini = pool.filter(s => co(s) <= c).sort((u, v) => co(v) - co(u))[0], fim = pool.filter(s => co(s) >= c).sort((u, v) => co(u) - co(v))[0];
          if (ini && fim && co(fim) > co(ini)) {
            const eI = Math.abs(co(ini) - b0) <= 1 && sl.engaste !== 'fim', eF = Math.abs(co(fim) - b1) <= 1 && sl.engaste !== 'ini';
            const fr = fracaoBordaInicial(eI && !eF ? 'ini' : eF && !eI ? 'fim' : undefined);
            best = (c - co(ini)) / (co(fim) - co(ini)) < fr ? ini : fim; ba = posA(best);
          }
        }
        if (!best) for (const s of (pool.length ? pool : cand)) {
          let a: number, d: number;
          if (s.o === 'H') { a = Math.max(s.x1, Math.min(s.x2, x)); d = Math.hypot(x - a, y - s.y1); a -= s.x1; }
          else { a = Math.max(s.y1, Math.min(s.y2, y)); d = Math.hypot(x - s.x1, y - a); a -= s.y1; }
          if (d < bd - 1e-9) { bd = d; best = s; ba = a; }
        }
        const b0 = best!;
        const A = (Math.min(CELL, sl.x2 - (x - CELL / 2)) * Math.min(CELL, sl.y2 - (y - CELL / 2))) / 1e4;
        const bi = Math.max(0, Math.min(b0.slab.G.length - 1, Math.floor((ba + b0.off) / BIN)));
        b0.slab.G[bi]! += A * ld.G; b0.slab.Q[bi]! += A * ld.Q;
        cellsOut.push([x, y, sup.indexOf(b0)]);
      }
    }
    out.infl[f.id] = {cells: cellsOut, cell: CELL};
    // reações das vigas → cargas concentradas (por pavimento)
    const pts: PavimentoPreparado['pts'] = [];
    for (const s of sup.filter(s => s.type === 'beam')) {
      const b = s.b, bm = b.bm, L = s.L / 100, self = P.gConc * bm.b * bm.h / 1e4;
      const [g0, g1] = somaFaixas(s.slab.G, L), [q0, q1] = somaFaixas(s.slab.Q, L);
      b.loads = {self, G: [g0, g1], Q: [q0, q1], L};
      const ends: ApoioLaje['ends'] & object = s.ends = [[], []];
      const extremos: [[number, number], number, number][] = [[[s.x1, s.y1], g0, q0], [[s.x2, s.y2], g1, q1]];
      extremos.forEach(([p, G, Q], ei) => {
        const sl = lines.filter(l => onLine(l, p[0], p[1]) !== null);
        if (!sl.length) { W(`${f.name}: viga ${bm.name} com apoio em (${fmt(p[0])}, ${fmt(p[1])}) sem parede.`); return; }
        sl.forEach(l => { const d = onLine(l, p[0], p[1])!; ends[ei]!.push({l, d, share: 1 / sl.length}); pts.push({l, d, G: (G + self * L / 2) / sl.length, Q: Q / sl.length, beam: bm, b: bm.b}); });
      });
    }
    // faixas próprias por linha: laje + parede + vigas
    const own: PavimentoPreparado['own'] = new Map();
    for (const l of lines) {
      const s = sup.find(x => x.l === l)!, n = s.slab.G.length, G = Float64Array.from(s.slab.G), Q = Float64Array.from(s.slab.Q), Wl = new Float64Array(n);
      for (let i = 0; i < n; i++) {
        const c = (i + 0.5) * BIN - l.t / 2; if (c < -l.t / 2 || c > l.L + l.t / 2) continue;
        const o = l.ops.find((o: any) => c >= o.pos && c < o.pos + o.w);
        Wl[i] = P.pPar * (o ? Math.max(0, Hf - o.h) : Hf) / 100 * BIN / 100;
      }
      // peso do graute (NBR 6120:2019, Tabela 2: os pesos de alvenaria são sem preenchimento de vazios; revisor,
      // 23/11/2026): furos grauteados da paginação (pontos de armadura, coxins, grauteamento integral) com a área útil do
      // furo e canaletas (cintas, vergas, contravergas) com (1 − área líquida)·t·altura da fiada, γ = P.gGraute
      let Wg: Float64Array | undefined;
      if (P.pesoGraute !== false && !eco) {
        Wg = new Float64Array(n);
        const soma = (x0: number, x1: number, kN: number) => {   // distribui kN de x0 a x1 (cm ao longo da linha) pelas faixas
          if (!(kN > 0) || x1 <= x0) return;
          for (let i = 0; i < n; i++) { const a = i * BIN - l.t / 2, b = a + BIN, ov = Math.min(b, x1) - Math.max(a, x0); if (ov > 0) Wg![i]! += kN * ov / (x1 - x0); }
        };
        for (const cr of l.courses ?? []) for (const pc of cr.pieces) {
          if (pc.grf) continue;
          if (pc.can) soma(pc.x0, pc.x1, P.gGraute * areaGrauteCanaleta(l.t, C.bh, P.aliq) * pc.L / 1e6);
          else if (pc.gc?.length && pc.cells > 0) soma(pc.x0, pc.x1, P.gGraute * pc.gc.length * Math.max(0, l.t - 5) * Math.max(0, pc.L / pc.cells - 4) * C.bh / 1e6);
        }
        for (let i = 0; i < n; i++) Wl[i]! += Wg[i]!;
      }
      for (const p of pts.filter(p => p.l === l)) { const i = Math.max(0, Math.min(n - 1, Math.floor((p.d + l.t / 2) / BIN))); G[i]! += p.G; Q[i]! += p.Q; }
      own.set(l, {G, Q, Wl, n, ...(Wg ? {Wg} : {})});
      // painéis (trechos entre aberturas)
      const ops = [...l.ops].sort((a: any, b: any) => a.pos - b.pos), bounds: [number, number][] = []; let cur = -l.t / 2;
      for (const o of ops) { if (o.pos > cur + 1) bounds.push([cur, o.pos]); cur = Math.max(cur, o.pos + o.w); }
      if (cur < l.L + l.t / 2 - 1) bounds.push([cur, l.L + l.t / 2]);
      l.cpanels = bounds.map(([a, b], i): PainelCalc => ({key: l.key + '#' + i, l, a, b, L: (b - a) / 100, t: l.t / 100, name: bounds.length > 1 ? `${l.label}·${i + 1}` : l.label}));
    }
    // grupos de paredes (por encontros amarrados)
    const parent = new Map<PainelCalc, PainelCalc>(), find = (x: PainelCalc) => { while (parent.get(x) !== x) x = parent.get(x)!; return x; };
    const allP: PainelCalc[] = lines.flatMap(l => l.cpanels!); allP.forEach(p => parent.set(p, p));
    const at = (l: LinhaPag, d: number): PainelCalc | undefined => l.cpanels!.find((p: PainelCalc) => d >= p.a - 1 && d <= p.b + 1);
    // amarração direta no encontro (NBR 16868-1, 9.6.1.1 e 9.6.2.1): sem junta a prumo da paginação nas duas linhas
    const amarrado = (l: LinhaPag, d: number, o: LinhaPag, d2: number | null) => P.gruposNbr === false || (encontroAmarrado(l.prumo, d, o.t / 2 + C.joint + 1, l.courses?.length ?? 0) && (d2 === null || encontroAmarrado(o.prumo, d2, l.t / 2 + C.joint + 1, o.courses?.length ?? 0)));
    const semAmarracao = new Set<string>(), pequenas: string[] = [];
    if (P.grupos) for (const l of lines) {
      const join = (d: number, others: LinhaPag[]) => others.filter(o => o.kind !== 'vedacao').forEach(o => {
        const [x, y] = lineAt(l, d, 0), d2 = onLine(o, x, y); const a = at(l, d), b = d2 !== null && o.cpanels ? at(o, d2) : null;
        if (a && b && !amarrado(l, d, o, d2)) { semAmarracao.add([l.label, o.label].sort().join(' e ')); return; }
        if (a && b) parent.set(find(a), find(b));
      });
      join(0, l.startO); join(l.L, l.endO); l.nodes.forEach((n: any) => join(n.d, n.others));
      // abertura pequena desconsiderada na interação (NBR 16868-1, 9.6; revisor, 23/11/2026): os trechos dos dois lados
      // ficam no mesmo grupo; continuam trechos separados nas verificações (a abertura é descontada da área)
      if (P.gruposNbr !== false && P.aberturasPequenas !== false) for (const o of l.ops) {
        if (!aberturaDesprezivel({pos: o.pos, w: o.w, h: o.h}, {L: l.L, H: Hf}, l.ops)) continue;
        const a = l.cpanels!.find((q: PainelCalc) => Math.abs(q.b - o.pos) < 1), b = l.cpanels!.find((q: PainelCalc) => Math.abs(q.a - (o.pos + o.w)) < 1);
        if (a && b) { parent.set(find(a), find(b)); pequenas.push(`${l.label} (${fmt(o.w)}×${fmt(o.h)} em ${fmt(o.pos)})`); }
      }
    }
    if (pequenas.length) infoPrep.push(`${f.name}: abertura(s) pequena(s) desconsiderada(s) na interação dos grupos (NBR 16868-1, 9.6): ${pequenas.join('; ')}.`);
    if (semAmarracao.size) W(`${f.name}: encontro com junta a prumo (sem amarração direta) entre ${[...semAmarracao].join('; ')}: as paredes não formam grupo nem aba nesse encontro (NBR 16868-1, 9.6.1.1 e 9.6.2.1). Corrigir a modulação para ter a interação.`);
    const gm_ = new Map<PainelCalc, PainelCalc[]>(); allP.forEach(p => { const r = find(p); if (!gm_.has(r)) gm_.set(r, []); gm_.get(r)!.push(p); });
    const groups: GrupoParedes[] = []; let gi = 0; gm_.forEach(ps => { gi++; const G: GrupoParedes = {name: 'G' + gi, panels: ps}; ps.forEach(p => p.group = G); groups.push(G); });
    // paredes externas (vento fora do plano) e contraventamento (rigidez t·L³/12)
    for (const p of allP) { const mid = (p.a + p.b) / 2, off = p.l.t / 2 + 5, inS = (x: number, y: number) => (res.slabs as LajeMotor[]).some(s => inRect(s, x, y)); p.ext = !inS(...(lineAt(p.l, mid, off) as [number, number])) || !inS(...(lineAt(p.l, mid, -off) as [number, number])); }
    const xs: number[] = [], ys: number[] = []; lines.forEach(l => { xs.push(l.x1, l.x2); ys.push(l.y1, l.y2); });
    const Bx = xs.length ? (Math.max(...xs) - Math.min(...xs)) / 100 : 0, By = ys.length ? (Math.max(...ys) - Math.min(...ys)) / 100 : 0;
    // abas (NBR 16868-1, 10.1.3): em cada ponta do trecho travada por parede transversal estrutural (ponta da linha
    // ou encontro), a aba é a parede transversal, com o balanço disponível de cada lado (até a ponta dela ou a borda de
    // uma abertura, descontada a meia espessura da alma), limitado a 6·t. Sem abas, a seção retangular t·L.
    const abasDe = (p: PainelCalc): Aba[] => {
      const l = p.l, abas: Aba[] = [];
      if (P.abasContraventamento === false) return abas;
      for (const u of [p.a, p.b]) {
        let xs: number | null = null, os: LinhaPag[] = [];
        if (Math.abs(u + l.t / 2) < 2 && l.startO.length) { xs = 0; os = l.startO; }
        else if (Math.abs(u - (l.L + l.t / 2)) < 2 && l.endO.length) { xs = l.L; os = l.endO; }
        else { const nd = l.nodes.find(nd => Math.abs(nd.d - u) <= l.t / 2 + 2); if (nd) { xs = nd.d; os = nd.others; } }
        if (xs == null) continue;
        const [X, Y] = lineAt(l, xs, 0);
        for (const o of os) {
          if (o.o === l.o || o.kind !== 'estrutural') continue;
          const sj = o.o === 'H' ? X - o.x1 : Y - o.y1;
          if (!amarrado(l, xs, o, sj)) continue;   // flange só com amarração direta (9.6.2.1)
          const esq = Math.max(-o.t / 2, ...o.ops.filter(op => op.pos + op.w <= sj + 1).map(op => op.pos + op.w));
          const dir = Math.min(o.L + o.t / 2, ...o.ops.filter(op => op.pos >= sj - 1).map(op => op.pos));
          const bal = balancoAba(sj - esq - l.t / 2, o.t) + balancoAba(dir - sj - l.t / 2, o.t);
          if (bal > 0) abas.push({x: xs, t: o.t, b: bal});
        }
      }
      return abas;
    };
    for (const p of allP) {
      const sec = secaoComAbas(p.a, p.b, p.l.t, abasDe(p));
      p.secao = {I: sec.I / 1e8, W: sec.W / 1e6, abas: sec.A > p.l.t * (p.b - p.a) + 1e-9};
    }
    const I = (p: PainelCalc) => P.abasContraventamento === false ? p.t * Math.pow(p.L, 3) / 12 : p.secao!.I;
    const lat: PavimentoPreparado['lat'] = {x: {B: By, ps: allP.filter(p => p.l.o === 'H')}, y: {B: Bx, ps: allP.filter(p => p.l.o === 'V')}};
    for (const d of ['x', 'y'] as const) { const ld = lat[d], sumI = ld.sumI = ld.ps.reduce((a, p) => a + I(p), 0); ld.ps.forEach(p => { p.lat = {dir: d, share: sumI ? I(p) / sumI : 0}; }); }
    const Gself = [...own.values()].reduce((a, o) => a + o.G.reduce((x, y) => x + y, 0) + o.Wl.reduce((x, y) => x + y, 0), 0);
    return (out.prep[f.id] = {f, res, lines, Hf, own, pts, allP, groups, lat, Gself, sup});
  };

  // ------------------------------------------------------------------
  // níveis (de baixo para cima; pavimentos tipo expandidos)
  const levels: Nivel[] = [];
  let z = 0;
  for (const f of S.floors) {
    const F = prep(f);
    for (let r = 0; r < f.repeat; r++) {
      levels.push({i: levels.length + 1, f, F, r, name: f.repeat > 1 ? `${f.name} (${r + 1}/${f.repeat})` : f.name, z0: z, z1: z + F.Hf / 100});
      z += F.Hf / 100;
    }
  }
  const Htot = z;
  if (!levels.some(L => L.F.lines.length)) { W('Nenhuma parede estrutural lançada.'); return out; }
  const qz = pressaoDinamica(P);
  // desaprumo (NBR 16868-1): θ = 1/(100·√H)
  const theta = P.desaprumo ? 1 / (100 * Math.sqrt(Math.max(Htot, 1))) : 0;
  for (const L of levels) {
    L.Fx = (P.vento ? qz(L.z1) * P.Ca * L.F.lat.x.B * (L.z1 - L.z0) : 0) + theta * L.F.Gself;
    L.Fy = (P.vento ? qz(L.z1) * P.Ca * L.F.lat.y.B * (L.z1 - L.z0) : 0) + theta * L.F.Gself;
  }
  out.wind = {Htot, theta, q: qz(Htot)};
  // pórtico equivalente por direção (ver ParamCalc.porticos): esforços por trecho e nível e por verga e nível
  const porTrecho = new Map<string, {V: number; M: number; N: number; Vs: number}>(), porVerga = new Map<string, {V: number; M: number}>();
  const gamaZ: {x?: number; y?: number} = {};
  if (P.porticos !== false) {
    try { resolverContraventamento(); }
    catch (e) { W(`Pórtico equivalente: ${(e as Error).message}; usado o rateio pelas inércias das paredes isoladas.`); porTrecho.clear(); porVerga.clear(); }
  }
  type PlanoMontado = {pl: PlanoPortico; pos: number; pilares: {k: number; key: string; ib: number}[]; vigas: {k: number; id: string; ib: number}[]};
  /**
   * contraventamento (itens 13 e 14): pórticos equivalentes das duas direções ligados pelo diafragma rígido de cada nível,
   * com translação e rotação (contraventamento assimétrico, Bastos 12.5). A força de cada nível entra com a excentricidade
   * da NBR 6123:2023, 6.1.4 (0,075 da dimensão perpendicular ao vento; 0,15 com efeitos de vizinhança), nos dois sentidos, e sem ela.
   * Envoltória dos casos por trecho e por verga. Sem paredes nas duas direções, cada direção sozinha, sem rotação.
   * Na segunda rodada (rigidez absoluta de cada trecho), o γz de cada direção (NBR 16868-1, 9.1.3, pela NBR 6118), com a
   * rigidez reduzida de 9.1.4 (paredes 0,8·EI, vigas 0,4·EI).
   */
  function resolverContraventamento() {
    const Fs = {x: levels.map(L => L.Fx ?? 0), y: levels.map(L => L.Fy ?? 0)};
    if (![...Fs.x, ...Fs.y].some(f => f > 0)) return;
    const exc = P.vizinhancaVento ? 0.15 : 0.075;
    const B = (d: 'x' | 'y', L: Nivel) => (d === 'x' ? L.F.lat.x.B : L.F.lat.y.B);   // dimensão perpendicular ao vento (m)
    const centros = levels.map(L => { const xs = L.F.lines.flatMap(l => [l.x1, l.x2]), ys = L.F.lines.flatMap(l => [l.y1, l.y2]);
      return xs.length ? {x: (Math.min(...xs) + Math.max(...xs)) / 200, y: (Math.min(...ys) + Math.max(...ys)) / 200} : {x: 0, y: 0}; });
    const casosDe = (d: 'x' | 'y', comZero: boolean): CasoTorcao[] => !Fs[d].some(f => f > 0) ? [] : [
      ...[1, -1].map(sg => ({dir: d, F: Fs[d], ecc: levels.map(L => sg * exc * B(d, L))})), ...(comZero ? [{dir: d, F: Fs[d], ecc: levels.map(() => 0)}] : [])];
    const resolver = (fP: number, fV: number) => {
      const LX = construirPlanos('x', fP, fV), LY = construirPlanos('y', fP, fV);
      const todos = [...LX.map(m => ({m, dir: 'x' as const})), ...LY.map(m => ({m, dir: 'y' as const}))];
      if (LX.length && LY.length) {
        const casos = [...casosDe('x', true), ...casosDe('y', true)];
        const r = resolverPorticosTorcao(todos.map(t => ({pl: t.m.pl, dir: t.dir, pos: t.m.pos})), centros, casos);
        return {todos, casos, por: casos.map((_, ic) => r.planos[ic]!)};
      }
      // uma direção só: sem rotação
      const casos: CasoTorcao[] = [], por: {esforcos: EsforcosBarra[]; desloc: number[]}[][] = [];
      for (const [d, L0] of [['x', LX], ['y', LY]] as const) {
        if (!L0.length || !Fs[d].some(f => f > 0)) continue;
        const r = resolverPorticos(L0.map(m => m.pl), Fs[d]);
        casos.push({dir: d, F: Fs[d], ecc: levels.map(() => 0)});
        por.push(todos.map(t => t.dir === d ? {esforcos: r.esforcos[L0.indexOf(t.m)]!, desloc: r.desloc} : {esforcos: [], desloc: []}));
      }
      return {todos, casos, por};
    };
    const {todos, casos, por} = resolver(1, 1);
    casos.forEach((c, ic) => todos.forEach((t, ip) => {
      const res = por[ic]![ip]!; if (!res.esforcos.length) return;
      for (const pp of t.m.pilares) {
        const e = res.esforcos[pp.ib]!, ch = `${t.dir}|${pp.k}|${pp.key}`, ant = porTrecho.get(ch);
        const val = {V: Math.abs(e.V), M: Math.max(Math.abs(e.M1), Math.abs(e.M2)), N: Math.abs(e.N)};
        const Vs = c.dir === t.dir && c.ecc.every(x => x === 0) ? e.V : ant?.Vs ?? 0;
        porTrecho.set(ch, ant ? {V: Math.max(ant.V, val.V), M: Math.max(ant.M, val.M), N: Math.max(ant.N, val.N), Vs} : {...val, Vs});
      }
      for (const v of t.m.vigas) {
        const e = res.esforcos[v.ib]!, ch = `${v.k}|${v.id}`, ant = porVerga.get(ch);
        const val = {V: Math.abs(e.V), M: Math.max(Math.abs(e.M1), Math.abs(e.M2))};
        porVerga.set(ch, ant ? {V: Math.max(ant.V, val.V), M: Math.max(ant.M, val.M)} : val);
      }
    }));
    // γz (NBR 16868-1, 9.1.3; NBR 6118, 15.5.3): γz = 1/(1 − ΔM_d/M1_d), com M1_d = Σ γq·F·z e ΔM_d = Σ P_d·δ_d. Só na
    // rodada com a rigidez absoluta (E = 800·f_pk em kN/m²); deslocamento do nível: o maior dos planos da direção
    const escala = P._EscalaPortico as number | undefined;
    if (escala) {
      const red = resolver(0.8, 0.4);
      for (const d of ['x', 'y'] as const) {
        if (!Fs[d].some(f => f > 0)) continue;
        const Ed = 800 * 1000 * escala;   // E da maior rigidez relativa (1), em kN/m²
        const delta = levels.map((_, k) => Math.max(0, ...red.casos.flatMap((c, ic) => c.dir !== d ? [] : red.todos.map((t, ip) => t.dir === d ? Math.abs(red.por[ic]![ip]!.desloc[k] ?? 0) : 0))) / Ed * gQ);
        const M1 = levels.reduce((a, L, k) => a + gQ * Fs[d][k]! * L.z1, 0);
        const Pd = levels.map(L => { let G0 = 0, Q0 = 0; for (const o of L.F.own.values()) { G0 += o.G.reduce((x, y) => x + y, 0) + o.Wl.reduce((x, y) => x + y, 0); Q0 += o.Q.reduce((x, y) => x + y, 0); } return gG * G0 + gQ * psiQ * Q0; });
        const dM = levels.reduce((a, _, k) => a + Pd[k]! * delta[k]!, 0);
        if (M1 > 0) gamaZ[d] = dM < M1 ? 1 / (1 - dM / M1) : Infinity;
      }
    }
  }
  function construirPlanos(d: 'x' | 'y', fP = 1, fV = 1): PlanoMontado[] {
    const o = d === 'x' ? 'H' : 'V', E = 1, G = 0.4;   // rigidez relativa; na segunda rodada, E de cada trecho (ver _Eporticos)
    const planos = new Map<string, PlanoMontado & {nos: Map<string, number>}>();
    const plano = (l: LinhaPag) => {
      const chave = String(Math.round(o === 'H' ? l.y1 : l.x1));
      let P0 = planos.get(chave); if (!P0) { P0 = {pl: {nos: [], barras: []}, pos: +chave / 100, nos: new Map(), pilares: [], vigas: []}; planos.set(chave, P0); }
      return P0;
    };
    const s0 = (l: LinhaPag) => (o === 'H' ? l.x1 : l.y1);
    const no = (P0: ReturnType<typeof plano>, k: number, sCm: number, z: number): number => {
      // k = nível cujo topo é este nó (−1 = base)
      const chave = `${k}|${Math.round(sCm)}`; let i = P0.nos.get(chave);
      if (i == null) { i = P0.pl.nos.length; P0.pl.nos.push(k < 0 ? {x: sCm / 100, z, fixo: true} : {x: sCm / 100, z, nivel: k}); P0.nos.set(chave, i); }
      return i;
    };
    levels.forEach((L, k) => {
      const Hf = (L.z1 - L.z0) * 100;
      for (const l of L.F.lines) {
        if (l.o !== o || !l.cpanels?.length) continue;
        const P0 = plano(l);
        for (const p of l.cpanels) {
          const sc = s0(l) + (p.a + p.b) / 2, Lp = (p.b - p.a) / 100, t = l.t / 100;
          // trechos rígidos do pilar: peitoril e faixa sobre as aberturas vizinhas (o menor dos dois lados)
          const viz = l.ops.filter(op => Math.abs(op.pos + op.w - p.a) < 2 || Math.abs(op.pos - p.b) < 2);
          const peit = viz.length ? Math.min(...viz.map(op => op.sill)) : 0, sobre = viz.length ? Math.min(...viz.map(op => Math.max(0, Hf - op.sill - op.h))) : 0;
          const a = Math.min(peit, Hf * 0.45) / 100, b = Math.min(sobre, Hf * 0.45) / 100;
          const A = t * Lp, I = P.abasContraventamento !== false && p.secao ? p.secao.I : t * Lp ** 3 / 12;
          const ib = P0.pl.barras.length;
          // segunda rodada: rigidez de cada trecho pelo prisma efetivo dele (E = 800·f_pk, só a proporção importa)
          const Ep = (P._Eporticos as Record<string, number> | undefined)?.[`${k}|${p.key}`] ?? 1;
          P0.pl.barras.push({i: no(P0, k - 1, sc, L.z0), j: no(P0, k, sc, L.z1), E: E * Ep * fP, G: G * Ep * fP, A, I, As: A / 1.2, a, b});
          P0.pilares.push({k, key: p.key, ib});
        }
      }
    });
    // vigas no topo de cada nível: entre nós vizinhos dentro da mesma linha de paredes do nível; trecho sobre abertura
    // flexível (faixa de alvenaria acima da abertura, mínimo 10 cm, a laje), o resto rígido
    levels.forEach((L, k) => {
      const Hf = (L.z1 - L.z0) * 100;
      for (const l of L.F.lines) {
        if (l.o !== o || !l.cpanels?.length) continue;
        const P0 = plano(l), ini = s0(l) - l.t / 2, fim = s0(l) + l.L + l.t / 2, t = l.t / 100;
        // laje apoiada no topo da parede: entra na altura da viga (decisão do revisor, 22/11/2026: a favor da segurança das
        // vergas, que recebem mais esforço com a viga mais rígida)
        const laje = Math.max(0, ...l.sup.filter(x => Math.abs(x.s.level - l.top) <= 1).map(x => x.s.esp ?? 0));
        const Ev = (P._EvigaNivel as Record<number, number> | undefined)?.[k] ?? 1;
        const xs = [...P0.nos.entries()].filter(([c]) => c.startsWith(k + '|')).map(([c, i]) => ({s: +c.split('|')[1]!, i})).filter(n => n.s >= ini - 1 && n.s <= fim + 1).sort((u, v) => u.s - v.s);
        for (let q = 0; q + 1 < xs.length; q++) {
          const A0 = xs[q]!, B0 = xs[q + 1]!; if (B0.s - A0.s < 1) continue;
          const op = l.ops.find(x => s0(l) + x.pos < B0.s - 1 && s0(l) + x.pos + x.w > A0.s + 1);
          let barra: BarraPortico;
          if (op) {
            const o0 = Math.max(A0.s, s0(l) + op.pos), o1 = Math.min(B0.s, s0(l) + op.pos + op.w), hs = (Math.max(10, Hf - op.sill - op.h) + laje) / 100;
            barra = {i: A0.i, j: B0.i, E: E * Ev * fV, G: G * Ev * fV, A: t * hs, I: t * hs ** 3 / 12, As: t * hs / 1.2, a: (o0 - A0.s) / 100, b: (B0.s - o1) / 100};
            P0.vigas.push({k, id: op.id, ib: P0.pl.barras.length});
          } else barra = {i: A0.i, j: B0.i, E, G, A: 1e3, I: 1e3, As: 1e3};   // alvenaria cheia entre os nós: rígida
          P0.pl.barras.push(barra);
        }
      }
    });
    // nó de pilar de cima sem parede nem viga de alvenaria embaixo (apoiado em viga de concreto ou na laje): apoio vertical
    // e à rotação, com o deslocamento horizontal no diafragma
    for (const P0 of planos.values()) for (const [c, i] of P0.nos) {
      const k = +c.split('|')[0]!; if (k < 0) continue;
      const preso = P0.pl.barras.some((b, ib) => (b.j === i && P0.pilares.some(pp => pp.ib === ib)) || ((b.i === i || b.j === i) && !P0.pilares.some(pp => pp.ib === ib)));
      if (!preso) P0.pl.nos[i] = {...P0.pl.nos[i]!, apoio: true};
    }
    return [...planos.values()];
  }

  const fbkFor = (fpkReq: number) => { for (const f of FBK_LIST) if (f >= (P.fbkMin || 4) && kArg * matSpec(f).fpk >= fpkReq - 1e-9) return f; return null; };
  const fbkForG = (fpkReq: number) => { for (const f of FBK_LIST) if (f >= (P.fbkMin || 4) && matSpec(f).fpks >= fpkReq - 1e-9) return f; return null; };
  const fyd50 = 50 / gs;

  // ------------------------------------------------------------------
  // descida de cargas: do topo para a base
  let carry = new Map<LinhaPag, Faixas>(); // linha (do pavimento atual) → faixas vindas de cima
  let carryB = new Map<ApoioLaje, Faixas & {walls: Set<string>}>(); // viga (do pavimento atual) → paredes de cima apoiadas nela
  const beamRes = new Map<string, CargasVigaAerea>();
  const info: string[] = out.info = [...infoPrep];
  const vergaLoads: Map<LinhaPag, Faixas & {Cg: Float64Array; Cq: Float64Array}>[] = []; // por nível
  for (let li = levels.length - 1; li >= 0; li--) {
    const L = levels[li]!, F = L.F;
    const lvl: NivelResultado = {i: L.i, name: L.name, f: L.f, rows: [], fbkReq: 0, gov: null};
    // totais por faixa
    const tot = new Map<LinhaPag, Faixas & {Cg: Float64Array; Cq: Float64Array}>();
    for (const l of F.lines) {
      const o = F.own.get(l)!, c = carry.get(l), n = o.n;
      const G = new Float64Array(n), Q = new Float64Array(n), Cg = new Float64Array(n), Cq = new Float64Array(n);
      for (let i = 0; i < n; i++) { Cg[i] = c ? c.G[i]! : 0; Cq[i] = c ? c.Q[i]! : 0; G[i] = o.G[i]! + o.Wl[i]! + Cg[i]!; Q[i] = o.Q[i]! + Cq[i]!; }
      tot.set(l, {G, Q, Cg, Cq});
    }
    // vigas: paredes de cima + cargas manuais → reações extras nas paredes de apoio; registro para o dimensionamento
    for (const sb of F.sup.filter(x => x.type === 'beam')) {
      const bm = sb.b.bm, n = sb.slab.G.length, Lc = sb.L, Lm = Lc / 100;
      const eG = new Float64Array(n), eQ = new Float64Array(n), cb = carryB.get(sb);
      if (cb) for (let i = 0; i < n; i++) { eG[i]! += cb.G[i]!; eQ[i]! += cb.Q[i]!; }
      const P_: {a: number; G: number; Q: number}[] = [];
      for (const c of (bm.cargas || [])) {
        if (c.tipo === 'conc') { P_.push({a: Math.max(0, Math.min(Lc, +c.a || 0)), G: +c.g || 0, Q: +c.q || 0}); continue; }
        const a = Math.max(0, Math.min(Lc, +c.a || 0)), b = Math.max(a, Math.min(Lc, c.b == null || c.b === '' ? Lc : +c.b));
        for (let i = 0; i < n; i++) { const x0 = i * BIN, x1 = Math.min(Lc, x0 + BIN), ov = Math.max(0, Math.min(b, x1) - Math.max(a, x0)) / 100; eG[i]! += (+c.g || 0) * ov; eQ[i]! += (+c.q || 0) * ov; }
      }
      const [g0, g1] = somaFaixas(eG, Lm), [q0, q1] = somaFaixas(eQ, Lm);
      let pg0 = 0, pg1 = 0, pq0 = 0, pq1 = 0;
      P_.forEach(p => { const r1 = p.a / Lc; pg1 += p.G * r1; pg0 += p.G * (1 - r1); pq1 += p.Q * r1; pq0 += p.Q * (1 - r1); });
      const ext: [number, number][] = [[g0 + pg0, q0 + pq0], [g1 + pg1, q1 + pq1]];
      (sb.ends || [[], []]).forEach((list, ei) => list.forEach(e => {
        const t = tot.get(e.l); if (!t) return;
        const i = Math.max(0, Math.min(t.G.length - 1, Math.floor((e.d + e.l.t / 2) / BIN)));
        t.G[i]! += ext[ei]![0] * e.share; t.Q[i]! += ext[ei]![1] * e.share;
      }));
      const G = new Float64Array(n), Q = new Float64Array(n);
      for (let i = 0; i < n; i++) { G[i] = sb.slab.G[i]! + eG[i]!; Q[i] = sb.slab.Q[i]! + eQ[i]!; }
      const total = G.reduce((a, v) => a + v, 0) + Q.reduce((a, v) => a + v, 0) + P_.reduce((a, p) => a + p.G + p.Q, 0);
      const key = L.f.id + bm.id, prev = beamRes.get(key);
      if (!prev || total > prev.total) beamRes.set(key, {floor: L.f, level: L.name, bm, sb, Lc, BIN, G, Q, P: P_, self: sb.b.loads ? sb.b.loads.self : P.gConc * bm.b * bm.h / 1e4, walls: cb ? [...cb.walls] : [], total,
        hasWalls: !!(cb && cb.G.some(v => v > 0)), R: [0, 1].map(e => [sb.b.loads.G[e] + ext[e]![0] + sb.b.loads.self * Lm / 2, sb.b.loads.Q[e] + ext[e]![1]])});
    }
    // painéis: soma das faixas + metade das faixas sobre vãos vizinhos
    const binsIn = (l: LinhaPag, a: number, b: number, arr: Float64Array) => { let v = 0; arr.forEach((x, i) => { const c = (i + 0.5) * BIN - l.t / 2; if (c >= a && c < b) v += x; }); return v; };
    const rows: LinhaVerif[] = [], interfaces: NonNullable<NivelResultado['interfaces']> = [];
    for (const p of F.allP) {
      const t = tot.get(p.l)!;
      let NG = binsIn(p.l, p.a, p.b, t.G), NQ = binsIn(p.l, p.a, p.b, t.Q);
      for (const o of p.l.ops) {
        const adj = p.l.cpanels!.filter((q: PainelCalc) => Math.abs(q.b - o.pos) < 1 || Math.abs(q.a - (o.pos + o.w)) < 1);
        if (!adj.includes(p)) continue;
        NG += binsIn(p.l, o.pos, o.pos + o.w, t.G) / adj.length; NQ += binsIn(p.l, o.pos, o.pos + o.w, t.Q) / adj.length;
      }
      // graute para compressão da rodada anterior (peso do graute, revisor, 23/11/2026): fração g dos furos do trecho
      // com (1 − área líquida)·t·L·H, descontado o graute que a paginação já pôs no trecho (furos e canaletas)
      const gP = P._grautePeso?.[`${li}|${p.key}`];
      if (gP && !eco) {
        const o = F.own.get(p.l), ja = o?.Wg ? binsIn(p.l, p.a, p.b, o.Wg) : 0;
        NG += Math.max(0, P.gGraute * (1 - P.aliq) * p.t * p.L * gP * F.Hf / 100 - ja);
      }
      rows.push({p, NG, NQ, checks: []});
    }
    // uniformização por grupo de paredes (NBR 16868-1, 11.3)
    if (P.grupos) for (const Gp of F.groups) {
      const rs = rows.filter(r => r.p.group === Gp), Lg = rs.reduce((a, r) => a + r.p.L, 0);
      const nG = rs.reduce((a, r) => a + r.NG, 0) / Lg, nQ = rs.reduce((a, r) => a + r.NQ, 0) / Lg;
      rs.forEach(r => { r.nG = nG; r.nQ = nQ; });
      // cisalhamento nas interfaces do grupo (NBR 16868-1, 9.6; conferência de 23/11/2026): diferença de cada parede para a
      // carga uniformizada, combinação com a acidental principal, interface de menor espessura e altura do pavimento
      if (P.gruposNbr !== false && rs.length > 1) {
        const deltas = rs.map(r => fd(r.NG, r.NQ) - fd(nG * r.p.L, nQ * r.p.L));
        const v = verificarInterfaceGrupo({deltas, t: Math.min(...rs.map(r => r.p.l.t)), h: F.Hf, gamaM: gm});
        interfaces.push({grupo: Gp.name, paredes: rs.map(r => r.p.name), ...v});
        if (!v.ok) W(`${L.name}: grupo ${Gp.name} (${rs.map(r => r.p.name).join(', ')}): cisalhamento na interface τ_d = ${fmt3(v.tau)} MPa > f_vd = ${fmt3(v.fvd)} MPa (f_vk = 0,60 MPa, NBR 16868-1, 6.2.2.6 e 9.6). A uniformização da carga no grupo não está garantida: armar a interface (grampos ou cintas) ou desligar os grupos.`);
      }
    } else rows.forEach(r => { r.nG = r.NG / r.p.L; r.nQ = r.NQ / r.p.L; });
    // interação entre grupos ligados por aberturas (Bastos 11.4.3; revisor, 23/11/2026): taxa da premissa, 0 = isolados
    const taxa = P.grupos && P.gruposNbr !== false ? Math.max(0, Math.min(1, P.taxaInteracao ?? 0)) : 0;
    if (taxa > 0 && F.groups.length > 1) {
      const pai = new Map<GrupoParedes, GrupoParedes>(F.groups.map(g => [g, g])), raiz = (g: GrupoParedes) => { while (pai.get(g) !== g) g = pai.get(g)!; return g; };
      for (const l of F.lines) for (const o of l.ops) {
        const a = l.cpanels?.find((q: PainelCalc) => Math.abs(q.b - o.pos) < 1)?.group, b = l.cpanels?.find((q: PainelCalc) => Math.abs(q.a - (o.pos + o.w)) < 1)?.group;
        if (a && b && raiz(a) !== raiz(b)) pai.set(raiz(a), raiz(b));
      }
      const conj = new Map<GrupoParedes, GrupoParedes[]>(); for (const g of F.groups) { const r0 = raiz(g); conj.set(r0, [...(conj.get(r0) ?? []), g]); }
      for (const gs of conj.values()) {
        if (gs.length < 2) continue;
        const dados = gs.map(g => { const rs = rows.filter(r => r.p.group === g); return {rs, L: rs.reduce((a, r) => a + r.p.L, 0), nG: rs[0]?.nG ?? 0, nQ: rs[0]?.nQ ?? 0}; }).filter(d => d.rs.length);
        const G2 = interacaoEntreGrupos(dados.map(d => ({n: d.nG, L: d.L})), taxa), Q2 = interacaoEntreGrupos(dados.map(d => ({n: d.nQ, L: d.L})), taxa);
        dados.forEach((d, i) => d.rs.forEach(r => { r.nG = G2[i]!; r.nQ = Q2[i]!; }));
      }
    }
    // ações horizontais acumuladas no nível
    const latAt = (d: 'x' | 'y') => { let V = 0, M = 0; for (let j = li; j < levels.length; j++) { const Fj = levels[j]![d === 'x' ? 'Fx' : 'Fy']!; V += Fj; M += Fj * (levels[j]!.z1 - L.z0); } return {V, M}; };
    const latL = {x: latAt('x'), y: latAt('y')};
    // verificações (repetidas se a faixa da argamassa mudar com a f_a especificada do nível)
    const verify = (arg: FaixaArgamassa) => { for (const r of rows) {
      const p = r.p, t = p.t, Lp = p.L, A = t * Lp, nG = r.nG!, nQ = r.nQ!;
      // platibanda (pedido do dono de 12/11/2026): a laje principal apoiada abaixo do topo, sem laje no topo, trava a
      // parede; a altura efetiva do trecho de baixo vai até essa laje e o trecho acima é verificado como balanço
      const plat = alturaPlatibanda(p.l);
      const h: number = (plat ? plat.laje : p.l.top) / 100;
      // NBR 16868-1, 9.4.1 b: h_e = min(h; 0,7·√(h·α_h·ℓ)), ℓ = comprimento do trecho. Decisão do revisor (22/11/2026),
      // hipótese conservadora: só nos trechos com parede de travamento nas duas pontas (α_h = 1,0); o trecho com uma ponta
      // em abertura ou livre fica com h_e = h (a norma não define painel com aberturas).
      const trav = P.alturaEfetivaLateral === false ? 0 : [p.a, p.b].filter(u => pontaTravada(p.l, u, h * 100)).length;
      const he: number = trav === 2 ? alturaEfetiva(h * 100, {alfaV: 1, alfaH: 1, l: p.L * 100}) / 100 : h;
      const lam = he / t, R = 1 - Math.pow(lam / 40, 3);
      // casa térrea com alvenaria de 9 cm: γm = 3,0 e λ ≤ 30 (NBR 16868-1; manual, item 3.1)
      const terrea9 = nPav === 1 && t <= 0.095, gmW = terrea9 ? 3.0 : gm, lamMax = terrea9 ? 30 : 24;
      Object.assign(r, {h, lam, R, gmW, checks: [], ...(he < h - 1e-9 ? {he, travadas: trav} : {})});
      const nd1 = fd(nG, nQ), nd2 = gG * nG + gQ * psiQ * nQ;
      r.sd = nd1 / t / 1000;
      let fpkReq = r.sd * gmW / (0.7 * R), fpkReqG = fpkReq;
      // K da flexão fora do plano com o trecho totalmente grauteado (11.5.2); a 0.11.0 usava 1,5 sempre
      const KG = P.flexoArmada === false ? 1.5 : 2.0;
      r.checks.push({k: 'esbeltez', ok: lam <= lamMax + 1e-9, txt: `λ = ${he < h - 1e-9 ? `h_e/t, h_e = 0,7·√(${fmt(h * 100)}·1,0·${fmt(p.L * 100)}) = ${fmt(he * 100)}` : fmt(h * 100)}/${fmt(t * 100)} = ${fmt(lam)} ≤ ${lamMax}${terrea9 ? ' (casa térrea, alvenaria de 9 cm, γ_m = 3,0)' : ''}`});
      if (nPav > 2 && t < 0.14 - 1e-6) r.checks.push({k: 'espessura efetiva', ok: false, txt: `t = ${fmt(t * 100)} cm < 14 cm (mínimo para edificações com mais de 2 pavimentos)`});
      r.fora = null;
      if (P.vento && p.ext) {
        // flexo-compressão fora do plano por vento (parede biapoiada entre lajes)
        const w = qz(L.z1) * P.cp, Mk = w * h * h / 8, Wm = t * t / 6, K = 1.5;
        const comp = (nd: number, md: number) => nd / (t * R) / 1000 + md / (Wm * K) / 1000;
        const sc = Math.max(comp(nd1, gQ * psiW * Mk), comp(nd2, gQ * Mk));
        const compG = (nd: number, md: number) => nd / (t * R) / 1000 + md / (Wm * KG) / 1000;
        fpkReqG = Math.max(fpkReqG, Math.max(compG(nd1, gQ * psiW * Mk), compG(nd2, gQ * Mk)) * gmW / 0.7);
        const tens = (gQ * Mk / Wm - 0.9 * nG / t) / 1000, ftd = arg.ftN / gm;
        let AsM = 0, AsNec = 0, sp: number | null = null;
        if (tens > ftd) {
          if (P.flexoArmada === false) AsM = Math.max(0, (gQ * Mk * 100 / (0.85 * t * 50) - 0.9 * nG) / fyd50);
          else {
            // NBR 16868-1, 11.5.3 e 11.5.4: faixa de 1 m, integral das tensões de tração com f_s = 0,5·f_yd, na combinação
            // 0,9·G + 1,4·W (a que dá tração), com M_2d = N·h_e²/(3600·t) da mesma combinação quando λ > 16; mínima do 12.2.
            // Com λ ≤ 24, mais força normal reduz a tração (h_e²/(600·t²) < 1), então a combinação de N mínimo governa.
            const M2 = momentoSegundaOrdem(0.9 * nG, he * 100, t * 100);
            AsNec = armaduraTracaoFlexao(0.9 * nG, gQ * Mk * 100 + M2, 100, t * 100).As;
            AsM = armaduraParedeArmada(AsNec, t * 100 * 100);
          }
          const bar = BARS_ALVENARIA.find(b => AsM <= 0 || b.A / AsM * 100 >= 40) || BARS_ALVENARIA[BARS_ALVENARIA.length - 1]!;
          sp = AsM > 0 ? Math.min(120, Math.floor(bar.A / AsM * 100 / 5) * 5) : 120;
          r.foraBar = `Ø${String(bar.d).replace('.', ',')} a cada ${sp} cm`;
        }
        r.fora = {w, Mk, sc, tens, ftd, AsM, sp, ...(P.flexoArmada === false ? {} : {AsNec})};
        fpkReq = Math.max(fpkReq, sc * gmW / 0.7);
        r.checks.push({k: 'tração (vento fora do plano)', ok: true, arm: tens > ftd, txt: tens <= ftd ? `σ_t = ${fmt3(tens)} ≤ f_td = ${fmt3(ftd)} MPa` : `σ_t = ${fmt3(tens)} > ${fmt3(ftd)} MPa → armar: ${r.foraBar}`});
      }
      delete r.plat; delete r.platBar;
      if (plat) {
        // platibanda em balanço, topo livre: h_ef = 2·h_p (NBR 16868-1, altura efetiva de parede com a borda superior
        // livre; a confirmar pelo revisor); carga só o peso próprio; vento em balanço M = w·h_p²/2 na altura da laje
        const hp = plat.hp / 100, lamP = 2 * hp / t, Rp = 1 - Math.pow(Math.min(lamP, 40) / 40, 3), Ng = P.pPar * hp;
        r.checks.push({k: 'platibanda: esbeltez', ok: lamP <= lamMax + 1e-9, txt: `platibanda de ${fmt(plat.hp)} cm acima da laje a ${fmt(plat.laje)} cm: λ = 2·${fmt(plat.hp)}/${fmt(t * 100)} = ${fmt(lamP)} ≤ ${lamMax} (topo livre, h_ef = 2·h)`});
        let w = 0, Mk = 0, tens = 0, AsM = 0, sp: number | null = null, sc = gG * Ng / (t * Rp) / 1000;
        const ftd = arg.ftN / gm;
        if (P.vento && p.ext) {
          w = qz(L.z1) * P.cp; Mk = w * hp * hp / 2;
          const Wm = t * t / 6, K = 1.5;
          sc = gG * Ng / (t * Rp) / 1000 + gQ * Mk / (Wm * K) / 1000;
          fpkReqG = Math.max(fpkReqG, (gG * Ng / (t * Rp) / 1000 + gQ * Mk / (Wm * KG) / 1000) * gmW / 0.7);
          tens = (gQ * Mk / Wm - 0.9 * Ng / t) / 1000;
          if (tens > ftd) {
            if (P.flexoArmada === false) AsM = Math.max(0, (gQ * Mk * 100 / (0.85 * t * 50) - 0.9 * Ng) / fyd50);
            else {
              // mesmo critério da parede (11.5.3, 11.5.4 e 12.2), com h_e = 2·h_p do balanço e N = 0,9·N_g
              const M2 = momentoSegundaOrdem(0.9 * Ng, 2 * hp * 100, t * 100);
              AsM = armaduraParedeArmada(armaduraTracaoFlexao(0.9 * Ng, gQ * Mk * 100 + M2, 100, t * 100).As, t * 100 * 100);
            }
            const bar = BARS_ALVENARIA.find(b => AsM <= 0 || b.A / AsM * 100 >= 40) || BARS_ALVENARIA[BARS_ALVENARIA.length - 1]!;
            sp = AsM > 0 ? Math.min(120, Math.floor(bar.A / AsM * 100 / 5) * 5) : 120;
            r.platBar = `Ø${String(bar.d).replace('.', ',')} a cada ${sp} cm`;
          }
          r.checks.push({k: 'platibanda: vento (balanço)', ok: true, arm: tens > ftd, txt: `M_k = w·h_p²/2 = ${fmt3(w)}·${fmt(hp)}²/2 = ${fmt3(Mk)} kN·m/m; ${tens <= ftd ? `σ_t = ${fmt3(tens)} ≤ f_td = ${fmt3(ftd)} MPa` : `σ_t = ${fmt3(tens)} > ${fmt3(ftd)} MPa → armar na base da platibanda: ${r.platBar}`}`});
        }
        fpkReq = Math.max(fpkReq, sc * gmW / 0.7); fpkReqG = Math.max(fpkReqG, P.vento && p.ext ? 0 : sc * gmW / 0.7);
        r.plat = {hp: plat.hp, laje: plat.laje, lam: lamP, w, Mk, tens, ftd, AsM, sp};
      }
      r.plano = null;
      if (p.lat && p.lat.share > 0) {
        // contraventamento: cisalhamento e flexo-compressão no plano, rateio pela rigidez
        // pórtico equivalente (item 13): V, M e a força normal do efeito de pórtico (N, por metro de trecho, com o vento nos
        // dois sentidos: soma na compressão e desconta na tração); sem ele, o rateio pelas inércias
        const fr = porTrecho.get(`${p.lat.dir}|${li}|${p.key}`), LL = latL[p.lat.dir];
        const V = fr ? fr.V : LL.V * p.lat.share, M = fr ? fr.M : LL.M * p.lat.share, Nw = fr ? fr.N / Lp : 0;
        if (V > 1e-6) {
          // K·R quando uma extremidade do trecho não é travada por flange (NBR 16868-1, 11.5.2): ponta de parede livre ou
          // borda de abertura. Travada: chega outra parede na ponta da linha ou num encontro ao longo dela.
          const travada = (u: number) => (Math.abs(u + p.l.t / 2) < 2 && p.l.startO.length > 0) || (Math.abs(u - (p.l.L + p.l.t / 2)) < 2 && p.l.endO.length > 0)
            || p.l.nodes.some(nd => Math.abs(nd.d - u) <= p.l.t / 2 + 2);
          const flanges = travada(p.a) && travada(p.b);
          const Wp = P.abasContraventamento === false || !p.secao ? t * Lp * Lp / 6 : p.secao.W, K = P.flexoArmada === false ? 1.5 : fatorK({foraDoPlano: false, grauteado: false, travadaPorFlange: flanges, R}), sgv = Math.max(0, 0.9 * nG - gQ * Nw) / t / 1000;
          const fvk = Math.min(arg.fv0 + 0.5 * sgv, arg.fvMax), fvd = fvk / gm, tau = gQ * V / A / 1000;
          // vento principal (G + ψ0·Q + W) e, pela NBR (8.9.9), acidental principal (G + Q + ψ0·W)
          const sc = Math.max((nd2 + gQ * Nw) / (t * R) / 1000 + gQ * M / (Wp * K) / 1000, P.combinacoesNbr === false ? 0 : (nd1 + gQ * psiW * Nw) / (t * R) / 1000 + gQ * psiW * M / (Wp * K) / 1000);
          const st = (gQ * M / Wp - (0.9 * nG - gQ * Nw) / t) / 1000, ftd = arg.ftN / gm;
          let As = 0;
          if (st > ftd) {
            const sc0 = ((0.9 * nG - gQ * Nw) / t + gQ * M / Wp) / 1000;
            // seção toda tracionada (força normal do pórtico maior que a permanente): trapézio de tração
            As = sc0 > 0 ? 0.5 * st * 1000 * (Lp * st / (st + sc0)) * t / fyd50 : 0.5 * (st - sc0) * 1000 * Lp * t / fyd50;
            // NBR 16868-1, 11.5.3: f_s = 0,5·f_yd (o dobro da área com f_yd); 12.2: mínima de 0,10 % da seção t·L,
            // dispensada com 1,4·A_s,nec
            if (P.flexoArmada !== false) As = armaduraParedeArmada(2 * As, t * Lp * 1e4);
          }
          r.plano = {V, M, tau, fvd, fvk, sc, st, ftd, As, ...(fr ? {N: Nw, portico: true} : {})};
          fpkReq = Math.max(fpkReq, sc * gmW / 0.7); fpkReqG = Math.max(fpkReqG, sc * gmW / 0.7);
          if (tau <= fvd + 1e-9 || P.cisalhamentoArmado === false) r.checks.push({k: 'cisalhamento', ok: tau <= fvd + 1e-9, txt: `τ_vd = ${fmt3(tau)} ≤ f_vd = ${fmt3(fvd)} MPa`});
          else {
            // armadura horizontal de cisalhamento (NBR 16868-1, 11.4.3; Bastos 10.5.3): V_a = f_vd·b·d, V_s = 0,75·f_yd·A_sw·d/s,
            // s ≤ 0,5·d e ≤ 60 cm. d = L − meio módulo (barra vertical da borda no primeiro furo). f_pk e f_gk do f_bk mínimo
            // do projeto (o f_bk do nível só sai depois das verificações): V_s,máx fica do lado seguro. Taxa mínima de 0,05 %·t·s
            // (decisão do revisor, 22/11/2026; a norma não fixa taxa para paredes armadas ao cisalhamento).
            const sp0 = matSpec(P.fbkMin || 4), dP = Lp * 100 - C.grid / 2;
            const cis = armaduraCisalhamento({Vd: gQ * V, b: t * 100, d: dP, fvd, fpk: sp0.fpks, fgk: sp0.fgk, elemento: 'parede', minimaObrigatoria: false, gamaM: gm});
            const hor = cis.ok ? escolherArmaduraHorizontal({Vs: cis.Vs, d: dP, aswMin: cis.aswMin}, cis.sMax, ch) : null;
            r.plano.cis = cis; r.plano.hor = hor;
            const okH = cis.ok && !!hor;
            r.checks.push({k: 'cisalhamento', ok: okH, arm: okH, txt: okH
              ? `τ_vd = ${fmt3(tau)} > f_vd = ${fmt3(fvd)} MPa → V_s = ${fmt(cis.Vs)} kN, A_sw/s = ${fmt(hor!.aswNec, 4)} cm²/cm: ${hor!.txt}`
              : `τ_vd = ${fmt3(tau)} > f_vd = ${fmt3(fvd)} MPa; ${cis.why ?? `armadura horizontal não atende A_sw/s = ${fmt(cis.asw, 4)} cm²/cm`}`});
            if (okH) {
              // canaletas armadas na parede: lançadas pelo usuário (fiadas de canaleta da parede) ou pelo botão da página
              // Alvenaria; a barra delas sai no detalhamento com a área pedida (acoDasParedes, barrasHorizontais)
              const fiadas = fiadasCisalhamento(p.l.nC, hor!.fiadas, !!C.respaldo), faltam = fiadasSemCanaleta(fiadas, p.l.bands, p.a, p.b);
              r.plano.canaletas = {fiadas, faltam};
              r.checks[r.checks.length - 1]!.txt += ` nas fiadas ${fiadas.join(', ')}${faltam.length ? ` (falta lançar: ${faltam.join(', ')})` : ''}`;
            }
          }
          r.checks.push({k: 'tração no plano', ok: true, arm: As > 0, txt: As > 0 ? `σ_t = ${fmt3(st)} > ${fmt3(ftd)} MPa → A_s = ${fmt(As)} cm² por borda` : `σ_t = ${fmt3(st)} ≤ ${fmt3(ftd)} MPa`});
        }
      }
      r.fpkReq = fpkReq; r.fpkReqG = Math.min(fpkReq, fpkReqG);
    } };
    verify(arg);
    // especificação de materiais do nível: f_bk automático (prisma oco) ou fixado pelo projetista, demais pela Tabela 3.2, com ajustes
    const lkey = L.f.id + '#' + L.r, ov = (P.matLv || {})[lkey] || {};
    const reqMax = Math.max(0, ...rows.map(r => r.fpkReq!)), gov = rows.find(r => r.fpkReq === reqMax);
    const fbkAuto = Math.max(P.fbkMin || 4, ...rows.map(r => fbkFor(r.fpkReq!) ?? 24));
    const fbkL = eco ? null : (+ov.fbk! > 0 ? +ov.fbk! : fbkAuto);
    const spec: EspecNivel = eco ? {fpk: P.fpkEco, fpks: P.fpkEco} : {...matSpec(fbkL!)};
    if (!eco) for (const k of ['fpk', 'fpks', 'fgk', 'fa'] as const) if (+ov[k]! > 0) { spec[k] = +ov[k]!; spec['ov_' + k] = true; }
    const argL = P.arg === 'auto' || P.arg == null || ARG[P.arg as number] == null ? ARG[argOf(eco ? 4 : spec.fa!)]! : ARG[P.arg as number]!;
    if (argL !== arg) verify(argL);
    const fpkH = kArg * spec.fpk;
    for (const r of rows) {
      const fpkReq = r.fpkReq!;
      if (eco) { r.fbk = null; r.okC = fpkReq <= P.fpkEco + 1e-9; }
      else {
        r.fbk = fbkFor(fpkReq); r.graute = 0;
        if (fpkReq <= fpkH + 1e-9) r.okC = true;
        else if (P.grautComp !== false && fpkReq <= spec.fpks + 1e-9) {
          // grauteamento para aumento da resistência: interpolação linear entre prisma oco e cheio (Tabela 20.1 do manual)
          const eta = (fpkReq - fpkH) / Math.max(1e-9, spec.fpks - fpkH);
          r.graute = eta <= 0.5 + 1e-9 ? 0.5 : 1; r.okC = true;
        } else if (P.grautComp !== false && P.flexoArmada !== false && r.fpkReqG! <= spec.fpks + 1e-9) {
          // totalmente grauteado, com K = 2,0 na flexão fora do plano (NBR 16868-1, 11.5.2)
          r.graute = 1; r.okC = true;
        } else r.okC = false;
      }
      // última rodada do pórtico (decisão do revisor, 23/11/2026): o trecho grauteado na rodada anterior não perde o graute
      const gMin = eco ? 0 : P._grauteMin?.[`${li}|${r.p.key}`] ?? 0;
      if (gMin > (r.graute ?? 0)) { r.graute = gMin; r.grauteMantido = true; }
      // esbeltez do trecho armado: λ ≤ 30 quando ele leva armadura vertical de cálculo (esbeltezMaxima, decisão de 23/11/2026)
      if (r.armEsbeltez && r.foraBar === r.armEsbeltez.barra) delete r.foraBar;
      delete r.armEsbeltez;
      if (P.esbeltezArmada !== false) {
        const vert = (k: string) => r.checks!.some(c => c.k === k && c.arm);
        const terrea9 = nPav === 1 && r.p.t <= 0.095;
        const armP = vert('tração (vento fora do plano)') || vert('tração no plano'), armPl = armP || vert('platibanda: vento (balanço)');
        for (const c of r.checks!) {
          if (c.ok || (c.k !== 'esbeltez' && c.k !== 'platibanda: esbeltez')) continue;
          const arm = c.k === 'esbeltez' ? armP : armPl, lamC = c.k === 'esbeltez' ? r.lam! : r.plat?.lam;
          const lim = esbeltezMaxima({terrea9, armada: arm});
          if (lamC == null || lamC > 30 + 1e-9) continue;
          if (arm && lamC <= lim + 1e-9) { c.ok = true; c.txt = c.txt.replace(/≤ 24\b/, '≤ 30') + ' (alvenaria armada: limite de 30, NBR 16868-1)'; continue; }
          // trecho sem armadura vertical de cálculo com 24 < λ ≤ 30 (decisão do revisor, 23/11/2026): passa a alvenaria
          // armada com a armadura vertical mínima do 12.2, 0,10 %·t por metro (armaduraMinimaParede)
          const AsM = armaduraMinimaParede(r.p.t * 100), bar = BARS_ALVENARIA.find(b => b.A / AsM * 100 >= 40) || BARS_ALVENARIA[BARS_ALVENARIA.length - 1]!;
          const sp = Math.min(120, Math.floor(bar.A / AsM * 100 / 5) * 5), txtBar = `Ø${String(bar.d).replace('.', ',')} a cada ${sp} cm`;
          if (c.k === 'esbeltez') { if (!r.foraBar) r.foraBar = txtBar; r.armEsbeltez = {AsM, sp, barra: txtBar}; }
          else if (!r.platBar) r.platBar = txtBar;
          c.ok = true; c.arm = true;
          c.txt = c.txt.replace(/≤ 24\b/, '≤ 30') + ` → armar com a mínima do 12.2 (0,10 %·t = ${fmt(AsM)} cm²/m): ${txtBar}`;
        }
      }
      const fe = r.graute ? fpkH + r.graute * (spec.fpks - fpkH) : fpkH;
      r.fpkEf = fe;
      r.checks.unshift({k: 'compressão', ok: r.okC, txt: eco ? `f_pk necessário = ${fmt3(fpkReq)} MPa (informado ${fmt(P.fpkEco)} MPa)` : `σ_d = ${fmt3(r.sd!)} MPa → f_pk,nec = ${fmt3(r.graute === 1 && fpkReq > spec.fpks! + 1e-9 ? r.fpkReqG! : fpkReq)} MPa${r.graute === 1 && fpkReq > spec.fpks! + 1e-9 ? ' (K = 2,0 na flexão fora do plano, trecho totalmente grauteado)' : ''} ${r.okC ? '≤' : '>'} ${r.graute ? `f_pk,ef = ${fmt3(fe)} MPa com graute ${r.graute === 1 ? 'em todos os furos' : 'a cada dois furos'} (f_pk = ${fmt3(fpkH)}, f_pk* = ${fmt3(spec.fpks)})` : `f_pk = ${fmt3(fpkH)} MPa (f_bk ${fmt(fbkL!)}${kArg < 1 ? ', argamassa lateral −20%' : ''})`}${!r.okC && P.grautComp !== false ? ` — nem com graute em todos os furos (f_pk* = ${fmt3(spec.fpks)}${P.flexoArmada !== false && r.fpkReqG! < fpkReq - 1e-9 ? `, f_pk,nec com K = 2,0: ${fmt3(r.fpkReqG!)}` : ''})` : ''}`});
      r.ok = r.checks.every(c => c.ok);
    }
    Object.assign(lvl, {fbkReq: eco ? reqMax : fbkL, gov: gov ? gov.p.name : null, fbkAuto, override: +ov.fbk! > 0, spec, arg: argL, lkey, nGraute: rows.filter(r => r.graute).length, ...(interfaces.length ? {interfaces} : {})});
    if (!eco) {
      const fbk = fbkL!;
      lvl.fbkGraute = Math.max(P.fbkMin || 4, ...rows.map(r => fbkForG(r.fpkReq!) ?? 99)); if (!(lvl.fbkGraute < fbk)) lvl.fbkGraute = null;
      // conferência das resistências especificadas (NBR 16868-1 e recomendações do manual, item 3.1)
      const sp = spec as EspecMat & Record<string, unknown>, fbl = fbk / (P.aliq || 0.5), T = matSpec(fbk), mc: Verif[] = [];
      mc.push({k: 'argamassa mínima', ok: sp.fa >= 4 - 1e-9, txt: `f_a = ${fmt(sp.fa)} MPa ≥ 4,0 MPa (valor mínimo sugerido)`});
      mc.push({k: 'argamassa máxima (norma)', ok: sp.fa <= 1.5 * fbk + 1e-9, txt: `f_a = ${fmt(sp.fa)} ≤ 1,5·f_bk = ${fmt(1.5 * fbk)} MPa (NBR 16868-1, risco de fissuras)`});
      mc.push({k: 'argamassa máxima (sugestão)', ok: sp.fa <= 0.7 * fbl + 1e-9, warnOnly: true, txt: `f_a = ${fmt(sp.fa)} ≤ 0,7·f_bk,líq = ${fmt(0.7 * fbl)} MPa (área líquida = ${fmt((P.aliq || 0.5) * 100)}% da bruta)`});
      mc.push({k: 'graute mínimo', ok: sp.fgk >= 15 - 1e-9, txt: `f_gk = ${fmt(sp.fgk)} ≥ 15 MPa (aderência da armadura)`});
      mc.push({k: 'graute máximo (sugestão)', ok: sp.fgk <= 15 + 1e-9 || sp.fgk <= 1.5 * fbl + 1e-9, warnOnly: true, txt: `f_gk = ${fmt(sp.fgk)} ≤ 1,5·f_bk,líq = ${fmt(1.5 * fbl)} MPa (acima disso o graute não aumenta o prisma)`});
      if (sp.ov_fpk || sp.ov_fpks || !T.tab) mc.push({k: 'prisma', ok: true, warnOnly: true, txt: `f_pk/f_bk = ${fmt3(sp.fpk / fbk)} e f_pk*/f_pk = ${fmt3(sp.fpks / sp.fpk)} (tabela: ${fmt3(T.fpk / fbk)} e ${fmt3(T.fpks / T.fpk)}) — confirmar por ensaio de prisma (NBR 16868-3)`});
      lvl.matChecks = mc;
    }
    lvl.rows = rows;
    out.levels[li] = lvl;
    vergaLoads[li] = tot;
    // transferência para o nível de baixo
    const next = new Map<LinhaPag, Faixas>(), nextB = new Map<ApoioLaje, Faixas & {walls: Set<string>}>();
    if (li > 0) {
      const Fb = levels[li - 1]!.F;
      let lost = 0;
      const lostWalls = new Set<string>();
      for (const r of rows) {
        const p = r.p, l = p.l;
        for (let c = p.a + BIN / 2; c < p.b; c += BIN) {
          const [x, y] = lineAt(l, c, 0) as [number, number];
          const dG = r.nG! * BIN / 100, dQ = r.nQ! * BIN / 100;
          const lb = Fb.lines.find(o => onLine(o, x, y) !== null) || Fb.lines.find(o => o.o === l.o && (o.o === 'H' ? Math.abs(o.y1 - y) <= 1 && x >= o.x1 - o.t / 2 && x <= o.x2 + o.t / 2 : Math.abs(o.x1 - x) <= 1 && y >= o.y1 - o.t / 2 && y <= o.y2 + o.t / 2));
          if (!lb) {
            const sb = Fb.sup.find(q => q.type === 'beam' && (q.o === 'H' ? Math.abs(q.y1 - y) <= 1 && x >= q.x1 - l.t && x <= q.x2 + l.t : Math.abs(q.x1 - x) <= 1 && y >= q.y1 - l.t && y <= q.y2 + l.t));
            if (sb) {
              if (!nextB.has(sb)) nextB.set(sb, {G: new Float64Array(sb.slab.G.length), Q: new Float64Array(sb.slab.G.length), walls: new Set()});
              const nb = nextB.get(sb)!, ia = Math.max(0, Math.min(nb.G.length - 1, Math.floor((sb.o === 'H' ? x - sb.x1 : y - sb.y1) / BIN)));
              nb.G[ia]! += dG; nb.Q[ia]! += dQ; nb.walls.add(p.name);
              const msg = `${p.name} (${L.name}) apoiada na viga ${sb.b.bm.name} de ${levels[li - 1]!.name}.`;
              if (!info.includes(msg)) info.push(msg);
              continue;
            }
            lost += dG + dQ; lostWalls.add(p.name); continue;
          }
          const d = lb.o === 'H' ? x - lb.x1 : y - lb.y1;
          if (!next.has(lb)) { const n = Fb.own.get(lb)!.n; next.set(lb, {G: new Float64Array(n), Q: new Float64Array(n)}); }
          const arr = next.get(lb)!, i = Math.max(0, Math.min(arr.G.length - 1, Math.floor((d + lb.t / 2) / BIN)));
          arr.G[i]! += dG; arr.Q[i]! += dQ;
        }
      }
      if (lost > 0.01) W(`Transição: ${fmt(lost)} kN de ${[...lostWalls].join(', ')} (${L.name}) sem parede estrutural embaixo em ${levels[li - 1]!.name} — prever viga de transição.`);
    } else {
      out.found = rows.map(r => ({line: r.p.l.label, a: r.p.a, b: r.p.b, nG: r.nG!, nQ: r.nQ!, l: r.p.l}));
    }
    carry = next; carryB = nextB;
  }
  out.beams = [...beamRes.values()];
  out.floors = out.levels;
  const fbkAt = (i: number) => eco ? null : out.levels[i - 1]!.fbkReq;
  const fpkAt = (i: number) => eco ? P.fpkEco : kArg * out.levels[i - 1]!.spec!.fpk;
  const specAt = (i: number) => out.levels[i - 1]!.spec!;
  out.fbkAt = fbkAt; out.fpkAt = fpkAt; out.specAt = specAt; out.kArg = kArg;
  out.panels = levels.flatMap(L => L.F.allP);

  // ------------------------------------------------------------------
  // vergas, contravergas e coxins: pior caso entre os níveis do pavimento
  const vmap = new Map<string, VergaAlvenaria>(), cmap = new Map<string, ContravergaAlvenaria>(), xmap = new Map<string, Coxim>();
  for (let li = 0; li < levels.length; li++) {
    const L = levels[li]!, F = L.F, tot = vergaLoads[li]!;
    const fpkL = fpkAt(L.i), fpkG = eco ? fpkL : specAt(L.i).fpks; arg = out.levels[L.i - 1]!.arg || arg;
    const fdG = 0.7 * fpkG / gm / 10, fdH = 0.7 * fpkL / gm / 10; // kN/cm²
    // cisalhamento armado das vergas de canaleta (NBR 16868-1, 11.4.3): f_pk do prisma cheio, f_gk do graute, furos no módulo
    const cisDe = (fiadas: number): OpcCisalhamento | undefined => P.cisalhamentoArmado === false ? undefined : ({fiadas, fpk: fpkG, fgk: eco ? 15 : specAt(L.i).fgk ?? 15, passo: C.grid});
    // coxins: tensão de contato sob o apoio da viga ≤ 1,2·f_pk*/γm (NBR 16868-1, cargas concentradas)
    for (const pl of F.pts) {
      const Rd = fd(pl.G, pl.Q), A1 = (pl.b / 100) * (pl.l.t / 100);
      let sd = Rd / A1 / 1000, lim = 1.2 * fpkG / gm, extra: Partial<Coxim> = {};
      if (P.concentradaNbr !== false) {
        // NBR 16868-1, 11.2.4: tensão prévia na parede, média no comprimento do coxim (decisão do revisor, 22/11/2026):
        // cargas de cima e as do pavimento nas faixas de BIN cm sob o coxim, sem a própria carga concentrada; e A2
        // crescendo ao longo da parede o menor entre o espraiamento a 45° na altura do coxim, a região grauteada
        // (comprimento do coxim) e a distância até a ponta da parede ou uma abertura
        const l = pl.l, tl = tot.get(l), o = F.own.get(l), nB = o?.n ?? 1, bin = (d: number) => Math.max(0, Math.min(nB - 1, Math.floor((d + l.t / 2) / BIN)));
        const i0 = bin(pl.d - C.coximL / 2), i1 = bin(pl.d + C.coximL / 2);
        let carga = 0;
        for (let i = i0; i <= i1; i++) carga += (tl ? tl.Cg[i]! + tl.Cq[i]! : 0) + (o ? o.G[i]! + o.Q[i]! : 0);
        carga -= pl.G + pl.Q;
        const sigma0 = g * Math.max(0, carga) / ((i1 - i0 + 1) * BIN / 100) / (l.t / 100) / 1000;
        const a = pl.d - pl.b / 2, b = pl.d + pl.b / 2;
        const esq = Math.max(-l.t / 2, ...l.ops.filter(op => op.pos + op.w <= a + 1).map(op => op.pos + op.w));
        const dir = Math.min(l.L + l.t / 2, ...l.ops.filter(op => op.pos >= b - 1).map(op => op.pos));
        const ext = Math.min(C.coximF * ch, (C.coximL - pl.b) / 2, a - esq, dir - b);
        const r = verificarCargaConcentrada({Rd, b: pl.b, t: l.t, sigma0, fpk: fpkG, gamaM: gm, grauteado: true, extensao: ext, fd: 0.7 * fpkG / gm});
        sd = r.sd; lim = r.lim; extra = {sc: r.sc, sigma0, k: r.k, A1: r.A1, A2: r.A2};
      }
      const key = L.f.id + pl.beam.id + pl.l.key;
      const prev = xmap.get(key);
      const item: Coxim = {floor: L.f.name, beam: pl.beam.name, line: pl.l.label, Rk: pl.G + pl.Q, Rd, sd, lim, ok: sd <= lim + 1e-9, ...extra};
      if (!prev || item.sd / item.lim > prev.sd / prev.lim) xmap.set(key, item);
    }
    for (const l of F.lines) {
      const t = tot.get(l)!, own = F.own.get(l)!;
      for (const o of l.ops) {
        const wcl = o.w / 100, above = Math.max(0, F.Hf - (o.sill + o.h));
        const sumIn = (arr: Float64Array) => { let v = 0; arr.forEach((x, i) => { const c = (i + 0.5) * BIN - l.t / 2; if (c >= o.pos && c < o.pos + o.w) v += x; }); return v / wcl; };
        const gSl = sumIn(own.G), qSl = sumIn(own.Q), gUp = sumIn(t.Cg), qUp = sumIn(t.Cq); // laje + vigas do pavimento; cargas de cima
        if (o.vBeam) { // viga de respaldo/intermediária de concreto faz a verga
          const hv = o.vBeamH!, lef = (o.w + 2 * Math.min(hv / 2, C.apoio / 2)) / 100;
          const wallAbove = Math.max(0, above - o.vBeamGap! - hv) / 100;
          let qWall = P.pPar * wallAbove, qSlab = gSl + qSl + gUp + qUp, arch = false;
          if (P.arco && wallAbove >= 0.866 * lef) { qWall = P.pPar * 0.433 * lef * (8 / 6); qSlab = 0; arch = true; }
          const qSelf = P.gConc * (l.t / 100) * (hv / 100), qd = P.combinacoesNbr === false ? g * (qSelf + qWall + qSlab) : fd(qSelf + qWall + (qSlab ? gSl + gUp : 0), qSlab ? qSl + qUp : 0);
          const Md = qd * lef * lef / 8 * 100, Vd = qd * Math.max(0, wcl / 2 - (hv - P.cob) / 200);
          const rec = {n: 0, hv, lef, qd, qG: qSelf + qWall + (qSlab ? gSl + gUp : 0), qQ: qSlab ? qSl + qUp : 0, qWall, qSlab, qSelf, arch, Md, Vd, r: {ok: true, As: 0, AsMin: 0, sol: {txt: 'viga de concreto'}}, alt: null, tipo: 'concreto', gUp: gUp + qUp};
          const name = `${o.type === 'porta' ? 'P' : 'J'} ${fmt(o.w)}×${fmt(o.h)} · ${o.vBeam}`;
          const item = {o, l, floor: L.f, name, trial: [rec], rec, ok: true, concreto: true, viaViga: o.vBeam, sugereConcreto: false, nSug: 0};
          const key = L.f.id + o.id, prev = vmap.get(key);
          if (!prev || item.rec.Md > prev.rec.Md) vmap.set(key, item);
        }
        // verga de alvenaria armada: menor número de fiadas que atende, a partir do pedido pelo usuário (vergaN) e até
        // P.vergaMax (2 fiadas no sistema de blocos). Regra do dono do produto (11/11/2026): pedido acima desse limite
        // não é atendido em alvenaria; a verga precisa ser de concreto armado, e a altura de concreto é recalculada em
        // concAll subindo de uma em uma fiada (trialConc) até atender. O mesmo vale quando a alvenaria não atende e
        // quando o usuário já marcou a verga como de concreto (aí a busca parte das fiadas lançadas).
        const nFis = Math.max(1, Math.floor(above / ch)), nPed = Math.max(1, o.vergaN || 1);
        const maxN = Math.max(1, Math.min(P.vergaMax, nFis)), acima = !o.vBeam && !eco && nPed > maxN;
        const tentativa = (n: number, concreto: boolean): TentativaVerga => {
          const hv = n * ch - C.joint, lef = (o.w + 2 * Math.min(hv / 2, C.apoio / 2)) / 100;
          const wallAbove = Math.max(0, above - n * ch) / 100;
          let qWall = P.pPar * wallAbove, qSlab = gSl + qSl + gUp + qUp, arch = false;
          if (P.arco && wallAbove >= 0.866 * lef) { qWall = P.pPar * 0.433 * lef * (8 / 6); qSlab = 0; arch = true; }
          const qSelf = (concreto ? P.gConc : P.gGraute) * (l.t / 100) * (hv / 100);
          const qd = P.combinacoesNbr === false ? g * (qSelf + qWall + qSlab) : fd(qSelf + qWall + (qSlab ? gSl + gUp : 0), qSlab ? qSl + qUp : 0);
          const qGk = qSelf + qWall + (qSlab ? gSl + gUp : 0), qQk = qSlab ? qSl + qUp : 0;
          const dcm = hv - P.cob, vaoV: VaoViga | undefined = P.vigasParede === false ? undefined : {lef: lef * 100, vao: o.w, fiada: ch};
          let Md = qd * lef * lef / 8 * 100, Vd = qd * Math.max(0, wcl / 2 - dcm / 200), vento: TentativaVerga['vento'];
          const vw = concreto ? undefined : porVerga.get(`${li}|${o.id}`);
          let tirante: {TA: number; TB: number; frac: number; T: number; d: number; y: number; yMax: number; ok: boolean} | undefined;
          if (vw) {
            // vento na faixa inteira sobre a abertura (decisão do revisor, 22/11/2026): a verga continua dimensionada para as
            // cargas verticais (Md, Vd), e o momento do vento é resistido pela faixa toda, com a barra de baixo da verga como
            // tirante (braço 0,9·d, d = altura da faixa − cobrimento) e a alvenaria acima comprimida. Combinações (8.9.9):
            // vertical principal + ψ0·W e vento principal + ψ0·Q; a área de tirante soma à da flexão da verga.
            const qG = qSelf + qWall + (qSlab ? gSl + gUp : 0), qQ = qSlab ? qSl + qUp : 0, kM = lef * lef / 8 * 100;
            // faixa com vão efetivo/altura < 3 é viga-parede (NBR 16868-1, 11.3.6; item 15): z = 2/3·h ≤ 0,7 do vão livre, no
            // lugar de 0,9·d, e a compressão no topo com y ≤ 2·(d − z) no lugar de 0,2·d
            const hf = Math.max(hv, above), d = hf - P.cob, vpF = !!vaoV && ehVigaParede(vaoV.lef, hf), z = vpF ? bracoVigaParede(hf, o.w) : 0.9 * d;
            const MA = (gG * qG + gQ * qQ) * kM, MB = (gG * qG + gQ * psiQ * qQ) * kM;
            // área de flexão da verga proporcional ao momento vertical de cada combinação, mais o tirante do vento
            const TA = gQ * psiW * vw.M * 100 / z, TB = gQ * vw.M * 100 / z, T = Math.max(TA, TB);
            // compressão na alvenaria oca acima: bloco retangular y = T/(f_d·t) ≤ 0,2·d (vale o braço 0,9·d); na viga-parede,
            // ≤ 2·(d − z) (resultante de compressão a d − z do topo, Figura 12)
            const y = T / (fdH * l.t), yMax = vpF ? Math.max(0, 2 * (d - z)) : 0.2 * d;
            tirante = {TA, TB, frac: MA > 0 ? MB / MA : 1, T, d, y, yMax, ok: y <= yMax + 1e-9};
            // cisalhamento do vento na faixa inteira (alvenaria não armada, f_vd da argamassa); se não passa, vai para a verga
            const tauW = gQ * vw.V / (l.t * hf) * 10, fvdW = arg.fv0 / gm;
            if (tauW > fvdW + 1e-9) Vd = Math.max(Vd + gQ * psiW * vw.V, (gG * qG + gQ * psiQ * qQ) * Math.max(0, wcl / 2 - dcm / 200) + gQ * vw.V);
            // momento negativo nas pontas (o momento da carga vertical na viga biapoiada é nulo ali): pela alvenaria da faixa
            // acima da abertura (t × altura da faixa, f_td paralela às juntas), pela cinta de respaldo, ou barra superior
            const Msup = gQ * vw.M * 100, hs = Math.max(hv, above), Ws = l.t * hs * hs / 6, ftd = arg.ftP / gm / 10;
            const cinta = C.respaldo ? lerBarraTexto(String((C as {barraCinta?: string}).barraCinta ?? '1Ø10')) : null;
            let sup: NonNullable<TentativaVerga['vento']>['sup'];
            if (Msup / Ws <= ftd + 1e-12) sup = {modo: 'alvenaria', txt: `σ_t = ${fmt3(Msup / Ws * 10)} ≤ f_td = ${fmt3(ftd * 10)} MPa na faixa de ${fmt(hs)} cm`};
            else if (cinta && cinta.A * fyd50 * (vpF ? bracoVigaParede(hs, o.w) : 0.9 * (hs - P.cob)) >= Msup - 1e-9) sup = {modo: 'cinta', txt: `cinta de respaldo (${cinta.n}Ø${String(cinta.phi).replace('.', ',')}) na faixa de ${fmt(hs)} cm`};
            else { const rs = designBeam(Msup, 0, l.t, hv, fdG, 'barras', P.cob, arg, undefined, vaoV); sup = {modo: 'barra', txt: rs.sol ? `${rs.sol.txt} superior` : 'não atende', ...(rs.sol ? {A: rs.sol.A} : {})}; }
            vento = {M: vw.M, V: vw.V, Msup, sup, faixa: hf, T, y, ...(vpF ? {vigaParede: {z, yMax, juntas: armaduraJuntasVigaParede(l.t, d, vaoV!.lef, ch)}} : {})};
          }
          if (concreto) return {n, hv, lef, qd, qG: qGk, qQ: qQk, qWall, qSlab, qSelf, arch, Md, Vd, r: {ok: true, As: 0, AsMin: 0, sol: {txt: 'viga de concreto'}}, alt: null, tipo: 'concreto', gUp: gUp + qUp};
          const tipo = P.armPref === 'trelica' ? 'trelica' : 'barras';
          // tirante do vento na faixa (ver acima): A_s ≥ max(A_s,flexão + T_A/f_yd; A_s,flexão·M_B/M_A + T_B/f_yd; A_s,mín)
          const reforcar = (x: ResVergaArmada): ResVergaArmada => {
            if (!tirante || !x.ok || !x.sol || x.AsCalc == null || !x.fyd) return x;
            if (!tirante.ok) return {...x, ok: false, why: `compressão do vento na faixa sobre a abertura: y = ${fmt(tirante.y)} cm > ${Math.abs(tirante.yMax - 0.2 * tirante.d) < 1e-9 ? '0,2·d' : '2·(d − z)'} = ${fmt(tirante.yMax)} cm`};
            const req = Math.max(x.AsCalc + tirante.TA / x.fyd, x.AsCalc * tirante.frac + tirante.TB / x.fyd, x.AsMin ?? 0);
            if (x.sol.A >= req - 1e-9) return {...x, AsVento: req};
            const ops: {txt: string; A: number}[] = x.fyd > FYD50 + 1e-9
              ? [1, 2].flatMap(k => TRELICAS.map(tr => ({txt: `${k} ${tr.nome} (CA-60)${k > 1 ? ' em juntas consecutivas' : ''}`, A: k * tr.A})))
              : [1, 2].flatMap(k => BARS_ALVENARIA.map(bb => ({txt: `${k}Ø${String(bb.d).replace('.', ',')} CA-50`, A: k * bb.A})));
            const sol = ops.filter(o2 => o2.A >= req - 1e-9).sort((u, v) => u.A - v.A)[0];
            return sol ? {...x, sol, AsVento: req} : {...x, ok: false, why: `tirante do vento: A_s = ${fmt3(req)} cm² acima do que cabe na verga`};
          };
          const r = reforcar(designBeam(Md, Vd, l.t, hv, tipo === 'trelica' ? fdH : fdG, tipo, P.cob, arg, cisDe(n), vaoV));
          const alt = reforcar(tipo === 'barras' ? designBeam(Md, Vd, l.t, hv, fdH, 'trelica', P.cob, arg, undefined, vaoV) : designBeam(Md, Vd, l.t, hv, fdG, 'barras', P.cob, arg, cisDe(n), vaoV));
          return {n, hv, lef, qd, qWall, qSlab, qSelf, arch, Md, Vd, r, alt, tipo, gUp: gUp + qUp, ...(vento ? {vento} : {})};
        };
        const trial: TentativaVerga[] = []; let chosen: TentativaVerga | null = null;
        // no ecológico (canaleta de concreto) o pedido acima do limite fica no limite
        for (let n = eco ? Math.min(nPed, maxN) : nPed; !o.vBeam && !acima && n <= maxN; n++) {
          const rec = tentativa(n, false);
          trial.push(rec);
          if (eco ? n === maxN : (rec.r.ok || rec.alt!.ok)) { chosen = rec; break; }
        }
        if (!o.vBeam) {
          const emConcreto = !eco && (acima || !chosen || o.verga === 'concreto');
          const trialConc: TentativaVerga[] = [];
          if (emConcreto) for (let n = o.verga === 'concreto' ? Math.min(nPed, nFis) : 1; n <= nFis; n++) trialConc.push(tentativa(n, true));
          if (acima) W(`${l.label}: a verga ${o.type === 'porta' ? 'da porta' : 'da janela'} em ${fmt(o.pos)} cm pede ${nPed} fiadas; acima de ${maxN} ela precisa ser de concreto armado. A altura necessária é recalculada na etapa Concreto.`);
          const last = (acima ? trialConc[0] : chosen || trial[trial.length - 1])!; // nunca vazio: maxN ≥ 1 e nFis ≥ 1
          const name = `${o.type === 'porta' ? 'P' : 'J'} ${fmt(o.w)}×${fmt(o.h)} · ${l.label} x=${fmt(o.pos)}`;
          const item: VergaAlvenaria = eco ? {o, l, floor: L.f, name, trial, rec: last, ok: true, concreto: true, canaleta: true, sugereConcreto: false, nSug: last.n}
            : acima ? {o, l, floor: L.f, name, trial, rec: last, ok: true, concreto: true, sugereConcreto: o.verga !== 'concreto', nSug: last.n, trialConc}
            : {o, l, floor: L.f, name, trial, rec: last, ok: !!chosen, concreto: o.verga === 'concreto' || !chosen, sugereConcreto: !chosen, nSug: last.n, ...(emConcreto ? {trialConc} : {})};
          if (item.concreto && porVerga.has(`${li}|${o.id}`) && (S as {conc?: {nbr2026?: unknown}}).conc?.nbr2026 === false) W(`${item.name}: verga de concreto numa parede de contraventamento. Os esforços do vento do pórtico equivalente (M = ${fmt(porVerga.get(`${li}|${o.id}`)!.M)} kN·m, V = ${fmt(porVerga.get(`${li}|${o.id}`)!.V)} kN característicos) não entram no dimensionamento da etapa Concreto: conferir.`);
          const key = L.f.id + o.id, prev = vmap.get(key);
          if (!prev || (prev.ok && !item.ok) || (prev.ok === item.ok && (item.nSug > prev.nSug || (item.nSug === prev.nSug && item.rec.Md > prev.rec.Md)))) vmap.set(key, item);
        }
        // contraverga: armadura mínima ou dimensionada como viga invertida
        if (o.type === 'janela' && o.sill > 0 && !o.cBeam) {
          const hv = ch - C.joint, d = hv - P.cob, b = l.t;
          let rec: ContravergaAlvenaria['rec'];
          if (P.contraMode === 'invertida') {
            const lvl = out.levels[li]!, adj = lvl.rows.filter(r => r.p.l === l && (Math.abs(r.p.b - o.pos) < 1 || Math.abs(r.p.a - (o.pos + o.w)) < 1));
            const q = adj.length ? Math.max(...adj.map(r => P.combinacoesNbr === false ? r.nG! + r.nQ! : fd(r.nG!, r.nQ!))) : 0, lef = (o.w + 2 * Math.min(hv / 2, C.apoio / 2)) / 100;
            const qd = P.combinacoesNbr === false ? g * q : q, Md = qd * lef * lef / 8 * 100, Vd = qd * Math.max(0, wcl / 2 - d / 200);
            rec = {mode: 'invertida', Md, r: designBeam(Md, Vd, b, hv, fdG, P.armPref === 'trelica' ? 'trelica' : 'barras', P.cob, arg, cisDe(1), P.vigasParede === false ? undefined : {lef: lef * 100, vao: o.w, fiada: ch})};
          } else {
            const AsMin = 0.0015 * b * d;
            const txt = P.armPref === 'trelica'
              ? (() => { const bar = TRELICAS.find(t => t.A >= AsMin) || TRELICAS[0]!; return {txt: `1 ${bar.nome} (CA-60)`, A: bar.A}; })()
              : (() => { const bar = BARS.find(x => x.d >= 8 && x.A >= AsMin) || BARS[1]!; return {txt: `1Ø${String(bar.d).replace('.', ',')} CA-50`, A: bar.A}; })();
            rec = {mode: 'minima', Md: 0, r: {ok: true, As: AsMin, AsMin, sol: txt}};
          }
          const key = L.f.id + o.id, cprev = cmap.get(key);
          if (!cprev || rec.Md > cprev.rec.Md) cmap.set(key, {o, l, floor: L.f, name: `J ${fmt(o.w)}×${fmt(o.h)} · ${l.label} x=${fmt(o.pos)}`, comp: (o.w + 2 * C.apoio) / 100, rec, ok: rec.r.ok});
        }
      }
    }
  }
  out.vergas = [...vmap.values()]; out.contra = [...cmap.values()]; out.coxins = [...xmap.values()];
  // estabilidade global (NBR 16868-1, 9.1.3): efeitos de 2ª ordem até 10 % dos de 1ª ordem (γz ≤ 1,10)
  if (gamaZ.x != null || gamaZ.y != null) {
    out.gamaZ = gamaZ;
    for (const d of ['x', 'y'] as const) { const gz = gamaZ[d]; if (gz != null && gz > 1.1 + 1e-9) W(`Estabilidade global na direção ${d}: γz = ${Number.isFinite(gz) ? fmt(gz) : 'instável'} > 1,10 (NBR 16868-1, 9.1.3: efeitos de 2ª ordem acima de 10 % dos de 1ª ordem). Enrijecer o contraventamento nessa direção (mais paredes, paredes mais longas ou com abas).`); }
  }
  if (porVerga.size || porTrecho.size) out.porticos = {trechos: Object.fromEntries(porTrecho), vergas: Object.fromEntries(porVerga)};
  // juntas de controle e de dilatação (NBR 16868-1, 10.2.2 e 10.2.3, Tabela 10): avisos, sem mudar o dimensionamento.
  // Cada linha de paredes estruturais (paredes alinhadas e contínuas, como a paginação as junta) é um painel num plano.
  // Material: cerâmico pela NBR; os demais blocos com a coluna do concreto.
  // Armadura horizontal: cintas corridas (bandas da paginação de ponta a ponta) e o respaldo, com a barra de cinta.
  // tijolo ecológico: fora destas verificações (decisão do revisor, 22/11/2026: caso à parte, a tratar depois)
  if (P.avisosConstrutivos !== false && !eco) {
    const cinta = lerBarraTexto(String((C as {barraCinta?: string}).barraCinta ?? '1Ø10'))?.A ?? 0;
    const material = C.system === 'ceramico' ? 'ceramico' as const : 'concreto' as const, curadoVapor = !!(C as {curadoVapor?: boolean}).curadoVapor;
    const vistos = new Set<string>(), extensao = new Map<string, {x0: number; x1: number; y0: number; y1: number; nome: string}>();
    for (const Lv of out.levels) for (const r of Lv.rows) {
      const l = r.p.l, k = Lv.f.id + '|' + l.key, ext = Lv.rows.some(x => x.p.l === l && x.p.ext);
      const e = extensao.get(Lv.f.id) ?? {x0: Infinity, x1: -Infinity, y0: Infinity, y1: -Infinity, nome: Lv.f.name};
      extensao.set(Lv.f.id, {x0: Math.min(e.x0, l.x1, l.x2), x1: Math.max(e.x1, l.x1, l.x2), y0: Math.min(e.y0, l.y1, l.y2), y1: Math.max(e.y1, l.y1, l.y2), nome: e.nome});
      if (vistos.has(k)) continue; vistos.add(k);
      const corridas = new Set(l.bands.filter(b => b.a <= 1 && b.b >= l.L - 1).map(b => b.k));
      if (C.respaldo) corridas.add(l.nC - 1);
      const taxa = taxaArmaduraHorizontal(corridas.size * cinta, l.top, l.t);
      const lim = espacamentoMaximoJuntaControle({material, externa: ext, t: l.t, taxaHorizontal: taxa, abertura: l.ops.length > 0, curadoVapor});
      if (l.L / 100 > lim + 1e-9) {
        const comArm = taxa < 0.0004 ? espacamentoMaximoJuntaControle({material, externa: ext, t: l.t, taxaHorizontal: 0.0004, abertura: l.ops.length > 0, curadoVapor}) : lim;
        W(`${S.floors.length > 1 ? Lv.f.name + ' · ' : ''}${l.label}: parede de ${fmt(l.L / 100)} m num mesmo plano, acima do espaçamento máximo de ${fmt(lim)} m entre juntas verticais de controle (NBR 16868-1, Tabela 10: ${material === 'ceramico' ? 'cerâmico' : 'concreto'}${material === 'concreto' && !curadoVapor ? ' não curado a vapor' : ''}, ${ext ? 'externa' : 'interna'}, t ${l.t >= 14 ? '≥' : '<'} 14 cm, armadura horizontal ${taxa >= 0.0004 ? '≥' : '<'} 0,04 %${l.ops.length ? ', com abertura' : ''}). Prever junta de controle${comArm > lim + 1e-9 && l.L / 100 <= comArm + 1e-9 ? `, armar a parede na horizontal com taxa ≥ 0,04 % (cintas corridas; o limite passa a ${fmt(comArm)} m)` : ''} ou justificar com avaliação específica.`);
      }
    }
    for (const e of extensao.values()) {
      const dim = Math.max(e.x1 - e.x0, e.y1 - e.y0) / 100;
      if (dim > DILATACAO_MAXIMA + 1e-9) W(`${S.floors.length > 1 ? e.nome + ': ' : ''}edificação com ${fmt(dim)} m em planta. A NBR 16868-1 (10.2.2) recomenda juntas de dilatação no máximo a cada ${DILATACAO_MAXIMA} m, salvo avaliação dos efeitos de temperatura e retração.`);
    }
  }
  // detalhamento (NBR 16868-1, seção 12): avisos das verificações que falham, sem mudar o dimensionamento
  if (P.avisosConstrutivos !== false && !eco) {
    const parede = paredeDoBloco(C as {paredeBloco?: unknown}, FAMILIES[C.family]);
    const pre = (f?: {name: string} | null) => (S.floors.length > 1 && f ? f.name + ' · ' : '');
    // a mesma falha (mesmo texto) em várias peças sai num aviso só, com a lista das peças
    const falhas = new Map<string, string[]>();
    const avisar = (onde: string, vs: VerifDetalhe[]) => { for (const v of vs) if (!v.ok) { const l = falhas.get(v.txt) ?? []; if (!l.includes(onde)) l.push(onde); falhas.set(v.txt, l); } };
    const phiDe = (txt: string) => { const m = /Ø\s*([\d]+(?:[.,]\d+)?)/.exec(txt); return m ? parseFloat(m[1]!.replace(',', '.')) : null; };
    // vergas e contravergas de alvenaria armada: barras na canaleta, ou treliça na junta
    const horizontais: {nome: string; floor: Pav; t: number; r: ArmaduraVerga | ResVergaArmada | null | undefined}[] = [
      ...out.vergas.filter(v => !v.concreto && !v.viaViga && !v.canaleta).map(v => ({nome: 'verga ' + v.name, floor: v.floor, t: v.l.t, r: v.rec.r.ok ? v.rec.r : v.rec.alt?.ok ? v.rec.alt : null})),
      ...out.contra.map(c => ({nome: 'contraverga ' + c.name, floor: c.floor, t: c.l.t, r: c.rec.r}))];
    for (const h of horizontais) {
      const txt = h.r?.sol?.txt ?? ''; if (!h.r?.ok || !txt) continue;
      const onde = pre(h.floor) + h.nome;
      if (/treliça/.test(txt)) { const phi = phiDe(txt); if (phi) avisar(onde, [verificarDiametro(phi, true)]); continue; }
      const b = lerBarraTexto(txt); if (!b) continue;
      avisar(onde, [verificarCobrimento(P.cob, b.phi, parede), verificarDiametro(b.phi, false), verificarEspacoEntreBarras(b.n, b.phi, h.t, parede),
        verificarArmaduraMaxima(b.A, areaGrauteCanaleta(h.t, C.bh, P.aliq), 'canaleta'), verificarAncoragemApoio(C.apoio, b.phi)]);
    }
    // barras verticais nos furos: 8 % do furo contando o traspasse (o dobro das barras) e o espaço entre elas
    const linhasVistas = new Set<string>();
    for (const Lv of out.levels) for (const r of Lv.rows) {
      const l = r.p.l, k = Lv.f.id + '|' + l.key;
      if (!linhasVistas.has(k)) {
        linhasVistas.add(k);
        const specs = new Set(l.pts.filter(pt => !pt.dup && pt.bar).map(pt => pt.bar!));
        for (const sp of specs) { const b = lerBarraTexto(sp); if (!b) continue;
          avisar(pre(Lv.f) + l.label + ` (${sp} no furo)`, [verificarDiametro(b.phi, false), verificarEspacoEntreBarras(b.n, b.phi, l.t, parede),
            verificarArmaduraMaxima(2 * b.A, areaGrauteFuro(l.t, C.grid, P.aliq), 'furo com traspasse')]); }
      }
      // armadura vertical mínima da parede armada fora do plano (12.2)
      if (r.fora && r.fora.sp && r.foraBar) { const phi = phiDe(r.foraBar); if (phi) avisar(pre(Lv.f) + r.p.name + ' (vento fora do plano)', [verificarArmaduraMinimaParede(areaBarra(phi) / r.fora.sp * 100, r.fora.AsNec ?? r.fora.AsM, r.p.t * 100)]); }
    }
    for (const [txt, ondes] of falhas) W(`Detalhamento (NBR 16868-1): ${txt}, em ${ondes.length > 3 ? `${ondes.length} peças (${ondes.slice(0, 3).join('; ')}…)` : ondes.join('; ')}.`);
  }
  // altura efetiva (9.4.1): parede transversal que travaria pela geometria, mas sem laje nem viga de respaldo no topo
  for (const k of semTravamentoNoTopo) { const [o, l] = k.split('|'); W(`${o} não trava ${l} na altura efetiva (NBR 16868-1, 9.4.1): ${o} não tem laje nem viga de respaldo no topo. A parede ${l} foi verificada sem esse travamento lateral.`); }
  // canaletas armadas ao cisalhamento ainda não lançadas: aviso só da última passada das verificações de cada nível
  // (verify pode rodar duas vezes quando a faixa da argamassa muda com o f_a especificado)
  for (const Lv of out.levels) for (const r of Lv.rows) {
    const c = r.plano?.canaletas, hor = r.plano?.hor; if (!c?.faltam.length || !hor) continue;
    const pl = c.faltam.length > 1 ? 's' : '';
    W(`${out.levels.length > 1 ? Lv.name + ' · ' : ''}${r.p.name}: o cisalhamento no plano pede canaleta armada (${hor.txt}) na${pl} fiada${pl} ${c.faltam.join(', ')}. Use "Aplicar canaletas" na página Alvenaria ou lance essas fiadas de canaleta na parede.`);
  }
  out.levelsMeta = levels.map(L => ({i: L.i, name: L.name, f: L.f, z0: L.z0, z1: L.z1, Fx: L.Fx, Fy: L.Fy, B: {x: L.F.lat.x.B, y: L.F.lat.y.B}, sumI: {x: L.F.lat.x.sumI, y: L.F.lat.y.sumI}, n: {x: L.F.lat.x.ps.length, y: L.F.lat.y.ps.length}}));
  // pórtico equivalente, segunda rodada (decisão do revisor, 22/11/2026): a primeira rodada usa a mesma rigidez em todas as
  // paredes; com o graute e o bloco de cada nível já escolhidos, o pórtico é refeito com a rigidez de cada trecho pelo prisma
  // efetivo dele (E = 800·f_pk, NBR 16868-1, Tabela 1: só a proporção importa) e as vigas com o prisma cheio do nível (a
  // verga e a cinta são grauteadas: viga mais rígida, a favor da segurança das vergas). Se o graute mudar na segunda
  // rodada, outra, até o máximo de rodadas do usuário (padrão 3, decisão do revisor de 23/11/2026); se ainda mudar, aviso.
  // rodadas: rigidez de cada trecho no pórtico (item 13) e peso do graute para compressão (revisor, 23/11/2026). Sem
  // pórtico, as rodadas servem só ao peso do graute; o mapa de rigidez continua sendo o detector de mudança do graute
  const porPortico = P.porticos !== false && porTrecho.size > 0, pesoG = P.pesoGraute !== false && !eco;
  if (P._Eporticos == null && P._grautePeso == null && (porPortico || (pesoG && out.levels.some(lv => lv.rows.some(r => r.graute))))) {
    const nomeR = porPortico ? 'Pórtico equivalente' : 'Peso do graute';
    // rigidez bruta (f_pk efetivo de cada trecho e prisma cheio das vigas por nível) e normalizada pela maior
    const bruto = (R: ResultadoAlvenaria) => {
      const E: Record<string, number> = {}, Ev: Record<number, number> = {};
      levels.forEach((L, k) => { const lv = R.levels[L.i - 1]; if (!lv?.spec) return; for (const r of lv.rows) E[`${k}|${r.p.key}`] = r.fpkEf ?? lv.spec.fpk!; Ev[k] = lv.spec.fpks ?? lv.spec.fpk!; });
      return {E, Ev};
    };
    const normal = (b: {E: Record<string, number>; Ev: Record<number, number>}) => {
      const E = {...b.E}, Ev = {...b.Ev}, mx = Math.max(1e-9, ...Object.values(E), ...Object.values(Ev));
      for (const k of Object.keys(E)) E[k]! /= mx; for (const k of Object.keys(Ev)) Ev[+k]! /= mx;
      return {E, Ev, mx};
    };
    const mapa = (R: ResultadoAlvenaria) => normal(bruto(R));
    const grauteDe = (R: ResultadoAlvenaria) => {
      const g: Record<string, number> = {};
      levels.forEach((L, k) => { for (const r of R.levels[L.i - 1]?.rows ?? []) if (r.graute) g[`${k}|${r.p.key}`] = r.graute; });
      return g;
    };
    const maior = <T extends string | number>(xs: Record<T, number>[]) => { const o = {} as Record<T, number>; for (const x of xs) for (const k of Object.keys(x) as T[]) o[k] = Math.max(o[k] ?? -Infinity, x[k]); return o; };
    const igual = (a: Record<string, number>, b: Record<string, number>) => Object.keys(a).every(k => Math.abs(a[k]! - (b[k] ?? NaN)) < 1e-9);
    const trechosQueMudam = (a: Record<string, number>, b: Record<string, number>) => Object.keys(b).filter(k => Math.abs(b[k]! - (a[k] ?? NaN)) >= 1e-9).map(k => k.split('|')[1]).filter((v, i, x) => x.indexOf(v) === i).slice(0, 6).join(', ');
    const maxR = Math.min(10, Math.max(2, Math.round(P.rodadasPorticoMax ?? RODADAS_PORTICO_PADRAO)));
    // última rodada (decisão do revisor, 23/11/2026): o trecho grauteado na rodada anterior não perde o graute, e a
    // rigidez assumida já é a desse graute. Vale na rodada máxima e logo depois de um ciclo (o graute volta ao de duas
    // rodadas atrás): aí o graute mantido é a união das duas soluções do ciclo
    const hist: ResultadoAlvenaria[] = [out];
    let m = mapa(out), ant: typeof m | null = null, R2 = out, rodadas = 1, ciclo = false;
    while (rodadas < maxR) {
      const ultima = ciclo || rodadas + 1 === maxR, base = hist.slice(ciclo ? -2 : -1);
      const usado = ultima ? (() => { const b = base.map(bruto); return normal({E: maior(b.map(x => x.E)), Ev: maior(b.map(x => x.Ev))}); })() : m;
      const gMin = ultima ? maior(base.map(grauteDe)) : undefined;
      const gPeso = pesoG ? (gMin ?? grauteDe(hist[hist.length - 1]!)) : undefined;
      R2 = calcStructure({...S, calc: {...(S.calc || {}), _Eporticos: usado.E, _EvigaNivel: usado.Ev, _EscalaPortico: usado.mx, ...(gMin ? {_grauteMin: gMin} : {}), ...(gPeso ? {_grautePeso: gPeso} : {})}}, RESALL); rodadas++; hist.push(R2);
      const m2 = mapa(R2);
      if (ultima) {
        const mant = R2.levels.flatMap(lv => lv.rows.filter(r => r.grauteMantido).map(r => (R2.levels.length > 1 ? lv.name + ' · ' : '') + r.p.name));
        if (mant.length) R2.warnings.push(`${nomeR}: na última rodada (${rodadas}) o graute da rodada anterior foi mantido em ${mant.length} trecho(s) que a compressão já dispensaria (${mant.slice(0, 6).join(', ')}${mant.length > 6 ? ', …' : ''})${ciclo ? ', porque o graute alternava entre duas soluções' : ''}.`);
        if (!igual(usado.E, m2.E)) R2.warnings.push(`${nomeR}: o graute dos trechos ainda mudou na rodada ${rodadas} (máximo das premissas: ${maxR}) da rigidez das paredes, mesmo mantendo o graute da anterior (${trechosQueMudam(usado.E, m2.E)}); os esforços são os da última rodada. Conferir os trechos grauteados ou aumentar o número de rodadas.`);
        break;
      }
      if (igual(m.E, m2.E)) break;
      // ciclo: a rigidez volta à de duas rodadas atrás (um trecho ganha graute, atrai esforço de outro, perde; e assim por
      // diante); a próxima rodada é a última, com a união das duas soluções
      if (ant && igual(ant.E, m2.E)) ciclo = true;
      ant = m; m = m2;
    }
    delete R2.P._Eporticos; delete R2.P._EvigaNivel; delete R2.P._EscalaPortico; delete R2.P._grauteMin; delete R2.P._grautePeso;
    R2.rodadasPortico = rodadas;
    return R2;
  }
  return out;
}
