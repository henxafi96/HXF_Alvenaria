import {useCallback, useEffect, useRef, useState, type ReactNode} from 'react';
import type {Ret} from './geometria';

/**
 * Área de desenho em SVG com zoom pela roda do mouse (no ponto do cursor) e arrasto do fundo para mover.
 * Coordenadas em cm; `quadro` define o enquadramento inicial.
 */
export function Desenho2D({quadro, rotulo, children, aoClicarFundo}: {quadro: Ret; rotulo: string; children: ReactNode; aoClicarFundo?: () => void}) {
  const [vb, setVb] = useState<Ret>(quadro);
  const ref = useRef<SVGSVGElement>(null), arrasto = useRef<{x: number; y: number; vb: Ret; moveu: boolean} | null>(null);
  useEffect(() => setVb(quadro), [quadro.x, quadro.y, quadro.w, quadro.h]);

  const paraCm = useCallback((cx: number, cy: number) => {
    const el = ref.current!, r = el.getBoundingClientRect();
    // preserveAspectRatio xMidYMid meet: escala única e centralização
    const s = Math.min(r.width / vb.w, r.height / vb.h), ox = (r.width - vb.w * s) / 2, oy = (r.height - vb.h * s) / 2;
    return {x: vb.x + (cx - r.left - ox) / s, y: vb.y + (cy - r.top - oy) / s, s};
  }, [vb]);

  useEffect(() => {
    const el = ref.current; if (!el) return;
    const roda = (e: WheelEvent) => {
      e.preventDefault();
      const p = paraCm(e.clientX, e.clientY), f = Math.exp(e.deltaY * 0.0015);
      const w = Math.min(Math.max(vb.w * f, 60), quadro.w * 6), k = w / vb.w;
      setVb({x: p.x - (p.x - vb.x) * k, y: p.y - (p.y - vb.y) * k, w, h: vb.h * k});
    };
    el.addEventListener('wheel', roda, {passive: false});
    return () => el.removeEventListener('wheel', roda);
  }, [vb, paraCm, quadro.w]);

  return (
    <svg ref={ref} role="img" aria-label={rotulo} viewBox={`${vb.x} ${vb.y} ${vb.w} ${vb.h}`}
      onPointerDown={e => { if (e.button !== 0) return; arrasto.current = {x: e.clientX, y: e.clientY, vb, moveu: false}; }}
      onPointerMove={e => {
        const a = arrasto.current; if (!a) return;
        const s = paraCm(0, 0).s, dx = (e.clientX - a.x) / s, dy = (e.clientY - a.y) / s;
        if (Math.abs(e.clientX - a.x) + Math.abs(e.clientY - a.y) > 3) a.moveu = true;
        if (a.moveu) setVb({...a.vb, x: a.vb.x - dx, y: a.vb.y - dy});
      }}
      onPointerUp={e => { const a = arrasto.current; arrasto.current = null; if (a && !a.moveu && (e.target as Element).tagName === 'svg') aoClicarFundo?.(); }}
      onDoubleClick={() => setVb(quadro)}
      style={{cursor: arrasto.current?.moveu ? 'grabbing' : 'default'}}>
      <defs>
        <pattern id="malha" width="15" height="15" patternUnits="userSpaceOnUse"><path d="M15 0H0V15" fill="none" stroke="#d9ddcf" strokeWidth="0.6" /></pattern>
      </defs>
      <rect x={vb.x - vb.w} y={vb.y - vb.h} width={vb.w * 3} height={vb.h * 3} fill="url(#malha)" pointerEvents="none" />
      {children}
    </svg>
  );
}
