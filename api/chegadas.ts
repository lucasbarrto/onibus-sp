import { chegadasAoVivo, juntarChegadas, type OVPrevisao } from "../src/core/olhovivo.js";
import { chegadasPrevistas, codigoSptrans, type TStopTime } from "../src/core/transitous.js";
import { lerTexto, PONTO, rota } from "./_lib/http.js";
import { olhoVivo, temToken } from "./_lib/olhovivo.js";
import { transitous } from "./_lib/transitous.js";

// A tabela de horários quase não muda: guardar por 2 min poupa o Transitous e deixa o ao vivo atualizar mais rápido.
const tabelas = new Map<string, { em: number; dados: Promise<{ stopTimes: TStopTime[] }> }>();
function tabela(ponto: string) {
  const agora = Date.now();
  const g = tabelas.get(ponto);
  if (g && agora - g.em < 120000) return g.dados;
  if (tabelas.size > 300) tabelas.clear();
  const dados = transitous<{ stopTimes: TStopTime[] }>("v5/stoptimes", { stopId: ponto, n: "40", exactRadius: "true", radius: "1" });
  tabelas.set(ponto, { em: agora, dados });
  dados.catch(() => tabelas.delete(ponto));
  return dados;
}

/** Próximos ônibus de um ponto. Se uma das fontes falhar, responde com a outra. */
export const GET = rota(3, async (q) => {
  const ponto = lerTexto(q.get("ponto"), PONTO, "ponto");
  const [previstas, vivo] = await Promise.allSettled([
    tabela(ponto),
    temToken() ? olhoVivo<OVPrevisao>("/Previsao/Parada", { codigoParada: String(codigoSptrans(ponto)) }) : Promise.resolve(null),
  ]);
  if (previstas.status === "rejected" && (vivo.status === "rejected" || !vivo.value)) throw previstas.reason;
  const aoVivo = vivo.status === "fulfilled" && vivo.value ? chegadasAoVivo(vivo.value) : [];
  const horario = previstas.status === "fulfilled" ? chegadasPrevistas(previstas.value.stopTimes, new Date()) : [];
  return { chegadas: juntarChegadas(aoVivo, horario), aoVivoDisponivel: vivo.status === "fulfilled" && !!vivo.value };
});
