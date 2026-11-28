/*
 * Local da obra no assistente: UF e município (tabela do IBGE, carregada sob demanda) e V₀ sugerido pelas isopletas
 * da NBR 6123:2023, Figura 1 (core: norma/nbr6123.ts). A sugestão preenche o campo de V₀, que continua editável.
 */
import {useEffect, useMemo, useState} from 'react';
import {UFS, buscarMunicipios, lerMunicipios, semAcento, v0PorCoordenada, ISOPLETAS_ORIGEM, fmt, type Municipio, type SugestaoV0} from '@hxf/core';
import {Campo} from './Campos';

let cache: Promise<Municipio[]> | null = null;
const carregar = () => (cache ??= import('@hxf/core/municipios').then(m => lerMunicipios(m.MUNICIPIOS_BRUTO)));

export function LocalObra({municipio, uf, V0, aoMudar}: {
  municipio: string; uf: string; V0: number; aoMudar: (o: {municipio?: string; uf?: string; V0?: number}) => void;
}) {
  const [lista, setLista] = useState<Municipio[] | null>(null);
  useEffect(() => { let vivo = true; carregar().then(l => { if (vivo) setLista(l); }).catch(() => setLista([])); return () => { vivo = false; }; }, []);

  const achado = useMemo(() => lista && uf ? lista.find(m => m.uf === uf && semAcento(m.nome) === semAcento(municipio)) ?? null : null, [lista, uf, municipio]);
  const opcoes = useMemo(() => lista && municipio.trim().length >= 2 ? buscarMunicipios(lista, municipio, uf || undefined, 40) : [], [lista, municipio, uf]);
  const sug: SugestaoV0 | null = useMemo(() => achado ? v0PorCoordenada(achado.lat, achado.lon) : null, [achado]);

  /** escolher um município (pela lista ou digitando o nome exato) já aplica a sugestão no V₀ */
  const escolher = (texto: string, ufEscolhida = uf) => {
    const t = semAcento(texto);
    // "Nome - UF" vindo da lista sem UF definida
    const m = /^(.*)\s-\s([A-Z]{2})$/.exec(texto.trim());
    const nome = m ? m[1]! : texto, u = m ? m[2]! : ufEscolhida;
    const exato = lista?.find(x => x.uf === u && semAcento(x.nome) === (m ? semAcento(nome) : t));
    if (!exato) { aoMudar({municipio: nome, uf: u}); return; }
    const s = v0PorCoordenada(exato.lat, exato.lon);
    aoMudar({municipio: exato.nome, uf: exato.uf, ...(s ? {V0: s.V0} : {})});
  };

  return (
    <fieldset className="cartoes">
      <legend>Local da obra</legend>
      <div className="local-obra">
        <label className="campo">
          <span>Estado</span>
          <select value={uf} onChange={e => escolher(municipio, e.target.value)}>
            <option value="">—</option>
            {UFS.map(([s, n]) => <option key={s} value={s}>{s} · {n}</option>)}
          </select>
        </label>
        <label className="campo">
          <span>Município</span>
          <input value={municipio} list="lista-municipios" placeholder={lista ? 'digite o nome' : 'carregando a lista…'} autoComplete="off"
            onChange={e => escolher(e.target.value)} />
          <datalist id="lista-municipios">
            {opcoes.map(o => <option key={o.uf + o.nome} value={uf ? o.nome : `${o.nome} - ${o.uf}`} />)}
          </datalist>
        </label>
        <Campo rotulo="Velocidade básica do vento V₀" sufixo="m/s" valor={V0} faixa="V0" aoMudar={v => aoMudar({V0: v})} />
      </div>
      <p className="vazio local-nota">
        {!achado ? 'Escolha o estado e o município para o programa sugerir o V₀ pelas isopletas da NBR 6123 (Figura 1). Sem município, informe o V₀ pelo mapa da norma.'
          : !sug ? 'O mapa de isopletas ainda não está no programa: informe o V₀ pela Figura 1 da NBR 6123 para o município da obra.'
          : <>
              Sugestão para {achado.nome}/{achado.uf}: <b>{sug.V0} m/s</b>
              {sug.B ? ` (${fmt(sug.v, 1)} m/s interpolado entre as isopletas de ${sug.A.v} e ${sug.B.v} m/s, arredondado para cima)` : ` (isopleta de ${sug.A.v} m/s)`}.
              {' '}Confira no mapa da norma{ISOPLETAS_ORIGEM ? `; ${ISOPLETAS_ORIGEM}` : ''}.
              {V0 !== sug.V0 && <> Valor alterado à mão. <button type="button" className="bt-link" onClick={() => aoMudar({V0: sug.V0})}>Usar {sug.V0} m/s</button></>}
            </>}
      </p>
    </fieldset>
  );
}
