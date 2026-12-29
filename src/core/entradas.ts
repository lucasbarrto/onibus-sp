import { distancia } from "./geo.js";
import { semAcento } from "./linhas.js";
import type { Coord, Entrada } from "./tipos.js";

/** Lugar grande demais para ser um ponto só no mapa: parque, hospital, faculdade, shopping. */
export interface Area extends Coord { id: string; nome: string; nomes: string[]; entradas: Entrada[] }

/** Uma linha por lugar: id|lat|lon|nome|outros nomes|entradas (feito por tools/gerar-entradas.mjs). */
export function lerAreas(texto: string): Area[] {
  return texto.split("\n").filter(Boolean).map((l) => {
    const [id = "", lat, lon, nome = "", outros = "", entradas = ""] = l.trim().split("|");
    const curto = nome.split(/ [–-] /)[0]!; // "Parque do Carmo – Olavo Egydio Setúbal"
    return {
      id, lat: Number(lat), lon: Number(lon), nome, nomes: [...new Set([nome, curto, ...outros.split(";").filter(Boolean)])],
      entradas: entradas.split(";").filter(Boolean).map((e) => {
        const [n = "", c = ""] = e.split("@"), [a, b] = c.split(",").map(Number);
        return { nome: n.replace(/^~/, ""), lat: a!, lon: b!, ...(/^(~|$)/.test(n) ? { aproximada: true } : {}) };
      }),
    };
  });
}

const LIGACAO = new Set(["de", "da", "do", "das", "dos", "e", "a", "o"]);
const COMUM = new Set("parque jardim shopping hospital universidade faculdade museu cemiterio estadio centro municipal estadual sao paulo sp".split(" "));
const palavras = (s: string) => semAcento(s).replace(/[^a-z0-9]+/g, " ").trim().split(" ").filter((p) => p && !LIGACAO.has(p));
export const mesmoNome = (a: string, b: string) => { const x = palavras(a).join(" "); return !!x && x === palavras(b).join(" "); };

/** Lugares com o nome digitado; em `parecidas`, os que só têm a mais palavras como "parque" ou "São Paulo". O arquivo vem do maior para o menor. */
export function acharAreas(areas: Area[], digitado: string): { exatas: Area[]; parecidas: Area[] } {
  const alvo = palavras(digitado), exatas: Area[] = [], parecidas: Area[] = [];
  if (!alvo.some((p) => !COMUM.has(p))) return { exatas, parecidas };
  for (const a of areas) {
    if (a.nomes.some((n) => mesmoNome(n, digitado))) exatas.push(a);
    else if (a.nomes.some((n) => { const p = palavras(n); return alvo.every((x) => p.includes(x)) && p.every((x) => alvo.includes(x) || COMUM.has(x)); })) parecidas.push(a);
  }
  return { exatas, parecidas };
}

/** Nome do lugar que combina com o digitado: quem busca "Allianz Parque" não reconhece "Nubank Parque". */
export const nomeBuscado = (a: Area, digitado: string) => a.nomes.find((n) => mesmoNome(n, digitado)) ?? a.nome;

export const maisPerto = <T extends Coord>(lista: T[], c: Coord): T | undefined =>
  lista.reduce<T | undefined>((m, e) => (!m || distancia(e, c) < distancia(m, c) ? e : m), undefined);

/** Até `n` entradas bem espalhadas em volta do lugar, começando pela mais perto de `c`. */
export function espalhar<T extends Coord>(lista: T[], c: Coord, n: number): T[] {
  const primeira = maisPerto(lista, c), saida = primeira ? [primeira] : [];
  while (saida.length < Math.min(n, lista.length)) {
    const folga = (e: T) => Math.min(...saida.map((s) => distancia(s, e)));
    saida.push(lista.reduce((m, e) => (folga(e) > folga(m) ? e : m)));
  }
  return saida;
}

/** "pelo Portão 5", "pela Entrada principal", "pela Rua Piauí". */
export const pelaEntrada = (e: Entrada) => `${/^(port[aã]o|acesso|viaduto|largo|beco)/i.test(e.nome) ? "pelo" : "pela"} ${e.nome || "entrada mais perto"}`;
