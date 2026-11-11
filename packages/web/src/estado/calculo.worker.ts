/**
 * Worker do cálculo: roda `analisar` fora da thread da interface, para que a tela continue respondendo enquanto a
 * paginação e o dimensionamento são refeitos (item 14 da verificação geral de 11/11/2026).
 *
 * Mensagem de entrada: {id, S} (projeto já preparado). Saída: {id, A} com a análise sem o projeto (a tela já o tem)
 * e sem as funções de `ResultadoAlvenaria` (fbkAt, fpkAt, specAt), que o structured clone não transporta. Os mesmos
 * valores estão nos dados: fbkAt(i) = levels[i − 1].fbkReq, specAt(i) = levels[i − 1].spec.
 */
import {analisar, semFuncoes, type MensagemCalculo, type RespostaCalculo} from './analise';

const ctx = self as unknown as {onmessage: ((e: MessageEvent<MensagemCalculo>) => void) | null; postMessage: (m: RespostaCalculo) => void};

ctx.onmessage = e => {
  const {id, S} = e.data;
  ctx.postMessage({id, A: semFuncoes(analisar(S))});
};
