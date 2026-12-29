import { useEffect, useRef, useState } from "react";
import type { Coord } from "./core/tipos";

export async function buscar<T>(caminho: string, sinal?: AbortSignal): Promise<T> {
  let r: Response;
  try { r = await fetch(`/api/${caminho}`, { signal: sinal }); } catch (e) {
    if (sinal?.aborted) throw e;
    throw new Error("Sem conexão. Confira a internet e tente de novo.");
  }
  const corpo = await r.json().catch(() => null);
  if (!r.ok || !corpo) throw new Error(corpo?.erro ?? "Não consegui consultar os dados agora.");
  return corpo as T;
}

// Respostas recentes, para voltar de uma tela sem buscar de novo nem trocar a rota que a pessoa abriu.
const guardadas = new Map<string, { dados: unknown; ate: number }>();
const recente = (caminho: string | null) => { const g = caminho ? guardadas.get(caminho) : undefined; return g && g.ate > Date.now() ? g.dados : null; };

/**
 * Busca um caminho da API e, com `intervalo`, atualiza sozinho enquanto o app está visível.
 * Se uma atualização falhar, mantém os últimos dados e informa o erro.
 */
export function useDados<T>(caminho: string | null, intervalo = 0) {
  const [estado, setEstado] = useState<{ caminho: string | null; dados: T | null; erro: string | null }>(() => {
    const dados = intervalo ? null : (recente(caminho) as T | null);
    return { caminho: dados ? caminho : null, dados, erro: null };
  });
  const [vez, setVez] = useState(0);
  useEffect(() => {
    if (!caminho) return;
    const pronto = intervalo ? null : (recente(caminho) as T | null);
    if (pronto) return setEstado({ caminho, dados: pronto, erro: null });
    const aborto = new AbortController();
    let relogio = 0;
    const rodar = async () => {
      clearTimeout(relogio);
      if (document.hidden) return;
      try {
        const dados = await buscar<T>(caminho, aborto.signal);
        if (!intervalo) guardadas.set(caminho, { dados, ate: Date.now() + 180000 });
        setEstado({ caminho, dados, erro: null });
      } catch (e) {
        if (aborto.signal.aborted) return;
        setEstado((a) => ({ caminho, dados: a.caminho === caminho ? a.dados : null, erro: (e as Error).message }));
      }
      if (intervalo && !aborto.signal.aborted) relogio = window.setTimeout(rodar, intervalo);
    };
    const aoVoltar = () => { if (!document.hidden && intervalo) void rodar(); };
    void rodar();
    document.addEventListener("visibilitychange", aoVoltar);
    return () => { aborto.abort(); clearTimeout(relogio); document.removeEventListener("visibilitychange", aoVoltar); };
  }, [caminho, intervalo, vez]);
  const atual = estado.caminho === caminho;
  return {
    dados: atual ? estado.dados : null, erro: atual ? estado.erro : null,
    carregando: !!caminho && !(atual && (estado.dados || estado.erro)), repetir: () => { setEstado({ caminho: null, dados: null, erro: null }); setVez((v) => v + 1); },
  };
}

export type EstadoLocal = { fase: "parado" | "buscando" | "ok" | "erro"; coord: Coord | null; erro?: string };
export function useLocalizacao() {
  const [local, setLocal] = useState<EstadoLocal>({ fase: "parado", coord: null });
  const pedir = () => {
    if (!navigator.geolocation) return setLocal({ fase: "erro", coord: null, erro: "Este navegador não informa a localização." });
    setLocal((l) => ({ ...l, fase: "buscando" }));
    navigator.geolocation.getCurrentPosition(
      (p) => setLocal({ fase: "ok", coord: { lat: p.coords.latitude, lon: p.coords.longitude } }),
      (e) => setLocal((l) => ({ fase: "erro", coord: l.coord, erro: e.code === 1 ? "A localização está bloqueada. Libere nas permissões do navegador." : "Não consegui achar sua localização." })),
      { enableHighAccuracy: true, timeout: 12000, maximumAge: 30000 },
    );
  };
  const jaPediu = useRef(false);
  useEffect(() => {
    if (jaPediu.current) return;
    jaPediu.current = true;
    // Só busca sozinho se a permissão já foi dada; senão espera o toque no botão.
    navigator.permissions?.query({ name: "geolocation" }).then((p) => { if (p.state === "granted") pedir(); }, () => {});
  }, []);
  return { local, pedir };
}

/** Últimos itens usados, guardados só neste aparelho. Quem usa a mesma lista em outro lugar da tela vê a mudança na hora. */
export function useRecentes<T>(nome: string, chave: (v: T) => string) {
  const ler = (): T[] => { try { const v = JSON.parse(localStorage.getItem(nome) ?? "[]"); return Array.isArray(v) ? v : []; } catch { return []; } };
  const [itens, setItens] = useState<T[]>(ler);
  useEffect(() => {
    const mudou = (e: Event) => { const d = (e as CustomEvent<{ nome: string; itens: T[] }>).detail; if (d.nome === nome) setItens(d.itens); };
    addEventListener("recentes", mudou);
    return () => removeEventListener("recentes", mudou);
  }, [nome]);
  const trocar = (novos: T[]) => {
    try { if (novos.length) localStorage.setItem(nome, JSON.stringify(novos)); else localStorage.removeItem(nome); } catch { /* armazenamento cheio ou bloqueado */ }
    dispatchEvent(new CustomEvent("recentes", { detail: { nome, itens: novos } }));
  };
  return { itens, guardar: (v: T) => trocar([v, ...itens.filter((i) => chave(i) !== chave(v))].slice(0, 6)), limpar: () => trocar([]) };
}

export const coordTexto = (c: Coord) => `${c.lat.toFixed(4)},${c.lon.toFixed(4)}`;

/** Endereço da tela, em #/..., para o botão Voltar do celular funcionar. */
export function useTela() {
  const ler = () => location.hash.replace(/^#\/?/, "").split("/").map(decodeURIComponent);
  const [partes, setPartes] = useState(ler);
  useEffect(() => { const f = () => setPartes(ler()); addEventListener("hashchange", f); return () => removeEventListener("hashchange", f); }, []);
  return partes;
}
let navegou = false;
addEventListener("hashchange", () => { navegou = true; });
/** Volta para a tela de onde a pessoa veio. Devolve false se o app abriu direto nesta tela. */
export const voltar = () => { if (navegou) history.back(); return navegou; };
export const irPara = (tela: string, trocar = false) => { if (trocar) location.replace(`#/${tela}`); else location.hash = `/${tela}`; };
