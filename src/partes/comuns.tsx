import { IconArrowLeft, IconBus, IconRefresh } from "@tabler/icons-react";
import { lazy, Suspense, useState, type ReactNode } from "react";
import { corDaPlaca, duracao, nomeLegivel, numeroCurto, situacao, tempoCurto, type GrupoChegadas } from "../core/apresentar";
import { passouHa, type Passagem } from "../core/passagens";
import type { LinhaServe } from "../core/tipos";
import { voltar } from "../dados";
import type { PropsMapa } from "./Mapa";

const MapaTardio = lazy(() => import("./Mapa"));
/** O mapa é a parte pesada: carrega depois, sem segurar a tela. */
export const Mapa = (p: PropsMapa) => <Suspense fallback={<div className="mapa" />}><MapaTardio {...p} /></Suspense>;

export const Placa = ({ linha, cor, larga }: { linha: string; cor?: string; larga?: boolean }) => (
  <span className={larga ? "placa placa-larga" : "placa"} style={{ background: corDaPlaca(cor) }}>{numeroCurto(linha)}</span>
);
export const Minutos = ({ min, aoVivo }: { min: number; aoVivo: boolean }) => (
  <span className={`minutos ${situacao(aoVivo, min)}`}>{aoVivo && min <= 1 ? "Já" : min < 1 ? <>&lt; 1 <small>min</small></> : min < 60 ? <>{min} <small>min</small></> : <>{Math.floor(min / 60)}h{String(min % 60).padStart(2, "0")}</>}</span>
);
export const AoVivo = ({ sim }: { sim: boolean }) => sim ? <span className="certo"><span className="luz" />Ao vivo</span> : <span className="estimado">Horário previsto (estimado)</span>;

export function LinhaChegada({ g, aoTocar }: { g: GrupoChegadas; aoTocar?: () => void }) {
  const lista = (l: number[]) => (l.every((m) => m < 60) ? `${l.join(" e ")} min` : l.map(duracao).join(" e "));
  const vivos = g.minutos.slice(1, Math.max(1, g.certos)), estimados = g.minutos.slice(Math.max(1, g.certos));
  // Metrô e trem não têm tela de linha: a entrada não é tocável.
  const Caixa = aoTocar && !g.modo ? "button" : "div";
  return (
    <Caixa className="item" onClick={g.modo ? undefined : aoTocar}>
      <Placa linha={g.linha} cor={g.cor} />
      <span className="meio"><strong>{g.destino}</strong><span className="sub"><AoVivo sim={g.aoVivo} />{vivos.length > 0 && `, depois ${lista(vivos)}`}{estimados.length > 0 && <>{vivos.length ? " e " : ", depois "}{g.aoVivo ? <span className="depois-estimado">{lista(estimados)} (estimado)</span> : lista(estimados)}</>}</span></span>
      <Minutos min={g.minutos[0]!} aoVivo={g.aoVivo} />
    </Caixa>
  );
}

/**
 * Um trecho de ônibus: onde sobe, onde desce e quais servem, do primeiro a passar em diante.
 * Os minutos só entram com `tempos`, quando a pessoa está perto de pegar.
 */
export function TrechoOnibus({ de, para, detalhe, linha, cor, grupos, tempos }: {
  de: string; para: string; detalhe?: string; linha: string; cor?: string; grupos: GrupoChegadas[]; tempos?: boolean;
}) {
  const max = tempos ? 3 : 4, vistos = grupos.slice(0, max), resto = grupos.length - vistos.length;
  return <div className="trecho">
    <p className="sobe">{de}</p><p className="desce">{para}{detalhe && <span className="sub">{detalhe}</span>}</p>
    <div className="servem">{vistos.length ? vistos.map((g) => <span key={`${g.linha}${g.sentido}`}><Placa linha={g.linha} cor={g.cor} />{tempos && <b className={g.aoVivo ? "certo" : "estimado"}>{g.aoVivo ? tempoCurto(g.minutos[0]!) : `${g.minutos[0]} min`}</b>}</span>) : <span><Placa linha={linha} cor={cor} /></span>}{resto > 0 && !tempos && <span className="sub">e mais {resto}</span>}</div>
    {tempos && vistos.some((g) => !g.aoVivo) && <p className="sub">Em vermelho: <AoVivo sim={false} /></p>}
  </div>;
}

/** Botão de entrar no ônibus. Se mais de uma linha serve, pergunta em qual: é por ela que os avisos vão se guiar. */
export function EntreiNoOnibus({ opcoes, aoEntrar }: { opcoes: LinhaServe[]; aoEntrar: (l?: LinhaServe) => void }) {
  const [aberto, setAberto] = useState(false);
  if (!aberto) return <button className="botao ambar cheio entrei" onClick={() => (opcoes.length > 1 ? setAberto(true) : aoEntrar(opcoes[0]))}><IconBus size={21} aria-hidden />{opcoes.length === 1 ? `Entrei no ${numeroCurto(opcoes[0]!.linha)}` : "Entrei no ônibus"}</button>;
  return <div className="salvar entrei"><strong>Em qual você entrou?</strong><div className="fichas">{opcoes.map((l) => <button key={`${l.linha}${l.sentido}`} onClick={() => aoEntrar(l)} aria-label={`Entrei no ${numeroCurto(l.linha)}`}><Placa linha={l.linha} cor={l.cor} /></button>)}</div><button className="botao claro" onClick={() => setAberto(false)}>Cancelar</button></div>;
}

/** Ônibus que acabou de sair do ponto. */
export const LinhaPassou = ({ p, agora }: { p: Passagem; agora: number }) => {
  const ha = passouHa(p, agora);
  return (
    <div className="item passou">
      <Placa linha={p.linha} cor={p.cor} />
      <span className="meio"><strong>{nomeLegivel(p.destino)}</strong></span>
      <span className="passou-ha">{ha < 1 ? "Passou agora" : `Passou há ${ha} min`}</span>
    </div>
  );
};

export const Aviso = ({ texto, repetir, children }: { texto: string; repetir?: () => void; children?: ReactNode }) => (
  <div className="aviso" role="status"><p>{texto}</p>{repetir && <button className="botao claro" onClick={repetir}><IconRefresh size={18} aria-hidden />Tentar de novo</button>}{children}</div>
);
export const Esperando = ({ n = 3 }: { n?: number }) => (
  <div role="status" aria-label="Carregando">{Array.from({ length: n }, (_, i) => <div className="item osso" key={i}><span className="placa" /><span className="meio"><i /><i /></span></div>)}</div>
);
export const Voltar = ({ para }: { para: string }) => <a className="redondo voltar" href={`#/${para}`} onClick={(e) => { if (voltar()) e.preventDefault(); }} aria-label="Voltar"><IconArrowLeft size={22} aria-hidden /></a>;
export const Fontes = () => (
  <p className="fontes">Dados: <a href="https://transitous.org/sources/" target="_blank" rel="noreferrer">Transitous</a>, SPTrans, IBGE e © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a>. Mapa: <a href="https://openfreemap.org" target="_blank" rel="noreferrer">OpenFreeMap</a> © <a href="https://www.openmaptiles.org/" target="_blank" rel="noreferrer">OpenMapTiles</a>. <a href="https://github.com/lucasbarrto/onibus-sp" target="_blank" rel="noreferrer">Código e contato</a></p>
);
