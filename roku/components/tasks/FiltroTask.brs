' ====================================================================
' The Original TV - FiltroTask (BrightScript)
' Filtros do On Demand: gênero, ano, idade, nota e ordem. Baixa uma vez o
' arquivo da categoria (roku/filtros-<categoria>.txt), guarda em listas
' simples e responde cada pedido com até 6 fileiras de 50 títulos.
' ====================================================================

sub init()
    m.top.functionName = "rodar"
end sub

sub rodar()
    base = LoadPreferences().urlFilmes
    if base = invalid then base = ""
    m.base = NormalizarEnderecoOriginal(base)
    m.categoria = ""
    porta = CreateObject("roMessagePort")
    m.top.observeField("pedido", porta)
    if m.top.pedido <> invalid then atender(m.top.pedido)
    while true
        msg = wait(0, porta)
        if type(msg) = "roSGNodeEvent" then atender(msg.getData())
    end while
end sub

sub carregar(categoria as String)
    baseAtual = LoadPreferences().urlFilmes
    if baseAtual = invalid then baseAtual = ""
    baseAtual = NormalizarEnderecoOriginal(baseAtual)
    if baseAtual <> m.base then
        m.base = baseAtual
        m.categoria = ""
    end if
    if categoria = m.categoria then return
    if m.base = "" then
        m.top.generos = []
        return
    end if
    m.categoria = categoria
    m.titulos = [] : m.anos = [] : m.capas = [] : m.gens = [] : m.idades = [] : m.notas = [] : m.pops = []
    ut = CreateObject("roUrlTransfer")
    ut.SetUrl(m.base + "roku/filtros-" + categoria + ".txt")
    ut.SetCertificatesFile("common:/certs/ca-bundle.crt")
    ut.AddHeader("User-Agent", "TheOriginalTV/3.0.3 (RokuOS)")
    texto = ut.GetToString()
    if texto = invalid then texto = ""
    generos = []
    for each linha in texto.Split(Chr(10))
        if Left(linha, 8) = "generos:" then
            for each g in Mid(linha, 9).Trim().Split(",")
                if g <> "" then generos.Push(g)
            end for
        else
            p = linha.Split(Chr(9))
            if p.Count() >= 7 and p[0] <> "" then
                m.titulos.Push(p[0])
                m.anos.Push(Val(p[1]))
                m.capas.Push(p[2])
                m.gens.Push("," + p[3] + ",")
                idade = -1
                if p[4] = "L" then
                    idade = 0
                else if p[4] <> "" then
                    idade = Val(p[4])
                end if
                m.idades.Push(idade)
                m.notas.Push(Val(p[5]))
                m.pops.Push(Val(p[6]))
            end if
        end if
    end for
    if m.titulos.Count() = 0 then m.categoria = ""
    m.generosNomes = generos
    m.top.generos = generos
end sub

' pedido: { id, categoria, genero (índice ou -1), anoDe, anoAte, idade (-1 = todas), nota, ordem }
sub atender(pedido as Object)
    if pedido = invalid or pedido.categoria = invalid then return
    carregar(pedido.categoria)
    if m.top.pedido <> invalid and m.top.pedido.id <> pedido.id then return

    if pedido.modo = "fileiras" then
        entregarFileiras(pedido.categoria)
        return
    end if
    if pedido.modo = "natal" then
        entregarNatal(pedido.id)
        return
    end if

    genero = ""
    if pedido.genero <> invalid and pedido.genero >= 0 then genero = "," + pedido.genero.ToStr() + ","
    achados = []
    for i = 0 to m.titulos.Count() - 1
        ok = true
        if genero <> "" and Instr(1, m.gens[i], genero) = 0 then ok = false
        if ok and pedido.anoDe > 0 and (m.anos[i] < pedido.anoDe or m.anos[i] > pedido.anoAte) then ok = false
        if ok and pedido.idade >= 0 and (m.idades[i] < 0 or m.idades[i] > pedido.idade) then ok = false
        if ok and pedido.nota > 0 and m.notas[i] < pedido.nota then ok = false
        if ok then
            chave = m.pops[i]
            if pedido.ordem = "melhores" then chave = m.notas[i]
            if pedido.ordem = "novos" then chave = m.anos[i]
            achados.Push({ i: i, k: chave, t: LCase(m.titulos[i]) })
        end if
    end for
    if pedido.ordem = "az" then
        achados.SortBy("t")
    else
        achados.SortBy("k", "r")
    end if

    capa = "https://image.tmdb.org/t/p/w185"
    capaGrande = "https://image.tmdb.org/t/p/w780"
    serie = (pedido.categoria <> "filmes")
    raiz = CreateObject("roSGNode", "ContentNode")
    linha = invalid
    limite = achados.Count()
    if limite > 300 then limite = 300
    for n = 0 to limite - 1
        if n mod 50 = 0 then
            linha = raiz.CreateChild("ContentNode")
            if n = 0 then
                linha.title = "Resultados · " + achados.Count().ToStr() + " títulos"
            else
                linha.title = "Mais resultados"
            end if
        end if
        i = achados[n].i
        no = linha.CreateChild("ContentNode")
        no.title = m.titulos[i]
        no.hdPosterUrl = capa + m.capas[i]
        ano = ""
        if m.anos[i] > 0 then ano = m.anos[i].ToStr()
        no.addFields({ itemType: "vod", rawItem: {
            title: m.titulos[i], letter: "", isSeries: serie, year: ano,
            poster: capa + m.capas[i], backdrop: capaGrande + m.capas[i]
        } })
    end for
    m.top.total = achados.Count()
    m.top.feito = pedido.id
    m.top.resultado = raiz
end sub


' Fileiras temáticas (lançamentos, melhores avaliados, clássicos, décadas) e uma por gênero.
sub entregarFileiras(categoria as String)
    if m.titulos = invalid or m.generosNomes = invalid then return
    saida = []
    atual = CreateObject("roDateTime").GetYear()

    ' Temáticas
    lanc = []
    melhores = []
    classicos = []
    anos90 = []
    anos2000 = []
    for i = 0 to m.titulos.Count() - 1
        ano = m.anos[i]
        if ano >= atual - 1 then lanc.Push({ i: i, k: m.pops[i] })
        if m.notas[i] >= 7.5 and m.pops[i] >= 3 then melhores.Push({ i: i, k: m.notas[i] })
        if ano > 0 and ano <= 1989 and m.notas[i] >= 7 then classicos.Push({ i: i, k: m.notas[i] })
        if ano >= 1990 and ano <= 1999 and m.notas[i] >= 6.5 then anos90.Push({ i: i, k: m.pops[i] })
        if ano >= 2000 and ano <= 2009 and m.notas[i] >= 6.5 then anos2000.Push({ i: i, k: m.pops[i] })
    end for
    juntarFila(saida, "Lançamentos", lanc)
    juntarFila(saida, "Mais bem avaliados", melhores)
    juntarFila(saida, "Clássicos", classicos)
    juntarFila(saida, "Anos 90", anos90)
    juntarFila(saida, "Anos 2000", anos2000)

    ' Gêneros: os mais cheios primeiro (só com 20 títulos ou mais).
    contagem = []
    for g = 0 to m.generosNomes.Count() - 1
        marca = "," + g.ToStr() + ","
        achados = []
        for i = 0 to m.titulos.Count() - 1
            if Instr(1, m.gens[i], marca) > 0 then achados.Push({ i: i, k: m.pops[i] })
        end for
        if achados.Count() >= 20 then contagem.Push({ g: g, n: achados.Count(), achados: achados })
    end for
    contagem.SortBy("n", "r")
    for each c in contagem
        juntarFila(saida, m.generosNomes[c.g], c.achados)
    end for

    m.top.fileirasCat = categoria
    m.top.fileiras = saida
end sub

' Ordena por k (decrescente), pega os 40 primeiros e acrescenta a fileira se tiver ao menos 6 títulos.
sub juntarFila(saida as Object, titulo as String, achados as Object)
    if achados.Count() < 6 then return
    achados.SortBy("k", "r")
    capa = "https://image.tmdb.org/t/p/w185"
    capaGrande = "https://image.tmdb.org/t/p/w780"
    itens = []
    limite = achados.Count()
    if limite > 40 then limite = 40
    for n = 0 to limite - 1
        i = achados[n].i
        ano = ""
        if m.anos[i] > 0 then ano = m.anos[i].ToStr()
        itens.Push({ title: m.titulos[i], year: ano, poster: capa + m.capas[i], backdrop: capaGrande + m.capas[i] })
    end for
    saida.Push({ title: titulo, items: itens })
end sub


' ----- Natal: filmes e séries natalinos, do mais recente para o mais antigo -----

function PalavraNatalina(palavra as String) as Boolean
    chaves = ["natal", "natalino", "natalina", "natalinos", "natalinas", "noel", "christmas", "xmas", "grinch", "duende", "duendes", "claus", "krampus", "reveillon"]
    for each c in chaves
        if palavra = c then return true
    end for
    return false
end function

' Procura por palavra inteira (assim "Natalie" ou "natalidade" não entram).
function TituloNatalino(titulo as String) as Boolean
    t = LCase(titulo)
    palavra = ""
    for i = 1 to Len(t)
        ch = Mid(t, i, 1)
        cod = Asc(ch)
        if (cod >= 97 and cod <= 122) or cod > 127 then
            palavra = palavra + ch
        else
            if palavra <> "" and PalavraNatalina(palavra) then return true
            palavra = ""
        end if
    end for
    if palavra <> "" and PalavraNatalina(palavra) then return true
    return false
end function

sub entregarNatal(id as Integer)
    capa = "https://image.tmdb.org/t/p/w185"
    capaGrande = "https://image.tmdb.org/t/p/w780"
    achados = []
    for each cat in ["filmes", "series"]
        carregar(cat)
        if m.titulos <> invalid then
            for i = 0 to m.titulos.Count() - 1
                if TituloNatalino(m.titulos[i]) then
                    ano = ""
                    if m.anos[i] > 0 then ano = m.anos[i].ToStr()
                    ' Ordem: ano mais recente primeiro; empate pela popularidade.
                    achados.Push({ k: m.anos[i] * 100000 + m.pops[i], t: m.titulos[i], item: {
                        title: m.titulos[i], letter: "", isSeries: (cat <> "filmes"), year: ano,
                        poster: capa + m.capas[i], backdrop: capaGrande + m.capas[i] } })
                end if
            end for
        end if
    end for
    achados.SortBy("k", "r")
    raiz = CreateObject("roSGNode", "ContentNode")
    linha = invalid
    limite = achados.Count()
    if limite > 200 then limite = 200
    for n = 0 to limite - 1
        if n mod 50 = 0 then
            linha = raiz.CreateChild("ContentNode")
            if n = 0 then
                linha.title = "Natal · " + achados.Count().ToStr() + " títulos, do mais recente ao mais antigo"
            else
                linha.title = "Natal · mais títulos"
            end if
        end if
        it = achados[n].item
        no = linha.CreateChild("ContentNode")
        no.title = it.title
        no.hdPosterUrl = it.poster
        no.addFields({ itemType: "vod", rawItem: it })
    end for
    m.top.total = achados.Count()
    m.top.feito = id
    m.top.resultado = raiz
end sub
