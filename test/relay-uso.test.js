// Testes do contador mensal / teto do repasse e da lista de servidores https
const os = require('os'), path = require('path'), fs = require('fs');
process.env.RELAY_HOSTS = '127.0.0.1';
process.env.RELAY_PERMITIR_INTERNO = '1';
process.env.RELAY_ATIVO = '1';
process.env.RELAY_LIMITE_MB = '1';
process.env.RELAY_HTTPS_FAKE = 'encontreaquix.org, outro.test';
process.env.RELAY_ARQ = path.join(os.tmpdir(), 'relay-uso-teste-' + process.pid + '.json');
const assert = require('assert');
const http = require('http');
const { server } = require('../server');
const ok = (m) => console.log('OK  ', m);
const DADOS = Buffer.alloc(1024 * 1024, 7);
const origem = http.createServer((req, res) => { res.writeHead(200, { 'content-type': 'video/mp4', 'content-length': DADOS.length }); res.end(DADOS); });
const get = (porta, p) => new Promise((resolve, reject) => {
  http.get({ host: '127.0.0.1', port: porta, path: p }, (res) => { const b = []; res.on('data', (d) => b.push(d)); res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(b) })); }).on('error', reject);
});
(async () => {
  await new Promise((r) => origem.listen(0, '127.0.0.1', r)); const po = origem.address().port;
  await new Promise((r) => server.listen(0, '127.0.0.1', r)); const ps = server.address().port;
  const alvo = '/api/relay?u=' + encodeURIComponent(`http://127.0.0.1:${po}/a.mp4`);

  let u = JSON.parse((await get(ps, '/api/relay/uso')).body);
  assert.strictEqual(u.usadoMB, 0); assert.strictEqual(u.limiteMB, 1); assert.strictEqual(u.bloqueado, false); ok('uso começa zerado');

  const r1 = await get(ps, alvo);
  assert.strictEqual(r1.status, 200); assert.strictEqual(r1.body.length, DADOS.length);
  assert.strictEqual(r1.headers['x-relay-destino'], `http://127.0.0.1:${po}`); ok('repasse conta bytes e informa o destino');

  u = JSON.parse((await get(ps, '/api/relay/uso')).body);
  assert.strictEqual(u.usadoMB, 1); assert.strictEqual(u.bloqueado, true); ok('uso soma 1 MB e bloqueia no teto');

  const r2 = await get(ps, alvo);
  assert.strictEqual(r2.status, 429); ok('acima do teto responde 429');

  const f = JSON.parse((await get(ps, '/api/fontes-https')).body);
  assert.deepStrictEqual(f.hosts, ['encontreaquix.org', 'outro.test']); ok('lista de servidores https');

  await new Promise((r) => setTimeout(r, 100));
  console.log('\nTODOS OS TESTES DE USO PASSARAM');
  try { fs.unlinkSync(process.env.RELAY_ARQ); } catch (e) {}
  process.exit(0);
})().catch((e) => { console.error('FALHOU:', e); process.exit(1); });
