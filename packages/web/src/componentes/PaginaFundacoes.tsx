/*
 * Resultado das fundações (NBR 6122 / NBR 6118) sobre os elementos lançados no nível Fundação: blocos, sapatas,
 * baldrames, radier, recalques, quantitativo e quadro de ferros. Os números vêm do motor (fundAll).
 */
/* eslint-disable @typescript-eslint/no-explicit-any */
import {fmt} from '@hxf/core';
import type {BlocoLancado, Recalque, ResultadoBaldrame, ResultadoRadier, SapataLancada, Verificacao} from '@hxf/core/motor';
import {Cartoes, Conclusao, MemoChecks, PremissasUsadas, QuadroFerros, Situacao, Tabela, f2, situacaoPadrao, type Coluna} from './ResultadoComum';
import type {PropsPagina} from './PaginaAlvenaria';

export function PaginaFundacoes({A, S, irPara}: PropsPagina) {
  const K = A.fund;
  const lancar = <button type="button" className="bt-principal" onClick={() => irPara('nivel-fundacao')}>Lançar ou editar no nível Fundação</button>;
  if (!K) return <div className="resultado"><Conclusao etapa="Etapa 5 de 6 · NBR 6122:2022 e NBR 6118:2026" tom="info" titulo="Fundações indisponíveis" texto={A.calculoBloqueado ?? 'Sem cálculo da alvenaria, não há cargas para a fundação.'} /></div>;
  if (K.empty) return (
    <div className="resultado">
      <Conclusao etapa="Etapa 5 de 6 · NBR 6122:2022 e NBR 6118:2026" tom="nok" titulo="A fundação ainda não foi lançada" acao={lancar}
        texto={`${fmt(K.Nwalls ?? 0)} kN das paredes na base do ${S.floors[0].name} ainda não chegam a nenhum elemento. Lance blocos, sapatas, baldrames ou radier, ou gere uma proposta no nível Fundação.`} />
      <PremissasUsadas S={S} ids={['fund.sigma', 'fund.fck', 'fund.cob', 'fund.bB', 'fund.hB', 'fund.Es']} aoEditar={() => irPara('premissas')} />
    </div>
  );
  const todos: {ok?: boolean}[] = [...K.blocks, ...K.sapatas, ...K.beams, ...K.radiers];
  const falha = todos.filter((r) => !r.ok), livres = K.free ?? [];
  const kg = (K.resumo ?? []).reduce((a: number, r) => a + r.kg, 0);
  const vol = (K.quant ?? []).reduce((a: number, q: string[]) => a + (parseFloat(String(q[2]).replace(',', '.')) || 0), 0);
  const titulo = livres.length ? `${livres.length} parede(s) sem fundação embaixo` : falha.length ? `${falha.length} elemento(s) de fundação não atendem` : 'A fundação atende e recebe todas as paredes';
  const texto = livres.length ? `Paredes sem apoio: ${livres.map(x => `${x.label} (${fmt(x.N)} kN)`).join(', ')}.` : falha.length ? 'Veja as verificações de cada elemento; os atalhos do painel ("Usar N estacas", "Usar h") ficam no nível Fundação.' : `${fmt(K.Nwalls ?? 0)} kN das paredes distribuídos nos elementos lançados.`;
  const memo = (r: {memo?: string[]; checks?: Verificacao[]}) => <MemoChecks memo={r.memo} checks={r.checks} />;
  const avisos = (K.warn ?? []).filter((w: string) => !/sem fundação embaixo/.test(w));

  const colBlocos: Coluna<BlocoLancado>[] = [
    {t: 'Bloco', v: r => r.name}, {t: 'Posição (cm)', v: r => `${f2(r.x)}; ${f2(r.y)}`, ess: false}, {t: 'N_k (kN)', v: r => f2(r.Rk), num: true},
    {t: 'Estaca', v: r => `${r.E.nome} (${r.E.Pa ? fmt(r.E.Pa) + ' kN' : '—'})`}, {t: 'Estacas', v: r => `${r.n} / ${r.nNeed} nec.`},
    {t: 'Dimensões (cm)', v: r => `${f2(r.a)}×${f2(r.b)}×${f2(r.h)}`, ess: false}, {t: 'Armadura', v: r => r.arm, ess: false}, {t: 'Situação', v: situacaoPadrao}
  ];
  const colSapatas: Coluna<SapataLancada>[] = [
    {t: 'Sapata', v: r => r.name}, {t: 'Posição (cm)', v: r => `${f2(r.x)}; ${f2(r.y)}`, ess: false}, {t: 'N_k (kN)', v: r => f2(r.Rk), num: true},
    {t: 'B × B × h (cm)', v: r => `${f2(r.B)}×${f2(r.B)}×${f2(r.h)}${r.auto ? ' (auto)' : ''}`}, {t: 'σ (kPa)', v: r => f2(r.sigE), num: true},
    {t: 'Recalque (mm)', v: r => r.w != null ? f2(r.w) : '—', num: true, ess: false}, {t: 'Armadura', v: r => r.mt?.txt ?? '—', ess: false}, {t: 'Situação', v: situacaoPadrao}
  ];
  const colBald: Coluna<ResultadoBaldrame>[] = [
    {t: 'Viga', v: r => r.name}, {t: 'Seção', v: r => `${f2(r.b)}×${f2(r.h)}`}, {t: 'Comp. (m)', v: r => f2(r.L / 100), num: true},
    {t: 'Apoio', v: r => r.corr ? 'contínuo' : `${r.nApoios} apoios`}, {t: 'M⁺_d / M⁻_d (kN·m)', v: r => r.corr ? '—' : `${f2(r.Mp! / 100)} / ${f2(r.Mn! / 100)}`, ess: false},
    {t: 'V_d (kN)', v: r => r.corr ? '—' : f2(r.Vd), num: true, ess: false}, {t: 'Inferior', v: r => r.inf?.txt ?? '—'}, {t: 'Superior', v: r => r.sup?.txt ?? '—', ess: false},
    {t: 'Estribos', v: r => r.est?.txt ?? '—', ess: false}, {t: 'Sapata corrida', v: r => r.corr ? `B ${f2(r.Bc)} × h ${f2(r.hc)} · ${r.mt?.txt ?? ''}${r.w != null ? ` · w = ${f2(r.w)} mm` : ''}` : '—', ess: false}, {t: 'Situação', v: situacaoPadrao}
  ];
  const colRadier: Coluna<ResultadoRadier>[] = [
    {t: 'Radier', v: r => r.name}, {t: 'h (cm)', v: r => f2(r.h), num: true}, {t: 'Área (m²)', v: r => f2(r.A), num: true},
    {t: 'Modelo', v: r => r.molas ? `grelha sobre molas (k_v ${fmt(r.kv)} kN/m³)` : 'laje invertida entre paredes'},
    {t: 'Espessura que atende', v: r => r.hSug ? `${r.hSug} cm` : '—', ess: false}, {t: 'Situação', v: situacaoPadrao}
  ];
  return (
    <div className="resultado">
      <Conclusao etapa="Etapa 5 de 6 · NBR 6122:2022 e NBR 6118:2026" tom={livres.length || falha.length ? 'nok' : 'ok'} titulo={titulo} texto={texto} acao={lancar} />
      <Cartoes itens={[
        {valor: `${todos.length - falha.length} de ${todos.length}`, rotulo: 'elementos atendem', tom: falha.length ? 'nok' : 'ok'},
        {valor: livres.length, rotulo: 'paredes sem fundação', tom: livres.length ? 'nok' : 'ok'},
        {valor: `${fmt(vol, 2)} m³`, rotulo: 'de concreto'},
        {valor: `${fmt(kg, 0)} kg`, rotulo: 'de aço'}
      ]} />
      <PremissasUsadas S={S} ids={['fund.sigma', 'fund.fck', 'fund.cob', 'fund.bB', 'fund.hB', 'fund.Es', 'fund.wlim']} aoEditar={() => irPara('premissas')} />
      {K.blocks.length > 0 && <Tabela<BlocoLancado> titulo="Blocos sobre estacas" linhas={K.blocks} colunas={colBlocos} chave={r => r.el.id} atencao={r => !r.ok} memorial={memo}
        nota="Capacidade das estacas informada no cadastro; limite estrutural pela tensão média da NBR 6122." />}
      {K.sapatas.length > 0 && <Tabela<SapataLancada> titulo="Sapatas isoladas" linhas={K.sapatas} colunas={colSapatas} chave={r => r.el.id} atencao={r => !r.ok} memorial={memo} nota="Sapatas rígidas, método das bielas." />}
      {K.beams.length > 0 && <Tabela<ResultadoBaldrame> titulo="Vigas baldrame" linhas={K.beams} colunas={colBald} chave={r => r.vb.id} atencao={r => !r.ok} memorial={memo}
        nota="Contínuas sobre blocos, sapatas ou outras baldrames, ou sobre sapata corrida. Impermeabilizar topo e faces antes da primeira fiada." />}
      {K.radiers.length > 0 && <Tabela<ResultadoRadier> titulo="Radier" linhas={K.radiers} colunas={colRadier} chave={r => r.el.id} atencao={r => !r.ok} memorial={r => <MemoChecks memo={r.memo} checks={r.checks} />}
        nota="Executar sobre lastro de brita e lona plástica, com o solo compactado." />}
      {K.settle?.length > 0 && <Tabela<Recalque> titulo="Recalques diferenciais" linhas={K.settle} chave={(x, i) => x.a + x.b + i} atencao={x => !x.ok}
        colunas={[{t: 'Entre', v: x => `${x.a} e ${x.b}`}, {t: 'Δw (mm)', v: x => f2(x.dw), num: true}, {t: 'Distância (m)', v: x => f2(x.L / 100), num: true}, {t: 'Distorção angular', v: x => x.beta > 0 ? '1/' + fmt(1 / x.beta, 0) : '0'}, {t: 'Situação', v: x => x.ok ? <Situacao tom="ok">OK</Situacao> : <Situacao tom="nok">excede</Situacao>}]}
        nota={`Limite 1/${S.fund.blim}. Recalque elástico de sapata rígida (I_w de Perloff), sem redução por embutimento.`} />}
      {K.quant?.length > 0 && (
        <section className="tabela-resultado" aria-label="Quantitativo de fundação">
          <div className="tabela-cab"><h2>Quantitativo de fundação</h2></div>
          <table className="ct" style={{maxWidth: 820}}><thead><tr><th>Item</th><th>Quantidade</th><th className="num">Concreto (m³)</th></tr></thead>
            <tbody>{K.quant.map((q: string[], i: number) => <tr key={i}><td>{q[0]}</td><td>{q[1]}</td><td className="num">{q[2]}</td></tr>)}</tbody></table>
        </section>
      )}
      {avisos.length > 0 && <div className="aviso">{avisos.map((w: string) => <div key={w}>{w}</div>)}</div>}
      <QuadroFerros titulo="Quadro de ferros · fundação" bars={K.bars} resumo={K.resumo} anc={K.anc} />
      <p className="nota">Base: NBR 6122:2019 e NBR 6118:2026. A capacidade do solo e das estacas é dado de entrada (investigação geotécnica).</p>
      <div className="acoes"><button type="button" className="bt-principal" onClick={() => irPara('entregaveis')}>Próxima etapa: Entregáveis →</button></div>
    </div>
  );
}
