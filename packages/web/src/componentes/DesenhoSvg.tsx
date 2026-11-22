/**
 * Prévia de um desenho do projeto (cm de obra, y para cima), como ele vai no arquivo .hxfd e no DXF. Barras na cor do
 * tipo de armadura (as mesmas do HXF_OPD: positiva vermelha, negativa laranja, estribos verde-escuro, distribuição
 * verde-claro); o resto em preto, com os preenchimentos de cada peça.
 */
import type {Desenho, Primitiva, TipoArmadura} from '@hxf/core';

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
  return (
    <svg viewBox={`${L.x0 - m} ${-L.y1 - m} ${w} ${h}`} role="img" aria-label={`Prévia: ${desenho.titulo}`} className="previa-desenho"
      style={{width: '100%', height: 'auto', maxHeight: '70vh', background: '#fff'}}>
      {desenho.prims.map(el)}
    </svg>
  );
}
