import { describe, expect, it } from "vitest";
import { etapasDaRota, minutosAteAProxima, minutosAteDescer, opcoesNoPonto } from "../src/core/troca";
import { opcoesDeEntrada } from "../src/core/trajetos";
import type { Chegada, LinhaServe, Rota, Trecho } from "../src/core/tipos";
import { comDesenho, comecar, proximaEtapa, type Etapa } from "../src/core/viagem";

const LAT = -23.55, LON = -46.63, M = 1 / 111320, K = M / Math.cos((LAT * Math.PI) / 180);
const em = (x: number) => ({ lat: LAT, lon: LON + x * K });
const pontos = (de: number, n = 5) => Array.from({ length: n }, (_, i) => ({ id: `${de}-${i}`, nome: `P${i}`, ...em(de + i * 1000) }));
const um: Etapa = { linha: "1000-10", destino: "A", pontos: pontos(0), desenho: { pontos: "", precisao: 6 }, minutos: 40 };
const dois: Etapa = { linha: "2000-10", destino: "B", pontos: pontos(4216), desenho: { pontos: "", precisao: 6 }, minutos: 10 };
const vem = (linha: string, minutos: number, x?: number, sentido: 1 | 2 = 1): Chegada => ({ linha, destino: "", sentido, minutos, aoVivo: x !== undefined, ...(x === undefined ? {} : { veiculo: { prefixo: `${linha}${x}`, acessivel: true, ...em(x) } }) });
const outra: LinhaServe = { linha: "3000-10", destino: "C", sentido: 1, pontos: pontos(4216, 4), desenho: { pontos: "", precisao: 6 } };

describe("ônibus na troca", () => {
  it("mostra toda linha que serve, só com os ônibus que passam depois que a pessoa chega", () => {
    const l = [vem("2000-10", 5), vem("3000-10", 38), vem("3000-10", 47), vem("2000-10", 51), vem("9999-10", 48), vem("3000-10", 49, undefined, 2)];
    const ver = (min: number) => opcoesNoPonto(l, "2000-10", [outra, { linha: "2000-10", sentido: 1 }], min).map((g) => [g.linha, ...g.minutos]);
    expect(ver(45)).toEqual([["3000-10", 47], ["2000-10", 51]]);
    // O trânsito andou melhor: chega antes, e aparece um ônibus que antes não dava tempo.
    expect(ver(35)).toEqual([["3000-10", 38, 47], ["2000-10", 51]]);
  });
  it("usa a previsão do ônibus em que a pessoa está, não a de outro da mesma linha", () => {
    const v = { ...comecar([um, dois], 0), s: 2000 };
    expect(minutosAteDescer(v, [vem("1000-10", 3, 3600), vem("1000-10", 27, 1800), vem("5000-10", 9, 2000)], em(2000))).toBe(27);
  });
  it("sem o ônibus no GPS, conta a parte do caminho que falta; sem o tempo da rota, 15 km/h", () => {
    const v = { ...comecar([um, dois], 0), s: 3000 };
    expect(minutosAteDescer(v, [], em(3000))).toBe(10);
    expect(minutosAteDescer({ ...v, etapas: [{ ...um, minutos: undefined }, dois] }, [], null)).toBe(4);
    expect(minutosAteDescer(comecar([um, dois], 0), [], null)).toBe(40);
  });
  it("soma a caminhada até o outro ponto e, depois de descer, só o que falta andar", () => {
    const v = { ...comecar([um, dois], 0), s: 3000 };
    expect(minutosAteAProxima(v, [], null)).toBe(14); // 10 no ônibus e 216 m com 30% de desvio
    expect(minutosAteAProxima({ ...v, fase: "chegou" }, [], em(4110))).toBe(2);
    expect(minutosAteAProxima({ ...v, fase: "chegou" }, [], em(4210))).toBe(0);
    expect(minutosAteAProxima(comecar([um], 0), [], null)).toBe(0);
  });
  it("com metrô no meio, conta o tempo dele até o próximo ônibus", () => {
    const h = (m: number) => new Date(m * 60000).toISOString();
    const t = (tipo: Trecho["tipo"], a: number, b: number): Trecho => ({ tipo, de: "", para: "", inicio: h(a), fim: h(b), minutos: b - a, linha: "x", pontos: tipo === "a-pe" ? undefined : pontos(0), desenho: { pontos: "", precisao: 6 }, ...(tipo === "trilho" ? { modo: "metro" as const } : {}) });
    const rota = (...trechos: Trecho[]): Rota => ({ inicio: h(0), fim: h(99), minutos: 99, trocas: 1, metrosAPe: 0, trechos });
    expect(etapasDaRota(rota(t("onibus", 0, 20), t("a-pe", 20, 23), t("trilho", 25, 40), t("a-pe", 40, 44), t("onibus", 50, 60))).map((e) => [e.modo, e.minutos, e.ateProxima])).toEqual([[undefined, 20, 24], ["metro", 15, undefined], [undefined, 10, undefined]]);
    expect(etapasDaRota(rota(t("onibus", 0, 20), t("a-pe", 20, 23), t("onibus", 30, 40)))[0]!.ateProxima).toBeUndefined();
  });
  it("entrar em outra linha troca só aquele ônibus, e o plano continua", () => {
    const tres = { ...um, linha: "4000-10" }, v = proximaEtapa(comecar([um, dois, tres], 0), 9, outra);
    expect([v.atual, v.etapas.map((e) => e.linha), v.etapas[1]!.pontos.length]).toEqual([1, ["1000-10", "3000-10", "4000-10"], 4]);
  });
  it("o desenho que chega depois só entra na etapa em que a pessoa está", () => {
    const v = { ...comecar([um, dois], 0), s: 500 }, d = { pontos: "abc", precisao: 6 };
    expect(comDesenho(v, um, d)).toMatchObject({ s: null, etapas: [{ desenho: d }, { linha: "2000-10" }] });
    expect(comDesenho(proximaEtapa(v, 1), um, d).etapas[0]).toBe(um);
  });
  it("a linha do plano sempre aparece em qual você entrou", () => {
    expect(opcoesDeEntrada(dois, [outra]).map((l) => l.linha)).toEqual(["2000-10", "3000-10"]);
    expect(opcoesDeEntrada(dois).map((l) => l.linha)).toEqual(["2000-10"]);
  });
});
