import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseCast, parseNumber, parseProduction, parseTime, parseVideo, formatTime, loadContent, formatProblem } from '../lib/parse.mjs';
import { renderSite } from '../lib/render.mjs';
import { setEntry } from '../lib/stamp-write.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const cast = parseCast('A | Anna | solo\nCORO | Coro | chorus | all\n', 'cast.txt', []);

const sample = `title: Prova
title.en: Test
title.el: Δοκιμή
act: 1
chorus: women=onstage men=waiting

% remark
@span ex-s 1..2 Sway.
[A + CORO]
1| <uno>
   en: one
   el: ένα
2| due
   en: two
   el: δύο
~ (si alza)
   en: (rises)
   el: (σηκώνεται)
@chorus absent
@after ex-exit Leave.
   el: Έξοδος.
`;

function number(text, name = 'a1-10-prova.txt') {
  const errors = [];
  const warnings = [];
  return { n: parseNumber(text, name, cast, errors, warnings), errors, warnings };
}

test('parses a number file', () => {
  const { n, errors, warnings } = number(sample);
  assert.deepEqual(errors, []);
  assert.deepEqual(warnings, []);
  assert.deepEqual(n.chorus, { women: 'onstage', men: 'waiting' });
  assert.deepEqual([...n.lineIndex.keys()], ['1', '2']);
  assert.equal(n.comments.get('ex-exit').tr.el, 'Έξοδος.');
});

test('reports every error with file and line', () => {
  const { errors } = number(`title: X
act: 2
chorus: nowhere

1| no tag
[BOB]
@span s 2..1 backwards
2| two
2| again
what is this
en: not indented
@note start reserved
`);
  assert.deepEqual(errors.map((e) => e.line).sort((a, b) => a - b), [1, 1, 5, 6, 7, 9, 10, 11, 12]);
  assert.match(formatProblem(errors[0]), /^a1-10-prova\.txt:1: /);
});

test('missing translations are warnings', () => {
  const { errors, warnings } = number('title: X\nact: 1\nchorus: onstage\n\n[A]\n1| x\n   en:\n');
  assert.deepEqual(errors, []);
  assert.equal(warnings.length, 4);
});

test('times and videos', () => {
  assert.equal(parseTime('12:34').seconds, 754);
  assert.equal(parseTime('1:02:03').seconds, 3723);
  assert.equal(parseTime('754').seconds, 754);
  assert.deepEqual(parseTime('https://youtu.be/abcdefghijk?t=754'), { seconds: 754, videoId: 'abcdefghijk' });
  assert.equal(parseTime('https://www.youtube.com/watch?v=abcdefghijk&t=12m34s').seconds, 754);
  assert.equal(parseTime('1:75'), null);
  assert.equal(parseTime('soon'), null);
  assert.equal(formatTime(3723), '1:02:03');
  assert.equal(formatTime(754), '12:34');
  assert.equal(parseVideo('https://www.youtube.com/watch?v=abcdefghijk'), 'abcdefghijk');
  assert.equal(parseVideo('TODO'), 'TODO');
  assert.equal(parseVideo('short'), null);
});

test('parses productions and rejects bad entries', () => {
  const numbers = new Map([['a1-10-prova', number(sample).n]]);
  const good = 'label: P\nyoutube: abcdefghijk\n\n== a1-10-prova\nyoutube: ABCDEFGHIJK\nstart 0:05\nex-s https://youtu.be/ABCDEFGHIJK?t=9 a label\n';
  const errors = [];
  const p = parseProduction(good, 'p.txt', numbers, errors);
  assert.deepEqual(errors, []);
  assert.deepEqual(p.sections.get('a1-10-prova').entries.get('ex-s'), { seconds: 9, label: 'a label' });
  parseProduction('label: P\nyoutube: TODO\n\n== a1-99-no\n== a1-10-prova\n9 0:01\n1 x\n2 1\n2 2\n', 'p.txt', numbers, errors);
  assert.deepEqual(errors.map((e) => e.line), [4, 6, 7, 9]);
});

test('stamping changes only the entry line', () => {
  const file = '% top\r\nlabel: P\r\nyoutube: TODO\r\n\r\n== a1-10-prova\r\n1    0:01   keep me\r\n% tail\r\n\r\n== a1-20-b\r\n1 0:09';
  assert.equal(setEntry(file, 'a1-10-prova', '1', '0:42'), file.replace('0:01', '0:42'));
  assert.equal(setEntry(file, 'a1-10-prova', '1', null), file.replace('1    0:01   keep me\r\n', ''));
  assert.equal(setEntry(file, 'a1-10-prova', '2', '0:02'), file.replace('keep me\r\n', 'keep me\r\n2        0:02\r\n'));
  assert.equal(setEntry(file, 'a1-20-b', '2', '0:10'), `${file}\r\n2        0:10\r\n`);
  assert.equal(setEntry(file, 'a1-30-c', 'start', '0:03'), `${file}\r\n\r\n== a1-30-c\r\nstart    0:03\r\n`);
  assert.equal(setEntry(file, 'a1-30-c', '1', null), file);
});

test('renders escaped HTML with span rails', () => {
  const { n } = number(sample);
  const files = renderSite({ site: { title: 'T' }, cast, numbers: [n], productions: [] }, root);
  const html = files.get('n/a1-10-prova.html');
  assert.ok(html.includes('&lt;uno&gt;'));
  assert.ok(!html.includes('<uno>'));
  assert.ok(html.includes('class="rail c0"'));
  assert.ok(html.includes('EXAMPLE'));
});

// Missing translations are left to `build.mjs --strict`, so a half-edited file still publishes.
test('the content directory is valid', () => {
  const { errors } = loadContent(root);
  assert.deepEqual(errors.map(formatProblem), []);
});
