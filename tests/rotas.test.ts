import { describe, expect, it } from "vitest";
import { ajustarRota, organizarRotas, pontosParaConsultar } from "../src/core/rotas";
import { etapasCom, lerLugares, salvarCaminho, separarChegadas, type Caminho } from "../src/core/trajetos";
import { linhasQueServem, type TStopTime } from "../src/core/transitous";
import type { Chegada, Rota, Trecho } from "../src/core/tipos";

const T0 = Date.parse("2026-12-29T11:00:00Z");
const as = (min: number) => new Date(T0 + min * 60000).toISOString();
const min = (iso: string) => (Date.parse(iso) - T0) / 60000;
const p = (id: string, lon = -46.6) => ({ id, nome: id, lat: -23.5, lon });
const base = { de: "", para: "", desenho: { pontos: "", precisao: 6 } };
const pe = (a: number, b: number): Trecho => ({ ...base, tipo: "a-pe", inicio: as(a), fim: as(b), minutos: b - a, metros: 100 });
const bus = (linha: string, a: number, b: number, sobe = "A", desce = "B"): Trecho => ({ ...base, tipo: "onibus", linha, sentido: 1, inicio: as(a), fim: as(b), minutos: b - a, pontoId: sobe, pontos: [p(sobe), p(desce)] });
const rota = (...trechos: Trecho[]): Rota => ({ inicio: trechos[0]!.inicio, fim: trechos.at(-1)!.fim, minutos: min(trechos.at(-1)!.fim) - min(trechos[0]!.inicio), trocas: trechos.filter((t) => t.tipo !== "a-pe").length - 1, metrosAPe: 100, trechos });
const vem = (linha: string, minutos: number, prefixo: string): Chegada => ({ linha, minutos, sentido: 1, destino: "", aoVivo: true, veiculo: { prefixo, acessivel: true, lat: 0, lon: 0 } });

describe("tempo da rota", () => {
  it("usa o ônibus que dá tempo de pegar e o tempo real dele até a descida", () => {
    const r = ajustarRota(rota(pe(4, 10), bus("1", 10, 40), pe(40, 45)), new Map([["A", [vem("1", 3, "x"), vem("1", 14, "y")]], ["B", [vem("1", 20, "x"), vem("1", 32, "y")]]]), T0);
    // O das 3 passa antes de chegar ao ponto (6 min a pé). O das 14 leva 18 min, e não os 30 da tabela.
    expect([min(r.inicio), min(r.fim), r.minutos, r.aoVivo]).toEqual([8, 37, 29, true]);
    expect(r.trechos.map((t) => [min(t.inicio), min(t.fim)])).toEqual([[8, 14], [14, 32], [32, 37]]);
  });
  it("sem previsão para aquele ônibus, usa o ritmo dos outros da linha agora", () => {
    const vivo = new Map([["A", [vem("1", 5, "x"), vem("1", 10, "y"), vem("1", 30, "z")]], ["B", [vem("1", 55, "x"), vem("1", 58, "y")]]]);
    // A pessoa só pega o das 30, que não tem previsão na descida. Os outros levam 48 e 50 min; a tabela dizia 30.
    expect(ajustarRota(rota(pe(0, 20), bus("1", 20, 50)), vivo, T0).trechos[1]!.minutos).toBe(50);
  });
  it("sem ao vivo, mantém a tabela", () => {
    const x = rota(pe(4, 10), bus("1", 10, 40), pe(40, 45)), r = ajustarRota(x, new Map(), T0);
    expect([r.inicio, r.fim, r.minutos, r.aoVivo]).toEqual([x.inicio, x.fim, 41, undefined]);
  });
  it("se o primeiro ônibus atrasa, a troca perdida conta uma espera nova", () => {
    const r = ajustarRota(rota(pe(0, 2), bus("1", 2, 12), pe(12, 14), bus("2", 15, 30, "C", "D")), new Map([["A", [vem("1", 20, "x")]]]), T0);
    expect(r.trechos.slice(-1).map((t) => [min(t.inicio), min(t.fim)])).toEqual([[37, 52]]);
  });
  it("não adianta o ônibus da troca só porque a pessoa chegou antes", () => {
    const r = ajustarRota(rota(pe(4, 10), bus("1", 10, 40), bus("2", 42, 50, "B", "C")), new Map([["A", [vem("1", 7, "x")]]]), T0);
    expect([min(r.trechos[2]!.inicio), min(r.fim)]).toEqual([42, 50]);
  });
  it("corrige o metrô lento da tabela, e nunca deixa mais lento", () => {
    // Uns 11,2 km em linha reta: 21 min a 33 km/h.
    const metro = (fim: number): Trecho => ({ ...bus("METRÔ L3", 0, fim), tipo: "trilho", modo: "metro", pontos: [p("a", -46.6), p("b", -46.49)] });
    expect(ajustarRota(rota(metro(38)), new Map(), T0).minutos).toBe(21);
    expect(ajustarRota(rota(metro(15)), new Map(), T0).minutos).toBe(15);
    expect(ajustarRota(rota({ ...metro(38), linha: "CPTM L11" }), new Map(), T0).minutos).toBe(38);
  });
  it("consulta embarque e descida só dos ônibus da próxima hora", () => {
    expect(pontosParaConsultar([rota(bus("1", 5, 20), bus("2", 70, 80, "C", "D")), rota(bus("1", 8, 20))], T0)).toEqual(["A", "B"]);
  });
});

describe("lista de rotas", () => {
  it("põe primeiro quem chega antes, junta horários da mesma rota e tira as que não compensam", () => {
    const r = organizarRotas([rota(bus("lenta", 1, 99)), rota(bus("1", 2, 49)), rota(bus("2", 3, 35)), rota(bus("2", 7, 39)), rota(bus("2", 11, 43)), rota(bus("pior", 2, 36))]);
    expect(r.map((x) => [x.trechos[0]!.linha, x.proximas?.map(min)])).toEqual([["2", [7, 11]]]);
  });
  it("mantém a rota mais demorada se ela tem menos trocas", () => {
    const r = organizarRotas([rota(bus("1", 2, 40)), rota(bus("2", 3, 15), bus("3", 16, 30, "C", "D"))]);
    expect(r.map((x) => x.trechos[0]!.linha)).toEqual(["2", "1"]);
  });
  it("aguenta lista vazia", () => expect(organizarRotas([])).toEqual([]));
});

describe("trajeto por ponto", () => {
  const s = (linha: string, lons: number[], extra = {}): TStopTime => ({ place: { name: "P", stopId: "P", lat: -23.5, lon: -46.6 }, mode: "BUS", headsign: linha, routeShortName: linha, tripId: `t${linha}`, nextStops: lons.map((lon) => ({ name: `${lon}`, stopId: `${lon}`, lat: -23.5, lon })), ...extra });
  it("acha as linhas que param perto da descida e corta os pontos nela", () => {
    const r = linhasQueServem([s("1", [-46.59, -46.58, -46.57]), s("1", [-46.58]), s("2", [-46.55]), s("3", [-46.5815]), s("4", [-46.58], { cancelled: true }), s("5", [])], { lat: -23.5, lon: -46.58 });
    expect(r.map((l) => [l.linha, l.pontos.length])).toEqual([["1", 3], ["3", 2]]);
  });
  const e = (linha: string) => ({ linha, destino: "", pontos: [p("a"), p("b")], desenho: { pontos: "", precisao: 6 } });
  const l = { nome: "Casa", detalhe: "", lat: -23.5, lon: -46.6 };
  const c: Caminho = { de: l, para: l, etapas: [e("1"), { ...e("METRÔ L3"), modo: "metro" }, e("9")] };
  it("junta a linha salva com as que também servem, no mesmo sentido", () => {
    const x = (linha: string, sentido: 1 | 2): Chegada => ({ linha, sentido, destino: "", minutos: 1, aoVivo: false });
    const r = separarChegadas([x("1", 1), x("2", 1), x("2", 2), x("3", 1)], "1", [{ linha: "2", sentido: 1 }]);
    expect(r.servem.map((y) => y.linha + y.sentido)).toEqual(["11", "21"]);
    expect(r.outras).toHaveLength(2);
  });
  it("entrar em outra linha troca só o primeiro ônibus, e metrô não vira viagem com aviso", () => {
    expect(etapasCom(c).map((x) => x.linha)).toEqual(["1", "9"]);
    expect(etapasCom(c, { ...e("2"), sentido: 1 }).map((x) => x.linha)).toEqual(["2", "9"]);
    expect(salvarCaminho([], "T", "ida", c)[0]!.ida).toBe(c);
  });
  it("lê casa e trabalho e ignora o que estiver quebrado", () => {
    expect(lerLugares(JSON.stringify({ casa: l, trabalho: { nome: "x" }, outro: l }))).toEqual({ casa: l });
    for (const ruim of [null, "x", "null", "[]"]) expect(lerLugares(ruim)).toEqual({});
  });
});
