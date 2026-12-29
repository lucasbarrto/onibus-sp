import { caixa } from "../src/core/geo.js";
import { pontosPerto, type TPlace } from "../src/core/transitous.js";
import { lerCoord, rota } from "./_lib/http.js";
import { transitous } from "./_lib/transitous.js";

/** Pontos de ônibus e estações de metrô e trem a até ~1 km. */
export const GET = rota(3600, async (q) => {
  const centro = lerCoord(q.get("perto"));
  const { min, max } = caixa(centro, 1000);
  const lista = await transitous<TPlace[]>("v1/map/stops", { min: `${min.lat},${min.lon}`, max: `${max.lat},${max.lon}` });
  return { pontos: pontosPerto(lista, centro) };
});
