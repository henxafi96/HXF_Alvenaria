/*
 * Entregáveis: os desenhos do projeto e os arquivos que saem dele. As pranchas são montadas no HXF_OPD (decisão do
 * dono de 22/11/2026), a partir do arquivo .hxfd, que leva os desenhos classificados e as propriedades das peças.
 * Aqui ficam os dados do projeto, as opções de exportação, a lista e a prévia dos desenhos, e os arquivos: .hxfd,
 * DXF dos desenhos (sem folha), lista de materiais (.xlsx) e memorial de cálculo (.docx). Tudo é montado no core.
 */
/* eslint-disable @typescript-eslint/no-explicit-any */
import {useMemo, useState} from 'react';
import {
  desenhosDoProjeto, documentoCadDosDesenhos, escreverDxf2018, textoHxfd, xlsxListaMateriais, docxMemorial, modeloPadrao, normalizarModelo, ESCALAS, CAMADAS_PADRAO, AVISO_RESPONSABILIDADE,
  type ModeloExportacao, type DadosProjeto, type CamadaId, type DesenhoDoProjeto
} from '@hxf/core';
import {EXTENSAO_HXFD, MIME_HXFD} from '@hxf/formato';
import type {Analise} from '../estado/analise';
import {Campo, Dois} from './Campos';
import {Conclusao} from './ResultadoComum';
import {DesenhoSvg} from './DesenhoSvg';
import {plataforma, type FiltroArquivo} from '../plataforma';

const CHAVE_MODELO = 'hxf-modelo-exportacao';
/** cores ACI mais usadas (para a amostra ao lado do número) */
const ACI: Record<number, string> = {1: '#ff0000', 2: '#ffff00', 3: '#00ff00', 4: '#00ffff', 5: '#0000ff', 6: '#ff00ff', 7: '#000000', 8: '#808080', 9: '#c0c0c0', 30: '#ff7f00'};
const TIPOS: Record<DesenhoDoProjeto['tipo'], string> = {planta: 'planta', elevacao: 'elevação', corte: 'corte', secao: 'seção', detalhe: 'detalhe', perspectiva: 'perspectiva', tabela: 'tabela'};

/** opções de exportação: as do projeto sobre as salvas como padrão neste computador; as antigas (das pranchas) são convertidas */
export function modeloInicial(S: any): ModeloExportacao {
  let salvo: any = {};
  try { salvo = JSON.parse(localStorage.getItem(CHAVE_MODELO) || '{}'); } catch { /* sem armazenamento */ }
  const p = S.exportacao || {};
  return normalizarModelo({...salvo, ...p, camadas: {...(salvo.camadas || {}), ...(p.camadas || {})},
    desenhos: {...(salvo.pranchas || {}), ...(salvo.desenhos || {}), ...(p.pranchas || {}), ...(p.desenhos || {})}});
}

/** no navegador, download; no desktop, caixa "Salvar como" */
const FILTROS = {
  hxfd: {nome: 'HXF Desenhos (para o HXF_OPD)', extensoes: ['hxfd'], tipo: MIME_HXFD},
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
  const chM = JSON.stringify(M);
  const desenhos = useMemo(() => desenhosDoProjeto(E, M), [A, chM]); // eslint-disable-line react-hooks/exhaustive-deps
  const [ver, setVer] = useState<string | null>(null);
  const atual = desenhos.find(d => d.chave === ver) ?? desenhos[0];
  const familias = [...new Set(desenhos.map(d => d.familia))];
  const nomePav = (id: string | null) => (id ? A.S.floors.find((f: any) => f.id === id)?.name ?? id : 'obra');

  const setM = (o: Partial<ModeloExportacao>) => { const N = JSON.parse(JSON.stringify(S)); N.exportacao = {...M, ...o}; trocar(N); };
  const setMeta = (k: string, v: string) => { const N = JSON.parse(JSON.stringify(S)); N.meta = {...(N.meta || {}), [k]: v}; trocar(N); };
  const setCamada = (c: CamadaId, o: Partial<{nome: string; cor: number}>) => setM({camadas: {...M.camadas, [c]: {...M.camadas[c], ...o}}});
  const hxfd = () => baixar(`${nomeArquivo(D.obra)}${EXTENSAO_HXFD}`, new TextEncoder().encode(textoHxfd(E, M, D, {pendencias: bloqueantes.map(p => p.titulo)})), FILTROS.hxfd);
  // DXF AutoCAD 2018 só com os desenhos em escala real no modelo, uma fileira por família, sem folha
  const dxf = () => baixar(`${nomeArquivo(D.obra)}-desenhos.dxf`, new TextEncoder().encode(escreverDxf2018(documentoCadDosDesenhos(desenhos, M))), FILTROS.dxf);
  const lm = () => baixar(`${nomeArquivo(D.obra)}-lista-de-materiais.xlsx`, xlsxListaMateriais(E, D, M), FILTROS.xlsx);
  const mem = () => baixar(`${nomeArquivo(D.obra)}-memorial-de-calculo.docx`, docxMemorial(E, D, M), FILTROS.docx);

  return (
    <div className="resultado entregaveis">
      <Conclusao etapa="Etapa 6 de 6 · Entregáveis" tom={bloqueantes.length ? 'arm' : 'ok'}
        titulo={bloqueantes.length ? (bloqueantes.length === 1 ? '1 pendência impede a emissão final' : `${bloqueantes.length} pendências impedem a emissão final`) : `${desenhos.length} desenho(s) prontos para o HXF_OPD`}
        texto={bloqueantes.length ? 'Dá para exportar para conferência: o arquivo .hxfd leva as pendências e o HXF_OPD marca as pranchas como PRELIMINAR.'
          : 'As pranchas são montadas no HXF_OPD: exporte o arquivo .hxfd, com os desenhos, as propriedades das peças, o quadro de ferros e as tabelas.'}
        acao={bloqueantes.length > 0 ? <button type="button" className="bt-secundario" onClick={aoPendencias}>Ver pendências</button> : undefined} />
      <section className="arquivos" aria-label="Arquivos para baixar">
        {([
          ['.hxfd', 'Projeto para o HXF_OPD', 'Desenhos, propriedades das peças, quadro de ferros e tabelas; as pranchas são montadas no HXF_OPD', 'Exportar para o HXF_OPD (.hxfd)', hxfd, calculando || !desenhos.length, true],
          ['.dxf', 'Desenhos em DXF', 'AutoCAD 2018, em escala real, com as camadas do escritório', 'DXF dos desenhos', dxf, calculando || !desenhos.length, false],
          ['.xlsx', 'Lista de materiais', 'Blocos, aço, concreto, graute e lastro, no formato da LM', 'Lista de materiais (.xlsx)', lm, calculando || !A.pag || !S.floors.length, false],
          ['.docx', 'Memorial de cálculo', 'Premissas, critérios e resultados, editável', 'Memorial de cálculo (.docx)', mem, calculando || !A.alv, false]
        ] as const).map(([ext, tit, desc, nome, fn, desat, principal]) => (
          <div key={ext} className={`arquivo ${principal ? 'principal' : ''}`}>
            <span className="ext">{ext}</span><strong>{tit}</strong><span>{desc}</span>
            <button type="button" className={principal ? 'bt-principal' : 'bt-secundario'} aria-label={nome} onClick={fn} disabled={desat}>{principal ? 'Exportar' : 'Baixar'}</button>
          </div>
        ))}
      </section>
      <div className="entregaveis-previa">

          <nav className="lista-desenhos" aria-label="Desenhos do projeto">
            {familias.map(fam => (
              <div key={fam} className="grupo-desenhos">
                <div className="rotulo">{fam}</div>
                {desenhos.filter(d => d.familia === fam).map(d => (
                  <button key={d.chave} type="button" className="no-desenho" aria-selected={d === atual} onClick={() => setVer(d.chave)}>
                    {d.desenho.titulo}<small>{TIPOS[d.tipo]} · {d.tipo === 'perspectiva' ? 'sem escala' : `1:${d.escala}`}</small>
                  </button>
                ))}
              </div>
            ))}
            {!desenhos.length && <p className="vazio">Lance as paredes para gerar os desenhos.</p>}
          </nav>
          {atual && (
            <div className="folha">
              <div className="cab-previa"><strong>{atual.desenho.titulo}</strong>{bloqueantes.length > 0 && <span className="preliminar">PRELIMINAR</span>}
                <span>{TIPOS[atual.tipo]} · {atual.tipo === 'perspectiva' ? 'sem escala' : `escala recomendada 1:${atual.escala}`} · {nomePav(atual.pavimento)}{atual.elementos.length ? ` · ${atual.elementos.length} elemento(s)` : ''}</span></div>
              <DesenhoSvg desenho={atual.desenho} escala={atual.escala} />
            </div>
          )}
        </div>
      <details className="entregaveis-opcoes">
        <summary>Dados do projeto e opções de exportação</summary>
        <div className="entregaveis-modelo">
          <section className="cartao">
            <div className="rotulo">Dados do projeto (selo das pranchas no HXF_OPD)</div>
            <Campo rotulo="Obra" texto vazio valor={meta.descricao ?? ''} aoMudar={v => setMeta('descricao', v)} />
            <Dois>
              <Campo rotulo="Cliente" texto vazio valor={meta.cliente ?? ''} aoMudar={v => setMeta('cliente', v)} />
              <Campo rotulo="Revisão" texto vazio valor={meta.revisao ?? '0'} aoMudar={v => setMeta('revisao', v)} />
            </Dois>
            <Campo rotulo="Endereço" texto vazio valor={meta.endereco ?? ''} aoMudar={v => setMeta('endereco', v)} />
          </section>
          <section className="cartao">
            <div className="rotulo">Opções de exportação</div>
            <Campo rotulo="Empresa / escritório" texto vazio valor={M.empresa} aoMudar={v => setM({empresa: v})} />
            <Dois>
              <Campo rotulo="Responsável técnico" texto vazio valor={M.responsavel} aoMudar={v => setM({responsavel: v})} />
              <Campo rotulo="Registro (CREA/CAU)" texto vazio valor={M.registro} aoMudar={v => setM({registro: v})} />
            </Dois>
            <Campo rotulo="Contato (telefone; e-mail)" texto vazio ph="Telefone: …; contato@…" valor={(M.contato ?? '').split('\n').join('; ')} aoMudar={v => setM({contato: String(v).split(/\s*;\s*/).filter(Boolean).join('\n')})} />
            <Dois>
              <label className="campo"><span>Escala recomendada das plantas</span><select value={M.escalaPlanta} onChange={e => setM({escalaPlanta: +e.target.value})}>{ESCALAS.map(e => <option key={e} value={e}>1:{e}</option>)}</select></label>
              <label className="campo"><span>Escala da modulação das paredes</span><select value={M.escalaElevacao} onChange={e => setM({escalaElevacao: +e.target.value})}>{ESCALAS.map(e => <option key={e} value={e}>1:{e}</option>)}</select></label>
            </Dois>
            <label className="check"><input type="checkbox" checked={M.medidas} onChange={e => setM({medidas: e.target.checked})} />Comprimento escrito em cada bloco</label>
            <label className="campo"><span>Notas de projeto adicionais (uma por linha)</span>
              <textarea rows={3} defaultValue={M.notas} onBlur={e => { if (e.target.value !== M.notas) setM({notas: e.target.value}); }} placeholder="As notas de materiais, normas e cobrimentos já saem do projeto." /></label>
            <div className="rotulo" style={{marginTop: 6}}>Desenhos</div>
            {([['fiada1', 'Planta da 1ª fiada (marcação)'], ['fiada2', 'Plantas da 2ª fiada e da fiada de canaletas'], ['elevacoes', 'Modulação das paredes e seções da canaleta'], ['fundacao', 'Locação da fundação e radier'], ['formas', 'Plantas de formas'], ['armacao', 'Armação das lajes, escadas e vigas'], ['vistas3d', 'Vistas 3D (perspectivas)']] as const).map(([k, r]) => (
              <label key={k} className="check"><input type="checkbox" checked={M.desenhos[k]} onChange={e => setM({desenhos: {...M.desenhos, [k]: e.target.checked}})} />{r}</label>
            ))}
            <details>
              <summary>DXF: unidade e camadas ({Object.keys(M.camadas).length})</summary>
              <label className="campo"><span>Unidade do modelo no DXF</span><select value={M.unidadeDxf} onChange={e => setM({unidadeDxf: e.target.value as ModeloExportacao['unidadeDxf']})}><option value="mm">milímetro</option><option value="cm">centímetro</option><option value="m">metro</option></select></label>
              <table className="ct camadas-dxf"><thead><tr><th>Conteúdo</th><th>Nome da camada</th><th>Cor ACI</th></tr></thead>
                <tbody>{(Object.keys(CAMADAS_PADRAO) as CamadaId[]).map(c => (
                  <tr key={c}><td>{CAMADAS_PADRAO[c].descricao}</td>
                    <td><input aria-label={`Nome da camada: ${CAMADAS_PADRAO[c].descricao}`} defaultValue={M.camadas[c].nome} onBlur={e => { const v = e.target.value.trim(); if (v && v !== M.camadas[c].nome) setCamada(c, {nome: v}); }} /></td>
                    <td><span className="amostra" style={{background: ACI[M.camadas[c].cor] ?? '#ddd'}} /><input aria-label={`Cor ACI: ${CAMADAS_PADRAO[c].descricao}`} type="number" min={1} max={255} defaultValue={M.camadas[c].cor} style={{width: 64}} onBlur={e => { const v = Math.round(+e.target.value); if (v >= 1 && v <= 255 && v !== M.camadas[c].cor) setCamada(c, {cor: v}); }} /></td>
                  </tr>))}</tbody></table>
            </details>
            <div className="acoes">
              <button type="button" className="bt-secundario" onClick={() => { try { localStorage.setItem(CHAVE_MODELO, JSON.stringify(M)); } catch { /* sem armazenamento */ } }}>Salvar como padrão</button>
              <button type="button" className="bt-link" onClick={() => { const N = JSON.parse(JSON.stringify(S)); N.exportacao = modeloPadrao(); trocar(N); }}>Voltar às opções originais</button>
            </div>
            <p className="vazio" style={{margin: 0, fontSize: 13}}>As opções ficam gravadas no projeto; "Salvar como padrão" as usa nos próximos projetos deste computador.</p>
          </section>
        </div>
      </details>
      <p className="nota responsabilidade">{AVISO_RESPONSABILIDADE}</p>
    </div>
  );
}
