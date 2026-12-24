# Ônibus SP

PWA pessoal do Lucas para andar de ônibus em São Paulo. **Só ônibus**: nada de metrô ou trem.
Uso no celular, instalado na tela inicial. Visual moderno, bonito e fácil de entender de primeira.

## Telas da primeira versão
1. **Perto de mim**: mapa com os pontos próximos e o que está chegando em cada um.
2. **Ir para**: origem e destino, com opções de ônibus e trechos a pé.
3. **Linhas**: itinerário, pontos, horários e ônibus ao vivo no mapa.

## Comandos
- `npm run dev`: app e `/api` juntos (o `vite.config.ts` atende `/api` com os arquivos da Vercel).
- `npm run checar`: tipos, testes e build. Rodar antes de cada commit.
- `node tools/conferir-ao-vivo.mjs`: uma consulta real por endpoint.
- `npm run catalogo`: refaz `src/dados/linhas.json` (leva cerca de 1 minuto).

## Estrutura
- `src/core/`: lógica pura, sem DOM e sem rede. É o que os testes cobrem.
- `api/`: funções da Vercel; `api/_lib/` guarda validação, limite de uso e acesso às fontes.
- Em `api/` e `src/core/`, imports relativos terminam em `.js` (a Vercel roda como ESM).

## Fontes de dados
- **Transitous** (rotas, pontos, horários, endereços): gratuito, mantido por voluntários. Exige código aberto,
  uso não comercial, `User-Agent` com nome, versão e contato, link visível para https://transitous.org/sources/
  e crédito ao OpenStreetMap. Até 720 buscas de rota por dia. IDs têm o prefixo `br-sao-paulo_`.
- **Olho Vivo** (SPTrans, ao vivo): precisa de `SPTRANS_TOKEN` em `.env.local` e na Vercel. Nunca no navegador
  nem no Git. Login por POST devolve um cookie de sessão. Sem token, o app usa o horário previsto.
- **A confirmar quando houver token:** se o código do ponto do Transitous é o mesmo da Olho Vivo, se o sentido
  GTFS 0/1 corresponde a 1/2 e se `hr` e `t` usam o mesmo fuso (o exemplo da documentação mostra 3 h de diferença).

## Decisões
- Sem banco e sem login. Vercel em `gru1`.
- Antes do primeiro deploy: auditoria básica (`auditor-seguranca`) e OK do Lucas.
- Cores e fontes: a definir com o Lucas antes de construir as telas.
