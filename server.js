const path = require('path');
const crypto = require('crypto');
const http = require('http');
const https = require('https');
const net = require('net');
const dns = require('dns').promises;
const fs = require('fs');
const os = require('os');
const tls = require('tls');
const express = require('express');
const compression = require('compression');
const { Server } = require('socket.io');

const PORT = process.env.PORT || 3000;
// Sala vazia some em 2 minutos (tempo para o criador voltar de uma queda de rede). Dá para ajustar nos testes.
const ROOM_TTL_MS = Number(process.env.ROOM_TTL_MS) || 2 * 60 * 1000;
const ROOM_SWEEP_MS = Number(process.env.ROOM_SWEEP_MS) || 30 * 1000;

const app = express();
const server = http.createServer(app);
// Pings mais folgados: redes de celular travam por alguns segundos sem que a conexão tenha realmente caído.
const io = new Server(server, { pingInterval: 20000, pingTimeout: 45000 });

// as listas .m3u ficaram grandes; comprimir ajuda muito no celular (o tipo audio/x-mpegurl não entra no filtro padrão)
app.use(compression({ filter: (req, res) => /\.m3u$/i.test(req.path) || compression.filter(req, res) }));
app.use(express.static(path.join(__dirname, 'public')));

// ------------------------------------------------------------------ repasse de vídeo http -> https
// O navegador (iPhone, PC...) bloqueia vídeo http dentro de uma página https. As fontes http do catálogo passam por aqui:
// o servidor busca o vídeo e entrega por https, com suporte a Range (avançar/voltar). NÃO é um proxy aberto: só aceita os
// servidores do catálogo (RELAY_HOSTS), só GET, nunca endereços internos e com limite de conexões ao mesmo tempo.
const RELAY_HOSTS = (process.env.RELAY_HOSTS || 'dbonline.tech-cdn.top,encontreaquix.org,64.31.23.207,fenixflix.fenixhub.online,oneplayer.site,vdcdpstop.lat,aponteiecair.lat')
  .split(',').map((h) => h.trim().toLowerCase()).filter(Boolean);
const RELAY_MAX = Number(process.env.RELAY_MAX || 8);
let relayAtivos = 0;

// Contador mensal de bytes repassados + teto (o plano gratuito do Render suspende o site inteiro se a banda acabar).
// RELAY_LIMITE_MB=0 desliga o teto. O arquivo fica no disco temporário do Render: se o servidor reiniciar pode zerar (melhor esforço).
const RELAY_LIMITE_MB = Number(process.env.RELAY_LIMITE_MB === undefined ? 3072 : process.env.RELAY_LIMITE_MB);
const RELAY_ARQ = process.env.RELAY_ARQ || path.join(os.tmpdir(), 'cinecasal-relay.json');
const mesAtual = () => new Date().toISOString().slice(0, 7);
let uso = { mes: mesAtual(), bytes: 0 };
try { const d = JSON.parse(fs.readFileSync(RELAY_ARQ, 'utf8')); if (d && d.mes === uso.mes && d.bytes > 0) uso = d; } catch (e) { /* primeiro uso */ }
let usoSujo = false;
const rolarMes = () => { if (uso.mes !== mesAtual()) uso = { mes: mesAtual(), bytes: 0 }; };
const relayBloqueado = () => { rolarMes(); return RELAY_LIMITE_MB > 0 && uso.bytes >= RELAY_LIMITE_MB * 1048576; };
const salvarUso = () => { if (!usoSujo) return; usoSujo = false; fs.writeFile(RELAY_ARQ, JSON.stringify(uso), () => {}); };
setInterval(salvarUso, 5000).unref();
process.on('exit', () => { try { if (usoSujo) fs.writeFileSync(RELAY_ARQ, JSON.stringify(uso)); } catch (e) {} });
app.get('/api/relay/uso', (req, res) => {
  rolarMes();
  res.set('cache-control', 'no-store').json({ mes: uso.mes, usadoMB: Math.round(uso.bytes / 1048576), limiteMB: RELAY_LIMITE_MB, bloqueado: relayBloqueado(), ativo: !!process.env.RELAY_ATIVO });
});

// Quais servidores do catálogo aceitam https de verdade (certificado válido)? Esses tocam direto, sem gastar a banda do Render.
const httpsCache = { em: 0, hosts: [], promessa: null };
const testarTls = (host) => new Promise((ok) => {
  const sock = tls.connect({ host, port: 443, servername: host, timeout: 4000 }, () => { const v = sock.authorized; sock.destroy(); ok(v); });
  sock.on('timeout', () => { sock.destroy(); ok(false); });
  sock.on('error', () => ok(false));
});
async function hostsHttps() {
  if (process.env.RELAY_HTTPS_FAKE !== undefined) return process.env.RELAY_HTTPS_FAKE.split(',').map((h) => h.trim()).filter(Boolean);
  if (Date.now() - httpsCache.em < 6 * 3600 * 1000) return httpsCache.hosts;
  if (!httpsCache.promessa) {
    httpsCache.promessa = Promise.all(RELAY_HOSTS.filter((h) => !net.isIP(h)).map(async (h) => ((await testarTls(h)) ? h : null)))
      .then((r) => { httpsCache.hosts = r.filter(Boolean); httpsCache.em = Date.now(); })
      .finally(() => { httpsCache.promessa = null; });
  }
  await httpsCache.promessa;
  return httpsCache.hosts;
}
app.get('/api/fontes-https', async (req, res) => {
  const hosts = await hostsHttps().catch(() => []);
  res.set('cache-control', 'public, max-age=3600').json({ hosts });
});
const hostPermitido = (h) => RELAY_HOSTS.some((p) => h === p || h.endsWith('.' + p));
const ipInterno = (ip) => /^(10\.|127\.|0\.|192\.168\.|169\.254\.)/.test(ip) || /^172\.(1[6-9]|2\d|3[01])\./.test(ip) || ip === '::1' || /^(f[cd]|fe80)/i.test(ip);

app.get('/api/relay', async (req, res) => {
  if (!process.env.RELAY_ATIVO) return res.status(403).send('Repasse desligado.');
  let u;
  try { u = new URL(String(req.query.u || '')); } catch (e) { return res.status(400).send('Endereço inválido.'); }
  if (u.protocol !== 'http:' && u.protocol !== 'https:') return res.status(400).send('Só http/https.');
  if (!hostPermitido(u.hostname.toLowerCase())) return res.status(403).send('Servidor de vídeo não permitido.');
  if (!process.env.RELAY_PERMITIR_INTERNO) {
    const ip = net.isIP(u.hostname) ? { address: u.hostname } : await dns.lookup(u.hostname).catch(() => null);
    if (!ip || ipInterno(ip.address)) return res.status(403).send('Endereço não permitido.');
  }
  if (relayBloqueado()) return res.status(429).set('Retry-After', '3600').send('Limite mensal de repasse atingido.');
  if (relayAtivos >= RELAY_MAX) return res.status(503).set('Retry-After', '5').send('Muitos vídeos ao mesmo tempo. Tente de novo em instantes.');
  relayAtivos++;
  let contado = true;
  const soltar = () => { if (contado) { contado = false; relayAtivos--; } };
  res.on('close', soltar);

  const abrir = (url, saltos) => {
    const cli = url.protocol === 'https:' ? https : http;
    const cab = { 'user-agent': 'Mozilla/5.0 (CineCasal)', accept: '*/*' };
    if (req.headers.range) cab.range = req.headers.range;
    const up = cli.request(url, { method: 'GET', headers: cab, timeout: 20000 }, (r) => {
      if ([301, 302, 303, 307, 308].includes(r.statusCode) && r.headers.location && saltos < 5) {
        r.resume();
        let n; try { n = new URL(r.headers.location, url); } catch (e) { return res.status(502).send('Redirecionamento inválido.'); }
        if (n.protocol !== 'http:' && n.protocol !== 'https:') return res.status(502).send('Redirecionamento inválido.');
        // O servidor do catálogo (já permitido) manda o vídeo para outro servidor (CDN): segue, desde que seja um endereço PÚBLICO.
        const checar = process.env.RELAY_PERMITIR_INTERNO ? Promise.resolve({ address: '8.8.8.8' }) : (net.isIP(n.hostname) ? Promise.resolve({ address: n.hostname }) : dns.lookup(n.hostname).catch(() => null));
        return checar.then((ip) => { if (!ip || ipInterno(ip.address)) return res.status(403).send('Destino não permitido.'); abrir(n, saltos + 1); });
      }
      res.status(r.statusCode);
      for (const h of ['content-type', 'content-length', 'content-range', 'accept-ranges', 'last-modified', 'etag']) if (r.headers[h]) res.setHeader(h, r.headers[h]);
      if (!/^video\//i.test(String(r.headers['content-type'] || '')) && /\.mp4(\?|$)/i.test(url.pathname)) res.setHeader('content-type', 'video/mp4');
      if (!r.headers['accept-ranges']) res.setHeader('accept-ranges', 'bytes');
      res.setHeader('access-control-allow-origin', '*');
      res.setHeader('cache-control', 'no-store');
      res.setHeader('x-relay-destino', url.protocol + '//' + url.host);
      r.on('data', (c) => { rolarMes(); uso.bytes += c.length; usoSujo = true; });
      r.on('error', () => res.destroy());
      r.pipe(res);
    });
    up.on('timeout', () => up.destroy(new Error('tempo esgotado')));
    up.on('error', () => { if (!res.headersSent) res.status(502).send('Não consegui abrir o vídeo.'); else res.destroy(); });
    res.on('close', () => up.destroy());
    up.end();
  };
  abrir(u, 0);
});



// Resumo do que a sala está passando (para a lista de salas ativas).
function resumoConteudo(c) {
  if (!c) return '';
  if (c.k === 'live') return 'Canal: ' + String(c.name || '').slice(0, 60);
  if (c.k === 'url') return 'Vídeo por link';
  const ep = c.episode > 0 ? '  ·  T' + (c.season | 0) + ' E' + (c.episode | 0) : '';
  return String(c.title || '').slice(0, 80) + ep;
}

// Salas ativas que qualquer pessoa pode entrar só clicando (não aparecem as privadas nem as vazias).
app.get('/api/rooms', (req, res) => {
  res.set('Cache-Control', 'no-store');
  const lista = [];
  for (const room of rooms.values()) {
    if (room.videoUrl !== null || room.private || room.members.size === 0) continue;
    const dono = [...room.members.values()].find((m) => m.isHost);
    lista.push({
      code: room.code,
      name: room.title || '',
      host: dono ? dono.name : '',
      members: room.members.size,
      locked: !!room.password,
      playing: resumoConteudo(room.content),
      since: room.createdAt || 0,
    });
  }
  lista.sort((a, b) => b.members - a.members || b.since - a.since);
  res.json(lista.slice(0, 50));
});

/**
 * rooms: Map<code, {
 *   code, videoUrl, hostToken, hostSocketId,
 *   state: { playing, time, updatedAt },
 *   members: Map<socketId, { name, isHost }>,
 *   emptySince
 * }>
 */
const rooms = new Map();

function normalizeCode(code) {
  return String(code || '').trim().toUpperCase().replace(/[^A-Z0-9-]/g, '').slice(0, 40);
}

// A sala é encontrada pelo NOME: "Noite de Filme!" e "noite de filme" viram o mesmo identificador interno (NOITE-DE-FILME).
function slugSala(nome) {
  return String(nome || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase()
    .replace(/[^A-Z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40);
}

function cleanName(name) {
  return String(name || '').trim().slice(0, 30);
}

function cleanRoomTitle(t) {
  return String(t || '').replace(/\s+/g, ' ').trim().slice(0, 40);
}

// Aceita youtube.com/watch?v=, youtu.be/, /shorts/, /embed/ e /live/.
function youtubeVideoId(url, host) {
  let id = null;
  if (host === 'youtu.be') id = url.pathname.split('/')[1];
  else if (/(^|\.)youtube(-nocookie)?\.com$/.test(host)) {
    id = url.searchParams.get('v') || (url.pathname.match(/^\/(?:shorts|embed|live|v)\/([^/?#]+)/) || [])[1];
  }
  return id && /^[\w-]{6,20}$/.test(id) ? id : null;
}

// Converte links de compartilhamento do Google Drive e Dropbox em links diretos de vídeo
// e links do YouTube em um formato único que o navegador reconhece.
function toDirectVideoUrl(raw) {
  let url;
  try {
    url = new URL(String(raw || '').trim());
  } catch {
    return null;
  }
  if (!/^https?:$/.test(url.protocol)) return null;

  const host = url.hostname.toLowerCase();

  const youtubeId = youtubeVideoId(url, host);
  if (youtubeId) return `https://www.youtube.com/watch?v=${youtubeId}`;

  if (host.endsWith('drive.google.com') || host.endsWith('docs.google.com')) {
    const match = url.pathname.match(/\/file\/d\/([^/]+)/);
    const id = match ? match[1] : url.searchParams.get('id');
    if (id) return `https://drive.usercontent.google.com/download?id=${encodeURIComponent(id)}&export=download&confirm=t`;
  }

  if (host === 'dropbox.com' || host === 'www.dropbox.com') {
    // dl.dropboxusercontent.com entrega o arquivo direto, sem redirecionamento, e aceita avançar/voltar.
    // Mantém rlkey/st (necessários nos links novos) e remove só o dl=0.
    const direct = new URL(url.pathname + url.search, 'https://dl.dropboxusercontent.com');
    direct.searchParams.delete('dl');
    return direct.toString();
  }

  return url.toString();
}

// Tempo atual estimado do vídeo, considerando o tempo decorrido desde a última atualização.
function currentTime(state) {
  if (!state.playing) return state.time;
  return state.time + (Date.now() - state.updatedAt) / 1000;
}

const ALFABETO = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';   // sem 0/O/1/I para não confundir
function gerarCodigo() {
  for (;;) {
    let c = '';
    for (let i = 0; i < 5; i++) c += ALFABETO[crypto.randomInt(ALFABETO.length)];
    if (!rooms.has(c)) return c;
  }
}

// Senha opcional da sala: vazia = sala aberta. Compara sem vazar o tamanho/posição do erro.
const limparSenha = (x) => String(x == null ? '' : x).trim().slice(0, 40);
const senhaConfere = (dada, real) => {
  const h = (v) => crypto.createHash('sha256').update(String(v)).digest();
  return crypto.timingSafeEqual(h(limparSenha(dada)), h(real));
};

function snapshot(room) {
  return {
    code: room.code,
    title: room.title || '',
    videoUrl: room.videoUrl,
    // Salas do app de TV compartilham "conteúdo" (título/episódio ou canal); salas do site, só o link do vídeo.
    content: room.content || (room.videoUrl ? { k: 'url', url: room.videoUrl } : null),
    state: { playing: room.state.playing, time: currentTime(room.state) },
    members: membrosPublicos(room),
  };
}

const membrosPublicos = (room) => [...room.members.values()].map((m) => ({ name: m.name, isHost: m.isHost }));

function broadcastMembers(room) {
  io.to(room.code).emit('members', membrosPublicos(room));
}

io.on('connection', (socket) => {
  let joined = null; // código da sala atual

  socket.on('join', (payload, ack) => {
    const reply = typeof ack === 'function' ? ack : () => {};
    let code = normalizeCode(payload && payload.code);
    let name = cleanName(payload && payload.name);
    // App/site "Juntos": quem cria a sala não precisa inventar um código; se deixar vazio, o servidor gera um.
    if (!code && payload && payload.app === 'tv') code = slugSala(payload.roomName);          // entra/cria pelo nome da sala
    if (!code && payload && payload.app === 'tv' && payload.create) code = gerarCodigo();
    if (!code) return reply({ error: 'Digite um código de sala.' });
    if (!name) return reply({ error: 'Digite seu nome.' });
    if (joined) return reply({ error: 'Você já está em uma sala.' });

    let room = rooms.get(code);
    let isHost = false;
    let hostToken;
    const isTv = !!(payload && payload.app === 'tv'); // app Android "Cine Casal"
    let member_cid = '';
    const temToken = !!(payload && payload.hostToken && room && payload.hostToken === room.hostToken);

    // Sala do app/site "Juntos" que ficou vazia (resto de uma sessão anterior, guardado só para o criador voltar
    // depois de uma queda): quem não é o criador a encontra como inexistente. Assim criar de novo com o mesmo
    // código começa do zero, sem herdar o filme, a posição ou o "código em uso" da sessão passada.
    if (room && isTv && room.members.size === 0 && !temToken) {
      rooms.delete(code);
      room = undefined;
    }
    // O criador apertou "Criar sala" de novo num código seu e vazio: também recomeça limpo.
    const recomecar = !!(room && isTv && payload.create && temToken && room.members.size === 0);
    if (recomecar) {
      room.content = null;
      room.state = { playing: false, time: 0, updatedAt: Date.now() };
    }

    if (!room && isTv) {
      if (!payload.create) return reply({ error: 'Essa sala não existe. Peça para quem criou abrir a sala primeiro.' });
      hostToken = crypto.randomBytes(16).toString('hex');
      room = {
        code,
        videoUrl: null,
        content: null,
        title: cleanRoomTitle(payload.roomName),      // nome da sala (aparece na lista de salas ativas)
        private: !!payload.private,                   // sala privada não aparece na lista
        password: limparSenha(payload.password),      // '' = sala aberta
        createdAt: Date.now(),
        hostToken,
        hostSocketId: null,
        state: { playing: false, time: 0, updatedAt: Date.now() },
        members: new Map(),
        emptySince: null,
      };
      rooms.set(code, room);
      isHost = true;
    } else if (!room) {
      const videoUrl = toDirectVideoUrl(payload && payload.videoUrl);
      if (!videoUrl) {
        return reply({ error: 'Essa sala ainda não existe. Cole o link do vídeo para criá-la.', needsVideo: true });
      }
      hostToken = crypto.randomBytes(16).toString('hex');
      room = {
        code,
        videoUrl,
        hostToken,
        hostSocketId: null,
        state: { playing: false, time: 0, updatedAt: Date.now() },
        members: new Map(),
        emptySince: null,
      };
      rooms.set(code, room);
      isHost = true;
    } else if (payload && payload.hostToken && payload.hostToken === room.hostToken) {
      // O criador voltou para a sala (recarregou a página ou a conexão caiu no celular).
      // A conexão antiga pode ainda não ter sido detectada como morta, então ela é substituída.
      isHost = true;
      hostToken = room.hostToken;
      const old = room.hostSocketId && room.hostSocketId !== socket.id && io.sockets.sockets.get(room.hostSocketId);
      if (room.hostSocketId) room.members.delete(room.hostSocketId);
      room.hostSocketId = null;
      if (old) old.disconnect(true);
    } else if (room.videoUrl === null && !isTv) {
      return reply({ error: 'Essa sala é do aplicativo de TV. Entre pelo app.' });
    } else if (isTv && payload.create) {
      return reply({ error: 'Já existe uma sala com esse nome. Escolha outro nome (ou use Entrar).' });
    }

    // Sala com senha: quem não é o criador precisa informá-la (o criador que volta usa o token dele).
    if (isTv && !isHost && room.password && !senhaConfere(payload && payload.password, room.password)) {
      return reply({ error: limparSenha(payload && payload.password) ? 'Senha incorreta.' : 'Esta sala tem senha. Digite a senha para entrar.', senha: true });
    }

    if (isTv) {
      // O nome é só de exibição na sala: qualquer texto de até 20 caracteres (acento, emoji, espaço...).
      let exibicao = Array.from(name).slice(0, 20).join('').trim();
      if (!exibicao) return reply({ error: 'Digite seu nome.' });
      const cid = String((payload && payload.cid) || '').slice(0, 40);
      // Quem volta de uma queda (mesmo cid) substitui a própria conexão antiga em vez de ficar duplicado.
      if (cid) {
        for (const [sid, m] of room.members) {
          if (m.cid === cid && sid !== socket.id) {
            room.members.delete(sid);
            if (room.hostSocketId === sid) room.hostSocketId = null;
            const velho = io.sockets.sockets.get(sid);
            if (velho) velho.disconnect(true);
          }
        }
      }
      // Dois com o mesmo nome? O segundo vira "Nome (2)", "Nome (3)"... para dar para distinguir na sala.
      const usado = (n) => [...room.members.entries()].some(([sid, m]) => sid !== socket.id && m.name.toLowerCase() === n.toLowerCase());
      const base = exibicao;
      for (let i = 2; usado(exibicao); i++) exibicao = Array.from(base).slice(0, 20).join('') + ' (' + i + ')';
      name = exibicao;
      member_cid = cid;
    }

    if (isHost) room.hostSocketId = socket.id;
    room.members.set(socket.id, { name, isHost, cid: member_cid });
    room.emptySince = null;
    joined = code;
    socket.join(code);

    reply({ ok: true, isHost, hostToken, name, room: snapshot(room) });
    socket.to(code).emit('system', `${name} entrou na sala 💞`);
    socket.to(code).emit('entrou', { name });
    broadcastMembers(room);
  });

  function hostRoom() {
    const room = joined && rooms.get(joined);
    if (!room || room.hostSocketId !== socket.id) return null;
    return room;
  }

  socket.on('control', (msg) => {
    const room = hostRoom();
    if (!room || !msg) return;
    const time = Number(msg.time);
    if (!Number.isFinite(time) || time < 0) return;
    const playing = msg.action === 'play' ? true : msg.action === 'pause' ? false : room.state.playing;
    room.state = { playing, time, updatedAt: Date.now() };
    socket.to(room.code).emit('sync', { action: msg.action, playing, time });
  });

  // App de TV: quem criou a sala escolhe o conteúdo (filme, episódio ou canal) para todos.
  socket.on('set-content', (content, ack) => {
    const reply = typeof ack === 'function' ? ack : () => {};
    const room = hostRoom();
    if (!room) return reply({ error: 'Só quem criou a sala pode escolher o conteúdo.' });
    if (!content || typeof content !== 'object' || typeof content.k !== 'string' || JSON.stringify(content).length > 2000) {
      return reply({ error: 'Conteúdo inválido.' });
    }
    room.content = content;
    room.state = { playing: false, time: 0, updatedAt: Date.now() };
    socket.to(room.code).emit('content', content);
    reply({ ok: true });
  });

  // App/site "Juntos": quem criou a sala parou de passar algo (fechou o player). Os convidados voltam para a tela de espera.
  socket.on('stop-content', () => {
    const room = hostRoom();
    if (!room || room.videoUrl) return;
    room.content = null;
    room.state = { playing: false, time: 0, updatedAt: Date.now() };
    socket.to(room.code).emit('stopped');
  });

  // Só quem criou a sala pode apagá-la: todos são avisados e a sala deixa de existir.
  socket.on('delete-room', (ack) => {
    const reply = typeof ack === 'function' ? ack : () => {};
    const room = hostRoom();
    if (!room) return reply({ error: 'Só quem criou a sala pode apagá-la.' });
    const code = room.code;
    io.to(code).emit('room-deleted');
    rooms.delete(code);
    io.in(code).socketsLeave(code);
    joined = null;
    reply({ ok: true });
  });

  socket.on('change-video', (rawUrl, ack) => {
    const reply = typeof ack === 'function' ? ack : () => {};
    const room = hostRoom();
    if (!room) return reply({ error: 'Só quem criou a sala pode trocar o vídeo.' });
    const videoUrl = toDirectVideoUrl(rawUrl);
    if (!videoUrl) return reply({ error: 'Link inválido.' });
    room.videoUrl = videoUrl;
    room.content = null;
    room.state = { playing: false, time: 0, updatedAt: Date.now() };
    io.to(room.code).emit('video', videoUrl);
    io.to(room.code).emit('content', { k: 'url', url: videoUrl }); // para quem está no app de TV
    reply({ ok: true });
  });

  socket.on('chat', (text) => {
    const room = joined && rooms.get(joined);
    const member = room && room.members.get(socket.id);
    const body = String(text || '').trim().slice(0, 500);
    if (!member || !body) return;
    io.to(room.code).emit('chat', { name: member.name, text: body, at: Date.now() });
  });

  socket.on('heart', () => {
    const room = joined && rooms.get(joined);
    const member = room && room.members.get(socket.id);
    if (!member) return;
    io.to(room.code).emit('heart', { name: member.name });
  });

  // Reações rápidas (emoji que sobe na tela de todos).
  const EMOJIS = ['❤️', '😂', '😮', '😢', '👏', '🔥', '😍', '🥰'];
  socket.on('react', (emoji) => {
    const room = joined && rooms.get(joined);
    const member = room && room.members.get(socket.id);
    if (!member || !EMOJIS.includes(emoji)) return;
    io.to(room.code).emit('react', { name: member.name, emoji });
  });

  socket.on('disconnect', () => {
    const room = joined && rooms.get(joined);
    if (!room) return;
    const member = room.members.get(socket.id);
    room.members.delete(socket.id);
    if (room.hostSocketId === socket.id) {
      room.hostSocketId = null;
      // Pausa quando o criador sai, para ninguém perder nada.
      room.state = { playing: false, time: currentTime(room.state), updatedAt: Date.now() };
      io.to(room.code).emit('sync', { action: 'pause', playing: false, time: room.state.time });
    }
    if (member) io.to(room.code).emit('system', `${member.name} saiu da sala`);
    broadcastMembers(room);
    if (room.members.size === 0) room.emptySince = Date.now();
  });
});

setInterval(() => {
  const now = Date.now();
  for (const [code, room] of rooms) {
    if (room.emptySince && now - room.emptySince > ROOM_TTL_MS) rooms.delete(code);
  }
}, ROOM_SWEEP_MS).unref();

if (require.main === module) {
  server.listen(PORT, () => console.log(`Cine Casal rodando em http://localhost:${PORT}`));
}

module.exports = { server, toDirectVideoUrl };
