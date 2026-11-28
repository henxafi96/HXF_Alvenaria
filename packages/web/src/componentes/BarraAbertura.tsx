/*
 * Medidas da porta ou janela a lançar, escolhidas antes do clique (pedido do dono, 12/11/2026): largura, altura e
 * peitoril. Campo vazio = padrão modulado da família (mostrado como sugestão). Vírgula decimal.
 */
import {useEffect, useState} from 'react';
import {fmt, medidasPadrao, type ConfigLancamento, type MedidasAbertura} from '@hxf/core';

type Chave = 'w' | 'h' | 'sill';
const ROTULO: Record<Chave, string> = {w: 'Largura', h: 'Altura', sill: 'Peitoril'};

function CampoMedida({k, valor, padrao, aoMudar}: {k: Chave; valor: number | null | undefined; padrao: number; aoMudar: (v: number | null) => void}) {
  const mostra = valor == null ? '' : fmt(valor);
  const [txt, setTxt] = useState(mostra);
  useEffect(() => { setTxt(mostra); }, [mostra]);
  const v = Number(txt.trim().replace(',', '.'));
  const invalido = txt.trim() !== '' && (!Number.isFinite(v) || (k === 'sill' ? v < 0 : v <= 0));
  return (
    <label className={`campo ${invalido ? 'com-erro' : ''}`} style={{flexDirection: 'row', alignItems: 'center', gap: 6}}>
      <span>{ROTULO[k]}</span>
      <input type="text" inputMode="decimal" aria-label={`${ROTULO[k]} (cm)`} aria-invalid={invalido} value={txt} placeholder={fmt(padrao)} style={{width: 64}}
        onChange={e => { const t = e.target.value; setTxt(t); const n = Number(t.trim().replace(',', '.')); if (t.trim() === '') aoMudar(null); else if (Number.isFinite(n) && (k === 'sill' ? n >= 0 : n > 0)) aoMudar(n); }} />
      <span>cm</span>
    </label>
  );
}

export function BarraAbertura({tipo, C, valor, aoMudar, aoMedir, medindo}: {
  tipo: 'porta' | 'janela'; C: ConfigLancamento; valor: MedidasAbertura; aoMudar: (m: MedidasAbertura) => void;
  /** largura pela planta base: dois cliques nas ombreiras (pedido do dono, 28/11/2026) */
  aoMedir?: () => void; medindo?: boolean;
}) {
  const pad = medidasPadrao(C, tipo);
  const chaves: Chave[] = tipo === 'porta' ? ['w', 'h'] : ['w', 'h', 'sill'];
  const alterado = chaves.some(k => valor[k] != null);
  return (
    <div className="campos-quadrante" role="group" aria-label={`Medidas da ${tipo} a lançar`}>
      <span>{tipo === 'porta' ? 'Porta' : 'Janela'} a lançar</span>
      {chaves.map(k => <span key={k} style={{display: 'contents'}}><CampoMedida k={k} valor={valor[k]} padrao={k === 'h' && tipo === 'janela' ? pad.h + pad.sill - (valor.sill ?? pad.sill) : pad[k]} aoMudar={v => aoMudar({...valor, [k]: v})} />
        {k === 'w' && aoMedir && <button type="button" className="bt-secundario" aria-pressed={!!medindo} onClick={aoMedir} title="Clique nas duas ombreiras do vão na planta base">{medindo ? 'Medindo…' : 'Medir na planta'}</button>}</span>)}
      {alterado && <button type="button" className="bt-link" onClick={() => aoMudar({})}>Padrão</button>}
    </div>
  );
}
