import { IconShare2, IconX } from "@tabler/icons-react";
import { useEffect, useState } from "react";

interface EventoInstalar extends Event { prompt(): Promise<unknown> }
let guardado: EventoInstalar | null = null;
// O Android avisa cedo, às vezes antes da tela montar.
addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); guardado = e as EventoInstalar; dispatchEvent(new Event("pode-instalar")); });

const instalado = () => matchMedia("(display-mode: standalone)").matches || "standalone" in navigator && navigator.standalone === true;
const ehIphone = () => /iPhone|iPad/.test(navigator.userAgent);

export function Instalar() {
  const [evento, setEvento] = useState(guardado);
  const [fechado, setFechado] = useState(() => { try { return localStorage.getItem("instalar") === "nao"; } catch { return false; } });
  useEffect(() => { const f = () => setEvento(guardado); addEventListener("pode-instalar", f); return () => removeEventListener("pode-instalar", f); }, []);
  if (fechado || instalado() || (!evento && !ehIphone())) return null;
  const fechar = () => { setFechado(true); try { localStorage.setItem("instalar", "nao"); } catch { /* sem armazenamento */ } };
  return (
    <div className="instalar">
      <img src="/icone-192.png" alt="" width={44} height={44} />
      <div className="meio"><strong>Tenha na tela inicial</strong>
        {evento ? <button className="botao ambar" onClick={() => { void evento.prompt(); guardado = null; fechar(); }}>Instalar</button>
          : <span className="sub">Toque em <IconShare2 size={15} aria-label="Compartilhar" /> Compartilhar e depois em Adicionar à Tela de Início.</span>}
      </div>
      <button className="fechar" onClick={fechar} aria-label="Fechar"><IconX size={20} aria-hidden /></button>
    </div>
  );
}
