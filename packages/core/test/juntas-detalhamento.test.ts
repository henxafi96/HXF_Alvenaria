/**
 * Lote 2 do plano Bastos: juntas de controle e de dilatação (NBR 16868-1, 10.2) e disposições construtivas (seção 12).
 * Valores de referência: Tabela 10 da norma e os exemplos 10.4.7 de Bastos (detalhamento das vigas).
 */
import {describe, expect, it} from 'vitest';
import {readFileSync} from 'node:fs';
import {espacamentoMaximoJuntaControle, taxaArmaduraHorizontal, lerBarraTexto, verificarCobrimento, verificarArmaduraMaxima, verificarDiametro,
  verificarEspacoEntreBarras, verificarAncoragemApoio, verificarArmaduraMinimaParede, areaGrauteCanaleta, areaGrauteFuro, paredeDoBloco} from '../src';
import {padraoDe, premissa} from '../src/premissas';
import * as N from '../src/motor/index';
import {notasDeProjeto} from '../src/exportacao/notas';

describe('juntas verticais de controle (Tabela 10)', () => {
  const base = {material: 'concreto' as const, externa: true, t: 14, taxaHorizontal: 0, abertura: false, curadoVapor: true};
  it('valores da tabela, sem reduções', () => {
    expect(espacamentoMaximoJuntaControle(base)).toBe(7);
    expect(espacamentoMaximoJuntaControle({...base, t: 11.5})).toBe(6);
    expect(espacamentoMaximoJuntaControle({...base, taxaHorizontal: 0.0004})).toBe(9);
    expect(espacamentoMaximoJuntaControle({...base, externa: false, taxaHorizontal: 0.0004, t: 9})).toBe(12);
    expect(espacamentoMaximoJuntaControle({...base, material: 'ceramico'})).toBe(10);
    expect(espacamentoMaximoJuntaControle({...base, material: 'ceramico', externa: false, t: 9})).toBe(10);
  });
  it('nota 1: abertura reduz 15 %; notas 2 e 3: concreto não curado a vapor reduz 20 % ou 30 % (no lugar da nota 1)', () => {
    expect(espacamentoMaximoJuntaControle({...base, abertura: true})).toBeCloseTo(7 * 0.85, 12);
    expect(espacamentoMaximoJuntaControle({...base, curadoVapor: false})).toBeCloseTo(7 * 0.8, 12);
    expect(espacamentoMaximoJuntaControle({...base, curadoVapor: false, abertura: true})).toBeCloseTo(7 * 0.7, 12);
    expect(espacamentoMaximoJuntaControle({...base, material: 'ceramico', curadoVapor: false, abertura: true})).toBeCloseTo(10 * 0.85, 12);
  });
  it('taxa horizontal: respaldo 1Ø10 numa parede de 280 × 14 = 0,02 %; com mais uma cinta, 0,04 %', () => {
    expect(taxaArmaduraHorizontal(0.785, 280, 14)).toBeCloseTo(0.0002, 4);
    expect(taxaArmaduraHorizontal(2 * 0.785, 280, 14)).toBeGreaterThanOrEqual(0.0004);
  });
  it('lê a especificação da barra', () => {
    expect(lerBarraTexto('1Ø10')!.A).toBeCloseTo(0.785, 3);
    expect(lerBarraTexto('2Ø12,5 CA-50')).toMatchObject({n: 2, phi: 12.5});
    expect(lerBarraTexto('treliça')).toBeNull();
  });
});

describe('disposições construtivas (seção 12)', () => {
  it('12.1: Bastos 10.4.7, ex. 1, verga cerâmica com Ø8 e CG a 4,4 cm da face → 1,5 cm de graute; com cob = 4 e Ø10, 1,0 cm', () => {
    expect(verificarCobrimento(4.4, 8).ok).toBe(true);
    const v = verificarCobrimento(4, 10); expect(v.ok).toBe(false); expect(v.txt).toMatch(/= 1 cm < 1,5/);
    // parede do bloco do fabricante (campo da configuração): 1,5 cm → 4 − 0,5 − 1,5 = 2 cm
    expect(verificarCobrimento(4, 10, 1.5).ok).toBe(true);
    expect(verificarCobrimento(5, 10).ok).toBe(true);
  });
  it('12.3: Bastos 10.4.7, ex. 3, 3Ø10 (2,40 cm²) em 156,8 cm² de graute = 1,5 % ≤ 8 %', () => {
    expect(verificarArmaduraMaxima(2.40, 156.8, 'canaleta').txt).toMatch(/1,5 %/);
    expect(verificarArmaduraMaxima(13, 156.8, 'canaleta').ok).toBe(false);
    // estimativas: canaleta 14×19 e furo 14 × 20 com A_líq/A_br = 0,5
    expect(areaGrauteCanaleta(14, 19, 0.5)).toBe(133); expect(areaGrauteFuro(14, 20, 0.5)).toBe(140);
  });
  it('12.4: 6,3 mm na junta, 25 mm nos demais casos', () => {
    expect(verificarDiametro(6, true).ok).toBe(true); expect(verificarDiametro(8, true).ok).toBe(false); expect(verificarDiametro(25, false).ok).toBe(true);
  });
  it('12.5: Bastos 10.4.7, ex. 2, espaço livre mínimo 2,0 cm; 2Ø10 cabem no bloco de 14, não no de 9', () => {
    // úteis no 14: 14 − 5 − 3 = 6 cm; livre = 6 − 2 = 4 cm ≥ max(1,45; 1,5; 2,0) = 2,0
    expect(verificarEspacoEntreBarras(2, 10, 14)).toMatchObject({ok: true}); expect(verificarEspacoEntreBarras(2, 10, 14).txt).toMatch(/livre 4 cm ≥ 2 cm/);
    expect(verificarEspacoEntreBarras(2, 10, 9).ok).toBe(false);
    expect(verificarEspacoEntreBarras(1, 10, 9).ok).toBe(true);
  });
  it('12.7.3: apoio de 30 cm ancora até Ø12,5 (15 cm ≥ 12·Φ); Ø16 pede 19,2 cm', () => {
    expect(verificarAncoragemApoio(30, 12.5).ok).toBe(true); expect(verificarAncoragemApoio(30, 16).ok).toBe(false);
  });
  it('12.2: parede de 14 cm fora do plano, 0,10 % = 1,4 cm²/m, ou 1,4 vez a necessária', () => {
    expect(verificarArmaduraMinimaParede(1.4, 0.2, 14).ok).toBe(true);
    expect(verificarArmaduraMinimaParede(0.42, 0.3, 14).ok).toBe(true);
    expect(verificarArmaduraMinimaParede(0.42, 0.35, 14).ok).toBe(false);
  });
});

describe('avisos no motor e notas', () => {
  const rodar = (nome: string, calc: Record<string, unknown> = {}, config: Record<string, unknown> = {}): any => {
    const S: any = N.migrate(JSON.parse(readFileSync(new URL(`../../../prototipo/test/fixtures/${nome}.json`, import.meta.url), 'utf8')));
    S.calc = {...S.calc, ...calc}; S.config = {...S.config, ...config};
    const RES: any = {}; for (const f of S.floors) RES[f.id] = N.paginate(N.floorView(S, f));
    return {S, C: (N as any).calcStructure(S, RES)};
  };
  const juntas = (C: any) => C.warnings.filter((w: string) => /juntas verticais de controle/.test(w));
  it('fachada de 6 m em bloco de concreto não curado a vapor, com janela: limite de 4,9 m', () => {
    const {C} = rodar('casa-29'), J = juntas(C);
    expect(J.length).toBeGreaterThan(0); expect(J[0]).toMatch(/P1: parede de 6 m .* 4,9 m .*não curado a vapor/);
    // com armadura horizontal de 0,04 % o limite passaria a 6,3 m: o aviso sugere as cintas
    expect(J[0]).toMatch(/o limite passa a 6,3 m/);
  });
  it('curado a vapor: 7·0,85 = 5,95 m, a fachada de 6 m ainda passa do limite; cerâmico: 8,5 m, sem aviso', () => {
    expect(juntas(rodar('casa-29', {}, {curadoVapor: true}).C)[0]).toMatch(/5,95 m/);
    expect(juntas(rodar('casa-29', {}, {system: 'ceramico'}).C)).toHaveLength(0);
  });
  it('cobrimento das vergas: cob = 4 cm com Ø10 sai num aviso só, com a lista das vergas; cob = 5 cm passa', () => {
    const cob = (C: any) => C.warnings.filter((w: string) => /Detalhamento .*cobrimento/.test(w));
    expect(cob(rodar('casa-29', {cob: 4}).C).length).toBeGreaterThan(0);
    expect(cob(rodar('casa-29', {cob: 4}).C)[0]).toMatch(/em \d+ peças/);
    expect(cob(rodar('casa-29', {cob: 5}).C)).toHaveLength(0);
  });
  it('campo da parede do bloco: config, senão família, senão 2,5 cm; cob = 4 com parede de 1,5 cm passa', () => {
    expect(paredeDoBloco({}, null)).toBe(2.5); expect(paredeDoBloco({}, {paredeBloco: 1.2})).toBe(1.2); expect(paredeDoBloco({paredeBloco: 1.8}, {paredeBloco: 1.2})).toBe(1.8);
    expect(padraoDe({config: {family: '39', system: 'bloco'}} as any, premissa('config.paredeBloco')!)).toBe(2.5);
    const cob = (C: any) => C.warnings.filter((w: string) => /Detalhamento .*cobrimento/.test(w));
    expect(cob(rodar('casa-29', {cob: 4}, {paredeBloco: 1.5}).C)).toHaveLength(0);
  });
  it('tijolo ecológico fica fora dos avisos de juntas e de detalhamento (caso à parte, revisor, 22/11/2026)', () => {
    const {C} = rodar('eco-125');
    expect(C.warnings.some((w: string) => /juntas verticais de controle|Detalhamento/.test(w))).toBe(false);
  });
  it('desligado (avisosConstrutivos = false): sem avisos de juntas nem de detalhamento', () => {
    const {C} = rodar('casa-29', {avisosConstrutivos: false, cob: 4});
    expect(C.warnings.some((w: string) => /junta|Detalhamento/.test(w))).toBe(false);
  });
  it('notas: cortes e tubulações (10.2.1); treliça nas juntas com proteção contra corrosão (12.1 e 12.4)', () => {
    const alv = {levels: [{name: 'Térreo', spec: {fbk: 6, fa: 6, fgk: 20}}]};
    const n1 = notasDeProjeto({config: {system: 'bloco'}, calc: {armPref: 'barras'}}, alv);
    expect(n1.some(n => /cortes nem rasgos .* 10\.2\.1/.test(n))).toBe(true); expect(n1.some(n => /treliças/.test(n))).toBe(false);
    const n2 = notasDeProjeto({config: {system: 'bloco'}, calc: {armPref: 'trelica'}, conc: {caa: 'I'}}, alv);
    expect(n2.some(n => /treliças .* 6,3 mm .* classe de agressividade I/.test(n))).toBe(true);
  });
});
