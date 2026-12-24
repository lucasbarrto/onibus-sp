import "@fontsource-variable/archivo/wdth.css";
import { IconBus, IconMapPin, IconRoute } from "@tabler/icons-react";
import { useState } from "react";
import { createRoot } from "react-dom/client";
import { useLocalizacao, useTela } from "./dados";
import "./estilo.css";
import { IrPara, type Viagem } from "./telas/IrPara";
import { DetalheLinha, Linhas } from "./telas/Linhas";
import { Perto } from "./telas/Perto";

function App() {
  const [tela, a, b] = useTela();
  const { local, pedir } = useLocalizacao();
  // Ficam aqui para não se perderem ao trocar de aba.
  const [viagem, setViagem] = useState<Viagem>({ de: "eu", para: null, quando: "" });
  const [busca, setBusca] = useState("");
  const aba = tela === "ir" ? "ir" : tela === "linhas" || tela === "linha" ? "linhas" : "perto";
  return <>
    {tela === "linha" && a ? <DetalheLinha key={`${a}/${b}`} id={a} pedido={b} />
      : aba === "ir" ? <IrPara local={local} pedir={pedir} viagem={viagem} setViagem={setViagem} aberta={a ? Number(a) : null} />
      : aba === "linhas" ? <Linhas texto={busca} setTexto={setBusca} />
      : <Perto local={local} pedir={pedir} />}
    <nav className="abas" aria-label="Principal">
      {([["perto", "Perto", IconMapPin], ["ir", "Ir para", IconRoute], ["linhas", "Linhas", IconBus]] as const).map(([id, nome, Icone]) => (
        <a key={id} href={`#/${id}`} aria-current={aba === id ? "page" : undefined}><Icone size={24} aria-hidden />{nome}</a>))}
    </nav>
  </>;
}

createRoot(document.getElementById("root")!).render(<App />);
if (import.meta.env.PROD && "serviceWorker" in navigator) addEventListener("load", () => { navigator.serviceWorker.register("/sw.js").catch(() => {}); });
