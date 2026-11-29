// Runs the editing helper against a temporary copy of the project.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

test('editing helper previews, stamps and rejects foreign requests', async (t) => {
  const copy = fs.mkdtempSync(path.join(os.tmpdir(), 'traviata-'));
  t.after(() => fs.rmSync(copy, { recursive: true, force: true }));
  for (const dir of ['content', 'tools', 'assets']) fs.cpSync(path.join(root, dir), path.join(copy, dir), { recursive: true });

  // Its own production, so the shipped ones can be replaced or stamped freely.
  const file = path.join(copy, 'content/productions/test-fixture.txt');
  const original = 'label: Test\nyoutube: TODO\n\n== a1-20-libiamo\n';
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, original);

  const server = spawn(process.execPath, [path.join(copy, 'tools/edit.mjs')], { env: { ...process.env, PORT: '0' } });
  t.after(() => server.kill());
  const port = await new Promise((resolve, reject) => {
    server.stdout.once('data', (d) => resolve(Number(String(d).match(/:(\d+)\//)[1])));
    server.once('exit', (code) => reject(new Error(`server exited with ${code}`)));
  });
  const origin = `http://127.0.0.1:${port}`;

  const request = (url, { method = 'GET', headers = {}, body } = {}) =>
    new Promise((resolve, reject) => {
      const req = http.request({ host: '127.0.0.1', port, path: url, method, headers }, (res) => {
        let text = '';
        res.setEncoding('utf8');
        res.on('data', (c) => { text += c; });
        res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, text }));
      });
      req.on('error', reject);
      req.end(body);
    });
  const stamp = (value, headers = {}) =>
    request('/api/stamp', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: origin, ...headers },
      body: JSON.stringify({ production: 'test-fixture', number: 'a1-20-libiamo', ref: '1', time: 62, ...value }),
    });

  for (const url of ['/', '/n/no-3.html', '/style.css', '/app.js', '/stamp', '/api/data']) {
    assert.equal((await request(url)).status, 200, url);
  }
  const script = await request('/stamp.js');
  assert.doesNotThrow(() => new Function(script.text));
  assert.equal((await request('/', { headers: { Host: 'evil.example' } })).status, 403);

  const manifest = JSON.parse(fs.readFileSync(path.join(copy, 'tools/chrome-extension/manifest.json'), 'utf8'));
  const id = createHash('sha256').update(Buffer.from(manifest.key, 'base64')).digest('hex').slice(0, 32)
    .replace(/./g, (h) => String.fromCharCode(97 + parseInt(h, 16)));
  const extension = `chrome-extension://${id}`;

  for (const foreign of ['http://evil.example', 'https://www.youtube.com', `chrome-extension://${'a'.repeat(32)}`, 'null']) {
    assert.equal((await stamp({}, { Origin: foreign })).status, 403, foreign);
  }
  assert.equal((await stamp({}, { Origin: extension, Host: 'evil.example' })).status, 403);
  assert.equal((await stamp({}, { Origin: extension, 'Content-Type': 'text/plain' })).status, 415);
  const noOrigin = await request('/api/stamp', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
  assert.equal(noOrigin.status, 403);
  const data = await request('/api/data', { headers: { Origin: 'http://evil.example' } });
  assert.equal(data.headers['access-control-allow-origin'], undefined);
  const rows = JSON.parse(data.text).pieces.find((p) => p.key === 'no-3').rows;
  const first = rows.find((r) => r.ref === '1');
  assert.equal(first.number, 'a1-20-libiamo');
  assert.equal(first.en, 'Let us drink from the joyful cups');
  assert.equal((await stamp({}, { 'Content-Type': 'text/plain' })).status, 415);
  assert.equal((await stamp({ production: '../site' })).status, 400);
  assert.equal((await stamp({ ref: 'nope' })).status, 400);
  assert.equal((await stamp({ time: -1 })).status, 400);
  assert.equal(fs.readFileSync(file, 'utf8'), original);

  assert.equal((await stamp({})).status, 200);
  assert.equal(fs.readFileSync(file, 'utf8'), original.replace('== a1-20-libiamo\n', '== a1-20-libiamo\n1        1:02\n'));
  assert.equal((await stamp({ time: null })).status, 200);
  assert.equal(fs.readFileSync(file, 'utf8'), original);

  assert.equal((await stamp({}, { Origin: extension })).status, 200);
  assert.match(fs.readFileSync(file, 'utf8'), /^1 +1:02$/m);

  fs.appendFileSync(path.join(copy, 'content/numbers/a1-20-libiamo.txt'), 'garbage\n');
  const broken = await request('/');
  assert.equal(broken.status, 500);
  assert.match(broken.text, /a1-20-libiamo\.txt:\d+: unrecognised line/);
});
