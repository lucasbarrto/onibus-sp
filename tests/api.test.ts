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
