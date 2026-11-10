/* eslint-disable @typescript-eslint/no-explicit-any */
import type {ReactNode} from 'react';
import type {Linha, ResultadoPaginacao, Peca} from '@hxf/core/motor';
import {pillarRect, stairInfo} from '@hxf/core/motor';
import {fmt, comprimento, horizontal, type PavimentoL, type ConfigLancamento} from '@hxf/core';
import {Desenho2D, type Interacao} from './Desenho2D';
import {corPeca, furos, limites, retParede} from './geometria';
import type {Previa, Sel} from '../estado/lancamento';

interface Props {
  R: ResultadoPaginacao;
  /** pavimento desenhado (durante um arrasto, a prévia do resultado) */
  pav: PavimentoL;
  /** pavimento de baixo, tracejado, para alinhar as paredes */
  pavBaixo: PavimentoL | null;
  C: ConfigLancamento;
  sel: Sel | null;
  /** com fiada: mostra os blocos dessa fiada (1 = primeira) */
  fiada?: number;
  /** escreve o comprimento em cada bloco */
  medidas?: boolean;
  previa: Previa;
  interacao: Interacao;
  /** muda quando o enquadramento deve voltar ao pavimento inteiro */
  chave: string;
  /** durante o arrasto os pontos automáticos de graute (da paginação anterior) ficam escondidos */
  arrastando: boolean;
}

const TRACO = '#3f4d49';
type Seg = {x1: number; y1: number; x2: number; y2: number};
/** grupo no sistema da parede: u ao longo do eixo a partir do nó inicial, v na espessura (centro em 0) */
const noEixo = (w: Seg): string => horizontal(w) ? `translate(${w.x1} ${w.y1})` : `matrix(0 1 1 0 ${w.x1} ${w.y1})`;
/** retângulo da parede de face a face nas pontas */
function retSeg(w: Seg, t: number) {
  const x0 = Math.min(w.x1, w.x2), x1 = Math.max(w.x1, w.x2), y0 = Math.min(w.y1, w.y2), y1 = Math.max(w.y1, w.y2);
  return horizontal(w) ? {x: x0 - t / 2, y: w.y1 - t / 2, w: x1 - x0 + t, h: t} : {x: w.x1 - t / 2, y: y0 - t / 2, w: t, h: y1 - y0 + t};
}

/** planta do pavimento: elementos lançados (editáveis) ou, no modo fiada, os blocos da fiada escolhida */
export function Planta({R, pav, pavBaixo, C, sel, fiada, medidas, previa, interacao, chave, arrastando}: Props) {
  const q = limites(R);
  const k = fiada ? fiada - 1 : null;
  const tw = (w: {t: number | null}) => w.t ?? C.t;
  const eSel = (tipo: string, id: string) => sel?.tipo === tipo && sel.id === id;
  return (
    <Desenho2D quadro={q} chave={chave} rotulo={fiada ? `Planta da fiada ${fiada}` : 'Planta do pavimento'} interacao={interacao} malha={C.grid || 15}>
      {/* pavimento de baixo, como referência */}
      {pavBaixo && k == null && pavBaixo.walls.map(w => { const r = retSeg(w, tw(w)); return <rect key={'b' + w.id} x={r.x} y={r.y} width={r.w} height={r.h} fill="none" stroke="#9aa79f" strokeWidth={0.8} strokeDasharray="5 4" pointerEvents="none" />; })}

      {pav.slabs.map(s => (
        <g key={s.id} data-el={`laje:${s.id}`} style={{cursor: 'pointer'}}>
          <rect x={s.x1} y={s.y1} width={s.x2 - s.x1} height={s.y2 - s.y1} fill={s.nv ? 'rgba(241,102,46,.08)' : 'rgba(103,174,134,.14)'} stroke="#8fb5a8" strokeWidth={0.8} strokeDasharray="6 4" />
          <text x={s.x1 + 18} y={s.y1 + 30} fontSize={11} fill="var(--verde)" fontFamily="var(--fonte-titulo)" fontWeight={700} pointerEvents="none">{s.name}<tspan fontWeight={400}> · h {fmt(s.esp)} · nível {fmt(s.level)}</tspan></text>
        </g>
      ))}
      {k == null && pav.stairs.map(e => <EscadaPlanta key={e.id} e={e} C={C} />)}

      {k != null ? (
        <>
          {/* o contorno de todas as paredes vai por baixo: assim o fundo de uma parede não cobre os blocos da outra
              num encontro (ex.: o bloco T da parede que passa) */}
          {R.lines.map(l => { const r = retParede(l); return <rect key={'f' + l.key} x={r.x} y={r.y} width={r.w} height={r.h} fill="#d9dccf" stroke="#b5bca8" strokeWidth={0.5} pointerEvents="none" />; })}
          {R.lines.map(l => <LinhaFiada key={l.key} l={l} k={k} medidas={!!medidas} selecionada={!!sel && sel.tipo === 'parede' && l.ids.includes(sel.id)} />)}
        </>
      ) : (
        <>
          {/* contorno de todas as paredes e depois o preenchimento: os encontros ficam sem emenda */}
          {pav.walls.map(w => { const r = retSeg(w, tw(w)); return <rect key={'c' + w.id} x={r.x} y={r.y} width={r.w} height={r.h} fill="none" stroke={TRACO} strokeWidth={2} strokeDasharray={w.kind === 'vedacao' ? '5 3' : undefined} pointerEvents="none" />; })}
          {pav.walls.map(w => {
            const t = tw(w), r = retSeg(w, t), ved = w.kind === 'vedacao';
            return (
              <g key={w.id} data-el={`parede:${w.id}`} aria-label={`Parede ${w.name}`} style={{cursor: 'pointer'}}>
                <rect x={r.x} y={r.y} width={r.w} height={r.h} fill={ved ? '#f4f5ef' : 'var(--b-inteiro)'} />
                <title>{`${w.name} · ${fmt(comprimento(w))} cm${ved ? ' · vedação' : ''}`}</title>
              </g>
            );
          })}
          {pav.openings.map(o => {
            const w = pav.walls.find(x => x.id === o.wallId); if (!w) return null;
            const t = tw(w), porta = o.type === 'porta';
            return (
              <g key={o.id} data-el={`abertura:${o.id}`} transform={noEixo(w)} style={{cursor: 'pointer'}} aria-label={`${porta ? 'Porta' : 'Janela'} ${fmt(o.w)} × ${fmt(o.h)}`}>
                <rect x={o.pos} y={-t / 2 - 0.5} width={o.w} height={t + 1} fill="#fff" stroke="var(--verde)" strokeWidth={0.8} />
                {porta
                  ? <path d={`M${o.pos} ${t / 2}V${t / 2 + o.w * 0.9}M${o.pos} ${t / 2 + o.w * 0.9}A${o.w * 0.9} ${o.w * 0.9} 0 0 0 ${o.pos + o.w * 0.9} ${t / 2}`} fill="none" stroke="var(--verde)" strokeWidth={0.8} strokeDasharray="3 2" />
                  : <path d={`M${o.pos} ${-t / 6}H${o.pos + o.w}M${o.pos} ${t / 6}H${o.pos + o.w}`} stroke="var(--verde)" strokeWidth={0.8} />}
                {eSel('abertura', o.id) && <rect x={o.pos - 2} y={-t / 2 - 3} width={o.w + 4} height={t + 6} fill="none" stroke="var(--laranja)" strokeWidth={2.5} pointerEvents="none" />}
              </g>
            );
          })}
          {!arrastando && R.lines.flatMap(l => l.pts.filter(p => !p.manual).map((p, i) => {
            const x = l.o === 'H' ? l.x1 + p.d : l.x1, y = l.o === 'H' ? l.y1 : l.y1 + p.d;
            return <circle key={l.key + i} cx={x} cy={y} r={2.2} fill="#7fa597" pointerEvents="none" />;
          }))}
          {pav.grout.map(g => {
            const w = pav.walls.find(x => x.id === g.wallId); if (!w) return null;
            const t = tw(w), s = eSel('graute', g.id);
            return (
              <g key={g.id} data-el={`graute:${g.id}`} transform={noEixo(w)} style={{cursor: 'pointer'}} aria-label={g.type === 'ponto' ? `Ponto de graute ${g.bar ?? ''}` : 'Faixa de graute'}>
                {g.type === 'ponto'
                  ? <><circle cx={g.pos} cy={0} r={5} fill="transparent" /><circle cx={g.pos} cy={0} r={3.4} fill="var(--verde)" stroke={s ? 'var(--laranja)' : '#fff'} strokeWidth={s ? 2 : 0.8} /></>
                  : <rect x={g.pos} y={-t / 2} width={g.len ?? 0} height={t} fill="url(#hachura-graute)" stroke={s ? 'var(--laranja)' : 'var(--verde)'} strokeWidth={s ? 2.5 : 0.8} />}
              </g>
            );
          })}
        </>
      )}

      {pav.pillars.map(p => {
        const r = pillarRect(p);
        return (
          <g key={p.id} data-el={`pilar:${p.id}`} style={{cursor: 'pointer'}} aria-label={`Pilar ${p.name}`}>
            <rect x={r.x1} y={r.y1} width={r.x2 - r.x1} height={r.y2 - r.y1} fill="#55635e" stroke={TRACO} strokeWidth={1} />
            <path d={`M${r.x1} ${r.y1}L${r.x2} ${r.y2}M${r.x1} ${r.y2}L${r.x2} ${r.y1}`} stroke="#c9d1cb" strokeWidth={0.6} pointerEvents="none" />
          </g>
        );
      })}

      {/* rótulos numa camada por cima de tudo */}
      {k == null
        ? pav.walls.map(w => {
          const t = tw(w), ved = w.kind === 'vedacao', hz = horizontal(w), L = comprimento(w);
          const m = hz ? {x: Math.min(w.x1, w.x2) + L / 2, y: w.y1 - t / 2 - 8} : {x: w.x1 - t / 2 - 8, y: Math.min(w.y1, w.y2) + L / 2};
          return <text key={'r' + w.id} x={m.x} y={m.y} fontSize={12} textAnchor={hz ? 'middle' : 'end'} fill={ved ? 'var(--vermelho)' : 'var(--verde)'} fontWeight={700} fontFamily="var(--fonte-titulo)" pointerEvents="none" paintOrder="stroke" stroke="#eef0e8" strokeWidth={3}>{w.name}{ved ? ' (ved.)' : ''}</text>;
        })
        : R.lines.map(l => {
          const ved = l.kind === 'vedacao', m = l.o === 'H' ? {x: l.x1 + l.L / 2, y: l.y1 - l.t / 2 - 8} : {x: l.x1 - l.t / 2 - 8, y: l.y1 + l.L / 2};
          return <text key={'r' + l.key} x={m.x} y={m.y} fontSize={12} textAnchor={l.o === 'H' ? 'middle' : 'end'} fill={ved ? 'var(--vermelho)' : 'var(--verde)'} fontWeight={700} fontFamily="var(--fonte-titulo)" pointerEvents="none" paintOrder="stroke" stroke="#eef0e8" strokeWidth={3}>{l.label}{ved ? ' (ved.)' : ''}</text>;
        })}

      {pav.beams.map(b => (
        <g key={b.id} data-el={`viga:${b.id}`} style={{cursor: 'pointer'}} aria-label={`Viga ${b.name}`}>
          <line x1={b.x1} y1={b.y1} x2={b.x2} y2={b.y2} stroke="transparent" strokeWidth={Math.max(14, b.b)} />
          <line x1={b.x1} y1={b.y1} x2={b.x2} y2={b.y2} stroke="var(--vermelho)" strokeWidth={1.4} strokeDasharray="8 5" pointerEvents="none" />
          <text x={(b.x1 + b.x2) / 2} y={(b.y1 + b.y2) / 2 - 6} fontSize={10} textAnchor="middle" fill="var(--vermelho)" fontFamily="var(--fonte-titulo)" pointerEvents="none">{b.name} {fmt(b.b)}×{fmt(b.h)}</text>
        </g>
      ))}

      {sel && (k == null || sel.tipo !== 'parede') && <Selecao sel={sel} pav={pav} C={C} />}
      <PreviaDesenho previa={previa} C={C} />
    </Desenho2D>
  );
}

/** contorno laranja e alças do elemento selecionado (arraste as alças para mudar as pontas ou os cantos) */
function Selecao({sel, pav, C}: {sel: Sel; pav: PavimentoL; C: ConfigLancamento}) {
  const alca = (qual: string, x: number, y: number, titulo: string) => (
    <g key={qual} data-alca={`${sel.tipo}:${sel.id}:${qual}`} style={{cursor: 'move'}}>
      <circle cx={x} cy={y} r={9} fill="transparent" />
      <circle cx={x} cy={y} r={5} fill="#fff" stroke="var(--laranja)" strokeWidth={2.5}><title>{titulo}</title></circle>
    </g>
  );
  const contorno = (x: number, y: number, w: number, h: number) => <rect x={x} y={y} width={w} height={h} fill="none" stroke="var(--laranja)" strokeWidth={3} pointerEvents="none" />;
  let out: ReactNode = null;
  if (sel.tipo === 'parede') {
    const w = pav.walls.find(x => x.id === sel.id); if (!w) return null;
    const r = retSeg(w, w.t ?? C.t);
    out = <>{contorno(r.x - 3, r.y - 3, r.w + 6, r.h + 6)}{alca('p1', w.x1, w.y1, 'Arraste para mudar o início')}{alca('p2', w.x2, w.y2, 'Arraste para mudar o fim')}</>;
  } else if (sel.tipo === 'viga') {
    const b = pav.beams.find(x => x.id === sel.id); if (!b) return null;
    out = <><line x1={b.x1} y1={b.y1} x2={b.x2} y2={b.y2} stroke="var(--laranja)" strokeWidth={4} opacity={0.6} pointerEvents="none" />{alca('p1', b.x1, b.y1, 'Arraste para mudar o início')}{alca('p2', b.x2, b.y2, 'Arraste para mudar o fim')}</>;
  } else if (sel.tipo === 'laje' || sel.tipo === 'escada') {
    const s = (sel.tipo === 'laje' ? pav.slabs : pav.stairs).find(x => x.id === sel.id); if (!s) return null;
    out = <>{contorno(s.x1, s.y1, s.x2 - s.x1, s.y2 - s.y1)}{alca('c0', s.x1, s.y1, 'Canto')}{alca('c1', s.x2, s.y1, 'Canto')}{alca('c2', s.x2, s.y2, 'Canto')}{alca('c3', s.x1, s.y2, 'Canto')}</>;
  } else if (sel.tipo === 'pilar') {
    const p = pav.pillars.find(x => x.id === sel.id); if (!p) return null;
    const r = pillarRect(p);
    out = contorno(r.x1 - 3, r.y1 - 3, r.x2 - r.x1 + 6, r.y2 - r.y1 + 6);
  }
  return <g>{out}</g>;
}

/** escada: lance com os degraus e a seta no sentido da subida */
function EscadaPlanta({e, C}: {e: any; C: ConfigLancamento}) {
  const si = stairInfo(e, C as any), r = si.r, emX = e.dir === '+x' || e.dir === '-x';
  const degraus = Array.from({length: Math.max(0, si.n - 1)}, (_, i) => (i + 1) * si.piso);
  const meio = emX ? (r.y1 + r.y2) / 2 : (r.x1 + r.x2) / 2;
  const [a, b] = e.dir === '+x' ? [r.x1 + 8, r.x2 - 8] : e.dir === '-x' ? [r.x2 - 8, r.x1 + 8] : e.dir === '+y' ? [r.y1 + 8, r.y2 - 8] : [r.y2 - 8, r.y1 + 8];
  const sx = Math.sign(b - a);
  return (
    <g data-el={`escada:${e.id}`} style={{cursor: 'pointer'}} aria-label={`Escada ${e.name}`}>
      <rect x={r.x1} y={r.y1} width={r.x2 - r.x1} height={r.y2 - r.y1} fill="#f3eadf" stroke="#9d7f61" strokeWidth={1} />
      {degraus.map(d => emX
        ? <line key={d} x1={r.x1 + d} y1={r.y1} x2={r.x1 + d} y2={r.y2} stroke="#b89a7c" strokeWidth={0.6} pointerEvents="none" />
        : <line key={d} x1={r.x1} y1={r.y1 + d} x2={r.x2} y2={r.y1 + d} stroke="#b89a7c" strokeWidth={0.6} pointerEvents="none" />)}
      {emX
        ? <path d={`M${a} ${meio}H${b}M${b - sx * 10} ${meio - 6}L${b} ${meio}L${b - sx * 10} ${meio + 6}`} fill="none" stroke="#7a5c40" strokeWidth={1.4} pointerEvents="none" />
        : <path d={`M${meio} ${a}V${b}M${meio - 6} ${b - sx * 10}L${meio} ${b}L${meio + 6} ${b - sx * 10}`} fill="none" stroke="#7a5c40" strokeWidth={1.4} pointerEvents="none" />}
      <text x={r.x1 + 6} y={r.y1 + 14} fontSize={10} fill="#7a5c40" fontFamily="var(--fonte-titulo)" fontWeight={700} pointerEvents="none">{e.name}</text>
    </g>
  );
}

/** o que se está lançando: cursor preso, parede ou laje em andamento, vão ou ponto sob o cursor */
function PreviaDesenho({previa, C}: {previa: Previa; C: ConfigLancamento}) {
  const {cursor, segmento, retangulo, alvo} = previa;
  const cor = 'var(--laranja)';
  const cota = (x: number, y: number, txt: string, anc: 'start' | 'middle' = 'middle') => <text x={x} y={y} fontSize={12} textAnchor={anc} fill="#7a2f10" fontWeight={700} fontFamily="var(--fonte-titulo)" paintOrder="stroke" stroke="#fff" strokeWidth={3}>{txt}</text>;
  return (
    <g pointerEvents="none">
      {segmento && (() => {
        const r = retSeg(segmento.a.x <= segmento.b.x && segmento.a.y <= segmento.b.y ? {x1: segmento.a.x, y1: segmento.a.y, x2: segmento.b.x, y2: segmento.b.y} : {x1: segmento.b.x, y1: segmento.b.y, x2: segmento.a.x, y2: segmento.a.y}, segmento.t);
        const L = Math.abs(segmento.b.x - segmento.a.x) + Math.abs(segmento.b.y - segmento.a.y);
        const viga = segmento.tipo === 'viga';
        return <>
          {viga ? <line x1={segmento.a.x} y1={segmento.a.y} x2={segmento.b.x} y2={segmento.b.y} stroke={cor} strokeWidth={2} strokeDasharray="8 5" />
            : <rect x={r.x} y={r.y} width={r.w} height={r.h} fill="rgba(241,102,46,.25)" stroke={cor} strokeWidth={1.2} strokeDasharray={segmento.tipo === 'vedacao' ? '5 3' : undefined} />}
          {L > 0 && cota((segmento.a.x + segmento.b.x) / 2 + (segmento.a.y === segmento.b.y ? 0 : 14), (segmento.a.y + segmento.b.y) / 2 + (segmento.a.y === segmento.b.y ? -14 : 4), `${fmt(L)} cm`, segmento.a.y === segmento.b.y ? 'middle' : 'start')}
        </>;
      })()}
      {retangulo && (() => {
        const x = Math.min(retangulo.a.x, retangulo.b.x), y = Math.min(retangulo.a.y, retangulo.b.y), w = Math.abs(retangulo.b.x - retangulo.a.x), h = Math.abs(retangulo.b.y - retangulo.a.y);
        return <><rect x={x} y={y} width={w} height={h} fill="rgba(241,102,46,.12)" stroke={cor} strokeWidth={1.4} strokeDasharray="6 4" />{w > 0 && h > 0 && cota(x + w / 2, y + h / 2, `${fmt(w)} × ${fmt(h)} cm`)}</>;
      })()}
      {alvo?.parede && (() => { const r = retSeg(alvo.parede, alvo.parede.t ?? C.t); return <rect x={r.x - 2} y={r.y - 2} width={r.w + 4} height={r.h + 4} fill="none" stroke={cor} strokeWidth={1.5} strokeDasharray="4 3" />; })()}
      {alvo?.parede && alvo.abertura && (() => {
        const w = alvo.parede, t = w.t ?? C.t, o = alvo.abertura;
        return <g transform={noEixo(w)}><rect x={o.pos} y={-t / 2 - 1} width={o.w} height={t + 2} fill="rgba(255,255,255,.85)" stroke={cor} strokeWidth={1.5} /></g>;
      })()}
      {alvo?.parede && alvo.abertura && (() => { const w = alvo.parede, o = alvo.abertura, hz = horizontal(w); return cota(hz ? w.x1 + o.pos + o.w / 2 : w.x1 + (w.t ?? C.t) / 2 + 10, hz ? w.y1 - (w.t ?? C.t) / 2 - 12 : w.y1 + o.pos + o.w / 2, `${fmt(o.w)} × ${fmt(o.h)}${o.sill ? ` · peit. ${fmt(o.sill)}` : ''}`, hz ? 'middle' : 'start'); })()}
      {alvo?.parede && alvo.graute && <g transform={noEixo(alvo.parede)}><circle cx={alvo.graute.pos} cy={0} r={3.6} fill={cor} /></g>}
      {alvo?.pilar && (() => { const r = pillarRect(alvo.pilar); return <rect x={r.x1} y={r.y1} width={r.x2 - r.x1} height={r.y2 - r.y1} fill="rgba(241,102,46,.45)" stroke={cor} strokeWidth={1.2} />; })()}
      {cursor && (cursor.tipo === 'ponta'
        ? <circle cx={cursor.x} cy={cursor.y} r={5} fill="none" stroke={cor} strokeWidth={1.8} />
        : <path d={`M${cursor.x - 5} ${cursor.y}H${cursor.x + 5}M${cursor.x} ${cursor.y - 5}V${cursor.y + 5}`} stroke={cursor.tipo === 'alinhamento' ? cor : '#7a2f10'} strokeWidth={1.4} />)}
    </g>
  );
}

/** parede (alinhamento da paginação) no modo fiada: blocos da fiada k */
function LinhaFiada({l, k, selecionada, medidas}: {l: Linha; k: number; selecionada: boolean; medidas: boolean}) {
  const r = retParede(l), curso = l.courses[k];
  return (
    <g data-linha={l.key} style={{cursor: 'pointer'}} aria-label={`Parede ${l.label}`}>
      <rect x={r.x} y={r.y} width={r.w} height={r.h} fill="transparent" />
      {curso && (
        <g transform={l.o === 'H' ? `translate(${l.x1} ${l.y1})` : `matrix(0 1 1 0 ${l.x1} ${l.y1})`}>
          {curso.pieces.map((p, i) => <BlocoPlanta key={i} p={p} t={l.t} vertical={l.o === 'V'} barras={l.pts.map(q => q.d)} medidas={medidas} />)}
        </g>
      )}
      {selecionada && <rect x={r.x - 3} y={r.y - 3} width={r.w + 6} height={r.h + 6} fill="none" stroke="var(--laranja)" strokeWidth={3} pointerEvents="none" />}
      <title>{`${l.label} · ${fmt(l.L)} cm · ${l.nC} fiadas`}</title>
    </g>
  );
}

/**
 * Bloco visto de cima, em coordenadas da parede (u ao longo dela, v na espessura, centro em v = 0):
 * paredes laterais (face shells), septos e furos com os cantos arredondados; furo grauteado em verde-escuro,
 * armadura vertical em vermelho; canaleta U e bloco J como calha contínua com a cinta concretada;
 * compensador maciço; trecho sem peça (graute com fôrma) hachurado.
 */
function BlocoPlanta({p, t, vertical, barras, medidas}: {p: Peca; t: number; vertical: boolean; barras: number[]; medidas: boolean}) {
  const L = p.x1 - p.x0, cas = Math.min(2.5, t * 0.18), sep = 2.5, larg = t - 2 * cas;
  const cor = corPeca(p), traco = '#3f4d49';
  // texto sempre na horizontal ou de baixo para cima: na parede vertical o grupo troca os eixos (matriz involutiva),
  // então o texto recebe a mesma matriz para voltar ao sistema da planta e depois gira −90°
  const uc = p.x0 + L / 2;
  const texto = medidas && !p.grf && L >= 9 && (
    <text x={vertical ? 0 : uc} y={vertical ? uc : 0} dy={2} fontSize={5.5} textAnchor="middle" fill="#152826" fontFamily="var(--fonte-titulo)"
      paintOrder="stroke" stroke="#ffffff" strokeWidth={1.6} pointerEvents="none"
      transform={vertical ? `matrix(0 1 1 0 0 0) rotate(-90 0 ${uc})` : undefined}>{fmt(L)}</text>
  );
  if (p.grf) return (
    <g>
      <rect x={p.x0} y={-t / 2} width={L} height={t} fill="var(--vermelho)" opacity={0.85} />
      <path d={`M${p.x0} ${-t / 2}L${p.x1} ${t / 2}M${p.x0} ${t / 2}L${p.x1} ${-t / 2}`} stroke="#fff" strokeWidth={0.5} />
    </g>
  );
  if (p.can || p.lb) {
    // calha contínua: no bloco J a lateral do lado da laje é rebaixada (desenhada mais clara)
    const rebaixo = p.lb ? -p.flange : 0; // flange = lado da aba alta (oposto à laje)
    return (
      <g>
        <rect x={p.x0} y={-t / 2} width={L} height={t} fill={cor} stroke={traco} strokeWidth={0.5} />
        {rebaixo !== 0 && <rect x={p.x0} y={rebaixo > 0 ? t / 2 - cas : -t / 2} width={L} height={cas} fill="#fbe2d4" stroke={traco} strokeWidth={0.3} />}
        <rect x={p.x0 + sep} y={-larg / 2} width={L - 2 * sep} height={larg} rx={1} fill="#a9b5ad" stroke={traco} strokeWidth={0.35} />
        {texto}
      </g>
    );
  }
  const centros = p.cells ? furos(p.x0, L) : [];
  const n = centros.length, comp = n ? (L - (n + 1) * sep) / n : 0;
  return (
    <g>
      <rect x={p.x0} y={-t / 2} width={L} height={t} fill={cor} stroke={traco} strokeWidth={0.5} />
      {comp > 1 && centros.map((c, i) => {
        const cheio = p.gc.includes(i), barra = cheio && barras.some(b => Math.abs(b - c) <= 6);
        return (
          <g key={i}>
            <rect x={c - comp / 2} y={-larg / 2} width={comp} height={larg} rx={Math.min(2, larg / 4)} fill={cheio ? 'var(--verde)' : '#f7f8f3'} stroke={traco} strokeWidth={0.35} />
            {barra && <circle cx={c} cy={0} r={0.9} fill="var(--vermelho)" stroke="#fff" strokeWidth={0.3} />}
          </g>
        );
      })}
      {texto}
    </g>
  );
}
