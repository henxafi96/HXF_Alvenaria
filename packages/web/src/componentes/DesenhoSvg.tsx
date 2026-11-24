/**
 * Prévia de um desenho do projeto (cm de obra, y para cima), como ele vai no arquivo .hxfd e no DXF. Barras na cor do
 * tipo de armadura (as mesmas do HXF_OPD: positiva vermelha, negativa laranja, estribos verde-escuro, distribuição
 * verde-claro); o resto em preto, com os preenchimentos de cada peça.
 * Zoom pela roda do mouse no ponto do cursor (ou pelos botões), arrasto para mover, duplo clique ou "Ajustar" para
 * voltar ao desenho inteiro, e tela cheia para ver os detalhes (pedido do dono, 23/11/2026).
 */
import {useEffect, useMemo, useRef, useState} from 'react';
import type {Desenho, Primitiva, TipoArmadura} from '@hxf/core';

interface Vb { x: number; y: number; w: number; h: number; }

const COR_ARM: Record<TipoArmadura, string> = {pos: '#7c1614', neg: '#f1662e', est: '#065148', long: '#7c1614', dist: '#67ae86', trel: '#065148'};
const rgb = (c?: readonly number[]) => (c ? `rgb(${c.map(v => Math.round(v * 255)).join(',')})` : 'none');
const traco = (q: Primitiva) => (q.c === 'armadura' ? COR_ARM[q.arm ?? 'long'] : q.t !== 'texto' && q.t !== 'circulo' && q.t !== 'poli' && q.cor ? rgb(q.cor) : '#222');

export function DesenhoSvg({desenho, escala}: {desenho: Desenho; escala: number}) {
  const L = desenho.limites, m = 4 * escala / 10, w = Math.max(1, L.x1 - L.x0 + 2 * m), h = Math.max(1, L.y1 - L.y0 + 2 * m);
  // traço de 0,18 mm de papel na escala recomendada
  const lw = 0.18 * escala / 10;
  const Y = (y: number) => -y;
  const el = (q: Primitiva, i: number) => {
    if (q.t === 'linha') return <line key={i} x1={q.x1} y1={Y(q.y1)} x2={q.x2} y2={Y(q.y2)} stroke={traco(q)} strokeWidth={q.c === 'armadura' ? lw * 1.8 : lw} strokeDasharray={q.tracejado ? `${lw * 8} ${lw * 4}` : undefined} />;
    if (q.t === 'poli') {
      if (q.aneis?.length) {
        const d = [q.pts, ...q.aneis].map(r => { let c = ''; for (let k = 0; k < r.length; k += 2) c += `${k ? 'L' : 'M'}${r[k]} ${Y(r[k + 1]!)}`; return c + 'Z'; }).join('');
        return <path key={i} d={d} fill={rgb(q.fundo)} fillRule="evenodd" stroke="none" />;
      }
      const pts: string[] = []; for (let k = 0; k < q.pts.length; k += 2) pts.push(`${q.pts[k]},${Y(q.pts[k + 1]!)}`);
      const sw = q.c === 'armadura' ? lw * 1.8 : lw;
      return q.fechada ? <polygon key={i} points={pts.join(' ')} fill={rgb(q.fundo)} stroke={q.semContorno ? 'none' : traco(q)} strokeWidth={sw} /> : <polyline key={i} points={pts.join(' ')} fill="none" stroke={traco(q)} strokeWidth={sw} />;
    }
    if (q.t === 'circulo') return <circle key={i} cx={q.x} cy={Y(q.y)} r={q.r} fill={q.c === 'armadura' && q.fundo ? traco(q) : rgb(q.fundo)} stroke={traco(q)} strokeWidth={lw} />;
    return <text key={i} x={q.x} y={Y(q.y)} transform={q.rot ? `rotate(${-q.rot} ${q.x} ${Y(q.y)})` : undefined} fontSize={q.h} fontWeight={q.negrito ? 700 : 400}
      fill={q.c === 'armadura' ? COR_ARM[q.arm ?? 'long'] : q.cor ? rgb(q.cor) : '#111'} fontFamily="Helvetica, Arial, sans-serif" textAnchor={q.al === 'centro' ? 'middle' : q.al === 'dir' ? 'end' : 'start'}>{q.s}</text>;
  };
  const inteiro: Vb = useMemo(() => ({x: L.x0 - m, y: -L.y1 - m, w, h}), [L.x0, L.y1, m, w, h]);
  const [vb, setVb] = useState<Vb>(inteiro);
  useEffect(() => setVb(inteiro), [inteiro, desenho.titulo]);
  const svg = useRef<SVGSVGElement>(null), caixa = useRef<HTMLDivElement>(null);
  const arrasto = useRef<{x: number; y: number; vb: Vb} | null>(null);
  /** ponto da tela (px) em coordenadas do desenho */
  const ponto = (cx: number, cy: number, v: Vb) => {
    const r = svg.current!.getBoundingClientRect(), s = Math.min(r.width / v.w, r.height / v.h);
    const ox = (r.width - v.w * s) / 2, oy = (r.height - v.h * s) / 2;
    return {x: v.x + (cx - r.left - ox) / s, y: v.y + (cy - r.top - oy) / s, s};
  };
  /** zoom por fator f em torno do ponto (x, y) do desenho; limitado entre o desenho inteiro e 40× */
  const zoom = (f: number, x?: number, y?: number) => setVb(v => {
    const nw = Math.min(inteiro.w, Math.max(inteiro.w / 40, v.w * f)), k = nw / v.w, nh = v.h * k;
    const px = x ?? v.x + v.w / 2, py = y ?? v.y + v.h / 2;
    return {x: px - (px - v.x) * k, y: py - (py - v.y) * k, w: nw, h: nh};
  });
  useEffect(() => {
    const el = svg.current; if (!el) return;
    const roda = (e: WheelEvent) => { e.preventDefault(); setVb(v => { const p = ponto(e.clientX, e.clientY, v), f = Math.exp(e.deltaY * 0.001);
      const nw = Math.min(inteiro.w, Math.max(inteiro.w / 40, v.w * f)), k = nw / v.w; return {x: p.x - (p.x - v.x) * k, y: p.y - (p.y - v.y) * k, w: nw, h: v.h * k}; }); };
    el.addEventListener('wheel', roda, {passive: false});
    return () => el.removeEventListener('wheel', roda);
  }, [inteiro]);
  const telaCheia = () => { const c = caixa.current; if (!c) return; if (document.fullscreenElement) void document.exitFullscreen(); else void c.requestFullscreen?.(); };
  const ampliado = vb.w < inteiro.w - 1e-6;
  return (
    <div className="previa-caixa" ref={caixa}>
      <div className="previa-zoom" role="toolbar" aria-label="Zoom da prévia">
        <button type="button" aria-label="Aproximar" onClick={() => zoom(1 / 1.5)}>+</button>
        <button type="button" aria-label="Afastar" onClick={() => zoom(1.5)} disabled={!ampliado}>−</button>
        <button type="button" onClick={() => setVb(inteiro)} disabled={!ampliado}>Ajustar</button>
        <span className="num">{Math.round(inteiro.w / vb.w * 100)} %</span>
        <button type="button" onClick={telaCheia}>Tela cheia</button>
      </div>
      <svg ref={svg} viewBox={`${vb.x} ${vb.y} ${vb.w} ${vb.h}`} role="img" aria-label={`Prévia: ${desenho.titulo}`} className="previa-desenho"
        style={{aspectRatio: `${w} / ${h}`, cursor: ampliado ? (arrasto.current ? 'grabbing' : 'grab') : 'zoom-in'}}
        onPointerDown={e => { if (e.button !== 0) return; (e.currentTarget as Element).setPointerCapture(e.pointerId); arrasto.current = {x: e.clientX, y: e.clientY, vb}; }}
        onPointerMove={e => { const a = arrasto.current; if (!a) return; const s = ponto(0, 0, a.vb).s; setVb({...a.vb, x: a.vb.x - (e.clientX - a.x) / s, y: a.vb.y - (e.clientY - a.y) / s}); }}
        onPointerUp={() => { arrasto.current = null; }}
        onDoubleClick={() => setVb(inteiro)}>
        {desenho.prims.map(el)}
      </svg>
    </div>
  );
}
