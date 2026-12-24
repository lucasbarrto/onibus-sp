const BASE = "https://api.olhovivo.sptrans.com.br/v2.1";
let cookie: string | null = null;

export const temToken = () => !!process.env.SPTRANS_TOKEN;

async function entrar(): Promise<string> {
  const r = await fetch(`${BASE}/Login/Autenticar?token=${encodeURIComponent(process.env.SPTRANS_TOKEN!)}`, {
    method: "POST", headers: { "content-length": "0" }, signal: AbortSignal.timeout(6000),
  });
  const sessao = r.headers.getSetCookie().map((c) => c.split(";")[0]).join("; ");
  if (!r.ok || (await r.text()).trim() !== "true" || !sessao) throw new Error("Olho Vivo recusou o token");
  return sessao;
}

/** Consulta a Olho Vivo e refaz o login uma vez se a sessão tiver vencido. */
export async function olhoVivo<T>(caminho: string, params: Record<string, string>): Promise<T> {
  for (let tentativa = 0; ; tentativa++) {
    cookie ??= await entrar();
    const r = await fetch(`${BASE}${caminho}?${new URLSearchParams(params)}`, {
      headers: { cookie }, signal: AbortSignal.timeout(6000),
    });
    if (r.status === 401 && tentativa === 0) { cookie = null; continue; }
    if (!r.ok) throw new Error(`Olho Vivo ${caminho}: ${r.status}`);
    return r.json() as Promise<T>;
  }
}
