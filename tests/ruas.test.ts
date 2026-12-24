import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { distancia } from "../src/core/geo";
import { acharNumero, chaveDaRua, DISTRITOS, lerRuas, localizar, marcos } from "../src/core/ruas";

// O arquivo de verdade: garante que ele existe, abre e responde certo.
const ruas = lerRuas(readFileSync("api/_dados/ruas.txt", "utf8"));
const um = (rua: string, n: number, resto = "", nomes: string[] = []) => acharNumero(ruas, rua, n, resto, nomes)[0];

describe("números das ruas de São Paulo", () => {
  it("tem a cidade toda, com posição e distrito válidos", () => {
    expect(ruas.length).toBeGreaterThan(50000);
    expect(new Set(DISTRITOS).size).toBe(96);
    for (let i = 0; i < ruas.length; i += 97) for (const m of marcos(ruas[i]!.pontos)) {
      expect(m.lat > -24.1 && m.lat < -23.3 && m.lon > -46.9 && m.lon < -46.3 && m.distrito >= 1 && m.distrito <= 96 && m.n > 0).toBe(true);
    }
  });
  it("acha o número e o bairro certos", () => {
    const r = um("Rua Itapeti", 312)!;
    expect(r).toMatchObject({ exato: true, lugar: { nome: "Rua Itapeti, 312", detalhe: "Tatuapé, São Paulo" } });
    expect(distancia(r.lugar, { lat: -23.551503, lon: -46.568208 })).toBeLessThan(40);
  });
  it.each(["Av. Sen. Teotônio Vilela", "avenida senador teotonio vilela", "Avenida Senador Theotonio Vilella", "Avenida Teotônio Vilela", "Av Senador Teotonio Vilea"])("entende %s", (t) =>
    expect(um(t, 3000)!.lugar.nome).toMatch(/^Avenida Senador Teot[oô]nio Vilela, 3000$/));
  it("rua com data no nome", () => {
    expect(um("Rua 25 de Março", 800)!.lugar.nome).toMatch(/, 800$/);
    expect(um("Avenida 9 de Julho", 2000)!.lugar.nome).toBe("Avenida Nove de Julho, 2000");
  });
  it("usa o nome com acento quando conhece", () => {
    expect(um("rua olivia guedes penteado", 900, "", ["Rua Olívia Guedes Penteado"])!.lugar.nome).toBe("Rua Olívia Guedes Penteado, 900");
    expect(um("rua parapuã", 900)!.lugar.nome).toBe("Rua Parapuã, 900");
  });
  it("com ruas de mesmo nome, o bairro digitado decide", () => {
    const l = acharNumero(ruas, "Avenida Atlântica", 100);
    expect(l.length).toBeGreaterThan(1);
    expect(um("Avenida Atlântica", 50, "São Domingos")!.lugar.detalhe).toContain("São Domingos");
  });
  it("número que a rua não tem mostra a ponta dela, com aviso", () => {
    const r = um("Rua Itapeti", 9000)!;
    expect(r.exato).toBe(false);
    expect(r.lugar.detalhe).toContain("Não achei o 9000");
    expect(r.lugar.nome).not.toContain("9000");
  });
  it("rua que não existe não inventa resposta", () => expect(acharNumero(ruas, "Rua Xyzabc Qwerty", 10)).toEqual([]));
  it("calcula entre vizinhos e avisa quando há buraco", () => {
    const m = (n: number, lat: number, buraco = false) => ({ n, lat, lon: 0, distrito: 1, buraco });
    expect(localizar([m(100, 0), m(200, 1)], 150)).toMatchObject({ lat: 0.5, certo: true });
    expect(localizar([m(100, 0), m(900, 1, true)], 500).certo).toBe(false);
  });
  it("tira tipo, ligação e abreviação da chave", () => expect(chaveDaRua("Av. Dr. José de Sá")).toEqual({ tipo: "avenida", palavras: ["doutor", "jose", "sa"] }));
  it("responde rápido", () => { const t = performance.now(); for (let i = 0; i < 10; i++) um("Rua Augusta", 1500); expect((performance.now() - t) / 10).toBeLessThan(150); });
});
