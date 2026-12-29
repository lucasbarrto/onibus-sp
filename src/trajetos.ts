import { useEffect, useState } from "react";
import { comNomes, lerLugares, lerTrajetos, salvarCaminho, salvarLugar, type Caminho, type MeuLugar, type Sentido, type Trajeto } from "./core/trajetos";
import type { Lugar, Ponto, PontoPerto } from "./core/tipos";
import { coordTexto } from "./dados";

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
    renomear: (nomes: Map<string, string>) => gravar(comNomes(lerTrajetos(localStorage.getItem(CHAVE)), nomes)),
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
    renomear: (nomes: Map<string, string>) => gravar(comNomes(lerLugares(localStorage.getItem(CHAVE_LUGARES)), nomes)),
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

/** Uma vez por aparelho: o que foi salvo com o nome da parada passa a mostrar rua e número. Sem rede, tenta na próxima abertura. */
export function useNomesNovos(trajetos: ControleTrajetos, lugares: ControleLugares) {
  useEffect(() => {
    try { if (localStorage.getItem("nomes") === "rua") return; } catch { return; }
    const salvos = [...trajetos.lista.flatMap((t) => [t.ida, t.volta]).flatMap((c) => c?.etapas ?? []).filter((e) => !e.modo).flatMap((e) => [e.pontos[0]!, e.pontos.at(-1)!]), ...lugares.lista.flatMap((l) => l.pontos ?? [])];
    const pontos = [...new Map(salvos.map((p) => [p.id, p])).values()], nomes = new Map<string, string>();
    void (async () => {
      try {
        for (const p of pontos) {
          if (nomes.has(p.id)) continue;
          const r = await fetch(`/api/pontos?perto=${coordTexto(p)}`, { cache: "no-store" });
          if (!r.ok) return;
          for (const x of ((await r.json()) as { pontos: PontoPerto[] }).pontos) nomes.set(x.id, x.nome);
        }
        if (!nomes.size || (trajetos.renomear(nomes) && lugares.renomear(nomes))) localStorage.setItem("nomes", "rua");
      } catch { /* sem rede ou sem armazenamento */ }
    })();
  }, []);
}
