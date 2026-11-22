# HXF Alvenaria

Software de paginação, dimensionamento e detalhamento de alvenaria estrutural (NBR 16868), com concreto armado
complementar (NBR 6118) e fundações (NBR 6122). Escopo atual: edificações de até 3 pavimentos.

> **Responsabilidade técnica.** O HXF Alvenaria é software livre, fornecido sem nenhuma garantia. Os resultados
> são apoio ao projeto: a conferência dos dados e dos resultados e a responsabilidade técnica pelo projeto são do
> usuário, profissional legalmente habilitado. O mesmo aviso sai no memorial de cálculo e na tela de entregáveis.

## Estrutura

| pasta | conteúdo |
|---|---|
| `packages/core/src` | `@hxf/core`: módulos já migrados para TypeScript estrito, sem dependência de interface. Destino de toda a lógica nova. |
| `packages/core/src/motor` | motor de cálculo (paginação, alvenaria, concreto, norma, fundações) em TypeScript estrito. |
| `packages/web` | `@hxf/web`: novo frontend em React + Vite (etapa 3), sobre o motor do core. Área de trabalho com etapas, vistas Planta · Fiadas · 3D, pendências e lançamento/edição na planta (ferramentas com atalho, encaixe, arrasto, desfazer). |
| `prototipo/src` | interface do protótipo (scripts clássicos). O build empacota o motor e a interface num único HTML. |
| `prototipo/test` | testes de caracterização (snapshots de projetos-exemplo) e invariantes físicas. |

## Comandos

```bash
npm ci
npm run typecheck        # tipos do core e dos testes
npm test                 # vitest: core + protótipo
npm run build:prototipo  # gera prototipo/dist/index.html
npm run fumaca           # abre o HTML no Chrome, carrega o exemplo e percorre as abas
npm run dev              # frontend novo em http://localhost:5173
npm run build:web        # gera packages/web/dist
npm run fumaca:web       # abre o frontend no Chrome e percorre planta, lançamento, fiadas, 3D e pendências
npm run check            # tudo acima
```

## Unidades

Convenção única do core (`packages/core/src/unidades.ts`): dimensões em cm, vãos em m, forças em kN, momentos em kN·m,
tensões em MPa, áreas de aço em cm², diâmetros em mm. Conversões ficam dentro das funções.
O motor herdado usa internamente kN/cm² e kN·cm no concreto; os testes de equivalência fazem a ponte.

## Motor de cálculo

O motor em `packages/core/src/motor` (paginação, descida de cargas e alvenaria, concreto, norma, fundações) veio do
protótipo e foi convertido para TypeScript estrito com resultado idêntico ao da versão 0.11.0, conferido contra a
cópia congelada em `packages/core/test/legado`. Ele mantém as unidades internas do protótipo; as funções de
referência em MPa/kN·m ficam em `packages/core/src` fora dessa pasta.

## Testes

- **Valores de referência**: exemplos calculados à mão e tabelas do manual Parsekian & Medeiros (Tabela 3.2 e 20.1).
- **Equivalência**: o motor e as funções do core são comparados com a cópia congelada do protótipo 0.11.0 (`packages/core/test/legado`), campo a campo.
- **Caracterização**: `prototipo/test/__snapshots__` guarda o resultado completo dos projetos-exemplo. Mudança de
  snapshot é mudança de resultado de cálculo: revisar e justificar no PR (`npx vitest run -u` para aceitar).

## Licença

Copyright (C) 2026 HXF.

Este programa é software livre: você pode redistribuí-lo e modificá-lo nos termos da GNU General Public License,
versão 3 ou (a seu critério) qualquer versão posterior, publicada pela Free Software Foundation. Ele é distribuído
na esperança de ser útil, mas SEM NENHUMA GARANTIA, nem mesmo a garantia implícita de COMERCIABILIDADE ou de
ADEQUAÇÃO A UM FIM ESPECÍFICO. Veja o texto completo em [`LICENSE`](LICENSE).
