const { server } = require('../server');
const { io } = require('socket.io-client');
const assert = require('assert');
const wait = (ms) => new Promise(r => setTimeout(r, ms));
const emit = (s, ev, p) => new Promise(r => s.emit(ev, p, r));
const ok = (m) => console.log('OK  ', m);
(async () => {
  await new Promise(r => server.listen(0, r));
  const url = 'http://localhost:' + server.address().port;
  const mk = () => io(url, { forceNew: true });
  const host = mk(), guest = mk(), web = mk();
  await Promise.all([host, guest, web].map(s => new Promise(r => s.on('connect', r))));

  // 1. TV: entrar sem a sala existir falha; criar funciona
  let r = await emit(guest, 'join', { app: 'tv', name: 'Ana', code: 'AMOR1' });
  assert(r.error && /não existe/.test(r.error)); ok('entrar em sala inexistente é recusado');
  r = await emit(host, 'join', { app: 'tv', name: 'João', code: 'AMOR1', create: true });
  assert(r.ok && r.isHost && r.hostToken && r.room.content === null && r.room.videoUrl === null); ok('criar sala de TV (sem link de vídeo)');
  const token = r.hostToken;

  // 2. código repetido
  const other = mk(); await new Promise(r => other.on('connect', r));
  r = await emit(other, 'join', { app: 'tv', name: 'X', code: 'AMOR1', create: true });
  assert(r.error && /em uso/.test(r.error)); other.disconnect(); ok('código em uso é recusado');

  // 3. convidado entra
  r = await emit(guest, 'join', { app: 'tv', name: 'Ana', code: 'AMOR1' });
  assert(r.ok && !r.isHost && r.room.members.length === 2); ok('convidado entra (2 pessoas)');

  // 4. host escolhe conteúdo -> convidado recebe
  const gotContent = new Promise(res => guest.once('content', res));
  const content = { k: 'vod', title: 'Filme Teste (2020)', series: false, season: 0, episode: 0 };
  r = await emit(host, 'set-content', content); assert(r.ok);
  assert.deepStrictEqual(await gotContent, content); ok('conteúdo escolhido chega ao convidado');

  // 5. convidado NÃO pode escolher nem controlar
  r = await emit(guest, 'set-content', { k: 'live', name: 'X' }); assert(r.error); ok('convidado não escolhe conteúdo');
  let leaked = false; host.once('sync', () => leaked = true);
  guest.emit('control', { action: 'play', time: 5 }); await wait(200);
  assert(!leaked); ok('convidado não controla o filme');

  // 6. play / seek / pause sincronizam
  let p = new Promise(res => guest.once('sync', res));
  host.emit('control', { action: 'play', time: 12.5 });
  let m = await p; assert(m.playing === true && m.time === 12.5 && m.action === 'play'); ok('play sincroniza');
  p = new Promise(res => guest.once('sync', res));
  host.emit('control', { action: 'seek', time: 300 });
  m = await p; assert(m.playing === true && m.time === 300 && m.action === 'seek'); ok('seek mantém o estado de tocando');
  p = new Promise(res => guest.once('sync', res));
  host.emit('control', { action: 'pause', time: 301 });
  m = await p; assert(m.playing === false); ok('pause sincroniza');

  // 7. quem entra depois recebe estado + conteúdo atuais
  host.emit('control', { action: 'play', time: 100 }); await wait(1200);
  const late = mk(); await new Promise(r => late.on('connect', r));
  r = await emit(late, 'join', { app: 'tv', name: 'Bia', code: 'AMOR1' });
  assert(r.ok && r.room.content.title === 'Filme Teste (2020)' && r.room.state.playing && r.room.state.time >= 101); late.disconnect();
  ok('quem entra depois recebe conteúdo e a posição atual (' + r.room.state.time.toFixed(1) + 's)');

  // 8. chat e coração
  p = new Promise(res => host.once('chat', res)); guest.emit('chat', 'oi 💕'); m = await p; assert(m.name === 'Ana' && m.text === 'oi 💕'); ok('chat');
  p = new Promise(res => host.once('heart', res)); guest.emit('heart'); m = await p; assert(m.name === 'Ana'); ok('coração');

  // 9. host recarrega e retoma o controle com o token
  const host2 = mk(); await new Promise(r => host2.on('connect', r));
  r = await emit(host2, 'join', { app: 'tv', name: 'João', code: 'AMOR1', hostToken: token });
  assert(r.ok && r.isHost); ok('o criador reconecta e recupera o controle');

  // 10. SITE antigo continua funcionando e é isolado das salas de TV
  r = await emit(web, 'join', { name: 'Web', code: 'AMOR1', videoUrl: 'https://youtu.be/dQw4w9WgXcQ' });
  assert(r.error && /aplicativo de TV/.test(r.error)); ok('site é impedido de entrar em sala de TV (sem quebrar)');
  const web2 = mk(); await new Promise(r => web2.on('connect', r));
  r = await emit(web2, 'join', { name: 'Maria', code: 'SITE1', videoUrl: 'https://youtu.be/dQw4w9WgXcQ' });
  assert(r.ok && r.isHost && r.room.videoUrl.includes('watch?v=dQw4w9WgXcQ') && r.room.content.k === 'url'); ok('site cria sala normalmente (videoUrl + content k=url)');
  // 11. app de TV entra em sala do site e recebe troca de vídeo
  const tvGuest = mk(); await new Promise(r => tvGuest.on('connect', r));
  r = await emit(tvGuest, 'join', { app: 'tv', name: 'TV', code: 'SITE1' });
  assert(r.ok && !r.isHost && r.room.content.k === 'url'); ok('app de TV entra em sala criada no site');
  p = new Promise(res => tvGuest.once('content', res));
  await emit(web2, 'change-video', 'https://www.dropbox.com/scl/fi/abc/video.mp4?rlkey=k&dl=0');
  m = await p; assert(m.k === 'url' && m.url.includes('dl.dropboxusercontent.com')); ok('troca de vídeo no site chega ao app de TV');

  // 12. Recriar a sala com o mesmo código depois que todos saíram: começa do zero
  {
    const a = mk(), b = mk(), c = mk(), d = mk(), e = mk();
    await Promise.all([a, b, c, d, e].map(x => new Promise(r => x.on('connect', r))));
    let r = await emit(a, 'join', { app: 'tv', name: 'Dono', code: 'REUSO', create: true }); assert(r.ok);
    const tok = r.hostToken;
    await emit(a, 'set-content', { k: 'vod', title: 'Filme Antigo' });
    a.emit('control', { action: 'play', time: 500 }); await wait(150);
    a.disconnect(); await wait(300);                                   // todos saíram: sala vazia
    r = await emit(b, 'join', { app: 'tv', name: 'Visita', code: 'REUSO' });
    assert(r.error && /não existe/.test(r.error)); ok('convidado não entra numa sala vazia da sessão passada');
    r = await emit(c, 'join', { app: 'tv', name: 'Novo', code: 'REUSO', create: true });
    assert(r.ok && r.isHost && r.room.content === null && r.room.state.time === 0 && !r.room.state.playing);
    ok('mesmo código criado de novo (outro aparelho) começa do zero, sem o filme antigo');
    r = await emit(d, 'join', { app: 'tv', name: 'Bia', code: 'REUSO' });
    assert(r.ok && r.room.content === null); ok('quem entra na sala nova não abre o filme antigo');
    const f = mk(); await new Promise(x => f.on('connect', x));
    r = await emit(f, 'join', { app: 'tv', name: 'Outro', code: 'REUSO', create: true });
    assert(r.error && /em uso/.test(r.error)); f.disconnect(); ok('com gente na sala, o código continua "em uso"');
    c.disconnect(); d.disconnect(); await wait(300);
    // mesmo criador (com o token) recria o código vazio: também recomeça limpo
    const g = mk(); await new Promise(x => g.on('connect', x));
    r = await emit(g, 'join', { app: 'tv', name: 'Dono', code: 'REUSO2', create: true }); assert(r.ok); const t2 = r.hostToken;
    await emit(g, 'set-content', { k: 'vod', title: 'Outro Filme' }); g.disconnect(); await wait(300);
    const h2 = mk(); await new Promise(x => h2.on('connect', x));
    r = await emit(h2, 'join', { app: 'tv', name: 'Dono', code: 'REUSO2', create: true, hostToken: t2 });
    assert(r.ok && r.isHost && r.room.content === null); ok('o criador recria o próprio código e começa do zero');
    // queda de rede (criador volta com o token, sem "criar"): continua de onde estava
    await emit(h2, 'set-content', { k: 'vod', title: 'Em andamento' }); const g2 = mk(); await new Promise(x => g2.on('connect', x));
    await emit(g2, 'join', { app: 'tv', name: 'Ana', code: 'REUSO2' });
    h2.disconnect(); await wait(200);
    const h3 = mk(); await new Promise(x => h3.on('connect', x));
    r = await emit(h3, 'join', { app: 'tv', name: 'Dono', code: 'REUSO2', hostToken: t2 });
    assert(r.ok && r.isHost && r.room.content.title === 'Em andamento'); ok('queda de rede: o criador volta com o token e a sessão continua');
    [a, b, e, g2, h3].forEach(x => x.disconnect());
  }

  console.log('\nTODOS OS TESTES PASSARAM');
  process.exit(0);
})().catch(e => { console.error('FALHOU:', e.message); process.exit(1); });
