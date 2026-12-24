import * as maplibregl from "maplibre-gl";
import type * as GeoJSON from "geojson";
import { type GeoJSONSource, type Map as MapaGL } from "maplibre-gl";
import enderecoWorker from "maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url";
import "maplibre-gl/dist/maplibre-gl.css";
import { useEffect, useRef, useState } from "react";
import type { Coord } from "../core/tipos";

maplibregl.setWorkerUrl(enderecoWorker);

export interface PontoMapa extends Coord { id: string; ativo?: boolean; pequeno?: boolean }
export interface TracoMapa { coords: [number, number][]; cor: string; aPe?: boolean }
export interface VeiculoMapa extends Coord { id: string; rotulo: string; cor: string }
export interface PropsMapa {
  centro?: Coord; zoom?: number; enquadrar?: [number, number][];
  eu?: Coord | null; destino?: Coord | null; pontos?: PontoMapa[]; tracos?: TracoMapa[]; veiculos?: VeiculoMapa[];
  aoTocarPonto?: (id: string) => void; aoMover?: (centro: Coord) => void;
  folga?: { top: number; bottom: number };
}

const colecao = (features: GeoJSON.Feature[]): GeoJSON.FeatureCollection => ({ type: "FeatureCollection", features });
const semMovimento = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

export default function Mapa({ centro, zoom = 15.5, enquadrar, eu, destino, pontos, tracos, veiculos, aoTocarPonto, aoMover, folga }: PropsMapa) {
  const caixa = useRef<HTMLDivElement>(null);
  const mapa = useRef<MapaGL | null>(null);
  const [pronto, setPronto] = useState(false);
  const [falhou, setFalhou] = useState(false);
  const acoes = useRef({ aoTocarPonto, aoMover });
  acoes.current = { aoTocarPonto, aoMover };
  const marcas = useRef(new Map<string, maplibregl.Marker>());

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
      for (const [camada, tipo, cor] of [["background", "background-color", "#e6ebe8"], ["park", "fill-color", "#cfe0d2"], ["landcover_wood", "fill-color", "#cfe0d2"], ["landuse_residential", "fill-color", "#e6ebe8"], ["water", "fill-color", "#b9d0d8"], ["highway_minor", "line-color", "#ffffff"]] as const)
        if (m.getLayer(camada)) m.setPaintProperty(camada, tipo, cor);
      m.addSource("tracos", { type: "geojson", data: colecao([]) });
      m.addSource("pontos", { type: "geojson", data: colecao([]) });
      const redondo = { "line-cap": "round", "line-join": "round" } as const;
      m.addLayer({ id: "traco-borda", type: "line", source: "tracos", filter: ["!", ["get", "aPe"]], layout: redondo, paint: { "line-color": "#fff", "line-width": 8 } });
      m.addLayer({ id: "traco", type: "line", source: "tracos", filter: ["!", ["get", "aPe"]], layout: redondo, paint: { "line-color": ["get", "cor"], "line-width": 5 } });
      m.addLayer({ id: "traco-a-pe", type: "line", source: "tracos", filter: ["get", "aPe"], layout: redondo, paint: { "line-color": ["get", "cor"], "line-width": 4, "line-dasharray": [0.1, 1.9] } });
      m.addLayer({
        id: "pontos", type: "circle", source: "pontos", layout: { "circle-sort-key": ["case", ["get", "ativo"], 1, 0] },
        paint: { "circle-radius": ["case", ["get", "ativo"], 9, ["get", "pequeno"], 3.5, 6], "circle-color": "#fff", "circle-stroke-color": "#17222b", "circle-stroke-width": ["case", ["get", "ativo"], 4, ["get", "pequeno"], 1.5, 3] },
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
    m.on("moveend", (e) => { if (e.originalEvent) { const c = m.getCenter(); acoes.current.aoMover?.({ lat: c.lat, lon: c.lng }); } });
    const guardadas = marcas.current;
    return () => { guardadas.clear(); m.remove(); mapa.current = null; setPronto(false); };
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
      mk.setLngLat([c.lon, c.lat]);
    };
    if (eu) marca("eu", eu, "marca-eu");
    if (destino) marca("destino", destino, "marca-destino");
    for (const v of veiculos ?? []) marca(`v${v.id}`, v, "marca-onibus", v.rotulo, v.cor);
    for (const [id, mk] of marcas.current) if (!vivas.has(id)) { mk.remove(); marcas.current.delete(id); }
  }, [pronto, eu, destino, veiculos]);

  const margem = { top: folga?.top ?? 40, bottom: folga?.bottom ?? 40, left: 40, right: 40 };
  const chaveCentro = centro && `${centro.lat},${centro.lon}`;
  useEffect(() => {
    if (pronto && centro) mapa.current!.easeTo({ center: [centro.lon, centro.lat], zoom: Math.max(mapa.current!.getZoom(), 14.5), duration: semMovimento() ? 0 : 450, padding: margem });
  }, [pronto, chaveCentro]);
  useEffect(() => {
    if (!pronto || !enquadrar?.length) return;
    const b = new maplibregl.LngLatBounds();
    for (const c of enquadrar) b.extend(c);
    mapa.current!.fitBounds(b, { padding: margem, duration: 0, maxZoom: 16 });
  }, [pronto, enquadrar]);

  return falhou ? <div className="mapa mapa-falhou">O mapa não abriu neste aparelho.</div> : <div className="mapa" ref={caixa} role="region" aria-label="Mapa" />;
}
