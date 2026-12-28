// The Original TV (web) — canais ao vivo, filmes e séries. Usa as listas do data.js (mix-canais / mix-filmes).
(function () {
  const D = window.TVData;
  const $ = (s) => document.querySelector(s);
  const tela = $('#tela'), abas = $('#abas');
  const CATS = D.CATS, NOMES = D.CAT_NOMES;
  const ABAS = [['canais', 'Ao vivo']].concat(CATS.map((c) => [c, NOMES[c]])).concat([['buscar', 'Buscar'], ['ajustes', 'Ajustes']]);
  let atual = '', geracao = 0;

  // ---------------------------------------------------------------- armazenamento
  const ler = (k, v) => { try { return JSON.parse(localStorage.getItem(k)) || v; } catch (e) { return v; } };
  const gravar = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* sem armazenamento */ } };
  const chave = (v) => v.category + '|' + v.title.toLowerCase();
  const favCanais = () => new Set(ler('oc_fav', []));
  function alternarCanal(n) { const s = favCanais(); if (!s.delete(n)) s.add(n); gravar('oc_fav', [...s]); }
  const favVods = () => ler('oc_favvod', []);
  const ehFav = (v) => favVods().some((x) => chave(x) === chave(v));
  function alternarVod(v) {
    const l = favVods(); const i = l.findIndex((x) => chave(x) === chave(v));
    if (i >= 0) l.splice(i, 1); else l.push(minimo(v));
    gravar('oc_favvod', l);
  }
  const minimo = (v) => ({ title: v.title, year: v.year, poster: v.poster, backdrop: v.backdrop, letter: v.letter || '', category: v.category, series: !!v.series });
  const prog = () => ler('oc_prog', {});
  const progresso = (v, s, e) => prog()[chave(v) + '|' + s + '|' + e] || { pos: 0, dur: 0 };
  function salvarProg(v, s, e, pos, dur) {
    const p = prog(); p[chave(v) + '|' + s + '|' + e] = { pos, dur }; gravar('oc_prog', p);
    const r = ler('oc_rec', []).filter((x) => chave(x.v) !== chave(v));
    r.unshift({ v: minimo(v), s, e, pos, dur }); gravar('oc_rec', r.slice(0, 30));
  }
  const recentes = () => ler('oc_rec', []);
  const ultimo = (v) => recentes().find((x) => chave(x.v) === chave(v));
  const tempo = (ms) => { const s = Math.floor(ms / 1000); const h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60), ss = s % 60; return (h ? h + ':' + String(m).padStart(2, '0') : m) + ':' + String(ss).padStart(2, '0'); };
  const idioma = () => localStorage.getItem('oc_idioma') || 'dub';

  // ---------------------------------------------------------------- helpers de DOM
  function h(tag, attrs, ...filhos) {
    const e = document.createElement(tag);
    for (const k in (attrs || {})) {
      if (k === 'text') e.textContent = attrs[k];
      else if (k.startsWith('on')) e.addEventListener(k.slice(2), attrs[k]);
      else if (attrs[k] !== false && attrs[k] != null) e.setAttribute(k, attrs[k]);
    }
    for (const f of filhos.flat()) if (f != null) e.append(f);
    return e;
  }
  const aviso = (t) => h('div', { class: 'aviso', text: t });
  async function diag(url) {
    try { const r = await fetch(url); return url + '\n→ resposta HTTP ' + r.status; }
    catch (e) { return url + '\n→ não abriu (rede ou bloqueio do site)'; }
  }

  function montarAbas() {
    abas.replaceChildren(...ABAS.map(([k, t]) => h('button', { class: k === atual ? 'on' : '', text: t, onclick: () => ir(k) })));
  }

  function ir(qual) {
    atual = qual; geracao++;
    montarAbas();
    tela.replaceChildren();
    window.scrollTo(0, 0);
    if (qual === 'canais') telaCanais();
    else if (qual === 'buscar') telaBusca();
    else if (qual === 'ajustes') telaAjustes();
    else telaCatalogo(qual);
  }

  function telaAjustes() {
    const campo = h('input', { type: 'text', value: D.urlM3uAtual() });
    const campoVod = h('input', { type: 'text', value: D.urlVodM3uAtual() });
    const salvar = h('button', { class: 'chip on', text: 'Salvar e recarregar', onclick: () => {
      D.setUrlM3u(campo.value);
      D.setUrlVodM3u(campoVod.value);
      D.limparCache();
      ir('ajustes');
    } });
    const limpar = h('button', { class: 'chip', text: 'Limpar cache das listas', onclick: async () => { await D.limparCache(); desenharCache(); } });
    const cacheMsg = h('div', { class: 'sub', style: 'padding:0 14px 12px' });
    function desenharCache() { cacheMsg.textContent = 'Cache limpo.'; }
    tela.replaceChildren(
      h('div', { style: 'padding:14px' },
        h('h2', { text: 'Lista de canais' }),
        h('div', { class: 'sub', text: 'Endereço .m3u. Deixe em branco para usar a lista padrão.' }),
        campo,
        h('h2', { text: 'Lista de filmes e séries', style: 'margin-top:18px' }),
        h('div', { class: 'sub', text: 'Endereço .m3u. Deixe em branco para usar a lista padrão.' }),
        campoVod,
        h('div', { style: 'display:flex;gap:8px;margin-top:8px' }, salvar, limpar), cacheMsg));
  }

  // ---------------------------------------------------------------- Ao vivo
  let fCat = 'Todos', fTxt = '';
  async function telaCanais() {
    const g = geracao;
    tela.replaceChildren(aviso('Carregando canais…'));
    const todos = await D.loadChannels();
    if (g !== geracao) return;
    if (!todos.length) {
      const a = aviso('Não foi possível carregar os canais.\nVerifique a internet e tente de novo.');
      tela.replaceChildren(a);
      a.textContent += '\n\n' + await diag(D.CANAIS + 'catalogo.txt');
      return;
    }
    const nomes = ['Todos', 'Favoritos', ...new Set(todos.map((c) => c.category))];
    const lista = h('div', { class: 'canais' });
    const chips = h('div', { class: 'chips' });
    const busca = h('input', { type: 'search', placeholder: 'Buscar canal', value: fTxt });
    function desenhar() {
      chips.replaceChildren(...nomes.map((n) => h('button', { class: 'chip' + (n === fCat ? ' on' : ''), text: n, onclick: () => { fCat = n; desenhar(); } })));
      const q = D.normalizar(fTxt); const fav = favCanais();
      const r = todos.filter((c) => (fCat === 'Favoritos' ? fav.has(c.name) : fCat === 'Todos' || c.category === fCat) && (!q || D.normalizar(c.name).includes(q)));
      lista.replaceChildren(...r.slice(0, 300).map((c) => {
        const fv = h('button', { class: 'fv' + (fav.has(c.name) ? ' on' : ''), text: fav.has(c.name) ? '♥' : '♡',
          onclick: (ev) => { ev.stopPropagation(); alternarCanal(c.name); desenhar(); } });
        return h('div', { class: 'canal', tabindex: '0', onclick: () => tocarCanal(c), onkeydown: (ev) => { if (ev.key === 'Enter') tocarCanal(c); } },
          h('img', { class: 'logo', src: c.logo || '', alt: '', loading: 'lazy', onerror: (ev) => { ev.target.style.visibility = 'hidden'; } }),
          h('div', { class: 'nm' }, h('b', { text: c.name }), h('span', { text: c.category })), fv);
      }));
      if (!r.length) lista.append(aviso(fCat === 'Favoritos' ? 'Nenhum canal favorito ainda.' : 'Nenhum canal encontrado.'));
    }
    busca.addEventListener('input', () => { fTxt = busca.value; desenhar(); });
    tela.replaceChildren(busca, chips, lista);
    desenhar();
  }

  // ---------------------------------------------------------------- Catálogo
  function card(v, rank) {
    const abrir = () => ficha(v);
    return h('div', { class: 'card', tabindex: '0', onclick: abrir, onkeydown: (ev) => { if (ev.key === 'Enter') abrir(); } },
      v.poster ? h('img', { src: v.poster, alt: '', loading: 'lazy', onerror: (ev) => { ev.target.replaceWith(h('div', { class: 'sem' })); } }) : h('div', { class: 'sem' }),
      rank ? h('span', { class: 'rank', text: rank }) : null,
      h('div', { class: 't', text: v.title }));
  }
  function fileira(titulo, itens, top) {
    return h('section', { class: 'fileira' }, h('h2', { text: titulo }), h('div', { class: 'itens' }, itens.map((v, i) => card(v, top ? i + 1 : 0))));
  }

  async function telaCatalogo(cat) {
    const g = geracao;
    tela.replaceChildren(aviso('Carregando…'));
    const rows = await D.rows(cat);
    if (g !== geracao) return;
    const out = [];
    const cont = recentes().filter((r) => r.v.category === cat).map((r) => r.v);
    if (cont.length) out.push(fileira('Continuar assistindo', cont));
    const fav = favVods().filter((v) => v.category === cat);
    if (fav.length) out.push(fileira('Minha lista', fav));
    if (cat === 'filmes') {
      const f = await D.loadFiltros(cat);
      if (g !== geracao) return;
      const lanc2026 = f.itens.filter((v) => v.yearInt === 2026).sort((a, b) => a.title.localeCompare(b.title));
      if (lanc2026.length) out.push(fileira('Lançamentos 2026', lanc2026));
    }
    // Top 10: um de cada título
    for (const r of rows) {
      const vistos = new Set(); const itens = [];
      for (const v of r.items) { const k = D.normalizar(v.title); if (!vistos.has(k)) { vistos.add(k); itens.push(v); } }
      const top = r.title === 'Em alta';
      out.push(fileira(top ? 'Top 10 · Em alta' : r.title, top ? itens.slice(0, 10) : itens, top));
    }
    if (!out.length) {
      const a = aviso('Não foi possível carregar o catálogo.\nVerifique a internet e tente de novo.');
      tela.replaceChildren(a);
      a.textContent += '\n\n' + await diag(D.FILMES + 'roku/filtros-' + cat + '.txt');
      return;
    }
    tela.replaceChildren(...out);
  }

  // ---------------------------------------------------------------- Busca
  let ultima = '', timer = 0;
  function telaBusca() {
    const g = geracao;
    const grade = h('div', { class: 'grade' });
    const msg = aviso('Digite para buscar.');
    const campo = h('input', { type: 'search', placeholder: 'Buscar filmes e séries', value: ultima });
    async function buscar() {
      const q = campo.value.trim(); ultima = campo.value;
      if (q.length < 2) { grade.replaceChildren(); msg.textContent = 'Digite para buscar.'; msg.hidden = false; return; }
      msg.textContent = 'Buscando…'; msg.hidden = false;
      const r = await D.buscar(q);
      if (g !== geracao || q !== campo.value.trim()) return;
      const vistos = new Set();
      const itens = r.filter((v) => { const k = D.normalizar(v.title) + v.category; if (vistos.has(k)) return false; vistos.add(k); return true; });
      grade.replaceChildren(...itens.map((v) => card(v, 0)));
      msg.textContent = 'Nada encontrado.'; msg.hidden = itens.length > 0;
    }
    campo.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(buscar, 400); });
    tela.replaceChildren(campo, msg, grade);
    if (ultima.trim().length >= 2) buscar();
  }

  // ---------------------------------------------------------------- Ficha
  async function ficha(v) {
    const g = geracao;
    const ult = ultimo(v);
    const capaSrc = v.backdrop || v.poster || '';
    const capa = capaSrc ? h('img', { class: 'capa', src: capaSrc, alt: '', onerror: (ev) => { ev.target.replaceWith(h('div', { class: 'capa' })); } }) : h('div', { class: 'capa' });
    const bt = h('div', { class: 'bt' });
    const eps = h('div');
    const info = h('div', { class: 'info' }, h('h1', { text: v.title }),
      h('div', { class: 'sub', text: (v.year ? v.year + ' · ' : '') + (v.series ? 'Série' : 'Filme') }), bt, eps);
    const fav = h('button', { class: 'chip', text: ehFav(v) ? 'Na minha lista' : 'Minha lista', onclick: () => { alternarVod(v); fav.textContent = ehFav(v) ? 'Na minha lista' : 'Minha lista'; } });
    const voltar = h('button', { class: 'chip', text: '‹ Voltar', onclick: () => ir(atual) });
    if (!v.series) {
      const p = progresso(v, 0, 0);
      bt.append(h('button', { class: 'chip on', text: p.pos > 10000 ? 'Continuar ' + tempo(p.pos) : 'Assistir', onclick: () => tocarVod(v, 0, 0, null) }));
    } else if (ult) {
      bt.append(h('button', { class: 'chip on', text: 'Continuar T' + ult.s + ' E' + ult.e + (ult.pos > 10000 ? ' · ' + tempo(ult.pos) : ''), onclick: () => tocarVod(v, ult.s, ult.e, null) }));
    }
    bt.append(fav, voltar);
    tela.replaceChildren(h('div', { class: 'ficha' }, capa, info));
    window.scrollTo(0, 0);
    if (!v.series) return;
    eps.append(aviso('Carregando episódios…'));
    const bloco = await D.blocoSerie(v);
    if (g !== geracao) return;
    const mapa = D.episodios(bloco || '');
    if (!mapa.size) { eps.replaceChildren(aviso('Nenhum episódio encontrado para este título.')); return; }
    let temp = ult && mapa.has(ult.s) ? ult.s : [...mapa.keys()][0];
    function desenhar() {
      const chips = h('div', { class: 'chips', style: 'padding-left:0' }, [...mapa.keys()].map((s) => h('button', { class: 'chip' + (s === temp ? ' on' : ''), text: 'Temporada ' + s, onclick: () => { temp = s; desenhar(); } })));
      const lista = (mapa.get(temp) || []).map((e) => {
        const p = progresso(v, temp, e);
        const s = temp;
        return h('button', { class: 'ep', text: 'Episódio ' + e + (p.pos > 10000 ? '   ·   continuar ' + tempo(p.pos) : ''), onclick: () => tocarVod(v, s, e, bloco) });
      });
      eps.replaceChildren(chips, ...lista);
    }
    desenhar();
  }

  // ---------------------------------------------------------------- Player
  const vid = $('#vid'), pl = $('#player'), status = $('#p-status'), titulo = $('#p-titulo'), prox = $('#p-prox');
  let hls = null, fila = [], idx = 0, ctx = null, salvaTimer = 0, sessao = 0;

  function parar() {
    clearInterval(salvaTimer); sessao++;
    if (hls) { hls.destroy(); hls = null; }
    vid.pause(); vid.removeAttribute('src'); vid.load();
  }
  function fechar() { salvar(); parar(); pl.classList.add('oculto'); document.body.style.overflow = ''; ctx = null; }
  $('#p-voltar').onclick = () => { const c = ctx; fechar(); if (c && c.v && atual !== 'canais' && atual !== 'buscar') ir(atual); };

  function salvar() {
    if (!ctx || !ctx.v || !isFinite(vid.duration) || vid.currentTime < 3) return;
    salvarProg(ctx.v, ctx.s, ctx.e, Math.floor(vid.currentTime * 1000), Math.floor(vid.duration * 1000));
  }

  function abrir(titulo_, urls, extra) {
    pl.classList.remove('oculto'); document.body.style.overflow = 'hidden';
    titulo.textContent = titulo_;
    fila = D.paraWeb ? D.paraWeb(urls) : urls;
    idx = 0; ctx = extra || null;
    prox.classList.toggle('oculto', !(ctx && ctx.v && ctx.v.series));
    if (!fila.length) {
      // Só tem fonte http e a página é https: o navegador bloqueia (conteúdo misto). Avisa, em vez de tentar à toa.
      if (location.protocol === 'https:' && urls.length && urls.every((u) => /^http:\/\//i.test(u))) {
        status.textContent = 'Este vídeo só existe em http e o navegador bloqueia isso numa página https.\nFunciona no app Android e na Roku.';
        return;
      }
      fila = urls;
    }
    tentar();
  }

  function tentar() {
    parar();
    const eu = sessao;
    if (idx >= fila.length) { status.textContent = 'Não foi possível reproduzir.\nTente outro título ou canal.'; return; }
    status.textContent = 'Carregando…';
    const u = fila[idx];
    const falhou = () => { if (eu !== sessao) return; idx++; status.textContent = 'Tentando outra fonte…'; tentar(); };
    vid.onerror = falhou;
    vid.onplaying = () => { if (eu === sessao) status.textContent = ''; };
    vid.onended = () => { if (eu === sessao) proximo(); };
    const m3u8 = /\.m3u8(\?|$)/i.test(u) || /\/hls\//i.test(u);
    if (m3u8 && window.Hls && Hls.isSupported()) {
      hls = new Hls({ maxBufferLength: 30 });
      hls.on(Hls.Events.ERROR, (_, d) => { if (d.fatal) falhou(); });
      hls.loadSource(u); hls.attachMedia(vid);
    } else vid.src = u;
    const retomar = ctx && ctx.pos > 10000 ? ctx.pos / 1000 : 0;
    vid.addEventListener('loadedmetadata', function f() {
      vid.removeEventListener('loadedmetadata', f);
      if (retomar && (!isFinite(vid.duration) || retomar < vid.duration - 30)) vid.currentTime = retomar;
    });
    const p = vid.play(); if (p && p.catch) p.catch(() => { /* o usuário toca no play */ });
    salvaTimer = setInterval(salvar, 5000);
  }

  async function proximo() {
    if (!ctx || !ctx.v || !ctx.v.series) { fechar(); return; }
    const { v, s, e } = ctx;
    salvarProg(v, s, e, 0, 0);
    const mapa = D.episodios(ctx.bloco || await D.blocoSerie(v));
    let ns = s, ne = (mapa.get(s) || []).find((x) => x > e);
    if (ne === undefined) { const t = [...mapa.keys()].find((k) => k > s); if (t === undefined) { fechar(); return; } ns = t; ne = mapa.get(t)[0]; }
    tocarVod(v, ns, ne, ctx.bloco);
  }
  prox.onclick = proximo;

  async function tocarVod(v, s, e, bloco) {
    pl.classList.remove('oculto'); document.body.style.overflow = 'hidden';
    parar();
    titulo.textContent = v.series ? v.title + ' · T' + s + ' E' + e : v.title;
    status.textContent = 'Procurando o vídeo…';
    let urls = [];
    try {
      if (v.series) { bloco = bloco || await D.blocoSerie(v); urls = (await D.resolverEpisodio(v, bloco, s, e, idioma())).urls; }
      else urls = (await D.resolverFilme(v, idioma())).urls;
    } catch (err) { urls = []; }
    if (!urls.length) { status.textContent = 'Nenhum link de vídeo encontrado.'; ctx = { v, s, e, bloco, pos: 0 }; prox.classList.toggle('oculto', !v.series); return; }
    const p = progresso(v, s, e);
    abrir(v.series ? v.title + ' · T' + s + ' E' + e : v.title, urls, { v, s, e, bloco, pos: p.pos });
  }

  function tocarCanal(c) {
    abrir(c.name, c.sources.map((x) => x.url), null);
  }

  ir('canais');
})();
