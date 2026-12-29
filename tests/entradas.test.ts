import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { acharAreas, espalhar, lerAreas, maisPerto, pelaEntrada } from "../src/core/entradas";
import { lugaresPeloNome } from "../src/core/lugares";
import { lerEndereco } from "../src/core/endereco";
import { lerLugares } from "../src/core/trajetos";
import type { TGeocode } from "../src/core/transitous";

const areas = lerAreas(readFileSync("api/_dados/entradas.txt", "utf8"));
const ibira = areas.find((a) => a.id === "w125450993")!;
const g = (name: string, x: Partial<TGeocode> = {}): TGeocode => ({ type: "PLACE", name: `${name} ,  -`, country: "BR", lat: -23.585, lon: -46.66, areas: [{ name: "Moema", adminLevel: 9 }, { name: "São Paulo", adminLevel: 8 }], ...x });
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

describe("cadastro de entradas", () => {
  it("tem os portões do Ibirapuera e só coordenadas válidas", () => {
    expect(ibira.entradas.map((e) => e.nome)).toEqual(expect.arrayContaining(["Portão 3", "Portão 5", "Portão 7A", "Portão 10"]));
    expect(ibira.entradas.every((e) => !e.aproximada)).toBe(true);
    for (const a of areas) for (const c of [a, ...a.entradas]) expect(c.lat > -24 && c.lat < -23.2 && c.lon > -47.1 && c.lon < -46.1).toBe(true);
  });
  it("acha pelo nome, pelo apelido e com palavras a menos, mas não por palavra comum", () => {
    expect(acharAreas(areas, "parque ibirapuera").exatas[0]).toBe(ibira);
    expect(acharAreas(areas, "Parque do Ibirapuera").exatas[0]).toBe(ibira);
    expect(acharAreas(areas, "Zoológico de São Paulo").parecidas[0]?.nome).toBe("Jardim Zoológico de São Paulo");
    expect(acharAreas(areas, "parque")).toEqual({ exatas: [], parecidas: [] });
  });
  it("espalha as entradas, começando pela mais perto, e escreve a frase certa", () => {
    const sul = { lat: -23.68, lon: -46.7 }, tres = espalhar(ibira.entradas, sul, 3);
    expect([tres[0], new Set(tres).size]).toEqual([maisPerto(ibira.entradas, sul), 3]);
    expect(espalhar([], sul, 3)).toEqual([]);
    expect([{ nome: "Portão 5" }, { nome: "Rua Piauí" }, { nome: "" }].map((e) => pelaEntrada({ ...e, lat: 0, lon: 0 }))).toEqual(["pelo Portão 5", "pela Rua Piauí", "pela entrada mais perto"]);
  });
});

describe("busca pelo nome do lugar", () => {
  it("mostra o parque, nunca o ponto de ônibus nem o portão solto", () => {
    const r = lugaresPeloNome("Parque Ibirapuera", [g("Parque Ibirapuera", { type: "STOP", modes: ["BUS"] }), g("19. Parque Ibirapuera - Portão 9"), g("Parque Ibirapuera", { id: "way/125450993" }), g("Lagoa Parque Ibirapuera")], areas);
    expect(r.map((l) => [l.nome, l.area])).toEqual([["Parque Ibirapuera", "w125450993"], ["Lagoa Parque Ibirapuera", undefined]]);
  });
  it("mantém estação e terminal, e deixa estacionamento e hotel depois do lugar", () => {
    const r = lugaresPeloNome("Allianz Parque", [g("Hotel Allianz Parque"), g("Allianz Parque Estacionamento", { category: "parking_16" }), g("Allianz Parque"), g("Terminal Barra Funda", { type: "STOP", modes: ["BUS"] }), g("Barra Funda", { type: "STOP", modes: ["SUBWAY"] })], []);
    expect(r.map((l) => l.nome)).toEqual(["Allianz Parque", "Hotel Allianz Parque", "Terminal Barra Funda", "Barra Funda", "Allianz Parque Estacionamento"]);
  });
  it("acha a estação sem confundir com hotel, e o portão pelo número", () => {
    const r = lugaresPeloNome("Estação Paraíso", [g("Hotel Estação Paraíso"), g("Estação Paraíso"), g("Paraíso", { type: "STOP", modes: ["SUBWAY"] })], []);
    expect(r[0]!.nome).toBe("Paraíso");
    expect([lerEndereco("Portão 3 Ibirapuera").numero, lerEndereco("Portão 3").numero, lerEndereco("Rua Portão Preto, 3").numero]).toEqual([null, null, 3]);
    expect(lugaresPeloNome("Portão 3 Ibirapuera", [g("Portão 3-Ibirapuera")], areas)[0]!.nome).toBe("Portão 3-Ibirapuera");
  });
  it("mostra o nome que a pessoa digitou quando o lugar mudou de nome", () => {
    expect(lugaresPeloNome("Allianz Parque", [], areas)[0]!.nome).toBe("Allianz Parque");
    expect(lugaresPeloNome("Ibirapuera", [g("Ibirapuera")], areas)[0]!.area).toBe("w125450993");
  });
  it("se só existe ponto de ônibus com o nome, mostra o ponto", () => {
    expect(lugaresPeloNome("Brasílio Veiga", [g("Parada Brasílio Veiga", { type: "STOP", modes: ["BUS"] })], areas)).toHaveLength(1);
  });
  it("guarda o lugar grande no local salvo e descarta código inválido", () => {
    const l = (area: string) => lerLugares(JSON.stringify([{ id: "a", nome: "A", lugar: { nome: "P", detalhe: "", lat: -23.5, lon: -46.6, area } }]))[0]!.lugar.area;
    expect([l("w125450993"), l("w1&x=1")]).toEqual(["w125450993", undefined]);
  });
});

describe("rotas até um lugar grande", () => {
  // Relógio fixo: perto da hora da viagem, a rota também consulta os ônibus ao vivo e o teste mudaria com o horário.
  beforeEach(() => { vi.useFakeTimers({ toFake: ["Date"], now: Date.parse("2026-12-29T09:00:00Z") }); });
  afterEach(() => { vi.useRealTimers(); });
  const url = (extra: string) => new Request(`http://x/api/rotas?de=-23.68,-46.7&para=-23.5877,-46.6582&quando=2026-12-29T11:00:00Z&area=w125450993${extra}`, { headers: { "x-real-ip": extra || "e" } });
  /** Fonte falsa: o ônibus para ao lado do Portão 5, e chegar a cada entrada demora conforme a distância até ela. */
  const fonte = (idas: string[]) => vi.fn(async (u: string) => {
    const para = new URL(u).searchParams.get("toPlace")!; idas.push(para);
    const [lat, lon] = para.split(",").map(Number), p5 = ibira.entradas.find((e) => e.nome === "Portão 5")!;
    const ms = Date.parse("2026-12-29T11:40:00Z") + Math.round(Math.hypot(lat! - p5.lat, lon! - p5.lon) * 1e5) * 1000, fim = new Date(ms).toISOString();
    const p = (stopId: string, c: { lat: number; lon: number }) => ({ name: "P", stopId, ...c });
    return new Response(JSON.stringify({ direct: [], itineraries: [{ startTime: "2026-12-29T11:00:00Z", endTime: fim, duration: 2400, transfers: 0,
      legs: [{ mode: "BUS", from: p("br-sao-paulo_1", { lat: -23.68, lon: -46.7 }), to: p("br-sao-paulo_2", p5), startTime: "2026-12-29T11:00:00Z", endTime: "2026-12-29T11:40:00Z", duration: 2400, routeShortName: "5370-10", legGeometry: { points: "", precision: 6 } },
        { mode: "WALK", from: p("br-sao-paulo_2", p5), to: { name: "END", lat, lon }, startTime: "2026-12-29T11:40:00Z", endTime: fim, duration: 60, distance: 50, legGeometry: { points: "", precision: 6 } }] }] }));
  });
  it("escolhe a entrada que chega antes, com no máximo 7 buscas", async () => {
    const idas: string[] = []; vi.stubGlobal("fetch", fonte(idas));
    const r = await (await (await import("../api/rotas")).GET(url(""))).json();
    expect([r.rotas.length, r.rotas[0].entrada.nome, r.entradas.length]).toEqual([1, "Portão 5", 11]);
    expect(idas.length).toBeLessThanOrEqual(7);
  });
  it("respeita a entrada escolhida e recusa código inválido sem consultar", async () => {
    const idas: string[] = []; vi.stubGlobal("fetch", fonte(idas));
    const { GET } = await import("../api/rotas");
    const r = await (await GET(url("&entrada=0"))).json(), e = ibira.entradas[0]!;
    expect([r.rotas[0].entrada.nome, new Set(idas)]).toEqual([e.nome, new Set([`${e.lat},${e.lon}`])]);
    const antes = idas.length;
    expect((await GET(url("&areaDe=x;1"))).status).toBe(400);
    expect((await GET(url("&entrada=-1"))).status).toBe(400);
    expect(idas.length).toBe(antes);
  });
});
