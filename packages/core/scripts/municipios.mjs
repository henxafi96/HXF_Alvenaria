/*
 * Gera packages/core/src/norma/municipios.ts a partir do CSV de municípios de
 * https://github.com/kelvins/municipios-brasileiros (licença MIT, coordenadas da sede pelo IBGE).
 * Uso: node packages/core/scripts/municipios.mjs caminho/municipios.csv caminho/estados.csv
 */
import {readFileSync, writeFileSync} from 'node:fs';

const [csvMun, csvUf] = process.argv.slice(2);
if (!csvMun || !csvUf) { console.error('uso: node municipios.mjs municipios.csv estados.csv'); process.exit(1); }
const linhas = t => readFileSync(t, 'utf8').replace(/^﻿/, '').trim().split(/\r?\n/).slice(1).map(l => l.split(','));
const uf = new Map(linhas(csvUf).map(c => [c[0], c[1]]));
const mun = linhas(csvMun).map(c => ({nome: c[1], uf: uf.get(c[5]), lat: +c[2], lon: +c[3]}))
  .sort((a, b) => a.uf.localeCompare(b.uf) || a.nome.localeCompare(b.nome, 'pt-BR'));
for (const m of mun) if (!m.uf || /[|;\n]/.test(m.nome) || !Number.isFinite(m.lat) || !Number.isFinite(m.lon)) throw new Error('linha inválida: ' + JSON.stringify(m));
// uma linha por UF: "UF:nome;lat;lon|nome;lat;lon…" (coordenadas com 3 casas, cerca de 100 m)
const porUf = new Map();
for (const m of mun) { if (!porUf.has(m.uf)) porUf.set(m.uf, []); porUf.get(m.uf).push(`${m.nome};${m.lat.toFixed(3)};${m.lon.toFixed(3)}`); }
const corpo = [...porUf].map(([u, l]) => `${u}:${l.join('|')}`).join('\n');
writeFileSync(new URL('../src/norma/municipios.ts', import.meta.url), `/*
 * Sedes dos ${mun.length} municípios brasileiros (nome, UF, latitude e longitude em graus decimais, WGS 84).
 * Fonte: https://github.com/kelvins/municipios-brasileiros (licença MIT, © 2016 Kelvin S. do Prado), com as
 * coordenadas das sedes publicadas pelo IBGE. Arquivo gerado por scripts/municipios.mjs: não editar à mão.
 * Fica fora do índice do core para não pesar no pacote principal: a interface carrega sob demanda.
 */
export const MUNICIPIOS_BRUTO = \`${corpo}\`;
`);
console.log(mun.length, 'municípios,', porUf.size, 'UFs');
