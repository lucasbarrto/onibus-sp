import type { Coord } from "./tipos.js";

/** Distância em metros entre dois pontos (haversine). */
export function distancia(a: Coord, b: Coord): number {
  const rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad;
  const dLon = (b.lon - a.lon) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLon / 2) ** 2;
  return 2 * 6371000 * Math.asin(Math.sqrt(h));
}

/** Quadrado em volta de um ponto, com `raio` em metros. */
export function caixa(c: Coord, raio: number): { min: Coord; max: Coord } {
  const dLat = raio / 111320;
  const dLon = dLat / Math.cos((c.lat * Math.PI) / 180);
  return { min: { lat: c.lat - dLat, lon: c.lon - dLon }, max: { lat: c.lat + dLat, lon: c.lon + dLon } };
}

/** Área atendida: Grande São Paulo. */
export function dentroDeSP(c: Coord): boolean {
  return c.lat > -24.1 && c.lat < -23.2 && c.lon > -47.1 && c.lon < -46.1;
}
