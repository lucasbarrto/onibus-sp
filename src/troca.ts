import { useMemo, useRef } from "react";
import { opcoesNoPonto } from "./core/troca";
import type { Chegada, LinhaServe } from "./core/tipos";
import type { Etapa } from "./core/viagem";
import { coordTexto, useDados } from "./dados";

/** Além disto a tabela não ajuda a escolher: fica só o horário da rota. */
export const ANTECEDENCIA = 180;
/** A hora pedida à API anda de 10 em 10 min, para não refazer a busca a cada minuto. */
const passo = (em: number) => (em < 20 ? 0 : Math.floor(em / 10) * 10);

/** Todos os ônibus que servem no embarque da etapa, contando de quando a pessoa chega lá (`em` minutos). Atualiza sozinho. */
export function useOpcoes(etapa: Pick<Etapa, "linha" | "pontos"> | undefined, em: number, intervalo = 20000) {
  const ponto = etapa?.pontos[0], fim = etapa?.pontos.at(-1), vale = !!ponto && !!fim && ponto.id.startsWith("br-sao-paulo_") && em <= ANTECEDENCIA;
  const chave = vale ? `${ponto.id}>${fim.id}` : "";
  // As linhas que servem não mudam no caminho: busca uma vez por embarque. As últimas chegadas ficam na tela enquanto vêm as novas.
  const guarda = useRef<{ chave: string; em: number; chegadas?: Chegada[] }>({ chave: "", em: 0 });
  if (guarda.current.chave !== chave) guarda.current = { chave, em: passo(em) };
  const s = useDados<{ linhas: LinhaServe[] }>(vale ? `servem?ponto=${ponto.id}&para=${coordTexto(fim)}&em=${guarda.current.em}&desenho=0` : null);
  const r = useDados<{ chegadas: Chegada[] }>(vale ? `chegadas?ponto=${ponto.id}&em=${passo(em)}` : null, intervalo);
  if (r.dados) guarda.current.chegadas = r.dados.chegadas;
  const chegadas = vale ? guarda.current.chegadas : undefined, linhas = s.dados?.linhas;
  const grupos = useMemo(() => opcoesNoPonto(chegadas ?? [], etapa?.linha ?? "", linhas, em), [chegadas, linhas, etapa?.linha, em]);
  return { grupos, linhas: (linhas ?? []).filter((l) => !l.modo), carregando: vale && (!chegadas || s.carregando), velho: !!r.erro && !!chegadas };
}
