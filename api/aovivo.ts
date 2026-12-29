import { acharCodigoLinha, paraVeiculos, type OVLinha, type OVVeiculo } from "../src/core/olhovivo.js";
import { ErroHttp, LINHA, lerTexto, rota } from "./_lib/http.js";
import { olhoVivo, temToken } from "./_lib/olhovivo.js";

// O código de uma linha na SPTrans não muda: guardar poupa uma consulta por atualização.
const codigos = new Map<string, number>();

/** Posição dos ônibus de uma linha agora. `sentido` é o da SPTrans (1 ou 2). */
export const GET = rota(3, async (q) => {
  const linha = lerTexto(q.get("linha"), LINHA, "linha");
  const sentido = Number(lerTexto(q.get("sentido"), /^[12]$/, "sentido"));
  if (!temToken()) throw new ErroHttp(503, "Ônibus ao vivo ainda não configurado.");
  const chave = `${linha}|${sentido}`;
  const codigo = codigos.get(chave) ?? acharCodigoLinha(await olhoVivo<OVLinha[]>("/Linha/Buscar", { termosBusca: linha.slice(0, 4) }), linha, sentido);
  if (codigo === null) throw new ErroHttp(404, "A SPTrans não achou essa linha.");
  codigos.set(chave, codigo);
  const r = await olhoVivo<{ hr: string; vs: OVVeiculo[] | null }>("/Posicao/Linha", { codigoLinha: String(codigo) });
  return { hora: r.hr, veiculos: paraVeiculos(r.vs ?? []) };
});
