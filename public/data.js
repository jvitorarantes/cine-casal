// Cine Casal (web) — camada de dados.
// Lê as duas listas (canais e filmes/séries) e descobre os links de vídeo.
// É a versão em JavaScript do Repo.java do app Android; o formato dos arquivos está em docs/02-FORMATO-DAS-LISTAS.md.
(function () {
  const CANAIS = 'https://mix-canais.pages.dev/';
  const FILMES = 'https://mix-filmes.pages.dev/';
  // Lista de canais em M3U: a nossa (hospedada aqui) por padrão; quem quiser pode trocar em localStorage ('oc_m3u').
  const M3U_PADRAO = '/listas/canais.m3u';
  const CANAIS_M3U_EXTRA = '/listas/brazil.m3u';   // segunda lista de canais, somada à primeira
  // Listas no formato Xtream (a URL diz o tipo: /live/, /movie/ ou /series/), com canais e VOD misturados.
  // fenixplay (xtream2) primeiro: é a mais atualizada, então ganha em caso de filme/série repetido.
  const XTREAM_LISTAS = ['/listas/xtream2.m3u', '/listas/xtream1.m3u'];
  let xtreamCache = null;
  function parseXtreamEm(text, canais, filmes, seriesMap) {
    let info = null;
    for (const raw of text.split('\n')) {
      const line = raw.replace(/\r$/, '');
      if (!line.trim()) continue;
      if (line.startsWith('#EXTINF')) {
        const logoM = /tvg-logo="([^"]*)"/i.exec(line);
        const groupM = /group-title="([^"]*)"/i.exec(line);
        const virgula = line.lastIndexOf(',');
        info = {
          logo: (logoM && logoM[1].trim()) || '', group: (groupM && groupM[1].trim()) || '',
          titulo: virgula >= 0 ? line.slice(virgula + 1).trim() : '',
        };
      } else if (!line.startsWith('#') && info) {
        const url = line.trim();
        if (/\/live\//i.test(url)) {
          if (info.titulo) canais.push({ name: info.titulo, category: info.group || 'Variedades', logo: info.logo, sources: [{ url }] });
        } else if (/\/series\//i.test(url) && info.titulo) {
          const m = /S\s*0*(\d+)\s*E\s*0*(\d+)\s*$/i.exec(info.titulo);
          if (m) {
            const base = info.titulo.slice(0, m.index).trim().replace(/[-–:]\s*$/, '');
            const season = parseInt(m[1], 10) || 1, ep = parseInt(m[2], 10) || 0;
            if (base && ep > 0) {
              const key = normalizar(base);
              let s = seriesMap.get(key);
              if (!s) { s = { title: base, poster: info.logo, temporadas: {} }; seriesMap.set(key, s); }
              if (!s.poster && info.logo) s.poster = info.logo;
              if (!s.temporadas[season]) s.temporadas[season] = {};
              s.temporadas[season][ep] = url;
            }
          }
        } else if (/\/movie\//i.test(url) && info.titulo) {
          const limpo = info.titulo.trim();
          const yM = /\((\d{4})\)\s*$/.exec(limpo);
          const yearInt = yM ? parseInt(yM[1], 10) : 0;
          const title = yM ? limpo.slice(0, yM.index).trim() : limpo;
          if (title) filmes.push({ title, year: yearInt ? String(yearInt) : '', yearInt, poster: info.logo, genre: info.group || '', url });
        }
        info = null;
      }
    }
  }
  // O fenixplay (xtream2) é majoritariamente em espanhol no catálogo de filmes/séries (só os canais têm Brasil de verdade);
  // por pedido do usuário pra priorizar português do Brasil, usamos só os canais dele, não os filmes/séries.
  async function carregarXtream() {
    if (xtreamCache !== null) return xtreamCache;
    const canais = [], filmes = [], seriesMap = new Map();
    for (let i = 0; i < XTREAM_LISTAS.length; i++) {
      const t = await get(XTREAM_LISTAS[i]);
      if (!t) continue;
      const soCanais = XTREAM_LISTAS[i].includes('xtream2');
      const f2 = [], s2 = new Map();
      parseXtreamEm(t, canais, soCanais ? f2 : filmes, soCanais ? s2 : seriesMap);
    }
    xtreamCache = { canais, filmes, series: [...seriesMap.values()] };
    return xtreamCache;
  }
  const urlM3u = () => { try { return localStorage.getItem('oc_m3u') || M3U_PADRAO; } catch (e) { return M3U_PADRAO; } };
  // Lista de filmes e séries em M3U (VOD): a nossa por padrão; quem quiser pode trocar em localStorage ('oc_vodm3u').
  const VOD_M3U_PADRAO = '/listas/vod.m3u';
  const VOD_M3U_EXTRA = '/listas/vod2.m3u';   // segunda lista de filmes, somada à primeira
  // terceira lista (desenhos infantis) NÃO entra no catálogo: é dublada em espanhol, e o pedido foi priorizar português do Brasil.
  const VOD_M3U_EXTRA2 = null;
  const urlVodM3u = () => { try { return localStorage.getItem('oc_vodm3u') || VOD_M3U_PADRAO; } catch (e) { return VOD_M3U_PADRAO; } };
  const CATS = ['filmes', 'series', 'animes', 'doramas', 'novelas', 'kids'];
  const CAT_NOMES = { filmes: 'Filmes', series: 'Séries', animes: 'Animes', doramas: 'Doramas', novelas: 'Novelas', kids: 'Kids' };

  // Cache das listas no aparelho: abre na hora com o que já baixou e atualiza em segundo plano. "Limpar cache" apaga isto.
  const CACHE = 'cc-listas-v1';
  const abrirCache = () => (('caches' in window) ? caches.open(CACHE).catch(() => null) : Promise.resolve(null));

  async function baixar(url, tentativas) {
    for (let i = 0; i < tentativas; i++) {
      try {
        const r = await fetch(url);
        if (r.ok) {
          let t = await r.text();
          if (t.charCodeAt(0) === 0xfeff) t = t.slice(1);
          if (t.trim()) return t;
        }
      } catch (e) { /* tenta de novo */ }
    }
    return '';
  }

  async function get(url, tentativas = 3) {
    const c = await abrirCache();
    const hit = c ? await c.match(url).catch(() => null) : null;
    if (hit) {
      const antigo = await hit.text();
      if (antigo.trim()) {
        baixar(url, 1).then((t) => { if (t && c) c.put(url, new Response(t)); }).catch(() => {});
        return antigo;
      }
    }
    const t = await baixar(url, tentativas);
    if (t && c) c.put(url, new Response(t)).catch(() => {});
    return t;
  }

  async function limparCache() {
    let apagou = false;
    try { if ('caches' in window) apagou = await caches.delete(CACHE); } catch (e) { /* sem cache */ }
    canais = null; indice = null; bases = null; idiomaMapa = null; vodM3uCache = null; xtreamCache = null;
    for (const k of Object.keys(filtros)) delete filtros[k];
    for (const k of Object.keys(fileirasCache)) delete fileirasCache[k];
    buscaLetra = ''; buscaChaves = []; buscaLinhas = [];
    return apagou;
  }

  const isHttps = (u) => /^https:\/\//i.test(u);

  // O navegador bloqueia vídeo http numa página https. As fontes http passam pelo servidor (/api/relay), que as entrega por https;
  // as https tocam direto e vêm primeiro. (Em página http, tudo toca direto.)
  // Servidores que aceitam https de verdade: o http dessas fontes vira https e toca direto. Fontes só-http NÃO passam pelo servidor (gastaria a banda do Render).
  let httpsOk = new Set();
  if (location.protocol === 'https:' && typeof fetch === 'function') {
    fetch('/api/fontes-https').then((r) => r.json()).then((j) => { httpsOk = new Set((j.hosts || []).map((h) => String(h).toLowerCase())); }).catch(() => {});
  }
  function paraWeb(urls) {
    if (location.protocol !== 'https:') return urls;
    const diretas = urls.filter((u) => /^https:\/\//i.test(u));
    const http = urls.filter((u) => /^http:\/\//i.test(u) && !/\.m3u8(\?|$)/i.test(u));
    const subidas = [];
    for (const u of http) {
      let h = '';
      try { h = new URL(u).hostname.toLowerCase(); } catch (e) { /* ignora */ }
      if (h && httpsOk.has(h)) subidas.push(u.replace(/^http:/i, 'https:'));
    }
    return diretas.concat(subidas);
  }

  // ---------------------------------------------------------------- Canais
  const RESTRITO = /(^|[^a-z0-9])(adult|adulto|adultos|xxx|porn|porno|sexo|sex|erotic|erotico|erótico|hentai)([^a-z0-9]|$)|\+18|18\+/;
  const MORTOS = ['146.0.32.89', 'governosptx.org', 'desativado.invalid', 'playercdnx.workers.dev', '45.162.64.114',
    '123flmsfree.com', 'cloutteam.com', 'praia13.com', 'megaembed.com', 'clickhost.xyz'];
  let canais = null;

  function fecharCanal(c, out) {
    const t = (c.name + ' ' + c.category).toLowerCase().replace(/adult\s*swim/g, ' ');
    if (RESTRITO.test(t)) return;
    const a = [], b = [], o = [];
    for (const s of c.sources) {
      if (!s.url || MORTOS.some((m) => s.url.toLowerCase().includes(m))) continue;
      const u = s.url.toLowerCase();
      if (u.startsWith('https://')) (u.includes('.txt') ? b : a).push(s); else o.push(s);
    }
    c.sources = [...a, ...b, ...o];
    if (c.sources.length) out.push(c);
  }

  // Formato antigo (catalogo.txt): "canal:", "categoria:", "logo:", "fonte:", "referer:", "agente:"
  function lerCatalogoTxt(text) {
    const out = [];
    let cur = null, src = null;
    for (const raw of text.split('\n')) {
      const line = raw.trim();
      const i = line.indexOf(':');
      if (!line || line.startsWith('#') || i < 1) continue;
      const key = line.slice(0, i).trim().toLowerCase();
      const val = line.slice(i + 1).trim();
      if (key === 'canal') {
        if (cur) fecharCanal(cur, out);
        cur = { name: val, category: 'Variedades', logo: '', sources: [] };
        src = null;
      } else if (cur) {
        if (key === 'categoria') cur.category = val;
        else if (key === 'logo') cur.logo = val;
        else if (key === 'fonte') { src = { url: val }; cur.sources.push(src); }
        else if (src && key === 'referer') src.referer = val;
        else if (src && key === 'agente') src.ua = val;
      }
    }
    if (cur) fecharCanal(cur, out);
    return out;
  }

  // Lista .m3u (#EXTM3U / #EXTINF): tvg-name ou o nome após a vírgula, group-title como categoria, tvg-logo como logo.
  function lerM3u(text) {
    const out = [];
    const linhas = text.split('\n');
    let info = null;
    for (let raw of linhas) {
      const line = raw.trim();
      if (!line) continue;
      if (line.startsWith('#EXTINF')) {
        const nomeAttr = /tvg-name="([^"]*)"/i.exec(line);
        const grupo = /group-title="([^"]*)"/i.exec(line);
        const logo = /tvg-logo="([^"]*)"/i.exec(line);
        const virgula = line.lastIndexOf(',');
        const nomeTexto = virgula >= 0 ? line.slice(virgula + 1).trim() : '';
        info = { name: (nomeAttr && nomeAttr[1].trim()) || nomeTexto || 'Canal', category: (grupo && grupo[1].trim()) || 'Variedades', logo: (logo && logo[1].trim()) || '' };
      } else if (!line.startsWith('#') && info) {
        const cur = { name: info.name, category: info.category, logo: info.logo, sources: [{ url: line }] };
        fecharCanal(cur, out);
        info = null;
      }
    }
    return out;
  }

  async function loadChannels() {
    if (canais && canais.length) return canais;
    const [m3u, extra, xt] = await Promise.all([get(urlM3u()), get(CANAIS_M3U_EXTRA), carregarXtream()]);
    let lista = [];
    if (m3u && /^\uFEFF?#EXTM3U/i.test(m3u.trim())) lista = lerM3u(m3u);
    if (!lista.length) lista = lerCatalogoTxt(await get(CANAIS + 'catalogo.txt'));
    const porNome = new Map(lista.map((c) => [normalizar(c.name), c]));
    const somar = (cs) => {
      for (const c of cs) {
        const key = normalizar(c.name);
        const ex = porNome.get(key);
        if (ex) { for (const s of c.sources) if (!ex.sources.some((x) => x.url === s.url)) ex.sources.push(s); }
        else { lista.push(c); porNome.set(key, c); }
      }
    };
    if (extra && /^\uFEFF?#EXTM3U/i.test(extra.trim())) somar(lerM3u(extra));
    somar(xt.canais);
    canais = lista;
    return canais;
  }

  // ---------------------------------------------------------------- Acervo
  let indice = null;
  let capa = 'https://image.tmdb.org/t/p/w185';
  const CAPA_GRANDE = 'https://image.tmdb.org/t/p/w780';
  const img = (p, base) => (!p ? '' : p.startsWith('/') ? base + p : p);

  async function loadIndex() {
    if (indice) return indice;
    let t = await get(FILMES + 'roku/indice.txt');
    if (!t) t = await get(FILMES + 'indice.txt');
    const m = {};
    for (const raw of t.split('\n')) {
      const l = raw.trim();
      if (l.startsWith('capa:')) { capa = l.slice(5).trim(); continue; }
      if (!l || l.startsWith('#')) continue;
      const p = l.split('\t');
      if (p.length < 3) continue;
      (m[p[0]] = m[p[0]] || []).push({ letra: p[1] });
    }
    indice = m;
    return m;
  }

  const filtros = {};   // cat -> { generos, itens }
  async function loadFiltros(cat) {
    if (filtros[cat]) return filtros[cat];
    if (cat === 'filmes' || cat === 'series') {
      const m = await filtrosVodM3u(cat);
      if (m) { filtros[cat] = m; return m; }
    }
    await loadIndex();
    const t = await get(FILMES + 'roku/filtros-' + cat + '.txt');
    const generos = [], itens = [];
    for (const raw of t.split('\n')) {
      if (raw.startsWith('generos:')) {
        for (const g of raw.slice(8).trim().split(',')) if (g.trim()) generos.push(g.trim());
        continue;
      }
      const p = raw.split('\t');
      if (p.length < 3 || !p[0]) continue;
      itens.push({
        title: p[0], year: p[1] || '', yearInt: parseInt(p[1], 10) || 0, poster: img(p[2], capa), backdrop: img(p[2], CAPA_GRANDE),
        genres: (p[3] || '').replace(/ /g, ''), rating: parseFloat(p[5]) || 0, pop: parseInt(p[6], 10) || 0,
        letter: '', category: cat, series: cat !== 'filmes',
      });
    }
    if (itens.length) filtros[cat] = { generos, itens };
    return { generos, itens };
  }

  const porPop = (a, b) => (b.pop - a.pop) || (b.rating - a.rating) || (b.yearInt - a.yearInt);
  const porNota = (a, b) => (b.rating - a.rating) || (b.pop - a.pop);
  const topo = (l, c, n) => [...l].sort(c).slice(0, n);
  const fileirasCache = {};

  async function rows(cat) {
    if (fileirasCache[cat]) return fileirasCache[cat];
    const { generos, itens } = await loadFiltros(cat);
    const out = [];
    const add = (title, l, nota) => { if (l.length >= 6) out.push({ title, items: l, showRating: !!nota }); };
    const cur = new Date().getFullYear();
    add('Em alta', topo(itens, porPop, 40));
    add('Lançamentos', topo(itens.filter((v) => v.yearInt >= cur - 1), porPop, 40));
    add('Mais bem avaliados', topo(itens.filter((v) => v.rating >= 7.5 && v.pop >= 3), porNota, 40), true);
    add('Clássicos', topo(itens.filter((v) => v.yearInt > 0 && v.yearInt <= 1989 && v.rating >= 7), porNota, 40), true);
    add('Anos 90', topo(itens.filter((v) => v.yearInt >= 1990 && v.yearInt <= 1999 && v.rating >= 6.5), porPop, 40));
    add('Anos 2000', topo(itens.filter((v) => v.yearInt >= 2000 && v.yearInt <= 2009 && v.rating >= 6.5), porPop, 40));
    const porGenero = generos.map((g, i) => ({ g, l: itens.filter((v) => (',' + v.genres + ',').includes(',' + i + ',')) }));
    porGenero.filter((x) => x.l.length >= 20).sort((a, b) => b.l.length - a.l.length)
      .forEach((x) => add(x.g, topo(x.l, porPop, 40)));
    fileirasCache[cat] = out;
    return out;
  }

  // Idioma dos filmes: título -> 1 dublado, 2 legendado, 3 os dois (baixa ~5 MB, uma vez).
  let idiomaMapa = null;
  async function idiomaFilmes() {
    if (idiomaMapa) return idiomaMapa;
    const idx = await loadIndex();
    const m = new Map();
    const letras = (idx.filmes || []).map((x) => x.letra);
    await Promise.all(letras.map(async (L) => {
      const t = await get(FILMES + 'filmes-' + (L === '#' ? '%23' : L) + '.txt');
      for (const raw of t.split('\n')) {
        const p = raw.split('\t');
        if (p.length < 2) continue;
        let mask = 0;
        for (let i = 1; i < p.length; i++) { if (p[i].startsWith('dub=')) mask |= 1; else if (p[i].startsWith('leg=')) mask |= 2; }
        if (mask) m.set(p[0].trim().toLowerCase(), mask);
      }
    }));
    if (m.size) idiomaMapa = m;
    return m;
  }
  function idiomaDe(mapa, title) {
    const t = title.trim().toLowerCase();
    let r = mapa.get(t);
    if (r === undefined && t.includes(' (')) r = mapa.get(t.slice(0, t.indexOf(' (')).trim());
    return r || 0;
  }

  async function filtrar(cat, genero, de, ate, idioma) {
    const { itens } = await loadFiltros(cat);
    const mapa = idioma ? await idiomaFilmes() : null;
    const alvo = ',' + genero + ',';
    return itens
      .filter((v) => v.yearInt >= de && v.yearInt <= ate)
      .filter((v) => genero < 0 || (',' + v.genres + ',').includes(alvo))
      .filter((v) => !mapa || (idiomaDe(mapa, v.title) & idioma))
      .sort((a, b) => (b.yearInt - a.yearInt) || a.title.localeCompare(b.title));
  }

  // ----------------------------------------------------------------- Busca
  const VAZIAS = new Set(['a', 'o', 'as', 'os', 'de', 'da', 'do', 'das', 'dos', 'e', 'em', 'no', 'na', 'um', 'uma', 'the', 'of', 'and', 'to', 'in', 'on']);
  const normalizar = (s) => s.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replace(/[^a-z0-9]+/g, ' ').trim();
  let buscaLetra = '', buscaChaves = [], buscaLinhas = [];

  async function buscar(q) {
    const palavras = normalizar(q).split(' ').filter(Boolean);
    if (!palavras.length) return [];
    const vd = await carregarVodM3u();
    if (vd) {
      const todos = [
        ...vd.filmes.map((f) => ({ title: f.title, category: 'filmes', letter: '', year: f.year, poster: f.poster, backdrop: f.poster, series: false, m3uUrl: f.url })),
        ...vd.series.map((s) => ({ title: s.title, category: 'series', letter: '', year: '', poster: s.poster, backdrop: s.poster, series: true })),
      ];
      const out = [];
      for (const v of todos) {
        const t = ' ' + normalizar(v.title);
        if (palavras.every((w) => t.includes(' ' + w))) { out.push(v); if (out.length >= 120) break; }
      }
      return out;
    }
    await loadIndex();
    const principal = palavras.find((w) => !VAZIAS.has(w)) || palavras[0];
    const ini = principal[0];
    if (ini !== buscaLetra) {
      const t = await get(FILMES + 'roku/busca-' + ini + '.txt');
      const ch = [], li = [];
      for (const raw of t.split('\n')) {
        const i = raw.indexOf('\t');
        if (i > 0) { ch.push(' ' + raw.slice(0, i)); li.push(raw.slice(i + 1)); }
      }
      if (!ch.length) return [];
      buscaLetra = ini; buscaChaves = ch; buscaLinhas = li;
    }
    const out = [];
    for (let i = 0; i < buscaChaves.length && out.length < 120; i++) {
      if (!palavras.every((w) => buscaChaves[i].includes(' ' + w))) continue;
      const p = buscaLinhas[i].split('\t');
      if (p.length < 5) continue;
      out.push({ title: p[0], category: p[1], letter: p[2], year: p[3], poster: img(p[4], capa), backdrop: img(p[4], CAPA_GRANDE), series: p[1] !== 'filmes' });
    }
    return out;
  }

  // -------------------------------------------------------- VOD em lista M3U
  // Formato (ex.: exportado de players tipo "Cinema"): #EXTINF com group-title "Filmes"/"Seriado" e
  // pltv-subgroup (gênero, nos filmes; nome da série, nas séries); episódio no título como "T1|EP01" ou só "EP01".
  let vodM3uCache = null;
  function parseSerieEpisodio(raw) {
    let m = /T\s*0*(\d+)\s*\|\s*EP\s*0*(\d+)/i.exec(raw);
    if (m) return { season: parseInt(m[1], 10) || 1, episode: parseInt(m[2], 10) || 0 };
    m = /EP\s*0*(\d+)/i.exec(raw);
    if (m) return { season: 1, episode: parseInt(m[1], 10) || 0 };
    m = /T\s*0*(\d+)\s+E\s*0*(\d+)\b/i.exec(raw);
    if (m) return { season: parseInt(m[1], 10) || 1, episode: parseInt(m[2], 10) || 0 };
    m = /-\s*E\s*0*(\d+)\b/i.exec(raw);
    if (m) return { season: 1, episode: parseInt(m[1], 10) || 0 };
    return null;
  }
  function parseVodM3u(text) {
    const filmes = [];
    const seriesMap = new Map();
    let info = null;
    for (const raw of text.split('\n')) {
      const line = raw.replace(/\r$/, '');
      if (!line.trim()) continue;
      if (line.startsWith('#EXTINF')) {
        const logoM = /tvg-logo="([^"]*)"/i.exec(line);
        const groupM = /group-title="([^"]*)"/i.exec(line);
        const subM = /pltv-subgroup="([^"]*)"/i.exec(line);
        const virgula = line.lastIndexOf(',');
        info = {
          logo: (logoM && logoM[1].trim()) || '', group: (groupM && groupM[1].trim()) || '',
          sub: (subM && subM[1].trim()) || '', titulo: virgula >= 0 ? line.slice(virgula + 1).trim() : '',
        };
      } else if (!line.startsWith('#') && info) {
        const url = line.trim();
        let serieNome = '';
        if (info.group === 'Seriado' && info.sub) serieNome = info.sub;
        else if (info.group && !/^(filmes?|seriado|infantil)$/i.test(info.group)) serieNome = info.group;
        const se = serieNome ? parseSerieEpisodio(info.titulo) : null;
        if (serieNome && se && se.episode > 0) {
          const key = normalizar(serieNome);
          let s = seriesMap.get(key);
          if (!s) { s = { title: serieNome, poster: info.logo, temporadas: {} }; seriesMap.set(key, s); }
          if (!s.poster && info.logo) s.poster = info.logo;
          if (!s.temporadas[se.season]) s.temporadas[se.season] = {};
          s.temporadas[se.season][se.episode] = url;
        } else if (info.group !== 'Seriado' && info.titulo) {
          // Filme, em qualquer lista: título com "(Ano)" ou "- Ano" no final; gênero vem de pltv-subgroup ou group-title,
          // exceto quando esse campo só repete "Filmes"/"Seriado" (não é um gênero de verdade).
          // (Entradas com group-title "Seriado" cujo episódio não deu para reconhecer são descartadas, não viram "filme".)
          const limpo = info.titulo.replace(/\[\/?[A-Za-z]+[^\]]*\]/g, ' ').replace(/\s+/g, ' ').trim();
          if (limpo && limpo.length > 1) {
            let m = /\((\d{4})\)\s*$/.exec(limpo);
            let yearInt = 0, title = limpo;
            if (m) { yearInt = parseInt(m[1], 10); title = limpo.slice(0, m.index).trim(); }
            else {
              m = /[-–]\s*(\d{4})\s*$/.exec(limpo);
              if (m) { yearInt = parseInt(m[1], 10); title = limpo.slice(0, m.index).trim().replace(/^\+\s*/, ''); }
            }
            const genreBruto = info.sub || info.group || '';
            const genreOk = !!genreBruto && !/^(filmes?|seriado)$/i.test(genreBruto);
            if (title && (yearInt > 0 || genreOk)) {
              filmes.push({ title, year: yearInt ? String(yearInt) : '', yearInt, poster: info.logo, genre: genreOk ? genreBruto : '', url });
            }
          }
        }
        info = null;
      }
    }
    return { filmes, series: [...seriesMap.values()] };
  }
  async function carregarVodM3u() {
    if (vodM3uCache !== null) return vodM3uCache;
    const fontes = [urlVodM3u(), VOD_M3U_EXTRA, VOD_M3U_EXTRA2].filter(Boolean);
    const textos = await Promise.all(fontes.map((u) => get(u)));
    const filmes = [], seriesOut = [];
    const vistoFilme = new Set();
    // Numa página https, vídeo http é bloqueado pelo navegador (conteúdo misto). Sem essa fonte pra tentar de verdade,
    // melhor nem listar do que mostrar um filme/episódio que nunca vai tocar.
    const podeWeb = (u) => typeof location === 'undefined' || location.protocol !== 'https:' || /^https:\/\//i.test(u);
    const somarFilmes = (lista) => {
      for (const f of lista) {
        if (!podeWeb(f.url)) continue;
        const k = normalizar(f.title) + '|' + f.yearInt;
        if (vistoFilme.has(k)) continue;
        vistoFilme.add(k);
        filmes.push(f);
      }
    };
    const somarSeries = (lista) => {
      for (const s of lista) {
        const temporadasOk = {};
        for (const season of Object.keys(s.temporadas)) {
          const eps = {};
          for (const ep of Object.keys(s.temporadas[season])) {
            const url = s.temporadas[season][ep];
            if (podeWeb(url)) eps[ep] = url;
          }
          if (Object.keys(eps).length) temporadasOk[season] = eps;
        }
        if (!Object.keys(temporadasOk).length) continue;
        const key = normalizar(s.title);
        let ex = seriesOut.find((x) => normalizar(x.title) === key);
        if (!ex) { ex = { title: s.title, poster: s.poster, temporadas: {} }; seriesOut.push(ex); }
        if (!ex.poster && s.poster) ex.poster = s.poster;
        for (const season of Object.keys(temporadasOk)) {
          if (!ex.temporadas[season]) ex.temporadas[season] = {};
          Object.assign(ex.temporadas[season], temporadasOk[season]);
        }
      }
    };
    const xt = await carregarXtream();
    somarFilmes(xt.filmes);
    somarSeries(xt.series);
    for (const t of textos) {
      if (!t || !/^\uFEFF?#EXTM3U/i.test(t.trim())) continue;
      const d = parseVodM3u(t);
      somarFilmes(d.filmes);
      somarSeries(d.series);
    }
    vodM3uCache = (filmes.length || seriesOut.length) ? { filmes, series: seriesOut } : false;
    return vodM3uCache;
  }
  async function filtrosVodM3u(cat) {
    const d = await carregarVodM3u();
    if (!d) return null;
    if (cat === 'filmes') {
      if (!d.filmes.length) return null;
      // Duas listas podem nomear o mesmo gênero diferente ("Ação"/"Acao"): agrupa pela forma sem acento,
      // preferindo o rótulo acentuado quando aparece em algum dos dois.
      const temAcento = (s) => /[^\u0000-\u007f]/.test(s);
      const chaveGen = new Map();   // normalizado -> { label, i }
      const generos = [];
      for (const f of d.filmes) {
        if (!f.genre) continue;
        const k = normalizar(f.genre);
        let g = chaveGen.get(k);
        if (!g) { g = { label: f.genre, i: generos.length }; chaveGen.set(k, g); generos.push(f.genre); }
        else if (!temAcento(g.label) && temAcento(f.genre)) { g.label = f.genre; generos[g.i] = f.genre; }
      }
      const itens = d.filmes.map((f) => {
        const g = f.genre ? chaveGen.get(normalizar(f.genre)) : null;
        return {
          title: f.title, year: f.year, yearInt: f.yearInt, poster: f.poster, backdrop: f.poster,
          genres: g ? String(g.i) : '', rating: 0, pop: 0,
          letter: '', category: 'filmes', series: false, m3uUrl: f.url,
        };
      });
      return { generos, itens };
    }
    if (cat === 'series') {
      if (!d.series.length) return null;
      const itens = d.series.map((s) => ({
        title: s.title, year: '', yearInt: 0, poster: s.poster, backdrop: s.poster,
        genres: '', rating: 0, pop: 0, letter: '', category: 'series', series: true,
      }));
      return { generos: [], itens };
    }
    return null;
  }
  function buscarSerieM3uPorTitulo(d, title) {
    const key = normalizar(title);
    return d.series.find((s) => normalizar(s.title) === key) || null;
  }

  // ---------------------------------------------- Resolução dos links de vídeo
  let bases = null;
  async function carregarBases() {
    if (bases) return bases;
    const m = {};
    for (const raw of (await get(FILMES + 'indice.txt')).split('\n')) {
      const l = raw.trim();
      if (l.startsWith('base:')) {
        const rest = l.slice(5).trim();
        const sp = rest.indexOf(' ');
        if (sp > 0) m[rest.slice(0, sp).trim()] = rest.slice(sp + 1).trim();
      }
    }
    bases = m;
    return m;
  }

  // Letra do arquivo (filmes-A.txt...). Letra vazia ou "#" não é confiável (quem mandou pode não saber a letra):
  // nesses casos vale a primeira letra do título; só títulos que começam com número/símbolo vão para o arquivo "%23".
  function letraArquivo(v) {
    const l = (v.letter || '').trim().toUpperCase();
    if (l.length === 1 && l >= 'A' && l <= 'Z') return l;
    const f = ((v.title || '').trim()[0] || '').normalize('NFD').replace(/\p{M}/gu, '').toUpperCase();
    return f.length === 1 && f >= 'A' && f <= 'Z' ? f : '%23';
  }

  function acharLinha(texto, title) {
    const clean = title.trim().toLowerCase();
    const base = clean.includes(' (') ? clean.slice(0, clean.indexOf(' (')).trim() : null;
    let viaBase = null, viaParen = null, viaParen2 = null;
    for (const line of texto.split('\n')) {
      const tab = line.indexOf('\t');
      const key = (tab >= 0 ? line.slice(0, tab) : line).trim().toLowerCase();
      if (key === clean) return line.trim();
      if (base && !viaBase && key === base) viaBase = line.trim();
      if (base && !viaParen && key.startsWith(base + ' (')) viaParen = line.trim();
      if (!viaParen2 && key.startsWith(clean + ' (')) viaParen2 = line.trim();
    }
    return viaBase || viaParen || viaParen2 || null;
  }

  function acharBloco(texto, title) {
    if (!texto) return '';
    const clean = title.trim().toLowerCase();
    const base = clean.includes(' (') ? clean.slice(0, clean.indexOf(' (')).trim() : null;
    const lines = texto.split('\n');
    let exato = -1, viaBase = -1, prefixo = -1;
    for (let i = 0; i < lines.length; i++) {
      if (!lines[i].startsWith('@')) continue;
      let k = lines[i].slice(1);
      const tb = k.indexOf('\t');            // alguns cabeçalhos trazem o ano: "@Título<TAB>2025"
      if (tb >= 0) k = k.slice(0, tb);
      k = k.trim().toLowerCase();
      if (k === clean) { exato = i; break; }
      if (base && viaBase < 0 && k === base) viaBase = i;
      if (base && prefixo < 0 && k.startsWith(base)) prefixo = i;
    }
    const start = exato >= 0 ? exato : viaBase >= 0 ? viaBase : prefixo;
    if (start < 0) return '';
    const out = [];
    for (let i = start + 1; i < lines.length && !lines[i].startsWith('@'); i++) out.push(lines[i]);
    return out.join('\n');
  }

  function desembrulhar(url) {
    if (!url.includes('/api/proxy?')) return url;
    const m = url.match(/url=([^&]+)/);
    if (!m) return url;
    try { const o = decodeURIComponent(m[1]); if (o.startsWith('http')) return o; } catch (e) { /* mantém */ }
    return url;
  }

  async function montarLink(cand) {
    if (!cand || cand.includes('desativado.invalid')) return '';
    if (cand.includes('api/stream')) {
      try {
        const r = await fetch(cand + (cand.includes('?') ? '&json=1' : '?json=1'));
        const j = await r.json();
        if (j && j.url) return desembrulhar(j.url);
      } catch (e) { /* o retransmissor pode não liberar o navegador */ }
      return '';
    }
    if (/^https?:\/\//i.test(cand)) return desembrulhar(cand);
    const c = cand.indexOf(':');
    if (c > 1) {
      const b = (await carregarBases())[cand.slice(0, c).trim()];
      const path = cand.slice(c + 1).trim();
      if (b && !b.includes('desativado.invalid')) return b + path + (path.includes('.') ? '' : '.mp4');
    }
    return '';
  }

  async function ordenar(pref, alt) {
    const https = [], outras = [], relays = [];
    for (const c0 of [...pref, ...alt]) {
      const c = c0.trim();
      if (!c || c.includes('desativado.invalid')) continue;
      if (c.includes('api/stream')) relays.push(c);
      else if (c.toLowerCase().startsWith('https://')) https.push(c);
      else outras.push(c);
    }
    const res = [];
    for (const c of https) { const r = await montarLink(c); if (r) res.push(r); }
    if (!res.length && relays.length) { const r = await montarLink(relays[0]); if (r) res.push(r); }
    for (const c of outras) { const r = await montarLink(c); if (r) res.push(r); }
    return res;
  }

  async function deBloco(bloco, season, episode, prefTag) {
    const pref = [], alt = [];
    for (const raw of bloco.split('\n')) {
      const f = raw.trim().split('\t');
      if (f.length < 4) continue;
      if (parseInt(f[0], 10) === season && parseInt(f[1], 10) === episode) {
        (f[2].trim().toLowerCase() === prefTag ? pref : alt).push(...f[3].trim().split(','));
      }
    }
    return { urls: await ordenar(pref, alt), hasPref: pref.length > 0 };
  }

  async function blocoSerie(v) {
    const vd = await carregarVodM3u();
    if (vd) {
      const s = buscarSerieM3uPorTitulo(vd, v.title);
      if (s) return { __m3u: true, temporadas: s.temporadas };
    }
    const L = letraArquivo(v);
    const idx = await get(FILMES + 'series-' + L + '.txt');
    let pedaco = 0;
    const linha = idx ? acharLinha(idx, v.title) : null;
    if (linha) { const f = linha.split('\t'); if (f.length >= 3) pedaco = parseInt(f[2], 10) || 0; }
    let b = acharBloco(await get(FILMES + 'series-' + L + '-' + pedaco + '.txt'), v.title);
    if (b) return b;
    b = acharBloco(await get(FILMES + 'redeflix/links-animes.txt'), v.title);
    if (b) return b;
    return acharBloco(await get(FILMES + 'redeflix/links-doramas.txt'), v.title);
  }

  function episodios(bloco) {
    if (bloco && bloco.__m3u) {
      const m = new Map();
      for (const sKey of Object.keys(bloco.temporadas).sort((a, b) => Number(a) - Number(b))) {
        m.set(Number(sKey), Object.keys(bloco.temporadas[sKey]).map(Number).sort((a, b) => a - b));
      }
      return m;
    }
    const m = new Map();
    for (const raw of bloco.split('\n')) {
      const f = raw.trim().split('\t');
      if (f.length < 4) continue;
      const s = parseInt(f[0], 10), e = parseInt(f[1], 10);
      if (!Number.isFinite(s) || !Number.isFinite(e)) continue;
      if (!m.has(s)) m.set(s, new Set());
      m.get(s).add(e);
    }
    const out = new Map();
    [...m.keys()].sort((a, b) => a - b).forEach((s) => out.set(s, [...m.get(s)].sort((a, b) => a - b)));
    return out;
  }

  async function resolverFilme(v, prefTag) {
    if (v.m3uUrl) return { urls: [v.m3uUrl], hasPref: true };
    const t = await get(FILMES + 'filmes-' + letraArquivo(v) + '.txt');
    const linha = t ? acharLinha(t, v.title) : null;
    if (!linha) return { urls: [], hasPref: false };
    const pref = [], alt = [];
    linha.split('\t').slice(1).forEach((part) => {
      const eq = part.indexOf('=');
      if (eq > 1) (part.slice(0, eq).trim().toLowerCase() === prefTag ? pref : alt).push(...part.slice(eq + 1).split(','));
    });
    return { urls: await ordenar(pref, alt), hasPref: pref.length > 0 };
  }

  async function resolverEpisodio(v, bloco, season, episode, prefTag) {
    const b = bloco || (await blocoSerie(v));
    if (b && b.__m3u) {
      const url = b.temporadas[String(season)] && b.temporadas[String(season)][String(episode)];
      return { urls: url ? [url] : [], hasPref: !!url };
    }
    return deBloco(b, season, episode, prefTag);
  }

  function urlM3uAtual() { return urlM3u(); }
  function setUrlM3u(u) {
    try { if (u && u.trim()) localStorage.setItem('oc_m3u', u.trim()); else localStorage.removeItem('oc_m3u'); } catch (e) { /* sem armazenamento */ }
  }
  function urlVodM3uAtual() { return urlVodM3u(); }
  function setUrlVodM3u(u) {
    try { if (u && u.trim()) localStorage.setItem('oc_vodm3u', u.trim()); else localStorage.removeItem('oc_vodm3u'); } catch (e) { /* sem armazenamento */ }
  }

  window.TVData = {
    CATS, CAT_NOMES, isHttps, loadChannels, loadIndex, loadFiltros, rows, filtrar, buscar, normalizar,
    blocoSerie, episodios, resolverFilme, resolverEpisodio, limparCache, get, FILMES, CANAIS, paraWeb,
    urlM3uAtual, setUrlM3u, M3U_PADRAO,
    urlVodM3uAtual, setUrlVodM3u, VOD_M3U_PADRAO,
  };
})();
