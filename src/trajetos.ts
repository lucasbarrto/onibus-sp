import { useState } from "react";
import { lerTrajetos, salvarCaminho, type Caminho, type Sentido, type Trajeto } from "./core/trajetos";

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
