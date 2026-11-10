/* eslint-disable @typescript-eslint/no-explicit-any */
import {useCallback, useEffect, useMemo, useState} from 'react';
import {fmt, SCHEMA_VERSION, CALC_VERSION} from '@hxf/core';
import {analisar, prepararProjeto, type EtapaId} from './estado/analise';
import {BarraEtapas, Cabecalho, Ferramentas, Legenda, ListaFiadas, PainelOpcoes3D, PainelParede, Pendencias, SeletorNivel, SeletorVista, type Vista} from './componentes/Partes';
import {Planta} from './vistas/Planta';
import {Vista3D, type Opcoes3D} from './vistas/Vista3D';
import casa from './exemplos/casa-29.json';
import sobrado from './exemplos/sobrado-blb39.json';

const EXEMPLOS: Record<string, unknown> = {'casa-29': casa, 'sobrado-blb39': sobrado};
const CHAVE = 'hxf-web-projeto';

function inicial(): any {
  try { const t = localStorage.getItem(CHAVE); if (t) return prepararProjeto(JSON.parse(t)); } catch { /* armazenamento indisponível ou arquivo corrompido */ }
  return prepararProjeto(casa);
}

export function App() {
  const [S, setS] = useState<any>(inicial);
  const [pav, setPav] = useState<string>(() => S.floors[0].id);
  const [vista, setVista] = useState<Vista>('planta');
  const [fiada, setFiada] = useState(1);
  const [sel, setSel] = useState<string | null>(null);
  const [etapa, setEtapa] = useState<EtapaId>('lancamento');
  const [pend, setPend] = useState<{aberta: boolean; filtro: EtapaId | null}>({aberta: false, filtro: null});
  const [op, setOp] = useState<Opcoes3D>({transparente: true, graute: true, armaduras: true, canaletas: true, lajes: false, corteFiada: null});
  const [erro, setErro] = useState<string | null>(null);
  const [medidas, setMedidas] = useState(false);

  const A = useMemo(() => analisar(S), [S]);
  const f = S.floors.find((x: any) => x.id === pav) ?? S.floors[0];
  const R = A.pag[f.id]!;
  const linha = R.lines.find(l => l.key === sel) ?? null;
  const pavs3D = useMemo(() => S.floors.map((x: any) => ({id: x.id, nome: x.name, repete: x.repeat || 1, R: A.pag[x.id]!})), [S, A]);
  const selecionar = useCallback((k: string | null) => setSel(k), []);

  useEffect(() => { try { localStorage.setItem(CHAVE, JSON.stringify(S)); } catch { /* sem armazenamento: segue sem salvar automaticamente */ } }, [S]);
  useEffect(() => { setFiada(k => Math.min(Math.max(1, k), R.maxC)); }, [R.maxC]);
  useEffect(() => {
    const tecla = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).closest('input, select, textarea') || e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key === 'p' || e.key === 'P') setVista('planta');
      else if (e.key === 'f' || e.key === 'F') setVista('fiadas');
      else if (e.key === '3') setVista('3d');
      else if (e.key === 'Escape') setSel(null);
      else if (vista === 'fiadas' && (e.key === 'PageUp' || e.key === 'ArrowUp')) { e.preventDefault(); setFiada(k => Math.min(R.maxC, k + 1)); }
      else if (vista === 'fiadas' && (e.key === 'PageDown' || e.key === 'ArrowDown')) { e.preventDefault(); setFiada(k => Math.max(1, k - 1)); }
    };
    window.addEventListener('keydown', tecla);
    return () => window.removeEventListener('keydown', tecla);
  }, [vista, R.maxC]);

  const carregar = (bruto: unknown) => {
    try { const N = prepararProjeto(bruto); setS(N); setPav(N.floors[0].id); setSel(null); setErro(null); }
    catch (e) { setErro('Não foi possível abrir o arquivo: ' + (e as Error).message); }
  };
  const salvar = () => {
    const dado = {...S, meta: {...(S.meta || {}), schema: SCHEMA_VERSION, calc: CALC_VERSION, salvo: new Date().toISOString()}};
    const url = URL.createObjectURL(new Blob([JSON.stringify(dado, null, 1)], {type: 'application/json'}));
    const a = document.createElement('a'); a.href = url; a.download = `${(S.meta?.descricao || 'projeto').replace(/[^\w-]+/g, '-')}.hxf.json`; a.click(); URL.revokeObjectURL(url);
  };

  const nPend = A.pendencias.length, nPav = S.floors.reduce((a: number, x: any) => a + (x.repeat || 1), 0);
  return (
    <div className="app">
      <Cabecalho nome={S.meta?.descricao || 'Projeto sem nome'} detalhe={`família ${S.config.family} · ${nPav} pavimento(s) · cálculo ${CALC_VERSION}`}
        aoAbrir={txt => { try { carregar(JSON.parse(txt)); } catch { setErro('O arquivo não é um projeto válido (JSON).'); } }} aoExemplo={k => carregar(EXEMPLOS[k])} aoSalvar={salvar} />
      <BarraEtapas etapas={A.etapas} atual={etapa} aoEscolher={e => { setEtapa(e); if (e !== 'lancamento' && e !== 'paginacao') setPend({aberta: true, filtro: e === 'entregaveis' ? null : e}); else if (e === 'paginacao') setVista('fiadas'); }} />
      <div className="corpo">
        <Ferramentas />
        <section className="palco" aria-label="Desenho">
          {(erro || A.calculoBloqueado) && <div className="aviso-escopo" role="status">{erro ?? A.calculoBloqueado}</div>}
          <div className="barra-vista">
            <SeletorVista vista={vista} aoMudar={setVista} />
            {vista !== '3d' && S.floors.length > 1 && <SeletorNivel pavs={S.floors} ativo={f.id} aoMudar={id => { setPav(id); setSel(null); }} />}
            {vista === 'fiadas' && (
              <div style={{display: 'flex', alignItems: 'center', gap: 10, marginLeft: 'auto'}}>
                <span><strong className="num" style={{fontSize: 17, color: 'var(--verde)'}}>Fiada {fiada} de {R.maxC}</strong> <span style={{fontSize: 13, color: 'var(--texto-2)'}}>· {fmt((fiada - 1) * R.ch)} a {fmt((fiada - 1) * R.ch + R.ch)} cm · {(fiada - 1) % 2 === (S.config.flip ? 1 : 0) ? 'horizontais' : 'verticais'} passam nos encontros</span></span>
                <label className="check" style={{fontSize: 14, minHeight: 36}}><input type="checkbox" checked={medidas} onChange={e => setMedidas(e.target.checked)} />Medidas nos blocos</label>
                <button type="button" className="bt-secundario" aria-label="Fiada de baixo" onClick={() => setFiada(k => Math.max(1, k - 1))}>↓</button>
                <button type="button" className="bt-secundario" aria-label="Fiada de cima" onClick={() => setFiada(k => Math.min(R.maxC, k + 1))}>↑</button>
              </div>
            )}
          </div>
          <div className="desenho">
            {vista === '3d'
              ? <Vista3D pavs={pavs3D} C={S.config} op={op} aoSelecionar={selecionar} />
              : <Planta R={R} selecionada={sel} aoSelecionar={selecionar} fiada={vista === 'fiadas' ? fiada : undefined} medidas={medidas} />}
          </div>
          <div className="rodape">
            {vista === 'fiadas' ? <Legenda /> : <span>Roda do mouse: zoom · arraste o fundo: mover · duplo clique: enquadrar · teclas P, F e 3 trocam a vista</span>}
            <button type="button" className={`bt-pend ${nPend ? '' : 'zero'}`} onClick={() => setPend({aberta: true, filtro: null})}>{nPend ? `${nPend} pendência(s)` : 'Sem pendências'}</button>
          </div>
        </section>
        {vista === 'fiadas' ? <ListaFiadas R={R} fiada={fiada} aoEscolher={setFiada} />
          : vista === '3d' && !linha ? <PainelOpcoes3D op={op} aoMudar={o => setOp(x => ({...x, ...o}))} nFiadas={Math.max(...Object.values(A.pag).map(r => r.maxC)) * nPav} />
          : <PainelParede l={linha} A={A} aoFechar={vista === '3d' ? () => setSel(null) : undefined} />}
      </div>
      {pend.aberta && <Pendencias lista={A.pendencias} filtro={pend.filtro} aoFechar={() => setPend({aberta: false, filtro: null})}
        aoIrPara={p => { const l = R.lines.find(x => x.label === p); if (l) { setSel(l.key); setVista('planta'); } setPend({aberta: false, filtro: null}); }} />}
    </div>
  );
}
