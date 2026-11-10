/*
 * Assistente de novo projeto (proposta de UX, item 1): sistema e família → edificação e uso → planta base (DXF)
 * → local e solo → revisar. O projeto é montado pelo core (assistente.ts); o resto fica nos padrões e pode ser
 * mudado depois em Premissas.
 */
import {useState, type ReactNode} from 'react';
import {
  respostasPadrao, conferirRespostas, resumoAssistente, criarProjeto, AMBIENTES, VIZINHANCAS, fmt, type RespostasAssistente
} from '@hxf/core';
import {FAMILIES, SYSTEMS} from '@hxf/core/motor';
import {novoId} from '../estado/lancamento';
import {ImportarBase} from './ImportarBase';
import {Campo} from './Campos';

const PASSOS = ['Sistema e família', 'Edificação e uso', 'Planta base', 'Local e solo', 'Revisar'];

function Cartoes<T extends string | number>({rotulo, valor, opcoes, aoMudar}: {rotulo: string; valor: T; opcoes: {v: T; t: string; d?: string}[]; aoMudar: (v: T) => void}) {
  return (
    <fieldset className="cartoes">
      <legend>{rotulo}</legend>
      <div>{opcoes.map(o => (
        <button key={String(o.v)} type="button" className="cartao-opcao" aria-pressed={o.v === valor} onClick={() => aoMudar(o.v)}>
          <strong>{o.t}</strong>{o.d && <span>{o.d}</span>}
        </button>
      ))}</div>
    </fieldset>
  );
}

export function Assistente({aoCriar, aoFechar}: {aoCriar: (S: unknown) => void; aoFechar: () => void}) {
  const [r, setR] = useState<RespostasAssistente>(respostasPadrao);
  const [passo, setPasso] = useState(0);
  const set = (o: Partial<RespostasAssistente>) => setR(x => ({...x, ...o}));
  const problemas = conferirRespostas(r);
  const ultimo = passo === PASSOS.length - 1;

  const telas: ReactNode[] = [
    <>
      <Cartoes rotulo="Sistema construtivo" valor={r.sistema} aoMudar={v => { const fam = Object.keys(FAMILIES).find(k => FAMILIES[k]!.sys === v)!; set({sistema: v, familia: fam}); }}
        opcoes={(Object.keys(SYSTEMS) as ('bloco' | 'ecologico')[]).map(k => ({v: k, t: SYSTEMS[k]!.label, d: k === 'ecologico' ? 'NBR 8491: sem função estrutural; o programa só pagina e indica pilaretes e cintas.' : 'Dimensionamento pela NBR 16868.'}))} />
      <Cartoes rotulo="Família de blocos" valor={r.familia} aoMudar={v => set({familia: v})}
        opcoes={Object.entries(FAMILIES).filter(([, F]) => F.sys === r.sistema).map(([k, F]) => ({v: k, t: F.label, d: `malha de ${fmt(F.grid)} cm${F.cat ? ` · catálogo ${F.cat}` : ''}`}))} />
      <div className="dois estreito">
        <Campo rotulo="Pé-direito estrutural (face inferior da laje)" sufixo="cm" valor={r.peDireito} validar={v => v >= 200 && v <= 600 ? null : 'Entre 200 e 600 cm'} aoMudar={v => set({peDireito: v})} />
      </div>
    </>,
    <>
      <div className="dois estreito"><Campo rotulo="Nome do projeto" texto vazio valor={r.nome} ph="ex.: Residência Silva" aoMudar={v => set({nome: v})} /></div>
      <Cartoes rotulo="Número de pavimentos" valor={r.pavimentos} aoMudar={v => set({pavimentos: v, tipo: v > 2 ? r.tipo : false})}
        opcoes={[{v: 1, t: 'Térreo'}, {v: 2, t: 'Sobrado', d: 'térreo + 1'}, {v: 3, t: '3 pavimentos', d: 'limite do programa'}]} />
      {r.pavimentos > 2 && <label className="check"><input type="checkbox" checked={r.tipo} onChange={e => set({tipo: e.target.checked})} />Os pavimentos de cima são iguais (pavimento tipo ×{r.pavimentos - 1})</label>}
      <Cartoes rotulo="Uso" valor={r.uso} aoMudar={v => set({uso: v})}
        opcoes={[{v: 'residencial', t: 'Residencial', d: 'sobrecarga 1,5 kN/m² (NBR 6120)'}, {v: 'escritorio', t: 'Escritórios', d: 'sobrecarga 2,5 kN/m² (NBR 6120)'}]} />
    </>,
    <ImportarBase base={r.base} aoMudar={b => set({base: b})} />,
    <>
      <Cartoes rotulo="Ambiente (classe de agressividade, NBR 6118)" valor={r.ambiente} aoMudar={v => set({ambiente: v})}
        opcoes={AMBIENTES.map(a => ({v: a.id, t: a.nome, d: `classe ${a.caa}`}))} />
      <Cartoes rotulo="Vizinhança (rugosidade do terreno, NBR 6123)" valor={r.vizinhanca} aoMudar={v => set({vizinhanca: v})}
        opcoes={VIZINHANCAS.map(z => ({v: z.id, t: z.nome, d: `categoria ${z.cat}: ${z.exemplo}`}))} />
      <div className="dois estreito">
        <Campo rotulo="Velocidade básica do vento V₀" sufixo="m/s" valor={r.V0} faixa="V0" aoMudar={v => set({V0: v})} />
        <p className="vazio" style={{alignSelf: 'end', margin: 0}}>Pelas isopletas da NBR 6123 (Figura 1) para o município da obra.</p>
      </div>
      <Cartoes rotulo="Fundação" valor={r.fundacao} aoMudar={v => set({fundacao: v})}
        opcoes={[{v: 'estaca', t: 'Blocos sobre estacas'}, {v: 'sapata', t: 'Sapatas'}, {v: 'radier', t: 'Radier'}, {v: 'depois', t: 'Decidir depois'}]} />
      <div className="dois estreito">
        {(r.fundacao === 'sapata' || r.fundacao === 'radier') && <Campo rotulo="Tensão admissível do solo (se já souber)" sufixo="kPa" valor={r.sigma} vazio faixa="sigma" ph="informar depois" aoMudar={v => set({sigma: v})} />}
        {r.fundacao === 'estaca' && <Campo rotulo="Capacidade de carga da estaca (se já souber)" sufixo="kN" valor={r.Padm} vazio faixa="Padm" ph="informar depois" aoMudar={v => set({Padm: v})} />}
      </div>
    </>,
    <>
      <dl className="dados resumo">{resumoAssistente(r).map(([k, v]) => <div key={k} style={{display: 'contents'}}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
      {problemas.length ? <div className="aviso">{problemas.map(p => <div key={p}>{p}</div>)}</div>
        : <p className="vazio">O resto fica nos valores recomendados e pode ser mudado a qualquer momento em <b>Premissas</b>.</p>}
    </>
  ];

  return (
    <div className="fundo-modal centro" role="dialog" aria-modal="true" aria-label="Novo projeto">
      <div className="dialogo assistente">
        <div className="assistente-topo">
          <h2>Novo projeto</h2>
          <button type="button" className="bt-secundario" onClick={aoFechar}>Cancelar</button>
        </div>
        <ol className="passos">
          {PASSOS.map((p, i) => <li key={p}><button type="button" aria-current={i === passo ? 'step' : undefined} className={i < passo ? 'feito' : ''} onClick={() => setPasso(i)}><span className="n">{i + 1}</span>{p}</button></li>)}
        </ol>
        <div className="assistente-corpo">{telas[passo]}</div>
        <div className="acoes assistente-rodape">
          {passo > 0 && <button type="button" className="bt-secundario" onClick={() => setPasso(p => p - 1)}>← Voltar</button>}
          <span style={{flex: 1}} />
          {passo === 2 && !r.base && <button type="button" className="bt-secundario" onClick={() => setPasso(3)}>Pular (sem planta base)</button>}
          {ultimo
            ? <button type="button" className="bt-principal" disabled={problemas.length > 0} onClick={() => aoCriar(criarProjeto(r, novoId))}>Criar projeto</button>
            : <button type="button" className="bt-principal" onClick={() => setPasso(p => p + 1)}>Avançar →</button>}
        </div>
      </div>
    </div>
  );
}
