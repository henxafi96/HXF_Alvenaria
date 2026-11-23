/**
 * Motor de cálculo do HXF Alvenaria (paginação, descida de cargas e alvenaria, concreto, norma, fundações),
 * vindo do protótipo e convertido para TypeScript estrito com resultados idênticos à versão 0.11.0.
 * Mantém a interface e as unidades internas do protótipo (cm, kN, kN/cm²); as funções novas e as referências
 * testadas ficam em packages/core/src fora desta pasta.
 */
export * from './paginacao';
export * from './alvenaria';
export * from './concreto';
export * from './norma';
export * from './fundacoes';
export * from './ecologico';
