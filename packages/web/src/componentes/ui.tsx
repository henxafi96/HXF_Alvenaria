/*
 * Peças de interface do tema Carimbo 2 (identidade visual: claude/identidade-visual.md): notação com subscrito,
 * ícones de traço, tecla de atalho e dica (Radix Tooltip, MIT).
 */
import {Fragment, type ReactNode} from 'react';
import * as Tooltip from '@radix-ui/react-tooltip';

/**
 * Índice de grandeza: letra (latina ou grega, ℓ) seguida de "_" e do índice, que pode ter vírgula e letras acentuadas
 * ("A_s,mín", "τ_Rd2", "ℓ_ef"). A letra não pode vir depois de outra letra, para não pegar nomes_com_traço.
 */
const INDICE = /(^|[^A-Za-zÀ-ÿ0-9_])([A-Za-zα-ωΑ-Ωℓ])_([A-Za-zÀ-ÿ0-9]+(?:,[A-Za-zÀ-ÿ0-9]+)?\*?)/g;

/** partes de um texto do motor: trechos simples e índices (base + subscrito) */
export function partesNotacao(t: string): (string | {base: string; sub: string})[] {
  const out: (string | {base: string; sub: string})[] = [];
  let i = 0;
  for (const m of t.matchAll(INDICE)) {
    const ini = m.index! + m[1]!.length;
    if (ini > i) out.push(t.slice(i, ini));
    out.push({base: m[2]!, sub: m[3]!});
    i = m.index! + m[0].length;
  }
  if (i < t.length) out.push(t.slice(i));
  return out;
}

/** texto do motor com os índices em subscrito ("M_d" → M<sub>d</sub>) */
export function Notacao({t}: {t: string | null | undefined}) {
  if (!t) return null;
  return <>{partesNotacao(t).map((p, k) => typeof p === 'string' ? <Fragment key={k}>{p}</Fragment> : <Fragment key={k}>{p.base}<sub>{p.sub}</sub></Fragment>)}</>;
}

/** o mesmo para HTML do motor (memória com <b>): só troca fora das tags */
export function notacaoHtml(h: string): string {
  return h.split(/(<[^>]*>)/).map(s => s.startsWith('<') ? s
    : partesNotacao(s).map(p => typeof p === 'string' ? p : `${p.base}<sub>${p.sub}</sub>`).join('')).join('');
}

/** valor de célula: texto passa pela notação; o resto (número, elemento) segue como está */
export const comNotacao = (v: ReactNode): ReactNode => typeof v === 'string' ? <Notacao t={v} /> : v;

/** ícone de traço 24×24 (paths no padrão Lucide, MIT) */
export function Ic({d, tam = 18, cheio}: {d: ReactNode; tam?: number; cheio?: boolean}) {
  return <svg aria-hidden="true" width={tam} height={tam} viewBox="0 0 24 24" fill={cheio ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round">{d}</svg>;
}

/** ícones das ferramentas e das vistas */
export const ICONES: Record<string, ReactNode> = {
  selecionar: <path d="M5 3l14 8-6 2-2 6z" />,
  parede: <><rect x="3" y="9" width="18" height="6" /><path d="M9 9v6M15 9v6" /></>,
  vedacao: <><rect x="3" y="9" width="18" height="6" strokeDasharray="3 2" /></>,
  quadrante: <><rect x="4" y="4" width="16" height="16" /><path d="M12 4v16M4 12h16" /></>,
  porta: <><path d="M4 20h16M7 20V4h10v16" /><circle cx="14" cy="12" r="0.8" /></>,
  janela: <><rect x="4" y="5" width="16" height="14" /><path d="M12 5v14M4 12h16" /></>,
  laje: <><path d="M3 9l9-5 9 5-9 5z" /><path d="M3 14l9 5 9-5" /></>,
  barra: <><path d="M4 18L20 6" /><circle cx="4" cy="18" r="1.5" /><circle cx="20" cy="6" r="1.5" /></>,
  viga: <path d="M3 10h18v4H3z" />,
  escada: <path d="M4 20h4v-4h4v-4h4V8h4" />,
  pilar: <rect x="8" y="3" width="8" height="18" />,
  graute: <><rect x="5" y="5" width="14" height="14" /><circle cx="12" cy="12" r="3" /></>,
  bloco: <><rect x="4" y="7" width="16" height="7" /><path d="M8 14v7M16 14v7" /></>,
  sapata: <><path d="M3 18h18l-4-6H7z" /><path d="M10 12V5h4v7" /></>,
  baldrame: <><path d="M3 12h18v5H3z" /><path d="M6 17v3M18 17v3" /></>,
  radier: <><path d="M3 15l9-4 9 4-9 4z" /><path d="M3 15v2l9 4 9-4v-2" /></>,
  medir: <><path d="M3 15l12-12 6 6-12 12z" /><path d="M7 11l2 2M10 8l2 2M13 5l2 2" /></>,
  desfazer: <><path d="M9 14L4 9l5-5" /><path d="M4 9h11a5 5 0 010 10h-3" /></>,
  refazer: <><path d="M15 14l5-5-5-5" /><path d="M20 9H9a5 5 0 000 10h3" /></>,
  planta: <><rect x="3" y="3" width="18" height="18" /><path d="M12 3v18M3 12h9" /></>,
  fiadas: <path d="M3 6h7M14 6h7M3 12h3M10 12h7M3 18h7M14 18h7" />,
  elevacao: <><rect x="3" y="4" width="18" height="16" /><path d="M3 9h18M3 14h18M8 4v5M14 9v5M8 14v6" /></>,
  '3d': <><path d="M12 2l9 5v10l-9 5-9-5V7z" /><path d="M3 7l9 5 9-5M12 12v10" /></>,
  busca: <><circle cx="11" cy="11" r="7" /><path d="M20 20l-3.5-3.5" /></>,
  menu: <path d="M4 6h16M4 12h16M4 18h16" />,
  ok: <path d="M5 12l5 5L20 7" />,
  fechar: <path d="M6 6l12 12M18 6L6 18" />,
  arquivo: <><path d="M14 3H6v18h12V7z" /><path d="M14 3v4h4" /></>
};

/** tecla de atalho */
export const Kbd = ({children}: {children: ReactNode}) => <kbd className="inline-flex h-5 min-w-5 items-center justify-center rounded border border-[var(--linha-2)] px-1.5 text-[11px] font-normal text-[var(--texto-3)]">{children}</kbd>;

/** dica com o nome e o atalho (Radix Tooltip) */
export function Dica({texto, atalho, lado = 'right', children}: {texto: string; atalho?: string; lado?: 'top' | 'right' | 'bottom' | 'left'; children: ReactNode}) {
  return (
    <Tooltip.Root>
      <Tooltip.Trigger asChild>{children}</Tooltip.Trigger>
      <Tooltip.Portal>
        <Tooltip.Content side={lado} sideOffset={8} className="z-50 flex items-center gap-2 rounded-md border border-[var(--linha-2)] bg-[var(--painel-2)] px-2.5 py-1.5 text-[13px] text-[var(--texto)] shadow-lg">
          {texto}{atalho && <Kbd>{atalho}</Kbd>}
        </Tooltip.Content>
      </Tooltip.Portal>
    </Tooltip.Root>
  );
}
