/*
 * Entregáveis (etapa 6): dados do projeto, modelo de exportação (carimbo, folha, escalas, pranchas, camadas e
 * unidade do DXF), lista e prévia das pranchas e os arquivos PDF e DXF. A montagem e os arquivos vêm do core
 * (exportacao/*); aqui ficam só a edição do modelo e a prévia.
 */
/* eslint-disable @typescript-eslint/no-explicit-any */
import {useMemo, useState} from 'react';
import {
  gerarPranchas, catalogoDesenhos, conciliarArranjo, escreverPdf, escreverDxf2018, documentoCad, xlsxListaMateriais, docxMemorial, bytesCp1252, modeloPadrao, FORMATOS, ESCALAS, CAMADAS_PADRAO, AVISO_RESPONSABILIDADE,
  type ModeloExportacao, type DadosProjeto, type CamadaId, type ArranjoPranchas
} from '@hxf/core';
import {OrganizarPranchas, PranchaSvg, type SelecaoPrancha} from './OrganizarPranchas';
import {FolhaPropria} from './FolhaPropria';
import type {Analise} from '../estado/analise';
import {Campo, Dois} from './Campos';
import {Conclusao} from './ResultadoComum';
import {plataforma, type FiltroArquivo} from '../plataforma';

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

/** entregáveis: no navegador, download; no desktop, caixa "Salvar como" */
const FILTROS = {
  pdf: {nome: 'PDF', extensoes: ['pdf'], tipo: 'application/pdf'},
  dxf: {nome: 'DXF (AutoCAD 2018)', extensoes: ['dxf'], tipo: 'application/dxf'},
  xlsx: {nome: 'Planilha do Excel', extensoes: ['xlsx'], tipo: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'},
  docx: {nome: 'Documento do Word', extensoes: ['docx'], tipo: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'}
} satisfies Record<string, FiltroArquivo>;
function baixar(nome: string, bytes: Uint8Array, filtro: FiltroArquivo) {
  plataforma.salvarArquivo(bytes, nome, filtro).catch(e => { window.alert('Não foi possível gravar o arquivo: ' + (e as Error).message); });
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
  // Prancha → Viewport → Desenho: o catálogo sai do projeto; o arranjo guardado (S.pranchas) é conciliado com ele
  const chM = JSON.stringify(M), chArr = JSON.stringify(S.pranchas ?? null);
  const catalogo = useMemo(() => catalogoDesenhos(E, M), [A, chM]); // eslint-disable-line react-hooks/exhaustive-deps
  const arranjo = useMemo(() => conciliarArranjo(S.pranchas ?? null, catalogo, M), [catalogo, chArr]); // eslint-disable-line react-hooks/exhaustive-deps
  const pranchas = useMemo(() => gerarPranchas(E, M, D, arranjo, catalogo), [arranjo, JSON.stringify(D)]); // eslint-disable-line react-hooks/exhaustive-deps
  const [ver, setVer] = useState(0);
  const [sel, setSel] = useState<SelecaoPrancha>(null);
  const atual = pranchas[Math.min(ver, pranchas.length - 1)];
  /** muda o arranjo e o guarda no projeto (desfazer e salvamento automático valem para ele) */
  const editar = (f: (a: ArranjoPranchas) => void) => { const a: ArranjoPranchas = JSON.parse(JSON.stringify(arranjo)); f(a); const N = JSON.parse(JSON.stringify(S)); N.pranchas = a; trocar(N); };
  const redistribuir = () => { const N = JSON.parse(JSON.stringify(S)); delete N.pranchas; trocar(N); setSel(null); };

  const setM = (o: Partial<ModeloExportacao>) => { const N = JSON.parse(JSON.stringify(S)); N.exportacao = {...M, ...o}; trocar(N); };
  const setMeta = (k: string, v: string) => { const N = JSON.parse(JSON.stringify(S)); N.meta = {...(N.meta || {}), [k]: v}; trocar(N); };
  const setCamada = (c: CamadaId, o: Partial<{nome: string; cor: number}>) => setM({camadas: {...M.camadas, [c]: {...M.camadas[c], ...o}}});
  const pdf = () => baixar(`${nomeArquivo(D.obra)}-pranchas.pdf`, bytesCp1252(escreverPdf(pranchas, D.obra || 'HXF Alvenaria')), FILTROS.pdf);
  // DXF AutoCAD 2018: desenhos em escala real no modelo e uma aba de layout por prancha, com as janelas nas escalas;
  // o PDF sai do mesmo documento
  const dxf = () => baixar(`${nomeArquivo(D.obra)}-pranchas.dxf`, new TextEncoder().encode(escreverDxf2018(documentoCad(pranchas, M))), FILTROS.dxf);
  const lm = () => baixar(`${nomeArquivo(D.obra)}-lista-de-materiais.xlsx`, xlsxListaMateriais(E, D, M), FILTROS.xlsx);
  const mem = () => baixar(`${nomeArquivo(D.obra)}-memorial-de-calculo.docx`, docxMemorial(E, D, M), FILTROS.docx);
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
      <p className="nota responsabilidade">{AVISO_RESPONSABILIDADE}</p>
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
              <option value="propria" disabled={!M.folhaPropria}>Folha própria do escritório (DXF enviado)</option>
            </select></label>
            <FolhaPropria M={M} setM={setM} />
            <Dois>
              <label className="campo"><span>Folha</span><select value={M.formato} onChange={e => setM({formato: e.target.value as ModeloExportacao['formato']})}>{Object.entries(FORMATOS).map(([k, [w, h]]) => <option key={k} value={k}>{k} ({w} × {h} mm)</option>)}</select></label>
              <label className="campo"><span>Unidade do modelo no DXF</span><select value={M.unidadeDxf} onChange={e => setM({unidadeDxf: e.target.value as ModeloExportacao['unidadeDxf']})}><option value="mm">milímetro</option><option value="cm">centímetro</option><option value="m">metro</option></select></label>
            </Dois>
            <Dois>
              <label className="campo"><span>Escala das plantas</span><select value={M.escalaPlanta} onChange={e => setM({escalaPlanta: +e.target.value})}>{ESCALAS.map(e => <option key={e} value={e}>1:{e}</option>)}</select></label>
              <label className="campo"><span>Escala da modulação das paredes</span><select value={M.escalaElevacao} onChange={e => setM({escalaElevacao: +e.target.value})}>{ESCALAS.map(e => <option key={e} value={e}>1:{e}</option>)}</select></label>
            </Dois>
            <label className="check"><input type="checkbox" checked={M.escalaAuto} onChange={e => setM({escalaAuto: e.target.checked})} />Aumentar a escala quando o desenho não couber na folha</label>
            <label className="check"><input type="checkbox" checked={M.medidas} onChange={e => setM({medidas: e.target.checked})} />Comprimento escrito em cada bloco</label>
            {M.leiaute !== 'nbr' && <label className="campo"><span>Notas de projeto adicionais (uma por linha)</span>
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
          <OrganizarPranchas arranjo={arranjo} pranchas={pranchas} catalogo={catalogo} M={M} ver={ver} setVer={setVer} sel={sel} setSel={setSel} editar={editar} redistribuir={redistribuir} />
          {atual && <div className="folha"><PranchaSvg p={atual} indice={Math.min(ver, pranchas.length - 1)} arranjo={arranjo} sel={sel} setSel={setSel} editar={editar} /></div>}
        </div>
      </div>
    </div>
  );
}
