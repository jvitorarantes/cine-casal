' ====================================================================
' The Original TV - HistoricoScreen (BrightScript)
' Tela dedicada de Histórico idêntica ao Android TV Box (Aba.FAVORITOS)
' ====================================================================

sub init()
    m.favoritesRowList = m.top.findNode("favoritesRowList")
    m.emptyState = m.top.findNode("emptyState")
    m.countLabel = m.top.findNode("countLabel")

    m.favoritesRowList.observeField("rowItemSelected", "onRowItemSelected")
    m.top.observeField("focusedChild", "onFocusedChildChange")
    refreshHistorico()
end sub

sub onFocusedChildChange()
    if m.top.isInFocusChain() and not m.favoritesRowList.isInFocusChain() then
        if m.favoritesRowList.visible and m.favoritesRowList.content <> invalid and m.favoritesRowList.content.getChildCount() > 0 then
            m.favoritesRowList.setFocus(true)
        end if
    end if
end sub

sub refreshHistorico()
    hist = LoadHistory()
    hasAny = (hist.Count() > 0)
    m.emptyState.visible = not hasAny
    m.favoritesRowList.visible = hasAny
    m.countLabel.text = hist.Count().ToStr() + " itens"
    if not hasAny then return

    rootNode = CreateObject("roSGNode", "ContentNode")
    rowVod = invalid
    rowCh = invalid
    canais = m.top.channels
    for each h in hist
        if h.kind = "channel" then
            if canais <> invalid then
                for each ch in canais
                    if ch.name = h.title then
                        if rowCh = invalid then
                            rowCh = rootNode.CreateChild("ContentNode")
                            rowCh.title = "Canais assistidos"
                        end if
                        n = rowCh.CreateChild("ContentNode")
                        n.title = ch.name
                        if ch.logo <> invalid and ch.logo <> "" then n.hdPosterUrl = ch.logo
                        n.addFields({ itemType: "channel", rawChannel: ch })
                        exit for
                    end if
                end for
            end if
        else
            if rowVod = invalid then
                rowVod = rootNode.CreateChild("ContentNode")
                rowVod.title = "Filmes e séries assistidos"
            end if
            n = rowVod.CreateChild("ContentNode")
            n.title = h.title + rotuloEpisodio(h)
            if h.poster <> invalid and h.poster <> "" then n.hdPosterUrl = h.poster
            n.addFields({ itemType: "vod", rawVod: h })
        end if
    end for
    if rootNode.getChildCount() = 0 then
        m.emptyState.visible = true
        m.favoritesRowList.visible = false
        return
    end if
    AjustarFileiras(m.favoritesRowList, rootNode)
    m.favoritesRowList.content = rootNode
end sub

sub onRowItemSelected()
    coords = m.favoritesRowList.rowItemSelected
    rowIndex = coords[0]
    colIndex = coords[1]

    root = m.favoritesRowList.content
    if root <> invalid and rowIndex < root.getChildCount() then
        row = root.getChild(rowIndex)
        if row <> invalid and colIndex < row.getChildCount() then
            node = row.getChild(colIndex)
            if node <> invalid then
                if node.itemType = "channel" and node.rawChannel <> invalid then
                    m.top.tuneRequested = node.rawChannel
                else if node.itemType = "vod" and node.rawVod <> invalid then
                    m.top.itemSelected = node.rawVod
                end if
            end if
        end if
    end if
end sub

function onKeyEvent(key as String, press as Boolean) as Boolean
    if not press then return false

    if key = "up" then
        if m.favoritesRowList.isInFocusChain() then
            rowFocused = m.favoritesRowList.rowItemFocused
            if rowFocused <> invalid and rowFocused.Count() > 0 and rowFocused[0] = 0 then
                m.top.focusUpRequested = true
                return true
            end if
        else
            m.top.focusUpRequested = true
            return true
        end if
    else if key = "left" then
        return false ' sobe para o menu lateral (MainScene)
    else if key = "back" then
        return false ' Bubbles to MainScene
    end if

    return false
end function

sub cleanUp()
end sub

' Onde a pessoa parou: "· T2 E5 · 23 min" (do progresso salvo; senão o último episódio tocado).
function rotuloEpisodio(h as Object) as String
    sea = 0
    ep = 0
    posSeg = 0
    p = GetVODProgress(h.title)
    if p <> invalid and p.season <> invalid and p.season > 0 then
        sea = p.season
        ep = p.episode
        if p.position <> invalid then posSeg = p.position
    else if h.season <> invalid and h.season > 0 then
        sea = h.season
        ep = h.episode
    else if p <> invalid and p.position <> invalid then
        posSeg = p.position
    end if
    r = ""
    if sea > 0 then r = " · T" + sea.ToStr() + " E" + ep.ToStr()
    if posSeg >= 60 then
        r = r + " · " + Int(posSeg / 60).ToStr() + " min"
    end if
    return r
end function
