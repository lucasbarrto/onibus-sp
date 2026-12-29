import type { Chegada, Coord, LinhaServe, Lugar, Ponto } from "./tipos.js";
import { distancia } from "./geo.js";
import { comLinha, type Etapa } from "./viagem.js";
import { semAcento } from "./linhas.js";

export type Sentido = "ida" | "volta";
/** Um caminho salvo: a primeira etapa começa no ponto onde a pessoa pega o ônibus. */
export interface Caminho { de: Lugar; para: Lugar; etapas: Etapa[] }
export interface Trajeto { id: string; nome: string; ida?: Caminho; volta?: Caminho }

export const outro = (s: Sentido): Sentido => (s === "ida" ? "volta" : "ida");

/** Salva um sentido. Se já existe trajeto com o nome, completa ou troca só aquele sentido. */
export function salvarCaminho(lista: Trajeto[], nome: string, sentido: Sentido, caminho: Caminho): Trajeto[] {
  const limpo = nome.trim().slice(0, 30), id = semAcento(limpo).replace(/[^a-z0-9]+/g, "-") || "trajeto";
  const antigo = lista.find((t) => t.id === id);
  const novo: Trajeto = { ...(antigo ?? { id, nome: limpo }), [sentido]: caminho };
  return antigo ? lista.map((t) => (t.id === id ? novo : t)) : [...lista, novo];
}

/** Lê o que estava guardado no aparelho e descarta o que estiver quebrado. */
export function lerTrajetos(texto: string | null): Trajeto[] {
  try {
    const v: unknown = JSON.parse(texto ?? "[]");
    const bom = (c?: Caminho) => !!c?.etapas?.length && c.etapas.every((e) => e.pontos?.length > 1 && !!e.linha);
    return (Array.isArray(v) ? (v as Trajeto[]) : []).flatMap((t) => {
      if (!t?.id || !t.nome || (!bom(t.ida) && !bom(t.volta))) return [];
      return [{ id: t.id, nome: t.nome, ...(bom(t.ida) ? { ida: t.ida } : {}), ...(bom(t.volta) ? { volta: t.volta } : {}) }];
    });
  } catch { return []; }
}

/** Separa quem leva até a descida (a linha salva e as outras que também servem) do resto que passa no ponto. */
export function separarChegadas(chegadas: Chegada[], linha: string, servem: Pick<LinhaServe, "linha" | "sentido">[] = []) {
  const chaves = new Set(servem.map((l) => `${l.linha}|${l.sentido}`));
  const serve = (c: Chegada) => c.linha === linha || chaves.has(`${c.linha}|${c.sentido}`);
  return { servem: chegadas.filter(serve), outras: chegadas.filter((c) => !serve(c)) };
}

/** Linhas em que a pessoa pode ter entrado: a do plano sempre aparece, mesmo sem horário agora. */
export function opcoesDeEntrada(e: Etapa, linhas: LinhaServe[] = []): LinhaServe[] {
  const deOnibus = linhas.filter((l) => !l.modo);
  return deOnibus.some((l) => l.linha === e.linha) ? deOnibus : [{ linha: e.linha, destino: e.destino, sentido: 1, cor: e.cor, pontos: e.pontos, desenho: e.desenho }, ...deOnibus];
}

/** Etapas da viagem quando a pessoa entra em outra linha que também serve: troca só o primeiro ônibus. */
export function etapasCom(caminho: Pick<Caminho, "etapas">, l?: LinhaServe): Etapa[] {
  const [primeira, ...resto] = caminho.etapas;
  return [comLinha(primeira!, l), ...resto].filter((e) => !e.modo);
}

/** Local salvo com o nome que a pessoa quiser, só neste aparelho. Casa e Trabalho são os dois que o app já oferece. */
export interface MeuLugar { id: string; nome: string; lugar: Lugar; /** Pontos que a pessoa usa ao sair dali. Vazio: qualquer um. */ pontos?: Ponto[] }
export const MAX_PONTOS = 3;
export const FIXOS: Record<string, string> = { casa: "Casa", trabalho: "Trabalho" };

/** O local como ponta da rota: mostra o nome dado pela pessoa e deixa o endereço no detalhe. */
export const comoPonta = (l: MeuLugar): Lugar => ({ ...l.lugar, nome: l.nome, detalhe: l.lugar.nome });

/** Salva um local novo ou muda o que tem o mesmo id. Devolve null se outro local já usa o nome. */
export function salvarLugar(lista: MeuLugar[], nome: string, lugar: Lugar, id?: string, pontos: Ponto[] = []): MeuLugar[] | null {
  const limpo = nome.trim().slice(0, 30), chave = semAcento(limpo);
  if (!limpo || lista.some((l) => l.id !== id && semAcento(l.nome) === chave)) return null;
  const dados = { nome: limpo, lugar, ...(pontos.length ? { pontos: pontos.slice(0, MAX_PONTOS) } : {}) };
  if (id && lista.some((l) => l.id === id)) return lista.map((l) => (l.id === id ? { id, ...dados } : l));
  const base = id ?? (chave.replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "local");
  let novo = base;
  for (let i = 2; lista.some((l) => l.id === novo); i++) novo = `${base}-${i}`;
  return [...lista, { id: novo, ...dados }];
}

/** O local salvo onde a origem está, se ele tem pontos escolhidos. O GPS erra um pouco, então `raio` dá uma folga. */
export function localComPontos(lista: MeuLugar[], c: Coord | null, raio: number): MeuLugar | undefined {
  if (!c) return undefined;
  return lista.filter((l) => l.pontos?.length && distancia(l.lugar, c) <= raio).sort((a, b) => distancia(a.lugar, c) - distancia(b.lugar, c))[0];
}

const pontoBom = (p?: Ponto) => !!p && /^br-sao-paulo_\d{1,12}$/.test(p.id) && typeof p.nome === "string" && Number.isFinite(p.lat) && Number.isFinite(p.lon);

/** Lê os locais do aparelho e descarta o que estiver quebrado. Entende também o formato antigo, só com casa e trabalho. */
export function lerLugares(texto: string | null): MeuLugar[] {
  try {
    const v: unknown = JSON.parse(texto ?? "[]");
    const itens = Array.isArray(v) ? (v as Partial<MeuLugar>[]) : Object.keys(FIXOS).map((id) => ({ id, nome: FIXOS[id], pontos: undefined, lugar: (v as Record<string, Lugar> | null)?.[id] }));
    const vistos = new Set<string>();
    return itens.flatMap((x) => {
      const l = x?.lugar;
      if (!x?.id || typeof x.id !== "string" || vistos.has(x.id) || !x.nome || typeof x.nome !== "string") return [];
      if (!l || typeof l.nome !== "string" || !l.nome || !Number.isFinite(l.lat) || !Number.isFinite(l.lon)) return [];
      vistos.add(x.id);
      const pontos = (Array.isArray(x.pontos) ? x.pontos : []).filter(pontoBom).slice(0, MAX_PONTOS);
      return [{ id: x.id, nome: x.nome, lugar: { nome: l.nome, detalhe: String(l.detalhe ?? ""), lat: l.lat, lon: l.lon, ...(typeof l.area === "string" && /^[wr]\d{1,12}$/.test(l.area) ? { area: l.area } : {}) }, ...(pontos.length ? { pontos } : {}) }];
    });
  } catch { return []; }
}

/** Troca o nome dos pontos já salvos no aparelho, onde quer que apareçam. */
export const comNomes = <T,>(v: T, nomes: Map<string, string>): T =>
  JSON.parse(JSON.stringify(v), (_, x) => (x && typeof x === "object" && nomes.has(x.id) ? { ...x, nome: nomes.get(x.id) } : x)) as T;
