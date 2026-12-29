import { chegadasAoVivo, type OVPrevisao } from "../src/core/olhovivo.js";
import { ajustarRota, andarDeVerdade, caminhada, doTipo, organizarRotas, pontosParaConsultar, sairDoPonto, type AoVivoPorPonto } from "../src/core/rotas.js";
import { codigoSptrans, paraRotas, type TItinerary, type TPlace } from "../src/core/transitous.js";
import type { Coord, Modo, Rota } from "../src/core/tipos.js";
import { ErroHttp, lerCoord, lerTexto, PONTO, rota } from "./_lib/http.js";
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

const MODOS: Record<Modo, string> = { "": "BUS,SUBWAY,REGIONAL_RAIL", onibus: "BUS", metro: "BUS,SUBWAY", trem: "BUS,REGIONAL_RAIL" };
/** Rota pelo ponto da pessoa que sai depois disso não ajuda: melhor mostrar os outros pontos. */
const ESPERA_MAXIMA = 90 * 60000;

/** Tempo total, em ms, para as buscas que só acrescentam opções. */
const BUSCAS_EXTRAS = 4000;

/** Pontos que a pessoa usa na origem: até 3, como `código@lat,lon` separados por `;`. */
function lerPontos(v: string | null): (Coord & { id: string })[] {
  const partes = v ? v.split(";") : [];
  if (partes.length > 3) throw new ErroHttp(400, "Escolha até 3 pontos.");
  return partes.map((p) => { const [id = "", c = ""] = p.split("@", 2); return { id: lerTexto(id, PONTO, "ponto"), ...lerCoord(c) }; });
}

/** Rotas de ônibus, metrô, trem e caminhada. `quando` é opcional (ISO 8601); `modo` escolhe só ônibus, com metrô ou com trem; `pontos` prende a saída. */
export const GET = rota(30, async (q) => {
  const de = lerCoord(q.get("de"));
  const para = lerCoord(q.get("para"));
  const quando = q.get("quando");
  if (quando && (quando.length > 30 || Number.isNaN(Date.parse(quando)))) throw new ErroHttp(400, "Horário inválido.");
  const pontos = lerPontos(q.get("pontos"));
  const modo = lerTexto(q.get("modo") || "todos", /^(todos|onibus|metro|trem)$/, "tipo").replace("todos", "") as Modo;
  const ler = (lista: TItinerary[]) => doTipo(paraRotas(lista), modo);
  const buscar = (extra: Record<string, string> = {}) => transitous<{ from?: TPlace; itineraries: TItinerary[]; direct: TItinerary[] }>("v5/plan", {
    fromPlace: `${de.lat},${de.lon}`, toPlace: `${para.lat},${para.lon}`, numItineraries: "10",
    transitModes: MODOS[modo],
    // Sem isto a fonte só troca entre pontos quase vizinhos e perde, por exemplo, descer na Guarapiranga e andar 7 min até a Pinedo.
    useRoutedTransfers: "true",
    ...(quando ? { time: new Date(quando).toISOString() } : {}), ...extra,
  });
  // A fonte enche a lista com rotas de muitas trocas e esconde caminhos parecidos: busca também as de até 1 troca,
  // e as de até 1 troca andando pouco nela. Uma busca por vez.
  const inicio = Date.now();
  const completar = async (rotas: Rota[], mais: (extra: Record<string, string>) => Promise<Rota[]>) => {
    const saida = [...rotas], limite = rotas.length ? inicio + BUSCAS_EXTRAS : Infinity;
    for (const [extra, acerto] of [[{ maxTransfers: "1" }, (x: Rota) => x], [{ maxTransfers: "1", transferTimeFactor: "2" }, andarDeVerdade]] as const) {
      const resta = limite - Date.now();
      if (resta < 300) break; // a fonte está lenta: mostra o que já tem
      let relogio: ReturnType<typeof setTimeout> | undefined;
      const achou = await Promise.race([mais(extra).catch(() => []), new Promise<Rota[]>((ok) => { if (resta < Infinity) relogio = setTimeout(ok, resta, []); })]);
      clearTimeout(relogio);
      saida.push(...achou.map(acerto));
    }
    return saida;
  };
  let rotas: Rota[] = [], aPe: Rota | null = null;
  for (const p of pontos) {
    const saida = quando ? Date.parse(quando) : Date.now(), time = new Date(saida + caminhada(de, p).minutos * 60000).toISOString();
    const daqui = async (extra: Record<string, string> = {}) => {
      const r = await buscar({ fromPlace: p.id, time, maxPreTransitTime: "0", ...extra });
      return sairDoPonto(ler(r.itineraries), de, { ...p, nome: r.from?.name }).filter((x) => Date.parse(x.inicio) <= saida + ESPERA_MAXIMA);
    };
    // Ponto que saiu do cadastro dá erro na fonte: segue com os outros.
    rotas.push(...await daqui().then((x) => completar(x, daqui), () => []));
  }
  const foraDoPonto = pontos.length > 0 && !rotas.length;
  if (!rotas.length) {
    const r = await buscar();
    rotas = await completar(ler(r.itineraries), async (extra) => ler((await buscar(extra)).itineraries));
    aPe = paraRotas(r.direct)[0] ?? null;
  }
  const agora = Date.now();
  // O ao vivo só vale para quem sai agora.
  const vivo = !quando || Math.abs(Date.parse(quando) - agora) < 10 * 60000 ? await consultarAoVivo(rotas, agora) : new Map();
  return { rotas: organizarRotas(rotas.map((x) => ajustarRota(x, vivo, agora))), aPe, ...(foraDoPonto && rotas.length ? { foraDoPonto } : {}) };
});
