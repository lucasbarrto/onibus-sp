import react from "@vitejs/plugin-react";
import { defineConfig, loadEnv, type Plugin } from "vite";

/** No `npm run dev`, atende /api/* com os mesmos arquivos que a Vercel usa em produção. */
function apiLocal(): Plugin {
  return {
    name: "api-local",
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        const url = new URL(req.url ?? "/", "http://localhost");
        const nome = /^\/api\/([a-z]+)$/.exec(url.pathname)?.[1];
        if (!nome) return next();
        try {
          const modulo = await server.ssrLoadModule(`/api/${nome}.ts`);
          const resposta: Response = await modulo.GET(new Request(url));
          res.statusCode = resposta.status;
          resposta.headers.forEach((v, k) => res.setHeader(k, v));
          res.end(await resposta.text());
        } catch (e) {
          next(e);
        }
      });
    },
  };
}

export default defineConfig(({ mode }) => {
  // Sem token, não atribuir: process.env guardaria o texto "undefined".
  const token = loadEnv(mode, process.cwd(), "SPTRANS_").SPTRANS_TOKEN;
  if (token) process.env.SPTRANS_TOKEN = token;
  return { plugins: [react(), apiLocal()], worker: { format: "es" }, build: { chunkSizeWarningLimit: 1100 } };
});
