' ====================================================================
' The Original TV - VodScreen (BrightScript)
' On Demand como na TV Box: cabeçalho que segue o foco, cartões de categoria
' na primeira fileira e, abaixo, os trilhos da categoria escolhida.
' ====================================================================

sub init()
    m.heroBanner = m.top.findNode("heroBanner")
    m.vodRowList = m.top.findNode("vodRowList")
    m.heroTimer = m.top.findNode("heroTimer")
    m.heroTimer.observeField("fire", "aplicarDestaque")
    m.vodRowList.observeField("rowItemSelected", "onRowItemSelected")
    m.vodRowList.observeField("rowItemFocused", "onRowItemFocused")

    m.currentCategoryIdx = 0
    m.categories = ["Filmes", "Séries", "Animes", "Doramas", "Novelas", "Novelinhas", "Infantil", "Natal"]
    m.ordemAbas = [7, 0, 1, 3, 6, 2, 4, 5]
    m.idxNatal = 7
    m.cores = ["#FF5C5C", "#7AA2FF", "#FFB454", "#FF7EB6", "#C792EA", "#FF7EB6", "#7EE787", "#FF5C5C"]
    m.icones = ["m_movie", "m_live_tv", "m_star", "m_more", "m_favorite", "m_play", "m_star_outline", "m_star"]
    m.chaves = ["filmes", "series", "animes", "doramas", "novelas", "novelinhas", "kids", "natal"]
    m.idxNovelinhas = 5
    m.totalEstimado = false
    m.primeiraLinha = {}
    m.grupos = [[], [], [], [], [], [], [], []]
    ' As novelinhas vêm de uma lista própria (roku/novelinhas.txt).
    m.novelinhas = []
    m.tarefaNovelinhas = CreateObject("roSGNode", "NovelinhasTask")
    m.tarefaNovelinhas.observeField("lista", "onNovelinhas")
    m.tarefaNovelinhas.control = "RUN"
    m.indice = invalid
    m.linhas = {}
    m.geracao = 0
    m.tarefas = {}
    m.top.observeField("focusedChild", "onFocusedChildChange")
    ' Filtros: gênero, ano, idade, nota e ordem (FiltroTask, sobre o acervo inteiro).
    m.lista = m.top.findNode("lista")
    m.opcoes = m.top.findNode("opcoes")
    m.opcoes.observeField("itemSelected", "onOpcaoEscolhida")
    m.filtros = filtrosVazios()
    m.generos = []
    m.pedidoId = 0
    m.filtro = CreateObject("roSGNode", "FiltroTask")
    m.filtro.observeField("resultado", "onResultadoFiltro")
    m.filtro.observeField("generos", "onGeneros")
    m.filtro.observeField("fileiras", "onFileirasGenero")
    m.fileirasGenero = {}
    m.fileirasPedidas = {}
    m.fileirasSeq = 0
    m.filtro.control = "RUN"
    ' Índice de letras do acervo inteiro: as fileiras de cada letra chegam sob demanda.
    m.tarefaIndice = CreateObject("roSGNode", "AcervoTask")
    m.tarefaIndice.observeField("indice", "onIndice")
    m.tarefaIndice.control = "RUN"
end sub

sub onNovelinhas()
    m.novelinhas = m.tarefaNovelinhas.lista
    m.tarefaNovelinhas = invalid
    if m.novelinhas = invalid then m.novelinhas = []
    if m.grupos <> invalid then montar()
end sub

sub onIndice()
    m.indice = m.tarefaIndice.indice
    m.tarefaIndice = invalid
    if m.grupos = invalid then separar()
    montar()
end sub

function totalDaCategoria(i as Integer) as Integer
    if i = m.idxNovelinhas then return m.novelinhas.Count()
    total = 0
    if m.indice <> invalid and m.indice.letras[m.chaves[i]] <> invalid then
        for each l in m.indice.letras[m.chaves[i]]
            if l.total > 0 then
                total = total + l.total
            else
                ' O índice não traz o total: estima pelas páginas (50 por página).
                total = total + (l.paginas - 1) * 50 + 1
                m.totalEstimado = true
            end if
        end for
    end if
    if total = 0 and m.grupos <> invalid then total = m.grupos[i].Count()
    return total
end function

sub onFocusedChildChange()
    ' Com a lista de opções aberta o foco é dela, não da grade.
    if m.lista.visible then
        if m.top.isInFocusChain() and not m.opcoes.isInFocusChain() then m.opcoes.setFocus(true)
        return
    end if
    if m.top.isInFocusChain() and not m.vodRowList.isInFocusChain() then m.vodRowList.setFocus(true)
end sub

sub onItemsChange()
    separar()
    if m.indice = invalid or m.indice.letras = invalid or m.indice.letras.Count() = 0 then
        if m.tarefaIndice = invalid then
            m.tarefaIndice = CreateObject("roSGNode", "AcervoTask")
            m.tarefaIndice.observeField("indice", "onIndice")
            m.tarefaIndice.control = "RUN"
        end if
    end if
    montar()
end sub

sub onAddonRailsChange()
    if m.grupos = invalid then separar()
    montar()
end sub

sub onCategoryChange()
    antes = m.currentCategoryIdx
    for i = 0 to m.categories.Count() - 1
        if m.categories[i] = m.top.selectedCategory then m.currentCategoryIdx = i
    end for
    if m.currentCategoryIdx = antes then return
    if m.grupos <> invalid then montar()
end sub

sub separar()
    m.grupos = [[], [], [], [], [], [], [], []]
    allItems = m.top.vodItems
    if allItems = invalid then return
    for each it in allItems
        itCat = ""
        if it.category <> invalid then itCat = LCase(it.category)
        itTitle = ""
        if it.title <> invalid then itTitle = LCase(it.title)
        if Instr(1, itCat, "anime") > 0 or Instr(1, itTitle, "anime") > 0 then
            m.grupos[2].Push(it)
        else if Instr(1, itCat, "dorama") > 0 or Instr(1, itTitle, "dorama") > 0 then
            m.grupos[3].Push(it)
        else if it.isSeries then
            m.grupos[1].Push(it)
        else
            m.grupos[0].Push(it)
        end if
    end for
end sub

function textoTitulos(n as Integer) as String
    if n = 1 then return "1 título"
    if m.totalEstimado = true and n > 50 then return "mais de " + n.ToStr() + " títulos"
    return n.ToStr() + " títulos"
end function

' Tira títulos repetidos (mesmo nome), mantendo a primeira ocorrência.
function semRepetidos(lista as Object) as Object
    vistos = {}
    out = []
    for each it in lista
        t = it.title
        if t = invalid then t = ""
        k = LCase(t.Trim())
        if k = "" or not vistos.DoesExist(k) then
            vistos[k] = true
            out.Push(it)
        end if
    end for
    return out
end function

sub fileira(raiz as Object, titulo as String, itens as Object, de as Integer, ate as Integer, ranquear = false as Boolean)
    if ate >= itens.Count() then ate = itens.Count() - 1
    if de > ate then return
    linha = raiz.CreateChild("ContentNode")
    linha.title = titulo
    for i = de to ate
        it = itens[i]
        no = linha.CreateChild("ContentNode")
        no.title = it.title
        if it.poster <> invalid then no.hdPosterUrl = it.poster
        if ranquear then
            no.addFields({ itemType: "vod", rawItem: it, rank: i - de + 1 })
        else
            no.addFields({ itemType: "vod", rawItem: it })
        end if
    end for
end sub

' Índice do gênero (no filtro) pelo nome; -1 se a fileira for temática (Lançamentos, Clássicos...).
function indiceDoGenero(nome as String) as Integer
    if m.generos = invalid then return -1
    for i = 0 to m.generos.Count() - 1
        if m.generos[i] = nome then return i
    end for
    return -1
end function

sub montar()
    if m.grupos = invalid then return
    raiz = CreateObject("roSGNode", "ContentNode")
    cats = raiz.CreateChild("ContentNode")
    cats.title = "Abas"
    for each i in m.ordemAbas
        ' Novelas, Novelinhas e Infantil só aparecem quando a lista traz o arquivo delas.
        if i < 4 or i = m.idxNatal or totalDaCategoria(i) > 0 then
            no = cats.CreateChild("ContentNode")
            no.title = m.categories[i]
            no.addFields({ itemType: "aba", indice: i, ativo: (i = m.currentCategoryIdx) })
        end if
    end for

    ' Novelinhas: fileiras próprias (dubladas e legendadas), sem filtros nem letras.
    if m.currentCategoryIdx = m.idxNovelinhas then
        m.geracao = m.geracao + 1
        m.linhas = {}
        dub = []
        leg = []
        for each n in m.novelinhas
            if n.dublada then dub.Push(n) else leg.Push(n)
        end for
        fileiraNovelinhas(raiz, "Dubladas", dub)
        pagina = []
        numero = 1
        for each n in leg
            pagina.Push(n)
            if pagina.Count() = 50 then
                titulo = "Legendadas"
                if numero > 1 then titulo = "Legendadas · " + numero.ToStr()
                fileiraNovelinhas(raiz, titulo, pagina)
                pagina = []
                numero = numero + 1
            end if
        end for
        if pagina.Count() > 0 then
            titulo = "Legendadas"
            if numero > 1 then titulo = "Legendadas · " + numero.ToStr()
            fileiraNovelinhas(raiz, titulo, pagina)
        end if
        AjustarFileiras(m.vodRowList, raiz)
        m.vodRowList.content = raiz
        mostrarCategoria(m.currentCategoryIdx)
        return
    end if

    ' Natal: só as abas e os títulos natalinos (filmes e séries), do mais recente ao mais antigo.
    if m.currentCategoryIdx = m.idxNatal then
        m.geracao = m.geracao + 1
        m.linhas = {}
        espera = raiz.CreateChild("ContentNode")
        espera.title = "Buscando títulos de Natal…"
        esperar(espera)
        AjustarFileiras(m.vodRowList, raiz)
        m.vodRowList.content = raiz
        mostrarCategoria(m.currentCategoryIdx)
        m.pedidoId = m.pedidoId + 1
        m.filtro.pedido = { id: m.pedidoId, categoria: "filmes", modo: "natal" }
        return
    end if

    filaDeFiltros(raiz)
    m.geracao = m.geracao + 1
    m.linhas = {}
    prefs = LoadPreferences()
    hasLocalVod = (prefs <> invalid and prefs.urlFilmes <> invalid and prefs.urlFilmes.Trim() <> "")

    if filtrando() then
        if hasLocalVod then
            ' Com filtro e lista VOD local, o acervo inteiro filtrado chega da tarefa (onResultadoFiltro).
            espera = raiz.CreateChild("ContentNode")
            espera.title = "Filtrando…"
            esperar(espera)
            AjustarFileiras(m.vodRowList, raiz)
            m.vodRowList.content = raiz
            mostrarCategoria(m.currentCategoryIdx)
            pedirFiltro()
        else
            ' Sem lista VOD local: filtra diretamente os itens carregados de Addons + TMDB
            gFiltrado = filtrarItensEmMemoria(m.grupos[m.currentCategoryIdx])
            if gFiltrado.Count() > 0 then
                fileira(raiz, "Resultados filtrados", gFiltrado, 0, gFiltrado.Count() - 1)
            else
                vazio = raiz.CreateChild("ContentNode")
                vazio.title = "Nenhum título com esses filtros"
                esperar(vazio)
            end if
            AjustarFileiras(m.vodRowList, raiz)
            m.vodRowList.content = raiz
            mostrarCategoria(m.currentCategoryIdx)
        end if
        return
    end if

    g = m.grupos[m.currentCategoryIdx]
    ' Continuar assistindo: o que ficou pela metade (o mais recente primeiro).
    cont = GetInProgressList()
    if cont.Count() > 0 then
        cont.SortBy("updatedAt", "r")
        fileira(raiz, "Continuar assistindo", cont, 0, cont.Count() - 1)
    end if

    fileira(raiz, "Top 10 · Em alta", semRepetidos(g), 0, 9, true)

    ' Fileiras por gênero (Terror, Romance, Comédia...), como num streaming.
    gen = m.fileirasGenero[m.chaves[m.currentCategoryIdx]]
    if gen <> invalid then
        ehSerie = (m.chaves[m.currentCategoryIdx] <> "filmes")
        for each gr in gen
            linhaG = raiz.CreateChild("ContentNode")
            linhaG.title = "Top 10 · " + gr.title
            n = 0
            for each it in semRepetidos(gr.items)
                n = n + 1
                if n > 10 then exit for
                noG = linhaG.CreateChild("ContentNode")
                noG.title = it.title
                noG.hdPosterUrl = it.poster
                noG.addFields({ itemType: "vod", rank: n, rawItem: { title: it.title, letter: "", isSeries: ehSerie, year: it.year, poster: it.poster, backdrop: it.backdrop } })
            end for
            ' Depois do Top 10 de um gênero: "Ver mais" abre a lista completa dele.
            gi = indiceDoGenero(gr.title)
            if gi >= 0 then
                mais = linhaG.CreateChild("ContentNode")
                mais.title = "Ver mais de " + gr.title
                mais.addFields({ itemType: "vermais", genero: gi, generoNome: gr.title })
            end if
        end for
    end if

    ' Desbloqueia catálogos de Addons Stremio + TMDB por categoria
    rails = m.top.addonRails
    if rails <> invalid and Type(rails) = "roArray" then
        for each rail in rails
            if rail <> invalid and rail.items <> invalid and rail.items.Count() > 0 then
                if railCombinaComCategoria(rail, m.currentCategoryIdx) then
                    fileira(raiz, rail.title, rail.items, 0, rail.items.Count() - 1)
                end if
            end if
        end for
    end if

    ' O acervo inteiro em páginas de até 50 títulos, uma fileira por página; só
    ' as páginas perto do foco ficam baixadas, para o Roku mais fraco aguentar.
    letras = invalid
    m.primeiraLinha = {}
    ' (A–Z removido: o acervo todo é alcançado por gênero, ano, idioma e busca)
    if letras <> invalid then
        for each l in letras
            for pagina = 1 to l.paginas
                if pagina = 1 then m.primeiraLinha[l.letra] = raiz.getChildCount()
                linha = raiz.CreateChild("ContentNode")
                linha.title = "A–Z · " + l.letra
                if l.paginas > 1 then linha.title = "A–Z · " + l.letra + " (" + pagina.ToStr() + "/" + l.paginas.ToStr() + ")"
                esperar(linha)
                m.linhas[(raiz.getChildCount() - 1).ToStr()] = { letra: l.letra, pagina: pagina, estado: "" }
            end for
        end for
    end if

    AjustarFileiras(m.vodRowList, raiz)
    m.vodRowList.content = raiz
    mostrarCategoria(m.currentCategoryIdx)
    carregarPerto(0)
    pedirFileirasGenero()
end sub

sub fileiraNovelinhas(raiz as Object, titulo as String, itens as Object)
    if itens = invalid or itens.Count() = 0 then return
    linha = raiz.CreateChild("ContentNode")
    linha.title = titulo
    for each n in itens
        no = linha.CreateChild("ContentNode")
        no.title = n.title
        no.hdPosterUrl = n.poster
        no.addFields({ itemType: "vod", rawItem: n })
    end for
end sub

function railCombinaComCategoria(rail as Object, catIdx as Integer) as Boolean
    lt = LCase(rail.title.ToStr())
    ehAnime = (Instr(1, lt, "anime") > 0)
    ehDorama = (Instr(1, lt, "dorama") > 0 or Instr(1, lt, "k-drama") > 0 or Instr(1, lt, "kdrama") > 0)
    if catIdx = 2 then return ehAnime
    if catIdx = 3 then return ehDorama
    if catIdx >= 4 then return false
    if catIdx = 1 then return (rail.isSeries = true and not ehAnime and not ehDorama)
    return (rail.isSeries <> true and not ehAnime and not ehDorama)
end function

function filtrarItensEmMemoria(itens as Object) as Object
    if itens = invalid then return []
    f = m.filtros
    res = []
    for each it in itens
        passa = true
        if f.anoDe > 0 then
            yr = 0
            if it.year <> invalid then yr = Int(Val(it.year.ToStr()))
            if yr < f.anoDe or (f.anoAte > 0 and yr > f.anoAte) then passa = false
        end if
        if passa and f.nota > 0 then
            rt = 0.0
            if it.rating <> invalid then rt = Val(it.rating.ToStr())
            if rt < f.nota then passa = false
        end if
        if passa then res.Push(it)
    end for
    if f.ordem = "az" and res.Count() > 1 then
        res.SortBy("title")
    else if f.ordem = "novos" and res.Count() > 1 then
        res.SortBy("year", "r")
    else if f.ordem = "melhores" and res.Count() > 1 then
        res.SortBy("rating", "r")
    end if
    return res
end function

sub esperar(linha as Object)
    espera = linha.CreateChild("ContentNode")
    espera.title = "Carregando…"
    espera.addFields({ itemType: "carregando" })
end sub

' Baixa a fileira focada e as duas seguintes; devolve à espera as que ficaram
' longe, para a memória não crescer enquanto a pessoa desce o acervo.
sub carregarPerto(r as Integer)
    raiz = m.vodRowList.content
    for each k in m.linhas
        info = m.linhas[k]
        i = Val(k)
        if info.estado = "pronto" and (i < r - 4 or i > r + 6) and raiz <> invalid then
            linha = raiz.getChild(i)
            if linha <> invalid then
                linha.removeChildrenIndex(linha.getChildCount(), 0)
                esperar(linha)
            end if
            info.estado = ""
        end if
    end for
    for i = r to r + 4
        info = m.linhas[i.ToStr()]
        if info <> invalid and info.estado = "" then
            info.estado = "baixando"
            t = CreateObject("roSGNode", "AcervoTask")
            t.id = i.ToStr() + ":" + m.geracao.ToStr()
            t.categoria = m.chaves[m.currentCategoryIdx]
            t.letra = info.letra
            t.pagina = info.pagina
            t.observeField("linha", "onLinha")
            m.tarefas[t.id] = t
            t.control = "RUN"
        end if
    end for
end sub

sub onLinha(evento as Object)
    t = evento.getRoSGNode()
    m.tarefas.Delete(t.id)
    partes = t.id.Split(":")
    ' Outra categoria foi montada enquanto a letra baixava.
    if Val(partes[1]) <> m.geracao then return
    raiz = m.vodRowList.content
    if raiz = invalid then return
    linha = raiz.getChild(Val(partes[0]))
    novos = t.linha
    if linha = invalid or novos = invalid then return
    info = m.linhas[partes[0]]
    if novos.getChildCount() = 0 then
        if info <> invalid then info.estado = ""
        return
    end if
    if info <> invalid then info.estado = "pronto"
    linha.removeChildrenIndex(linha.getChildCount(), 0)
    linha.appendChildren(novos.getChildren(-1, 0))
end sub

sub mostrarCategoria(i as Integer)
    desc = "Lançamentos, clássicos e tudo entre eles, dublados e legendados."
    u = LoadPreferences().urlFilmes
    enabledCount = GetEnabledAddons().Count()
    if i = m.idxNatal then
        desc = "Filmes e séries de Natal, do mais recente ao mais antigo."
    else if totalDaCategoria(i) = 0 then
        if (u = invalid or u = "") and enabledCount > 0 then
            desc = "Nenhum título nesta categoria ainda. Explore os catálogos dos seus Addons Stremio ou TMDB."
        else if u = invalid or u = "" then
            desc = "Configure uma lista VOD ou instale Addons Stremio em Ajustes > Addons e Debrid."
        else
            desc = "Nenhum título carregado. Verifique o endereço de filmes e séries em Ajustes."
        end if
    else if (u = invalid or u = "") and enabledCount > 0 then
        desc = "Descoberta TMDB e catálogos dos seus Addons Stremio ativos."
    else if i = 4 then
        desc = "Novelas brasileiras, mexicanas e turcas, do primeiro ao último capítulo."
    else if i = m.idxNovelinhas then
        desc = "Minisséries em pé, de um minuto por episódio. Cima e baixo trocam de episódio."
    else if i = 6 then
        desc = "Desenhos, animações e filmes para a família, com classificação livre."
    else if i = m.idxNatal then
        desc = "Filmes e séries de Natal, dos lançamentos aos clássicos, do mais recente ao mais antigo."
    end if
    infoTitulos = textoTitulos(totalDaCategoria(i))
    if i = m.idxNatal then infoTitulos = "Natal"
    m.heroBanner.featuredItem = { title: m.categories[i], genres: infoTitulos, overview: desc, semFundo: true }
end sub

function noEm(coords as Dynamic) as Dynamic
    root = m.vodRowList.content
    if root = invalid or coords = invalid or coords.Count() < 2 then return invalid
    if coords[0] >= root.getChildCount() then return invalid
    linha = root.getChild(coords[0])
    if linha = invalid or coords[1] >= linha.getChildCount() then return invalid
    return linha.getChild(coords[1])
end function

sub onRowItemFocused()
    foco = m.vodRowList.rowItemFocused
    if foco <> invalid and foco.Count() >= 1 then carregarPerto(foco[0])
    m.heroTimer.control = "stop"
    m.heroTimer.control = "start"
end sub

sub aplicarDestaque()
    no = noEm(m.vodRowList.rowItemFocused)
    if no = invalid then return
    if no.itemType = "aba" then
        mostrarCategoria(no.indice)
    else if no.itemType = "vermais" then
        return
    else if no.rawItem <> invalid then
        m.heroBanner.featuredItem = no.rawItem
    end if
end sub

sub onRowItemSelected()
    if m.fechouLista <> invalid then
        if m.fechouLista.TotalMilliseconds() < 600 then return
    end if
    no = noEm(m.vodRowList.rowItemSelected)
    if no = invalid then return
    if no.itemType = "filtro" then
        abrirLista(no.campo)
        return
    end if
    if no.itemType = "vermais" then
        m.filtros = filtrosVazios()
        m.filtros.genero = no.genero
        m.filtros.generoNome = no.generoNome
        montar()
        m.vodRowList.jumpToRowItem = [2, 0]
        return
    end if
    if no.itemType = "aba" then
        if no.indice <> m.currentCategoryIdx then
            m.currentCategoryIdx = no.indice
            m.top.selectedCategory = m.categories[no.indice]
            montar()
        end if
        if m.vodRowList.content <> invalid and m.vodRowList.content.getChildCount() > 2 then
            m.vodRowList.jumpToRowItem = [2, 0]
        else
            coluna = 0
            sel = m.vodRowList.rowItemSelected
            if sel <> invalid and sel.Count() >= 2 then coluna = sel[1]
            m.vodRowList.jumpToRowItem = [0, coluna]
        end if
    else if no.rawItem <> invalid then
        if no.rawItem.novelinha = true then
            m.top.novelinhaSelected = no.rawItem
        else
            m.top.itemSelected = no.rawItem
        end if
    end if
end sub

function onKeyEvent(key as String, press as Boolean) as Boolean
    if not press then return false
    if m.lista.visible then
        if key = "back" or key = "left" then fecharLista()
        return true
    end if
    if key = "up" then
        m.top.focusUpRequested = true
        return true
    end if
    return false
end function

sub cleanUp()
    if m.filtro <> invalid then
        m.filtro.unobserveField("resultado")
        m.filtro.unobserveField("generos")
        m.filtro.control = "STOP"
        m.filtro = invalid
    end if
    if m.tarefaNovelinhas <> invalid then
        m.tarefaNovelinhas.unobserveField("lista")
        m.tarefaNovelinhas.control = "STOP"
        m.tarefaNovelinhas = invalid
    end if
    if m.tarefaIndice <> invalid then
        m.tarefaIndice.unobserveField("indice")
        m.tarefaIndice.control = "STOP"
        m.tarefaIndice = invalid
    end if
    if m.tarefas <> invalid then
        for each k in m.tarefas
            t = m.tarefas[k]
            if t <> invalid then
                t.unobserveField("linha")
                t.control = "STOP"
            end if
        end for
        m.tarefas = {}
    end if
end sub


' ===== Filtros =====

function filtrosVazios() as Object
    return { genero: -1, generoNome: "", anoDe: 0, anoAte: 0, rotuloAno: "", idade: -1, nota: 0, ordem: "" }
end function

function filtrando() as Boolean
    f = m.filtros
    return f.genero >= 0 or f.anoDe > 0 or f.idade >= 0 or f.nota > 0 or f.ordem <> ""
end function

sub filaDeFiltros(raiz as Object)
    f = m.filtros
    linha = raiz.CreateChild("ContentNode")
    linha.title = "Filtros"
    idade = "Todas"
    if f.idade = 0 then idade = "Livre"
    if f.idade > 0 then idade = "Até " + f.idade.ToStr() + " anos"
    nota = "Qualquer"
    if f.nota > 0 then nota = f.nota.ToStr() + " ou mais"
    ordens = { "": "Destaques", populares: "Mais populares", melhores: "Mais bem avaliados", novos: "Mais novos", az: "A–Z" }
    genero = "Todos"
    if f.genero >= 0 then genero = f.generoNome
    ano = "Todos"
    if f.anoDe > 0 then ano = f.rotuloAno
    itens = [
        ["genero", "Gênero", genero, f.genero >= 0],
        ["ano", "Ano", ano, f.anoDe > 0],
        ["idade", "Idade", idade, f.idade >= 0],
        ["nota", "Nota", nota, f.nota > 0],
        ["ordem", "Ordem", ordens[f.ordem], f.ordem <> ""]
    ]
    itens.Push(["buscar", "Pesquisar", "Abrir busca", false])
    idiomaAtual = "Português (dublado)"
    if LoadPreferences().versaoAudio = "leg" then idiomaAtual = "Legendado (original)"
    itens.Push(["idioma", "Idioma", idiomaAtual, false])
    if m.indice <> invalid and m.indice.letras[m.chaves[m.currentCategoryIdx]] <> invalid and not filtrando() then itens.Push(["letra", "Ir para a letra", "A – Z", false])
    if filtrando() then itens.Push(["limpar", "Voltar", "Limpar filtros", false])
    for each it in itens
        no = linha.CreateChild("ContentNode")
        no.title = it[1]
        no.addFields({ itemType: "filtro", campo: it[0], subTitulo: it[2], ativo: it[3] })
    end for
end sub

' Chegaram as fileiras por gênero da categoria: guarda e remonta a tela.
sub onFileirasGenero()
    cat = m.filtro.fileirasCat
    if cat = invalid or cat = "" then return
    m.fileirasGenero[cat] = m.filtro.fileiras
    if cat = m.chaves[m.currentCategoryIdx] and not filtrando() then montar()
end sub

' Pede (uma vez por categoria) as fileiras por gênero; isso também carrega a lista de gêneros do filtro.
sub pedirFileirasGenero()
    cat = m.chaves[m.currentCategoryIdx]
    if cat = "novelinhas" or m.fileirasPedidas[cat] = true then return
    m.fileirasPedidas[cat] = true
    m.fileirasSeq = m.fileirasSeq - 1
    m.filtro.pedido = { id: m.fileirasSeq, modo: "fileiras", categoria: cat }
end sub

sub onGeneros()
    m.generos = m.filtro.generos
end sub

sub pedirFiltro()
    m.pedidoId = m.pedidoId + 1
    f = m.filtros
    m.filtro.pedido = { id: m.pedidoId, categoria: m.chaves[m.currentCategoryIdx], genero: f.genero,
        anoDe: f.anoDe, anoAte: f.anoAte, idade: f.idade, nota: f.nota, ordem: f.ordem }
end sub

sub onResultadoFiltro()
    natal = (m.currentCategoryIdx = m.idxNatal)
    if m.filtro.feito <> m.pedidoId or (not natal and not filtrando()) then return
    raiz = m.vodRowList.content
    if raiz = invalid then return
    ' Mantém as abas (e os filtros, fora do Natal); troca o resto pelos resultados.
    manter = 2
    if natal then manter = 1
    while raiz.getChildCount() > manter
        raiz.removeChildIndex(manter)
    end while
    novos = m.filtro.resultado
    if novos = invalid or novos.getChildCount() = 0 then
        vazio = raiz.CreateChild("ContentNode")
        vazio.title = "Nenhum título com esses filtros"
        esperar(vazio)
    else
        raiz.appendChildren(novos.getChildren(-1, 0))
    end if
    AjustarFileiras(m.vodRowList, raiz)
end sub

sub abrirLista(campo as String)
    if campo = "buscar" then
        m.top.searchRequested = true
        return
    end if
    if campo = "limpar" then
        m.filtros = filtrosVazios()
        montar()
        m.vodRowList.jumpToRowItem = [1, 0]
        return
    end if
    m.campoAberto = campo
    m.valores = []
    nomes = []
    if campo = "genero" then
        nomes.Push("Todos") : m.valores.Push(-1)
        for i = 0 to m.generos.Count() - 1
            nomes.Push(m.generos[i]) : m.valores.Push(i)
        end for
        titulo = "Gênero"
    else if campo = "ano" then
        atual = CreateObject("roDateTime").GetYear()
        nomes.Push("Todos") : m.valores.Push([0, 0, ""])
        for a = atual to atual - 2 step -1
            nomes.Push(a.ToStr()) : m.valores.Push([a, a, a.ToStr()])
        end for
        decada = Int(atual / 10) * 10
        if atual - 3 >= decada then
            r = decada.ToStr() + "–" + (atual - 3).ToStr()
            nomes.Push(r) : m.valores.Push([decada, atual - 3, r])
        end if
        for d = decada - 10 to 1990 step -10
            r = "Anos " + d.ToStr()
            nomes.Push(r) : m.valores.Push([d, d + 9, r])
        end for
        nomes.Push("Antes de 1990") : m.valores.Push([1, 1989, "Antes de 1990"])
        titulo = "Ano"
    else if campo = "letra" then
        for each l in m.indice.letras[m.chaves[m.currentCategoryIdx]]
            nomes.Push(l.letra) : m.valores.Push(l.letra)
        end for
        titulo = "Ir para a letra"
    else if campo = "idioma" then
        nomes = ["Português (dublado)", "Legendado (original)"]
        m.valores = ["dub", "leg"]
        titulo = "Idioma ao assistir (troca de áudio e legenda: tecla * no player)"
    else if campo = "idade" then
        nomes = ["Todas", "Livre", "Até 10 anos", "Até 12 anos", "Até 14 anos", "Até 16 anos"]
        m.valores = [-1, 0, 10, 12, 14, 16]
        titulo = "Classificação indicativa"
    else if campo = "nota" then
        nomes = ["Qualquer", "6 ou mais", "7 ou mais", "8 ou mais"]
        m.valores = [0, 6, 7, 8]
        titulo = "Nota mínima"
    else
        nomes = ["Destaques", "Mais populares", "Mais bem avaliados", "Mais novos", "A–Z"]
        m.valores = ["", "populares", "melhores", "novos", "az"]
        titulo = "Ordem"
    end if
    conteudo = CreateObject("roSGNode", "ContentNode")
    for each n in nomes
        conteudo.CreateChild("ContentNode").title = n
    end for
    m.top.findNode("listaTitulo").text = titulo
    m.opcoes.content = conteudo
    m.lista.visible = true
    m.opcoes.setFocus(true)
end sub

sub fecharLista()
    m.lista.visible = false
    ' O OK que escolheu a opção não pode abrir também o cartão de trás.
    m.fechouLista = CreateObject("roTimespan")
    m.vodRowList.setFocus(true)
end sub

sub onOpcaoEscolhida()
    i = m.opcoes.itemSelected
    if i < 0 or i >= m.valores.Count() then return
    v = m.valores[i]
    f = m.filtros
    c = m.campoAberto
    if c = "idioma" then
        prefs = LoadPreferences()
        prefs.versaoAudio = v
        SavePreferences(prefs)
        fecharLista()
        montar()
        return
    end if
    if c = "letra" then
        fecharLista()
        alvo = m.primeiraLinha[v]
        if alvo <> invalid then
            m.vodRowList.jumpToRowItem = [alvo, 0]
            carregarPerto(alvo)
        end if
        return
    end if
    if c = "genero" then
        f.genero = v
        if v >= 0 then f.generoNome = m.generos[v] else f.generoNome = ""
    else if c = "ano" then
        f.anoDe = v[0] : f.anoAte = v[1] : f.rotuloAno = v[2]
    else if c = "idade" then
        f.idade = v
    else if c = "nota" then
        f.nota = v
    else
        f.ordem = v
    end if
    m.filtros = f
    fecharLista()
    montar()
    m.vodRowList.jumpToRowItem = [1, 0]
end sub
