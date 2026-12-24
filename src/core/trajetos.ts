import type { Chegada, Lugar } from "./tipos.js";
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

/** Separa os ônibus da linha salva dos outros que passam no mesmo ponto. */
export function separarChegadas(chegadas: Chegada[], linha: string) {
  return { minha: chegadas.filter((c) => c.linha === linha), outras: chegadas.filter((c) => c.linha !== linha) };
}
