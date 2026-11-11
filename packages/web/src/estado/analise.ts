/**
 * Roda o motor do @hxf/core sobre um projeto e organiza o resultado para a interface: paginação por pavimento,
 * alvenaria, concreto e fundações, mais as etapas do projeto e as pendências agrupadas por gravidade.
 * Funções puras: a interface só chama `analisar` quando o projeto muda.
 */
/* eslint-disable @typescript-eslint/no-explicit-any */
import {migrate, floorView, paginate, calcStructure, concAll, fundAll, nPavs, LIMITE_PAV, type ResultadoPaginacao} from '@hxf/core/motor';
import {avisosPlacasRadier, fmt, numerarPavimentos} from '@hxf/core';

export type Gravidade = 'bloqueia' | 'decisao' | 'conferir';
export type EtapaId = 'lancamento' | 'paginacao' | 'alvenaria' | 'concreto' | 'fundacoes' | 'entregaveis';
export interface Pendencia {
  id: string; gravidade: Gravidade; etapa: EtapaId; titulo: string; detalhe?: string;
  /** itens agregados (ex.: paredes sem fundação) */ itens?: {rotulo: string; valor?: string}[];
  /** parede relacionada, para "ir para" */ parede?: string;
}
export interface Etapa { id: EtapaId; numero: number; nome: string; resumo: string; pendencias: number; estado: 'ok' | 'pendente' | 'vazia' | 'bloqueada'; }
export interface Analise {
  S: any; pag: Record<string, ResultadoPaginacao>; alv: any | null; conc: any | null; fund: any | null;
  calculoBloqueado: string | null; etapas: Etapa[]; pendencias: Pendencia[];
}

const ETAPAS: [EtapaId, string][] = [['lancamento', 'Lançamento'], ['paginacao', 'Paginação'], ['alvenaria', 'Alvenaria'], ['concreto', 'Concreto'], ['fundacoes', 'Fundações'], ['entregaveis', 'Entregáveis']];
const ORDEM: Record<Gravidade, number> = {bloqueia: 0, decisao: 1, conferir: 2};

/** projeto lido (arquivo do protótipo ou exemplo) → projeto normalizado */
export function prepararProjeto(bruto: unknown): any {
  const S = migrate(JSON.parse(JSON.stringify(bruto)));
  numerarPavimentos(S); // centena dos nomes por pavimento (térreo 00X, superior 10X)
  return S;
}

export function analisar(S: any): Analise {
  const pag: Record<string, ResultadoPaginacao> = {};
  for (const f of S.floors) pag[f.id] = paginate(floorView(S, f));
  const eco = S.config.system === 'ecologico', excede = nPavs(S) > LIMITE_PAV;
  const calculoBloqueado = eco ? 'Tijolo ecológico: o programa faz só a paginação.' : excede ? `Mais de ${LIMITE_PAV} pavimentos: fora do escopo atual do cálculo.` : null;
  let alv: any = null, conc: any = null, fund: any = null;
  if (!calculoBloqueado) {
    alv = calcStructure(S, pag);
    conc = concAll(S, pag, alv);
    fund = fundAll(S, pag, alv);
  }
  const pendencias = levantarPendencias(S, pag, alv, conc, fund);
  return {S, pag, alv, conc, fund, calculoBloqueado, pendencias, etapas: montarEtapas(S, pag, alv, conc, fund, pendencias, calculoBloqueado)};
}

export function levantarPendencias(S: any, pag: Record<string, ResultadoPaginacao>, alv: any, conc: any, fund: any): Pendencia[] {
  const out: Pendencia[] = [];
  const multi = S.floors.length > 1;
  // paginação: erros bloqueiam; avisos são para conferir (repetidos agrupados pelo texto)
  for (const f of S.floors) {
    const R = pag[f.id]!, pre = multi ? `${f.name} · ` : '';
    R.warnings.forEach((w, i) => out.push({id: `pag-${f.id}-${i}`, gravidade: w.lvl === 'err' ? 'bloqueia' : 'conferir', etapa: 'paginacao', titulo: pre + (w.line ? `${w.line}: ` : '') + w.msg, parede: w.line ?? undefined}));
  }
  if (alv) {
    // verificações que não passam bloqueiam; armadura pedida pelo cálculo é uma decisão
    for (const lv of alv.levels ?? []) {
      if (!lv) continue;
      const falha = lv.rows.filter((r: any) => !r.ok), armar = lv.rows.filter((r: any) => r.ok && r.checks.some((c: any) => c.arm));
      if (falha.length) out.push({id: `alv-falha-${lv.i}`, gravidade: 'bloqueia', etapa: 'alvenaria', titulo: `${falha.length} trecho(s) de parede não atendem (${lv.name})`, itens: falha.map((r: any) => ({rotulo: r.p.name, valor: r.checks.filter((c: any) => !c.ok).map((c: any) => c.k).join(', ')}))});
      if (armar.length) out.push({id: `alv-arm-${lv.i}`, gravidade: 'decisao', etapa: 'alvenaria', titulo: `${armar.length} trecho(s) pedem armadura vertical (${lv.name})`, detalhe: 'Tração por vento ou no plano acima de f_td: o detalhamento inclui a armadura indicada.', itens: armar.map((r: any) => ({rotulo: r.p.name, valor: r.foraBar ?? (r.plano?.As ? `A_s = ${fmt(r.plano.As)} cm²` : '')}))});
      const mat = (lv.matChecks ?? []).filter((c: any) => !c.ok && !c.warnOnly);
      if (mat.length) out.push({id: `alv-mat-${lv.i}`, gravidade: 'bloqueia', etapa: 'alvenaria', titulo: `Especificação de materiais fora dos limites (${lv.name})`, itens: mat.map((c: any) => ({rotulo: c.k, valor: c.txt}))});
    }
    const vConc = (alv.vergas ?? []).filter((v: any) => v.sugereConcreto);
    if (vConc.length) out.push({id: 'alv-vergas', gravidade: 'decisao', etapa: 'alvenaria', titulo: `${vConc.length} verga(s) não passam em alvenaria armada`, detalhe: 'Use verga de concreto ou aumente o número de fiadas.', itens: vConc.map((v: any) => ({rotulo: v.name}))});
    const cox = (alv.coxins ?? []).filter((c: any) => !c.ok);
    if (cox.length) out.push({id: 'alv-coxins', gravidade: 'bloqueia', etapa: 'alvenaria', titulo: `${cox.length} apoio(s) de viga com tensão acima do limite`, itens: cox.map((c: any) => ({rotulo: `${c.beam} em ${c.line}`}))});
    (alv.warnings ?? []).forEach((w: string, i: number) => out.push({id: `alv-w-${i}`, gravidade: /Transição|sem apoio/.test(w) ? 'bloqueia' : 'conferir', etapa: 'alvenaria', titulo: w}));
  }
  if (conc) {
    const falhas = [...conc.slabs.map((r: any) => ({nome: r.p.name, r})), ...conc.beams.map((r: any) => ({nome: r.name, r})), ...conc.vergas.map((r: any) => ({nome: 'Verga ' + r.name, r})), ...(conc.stairs ?? []).map((r: any) => ({nome: r.name, r})), ...(conc.cintas ?? []).map((r: any) => ({nome: r.name, r}))].filter(x => !x.r.ok);
    if (falhas.length) out.push({id: 'conc-falha', gravidade: 'bloqueia', etapa: 'concreto', titulo: `${falhas.length} elemento(s) de concreto não atendem`, itens: falhas.map(x => ({rotulo: x.nome, valor: x.r.checks.filter((c: any) => !c.ok).map((c: any) => c.k).join(', ')}))});
    (conc.warn ?? []).forEach((w: string, i: number) => out.push({id: `conc-w-${i}`, gravidade: 'conferir', etapa: 'concreto', titulo: w}));
  }
  if (fund) {
    if (fund.empty) out.push({id: 'fund-vazia', gravidade: 'bloqueia', etapa: 'fundacoes', titulo: 'Fundação ainda não lançada', detalhe: fund.free?.length ? `${fmt(fund.free.reduce((a: number, x: any) => a + x.N, 0))} kN das paredes não chegam a nenhum elemento de fundação.` : undefined, itens: (fund.free ?? []).map((x: any) => ({rotulo: x.label, valor: `${fmt(x.N)} kN`}))});
    else {
      if (fund.free?.length) out.push({id: 'fund-livre', gravidade: 'bloqueia', etapa: 'fundacoes', titulo: `${fund.free.length} parede(s) sem fundação embaixo`, itens: fund.free.map((x: any) => ({rotulo: x.label, valor: `${fmt(x.N)} kN`}))});
      const els = [...fund.blocks, ...fund.sapatas, ...fund.beams, ...fund.radiers].filter((x: any) => !x.ok);
      if (els.length) out.push({id: 'fund-falha', gravidade: 'bloqueia', etapa: 'fundacoes', titulo: `${els.length} elemento(s) de fundação não atendem`, itens: els.map((x: any) => ({rotulo: x.name, valor: x.checks.filter((c: any) => !c.ok).map((c: any) => c.k).join(', ')}))});
      fund.warn.filter((w: string) => !/sem fundação embaixo/.test(w)).forEach((w: string, i: number) => out.push({id: `fund-w-${i}`, gravidade: 'conferir', etapa: 'fundacoes', titulo: w}));
      avisosPlacasRadier(fund.els?.radiers ?? []).forEach((w, i) => out.push({id: `fund-placa-${i}`, gravidade: 'conferir', etapa: 'fundacoes', titulo: w}));
    }
  }
  return out.sort((a, b) => ORDEM[a.gravidade] - ORDEM[b.gravidade]);
}

export function montarEtapas(S: any, pag: Record<string, ResultadoPaginacao>, alv: any, conc: any, fund: any, pend: Pendencia[], bloqueio: string | null): Etapa[] {
  const n = (id: EtapaId) => pend.filter(p => p.etapa === id).length;
  const nParedes = S.floors.reduce((a: number, f: any) => a + f.walls.length * (f.repeat || 1), 0);
  const pecas = Object.values(pag).reduce((a, R) => a + R.lines.reduce((b, l) => b + l.courses.reduce((c, k) => c + k.pieces.length, 0), 0), 0);
  const prumos = Object.values(pag).reduce((a, R) => a + R.lines.reduce((b, l) => b + l.prumo.filter(p => p.tipo !== 'semT').length, 0), 0);
  const fbk = alv?.levels?.filter(Boolean).map((l: any) => l.fbkReq).filter((v: any) => v != null) ?? [];
  const resumo: Record<EtapaId, string> = {
    lancamento: `${nParedes} paredes · ${S.floors.length} pavimento(s)`,
    paginacao: `${pecas.toLocaleString('pt-BR')} peças · ${prumos} prumo(s)`,
    alvenaria: bloqueio ? 'fora do escopo' : fbk.length ? `f_bk ${[...new Set(fbk)].join(' / ')} MPa` : '—',
    concreto: bloqueio ? 'fora do escopo' : conc ? `${conc.slabs.length} painéis · ${conc.beams.length} viga(s)` : '—',
    fundacoes: bloqueio ? 'fora do escopo' : !fund || fund.empty ? 'ainda não lançada' : `${fund.blocks.length + fund.sapatas.length} apoios · ${fund.beams.length} baldrames`,
    entregaveis: ''
  };
  const bloqueantes = pend.filter(p => p.gravidade === 'bloqueia').length;
  resumo.entregaveis = bloqueantes ? `após resolver ${bloqueantes} pendência(s)` : 'prontos para emitir';
  return ETAPAS.map(([id, nome], i) => {
    const np = id === 'entregaveis' ? 0 : n(id);
    const estado: Etapa['estado'] = id === 'entregaveis' ? (bloqueantes ? 'bloqueada' : 'ok') : (bloqueio && i >= 2) ? 'bloqueada' : id === 'fundacoes' && (!fund || fund.empty) ? 'vazia' : np ? 'pendente' : 'ok';
    return {id, numero: i + 1, nome, resumo: resumo[id], pendencias: np, estado};
  });
}
