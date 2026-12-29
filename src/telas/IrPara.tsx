import { IconArrowsSort, IconChevronDown, IconCurrentLocation, IconHistory, IconMapPin, IconTrain, IconTrash, IconWalk } from "@tabler/icons-react";
import { useEffect, useMemo, useState } from "react";
import { corDaPlaca, decodificar, duracao, hora, nomeDoTrilho, nomeLegivel, numeroCurto, textoDistancia, textoSaida } from "../core/apresentar";
import { pelaEntrada } from "../core/entradas";
import { dentroDeSP } from "../core/geo";
import type { Chegada, Coord, Entrada, Lugar, Modo, Rota, Trecho } from "../core/tipos";
import { semAcento } from "../core/linhas";
import { comoPonta, etapasCom, localComPontos, opcoesDeEntrada, type MeuLugar, type Sentido, type Trajeto } from "../core/trajetos";
import type { ControleTrajetos } from "../trajetos";
import { iconeDoLugar, LugaresSalvos } from "./Lugares";
import { SalvarTrajeto } from "./Trajeto";
import { etapasDaRota } from "../core/troca";
import type { Etapa } from "../core/viagem";
import { coordTexto, irPara, useDados, useRecentes, type EstadoLocal } from "../dados";
import { useOpcoes } from "../troca";
import { AoVivo, Aviso, EntreiNoOnibus, Esperando, Fontes, Mapa, Placa, TrechoOnibus, Voltar } from "../partes/comuns";

const TIPOS: Record<Modo, string> = { onibus: "Só ônibus", "": "Ônibus, trem e metrô" };
type Escolher = (t: Pick<Trajeto, "nome">, s: Sentido) => void;
export type Ponta = Lugar | "eu" | null;
export interface Viagem { de: Ponta; para: Ponta; quando: string; modo?: Modo; /** Ignora os pontos escolhidos do local de saída. */ todosPontos?: boolean; /** Entrada escolhida do lugar grande, pela posição na lista. Vazio: a melhor. */ entrada?: number }
const nome = (p: Ponta) => (p === "eu" ? "Minha localização" : p?.nome ?? "");

export function CampoLugar({ rotulo, valor, icone, foco, aoEscolher, podeEu, pedirLocal, salvos = [] }: {
  rotulo: string; valor: Ponta; icone: React.ReactNode; foco?: boolean; aoEscolher: (p: Ponta) => void; podeEu: boolean; pedirLocal: () => void; salvos?: MeuLugar[];
}) {
  const [texto, setTexto] = useState(nome(valor));
  const [aberto, setAberto] = useState(false);
  const [consulta, setConsulta] = useState("");
  const recentes = useRecentes<Lugar>("lugares", (l) => l.nome + l.detalhe);
  useEffect(() => setTexto(nome(valor)), [valor]);
  useEffect(() => {
    const t = setTimeout(() => setConsulta(aberto && texto !== nome(valor) && texto.trim().length >= 3 ? texto.trim() : ""), 350);
    return () => clearTimeout(t);
  }, [texto, aberto, valor]);
  const r = useDados<{ lugares: Lugar[] }>(consulta ? `lugares?q=${encodeURIComponent(consulta)}` : null);
  const opcoes = consulta ? r.dados?.lugares ?? [] : recentes.itens;
  // Sem digitar, mostra todos os locais salvos; digitando, os que combinam com o texto.
  const digitou = texto !== nome(valor) ? semAcento(texto.trim()) : "";
  const meus = salvos.filter((l) => semAcento(l.nome).includes(digitou));
  const escolher = (p: Ponta, guardar = true) => { if (guardar && p && p !== "eu") recentes.guardar(p); aoEscolher(p); setTexto(nome(p)); setAberto(false); (document.activeElement as HTMLElement | null)?.blur(); };
  return (
    <div className="campo" onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) { setAberto(false); setTexto(nome(valor)); } }}>
      <label>{icone}<input value={texto} placeholder={rotulo} aria-label={rotulo} autoFocus={foco} autoComplete="off" enterKeyHint="search" maxLength={120}
        onFocus={(e) => { setAberto(true); e.target.select(); }} onChange={(e) => { setTexto(e.target.value); setAberto(true); }}
        onKeyDown={(e) => { if (e.key === "Enter" && digitou && meus[0]) escolher(comoPonta(meus[0]), false); else if (e.key === "Enter" && opcoes[0] && (consulta === texto.trim() || !consulta && texto === nome(valor))) escolher(opcoes[0]); if (e.key === "Escape") setAberto(false); }} /></label>
      {aberto && (podeEu || opcoes.length > 0 || meus.length > 0 || consulta) && (
        <div className="sugestoes" tabIndex={-1}>
          {podeEu && valor !== "eu" && <button onClick={() => { pedirLocal(); escolher("eu"); }}><IconCurrentLocation size={20} aria-hidden /><span className="meio"><strong>Minha localização</strong></span></button>}
          {meus.map((l) => { const Icone = iconeDoLugar(l.id); return <button key={l.id} onClick={() => escolher(comoPonta(l), false)}><Icone size={20} aria-hidden /><span className="meio"><strong>{l.nome}</strong><span className="sub">{l.lugar.nome}</span></span></button>; })}
          {opcoes.map((l) => <button key={`${l.lat}${l.lon}${l.nome}`} onClick={() => escolher(l)}>{consulta ? <IconMapPin size={20} aria-hidden /> : <IconHistory size={20} aria-hidden />}<span className="meio"><strong>{l.nome}</strong><span className="sub">{l.detalhe}</span></span></button>)}
          {!consulta && opcoes.length > 0 && <button className="limpar" onClick={recentes.limpar}><IconTrash size={20} aria-hidden />Limpar histórico</button>}
          {consulta && r.carregando && <p className="sub">Procurando…</p>}
          {consulta && r.erro && <p className="sub">{r.erro}</p>}
          {consulta && r.dados && !opcoes.length && !meus.length && <p className="sub">Não achei esse lugar. Tente o nome da rua com o número.</p>}
        </div>
      )}
    </div>
  );
}

/** "6960, 6970 ou 5362": as outras linhas que fazem o mesmo trecho. */
const listaOu = (l: string[]) => l.map(numeroCurto).join(", ").replace(/, ([^,]+)$/, " ou $1");

function Faixa({ rota }: { rota: Rota }) {
  const uteis = rota.trechos.filter((t) => t.tipo !== "a-pe" || t.minutos > 0);
  return <span className="faixa">{uteis.map((t, i) => t.tipo !== "a-pe"
    ? <span key={i} className="trecho-onibus" style={{ background: corDaPlaca(t.cor), flexGrow: Math.max(1, t.minutos) }}>{t.tipo === "trilho" && t.minutos >= 6 && uteis.length < 7 && <IconTrain size={17} aria-hidden />}{numeroCurto(t.linha ?? "")}</span>
    : <span key={i} className="trecho-pe"><IconWalk size={19} aria-label="A pé" />{t.minutos}</span>)}</span>;
}

/** Trecho de ônibus da rota, com as linhas que servem a partir da hora em que a pessoa chega ao ponto. */
function Embarque({ t, em, o, tempos = false }: { t: Trecho; em: number; /** Opções já buscadas pela tela. */ o?: ReturnType<typeof useOpcoes>; tempos?: boolean }) {
  const daqui = useOpcoes(o ? undefined : { linha: t.linha ?? "", pontos: t.pontos ?? [] }, em, 30000);
  return <TrechoOnibus de={t.de} para={t.para} detalhe={`${t.paradas === 1 ? "1 ponto" : `${t.paradas} pontos`}, ${t.minutos} min`} linha={t.linha ?? ""} cor={t.cor} grupos={(o ?? daqui).grupos} tempos={tempos && !!o?.grupos.length} />;
}

/** Próximos trens na estação de embarque, pela tabela, já descontando quem passa antes de a pessoa chegar lá. */
function ProximosTrens({ trecho, caminhada }: { trecho: Trecho; caminhada: number }) {
  const r = useDados<{ chegadas: Chegada[] }>(trecho.pontoId?.startsWith("br-sao-paulo_") ? `chegadas?ponto=${trecho.pontoId}` : null, 30000);
  const min = (r.dados?.chegadas ?? []).filter((c) => c.linha === trecho.linha && c.sentido === trecho.sentido && c.minutos >= caminhada).slice(0, 3).map((c) => c.minutos);
  return <p className="proximo"><AoVivo sim={false} />{min.length > 0 && <span className="sub">: passa em {min.join(", ").replace(/, (\d+)$/, " e $1")} min</span>}</p>;
}

function DetalheRota({ rota, chega, fim, agora, iniciar, de, para, trajetos, escolher }: { rota: Rota; /** A entrada é a do destino, não a da saída. */ chega: boolean; fim: Coord | null; agora: number; de: Lugar | null; para: Lugar | null; trajetos: ControleTrajetos; escolher: Escolher; iniciar: (e: Etapa[]) => void }) {
  const tracos = useMemo(() => rota.trechos.map((t) => ({ coords: decodificar(t.desenho.pontos, t.desenho.precisao), cor: t.tipo !== "a-pe" ? corDaPlaca(t.cor) : "#4b2a8c", aPe: t.tipo === "a-pe" })), [rota]);
  const tudo = useMemo(() => tracos.flatMap((t) => t.coords), [tracos]);
  const inicio = tudo[0];
  const eu = useMemo(() => (inicio ? { lon: inicio[0], lat: inicio[1] } : null), [inicio]);
  const etapas = useMemo(() => etapasDaRota(rota), [rota]);
  const deOnibus = etapas.filter((e) => !e.modo);
  const primeiro = rota.trechos.find((t) => t.tipo !== "a-pe");
  /** Minutos daqui até a pessoa estar no ponto do trecho: no primeiro, só a caminhada. */
  const chegaEm = (t: Trecho) => (t === primeiro ? antes : Math.max(0, Math.ceil((Date.parse(rota.trechos[rota.trechos.indexOf(t) - 1]?.fim ?? t.inicio) - agora) / 60000)));
  const antes = rota.trechos.slice(0, Math.max(0, rota.trechos.indexOf(primeiro!))).reduce((s, t) => s + t.minutos, 0);
  const primeiroOnibus = rota.trechos.find((t) => t.tipo === "onibus");
  const jaVem = !!primeiroOnibus && Date.parse(primeiroOnibus.inicio) - agora < 3600000;
  const opcoes = useOpcoes(jaVem ? deOnibus[0] : undefined, primeiroOnibus ? chegaEm(primeiroOnibus) : 0, 10000);
  const perto = (t: Trecho) => t === primeiro && Date.parse(t.inicio) - agora < 3600000;
  return (
    <main className="tela com-mapa">
      <div className="area-mapa"><Mapa enquadrar={tudo} tracos={tracos} eu={eu} destino={fim} folga={{ top: 60, bottom: 50 }} /><Voltar para="ir" /></div>
      <section className="folha">
        <div className="titulo-rota"><h1>{duracao(rota.minutos)}</h1><span className="sub">{hora(rota.inicio)} até {hora(rota.fim)}</span></div>
        <p className="sub">{textoSaida(rota.inicio, agora)}</p>
        {!!rota.proximas?.length && <p className="sub">Outros horários: {rota.proximas.map(hora).join(", ")}</p>}
        {deOnibus.length > 0 && <EntreiNoOnibus opcoes={opcoesDeEntrada(deOnibus[0]!, opcoes.linhas)} aoEntrar={(l) => { iniciar(etapasCom({ etapas: deOnibus }, l)); irPara("viagem"); }} />}
        <ol className="passos">
          {rota.trechos.filter((t) => t.tipo !== "a-pe" || t.minutos > 0).map((t, i) => (
            <li key={i}>
              <span className="hora">{hora(t.tipo === "onibus" && t !== primeiro ? rota.trechos[rota.trechos.indexOf(t) - 1]!.fim : t.inicio)}</span>
              {t.tipo === "a-pe"
                ? <div><strong>Ande {t.minutos} min</strong><p className="sub">{t.metros ? `${textoDistancia(t.metros)} ` : ""}até {t.para !== "Destino" ? t.para : rota.entrada && chega ? rota.entrada.aproximada ? `a entrada ${pelaEntrada(rota.entrada)}` : rota.entrada.nome : "o destino"}</p></div>
                : t.modo ? <div><div className="linha-passo"><Placa linha={t.linha ?? ""} cor={t.cor} /><strong>{nomeDoTrilho(t.linha ?? "", t.modo)}, sentido {nomeLegivel(t.destino ?? "")}</strong></div>
                    {perto(t) ? <ProximosTrens trecho={t} caminhada={antes} /> : <p className="proximo"><AoVivo sim={false} /></p>}
                    <p className="sub">Embarque em {t.de}</p><p className="sub">Desça em {t.para}, {t.paradas === 1 ? "na próxima estação" : `depois de ${t.paradas} estações`} ({t.minutos} min)</p></div>
                : <div className="meio"><Embarque t={t} em={chegaEm(t)} o={t === primeiroOnibus ? opcoes : undefined} tempos={t === primeiro} /></div>}
            </li>))}
          <li><span className="hora">{hora(rota.fim)}</span><div><strong>Você chegou</strong>{rota.entrada && chega && <p className="sub">Entre {pelaEntrada(rota.entrada)}{rota.entrada.aproximada && ". O portão não está no mapa: confira no local"}</p>}</div></li>
        </ol>
        {de && para && etapas.length > 0 && <SalvarTrajeto caminho={{ de, para, etapas }} c={trajetos} escolherOutro={escolher} />}
        <Fontes />
      </section>
    </main>
  );
}

export function IrPara({ local, pedir, viagem, setViagem, aberta, buscar, iniciar, trajetos, escolher, lugares, verRotas }: { /** Já abre a lista do destino: só para quem tocou em "Para onde você vai?" na tela Perto. */ buscar: boolean; lugares: MeuLugar[]; verRotas: (v: Viagem) => void; trajetos: ControleTrajetos; escolher: Escolher; iniciar: (e: Etapa[]) => void; local: EstadoLocal; pedir: () => void; viagem: Viagem; setViagem: (v: Viagem) => void; aberta: number | null }) {
  const { de, para, quando, modo = "onibus", todosPontos = false, entrada } = viagem;
  const area = (p: Ponta) => (p && p !== "eu" ? p.area : undefined), chega = !!area(para);
  const areas = `${area(para) ? `&area=${area(para)}` : ""}${area(de) ? `&areaDe=${area(de)}` : ""}${entrada === undefined ? "" : `&entrada=${entrada}`}`;
  const coord = (p: Ponta): Coord | null => (p === "eu" ? local.coord : p);
  const lugar = (p: Ponta): Lugar | null => (p === "eu" ? local.coord && { nome: "Local de saída", detalhe: "", lat: local.coord.lat, lon: local.coord.lon } : p);
  const a = coord(de), b = coord(para);
  const usaEu = de === "eu" || para === "eu";
  const foraDeSP = usaEu && !!local.coord && !dentroDeSP(local.coord);
  const iso = quando ? new Date(`${quando}:00-03:00`).toISOString() : "";
  // Saindo de um local salvo (escolhido ou pelo GPS), as rotas partem só dos pontos que a pessoa usa ali.
  const saida = localComPontos(lugares, a, de === "eu" ? 150 : 30);
  const meusPontos = saida && !todosPontos ? `&pontos=${encodeURIComponent(saida.pontos!.map((p) => `${p.id}@${coordTexto(p)}`).join(";"))}` : "";
  const r = useDados<{ rotas: Rota[]; aPe: Rota | null; foraDoPonto?: boolean; entradas?: Entrada[] }>(a && b && !foraDeSP ? `rotas?de=${coordTexto(a)}&para=${coordTexto(b)}${iso ? `&quando=${encodeURIComponent(iso)}` : ""}${modo ? `&modo=${modo}` : ""}${meusPontos}${areas}` : null);
  const [agora, setAgora] = useState(Date.now);
  useEffect(() => { const t = setInterval(() => setAgora(Date.now()), 15000); return () => clearInterval(t); }, []);

  const rota = aberta === null ? null : r.dados?.rotas[aberta];
  useEffect(() => { if (aberta !== null && !rota && !r.carregando) irPara("ir", true); }, [aberta, rota, r.carregando]);
  if (rota) return <DetalheRota rota={rota} chega={chega} fim={(chega && rota.entrada) || b} agora={agora} iniciar={iniciar} de={lugar(de)} para={lugar(para)} trajetos={trajetos} escolher={escolher} />;

  const mudar = (v: Partial<Viagem>) => setViagem({ ...viagem, ...v });
  return (
    <main className="tela rola">
      <header className="topo">
        <h1>Ir para</h1>
        <div className="campos">
          <CampoLugar rotulo="Saindo de onde?" valor={de} icone={<IconCurrentLocation size={20} aria-hidden />} aoEscolher={(p) => mudar({ de: p, todosPontos: false, entrada: undefined })} podeEu pedirLocal={pedir} salvos={lugares} />
          <CampoLugar rotulo="Para onde você vai?" valor={para} icone={<IconMapPin size={20} className="ambar" aria-hidden />} foco={buscar && !para} aoEscolher={(p) => mudar({ para: p, entrada: undefined })} podeEu={false} pedirLocal={pedir} salvos={lugares} />
          <button className="inverter" onClick={() => mudar({ de: para, para: de, todosPontos: false, entrada: undefined })} aria-label="Inverter origem e destino"><IconArrowsSort size={20} aria-hidden /></button>
        </div>
        <div className="quando">
          <button aria-pressed={!quando} onClick={() => mudar({ quando: "" })}>Sair agora</button>
          <label className={quando ? "marcado" : ""}><span>{quando ? "" : "Horário"}</span><input type="datetime-local" aria-label="Horário de saída" value={quando} onChange={(e) => mudar({ quando: e.target.value })} /></label>
          <label className="tipo-rota marcado"><span aria-hidden>{TIPOS[modo]}</span><IconChevronDown size={16} aria-hidden />
            <select aria-label="Tipo de trajeto" value={modo} onChange={(e) => mudar({ modo: e.target.value as Modo })}>{(Object.keys(TIPOS) as Modo[]).map((m) => <option key={m} value={m}>{TIPOS[m]}</option>)}</select></label>
        </div>
      </header>
      <section className="corpo">
        {usaEu && !local.coord && (local.fase === "buscando" ? <Aviso texto="Achando sua localização…" /> : (
          <Aviso texto={local.erro ?? "Preciso da sua localização."}><button className="botao ambar" onClick={pedir}><IconCurrentLocation size={18} aria-hidden />Usar minha localização</button></Aviso>))}
        {foraDeSP && <Aviso texto="Você está fora da Grande São Paulo. Digite o endereço de saída." />}
        {trajetos.sugestao && !!r.dados?.rotas.length && <p className="dica-salvar">Escolha a rota de {trajetos.sugestao.sentido === "ida" ? "ida" : "volta"} de <strong>{trajetos.sugestao.nome}</strong>. <button onClick={() => trajetos.setSugestao(null)}>Cancelar</button></p>}
        {!para && <LugaresSalvos lugares={lugares} ir={verRotas} />}
        {saida && a && b && <p className="dica-salvar">{todosPontos ? "Todos os pontos."
          : r.dados?.foraDoPonto ? <>Sem rota agora pelo seu ponto em <strong>{saida.nome}</strong>. Estas saem de outros.</>
          : <><strong>{saida.nome}</strong>, ponto {saida.pontos!.map((p) => p.nome).join(" ou ")}.</>} {!r.dados?.foraDoPonto && <button onClick={() => mudar({ todosPontos: !todosPontos })}>{todosPontos ? "Usar só o meu ponto" : "Ver todos os pontos"}</button>}</p>}
        {(r.dados?.entradas?.length ?? 0) > 1 && <label className="entrada"><span>{chega ? "Entrada" : "Saída"}</span>
          <select value={entrada ?? ""} onChange={(e) => mudar({ entrada: e.target.value === "" ? undefined : Number(e.target.value) })}><option value="">A melhor de cada rota</option>{r.dados!.entradas!.map((x, i, todas) => <option key={i} value={i}>{x.nome || `Entrada ${i + 1}`}{todas.slice(0, i).some((y) => y.nome === x.nome) ? ` (${todas.slice(0, i + 1).filter((y) => y.nome === x.nome).length})` : ""}</option>)}</select></label>}
        {r.carregando && <Esperando n={4} />}
        {r.erro && <Aviso texto={r.erro} repetir={r.repetir} />}
        {r.dados && !r.dados.rotas.length && <Aviso texto={modo ? "Nenhuma rota só de ônibus para esse horário." : "Não achei rota para esse horário. Tente sair em outro horário."}>{modo && <button className="botao claro" onClick={() => mudar({ modo: "" })}>Ver com trem e metrô</button>}</Aviso>}
        {r.dados?.rotas.map((x, i) => (
          <button className="cartao" key={`${x.inicio}${i}`} onClick={() => irPara(`ir/${i}`)}>
            <span className="cabeca"><span className="tempo">{x.minutos < 60 ? <>{x.minutos} <small>min</small></> : duracao(x.minutos)}</span><span className="sub">chega às {hora(x.fim)}</span></span>
            <Faixa rota={x} />
            {x.trechos.filter((t) => t.outras?.length).map((t) => <span className="sub outras" key={t.inicio}>No lugar do <strong>{numeroCurto(t.linha ?? "")}</strong>: {listaOu(t.outras!)}</span>)}
            {x.entrada && <span className="sub outras">{chega ? "Entre" : "Saia"} <strong>{pelaEntrada(x.entrada)}</strong></span>}
            <span className="pe"><strong>{textoSaida(x.inicio, agora)}</strong><span className="sub">{x.trocas === 0 ? "Sem troca" : x.trocas === 1 ? "1 troca" : `${x.trocas} trocas`}, {textoDistancia(x.metrosAPe)} a pé</span></span>
            <span className="sub"><AoVivo sim={!!x.aoVivo} />{!!x.proximas?.length && `, também às ${x.proximas.map(hora).join(", ")}`}</span>
          </button>))}
        {r.dados?.aPe && r.dados.aPe.minutos <= 45 && <p className="a-pe"><IconWalk size={20} aria-hidden />A pé inteiro: {r.dados.aPe.minutos} min, {textoDistancia(r.dados.aPe.metrosAPe)}</p>}
        <Fontes />
      </section>
    </main>
  );
}
