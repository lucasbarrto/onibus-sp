import { describe, expect, it } from "vitest";
import linhas from "../src/dados/linhas.json";
import { agruparChegadas, contrasteComBranco, corDaPlaca, decodificar, duracao, nomeLegivel, numeroCurto, onibusNoMapa, onibusQueDaTempo, quadroDosOnibus, situacao, textoDistancia, textoSaida } from "../src/core/apresentar";

describe("apresentação", () => {
  it("decodifica polyline (exemplo oficial do Google)", () => {
    expect(decodificar("_p~iF~ps|U_ulLnnqC_mqNvxq`@", 5)).toEqual([[-120.2, 38.5], [-120.95, 40.7], [-126.453, 43.252]]);
    expect(decodificar("", 6)).toEqual([]);
  });
  it("toda placa de linha tem número legível", () => {
    for (const cor of new Set(linhas.map((l) => l.cor))) expect(contrasteComBranco(corDaPlaca(cor))).toBeGreaterThanOrEqual(4.5);
    expect(corDaPlaca("#002f6c")).toBe("#002f6c");
    expect(corDaPlaca("#undefined")).toBe("#4f4660");
  });
  it("agrupa as chegadas por linha e sentido", () => {
    const c = (linha: string, minutos: number, sentido: 1 | 2 = 1) => ({ linha, minutos, sentido, destino: "LAPA", aoVivo: true });
    const g = agruparChegadas([c("a", 1), c("b", 2), c("a", 3), c("a", 4), c("a", 9), c("a", 5, 2)]);
    expect(g.map((x) => [x.linha, x.sentido, x.minutos])).toEqual([["a", 1, [1, 3, 4]], ["b", 1, [2]], ["a", 2, [5]]]);
  });
  it("não sugere ônibus que passa antes de você chegar ao ponto", () => {
    const c = (minutos: number, extra = {}) => ({ linha: "6200-10", sentido: 1 as const, minutos, destino: "", aoVivo: true, ...extra });
    const lista = [c(5), c(6, { aoVivo: false }), c(7, { sentido: 2 }), c(12), c(20)];
    expect(onibusQueDaTempo(lista, "6200-10", 1, 6)?.minutos).toBe(12);
    expect(onibusQueDaTempo(lista, "6200-10", 1, 30)).toBeUndefined();
  });
  it("confirmado é verde, com destaque abaixo de 5 min; estimado nunca é verde", () => {
    expect([situacao(true, 0), situacao(true, 4), situacao(true, 5), situacao(false, 2)]).toEqual(["certo-perto", "certo-perto", "certo", "estimado"]);
  });
  it("põe no mapa só ônibus confirmado, uma vez cada, e enquadra os próximos", () => {
    const c = (prefixo: string, minutos: number, aoVivo = true, lat = -23.5, linha = prefixo) => ({ linha, sentido: 1 as const, destino: "", minutos, aoVivo, veiculo: { prefixo, acessivel: true, lat, lon: -46.6 } });
    const o = onibusNoMapa([c("a", 40), c("b", 16), c("c", 3), c("c", 28), c("d", 5, false), c("e", 6, true, 0), c("f", 25), c("g", 9, true, -23.5, "c")]);
    expect(o.map((x) => [x.id, x.minutos])).toEqual([["c", 3], ["b", 16], ["f", 25]]);
    const ponto = { lat: -23.56, lon: -46.65 };
    expect(quadroDosOnibus(ponto, o)).toHaveLength(3);
    expect(quadroDosOnibus(ponto, o.slice(2))).toHaveLength(2);
  });
  it("escreve textos legíveis", () => {
    expect(nomeLegivel("LGO. SÃO FRANCISCO")).toBe("Lgo. São Francisco");
    expect(nomeLegivel("PÇA. RAMOS DE AZEVEDO")).toBe("Pça. Ramos de Azevedo");
    expect(nomeLegivel("Term. Lapa")).toBe("Term. Lapa");
    expect(["8000-10", "5106-21", "METRÔ L3", "METRÔ 15", "CPTM L09"].map(numeroCurto)).toEqual(["8000", "5106-21", "L3", "L15", "L9"]);
    expect([textoDistancia(102), textoDistancia(1250)]).toEqual(["100 m", "1,3 km"]);
    expect([duracao(23), duracao(65)]).toEqual(["23 min", "1h05"]);
    const t = Date.parse("2026-12-28T11:00:00Z");
    expect(textoSaida("2026-12-28T11:02:30Z", t)).toBe("Saia em 2 min");
    expect(textoSaida("2026-12-28T10:59:00Z", t)).toBe("Saia agora");
    expect(textoSaida("2026-12-28T13:00:00Z", t)).toBe("Saia às 10:00");
  });
});
