' ====================================================================
' The Original TV - ChannelDrawer (BrightScript)
' Painel "Canais" da TV Box: seções em pílulas, lista à esquerda e, à
' direita, a prévia do vídeo com a programação do canal em foco.
' ====================================================================

sub init()
    m.painel = m.top.findNode("painel")
    m.chips = m.top.findNode("chips")
    m.lista = m.top.findNode("channelList")
    m.contaGrupo = m.top.findNode("contaGrupo")
    m.contaTotal = m.top.findNode("contaTotal")
    m.infoCanal = m.top.findNode("infoCanal")
    m.infoPrograma = m.top.findNode("infoPrograma")
    m.infoHora = m.top.findNode("infoHora")
    m.infoSeguir = m.top.findNode("infoSeguir")
    m.depuraTexto = m.top.findNode("depuraTexto")
    m.listaBusca = m.top.findNode("listaBusca")
    m.buscaConta = m.top.findNode("buscaConta")
    m.infoFundo = m.top.findNode("infoFundo")
    m.listaBusca.observeField("itemSelected", "onCanalBusca")
    m.apertadas = {}
    m.achados = invalid
    m.tec = m.top.findNode("tecladoGrupo")
    m.tecTexto = m.top.findNode("tecladoTexto")
    construirTeclado()

    m.secoes = []
    m.secao = 1
    m.busca = ""
    m.ultimaTecla = ""
    m.okPressVisto = false
    m.area = "lista"
    m.lista.observeField("itemSelected", "onCanal")
    m.lista.observeField("itemFocused", "onFocoCanal")
    m.top.observeField("focusedChild", "onFocusedChildChange")
end sub

sub onFocusedChildChange()
    if m.top.isInFocusChain() and m.area = "lista" and not m.lista.isInFocusChain() then m.lista.setFocus(true)
end sub

' Nova árvore (a programação chegou): troca sem tirar a pessoa do lugar.
sub onArvore()
    m.arvore = m.top.arvore
    if m.arvore = invalid then return
    foco = m.lista.itemFocused
    atualizarSecoes()
    preencher()
    if foco > 0 then m.lista.jumpToItem = foco
end sub

sub atualizarSecoes()
    ordem = []
    for i = 0 to m.arvore.getChildCount() - 1
        ordem.Push(m.arvore.getChild(i).title)
    end for
    ' A aba Favoritos (só de canais) fica sempre no começo, mesmo vazia.
    m.temFavoritos = true
    ordem.Unshift("Favoritos")
    ordem.Unshift("Pesquisar")
    m.secoes = ordem
    if m.secao >= ordem.Count() then m.secao = 1
    desenharChips()
end sub

function totalDeCanais() as Integer
    n = 0
    for i = 0 to m.arvore.getChildCount() - 1
        n = n + m.arvore.getChild(i).getChildCount()
    end for
    return n
end function

' Favoritos é a única seção montada na hora: são poucos.
' Põe em cada canal da seção se é favorito (o CanalItem desenha o coração).
sub marcarFavoritos(conteudo as Object)
    nomes = {}
    for each f in LoadFavoriteChannels()
        nomes[f] = true
    end for
    for i = 0 to conteudo.getChildCount() - 1
        c = conteudo.getChild(i)
        if not c.hasField("fav") then c.addFields({ fav: false })
        c.fav = nomes.DoesExist(c.title)
    end for
end sub

sub onAtualizar()
    if m.arvore = invalid then return
    foco = m.lista.itemFocused
    atualizarSecoes()
    preencher()
    if foco > 0 then m.lista.jumpToItem = foco
end sub

sub clonarCanal(raiz as Object, c as Object)
    no = raiz.CreateChild("ContentNode")
    no.title = c.title
    no.hdPosterUrl = c.hdPosterUrl
    no.addFields({ name: c.name, number: c.number, category: c.category, logo: c.logo, variants: c.variants, numero: c.numero, grupoTexto: c.grupoTexto, programa: c.programa, progresso: c.progresso, ini: c.ini, fim: c.fim, seguinte: c.seguinte })
end sub

' Minúsculas e sem acento, para a pesquisa achar "Globo" ou "Séries" sem se preocupar com isso.
function NormalizarBusca(t as String) as String
    t = LCase(t)
    de = ["á", "à", "â", "ã", "ä", "é", "è", "ê", "ë", "í", "ì", "î", "ó", "ò", "ô", "õ", "ö", "ú", "ù", "û", "ü", "ç"]
    para = ["a", "a", "a", "a", "a", "e", "e", "e", "e", "i", "i", "i", "o", "o", "o", "o", "o", "u", "u", "u", "u", "c"]
    for i = 0 to de.Count() - 1
        t = t.Replace(de[i], para[i])
    end for
    return t
end function

function noDaBusca() as Object
    raiz = CreateObject("roSGNode", "ContentNode")
    if m.busca = "" then return raiz
    q = NormalizarBusca(m.busca)
    for i = 0 to m.arvore.getChildCount() - 1
        secao = m.arvore.getChild(i)
        for j = 0 to secao.getChildCount() - 1
            c = secao.getChild(j)
            if Instr(1, NormalizarBusca(c.title), q) > 0 then
                clonarCanal(raiz, c)
                if raiz.getChildCount() >= 100 then return raiz
            end if
        end for
    end for
    return raiz
end function

function noDosFavoritos() as Object
    nomes = {}
    for each f in LoadFavoriteChannels()
        nomes[f] = true
    end for
    raiz = CreateObject("roSGNode", "ContentNode")
    for i = 0 to m.arvore.getChildCount() - 1
        secao = m.arvore.getChild(i)
        for j = 0 to secao.getChildCount() - 1
            c = secao.getChild(j)
            if nomes.DoesExist(c.title) then
                clonarCanal(raiz, c)
            end if
        end for
    end for
    return raiz
end function

sub desenharChips()
    m.chips.removeChildrenIndex(m.chips.getChildCount(), 0)
    x = 0
    m.posChip = []
    for i = 0 to m.secoes.Count() - 1
        t = m.secoes[i]
        if i = 0 and m.busca <> "" then t = "Pesquisar: " + Left(m.busca, 14)
        w = Len(t) * 15 + 52
        g = m.chips.createChild("Group")
        g.id = "chip" + i.ToStr()
        g.translation = [x, 0]
        f = g.createChild("Poster")
        f.uri = "pkg:/images/p_chip.9.png"
        f.width = w : f.height = 68
        r = g.createChild("Label")
        r.width = w : r.height = 68
        r.horizAlign = "center" : r.vertAlign = "center"
        r.font.uri = "pkg:/fonts/Roboto-Medium.ttf"
        r.font.size = 28
        r.color = "#FFFFFF"
        r.text = t
        m.posChip.Push({ x: x, w: w })
        x = x + w + 12
    end for
    marcarChips()
end sub

sub marcarChips()
    for i = 0 to m.secoes.Count() - 1
        g = m.chips.findNode("chip" + i.ToStr())
        if g <> invalid then
            f = g.getChild(0)
            r = g.getChild(1)
            if i = m.secao and m.area = "chips" then
                f.uri = "pkg:/images/p_branca.9.png" : r.color = "#08110C"
            else if i = m.secao then
                f.uri = "pkg:/images/p_sel.9.png" : r.color = "#FF5C5C"
            else
                f.uri = "pkg:/images/p_chip.9.png" : r.color = "#FFFFFF"
            end if
        end if
    end for
    buscando = (m.area = "teclado" or m.area = "resultados")
    m.tec.visible = buscando
    m.listaBusca.visible = buscando
    m.buscaConta.visible = buscando
    m.lista.visible = not buscando
    m.infoCanal.visible = not buscando
    m.infoPrograma.visible = not buscando
    m.infoHora.visible = not buscando
    m.infoSeguir.visible = not buscando
    m.infoFundo.visible = not buscando
    if m.posChip <> invalid and m.secao < m.posChip.Count() then
        p = m.posChip[m.secao]
        desloca = 0
        if p.x + p.w > 760 then desloca = 760 - (p.x + p.w)
        m.chips.translation = [32 + desloca, 0]
    end if
end sub

sub preencher()
    if m.arvore = invalid or m.secoes.Count() = 0 then return
    nome = m.secoes[m.secao]
    if nome = "Pesquisar" then
        conteudo = noDaBusca()
    else if nome = "Favoritos" then
        conteudo = noDosFavoritos()
    else
        indice = m.secao - 2
        conteudo = m.arvore.getChild(indice)
    end if
    marcarFavoritos(conteudo)
    m.conteudo = conteudo
    m.lista.content = conteudo
    m.contaGrupo.text = conteudo.getChildCount().ToStr()
    m.contaTotal.text = totalDeCanais().ToStr()
    if conteudo.getChildCount() > 0 then
        mostrarInfo(conteudo.getChild(0))
    else if nome = "Pesquisar" then
        if m.busca = "" then
            m.infoCanal.text = "Pesquisar canais"
            m.infoPrograma.text = "Digite o nome no teclado ao lado (OK ou direita)"
        else
            m.infoCanal.text = "Nenhum canal encontrado"
            m.infoPrograma.text = "Nada com """ + m.busca + """. Continue digitando"
        end if
        m.infoHora.text = ""
        m.infoSeguir.text = ""
    else
        m.infoCanal.text = "Nenhum canal favorito"
        m.infoPrograma.text = "Em um canal da lista, aperte Direita e escolha Favoritar"
        m.infoHora.text = ""
        m.infoSeguir.text = ""
    end if
end sub

function canalEm(i as Integer) as Dynamic
    if m.conteudo = invalid or i < 0 or i >= m.conteudo.getChildCount() then return invalid
    return m.conteudo.getChild(i)
end function

function hora(seg as Integer) as String
    d = CreateObject("roDateTime")
    d.FromSeconds(seg)
    d.ToLocalTime()
    h = d.GetHours().ToStr()
    if Len(h) < 2 then h = "0" + h
    mi = d.GetMinutes().ToStr()
    if Len(mi) < 2 then mi = "0" + mi
    return h + ":" + mi
end function

sub mostrarInfo(c as Object)
    m.infoCanal.text = c.numero + "  " + c.title
    if c.programa = "" then
        m.infoPrograma.text = "Ao vivo"
        m.infoHora.text = ""
        m.infoSeguir.text = ""
        return
    end if
    m.infoPrograma.text = c.programa
    faltam = Int((c.fim - CreateObject("roDateTime").AsSeconds()) / 60)
    m.infoHora.text = hora(c.ini) + " – " + hora(c.fim) + "  ·  faltam " + faltam.ToStr() + " min"
    m.infoSeguir.text = ""
    if c.seguinte <> "" then m.infoSeguir.text = "A seguir: " + c.seguinte
end sub

sub onFocoCanal()
    c = canalEm(m.lista.itemFocused)
    if c <> invalid then mostrarInfo(c)
end sub

sub onOpenChange()
    m.painel.visible = m.top.isOpen
    if not m.top.isOpen then
        m.top.tecladoAberto = false
        if m.area = "teclado" or m.area = "resultados" then m.area = "lista"
    end if
    if m.top.isOpen then
        m.area = "lista"
        marcarChips()
        if m.arvore <> invalid and m.secoes.Count() > 0 then
            preencher()
            ' Abre na seção e no canal que estão tocando.
            n = m.top.selectedIndex
            base = 2
            for i = 0 to m.arvore.getChildCount() - 1
                secao = m.arvore.getChild(i)
                for j = 0 to secao.getChildCount() - 1
                    if secao.getChild(j).number = n + 1 then
                        if m.secao <> i + base then
                            m.secao = i + base
                            preencher()
                            marcarChips()
                        end if
                        m.lista.jumpToItem = j
                        exit for
                    end if
                end for
            end for
        end if
        m.lista.setFocus(true)
    end if
end sub

sub onCanal()
    c = canalEm(m.lista.itemSelected)
    if c <> invalid then m.top.channelSelected = c
end sub

sub onDepura()
    m.depuraTexto.text = m.top.depura
end sub

sub depurar(t as String)
    m.depuraTexto.text = t
end sub

function onKeyEvent(key as String, press as Boolean) as Boolean
    m.ultimaTecla = key + " press=" + press.ToStr()
    depurar("painel recebeu: " + m.ultimaTecla + "  |  area=" + m.area + "  secao=" + m.secao.ToStr() + "  busca=[" + m.busca + "]")
    if press then
        m.apertadas[key] = true
    else
        if m.apertadas[key] = true then
            m.apertadas[key] = false
            return false
        end if
        ' Este controle entrega algumas teclas (OK, *) só ao soltar: trata a soltura como o aperto.
        press = true
    end if

    if m.area = "teclado" then
        return teclaDoTeclado(key)
    end if
    if m.area = "resultados" then
        return teclaDosResultados(key)
    end if

    if m.area = "chips" then
        if key = "left" and m.secao > 0 then
            m.secao = m.secao - 1
        else if key = "right" and m.secao < m.secoes.Count() - 1 then
            m.secao = m.secao + 1
        else if (key = "OK" or key = "right" or key = "down") and m.secao = 0 then
            abrirBusca()
            return true
        else if key = "down" or key = "OK" then
            m.area = "lista"
            marcarChips()
            m.lista.setFocus(true)
            return true
        else if key = "up" then
            m.top.focusUpRequested = true
            return true
        else if key = "back" then
            m.area = "lista"
            marcarChips()
            m.lista.setFocus(true)
            return true
        else
            return true
        end if
        marcarChips()
        preencher()
        return true
    end if

    if key = "left" or key = "up" then
        m.area = "chips"
        marcarChips()
        m.top.setFocus(true)
        return true
    else if key = "right" then
        ' Direita: a mesma tela do "segurar OK" (Favoritar, fontes, guia...) para o canal em foco.
        c = canalEm(m.lista.itemFocused)
        if c <> invalid then m.top.menuRequested = c
        return true
    else if key = "options" or key = "replay" then
        ' * (ou Replay) favorita/desfavorita o canal em foco na hora.
        c = canalEm(m.lista.itemFocused)
        if c <> invalid then
            ToggleFavoriteChannel(c.title)
            foco = m.lista.itemFocused
            atualizarSecoes()
            preencher()
            if foco > 0 then m.lista.jumpToItem = foco
            m.top.favoritou = c.title
        end if
        return true
    else if key = "back" then
        m.top.isOpen = false
        return true
    end if
    return false
end function


' ----- Pesquisa de canais -----

sub abrirBusca()
    depurar("abrindo teclado")
    m.area = "teclado"
    m.top.tecladoAberto = true
    m.kr = 0
    m.kc = 0
    marcarChips()
    desenharTeclado()
    m.top.setFocus(true)
end sub

' ----- Teclado próprio: 4 fileiras de 9 teclas (a-z, 0-9) e uma de ações -----

sub construirTeclado()
    m.teclas = []
    letras = "abcdefghijklmnopqrstuvwxyz0123456789"
    for i = 0 to 35
        r = Int(i / 9)
        c = i mod 9
        adicionarTecla(Mid(letras, i + 1, 1), c * 86, 64 + r * 80, 80, "ch")
    end for
    acoes = [["ESPAÇO", "esp"], ["APAGAR", "apg"], ["LIMPAR", "lmp"], ["VER", "ver"]]
    for k = 0 to 3
        adicionarTecla(acoes[k][0], k * 172, 64 + 4 * 80, 166, acoes[k][1])
    end for
end sub

sub adicionarTecla(rotulo as String, x as Integer, y as Integer, w as Integer, acao as String)
    g = m.tec.createChild("Group")
    g.translation = [x, y]
    fundo = g.createChild("Rectangle")
    fundo.width = w : fundo.height = 72
    fundo.color = "#1F2D25"
    l = g.createChild("Label")
    l.width = w : l.height = 72
    l.horizAlign = "center" : l.vertAlign = "center"
    l.font.uri = "pkg:/fonts/Roboto-Medium.ttf"
    l.font.size = 32
    l.color = "#FFFFFF"
    l.text = UCase(rotulo)
    m.teclas.Push({ fundo: fundo, rotulo: l, acao: acao, ch: rotulo })
end sub

function indiceTecla(r as Integer, c as Integer) as Integer
    if r < 4 then return r * 9 + c
    return 36 + c
end function

sub desenharTeclado()
    atual = indiceTecla(m.kr, m.kc)
    for i = 0 to m.teclas.Count() - 1
        t = m.teclas[i]
        if i = atual then
            t.fundo.color = "#FFD166"
            t.rotulo.color = "#08110C"
        else
            t.fundo.color = "#1F2D25"
            t.rotulo.color = "#FFFFFF"
        end if
    end for
    m.tecTexto.text = "Pesquisar: " + m.busca + "_"
    atualizarResultados()
    depurar("teclado desenhado (" + m.ultimaTecla + "): tecla " + m.kr.ToStr() + "," + m.kc.ToStr())
end sub

' Os canais que combinam aparecem ao lado a cada letra, prontos para assistir.
sub atualizarResultados()
    no = noDaBusca()
    marcarFavoritos(no)
    m.achados = no
    m.listaBusca.content = no
    n = no.getChildCount()
    if m.busca = "" then
        m.buscaConta.text = "Digite o nome do canal"
    else if n = 0 then
        m.buscaConta.text = "Nenhum canal encontrado"
    else if n = 1 then
        m.buscaConta.text = "1 canal encontrado"
    else
        m.buscaConta.text = n.ToStr() + " canais encontrados"
    end if
    if n > 0 then m.teclas[39].rotulo.text = "VER " + n.ToStr() else m.teclas[39].rotulo.text = "VER"
end sub

function contarResultados() as Integer
    if m.busca = "" then return 0
    return noDaBusca().getChildCount()
end function

function primeirosNomes() as String
    no = noDaBusca()
    t = ""
    for i = 0 to no.getChildCount() - 1
        if i >= 2 then exit for
        if t <> "" then t = t + ", "
        t = t + no.getChild(i).title
    end for
    return t
end function

sub sairDoTeclado()
    m.top.tecladoAberto = false
    m.area = "chips"
    preencher()
    if m.busca <> "" and m.conteudo.getChildCount() > 0 then
        m.area = "lista"
        marcarChips()
        m.lista.setFocus(true)
    else
        marcarChips()
        m.top.setFocus(true)
    end if
    desenharChips()
end sub

function teclaDoTeclado(key as String) as Boolean
    if key = "back" then
        sairDoTeclado()
        return true
    else if key = "left" then
        if m.kc > 0 then m.kc = m.kc - 1
    else if key = "right" then
        limite = 8
        if m.kr = 4 then limite = 3
        if m.kc < limite then
            m.kc = m.kc + 1
        else if m.achados <> invalid and m.achados.getChildCount() > 0 then
            irParaResultados()
            return true
        end if
    else if key = "up" then
        if m.kr > 0 then
            if m.kr = 4 then m.kc = m.kc * 2
            m.kr = m.kr - 1
        end if
    else if key = "down" then
        if m.kr < 4 then
            m.kr = m.kr + 1
            if m.kr = 4 then m.kc = Int(m.kc / 2)
        end if
    else if key = "OK" then
        t = m.teclas[indiceTecla(m.kr, m.kc)]
        if t.acao = "ch" then
            if Len(m.busca) < 24 then m.busca = m.busca + t.ch
        else if t.acao = "esp" then
            if m.busca <> "" and Right(m.busca, 1) <> " " then m.busca = m.busca + " "
        else if t.acao = "apg" then
            if m.busca <> "" then m.busca = Left(m.busca, Len(m.busca) - 1)
        else if t.acao = "lmp" then
            m.busca = ""
        else if t.acao = "ver" then
            if m.achados <> invalid and m.achados.getChildCount() > 0 then
                irParaResultados()
            else
                sairDoTeclado()
            end if
            return true
        end if
    else
        return true
    end if
    desenharTeclado()
    return true
end function


sub irParaResultados()
    m.area = "resultados"
    m.listaBusca.setFocus(true)
    desenharChips()
end sub

function teclaDosResultados(key as String) as Boolean
    if key = "left" or key = "back" then
        m.area = "teclado"
        m.top.setFocus(true)
        desenharTeclado()
        return true
    else if key = "options" or key = "replay" then
        i = m.listaBusca.itemFocused
        if m.achados <> invalid and i >= 0 and i < m.achados.getChildCount() then
            c = m.achados.getChild(i)
            ToggleFavoriteChannel(c.title)
            marcarFavoritos(m.achados)
            m.listaBusca.content = m.achados
            m.listaBusca.jumpToItem = i
            m.top.favoritou = c.title
        end if
        return true
    end if
    return false
end function

sub onCanalBusca()
    i = m.listaBusca.itemSelected
    if m.achados <> invalid and i >= 0 and i < m.achados.getChildCount() then m.top.channelSelected = m.achados.getChild(i)
end sub
