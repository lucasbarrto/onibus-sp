import { linhasQueServem, type TLeg, type TStopTime } from "../src/core/transitous.js";
import { lerCoord, lerEm, lerTexto, LINHA, PONTO, rota } from "./_lib/http.js";
import { transitous } from "./_lib/transitous.js";

/** Linhas que passam no ponto e também param perto da descida, com o caminho de cada uma. `em`: daqui a quantos minutos; `linha`: só ela; `desenho=0`: sem o desenho da rua. */
export const GET = rota(600, async (q) => {
  const ponto = lerTexto(q.get("ponto"), PONTO, "ponto");
  const descida = lerCoord(q.get("para")), em = lerEm(q.get("em"));
  const so = q.get("linha") ? lerTexto(q.get("linha"), LINHA, "linha") : null;
  const r = await transitous<{ stopTimes: TStopTime[] }>("v5/stoptimes", { stopId: ponto, n: "60", exactRadius: "true", radius: "1", fetchStops: "true", ...(em ? { time: new Date(Date.now() + em * 60000).toISOString() } : {}) });
  const linhas = linhasQueServem(r.stopTimes, descida).filter((l) => !so || l.linha === so);
  if (q.get("desenho") === "0") return { linhas: linhas.map(({ tripId: _, ...l }) => l) };
  // O desenho da rua é o que deixa a viagem seguir o GPS. Se um falhar, a linha continua valendo sem ele.
  return { linhas: await Promise.all(linhas.slice(0, 8).map(async ({ tripId, ...l }) => {
    if (l.modo) return l;
    const v = await transitous<{ legs: TLeg[] }>("v5/trip", { tripId }).catch(() => null), g = v?.legs[0]?.legGeometry;
    return g ? { ...l, desenho: { pontos: g.points, precisao: g.precision } } : l;
  })) };
});
