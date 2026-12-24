import { lerEndereco, ordenarEnderecos } from "../src/core/endereco.js";
import { dentroDeSP } from "../src/core/geo.js";
import type { TGeocode } from "../src/core/transitous.js";
import { lerTexto, rota } from "./_lib/http.js";
import { transitous } from "./_lib/transitous.js";

const buscar = async (text: string, type?: string) =>
  (await transitous<TGeocode[]>("v1/geocode", { text, language: "pt", place: "-23.55,-46.63", placeBias: "5", ...(type ? { type } : {}) })).filter(dentroDeSP);

/** Busca de endereço ou lugar, dando preferência a São Paulo. */
export const GET = rota(86400, async (q) => {
  const e = lerEndereco(lerTexto(q.get("q")?.trim() ?? null, /^.{3,120}$/u, "busca"));
  if (e.numero === null) return { lugares: ordenarEnderecos(e, await buscar(e.texto)) };
  // Com número: a fonte troca de rua quando não conhece o número, então a rua também é buscada sozinha.
  const [completo, ...extras] = await Promise.all([
    buscar(e.texto), ...[buscar(e.texto, "ADDRESS"), buscar(e.rua, "ADDRESS"), buscar(e.texto, "STOP")].map((p) => p.catch((): TGeocode[] => [])),
  ]);
  return { lugares: ordenarEnderecos(e, [...completo, ...extras.flat()]) };
});
