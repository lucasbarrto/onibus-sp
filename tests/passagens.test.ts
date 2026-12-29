import { describe, expect, it } from "vitest";
import { atualizarPassagens as atualizar, comChegando, memoriaVazia, passouHa, type Memoria } from "../src/core/passagens";
import { distancia } from "../src/core/geo";
import type { Chegada } from "../src/core/tipos";

const MIN = 60000;
const PONTO = { lat: -23.68, lon: -46.7 };
const atualizarPassagens = (m: Memoria, c: Chegada[], vivo: boolean, agora: number) => atualizar(m, c, vivo, agora, PONTO);
const bus = (prefixo: string, minutos: number, metros = 0): Chegada => ({ linha: "8000-10", destino: "Lapa", sentido: 1 as const, minutos, aoVivo: true, veiculo: { prefixo, acessivel: true, lat: PONTO.lat + metros / 111195, lon: PONTO.lon } });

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
  it("caso real: some da lista a 640 m e a 420 m, e segue como Já até dar tempo de chegar", () => {
    for (const [minutos, metros, chega] of [[1, 640, 128], [0, 420, 84], [2, 640, 128]] as const) {
      let m = atualizarPassagens(memoriaVazia(), [bus("a", minutos, metros)], true, 0);
      for (let s = 10; s < chega; s += 10) {
        m = atualizarPassagens(m, [], true, s * 1000);
        expect([m.passaram.length, m.chegando.length, m.chegando[0]!.minutos <= 2]).toEqual([0, 1, true]);
      }
      m = atualizarPassagens(m, [], true, (chega + 5) * 1000);
      expect([m.passaram.length, m.chegando.length]).toEqual([1, 0]);
    }
  });
  it("nunca segura um ônibus sumido por mais de 3 min", () => {
    const m = atualizarPassagens(memoriaVazia(), [bus("a", 1, 9000)], true, 0);
    expect(atualizarPassagens(m, [], true, 3 * MIN).chegando).toEqual([]);
  });
  describe("com o GPS da linha", () => {
    const gps = (metros: number, s: number) => new Map([["a|8000-10|1", { lat: PONTO.lat + metros / 111195, lon: PONTO.lon, visto: new Date(s * 1000).toISOString() }]]);
    const passo = (m: Memoria, metros: number, s: number, outros: Chegada[] = []) => atualizar(m, outros, true, s * 1000, PONTO, gps(metros, s));
    it("preso no trânsito não vira passagem, mesmo com outro da linha logo atrás; só depois de cruzar o ponto", () => {
      let m = atualizar(memoriaVazia(), [bus("a", 1, 384), bus("b", 3, 700)], true, 0, PONTO);
      for (const [s, metros] of [[40, 249], [120, 240], [200, 200], [280, 60]] as const) {
        m = passo(m, metros, s, [bus("b", 1, 480)]);
        expect([m.passaram.length, m.chegando.length]).toEqual([0, 1]);
        expect(distancia(m.chegando[0]!.veiculo!, PONTO)).toBeCloseTo(metros, 0);
      }
      m = passo(m, -150, 320, [bus("b", 1, 480)]);
      expect([m.passaram.map((p) => p.id), m.chegando.length]).toEqual([["a|8000-10|1"], 0]);
    });
    it("percebe a passagem quando o GPS pula o ponto", () => {
      const m = atualizar(memoriaVazia(), [bus("a", 0, 200)], true, 0, PONTO);
      expect(passo(m, -120, 20).passaram).toHaveLength(1);
    });
    it("GPS parado há mais de 2 min não conta: volta a estimar", () => {
      const m = atualizar(memoriaVazia(), [bus("a", 1, 384)], true, 0, PONTO);
      expect(atualizar(m, [], true, 150000, PONTO, gps(249, 10)).passaram).toHaveLength(1);
    });
  });
  it("não repete o mesmo ônibus como horário estimado", () => {
    const m = atualizarPassagens(atualizarPassagens(memoriaVazia(), [bus("a", 1, 400)], true, 0), [], true, 10000);
    const est = (minutos: number) => ({ ...bus("", minutos), aoVivo: false, veiculo: undefined });
    expect(comChegando([est(1), est(30)], m).map((c) => [c.minutos, c.aoVivo])).toEqual([[1, true], [30, false]]);
  });
});
