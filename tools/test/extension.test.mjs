import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const read = (name) => fs.readFileSync(new URL(`../chrome-extension/${name}`, import.meta.url), 'utf8');
const sandbox = vm.createContext({ URL });
vm.runInContext(read('logic.js'), sandbox);
const { videoIdFromUrl, matches, knownVideos, resumeRow } = sandbox.TraviataStamp;
// Values made inside the vm context have their own prototypes.
const plain = (value) => JSON.parse(JSON.stringify(value));

test('extension files parse and the manifest names existing files', () => {
  const manifest = JSON.parse(read('manifest.json'));
  const scripts = [manifest.background.service_worker, ...manifest.content_scripts.flatMap((c) => c.js)];
  for (const name of scripts) assert.doesNotThrow(() => new vm.Script(read(name)), name);
  assert.deepEqual(manifest.host_permissions, ['http://127.0.0.1:8137/*']);
});

test('only watch pages have a video id', () => {
  assert.equal(videoIdFromUrl('https://www.youtube.com/watch?v=pefIN5jMOsg&t=30s'), 'pefIN5jMOsg');
  assert.equal(videoIdFromUrl('https://www.youtube.com/results?search_query=x&v=pefIN5jMOsg'), null);
});

test('matches productions, pieces and rows by video, honouring section overrides', () => {
  const row = (number) => ({ number, ref: '1' });
  const data = {
    pieces: [{ key: 'x', rows: [row('one'), row('two')] }, { key: 'y', rows: [row('two')] }],
    productions: [
      { key: 'p', video: 'AAAAAAAAAAA', sections: { two: { video: 'BBBBBBBBBBB' } } },
      { key: 'q', video: 'TODO', sections: {} },
    ],
  };
  const summary = (id) => plain(matches(data, id)
    .map((m) => [m.production.key, m.pieces.map((p) => `${p.key}:${p.rows.map((r) => r.number)}`)]));
  assert.deepEqual(summary('AAAAAAAAAAA'), [['p', ['x:one']]]);
  assert.deepEqual(summary('BBBBBBBBBBB'), [['p', ['x:two', 'y:two']]]);
  assert.deepEqual(summary('CCCCCCCCCCC'), []);
  assert.deepEqual(plain(knownVideos(data)), ['AAAAAAAAAAA', 'BBBBBBBBBBB']);
});

test('resumes after the last stamped row, telling files of a piece apart', () => {
  const rows = [['a', 'start'], ['a', '1'], ['b', 'start'], ['b', '1']].map(([number, ref]) => ({ number, ref }));
  const production = (sections) => ({ sections });
  assert.equal(resumeRow(rows, production({})), 0);
  assert.equal(resumeRow(rows, production({ a: { entries: { start: 1, 1: 1 } } })), 2);
  assert.equal(resumeRow(rows, production({ b: { entries: { 1: 1 } } })), 3);
});
