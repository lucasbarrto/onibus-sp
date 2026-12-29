import { describe, expect, it } from "vitest";
import linhas from "../src/dados/linhas.json";
import { caixa, dentroDeSP, distancia } from "../src/core/geo";
import { buscarLinhas } from "../src/core/linhas";
import { acharCodigoLinha, chegadasAoVivo, juntarChegadas, minutosEntre } from "../src/core/olhovivo";
import { agruparChegadas } from "../src/core/apresentar";
import { arrumarNome, chegadasPrevistas, codigoSptrans, paraItinerario, paraLugares, paraRotas, pontosPerto, type TLeg, type TStopTime } from "../src/core/transitous";
// @ts-expect-error script .mjs sem tipos
import { extremos } from "../tools/extremos.mjs";

const se = { lat: -23.5505, lon: -46.6333 };
const lugar = (name: string, extra = {}) => ({ name, ...se, ...extra });
const trecho = (mode: string, extra: Partial<TLeg> = {}): TLeg => ({
  mode, from: lugar("START"), to: lugar("END"), startTime: "2026-12-28T11:00:00Z", endTime: "2026-12-28T11:10:00Z",
  duration: 600, legGeometry: { points: "", precision: 6 }, ...extra,
});

describe("geo", () => {
  it("mede distância e monta a caixa", () => {
    expect(distancia(se, { lat: -23.5614, lon: -46.6559 })).toBeCloseTo(2600, -2);
    const c = caixa(se, 600);
    expect(distancia(se, { lat: c.max.lat, lon: se.lon })).toBeCloseTo(600, -1);
    expect(distancia(se, { lat: se.lat, lon: c.max.lon })).toBeCloseTo(600, -1);
  });
  it("recusa lugares fora de São Paulo", () => {
    expect(dentroDeSP(se)).toBe(true);
    expect(dentroDeSP({ lat: -22.9, lon: -43.2 })).toBe(false);
  });
});

describe("transitous", () => {
  it("mostra pontos de ônibus e estações da SPTrans, do mais perto ao mais longe", () => {
    const r = pontosPerto([
      lugar("Longe", { stopId: "br-sao-paulo_2", modes: ["BUS"], lat: -23.553 }),
      lugar("Perto", { stopId: "br-sao-paulo_1", modes: ["BUS"], description: "X Ref.: Praça" }),
      lugar("Metrô", { stopId: "br-sao-paulo_3", modes: ["SUBWAY"] }),
      lugar("Rodoviário", { stopId: "br-flixbus_4", modes: ["BUS"] }),
    ], se);
    expect(r.map((p) => [p.nome, p.modo])).toEqual([["Perto", undefined], ["Metrô", "metro"], ["Longe", undefined]]);
    expect(r[0]!.referencia).toBe("Praça");
  });
  it("descarta partidas canceladas e passadas, e marca o metrô", () => {
    const s = (min: number, extra = {}): TStopTime => ({
      place: lugar("P", { departure: new Date(Date.UTC(2026, 11, 28, 11, min)).toISOString() }),
      mode: "BUS", headsign: "Lapa", routeShortName: "8000-10", tripId: "t", ...extra,
    });
    const r = chegadasPrevistas([s(9), s(5), s(-3), s(6, { cancelled: true }), s(7, { mode: "SUBWAY" })], new Date("2026-12-28T11:00:00Z"));
    expect(r.map((c) => [c.minutos, c.modo])).toEqual([[5, undefined], [7, "metro"], [9, undefined]]);
  });
  it("monta rota de ônibus, metrô e trem, com trocas e caminhada, e descarta o resto", () => {
    const it = (legs: TLeg[]) => ({ startTime: "a", endTime: "b", duration: 1500, transfers: 0, legs });
    const r = paraRotas([
      it([trecho("WALK", { distance: 200.4 }), trecho("BUS", { routeShortName: "8000-10" }), trecho("WALK", { distance: 50 }), trecho("BUS")]),
      it([trecho("SUBWAY", { routeShortName: "METRÔ L3" }), trecho("REGIONAL_RAIL")]),
      it([trecho("COACH")]),
    ]);
    expect(r).toHaveLength(2);
    expect(r[1]!.trechos.map((t) => [t.tipo, t.modo])).toEqual([["trilho", "metro"], ["trilho", "trem"]]);
    expect(r[1]!.trocas).toBe(1);
    expect(r[0]).toMatchObject({ minutos: 25, trocas: 1, metrosAPe: 250 });
    expect(r[0]!.trechos[0]).toMatchObject({ tipo: "a-pe", de: "Origem", para: "Destino" });
  });
  it("limpa os endereços e tira repetidos e estrangeiros", () => {
    const areas = [{ name: "São Paulo", adminLevel: 8 }, { name: "Bela Vista", adminLevel: 9 }];
    const g = { type: "ADDRESS", name: "Avenida Paulista 1000,  -", street: "Avenida Paulista", houseNumber: "1000", country: "BR", areas, ...se };
    expect(paraLugares([g, g, { ...g, country: "IS" }])).toEqual([{ nome: "Avenida Paulista, 1000", detalhe: "Bela Vista, São Paulo", ...se }]);
  });
  it("converte o sentido do GTFS para o da SPTrans", () => {
    expect(paraItinerario(trecho("BUS", { directionId: "0" }), []).sentidoSptrans).toBe(1);
    expect(paraItinerario(trecho("BUS", { directionId: "1" }), []).sentidoSptrans).toBe(2);
  });
  it("lê o código do ponto", () => {
    expect(codigoSptrans("br-sao-paulo_800016600")).toBe(800016600);
    expect(codigoSptrans("br-flixbus_1")).toBeNull();
  });
});

describe("olho vivo", () => {
  it("conta minutos, inclusive na virada do dia e com atraso", () => {
    expect(minutosEntre("20:09", "20:15")).toBe(6);
    expect(minutosEntre("23:58", "00:04")).toBe(6);
    expect(minutosEntre("20:09", "20:08")).toBe(0);
  });
  it("ao vivo substitui o horário previsto da mesma linha", () => {
    const vivo = chegadasAoVivo({ hr: "20:00", p: { l: [{ c: "8000-10", sl: 1, lt0: "LAPA", lt1: "RAMOS", vs: [{ p: 11433, t: "20:07", a: true, ta: "", py: 1, px: 2 }] }] } });
    const prev = (linha: string, minutos: number) => ({ linha, minutos, sentido: 1 as const, destino: "", aoVivo: false, cor: "#111111" });
    const r = juntarChegadas(vivo, [prev("8000-10", 3), prev("5106-10", 5)]);
    expect(r.map((c) => [c.linha, c.minutos, c.aoVivo, c.cor])).toEqual([["5106-10", 5, false, "#111111"], ["8000-10", 7, true, "#111111"]]);
  });
  it("depois do ônibus ao vivo, mostra os próximos horários da tabela", () => {
    const p = (minutos: number) => ({ linha: "637G-10", destino: "Pinheiros", sentido: 1 as const, minutos, aoVivo: false });
    const v = { ...p(5), aoVivo: true };
    // O das 8 é o mesmo ônibus que já está vindo; o das 38 é outro.
    expect(juntarChegadas([v], [p(8), p(38), p(68)]).map((c) => [c.minutos, c.aoVivo])).toEqual([[5, true], [38, false], [68, false]]);
    expect(agruparChegadas(juntarChegadas([v], [p(8), p(38)]))[0]).toMatchObject({ minutos: [5, 38], certos: 1, aoVivo: true });
  });
  it("não esconde o próximo ônibus da tabela", () => {
    const p = (minutos: number) => ({ linha: "6027-10", destino: "", sentido: 1 as const, minutos, aoVivo: false });
    // Caso real no ponto Guaratiba B/C.
    expect(juntarChegadas([{ ...p(9), aoVivo: true }], [p(3), p(18), p(48), p(63)]).map((c) => c.minutos)).toEqual([9, 18, 48, 63]);
  });
  it("conserta nome com acento trocado", () => {
    expect(["Term. áGua Espraiada", "éDen", "Pça. da Sé", "Jd. São José", "METRÔ ÁGUA"].map(arrumarNome)).toEqual(["Term. Água Espraiada", "Éden", "Pça. da Sé", "Jd. São José", "METRÔ ÁGUA"]);
  });
  it("na volta, o destino é o terminal secundário", () => {
    const l = (sl: number) => ({ c: "5106-10", sl, lt0: "LGO. SÃO FRANCISCO", lt1: "MAR PAULISTA", vs: [{ p: 1, t: "18:09", a: true, ta: "", py: 1, px: 2 }] });
    expect(chegadasAoVivo({ hr: "18:02", p: { l: [l(1), l(2)] } }).map((c) => c.destino)).toEqual(["LGO. SÃO FRANCISCO", "MAR PAULISTA"]);
  });
  it("no ponto final, esconde o ônibus que está encerrando a viagem", () => {
    const base = { linha: "5106-10", destino: "", minutos: 7 };
    const saida = { ...base, sentido: 2 as const, aoVivo: false };
    expect(juntarChegadas([{ ...base, sentido: 1, aoVivo: true }], [saida])).toEqual([saida]);
    expect(juntarChegadas([{ ...base, sentido: 1, aoVivo: true }], [])).toHaveLength(1);
  });
  it("aguenta ponto sem previsão", () => expect(chegadasAoVivo({ hr: "20:00", p: null })).toEqual([]));
  it("acha o código pela linha e sentido", () => {
    const l = [{ cl: 1273, lt: "8000", tl: 10, sl: 1 }, { cl: 34041, lt: "8000", tl: 10, sl: 2 }];
    expect(acharCodigoLinha(l, "8000-10", 2)).toBe(34041);
    expect(acharCodigoLinha(l, "8000-21", 1)).toBeNull();
  });
});

describe("catálogo de linhas", () => {
  it("tem dados válidos", () => {
    expect(linhas.length).toBeGreaterThan(800);
    expect(new Set(linhas.map((l) => l.id)).size).toBe(linhas.length);
    for (const l of linhas) {
      expect(l.id).toMatch(/^[0-9A-Z]{4}-\d{2}$/);
      expect(l.cor).toMatch(/^#[0-9a-f]{6}$/i);
      expect(l.sentidos.length).toBeGreaterThan(0);
      for (const s of l.sentidos) { expect(s.inicio).toMatch(/^\d+$/); expect(s.destino).toBeTruthy(); }
    }
  });
  it("busca por número e por nome sem acento", () => {
    expect(buscarLinhas(linhas, "8000")[0]!.id).toBe("8000-10");
    expect(buscarLinhas(linhas, "ramos pca lapa").map((l) => l.id)).toContain("8000-10");
    expect(buscarLinhas(linhas, "  ")).toEqual([]);
  });
  it("acha as pontas do percurso com trechos fora de ordem", () => {
    expect(extremos([["b", "c"], ["a", "b"], ["c", "d"]])).toEqual(["a", "d"]);
    expect(extremos([["a", "b"], ["b", "a"]])).toBeNull();
    expect(extremos([["a", "b"], ["c", "d"]])).toBeNull();
  });
});
