import { IconBellRinging, IconCheck, IconCurrentLocation, IconFlag } from "@tabler/icons-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { corDaPlaca, numeroCurto, textoDistancia } from "../core/apresentar";
import { opcoesDeEntrada } from "../core/trajetos";
import { minutosAteAProxima } from "../core/troca";
import type { Chegada, Coord } from "../core/tipos";
import { avisoDaViagem, caminhoDaEtapa, progresso } from "../core/viagem";
import { irPara, useDados } from "../dados";
import { useOpcoes } from "../troca";
import { Aviso, EntreiNoOnibus, Mapa, Placa, TrechoOnibus, Voltar } from "../partes/comuns";
import type { ControleViagem } from "../viagem";

const pontosTexto = (n: number) => (n === 1 ? "Falta 1 ponto" : `Faltam ${n} pontos`);

/** Faixa que acompanha a pessoa nas outras telas do app. */
export function BarraViagem({ c }: { c: ControleViagem }) {
  if (!c.viagem) return null;
  const aviso = avisoDaViagem(c.viagem), e = c.viagem.etapas[c.viagem.atual]!;
  return (
    <a className={aviso ? "barra-viagem alerta-viagem" : "barra-viagem"} href="#/viagem">
      <Placa linha={e.linha} cor={e.cor} />
      <span className="meio"><strong>{aviso?.titulo ?? (c.viagem.s === null ? "Viagem começada" : pontosTexto(progresso(c.viagem).faltam))}</strong></span><span>Ver</span>
    </a>
  );
}

export function TelaViagem({ c }: { c: ControleViagem }) {
  const v = c.viagem;
  const [seguindo, setSeguindo] = useState(true);
  const lista = useRef<HTMLOListElement>(null), painel = useRef<HTMLDivElement>(null);
  const e = v?.etapas[v.atual];
  const p = v ? progresso(v) : null;
  const cor = corDaPlaca(e?.cor);
  // Depois de descer para trocar, o mapa mostra o próximo caminho: a caminhada até o ponto e o ônibus de lá.
  const naTroca = v?.fase === "chegou" ? v.etapas[v.atual + 1] : undefined, mostra = naTroca ?? e;
  const tracos = useMemo(() => {
    if (!mostra || !e) return [];
    const par = (x: Coord): [number, number] => [x.lon, x.lat];
    return [...(naTroca ? [{ coords: [par(e.pontos.at(-1)!), par(naTroca.pontos[0]!)], cor: "#4b2a8c", aPe: true }] : []), { coords: caminhoDaEtapa(mostra), cor: corDaPlaca(mostra.cor) }];
  }, [e, mostra, naTroca]);
  const pontos = useMemo(() => mostra?.pontos.map((x, i) => ({ id: `${i}`, lat: x.lat, lon: x.lon, pequeno: true })), [mostra]);
  const segundo = useMemo(() => (naTroca ? tracos.flatMap((t) => t.coords) : undefined), [naTroca, tracos]);
  const comeco = !c.eu ? tracos[0]?.coords : undefined;
  // Mantém o próximo ponto à vista na lista.
  useEffect(() => {
    const li = lista.current?.children[p?.passados ?? 0] as HTMLElement | undefined, folha = li?.closest(".folha");
    if (li && folha && (p?.passados ?? 0) > 0) folha.scrollTo({ top: Math.max(0, li.offsetTop - (painel.current?.offsetHeight ?? 90) - 110), behavior: "smooth" });
  }, [p?.passados, v?.atual]);

  // A troca se refaz no caminho: quando a pessoa chega lá e quais ônibus ainda dá para pegar.
  const proxima = v?.etapas[v.atual + 1], fimId = e?.pontos.at(-1)!.id ?? "";
  const d = useDados<{ chegadas: Chegada[] }>(proxima && v?.fase === "abordo" && fimId.startsWith("br-sao-paulo_") ? `chegadas?ponto=${fimId}` : null, 20000);
  const em = v && proxima ? minutosAteAProxima(v, d.dados?.chegadas ?? [], c.eu) : 0;
  const troca = useOpcoes(proxima, em, v?.fase === "chegou" ? 10000 : 20000);

  if (!v || !e || !p) return (
    <main className="tela rola"><section className="corpo vazio"><h1>Nenhuma viagem agora</h1><Aviso texto="Escolha uma rota em Ir para, ou uma linha, e toque em Entrei no ônibus."><a className="botao ambar" href="#/ir">Escolher uma rota</a></Aviso></section></main>
  );
  const aviso = avisoDaViagem(v), descida = e.pontos.at(-1)!;
  const encerrar = () => { if (v.fase === "chegou" || confirm("Encerrar a viagem? Você não vai mais receber os avisos.")) { c.encerrar(); irPara("perto", true); } };
  return (
    <main className="tela com-mapa">
      <div className="area-mapa curta">
        <Mapa enquadrar={segundo ?? comeco} centro={seguindo && !segundo ? c.eu ?? undefined : undefined} zoom={15.5} eu={c.eu} destino={mostra!.pontos.at(-1)} tracos={tracos} pontos={pontos} aoMover={() => setSeguindo(false)} folga={{ top: 40, bottom: 50 }} />
        <Voltar para="perto" />
        {!seguindo && !segundo && c.eu && <button className="redondo localizar" onClick={() => setSeguindo(true)} aria-label="Voltar a seguir minha posição"><IconCurrentLocation size={22} aria-hidden /></button>}
      </div>
      <section className="folha folha-viagem">
        <div className="painel-viagem" ref={painel}>
          <div aria-live="assertive" aria-atomic="true">
            {aviso ? <div className={`chamada nivel-${aviso.nivel}`}><IconBellRinging size={30} aria-hidden /><div className="meio"><strong>{aviso.titulo}</strong><span>{aviso.texto}</span></div></div> : null}
          </div>
          {!aviso && <div className="contagem">
            <Placa linha={e.linha} cor={e.cor} larga />
            <div className="meio"><h1>{v.s === null ? "Achando você no trajeto" : pontosTexto(p.faltam)}</h1><p className="sub">Descer em {descida.nome}{v.s !== null && `, a ${textoDistancia(p.metros)}`}</p></div>
          </div>}
          {c.erro && <div className="erro-viagem" role="status">{c.erro} <button onClick={c.tentarDeNovo}>Tentar de novo</button></div>}
          {!c.erro && v.fase === "abordo" && v.fora >= 5 && <div className="erro-viagem" role="status">Você parece estar fora do trajeto do {numeroCurto(e.linha)}. Confira se pegou o ônibus certo.</div>}
          {proxima && v.fase === "abordo" && <div className="depois"><strong>Depois</strong>
            <TrechoOnibus de={proxima.pontos[0]!.nome} para={proxima.pontos.at(-1)!.nome} linha={proxima.linha} cor={proxima.cor} grupos={troca.grupos} tempos={em <= 10 && troca.grupos.length > 0} /></div>}
        </div>
        {v.fase === "chegou" && (proxima ? <div className="troca">
          <h2>Agora{em > 0 ? `, ande ${em} min até o ponto` : ""}</h2>
          <TrechoOnibus de={proxima.pontos[0]!.nome} para={proxima.pontos.at(-1)!.nome} linha={proxima.linha} cor={proxima.cor} grupos={troca.grupos} tempos={troca.grupos.length > 0} />
          {troca.velho && <p className="sub alerta">Sem atualização agora. Os tempos podem estar velhos.</p>}
          <EntreiNoOnibus key={v.atual} opcoes={opcoesDeEntrada(proxima, troca.linhas)} aoEntrar={(l) => { setSeguindo(true); c.seguir(l); }} />
        </div> : <button className="botao cheio fim-viagem" onClick={encerrar}><IconCheck size={20} aria-hidden />Terminar viagem</button>)}
        {!naTroca && <ol className="trajeto progresso" ref={lista} style={{ "--cor": cor } as React.CSSProperties}>
          {e.pontos.map((x, i) => {
            const ultimo = i === e.pontos.length - 1, estado = i < p.passados ? "passado" : i === p.passados && v.s !== null ? "agora" : "";
            return <li key={`${x.id}${i}`} className={estado} aria-current={estado === "agora" ? "step" : undefined}><strong>{x.nome}</strong>
              <span className="sub">{ultimo ? <b className="descer"><IconFlag size={15} aria-hidden />Você desce aqui</b> : estado === "passado" ? "" : estado === "agora" ? "Próximo ponto" : x.referencia}</span></li>;
          })}
        </ol>}
        {v.fase === "abordo" && <>
          <p className="sub nota-viagem">Deixe o app aberto: com a tela bloqueada, os avisos param.</p>
          <button className="botao claro cheio" onClick={encerrar}>Encerrar viagem</button></>}
      </section>
    </main>
  );
}
