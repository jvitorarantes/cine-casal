' ====================================================================
' The Original TV - LiveScreen (BrightScript)
' Zapping instantâneo, decodificação por hardware e bloqueio parental
' ====================================================================

sub init()
    m.liveVideo = m.top.findNode("liveVideo")
    m.bufferingGroup = m.top.findNode("bufferingGroup")
    m.zapHud = m.top.findNode("zapHud")
    m.channelDrawer = m.top.findNode("channelDrawer")
    m.pinModal = m.top.findNode("pinModal")

    m.liveVideo.notificationInterval = 1.0
    m.liveVideo.observeField("state", "onVideoState")
    m.liveVideo.observeField("position", "onVideoPosition")
    m.channelDrawer.observeField("channelSelected", "onDrawerSelect")
    m.channelDrawer.observeField("isOpen", "onDrawerOpenChange")
    m.channelDrawer.observeField("tecladoAberto", "onDrawerTeclado")
    m.channelDrawer.observeField("favoritou", "onDrawerFavoritou")
    m.channelDrawer.observeField("focusUpRequested", "onDrawerUp")
    m.channelDrawer.observeField("fontesRequested", "onDrawerFontes")
    m.painelFontes = m.top.findNode("painelFontes")
    m.painelFontes.observeField("escolhido", "onFonteEscolhida")
    m.painelFontes.observeField("aberto", "onFontesAberto")
    m.canais = []
    m.inicioTimer = m.top.findNode("inicioTimer")
    m.inicioTimer.observeField("fire", "onInicio")
    m.indiceAtual = -1
    ' Servidores que só tocaram pelo proxy nesta sessão (aprendido na hora).
    m.pedemProxy = {}
    m.ancora = m.top.findNode("ancora")
    m.vigiaTimer = m.top.findNode("vigiaTimer")
    m.vigiaTimer.observeField("fire", "onVigia")
    m.logoBase = m.top.findNode("logoBase")
    m.logoCor = m.top.findNode("logoCor")
    m.logoCorRecorte = m.top.findNode("logoCorRecorte")
    m.logoTimer = m.top.findNode("logoTimer")
    m.logoTimer.observeField("fire", "onLogoTimer")
    m.esperaParada = m.top.findNode("esperaParada")
    m.esperaParada.observeField("fire", "onEsperaParada")
    m.conteudoPendente = invalid
    m.zapTimer = m.top.findNode("zapTimer")
    m.zapTimer.observeField("fire", "onZap")
    m.holdTimer = m.top.findNode("holdTimer")
    m.holdTimer.observeField("fire", "onHold")
    m.sonoTimer = m.top.findNode("sonoTimer")
    m.sonoTimer.observeField("fire", "onSono")
    m.seloTimer = m.top.findNode("seloTimer")
    m.seloTimerTexto = m.top.findNode("seloTimerTexto")
    m.tiqueSono = m.top.findNode("tiqueSono")
    m.tiqueSono.observeField("fire", "atualizarSeloTimer")
    m.sonoFim = 0
    m.channelDrawer.observeField("menuRequested", "onDrawerMenu")
    m.pinModal.observeField("isUnlocked", "onPinUnlocked")
    m.pinModal.observeField("isOpen", "onPinOpenChange")
    m.top.observeField("focusedChild", "onFocusedChildChange")

    m.favoriteToast = m.top.findNode("favoriteToast")
    m.favoriteToastText = m.top.findNode("favoriteToastText")
    m.favoriteToastTimer = m.top.findNode("favoriteToastTimer")
    m.favoriteToastTimer.observeField("fire", "onFavoriteToastTimer")

    m.currentVariantIndex = 0
    m.tryingProxy = false
    m.encerrado = false
    m.trocandoStream = false
    m.jaTocou = false
    m.ultimoAvanco = 0

    m.numberBuffer = ""
    m.numberTimer = CreateObject("roSGNode", "Timer")
    m.numberTimer.duration = 1.2
    m.numberTimer.repeat = false
    m.numberTimer.observeField("fire", "onNumberTimerFired")
    m.top.appendChild(m.numberTimer)
end sub

sub onPinOpenChange()
    focarAncora()
end sub

sub onFocusedChildChange()
    if m.top.isInFocusChain() and not m.painelFontes.aberto and not m.pinModal.isOpen then
        if m.channelDrawer.isOpen then
            if not m.channelDrawer.isInFocusChain() then m.channelDrawer.setFocus(true)
        else if not m.ancora.hasFocus() then
            m.ancora.setFocus(true)
        end if
    end if
end sub

' O foco só volta para a âncora quando nada está aberto por cima do vídeo.
' Tirar o foco do painel de canais enquanto a pessoa navega nele deixava a
' lista visível mas surda: as setas paravam de responder.
sub focarAncora()
    if m.channelDrawer.isOpen or m.painelFontes.aberto or m.pinModal.isOpen then return
    if not m.ancora.hasFocus() then m.ancora.setFocus(true)
end sub

sub onFavoriteToastTimer()
    m.favoriteToast.visible = false
end sub

sub showFavoriteToast(channelName as String, isFav as Boolean)
    if isFav then
        m.favoriteToastText.text = "Favorito: " + channelName + " nos Favoritos"
    else
        m.favoriteToastText.text = "[-] " + channelName + " removido dos Favoritos"
    end if
    m.favoriteToast.visible = true
    m.favoriteToastTimer.control = "stop"
    m.favoriteToastTimer.control = "start"
end sub

' Cada canal aberto custa rede e decodificador: passando vários seguidos, só o
' último abre de fato. A barra mostra o canal na hora.
sub zapear(passo as Integer)
    if m.encerrado = true then return
    total = m.canais.Count()
    if total = 0 then return
    m.vigiaTimer.control = "stop"
    if m.alvoZap = invalid then m.alvoZap = m.top.currentChannelIndex
    m.alvoZap = (m.alvoZap + passo + total) mod total
    ch = m.canais[m.alvoZap]
    if ch = invalid then return
    if ch.number <> invalid then
        m.zapHud.channelNumber = ch.number.ToStr()
    else
        m.zapHud.channelNumber = (m.alvoZap + 1).ToStr()
    end if
    m.zapHud.channelName = ch.name
    if ch.logo <> invalid then m.zapHud.channelLogo = ch.logo
    if ch.programa <> invalid and ch.programa <> "" then
        m.zapHud.programTitle = ch.programa
    else
        m.zapHud.programTitle = "Ao Vivo"
    end if
    m.zapTimer.control = "stop"
    m.zapTimer.control = "start"
end sub

sub onZap()
    if m.encerrado = true then return
    alvo = m.alvoZap
    m.alvoZap = invalid
    if alvo <> invalid then playChannel(alvo)
end sub

sub onDrawerMenu()
    abrirMenu(m.channelDrawer.menuRequested)
end sub

sub onDrawerFontes()
    abrirFontes(m.channelDrawer.fontesRequested)
end sub

' Painel com as fontes do canal: "Fonte N · qualidade", nunca o endereço.
sub abrirFontes(ch as Object)
    m.modoPainel = "fontes"
    m.canalFontes = ch
    opcoes = []
    for i = 0 to ch.variants.Count() - 1
        o = { titulo: "Fonte " + (i + 1).ToStr() }
        q = ch.variants[i].quality
        if q <> invalid and q <> "Auto" then o.detalhe = q
        opcoes.Push(o)
    end for
    opcoes.Push({ titulo: "Guia de programação", detalhe: "Ver a grade dos canais" })
    m.painelFontes.titulo = "Fontes  ·  " + ch.name
    m.painelFontes.ajuda = "Se a imagem travar, tente outra fonte. Se ela também cair, o app troca sozinho."
    m.liveVideo.translation = [32, 262]
    m.liveVideo.width = 988
    m.liveVideo.height = 556
    m.painelFontes.opcoes = opcoes
    m.painelFontes.aberto = true
    m.top.telaCheia = true
end sub

sub onFontesAberto()
    if m.painelFontes.aberto then return
    m.top.telaCheia = not m.channelDrawer.isOpen
    if m.channelDrawer.isOpen then
        m.liveVideo.translation = [896, 130]
    else
        m.liveVideo.translation = [0, 0]
        m.liveVideo.width = 1920
        m.liveVideo.height = 1080
    end if
    if m.channelDrawer.isOpen then m.channelDrawer.setFocus(true) else m.ancora.setFocus(true)
end sub

' Segurar OK (ou *): tudo o que se pode fazer com o canal, como na TV Box.
sub abrirMenu(ch as Object)
    m.modoPainel = "menu"
    m.canalFontes = ch
    fav = "Favoritar"
    if IsChannelFavorite(ch.name) then fav = "Tirar dos favoritos"
    m.acoes = [
        { id: "canais", titulo: "Canais" },
        { id: "guia", titulo: "Guia de programação" }
    ]
    if m.canalAnterior <> invalid then m.acoes.Push({ id: "anterior", titulo: "Voltar para " + m.canalAnterior })
    m.acoes.Push({ id: "favorito", titulo: fav })
    m.acoes.Push({ id: "audio", titulo: "Áudio e legenda" })
    if ch.variants.Count() > 1 then m.acoes.Push({ id: "fontes", titulo: "Trocar fonte", detalhe: ch.variants.Count().ToStr() + " fontes" })
    m.acoes.Push({ id: "timer", titulo: "Timer (fechar o app)" })
    mostrarPainel(ch.name, "", m.acoes)
end sub

sub mostrarPainel(titulo as String, ajuda as String, opcoes as Object)
    m.painelFontes.titulo = titulo
    m.painelFontes.ajuda = ajuda
    m.painelFontes.opcoes = opcoes
    m.liveVideo.translation = [32, 262]
    m.liveVideo.width = 988
    m.liveVideo.height = 556
    m.painelFontes.aberto = true
    m.top.telaCheia = true
end sub

sub onHold()
    m.holdUsado = true
    channels = m.canais
    if channels <> invalid and m.top.currentChannelIndex >= 0 and m.top.currentChannelIndex < channels.Count() then
        ch = channels[m.top.currentChannelIndex]
        if ch <> invalid then abrirMenu(ch)
    end if
end sub

sub atualizarSeloTimer()
    agora = CreateObject("roDateTime").AsSeconds()
    if m.sonoFim <= agora then
        m.seloTimer.visible = false
        m.tiqueSono.control = "stop"
        return
    end if
    resta = Int((m.sonoFim - agora + 59) / 60)
    m.seloTimerTexto.text = "Fecha em " + resta.ToStr() + " min"
    m.seloTimer.visible = true
end sub

sub onSono()
    m.sonoFim = 0
    atualizarSeloTimer()
    m.liveVideo.control = "stop"
    m.top.sairRequested = true
end sub

sub executarMenu(i as Integer)
    a = m.acoes[i]
    ch = m.canalFontes
    if a.id = "canais" then
        m.painelFontes.aberto = false
        m.channelDrawer.selectedIndex = m.top.currentChannelIndex
        m.channelDrawer.isOpen = true
        m.channelDrawer.setFocus(true)
    else if a.id = "guia" then
        m.painelFontes.aberto = false
        m.top.guiaRequested = true
    else if a.id = "anterior" then
        m.painelFontes.aberto = false
        channels = m.canais
        for c = 0 to channels.Count() - 1
            if channels[c].name = m.canalAnterior then
                playChannel(c)
                exit for
            end if
        end for
    else if a.id = "favorito" then
        ToggleFavoriteChannel(ch.name)
        showFavoriteToast(ch.name, IsChannelFavorite(ch.name))
        m.channelDrawer.atualizar = true
        m.painelFontes.aberto = false
    else if a.id = "fontes" then
        abrirFontes(ch)
    else if a.id = "audio" then
        m.modoPainel = "audio"
        m.faixas = []
        lista = []
        faixas = m.liveVideo.availableAudioTracks
        if faixas <> invalid then
            for f = 0 to faixas.Count() - 1
                t = faixas[f]
                nome = "Áudio " + (f + 1).ToStr()
                if t.Language <> invalid and t.Language <> "" then nome = "Áudio: " + t.Language
                lista.Push({ titulo: nome })
                m.faixas.Push({ tipo: "audio", valor: t.Track })
            end for
        end if
        legendas = m.liveVideo.availableSubtitleTracks
        if legendas <> invalid then
            for f = 0 to legendas.Count() - 1
                t = legendas[f]
                nome = "Legenda " + (f + 1).ToStr()
                if t.Language <> invalid and t.Language <> "" then nome = "Legenda: " + t.Language
                lista.Push({ titulo: nome })
                m.faixas.Push({ tipo: "legenda", valor: t.TrackName })
            end for
        end if
        lista.Push({ titulo: "Sem legenda" })
        m.faixas.Push({ tipo: "legenda", valor: "" })
        mostrarPainel("Áudio e legenda", "", lista)
    else if a.id = "timer" then
        m.modoPainel = "timer"
        m.minutos = [0, 30, 60, 90, 120]
        lista = [{ titulo: "Desligado" }]
        for each q in [30, 60, 90, 120]
            lista.Push({ titulo: q.ToStr() + " minutos" })
        end for
        mostrarPainel("Fechar o app em", "", lista)
    end if
end sub

sub onFonteEscolhida()
    i = m.painelFontes.escolhido
    if m.modoPainel = "menu" then
        executarMenu(i)
        return
    else if m.modoPainel = "timer" then
        m.painelFontes.aberto = false
        m.sonoTimer.control = "stop"
        m.sonoFim = 0
        if m.minutos[i] > 0 then
            m.sonoTimer.duration = m.minutos[i] * 60
            m.sonoTimer.control = "start"
            m.sonoFim = CreateObject("roDateTime").AsSeconds() + m.minutos[i] * 60
            m.tiqueSono.control = "start"
        end if
        atualizarSeloTimer()
        return
    else if m.modoPainel = "audio" then
        f = m.faixas[i]
        m.painelFontes.aberto = false
        if f.tipo = "audio" then
            m.liveVideo.audioTrack = f.valor
        else if f.valor = "" then
            m.liveVideo.globalCaptionMode = "Off"
        else
            m.liveVideo.globalCaptionMode = "On"
            m.liveVideo.subtitleTrack = f.valor
        end if
        return
    end if
    ch = m.canalFontes
    m.painelFontes.aberto = false
    if i >= ch.variants.Count() then
        m.top.guiaRequested = true
        return
    end if
    channels = m.canais
    for c = 0 to channels.Count() - 1
        if channels[c].name = ch.name then
            m.indiceAtual = c
            m.top.currentChannelIndex = c
            exit for
        end if
    end for
    m.currentVariantIndex = i
    m.tryingProxy = false
    m.formatoTrocado = false
    m.reconexoes = 0
    playCurrentVariant()
    if m.channelDrawer.isOpen then m.channelDrawer.isOpen = false
end sub

sub onDrawerTeclado()
    m.liveVideo.visible = not m.channelDrawer.tecladoAberto
end sub

sub onDrawerFavoritou()
    nome = m.channelDrawer.favoritou
    if nome <> "" then showFavoriteToast(nome, IsChannelFavorite(nome))
end sub

sub onDrawerUp()
    m.top.focusUpRequested = true
end sub

sub onDrawerOpenChange()
    m.liveVideo.visible = true
    ' A barra do canal não aparece por cima do painel.
    m.zapHud.visible = not m.channelDrawer.isOpen
    if m.channelDrawer.isOpen then
        m.top.telaCheia = false
        m.liveVideo.translation = [896, 130]
        m.liveVideo.width = 988
        m.liveVideo.height = 556
        m.bufferingGroup.translation = [1240, 400]
    else
        m.top.telaCheia = true
        m.liveVideo.translation = [0, 0]
        m.liveVideo.width = 1920
        m.liveVideo.height = 1080
        m.bufferingGroup.translation = [840, 500]
        ' A lista escondida ficava com o foco: comia as setas e o OK trocava de canal.
        m.ancora.setFocus(true)
    end if
end sub

' A árvore vem pronta e por referência: aqui só se monta a lista de ponteiros
' para o zapping, na ordem dos números.
sub onArvore()
    if m.encerrado = true then return
    arvore = m.top.arvore
    if arvore = invalid then return
    ' roArray.SortBy só ordena arrays associativos: com nós a ordem ficava a das
    ' seções e o índice do zapping não batia com o número do canal.
    soltos = []
    total = 0
    for i = 0 to arvore.getChildCount() - 1
        total = total + arvore.getChild(i).getChildCount()
    end for
    porNumero = CreateObject("roArray", total, true)
    for i = 0 to arvore.getChildCount() - 1
        secao = arvore.getChild(i)
        for j = 0 to secao.getChildCount() - 1
            c = secao.getChild(j)
            if c <> invalid then
                n = c.number
                if n <> invalid and n >= 1 and n <= total and porNumero[n - 1] = invalid then
                    porNumero[n - 1] = c
                else
                    soltos.Push(c)
                end if
            end if
        end for
    end for
    nos = []
    for each c in porNumero
        if c <> invalid then nos.Push(c)
    end for
    nos.Append(soltos)
    m.canais = nos
    m.channelDrawer.selectedIndex = m.top.currentChannelIndex
    m.channelDrawer.arvore = arvore
    if m.iniciado = true then
        updateHUDInfo()
        return
    end if
    if nos.Count() > 0 then
        m.iniciado = true
        if m.top.openDrawerOnLoad then
            m.channelDrawer.isOpen = true
            m.channelDrawer.setFocus(true)
            m.zapHud.visible = false
            m.top.openDrawerOnLoad = false
        end if
        ' O painel aparece antes: o vídeo entra no quadro seguinte.
        m.inicioTimer.control = "start"
    else if m.top.openDrawerOnLoad then
        m.channelDrawer.isOpen = true
        m.channelDrawer.setFocus(true)
        m.zapHud.visible = false
    end if
end sub

sub onInicio()
    if m.encerrado = true then return
    playChannel(m.top.currentChannelIndex)
end sub

sub onChannelIndexChange()
    if m.encerrado = true then return
    ' Quem já está trocando de canal grava o índice antes: sem isto, o canal abria duas vezes.
    if m.top.currentChannelIndex <> m.indiceAtual then playChannel(m.top.currentChannelIndex)
end sub

sub playChannel(index as Integer)
    if m.encerrado = true or m.liveVideo = invalid then return
    channels = m.canais
    if channels = invalid or channels.Count() = 0 then return
    if index < 0 then index = channels.Count() - 1
    if index >= channels.Count() then index = 0
    m.indiceAtual = index
    if m.top.currentChannelIndex <> index then
        m.top.currentChannelIndex = index
    end if

    ch = channels[index]
    if ch = invalid then return

    ' Verifica se é canal adulto / protegido
    if ch.category <> invalid and (ch.category = "Adultos" or ch.category = "Adulto") then
        if not m.isParentalUnlocked then
            m.pinModal.isOpen = true
            m.trocandoStream = true
            m.liveVideo.control = "pause"
            m.liveVideo.control = "stop"
            m.liveVideo.content = invalid
            m.trocandoStream = false
            return
        end if
    end if

    if m.ultimoCanal <> invalid and m.ultimoCanal <> ch.name then m.canalAnterior = m.ultimoCanal
    m.ultimoCanal = ch.name
    AddHistory("channel", ch)
    m.currentVariantIndex = 0
    m.tryingProxy = false
    m.formatoTrocado = false
    m.reconexoes = 0
    m.vigiaTimer.control = "stop"
    updateHUDInfo()
    playCurrentVariant()
end sub

sub playCurrentVariant()
    if m.encerrado = true or m.liveVideo = invalid then return
    channels = m.canais
    if channels = invalid or m.top.currentChannelIndex >= channels.Count() then return
    ch = channels[m.top.currentChannelIndex]
    if ch = invalid or ch.variants = invalid or ch.variants.Count() = 0 then
        m.bufferingGroup.visible = false
        if ch <> invalid then m.zapHud.channelName = ch.name + " (Sem sinal)"
        m.vigiaTimer.control = "stop"
        m.liveVideo.control = "stop"
        m.liveVideo.content = invalid
        focarAncora()
        return
    end if

    if m.currentVariantIndex >= ch.variants.Count() then
        ' Todas as fontes foram esgotadas
        m.bufferingGroup.visible = false
        m.zapHud.channelName = ch.name + " (Sem sinal)"
        m.vigiaTimer.control = "stop"
        m.liveVideo.control = "stop"
        m.liveVideo.content = invalid
        focarAncora()
        return
    end if

    v = ch.variants[m.currentVariantIndex]
    if v = invalid or v.url = invalid then
        tryNextVariant()
        return
    end if
    rawUrl = v.url.Trim()
    if rawUrl = "" then
        tryNextVariant()
        return
    end if

    playUrl = rawUrl
    hasReferer = (v.referer <> invalid and v.referer <> "")
    hasUa = (v.userAgent <> invalid and v.userAgent <> "")
    lowerRaw = LCase(rawUrl)
    isTxt = (Instr(1, lowerRaw, ".txt") > 0)

    servidor = ""
    partesUrl = rawUrl.Split("/")
    if partesUrl.Count() >= 3 then servidor = partesUrl[2]

    ' Sem proxy (3.3): o Roku toca direto, com Referer e User-Agent nos cabeçalhos
    ' do vídeo (abaixo). Endereço que já venha embrulhado no proxy antigo é desembrulhado.
    playUrl = DesembrulharProxy(rawUrl)

    content = CreateObject("roSGNode", "ContentNode")
    content.url = playUrl
    content.title = ch.name
    formato = formatoDoFluxo(rawUrl)
    if m.formatoTrocado = true then
        if formato = "ts" then formato = "hls" else formato = "ts"
    end if
    content.streamFormat = formato
    content.live = true

    headers = []
    if hasReferer then headers.Push("Referer: " + v.referer)
    if hasUa then
        headers.Push("User-Agent: " + v.userAgent)
    else
        headers.Push("User-Agent: Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36")
    end if
    content.HttpHeaders = headers

    m.jaTocou = false
    m.ultimoAvanco = CreateObject("roDateTime").AsSeconds()
    m.bufferingGroup.visible = true
    iniciarLogoCarregando(ch)
    m.servidorAtual = servidor
    ' Fonte que não abre nem dá erro não pode prender o canal.
    m.vigiaTimer.control = "stop"
    m.vigiaTimer.control = "start"
    focarAncora()

    ' Troca de canal em aparelho de 512 MB: abrir o fluxo novo com o decodificador
    ' ainda preso ao anterior é o que travava a imagem e os botões. A Roku manda
    ' parar e esperar o estado "stopped" antes de dar o conteúdo seguinte; se a
    ' confirmação não vier em 1 s, segue assim mesmo.
    m.conteudoPendente = content
    estado = m.liveVideo.state
    if estado = "playing" or estado = "buffering" or estado = "paused" then
        m.trocandoStream = true
        m.liveVideo.control = "stop"
        m.esperaParada.control = "stop"
        m.esperaParada.control = "start"
    else
        abrirConteudoPendente()
    end if
end sub

' Logo do canal em cinza que ganha cor da esquerda para a direita até o vídeo
' começar. Sem medida real de progresso, a cor sobe rápido e desacelera (0 a
' 92 % em ~12 s); o grupo some quando o vídeo toca e a imagem já está quase cheia.
sub iniciarLogoCarregando(ch as Object)
    uri = "pkg:/images/icon_hd.png"
    if ch <> invalid and ch.logo <> invalid and ch.logo <> "" then uri = ch.logo
    m.logoBase.uri = uri
    m.logoCor.uri = uri
    m.logoInicio = CreateObject("roTimespan")
    m.logoInicio.Mark()
    m.logoCorRecorte.clippingRect = [0, 0, 0, 160]
    m.logoTimer.control = "stop"
    m.logoTimer.control = "start"
end sub

sub onLogoTimer()
    if m.bufferingGroup.visible = false or m.logoInicio = invalid then
        m.logoTimer.control = "stop"
        return
    end if
    t = m.logoInicio.TotalMilliseconds() / 4000.0
    ' 1 - e^(-t): sobe rápido e desacelera perto do fim.
    p = 0.92 * (1.0 - Exp(-t))
    m.logoCorRecorte.clippingRect = [0, 0, Int(160 * p), 160]
end sub

sub abrirConteudoPendente()
    m.esperaParada.control = "stop"
    content = m.conteudoPendente
    m.conteudoPendente = invalid
    if content = invalid or m.encerrado = true then
        m.trocandoStream = false
        return
    end if
    m.trocandoStream = true
    m.liveVideo.mute = false
    m.liveVideo.content = content
    m.liveVideo.control = "play"
    m.trocandoStream = false
end sub

sub onEsperaParada()
    if m.conteudoPendente <> invalid then abrirConteudoPendente()
end sub

' O formato sai do endereço original (o do proxy leva o original na query).
' Lista de provedor (Xtream) entrega canal em .ts puro: declarado como HLS, o
' Roku tenta ler o vídeo como playlist e o canal nunca abre.
function formatoDoFluxo(url as String) as String
    caminho = LCase(url)
    q = Instr(1, caminho, "?")
    if q > 0 then caminho = Left(caminho, q - 1)
    if Right(caminho, 4) = ".mpd" then return "dash"
    if Right(caminho, 4) = ".mp4" then return "mp4"
    if Right(caminho, 3) = ".ts" then return "ts"
    if Right(caminho, 5) = ".m3u8" or Right(caminho, 4) = ".m3u" then return "hls"
    ' Sem extensão e terminando no número do canal (http://host/usuario/senha/123
    ' ou /live/...): é o padrão do Xtream, que entrega MPEG-TS. Tratado como HLS,
    ' o Roku lia o vídeo sem fim como se fosse playlist e o aparelho travava.
    partes = caminho.Split("/")
    if partes.Count() > 0 then
        ultimo = partes[partes.Count() - 1]
        if ultimo <> "" and soDigitos(ultimo) then return "ts"
    end if
    return "hls"
end function

function soDigitos(t as String) as Boolean
    for i = 1 to Len(t)
        c = Asc(Mid(t, i, 1))
        if c < 48 or c > 57 then return false
    end for
    return true
end function

' Endereço sem extensão: o formato é um palpite. Se falhar, vale tentar o outro
' antes de gastar o proxy ou pular de fonte.
function formatoIncerto(url as String) as Boolean
    caminho = LCase(url)
    q = Instr(1, caminho, "?")
    if q > 0 then caminho = Left(caminho, q - 1)
    for each ext in [".mpd", ".mp4", ".ts", ".m3u8", ".m3u"]
        if Right(caminho, Len(ext)) = ext then return false
    end for
    return true
end function

sub onVigia()
    if m.encerrado = true or m.liveVideo = invalid then return
    channels = m.canais
    if channels = invalid or m.top.currentChannelIndex >= channels.Count() then return
    ch = channels[m.top.currentChannelIndex]
    if ch = invalid or ch.variants = invalid then return

    if m.liveVideo.state <> "playing" then
        if m.currentVariantIndex < ch.variants.Count() then
            tryNextVariant()
        else
            m.bufferingGroup.visible = false
            m.zapHud.channelName = ch.name + " (Sem sinal)"
            m.vigiaTimer.control = "stop"
            m.liveVideo.control = "stop"
            m.liveVideo.content = invalid
            focarAncora()
        end if
    end if
end sub

sub onPinUnlocked()
    if m.encerrado = true then return
    if m.pinModal.isUnlocked then
        m.isParentalUnlocked = true
        playChannel(m.top.currentChannelIndex)
    end if
end sub

sub updateHUDInfo()
    if m.encerrado = true then return
    channels = m.canais
    if channels = invalid or m.top.currentChannelIndex >= channels.Count() then return
    ch = channels[m.top.currentChannelIndex]
    if ch = invalid then return

    if ch.number <> invalid then
        m.zapHud.channelNumber = ch.number.ToStr()
    else
        m.zapHud.channelNumber = (m.top.currentChannelIndex + 1).ToStr()
    end if
    m.zapHud.channelName = ch.name
    if ch.logo <> invalid then m.zapHud.channelLogo = ch.logo

    if ch.programa <> invalid and ch.programa <> "" then
        m.zapHud.programTitle = ch.programa
        agora = CreateObject("roDateTime").AsSeconds()
        pct = 0.5
        if ch.fim > ch.ini then pct = (agora - ch.ini) / (ch.fim - ch.ini)
        m.zapHud.programProgress = pct
        m.zapHud.linhaHora = "faltam " + Int((ch.fim - agora) / 60).ToStr() + " min"
    else
        m.zapHud.programTitle = "Ao Vivo"
        m.zapHud.programProgress = 0.5
    end if
end sub

sub onVideoPosition()
    if m.encerrado = true or m.liveVideo = invalid then return
    if m.liveVideo.state = "playing" then
        m.jaTocou = true
        m.ultimoAvanco = CreateObject("roDateTime").AsSeconds()
        m.bufferingGroup.visible = false
    end if
end sub

sub onVideoState()
    if m.encerrado = true or m.liveVideo = invalid then return
    state = m.liveVideo.state
    ' O decodificador confirmou que parou: agora sim abre o canal seguinte.
    if m.conteudoPendente <> invalid and (state = "stopped" or state = "none" or state = "finished" or state = "error") then
        abrirConteudoPendente()
        return
    end if
    if m.trocandoStream = true then return
    if state = "playing" then
        m.jaTocou = true
        m.reconexoes = 0
        m.ultimoAvanco = CreateObject("roDateTime").AsSeconds()
        m.bufferingGroup.visible = false
        m.vigiaTimer.control = "stop"
        ' Só pelo proxy abriu: os próximos canais deste servidor vão direto a ele.
        if m.tryingProxy and m.servidorAtual <> invalid and m.servidorAtual <> "" then
            m.pedemProxy[m.servidorAtual] = true
        end if
    else if state = "buffering" then
        m.bufferingGroup.visible = true
        m.vigiaTimer.control = "stop"
        m.vigiaTimer.control = "start"
    else if state = "finished" then
        m.bufferingGroup.visible = false
        ' Ao vivo que "termina" é queda: reconecta, mas sem laço infinito de
        ' para-e-toca (cada volta ocupa a rede e o decodificador do aparelho).
        if m.reconexoes = invalid then m.reconexoes = 0
        if m.jaTocou and m.reconexoes < 3 then
            m.reconexoes = m.reconexoes + 1
            playCurrentVariant()
        else
            tryNextVariant()
        end if
    else if state = "error" then
        m.bufferingGroup.visible = false
        tryNextVariant()
    end if
end sub

sub tryNextVariant()
    if m.encerrado = true or m.liveVideo = invalid then return
    channels = m.canais
    if channels = invalid or m.top.currentChannelIndex >= channels.Count() then return
    ch = channels[m.top.currentChannelIndex]
    if ch = invalid or ch.variants = invalid or ch.variants.Count() = 0 then
        m.bufferingGroup.visible = false
        if ch <> invalid then m.zapHud.channelName = ch.name + " (Sem sinal)"
        m.vigiaTimer.control = "stop"
        m.liveVideo.control = "stop"
        m.liveVideo.content = invalid
        focarAncora()
        return
    end if

    if m.currentVariantIndex >= ch.variants.Count() then
        m.bufferingGroup.visible = false
        m.zapHud.channelName = ch.name + " (Sem sinal)"
        m.vigiaTimer.control = "stop"
        m.liveVideo.control = "stop"
        m.liveVideo.content = invalid
        focarAncora()
        return
    end if

    rawUrl = ""
    if m.currentVariantIndex < ch.variants.Count() and ch.variants[m.currentVariantIndex].url <> invalid then
        rawUrl = LCase(ch.variants[m.currentVariantIndex].url.Trim())
    end if
    ehHttp = (Left(rawUrl, 7) = "http://")

    ' Endereço sem extensão: antes de tudo, o outro formato (TS <-> HLS).
    if rawUrl <> "" and m.formatoTrocado <> true and formatoIncerto(rawUrl) then
        m.formatoTrocado = true
        playCurrentVariant()
        return
    end if


    ' Avança para a próxima fonte da lista
    m.currentVariantIndex = m.currentVariantIndex + 1
    m.tryingProxy = false
    m.formatoTrocado = false
    m.reconexoes = 0
    playCurrentVariant()
end sub

sub onDrawerSelect()
    if m.encerrado = true then return
    sel = m.channelDrawer.channelSelected
    if sel <> invalid then
        channels = m.canais
        for i = 0 to channels.Count() - 1
            if channels[i].name = sel.name then
                if i <> m.top.currentChannelIndex then playChannel(i)
                m.channelDrawer.isOpen = false
                exit for
            end if
        end for
    end if
end sub

sub onNumberTimerFired()
    if m.encerrado = true then return
    if m.numberBuffer <> "" then
        targetNum = Val(m.numberBuffer)
        m.currentVariantIndex = 0
        m.tryingProxy = false
        m.numberBuffer = ""
        channels = m.canais
        if channels <> invalid then
            for i = 0 to channels.Count() - 1
                if channels[i].number = targetNum then
                    playChannel(i)
                    exit for
                end if
            end for
        end if
    end if
end sub

function onKeyEvent(key as String, press as Boolean) as Boolean
    if press then m.channelDrawer.depura = "TELA recebeu: " + key + "  (painel aberto=" + m.channelDrawer.isOpen.ToStr() + ")"
    ' OK curto mostra a barra do canal; segurado, abre o menu.
    if key = "OK" and not press then
        if m.okSolto = true then
            m.okSolto = false
            m.holdTimer.control = "stop"
            if not m.holdUsado then m.zapHud.callFunc("alternar")
            return true
        end if
        return false
    end if
    if not press then return false

    if m.pinModal.isOpen then return false
    if m.channelDrawer.isOpen then return false
    if m.painelFontes.aberto then return false

    if key = "right" then
        channels = m.canais
        if channels <> invalid and m.top.currentChannelIndex >= 0 and m.top.currentChannelIndex < channels.Count() then
            ch = channels[m.top.currentChannelIndex]
            if ch <> invalid then abrirFontes(ch)
        end if
        return true
    end if

    ' Zapping de canais (Cima/Baixo)
    if key = "up" then
        zapear(-1)
        return true
    else if key = "down" then
        zapear(1)
        return true
    else if key = "OK" then
        m.holdUsado = false
        m.okSolto = true
        m.holdTimer.control = "start"
        return true
    else if key = "left" then
        ' Abre o painel de canais
        m.channelDrawer.selectedIndex = m.top.currentChannelIndex
        m.channelDrawer.isOpen = true
        m.channelDrawer.setFocus(true)
        return true
    else if key = "back" then
        ' Voltar na tela cheia sai do Ao vivo; o painel já tratou Voltar quando aberto.
        m.top.homeRequested = true
        return true
    end if

    if key = "options" then
        onHold()
        return true
    end if

    ' Botão Replay ou Play para favoritar / desfavoritar canal
    if key = "replay" or key = "play" then
        channels = m.canais
        if channels <> invalid and m.top.currentChannelIndex < channels.Count() then
            ch = channels[m.top.currentChannelIndex]
            ToggleFavoriteChannel(ch.name)
            isFav = IsChannelFavorite(ch.name)
            showFavoriteToast(ch.name, isFav)
            return true
        end if
    end if

    ' Dígitos 0-9
    validDigits = "0123456789"
    if Instr(1, validDigits, key) > 0 then
        m.numberBuffer = m.numberBuffer + key
        m.zapHud.channelNumber = m.numberBuffer
        m.zapHud.channelName = "Sintonizando..."
        m.numberTimer.control = "stop"
        m.numberTimer.control = "start"
        return true
    end if

    return false
end function

sub cleanUp()
    m.encerrado = true
    m.trocandoStream = true
    if m.inicioTimer <> invalid then m.inicioTimer.control = "stop"
    m.conteudoPendente = invalid
    if m.esperaParada <> invalid then m.esperaParada.control = "stop"
    if m.vigiaTimer <> invalid then m.vigiaTimer.control = "stop"
    if m.zapTimer <> invalid then m.zapTimer.control = "stop"
    if m.holdTimer <> invalid then m.holdTimer.control = "stop"
    if m.sonoTimer <> invalid then m.sonoTimer.control = "stop"
    if m.numberTimer <> invalid then m.numberTimer.control = "stop"
    if m.favoriteToastTimer <> invalid then m.favoriteToastTimer.control = "stop"
    if m.liveVideo <> invalid then
        m.liveVideo.unobserveField("state")
        m.liveVideo.unobserveField("position")
        m.liveVideo.mute = true
        m.liveVideo.control = "pause"
        m.liveVideo.control = "stop"
        m.liveVideo.content = CreateObject("roSGNode", "ContentNode")
        m.liveVideo.control = "stop"
        m.liveVideo.content = invalid
        m.liveVideo.visible = false
    end if
    if m.zapHud <> invalid then m.zapHud.visible = false
end sub
