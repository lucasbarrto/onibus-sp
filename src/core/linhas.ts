import type { LinhaCatalogo } from "./tipos.js";

export const semAcento = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

/** Busca por número ("8000") ou por palavras do nome ("lapa ramos"). Número que começa igual vem antes. */
export function buscarLinhas(catalogo: LinhaCatalogo[], texto: string, limite = 30): LinhaCatalogo[] {
  const palavras = semAcento(texto).split(/\s+/).filter(Boolean);
  if (!palavras.length) return [];
  const comeca = (l: LinhaCatalogo) => (semAcento(l.id).startsWith(palavras[0]!) ? 0 : 1);
  return catalogo
    .filter((l) => { const alvo = semAcento(`${l.id} ${l.nome}`); return palavras.every((p) => alvo.includes(p)); })
    .sort((a, b) => comeca(a) - comeca(b) || a.id.localeCompare(b.id))
    .slice(0, limite);
}
