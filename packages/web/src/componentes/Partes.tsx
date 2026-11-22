/* Componentes da área de trabalho: cabeçalho, etapas, ferramentas, seletor de vista, painéis laterais e pendências. */
/* eslint-disable @typescript-eslint/no-explicit-any */
import type {ReactNode} from 'react';
import {fmt} from '@hxf/core';
import type {Linha, ResultadoPaginacao} from '@hxf/core/motor';
import type {Analise, Etapa, EtapaId, Gravidade, Pendencia} from '../estado/analise';
import type {Opcoes3D} from '../vistas/Vista3D';
import {FERRAMENTAS, type FerramentaId} from '../estado/lancamento';

const Icone = ({d, tam = 16}: {d: ReactNode; tam?: number}) => <svg aria-hidden="true" width={tam} height={tam} viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth={1.6}>{d}</svg>;

/**
 * Cabeçalho: projeto, exemplos, premissas e arquivo. `aoSalvarComo` e `recentes` só vêm no app desktop; no navegador,
 * Salvar baixa o arquivo.
 */
export function Cabecalho({nome, detalhe, alterado, aoAbrir, aoExemplo, aoSalvar, aoSalvarComo, recentes, aoRecente, aoPremissas, premissas}: {
  nome: string; detalhe: string; alterado?: boolean; aoAbrir: () => void; aoExemplo: (k: string) => void; aoSalvar: () => void;
  aoSalvarComo?: () => void; recentes?: string[]; aoRecente?: (caminho: string) => void; aoPremissas: () => void; premissas: boolean;
}) {
  return (
    <header className="cab">
      <div className="logo"><b>HXF</b> Alvenaria</div>
      <div className="cab-projeto"><strong>{nome}{alterado ? <span className="alterado" title="Alterações não salvas"> *</span> : null}</strong><span>{detalhe}</span></div>
      <div className="cab-acoes">
        <select className="bt-cab" aria-label="Abrir um exemplo" onChange={e => { if (e.target.value) aoExemplo(e.target.value); e.target.value = ''; }} defaultValue="">
          <option value="" disabled>Novo ou exemplo…</option><option value="assistente">Novo projeto (assistente)…</option><option value="vazio">Projeto vazio (mesma família)</option><option value="casa-29">Casa térrea (família 29)</option><option value="sobrado-blc39">Sobrado com 3 pavimentos (família 39 comercial)</option>
        </select>
        <button type="button" className="bt-cab" aria-pressed={premissas} onClick={aoPremissas}>Premissas</button>
        {recentes && recentes.length > 0 && aoRecente && (
          <select className="bt-cab" aria-label="Abrir um projeto recente" defaultValue="" onChange={e => { if (e.target.value) aoRecente(e.target.value); e.target.value = ''; }}>
            <option value="" disabled>Recentes…</option>
            {recentes.map(c => <option key={c} value={c} title={c}>{c.split(/[\\/]/).pop()}</option>)}
          </select>
        )}
        <button type="button" className="bt-cab" onClick={aoAbrir} title="Ctrl+O">Abrir projeto</button>
        {aoSalvarComo && <button type="button" className="bt-cab" onClick={aoSalvarComo} title="Ctrl+Shift+S">Salvar como…</button>}
        <button type="button" className="bt-principal" onClick={aoSalvar} title="Ctrl+S">Salvar</button>
      </div>
    </header>
  );
}

/** título da vista no padrão de título de desenho do escritório: anel decagonal com o número e faixa dupla */
export function TituloVista({n, nome, detalhe}: {n: number; nome: string; detalhe?: string}) {
  return (
    <div className="titulo-vista" aria-label={`Vista: ${nome}${detalhe ? `, ${detalhe}` : ''}`}>
      <span className="anel" aria-hidden>{n}</span>
      <span className="nome"><strong>{nome}</strong>{detalhe && <span>{detalhe}</span>}</span>
    </div>
  );
}

export function BarraEtapas({etapas, atual, aoEscolher}: {etapas: Etapa[]; atual: EtapaId; aoEscolher: (e: EtapaId) => void}) {
  return (
    <nav className="etapas" aria-label="Etapas do projeto">
      <ol>
        {etapas.map(e => (
          <li key={e.id}>
            <button type="button" className={`etapa ${e.estado}`} aria-current={e.id === atual ? 'step' : undefined} onClick={() => aoEscolher(e.id)} disabled={e.estado === 'bloqueada' && e.id !== 'entregaveis'}>
              <span className="n">{e.numero}</span>
              <span className="t"><strong>{e.nome}</strong><span>{e.resumo}</span></span>
              {e.pendencias > 0 ? <span className="selo pend" aria-label={`${e.pendencias} pendência(s)`}>{e.pendencias}</span>
                : e.estado === 'ok' && e.id !== 'entregaveis' ? <span className="selo ok" aria-label="sem pendências"><Icone tam={12} d={<path d="M3 8.5l3 3L13 4" />} /></span> : null}
            </button>
          </li>
        ))}
      </ol>
    </nav>
  );
}

export type Vista = 'planta' | 'fiadas' | 'elevacao' | '3d';
export function SeletorVista({vista, aoMudar}: {vista: Vista; aoMudar: (v: Vista) => void}) {
  const b = (v: Vista, rot: string, ic: ReactNode, atalho: string) => (
    <button type="button" aria-pressed={vista === v} onClick={() => aoMudar(v)} title={`${rot} (tecla ${atalho})`}><Icone d={ic} />{rot}</button>
  );
  return (
    <div className="seletor" role="group" aria-label="Vista">
      {b('planta', 'Planta', <><rect x="2" y="2" width="12" height="12" /><path d="M8 2v12M2 8h6" /></>, '1')}
      {b('fiadas', 'Fiadas', <path d="M2 4h5M9 4h5M2 8h2.5M6.5 8h5M13.5 8h.5M2 12h5M9 12h5" />, '2')}
      {b('elevacao', 'Elevação', <><rect x="2" y="3" width="12" height="11" /><path d="M2 6.5h12M2 10h12M6 3v3.5M10 6.5V10M6 10v4" /></>, '4')}
      {b('3d', '3D', <><path d="M8 1.5l6 3.2v6.6l-6 3.2-6-3.2V4.7z" /><path d="M2 4.7l6 3.2 6-3.2M8 7.9v6.6" /></>, '3')}
    </div>
  );
}

/** nível da planta: Fundação, pavimentos e, no pavimento atual, os níveis intermediários */
export function SeletorNivel({pavs, ativo, fundacao, comFundacao, aoMudar, niveis, nivel, aoNivel}: {
  pavs: {id: string; name: string; repeat: number}[]; ativo: string; fundacao: boolean; comFundacao: boolean; aoMudar: (id: string | 'fundacao') => void;
  niveis: {id: string; name: string; z: number}[]; nivel: string | null; aoNivel: (id: string | null) => void;
}) {
  return (
    <>
      {(pavs.length > 1 || comFundacao) && (
        <div className="seletor leve" role="group" aria-label="Nível da planta">
          {comFundacao && <button type="button" aria-pressed={fundacao} onClick={() => aoMudar('fundacao')}>Fundação</button>}
          {pavs.map(f => <button key={f.id} type="button" aria-pressed={!fundacao && f.id === ativo} onClick={() => aoMudar(f.id)}>{f.name}{f.repeat > 1 ? ` ×${f.repeat}` : ''}</button>)}
        </div>
      )}
      {!fundacao && niveis.length > 0 && (
        <div className="seletor leve" role="group" aria-label="Nível intermediário">
          <button type="button" aria-pressed={!nivel} onClick={() => aoNivel(null)}>Pavimento</button>
          {niveis.slice().sort((a, b) => a.z - b.z).map(n => <button key={n.id} type="button" aria-pressed={n.id === nivel} onClick={() => aoNivel(n.id)}>↳ {n.name} <small>+{fmt(n.z)}</small></button>)}
        </div>
      )}
    </>
  );
}

/** barra de ferramentas de lançamento, agrupada, com a tecla de atalho de cada uma */
export function Ferramentas({lista = FERRAMENTAS, ativa, aoEscolher, podeDesfazer, podeRefazer, aoDesfazer, aoRefazer, quadrante}: {
  lista?: typeof FERRAMENTAS; ativa: FerramentaId; aoEscolher: (f: FerramentaId) => void; podeDesfazer: boolean; podeRefazer: boolean; aoDesfazer: () => void; aoRefazer: () => void;
  /** modo de lançamento das paredes por quadrante (referência + quadrante) */
  quadrante?: {ativo: boolean; aoAlternar: () => void};
}) {
  let grupo = '';
  return (
    <aside className="ferramentas" aria-label="Ferramentas de lançamento">
      {lista.map(f => {
        const cab = f.grupo !== grupo && f.grupo; grupo = f.grupo;
        return (
          <div key={f.id} style={{display: 'contents'}}>
            {cab && <div className="grupo">{f.grupo}</div>}
            <button type="button" className="ferramenta" aria-pressed={f.id === ativa} aria-keyshortcuts={f.tecla} title={`${f.rotulo} (tecla ${f.tecla})`} onClick={() => aoEscolher(f.id)}>
              {f.rotulo}<kbd>{f.tecla}</kbd>
            </button>
            {f.id === 'vedacao' && quadrante && (
              <button type="button" className="ferramenta modo" aria-pressed={quadrante.ativo} aria-keyshortcuts="A" onClick={quadrante.aoAlternar}
                title="Paredes por quadrante (tecla A): clique na referência da planta base (canto da face) e no quadrante; o eixo fica deslocado dx × dy">
                Quadrante<kbd>A</kbd>
              </button>
            )}
          </div>
        );
      })}
      <div className="grupo">Edição</div>
      <button type="button" className="ferramenta" disabled={!podeDesfazer} onClick={aoDesfazer} aria-keyshortcuts="Control+Z" title="Desfazer (Ctrl+Z)">Desfazer<kbd>Ctrl Z</kbd></button>
      <button type="button" className="ferramenta" disabled={!podeRefazer} onClick={aoRefazer} aria-keyshortcuts="Control+Y" title="Refazer (Ctrl+Y)">Refazer<kbd>Ctrl Y</kbd></button>
    </aside>
  );
}

/** resultado da paginação e da alvenaria de uma parede (vai no painel da parede) */
export function ResultadoParede({l, A}: {l: Linha; A: Analise}) {
  const rows = (A.alv?.levels ?? []).filter(Boolean).flatMap((lv) => lv.rows.filter((r) => r.p.l.key === l.key).map((r) => ({...r, nivel: lv.name})));
  const pecas = l.courses.reduce((a, c) => a + c.pieces.length, 0), prumos = l.prumo.filter(p => p.tipo !== 'semT').length;
  return (
    <>
      <section className="cartao" aria-label="Paginação desta parede">
        <div className="rotulo">Paginação{l.ids.length > 1 ? ` · junto com ${l.label}` : ''}</div>
        <dl className="dados">
          <dt>Comprimento (eixo)</dt><dd className="num">{fmt(l.L)} cm</dd>
          <dt>Altura</dt><dd className="num">{fmt(l.top)} cm · {l.nC} fiadas</dd>
          <dt>Origem da altura</dt><dd>{l.topSrc}</dd>
          <dt>Peças</dt><dd className="num">{pecas}</dd>
          <dt>Juntas a prumo</dt><dd style={{color: prumos ? 'var(--vermelho)' : 'var(--verde)', fontWeight: 700}}>{prumos || 'nenhuma'}</dd>
          <dt>Graute</dt><dd className="num">{fmt(l.grautL)} L</dd>
          <dt>Aço vertical</dt><dd className="num">{fmt(l.acoM)} m</dd>
        </dl>
      </section>
      {rows.length > 0 && (
        <section className="cartao" aria-label="Verificações da alvenaria">
          <div className="rotulo">Alvenaria</div>
          {rows.map((r) => (
            <div key={r.nivel + r.p.name} style={{display: 'flex', flexDirection: 'column', gap: 4, fontSize: 14}}>
              <div style={{display: 'flex', justifyContent: 'space-between'}}><strong>{r.p.name}{A.alv!.levels.filter(Boolean).length > 1 ? ` · ${r.nivel}` : ''}</strong><span className={`tag ${!r.ok || r.checks.some((c) => c.arm) ? 'alerta' : ''}`}>{!r.ok ? 'não atende' : r.checks.some((c) => c.arm) ? 'armar' : 'atende'}</span></div>
              <span className="vazio">σ_d = {fmt(r.sd ?? 0)} MPa · f_bk mín. {r.fbk ?? '—'} MPa{r.foraBar ? ` · ${r.foraBar}` : ''}</span>
            </div>
          ))}
        </section>
      )}
    </>
  );
}

export function ListaFiadas({R, fiada, aoEscolher}: {R: ResultadoPaginacao; fiada: number; aoEscolher: (k: number) => void}) {
  const n = R.maxC, itens = Array.from({length: n}, (_, i) => n - i);
  return (
    <aside className="lateral" aria-label="Escolher fiada">
      <div className="rotulo">Fiadas · de cima para baixo</div>
      <div className="fiadas-lista">
        {itens.map(k => {
          const pcs = R.lines.flatMap(l => l.courses[k - 1]?.pieces ?? []);
          const can = pcs.filter(p => p.can || p.lb).length, gr = pcs.reduce((a, p) => a + (p.can || p.grf ? 0 : p.gc.length), 0);
          return (
            <button key={k} type="button" className="fiada-item" aria-pressed={k === fiada} onClick={() => aoEscolher(k)}>
              <span className="num">{k}</span>
              <span>{fmt((k - 1) * R.ch)}–{fmt((k - 1) * R.ch + R.ch)} cm<small>{pcs.length} peças · {gr} furos com graute</small></span>
              <em>{can > pcs.length * 0.6 ? 'canaleta / J' : can ? `${can} canaletas` : ''}</em>
            </button>
          );
        })}
      </div>
    </aside>
  );
}

export function Legenda() {
  const it = (cor: string, rot: string) => <span><i style={{background: cor}} />{rot}</span>;
  return <div className="legenda">{it('var(--b-inteiro)', 'Inteiro')}{it('var(--b-meio)', 'Meio')}{it('var(--b-especial)', 'Especial (T/L)')}{it('var(--b-comp)', 'Compensador')}{it('var(--b-canaleta)', 'Canaleta')}{it('var(--b-j)', 'Bloco J')}{it('var(--vermelho)', 'Graute sem peça')}<span><svg width="12" height="10" aria-hidden style={{marginRight: 6}}><rect x="0.5" y="0.5" width="11" height="9" fill="var(--d-transversal)" stroke="var(--d-tinta-2)" /><path d="M0.5 0.5L11.5 9.5M0.5 9.5L11.5 0.5" stroke="var(--d-tinta-2)" /></svg>Bloco de outra parede</span><span><i style={{background: '#f7f8f3', width: 10, height: 10, borderRadius: 2}} />Furo vazio</span><span><i style={{background: 'var(--verde)', width: 10, height: 10, borderRadius: 2}} />Furo grauteado</span><span><i style={{background: 'var(--vermelho)', width: 8, height: 8, borderRadius: 4, border: '1px solid #fff'}} />Armadura</span><span><i style={{background: '#a9b5ad', width: 14, height: 10}} />Cinta concretada</span></div>;
}

export function PainelOpcoes3D({op, aoMudar, nFiadas}: {op: Opcoes3D; aoMudar: (o: Partial<Opcoes3D>) => void; nFiadas: number}) {
  const ck = (k: keyof Opcoes3D, rot: string, amostra: string, desat = false) => (
    <label className="check" style={{opacity: desat ? 0.5 : 1}}><input type="checkbox" checked={!!op[k]} disabled={desat} onChange={e => aoMudar({[k]: e.target.checked})} /><i style={{width: 14, height: 14, background: amostra, display: 'inline-block'}} />{rot}</label>
  );
  return (
    <aside className="lateral" aria-label="Opções da vista 3D">
      <div className="opcoes3d">
        <div>
          <div className="rotulo" style={{marginBottom: 8}}>Blocos</div>
          <div className="seletor" role="radiogroup" aria-label="Aparência dos blocos" style={{width: '100%'}}>
            <button type="button" role="radio" aria-checked={!op.transparente} aria-pressed={!op.transparente} style={{flex: 1}} onClick={() => aoMudar({transparente: false})}>Opacos</button>
            <button type="button" role="radio" aria-checked={op.transparente} aria-pressed={op.transparente} style={{flex: 1}} onClick={() => aoMudar({transparente: true})}>Semitransparentes</button>
          </div>
          <p className="vazio" style={{margin: '8px 0 0'}}>Semitransparente deixa ver o graute e as armaduras dentro dos blocos.</p>
        </div>
        <div>
          <div className="rotulo" style={{marginBottom: 4}}>Mostrar</div>
          {ck('graute', 'Graute', 'var(--verde)', !op.transparente)}
          {ck('armaduras', 'Armaduras verticais', 'var(--vermelho)', !op.transparente)}
          {ck('canaletas', 'Canaletas e cintas', 'var(--b-canaleta)', !op.transparente)}
          {ck('lajes', 'Lajes', '#eef0e8')}
          {ck('concreto', 'Vigas, pilares e escadas', '#9aa39c')}
          {ck('fundacao', 'Fundação', '#8f8574')}
        </div>
        <label style={{display: 'flex', flexDirection: 'column', gap: 8}}>
          <span className="rotulo">Cortar acima da fiada</span>
          <input type="range" min={1} max={nFiadas} value={op.corteFiada ?? nFiadas} onChange={e => { const v = +e.target.value; aoMudar({corteFiada: v >= nFiadas ? null : v}); }} style={{accentColor: 'var(--laranja)'}} />
          <span className="vazio">{op.corteFiada ? `Até a fiada ${op.corteFiada} de ${nFiadas}` : `Todas as ${nFiadas} fiadas`}</span>
        </label>
        <p className="vazio">Arraste para girar, botão direito para mover, roda para aproximar. Clique numa parede, viga, pilar, escada ou elemento da fundação para ver os dados dele.</p>
      </div>
    </aside>
  );
}

const GRUPO_PEND: [Gravidade, string, string][] = [['bloqueia', 'Impedem os entregáveis', 'var(--vermelho)'], ['decisao', 'Pedem uma decisão', 'var(--decisao)'], ['conferir', 'Para conferir', 'var(--texto-2)']];
const NOME_ETAPA: Record<EtapaId, string> = {lancamento: 'Lançamento', paginacao: 'Paginação', alvenaria: 'Alvenaria', concreto: 'Concreto', fundacoes: 'Fundações', entregaveis: 'Entregáveis'};
export function Pendencias({lista, filtro, aoFechar, aoIrPara}: {lista: Pendencia[]; filtro: EtapaId | null; aoFechar: () => void; aoIrPara: (parede: string) => void}) {
  const ps = filtro ? lista.filter(p => p.etapa === filtro) : lista;
  return (
    <div className="fundo-modal" onClick={aoFechar}>
      <section className="gaveta" role="dialog" aria-modal="true" aria-labelledby="tit-pend" onClick={e => e.stopPropagation()} onKeyDown={e => { if (e.key === 'Escape') aoFechar(); }}>
        <div style={{display: 'flex', alignItems: 'center', gap: 12}}>
          <h2 id="tit-pend">Pendências{filtro ? ` · ${NOME_ETAPA[filtro]}` : ''}</h2>
          <button type="button" className="bt-secundario" style={{marginLeft: 'auto'}} onClick={aoFechar} autoFocus>Fechar</button>
        </div>
        {!ps.length && <p className="vazio">Nada pendente{filtro ? ' nesta etapa' : ''}.</p>}
        {GRUPO_PEND.map(([g, tit, cor]) => {
          const it = ps.filter(p => p.gravidade === g); if (!it.length) return null;
          return (
            <div key={g} className="grupo-pend">
              <h3 style={{color: cor}}>{tit} · {it.length}</h3>
              {it.map(p => (
                <article key={p.id} className={`pend ${p.gravidade}`}>
                  <span className="etq">{NOME_ETAPA[p.etapa]}</span>
                  <h4>{p.titulo}</h4>
                  {p.detalhe && <p>{p.detalhe}</p>}
                  {p.itens && <div className="itens">{p.itens.map((x, i) => <span key={i}><strong>{x.rotulo}</strong>{x.valor ? ` · ${x.valor}` : ''}</span>)}</div>}
                  {p.parede && <div><button type="button" className="bt-secundario" onClick={() => aoIrPara(p.parede!)}>Ir para {p.parede}</button></div>}
                </article>
              ))}
            </div>
          );
        })}
      </section>
    </div>
  );
}
