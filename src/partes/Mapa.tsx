import * as maplibregl from "maplibre-gl";
import type * as GeoJSON from "geojson";
import { type GeoJSONSource, type Map as MapaGL } from "maplibre-gl";
import enderecoWorker from "maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url";
import "maplibre-gl/dist/maplibre-gl.css";
import { useEffect, useRef, useState } from "react";
import { distancia } from "../core/geo";
import { posicionarRotulos } from "../core/rotulos";
import type { Coord } from "../core/tipos";

maplibregl.setWorkerUrl(enderecoWorker);

export interface PontoMapa extends Coord { id: string; ativo?: boolean; pequeno?: boolean }
export interface TracoMapa { coords: [number, number][]; cor: string; aPe?: boolean }
export interface VeiculoMapa extends Coord { id: string; rotulo: string; cor: string; tempo?: string }
export interface PropsMapa {
  centro?: Coord; zoom?: number; enquadrar?: [number, number][];
  eu?: Coord | null; destino?: Coord | null; pontos?: PontoMapa[]; tracos?: TracoMapa[]; veiculos?: VeiculoMapa[];
  aoTocarPonto?: (id: string) => void; aoMover?: (centro: Coord) => void;
  /** Mude o número para o mapa voltar ao centro. */
  vista?: number;
  folga?: { top: number; bottom: number };
}

const colecao = (features: GeoJSON.Feature[]): GeoJSON.FeatureCollection => ({ type: "FeatureCollection", features });
const semMovimento = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Leva o ônibus da posição antiga à nova em 3 s, para ele andar no mapa em vez de pular. Devolve como parar. */
function deslizar(mk: maplibregl.Marker, ate: Coord): () => void {
  const de = mk.getLngLat(), inicio = performance.now();
  let quadro = 0;
  const passo = (agora: number) => {
    const t = Math.min(1, Math.max(0, (agora - inicio) / 3000)), k = t * (2 - t);
    mk.setLngLat([de.lng + (ate.lon - de.lng) * k, de.lat + (ate.lat - de.lat) * k]);
    if (t < 1) quadro = requestAnimationFrame(passo);
  };
  quadro = requestAnimationFrame(passo);
  return () => cancelAnimationFrame(quadro);
}

export default function Mapa({ centro, zoom = 15.5, enquadrar, eu, destino, pontos, tracos, veiculos, aoTocarPonto, aoMover, vista = 0, folga }: PropsMapa) {
  const caixa = useRef<HTMLDivElement>(null);
  const mapa = useRef<MapaGL | null>(null);
  const [pronto, setPronto] = useState(false);
  const [falhou, setFalhou] = useState(false);
  const acoes = useRef({ aoTocarPonto, aoMover });
  acoes.current = { aoTocarPonto, aoMover };
  const jaEnquadrou = useRef(!!centro); // com centro inicial, o enquadramento é uma mudança de vista: anima
  const marcas = useRef(new Map<string, maplibregl.Marker>());
  const destinos = useRef(new Map<string, Coord & { parar: () => void }>()); // para onde cada ônibus está deslizando

  // Põe cada etiqueta ao lado da sua bolinha, sem encavalar; quem não couber fica só com a bolinha até aproximar o mapa.
  const arrumar = useRef(() => {});
  arrumar.current = () => {
    const m = mapa.current;
    if (!m) return;
    const { clientWidth: l, clientHeight: a } = m.getContainer();
    const obstaculos = [{ x: -500, y: 0, l: 503, a }, { x: l - 3, y: 0, l: 500, a }, { x: 0, y: -500, l, a: 500 + (folga ? folga.top - 18 : 0) }, { x: 0, y: a - (folga ? folga.bottom - 16 : 0), l, a: 500 }];
    const ativo = pontos?.find((p) => p.ativo);
    if (ativo) { const p = m.project([ativo.lon, ativo.lat]); obstaculos.push({ x: p.x - 13, y: p.y - 13, l: 26, a: 26 }); }
    const itens = (veiculos ?? []).flatMap((v) => {
      const e = marcas.current.get(`v${v.id}`)?.getElement().firstElementChild as HTMLElement | null | undefined;
      if (!e) return [];
      const p = m.project([v.lon, v.lat]);
      return [{ id: v.id, x: p.x, y: p.y, l: e.offsetWidth + 2, a: e.offsetHeight + 2 }];
    });
    for (const [id, d] of posicionarRotulos(itens, obstaculos)) {
      const e = marcas.current.get(`v${id}`)!.getElement().firstElementChild as HTMLElement;
      e.style.visibility = d ? "visible" : "hidden";
      if (d) e.style.transform = `translate(-50%, -50%) translate(${d[0]}px, ${d[1]}px)`;
    }
  };

  useEffect(() => {
    let m: MapaGL;
    try {
      m = new maplibregl.Map({
        container: caixa.current!, style: "https://tiles.openfreemap.org/styles/positron",
        center: centro ? [centro.lon, centro.lat] : [-46.6333, -23.5505], zoom, attributionControl: false,
        dragRotate: false, pitchWithRotate: false, touchPitch: false,
      });
    } catch { setFalhou(true); return; } // aparelho sem WebGL: as listas continuam funcionando
    mapa.current = m;
    m.touchZoomRotate.disableRotation();
    m.once("style.load", () => {
      for (const [camada, tipo, cor] of [["background", "background-color", "#ebe7f2"], ["park", "fill-color", "#d2e3d4"], ["landcover_wood", "fill-color", "#d2e3d4"], ["landuse_residential", "fill-color", "#ebe7f2"], ["water", "fill-color", "#c3cdea"], ["highway_minor", "line-color", "#ffffff"]] as const)
        if (m.getLayer(camada)) m.setPaintProperty(camada, tipo, cor);
      m.addSource("tracos", { type: "geojson", data: colecao([]) });
      m.addSource("pontos", { type: "geojson", data: colecao([]) });
      const redondo = { "line-cap": "round", "line-join": "round" } as const;
      m.addLayer({ id: "traco-borda", type: "line", source: "tracos", filter: ["!", ["get", "aPe"]], layout: redondo, paint: { "line-color": "#fff", "line-width": 8 } });
      m.addLayer({ id: "traco", type: "line", source: "tracos", filter: ["!", ["get", "aPe"]], layout: redondo, paint: { "line-color": ["get", "cor"], "line-width": 5 } });
      m.addLayer({ id: "traco-a-pe", type: "line", source: "tracos", filter: ["get", "aPe"], layout: redondo, paint: { "line-color": ["get", "cor"], "line-width": 4, "line-dasharray": [0.1, 1.9] } });
      m.addLayer({
        id: "pontos", type: "circle", source: "pontos", layout: { "circle-sort-key": ["case", ["get", "ativo"], 1, 0] },
        paint: { "circle-radius": ["interpolate", ["linear"], ["zoom"], 12.5, ["case", ["get", "ativo"], 9, ["get", "pequeno"], 3.5, 2], 15, ["case", ["get", "ativo"], 9, ["get", "pequeno"], 3.5, 6]], "circle-color": "#fff", "circle-stroke-color": "#4b2a8c", "circle-stroke-width": ["interpolate", ["linear"], ["zoom"], 12.5, ["case", ["get", "ativo"], 4, ["get", "pequeno"], 1.5, 1], 15, ["case", ["get", "ativo"], 4, ["get", "pequeno"], 1.5, 3]] },
      });
      setPronto(true);
    });
    m.on("click", (e) => {
      const { x, y } = e.point; // área de toque de 44 px em volta do dedo
      const perto = m.getLayer("pontos") ? m.queryRenderedFeatures([[x - 22, y - 22], [x + 22, y + 22]], { layers: ["pontos"] }) : [];
      const dist = (f: (typeof perto)[number]) => { const p = m.project((f.geometry as GeoJSON.Point).coordinates as [number, number]); return Math.hypot(p.x - x, p.y - y); };
      const alvo = perto.sort((a, b) => dist(a) - dist(b))[0];
      if (alvo) acoes.current.aoTocarPonto?.(String(alvo.properties.id));
    });
    m.on("moveend", (e) => { arrumar.current(); if (e.originalEvent) { const c = m.getCenter(); acoes.current.aoMover?.({ lat: c.lat, lon: c.lng }); } });
    const guardadas = marcas.current, indo = destinos.current;
    return () => { for (const d of indo.values()) d.parar(); indo.clear(); guardadas.clear(); m.remove(); mapa.current = null; setPronto(false); };
  }, []); // o mapa nasce uma vez; as mudanças entram pelos efeitos abaixo

  useEffect(() => {
    if (!pronto) return;
    (mapa.current!.getSource("pontos") as GeoJSONSource).setData(colecao((pontos ?? []).map((p) => ({
      type: "Feature", geometry: { type: "Point", coordinates: [p.lon, p.lat] }, properties: { id: p.id, ativo: !!p.ativo, pequeno: !!p.pequeno },
    }))));
  }, [pronto, pontos]);
  useEffect(() => {
    if (!pronto) return;
    (mapa.current!.getSource("tracos") as GeoJSONSource).setData(colecao((tracos ?? []).filter((t) => t.coords.length > 1).map((t) => ({
      type: "Feature", geometry: { type: "LineString", coordinates: t.coords }, properties: { cor: t.cor, aPe: !!t.aPe },
    }))));
  }, [pronto, tracos]);

  useEffect(() => {
    if (!pronto) return;
    const vivas = new Set<string>();
    const marca = (id: string, c: Coord, classe: string, texto = "", cor = "") => {
      vivas.add(id);
      let mk = marcas.current.get(id);
      if (!mk) {
        const el = document.createElement("div");
        el.className = classe; el.textContent = texto; if (cor) el.style.background = cor;
        mk = new maplibregl.Marker({ element: el }).setLngLat([c.lon, c.lat]).addTo(mapa.current!);
        marcas.current.set(id, mk);
      }
      const antes = destinos.current.get(id);
      if (antes?.lat === c.lat && antes.lon === c.lon) return; // já está lá ou a caminho
      antes?.parar();
      // Salto grande é correção do GPS ou volta de outra tela: vai direto.
      const de = mk.getLngLat(), anda = classe === "marca-onibus" && !!antes && !semMovimento() && distancia({ lat: de.lat, lon: de.lng }, c) < 1500;
      if (!anda) mk.setLngLat([c.lon, c.lat]);
      destinos.current.set(id, { lat: c.lat, lon: c.lon, parar: anda ? deslizar(mk, c) : () => {} });
    };
    if (eu) marca("eu", eu, "marca-eu");
    if (destino) marca("destino", destino, "marca-destino");
    for (const v of veiculos ?? []) {
      const id = `v${v.id}`;
      marca(id, v, "marca-onibus");
      const el = marcas.current.get(id)!.getElement();
      if (!el.firstChild) {
        el.style.setProperty("--cor", v.cor);
        const etiqueta = el.appendChild(document.createElement("div"));
        etiqueta.appendChild(document.createElement("b")).textContent = v.rotulo;
        if (v.tempo) etiqueta.appendChild(document.createElement("span"));
      }
      const t = el.querySelector("span");
      if (t && v.tempo && t.textContent !== v.tempo) t.textContent = v.tempo;
    }
    for (const [id, mk] of marcas.current) if (!vivas.has(id)) { destinos.current.get(id)?.parar(); destinos.current.delete(id); mk.remove(); marcas.current.delete(id); }
    arrumar.current();
  }, [pronto, eu, destino, veiculos]);

  const margem = { top: folga?.top ?? 40, bottom: folga?.bottom ?? 40, left: 40, right: 40 };
  const chaveCentro = centro && `${centro.lat},${centro.lon}`;
  useEffect(() => {
    if (pronto && centro) mapa.current!.resize().easeTo({ center: [centro.lon, centro.lat], zoom: vista ? zoom : Math.max(mapa.current!.getZoom(), 14.5), duration: semMovimento() ? 0 : 450, offset: [0, (margem.top - margem.bottom) / 2] });
  }, [pronto, chaveCentro, vista]);
  useEffect(() => {
    if (!pronto || !enquadrar?.length) return;
    const b = new maplibregl.LngLatBounds();
    for (const c of enquadrar) b.extend(c);
    mapa.current!.resize().fitBounds(b, { padding: margem, duration: jaEnquadrou.current && !semMovimento() ? 600 : 0, maxZoom: 16 });
    jaEnquadrou.current = true;
  }, [pronto, enquadrar]);

  return falhou ? <div className="mapa mapa-falhou">O mapa não abriu neste aparelho.</div> : <div className="mapa" ref={caixa} role="region" aria-label="Mapa" />;
}
