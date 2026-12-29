# Ônibus SP

PWA pessoal do Lucas para andar de ônibus, metrô e trem em São Paulo. O ônibus é o centro do app; metrô e trem
voltaram em 28/12/2026, a pedido do Lucas (em Ir para há duas opções, pedidas em 29/12/2026: "Só ônibus", que é o padrão, e "Ônibus, trem e metrô"; trem e metrô contam como uma coisa só).
Uso no celular, instalado na tela inicial. Visual moderno, bonito e fácil de entender de primeira.

## Telas da primeira versão
1. **Perto de mim**: mapa com os pontos próximos e o que está chegando em cada um.
2. **Ir para**: origem e destino, com ônibus, metrô, trem e trechos a pé. A ordem pesa a chegada e as trocas: cada troca a mais precisa poupar 10 min (`MIN_POR_TROCA`), ou 5 se for para metrô ou trem.
3. **Linhas**: itinerário, pontos, horários e ônibus ao vivo no mapa.

4. **Viagem** (`#/viagem`): depois de "Entrei no ônibus", segue o GPS e avisa a 2 pontos, a 1 ponto e na descida.
   Lógica em `src/core/viagem.ts` (sem DOM), GPS, som e tela acesa em `src/viagem.ts`. A posição não sai do aparelho.
   Trajetos salvos (Indo e Voltando) e os locais salvos (Casa, Trabalho e os que a pessoa criar, em Ir para) ficam no `localStorage`: `src/core/trajetos.ts`.
   Cada local pode ter até 3 pontos de saída: `/api/rotas?pontos=` busca a partir deles (`sairDoPonto`, que recusa o outro lado da rua), inclusive quando o GPS está a até 150 m do local.
   O trajeto é **do ponto, não da linha**: `/api/servem` acha as linhas que também param a até 400 m da descida.
   **Troca de ônibus** (pedido em 29/12/2026): a rota nunca prende a pessoa a uma linha. Cada trecho (`TrechoOnibus`) mostra onde sobe, onde desce e as placas de todas
   as linhas que servem, a partir da hora em que ela chega ao ponto. O Lucas recusou lista com destino e horários: minutos só a 10 min ou menos do ponto, e no máximo 3 linhas.
   No ônibus, a hora de chegar vem da previsão da SPTrans para o ônibus junto da pessoa (`src/core/troca.ts`) e as opções se refazem. Ao descer, o mapa vira para o segundo caminho.
   `/api/chegadas?em=` traz a tabela de daqui a tantos minutos: num ponto cheio, a normal só alcança meia hora.
   Limite da web: com a tela bloqueada ou em outro app, o GPS e os avisos param.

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
- **Conferido com dados reais:** o código do ponto é o mesmo nas duas fontes; o sentido GTFS 0/1 é 1/2 na Olho Vivo;
  `hr` e `t` usam o mesmo fuso; `sl` 1 vai para `lt0` e `sl` 2 vai para `lt1`.

- **Nome do ponto** (o Lucas pediu em 29/12/2026): o app mostra rua e número, nunca o nome da parada ("Rita F. Silva B/C", "MAC/USP"). O endereço vem da descrição
  do ponto (`nomeDoPonto`, em `src/core/transitous.ts`). Terminal e estação ficam com o nome. Medido em 21.250 pontos: 90% têm rua e número no nome e 4% só na descrição; o resto é terminal ou só a rua, sem número.
  `useNomesNovos` corrige uma vez o que já estava salvo no aparelho.
- **Ir para** abre com a lista fechada; só `#/ir/buscar` (barra da tela Perto) já abre a lista.
- **IBGE, CNEFE 2022** (número das casas, só a capital): `api/_dados/ruas.txt`, feito por `tools/gerar-ruas.py` a partir de
  `3550308_SAO_PAULO.zip` (ftp.ibge.gov.br, 177 MB, fora do Git). Busca em `src/core/ruas.ts`; o arquivo só vai para o servidor.
  Conferido com o OpenStreetMap em 19 endereços: 37 m de diferença na mediana.
- **Endereço com número** (`src/core/endereco.ts`): a busca do Transitous exige espaço depois da vírgula e troca de rua
  quando não conhece o número. Por isso o app separa rua e número, busca os dois e fica na rua digitada.
- **Lugares grandes** (parque, hospital, faculdade, shopping): `api/_dados/entradas.txt`, feito por `node tools/gerar-entradas.mjs` com o
  OpenStreetMap. A busca por nome (`src/core/lugares.ts`) mostra o lugar, nunca o ponto de ônibus com o mesmo nome (o Lucas pediu em 28/12/2026);
  estação e terminal ficam. O lugar leva um código (`area`), e `/api/rotas` compara até 3 entradas espalhadas e as mais perto de onde as melhores
  rotas param (até 7 buscas, uma de cada vez). "Portão 5" é portão do mapa; `~Rua X` no arquivo é entrada aproximada, só a rua que passa ali.
  Conferido com o Google Maps: Av. do Rio Bonito até o Ibirapuera, os dois mandam pegar o 5370 e descer no MAC/USP.

## Tempo das rotas (`src/core/rotas.ts`)
- A tabela sozinha erra. `/api/rotas` consulta a Olho Vivo no embarque e na descida e usa o ônibus que está vindo e o
  tempo que ele leva até lá (ou a mediana dos outros da linha). É assim que o trânsito de agora entra na conta.
- Sem previsão da SPTrans, vale a tabela, como "Horário previsto (estimado)". Metrô e trem não têm ao vivo.
- A tabela deixa o metrô lento demais (L3 a 24 km/h). `VELOCIDADE` corrige L1, L2 e L3; as outras linhas seguem a tabela.
  A L8 (15 km/h) e a L7 também parecem lentas, mas falta fonte para corrigir.
- A fonte só troca entre pontos quase vizinhos, a menos que a busca leve `useRoutedTransfers=true`. São até 3 buscas por rota, uma de cada vez: normal, até 1 troca,
  e até 1 troca com `transferTimeFactor=2` (traz as que andam pouco; `andarDeVerdade` desfaz o tempo dobrado). As extras param em 4 s.
- Linhas que passam no mesmo embarque e na mesma descida viram um cartão só (`outras`, em "No lugar do 6000").
- A tabela da fonte pode diferir da do Google: em 28/12/2026 faltava a N632-11 e a 637R tinha outros horários à noite.
- O Transitous responde 429 a várias buscas de rota ao mesmo tempo: em testes, uma de cada vez.

## Decisões
- Sem banco e sem login. Vercel em `gru1`. A branch `envio` não gera montagem (`vercel.json`): serve para enviar por partes.
- Antes do primeiro deploy: auditoria básica (`auditor-seguranca`) e OK do Lucas.
- Navegação por `#/tela`, para o botão Voltar do celular funcionar.
- O service worker (`public/sw.js`) guarda o app, nunca as respostas de `/api`: tempo velho engana.

## Visual (aprovado pelo Lucas)
Conceito: o letreiro do ônibus no bolso. Os minutos são o que mais aparece; o número da linha vem em placa discreta (o Lucas pediu menor em 28/12/2026).
Sem texto explicando o óbvio. Só ficam os que mudam o que a pessoa faz: estimado, erro e limite dos avisos.
- Paleta roxa (o Lucas pediu em 29/12/2026, no lugar do azul-asfalto): roxo `#4b2a8c` em topo, botões e pontos do mapa, com `#5f3da6` e `#7a58c2` por cima dele;
  texto `#231538`, texto secundário `#62566f`, fundo `#f5f2fb`, papel `#fefdff`. Ícones do app no mesmo roxo.
- Verde `#0b7338`: ônibus confirmado ao vivo; a menos de 5 min, os minutos ficam em fundo verde cheio.
- Confirmado com até 1 min aparece como "Já". Depois que passa, vira "Passou há 1 min" e "há 2 min", em cinza, e some.
  A SPTrans não informa a passagem: `src/core/passagens.ts` deduz quando o ônibus sai da lista, com o app aberto no ponto.
  Ele sai da lista antes de chegar (medido: a 420 e 640 m). Daí o app segue o ônibus pelo GPS da linha (`/api/aovivo`) e só diz "Passou"
  quando ele chega perto do ponto e se afasta. Sem GPS recente (2 min), estima pela hora de chegar. "Passou" e "Já" juntos são dois ônibus.
- Tocar num ponto afasta o mapa e mostra os ônibus confirmados que chegam em até 30 min, com linha e minutos.
  Horário estimado não tem posição, então não aparece no mapa.
- O app atualiza as chegadas a cada 10 s, ou a cada 4 s com "Ver os ônibus" ligado; o ônibus desliza no mapa até a posição nova.
  Medido em 29/12/2026: a posição muda a cada 20 s na mediana (até 44 s) e chega com uns 19 s de idade. Buscar mais rápido não melhora. A SPTrans adia a
  previsão quando o ônibus fica preso: o tempo pode ficar parado sem ser erro do app.
- Vermelho `#c0261c`: tempo sem confirmação, sempre com o texto "Horário previsto (estimado)".
- Âmbar `#ffb000` só para destino, aba ativa e ação principal.
- Placas com a cor da linha na SPTrans, escurecida por `corDaPlaca` até dar contraste 4,5.
- Uma fonte só: Archivo, estreita (`font-stretch: 78%`) nos números.

## Testar na tela
O navegador embutido do app do Claude não registra service worker e desenha o mapa devagar. Para isso, usar Edge ou Chrome.
