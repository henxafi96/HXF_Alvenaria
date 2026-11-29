/* eslint-disable @typescript-eslint/no-explicit-any */
import type {ReactNode} from 'react';
import type {Linha, ResultadoPaginacao, Peca} from '@hxf/core/motor';
import {pillarRect, stairInfo, estType} from '@hxf/core/motor';
import {fmt, comprimento, horizontal, paraProjeto, medir, rotuloPeca, type PavimentoL, type ConfigLancamento, type ElementosFundacao, type Ponto} from '@hxf/core';
import {Desenho2D, type Interacao} from './Desenho2D';
import {BasePlanta, MarcaOrigem} from './BasePlanta';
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
  /** nível Fundação: elementos lançados, resultado do cálculo (pode faltar) e parâmetros; o pavimento vira referência */
  fundacao?: {els: ElementosFundacao; K: any | null; Fp: any} | null;
  /** nível intermediário ativo (destaca o que está nele) */
  nivel?: string | null;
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
export function Planta({R, pav, pavBaixo, C, sel, fiada, medidas, previa, interacao, chave, arrastando, fundacao, nivel}: Props) {
  const q = enquadrar(R, (pav as any).base);
  const k = fiada ? fiada - 1 : null;
  const tw = (w: {t: number | null}) => w.t ?? C.t;
  const eSel = (tipo: string, id: string) => sel?.tipo === tipo && sel.id === id;
  return (
    <Desenho2D quadro={q} chave={chave} rotulo={fundacao ? 'Planta da fundação' : fiada ? `Planta da fiada ${fiada}` : 'Planta do pavimento'} interacao={interacao} malha={C.grid || 15}>
      {k == null && (pav as any).base && <><BasePlanta base={(pav as any).base} opacidade={fundacao ? 0.5 : 0.85} />{(pav as any).base.visivel && <MarcaOrigem tam={40} />}</>}
      <g opacity={fundacao ? 0.42 : 1} pointerEvents={fundacao ? 'none' : undefined}>
      {/* pavimento de baixo, como referência */}
      {pavBaixo && k == null && pavBaixo.walls.map(w => { const r = retSeg(w, tw(w)); return <rect key={'b' + w.id} x={r.x} y={r.y} width={r.w} height={r.h} fill="none" stroke="#5d7c72" strokeWidth={0.8} strokeDasharray="5 4" pointerEvents="none" />; })}

      {pav.slabs.map(s => (
        <g key={s.id} data-el={`laje:${s.id}`} style={{cursor: 'pointer'}}>
          <rect x={s.x1} y={s.y1} width={s.x2 - s.x1} height={s.y2 - s.y1} fill={s.nv ? (s.nv === nivel ? 'rgba(241,102,46,.22)' : 'rgba(241,102,46,.08)') : nivel ? 'rgba(103,174,134,.06)' : 'rgba(103,174,134,.14)'} stroke={s.nv === nivel && nivel ? 'var(--laranja)' : '#8fb5a8'} strokeWidth={s.nv === nivel && nivel ? 1.6 : 0.8} strokeDasharray="6 4" />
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
                <rect x={o.pos} y={-t / 2 - 0.5} width={o.w} height={t + 1} fill="var(--d-vao)" stroke="var(--verde)" strokeWidth={0.8} />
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
            <rect x={r.x1} y={r.y1} width={r.x2 - r.x1} height={r.y2 - r.y1} fill="var(--d-concreto)" stroke="var(--d-concreto-traco)" strokeWidth={1} />
            <path d={`M${r.x1} ${r.y1}L${r.x2} ${r.y2}M${r.x1} ${r.y2}L${r.x2} ${r.y1}`} stroke="#c9d1cb" strokeWidth={0.6} pointerEvents="none" />
          </g>
        );
      })}

      {/* rótulos numa camada por cima de tudo */}
      {k == null
        ? pav.walls.map(w => {
          const t = tw(w), ved = w.kind === 'vedacao', hz = horizontal(w), L = comprimento(w);
          const m = hz ? {x: Math.min(w.x1, w.x2) + L / 2, y: w.y1 - t / 2 - 8} : {x: w.x1 - t / 2 - 8, y: Math.min(w.y1, w.y2) + L / 2};
          return <text key={'r' + w.id} x={m.x} y={m.y} fontSize={12} textAnchor={hz ? 'middle' : 'end'} fill={ved ? 'var(--vermelho)' : 'var(--verde)'} fontWeight={700} fontFamily="var(--fonte-titulo)" pointerEvents="none" paintOrder="stroke" stroke="var(--fundo-planta)" strokeWidth={3}>{w.name}{ved ? ' (ved.)' : ''}{w.nv ? ` ↳ +${fmt(w.h ?? 0)}` : ''}</text>;
        })
        : R.lines.map(l => {
          const ved = l.kind === 'vedacao', m = l.o === 'H' ? {x: l.x1 + l.L / 2, y: l.y1 - l.t / 2 - 8} : {x: l.x1 - l.t / 2 - 8, y: l.y1 + l.L / 2};
          return <text key={'r' + l.key} x={m.x} y={m.y} fontSize={12} textAnchor={l.o === 'H' ? 'middle' : 'end'} fill={ved ? 'var(--vermelho)' : 'var(--verde)'} fontWeight={700} fontFamily="var(--fonte-titulo)" pointerEvents="none" paintOrder="stroke" stroke="var(--fundo-planta)" strokeWidth={3}>{l.label}{ved ? ' (ved.)' : ''}</text>;
        })}

      {pav.beams.map(b => (
        <g key={b.id} data-el={`viga:${b.id}`} style={{cursor: 'pointer'}} aria-label={`Viga ${b.name}`}>
          <line x1={b.x1} y1={b.y1} x2={b.x2} y2={b.y2} stroke="transparent" strokeWidth={Math.max(14, b.b)} />
          <line x1={b.x1} y1={b.y1} x2={b.x2} y2={b.y2} stroke="var(--vermelho)" strokeWidth={1.4} strokeDasharray="8 5" pointerEvents="none" />
          <text x={(b.x1 + b.x2) / 2} y={(b.y1 + b.y2) / 2 - 6} fontSize={10} textAnchor="middle" fill="var(--vermelho)" fontFamily="var(--fonte-titulo)" pointerEvents="none">{b.name} {fmt(b.b)}×{fmt(b.h)}</text>
        </g>
      ))}

      {/* barras: limites de ambiente sem parede (só para o lançamento das lajes) */}
      {k == null && (pav.barras ?? []).map(b => (
        <g key={b.id} data-el={`barra:${b.id}`} style={{cursor: 'pointer'}} aria-label={`Barra ${b.name}`}>
          <line x1={b.x1} y1={b.y1} x2={b.x2} y2={b.y2} stroke="transparent" strokeWidth={14} />
          <line x1={b.x1} y1={b.y1} x2={b.x2} y2={b.y2} stroke={eSel('barra', b.id) ? 'var(--laranja)' : 'var(--decisao)'} strokeWidth={eSel('barra', b.id) ? 2.4 : 1.6} strokeDasharray="2 4" strokeLinecap="round" pointerEvents="none" />
          <text x={(b.x1 + b.x2) / 2} y={(b.y1 + b.y2) / 2 - 6} fontSize={10} textAnchor="middle" fill="var(--decisao)" fontFamily="var(--fonte-titulo)" pointerEvents="none">{b.name}</text>
        </g>
      ))}

      {!fundacao && sel && (k == null || sel.tipo !== 'parede') && <Selecao sel={sel} pav={pav} C={C} />}
      </g>
      {fundacao && <CamadaFundacao {...fundacao} sel={sel} />}
      <PreviaDesenho previa={previa} C={C} />
    </Desenho2D>
  );
}

/** enquadramento: paredes e lajes; com planta base, também o desenho dela (sem paredes, só ela) */
function enquadrar(R: ResultadoPaginacao, base: any) {
  const q = limites(R);
  if (!base?.limites || !base.visivel) return q;
  const a = paraProjeto(base, base.limites.x0, base.limites.y0), b = paraProjeto(base, base.limites.x1, base.limites.y1);
  const bx0 = Math.min(a.x, b.x), bx1 = Math.max(a.x, b.x), by0 = Math.min(a.y, b.y), by1 = Math.max(a.y, b.y), m = 40;
  if (!R.lines.length) return {x: bx0 - m, y: by0 - m, w: bx1 - bx0 + 2 * m, h: by1 - by0 + 2 * m};
  const x0 = Math.min(q.x, bx0 - m), y0 = Math.min(q.y, by0 - m), x1 = Math.max(q.x + q.w, bx1 + m), y1 = Math.max(q.y + q.h, by1 + m);
  return {x: x0, y: y0, w: x1 - x0, h: y1 - y0};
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

/** elementos de fundação lançados, com as dimensões do cálculo; em vermelho o que não atende */
function CamadaFundacao({els, K, Fp, sel}: {els: ElementosFundacao; K: any | null; Fp: any; sel: Sel | null}) {
  const res = (lista: any[] | undefined, id: string, campo = 'el') => lista?.find((r: any) => r[campo]?.id === id);
  const cor = (r: any, base: string) => (r && !r.ok ? 'var(--vermelho)' : base);
  const eSel = (t: string, id: string) => sel?.tipo === t && sel.id === id;
  const rot = (x: number, y: number, txt: string, r: any, anc: 'start' | 'middle' = 'start') => <text x={x} y={y} fontSize={10} fontWeight={700} textAnchor={anc} fill={r && !r.ok ? 'var(--vermelho)' : 'var(--d-tinta)'} fontFamily="var(--fonte-titulo)" paintOrder="stroke" stroke="var(--fundo-planta)" strokeWidth={3} pointerEvents="none">{txt}{r && !r.ok ? ' ✗' : ''}</text>;
  const alca = (t: string, id: string, qual: string, x: number, y: number) => (
    <g key={qual} data-alca={`${t}:${id}:${qual}`} style={{cursor: 'move'}}><circle cx={x} cy={y} r={9} fill="transparent" /><circle cx={x} cy={y} r={5} fill="#fff" stroke="var(--laranja)" strokeWidth={2.5} /></g>
  );
  return (
    <g>
      {els.radiers.map(o => {
        const r = res(K?.radiers, o.id), s = eSel('radier', o.id), bb = Fp.radBb ?? 25;
        return (
          <g key={o.id} data-el={`radier:${o.id}`} style={{cursor: 'pointer'}} aria-label={`Radier ${o.name}`}>
            <rect x={o.x1} y={o.y1} width={o.x2 - o.x1} height={o.y2 - o.y1} fill="rgba(6,81,72,.12)" stroke={s ? 'var(--laranja)' : cor(r, 'var(--verde)')} strokeWidth={s ? 3 : 1.6} />
            <rect x={o.x1 + bb / 2} y={o.y1 + bb / 2} width={Math.max(0, o.x2 - o.x1 - bb)} height={Math.max(0, o.y2 - o.y1 - bb)} fill="none" stroke="var(--verde)" strokeOpacity={0.18} strokeWidth={bb} pointerEvents="none" />
            {rot(o.x1 + 8, o.y1 + 18, `${o.name} · h ${fmt(r?.h ?? o.h ?? Fp.radH)}`, r)}
            {s && [[o.x1, o.y1], [o.x2, o.y1], [o.x2, o.y2], [o.x1, o.y2]].map(([x, y], i) => alca('radier', o.id, 'c' + i, x!, y!))}
          </g>
        );
      })}
      {els.baldrames.map(o => {
        const r = res(K?.beams, o.id, 'vb'), s = eSel('baldrame', o.id), b = Math.max(10, o.b || Fp.bB), hz = o.y1 === o.y2;
        const ret = hz ? {x: o.x1 - b / 2, y: o.y1 - b / 2, w: o.x2 - o.x1 + b, h: b} : {x: o.x1 - b / 2, y: o.y1 - b / 2, w: b, h: o.y2 - o.y1 + b};
        const Bc = o.corrida && r?.Bc ? r.Bc : 0;
        return (
          <g key={o.id} data-el={`baldrame:${o.id}`} style={{cursor: 'pointer'}} aria-label={`Baldrame ${o.name}`}>
            {Bc > 0 && <rect x={hz ? ret.x : o.x1 - Bc / 2} y={hz ? o.y1 - Bc / 2 : ret.y} width={hz ? ret.w : Bc} height={hz ? Bc : ret.h} fill="rgba(241,102,46,.18)" pointerEvents="none" />}
            <rect x={ret.x} y={ret.y} width={ret.w} height={ret.h} fill="rgba(6,81,72,.42)" stroke={s ? 'var(--laranja)' : cor(r, 'var(--verde)')} strokeWidth={s ? 2.5 : 1} />
            {rot(hz ? o.x1 + (o.x2 - o.x1) * 0.3 : o.x1 + b / 2 + 4, hz ? o.y1 - b / 2 - 4 : o.y1 + (o.y2 - o.y1) * 0.3, `${o.name} ${fmt(b)}×${fmt(Math.max(20, o.h || Fp.hB))}${o.corrida ? ' + SC' : ''}`, r, hz ? 'middle' : 'start')}
            {s && <>{alca('baldrame', o.id, 'p1', o.x1, o.y1)}{alca('baldrame', o.id, 'p2', o.x2, o.y2)}</>}
          </g>
        );
      })}
      {els.sapatas.map(o => {
        const r = res(K?.sapatas, o.id), s = eSel('sapata', o.id), B = r?.B ?? o.B ?? 60;
        return (
          <g key={o.id} data-el={`sapata:${o.id}`} style={{cursor: 'pointer'}} aria-label={`Sapata ${o.name}`}>
            <rect x={o.x - B / 2} y={o.y - B / 2} width={B} height={B} fill="rgba(241,102,46,.28)" stroke={s ? 'var(--laranja)' : cor(r, '#b8461a')} strokeWidth={s ? 3 : 1.2} />
            <path d={`M${o.x - B / 2} ${o.y - B / 2}L${o.x + B / 2} ${o.y + B / 2}M${o.x - B / 2} ${o.y + B / 2}L${o.x + B / 2} ${o.y - B / 2}`} stroke="#b8461a" strokeWidth={0.6} pointerEvents="none" />
            {rot(o.x, o.y - B / 2 - 4, `${o.name} ${fmt(B)}`, r, 'middle')}
          </g>
        );
      })}
      {els.blocos.map(o => {
        const r = res(K?.blocks, o.id), s = eSel('bloco', o.id);
        const [w, h] = r ? (o.dir === 'y' ? [r.b, r.a] : [r.a, r.b]) : [60, 60];
        const E = estType(Fp, o.est), D = E.D, n = Math.max(1, Math.min(4, +o.n || 1)), e = r?.e ?? Math.max(3 * D, D + 60);
        const loc = n === 1 ? [[0, 0]] : n === 2 ? [[-e / 2, 0], [e / 2, 0]] : n === 3 ? [[-e / 2, e * Math.sqrt(3) / 6], [e / 2, e * Math.sqrt(3) / 6], [0, -e * Math.sqrt(3) / 3]] : [[-e / 2, -e / 2], [e / 2, -e / 2], [-e / 2, e / 2], [e / 2, e / 2]];
        return (
          <g key={o.id} data-el={`bloco:${o.id}`} style={{cursor: 'pointer'}} aria-label={`Bloco ${o.name}`}>
            <rect x={o.x - w / 2} y={o.y - h / 2} width={w} height={h} fill="rgba(241,102,46,.24)" stroke={s ? 'var(--laranja)' : cor(r, '#b8461a')} strokeWidth={s ? 3 : 1.2} />
            {loc.map(([u, v], i) => { const cx = o.x + (o.dir === 'y' ? v! : u!), cy = o.y + (o.dir === 'y' ? u! : v!); return <g key={i} pointerEvents="none"><circle cx={cx} cy={cy} r={D / 2} fill="none" stroke="var(--vermelho)" strokeWidth={1.2} /><path d={`M${cx - D / 2} ${cy}H${cx + D / 2}M${cx} ${cy - D / 2}V${cy + D / 2}`} stroke="var(--vermelho)" strokeWidth={0.6} /></g>; })}
            {rot(o.x + w / 2 + 3, o.y - h / 2 - 3, `${o.name} ${E.nome}${n > 1 ? ' ×' + n : ''}`, r)}
          </g>
        );
      })}
    </g>
  );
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
  const {cursor, segmento, retangulo, alvo, quadrante} = previa;
  const cor = 'var(--laranja)';
  const cota = (x: number, y: number, txt: string, anc: 'start' | 'middle' = 'middle') => <text x={x} y={y} fontSize={12} textAnchor={anc} fill="var(--d-cota)" fontWeight={700} fontFamily="var(--fonte-titulo)" paintOrder="stroke" stroke="var(--fundo-planta)" strokeWidth={3}>{txt}</text>;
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
      {previa.partes?.map((r, i) => (
        <g key={'pt' + i}>
          <rect x={r.x1} y={r.y1} width={r.x2 - r.x1} height={r.y2 - r.y1} fill="rgba(241,102,46,.12)" stroke={cor} strokeWidth={1.4} strokeDasharray="6 4" />
          {cota((r.x1 + r.x2) / 2, (r.y1 + r.y2) / 2, `${fmt(r.x2 - r.x1)} × ${fmt(r.y2 - r.y1)} cm`)}
        </g>
      ))}
      {alvo?.parede && (() => { const r = retSeg(alvo.parede, alvo.parede.t ?? C.t); return <rect x={r.x - 2} y={r.y - 2} width={r.w + 4} height={r.h + 4} fill="none" stroke={cor} strokeWidth={1.5} strokeDasharray="4 3" />; })()}
      {alvo?.parede && alvo.abertura && (() => {
        const w = alvo.parede, t = w.t ?? C.t, o = alvo.abertura;
        return <g transform={noEixo(w)}><rect x={o.pos} y={-t / 2 - 1} width={o.w} height={t + 2} fill="rgba(255,255,255,.85)" stroke={cor} strokeWidth={1.5} /></g>;
      })()}
      {alvo?.parede && alvo.abertura && (() => { const w = alvo.parede, o = alvo.abertura, hz = horizontal(w); return cota(hz ? w.x1 + o.pos + o.w / 2 : w.x1 + (w.t ?? C.t) / 2 + 10, hz ? w.y1 - (w.t ?? C.t) / 2 - 12 : w.y1 + o.pos + o.w / 2, `${fmt(o.w)} × ${fmt(o.h)}${o.sill ? ` · peit. ${fmt(o.sill)}` : ''}`, hz ? 'middle' : 'start'); })()}
      {alvo?.parede && alvo.ponta && (() => {
        // ponta do vão sob o cursor: traço atravessando a parede
        const t = alvo.parede.t ?? C.t, hz = horizontal(alvo.parede), q = alvo.ponta, m = t / 2 + 8;
        return <line x1={hz ? q.x : q.x - m} y1={hz ? q.y - m : q.y} x2={hz ? q.x : q.x + m} y2={hz ? q.y + m : q.y} stroke={cor} strokeWidth={2.5} />;
      })()}
      {alvo?.parede && alvo.graute && <g transform={noEixo(alvo.parede)}><circle cx={alvo.graute.pos} cy={0} r={3.6} fill={cor} /></g>}
      {alvo?.ponto && <rect x={alvo.ponto.x - 30} y={alvo.ponto.y - 30} width={60} height={60} fill="rgba(241,102,46,.3)" stroke={cor} strokeWidth={1.2} />}
      {alvo?.pilar && (() => { const r = pillarRect(alvo.pilar); return <rect x={r.x1} y={r.y1} width={r.x2 - r.x1} height={r.y2 - r.y1} fill="rgba(241,102,46,.45)" stroke={cor} strokeWidth={1.2} />; })()}
      {quadrante && (() => {
        // referência (quadrado), linhas dos quadrantes por ela, deslocamento até o ponto e o ponto no eixo
        const {r, q} = quadrante, L = 100000;
        return <g aria-label="Quadrante">
          <path d={`M${r.x - L} ${r.y}H${r.x + L}M${r.x} ${r.y - L}V${r.y + L}`} stroke="#c9a227" strokeWidth={0.8} strokeDasharray="6 4" vectorEffect="non-scaling-stroke" />
          <rect x={r.x - 3} y={r.y - 3} width={6} height={6} fill="none" stroke="#c9a227" strokeWidth={1.6} vectorEffect="non-scaling-stroke" />
          <path d={`M${r.x} ${r.y}H${q.x}V${q.y}`} stroke={cor} strokeWidth={1} strokeDasharray="2 2" fill="none" vectorEffect="non-scaling-stroke" />
          <circle cx={q.x} cy={q.y} r={4} fill={cor} stroke="#fff" strokeWidth={1.2} vectorEffect="non-scaling-stroke" />
        </g>;
      })()}
      {previa.medida && (() => {
        // medição: linha tracejada com traços nas pontas e o valor (só na tela)
        const {a, b, largura} = previa.medida, m = medir(a, b);
        if (!m.d) return null;
        const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2, ang = Math.atan2(b.y - a.y, b.x - a.x), nx = -Math.sin(ang), ny = Math.cos(ang);
        const traco = (q: Ponto) => `M${q.x - nx * 8} ${q.y - ny * 8}L${q.x + nx * 8} ${q.y + ny * 8}`;
        const txt = largura ? `largura ${fmt(Math.max(m.dx, m.dy), 1)} cm` : `${fmt(m.d, 1)} cm`;
        const det = !largura && m.dx && m.dy ? `Δx ${fmt(m.dx, 1)} · Δy ${fmt(m.dy, 1)}` : '';
        return <g aria-label={`Medida ${txt}`}>
          <path d={`M${a.x} ${a.y}L${b.x} ${b.y}`} stroke="#c9a227" strokeWidth={1.6} strokeDasharray="6 4" fill="none" vectorEffect="non-scaling-stroke" />
          <path d={traco(a) + traco(b)} stroke="#c9a227" strokeWidth={1.6} fill="none" vectorEffect="non-scaling-stroke" />
          {largura && <path d={`M${a.x} ${a.y}H${b.x}V${b.y}`} stroke="#c9a227" strokeWidth={0.8} strokeDasharray="2 3" fill="none" vectorEffect="non-scaling-stroke" />}
          {cota(mx + nx * 16, my + ny * 16 + 4, txt)}
          {det && cota(mx + nx * 16, my + ny * 16 + 18, det)}
        </g>;
      })()}
      {cursor && (cursor.tipo === 'ponta'
        ? <circle cx={cursor.x} cy={cursor.y} r={5} fill="none" stroke={cor} strokeWidth={1.8} />
        : <path d={`M${cursor.x - 5} ${cursor.y}H${cursor.x + 5}M${cursor.x} ${cursor.y - 5}V${cursor.y + 5}`} stroke={cursor.tipo === 'alinhamento' ? cor : 'var(--d-cota)'} strokeWidth={1.4} />)}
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
      transform={vertical ? `matrix(0 1 1 0 0 0) rotate(-90 0 ${uc})` : undefined}>{rotuloPeca(p)}</text>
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
