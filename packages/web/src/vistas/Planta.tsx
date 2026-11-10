import type {Linha, ResultadoPaginacao} from '@hxf/core/motor';
import {fmt} from '@hxf/core';
import {Desenho2D} from './Desenho2D';
import {corPeca, furos, limites, retParede, trechoParede} from './geometria';

interface Props {
  R: ResultadoPaginacao;
  selecionada: string | null;
  aoSelecionar: (chave: string | null) => void;
  /** com fiada: mostra os blocos dessa fiada (1 = primeira) */
  fiada?: number;
}

/** planta do pavimento: paredes, aberturas, lajes e vigas; no modo fiada, os blocos da fiada escolhida */
export function Planta({R, selecionada, aoSelecionar, fiada}: Props) {
  const q = limites(R);
  const k = fiada ? fiada - 1 : null;
  return (
    <Desenho2D quadro={q} rotulo={fiada ? `Planta da fiada ${fiada}` : 'Planta do pavimento'} aoClicarFundo={() => aoSelecionar(null)}>
      {R.slabs.map(s => (
        <g key={s.id} pointerEvents="none">
          <rect x={s.x1} y={s.y1} width={s.x2 - s.x1} height={s.y2 - s.y1} fill={s.nv ? 'rgba(241,102,46,.08)' : 'rgba(103,174,134,.14)'} stroke="#8fb5a8" strokeWidth={0.8} strokeDasharray="6 4" />
          <text x={s.x1 + 18} y={s.y1 + 30} fontSize={11} fill="var(--verde)" fontFamily="var(--fonte-titulo)" fontWeight={700}>{s.name}<tspan fontWeight={400}> · h {fmt(s.esp)} · nível {fmt(s.level)}</tspan></text>
        </g>
      ))}
      {/* no modo fiada, o contorno de todas as paredes vai por baixo: assim o fundo de uma parede não cobre
          os blocos da outra num encontro (ex.: o bloco T da parede que passa) */}
      {k != null && R.lines.map(l => { const r = retParede(l); return <rect key={'f' + l.key} x={r.x} y={r.y} width={r.w} height={r.h} fill="#e6e9df" stroke="#b5bca8" strokeWidth={0.5} pointerEvents="none" />; })}
      {R.lines.map(l => <Parede key={l.key} l={l} k={k} selecionada={selecionada === l.key} aoSelecionar={() => aoSelecionar(l.key)} />)}
      {R.lines.map(l => {
        const ved = l.kind === 'vedacao', m = l.o === 'H' ? {x: l.x1 + l.L / 2, y: l.y1 - l.t / 2 - 8} : {x: l.x1 - l.t / 2 - 8, y: l.y1 + l.L / 2};
        return <text key={l.key} x={m.x} y={m.y} fontSize={12} textAnchor={l.o === 'H' ? 'middle' : 'end'} fill={ved ? 'var(--vermelho)' : 'var(--verde)'} fontWeight={700} fontFamily="var(--fonte-titulo)" pointerEvents="none" paintOrder="stroke" stroke="#eef0e8" strokeWidth={3}>{l.label}{ved ? ' (ved.)' : ''}</text>;
      })}
      {R.beams.map(b => (
        <g key={b.bm.id} pointerEvents="none">
          <line x1={b.bm.x1} y1={b.bm.y1} x2={b.bm.x2} y2={b.bm.y2} stroke="var(--vermelho)" strokeWidth={1.4} strokeDasharray="8 5" />
          <text x={(b.bm.x1 + b.bm.x2) / 2} y={(b.bm.y1 + b.bm.y2) / 2 - 6} fontSize={10} textAnchor="middle" fill="var(--vermelho)" fontFamily="var(--fonte-titulo)">{b.bm.name} {fmt(b.bm.b)}×{fmt(b.bm.h)}</text>
        </g>
      ))}
    </Desenho2D>
  );
}

function Parede({l, k, selecionada, aoSelecionar}: {l: Linha; k: number | null; selecionada: boolean; aoSelecionar: () => void}) {
  const r = retParede(l), ved = l.kind === 'vedacao';
  const curso = k != null ? l.courses[k] : undefined;
  return (
    <g onClick={e => { e.stopPropagation(); aoSelecionar(); }} style={{cursor: 'pointer'}} aria-label={`Parede ${l.label}`}>
      {curso
        ? <rect x={r.x} y={r.y} width={r.w} height={r.h} fill="transparent" />
        : <rect x={r.x} y={r.y} width={r.w} height={r.h} fill={ved ? '#eef0e8' : 'var(--b-inteiro)'} stroke="#3f4d49" strokeWidth={1} strokeDasharray={ved ? '4 3' : undefined} />}
      {!curso && l.ops.map(o => {
        const a = trechoParede(l, o.pos, o.pos + o.w);
        return <rect key={o.id} x={a.x} y={a.y} width={a.w} height={a.h} fill="#fff" stroke="var(--verde)" strokeWidth={0.8} />;
      })}
      {curso?.pieces.map((p, i) => {
        const a = trechoParede(l, p.x0, p.x1);
        const c = (p.x0 + p.x1) / 2, cx = l.o === 'H' ? l.x1 + c : l.x1, cy = l.o === 'H' ? l.y1 : l.y1 + c;
        return (
          <g key={i}>
            <rect x={a.x} y={a.y} width={a.w} height={a.h} fill={corPeca(p)} stroke="#3f4d49" strokeWidth={0.6} />
            {!p.can && !p.grf && p.gc.map(gi => {
              const h = furos(p.x0, p.L)[gi]; if (h == null) return null;
              const hx = l.o === 'H' ? l.x1 + h : l.x1, hy = l.o === 'H' ? l.y1 : l.y1 + h;
              return <rect key={gi} x={hx - 3.5} y={hy - 3.5} width={7} height={7} fill="var(--verde)" />;
            })}
            {p.L >= 9 && !p.grf && <text x={cx} y={cy + 2.5} fontSize={7} textAnchor="middle" fill="#152826" fontFamily="var(--fonte-titulo)" transform={l.o === 'V' ? `rotate(-90 ${cx} ${cy})` : undefined} pointerEvents="none">{fmt(p.L)}</text>}
          </g>
        );
      })}
      {selecionada && <rect x={r.x - 3} y={r.y - 3} width={r.w + 6} height={r.h + 6} fill="none" stroke="var(--laranja)" strokeWidth={3} pointerEvents="none" />}
      <title>{`${l.label} · ${fmt(l.L)} cm · ${l.nC} fiadas`}</title>
    </g>
  );
}
