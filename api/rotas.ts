import { chegadasAoVivo, type OVPrevisao } from "../src/core/olhovivo.js";
import { ajustarRota, organizarRotas, pontosParaConsultar, type AoVivoPorPonto } from "../src/core/rotas.js";
import { codigoSptrans, paraRotas, type TItinerary } from "../src/core/transitous.js";
import type { Rota } from "../src/core/tipos.js";
import { ErroHttp, lerCoord, rota } from "./_lib/http.js";
import { olhoVivo, temToken } from "./_lib/olhovivo.js";
import { transitous } from "./_lib/transitous.js";

/** Previsões da SPTrans nos pontos das rotas. Quem falhar ou passar de 4 s fica de fora: a rota sai com a tabela. */
async function consultarAoVivo(rotas: Rota[], agora: number): Promise<AoVivoPorPonto> {
  const vivo: AoVivoPorPonto = new Map();
  if (!temToken()) return vivo;
  // A primeira consulta abre a sessão; as outras aproveitam o mesmo login.
  const consultar = async (id: string) => {
    const codigo = codigoSptrans(id);
    if (codigo !== null) vivo.set(id, chegadasAoVivo(await olhoVivo<OVPrevisao>("/Previsao/Parada", { codigoParada: String(codigo) })));
  };
  const [um, ...resto] = pontosParaConsultar(rotas, agora);
  if (!um) return vivo;
  let relogio: ReturnType<typeof setTimeout> | undefined;
  await Promise.race([
    consultar(um).catch(() => {}).then(() => Promise.allSettled(resto.map(consultar))),
    new Promise((ok) => { relogio = setTimeout(ok, 4000); }),
  ]);
  clearTimeout(relogio);
  return new Map(vivo);
}

/** Rotas de ônibus, metrô, trem e caminhada. `quando` é opcional (ISO 8601); `modo=onibus` tira metrô e trem. */
export const GET = rota(30, async (q) => {
  const de = lerCoord(q.get("de"));
  const para = lerCoord(q.get("para"));
  const quando = q.get("quando");
  if (quando && (quando.length > 30 || Number.isNaN(Date.parse(quando)))) throw new ErroHttp(400, "Horário inválido.");
  const r = await transitous<{ itineraries: TItinerary[]; direct: TItinerary[] }>("v5/plan", {
    fromPlace: `${de.lat},${de.lon}`, toPlace: `${para.lat},${para.lon}`, numItineraries: "10",
    transitModes: q.get("modo") === "onibus" ? "BUS" : "BUS,SUBWAY,REGIONAL_RAIL",
    ...(quando ? { time: new Date(quando).toISOString() } : {}),
  });
  const agora = Date.now(), rotas = paraRotas(r.itineraries);
  // O ao vivo só vale para quem sai agora.
  const vivo = !quando || Math.abs(Date.parse(quando) - agora) < 10 * 60000 ? await consultarAoVivo(rotas, agora) : new Map();
  return { rotas: organizarRotas(rotas.map((x) => ajustarRota(x, vivo, agora))), aPe: paraRotas(r.direct)[0] ?? null };
});
