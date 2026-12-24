// O Transitous pede nome, versão e contato em toda chamada, e menos de 720 buscas de rota por dia.
const AGENTE = "onibus-sp/0.1 (+https://github.com/lucasbarrto/onibus-sp)";

export async function transitous<T>(caminho: string, params: Record<string, string>): Promise<T> {
  const r = await fetch(`https://api.transitous.org/api/${caminho}?${new URLSearchParams(params)}`, {
    headers: { "user-agent": AGENTE }, signal: AbortSignal.timeout(9000),
  });
  if (!r.ok) throw new Error(`Transitous ${caminho}: ${r.status}`);
  return r.json() as Promise<T>;
}
