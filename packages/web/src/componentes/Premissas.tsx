/*
 * Página de Premissas do projeto (proposta de UX, item 4): todos os parâmetros numa página, por grupo, com modo
 * Essenciais / Todas, busca, valor padrão ao lado, destaque e "restaurar" no que foi alterado e a norma de
 * referência. O catálogo, os padrões e as validações vêm do core (premissas.ts).
 */
/* eslint-disable @typescript-eslint/no-explicit-any */
import {useMemo, useState} from 'react';
import {
  GRUPOS, visiveis, valorDe, padraoDe, alterada, validar, avisoDe, definirPremissa, restaurarPremissa, buscarPremissas, opcoesDe,
  fmt, ativarPeca, avisosPecas, type Premissa
} from '@hxf/core';
import {Campo} from './Campos';
import {Ic, ICONES, Notacao} from './ui';

/** edições das normas usadas pelo programa (lista no rodapé da navegação) */
const EDICOES = 'NBR 16868-1:2020 · NBR 6118:2026 · NBR 6122:2022 · NBR 6123:2023 · NBR 6120:2019 · NBR 8681:2003';

interface Props { S: any; trocar: (N: any) => void; aoFechar: () => void; /** busca vinda do Ctrl K */ buscaInicial?: string; }

/** valor para leitura (padrão ao lado do campo) */
function texto(S: any, p: Premissa, v: unknown): string {
  if (v === null || v === undefined || v === '') return p.vazio ? 'não informado' : '—';
  if (p.tipo === 'booleano') return v ? 'sim' : 'não';
  if (p.tipo === 'opcoes') return opcoesDe(S, p).find(([k]) => k === String(v))?.[1] ?? String(v);
  if (typeof v === 'number') return `${fmt(v)}${p.unidade ? ' ' + p.unidade : ''}`;
  return String(v);
}

export function Premissas({S, trocar, aoFechar, buscaInicial = ''}: Props) {
  const [modo, setModo] = useState<'essenciais' | 'todas'>('essenciais');
  const [busca, setBusca] = useState(buscaInicial);
  const [soAlteradas, setSoAlteradas] = useState(false);
  const todas = useMemo(() => visiveis(S), [S]);
  const nAlt = todas.filter(p => alterada(S, p)).length;
  const lista = useMemo(() => {
    let l = busca.trim() ? buscarPremissas(todas, busca) : modo === 'essenciais' ? todas.filter(p => p.essencial) : todas;
    if (soAlteradas) l = l.filter(p => alterada(S, p));
    return l;
  }, [todas, busca, modo, soAlteradas, S]);
  const grupos = GRUPOS.map(g => ({...g, itens: lista.filter(p => p.grupo === g.id)})).filter(g => g.itens.length);
  const gravar = (id: string, v: unknown) => trocar(definirPremissa(S, id, v as any));
  /** rola só o corpo da página até o grupo (scrollIntoView rolaria também a janela e esconderia o cabeçalho) */
  const irGrupo = (id: string) => {
    const corpo = document.querySelector<HTMLElement>('.premissas-corpo'), el = document.getElementById(`premissa-${id}`), topo = corpo?.querySelector<HTMLElement>('.premissas-topo');
    if (corpo && el) corpo.scrollTo({top: el.offsetTop - (topo?.offsetHeight ?? 0) - 8, behavior: 'smooth'});
  };

  return (
    <div className="premissas">
      <nav className="premissas-nav" aria-label="Grupos de premissas">
        <button type="button" className="bt-secundario" onClick={aoFechar}>← Voltar ao desenho</button>
        <div className="rotulo" style={{margin: '12px 10px 4px'}}>Grupos</div>
        {GRUPOS.map(g => {
          const n = lista.filter(p => p.grupo === g.id).length, a = todas.filter(p => p.grupo === g.id && alterada(S, p)).length;
          return <a key={g.id} href={`#premissa-${g.id}`} className={n ? '' : 'apagado'} onClick={e => { e.preventDefault(); irGrupo(g.id); }}>
            <span>{g.nome}</span>{a > 0 && <span className="nav-alterada" aria-label={`${a} alterada(s)`}><i aria-hidden />{a} {a === 1 ? 'alterada' : 'alteradas'}</span>}
          </a>;
        })}
        <div className="edicoes"><strong>Edições das normas</strong><span>{EDICOES}</span></div>
      </nav>
      <section className="premissas-corpo" aria-label="Premissas do projeto">
        <header className="premissas-topo">
          <div>
            <h1>Premissas do projeto</h1>
            <p className="vazio" style={{margin: 0}}>Parâmetros usados na paginação e no cálculo. Cada laje, parede e elemento pode ter valores próprios no painel dele.</p>
          </div>
          <div className="premissas-filtros">
            <div className="seletor" role="group" aria-label="Quais premissas mostrar">
              <button type="button" aria-pressed={modo === 'essenciais' && !busca} onClick={() => { setModo('essenciais'); setBusca(''); }}>Essenciais</button>
              <button type="button" aria-pressed={modo === 'todas' && !busca} onClick={() => { setModo('todas'); setBusca(''); }}>Todas ({todas.length})</button>
            </div>
            <label className="campo busca"><span className="sr">Buscar premissa</span><span className="busca-ic" aria-hidden><Ic tam={16} d={ICONES.busca} /></span><input type="search" placeholder="Buscar (ex.: vento, cobrimento, 6118)" value={busca} onChange={e => setBusca(e.target.value)} /></label>
            <label className="check"><input type="checkbox" checked={soAlteradas} onChange={e => setSoAlteradas(e.target.checked)} />Só as alteradas ({nAlt})</label>
          </div>
        </header>
        {!grupos.length && <p className="vazio">Nenhuma premissa encontrada{busca ? ` para "${busca}"` : ''}.</p>}
        {grupos.map(g => (
          <section key={g.id} id={`premissa-${g.id}`} className="premissas-grupo" aria-labelledby={`t-${g.id}`}>
            <header className="premissas-grupo-cab"><h2 id={`t-${g.id}`}>{g.nome}</h2><p>{g.descricao}</p></header>
            {g.id === 'sistema' && <div className="premissas-grupo-extra"><Pecas S={S} trocar={trocar} /></div>}
            {g.id === 'fundacoes' && <p className="vazio premissas-grupo-extra" style={{fontSize: 13}}>Estacas (tipos e capacidade de carga) e tensão admissível também ficam no painel do nível Fundação.</p>}
            {g.itens.map(p => <Linha key={p.id} S={S} p={p} gravar={gravar} restaurar={() => trocar(restaurarPremissa(S, p.id))} />)}
          </section>
        ))}
      </section>
    </div>
  );
}

function Linha({S, p, gravar, restaurar}: {S: any; p: Premissa; gravar: (id: string, v: unknown) => void; restaurar: () => void}) {
  const v = valorDe(S, p), pad = padraoDe(S, p), alt = alterada(S, p), aviso = avisoDe(S, p);
  let campo;
  if (p.tipo === 'booleano') campo = (
    <label className="chave"><button type="button" role="switch" aria-checked={!!v} aria-label={p.rotulo} onClick={() => gravar(p.id, !v)}><i aria-hidden /></button>{v ? 'Sim' : 'Não'}</label>
  );
  else if (p.tipo === 'opcoes') campo = <select aria-label={p.rotulo} value={String(v ?? '')} onChange={e => gravar(p.id, e.target.value)}>{opcoesDe(S, p).map(([k, r]) => <option key={k} value={k}>{r}</option>)}</select>;
  else campo = <Campo rotulo={p.rotulo} valor={v as any} texto={p.tipo === 'texto'} vazio={p.vazio} ph={p.vazio ? 'não informado' : undefined} sufixo={undefined}
    validar={x => validar(S, p, x)} aoMudar={x => gravar(p.id, x)} />;
  return (
    <div className={`premissa ${alt ? 'alterada' : ''}`}>
      <div className="premissa-txt">
        <strong><Notacao t={p.rotulo} />{p.unidade && <small> ({p.unidade})</small>}</strong>
        {p.ajuda && <span><Notacao t={p.ajuda} /></span>}
        {p.norma && <span className="norma">{p.norma}</span>}
        {aviso && <span className="premissa-aviso" role="status"><Notacao t={aviso} /></span>}
      </div>
      <div className="premissa-campo" aria-label={p.rotulo}>{campo}</div>
      <div className="premissa-padrao">
        {alt ? <><span>alterada · padrão {texto(S, p, pad)}</span><button type="button" className="bt-link" onClick={restaurar}>Restaurar</button></> : <span>padrão</span>}
      </div>
    </div>
  );
}

/** peças da família em uso no projeto: clique para ligar ou desligar (a paginação só usa as ligadas) */
function Pecas({S, trocar}: {S: any; trocar: (N: any) => void}) {
  const t = S.config.t ?? 14;
  const grupos: [string | null, string, any[]][] = [[null, `Linha ${fmt(t)} (paredes de ${fmt(t)} cm)`, S.config.blocks ?? []],
    ...Object.entries(S.config.lines ?? {}).filter(([e]) => Math.abs(+e - t) > 0.01).map(([e, bs]) => [e, `Linha ${fmt(+e)}`, bs as any[]] as [string, string, any[]])];
  const avisos = avisosPecas(S.config);
  return (
    <div className="pecas-uso">
      {grupos.map(([e, rot, bs]) => (
        <fieldset key={rot} className="pecas">
          <legend>{rot}</legend>
          {bs.map((b: any) => { const on = e == null ? !!b.active : b.active !== false; return (
            <label key={b.name + b.L} className={`peca-chave ${on ? 'ligada' : ''}`}>
              <input type="checkbox" checked={on} onChange={ev => trocar(ativarPeca(S, e, b.name, ev.target.checked))} />
              {b.name}{b.uso ? ` · ${b.uso === 'L' ? 'canto' : 'encontro T'}` : ''}
            </label>); })}
        </fieldset>
      ))}
      {avisos.map(a => <div key={a} className="aviso">{a}</div>)}
    </div>
  );
}
