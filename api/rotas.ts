import { paraRotas, type TItinerary } from "../src/core/transitous.js";
import { ErroHttp, lerCoord, rota } from "./_lib/http.js";
import { transitous } from "./_lib/transitous.js";

/** Rotas só com ônibus e caminhada. `quando` é opcional (ISO 8601). */
export const GET = rota(60, async (q) => {
  const de = lerCoord(q.get("de"));
  const para = lerCoord(q.get("para"));
  const quando = q.get("quando");
  if (quando && (quando.length > 30 || Number.isNaN(Date.parse(quando)))) throw new ErroHttp(400, "Horário inválido.");
  const r = await transitous<{ itineraries: TItinerary[]; direct: TItinerary[] }>("v5/plan", {
    fromPlace: `${de.lat},${de.lon}`, toPlace: `${para.lat},${para.lon}`, transitModes: "BUS",
    ...(quando ? { time: new Date(quando).toISOString() } : {}),
  });
  return { rotas: paraRotas(r.itineraries), aPe: paraRotas(r.direct)[0] ?? null };
});
