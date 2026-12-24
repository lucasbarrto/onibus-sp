import type { Chegada } from "./tipos.js";

export interface Passagem { id: string; linha: string; destino: string; sentido: 1 | 2; cor?: string; em: number }
export interface Memoria { vistos: Map<string, { chegada: Chegada; em: number }>; passaram: Passagem[] }
export const memoriaVazia = (): Memoria => ({ vistos: new Map(), passaram: [] });

/** Minutos desde a passagem. */
export const passouHa = (p: Passagem, agora: number) => Math.max(0, Math.floor((agora - p.em) / 60000));
/** Mostra "Passou há 1 min" e "há 2 min"; com 3 minutos, some. */
export const aindaMostra = (p: Passagem, agora: number) => passouHa(p, agora) < 3;

/**
 * A SPTrans não avisa que um ônibus passou: ele só sai da lista de previsões do ponto.
 * Consideramos que passou quando faltavam até 2 min e ele sumiu (ou já aparece só na próxima volta).
 * Se o ao vivo estiver fora do ar, sumir não quer dizer nada, e a memória fica como estava.
 */
export function atualizarPassagens(m: Memoria, chegadas: Chegada[], aoVivoDisponivel: boolean, agora: number): Memoria {
  const passaram = m.passaram.filter((p) => aindaMostra(p, agora));
  if (!aoVivoDisponivel) return { vistos: m.vistos, passaram };
  const vistos: Memoria["vistos"] = new Map();
  for (const chegada of chegadas) {
    if (!chegada.aoVivo || !chegada.veiculo) continue;
    const id = `${chegada.veiculo.prefixo}|${chegada.linha}|${chegada.sentido}`;
    const antes = vistos.get(id);
    if (!antes || chegada.minutos < antes.chegada.minutos) vistos.set(id, { chegada, em: agora });
  }
  const vindo = (id: string) => (vistos.get(id)?.chegada.minutos ?? Infinity) <= 10;
  const novas: Passagem[] = [];
  for (const [id, { chegada: c, em }] of m.vistos) {
    if (c.minutos > 2 || vindo(id)) continue;
    novas.push({ id, linha: c.linha, destino: c.destino, sentido: c.sentido, cor: c.cor, em: Math.min(agora, em + c.minutos * 60000) });
  }
  // Se o ônibus voltou para a lista, ainda não tinha passado.
  const antigas = passaram.filter((p) => !vindo(p.id) && !novas.some((n) => n.id === p.id));
  return { vistos, passaram: [...novas, ...antigas].filter((p) => aindaMostra(p, agora)).sort((a, b) => b.em - a.em) };
}
