/** A versão do aplicativo desktop (nome do instalador) acompanha a versão do projeto (package.json da raiz). */
import {expect, it} from 'vitest';
import {readFileSync} from 'node:fs';

const ler = (p: string) => readFileSync(new URL(`../../../${p}`, import.meta.url), 'utf8');
it('tauri.conf.json, Cargo.toml e package.json do desktop com a versão da raiz', () => {
  const v = JSON.parse(ler('package.json')).version;
  expect(JSON.parse(ler('packages/desktop/src-tauri/tauri.conf.json')).version).toBe(v);
  expect(JSON.parse(ler('packages/desktop/package.json')).version).toBe(v);
  expect(ler('packages/desktop/src-tauri/Cargo.toml').match(/^version = "([^"]+)"/m)?.[1]).toBe(v);
});
