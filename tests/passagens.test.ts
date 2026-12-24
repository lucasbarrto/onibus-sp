import { describe, expect, it } from "vitest";
import { atualizarPassagens, memoriaVazia, passouHa } from "../src/core/passagens";

const MIN = 60000;
const bus = (prefixo: string, minutos: number, aoVivo = true) => ({ linha: "8000-10", destino: "Lapa", sentido: 1 as const, minutos, aoVivo, veiculo: { prefixo, acessivel: true, lat: 0, lon: 0 } });

describe("ônibus que passou", () => {
  it("sumiu quando estava chegando: passou, e some depois de 2 min", () => {
    let m = atualizarPassagens(memoriaVazia(), [bus("a", 0), bus("b", 12)], true, 0);
    expect(m.passaram).toEqual([]);
    m = atualizarPassagens(m, [bus("b", 12)], true, 20000);
    expect(m.passaram.map((p) => passouHa(p, 20000))).toEqual([0]);
    m = atualizarPassagens(m, [bus("b", 11)], true, 1.2 * MIN);
    expect(m.passaram.map((p) => passouHa(p, 1.2 * MIN))).toEqual([1]);
    m = atualizarPassagens(m, [bus("b", 10)], true, 2.5 * MIN);
    expect(m.passaram.map((p) => passouHa(p, 2.5 * MIN))).toEqual([2]);
    expect(atualizarPassagens(m, [], true, 3 * MIN).passaram).toEqual([]);
  });
  it("ônibus longe que sumiu não conta como passagem", () => {
    const m = atualizarPassagens(memoriaVazia(), [bus("a", 9)], true, 0);
    expect(atualizarPassagens(m, [], true, 20000).passaram).toEqual([]);
  });
  it("com o ao vivo fora do ar, não inventa passagem e retoma depois", () => {
    let m = atualizarPassagens(memoriaVazia(), [bus("a", 1)], true, 0);
    m = atualizarPassagens(m, [], false, 20000);
    expect(m.passaram).toEqual([]);
    expect(atualizarPassagens(m, [bus("a", 1)], true, 40000).passaram).toEqual([]);
  });
  it("se o ônibus reaparece chegando, desfaz; se reaparece na próxima volta, mantém", () => {
    let m = atualizarPassagens(memoriaVazia(), [bus("a", 1)], true, 0);
    m = atualizarPassagens(m, [], true, 20000);
    expect(atualizarPassagens(m, [bus("a", 1)], true, 40000).passaram).toEqual([]);
    expect(atualizarPassagens(m, [bus("a", 50)], true, 40000).passaram).toHaveLength(1);
  });
  it("app fechado por muito tempo não mostra passagem velha", () => {
    const m = atualizarPassagens(memoriaVazia(), [bus("a", 1)], true, 0);
    expect(atualizarPassagens(m, [], true, 30 * MIN).passaram).toEqual([]);
  });
});
