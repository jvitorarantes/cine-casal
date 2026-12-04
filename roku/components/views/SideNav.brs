' ====================================================================
' The Original TV para Roku 2.0 - SideNav (menu lateral)
' Início, Filmes e séries, Ao vivo, Minha lista, Pesquisa, Configurações.
' Cima/baixo escolhem, OK abre, direita volta o foco para a tela.
' ====================================================================

sub init()
    m.itemKeys = ["home", "vod", "live", "favorites", "historico", "search", "settings"]
    m.pillFoco = m.top.findNode("pillFoco")
    m.fundos = []
    m.icones = []
    m.rotulos = []
    for i = 0 to 6
        m.fundos.Push(m.top.findNode("fundo_" + i.ToStr()))
        m.icones.Push(m.top.findNode("icon_" + i.ToStr()))
        m.rotulos.Push(m.top.findNode("label_" + i.ToStr()))
    end for
    m.estado = []
    m.focusedIndex = 0
    m.top.observeField("focusedChild", "onFocusedChildChange")
    updateVisuals()
end sub

sub onFocusedChildChange()
    if m.top.hasFocus() then m.focusedIndex = m.top.selectedIndex
    updateVisuals()
end sub

sub onIndexChange()
    m.focusedIndex = m.top.selectedIndex
    updateVisuals()
end sub

sub updateVisuals()
    atual = m.top.selectedIndex
    alvo = m.focusedIndex
    temFoco = m.top.hasFocus()
    ' Evita refazer tudo a cada tecla: só mexe se algo mudou.
    chave = atual.ToStr() + "|" + alvo.ToStr() + "|" + temFoco.ToStr()
    if m.chave = chave then return
    m.chave = chave
    m.pillFoco.translation = [20, 150 + alvo * 76]
    m.pillFoco.visible = temFoco
    for i = 0 to 6
        corTexto = "#AAB8AE"
        mostrarFundo = false
        if i = atual then
            corTexto = "#FFE8B8"
            mostrarFundo = true
        end if
        if temFoco and i = alvo then
            corTexto = "#08110C"
            mostrarFundo = false
        end if
        if m.fundos[i].visible <> mostrarFundo then m.fundos[i].visible = mostrarFundo
        if m.estado.Count() < 7 or m.estado[i] <> corTexto then
            m.icones[i].blendColor = corTexto
            m.rotulos[i].color = corTexto
            if m.estado.Count() < 7 then m.estado.Push(corTexto) else m.estado[i] = corTexto
        end if
    end for
end sub

function onKeyEvent(key as String, press as Boolean) as Boolean
    if not press then return false
    if key = "up" then
        if m.focusedIndex > 0 then
            m.focusedIndex = m.focusedIndex - 1
            updateVisuals()
        end if
        return true
    else if key = "down" then
        if m.focusedIndex < 6 then
            m.focusedIndex = m.focusedIndex + 1
            updateVisuals()
        end if
        return true
    else if key = "OK" then
        m.top.selectedIndex = m.focusedIndex
        m.top.itemSelected = m.itemKeys[m.focusedIndex]
        return true
    else if key = "right" then
        m.top.focusRightRequested = true
        return true
    else if key = "left" then
        return true
    end if
    return false
end function
