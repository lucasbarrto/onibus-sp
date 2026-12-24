import { describe, expect, it } from "vitest";
import { lerTrajetos, salvarCaminho, type Caminho } from "../src/core/trajetos";

const l = (nome: string) => ({ nome, detalhe: "", lat: -23.5, lon: -46.6 });
const p = (id: string) => ({ id, nome: id, lat: -23.5, lon: -46.6 });
const caminho = (linha: string): Caminho => ({ de: l("Casa"), para: l("Trabalho"), etapas: [{ linha, destino: "", pontos: [p("a"), p("b")], desenho: { pontos: "", precisao: 6 } }] });

describe("trajetos salvos", () => {
  it("junta ida e volta no mesmo nome, sem ligar para acento e maiúscula", () => {
    let t = salvarCaminho([], " Trabalho ", "ida", caminho("1"));
    t = salvarCaminho(t, "TRABALHO", "volta", caminho("2"));
    t = salvarCaminho(t, "Faculdade", "ida", caminho("3"));
    expect(t.map((x) => [x.nome, x.ida?.etapas[0]!.linha, x.volta?.etapas[0]!.linha])).toEqual([["Trabalho", "1", "2"], ["Faculdade", "3", undefined]]);
  });
  it("salvar de novo troca só aquele sentido", () => {
    const t = salvarCaminho(salvarCaminho(salvarCaminho([], "T", "ida", caminho("1")), "T", "volta", caminho("2")), "T", "ida", caminho("9"));
    expect([t[0]!.ida!.etapas[0]!.linha, t[0]!.volta!.etapas[0]!.linha]).toEqual(["9", "2"]);
  });
  it("lê o que foi salvo e ignora dado quebrado", () => {
    const t = salvarCaminho([], "Trabalho", "ida", caminho("1"));
    expect(lerTrajetos(JSON.stringify(t))).toEqual(t);
    for (const ruim of [null, "x", "{}", '[null,{"id":"a","nome":"b"},{"id":"a","nome":"b","ida":{"etapas":[]}}]']) expect(lerTrajetos(ruim)).toEqual([]);
  });
});
