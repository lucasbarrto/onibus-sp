import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { dentroDoLimite, lerCoord } from "../api/_lib/http";

const json = (v: unknown, init?: ResponseInit) => new Response(JSON.stringify(v), init);
const pedido = (c: string) => new Request(`http://x/api/${c}`, { headers: { "x-real-ip": c } });
const partida = { stopTimes: [{ place: { name: "P", lat: 0, lon: 0, departure: new Date(Date.now() + 5.5 * 60000).toISOString() }, mode: "BUS", headsign: "Lapa", routeShortName: "8000-10", tripId: "t" }] };

beforeEach(() => { vi.resetModules(); vi.spyOn(console, "error").mockImplementation(() => {}); });
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); vi.restoreAllMocks(); });

describe("entrada", () => {
  it("valida e arredonda a localização", () => {
    expect(lerCoord("-23.550512,-46.633398")).toEqual({ lat: -23.5505, lon: -46.6334 });
    for (const v of [null, "", "abc", "-23.5", "-23.5,-46.6;x", "-22.9,-43.2"]) expect(() => lerCoord(v)).toThrow();
  });
  it("bloqueia depois de 60 consultas por minuto", () => {
    for (let i = 0; i < 60; i++) expect(dentroDoLimite("ip", 0)).toBe(true);
    expect(dentroDoLimite("ip", 1)).toBe(false);
    expect(dentroDoLimite("ip", 60_001)).toBe(true);
  });
  it("recusa ponto e linha fora do formato sem consultar ninguém", async () => {
    const f = vi.fn(); vi.stubGlobal("fetch", f);
    expect((await (await import("../api/chegadas")).GET(pedido("chegadas?ponto=../x"))).status).toBe(400);
    expect((await (await import("../api/linha")).GET(pedido("linha?linha=x"))).status).toBe(400);
    expect(f).not.toHaveBeenCalled();
  });
});

describe("rotas pelo ponto escolhido", () => {
  // Relógio fixo: perto da hora da viagem, a rota também consulta os ônibus ao vivo e o teste mudaria com o horário.
  beforeEach(() => { vi.useFakeTimers({ toFake: ["Date"], now: Date.parse("2026-12-29T09:00:00Z") }); });
  afterEach(() => { vi.useRealTimers(); });
  const p = (stopId?: string) => ({ name: "P", lat: -23.5, lon: -46.6, stopId });
  const perna = (mode: string, stopId?: string) => ({ mode, from: p(stopId), to: p("br-sao-paulo_9"), startTime: "2026-12-29T11:10:00Z", endTime: "2026-12-29T11:30:00Z", duration: 1200, routeShortName: "1", legGeometry: { points: "", precision: 6 } });
  const viagem = (...legs: unknown[]) => ({ startTime: "2026-12-29T11:10:00Z", endTime: "2026-12-29T11:30:00Z", duration: 1200, transfers: 0, legs });
  const url = (pontos: string) => pedido(`rotas?de=-23.5,-46.6&para=-23.6,-46.7&quando=2026-12-29T11:00:00Z&pontos=${encodeURIComponent(pontos)}`);
  it("busca a partir do ponto; sem rota nele, avisa e usa os outros", async () => {
    const origens: string[] = [];
    vi.stubGlobal("fetch", vi.fn(async (u: string) => {
      const de = new URL(u).searchParams.get("fromPlace")!; origens.push(de);
      if (de === "br-sao-paulo_404") return new Response("", { status: 400 });
      return json({ direct: [], itineraries: [viagem(perna("BUS", de.startsWith("br-") ? de : "br-sao-paulo_7"))] });
    }));
    const { GET } = await import("../api/rotas");
    const bom = await (await GET(url("br-sao-paulo_1@-23.5,-46.6"))).json();
    expect([origens, bom.foraDoPonto, bom.rotas[0].trechos[0].pontoId]).toEqual([["br-sao-paulo_1", "br-sao-paulo_1", "br-sao-paulo_1"], undefined, "br-sao-paulo_1"]);
    const sem = await (await GET(url("br-sao-paulo_404@-23.5,-46.6"))).json();
    expect([sem.foraDoPonto, sem.rotas[0].trechos[0].pontoId]).toEqual([true, "br-sao-paulo_7"]);
  });
  it("se o ponto só tem rota muito mais tarde, mostra os outros; e recusa tipo desconhecido", async () => {
    vi.stubGlobal("fetch", vi.fn(async (u: string) => {
      const de = new URL(u).searchParams.get("fromPlace")!, tarde = { startTime: "2026-12-29T13:00:00Z", endTime: "2026-12-29T13:30:00Z" };
      return json({ direct: [], itineraries: [de.startsWith("br-") ? { ...viagem({ ...perna("BUS", de), ...tarde }), ...tarde } : viagem(perna("BUS", "br-sao-paulo_7"))] });
    }));
    const { GET } = await import("../api/rotas");
    expect(await (await GET(url("br-sao-paulo_1@-23.5,-46.6"))).json()).toMatchObject({ foraDoPonto: true, rotas: [{ trechos: [{ pontoId: "br-sao-paulo_7" }] }] });
    expect((await GET(pedido("rotas?de=-23.5,-46.6&para=-23.6,-46.7&modo=aviao"))).status).toBe(400);
  });
  it("recusa ponto fora do formato, longe de São Paulo ou mais de 3, sem consultar ninguém", async () => {
    const f = vi.fn(); vi.stubGlobal("fetch", f);
    const { GET } = await import("../api/rotas"), um = "br-sao-paulo_1@-23.5,-46.6";
    for (const v of ["x@-23.5,-46.6", "br-sao-paulo_1", "br-sao-paulo_1@0,0", [um, um, um, um].join(";"), "br-sao-paulo_1&a=b@-23.5,-46.6"]) expect((await GET(url(v))).status).toBe(400);
    expect(f).not.toHaveBeenCalled();
  });
});

describe("olho vivo", () => {
  it("sem token: chegadas usam o horário previsto e o ao vivo avisa", async () => {
    vi.stubEnv("SPTRANS_TOKEN", ""); vi.stubGlobal("fetch", vi.fn(async () => json(partida)));
    const r = await (await (await import("../api/chegadas")).GET(pedido("chegadas?ponto=br-sao-paulo_1"))).json();
    expect(r).toMatchObject({ aoVivoDisponivel: false, chegadas: [{ linha: "8000-10", minutos: 5, aoVivo: false }] });
    expect((await (await import("../api/aovivo")).GET(pedido("aovivo?linha=8000-10&sentido=1"))).status).toBe(503);
  });
  it("refaz o login quando a sessão vence e não vaza o token no erro", async () => {
    vi.stubEnv("SPTRANS_TOKEN", "segredo");
    let logins = 0, buscas = 0;
    vi.stubGlobal("fetch", vi.fn(async (u: string) => {
      if (u.includes("/Login/")) { logins++; return new Response("true", { headers: { "set-cookie": "apiCredentials=a; path=/" } }); }
      if (u.includes("/Linha/")) return ++buscas === 1 ? new Response("", { status: 401 }) : json([{ cl: 9, lt: "8000", tl: 10, sl: 1 }]);
      return json({ hr: "10:00", vs: [{ p: "1", a: true, ta: "z", py: 1, px: 2 }] });
    }));
    const { GET } = await import("../api/aovivo");
    expect(await (await GET(pedido("aovivo?linha=8000-10&sentido=1"))).json()).toMatchObject({ hora: "10:00", veiculos: [{ prefixo: "1" }] });
    expect(logins).toBe(2);
    vi.stubGlobal("fetch", vi.fn(async () => { throw new Error("segredo"); }));
    const erro = await GET(pedido("aovivo?linha=8000-10&sentido=1"));
    expect(erro.status).toBe(502);
    expect(await erro.text()).not.toContain("segredo");
  });
  it("atualiza o ao vivo a cada consulta, mas reaproveita a tabela de horários", async () => {
    vi.stubEnv("SPTRANS_TOKEN", "t");
    let tabelas = 0, previsoes = 0;
    vi.stubGlobal("fetch", vi.fn(async (u: string) => {
      if (u.includes("/Login/")) return new Response("true", { headers: { "set-cookie": "a=b" } });
      if (u.includes("olhovivo")) { previsoes++; return json({ hr: "10:00", p: null }); }
      tabelas++; return json(partida);
    }));
    const { GET } = await import("../api/chegadas");
    for (let i = 0; i < 3; i++) expect((await GET(pedido("chegadas?ponto=br-sao-paulo_1"))).status).toBe(200);
    expect([tabelas, previsoes]).toEqual([1, 3]);
  });
  it("se a Olho Vivo cair, ainda responde com o horário previsto", async () => {
    vi.stubEnv("SPTRANS_TOKEN", "t");
    vi.stubGlobal("fetch", vi.fn(async (u: string) => u.includes("olhovivo") ? new Response("", { status: 500 }) : json(partida)));
    const r = await (await import("../api/chegadas")).GET(pedido("chegadas?ponto=br-sao-paulo_1"));
    expect(r.status).toBe(200);
    expect((await r.json()).chegadas).toHaveLength(1);
  });
});

describe("ônibus na troca", () => {
  const inicio = Date.now(), depois = (min: number) => new Date(inicio + min * 60000 + 30000).toISOString();
  const passa = (linha: string, min: number, fim = "-23.5") => ({ place: { name: "P", stopId: "br-sao-paulo_1", lat: -23.51, lon: -46.6, departure: depois(min) }, mode: "BUS", headsign: "Lapa", routeShortName: linha, tripId: linha + min, nextStops: [{ name: "F", lat: Number(fim), lon: -46.6 }] });
  it("com `em`, junta os horários de agora com os de quando a pessoa chega, sem repetir", async () => {
    vi.stubEnv("SPTRANS_TOKEN", "");
    const horas: (string | null)[] = [];
    vi.stubGlobal("fetch", vi.fn(async (u: string) => { const t = new URL(u).searchParams.get("time"); horas.push(t); return json({ stopTimes: t ? [passa("1000-10", 30), passa("1000-10", 70)] : [passa("1000-10", 5), passa("1000-10", 30)] }); }));
    const { GET } = await import("../api/chegadas");
    const r = await (await GET(pedido("chegadas?ponto=br-sao-paulo_1&em=60"))).json();
    expect(r.chegadas.map((c: { minutos: number }) => c.minutos)).toEqual([5, 30, 70]);
    expect(horas[0]).toBeNull();
    const falta = (Date.parse(horas[1]!) - Date.now()) / 60000;
    expect(falta).toBeGreaterThan(49); expect(falta).toBeLessThanOrEqual(60);
    expect((await GET(pedido("chegadas?ponto=br-sao-paulo_1&em=-5"))).status).toBe(400);
  });
  it("lista as linhas sem buscar o desenho de cada uma; com `linha`, traz só o dela", async () => {
    const viagens: string[] = [];
    vi.stubGlobal("fetch", vi.fn(async (u: string) => {
      if (u.includes("/trip")) { viagens.push(new URL(u).searchParams.get("tripId")!); return json({ legs: [{ legGeometry: { points: "abc", precision: 6 } }] }); }
      return json({ stopTimes: [passa("1000-10", 5), passa("2000-10", 6), passa("3000-10", 7, "-23.4")] });
    }));
    const { GET } = await import("../api/servem"), linhas = async (x: string) => (await (await GET(pedido(`servem?ponto=br-sao-paulo_1&para=-23.5,-46.6${x}`))).json()).linhas;
    expect((await linhas("&desenho=0")).map((l: { linha: string }) => l.linha)).toEqual(["1000-10", "2000-10"]);
    expect(viagens).toEqual([]);
    expect(await linhas("&linha=2000-10")).toMatchObject([{ linha: "2000-10", desenho: { pontos: "abc" } }]);
    expect(viagens).toEqual(["2000-106"]);
  });
});
