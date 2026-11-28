/*
 * Painel lateral de propriedades do elemento selecionado (parede, abertura, laje, viga, escada, graute, pilar),
 * com os campos editáveis, o resultado do cálculo dele e as ações (ajustar à modulação, excluir).
 * Sem seleção: o pavimento (nome, repetições, novos pavimentos) e a lista do que está lançado.
 */
/* eslint-disable @typescript-eslint/no-explicit-any */
import {
  fmt, comprimento, horizontal, ajustarAbertura, ajustarPilar, modulo, novaAbertura, novoPontoGraute,
  excluirElemento, basesDosPavimentos, copiarPavimento, pavimentoVazio, sincronizarAtivo, numerarPavimentos, renomearPorPavimento, nomePorPavimento, vincularNivel, novoNivel, definirAlturaNivel, excluirNivel, alturaFiada,
  type PavimentoL, type TipoElemento, type ConfigLancamento
} from '@hxf/core';
import {vergaNPadrao, USOS, stairInfo, parseFiadas, floorHeight, avisoJunta, alturaPlatibanda, type ResultadoPaginacao} from '@hxf/core/motor';
import type {Analise} from '../estado/analise';
import {novoId, type Sel} from '../estado/lancamento';
import {ResultadoParede} from './Partes';
import {Campo, Escolha, Dois, Titulo, Aviso} from './Campos';
import {DialogoBase} from './ImportarBase';
import {useState} from 'react';

interface Props {
  sel: Sel | null; A: Analise; S: any; pav: PavimentoL; R: ResultadoPaginacao; C: ConfigLancamento;
  setSel: (s: Sel | null) => void;
  editar: (pav: string, fn: (f: PavimentoL) => void) => void;
  trocar: (N: any) => void;
  aoPavimento: (id: string) => void;
  /** nível intermediário ativo (o que for lançado fica nele) */
  nivel: string | null;
  aoNivel: (id: string | null) => void;
  /** abre a planta da fundação (lista de níveis do edifício) */
  aoFundacao?: () => void;
  /** no 3D e nas fiadas: volta para o painel da vista */
  aoFechar?: () => void;
  rotuloFechar?: string;
}

export function Propriedades(props: Props) {
  const {sel, pav, aoFechar, rotuloFechar} = props;
  const voltar = aoFechar && <button type="button" className="bt-secundario" onClick={aoFechar} style={{alignSelf: 'flex-start'}}>← {rotuloFechar ?? 'Voltar'}</button>;
  const lista = sel ? ({parede: 'walls', abertura: 'openings', laje: 'slabs', viga: 'beams', escada: 'stairs', graute: 'grout', pilar: 'pillars', barra: 'barras'} as Record<string, string>)[sel.tipo] : undefined;
  const existe = !!lista && ((pav as any)[lista] ?? []).some((o: any) => o.id === sel!.id);
  return (
    <aside className="lateral" aria-label="Propriedades">
      {voltar}
      {!sel || !existe ? <SemSelecao {...props} />
        : sel.tipo === 'parede' ? <PainelParede {...props} id={sel.id} />
        : sel.tipo === 'abertura' ? <PainelAbertura {...props} id={sel.id} />
        : sel.tipo === 'laje' ? <PainelLaje {...props} id={sel.id} />
        : sel.tipo === 'viga' ? <PainelViga {...props} id={sel.id} />
        : sel.tipo === 'escada' ? <PainelEscada {...props} id={sel.id} />
        : sel.tipo === 'graute' ? <PainelGraute {...props} id={sel.id} />
        : sel.tipo === 'barra' ? <PainelBarra {...props} id={sel.id} />
        : <PainelPilar {...props} id={sel.id} />}
    </aside>
  );
}

type P = Props & {id: string};
/** altera um elemento do pavimento */
const mudar = (p: P, lista: keyof PavimentoL, fn: (o: any, f: PavimentoL) => void) =>
  p.editar(p.pav.id, f => { const o = (f[lista] as any[]).find(x => x.id === p.id); if (o) fn(o, f); });
const Excluir = ({p, tipo, rotulo}: {p: P; tipo: TipoElemento; rotulo: string}) => (
  <button type="button" className="bt-perigo" onClick={() => { p.editar(p.pav.id, f => { excluirElemento(f, tipo, p.id); }); p.setSel(null); }}>Excluir {rotulo}</button>
);
/** coordenadas de paredes e vigas: só horizontais ou verticais */
function Coordenadas({o, aoMudar, ortogonal}: {o: any; aoMudar: (k: string, v: number) => void; ortogonal?: boolean}) {
  const valida = (k: string) => (v: number) => {
    if (!ortogonal) return null;
    const n = {...o, [k]: v};
    return n.x1 !== n.x2 && n.y1 !== n.y2 ? 'Precisa ficar horizontal ou vertical' : n.x1 === n.x2 && n.y1 === n.y2 ? 'Comprimento zero' : null;
  };
  return <>
    <Dois><Campo rotulo="X inicial" sufixo="cm" valor={o.x1} validar={valida('x1')} aoMudar={v => aoMudar('x1', v)} /><Campo rotulo="Y inicial" sufixo="cm" valor={o.y1} validar={valida('y1')} aoMudar={v => aoMudar('y1', v)} /></Dois>
    <Dois><Campo rotulo="X final" sufixo="cm" valor={o.x2} validar={valida('x2')} aoMudar={v => aoMudar('x2', v)} /><Campo rotulo="Y final" sufixo="cm" valor={o.y2} validar={valida('y2')} aoMudar={v => aoMudar('y2', v)} /></Dois>
  </>;
}

/** liga o elemento a um nível intermediário do pavimento (a altura dele passa a ser a do nível) */
function NivelDoElemento({p, lista, tipo, o}: {p: P; lista: 'walls' | 'slabs' | 'beams'; tipo: 'parede' | 'laje' | 'viga'; o: any}) {
  if (!p.pav.niveis.length) return null;
  return <Escolha rotulo="Nível" valor={o.nv ?? ''} opcoes={[['', 'Pavimento (principal)'], ...p.pav.niveis.map(n => [n.id, `${n.name} · +${fmt(n.z)} cm`] as [string, string])]}
    aoMudar={v => mudar(p, lista, x => vincularNivel(x, tipo, p.pav.niveis.find(n => n.id === v) ?? null, p.C))} />;
}

/** aba do painel da parede: fica a última escolhida ao trocar de parede */
type AbaParede = 'geometria' | 'vaos' | 'resultado';
let abaParede: AbaParede = 'geometria';
/** abas acessíveis (setas trocam de aba) */
function Abas<T extends string>({abas, ativa, aoMudar, rotulo}: {abas: [T, string][]; ativa: T; aoMudar: (a: T) => void; rotulo: string}) {
  return (
    <div role="tablist" aria-label={rotulo} className="abas">
      {abas.map(([k, r], i) => (
        <button key={k} type="button" role="tab" id={`aba-${k}`} aria-selected={k === ativa} tabIndex={k === ativa ? 0 : -1} onClick={() => aoMudar(k)}
          onKeyDown={e => { const d = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0; if (d) { e.preventDefault(); const n = abas[(i + d + abas.length) % abas.length]![0]; aoMudar(n); (e.currentTarget.parentElement?.querySelector(`#aba-${n}`) as HTMLElement | null)?.focus(); } }}>{r}</button>
      ))}
    </div>
  );
}
function PainelParede(p: P) {
  const {pav, C, R, A, id} = p;
  const [aba, setAbaBruta] = useState<AbaParede>(abaParede);
  const setAba = (a: AbaParede) => { abaParede = a; setAbaBruta(a); };
  const w = pav.walls.find(x => x.id === id)!, ved = w.kind === 'vedacao';
  const l = R.lines.find(x => x.ids.includes(id)) ?? null;
  const ju = (w as any).junta as number | null | undefined;
  // platibanda: a parede passa da laje principal mais alta que a apoia (respaldo = laje + platibanda)
  const plat = l ? alturaPlatibanda(l) : null;
  const lajesPrinc = l ? l.sup.filter(x => !x.s.nv).map(x => x.s.level) : [];
  const lajeBase = plat ? plat.laje : lajesPrinc.length ? Math.max(...lajesPrinc) : null;
  const ops = pav.openings.filter(o => o.wallId === id).sort((a, b) => a.pos - b.pos);
  const grs = pav.grout.filter(g => g.wallId === id).sort((a, b) => a.pos - b.pos);
  const set = (k: string, v: any) => mudar(p, 'walls', o => { o[k] = v; });
  const fiadas = (k: string) => (v: string) => set(k, parseFiadas(v).join(', '));
  const adicionar = (tipo: 'porta' | 'janela' | 'graute') => {
    const nid = novoId();
    p.editar(pav.id, f => { const x = f.walls.find(k => k.id === id)!; if (tipo === 'graute') f.grout.push(novoPontoGraute(C, x, null, nid)); else f.openings.push(novaAbertura(C, x, tipo, null, nid)); });
    p.setSel({tipo: tipo === 'graute' ? 'graute' : 'abertura', id: nid});
  };
  return <>
    <Titulo nome={`Parede ${w.name}`} tag={ved ? 'vedação' : 'estrutural'} alerta={ved} />
    <Abas rotulo="Seções da parede" ativa={aba} aoMudar={setAba} abas={[['geometria', 'Geometria'], ['vaos', `Vãos e graute (${ops.length + grs.length})`], ['resultado', 'Resultado']]} />
    {aba === 'geometria' && <div className="form" role="tabpanel" aria-labelledby="aba-geometria">
      <Dois>
        <Campo rotulo="Nome" texto valor={w.name} aoMudar={v => set('name', v)} />
        <Escolha rotulo="Tipo" valor={ved ? 'vedacao' : 'estrutural'} opcoes={[['estrutural', 'Estrutural'], ['vedacao', 'Vedação']]} aoMudar={v => set('kind', v)} />
      </Dois>
      <Dois>
        <Campo rotulo="Espessura" sufixo="cm" valor={w.t} vazio faixa="t" ph={`${fmt(C.t)} (padrão)`} aoMudar={v => set('t', v)} />
        <Campo rotulo={ved ? 'Topo de referência' : 'Respaldo'} sufixo="cm" valor={w.h} vazio faixa="wallH" ph={l ? `${fmt(ved ? l.ref ?? l.top : l.top)} (${l.topSrc === 'pavimento' ? 'pavimento' : 'auto'})` : 'auto'} aoMudar={v => set('h', v)} />
      </Dois>
      {!ved && lajeBase != null && (
        <Campo rotulo="Platibanda acima da laje" sufixo="cm" valor={plat?.hp ?? null} vazio ph="sem platibanda"
          validar={v => (v != null && v <= 0 ? 'Informe a altura acima da laje' : null)}
          aoMudar={v => set('h', v == null ? null : lajeBase + v)} />
      )}
      {l && !ved && l.sup.some(x => !x.s.nv) && (
        // onde cada laje se apoia nesta parede: no respaldo ou na canaleta da fiada dela (parede que passa da laje)
        <div className="vazio" style={{fontSize: 13}} aria-label="Lajes apoiadas na parede">
          {l.sup.filter(x => !x.s.nv).sort((a, b) => a.s.level - b.s.level).map(x => {
            const k = Math.round(x.s.level / R.ch);
            return <div key={x.s.id ?? x.s.name}>Laje <b>{x.s.name}</b> a {fmt(x.s.level)} cm: {x.s.level >= l.top - 1 ? <>no respaldo ({l.nC} fiadas)</> : <>apoiada na canaleta da fiada <b>{k}</b>; a parede segue até {fmt(l.top)} cm ({l.nC} fiadas, {fmt(l.top - x.s.level)} cm acima da laje)</>}</div>;
          })}
        </div>
      )}
      <Coordenadas o={w} ortogonal aoMudar={set} />
      <NivelDoElemento p={p} lista="walls" tipo="parede" o={w} />
      {!ved && <Escolha rotulo="Viga de concreto no respaldo" valor={String(+(w.vr as any) || 0)} opcoes={[['0', 'Não (cinta de blocos)'], ['1', 'Sim · 1 fiada'], ['2', 'Sim · 2 fiadas']]} aoMudar={v => set('vr', +v)} />}
      <Campo rotulo="Vigas intermediárias (fiadas)" texto vazio valor={(w.vi as string) ?? ''} ph="ex.: 12 ou 6, 12" aoMudar={fiadas('vi')} />
      {!ved && <Campo rotulo="Fiadas de canaleta lançadas" texto vazio valor={(w.cf as string) ?? ''} ph="ex.: 7 ou 4, 10" aoMudar={fiadas('cf')} />}
      <section className="cartao" aria-label="Ajustes finos">
        <div className="rotulo">Ajustes finos</div>
        <Campo rotulo="Junta vertical entre blocos" sufixo="cm" valor={ju} vazio ph={`${fmt(C.joint)} (padrão)`}
          validar={v => (v != null && v < 0 ? 'A junta não pode ser negativa' : null)} aoMudar={v => set('junta', v)} />
        {ju != null && avisoJunta(ju) && <Aviso>{avisoJunta(ju)}</Aviso>}
      </section>
    </div>}
    {aba === 'vaos' && <div className="form" role="tabpanel" aria-labelledby="aba-vaos">
    <section className="cartao">
      <div className="rotulo">Aberturas ({ops.length})</div>
      <div className="lista">
        {ops.map(o => { const lo = l?.ops.find(x => x.id === o.id); return (
          <button key={o.id} type="button" className="item" onClick={() => p.setSel({tipo: 'abertura', id: o.id})}>
            <span>{o.type === 'porta' ? 'Porta' : 'Janela'} {fmt(o.w)} × {fmt(o.h)}</span><small>x {fmt(o.pos)}{o.sill ? ` · peit. ${fmt(o.sill)}` : ''}{lo?.issues?.length ? ' · ⚠ modulação' : ''}</small>
          </button>); })}
        {!ops.length && <span className="vazio">Nenhuma abertura.</span>}
      </div>
      <div className="acoes"><button type="button" className="bt-secundario" onClick={() => adicionar('porta')}>+ Porta</button><button type="button" className="bt-secundario" onClick={() => adicionar('janela')}>+ Janela</button></div>
    </section>
    {!ved && (
      <section className="cartao">
        <div className="rotulo">Graute ({grs.length} lançado(s){l && (C as any).autoGraute ? ` + ${l.pts.filter(x => !x.manual).length} automático(s)` : ''})</div>
        <div className="lista">
          {grs.map(g => <button key={g.id} type="button" className="item" onClick={() => p.setSel({tipo: 'graute', id: g.id})}><span>{g.type === 'ponto' ? `Ponto · ${g.bar ?? ''}` : 'Faixa'}</span><small>{g.type === 'ponto' ? `x ${fmt(g.pos)}` : `x ${fmt(g.pos)} a ${fmt(g.pos + (g.len ?? 0))}`}</small></button>)}
        </div>
        <div className="acoes"><button type="button" className="bt-secundario" onClick={() => adicionar('graute')}>+ Ponto de graute</button></div>
      </section>
    )}
    </div>}
    {aba === 'resultado' && <div className="form" role="tabpanel" aria-labelledby="aba-resultado">{l ? <ResultadoParede l={l} A={A} /> : <p className="vazio">Sem resultado ainda.</p>}</div>}
    <div className="acoes"><Excluir p={p} tipo="parede" rotulo="parede" /></div>
  </>;
}

function PainelBarra(p: P) {
  const b = (p.pav.barras ?? []).find(x => x.id === p.id)!;
  const set = (k: string, v: any) => mudar(p, 'barras', o => { o[k] = v; });
  return <>
    <Titulo nome={`Barra ${b.name}`} tag="limite de ambiente" />
    <div className="form">
      <Campo rotulo="Nome" texto valor={b.name} aoMudar={v => set('name', v)} />
      <Coordenadas o={b} ortogonal aoMudar={set} />
    </div>
    <p className="nota">Limite de ambiente sem parede: fecha o contorno para lançar a laje com um clique (laje em balanço, divisão de ambiente em L). Não entra na paginação nem no cálculo.</p>
    <div className="acoes"><Excluir p={p} tipo="barra" rotulo="barra" /></div>
  </>;
}

function PainelAbertura(p: P) {
  const {pav, C, R, id} = p;
  const o = pav.openings.find(x => x.id === id)!, w = pav.walls.find(x => x.id === o.wallId)!;
  const l = R.lines.find(x => x.ids.includes(w.id)), lo = l?.ops.find(x => x.id === id), iss = lo?.issues ?? [];
  const ch = C.bh + C.joint, k0 = Math.floor(o.sill / ch + 1e-9) + 1, k1 = Math.ceil((o.sill + o.h) / ch - 1e-9);
  const set = (k: string, v: any) => mudar(p, 'openings', x => { x[k] = v; });
  const porta = o.type === 'porta';
  return <>
    <Titulo nome={`${porta ? 'Porta' : 'Janela'} ${fmt(o.w)} × ${fmt(o.h)}`} tag={`na parede ${w.name}`} />
    <div className="form">
      <Escolha rotulo="Tipo" valor={o.type} opcoes={[['porta', 'Porta'], ['janela', 'Janela']]} aoMudar={v => mudar(p, 'openings', x => { if (v === 'porta' && x.type !== 'porta') { x.h = x.sill + x.h; x.sill = 0; } x.type = v; })} />
      <Dois>
        <Campo rotulo="Início no eixo" sufixo="cm" valor={o.pos} validar={v => v < 0 || v + o.w > comprimento(w) ? 'Fora da parede' : null} aoMudar={v => set('pos', v)} />
        <Campo rotulo="Largura do vão" sufixo="cm" valor={o.w} faixa="w" aoMudar={v => set('w', v)} />
      </Dois>
      <Dois>
        <Campo rotulo="Peitoril" sufixo="cm" valor={o.sill} faixa="sill" aoMudar={v => set('sill', v)} />
        <Campo rotulo="Altura do vão" sufixo="cm" valor={o.h} faixa="h" aoMudar={v => set('h', v)} />
      </Dois>
      <Dois>
        <Escolha rotulo="Verga" valor={(o.verga as string) || 'auto'} opcoes={[['auto', 'Automática'], ['alvenaria', 'Alvenaria (canaleta)'], ['concreto', 'Concreto pré-moldado']]} aoMudar={v => set('verga', v)} />
        <Escolha rotulo="Fiadas da verga" valor={String(o.vergaN || vergaNPadrao(o, C as {vergaVao2?: number}))} opcoes={[['1', '1'], ['2', '2'], ['3', '3'], ['4', '4']]} aoMudar={v => set('vergaN', +v)} />
      </Dois>
      <p className="vazio">Início medido do eixo do nó inicial da parede ({horizontal(w) ? 'esquerda' : 'topo'}). Corta as fiadas {k0} a {k1}{lo?.kVerga != null ? `; verga na fiada ${lo.kVerga + 1}` : ''}{lo?.kContra != null && lo.kContra >= 0 ? `; contraverga na fiada ${lo.kContra + 1}` : ''}.</p>
    </div>
    {iss.length ? <Aviso>{iss.map(t => <div key={t}>{t}</div>)}</Aviso> : <Aviso ok>Vão modular: fecha com blocos inteiros, sem cortes.</Aviso>}
    <div className="acoes">
      {iss.length > 0 && <button type="button" className="bt-principal" onClick={() => mudar(p, 'openings', x => Object.assign(x, ajustarAbertura(C, w.t ?? C.t, x)))}>Ajustar à modulação</button>}
      <button type="button" className="bt-secundario" onClick={() => p.setSel({tipo: 'parede', id: w.id})}>← {w.name}</button>
      <Excluir p={p} tipo="abertura" rotulo={porta ? 'porta' : 'janela'} />
    </div>
  </>;
}

function PainelLaje(p: P) {
  const {pav, R, id} = p;
  const s: any = pav.slabs.find(x => x.id === id)!;
  const set = (k: string, v: any) => mudar(p, 'slabs', x => { x[k] = v; });
  const apoios = R.lines.filter(l => l.kind !== 'vedacao' && l.sup.some(x => x.s.id === id)).map(l => l.label);
  const dx = s.x2 - s.x1, dy = s.y2 - s.y1;
  return <>
    <Titulo nome={`Laje ${s.name}`} tag="laje" />
    <div className="form">
      <Campo rotulo="Nome" texto valor={s.name} aoMudar={v => set('name', v)} />
      <Dois>
        <Campo rotulo="Espessura" sufixo="cm" valor={s.esp} faixa="esp" aoMudar={v => set('esp', v)} />
        <Campo rotulo="Nível (face inferior)" sufixo="cm" valor={s.level} faixa="level" aoMudar={v => set('level', v)} />
      </Dois>
      <NivelDoElemento p={p} lista="slabs" tipo="laje" o={s} />
      <Escolha rotulo="Tipo" valor={s.tipo || 'macica'} opcoes={[['macica', 'Maciça de concreto armado'], ['tre1', 'Treliçada unidirecional'], ['tre2', 'Treliçada bidirecional'], ['prelaje', 'Laje painel (pré-laje treliçada maciça)'], ...(s.tipo === 'alveolar' ? [['alveolar', 'Painel alveolar protendido (projetos antigos)'] as [string, string]] : [])]} aoMudar={v => set('tipo', v)} />
      <Escolha rotulo="Armação" valor={s.dir || 'bi'} opcoes={[['bi', 'Em cruz (4 bordas)'], ['x', 'Unidirecional, vence em X'], ['y', 'Unidirecional, vence em Y']]} aoMudar={v => set('dir', v)} />
      {(s.dir === 'x' || s.dir === 'y' || ['tre1', 'prelaje', 'alveolar', 'premoldada'].includes(s.tipo)) && (() => {
        const ex = s.dir === 'x' || (s.dir !== 'y' && Math.abs(dx) <= Math.abs(dy)), b0 = ex ? `x = ${fmt(s.x1)}` : `y = ${fmt(s.y1)}`, b1 = ex ? `x = ${fmt(s.x2)}` : `y = ${fmt(s.y2)}`;
        return <Escolha rotulo="Bordas na direção das nervuras (Bastos 11.1)" valor={s.engaste || ''} opcoes={[['', 'Apoiada nas duas (p·ℓ/2 em cada)'], ['ini', `Engastada em ${b0} (0,62·p·ℓ) e apoiada em ${b1}`], ['fim', `Apoiada em ${b0} e engastada em ${b1} (0,62·p·ℓ)`], ['ambos', 'Engastada nas duas (p·ℓ/2 em cada)']]} aoMudar={v => set('engaste', v || undefined)} />;
      })()}
      <Escolha rotulo="Uso (sobrecarga NBR 6120)" valor={s.uso || ''} opcoes={USOS.map(u => [u.k, u.lab])} aoMudar={v => set('uso', v)} />
      <Dois>
        <Campo rotulo="Permanente adicional" sufixo="kN/m²" valor={s.g} vazio faixa="gRev" ph="padrão" aoMudar={v => set('g', v)} />
        <Campo rotulo="Sobrecarga" sufixo="kN/m²" valor={s.q} vazio faixa="qUso" ph="pelo uso" aoMudar={v => set('q', v)} />
      </Dois>
      <Coordenadas o={s} aoMudar={(k, v) => mudar(p, 'slabs', x => { x[k] = v; if (x.x1 > x.x2) [x.x1, x.x2] = [x.x2, x.x1]; if (x.y1 > x.y2) [x.y1, x.y2] = [x.y2, x.y1]; })} />
    </div>
    <dl className="dados">
      <dt>Dimensões (eixos)</dt><dd className="num">{fmt(dx)} × {fmt(dy)} cm</dd>
      <dt>Área</dt><dd className="num">{fmt(dx * dy / 1e4)} m²</dd>
      <dt>Concreto</dt><dd className="num">{fmt(dx * dy * s.esp / 1e6)} m³</dd>
      <dt>Apoios</dt><dd>{apoios.join(', ') || '—'}</dd>
    </dl>
    <p className="vazio">O nível é a face inferior da laje: as paredes estruturais sob ela sobem até ele, com bloco J onde há laje de um lado só e canaleta onde há dos dois.</p>
    <div className="acoes"><Excluir p={p} tipo="laje" rotulo="laje" /></div>
  </>;
}

function PainelViga(p: P) {
  const {pav, R, C, id} = p;
  const b: any = pav.beams.find(x => x.id === id)!, info = R.beams.find(x => x.bm.id === id);
  const set = (k: string, v: any) => mudar(p, 'beams', x => { x[k] = v; });
  const carga = (i: number, k: string, v: any) => mudar(p, 'beams', x => { x.cargas[i][k] = v; });
  return <>
    <Titulo nome={`Viga ${b.name} ${fmt(b.b)}×${fmt(b.h)}`} tag="viga aérea" />
    <div className="form">
      <Campo rotulo="Nome" texto valor={b.name} aoMudar={v => set('name', v)} />
      <Dois>
        <Campo rotulo="Largura b" sufixo="cm" valor={b.b} faixa="b" aoMudar={v => set('b', v)} />
        <Campo rotulo="Altura h" sufixo="cm" valor={b.h} faixa="h" aoMudar={v => set('h', v)} />
      </Dois>
      <Campo rotulo="Topo da viga" sufixo="cm" valor={b.top} vazio faixa="top" ph={info ? `${fmt(info.top)} (auto)` : 'auto'} aoMudar={v => set('top', v)} />
      <NivelDoElemento p={p} lista="beams" tipo="viga" o={b} />
      <Coordenadas o={b} ortogonal aoMudar={set} />
    </div>
    {info && <dl className="dados">
      <dt>Vão</dt><dd className="num">{fmt(comprimento(b))} cm</dd>
      <dt>Topo / fundo</dt><dd className="num">{fmt(info.top)} / {fmt(info.bot)} cm</dd>
      <dt>Apoios</dt><dd style={{color: info.sup.length ? undefined : 'var(--vermelho)'}}>{info.sup.join(', ') || 'nenhum'}</dd>
      <dt>Coxim</dt><dd>{(C as any).coximF} fiada(s) × {fmt((C as any).coximL)} cm</dd>
    </dl>}
    <section className="cartao">
      <div className="rotulo">Cargas manuais (características)</div>
      {(b.cargas || []).map((c: any, i: number) => (
        <div key={i} className="carga">
          <Escolha rotulo="Tipo" valor={c.tipo === 'conc' ? 'conc' : 'dist'} opcoes={[['dist', 'kN/m'], ['conc', 'kN']]} aoMudar={v => carga(i, 'tipo', v)} />
          <Campo rotulo="g" valor={c.g ?? 0} aoMudar={v => carga(i, 'g', v)} />
          <Campo rotulo="q" valor={c.q ?? 0} aoMudar={v => carga(i, 'q', v)} />
          <Campo rotulo={c.tipo === 'conc' ? 'em' : 'de'} sufixo="cm" valor={c.a ?? 0} aoMudar={v => carga(i, 'a', v)} />
          {c.tipo !== 'conc' && <Campo rotulo="até" sufixo="cm" valor={c.b} vazio ph="fim" aoMudar={v => carga(i, 'b', v)} />}
          <button type="button" className="bt-x" aria-label="Remover carga" onClick={() => mudar(p, 'beams', x => { x.cargas.splice(i, 1); })}>×</button>
        </div>
      ))}
      <div className="acoes">
        <button type="button" className="bt-secundario" onClick={() => mudar(p, 'beams', x => { x.cargas = [...(x.cargas || []), {tipo: 'dist', g: 5, q: 0, a: 0, b: null}]; })}>+ Distribuída</button>
        <button type="button" className="bt-secundario" onClick={() => mudar(p, 'beams', x => { x.cargas = [...(x.cargas || []), {tipo: 'conc', g: 10, q: 0, a: Math.round(comprimento(x) / 2)}]; })}>+ Concentrada</button>
      </div>
    </section>
    <p className="vazio">As pontas devem cair no eixo de uma parede: ali a parede recebe um nicho e, abaixo dele, um coxim grauteado.</p>
    <div className="acoes"><Excluir p={p} tipo="viga" rotulo="viga" /></div>
  </>;
}

function PainelEscada(p: P) {
  const {pav, C, id} = p;
  const e: any = pav.stairs.find(x => x.id === id)!, si = stairInfo(e, C as any), bl = 2 * si.espelho + si.piso;
  const set = (k: string, v: any) => mudar(p, 'stairs', x => { x[k] = v; });
  return <>
    <Titulo nome={`Escada ${e.name}`} tag="escada" />
    <div className="form">
      <Dois>
        <Campo rotulo="Nome" texto valor={e.name} aoMudar={v => set('name', v)} />
        <Escolha rotulo="Sobe para" valor={e.dir} opcoes={[['+x', '→ direita'], ['-x', '← esquerda'], ['+y', '↓ baixo (planta)'], ['-y', '↑ cima (planta)']]} aoMudar={v => set('dir', v)} />
      </Dois>
      <Dois>
        <Campo rotulo="Nível de saída" sufixo="cm" valor={e.base} faixa="base" aoMudar={v => set('base', v)} />
        <Campo rotulo="Nível de chegada" sufixo="cm" valor={e.top} faixa="top" aoMudar={v => set('top', v)} />
      </Dois>
      {(() => {
        // níveis de piso: o do pavimento, os patamares (z + 10) e o piso de cima
        const Hf = p.R.lines.length ? floorHeight(p.R, p.C) : p.C.wallH + 10;
        const lv: [number, string][] = [[0, 'Piso do pavimento'], ...p.pav.niveis.slice().sort((a, b) => a.z - b.z).map(n => [n.z + 10, n.name] as [number, string]), [Hf, 'Piso de cima']];
        const op = (v: number): [string, string][] => [['', `— valor digitado (${fmt(v)})`], ...lv.filter(([z]) => Math.abs(z - v) >= 0.5).map(([z, n]) => [String(z), `${n} (${fmt(z)})`] as [string, string]), ...lv.filter(([z]) => Math.abs(z - v) < 0.5).map(([z, n]) => [String(z), `${n} (${fmt(z)})`] as [string, string])];
        const atual = (v: number) => { const m = lv.find(([z]) => Math.abs(z - v) < 0.5); return m ? String(m[0]) : ''; };
        return <Dois>
          <Escolha rotulo="Sai de" valor={atual(e.base)} opcoes={op(e.base)} aoMudar={v => { if (v !== '') set('base', +v); }} />
          <Escolha rotulo="Chega em" valor={atual(e.top)} opcoes={op(e.top)} aoMudar={v => { if (v !== '') set('top', +v); }} />
        </Dois>;
      })()}
      <Campo rotulo="Espessura da laje da escada" sufixo="cm" valor={e.esp} faixa="esp" aoMudar={v => set('esp', v)} />
      <Coordenadas o={e} aoMudar={(k, v) => mudar(p, 'stairs', x => { x[k] = v; if (x.x1 > x.x2) [x.x1, x.x2] = [x.x2, x.x1]; if (x.y1 > x.y2) [x.y1, x.y2] = [x.y2, x.y1]; })} />
    </div>
    <dl className="dados">
      <dt>Degraus</dt><dd className="num">{si.n}</dd>
      <dt>Espelho</dt><dd className="num">{fmt(si.espelho)} cm</dd>
      <dt>Piso</dt><dd className="num">{fmt(si.piso)} cm</dd>
      <dt>2e + p</dt><dd className="num">{fmt(bl)} cm</dd>
    </dl>
    {bl < 63 || bl > 64.5 ? <Aviso>Fórmula de Blondel: 2e + p deveria ficar entre 63 e 64 cm. Ajuste o comprimento do lance ou os níveis.</Aviso> : <Aviso ok>Degraus confortáveis (Blondel).</Aviso>}
    <div className="acoes"><Excluir p={p} tipo="escada" rotulo="escada" /></div>
  </>;
}

function PainelGraute(p: P) {
  const {pav, id} = p;
  const g: any = pav.grout.find(x => x.id === id)!, w = pav.walls.find(x => x.id === g.wallId)!;
  const set = (k: string, v: any) => mudar(p, 'grout', x => { x[k] = v; });
  const ponto = g.type === 'ponto', L = comprimento(w);
  return <>
    <Titulo nome={ponto ? `Graute em x = ${fmt(g.pos)}` : `Faixa ${fmt(g.len)} × ${fmt(g.y1 - g.y0)}`} tag={`na parede ${w.name}`} />
    <div className="form">
      {ponto ? <Dois>
        <Campo rotulo="Posição no eixo" sufixo="cm" valor={g.pos} validar={v => v < 0 || v > L ? 'Fora da parede' : null} aoMudar={v => set('pos', v)} />
        <Campo rotulo="Armadura" texto valor={g.bar ?? ''} vazio ph="ex.: 1Ø10" aoMudar={v => set('bar', v)} />
      </Dois> : <>
        <Dois>
          <Campo rotulo="Início no eixo" sufixo="cm" valor={g.pos} aoMudar={v => set('pos', v)} />
          <Campo rotulo="Comprimento" sufixo="cm" valor={g.len} aoMudar={v => set('len', v)} />
        </Dois>
        <Dois>
          <Campo rotulo="Altura inicial" sufixo="cm" valor={g.y0} aoMudar={v => set('y0', v)} />
          <Campo rotulo="Altura final" sufixo="cm" valor={g.y1} aoMudar={v => set('y1', v)} />
        </Dois>
        <Escolha rotulo="Furos grauteados" valor={String(g.cada || 1)} opcoes={[['1', 'Todos os furos'], ['2', 'A cada dois furos']]} aoMudar={v => set('cada', +v)} />
      </>}
      <p className="vazio">{ponto ? 'Graute em toda a altura da parede, com a armadura indicada. A paginação alinha um furo de bloco com este ponto em todas as fiadas.' : 'Furos dos blocos dentro da faixa grauteados.'}</p>
    </div>
    <div className="acoes">
      <button type="button" className="bt-secundario" onClick={() => p.setSel({tipo: 'parede', id: w.id})}>← {w.name}</button>
      <Excluir p={p} tipo="graute" rotulo={ponto ? 'ponto' : 'faixa'} />
    </div>
  </>;
}

function PainelPilar(p: P) {
  const {pav, R, C, id} = p;
  const pl = pav.pillars.find(x => x.id === id)!, info = R.pillars.find(x => x.pl.id === id);
  const iss = R.warnings.filter(w => w.msg.startsWith(`Pilar ${pl.name} `));
  const set = (k: string, v: any) => mudar(p, 'pillars', x => { x[k] = v; });
  const ajustar = () => {
    const lh = R.lines.find(l => l.o === 'H' && l.pils.some(x => x.id === id)) ?? null, lv = R.lines.find(l => l.o === 'V' && l.pils.some(x => x.id === id)) ?? null;
    mudar(p, 'pillars', x => Object.assign(x, ajustarPilar(modulo(C), x, lh, lv)));
  };
  return <>
    <Titulo nome={`Pilar ${pl.name} ${fmt(pl.bx)}×${fmt(pl.by)}`} tag={({concreto: 'concreto', metalico: 'metálico', generico: 'genérico', bloco: 'bloco pilar'} as Record<string, string>)[pl.mat] ?? pl.mat} />
    <div className="form">
      <Dois>
        <Campo rotulo="Nome" texto valor={pl.name} aoMudar={v => set('name', v)} />
        <Escolha rotulo="Material" valor={pl.mat} opcoes={[['concreto', 'Concreto armado'], ['bloco', 'Bloco pilar grauteado'], ['metalico', 'Metálico'], ['generico', 'Genérico']]} aoMudar={v => set('mat', v)} />
      </Dois>
      <Dois>
        <Campo rotulo="Dimensão em X" sufixo="cm" valor={pl.bx} faixa="b" aoMudar={v => set('bx', v)} />
        <Campo rotulo="Dimensão em Y" sufixo="cm" valor={pl.by} faixa="b" aoMudar={v => set('by', v)} />
      </Dois>
      <Dois>
        <Campo rotulo="Centro X" sufixo="cm" valor={pl.x} aoMudar={v => set('x', v)} />
        <Campo rotulo="Centro Y" sufixo="cm" valor={pl.y} aoMudar={v => set('y', v)} />
      </Dois>
      <Dois>
        <Campo rotulo="Base" sufixo="cm" valor={pl.base} faixa="base" aoMudar={v => set('base', v)} />
        <Campo rotulo="Topo" sufixo="cm" valor={pl.top} vazio faixa="top" ph={info ? `${fmt(info.top)} (auto)` : 'auto'} aoMudar={v => set('top', v)} />
      </Dois>
    </div>
    {info && <dl className="dados"><dt>Paredes interrompidas</dt><dd>{info.sup.join(', ') || 'nenhuma'}</dd><dt>Altura</dt><dd className="num">{fmt(info.bot)} a {fmt(info.top)} cm</dd></dl>}
    {iss.length ? <Aviso>{iss.map((w, i) => <div key={i}><b>{w.line}</b> {w.msg.replace(`Pilar ${pl.name} `, '')}</div>)}</Aviso> : <Aviso ok>Faces na malha de juntas: a alvenaria encosta no pilar sem cortes.</Aviso>}
    <p className="vazio">Só modulação: o programa não dimensiona o pilar nem conta com ele no cálculo da alvenaria.</p>
    <div className="acoes">
      {iss.length > 0 && <button type="button" className="bt-principal" onClick={ajustar}>Ajustar à modulação</button>}
      <Excluir p={p} tipo="pilar" rotulo="pilar" />
    </div>
  </>;
}

function SemSelecao(p: Props) {
  const {S, pav, setSel, trocar, aoPavimento} = p;
  const i = S.floors.findIndex((f: any) => f.id === pav.id), n = S.floors.length;
  const nomeNovo = i === n - 1 ? `${n}º pavimento` : 'Pavimento';
  const novoPav = (copia: boolean) => {
    const N = JSON.parse(JSON.stringify(S)), f = N.floors[i];
    const g = copia ? copiarPavimento(f, nomeNovo, novoId) : pavimentoVazio(novoId(), nomeNovo);
    N.floors.splice(i + 1, 0, g); numerarPavimentos(N); sincronizarAtivo(N, g.id); trocar(N); aoPavimento(g.id);
  };
  const excluirPav = () => {
    const N = JSON.parse(JSON.stringify(S)); N.floors.splice(i, 1); numerarPavimentos(N);
    const nf = N.floors[Math.max(0, i - 1)]; sincronizarAtivo(N, nf.id); trocar(N); aoPavimento(nf.id);
  };
  const mudarPav = (k: 'name' | 'repeat' | 'h', v: any) => {
    const N = JSON.parse(JSON.stringify(S)), f = N.floors[i];
    if (k === 'h' && v == null) delete f.h; else f[k] = k === 'repeat' ? Math.max(1, Math.round(v)) : v;
    sincronizarAtivo(N, N.active); trocar(N);
  };
  const outros: [TipoElemento, any, string][] = [
    ...pav.slabs.map(x => ['laje', x, `laje · h ${fmt(x.esp)} · nível ${fmt(x.level)}`] as [TipoElemento, any, string]),
    ...pav.beams.map(x => ['viga', x, `viga ${fmt(x.b)}×${fmt(x.h)}`] as [TipoElemento, any, string]),
    ...pav.stairs.map(x => ['escada', x, `escada ${fmt(x.base)} → ${fmt(x.top)}`] as [TipoElemento, any, string]),
    ...pav.pillars.map(x => ['pilar', x, `pilar ${fmt(x.bx)}×${fmt(x.by)}`] as [TipoElemento, any, string])
  ];
  const nEst = pav.walls.filter(w => w.kind !== 'vedacao').length;
  const nv = pav.niveis.find(x => x.id === p.nivel) ?? null;
  return <>
    <Titulo nome={nv ? `${pav.name} ↳ ${nv.name}` : pav.name} tag={nv ? 'nível intermediário' : pav.repeat > 1 ? `tipo ×${pav.repeat}` : 'pavimento'} />
    <NiveisDoEdificio {...p} />
    {nv ? <NivelAtivo {...p} /> : <section className="cartao">
      <div className="rotulo">Pavimento {pav.name}</div>
      <Dois>
        <Campo rotulo="Nome do pavimento" texto valor={pav.name} aoMudar={v => mudarPav('name', v)} />
        <Campo rotulo="Repetições (tipo)" valor={pav.repeat} validar={v => v < 1 ? 'Mínimo 1' : null} aoMudar={v => mudarPav('repeat', v)} />
      </Dois>
      <Dois>
        <Campo rotulo="Altura das paredes" sufixo="cm" valor={pav.h ?? null} vazio faixa="wallH" ph="pela laje (auto)" aoMudar={v => mudarPav('h', v)} />
        <p className="vazio" style={{margin: 0, fontSize: 13, alignSelf: 'end'}}>Com valor, as paredes vão até essa altura; a laje mais baixa apoia na canaleta da fiada dela e o que passa vira platibanda. O respaldo de cada parede continua valendo.</p>
      </Dois>
      <div className="acoes">
        <button type="button" className="bt-secundario" onClick={() => novoPav(true)}>+ Pavimento acima (cópia)</button>
        <button type="button" className="bt-secundario" onClick={() => novoPav(false)}>+ Pavimento acima (vazio)</button>
        <button type="button" className="bt-secundario" onClick={() => { const id = novoId(); p.editar(pav.id, f => { f.niveis.push(novoNivel(f, p.C, id)); }); p.aoNivel(id); }}>+ Nível intermediário</button>
      </div>
      <p className="vazio" style={{margin: 0, fontSize: 13}}>Nível intermediário: patamar de escada, laje rebaixada ou viga a meia altura dentro deste pavimento.</p>
      <div className="acoes">
        <button type="button" className="bt-secundario" onClick={() => { const N = JSON.parse(JSON.stringify(S)); renomearPorPavimento(N.floors[i], i); sincronizarAtivo(N, N.floors[i].id); trocar(N); }}>
          Renomear pelo padrão ({nomePorPavimento([], 'PAR', i)}, {nomePorPavimento([], 'V', i)}, {nomePorPavimento([], 'L', i)}…)
        </button>
        {n > 1 && <button type="button" className="bt-perigo" onClick={excluirPav}>Excluir pavimento</button>}
      </div>
      <p className="vazio" style={{margin: 0, fontSize: 13}}>Renomear numera paredes, vigas, lajes, escadas e pilares pela posição, com a centena do pavimento (térreo 00X, superior 10X). Ctrl+Z desfaz.</p>
    </section>}
    {!nv && <BaseDoPavimento {...p} />}
    <section className="cartao">
      <div className="rotulo">Paredes ({nEst} estruturais, {pav.walls.length - nEst} vedação)</div>
      <div className="lista">
        {pav.walls.map(w => <button key={w.id} type="button" className="item" onClick={() => setSel({tipo: 'parede', id: w.id})}><span>{w.name}{w.kind === 'vedacao' ? ' · ved.' : ''}</span><small>{fmt(comprimento(w))} cm</small></button>)}
        {!pav.walls.length && <span className="vazio">Nenhuma parede. Use a ferramenta Estrutural (W) e clique no início e no fim.</span>}
      </div>
    </section>
    {outros.length > 0 && <section className="cartao">
      <div className="rotulo">Lajes, vigas, escadas e pilares</div>
      <div className="lista">{outros.map(([t, x, d]) => <button key={x.id} type="button" className="item" onClick={() => setSel({tipo: t, id: x.id})}><span>{x.name}</span><small>{d}</small></button>)}</div>
    </section>}
    <p className="vazio"><b>Atalhos:</b> V selecionar · W estrutural · Q vedação · D porta · J janela · L laje · B viga · E escada · P pilar · G graute · Delete exclui · Ctrl+Z desfaz · Ctrl+Y refaz. Tudo se prende às pontas das paredes, aos alinhamentos e à malha de {fmt(p.C.grid)} cm.</p>
  </>;
}

/** elementos lançados num nível: do pavimento (sem nível) ou de um nível intermediário (nv) */
function contagem(f: PavimentoL, nv: string | null): string[] {
  const de = <T extends {nv?: string | null}>(xs: T[]) => xs.filter(x => (x.nv ?? null) === nv).length;
  const nW = de(f.walls as any[]), nL = de(f.slabs as any[]), nB = de(f.beams as any[]), nE = de(f.stairs as any[]), nP = nv ? 0 : f.pillars.length, nA = nv ? 0 : f.openings.length;
  const t = (k: number, um: string, varios: string) => k ? [`${k} ${k === 1 ? um : varios}`] : [];
  return [...t(nW, 'parede', 'paredes'), ...t(nA, 'abertura', 'aberturas'), ...t(nL, 'laje', 'lajes'), ...t(nB, 'viga', 'vigas'), ...t(nE, 'escada', 'escadas'), ...t(nP, 'pilar', 'pilares')];
}

/**
 * Níveis do edifício, de cima para baixo como num corte: cada pavimento com a cota do piso (e das repetições), os
 * níveis intermediários dele (+z acima do piso, fiada) e o que está associado a cada um: planta base (DXF) e
 * elementos lançados. Clique leva ao nível.
 */
function NiveisDoEdificio(p: Props) {
  const {S, A, C, pav, nivel, aoPavimento, aoNivel, aoFundacao} = p;
  const ch = alturaFiada(C), bases = basesDosPavimentos({S, pag: A.pag});
  const altura = (f: any) => { const R = A.pag[f.id]; return R && R.lines.length ? floorHeight(R, C) : C.wallH + 10; };
  const floors: PavimentoL[] = S.floors;
  const ult = floors[floors.length - 1], topo = ult ? (bases[ult.id] ?? 0) + altura(ult) * (ult.repeat ?? 1) : 0;
  const cota = (z: number) => `${z >= 0 ? '+' : ''}${fmt(z)}`;
  const chips = (xs: string[], vazio: string) => <span className="nivel-chips">{xs.length ? xs.map(x => <span key={x} className="nivel-chip">{x}</span>) : <span className="nivel-chip vazio">{vazio}</span>}</span>;
  const ir = (f: PavimentoL, n: string | null) => { if (f.id !== pav.id) aoPavimento(f.id); aoNivel(n); };
  return (
    <section className="cartao">
      <div className="rotulo">Níveis do edifício</div>
      <div className="niveis-edificio" role="list">
        <div className="nivel-topo"><span>topo</span><span className="num">{cota(topo)} cm</span></div>
        {floors.slice().reverse().map(f => {
          const z0 = bases[f.id] ?? 0, h = altura(f), rep = f.repeat ?? 1, base = (f as any).base;
          const ativoPav = f.id === pav.id && !nivel;
          return <div key={f.id} role="listitem" className="nivel-grupo">
            {f.niveis.slice().sort((a, b) => b.z - a.z).map(n => (
              <button key={n.id} type="button" className="nivel-linha inter" aria-pressed={f.id === pav.id && n.id === nivel} onClick={() => ir(f, n.id)}>
                <span className="nivel-cab"><span className="nivel-nome">↳ {n.name}</span><span className="num">{cota(z0 + n.z)} cm <small>({z0 ? `+${fmt(n.z)} acima do piso · ` : ''}fiada {Math.round(n.z / ch)})</small></span></span>
                {chips(contagem(f, n.id), 'nada lançado')}
              </button>
            ))}
            <button type="button" className="nivel-linha" aria-pressed={ativoPav} onClick={() => ir(f, null)}>
              <span className="nivel-cab">
                <span className="nivel-nome">{f.name}{rep > 1 && <span className="tag">×{rep}</span>}</span>
                <span className="num">piso {cota(z0)} cm{rep > 1 ? ` a ${cota(z0 + h * (rep - 1))}` : ''} <small>· pé-direito {fmt(h)}</small></span>
              </span>
              <span className={`nivel-desenho${base ? (base.visivel ? '' : ' oculto') : ' vazio'}`} title={base ? (base.visivel ? 'Planta base visível sob o desenho' : 'Planta base oculta') : 'Nenhuma planta base importada'}>
                {base ? <>Planta base: <b>{base.nome}</b>{base.visivel ? '' : ' (oculta)'}</> : 'Sem planta base (DXF)'}
              </span>
              {chips(contagem(f, null), 'nada lançado')}
            </button>
          </div>;
        })}
        {aoFundacao && <button type="button" className="nivel-linha fundacao" onClick={aoFundacao}>
          <span className="nivel-cab"><span className="nivel-nome">Fundação</span><span className="num">abaixo do piso do térreo</span></span>
          <span className="nivel-chips"><span className="nivel-chip">blocos, sapatas, radier e baldrames</span></span>
        </button>}
      </div>
      <p className="vazio" style={{margin: 0, fontSize: 13}}>Clique num nível para lançar nele. Cotas em cm a partir do piso do térreo.</p>
    </section>
  );
}

/** nível intermediário ativo: nome, altura acima do piso e o que muda no lançamento */
function NivelAtivo(p: Props) {
  const {pav, C, nivel, aoNivel, editar} = p;
  const at = pav.niveis.find(n => n.id === nivel);
  if (!at) return null;
  return (
    <section className="cartao">
      <div className="rotulo">Nível intermediário {at.name} · pavimento {pav.name}</div>
      <Dois>
        <Campo rotulo="Nome do nível" texto valor={at.name} aoMudar={v => editar(pav.id, f => { const n = f.niveis.find(x => x.id === at.id); if (n) n.name = v; })} />
        <Campo rotulo="Altura acima do piso" sufixo="cm" valor={at.z} validar={v => v <= 0 ? 'Maior que zero' : null} aoMudar={v => editar(pav.id, f => definirAlturaNivel(f, C, at.id, v))} />
      </Dois>
      <p className="vazio" style={{margin: 0}}>O que for lançado agora fica neste nível: lajes com a face inferior em +{fmt(at.z)} cm, vigas com o topo nessa altura, paredes subindo só até ela e escadas chegando ao piso do patamar. As paredes que passam pelo nível recebem cinta de canaleta sob a laje e nicho com coxim sob as vigas.</p>
      <div className="acoes">
        <button type="button" className="bt-secundario" onClick={() => aoNivel(null)}>Voltar ao pavimento {pav.name}</button>
        <button type="button" className="bt-perigo" onClick={() => { editar(pav.id, f => excluirNivel(f, at.id)); aoNivel(null); }}>Excluir nível</button>
      </div>
    </section>
  );
}

/** planta base (DXF) do pavimento: importar, ajustar escala e origem, ocultar ou remover */
function BaseDoPavimento(p: Props) {
  const {pav, editar} = p;
  const [aberto, setAberto] = useState(false);
  const base = (pav as any).base ?? null;
  const gravar = (b: any) => editar(pav.id, f => { if (b) (f as any).base = b; else delete (f as any).base; });
  return (
    <section className="cartao">
      <div className="rotulo">Planta base (DXF) · {pav.name}</div>
      {base ? <>
        <span className="vazio">{base.nome} · {fmt(base.escala, 4)} cm por unidade</span>
        <label className="check"><input type="checkbox" checked={base.visivel} onChange={e => gravar({...base, visivel: e.target.checked})} />Mostrar sob o desenho</label>
        <div className="acoes">
          <button type="button" className="bt-secundario" onClick={() => setAberto(true)}>Escala, origem e camadas</button>
          <button type="button" className="bt-perigo" onClick={() => gravar(null)}>Remover</button>
        </div>
      </> : <>
        <span className="vazio">Importe a planta de arquitetura em DXF para lançar as paredes por cima dela.</span>
        <div className="acoes"><button type="button" className="bt-secundario" onClick={() => setAberto(true)}>Importar DXF…</button></div>
      </>}
      {aberto && <DialogoBase inicial={base} nomePav={pav.name} aoAplicar={gravar} aoFechar={() => setAberto(false)} />}
    </section>
  );
}
