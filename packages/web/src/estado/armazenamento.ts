/** chaves do armazenamento do navegador: projeto em edição e reserva do projeto que não abriu */
export const CHAVE = 'hxf-web-projeto';
export const CHAVE_RESERVA = CHAVE + '-com-erro';

/** guarda o projeto salvo na reserva (antes de trocá-lo pelo exemplo), para não perder o trabalho */
export function guardarReserva(): void {
  try { const t = localStorage.getItem(CHAVE); if (t) localStorage.setItem(CHAVE_RESERVA, t); } catch { /* sem armazenamento */ }
}
