/* V₀ pelo município: interpolação entre isopletas (NBR 6123:2023, 5.1 e Figura 1) e busca de municípios. */
import {describe, expect, it} from 'vitest';
import {v0PorCoordenada, lerMunicipios, buscarMunicipios, semAcento, UFS, criarProjeto, respostasPadrao, resumoAssistente, type Isopleta} from '../src';
import {MUNICIPIOS_BRUTO} from '../src/norma/municipios';

// isopletas retas ao longo de paralelos, de 50° W a 40° W: 1° de latitude = 6371·π/180 = 111,19 km
const reta = (v: number, lat: number): Isopleta => ({v, pts: [[lat, -50], [lat, -40]]});
const KM = 6371 * Math.PI / 180;

describe('v0PorCoordenada', () => {
  const I = [reta(40, -10), reta(45, -12)];
  it('entre duas isopletas: V₀ = 40 + 5·d_A/(d_A + d_B) = 40 + 5·0,5/2,0 = 41,25 → sugere 42 (para cima)', () => {
    const s = v0PorCoordenada(-10.5, -45, I)!;
    expect(s.A.v).toBe(40); expect(s.A.d).toBeCloseTo(0.5 * KM, 6);
    expect(s.B!.v).toBe(45); expect(s.B!.d).toBeCloseTo(1.5 * KM, 6);
    expect(s.v).toBeCloseTo(41.25, 9); expect(s.V0).toBe(42);
  });
  it('no meio exato: 42,5 → 43; sobre a isopleta: o valor dela, sem arredondar para cima', () => {
    expect(v0PorCoordenada(-11, -45, I)!.v).toBeCloseTo(42.5, 9);
    expect(v0PorCoordenada(-11, -45, I)!.V0).toBe(43);
    expect(v0PorCoordenada(-12, -45, I)!.V0).toBe(45);
  });
  it('além da última isopleta vale o valor dela', () => {
    expect(v0PorCoordenada(-9, -45, I)).toMatchObject({v: 40, V0: 40, B: null});
    expect(v0PorCoordenada(-14, -45, I)).toMatchObject({v: 45, V0: 45, B: null});
  });
  it('não interpola com a isopleta que está atrás da mais próxima (35 a 0,6° do ponto, do outro lado da de 40)', () => {
    const J = [reta(35, -9.5), reta(40, -10), reta(45, -13)];
    const s = v0PorCoordenada(-10.1, -45, J)!;
    expect(s.B!.v).toBe(45); // a de 35 está mais perto (0,6°) mas o caminho até ela cruza a de 40
    expect(s.v).toBeCloseTo(40 + 5 * 0.1 / (0.1 + 2.9), 9);
    expect(s.V0).toBe(41);
  });
  it('dentro de uma curva fechada vale o valor da curva', () => {
    const anel: Isopleta = {v: 50, fechada: true, pts: [[-30, -46], [-30, -44], [-32, -44], [-32, -46], [-30, -46]]};
    expect(v0PorCoordenada(-31, -45, [reta(45, -25), anel])).toMatchObject({V0: 50, B: null});
    expect(v0PorCoordenada(-28, -45, [reta(45, -25), anel])!.v).toBeCloseTo(50 - 5 * 2 / 5, 9) // 2° até o anel, 3° até a de 45;
  });
  it('sem isopletas, ou longe de todas, não sugere', () => {
    expect(v0PorCoordenada(-10, -45, [])).toBeNull();
    expect(v0PorCoordenada(40, 10, I)).toBeNull();
  });
});

describe('municípios (IBGE)', () => {
  const M = lerMunicipios(MUNICIPIOS_BRUTO);
  it('todos os municípios, nas 27 UFs, com coordenadas dentro do Brasil', () => {
    expect(M.length).toBeGreaterThanOrEqual(5570);
    expect(new Set(M.map(m => m.uf)).size).toBe(27);
    expect(UFS.map(u => u[0]).sort()).toEqual([...new Set(M.map(m => m.uf))].sort());
    for (const m of M) { expect(m.lat).toBeGreaterThan(-34); expect(m.lat).toBeLessThan(6); expect(m.lon).toBeGreaterThan(-74); expect(m.lon).toBeLessThan(-28); }
  });
  it('busca sem acento e sem caixa, exato antes de prefixo, filtrada pela UF', () => {
    expect(semAcento(' São Paulo ')).toBe('sao paulo');
    expect(buscarMunicipios(M, 'sao paulo', 'SP')[0]).toMatchObject({nome: 'São Paulo', uf: 'SP'});
    const poa = buscarMunicipios(M, 'PORTO ALEGRE', 'RS')[0]!;
    expect(poa.nome).toBe('Porto Alegre'); expect(poa.lat).toBeCloseTo(-30.03, 1); expect(poa.lon).toBeCloseTo(-51.23, 1);
    expect(buscarMunicipios(M, 'bom jesus').length).toBeGreaterThan(3); // vários estados
    expect(buscarMunicipios(M, 'bom jesus', 'PI').every(m => m.uf === 'PI')).toBe(true);
    expect(buscarMunicipios(M, '')).toEqual([]);
  });
});

describe('assistente com o local da obra', () => {
  it('guarda município e UF em meta.local e mostra no resumo', () => {
    const r = {...respostasPadrao(), municipio: 'Porto Alegre', uf: 'RS', V0: 46};
    const S: any = criarProjeto(r, (() => { let k = 0; return () => 'x' + ++k; })());
    expect(S.meta.local).toEqual({municipio: 'Porto Alegre', uf: 'RS'});
    expect(S.calc.V0).toBe(46);
    expect(resumoAssistente(r)).toContainEqual(['Local da obra', 'Porto Alegre/RS']);
    expect((criarProjeto(respostasPadrao(), () => 'y') as any).meta.local).toBeUndefined();
  });
});

describe('isopletas digitalizadas (NBR 6123:2023, Figura 1): pontos de controle', () => {
  const M = lerMunicipios(MUNICIPIOS_BRUTO);
  const v0 = (nome: string, uf: string) => { const m = M.find(x => x.nome === nome && x.uf === uf)!; return v0PorCoordenada(m.lat, m.lon)!; };
  // faixa entre as isopletas em que a cidade fica na figura (leitura visual do mapa)
  it.each([
    ['Belém', 'PA', 30, 30], ['Fortaleza', 'CE', 30, 30], ['Recife', 'PE', 30, 30], ['Salvador', 'BA', 30, 30], ['Porto Velho', 'RO', 30, 30],
    ['Palmas', 'TO', 30, 30], ['Boa Vista', 'RR', 35, 35], ['Manaus', 'AM', 30, 35], ['Brasília', 'DF', 35, 35],
    ['Cuiabá', 'MT', 30, 35], ['Goiânia', 'GO', 30, 35], ['Belo Horizonte', 'MG', 30, 35], ['Rio de Janeiro', 'RJ', 30, 35], ['Vitória', 'ES', 30, 35],
    ['São Paulo', 'SP', 35, 40], ['Curitiba', 'PR', 40, 45], ['Florianópolis', 'SC', 40, 45], ['Campo Grande', 'MS', 40, 45],
    ['Porto Alegre', 'RS', 40, 50], ['Cascavel', 'PR', 45, 50], ['Foz do Iguaçu', 'PR', 50, 50]
  ])('%s/%s entre %i e %i m/s', (nome, uf, min, max) => {
    const s = v0(nome, uf);
    expect(s.v).toBeGreaterThanOrEqual(min); expect(s.v).toBeLessThanOrEqual(max);
  });
  it('Brasília fica dentro da curva fechada de 35 e Foz do Iguaçu além da de 50', () => {
    expect(v0('Brasília', 'DF')).toMatchObject({V0: 35, B: null});
    expect(v0('Foz do Iguaçu', 'PR')).toMatchObject({V0: 50, B: null});
  });
  it('todos os municípios recebem sugestão entre 30 e 50 m/s', () => {
    for (const m of M) { const s = v0PorCoordenada(m.lat, m.lon); expect(s, m.nome).not.toBeNull(); expect(s!.V0).toBeGreaterThanOrEqual(30); expect(s!.V0).toBeLessThanOrEqual(50); }
  });
});
