import { semAcento } from "./linhas.js";
import type { Lugar } from "./tipos.js";

/** Ruas de São Paulo com a posição dos números (IBGE, Censo 2022). O arquivo é feito por tools/gerar-ruas.py. */
export interface Rua { tipo: string; nome: string; local: string; tamanho: number; pontos: string; chave: string }

// Na ordem dos códigos do IBGE (35503080x01 a 96), conferidos um a um no mapa.
export const DISTRITOS = "Água Rasa,Alto de Pinheiros,Anhanguera,Aricanduva,Artur Alvim,Barra Funda,Bela Vista,Belém,Bom Retiro,Brás,Brasilândia,Butantã,Cachoeirinha,Cambuci,Campo Belo,Campo Grande,Campo Limpo,Cangaíba,Capão Redondo,Carrão,Casa Verde,Cidade Ademar,Cidade Dutra,Cidade Líder,Cidade Tiradentes,Consolação,Cursino,Ermelino Matarazzo,Freguesia do Ó,Grajaú,Guaianases,Moema,Iguatemi,Ipiranga,Itaim Bibi,Itaim Paulista,Itaquera,Jabaquara,Jaçanã,Jaguara,Jaguaré,Jaraguá,Jardim Ângela,Jardim Helena,Jardim Paulista,Jardim São Luís,José Bonifácio,Lapa,Liberdade,Limão,Mandaqui,Marsilac,Mooca,Morumbi,Parelheiros,Pari,Parque do Carmo,Pedreira,Penha,Perdizes,Perus,Pinheiros,Pirituba,Ponte Rasa,Raposo Tavares,República,Rio Pequeno,Sacomã,Santa Cecília,Santana,Santo Amaro,São Lucas,São Mateus,São Miguel,São Rafael,Sapopemba,Saúde,Sé,Socorro,Tatuapé,Tremembé,Tucuruvi,Vila Andrade,Vila Curuçá,Vila Formosa,Vila Guilherme,Vila Jacuí,Vila Leopoldina,Vila Maria,Vila Mariana,Vila Matilde,Vila Medeiros,Vila Prudente,Vila Sônia,São Domingos,Lajeado".split(",");

const TIPOS: Record<string, string> = { r: "rua", rua: "rua", av: "avenida", avenida: "avenida", al: "alameda", alameda: "alameda", pca: "praca", pc: "praca", praca: "praca", tv: "travessa", travessa: "travessa", estr: "estrada", estrada: "estrada", rod: "rodovia", rodovia: "rodovia", lgo: "largo", largo: "largo", viela: "viela", vd: "viaduto", viaduto: "viaduto", via: "via" };
const LIGACAO = new Set(["de", "da", "do", "das", "dos", "e", "d"]);
const POR_EXTENSO: Record<string, string> = {
  dr: "doutor", dra: "doutora", prof: "professor", profa: "professora", eng: "engenheiro", cel: "coronel", cap: "capitao", gal: "general", gen: "general",
  sen: "senador", dep: "deputado", pres: "presidente", pe: "padre", sto: "santo", sta: "santa", brig: "brigadeiro", mal: "marechal", alm: "almirante",
  ten: "tenente", maj: "major", gov: "governador", des: "desembargador", com: "comendador", cons: "conselheiro", vl: "vila", jd: "jardim", vis: "visconde",
  "1": "primeiro", "7": "sete", "9": "nove", "12": "doze", "13": "treze", "15": "quinze", "23": "vinte tres", "24": "vinte quatro", "25": "vinte cinco",
};
/** Junta grafias que soam igual: Teotônio e Theotonio, Luiz e Luís. */
const som = (p: string) => p.replace(/ph/g, "f").replace(/h/g, "").replace(/y/g, "i").replace(/z/g, "s").replace(/w/g, "v").replace(/(.)\1/g, "$1");

/** Tipo ("avenida") e palavras que importam no nome da rua, sem acento e sem abreviação. */
export function chaveDaRua(texto: string): { tipo: string | null; palavras: string[] } {
  const p = semAcento(texto).replace(/[^a-z0-9]+/g, " ").trim().split(" ");
  const tipo = p.length > 1 ? TIPOS[p[0]!] ?? null : null;
  return { tipo, palavras: (tipo ? p.slice(1) : p).filter((x) => x && !LIGACAO.has(x)).flatMap((x) => (POR_EXTENSO[x] ?? x).split(" ")).map(som) };
}

export function lerRuas(texto: string): Rua[] {
  return texto.split("\n").filter(Boolean).map((l) => {
    const [tipo, nome, local, tamanho, ...pontos] = l.split("|");
    return { tipo: tipo!.toLowerCase(), nome: nome!, local: local!, tamanho: Number(tamanho), pontos: pontos.join("|"), chave: ` ${chaveDaRua(`${tipo} ${nome}`).palavras.join(" ")} ` };
  });
}

interface Marco { n: number; lat: number; lon: number; distrito: number; buraco: boolean }
export function marcos(t: string): Marco[] {
  const saida: Marco[] = [], v = [0, 0, 0, 0];
  let i = 0;
  const ler = () => { let r = 0, m = 1, b: number; do { b = t.charCodeAt(i++) - 63; r += (b & 31) * m; m *= 32; } while (b >= 32 && i < t.length); return r % 2 ? -(r + 1) / 2 : r / 2; };
  while (i < t.length) {
    for (let k = 0; k < 4; k++) v[k]! += ler();
    saida.push({ n: v[0]!, lat: v[1]! / 1e5, lon: v[2]! / 1e5, distrito: v[3]!, buraco: ler() !== 0 });
  }
  return saida;
}

/** Posição de um número: calculada entre os vizinhos conhecidos. `certo` é falso se não há número perto dele. */
export function localizar(l: Marco[], n: number) {
  const i = l.findIndex((m) => m.n >= n), b = l[i], a = l[i - 1], fim = l.at(-1)!;
  if (!b) return { lat: fim.lat, lon: fim.lon, distrito: fim.distrito, falta: n - fim.n, certo: false };
  if (!a || b.n === n) return { lat: b.lat, lon: b.lon, distrito: b.distrito, falta: b.n - n, certo: b.n - n <= 50 };
  const f = (n - a.n) / (b.n - a.n);
  return { lat: a.lat + f * (b.lat - a.lat), lon: a.lon + f * (b.lon - a.lon), distrito: (f < 0.5 ? a : b).distrito, falta: 0, certo: !b.buraco };
}

/** Diferença de uma letra trocada, a mais, a menos ou invertida. */
function quaseIgual(a: string, b: string): boolean {
  if (a === b) return true;
  if (a.length < 5 || Math.abs(a.length - b.length) > 1) return false;
  let i = 0, j = 0;
  while (i < a.length && a[i] === b[i]) i++;
  while (j < Math.min(a.length, b.length) - i && a.at(-1 - j) === b.at(-1 - j)) j++;
  const x = a.slice(i, a.length - j), y = b.slice(i, b.length - j);
  return (x.length <= 1 && y.length <= 1) || (x.length === 2 && x[0] === y[1] && x[1] === y[0]);
}

const titulo = (s: string) => s.toLowerCase().replace(/(^|[\s'-])(\p{L})/gu, (_, a: string, b: string) => a + b.toUpperCase()).replace(/ (D[aeo]s?|E)(?= )/g, (m) => m.toLowerCase());

export interface Achado { lugar: Lugar; exato: boolean }
/**
 * Endereços da capital com aquele número. `nomes` traz ruas escritas com acento (o cadastro não tem acento).
 * Vêm primeiro a rua com o mesmo nome e tipo, o bairro pedido e o número que existe na rua.
 */
export function acharNumero(ruas: Rua[], rua: string, numero: number, resto = "", nomes: string[] = [], limite = 5): Achado[] {
  const { tipo, palavras } = chaveDaRua(rua);
  if (!palavras.length) return [];
  const inteiro = ` ${palavras.join(" ")} `, ultima = palavras.at(-1)!;
  const contem = (r: Rua) => palavras.every((p) => r.chave.includes(` ${p} `) || (p === ultima && p.length > 2 && r.chave.includes(` ${p}`)));
  let candidatas = ruas.filter((r) => r.chave === inteiro).map((r) => ({ r, igual: 0 }));
  // Rua com o mesmo nome mas de outro tipo não encerra a busca: "Avenida X" pode ser "Avenida Doutor X".
  if (!candidatas.some((c) => !tipo || c.r.tipo === tipo)) candidatas.push(...ruas.filter((r) => r.chave !== inteiro && contem(r)).map((r) => ({ r, igual: 1 })));
  if (!candidatas.length) candidatas = ruas.filter((r) => { const q = r.chave.trim().split(" "); return q.length === palavras.length && q.every((x, i) => quaseIgual(palavras[i]!, x)); }).map((r) => ({ r, igual: 2 }));

  const pedido = semAcento(resto).replace(/[^a-z0-9]+/g, " ").trim();
  const itens = candidatas.map(({ r, igual }) => {
    const l = marcos(r.pontos), p = localizar(l, numero), distrito = DISTRITOS[p.distrito - 1] ?? "";
    const noBairro = pedido.length > 2 && [distrito, r.local].some((b) => { const s = semAcento(b); return s.length > 2 && (pedido.includes(s) || s.includes(pedido)); });
    const fora = p.falta > 50;
    return { r, l, p, distrito, fora, chave: [noBairro ? 0 : 1, fora ? 1 : 0, tipo && r.tipo !== tipo ? 1 : 0, igual, -r.tamanho] };
  }).sort((a, b) => { for (let i = 0; i < a.chave.length; i++) if (a.chave[i] !== b.chave[i]) return a.chave[i]! - b.chave[i]!; return 0; });

  const acentos = new Map([...nomes, rua === rua.toLowerCase() ? titulo(rua) : rua].map((n) => { const c = chaveDaRua(n); return [`${c.tipo}|${c.palavras.join(" ")}`, n] as const; }).filter(([, n]) => /[^\x00-\x7f]/.test(n) && !semAcento(n).split(/[^a-z]+/).slice(1).some((p) => POR_EXTENSO[p])));
  const dentro = itens.some((i) => !i.fora), vistos = new Set<string>(), saida: Achado[] = [];
  for (const { r, l, p, distrito, fora } of itens) {
    if (fora && dentro) continue;
    const bonito = acentos.get(`${r.tipo}|${r.chave.trim()}`);
    const c = bonito ? semAcento(bonito).split(/\s+/)[0]!.replace(".", "") : "";
    const nome = bonito ? `${titulo(r.tipo)} ${TIPOS[c] ? bonito.replace(/^\S+\s+/, "") : bonito}` : titulo(`${r.tipo} ${r.nome}`);
    const ponta = l.at(-1)!.n < numero ? l.at(-1)!.n : l[0]!.n;
    const nota = fora ? `Não achei o ${numero}: aqui é o número ${ponta}` : p.certo ? "" : `Local aproximado do ${numero}`;
    const lugar = { nome: `${nome}, ${fora ? ponta : numero}`, detalhe: [nota, `${distrito}, São Paulo`].filter(Boolean).join(" · "), lat: Number(p.lat.toFixed(6)), lon: Number(p.lon.toFixed(6)) };
    if (vistos.has(lugar.nome + lugar.detalhe)) continue;
    vistos.add(lugar.nome + lugar.detalhe);
    saida.push({ lugar, exato: !fora });
    if (saida.length === limite) break;
  }
  return saida;
}
