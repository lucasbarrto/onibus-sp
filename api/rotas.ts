import { chegadasAoVivo, type OVPrevisao } from "../src/core/olhovivo.js";
import { espalhar, maisPerto } from "../src/core/entradas.js";
import { ajustarRota, andarDeVerdade, caminhada, doTipo, organizarRotas, pontosParaConsultar, sairDoPonto, type AoVivoPorPonto } from "../src/core/rotas.js";
import { codigoSptrans, paraPonto, paraRotas, type TItinerary, type TPlace } from "../src/core/transitous.js";
import type { Coord, Entrada, Modo, Rota } from "../src/core/tipos.js";
import { areasDeSP } from "./_lib/areas.js";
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

const MODOS: Record<Modo, string> = { "": "BUS,SUBWAY,REGIONAL_RAIL", onibus: "BUS" };
/** Rota pelo ponto da pessoa que sai depois disso não ajuda: melhor mostrar os outros pontos. */
const ESPERA_MAXIMA = 90 * 60000;

/** Tempo total, em ms, para as buscas que só acrescentam opções. */
const BUSCAS_EXTRAS = 4000;

/** Mais tempo quando há entradas para comparar: são até 2 buscas a mais antes das extras. */
const BUSCAS_ENTRADAS = 6000;

/** Entradas do lugar grande. Lugar que saiu do cadastro fica sem entradas e vale a coordenada. */
function lerEntradas(id: string | null): Entrada[] {
  return id ? areasDeSP().find((a) => a.id === lerTexto(id, /^[wr]\d{1,12}$/, "lugar"))?.entradas ?? [] : [];
}

/** Pontos que a pessoa usa na origem: até 3, como `código@lat,lon` separados por `;`. */
function lerPontos(v: string | null): (Coord & { id: string })[] {
  const partes = v ? v.split(";") : [];
  if (partes.length > 3) throw new ErroHttp(400, "Escolha até 3 pontos.");
  return partes.map((p) => { const [id = "", c = ""] = p.split("@", 2); return { id: lerTexto(id, PONTO, "ponto"), ...lerCoord(c) }; });
}

/** Rotas de ônibus, metrô, trem e caminhada. `quando` é opcional (ISO 8601); `modo=onibus` tira o trem e o metrô; `pontos` prende a saída; `area` e `areaDe` são lugares grandes, com a melhor entrada escolhida aqui ou em `entrada`. */
export const GET = rota(30, async (q) => {
  let de = lerCoord(q.get("de")), para = lerCoord(q.get("para"));
  const quando = q.get("quando");
  if (quando && (quando.length > 30 || Number.isNaN(Date.parse(quando)))) throw new ErroHttp(400, "Horário inválido.");
  const pontos = lerPontos(q.get("pontos"));
  // "metro" e "trem" vêm de quem ainda está com o app antigo aberto: valem como todos.
  const modo: Modo = lerTexto(q.get("modo") || "todos", /^(todos|onibus|metro|trem)$/, "tipo") === "onibus" ? "onibus" : "";
  const entradasPara = lerEntradas(q.get("area")), entradasDe = pontos.length ? [] : lerEntradas(q.get("areaDe"));
  // Compara as entradas do destino; se só a origem é um lugar grande, as dela.
  const chega = entradasPara.length > 0, entradas = chega ? entradasPara : entradasDe;
  if (chega && entradasDe.length) de = maisPerto(entradasDe, para)!;
  const n = q.get("entrada"), fixa = n === null ? undefined : entradas[Number(lerTexto(n, /^\d{1,2}$/, "entrada"))];
  if (fixa) { if (chega) para = fixa; else de = fixa; }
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
    const saida = [...rotas], limite = rotas.length ? inicio + (entradas.length > 1 && !fixa ? BUSCAS_ENTRADAS : BUSCAS_EXTRAS) : Infinity;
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
  /** Busca até 3 entradas espalhadas e as mais perto de onde as melhores rotas param; as buscas extras vão para a melhor. */
  let escolhida = fixa ?? (entradas.length === 1 ? entradas[0] : undefined);
  const pelasEntradas = async (daqui: (extra?: Record<string, string>) => Promise<Rota[]>) => {
    if (!entradas.length) return completar(await daqui(), daqui);
    const por = async (e: Entrada, extra: Record<string, string> = {}) =>
      (await daqui({ [chega ? "toPlace" : "fromPlace"]: `${e.lat},${e.lon}`, ...extra })).map((r): Rota => ({ ...r, entrada: e }));
    const rotas: Rota[] = [], feitas = new Set<Entrada>();
    const tentar = async (e: Entrada | undefined) => {
      if (!e || feitas.has(e) || (rotas.length && Date.now() > inicio + BUSCAS_EXTRAS)) return;
      feitas.add(e);
      rotas.push(...await por(e).catch((erro) => { if (feitas.size === 1) throw erro; return []; }));
    };
    for (const e of escolhida ? [escolhida] : espalhar(entradas, chega ? de : para, 3)) await tentar(e);
    const doPonto = (r: Rota) => {
      const anda = r.trechos.filter((t) => t.pontos?.length), ponto = chega ? anda.at(-1)?.pontos?.at(-1) : anda[0]?.pontos?.[0];
      return ponto && maisPerto(entradas, ponto);
    };
    if (!escolhida) for (const r of organizarRotas(rotas).slice(0, 2)) await tentar(doPonto(r));
    const melhor = organizarRotas(rotas)[0];
    if (melhor && !escolhida) escolhida = doPonto(melhor) ?? melhor.entrada;
    const e = escolhida ?? entradas[0]!;
    return completar(rotas, (extra) => por(e, extra));
  };
  let rotas: Rota[] = [], aPe: Rota | null = null;
  for (const p of pontos) {
    const saida = quando ? Date.parse(quando) : Date.now(), time = new Date(saida + caminhada(de, p).minutos * 60000).toISOString();
    const daqui = async (extra: Record<string, string> = {}) => {
      const r = await buscar({ fromPlace: p.id, time, maxPreTransitTime: "0", ...extra });
      return sairDoPonto(ler(r.itineraries), de, { ...p, nome: r.from && paraPonto(r.from).nome }).filter((x) => Date.parse(x.inicio) <= saida + ESPERA_MAXIMA);
    };
    // Ponto que saiu do cadastro dá erro na fonte: segue com os outros.
    rotas.push(...await pelasEntradas(daqui).catch(() => []));
  }
  const foraDoPonto = pontos.length > 0 && !rotas.length;
  if (!rotas.length) {
    rotas = await pelasEntradas(async (extra) => {
      const r = await buscar(extra), direto = paraRotas(r.direct ?? [])[0];
      if (direto && (!aPe || direto.minutos < aPe.minutos)) aPe = direto;
      return ler(r.itineraries);
    });
  }
  const agora = Date.now();
  // O ao vivo só vale para quem sai agora.
  const vivo = !quando || Math.abs(Date.parse(quando) - agora) < 10 * 60000 ? await consultarAoVivo(rotas, agora) : new Map();
  return { rotas: organizarRotas(rotas.map((x) => ajustarRota(x, vivo, agora))), aPe, ...(entradas.length ? { entradas } : {}), ...(foraDoPonto && rotas.length ? { foraDoPonto } : {}) };
});
