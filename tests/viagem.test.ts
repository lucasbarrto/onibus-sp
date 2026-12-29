import { describe, expect, it } from "vitest";
import { avancar, avisoDaViagem, caminhoDaEtapa, comecar, progresso, proximaEtapa, type Etapa, type Viagem } from "../src/core/viagem";

const LAT = -23.55, LON = -46.63, M = 1 / 111320, K = M / Math.cos((LAT * Math.PI) / 180);
const em = (x: number, y = 0) => ({ lat: LAT + y * M, lon: LON + x * K });
const ponto = (i: number, x: number, y = 0) => ({ id: String(i), nome: `P${i}`, ...em(x, y) });
// Sem polyline: o traçado são os próprios pontos.
const reta: Etapa = { linha: "8000-10", destino: "Lapa", pontos: Array.from({ length: 7 }, (_, i) => ponto(i, i * 300)), desenho: { pontos: "", precisao: 6 } };
const sinal = (x: number, y = 0, precisao = 10) => ({ ...em(x, y), precisao });
function andar(v: Viagem, xs: number[], y = () => 0, passo = 3000) {
  let t = v.em; const avisos: string[] = [];
  for (const x of xs) { t += passo; v = avancar(v, sinal(x, y()), t); const a = avisoDaViagem(v)?.titulo; if (a && a !== avisos.at(-1)) avisos.push(a); }
  return { v, avisos };
}
const ate = (fim: number, passo = 25) => Array.from({ length: Math.floor(fim / passo) + 1 }, (_, i) => i * passo);

describe("viagem", () => {
  it("avisa na ordem certa, mesmo com o GPS tremendo", () => {
    let n = 0;
    const { v, avisos } = andar(comecar([reta], 0), ate(1800), () => [18, -22, 9, -14, 25][n++ % 5]!);
    expect(avisos).toEqual(["Você desce daqui a 2 pontos", "Seu ponto é o próximo. Dê sinal!", "Desça aqui"]);
    expect(v.fase).toBe("chegou");
  });
  it("conta os pontos passados e os que faltam", () => {
    const { v } = andar(comecar([reta], 0), ate(700));
    expect(progresso(v)).toMatchObject({ passados: 3, faltam: 4 });
  });
  it("o ponto de embarque não entra na conta do que falta", () => {
    expect(progresso(avancar(comecar([reta], 0), sinal(0), 1000))).toMatchObject({ passados: 1, faltam: 6 });
  });
  it("não avisa nada antes do primeiro sinal bom e ignora sinal ruim", () => {
    const v = comecar([reta], 0);
    expect(avisoDaViagem(v)).toBeNull();
    expect(avancar(v, sinal(1500, 0, 800), 1000)).toBe(v);
  });
  it("ônibus parado ou GPS voltando não desfaz pontos", () => {
    const a = andar(comecar([reta], 0), ate(700)).v;
    expect(progresso(andar(a, [690, 660, 650, 655]).v).passados).toBe(3);
  });
  it("retoma no lugar certo depois de um tempo sem sinal", () => {
    const a = andar(comecar([reta], 0), ate(300)).v;
    const b = avancar(a, sinal(1550), a.em + 120000);
    expect(progresso(b).faltam).toBe(1);
  });
  it("começa no meio do trajeto, se a pessoa já estava no ônibus", () => {
    expect(progresso(avancar(comecar([reta], 0), sinal(950), 1000))).toMatchObject({ passados: 4, faltam: 3 });
  });
  it("em rua de ida e volta, não pula para a volta", () => {
    const vai = [0, 300, 600, 900].map((x, i) => ponto(i, x)), volta = [900, 600, 300].map((x, i) => ponto(i + 4, x, 12));
    const { v, avisos } = andar(comecar([{ ...reta, pontos: [...vai, ...volta] }], 0), ate(700), () => 6);
    expect(progresso(v).passados).toBe(3);
    expect(avisos).toEqual([]);
  });
  it("avisa se passou do ponto", () => {
    const { v } = andar(comecar([{ ...reta }], 0), ate(1700));
    const quase = { ...v, s: 1700, fase: "abordo" as const };
    const fora = andar(quase, [2100, 2200]).v;
    expect(avisoDaViagem(fora)?.titulo).toBe("Seu ponto já passou");
  });
  it("com troca, a segunda etapa começa do zero", () => {
    const v = proximaEtapa(andar(comecar([reta, { ...reta, linha: "2" }], 0), ate(1800)).v, 9e5);
    expect(v).toMatchObject({ atual: 1, fase: "abordo", s: null, inicio: 0 });
  });
  it("desenha só do embarque até a descida quando o caminho é da linha inteira", () => {
    const cod = (n: number) => { let v = n < 0 ? -2 * n - 1 : 2 * n, t = ""; while (v >= 32) { t += String.fromCharCode((v % 32) + 95); v = Math.floor(v / 32); } return t + String.fromCharCode(v + 63); };
    let lat = 0, lon = 0;
    const pontos = reta.pontos.map((p) => { const y = Math.round(p.lat * 1e6), x = Math.round(p.lon * 1e6), t = cod(y - lat) + cod(x - lon); lat = y; lon = x; return t; }).join("");
    const c = caminhoDaEtapa({ ...reta, pontos: reta.pontos.slice(2, 5), desenho: { pontos, precisao: 6 } });
    expect(c.length).toBeLessThanOrEqual(5);
    expect([c[0]![0], c.at(-1)![0]]).toEqual([reta.pontos[2]!.lon, reta.pontos[4]!.lon]);
    for (const [x] of c) { expect(x).toBeGreaterThan(reta.pontos[2]!.lon - 2e-6); expect(x).toBeLessThan(reta.pontos[4]!.lon + 2e-6); }
    expect(caminhoDaEtapa(reta)).toHaveLength(7);
  });
  it("sobrevive a salvar e abrir de novo", () => {
    const a = andar(comecar([reta], 0), ate(700)).v;
    const b: Viagem = JSON.parse(JSON.stringify(a));
    expect(progresso(b)).toEqual(progresso(a));
  });
});
