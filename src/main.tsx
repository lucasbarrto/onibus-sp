import "@fontsource-variable/archivo/wdth.css";
import { IconBus, IconMapPin, IconRoute } from "@tabler/icons-react";
import { useState } from "react";
import { createRoot } from "react-dom/client";
import { irPara, useLocalizacao, useTela } from "./dados";
import "./estilo.css";
import { IrPara, type Viagem } from "./telas/IrPara";
import { DetalheLinha, Linhas } from "./telas/Linhas";
import { Perto } from "./telas/Perto";
import { TelaTrajeto } from "./telas/Trajeto";
import { useLugares, useNomesNovos, useTrajetos } from "./trajetos";
import { TelaLugar } from "./telas/Lugares";
import { outro, type Sentido, type Trajeto } from "./core/trajetos";
import { BarraViagem, TelaViagem } from "./telas/Viagem";
import { useViagem } from "./viagem";

function App() {
  const [tela, a, b] = useTela();
  const { local, pedir } = useLocalizacao();
  // Ficam aqui para não se perderem ao trocar de aba.
  const [viagem, setViagem] = useState<Viagem>({ de: "eu", para: null, quando: "" });
  const [busca, setBusca] = useState("");
  const controle = useViagem();
  const comBarra = !!controle.viagem && tela !== "viagem";
  const trajetos = useTrajetos();
  const lugares = useLugares();
  useNomesNovos(trajetos, lugares);
  /** Abre as rotas já preenchidas, a partir de um atalho. */
  const verRotas = (v: Viagem) => { if (v.de === "eu" && !local.coord) pedir(); trajetos.setSugestao(null); setViagem({ modo: viagem.modo, ...v }); irPara("ir"); };
  /** Abre a busca de rota já preenchida: a mesma do sentido, ou a contrária invertida. */
  const escolher = (t: Pick<Trajeto, "nome">, s: Sentido) => {
    const x = trajetos.lista.find((y) => y.nome === t.nome), mesmo = x?.[s], contrario = x?.[outro(s)];
    setViagem({ de: mesmo?.de ?? contrario?.para ?? viagem.para, para: mesmo?.para ?? contrario?.de ?? viagem.de, quando: "", modo: viagem.modo });
    trajetos.setSugestao({ nome: t.nome, sentido: s });
    irPara("ir");
  };
  const aba = tela === "viagem" ? "" : tela === "ir" || tela === "lugar" ? "ir" : tela === "linhas" || tela === "linha" ? "linhas" : "perto";
  return <div className={comBarra ? "app com-barra" : "app"}>
    {tela === "viagem" ? <TelaViagem c={controle} />
      : tela === "trajeto" ? <TelaTrajeto key={`${a}/${b}`} trajeto={trajetos.lista.find((t) => t.id === a)} sentido={b === "volta" ? "volta" : "ida"} eu={local.coord} c={trajetos} iniciar={controle.iniciar} escolher={escolher} />
      : tela === "lugar" ? <TelaLugar key={a} id={a} c={lugares} local={local} pedir={pedir} />
      : tela === "linha" && a ? <DetalheLinha key={`${a}/${b}`} id={a} pedido={b} iniciar={controle.iniciar} />
      : aba === "ir" ? <IrPara local={local} pedir={pedir} viagem={viagem} setViagem={setViagem} aberta={a && a !== "buscar" ? Number(a) : null} buscar={a === "buscar"} iniciar={controle.iniciar} trajetos={trajetos} escolher={escolher} lugares={lugares.lista} verRotas={verRotas} />
      : aba === "linhas" ? <Linhas texto={busca} setTexto={setBusca} />
      : <Perto local={local} pedir={pedir} trajetos={trajetos.lista} escolher={escolher} />}
    {comBarra && <BarraViagem c={controle} />}
    <nav className="abas" aria-label="Principal">
      {([["perto", "Perto", IconMapPin], ["ir", "Ir para", IconRoute], ["linhas", "Linhas", IconBus]] as const).map(([id, nome, Icone]) => (
        <a key={id} href={`#/${id}`} aria-current={aba === id ? "page" : undefined}><Icone size={24} aria-hidden />{nome}</a>))}
    </nav>
  </div>;
}

createRoot(document.getElementById("root")!).render(<App />);
if (import.meta.env.PROD && "serviceWorker" in navigator) addEventListener("load", () => { navigator.serviceWorker.register("/sw.js").catch(() => {}); });
