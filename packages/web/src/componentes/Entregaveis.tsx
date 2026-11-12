/*
 * Entregáveis (etapa 6): dados do projeto, modelo de exportação (carimbo, folha, escalas, pranchas, camadas e
 * unidade do DXF), lista e prévia das pranchas e os arquivos PDF e DXF. A montagem e os arquivos vêm do core
 * (exportacao/*); aqui ficam só a edição do modelo e a prévia.
 */
/* eslint-disable @typescript-eslint/no-explicit-any */
import {useMemo, useState} from 'react';
import {
  gerarPranchas, desenhosDoProjeto, escreverPdf, escreverDxf, escreverDxfPranchas, xlsxListaMateriais, docxMemorial, bytesCp1252, modeloPadrao, limitesNaFolha, FORMATOS, ESCALAS, CAMADAS_PADRAO,
  type ModeloExportacao, type Prancha, type Primitiva, type DadosProjeto, type CamadaId
} from '@hxf/core';
import type {Analise} from '../estado/analise';
import {Campo, Dois} from './Campos';
import {Conclusao, Situacao} from './ResultadoComum';

const CHAVE_MODELO = 'hxf-modelo-exportacao';
/** cores ACI mais usadas (para a amostra ao lado do número) */
const ACI: Record<number, string> = {1: '#ff0000', 2: '#ffff00', 3: '#00ff00', 4: '#00ffff', 5: '#0000ff', 6: '#ff00ff', 7: '#000000', 8: '#808080', 9: '#c0c0c0', 30: '#ff7f00'};

export function modeloInicial(S: any): ModeloExportacao {
  const base = modeloPadrao();
  let salvo: Partial<ModeloExportacao> = {};
  try { salvo = JSON.parse(localStorage.getItem(CHAVE_MODELO) || '{}'); } catch { /* sem armazenamento */ }
  const m = {...base, ...salvo, ...(S.exportacao || {})};
  return {...m, camadas: {...base.camadas, ...(salvo.camadas || {}), ...(S.exportacao?.camadas || {})}, pranchas: {...base.pranchas, ...(salvo.pranchas || {}), ...(S.exportacao?.pranchas || {})}};
}

function baixar(nome: string, bytes: Uint8Array, tipo: string) {
  const url = URL.createObjectURL(new Blob([bytes as Uint8Array<ArrayBuffer>], {type: tipo}));
  const a = document.createElement('a'); a.href = url; a.download = nome; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
const nomeArquivo = (s: string) => (s || 'projeto').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^\w-]+/g, '-').replace(/^-+|-+$/g, '');

export function Entregaveis({A, S, calculando = false, trocar, aoPendencias}: {A: Analise; S: any; calculando?: boolean; trocar: (N: any) => void; aoPendencias: () => void}) {
  const M = modeloInicial(S);
  const bloqueantes = A.pendencias.filter(p => p.gravidade === 'bloqueia');
  const meta = S.meta || {};
  const D: DadosProjeto = {obra: meta.descricao || '', cliente: meta.cliente || '', endereco: meta.endereco || '', revisao: meta.revisao || '0',
    data: new Date().toLocaleDateString('pt-BR'), preliminar: bloqueantes.length > 0};
  const aco = useMemo(() => {
    const m = new Map<string, {aco: string; phi: number; m: number; kg: number}>();
    for (const r of [...(A.conc?.resumo ?? []), ...(A.fund?.resumo ?? [])]) { const k = r.aco + r.phi, o = m.get(k); if (o) { o.m += r.m; o.kg += r.kg; } else m.set(k, {...r}); }
    return [...m.values()].sort((a, b) => a.aco.localeCompare(b.aco) || a.phi - b.phi);
  }, [A]);
  // o projeto que gerou o resultado (com o cálculo em segundo plano, S pode estar um passo à frente)
  const E = {S: A.S, pag: A.pag, fund: A.fund, conc: A.conc, alv: A.alv, aco};
  const pranchas = useMemo(() => gerarPranchas(E, M, D), [A, JSON.stringify(M), JSON.stringify(D)]); // eslint-disable-line react-hooks/exhaustive-deps
  const [ver, setVer] = useState(0);
  const atual = pranchas[Math.min(ver, pranchas.length - 1)];

  const setM = (o: Partial<ModeloExportacao>) => { const N = JSON.parse(JSON.stringify(S)); N.exportacao = {...M, ...o}; trocar(N); };
  const setMeta = (k: string, v: string) => { const N = JSON.parse(JSON.stringify(S)); N.meta = {...(N.meta || {}), [k]: v}; trocar(N); };
  const setCamada = (c: CamadaId, o: Partial<{nome: string; cor: number}>) => setM({camadas: {...M.camadas, [c]: {...M.camadas[c], ...o}}});
  const pdf = () => baixar(`${nomeArquivo(D.obra)}-pranchas.pdf`, bytesCp1252(escreverPdf(pranchas, D.obra || 'HXF Alvenaria')), 'application/pdf');
  // folhas montadas (mm de papel, como o PDF) ou os desenhos em escala real lado a lado
  const dxf = () => (M.dxfConteudo === 'desenhos'
    ? baixar(`${nomeArquivo(D.obra)}-desenhos.dxf`, bytesCp1252(escreverDxf(desenhosDoProjeto(E, M).flatMap(g => g.desenhos), M)), 'application/dxf')
    : baixar(`${nomeArquivo(D.obra)}-pranchas.dxf`, bytesCp1252(escreverDxfPranchas(pranchas, M)), 'application/dxf'));
  const lm = () => baixar(`${nomeArquivo(D.obra)}-lista-de-materiais.xlsx`, xlsxListaMateriais(E, D, M), 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  const mem = () => baixar(`${nomeArquivo(D.obra)}-memorial-de-calculo.docx`, docxMemorial(E, D, M), 'application/vnd.openxmlformats-officedocument.wordprocessingml.document');
  const avisos = pranchas.flatMap(p => p.avisos);

  return (
    <div className="resultado entregaveis">
      <Conclusao tom={bloqueantes.length ? 'arm' : 'ok'}
        titulo={bloqueantes.length ? `${bloqueantes.length} pendência(s) impedem a emissão final` : `Pronto para emitir: ${pranchas.length} prancha(s)`}
        texto={bloqueantes.length ? 'Dá para gerar os arquivos para conferência: eles saem marcados como PRELIMINAR no carimbo.' : 'Confira o carimbo e a prévia; os arquivos usam o modelo de exportação abaixo.'}
        acao={<div className="acoes">
          {bloqueantes.length > 0 && <button type="button" className="bt-secundario" onClick={aoPendencias}>Ver pendências</button>}
          <button type="button" className="bt-principal" onClick={pdf} disabled={calculando || !pranchas.length}>Baixar PDF ({pranchas.length})</button>
          <button type="button" className="bt-escuro" onClick={dxf} disabled={calculando || !pranchas.length}>Baixar DXF</button>
          <button type="button" className="bt-escuro" onClick={lm} disabled={calculando || !A.pag || !S.floors.length}>Lista de materiais (.xlsx)</button>
          <button type="button" className="bt-escuro" onClick={mem} disabled={calculando || !A.alv}>Memorial de cálculo (.docx)</button>
        </div>} />
      {avisos.length > 0 && <div className="aviso">{avisos.map(a => <div key={a}>{a}</div>)}</div>}
      <div className="entregaveis-corpo">
        <div className="entregaveis-modelo">
          <section className="cartao">
            <div className="rotulo">Dados do projeto (carimbo)</div>
            <Campo rotulo="Obra" texto vazio valor={meta.descricao ?? ''} aoMudar={v => setMeta('descricao', v)} />
            <Dois>
              <Campo rotulo="Cliente" texto vazio valor={meta.cliente ?? ''} aoMudar={v => setMeta('cliente', v)} />
              <Campo rotulo="Revisão" texto vazio valor={meta.revisao ?? '0'} aoMudar={v => setMeta('revisao', v)} />
            </Dois>
            <Campo rotulo="Endereço" texto vazio valor={meta.endereco ?? ''} aoMudar={v => setMeta('endereco', v)} />
          </section>
          <section className="cartao">
            <div className="rotulo">Modelo de exportação</div>
            <Campo rotulo="Empresa / escritório" texto vazio valor={M.empresa} aoMudar={v => setM({empresa: v})} />
            <Dois>
              <Campo rotulo="Responsável técnico" texto vazio valor={M.responsavel} aoMudar={v => setM({responsavel: v})} />
              <Campo rotulo="Registro (CREA/CAU)" texto vazio valor={M.registro} aoMudar={v => setM({registro: v})} />
            </Dois>
            <Campo rotulo="Contato no carimbo (telefone; e-mail)" texto vazio ph="Telefone: …; contato@…" valor={(M.contato ?? '').split('\n').join('; ')} aoMudar={v => setM({contato: String(v).split(/\s*;\s*/).filter(Boolean).join('\n')})} />
            <label className="campo"><span>Leiaute da folha</span><select value={M.leiaute} onChange={e => setM({leiaute: e.target.value as ModeloExportacao['leiaute']})}>
              <option value="coluna">Coluna lateral: legenda, pinos de dobramento, notas e carimbo</option>
              <option value="nbr">Carimbo no canto inferior (NBR 10582)</option>
            </select></label>
            <Dois>
              <label className="campo"><span>Folha</span><select value={M.formato} onChange={e => setM({formato: e.target.value as ModeloExportacao['formato']})}>{Object.entries(FORMATOS).map(([k, [w, h]]) => <option key={k} value={k}>{k} ({w} × {h} mm)</option>)}</select></label>
              <label className="campo"><span>Conteúdo do DXF</span><select value={M.dxfConteudo} onChange={e => setM({dxfConteudo: e.target.value as ModeloExportacao['dxfConteudo']})}><option value="folhas">folhas montadas (mm de papel, imprimir em 1:1)</option><option value="desenhos">desenhos em escala real</option></select></label>
            </Dois>
            {M.dxfConteudo === 'desenhos' && <Dois>
              <label className="campo"><span>Unidade do DXF</span><select value={M.unidadeDxf} onChange={e => setM({unidadeDxf: e.target.value as ModeloExportacao['unidadeDxf']})}><option value="mm">milímetro</option><option value="cm">centímetro</option><option value="m">metro</option></select></label>
            </Dois>}
            <Dois>
              <label className="campo"><span>Escala das plantas</span><select value={M.escalaPlanta} onChange={e => setM({escalaPlanta: +e.target.value})}>{ESCALAS.map(e => <option key={e} value={e}>1:{e}</option>)}</select></label>
              <label className="campo"><span>Escala da modulação das paredes</span><select value={M.escalaElevacao} onChange={e => setM({escalaElevacao: +e.target.value})}>{ESCALAS.map(e => <option key={e} value={e}>1:{e}</option>)}</select></label>
            </Dois>
            <label className="check"><input type="checkbox" checked={M.escalaAuto} onChange={e => setM({escalaAuto: e.target.checked})} />Aumentar a escala quando o desenho não couber na folha</label>
            <label className="check"><input type="checkbox" checked={M.medidas} onChange={e => setM({medidas: e.target.checked})} />Comprimento escrito em cada bloco</label>
            {M.leiaute === 'coluna' && <label className="campo"><span>Notas de projeto adicionais (uma por linha)</span>
              <textarea rows={3} defaultValue={M.notas} onBlur={e => { if (e.target.value !== M.notas) setM({notas: e.target.value}); }} placeholder="As notas de materiais, normas e cobrimentos já saem do projeto." /></label>}
            <div className="rotulo" style={{marginTop: 6}}>Pranchas</div>
            {([['fiada1', 'Planta da 1ª fiada (marcação)'], ['fiada2', 'Plantas da 2ª fiada e da fiada de canaletas'], ['elevacoes', 'Modulação das paredes'], ['fundacao', 'Locação da fundação'], ['formas', 'Plantas de formas'], ['armacao', 'Armação das lajes e vigas'], ['ferros', 'Quadro de ferros'], ['quantitativo', 'Quantitativo de materiais'], ['vistas3d', 'Vistas 3D (opacas e transparentes)']] as const).map(([k, r]) => (
              <label key={k} className="check"><input type="checkbox" checked={M.pranchas[k]} onChange={e => setM({pranchas: {...M.pranchas, [k]: e.target.checked}})} />{r}</label>
            ))}
            <details>
              <summary>Camadas do DXF ({Object.keys(M.camadas).length})</summary>
              <table className="ct camadas-dxf"><thead><tr><th>Conteúdo</th><th>Nome da camada</th><th>Cor ACI</th></tr></thead>
                <tbody>{(Object.keys(CAMADAS_PADRAO) as CamadaId[]).map(c => (
                  <tr key={c}><td>{CAMADAS_PADRAO[c].descricao}</td>
                    <td><input aria-label={`Nome da camada: ${CAMADAS_PADRAO[c].descricao}`} defaultValue={M.camadas[c].nome} onBlur={e => { const v = e.target.value.trim(); if (v && v !== M.camadas[c].nome) setCamada(c, {nome: v}); }} /></td>
                    <td><span className="amostra" style={{background: ACI[M.camadas[c].cor] ?? '#ddd'}} /><input aria-label={`Cor ACI: ${CAMADAS_PADRAO[c].descricao}`} type="number" min={1} max={255} defaultValue={M.camadas[c].cor} style={{width: 64}} onBlur={e => { const v = Math.round(+e.target.value); if (v >= 1 && v <= 255 && v !== M.camadas[c].cor) setCamada(c, {cor: v}); }} /></td>
                  </tr>))}</tbody></table>
            </details>
            <div className="acoes">
              <button type="button" className="bt-secundario" onClick={() => { try { localStorage.setItem(CHAVE_MODELO, JSON.stringify(M)); } catch { /* sem armazenamento */ } }}>Salvar como modelo padrão</button>
              <button type="button" className="bt-link" onClick={() => { const N = JSON.parse(JSON.stringify(S)); N.exportacao = modeloPadrao(); trocar(N); }}>Voltar ao modelo original</button>
            </div>
            <p className="vazio" style={{margin: 0, fontSize: 13}}>O modelo fica gravado no projeto; "Salvar como modelo padrão" o usa nos próximos projetos deste navegador.</p>
          </section>
        </div>
        <div className="entregaveis-previa">
          <div className="lista-pranchas" role="list" aria-label="Pranchas">
            {pranchas.map((p, i) => (
              <button key={i} type="button" role="listitem" className="item" aria-pressed={i === Math.min(ver, pranchas.length - 1)} onClick={() => setVer(i)}>
                <span>{String(p.folha).padStart(2, '0')} · {p.titulo}</span>
                <small>{p.formato}{p.escalas.length ? ` · ${p.escalas.map(e => '1:' + e).join(', ')}` : ''}{p.avisos.length ? ' · ' : ''}{p.avisos.length ? <Situacao tom="arm">não cabe</Situacao> : null}</small>
              </button>
            ))}
            {!pranchas.length && <p className="vazio">Nenhuma prancha: lance paredes ou marque pranchas no modelo.</p>}
          </div>
          {atual && <div className="folha"><PranchaSvg p={atual} /></div>}
        </div>
      </div>
    </div>
  );
}

const rgb = (c?: [number, number, number]) => (c ? `rgb(${c.map(v => Math.round(v * 255)).join(',')})` : 'none');
/** prévia vetorial da prancha (mm, y para cima na folha → y para baixo no SVG) */
export function PranchaSvg({p}: {p: Prancha}) {
  const [W, H] = FORMATOS[p.formato];
  const el = (q: Primitiva, X: (x: number) => number, Y: (y: number) => number, e: number, i: number, lw: number) => {
    if (q.t === 'linha') return <line key={i} x1={X(q.x1)} y1={Y(q.y1)} x2={X(q.x2)} y2={Y(q.y2)} stroke={q.cor ? rgb(q.cor) : '#222'} strokeWidth={q.espessura ? q.espessura * 25.4 / 72 : lw} strokeDasharray={q.tracejado ? '1.2 0.8' : undefined} />;
    if (q.t === 'poli') { const pts = []; for (let k = 0; k < q.pts.length; k += 2) pts.push(`${X(q.pts[k]!)},${Y(q.pts[k + 1]!)}`); return q.fechada ? <polygon key={i} points={pts.join(' ')} fill={rgb(q.fundo)} stroke="#222" strokeWidth={lw} /> : <polyline key={i} points={pts.join(' ')} fill="none" stroke="#222" strokeWidth={lw} />; }
    if (q.t === 'circulo') return <circle key={i} cx={X(q.x)} cy={Y(q.y)} r={q.r * e} fill={rgb(q.fundo)} stroke="#222" strokeWidth={lw} />;
    return <text key={i} x={X(q.x)} y={Y(q.y)} transform={q.rot ? `rotate(${-q.rot} ${X(q.x)} ${Y(q.y)})` : undefined} fontSize={q.h * e} fontWeight={q.negrito ? 700 : 400} fontFamily="Helvetica, Arial, sans-serif" textAnchor={q.al === 'centro' ? 'middle' : q.al === 'dir' ? 'end' : 'start'}>{q.s}</text>;
  };
  return (
    <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Prévia da prancha ${p.folha}: ${p.titulo}`} style={{width: '100%', height: 'auto', background: '#fff', boxShadow: '0 2px 10px rgba(0,0,0,.15)'}}>
      {p.vistas.map((v, j) => {
        const e = 10 / v.escala, L = limitesNaFolha(v);
        const X = (x: number) => v.x + (x - v.desenho.limites.x0) * e, Y = (y: number) => H - (v.y + (y - v.desenho.limites.y0) * e);
        return (
          <g key={j}>
            <clipPath id={`v${p.folha}-${j}`}><rect x={L.x0 - 1} y={H - L.y1 - 1} width={L.x1 - L.x0 + 2} height={L.y1 - L.y0 + 2} /></clipPath>
            <g clipPath={`url(#v${p.folha}-${j})`}>{v.desenho.prims.map((q, i) => el(q, X, Y, e, i, 0.12))}</g>
          </g>
        );
      })}
      {p.papel.map((q, i) => el(q, x => x, y => H - y, 1, i, q.t === 'poli' ? 0.4 : 0.2))}
    </svg>
  );
}
