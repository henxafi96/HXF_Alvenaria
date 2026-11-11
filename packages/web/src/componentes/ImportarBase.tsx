/*
 * Importação da planta base em DXF: leitura do arquivo, escala (unidade do desenho, fator ou calibração por uma
 * medida conhecida), ponto de origem escolhido no desenho e camadas visíveis. Usado no assistente e no painel do
 * pavimento. As contas ficam no core (importacao/dxf.ts).
 */
import {useMemo, useRef, useState} from 'react';
import {
  lerDxf, paraProjeto, paraDxf, calibrar, verticesDaBase, tamanhoDaBase, encaixar, UNIDADES_DXF, fmt, type PlantaBase, type PontoDxf
} from '@hxf/core';
import {Desenho2D, type Interacao} from '../vistas/Desenho2D';
import {BasePlanta, MarcaOrigem} from '../vistas/BasePlanta';
import {Campo, Escolha, Dois} from './Campos';

type Modo = 'nada' | 'origem' | 'calibrar1' | 'calibrar2';

export function ImportarBase({base, aoMudar}: {base: PlantaBase | null; aoMudar: (b: PlantaBase | null) => void}) {
  const arq = useRef<HTMLInputElement>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [lendo, setLendo] = useState(false);
  const [modo, setModo] = useState<Modo>('nada');
  const [p1, setP1] = useState<PontoDxf | null>(null);
  const [p2, setP2] = useState<PontoDxf | null>(null);
  const [cursor, setCursor] = useState<{x: number; y: number} | null>(null);
  const [versao, setVersao] = useState(0);

  const abrir = async (f: File) => {
    setErro(null); setLendo(true);
    try {
      const t = await f.text();
      if (!/\bSECTION\b/.test(t.slice(0, 20000))) throw new Error('não parece um DXF em texto (ASCII). Salve como DXF ASCII no CAD.');
      const b = lerDxf(t, f.name);
      if (!b.limites) throw new Error('nenhuma linha, arco ou polilinha encontrada.');
      aoMudar(b); setModo('nada'); setP1(null); setP2(null); setVersao(v => v + 1);
    } catch (e) { setErro('Não foi possível ler o arquivo: ' + (e as Error).message); }
    finally { setLendo(false); }
  };

  const vertices = useMemo(() => (base ? verticesDaBase(base) : []), [base]);
  const refs = useMemo(() => ({pontos: vertices, eixosX: [], eixosY: []}), [vertices]);
  const quadro = useMemo(() => {
    if (!base?.limites) return {x: -100, y: -100, w: 800, h: 600};
    const a = paraProjeto(base, base.limites.x0, base.limites.y0), b = paraProjeto(base, base.limites.x1, base.limites.y1);
    const x0 = Math.min(a.x, b.x, 0), x1 = Math.max(a.x, b.x, 0), y0 = Math.min(a.y, b.y, 0), y1 = Math.max(a.y, b.y, 0), m = Math.max(40, (x1 - x0) * 0.05);
    return {x: x0 - m, y: y0 - m, w: x1 - x0 + 2 * m, h: y1 - y0 + 2 * m};
  }, [base]);

  if (!base) return (
    <div className="importar-base">
      <div className="soltar" onDragOver={e => e.preventDefault()} onDrop={e => { e.preventDefault(); const f = e.dataTransfer.files[0]; if (f) void abrir(f); }}>
        <strong>Planta base em DXF (opcional)</strong>
        <span className="vazio">A planta de arquitetura aparece sob o desenho, na escala certa, e o cursor se prende aos vértices dela.</span>
        <button type="button" className="bt-escuro" onClick={() => arq.current?.click()} disabled={lendo}>{lendo ? 'Lendo…' : 'Escolher arquivo DXF'}</button>
        <span className="vazio" style={{fontSize: 13}}>ou arraste o arquivo para cá · DXF em texto (ASCII), de qualquer versão</span>
      </div>
      <input ref={arq} type="file" accept=".dxf" hidden aria-label="Arquivo DXF da planta base" onChange={e => { const f = e.target.files?.[0]; if (f) void abrir(f); e.target.value = ''; }} />
      {erro && <div className="aviso" role="alert">{erro}</div>}
    </div>
  );

  const tam = tamanhoDaBase(base), u = UNIDADES_DXF.find(x => Math.abs(x.cm - base.escala) < 1e-9);
  const detectada = UNIDADES_DXF.find(x => x.codigo === base.unidade);
  const L = base.limites!, larg = (L.x1 - L.x0) * base.escala, alt = (L.y1 - L.y0) * base.escala;
  const camadas = Object.entries(base.camadas).sort((a, b) => a[0].localeCompare(b[0]));
  const set = (o: Partial<PlantaBase>) => aoMudar({...base, ...o});
  const dist = p1 && p2 ? Math.hypot(p2.x - p1.x, p2.y - p1.y) : 0;

  const interacao: Interacao = {
    cursor: modo === 'nada' ? 'default' : 'crosshair',
    aoPairar: p => setCursor(modo === 'nada' ? null : encaixar(p, refs, 10 / p.s, 0.01)),
    aoSair: () => setCursor(null),
    aoClicar: p => {
      if (modo === 'nada') return;
      const q = encaixar(p, refs, 10 / p.s, 0.01), d = paraDxf(base, q.x, q.y);
      if (modo === 'origem') { set({origem: {x: Math.round(d.x * 1e4) / 1e4, y: Math.round(d.y * 1e4) / 1e4}}); setModo('nada'); setVersao(v => v + 1); }
      else if (modo === 'calibrar1') { setP1(d); setP2(null); setModo('calibrar2'); }
      else { setP2(d); setModo('nada'); }
    }
  };
  const marca = (d: PontoDxf | null, rot: string) => { if (!d) return null; const p = paraProjeto(base, d.x, d.y); return <g pointerEvents="none"><circle cx={p.x} cy={p.y} r={6} fill="none" stroke="var(--laranja)" strokeWidth={2} vectorEffect="non-scaling-stroke" /><text x={p.x + 8} y={p.y - 8} fontSize={Math.max(12, quadro.w / 60)} fill="#7a2f10" fontWeight={700}>{rot}</text></g>; };

  return (
    <div className="importar-base">
      <div className="base-cab">
        <div><strong>{base.nome}</strong><span className="vazio"> · {fmt(tam.segmentos, 0)} segmentos · {fmt(tam.textos, 0)} textos · {fmt(larg / 100)} × {fmt(alt / 100)} m na escala atual</span></div>
        <div className="acoes">
          <button type="button" className="bt-secundario" onClick={() => arq.current?.click()}>Trocar arquivo</button>
          <button type="button" className="bt-perigo" onClick={() => aoMudar(null)}>Remover</button>
        </div>
        <input ref={arq} type="file" accept=".dxf" hidden aria-label="Arquivo DXF da planta base" onChange={e => { const f = e.target.files?.[0]; if (f) void abrir(f); e.target.value = ''; }} />
      </div>
      {erro && <div className="aviso" role="alert">{erro}</div>}
      <div className="base-corpo">
        <div className="base-desenho">
          <Desenho2D quadro={quadro} chave={`base:${versao}`} rotulo="Prévia da planta base" interacao={interacao} malha={50}>
            <BasePlanta base={base} opacidade={1} />
            <MarcaOrigem tam={Math.max(30, quadro.w / 12)} />
            {marca(p1, 'A')}{marca(p2, 'B')}
            {cursor && <circle cx={cursor.x} cy={cursor.y} r={5} fill="none" stroke="var(--laranja)" strokeWidth={1.8} vectorEffect="non-scaling-stroke" pointerEvents="none" />}
          </Desenho2D>
          {modo !== 'nada' && <div className="base-instrucao" role="status">{modo === 'origem' ? 'Clique no ponto que será a origem (0, 0) do projeto — por exemplo, o canto externo de uma parede.' : modo === 'calibrar1' ? 'Clique no primeiro ponto (A) de uma medida conhecida.' : 'Clique no segundo ponto (B).'} <button type="button" className="bt-link" onClick={() => setModo('nada')}>Cancelar</button></div>}
        </div>
        <div className="base-lado">
          <section className="cartao">
            <div className="rotulo">Escala</div>
            <Escolha rotulo={`Unidade do desenho${detectada ? ` (o arquivo diz ${detectada.nome})` : ' (o arquivo não informa)'}`} valor={u ? String(u.codigo) : 'outra'}
              opcoes={[...UNIDADES_DXF.map(x => [String(x.codigo), `${x.nome} (${fmt(x.cm, 4)} cm)`] as [string, string]), ['outra', 'outra escala']]}
              aoMudar={v => { const x = UNIDADES_DXF.find(y => String(y.codigo) === v); if (x) { set({escala: x.cm}); setVersao(n => n + 1); } }} />
            <Campo rotulo="Fator" sufixo="cm por unidade do desenho" valor={base.escala} casas={6} validar={v => v > 0 ? null : 'Maior que zero'} aoMudar={v => { set({escala: v}); setVersao(n => n + 1); }} />
            <div className="rotulo" style={{marginTop: 6}}>Calibrar por uma medida</div>
            {!p1 || !p2
              ? <button type="button" className="bt-secundario" aria-pressed={modo === 'calibrar1' || modo === 'calibrar2'} onClick={() => { setP1(null); setP2(null); setModo('calibrar1'); }}>Marcar dois pontos no desenho</button>
              : <>
                <span className="vazio">A–B: {fmt(dist, 3)} unidades ({fmt(dist * base.escala)} cm na escala atual)</span>
                <Campo rotulo="Medida real de A a B" sufixo="cm" valor={null} vazio ph="ex.: 600" validar={v => v > 0 ? null : 'Maior que zero'}
                  aoMudar={v => { const k = v ? calibrar(p1, p2, v) : null; if (k) { set({escala: k}); setVersao(n => n + 1); setP1(null); setP2(null); } }} />
              </>}
          </section>
          <section className="cartao">
            <div className="rotulo">Origem (0, 0)</div>
            <span className="vazio">Coordenadas no desenho (unidades do DXF). O clique se prende aos vértices; para um ponto de eixo entre duas faces, digite.</span>
            <Dois>
              <Campo rotulo="X no desenho" valor={base.origem.x} casas={4} aoMudar={v => { set({origem: {...base.origem, x: v}}); setVersao(n => n + 1); }} />
              <Campo rotulo="Y no desenho" valor={base.origem.y} casas={4} aoMudar={v => { set({origem: {...base.origem, y: v}}); setVersao(n => n + 1); }} />
            </Dois>
            <button type="button" className="bt-secundario" aria-pressed={modo === 'origem'} onClick={() => setModo('origem')}>Escolher no desenho</button>
            {L && <div className="acoes">
              <button type="button" className="bt-link" onClick={() => { set({origem: {x: L.x0, y: L.y1}}); setVersao(n => n + 1); }}>Canto superior esquerdo</button>
              <button type="button" className="bt-link" onClick={() => { set({origem: {x: L.x0, y: L.y0}}); setVersao(n => n + 1); }}>Canto inferior esquerdo</button>
            </div>}
          </section>
          <section className="cartao">
            <div className="rotulo">Camadas ({camadas.length})</div>
            <div className="acoes"><button type="button" className="bt-link" onClick={() => set({ocultas: []})}>Todas</button><button type="button" className="bt-link" onClick={() => set({ocultas: camadas.map(c => c[0])})}>Nenhuma</button></div>
            <div className="camadas">
              {camadas.map(([c, s]) => (
                <label key={c} className="check"><input type="checkbox" checked={!base.ocultas.includes(c)} onChange={e => set({ocultas: e.target.checked ? base.ocultas.filter(x => x !== c) : [...base.ocultas, c]})} />{c} <small className="vazio">{fmt(s.length / 4, 0)}</small></label>
              ))}
            </div>
          </section>
        </div>
      </div>
      {(larg > 10000 || larg < 100) && <div className="aviso">Na escala atual o desenho tem {fmt(larg / 100)} m de largura. Confira a unidade ou calibre por uma medida conhecida.</div>}
    </div>
  );
}

/** diálogo para importar ou ajustar a planta base de um pavimento já existente */
export function DialogoBase({inicial, nomePav, aoAplicar, aoFechar}: {inicial: PlantaBase | null; nomePav: string; aoAplicar: (b: PlantaBase | null) => void; aoFechar: () => void}) {
  const [b, setB] = useState<PlantaBase | null>(inicial);
  return (
    <div className="fundo-modal centro" role="dialog" aria-modal="true" aria-label={`Planta base de ${nomePav}`} onKeyDown={e => { if (e.key === 'Escape') aoFechar(); }}>
      <div className="dialogo largo">
        <div style={{display: 'flex', justifyContent: 'space-between', alignItems: 'center'}}><h2>Planta base · {nomePav}</h2><button type="button" className="bt-secundario" onClick={aoFechar}>Fechar</button></div>
        <ImportarBase base={b} aoMudar={setB} />
        <div className="acoes" style={{justifyContent: 'flex-end'}}>
          <button type="button" className="bt-secundario" onClick={aoFechar}>Cancelar</button>
          <button type="button" className="bt-principal" onClick={() => { aoAplicar(b); aoFechar(); }}>Aplicar</button>
        </div>
      </div>
    </div>
  );
}
