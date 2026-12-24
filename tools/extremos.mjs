/**
 * Primeiro e último ponto de um percurso, a partir dos trechos [de, até] em qualquer ordem.
 * Devolve null quando não dá para saber (circular ou percurso com buraco).
 * @param {[string, string][]} trechos
 * @returns {[string, string] | null}
 */
export function extremos(trechos) {
  const saldo = new Map();
  for (const [de, ate] of trechos) {
    saldo.set(de, (saldo.get(de) ?? 0) + 1);
    saldo.set(ate, (saldo.get(ate) ?? 0) - 1);
  }
  const pontas = [...saldo].filter(([, s]) => s !== 0);
  const inicio = pontas.find(([, s]) => s === 1), fim = pontas.find(([, s]) => s === -1);
  return pontas.length === 2 && inicio && fim ? [inicio[0], fim[0]] : null;
}
