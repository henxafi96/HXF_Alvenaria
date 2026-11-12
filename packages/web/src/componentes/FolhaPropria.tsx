/*
 * Folha própria do escritório: envio do DXF da prancha (moldura, carimbo, logotipo), revisão dos campos que o
 * programa reconheceu e valores dos campos do carimbo que não vêm do projeto. Leitura e campos vêm do core
 * (importacao/folhaDxf.ts e exportacao/folhaModelo.ts, portados do HXF_CAD).
 */
import {useState} from 'react';
import {CAMPOS_FOLHA, camposDoModelo, lerFolhaDxf, FORMATOS, type ModeloExportacao, type ModeloFolha, type TextoFolha} from '@hxf/core';

/** campos cujo valor vem do projeto ou do modelo de exportação (não precisam ser digitados aqui) */
const DO_PROJETO = new Set(['PROJETO', 'OBRA', 'CLIENTE', 'EMPRESA', 'RESPONSAVEL', 'CREA', 'CONTATO', 'REVISAO', 'REVISAO_TEXTO', 'NOTAS']);

export function FolhaPropria({M, setM}: {M: ModeloExportacao; setM: (o: Partial<ModeloExportacao>) => void}) {
  const [erro, setErro] = useState<string | null>(null);
  const f = M.folhaPropria ?? null;
  const enviar = async (arq: File) => {
    try {
      const m = lerFolhaDxf(new Uint8Array(await arq.arrayBuffer()), arq.name);
      if (!m.entidades.length) throw new Error('o arquivo não tem desenho');
      setErro(null);
      setM({folhaPropria: m, leiaute: 'propria', ...(m.formato in FORMATOS ? {formato: m.formato as ModeloExportacao['formato']} : {})});
    } catch (e) { setErro(`Não foi possível ler a folha: ${(e as Error).message}`); }
  };
  /** troca o campo de um texto do modelo ("" = texto fixo) */
  const mudarCampo = (id: string, chave: string) => {
    if (!f) return;
    const entidades = f.entidades.map(e => (e.id === id && e.k === 'text' ? {...e, campo: chave ? {...(e.campo ?? {}), chave, exemplo: e.campo?.exemplo} : undefined} : e));
    setM({folhaPropria: {...f, entidades}});
  };
  const textos = (f?.entidades ?? []).filter((e): e is TextoFolha & {id: string} => e.k === 'text' && !!e.id && !!e.s.trim());
  const outros = f ? camposDoModelo(f).filter(k => !DO_PROJETO.has(k) && !k.startsWith('AUTO_')) : [];
  return (
    <div className="folha-propria">
      <label className="campo"><span>Folha própria do escritório (DXF com moldura, carimbo e logotipo)</span>
        <input type="file" accept=".dxf" aria-label="Enviar folha em DXF" onChange={e => { const a = e.target.files?.[0]; if (a) void enviar(a); e.target.value = ''; }} /></label>
      {erro && <div className="aviso" role="alert">{erro}</div>}
      {f && <>
        <p className="vazio" style={{margin: 0, fontSize: 13}}>
          <b>{f.nome}</b>: {f.formato === 'personalizado' ? `${Math.round(f.w)} × ${Math.round(f.h)} mm` : f.formato} ({f.info?.detectado ?? '—'}); {camposDoModelo(f).length} campo(s) reconhecido(s).
          {M.formato !== f.formato && f.formato in FORMATOS ? ` Nas folhas ${M.formato} o carimbo é reescalado.` : ''}
        </p>
        {(f.info?.avisos ?? []).map(a => <p key={a} className="vazio" style={{margin: 0, fontSize: 13}}>{a}</p>)}
        <details>
          <summary>Campos do carimbo ({textos.length} textos)</summary>
          <table className="ct campos-folha"><thead><tr><th>Texto do modelo</th><th>Preencher com</th></tr></thead>
            <tbody>{textos.map(t => (
              <tr key={t.id}><td title={t.s}>{t.s.length > 40 ? t.s.slice(0, 39) + '…' : t.s}</td>
                <td><select aria-label={`Campo do texto ${t.s.slice(0, 30)}`} value={t.campo?.chave ?? ''} onChange={e => mudarCampo(t.id, e.target.value)}>
                  <option value="">texto fixo</option>
                  {CAMPOS_FOLHA.map(c => <option key={c.chave} value={c.chave}>{c.rotulo}</option>)}
                </select></td></tr>))}</tbody></table>
        </details>
        {outros.map(k => (
          <label key={k} className="campo"><span>{CAMPOS_FOLHA.find(c => c.chave === k)?.rotulo ?? k}</span>
            <input defaultValue={M.camposFolha?.[k] ?? ''} placeholder={CAMPOS_FOLHA.find(c => c.chave === k)?.padrao ?? ''} onBlur={e => { if (e.target.value !== (M.camposFolha?.[k] ?? '')) setM({camposFolha: {...(M.camposFolha ?? {}), [k]: e.target.value}}); }} /></label>
        ))}
        <button type="button" className="bt-link" onClick={() => setM({folhaPropria: null, leiaute: 'coluna'})}>Remover a folha própria</button>
      </>}
    </div>
  );
}

export type {ModeloFolha};
