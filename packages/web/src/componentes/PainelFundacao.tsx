/*
 * Painel lateral do nível Fundação: elemento selecionado (bloco, sapata, baldrame, radier) com campos e o cálculo
 * dele; sem seleção, o gerador de proposta, a tensão admissível do solo, o cadastro de estacas e a lista do que
 * foi lançado, com as paredes que ficaram sem fundação.
 */
/* eslint-disable @typescript-eslint/no-explicit-any */
import {Notacao} from './ui';
import {fmt, excluirFundacao, editarFundacao, type ElementosFundacao, type TipoFundacao} from '@hxf/core';
import {EST_TIPOS, estType, fundAutoEls, sigEstaca, type Verificacao} from '@hxf/core/motor';
import type {Analise} from '../estado/analise';
import {novoId, ehFundacao, type Sel} from '../estado/lancamento';
import {Campo, Escolha, Dois, Titulo, Aviso} from './Campos';

interface Props {
  sel: Sel | null; A: Analise; S: any;
  setSel: (s: Sel | null) => void;
  editarFund: (fn: (els: ElementosFundacao, fund: any) => void) => void;
  trocar: (N: any) => void;
  /** volta ao primeiro pavimento */
  aoSair: () => void;
  /** rótulo do botão que fecha o elemento (no 3D volta às opções da vista) */
  rotuloVoltar?: string;
}
const LISTA: Record<TipoFundacao, keyof ElementosFundacao> = {bloco: 'blocos', sapata: 'sapatas', baldrame: 'baldrames', radier: 'radiers'};

export function PainelFundacao(p: Props) {
  const els: ElementosFundacao = {blocos: [], sapatas: [], baldrames: [], radiers: [], ...(p.S.fund?.els ?? {})};
  const {sel} = p;
  const o: any = sel && ehFundacao(sel.tipo) ? (els[LISTA[sel.tipo]] as any[]).find(x => x.id === sel.id) : null;
  return (
    <aside className="lateral" aria-label="Propriedades da fundação">
      {o && sel ? <Elemento {...p} tipo={sel.tipo as TipoFundacao} o={o} /> : <Visao {...p} els={els} />}
    </aside>
  );
}

const Verificacoes = ({r}: {r: {checks?: Verificacao[]} | null | undefined}) => r?.checks?.length ? (
  <div className="lista">{r.checks.map((c, i) => <div key={i} className={`aviso ${c.ok ? 'ok' : ''}`}><Notacao t={c.k} />: <Notacao t={c.txt} /></div>)}</div>
) : null;

function Elemento(p: Props & {tipo: TipoFundacao; o: any}) {
  const {tipo, o, A, S} = p, K = A.fund, Fp = S.fund;
  const set = (k: string, v: any) => p.editarFund(els => { const x = (els[LISTA[tipo]] as any[]).find(y => y.id === o.id); if (x) x[k] = v; });
  const voltar = <button type="button" className="bt-secundario" onClick={() => p.setSel(null)}>← {p.rotuloVoltar ?? 'Fundação'}</button>;
  const excluir = <button type="button" className="bt-perigo" onClick={() => { p.editarFund(els => { excluirFundacao(els, tipo, o.id); }); p.setSel(null); }}>Excluir</button>;
  const ortogonal = (k: string) => (v: number) => { const n = {...o, [k]: v}; return n.x1 !== n.x2 && n.y1 !== n.y2 ? 'Precisa ficar horizontal ou vertical' : null; };
  if (tipo === 'bloco') {
    const r = K?.blocks.find((b) => b.el.id === o.id), E = estType(Fp, o.est);
    return <>
      <Titulo nome={`Bloco ${o.name}`} tag="bloco sobre estacas" alerta={r && !r.ok} />
      <div className="form">
        <Dois>
          <Campo rotulo="Nome" texto valor={o.name} aoMudar={v => set('name', v)} />
          <Escolha rotulo="Estacas" valor={String(o.n || 1)} opcoes={[['1', '1 estaca'], ['2', '2 estacas'], ['3', '3 estacas'], ['4', '4 estacas']]} aoMudar={v => set('n', +v)} />
        </Dois>
        <Dois>
          <Campo rotulo="X" sufixo="cm" valor={o.x} aoMudar={v => set('x', v)} />
          <Campo rotulo="Y" sufixo="cm" valor={o.y} aoMudar={v => set('y', v)} />
        </Dois>
        <Escolha rotulo="Tipo de estaca (cadastro)" valor={E.id} opcoes={Fp.estacas.map((e: any) => [e.id, `${e.nome} · Ø${fmt(e.D)} × ${fmt(e.L)} m · ${e.Padm ? fmt(+e.Padm) + ' kN' : 'sem capacidade'}`])} aoMudar={v => set('est', v)} />
        <Escolha rotulo="Alinhamento das estacas" valor={o.dir === 'y' ? 'y' : 'x'} opcoes={[['x', 'Horizontal (x)'], ['y', 'Vertical (y)']]} aoMudar={v => set('dir', v)} />
      </div>
      {r && <dl className="dados">
        <dt>N<sub>k</sub></dt><dd className="num">{fmt(r.Rk)} kN</dd>
        <dt>Estacas</dt><dd>{r.n} lançada(s) · {r.nNeed} necessária(s)</dd>
        <dt>Estaca</dt><dd>{r.E.nome}: Ø{fmt(r.E.D)} × {fmt(r.E.L)} m · {r.E.Pa ? `${fmt(r.E.Pa)} kN` : 'capacidade não informada'}</dd>
        <dt>Bloco</dt><dd className="num">{fmt(r.a!)}×{fmt(r.b!)}×{fmt(r.h!)} cm</dd>
        <dt>Armadura</dt><dd>{r.arm}</dd>
      </dl>}
      <Verificacoes r={r} />
      <div className="acoes">
        {r && r.nNeed! > (+o.n || 1) && r.nNeed! <= 4 && <button type="button" className="bt-principal" onClick={() => set('n', r.nNeed)}>Usar {r.nNeed} estacas</button>}
        {voltar}{excluir}
      </div>
    </>;
  }
  if (tipo === 'sapata') {
    const r = K?.sapatas.find((b) => b.el.id === o.id);
    return <>
      <Titulo nome={`Sapata ${o.name}`} tag="sapata isolada" alerta={r && !r.ok} />
      <div className="form">
        <Campo rotulo="Nome" texto valor={o.name} aoMudar={v => set('name', v)} />
        <Dois>
          <Campo rotulo="X" sufixo="cm" valor={o.x} aoMudar={v => set('x', v)} />
          <Campo rotulo="Y" sufixo="cm" valor={o.y} aoMudar={v => set('y', v)} />
        </Dois>
        <Dois>
          <Campo rotulo="Lado B" sufixo="cm" valor={o.B} vazio ph={r ? `${fmt(r.B)} (auto)` : 'auto'} validar={v => v <= 0 ? 'Maior que zero' : null} aoMudar={v => set('B', v)} />
          <Campo rotulo="Altura h" sufixo="cm" valor={o.h} vazio ph={r ? `${fmt(r.h)} (auto)` : 'auto'} validar={v => v <= 0 ? 'Maior que zero' : null} aoMudar={v => set('h', v)} />
        </Dois>
      </div>
      {r && <dl className="dados">
        <dt>N<sub>k</sub></dt><dd className="num">{fmt(r.Rk)} kN</dd>
        <dt>Dimensões</dt><dd className="num">{fmt(r.B)}×{fmt(r.B)}×{fmt(r.h)} cm</dd>
        <dt>σ no solo</dt><dd className="num">{fmt(r.sigE)} kPa (adm. {fmt(Fp.sigma)})</dd>
        {r.w != null && <><dt>Recalque</dt><dd className="num">{fmt(r.w)} mm</dd></>}
        <dt>Armadura</dt><dd>{r.mt?.txt} nas 2 direções</dd>
      </dl>}
      <Verificacoes r={r} />
      <div className="acoes">{voltar}{excluir}</div>
    </>;
  }
  if (tipo === 'baldrame') {
    const r = K?.beams.find((b) => b.vb.id === o.id);
    return <>
      <Titulo nome={`Baldrame ${o.name}`} tag={o.corrida ? 'sobre sapata corrida' : 'viga baldrame'} alerta={r && !r.ok} />
      <div className="form">
        <Campo rotulo="Nome" texto valor={o.name} aoMudar={v => set('name', v)} />
        <Dois>
          <Campo rotulo="Largura b" sufixo="cm" valor={o.b} vazio faixa="bB" ph={`${fmt(Fp.bB)} (padrão)`} aoMudar={v => set('b', v)} />
          <Campo rotulo="Altura h" sufixo="cm" valor={o.h} vazio faixa="hB" ph={`${fmt(Fp.hB)} (padrão)`} aoMudar={v => set('h', v)} />
        </Dois>
        <Dois><Campo rotulo="X inicial" sufixo="cm" valor={o.x1} validar={ortogonal('x1')} aoMudar={v => set('x1', v)} /><Campo rotulo="Y inicial" sufixo="cm" valor={o.y1} validar={ortogonal('y1')} aoMudar={v => set('y1', v)} /></Dois>
        <Dois><Campo rotulo="X final" sufixo="cm" valor={o.x2} validar={ortogonal('x2')} aoMudar={v => set('x2', v)} /><Campo rotulo="Y final" sufixo="cm" valor={o.y2} validar={ortogonal('y2')} aoMudar={v => set('y2', v)} /></Dois>
        <label className="check"><input type="checkbox" checked={!!o.corrida} onChange={e => set('corrida', e.target.checked)} />Sobre sapata corrida (apoio contínuo no solo)</label>
        {o.corrida && <Campo rotulo="Largura da sapata corrida" sufixo="cm" valor={o.Bc} vazio ph={r?.Bc ? `${fmt(r.Bc)} (auto)` : 'auto'} validar={v => v <= 0 ? 'Maior que zero' : null} aoMudar={v => set('Bc', v)} />}
      </div>
      {r && (r.corr
        ? <dl className="dados"><dt>Carga</dt><dd>{fmt(r.N)} kN · q<sub>k</sub> máx. {fmt(r.qk!)} kN/m</dd><dt>Sapata corrida</dt><dd>{fmt(r.Bc!)} × {fmt(r.hc!)} cm · {r.mt?.txt}</dd><dt>Baldrame</dt><dd>{r.inf?.txt} por face · {r.est?.txt}</dd></dl>
        : <dl className="dados"><dt>Carga</dt><dd className="num">{fmt(r.N)} kN</dd><dt>Apoios</dt><dd>{r.nApoios ? `${r.nApoios} · vão máx. ${fmt(r.vmax! / 100)} m` : '—'}</dd><dt>M⁺_d / M⁻_d</dt><dd className="num">{fmt(r.Mp! / 100)} / {fmt(r.Mn! / 100)} kN·m</dd><dt>Inferior / superior</dt><dd>{r.inf?.txt} / {r.sup?.txt}</dd><dt>Estribos</dt><dd>{r.est ? r.est.txt : '—'}</dd></dl>)}
      <Verificacoes r={r} />
      <p className="vazio">A baldrame se apoia nos blocos e sapatas sob o eixo dela, ou na ponta sobre outra baldrame. Com sapata corrida, o apoio é contínuo no solo.</p>
      <div className="acoes">{voltar}{excluir}</div>
    </>;
  }
  const r = K?.radiers.find((b) => b.el.id === o.id);
  return <>
    <Titulo nome={`Radier ${o.name}`} tag="radier" alerta={r && !r.ok} />
    <div className="form">
      <Dois>
        <Campo rotulo="Nome" texto valor={o.name} aoMudar={v => set('name', v)} />
        <Campo rotulo="Espessura" sufixo="cm" valor={o.h} vazio faixa="radH" ph={`${fmt(Fp.radH)} (padrão)`} aoMudar={v => set('h', v)} />
      </Dois>
      <Dois><Campo rotulo="X inicial" sufixo="cm" valor={o.x1} aoMudar={v => set('x1', v)} /><Campo rotulo="Y inicial" sufixo="cm" valor={o.y1} aoMudar={v => set('y1', v)} /></Dois>
      <Dois><Campo rotulo="X final" sufixo="cm" valor={o.x2} aoMudar={v => set('x2', v)} /><Campo rotulo="Y final" sufixo="cm" valor={o.y2} aoMudar={v => set('y2', v)} /></Dois>
    </div>
    {r && <dl className="dados">
      <dt>Área</dt><dd className="num">{fmt(r.A)} m²</dd>
      {r.Nw != null && <><dt>Cargas das paredes</dt><dd className="num">{fmt(r.Nw)} kN</dd></>}
      {!r.molas && r.smed != null && <><dt>σ méd. / máx.</dt><dd className="num">{fmt(r.smed)} / {fmt(r.smax)} kPa</dd></>}
    </dl>}
    <Verificacoes r={r} />
    <div className="acoes">
      {r?.hSug && <button type="button" className="bt-principal" onClick={() => set('h', r.hSug)}>Usar h = {r.hSug} cm</button>}
      {voltar}{excluir}
    </div>
  </>;
}

function Visao(p: Props & {els: ElementosFundacao}) {
  const {A, S, els} = p, K = A.fund, Fp = S.fund;
  const nEl = els.blocos.length + els.sapatas.length + els.baldrames.length + els.radiers.length;
  const gerar = (tipo: string, modo?: string) => {
    if (!A.alv) return;
    const g = fundAutoEls(S, A.pag, A.alv, tipo, modo);
    p.trocar(editarFundacao(S, (e, fund) => { Object.assign(e, g); fund.tipo = tipo; if (modo) fund.sapModo = modo; }));
    p.setSel(null);
  };
  const setFund = (k: string, v: any) => p.editarFund((_, fund) => { fund[k] = v; });
  const setEst = (id: string, k: string, v: any) => p.editarFund((_, fund) => { const e = fund.estacas.find((x: any) => x.id === id); if (e) e[k] = v; });
  const usadas = (id: string) => els.blocos.filter(b => estType(Fp, b.est).id === id).reduce((a, b) => a + (+b.n || 1), 0);
  const linha = (t: TipoFundacao, o: any, desc: string, r: any) => (
    <button key={o.id} type="button" className="item" onClick={() => p.setSel({tipo: t, id: o.id})}>
      <span>{o.name}{r && !r.ok ? <b style={{color: 'var(--vermelho)'}}> ✗</b> : ''}</span><small>{desc}</small>
    </button>
  );
  return <>
    <Titulo nome="Fundação" tag="nível" />
    {A.calculoBloqueado && <Aviso>{A.calculoBloqueado} A fundação pode ser lançada, mas não é calculada.</Aviso>}
    <section className="cartao">
      <div className="rotulo">Gerar proposta automática</div>
      <p className="vazio" style={{margin: 0}}>Substitui o que está lançado (Ctrl+Z desfaz). Depois edite na planta.</p>
      <div className="acoes">
        <button type="button" className="bt-secundario" disabled={!A.alv} onClick={() => gerar('estaca')}>Blocos e estacas</button>
        <button type="button" className="bt-secundario" disabled={!A.alv} onClick={() => gerar('sapata', 'isolada')}>Sapatas isoladas</button>
        <button type="button" className="bt-secundario" disabled={!A.alv} onClick={() => gerar('sapata', 'corrida')}>Sapatas corridas</button>
        <button type="button" className="bt-secundario" disabled={!A.alv} onClick={() => gerar('radier')}>Radier</button>
      </div>
    </section>
    <section className="cartao">
      <div className="rotulo">Solo</div>
      <Campo rotulo="Tensão admissível (sapatas e radier)" sufixo="kPa" valor={Fp.sigma} faixa="sigma" aoMudar={v => setFund('sigma', v)} />
      <p className="vazio" style={{margin: 0}}>Dado da investigação geotécnica (NBR 6122): o programa não calcula a capacidade do solo nem das estacas.</p>
    </section>
    <section className="cartao">
      <div className="rotulo">Estacas ({Fp.estacas.length} tipo(s))</div>
      {Fp.estacas.map((e: any) => {
        const T = EST_TIPOS[e.tipo] ?? EST_TIPOS.escavada!, sg = sigEstaca(T, S.conc?.nbr2026 !== false), Pstr = sg ? sg / 10 * Math.PI * e.D * e.D / 4 : null, n = usadas(e.id), padrao = e.id === Fp.estDef;
        return (
          <div key={e.id} className="estaca">
            <Dois>
              <Campo rotulo="Nome" texto valor={e.nome} aoMudar={v => setEst(e.id, 'nome', v)} />
              <Escolha rotulo="Tipo" valor={e.tipo} opcoes={Object.entries(EST_TIPOS).map(([k, t]) => [k, t.nome])} aoMudar={v => setEst(e.id, 'tipo', v)} />
            </Dois>
            <Dois>
              <Campo rotulo="Ø" sufixo="cm" valor={e.D} faixa="D" aoMudar={v => setEst(e.id, 'D', v)} />
              <Campo rotulo="Comprimento" sufixo="m" valor={e.L} faixa="L" aoMudar={v => setEst(e.id, 'L', v)} />
            </Dois>
            <Campo rotulo="Capacidade de carga (obrigatória)" sufixo="kN" valor={e.Padm} vazio faixa="Padm" ph="informar" aoMudar={v => setEst(e.id, 'Padm', v)} />
            <span className="vazio">Limite estrutural: {Pstr ? `${fmt(Pstr)} kN` : 'conforme o fabricante'}{Pstr && +e.Padm > Pstr ? ' — capacidade acima do limite' : ''} · {n} estaca(s) no projeto</span>
            <div className="acoes">
              {padrao ? <span className="tag">padrão para novos blocos</span> : <button type="button" className="bt-secundario" onClick={() => setFund('estDef', e.id)}>Usar como padrão</button>}
              {Fp.estacas.length > 1 && !n && <button type="button" className="bt-perigo" onClick={() => p.editarFund((_, fund) => { fund.estacas = fund.estacas.filter((x: any) => x.id !== e.id); if (fund.estDef === e.id) fund.estDef = fund.estacas[0].id; })}>Excluir tipo</button>}
            </div>
          </div>
        );
      })}
      <div className="acoes"><button type="button" className="bt-secundario" onClick={() => p.editarFund((_, fund) => {
        const base = fund.estacas.find((x: any) => x.id === fund.estDef) ?? fund.estacas[0];
        let k = 0; fund.estacas.forEach((x: any) => { const m = /^E(\d+)$/.exec(x.nome); if (m) k = Math.max(k, +m[1]!); });
        fund.estacas.push({...base, id: novoId(), nome: `E${k + 1}`, Padm: null});
      })}>+ Tipo de estaca</button></div>
    </section>
    <section className="cartao">
      <div className="rotulo">Elementos ({nEl})</div>
      <div className="lista">
        {els.radiers.map(x => linha('radier', x, `radier · h ${fmt(x.h ?? Fp.radH)}`, K?.radiers.find((r) => r.el.id === x.id)))}
        {els.baldrames.map(x => linha('baldrame', x, `baldrame${x.corrida ? ' + sapata corrida' : ''}`, K?.beams.find((r) => r.vb.id === x.id)))}
        {els.blocos.map(x => { const r = K?.blocks.find((b) => b.el.id === x.id); return linha('bloco', x, `bloco · ${x.n || 1} estaca(s)${r ? ` · ${fmt(r.Rk)} kN` : ''}`, r); })}
        {els.sapatas.map(x => { const r = K?.sapatas.find((b) => b.el.id === x.id); return linha('sapata', x, `sapata${r ? ` ${fmt(r.B)} · ${fmt(r.Rk)} kN` : ''}`, r); })}
        {!nEl && <span className="vazio">Nada lançado. Use as ferramentas (K bloco, S sapata, B baldrame, R radier) ou gere uma proposta.</span>}
      </div>
    </section>
    {K && (K.free?.length || K.warn?.length) ? (
      <Aviso>
        {(K.free ?? []).length > 0 && <div><b>Paredes sem fundação:</b> {K.free.map((f) => `${f.label} (${fmt(f.N)} kN)`).join(', ')}</div>}
        {(K.warn ?? []).filter((w: string) => !/sem fundação embaixo/.test(w)).map((w: string, i: number) => <div key={i}>{w}</div>)}
      </Aviso>
    ) : K && nEl ? <Aviso ok>Todos os elementos atendem e todas as paredes têm fundação.</Aviso> : null}
    {K?.Nwalls != null && <p className="vazio">Cargas características das paredes na base do {S.floors[0].name}: {fmt(K.Nwalls)} kN.</p>}
    <div className="acoes"><button type="button" className="bt-secundario" onClick={p.aoSair}>← Voltar ao {S.floors[0].name}</button></div>
  </>;
}
