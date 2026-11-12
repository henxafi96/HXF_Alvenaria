import {useCallback, useEffect, useRef, useState, type ReactNode} from 'react';
import type {Ret} from './geometria';

/** ponto do cursor no desenho (cm) e a escala da tela (px por cm), para tolerâncias em pixels */
export interface PontoDesenho { x: number; y: number; s: number; }

/**
 * O que a área de desenho repassa para quem a usa. Clique = apertar e soltar sem arrastar.
 * Arrastar com o botão esquerdo move a vista, a não ser que `aoPressionar` assuma o arrasto (edição).
 */
export interface Interacao {
  /** botão esquerdo apertado sobre `alvo`; true = o arrasto é de edição (não move a vista) */
  aoPressionar?: (p: PontoDesenho, alvo: Element) => boolean;
  aoArrastar?: (p: PontoDesenho) => void;
  aoSoltar?: (p: PontoDesenho) => void;
  aoPairar?: (p: PontoDesenho) => void;
  aoClicar?: (p: PontoDesenho, alvo: Element) => void;
  /** botão direito ou duplo clique: encerra o que estiver em andamento; true = tratado (não enquadra) */
  aoCancelar?: (motivo: 'direito' | 'duplo') => boolean;
  aoSair?: () => void;
  cursor?: string;
}

/**
 * Área de desenho em SVG com zoom pela roda do mouse (no ponto do cursor) e arrasto para mover.
 * Coordenadas em cm; o enquadramento volta para `quadro` quando `chave` muda (outro pavimento, outro projeto)
 * ou com duplo clique no fundo.
 */
export function Desenho2D({quadro, chave, rotulo, children, interacao, malha = 15}: {quadro: Ret; chave: string; rotulo: string; children: ReactNode; interacao?: Interacao; malha?: number}) {
  const [vb, setVb] = useState<Ret>(quadro);
  const [movendo, setMovendo] = useState(false);
  const ref = useRef<SVGSVGElement>(null);
  const arrasto = useRef<{x: number; y: number; vb: Ret; moveu: boolean; edicao: boolean} | null>(null);
  const q = useRef(quadro); q.current = quadro;
  useEffect(() => setVb(q.current), [chave]);

  const paraCm = useCallback((cx: number, cy: number): PontoDesenho => {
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
      const w = Math.min(Math.max(vb.w * f, 60), Math.max(quadro.w, 600) * 6), k = w / vb.w;
      setVb({x: p.x - (p.x - vb.x) * k, y: p.y - (p.y - vb.y) * k, w, h: vb.h * k});
    };
    el.addEventListener('wheel', roda, {passive: false});
    return () => el.removeEventListener('wheel', roda);
  }, [vb, paraCm, quadro.w]);

  return (
    <svg ref={ref} role="img" aria-label={rotulo} viewBox={`${vb.x} ${vb.y} ${vb.w} ${vb.h}`}
      onPointerDown={e => {
        if (e.button !== 0 && e.button !== 1) return;
        const edicao = e.button === 0 && !!interacao?.aoPressionar?.(paraCm(e.clientX, e.clientY), e.target as Element);
        arrasto.current = {x: e.clientX, y: e.clientY, vb, moveu: false, edicao};
        if (edicao || e.button === 1) (e.currentTarget as SVGSVGElement).setPointerCapture(e.pointerId);
      }}
      onPointerMove={e => {
        const a = arrasto.current, p = paraCm(e.clientX, e.clientY);
        if (!a) { interacao?.aoPairar?.(p); return; }
        if (Math.abs(e.clientX - a.x) + Math.abs(e.clientY - a.y) > 4) a.moveu = true;
        if (!a.moveu) return;
        if (a.edicao) { interacao?.aoArrastar?.(p); return; }
        setMovendo(true);
        setVb({...a.vb, x: a.vb.x - (e.clientX - a.x) / p.s, y: a.vb.y - (e.clientY - a.y) / p.s});
      }}
      onPointerUp={e => {
        const a = arrasto.current; arrasto.current = null; setMovendo(false);
        if (!a) return;
        const p = paraCm(e.clientX, e.clientY);
        if (a.edicao) { if (a.moveu) interacao?.aoSoltar?.(p); else interacao?.aoClicar?.(p, e.target as Element); return; }
        if (!a.moveu && e.button === 0) interacao?.aoClicar?.(p, e.target as Element);
      }}
      onPointerLeave={() => { if (!arrasto.current) interacao?.aoSair?.(); }}
      onContextMenu={e => { e.preventDefault(); interacao?.aoCancelar?.('direito'); }}
      onDoubleClick={() => { if (!interacao?.aoCancelar?.('duplo')) setVb(quadro); }}
      style={{cursor: movendo ? 'grabbing' : interacao?.cursor ?? 'default', touchAction: 'none'}}>
      <defs>
        <pattern id="malha" width={malha} height={malha} patternUnits="userSpaceOnUse"><path d={`M${malha} 0H0V${malha}`} fill="none" stroke="var(--malha)" strokeWidth="0.6" /></pattern>
        <pattern id="hachura-graute" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><path d="M0 0V6" stroke="var(--verde)" strokeWidth="2" /></pattern>
      </defs>
      <rect x={vb.x - vb.w} y={vb.y - vb.h} width={vb.w * 3} height={vb.h * 3} fill="url(#malha)" pointerEvents="none" />
      {children}
    </svg>
  );
}
