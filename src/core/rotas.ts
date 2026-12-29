import { distancia } from "./geo.js";
import type { Chegada, Rota, Trecho } from "./tipos.js";

const MIN = 60000;
const ms = (iso: string) => Date.parse(iso);
const iso = (t: number) => new Date(t).toISOString();
const anda = (t: Trecho) => t.tipo === "a-pe";

/**
 * Velocidade média com as paradas (km/h). A tabela das fontes deixa o metrô lento demais: L3 a 24 km/h, 53 min de ponta a ponta.
 * L1 e L2: relatório do Metrô de 2018 (30 e 32). L3: 33, que dá os 40 min que se leva na prática; o relatório de 2018 fala em 36.
 * L4, L5, L15 e trens ficam com a tabela, por falta de número confiável.
 */
export const VELOCIDADE: Record<string, number> = { "METRÔ L1": 30, "METRÔ L2": 32, "METRÔ L3": 33 };

/** Duração do trecho em ms: a da tabela, ou a da velocidade oficial do metrô se for menor. */
function duracaoDoTrecho(t: Trecho): number {
  const tabela = ms(t.fim) - ms(t.inicio), v = VELOCIDADE[t.linha ?? ""];
  if (t.tipo !== "trilho" || !v || !t.pontos) return tabela;
  const metros = t.pontos.reduce((s, p, i) => (i ? s + distancia(t.pontos![i - 1]!, p) : 0), 0);
  return Math.min(tabela, Math.ceil(metros / 1000 / v * 60) * MIN);
}

/** Previsões ao vivo por ponto, com minutos contados a partir de `agora`. */
export type AoVivoPorPonto = Map<string, Chegada[]>;

/** Pontos de embarque e descida que vale consultar ao vivo: a SPTrans só prevê a próxima hora, mais ou menos. */
export function pontosParaConsultar(rotas: Rota[], agora: number, limite = 16): string[] {
  const ids = rotas.flatMap((r) => r.trechos.flatMap((t) => (t.tipo === "onibus" && ms(t.inicio) < agora + 60 * MIN ? [t.pontoId, t.pontos?.at(-1)?.id] : [])));
  return [...new Set(ids.filter((x): x is string => !!x))].slice(0, limite);
}

/**
 * Quanto os ônibus da linha estão levando agora entre o embarque e a descida, em ms: a previsão do próprio ônibus
 * ou, sem ela, a mediana dos outros que aparecem nos dois pontos. É assim que o trânsito de agora entra na conta.
 */
function ritmoDeAgora(t: Trecho, vivo: AoVivoPorPonto, prefixo?: string): number | null {
  const daLinha = (id?: string) => (vivo.get(id ?? "") ?? []).filter((c) => c.linha === t.linha && c.sentido === t.sentido && c.veiculo);
  const descidas = daLinha(t.pontos?.at(-1)?.id), tempos: number[] = [];
  for (const c of daLinha(t.pontoId)) {
    const d = descidas.filter((x) => x.veiculo!.prefixo === c.veiculo!.prefixo && x.minutos > c.minutos).sort((a, b) => a.minutos - b.minutos)[0];
    if (!d) continue;
    if (c.veiculo!.prefixo === prefixo) return (d.minutos - c.minutos) * MIN;
    tempos.push(d.minutos - c.minutos);
  }
  return tempos.length ? tempos.sort((a, b) => a - b)[tempos.length >> 1]! * MIN : null;
}

/**
 * Refaz os horários da rota, trecho por trecho: usa o ônibus que está mesmo vindo e o tempo que ele leva até a descida,
 * que já inclui o trânsito de agora. Sem ao vivo, fica o horário da tabela.
 */
export function ajustarRota(rota: Rota, vivo: AoVivoPorPonto, agora: number): Rota {
  const trechos: Trecho[] = [];
  const primeiro = rota.trechos.findIndex((t) => !anda(t));
  if (primeiro < 0) return rota;
  const ateOPonto = rota.trechos.slice(0, primeiro).reduce((s, t) => s + ms(t.fim) - ms(t.inicio), 0);
  let livre = 0; // quando a pessoa está pronta para o próximo trecho
  rota.trechos.forEach((t, i) => {
    if (i < primeiro) return;
    let inicio: number, dura = duracaoDoTrecho(t), aoVivo = false, vem: Chegada | undefined;
    if (anda(t)) inicio = livre;
    else {
      const espera = i === primeiro ? 0 : Math.max(0, ms(t.inicio) - ms(rota.trechos[i - 1]!.fim));
      const pronto = i === primeiro ? agora + ateOPonto : livre;
      vem = (vivo.get(t.pontoId ?? "") ?? [])
        .filter((c) => c.linha === t.linha && c.sentido === t.sentido && agora + (c.minutos + 1) * MIN > pronto)
        .sort((a, b) => a.minutos - b.minutos)[0];
      if (t.tipo === "onibus" && vem) {
        aoVivo = true;
        inicio = Math.max(pronto, agora + vem.minutos * MIN);
      } else if (i === primeiro) inicio = ms(t.inicio);
      else if (t.tipo === "trilho") inicio = livre + espera; // passa a toda hora: mantém a espera da tabela
      // Perdeu o ônibus da tabela porque o trecho anterior atrasou: conta uma espera nova.
      else inicio = livre <= ms(t.inicio) ? ms(t.inicio) : livre + Math.max(espera, 5 * MIN);
    }
    if (t.tipo === "onibus") dura = ritmoDeAgora(t, vivo, vem?.veiculo?.prefixo) ?? dura;
    livre = inicio + dura;
    trechos.push({ ...t, inicio: iso(inicio), fim: iso(livre), minutos: Math.round(dura / MIN), ...(aoVivo ? { aoVivo } : {}) });
  });
  let t0 = ms(trechos[0]!.inicio);
  for (const t of rota.trechos.slice(0, primeiro).reverse()) {
    const d = ms(t.fim) - ms(t.inicio);
    trechos.unshift({ ...t, inicio: iso(t0 - d), fim: iso(t0) });
    t0 -= d;
  }
  return { ...rota, inicio: iso(t0), fim: iso(livre), minutos: Math.round((livre - t0) / MIN), trechos, ...(trechos[primeiro]!.aoVivo ? { aoVivo: true } : {}) };
}

const embarque = (r: Rota) => r.trechos.find((t) => !anda(t))?.inicio ?? r.inicio;

/** Junta a mesma rota em horários diferentes, tira as que não compensam e põe primeiro quem chega antes. */
export function organizarRotas(rotas: Rota[], limite = 6): Rota[] {
  const grupos = new Map<string, Rota[]>();
  for (const r of rotas) {
    // Mesmas linhas saindo do mesmo ponto são a mesma rota, ainda que a troca seja em outra parada.
    const usa = r.trechos.filter((t) => !anda(t)), k = [usa[0]?.pontoId, ...usa.map((t) => `${t.linha}|${t.sentido}`)].join(">");
    grupos.set(k, [...(grupos.get(k) ?? []), r]);
  }
  const unicas = [...grupos.values()].map((g): Rota => {
    const [r, ...resto] = g.sort((a, b) => ms(a.fim) - ms(b.fim) || b.inicio.localeCompare(a.inicio));
    const depois = [...new Set(resto.map(embarque))].filter((h) => ms(h) > ms(embarque(r!))).sort().slice(0, 3);
    return depois.length ? { ...r!, proximas: depois } : r!;
  });
  const primeira = Math.min(...unicas.map((r) => ms(r.fim)));
  const pior = (r: Rota, o: Rota) => o !== r && ms(o.fim) <= ms(r.fim) && ms(o.inicio) >= ms(r.inicio) && o.trocas <= r.trocas && o.metrosAPe <= r.metrosAPe + 200
    && (ms(o.fim) < ms(r.fim) || ms(o.inicio) > ms(r.inicio) || o.trocas < r.trocas);
  return unicas
    .filter((r) => ms(r.fim) <= primeira + 45 * MIN && !unicas.some((o) => pior(r, o)))
    .sort((a, b) => ms(a.fim) - ms(b.fim) || a.minutos - b.minutos)
    .slice(0, limite);
}
