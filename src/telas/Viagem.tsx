import { IconBellRinging, IconCheck, IconCurrentLocation, IconFlag } from "@tabler/icons-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { corDaPlaca, nomeLegivel, numeroCurto, textoDistancia } from "../core/apresentar";
import { avisoDaViagem, progresso, tracado } from "../core/viagem";
import { irPara } from "../dados";
import { Aviso, Mapa, Placa, Voltar } from "../partes/comuns";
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
  const lista = useRef<HTMLOListElement>(null);
  const e = v?.etapas[v.atual];
  const p = v ? progresso(v) : null;
  const cor = corDaPlaca(e?.cor);
  const tracos = useMemo(() => {
    if (!e) return [];
    const t = tracado(e), corte = t.acum.findIndex((a) => a > t.pontos.at(-1)!);
    return [{ coords: corte > 0 ? t.coords.slice(0, corte + 1) : t.coords, cor }];
  }, [e, cor]);
  const pontos = useMemo(() => e?.pontos.map((x, i) => ({ id: `${i}`, lat: x.lat, lon: x.lon, pequeno: true })), [e]);
  const comeco = !c.eu ? tracos[0]?.coords : undefined;
  // Mantém o próximo ponto à vista na lista.
  useEffect(() => {
    const li = lista.current?.children[p?.passados ?? 0] as HTMLElement | undefined, folha = li?.closest(".folha");
    if (li && folha && (p?.passados ?? 0) > 0) folha.scrollTo({ top: Math.max(0, li.offsetTop - 210), behavior: "smooth" });
  }, [p?.passados, v?.atual]);

  if (!v || !e || !p) return (
    <main className="tela rola"><section className="corpo vazio"><h1>Nenhuma viagem agora</h1><Aviso texto="Escolha uma rota em Ir para, ou uma linha, e toque em Entrei no ônibus."><a className="botao ambar" href="#/ir">Escolher uma rota</a></Aviso></section></main>
  );
  const aviso = avisoDaViagem(v), descida = e.pontos.at(-1)!, proxima = v.etapas[v.atual + 1];
  const encerrar = () => { if (v.fase === "chegou" || confirm("Encerrar a viagem? Você não vai mais receber os avisos.")) { c.encerrar(); irPara("perto", true); } };
  return (
    <main className="tela com-mapa">
      <div className="area-mapa curta">
        <Mapa enquadrar={comeco} centro={seguindo ? c.eu ?? undefined : undefined} zoom={15.5} eu={c.eu} destino={descida} tracos={tracos} pontos={pontos} aoMover={() => setSeguindo(false)} folga={{ top: 40, bottom: 50 }} />
        <Voltar para="perto" />
        {!seguindo && c.eu && <button className="redondo localizar" onClick={() => setSeguindo(true)} aria-label="Voltar a seguir minha posição"><IconCurrentLocation size={22} aria-hidden /></button>}
      </div>
      <section className="folha folha-viagem">
        <div className="painel-viagem">
          <div aria-live="assertive" aria-atomic="true">
            {aviso ? <div className={`chamada nivel-${aviso.nivel}`}><IconBellRinging size={30} aria-hidden /><div className="meio"><strong>{aviso.titulo}</strong><span>{aviso.texto}</span></div></div> : null}
          </div>
          {!aviso && <div className="contagem">
            <Placa linha={e.linha} cor={e.cor} larga />
            <div className="meio"><h1>{v.s === null ? "Achando você no trajeto" : pontosTexto(p.faltam)}</h1><p className="sub">Descer em {descida.nome}{v.s !== null && `, a ${textoDistancia(p.metros)}`}</p></div>
          </div>}
          {c.erro && <div className="erro-viagem" role="status">{c.erro} <button onClick={c.tentarDeNovo}>Tentar de novo</button></div>}
          {!c.erro && v.fase === "abordo" && v.fora >= 5 && <div className="erro-viagem" role="status">Você parece estar fora do trajeto do {numeroCurto(e.linha)}. Confira se pegou o ônibus certo.</div>}
        </div>
        {v.fase === "chegou" && (proxima ? <div className="troca">
          <h2>Agora pegue o próximo ônibus</h2>
          <div className="linha-passo"><Placa linha={proxima.linha} cor={proxima.cor} /><strong>{nomeLegivel(proxima.destino)}</strong></div>
          <p className="sub">Suba em {proxima.pontos[0]!.nome}</p>
          <button className="botao ambar cheio" onClick={() => { setSeguindo(true); c.seguir(); }}>Entrei no {numeroCurto(proxima.linha)}</button>
        </div> : <button className="botao cheio fim-viagem" onClick={encerrar}><IconCheck size={20} aria-hidden />Terminar viagem</button>)}
        <ol className="trajeto progresso" ref={lista} style={{ "--cor": cor } as React.CSSProperties}>
          {e.pontos.map((x, i) => {
            const ultimo = i === e.pontos.length - 1, estado = i < p.passados ? "passado" : i === p.passados && v.s !== null ? "agora" : "";
            return <li key={`${x.id}${i}`} className={estado} aria-current={estado === "agora" ? "step" : undefined}><strong>{x.nome}</strong>
              <span className="sub">{ultimo ? <b className="descer"><IconFlag size={15} aria-hidden />Você desce aqui</b> : estado === "passado" ? "Já passou" : estado === "agora" ? "Próximo ponto" : x.referencia}</span></li>;
          })}
        </ol>
        {v.fase === "abordo" && <>
          <p className="sub nota-viagem">{c.telaAcesa ? "A tela vai ficar acesa. " : ""}Deixe este app aberto na tela: com o celular bloqueado ou em outro app, os avisos param.</p>
          <button className="botao claro cheio" onClick={encerrar}>Encerrar viagem</button></>}
      </section>
    </main>
  );
}
