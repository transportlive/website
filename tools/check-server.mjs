/** Checks the image: names, redirections, headers, compression. `node tools/check-server.mjs 127.0.0.1:18800` */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { request } from 'node:http';
import { join } from 'node:path';
import { readConfig, ROOT } from './build/config.mjs';

const [host, port] = (process.argv[2] ?? '127.0.0.1:8080').split(':');
const SITE = 'https://transportlive.be';
const ALIASES = ['www.transportlive.be', 'transportlive.eu', 'www.transportlive.eu', 'monbus.be', 'www.monbus.be'];

/** Node's fetch refuses to change Host. */
const get = (name, path, headers = {}) => new Promise((resolve, reject) => {
  request({ host, port, path, headers: { Host: name, ...headers } }, (answer) => {
    let size = 0;
    answer.on('data', (part) => { size += part.length; });
    answer.on('end', () => resolve({ status: answer.statusCode, to: answer.headers.location, headers: answer.headers, size }));
  }).on('error', reject).end();
});
let count = 0;
const { config } = readConfig();
const withForm = config.contributionsOpen ? ['/participer', '/nl/meedoen', '/en/take-part'] : [];
const formAction = (answer) => answer.headers['content-security-policy'].match(/form-action ([^;]+)/)[1];
async function moves(name, path, to, headers) {
  const answer = await get(name, path, headers);
  assert.equal(`${answer.status} ${answer.to}`, `301 ${to}`, `${name}${path}`);
  assert.ok(answer.headers['strict-transport-security'], `${name}${path} without HSTS`);
  count += 1;
}

const spellings = [...readFileSync(join(ROOT, 'dist', 'pages.map'), 'utf8').matchAll(/"([^"]+)" "([^"]+)"/g)].map(([, from, to]) => [from, to]);
for (const [from, page] of spellings) {
  if (from === page) {
    const answer = await get('transportlive.be', page, { 'Accept-Encoding': 'gzip' });
    assert.equal(answer.status, 200, page);
    assert.equal(answer.headers['content-encoding'], 'gzip', page);
    assert.match(answer.headers['content-security-policy'], /default-src 'none'/);
    assert.equal(formAction(answer), withForm.includes(page) ? `${config.apiUrl}/contributions 'self'` : "'none'", page);
    for (const header of ['x-content-type-options', 'referrer-policy', 'permissions-policy', 'x-frame-options']) assert.ok(answer.headers[header], header);
    assert.ok(!/\d/.test(answer.headers.server), 'the version of nginx shows');
    assert.ok(!answer.headers['set-cookie']);
    assert.equal(answer.headers['cache-control'], 'no-cache');
    count += 1;
  } else await moves('transportlive.be', from, SITE + page);
  await moves('transportlive.be', from, SITE + page, { 'X-Forwarded-Proto': 'http' });
  for (const alias of ALIASES) await moves(alias, from, SITE + page);
}
for (const alias of ALIASES) {
  for (const path of ['/unknown', '/?x=1', '//evil.example/', '/%0d%0aSet-Cookie:x=1', '/assets/style.css']) await moves(alias, path, `${SITE}/`);
  await moves(alias, '/projet?utm_source=x', `${SITE}/projet`);
}
await moves('monbus.be:80', '/projet', `${SITE}/projet`);
for (const name of ['example.org', 'transportlive.be.example.org', host]) assert.equal((await get(name, '/')).status, 421, name);
assert.equal((await get('127.0.0.1', '/healthz')).status, 204);
assert.equal((await get('transportlive.be', '/participer?next=//evil.example', { 'X-Forwarded-Host': 'evil.example' })).status, 200);
const lost = await get('transportlive.be', '/unknown');
assert.equal(formAction(lost), "'none'");
assert.equal(lost.status, 404);
assert.ok(lost.size > 1000 && lost.headers['content-security-policy'], 'the page 404 is not ours');
for (const path of ['/.env', '/404.html', '/../etc/passwd', '/pages.map']) assert.ok([400, 404].includes((await get('transportlive.be', path)).status), path);
for (const [path, type] of [['/robots.txt', 'text/plain'], ['/.well-known/security.txt', 'text/plain; charset=utf-8'], ['/llms.txt', 'text/plain'], ['/sitemap.xml', 'xml'], ['/favicon.png', 'image/png']]) {
  const answer = await get('transportlive.be', path);
  assert.equal(answer.status, 200, path);
  assert.ok(answer.headers['content-type'].includes(type), path);
}
const home = readFileSync(join(ROOT, 'dist', 'public', 'index.html'), 'utf8');
for (const address of new Set([...home.matchAll(/"(\/assets\/[^"]+)"/g)].map((match) => match[1]))) {
  const answer = await get('transportlive.be', address);
  assert.equal(answer.status, 200, address);
  assert.match(answer.headers['cache-control'], /immutable/);
}
console.log(`server: ${count} addresses, names and headers are right`);
