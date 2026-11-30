import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseCast, parseNumber, parsePieces, parseProduction, parseTime, parseVideo, formatTime, loadContent, formatProblem } from '../lib/parse.mjs';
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
@span c-s 1..2 Sway.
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
@after c-exit Leave.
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
  assert.equal(n.comments.get('c-exit').tr.el, 'Έξοδος.');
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
  const good = 'label: P\nyoutube: abcdefghijk\n\n== a1-10-prova\nyoutube: ABCDEFGHIJK\nstart 0:05\nc-s https://youtu.be/ABCDEFGHIJK?t=9 a label\n';
  const errors = [];
  const p = parseProduction(good, 'p.txt', numbers, errors);
  assert.deepEqual(errors, []);
  assert.deepEqual(p.sections.get('a1-10-prova').entries.get('c-s'), { seconds: 9, label: 'a label' });
  parseProduction('label: P\nyoutube: TODO\n\n== a1-99-no\n== a1-10-prova\n9 0:01\n1 x\n2 1\n2 2\n', 'p.txt', numbers, errors);
  assert.deepEqual(errors.map((e) => e.line), [4, 6, 7, 9]);
});

test('hidden is yes or no; embed is still accepted', () => {
  const parse = (header, errors = []) => parseProduction(`label: P\nyoutube: abcdefghijk\n${header}`, 'p.txt', new Map(), errors);
  assert.equal(parse('').hidden, false);
  assert.equal(parse('hidden: no\n').hidden, false);
  assert.equal(parse('hidden: yes\n').hidden, true);
  const errors = [];
  parse('embed: yes\n', errors);
  parse('embed: no\n', errors);
  assert.deepEqual(errors, []);
  parse('hidden: maybe\nembed: maybe\n', errors);
  assert.equal(errors.length, 2);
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

const onePiece = (n, errors = []) =>
  parsePieces(`== 1 Prova\n${n.key}\n`, 'pieces.txt', new Map([[n.key, n]]), errors);

test('pieces split a number at a line and must cover everything once', () => {
  const { n } = number(sample.replace('2| due', '@after c-mid Mid.\n@span c-two 2..2 Two.\n[A]\n2| due'));
  const numbers = new Map([[n.key, n]]);
  const parse = (text) => {
    const errors = [];
    return { pieces: parsePieces(text, 'pieces.txt', numbers, errors), errors: errors.map((e) => e.message) };
  };
  const split = '== 1 One\na1-10-prova ..1\n== 2 Two\na1-10-prova 2.. lead-in\n';
  const { pieces, errors } = parse(split);
  // The span over 1..2 now crosses the boundary.
  assert.deepEqual(errors, ['@span c-s crosses a piece boundary; use one in each piece']);
  const ids = (p) => p.parts[0].items.flatMap((i) => i.id ?? []);
  assert.deepEqual(ids(pieces[0]), ['c-s', '1']);
  assert.deepEqual(ids(pieces[1]), ['c-mid', 'c-two', '2', 'c-exit']);
  assert.equal(pieces[1].label, 'No.2 Two');
  assert.equal(pieces[1].parts[0].leadIn, true);
  assert.deepEqual(pieces[1].parts[0].chorus, n.chorus);
  for (const bad of ['== 1 One\n', '== 1 One\na1-10-prova ..1\n', '== 1 One\na1-10-prova 2..\n',
    '== 1 One\na1-10-prova\na1-10-prova\n', '== 2 One\na1-10-prova ..1\n== 1 Two\na1-10-prova 2..\n',
    '== 1 One\na1-10-prova ..9\n', 'a1-10-prova\n']) {
    assert.notDeepEqual(parse(bad).errors.filter((m) => !m.startsWith('@span')), [], bad);
  }
});

test('renders escaped HTML with span rails', () => {
  const { n } = number(sample);
  const files = renderSite({ site: { title: 'T' }, cast, pieces: onePiece(n), productions: [] }, root);
  const html = files.get('n/no-1.html');
  assert.ok(html.includes('&lt;uno&gt;'));
  assert.ok(!html.includes('<uno>'));
  assert.ok(html.includes('class="rail c0"'));
});

test('a transition shows only where it is written, once', () => {
  const numbers = new Map(['a', 'b', 'c'].map((name, i) => {
    const text = `title: ${name}\nact: 1\nchorus: onstage\n\n@before in-${name} In.\n[A]\n1| x\n@after out-${name} Out.\n`;
    const { n } = number(text, `a1-${i + 1}0-${name}.txt`);
    return [n.key, n];
  }));
  const errors = [];
  const pieces = parsePieces('== 1 One\na1-10-a\n== 2 Two\na1-20-b\na1-30-c\n', 'pieces.txt', numbers, errors);
  assert.deepEqual(errors, []);
  const productions = [parseProduction(
    'label: P\nyoutube: abcdefghijk\n\n== a1-10-a\n1 0:01\n== a1-20-b\n1 0:02\n', 'p.txt', numbers, errors)];
  const files = renderSite({ site: { title: 'T' }, cast, pieces, productions }, root);
  const shown = (page) => [...files.get(page).matchAll(/class="comment k-(?:before|after)" id="([^"]+)"/g)].map((m) => m[1]);
  assert.deepEqual(shown('n/no-1.html'), ['a1-10-a--in-a', 'a1-10-a--out-a']);
  assert.deepEqual(shown('n/no-2.html'),
    ['a1-20-b--in-b', 'a1-20-b--out-b', 'a1-30-c--in-c', 'a1-30-c--out-c']);
  // A page shows nothing of its neighbours.
  assert.ok(!files.get('n/no-2.html').includes('a1-10-a'));
});

test('moments link to YouTube for the visible productions that have a time', () => {
  const text = 'title: T\nact: 1\nchorus: onstage\n\n@before c-in In.\n[A]\n1| x\n2| y\n';
  const { n } = number(text);
  const numbers = new Map([[n.key, n]]);
  const errors = [];
  const production = (key, header, body) => parseProduction(
    `label: ${key} "q"\nyoutube: abcdefghijk\n${header}\n== a1-10-prova\n${body}`, `${key}.txt`, numbers, errors);
  const productions = [
    production('first', 'embed: no\n', 'start 0:01\nc-in 0:02\n1 0:03 toast\n'),
    production('second', '', 'youtube: ABCDEFGHIJK\n1 0:04\n'),
    production('secret', 'hidden: yes\n', '1 0:05\n2 0:06\n'),
    production('todo', '', 'youtube: TODO\n2 0:07\n'),
  ];
  assert.deepEqual(errors, []);
  const files = renderSite({ site: { title: 'T' }, cast, pieces: onePiece(n), productions }, root);
  const html = files.get('n/no-1.html');
  const links = [...html.matchAll(/<a class="play" href="([^"]+)"/g)].map((m) => m[1].replaceAll('&amp;', '&'));
  const url = (id, t) => `https://www.youtube.com/watch?v=${id}&t=${t}s`;
  // Page order: transition, number start, lines. Line 2 has no visible link.
  assert.deepEqual(links, [url('abcdefghijk', 2), url('abcdefghijk', 1), url('abcdefghijk', 3), url('ABCDEFGHIJK', 4)]);
  assert.ok(html.includes('title="first &quot;q&quot; — toast"'));
  assert.ok([...files.values()].every((file) => !file.includes('secret')));
  assert.doesNotMatch(html, /<iframe|<details|<select id="production"|id="data"|▶/);
});

test('only sung lines carry both languages; other text has one version per language', () => {
  const translatedCast = parseCast('A | Anna | solo\n   el: Άννα\nCORO | Coro | chorus | all\n', 'cast.txt', []);
  const { n } = number(sample);
  const html = renderSite({ site: { title: 'T' }, cast: translatedCast, pieces: onePiece(n), productions: [] }, root)
    .get('n/no-1.html');
  assert.ok(html.includes('<div class="it">due</div><div class="tr t-en" lang="en">two</div>'));
  assert.ok(html.includes(
    '<div class="direction"><span class="l-en" lang="en">(rises)</span><span class="l-el" lang="el">(σηκώνεται)</span></div>'));
  assert.ok(!html.includes('si alza'));
  // No "en:" for the comment, so English shows the base text.
  assert.ok(html.includes('<span class="l-en" lang="">Leave.</span><span class="l-el" lang="el">Έξοδος.</span>'));
  // No translation at all: one version.
  assert.ok(html.includes('<div class="c-main"><span lang="">Sway.</span></div>'));
  assert.ok(html.includes('<span class="l-en" lang="it">Anna</span><span class="l-el" lang="el">Άννα</span>'));
  assert.ok(html.includes('id="hide-directions"'));
});

test('the language switch offers only the languages; a saved "off" gives the last chosen one', () => {
  const { n } = number(sample);
  const html = renderSite({ site: { title: 'T' }, cast, pieces: onePiece(n), productions: [] }, root).get('n/no-1.html');
  assert.deepEqual([...html.matchAll(/data-set-lang="(\w+)"/g)].map((m) => m[1]), ['en', 'el']);
  const script = html.match(/<script>(.*?)<\/script>/)[1];
  for (const [lang, applied] of [['el', 'el'], ['en', 'en'], [null, 'en']]) {
    const dataset = { lang: 'en' };
    const saved = { lang, tr: 'off' };
    new Function('document', 'localStorage', script)({ documentElement: { dataset } }, { getItem: (key) => saved[key] ?? null });
    assert.deepEqual(dataset, { lang: applied });
  }
});

test('chorus states are accepted but never shown', () => {
  const { n, errors } = number(sample);
  assert.deepEqual(errors, []);
  const files = renderSite({ site: { title: 'T' }, cast, pieces: onePiece(n), productions: [] }, root);
  for (const [name, text] of files) {
    assert.doesNotMatch(text, /state-change|class="state |class="badges"|s-onstage|On stage|Not involved/, name);
  }
});

test('every page has the theme menu and applies the saved theme before painting', () => {
  const { n } = number(sample);
  const files = renderSite({ site: { title: 'T' }, cast, pieces: onePiece(n), productions: [] }, root);
  for (const name of ['index.html', 'n/no-1.html']) {
    const html = files.get(name);
    assert.ok(html.includes('data-theme="auto"'), name);
    assert.deepEqual([...html.matchAll(/<option value="(auto|light|dark)"/g)].map((m) => m[1]), ['auto', 'light', 'dark']);
    const script = html.match(/<script>(.*?)<\/script>/)[1];
    assert.ok(html.indexOf(script) < html.indexOf('<body>'));
    for (const [saved, applied] of [['dark', 'dark'], ['light', 'light'], ['auto', 'auto'], ['junk', 'auto'], [null, 'auto']]) {
      const dataset = { theme: 'auto' };
      new Function('document', 'localStorage', script)(
        { documentElement: { dataset } }, { getItem: (key) => (key === 'theme' ? saved : null) });
      assert.equal(dataset.theme, applied, String(saved));
    }
  }
});

test('the chosen dark theme uses the same colours as the system one', () => {
  const css = fs.readFileSync(path.join(root, 'assets/style.css'), 'utf8');
  const tokens = (selector) => css.split(`${selector} {`)[1].split('}')[0].match(/--[\w-]+: [^;]+/g);
  const system = tokens(':root:not([data-theme="light"])');
  assert.ok(system.length > 0);
  assert.deepEqual(tokens(':root[data-theme="dark"]'), system);
});

test('cast translations must follow an entry', () => {
  const errors = [];
  parseCast('   el: x\nA | Anna | solo\n   el: a\n   el: b\n', 'cast.txt', errors);
  assert.deepEqual(errors.map((e) => e.line), [1, 4]);
});

// Missing translations are left to `build.mjs --strict`, so a half-edited file still publishes.
test('the content directory is valid', () => {
  const { errors } = loadContent(root);
  assert.deepEqual(errors.map(formatProblem), []);
});
