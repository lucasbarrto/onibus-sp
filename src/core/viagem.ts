import { decodificar } from "./apresentar.js";
import { distancia } from "./geo.js";
import type { Coord, LinhaServe, Ponto, Trilho } from "./tipos.js";

/** Um ônibus da viagem: os pontos vão até aquele em que a pessoa desce (o último). */
export interface Etapa { linha: string; destino: string; cor?: string; /** Só em trajeto salvo: metrô e trem não têm aviso de descida, porque o GPS falha no túnel. */ modo?: Trilho; pontos: Ponto[]; desenho: { pontos: string; precisao: number };
  /** Minutos da rota entre o embarque e a descida. */ minutos?: number;
  /** Minutos da descida até o embarque do próximo ônibus, quando há metrô ou trem no meio. Vazio: é só a caminhada. */ ateProxima?: number }
export interface Viagem {
  etapas: Etapa[];
  atual: number;
  fase: "abordo" | "chegou";
  /** Metros já percorridos no traçado; null até o primeiro sinal de GPS bom. */
  s: number | null;
  /** Momento do último sinal aproveitado. */
  em: number;
  inicio: number;
  /** Sinais seguidos longe do traçado. */
  fora: number;
  passouDoPonto: boolean;
}
export interface Sinal extends Coord { precisao: number }

const LONGE = 120; // distância máxima até o traçado para aceitar o sinal
const FOLGA = 20; // o ponto só conta como passado depois de andar isto
const CHEGOU = 45;

interface Traco { coords: [number, number][]; acum: number[]; pontos: number[] }
const prontos = new WeakMap<Etapa, Traco>();

/** Lugares do traçado (em metros desde o início) perto de uma coordenada, dentro de um trecho. */
function projetar(t: Pick<Traco, "coords" | "acum">, c: Coord, de: number, ate: number): { s: number; d: number }[] {
  const kx = 111320 * Math.cos((c.lat * Math.PI) / 180), ky = 111320, saida: { s: number; d: number }[] = [];
  for (let i = 1; i < t.coords.length; i++) {
    const s0 = t.acum[i - 1]!, s1 = t.acum[i]!;
    if (s1 < de || s0 > ate || s1 === s0) continue;
    const ax = (t.coords[i - 1]![0] - c.lon) * kx, ay = (t.coords[i - 1]![1] - c.lat) * ky;
    const vx = (t.coords[i]![0] - c.lon) * kx - ax, vy = (t.coords[i]![1] - c.lat) * ky - ay;
    const f = Math.min(1, Math.max(0, -(ax * vx + ay * vy) / (vx * vx + vy * vy || 1)));
    const s = Math.min(ate, Math.max(de, s0 + f * (s1 - s0))), g = (s - s0) / (s1 - s0);
    saida.push({ s, d: Math.hypot(ax + g * vx, ay + g * vy) });
  }
  return saida;
}
/** Onde a rua é usada duas vezes, prefere a primeira passagem. */
function melhor(l: { s: number; d: number }[], tolerancia: number) {
  const min = Math.min(...l.map((x) => x.d));
  const i = l.findIndex((x) => x.d <= min + tolerancia);
  if (i < 0) return null;
  // Desce até o ponto mais próximo daquela mesma passagem.
  let j = i;
  while (j + 1 < l.length && l[j + 1]!.d <= l[j]!.d) j++;
  return l[j]!;
}

export function tracado(e: Etapa): Traco {
  const salvo = prontos.get(e);
  if (salvo) return salvo;
  let coords = decodificar(e.desenho.pontos, e.desenho.precisao);
  if (coords.length < 2) coords = e.pontos.map((p) => [p.lon, p.lat]);
  const acum = [0];
  for (let i = 1; i < coords.length; i++) acum.push(acum[i - 1]! + distancia({ lon: coords[i - 1]![0], lat: coords[i - 1]![1] }, { lon: coords[i]![0], lat: coords[i]![1] }));
  const total = acum.at(-1)!, pontos: number[] = [];
  for (const p of e.pontos) pontos.push(melhor(projetar({ coords, acum }, p, pontos.at(-1) ?? 0, total), 20)?.s ?? pontos.at(-1) ?? 0);
  const t = { coords, acum, pontos };
  prontos.set(e, t);
  return t;
}

/** A parte do desenho entre o embarque e a descida: o de outra linha vem com o itinerário inteiro. */
export function caminhoDaEtapa(e: Etapa): [number, number][] {
  const t = tracado(e), de = t.pontos[0]!, ate = t.pontos.at(-1)!, par = (p: Coord): [number, number] => [p.lon, p.lat];
  return [par(e.pontos[0]!), ...t.coords.filter((_, i) => t.acum[i]! > de && t.acum[i]! < ate), par(e.pontos.at(-1)!)];
}

export const comecar = (etapas: Etapa[], agora: number, atual = 0): Viagem => ({ etapas, atual, fase: "abordo", s: null, em: agora, inicio: agora, fora: 0, passouDoPonto: false });
/** Passa para o próximo ônibus. Com `l`, a pessoa entrou em outra linha que também serve. */
export const proximaEtapa = (v: Viagem, agora: number, l?: LinhaServe): Viagem =>
  ({ ...comecar(v.etapas.map((e, i) => (i === v.atual + 1 ? comLinha(e, l) : e)), agora, v.atual + 1), inicio: v.inicio });
/** A mesma etapa feita por outra linha: mudam os pontos e o caminho; o resto do plano fica. */
export const comLinha = (e: Etapa, l?: LinhaServe): Etapa =>
  !l || l.linha === e.linha ? e : { ...e, linha: l.linha, destino: l.destino, cor: l.cor, pontos: l.pontos, desenho: l.desenho };
/** Põe o desenho da rua que chegou depois na etapa de agora e procura a pessoa nele de novo. */
export function comDesenho(v: Viagem, etapa: Etapa, desenho: Etapa["desenho"]): Viagem {
  if (v.fase !== "abordo" || v.etapas[v.atual] !== etapa) return v;
  return { ...v, s: null, fora: 0, etapas: v.etapas.map((e) => (e === etapa ? { ...e, desenho } : e)) };
}

/** Avança a viagem com um sinal de GPS. O progresso só anda para a frente. */
export function avancar(v: Viagem, sinal: Sinal, agora: number): Viagem {
  if (v.fase !== "abordo" || sinal.precisao > 100) return v;
  const e = v.etapas[v.atual]!, t = tracado(e), total = t.acum.at(-1)!, fim = t.pontos.at(-1)!;
  const descida = distancia(sinal, e.pontos.at(-1)!);
  // Ônibus não salta: procura perto de onde estava, com folga para o tempo sem sinal (até 25 m/s).
  const janela = v.s === null || v.fora >= 3 ? [v.s ?? 0, total] : [v.s - 60, v.s + 300 + ((agora - v.em) / 1000) * 25];
  const achado = melhor(projetar(t, sinal, Math.max(0, janela[0]!), Math.min(total, janela[1]!)), v.s === null || v.fora >= 3 ? 25 : 5);
  if (!achado || achado.d > LONGE) {
    const fora = v.fora + 1;
    const passou = fora >= 2 && v.s !== null && v.s > fim - 500 && descida > 150;
    return { ...v, fora, ...(passou ? { fase: "chegou" as const, passouDoPonto: true } : {}) };
  }
  const s = Math.max(v.s ?? 0, achado.s);
  const chegou = s >= fim - CHEGOU;
  return { ...v, s, em: agora, fora: 0, fase: chegou ? "chegou" : "abordo", passouDoPonto: chegou && s > fim + 150 };
}

/** Quantos pontos já ficaram para trás e quantos faltam, contando o da descida. */
export function progresso(v: Viagem): { passados: number; faltam: number; metros: number } {
  const p = tracado(v.etapas[v.atual]!).pontos;
  if (v.fase === "chegou") return { passados: p.length - 1, faltam: 0, metros: 0 };
  const s = v.s ?? -Infinity;
  // Quem já entrou no ônibus deixou o ponto de embarque para trás.
  const passados = Math.min(p.length - 1, Math.max(1, p.filter((x) => x + FOLGA < s).length));
  return { passados, faltam: p.length - passados, metros: Math.max(0, p.at(-1)! - (v.s ?? 0)) };
}

export interface Aviso { nivel: 1 | 2 | 3; titulo: string; texto: string }
export function avisoDaViagem(v: Viagem): Aviso | null {
  const nome = v.etapas[v.atual]!.pontos.at(-1)!.nome;
  if (v.fase === "chegou") return v.passouDoPonto
    ? { nivel: 3, titulo: "Seu ponto já passou", texto: `Dê sinal e desça no próximo. Seu ponto era ${nome}.` }
    : { nivel: 3, titulo: "Desça aqui", texto: nome };
  if (v.s === null) return null;
  const { faltam } = progresso(v);
  if (faltam === 1) return { nivel: 2, titulo: "Seu ponto é o próximo. Dê sinal!", texto: nome };
  if (faltam === 2) return { nivel: 1, titulo: "Você desce daqui a 2 pontos", texto: `Vá se preparando: ${nome}` };
  return null;
}
