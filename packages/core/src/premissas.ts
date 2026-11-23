/**
 * Premissas do projeto: catálogo único dos parâmetros (configuração da paginação, cálculo da alvenaria,
 * concreto e fundações), com grupo, rótulo, unidade, faixa válida, norma de referência, valor padrão e se é
 * essencial. A página de Premissas da interface é montada a partir daqui (claude/ux-proposta.md, item 4).
 *
 * Os valores ficam onde o motor os lê (S.config, S.calc, S.conc, S.fund); este módulo só descreve, compara
 * com o padrão e altera numa cópia do projeto. Os padrões são os do motor 0.11.0 (defaultConfig, defaultCalc,
 * CONC_DEF, FUND_DEF), que dependem do sistema construtivo e da família.
 * Unidades conforme unidades.ts, exceto onde o motor guarda outra (σ_adm em kPa, k_v em kN/m³, como no protótipo).
 */
import {BARRA_CINTA_PADRAO, ESPERA_PADRAO_PHI} from './exportacao/modulacao';
import {FAIXAS, dentroDaFaixa} from './validacao';
import {fmt} from './unidades';
import {defaultConfig, FAMILIES, SYSTEMS} from './motor/paginacao';
import {paredeDoBloco} from './alvenaria/detalhamento';
import {RODADAS_PORTICO_PADRAO} from './alvenaria/portico';
import {defaultCalc, ARG, FBK_LIST} from './motor/alvenaria';
import {CONC_DEF} from './motor/concreto';
import {FUND_DEF} from './motor/fundacoes';
import {CAA, PSI} from './motor/norma';

export type Origem = 'config' | 'calc' | 'conc' | 'fund';
export type GrupoPremissa = 'sistema' | 'paredes' | 'regras' | 'cargas' | 'vento' | 'alvenaria' | 'analise' | 'concreto' | 'fundacoes' | 'solo' | 'normas';
export const GRUPOS: {id: GrupoPremissa; nome: string; descricao: string}[] = [
  {id: 'sistema', nome: 'Sistema construtivo', descricao: 'Sistema, família de blocos e peças usadas na paginação.'},
  {id: 'paredes', nome: 'Paredes e modulação', descricao: 'Dimensões dos blocos, juntas, pé-direito e regras de fiada.'},
  {id: 'regras', nome: 'Regras de execução', descricao: 'Cintas, pilaretes, grampos, coxins, escadas e graute automático.'},
  {id: 'cargas', nome: 'Cargas', descricao: 'Cargas padrão das lajes e pesos próprios (cada laje pode ter as suas).'},
  {id: 'vento', nome: 'Vento e desaprumo', descricao: 'Ações horizontais na alvenaria.'},
  {id: 'alvenaria', nome: 'Alvenaria', descricao: 'Materiais e hipóteses do dimensionamento da alvenaria.'},
  {id: 'analise', nome: 'Análise e pórticos', descricao: 'Distribuição das ações horizontais, grupos de paredes e rodadas do cálculo.'},
  {id: 'concreto', nome: 'Concreto armado', descricao: 'Lajes, vigas e vergas de concreto (critério conservador).'},
  {id: 'fundacoes', nome: 'Fundações', descricao: 'Concreto e padrões dos elementos de fundação e do gerador automático.'},
  {id: 'solo', nome: 'Solo', descricao: 'Dados da investigação geotécnica: o programa não calcula a capacidade do solo.'},
  {id: 'normas', nome: 'Normas e critérios', descricao: 'Critérios das revisões normativas. Desligar um critério reproduz o resultado da versão 0.11.0, para comparação.'}
];

type Valor = number | string | boolean | null;
/** projeto com as quatro origens de parâmetros (formato do arquivo) */
export interface ProjetoPremissas { config: Record<string, unknown>; calc: Record<string, unknown>; conc: Record<string, unknown>; fund: Record<string, unknown>; [k: string]: unknown; }

export interface Premissa {
  /** origem.chave */ id: string; origem: Origem; chave: string; grupo: GrupoPremissa;
  rotulo: string; unidade?: string; ajuda?: string; norma?: string;
  tipo: 'numero' | 'booleano' | 'opcoes' | 'texto';
  /** opções fixas ou dependentes do projeto (ex.: famílias do sistema) */
  opcoes?: [string, string][] | ((S: ProjetoPremissas) => [string, string][]);
  /** chave em FAIXAS (validacao.ts), quando difere da chave */
  faixa?: string;
  /** aceita vazio (null = calcular / não informado) */
  vazio?: boolean;
  essencial?: boolean;
  /** só aparece quando faz sentido (ex.: parâmetros do vento com o vento ligado) */
  quando?: (S: ProjetoPremissas) => boolean;
}

const eco = (S: ProjetoPremissas): boolean => S.config.system === 'ecologico';
const comVento = (S: ProjetoPremissas): boolean => S.calc.vento !== false;
const num = (id: string, grupo: GrupoPremissa, rotulo: string, extra: Partial<Premissa> = {}): Premissa => {
  const [origem, chave] = id.split('.') as [Origem, string];
  return {id, origem, chave, grupo, rotulo, tipo: 'numero', ...extra};
};
const bool = (id: string, grupo: GrupoPremissa, rotulo: string, extra: Partial<Premissa> = {}): Premissa => ({...num(id, grupo, rotulo, extra), tipo: 'booleano'});
const opc = (id: string, grupo: GrupoPremissa, rotulo: string, opcoes: Premissa['opcoes'], extra: Partial<Premissa> = {}): Premissa => ({...num(id, grupo, rotulo, extra), tipo: 'opcoes', opcoes});

export const PREMISSAS: Premissa[] = [
  // sistema
  opc('config.system', 'sistema', 'Sistema construtivo', Object.entries(SYSTEMS).map(([k, v]) => [k, v.label]), {essencial: true,
    ajuda: 'Trocar o sistema reinicia a configuração da paginação com os padrões dele (mantém o pé-direito).',
    norma: 'NBR 16868-1 (blocos estruturais); NBR 8491 (tijolo de solo-cimento, sem função estrutural)'}),
  opc('config.family', 'sistema', 'Família de blocos', S => [...Object.entries(FAMILIES).filter(([, F]) => F.sys === (S.config.system ?? 'bloco')).map(([k, F]) => [k, F.label] as [string, string]), ['custom', 'Personalizada']],
    {essencial: true, ajuda: 'Define as peças, a malha e as dimensões padrão do bloco.'}),
  // paredes e modulação
  num('config.t', 'paredes', 'Espessura padrão das paredes', {unidade: 'cm', norma: 'NBR 16868-1 (espessura efetiva)'}),
  num('config.bh', 'paredes', 'Altura do bloco', {unidade: 'cm'}),
  num('config.joint', 'paredes', 'Junta de argamassa', {unidade: 'cm', norma: 'NBR 16868-2 (juntas de 1 cm)'}),
  num('config.wallH', 'paredes', 'Pé-direito / respaldo padrão sem laje', {unidade: 'cm', essencial: true, ajuda: 'Face inferior das lajes novas; arredondado à altura de fiada na paginação.'}),
  num('config.grid', 'paredes', 'Malha do desenho', {unidade: 'cm', ajuda: 'Passo do encaixe do cursor na planta.'}),
  num('config.apoio', 'paredes', 'Apoio de verga e contraverga', {unidade: 'cm', ajuda: 'Comprimento além de cada lado do vão.'}),
  num('config.folgaVed', 'paredes', 'Folga mínima vedação × laje', {unidade: 'cm', ajuda: 'Espaço para o encunhamento das vedações.'}),
  bool('config.respaldo', 'paredes', 'Cinta de respaldo na última fiada (bloco J / canaleta U)', {essencial: true}),
  bool('config.flip', 'paredes', 'Inverter amarração (1ª fiada passa nas verticais)'),
  // regras
  bool('config.respaldoL', 'regras', 'Bloco J na última fiada do perímetro (senão, canaleta U)'),
  bool('config.cintasCorridas', 'regras', 'Cintas corridas nas alturas de verga e contraverga'),
  num('config.paredeBloco', 'regras', 'Espessura das paredes do bloco', {unidade: 'cm', ajuda: 'Do fabricante. Entra no cobrimento de 15 mm no graute e no espaço útil para as barras (NBR 16868-1, 12.1 e 12.5). Padrão: o da família, ou 2,5 cm (mínimo dos blocos de concreto classe A, NBR 6136).'}),
  bool('config.curadoVapor', 'regras', 'Blocos de concreto curados a vapor', {ajuda: 'Sem cura a vapor, a NBR 16868-1 (Tabela 10, notas 2 e 3) reduz em 20 % (sem abertura) ou 30 % (com abertura) o espaçamento entre juntas de controle.'}),
  num('config.canalCada', 'regras', 'Canaleta (cinta) a cada X fiadas nas paredes estruturais', {unidade: 'fiadas', ajuda: '0 = não usar.'}),
  num('config.pilMax', 'regras', 'Espaçamento máximo entre pilaretes', {unidade: 'cm', ajuda: '0 = livre. Tijolo ecológico: 100 cm em casa térrea e 80 cm em casa de dois pavimentos (manual de referência, 6.6).'}),
  num('config.grampoEsp', 'regras', 'Grampos nos encontros a cada', {unidade: 'cm', ajuda: '0 = não usar.'}),
  num('config.pilEncontro', 'regras', 'Pilaretes mínimos por canto ou encontro', {ajuda: 'Tijolo ecológico: 2 (manual de referência, 6.6). 0 ou 1 = só o do encontro.', quando: eco}),
  num('config.vergaVao2', 'regras', 'Verga com 2 fiadas acima do vão de', {unidade: 'cm', ajuda: 'Quando a abertura não tem número de fiadas escolhido. Tijolo ecológico: 100 cm (manual de referência, 6.8). 0 = sempre 1 fiada.', quando: eco}),
  num('config.cola', 'regras', 'Consumo de cola PVA', {unidade: 'kg/m²', ajuda: '0 = assentamento com argamassa.'}),
  num('config.apoioViga', 'regras', 'Embutimento de viga colinear', {unidade: 'cm'}),
  num('config.coximL', 'regras', 'Comprimento do coxim sob vigas', {unidade: 'cm'}),
  num('config.coximF', 'regras', 'Fiadas de coxim', {unidade: 'fiadas'}),
  num('config.espelho', 'regras', 'Espelho alvo da escada', {unidade: 'cm', norma: 'Fórmula de Blondel: 63 ≤ 2e + p ≤ 64 cm'}),
  {id: 'config.barra', origem: 'config', chave: 'barra', grupo: 'regras', rotulo: 'Armadura padrão dos pontos de graute', tipo: 'texto', essencial: true, ajuda: 'Ex.: 1Ø10, 1Ø12,5.'},
  {id: 'config.barraCinta', origem: 'config', chave: 'barraCinta', grupo: 'regras', rotulo: 'Armadura das cintas de canaleta', tipo: 'texto', ajuda: 'Barra corrida nas canaletas de respaldo e nas cintas (ex.: 1Ø10), ancorada nas paredes que chegam com a espera abaixo. Vergas e contravergas usam a armadura dimensionada.', norma: 'Padrão do escritório, a confirmar pelo revisor'},
  num('config.esperaPhi', 'regras', 'Espera das barras verticais para o pavimento de cima', {unidade: 'φ', ajuda: 'Comprimento de traspasse no graute, em diâmetros da barra (55φ: Ø10 → 55 cm). Só entra no detalhamento e no quadro de ferros.', norma: 'NBR 16868-1 (emendas por traspasse); padrão do escritório, a confirmar pelo revisor'}),
  bool('config.autoGraute', 'regras', 'Graute automático em cantos, encontros, bordas de vãos e pontas', {essencial: true}),
  // cargas
  num('calc.gRev', 'cargas', 'Revestimento e piso (padrão das lajes)', {unidade: 'kN/m²', essencial: true, norma: 'NBR 6120:2019'}),
  num('calc.qUso', 'cargas', 'Sobrecarga de uso (padrão das lajes)', {unidade: 'kN/m²', essencial: true, norma: 'NBR 6120:2019, Tabela 10'}),
  num('calc.qEscada', 'cargas', 'Sobrecarga de escada', {unidade: 'kN/m²', norma: 'NBR 6120:2019, Tabela 10'}),
  num('calc.pPar', 'cargas', 'Peso da parede com revestimento', {unidade: 'kN/m²', essencial: true, norma: 'NBR 6120:2019'}),
  num('calc.gConc', 'cargas', 'Peso específico do concreto armado', {unidade: 'kN/m³', norma: 'NBR 6120:2019, Tabela 1'}),
  num('calc.gGraute', 'cargas', 'Peso específico do graute', {unidade: 'kN/m³'}),
  // vento
  bool('calc.vento', 'vento', 'Considerar o vento', {essencial: true, norma: 'NBR 6123'}),
  num('calc.V0', 'vento', 'Velocidade básica V₀', {unidade: 'm/s', essencial: true, norma: 'NBR 6123, isopletas', quando: comVento}),
  num('calc.S1', 'vento', 'Fator topográfico S₁', {norma: 'NBR 6123, item 5.2', quando: comVento}),
  opc('calc.cat', 'vento', 'Categoria de rugosidade (S₂)', ['I', 'II', 'III', 'IV', 'V'].map(c => [c, `Categoria ${c}`] as [string, string]), {essencial: true, norma: 'NBR 6123, item 5.3', quando: comVento}),
  opc('calc.classe', 'vento', 'Classe da edificação (S₂)', [['A', 'Classe A (até 20 m)'], ['B', 'Classe B (20 a 50 m)'], ['C', 'Classe C (acima de 50 m)']], {norma: 'NBR 6123, item 5.3', quando: comVento}),
  num('calc.S3', 'vento', 'Fator estatístico S₃', {norma: 'NBR 6123:2023, Tabela 4', quando: comVento}),
  num('calc.Ca', 'vento', 'Coeficiente de arrasto Cₐ', {norma: 'NBR 6123:2023, 6.1.2', quando: comVento}),
  num('calc.cp', 'vento', 'Coeficiente de pressão na parede', {norma: 'NBR 6123', quando: comVento}),
  bool('calc.desaprumo', 'vento', 'Desaprumo θ = 1/(100√H)', {norma: 'NBR 16868-1 (imperfeições geométricas)'}),
  // alvenaria
  bool('calc.vizinhancaVento', 'vento', 'Efeitos de vizinhança no vento (excentricidade)', {ajuda: 'Excentricidade da força do vento em cada nível, para a torção em planta: 0,075 da dimensão perpendicular ao vento, ou 0,15 com efeitos de vizinhança.', norma: 'NBR 6123:2023, 6.1.4'}),
  num('calc.rodadasPorticoMax', 'analise', 'Rodadas máximas do pórtico equivalente', {ajuda: 'A primeira rodada usa a mesma rigidez em todas as paredes; as seguintes, a rigidez de cada trecho pelo bloco e graute escolhidos. Se o graute ainda mudar na última rodada, o programa avisa. Padrão: 3.', quando: S => S.calc.porticos !== false}),
  bool('calc.pesoGraute', 'cargas', 'Somar o peso do graute ao das paredes', {norma: 'NBR 6120:2019, Tabela 2 (pesos sem preenchimento de vazios)', ajuda: 'Furos e canaletas grauteados da modulação e, por rodadas do cálculo, o grauteamento dos trechos para compressão, com o peso específico do graute.', quando: S => S.config.system !== 'ecologico'}),
  bool('calc.aberturasPequenas', 'analise', 'Desconsiderar aberturas pequenas na interação dos grupos', {norma: 'NBR 16868-1, 9.6', ajuda: 'Abertura com maior dimensão até 61 cm e menor que 1/4 da altura e do comprimento da parede, a 60 cm ou mais das pontas: as paredes dos dois lados ficam no mesmo grupo.', quando: S => S.calc.grupos !== false}),
  num('calc.taxaInteracao', 'analise', 'Taxa de interação entre grupos (0 a 1)', {ajuda: 'Fração da diferença de carga por metro entre grupos ligados por aberturas que é uniformizada em cada pavimento (Bastos 11.4.3). 0 = grupos isolados. Exige experiência do projetista.', quando: S => S.calc.grupos !== false}),
  opc('calc.tipoEdificacao', 'alvenaria', 'Tipo da edificação (coeficientes de ponderação)', [['auto', 'Automático (tipo 1 com carga acidental acima de 5 kN/m²)'], ['2', 'Tipo 2: γ_g = γ_q = 1,40'], ['1', 'Tipo 1: γ_g = 1,35 e γ_q = 1,50']], {norma: 'NBR 16868-1, Tabela 7'}),
  opc('calc.fbkMin', 'alvenaria', 'f_bk mínimo do bloco', FBK_LIST.map(f => [String(f), `${fmt(f)} MPa`] as [string, string]), {essencial: true, norma: 'NBR 16868-1; NBR 6136 (bloco de concreto)', quando: S => !eco(S)}),
  num('calc.fpkEco', 'alvenaria', 'f_pk do prisma (ensaio)', {unidade: 'MPa', essencial: true, ajuda: 'Tijolo de solo-cimento: resistência de prisma obtida em ensaio.', quando: eco}),
  opc('calc.arg', 'alvenaria', 'Faixa da argamassa (f_vk, f_tk)', [['auto', 'Automática, pela f_a especificada'], ...ARG.map((a, i) => [String(i), a.lab] as [string, string])], {norma: 'NBR 16868-1, Tabelas de f_vk e f_tk'}),
  bool('calc.argLateral', 'alvenaria', 'Argamassa só em cordões laterais (−20% na resistência)'),
  bool('calc.grautComp', 'alvenaria', 'Permitir graute para aumentar a resistência à compressão'),
  num('calc.aliq', 'alvenaria', 'Área líquida / área bruta do bloco'),
  opc('calc.armPref', 'alvenaria', 'Armadura de vergas', [['barras', 'Barras CA-50 em canaleta'], ['trelica', 'Treliça plana CA-60 na junta']]),
  num('calc.vergaMax', 'alvenaria', 'Máximo de fiadas de verga', {unidade: 'fiadas'}),
  num('calc.cob', 'alvenaria', 'Cobrimento + Ø/2 na alvenaria armada', {unidade: 'cm'}),
  bool('calc.grupos', 'analise', 'Homogeneizar cargas em grupos de paredes'),
  bool('calc.arco', 'alvenaria', 'Efeito arco nas vergas (triângulo a 60°)', {ajuda: 'Hipótese fora da norma (opcional).'}),
  opc('calc.contraMode', 'alvenaria', 'Contraverga', [['minima', 'Armadura mínima construtiva'], ['invertida', 'Carga invertida (reação da parede)']], {ajuda: 'Hipótese fora da norma (opcional).'}),
  // concreto
  // análise (as chaves de critério ficam ligadas quando ausentes: só false desliga, ver ParamCalc)
  bool('calc.porticos', 'analise', 'Pórtico equivalente nas paredes com aberturas', {norma: 'NBR 16868-1', ajuda: 'Lintéis e vergas acoplam os trechos de parede na distribuição do vento; desligado, cada trecho recebe pela rigidez isolada.'}),
  bool('calc.gruposNbr', 'analise', 'Grupos de paredes pela amarração das fiadas', {norma: 'NBR 16868-1, 9.6', ajuda: 'Encontro só une grupos com ao menos 50 % das fiadas amarradas; interface verificada ao cisalhamento.'}),
  // normas e critérios: chaves de equivalência com a 0.11.0
  bool('conc.nbr2026', 'normas', 'Critérios da NBR 6118:2026 e da NBR 6122:2022', {essencial: true, ajuda: 'ℓ_b ≥ 25φ, lajes nervuradas e treliçadas, blocos sobre estacas (22.7), dimensão mínima de 60 cm, lastro, armadura de ligação das estacas e radier com σ_máx ≤ σ_adm.'}),
  bool('calc.s2Nbr2023', 'normas', 'Fator S₂ pela NBR 6123:2023', {norma: 'NBR 6123:2023, Tabela 3 e 5.3.3', ajuda: 'Altura mínima de 5 m (10 m na categoria V).'}),
  bool('calc.combinacoesNbr', 'normas', 'Combinações últimas da NBR 16868-1', {norma: 'NBR 16868-1, 8.9.8, Tabelas 6 e 7', ajuda: 'Coeficientes pelo tipo da edificação e ψ₀ pelo uso; vento como ação principal e secundária.'}),
  bool('calc.cisalhamentoArmado', 'normas', 'Cisalhamento armado', {norma: 'NBR 16868-1, 11.4.3'}),
  bool('calc.flexoArmada', 'normas', 'Flexocompressão armada', {norma: 'NBR 16868-1:2020', ajuda: 'K·R, f_s = 0,5·f_yd, 2ª ordem e armadura mínima de parede armada.'}),
  bool('calc.abasContraventamento', 'normas', 'Abas no contraventamento', {norma: 'NBR 16868-1, 10.1.3'}),
  bool('calc.concentradaNbr', 'normas', 'Cargas concentradas e coxins', {norma: 'NBR 16868-1, 11.2.4'}),
  bool('calc.alturaEfetivaLateral', 'normas', 'Altura efetiva com travamento lateral', {norma: 'NBR 16868-1, 9.4.1 b'}),
  bool('calc.esbeltezArmada', 'normas', 'Esbeltez até 30 no trecho armado', {norma: 'NBR 16868-1; Bastos, Tabela 20', ajuda: 'λ ≤ 24 na alvenaria não armada; 30 na armada. Entre 24 e 30 sem armadura de cálculo, o trecho recebe a mínima do 12.2. Desligado, 24 em toda parede.'}),
  bool('calc.vigasParede', 'normas', 'Vergas altas como vigas-parede', {norma: 'NBR 16868-1, 11.3.6'}),
  bool('calc.avisosConstrutivos', 'normas', 'Avisos de disposições construtivas', {norma: 'NBR 16868-1, seção 12', ajuda: 'Juntas de controle e de dilatação e detalhamento.'}),
  num('conc.fck', 'concreto', 'f_ck do concreto', {unidade: 'MPa', essencial: true, norma: 'NBR 6118, item 8.2', ajuda: 'Vale também para as fundações, a não ser que elas tenham outra classe.'}),
  num('conc.fyk', 'concreto', 'f_yk do aço (CA-50)', {unidade: 'MPa', norma: 'NBR 6118, item 8.3'}),
  opc('conc.caa', 'concreto', 'Classe de agressividade ambiental', Object.entries(CAA).map(([k, v]) => [k, v.nome] as [string, string]), {essencial: true, norma: 'NBR 6118, Tabela 6.1'}),
  opc('conc.grupo', 'concreto', 'Uso predominante (fatores ψ)', Object.entries(PSI).map(([k, v]) => [k, `${v.nome.split(' (')[0]} · ψ₁ ${fmt(v.p1)} · ψ₂ ${fmt(v.p2)}`] as [string, string]), {essencial: true, norma: 'NBR 6118, Tabela 11.2'}),
  num('conc.cLaje', 'concreto', 'Cobrimento das lajes', {unidade: 'cm', essencial: true, norma: 'NBR 6118, Tabela 7.2'}),
  num('conc.cViga', 'concreto', 'Cobrimento das vigas', {unidade: 'cm', essencial: true, norma: 'NBR 6118, Tabela 7.2'}),
  num('conc.alphaF', 'concreto', 'α_f (flecha diferida, Δξ)', {norma: 'NBR 6118, item 17.3.2.1.2'}),
  bool('conc.contMacica', 'concreto', 'Continuidade (engaste) entre painéis de lajes maciças e pré-lajes'),
  // fundações
  num('fund.fck', 'fundacoes', 'f_ck das fundações', {unidade: 'MPa', norma: 'NBR 6118, item 8.2; NBR 6122'}),
  num('fund.cob', 'fundacoes', 'Cobrimento das fundações', {unidade: 'cm', essencial: true, norma: 'NBR 6118, Tabela 7.2 (elementos em contato com o solo)'}),
  num('fund.bB', 'fundacoes', 'Baldrame: largura padrão', {unidade: 'cm'}),
  num('fund.hB', 'fundacoes', 'Baldrame: altura padrão', {unidade: 'cm'}),
  num('fund.sapHmin', 'fundacoes', 'Sapata: altura mínima', {unidade: 'cm'}),
  num('fund.radH', 'fundacoes', 'Radier: espessura padrão', {unidade: 'cm'}),
  num('fund.radBb', 'fundacoes', 'Radier: largura da viga de borda', {unidade: 'cm'}),
  num('fund.radHb', 'fundacoes', 'Radier: altura da viga de borda', {unidade: 'cm'}),
  num('fund.radBal', 'fundacoes', 'Radier: balanço além das paredes (gerador)', {unidade: 'cm'}),
  num('fund.estSmax', 'fundacoes', 'Gerador: espaçamento máximo de estacas', {unidade: 'cm'}),
  num('fund.sapSmax', 'fundacoes', 'Gerador: espaçamento máximo de sapatas', {unidade: 'cm'}),
  // solo
  num('fund.sigma', 'solo', 'Tensão admissível do solo (sapatas e radier)', {unidade: 'kPa', essencial: true, norma: 'NBR 6122 (dado da investigação geotécnica)'}),
  num('fund.Es', 'solo', 'Módulo de deformabilidade E_s', {unidade: 'MPa', vazio: true, ajuda: 'Necessário para os recalques das sapatas e o radier em base elástica.'}),
  num('fund.nu', 'solo', 'Coeficiente de Poisson ν'),
  num('fund.kv', 'solo', 'Coeficiente de reação vertical k_v', {unidade: 'kN/m³', vazio: true, ajuda: 'Opcional: sobrepõe o valor calculado por E_s.'}),
  num('fund.wlim', 'solo', 'Recalque máximo admissível', {unidade: 'mm'}),
  num('fund.blim', 'solo', 'Distorção angular limite 1/…', {norma: 'NBR 6122'})
];
export const premissa = (id: string): Premissa | undefined => PREMISSAS.find(p => p.id === id);

/** opções da premissa para este projeto */
export const opcoesDe = (S: ProjetoPremissas, p: Premissa): [string, string][] => typeof p.opcoes === 'function' ? p.opcoes(S) : p.opcoes ?? [];
/** valor atual no projeto (com o padrão do motor quando a chave ainda não existe) */
export function valorDe(S: ProjetoPremissas, p: Premissa): Valor {
  const v = (S[p.origem] as Record<string, unknown> | undefined)?.[p.chave];
  return v === undefined ? padraoDe(S, p) : v as Valor;
}
/**
 * Valor padrão para este projeto: o que o motor usaria num projeto novo com o mesmo sistema e família
 * (defaultConfig da família, defaultCalc do sistema, CONC_DEF, FUND_DEF).
 * O f_ck das fundações tem como padrão o do concreto do projeto (uma classe só, item 4 da proposta).
 */
export function padraoDe(S: ProjetoPremissas, p: Premissa): Valor {
  const sys = String(S.config.system ?? 'bloco'), fam = String(S.config.family ?? '');
  if (p.origem === 'config') {
    if (p.chave === 'family') return Object.keys(FAMILIES).find(k => FAMILIES[k]!.sys === sys) ?? '29';
    if (p.chave === 'esperaPhi') return ESPERA_PADRAO_PHI;
    if (p.chave === 'barraCinta') return BARRA_CINTA_PADRAO;
    if (p.chave === 'paredeBloco') return paredeDoBloco({}, FAMILIES[fam]);
    const base = defaultConfig(FAMILIES[fam] ? fam : sys === 'ecologico' ? 'e125' : '29') as unknown as Record<string, Valor>;
    return base[p.chave] ?? null;
  }
  if (p.chave === 'tipoEdificacao') return 'auto';
  if (p.chave === 'vizinhancaVento') return false;
  if (p.chave === 'rodadasPorticoMax') return RODADAS_PORTICO_PADRAO;
  if (p.chave === 'aberturasPequenas') return true;
  if (p.chave === 'pesoGraute') return true;
  if (p.chave === 'taxaInteracao') return 0;
  if (CHAVES_LIGADAS.has(p.chave)) return true;
  if (p.origem === 'calc') return (defaultCalc(sys) as unknown as Record<string, Valor>)[p.chave] ?? null;
  if (p.origem === 'conc') return (CONC_DEF as unknown as Record<string, Valor>)[p.chave] ?? null;
  if (p.chave === 'fck') return valorDe(S, premissa('conc.fck')!);
  return (FUND_DEF as unknown as Record<string, Valor>)[p.chave] ?? null;
}
/** chaves de critério que o motor considera ligadas quando ausentes (só false desliga) */
const CHAVES_LIGADAS = new Set(['porticos', 'gruposNbr', 'nbr2026', 's2Nbr2023', 'combinacoesNbr', 'cisalhamentoArmado', 'flexoArmada', 'abasContraventamento', 'concentradaNbr', 'alturaEfetivaLateral', 'esbeltezArmada', 'vigasParede', 'avisosConstrutivos']);
const iguais = (a: Valor, b: Valor): boolean => (typeof a === 'number' && typeof b === 'number' ? Math.abs(a - b) < 1e-9 : String(a ?? '') === String(b ?? ''));
/** a premissa está diferente do padrão do projeto */
export const alterada = (S: ProjetoPremissas, p: Premissa): boolean => !iguais(valorDe(S, p), padraoDe(S, p));
/** premissas que fazem sentido neste projeto */
export const visiveis = (S: ProjetoPremissas): Premissa[] => PREMISSAS.filter(p => !p.quando || p.quando(S));

/** confere um valor antes de gravar: null = válido; senão, a mensagem */
export function validar(S: ProjetoPremissas, p: Premissa, v: Valor): string | null {
  if (v === null || v === '') return p.vazio || p.tipo === 'texto' ? null : 'Informe um valor';
  if (p.tipo === 'opcoes') return opcoesDe(S, p).some(([k]) => k === String(v)) ? null : 'Opção inválida';
  if (p.tipo === 'numero') {
    if (typeof v !== 'number' || !Number.isFinite(v)) return 'Número inválido';
    const k = p.faixa ?? p.chave, r = FAIXAS[k];
    if (r && !dentroDaFaixa(k, v)) return `Fora da faixa ${fmt(r[0])} a ${fmt(r[1])}`;
    if (v < 0) return 'Não pode ser negativo';
  }
  return null;
}

/**
 * Avisos de coerência com a norma (não impedem gravar): cobrimentos abaixo do mínimo da classe de agressividade
 * (NBR 6118, Tabela 7.2, com Δc = 10 mm); f_ck abaixo do mínimo da classe (Tabela 7.1: C20, C25, C30, C40).
 */
export function avisoDe(S: ProjetoPremissas, p: Premissa): string | null {
  const caa = String(valorDe(S, premissa('conc.caa')!) ?? 'II'), C = CAA[caa] ?? CAA.II!;
  const v = valorDe(S, p);
  if (typeof v !== 'number') return null;
  const minimo = (m: number, oque: string) => (v < m - 1e-9 ? `Abaixo do mínimo da classe ${caa} para ${oque} (${fmt(m)} cm, NBR 6118, Tabela 7.2)` : null);
  if (p.id === 'conc.cLaje') return minimo(C.cL, 'lajes');
  if (p.id === 'conc.cViga') return minimo(C.cV, 'vigas');
  if (p.id === 'fund.cob') return minimo(C.cS, 'elementos em contato com o solo');
  if (p.id === 'conc.fck' || p.id === 'fund.fck') {
    const fckMin = ({I: 20, II: 25, III: 30, IV: 40} as Record<string, number>)[caa] ?? 25;
    return v < fckMin ? `Abaixo do f_ck mínimo da classe ${caa} (C${fckMin}, NBR 6118, Tabela 7.1)` : null;
  }
  return null;
}

/**
 * Grava uma premissa numa cópia do projeto. Regras de ligação:
 * - sistema: reinicia a configuração da paginação com os padrões do sistema (mantém o pé-direito), como o protótipo;
 * - família: troca peças, malha e dimensões do bloco pelas da família (mantém o resto);
 * - f_ck do concreto: as fundações acompanham enquanto estiverem com a mesma classe.
 */
export function definirPremissa<P extends ProjetoPremissas>(S: P, id: string, v: Valor): P {
  const p = premissa(id); if (!p) return S;
  const N = JSON.parse(JSON.stringify(S)) as P;
  const alvo = (N[p.origem] ?? ((N as Record<string, unknown>)[p.origem] = {})) as Record<string, unknown>;
  if (id === 'config.system') {
    const fam = Object.keys(FAMILIES).find(k => FAMILIES[k]!.sys === v) ?? '29';
    (N as Record<string, unknown>).config = {...defaultConfig(fam), wallH: S.config.wallH};
    return N;
  }
  if (id === 'config.family' && v !== 'custom' && FAMILIES[String(v)]) {
    const d = defaultConfig(String(v)), F = FAMILIES[String(v)]!;
    Object.assign(alvo, {family: v, grid: F.grid, blocks: d.blocks, lines: d.lines, alt9: d.alt9, jotas: d.jotas, t: d.t, bh: d.bh, joint: d.joint});
    return N;
  }
  if (id === 'conc.fck' && iguais(valorDe(S, premissa('fund.fck')!), valorDe(S, p))) N.fund.fck = v;
  // opções numéricas ficam como número no arquivo (f_bk; a faixa da argamassa guarda o índice ou 'auto')
  alvo[p.chave] = p.tipo === 'opcoes' && (typeof padraoDe(S, p) === 'number' || (p.chave === 'arg' && v !== 'auto')) ? Number(v) : v;
  return N;
}
/** volta ao padrão do projeto */
export const restaurarPremissa = <P extends ProjetoPremissas>(S: P, id: string): P => {
  const p = premissa(id); return p ? definirPremissa(S, id, padraoDe(S, p)) : S;
};

/** busca sem acentos no rótulo, na ajuda, na norma, na unidade e no nome do grupo */
export function buscarPremissas(lista: Premissa[], termo: string): Premissa[] {
  const sem = (t: string) => t.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  const q = sem(termo.trim()); if (!q) return lista;
  const grupo = (p: Premissa) => GRUPOS.find(g => g.id === p.grupo)?.nome;
  return lista.filter(p => sem([p.rotulo, p.ajuda, p.norma, p.unidade, p.chave, grupo(p)].filter(Boolean).join(' ')).includes(q));
}

/**
 * Peças em uso no projeto (Premissas → Sistema construtivo): liga ou desliga uma peça da família, na linha principal
 * (espessura null) ou numa linha por espessura (ex.: '14', '9'). A paginação só usa as peças ativas
 * (`active`), como no protótipo. Altera uma cópia do projeto.
 */
export function ativarPeca<P extends ProjetoPremissas>(S: P, espessura: string | null, nome: string, ativo: boolean): P {
  const N = JSON.parse(JSON.stringify(S)) as P;
  const lista: {name: string; active?: boolean}[] | undefined = espessura == null ? (N.config as any).blocks : (N.config as any).lines?.[espessura];
  const b = lista?.find(x => x.name === nome);
  if (b) b.active = ativo;
  return N;
}
/**
 * Avisos da escolha de peças: a linha sem nenhum bloco inteiro ativo não modula (o motor cai em meios, especiais ou
 * graute); sem nenhuma peça ativa a paginação para (erro "Nenhum bloco ativo").
 */
export function avisosPecas(config: {blocks?: {name: string; kind: string; active?: boolean}[]; lines?: Record<string, {name: string; kind: string; active?: boolean}[]> | null; t?: number}): string[] {
  const out: string[] = [];
  const conferir = (rot: string, bs: {kind: string; active?: boolean}[] | undefined, princ: boolean) => {
    const at = (bs ?? []).filter(b => (princ ? b.active : b.active !== false));
    if (!at.length) out.push(`${rot}: nenhuma peça ativa${princ ? ' — a paginação não roda' : ' — usa as peças da linha principal'}`);
    else if (!at.some(b => b.kind === 'inteiro')) out.push(`${rot}: nenhum bloco inteiro ativo — a modulação cai em meios blocos, especiais ou graute`);
  };
  conferir(`Linha ${fmt(config.t ?? 14)} (principal)`, config.blocks, true);
  for (const [t, bs] of Object.entries(config.lines ?? {})) if (Math.abs(+t - (config.t ?? 14)) > 0.01) conferir(`Linha ${fmt(+t)}`, bs, false);
  return out;
}
