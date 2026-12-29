import { useEffect, useMemo, useRef, useState } from "react";
import { aindaMostra, atualizarPassagens, comChegando, idDe, memoriaVazia, type Gps, type Memoria } from "./core/passagens";
import type { Chegada, Ponto, Veiculo } from "./core/tipos";
import { buscar, useDados } from "./dados";

// Fica fora da tela para não esquecer os ônibus quando a pessoa troca de ponto ou de aba.
const memorias = new Map<string, Memoria>();

/**
 * Chegadas de um ponto, com quem está encostando e quem acabou de passar. Atualiza a cada 10 s, ou a cada 4 s com
 * `rapido` (a pessoa está olhando os ônibus no mapa). Ligar o `rapido` já busca na hora.
 */
export function useChegadas(ponto?: Ponto, rapido = false) {
  const r = useDados<{ chegadas: Chegada[]; aoVivoDisponivel: boolean }>(ponto ? `chegadas?ponto=${ponto.id}` : null, rapido ? 4000 : 10000);
  const [gps, setGps] = useState<Gps>(new Map());
  const visao = useMemo(() => {
    if (!ponto || !r.dados) return null;
    const em = Date.now(), m = atualizarPassagens(memorias.get(ponto.id) ?? memoriaVazia(), r.dados.chegadas, r.dados.aoVivoDisponivel, em, ponto, gps);
    memorias.set(ponto.id, m);
    return { chegadas: comChegando(r.dados.chegadas, m), passaram: m.passaram, sumidos: m.chegando, em };
  }, [r.dados, ponto?.id, gps]);
  // Quem saiu da lista do ponto antes de chegar continua no GPS da linha: é por ele que se sabe se já passou.
  // Uma consulta por linha a cada 12 s: o GPS muda a cada 20 a 40 s, e /api aceita 60 consultas por minuto de cada internet.
  const consultas = useRef(new Map<string, number>());
  useEffect(() => {
    const agora = Date.now(), linhas = new Map(visao?.sumidos.map((c) => [`${c.linha}|${c.sentido}`, c]));
    for (const [k, c] of [...linhas].filter(([k]) => agora - (consultas.current.get(k) ?? 0) >= 12000).slice(0, 3)) {
      consultas.current.set(k, agora);
      buscar<{ veiculos: Veiculo[] }>(`aovivo?linha=${c.linha}&sentido=${c.sentido}`).then(
        ({ veiculos }) => setGps((antes) => new Map([...antes, ...veiculos.map((v) => [idDe(v.prefixo, c.linha, c.sentido), v] as const)])),
        () => {}, // sem GPS, vale a estimativa
      );
    }
  }, [r.dados]);
  const agora = Date.now();
  return { ...r, chegadas: visao?.chegadas, em: visao?.em, agora, passaram: (visao?.passaram ?? []).filter((p) => aindaMostra(p, agora)) };
}
