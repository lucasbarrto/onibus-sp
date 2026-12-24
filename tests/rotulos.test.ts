import { describe, expect, it } from "vitest";
import { posicionarRotulos } from "../src/core/rotulos";
const m = (id: string, x: number, y: number) => ({ id, x, y, l: 90, a: 26 });

describe("etiquetas no mapa", () => {
  it("sozinha, fica acima da bolinha", () => expect(posicionarRotulos([m("a", 100, 100)]).get("a")).toEqual([0, -23]));
  it("nunca encavala etiquetas nem cobre o ponto", () => {
    const itens = Array.from({ length: 14 }, (_, i) => m(String(i), 100 + (i * 37) % 160, 100 + (i * 53) % 120));
    const ponto = { x: 150, y: 150, l: 30, a: 30 };
    const r = posicionarRotulos(itens, [ponto]);
    const caixas = itens.flatMap((i) => { const d = r.get(i.id); return d ? [{ x: i.x + d[0] - 45, y: i.y + d[1] - 13, l: 90, a: 26 }] : []; });
    expect(caixas.length).toBeGreaterThan(3);
    const todas = [ponto, ...caixas];
    todas.forEach((p, i) => todas.slice(i + 1).forEach((q) => expect(p.x < q.x + q.l && q.x < p.x + p.l && p.y < q.y + q.a && q.y < p.y + p.a).toBe(false)));
  });
  it("sem espaço, esconde a de menor prioridade", () => {
    const r = posicionarRotulos(Array.from({ length: 12 }, (_, i) => m(String(i), 100, 100 + i)));
    expect(r.get("0")).not.toBeNull();
    expect([...r.values()].filter((v) => v === null).length).toBeGreaterThan(0);
  });
});
