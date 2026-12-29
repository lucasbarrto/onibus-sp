import { dentroDeSP } from "../../src/core/geo.js";
import type { Coord } from "../../src/core/tipos.js";

export class ErroHttp extends Error {
  constructor(public status: number, mensagem: string) { super(mensagem); }
}

const JANELA = 60_000;
const LIMITE = 60;
const usos = new Map<string, { n: number; ate: number }>();

/** Freio simples por IP. Vale por instância da função: segura abuso casual, não um ataque distribuído. */
export function dentroDoLimite(ip: string, agora: number): boolean {
  if (usos.size > 5000) for (const [k, v] of usos) if (v.ate < agora) usos.delete(k);
  const u = usos.get(ip);
  if (!u || u.ate < agora) { usos.set(ip, { n: 1, ate: agora + JANELA }); return true; }
  return ++u.n <= LIMITE;
}

const json = (corpo: unknown, status: number, cache: string) =>
  new Response(JSON.stringify(corpo), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": cache, "x-content-type-options": "nosniff" },
  });

/** Envolve cada rota: limite de uso, erros em português e cache na borda da Vercel (em segundos). */
export function rota(cache: number, fn: (q: URLSearchParams) => Promise<unknown>) {
  return async (req: Request): Promise<Response> => {
    const ip = req.headers.get("x-real-ip") ?? "local";
    if (!dentroDoLimite(ip, Date.now())) return json({ erro: "Muitas consultas seguidas. Espere um minuto." }, 429, "no-store");
    try {
      return json(await fn(new URL(req.url).searchParams), 200, cache ? `public, max-age=0, s-maxage=${cache}` : "no-store");
    } catch (e) {
      if (e instanceof ErroHttp) return json({ erro: e.message }, e.status, "no-store");
      console.error(e instanceof Error ? e.message : "erro desconhecido");
      return json({ erro: "Não consegui consultar os dados agora." }, 502, "no-store");
    }
  };
}

export function lerCoord(v: string | null): Coord {
  const m = /^(-?\d{1,2}(?:\.\d{1,8})?),(-?\d{1,3}(?:\.\d{1,8})?)$/.exec(v ?? "");
  // 4 casas (~11 m): suficiente para o ponto de ônibus e não guarda a posição exata.
  const c = m && { lat: Number(Number(m[1]).toFixed(4)), lon: Number(Number(m[2]).toFixed(4)) };
  if (!c) throw new ErroHttp(400, "Localização inválida.");
  if (!dentroDeSP(c)) throw new ErroHttp(400, "Esse lugar fica fora da Grande São Paulo.");
  return c;
}

export function lerTexto(v: string | null, formato: RegExp, nome: string): string {
  if (!v || !formato.test(v)) throw new ErroHttp(400, `Valor inválido: ${nome}.`);
  return v;
}

/** Minutos daqui até a hora que interessa, de 0 a 3 h. Vazio: agora. */
export const lerEm = (v: string | null): number => (v ? Math.min(180, Number(lerTexto(v, /^\d{1,3}$/, "tempo"))) : 0);

export const LINHA = /^[0-9A-Z]{4}-\d{2}$/;
export const PONTO = /^br-sao-paulo_\d{1,12}$/;
