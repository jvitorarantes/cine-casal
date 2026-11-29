// Cine Casal (web) — telas: Ao vivo, Filmes e séries, Buscar, Favoritos, Histórico e Juntos.
(function () {
  const $ = (id) => document.getElementById(id);
  const view = $('view');

  // ------------------------------------------------------------- utilidades
  function h(tag, props, ...kids) {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(props || {})) {
      if (k === 'class') e.className = v; else if (k === 'text') e.textContent = v; else if (k.startsWith('on')) e[k] = v; else e.setAttribute(k, v);
    }
    for (const c of kids.flat()) if (c != null) e.append(c.nodeType ? c : document.createTextNode(c));
    return e;
  }
  const S = {
    get(k, d) { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* sem armazenamento */ } },
  };
  function toast(t) {
    const el = $('toast'); el.textContent = t; el.classList.add('show');
    clearTimeout(toast.t); toast.t = setTimeout(() => el.classList.remove('show'), 3200);
  }
  function floatHeart(nome, emoji) {
    const d = h('div', { class: 'float-heart', text: emoji || ['❤️', '💖', '💗', '💕'][Math.floor(Math.random() * 4)] }, h('small', { text: nome }));
    d.style.left = 10 + Math.random() * 80 + '%';
    $('hearts').appendChild(d);
    setTimeout(() => d.remove(), 3100);
  }


  // ------------------------------------------------- reações, convite, voz, retomar, ajustes
  const REACOES = ['❤️', '😂', '😮', '😢', '👏', '🔥', '😍', '🥰'];
  $('reacts').append(...REACOES.map((e) => h('button', { class: 'pbtn', text: e })));

  function convidar() {
    const link = location.origin + location.pathname + '?sala=' + encodeURIComponent(TVRoom.code);
    const txt = 'Vem assistir comigo no Cine Casal 💞\n' + (TVRoom.title ? TVRoom.title + ' · ' : '') + 'Sala ' + TVRoom.code + '\n' + link;
    if (navigator.share && matchMedia('(pointer:coarse)').matches) { navigator.share({ title: 'Cine Casal', text: txt }).catch(() => {}); return; }
    window.open('https://wa.me/?text=' + encodeURIComponent(txt), '_blank', 'noopener');
  }

  // aviso quando alguém entra na sala: som curtinho, vibração e (se a aba estiver escondida) notificação do navegador
  function avisoDeEntrada(nome) {
    try {
      const ctx = new (window.AudioContext || window.webkitAudioContext)();
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.type = 'sine'; o.frequency.value = 880; g.gain.value = 0.08; o.connect(g); g.connect(ctx.destination);
      o.start(); o.frequency.setValueAtTime(1175, ctx.currentTime + 0.12); o.stop(ctx.currentTime + 0.28);
    } catch (e) { /* sem áudio */ }
    try { navigator.vibrate && navigator.vibrate([120, 60, 120]); } catch (e) { /* sem vibração */ }
    try { if (document.hidden && 'Notification' in window && Notification.permission === 'granted') new Notification('Cine Casal', { body: nome + ' entrou na sala 💞', icon: 'icon-512.png' }); } catch (e) { /* sem notificação */ }
  }

  // chamada de voz
  function alternarVoz() {
    if (TVVoice.on) { TVVoice.desligar(); return; }
    TVVoice.ligar().catch((e) => toast(e && e.name === 'NotAllowedError' ? 'Permita o microfone no navegador para falar com a sala 🎙' : (e.message || 'Não consegui ligar a voz.')));
  }
  function atualizarVoz() {
    $('p-voice').textContent = TVVoice.on ? '📞 Sair da voz' : '🎙 Voz';
    $('p-voice').classList.toggle('on', TVVoice.on);
    $('p-vmute').classList.toggle('hidden', !TVVoice.on || !TVRoom.active);
    $('p-vmute').textContent = TVVoice.mudo ? '🎙' : '🔇';
    $('p-vmute').title = TVVoice.mudo ? 'Ligar meu microfone' : 'Silenciar meu microfone';
    if (aba === 'juntos' && !TVPlayer.isOpen()) render('juntos');
    atualizarEspera();
  }
  TVVoice.onChange = atualizarVoz;

  // retomar de onde pararam (guardado neste aparelho, por código de sala)
  const chaveRetomar = () => 'tvweb_resume_' + (TVRoom.code || '');
  function guardarRetomar(c, t) {
    if (!c || !TVRoom.code) return;
    const nome = c.k === 'vod' ? c.title + (c.episode > 0 ? ' · T' + c.season + ' E' + c.episode : '') : (c.k === 'url' ? 'Vídeo por link' : '');
    if (nome) S.set(chaveRetomar(), { c, t: Math.floor(t), nome, em: Date.now() });
  }
  const lerRetomar = () => { const r = S.get(chaveRetomar(), null); return r && r.c && Date.now() - (r.em || 0) < 30 * 864e5 ? r : null; };
  function fmtMin(n) { n = Math.max(0, Math.floor(n)); return Math.floor(n / 60) + ':' + String(n % 60).padStart(2, '0'); }

  // ajustes: cache, histórico, dados do aparelho e o app Android
  async function tamanhoUsado() {
    try { const e = await navigator.storage.estimate(); return (e.usage / 1048576).toFixed(1) + ' MB'; } catch (e) { return 'indisponível'; }
  }
  async function abrirAjustes() {
    const m = $('modal'), box = $('modal-box');
    box.innerHTML = '';
    const uso = h('p', { class: 'msg left', text: 'Guardado neste aparelho: …' });
    tamanhoUsado().then((t) => { uso.textContent = 'Guardado neste aparelho: ' + t + ' (listas de canais, filmes e séries para abrir mais rápido).'; });
    const apk = h('a', { class: 'btn', href: 'app/CineCasal.apk', text: '📱 Baixar o app Android' });
    fetch('app/versao.json').then((r) => r.json()).then((v) => { apk.textContent = '📱 Baixar o app Android (' + v.versionName + ')'; }).catch(() => {});
    box.append(h('h3', { text: '⚙ Ajustes' }), uso,
      h('button', { class: 'btn primary', text: '🧹 Limpar cache', async onclick() {
        const antes = await tamanhoUsado();
        try { await TVData.limparCache(); if ('caches' in window) for (const k of await caches.keys()) await caches.delete(k); } catch (e) { /* segue */ }
        const depois = await tamanhoUsado();
        toast('Cache limpo ✔  (' + antes + ' → ' + depois + '). As listas serão baixadas de novo.');
        uso.textContent = 'Guardado neste aparelho: ' + depois + '.';
        if (['live', 'vod', 'search'].includes(aba)) render(aba);
      } }),
      h('button', { class: 'btn', text: 'Apagar histórico', onclick() { S.set('tvweb_hist', []); toast('Histórico apagado.'); if (aba === 'hist') render('hist'); } }),
      h('button', { class: 'btn', text: 'Esquecer meu nome e as salas lembradas', onclick() {
        try { Object.keys(localStorage).filter((k) => k === 'tvweb_name' || k.startsWith('tvweb_resume_')).forEach((k) => localStorage.removeItem(k)); } catch (e) { /* sem armazenamento */ }
        toast('Nome e salas lembradas apagados.');
      } }),
      apk,
      h('div', { class: 'btns' }, h('button', { class: 'btn ghost', text: 'Fechar', onclick: fecharModal })));
    m.classList.remove('hidden', 'wide');
  }
  $('cfg').onclick = abrirAjustes;

  // ---------------------------------------------------------- favoritos / histórico
  const mesma = (a, b) => a.kind === b.kind && a.title === b.title;
  const lista = (k) => S.get(k, []);
  const ehFav = (e) => lista('tvweb_fav').some((x) => mesma(x, e));
  function alternarFav(e) {
    let l = lista('tvweb_fav');
    const tinha = l.some((x) => mesma(x, e));
    l = tinha ? l.filter((x) => !mesma(x, e)) : [e, ...l];
    S.set('tvweb_fav', l);
    toast(tinha ? 'Removido dos favoritos' : 'Adicionado aos favoritos');
    return !tinha;
  }
  function adicionarHistorico(e) {
    const l = lista('tvweb_hist').filter((x) => !mesma(x, e));
    S.set('tvweb_hist', [e, ...l].slice(0, 60));
  }
  const entradaDe = (v) => ({ kind: 'vod', title: v.title, poster: v.poster || '', letter: v.letter || '#', series: !!v.series, year: v.year || '', category: v.category || '' });

  // ------------------------------------------------------------------ cartões
  function cartao(item, o = {}) {
    const entry = o.entry;
    const c = h('div', { class: 'card' + (o.fit ? ' fit' : ''), tabindex: '0', role: 'button' },
      h('img', { src: item.poster || item.logo || '', loading: 'lazy', alt: '', onerror() { this.style.visibility = 'hidden'; } }),
      h('div', { class: 'cap', text: o.legenda || item.title || item.name }));
    if (entry) {
      const star = h('button', { class: 'star', title: 'Favoritar', text: ehFav(entry) ? '★' : '☆' });
      star.onclick = (ev) => { ev.stopPropagation(); star.textContent = alternarFav(entry) ? '★' : '☆'; };
      c.append(star);
    }
    const abrir = () => o.onClick && o.onClick();
    c.onclick = abrir;
    c.onkeydown = (e) => { if (e.key === 'Enter') abrir(); };
    return c;
  }

  const grade = (cards) => h('div', { class: 'grid' }, cards);
  const aviso = (t) => h('p', { class: 'msg', text: t });
  function chips(nomes, ativo, onPick) {
    const row = h('div', { class: 'chips' });
    nomes.forEach((n, i) => {
      const b = h('button', { class: 'chip' + (i === ativo ? ' on' : ''), text: n });
      b.onclick = () => { [...row.children].forEach((x, j) => x.classList.toggle('on', j === i)); onPick(i); };
      row.append(b);
    });
    return row;
  }

  // -------------------------------------------------------------------- abas
  const TABS = [['search', 'Buscar', 'Buscar'], ['live', 'Ao vivo', 'Ao vivo'], ['vod', 'Filmes e séries', 'Filmes'], ['fav', 'Favoritos', 'Favoritos'], ['hist', 'Histórico', 'Histórico'], ['juntos', 'Juntos', 'Juntos']];
  let aba = 'live';
  function render(t) {
    aba = t;
    document.querySelectorAll('#tabs button').forEach((b) => b.classList.toggle('on', b.dataset.tab === t));
    view.innerHTML = '';
    view.scrollTop = 0;
    ({ search: viewBusca, live: viewAoVivo, vod: viewVod, fav: () => viewLista('tvweb_fav', 'Nada nos favoritos ainda.\nToque em ☆ num canal ou título.'),
      hist: () => viewLista('tvweb_hist', 'Nada assistido ainda.\nOs últimos canais, filmes e séries aparecem aqui.'), juntos: viewJuntos })[t]();
  }
  $('tabs').append(...TABS.map(([k, n]) => h('button', { 'data-tab': k, text: n, onclick: () => render(k) })));
  // No celular as seis abas ficam embaixo e usam nomes curtos para caber.
  const celular = window.matchMedia('(max-width:760px)');
  const nomesAbas = () => document.querySelectorAll('#tabs button').forEach((b, i) => { b.textContent = celular.matches ? TABS[i][2] : TABS[i][1]; });
  nomesAbas(); celular.addEventListener('change', nomesAbas);

  // ----------------------------------------------------------------- Ao vivo
  function tocarCanal(playlist, ch) {
    TVPlayer.open({ kind: 'live', channels: playlist, index: playlist.indexOf(ch) });
  }

  function viewAoVivo() {
    const box = h('div'); view.append(box);
    box.append(aviso('Carregando canais…'));
    TVData.loadChannels().then((all) => {
      box.innerHTML = '';
      if (!all.length) { box.append(aviso('Não foi possível carregar os canais.\nVerifique a internet.')); return; }
      const cats = ['Todos', ...new Set(all.map((c) => c.category))];
      const area = h('div');
      const mostrar = (i) => {
        const l = i === 0 ? all : all.filter((c) => c.category === cats[i]);
        area.innerHTML = '';
        area.append(grade(l.map((ch) => cartao({ name: ch.name, logo: ch.logo }, {
          fit: true, entry: { kind: 'channel', title: ch.name, poster: ch.logo || '' }, onClick: () => tocarCanal(l, ch),
        }))));
      };
      box.append(chips(cats, 0, mostrar), area);
      mostrar(0);
    });
  }

  // --------------------------------------------------------- Filmes e séries
  const anoAtual = new Date().getFullYear();
  const FAIXAS = [['Todos', 0, 9999]];
  for (let y = anoAtual; y >= anoAtual - 9; y--) FAIXAS.push([String(y), y, y]);
  FAIXAS.push(['2010–' + (anoAtual - 10), 2010, anoAtual - 10], ['2000–2009', 2000, 2009], ['1990–1999', 1990, 1999], ['1980–1989', 1980, 1989], ['Antes de 1980', 1, 1979]);

  const vodState = { cat: 'filmes', ano: 0, genero: -1, idioma: 0 };

  function viewVod() {
    const box = h('div');
    view.append(box);
    const cats = TVData.CATS;
    const barra = chips(cats.map((c) => TVData.CAT_NOMES[c]), cats.indexOf(vodState.cat), (i) => { vodState.cat = cats[i]; vodState.genero = -1; filtros(); carregar(); });
    const filtrosBox = h('div', { class: 'filtros' });
    const area = h('div');
    box.append(barra, filtrosBox, area);

    const sel = (rotulo, opcoes, valor, onChange) => {
      const s = h('select', {}, opcoes.map(([v, t]) => h('option', { value: v, text: t })));
      s.value = String(valor);
      s.onchange = () => onChange(s.value);
      return h('label', { class: 'sel' }, rotulo, s);
    };
    const filtrando = () => vodState.ano !== 0 || vodState.genero >= 0 || (vodState.idioma !== 0 && ['filmes', 'kids'].includes(vodState.cat));

    async function filtros() {
      const { generos } = await TVData.loadFiltros(vodState.cat);
      filtrosBox.innerHTML = '';
      const voltar = h('button', { class: 'btn small', text: '◀ Voltar', onclick() { vodState.ano = 0; vodState.genero = -1; vodState.idioma = 0; filtros(); carregar(); } });
      voltar.style.display = filtrando() ? '' : 'none';
      filtrosBox.append(voltar,
        sel('Ano', FAIXAS.map((f, i) => [i, f[0]]), vodState.ano, (v) => { vodState.ano = +v; filtros(); carregar(); }),
        sel('Gênero', [[-1, 'Todos'], ...generos.map((g, i) => [i, g])], vodState.genero, (v) => { vodState.genero = +v; filtros(); carregar(); }),
        sel('Idioma', [[0, 'Todos'], [1, 'Português (dublado)'], [2, 'Legendado']], vodState.idioma, (v) => {
          vodState.idioma = +v; S.set('tvweb_versao', v === '2' ? 'leg' : 'dub');
          if (vodState.idioma && !['filmes', 'kids'].includes(vodState.cat)) toast('Nas séries o idioma vale ao assistir: toca o ' + (v === '1' ? 'dublado' : 'legendado') + ' quando existir.');
          filtros(); carregar();
        }));
    }

    let geracao = 0;
    async function carregar() {
      const my = ++geracao;
      area.innerHTML = '';
      area.append(aviso('Carregando…'));
      if (filtrando() && (vodState.idioma === 0 || ['filmes', 'kids'].includes(vodState.cat) || vodState.ano !== 0 || vodState.genero >= 0)) {
        const f = FAIXAS[vodState.ano];
        const idioma = ['filmes', 'kids'].includes(vodState.cat) ? vodState.idioma : 0;
        const r = await TVData.filtrar(vodState.cat, vodState.genero, f[1], f[2], idioma);
        if (my !== geracao) return;
        area.innerHTML = '';
        if (!r.length) { area.append(aviso('Nenhum título com esses filtros.')); return; }
        const g = h('div', { class: 'grid' });
        const pagina = 150; let n = 0;
        const mais = h('button', { class: 'btn', text: 'Mostrar mais' });
        const add = () => { r.slice(n, n + pagina).forEach((v) => g.append(cartao(v, { entry: entradaDe(v), onClick: () => detalhe(v) }))); n += pagina; mais.style.display = n >= r.length ? 'none' : ''; };
        mais.onclick = add; add();
        area.append(h('p', { class: 'count', text: r.length + ' títulos' }), g, h('div', { class: 'more' }, mais));
        return;
      }
      const fileiras = await TVData.rows(vodState.cat);
      if (my !== geracao) return;
      area.innerHTML = '';
      if (!fileiras.length) { area.append(aviso('Não foi possível carregar esta categoria.')); return; }
      const cont = lista('tvweb_hist').filter((e) => e.kind === 'vod' && (e.episode > 0 || e.pos > 5)).slice(0, 20);
      if (cont.length) area.append(fileira('Continuar assistindo', cont.map((e) => cartao(e, {
        legenda: e.title + (e.episode > 0 ? '\nT' + e.season + ' E' + e.episode : '') + (e.pos > 5 ? ' · ' + fmtT(e.pos) : ''), onClick: () => retomar(e),
      }))));
      fileiras.forEach((f) => area.append(fileira(f.title, f.items.map((v) => cartao(v, {
        legenda: f.showRating && v.rating ? v.title + '\n★ ' + v.rating.toFixed(1) : v.title, entry: entradaDe(v), onClick: () => detalhe(v),
      })))));
    }
    const fmtT = (n) => { n = Math.floor(n); return n >= 3600 ? Math.floor(n / 3600) + ':' + String(Math.floor(n % 3600 / 60)).padStart(2, '0') + ':' + String(n % 60).padStart(2, '0') : Math.floor(n / 60) + ':' + String(n % 60).padStart(2, '0'); };
    filtros(); carregar();
  }
  const fileira = (titulo, cards) => h('section', { class: 'row' }, h('h3', { text: titulo }), h('div', { class: 'strip' }, cards));

  function retomar(e) {
    TVPlayer.open({ kind: 'vod', vod: { title: e.title, poster: e.poster, letter: e.letter, series: !!e.series, year: e.year, category: e.category },
      season: Math.max(1, e.season || 1), episode: Math.max(1, e.episode || 1), startSec: e.pos || 0 });
  }

  // ----------------------------------------------------------------- detalhes
  function fecharModal() { $('modal').classList.add('hidden'); $('modal').classList.remove('wide'); }

  async function detalhe(v) {
    const m = $('modal'), box = $('modal-box');
    m.classList.add('wide'); m.classList.remove('hidden');
    box.innerHTML = '';
    const ultimo = lista('tvweb_hist').find((e) => e.kind === 'vod' && e.title === v.title);
    const botoes = h('div', { class: 'btns' });
    const info = h('div', { class: 'info' },
      h('h2', { text: v.title }), h('p', { class: 'meta', text: (v.series ? 'Série' : 'Filme') + (v.year ? ' · ' + v.year : '') }), botoes);
    box.append(h('div', { class: 'detail' }, h('img', { src: v.poster || '', alt: '' }), info));
    const e0 = entradaDe(v);
    const fav = h('button', { class: 'btn', text: ehFav(e0) ? '★ Nos favoritos' : '☆ Favoritar' });
    fav.onclick = () => { fav.textContent = alternarFav(e0) ? '★ Nos favoritos' : '☆ Favoritar'; };
    const fechar = h('button', { class: 'btn ghost', text: '◀ Voltar', onclick: fecharModal });
    if (!v.series) {
      botoes.append(h('button', { class: 'btn primary', text: '▶ Assistir', onclick() { fecharModal(); TVPlayer.open({ kind: 'vod', vod: v, season: 1, episode: 1, startSec: ultimo && ultimo.pos > 5 ? 0 : 0 }); } }), fav, fechar);
      return;
    }
    botoes.append(fav, fechar);
    const carregando = h('p', { class: 'msg', text: 'Carregando temporadas e episódios…' });
    info.append(carregando);
    const bloco = await TVData.blocoSerie(v);
    const eps = TVData.episodios(bloco);
    carregando.remove();
    if (!eps.size) {
      const f = await TVData.resolverFilme(v, S.get('tvweb_versao', 'dub'));
      if (f.urls.length) {                       // é um filme marcado como série
        const filme = Object.assign({}, v, { series: false });
        botoes.prepend(h('button', { class: 'btn primary', text: '▶ Assistir', onclick() { fecharModal(); TVPlayer.open({ kind: 'vod', vod: filme, season: 1, episode: 1, startSec: 0 }); } }));
        return;
      }
      info.append(aviso('Nenhum episódio encontrado.')); return;
    }
    const tocar = (s, e, pos) => { fecharModal(); TVPlayer.open({ kind: 'vod', vod: v, season: s, episode: e, startSec: pos || 0, bloco, eps, blocoTitulo: v.title }); };
    if (ultimo && ultimo.episode > 0) botoes.prepend(h('button', { class: 'btn primary', text: '▶ Continuar T' + ultimo.season + ' E' + ultimo.episode, onclick: () => tocar(ultimo.season, ultimo.episode, ultimo.pos) }));
    const temporadas = [...eps.keys()];
    const lista2 = h('div', { class: 'eps' });
    const mostrarTemp = (s) => { lista2.innerHTML = ''; eps.get(s).forEach((e) => lista2.append(h('button', { class: 'btn', text: 'Episódio ' + e, onclick: () => tocar(s, e, 0) }))); };
    const sel = h('select', {}, temporadas.map((s) => h('option', { value: s, text: 'Temporada ' + s })));
    sel.onchange = () => mostrarTemp(+sel.value);
    info.append(h('label', { class: 'sel' }, 'Temporada ', sel), lista2);
    mostrarTemp(temporadas[0]);
  }

  // -------------------------------------------------------------------- busca
  function viewBusca() {
    const entrada = h('input', { type: 'search', class: 'busca', placeholder: 'Digite o nome do filme, série ou canal', autocomplete: 'off', autofocus: '' });
    const res = h('div');
    view.append(entrada, res);
    let t = null, geracao = 0;
    entrada.oninput = () => {
      clearTimeout(t);
      const q = entrada.value.trim();
      if (!q) { res.innerHTML = ''; return; }
      t = setTimeout(async () => {
        const my = ++geracao;
        res.innerHTML = ''; res.append(aviso('Procurando…'));
        const nq = TVData.normalizar(q);
        const [canais, vods] = await Promise.all([TVData.loadChannels(), TVData.buscar(q)]);
        if (my !== geracao) return;
        const chs = canais.filter((c) => TVData.normalizar(c.name).includes(nq)).slice(0, 24);
        res.innerHTML = '';
        if (!chs.length && !vods.length) { res.append(aviso('Nada encontrado para "' + q + '".')); return; }
        res.append(grade([
          ...chs.map((ch) => cartao({ name: ch.name, logo: ch.logo }, { fit: true, entry: { kind: 'channel', title: ch.name, poster: ch.logo || '' }, onClick: () => tocarCanal(chs, ch) })),
          ...vods.map((v) => cartao(v, { entry: entradaDe(v), onClick: () => detalhe(v) })),
        ]));
      }, 350);
    };
  }

  // ------------------------------------------------- favoritos e histórico
  function viewLista(chave, vazio) {
    const itens = lista(chave);
    if (!itens.length) { view.append(aviso(vazio)); return; }
    view.append(grade(itens.map((e) => cartao(e, {
      fit: e.kind === 'channel', entry: chave === 'tvweb_fav' ? e : null,
      legenda: e.title + (chave === 'tvweb_hist' && e.episode > 0 ? '\nT' + e.season + ' E' + e.episode : ''),
      async onClick() {
        if (e.kind === 'channel') {
          const all = await TVData.loadChannels();
          const ch = all.find((c) => c.name === e.title);
          if (!ch) { toast('Canal não encontrado'); return; }
          tocarCanal(all, ch);
        } else if (chave === 'tvweb_hist' && (e.episode > 0 || !e.series)) retomar(e);
        else detalhe(e);
      },
    }))));
  }

  // -------------------------------------------------------------------- juntos
  function viewJuntos() {
    view.append(TVRoom.active ? salaView() : entradaView());
  }

  function entradaView() {
    const nome = h('input', { placeholder: 'Seu nome', value: S.get('tvweb_name', '') || (localStorage.getItem('tvweb_name') || ''), maxlength: '20', autocomplete: 'nickname' });
    const param = new URLSearchParams(location.search).get('sala') || '';
    const codigo = h('input', { placeholder: 'Código da sala (ex.: AMOR)', value: param.toUpperCase(), maxlength: '20' });
    const erro = h('p', { class: 'err' });
    const nomeSala = h('input', { placeholder: 'Nome da sala (opcional, ex.: Noite de filme)', maxlength: '40' });
    const privada = h('input', { type: 'checkbox', id: 'sala-privada' });
    const ir = async (criar, btn, codigoForcado) => {
      const n = nome.value.trim(), c = (codigoForcado || codigo.value).trim().toUpperCase().replace(/[^A-Z0-9-]/g, '');
      erro.textContent = '';
      if (!n) { erro.textContent = 'Digite seu nome para entrar.'; nome.focus(); return; }
      if (!c) { erro.textContent = 'Digite o código da sala.'; return; }
      if (criar) { try { if ('Notification' in window && Notification.permission === 'default') Notification.requestPermission(); } catch (e) { /* sem notificação */ } }
      btn.disabled = true; erro.textContent = 'Conectando… (se o servidor estiver dormindo, pode levar até 1 minuto)';
      try {
        await TVRoom.connect(n, c, criar, nomeSala.value.trim(), privada.checked);
        if (aba === 'juntos') render('juntos');
        if (!TVRoom.host && TVRoom.content) TVPlayer.openContent(TVRoom.content, TVRoom.guestTime());
        atualizarEspera();
      } catch (e) { erro.textContent = e.message; btn.disabled = false; }
    };
    const criar = h('button', { class: 'btn primary', text: 'Criar sala', onclick() { ir(true, this); } });
    const entrar = h('button', { class: 'btn', text: 'Entrar na sala', onclick() { ir(false, this); } });
    return h('div', { class: 'juntos' },
      h('h2', { text: 'Assistir juntos' }),
      h('p', { class: 'msg left', text: 'Escolha o nome que vai aparecer para os outros na sala (pode ser um apelido, com emoji). Ele fica salvo neste aparelho. Se alguém já usar o mesmo nome na sala, o seu vira "Nome (2)".' }),
      h('p', { class: 'msg left longo', text: 'Crie uma sala e passe o código (ou o link) para as outras pessoas. Quem cria a sala escolhe o filme, a série ou o canal e controla o play, a pausa e o avançar: os outros acompanham, na mesma hora. Vale para quem usa o app Android, a Roku ou este site.' }),
      nome, nomeSala, codigo,
      h('label', { class: 'check' }, privada, ' Sala privada (não aparece na lista de salas ativas)'),
      h('div', { class: 'btns' }, criar, entrar), erro,
      salasAtivas((cod, btn) => { codigo.value = cod; ir(false, btn, cod); }));
  }

  // Lista de salas que estão abertas agora: um clique entra (precisa do seu nome preenchido).
  let salasTimer = null;
  function salasAtivas(entrarEm) {
    const box = h('div', { class: 'salas' });
    const cab = h('div', { class: 'salas-cab' }, h('h3', { text: 'Salas ativas agora' }), h('button', { class: 'btn small', text: '↻ Atualizar', onclick: () => carregar() }));
    const corpo = h('div'); box.append(cab, corpo);
    async function carregar() {
      try {
        const r = await fetch('/api/rooms', { cache: 'no-store' });
        const lista = await r.json();
        corpo.innerHTML = '';
        if (!lista.length) { corpo.append(h('p', { class: 'msg', text: 'Nenhuma sala aberta agora.\nCrie uma e chame alguém!' })); return; }
        lista.forEach((s) => {
          const b = h('button', { class: 'sala' },
            h('span', { class: 'sala-nome', text: '🎬 ' + (s.name || 'Sala ' + s.code) }),
            h('span', { class: 'sala-info', text: (s.host ? 'de ' + s.host + '  ·  ' : '') + s.members + (s.members === 1 ? ' pessoa' : ' pessoas') + '  ·  código ' + s.code }),
            h('span', { class: 'sala-passando', text: s.playing ? '▶ ' + s.playing : '🍿 Aguardando começar' }));
          b.onclick = () => entrarEm(s.code, b);
          corpo.append(b);
        });
      } catch (e) { corpo.innerHTML = ''; corpo.append(h('p', { class: 'msg', text: 'Não consegui carregar as salas agora.' })); }
    }
    corpo.append(h('p', { class: 'msg', text: 'Carregando salas…' }));
    carregar();
    clearInterval(salasTimer);
    salasTimer = setInterval(() => { if (!document.body.contains(box)) { clearInterval(salasTimer); return; } carregar(); }, 5000);
    return box;
  }

  function salaView() {
    const c = TVRoom.content;
    let atual = 'Nenhum ainda';
    if (c) atual = c.k === 'live' ? 'Canal: ' + c.name : c.k === 'url' ? 'Vídeo por link' : c.title + (c.episode > 0 ? '  ·  T' + c.season + ' E' + c.episode : '');
    const quem = (TVRoom.members || []).map((m) => (m.isHost ? '🎬 ' : '💗 ') + m.name).join('   ') || '—';
    const btns = h('div', { class: 'btns' });
    const ret = TVRoom.host && !c ? lerRetomar() : null;
    if (ret) btns.append(h('button', { class: 'btn primary', text: '▶ Continuar: ' + ret.nome + ' (' + fmtMin(ret.t) + ')', onclick: () => TVPlayer.openContent(ret.c, ret.t) }));
    if (c) btns.append(h('button', { class: 'btn primary', text: '▶ Abrir o vídeo da sala', onclick: () => TVPlayer.openContent(c, TVRoom.guestTime()) }));
    btns.append(
      h('button', { class: 'btn', text: 'Copiar link da sala', async onclick() {
        const link = location.origin + location.pathname + '?sala=' + encodeURIComponent(TVRoom.code);
        try { await navigator.clipboard.writeText(link); toast('Link copiado! Mande para quem vai assistir 💌'); } catch (e) { toast('Código da sala: ' + TVRoom.code); }
      } }),
      h('button', { class: 'btn', text: '📲 Convidar', onclick: convidar }),
      h('button', { class: 'btn', text: '💌 Cartinha', onclick: cartinha }),
      h('button', { class: 'btn', text: '❤ Coração', onclick: () => TVRoom.heart() }),
      TVVoice.suportado() ? h('button', { class: 'btn' + (TVVoice.on ? ' on' : ''), text: TVVoice.on ? '📞 Sair da voz' : '🎙 Falar com a sala', onclick: alternarVoz }) : null,
      TVVoice.on ? h('button', { class: 'btn', text: TVVoice.mudo ? '🎙 Ligar microfone' : '🔇 Silenciar', onclick: () => TVVoice.alternarMudo() }) : null,
      TVRoom.host ? h('button', { class: 'btn danger', text: '🗑 Apagar sala', async onclick() {
        if (!confirm('Apagar a sala ' + TVRoom.code + ' para todos? Quem estiver nela será desconectado.')) return;
        try { await TVRoom.deleteRoom(); toast('Sala apagada.'); } catch (e) { toast(e.message); return; }
        atualizarEspera(); render('juntos');
      } }) : null,
      h('button', { class: 'btn ghost', text: 'Sair da sala', onclick() { TVRoom.leave(); render('juntos'); atualizarEspera(); } }));
    const reacoes = h('div', { class: 'reacoes' }, ...REACOES.map((e) => h('button', { class: 'pbtn', text: e, onclick: () => TVRoom.react(e) })));
    const naVoz = (TVRoom.members || []).filter((m) => m.voice).map((m) => m.name);
    return h('div', { class: 'juntos' },
      h('h2', { text: (TVRoom.title ? TVRoom.title + '  ·  ' : '') + 'Sala ' + TVRoom.code }),
      h('p', { class: 'msg left', text: TVRoom.host ? '🎬 Você controla o filme. Escolha qualquer filme, série ou canal nas outras abas: os outros abrem junto.' : '🍿 Quem criou a sala controla o filme. Quando escolher algo, abre aqui sozinho.' }),
      TVRoom.connected ? null : h('p', { class: 'err', text: 'Conexão perdida… tentando voltar.' }),
      h('p', { class: 'strong', text: 'Na sala: ' + quem }),
      naVoz.length ? h('p', { class: 'msg left', text: '🎙 Na chamada de voz: ' + naVoz.join(', ') + (TVVoice.on ? '' : ' — use fone de ouvido para não dar eco.') }) : null,
      reacoes,
      h('p', { text: 'Passando agora: ' + atual }), btns);
  }

  function cartinha() {
    const m = $('modal'), box = $('modal-box');
    box.innerHTML = '';
    const t = h('input', { placeholder: 'Escreva uma cartinha', maxlength: '500' });
    const enviar = () => { const v = t.value.trim(); if (v) TVRoom.chat(v); m.classList.add('hidden'); };
    t.onkeydown = (e) => { if (e.key === 'Enter') enviar(); };
    box.append(h('h3', { text: '💌 Cartinha' }), t, h('div', { class: 'btns' },
      h('button', { class: 'btn primary', text: 'Enviar', onclick: enviar }), h('button', { class: 'btn ghost', text: 'Cancelar', onclick: () => m.classList.add('hidden') })));
    m.classList.remove('hidden', 'wide'); t.focus();
  }

  // ------------------------------------------------------- chat dentro do player
  const Chat = (() => {
    const painel = () => $('chat');
    let naoLidas = 0;
    const rot = () => $('player').classList.contains('rot');
    function linha(m) {
      const eu = m.name === TVRoom.name;
      return h('div', { class: 'msg' + (eu ? ' mine' : '') }, h('b', { text: eu ? 'Você' : m.name }), document.createTextNode(m.text));
    }
    function desenhar() {
      const log = $('chat-log'); log.innerHTML = '';
      const l = TVRoom.chatLog || [];
      if (!l.length) log.append(h('div', { class: 'vazio', text: 'Nenhuma mensagem ainda. Diga oi 💗' }));
      l.forEach((m) => log.append(linha(m)));
      log.scrollTop = log.scrollHeight;
    }
    function badge() { const n = $('chat-n'); n.textContent = String(naoLidas); n.classList.toggle('hidden', !naoLidas); }
    // Teclado do celular: o player acompanha a parte visível da tela (o filme fica acima do teclado, o chat logo abaixo).
    function ajustarTeclado() {
      const vv = window.visualViewport, pl = $('player');
      pl.classList.toggle('digitando', !!vv && document.activeElement === $('chat-in') && vv.height < 380);
      if (!vv || pl.classList.contains('rot') || painel().classList.contains('hidden') || vv.height > window.innerHeight - 60) {
        pl.style.height = ''; pl.style.top = ''; pl.style.bottom = ''; return;
      }
      pl.style.bottom = 'auto'; pl.style.top = vv.offsetTop + 'px'; pl.style.height = vv.height + 'px';
    }
    if (window.visualViewport) { visualViewport.addEventListener('resize', ajustarTeclado); visualViewport.addEventListener('scroll', ajustarTeclado); }
    const aberto = () => !painel().classList.contains('hidden');
    function abrir() { painel().classList.remove('hidden'); $('player').classList.add('chat-on'); naoLidas = 0; badge(); desenhar(); ajustarTeclado(); }
    function fechar() { painel().classList.add('hidden'); $('player').classList.remove('chat-on'); ajustarTeclado(); }
    function alternar() { if (aberto()) fechar(); else { abrir(); if (!matchMedia('(pointer:coarse)').matches) $('chat-in').focus(); } }
    function chegou(n, t) {
      if (!TVPlayer.isOpen()) return false;
      if (aberto()) {
        const log = $('chat-log'), colado = log.scrollTop + log.clientHeight >= log.scrollHeight - 40;
        if (log.querySelector('.vazio')) log.innerHTML = '';
        log.append(linha({ name: n, text: t }));
        if (colado || n === TVRoom.name) log.scrollTop = log.scrollHeight;
        return true;      // já está visível no chat: sem aviso
      }
      naoLidas++; badge();
      return false;       // chat escondido: mostra o aviso (toast) e o contador no 💌
    }
    function iniciar() {
      $('chat-x').onclick = fechar;
      $('chat-form').onsubmit = (e) => { e.preventDefault(); const v = $('chat-in').value.trim(); if (v) { TVRoom.chat(v); $('chat-in').value = ''; } };
      $('chat-in').addEventListener('focus', () => setTimeout(ajustarTeclado, 300));
      $('chat-in').addEventListener('blur', () => setTimeout(ajustarTeclado, 100));
      $('chat-in').addEventListener('keydown', (e) => e.stopPropagation()); // teclas do chat não viram atalhos do player
      // alargar arrastando a borda (com o player deitado pelo CSS, o eixo horizontal do chat é o vertical da tela)
      const grip = $('chat-grip');
      grip.addEventListener('pointerdown', (e) => {
        e.preventDefault(); grip.setPointerCapture(e.pointerId);
        const p0 = rot() ? e.clientY : e.clientX, w0 = painel().getBoundingClientRect()[rot() ? 'height' : 'width'];
        const mover = (ev) => {
          const d = (rot() ? ev.clientY : ev.clientX) - p0;
          const maxW = Math.floor(($('player').getBoundingClientRect()[rot() ? 'height' : 'width']) * 0.7);
          const w = Math.max(200, Math.min(maxW, Math.round(w0 - d)));
          $('player').style.setProperty('--chatw', w + 'px');
          S.set('tvweb_chatw', String(w));
        };
        const fim = () => { grip.removeEventListener('pointermove', mover); grip.removeEventListener('pointerup', fim); grip.removeEventListener('pointercancel', fim); };
        grip.addEventListener('pointermove', mover); grip.addEventListener('pointerup', fim); grip.addEventListener('pointercancel', fim);
      });
      const w = parseInt(S.get('tvweb_chatw', ''), 10);
      if (w >= 200 && w <= 900) $('player').style.setProperty('--chatw', w + 'px');
    }
    return { iniciar, alternar, chegou, fechar, resetar() { naoLidas = 0; badge(); fechar(); } };
  })();
  Chat.iniciar();

  // ------------------------------------------------------- tela de espera (convidados)
  // Aparece quando você entrou numa sala e quem criou ainda não escolheu o que passar; some quando o filme começa.
  function atualizarEspera() {
    const e = $('espera');
    const deve = TVRoom.active && !TVRoom.host && !TVRoom.content && !TVPlayer.isOpen();
    e.classList.toggle('hidden', !deve);
    document.body.classList.toggle('no-scroll', deve || TVPlayer.isOpen());
    if (!deve) { e.innerHTML = ''; return; }
    const criador = (TVRoom.members || []).find((m) => m.isHost);
    const outros = (TVRoom.members || []).filter((m) => !m.isHost).map((m) => '💗 ' + m.name).join('   ');
    e.innerHTML = '';
    e.append(h('div', { class: 'box' },
      h('div', { class: 'pipoca', text: '🍿' }),
      h('h2', { text: 'Aguardando…' }),
      h('span', { class: 'cod', text: (TVRoom.title ? TVRoom.title + '  ·  ' : '') + 'Sala ' + TVRoom.code }),
      h('p', { class: 'sub', text: criador
        ? criador.name + ' ainda não escolheu o que assistir. Assim que escolher, o filme abre aqui sozinho.'
        : 'Quem criou a sala não está aqui no momento. Quando voltar e escolher algo, abre aqui sozinho.' }),
      TVRoom.connected ? null : h('p', { class: 'err', text: 'Conexão perdida… tentando voltar.' }),
      h('p', { class: 'quem', text: (criador ? '🎬 ' + criador.name + '   ' : '') + outros }),
      h('div', { class: 'reacoes' }, ...REACOES.map((e) => h('button', { class: 'pbtn', text: e, onclick: () => TVRoom.react(e) }))),
      h('div', { class: 'btns' },
        h('button', { class: 'btn', text: '📲 Convidar', onclick: convidar }),
        h('button', { class: 'btn', text: '❤ Coração', onclick: () => TVRoom.heart() }),
        h('button', { class: 'btn', text: '💌 Cartinha', onclick: cartinha }),
        TVVoice.suportado() ? h('button', { class: 'btn' + (TVVoice.on ? ' on' : ''), text: TVVoice.on ? '📞 Sair da voz' : '🎙 Falar com a sala', onclick: alternarVoz }) : null,
        TVVoice.on ? h('button', { class: 'btn', text: TVVoice.mudo ? '🎙 Ligar microfone' : '🔇 Silenciar', onclick: () => TVVoice.alternarMudo() }) : null,
        h('button', { class: 'btn ghost', text: 'Sair da sala', onclick() { TVRoom.leave(); atualizarEspera(); render('juntos'); } }))));
  }

  // ------------------------------------------------------------- eventos da sala
  // Rede de segurança: se o convidado perdeu o aviso do que está passando (conexão lenta, servidor acordando), abre sozinho.
  setInterval(() => {
    if (!TVRoom.active || TVRoom.host || !TVRoom.content || TVPlayer.isOpen()) return;
    if (TVRoom.keyOf(TVRoom.content) === TVRoom.lastKey) return;
    TVPlayer.openContent(TVRoom.content, TVRoom.guestTime());
    if (aba === 'juntos') render('juntos');
    atualizarEspera();
  }, 2500);

  TVRoom.on = {
    content(c) {
      if (TVRoom.host || TVRoom.keyOf(c) === TVRoom.lastKey) return;
      TVPlayer.openContent(c, TVRoom.guestTime());
      if (aba === 'juntos') render('juntos');
      atualizarEspera();
    },
    sync(action, playing, time) { TVPlayer.onSync(action, playing, time); },
    stopped() {            // quem criou fechou o player: o convidado volta para a tela de espera
      if (TVRoom.host) return;
      if (TVPlayer.isOpen()) TVPlayer.close();
      atualizarEspera();
      if (aba === 'juntos') render('juntos');
    },
    deleted() {            // o dono apagou a sala
      toast('A sala foi apagada pelo dono.');
      if (TVPlayer.isOpen()) TVPlayer.close();
      atualizarEspera();
      render('juntos');
    },
    members() { if (aba === 'juntos' && !TVPlayer.isOpen()) render('juntos'); atualizarEspera(); },
    chat(n, t) { if (!Chat.chegou(n, t)) toast('💌 ' + n + ': ' + t); },
    heart(n) { floatHeart(n); },
    react(n, e) { floatHeart(n, e); },
    entrou(n) { if (TVRoom.host) avisoDeEntrada(n); },
    voice() { atualizarVoz(); },
    system(t) { toast(t); },
    connection(ok) { if (!ok) toast('Conexão perdida… tentando voltar 💫'); atualizarEspera(); },
  };

  TVPlayer.hooks = {
    history(e) { adicionarHistorico(e); },
    toast,
    versao: () => S.get('tvweb_versao', 'dub'),
    setVersao: (v) => S.set('tvweb_versao', v),
    cartinha,
    convidar,
    voz: alternarVoz,
    guardarRetomar,
    chat: () => Chat.alternar(),
    onClose() { Chat.fechar(); if (aba === 'vod' || aba === 'hist' || aba === 'juntos') render(aba); atualizarEspera(); },
  };

  $('modal').addEventListener('click', (e) => { if (e.target === $('modal')) fecharModal(); });
  fetch('/api/rooms').catch(() => {}); // acorda o servidor (plano grátis dorme) enquanto a pessoa ainda está escolhendo
  render(new URLSearchParams(location.search).get('sala') ? 'juntos' : 'live');
})();
