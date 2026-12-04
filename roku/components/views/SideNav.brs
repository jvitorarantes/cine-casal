' ====================================================================
' The Original TV para Roku 2.0 - SideNav (menu lateral)
' Início, Filmes, Séries, Ao vivo, Minha lista, Pesquisa, Configurações.
' Cima/baixo escolhem, OK abre, direita volta o foco para a tela.
' ====================================================================

sub init()
    m.itemKeys = ["home", "filmes", "series", "live", "favorites", "search", "settings"]
    m.pillFoco = m.top.findNode("pillFoco")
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
    m.pillFoco.translation = [20, 150 + alvo * 76]
    m.pillFoco.visible = temFoco
    for i = 0 to 6
        corTexto = "#A2A5B5"
        mostrarFundo = false
        if i = atual then
            corTexto = "#D8C9FF"
            mostrarFundo = true
        end if
        if temFoco and i = alvo then
            corTexto = "#090B12"
            mostrarFundo = false
        end if
        m.top.findNode("fundo_" + i.ToStr()).visible = mostrarFundo
        m.top.findNode("icon_" + i.ToStr()).blendColor = corTexto
        m.top.findNode("label_" + i.ToStr()).color = corTexto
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
    end if
    return false
end function
