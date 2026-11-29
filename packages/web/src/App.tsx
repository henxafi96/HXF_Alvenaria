/* eslint-disable @typescript-eslint/no-explicit-any */
import {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {fmt, CALC_VERSION, pontoPeloComprimento, excluirElemento, excluirFundacao, type PavimentoL, type ConfigLancamento, type TipoElemento, type TipoFundacao} from '@hxf/core';
import {prepararProjeto, type EtapaId} from './estado/analise';
import {useAnalise} from './estado/useAnalise';
import {floorView, paginate} from '@hxf/core/motor';
import {useEditor} from './estado/editor';
import {FERRAMENTAS, FERRAMENTAS_FUND, usePlanta, ehFundacao, QUADRANTE_PADRAO, MEDIDAS_PADRAO, type FerramentaId, type Sel, type ModoQuadrante, type MedidasAberturas} from './estado/lancamento';
import {BarraAbertura} from './componentes/BarraAbertura';
import {BarraEtapas, Cabecalho, Ferramentas, Legenda, ListaFiadas, PainelOpcoes3D, Pendencias, SeletorNivel, SeletorVista, type Vista} from './componentes/Partes';
import {Comandos, type ItemComando} from './componentes/Comandos';
import * as Tooltip from '@radix-ui/react-tooltip';
import {visiveis, GRUPOS} from '@hxf/core';
import {Propriedades} from './componentes/Propriedades';
import {PainelFundacao} from './componentes/PainelFundacao';
import {Premissas} from './componentes/Premissas';
import {Assistente} from './componentes/Assistente';
import {PaginaAlvenaria} from './componentes/PaginaAlvenaria';
import {PaginaConcreto} from './componentes/PaginaConcreto';
import {PaginaFundacoes} from './componentes/PaginaFundacoes';
import {Elevacao} from './vistas/Elevacao';
import {Entregaveis} from './componentes/Entregaveis';
import {Planta} from './vistas/Planta';
import {chaveElemento3D, Vista3D, type Fund3D, type Opcoes3D} from './vistas/Vista3D';
import {CHAVE, guardarReserva} from './estado/armazenamento';
import {useInterfaceNova, recarregarInterface, lerRecarga, useAtualizacao, guardarRecarga} from './estado/interface';
import {plataforma, nomeSugerido, serializarProjeto, atualizarRecentes, tituloJanela, type ArquivoSalvo} from './plataforma';
import casa from './exemplos/casa-29.json';
import sobrado from './exemplos/sobrado-blc39.json';

const EXEMPLOS: Record<string, unknown> = {'casa-29': casa, 'sobrado-blc39': sobrado};
const teclas = (l: typeof FERRAMENTAS): Record<string, FerramentaId> => Object.fromEntries(l.map(f => [f.tecla.toLowerCase(), f.id]));
const TECLAS = teclas(FERRAMENTAS), TECLAS_FUND = teclas(FERRAMENTAS_FUND);

/** modo quadrante e deslocamento ficam guardados no navegador (preferência de quem lança, não do projeto) */
const CHAVE_QUADRANTE = 'hxf-web-quadrante';
function quadranteSalvo(): ModoQuadrante {
  try { const q = JSON.parse(localStorage.getItem(CHAVE_QUADRANTE) || 'null'); if (q && Number.isFinite(q.dx) && Number.isFinite(q.dy)) return {...QUADRANTE_PADRAO, ...q}; } catch { /* sem armazenamento */ }
  return QUADRANTE_PADRAO;
}

function inicial(): any {
  try { const t = localStorage.getItem(CHAVE); if (t) return prepararProjeto(JSON.parse(t)); }
  catch { guardarReserva(); /* arquivo salvo ilegível: fica na reserva em vez de ser sobrescrito pelo exemplo */ }
  return prepararProjeto(casa);
}

export function App() {
  const ed = useEditor(inicial);
  const S = ed.S;
  /** arquivo do projeto em edição (desktop: caminho no disco) e o projeto como estava na última gravação ou abertura */
  // depois de "Recarregar" (interface nova na pasta), o arquivo aberto e o "alterado" voltam como estavam
  const [recarga] = useState(lerRecarga);
  const [doc, setDoc] = useState<ArquivoSalvo>(() => recarga?.doc ?? {nome: '', caminho: null});
  const [salvo, setSalvo] = useState<any>(() => (recarga?.alterado ? null : S));
  const iface = useInterfaceNova();
  const atualizacao = useAtualizacao();
  const [instalando, setInstalando] = useState<number | null | false>(false);
  const [recentes, setRecentes] = useState<string[]>(() => plataforma.lerRecentes());
  const alterado = S !== salvo;
  const [pav, setPav] = useState<string>(() => S.active ?? S.floors[0].id);
  const [vista, setVista] = useState<Vista>('planta');
  const [fiada, setFiada] = useState(1);
  const [sel, setSel] = useState<Sel | null>(null);
  const [ferramenta, setFerramentaBruta] = useState<FerramentaId>('selecionar');
  const [etapa, setEtapa] = useState<EtapaId>('lancamento');
  const [pend, setPend] = useState<{aberta: boolean; filtro: EtapaId | null}>({aberta: false, filtro: null});
  const [op, setOp] = useState<Opcoes3D>({transparente: true, graute: true, armaduras: true, canaletas: true, lajes: false, concreto: true, fundacao: true, corteFiada: null});
  const [erro, setErro] = useState<string | null>(null);
  const [medidas, setMedidas] = useState(false);
  const [aberturas, setAberturas] = useState(0);
  /** nível Fundação na planta */
  const [fundacao, setFundacao] = useState(false);
  /** nível intermediário ativo do pavimento */
  const [nivelId, setNivelId] = useState<string | null>(null);
  const [pagina, setPagina] = useState<'trabalho' | 'premissas' | 'alvenaria' | 'concreto' | 'fundacoes' | 'entregaveis'>('trabalho');
  const [linhaElev, setLinhaElev] = useState<string | null>(null);
  const [assistente, setAssistente] = useState(false);
  const [busca, setBusca] = useState(false);
  /** busca levada à página de Premissas (comando de premissa no Ctrl K) */
  const [buscaPremissa, setBuscaPremissa] = useState('');
  const [quadrante, setQuadrante] = useState<ModoQuadrante>(quadranteSalvo);
  // medidas das portas e janelas a lançar: preferência de quem lança, guardada no navegador
  const [medAb, setMedAb] = useState<MedidasAberturas>(() => { try { return {...MEDIDAS_PADRAO, ...JSON.parse(localStorage.getItem('hxf-web-aberturas') ?? '{}')}; } catch { return MEDIDAS_PADRAO; } });
  useEffect(() => { try { localStorage.setItem('hxf-web-aberturas', JSON.stringify(medAb)); } catch { /* sem armazenamento */ } }, [medAb]);
  /** encaixe na malha da família (F9 liga e desliga); preferência de quem lança, guardada no navegador */
  const [malhaAtiva, setMalhaAtiva] = useState<boolean>(() => { try { return localStorage.getItem('hxf-web-malha') !== 'nao'; } catch { return true; } });
  useEffect(() => { try { localStorage.setItem('hxf-web-malha', malhaAtiva ? 'sim' : 'nao'); } catch { /* sem armazenamento */ } }, [malhaAtiva]);
  /** comprimento sendo digitado para o trecho em andamento (null = caixa fechada) */
  const [compTxt, setCompTxt] = useState<string | null>(null);
  useEffect(() => { try { localStorage.setItem(CHAVE_QUADRANTE, JSON.stringify(quadrante)); } catch { /* sem armazenamento */ } }, [quadrante]);

  const {A, calculando} = useAnalise(S);
  const emFundacao = fundacao && vista === 'planta';
  const iPav = emFundacao ? 0 : Math.max(0, S.floors.findIndex((x: any) => x.id === pav));
  const f: PavimentoL = S.floors[iPav];
  const pavBaixo: PavimentoL | null = emFundacao ? null : S.floors[iPav - 1] ?? null;
  const nivel = emFundacao ? null : f.niveis.find(n => n.id === nivelId) ?? null;
  const C = S.config as ConfigLancamento;
  // pavimento novo, ainda sem resultado do worker: paginação só dele, na hora (o resto chega em seguida)
  const R = useMemo(() => A.pag[f.id] ?? paginate(floorView(S, f)), [A, S, f]);
  const pavs3D = useMemo(() => S.floors.filter((x: any) => A.pag[x.id]).map((x: any) => ({id: x.id, nome: x.name, repete: x.repeat || 1, R: A.pag[x.id]!, escadas: x.stairs ?? []})), [S, A]);
  const fund3D = useMemo<Fund3D | null>(() => S.fund?.els ? {els: {blocos: [], sapatas: [], baldrames: [], radiers: [], ...S.fund.els}, K: A.fund ?? null, Fp: S.fund} : null, [S, A]);
  /** elemento selecionado no 3D (realce em laranja) */
  const sel3D = sel && sel.tipo !== 'parede' ? chaveElemento3D(sel.tipo, sel.id, ehFundacao(sel.tipo) ? 'fundacao' : pav) : null;

  const planta = usePlanta({S, pav: f, pavBaixo, C, fundacao: emFundacao, nivel, editar: ed.editar, editarFund: ed.editarFund, ferramenta, setFerramenta: id => setFerramentaBruta(id), sel, setSel, quadrante, medidas: medAb,
    malhaAtiva, aoLargura: w => { if (ferramenta === 'porta' || ferramenta === 'janela') { const t = ferramenta; setMedAb(x => ({...x, [t]: {...x[t], w}})); } }});
  const listaFerr = emFundacao ? FERRAMENTAS_FUND : FERRAMENTAS;
  const setFerramenta = useCallback((id: FerramentaId) => {
    planta.cancelar(); setFerramentaBruta(id);
    if (id !== 'selecionar') setVista('planta');
  }, [planta]);
  /** troca o nível da planta: Fundação ou um pavimento */
  const irPara = useCallback((id: string | 'fundacao') => {
    planta.cancelar(); setFerramentaBruta('selecionar'); setSel(null); setNivelId(null);
    if (id === 'fundacao') { setFundacao(true); setVista('planta'); } else { setFundacao(false); setPav(id); }
  }, [planta]);
  /** clique numa parede no 3D (chave do alinhamento, de qualquer pavimento) */
  const selecionar3D = useCallback((k: string | null) => {
    if (!k) { setSel(null); return; }
    // elemento de concreto ou da fundação: "el:tipo:id:pavimento"
    const m = /^el:([^:]+):([^:]+):(.+)$/.exec(k);
    if (m) { if (m[3] !== 'fundacao') setPav(m[3]!); setSel({tipo: m[1] as Sel['tipo'], id: m[2]!}); return; }
    for (const x of S.floors) { const l = A.pag[x.id]?.lines.find(m => m.key === k); if (l) { setPav(x.id); setSel({tipo: 'parede', id: l.ids[0]!}); return; } }
  }, [S, A]);

  useEffect(() => { try { localStorage.setItem(CHAVE, JSON.stringify(S)); } catch { /* sem armazenamento: segue sem salvar automaticamente */ } }, [S]);
  useEffect(() => { setFiada(k => Math.min(Math.max(1, k), R.maxC || 1)); }, [R.maxC]);
  useEffect(() => { if (!S.floors.some((x: any) => x.id === pav)) setPav(S.floors[0].id); }, [S, pav]);

  /** liga/desliga o lançamento por quadrante; ao ligar fora de uma ferramenta de parede, vai para a estrutural */
  const alternarQuadrante = useCallback(() => {
    planta.cancelar();
    if (!quadrante.ativo && ferramenta !== 'parede' && ferramenta !== 'vedacao') { setFerramentaBruta('parede'); setVista('planta'); }
    setQuadrante(q => ({...q, ativo: !q.ativo}));
  }, [planta, ferramenta, quadrante.ativo]);

  const excluirSel = useCallback(() => {
    if (!sel) return;
    if (ehFundacao(sel.tipo)) { const t = sel.tipo as TipoFundacao; ed.editarFund(e => { excluirFundacao(e, t, sel.id); }); setSel(null); return; }
    const volta: Sel | null = sel.tipo === 'abertura' || sel.tipo === 'graute'
      ? (() => { const o: any = (sel.tipo === 'abertura' ? f.openings : f.grout).find(x => x.id === sel.id); return o ? {tipo: 'parede', id: o.wallId} : null; })() : null;
    ed.editar(f.id, g => { excluirElemento(g, sel.tipo as TipoElemento, sel.id); });
    setSel(volta);
  }, [sel, f, ed]);

  useEffect(() => {
    const tecla = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).closest('input, select, textarea')) return;
      const k = e.key.toLowerCase();
      if ((e.ctrlKey || e.metaKey) && !e.altKey) {
        if (k === 'z' && !e.shiftKey) { e.preventDefault(); ed.desfazer(); }
        else if (k === 'y' || (k === 'z' && e.shiftKey)) { e.preventDefault(); ed.refazer(); }
        return;
      }
      if (e.altKey || pend.aberta || assistente || busca || pagina !== 'trabalho') return;
      if (e.key === 'F9') { e.preventDefault(); setMalhaAtiva(m => !m); return; }
      // trecho em andamento: número digitado vira o comprimento (antes dos atalhos 1 a 4 das vistas)
      if (planta.aceitaComprimento && /^[0-9.,]$/.test(e.key) && !e.shiftKey) { e.preventDefault(); setCompTxt(e.key); return; }
      if (e.key === 'Escape') {
        if (planta.emAndamento) planta.cancelar();
        else if (ferramenta !== 'selecionar') setFerramenta('selecionar');
        else setSel(null);
      } else if ((e.key === 'Delete' || e.key === 'Backspace') && sel && vista !== '3d') { e.preventDefault(); excluirSel(); }
      else if (k === '1') setVista('planta');
      else if (k === '2' || k === 'f') setVista('fiadas');
      else if (k === '3') setVista('3d');
      else if (k === '4') setVista('elevacao');
      else if (k === 'a' && !emFundacao && !e.shiftKey) alternarQuadrante();
      else if ((emFundacao ? TECLAS_FUND : TECLAS)[k] && !e.shiftKey) setFerramenta((emFundacao ? TECLAS_FUND : TECLAS)[k]!);
      else if (vista === 'fiadas' && (e.key === 'PageUp' || e.key === 'ArrowUp')) { e.preventDefault(); setFiada(n => Math.min(R.maxC, n + 1)); }
      else if (vista === 'fiadas' && (e.key === 'PageDown' || e.key === 'ArrowDown')) { e.preventDefault(); setFiada(n => Math.max(1, n - 1)); }
    };
    window.addEventListener('keydown', tecla);
    return () => window.removeEventListener('keydown', tecla);
  }, [vista, R.maxC, ed, planta, ferramenta, setFerramenta, sel, excluirSel, pend.aberta, emFundacao, pagina, assistente, busca, alternarQuadrante]);

  /** `arquivo`: de onde o projeto veio (nada para exemplos e assistente, que começam sem arquivo) */
  const carregar = (bruto: unknown, arquivo: ArquivoSalvo = {nome: '', caminho: null}) => {
    try {
      const N = prepararProjeto(bruto); ed.trocar(N); setPav(N.floors[0].id); setSel(null); setErro(null); setAberturas(n => n + 1);
      setDoc(arquivo); setSalvo(N); if (arquivo.caminho) registrarRecente(arquivo.caminho);
    } catch (e) { setErro('Não foi possível abrir o arquivo: ' + (e as Error).message); }
  };
  const registrarRecente = (caminho: string, tirar = false) => setRecentes(l => {
    const n = tirar ? l.filter(c => c !== caminho) : atualizarRecentes(l, caminho); plataforma.gravarRecentes(n); return n;
  });
  /** no desktop, trocar de projeto com alteração não salva pede confirmação (no navegador o projeto fica no armazenamento) */
  const podeDescartar = async () => !plataforma.desktop || !alterado
    || plataforma.confirmar('Há alterações não salvas neste projeto. Descartar e continuar?', 'HXF Alvenaria', 'Descartar', 'Cancelar');
  const abrirTexto = (texto: string, arquivo: ArquivoSalvo) => {
    let bruto: unknown;
    try { bruto = JSON.parse(texto); } catch { setErro('O arquivo não é um projeto válido (JSON).'); return; }
    carregar(bruto, arquivo);
  };
  const abrir = async () => {
    if (!(await podeDescartar())) return;
    try { const r = await plataforma.abrirProjeto(); if (r) abrirTexto(r.texto, r); }
    catch (e) { setErro('Não foi possível abrir o arquivo: ' + (e as Error).message); }
  };
  const abrirRecente = async (caminho: string) => {
    if (!(await podeDescartar())) return;
    try { const r = await plataforma.lerProjeto(caminho); abrirTexto(r.texto, r); }
    catch { setErro(`Não foi possível abrir ${caminho}. O arquivo foi movido ou apagado; ele saiu da lista de recentes.`); registrarRecente(caminho, true); }
  };
  const abrirModelo = async (N: unknown) => { if (await podeDescartar()) carregar(N); };
  const salvar = async (comoNovo = false) => {
    try {
      const r = await plataforma.salvarProjeto(serializarProjeto(S), doc.nome || nomeSugerido(S), comoNovo ? null : doc.caminho);
      if (!r) return;
      setDoc(r); setSalvo(S); if (r.caminho) registrarRecente(r.caminho);
    } catch (e) { setErro('Não foi possível salvar o arquivo: ' + (e as Error).message); }
  };
  // atalhos de arquivo (valem também dentro dos campos): Ctrl+S, Ctrl+Shift+S (desktop) e Ctrl+O
  const atalhos = useRef({abrir, salvar}); atalhos.current = {abrir, salvar};
  useEffect(() => {
    const tecla = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
      const k = e.key.toLowerCase();
      if (k === 'k') { e.preventDefault(); setBusca(b => !b); }
      else if (k === 's') { e.preventDefault(); void atalhos.current.salvar(e.shiftKey && plataforma.desktop); }
      else if (k === 'o') { e.preventDefault(); void atalhos.current.abrir(); }
    };
    window.addEventListener('keydown', tecla);
    return () => window.removeEventListener('keydown', tecla);
  }, []);
  // título da janela com o nome do arquivo e "*" quando há alteração não salva
  const nomeDoc = doc.nome || S.meta?.descricao || 'Projeto sem nome';
  useEffect(() => { plataforma.definirTitulo(tituloJanela(nomeDoc, alterado)); }, [nomeDoc, alterado]);
  // desktop: confirmar antes de fechar com alteração não salva
  const alteradoRef = useRef(alterado); alteradoRef.current = alterado;
  useEffect(() => plataforma.aoPedirFechar(async () => !alteradoRef.current
    || plataforma.confirmar('Há alterações não salvas neste projeto. Fechar sem salvar?', 'HXF Alvenaria', 'Fechar sem salvar', 'Cancelar')), []);
  // desktop: cópia de segurança do projeto em edição, 5 s depois da última mudança
  useEffect(() => {
    if (!plataforma.desktop) return;
    const t = setTimeout(() => { void plataforma.copiaDeSeguranca(JSON.stringify(S)).catch(() => { /* segue sem cópia */ }); }, 5000);
    return () => clearTimeout(t);
  }, [S]);

  /** ir para uma parede (rótulo do alinhamento) em qualquer pavimento */
  const irParede = (rotulo: string) => {
    for (const x of S.floors) { const l = A.pag[x.id]?.lines.find(m => m.label === rotulo || m.names.includes(rotulo)); if (l) { setFundacao(false); setPav(x.id); setSel({tipo: 'parede', id: l.ids[0]!}); setPagina('trabalho'); setVista('planta'); setEtapa('lancamento'); return; } }
  };
  const propsPagina = {A, S, trocar: ed.trocar, aoParede: irParede, irPara: (d: string) => {
    if (d === 'premissas') setPagina('premissas');
    else if (d === 'nivel-fundacao') { setPagina('trabalho'); irPara('fundacao'); }
    else if (d === 'alvenaria' || d === 'concreto' || d === 'fundacoes' || d === 'entregaveis') { setPagina(d); setEtapa(d); }
  }};
  /** itens do Ctrl K: etapas, vistas, ferramentas, paredes de todos os pavimentos, premissas e arquivo */
  const escolherEtapa = (e: EtapaId) => {
    setEtapa(e);
    if (e === 'alvenaria' || e === 'concreto' || e === 'fundacoes' || e === 'entregaveis') { setPagina(e); return; }
    setPagina('trabalho');
    if (e === 'paginacao') { setFundacao(false); setVista('fiadas'); }
    else if (e === 'lancamento') { if (fundacao) irPara(S.floors[0].id); setVista('planta'); }
    else setPend({aberta: true, filtro: null});
  };
  const comandos = useMemo<ItemComando[]>(() => {
    const out: ItemComando[] = [];
    A.etapas.forEach(e => out.push({id: 'etapa-' + e.id, grupo: 'Etapas', rotulo: e.nome, detalhe: e.resumo, icone: 'ok', executar: () => escolherEtapa(e.id)}));
    ([['planta', 'Planta', '1'], ['fiadas', 'Fiadas', '2'], ['3d', 'Vista 3D', '3'], ['elevacao', 'Elevação', '4']] as const).forEach(([v, r, t]) =>
      out.push({id: 'vista-' + v, grupo: 'Vistas', rotulo: r, atalho: t, icone: v, executar: () => { setPagina('trabalho'); setVista(v); }}));
    FERRAMENTAS.filter(x => x.id !== 'selecionar').forEach(x => out.push({id: 'ferr-' + x.id, grupo: 'Ferramentas', rotulo: `${x.rotulo}${x.grupo ? ` (${x.grupo.toLowerCase()})` : ''}`, atalho: x.tecla, icone: x.id, chaves: x.dica,
      executar: () => { setPagina('trabalho'); if (fundacao) irPara(S.floors[0].id); setFerramenta(x.id); }}));
    for (const x of S.floors) for (const l of A.pag[x.id]?.lines ?? [])
      out.push({id: `par-${x.id}-${l.key}`, grupo: 'Paredes', rotulo: `Parede ${l.label}${l.kind === 'vedacao' ? ' (vedação)' : ''}`, detalhe: `${x.name} · ${fmt(l.L)} cm`, icone: l.kind === 'vedacao' ? 'vedacao' : 'parede', chaves: l.names.join(' '),
        executar: () => { setFundacao(false); setPav(x.id); setSel({tipo: 'parede', id: l.ids[0]!}); setPagina('trabalho'); setVista('planta'); }});
    for (const p of visiveis(S)) out.push({id: 'prem-' + p.id, grupo: 'Premissas', rotulo: p.rotulo, detalhe: GRUPOS.find(g => g.id === p.grupo)?.nome, icone: 'menu', chaves: `${p.norma ?? ''} ${p.ajuda ?? ''}`,
      executar: () => { setBuscaPremissa(p.rotulo); setPagina('premissas'); }});
    out.push({id: 'cmd-pend', grupo: 'Comandos', rotulo: 'Abrir pendências', detalhe: `${A.pendencias.length}`, icone: 'menu', executar: () => setPend({aberta: true, filtro: null})});
    out.push({id: 'cmd-salvar', grupo: 'Comandos', rotulo: 'Salvar', atalho: 'Ctrl S', icone: 'arquivo', executar: () => { void salvar(); }});
    out.push({id: 'cmd-abrir', grupo: 'Comandos', rotulo: 'Abrir projeto', atalho: 'Ctrl O', icone: 'arquivo', executar: () => { void abrir(); }});
    out.push({id: 'cmd-novo', grupo: 'Comandos', rotulo: 'Novo projeto (assistente)', icone: 'arquivo', executar: () => { void podeDescartar().then(ok => { if (ok) setAssistente(true); }); }});
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [A, S, fundacao]);
  const linhaE = vista === 'elevacao' ? (R.lines.find(l => sel?.tipo === 'parede' && l.ids.includes(sel.id)) ?? R.lines.find(l => l.key === linhaElev) ?? R.lines[0] ?? null) : null;
  const nPend = A.pendencias.length, nPav = S.floors.reduce((a: number, x: any) => a + (x.repeat || 1), 0);
  const dica = listaFerr.find(x => x.id === ferramenta) ?? listaFerr[0]!;
  const cursor = planta.previa.cursor;
  // com o comprimento sendo digitado, a prévia do trecho já mostra o tamanho digitado
  const previaPlanta = useMemo(() => {
    const v = compTxt == null ? NaN : Number(compTxt.trim().replace(',', '.')), sg = planta.previa.segmento;
    return sg && planta.aceitaComprimento && v > 0 ? {...planta.previa, segmento: {...sg, b: pontoPeloComprimento(sg.a, sg.b, v)}} : planta.previa;
  }, [planta.previa, planta.aceitaComprimento, compTxt]);
  return (
    <Tooltip.Provider delayDuration={300}>
    <div className="app">
      {atualizacao && (
        <div className="aviso-interface" role="status" style={iface.nova ? {bottom: 124} : undefined}>
          <span>Versão <b>{atualizacao.versao}</b> do programa disponível (instalada: {atualizacao.atual}).</span>
          {instalando === false
            ? <button type="button" className="bt-principal" onClick={() => { void (async () => {
                if (!(await plataforma.confirmar(`Instalar a versão ${atualizacao.versao} e reiniciar o programa? O projeto em edição volta aberto, com as alterações que não foram salvas.`, 'HXF Alvenaria', 'Instalar e reiniciar', 'Depois'))) return;
                guardarRecarga(doc, alterado); setInstalando(null);
                try { await atualizacao.instalar(f => setInstalando(f)); }
                catch (e) { setInstalando(false); setErro('Não foi possível instalar a atualização: ' + (e as Error).message); }
              })(); }}>Instalar e reiniciar</button>
            : <span>{instalando == null ? 'Baixando…' : `Baixando ${Math.round(instalando * 100)} %…`}</span>}
        </div>
      )}
      {iface.nova && (
        <div className="aviso-interface" role="status">
          <span>Interface nova disponível na pasta (<b>{iface.nova}</b>).</span>
          <button type="button" className="bt-principal" onClick={() => recarregarInterface(doc, alterado)}>Recarregar</button>
        </div>
      )}
      <Cabecalho nome={S.meta?.descricao || 'Projeto sem nome'} detalhe={`família ${S.config.family} · ${nPav} pavimento(s) · cálculo ${CALC_VERSION}${iface.info?.origem === 'pasta' ? ' · interface da pasta' : ''}${calculando ? ' · calculando…' : ''}`}
        alterado={alterado} aoAbrir={() => { void abrir(); }}
        aoSalvarComo={plataforma.desktop ? () => { void salvar(true); } : undefined}
        recentes={plataforma.desktop ? recentes : undefined} aoRecente={c => { void abrirRecente(c); }}
        aoPremissas={() => { setBuscaPremissa(''); setPagina(x => x === 'premissas' ? 'trabalho' : 'premissas'); }} premissas={pagina === 'premissas'} aoBuscar={() => setBusca(true)}
        aoExemplo={k => k === 'assistente' ? void podeDescartar().then(ok => { if (ok) setAssistente(true); }) : void abrirModelo(k === 'vazio' ? {config: S.config, floors: [{id: 'F1', name: 'Térreo', repeat: 1}], meta: {descricao: 'Projeto novo'}} : EXEMPLOS[k])} aoSalvar={() => { void salvar(); }} />
      {/* em Premissas nenhuma etapa fica marcada (antes ficava a última escolhida) */}
      <BarraEtapas etapas={A.etapas} atual={pagina === 'premissas' ? null : etapa} aoEscolher={escolherEtapa} />
      {pagina === 'premissas' ? <Premissas key={buscaPremissa} S={S} trocar={ed.trocar} buscaInicial={buscaPremissa} aoFechar={() => setPagina('trabalho')} />
      : pagina !== 'trabalho' ? (
        <main className="pagina-resultado" aria-label={`Resultado: ${pagina}`}>
          {pagina === 'alvenaria' ? <PaginaAlvenaria {...propsPagina} /> : pagina === 'concreto' ? <PaginaConcreto {...propsPagina} />
            : pagina === 'fundacoes' ? <PaginaFundacoes {...propsPagina} /> : <Entregaveis A={A} S={S} calculando={calculando} trocar={ed.trocar} aoPendencias={() => setPend({aberta: true, filtro: null})} />}
        </main>
      ) :
      <div className="corpo">
        <Ferramentas lista={listaFerr} ativa={ferramenta} aoEscolher={setFerramenta} podeDesfazer={ed.podeDesfazer} podeRefazer={ed.podeRefazer}
          quadrante={emFundacao ? undefined : {ativo: quadrante.ativo, aoAlternar: alternarQuadrante}}
          aoDesfazer={ed.desfazer} aoRefazer={ed.refazer} />
        <section className="palco" aria-label="Desenho">
          {(erro || A.calculoBloqueado) && <div className="aviso-escopo" role="status">{erro ?? A.calculoBloqueado}</div>}
          <div className="barra-vista">
            <SeletorVista vista={vista} aoMudar={v => { setVista(v); if (v !== 'planta') { setFerramenta('selecionar'); if (fundacao) { setFundacao(false); setSel(null); } } }} />
            {vista !== '3d' && <SeletorNivel pavs={S.floors} ativo={f.id} fundacao={emFundacao} comFundacao={vista === 'planta'} aoMudar={irPara}
              niveis={f.niveis} nivel={nivel?.id ?? null} aoNivel={id => { setNivelId(id); setSel(null); planta.cancelar(); }} />}
            {vista === 'planta' && (ferramenta === 'porta' || ferramenta === 'janela') && !emFundacao && (
              <BarraAbertura tipo={ferramenta} C={C} valor={medAb[ferramenta]} aoMudar={m => setMedAb(x => ({...x, [ferramenta]: m}))}
                aoMedir={() => planta.medindoLargura ? planta.cancelar() : planta.medirLargura()} medindo={planta.medindoLargura} />
            )}
            {vista === 'planta' && quadrante.ativo && (ferramenta === 'parede' || ferramenta === 'vedacao') && !emFundacao && (
              <div className="campos-quadrante" role="group" aria-label="Deslocamento do quadrante">
                <span>Quadrante · deslocamento até o eixo</span>
                {(['dx', 'dy'] as const).map(k => (
                  <label key={k} className="campo" style={{flexDirection: 'row', alignItems: 'center', gap: 6}}><span>{k}</span>
                    {/* texto com vírgula decimal (pt-BR); valor inválido não é aplicado */}
                    <input type="text" inputMode="decimal" aria-label={`Deslocamento ${k} (cm)`} defaultValue={String(quadrante[k]).replace('.', ',')} style={{width: 72}}
                      onChange={e => { const v = Number(e.target.value.trim().replace(',', '.')); if (e.target.value.trim() !== '' && Number.isFinite(v) && v >= 0 && v <= 100) setQuadrante(q => ({...q, [k]: v})); }} /><span>cm</span></label>
                ))}
              </div>
            )}
            {vista === 'planta' && compTxt !== null && planta.aceitaComprimento && (
              <div className="campos-quadrante" role="group" aria-label="Comprimento do trecho">
                <label className="campo" style={{flexDirection: 'row', alignItems: 'center', gap: 6}}><span>Comprimento</span>
                  <input type="text" inputMode="decimal" aria-label="Comprimento (cm)" autoFocus value={compTxt} style={{width: 90}}
                    onFocus={e => { const el = e.target; el.setSelectionRange(el.value.length, el.value.length); }}
                    onChange={e => setCompTxt(e.target.value)} onBlur={() => setCompTxt(null)}
                    onKeyDown={e => {
                      if (e.key === 'Enter') { const v = Number(compTxt.trim().replace(',', '.')); if (Number.isFinite(v) && v > 0) planta.digitarComprimento(v); setCompTxt(null); }
                      else if (e.key === 'Escape') { e.stopPropagation(); setCompTxt(null); }
                    }} /><span>cm · Enter</span></label>
              </div>
            )}
            {vista === 'planta' && (
              <label className="check" style={{fontSize: 14, minHeight: 36, marginLeft: 'auto'}} title="Liga e desliga o encaixe na malha (F9)">
                <input type="checkbox" checked={malhaAtiva} onChange={e => setMalhaAtiva(e.target.checked)} />Malha {fmt(C.grid || 15)} cm <kbd style={{fontSize: 11, opacity: .6}}>F9</kbd></label>
            )}
            {vista === 'planta' && (f as any).base && (
              <label className="check" style={{fontSize: 14, minHeight: 36}}><input type="checkbox" checked={(f as any).base.visivel} onChange={e => { const v = e.target.checked; ed.editar(f.id, g => { (g as any).base.visivel = v; }); }} />Planta base</label>
            )}
            {vista === 'elevacao' && R.lines.length > 0 && (
              <div style={{display: 'flex', alignItems: 'center', gap: 10, marginLeft: 'auto'}}>
                <label className="campo" style={{flexDirection: 'row', alignItems: 'center', gap: 8}}><span>Parede</span>
                  <select value={linhaE?.key ?? ''} onChange={e => { setLinhaElev(e.target.value); const l = R.lines.find(x => x.key === e.target.value); setSel(l ? {tipo: 'parede', id: l.ids[0]!} : null); }}>
                    {R.lines.map(l => <option key={l.key} value={l.key}>{l.label}{l.kind === 'vedacao' ? ' (ved.)' : ''}</option>)}
                  </select></label>
                <label className="check" style={{fontSize: 14, minHeight: 36}}><input type="checkbox" checked={medidas} onChange={e => setMedidas(e.target.checked)} />Tipo e medida nos blocos</label>
              </div>
            )}
            {vista === 'fiadas' && (
              <div style={{display: 'flex', alignItems: 'center', gap: 10, marginLeft: 'auto'}}>
                <span><strong className="num" style={{fontSize: 17, color: 'var(--verde)'}}>Fiada {fiada} de {R.maxC}</strong> <span style={{fontSize: 13, color: 'var(--texto-2)'}}>· {fmt((fiada - 1) * R.ch)} a {fmt((fiada - 1) * R.ch + R.ch)} cm · {(fiada - 1) % 2 === (S.config.flip ? 1 : 0) ? 'horizontais' : 'verticais'} passam nos encontros</span></span>
                <label className="check" style={{fontSize: 14, minHeight: 36}}><input type="checkbox" checked={medidas} onChange={e => setMedidas(e.target.checked)} />Tipo e medida nos blocos</label>
                <button type="button" className="bt-secundario" aria-label="Fiada de baixo" onClick={() => setFiada(k => Math.max(1, k - 1))}>↓</button>
                <button type="button" className="bt-secundario" aria-label="Fiada de cima" onClick={() => setFiada(k => Math.min(R.maxC, k + 1))}>↑</button>
              </div>
            )}
          </div>
          <div className="desenho">
            {vista === 'elevacao'
              ? (linhaE ? <Elevacao l={linhaE} ch={R.ch} bh={S.config.bh} medidas={medidas} /> : <p className="vazio" style={{padding: 20}}>Lance paredes para ver as elevações.</p>)
              : vista === '3d'
              ? <Vista3D pavs={pavs3D} C={S.config} fund={fund3D} op={op} selecionado={sel3D} aoSelecionar={selecionar3D} />
              : <Planta R={R} pav={planta.pavArrasto ?? f} pavBaixo={pavBaixo} C={C} sel={sel} fiada={vista === 'fiadas' ? fiada : undefined} medidas={medidas}
                  previa={previaPlanta} interacao={planta.interacao} chave={`${f.id}:${aberturas}`} arrastando={!!planta.pavArrasto}
                  fundacao={emFundacao ? {els: planta.fundArrasto ?? planta.els, K: A.fund, Fp: S.fund} : null} nivel={nivel?.id ?? null} />}
          </div>
          <div className="rodape">
            {planta.aviso ? <span style={{color: 'var(--vermelho)', fontWeight: 700}} role="status">{planta.aviso}</span>
              : vista === 'fiadas' || vista === 'elevacao' ? <Legenda />
              : vista === 'planta' ? <span>{nivel ? <b style={{color: 'var(--vermelho)'}}>Lançando em {nivel.name} (+{fmt(nivel.z)} cm) · </b> : null}{planta.etapaQuadrante ?? dica.dica}{planta.aceitaComprimento ? ' Ou digite o comprimento (cm) e Enter: o trecho segue na direção do cursor.' : ''}</span>
              : <span>Arraste para girar · roda do mouse: zoom · clique numa parede ou elemento para editar</span>}
            {cursor && vista === 'planta' && <span className="num" style={{color: 'var(--texto)'}}>x {fmt(cursor.x)} · y {fmt(cursor.y)} cm</span>}
            <button type="button" className={`bt-pend ${nPend ? (A.pendencias.some(p => p.gravidade === 'bloqueia') ? 'bloqueia' : '') : 'zero'}`} onClick={() => setPend({aberta: true, filtro: null})}>{nPend ? `${nPend} ${nPend === 1 ? 'pendência' : 'pendências'}` : 'Sem pendências'}</button>
          </div>
        </section>
        <div className="moldura-lateral">
        {vista === 'fiadas' && !sel ? <ListaFiadas R={R} fiada={fiada} aoEscolher={setFiada} />
          : vista === '3d' && !sel ? <PainelOpcoes3D op={op} aoMudar={o => setOp(x => ({...x, ...o}))} nFiadas={Math.max(...Object.values(A.pag).map(r => r.maxC)) * nPav} />
          : emFundacao || (vista === '3d' && sel && ehFundacao(sel.tipo)) ? <PainelFundacao sel={sel} A={A} S={S} setSel={setSel} editarFund={ed.editarFund} trocar={ed.trocar} aoSair={() => irPara(S.floors[0].id)} rotuloVoltar={vista === '3d' ? 'Opções do 3D' : undefined} />
          : <Propriedades sel={sel} A={A} S={S} pav={f} R={R} C={C} setSel={setSel} editar={ed.editar} trocar={ed.trocar} aoPavimento={id => { setPav(id); setSel(null); setNivelId(null); }} aoFundacao={() => irPara('fundacao')}
              nivel={nivel?.id ?? null} aoNivel={id => { setNivelId(id); setSel(null); planta.cancelar(); }}
              aoFechar={vista === '3d' || vista === 'fiadas' ? () => setSel(null) : undefined} rotuloFechar={vista === '3d' ? 'Opções do 3D' : 'Lista de fiadas'} />}
        </div>
      </div>}
      {assistente && <Assistente aoFechar={() => setAssistente(false)} aoCriar={N => { carregar(N); setAssistente(false); setPagina('trabalho'); setFundacao(false); setVista('planta'); }} />}
      {pend.aberta && <Pendencias lista={A.pendencias} filtro={pend.filtro} aoFechar={() => setPend({aberta: false, filtro: null})}
        aoIrPara={p => { irParede(p); setFerramenta('selecionar'); setPend({aberta: false, filtro: null}); }}
        aoAcao={p => {
          setPend({aberta: false, filtro: null});
          if (p.id === 'fund-vazia' || p.id === 'fund-livre') { setPagina('trabalho'); setEtapa('fundacoes'); irPara('fundacao'); }
          else escolherEtapa(p.etapa);
        }} />}
      <Comandos aberto={busca} aoMudar={setBusca} itens={comandos} />
    </div>
    </Tooltip.Provider>
  );
}
