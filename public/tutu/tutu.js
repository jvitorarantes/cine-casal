// Tutu TV (web) — só conteúdo infantil: canais, filmes e séries, com botões grandes e pesquisa por voz.
// Usa as mesmas listas do The Original TV (data.js). É a versão para navegador do app Tutu TV.
(function () {
  const $ = (id) => document.getElementById(id);
  const CORES = ['#ff5d7a', '#ff9f43', '#2ec4b6', '#7b5cff', '#4da8ff', '#ff8ed1'];
  const norm = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();

  // ---------------------------------------------------------------- o que é "de criança"
  const BOM = new Set([0, 9, 17]);                                   // Animação, Família, Infantil
  const PROIBIDO = new Set([6, 14, 15, 20, 21, 22, 24, 25, 27, 28]); // Crime, Guerra, Notícias, Novela, Reality, Soap, Suspense, Talk show, Terror
  const NOMES_VETADOS = ['simpsons', 'south park', "family guy", 'american dad', 'rick and morty', 'rick e morty', 'beavis', 'futurama', 'bojack', 'adult swim',
    'big mouth', 'desencanto', 'castlevania', 'invencivel', 'invincible', 'hazbin', 'helluva', "bob's burgers", 'cleveland', 'sausage', 'cabana', 'porn', 'sexo', 'erotic',
    'terror', 'aterroriz', 'horror', 'haunted', 'assombr', 'zumbi', 'zombie', 'walking dead', 'hellboy',
    'naruto', 'dragon ball', 'one piece', 'bleach', 'jujutsu', 'demon slayer', 'shingeki', 'attack on titan', 'death note', 'tokyo ghoul'].map(norm);
  const nomeOk = (t) => { const n = norm(t); return !NOMES_VETADOS.some((p) => n.includes(p)); };
  const CANAIS_EXTRAS = ['24h pica pau', '24h chaves'];

  let KIDS = null, CANAIS = null;

  async function canais() {
    if (CANAIS) return CANAIS;
    const todos = await TVData.loadChannels();
    CANAIS = todos.filter((c) => (norm(c.category) === 'infantil' || CANAIS_EXTRAS.includes(norm(c.name))) && nomeOk(c.name) && c.sources.length);
    return CANAIS;
  }

  // A lista "kids" vem em páginas A–Z; cada título é marcado como filme (f) ou série (s).
  async function kids() {
    if (KIDS) return KIDS;
    const info = new Map();
    const { itens } = await TVData.loadFiltros('kids');
    itens.forEach((v) => info.set(norm(v.title), v));
    const idx = await TVData.get(TVData.FILMES + 'roku/indice.txt');
    let capa = 'https://image.tmdb.org/t/p/w185';
    const tarefas = [];
    for (const raw of idx.split('\n')) {
      const l = raw.trim();
      if (l.startsWith('capa:')) { capa = l.slice(5).trim(); continue; }
      const p = l.split('\t');
      if (p[0] !== 'kids' || p.length < 3) continue;
      const paginas = Math.max(1, parseInt(p[2], 10) || 1), arq = p[1] === '#' ? '0' : p[1];
      for (let n = 1; n <= paginas; n++) tarefas.push({ letra: p[1], url: TVData.FILMES + 'roku/kids-' + arq + '-' + n + '.txt' });
    }
    const todos = [];
    for (let i = 0; i < tarefas.length; i += 8) {                       // 8 de cada vez
      const lote = await Promise.all(tarefas.slice(i, i + 8).map(async (t) => ({ t, txt: await TVData.get(t.url) })));
      for (const { t, txt } of lote) {
        for (const raw of (txt || '').split('\n')) {
          if (raw.startsWith('\t')) continue;
          const p = raw.trim().split('\t');
          if (p.length < 3 || !p[0]) continue;
          todos.push({ title: p[0], year: p[1] || '', poster: p[2].startsWith('/') ? capa + p[2] : p[2], series: p[3] === 's', letter: t.letra, category: 'kids' });
        }
      }
    }
    const vistos = new Set(), filmes = [], series = [];
    for (const v of todos) {
      if (!v.poster || !nomeOk(v.title)) continue;
      const i = info.get(norm(v.title));
      if (!i) continue;                                                 // sem dados de gênero: não arrisca
      const gs = new Set((i.genres || '').split(',').filter(Boolean).map(Number));
      if (![...gs].some((g) => BOM.has(g)) || [...gs].some((g) => PROIBIDO.has(g))) continue;
      if (vistos.has(v.poster)) continue;                               // mesmo título com outro nome
      vistos.add(v.poster);
      v.pop = i.pop; v.rating = i.rating;
      (v.series ? series : filmes).push(v);
    }
    const porPop = (a, b) => (b.pop - a.pop) || a.title.localeCompare(b.title, 'pt');
    filmes.sort(porPop); series.sort(porPop);
    KIDS = { filmes, series };
    return KIDS;
  }

  const NADA = new Set(['de', 'do', 'da', 'dos', 'das', 'o', 'a', 'os', 'as', 'e', 'um', 'uma', 'no', 'na', 'filme', 'desenho', 'serie', 'canal', 'quero', 'ver', 'assistir']);
  async function buscar(q) {
    const palavras = norm(q).split(' ').filter((p) => p && !NADA.has(p));
    if (!palavras.length) return [];
    const [cs, k] = [await canais(), await kids()];
    const pool = [...cs.map((c) => ({ tipo: 'canal', c, nome: c.name })), ...k.filmes.map((v) => ({ tipo: 'vod', v, nome: v.title })), ...k.series.map((v) => ({ tipo: 'vod', v, nome: v.title }))];
    let r = pool.filter((x) => palavras.every((p) => norm(x.nome).includes(p)));
    if (!r.length) r = pool.filter((x) => palavras.some((p) => norm(x.nome).includes(p)));
    return r;
  }

  // ---------------------------------------------------------------- histórico e "continuar de onde parou"
  const HKEY = 'tutu_hist';
  const lerHist = () => { try { return JSON.parse(localStorage.getItem(HKEY) || '[]'); } catch (e) { return []; } };
  const gravarHist = (l) => { try { localStorage.setItem(HKEY, JSON.stringify(l.slice(0, 60))); } catch (e) { /* sem armazenamento */ } };
  function registrar(e) {                                              // mais recente primeiro; um só registro por título/canal
    const l = lerHist().filter((x) => !(x.k === e.k && x.title === e.title));
    l.unshift(Object.assign({ em: Date.now() }, e)); gravarHist(l);
  }
  const paraContinuar = () => lerHist().find((x) => x.k === 'vod' && x.pos >= 20);   // parou depois dos 20 s e antes do fim
  const tempo = (n) => { n = Math.max(0, Math.floor(n)); const h = Math.floor(n / 3600), m = Math.floor((n % 3600) / 60), s = String(n % 60).padStart(2, '0'); return h ? h + ':' + String(m).padStart(2, '0') + ':' + s : m + ':' + s; };
  const rotuloHist = (x) => limpo(x.title) + (x.series && x.season > 0 ? ' · T' + x.season + ' E' + x.episode : '');
  const vodDe = (x) => ({ title: x.title, poster: x.poster, series: !!x.series, letter: x.letter || '', category: x.category || 'kids', year: x.year || '' });

  // ---------------------------------------------------------------- telas
  const tela = $('tela');
  function h(tag, props, ...kids) {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(props || {})) { if (k === 'class') e.className = v; else if (k === 'text') e.textContent = v; else if (k.startsWith('on')) e[k] = v; else e.setAttribute(k, v); }
    for (const c of kids.flat()) if (c != null) e.append(c.nodeType ? c : document.createTextNode(c));
    return e;
  }
  function aviso(t) { const a = $('aviso'); a.textContent = t; a.classList.remove('hidden'); clearTimeout(aviso.t); aviso.t = setTimeout(() => a.classList.add('hidden'), 3500); }
  const limpo = (t) => String(t || '').replace(/\s*\(\d{4}\)\s*$/, '');

  // navegação com o botão "voltar" do aparelho
  function ir(view, dados, trocar) {
    const estado = { view, dados: dados || {} };
    if (trocar) history.replaceState(estado, ''); else history.pushState(estado, '');
    desenhar(estado);
  }
  window.addEventListener('popstate', (e) => {
    if (!$('player').classList.contains('hidden')) fecharPlayer(true);
    desenhar(e.state || { view: 'inicio', dados: {} });
  });

  function desenhar(e) {
    window.scrollTo(0, 0); document.body.scrollTop = 0;   // (em pé, o corpo da página é que rola)
    ({ inicio: telaInicio, lista: telaLista, serie: telaSerie })[e.view](e.dados);
  }

  // ---- fala (Web Speech API: Chrome, Edge e Safari)
  const Fala = window.SpeechRecognition || window.webkitSpeechRecognition;
  let escutando = null;
  function fecharOuvindo() { $('ouvindo').classList.add('hidden'); $('ouvindo').classList.remove('fala'); if (escutando) { try { escutando.abort(); } catch (e) { /* já parou */ } escutando = null; } }
  function ouvir() {
    if (!Fala) return;
    const r = new Fala();
    r.lang = 'pt-BR'; r.interimResults = true; r.maxAlternatives = 3;
    const tela = $('ouvindo'), st = $('o-status'), fr = $('o-frase');
    st.textContent = 'Já pode falar! 🎤'; fr.textContent = 'Diga o nome do desenho…'; tela.classList.remove('fala'); tela.classList.remove('hidden');
    let resposta = false;
    const terminar = (msg) => { st.textContent = msg; fr.textContent = 'Toque no 🎤 e tente de novo!'; setTimeout(() => { if (escutando === r) fecharOuvindo(); }, 1800); };
    r.onstart = () => { st.textContent = 'Já pode falar! 🎤'; };
    r.onaudiostart = () => { st.textContent = 'Já pode falar! 🎤'; };
    r.onspeechstart = () => { st.textContent = 'Estou te ouvindo 👂'; tela.classList.add('fala'); };
    r.onspeechend = () => { st.textContent = 'Pensando… 🤔'; tela.classList.remove('fala'); };
    r.onresult = (ev) => {
      let texto = '', final = false;
      for (let i = ev.resultIndex || 0; i < ev.results.length; i++) { texto = ev.results[i][0].transcript; if (ev.results[i].isFinal) final = true; }
      if (texto) fr.textContent = '“' + texto.trim() + '”';
      if (final && texto.trim()) {
        resposta = true; const q = texto.trim(); fecharOuvindo();
        const jaBusca = window.history.state && window.history.state.view === 'lista' && window.history.state.dados.tipo === 'busca';
        ir('lista', { tipo: 'busca', q }, jaBusca);
      }
    };
    r.onerror = (ev) => { if (resposta) return; resposta = true; terminar(ev.error === 'not-allowed' || ev.error === 'service-not-allowed' ? 'Libere o microfone 🎤' : ev.error === 'no-speech' ? 'Não ouvi nada 😢' : 'Ops! Não consegui ouvir 😢'); };
    r.onend = () => { if (!resposta && escutando === r) { resposta = true; terminar('Não ouvi nada 😢'); } };
    escutando = r;
    try { r.start(); } catch (x) { /* já está ouvindo */ }
  }
  $('o-cancelar').onclick = fecharOuvindo;

  const botaoMic = (cls) => (Fala ? h('button', { class: 'botao azul ' + (cls || ''), text: '🎤', title: 'Falar o nome', onclick: ouvir }) : null);

  function telaInicio() {
    const tile = (emoji, nome, cor, tipo) => h('button', { class: 'tile', style: 'background:' + cor, onclick: () => ir('lista', { tipo }) },
      h('span', { class: 'emoji', text: emoji }), h('span', { class: 'nome', text: nome }));
    const mic = Fala ? h('button', { class: 'botao azul', text: '🎤  Falar', onclick: ouvir }) : null;
    const c = paraContinuar();
    const faixa = c ? h('button', { class: 'continuar', onclick: () => abrirHist(c) }, h('img', { src: c.poster, alt: '' }), h('span', { text: '▶  Continuar: ' + rotuloHist(c) + '  (' + tempo(c.pos) + ')' })) : null;
    tela.replaceChildren(h('div', { class: 'inicio' },
      h('div', { class: 'topo-inicio' }, h('img', { src: 'favicon.svg', alt: '' }), h('h1', { text: 'Tutu TV' }), mic),
      faixa,
      h('div', { class: 'tiles' }, tile('📺', 'Canais', '#ff5d7a', 'canais'), tile('🎬', 'Filmes', '#ff9f43', 'filmes'), tile('🧸', 'Séries', '#2ec4b6', 'series'), tile('🕘', 'Já assisti', '#7b5cff', 'hist'))));
    const t = tela.querySelector('.tile'); if (t) t.focus({ preventScroll: true });
  }

  const TITULOS = { canais: '📺  Canais', filmes: '🎬  Filmes', series: '🧸  Séries', hist: '🕘  Já assisti' };

  function cabecalho(titulo) {
    return h('div', { class: 'barra' }, h('button', { class: 'botao roxo', text: '⬅ Início', onclick: () => (history.length > 1 ? history.back() : ir('inicio', {}, true)) }), h('h2', { text: titulo }), botaoMic());
  }

  async function telaLista({ tipo, q }) {
    const grade = h('div', { class: 'grade' });
    tela.replaceChildren(cabecalho(tipo === 'busca' ? '🎤  “' + q + '”' : TITULOS[tipo]), h('div', { class: 'vazio', text: 'Carregando… 🌈', id: 'carregando' }));
    let itens;
    try {
      if (tipo === 'hist') itens = lerHist().map((x) => ({ tipo: 'hist', h: x, nome: x.title }));
      else if (tipo === 'busca') itens = await buscar(q);
      else if (tipo === 'canais') itens = (await canais()).map((c) => ({ tipo: 'canal', c, nome: c.name }));
      else { const k = await kids(); itens = (tipo === 'filmes' ? k.filmes : k.series).map((v) => ({ tipo: 'vod', v, nome: v.title })); }
    } catch (e) { itens = []; }
    const car = $('carregando'); if (car) car.remove();
    if (!itens.length) { tela.append(h('div', { class: 'vazio', text: tipo === 'busca' ? 'Não achei esse 😢\nToque no 🎤 e fale de novo!' : tipo === 'hist' ? 'Ainda não tem nada aqui 🍿\nAssista algo e ele aparece!' : 'Ops! A lista não abriu agora 😢\nTente de novo daqui a pouco.' })); return; }
    tela.append(grade);
    let n = 0;
    const sent = h('div', { id: 'sentinela' });
    const mais = () => {
      for (const x of itens.slice(n, n + 60)) grade.append(cartao(x, n++));
      if (n >= itens.length) { sent.remove(); obs.disconnect(); }
    };
    const obs = new IntersectionObserver((es) => { if (es[0].isIntersecting) mais(); }, { rootMargin: '600px' });
    tela.append(sent); mais(); obs.observe(sent);
  }

  // "Cartoon Network" → CN; "Gloob" → Gl; "24H Pica Pau" → PP
  function iniciais(nome) {
    const n = String(nome || '').replace(/^24h\s*/i, '').replace(/[^\p{L}\p{N} ]/gu, ' ').trim(), p = n.split(/\s+/);
    if (!n) return 'TV';
    if (p.length >= 2) return (p[0][0] + p[1][0]).toUpperCase();
    return n.length >= 2 ? n[0].toUpperCase() + n[1].toLowerCase() : n.toUpperCase();
  }
  // Logo do canal com substituto (bolinha colorida com as iniciais) que some quando a imagem carrega
  function logoCanal(c, i) {
    const ph = h('span', { class: 'ph', style: 'background:' + CORES[(i + 3) % CORES.length], text: iniciais(c.name) });
    const img = h('img', { alt: '', loading: 'lazy', referrerpolicy: 'no-referrer' });
    img.onload = () => { if (img.naturalWidth > 1) ph.style.display = 'none'; };
    img.onerror = () => img.remove();
    if (c.logo) img.src = c.logo;
    return h('div', { class: 'logo-box' }, ph, img);
  }

  function cartao(x, i) {
    const cor = CORES[i % CORES.length];
    if (x.tipo === 'hist') {
      const e = x.h, vod = e.k === 'vod';
      const topo = vod ? h('img', { class: 'capa', src: e.poster, alt: '', loading: 'lazy' }) : logoCanal({ name: e.title, logo: e.poster }, i);
      const prog = vod && e.pos >= 20 && e.dur > 0 ? h('div', { class: 'prog' }, h('i', { style: 'width:' + Math.min(100, Math.round((e.pos / e.dur) * 100)) + '%' })) : null;
      return h('button', { class: 'cartao', style: 'background:' + cor, onclick: () => abrirHist(e) }, topo, prog,
        h('span', { class: 'nome', text: (vod ? (e.series ? '🧸 ' : '🎬 ') : '📺 ') + rotuloHist(e) }),
        vod && e.pos >= 20 ? h('span', { class: 'retomar', text: '▶ continuar ' + tempo(e.pos) }) : null);
    }
    if (x.tipo === 'canal') {
      return h('button', { class: 'cartao', style: 'background:' + cor, onclick: () => tocarCanal(x.c) }, logoCanal(x.c, i), h('span', { class: 'nome', text: '📺 ' + x.c.name }));
    }
    const v = x.v;
    return h('button', { class: 'cartao', style: 'background:' + cor, onclick: () => (v.series ? ir('serie', { v }) : tocarFilme(v)) },
      h('img', { class: 'capa', src: v.poster, alt: '', loading: 'lazy' }), h('span', { class: 'nome', text: (v.series ? '🧸 ' : '🎬 ') + limpo(v.title) }));
  }

  async function abrirHist(e) {
    if (e.k === 'vod') {
      const v = vodDe(e);
      if (e.series) tocarEpisodio(v, e.season || 1, e.episode || 1, e.pos || 0); else tocarFilme(v, e.pos || 0);
      return;
    }
    const c = (await canais()).find((x) => x.name === e.title);
    if (c) tocarCanal(c); else aviso('Ops! Esse canal não está aqui agora 😢');
  }

  // ---- série: temporadas e episódios
  async function telaSerie({ v }) {
    tela.replaceChildren(h('div', { class: 'barra' }, h('button', { class: 'botao roxo', text: '⬅ Voltar', onclick: () => history.back() }), h('h2', { text: '🧸  ' + limpo(v.title) })),
      h('div', { class: 'vazio', id: 'carregando', text: 'Procurando os episódios… 🌈' }));
    let bloco = '', eps = new Map();
    try { bloco = await TVData.blocoSerie(v); eps = bloco ? TVData.episodios(bloco) : new Map(); } catch (e) { /* sem episódios */ }
    sessao = { titulo: v.title, bloco, eps };
    $('carregando').remove();
    if (!eps.size) { tela.append(h('div', { class: 'vazio', text: 'Ops! Esta série ainda não tem episódios 😢\nEscolha outra.' })); return; }
    let temp = [...eps.keys()][0];
    const temporadas = h('div', { class: 'temporadas' });
    const lista = h('div', { class: 'eps' });
    const pintar = () => {
      temporadas.querySelectorAll('.botao').forEach((b) => b.classList.toggle('sel', Number(b.dataset.t) === temp));
      lista.replaceChildren(...eps.get(temp).map((e, i) => h('button', { class: 'ep', style: 'background:' + CORES[i % CORES.length], text: String(e), onclick: () => tocarEpisodio(v, temp, e) })));
    };
    if (eps.size > 1) [...eps.keys()].forEach((s, i) => temporadas.append(h('button', { class: 'botao', 'data-t': String(s), style: 'background:' + CORES[i % CORES.length], text: 'Temporada ' + s, onclick: () => { temp = s; pintar(); } })));
    tela.append(h('div', { class: 'serie-corpo' }, h('img', { class: 'serie-capa', src: v.poster, alt: '' }), h('div', { class: 'serie-dir' }, eps.size > 1 ? temporadas : null, lista)));
    pintar();
  }

  // ---------------------------------------------------------------- player
  let sessao = null, hls = null, atual = null, ocultar = null;
  const video = $('vid');

  function mostrarBarra() { $('p-barra').classList.remove('off'); clearTimeout(ocultar); ocultar = setTimeout(() => { if (!video.paused) $('p-barra').classList.add('off'); }, 3500); }
  ['mousemove', 'touchstart', 'click', 'keydown'].forEach((e) => $('player').addEventListener(e, mostrarBarra, { passive: true }));
  const status = (t) => { const s = $('p-status'); s.textContent = t || ''; s.classList.toggle('hidden', !t); };

  function abrirPlayer(titulo) {
    $('player').classList.remove('hidden'); document.body.style.overflow = 'hidden';
    $('p-titulo').textContent = titulo || ''; mostrarBarra(); status('Já vai começar… 🍿');
    if (!window.history.state || window.history.state.view !== 'player') history.pushState({ view: 'player', dados: {} }, '');
  }
  function fecharPlayer(vindoDoBotaoVoltar) {
    if ($('player').classList.contains('hidden')) return;
    salvarPos(true);
    destruirHls(); video.pause(); video.removeAttribute('src'); video.load();
    $('player').classList.add('hidden'); document.body.style.overflow = ''; atual = null; if (window.__ajustarTela) window.__ajustarTela();
    if (!vindoDoBotaoVoltar && window.history.state && window.history.state.view === 'player') history.back();
  }
  const destruirHls = () => { if (hls) { hls.destroy(); hls = null; } };
  $('p-voltar').onclick = () => fecharPlayer(false);
  $('p-outro').onclick = () => outro();
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') fecharPlayer(false); });

  function tocar(url, inicio) {
    destruirHls(); status('Já vai começar… 🍿');
    video.removeAttribute('src');
    if (inicio > 5) video.addEventListener('loadedmetadata', () => { try { video.currentTime = inicio; } catch (e) { /* ainda não dá */ } }, { once: true });
    if (/\.m3u8/i.test(url) && !video.canPlayType('application/vnd.apple.mpegurl') && window.Hls && Hls.isSupported()) {
      hls = new Hls({ maxBufferLength: 30 });
      hls.on(Hls.Events.ERROR, (e, d) => { if (d.fatal) falhou(); });
      hls.loadSource(url); hls.attachMedia(video);
    } else video.src = url;
    video.play().catch(() => { /* o navegador pode pedir um toque: os controles do vídeo aparecem */ });
  }
  // guarda onde parou (a cada 8 s, ao pausar, ao terminar e ao fechar)
  let ultimoSalvo = 0;
  function salvarPos(agora) {
    if (!atual || !atual.v || !isFinite(video.currentTime)) return;
    const t = Date.now(); if (!agora && t - ultimoSalvo < 8000) return; ultimoSalvo = t;
    const dur = isFinite(video.duration) ? video.duration : 0;
    const perto = dur > 0 && video.currentTime > dur - 30;               // quase no fim: recomeça do zero
    const v = atual.v;
    registrar({ k: 'vod', title: v.title, poster: v.poster, series: !!v.series, season: atual.s || 0, episode: atual.e || 0, letter: v.letter || '', category: v.category || 'kids', year: v.year || '',
      pos: perto ? 0 : Math.floor(video.currentTime), dur: Math.floor(dur) });
  }
  video.addEventListener('timeupdate', () => salvarPos(false));
  video.addEventListener('pause', () => { if (!video.ended) salvarPos(true); });
  video.addEventListener('playing', () => status(''));
  video.addEventListener('waiting', () => { if (atual) status('Já vai começar… 🍿'); });
  video.addEventListener('error', () => falhou());
  video.addEventListener('ended', () => { if (atual && atual.v) { const v = atual.v; registrar({ k: 'vod', title: v.title, poster: v.poster, series: !!v.series, season: atual.s || 0, episode: atual.e || 0, letter: v.letter || '', category: v.category || 'kids', year: v.year || '', pos: 0, dur: 0 }); } if (atual && atual.v && atual.v.series) proximoEpisodio(); });

  function usaveis(urls) {
    return TVData.paraWeb(urls);   // https direto; http passa pelo servidor (o navegador bloqueia vídeo http numa página https)
  }
  function iniciar(urls, info) {
    const boas = usaveis(urls);
    if (!boas.length) {
      status(urls.length ? 'Esse só abre no app do Tutu TV 📱\nO navegador não deixa tocar este aqui.' : 'Ops! Ainda não achei esse 😢\nVolte e escolha outro.');
      atual = null; return;
    }
    atual = Object.assign({ urls: boas, i: 0 }, info);
    tocar(boas[0], info && info.inicio);
  }
  function falhou() {
    if (!atual) return;
    if (atual.i + 1 < atual.urls.length) { atual.i++; tocar(atual.urls[atual.i], video.currentTime > 5 ? video.currentTime : atual.inicio); return; }
    fetch('/api/relay/uso').then((r) => r.json()).catch(() => null).then((u) => {
      status(u && u.bloqueado ? 'Os vídeos pelo site descansam até o mês que vem 😴\nUse o app Tutu TV no celular!' : 'Ops! Esse vídeo não quis abrir 😢\nToque em "🔄 Outro" para tentar de novo.');
    });
  }
  function outro() {
    if (!atual || atual.urls.length < 2) { aviso('Só tem esse jeito de assistir 😊'); return; }
    atual.i = (atual.i + 1) % atual.urls.length; tocar(atual.urls[atual.i], video.currentTime > 5 ? video.currentTime : atual.inicio);
  }

  function tocarCanal(c) {
    registrar({ k: 'canal', title: c.name, poster: c.logo || '', pos: 0 });
    abrirPlayer(c.name);
    iniciar(c.sources.map((s) => s.url), { c });
  }
  async function tocarFilme(v, inicio) {
    registrar({ k: 'vod', title: v.title, poster: v.poster, series: false, season: 0, episode: 0, letter: v.letter || '', category: v.category || 'kids', year: v.year || '', pos: inicio || 0, dur: 0 });
    abrirPlayer(limpo(v.title));
    try { const r = await TVData.resolverFilme(v, 'dub'); iniciar(r.urls, { v, inicio }); } catch (e) { iniciar([], { v }); }
  }
  async function tocarEpisodio(v, s, e, inicio) {
    registrar({ k: 'vod', title: v.title, poster: v.poster, series: true, season: s, episode: e, letter: v.letter || '', category: v.category || 'kids', year: v.year || '', pos: inicio || 0, dur: 0 });
    abrirPlayer(limpo(v.title) + ' · T' + s + ' E' + e);
    try {
      let bloco;
      if (sessao && sessao.titulo === v.title) bloco = sessao.bloco;
      else { bloco = await TVData.blocoSerie(v); sessao = { titulo: v.title, bloco, eps: bloco ? TVData.episodios(bloco) : new Map() }; }   // (para passar ao próximo episódio mesmo vindo do histórico)
      const r = await TVData.resolverEpisodio(v, bloco, s, e, 'dub');
      iniciar(r.urls, { v, s, e, inicio });
    } catch (x) { iniciar([], { v }); }
  }
  function proximoEpisodio() {
    const { v, s, e } = atual; const eps = sessao && sessao.eps; if (!eps) return;
    const lista = eps.get(s) || []; const prox = lista[lista.indexOf(e) + 1];
    if (prox != null) return tocarEpisodio(v, s, prox);
    const chaves = [...eps.keys()]; const ns = chaves[chaves.indexOf(s) + 1];
    if (ns != null) return tocarEpisodio(v, ns, eps.get(ns)[0]);
    fecharPlayer(false);
  }

  // Sempre deitado: o app instalado já nasce deitado (manifest); no navegador tenta travar no primeiro toque.
  document.addEventListener('click', () => { try { if (screen.orientation && screen.orientation.lock) screen.orientation.lock('landscape').catch(() => {}); } catch (e) { /* sem suporte */ } }, { once: true });

  window.Tutu = { kids, canais, buscar };   // usado nos testes
  history.replaceState({ view: 'inicio', dados: {} }, '');
  telaInicio();
})();
