/**
 * Assistente de novo projeto (claude/ux-proposta.md, item 1): poucas decisões viram um projeto completo, com o
 * resto nos padrões do motor 0.11.0. As escolhas de ambiente e vizinhança são traduzidas pelas tabelas da norma:
 * - classe de agressividade pelo ambiente (NBR 6118, Tabela 6.1), cobrimentos mínimos (Tabela 7.2) e f_ck mínimo
 *   (Tabela 7.1), sem baixar dos padrões do programa (critério conservador);
 * - categoria de rugosidade pela vizinhança (NBR 6123, item 5.3.1); V₀ sugerido pelo município da obra nas isopletas
 *   da NBR 6123:2023, Figura 1 (norma/nbr6123.ts), e sempre editável;
 * - sobrecarga de uso: residencial 1,5 kN/m² e escritórios 2,5 kN/m² (NBR 6120:2019, Tabela 10).
 * Unidades: cm, kN/m², m/s, kPa (σ_adm, como o motor guarda).
 */
import type {Cm} from './unidades';
import {numerarPavimentos} from './lancamento/edicao';
import {defaultConfig, migrate, FAMILIES} from './motor/paginacao';
import {defaultCalc} from './motor/alvenaria';
import {CONC_DEF} from './motor/concreto';
import {FUND_DEF} from './motor/fundacoes';
import {CAA} from './motor/norma';
import {fmt} from './unidades';
import type {PlantaBase} from './importacao/dxf';

export type Ambiente = 'rural' | 'urbano' | 'marinho' | 'industrial';
export type Vizinhanca = 'lisa' | 'aberta' | 'esparsa' | 'urbana' | 'centro';
export type UsoEdificacao = 'residencial' | 'escritorio';
export type TipoFundacaoAssistente = 'estaca' | 'sapata' | 'radier' | 'depois';

export interface RespostasAssistente {
  nome: string;
  sistema: 'bloco' | 'ecologico';
  familia: string;
  /** pé-direito estrutural: face inferior da laje */ peDireito: Cm;
  /** número de pavimentos (1 a 3) */ pavimentos: number;
  /** a partir do segundo, um pavimento tipo repetido */ tipo: boolean;
  uso: UsoEdificacao;
  ambiente: Ambiente;
  vizinhanca: Vizinhanca;
  /** município e UF da obra (opcionais): guardados em meta.local e usados para sugerir V₀ */ municipio: string;
  uf: string;
  /** velocidade básica do vento (m/s) */ V0: number;
  fundacao: TipoFundacaoAssistente;
  /** tensão admissível do solo (kPa), se já conhecida */ sigma: number | null;
  /** capacidade de carga da estaca (kN), se já conhecida */ Padm: number | null;
  /** planta base do primeiro pavimento */ base: PlantaBase | null;
}

export const AMBIENTES: {id: Ambiente; nome: string; caa: string}[] = [
  {id: 'rural', nome: 'Rural', caa: 'I'}, {id: 'urbano', nome: 'Urbano', caa: 'II'},
  {id: 'marinho', nome: 'Marinho (perto do mar)', caa: 'III'}, {id: 'industrial', nome: 'Industrial', caa: 'III'}
];
/** NBR 6123, item 5.3.1 */
export const VIZINHANCAS: {id: Vizinhanca; nome: string; cat: string; exemplo: string}[] = [
  {id: 'lisa', nome: 'Beira-mar ou lago', cat: 'I', exemplo: 'superfícies lisas de grandes dimensões'},
  {id: 'aberta', nome: 'Campo aberto', cat: 'II', exemplo: 'terreno plano com poucos obstáculos isolados'},
  {id: 'esparsa', nome: 'Casas esparsas', cat: 'III', exemplo: 'sebes, muros e casas baixas espaçadas'},
  {id: 'urbana', nome: 'Bairro urbano', cat: 'IV', exemplo: 'obstáculos numerosos e pouco espaçados, subúrbio densamente construído'},
  {id: 'centro', nome: 'Centro de cidade grande', cat: 'V', exemplo: 'edifícios altos e próximos'}
];
/** NBR 6118, Tabela 7.1: classe mínima do concreto armado por classe de agressividade */
const FCK_MIN: Record<string, number> = {I: 20, II: 25, III: 30, IV: 40};

export function respostasPadrao(): RespostasAssistente {
  return {nome: '', sistema: 'bloco', familia: '29', peDireito: 280, pavimentos: 1, tipo: false, uso: 'residencial', ambiente: 'urbano', vizinhanca: 'urbana',
    municipio: '', uf: '', V0: 35, fundacao: 'depois', sigma: null, Padm: null, base: null};
}

/** confere as respostas: lista de problemas (vazia = pode criar) */
export function conferirRespostas(r: RespostasAssistente): string[] {
  const out: string[] = [];
  if (!FAMILIES[r.familia] || FAMILIES[r.familia]!.sys !== r.sistema) out.push('Escolha uma família do sistema escolhido.');
  if (!(r.peDireito >= 200 && r.peDireito <= 600)) out.push('Pé-direito entre 200 e 600 cm.');
  if (!(r.pavimentos >= 1 && r.pavimentos <= 3)) out.push('O programa trata de 1 a 3 pavimentos.');
  if (!(r.V0 >= 25 && r.V0 <= 55)) out.push('V₀ entre 25 e 55 m/s (isopletas da NBR 6123).');
  if (r.sigma != null && !(r.sigma >= 20 && r.sigma <= 2000)) out.push('Tensão admissível entre 20 e 2 000 kPa.');
  if (r.Padm != null && !(r.Padm > 0 && r.Padm <= 10000)) out.push('Capacidade da estaca entre 1 e 10 000 kN.');
  return out;
}

/** nomes dos pavimentos: Térreo, 1º pavimento… (ou Térreo e Pavimento tipo ×n) */
function pavimentos(r: RespostasAssistente, novoId: () => string): {id: string; name: string; repeat: number}[] {
  if (r.tipo && r.pavimentos > 1) return [{id: novoId(), name: 'Térreo', repeat: 1}, {id: novoId(), name: 'Pavimento tipo', repeat: r.pavimentos - 1}];
  return Array.from({length: r.pavimentos}, (_, i) => ({id: novoId(), name: i === 0 ? 'Térreo' : `${i}º pavimento`, repeat: 1}));
}

/** projeto novo a partir das respostas (já normalizado pelo migrate do motor) */
export function criarProjeto(r: RespostasAssistente, novoId: () => string, agora = new Date()): Record<string, unknown> & {floors: {id: string; name: string; repeat: number; base?: PlantaBase}[]} {
  const config = {...defaultConfig(r.familia), wallH: r.peDireito};
  const caa = AMBIENTES.find(a => a.id === r.ambiente)?.caa ?? 'II', C = CAA[caa]!;
  const fck = Math.max(CONC_DEF.fck, FCK_MIN[caa] ?? 25);
  const calc = {...defaultCalc(r.sistema), V0: r.V0, cat: VIZINHANCAS.find(v => v.id === r.vizinhanca)?.cat ?? 'IV', qUso: r.uso === 'escritorio' ? 2.5 : 1.5};
  const conc = {...CONC_DEF, fck, caa, grupo: r.uso === 'escritorio' ? 'com' : 'res', cLaje: Math.max(CONC_DEF.cLaje, C.cL), cViga: Math.max(CONC_DEF.cViga, C.cV)};
  const fund: Record<string, unknown> = {...FUND_DEF, fck, cob: Math.max(FUND_DEF.cob, C.cS)};
  if (r.fundacao !== 'depois') fund.tipo = r.fundacao;
  if (r.sigma != null) fund.sigma = r.sigma;
  const floors = pavimentos(r, novoId);
  const meta: Record<string, unknown> = {descricao: r.nome.trim() || 'Projeto novo', criado: agora.toISOString(), assistente: true};
  if (r.municipio.trim() && r.uf) meta.local = {municipio: r.municipio.trim(), uf: r.uf};
  const S = migrate({config, floors, calc, conc, fund, meta});
  if (r.Padm != null && Array.isArray(S.fund.estacas) && S.fund.estacas[0]) S.fund.estacas[0].Padm = r.Padm;
  if (r.base) S.floors[0].base = r.base;
  numerarPavimentos(S); // térreo 00X, superior 10X
  return S;
}

/** linhas do passo "Revisar": o que o assistente decidiu e de onde veio */
export function resumoAssistente(r: RespostasAssistente): [string, string][] {
  const caa = AMBIENTES.find(a => a.id === r.ambiente)?.caa ?? 'II', C = CAA[caa]!, viz = VIZINHANCAS.find(v => v.id === r.vizinhanca)!;
  const fck = Math.max(CONC_DEF.fck, FCK_MIN[caa] ?? 25);
  return [
    ['Sistema e família', `${r.sistema === 'ecologico' ? 'Tijolo ecológico' : 'Blocos estruturais'} · ${FAMILIES[r.familia]?.label ?? r.familia}`],
    ['Pavimentos', r.tipo && r.pavimentos > 1 ? `Térreo + pavimento tipo ×${r.pavimentos - 1}` : `${r.pavimentos}`],
    ['Pé-direito', `${fmt(r.peDireito)} cm`],
    ['Uso', r.uso === 'escritorio' ? 'Escritórios: sobrecarga 2,5 kN/m² (NBR 6120, Tabela 10)' : 'Residencial: sobrecarga 1,5 kN/m² (NBR 6120, Tabela 10)'],
    ['Agressividade', `Classe ${caa} (NBR 6118, Tabela 6.1) · C${fck} · cobrimentos lajes ${fmt(Math.max(CONC_DEF.cLaje, C.cL))}, vigas ${fmt(Math.max(CONC_DEF.cViga, C.cV))} e fundação ${fmt(Math.max(FUND_DEF.cob, C.cS))} cm`],
    ...(r.municipio.trim() && r.uf ? [['Local da obra', `${r.municipio.trim()}/${r.uf}`] as [string, string]] : []),
    ['Vento', `V₀ = ${fmt(r.V0)} m/s · categoria ${viz.cat} (${viz.nome.toLowerCase()}, NBR 6123)`],
    ['Fundação', r.fundacao === 'depois' ? 'Definir depois, no nível Fundação' : `${{estaca: 'Blocos sobre estacas', sapata: 'Sapatas', radier: 'Radier'}[r.fundacao]}${r.sigma != null ? ` · σ_adm ${fmt(r.sigma)} kPa` : ''}${r.Padm != null ? ` · estaca ${fmt(r.Padm)} kN` : ''}`],
    ['Planta base', r.base ? `${r.base.nome} · escala ${fmt(r.base.escala, 4)} cm por unidade` : 'Sem planta base']
  ];
}
