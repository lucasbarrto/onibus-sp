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
      linha: l.c, destino: l.sl === 1 ? l.lt0 : l.lt1, sentido: l.sl === 1 ? 1 : 2, minutos: minutosEntre(r.hr, v.t!), aoVivo: true,
      veiculo: { prefixo: String(v.p), acessivel: v.a, lat: v.py, lon: v.px },
    })))
    .sort((a, b) => a.minutos - b.minutos);
}

/**
 * Junta as duas fontes. Para cada linha e sentido, o ao vivo vem primeiro, e a tabela completa com os horários seguintes.
 * Um horário da tabela muito perto do último ônibus ao vivo é provavelmente esse mesmo ônibus, atrasado: não entra.
 * Se a linha sai deste ponto só no outro sentido, o ônibus ao vivo está encerrando a viagem aqui: não entra.
 */
export function juntarChegadas(aoVivo: Chegada[], previstas: Chegada[]): Chegada[] {
  const chave = (c: Chegada) => `${c.linha}|${c.sentido}`;
  const daqui = new Map(previstas.map((c) => [chave(c), c]));
  const linhas = new Set(previstas.map((c) => c.linha));
  const uteis = aoVivo.filter((c) => daqui.has(chave(c)) || !linhas.has(c.linha));
  const ultimoVivo = new Map<string, number>();
  for (const c of uteis) ultimoVivo.set(chave(c), Math.max(ultimoVivo.get(chave(c)) ?? 0, c.minutos));
  /** Mais da metade do intervalo entre dois ônibus da linha, com no mínimo 5 min. */
  const folga = (k: string) => {
    const m = previstas.filter((c) => chave(c) === k).map((c) => c.minutos).sort((a, b) => a - b);
    const saltos = m.slice(1).map((x, i) => x - m[i]!).sort((a, b) => a - b);
    return Math.max(5, (saltos[saltos.length >> 1] ?? 10) * 0.6);
  };
  return [
    ...uteis.map((c) => { const p = daqui.get(chave(c)); return p ? { ...c, destino: p.destino, ...(p.cor ? { cor: p.cor } : {}) } : c; }),
    ...previstas.filter((c) => { const u = ultimoVivo.get(chave(c)); return u === undefined || c.minutos >= u + folga(chave(c)); }),
  ].sort((a, b) => a.minutos - b.minutos);
}

export function acharCodigoLinha(lista: OVLinha[], linha: string, sentido: number): number | null {
  return lista.find((l) => `${l.lt}-${l.tl}` === linha && l.sl === sentido)?.cl ?? null;
}

export function paraVeiculos(vs: OVVeiculo[]): Veiculo[] {
  return vs.map((v) => ({ prefixo: String(v.p), acessivel: v.a, visto: v.ta, lat: v.py, lon: v.px }));
}
