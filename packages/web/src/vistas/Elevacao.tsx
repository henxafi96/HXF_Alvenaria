/**
 * Elevação de uma parede (alinhamento da paginação): fiadas com as peças por tipo, furos grauteados e armaduras,
 * vãos, vigas de concreto na parede, nichos de vigas aéreas e pilares. u = ao longo do eixo (cm), z = altura (cm);
 * no SVG, y = −z.
 */
import type {Linha} from '@hxf/core/motor';
import {fmt, blocosTransversais, apoiosNaElevacao, rotuloPeca} from '@hxf/core';
import {Desenho2D} from './Desenho2D';
import {corPeca, furos} from './geometria';

export function Elevacao({l, ch, bh, medidas}: {l: Linha; ch: number; bh: number; medidas: boolean}) {
  const t = l.t, topo = l.top, u0 = -t / 2, u1 = l.L + t / 2;
  const quadro = {x: u0 - 60, y: -(topo + 66), w: u1 - u0 + 120, h: topo + 126};
  const fs = Math.max(8, Math.min(14, quadro.w / 80));
  const apoios = apoiosNaElevacao(l, ch, bh);
  // etiqueta com fundo, legível sobre os blocos (largura estimada pelo número de caracteres)
  const etiqueta = (x: number, y: number, txt: string, cor: string, k: string) => {
    const h = fs * 1.1, w = txt.length * h * 0.56 + h * 0.8;
    return <g key={k} className="etiqueta-apoio"><rect x={x - w / 2} y={y - h * 0.8} width={w} height={h * 1.1} rx={h * 0.25} fill="var(--d-vao)" stroke={cor} strokeWidth={0.6} opacity={0.92} />
      <text x={x} y={y} fontSize={h * 0.8} textAnchor="middle" fill={cor}>{txt}</text></g>;
  };
  // laje nos J: a faixa de cada laje é marcada acima do topo; o nome vai no trecho mais longo
  const jLajes = apoios.filter(a => a.tipo === 'lajeJ');
  const jRotulo = new Set([...new Set(jLajes.map(a => a.nome))].map(n => jLajes.filter(a => a.nome === n).sort((a, b) => (b.u1 - b.u0) - (a.u1 - a.u0))[0]!));
  return (
    <Desenho2D quadro={quadro} chave={l.key} rotulo={`Elevação da parede ${l.label}`} malha={ch}>
      {/* fiadas */}
      {l.courses.map((c, k) => {
        const z0 = k * ch;
        return (
          <g key={k}>
            {c.pieces.map((p, i) => {
              const L = p.x1 - p.x0, cx = furos(p.x0, L), larg = cx.length ? Math.min(L / cx.length * 0.55, 12) : 0;
              return (
                <g key={i}>
                  <rect x={p.x0} y={-(z0 + bh)} width={L} height={bh} fill={corPeca(p)} stroke="#3f4d49" strokeWidth={0.5} />
                  {!p.can && !p.grf && p.gc.map(g => cx[g] != null && <rect key={g} x={cx[g]! - larg / 2} y={-(z0 + bh)} width={larg} height={bh} fill="var(--verde)" opacity={0.55} />)}
                  {medidas && L >= 9 && <text x={p.x0 + L / 2} y={-(z0 + bh / 2) + fs * 0.35} fontSize={fs * 0.8} textAnchor="middle" fill="#152826">{rotuloPeca(p)}</text>}
                </g>
              );
            })}
            <text x={u0 - 8} y={-(z0 + bh / 2) + fs * 0.35} fontSize={fs * 0.8} textAnchor="end" fill="var(--texto-2)">{k + 1}</text>
          </g>
        );
      })}
      {/* blocos das paredes que atravessam esta: retângulo com X */}
      {blocosTransversais(l).map((b, i) => {
        const y0 = -(b.k * ch + bh), y1 = -(b.k * ch);
        return (
          <g key={'x' + i} className="bloco-transversal">
            <rect x={b.u0} y={y0} width={b.u1 - b.u0} height={bh} fill="var(--d-transversal)" stroke="var(--d-tinta-2)" strokeWidth={0.6} />
            <path d={`M${b.u0} ${y0}L${b.u1} ${y1}M${b.u0} ${y1}L${b.u1} ${y0}`} stroke="var(--d-tinta-2)" strokeWidth={0.6} />
            <title>Bloco da parede {b.parede}</title>
          </g>
        );
      })}
      {/* complemento acima da última fiada (cinta/encunhamento) */}
      {topo > l.nC * ch + 0.5 && <rect x={u0} y={-topo} width={u1 - u0} height={topo - l.nC * ch} fill="url(#hachura-graute)" opacity={0.5} stroke="#3f4d49" strokeWidth={0.4} />}
      {/* vigas de concreto na parede (respaldo e intermediárias) */}
      {l.cbeams.map(b => b.segs.map(([a, c], i) => (
        <g key={b.id + i}>
          <rect x={a} y={-b.y1} width={c - a} height={b.y1 - b.y0} fill="var(--d-concreto)" stroke="var(--d-concreto-traco)" strokeWidth={0.8} />
          <text x={a + 6} y={-b.y1 + Math.min(b.y1 - b.y0, fs * 1.4) - 4} fontSize={fs * 0.8} fill="var(--d-tinta)">{b.name}</text>
        </g>
      )))}
      {/* vãos */}
      {l.ops.map(o => (
        <g key={o.id}>
          <rect x={o.pos} y={-(o.sill + o.h)} width={o.w} height={o.h} fill="var(--d-vao)" stroke="var(--verde)" strokeWidth={1} />
          <text x={o.pos + o.w / 2} y={-(o.sill + o.h / 2)} fontSize={fs} textAnchor="middle" fill="var(--verde)">{o.type === 'porta' ? 'P' : 'J'} {fmt(o.w)}×{fmt(o.h)}</text>
        </g>
      ))}
      {/* nichos de vigas aéreas e pilares */}
      {l.pockets.map((p, i) => <rect key={'n' + i} x={p.a} y={-p.top} width={p.b - p.a} height={p.top - p.bot} fill="var(--d-concreto)" stroke="var(--d-concreto-traco)" strokeWidth={0.8}><title>Viga {p.name} apoiada no nicho</title></rect>)}
      {/* apoios: viga no nicho, coxim grauteado e laje nos blocos J (pedido do dono, 23/11/2026) */}
      {apoios.filter(a => a.tipo === 'coxim').map((a, i) => <rect key={'cx' + i} x={a.u0} y={-a.z1} width={a.u1 - a.u0} height={a.z1 - a.z0} fill="none" stroke="var(--laranja)" strokeWidth={1.2}><title>Coxim grauteado da viga {a.nome}</title></rect>)}
      {jLajes.map((a, i) => <path key={'jb' + i} d={`M${a.u0} ${-(l.top + 3)}V${-(l.top + 7)}H${a.u1}V${-(l.top + 3)}`} fill="none" stroke="var(--d-cota)" strokeWidth={0.8}><title>Laje {a.nome} apoiada nos blocos J</title></path>)}
      {l.pils.map(p => <rect key={p.id} x={p.a} y={-p.top} width={p.b - p.a} height={p.top - p.bot} fill="var(--d-concreto)" stroke="var(--d-concreto-traco)" strokeWidth={0.8}><title>Pilar {p.name}</title></rect>)}
      {/* armaduras verticais nos pontos de graute */}
      {l.pts.map((p, i) => <line key={'a' + i} x1={p.d} y1={0} x2={p.d} y2={-(p.ate ?? topo)} stroke="var(--vermelho)" strokeWidth={1.2} strokeDasharray={p.manual ? undefined : '6 3'}><title>{p.manual ? `Ponto lançado${p.bar ? ' · ' + p.bar : ''}` : 'Graute automático'}</title></line>)}
      {/* lajes apoiadas abaixo do respaldo (platibanda acima delas) */}
      {l.sup.filter(x => !x.s.nv && x.s.level < topo - 1).map(x => (
        <g key={'lj' + x.s.id}>
          <line x1={u0 - 20} y1={-x.s.level} x2={u1 + 20} y2={-x.s.level} stroke="var(--d-cota)" strokeWidth={1} strokeDasharray="8 4" />
          <text x={u1 + 24} y={-x.s.level + fs * 0.35} fontSize={fs * 0.85} fill="var(--d-cota)">laje {x.s.name} · {fmt(x.s.level)}</text>
        </g>
      ))}
      {apoios.map((a, i) => a.tipo === 'nicho' ? etiqueta((a.u0 + a.u1) / 2, -(a.z0 + a.z1) / 2 + fs * 0.3, `viga ${a.nome}`, 'var(--d-tinta)', 'en' + i)
        : a.tipo === 'coxim' ? etiqueta((a.u0 + a.u1) / 2, -a.z0 + fs * 0.95, `coxim ${a.nome}`, 'var(--laranja)', 'ec' + i)
        : jRotulo.has(a) ? etiqueta((a.u0 + a.u1) / 2, -(l.top + 7 + fs * 0.45), `laje ${a.nome} nos J`, 'var(--d-cota)', 'ej' + i) : null)}
      {/* cotas */}
      <line x1={u0} y1={18} x2={u1} y2={18} stroke="var(--d-tinta-2)" strokeWidth={0.8} />
      <text x={(u0 + u1) / 2} y={18 + fs * 1.3} fontSize={fs} textAnchor="middle" fill="var(--d-tinta)">{fmt(l.L)} cm (eixo) · {fmt(u1 - u0)} cm (faces)</text>
      <text x={u1 + 8} y={-topo + fs * 0.35} fontSize={fs} fill="var(--d-tinta)">{fmt(topo)} cm</text>
      <line x1={u1 + 4} y1={0} x2={u1 + 4} y2={-topo} stroke="var(--d-tinta-2)" strokeWidth={0.8} />
      <text x={u0} y={-(topo + 18 + (jLajes.length ? fs * 1.2 : 0))} fontSize={fs * 1.4} fontWeight={700} fill="var(--verde)" fontFamily="var(--fonte-titulo)">{l.label}{l.kind === 'vedacao' ? ' (vedação)' : ''} · {l.nC} fiadas</text>
    </Desenho2D>
  );
}
