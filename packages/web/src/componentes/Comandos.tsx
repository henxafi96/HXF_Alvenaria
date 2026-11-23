/*
 * Busca e comandos (Ctrl K): etapas, vistas, ferramentas, paredes, premissas e ações de arquivo numa lista só.
 * cmdk (MIT) sobre o diálogo do Radix; filtro sem acento e sem diferença de maiúsculas.
 */
import {Command} from 'cmdk';
import type {ReactNode} from 'react';
import {Ic, ICONES, Kbd, Notacao} from './ui';

export interface ItemComando {
  id: string; grupo: string; rotulo: string; detalhe?: string; atalho?: string; icone?: string;
  /** palavras a mais para a busca (norma, unidade, sinônimos) */
  chaves?: string; executar: () => void;
}

const semAcento = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
/** cmdk: 1 se todas as palavras da busca aparecem no item, 0 se não */
export const filtroComando = (valor: string, busca: string, chaves?: string[]): number => {
  const alvo = semAcento(valor + ' ' + (chaves ?? []).join(' '));
  return semAcento(busca).split(/\s+/).filter(Boolean).every(w => alvo.includes(w)) ? 1 : 0;
};

export function Comandos({aberto, aoMudar, itens}: {aberto: boolean; aoMudar: (v: boolean) => void; itens: ItemComando[]}) {
  const grupos = [...new Set(itens.map(i => i.grupo))];
  const linha = (i: ItemComando): ReactNode => (
    <Command.Item key={i.id} value={`${i.grupo} ${i.rotulo} ${i.id}`} keywords={i.chaves ? [i.chaves, i.detalhe ?? ''] : [i.detalhe ?? '']}
      onSelect={() => { aoMudar(false); i.executar(); }}
      className="flex min-h-10 cursor-pointer items-center gap-3 rounded-carimbo px-2.5 py-1.5 text-[14px] text-texto data-[selected=true]:bg-painel-2">
      <span className="flex size-7 shrink-0 items-center justify-center rounded-carimbo bg-[var(--ok-fundo)] text-ok"><Ic tam={16} d={ICONES[i.icone ?? 'arquivo']} /></span>
      <span className="min-w-0 flex-1 truncate"><Notacao t={i.rotulo} /></span>
      {i.detalhe && <span className="max-w-[45%] truncate text-[12px] text-texto-2"><Notacao t={i.detalhe} /></span>}
      {i.atalho && <Kbd>{i.atalho}</Kbd>}
    </Command.Item>
  );
  return (
    <Command.Dialog open={aberto} onOpenChange={aoMudar} label="Busca e comandos" filter={filtroComando} loop
      overlayClassName="fixed inset-0 z-40 bg-black/50"
      contentClassName="fixed left-1/2 top-[12vh] z-50 w-[min(680px,calc(100vw-32px))] -translate-x-1/2 overflow-hidden rounded-[10px] border border-linha-2 bg-painel shadow-2xl">
      <div className="flex items-center gap-2.5 border-b border-linha px-4 text-texto-2">
        <Ic d={ICONES.busca} />
        <Command.Input placeholder="Buscar parede, premissa, etapa ou comando" className="h-12 flex-1 border-0 bg-transparent text-[16px] text-texto outline-none placeholder:text-texto-3" />
        <Kbd>Esc</Kbd>
      </div>
      <Command.List className="max-h-[min(440px,60vh)] overflow-y-auto p-2">
        <Command.Empty className="px-3 py-6 text-center text-[14px] text-texto-2">Nada encontrado.</Command.Empty>
        {grupos.map(g => (
          <Command.Group key={g} heading={g} className="[&_[cmdk-group-heading]]:px-2.5 [&_[cmdk-group-heading]]:pb-1 [&_[cmdk-group-heading]]:pt-2 [&_[cmdk-group-heading]]:text-[11px] [&_[cmdk-group-heading]]:text-texto-3">
            {itens.filter(i => i.grupo === g).map(linha)}
          </Command.Group>
        ))}
      </Command.List>
      <div className="flex gap-4 border-t border-linha px-4 py-2 text-[11px] text-texto-3"><span>↑↓ navegar</span><span>Enter abrir</span><span>Esc fechar</span></div>
    </Command.Dialog>
  );
}
