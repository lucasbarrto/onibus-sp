import { distancia } from "./geo.js";
import type { Chegada, Coord, Modo, Rota, Trecho } from "./tipos.js";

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

/** Linhas com um ônibus que, agora, passa no embarque e depois na descida do trecho. */
function outrasAgora(t: Trecho, vivo: AoVivoPorPonto): string[] {
  const descidas = vivo.get(t.pontos?.at(-1)?.id ?? "") ?? [];
  return [...new Set((vivo.get(t.pontoId ?? "") ?? []).filter((c) => c.veiculo && c.linha !== t.linha
    && descidas.some((d) => d.linha === c.linha && d.sentido === c.sentido && d.veiculo?.prefixo === c.veiculo!.prefixo && d.minutos > c.minutos)).map((c) => c.linha))];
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
    const outras = t.tipo === "onibus" ? outrasAgora(t, vivo) : [];
    trechos.push({ ...t, inicio: iso(inicio), fim: iso(livre), minutos: Math.round(dura / MIN), ...(aoVivo ? { aoVivo } : {}), ...(outras.length ? { outras } : {}) });
  });
  let t0 = ms(trechos[0]!.inicio);
  for (const t of rota.trechos.slice(0, primeiro).reverse()) {
    const d = ms(t.fim) - ms(t.inicio);
    trechos.unshift({ ...t, inicio: iso(t0 - d), fim: iso(t0) });
    t0 -= d;
  }
  return { ...rota, inicio: iso(t0), fim: iso(livre), minutos: Math.round((livre - t0) / MIN), trechos, ...(trechos[primeiro]!.aoVivo ? { aoVivo: true } : {}) };
}

/** Caminhada até um ponto: linha reta mais 30% de desvio das ruas, a 72 m por minuto. */
export function caminhada(de: Coord, ate: Coord): { metros: number; minutos: number } {
  const metros = Math.round(distancia(de, ate) * 1.3);
  return { metros, minutos: metros < 40 ? 0 : Math.ceil(metros / 72) };
}

/** A busca que evita andar muito na troca devolve a caminhada com tempo em dobro: volta ao tempo real, e o resto vira espera. */
export const andarDeVerdade = (r: Rota): Rota => ({ ...r, trechos: r.trechos.map((t, i) => {
  const minutos = Math.max(1, Math.ceil((t.metros ?? 0) / 72));
  return !anda(t) || !i || i === r.trechos.length - 1 || !t.metros || minutos >= t.minutos ? t : { ...t, minutos, fim: iso(ms(t.inicio) + minutos * MIN) };
}) });

const numeroDaRua = (nome = "") => { const m = /,\s*(\d+)/.exec(nome); return m ? Number(m[1]) : null; };
/** Dois endereços do mesmo lado da rua: os dois números são pares ou os dois são ímpares. */
const mesmoLado = (a?: string, b?: string) => { const x = numeroDaRua(a), y = numeroDaRua(b); return x !== null && y !== null && x % 2 === y % 2; };

/** Linha reta como polyline codificada, com 5 casas. */
function reta(...cs: Coord[]): string {
  let texto = "", lat = 0, lon = 0;
  const numero = (n: number) => { let v = n < 0 ? -2 * n - 1 : 2 * n; while (v >= 32) { texto += String.fromCharCode((v % 32) + 95); v = Math.floor(v / 32); } texto += String.fromCharCode(v + 63); };
  for (const c of cs) { const a = Math.round(c.lat * 1e5), b = Math.round(c.lon * 1e5); numero(a - lat); numero(b - lon); lat = a; lon = b; }
  return texto;
}

/**
 * Rotas buscadas a partir de um ponto escolhido: fica com as que embarcam nele e põe na frente a caminhada desde a origem.
 * O mesmo ponto pode ter outro código na rede de outra empresa, mas a fonte também junta os dois lados da rua, e o outro
 * lado é justamente o que a pessoa não quer. Só vale a até 12 m e com número par ou ímpar igual; na dúvida, fica de fora.
 */
export function sairDoPonto(rotas: Rota[], origem: Coord, ponto: Coord & { id: string; nome?: string }): Rota[] {
  const { metros, minutos } = caminhada(origem, ponto);
  return rotas.flatMap((r) => {
    const t = r.trechos[0];
    const sobe = t?.pontos?.[0];
    if (!t || anda(t) || (t.pontoId !== ponto.id && (!sobe || distancia(sobe, ponto) > 12 || !mesmoLado(sobe.nome, ponto.nome)))) return [];
    if (!minutos) return [r];
    const inicio = iso(ms(r.inicio) - minutos * MIN);
    const pe: Trecho = { tipo: "a-pe", de: "Origem", para: t.de, inicio, fim: r.inicio, minutos, metros, desenho: { pontos: reta(origem, ponto), precisao: 5 } };
    return [{ ...r, inicio, minutos: r.minutos + minutos, metrosAPe: r.metrosAPe + metros, trechos: [pe, ...r.trechos] }];
  });
}

/** Fica com as rotas do tipo pedido: "metro" e "trem" precisam mesmo usar o metrô ou o trem. */
export const doTipo = (rotas: Rota[], modo: Modo): Rota[] =>
  modo === "" ? rotas : rotas.filter((r) => (modo === "onibus" ? r.trechos.every((t) => t.tipo !== "trilho") : r.trechos.some((t) => t.modo === modo)));

/** Entre as entradas de um lugar grande, andar 1 km a mais não compensa para ganhar 1 min: cada 2 min a pé contam 1 a mais. */
const chegada = (r: Rota) => ms(r.fim) + (r.entrada ? (r.metrosAPe / 144) * MIN : 0);
const embarque = (r: Rota) => r.trechos.find((t) => !anda(t))?.inicio ?? r.inicio;

/** Quantos minutos uma troca a mais precisa poupar para valer a pena: cada uma é mais uma espera. Metrô e trem passam a toda hora: pesam a metade. */
export const MIN_POR_TROCA = 10;
const custo = (r: Rota) => chegada(r) + r.trechos.filter((t) => !anda(t)).slice(1).reduce((s, t) => s + (t.tipo === "trilho" ? MIN_POR_TROCA / 2 : MIN_POR_TROCA), 0) * MIN;

const conduz = (r: Rota) => r.trechos.filter((t) => !anda(t));
/** O ônibus de `o` também passa no embarque e na descida de `t`, até 1 h depois. */
function fazOTrecho(o: Trecho, t: Trecho): boolean {
  if (o.linha === t.linha && o.sentido === t.sentido && o.pontoId === t.pontoId) return true;
  if (o.tipo !== "onibus" || t.tipo !== "onibus" || ms(o.inicio) > ms(t.inicio) + 60 * MIN) return false;
  const ids = (o.pontos ?? []).map((p) => p.id), sobe = ids.indexOf(t.pontoId ?? "-"), desce = ids.lastIndexOf(t.pontos?.at(-1)?.id ?? "-");
  return sobe >= 0 && desce > sobe;
}
/** Rotas pelos mesmos pontos com outra linha viram uma só: fica a melhor, com as outras linhas anotadas no trecho. */
function juntarLinhas(rotas: Rota[]): Rota[] {
  const saida: Rota[] = [];
  for (const r of [...rotas].sort((a, b) => custo(a) - custo(b))) {
    const us = conduz(r), i = saida.findIndex((x) => { const xs = conduz(x); return xs.length === us.length && us.every((t, n) => fazOTrecho(t, xs[n]!)); });
    if (i < 0) { saida.push(r); continue; }
    const x = saida[i]!;
    let n = -1;
    const trechos = x.trechos.map((t) => {
      if (anda(t)) return t;
      const o = us[++n]!, outras = [...new Set([...(t.outras ?? []), o.linha ?? "", ...(o.pontoId === t.pontoId && o.pontos?.at(-1)?.id === t.pontos?.at(-1)?.id ? o.outras ?? [] : [])])].filter((l) => l && l !== t.linha);
      return outras.length ? { ...t, outras } : t;
    });
    const proximas = [...new Set([...(x.proximas ?? []), embarque(r), ...(r.proximas ?? [])])].filter((h) => ms(h) > ms(embarque(x))).sort().slice(0, 3);
    saida[i] = { ...x, trechos, ...(proximas.length ? { proximas } : {}) };
  }
  return saida;
}

/** Junta a mesma rota em horários diferentes, tira as que não compensam e põe primeiro a melhor: chegada e trocas pesam juntas. */
export function organizarRotas(rotas: Rota[], limite = 6): Rota[] {
  const grupos = new Map<string, Rota[]>();
  for (const r of rotas) {
    // Mesmas linhas saindo do mesmo ponto são a mesma rota, ainda que a troca seja em outra parada.
    const usa = r.trechos.filter((t) => !anda(t)), k = [usa[0]?.pontoId, ...usa.map((t) => `${t.linha}|${t.sentido}`)].join(">");
    grupos.set(k, [...(grupos.get(k) ?? []), r]);
  }
  const unicas = juntarLinhas([...grupos.values()].map((g): Rota => {
    const [r, ...resto] = g.sort((a, b) => chegada(a) - chegada(b) || ms(a.fim) - ms(b.fim) || b.inicio.localeCompare(a.inicio) || a.metrosAPe - b.metrosAPe);
    const depois = [...new Set(resto.map(embarque))].filter((h) => ms(h) > ms(embarque(r!))).sort().slice(0, 3);
    return depois.length ? { ...r!, proximas: depois } : r!;
  }));
  const primeira = Math.min(...unicas.map((r) => ms(r.fim)));
  const pior = (r: Rota, o: Rota) => o !== r && ms(o.fim) <= ms(r.fim) && ms(o.inicio) >= ms(r.inicio) && o.trocas <= r.trocas && o.metrosAPe <= r.metrosAPe + 200
    && (ms(o.fim) < ms(r.fim) || ms(o.inicio) > ms(r.inicio) || o.trocas < r.trocas);
  // Troca demais: outra rota tem menos trocas e chega quase junto. Com até 1 troca, a rota fica como opção.
  const trocaATroco = (r: Rota, o: Rota) => r.trocas > 1 && o.trocas < r.trocas && custo(o) < custo(r);
  return unicas
    .filter((r) => ms(r.fim) <= primeira + 45 * MIN && !unicas.some((o) => pior(r, o) || trocaATroco(r, o)))
    .sort((a, b) => custo(a) - custo(b) || a.trocas - b.trocas || a.minutos - b.minutos)
    .slice(0, limite);
}
