/**
 * Análise do projeto em segundo plano (item 14 da verificação geral de 11/11/2026). Antes, `analisar` rodava na
 * thread da interface a cada edição (100 a 160 ms nos exemplos, mais de 500 ms com radier em grelha), e a tela
 * travava logo depois de cada clique ou campo editado.
 *
 * - A primeira análise é síncrona, para a tela abrir já com resultado.
 * - As seguintes vão para um Web Worker (calculo.worker.ts). Enquanto ele calcula, a tela mostra o último resultado
 *   e `calculando` fica verdadeiro.
 * - Só um cálculo por vez: edições feitas no meio esperam, e só a mais recente é enviada.
 * - Sem suporte a Worker, ou se o worker falhar, volta ao cálculo síncrono.
 * - `A.S` é sempre o projeto que gerou o resultado (o mesmo objeto da tela, não a cópia do worker).
 */
import {useEffect, useRef, useState} from 'react';
import {analisar, type Analise, type MensagemCalculo, type RespostaCalculo} from './analise';

export interface EstadoAnalise { A: Analise; calculando: boolean; }

export function useAnalise(S: any): EstadoAnalise {
  const [A, setA] = useState<Analise>(() => analisar(S));
  const worker = useRef<Worker | null>(null);
  /** cálculo em andamento no worker */ const enviado = useRef<{id: number; S: any} | null>(null);
  /** projeto que chegou durante o cálculo em andamento */ const pendente = useRef<any>(null);
  const seq = useRef(0), atual = useRef(S); atual.current = S;

  const enviar = (P: any) => {
    const id = ++seq.current;
    enviado.current = {id, S: P};
    worker.current!.postMessage({id, S: P} satisfies MensagemCalculo);
  };
  const sincrono = (P: any) => { enviado.current = null; pendente.current = null; setA(analisar(P)); };

  useEffect(() => {
    let w: Worker;
    try { w = new Worker(new URL('./calculo.worker.ts', import.meta.url), {type: 'module'}); } catch { return; }
    worker.current = w;
    w.onmessage = (e: MessageEvent<RespostaCalculo>) => {
      const env = enviado.current;
      if (!env || env.id !== e.data.id) return; // resposta de um cálculo já descartado
      enviado.current = null;
      setA({...e.data.A, S: env.S} as Analise);
      const prox = pendente.current; pendente.current = null;
      if (prox && prox !== env.S) enviar(prox);
    };
    w.onerror = ev => {
      ev.preventDefault();
      w.terminate(); worker.current = null;
      sincrono(atual.current);
    };
    return () => { w.terminate(); worker.current = null; enviado.current = null; pendente.current = null; };
  }, []);

  useEffect(() => {
    if (S === A.S && !enviado.current) return;
    if (!worker.current) { sincrono(S); return; }
    if (enviado.current) { if (enviado.current.S !== S) pendente.current = S; return; }
    enviar(S);
  }, [S]); // eslint-disable-line react-hooks/exhaustive-deps

  return {A, calculando: A.S !== S};
}
