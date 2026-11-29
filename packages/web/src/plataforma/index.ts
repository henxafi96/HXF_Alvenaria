/**
 * Escolha da plataforma: o Tauri injeta `__TAURI_INTERNALS__` na janela do app desktop. Sem ele, é o navegador.
 */
import type {Plataforma} from './tipos';
import {navegador} from './navegador';
import {desktop} from './desktop';

export const emDesktop = (): boolean => typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
export const plataforma: Plataforma = emDesktop() ? desktop : navegador;

export type {ArquivoAberto, ArquivoSalvo, FiltroArquivo, Plataforma, InfoInterface, AtualizacaoDisponivel} from './tipos';
export * from './documento';
