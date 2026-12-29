import { describe, expect, it } from "vitest";
import { decodificar } from "../src/core/apresentar";
import { ajustarRota, andarDeVerdade, doTipo, organizarRotas, pontosParaConsultar, sairDoPonto } from "../src/core/rotas";
import { etapasCom, comoPonta, lerLugares, localComPontos, salvarCaminho, salvarLugar, separarChegadas, type Caminho } from "../src/core/trajetos";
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
    expect(r.map((x) => x.trechos[0]!.linha)).toEqual(["1", "2"]);
  });
  it("não põe 4 ônibus na frente de 2 que chegam na mesma hora", () => {
    // Caso real: 637R e 6118 chegavam às 23:39, como a rota de 4 ônibus que saía 17 min depois.
    const quatro = rota(bus("7001", 20, 30), bus("6014", 32, 45, "C", "D"), bus("7016", 47, 60, "E", "F"), bus("6118", 64, 82, "G", "H"));
    expect(organizarRotas([quatro, rota(bus("637R", 3, 50), bus("6118", 64, 82, "G", "H"))]).map((x) => x.trechos[0]!.linha)).toEqual(["637R"]);
  });
  it("mantém e põe na frente a rota com mais trocas quando ela poupa bastante tempo", () => {
    const r = organizarRotas([rota(bus("1", 2, 60)), rota(bus("2", 3, 15), bus("3", 16, 30, "C", "D"))]);
    expect(r.map((x) => x.trechos[0]!.linha)).toEqual(["2", "1"]);
  });
  it("trocar para metrô ou trem pesa menos, e rota de 1 troca continua na lista", () => {
    const trem = (linha: string, a: number, b: number): Trecho => ({ ...bus(linha, a, b, linha), tipo: "trilho", modo: "trem" });
    // Caso real, Itaquera > Sé: trem e metrô chegam 8 min antes do metrô direto.
    expect(organizarRotas([rota(trem("L3", 0, 34)), rota(trem("L11", 4, 12), trem("L3", 14, 26))]).map((x) => x.trocas)).toEqual([1, 0]);
    expect(organizarRotas([rota(bus("1", 0, 34)), rota(bus("2", 4, 12), bus("3", 14, 26, "C", "D"))]).map((x) => x.trocas)).toEqual([0, 1]);
  });
  it("junta as linhas que fazem o mesmo trecho e mantém caminhos diferentes", () => {
    const passa = (l: string, a: number, b: number, ...ids: string[]): Trecho => ({ ...bus(l, a, b, ids[0]!, ids.at(-1)!), pontos: ids.map((i) => p(i)) });
    const l = organizarRotas([
      rota(bus("1", 0, 20), bus("6000", 25, 35, "C", "D")), rota(bus("1", 0, 20), passa("6960", 28, 40, "X", "C", "D", "E")),
      rota(bus("1", 0, 20), bus("tarde", 86, 96, "C", "D")), rota(bus("1", 5, 24, "A", "G"), bus("6076", 30, 41, "H", "I"))]);
    expect(l.map((r) => [r.trechos[1]!.linha, r.trechos[1]!.outras])).toEqual([["6000", ["6960"]], ["6076", undefined]]);
  });
  it("ao vivo: anota a linha cujo ônibus passa no embarque e depois na descida", () => {
    const vivo = new Map([["A", [vem("1", 3, "x"), vem("2", 5, "y"), vem("3", 6, "z"), vem("4", 9, "w")]], ["B", [vem("1", 20, "x"), vem("2", 25, "y"), vem("4", 2, "w")]]]);
    expect(ajustarRota(rota(bus("1", 3, 20)), vivo, T0).trechos[0]!.outras).toEqual(["2"]);
  });
  it("volta a caminhada da troca ao tempo real, sem mexer na chegada", () => {
    const r = andarDeVerdade(rota(pe(0, 4), bus("1", 4, 20), { ...pe(20, 34), metros: 435 }, bus("2", 36, 50), pe(50, 57)));
    expect([r.trechos.map((t) => t.minutos), min(r.trechos[2]!.fim), min(r.fim)]).toEqual([[4, 16, 7, 14, 7], 27, 57]);
  });
  it("filtra pelo tipo de trajeto", () => {
    const x = (linha: string, modo: "metro" | "trem"): Trecho => ({ ...bus(linha, 5, 9), tipo: "trilho", modo });
    const l = [rota(bus("so", 0, 4)), rota(bus("m", 0, 4), x("L3", "metro")), rota(bus("t", 0, 4), x("L11", "trem"))];
    const nomes = (m: Parameters<typeof doTipo>[1]) => doTipo(l, m).map((r) => r.trechos[0]!.linha);
    expect([nomes(""), nomes("onibus"), nomes("metro"), nomes("trem")]).toEqual([["so", "m", "t"], ["so"], ["m"], ["t"]]);
  });
  it("aguenta lista vazia", () => expect(organizarRotas([])).toEqual([]));
});

describe("sair do ponto escolhido", () => {
  const casa = { lat: -23.5, lon: -46.6 }, A = "br-sao-paulo_1", ponto = { id: A, nome: "Rua X, 100", lat: -23.503, lon: -46.6 };
  // Outra empresa: mesmo ponto (6 m), longe demais (28 m), do outro lado da rua (número ímpar) e sem número.
  const outra = (linha: string, lat: number, nome = "R. X, 102 - Centro") => rota({ ...bus(linha, 12, 30, "br-ARTESP_9"), pontos: [{ ...p("br-ARTESP_9"), nome, lat }, p("B")] });
  it("fica só com as rotas que embarcam nele e soma a caminhada até lá", () => {
    const r = sairDoPonto([rota(bus("1", 10, 30, A)), rota(bus("2", 10, 20, "br-sao-paulo_2")), rota(pe(5, 9), bus("3", 9, 20, A)), outra("4", -23.50305), outra("5", -23.50325), outra("6", -23.50305, "R. X, 101"), outra("7", -23.50305, "Oposto ao 100")], casa, ponto);
    expect(r.map((x) => x.trechos[1]!.linha)).toEqual(["1", "4"]);
    // 334 m em linha reta: 434 m pelas ruas, 7 min.
    expect([min(r[0]!.inicio), min(r[0]!.fim), r[0]!.minutos, r[0]!.trechos[0]!.metros, r[0]!.trocas]).toEqual([3, 30, 27, 434, 0]);
    expect(decodificar(r[0]!.trechos[0]!.desenho.pontos, 5)).toEqual([[-46.6, -23.5], [-46.6, -23.503]]);
  });
  it("não inventa caminhada quando o local salvo já é o ponto", () => {
    expect(sairDoPonto([rota(bus("1", 10, 30, A))], ponto, ponto)[0]!.trechos).toHaveLength(1);
  });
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
  it("lê os locais salvos, aproveita o formato antigo e ignora o que estiver quebrado", () => {
    expect(lerLugares(JSON.stringify({ casa: l, trabalho: { nome: "x" }, outro: l }))).toEqual([{ id: "casa", nome: "Casa", lugar: l }]);
    const academia = { id: "academia", nome: "Academia", lugar: l };
    expect(lerLugares(JSON.stringify([academia, academia, { id: "x", nome: "X", lugar: { nome: "sem lat" } }, null, { nome: "sem id", lugar: l }]))).toEqual([academia]);
    for (const ruim of [null, "x", "null", "[]", "{}", "3"]) expect(lerLugares(ruim)).toEqual([]);
  });
  it("salva quantos locais a pessoa quiser, muda o que já existe e recusa nome repetido", () => {
    let x = salvarLugar([], "Casa", l, "casa")!;
    x = salvarLugar(x, " Casa da mãe ", { ...l, nome: "Rua A, 1" })!;
    x = salvarLugar(x, "Casa-da-mãe!", l)!;
    expect(x.map((y) => [y.id, y.nome])).toEqual([["casa", "Casa"], ["casa-da-mae", "Casa da mãe"], ["casa-da-mae-2", "Casa-da-mãe!"]]);
    expect(salvarLugar(x, "CASA", l)).toBeNull();
    expect(salvarLugar(x, "  ", l)).toBeNull();
    expect(salvarLugar(x, "Mãe", l, "casa-da-mae")!.map((y) => y.nome)).toEqual(["Casa", "Mãe", "Casa-da-mãe!"]);
    const pontos = ["1", "2", "3", "4"].map((n) => ({ ...p(`br-sao-paulo_${n}`) }));
    x = salvarLugar(x, "Casa", l, "casa", pontos)!;
    expect(x[0]!.pontos).toHaveLength(3);
    expect(lerLugares(JSON.stringify(x))).toEqual(x);
    expect(lerLugares(JSON.stringify([{ ...x[0]!, pontos: [pontos[0], { ...pontos[1], id: "a;b" }, null] }]))[0]!.pontos).toEqual([pontos[0]]);
    expect(localComPontos(x, { lat: -23.501, lon: -46.6 }, 150)?.nome).toBe("Casa");
    expect(localComPontos(x, { lat: -23.503, lon: -46.6 }, 150)).toBeUndefined();
    expect(localComPontos(x.slice(1), l, 150)).toBeUndefined();
    expect(comoPonta(x[1]!)).toMatchObject({ nome: "Casa da mãe", detalhe: "Rua A, 1" });
  });
});
