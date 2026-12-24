// Gera src/dados/linhas.json com as linhas da SPTrans. Rodar de vez em quando: npm run catalogo
import { writeFileSync } from "node:fs";
import { extremos } from "./extremos.mjs";
const P = "br-sao-paulo_";
const AGENTE = "onibus-sp/0.1 (+https://github.com/lucasbarrto/onibus-sp)";
const percursos = new Map(); // routeIdx -> { linhas, total, trechos, nomes }

async function pedir(caminho, params) {
  const r = await fetch(`https://api.transitous.org/api/experimental/map/${caminho}?${new URLSearchParams(params)}`,
    { headers: { "user-agent": AGENTE }, signal: AbortSignal.timeout(30000) });
  if (r.status === 422) return null;
  if (!r.ok) throw new Error(`Transitous respondeu ${r.status}`);
  return r.json();
}

// A resposta traz só os trechos que passam pela área pedida; por isso juntamos os de todos os pedaços.
function juntar({ routes, stops }) {
  for (const r of routes) {
    if (r.mode !== "BUS" || !stops[r.segments[0]?.from]?.stopId?.startsWith(P)) continue;
    const p = percursos.get(r.routeIdx) ?? { linhas: r.transitRoutes, total: r.numStops, trechos: new Map(), nomes: new Map() };
    for (const s of r.segments) {
      const de = stops[s.from], ate = stops[s.to];
      p.trechos.set(`${de.stopId}>${ate.stopId}`, [de.stopId, ate.stopId]);
      p.nomes.set(de.stopId, de.name).set(ate.stopId, ate.name);
    }
    percursos.set(r.routeIdx, p);
  }
}

async function emParalelo(fila, fn) {
  await Promise.all([1, 2, 3].map(async () => { for (let x; (x = fila.shift()) !== undefined; ) await fn(x, fila); }));
}

const areas = [];
for (let lat = -24.02; lat < -23.34; lat += 0.14) for (let lon = -46.85; lon < -46.35; lon += 0.13) areas.push([lat, lon, 0.14, 0.13]);
await emParalelo(areas, async ([lat, lon, dLat, dLon], fila) => {
  const r = await pedir("routes", { min: `${lat.toFixed(4)},${lon.toFixed(4)}`, max: `${(lat + dLat).toFixed(4)},${(lon + dLon).toFixed(4)}`, zoom: "16", modes: "BUS" });
  if (r) return juntar(r);
  // Área com linhas demais: divide em quatro.
  if (dLat < 0.03) throw new Error("Área mínima ainda recusada pelo Transitous");
  for (const i of [0, 1]) for (const j of [0, 1]) fila.push([lat + (i * dLat) / 2, lon + (j * dLon) / 2, dLat / 2, dLon / 2]);
});

// Circulares e percursos que repetem trecho são ambíguos: para esses, pede o detalhe.
// O mesmo percurso vem repetido por faixa de horário; basta um por linha e número de pontos.
const duvidas = [], jaPedidos = new Set();
for (const [idx, p] of percursos) {
  p.pontas = p.trechos.size === p.total - 1 ? extremos([...p.trechos.values()]) : null;
  const chave = `${p.linhas.map((l) => l.shortName)}|${p.total}`;
  if (!p.pontas && !jaPedidos.has(chave)) { jaPedidos.add(chave); duvidas.push(idx); }
}
console.log(`${percursos.size} percursos, ${duvidas.length} pedindo detalhe`);
if (duvidas.length > 300) throw new Error("Detalhes demais: confira a fonte antes de insistir.");
await emParalelo(duvidas, async (idx) => {
  const r = await pedir("route-details", { routeIdx: String(idx) });
  const s = r?.routes[0]?.segments;
  if (!s?.length) return;
  const de = r.stops[s[0].from], ate = r.stops[s.at(-1).to], p = percursos.get(idx);
  p.pontas = [de.stopId, ate.stopId];
  p.nomes.set(ate.stopId, ate.name);
});

const linhas = new Map();
// O percurso com mais pontos vem primeiro e representa aquele ponto de partida.
for (const p of [...percursos.values()].sort((a, b) => b.total - a.total)) {
  if (!p.pontas) continue;
  const [de, ate] = p.pontas;
  for (const t of p.linhas) {
    if (!/^[0-9A-Z]{4}-\d{2}$/.test(t.shortName)) continue;
    const l = linhas.get(t.shortName) ?? { id: t.shortName, nome: t.longName, cor: `#${t.color}`, sentidos: [] };
    const inicio = de.slice(P.length);
    if (!l.sentidos.some((s) => s.inicio === inicio)) l.sentidos.push({ inicio, destino: p.nomes.get(ate) });
    linhas.set(l.id, l);
  }
}
const lista = [...linhas.values()].sort((a, b) => a.id.localeCompare(b.id));
const n = {}; for (const l of lista) n[l.sentidos.length] = (n[l.sentidos.length] ?? 0) + 1;
console.log(`${lista.length} linhas. Por número de sentidos:`, n);
if (lista.length < 800) throw new Error("Linhas de menos: catálogo não gravado, confira a fonte.");
// A fonte escreve "áGua": conserta a primeira letra acentuada, como arrumarNome em src/core/transitous.ts.
const texto = lista.map((l) => JSON.stringify(l)).join(",\n").replace(/(^|[^\p{L}])([à-ÿ])(\p{Lu})(?=\p{Ll}|")/gu, (_, a, b, c) => a + b.toUpperCase() + c.toLowerCase());
writeFileSync(new URL("../src/dados/linhas.json", import.meta.url), `[\n${texto}\n]\n`);
