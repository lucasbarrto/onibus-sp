import type { Chegada, LinhaServe, Lugar } from "./tipos.js";
import type { Etapa } from "./viagem.js";
import { semAcento } from "./linhas.js";

export type Sentido = "ida" | "volta";
/** Um caminho salvo: a primeira etapa começa no ponto onde a pessoa pega o ônibus. */
export interface Caminho { de: Lugar; para: Lugar; etapas: Etapa[] }
export interface Trajeto { id: string; nome: string; ida?: Caminho; volta?: Caminho }

export const outro = (s: Sentido): Sentido => (s === "ida" ? "volta" : "ida");

/** Salva um sentido. Se já existe trajeto com o nome, completa ou troca só aquele sentido. */
export function salvarCaminho(lista: Trajeto[], nome: string, sentido: Sentido, caminho: Caminho): Trajeto[] {
  const limpo = nome.trim().slice(0, 30), id = semAcento(limpo).replace(/[^a-z0-9]+/g, "-") || "trajeto";
  const antigo = lista.find((t) => t.id === id);
  const novo: Trajeto = { ...(antigo ?? { id, nome: limpo }), [sentido]: caminho };
  return antigo ? lista.map((t) => (t.id === id ? novo : t)) : [...lista, novo];
}

/** Lê o que estava guardado no aparelho e descarta o que estiver quebrado. */
export function lerTrajetos(texto: string | null): Trajeto[] {
  try {
    const v: unknown = JSON.parse(texto ?? "[]");
    const bom = (c?: Caminho) => !!c?.etapas?.length && c.etapas.every((e) => e.pontos?.length > 1 && !!e.linha);
    return (Array.isArray(v) ? (v as Trajeto[]) : []).flatMap((t) => {
      if (!t?.id || !t.nome || (!bom(t.ida) && !bom(t.volta))) return [];
      return [{ id: t.id, nome: t.nome, ...(bom(t.ida) ? { ida: t.ida } : {}), ...(bom(t.volta) ? { volta: t.volta } : {}) }];
    });
  } catch { return []; }
}

/** Separa quem leva até a descida (a linha salva e as outras que também servem) do resto que passa no ponto. */
export function separarChegadas(chegadas: Chegada[], linha: string, servem: Pick<LinhaServe, "linha" | "sentido">[] = []) {
  const chaves = new Set(servem.map((l) => `${l.linha}|${l.sentido}`));
  const serve = (c: Chegada) => c.linha === linha || chaves.has(`${c.linha}|${c.sentido}`);
  return { servem: chegadas.filter(serve), outras: chegadas.filter((c) => !serve(c)) };
}

/** Etapas da viagem quando a pessoa entra em outra linha que também serve: troca só o primeiro ônibus. */
export function etapasCom(caminho: Caminho, l?: LinhaServe): Etapa[] {
  const [primeira, ...resto] = caminho.etapas;
  const nova = !l || l.linha === primeira?.linha ? primeira! : { linha: l.linha, destino: l.destino, cor: l.cor, pontos: l.pontos, desenho: l.desenho };
  return [nova, ...resto].filter((e) => !e.modo);
}

/** Casa e trabalho: endereços guardados só neste aparelho. */
export type NomeLugar = "casa" | "trabalho";
export type MeusLugares = Partial<Record<NomeLugar, Lugar>>;
export function lerLugares(texto: string | null): MeusLugares {
  try {
    const v = JSON.parse(texto ?? "{}") as MeusLugares | null, saida: MeusLugares = {};
    for (const n of ["casa", "trabalho"] as const) {
      const l = v?.[n];
      if (l && typeof l.nome === "string" && l.nome && Number.isFinite(l.lat) && Number.isFinite(l.lon)) saida[n] = { nome: l.nome, detalhe: String(l.detalhe ?? ""), lat: l.lat, lon: l.lon };
    }
    return saida;
  } catch { return {}; }
}
