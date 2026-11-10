# Instruções para agentes

- Idioma do código, comentários, mensagens e documentação: português (pt-BR). Números exibidos com vírgula decimal.
- Lógica de cálculo nova vai em `packages/core` (TypeScript estrito), nunca na interface. Cite o item da norma ou do
  manual no comentário da função.
- Respeite a convenção de unidades de `packages/core/src/unidades.ts`.
- Toda função de cálculo precisa de teste com valor de referência (conta à mão, tabela de norma ou livro). Ao mexer no
  motor (`packages/core/src/motor`), os testes de equivalência com a cópia congelada 0.11.0 (`test/legado`) devem
  continuar passando; se a mudança for intencional (correção de cálculo), ajuste o teste e explique no PR. Ao trocar
  uma conta do motor por uma função do core, só faça se o resultado for idêntico bit a bit (conversões de unidade
  mudam a última casa: nesse caso mantenha a conta do motor e cite a função do core no comentário).
- Critério do revisor: no concreto armado (complementar neste programa), preferir a hipótese conservadora.
- Não atualize snapshots de caracterização sem explicar no PR qual resultado mudou e por quê.
- Rode `npm run check` antes de commitar. Trabalhe em branch; `main` só por PR.
- O revisor técnico (engenheiro civil responsável) aprova qualquer mudança de critério normativo.
