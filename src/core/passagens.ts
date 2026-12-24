import { distancia } from "./geo.js";
import type { Chegada, Coord } from "./tipos.js";

export interface Passagem { id: string; linha: string; destino: string; sentido: 1 | 2; cor?: string; em: number }
export interface Memoria { vistos: Map<string, { chegada: Chegada; em: number }>; passaram: Passagem[]; /** Saíram da lista da SPTrans, mas ainda não deu tempo de chegar ao ponto. */ chegando: Chegada[] }
export const memoriaVazia = (): Memoria => ({ vistos: new Map(), passaram: [], chegando: [] });

/** Minutos desde a passagem. */
export const passouHa = (p: Passagem, agora: number) => Math.max(0, Math.floor((agora - p.em) / 60000));
/** Mostra "Passou há 1 min" e "há 2 min"; com 3 minutos, some. */
export const aindaMostra = (p: Passagem, agora: number) => passouHa(p, agora) < 3;

/**
 * Quando um ônibus que sumiu da lista deve chegar ao ponto: a hora prevista ou o tempo para andar a distância que
 * faltava (a 18 km/h), o que for mais tarde. No máximo 3 min.
 */
function horaDeChegar({ chegada: c, em }: { chegada: Chegada; em: number }, ponto: Coord): number {
  const metros = c.veiculo?.lat && c.veiculo.lon ? distancia(c.veiculo, ponto) : 0;
  return em + Math.min(180000, Math.max(c.minutos * 60000, (metros / 5) * 1000));
}

/**
 * A SPTrans não avisa que um ônibus passou: ele só sai da lista de previsões do ponto, e sai antes de chegar
 * (medido: a 420 e a 640 m). Por isso, se faltavam até 2 min e ele sumiu, continua "chegando" até a hora de chegar,
 * e só então conta como passagem.
 * Se o ao vivo estiver fora do ar, sumir não quer dizer nada, e a memória fica como estava.
 */
export function atualizarPassagens(m: Memoria, chegadas: Chegada[], aoVivoDisponivel: boolean, agora: number, ponto: Coord): Memoria {
  const passaram = m.passaram.filter((p) => aindaMostra(p, agora));
  if (!aoVivoDisponivel) return { ...m, passaram };
  const vistos: Memoria["vistos"] = new Map();
  for (const chegada of chegadas) {
    if (!chegada.aoVivo || !chegada.veiculo) continue;
    const id = `${chegada.veiculo.prefixo}|${chegada.linha}|${chegada.sentido}`;
    const antes = vistos.get(id);
    if (!antes || chegada.minutos < antes.chegada.minutos) vistos.set(id, { chegada, em: agora });
  }
  const vindo = (id: string) => (vistos.get(id)?.chegada.minutos ?? Infinity) <= 10;
  const novas: Passagem[] = [], chegando: Chegada[] = [];
  for (const [id, visto] of m.vistos) {
    const c = visto.chegada;
    if (c.minutos > 2 || vindo(id)) continue;
    const chega = horaDeChegar(visto, ponto);
    // Se já aparece só na próxima volta, passou mesmo.
    if (agora < chega && !vistos.has(id)) {
      vistos.set(id, visto);
      chegando.push({ ...c, minutos: Math.min(c.minutos, Math.floor((chega - agora) / 60000)) });
      continue;
    }
    novas.push({ id, linha: c.linha, destino: c.destino, sentido: c.sentido, cor: c.cor, em: Math.min(agora, chega) });
  }
  // Se o ônibus voltou para a lista, ainda não tinha passado.
  const antigas = passaram.filter((p) => !vindo(p.id) && !novas.some((n) => n.id === p.id));
  return { vistos, chegando, passaram: [...novas, ...antigas].filter((p) => aindaMostra(p, agora)).sort((a, b) => b.em - a.em) };
}

/** Lista para a tela: mantém quem está chegando e tira o horário estimado que é desse mesmo ônibus. */
export function comChegando(chegadas: Chegada[], m: Pick<Memoria, "chegando" | "passaram">): Chegada[] {
  const mesmos = new Set([...m.chegando, ...m.passaram].map((c) => `${c.linha}|${c.sentido}`));
  return [...m.chegando, ...chegadas.filter((c) => c.aoVivo || c.minutos >= 5 || !mesmos.has(`${c.linha}|${c.sentido}`))].sort((a, b) => a.minutos - b.minutos);
}
