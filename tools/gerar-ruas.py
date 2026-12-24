"""Gera api/_dados/ruas.txt: onde fica cada número das ruas de São Paulo.

Fonte: IBGE, Cadastro Nacional de Endereços (CNEFE), Censo 2022, arquivo 3550308_SAO_PAULO.zip.
Uso: python tools/gerar-ruas.py caminho/3550308_SAO_PAULO.zip [resumo.pickle]
Só entram rua, número e localização. Nenhum complemento ou outro dado do cadastro.

Uma linha por rua (ruas de mesmo nome em lugares diferentes ficam separadas):
  TIPO|NOME|LOCALIDADE|TAMANHO|PONTOS
PONTOS usa a codificação de polyline com 5 valores por ponto, em diferença para o anterior:
  número, latitude x 1e5, longitude x 1e5, distrito (1 a 96) e 1 se há um buraco na numeração antes dele.
"""
import collections, csv, io, math, os, pickle, sys, zipfile

KX, KY = 101950, 111320  # metros por grau em São Paulo
ERRO = 35  # metros de erro aceitos ao calcular um número pelos vizinhos
BURACO = 120  # diferença entre números seguidos que já deixa a posição incerta


def ler(caminho):
    ruas = collections.defaultdict(lambda: collections.defaultdict(list))
    with zipfile.ZipFile(caminho) as z, z.open(next(n for n in z.namelist() if n.lower().endswith(".csv"))) as f:
        linhas = csv.reader(io.TextIOWrapper(f, encoding="utf8", errors="replace"), delimiter=";")
        c = {n: i for i, n in enumerate(next(linhas))}
        tipo, titulo, nome, num, lat, lon, dist, loc, qual = (c[k] for k in ("NOM_TIPO_SEGLOGR", "NOM_TITULO_SEGLOGR", "NOM_SEGLOGR", "NUM_ENDERECO", "LATITUDE", "LONGITUDE", "COD_DISTRITO", "DSC_LOCALIDADE", "NV_GEO_COORD"))
        for x in linhas:
            n = x[num]
            if not n.isdigit() or n == "0" or len(n) > 5 or not x[lat] or not x[nome] or x[qual] > "4":
                continue
            r = ruas[(x[tipo], f"{x[titulo]} {x[nome]}".strip())][int(n)]
            if len(r) < 9:
                r.append((x[qual], float(x[lat]), float(x[lon]), int(x[dist][-2:]), x[loc]))
    return {k: dict(v) for k, v in ruas.items()}


def grupos(numeros):
    """Separa ruas de mesmo nome: junta quadrados de 500 m vizinhos."""
    celulas = collections.defaultdict(list)
    for n, l in numeros.items():
        for p in l:
            celulas[(int(p[1] * KY // 500), int(p[2] * KX // 500))].append((n, p))
    while celulas:
        fila, itens = [next(iter(celulas))], []
        while fila:
            c = fila.pop()
            if c not in celulas:
                continue
            itens += celulas.pop(c)
            fila += [(c[0] + i, c[1] + j) for i in (-1, 0, 1) for j in (-1, 0, 1) if (c[0] + i, c[1] + j) in celulas]
        yield itens


mediana = lambda l: sorted(l)[len(l) // 2]
dist = lambda a, b: math.hypot((a[1] - b[1]) * KY, (a[2] - b[2]) * KX)


def pontos(itens):
    por_num = collections.defaultdict(list)
    for n, p in itens:
        por_num[n].append(p)
    l = []
    for n in sorted(por_num):
        melhor = min(p[0] for p in por_num[n])
        ps = [p for p in por_num[n] if p[0] == melhor]
        l.append((n, mediana([p[1] for p in ps]), mediana([p[2] for p in ps]), ps[0][3]))
    # Tira número fora de lugar: longe da mediana dos vizinhos.
    if len(l) >= 5:
        bons = []
        for i, p in enumerate(l):
            v = l[max(0, i - 3):i] + l[i + 1:i + 4]
            m = (0, mediana([q[1] for q in v]), mediana([q[2] for q in v]))
            vao = v[-1][0] - v[0][0]
            if dist(p, m) <= 120 + 1.2 * vao:
                bons.append(p)
        l = bons or l
    # Fica só com os pontos que não dá para calcular pelos vizinhos.
    fica, pilha = {0, len(l) - 1}, [(0, len(l) - 1)]
    for i in range(1, len(l)):
        if l[i][0] - l[i - 1][0] > BURACO:
            fica |= {i - 1, i}
    ordem = sorted(fica)
    pilha = list(zip(ordem, ordem[1:]))
    while pilha:
        a, b = pilha.pop()
        pior, onde = ERRO, None
        for i in range(a + 1, b):
            f = (l[i][0] - l[a][0]) / (l[b][0] - l[a][0])
            d = dist(l[i], (0, l[a][1] + f * (l[b][1] - l[a][1]), l[a][2] + f * (l[b][2] - l[a][2])))
            if d > pior:
                pior, onde = d, i
        if onde is not None:
            fica.add(onde)
            pilha += [(a, onde), (onde, b)]
    ordem = sorted(fica)
    return [(*l[i], int(i > 0 and l[i][0] - l[i - 1][0] > BURACO)) for i in ordem], len(l)


def codificar(l):
    saida, ant = [], [0] * 4
    for n, la, lo, d, buraco in l:
        v = [n, round(la * 1e5), round(lo * 1e5), d]
        for x in [a - b for a, b in zip(v, ant)] + [buraco]:
            x = ~(x << 1) if x < 0 else x << 1
            while x >= 32:
                saida.append(chr((32 | x & 31) + 63))
                x >>= 5
            saida.append(chr(x + 63))
        ant = v
    return "".join(saida)


def main():
    resumo = sys.argv[2] if len(sys.argv) > 2 else None
    if resumo and os.path.exists(resumo):
        with open(resumo, "rb") as f:
            ruas = pickle.load(f)
    else:
        ruas = ler(sys.argv[1])
        if resumo:
            with open(resumo, "wb") as f:
                pickle.dump(ruas, f, 4)
    linhas, total = [], 0
    for (tipo, nome), numeros in sorted(ruas.items()):
        for itens in grupos(numeros):
            ps, tamanho = pontos(itens)
            loc = collections.Counter(p[4] for _, p in itens).most_common(1)[0][0]
            linhas.append("|".join([tipo, nome.replace("|", " "), loc.replace("|", " "), str(tamanho), codificar(ps)]))
            total += len(ps)
    destino = os.path.join(os.path.dirname(__file__), "..", "api", "_dados", "ruas.txt")
    with open(destino, "w", encoding="utf8", newline="\n") as f:
        f.write("\n".join(linhas) + "\n")
    print(len(linhas), "ruas,", total, "pontos,", os.path.getsize(destino) // 1024, "KB")


if __name__ == "__main__":
    main()
