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
  // Em terminal cheio, a linha pode não estar entre as primeiras partidas: olha até 3 páginas.
  const viagens: TStopTime[] = [];
  let pagina: string | undefined;
  for (let i = 0; i < 3 && viagens.length < 3; i++) {
    const r = await transitous<{ stopTimes: TStopTime[]; nextPageCursor?: string }>("v5/stoptimes", {
      stopId: `br-sao-paulo_${inicio}`, n: "150", exactRadius: "true", radius: "1", ...(pagina ? { pageCursor: pagina } : {}),
    });
    viagens.push(...r.stopTimes.filter((s) => s.routeShortName === id && s.place.departure));
    pagina = r.nextPageCursor;
    if (!pagina) break;
  }
  if (!viagens[0]) throw new ErroHttp(404, "Essa linha não tem partidas nas próximas horas.");
  const viagem = await transitous<{ legs: TLeg[] }>("v5/trip", { tripId: viagens[0].tripId });
  const leg = viagem.legs[0];
  if (!leg) throw new Error("viagem sem trecho");
  return paraItinerario({ ...leg, directionId: viagens[0].directionId }, viagens.slice(0, 20).map((s) => s.place.departure!));
});
