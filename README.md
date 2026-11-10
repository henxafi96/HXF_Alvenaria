# HXF Alvenaria

Software de paginação, dimensionamento e detalhamento de alvenaria estrutural (NBR 16868), com concreto armado
complementar (NBR 6118) e fundações (NBR 6122). Escopo atual: edificações de até 3 pavimentos.

## Estrutura

| pasta | conteúdo |
|---|---|
| `packages/core` | `@hxf/core`: motor de cálculo em TypeScript, sem dependência de interface. Destino de toda a lógica nova. |
| `prototipo/src` | protótipo em JS puro (motores + interface), gerado num único HTML. Fonte de verdade enquanto a migração não termina. |
| `prototipo/test` | testes de caracterização (snapshots de projetos-exemplo) e invariantes físicas do protótipo. |

## Comandos

```bash
npm ci
npm run typecheck        # tipos do core e dos testes
npm test                 # vitest: core + protótipo
npm run build:prototipo  # gera prototipo/dist/index.html
npm run check            # tudo acima
```

## Unidades

Convenção única do core (`packages/core/src/unidades.ts`): dimensões em cm, vãos em m, forças em kN, momentos em kN·m,
tensões em MPa, áreas de aço em cm², diâmetros em mm. Conversões ficam dentro das funções.
O protótipo usa internamente kN/cm² e kN·cm no concreto; os testes de equivalência fazem a ponte.

## Testes

- **Valores de referência**: exemplos calculados à mão e tabelas do manual Parsekian & Medeiros (Tabela 3.2 e 20.1).
- **Equivalência**: cada função portada para o core é comparada com a original do protótipo (`prototipo/legacy.mjs`).
- **Caracterização**: `prototipo/test/__snapshots__` guarda o resultado completo dos projetos-exemplo. Mudança de
  snapshot é mudança de resultado de cálculo: revisar e justificar no PR (`npx vitest run -u` para aceitar).
