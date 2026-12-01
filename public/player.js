// Cine Casal (web) — player.
// Toca canais e filmes/séries (HLS e MP4) e, dentro de uma sala, mantém todos em sincronia:
// quem criou a sala envia play/pausa/avançar/batimento; os convidados acompanham.
(function () {
  const $ = (id) => document.getElementById(id);
  const P = { hooks: { history() {}, toast() {}, versao: () => 'dub', setVersao() {}, onClose() {} } };
  let video, hls = null, st = null, gen = 0, pendingPlay = false;
  let tickTimer = null, hideTimer = null, saveTimer = null, iniciado = false;

  const room = () => TVRoom.active;
  const follow = () => TVRoom.active && !TVRoom.host;
  const host = () => TVRoom.active && TVRoom.host;
  const fmt = (n) => { n = Math.max(0, Math.floor(n)); return Math.floor(n / 60) + ':' + String(n % 60).padStart(2, '0'); };
  const hostName = (u) => { try { return new URL(u).hostname; } catch (e) { return u; } };

  function setStatus(msg) { const s = $('p-status'); s.textContent = msg || ''; s.classList.toggle('hidden', !msg); }
  function showWarn(html) { const w = $('p-warn'); w.innerHTML = html; w.classList.remove('hidden'); setStatus(''); showBars(true); }
  function hideWarn() { $('p-warn').classList.add('hidden'); }

  const BARRAS = ['p-top', 'p-bar', 'p-guest'];
  function showBars(keep) {
    BARRAS.forEach((i) => $(i).classList.remove('off'));
    clearTimeout(hideTimer);
    // Pausado (ou com aviso na tela): as barras ficam. Tocando: somem depois de 3,5 s e voltam ao tocar/mexer o mouse.
    if (!keep) hideTimer = setTimeout(() => {
      if (!$('p-warn').classList.contains('hidden') || (video && video.paused)) return;
      BARRAS.forEach((i) => $(i).classList.add('off'));
      $('p-menu').classList.add('hidden'); $('reacts').classList.add('hidden');
    }, 3500);
  }

  const fmtT = (n) => {
    n = Math.max(0, Math.floor(n || 0));
    const h = Math.floor(n / 3600), m = Math.floor((n % 3600) / 60), s = String(n % 60).padStart(2, '0');
    return h ? h + ':' + String(m).padStart(2, '0') + ':' + s : m + ':' + s;
  };
  let arrastando = false;
  function atualizarBarra() {
    if (!video) return;
    const dur = isFinite(video.duration) ? video.duration : 0;
    $('p-time').textContent = dur ? fmtT(video.currentTime) + ' / ' + fmtT(dur) : fmtT(video.currentTime);
    if (dur && !arrastando) $('p-seek').value = String(Math.round((video.currentTime / dur) * 1000));
    $('p-play').textContent = video.paused ? '▶' : '⏸';
  }

  function destruirHls() { if (hls) { try { hls.destroy(); } catch (e) { /* já destruído */ } hls = null; } }

  function bind() {
    if (iniciado) return;
    iniciado = true;
    video = $('vid');
    video.addEventListener('playing', () => {
      setStatus('');
      if (pendingPlay && host() && st && st.kind !== 'live') { pendingPlay = false; TVRoom.control('play', video.currentTime); }
    });
    video.addEventListener('playing', () => { jaTocou = true; });
    video.addEventListener('canplay', () => { if (follow()) { applyExpected(!alinhou); alinhou = true; } }); // alinha de verdade só na abertura; depois de travadas, nada de pular
    video.addEventListener('timeupdate', atualizarBarra);
    video.addEventListener('durationchange', atualizarBarra);
    video.addEventListener('play', atualizarBarra);
    video.addEventListener('pause', () => { atualizarBarra(); showBars(true); });
    // Controles próprios (os do navegador somem e, no celular, ninguém acha): play/pausa, minutos e barra de avançar.
    $('p-play').onclick = () => { if (follow() || !video.src) return; if (video.paused) video.play().catch(() => {}); else video.pause(); };
    $('p-sync').onclick = () => { TVRoom.delay = 0; ultimoSalto = 0; applyExpected('sync'); P.hooks.toast('Sincronizado com quem controla a sala 🔄'); };
    const seek = $('p-seek');
    seek.addEventListener('input', () => { arrastando = true; if (isFinite(video.duration)) $('p-time').textContent = fmtT((seek.value / 1000) * video.duration) + ' / ' + fmtT(video.duration); });
    seek.addEventListener('change', () => { arrastando = false; if (!follow() && isFinite(video.duration)) video.currentTime = (seek.value / 1000) * video.duration; });
    video.addEventListener('waiting', () => {
      setStatus('Carregando…');
      // Convidado que trava: se continuar parado por 1,5 s, aumenta o atraso em 1 s (até 6 s) e volta ao ponto da sala.
      if (follow() && st && st.kind !== 'live' && TVRoom.exp.playing) {
        setTimeout(() => {
          const agora = Date.now();
          if (!jaTocou || video.readyState >= 3 || !TVRoom.exp.playing || agora - ultimoAjuste < 8000 || TVRoom.delay >= 6) return;
          ultimoAjuste = agora; TVRoom.delay += 1; // só aumenta a folga: o vídeo segue liso e se acerta devagar
          P.hooks.toast('Conexão lenta: aumentei a folga para ' + TVRoom.delay + ' s');
        }, 1500);
      }
    });
    video.addEventListener('error', () => onFail());
    video.addEventListener('play', () => {
      if (host() && st && st.kind !== 'live' && !pendingPlay) TVRoom.control('play', video.currentTime);
      else if (follow() && st && st.kind !== 'live' && !TVRoom.exp.playing) setTimeout(() => applyExpected(false), 200); // sala pausada: convidado não retoma sozinho
    });
    video.addEventListener('pause', () => {
      if (!st || video.ended) return;
      if (host() && st.kind !== 'live' && !pendingPlay) TVRoom.control('pause', video.currentTime);
      else if (follow() && st.kind !== 'live' && TVRoom.exp.playing) setTimeout(() => applyExpected(false), 300);
    });
    video.addEventListener('seeked', () => {
      if (host() && st && st.kind !== 'live' && !pendingPlay) TVRoom.control('seek', video.currentTime);
    });
    video.addEventListener('ended', () => { if (!follow()) proximo(); });
    $('p-back').onclick = () => P.close();
    $('p-src').onclick = menuFonte;
    $('p-ver').onclick = trocarVersao;
    $('p-prev').onclick = () => zap(-1);
    $('p-next').onclick = () => zap(1);
    $('p-more').onclick = (e) => { e.stopPropagation(); $('p-menu').classList.toggle('hidden'); $('reacts').classList.add('hidden'); };
    $('p-menu').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b && b.id !== 'p-react') $('p-menu').classList.add('hidden'); });
    document.addEventListener('click', (e) => { if (!e.target.closest('#p-menu,#p-more,#p-react,#reacts')) { $('p-menu').classList.add('hidden'); $('reacts').classList.add('hidden'); } });
    $('p-react').onclick = () => { $('p-menu').classList.add('hidden'); $('reacts').classList.toggle('hidden'); };
    $('p-invite').onclick = () => P.hooks.convidar && P.hooks.convidar();
    $('reacts').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) { TVRoom.react(b.textContent); $('reacts').classList.add('hidden'); } });
    $('p-chat').onclick = () => (P.hooks.chat ? P.hooks.chat() : P.hooks.cartinha && P.hooks.cartinha());
    $('p-fs').onclick = tela;
    $('p-mute').onclick = () => { video.muted = !video.muted; $('p-mute').textContent = video.muted ? '🔇' : '🔊'; };
    $('p-unlock-btn').onclick = () => { $('p-unlock').classList.add('hidden'); video.muted = false; if (follow()) applyExpected(true); else video.play().catch(() => {}); };
    ['mousemove', 'touchstart', 'click'].forEach((e) => $('player').addEventListener(e, () => showBars(false), { passive: true }));
    document.addEventListener('keydown', (e) => {
      if (!P.isOpen() || e.target.matches('input,textarea,select')) return;
      if (e.key === 'Escape') { P.close(); return; }
      if (follow()) return;
      if (st && st.kind === 'live') {
        if (e.key === 'ArrowUp') zap(-1); else if (e.key === 'ArrowDown') zap(1);
      } else if (e.key === ' ') { e.preventDefault(); video.paused ? video.play() : video.pause(); }
      else if (e.key === 'ArrowRight') video.currentTime += 10;
      else if (e.key === 'ArrowLeft') video.currentTime -= 10;
    });
  }

  const emPe = () => window.innerHeight > window.innerWidth;
  const fsAtivo = () => document.fullscreenElement || document.webkitFullscreenElement;
  function girar(on) { $('player').classList.toggle('rot', on); }

  // Tela cheia: na página inteira (para o chat, avisos e corações continuarem visíveis), deitando a tela do celular.
  async function tela() {
    const raiz = document.documentElement;
    if (fsAtivo()) {
      try { (document.exitFullscreen || document.webkitExitFullscreen).call(document); } catch (e) { /* já saiu */ }
      return;
    }
    if ($('player').classList.contains('rot')) { girar(false); return; }
    const pedir = raiz.requestFullscreen || raiz.webkitRequestFullscreen;
    if (pedir) {
      try { await pedir.call(raiz, { navigationUI: 'hide' }); } catch (e) { /* tenta o plano B */ }
      if (fsAtivo()) {
        // Android: trava em paisagem. Se o aparelho não deixar (ou a tela não deitar de fato), deita o player pelo CSS.
        try { await screen.orientation.lock('landscape'); } catch (e) { /* confere abaixo */ }
        await new Promise((r) => setTimeout(r, 500));
        if (fsAtivo() && emPe()) girar(true);
        return;
      }
    }
    if (video.webkitEnterFullscreen && video.readyState > 0) { try { video.webkitEnterFullscreen(); return; } catch (e) { /* plano C */ } } // iPhone
    if (emPe()) girar(true);
  }
  document.addEventListener('fullscreenchange', () => {
    if (!fsAtivo()) { try { screen.orientation.unlock(); } catch (e) { /* sem suporte */ } girar(false); }
  });
  window.addEventListener('resize', () => { if (!emPe()) girar(false); }); // o celular foi deitado de verdade

  // ------------------------------------------------------------- abrir
  P.isOpen = () => !!st && !$('player').classList.contains('hidden');

  P.open = (spec) => {
    jaTocou = false; alinhou = false;
    bind();
    cleanup(false);
    st = Object.assign({ srcs: [], srcIdx: 0, season: 1, episode: 1, startSec: 0 }, spec);
    st.versao = P.hooks.versao();
    $('player').classList.remove('hidden');
    document.body.classList.add('no-scroll');
    hideWarn();
    $('p-unlock').classList.add('hidden');
    const guest = follow();
    video.controls = false;                          // usamos a barra própria (#p-bar)
    $('p-guest').classList.toggle('hidden', !guest); // convidado só acompanha: quem criou a sala controla
    $('p-play').classList.toggle('hidden', guest);
    $('p-seek').disabled = guest;
    const aoVivo = st.kind === 'live';
    $('p-seek').classList.toggle('hidden', aoVivo);
    $('p-time').classList.toggle('hidden', aoVivo);
    $('p-bar').classList.toggle('hidden', aoVivo && guest);
    $('p-sync').classList.toggle('hidden', !guest || aoVivo);
    atualizarBarra();
    $('p-prev').classList.toggle('hidden', st.kind !== 'live' || guest);
    $('p-next').classList.toggle('hidden', st.kind !== 'live' || guest);
    $('p-ver').classList.toggle('hidden', st.kind !== 'vod');
    $('p-chat').classList.toggle('hidden', !room());
    ['p-react', 'p-invite'].forEach((i) => $(i).classList.toggle('hidden', !room()));
    $('reacts').classList.add('hidden'); $('p-menu').classList.add('hidden');
    atualizarVersaoBtn();
    showBars(false);
    clearInterval(tickTimer);
    tickTimer = setInterval(() => {
      if (host() && st && st.kind !== 'live' && !video.paused && video.readyState >= 3) TVRoom.control('tick', video.currentTime);
    }, 4000);
    clearInterval(saveTimer);
    saveTimer = setInterval(salvarPosicao, 15000);
    if (st.kind === 'live') carregarCanal();
    else if (st.kind === 'vod') carregarVod();
    else carregarUrl();
  };

  function cleanup(fechar) {
    gen++;
    destruirHls();
    if (video) { video.pause(); video.removeAttribute('src'); video.load(); }
    clearInterval(tickTimer); clearInterval(saveTimer); clearTimeout(hideTimer);
    pendingPlay = false;
    if (fechar) { $('player').classList.add('hidden'); document.body.classList.remove('no-scroll'); }
  }

  P.close = () => {
    if (!st) return;
    salvarPosicao();
    if (host() && st && st.kind !== 'live' && video && video.currentTime > 20 && P.hooks.guardarRetomar) P.hooks.guardarRetomar(TVRoom.content, video.currentTime);
    if (host()) TVRoom.stop();                     // quem criou fechou o player: os convidados voltam para a espera
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    cleanup(true);
    st = null;
    P.hooks.onClose();
  };

  // Conteúdo recebido da sala (convidado) ou escolhido aqui.
  P.openContent = async (c, startSec) => {
    TVRoom.lastKey = TVRoom.keyOf(c);
    const k = c.k;
    if (k === 'vod') {
      P.open({ kind: 'vod', vod: { title: c.title, poster: c.poster, letter: c.letter, series: !!c.series, year: c.year, category: c.category },
        season: Math.max(1, c.season || 1), episode: Math.max(1, c.episode || 1), startSec: startSec || 0 });
    } else if (k === 'live') {
      const all = await TVData.loadChannels();
      const i = all.findIndex((x) => x.name === c.name);
      if (i < 0) { P.hooks.toast('Canal da sala não encontrado: ' + c.name); return; }
      P.open({ kind: 'live', channels: all, index: i });
    } else if (k === 'url') {
      P.open({ kind: 'url', url: c.url, startSec: startSec || 0 });
    }
  };

  function anunciar(c) {
    if (!room()) return;
    const key = TVRoom.keyOf(c);
    if (host() && key !== TVRoom.lastKey) TVRoom.pushContent(c); else TVRoom.lastKey = key;
  }

  // ------------------------------------------------------- carregar conteúdo
  function titulo() {
    if (st.kind === 'live') return st.channels[st.index].name;
    if (st.kind === 'url') return 'Vídeo da sala';
    return st.vod.title + (st.vod.series ? '  ·  T' + st.season + ' E' + st.episode : '');
  }

  function carregarCanal() {
    const ch = st.channels[st.index];
    $('p-title').textContent = (st.index + 1) + '  ' + ch.name;
    anunciar(TVRoom.contentLive(ch.name));
    P.hooks.history({ kind: 'channel', title: ch.name, poster: ch.logo || '' });
    const boas = TVData.paraWeb(ch.sources.map((s) => s.url));
    if (!boas.length) { avisoHttp(ch.sources.length); return; }
    st.srcs = boas; st.srcIdx = 0;
    tocar(st.srcs[0], 0);
  }

  async function carregarVod() {
    const my = ++gen;
    $('p-title').textContent = titulo();
    setStatus('Procurando fontes…');
    if (!st.url) {
      anunciar(TVRoom.contentVod(st.vod, st.season, st.episode));
      P.hooks.history(entradaHistorico(st.startSec));
    }
    let res;
    try {
      if (st.vod.series) {
        if (st.bloco === undefined || st.blocoTitulo !== st.vod.title) { st.bloco = await TVData.blocoSerie(st.vod); st.blocoTitulo = st.vod.title; st.eps = TVData.episodios(st.bloco); }
        res = await TVData.resolverEpisodio(st.vod, st.bloco, st.season, st.episode, st.versao);
      } else res = await TVData.resolverFilme(st.vod, st.versao);
    } catch (e) { res = { urls: [], hasPref: false }; }
    if (my !== gen || !st) return;
    if (!res.urls.length && st.vod.series) {          // pode ser um filme marcado como série (acontece em Kids)
      try { const f = await TVData.resolverFilme(st.vod, st.versao); if (f.urls.length) { res = f; st.vod = Object.assign({}, st.vod, { series: false }); } } catch (e) { /* segue */ }
      if (my !== gen || !st) return;
    }
    if (!res.urls.length) { showWarn('<b>Nenhuma fonte encontrada</b> para este título.<br><button id="w-ok" class="btn">Voltar</button>'); $('w-ok').onclick = () => P.close(); return; }
    const https = TVData.paraWeb(res.urls);
    if (!https.length) { avisoHttp(res.urls.length); return; }
    if (!res.hasPref) P.hooks.toast('Sem versão ' + (st.versao === 'dub' ? 'dublada' : 'legendada') + ' deste título: tocando a outra.');
    st.srcs = https; st.srcIdx = 0; st.blockedHttp = Math.max(0, res.urls.length - https.length);
    tocar(https[0], st.startSec);
  }

  function carregarUrl() {
    $('p-title').textContent = titulo();
    const boas = TVData.paraWeb([st.url]);
    if (!boas.length) { avisoHttp(1); return; }
    st.srcs = boas; st.srcIdx = 0;
    tocar(boas[0], st.startSec);
  }

  function avisoHttp(n) {
    showWarn('<b>Este conteúdo só tem ' + (n > 1 ? 'links' : 'link') + ' <code>http</code>.</b><br>O navegador bloqueia vídeo <code>http</code> em páginas <code>https</code> '
      + '(“conteúdo misto”), então ele não toca aqui.<br>Assista pelo <b>app Android</b> ou <b>Roku</b>.'
      + '<br><button id="w-ok" class="btn">Voltar</button>');
    $('w-ok').onclick = () => P.close();
  }

  function entradaHistorico(pos) {
    return { kind: 'vod', title: st.vod.title, poster: st.vod.poster || '', letter: st.vod.letter || '#', series: !!st.vod.series,
      year: st.vod.year || '', category: st.vod.category || '', season: st.vod.series ? st.season : 0, episode: st.vod.series ? st.episode : 0, pos: pos || 0 };
  }

  function salvarPosicao() {
    if (!st || st.kind !== 'vod' || !video || !isFinite(video.duration) || video.currentTime < 1) return;
    const perto = video.duration - video.currentTime < 30;
    P.hooks.history(entradaHistorico(perto ? 0 : video.currentTime));
  }

  // ---------------------------------------------------------------- tocar
  function tocar(url, startSec) {
    destruirHls();
    hideWarn();
    pendingPlay = host() && st.kind !== 'live';
    setStatus('Carregando…');
    video.removeAttribute('src');
    video.muted = false;
    video.playbackRate = 1;
    if (startSec > 5) video.addEventListener('loadedmetadata', () => { video.currentTime = startSec; }, { once: true });
    const m3u8 = /\.m3u8/i.test(url);
    if (m3u8 && !video.canPlayType('application/vnd.apple.mpegurl') && window.Hls && Hls.isSupported()) {
      hls = new Hls({ maxBufferLength: 30 });
      hls.on(Hls.Events.ERROR, (e, d) => { if (d.fatal) onFail(); });
      hls.loadSource(url);
      hls.attachMedia(video);
    } else {
      video.src = url;                       // MP4, ou HLS nativo (Safari e iPhone)
    }
    if (!follow()) video.play().catch((e) => { if (e && e.name === 'NotAllowedError') $('p-unlock').classList.remove('hidden'); });
  }

  function onFail() {
    if (!st || !st.srcs.length) return;
    if (st.srcIdx + 1 < st.srcs.length) { st.srcIdx++; tocar(st.srcs[st.srcIdx], video.currentTime > 5 ? video.currentTime : st.startSec); return; }
    fetch('/api/relay/uso').then((r) => r.json()).catch(() => null).then((u) => {
    if (u && u.bloqueado) { showWarn('<b>O limite mensal de vídeos pelo site foi atingido.</b><br>Volta a funcionar no começo do mês. Enquanto isso, use o <b>app Android</b> ou a <b>Roku</b>.<br><button id="w-ok" class="btn">Voltar</button>'); $('w-ok').onclick = () => P.close(); return; }
    showWarn('<b>Não foi possível tocar esta fonte no navegador.</b><br>O servidor do vídeo pode não permitir reprodução em página web, ou o link caiu.'
      + (st.srcs.length > 1 ? '<br>Use <b>Fonte</b> para tentar outra.' : '') + '<br>O app Android e a Roku não têm essa restrição.'
      + '<br><button id="w-ok" class="btn">Voltar</button>');
    $('w-ok').onclick = () => P.close();
    });
  }

  // ------------------------------------------------------------- menus
  function menu(titulo, itens, marcado, onPick) {
    const m = $('modal'), box = $('modal-box');
    box.innerHTML = '';
    const h = document.createElement('h3'); h.textContent = titulo; box.appendChild(h);
    itens.forEach((t, i) => {
      const b = document.createElement('button'); b.className = 'btn' + (i === marcado ? ' on' : ''); b.textContent = t;
      b.onclick = () => { m.classList.add('hidden'); onPick(i); };
      box.appendChild(b);
    });
    const f = document.createElement('button'); f.className = 'btn ghost'; f.textContent = 'Fechar'; f.onclick = () => m.classList.add('hidden');
    box.appendChild(f);
    m.classList.remove('hidden');
  }

  function menuFonte() {
    if (!st || !st.srcs.length) { P.hooks.toast('Sem outras fontes agora.'); return; }
    const nomes = st.srcs.map((u, i) => 'Fonte ' + (i + 1) + '  ·  ' + hostName(u));
    if (st.blockedHttp) nomes.push('(' + st.blockedHttp + ' fonte(s) http não tocam no navegador)');
    menu('Escolher fonte', nomes, st.srcIdx, (i) => { if (i < st.srcs.length) { st.srcIdx = i; tocar(st.srcs[i], video.currentTime > 5 ? video.currentTime : 0); } });
  }

  function atualizarVersaoBtn() { $('p-ver').textContent = st && st.versao === 'leg' ? 'Versão: Legendado' : 'Versão: Dublado'; }

  async function trocarVersao() {
    if (!st || st.kind !== 'vod') return;
    const nova = st.versao === 'dub' ? 'leg' : 'dub';
    const pos = video.currentTime;
    setStatus('Trocando para ' + (nova === 'dub' ? 'dublado' : 'legendado') + '…');
    const res = st.vod.series ? await TVData.resolverEpisodio(st.vod, st.bloco, st.season, st.episode, nova) : await TVData.resolverFilme(st.vod, nova);
    setStatus('');
    const https = TVData.paraWeb(res.urls);
    if (!res.hasPref || !https.length) { P.hooks.toast('Este título não tem versão ' + (nova === 'dub' ? 'dublada' : 'legendada') + ' que toque no navegador.'); return; }
    st.versao = nova; P.hooks.setVersao(nova); atualizarVersaoBtn();
    st.srcs = https; st.srcIdx = 0; st.blockedHttp = Math.max(0, res.urls.length - https.length);
    tocar(https[0], pos);
  }

  // ------------------------------------------------------- canais e episódios
  function zap(d) {
    if (!st || st.kind !== 'live' || follow()) return;
    st.index = (st.index + d + st.channels.length) % st.channels.length;
    carregarCanal();
  }

  function proximo() {
    if (!st || st.kind !== 'vod' || !st.vod.series) { if (st && st.kind !== 'live') P.close(); return; }
    let s = st.season, e = st.episode + 1;
    const eps = st.eps;
    if (eps) {
      const cur = eps.get(s);
      if (!cur || !cur.includes(e)) {
        const prox = [...eps.keys()].find((k) => k > s);
        if (prox === undefined) { P.close(); return; }
        s = prox; e = eps.get(prox)[0];
      }
    }
    st.season = s; st.episode = e; st.startSec = 0;
    P.hooks.toast('Próximo: T' + s + ' E' + e);
    carregarVod();
  }

  // ------------------------------------------------------- sincronia (convidado)
  let ultimoSalto = 0, ultimoAjuste = 0, jaTocou = false, alinhou = false;
  function applyExpected(modo) {
    // modo: true/'sync' = alinhar de verdade (abrir o vídeo, criador pulou no filme, botão Sincronizar); false = só ajuste suave.
    if (!follow() || !st || st.kind === 'live' || !video || video.readyState < 2) return;
    const alvo = TVRoom.guestTime();
    const desvio = video.currentTime - alvo, ad = Math.abs(desvio), agora = Date.now();
    // Pausou: o convidado pausa onde está (sem pular); só vai ao ponto se estiver muito longe.
    if (!TVRoom.exp.playing && ad <= 10 && modo !== 'sync') { if (!video.paused) video.pause(); if (video.playbackRate !== 1) video.playbackRate = 1; return; }
    // Prioridade é rodar liso: pular o vídeo só quando manda a sala (seek), no Sincronizar ou se estiver MUITO fora (> 8 s).
    if (modo || (ad > 8 && agora - ultimoSalto > 15000)) { video.currentTime = alvo; ultimoSalto = agora; video.playbackRate = 1; }
    else if (ad > 1.2) video.playbackRate = desvio > 0 ? 0.95 : 1.05;   // acerta devagarinho, sem cortar áudio
    else if (ad < 0.5 && video.playbackRate !== 1) video.playbackRate = 1;
    if (TVRoom.exp.playing && video.paused) {
      video.play().then(() => $('p-unlock').classList.add('hidden')).catch((e) => { if (e && e.name === 'NotAllowedError') $('p-unlock').classList.remove('hidden'); });
    } else if (!TVRoom.exp.playing && !video.paused) video.pause();
  }

  P.onSync = (action) => { if (follow()) applyExpected(action === 'seek'); };
  P.state = () => st;
  window.TVPlayer = P;
})();
