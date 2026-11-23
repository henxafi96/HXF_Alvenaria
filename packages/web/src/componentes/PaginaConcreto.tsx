/*
 * Resultado do concreto armado (NBR 6118, critério conservador): lajes, vigas aéreas, vigas de respaldo e
 * intermediárias, escadas e vergas de concreto, com quadro de ferros. Os números vêm do motor (concAll).
 */
/* eslint-disable @typescript-eslint/no-explicit-any */
import {fmt} from '@hxf/core';
import {CAA, combTxt, type Cinta, type ResultadoEscada, type ResultadoLaje, type Verificacao, type VergaConcreto, type VigaConcreto} from '@hxf/core/motor';
import {Cartoes, Conclusao, MemoChecks, PremissasUsadas, QuadroFerros, Tabela, f2, situacaoPadrao, type Coluna} from './ResultadoComum';
import type {PropsPagina} from './PaginaAlvenaria';

const TIPO: Record<string, string> = {macica: 'Maciça', tre1: 'Treliçada 1D', tre2: 'Treliçada 2D', prelaje: 'Laje painel', alveolar: 'Painel alveolar', premoldada: 'Treliçada 1D'};
const precisa = (r: {ok?: boolean; pend?: boolean}) => !r.ok || !!r.pend;

export function PaginaConcreto({A, S, irPara}: PropsPagina) {
  const K = A.conc;
  if (!K) return <div className="resultado"><Conclusao etapa="Etapa 4 de 6 · Concreto armado · NBR 6118:2026" tom="info" titulo="Concreto indisponível" texto={A.calculoBloqueado ?? 'Sem cálculo da alvenaria, não há cargas para o concreto.'} /></div>;
  const multi = S.floors.length > 1, pav = (f: {name: string} | null | undefined) => (multi && f ? `${f.name} · ` : '');
  const todos: {ok?: boolean; pend?: boolean}[] = [...K.slabs, ...K.beams, ...(K.cintas ?? []), ...(K.stairs ?? []), ...K.vergas];
  const falha = todos.filter(r => !r.ok), conferir = todos.filter(r => r.ok && r.pend);
  const kg = (K.resumo ?? []).reduce((a: number, r) => a + r.kg, 0);
  const titulo = !todos.length ? 'Nenhum elemento de concreto para dimensionar' : falha.length ? `${falha.length} elemento(s) de concreto não atendem` : `Os ${todos.length} elementos de concreto atendem`;
  const texto = falha.length ? 'Aumente a seção ou a espessura, mude a armação da laje ou revise as cargas.' : conferir.length ? `${conferir.length} item(ns) para conferir (veja o memorial).` : `${combTxt(K.ps ?? {p1: 0.4, p2: 0.3})}.`;
  const dcol = (r: ResultadoLaje, dd: string) => { const d = (r.dirs || []).find((x) => x.dd === dd); if (!d) return '—'; if (d.dist) return `distr. ${d.mp!.txt}`; if (d.mp) return `${d.mp.txt}${d.mn ? ` / neg ${d.mn.txt}` : ''}`; if (d.tr) return `${d.tr.nome}${d.add ? ' + ' + d.add.txt : ''}`; return '—'; };
  const flecha = (r: ResultadoLaje) => r.flecha ? `${f2(r.flecha.ainf * 10)} / ${f2(r.flecha.lim * 10)} mm` : (r.dirs ?? []).some((d) => d.ainf != null) ? r.dirs!.filter(d => d.ainf != null).map(d => `${f2(d.ainf! * 10)}/${f2(d.lim! * 10)}`).join(' · ') + ' mm' : '—';
  const memo = (r: {memo?: string[]; checks?: Verificacao[]}) => <MemoChecks memo={r.memo} checks={r.checks} />;

  const colLajes: Coluna<ResultadoLaje>[] = [
    {t: 'Painel', v: r => pav(r.p.f) + r.p.name}, {t: 'Tipo', v: r => TIPO[r.tipo] ?? r.tipo, ess: false},
    {t: 'ℓx × ℓy (m)', v: r => `${f2(r.p.Lx / 100)} × ${f2(r.p.Ly / 100)}`}, {t: 'h (cm)', v: r => f2(r.h), num: true},
    {t: 'Bordas', v: r => r.edgesTxt ? r.edgesTxt.replace(/esq |dir |inf |sup /g, '').replace(/ · /g, '') : '—', ess: false},
    {t: 'p_d (kN/m²)', v: r => f2(r.pd), num: true, ess: false},
    {t: 'Direção X', v: r => dcol(r, 'x')}, {t: 'Direção Y', v: r => dcol(r, 'y')}, {t: 'Flecha', v: flecha, ess: false}, {t: 'Situação', v: situacaoPadrao}
  ];
  const colVigas: Coluna<VigaConcreto>[] = [
    {t: 'Viga', v: r => pav(r.br.floor) + r.name + ((r.br.bm.cargas || []).length ? ' (+ manual)' : '')}, {t: 'Seção', v: r => `${f2(r.spec.b)}×${f2(r.spec.h)}`},
    {t: 'Vão (m)', v: r => f2(r.spec.L / 100), num: true}, {t: 'Paredes em cima', v: r => r.br.walls.join(', ') || '—', ess: false},
    {t: 'M_d (kN·m)', v: r => f2(r.Md / 100), num: true}, {t: 'V_d (kN)', v: r => f2(r.Vd), num: true, ess: false},
    {t: 'Armadura', v: r => r.bars?.txt ?? '—'}, {t: 'Estribos', v: r => r.est?.txt ?? '—'}, {t: 'Flecha', v: r => `${f2(r.fle.ainf * 10)} mm`, ess: false}, {t: 'Situação', v: situacaoPadrao}
  ];
  const colCintas: Coluna<Cinta>[] = [
    {t: 'Viga', v: r => pav(r.floor) + r.name}, {t: 'Tipo', v: r => r.tipo === 'resp' ? 'respaldo' : 'intermediária'}, {t: 'Seção', v: r => `${f2(r.b)}×${f2(r.h)}`},
    {t: 'Comp. (m)', v: r => f2(r.len / 100), num: true}, {t: 'Verga de', v: r => r.vs.length ? `${r.vs.length} vão(s)` : '—', ess: false},
    {t: 'Inferior', v: r => r.inf.txt}, {t: 'Superior', v: r => r.sup.txt, ess: false}, {t: 'Estribos', v: r => r.est.txt},
    {t: 'Concreto (m³)', v: r => f2(r.vol * r.floor.repeat), num: true, ess: false}, {t: 'Aço (kg)', v: r => f2(r.kg * r.floor.repeat), num: true, ess: false}, {t: 'Situação', v: situacaoPadrao}
  ];
  const colEscadas: Coluna<ResultadoEscada>[] = [
    {t: 'Escada', v: r => pav(r.rec.f) + r.name}, {t: 'Degraus', v: r => `${r.rec.si.n} × ${f2(r.rec.si.espelho)}/${f2(r.rec.si.piso)}`},
    {t: 'Vão horiz. (m)', v: r => f2(r.Lh), num: true}, {t: 'h (cm)', v: r => f2(r.h), num: true}, {t: 'p_d (kN/m²)', v: r => f2(r.pd), num: true, ess: false},
    {t: 'Longitudinal', v: r => r.mp.txt}, {t: 'Distribuição', v: r => r.dist.txt, ess: false},
    {t: 'Apoios (saída / chegada)', v: r => r.rec.edges.map((e) => e.apoio || 'sem apoio').join(' / ')}, {t: 'Flecha', v: r => `${f2(r.ainf * 10)} / ${f2(r.lim * 10)} mm`, ess: false}, {t: 'Situação', v: situacaoPadrao}
  ];
  const colVergas: Coluna<VergaConcreto>[] = [
    {t: 'Verga', v: r => pav(r.floor) + r.name + (r.canaleta ? ' (na canaleta)' : r.viaViga ? ' (trecho da viga)' : '')}, {t: 'Seção', v: r => `${f2(r.spec.b)}×${f2(r.spec.h)}`},
    {t: 'ℓ_ef (m)', v: r => f2(r.spec.L / 100), num: true}, {t: 'M_d (kN·m)', v: r => f2(r.Md / 100), num: true}, {t: 'V_d (kN)', v: r => f2(r.Vd), num: true, ess: false},
    {t: 'Armadura', v: r => r.bars?.txt ?? '—'}, {t: 'Estribos', v: r => r.est?.txt ?? '—'}, {t: 'Flecha', v: r => `${f2(r.fle.ainf * 10)} mm`, ess: false}, {t: 'Situação', v: situacaoPadrao}
  ];
  const caa = (CAA as any)[K.Pc?.caa] ?? CAA.II;

  return (
    <div className="resultado">
      <Conclusao etapa="Etapa 4 de 6 · Concreto armado · NBR 6118:2026" tom={falha.length ? 'nok' : conferir.length ? 'arm' : 'ok'} titulo={titulo} texto={texto} />
      <Cartoes itens={[
        {valor: `${K.slabs.filter((r) => r.ok).length} de ${K.slabs.length}`, rotulo: 'painéis de laje atendem', tom: K.slabs.some((r) => !r.ok) ? 'nok' : 'ok'},
        {valor: `${[...K.beams, ...(K.cintas ?? [])].filter((r) => r.ok).length} de ${K.beams.length + (K.cintas ?? []).length}`, rotulo: 'vigas atendem', tom: [...K.beams, ...(K.cintas ?? [])].some((r) => !r.ok) ? 'nok' : 'ok'},
        {valor: `${K.vergas.length + (K.stairs ?? []).length}`, rotulo: 'vergas de concreto e escadas'},
        {valor: `${fmt(kg, 0)} kg`, rotulo: `de aço CA-50/60${K.trel?.length ? ` + ${fmt(K.trel.reduce((a: number, t) => a + t.m, 0), 0)} m de treliça` : ''}`}
      ]} />
      <PremissasUsadas S={S} ids={['conc.fck', 'conc.fyk', 'conc.caa', 'conc.cLaje', 'conc.cViga', 'conc.grupo', 'conc.contMacica', 'calc.qEscada']} aoEditar={() => irPara('premissas')} />
      <Tabela<ResultadoLaje> titulo="Lajes" linhas={K.slabs} colunas={colLajes} chave={(r, i) => r.p.name + i} atencao={precisa} memorial={memo} vazio="Nenhuma laje lançada."
        nota="Maciças e pré-lajes pelo método das faixas com coeficientes de borda (conservador); momentos negativos não compatibilizados (adota-se o maior)." />
      <Tabela<VigaConcreto> titulo="Vigas aéreas" linhas={K.beams} colunas={colVigas} chave={(r, i) => r.name + i} atencao={precisa} memorial={memo} vazio="Nenhuma viga aérea lançada." />
      <Tabela<Cinta> titulo="Vigas de respaldo e intermediárias" linhas={K.cintas ?? []} colunas={colCintas} chave={(r, i) => r.name + i} atencao={precisa} memorial={memo}
        vazio='Nenhuma. Para lançar, selecione uma parede e escolha "Viga de concreto no respaldo" ou informe as fiadas das vigas intermediárias.'
        nota="Fora dos vãos a viga é cinta sobre apoio contínuo (armadura mínima); sobre portas e janelas logo abaixo funciona como verga biapoiada." />
      <Tabela<ResultadoEscada> titulo="Escadas" linhas={K.stairs ?? []} colunas={colEscadas} chave={(r, i) => r.name + i} atencao={precisa} memorial={memo} vazio="Nenhuma escada lançada." />
      <Tabela<VergaConcreto> titulo="Vergas de concreto" linhas={K.vergas} colunas={colVergas} chave={(r, i) => r.name + i} atencao={precisa} memorial={memo} vazio="Nenhuma verga de concreto (todas em alvenaria armada)." />
      {K.warn?.length > 0 && <div className="aviso">{K.warn.map((w: string) => <div key={w}>{w}</div>)}</div>}
      <QuadroFerros titulo="Quadro de ferros · concreto" bars={K.bars} resumo={K.resumo} trel={K.trel} anc={K.anc} />
      <p className="nota">Base: NBR 6118:2026. Classe de agressividade {K.Pc?.caa}: w<sub>k</sub> ≤ {fmt(caa.wk)} mm. Flexão com x/d ≤ 0,45; vigas pelo modelo I; deslocamentos limite ℓ/250 e ℓ/500 para elementos que suportam alvenaria.</p>
      <div className="acoes"><button type="button" className="bt-principal" onClick={() => irPara('fundacoes')}>Próxima etapa: Fundações →</button></div>
    </div>
  );
}
