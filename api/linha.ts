import catalogo from "../src/dados/linhas.json" with { type: "json" };
import { paraItinerario, type TLeg, type TStopTime } from "../src/core/transitous.js";
import type { LinhaCatalogo } from "../src/core/tipos.js";
import { ErroHttp, LINHA, lerTexto, rota } from "./_lib/http.js";
import { transitous } from "./_lib/transitous.js";

/** Itinerário e próximas partidas de uma linha em um sentido (posição na lista do catálogo). */
export const GET = rota(300, async (q) => {
  const id = lerTexto(q.get("linha"), LINHA, "linha");
  const sentido = Number(lerTexto(q.get("sentido") ?? "0", /^\d$/, "sentido"));
  const inicio = (catalogo as LinhaCatalogo[]).find((l) => l.id === id)?.sentidos[sentido]?.inicio;
  if (!inicio) throw new ErroHttp(404, "Não achei essa linha.");
  const { stopTimes } = await transitous<{ stopTimes: TStopTime[] }>("v5/stoptimes", {
    stopId: `br-sao-paulo_${inicio}`, n: "150", exactRadius: "true", radius: "1",
  });
  const viagens = stopTimes.filter((s) => s.routeShortName === id && s.place.departure);
  if (!viagens[0]) throw new ErroHttp(404, "Essa linha não tem partidas nas próximas horas.");
  const viagem = await transitous<{ legs: TLeg[] }>("v5/trip", { tripId: viagens[0].tripId });
  const leg = viagem.legs[0];
  if (!leg) throw new Error("viagem sem trecho");
  return paraItinerario({ ...leg, directionId: viagens[0].directionId }, viagens.slice(0, 20).map((s) => s.place.departure!));
});
