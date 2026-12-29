import { IconBus, IconCurrentLocation, IconMapPin, IconSearch, IconTrain } from "@tabler/icons-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { agruparChegadas, minutosAPe, onibusNoMapa, quadroDosOnibus, tempoCurto, textoDistancia } from "../core/apresentar";
import { useChegadas } from "../passagens";
import { dentroDeSP, distancia } from "../core/geo";
import type { Coord, PontoPerto } from "../core/tipos";
import { coordTexto, irPara, useDados, type EstadoLocal } from "../dados";
import { Aviso, Esperando, Fontes, LinhaChegada, LinhaPassou, Mapa } from "../partes/comuns";
import type { Sentido, Trajeto } from "../core/trajetos";
import type { MeusLugares } from "../core/trajetos";
import type { Viagem } from "./IrPara";
import { AtalhosLugares } from "./Lugares";
import { MeusTrajetos } from "./Trajeto";
import { Instalar } from "../partes/Instalar";

export function Perto({ local, pedir, trajetos, escolher: escolherRota, lugares, verRotas }: { lugares: MeusLugares; verRotas: (v: Viagem) => void; local: EstadoLocal; pedir: () => void; trajetos: Trajeto[]; escolher: (t: Trajeto, s: Sentido) => void }) {
  const [area, setArea] = useState<Coord | null>(null); // lugar escolhido arrastando o mapa
  const [olhando, setOlhando] = useState<Coord | null>(null);
  const [escolhido, setEscolhido] = useState<string | null>(null);
  const euEmSP = local.coord && dentroDeSP(local.coord) ? local.coord : null;
  const base = area ?? euEmSP;

  const pontos = useDados<{ pontos: PontoPerto[] }>(base ? `pontos?perto=${coordTexto(base)}` : null);
  const lista = pontos.dados?.pontos ?? [];
  const ponto = lista.find((p) => p.id === escolhido) ?? lista.find((p) => !p.modo) ?? lista[0];
  const estacoes = lista.filter((p) => p.modo && p.id !== ponto?.id).slice(0, 6);
  const chegadas = useChegadas(ponto);
  const grupos = useMemo(() => agruparChegadas(chegadas.chegadas ?? []), [chegadas.chegadas]);
  const { passaram: recentes, agora } = chegadas;
  useEffect(() => { setArea(null); setOlhando(null); setEscolhido(null); setVerOnibus(false); setQuadro(undefined); }, [local.coord]);

  const noMapa = useMemo(() => lista.map((p) => ({ id: p.id, lat: p.lat, lon: p.lon, ativo: p.id === ponto?.id })), [pontos.dados, ponto?.id]);
  const onibus = useMemo(() => onibusNoMapa(chegadas.chegadas ?? []), [chegadas.chegadas]);
  const veiculos = useMemo(() => onibus.map((o) => ({ ...o, tempo: tempoCurto(o.minutos) })), [onibus]);
  // Tocar num ponto afasta o mapa para mostrar os ônibus. Enquadra uma vez só, para não brigar com o dedo da pessoa.
  const [verOnibus, setVerOnibus] = useState(false);
  const [quadro, setQuadro] = useState<[number, number][]>();
  const [vista, setVista] = useState(0);
  const enquadrado = useRef<string | null>(null);
  useEffect(() => {
    if (!verOnibus || !ponto || !chegadas.dados || enquadrado.current === ponto.id) return;
    enquadrado.current = ponto.id;
    if (onibus.length) setQuadro(quadroDosOnibus(ponto, onibus)); else setVerOnibus(false);
  }, [verOnibus, ponto?.id, chegadas.dados]);
  const mostrarOnibus = () => { enquadrado.current = null; setVerOnibus(true); setOlhando(null); };
  const mostrarPonto = () => { setVerOnibus(false); setQuadro(undefined); setVista((v) => v + 1); setOlhando(null); };
  const escolher = (id: string) => { setEscolhido(id); mostrarOnibus(); };
  const longe = olhando && (!base || distancia(olhando, base) > 350) && dentroDeSP(olhando);
  const distPonto = ponto && euEmSP ? distancia(euEmSP, ponto) : null;

  return (
    <main className="tela com-mapa">
      <div className={verOnibus ? "area-mapa grande" : "area-mapa"}>
        <Mapa centro={ponto ?? base ?? undefined} zoom={base ? 15.5 : 12} eu={euEmSP} pontos={noMapa} veiculos={veiculos} aoTocarPonto={escolher} enquadrar={quadro} vista={vista} aoMover={setOlhando} folga={{ top: 88, bottom: verOnibus ? 104 : 40 }} />
        <button className="busca-topo" onClick={() => irPara("ir")}><IconSearch size={20} aria-hidden />Para onde você vai?</button>
        {longe && <button className="botao flutua" onClick={() => { setArea(olhando); setOlhando(null); setEscolhido(null); setVerOnibus(false); setQuadro(undefined); }}>Buscar nesta área</button>}
        {!longe && ponto && onibus.length > 0 && <button className="botao ver" onClick={verOnibus ? mostrarPonto : mostrarOnibus}>{verOnibus ? <><IconMapPin size={19} aria-hidden />Ver o ponto</> : <><IconBus size={19} aria-hidden />Ver os ônibus</>}</button>}
        {local.fase !== "parado" && <button className="redondo localizar" onClick={pedir} aria-label="Ir para minha localização"><IconCurrentLocation size={22} aria-hidden /></button>}
      </div>
      <section className="folha">
        <AtalhosLugares lugares={lugares} ir={verRotas} />
        <MeusTrajetos lista={trajetos} escolher={escolherRota} />
        {!base && local.fase === "buscando" && <><h1>Achando você</h1><Esperando /></>}
        {!base && local.fase !== "buscando" && (
          <div className="inicio">
            <h1>Que ônibus passa perto?</h1>
            <p className="sub">{local.erro ?? (local.coord ? "Você está fora da Grande São Paulo. Arraste o mapa até a região que quer ver." : "Mostre onde você está ou arraste o mapa até a região que quer ver.")}</p>
            {!local.coord && <button className="botao ambar cheio" onClick={pedir}><IconCurrentLocation size={20} aria-hidden />Usar minha localização</button>}
          </div>
        )}
        {base && pontos.carregando && <Esperando />}
        {base && pontos.erro && !pontos.dados && <Aviso texto={pontos.erro} repetir={pontos.repetir} />}
        {base && pontos.dados && !ponto && <Aviso texto="Nenhum ponto de ônibus a menos de 850 m. Arraste o mapa e busque em outra área." />}
        {ponto && <>
          {ponto.modo && <p className="sub">Estação de {ponto.modo === "metro" ? "metrô" : "trem"}</p>}
          <h1>{ponto.nome}</h1>
          <p className="sub">{distPonto === null ? ponto.referencia ?? "Ponto selecionado" : distPonto < 1500 ? `A ${minutosAPe(distPonto)} min a pé, ${textoDistancia(distPonto)}` : `A ${textoDistancia(distPonto)} de você`}</p>
          {chegadas.carregando && <Esperando />}
          {chegadas.erro && !chegadas.dados && <Aviso texto={chegadas.erro} repetir={chegadas.repetir} />}
          {chegadas.erro && chegadas.dados && <p className="sub alerta">Sem atualização agora. Os tempos podem estar velhos.</p>}
          {chegadas.dados && !grupos.length && !recentes.length && <Aviso texto="Nada previsto para este ponto nas próximas horas." />}
          <div className="lista">{recentes.map((p) => <LinhaPassou key={`passou${p.id}`} p={p} agora={agora} />)}{grupos.map((g) => <LinhaChegada key={`${g.linha}${g.sentido}`} g={g} aoTocar={() => irPara(`linha/${g.linha}/s${g.sentido}`)} />)}</div>
          {chegadas.em && !chegadas.erro && <p className="atualizado">Atualizado às {new Date(chegadas.em).toLocaleTimeString("pt-BR", { timeZone: "America/Sao_Paulo" })}, a cada 10 segundos</p>}
          <Instalar />
          {estacoes.length > 0 && <>
            <h2>Metrô e trem perto</h2>
            <div className="lista">{estacoes.map((p) => (
              <button className="item" key={p.id} onClick={(e) => { escolher(p.id); e.currentTarget.closest(".folha")?.scrollTo({ top: 0 }); }}>
                <IconTrain size={22} aria-hidden /><span className="meio"><strong>{p.nome}</strong><span className="sub">{p.modo === "metro" ? "Metrô" : "Trem"}</span></span><span className="sub">{textoDistancia(p.distancia)}</span>
              </button>))}</div>
          </>}
          {lista.some((p) => !p.modo && p.id !== ponto.id) && <>
            <h2>Outros pontos perto</h2>
            <div className="lista">{lista.filter((p) => !p.modo && p.id !== ponto.id).slice(0, 8).map((p) => (
              <button className="item" key={p.id} onClick={(e) => { escolher(p.id); e.currentTarget.closest(".folha")?.scrollTo({ top: 0 }); }}>
                <span className="bolinha" /><span className="meio"><strong>{p.nome}</strong>{p.referencia && <span className="sub">{p.referencia}</span>}</span><span className="sub">{textoDistancia(p.distancia)}</span>
              </button>))}</div>
          </>}
        </>}
        {!ponto && <Instalar />}
        <Fontes />
      </section>
    </main>
  );
}
