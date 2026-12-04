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
        m.titulo.color = "#08110C" : m.valor.color = "#2B3B31"
    else
        m.titulo.color = "#FFFFFF" : m.valor.color = "#AAB8AE"
    end if
end sub
