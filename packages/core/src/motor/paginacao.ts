/**
 * Paginação da alvenaria: famílias de blocos, configuração e migração do arquivo de projeto, alinhamentos de paredes
 * e topologia dos encontros, respaldo e número de fiadas, canaletas (vergas, contravergas, cintas, vigas de concreto),
 * nichos de vigas, pilares, pontos de graute e a escolha dos blocos fiada a fiada por programação dinâmica, com
 * controle de juntas a prumo e blocos de encontro T/L.
 *
 * Convertido de motor/paginacao.js (protótipo 0.11.0) para TypeScript estrito, com o mesmo algoritmo na mesma ordem
 * (resultado idêntico, conferido em teste). Unidades: cm.
 */
import {fmt} from '../unidades';
import {CALC_VERSION, LIMITE_PAVIMENTOS, SCHEMA_VERSION} from '../versao';
import {FAIXAS, dentroDaFaixa, validarProjeto} from '../validacao';
import {defaultCalc} from './alvenaria';
import {CONC_DEF} from './concreto';
import {FUND_DEF, normFund} from './fundacoes';
import type {PainelCalc} from './alvenaria';

export {fmt, SCHEMA_VERSION, CALC_VERSION};

// ---------------------------------------------------------------------------------------------------------------
// tipos

export type Orientacao = 'H' | 'V';
export type TipoPeca = 'inteiro' | 'meio' | 'especial' | 'compensador';
/** bloco de uma família: can = existe como canaleta U; soCan = só existe como canaleta; j = existe como bloco J */
export interface Bloco { name: string; L: number; kind: TipoPeca | string; active?: boolean; uso?: 'T' | 'L' | string; can?: boolean; soCan?: boolean; j?: boolean; }
/** bloco J: altura da aba alta (lado de fora, fôrma da laje) e do lado baixo (onde a laje se apoia), cm */
export interface BlocoJ { nome: string; alto: number; baixo: number; }
/** bloco de altura reduzida da fiada de compensação (h = altura em cm; sem h, 9 cm) */
export interface BlocoAlt { name: string; L: number; h?: number; }
export interface Familia {
  sys: 'bloco' | 'ecologico'; label: string; grid: number; t?: number; bh?: number; joint?: number; cat?: string;
  /** espessura das paredes do bloco (cm), para o cobrimento e o espaço útil do graute (NBR 16868-1, 12.1 e 12.5) */ paredeBloco?: number;
  blocks: Bloco[]; alt9?: BlocoAlt[]; lines?: Record<string, Bloco[]>; jotas?: BlocoJ[];
}
export interface ConfigPag {
  system: string; family: string; joint: number; t: number; bh: number; wallH: number; grid: number;
  respaldoL: boolean; cintasCorridas: boolean; pilMax: number; grampoEsp: number; cola: number; canalCada: number;
  /** pilaretes mínimos em cada canto ou encontro de paredes (tijolo ecológico: 2; 0 ou 1 = só o do encontro) */ pilEncontro?: number;
  /** regras de amarração do revisor (23/11/2026): peça de T obrigatória no T e peças de encontro só como último recurso, a partir das pontas; ausente = regra da 0.11.0 */ amarracaoT?: boolean;
  /** nenhuma barra vertical atravessa uma abertura (dono, 23/11/2026; barrasNasAberturas); ausente = 0.11.0 */ barrasForaDosVaos?: boolean;
  /** vão (cm) acima do qual a verga sem escolha do usuário tem 2 fiadas (tijolo ecológico: 100; 0 = sempre 1) */ vergaVao2?: number;
  respaldo: boolean; apoio: number; flip: boolean; folgaVed: number; apoioViga: number; coximL: number; coximF: number;
  autoGraute: boolean; barra: string; espelho: number;
  blocks: Bloco[]; lines: Record<string, Bloco[]> | null; alt9: BlocoAlt[] | null;
  /** alturas comerciais do bloco J (peças marcadas com j) */ jotas?: BlocoJ[] | null;
  [k: string]: unknown;
}
/** encontro no meio da parede: posição e paredes que chegam */
export interface No { d: number; others: Linha[]; }
export interface AberturaLinha {
  id: string; wallId: string; type: 'porta' | 'janela' | string; pos: number; w: number; h: number; sill: number;
  verga?: string; vergaN?: number;
  top?: number; kVerga?: number; kContra?: number; issues?: string[]; vN?: number;
  vBeam?: string | null; vBeamH?: number; vBeamGap?: number; cBeam?: boolean;
}
export interface GrauteLinha { id: string; wallId: string; type: string; pos: number; len?: number; y0?: number; y1?: number; cada?: number; bar?: string; }
export interface PontoGraute { d: number; manual: boolean; bar?: string; id?: string; dup?: boolean; pil?: boolean; /** 2º pilarete do canto ou encontro */ enc?: boolean;
  /** tijolo ecológico: a barra morre no peitoril da abertura acima dela (cm, a partir da base da parede); ausente = até o topo */ ate?: number; }
/** faixa de canaleta numa fiada */
export interface Banda { k: number; a: number; b: number; lab: string; }
/** viga de concreto na parede: respaldo (fiadas do topo) ou intermediária */
export interface VigaParede { tipo: 'resp' | 'int'; k0: number; k1: number; y0: number; y1: number; segs: [number, number][]; name: string; id: string; ops: string[]; }
export interface Peca {
  x0: number; x1: number; L: number; kind: string; name: string; uso: string | null; can: boolean; lb: boolean; flange: number; cells: number;
  gc: number[]; gall: boolean; cox: boolean; endA: string | null; endB: string | null; grf?: boolean; semJ?: boolean;
  /** junta vertical depois da peça quando o trecho fechou com junta ajustada (regra do revisor, 0,8 a 1,2 cm) */ junta?: number;
  /** bloco J comercial adotado ("29/19", "31/19", "19/9"); sem ele, J sem altura comercial que sirva */ jTipo?: string;
}
/** junta: [posição, peso, tipo] */
export type Junta = [number, number, string];
export interface Fiada { k: number; po: Orientacao; s: number; e: number; segs: [number, number][]; pieces: Peca[]; joints: number[]; allJ: Junta[]; }
/** retângulo (laje, pilar) com coordenadas ordenadas */
export interface Ret { x1: number; y1: number; x2: number; y2: number; }
export type LajePag = Ret & {id: string; name: string; level: number; esp: number; nv?: string; [k: string]: unknown};
/** alinhamento de paredes colineares contíguas do mesmo tipo (unidade de paginação e de cálculo) */
export interface Linha {
  ids: string[]; names: string[]; o: Orientacao; kind: string; t: number; hSet: number | null;
  /** junta vertical própria da parede (cm; ausente = a da configuração) */ ju?: number; vr: number; vi: number[]; cf: number[];
  x1: number; y1: number; x2: number; y2: number; ops: AberturaLinha[]; gr: GrauteLinha[];
  L: number; label: string; key: string; startO: Linha[]; endO: Linha[]; nodes: No[];
  sup: {s: LajePag; r: [number, number]}[]; topSrc: string; top: number; nC: number; ajuste: number; gap: number; ref?: number;
  /** nível da laje principal mais alta apoiada na parede (null sem laje) */ slabTop?: number | null;
  ajusteBlocos?: {name: string; n: number}; ajusteViga?: number;
  /** respaldo com bloco J 19/9 numa fiada a mais, no lugar da fiada de compensação de 9 cm */ j19?: boolean;
  /** J baixo usado nessa fiada a mais (ex.: '19/9', '19/11') */ jBaixo?: string;
  bands: Banda[]; cverga: {a: number; b: number; a1: number; b1: number; k0: number; k1: number; id: string}[]; cbeams: VigaParede[];
  pockets: {a: number; b: number; bot: number; top: number; name: string}[]; coxins: {k0: number; k1: number; a: number; b: number; name: string}[];
  pils: {a: number; b: number; bot: number; top: number; name: string; id: string}[];
  pts: PontoGraute[]; faixas: {a: number; b: number; y0: number; y1: number; id: string; cada: number}[];
  blockSet: string[]; courses: Fiada[]; prumo: {k: number; x: number; tipo: 'semT' | 'corrido' | 'encontro'}[]; prumoT: number;
  avisoSemJ?: boolean; grfL?: number; telas: number; grautL: number; acoM: number;
  /** painéis de cálculo, preenchidos pela descida de cargas (alvenaria.ts) */ cpanels?: PainelCalc[];
}
export interface Aviso { lvl: 'err' | 'warn'; line: string | null; msg: string; }
export interface VigaPag { bm: any; top: number; bot: number; bo: Orientacao; sup: string[]; }
export interface PilarPag { pl: any; r: Ret; top: number; bot: number; sup: string[]; }
export interface ResultadoPaginacao {
  lines: Linha[]; maxC: number; ch: number; warnings: Aviso[]; beams: VigaPag[]; slabs: LajePag[]; grampos: number; pillars: PilarPag[]; invalid?: boolean;
}

// ---------------------------------------------------------------------------------------------------------------
// sistemas, famílias e configuração

export const SYSTEMS: Record<string, {label: string; short: string; piece: string}> = {
  bloco: {label: 'Blocos estruturais (concreto/cerâmico) — NBR 16868', short: 'paginação · NBR 16868', piece: 'Bloco'},
  ecologico: {label: 'Tijolo ecológico (solo-cimento) — NBR 8491', short: 'tijolo ecológico · NBR 8491', piece: 'Tijolo'}
};
/**
 * Blocos J comerciais genéricos, 14×19 em planta (decisão do dono, 12/11/2026): 29/19 (laje de 10 cm), 31/19 (laje
 * de 12 cm) e 19/9, que dispensa a fiada de compensação de 9 cm (a laje se apoia no lado de 9 cm e a aba de 19 cm
 * faz a fôrma).
 */
export const JOTAS: BlocoJ[] = [{nome: '29/19', alto: 29, baixo: 19}, {nome: '31/19', alto: 31, baixo: 19}, {nome: '19/9', alto: 19, baixo: 9}];
/** bloco J da linha 19 (catálogo comercial): abas altas 27, 29 e 31 sobre 19; baixos 11, 9 e 7 sob a aba de 19 */
export const JOTAS_19: BlocoJ[] = [{nome: '27/19', alto: 27, baixo: 19}, {nome: '29/19', alto: 29, baixo: 19}, {nome: '31/19', alto: 31, baixo: 19},
  {nome: '19/11', alto: 19, baixo: 11}, {nome: '19/9', alto: 19, baixo: 9}, {nome: '19/7', alto: 19, baixo: 7}];
export const FAMILIES: Record<string, Familia> = {
  '29': {sys: 'bloco', label: 'Família 29 (14×29)', grid: 15, blocks: [
    {name: '14×29', L: 29, kind: 'inteiro'},
    {name: '14×14', L: 14, kind: 'meio'},
    {name: '14×44', L: 44, kind: 'especial', uso: 'T'},
    {name: '14×4 (pastilha)', L: 4, kind: 'compensador'},
    {name: '14×9 (compensador)', L: 9, kind: 'compensador'}]},
  '39': {sys: 'bloco', label: 'Família 39 (14×39)', grid: 20, blocks: [
    {name: '14×39', L: 39, kind: 'inteiro'},
    {name: '14×19', L: 19, kind: 'meio'},
    {name: '14×34', L: 34, kind: 'especial', uso: 'L'},
    {name: '14×54', L: 54, kind: 'especial', uso: 'T'},
    {name: '14×4 (pastilha)', L: 4, kind: 'compensador'},
    {name: '14×9 (compensador)', L: 9, kind: 'compensador'}]},
  // Famílias comerciais genéricas (peças usuais de fábrica, sem fabricante): canaletas U, blocos J e altura 9.
  // Conferidas com dois catálogos de mercado (12/11/2026): o 14×34 existe com altura cheia (canto L em todas as
  // fiadas, amarração da família 39) e há o compensador 14×5.
  'blc29': {sys: 'bloco', label: 'Comercial · Linha 14, família 29', grid: 15, cat: 'comercial', blocks: [
    {name: '14×29', L: 29, kind: 'inteiro', can: true},
    {name: '14×14', L: 14, kind: 'meio'},
    {name: '14×44', L: 44, kind: 'especial', uso: 'T'},
    {name: '14×9 (compensador)', L: 9, kind: 'compensador'},
    {name: '14×5 (compensador)', L: 5, kind: 'compensador'}],
  alt9: [{name: '14×39×9', L: 39}, {name: '14×34×9', L: 34}],
  lines: {'9': [{name: '9×29', L: 29, kind: 'inteiro'}, {name: '9×39', L: 39, kind: 'especial', can: true}, {name: '9×19', L: 19, kind: 'especial'}, {name: '9×9 (compensador)', L: 9, kind: 'compensador'}],
    '11.5': [{name: '11,5×31,5', L: 31.5, kind: 'inteiro'}, {name: '11,5×19', L: 19, kind: 'meio'}, {name: '11,5×39', L: 39, kind: 'especial'}],
    '19': [{name: '19×39', L: 39, kind: 'inteiro', can: true}, {name: '19×19', L: 19, kind: 'meio', can: true}]}},
  'blc39': {sys: 'bloco', label: 'Comercial · Linha 14, família 39', grid: 20, cat: 'comercial', jotas: JOTAS, blocks: [
    {name: '14×39', L: 39, kind: 'inteiro', can: true},
    {name: '14×19', L: 19, kind: 'meio', can: true, j: true},
    {name: '14×54', L: 54, kind: 'especial', uso: 'T'},
    {name: '14×34', L: 34, kind: 'especial', uso: 'L', can: true},
    {name: '14×9 (compensador)', L: 9, kind: 'compensador'},
    {name: '14×5 (compensador)', L: 5, kind: 'compensador'}],
  alt9: [{name: '14×39×9', L: 39}, {name: '14×34×9', L: 34}],
  lines: {'9': [{name: '9×39', L: 39, kind: 'inteiro', can: true}, {name: '9×19', L: 19, kind: 'meio'}, {name: '9×29', L: 29, kind: 'especial'}, {name: '9×9 (compensador)', L: 9, kind: 'compensador'}],
    '11.5': [{name: '11,5×39', L: 39, kind: 'inteiro'}, {name: '11,5×19', L: 19, kind: 'meio', j: true}, {name: '11,5×31,5', L: 31.5, kind: 'especial'}],
    '19': [{name: '19×39', L: 39, kind: 'inteiro', can: true}, {name: '19×19', L: 19, kind: 'meio', can: true}]}},
  // Linha 19: catálogo comercial, família 19×39×19 (dono, 12/11/2026). Com parede de 19 o canto amarra com o
  // próprio 19×39 (19 + 1 + 19), lançado como "contrafiamento L" para a modulação partir dele; T com 19×59
  // (20 + 19 + 20); ajuste com o contrafiamento compensador 19×24 e as pastilhas 4, 6,5 e 9.
  'blc19': {sys: 'bloco', label: 'Comercial · Linha 19 (família 39)', grid: 20, t: 19, cat: 'comercial', jotas: JOTAS_19, blocks: [
    {name: '19×39', L: 39, kind: 'inteiro', can: true, j: true},
    {name: '19×19', L: 19, kind: 'meio', can: true, j: true},
    {name: '19×39 (contrafiamento L)', L: 39, kind: 'especial', uso: 'L', can: true},
    {name: '19×59 (contrafiamento T)', L: 59, kind: 'especial', uso: 'T', can: true},
    {name: '19×24 (contrafiamento compensador)', L: 24, kind: 'especial'},
    {name: '19×9 (pastilha)', L: 9, kind: 'compensador'},
    {name: '19×6,5 (pastilha)', L: 6.5, kind: 'compensador'},
    {name: '19×4 (pastilha)', L: 4, kind: 'compensador'}],
  alt9: [{name: '19×39×11', L: 39, h: 11}, {name: '19×19×11', L: 19, h: 11}, {name: '19×39×9', L: 39, h: 9}, {name: '19×19×9', L: 19, h: 9},
    {name: '19×39×7', L: 39, h: 7}, {name: '19×19×7', L: 19, h: 7}],
  lines: {'14': [{name: '14×39', L: 39, kind: 'inteiro', can: true}, {name: '14×19', L: 19, kind: 'meio', can: true, j: true}, {name: '14×54', L: 54, kind: 'especial', uso: 'T'}, {name: '14×34', L: 34, kind: 'especial', uso: 'L', can: true}, {name: '14×9 (compensador)', L: 9, kind: 'compensador'}, {name: '14×5 (compensador)', L: 5, kind: 'compensador'}],
    '9': [{name: '9×39', L: 39, kind: 'inteiro', can: true}, {name: '9×19', L: 19, kind: 'meio'}, {name: '9×9 (compensador)', L: 9, kind: 'compensador'}]}},
  'e125': {sys: 'ecologico', label: 'Tijolo 12,5×25 (h 7)', grid: 12.5, t: 12.5, bh: 7, joint: 0, blocks: [
    {name: '12,5×25', L: 25, kind: 'inteiro'},
    {name: '12,5×12,5', L: 12.5, kind: 'meio'}]},
  'e15': {sys: 'ecologico', label: 'Tijolo 15×30 (h 7)', grid: 15, t: 15, bh: 7, joint: 0, blocks: [
    {name: '15×30', L: 30, kind: 'inteiro'},
    {name: '15×15', L: 15, kind: 'meio'}]}
};
export const SYS_DEFAULTS: Record<string, {respaldoL: boolean; cintasCorridas: boolean; pilMax: number; grampoEsp: number; cola: number; canalCada: number; pilEncontro: number; vergaVao2: number}> = {
  bloco: {respaldoL: true, cintasCorridas: false, pilMax: 0, grampoEsp: 0, cola: 0, canalCada: 0, pilEncontro: 0, vergaVao2: 0},
  // tijolo ecológico (Buson, Autoconstrução com tijolos prensados, 6.6): colunas a cada 1,0 m (térrea), 2 nos cantos e encontros
  ecologico: {respaldoL: false, cintasCorridas: true, pilMax: 100, grampoEsp: 50, cola: 0.53, canalCada: 0, pilEncontro: 2, vergaVao2: 100}
};
/** custo relativo de cada tipo de peça no otimizador */
export const KCOST: Record<string, number> = {inteiro: 1, meio: 1.5, especial: 3, compensador: 8};
/** blocos de encontro: baratos onde cumprem a função (T sobre o encontro, L no canto), caros fora dela */
export const USO_COST = {ok: 1.2, fora: 4};
/** preenchimento com graute onde nenhuma peça encaixa: 30 + 3 por cm */
export const COMP_COST = 30;
/**
 * Modulação a partir dos cantos e encontros (apontamento do dono de 12/11/2026, modulacao-cantos.md): peça de ajuste
 * (meio bloco, compensador, especial fora da função, graute) custa até PONTA_PEN a mais quanto mais perto de um
 * canto ou encontro, de modo que o ajuste vá para o meio do trecho (ou para junto de uma abertura).
 */
export const PONTA_PEN = 2;
/** canto em que a parede passa sem a peça de canto do catálogo (14×34): pesa mais que um compensador + especial no meio */
export const CANTO_L_PEN = 10;
/**
 * Regras de amarração do revisor (23/11/2026, com config.amarracaoT):
 * - no encontro em T em que a parede passa, a peça de T do catálogo (14×44, 14×54, 19×59) é obrigatória, centrada no
 *   nó (centro da peça a até 0,5 cm do eixo do nó): peça comum ou junta sobre o nó paga T_PEN; a peça de canto
 *   (14×34) no canto passa a ter o mesmo peso;
 * - peças de T e de L fora da função ficam como último recurso: mais caras que o meio bloco e o compensador, mais
 *   baratas que uma junta a prumo e que o preenchimento com graute; quando entram, vão para a extremidade do trecho
 *   (primeira/última peça, ou colada na peça de canto): "a partir da extremidade da parede", não para o meio;
 * - na família 39 comercial o compensador é de 9 cm: trecho com resto de 5 cm só fecha com número ímpar de peças de
 *   35/55 (14×34, 14×54), e aí a peça de encontro fora da função entra na ponta em vez do graute puro.
 */
/** peça de T ou de canto faltando no encontro, com a regra do revisor ("nos encontros é obrigado a ter"): acima de tudo */
export const T_PEN = 300;
export const USO_FORA_REGRA = 12;
/** peça de encontro fora da função longe da ponta do trecho: só entra a partir da extremidade */
export const FORA_MEIO = 15;
/** junta a prumo (|Δ| < 2 cm da junta da fiada vizinha) com a regra do revisor: depois do graute puro (30 + 3/cm) */
export const PRUMO_DURO = 250;
/**
 * Ordem de preferência do revisor (23/11/2026) para fechar um trecho, com config.amarracaoT:
 *   0 meio bloco e compensador → 1 ajuste da junta vertical (0,8 a 1,2 cm) → 2 peça de encontro fora da função →
 *   3 ajuste da junta + peça de encontro → 4 graute puro → 5 junta a prumo.
 * O DP (fillBase) resolve os níveis 0, 2, 4 e 5 pelos custos (meio 1,5 < compensador 8 < encontro fora 16 <
 * graute 30 + 3/cm < prumo 250); o ajuste de junta é tentado por fill quando o resultado precisa de nível ≥ 2, e a
 * escolha final é lexicográfica: menor nível, depois menor custo.
 */
export const NIVEL = {base: 0, junta: 1, encontro: 2, juntaEncontro: 3, graute: 4, prumo: 5} as const;
/** pontas de trecho que são encontro de paredes (canto, parede que encosta, nó de outra parede, ligação por tela) */
const JUNCAO = new Set(['canto', 'enc', 'no', 'tela']);
export const GROUT_PEN = 5;
/** faixa usual da junta vertical (cm): fora dela o programa avisa, sem bloquear (critério do dono, 12/11/2026) */
export const JUNTA_USUAL: [number, number] = [0.8, 1.2];
/** junta própria da parede: número ≥ 0 ou null (padrão da configuração) */
export const juntaDe = (v: unknown): number | null => (v == null || v === '' || !Number.isFinite(+v!) || +v! < 0 ? null : +v!);
/**
 * Alerta da junta vertical fora de 0,8 a 1,2 cm. A NBR 16868-2 adota junta nominal de 1 cm; a faixa de alerta é
 * critério do projeto (dono, 12/11/2026): o valor é aceito, só fica registrado.
 */
export function avisoJunta(v: number): string | null {
  if (v >= JUNTA_USUAL[0] - 1e-9 && v <= JUNTA_USUAL[1] + 1e-9) return null;
  return `Junta vertical de ${fmt(v)} cm, ${v < JUNTA_USUAL[0] ? 'abaixo' : 'acima'} da faixa usual de ${fmt(JUNTA_USUAL[0])} a ${fmt(JUNTA_USUAL[1])} cm (junta nominal de 1 cm, NBR 16868-2): confirme a execução`;
}

export function defaultConfig(fam?: string): ConfigPag {
  fam = fam && FAMILIES[fam] ? fam : '29';
  const F = FAMILIES[fam]!;
  return {system: F.sys, family: fam, joint: F.joint ?? 1, t: F.t ?? 14, bh: F.bh ?? 19, wallH: 280, grid: F.grid,
    ...SYS_DEFAULTS[F.sys]!,
    respaldo: true, apoio: 30, flip: false,
    folgaVed: 1, apoioViga: 20, coximL: 45, coximF: 1,
    autoGraute: true, barra: '1Ø10', espelho: 17.5, amarracaoT: true, barrasForaDosVaos: true,
    blocks: F.blocks.map(b => ({...b, active: true})),
    lines: F.lines ? Object.fromEntries(Object.entries(F.lines).map(([t, bs]) => [t, bs.map(b => ({...b, active: true}))])) : null,
    alt9: F.alt9 ? F.alt9.map(b => ({...b})) : null, jotas: F.jotas ? F.jotas.map(b => ({...b})) : null};
}
/** data da versão das rotinas de cálculo */
export const CALC_DATE = '2026-11-10';
/** escopo comercial inicial: até 3 pavimentos (repetições incluídas) */
export const LIMITE_PAV = LIMITE_PAVIMENTOS;
/** faixas válidas das entradas numéricas (campo → [mín, máx]) */
export const RANGES = FAIXAS;
export const inRange = (k: string, v: number): boolean => dentroDaFaixa(k, v);
/** validação estrutural do projeto (arquivo importado ou entradas): devolve lista de erros */
export const validateProject = (d: unknown): string[] => validarProjeto(d);
export const nPavs = (S: any): number => (S.floors || []).reduce((a: number, f: any) => a + Math.max(1, f.repeat || 1), 0);
export const FLOOR_KEYS = ['walls', 'openings', 'slabs', 'beams', 'stairs', 'grout', 'pillars', 'niveis'] as const;
/**
 * Normaliza os dados de um pavimento. Níveis intermediários: f.niveis = [{id, name, z}] (z = cm acima da base do
 * pavimento, face inferior das lajes do nível); lajes, vigas, paredes e escadas lançadas no nível guardam nv = id.
 */
export function normFloorData(f: any): any {
  f.walls = (f.walls || []).map((w: any) => ({kind: 'estrutural', t: null, h: null, ...w}));
  f.slabs = (f.slabs || []).map((s: any) => { const o = {tipo: 'macica', g: null, q: null, uso: '', dir: 'bi', pp: null, ...s}; if (o.tipo === 'premoldada') o.tipo = 'tre1'; return o; });
  f.beams = (f.beams || []).map((b: any) => ({cargas: [], ...b}));
  for (const k of ['openings', 'stairs', 'grout', 'pillars', 'niveis']) f[k] = f[k] || [];
  return f;
}
/**
 * Identificadores antigos das famílias comerciais (decisão do dono de 22/11/2026: "blc", de bloco, sem nome de
 * fabricante). Arquivos gravados com o identificador antigo abrem com o novo; as peças e as contas são as mesmas.
 */
export const FAMILIAS_RENOMEADAS: Readonly<Record<string, string>> = {blb29: 'blc29', blb39: 'blc39', blb19: 'blc19'};
/** completa e atualiza um projeto lido (arquivos antigos, padrões novos) */
export function migrate(S: any): any {
  const c0 = S.config || {};
  if (typeof c0.family === 'string' && FAMILIAS_RENOMEADAS[c0.family]) c0.family = FAMILIAS_RENOMEADAS[c0.family];
  const base = defaultConfig(FAMILIES[c0.family] ? c0.family : (c0.system === 'ecologico' ? 'e125' : '29'));
  S.config = {...base, ...c0};
  // projetos antigos: acrescenta função de encontro (T/L) e compensadores das famílias comerciais
  if (FAMILIES[S.config.family] && c0.lines === undefined) { S.config.lines = base.lines; S.config.alt9 = base.alt9; }
  if (FAMILIES[S.config.family] && Array.isArray(c0.blocks)) {
    const defs = FAMILIES[S.config.family]!.blocks;
    S.config.blocks = c0.blocks.map((b: Bloco) => { const d = defs.find(x => x.L === b.L && x.kind === b.kind); return d && d.uso && b.uso === undefined ? {...b, uso: d.uso} : b; });
    defs.forEach(d => { if (!S.config.blocks.some((b: Bloco) => b.L === d.L)) S.config.blocks.push({...d, active: true}); });
  }
  // catálogo comercial revisto (12/11/2026): peças que eram "só canaleta" e passaram a existir inteiras, e peças novas
  // das linhas por espessura, em arquivos gravados antes da revisão
  const famC = FAMILIES[S.config.family];
  if (famC?.cat) {
    const sinc = (bs: Bloco[] | undefined, defs: Bloco[] | undefined) => (bs ?? []).map(b => {
      const d = (defs ?? []).find(x => x.L === b.L && x.kind === b.kind);
      if (!d || !b.soCan || d.soCan) return b;
      const {soCan: _s, ...r} = b; return r;
    });
    if (Array.isArray(S.config.blocks)) {
      S.config.blocks = sinc(S.config.blocks, famC.blocks).map(b => { const d = famC.blocks.find(x => x.L === b.L && x.kind === b.kind); return d?.j && b.j === undefined ? {...b, j: true} : b; });
      // peça com função (ex.: contrafiamento L de 39 ao lado do 19×39 inteiro) ausente do arquivo
      famC.blocks.forEach(d => { if (d.uso && !S.config.blocks.some((b: Bloco) => b.L === d.L && b.uso === d.uso)) S.config.blocks.push({...d, active: true}); });
    }
    if (famC.jotas && c0.jotas == null) S.config.jotas = famC.jotas.map(b => ({...b}));
    if (famC.alt9 && c0.alt9 == null) S.config.alt9 = famC.alt9.map(b => ({...b}));
    if (S.config.lines && famC.lines) S.config.lines = {...S.config.lines};
    if (S.config.lines && famC.lines) for (const [t, defs] of Object.entries(famC.lines)) {
      const atual: Bloco[] = sinc(S.config.lines[t], defs);
      defs.forEach(d => { if (!atual.some(b => b.L === d.L)) atual.push({...d, active: true}); });
      S.config.lines[t] = atual;
    }
  }
  if (!S.config.system) S.config.system = base.system;
  if (!Array.isArray(S.floors) || !S.floors.length) S.floors = [{id: 'F1', name: 'Térreo', repeat: 1}];
  const act = S.floors.find((f: any) => f.id === S.active) || S.floors[0];
  S.active = act.id;
  // o pavimento ativo é espelhado no topo de S (fonte da verdade para ele)
  for (const k of FLOOR_KEYS) if (S[k]) act[k] = S[k];
  for (const f of S.floors) { normFloorData(f); f.repeat = Math.max(1, Math.round(f.repeat || 1)); f.name = f.name || 'Pavimento'; }
  for (const k of FLOOR_KEYS) S[k] = act[k];
  S.calc = {...defaultCalc(S.config.system), ...(S.calc || {})};
  S.conc = {...CONC_DEF, ...(S.conc || {})};
  S.fund = {...FUND_DEF, ...(S.fund || {})}; S.fund.els = {blocos: [], sapatas: [], baldrames: [], radiers: [], ...(S.fund.els || {})}; normFund(S.fund);
  return S;
}
/** visão de um pavimento no formato que a paginação espera */
export const floorView = (S: any, f: any): any => ({config: S.config, walls: f.walls, openings: f.openings, slabs: f.slabs, beams: f.beams, stairs: f.stairs, grout: f.grout, pillars: f.pillars, niveis: f.niveis || [],
  ...(Number(f.h) > 0 ? {hPav: Number(f.h)} : {})});
/** altura do pavimento: respaldo mais alto + espessura da laje nesse nível (10 cm sem laje) */
export function floorHeight(res: {lines: {top: number}[]; slabs: {level: number; esp: number}[]}, C: {wallH: number}): number {
  if (!res.lines.length) return C.wallH + 10;
  const top = Math.max(...res.lines.map(l => l.top));
  const esp = Math.max(0, ...res.slabs.filter(s => Math.abs(s.level - top) <= 1).map(s => s.esp));
  return top + (esp || 10);
}

// ---------------------------------------------------------------------------------------------------------------
// geometria

type Seg = {x1: number; y1: number; x2: number; y2: number};
export const orient = (w: Seg): Orientacao => (w.y1 === w.y2 ? 'H' : 'V');
export const wlen = (w: Seg): number => Math.abs(w.x2 - w.x1) + Math.abs(w.y2 - w.y1);
export function normWall<T extends Seg>(w: T): T {
  if (w.x1 > w.x2 || (w.x1 === w.x2 && w.y1 > w.y2)) { [w.x1, w.x2] = [w.x2, w.x1]; [w.y1, w.y2] = [w.y2, w.y1]; }
  return w;
}
export function normRect<T extends Seg>(r: T): T {
  if (r.x1 > r.x2) [r.x1, r.x2] = [r.x2, r.x1];
  if (r.y1 > r.y2) [r.y1, r.y2] = [r.y2, r.y1];
  return r;
}
export const inRect = (r: Ret, x: number, y: number): boolean => x >= r.x1 - 1e-6 && x <= r.x2 + 1e-6 && y >= r.y1 - 1e-6 && y <= r.y2 + 1e-6;
/** posição ao longo da linha do ponto (x, y), ou null se o ponto não está sobre ela */
export function onLine(l: Seg & {o: Orientacao}, px: number, py: number): number | null {
  if (l.o === 'H') { if (Math.abs(py - l.y1) > 1e-6 || px < l.x1 - 1e-6 || px > l.x2 + 1e-6) return null; return px - l.x1; }
  if (Math.abs(px - l.x1) > 1e-6 || py < l.y1 - 1e-6 || py > l.y2 + 1e-6) return null; return py - l.y1;
}
export const pillarRect = (p: {x: number; y: number; bx: number; by: number}): Ret => ({x1: p.x - p.bx / 2, x2: p.x + p.bx / 2, y1: p.y - p.by / 2, y2: p.y + p.by / 2});
/** trecho [a, b] da linha ocupado por um pilar, ou null */
export function pillarContact(l: Seg & {o: Orientacao; t: number; L: number}, r: Ret): [number, number] | null {
  const t = l.t;
  if (l.o === 'H') {
    if (Math.min(l.y1 + t / 2, r.y2) - Math.max(l.y1 - t / 2, r.y1) < 0.5) return null;
    if (r.x2 < l.x1 - t / 2 + 0.5 || r.x1 > l.x2 + t / 2 - 0.5) return null;
    return [r.x1 - l.x1, r.x2 - l.x1];
  }
  if (Math.min(l.x1 + t / 2, r.x2) - Math.max(l.x1 - t / 2, r.x1) < 0.5) return null;
  if (r.y2 < l.y1 - t / 2 + 0.5 || r.y1 > l.y2 + t / 2 - 0.5) return null;
  return [r.y1 - l.y1, r.y2 - l.y1];
}
/** ponto à distância a ao longo da linha, deslocado off na perpendicular */
export const lineAt = (l: {o: Orientacao; x1: number; y1: number}, a: number, off: number): [number, number] => l.o === 'H' ? [l.x1 + a, l.y1 + off] : [l.x1 + off, l.y1 + a];
export const rank = (l: {kind: string}): number => (l.kind === 'vedacao' ? 1 : 2);
/** orientação que passa direto nos encontros na fiada k (amarração alternada) */
export const passO = (C: {flip: boolean}, k: number): Orientacao => (((k + (C.flip ? 1 : 0)) % 2) === 0 ? 'H' : 'V');
export const passesVs = (l: {kind: string; o: Orientacao}, o: {kind: string}, po: Orientacao): boolean => rank(l) > rank(o) || (rank(l) === rank(o) && l.o === po);
/** número de furos do bloco pelo comprimento */
export const cellsOf = (L: number): number => (L >= 40 ? 3 : L >= 24 ? 2 : L >= 8 ? 1 : 0);
export const holeCenters = (x0: number, L: number): number[] => { const n = cellsOf(L); return Array.from({length: n}, (_, i) => x0 + L * (2 * i + 1) / (2 * n)); };
/** módulo da família: menor bloco ativo (sem compensadores) + junta */
export function moduleOf(C: {blocks: Bloco[]; joint: number; grid: number}): number {
  const act = C.blocks.filter(b => b.active && b.L > 0 && b.kind !== 'compensador').map(b => b.L);
  return act.length ? Math.min(...act) + C.joint : C.grid;
}
export const snapMod = (v: number, m: number): number => Math.round(v / m) * m;
/**
 * fiadas da verga quando o usuário não escolhe: 1, ou 2 acima do vão `vergaVao2` da configuração (tijolo ecológico:
 * 100 cm, Buson, Autoconstrução com tijolos prensados, 6.8: até 1,0 m uma fiada, duas ou mais para vãos maiores)
 */
export const vergaNPadrao = (o: {w: number}, C?: {vergaVao2?: number} | null): number => (C?.vergaVao2 ?? 0) > 0 && o.w > C!.vergaVao2! + 1e-6 ? 2 : 1;

// ---------------------------------------------------------------------------------------------------------------
// alinhamentos (paredes colineares contíguas do mesmo tipo) e topologia

/** lista de fiadas digitada ("2, 5-6" → [2, 5, 6]) */
export function parseFiadas(v: unknown): number[] { return [...new Set(String(v ?? '').split(/[^0-9]+/).map(x => parseInt(x, 10)).filter(n => n >= 1 && n < 200))].sort((a, b) => a - b); }
export function buildLines(S: any): Linha[] {
  const C: ConfigPag = S.config;
  const lines = (S.walls as any[]).filter(w => wlen(w) > 0 && (w.x1 === w.x2 || w.y1 === w.y2)).map(w => ({
    ids: [w.id], names: [w.name], o: orient(w), kind: w.kind || 'estrutural', t: w.t || C.t, hSet: (w.h ?? null), ...(juntaDe(w.junta) != null ? {ju: juntaDe(w.junta)!} : {}), vr: (w.kind === 'vedacao' ? 0 : +w.vr || 0), vi: parseFiadas(w.vi), cf: parseFiadas(w.cf),
    x1: w.x1, y1: w.y1, x2: w.x2, y2: w.y2,
    ops: (S.openings as AberturaLinha[]).filter(o => o.wallId === w.id).map(o => ({...o})),
    gr: (S.grout as GrauteLinha[]).filter(g => g.wallId === w.id).map(g => ({...g}))
  })) as Linha[];
  let merged = true;
  while (merged) {
    merged = false;
    outer: for (let i = 0; i < lines.length; i++) for (let k = 0; k < lines.length; k++) {
      if (i === k) continue;
      const A = lines[i]!, B = lines[k]!;
      if (A.o === B.o && A.x2 === B.x1 && A.y2 === B.y1 && A.kind === B.kind && A.t === B.t && A.hSet === B.hSet && A.ju === B.ju && A.vr === B.vr && A.vi.join() === B.vi.join() && A.cf.join() === B.cf.join()) {
        const off = wlen(A);
        B.ops.forEach(o => o.pos += off); B.gr.forEach(g => g.pos += off);
        A.ops.push(...B.ops); A.gr.push(...B.gr); A.x2 = B.x2; A.y2 = B.y2;
        A.ids.push(...B.ids); A.names.push(...B.names);
        lines.splice(k, 1); merged = true; break outer;
      }
    }
  }
  lines.forEach(l => { l.L = wlen(l); l.label = l.names.join(' + '); l.key = l.ids.join('|'); l.startO = []; l.endO = []; l.nodes = []; });
  for (const a of lines) for (const b of lines) {
    if (a === b || a.o === b.o) continue;
    const P = a.o === 'H' ? {x: b.x1, y: a.y1} : {x: a.x1, y: b.y1};
    const da = onLine(a, P.x, P.y), db = onLine(b, P.x, P.y);
    if (da === null || db === null) continue;
    if (da === 0) a.startO.push(b);
    else if (da === a.L) a.endO.push(b);
    else { let n = a.nodes.find(n => n.d === da); if (!n) { n = {d: da, others: []}; a.nodes.push(n); } n.others.push(b); }
  }
  lines.forEach(l => l.nodes.sort((p, q) => p.d - q.d));
  return lines;
}
/** trecho [a, b] da linha sob a laje, ou null */
export function slabContact(l: Seg & {o: Orientacao}, s: Ret): [number, number] | null {
  let a: number, b: number;
  if (l.o === 'H') { if (l.y1 < s.y1 - 1e-6 || l.y1 > s.y2 + 1e-6) return null; a = Math.max(l.x1, s.x1) - l.x1; b = Math.min(l.x2, s.x2) - l.x1; }
  else { if (l.x1 < s.x1 - 1e-6 || l.x1 > s.x2 + 1e-6) return null; a = Math.max(l.y1, s.y1) - l.y1; b = Math.min(l.y2, s.y2) - l.y1; }
  return b - a > 1 ? [a, b] : null;
}
/** trecho da linha que coincide com um segmento ortogonal (borda de escada) */
export function edgeContact(l: Seg & {o: Orientacao}, ex1: number, ey1: number, ex2: number, ey2: number): [number, number] | null {
  if (ex1 === ex2) {
    if (l.o !== 'V' || Math.abs(l.x1 - ex1) > 1e-6) return null;
    const a = Math.max(l.y1, Math.min(ey1, ey2)) - l.y1, b = Math.min(l.y2, Math.max(ey1, ey2)) - l.y1; return b - a > 1 ? [a, b] : null;
  }
  if (l.o !== 'H' || Math.abs(l.y1 - ey1) > 1e-6) return null;
  const a = Math.max(l.x1, Math.min(ex1, ex2)) - l.x1, b = Math.min(l.x2, Math.max(ex1, ex2)) - l.x1; return b - a > 1 ? [a, b] : null;
}
export interface InfoEscada { r: Ret; n: number; espelho: number; piso: number; along: number; topEdge: [number, number, number, number]; botEdge: [number, number, number, number]; }
/** geometria da escada: degraus (espelho alvo C.espelho), bordas de chegada e de saída */
export function stairInfo(st: Seg & {dir: string; top: number; base: number}, C: {espelho?: number}): InfoEscada {
  const r = normRect({...st});
  const along = (st.dir === '+x' || st.dir === '-x') ? r.x2 - r.x1 : r.y2 - r.y1;
  const rise = st.top - st.base;
  const n = Math.max(1, Math.round(rise / (C.espelho || 17.5)));
  let topEdge: InfoEscada['topEdge'], botEdge: InfoEscada['botEdge'];
  if (st.dir === '+x') { topEdge = [r.x2, r.y1, r.x2, r.y2]; botEdge = [r.x1, r.y1, r.x1, r.y2]; }
  else if (st.dir === '-x') { topEdge = [r.x1, r.y1, r.x1, r.y2]; botEdge = [r.x2, r.y1, r.x2, r.y2]; }
  else if (st.dir === '+y') { topEdge = [r.x1, r.y2, r.x2, r.y2]; botEdge = [r.x1, r.y1, r.x2, r.y1]; }
  else { topEdge = [r.x1, r.y1, r.x2, r.y1]; botEdge = [r.x1, r.y2, r.x2, r.y2]; }
  return {r, n, espelho: rise / n, piso: along / n, along, topEdge, botEdge};
}

// ---------------------------------------------------------------------------------------------------------------
// programação dinâmica: melhor combinação de blocos num trecho de comprimento R

export interface PecaFill { x0: number; x1: number; L: number; kind: string; name: string; uso?: string | null;
  /** junta vertical depois desta peça quando o trecho fechou com junta ajustada (0,8 a 1,2 cm) */ junta?: number; }
export interface EspecTrecho { nodes?: number[]; t?: number; canal?: [number, number][] | null; canalFull?: boolean; jreq?: boolean;
  /** nós em T com parede do mesmo tipo em que esta parede passa: pedem a peça de T centrada (regra amarracaoT) */ nodesT?: number[]; amarracaoT?: boolean; }
interface Cand { Lu: number; b: Bloco; c: number; holes: number[]; }
type Via = Cand | {Lu: number; comp: true};
/**
 * Escolhe as peças de um trecho de comprimento R (cm) entre juntas j, minimizando o custo das peças mais as
 * penalidades: junta a prumo perto das juntas das fiadas vizinhas (below: posições ou [posição, peso]), junta sobre
 * ponto de graute (pts), blocos de encontro fora da função, canaletas sem equivalente no catálogo.
 * Trabalha em meios centímetros. Onde nenhuma peça encaixa, preenche com graute nas pontas.
 */
function fillBase(R: number, blocks: Bloco[], j: number, below: (number | [number, number])[], pts?: number[] | null, ends?: (string | null)[] | null, spec?: EspecTrecho | null): {sol: PecaFill[]; custo: number} {
  const eo = ends || [], sp = spec || {}, nodesU = (sp.nodes || []).map(g => g * 2), tU = (sp.t || 14) * 2;
  const U = 2, Ru = Math.round(R * U), ju = Math.round(j * U);
  if (Ru <= 0) return {sol: [], custo: 0};
  // regra do T (amarracaoT): nós em que a peça de T é obrigatória (fora das faixas de canaleta, onde ela não existe)
  const regraT = !!sp.amarracaoT && !sp.canalFull && blocks.some(b => b.uso === 'T' && Math.round(b.L * U) <= Ru);
  const nodesTU = regraT ? (sp.nodesT || []).filter(g => !(sp.canal || []).some(([u, v]) => g >= u && g <= v)).map(g => g * U) : [];
  const gp = (pts || []).map(g => g * U);
  const cands: Cand[] = blocks.map(b => {
    const Lu = Math.round(b.L * U);
    return {Lu, b, c: (KCOST[b.kind] ?? 2), holes: holeCenters(0, b.L).map(h => h * U)};
  });
  const maxLu = Math.max(...cands.map(c => c.Lu), 20 * U);
  const minLu = Math.min(...cands.map(c => c.Lu));
  const cost = new Float64Array(Ru + 1).fill(Infinity), prev = new Int32Array(Ru + 1).fill(-1), via = new Array<Via>(Ru + 1);
  const jp = new Float64Array(Ru + 1);
  // com a regra do revisor, junta a prumo (|Δ| < 2 cm de junta real da fiada vizinha, peso 1) é a última coisa a aceitar:
  // pesa mais que o graute puro. Juntas indicativas (batente de vão 0,15, junta esperada da peça de encontro 0,6) seguem 6 × peso
  const duro = sp.amarracaoT && ju > 0 ? PRUMO_DURO : 6; // no tijolo ecológico (junta 0) vale o critério da 0.16.0
  // penalidade de junta a prumo: só nas vizinhanças (±9 cm) das juntas das fiadas vizinhas
  for (const q of below) {
    const qp = Array.isArray(q) ? q[0] : q, w = Array.isArray(q) ? q[1] : 1;
    const e0 = Math.max(1, Math.floor((qp - 9) * U - ju / 2)), e1 = Math.min(Ru - 1, Math.ceil((qp + 9) * U - ju / 2));
    for (let e = e0; e <= e1; e++) { const d = Math.abs((e + ju / 2) / U - qp), v = d < 2 && w >= 1 ? duro : (d < 2 ? 6 : d < 5 ? 2 : d < 9 ? 0.4 : 0) * w; if (v > jp[e]!) jp[e] = v; }
  }
  for (const g of gp) { const e0 = Math.max(1, Math.floor(g - ju / 2 - 3 * U)), e1 = Math.min(Ru - 1, Math.ceil(g - ju / 2 + 3 * U)); for (let e = e0; e <= e1; e++) if (Math.abs(e + ju / 2 - g) < 3 * U) jp[e]! += GROUT_PEN; }
  // junta dentro da espessura da parede do T: o T não tem a peça centrada
  for (const g of nodesTU) for (let e = Math.max(1, Math.floor(g - tU / 2 - ju)); e <= Math.min(Ru - 1, Math.ceil(g + tU / 2)); e++) jp[e]! += T_PEN;
  const gpen = (x: number, cd: Cand) => {
    let pen = 0;
    for (const g of gp) {
      if (g <= x + U || g >= x + cd.Lu - U) continue;
      let m = Infinity; for (const h of cd.holes) m = Math.min(m, Math.abs(x + h - g));
      if (m > 3.5 * U) pen += GROUT_PEN;
    }
    return pen;
  };
  cost[0] = 0;
  let best = Infinity, bx = -1, bv: Via | null = null;
  // canto em que a parede passa: com peça de canto no catálogo (ex.: 14×34), ela é a primeira/última peça (preferência
  // forte: cede só para evitar junta a prumo, ex.: sob a fiada de respaldo toda de blocos J de 19)
  const bL = cands.find(c => c.b.uso === 'L');
  const penCanto = sp.amarracaoT ? T_PEN : CANTO_L_PEN;
  const cantoA = !!bL && !sp.canalFull && eo[0] === 'canto' && bL.Lu <= Ru, cantoB = !!bL && !sp.canalFull && eo[1] === 'canto' && bL.Lu <= Ru;
  // só na alvenaria de blocos (com junta) e fora da fiada de respaldo: no tijolo ecológico (junta 0) o meio tijolo na
  // ponta é a própria amarração; no respaldo (canaleta/J em toda a fiada) a peça de 19 é o J, não ajuste
  const regraCantos = ju > 0 && !sp.canalFull;
  const jA = regraCantos && JUNCAO.has(eo[0] ?? ''), jB = regraCantos && JUNCAO.has(eo[1] ?? '');
  // custo de posição de uma peça de ajuste: máximo encostada no encontro, zero no meio do trecho (ou longe dele)
  // com a regra do T, o nó em T também é encontro: o ajuste vai para o meio de cada lado do T, não para junto dele
  const juncoes = regraT ? [...(jA ? [0] : []), ...nodesTU, ...(jB ? [Ru] : [])].sort((p, q) => p - q) : null;
  const pontaPen = (x: number, Lu: number) => {
    const c = x + Lu / 2;
    if (juncoes && juncoes.length) {
      // intervalo entre as junções vizinhas (ou a ponta livre do trecho): distância à junção mais perto / meio do intervalo
      let a = -Infinity, b = Infinity; for (const g of juncoes) { if (g <= c) a = g; else { b = g; break; } }
      const ja = Number.isFinite(a), jb = Number.isFinite(b), d = Math.min(ja ? c - a : Infinity, jb ? b - c : Infinity);
      const meio = (ja && jb ? (b - a) / 2 : ja ? Ru - a : b) || 1;
      return PONTA_PEN * Math.max(0, 1 - d / meio);
    }
    if (!jA && !jB) return 0;
    const d = Math.min(jA ? c : Infinity, jB ? Ru - c : Infinity), meio = (jA && jB ? Ru / 2 : Ru) || 1;
    return PONTA_PEN * Math.max(0, 1 - d / meio);
  };
  const edge = (x: number, Lu: number, c: number, v: Via) => {
    const e = x + Lu; if (e > Ru) return;
    let pl = 0;
    if (x === 0 && cantoA && v !== bL) pl += penCanto;
    if (e === Ru && cantoB && v !== bL) pl += penCanto;
    const cc = cost[x]! + c + pl;
    if (e === Ru) { if (cc < best - 1e-9) { best = cc; bx = x; bv = v; } return; }
    const nx = e + ju; if (nx >= Ru) return;
    const c2 = cc + jp[e]!;
    if (c2 < cost[nx]! - 1e-9) { cost[nx] = c2; prev[nx] = x; via[nx] = v; }
  };
  for (let x = 0; x < Ru; x++) {
    if (cost[x] === Infinity) continue;
    for (const cd of cands) {
      let bonus = 0, uc = 0;
      let fora = false;
      // com a regra do T, a peça de T só cumpre a função em T de paredes do mesmo tipo (na vedação a estrutural passa)
      if (cd.b.uso === 'T') { const ok = sp.amarracaoT ? (sp.nodesT || []).some(g => Math.abs(x + (cd.Lu - ju) / 2 - g * U) <= U) : nodesU.some(g => g > x + tU / 2 + 1 && g < x + cd.Lu - tU / 2 - 1); fora = !ok; uc = (ok ? USO_COST.ok : USO_COST.fora) - cd.c; }
      else if (cd.b.uso === 'L') { const ok = (x === 0 && eo[0] === 'canto') || (x + cd.Lu === Ru && eo[1] === 'canto'); fora = !ok; uc = (ok ? USO_COST.ok : USO_COST.fora) - cd.c; }
      // regra do T: peça comum sobre o nó; peça de encontro fora da função só como último recurso, junto das pontas
      if (nodesTU.length && cd.b.uso !== 'T' && nodesTU.some(g => g > x && g < x + cd.Lu)) uc += T_PEN;
      // "a partir da extremidade": primeira/última peça do trecho ou logo depois da peça de canto
      if (sp.amarracaoT && fora) uc += USO_FORA_REGRA + (x === 0 || x + cd.Lu === Ru || (cantoA && x === bL!.Lu + ju) || (cantoB && x + cd.Lu + ju === Ru - bL!.Lu) ? 0 : FORA_MEIO);
      if (sp.canal) {
        const ov = sp.canal.some(([u, v]) => x < v * 2 && x + cd.Lu > u * 2);
        const cp = sp.canalFull ? 12 : 6; if (ov && sp.jreq && !cd.b.j) uc += cp; else if (ov && !cd.b.can && !(sp.jreq && cd.b.j)) uc += cp;
        if (!ov && cd.b.soCan) uc += 50;
      } else if (cd.b.soCan) uc += 50;
      // meio bloco na ponta: só junto de abertura ou borda livre; no encontro, o ajuste vai para o meio do trecho
      if (cd.b.kind === 'meio') {
        if (x === 0 && !jA) bonus = eo[0] === 'ab' ? 0.5 : 0.1;
        else if (x + cd.Lu === Ru && !jB) bonus = eo[1] === 'ab' ? 0.5 : 0.1;
      }
      // sem a regra do revisor, o critério da 0.16.0 (peça de encontro na função e sem custo extra não é ajuste)
      const ajuste = sp.amarracaoT ? cd.b.kind !== 'inteiro' && !cd.b.uso
        : cd.b.kind !== 'inteiro' && !(cd.b.uso === 'L' && uc + cd.c === USO_COST.ok) && !(cd.b.uso === 'T' && uc + cd.c === USO_COST.ok);
      edge(x, cd.Lu, cd.c + uc - bonus + (gp.length ? gpen(x, cd) : 0) + (ajuste ? pontaPen(x, cd.Lu) : 0), cd);
    }
    // preenchimento com graute (nenhuma peça encaixa): o menor possível. Em trecho que encosta em canto ou encontro, ele
    // pode cair no meio (vão menor que a menor peça), pela mesma regra das peças de ajuste: a modulação parte das quinas
    // e o ajuste fica no meio da parede (apontamento do dono de 12/11/2026, modulacao-cantos.md). Fora disso, só nas pontas.
    if (x > 0 && (jA || jB)) for (let Lu = 1; Lu < minLu && x + Lu < Ru; Lu++) edge(x, Lu, COMP_COST + 3 * Lu / U + pontaPen(x, Lu), {Lu, comp: true});
    if (x === 0) for (let Lu = 1; Lu <= Math.min(maxLu, Ru); Lu++) edge(0, Lu, COMP_COST + 3 * Lu / U + pontaPen(0, Lu), {Lu, comp: true});
    const rest = Ru - x; if (rest <= 2 * maxLu) edge(x, rest, COMP_COST + 3 * rest / U + pontaPen(x, rest), {Lu: rest, comp: true});
  }
  const mk = (xu: number, v: Via): PecaFill => ({x0: xu / U, x1: (xu + v.Lu) / U, L: v.Lu / U,
    kind: 'comp' in v ? 'comp' : v.b.kind, name: 'comp' in v ? 'graute' : v.b.name, uso: 'comp' in v ? null : (v.b.uso || null)});
  if (bx < 0) return {sol: [{x0: 0, x1: R, L: R, kind: 'comp', name: 'graute'}], custo: Infinity};
  const out = [mk(bx, bv!)]; let x: number = bx;
  while (x > 0) { const v = via[x]!, x2 = prev[x]!; out.push(mk(x2, v)); x = x2; }
  return {sol: out.reverse(), custo: best};
}

/** juntas internas de uma solução (cm, centro da junta), com a junta de cada encaixe */
const juntasSol = (sol: PecaFill[]) => sol.slice(1).map((p, i) => (sol[i]!.x1 + p.x0) / 2);

/**
 * Nível de preferência (NIVEL) de uma solução de trecho com a regra do revisor: junta a prumo (|Δ| < 2 cm de junta real,
 * peso 1, da fiada vizinha), graute puro, peça de encontro fora da função (T não centrado num nó em T, L fora do canto).
 */
function nivelSol(sol: PecaFill[], R: number, below: (number | [number, number])[], ends: (string | null)[], nodesT: number[], aj: boolean): number {
  const viz = below.filter(q => !Array.isArray(q) || q[1] >= 1).map(q => Array.isArray(q) ? q[0] : q);
  if (juntasSol(sol).some(p => viz.some(q => Math.abs(p - q) < 2))) return NIVEL.prumo;
  if (sol.some(p => p.kind === 'comp')) return NIVEL.graute;
  const fora = sol.some(p => p.uso === 'T' ? !nodesT.some(g => Math.abs((p.x0 + p.x1) / 2 - g) <= 0.75)
    : p.uso === 'L' ? !((p.x0 < 1e-6 && ends[0] === 'canto') || (Math.abs(p.x1 - R) < 1e-6 && ends[1] === 'canto')) : false);
  return fora ? (aj ? NIVEL.juntaEncontro : NIVEL.encontro) : aj ? NIVEL.junta : NIVEL.base;
}

/**
 * Leva a solução do comprimento virtual R·f para o real R: a primeira peça encosta em 0, a última em R e cada peça de T
 * que cobre um nó em T fica exatamente centrada nele; entre essas âncoras a sobra é repartida igualmente pelas juntas.
 * Devolve null se alguma junta sair da faixa usual (JUNTA_USUAL).
 */
function reposiciona(sv: PecaFill[], R: number, f: number, nodesT: number[], j: number): PecaFill[] | null {
  const N = sv.length, x0: (number | null)[] = sv.map(() => null);
  x0[0] = 0;
  sv.forEach((p, i) => { if (p.uso !== 'T') return; const g = nodesT.find(n => Math.abs((p.x0 + p.x1) / 2 - n * f) <= 0.75); if (g != null && i > 0) x0[i] = g - p.L / 2; });
  const ancoras = x0.map((v, i) => v == null ? -1 : i).filter(i => i >= 0);
  const gap: number[] = new Array(N).fill(j);
  for (let a = 0; a < ancoras.length; a++) {
    const i = ancoras[a]!, k = a + 1 < ancoras.length ? ancoras[a + 1]! : N;
    let soma = 0; for (let m = i; m < k; m++) soma += sv[m]!.L;
    const fim = k < N ? x0[k]! : R, nj = k < N ? k - i : k - i - 1;
    const sobra = fim - x0[i]! - soma;
    if (nj === 0) { if (Math.abs(sobra) > 1e-6) return null; continue; }
    const g = sobra / nj;
    if (g < JUNTA_USUAL[0] - 1e-9 || g > JUNTA_USUAL[1] + 1e-9) return null;
    for (let m = i; m < k; m++) { gap[m] = g; if (m > i) x0[m] = x0[m - 1]! + sv[m - 1]!.L + g; }
  }
  const rnd = (v: number) => Math.round(v * 1e6) / 1e6;
  return sv.map((p, i) => ({...p, x0: rnd(x0[i]!), x1: rnd(x0[i]! + p.L), junta: rnd(gap[i]!)}));
}

/** custo do ajuste da junta vertical num trecho: acima do compensador (8), abaixo da peça de encontro fora da função (16) */
export const AJ_JUNTA = 12;

/**
 * Escolhe as peças de um trecho (ver fillBase). Com a regra do revisor (spec.amarracaoT), quando o trecho só fecha
 * com peça de encontro fora da função, graute puro ou junta a prumo, tenta também fechar variando a junta vertical
 * dentro da faixa usual de 0,8 a 1,2 cm (JUNTA_USUAL; NBR 16868-2 adota 1 cm nominal): o trecho é resolvido com
 * comprimento virtual R + δ e junta nominal, e a diferença δ é repartida igualmente pelas n juntas internas
 * (junta real j − δ/n). Fica a solução de menor nível (NIVEL) e, no empate, a de menor custo. Peças com junta
 * ajustada levam o campo junta.
 */
export function fill(R: number, blocks: Bloco[], j: number, below: (number | [number, number])[], pts?: number[] | null, ends?: (string | null)[] | null, spec?: EspecTrecho | null): PecaFill[] {
  const base = fillBase(R, blocks, j, below, pts, ends, spec);
  const sp = spec || {}, eo = ends || [];
  if (!sp.amarracaoT || !(j > 0) || j < JUNTA_USUAL[0] - 1e-9 || j > JUNTA_USUAL[1] + 1e-9 || !base.sol.length) return base.sol;
  const nodesT = sp.nodesT || [];
  let melhor = {sol: base.sol, nivel: nivelSol(base.sol, R, below, eo, nodesT, false), custo: base.custo, d: 0};
  if (melhor.nivel < NIVEL.encontro) return base.sol;
  // folga máxima: 0,2 cm por junta, com a junta mais curta possível (peças maiores) estimada pelo maior bloco
  const Lmax = Math.max(...blocks.filter(b => b.active !== false).map(b => b.L));
  const nMax = Math.ceil((R + 1) / (Lmax + JUNTA_USUAL[0])) + 2;
  const dMax = Math.floor(Math.max(j - JUNTA_USUAL[0], JUNTA_USUAL[1] - j) * nMax * 2) / 2;
  for (let d = -dMax; d <= dMax + 1e-9; d += 0.5) {
    if (Math.abs(d) < 1e-9 || R + d <= 0) continue;
    const f = (R + d) / R, esc = (v: number) => v * f;
    const vb = below.map(q => Array.isArray(q) ? [esc(q[0]), q[1]] as [number, number] : esc(q));
    const r = fillBase(R + d, blocks, j, vb, pts?.map(esc), ends, {...sp, nodes: sp.nodes?.map(esc), nodesT: sp.nodesT?.map(esc),
      canal: sp.canal?.map(([u, v]) => [esc(u), esc(v)] as [number, number])});
    if (r.sol.length < 2 || !Number.isFinite(r.custo)) continue;
    const sol = reposiciona(r.sol, R, f, nodesT, j);
    if (!sol) continue;
    const nivel = nivelSol(sol, R, below, eo, nodesT, true), custo = r.custo + AJ_JUNTA;
    if (nivel < melhor.nivel || (nivel === melhor.nivel && custo < melhor.custo - 1e-9)) melhor = {sol, nivel, custo, d};
  }
  return melhor.sol;
}

// ---------------------------------------------------------------------------------------------------------------
// paginação de um pavimento

interface GeoFiada { po: Orientacao; s: number; e: number; yb: number; yt: number; segs: [number, number][]; segEnds: [string, string][]; forced: Junta[]; }
interface Montagem { pieces: Peca[]; joints: number[]; allJ: Junta[]; tx: Junta[]; }

/** a laje do topo fica de um lado só da parede em todo o comprimento coberto (amostras a cada 20 cm) */
function umLadoSo(l: Linha, lajes: readonly LajePag[]): boolean {
  if (!lajes.length) return false;
  const off = l.t / 2 + 2;
  let algum = false;
  for (let d = 10; d < l.L; d += 20) {
    const plus = lajes.some(sl => inRect(sl, ...lineAt(l, d, off))), minus = lajes.some(sl => inRect(sl, ...lineAt(l, d, -off)));
    if (plus && minus) return false;
    if (plus || minus) algum = true;
  }
  return algum;
}
export function paginate(S: any): ResultadoPaginacao {
  const C: ConfigPag = S.config, j = C.joint, bh = C.bh, ch = bh + j;
  {
    const bad = (['t', 'bh', 'joint'] as const).filter(k => !inRange(k, C[k]));
    if (bad.length) return {lines: [], maxC: 1, ch: ch > 0 ? ch : 20, warnings: [{lvl: 'err', line: null, msg: `Configuração inválida (${bad.map(k => `${k} = ${C[k]}`).join(', ')}): corrija em Configuração antes de paginar`}], beams: [], slabs: [], grampos: 0, pillars: [], invalid: true};
  }
  const blocks0 = C.blocks.filter(b => b.active && b.L > 0);
  const blocks = blocks0; // família principal (paredes da espessura padrão)
  // linha de blocos pela espessura da parede (catálogos com mais de uma linha, ex.: vedação de 9 ou 11,5 cm)
  const blocksFor = (t: number) => {
    if (C.lines) { const lns = C.lines, k = Object.keys(lns).find(x => Math.abs(+x - t) < 0.01); if (k) { const bs = lns[k]!.filter(b => b.active !== false && b.L > 0); if (bs.length) return bs; } }
    return blocks0;
  };
  const M = moduleOf(C), h0 = (M - j) / 2;
  const lines = buildLines(S);
  const slabs: LajePag[] = (S.slabs as LajePag[]).map(s => normRect({...s}));
  const warnings: Aviso[] = [];
  const W = (lvl: Aviso['lvl'], line: string | null, msg: string) => { warnings.push({lvl, line, msg}); };
  if (!blocks.length) W('err', null, 'Nenhum bloco ativo. Ative ao menos um bloco em "Configuração".');

  // 1) respaldo e número de fiadas
  for (const l of lines) {
    const est = l.kind !== 'vedacao';
    l.sup = slabs.map(s => ({s, r: slabContact(l, s)})).filter((x): x is {s: LajePag; r: [number, number]} => !!x.r);
    // lajes de nível intermediário (patamares) não definem o respaldo da parede
    const main = l.sup.filter(x => !x.s.nv);
    const slabTop = main.length ? Math.max(...main.map(x => x.s.level)) : null;
    // altura das paredes do pavimento (pedido do dono, 28/11/2026): quando definida, a parede vai até ela, passe ou não
    // da laje; a laje mais baixa fica apoiada na cinta da fiada dela (faixas, passo 2) e o que sobra acima é platibanda.
    // Sem ela, como antes: a laje que a parede apoia, ou o pé-direito padrão (e a linha fica igual à da 0.11.0).
    const hPav: number | null = Number(S.hPav) > 0 ? Number(S.hPav) : null;
    if (hPav != null) l.slabTop = slabTop;
    l.topSrc = l.hSet != null ? 'manual' : hPav != null ? 'pavimento' : slabTop != null ? 'laje ' + main.filter(x => x.s.level === slabTop).map(x => x.s.name).join(', ') : 'padrão';
    if (est) {
      l.top = l.hSet ?? hPav ?? slabTop ?? C.wallH;
      l.nC = Math.max(1, Math.floor(l.top / ch + 1e-9));
      const r = l.top - l.nC * ch;
      l.ajuste = r > 0.5 ? r : 0;
      // bloco J 19/9 (laje de um lado só): a laje se apoia no lado de 9 cm de uma fiada a mais, sem fiada de compensação
      // (com vários J baixos, ex.: 19/11, 19/9 e 19/7 na linha 19, o que mais se aproxima da sobra)
      const aj = l.ajuste, j9 = (C.jotas ?? []).filter(b => Math.abs(b.alto - C.bh) < 0.5 && b.baixo < C.bh && Math.abs(aj - (b.baixo + j)) <= 1.5)
        .sort((a2, b2) => Math.abs(aj - (a2.baixo + j)) - Math.abs(aj - (b2.baixo + j)))[0];
      // fiada de compensação: blocos da altura mais próxima da sobra (h + junta), 9 cm quando a peça não diz
      const hAlt = (b: BlocoAlt) => b.h ?? 9;
      const h9 = (C.alt9 ?? []).map(hAlt).filter(h => Math.abs(aj - (h + j)) <= 1.5).sort((a2, b2) => Math.abs(aj - (a2 + j)) - Math.abs(aj - (b2 + j)))[0];
      const alt = h9 == null ? [] : (C.alt9 ?? []).filter(b => hAlt(b) === h9);
      if (l.ajuste && j9 && C.respaldo && C.respaldoL && !(l.vr > 0) && umLadoSo(l, main.filter(x => x.s.level === slabTop).map(x => x.s))) {
        l.nC += 1; l.ajuste = 0; l.j19 = true; l.jBaixo = j9.nome;
        W('warn', l.label, `Respaldo a ${fmt(l.top)} cm com bloco J ${j9.nome} numa fiada a mais: a laje se apoia no lado de ${fmt(j9.baixo)} cm, sem fiada de compensação`);
      } else if (l.ajuste && alt.length && !(l.vr > 0)) {
        const b9 = alt[0]!, n9 = Math.ceil((l.L + l.t) / (b9.L + j));
        l.ajusteBlocos = {name: b9.name, n: n9};
        W('warn', l.label, `Respaldo a ${fmt(l.top)} cm: fiada de compensação de ${fmt(l.ajuste)} cm com blocos de altura ${fmt(h9!)} (${alt.map(b => b.name).join(' / ')}), ≈ ${n9} peças`);
      } else if (l.ajuste && !(l.vr > 0)) W('warn', l.label, `Respaldo a ${fmt(l.top)} cm não é múltiplo da fiada (${fmt(ch)} cm): complemento de ${fmt(l.ajuste)} cm na cinta`);
      l.gap = 0;
    } else {
      const ref = l.hSet ?? hPav ?? slabTop ?? C.wallH;
      l.nC = Math.max(1, Math.floor((ref + j - C.folgaVed) / ch + 1e-9));
      l.top = l.nC * ch - j; l.ajuste = 0; l.gap = ref - l.top; l.ref = ref;
      if (l.gap > 5) W('warn', l.label, `Vedação: folga de ${fmt(l.gap)} cm até o respaldo — prever fiada de compensação ou encunhamento reforçado`);
    }
  }
  const maxC = Math.max(1, ...lines.map(l => l.nC));
  for (const nv of (S.niveis || []) as {id: string; name: string; z: number}[]) {
    if (Math.abs(nv.z / ch - Math.round(nv.z / ch)) > 0.01) W('warn', null, `Nível ${nv.name}: ${fmt(nv.z)} cm não é múltiplo da fiada (${fmt(ch)} cm)`);
    const hmax = Math.max(0, ...lines.filter(l => l.kind !== 'vedacao').map(l => l.top));
    if (lines.length && nv.z >= hmax - 1) W('warn', null, `Nível ${nv.name}: ${fmt(nv.z)} cm está na altura do respaldo ou acima dele (${fmt(hmax)} cm) — use o pavimento de cima`);
    slabs.filter(s => s.nv === nv.id).forEach(s => {
      const n = lines.filter(l => l.kind !== 'vedacao' && l.top >= s.level - 1.5 && slabContact(l, s)).length + (S.beams as any[]).filter(b => b.nv === nv.id).length;
      if (n < 2) W('warn', null, `Laje ${s.name} do nível ${nv.name} com menos de 2 apoios (paredes que chegam ao nível ou vigas do nível)`);
    });
  }

  // 2) faixas de canaleta: vergas, contravergas, lajes intermediárias, apoio de escada
  for (const l of lines) {
    const est = l.kind !== 'vedacao';
    l.bands = []; l.cverga = []; l.cbeams = [];
    // vigas de concreto apoiadas na parede: respaldo e intermediárias (fiadas inteiras)
    const defs: Omit<VigaParede, 'segs' | 'name' | 'id' | 'ops'>[] = [];
    if (l.vr > 0 && est) { const k0 = Math.max(0, l.nC - l.vr); defs.push({tipo: 'resp', k0, k1: l.nC - 1, y0: k0 * ch, y1: l.top}); if (l.ajuste) { l.ajusteViga = l.ajuste; l.ajuste = 0; } }
    const kmax = l.nC - 1 - (defs.length ? l.vr : 0);
    let run: (typeof defs)[number] | null = null;
    for (const f of l.vi) {
      const k = f - 1;
      if (k > kmax) { W('warn', l.label, `Viga intermediária na fiada ${f} acima ${defs.length ? 'da viga de respaldo' : 'do respaldo'} — ignorada`); continue; }
      if (run && k === run.k1 + 1) run.k1 = k; else { run = {tipo: 'int', k0: k, k1: k, y0: 0, y1: 0}; defs.push(run); }
    }
    defs.forEach(d => { if (d.tipo === 'int') { d.y0 = d.k0 * ch; d.y1 = (d.k1 + 1) * ch - j; } });
    for (const d of defs) {
      let segs: [number, number][] = [[-l.t / 2, l.L + l.t / 2]];
      for (const o of l.ops) {
        const ot = o.sill + o.h;
        if (!(o.sill < d.y1 - 1e-6 && ot > d.y0 + 1e-6)) continue;
        W('warn', l.label, `${o.type === 'porta' ? 'Porta' : 'Janela'} em ${fmt(o.pos)} cm invade a viga ${d.tipo === 'resp' ? 'de respaldo' : 'intermediária'} (${fmt(d.y0)}–${fmt(d.y1)} cm): a viga é interrompida no vão — ajuste a altura da abertura ou da viga`);
        segs = segs.flatMap(([a, b]) => { const r: [number, number][] = []; if (o.pos > a) r.push([a, Math.min(b, o.pos)]); if (o.pos + o.w < b) r.push([Math.max(a, o.pos + o.w), b]); return r.filter(([x, y]) => y - x > 1); });
      }
      const name = (d.tipo === 'resp' ? 'VR ' : 'VI ') + l.label + (d.tipo === 'int' ? ` f${d.k0 + 1}${d.k1 > d.k0 ? '–' + (d.k1 + 1) : ''}` : '');
      l.cbeams.push({...d, segs, name, id: l.key + ':' + d.tipo + d.k0, ops: []});
    }
    l.ops.forEach(o => {
      o.top = o.sill + o.h;
      const kVerga = o.kVerga = Math.ceil(o.top / ch - 1e-9);
      const kContra = o.kContra = (o.type === 'janela' && o.sill > 0) ? Math.floor((o.sill - bh) / ch + 1e-9) : -1;
      const issues = o.issues = openingIssues(o, l, C, M);
      issues.forEach(msg => W('warn', l.label, `${o.type === 'porta' ? 'Porta' : 'Janela'} em ${fmt(o.pos)} cm: ${msg}`));
      const vN = o.vN = Math.max(1, Math.round(o.vergaN || vergaNPadrao(o, C)));
      const vb = l.cbeams.find(d => kVerga >= d.k0 && kVerga <= d.k1 && o.sill + o.h <= d.y0 + 1e-6);
      o.vBeam = vb ? vb.name : null;
      if (vb) { vb.ops.push(o.id); o.vBeamH = vb.y1 - vb.y0; o.vBeamGap = vb.y0 - (o.sill + o.h); }
      const inBeam = (k: number) => l.cbeams.some(d => k >= d.k0 && k <= d.k1);
      if (vb) { /* a viga de concreto faz a verga */ }
      else if (o.verga === 'concreto') {
        const ap = Math.ceil(C.apoio / M - 1e-9) * M;
        l.cverga = l.cverga || [];
        if (kVerga < l.nC) l.cverga.push({a: o.pos - ap, b: o.pos + o.w + ap, a1: o.pos - ap + C.joint, b1: o.pos + o.w + ap - C.joint, k0: kVerga, k1: Math.min(l.nC - 1, kVerga + vN - 1), id: o.id});
      } else for (let i = 0; i < vN; i++) if (kVerga + i < l.nC) l.bands.push({k: kVerga + i, a: o.pos - C.apoio, b: o.pos + o.w + C.apoio, lab: 'verga'});
      if (kContra >= 0) { if (inBeam(kContra)) o.cBeam = true; else l.bands.push({k: kContra, a: o.pos - C.apoio, b: o.pos + o.w + C.apoio, lab: 'contraverga'}); }
    });
    if (!est) continue;
    for (const {s, r} of l.sup) {
      if (s.level >= l.top - 1) continue;
      const k = Math.round(s.level / ch) - 1;
      if (k >= 0 && k < l.nC) l.bands.push({k, a: r[0] - l.t / 2, b: r[1] + l.t / 2, lab: 'cinta de apoio ' + s.name});
      if (Math.abs((k + 1) * ch - s.level) > 0.5) W('warn', l.label, `Laje ${s.name} a ${fmt(s.level)} cm fora da altura de fiada`);
    }
    for (const st of S.stairs) {
      const si = stairInfo(st, C);
      const sup: [InfoEscada['topEdge'], number][] = [[si.topEdge, st.top - st.esp], [si.botEdge, st.base - st.esp]];
      for (const [eg, lev] of sup) {
        if (lev <= 1 || lev >= l.top - 1) continue;
        const r = edgeContact(l, ...eg); if (!r) continue;
        const k = Math.floor(lev / ch + 1e-9) - 1;
        if (k >= 0) l.bands.push({k, a: r[0] - C.apoio, b: r[1] + C.apoio, lab: 'apoio da escada ' + st.name});
      }
    }
  }

  // 2a) canaletas a cada X fiadas (detalhamento padronizado) e fiadas de canaleta lançadas na parede
  for (const l of lines) {
    if (l.kind === 'vedacao') continue;
    const lim = l.nC - (C.respaldo ? 1 : 0);
    if (C.canalCada > 0) for (let k = C.canalCada - 1; k < lim; k += C.canalCada) l.bands.push({k, a: -l.t, b: l.L + l.t, lab: `cinta a cada ${C.canalCada} fiadas`});
    for (const f of l.cf) { const k = f - 1; if (k >= 0 && k < l.nC) l.bands.push({k, a: -l.t, b: l.L + l.t, lab: 'cinta lançada'}); else W('warn', l.label, `Canaleta lançada na fiada ${f}, fora da parede (${l.nC} fiadas)`); }
  }
  // 2b) cintas corridas (tijolo ecológico): verga e contraverga viram cintas em todas as paredes
  if (C.cintasCorridas) {
    const ks = new Set<number>();
    lines.forEach(l => l.ops.forEach(o => { ks.add(o.kVerga!); if (o.kContra! >= 0) ks.add(o.kContra!); }));
    for (const l of lines) {
      if (l.kind === 'vedacao') continue;
      ks.forEach(k => { if (k < l.nC - (C.respaldo ? 1 : 0)) l.bands.push({k, a: -l.t, b: l.L + l.t, lab: 'cinta corrida'}); });
    }
  }

  // 3) vigas aéreas: nichos e coxins
  lines.forEach(l => { l.pockets = []; l.coxins = []; });
  const beams: VigaPag[] = (S.beams as any[]).map(bm => {
    const bo: Orientacao = (bm.y1 === bm.y2) ? 'H' : 'V';
    const ends: [number, number, number][] = [[bm.x1, bm.y1, -1], [bm.x2, bm.y2, 1]];
    const sup: {l: Linha; d: number; ei: number; sg: number}[] = [];
    ends.forEach(([x, y, sg], ei) => lines.forEach(l => { const d = onLine(l, x, y); if (d !== null) sup.push({l, d, ei, sg}); }));
    // com a altura do pavimento, a parede pode passar da laje: a viga sem topo definido fica no nível da laje do apoio
    const topoApoio = (l: Linha) => l.topSrc === 'pavimento' && l.slabTop != null ? Math.min(l.top, l.slabTop) : l.top;
    const top: number = bm.top ?? (sup.length ? Math.min(...sup.map(s => topoApoio(s.l))) : C.wallH);
    const bot = top - bm.h;
    const endsOk = [0, 1].map(ei => sup.some(s => s.ei === ei));
    if (!endsOk[0] || !endsOk[1]) W('warn', null, `Viga ${bm.name}: ${!endsOk[0] && !endsOk[1] ? 'as duas extremidades estão' : 'uma extremidade está'} sem apoio em parede`);
    if (Math.abs(bot / ch - Math.round(bot / ch)) * ch > 0.5) W('warn', null, `Viga ${bm.name}: fundo a ${fmt(bot)} cm não coincide com a base de uma fiada`);
    for (const s of sup) {
      const l = s.l; let a: number, b: number;
      const pk = Math.ceil((C.apoioViga + l.t / 2) / M - 1e-9) * M;
      if (bo !== l.o) { a = s.d - bm.b / 2 - j; b = s.d + bm.b / 2 + j; }
      else {
        // viga colinear: só quando chega pela ponta da parede
        const goesNeg = (bo === 'H' ? (s.ei === 0 ? bm.x2 < bm.x1 : bm.x1 < bm.x2) : (s.ei === 0 ? bm.y2 < bm.y1 : bm.y1 < bm.y2));
        if (s.d === l.L && !goesNeg) continue;
        if (s.d === 0 && goesNeg) continue;
        if (s.d === l.L) { a = l.L + l.t / 2 - pk; b = l.L + l.t / 2; }
        else if (s.d === 0) { a = -l.t / 2; b = -l.t / 2 + pk; }
        else continue;
      }
      l.pockets.push({a, b, bot, top, name: bm.name});
      const kmax = Math.floor((bot - bh) / ch + 1e-9), c = (a + b) / 2;
      if (kmax >= 0) l.coxins.push({k0: Math.max(0, kmax - C.coximF + 1), k1: kmax, a: c - C.coximL / 2, b: c + C.coximL / 2, name: bm.name});
    }
    return {bm, top, bot, bo, sup: sup.map(s => s.l.label)};
  });

  // 3b) pilares (concreto, metálico ou genérico): só interrompem a alvenaria, sem função no cálculo
  lines.forEach(l => { l.pils = []; });
  const pillars: PilarPag[] = (S.pillars as any[]).map(pl => {
    const r = pillarRect(pl), contacts: {l: Linha; a: number; b: number}[] = [];
    for (const l of lines) { const c = pillarContact(l, r); if (c) contacts.push({l, a: c[0], b: c[1]}); }
    const top: number = pl.top ?? (contacts.length ? Math.max(...contacts.map(c => c.l.top)) : C.wallH);
    const bot: number = pl.base || 0;
    for (const c of contacts) {
      c.l.pils.push({a: c.a, b: c.b, bot, top, name: pl.name, id: pl.id});
      const t = c.l.t, rr = (v: number) => { const x = ((v % M) + M) % M; return Math.min(x, M - x); };
      const okA = c.a <= -t / 2 + 0.01 || rr(c.a + t / 2) < 0.01, okB = c.b >= c.l.L + t / 2 - 0.01 || rr(c.b - t / 2) < 0.01;
      for (const o of c.l.ops) if (c.a < o.pos + o.w && c.b > o.pos) W('warn', c.l.label, `Pilar ${pl.name} sobrepõe ${o.type === 'porta' ? 'a porta' : 'a janela'} em ${fmt(o.pos)} cm`);
      if (!okA || !okB) W('warn', c.l.label, `Pilar ${pl.name} fora da modulação desta parede: as faces devem cair na malha de ${fmt(M)} cm (dimensão ao longo da parede = ${fmt(t)} + n × ${fmt(M)} cm) — use "Ajustar à modulação"`);
    }
    if (!contacts.length) W('warn', null, `Pilar ${pl.name} não toca nenhuma parede`);
    return {pl, r, top, bot, sup: contacts.map(c => c.l.label)};
  });

  // 4) pontos de graute (manuais + automáticos) e faixas
  const physical = new Set<string>();
  for (const l of lines) {
    const est = l.kind !== 'vedacao';
    l.pts = l.gr.filter(g => g.type === 'ponto').map(g => ({d: g.pos, manual: true, bar: g.bar || C.barra, id: g.id}));
    l.faixas = l.gr.filter(g => g.type === 'faixa').map(g => ({a: g.pos, b: g.pos + g.len!, y0: g.y0!, y1: g.y1!, id: g.id, cada: g.cada || 1}));
    if (est && C.autoGraute) {
      // encontros, extremidades e bordas dos vãos (NBR 16868-1)
      const auto: {d: number; phys?: boolean}[] = [];
      auto.push({d: 0, phys: true}, {d: l.L, phys: true});
      l.nodes.forEach(n => auto.push({d: n.d, phys: true}));
      l.ops.forEach(o => { auto.push({d: o.pos - h0}, {d: o.pos + o.w + h0}); });
      for (const a of auto) {
        if (a.d < -l.t / 2 || a.d > l.L + l.t / 2) continue;
        if (l.pils.some(p => a.d > p.a - 1 && a.d < p.b + 1)) continue;
        if (l.pts.some(p => Math.abs(p.d - a.d) < 5)) continue;
        let dup = false;
        if (a.phys) { const [x, y] = lineAt(l, a.d, 0), key = x + ',' + y; dup = physical.has(key); physical.add(key); }
        l.pts.push({d: a.d, manual: false, bar: C.barra, dup});
      }
    }
    l.pts.sort((p, q) => p.d - q.d);
    // espaçamento máximo entre pilaretes (graute + armadura)
    if (est && C.pilMax > 0) {
      const base = l.pts.map(p => p.d).concat(l.pils.flatMap(p => [p.a, p.b])).filter(d => d >= 0 && d <= l.L).sort((a, b) => a - b);
      if (!base.length || base[0]! > 0.5) base.unshift(0);
      if (base[base.length - 1]! < l.L - 0.5) base.push(l.L);
      const extra: PontoGraute[] = [];
      for (let i = 1; i < base.length; i++) {
        const a = base[i - 1]!, b = base[i]!;
        if (b - a <= C.pilMax + 0.5) continue;
        if (l.ops.some(o => o.pos < b && o.pos + o.w > a)) continue;
        const n = Math.ceil((b - a) / C.pilMax) - 1;
        for (let m = 1; m <= n; m++) {
          const d = snapMod(a + (b - a) * m / (n + 1), M);
          if (d <= a + M / 2 || d >= b - M / 2) continue;
          if (l.nodes.some(nd => Math.abs(nd.d - d) < l.t)) continue;
          if (l.pils.some(p => d > p.a - 1 && d < p.b + 1)) continue;
          extra.push({d, manual: false, bar: C.barra, pil: true});
        }
      }
      l.pts.push(...extra); l.pts.sort((p, q) => p.d - q.d);
    }
  }
  // 4b) tijolo ecológico (Buson, 6.6): "em todos os cantos ou encontros de paredes devem ter no mínimo duas colunas de
  // sustentação". Para cada encontro, contam-se os pilaretes a até um módulo do ponto (em todas as paredes que chegam
  // ali); faltando, acrescenta-se o seguinte, a um módulo do encontro, na primeira parede que termina nele (senão na
  // que passa), fora dos vãos e dos pilares.
  if ((C.pilEncontro ?? 0) >= 2 && C.autoGraute) acrescentarPilaretesEncontro(lines.filter(l => l.kind !== 'vedacao'), C.pilEncontro!, M, C.barra);
  // 4c) nenhuma barra vertical atravessa uma abertura (regra do dono, 23/11/2026)
  if (C.barrasForaDosVaos) for (const [l, w] of barrasForaDosVaos(lines, C.system === 'ecologico', h0)) W('warn', l.label, w);

  // 5) paginação fiada a fiada
  for (const l of lines) {
    // junta vertical da parede (ajuste fino no painel da parede); a horizontal (altura da fiada) é sempre a da configuração
    const j = l.ju ?? C.joint;
    { const a = l.ju != null ? avisoJunta(l.ju) : null; if (a) W('warn', l.label, a); }
    const blocks = blocksFor(l.t), catFlags = blocks.some(b => b.can !== undefined || b.j !== undefined), hasJ = blocks.some(b => b.j);
    l.blockSet = blocks.map(b => b.name);
    const est = l.kind !== 'vedacao';
    l.courses = []; l.prumo = [];
    const topSlabs = slabs.filter(s => Math.abs(s.level - l.top) <= 1);
    const beamAt = (o: Linha, k: number) => (o.kind !== 'vedacao' || l.kind === 'vedacao') && (o.cbeams || []).some(b => k >= b.k0 && k <= b.k1 && b.segs.length);
    const endInfo = (others: Linha[]) => {
      if (!others.length) return null;
      return (po: Orientacao, k: number) => others.every(o => passesVs(l, o, po) && !beamAt(o, k)) ? null : Math.max(...others.map(o => o.t)) / 2 + j;
    };
    const sInfo = endInfo(l.startO), eInfo = endInfo(l.endO);
    // vedação que encosta em estrutural: ligação por tela, junta a prumo por concepção (não é erro)
    const indirect = (others: Linha[]) => l.kind === 'vedacao' && others.some(o => o.kind !== 'vedacao');
    // geometria de todas as fiadas antes da paginação: permite enxergar as juntas forçadas da fiada de cima
    const geo: GeoFiada[] = [];
    for (let k = 0; k < l.nC; k++) {
      const po = passO(C, k);
      const so = sInfo ? sInfo(po, k) : null, eo = eInfo ? eInfo(po, k) : null;
      const s = so == null ? -l.t / 2 : so;
      const e = eo == null ? l.L + l.t / 2 : l.L - eo;
      const yb = k * ch, yt = yb + bh;
      const cuts: [number, number, string][] = [];
      for (const n of l.nodes) {
        const blk = n.others.filter(o => !passesVs(l, o, po) || beamAt(o, k));
        if (blk.length) { const hw = Math.max(...blk.map(o => o.t)) / 2 + j; cuts.push([n.d - hw, n.d + hw, indirect(blk) ? 'tela' : 'no']); }
      }
      l.ops.forEach(o => { if (yb < o.top! - 1e-9 && yt > o.sill + 1e-9) cuts.push([o.pos, o.pos + o.w, 'ab']); });
      l.pockets.forEach(p => { if (yb < p.top - 1e-9 && yt > p.bot + 1e-9) cuts.push([p.a, p.b, 'vg']); });
      l.pils.forEach(p => { if (yb < p.top - 1e-9 && yt > p.bot + 1e-9) cuts.push([p.a - j, p.b + j, 'pl']); });
      l.cverga.forEach(v => { if (k >= v.k0 && k <= v.k1) cuts.push([v.a, v.b, 'ab']); });
      l.cbeams.forEach(v => { if (k >= v.k0 && k <= v.k1) v.segs.forEach(([a, b]) => cuts.push([a, b, 'ab'])); });
      cuts.sort((a, b) => a[0] - b[0]);
      const sT = so != null ? (indirect(l.startO) ? 'tela' : 'enc') : l.startO.length ? 'canto' : 'fim', eT = eo != null ? (indirect(l.endO) ? 'tela' : 'enc') : l.endO.length ? 'canto' : 'fim';
      const segs: [number, number][] = [], segEnds: [string, string][] = []; let cur = s, curT = sT;
      for (const c of cuts) {
        if (c[1] <= cur) continue;
        if (c[0] > cur) { segs.push([cur, Math.min(c[0], e)]); segEnds.push([curT, c[0] < e ? c[2] : eT]); }
        if (c[1] > cur) { cur = c[1]; curT = c[2]; }
        if (cur >= e) break;
      }
      if (cur < e) { segs.push([cur, e]); segEnds.push([curT, eT]); }
      // juntas verticais impostas pela geometria: faces de encontros (parede que passa ou que encosta), nichos e pilares
      const forced: Junta[] = [];
      segs.forEach(([a, b], i) => {
        const [ta, tb] = segEnds[i]!;
        if (ta === 'no' || ta === 'enc' || ta === 'vg' || ta === 'pl') forced.push([a - j / 2, 1, ta]); else if (ta === 'ab') forced.push([a - j / 2, 0.15, 'ab']);
        if (tb === 'no' || tb === 'enc' || tb === 'vg' || tb === 'pl') forced.push([b + j / 2, 1, tb]); else if (tb === 'ab') forced.push([b + j / 2, 0.15, 'ab']);
      });
      // juntas esperadas dos blocos de encontro (T centrado no encontro que a parede atravessa; L no canto): as fiadas vizinhas evitam essas posições
      const bT = blocks.find(b => b.uso === 'T'), bL = blocks.find(b => b.uso === 'L');
      if (bT) for (const n of l.nodes) if (segs.some(([a, b]) => n.d - bT.L / 2 > a + 0.5 && n.d + bT.L / 2 < b - 0.5)) { forced.push([n.d - bT.L / 2 - j / 2, 0.6, 'tx']); forced.push([n.d + bT.L / 2 + j / 2, 0.6, 'tx']); }
      if (bL) { if (sT === 'canto' && segs.length) forced.push([segs[0]![0] + bL.L + j / 2, 0.6, 'tx']); if (eT === 'canto' && segs.length) forced.push([segs[segs.length - 1]![1] - bL.L - j / 2, 0.6, 'tx']); }
      geo.push({po, s, e, yb, yt, segs, segEnds, forced});
    }
    // monta uma fiada dadas as juntas das fiadas vizinhas (penalidade de junta a prumo)
    const build = (k: number, nbJ: [number, number][]): Montagem => {
      const {yb, yt, segs, segEnds, forced} = geo[k]!;
      const respaldo = est && C.respaldo && k === l.nC - 1;
      const bands = l.bands.filter(b => b.k === k);
      const pieces: Peca[] = [];
      for (let si = 0; si < segs.length; si++) {
        const [a, b] = segs[si]!;
        if (b - a <= 0.01 || !blocks.length) continue;
        const pts = l.pts.map(p => p.d - a).filter(g => g > 0.5 && g < b - a - 0.5);
        const nodesRel = l.nodes.map(n => n.d - a).filter(g => g > 0 && g < b - a);
        // T com parede do mesmo tipo (estrutural com estrutural): a peça de T é obrigatória (regra amarracaoT)
        const nodesT = C.amarracaoT ? l.nodes.filter(n => n.others.some(o => o.kind === l.kind)).map(n => n.d - a).filter(g => g > 0 && g < b - a) : undefined;
        // trechos que precisam de canaleta (vergas, cintas, respaldo) e de bloco J (respaldo com laje de um lado só)
        const canal: [number, number][] = respaldo ? [[0, b - a]] : bands.map(r => [Math.max(0, r.a - a), Math.min(b - a, r.b - a)] as [number, number]).filter(([u, v]) => v > u);
        let jreq = false;
        if (respaldo && hasJ && C.respaldoL) { const mid = (a + b) / 2, off = l.t / 2 + 2; const plus = topSlabs.some(sl => inRect(sl, ...lineAt(l, mid, off))), minus = topSlabs.some(sl => inRect(sl, ...lineAt(l, mid, -off))); jreq = plus !== minus; }
        const sol = fill(b - a, blocks, j, nbJ.map(([p, w]) => [p - a, w] as [number, number]), pts, segEnds[si], {nodes: nodesRel, t: l.t, canal: catFlags ? canal : null, canalFull: respaldo, jreq, ...(C.amarracaoT ? {nodesT, amarracaoT: true} : {})});
        for (const p of sol) {
          const x0 = a + p.x0, x1 = a + p.x1;
          const pc: Peca = {x0, x1, L: p.L, kind: p.kind, name: p.name, uso: p.uso ?? null, can: false, lb: false, flange: 0, cells: p.kind === 'comp' ? 0 : cellsOf(p.L), gc: [], gall: false, cox: false,
            endA: Math.abs(p.x0) < 1e-6 ? segEnds[si]![0] : null, endB: Math.abs(p.x1 - (b - a)) < 1e-6 ? segEnds[si]![1] : null};
          if (p.uso === undefined) delete (pc as Partial<Peca>).uso; // preenchimento sem peças: o original não tinha o campo
          if (p.junta != null) pc.junta = p.junta;
          if (p.kind !== 'comp') {
            if (respaldo) {
              pc.can = true;
              const mid = (x0 + x1) / 2, off = l.t / 2 + 2;
              const plus = topSlabs.some(sl => inRect(sl, ...lineAt(l, mid, off))), minus = topSlabs.some(sl => inRect(sl, ...lineAt(l, mid, -off)));
              if (C.respaldoL && plus !== minus) {
                if (!catFlags || hasJ) {
                  pc.lb = true; pc.flange = plus ? -1 : 1;
                  // bloco J comercial: 19/9 na fiada a mais; senão o de aba alta que cobre fiada + laje (o menor)
                  const esp = Math.max(0, ...topSlabs.filter(sl => inRect(sl, ...lineAt(l, mid, plus ? off : -off))).map(sl => sl.esp));
                  const jt = (C.jotas ?? []).filter(b => (l.j19 ? (l.jBaixo ? b.nome === l.jBaixo : b.baixo < C.bh) : Math.abs(b.baixo - C.bh) < 0.5 && b.alto >= C.bh + esp - 1)).sort((a2, b2) => a2.alto - b2.alto)[0];
                  if (jt) pc.jTipo = jt.nome;
                } else pc.semJ = true;
              }
            }
            if (bands.some(r => x1 > r.a && x0 < r.b)) pc.can = true;
          } else pc.grf = true;
          // graute
          if (!pc.can && pc.cells) {
            const hc = holeCenters(x0, pc.L);
            const fx = l.faixas.filter(f => x1 > f.a && x0 < f.b && yt > f.y0 && yb < f.y1), full = fx.some(f => f.cada === 1);
            if (!full && fx.length) { // graute a cada dois furos: furos de posição modular par (mantém o alinhamento vertical)
              hc.forEach((h, i) => { if (fx.some(f => h >= f.a && h <= f.b) && Math.round(h / M) % 2 === 0 && !pc.gc.includes(i)) pc.gc.push(i); });
            }
            const cox = l.coxins.some(c => k >= c.k0 && k <= c.k1 && x1 > c.a && x0 < c.b);
            if (full || cox) { pc.gall = true; pc.cox = cox; pc.gc = hc.map((_, i) => i); }
            else for (const g of l.pts) {
              if (g.d < x0 - 0.5 || g.d > x1 + 0.5) continue;
              if (g.ate != null && yb >= g.ate - 0.5) continue; // barra que morre no peitoril (barrasNasAberturas)
              let bi = 0, bd = Infinity; hc.forEach((h, i) => { const d = Math.abs(h - g.d); if (d < bd) { bd = d; bi = i; } });
              if (bd <= 6 && !pc.gc.includes(bi)) pc.gc.push(bi);
            }
          }
          pieces.push(pc);
        }
      }
      const joints: number[] = [];
      // junta entre peças: a nominal ou a ajustada pela regra do revisor (faixa de 0,8 a 1,2 cm)
      for (let i = 1; i < pieces.length; i++) { const g = pieces[i]!.x0 - pieces[i - 1]!.x1; if (Math.abs(g - j) < 1e-6 || (pieces[i - 1]!.junta != null && Math.abs(g - pieces[i - 1]!.junta!) < 1e-6)) joints.push(pieces[i]!.x0 - g / 2); }
      return {pieces, joints, allJ: [...joints.map((p): Junta => [p, 1, 'j']), ...forced.filter(f => f[2] !== 'tx')], tx: forced.filter(f => f[2] === 'tx')};
    };
    const nb = (R: Montagem[], k: number, up: boolean): [number, number][] => [
      ...(k > 0 ? (R[k - 1] ? R[k - 1]!.allJ : []) : []),
      ...(k > 0 ? geo[k - 1]!.forced.filter(f => f[2] === 'tx') : []),
      ...(k + 1 < l.nC ? (up && R[k + 1] ? R[k + 1]!.allJ : geo[k + 1]!.forced) : []),
      ...(k + 1 < l.nC && up ? geo[k + 1]!.forced.filter(f => f[2] === 'tx') : [])
    ].map(([p, w]) => [p, w]);
    const R: Montagem[] = [];
    for (let k = 0; k < l.nC; k++) R[k] = build(k, nb(R, k, false));
    // refino: cada fiada é refeita olhando as juntas reais das duas vizinhas (resolve a escolha gulosa fiada a fiada)
    const nPr = () => {
      let n = 0;
      for (let k = 1; k < l.nC; k++) for (const [p, , t] of R[k]!.allJ) { if (t === 'ab' || t === 'pl') continue; if (R[k - 1]!.allJ.some(q => Math.abs(q[0] - p) < 2 && q[2] !== 'ab' && q[2] !== 'pl')) n++; }
      return n;
    };
    let np = nPr();
    for (let sweep = 0; sweep < 3 && np > 0; sweep++) {
      const ks = [...Array(l.nC).keys()]; if (sweep % 2) ks.reverse();
      const old = R.slice();
      for (const k of ks) R[k] = build(k, nb(R, k, true));
      const n2 = nPr(); if (n2 > np) { R.splice(0, R.length, ...old); break; } np = n2;
    }
    for (let k = 0; k < l.nC; k++) {
      const {po, s, e, segs} = geo[k]!, {pieces, joints, allJ} = R[k]!;
      if (catFlags) {
        const sem = pieces.filter(p => !p.grf && (p.lb ? (hasJ ? !blocks.find(b => b.name === p.name && b.j) : true) : p.can && !blocks.find(b => b.name === p.name && b.can)));
        const semJ = sem.filter(p => p.lb), semU = sem.filter(p => !p.lb);
        if (pieces.some(p => p.semJ) && !l.avisoSemJ) { l.avisoSemJ = true; W('warn', l.label, `A linha ${fmt(l.t)} cm do catálogo não tem bloco J neste módulo: respaldo com laje de um lado só em canaleta U com fôrma lateral`); }
        if (semJ.length) W('warn', l.label, hasJ ? `Fiada ${k + 1}: ${semJ.length} bloco(s) J sem equivalente no catálogo (${[...new Set(semJ.map(p => p.name))].join(', ')}) — completar com J comercial e recorte, ou canaleta U com fôrma lateral` : `Fiada ${k + 1}: a linha não tem bloco J no catálogo — respaldo com laje de um lado só em canaleta U com fôrma lateral (${semJ.length} peça(s)${semJ.some(p => !blocks.find(b => b.name === p.name && b.can)) ? `; ${[...new Set(semJ.filter(p => !blocks.find(b => b.name === p.name && b.can)).map(p => p.name))].join(', ')} também sem canaleta` : ''})`);
        const jSemAltura = pieces.filter(p => p.lb && !p.jTipo && blocks.find(b => b.name === p.name && b.j));
        if (jSemAltura.length && C.jotas?.length) W('warn', l.label, `Fiada ${k + 1}: ${jSemAltura.length} bloco(s) J sem altura comercial que cubra a fiada e a laje (${C.jotas.map(b => b.nome).join(', ')}) — J sob encomenda ou fôrma lateral`);
        if (semU.length) W('warn', l.label, `Fiada ${k + 1}: ${semU.length} canaleta(s) sem equivalente no catálogo (${[...new Set(semU.map(p => p.name))].join(', ')}) — usar canaleta comercial com recorte ou bloco comum com fôrma`);
        pieces.filter(p => !p.grf && !p.can && !p.lb && blocks.find(b => b.name === p.name && b.soCan)).forEach(p => W('warn', l.label, `Fiada ${k + 1}: ${p.name} só existe como canaleta no catálogo (x = ${fmt(p.x0)} cm)`));
      }
      pieces.filter(p => p.grf).forEach(p => {
        l.grfL = (l.grfL || 0) + p.L * Math.max(0, l.t - 2) * bh / 1000;
        W('warn', l.label, p.L <= 3 ? `Fiada ${k + 1}: folga de ${fmt(p.L)} cm em x = ${fmt(p.x0)} cm — absorver nas juntas vizinhas ou preencher com graute; confira a modulação da parede` : `Fiada ${k + 1}: nenhuma peça encaixa em ${fmt(p.L)} cm (x = ${fmt(p.x0)} a ${fmt(p.x1)} cm) — preencher com graute (com fôrma) e verificar a modulação`);
      });
      // juntas a prumo em relação à fiada de baixo (ignora alinhamentos com batentes de vãos)
      if (k > 0) {
        const prevJ = R[k - 1]!.allJ;
        for (const [p, , t] of allJ) {
          const m = prevJ.find(q => Math.abs(q[0] - p) < 2);
          if (!m || t === 'ab' || m[2] === 'ab' || t === 'pl' || m[2] === 'pl' || t === 'vg' || m[2] === 'vg') continue;
          const semT = !blocks.some(b => b.uso === 'T') && l.nodes.some(nd => Math.abs(p - nd.d) <= l.t / 2 + j + 1);
          if (!l.prumo.some(q => q.k === k && Math.abs(q.x - p) < 1)) l.prumo.push({k, x: p, tipo: semT ? 'semT' : t === 'j' && m[2] === 'j' ? 'corrido' : 'encontro'});
        }
      }
      l.courses.push({k, po, s, e, segs, pieces, joints, allJ});
    }
    // juntas ajustadas (regra do revisor): uma linha por parede com as fiadas e a faixa de juntas adotada
    { const aj = l.courses.flatMap(c => c.pieces.filter(p => p.junta != null).map(p => ({k: c.k, v: p.junta!})));
      if (aj.length) { const vs = aj.map(a => a.v), mn = Math.min(...vs), mx = Math.max(...vs);
        W('warn', l.label, `Juntas verticais ajustadas para ${mn === mx ? `${fmt(mn)} cm` : `${fmt(mn)} a ${fmt(mx)} cm`} nas fiadas ${[...new Set(aj.map(a => a.k + 1))].join(', ')} para fechar a modulação sem peça de encontro fora do encontro, graute ou junta a prumo (faixa usual de ${fmt(JUNTA_USUAL[0])} a ${fmt(JUNTA_USUAL[1])} cm)`); } }
    const prErr = l.prumo.filter(p => p.tipo !== 'semT'), prT = l.prumo.length - prErr.length;
    if (prErr.length) { const ne = prErr.filter(p => p.tipo === 'encontro').length; W('warn', l.label, `${prErr.length} junta(s) a prumo${ne ? ` (${ne} em encontro de paredes)` : ''} nas fiadas ${[...new Set(prErr.map(p => p.k + 1))].join(', ')} — revise posição/largura dos vãos, comprimentos de parede ou ative os blocos especiais/compensadores`); }
    if (prT && C.system !== 'ecologico') W('warn', l.label, `${prT} junta(s) alinhada(s) na face do encontro em T — encontro fora da modulação ou sem bloco de encontro T na linha (${fmt(l.t)} cm); ajuste a posição da parede, ative um bloco T ou preveja grauteamento e armadura no encontro`);
    l.prumoT = prT;
    // ligações vedação × estrutural (tela a cada 2 fiadas)
    l.telas = 0;
    if (!est) {
      const conns = [...l.startO, ...l.endO, ...l.nodes.flatMap(n => n.others)].filter(o => o.kind !== 'vedacao').length;
      l.telas = conns * Math.ceil(l.nC / 2);
    }
    for (const p of l.pils) {
      const faces = (p.a > -l.t / 2 + 0.5 ? 1 : 0) + (p.b < l.L + l.t / 2 - 0.5 ? 1 : 0);
      const nc = Math.ceil(Math.max(0, Math.min(p.top, l.top) - p.bot) / ch / 2);
      l.telas += faces * nc;
    }
    // consumo de graute e aço
    let liters = 0;
    for (const c of l.courses) for (const p of c.pieces) if (p.gc.length) {
      const cellArea = Math.max(0, l.t - 5) * Math.max(0, p.L / p.cells - 4);
      liters += p.gc.length * cellArea * bh / 1000;
    }
    l.grautL = liters + (l.grfL || 0);
    l.acoM = l.pts.filter(p => !p.dup).reduce((s, p) => s + (p.ate ?? l.top), 0) / 100;
  }
  // grampos de amarração (tijolo ecológico): por encontro físico de paredes, a cada grampoEsp de altura
  let grampos = 0;
  if (C.grampoEsp > 0) {
    const nodes = new Map<string, number>();
    for (const l of lines) {
      const add = (d: number, others: Linha[]) => { if (!others.length) return; const [x, y] = lineAt(l, d, 0), key = x + ',' + y; const h = Math.min(l.top, ...others.map(o => o.top)); nodes.set(key, Math.max(nodes.get(key) || 0, h)); };
      add(0, l.startO); add(l.L, l.endO); l.nodes.forEach(n => add(n.d, n.others));
    }
    nodes.forEach(h => { grampos += Math.max(1, Math.floor(h / C.grampoEsp)); });
    // colunas próximas (vizinhas a um módulo, como o par do canto): grampos entre elas na mesma altura (Buson, 6.6)
    if ((C.pilEncontro ?? 0) >= 2) for (const l of lines) {
      if (l.kind === 'vedacao') continue;
      const ds = l.pts.filter(p => !p.dup).map(p => p.d).sort((a, b) => a - b);
      for (let i = 1; i < ds.length; i++) if (ds[i]! - ds[i - 1]! <= M + 0.5) grampos += Math.max(1, Math.floor(l.top / C.grampoEsp));
    }
  }
  return {lines, maxC, ch, warnings, beams, slabs, grampos, pillars};
}

/** pilaretes mínimos por encontro de paredes (tijolo ecológico, Buson 6.6); ver o passo 4b de paginate */
export function acrescentarPilaretesEncontro(lines: Linha[], nMin: number, M: number, barra?: string): number {
  type Ref = {l: Linha; d: number; ponta: -1 | 0 | 1};
  const enc = new Map<string, {x: number; y: number; refs: Ref[]}>();
  const reg = (l: Linha, d: number, ponta: -1 | 0 | 1, outros: Linha[]) => {
    if (!outros.some(o => o.kind !== 'vedacao')) return;
    const [x, y] = lineAt(l, d, 0), k = Math.round(x * 10) + ',' + Math.round(y * 10);
    const e = enc.get(k) ?? {x, y, refs: []}; e.refs.push({l, d, ponta}); enc.set(k, e);
  };
  for (const l of lines) { reg(l, 0, -1, l.startO); reg(l, l.L, 1, l.endO); l.nodes.forEach(n => reg(l, n.d, 0, n.others)); }
  let novos = 0;
  for (const e of enc.values()) {
    const perto = new Set<string>();
    for (const l of lines) for (const p of l.pts) { if (p.dup) continue; const [x, y] = lineAt(l, p.d, 0); if (Math.hypot(x - e.x, y - e.y) <= M + 0.5) perto.add(Math.round(x * 10) + ',' + Math.round(y * 10)); }
    let falta = nMin - perto.size;
    // primeiro nas paredes que terminam no encontro (para dentro delas), depois nos dois lados da que passa
    const cands: {l: Linha; d: number}[] = [];
    for (const r of e.refs.filter(r => r.ponta !== 0)) cands.push({l: r.l, d: r.ponta < 0 ? r.d + M : r.d - M});
    for (const r of e.refs.filter(r => r.ponta === 0)) cands.push({l: r.l, d: r.d + M}, {l: r.l, d: r.d - M});
    for (const c of cands) {
      if (falta <= 0) break;
      const l = c.l, d = c.d;
      if (d < 0 || d > l.L) continue;
      if (l.ops.some(o => d > o.pos - 1 && d < o.pos + o.w + 1)) continue;
      if (l.pils.some(p => d > p.a - 1 && d < p.b + 1)) continue;
      if (l.pts.some(p => Math.abs(p.d - d) < M / 2)) continue;
      l.pts.push({d, manual: false, bar: barra, pil: true, enc: true}); l.pts.sort((p, q) => p.d - q.d);
      falta--; novos++;
    }
  }
  return novos;
}

/**
 * Armadura vertical e aberturas (regra do dono, 23/11/2026): nenhuma barra pode atravessar uma abertura.
 * - Alvenaria estrutural: ponto de graute com a posição dentro do vão (entre as faces da abertura, folga de 0,5 cm)
 *   vai para o furo junto da borda mais próxima (o.pos − h0 ou o.pos + o.w + h0, o mesmo dos pontos automáticos de
 *   borda de vão); se já há ponto a menos de 5 cm dali, sai. Nos dois casos fica o aviso.
 * - Tijolo ecológico: a barra pode nascer abaixo da abertura e morre no nível em que a abertura começa (peitoril):
 *   ate = menor peitoril das aberturas sobre o ponto. Abertura que começa no piso (porta): como na alvenaria estrutural.
 * Devolve os avisos. Altera l.pts.
 */
export function barrasNasAberturas(l: Linha, eco: boolean, h0: number): string[] {
  const avisos: string[] = [], tol = 0.5;
  const dentro = (d: number) => l.ops.filter(o => d > o.pos + tol && d < o.pos + o.w - tol);
  const novos: PontoGraute[] = [], removidos = new Set<PontoGraute>();
  for (const p of l.pts) {
    if (removidos.has(p)) continue;
    const ops = dentro(p.d);
    if (!ops.length) { novos.push(p); continue; }
    const peitoril = Math.min(...ops.map(o => o.sill));
    if (eco && peitoril > tol) {
      novos.push({...p, ate: peitoril});
      avisos.push(`Barra vertical em x = ${fmt(p.d)} cm sob a abertura: termina no peitoril, a ${fmt(peitoril)} cm (não atravessa o vão)`);
      continue;
    }
    // vai para a borda mais próxima da abertura que contém o ponto
    const o = ops.reduce((a, b) => (Math.min(Math.abs(p.d - b.pos), Math.abs(b.pos + b.w - p.d)) < Math.min(Math.abs(p.d - a.pos), Math.abs(a.pos + a.w - p.d)) ? b : a));
    const d = p.d - o.pos <= o.pos + o.w - p.d ? o.pos - h0 : o.pos + o.w + h0;
    const vizinho = (q: PontoGraute) => q !== p && Math.abs(q.d - d) < 5;
    const ja = [...novos, ...l.pts.filter(q => !removidos.has(q))].some(vizinho);
    // ponto lançado pelo usuário tem a barra especificada: substitui o automático da borda, com a especificação dele
    const trocaAuto = ja && p.manual && ![...novos, ...l.pts].some(q => vizinho(q) && q.manual);
    if (trocaAuto) { for (let i = novos.length - 1; i >= 0; i--) if (vizinho(novos[i]!)) novos.splice(i, 1); for (const q of l.pts) if (vizinho(q)) removidos.add(q); }
    if ((!ja || trocaAuto) && d >= -l.t / 2 && d <= l.L + l.t / 2 && !dentro(d).length) novos.push({...p, d});
    avisos.push(`${p.manual ? 'Ponto de graute lançado' : 'Ponto de graute'} em x = ${fmt(p.d)} cm cai dentro de uma abertura: a armadura não pode atravessar o vão, ${ja && !trocaAuto ? 'retirado (já há ponto na borda)' : `levado para a borda, x = ${fmt(d)} cm${trocaAuto ? `, no lugar do ponto automático, com ${p.bar ?? 'a barra lançada'}` : ''}`}`);
  }
  novos.sort((a, b) => a.d - b.d);
  l.pts = novos;
  return avisos;
}

/**
 * A regra de barrasNasAberturas em todas as paredes do pavimento, e também entre paredes: o ponto de outra parede que
 * cai sobre a abertura desta (encontro lançado dentro de um vão) não pode subir pelo vão. Ele sai (ou, no tijolo
 * ecológico sob janela, morre no peitoril). Depois, o ponto físico que era contado por uma parede e saiu passa a ser
 * contado pela outra (dup recalculado). Devolve [parede, aviso].
 */
export function barrasForaDosVaos(lines: Linha[], eco: boolean, h0: number): [Linha, string][] {
  const out: [Linha, string][] = [];
  for (const l of lines) for (const w of barrasNasAberturas(l, eco, h0)) out.push([l, w]);
  for (const l of lines) {
    const fica: PontoGraute[] = [];
    for (const p of l.pts) {
      const [x, y] = lineAt(l, p.d, 0);
      let ate: number | null = null, sai = false, onde = '';
      for (const m of lines) {
        if (m === l) continue;
        const dm = onLine(m, x, y); if (dm == null) continue;
        for (const o of m.ops) {
          if (!(dm > o.pos + 0.5 && dm < o.pos + o.w - 0.5)) continue;
          onde = m.label;
          if (eco && o.sill > 0.5) ate = Math.min(ate ?? Infinity, o.sill); else sai = true;
        }
      }
      if (sai) { out.push([l, `Ponto de graute em x = ${fmt(p.d)} cm cai na abertura da ${onde} (encontro dentro do vão): a armadura não pode atravessar o vão, retirado`]); continue; }
      if (ate != null && (p.ate == null || ate < p.ate)) { fica.push({...p, ate}); out.push([l, `Barra vertical em x = ${fmt(p.d)} cm sob a abertura da ${onde}: termina no peitoril, a ${fmt(ate)} cm`]); continue; }
      fica.push(p);
    }
    l.pts = fica;
  }
  // ponto físico contado uma vez: o que era "dup" passa a contar se a parede dona perdeu o ponto
  const contados = new Set<string>();
  for (const l of lines) for (const p of l.pts) if (!p.dup) { const [x, y] = lineAt(l, p.d, 0); contados.add(x + ',' + y); }
  for (const l of lines) l.pts = l.pts.map(p => {
    if (!p.dup) return p;
    const [x, y] = lineAt(l, p.d, 0), k = x + ',' + y;
    if (contados.has(k)) return p;
    contados.add(k); return {...p, dup: false};
  });
  return out;
}

/** problemas de modulação de uma abertura (posição, largura, peitoril, topo, encontros) */
export function openingIssues(o: AberturaLinha, l: Linha, C: ConfigPag, M: number): string[] {
  const out: string[] = [], t = l.t, j = C.joint, ch = C.bh + C.joint;
  if (o.pos < 0 || o.pos + o.w > l.L) out.push('fora dos limites da parede');
  const r = (v: number, m: number) => ((v % m) + m) % m;
  if (r(o.pos - t / 2, M) > 0.01) out.push(`início fora da modulação (sugestão: ${fmt(snapMod(o.pos - t / 2, M) + t / 2)} cm)`);
  if (r(o.w - j, M) > 0.01) out.push(`largura fora da modulação (sugestão: ${fmt(Math.max(M, snapMod(o.w - j, M)) + j)} cm)`);
  else if (!C.blocks.some(b => b.active && b.kind === 'especial') && Math.round((o.w - j) / M) % 2 === 1)
    out.push(`largura com número ímpar de meios-${C.system === 'ecologico' ? 'tijolos' : 'blocos'}: gera junta a prumo sobre o vão (sugestão: ${fmt(snapMod(o.w - j + M / 2, 2 * M) + j)} cm)`);
  if (r(o.sill, ch) > 0.01) out.push(`peitoril fora da altura de fiada (${fmt(ch)} cm)`);
  if (r(o.sill + o.h, ch) > 0.01) out.push('topo do vão fora da altura de fiada');
  for (const n of l.nodes) if (o.pos < n.d + t / 2 + j && o.pos + o.w > n.d - t / 2 - j) out.push(`sobrepõe o encontro com ${n.others.map(x => x.label).join(', ')}`);
  if (o.sill + o.h > l.top + 0.5) out.push('mais alta que a parede');
  return out;
}
