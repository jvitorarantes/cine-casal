process.env.ROOM_TTL_MS = '700'; process.env.ROOM_SWEEP_MS = '150';
const { server } = require('../server');
const { io } = require('socket.io-client');
const assert = require('assert');
const wait = (ms) => new Promise(r => setTimeout(r, ms));
const emit = (s, ev, p) => new Promise(r => s.emit(ev, p, r));
const emit0 = (s, ev) => new Promise(r => s.emit(ev, r)); // evento sem dados: só a confirmação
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
  assert(r.error && /já existe/i.test(r.error)); other.disconnect(); ok('nome/código em uso é recusado');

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
    assert(r.error && /já existe/i.test(r.error)); f.disconnect(); ok('com gente na sala, o nome continua "em uso"');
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

  // 13. Parar de passar (convidados voltam a esperar) e apagar a sala
  {
    const dono = mk(), v1 = mk(), v2 = mk(), v3 = mk();
    await Promise.all([dono, v1, v2, v3].map(x => new Promise(r => x.on('connect', r))));
    let r = await emit(dono, 'join', { app: 'tv', name: 'Dono', code: 'FIM1', create: true }); assert(r.ok); const tok = r.hostToken;
    await emit(v1, 'join', { app: 'tv', name: 'Ana', code: 'FIM1' });
    await emit(dono, 'set-content', { k: 'vod', title: 'Filme X' });
    let p = new Promise(res => v1.once('stopped', res));
    dono.emit('stop-content'); await p; ok('criador para de passar: o convidado recebe "stopped"');
    r = await emit(v2, 'join', { app: 'tv', name: 'Bia', code: 'FIM1' });
    assert(r.ok && r.room.content === null && !r.room.state.playing); ok('quem entra depois encontra a sala sem conteúdo (tela de espera)');
    let vazou = false; dono.once('stopped', () => vazou = true); v1.emit('stop-content'); await wait(200); assert(!vazou);
    r = await emit(v1, 'set-content', { k: 'live', name: 'X' }); assert(r.error); ok('convidado não consegue parar nem escolher');
    await emit(dono, 'set-content', { k: 'live', name: 'Canal Z' });
    let apagada1 = new Promise(res => v1.once('room-deleted', res)), apagada2 = new Promise(res => v2.once('room-deleted', res));
    r = await emit0(v1, 'delete-room'); assert(r.error); ok('convidado não consegue apagar a sala');
    r = await emit0(dono, 'delete-room'); assert(r.ok); await Promise.all([apagada1, apagada2]); ok('criador apaga a sala: todos os convidados são avisados');
    r = await emit(v3, 'join', { app: 'tv', name: 'Caio', code: 'FIM1' }); assert(r.error && /não existe/.test(r.error)); ok('depois de apagada, a sala não existe mais');
    const novo = mk(); await new Promise(x => novo.on('connect', x));
    r = await emit(novo, 'join', { app: 'tv', name: 'Novo', code: 'FIM1', create: true }); assert(r.ok && r.room.content === null); ok('o código pode ser usado de novo, do zero');
    novo.disconnect(); [dono, v1, v2, v3].forEach(x => x.disconnect());
  }

  // 14. Sala vazia é apagada sozinha (depois de um prazo curto)
  {
    const a = mk(); await new Promise(x => a.on('connect', x));
    let r = await emit(a, 'join', { app: 'tv', name: 'Solo', code: 'SOLO1', create: true }); assert(r.ok); const tok = r.hostToken;
    a.disconnect(); await wait(250);
    const b = mk(); await new Promise(x => b.on('connect', x));
    r = await emit(b, 'join', { app: 'tv', name: 'Solo', code: 'SOLO1', hostToken: tok });
    assert(r.ok && r.isHost); ok('dentro do prazo, o criador volta de uma queda e recupera a sala'); b.disconnect();
    await wait(1300);                                   // passou do prazo: sala vazia foi apagada
    const c = mk(); await new Promise(x => c.on('connect', x));
    r = await emit(c, 'join', { app: 'tv', name: 'Solo', code: 'SOLO1', hostToken: tok });
    assert(r.error && /não existe/.test(r.error)); c.disconnect(); ok('sala vazia por mais que o prazo é apagada sozinha');
  }

  // 15. Nome da sala e lista de salas ativas
  {
    const lista = async () => (await fetch(url + '/api/rooms')).json();
    const a = mk(), b = mk(), c = mk(), d = mk(), w = mk();
    await Promise.all([a, b, c, d, w].map(x => new Promise(r => x.on('connect', r))));
    let r = await emit(a, 'join', { app: 'tv', name: 'João', code: 'LISTA1', create: true, roomName: '  Noite   de   filme  ' }); assert(r.ok && r.room.title === 'Noite de filme');
    r = await emit(b, 'join', { app: 'tv', name: 'Reservada', code: 'PRIV1', create: true, roomName: 'Segredo', private: true }); assert(r.ok);
    r = await emit(w, 'join', { name: 'Site', code: 'SITEX', videoUrl: 'https://youtu.be/dQw4w9WgXcQ' }); assert(r.ok);
    let l = await lista();
    const sala = l.find(x => x.code === 'LISTA1');
    assert(sala && sala.name === 'Noite de filme' && sala.host === 'João' && sala.members === 1 && sala.playing === ''); ok('sala pública aparece na lista com nome, dono e quantidade de pessoas');
    assert(!l.find(x => x.code === 'PRIV1')); ok('sala privada não aparece na lista');
    assert(!l.find(x => x.code === 'SITEX')); ok('sala do formato antigo (por link) não aparece');
    await emit(a, 'set-content', { k: 'vod', title: 'Filme Y', series: true, season: 2, episode: 4 });
    await emit(c, 'join', { app: 'tv', name: 'Ana', code: 'LISTA1' });
    l = await lista(); const s2 = l.find(x => x.code === 'LISTA1');
    assert(s2.members === 2 && /Filme Y\s+·\s+T2 E4/.test(s2.playing)); ok('a lista mostra "' + s2.playing + '" e 2 pessoas');
    r = await emit(d, 'join', { app: 'tv', name: 'Sem nome', code: 'SEMNOME', create: true }); assert(r.ok && r.room.title === ''); ok('o nome da sala é opcional');
    r = await emit0(a, 'delete-room'); assert(r.ok); l = await lista(); assert(!l.find(x => x.code === 'LISTA1')); ok('sala apagada sai da lista');
    d.disconnect(); await wait(300); l = await lista(); assert(!l.find(x => x.code === 'SEMNOME')); ok('sala vazia não aparece na lista');
    [a, b, c, w].forEach(x => x.disconnect());
  }

  // 16. Nome de exibição: livre; repetido na mesma sala vira "(2)"
  {
    const a = mk(), b = mk(), c = mk(), d = mk(), e = mk();
    await Promise.all([a, b, c, d, e].map(x => new Promise(r => x.on('connect', r))));
    let r = await emit(e, 'join', { app: 'tv', name: '   ', code: 'USR0', create: true });
    assert(r.error); let l = await (await fetch(url + '/api/rooms')).json(); assert(!l.find(x => x.code === 'USR0')); ok('nome vazio é recusado e não deixa sala criada pela metade');
    r = await emit(a, 'join', { app: 'tv', name: '💗 Amor da Ana ✨', code: 'USR1', create: true, cid: 'cid-a' });
    assert(r.ok && r.name === '💗 Amor da Ana ✨' && r.room.members.every(m => !('cid' in m))); ok('qualquer nome vale (acento, emoji, espaço); o identificador interno não vaza');
    r = await emit(b, 'join', { app: 'tv', name: 'ana', code: 'USR2', create: true, cid: 'cid-b' }); assert(r.ok && r.name === 'ana');
    r = await emit(c, 'join', { app: 'tv', name: 'Ana', code: 'USR2', cid: 'cid-c' });
    assert(r.ok && r.name === 'Ana (2)' && r.room.members.some(m => m.name === 'ana') && r.room.members.some(m => m.name === 'Ana (2)'));
    ok('mesmo nome na mesma sala: o segundo vira "Ana (2)" em vez de ser recusado');
    r = await emit(d, 'join', { app: 'tv', name: 'ANA', code: 'USR2', cid: 'cid-d' }); assert(r.ok && r.name === 'ANA (3)'); ok('o terceiro vira "ANA (3)"');
    // a "Ana (2)" cai e volta (mesmo aparelho): continua sendo "Ana (2)", sem virar "(4)" nem duplicar
    const c2 = mk(); await new Promise(x => c2.on('connect', x));
    r = await emit(c2, 'join', { app: 'tv', name: 'Ana', code: 'USR2', cid: 'cid-c' }); assert(r.ok && r.name === 'Ana (2)'); await wait(200);
    l = await (await fetch(url + '/api/rooms')).json(); assert(l.find(x => x.code === 'USR2').members === 3); ok('quem volta de uma queda (mesmo aparelho) mantém o nome e não fica duplicado');
    const longo = 'N'.repeat(40); const f = mk(); await new Promise(x => f.on('connect', x));
    r = await emit(f, 'join', { app: 'tv', name: longo, code: 'USR3', create: true }); assert(r.ok && Array.from(r.name).length === 20); ok('nome com mais de 20 caracteres é cortado em 20');
    r = await emit(d, 'join', { app: 'tv', name: 'Ana', code: 'USR9', create: true }); assert(r.error || r.ok);
    [a, b, c, c2, d, e, f].forEach(x => x.disconnect());
  }

  // 17. Reações e aviso de entrada
  {
    const a = mk(), b = mk(), c = mk();
    await Promise.all([a, b, c].map(x => new Promise(r => x.on('connect', r))));
    const on1 = (sock, ev) => new Promise(r => sock.once(ev, r));
    let r = await emit(a, 'join', { app: 'tv', name: 'Ana', code: 'RTC1', create: true, cid: 'ra' });
    assert(r.ok);
    const entrou = on1(a, 'entrou');
    r = await emit(b, 'join', { app: 'tv', name: 'Beto', code: 'RTC1', cid: 'rb' }); assert(r.ok);
    assert((await entrou).name === 'Beto'); ok('quem já está na sala recebe o aviso "entrou"');
    const reA = on1(a, 'react'); b.emit('react', '😂');
    let re = await reA; assert(re.name === 'Beto' && re.emoji === '😂'); ok('reação 😂 chega para todos com o nome de quem mandou');
    let chegou = false; a.once('react', () => { chegou = true; }); b.emit('react', 'não-é-emoji-da-lista'); await wait(300); assert(!chegou); ok('emoji fora da lista é ignorado');
    b.disconnect();
    [a, c].forEach(x => x.disconnect());
  }

  // 18. Código opcional ao criar: o servidor gera um e a sala funciona normalmente
  {
    const a = mk(), b = mk();
    await Promise.all([a, b].map(x => new Promise(r => x.on('connect', r))));
    let r = await emit(a, 'join', { app: 'tv', name: 'Ana', create: true, roomName: 'Noite de filme', cid: 'g1' });
    assert(r.ok && r.isHost && r.room.code === 'NOITE-DE-FILME', 'código: ' + JSON.stringify(r.room && r.room.code));
    const gerado = r.room.code; ok('sem código, a sala usa o nome como identificador (' + gerado + ')');
    const sem = mk(); await new Promise(x => sem.on('connect', x));
    const rs = await emit(sem, 'join', { app: 'tv', name: 'Zé', create: true, cid: 'g0' }); assert(rs.ok && /^[A-HJ-NP-Z2-9]{5}$/.test(rs.room.code)); ok('sem nome nem código (clientes antigos), o servidor gera um de 5 letras/números'); sem.disconnect();
    const l = await (await fetch(url + '/api/rooms')).json(); assert(l.find(x => x.code === gerado && x.name === 'Noite de filme')); ok('a sala aparece na lista com o nome dado');
    r = await emit(b, 'join', { app: 'tv', name: 'Beto', code: gerado.toLowerCase(), cid: 'g2' }); assert(r.ok && !r.isHost && r.room.title === 'Noite de filme'); ok('outra pessoa entra pelo código gerado');
    const c = mk(); await new Promise(x => c.on('connect', x));
    r = await emit(c, 'join', { app: 'tv', name: 'Caio', create: false }); assert(r.error); ok('entrar sem código continua exigindo o código');
    [a, b, c].forEach(x => x.disconnect());
  }

  // 19. Senha opcional: vazia = sala aberta; com senha, só entra quem souber
  {
    const a = mk(), b = mk(), c = mk(), d = mk(), e = mk();
    await Promise.all([a, b, c, d, e].map(x => new Promise(r => x.on('connect', r))));
    let r = await emit(a, 'join', { app: 'tv', name: 'Ana', code: 'ABERTA1', create: true, roomName: 'Aberta', password: '   ', cid: 'p1' }); assert(r.ok);
    r = await emit(b, 'join', { app: 'tv', name: 'Beto', code: 'ABERTA1', cid: 'p2' }); assert(r.ok); ok('senha vazia (ou só espaços): a sala fica aberta e qualquer um entra');
    r = await emit(c, 'join', { app: 'tv', name: 'Caio', code: 'TRANCADA', create: true, roomName: 'Só nós', password: 'amor123', cid: 'p3' }); assert(r.ok && r.isHost); const tokC = r.hostToken;
    assert(!JSON.stringify(r).replace(tokC, '').includes('amor123'), 'a senha vazou na resposta'); ok('criar com senha funciona e a resposta não devolve a senha');
    const l = await (await fetch(url + '/api/rooms')).json(); const t = l.find(x => x.code === 'TRANCADA');
    assert(t && t.locked === true && !JSON.stringify(l).includes('amor123') && l.find(x => x.code === 'ABERTA1').locked === false); ok('a lista marca a sala com senha (locked) sem mostrar a senha');
    r = await emit(d, 'join', { app: 'tv', name: 'Duda', code: 'TRANCADA', cid: 'p4' }); assert(r.error && r.senha === true && /tem senha/.test(r.error)); ok('entrar sem senha é recusado: "Esta sala tem senha."');
    r = await emit(d, 'join', { app: 'tv', name: 'Duda', code: 'TRANCADA', password: 'errada', cid: 'p4' }); assert(r.error && r.senha === true && /incorreta/.test(r.error)); ok('senha errada é recusada');
    r = await emit(d, 'join', { app: 'tv', name: 'Duda', code: 'trancada', password: ' amor123 ', cid: 'p4' }); assert(r.ok && !r.isHost); ok('senha certa entra (espaços nas pontas e maiúsculas do código não atrapalham)');
    // o criador volta de uma queda sem digitar a senha de novo (token)
    c.disconnect(); const c2 = mk(); await new Promise(x => c2.on('connect', x));
    r = await emit(c2, 'join', { app: 'tv', name: 'Caio', code: 'TRANCADA', hostToken: tokC, cid: 'p3' }); assert(r.ok && r.isHost); ok('o criador volta de uma queda com o token, sem digitar a senha de novo');
    c2.disconnect();
    [a, b, c, d, e].forEach(x => x.disconnect());
  }

  // 20. A sala é encontrada pelo nome (sem código à vista)
  {
    const a = mk(), b = mk(), c = mk(), d = mk();
    await Promise.all([a, b, c, d].map(x => new Promise(r => x.on('connect', r))));
    let r = await emit(a, 'join', { app: 'tv', name: 'Ana', create: true, roomName: 'Sessão da Tarde!', password: 'x1', cid: 'n1' });
    assert(r.ok && r.room.code === 'SESSAO-DA-TARDE' && r.room.title === 'Sessão da Tarde!', JSON.stringify(r.room && [r.room.code, r.room.title])); ok('criar pelo nome: "Sessão da Tarde!" vira o identificador SESSAO-DA-TARDE (sem acento nem símbolos)');
    r = await emit(b, 'join', { app: 'tv', name: 'Beto', roomName: 'sessao da tarde', password: 'x1', cid: 'n2' }); assert(r.ok && !r.isHost && r.room.title === 'Sessão da Tarde!'); ok('entrar digitando o nome (maiúsculas/acentos não importam) + senha');
    r = await emit(c, 'join', { app: 'tv', name: 'Caio', roomName: 'SESSÃO DA TARDE', cid: 'n3' }); assert(r.error && r.senha === true); ok('pelo nome, sem senha, a sala trancada recusa');
    r = await emit(d, 'join', { app: 'tv', name: 'Duda', create: true, roomName: 'sessao da tarde', cid: 'n4' }); assert(r.error && /já existe/i.test(r.error)); ok('criar de novo um nome que já existe é recusado');
    r = await emit(d, 'join', { app: 'tv', name: 'Duda', roomName: 'Não Existe', cid: 'n4' }); assert(r.error && /não existe/.test(r.error)); ok('entrar num nome que não existe avisa');
    [a, b, c, d].forEach(x => x.disconnect());
  }

  console.log('\nTODOS OS TESTES PASSARAM');
  process.exit(0);
})().catch(e => { console.error('FALHOU:', e.message); process.exit(1); });
