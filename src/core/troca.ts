import { agruparChegadas, type GrupoChegadas } from "./apresentar.js";
import { distancia } from "./geo.js";
import { caminhada } from "./rotas.js";
import type { Chegada, Coord, LinhaServe, Rota } from "./tipos.js";
import { separarChegadas } from "./trajetos.js";
import { progresso, tracado, type Etapa, type Viagem } from "./viagem.js";

/** Ônibus que a pessoa ainda consegue pegar no ponto: qualquer linha que serve, a partir da hora em que ela chega ali (`em` minutos). */
export function opcoesNoPonto(chegadas: Chegada[], linha: string, linhas: Pick<LinhaServe, "linha" | "sentido">[] | undefined, em: number): GrupoChegadas[] {
  return agruparChegadas(separarChegadas(chegadas, linha, linhas).servem.filter((c) => !c.modo && c.minutos >= em));
}

/** Longe disto, o ônibus da mesma linha no GPS da SPTrans não é o da pessoa. A posição chega com uns 20 a 40 s de atraso. */
const MESMO_ONIBUS = 500;
/** Sem o tempo da rota: 15 km/h, em metros por minuto. */
const RITMO = 250;

/**
 * Minutos até a descida. Vale a previsão da SPTrans para o ônibus da linha que está junto da pessoa, que já conta o trânsito;
 * sem ele, a parte do caminho que falta no tempo da rota.
 */
export function minutosAteDescer(v: Viagem, naDescida: Chegada[], eu: Coord | null): number {
  if (v.fase === "chegou") return 0;
  const e = v.etapas[v.atual]!;
  const meu = eu && naDescida.filter((c) => c.linha === e.linha && c.veiculo).map((c) => ({ m: c.minutos, d: distancia(c.veiculo!, eu) })).sort((a, b) => a.d - b.d)[0];
  if (meu && meu.d <= MESMO_ONIBUS) return meu.m;
  const p = tracado(e).pontos, total = p.at(-1)! - p[0]!, falta = Math.min(total, progresso(v).metros);
  return total > 0 ? Math.ceil((falta / total) * (e.minutos ?? total / RITMO)) : 0;
}

/** Minutos até a pessoa estar no ponto do próximo ônibus. */
export function minutosAteAProxima(v: Viagem, naDescida: Chegada[], eu: Coord | null): number {
  const e = v.etapas[v.atual]!, ponto = v.etapas[v.atual + 1]?.pontos[0];
  if (!ponto) return 0;
  const aPe = (de: Coord) => (e.ateProxima === undefined ? caminhada(de, ponto).minutos : Math.min(e.ateProxima, caminhada(de, ponto).minutos));
  return v.fase === "chegou" ? aPe(eu ?? e.pontos.at(-1)!) : minutosAteDescer(v, naDescida, eu) + (e.ateProxima ?? aPe(e.pontos.at(-1)!));
}

/** Os trechos da rota que não são a pé, prontos para a viagem. */
export function etapasDaRota(rota: Rota): Etapa[] {
  const min = (a: string, b: string) => Math.max(0, Math.round((Date.parse(b) - Date.parse(a)) / 60000));
  return rota.trechos.flatMap((t, i): Etapa[] => {
    if (t.tipo === "a-pe" || !t.pontos) return [];
    const depois = rota.trechos.slice(i + 1), j = depois.findIndex((x) => x.tipo === "onibus");
    // Metrô e trem não têm etapa na viagem: o tempo deles entra na espera pelo próximo ônibus.
    const comTrilho = t.tipo === "onibus" && j > 0 && depois.slice(0, j).some((x) => x.tipo === "trilho");
    return [{ linha: t.linha ?? "", destino: t.destino ?? "", cor: t.cor, ...(t.modo ? { modo: t.modo } : {}), pontos: t.pontos, desenho: t.desenho, minutos: t.minutos, ...(comTrilho ? { ateProxima: min(t.fim, depois[j - 1]!.fim) } : {}) }];
  });
}
