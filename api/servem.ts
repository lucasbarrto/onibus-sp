import { linhasQueServem, type TLeg, type TStopTime } from "../src/core/transitous.js";
import { lerCoord, lerTexto, PONTO, rota } from "./_lib/http.js";
import { transitous } from "./_lib/transitous.js";

/** Linhas que passam no ponto e também param perto da descida, com o caminho de cada uma. */
export const GET = rota(600, async (q) => {
  const ponto = lerTexto(q.get("ponto"), PONTO, "ponto");
  const descida = lerCoord(q.get("para"));
  const r = await transitous<{ stopTimes: TStopTime[] }>("v5/stoptimes", { stopId: ponto, n: "60", exactRadius: "true", radius: "1", fetchStops: "true" });
  const linhas = linhasQueServem(r.stopTimes, descida).slice(0, 8);
  // O desenho da rua é o que deixa a viagem seguir o GPS. Se um falhar, a linha continua valendo sem ele.
  return { linhas: await Promise.all(linhas.map(async ({ tripId, ...l }) => {
    if (l.modo) return l;
    const v = await transitous<{ legs: TLeg[] }>("v5/trip", { tripId }).catch(() => null), g = v?.legs[0]?.legGeometry;
    return g ? { ...l, desenho: { pontos: g.points, precisao: g.precision } } : l;
  })) };
});
