// Consulta os serviços de verdade, uma vez por rota: node tools/conferir-ao-vivo.mjs
import { createServer } from "vite";
const s = await createServer({ server: { middlewareMode: true }, appType: "custom", logLevel: "error" });
const ver = async (c) => {
  const t = Date.now(), { GET } = await s.ssrLoadModule(`/api/${c.split("?")[0]}.ts`);
  const r = await GET(new Request(`http://x/api/${c}`));
  console.log(`${r.status} ${Date.now() - t}ms /api/${c}\n   ${(await r.text()).slice(0, 330)}`);
};
const quando = process.argv[2] ? `&quando=${process.argv[2]}` : "";
await Promise.all([
  "pontos?perto=-23.5505,-46.6333", "chegadas?ponto=br-sao-paulo_800016601", "lugares?q=avenida+paulista+1000",
  `rotas?de=-23.5505,-46.6333&para=-23.5614,-46.6559${quando}`, "linha?linha=8000-10&sentido=0", "aovivo?linha=8000-10&sentido=1",
].map(ver));
await s.close();
