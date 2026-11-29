/* Componentes da área de trabalho: cabeçalho, etapas, ferramentas, seletor de vista, painéis laterais e pendências. */
/* eslint-disable @typescript-eslint/no-explicit-any */
import type {ReactNode} from 'react';
import {fmt} from '@hxf/core';
import type {Linha, ResultadoPaginacao} from '@hxf/core/motor';
import type {Analise, Etapa, EtapaId, Gravidade, Pendencia} from '../estado/analise';
import type {Opcoes3D} from '../vistas/Vista3D';
import {FERRAMENTAS, type FerramentaId} from '../estado/lancamento';
import * as Menu from '@radix-ui/react-dropdown-menu';
import * as Dialog from '@radix-ui/react-dialog';
import {Dica, Ic, ICONES, Kbd, Notacao} from './ui';

const Icone = ({d, tam = 16}: {d: ReactNode; tam?: number}) => <svg aria-hidden="true" width={tam} height={tam} viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth={1.6}>{d}</svg>;

const itemMenu = 'flex min-h-9 cursor-pointer select-none items-center gap-3 rounded-carimbo px-2.5 text-[14px] text-texto outline-none data-[highlighted]:bg-painel-2 data-[disabled]:opacity-50';

/**
 * Cabeçalho: marca, projeto, busca (Ctrl K), menu Arquivo (novo, exemplos, recentes, abrir, salvar como), premissas
 * e Salvar. `aoSalvarComo` e `recentes` só vêm no app desktop; no navegador, Salvar baixa o arquivo.
 */
export function Cabecalho({nome, detalhe, alterado, aoAbrir, aoExemplo, aoSalvar, aoSalvarComo, recentes, aoRecente, aoPremissas, premissas, aoBuscar}: {
  nome: string; detalhe: string; alterado?: boolean; aoAbrir: () => void; aoExemplo: (k: string) => void; aoSalvar: () => void;
  aoSalvarComo?: () => void; recentes?: string[]; aoRecente?: (caminho: string) => void; aoPremissas: () => void; premissas: boolean; aoBuscar: () => void;
}) {
  return (
    <header className="cab flex h-[52px] items-center gap-4 border-b border-linha bg-barra px-4">
      <div className="logo flex items-center gap-2.5 bg-transparent p-0">
        <span aria-hidden className="flex size-[30px] items-center justify-center bg-vinho text-[12px] font-bold text-[#f6e6df] [clip-path:var(--chanfro-marca)]">HXF</span>
        <span className="text-[15px] font-semibold">Alvenaria</span>
      </div>
      <span aria-hidden className="h-6 w-px bg-linha" />
      <div className="cab-projeto min-w-0">
        <strong className="truncate">{nome}{alterado ? <span className="alterado text-laranja" title="Alterações não salvas"> *</span> : null}</strong>
        <span className="truncate">{detalhe}</span>
      </div>
      <button type="button" onClick={aoBuscar} aria-keyshortcuts="Control+K"
        className="mx-auto flex h-[34px] w-[min(360px,30vw)] items-center gap-2.5 rounded-carimbo border border-linha bg-campo px-3 text-[13px] text-texto-2 hover:border-linha-2">
        <Ic tam={16} d={ICONES.busca} /><span className="truncate">Buscar parede, premissa ou comando</span><span className="ml-auto"><Kbd>Ctrl K</Kbd></span>
      </button>
      <div className="cab-acoes ml-0 flex items-center gap-2">
        <Menu.Root>
          <Menu.Trigger asChild>
            <button type="button" className="bt-cab">Arquivo</button>
          </Menu.Trigger>
          <Menu.Portal>
            <Menu.Content align="end" sideOffset={6} className="z-50 min-w-[280px] rounded-[8px] border border-linha-2 bg-painel p-1.5 shadow-2xl">
              <Menu.Item className={itemMenu} onSelect={() => aoExemplo('assistente')}>Novo projeto (assistente)…</Menu.Item>
              <Menu.Item className={itemMenu} onSelect={() => aoExemplo('vazio')}>Projeto vazio (mesma família)</Menu.Item>
              <Menu.Separator className="my-1 h-px bg-linha" />
              <Menu.Label className="px-2.5 pb-1 pt-1.5 text-[11px] text-texto-3">Exemplos</Menu.Label>
              <Menu.Item className={itemMenu} onSelect={() => aoExemplo('casa-29')}>Casa térrea (família 29)</Menu.Item>
              <Menu.Item className={itemMenu} onSelect={() => aoExemplo('sobrado-blc39')}>Sobrado com 3 pavimentos (família 39 comercial)</Menu.Item>
              {recentes && recentes.length > 0 && aoRecente && <>
                <Menu.Separator className="my-1 h-px bg-linha" />
                <Menu.Label className="px-2.5 pb-1 pt-1.5 text-[11px] text-texto-3">Recentes</Menu.Label>
                {recentes.map(c => <Menu.Item key={c} className={itemMenu} title={c} onSelect={() => aoRecente(c)}>{c.split(/[\\/]/).pop()}</Menu.Item>)}
              </>}
              <Menu.Separator className="my-1 h-px bg-linha" />
              <Menu.Item className={itemMenu} onSelect={aoAbrir}>Abrir projeto…<span className="ml-auto"><Kbd>Ctrl O</Kbd></span></Menu.Item>
              {aoSalvarComo && <Menu.Item className={itemMenu} onSelect={aoSalvarComo}>Salvar como…<span className="ml-auto"><Kbd>Ctrl Shift S</Kbd></span></Menu.Item>}
            </Menu.Content>
          </Menu.Portal>
        </Menu.Root>
        <button type="button" className="bt-cab" aria-pressed={premissas} onClick={aoPremissas}>Premissas</button>
        <button type="button" className="bt-principal" onClick={aoSalvar} title="Ctrl+S">Salvar</button>
      </div>
    </header>
  );
}

/** etapas como uma faixa compacta: ✓ quando ok, número de pendências, círculo tracejado quando bloqueada */
export function BarraEtapas({etapas, atual, aoEscolher}: {etapas: Etapa[]; atual: EtapaId | null; aoEscolher: (e: EtapaId) => void}) {
  return (
    <nav className="etapas border-b border-linha bg-barra" aria-label="Etapas do projeto">
      <ol className="flex h-[46px] min-w-0 items-stretch px-2">
        {etapas.map((e, k) => (
          <li key={e.id} className="flex items-stretch">
            {k > 0 && <span aria-hidden className="mx-0.5 h-px w-4 self-center bg-linha-2" />}
            <button type="button" className={`etapa ${e.estado} flex h-full w-auto items-center gap-2.5 border-0 bg-transparent px-3 text-left hover:bg-painel ${e.id === atual ? 'shadow-[inset_0_-2px_0_var(--laranja)]' : ''}`}
              aria-current={e.id === atual ? 'step' : undefined} onClick={() => aoEscolher(e.id)} disabled={e.estado === 'bloqueada' && e.id !== 'entregaveis'}>
              {e.pendencias > 0
                ? <span className={`flex h-5 min-w-5 items-center justify-center rounded-full px-1.5 text-[11px] font-bold ${e.estado === 'bloqueada' || e.bloqueia ? 'bg-[var(--alerta-fundo)] text-nok' : 'bg-[var(--decisao-fundo)] text-decisao'}`} aria-label={`${e.pendencias} pendência(s)`}>{e.pendencias}</span>
                : e.estado === 'ok' && e.id !== 'entregaveis'
                ? <span className="flex size-5 items-center justify-center rounded-full bg-[var(--ok-fundo)] text-ok" aria-label="sem pendências"><Ic tam={12} d={ICONES.ok} /></span>
                : <span aria-hidden className="size-5 rounded-full border border-dashed border-texto-3" />}
              <span className="whitespace-nowrap text-[14px] font-semibold">{e.nome}</span>
              <span className="hidden whitespace-nowrap text-[12px] text-texto-3 min-[1560px]:inline"><Notacao t={e.resumo} /></span>
            </button>
          </li>
        ))}
      </ol>
    </nav>
  );
}

export type Vista = 'planta' | 'fiadas' | 'elevacao' | '3d';
export function SeletorVista({vista, aoMudar}: {vista: Vista; aoMudar: (v: Vista) => void}) {
  const b = (v: Vista, rot: string, atalho: string) => (
    <button type="button" aria-pressed={vista === v} onClick={() => aoMudar(v)} title={`${rot} (tecla ${atalho})`}><Ic tam={16} d={ICONES[v]} />{rot}<span className="text-[11px] opacity-60">{atalho}</span></button>
  );
  return (
    <div className="seletor" role="group" aria-label="Vista">
      {b('planta', 'Planta', '1')}{b('fiadas', 'Fiadas', '2')}{b('3d', '3D', '3')}{b('elevacao', 'Elevação', '4')}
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

/** régua de ferramentas: ícone e tecla, nome na dica; grupos com rótulo curto */
export function Ferramentas({lista = FERRAMENTAS, ativa, aoEscolher, podeDesfazer, podeRefazer, aoDesfazer, aoRefazer, quadrante}: {
  lista?: typeof FERRAMENTAS; ativa: FerramentaId; aoEscolher: (f: FerramentaId) => void; podeDesfazer: boolean; podeRefazer: boolean; aoDesfazer: () => void; aoRefazer: () => void;
  /** modo de lançamento das paredes por quadrante (referência + quadrante) */
  quadrante?: {ativo: boolean; aoAlternar: () => void};
}) {
  let grupo = '';
  const bt = (k: string, rot: string, tecla: string, ativo: boolean, onClick: () => void, extra: {dica?: string; desat?: boolean; atalhoAria?: string} = {}) => (
    <Dica texto={extra.dica ?? rot} atalho={tecla}>
      <button type="button" className="ferramenta" aria-label={`${rot} (${tecla})`} aria-pressed={ativo} aria-keyshortcuts={extra.atalhoAria ?? tecla} disabled={extra.desat} onClick={onClick}>
        <Ic d={ICONES[k]} /><kbd>{tecla}</kbd>
      </button>
    </Dica>
  );
  return (
    <aside className="ferramentas" aria-label="Ferramentas de lançamento">
      {lista.map(f => {
        const cab = f.grupo !== grupo && f.grupo; grupo = f.grupo;
        return (
          <div key={f.id} style={{display: 'contents'}}>
            {cab && <div className="grupo">{f.grupo}</div>}
            {bt(f.id, f.rotulo, f.tecla, f.id === ativa, () => aoEscolher(f.id))}
            {f.id === 'vedacao' && quadrante && bt('quadrante', 'Quadrante', 'A', quadrante.ativo, quadrante.aoAlternar,
              {dica: 'Paredes por quadrante: clique na referência da planta base e no quadrante; o eixo fica deslocado dx × dy'})}
          </div>
        );
      })}
      <div className="grupo">Edição</div>
      {bt('desfazer', 'Desfazer', 'Ctrl Z', false, aoDesfazer, {desat: !podeDesfazer, atalhoAria: 'Control+Z'})}
      {bt('refazer', 'Refazer', 'Ctrl Y', false, aoRefazer, {desat: !podeRefazer, atalhoAria: 'Control+Y'})}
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
              <span className="vazio"><Notacao t={`σ_d = ${fmt(r.sd ?? 0)} MPa · f_bk mín. ${r.fbk ?? '—'} MPa${r.foraBar ? ` · ${r.foraBar}` : ''}`} /></span>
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
  return <div className="legenda">{it('var(--b-inteiro)', 'I inteiro')}{it('var(--b-meio)', 'M meio')}{it('var(--b-especial)', 'L canto · T encontro')}{it('var(--b-comp)', 'C compensador')}{it('var(--b-canaleta)', 'U canaleta')}{it('var(--b-j)', 'J bloco J')}{it('var(--vermelho)', 'G graute sem peça')}<span><svg width="12" height="10" aria-hidden style={{marginRight: 6}}><rect x="0.5" y="0.5" width="11" height="9" fill="var(--d-transversal)" stroke="var(--d-tinta-2)" /><path d="M0.5 0.5L11.5 9.5M0.5 9.5L11.5 0.5" stroke="var(--d-tinta-2)" /></svg>Bloco de outra parede</span><span><i style={{background: '#f7f8f3', width: 10, height: 10, borderRadius: 2}} />Furo vazio</span><span><i style={{background: 'var(--verde)', width: 10, height: 10, borderRadius: 2}} />Furo grauteado</span><span><i style={{background: 'var(--vermelho)', width: 8, height: 8, borderRadius: 4, border: '1px solid #fff'}} />Armadura</span><span><i style={{background: 'var(--d-concreto)', border: '1px solid var(--d-concreto-traco)', width: 14, height: 10}} />Concreto (viga, cinta, pilar)</span></div>;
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
/** ação direta de cada pendência: rótulo do botão (a navegação fica com quem abriu o painel) */
export function acaoPendencia(p: Pendencia): string {
  if (p.id === 'fund-vazia' || p.id === 'fund-livre') return 'Lançar no nível Fundação';
  if (p.id === 'alv-vergas') return 'Revisar as vergas';
  return ({lancamento: 'Ir ao lançamento', paginacao: 'Ver as fiadas', alvenaria: 'Abrir Alvenaria', concreto: 'Abrir Concreto', fundacoes: 'Abrir Fundações', entregaveis: 'Abrir Entregáveis'} as Record<EtapaId, string>)[p.etapa];
}
export function Pendencias({lista, filtro, aoFechar, aoIrPara, aoAcao}: {lista: Pendencia[]; filtro: EtapaId | null; aoFechar: () => void; aoIrPara: (parede: string) => void; aoAcao: (p: Pendencia) => void}) {
  const ps = filtro ? lista.filter(p => p.etapa === filtro) : lista;
  return (
    <Dialog.Root open onOpenChange={v => { if (!v) aoFechar(); }}>
      <Dialog.Portal>
        <Dialog.Overlay className="fundo-modal" />
        <Dialog.Content className="gaveta fixed inset-y-0 right-0 z-20" aria-describedby={undefined}>
          <div className="flex items-center gap-3">
            <Dialog.Title id="tit-pend">Pendências{filtro ? ` · ${NOME_ETAPA[filtro]}` : ''}</Dialog.Title>
            <span className="text-[13px] text-texto-2">{ps.length} {ps.length === 1 ? 'item' : 'itens'}</span>
            <Dialog.Close asChild><button type="button" className="bt-secundario ml-auto">Fechar</button></Dialog.Close>
          </div>
          {!ps.length && <p className="vazio">Nada pendente{filtro ? ' nesta etapa' : ''}.</p>}
          {GRUPO_PEND.map(([g, tit, cor]) => {
            const it = ps.filter(p => p.gravidade === g); if (!it.length) return null;
            return (
              <div key={g} className="grupo-pend">
                <h3 style={{color: cor}} className="flex items-center gap-2"><span aria-hidden className="size-2 rounded-full" style={{background: cor}} />{tit} · {it.length}</h3>
                {it.map(p => (
                  <article key={p.id} className={`pend ${p.gravidade}`}>
                    <span className="etq">{NOME_ETAPA[p.etapa]}</span>
                    <h4><Notacao t={p.titulo} /></h4>
                    {p.detalhe && <p><Notacao t={p.detalhe} /></p>}
                    {p.itens && <div className="itens">{p.itens.map((x, i) => <span key={i}><strong><Notacao t={x.rotulo} /></strong>{x.valor ? <> · <Notacao t={x.valor} /></> : ''}</span>)}</div>}
                    <div className="acoes">
                      <button type="button" className={p.gravidade === 'bloqueia' ? 'bt-principal' : 'bt-acao'} onClick={() => aoAcao(p)}>{acaoPendencia(p)}</button>
                      {p.parede && <button type="button" className="bt-secundario" onClick={() => aoIrPara(p.parede!)}>Ir para {p.parede}</button>}
                    </div>
                  </article>
                ))}
              </div>
            );
          })}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
