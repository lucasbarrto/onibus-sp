import { distancia } from "./geo.js";
import type { Chegada, Coord, Itinerario, Lugar, Ponto, PontoPerto, Rota, Trecho } from "./tipos.js";

const PREFIXO = "br-sao-paulo_";

/* Só os campos que usamos da API do Transitous (MOTIS). */
export interface TPlace extends Coord {
  name: string; stopId?: string; description?: string; modes?: string[]; departure?: string; scheduledDeparture?: string;
}
export interface TLeg {
  mode: string; from: TPlace; to: TPlace; startTime: string; endTime: string; duration: number; distance?: number;
  routeShortName?: string; routeColor?: string; headsign?: string; directionId?: string; intermediateStops?: TPlace[];
  legGeometry: { points: string; precision: number };
}
export interface TItinerary { startTime: string; endTime: string; duration: number; transfers: number; legs: TLeg[] }
export interface TStopTime {
  place: TPlace; mode: string; headsign: string; routeShortName: string; routeColor?: string; tripId: string;
  directionId?: string; cancelled?: boolean; tripCancelled?: boolean;
}
export interface TGeocode extends Coord {
  type: string; name: string; street?: string; houseNumber?: string; country?: string;
  areas?: { name: string; adminLevel: number }[];
}

/** No GTFS o sentido é 0 ou 1; na Olho Vivo, 1 ou 2 (conferido com dados reais). */
export const sentidoSptrans = (directionId?: string): 1 | 2 => (directionId === "1" ? 2 : 1);

export const ehDaSptrans = (id?: string): id is string => !!id?.startsWith(PREFIXO);
/** Código do ponto na SPTrans, ou null se o ponto for de outra rede. */
export function codigoSptrans(id: string): number | null {
  const n = ehDaSptrans(id) ? id.slice(PREFIXO.length) : "";
  return /^\d+$/.test(n) ? Number(n) : null;
}

/** A fonte escreve "áGua" e "éDen": conserta a primeira letra acentuada. */
export const arrumarNome = (s: string) => s.replace(/(^|[^\p{L}])([à-ÿ])(\p{Lu})(?=\p{Ll}|$)/gu, (_, a: string, b: string, c: string) => a + b.toUpperCase() + c.toLowerCase());

export function paraPonto(p: TPlace): Ponto {
  const referencia = p.description?.split("Ref.:")[1]?.trim();
  return { id: p.stopId ?? "", nome: arrumarNome(p.name.replace(/, 0$/, "")), lat: p.lat, lon: p.lon, ...(referencia ? { referencia } : {}) };
}

export function pontosPerto(lista: TPlace[], centro: Coord, limite = 30): PontoPerto[] {
  return lista
    .filter((p) => ehDaSptrans(p.stopId) && p.modes?.includes("BUS"))
    .map((p) => ({ ...paraPonto(p), distancia: Math.round(distancia(centro, p)) }))
    .sort((a, b) => a.distancia - b.distancia)
    .slice(0, limite);
}

export function chegadasPrevistas(lista: TStopTime[], agora: Date): Chegada[] {
  return lista
    .filter((s) => s.mode === "BUS" && !s.cancelled && !s.tripCancelled && s.place.departure)
    .map((s) => ({
      linha: s.routeShortName,
      destino: arrumarNome(s.headsign),
      sentido: sentidoSptrans(s.directionId),
      minutos: Math.floor((Date.parse(s.place.departure!) - agora.getTime()) / 60000),
      aoVivo: false,
      ...(s.routeColor ? { cor: `#${s.routeColor}` } : {}),
    }))
    .filter((c) => c.minutos >= 0)
    .sort((a, b) => a.minutos - b.minutos);
}

const nomeDoLocal = (p: TPlace) => (p.name === "START" ? "Origem" : p.name === "END" ? "Destino" : p.name);

export function paraRotas(itinerarios: TItinerary[]): Rota[] {
  return itinerarios
    .filter((i) => i.legs.every((l) => l.mode === "WALK" || l.mode === "BUS"))
    .map((i) => {
      const trechos = i.legs.map((l): Trecho => {
        const base = {
          de: nomeDoLocal(l.from), para: nomeDoLocal(l.to), inicio: l.startTime, fim: l.endTime,
          minutos: Math.round(l.duration / 60),
          desenho: { pontos: l.legGeometry.points, precisao: l.legGeometry.precision },
        };
        return l.mode === "WALK"
          ? { tipo: "a-pe", ...base, metros: Math.round(l.distance ?? 0) }
          : { tipo: "onibus", ...base, linha: l.routeShortName, destino: l.headsign && arrumarNome(l.headsign), paradas: (l.intermediateStops?.length ?? 0) + 1,
              pontos: [l.from, ...(l.intermediateStops ?? []), l.to].map(paraPonto),
              sentido: sentidoSptrans(l.directionId), ...(l.routeColor ? { cor: `#${l.routeColor}` } : {}), ...(l.from.stopId ? { pontoId: l.from.stopId } : {}) };
      });
      return {
        inicio: i.startTime, fim: i.endTime, minutos: Math.round(i.duration / 60),
        trocas: Math.max(0, trechos.filter((t) => t.tipo === "onibus").length - 1),
        metrosAPe: trechos.reduce((s, t) => s + (t.metros ?? 0), 0), trechos,
      };
    });
}

export function paraLugares(lista: TGeocode[], limite = 6): Lugar[] {
  const vistos = new Set<string>();
  const saida: Lugar[] = [];
  for (const g of lista) {
    if (g.country !== "BR") continue;
    const nome = g.type === "ADDRESS" && g.street
      ? [g.street, g.houseNumber].filter(Boolean).join(", ")
      : g.name.replace(/[\s,-]+$/, "");
    const area = (nivel: number) => g.areas?.find((a) => a.adminLevel === nivel)?.name;
    const detalhe = [...new Set([area(9) ?? area(10), area(8)].filter(Boolean))].join(", ");
    const chave = `${nome}|${detalhe}`;
    if (!nome || vistos.has(chave)) continue;
    vistos.add(chave);
    saida.push({ nome, detalhe, lat: g.lat, lon: g.lon });
    if (saida.length === limite) break;
  }
  return saida;
}

export function paraItinerario(leg: TLeg, partidas: string[]): Itinerario {
  return {
    linha: leg.routeShortName ?? "", destino: arrumarNome(leg.headsign ?? ""),
    sentidoSptrans: sentidoSptrans(leg.directionId),
    pontos: [leg.from, ...(leg.intermediateStops ?? []), leg.to].map(paraPonto),
    desenho: { pontos: leg.legGeometry.points, precisao: leg.legGeometry.precision },
    partidas,
  };
}
