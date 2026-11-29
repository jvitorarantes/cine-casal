// Cine Casal (web) — sala "Assistir juntos".
// Fala com o servidor (Socket.IO) no mesmo protocolo do app Android: quem cria a sala controla; os outros acompanham.
(function () {
  const R = {
    active: false, host: false, code: '', name: '', title: '', members: [], content: null,
    exp: { playing: false, time: 0, at: 0 }, lastKey: '', connected: true, on: {},
  };
  let socket = null, hostToken = '', entrou = false, tentativa = null, nomeEscolhido = '';

  const store = {
    get(k) { try { return localStorage.getItem(k) || ''; } catch (e) { return ''; } },
    set(k, v) { try { localStorage.setItem(k, v); } catch (e) { /* sem armazenamento */ } },
  };
  const emit = (ev, ...a) => { const f = R.on[ev]; if (f) f(...a); };
  const aba = {
    get(k) { try { return sessionStorage.getItem(k) || ''; } catch (e) { return ''; } },
    set(k, v) { try { sessionStorage.setItem(k, v); } catch (e) { /* sem armazenamento */ } },
  };

  // Identificador desta aba: se a conexão cair e voltar, o servidor sabe que é a mesma pessoa (não "nome repetido").
  const cid = (() => { let v = aba.get('tvweb_cid'); if (!v) { v = Math.random().toString(36).slice(2) + Date.now().toString(36); aba.set('tvweb_cid', v); } return v; })();

  // Convidado assiste 3 s atrás de quem controla: dá folga para a internet e o vídeo não trava tentando alcançar.
  // Começa 2 s atrás; "Sincronizar" zera (mesmo segundo do criador); se o vídeo travar, o atraso aumenta um pouco sozinho.
  R.delay = 2;
  R.guestTime = () => (R.exp.playing ? Math.max(0, R.expectedTime() - R.delay) : R.exp.time);
  R.expectedTime = () => (R.exp.playing ? R.exp.time + (Date.now() - R.exp.at) / 1000 : R.exp.time);
  R.keyOf = (c) => (!c ? '' : [c.k, c.title, c.season | 0, c.episode | 0, c.name, c.url].join('|'));
  R.contentVod = (v, season, episode) => ({
    k: 'vod', title: v.title, poster: v.poster || '', letter: v.letter || '', series: !!v.series, year: v.year || '',
    category: v.category || '', season: v.series ? season : 0, episode: v.series ? episode : 0,
  });
  R.contentLive = (name) => ({ k: 'live', name });

  function entrar(create) {
    socket.emit('join', { app: 'tv', name: R.name, code: R.code, create: create && !entrou, hostToken: hostToken || undefined,
      roomName: R.roomName || undefined, private: !!R.private, password: R.password || undefined, cid }, (res) => {
      if (!res || res.error) {
        const err = (res && res.error) || 'Não foi possível entrar na sala.';
        if (!entrou && tentativa) { tentativa.reject(Object.assign(new Error(err), { senha: !!(res && res.senha) })); tentativa = null; R.leave(); } else emit('system', err);
        return;
      }
      R.host = !!res.isHost; R.active = true; entrou = true;
      if (res.name) R.name = res.name;
      if (res.hostToken) { hostToken = res.hostToken; aba.set('tvweb_host_' + R.code, hostToken); }
      R.members = (res.room && res.room.members) || [];
      R.title = (res.room && res.room.title) || '';
      if (res.room && res.room.code) R.code = res.room.code;   // código gerado pelo servidor quando o criador não escolheu um
      const st = res.room && res.room.state;
      if (st) R.exp = { playing: !!st.playing, time: st.time || 0, at: Date.now() };
      R.content = (res.room && res.room.content) || null;
      store.set('tvweb_name', nomeEscolhido);
      if (tentativa) { tentativa.resolve(); tentativa = null; }
    });
  }

  // Cria ou entra. Resolve quando entrou; rejeita com a mensagem de erro do servidor.
  // Mesmo cálculo do servidor: o nome da sala vira o identificador interno (sem acento/símbolos).
  const slugSala = (n) => String(n || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().replace(/[^A-Z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40);

  R.connect = (name, code, create, roomName, priv, password) => new Promise((resolve, reject) => {
    R.leave();
    R.delay = 2; R.chatLog = []; R.name = name; R.code = code; R.content = null; R.lastKey = ''; R.title = ''; nomeEscolhido = name;
    R.password = (password || '').trim();
    R.roomName = roomName || ''; R.private = create && !!priv;
    // Só quem está criando a sala reaproveita o token (voltar a ser o dono do próprio código). Quem aperta "Entrar"
    // entra sempre como convidado, mesmo que o outro aparelho/aba do mesmo navegador seja o dono.
    hostToken = create ? aba.get('tvweb_host_' + (code || slugSala(roomName))) : '';
    tentativa = { resolve, reject };
    socket = io({ reconnection: true, reconnectionDelay: 1000 });
    socket.on('connect', () => { R.connected = true; emit('connection', true); entrar(create); });
    socket.on('disconnect', () => { R.connected = false; emit('connection', false); });
    socket.on('connect_error', () => {
      if (!entrou && tentativa) { tentativa.reject(new Error('Não consegui conectar ao servidor.')); tentativa = null; R.leave(); }
    });
    socket.on('sync', (m) => { R.exp = { playing: !!m.playing, time: m.time || 0, at: Date.now() }; emit('sync', m.action, !!m.playing, m.time || 0); });
    socket.on('content', (c) => { R.content = c; R.exp = { playing: false, time: 0, at: Date.now() }; emit('content', c); });
    socket.on('stopped', () => { R.content = null; R.lastKey = ''; R.exp = { playing: false, time: 0, at: Date.now() }; emit('stopped'); });
    socket.on('room-deleted', () => { R.leave(); emit('deleted'); });
    socket.on('video', (url) => { const c = { k: 'url', url }; R.content = c; R.exp = { playing: false, time: 0, at: Date.now() }; emit('content', c); });
    socket.on('members', (m) => { R.members = m; emit('members', m); });
    socket.on('react', (m) => emit('react', m.name, m.emoji));
    socket.on('entrou', (m) => emit('entrou', m.name));
    socket.on('chat', (m) => { (R.chatLog = R.chatLog || []).push({ name: m.name, text: m.text, at: m.at || Date.now() }); if (R.chatLog.length > 200) R.chatLog.shift(); emit('chat', m.name, m.text); });
    socket.on('heart', (m) => emit('heart', m.name));
    socket.on('system', (t) => emit('system', t));
  });

  R.leave = () => {
    if (socket) { socket.removeAllListeners(); socket.disconnect(); socket = null; }
    R.active = false; R.host = false; R.content = null; R.lastKey = ''; R.members = []; entrou = false; tentativa = null;
  };

  // ---- ações de quem criou a sala ----
  R.pushContent = (c) => {
    R.content = c; R.lastKey = R.keyOf(c); R.exp = { playing: false, time: 0, at: Date.now() };
    if (socket && R.host) socket.emit('set-content', c, () => {});
  };
  R.control = (action, time) => {
    if (!socket || !R.host) return;
    R.exp = { playing: action === 'play' || (action !== 'pause' && R.exp.playing), time, at: Date.now() };
    socket.emit('control', { action, time: Math.max(0, time) });
  };
  // Quem criou fechou o player: os convidados voltam para a tela de espera.
  R.stop = () => {
    if (!socket || !R.host || !R.content) return;
    R.content = null; R.lastKey = ''; R.exp = { playing: false, time: 0, at: Date.now() };
    socket.emit('stop-content');
  };
  // Só o dono: apaga a sala para todos.
  R.deleteRoom = () => new Promise((resolve, reject) => {
    if (!socket || !R.host) { reject(new Error('Só quem criou a sala pode apagá-la.')); return; }
    socket.emit('delete-room', (res) => { if (res && res.error) reject(new Error(res.error)); else { R.leave(); resolve(); } });
  });
  R.chat = (t) => { if (socket) socket.emit('chat', t); };
  R.heart = () => { if (socket) socket.emit('heart'); };
  R.react = (e) => { if (socket) socket.emit('react', e); };

  window.TVRoom = R;
})();
