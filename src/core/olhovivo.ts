import type { Chegada, Veiculo } from "./tipos.js";

export interface OVVeiculo { p: string | number; t?: string; a: boolean; ta: string; py: number; px: number }
export interface OVLinha { cl: number; lt: string; tl: number; sl: number }
export interface OVPrevisao { hr: string; p: { l: { c: string; sl: number; lt0: string; lt1: string; vs: OVVeiculo[] }[] } | null }

/** Minutos de `de` até `ate` ("HH:MM"), passando da meia-noite. Atraso pequeno vira 0. */
export function minutosEntre(de: string, ate: string): number {
  const min = (h: string) => Number(h.slice(0, 2)) * 60 + Number(h.slice(3, 5));
  const d = (((min(ate) - min(de)) % 1440) + 1440) % 1440;
  return d > 1380 ? 0 : d;
}

export function chegadasAoVivo(r: OVPrevisao): Chegada[] {
  return (r.p?.l ?? [])
    .flatMap((l) => l.vs.filter((v) => v.t).map((v): Chegada => ({
      linha: l.c, destino: l.lt0, minutos: minutosEntre(r.hr, v.t!), aoVivo: true,
      veiculo: { prefixo: String(v.p), acessivel: v.a, lat: v.py, lon: v.px },
    })))
    .sort((a, b) => a.minutos - b.minutos);
}

/** Linha com ônibus ao vivo usa só o ao vivo; as outras ficam com o horário previsto. */
export function juntarChegadas(aoVivo: Chegada[], previstas: Chegada[]): Chegada[] {
  const comVivo = new Set(aoVivo.map((c) => c.linha));
  const cores = new Map(previstas.map((c) => [c.linha, c.cor]));
  return [
    ...aoVivo.map((c) => ({ ...c, ...(cores.get(c.linha) ? { cor: cores.get(c.linha) } : {}) })),
    ...previstas.filter((c) => !comVivo.has(c.linha)),
  ].sort((a, b) => a.minutos - b.minutos);
}

export function acharCodigoLinha(lista: OVLinha[], linha: string, sentido: number): number | null {
  return lista.find((l) => `${l.lt}-${l.tl}` === linha && l.sl === sentido)?.cl ?? null;
}

export function paraVeiculos(vs: OVVeiculo[]): Veiculo[] {
  return vs.map((v) => ({ prefixo: String(v.p), acessivel: v.a, visto: v.ta, lat: v.py, lon: v.px }));
}
