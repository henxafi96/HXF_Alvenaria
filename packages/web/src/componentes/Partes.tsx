/* Componentes da área de trabalho: cabeçalho, etapas, ferramentas, seletor de vista, painéis laterais e pendências. */
/* eslint-disable @typescript-eslint/no-explicit-any */
import {useRef, type ReactNode} from 'react';
import {fmt} from '@hxf/core';
import type {Linha, ResultadoPaginacao} from '@hxf/core/motor';
import type {Analise, Etapa, EtapaId, Gravidade, Pendencia} from '../estado/analise';
import type {Opcoes3D} from '../vistas/Vista3D';

const Icone = ({d, tam = 16}: {d: ReactNode; tam?: number}) => <svg aria-hidden="true" width={tam} height={tam} viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth={1.6}>{d}</svg>;

export function Cabecalho({nome, detalhe, aoAbrir, aoExemplo, aoSalvar}: {nome: string; detalhe: string; aoAbrir: (txt: string) => void; aoExemplo: (k: string) => void; aoSalvar: () => void}) {
  const arq = useRef<HTMLInputElement>(null);
  return (
    <header className="cab">
      <div className="logo"><b>HXF</b> Alvenaria</div>
      <div className="cab-projeto"><strong>{nome}</strong><span>{detalhe}</span></div>
      <div className="cab-acoes">
        <select className="bt-cab" aria-label="Abrir um exemplo" onChange={e => { if (e.target.value) aoExemplo(e.target.value); e.target.value = ''; }} defaultValue="">
          <option value="" disabled>Exemplos…</option><option value="casa-29">Casa térrea (família 29)</option><option value="sobrado-blb39">Sobrado com 3 pavimentos (BLB 39)</option>
        </select>
        <button type="button" className="bt-cab" onClick={() => arq.current?.click()}>Abrir projeto</button>
        <input ref={arq} type="file" accept=".json,application/json" hidden onChange={async e => { const f = e.target.files?.[0]; if (f) aoAbrir(await f.text()); e.target.value = ''; }} />
        <button type="button" className="bt-principal" onClick={aoSalvar}>Salvar</button>
      </div>
    </header>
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

export type Vista = 'planta' | 'fiadas' | '3d';
export function SeletorVista({vista, aoMudar}: {vista: Vista; aoMudar: (v: Vista) => void}) {
  const b = (v: Vista, rot: string, ic: ReactNode, atalho: string) => (
    <button type="button" aria-pressed={vista === v} onClick={() => aoMudar(v)} title={`${rot} (tecla ${atalho})`}><Icone d={ic} />{rot}</button>
  );
  return (
    <div className="seletor" role="group" aria-label="Vista">
      {b('planta', 'Planta', <><rect x="2" y="2" width="12" height="12" /><path d="M8 2v12M2 8h6" /></>, 'P')}
      {b('fiadas', 'Fiadas', <path d="M2 4h5M9 4h5M2 8h2.5M6.5 8h5M13.5 8h.5M2 12h5M9 12h5" />, 'F')}
      {b('3d', '3D', <><path d="M8 1.5l6 3.2v6.6l-6 3.2-6-3.2V4.7z" /><path d="M2 4.7l6 3.2 6-3.2M8 7.9v6.6" /></>, '3')}
    </div>
  );
}

export function SeletorNivel({pavs, ativo, aoMudar}: {pavs: {id: string; name: string; repeat: number}[]; ativo: string; aoMudar: (id: string) => void}) {
  return (
    <div className="seletor leve" role="group" aria-label="Pavimento">
      {pavs.map(f => <button key={f.id} type="button" aria-pressed={f.id === ativo} onClick={() => aoMudar(f.id)}>{f.name}{f.repeat > 1 ? ` ×${f.repeat}` : ''}</button>)}
    </div>
  );
}

const FERRAMENTAS: [string, string][][] = [[['selecionar', 'Selecionar']], [['parede', 'Estrutural'], ['vedacao', 'Vedação'], ['abertura', 'Abertura']], [['laje', 'Laje'], ['viga', 'Viga'], ['escada', 'Escada'], ['pilar', 'Pilar']], [['graute', 'Ponto']]];
const GRUPOS = ['', 'PAREDES', 'CONCRETO', 'GRAUTE'];
export function Ferramentas() {
  return (
    <aside className="ferramentas" aria-label="Ferramentas de lançamento">
      {FERRAMENTAS.map((g, i) => (
        <div key={i} style={{display: 'contents'}}>
          {GRUPOS[i] && <div className="grupo">{GRUPOS[i]}</div>}
          {g.map(([k, rot]) => <button key={k} type="button" className="ferramenta" aria-pressed={k === 'selecionar'} disabled={k !== 'selecionar'} title={k === 'selecionar' ? 'Selecionar' : 'Lançamento: na próxima etapa do frontend'}>{rot}</button>)}
        </div>
      ))}
    </aside>
  );
}

/** painel da parede selecionada, com o resultado dela */
export function PainelParede({l, A, aoFechar}: {l: Linha | null; A: Analise; aoFechar?: () => void}) {
  if (!l) return (
    <aside className="lateral" aria-label="Propriedades">
      <h2>Nada selecionado</h2>
      <p className="vazio">Clique numa parede na planta, nas fiadas ou no 3D para ver as dimensões, a paginação e as verificações dela.</p>
    </aside>
  );
  const rows = (A.alv?.levels ?? []).filter(Boolean).flatMap((lv: any) => lv.rows.filter((r: any) => r.p.l.key === l.key).map((r: any) => ({...r, nivel: lv.name})));
  const pecas = l.courses.reduce((a, c) => a + c.pieces.length, 0), prumos = l.prumo.filter(p => p.tipo !== 'semT').length;
  return (
    <aside className="lateral" aria-label={`Propriedades da parede ${l.label}`}>
      {aoFechar && <button type="button" className="bt-secundario" onClick={aoFechar} style={{alignSelf: 'flex-start'}}>← Opções do 3D</button>}
      <div style={{display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 8}}>
        <h2>Parede {l.label}</h2><span className={`tag ${l.kind === 'vedacao' ? 'alerta' : ''}`}>{l.kind === 'vedacao' ? 'vedação' : 'estrutural'}</span>
      </div>
      <dl className="dados">
        <dt>Comprimento (eixo)</dt><dd className="num">{fmt(l.L)} cm</dd>
        <dt>Espessura</dt><dd className="num">{fmt(l.t)} cm</dd>
        <dt>Altura</dt><dd className="num">{fmt(l.top)} cm · {l.nC} fiadas</dd>
        <dt>Origem da altura</dt><dd>{l.topSrc}</dd>
        <dt>Aberturas</dt><dd>{l.ops.length ? l.ops.map(o => `${o.type === 'porta' ? 'P' : 'J'} ${fmt(o.w)}×${fmt(o.h)}`).join(' · ') : 'nenhuma'}</dd>
      </dl>
      <section className="cartao" aria-label="Paginação desta parede">
        <div className="rotulo">Paginação</div>
        <dl className="dados">
          <dt>Peças</dt><dd className="num">{pecas}</dd>
          <dt>Juntas a prumo</dt><dd style={{color: prumos ? 'var(--vermelho)' : 'var(--verde)', fontWeight: 700}}>{prumos || 'nenhuma'}</dd>
          <dt>Graute</dt><dd className="num">{fmt(l.grautL)} L</dd>
          <dt>Aço vertical</dt><dd className="num">{fmt(l.acoM)} m</dd>
        </dl>
      </section>
      {rows.length > 0 && (
        <section className="cartao" aria-label="Verificações da alvenaria">
          <div className="rotulo">Alvenaria</div>
          {rows.map((r: any) => (
            <div key={r.nivel + r.p.name} style={{display: 'flex', flexDirection: 'column', gap: 4, fontSize: 14}}>
              <div style={{display: 'flex', justifyContent: 'space-between'}}><strong>{r.p.name}{A.alv.levels.filter(Boolean).length > 1 ? ` · ${r.nivel}` : ''}</strong><span className={`tag ${!r.ok || r.checks.some((c: any) => c.arm) ? 'alerta' : ''}`}>{!r.ok ? 'não atende' : r.checks.some((c: any) => c.arm) ? 'armar' : 'atende'}</span></div>
              <span className="vazio">σ_d = {fmt(r.sd ?? 0)} MPa · f_bk mín. {r.fbk ?? '—'} MPa{r.foraBar ? ` · ${r.foraBar}` : ''}</span>
            </div>
          ))}
        </section>
      )}
    </aside>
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
  return <div className="legenda">{it('var(--b-inteiro)', 'Inteiro')}{it('var(--b-meio)', 'Meio')}{it('var(--b-especial)', 'Especial (T/L)')}{it('var(--b-comp)', 'Compensador')}{it('var(--b-canaleta)', 'Canaleta')}{it('var(--b-j)', 'Bloco J')}{it('var(--vermelho)', 'Graute sem peça')}<span><i style={{background: '#f7f8f3', width: 10, height: 10, borderRadius: 2}} />Furo vazio</span><span><i style={{background: 'var(--verde)', width: 10, height: 10, borderRadius: 2}} />Furo grauteado</span><span><i style={{background: 'var(--vermelho)', width: 8, height: 8, borderRadius: 4, border: '1px solid #fff'}} />Armadura</span><span><i style={{background: '#a9b5ad', width: 14, height: 10}} />Cinta concretada</span></div>;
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
        </div>
        <label style={{display: 'flex', flexDirection: 'column', gap: 8}}>
          <span className="rotulo">Cortar acima da fiada</span>
          <input type="range" min={1} max={nFiadas} value={op.corteFiada ?? nFiadas} onChange={e => { const v = +e.target.value; aoMudar({corteFiada: v >= nFiadas ? null : v}); }} style={{accentColor: 'var(--laranja)'}} />
          <span className="vazio">{op.corteFiada ? `Até a fiada ${op.corteFiada} de ${nFiadas}` : `Todas as ${nFiadas} fiadas`}</span>
        </label>
        <p className="vazio">Arraste para girar, botão direito para mover, roda para aproximar. Clique numa parede para ver os dados dela.</p>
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
