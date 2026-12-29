import type { Chegada, Trilho } from "./tipos.js";

/** Decodifica uma polyline para pares [lon, lat], prontos para o mapa. */
export function decodificar(texto: string, precisao: number): [number, number][] {
  const fator = 10 ** precisao, saida: [number, number][] = [];
  let i = 0, lat = 0, lon = 0;
  const proximo = () => {
    let n = 0, desloc = 0, b: number;
    do { b = texto.charCodeAt(i++) - 63; n += (b & 31) * 2 ** desloc; desloc += 5; } while (b >= 32 && i < texto.length);
    return n % 2 ? -(n + 1) / 2 : n / 2;
  };
  while (i < texto.length) { lat += proximo(); lon += proximo(); saida.push([lon / fator, lat / fator]); }
  return saida;
}

const canais = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
/** Contraste entre uma cor e o branco (WCAG). */
export function contrasteComBranco(hex: string): number {
  const [r, g, b] = canais(hex).map((v) => { const c = v / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });
  return 1.05 / (0.2126 * r! + 0.7152 * g! + 0.0722 * b! + 0.05);
}
/** Cor da placa: a da SPTrans, escurecida até o número branco ficar legível. */
export function corDaPlaca(cor?: string): string {
  let c = /^#[0-9a-f]{6}$/i.test(cor ?? "") ? cor! : "#4f4660";
  while (contrasteComBranco(c) < 4.5) c = `#${canais(c).map((v) => Math.floor(v * 0.94).toString(16).padStart(2, "0")).join("")}`;
  return c;
}

export interface GrupoChegadas { linha: string; destino: string; sentido: 1 | 2; cor?: string; aoVivo: boolean; modo?: Trilho; minutos: number[]; /** Quantos dos primeiros `minutos` são confirmados. */ certos: number }
/** Uma entrada por linha e sentido, com os próximos horários. */
export function agruparChegadas(chegadas: Chegada[], porLinha = 3): GrupoChegadas[] {
  const grupos = new Map<string, GrupoChegadas>();
  for (const c of chegadas) {
    const k = `${c.linha}|${c.sentido}`;
    const g = grupos.get(k) ?? { linha: c.linha, destino: nomeLegivel(c.destino), sentido: c.sentido, cor: c.cor, aoVivo: c.aoVivo, ...(c.modo ? { modo: c.modo } : {}), minutos: [], certos: 0 };
    if (g.minutos.length < porLinha) { g.minutos.push(c.minutos); if (c.aoVivo) g.certos++; }
    grupos.set(k, g);
  }
  return [...grupos.values()];
}

/** Verde para ônibus confirmado ao vivo, com destaque a menos de 5 min; vermelho para horário só estimado. */
export const situacao = (aoVivo: boolean, minutos: number): "estimado" | "certo" | "certo-perto" => (!aoVivo ? "estimado" : minutos < 5 ? "certo-perto" : "certo");

export interface OnibusNoMapa { id: string; lat: number; lon: number; rotulo: string; cor: string; minutos: number }
/** Ônibus confirmados que chegam ao ponto em até 30 min, com a posição de agora: só o próximo de cada linha. */
export function onibusNoMapa(chegadas: Chegada[]): OnibusNoMapa[] {
  const saida = new Map<string, OnibusNoMapa>(), linhas = new Set<string>();
  for (const c of [...chegadas].sort((a, b) => a.minutos - b.minutos)) {
    if (!c.aoVivo || !c.veiculo || c.minutos > 30 || saida.has(c.veiculo.prefixo) || linhas.has(`${c.linha}|${c.sentido}`)) continue;
    const { prefixo, lat, lon } = c.veiculo;
    if (!lat || !lon) continue;
    linhas.add(`${c.linha}|${c.sentido}`);
    saida.set(prefixo, { id: prefixo, lat, lon, rotulo: numeroCurto(c.linha), cor: corDaPlaca(c.cor), minutos: c.minutos });
  }
  return [...saida.values()];
}
/** O que o mapa precisa enquadrar: o ponto e os ônibus a até 20 min (ou os mais próximos, se só houver mais longe). */
export function quadroDosOnibus(ponto: { lat: number; lon: number }, onibus: OnibusNoMapa[]): [number, number][] {
  const perto = onibus.filter((o) => o.minutos <= 20);
  return [ponto, ...(perto.length ? perto : onibus.slice(0, 2))].map((c) => [c.lon, c.lat]);
}
export const tempoCurto = (min: number) => (min <= 1 ? "Já" : `${min} min`);

/** Primeiro ônibus ao vivo que dá para pegar, já contando a caminhada até o ponto. */
export function onibusQueDaTempo(chegadas: Chegada[], linha: string, sentido: number, caminhada: number): Chegada | undefined {
  return chegadas.filter((c) => c.aoVivo && c.linha === linha && c.sentido === sentido && c.minutos >= caminhada).sort((a, b) => a.minutos - b.minutos)[0];
}

/** "LGO. SÃO FRANCISCO" vira "Lgo. São Francisco". Nome que já tem minúsculas fica como está. */
export function nomeLegivel(s: string): string {
  if (s !== s.toUpperCase()) return s;
  return s.toLowerCase().replace(/(^|[\s./-])(\p{L})/gu, (_, a: string, b: string) => a + b.toUpperCase()).replace(/ (D[aeo]s?|E) /g, (m) => m.toLowerCase());
}

/** "8000-10" aparece como "8000"; atendimentos como "8000-21" ficam completos. "METRÔ L3" e "CPTM L09" viram "L3" e "L9". */
export const numeroCurto = (linha: string) => linha.replace(/^(?:METRÔ|CPTM)\s*L?0*(\d+)$/i, "L$1").replace(/-10$/, "");
/** "Metrô L3", "Trem L11". */
export const nomeDoTrilho = (linha: string, modo: Trilho) => `${modo === "metro" ? "Metrô" : "Trem"} ${numeroCurto(linha)}`;
export const textoDistancia = (m: number) => (m < 1000 ? `${Math.max(10, Math.round(m / 10) * 10)} m` : `${(m / 1000).toFixed(1).replace(".", ",")} km`);
/** Tempo a pé, a 75 m por minuto. */
export const minutosAPe = (m: number) => Math.max(1, Math.round(m / 75));
export const hora = (iso: string) => new Date(iso).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" });
export const duracao = (min: number) => (min < 60 ? `${min} min` : `${Math.floor(min / 60)}h${String(min % 60).padStart(2, "0")}`);
export function textoSaida(inicioIso: string, agora: number): string {
  const min = Math.floor((Date.parse(inicioIso) - agora) / 60000);
  if (min <= 0) return "Saia agora";
  return min < 60 ? `Saia em ${min} min` : `Saia às ${hora(inicioIso)}`;
}
