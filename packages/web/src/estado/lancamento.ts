/**
 * Ferramentas de lançamento e edição na planta: o que cada clique e cada arrasto faz.
 * As contas (encaixe, modulação, deslocamento de paredes) ficam no core; aqui só se decide qual chamar.
 */
/* eslint-disable @typescript-eslint/no-explicit-any */
import {useCallback, useMemo, useRef, useState} from 'react';
import {
  encaixar, referenciasDeEncaixe, ortogonal, paredeEm, posicaoNaParede, horizontal, comprimento,
  novaParede, novaViga, novaLaje, novaEscada, novaAbertura, novoPontoGraute, novoPilar, inicioModulado,
  moverParede, moverPonta, moverPontaViga, moverCanto, transladar, modulo,
  type PavimentoL, type TipoElemento, type Ponto, type TipoEncaixe, type ConfigLancamento, type ParedeL
} from '@hxf/core';
import type {Interacao, PontoDesenho} from '../vistas/Desenho2D';

export type FerramentaId = 'selecionar' | 'parede' | 'vedacao' | 'porta' | 'janela' | 'laje' | 'viga' | 'escada' | 'pilar' | 'graute';
export interface Ferramenta { id: FerramentaId; rotulo: string; tecla: string; grupo: string; dica: string; }
export const FERRAMENTAS: Ferramenta[] = [
  {id: 'selecionar', rotulo: 'Selecionar', tecla: 'V', grupo: '', dica: 'Clique num elemento para ver e editar. Com ele selecionado, arraste o corpo ou as alças laranja.'},
  {id: 'parede', rotulo: 'Estrutural', tecla: 'W', grupo: 'Paredes', dica: 'Parede estrutural: clique no início e no fim; as paredes seguintes continuam do último ponto. Esc ou botão direito encerra.'},
  {id: 'vedacao', rotulo: 'Vedação', tecla: 'Q', grupo: 'Paredes', dica: 'Parede de vedação: clique no início e no fim; continua do último ponto. Esc ou botão direito encerra.'},
  {id: 'porta', rotulo: 'Porta', tecla: 'D', grupo: 'Paredes', dica: 'Porta: clique sobre a parede. O vão entra modulado (91 × 220 na família 29) e pode ser ajustado no painel.'},
  {id: 'janela', rotulo: 'Janela', tecla: 'J', grupo: 'Paredes', dica: 'Janela: clique sobre a parede. O vão entra modulado, com peitoril e topo em fiadas inteiras.'},
  {id: 'laje', rotulo: 'Laje', tecla: 'L', grupo: 'Concreto', dica: 'Laje: clique em dois cantos opostos, nos eixos das paredes de apoio.'},
  {id: 'viga', rotulo: 'Viga', tecla: 'B', grupo: 'Concreto', dica: 'Viga aérea: clique no início e no fim, sobre o eixo das paredes de apoio.'},
  {id: 'escada', rotulo: 'Escada', tecla: 'E', grupo: 'Concreto', dica: 'Escada: clique em dois cantos opostos. Sobe no sentido do lado maior; o sentido e os níveis mudam no painel.'},
  {id: 'pilar', rotulo: 'Pilar', tecla: 'P', grupo: 'Concreto', dica: 'Pilar: clique num encontro ou sobre uma parede. Só interrompe a alvenaria; não é dimensionado.'},
  {id: 'graute', rotulo: 'Ponto', tecla: 'G', grupo: 'Graute', dica: 'Ponto de graute: clique sobre a parede. Fica num múltiplo do módulo, com a barra padrão.'}
];

export interface Sel { tipo: TipoElemento; id: string; }
type Alca = 'corpo' | 'p1' | 'p2' | 'c0' | 'c1' | 'c2' | 'c3';

/** o que aparece por cima do desenho enquanto se lança ou arrasta */
export interface Previa {
  cursor: (Ponto & {tipo: TipoEncaixe}) | null;
  /** segmento em andamento (parede, vedação ou viga) */
  segmento: {a: Ponto; b: Ponto; t: number; tipo: FerramentaId} | null;
  /** retângulo em andamento (laje ou escada) */
  retangulo: {a: Ponto; b: Ponto; tipo: FerramentaId} | null;
  /** parede sob o cursor e o elemento que entraria nela (abertura, graute ou pilar) */
  alvo: {parede: ParedeL | null; abertura?: any; graute?: any; pilar?: any} | null;
}
const SEM_PREVIA: Previa = {cursor: null, segmento: null, retangulo: null, alvo: null};

let contador = 0;
export const novoId = (): string => Date.now().toString(36).slice(-5) + (++contador).toString(36) + Math.random().toString(36).slice(2, 5);
const TOL_PX = 10;

interface Args {
  S: any; pav: PavimentoL; pavBaixo: PavimentoL | null; C: ConfigLancamento;
  editar: (pav: string, fn: (f: PavimentoL) => void) => void;
  ferramenta: FerramentaId; setFerramenta: (f: FerramentaId) => void;
  sel: Sel | null; setSel: (s: Sel | null) => void;
}

export function usePlanta({pav, pavBaixo, C, editar, ferramenta, setFerramenta, sel, setSel}: Args) {
  const [inicio, setInicio] = useState<Ponto | null>(null);
  const [previa, setPrevia] = useState<Previa>(SEM_PREVIA);
  const [pavArrasto, setPavArrasto] = useState<PavimentoL | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const arrasto = useRef<{sel: Sel; alca: Alca; p0: Ponto; op: ((f: PavimentoL) => void) | null} | null>(null);
  const malha = C.grid || 5;

  const refs = useMemo(() => referenciasDeEncaixe([...pav.walls, ...pav.beams, ...(pavBaixo?.walls ?? [])]), [pav, pavBaixo]);
  const refsSem = useCallback((id: string) => referenciasDeEncaixe([...pav.walls.filter(w => w.id !== id), ...pav.beams.filter(b => b.id !== id), ...(pavBaixo?.walls ?? [])]), [pav, pavBaixo]);
  const prender = useCallback((p: PontoDesenho, r = refs) => encaixar(p, r, TOL_PX / p.s, malha), [refs, malha]);

  const cancelar = useCallback(() => { setInicio(null); setPrevia(p => ({...SEM_PREVIA, cursor: p.cursor})); }, []);

  /** operação de arrasto para a posição `p` (aplicada à prévia e, ao soltar, ao projeto) */
  const operacao = useCallback((s: Sel, alca: Alca, p0: Ponto, p: PontoDesenho): ((f: PavimentoL) => void) | null => {
    const M = modulo(C), passo = (v: number) => Math.round(v / malha) * malha;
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
    if (s.tipo === 'viga' && alca !== 'corpo') { const q = prender(p); return f => { moverPontaViga(f, s.id, alca === 'p1' ? 1 : 2, q); }; }
    const lista = s.tipo === 'viga' ? 'beams' : s.tipo === 'laje' ? 'slabs' : 'stairs';
    if (alca === 'corpo') { const dx = passo(p.x - p0.x), dy = passo(p.y - p0.y); return dx || dy ? f => { const x = (f[lista] as any[]).find(k => k.id === s.id); if (x) transladar(x, dx, dy); } : null; }
    const q = prender(p), canto = +alca.slice(1) as 0 | 1 | 2 | 3;
    return f => { const x = (f[lista] as any[]).find(k => k.id === s.id); if (x) moverCanto(x, canto, q); };
  }, [pav, C, malha, prender, refsSem]);

  const previaDoAlvo = useCallback((p: PontoDesenho): Previa['alvo'] => {
    const w = paredeEm(pav.walls, C, p, TOL_PX / p.s);
    if (ferramenta === 'pilar') { const q = prender(p); return {parede: w, pilar: novoPilar(pav, C, q, paredeEm(pav.walls, C, q, TOL_PX / p.s), 'previa')}; }
    if (!w) return {parede: null};
    const a = posicaoNaParede(w, p);
    if (ferramenta === 'porta' || ferramenta === 'janela') return {parede: w, abertura: novaAbertura(C, w, ferramenta, a, 'previa')};
    return {parede: w, graute: novoPontoGraute(C, w, a, 'previa')};
  }, [pav, C, ferramenta, prender]);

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
      a.op = operacao(a.sel, a.alca, a.p0, p);
      if (!a.op) { setPavArrasto(null); return; }
      const f = JSON.parse(JSON.stringify(pav)) as PavimentoL; a.op(f); setPavArrasto(f);
    },
    aoSoltar: () => {
      const a = arrasto.current; arrasto.current = null; setPavArrasto(null);
      if (a?.op) editar(pav.id, a.op);
    },
    aoPairar: p => {
      if (ferramenta === 'selecionar') { if (previa.cursor) setPrevia(SEM_PREVIA); return; }
      const q = prender(p), t = C.t;
      if (ferramenta === 'parede' || ferramenta === 'vedacao' || ferramenta === 'viga') {
        setPrevia({...SEM_PREVIA, cursor: q, segmento: inicio ? {a: inicio, b: ortogonal(inicio, q), t: ferramenta === 'viga' ? C.t : t, tipo: ferramenta} : null});
      } else if (ferramenta === 'laje' || ferramenta === 'escada') {
        setPrevia({...SEM_PREVIA, cursor: q, retangulo: inicio ? {a: inicio, b: q, tipo: ferramenta} : null});
      } else setPrevia({...SEM_PREVIA, cursor: ferramenta === 'pilar' ? q : null, alvo: previaDoAlvo(p)});
    },
    aoSair: () => setPrevia(p => ({...p, cursor: null, alvo: null})),
    aoClicar: (p, alvo) => {
      setAviso(null);
      if (ferramenta === 'selecionar') {
        const el = alvo.closest('[data-el]')?.getAttribute('data-el');
        if (el) { const [tipo, id] = el.split(':') as [TipoElemento, string]; setSel({tipo, id}); return; }
        // nas fiadas a parede é desenhada pelo alinhamento: acha a parede pelo ponto
        const w = alvo.closest('[data-linha]') ? paredeEm(pav.walls, C, p, 2) : null;
        setSel(w ? {tipo: 'parede', id: w.id} : null);
        return;
      }
      const q = prender(p);
      if (ferramenta === 'parede' || ferramenta === 'vedacao' || ferramenta === 'viga') {
        if (!inicio) { setInicio({x: q.x, y: q.y}); setPrevia({...SEM_PREVIA, cursor: q}); return; }
        const b = ortogonal(inicio, q);
        if (b.x === inicio.x && b.y === inicio.y) return;
        const id = novoId(), a = inicio;
        if (ferramenta === 'viga') {
          editar(pav.id, f => { const v = novaViga(f, a, b, C, id); if (v) f.beams.push(v); });
          setSel({tipo: 'viga', id}); setInicio(null); setFerramenta('selecionar'); return;
        }
        const tipo = ferramenta === 'vedacao' ? 'vedacao' : 'estrutural';
        editar(pav.id, f => { const w = novaParede(f, a, b, tipo, id); if (w) f.walls.push(w); });
        setSel({tipo: 'parede', id}); setInicio(b); setPrevia({...SEM_PREVIA, cursor: q});
        return;
      }
      if (ferramenta === 'laje' || ferramenta === 'escada') {
        if (!inicio) { setInicio({x: q.x, y: q.y}); return; }
        if (q.x === inicio.x || q.y === inicio.y) { setAviso('Clique no canto oposto do retângulo.'); return; }
        const id = novoId(), a = inicio;
        editar(pav.id, f => {
          if (ferramenta === 'laje') { const l = novaLaje(f, a, q, C, id); if (l) f.slabs.push(l); }
          else { const e = novaEscada(f, a, q, C, id); if (e) f.stairs.push(e); }
        });
        setSel({tipo: ferramenta, id}); setInicio(null); setPrevia(SEM_PREVIA); setFerramenta('selecionar'); return;
      }
      if (ferramenta === 'pilar') {
        const id = novoId(), w = paredeEm(pav.walls, C, q, TOL_PX / p.s);
        editar(pav.id, f => { f.pillars.push(novoPilar(f, C, q, w, id)); });
        setSel({tipo: 'pilar', id}); return;
      }
      const w = paredeEm(pav.walls, C, p, TOL_PX / p.s);
      if (!w) { setAviso('Clique sobre uma parede.'); return; }
      const id = novoId(), a = posicaoNaParede(w, p);
      if (ferramenta === 'graute') { editar(pav.id, f => { const x = f.walls.find(k => k.id === w.id); if (x) f.grout.push(novoPontoGraute(C, x, a, id)); }); setSel({tipo: 'graute', id}); return; }
      const tipo = ferramenta === 'porta' ? 'porta' : 'janela';
      editar(pav.id, f => { const x = f.walls.find(k => k.id === w.id); if (x) f.openings.push(novaAbertura(C, x, tipo, a, id)); });
      setSel({tipo: 'abertura', id});
    },
    aoCancelar: () => { if (!inicio) return false; cancelar(); return true; }
  };

  return {interacao, previa: {...previa, segmento: inicio ? previa.segmento : null, retangulo: inicio ? previa.retangulo : null}, inicio, pavArrasto, aviso, cancelar};
}
