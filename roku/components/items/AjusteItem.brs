sub init()
    m.fundo = m.top.findNode("fundo")
    m.titulo = m.top.findNode("titulo")
    m.valor = m.top.findNode("valor")
end sub

sub onConteudo()
    c = m.top.itemContent
    if c = invalid then return
    m.titulo.text = c.title
    m.valor.text = c.description
end sub

sub onFoco()
    f = m.top.focusPercent > 0.5 and m.top.listHasFocus
    m.fundo.visible = f
    if f then
        m.titulo.color = "#090B12" : m.valor.color = "#292C3A"
    else
        m.titulo.color = "#FFFFFF" : m.valor.color = "#A2A5B5"
    end if
end sub
