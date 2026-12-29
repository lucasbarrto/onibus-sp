import { useState } from "react";
import { lerLugares, lerTrajetos, salvarCaminho, type Caminho, type MeusLugares, type NomeLugar, type Sentido, type Trajeto } from "./core/trajetos";
import type { Lugar } from "./core/tipos";

const CHAVE = "trajetos";
/** Trajetos da pessoa, guardados só neste aparelho. */
export function useTrajetos() {
  const [lista, setLista] = useState<Trajeto[]>(() => { try { return lerTrajetos(localStorage.getItem(CHAVE)); } catch { return []; } });
  /** Nome e sentido sugeridos ao salvar, quando a pessoa veio escolher a volta (ou a ida) que faltava. */
  const [sugestao, setSugestao] = useState<{ nome: string; sentido: Sentido } | null>(null);
  const gravar = (nova: Trajeto[]) => {
    try { localStorage.setItem(CHAVE, JSON.stringify(nova)); } catch { return false; }
    setLista(nova);
    return true;
  };
  return {
    lista, sugestao, setSugestao,
    salvar: (nome: string, sentido: Sentido, c: Caminho) => gravar(salvarCaminho(lista, nome, sentido, c)),
    apagar: (id: string) => gravar(lista.filter((t) => t.id !== id)),
  };
}
export type ControleTrajetos = ReturnType<typeof useTrajetos>;

const CHAVE_LUGARES = "meus-lugares";
/** Endereços de casa e trabalho, guardados só neste aparelho. */
export function useLugares() {
  const [lugares, setLugares] = useState<MeusLugares>(() => { try { return lerLugares(localStorage.getItem(CHAVE_LUGARES)); } catch { return {}; } });
  const salvar = (nome: NomeLugar, l: Lugar | null) => {
    const novos = { ...lugares };
    if (l) novos[nome] = l; else delete novos[nome];
    try { localStorage.setItem(CHAVE_LUGARES, JSON.stringify(novos)); } catch { return false; }
    setLugares(novos);
    return true;
  };
  return { lugares, salvar };
}
export type ControleLugares = ReturnType<typeof useLugares>;
