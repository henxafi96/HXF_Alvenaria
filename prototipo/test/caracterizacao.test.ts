// Testes de caracterização: fixam os resultados atuais do protótipo (cálculo v0.11.0) para projetos de referência.
// Se um resultado mudar, o teste falha e mostra a diferença. Mudança intencional (correção de cálculo):
// conferir a diferença e regravar com `npx vitest run -u`, registrando o motivo no commit.
import {describe, it, expect} from 'vitest';
import {readFileSync} from 'node:fs';
import {resumo} from './resumo';
const fx = (n: string) => JSON.parse(readFileSync(new URL(`./fixtures/${n}.json`, import.meta.url), 'utf8'));
const CASOS: [string, ('estaca' | 'sapata' | 'radier')?][] = [['casa-29', 'estaca'], ['sobrado-blc39', 'sapata'], ['escada-patamar', 'radier'], ['eco-125']];
describe('caracterização do protótipo', () => {
  for (const [nome, fund] of CASOS) it(nome, async () => {
    await expect(JSON.stringify(resumo(fx(nome), fund), null, 2)).toMatchFileSnapshot(`./__snapshots__/${nome}.json`);
  });
});
