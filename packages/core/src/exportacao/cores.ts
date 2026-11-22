/** Cores do DXF: a cor ACI (índice do AutoCAD) mais próxima de uma cor RGB. */

/**
 * Cor ACI (paleta padrão do AutoCAD) mais próxima de uma cor RGB 0–1: matizes de 15 em 15° (índices 10 a 249,
 * cinco níveis de valor, cheios e meio saturados) e cinzas 250 a 255. Aproximação da paleta, suficiente para o
 * preenchimento das faces das vistas 3D.
 */
export function aciMaisProximo(c: readonly number[]): number {
  const alvo = c.map(v => v * 255);
  let melhor = 7, dist = Infinity;
  const testa = (i: number, r: number, g: number, b: number) => { const e = (r - alvo[0]!) ** 2 + (g - alvo[1]!) ** 2 + (b - alvo[2]!) ** 2; if (e < dist) { dist = e; melhor = i; } };
  for (let i = 10; i <= 249; i++) {
    const h = Math.floor((i - 10) / 10) * 15, k = i % 10, V = [255, 255, 165, 165, 127, 127, 76, 76, 38, 38][k]!, S = k % 2 ? 0.5 : 1;
    const f = (n: number) => { const q = (n + h / 60) % 6; return V * (1 - S * Math.max(0, Math.min(1, Math.min(q, 4 - q)))); };
    testa(i, f(5), f(3), f(1));
  }
  [51, 91, 132, 173, 214, 255].forEach((v, j) => testa(250 + j, v, v, v));
  return melhor;
}
