import { IconArrowRight, IconBriefcase, IconCurrentLocation, IconHome, IconMapPin, IconPlus } from "@tabler/icons-react";
import { useState } from "react";
import type { MeusLugares, NomeLugar } from "../core/trajetos";
import type { Lugar } from "../core/tipos";
import { irPara, type EstadoLocal } from "../dados";
import { Aviso } from "../partes/comuns";
import type { ControleLugares } from "../trajetos";
import { CampoLugar, type Ponta, type Viagem } from "./IrPara";

export const ROTULO = { casa: "Casa", trabalho: "Trabalho" } as const;
export const ICONE = { casa: IconHome, trabalho: IconBriefcase } as const;
const NOMES = ["casa", "trabalho"] as const;

/** Atalhos da tela inicial: um toque abre as rotas de onde a pessoa está até Casa ou Trabalho. */
export function AtalhosLugares({ lugares, ir }: { lugares: MeusLugares; ir: (v: Viagem) => void }) {
  return (
    <div className="atalhos">{NOMES.map((n) => {
      const Icone = ICONE[n], l = lugares[n];
      return l
        ? <button key={n} className="botao claro" onClick={() => ir({ de: "eu", para: l, quando: "" })}><Icone size={20} aria-hidden />Ir para {ROTULO[n].toLowerCase()}</button>
        : <button key={n} className="botao claro" onClick={() => irPara(`lugar/${n}`)}><IconPlus size={18} aria-hidden />Salvar {ROTULO[n].toLowerCase()}</button>;
    })}</div>
  );
}

/** Em Ir para, antes de escolher o destino: os dois sentidos do dia a dia e os endereços guardados. */
export function LugaresSalvos({ lugares, ir }: { lugares: MeusLugares; ir: (v: Viagem) => void }) {
  const { casa, trabalho } = lugares;
  return (
    <div className="lista">
      {casa && trabalho && ([[casa, trabalho, "Casa", "Trabalho"], [trabalho, casa, "Trabalho", "Casa"]] as const).map(([de, para, a, b]) => (
        <button className="item" key={a} onClick={() => ir({ de, para, quando: "" })}><span className="meio"><strong className="de-para">{a}<IconArrowRight size={18} aria-label="para" />{b}</strong><span className="sub">Ver as rotas de agora</span></span></button>))}
      {NOMES.map((n) => { const Icone = ICONE[n], l = lugares[n]; return (
        <a className="item" key={n} href={`#/lugar/${n}`}><Icone size={24} aria-hidden /><span className="meio"><strong>{ROTULO[n]}</strong><span className="sub">{l ? l.nome : "Toque para salvar o endereço"}</span></span><span className="sub">{l ? "Mudar" : "Salvar"}</span></a>); })}
    </div>
  );
}

export function TelaLugar({ nome, c, local, pedir }: { nome: NomeLugar; c: ControleLugares; local: EstadoLocal; pedir: () => void }) {
  const salvo = c.lugares[nome];
  const [valor, setValor] = useState<Ponta>(salvo ?? null);
  const [erro, setErro] = useState("");
  const Icone = ICONE[nome];
  const lugar: Lugar | null = valor === "eu" ? local.coord && { nome: `${ROTULO[nome]} (local marcado)`, detalhe: "", lat: local.coord.lat, lon: local.coord.lon } : valor;
  const gravar = (l: Lugar | null) => { if (c.salvar(nome, l)) irPara("perto", true); else setErro("Não consegui salvar neste aparelho. O espaço pode estar cheio ou bloqueado."); };
  return (
    <main className="tela rola">
      <header className="topo">
        <h1>{ROTULO[nome]}</h1>
        <div className="campos"><CampoLugar rotulo="Rua e número" valor={valor} icone={<Icone size={20} className="ambar" aria-hidden />} foco={!salvo} aoEscolher={(p) => { setValor(p); setErro(""); }} podeEu pedirLocal={pedir} /></div>
      </header>
      <section className="corpo salvar-lugar">
        {valor === "eu" && !local.coord && <Aviso texto={local.erro ?? "Achando sua localização…"}>{local.erro && <button className="botao claro" onClick={pedir}><IconCurrentLocation size={18} aria-hidden />Tentar de novo</button>}</Aviso>}
        {valor && valor !== "eu" && <p className="escolhido"><IconMapPin size={20} aria-hidden /><span><strong>{valor.nome}</strong>{valor.detalhe && <span className="sub"> {valor.detalhe}</span>}</span></p>}
        {!valor && <p className="sub">Digite o endereço ou toque no campo para usar o lugar onde você está agora.</p>}
        {erro && <p className="erro-campo" role="alert">{erro}</p>}
        <button className="botao ambar cheio" disabled={!lugar} onClick={() => gravar(lugar)}>Salvar {ROTULO[nome].toLowerCase()}</button>
        {salvo && <button className="botao claro cheio" onClick={() => { if (confirm(`Apagar o endereço de ${ROTULO[nome].toLowerCase()}?`)) gravar(null); }}>Apagar</button>}
        <p className="sub">O endereço fica guardado só neste aparelho.</p>
      </section>
    </main>
  );
}
