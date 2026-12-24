import { useEffect, useRef, useState } from "react";
import { avancar, avisoDaViagem, comecar, proximaEtapa, type Etapa, type Viagem } from "./core/viagem";
import type { Coord } from "./core/tipos";

const CHAVE = "viagem", VALIDADE = 4 * 3600000;
function lerSalva(): Viagem | null {
  try {
    const v = JSON.parse(localStorage.getItem(CHAVE) ?? "null") as Viagem | null;
    return v?.etapas?.[v.atual]?.pontos?.length && Date.now() - v.inicio < VALIDADE ? v : null;
  } catch { return null; }
}

let audio: AudioContext | null = null;
// O navegador só libera som depois de um toque; por isso isto roda no botão de começar.
const liberarSom = () => { try { audio ??= new AudioContext(); void audio.resume(); } catch { audio = null; } };
function chamarAtencao(nivel: number) {
  try { navigator.vibrate?.(nivel === 1 ? [250, 120, 250] : [500, 150, 500, 150, 500]); } catch { /* sem vibração */ }
  if (audio?.state !== "running") return;
  for (let i = 0; i <= nivel; i++) {
    const t = audio.currentTime + i * 0.28, o = audio.createOscillator(), g = audio.createGain();
    o.frequency.value = nivel === 1 ? 660 : 880;
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.4, t + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.22);
    o.connect(g).connect(audio.destination); o.start(t); o.stop(t + 0.24);
  }
}

/** Acompanha a viagem pelo GPS do aparelho. A posição não sai do celular. */
export function useViagem() {
  const [viagem, setViagem] = useState<Viagem | null>(lerSalva);
  const [eu, setEu] = useState<Coord | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [vez, setVez] = useState(0);
  const ref = useRef(viagem);
  const guardar = (v: Viagem | null) => {
    ref.current = v; setViagem(v);
    try { if (v) localStorage.setItem(CHAVE, JSON.stringify(v)); else localStorage.removeItem(CHAVE); } catch { /* sem armazenamento */ }
  };
  const ativa = !!viagem;

  useEffect(() => {
    if (!ativa) return;
    if (!navigator.geolocation) { setErro("Este navegador não informa a localização."); return; }
    const id = navigator.geolocation.watchPosition((p) => {
      const c = { lat: p.coords.latitude, lon: p.coords.longitude }, antes = ref.current;
      setEu(c); setErro(p.coords.accuracy > 100 ? "GPS fraco agora. Os avisos podem atrasar." : null);
      if (!antes) return;
      const depois = avancar(antes, { ...c, precisao: p.coords.accuracy }, Date.now());
      if (depois === antes) return;
      const a = avisoDaViagem(depois);
      if (a && a.nivel > (avisoDaViagem(antes)?.nivel ?? 0)) chamarAtencao(a.nivel);
      guardar(depois);
    }, (e) => setErro(e.code === 1 ? "A localização está bloqueada. Sem ela não consigo avisar o seu ponto." : "Sem sinal de GPS. Os avisos podem atrasar."),
    { enableHighAccuracy: true, maximumAge: 1000, timeout: 20000 });
    return () => navigator.geolocation.clearWatch(id);
  }, [ativa, vez]);

  // Com a tela apagada o navegador para o GPS, então ela fica acesa durante a viagem.
  const [telaAcesa, setTelaAcesa] = useState(false);
  const abordo = viagem?.fase === "abordo";
  useEffect(() => {
    if (!abordo || !("wakeLock" in navigator)) return;
    let trava: WakeLockSentinel | null = null, fim = false;
    const pedir = async () => {
      if (document.hidden || fim) return;
      try {
        const t = await navigator.wakeLock.request("screen");
        if (fim) return void t.release();
        trava = t; setTelaAcesa(true);
        t.addEventListener("release", () => setTelaAcesa(false));
      } catch { setTelaAcesa(false); } // pouca bateria, por exemplo
    };
    void pedir();
    document.addEventListener("visibilitychange", pedir);
    return () => { fim = true; document.removeEventListener("visibilitychange", pedir); void trava?.release(); };
  }, [abordo]);

  return {
    viagem, eu, erro, telaAcesa,
    iniciar: (etapas: Etapa[]) => { liberarSom(); setErro(null); guardar(comecar(etapas, Date.now())); },
    seguir: () => { liberarSom(); if (ref.current) guardar(proximaEtapa(ref.current, Date.now())); },
    encerrar: () => { guardar(null); setEu(null); setErro(null); },
    tentarDeNovo: () => { setErro(null); setVez((x) => x + 1); },
  };
}
export type ControleViagem = ReturnType<typeof useViagem>;
