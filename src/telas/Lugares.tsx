import { IconArrowRight, IconBookmark, IconBriefcase, IconCheck, IconCurrentLocation, IconHome, IconMapPin, IconPlus } from "@tabler/icons-react";
import { useMemo, useState } from "react";
import { nomeLegivel, numeroCurto, textoDistancia } from "../core/apresentar";
import { distancia } from "../core/geo";
import { comoPonta, FIXOS, MAX_PONTOS, type MeuLugar } from "../core/trajetos";
import type { Chegada, Coord, Lugar, Ponto, PontoPerto } from "../core/tipos";
import { coordTexto, irPara, useDados, type EstadoLocal } from "../dados";
import { Aviso, Esperando, Mapa } from "../partes/comuns";
import type { ControleLugares } from "../trajetos";
import { CampoLugar, type Ponta, type Viagem } from "./IrPara";

export const iconeDoLugar = (id?: string) => (id === "casa" ? IconHome : id === "trabalho" ? IconBriefcase : IconBookmark);

/** Em Ir para, antes de escolher o destino: um toque no local abre as rotas até ele. */
export function LugaresSalvos({ lugares, ir }: { lugares: MeuLugar[]; ir: (v: Viagem) => void }) {
  const achar = (id: string) => lugares.find((l) => l.id === id), casa = achar("casa"), trabalho = achar("trabalho");
  const linhas = [...Object.entries(FIXOS).map(([id, nome]) => achar(id) ?? { id, nome, lugar: null }), ...lugares.filter((l) => !FIXOS[l.id])];
  return <>
    <h2 className="titulo-lugares">Meus locais</h2>
    <div className="lista">
      {linhas.map((l) => { const Icone = iconeDoLugar(l.id); return l.lugar
        ? <div className="linha-lugar" key={l.id}>
            <button className="item" onClick={() => ir({ de: "eu", para: comoPonta(l), quando: "" })}><Icone size={24} aria-hidden /><span className="meio"><strong>{l.nome}</strong><span className="sub">{l.lugar.nome}</span>{!!l.pontos?.length && <span className="sub">Sai pelo ponto {l.pontos.map((p) => p.nome).join(" ou ")}</span>}</span></button>
            <a className="sub" href={`#/lugar/${l.id}`} aria-label={`Mudar ${l.nome}`}>Mudar</a>
          </div>
        : <a className="item" key={l.id} href={`#/lugar/${l.id}`}><Icone size={24} aria-hidden /><span className="meio"><strong>{l.nome}</strong><span className="sub">Adicionar endereço</span></span></a>; })}
      <a className="item" href="#/lugar"><IconPlus size={24} aria-hidden /><span className="meio"><strong>Salvar outro local</strong></span></a>
      {casa && trabalho && ([[casa, trabalho], [trabalho, casa]] as const).map(([de, para]) => (
        <button className="item" key={`de-${de.id}`} onClick={() => ir({ de: comoPonta(de), para: comoPonta(para), quando: "" })}><span className="meio"><strong className="de-para">{de.nome}<IconArrowRight size={18} aria-label="para" />{para.nome}</strong></span></button>))}
    </div>
  </>;
}

/** Linhas que passam no ponto: ajuda a saber qual dos dois lados da rua é o certo. */
function LinhasDoPonto({ id }: { id: string }) {
  const r = useDados<{ chegadas: Chegada[] }>(`chegadas?ponto=${id}`);
  const linhas = [...new Map((r.dados?.chegadas ?? []).map((c) => [`${c.linha}|${c.sentido}`, `${numeroCurto(c.linha)} para ${nomeLegivel(c.destino)}`])).values()];
  if (!r.dados) return <span className="sub">{r.erro ? "Não consegui ver as linhas agora" : "Vendo que linhas passam aqui…"}</span>;
  return <span className="sub">{linhas.length ? `Passam aqui: ${linhas.slice(0, 5).join(", ")}${linhas.length > 5 ? ` e mais ${linhas.length - 5}` : ""}` : "Nenhuma linha prevista nas próximas horas"}</span>;
}

/** Escolha opcional dos pontos que a pessoa usa ao sair do local, no mapa ou na lista. */
function EscolherPontos({ centro, valor, mudar }: { centro: Coord; valor: Ponto[]; mudar: (p: Ponto[]) => void }) {
  const r = useDados<{ pontos: PontoPerto[] }>(`pontos?perto=${coordTexto(centro)}`);
  const [tudo, setTudo] = useState(false);
  const todos = useMemo(() => {
    const perto: Ponto[] = r.dados?.pontos ?? [];
    return [...perto, ...valor.filter((v) => !perto.some((p) => p.id === v.id))].sort((a, b) => distancia(centro, a) - distancia(centro, b));
  }, [r.dados, valor, centro.lat, centro.lon]);
  const usa = (id: string) => valor.some((p) => p.id === id);
  const noMapa = useMemo(() => todos.map((p) => ({ id: p.id, lat: p.lat, lon: p.lon, ativo: usa(p.id) })), [todos]);
  const cheio = valor.length >= MAX_PONTOS;
  const tocar = (id: string) => {
    const p = todos.find((x) => x.id === id);
    if (usa(id)) mudar(valor.filter((x) => x.id !== id));
    else if (p && !cheio) mudar([...valor, { id: p.id, nome: p.nome, lat: p.lat, lon: p.lon, ...(p.referencia ? { referencia: p.referencia } : {}) }]);
  };
  const lista = todos.filter((p, i) => tudo || i < 5 || usa(p.id));
  return (
    <div className="escolher-pontos">
      <h2>Que ponto você usa aqui?</h2>
      <p className="sub">Opcional. Pode marcar mais de um.</p>
      {r.carregando && <Esperando n={2} />}
      {r.erro && !r.dados && <Aviso texto={r.erro} repetir={r.repetir} />}
      {todos.length > 0 && <>
        <div className="mapa-pontos"><Mapa centro={centro} zoom={16} destino={centro} pontos={noMapa} aoTocarPonto={tocar} folga={{ top: 20, bottom: 20 }} /></div>
        <div className="lista">{lista.map((p) => { const marcado = usa(p.id); return (
          <button type="button" className="item" key={p.id} role="checkbox" aria-checked={marcado} disabled={!marcado && cheio} onClick={() => tocar(p.id)}>
            <span className={marcado ? "caixa marcada" : "caixa"}>{marcado && <IconCheck size={18} aria-hidden />}</span>
            <span className="meio"><strong>{p.nome}</strong>{p.referencia && <span className="sub">{p.referencia}</span>}{marcado && <LinhasDoPonto id={p.id} />}</span>
            <span className="sub">{textoDistancia(distancia(centro, p))}</span>
          </button>); })}</div>
        {!tudo && todos.length > lista.length && <button type="button" className="botao claro" onClick={() => setTudo(true)}>Mostrar mais pontos</button>}
        {cheio && <p className="sub">Máximo de {MAX_PONTOS} pontos.</p>}
      </>}
      {r.dados && !todos.length && <p className="sub">Não achei ponto perto deste endereço.</p>}
    </div>
  );
}

/** Salva ou muda um local. Sem `id` (ou com um que não existe), é um local novo e a pessoa escolhe o nome. */
export function TelaLugar({ id, c, local, pedir }: { id?: string; c: ControleLugares; local: EstadoLocal; pedir: () => void }) {
  const salvo = c.lista.find((l) => l.id === id), fixo = id ? FIXOS[id] : undefined;
  const [valor, setValor] = useState<Ponta>(salvo?.lugar ?? null);
  const [nome, setNome] = useState(salvo?.nome ?? fixo ?? "");
  const [pontos, setPontos] = useState<Ponto[]>(salvo?.pontos ?? []);
  const [erro, setErro] = useState("");
  const Icone = iconeDoLugar(id);
  const lugar: Lugar | null = valor === "eu" ? local.coord && { nome: "Local marcado no mapa", detalhe: "", lat: local.coord.lat, lon: local.coord.lon } : valor;
  const gravar = () => {
    if (!lugar) return;
    if (!nome.trim()) return setErro("Dê um nome ao local.");
    const falha = c.salvar(nome, lugar, salvo || fixo ? id : undefined, pontos);
    if (falha) setErro(falha); else irPara("ir", true);
  };
  const apagar = () => { if (confirm(`Apagar ${salvo!.nome}?`)) { if (c.apagar(salvo!.id)) irPara("ir", true); else setErro("Não consegui apagar neste aparelho."); } };
  return (
    <main className="tela rola">
      <header className="topo">
        <h1>{salvo?.nome ?? fixo ?? "Novo local"}</h1>
        <div className="campos"><CampoLugar rotulo="Rua e número, ou nome do lugar" valor={valor} icone={<Icone size={20} className="ambar" aria-hidden />} foco={!salvo} aoEscolher={(p) => { setValor(p); setPontos([]); setErro(""); }} podeEu pedirLocal={pedir} /></div>
      </header>
      <form className="corpo salvar-lugar" onSubmit={(e) => { e.preventDefault(); gravar(); }}>
        {valor === "eu" && !local.coord && <Aviso texto={local.erro ?? "Achando sua localização…"}>{local.erro && <button type="button" className="botao claro" onClick={pedir}><IconCurrentLocation size={18} aria-hidden />Tentar de novo</button>}</Aviso>}
        {valor && valor !== "eu" && <p className="escolhido"><IconMapPin size={20} aria-hidden /><span><strong>{valor.nome}</strong>{valor.detalhe && <span className="sub"> {valor.detalhe}</span>}</span></p>}
        {!fixo && <div className="nome-lugar">
          <label htmlFor="nome-lugar"><strong>Nome do local</strong></label>
          <input id="nome-lugar" value={nome} maxLength={30} placeholder="Academia, casa da mãe…" autoComplete="off" onChange={(e) => { setNome(e.target.value); setErro(""); }} />
        </div>}
        {lugar && <EscolherPontos key={coordTexto(lugar)} centro={lugar} valor={pontos} mudar={setPontos} />}
        {erro && <p className="erro-campo" role="alert">{erro}</p>}
        <button className="botao ambar cheio" disabled={!lugar}>Salvar {fixo ? fixo.toLowerCase() : "local"}</button>
        {salvo && <button type="button" className="botao claro cheio" onClick={apagar}>Apagar</button>}
      </form>
    </main>
  );
}
