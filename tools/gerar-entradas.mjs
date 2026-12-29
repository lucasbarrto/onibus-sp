// Gera api/_dados/entradas.txt: lugares grandes da Grande São Paulo e por onde se entra neles, do OpenStreetMap (ODbL).
// Uso: node tools/gerar-entradas.mjs [pasta com respostas já baixadas]
// Uma linha por lugar: id|lat|lon|nome|outros nomes separados por ;|entradas separadas por ; como nome@lat,lon
// "Portão 5" é portão com nome no mapa. "~Rua X" é entrada sem nome, ou onde uma rua ou caminho cruza a borda, perto da Rua X.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const AREA = "[bbox:-23.85,-46.95,-23.35,-46.30]";
const GRANDES = `(way["leisure"~"^(park|stadium|nature_reserve)$"]["name"];relation["leisure"~"^(park|nature_reserve)$"]["name"];wr["tourism"~"^(zoo|theme_park|museum)$"]["name"];wr["amenity"~"^(university|hospital)$"]["name"];way["shop"="mall"]["name"];way["landuse"="cemetery"]["name"];wr["leisure"="sports_centre"]["name"];)->.g;`;
const CONSULTAS = {
  lugares: `${GRANDES}.g out geom;`,
  ruas: `${GRANDES}(way.g;way(r.g);)->.w;node(w.w)->.n;way(bn.n)[highway][highway!~"motorway|trunk|_link|construction|proposed|cycleway"]["access"!~"private|no"]["foot"!="no"]->.h;.h out geom;`,
  nomes: `(way["leisure"~"^(park|stadium|nature_reserve)$"]["name"](if:length()>600);relation["leisure"~"^(park|nature_reserve)$"]["name"];wr["tourism"~"^(zoo|theme_park|museum)$"]["name"](if:length()>600);wr["amenity"~"^(university|hospital)$"]["name"](if:length()>600);way["shop"="mall"]["name"](if:length()>600);way["landuse"="cemetery"]["name"];way["leisure"="sports_centre"]["name"](if:length()>600);)->.g;(way.g;way(r.g);)->.w;way(around.w:45)[highway][name][highway!~"motorway|trunk|_link"];out geom;`,
  portoes: `(node["barrier"~"^(gate|entrance|turnstile)$"]["access"!~"private|no"];node["entrance"~"yes|main"]["access"!~"private|no"];);out body;`,
};
async function baixar(nome) {
  const pronto = process.argv[2] && join(process.argv[2], `${nome}.json`);
  if (pronto && existsSync(pronto)) return JSON.parse(readFileSync(pronto, "utf8"));
  const r = await fetch("https://overpass-api.de/api/interpreter", {
    method: "POST", headers: { "user-agent": "onibus-sp/0.1 (+https://github.com/lucasbarrto/onibus-sp)", "content-type": "application/x-www-form-urlencoded" },
    body: `data=${encodeURIComponent(`[out:json][timeout:90]${AREA};${CONSULTAS[nome]}`)}`,
  });
  if (!r.ok) throw new Error(`Overpass ${nome}: ${r.status}`);
  return (await r.json()).elements;
}
const [lugares, ruas, portoes, nomes] = await Promise.all(["lugares", "ruas", "portoes", "nomes"].map(baixar));

const LON = 111320 * Math.cos((23.6 * Math.PI) / 180);
const metros = (a, b) => Math.hypot((a.lat - b.lat) * 111320, (a.lon - b.lon) * LON);
function ateALinha(p, a, b) {
  const ax = (a.lon - p.lon) * LON, ay = (a.lat - p.lat) * 111320, dx = (b.lon - a.lon) * LON, dy = (b.lat - a.lat) * 111320;
  const t = Math.max(0, Math.min(1, -(ax * dx + ay * dy) / (dx * dx + dy * dy || 1)));
  return Math.hypot(ax + t * dx, ay + t * dy);
}
const limpo = (s) => s.replace(/[|;@\r\n]+/g, " ").replace(/\s+/g, " ").trim();
/** "19. Parque Ibirapuera - Portão 9" e "Portão 9-Ibirapuera" viram "Portão 9". */
function nomeDaEntrada(t) {
  const n = limpo(t.name ?? "");
  const m = /(port[aã]o|portaria|entrada|acesso)\s+(principal|social|\d{1,2}\s?[a-z]?\b)/iu.exec(n);
  if (!m) return "";
  const tipo = m[1].toLowerCase().replace("portao", "portão");
  return `${tipo[0].toUpperCase()}${tipo.slice(1)} ${m[2].toUpperCase().replace(/^0+(?=\d)/, "").replace(/PRINCIPAL|SOCIAL/, (x) => x.toLowerCase())}`;
}
/** Pontos bem espalhados: o primeiro e depois sempre o mais longe dos já escolhidos. */
function espalhar(lista, n) {
  const saida = lista.slice(0, 1);
  while (saida.length < Math.min(n, lista.length)) saida.push(lista.reduce((m, p) => { const d = Math.min(...saida.map((q) => metros(p, q))); return d > m.d ? { d, p } : m; }, { d: -1 }).p);
  return saida;
}

const lugarNoMapa = (p) => `${p.lat},${p.lon}`;
const nosDeRua = new Set(ruas.flatMap((r) => r.geometry.map(lugarNoMapa)));
/** Rua com nome mais perto da entrada, a até 60 m: vira "Entrada pela Rua X". */
function ruaDaEntrada(p) {
  let melhor = { d: 60, nome: "" };
  for (const r of nomes) {
    if (/cycleway|service/.test(r.tags.highway)) continue;
    const b = r.bounds;
    if (p.lat < b.minlat - 0.0006 || p.lat > b.maxlat + 0.0006 || p.lon < b.minlon - 0.0006 || p.lon > b.maxlon + 0.0006) continue;
    for (let i = 1; i < r.geometry.length; i++) { const d = ateALinha(p, r.geometry[i - 1], r.geometry[i]); if (d < melhor.d) melhor = { d, nome: limpo(r.tags.name) }; }
  }
  return melhor.nome && `~${melhor.nome}`;
}
/** O portão pode estar desenhado um pouco para dentro da borda. */
const dentro = (p, anel) => { let sim = false; for (let i = 0, j = anel.length - 1; i < anel.length; j = i++) { const a = anel[i], b = anel[j]; if (a.lat > p.lat !== b.lat > p.lat && p.lon < ((b.lon - a.lon) * (p.lat - a.lat)) / (b.lat - a.lat) + a.lon) sim = !sim; } return sim; };
const linhas = [];
for (const e of lugares) {
  const b = e.bounds;
  if (!b || !e.tags?.name) continue;
  const tamanho = metros({ lat: b.minlat, lon: b.minlon }, { lat: b.maxlat, lon: b.maxlon });
  const aneis = e.geometry ? [e.geometry] : (e.members ?? []).filter((m) => m.role !== "inner" && m.geometry).map((m) => m.geometry.filter(Boolean)).filter((l) => l.length > 1);
  if (!aneis.length) continue;
  if (e.tags.leisure === "sports_centre" && tamanho < 250) continue;
  const borda = 0.0008;
  let entradas = [];
  if (tamanho >= 250) {
    const naBorda = portoes.filter((p) => p.lat > b.minlat - borda && p.lat < b.maxlat + borda && p.lon > b.minlon - borda && p.lon < b.maxlon + borda
      && aneis.some((l) => l.some((q, i) => i && ateALinha(p, l[i - 1], q) < (nomeDaEntrada(p.tags) ? 80 : 20)) || (nomeDaEntrada(p.tags) && dentro(p, l))));
    const comNome = [];
    // O mesmo portão aparece mais de uma vez no mapa: fica o que diz que o acesso é livre.
    for (const p of naBorda.map((x) => ({ ...x, nome: nomeDaEntrada(x.tags) })).filter((x) => x.nome).sort((a, c) => (c.tags.access === "yes") - (a.tags.access === "yes")))
      if (!comNome.some((q) => q.nome === p.nome)) comNome.push(p);
    const cruzam = aneis.flat().filter((p) => nosDeRua.has(lugarNoMapa(p)));
    const semNome = [];
    for (const p of [...naBorda.filter((x) => !nomeDaEntrada(x.tags)), ...cruzam]) if (![...comNome, ...semNome].some((q) => metros(p, q) < 60)) semNome.push(p);
    entradas = comNome.length >= 3 ? comNome : [...comNome, ...espalhar(semNome, 12 - comNome.length)];
    // Sem entrada nenhuma no mapa: os trechos da borda que dão para uma rua com nome.
    if (!entradas.length) entradas = espalhar(aneis.flat().filter(ruaDaEntrada), 6);
    entradas.sort((a, c) => (a.nome || "~").localeCompare(c.nome || "~", "pt", { numeric: true }));
  }
  const t = e.tags, outros = [...new Set([t.alt_name, t.short_name, t.official_name, t.old_name, t["name:pt"]].filter(Boolean).flatMap((s) => s.split(";")).map(limpo))].filter((s) => s && s !== t.name);
  linhas.push({ tamanho, texto: [`${e.type[0]}${e.id}`, ((b.minlat + b.maxlat) / 2).toFixed(5), ((b.minlon + b.maxlon) / 2).toFixed(5), limpo(t.name), outros.join(";"),
    entradas.map((p) => `${p.nome || ruaDaEntrada(p)}@${p.lat.toFixed(5)},${p.lon.toFixed(5)}`).join(";")].join("|"), n: entradas.length, nome: t.name });
}
linhas.sort((a, b) => b.tamanho - a.tamanho);
writeFileSync("api/_dados/entradas.txt", `${linhas.map((l) => l.texto).join("\n")}\n`);
const g = linhas.filter((l) => l.tamanho >= 250);
console.log(`${linhas.length} lugares; ${g.length} com mais de 250 m, ${g.filter((l) => l.n).length} deles com entradas`);
