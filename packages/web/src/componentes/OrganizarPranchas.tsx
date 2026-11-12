/*
 * Organização das pranchas (Prancha → Viewport → Desenho), como no HXF_CAD: árvore das folhas com as viewports e
 * os desenhos, prévia em que se arrasta a viewport (ou o desenho escolhido) e painel da seleção (escala, levar
 * para outra folha, tirar da prancha). Os desenhos tirados ficam na lista "Fora das pranchas" e podem voltar.
 * Toda edição muda o arranjo guardado no projeto (S.pranchas); a montagem e as regras vêm do core (arranjo.ts).
 */
import {useRef, useState} from 'react';
import {
  ESCALAS, FORMATOS, limitesNaFolha, apagarFolha, incluirDesenho, levarViewport, moverDesenho, moverFolha, moverViewport, mudarEscala, tirarDesenho, tirarViewport,
  type ArranjoPranchas, type ItemCatalogo, type ModeloExportacao, type Prancha, type Primitiva
} from '@hxf/core';
import {Situacao} from './ResultadoComum';

export type SelecaoPrancha = {tipo: 'vp'; id: string} | {tipo: 'desenho'; chave: string} | null;
type Editar = (f: (a: ArranjoPranchas) => void) => void;

/** chave de cada vista da prancha i (na ordem em que o core as monta: viewport a viewport, desenho a desenho) */
const chavesDasVistas = (arr: ArranjoPranchas, i: number): string[] => (arr.folhas[i]?.viewports ?? []).flatMap(v => v.desenhos.map(d => d.chave));

export function OrganizarPranchas({arranjo, pranchas, catalogo, M, ver, setVer, sel, setSel, editar, redistribuir}: {
  arranjo: ArranjoPranchas; pranchas: Prancha[]; catalogo: readonly ItemCatalogo[]; M: ModeloExportacao;
  ver: number; setVer: (i: number) => void; sel: SelecaoPrancha; setSel: (s: SelecaoPrancha) => void; editar: Editar; redistribuir: () => void;
}) {
  const nomeDe = new Map(catalogo.map(i => [i.chave, i.desenho.titulo]));
  const nf = arranjo.folhas.length, atual = Math.min(ver, pranchas.length - 1);
  const vpSel = sel?.tipo === 'vp' ? arranjo.folhas.flatMap(f => f.viewports).find(v => v.id === sel.id) : null;
  const desSel = sel?.tipo === 'desenho' ? arranjo.folhas.flatMap(f => f.viewports.flatMap(v => v.desenhos.map(d => ({v, d})))).find(x => x.d.chave === sel.chave) : null;
  const folhaDe = (id: string) => arranjo.folhas.findIndex(f => f.viewports.some(v => v.id === id));
  return (
    <div className="organizar">
      <div className="acoes">
        <button type="button" className="bt-secundario" onClick={redistribuir} title="Distribui todos os desenhos de novo e descarta as mudanças feitas à mão">Distribuir automaticamente</button>
      </div>
      <div className="arvore-pranchas" role="tree" aria-label="Pranchas, viewports e desenhos">
        {pranchas.map((p, i) => (
          <div key={i} role="treeitem" aria-expanded={i === atual} aria-selected={i === atual} className="no-folha">
            <div className="linha-folha">
              <button type="button" className="item" aria-pressed={i === atual} onClick={() => { setVer(i); setSel(null); }}>
                <span>{String(p.folha).padStart(2, '0')} · {p.titulo}</span>
                <small>{p.formato}{p.escalas.length ? ` · ${p.escalas.map(e => '1:' + e).join(', ')}` : ''}{p.avisos.length ? ' · ' : ''}{p.avisos.length ? <Situacao tom="arm">conferir</Situacao> : null}</small>
              </button>
              {i < nf && <span className="botoes-folha">
                <button type="button" aria-label="Subir prancha" title="Subir" disabled={i === 0} onClick={() => { editar(a => moverFolha(a, a.folhas[i]!.id, -1)); setVer(i - 1); }}>▲</button>
                <button type="button" aria-label="Descer prancha" title="Descer" disabled={i >= nf - 1} onClick={() => { editar(a => moverFolha(a, a.folhas[i]!.id, 1)); setVer(i + 1); }}>▼</button>
                <button type="button" aria-label="Apagar prancha" title="Apagar prancha (os desenhos vão para fora das pranchas)" onClick={() => { editar(a => apagarFolha(a, a.folhas[i]!.id)); setSel(null); }}>×</button>
              </span>}
              {i >= nf && <small className="automatica">automática</small>}
            </div>
            {i === atual && i < nf && <div role="group">
              {arranjo.folhas[i]!.viewports.map(v => (
                <div key={v.id}>
                  <button type="button" role="treeitem" className="no-vp" aria-selected={sel?.tipo === 'vp' && sel.id === v.id} onClick={() => setSel({tipo: 'vp', id: v.id})}>
                    ▣ {v.nome} <small>1:{v.escala}{v.desenhos.length > 1 ? ` · ${v.desenhos.length} desenhos` : ''}</small>
                  </button>
                  {v.desenhos.length > 1 && v.desenhos.map(d => (
                    <button key={d.chave} type="button" role="treeitem" className="no-desenho" aria-selected={sel?.tipo === 'desenho' && sel.chave === d.chave} onClick={() => setSel({tipo: 'desenho', chave: d.chave})}>
                      ▫ {nomeDe.get(d.chave)}
                    </button>
                  ))}
                </div>
              ))}
            </div>}
          </div>
        ))}
        {!pranchas.length && <p className="vazio">Nenhuma prancha: lance paredes ou marque pranchas no modelo.</p>}
      </div>
      {vpSel && <section className="cartao painel-selecao" aria-label="Viewport selecionada">
        <div className="rotulo">Viewport: {vpSel.nome}</div>
        <label className="campo"><span>Escala (de todos os desenhos dela)</span>
          <select value={vpSel.escala} onChange={e => editar(a => mudarEscala(a, vpSel.id, +e.target.value, catalogo))}>
            {[...new Set([...ESCALAS, 5, 10, vpSel.escala])].sort((x, y) => x - y).map(e => <option key={e} value={e}>1:{e}</option>)}
          </select></label>
        <label className="campo"><span>Levar para</span>
          <select value="" onChange={e => { const alvo = e.target.value === 'nova' ? null : e.target.value; editar(a => levarViewport(a, vpSel.id, alvo, catalogo)); setVer(alvo ? arranjo.folhas.findIndex(f => f.id === alvo) : nf); }}>
            <option value="" disabled>escolha a prancha…</option>
            {arranjo.folhas.map((f, k) => (k !== folhaDe(vpSel.id) ? <option key={f.id} value={f.id}>Prancha {String(k + 1).padStart(2, '0')}</option> : null))}
            <option value="nova">Prancha nova</option>
          </select></label>
        <div className="acoes"><button type="button" className="bt-secundario" onClick={() => { editar(a => tirarViewport(a, vpSel.id)); setSel(null); }}>Tirar da prancha</button></div>
        <p className="vazio" style={{margin: 0, fontSize: 13}}>Arraste a viewport na prévia para mudá-la de lugar.</p>
      </section>}
      {desSel && <section className="cartao painel-selecao" aria-label="Desenho selecionado">
        <div className="rotulo">Desenho: {nomeDe.get(desSel.d.chave)}</div>
        <p className="vazio" style={{margin: 0, fontSize: 13}}>Na viewport "{desSel.v.nome}", a 1:{desSel.v.escala}. Arraste-o na prévia para mudá-lo de lugar dentro dela.</p>
        <div className="acoes"><button type="button" className="bt-secundario" onClick={() => { editar(a => tirarDesenho(a, desSel.d.chave)); setSel(null); }}>Tirar da prancha</button></div>
      </section>}
      {arranjo.fora.length > 0 && <section className="cartao" aria-label="Fora das pranchas">
        <div className="rotulo">Fora das pranchas ({arranjo.fora.length})</div>
        {arranjo.fora.map(k => (
          <div key={k} className="fora-item"><span>{nomeDe.get(k) ?? k}</span>
            <button type="button" className="bt-link" onClick={() => editar(a => incluirDesenho(a, k, catalogo, M, a.folhas[Math.min(atual, a.folhas.length - 1)]?.id))}>Incluir na prancha aberta</button></div>
        ))}
      </section>}
    </div>
  );
}

const rgb = (c?: readonly number[]) => (c ? `rgb(${c.map(v => Math.round(v * 255)).join(',')})` : 'none');
const uniao = (ls: {x0: number; y0: number; x1: number; y1: number}[]) => ls.reduce((a, b) => ({x0: Math.min(a.x0, b.x0), y0: Math.min(a.y0, b.y0), x1: Math.max(a.x1, b.x1), y1: Math.max(a.y1, b.y1)}));

/**
 * Prévia vetorial da prancha (mm, y para cima na folha → y para baixo no SVG). Com `arranjo`, as viewports
 * podem ser escolhidas e arrastadas (o desenho escolhido de uma viewport de grupo é arrastado sozinho).
 */
export function PranchaSvg({p, indice, arranjo, sel, setSel, editar}: {p: Prancha; indice?: number; arranjo?: ArranjoPranchas; sel?: SelecaoPrancha; setSel?: (s: SelecaoPrancha) => void; editar?: Editar}) {
  const [W, H] = FORMATOS[p.formato];
  const svg = useRef<SVGSVGElement>(null);
  const [arrasto, setArrasto] = useState<{alvo: SelecaoPrancha; x0: number; y0: number; dx: number; dy: number} | null>(null);
  const el = (q: Primitiva, X: (x: number) => number, Y: (y: number) => number, e: number, i: number, lw: number) => {
    if (q.t === 'linha') return <line key={i} x1={X(q.x1)} y1={Y(q.y1)} x2={X(q.x2)} y2={Y(q.y2)} stroke={q.cor ? rgb(q.cor) : '#222'} strokeWidth={q.espessura ? q.espessura * 25.4 / 72 : lw} strokeDasharray={q.tracejado ? '1.2 0.8' : undefined} />;
    if (q.t === 'poli') {
      const w = q.espessura ? q.espessura * 25.4 / 72 : lw;
      if (q.aneis?.length) {
        // preenchimento com furos (logotipos): caminho com todos os anéis, regra par-ímpar
        const d = [q.pts, ...q.aneis].map(r => { let c = ''; for (let k = 0; k < r.length; k += 2) c += `${k ? 'L' : 'M'}${X(r[k]!)} ${Y(r[k + 1]!)}`; return c + 'Z'; }).join('');
        return <path key={i} d={d} fill={rgb(q.fundo)} fillRule="evenodd" stroke="none" />;
      }
      const pts = []; for (let k = 0; k < q.pts.length; k += 2) pts.push(`${X(q.pts[k]!)},${Y(q.pts[k + 1]!)}`);
      return q.fechada ? <polygon key={i} points={pts.join(' ')} fill={rgb(q.fundo)} stroke={q.semContorno ? 'none' : '#222'} strokeWidth={w} /> : <polyline key={i} points={pts.join(' ')} fill="none" stroke="#222" strokeWidth={w} />;
    }
    if (q.t === 'circulo') return <circle key={i} cx={X(q.x)} cy={Y(q.y)} r={q.r * e} fill={rgb(q.fundo)} stroke="#222" strokeWidth={lw} />;
    return <text key={i} x={X(q.x)} y={Y(q.y)} transform={q.rot ? `rotate(${-q.rot} ${X(q.x)} ${Y(q.y)})` : undefined} fontSize={q.h * e} fontWeight={q.negrito ? 700 : 400} fill={q.cor ? rgb(q.cor) : '#000'} fontFamily="Helvetica, Arial, sans-serif" textAnchor={q.al === 'centro' ? 'middle' : q.al === 'dir' ? 'end' : 'start'}>{q.s}</text>;
  };
  const vista = (j: number, deslocar?: {dx: number; dy: number}) => {
    const v = p.vistas[j]!, e = 10 / v.escala, L = limitesNaFolha(v);
    const X = (x: number) => v.x + (x - v.desenho.limites.x0) * e, Y = (y: number) => H - (v.y + (y - v.desenho.limites.y0) * e);
    return (
      <g key={j} transform={deslocar ? `translate(${deslocar.dx} ${-deslocar.dy})` : undefined}>
        <clipPath id={`v${p.folha}-${j}`}><rect x={L.x0 - 1} y={H - L.y1 - 1} width={L.x1 - L.x0 + 2} height={L.y1 - L.y0 + 2} /></clipPath>
        <g clipPath={`url(#v${p.folha}-${j})`}>{v.desenho.prims.map((q, i) => el(q, X, Y, e, i, 0.12))}</g>
      </g>
    );
  };
  const editavel = !!(arranjo && editar && setSel && indice != null && indice < arranjo.folhas.length);
  const chaves = editavel ? chavesDasVistas(arranjo!, indice!) : [];
  const vps = p.viewports ?? p.vistas.map((v, j) => ({id: String(j), nome: v.desenho.titulo, escala: v.escala, vistas: [j], grupo: false}));
  /** ponto da folha (mm, y para cima) sob o ponteiro */
  const ponto = (ev: {clientX: number; clientY: number}) => {
    const s = svg.current!, m = s.getScreenCTM(); if (!m) return {x: 0, y: 0};
    const q = new DOMPoint(ev.clientX, ev.clientY).matrixTransform(m.inverse()); return {x: q.x, y: H - q.y};
  };
  const deslocamento = (alvo: SelecaoPrancha, vpId: string, k: number) => {
    void alvo; if (!arrasto) return undefined;
    if (arrasto.alvo?.tipo === 'vp' && arrasto.alvo.id === vpId) return {dx: arrasto.dx, dy: arrasto.dy};
    if (arrasto.alvo?.tipo === 'desenho' && arrasto.alvo.chave === chaves[k]) return {dx: arrasto.dx, dy: arrasto.dy};
    return undefined;
  };
  return (
    <svg ref={svg} viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Prévia da prancha ${p.folha}: ${p.titulo}`} style={{width: '100%', height: 'auto', background: '#fff', boxShadow: '0 2px 10px rgba(0,0,0,.15)', touchAction: editavel ? 'none' : undefined}}
      onPointerMove={ev => { if (!arrasto) return; const q = ponto(ev); setArrasto({...arrasto, dx: q.x - arrasto.x0, dy: q.y - arrasto.y0}); }}
      onPointerUp={() => {
        if (!arrasto) return;
        const {alvo, dx, dy} = arrasto; setArrasto(null);
        if (Math.hypot(dx, dy) < 0.5 || !alvo) return;
        editar!(a => (alvo.tipo === 'vp' ? moverViewport(a, alvo.id, dx, dy) : moverDesenho(a, alvo.chave, dx, dy)));
      }}>
      {vps.map(vp => <g key={vp.id}>{vp.vistas.map(j => vista(j, deslocamento(sel ?? null, vp.id, j)))}</g>)}
      {p.papel.map((q, i) => el(q, x => x, y => H - y, 1, i, q.t === 'poli' ? 0.4 : 0.2))}
      {editavel && vps.map(vp => {
        const L = uniao(vp.vistas.map(j => limitesNaFolha(p.vistas[j]!))), escolhida = sel?.tipo === 'vp' && sel.id === vp.id;
        const d = arrasto?.alvo?.tipo === 'vp' && arrasto.alvo.id === vp.id ? arrasto : null;
        return (
          <g key={'s' + vp.id}>
            <rect x={L.x0 - 2 + (d?.dx ?? 0)} y={H - L.y1 - 2 - (d?.dy ?? 0)} width={L.x1 - L.x0 + 4} height={L.y1 - L.y0 + 4} fill="transparent" stroke={escolhida ? '#f1662e' : 'none'} strokeWidth={0.8} strokeDasharray="3 2"
              style={{cursor: 'move'}} aria-label={`Viewport ${vp.nome}`}
              onPointerDown={ev => {
                (ev.currentTarget.ownerSVGElement as SVGSVGElement).setPointerCapture(ev.pointerId);
                const q = ponto(ev);
                // desenho escolhido desta viewport, com o ponteiro sobre ele: arrasta só o desenho
                const k = sel?.tipo === 'desenho' ? vp.vistas.find(j => chaves[j] === sel.chave) : undefined;
                const Lk = k != null ? limitesNaFolha(p.vistas[k]!) : null;
                const alvo: SelecaoPrancha = Lk && q.x >= Lk.x0 && q.x <= Lk.x1 && q.y >= Lk.y0 && q.y <= Lk.y1 ? sel! : {tipo: 'vp', id: vp.id};
                if (alvo.tipo === 'vp') setSel!(alvo);
                setArrasto({alvo, x0: q.x, y0: q.y, dx: 0, dy: 0});
              }} />
            {vp.grupo && sel?.tipo === 'desenho' && vp.vistas.filter(j => chaves[j] === sel.chave).map(j => {
              const Lk = limitesNaFolha(p.vistas[j]!), dd = arrasto?.alvo?.tipo === 'desenho' ? arrasto : null;
              return <rect key={j} x={Lk.x0 - 1 + (dd?.dx ?? 0)} y={H - Lk.y1 - 1 - (dd?.dy ?? 0)} width={Lk.x1 - Lk.x0 + 2} height={Lk.y1 - Lk.y0 + 2} fill="none" stroke="#065148" strokeWidth={0.6} strokeDasharray="2 1.5" pointerEvents="none" />;
            })}
          </g>
        );
      })}
    </svg>
  );
}
