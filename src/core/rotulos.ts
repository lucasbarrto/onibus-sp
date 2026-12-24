export interface Caixa { x: number; y: number; l: number; a: number }
export interface Marcado { id: string; x: number; y: number; l: number; a: number }
const bate = (p: Caixa, q: Caixa) => p.x < q.x + q.l && q.x < p.x + p.l && p.y < q.y + q.a && q.y < p.y + p.a;

/**
 * Escolhe onde pôr a etiqueta de cada bolinha sem cobrir outra etiqueta, outra bolinha ou um obstáculo (em pixels).
 * A ordem da lista é a prioridade. Devolve o deslocamento do centro da etiqueta, ou null se não couber.
 */
export function posicionarRotulos(itens: Marcado[], obstaculos: Caixa[] = []): Map<string, [number, number] | null> {
  const bolinhas = itens.map((i) => ({ id: i.id, x: i.x - 7, y: i.y - 7, l: 14, a: 14 }));
  const postas: Caixa[] = [...obstaculos];
  const saida = new Map<string, [number, number] | null>();
  for (const i of itens) {
    const h = i.l / 2 + 11, v = i.a / 2 + 10;
    const opcoes: [number, number][] = [[0, -v], [h, 0], [-h, 0], [0, v], [h - 6, -v], [-h + 6, -v], [h - 6, v], [-h + 6, v]];
    const livre = opcoes.find(([dx, dy]) => {
      const c = { x: i.x + dx - i.l / 2, y: i.y + dy - i.a / 2, l: i.l, a: i.a };
      if (postas.some((p) => bate(p, c)) || bolinhas.some((b) => b.id !== i.id && bate(b, c))) return false;
      postas.push(c);
      return true;
    });
    saida.set(i.id, livre ?? null);
  }
  return saida;
}
