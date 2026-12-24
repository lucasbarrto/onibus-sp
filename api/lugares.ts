import { dentroDeSP } from "../src/core/geo.js";
import { paraLugares, type TGeocode } from "../src/core/transitous.js";
import { lerTexto, rota } from "./_lib/http.js";
import { transitous } from "./_lib/transitous.js";

/** Busca de endereço ou lugar, dando preferência a São Paulo. */
export const GET = rota(86400, async (q) => {
  const text = lerTexto(q.get("q")?.trim() ?? null, /^.{3,120}$/u, "busca");
  const lista = await transitous<TGeocode[]>("v1/geocode", { text, language: "pt", place: "-23.55,-46.63", placeBias: "5" });
  return { lugares: paraLugares(lista.filter(dentroDeSP)) };
});
