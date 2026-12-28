' ====================================================================
' The Original TV - Storage & Preferences (Roku Registry Section)
' Persistência nativa de configurações, progresso e favoritos
' ====================================================================

function GetRegistry() as Object
    return CreateObject("roRegistrySection", "original_tv")
end function

function NormalizarEnderecoOriginal(url as Dynamic) as String
    if url = invalid then return ""
    u = url.ToStr().Trim()
    if u = "" then return ""
    l = LCase(u)
    esquema = "https://"
    resto = u
    if Left(l, 7) = "http://" then
        esquema = "http://"
        resto = Mid(u, 8)
    else if Left(l, 8) = "https://" then
        esquema = "https://"
        resto = Mid(u, 9)
    end if
    u = esquema + resto
    l = LCase(u)
    if Instr(1, l, ".m3u") > 0 or Instr(1, l, "get.php") > 0 or Instr(1, l, "type=m3u") > 0 then
        return u
    end if

    hashPos = Instr(1, resto, "#")
    if hashPos > 0 then resto = Left(resto, hashPos - 1).Trim()
    queryPos = Instr(1, resto, "?")
    if queryPos > 0 then resto = Left(resto, queryPos - 1).Trim()
    while Len(resto) > 0 and Right(resto, 1) = "/"
        resto = Left(resto, Len(resto) - 1)
    end while
    if resto = "" then return ""

    barra = Instr(1, resto, "/")
    host = resto
    rota = ""
    if barra > 0 then
        host = Left(resto, barra - 1)
        rota = Mid(resto, barra)
    end if
    host = LCase(host.Trim())
    if host = "" then return ""

    if rota <> "" then
        partes = rota.Split("/")
        if partes.Count() > 0 then
            ultimo = LCase(partes[partes.Count() - 1])
            if Right(ultimo, 4) = ".txt" or Right(ultimo, 5) = ".json" or ultimo = "catalogo" or ultimo = "destaques" or ultimo = "indice" then
                partes.Pop()
            end if
        end if
        if partes.Count() > 0 and LCase(partes[partes.Count() - 1]) = "roku" then
            partes.Pop()
        end if
        novaRota = ""
        for each seg in partes
            if seg <> "" then novaRota = novaRota + "/" + seg
        end for
        rota = novaRota
    end if

    return esquema + host + rota + "/"
end function

function GetDefaultPreferences() as Object
    return {
        abrirEm: "inicio",
        zeroDelay: "equilibrado",
        audioInteligente: true,
        versaoAudio: "dub",
        proximoAutomatico: true,
        pularAutomatico: true,
        pinParental: "1010",
        ultimoCanal: "",
        urlCanais: "https://cine-casal.onrender.com/listas/canais.m3u",
        urlFilmes: "https://mix-filmes.pages.dev"
    }
end function

function LoadPreferences() as Object
    reg = GetRegistry()
    raw = reg.Read("prefs")
    defaults = GetDefaultPreferences()
    if raw <> "" then
        parsed = ParseJson(raw)
        if parsed <> invalid then
            for each key in parsed
                val = parsed[key]
                lk = LCase(key)
                if val <> invalid then
                    if defaults[lk] = invalid or defaults[lk].ToStr() = "" or val.ToStr() <> "" then
                        defaults[lk] = val
                    end if
                end if
            end for
        end if
    end if
    ' Migração: quem tinha as listas antigas (saimo ou mix, ambas fora do ar) passa para a nossa lista de canais (M3U).
    novos = GetDefaultPreferences()
    if defaults.urlCanais <> invalid and (Instr(1, defaults.urlCanais, "canais-saimo") > 0 or Instr(1, defaults.urlCanais, "mix-canais") > 0) then defaults.urlCanais = novos.urlCanais
    if defaults.urlFilmes <> invalid and Instr(1, defaults.urlFilmes, "filmes-saimo") > 0 then defaults.urlFilmes = novos.urlFilmes
    if defaults.urlCanais <> invalid and defaults.urlCanais <> "" then
        defaults.urlCanais = NormalizarEnderecoOriginal(defaults.urlCanais)
    end if
    if defaults.urlFilmes <> invalid and defaults.urlFilmes <> "" then
        defaults.urlFilmes = NormalizarEnderecoOriginal(defaults.urlFilmes)
    end if
    return defaults
end function

sub SavePreferences(prefs as Object)
    if prefs = invalid then return
    limpo = GetDefaultPreferences()
    for each key in prefs
        val = prefs[key]
        lk = LCase(key)
        if val <> invalid then
            if limpo[lk] = invalid or limpo[lk].ToStr() = "" or val.ToStr() <> "" then
                limpo[lk] = val
            end if
        end if
    end for
    if limpo.urlCanais <> invalid and limpo.urlCanais <> "" then
        limpo.urlCanais = NormalizarEnderecoOriginal(limpo.urlCanais)
    end if
    if limpo.urlFilmes <> invalid and limpo.urlFilmes <> "" then
        limpo.urlFilmes = NormalizarEnderecoOriginal(limpo.urlFilmes)
    end if
    reg = GetRegistry()
    json = FormatJson(limpo)
    reg.Write("prefs", json)
    reg.Flush()
end sub

' ----- Progresso VOD ("Continuar Assistindo") -----

function ArquivoDaChave(chave as String) as String
    return "cachefs:/progresso_" + chave.Replace("@", "_") + ".json"
end function

function ArquivoProgresso() as String
    return ArquivoDaChave(ChavePerfil("vod_progress"))
end function

' O progresso fica num arquivo (sem o limite pequeno do registro) e, por garantia, também no registro.
function LoadAllProgress() as Object
    texto = ReadAsciiFile(ArquivoProgresso())
    if texto <> invalid and texto <> "" then
        parsed = ParseJson(texto)
        if parsed <> invalid then return parsed
    end if
    reg = GetRegistry()
    raw = reg.Read(ChavePerfil("vod_progress"))
    if raw <> "" then
        parsed = ParseJson(raw)
        if parsed <> invalid then return parsed
    end if
    return {}
end function

' ----- Último ponto assistido (arquivo próprio, pequeno e independente do progresso) -----

function ArquivoUltimo() as String
    return ArquivoDaChave("ultimo_" + ChavePerfil("x"))
end function

function UltimoTudo() as Object
    texto = ReadAsciiFile(ArquivoUltimo())
    if texto <> invalid and texto <> "" then
        parsed = ParseJson(texto)
        if parsed <> invalid then return parsed
    end if
    return {}
end function

' Grava onde a pessoa está (já ao começar o episódio e a cada 5 s). Terminou: apaga.
sub UltimoGravar(titulo as String, temporada as Integer, episodio as Integer, tituloEp as String, posSeg as Integer, dur as Integer, serie as Boolean, extra = invalid as Dynamic)
    if titulo = "" then return
    tudo = UltimoTudo()
    if dur > 300 and posSeg >= Int(dur * 0.92) then
        if tudo[titulo] <> invalid then tudo.Delete(titulo)
    else
        reg0 = { title: titulo, season: temporada, episode: episodio, episodeTitle: tituloEp, position: posSeg, duration: dur, isSeries: serie, updatedAt: CreateObject("roDateTime").AsSeconds() }
        anterior = tudo[titulo]
        if extra <> invalid then
            if extra.episodeCount <> invalid then reg0.episodeCount = extra.episodeCount
            if extra.seasonsInfo <> invalid then reg0.seasonsInfo = extra.seasonsInfo
            if extra.poster <> invalid then reg0.poster = extra.poster
            if extra.letter <> invalid then reg0.letter = extra.letter
        end if
        if anterior <> invalid then
            if reg0.seasonsInfo = invalid and anterior.seasonsInfo <> invalid then reg0.seasonsInfo = anterior.seasonsInfo
            if reg0.poster = invalid and anterior.poster <> invalid then reg0.poster = anterior.poster
            if reg0.letter = invalid and anterior.letter <> invalid then reg0.letter = anterior.letter
        end if
        tudo[titulo] = reg0
    end if
    lista = []
    for each k in tudo
        t = 0
        if tudo[k].updatedAt <> invalid then t = tudo[k].updatedAt
        lista.Push({ k: k, t: t })
    end for
    lista.SortBy("t", "r")
    while lista.Count() > 40
        u = lista.Pop()
        tudo.Delete(u.k)
    end while
    WriteAsciiFile(ArquivoUltimo(), FormatJson(tudo))
end sub

sub UltimoApagar(titulo as String)
    tudo = UltimoTudo()
    if tudo[titulo] <> invalid then
        tudo.Delete(titulo)
        WriteAsciiFile(ArquivoUltimo(), FormatJson(tudo))
    end if
end sub

' Onde retomar: o mais recente entre o progresso e o último ponto gravado.
function GetRetomada(titulo as String) as Dynamic
    a = GetVODProgress(titulo)
    b = UltimoTudo()[titulo]
    if a = invalid then return b
    if b = invalid then return a
    ta = 0 : tb = 0
    if a.updatedAt <> invalid then ta = a.updatedAt
    if b.updatedAt <> invalid then tb = b.updatedAt
    if tb > ta then return b
    return a
end function

function GetVODProgress(title as String) as Dynamic
    all = LoadAllProgress()
    if all[title] <> invalid then return all[title]
    return invalid
end function

' ----- Estatísticas pessoais (por perfil): segundos assistidos e títulos vistos -----

function EstatLer() as Object
    reg = GetRegistry()
    raw = reg.Read(ChavePerfil("estatisticas"))
    if raw <> "" then
        parsed = ParseJson(raw)
        if parsed <> invalid and parsed.vistos <> invalid then return parsed
    end if
    return { segundos: 0, vistos: {} }
end function

sub EstatGravar(e as Object)
    reg = GetRegistry()
    reg.Write(ChavePerfil("estatisticas"), FormatJson(e))
    reg.Flush()
end sub

sub EstatSomar(segundos as Integer, vistoTitulo = "" as String)
    e = EstatLer()
    if segundos > 0 then e.segundos = e.segundos + segundos
    if vistoTitulo <> "" then e.vistos[vistoTitulo] = true
    EstatGravar(e)
end sub

function EstatResumo() as String
    e = EstatLer()
    minutos = Int(e.segundos / 60)
    filmes = 0
    episodios = 0
    for each k in e.vistos
        if Instr(1, k, " · T") > 0 or Instr(1, k, "|") > 0 then
            episodios = episodios + 1
        else
            filmes = filmes + 1
        end if
    end for
    return Int(minutos / 60).ToStr() + " h " + (minutos mod 60).ToStr() + " min · " + filmes.ToStr() + " filmes · " + episodios.ToStr() + " episódios"
end function

sub SaveVODProgress(title as String, posSec as Integer, durSec as Integer, season = 0 as Integer, episode = 0 as Integer, epTitle = "" as String, url = "" as String, extra = invalid as Dynamic)
    if title = "" or durSec <= 0 then return
    all = LoadAllProgress()
    percent = Int((posSec / durSec) * 100)
    ' Estatísticas: soma o que andou desde a última gravação (teto de 2 min: salto não conta).
    anteriorEst = all[title]
    if anteriorEst <> invalid and anteriorEst.position <> invalid then
        delta = posSec - anteriorEst.position
        if delta > 0 and delta <= 120 then EstatSomar(delta)
    end if
    if percent >= 92 and durSec > 300 then
        chaveVisto = title
        if season > 0 then chaveVisto = title + " · T" + season.ToStr() + " E" + episode.ToStr()
        EstatSomar(0, chaveVisto)
    end if

    ' Se assistiu mais de 92%, marca como concluído
    if percent >= 92 then
        if all[title] <> invalid then
            all.Delete(title)
            GravarProgresso(all)
        end if
        return
    end if

    ' Capa, tipo e letra do título: o Continuar assistindo mostra a capa e
    ' reabre o título sem procurar de novo. Sem eles, mantém os já guardados.
    anterior = all[title]
    if extra = invalid then extra = {}
    poster = extra.poster
    if (poster = invalid or poster = "") and anterior <> invalid then poster = anterior.poster
    serie = extra.isSeries
    if serie = invalid and anterior <> invalid then serie = anterior.isSeries
    if serie = invalid then serie = (season > 0)
    letra = extra.letter
    if (letra = invalid or letra = "") and anterior <> invalid then letra = anterior.letter
    contEp = extra.episodeCount
    if (contEp = invalid or contEp = 0) and anterior <> invalid then contEp = anterior.episodeCount
    infoTemp = extra.seasonsInfo
    if infoTemp = invalid and anterior <> invalid then infoTemp = anterior.seasonsInfo

    all[title] = {
        poster: poster,
        isSeries: serie,
        letter: letra,
        title: title,
        position: posSec,
        duration: durSec,
        percent: percent,
        season: season,
        episode: episode,
        episodeTitle: epTitle,
        url: url,
        episodeCount: contEp,
        seasonsInfo: infoTemp,
        updatedAt: CreateObject("roDateTime").AsSeconds()
    }

    GravarProgresso(all)
end sub

' O registro do Roku tem um limite pequeno (cerca de 32 KB para o app todo). Guarda só os
' 30 títulos mais recentes e, se a gravação for recusada, descarta os mais antigos e tenta de novo.
sub GravarProgresso(all as Object)
    lista = []
    for each k in all
        e = all[k]
        t = 0
        if e <> invalid and e.updatedAt <> invalid then t = e.updatedAt
        lista.Push({ k: k, t: t })
    end for
    lista.SortBy("t", "r")
    while lista.Count() > 30
        ultimo = lista.Pop()
        all.Delete(ultimo.k)
    end while
    WriteAsciiFile(ArquivoProgresso(), FormatJson(all))
    reg = GetRegistry()
    tentativas = 0
    while tentativas < 12
        if reg.Write(ChavePerfil("vod_progress"), FormatJson(all)) then exit while
        if lista.Count() <= 1 then exit while
        ultimo = lista.Pop()
        all.Delete(ultimo.k)
        tentativas = tentativas + 1
    end while
    reg.Flush()
end sub

' ----- Favoritos -----

function LoadFavoriteChannels() as Object
    reg = GetRegistry()
    raw = reg.Read(ChavePerfil("fav_channels"))
    if raw <> "" then
        parsed = ParseJson(raw)
        if parsed <> invalid then return parsed
    end if
    return []
end function

sub ToggleFavoriteChannel(channelName as String)
    favs = LoadFavoriteChannels()
    idx = -1
    for i = 0 to favs.Count() - 1
        if favs[i] = channelName then
            idx = i
            exit for
        end if
    end for
    if idx >= 0 then
        favs.Delete(idx)
    else
        favs.Push(channelName)
    end if
    reg = GetRegistry()
    reg.Write(ChavePerfil("fav_channels"), FormatJson(favs))
    reg.Flush()
end sub

function IsChannelFavorite(channelName as String) as Boolean
    favs = LoadFavoriteChannels()
    for each f in favs
        if f = channelName then return true
    end for
    return false
end function

' ----- VOD Favoritos (Filmes e Séries) -----

function LoadFavoriteVOD() as Object
    reg = GetRegistry()
    raw = reg.Read(ChavePerfil("fav_vod"))
    if raw <> "" then
        parsed = ParseJson(raw)
        if parsed <> invalid then return parsed
    end if
    return []
end function

sub ToggleFavoriteVOD(item as Object)
    if item = invalid or item.title = invalid or item.title = "" then return
    favs = LoadFavoriteVOD()
    idx = -1
    for i = 0 to favs.Count() - 1
        if favs[i].title = item.title then
            idx = i
            exit for
        end if
    end for
    if idx >= 0 then
        favs.Delete(idx)
    else
        clean = {
            title: item.title,
            isSeries: (item.isSeries = true),
            letter: item.letter,
            poster: item.poster,
            backdrop: item.backdrop,
            year: item.year,
            genres: item.genres,
            overview: item.overview,
            category: item.category
        }
        favs.Push(clean)
    end if
    reg = GetRegistry()
    reg.Write(ChavePerfil("fav_vod"), FormatJson(favs))
    reg.Flush()
end sub

function IsVODFavorite(title as String) as Boolean
    if title = "" then return false
    favs = LoadFavoriteVOD()
    for each f in favs
        if f.title = title then return true
    end for
    return false
end function

' "Continuar assistindo": o que está pela metade (progresso) e o último ponto de cada série,
' do mais recente para o mais antigo. Por título vale o registro mais novo.
function GetInProgressList() as Object
    escolhidos = {}
    all = LoadAllProgress()
    for each key in all
        it = all[key]
        if it <> invalid and it.percent <> invalid and it.percent > 2 and it.percent < 92 and it.title <> invalid then
            escolhidos[it.title] = it
        end if
    end for
    hist = invalid
    ult = UltimoTudo()
    for each k in ult
        u = ult[k]
        if u <> invalid and u.title <> invalid then
            serie = (u.isSeries = true)
            perc = 0
            if u.duration <> invalid and u.duration > 0 and u.position <> invalid then perc = Int(u.position * 100 / u.duration)
            vale = serie or (perc > 2 and perc < 92)
            if vale then
                atual = escolhidos[u.title]
                ta = 0
                if atual <> invalid and atual.updatedAt <> invalid then ta = atual.updatedAt
                tu = 0
                if u.updatedAt <> invalid then tu = u.updatedAt
                if atual = invalid or tu > ta then
                    e = { title: u.title, isSeries: serie, season: u.season, episode: u.episode, episodeTitle: u.episodeTitle, position: u.position, duration: u.duration, percent: perc, updatedAt: tu, episodeCount: u.episodeCount, seasonsInfo: u.seasonsInfo, letter: u.letter, poster: u.poster, url: "" }
                    if e.poster = invalid and atual <> invalid then e.poster = atual.poster
                    if e.letter = invalid and atual <> invalid then e.letter = atual.letter
                    if e.poster = invalid or e.poster = "" then
                        if hist = invalid then hist = LoadHistory()
                        for each h in hist
                            if h.title = u.title and h.poster <> invalid and h.poster <> "" then
                                e.poster = h.poster
                                if e.letter = invalid then e.letter = h.letter
                                exit for
                            end if
                        end for
                    end if
                    if e.poster = invalid then e.poster = ""
                    if e.letter = invalid then e.letter = ""
                    escolhidos[u.title] = e
                end if
            end if
        end if
    end for
    ordem = []
    for each t in escolhidos
        x = escolhidos[t]
        quando = 0
        if x.updatedAt <> invalid then quando = x.updatedAt
        ordem.Push({ t: quando, e: x })
    end for
    ordem.SortBy("t", "r")
    lista = []
    for each o in ordem
        lista.Push(o.e)
    end for
    return lista
end function

sub RemoveInProgress(title as String)
    if title = "" then return
    UltimoApagar(title)
    all = LoadAllProgress()
    changed = false
    for each key in all
        it = all[key]
        if key = title or (it <> invalid and it.title = title) then
            all.Delete(key)
            changed = true
        end if
    end for
    if changed then
        GravarProgresso(all)
    end if
end sub

' ----- Minhas listas (só os dados de cada lista; os canais ficam no cachefs) -----
function LoadMinhasListas() as Object
    bruto = GetRegistry().Read("minhas_listas")
    if bruto <> "" then
        dados = ParseJson(bruto)
        if dados <> invalid then return dados
    end if
    return []
end function

sub SaveMinhasListas(listas as Object)
    reg = GetRegistry()
    reg.Write("minhas_listas", FormatJson(listas))
    reg.Flush()
end sub

' ====================================================================
' Perfis: cada um com os seus favoritos e onde parou; listas e ajustes são
' do aparelho todo. Contrato em OriginalPlayer/docs/perfis.md. O perfil
' principal usa as chaves de sempre; os outros, a chave com "@<id>". No Roku
' os perfis ficam só no aparelho (o Connect daqui é só controle remoto).
' ====================================================================

function PerfisAvatares() as Object
    return ["gato", "cachorro", "raposa", "urso", "panda", "coelho", "coruja", "pinguim", "sapo", "leao", "coala", "robo", "alien", "monstro", "dino", "polvo", "pintinho", "tigre", "astronauta", "abelha", "fantasma"]
end function

function PerfisEstado() as Object
    raw = GetRegistry().Read("perfis")
    e = invalid
    if raw <> invalid and raw <> "" then e = ParseJson(raw)
    if e = invalid or type(e) <> "roAssociativeArray" then e = {}
    if e.lista = invalid then e.lista = []
    if e.ativo = invalid then e.ativo = "principal"
    if e.perguntar = invalid then e.perguntar = true
    temPrincipal = false
    for each p in e.lista
        if p.id = "principal" then
            temPrincipal = true
            p.kids = false
            p.codigo = ""
        end if
    end for
    if not temPrincipal then e.lista.Unshift({ id: "principal", nome: "Principal", avatar: "gato", em: 0, kids: false, codigo: "" })
    existe = false
    for each p in e.lista
        if p.id = e.ativo then existe = true
    end for
    if not existe then e.ativo = "principal"
    return e
end function

sub PerfisGravar(e as Object)
    reg = GetRegistry()
    reg.Write("perfis", FormatJson(e))
    reg.Flush()
end sub

function PerfilAtivo() as Object
    e = PerfisEstado()
    for each p in e.lista
        if p.id = e.ativo then return p
    end for
    return e.lista[0]
end function

function KidsAtivo() as Boolean
    p = PerfilAtivo()
    return p.kids = true
end function

function ChavePerfil(nome as String) as String
    id = PerfisEstado().ativo
    if id = "principal" then return nome
    return nome + "@" + id
end function

function PerfisSha256(texto as String) as String
    ba = CreateObject("roByteArray")
    ba.FromAsciiString(texto)
    d = CreateObject("roEVPDigest")
    d.Setup("sha256")
    return LCase(d.Process(ba))
end function

function PerfisHashCodigo(id as String, codigo as String) as String
    return PerfisSha256("original-kids:" + id + ":" + codigo)
end function

function PerfisPedeCodigo(p as Object) as Boolean
    return p.kids = true and p.codigo <> invalid and p.codigo <> ""
end function

function PerfisConferirCodigo(p as Object, codigo as String) as Boolean
    if not PerfisPedeCodigo(p) then return true
    return PerfisHashCodigo(p.id, codigo) = p.codigo
end function

function PerfisNovoId() as String
    letras = "abcdefghijklmnopqrstuvwxyz0123456789"
    s = "p"
    for i = 1 to 9
        s = s + Mid(letras, Rnd(36), 1)
    end for
    return s
end function

function PerfisAgoraMs() as Double
    dt = CreateObject("roDateTime")
    return dt.AsSeconds() * 1000#
end function

' kidsCodigo: "" = perfil comum; 4 dígitos = Kids com esse código.
function PerfisCriar(nome as String, avatar as String, kidsCodigo as String) as Boolean
    e = PerfisEstado()
    nome = Left(nome.Trim(), 20)
    if nome = "" or e.lista.Count() >= 10 then return false
    id = PerfisNovoId()
    p = { id: id, nome: nome, avatar: avatar, em: PerfisAgoraMs(), kids: false, codigo: "" }
    if Len(kidsCodigo) = 4 then
        p.kids = true
        p.codigo = PerfisHashCodigo(id, kidsCodigo)
    end if
    e.lista.Push(p)
    PerfisGravar(e)
    return true
end function

' kidsCodigo: invalid mantém; "" desliga o Kids; 4 dígitos liga ou troca o código.
sub PerfisEditar(id as String, nome as String, avatar as String, kidsCodigo as Dynamic)
    e = PerfisEstado()
    nome = Left(nome.Trim(), 20)
    if nome = "" then return
    for each p in e.lista
        if p.id = id then
            p.nome = nome
            p.avatar = avatar
            p.em = PerfisAgoraMs()
            if kidsCodigo <> invalid then
                if kidsCodigo = "" then
                    p.kids = false
                    p.codigo = ""
                else if id <> "principal" and Len(kidsCodigo) = 4 then
                    p.kids = true
                    p.codigo = PerfisHashCodigo(id, kidsCodigo)
                end if
            end if
        end if
    end for
    PerfisGravar(e)
end sub

sub PerfisApagar(id as String)
    if id = "principal" then return
    e = PerfisEstado()
    nova = []
    for each p in e.lista
        if p.id <> id then nova.Push(p)
    end for
    e.lista = nova
    if e.ativo = id then e.ativo = "principal"
    PerfisGravar(e)
    reg = GetRegistry()
    for each k in ["vod_progress", "fav_channels", "fav_vod"]
        reg.Delete(k + "@" + id)
    end for
    reg.Flush()
end sub

sub PerfisEntrar(id as String)
    e = PerfisEstado()
    e.ativo = id
    PerfisGravar(e)
end sub

' Controle parental: no Roku o conteúdo adulto fica sempre de fora; a senha
' (padrão 0000) só existe para manter o mesmo controle dos outros apps.
function ParentalConferir(senha as String) as Boolean
    if KidsAtivo() then return false
    h = GetRegistry().Read("parental_senha")
    if h = invalid or h = "" then return senha = "0000"
    return PerfisSha256("original-parental:" + senha) = h
end function

function ParentalTrocar(atual as String, nova as String) as Boolean
    if not ParentalConferir(atual) or Len(nova) <> 4 then return false
    reg = GetRegistry()
    reg.Write("parental_senha", PerfisSha256("original-parental:" + nova))
    reg.Flush()
    return true
end function


' ----- Histórico (últimos assistidos: canais e filmes/séries) -----

function ArquivoHistorico() as String
    return ArquivoDaChave("historico_" + ChavePerfil("x"))
end function

function LoadHistory() as Object
    texto = ReadAsciiFile(ArquivoHistorico())
    if texto <> invalid and texto <> "" then
        parsed = ParseJson(texto)
        if parsed <> invalid then return parsed
    end if
    reg = GetRegistry()
    raw = reg.Read(ChavePerfil("historico"))
    if raw <> "" then
        parsed = ParseJson(raw)
        if parsed <> invalid then return parsed
    end if
    return []
end function

sub AddHistory(kind as String, item as Object)
    if item = invalid then return
    nome = ""
    if kind = "channel" then
        if item.name <> invalid then nome = item.name
    else
        if item.title <> invalid then nome = item.title
    end if
    if nome = "" then return
    lista = LoadHistory()
    novo = []
    entrada = { kind: kind, title: nome, poster: "", letter: item.letter, isSeries: (item.isSeries = true), year: item.year, season: 0, episode: 0 }
    if item.season <> invalid and item.episode <> invalid then
        entrada.season = Int(Val(item.season.ToStr()))
        entrada.episode = Int(Val(item.episode.ToStr()))
    end if
    if kind = "channel" then
        if item.logo <> invalid then entrada.poster = item.logo
    else if item.poster <> invalid then
        entrada.poster = item.poster
    end if
    novo.Push(entrada)
    for each h in lista
        if not (h.kind = kind and h.title = nome) and novo.Count() < 30 then novo.Push(h)
    end for
    WriteAsciiFile(ArquivoHistorico(), FormatJson(novo))
    reg = GetRegistry()
    tentativas = 0
    while tentativas < 10
        if reg.Write(ChavePerfil("historico"), FormatJson(novo)) then exit while
        if novo.Count() <= 1 then exit while
        novo.Pop()
        tentativas = tentativas + 1
    end while
    reg.Flush()
end sub
