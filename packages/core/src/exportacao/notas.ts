/**
 * Notas de projeto e tabelas da coluna lateral das pranchas (padrão do escritório): notas geradas dos dados do
 * projeto (materiais, classe de agressividade, cobrimentos, normas seguidas pelo programa), tabela de pinos de
 * dobramento e legenda dos blocos.
 *
 * As notas só afirmam o que o programa verifica. Requisitos de durabilidade: NBR 6118, Tabela 7.1 (a/c e classe) e
 * NBR 12655, Tabela 2 (consumo de cimento); cobrimentos: NBR 6118, Tabela 7.2 (valores adotados no projeto).
 */
import {fmt} from '../unidades';
import {DURABILIDADE, pinoDobramento, type ClasseAgressividade} from '../norma/nbr6118';
import type {Cor} from './desenho';
import {CORES} from './desenho';
import type {ParamConc} from '../motor/concreto';

const mm = (cm: number) => fmt(cm * 10, 0);

/** níveis da alvenaria com a especificação adotada (resultado de calcStructure) */
interface NivelEspec { name: string; spec?: {fbk?: number; fa?: number; fgk?: number} }

/**
 * Notas de projeto, na ordem: concreto, graute, blocos e argamassa, normas, agressividade e cobrimentos, aço,
 * base do radier (quando há) e as notas adicionais do modelo de exportação.
 */
export function notasDeProjeto(S: {config: {system?: string}; calc?: {armPref?: string; cob?: number}; conc?: Partial<ParamConc> & {nbr2026?: unknown}; fund?: {cob?: number; tipo?: string; fck?: number; els?: {radiers?: unknown[]; blocos?: unknown[]; sapatas?: unknown[]; baldrames?: unknown[]} | null}}, alv: {levels?: NivelEspec[]} | null, adicionais = ''): string[] {
  const conc = S.conc ?? {}, fund = S.fund ?? {}, caa = (conc.caa ?? 'II') as ClasseAgressividade, D = DURABILIDADE[caa] ?? DURABILIDADE.II;
  const out: string[] = [];
  out.push(`O concreto deve ter resistência característica à compressão (f_ck) mínima de ${fmt(conc.fck ?? 25)} MPa (C${fmt(conc.fck ?? 25)}), relação água/cimento máxima de ${fmt(D.ac)} e consumo mínimo de cimento de ${D.consumo} kg/m³ (classe de agressividade ${caa}: NBR 6118, Tabela 7.1, e NBR 12655).`
    + (fund.fck && fund.fck !== conc.fck ? ` Nas fundações, f_ck mínimo de ${fmt(fund.fck)} MPa.` : ''));
  const niveis = (alv?.levels ?? []).filter(n => n.spec);
  const fgk = Math.max(0, ...niveis.map(n => n.spec!.fgk ?? 0));
  if (fgk > 0) out.push(`Para o grauteamento, usar graute com resistência característica (f_gk) mínima de ${fmt(fgk)} MPa, com os furos limpos e a armadura posicionada antes do lançamento.`);
  if (niveis.length) {
    const tipo = S.config?.system === 'ceramico' ? 'blocos cerâmicos estruturais' : 'blocos de concreto estruturais (NBR 6136)';
    const porNivel = niveis.map(n => `${n.name}: f_bk ≥ ${fmt(n.spec!.fbk ?? 0)} MPa${n.spec!.fa ? `, argamassa f_a ≥ ${fmt(n.spec!.fa)} MPa` : ''}`);
    const iguais = new Set(porNivel.map(s => s.split(': ')[1])).size === 1;
    out.push(`A alvenaria deve ser executada com ${tipo}, resistência característica à compressão na área bruta ${iguais ? porNivel[0]!.split(': ')[1] : `por pavimento — ${porNivel.join('; ')}`}. Materiais e execução conforme a NBR 16868-2.`);
  }
  if (niveis.length) {
    // NBR 16868-1, 10.2.1: cortes previstos no projeto e condutores de fluidos fora das paredes estruturais
    out.push('Não fazer cortes nem rasgos nas paredes estruturais além dos previstos neste projeto, e não embutir tubulações de fluidos nessas paredes, exceto quando a manutenção não exigir corte (NBR 16868-1, 10.2.1).');
    // NBR 16868-1, 12.1 e 12.4: armadura nas juntas de assentamento (treliças das vergas e contravergas)
    if (S.calc?.armPref === 'trelica') out.push(`As treliças nas juntas de assentamento devem ter diâmetro até 6,3 mm e proteção contra corrosão (galvanização, aço inoxidável ou equivalente)${(S.conc?.caa ?? 'II') === 'I' ? '; em classe de agressividade I, admite-se aço convencional totalmente envolvido pela argamassa, com cobrimento mínimo de 15 mm da face externa' : ''} (NBR 16868-1, 12.1 e 12.4).`);
  }
  const normas = ['NBR 16868-1 (alvenaria estrutural: projeto)', 'NBR 6118:2026 (estruturas de concreto)', 'NBR 6120:2019 (ações)', 'NBR 8681:2003 (ações e segurança)', 'NBR 6123:2023 (vento)'];
  const n22 = S.conc?.nbr2026 !== false;
  if (fund.tipo && fund.tipo !== 'nenhuma') normas.push(n22 ? 'NBR 6122:2022 (fundações)' : 'NBR 6122:2019 (fundações)');
  out.push(`O dimensionamento e o detalhamento seguem as normas da ABNT: ${normas.join(', ')}.`);
  out.push(`Classe de agressividade ambiental ${caa} (NBR 6118, Tabela 6.1). Cobrimentos nominais adotados: ${mm(fund.cob ?? 3)} mm na fundação, ${mm(conc.cViga ?? 3)} mm em vigas e pilares e ${mm(conc.cLaje ?? 2.5)} mm em lajes e escadas.`);
  out.push('Aço CA-50 (barras) e CA-60 (fios). As barras devem ser armazenadas em local limpo, afastadas do solo e protegidas da chuva. Corte e dobra conforme os detalhes, sem emendas além das indicadas e com os pinos de dobramento da tabela.');
  if ((fund.els?.radiers ?? []).length || fund.tipo === 'radier')
    out.push('Base do radier: remover a camada vegetal e o material inadequado, compactar o solo de apoio, colocar a lona plástica, lançar e nivelar o lastro de brita e só então montar a armadura com os espaçadores, testar as instalações embutidas e concretar.');
  // NBR 6122:2022, 7.7.2, 7.7.3 e 8.5.5 e Tabela 4 (conferência de 23/11/2026, revisor: profundidade nas divisas como nota)
  const blocos = (fund.els?.blocos ?? []).length > 0 || fund.tipo === 'estaca', diretas = (fund.els?.sapatas ?? []).length > 0 || fund.tipo === 'sapata' || (fund.els?.baldrames ?? []).some(b => (b as {corrida?: boolean}).corrida);
  if (n22 && (blocos || diretas)) {
    out.push('Sob blocos e sapatas, executar lastro de concreto magro com espessura mínima de 5 cm sobre toda a superfície de contato com o solo (NBR 6122, 7.7.3 e 8.5.5).');
    if (diretas) out.push('Nas divisas com terrenos vizinhos, salvo fundação sobre rocha, a profundidade de apoio das sapatas não pode ser inferior a 1,5 m; em obras com sapatas, em sua maioria, menores que 1,0 m, essa profundidade pode ser reduzida (NBR 6122, 7.7.2).');
    if (blocos) out.push('Estacas moldadas in loco: armadura de ligação com o bloco conforme o quadro de ferros (0,4 % da seção, NBR 6122, Tabela 4), cabeça da estaca 5 cm acima do lastro, embutida no bloco; concreto da estaca na classe mínima da Tabela 4 para o tipo de estaca.');
  }
  for (const l of adicionais.split('\n').map(s => s.trim()).filter(Boolean)) out.push(l);
  return out;
}

/** linhas da tabela de pinos de dobramento (NBR 6118, Tabelas 9.1 e 9.2): tipo, bitola, Ø do pino */
export function tabelaPinos(bitolas: number[] = [5, 6.3, 8, 10, 12.5, 16, 20, 25]): string[][] {
  const linhas: string[][] = [['Tipo', 'Bitola', 'Ø do pino']];
  const est = bitolas.filter(d => d <= 10), gan = bitolas.filter(d => d >= 6.3);
  est.forEach((d, i) => linhas.push([i ? '' : 'Estribos', `${fmt(d, 1)} mm`, `${pinoDobramento(d, d <= 5 ? 'CA-60' : 'CA-50', 'estribo')} mm`]));
  gan.forEach((d, i) => linhas.push([i ? '' : 'Ganchos e dobras', `${fmt(d, 1)} mm`, `${pinoDobramento(d, 'CA-50', 'gancho')} mm`]));
  return linhas;
}

/** legenda dos blocos ativos da família: nome comercial e cor usada nas plantas e elevações */
export function legendaBlocos(C: {blocks?: {name: string; kind: string; active: boolean; L: number}[]; t?: number; bh?: number}): {nome: string; cor: Cor}[] {
  const cor: Record<string, Cor> = {inteiro: CORES.inteiro, meio: CORES.meio, especial: CORES.especial, compensador: CORES.comp};
  const rotulo: Record<string, string> = {inteiro: 'Inteiro', meio: 'Meio bloco', especial: 'Especial (T/L)', compensador: 'Compensador'};
  const out = (C.blocks ?? []).filter(b => b.active).map(b => ({nome: `${rotulo[b.kind] ?? b.kind} ${b.name}`, cor: cor[b.kind] ?? CORES.inteiro}));
  out.push({nome: 'Canaleta', cor: CORES.canaleta}, {nome: 'Bloco J', cor: CORES.j}, {nome: 'Furo grauteado', cor: CORES.graute});
  return out;
}
