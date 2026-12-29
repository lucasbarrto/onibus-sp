import { lerEndereco, ordenarEnderecos } from "../src/core/endereco.js";
import { dentroDeSP } from "../src/core/geo.js";
import { lugaresPeloNome, semEstacao } from "../src/core/lugares.js";
import { semAcento } from "../src/core/linhas.js";
import { acharNumero, chaveDaRua } from "../src/core/ruas.js";
import type { TGeocode } from "../src/core/transitous.js";
import { areasDeSP } from "./_lib/areas.js";
import { lerTexto, rota } from "./_lib/http.js";
import { ruasDeSP } from "./_lib/ruas.js";
import { transitous } from "./_lib/transitous.js";

const buscar = async (text: string, type?: string) =>
  (await transitous<TGeocode[]>("v1/geocode", { text, language: "pt", place: "-23.55,-46.63", placeBias: "5", ...(type ? { type } : {}) })).filter(dentroDeSP);
const nomeDe = (rua: string) => chaveDaRua(rua).palavras.join(" ");
const cidade = (g: TGeocode) => semAcento(g.areas?.find((a) => a.adminLevel === 8)?.name ?? "");

/** Busca de endereço ou lugar, dando preferência a São Paulo. Número na capital vem do cadastro do IBGE. */
export const GET = rota(86400, async (q) => {
  const e = lerEndereco(lerTexto(q.get("q")?.trim() ?? null, /^.{3,120}$/u, "busca"));
  if (e.numero === null) {
    const estacao = semEstacao(e.texto);
    const [lista, estacoes] = await Promise.all([buscar(e.texto), estacao ? buscar(estacao, "STOP").catch(() => []) : []]);
    return { lugares: lugaresPeloNome(e.texto, [...estacoes, ...lista], areasDeSP()) };
  }
  const buscas = await Promise.allSettled([buscar(e.texto), buscar(e.texto, "ADDRESS"), buscar(e.rua, "ADDRESS"), buscar(e.texto, "STOP")]);
  const mapa = buscas.flatMap((b) => (b.status === "fulfilled" ? b.value : []));
  const capital = acharNumero(ruasDeSP(), e.rua, e.numero, e.resto, mapa.flatMap((g) => g.street ?? (g.type === "ADDRESS" ? g.name.replace(/[\s,-]+$/, "") : [])));
  if (!capital.length && buscas[0].status === "rejected") throw buscas[0].reason;

  const resto = semAcento(e.resto);
  const outraCidade = mapa.some((g) => cidade(g) && cidade(g) !== "sao paulo" && resto.includes(cidade(g)));
  if (!capital.length || outraCidade) return { lugares: ordenarEnderecos(e, mapa) };
  // De outras cidades, só entra quem tem o número: rua sem número só atrapalha se a capital já respondeu.
  const fora = mapa.filter((g) => cidade(g) !== "sao paulo" && g.houseNumber && g.street && nomeDe(g.street) === nomeDe(e.rua));
  const vizinhas = fora.length ? ordenarEnderecos(e, fora, 2).filter((l) => l.nome.endsWith(`, ${e.numero}`)) : [];
  const lugares = capital.map((c) => c.lugar);
  return { lugares: (capital[0]!.exato ? [...lugares, ...vizinhas] : [...vizinhas, ...lugares]).slice(0, 6) };
});
