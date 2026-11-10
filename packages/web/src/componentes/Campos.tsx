/* Campos de formulário dos painéis laterais: gravam ao sair do campo ou com Enter, com validação de faixa. */
/* eslint-disable @typescript-eslint/no-explicit-any */
import {useEffect, useState, type ReactNode} from 'react';
import {fmt, dentroDaFaixa, FAIXAS} from '@hxf/core';

const num = (txt: string, casas = 2): number | null | undefined => {
  const t = txt.trim().replace(',', '.');
  if (t === '') return null;
  const v = Number(t);
  return Number.isFinite(v) ? Math.round(v * 10 ** casas) / 10 ** casas : undefined;
};

/**
 * Campo que só grava ao sair dele ou com Enter (Esc desfaz). Número com vírgula decimal; vazio = padrão
 * (quando `vazio` é permitido). `faixa` usa as faixas válidas do core.
 */
export function Campo({rotulo, valor, aoMudar, texto, ph, faixa, vazio, validar, sufixo, casas = 2}: {
  rotulo: string; valor: string | number | null | undefined; aoMudar: (v: any) => void; texto?: boolean; ph?: string;
  faixa?: string; vazio?: boolean; validar?: (v: any) => string | null; sufixo?: string; casas?: number;
}) {
  const mostra = valor == null ? '' : texto ? String(valor) : fmt(Number(valor), casas);
  const [txt, setTxt] = useState(mostra);
  const [erro, setErro] = useState<string | null>(null);
  useEffect(() => { setTxt(mostra); setErro(null); }, [mostra]);
  const gravar = () => {
    if (txt === mostra) { setErro(null); return; }
    if (texto) { const v = txt.trim(); if (!v && !vazio) { setTxt(mostra); return; } const e = validar?.(v) ?? null; if (e) { setErro(e); return; } setErro(null); aoMudar(v); return; }
    const v = num(txt, casas);
    if (v === undefined) { setErro('Número inválido'); return; }
    if (v === null && !vazio) { setErro('Informe um valor'); return; }
    const r = faixa ? FAIXAS[faixa] : undefined;
    if (v !== null && faixa && !dentroDaFaixa(faixa, v)) { setErro(`Fora da faixa ${fmt(r![0])} a ${fmt(r![1])}`); return; }
    const e = validar?.(v) ?? null; if (e) { setErro(e); return; }
    setErro(null); aoMudar(v);
  };
  return (
    <label className={`campo ${erro ? 'com-erro' : ''}`}>
      <span>{rotulo}{sufixo && <small> ({sufixo})</small>}</span>
      <input value={txt} placeholder={ph} inputMode={texto ? undefined : 'decimal'} aria-invalid={!!erro}
        onChange={e => setTxt(e.target.value)} onBlur={gravar}
        onKeyDown={e => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); else if (e.key === 'Escape') { setTxt(mostra); setErro(null); } }} />
      {erro && <em role="alert">{erro}</em>}
    </label>
  );
}
export function Escolha({rotulo, valor, opcoes, aoMudar}: {rotulo: string; valor: string; opcoes: [string, string][]; aoMudar: (v: string) => void}) {
  return (
    <label className="campo">
      <span>{rotulo}</span>
      <select value={valor} onChange={e => aoMudar(e.target.value)}>{opcoes.map(([v, r]) => <option key={v} value={v}>{r}</option>)}</select>
    </label>
  );
}
export const Dois = ({children}: {children: ReactNode}) => <div className="dois">{children}</div>;
export const Titulo = ({tag, nome, alerta}: {tag: string; nome: string; alerta?: boolean}) => (
  <div style={{display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 8}}><h2>{nome}</h2><span className={`tag ${alerta ? 'alerta' : ''}`}>{tag}</span></div>
);
export const Aviso = ({ok, children}: {ok?: boolean; children: ReactNode}) => <div className={`aviso ${ok ? 'ok' : ''}`}>{children}</div>;

