import { semAcento } from "./linhas.js";
import { paraLugares, type TGeocode } from "./transitous.js";
import type { Lugar } from "./tipos.js";

export interface Endereco { texto: string; rua: string; numero: number | null; resto: string }

const TIPOS = new Set("rua r avenida av alameda al praca pca pc travessa tv estrada estr rodovia rod largo lgo viela viaduto vd via".split(" "));
const LIGACAO = new Set(["de", "da", "do", "das", "dos", "e"]);
const EXTENSO: Record<string, string> = { "1": "primeiro", "7": "sete", "9": "nove", "12": "doze", "13": "treze", "15": "quinze", "23": "vinte tres", "24": "vinte quatro", "25": "vinte cinco" };

/** Separa rua e número do jeito que a pessoa digitou: com vírgula, sem espaço, com "nº", bairro, CEP ou apartamento. */
export function lerEndereco(digitado: string): Endereco {
  const limpo = digitado
    .replace(/\b\d{5}-?\d{3}\b/g, " ")
    .replace(/[,\s]+(?:apto?|apartamento|bloco|bl|casa|cj|conjunto|sala)\.?\s*\d+\w*/gi, " ")
    .replace(/\s*[,;]\s*/g, ", ").replace(/\s+/g, " ").replace(/^[\s,-]+|[\s,-]+$/g, "");
  const n = String.raw`(?:n(?:[º°o]|úmero|umero)?\.?\s*)?(\d{1,5})(?:\s?[a-z])?(?![\wº°])`;
  // Com vírgula, o número vem logo depois dela. Sem vírgula, é o último número que não faz parte do nome ("25 de Março").
  const m = new RegExp(`^(.*?[^\\s,]), ${n}(.*)$`, "iu").exec(limpo) ?? new RegExp(`^(.*[^\\s,]) ${n}(?! de )(.*)$`, "iu").exec(limpo);
  const rua = (m?.[1] ?? "").replace(/[\s,]+n[º°o]?\.?$/iu, "");
  const nua = semAcento(rua).replace(".", "").trim(), soTipo = TIPOS.has(nua) || /\b(portao|portaria)$/.test(nua); // "Rua 3" e "Portão 3": o número é o nome
  if (!m || soTipo || !/\p{L}{2}/u.test(rua)) return { texto: limpo, rua: limpo, numero: null, resto: "" };
  const resto = m[3]!.replace(/^[\s,-]+/, "");
  return { texto: [`${rua} ${m[2]}`, resto].filter(Boolean).join(", "), rua, numero: Number(m[2]), resto };
}

const palavras = (s: string) => semAcento(s).replace(/[^a-z0-9]+/g, " ").trim().split(" ")
  .filter((p, i) => p && !(i === 0 && TIPOS.has(p)) && !LIGACAO.has(p)).flatMap((p) => (EXTENSO[p] ?? p).split(" "));

/** 0: mesma rua. 1: a rua contém o que foi digitado (nome incompleto). null: outra rua. */
function mesmaRua(digitada: string[], achada: string): 0 | 1 | null {
  const a = palavras(achada);
  if (!digitada.every((p, i) => a.includes(p) || (i === digitada.length - 1 && p.length > 2 && a.some((q) => q.startsWith(p))))) return null;
  return a.length === digitada.length ? 0 : 1;
}

const LONGE = 300; // em São Paulo a numeração segue os metros da rua

/** Junta as buscas e põe na frente a rua certa com o número certo, ou o mais perto dele na mesma rua. */
export function ordenarEnderecos(e: Endereco, lista: TGeocode[], limite = 6): Lugar[] {
  if (e.numero === null) return paraLugares(lista, limite);
  const alvo = palavras(e.rua), resto = semAcento(e.resto), numero = e.numero;
  const itens = lista.flatMap((g, ordem) => {
    // Pontos de ônibus também trazem número no nome: "Av. Paulista, 1578".
    const doPonto = g.type === "STOP" ? /^([^,(]+), (\d{1,5})\b/.exec(g.name) : null;
    const rua = g.type === "ADDRESS" ? g.street ?? g.name.replace(/[\s,-]+$/, "") : doPonto?.[1];
    const valor = g.type === "ADDRESS" ? parseInt(g.houseNumber ?? "", 10) : Number(doPonto?.[2]);
    const igual = rua ? mesmaRua(alvo, rua) : null;
    const [lugar] = igual === null ? [] : paraLugares([g]);
    if (!lugar || igual === null) return [];
    const dif = Number.isFinite(valor) ? Math.abs(valor - numero) : null;
    if (dif !== null && dif > LONGE) return [];
    const areas = g.areas?.map((a) => semAcento(a.name)) ?? [];
    const pedida = resto && areas.some((a) => a.length > 3 && a !== "sao paulo" && resto.includes(a)) ? 0 : 1;
    // "2505" e "2505 C5" são o mesmo número; sem número, cada bairro é um trecho da rua.
    const cidade = lugar.detalhe.split(", ").at(-1);
    const mesmo = `${palavras(rua!).join(" ")}|${dif === null ? lugar.detalhe : `${valor}|${cidade}`}`;
    return [{ lugar, dif, mesmo, chave: [igual, pedida, areas.includes("sao paulo") ? 0 : 1, dif ?? LONGE + 1, g.type === "STOP" ? 1 : 0, ordem] }];
  }).sort((a, b) => { for (let i = 0; i < a.chave.length; i++) if (a.chave[i] !== b.chave[i]) return a.chave[i]! - b.chave[i]!; return 0; });

  const saida: Lugar[] = [], vistos = new Set<string>();
  let vizinhos = 0;
  const exato = itens[0]?.dif === 0;
  for (const { lugar, dif, mesmo } of itens) {
    if (vistos.has(mesmo) || (dif && (exato || ++vizinhos > 3)) || saida.length >= limite) continue;
    vistos.add(mesmo);
    const nota = dif === 0 ? "" : dif === null ? `Rua toda, sem o número ${numero}` : `Perto do número ${numero}`;
    if (dif === null && exato) continue;
    saida.push({ ...lugar, detalhe: [nota, lugar.detalhe].filter(Boolean).join(" · ") });
  }
  return saida.length ? saida : paraLugares(lista, limite);
}
