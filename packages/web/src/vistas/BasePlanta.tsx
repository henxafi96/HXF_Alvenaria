/** Planta base (DXF) desenhada sob o lançamento: um caminho por camada, já na escala e na origem do projeto. */
import {memo} from 'react';
import {matrizSvg, paraProjeto, type PlantaBase} from '@hxf/core';

const COR = 'var(--d-base)';
const MAX_TEXTOS = 3000;

export const BasePlanta = memo(function BasePlanta({base, opacidade = 0.85}: {base: PlantaBase; opacidade?: number}) {
  if (!base.visivel) return null;
  const m = matrizSvg(base);
  const camadas = Object.entries(base.camadas).filter(([c]) => !base.ocultas.includes(c));
  const textos = base.textos.filter(t => !base.ocultas.includes(t.camada)).slice(0, MAX_TEXTOS);
  return (
    <g pointerEvents="none" opacity={opacidade} aria-label={`Planta base ${base.nome}`}>
      <g transform={`matrix(${m.join(' ')})`}>
        {camadas.map(([c, s]) => {
          let d = '';
          for (let k = 0; k + 3 < s.length; k += 4) d += `M${s[k]} ${s[k + 1]}L${s[k + 2]} ${s[k + 3]}`;
          return <path key={c} d={d} fill="none" stroke={COR} strokeWidth={0.7} vectorEffect="non-scaling-stroke" />;
        })}
      </g>
      {textos.map((t, i) => {
        const p = paraProjeto(base, t.x, t.y), h = t.h * base.escala;
        return h > 0.5 ? <text key={i} x={p.x} y={p.y} fontSize={h} fill={COR} transform={t.rot ? `rotate(${-t.rot} ${p.x} ${p.y})` : undefined}>{t.t}</text> : null;
      })}
    </g>
  );
});

/** marca da origem (0, 0) do projeto: eixos x (vermelho) e y (verde) */
export function MarcaOrigem({tam = 60}: {tam?: number}) {
  return (
    <g pointerEvents="none" aria-label="Origem do projeto">
      <line x1={0} y1={0} x2={tam} y2={0} stroke="#c0392b" strokeWidth={2} vectorEffect="non-scaling-stroke" />
      <line x1={0} y1={0} x2={0} y2={tam} stroke="#2e8b57" strokeWidth={2} vectorEffect="non-scaling-stroke" />
      <circle cx={0} cy={0} r={tam / 10} fill="none" stroke="var(--d-tinta)" strokeWidth={1.5} vectorEffect="non-scaling-stroke" />
      <text x={tam * 0.15} y={-tam * 0.12} fontSize={tam * 0.22} fill="var(--d-tinta)" fontFamily="var(--fonte-titulo)">0, 0</text>
    </g>
  );
}
