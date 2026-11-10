import type {Linha, ResultadoPaginacao} from '@hxf/core/motor';
import {fmt} from '@hxf/core';
import {Desenho2D} from './Desenho2D';
import {corPeca, furos, limites, retParede, trechoParede} from './geometria';
import type {Peca} from '@hxf/core/motor';

interface Props {
  R: ResultadoPaginacao;
  selecionada: string | null;
  aoSelecionar: (chave: string | null) => void;
  /** com fiada: mostra os blocos dessa fiada (1 = primeira) */
  fiada?: number;
  /** escreve o comprimento em cada bloco */
  medidas?: boolean;
}

/** planta do pavimento: paredes, aberturas, lajes e vigas; no modo fiada, os blocos da fiada escolhida */
export function Planta({R, selecionada, aoSelecionar, fiada, medidas}: Props) {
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
      {k != null && R.lines.map(l => { const r = retParede(l); return <rect key={'f' + l.key} x={r.x} y={r.y} width={r.w} height={r.h} fill="#d9dccf" stroke="#b5bca8" strokeWidth={0.5} pointerEvents="none" />; })}
      {R.lines.map(l => <Parede key={l.key} l={l} k={k} medidas={!!medidas} selecionada={selecionada === l.key} aoSelecionar={() => aoSelecionar(l.key)} />)}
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

function Parede({l, k, selecionada, aoSelecionar, medidas}: {l: Linha; k: number | null; selecionada: boolean; aoSelecionar: () => void; medidas: boolean}) {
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
