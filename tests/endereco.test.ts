import { describe, expect, it } from "vitest";
import { lerEndereco, ordenarEnderecos } from "../src/core/endereco";
import type { TGeocode } from "../src/core/transitous";

const ler = (t: string) => { const e = lerEndereco(t); return [e.rua, e.numero, e.resto]; };
const end = (street: string, houseNumber?: string, cidade = "São Paulo"): TGeocode => ({ type: "ADDRESS", name: `${street} ${houseNumber ?? ""},  - `, street, houseNumber, country: "BR", lat: -23.5, lon: -46.6, areas: [{ name: cidade, adminLevel: 8 }] });
const ponto = (name: string): TGeocode => ({ type: "STOP", name, country: "BR", lat: -23.51, lon: -46.6, areas: [{ name: "São Paulo", adminLevel: 8 }] });
const nomes = (t: string, l: TGeocode[]) => ordenarEnderecos(lerEndereco(t), l).map((x) => x.nome);

describe("ler o endereço digitado", () => {
  it.each(["Rua Augusta, 1500", "Rua Augusta,1500", "Rua Augusta ,1500", "Rua Augusta 1500", "Rua Augusta , 1500 ", "Rua Augusta, nº 1500", "Rua Augusta n 1500", "Rua Augusta, n. 1500", "Rua Augusta,1500,", "Rua Augusta, 1500, apto 32"])("%s", (t) => {
    expect(ler(t)).toEqual(["Rua Augusta", 1500, ""]);
    expect(lerEndereco(t).texto).toBe("Rua Augusta 1500");
  });
  it("guarda o bairro e tira o CEP", () => expect(ler("Rua Augusta,1500 - Consolação, 01304-001")).toEqual(["Rua Augusta", 1500, "Consolação"]));
  it("não confunde número que faz parte do nome", () => {
    expect(ler("Rua 25 de Março,800")).toEqual(["Rua 25 de Março", 800, ""]);
    expect(ler("Rua 25 de Março 800")).toEqual(["Rua 25 de Março", 800, ""]);
    for (const t of ["Rua 25 de Março", "Rua 3", "Terminal Lapa", "Rua Augusta,"]) expect(lerEndereco(t).numero).toBeNull();
  });
});

describe("escolher o endereço certo", () => {
  it("o número exato vem primeiro, na frente de pontos e lugares", () =>
    expect(nomes("Avenida Paulista,1578", [ponto("Parada Avenida Paulista"), ponto("Av. Paulista, 1578"), end("Avenida Lauzane Paulista"), end("Av. Paulista", "1578"), end("Avenida Paulista")])[0]).toBe("Av. Paulista, 1578"));
  it("sem o número no mapa, fica na mesma rua, no mais próximo", () => {
    const r = ordenarEnderecos(lerEndereco("Rua Augusta,1511"), [end("Rua Augusta", "1530"), end("Rua Carolina Augusta", "1511"), end("Rua Augusta", "1513"), end("Rua Augusta", "17")]);
    expect(r[0]).toMatchObject({ nome: "Rua Augusta, 1513", detalhe: "Perto do número 1511 · São Paulo" });
    expect(r.map((x) => x.nome)).not.toContain("Rua Augusta, 17");
  });
  it("nunca troca de rua se achou a rua certa", () => {
    const r = ordenarEnderecos(lerEndereco("Rua Itapeti, 312"), [end("Rua Itapura", "319"), end("Rua Itapeti")]);
    expect(r).toMatchObject([{ nome: "Rua Itapeti", detalhe: "Rua toda, sem o número 312 · São Paulo" }]);
  });
  it("não repete o mesmo número", () =>
    expect(nomes("Rua X Y, 2500", [end("Rua X Y", "2505"), end("Rua X Y", "2505 C5"), end("R. X Y", "2505"), end("Rua X Y", "2540")])).toEqual(["Rua X Y, 2505", "Rua X Y, 2540"]));
  it("usa pontos de ônibus com número como referência", () =>
    expect(nomes("Avenida Sapopemba, 9000", [end("Avenida Sapopemba"), ponto("Av. Sapopemba, 9050")])).toEqual(["Av. Sapopemba, 9050", "Avenida Sapopemba"]));
  it("respeita a cidade pedida", () =>
    expect(ordenarEnderecos(lerEndereco("Rua Clélia, 10, Osasco"), [end("Rua Clélia", "10"), end("Rua Clélia", "12", "Osasco")])[0]!.detalhe).toContain("Osasco"));
  it("aceita data por extenso", () => expect(nomes("Avenida 9 de Julho,2000", [end("Avenida Nove de Julho", "2000")])).toEqual(["Avenida Nove de Julho, 2000"]));
});
