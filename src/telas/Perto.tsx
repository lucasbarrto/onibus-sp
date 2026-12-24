import { IconCurrentLocation, IconSearch } from "@tabler/icons-react";
import { useEffect, useMemo, useState } from "react";
import { agruparChegadas, corDaPlaca, minutosAPe, numeroCurto, textoDistancia } from "../core/apresentar";
import { dentroDeSP, distancia } from "../core/geo";
import type { Chegada, Coord, PontoPerto } from "../core/tipos";
import { coordTexto, irPara, useDados, type EstadoLocal } from "../dados";
import { Aviso, Esperando, Fontes, LinhaChegada, Mapa } from "../partes/comuns";
import { Instalar } from "../partes/Instalar";

export function Perto({ local, pedir }: { local: EstadoLocal; pedir: () => void }) {
  const [area, setArea] = useState<Coord | null>(null); // lugar escolhido arrastando o mapa
  const [olhando, setOlhando] = useState<Coord | null>(null);
  const [escolhido, setEscolhido] = useState<string | null>(null);
  const euEmSP = local.coord && dentroDeSP(local.coord) ? local.coord : null;
  const base = area ?? euEmSP;

  const pontos = useDados<{ pontos: PontoPerto[] }>(base ? `pontos?perto=${coordTexto(base)}` : null);
  const lista = pontos.dados?.pontos ?? [];
  const ponto = lista.find((p) => p.id === escolhido) ?? lista[0];
  const chegadas = useDados<{ chegadas: Chegada[]; aoVivoDisponivel: boolean }>(ponto ? `chegadas?ponto=${ponto.id}` : null, 20000);
  const grupos = useMemo(() => agruparChegadas(chegadas.dados?.chegadas ?? []), [chegadas.dados]);
  useEffect(() => { setArea(null); setOlhando(null); setEscolhido(null); }, [local.coord]);

  const noMapa = useMemo(() => lista.map((p) => ({ id: p.id, lat: p.lat, lon: p.lon, ativo: p.id === ponto?.id })), [pontos.dados, ponto?.id]);
  const veiculos = useMemo(() => (chegadas.dados?.chegadas ?? []).flatMap((c) => c.veiculo && c.minutos <= 30 ? [{ id: c.veiculo.prefixo, lat: c.veiculo.lat, lon: c.veiculo.lon, rotulo: numeroCurto(c.linha), cor: corDaPlaca(c.cor) }] : []), [chegadas.dados]);
  const longe = olhando && (!base || distancia(olhando, base) > 350) && dentroDeSP(olhando);
  const distPonto = ponto && euEmSP ? distancia(euEmSP, ponto) : null;

  return (
    <main className="tela com-mapa">
      <div className="area-mapa">
        <Mapa centro={ponto ?? base ?? undefined} zoom={base ? 15.5 : 12} eu={euEmSP} pontos={noMapa} veiculos={veiculos} aoTocarPonto={setEscolhido} aoMover={setOlhando} folga={{ top: 76, bottom: 30 }} />
        <button className="busca-topo" onClick={() => irPara("ir")}><IconSearch size={20} aria-hidden />Para onde você vai?</button>
        {longe && <button className="botao flutua" onClick={() => { setArea(olhando); setOlhando(null); setEscolhido(null); }}>Buscar nesta área</button>}
        {local.fase !== "parado" && <button className="redondo localizar" onClick={pedir} aria-label="Ir para minha localização"><IconCurrentLocation size={22} aria-hidden /></button>}
      </div>
      <section className="folha">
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
        {base && pontos.dados && !ponto && <Aviso texto="Nenhum ponto de ônibus a menos de 600 m. Arraste o mapa e busque em outra área." />}
        {ponto && <>
          <h1>{ponto.nome}</h1>
          <p className="sub">{distPonto === null ? ponto.referencia ?? "Ponto selecionado" : distPonto < 1500 ? `A ${minutosAPe(distPonto)} min a pé, ${textoDistancia(distPonto)}` : `A ${textoDistancia(distPonto)} de você`}</p>
          {chegadas.carregando && <Esperando />}
          {chegadas.erro && !chegadas.dados && <Aviso texto={chegadas.erro} repetir={chegadas.repetir} />}
          {chegadas.erro && chegadas.dados && <p className="sub alerta">Sem atualização agora. Os tempos podem estar velhos.</p>}
          {chegadas.dados && !grupos.length && <Aviso texto="Nenhum ônibus previsto para este ponto nas próximas horas." />}
          <div className="lista">{grupos.map((g) => <LinhaChegada key={`${g.linha}${g.sentido}`} g={g} aoTocar={() => irPara(`linha/${g.linha}/s${g.sentido}`)} />)}</div>
          <Instalar />
          {lista.length > 1 && <>
            <h2>Outros pontos perto</h2>
            <div className="lista">{lista.filter((p) => p.id !== ponto.id).slice(0, 8).map((p) => (
              <button className="item" key={p.id} onClick={(e) => { setEscolhido(p.id); e.currentTarget.closest(".folha")?.scrollTo({ top: 0 }); }}>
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
