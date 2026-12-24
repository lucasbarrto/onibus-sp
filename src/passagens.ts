import { useMemo } from "react";
import { aindaMostra, atualizarPassagens, comChegando, memoriaVazia, type Memoria } from "./core/passagens";
import type { Chegada, Ponto } from "./core/tipos";
import { useDados } from "./dados";

// Fica fora da tela para não esquecer os ônibus quando a pessoa troca de ponto ou de aba.
const memorias = new Map<string, Memoria>();

/** Chegadas de um ponto, atualizadas a cada 10 s, com quem está encostando e quem acabou de passar. */
export function useChegadas(ponto?: Ponto) {
  const r = useDados<{ chegadas: Chegada[]; aoVivoDisponivel: boolean }>(ponto ? `chegadas?ponto=${ponto.id}` : null, 10000);
  const visao = useMemo(() => {
    if (!ponto || !r.dados) return null;
    const em = Date.now(), m = atualizarPassagens(memorias.get(ponto.id) ?? memoriaVazia(), r.dados.chegadas, r.dados.aoVivoDisponivel, em, ponto);
    memorias.set(ponto.id, m);
    return { chegadas: comChegando(r.dados.chegadas, m), passaram: m.passaram, em };
  }, [r.dados, ponto?.id]);
  const agora = Date.now();
  return { ...r, chegadas: visao?.chegadas, em: visao?.em, agora, passaram: (visao?.passaram ?? []).filter((p) => aindaMostra(p, agora)) };
}
