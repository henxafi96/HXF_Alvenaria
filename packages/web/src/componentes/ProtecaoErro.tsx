/**
 * Proteção contra erro na interface (verificação geral de 11/11/2026, item 2). Uma exceção na renderização não deixa
 * a tela em branco: mostra a mensagem e oferece baixar o projeto salvo no navegador, tentar de novo ou abrir o exemplo.
 * Ao abrir o exemplo, o projeto com problema fica guardado numa chave de reserva, para não se perder.
 */
import {Component, type ErrorInfo, type ReactNode} from 'react';
import {CHAVE, guardarReserva} from '../estado/armazenamento';

export class ProtecaoErro extends Component<{children: ReactNode}, {erro: Error | null; tentativa: number}> {
  override state = {erro: null as Error | null, tentativa: 0};
  static getDerivedStateFromError(erro: Error) { return {erro}; }
  override componentDidCatch(erro: Error, info: ErrorInfo) {
    console.error('HXF Alvenaria: erro na interface', erro, info.componentStack);
    // registro de erros da nuvem (nuvem/PainelNuvem.tsx), quando ela está ativa
    try { window.dispatchEvent(new CustomEvent('hxf-erro', {detail: erro})); } catch { /* sem registro */ }
  }

  private baixar = () => {
    let txt = '';
    try { txt = localStorage.getItem(CHAVE) ?? ''; } catch { /* sem armazenamento */ }
    if (!txt) return;
    const url = URL.createObjectURL(new Blob([txt], {type: 'application/json'}));
    const a = document.createElement('a'); a.href = url; a.download = 'projeto-recuperado.hxf.json'; a.click(); URL.revokeObjectURL(url);
  };
  private exemplo = () => {
    guardarReserva();
    try { localStorage.removeItem(CHAVE); } catch { /* sem armazenamento */ }
    this.setState(s => ({erro: null, tentativa: s.tentativa + 1}));
  };

  override render() {
    const {erro, tentativa} = this.state;
    if (!erro) return <div key={tentativa} style={{display: 'contents'}}>{this.props.children}</div>;
    return (
      <div className="falha" role="alert">
        <h1>Algo deu errado na tela</h1>
        <p>O programa encontrou um erro e parou de desenhar a interface. O projeto continua salvo neste navegador.</p>
        <pre>{erro.message}</pre>
        <div className="falha-acoes">
          <button type="button" className="bt-principal" onClick={this.baixar}>Baixar o projeto salvo (.json)</button>
          <button type="button" className="bt-escuro" onClick={() => this.setState(s => ({erro: null, tentativa: s.tentativa + 1}))}>Tentar de novo</button>
          <button type="button" className="bt-secundario" onClick={this.exemplo}>Abrir o exemplo (guarda o projeto atual como reserva)</button>
        </div>
        <p className="vazio">Se o erro se repetir, envie o arquivo baixado para o suporte.</p>
      </div>
    );
  }
}
