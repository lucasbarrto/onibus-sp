import { IconArrowsExchange, IconBus, IconSearch, IconTrash, IconWheelchair } from "@tabler/icons-react";
import { useEffect, useMemo, useState } from "react";
import { corDaPlaca, decodificar, hora, numeroCurto } from "../core/apresentar";
import { buscarLinhas } from "../core/linhas";
import type { Itinerario, LinhaCatalogo, Veiculo } from "../core/tipos";
import type { Etapa } from "../core/viagem";
import { irPara, useDados, useRecentes } from "../dados";
import { AoVivo, Aviso, Esperando, Fontes, Mapa, Placa, Voltar } from "../partes/comuns";

let catalogo: Promise<LinhaCatalogo[]> | null = null;
/** A lista de linhas só baixa quando alguém abre esta parte do app. */
function useCatalogo() {
  const [lista, setLista] = useState<LinhaCatalogo[] | null>(null);
  const [erro, setErro] = useState(false);
  const carregar = () => {
    setErro(false);
    catalogo ??= import("../dados/linhas.json").then((m) => m.default);
    catalogo.then(setLista, () => { catalogo = null; setErro(true); });
  };
  useEffect(carregar, []);
  return { lista, erro, carregar };
}

const Item = ({ l }: { l: LinhaCatalogo }) => (
  <a className="item" href={`#/linha/${l.id}`}><Placa linha={l.id} cor={l.cor} /><span className="meio"><strong>{l.nome}</strong></span></a>
);

export function Linhas({ texto, setTexto }: { texto: string; setTexto: (t: string) => void }) {
  const { lista, erro, carregar } = useCatalogo();
  const recentes = useRecentes<string>("linhas", (id) => id);
  const achadas = useMemo(() => (lista ? buscarLinhas(lista, texto) : []), [lista, texto]);
  const vistas = recentes.itens.flatMap((id) => lista?.find((l) => l.id === id) ?? []);
  return (
    <main className="tela rola">
      <header className="topo">
        <h1>Linhas</h1>
        <div className="campos"><div className="campo"><label><IconSearch size={20} aria-hidden /><input type="search" value={texto} onChange={(e) => setTexto(e.target.value)} placeholder="Número ou destino" aria-label="Buscar linha por número ou destino" autoComplete="off" /></label></div></div>
      </header>
      <section className="corpo lista-corpo">
        {erro && <Aviso texto="Não consegui carregar a lista de linhas." repetir={carregar} />}
        {!lista && !erro && <Esperando />}
        {lista && !texto.trim() && vistas.length > 0 && <><h2>Vistas há pouco</h2><div className="lista">{vistas.map((l) => <Item key={l.id} l={l} />)}</div><button className="limpar" onClick={recentes.limpar}><IconTrash size={20} aria-hidden />Limpar histórico</button></>}
        {lista && texto.trim() && !achadas.length && <Aviso texto="Nenhuma linha da SPTrans com esse número ou nome." />}
        <div className="lista">{achadas.map((l) => <Item key={l.id} l={l} />)}</div>
        <Fontes />
      </section>
    </main>
  );
}

/** `pedido` pode ser a posição do sentido ("0", "1") ou o sentido da SPTrans ("s1", "s2"). */
export function DetalheLinha({ id, pedido, iniciar }: { id: string; pedido?: string; iniciar: (e: Etapa[]) => void }) {
  const { lista, erro: erroLista, carregar } = useCatalogo();
  const linha = lista?.find((l) => l.id === id);
  const recentes = useRecentes<string>("linhas", (x) => x);
  useEffect(() => { if (linha) recentes.guardar(linha.id); }, [linha?.id]);

  const sptrans = pedido?.startsWith("s") ? Number(pedido.slice(1)) : null;
  const posicao = pedido && !sptrans ? Number(pedido) || 0 : 0;
  const total = linha?.sentidos.length ?? 1;
  const r = useDados<Itinerario>(linha ? `linha?linha=${id}&sentido=${posicao}` : null);
  // Veio de um ponto ou de uma rota: se o sentido carregado for o contrário, troca.
  const trocado = !!(sptrans && r.dados && r.dados.sentidoSptrans !== sptrans && total > 1);
  useEffect(() => { if (trocado) irPara(`linha/${id}/1`, true); }, [trocado, id]);
  const it = trocado ? null : r.dados;

  const vivo = useDados<{ hora: string; veiculos: Veiculo[] }>(it ? `aovivo?linha=${id}&sentido=${it.sentidoSptrans}` : null, 15000);
  const cor = corDaPlaca(linha?.cor);
  const coords = useMemo(() => (it ? decodificar(it.desenho.pontos, it.desenho.precisao) : []), [it]);
  const tracos = useMemo(() => [{ coords, cor }], [coords, cor]);
  const pontos = useMemo(() => it?.pontos.map((p) => ({ id: p.id, lat: p.lat, lon: p.lon, pequeno: true })), [it]);
  const veiculos = useMemo(() => vivo.dados?.veiculos.map((v) => ({ id: v.prefixo, lat: v.lat, lon: v.lon, rotulo: numeroCurto(id), cor })), [vivo.dados, id, cor]);
  const [escolhendo, setEscolhendo] = useState(false);
  const descerEm = (i: number) => {
    if (!it) return;
    iniciar([{ linha: id, destino: it.destino, cor: linha?.cor, pontos: it.pontos.slice(0, i + 1), desenho: it.desenho }]);
    irPara("viagem");
  };
  const n = vivo.dados?.veiculos.length ?? 0;
  const acessiveis = vivo.dados?.veiculos.filter((v) => v.acessivel).length ?? 0;

  return (
    <main className="tela com-mapa">
      <div className="area-mapa"><Mapa enquadrar={coords} tracos={tracos} pontos={pontos} veiculos={veiculos} zoom={11} folga={{ top: 60, bottom: 50 }} /><Voltar para="linhas" /></div>
      <section className="folha">
        {lista && !linha && <Aviso texto="Não achei essa linha na lista da SPTrans." />}
        {erroLista && <Aviso texto="Não consegui carregar a lista de linhas." repetir={carregar} />}
        {linha && <div className="cabeca-linha"><Placa linha={id} cor={linha.cor} larga /><div className="meio"><p className="sub">Sentido</p><h1>{it?.destino ?? linha.nome}</h1></div>
          {total > 1 && <button className="redondo borda" onClick={() => irPara(`linha/${id}/${posicao ? 0 : 1}`, true)} aria-label="Ver o outro sentido"><IconArrowsExchange size={22} aria-hidden /></button>}</div>}
        {linha && !it && !r.erro && <Esperando />}
        {r.erro && !it && <Aviso texto={r.erro} repetir={r.repetir} />}
        {it && <>
          <p className="resumo-vivo">{vivo.dados ? n ? <><span className="luz" />{n === 1 ? "1 ônibus na rua agora" : `${n} ônibus na rua agora`}{acessiveis > 0 && <span className="sub"><IconWheelchair size={17} aria-hidden />{acessiveis === n ? (n === 1 ? "acessível" : "todos acessíveis") : `${acessiveis} acessíveis`}</span>}</> : "Nenhum ônibus na rua neste sentido agora." : vivo.erro ?? "Procurando os ônibus…"}</p>
          {!escolhendo && <button className="botao ambar cheio entrei" onClick={() => setEscolhendo(true)}><IconBus size={21} aria-hidden />Entrei neste ônibus</button>}
          {escolhendo && <h2 className="pergunta" ref={(h) => h?.scrollIntoView({ block: "start" })}>Em que ponto você vai descer?</h2>}
          {escolhendo && <ol className="trajeto escolha" style={{ "--cor": cor } as React.CSSProperties}>{it.pontos.map((p, i) => i > 0 && <li key={`${p.id}${i}`}><button onClick={() => descerEm(i)}><strong>{p.nome}</strong>{p.referencia && <span className="sub">{p.referencia}</span>}</button></li>)}</ol>}
          {escolhendo && <button className="botao claro cheio" onClick={() => setEscolhendo(false)}>Cancelar</button>}
          {!escolhendo && <>
          <h2>Próximas saídas do ponto inicial</h2>
          <p className="sub"><AoVivo sim={false} /></p>
          <div className="partidas">{it.partidas.slice(0, 12).map((p) => <span key={p}>{hora(p)}</span>)}</div>
          <h2>{it.pontos.length} pontos</h2>
          <ol className="trajeto" style={{ "--cor": cor } as React.CSSProperties}>{it.pontos.map((p, i) => <li key={`${p.id}${i}`}><strong>{p.nome}</strong>{p.referencia && <span className="sub">{p.referencia}</span>}</li>)}</ol>
          </>}
        </>}
        <Fontes />
      </section>
    </main>
  );
}
