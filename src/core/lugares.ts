import { acharAreas, mesmoNome, nomeBuscado, type Area } from "./entradas.js";
import { distancia } from "./geo.js";
import { semAcento } from "./linhas.js";
import { paraLugares, trilhoDe, type TGeocode } from "./transitous.js";
import type { Lugar } from "./tipos.js";

/** Ninguém procura ponto de ônibus pelo nome: "Parque Ibirapuera" é o parque. Estação e terminal ficam. */
const ehPontoDeOnibus = (g: TGeocode) => g.type === "STOP" && !trilhoDe(g.modes) && !/^term(inal|\.)?\s/i.test(g.name);
/** Coisas dentro ou ao lado do lugar, que a fonte às vezes põe na frente dele. */
const MIUDEZA = /parking|liftgate|helipad|artwork/;

/** "Estação Paraíso" e "Metrô Paraíso" viram "Paraíso", que é como a fonte chama a estação. Vazio: não é busca de estação. */
export const semEstacao = (digitado: string) => /^(?:esta[cç][aã]o|metr[oô]|trem|cptm)\s+(?:(?:do|de|da)\s+)?(?:(?:metr[oô]|trem|cptm)\s+)?(.{3,})$/iu.exec(digitado)?.[1] ?? "";

/** Resultados de uma busca por nome: primeiro o lugar com aquele nome, depois os lugares grandes parecidos e o resto na ordem da fonte. */
export function lugaresPeloNome(digitado: string, lista: TGeocode[], areas: Area[], limite = 6): Lugar[] {
  const { exatas, parecidas } = acharAreas(areas, digitado);
  const comEntradas = new Map(areas.map((a) => [a.id, a]));
  const daFonte = (g: TGeocode) => comEntradas.get((g.id ?? "").replace(/^([wr])\w*\//, "$1"));
  const pedido = semAcento(digitado), semPontos = lista.filter((g) => !ehPontoDeOnibus(g));
  // Digitou só "Ibirapuera": o parque responde melhor do que um ponto qualquer dentro dele.
  const parque = exatas.length ? undefined : parecidas.find((a) => /^parque /i.test(a.nome));
  const estacao = semEstacao(digitado);
  const bons = (semPontos.length || exatas.length || parecidas.length ? semPontos : lista)
    // O portão já entra pela escolha da melhor entrada; só aparece se a pessoa pediu.
    .filter((g) => !exatas.length || /port[ao]/.test(pedido) || !/port[aã]o/i.test(g.name));

  const deArea = (a: Area): Lugar[] => {
    const vizinhos = lista.filter((g) => g.country === "BR" && distancia(g, a) < 2000).sort((x, y) => distancia(x, a) - distancia(y, a));
    return [{ nome: nomeBuscado(a, digitado), detalhe: paraLugares(vizinhos, 1)[0]?.detalhe || "Grande São Paulo", lat: a.lat, lon: a.lon, ...(a.entradas.length ? { area: a.id } : {}) }];
  };
  const nivel = (g: TGeocode) => (estacao && trilhoDe(g.modes) && mesmoNome(g.name, estacao) ? 0 : MIUDEZA.test(g.category ?? "") && !/estaciona|heli/.test(pedido) ? 3 : mesmoNome(g.name, digitado) && !(parque && g.type === "PLACE" && distancia(g, parque) < 1000) ? 1 : 2);
  const daLista = (n: number) => bons.filter((g) => nivel(g) === n).flatMap((g) => { const a = daFonte(g); return a ? deArea(a) : paraLugares([g]); });

  const saida: Lugar[] = [], vistos = new Set<string>();
  for (const l of [...daLista(0), ...exatas.slice(0, 3).flatMap(deArea), ...daLista(1), ...parecidas.slice(0, 2).flatMap(deArea), ...daLista(2), ...daLista(3)]) {
    const chave = l.area ?? `${semAcento(l.nome)}|${l.detalhe}`;
    if (vistos.has(chave) || saida.length >= limite) continue;
    vistos.add(chave).add(`${semAcento(l.nome)}|${l.detalhe}`);
    saida.push(l);
  }
  return saida;
}
