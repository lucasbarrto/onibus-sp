import { IconBookmark, IconBus, IconCheck, IconPlus } from "@tabler/icons-react";
import { useMemo, useState } from "react";
import { agruparChegadas, corDaPlaca, decodificar, minutosAPe, nomeLegivel, numeroCurto, onibusNoMapa, quadroDosOnibus, tempoCurto, textoDistancia } from "../core/apresentar";
import { distancia } from "../core/geo";
import { etapasCom, outro, separarChegadas, type Caminho, type Sentido, type Trajeto } from "../core/trajetos";
import type { Coord, LinhaServe } from "../core/tipos";
import type { Etapa } from "../core/viagem";
import { coordTexto, irPara, useDados } from "../dados";
import { useChegadas } from "../passagens";
import { Aviso, Esperando, Fontes, LinhaChegada, LinhaPassou, Mapa, Placa, Voltar } from "../partes/comuns";
import type { ControleTrajetos } from "../trajetos";

const TEXTO = { ida: "Indo", volta: "Voltando" } as const;

/** Botões da tela inicial. `escolher` abre a busca de rota para o sentido que falta. */
export function MeusTrajetos({ lista, escolher }: { lista: Trajeto[]; escolher: (t: Trajeto, s: Sentido) => void }) {
  if (!lista.length) return null;
  return (
    <div className="meus">{lista.map((t) => (
      <div className="meu" key={t.id}><strong>{t.nome}</strong>
        {(["ida", "volta"] as const).map((s) => t[s]
          ? <button key={s} className="botao ambar" onClick={() => irPara(`trajeto/${t.id}/${s}`)}>{TEXTO[s]}</button>
          : <button key={s} className="botao claro" onClick={() => escolher(t, s)} aria-label={`Escolher a rota: ${TEXTO[s]}, ${t.nome}`}><IconPlus size={17} aria-hidden />{TEXTO[s]}</button>)}
      </div>))}</div>
  );
}

export function SalvarTrajeto({ caminho, c, escolherOutro }: { caminho: Caminho; c: ControleTrajetos; escolherOutro: (t: Pick<Trajeto, "nome">, s: Sentido) => void }) {
  const [aberto, setAberto] = useState(!!c.sugestao);
  const [nome, setNome] = useState(c.sugestao?.nome ?? "");
  const [sentido, setSentido] = useState<Sentido>(c.sugestao?.sentido ?? "ida");
  const [salvo, setSalvo] = useState<{ nome: string; sentido: Sentido } | null>(null);
  const [erro, setErro] = useState("");
  if (salvo) {
    const falta = !c.lista.find((t) => t.nome.toLowerCase() === salvo.nome.toLowerCase())?.[outro(salvo.sentido)];
    return <div className="salvar" role="status"><p><IconCheck size={19} aria-hidden /> <strong>{salvo.nome}, {TEXTO[salvo.sentido].toLowerCase()}</strong> está na tela inicial.</p>
      {falta && <button className="botao ambar cheio" onClick={() => escolherOutro(salvo, outro(salvo.sentido))}>Escolher a rota {salvo.sentido === "ida" ? "de volta" : "de ida"}</button>}</div>;
  }
  if (!aberto) return <button className="botao claro cheio" onClick={() => setAberto(true)}><IconBookmark size={20} aria-hidden />Salvar este trajeto pelo ponto</button>;
  const nomes = [...new Set([...c.lista.map((t) => t.nome), "Trabalho", "Faculdade"])].slice(0, 5);
  const salvar = () => {
    if (!nome.trim()) return setErro("Dê um nome ao trajeto.");
    if (!c.salvar(nome, sentido, caminho)) return setErro("Não consegui salvar neste aparelho. O espaço pode estar cheio ou bloqueado.");
    c.setSugestao(null); setSalvo({ nome: nome.trim(), sentido });
  };
  return (
    <form className="salvar" onSubmit={(e) => { e.preventDefault(); salvar(); }}>
      <label htmlFor="nome-trajeto"><strong>Nome do trajeto</strong></label>
      <input id="nome-trajeto" value={nome} maxLength={30} placeholder="Trabalho" autoComplete="off" onChange={(e) => { setNome(e.target.value); setErro(""); }} />
      <div className="fichas">{nomes.map((n) => <button type="button" key={n} aria-pressed={n === nome} onClick={() => { setNome(n); setErro(""); }}>{n}</button>)}</div>
      <div className="fichas dupla" role="group" aria-label="Sentido">{(["ida", "volta"] as const).map((s) => <button type="button" key={s} aria-pressed={s === sentido} onClick={() => setSentido(s)}>{TEXTO[s]}</button>)}</div>
      {erro && <p className="erro-campo" role="alert">{erro}</p>}
      <button className="botao ambar cheio">Salvar</button>
    </form>
  );
}

export function TelaTrajeto({ trajeto, sentido, eu, c, iniciar, escolher }: {
  trajeto?: Trajeto; sentido: Sentido; eu: Coord | null; c: ControleTrajetos; iniciar: (e: Etapa[]) => void; escolher: (t: Trajeto, s: Sentido) => void;
}) {
  const caminho = trajeto?.[sentido], etapa = caminho?.etapas[0], ponto = etapa?.pontos[0];
  const r = useChegadas(ponto);
  const fim = etapa?.pontos.at(-1);
  // O trajeto é do ponto, não de uma linha: vale qualquer uma que também pare perto da descida.
  const s = useDados<{ linhas: LinhaServe[] }>(ponto && fim ? `servem?ponto=${ponto.id}&para=${coordTexto(fim)}` : null);
  const linhas = s.dados?.linhas;
  const [entrando, setEntrando] = useState(false);
  const { servem: minha, outras } = useMemo(() => separarChegadas(r.chegadas ?? [], etapa?.linha ?? "", linhas), [r.chegadas, etapa, linhas]);
  const meus = agruparChegadas(minha), demais = agruparChegadas(outras);
  const cor = corDaPlaca(etapa?.cor);
  const veiculos = useMemo(() => onibusNoMapa(minha).map((o) => ({ ...o, tempo: tempoCurto(o.minutos) })), [minha]);
  const tracos = useMemo(() => (caminho?.etapas ?? []).map((e) => ({ coords: decodificar(e.desenho.pontos, e.desenho.precisao), cor: corDaPlaca(e.cor) })), [caminho]);
  const pontos = useMemo(() => (ponto ? [{ id: ponto.id, lat: ponto.lat, lon: ponto.lon, ativo: true }] : []), [ponto]);
  // Enquadra uma vez, quando os primeiros dados chegam; depois o mapa é da pessoa.
  const chegou = !!r.dados;
  const quadro = useMemo(() => (ponto ? quadroDosOnibus(ponto, onibusNoMapa(minha)) : undefined), [ponto, chegou]);
  if (!trajeto || !caminho || !etapa || !ponto) return <main className="tela rola"><section className="corpo vazio"><h1>Trajeto não encontrado</h1><Aviso texto="Ele pode ter sido apagado."><a className="botao ambar" href="#/perto">Voltar ao início</a></Aviso></section></main>;
  const salva = { linha: etapa.linha, destino: etapa.destino, sentido: 1 as const, cor: etapa.cor, pontos: etapa.pontos, desenho: etapa.desenho };
  const deOnibus = (linhas ?? []).filter((l) => !l.modo);
  const opcoes: LinhaServe[] = deOnibus.some((l) => l.linha === etapa.linha) ? deOnibus : [salva, ...deOnibus];
  const entrar = (l?: LinhaServe) => { iniciar(etapasCom(caminho, l)); irPara("viagem"); };
  const d = eu ? distancia(eu, ponto) : null, descida = etapa.pontos.at(-1)!;
  return (
    <main className="tela com-mapa">
      <div className="area-mapa"><Mapa enquadrar={quadro} tracos={tracos} pontos={pontos} veiculos={veiculos} eu={eu} destino={caminho.etapas.at(-1)!.pontos.at(-1)} folga={{ top: 70, bottom: 56 }} /><Voltar para="perto" /></div>
      <section className="folha">
        <div className="fichas dupla sentido" role="group" aria-label={trajeto.nome}>{(["ida", "volta"] as const).map((s) => <button key={s} aria-pressed={s === sentido} onClick={() => (trajeto[s] ? irPara(`trajeto/${trajeto.id}/${s}`, true) : escolher(trajeto, s))}>{trajeto[s] ? "" : "+ "}{TEXTO[s]}</button>)}</div>
        <p className="sub">{trajeto.nome}, {sentido === "ida" ? "indo" : "voltando"}</p>
        <h1>{etapa.modo ? "Embarque" : "Pegue"} em {ponto.nome}</h1>
        <p className="sub">{d === null ? ponto.referencia ?? "" : d < 1500 ? `A ${minutosAPe(d)} min a pé, ${textoDistancia(d)}` : `A ${textoDistancia(d)} de você`}</p>
        <h2>{etapa.modo ? "Próximos" : "Qualquer um destes serve"}</h2>
        {r.carregando && <Esperando n={1} />}
        {r.erro && !r.dados && <Aviso texto={r.erro} repetir={r.repetir} />}
        {r.erro && r.dados && <p className="sub alerta">Sem atualização agora. Os tempos podem estar velhos.</p>}
        <div className="lista meu-onibus">{r.passaram.filter((p) => p.linha === etapa.linha || linhas?.some((l) => l.linha === p.linha && l.sentido === p.sentido)).map((p) => <LinhaPassou key={`passou${p.id}`} p={p} agora={r.agora} />)}{meus.map((g) => <LinhaChegada key={`${g.linha}${g.sentido}`} g={g} aoTocar={() => irPara(`linha/${g.linha}/s${g.sentido}`)} />)}</div>
        {r.dados && !meus.length && <div className="item"><Placa linha={etapa.linha} cor={cor} /><span className="meio"><strong>{nomeLegivel(etapa.destino)}</strong><span className="sub">Nenhum previsto nas próximas horas</span></span></div>}
        {!etapa.modo && !entrando && <button className="botao ambar cheio entrei" onClick={() => (opcoes.length > 1 ? setEntrando(true) : entrar(opcoes[0]))}><IconBus size={21} aria-hidden />{opcoes.length > 1 ? "Entrei no ônibus" : `Entrei no ${numeroCurto(etapa.linha)}`}</button>}
        {entrando && <div className="salvar entrei"><strong>Em qual você entrou?</strong><div className="fichas">{opcoes.map((l) => <button key={`${l.linha}${l.sentido}`} onClick={() => entrar(l)} aria-label={`Entrei no ${numeroCurto(l.linha)}`}><Placa linha={l.linha} cor={l.cor} /></button>)}</div><button className="botao claro" onClick={() => setEntrando(false)}>Cancelar</button></div>}
        <p className="sub">Descer em {descida.nome} ou perto dali.{caminho.etapas.slice(1).map((e) => ` Depois, pegar o ${numeroCurto(e.linha)} em ${e.pontos[0]!.nome}.`)}</p>
        {demais.length > 0 && <><h2>{etapa.modo ? "Outros nesta estação" : "Outros ônibus neste ponto"}</h2><div className="lista">{demais.map((g) => <LinhaChegada key={`${g.linha}${g.sentido}`} g={g} aoTocar={() => irPara(`linha/${g.linha}/s${g.sentido}`)} />)}</div></>}
        <div className="acoes-trajeto">
          <button className="botao claro" onClick={() => escolher(trajeto, sentido)}>Trocar a rota</button>
          <button className="botao claro" onClick={() => { if (confirm(`Apagar o trajeto ${trajeto.nome}, ida e volta?`)) { c.apagar(trajeto.id); irPara("perto", true); } }}>Apagar</button>
        </div>
        <Fontes />
      </section>
    </main>
  );
}
