' ====================================================================
' The Original TV - HeroBanner (BrightScript)
' Cabeçalho que acompanha o foco: nome, dados e sinopse do item em foco.
' ====================================================================

sub init()
    m.backdropPoster = m.top.findNode("backdropPoster")
    m.titleLabel = m.top.findNode("titleLabel")
    m.genreLabel = m.top.findNode("genreLabel")
    m.overviewLabel = m.top.findNode("overviewLabel")
    m.eyebrowLabel = m.top.findNode("eyebrowLabel")
end sub

function textoDe(item as Object, campo as String) as String
    v = item[campo]
    if v = invalid then return ""
    return v.ToStr()
end function

sub onItemChange()
    item = m.top.featuredItem
    if item = invalid then return
    ' Mesmo item de novo: não refaz textos nem baixa a imagem outra vez.
    assinatura = textoDe(item, "title") + "|" + textoDe(item, "eyebrow") + "|" + textoDe(item, "backdrop") + textoDe(item, "poster") + "|" + textoDe(item, "overview")
    if m.assinatura = assinatura then return
    m.assinatura = assinatura

    m.titleLabel.text = textoDe(item, "title")
    eyebrow = textoDe(item, "eyebrow")
    if eyebrow = "" then eyebrow = "Destaque do catálogo"
    m.eyebrowLabel.text = UCase(eyebrow)
    m.top.findNode("veu").visible = item.semFundo <> true
    if item.semFundo = true then
        if m.backdropPoster.uri <> "" then m.backdropPoster.uri = ""
    else if textoDe(item, "backdrop") <> "" then
        if m.backdropPoster.uri <> item.backdrop then m.backdropPoster.uri = item.backdrop
    else if textoDe(item, "poster") <> "" then
        if m.backdropPoster.uri <> item.poster then m.backdropPoster.uri = item.poster
    end if

    dados = []
    if textoDe(item, "year") <> "" then dados.Push(textoDe(item, "year"))
    if textoDe(item, "genres") <> "" then dados.Push(textoDe(item, "genres"))
    if textoDe(item, "rating") <> "" then dados.Push("Nota " + textoDe(item, "rating"))
    m.genreLabel.text = dados.Join("  ·  ")
    m.overviewLabel.text = textoDe(item, "overview")
end sub
