/**
 * Roda o motor do @hxf/core sobre um projeto e organiza o resultado para a interface: paginação por pavimento,
 * alvenaria, concreto e fundações, mais as etapas do projeto e as pendências agrupadas por gravidade.
 * Funções puras: a interface só chama `analisar` quando o projeto muda.
 */
/* eslint-disable @typescript-eslint/no-explicit-any */
import {migrate, moduleOf, floorView, paginate, calcStructure, concAll, fundAll, nPavs, LIMITE_PAV, avisosEcologico, type ResultadoAlvenaria, type ResultadoConcreto, type ResultadoFundacao, type ResultadoPaginacao} from '@hxf/core/motor';
import {armadurasDoProjeto, atualizarCriterios, avisosPlacasRadier, conferirEntradas, fmt, numerarPavimentos, verificacoesInvalidas} from '@hxf/core';

export type Gravidade = 'bloqueia' | 'decisao' | 'conferir';
export type EtapaId = 'lancamento' | 'paginacao' | 'alvenaria' | 'concreto' | 'fundacoes' | 'entregaveis';
export interface Pendencia {
  id: string; gravidade: Gravidade; etapa: EtapaId; titulo: string; detalhe?: string;
  /** itens agregados (ex.: paredes sem fundação) */ itens?: {rotulo: string; valor?: string}[];
  /** parede relacionada, para "ir para" */ parede?: string;
}
export interface Etapa { id: EtapaId; numero: number; nome: string; resumo: string; pendencias: number; estado: 'ok' | 'pendente' | 'vazia' | 'bloqueada';
  /** alguma pendência da etapa impede os entregáveis */ bloqueia?: boolean; }
export interface Analise {
  S: any; pag: Record<string, ResultadoPaginacao>; alv: ResultadoAlvenaria | null; conc: ResultadoConcreto | null; fund: ResultadoFundacao | null;
  calculoBloqueado: string | null; etapas: Etapa[]; pendencias: Pendencia[];
}

/** mensagens do worker do cálculo (calculo.worker.ts) */
export interface MensagemCalculo { id: number; S: any; }
export interface RespostaCalculo { id: number; A: Omit<Analise, 'S'>; }
/**
 * Análise pronta para o structured clone: sem o projeto e sem as funções de ResultadoAlvenaria (fbkAt, fpkAt,
 * specAt). A interface lê os mesmos valores nos dados (levels[i − 1].fbkReq e .spec).
 */
export function semFuncoes(A: Analise): Omit<Analise, 'S'> {
  const {S: _S, ...resto} = A;
  if (!resto.alv) return resto;
  const {fbkAt: _a, fpkAt: _b, specAt: _c, ...alv} = resto.alv;
  return {...resto, alv};
}

const ETAPAS: [EtapaId, string][] = [['lancamento', 'Lançamento'], ['paginacao', 'Paginação'], ['alvenaria', 'Alvenaria'], ['concreto', 'Concreto'], ['fundacoes', 'Fundações'], ['entregaveis', 'Entregáveis']];
const ORDEM: Record<Gravidade, number> = {bloqueia: 0, decisao: 1, conferir: 2};

/** projeto lido (arquivo do protótipo ou exemplo) → projeto normalizado */
export function prepararProjeto(bruto: unknown): any {
  const S = migrate(JSON.parse(JSON.stringify(bruto)));
  atualizarCriterios(S); // critérios do revisor em arquivos de esquema anterior (ex.: calc.cob 4 → 5)
  numerarPavimentos(S); // centena dos nomes por pavimento (térreo 00X, superior 10X)
  // arranjo das pranchas dos arquivos antigos: as pranchas passaram para o HXF_OPD (decisão do dono de 22/11/2026)
  delete S.pranchas;
  return S;
}

const mensagem = (e: unknown): string => (e instanceof Error ? e.message : String(e)).slice(0, 200);

/**
 * Análise completa. Ordem: conferência das entradas (dados inválidos não vão para o motor), paginação, cálculo e
 * pendências. Uma exceção do motor não derruba a interface: vira pendência que bloqueia, com a mensagem do erro.
 */
export function analisar(S: any): Analise {
  const extra: Pendencia[] = [];
  let entradas: {msg: string}[];
  try { entradas = conferirEntradas(S); } catch (e) { entradas = [{msg: `Projeto ilegível: ${mensagem(e)}`}]; }
  entradas.forEach((e, i) => extra.push({id: `entrada-${i}`, gravidade: 'bloqueia', etapa: 'lancamento', titulo: e.msg}));
  const pag: Record<string, ResultadoPaginacao> = {};
  for (const f of S.floors) {
    try { pag[f.id] = paginate(floorView(S, f)); }
    catch (e) {
      extra.push({id: `erro-pag-${f.id}`, gravidade: 'bloqueia', etapa: 'paginacao', titulo: `${f.name}: erro na paginação`, detalhe: mensagem(e)});
      pag[f.id] = paginate(floorView(S, {...f, walls: [], openings: [], grout: [], pillars: [], beams: [], slabs: [], stairs: []}));
    }
  }
  const eco = S.config.system === 'ecologico', excede = nPavs(S) > LIMITE_PAV;
  let calculoBloqueado: string | null = eco ? 'Tijolo ecológico: o programa faz só a paginação.' : excede ? `Mais de ${LIMITE_PAV} pavimentos: fora do escopo atual do cálculo.`
    : entradas.length ? `Dados de entrada inválidos (${entradas.length}): corrija para calcular. Ver pendências.` : extra.length ? 'Erro na paginação: o cálculo não foi feito. Ver pendências.' : null;
  // tijolo ecológico: sem cálculo, só avisos (dois pavimentos com colunas espaçadas; sobrecarga elevada)
  if (eco) { try { avisosEcologico(S, pag).forEach(a => extra.push({id: a.id, gravidade: 'conferir', etapa: 'alvenaria', titulo: a.titulo, detalhe: a.detalhe})); } catch { /* aviso apenas */ } }
  let alv: ResultadoAlvenaria | null = null, conc: ResultadoConcreto | null = null, fund: ResultadoFundacao | null = null;
  if (!calculoBloqueado) {
    try {
      alv = calcStructure(S, pag);
      conc = concAll(S, pag, alv);
      fund = fundAll(S, pag, alv);
    } catch (e) {
      alv = conc = fund = null;
      calculoBloqueado = `Erro no cálculo: ${mensagem(e)}`;
      extra.push({id: 'erro-calculo', gravidade: 'bloqueia', etapa: 'alvenaria', titulo: 'O cálculo parou com um erro', detalhe: `${mensagem(e)}. Desfaça a última edição ou confira os dados; se persistir, envie o arquivo do projeto para suporte.`});
    }
  }
  // nenhuma verificação com NaN/Infinity pode chegar aos entregáveis
  if (alv || conc || fund) {
    const pre = (f: {name: string} | null | undefined) => (S.floors.length > 1 && f ? f.name + ' · ' : '');
    const itens = [
      ...(alv?.levels ?? []).flatMap((L) => (L.rows ?? []).map((r) => ({nome: `${L.name} · ${r.p.name}`, checks: r.checks}))),
      ...(conc?.slabs ?? []).map((r) => ({nome: pre(r.p?.f) + r.p?.name, checks: r.checks, memo: r.memo})),
      ...[...(conc?.beams ?? []), ...(conc?.vergas ?? []), ...(conc?.cintas ?? [])].map((v) => ({nome: pre(v.floor) + v.name, checks: v.checks, memo: v.memo})),
      ...(conc?.stairs ?? []).map((r) => ({nome: pre(r.rec?.f) + r.name, checks: r.checks, memo: r.memo})),
      ...[...(fund?.blocks ?? []), ...(fund?.sapatas ?? []), ...(fund?.beams ?? []), ...(fund?.radiers ?? [])].map((x) => ({nome: x.name, checks: x.checks, memo: x.memo}))
    ];
    const ruins = verificacoesInvalidas(itens);
    if (ruins.length) extra.push({id: 'resultado-invalido', gravidade: 'bloqueia', etapa: 'concreto', titulo: `${ruins.length} elemento(s) com resultado numérico inválido`, detalhe: 'Alguma conta do motor deu NaN ou infinito. Confira os dados desses elementos.', itens: ruins.map(r => ({rotulo: r}))});
  }
  let comuns: Pendencia[];
  try { comuns = levantarPendencias(S, pag, alv, conc, fund); }
  catch (e) { comuns = [{id: 'erro-pendencias', gravidade: 'bloqueia', etapa: 'alvenaria', titulo: 'Erro ao levantar as pendências', detalhe: mensagem(e)}]; }
  const pendencias = [...extra, ...comuns].sort((a, b) => ORDEM[a.gravidade] - ORDEM[b.gravidade]);
  const rotulo = eco || excede ? 'fora do escopo' : 'não calculado';
  return {S, pag, alv, conc, fund, calculoBloqueado, pendencias, etapas: montarEtapas(S, pag, alv, conc, fund, pendencias, calculoBloqueado, rotulo)};
}

export function levantarPendencias(S: any, pag: Record<string, ResultadoPaginacao>, alv: ResultadoAlvenaria | null, conc: ResultadoConcreto | null, fund: ResultadoFundacao | null): Pendencia[] {
  const out: Pendencia[] = [];
  const multi = S.floors.length > 1;
  // paginação: erros bloqueiam; avisos são para conferir (repetidos agrupados pelo texto)
  for (const f of S.floors) {
    const R = pag[f.id]!, pre = multi ? `${f.name} · ` : '';
    R.warnings.forEach((w, i) => out.push({id: `pag-${f.id}-${i}`, gravidade: w.lvl === 'err' ? 'bloqueia' : 'conferir', etapa: 'paginacao', titulo: pre + (w.line ? `${w.line}: ` : '') + w.msg, parede: w.line ?? undefined}));
  }
  if (alv) {
    // verificações que não passam bloqueiam; armadura pedida pelo cálculo é uma decisão
    const pendArm = new Set(armadurasDoProjeto(S, (alv.levels ?? []).filter(Boolean) as any, pag as any, moduleOf(S.config)).map(a => `${a.pavimento}|${a.trecho}`));
    for (const lv of alv.levels ?? []) {
      if (!lv) continue;
      const falha = lv.rows.filter((r) => !r.ok), armar = lv.rows.filter((r) => r.ok && r.checks.some((c) => c.arm));
      if (falha.length) out.push({id: `alv-falha-${lv.i}`, gravidade: 'bloqueia', etapa: 'alvenaria', titulo: `${falha.length} trecho(s) de parede não atendem (${lv.name})`, itens: falha.map((r) => ({rotulo: r.p.name, valor: r.checks.filter((c) => !c.ok).map((c) => c.k).join(', ')}))});
      // só os trechos cuja armadura ainda não está nos pontos de graute (core: armadurasDoProjeto)
      const semPonto = armar.filter((r) => pendArm.has(`${lv.f?.id}|${r.p.name}`));
      if (semPonto.length) out.push({id: `alv-arm-${lv.i}`, gravidade: 'decisao', etapa: 'alvenaria', titulo: `${semPonto.length} trecho(s) pedem armadura vertical ainda não lançada (${lv.name})`, detalhe: 'Tração por vento ou no plano acima de f_td, ou esbeltez entre 24 e 30 (armadura mínima do 12.2). "Aplicar armaduras", na página de Alvenaria, lança os pontos de graute com as barras.', itens: semPonto.map((r) => ({rotulo: r.p.name, valor: r.foraBar ?? r.armEsbeltez?.barra ?? (r.plano?.As ? `A_s = ${fmt(r.plano.As)} cm²` : '')}))});
      const mat = (lv.matChecks ?? []).filter((c) => !c.ok && !c.warnOnly);
      if (mat.length) out.push({id: `alv-mat-${lv.i}`, gravidade: 'bloqueia', etapa: 'alvenaria', titulo: `Especificação de materiais fora dos limites (${lv.name})`, itens: mat.map((c) => ({rotulo: c.k, valor: c.txt}))});
    }
    const vConc = (alv.vergas ?? []).filter((v) => v.sugereConcreto);
    if (vConc.length) out.push({id: 'alv-vergas', gravidade: 'decisao', etapa: 'alvenaria', titulo: `${vConc.length} verga(s) precisam ser de concreto armado`, detalhe: 'Não passam em alvenaria armada dentro do limite de fiadas (2 no sistema de blocos) ou pedem mais fiadas que esse limite. Troque para verga de concreto na etapa Alvenaria.', itens: vConc.map((v) => ({rotulo: v.name}))});
    const cox = (alv.coxins ?? []).filter((c) => !c.ok);
    if (cox.length) out.push({id: 'alv-coxins', gravidade: 'bloqueia', etapa: 'alvenaria', titulo: `${cox.length} apoio(s) de viga com tensão acima do limite`, itens: cox.map((c) => ({rotulo: `${c.beam} em ${c.line}`}))});
    (alv.warnings ?? []).forEach((w: string, i: number) => out.push({id: `alv-w-${i}`, gravidade: /Transição|sem apoio/.test(w) ? 'bloqueia' : 'conferir', etapa: 'alvenaria', titulo: w}));
  }
  if (conc) {
    const falhas = [...conc.slabs.map((r) => ({nome: r.p.name, r})), ...conc.beams.map((r) => ({nome: r.name, r})), ...conc.vergas.map((r) => ({nome: 'Verga ' + r.name, r})), ...(conc.stairs ?? []).map((r) => ({nome: r.name, r})), ...(conc.cintas ?? []).map((r) => ({nome: r.name, r}))].filter(x => !x.r.ok);
    if (falhas.length) out.push({id: 'conc-falha', gravidade: 'bloqueia', etapa: 'concreto', titulo: `${falhas.length} elemento(s) de concreto não atendem`, itens: falhas.map(x => ({rotulo: x.nome, valor: x.r.checks.filter((c) => !c.ok).map((c) => c.k).join(', ')}))});
    (conc.warn ?? []).forEach((w: string, i: number) => out.push({id: `conc-w-${i}`, gravidade: 'conferir', etapa: 'concreto', titulo: w}));
  }
  if (fund) {
    if (fund.empty) out.push({id: 'fund-vazia', gravidade: 'bloqueia', etapa: 'fundacoes', titulo: 'Fundação ainda não lançada', detalhe: fund.free?.length ? `${fmt(fund.free.reduce((a: number, x) => a + x.N, 0))} kN das paredes não chegam a nenhum elemento de fundação.` : undefined, itens: (fund.free ?? []).map((x) => ({rotulo: x.label, valor: `${fmt(x.N)} kN`}))});
    else {
      if (fund.free?.length) out.push({id: 'fund-livre', gravidade: 'bloqueia', etapa: 'fundacoes', titulo: `${fund.free.length} parede(s) sem fundação embaixo`, itens: fund.free.map((x) => ({rotulo: x.label, valor: `${fmt(x.N)} kN`}))});
      const els = [...fund.blocks, ...fund.sapatas, ...fund.beams, ...fund.radiers].filter((x) => !x.ok);
      if (els.length) out.push({id: 'fund-falha', gravidade: 'bloqueia', etapa: 'fundacoes', titulo: `${els.length} elemento(s) de fundação não atendem`, itens: els.map((x) => ({rotulo: x.name, valor: x.checks.filter((c) => !c.ok).map((c) => c.k).join(', ')}))});
      fund.warn.filter((w: string) => !/sem fundação embaixo/.test(w)).forEach((w: string, i: number) => out.push({id: `fund-w-${i}`, gravidade: 'conferir', etapa: 'fundacoes', titulo: w}));
      avisosPlacasRadier(fund.els?.radiers ?? []).forEach((w, i) => out.push({id: `fund-placa-${i}`, gravidade: 'conferir', etapa: 'fundacoes', titulo: w}));
    }
  }
  return out.sort((a, b) => ORDEM[a.gravidade] - ORDEM[b.gravidade]);
}

export function montarEtapas(S: any, pag: Record<string, ResultadoPaginacao>, alv: ResultadoAlvenaria | null, conc: ResultadoConcreto | null, fund: ResultadoFundacao | null, pend: Pendencia[], bloqueio: string | null, rotuloBloqueio = 'fora do escopo'): Etapa[] {
  const n = (id: EtapaId) => pend.filter(p => p.etapa === id).length;
  const nParedes = S.floors.reduce((a: number, f: any) => a + f.walls.length * (f.repeat || 1), 0);
  const pecas = Object.values(pag).reduce((a, R) => a + R.lines.reduce((b, l) => b + l.courses.reduce((c, k) => c + k.pieces.length, 0), 0), 0);
  const prumos = Object.values(pag).reduce((a, R) => a + R.lines.reduce((b, l) => b + l.prumo.filter(p => p.tipo !== 'semT').length, 0), 0);
  const fbk = alv?.levels?.filter(Boolean).map((l) => l.fbkReq).filter((v) => v != null) ?? [];
  const resumo: Record<EtapaId, string> = {
    lancamento: `${nParedes} paredes · ${S.floors.length} pavimento(s)`,
    paginacao: `${pecas.toLocaleString('pt-BR')} peças · ${prumos} prumo(s)`,
    alvenaria: bloqueio ? rotuloBloqueio : fbk.length ? `f_bk ${[...new Set(fbk)].join(' / ')} MPa` : '—',
    concreto: bloqueio ? rotuloBloqueio : conc ? `${conc.slabs.length} painéis · ${conc.beams.length} viga(s)` : '—',
    fundacoes: bloqueio ? rotuloBloqueio : !fund || fund.empty ? 'ainda não lançada' : `${fund.blocks.length + fund.sapatas.length} apoios · ${fund.beams.length} baldrames`,
    entregaveis: ''
  };
  const bloqueantes = pend.filter(p => p.gravidade === 'bloqueia').length;
  resumo.entregaveis = bloqueantes ? `após resolver ${bloqueantes} pendência(s)` : 'prontos para emitir';
  return ETAPAS.map(([id, nome], i) => {
    const np = id === 'entregaveis' ? 0 : n(id);
    const estado: Etapa['estado'] = id === 'entregaveis' ? (bloqueantes ? 'bloqueada' : 'ok') : (bloqueio && i >= 2) ? 'bloqueada' : id === 'fundacoes' && (!fund || fund.empty) ? 'vazia' : np ? 'pendente' : 'ok';
    return {id, numero: i + 1, nome, resumo: resumo[id], pendencias: np, estado, bloqueia: pend.some(p => p.etapa === id && p.gravidade === 'bloqueia')};
  });
}
