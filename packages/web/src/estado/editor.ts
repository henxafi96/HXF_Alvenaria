/**
 * Projeto em edição com desfazer e refazer. Cada edição gera um projeto novo (o anterior vai para o histórico);
 * as alterações de um pavimento passam por `editarPavimento` do core.
 */
/* eslint-disable @typescript-eslint/no-explicit-any */
import {useCallback, useRef, useState} from 'react';
import {editarPavimento, editarFundacao, type PavimentoL, type ElementosFundacao} from '@hxf/core';

const LIMITE = 100;

export interface Editor {
  S: any;
  /** aplica `fn` ao pavimento `pav` (numa cópia do projeto) e guarda o estado anterior para desfazer */
  editar: (pav: string, fn: (f: PavimentoL, S: any) => void) => void;
  /** aplica `fn` aos elementos de fundação (numa cópia do projeto) */
  editarFund: (fn: (els: ElementosFundacao, fund: any) => void) => void;
  /** troca o projeto inteiro (abrir arquivo, exemplo); também pode ser desfeito */
  trocar: (N: any) => void;
  desfazer: () => boolean;
  refazer: () => boolean;
  podeDesfazer: boolean;
  podeRefazer: boolean;
}

export function useEditor(inicial: () => any): Editor {
  const [S, setS] = useState<any>(inicial);
  const hist = useRef<{passado: any[]; futuro: any[]}>({passado: [], futuro: []});
  const atual = useRef(S); atual.current = S;
  const [, setVersao] = useState(0);

  const trocar = useCallback((N: any) => {
    const h = hist.current;
    h.passado.push(atual.current); if (h.passado.length > LIMITE) h.passado.shift();
    h.futuro = [];
    atual.current = N; setS(N); setVersao(v => v + 1);
  }, []);
  const editar = useCallback((pav: string, fn: (f: PavimentoL, S: any) => void) => trocar(editarPavimento(atual.current, pav, fn)), [trocar]);
  const editarFund = useCallback((fn: (els: ElementosFundacao, fund: any) => void) => trocar(editarFundacao(atual.current, fn)), [trocar]);
  const mover = useCallback((de: 'passado' | 'futuro') => {
    const h = hist.current, para = de === 'passado' ? 'futuro' : 'passado';
    const N = h[de].pop(); if (!N) return false;
    h[para].push(atual.current);
    atual.current = N; setS(N); setVersao(v => v + 1);
    return true;
  }, []);

  return {
    S, editar, editarFund, trocar,
    desfazer: useCallback(() => mover('passado'), [mover]),
    refazer: useCallback(() => mover('futuro'), [mover]),
    podeDesfazer: hist.current.passado.length > 0,
    podeRefazer: hist.current.futuro.length > 0
  };
}
