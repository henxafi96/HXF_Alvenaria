# HXF Alvenaria

Software de paginação, dimensionamento e detalhamento de alvenaria estrutural (NBR 16868), com concreto armado
complementar (NBR 6118) e fundações (NBR 6122). Escopo atual: edificações de até 3 pavimentos.

## Estrutura

| pasta | conteúdo |
|---|---|
| `packages/core/src` | `@hxf/core`: módulos já migrados para TypeScript estrito, sem dependência de interface. Destino de toda a lógica nova. |
| `packages/core/src/motor` | motor herdado do protótipo, em módulos ES (JS): paginação, alvenaria, concreto, norma, fundações. É o código-fonte do cálculo; migra para TypeScript módulo a módulo. |
| `prototipo/src` | interface do protótipo (scripts clássicos). O build empacota o motor e a interface num único HTML. |
| `prototipo/test` | testes de caracterização (snapshots de projetos-exemplo) e invariantes físicas. |

## Comandos

```bash
npm ci
npm run typecheck        # tipos do core e dos testes
npm test                 # vitest: core + protótipo
npm run build:prototipo  # gera prototipo/dist/index.html
npm run fumaca           # abre o HTML no Chrome, carrega o exemplo e percorre as abas
npm run check            # tudo acima
```

## Unidades

Convenção única do core (`packages/core/src/unidades.ts`): dimensões em cm, vãos em m, forças em kN, momentos em kN·m,
tensões em MPa, áreas de aço em cm², diâmetros em mm. Conversões ficam dentro das funções.
O motor herdado usa internamente kN/cm² e kN·cm no concreto; os testes de equivalência fazem a ponte.

## Migração do motor

O motor em `packages/core/src/motor` é verificado pelo TypeScript em modo JS (`scripts/verifica-motor.mjs`): nomes
inexistentes, uso antes da declaração e chamadas com número errado de argumentos derrubam a CI; os demais avisos
(objetos montados dinamicamente) são dívida de migração e caem conforme cada módulo vira TypeScript estrito.

## Testes

- **Valores de referência**: exemplos calculados à mão e tabelas do manual Parsekian & Medeiros (Tabela 3.2 e 20.1).
- **Equivalência**: cada função portada para o core é comparada com a original do motor herdado (`packages/core/src/motor`).
- **Caracterização**: `prototipo/test/__snapshots__` guarda o resultado completo dos projetos-exemplo. Mudança de
  snapshot é mudança de resultado de cálculo: revisar e justificar no PR (`npx vitest run -u` para aceitar).
