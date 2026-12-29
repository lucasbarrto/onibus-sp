import { chegadasAoVivo, juntarChegadas, type OVPrevisao } from "../src/core/olhovivo.js";
import { chegadasPrevistas, codigoSptrans, type TStopTime } from "../src/core/transitous.js";
import { lerEm, lerTexto, PONTO, rota } from "./_lib/http.js";
import { olhoVivo, temToken } from "./_lib/olhovivo.js";
import { transitous } from "./_lib/transitous.js";

// A tabela de horários quase não muda: guardar por 2 min poupa o Transitous e deixa o ao vivo atualizar mais rápido.
const tabelas = new Map<string, { em: number; dados: Promise<{ stopTimes: TStopTime[] }> }>();
function tabela(ponto: string, em = 0) {
  const agora = Date.now();
  // A hora futura anda de 10 em 10 min, e começa um pouco antes, para a mesma resposta servir a várias consultas.
  const time = em ? new Date(Math.floor((agora + em * 60000) / 600000) * 600000).toISOString() : "", chave = ponto + time;
  const g = tabelas.get(chave);
  if (g && agora - g.em < 120000) return g.dados;
  if (tabelas.size > 300) tabelas.clear();
  const dados = transitous<{ stopTimes: TStopTime[] }>("v5/stoptimes", { stopId: ponto, n: "40", exactRadius: "true", radius: "1", ...(time ? { time } : {}) });
  tabelas.set(chave, { em: agora, dados });
  dados.catch(() => tabelas.delete(chave));
  return dados;
}

/**
 * Próximos ônibus de um ponto. Se uma das fontes falhar, responde com a outra.
 * Num ponto cheio a tabela só alcança a próxima meia hora: `em` traz também os horários daqui a tantos minutos.
 */
export const GET = rota(3, async (q) => {
  const ponto = lerTexto(q.get("ponto"), PONTO, "ponto"), em = lerEm(q.get("em"));
  const [previstas, vivo, depois] = await Promise.allSettled([
    tabela(ponto),
    temToken() ? olhoVivo<OVPrevisao>("/Previsao/Parada", { codigoParada: String(codigoSptrans(ponto)) }) : Promise.resolve(null),
    em ? tabela(ponto, em) : Promise.resolve({ stopTimes: [] }),
  ]);
  if (previstas.status === "rejected" && (vivo.status === "rejected" || !vivo.value)) throw previstas.reason;
  const aoVivo = vivo.status === "fulfilled" && vivo.value ? chegadasAoVivo(vivo.value) : [];
  const partidas = [previstas, depois].flatMap((x) => (x.status === "fulfilled" ? x.value.stopTimes : []));
  const horario = chegadasPrevistas([...new Map(partidas.map((s) => [`${s.tripId}|${s.place.departure}`, s])).values()], new Date());
  return { chegadas: juntarChegadas(aoVivo, horario), aoVivoDisponivel: vivo.status === "fulfilled" && !!vivo.value };
});
