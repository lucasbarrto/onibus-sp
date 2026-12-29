import { useState } from "react";
import { lerLugares, lerTrajetos, salvarCaminho, salvarLugar, type Caminho, type MeuLugar, type Sentido, type Trajeto } from "./core/trajetos";
import type { Lugar, Ponto } from "./core/tipos";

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
/** Locais salvos (casa, trabalho e os que a pessoa criar), guardados só neste aparelho. */
export function useLugares() {
  const [lista, setLista] = useState<MeuLugar[]>(() => { try { return lerLugares(localStorage.getItem(CHAVE_LUGARES)); } catch { return []; } });
  const gravar = (nova: MeuLugar[]) => {
    try { localStorage.setItem(CHAVE_LUGARES, JSON.stringify(nova)); } catch { return false; }
    setLista(nova);
    return true;
  };
  return {
    lista,
    /** Devolve o que deu errado, ou "" se salvou. */
    salvar: (nome: string, lugar: Lugar, id?: string, pontos?: Ponto[]) => {
      const nova = salvarLugar(lista, nome, lugar, id, pontos);
      if (!nova) return "Você já tem um local com esse nome.";
      return gravar(nova) ? "" : "Não consegui salvar neste aparelho. O espaço pode estar cheio ou bloqueado.";
    },
    apagar: (id: string) => gravar(lista.filter((l) => l.id !== id)),
  };
}
export type ControleLugares = ReturnType<typeof useLugares>;
