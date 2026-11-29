/**
 * Ferramentas de lançamento e edição na planta: o que cada clique e cada arrasto faz, no pavimento (com ou sem
 * nível intermediário ativo) e no nível Fundação. As contas (encaixe, modulação, deslocamento de paredes)
 * ficam no core; aqui só se decide qual chamar.
 */
/* eslint-disable @typescript-eslint/no-explicit-any */
import {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {
  encaixar, referenciasDeEncaixe, ortogonal, paredeEm, posicaoNaParede, horizontal, comprimento,
  novaParede, novaViga, novaLaje, novaEscada, novoPontoGraute, novoPilar, inicioModulado, aberturaPelaPonta, pontoDaParede, ambienteEm, novaBarra,
  moverParede, moverPonta, moverPontaViga, moverCanto, transladar, modulo,
  novoBloco, novaSapata, novaBaldrame, novoRadier, moverFundacao, moverAlcaFundacao, LISTA_FUND,
  type PavimentoL, type TipoElemento, type TipoFundacao, type Ponto, type TipoEncaixe, type ConfigLancamento, type ParedeL,
  type NivelL, type ElementosFundacao, pontosDaBase, pontoNoQuadrante, type MedidasAbertura,
  pontosDeMedida, encaixarMedida, larguraMedida, pontoPeloComprimento
} from '@hxf/core';
import type {Interacao, PontoDesenho} from '../vistas/Desenho2D';

export type FerramentaId = 'selecionar' | 'parede' | 'vedacao' | 'porta' | 'janela' | 'laje' | 'barra' | 'viga' | 'escada' | 'pilar' | 'graute'
  | 'bloco' | 'sapata' | 'baldrame' | 'radier' | 'medir';
export interface Ferramenta { id: FerramentaId; rotulo: string; tecla: string; grupo: string; dica: string; }
/** medição (pedido do dono, 28/11/2026): só consulta, não grava nada no projeto */
const MEDIR: Ferramenta = {id: 'medir', rotulo: 'Medir', tecla: 'M', grupo: 'Consulta', dica: 'Medir: clique em dois pontos (prende nos cantos das paredes, aberturas, lajes, pilares e na planta base). Só mostra a medida; não grava cota no projeto.'};
const SELECIONAR: Ferramenta = {id: 'selecionar', rotulo: 'Selecionar', tecla: 'V', grupo: '', dica: 'Clique num elemento para ver e editar. Com ele selecionado, arraste o corpo ou as alças laranja.'};
export const FERRAMENTAS: Ferramenta[] = [
  SELECIONAR,
  {id: 'parede', rotulo: 'Estrutural', tecla: 'W', grupo: 'Paredes', dica: 'Parede estrutural: clique no início e no fim; as paredes seguintes continuam do último ponto. Esc ou botão direito encerra.'},
  {id: 'vedacao', rotulo: 'Vedação', tecla: 'Q', grupo: 'Paredes', dica: 'Parede de vedação: clique no início e no fim; continua do último ponto. Esc ou botão direito encerra.'},
  {id: 'porta', rotulo: 'Porta', tecla: 'D', grupo: 'Paredes', dica: 'Porta: clique numa ponta do vão sobre a parede e depois no lado em que ele segue. Largura e altura na barra acima do desenho.'},
  {id: 'janela', rotulo: 'Janela', tecla: 'J', grupo: 'Paredes', dica: 'Janela: clique numa ponta do vão sobre a parede e depois no lado em que ele segue. Largura, altura e peitoril na barra acima do desenho.'},
  {id: 'laje', rotulo: 'Laje', tecla: 'L', grupo: 'Concreto', dica: 'Laje: clique dentro do ambiente; o contorno sai dos eixos das paredes estruturais, vigas e barras. Fora de um ambiente fechado, clique em dois cantos opostos. Esc encerra.'},
  {id: 'barra', rotulo: 'Barra', tecla: 'X', grupo: 'Concreto', dica: 'Barra: limite de ambiente sem parede (borda de laje em balanço, divisão de ambiente em L). Clique no início e no fim; continua do último ponto. Esc encerra.'},
  {id: 'viga', rotulo: 'Viga', tecla: 'B', grupo: 'Concreto', dica: 'Viga aérea: clique no início e no fim, sobre o eixo das paredes de apoio.'},
  {id: 'escada', rotulo: 'Escada', tecla: 'E', grupo: 'Concreto', dica: 'Escada: clique em dois cantos opostos. Sobe no sentido do lado maior; o sentido e os níveis mudam no painel.'},
  {id: 'pilar', rotulo: 'Pilar', tecla: 'P', grupo: 'Concreto', dica: 'Pilar: clique num encontro ou sobre uma parede. Só interrompe a alvenaria; não é dimensionado.'},
  {id: 'graute', rotulo: 'Ponto', tecla: 'G', grupo: 'Graute', dica: 'Ponto de graute: clique sobre a parede. Fica num múltiplo do módulo, com a barra padrão.'},
  MEDIR
];
/** no nível Fundação a barra troca de ferramentas (como no Eberick/TQS) */
export const FERRAMENTAS_FUND: Ferramenta[] = [
  {...SELECIONAR, dica: 'Fundação: clique num elemento para ver o cálculo e editar. As paredes do primeiro pavimento aparecem como referência.'},
  {id: 'bloco', rotulo: 'Bloco', tecla: 'K', grupo: 'Fundação', dica: 'Bloco sobre estacas: clique no ponto (prende nos encontros e nas pontas das paredes). Usa o tipo de estaca padrão do cadastro.'},
  {id: 'sapata', rotulo: 'Sapata', tecla: 'S', grupo: 'Fundação', dica: 'Sapata isolada: clique no ponto. Lado e altura saem do cálculo, pela carga e pela tensão admissível do solo.'},
  {id: 'baldrame', rotulo: 'Baldrame', tecla: 'B', grupo: 'Fundação', dica: 'Viga baldrame: clique no início e no fim, sobre os blocos ou sapatas; continua do último ponto. Esc encerra.'},
  {id: 'radier', rotulo: 'Radier', tecla: 'R', grupo: 'Fundação', dica: 'Radier: clique em dois cantos opostos (contorno do concreto, já com o balanço além das paredes).'},
  MEDIR
];

export type TipoSel = TipoElemento | TipoFundacao;
export interface Sel { tipo: TipoSel; id: string; }
export const ehFundacao = (t: TipoSel): t is TipoFundacao => t === 'bloco' || t === 'sapata' || t === 'baldrame' || t === 'radier';
type Alca = 'corpo' | 'p1' | 'p2' | 'c0' | 'c1' | 'c2' | 'c3';

/** o que aparece por cima do desenho enquanto se lança ou arrasta */
export interface Previa {
  cursor: (Ponto & {tipo: TipoEncaixe}) | null;
  /** segmento em andamento (parede, vedação, viga ou baldrame) */
  segmento: {a: Ponto; b: Ponto; t: number; tipo: FerramentaId} | null;
  /** retângulo em andamento (laje, escada ou radier) */
  retangulo: {a: Ponto; b: Ponto; tipo: FerramentaId} | null;
  /** ambiente não retangular sob o cursor: as lajes retangulares em que ele será dividido */
  partes?: {x1: number; y1: number; x2: number; y2: number}[] | null;
  /** parede sob o cursor e o elemento que entraria nela (abertura, graute, pilar, bloco ou sapata) */
  alvo: {parede: ParedeL | null; abertura?: any; graute?: any; pilar?: any; ponto?: Ponto; /** ponta de abertura sob o cursor (antes do 1º clique) */ ponta?: Ponto} | null;
  /** lançamento por quadrante: referência clicada e o ponto que sai dela no quadrante do cursor */
  quadrante?: {r: Ponto; q: Ponto} | null;
  /** medição em andamento ou feita (ferramenta Medir) ou largura de abertura medida na planta */
  medida?: {a: Ponto; b: Ponto; largura?: boolean} | null;
}
const SEM_PREVIA: Previa = {cursor: null, segmento: null, retangulo: null, alvo: null, quadrante: null};

/** lançamento de paredes por quadrante: ligado/desligado e deslocamento da referência ao eixo */
export interface ModoQuadrante { ativo: boolean; dx: number; dy: number; }
/** padrão do dono (12/11/2026): a planta de arquitetura costuma ter paredes de 15 cm → 7,5 × 7,5 */
export const QUADRANTE_PADRAO: ModoQuadrante = {ativo: false, dx: 7.5, dy: 7.5};
/** medidas das aberturas escolhidas antes do lançamento (vazio = padrão modulado) */
export interface MedidasAberturas { porta: MedidasAbertura; janela: MedidasAbertura; }
export const MEDIDAS_PADRAO: MedidasAberturas = {porta: {}, janela: {}};

let contador = 0;
export const novoId = (): string => Date.now().toString(36).slice(-5) + (++contador).toString(36) + Math.random().toString(36).slice(2, 5);
const TOL_PX = 10;
const fmtCm = (v: number) => `${String(Math.round(v * 100) / 100).replace('.', ',')} cm`;
const vaziosFund = (): ElementosFundacao => ({blocos: [], sapatas: [], baldrames: [], radiers: []});

interface Args {
  S: any; pav: PavimentoL; pavBaixo: PavimentoL | null; C: ConfigLancamento;
  /** nível Fundação ativo (o pavimento é o primeiro, só como referência) */
  fundacao: boolean;
  /** nível intermediário ativo: o que for lançado fica nele */
  nivel: NivelL | null;
  editar: (pav: string, fn: (f: PavimentoL) => void) => void;
  editarFund: (fn: (els: ElementosFundacao, fund: any) => void) => void;
  ferramenta: FerramentaId; setFerramenta: (f: FerramentaId) => void;
  sel: Sel | null; setSel: (s: Sel | null) => void;
  /** paredes por quadrante (opcional; desligado = clique direto no eixo) */
  quadrante?: ModoQuadrante;
  /** medidas das portas e janelas a lançar */
  medidas?: MedidasAberturas;
  /** largura da porta ou janela medida na planta (dois cliques) */
  aoLargura?: (w: number) => void;
  /** encaixe na malha da família ligado (padrão) ou desligado (ponto livre a 0,1 cm) */
  malhaAtiva?: boolean;
}

export function usePlanta({S, pav, pavBaixo, C, fundacao, nivel, editar, editarFund, ferramenta, setFerramenta, sel, setSel, quadrante = QUADRANTE_PADRAO, medidas = MEDIDAS_PADRAO, aoLargura, malhaAtiva = true}: Args) {
  const [inicio, setInicio] = useState<Ponto | null>(null);
  /** referência já clicada (quadrante): o próximo clique escolhe o quadrante */
  const [refQ, setRefQ] = useState<Ponto | null>(null);
  /** abertura pela ponta: parede e ponta já clicadas; o próximo clique dá o sentido */
  const [pontaAb, setPontaAb] = useState<{wallId: string; a: number} | null>(null);
  /** ferramenta Medir: primeiro ponto e, depois do segundo clique, a medida fixa até o próximo clique */
  const [med, setMed] = useState<{a: Ponto; b: Ponto | null} | null>(null);
  /** largura da abertura medida na planta: null = fora do modo; {a: null} = esperando o primeiro ponto */
  const [largura, setLargura] = useState<{a: Ponto | null} | null>(null);
  useEffect(() => { setPontaAb(null); setMed(null); setLargura(null); }, [ferramenta, pav.id]);
  const porQuadrante = quadrante.ativo && (ferramenta === 'parede' || ferramenta === 'vedacao') && !fundacao;
  const [previa, setPrevia] = useState<Previa>(SEM_PREVIA);
  const [pavArrasto, setPavArrasto] = useState<PavimentoL | null>(null);
  const [fundArrasto, setFundArrasto] = useState<ElementosFundacao | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const arrasto = useRef<{sel: Sel; alca: Alca; p0: Ponto; op: ((f: any) => void) | null} | null>(null);
  const malha = malhaAtiva ? C.grid || 5 : 0;
  /** último ponto do cursor (para a direção do comprimento digitado) */
  const ultimo = useRef<Ponto | null>(null);
  const els: ElementosFundacao = useMemo(() => ({...vaziosFund(), ...(S.fund?.els ?? {})}), [S]);

  // vértices e cruzamentos de linhas da planta base (DXF) entram como pontas para o encaixe
  const base = (pav as any).base;
  const vBase = useMemo(() => (base ? pontosDaBase(base) : []), [base]);
  const comBase = useCallback((r: ReturnType<typeof referenciasDeEncaixe>) => ({...r, pontos: [...r.pontos, ...vBase]}), [vBase]);
  const refs = useMemo(() => comBase(referenciasDeEncaixe([...pav.walls, ...pav.beams, ...(fundacao ? els.baldrames : []), ...(pavBaixo?.walls ?? [])])), [pav, pavBaixo, fundacao, els, comBase]);
  const refsSem = useCallback((id: string) => comBase(referenciasDeEncaixe([...pav.walls.filter(w => w.id !== id), ...pav.beams.filter(b => b.id !== id), ...(fundacao ? els.baldrames.filter(b => b.id !== id) : []), ...(pavBaixo?.walls ?? [])])), [pav, pavBaixo, fundacao, els, comBase]);
  const prender = useCallback((p: PontoDesenho, r = refs) => encaixar(p, r, TOL_PX / p.s, malha), [refs, malha]);
  // medição: cantos dos elementos do pavimento e vértices da planta base, sem malha
  const ptsMedida = useMemo(() => [...pontosDeMedida(pav, C), ...vBase], [pav, C, vBase]);
  const prenderMedida = useCallback((p: PontoDesenho) => { const q = encaixarMedida(p, ptsMedida, TOL_PX / p.s); return {x: q.x, y: q.y, tipo: (q.preso ? 'ponta' : 'malha') as TipoEncaixe}; }, [ptsMedida]);
  const medindo = ferramenta === 'medir' || !!largura;
  /**
   * ponta do vão ao longo da parede: com a malha desligada, presa nos vértices da planta base e nos cantos dos
   * elementos (e a abertura fica ali); com a malha ligada, onde clicou (aberturaPelaPonta leva à junta)
   */
  const pontaDoVao = (w: ParedeL, p: PontoDesenho) => {
    if (malhaAtiva) return posicaoNaParede(w, p);
    const q = encaixarMedida(p, ptsMedida, TOL_PX / p.s);
    return Math.round(posicaoNaParede(w, q) * 10) / 10;
  };

  const cancelar = useCallback(() => { setInicio(null); setRefQ(null); setPontaAb(null); setMed(null); setLargura(null); setPrevia(p => ({...SEM_PREVIA, cursor: p.cursor})); }, []);
  const passo = (v: number) => malha > 0 ? Math.round(v / malha) * malha : Math.round(v * 10) / 10;

  /** operação de arrasto de um elemento de fundação */
  const operacaoFund = useCallback((s: Sel, alca: Alca, p0: Ponto, p: PontoDesenho): ((e: ElementosFundacao) => void) | null => {
    const t = s.tipo as TipoFundacao;
    if (t === 'bloco' || t === 'sapata') {
      const o = (t === 'bloco' ? els.blocos : els.sapatas).find(x => x.id === s.id); if (!o) return null;
      const q = prender({...p, x: p.x - (p0.x - o.x), y: p.y - (p0.y - o.y)}), dx = q.x - o.x, dy = q.y - o.y;
      return dx || dy ? e => { moverFundacao(e, t, s.id, dx, dy); } : null;
    }
    if (alca === 'corpo') { const dx = passo(p.x - p0.x), dy = passo(p.y - p0.y); return dx || dy ? e => { moverFundacao(e, t, s.id, dx, dy); } : null; }
    const q = prender(p, refsSem(s.id)), k = +alca.slice(1) as 0 | 1 | 2 | 3;
    return e => { moverAlcaFundacao(e, t, s.id, k, q); };
  }, [els, prender, refsSem]);

  /** operação de arrasto para a posição `p` (aplicada à prévia e, ao soltar, ao projeto) */
  const operacao = useCallback((s: Sel, alca: Alca, p0: Ponto, p: PontoDesenho): ((f: PavimentoL) => void) | null => {
    const M = modulo(C);
    if (s.tipo === 'parede') {
      const w = pav.walls.find(x => x.id === s.id); if (!w) return null;
      const hz = horizontal(w);
      if (alca === 'corpo') {
        // o eixo vai junto com o cursor, preso a alinhamentos e à malha
        const q = encaixar({x: p.x - (p0.x - w.x1), y: p.y - (p0.y - w.y1)}, refsSem(w.id), TOL_PX / p.s, malha);
        const d = hz ? q.y - w.y1 : q.x - w.x1;
        return d ? f => { moverParede(f, w.id, d); } : null;
      }
      const q = prender(p, refsSem(w.id)), v = hz ? q.x : q.y;
      return f => { moverPonta(f, w.id, alca === 'p1' ? 1 : 2, v); };
    }
    if (s.tipo === 'abertura' || s.tipo === 'graute') {
      const o: any = (s.tipo === 'abertura' ? pav.openings : pav.grout).find(x => x.id === s.id);
      const w = o && pav.walls.find(x => x.id === o.wallId); if (!w) return null;
      const a = posicaoNaParede(w, p) - posicaoNaParede(w, p0);
      if (s.tipo === 'abertura') { const pos = inicioModulado(C, w, o.w, o.pos + o.w / 2 + a); return f => { const x = f.openings.find(k => k.id === o.id); if (x) x.pos = pos; }; }
      const pos = o.type === 'ponto' ? novoPontoGraute(C, w, o.pos + a, '').pos : Math.max(0, Math.min(comprimento(w) - (o.len ?? 0), Math.round((o.pos + a) / M) * M));
      return f => { const x = f.grout.find(k => k.id === o.id); if (x) x.pos = pos; };
    }
    if (s.tipo === 'pilar') {
      const pl = pav.pillars.find(x => x.id === s.id); if (!pl) return null;
      const q = prender({...p, x: p.x - (p0.x - pl.x), y: p.y - (p0.y - pl.y)});
      return f => { const x = f.pillars.find(k => k.id === pl.id); if (x) { x.x = q.x; x.y = q.y; } };
    }
    if (s.tipo === 'barra') {
      if (alca !== 'corpo') return null;
      const dx = passo(p.x - p0.x), dy = passo(p.y - p0.y);
      return dx || dy ? f => { const x = (f.barras ?? []).find(k => k.id === s.id); if (x) transladar(x, dx, dy); } : null;
    }
    if (s.tipo === 'viga' && alca !== 'corpo') { const q = prender(p); return f => { moverPontaViga(f, s.id, alca === 'p1' ? 1 : 2, q); }; }
    const lista = s.tipo === 'viga' ? 'beams' : s.tipo === 'laje' ? 'slabs' : 'stairs';
    if (alca === 'corpo') { const dx = passo(p.x - p0.x), dy = passo(p.y - p0.y); return dx || dy ? f => { const x = (f[lista] as any[]).find(k => k.id === s.id); if (x) transladar(x, dx, dy); } : null; }
    const q = prender(p), canto = +alca.slice(1) as 0 | 1 | 2 | 3;
    return f => { const x = (f[lista] as any[]).find(k => k.id === s.id); if (x) moverCanto(x, canto, q); };
  }, [pav, C, malha, prender, refsSem]);

  const previaDoAlvo = useCallback((p: PontoDesenho): Previa['alvo'] => {
    if (pontaAb && (ferramenta === 'porta' || ferramenta === 'janela')) {
      const wa = pav.walls.find(x => x.id === pontaAb.wallId);
      if (wa) { const a2 = posicaoNaParede(wa, p); return {parede: wa, abertura: aberturaPelaPonta(C, wa, ferramenta, pontaAb.a, a2 >= pontaAb.a ? 1 : -1, medidas[ferramenta], 'previa', malhaAtiva)}; }
    }
    const w = paredeEm(pav.walls, C, p, TOL_PX / p.s);
    if (ferramenta === 'bloco' || ferramenta === 'sapata') return {parede: null, ponto: prender(p)};
    if (ferramenta === 'pilar') { const q = prender(p); return {parede: w, pilar: novoPilar(pav, C, q, paredeEm(pav.walls, C, q, TOL_PX / p.s), 'previa')}; }
    if (!w) return {parede: null};
    const a = posicaoNaParede(w, p);
    if (ferramenta === 'porta' || ferramenta === 'janela') return {parede: w, ponta: pontoDaParede(w, pontaDoVao(w, p))};
    return {parede: w, graute: novoPontoGraute(C, w, a, 'previa')};
  }, [pav, C, ferramenta, prender, pontaAb, medidas, malhaAtiva, ptsMedida]);

  /** trechos (paredes, barras, vigas, baldrames): fecha o trecho do início até `b` (já horizontal ou vertical) */
  const ehTrecho = ferramenta === 'parede' || ferramenta === 'vedacao' || ferramenta === 'viga' || ferramenta === 'barra' || ferramenta === 'baldrame';
  const concluirTrecho = (b: Ponto) => {
    if (!inicio || (b.x === inicio.x && b.y === inicio.y)) return;
    const id = novoId(), a = inicio, fim = {x: b.x, y: b.y}, cur = {...fim, tipo: 'ponta' as TipoEncaixe};
    if (ferramenta === 'baldrame') {
      editarFund(e => { const v = novaBaldrame(e, a, fim, id); if (v) e.baldrames.push(v); });
      setSel({tipo: 'baldrame', id}); setInicio(fim); setPrevia({...SEM_PREVIA, cursor: cur}); return;
    }
    if (ferramenta === 'barra') {
      editar(pav.id, f => { const r = novaBarra(f, a, fim, id, nivel); if (r) (f.barras ??= []).push(r); });
      setSel({tipo: 'barra', id}); setInicio(fim); setPrevia({...SEM_PREVIA, cursor: cur}); return;
    }
    if (ferramenta === 'viga') {
      editar(pav.id, f => { const v = novaViga(f, a, fim, C, id, nivel); if (v) f.beams.push(v); });
      setSel({tipo: 'viga', id}); setInicio(null); setFerramenta('selecionar'); return;
    }
    const tipo = ferramenta === 'vedacao' ? 'vedacao' : 'estrutural';
    editar(pav.id, f => { const w = novaParede(f, a, fim, tipo, id, nivel); if (w) f.walls.push(w); });
    setSel({tipo: 'parede', id}); setInicio(fim); setPrevia({...SEM_PREVIA, cursor: cur});
  };
  /** comprimento digitado (cm): o trecho sai do início na direção do cursor */
  const aceitaComprimento = ehTrecho && !!inicio && !porQuadrante;
  const digitarComprimento = (L: number) => {
    if (!aceitaComprimento || !inicio || !(L > 0)) return;
    concluirTrecho(pontoPeloComprimento(inicio, ultimo.current ?? inicio, Math.round(L * 10) / 10));
  };

  const interacao: Interacao = {
    cursor: ferramenta === 'selecionar' ? 'default' : 'crosshair',
    aoPressionar: (p, alvo) => {
      if (ferramenta !== 'selecionar' || !sel) return false;
      const alca = alvo.closest('[data-alca]')?.getAttribute('data-alca');
      const el = alvo.closest('[data-el]')?.getAttribute('data-el');
      let qual: Alca | null = null;
      if (alca) { const [t, id, q] = alca.split(':'); if (t === sel.tipo && id === sel.id) qual = q as Alca; }
      else if (el === `${sel.tipo}:${sel.id}`) qual = 'corpo';
      if (!qual) return false;
      arrasto.current = {sel, alca: qual, p0: {x: p.x, y: p.y}, op: null};
      return true;
    },
    aoArrastar: p => {
      const a = arrasto.current; if (!a) return;
      if (ehFundacao(a.sel.tipo)) {
        a.op = operacaoFund(a.sel, a.alca, a.p0, p);
        if (!a.op) { setFundArrasto(null); return; }
        const e = JSON.parse(JSON.stringify(els)) as ElementosFundacao; a.op(e); setFundArrasto(e);
        return;
      }
      a.op = operacao(a.sel, a.alca, a.p0, p);
      if (!a.op) { setPavArrasto(null); return; }
      const f = JSON.parse(JSON.stringify(pav)) as PavimentoL; a.op(f); setPavArrasto(f);
    },
    aoSoltar: () => {
      const a = arrasto.current; arrasto.current = null; setPavArrasto(null); setFundArrasto(null);
      if (!a?.op) return;
      if (ehFundacao(a.sel.tipo)) editarFund(a.op); else editar(pav.id, a.op);
    },
    aoPairar: p => {
      ultimo.current = {x: p.x, y: p.y};
      if (medindo) {
        const q = prenderMedida(p), a = largura ? largura.a : med?.a;
        const medida = med?.b && !largura ? {a: med.a, b: med.b} : a ? {a, b: q, largura: !!largura} : null;
        setPrevia({...SEM_PREVIA, cursor: q, medida});
        return;
      }
      if (ferramenta === 'selecionar') { if (previa.cursor) setPrevia(SEM_PREVIA); return; }
      const q = prender(p);
      if (porQuadrante) {
        // 1º clique: referência (presa nos cantos da planta base e nas pontas); 2º: quadrante → ponto deslocado
        if (!refQ) { setPrevia({...SEM_PREVIA, cursor: q, segmento: inicio ? {a: inicio, b: ortogonal(inicio, q), t: C.t, tipo: ferramenta} : null}); return; }
        const pq = pontoNoQuadrante(refQ, p, quadrante.dx, quadrante.dy);
        setPrevia({...SEM_PREVIA, quadrante: {r: refQ, q: pq}, segmento: inicio ? {a: inicio, b: ortogonal(inicio, pq), t: C.t, tipo: ferramenta} : null});
        return;
      }
      if (ferramenta === 'laje' && !inicio) {
        // laje por ambiente: mostra o retângulo do ambiente sob o cursor
        const amb = ambienteEm(pav, p, nivel);
        setPrevia({...SEM_PREVIA, cursor: q, retangulo: 'ret' in amb ? {a: {x: amb.ret.x1, y: amb.ret.y1}, b: {x: amb.ret.x2, y: amb.ret.y2}, tipo: 'laje'} : null,
          partes: 'partes' in amb ? amb.partes : null});
        return;
      }
      if (ferramenta === 'parede' || ferramenta === 'vedacao' || ferramenta === 'viga' || ferramenta === 'baldrame' || ferramenta === 'barra') {
        const t = ferramenta === 'barra' ? 1 : ferramenta === 'baldrame' ? Math.max(10, S.fund?.bB ?? 15) : C.t;
        setPrevia({...SEM_PREVIA, cursor: q, segmento: inicio ? {a: inicio, b: ortogonal(inicio, q), t, tipo: ferramenta} : null});
      } else if (ferramenta === 'laje' || ferramenta === 'escada' || ferramenta === 'radier') {
        setPrevia({...SEM_PREVIA, cursor: q, retangulo: inicio ? {a: inicio, b: q, tipo: ferramenta} : null});
      } else setPrevia({...SEM_PREVIA, cursor: ferramenta === 'pilar' || ferramenta === 'bloco' || ferramenta === 'sapata' ? q : null, alvo: previaDoAlvo(p)});
    },
    aoSair: () => setPrevia(p => ({...p, cursor: null, alvo: null})),
    aoClicar: (p, alvo) => {
      setAviso(null);
      if (largura) {
        // largura da abertura: dois pontos na planta base; vale a maior componente (o vão corre em x ou em y)
        const q = prenderMedida(p);
        if (!largura.a) { setLargura({a: {x: q.x, y: q.y}}); return; }
        const w = larguraMedida(largura.a, q);
        if (w <= 0) { setAviso('Os dois pontos coincidem: clique na outra ombreira do vão.'); return; }
        aoLargura?.(w); setLargura(null); setPrevia(x => ({...x, medida: null}));
        return;
      }
      if (ferramenta === 'medir') {
        // 1º clique: início; 2º: a medida fica na tela; o 3º começa outra
        const q = prenderMedida(p), ponto = {x: q.x, y: q.y};
        if (!med || med.b) { setMed({a: ponto, b: null}); setPrevia({...SEM_PREVIA, cursor: q}); return; }
        if (ponto.x === med.a.x && ponto.y === med.a.y) return;
        setMed({a: med.a, b: ponto}); setPrevia({...SEM_PREVIA, cursor: q, medida: {a: med.a, b: ponto}});
        return;
      }
      if (ferramenta === 'selecionar') {
        const el = alvo.closest('[data-el]')?.getAttribute('data-el');
        if (el) { const [tipo, id] = el.split(':') as [TipoSel, string]; setSel({tipo, id}); return; }
        // nas fiadas a parede é desenhada pelo alinhamento: acha a parede pelo ponto
        const w = !fundacao && alvo.closest('[data-linha]') ? paredeEm(pav.walls, C, p, 2) : null;
        setSel(w ? {tipo: 'parede', id: w.id} : null);
        return;
      }
      const q = prender(p);
      // ---------- fundação ----------
      if (ferramenta === 'bloco' || ferramenta === 'sapata') {
        const id = novoId(), w = paredeEm(pav.walls, C, q, TOL_PX / p.s), est = S.fund?.estDef ?? '';
        editarFund(e => { if (ferramenta === 'bloco') e.blocos.push(novoBloco(e, q, !!w && !horizontal(w), est, id)); else e.sapatas.push(novaSapata(e, q, id)); });
        setSel({tipo: ferramenta, id}); return;
      }
      if (ferramenta === 'baldrame') {
        if (!inicio) { setInicio({x: q.x, y: q.y}); setPrevia({...SEM_PREVIA, cursor: q}); return; }
        concluirTrecho(ortogonal(inicio, q)); return;
      }
      if (ferramenta === 'radier') {
        if (!inicio) { setInicio({x: q.x, y: q.y}); return; }
        if (q.x === inicio.x || q.y === inicio.y) { setAviso('Clique no canto oposto do radier.'); return; }
        const id = novoId(), a = inicio;
        editarFund(e => { const r = novoRadier(e, a, q, id); if (r) e.radiers.push(r); });
        setSel({tipo: 'radier', id}); setInicio(null); setPrevia(SEM_PREVIA); setFerramenta('selecionar'); return;
      }
      // ---------- pavimento (no nível intermediário ativo, se houver) ----------
      if (porQuadrante) {
        if (!refQ) { setRefQ({x: q.x, y: q.y}); setPrevia({...SEM_PREVIA, quadrante: {r: q, q: pontoNoQuadrante(q, p, quadrante.dx, quadrante.dy)}}); return; }
        const pq = pontoNoQuadrante(refQ, p, quadrante.dx, quadrante.dy), ponto = {x: pq.x, y: pq.y};
        setRefQ(null);
        if (!inicio) { setInicio(ponto); setPrevia({...SEM_PREVIA, cursor: {...ponto, tipo: 'ponta'}}); return; }
        const b = ortogonal(inicio, ponto);
        if (b.x === inicio.x && b.y === inicio.y) { setAviso('O ponto caiu no início do trecho: escolha outra referência ou outro quadrante.'); return; }
        if (b.x !== ponto.x || b.y !== ponto.y) setAviso(`Ponto fora do alinhamento do início: a parede foi mantida reta (${fmtCm(Math.abs(b.x - ponto.x) + Math.abs(b.y - ponto.y))} de diferença).`);
        const id = novoId(), a = inicio, tipo = ferramenta === 'vedacao' ? 'vedacao' : 'estrutural';
        editar(pav.id, f => { const w = novaParede(f, a, b, tipo, id, nivel); if (w) f.walls.push(w); });
        setSel({tipo: 'parede', id}); setInicio(b); setPrevia({...SEM_PREVIA, cursor: {...b, tipo: 'ponta'}});
        return;
      }
      if (ferramenta === 'parede' || ferramenta === 'vedacao' || ferramenta === 'viga' || ferramenta === 'barra') {
        if (!inicio) { setInicio({x: q.x, y: q.y}); setPrevia({...SEM_PREVIA, cursor: q}); return; }
        concluirTrecho(ortogonal(inicio, q));
        return;
      }
      if (ferramenta === 'laje' && !inicio) {
        // laje por ambiente (um clique); fora de ambiente fechado e retangular, o clique vira o 1º canto
        const amb = ambienteEm(pav, p, nivel);
        if ('ret' in amb) {
          const r = amb.ret, nv = nivel?.id;
          const dup = pav.slabs.find(s => s.x1 === r.x1 && s.y1 === r.y1 && s.x2 === r.x2 && s.y2 === r.y2 && (s.nv ?? undefined) === nv);
          if (dup) { setAviso(`Esse ambiente já tem a laje ${dup.name}.`); setSel({tipo: 'laje', id: dup.id}); return; }
          const id = novoId();
          editar(pav.id, f => { const l = novaLaje(f, {x: r.x1, y: r.y1}, {x: r.x2, y: r.y2}, C, id, nivel); if (l) f.slabs.push(l); });
          setSel({tipo: 'laje', id}); return;
        }
        if ('partes' in amb) {
          // ambiente em L, T, U…: uma laje retangular por parte (as que já existem ficam)
          const novas = amb.partes.filter(r => !pav.slabs.some(s => s.x1 === r.x1 && s.y1 === r.y1 && s.x2 === r.x2 && s.y2 === r.y2 && (s.nv ?? undefined) === nivel?.id));
          if (!novas.length) { setAviso('Esse ambiente já tem as lajes.'); return; }
          const ids = novas.map(() => novoId()), nomes: string[] = [];
          editar(pav.id, f => { novas.forEach((r, i) => { const l = novaLaje(f, {x: r.x1, y: r.y1}, {x: r.x2, y: r.y2}, C, ids[i]!, nivel); if (l) { f.slabs.push(l); nomes.push(l.name); } }); });
          setSel({tipo: 'laje', id: ids[0]!});
          setAviso(`Ambiente não retangular: dividido em ${novas.length} lajes retangulares. No cálculo a laje é contínua na ligação entre elas (só muda o vão de uma região para a outra).`);
          return;
        }
        setInicio({x: q.x, y: q.y});
        setAviso('Ambiente aberto: feche com paredes, vigas ou barras (X), ou clique no canto oposto para lançar por dois cantos.');
        return;
      }
      if (ferramenta === 'laje' || ferramenta === 'escada') {
        if (!inicio) { setInicio({x: q.x, y: q.y}); return; }
        if (q.x === inicio.x || q.y === inicio.y) { setAviso('Clique no canto oposto do retângulo.'); return; }
        const id = novoId(), a = inicio;
        editar(pav.id, f => {
          if (ferramenta === 'laje') { const l = novaLaje(f, a, q, C, id, nivel); if (l) f.slabs.push(l); }
          else { const e = novaEscada(f, a, q, C, id, nivel); if (e) f.stairs.push(e); }
        });
        setSel({tipo: ferramenta, id}); setInicio(null); setPrevia(SEM_PREVIA); setFerramenta('selecionar'); return;
      }
      if (ferramenta === 'pilar') {
        const id = novoId(), w = paredeEm(pav.walls, C, q, TOL_PX / p.s);
        editar(pav.id, f => { f.pillars.push(novoPilar(f, C, q, w, id)); });
        setSel({tipo: 'pilar', id}); return;
      }
      if ((ferramenta === 'porta' || ferramenta === 'janela') && pontaAb) {
        // 2º clique da abertura: o sentido em que o vão segue a partir da ponta
        const tipo = ferramenta, wa = pav.walls.find(k => k.id === pontaAb.wallId), id = novoId();
        if (!wa) { setPontaAb(null); return; }
        const sentido = posicaoNaParede(wa, p) >= pontaAb.a ? 1 : -1;
        editar(pav.id, f => { const x = f.walls.find(k => k.id === wa.id); if (x) f.openings.push(aberturaPelaPonta(C, x, tipo, pontaAb.a, sentido, medidas[tipo], id, malhaAtiva)); });
        setPontaAb(null); setSel({tipo: 'abertura', id}); return;
      }
      const w = paredeEm(pav.walls, C, p, TOL_PX / p.s);
      if (!w) { setAviso('Clique sobre uma parede.'); return; }
      const id = novoId(), a = posicaoNaParede(w, p);
      if (ferramenta === 'graute') { editar(pav.id, f => { const x = f.walls.find(k => k.id === w.id); if (x) f.grout.push(novoPontoGraute(C, x, a, id)); }); setSel({tipo: 'graute', id}); return; }
      // 1º clique: a ponta do vão (o 2º, do sentido, é tratado acima e vale fora da parede)
      setPontaAb({wallId: w.id, a: pontaDoVao(w, p)});
    },
    aoCancelar: () => {
      if (largura) { setLargura(null); setPrevia(x => ({...x, medida: null})); return true; }
      if (med) { setMed(null); setPrevia(x => ({...x, medida: null})); return true; }
      if (refQ) { setRefQ(null); setPrevia(p => ({...p, quadrante: null})); return true; }
      if (pontaAb) { setPontaAb(null); return true; }
      if (!inicio) return false; cancelar(); return true;
    }
  };
  /** etapa do lançamento por quadrante, para a dica do rodapé */
  const etapaMedida = largura ? (largura.a ? 'Largura: clique na outra ombreira do vão. Vale a maior componente (x ou y). Esc cancela.' : 'Largura: clique numa ombreira do vão na planta base (prende nos vértices). Esc cancela.')
    : ferramenta !== 'medir' ? null
    : med?.b ? 'Clique para começar outra medida. Esc limpa.'
    : med ? 'Clique no segundo ponto. Esc cancela.' : null;
  const etapaAbertura = etapaMedida ? etapaMedida : ferramenta !== 'porta' && ferramenta !== 'janela' ? null
    : pontaAb ? 'Mova o mouse para o lado em que o vão segue e clique. Esc cancela.'
    : `${ferramenta === 'porta' ? 'Porta' : 'Janela'}: clique numa ponta do vão sobre a parede (${malhaAtiva ? 'a ponta cai na junta mais próxima; F9 desliga a malha e ela fica onde clicar' : 'malha desligada: a ponta fica onde clicar, presa nos vértices da planta base'}).`;
  const etapaQuadrante = !porQuadrante ? etapaAbertura
    : refQ ? `Clique no quadrante em que fica o eixo (deslocamento ${fmtCm(quadrante.dx)} × ${fmtCm(quadrante.dy)} da referência).`
    : inicio ? 'Próximo trecho: clique na referência do fim (canto da face na planta base). Esc encerra a cadeia.'
    : 'Início: clique no ponto de referência (canto da face da parede na planta base).';

  return {
    interacao, inicio, pavArrasto, fundArrasto, aviso, cancelar, els, etapaQuadrante,
    /** há lançamento em andamento (Esc cancela em vez de tirar a seleção) */
    emAndamento: !!(inicio || refQ || pontaAb || med || largura),
    /** liga a medição da largura da porta ou janela a lançar (dois cliques na planta) */
    medirLargura: () => { setPontaAb(null); setLargura({a: null}); setPrevia(x => ({...x, alvo: null})); },
    medindoLargura: !!largura,
    /** pode digitar o comprimento do trecho em andamento */
    aceitaComprimento, digitarComprimento,
    previa: {...previa, medida: medindo ? previa.medida : null, segmento: inicio ? previa.segmento : null, retangulo: inicio || ferramenta === 'laje' ? previa.retangulo : null, partes: ferramenta === 'laje' && !inicio ? previa.partes : null}
  };
}
export {LISTA_FUND};
