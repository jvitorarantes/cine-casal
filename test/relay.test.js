// Testes do repasse de vídeo http -> https (/api/relay)
process.env.RELAY_HOSTS = '127.0.0.1';
process.env.RELAY_PERMITIR_INTERNO = '1';
process.env.RELAY_ATIVO = '1';
process.env.RELAY_MAX = '2';
const assert = require('assert');
const http = require('http');
const { spawn } = require('child_process');
const path = require('path');
const { server } = require('../server');

const ok = (m) => console.log('OK  ', m);
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const DADOS = Buffer.alloc(1024 * 1024); for (let i = 0; i < DADOS.length; i++) DADOS[i] = (i * 7 + 13) & 255;

// "servidor de vídeo" de mentira
const origem = http.createServer((req, res) => {
  if (req.url.startsWith('/lento')) { res.writeHead(200, { 'content-type': 'video/mp4' }); res.write('x'); return; }  // nunca termina
  if (req.url.startsWith('/vai')) { res.writeHead(302, { location: '/video.mp4' }); return res.end(); }
  if (req.url.startsWith('/fora')) { res.writeHead(302, { location: 'http://exemplo-nao-permitido.test/a.mp4' }); return res.end(); }
  const m = /bytes=(\d+)-(\d*)/.exec(req.headers.range || '');
  if (m) {
    const a = Number(m[1]), b = m[2] ? Number(m[2]) : DADOS.length - 1;
    res.writeHead(206, { 'content-type': 'application/octet-stream', 'content-range': `bytes ${a}-${b}/${DADOS.length}`, 'content-length': b - a + 1, 'accept-ranges': 'bytes' });
    return res.end(DADOS.subarray(a, b + 1));
  }
  res.writeHead(200, { 'content-type': 'application/octet-stream', 'content-length': DADOS.length, 'accept-ranges': 'bytes' });
  res.end(DADOS);
});

const pega = (porta, alvo, cab = {}) => new Promise((resolve, reject) => {
  const q = '/api/relay?u=' + encodeURIComponent(alvo);
  const r = http.get({ host: '127.0.0.1', port: porta, path: q, headers: cab }, (res) => { const bufs = []; res.on('data', (d) => bufs.push(d)); res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(bufs) })); });
  r.on('error', reject);
});

(async () => {
  await new Promise((r) => origem.listen(0, '127.0.0.1', r)); const po = origem.address().port;
  await new Promise((r) => server.listen(0, '127.0.0.1', r)); const ps = server.address().port;
  const base = `http://127.0.0.1:${po}`;

  let r = await pega(ps, base + '/video.mp4');
  assert(r.status === 200 && r.body.equals(DADOS) && r.headers['content-type'] === 'video/mp4' && r.headers['access-control-allow-origin'] === '*'); ok('baixa o vídeo inteiro e entrega como video/mp4');
  r = await pega(ps, base + '/video.mp4', { range: 'bytes=1000-1999' });
  assert(r.status === 206 && r.headers['content-range'] === `bytes 1000-1999/${DADOS.length}` && r.body.equals(DADOS.subarray(1000, 2000))); ok('Range: avançar/voltar no filme funciona (206 e os bytes exatos)');
  r = await pega(ps, base + '/video.mp4', { range: 'bytes=500000-' });
  assert(r.status === 206 && r.body.length === DADOS.length - 500000 && r.body.equals(DADOS.subarray(500000))); ok('Range aberto (do meio até o fim) funciona');
  r = await pega(ps, base + '/vai'); assert(r.status === 200 && r.body.equals(DADOS)); ok('segue redirecionamento dentro dos servidores permitidos');
  r = await pega(ps, base + '/fora'); assert(r.status === 403 || r.status === 502); ok('redirecionamento para um destino que não existe/não é público é barrado');
  r = await pega(ps, 'http://exemplo-nao-permitido.test/a.mp4'); assert(r.status === 403); ok('servidor fora da lista é recusado (não é proxy aberto)');
  r = await pega(ps, 'file:///etc/passwd'); assert(r.status === 400); ok('só aceita http/https (file:// é recusado)');
  r = await pega(ps, 'isso não é endereço'); assert(r.status === 400); ok('endereço inválido é recusado');
  // limite de vídeos ao mesmo tempo (RELAY_MAX=2)
  const lentos = [0, 1].map(() => http.get({ host: '127.0.0.1', port: ps, path: '/api/relay?u=' + encodeURIComponent(base + '/lento') }));
  await wait(400);
  r = await pega(ps, base + '/video.mp4'); assert(r.status === 503 && r.headers['retry-after']); ok('com 2 vídeos em andamento, o 3º recebe 503 (proteção do servidor)');
  lentos.forEach((x) => x.destroy()); await wait(500);
  r = await pega(ps, base + '/video.mp4'); assert(r.status === 200); ok('fechando os vídeos, o limite é liberado e volta a funcionar');
  // endereço interno barrado quando não há a permissão de teste
  const filho = spawn(process.execPath, ['-e', "process.env.RELAY_HOSTS='127.0.0.1,localhost'; delete process.env.RELAY_PERMITIR_INTERNO; const {server}=require('./server'); server.listen(0,'127.0.0.1',()=>console.log('PORTA '+server.address().port));"], { cwd: path.join(__dirname, '..') });
  const pf = await new Promise((res) => filho.stdout.on('data', (d) => { const m = /PORTA (\d+)/.exec(String(d)); if (m) res(Number(m[1])); }));
  r = await pega(pf, base + '/video.mp4'); assert(r.status === 403); ok('endereço interno (127.0.0.1, rede local) é barrado em produção'); filho.kill();
  console.log('\nRELAY OK'); process.exit(0);
})().catch((e) => { console.error('FALHOU:', e.message); process.exit(1); });
