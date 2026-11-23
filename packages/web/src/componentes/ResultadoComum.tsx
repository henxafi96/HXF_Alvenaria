/*
 * Peças comuns das páginas de resultado (proposta de UX, item 5): conclusão em linguagem direta, cartões de
 * síntese, faixa de premissas usadas, tabela filtrada no que precisa de atenção (colunas essenciais/todas,
 * memorial ao clicar) e situação de cada linha.
 */
/* eslint-disable @typescript-eslint/no-explicit-any */
import {comNotacao, Notacao, notacaoHtml} from './ui';
import {Fragment, useState, type ReactNode} from 'react';
import {fmt, premissa, valorDe, opcoesDe, alterada} from '@hxf/core';
import type {LinhaFerro, ResultadoConcreto} from '@hxf/core/motor';

export const f3 = (v: number | null | undefined): string => (v == null || !Number.isFinite(v) ? '—' : fmt(v, 3));
/** contagem com separador de milhar (1.227) */
export const milhar = (n: number): string => Math.round(n).toLocaleString('pt-BR');
export const f2 = (v: number | null | undefined): string => (v == null || !Number.isFinite(v) ? '—' : fmt(v));

export type Tom = 'ok' | 'arm' | 'nok' | 'info';
export const Situacao = ({tom, children}: {tom: Tom; children: ReactNode}) => <span className={`st ${tom}`}>{children}</span>;
/** situação padrão dos elementos de concreto e fundação: não atende / conferir / OK */
export const situacaoPadrao = (r: {ok?: boolean; pend?: boolean}) => !r.ok ? <Situacao tom="nok">não atende</Situacao> : r.pend ? <Situacao tom="arm">conferir</Situacao> : <Situacao tom="ok">OK</Situacao>;

const SITUACAO: Record<Tom, string> = {ok: 'Tudo atende', arm: 'Pede atenção', nok: 'Não atende', info: ''};
/** abertura da página: etapa e situação, título em linguagem direta, texto e ações à direita */
export function Conclusao({tom, titulo, texto, acao, etapa}: {tom: Tom; titulo: string; texto?: ReactNode; acao?: ReactNode; etapa?: string}) {
  return (
    <header className={`conclusao ${tom}`}>
      <div className="min-w-0 flex-[999_1_520px]">
        {(etapa || SITUACAO[tom]) && <span className="conclusao-etapa">{SITUACAO[tom] && <><i aria-hidden />{SITUACAO[tom]}</>}{etapa && SITUACAO[tom] ? ' · ' : ''}{etapa}</span>}
        <h1>{comNotacao(titulo)}</h1>{texto && <p>{comNotacao(texto)}</p>}
      </div>
      {acao && <div className="flex flex-wrap gap-2">{acao}</div>}
    </header>
  );
}

export function Cartoes({itens}: {itens: {valor: ReactNode; rotulo: string; tom?: Tom}[]}) {
  return <div className="sinteses">{itens.map(c => <div key={c.rotulo} className={`sintese ${c.tom ?? ''}`}><strong className="num">{c.valor}</strong><span>{comNotacao(c.rotulo)}</span></div>)}</div>;
}

/** faixa com as premissas que governam o resultado e o atalho para mudá-las */
export function PremissasUsadas({S, ids, aoEditar}: {S: any; ids: string[]; aoEditar: () => void}) {
  const itens = ids.map(id => premissa(id)).filter(Boolean).filter(p => !p!.quando || p!.quando(S)) as NonNullable<ReturnType<typeof premissa>>[];
  const txt = (p: (typeof itens)[number]) => {
    const v = valorDe(S, p);
    if (p.tipo === 'booleano') return v ? 'sim' : 'não';
    if (p.tipo === 'opcoes') return (opcoesDe(S, p).find(([k]) => k === String(v))?.[1] ?? String(v)).split(' (')[0]!.split(' · ')[0];
    return v == null ? 'não informado' : typeof v === 'number' ? `${fmt(v)}${p.unidade ? ' ' + p.unidade : ''}` : String(v);
  };
  return (
    <div className="premissas-usadas" aria-label="Premissas usadas">
      <span className="rotulo">Premissas usadas</span>
      {itens.map(p => <span key={p.id} className={`chip ${alterada(S, p) ? 'alterada' : ''}`} title={p.norma}><Notacao t={p.rotulo.split(' (')[0]} />: <b><Notacao t={txt(p)} /></b></span>)}
      <button type="button" className="bt-link" onClick={aoEditar}>Editar premissas</button>
    </div>
  );
}

export interface Coluna<T> { t: string; v: (r: T) => ReactNode; ess?: boolean; num?: boolean; }
/**
 * Tabela de resultados: começa mostrando só as linhas que pedem atenção (quando há alguma), com as colunas
 * essenciais; clicar numa linha abre o memorial dela.
 */
export function Tabela<T>({titulo, nota, linhas, colunas, chave, atencao, memorial, vazio, extra}: {
  titulo: string; nota?: ReactNode; linhas: T[]; colunas: Coluna<T>[]; chave: (r: T, i: number) => string;
  atencao?: (r: T) => boolean; memorial?: (r: T) => ReactNode; vazio?: string; extra?: ReactNode;
}) {
  const nAt = atencao ? linhas.filter(atencao).length : 0;
  const [soAtencao, setSoAtencao] = useState(nAt > 0);
  const [todas, setTodas] = useState(false);
  const [abertos, setAbertos] = useState<Set<string>>(new Set());
  const cols = todas ? colunas : colunas.filter(c => c.ess !== false);
  const vis = soAtencao && atencao ? linhas.filter(atencao) : linhas;
  const temOcultas = colunas.some(c => c.ess === false);
  return (
    <section className="tabela-resultado" aria-label={titulo}>
      <div className="tabela-cab">
        <h2>{titulo} <small>{linhas.length}</small></h2>
        <div className="acoes">
          {atencao && linhas.length > 0 && (
            <div className="seletor leve" role="group" aria-label={`Filtro de ${titulo}`}>
              <button type="button" aria-pressed={soAtencao} onClick={() => setSoAtencao(true)} disabled={!nAt}>Precisa de atenção ({nAt})</button>
              <button type="button" aria-pressed={!soAtencao} onClick={() => setSoAtencao(false)}>Todos</button>
            </div>
          )}
          {temOcultas && <label className="check"><input type="checkbox" checked={todas} onChange={e => setTodas(e.target.checked)} />Todas as colunas</label>}
          {extra}
        </div>
      </div>
      {!linhas.length ? <p className="vazio">{vazio ?? 'Nada para mostrar.'}</p>
        : !vis.length ? <p className="vazio">Nada precisa de atenção aqui. <button type="button" className="bt-link" onClick={() => setSoAtencao(false)}>Ver todos</button></p>
        : (
          <div className="rolagem">
            <table className="ct">
              <thead><tr>{cols.map(c => <th key={c.t} className={c.num ? 'num' : undefined}><Notacao t={c.t} /></th>)}</tr></thead>
              <tbody>
                {vis.map((r, i) => {
                  const k = chave(r, i), on = abertos.has(k);
                  return (
                    <Fragment key={k}>
                      <tr className={memorial ? 'clicavel' : undefined} aria-expanded={memorial ? on : undefined} tabIndex={memorial ? 0 : undefined}
                        onClick={() => memorial && setAbertos(s => { const n = new Set(s); if (n.has(k)) n.delete(k); else n.add(k); return n; })}
                        onKeyDown={e => { if (memorial && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); (e.currentTarget as HTMLElement).click(); } }}>
                        {cols.map(c => <td key={c.t} className={c.num ? 'num' : undefined}>{comNotacao(c.v(r))}</td>)}
                      </tr>
                      {on && memorial && <tr className="memorial"><td colSpan={cols.length}>{memorial(r)}</td></tr>}
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      {nota && <p className="nota">{nota}</p>}
    </section>
  );
}

/** memorial em linhas de texto (motor: r.memo) e verificações (r.checks) */
export function MemoChecks({memo, checks}: {memo?: string[]; checks?: {k: string; ok: boolean; txt: string; arm?: boolean}[]}) {
  return (
    <div className="memo">
      {(memo ?? []).map((m, i) => <div key={i} dangerouslySetInnerHTML={{__html: notacaoHtml(m)}} />)}
      {(checks ?? []).map((c, i) => <div key={'c' + i} className={c.ok ? (c.arm ? 'arm' : 'ok') : 'nok'}>{c.ok ? (c.arm ? '◐' : '✓') : '✗'} <b><Notacao t={c.k} /></b>: <Notacao t={c.txt} /></div>)}
    </div>
  );
}

/** quadro de ferros, resumo do aço e ancoragens (concreto e fundação) */
export function QuadroFerros({titulo, bars, resumo, trel, anc}: {titulo: string; bars: LinhaFerro[]; resumo?: ResultadoConcreto['resumo']; trel?: ResultadoConcreto['trel']; anc?: ResultadoConcreto['anc']}) {
  if (!bars?.length && !trel?.length) return null;
  const tot = (resumo ?? []).reduce((a: number, r) => a + r.kg, 0);
  const d = (v: number) => fmt(v).replace(/,0+$/, '');
  return (
    <details className="tabela-resultado">
      <summary><h2 style={{display: 'inline'}}>{titulo}</h2> <span className="vazio">· {fmt(tot)} kg{trel?.length ? ` + ${fmt(trel.reduce((a: number, t) => a + t.m, 0))} m de treliça` : ''}</span></summary>
      <div className="rolagem">
        <table className="ct">
          <thead><tr><th>Elemento</th><th>Pos.</th><th>Aço</th><th>Bitola</th><th className="num">Quant.</th><th className="num">Comp. unit. (cm)</th><th className="num">Comp. total (m)</th><th>Observação</th></tr></thead>
          <tbody>
            {bars.map((r, i) => <tr key={i}><td>{r.el}</td><td>{r.pos}</td><td>{r.aco}</td><td>Ø{d(r.phi)}</td><td className="num">{r.n}</td><td className="num">{r.comp}</td><td className="num">{fmt(r.tot)}</td><td><Notacao t={r.obs} /></td></tr>)}
            {(trel ?? []).map((t, i) => <tr key={'t' + i}><td>{t.el}</td><td>—</td><td>CA-60</td><td>{t.nome}</td><td className="num">{t.n}</td><td className="num">{Math.ceil(t.comp)}</td><td className="num">{fmt(t.m)}</td><td>treliça</td></tr>)}
          </tbody>
        </table>
      </div>
      {resumo?.length ? <table className="ct" style={{maxWidth: 560, marginTop: 12}}>
        <thead><tr><th>Aço</th><th>Bitola</th><th className="num">Comprimento (m)</th><th className="num">Peso (kg)</th></tr></thead>
        <tbody>{resumo.map((r, i) => <tr key={i}><td>{r.aco}</td><td>Ø{d(r.phi)}</td><td className="num">{fmt(r.m)}</td><td className="num">{fmt(r.kg)}</td></tr>)}<tr className="tot"><td colSpan={3}>Total (sem perdas)</td><td className="num">{fmt(tot)}</td></tr></tbody>
      </table> : null}
      {anc?.length ? <>
        <h3 style={{marginTop: 16}}>Ancoragem e emendas <small className="vazio">NBR 6118, 9.4.2 e 9.5.2</small></h3>
        <table className="ct" style={{maxWidth: 760}}>
          <thead><tr><th>Bitola</th><th className="num">ℓ<sub>b</sub> boa aderência (cm)</th><th className="num">ℓ<sub>b</sub> má aderência</th><th className="num">ℓ<sub>b,nec</sub> com gancho</th><th className="num">traspasse 50%</th><th className="num">traspasse 100%</th></tr></thead>
          <tbody>{anc.map((a) => <tr key={a.d}><td>Ø{d(a.d)}</td><td className="num">{a.lb}</td><td className="num">{a.lbm}</td><td className="num">{a.lbg}</td><td className="num">{a.l50}</td><td className="num">{a.l100}</td></tr>)}</tbody>
        </table>
      </> : null}
      <p className="nota">Comprimentos com ganchos e emendas, sem perdas de corte. Pavimentos tipo já multiplicados pelas repetições.</p>
    </details>
  );
}
