#!/usr/bin/env node
// Local-only editing helper: live preview and timecode stamping. Never deployed.
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadContent, parseProduction, formatProblem, formatTime, PRODUCTION_KEY } from './lib/parse.mjs';
import { renderSite, escapeHtml } from './lib/render.mjs';
import { setEntry } from './lib/stamp-write.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const port = Number(process.env.PORT || 8137);
// tools/chrome-extension; its id is fixed by the "key" in its manifest.
const EXTENSION_ORIGIN = 'chrome-extension://ipfdgldkhhlkgjogjmcgelbhpocncccf';
const TYPES = { '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript', '.json': 'application/json' };

function send(res, status, type, body) {
  res.writeHead(status, { 'Content-Type': `${type}; charset=utf-8`, 'Cache-Control': 'no-store' });
  res.end(body);
}
const sendJson = (res, status, value) => send(res, status, 'application/json', JSON.stringify(value));

const errorPage = (errors) => `<!doctype html><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1"><title>Build errors</title>
<body style="font:16px/1.5 system-ui;padding:16px"><h1>${errors.length} error(s) in content/</h1>
<p>Fix them and reload.</p>
<pre style="white-space:pre-wrap">${escapeHtml(errors.map(formatProblem).join('\n'))}</pre>`;

function stampData(content) {
  // "number" is the file a row's time is saved under; line ids repeat between files.
  const rows = ({ number: n, items, first }) => [
    ...(first ? [{ ref: 'start', kind: 'start', text: `Start: ${n.header.title}`, en: '' }] : []),
    ...items.flatMap((i) => {
      if (i.type === 'line') {
        const who = i.keys.map((k) => content.cast.get(k)?.name ?? k).join(' + ');
        return [{ ref: i.id, kind: 'line', text: `${who}: ${i.text}`, en: i.tr.en ?? '' }];
      }
      return i.type === 'comment' ? [{ ref: i.id, kind: i.kind, text: i.text, en: i.tr.en ?? '' }] : [];
    }),
  ].map((row) => ({ number: n.key, ...row }));
  return {
    pieces: content.pieces.map((p) => ({ key: p.key, label: p.label, rows: p.parts.flatMap(rows) })),
    productions: content.productions.map((p) => ({
      key: p.key,
      label: p.label,
      video: p.video,
      sections: Object.fromEntries(
        [...p.sections].map(([key, s]) => [key, {
          video: s.video,
          entries: Object.fromEntries(
            [...s.entries].map(([ref, e]) => [ref, { seconds: e.seconds, time: formatTime(e.seconds), label: e.label }]),
          ),
        }]),
      ),
    })),
  };
}

// Runs in the browser: its source is served as /stamp.js, so it must be self-contained.
function stampClient() {
  const $ = (id) => document.getElementById(id);
  let data = null;
  let player = null;
  let ready = false;
  let shownVideo = null;
  let selected = 0;

  const message = (text) => { $('message').textContent = text; };
  const production = () => data.productions.find((p) => p.key === $('production').value);
  const piece = () => data.pieces.find((p) => p.key === $('piece').value);
  const current = () => piece().rows[selected];
  const section = (row = current()) => production()?.sections[row.number];
  const video = (row) => section(row)?.video ?? production()?.video;
  const hasVideo = (row) => Boolean(video(row)) && video(row) !== 'TODO';

  function fill(select, items, label) {
    const previous = select.value || localStorage.getItem(`stamp-${select.id}`);
    select.replaceChildren(...items.map((i) => new Option(label(i), i.key)));
    if (items.some((i) => i.key === previous)) select.value = previous;
  }

  async function refresh() {
    const res = await fetch('/api/data', { cache: 'no-store' });
    const body = await res.json();
    if (!res.ok) {
      message(body.error);
      return;
    }
    data = body;
    fill($('production'), data.productions, (p) => p.label);
    fill($('piece'), data.pieces, (p) => p.label);
    if (!data.productions.length) {
      message('No production files in content/productions/.');
      return;
    }
    render();
    showVideo();
  }

  function render() {
    selected = Math.min(selected, piece().rows.length - 1);
    $('rows').replaceChildren(...piece().rows.map((row, index) => {
      const li = document.createElement('li');
      li.className = index === selected ? 'selected' : '';
      li.addEventListener('click', () => select(index));
      const text = document.createElement('span');
      text.className = 'text';
      const entry = section(row)?.entries[row.ref];
      text.textContent = `${row.kind === 'line' ? row.ref : `${row.kind} ${row.ref}`}  ${row.text}`
        + (entry?.label ? `  [${entry.label}]` : '');
      const button = (label, action, disabled) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.textContent = label;
        b.disabled = disabled;
        b.addEventListener('click', (event) => {
          event.stopPropagation();
          b.blur();
          action();
        });
        return b;
      };
      li.append(
        text,
        button(entry ? entry.time : '—', () => { select(index); player.seekTo(entry.seconds, true); }, !entry || !hasVideo(row)),
        button('set', () => {
          const switching = ready && shownVideo !== video(row);
          select(index);
          // The time of the video that was showing must not be saved for another one.
          if (switching) message('Switched to the video of this part — find the moment, then press set.');
          else stamp(row);
        }, !hasVideo(row)),
        button('clear', () => { select(index); write(row, null); }, !entry),
      );
      return li;
    }));
  }

  function select(index) {
    selected = Math.max(0, Math.min(index, piece().rows.length - 1));
    [...$('rows').children].forEach((li, i) => li.classList.toggle('selected', i === selected));
    $('rows').children[selected].scrollIntoView({ block: 'nearest' });
    showVideo(); // files of one piece may use different videos
  }

  function showVideo() {
    if (!data?.productions.length) return;
    $('no-video').hidden = hasVideo();
    $('frame').hidden = !hasVideo();
    if (!hasVideo()) {
      if (ready) player.stopVideo();
      shownVideo = null;
      return;
    }
    if (ready && shownVideo !== video()) {
      shownVideo = video();
      const times = piece().rows.map((row) => section(row)?.entries[row.ref]).filter(Boolean);
      player.cueVideoById(shownVideo, times[0]?.seconds ?? 0);
    }
  }

  async function write(row, time) {
    const res = await fetch('/api/stamp', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ production: production().key, number: row.number, ref: row.ref, time }),
    });
    const body = await res.json();
    await refresh();
    message(res.ok ? `${row.ref}: ${time === null ? 'cleared' : `set to ${body.time}`}` : body.error);
    return res.ok;
  }

  function stamp(row) {
    if (!ready || !hasVideo() || shownVideo !== video()) {
      message('The video is not ready.');
      return Promise.resolve(false);
    }
    return write(row, Math.floor(player.getCurrentTime()));
  }

  document.addEventListener('keydown', async (event) => {
    if (!data?.productions.length || event.metaKey || event.ctrlKey || event.altKey) return;
    if (event.target.tagName === 'SELECT') return;
    const actions = {
      ' ': () => ready && (player.getPlayerState() === 1 ? player.pauseVideo() : player.playVideo()),
      ArrowLeft: () => ready && player.seekTo(Math.max(0, player.getCurrentTime() - 5), true),
      ArrowRight: () => ready && player.seekTo(player.getCurrentTime() + 5, true),
      ArrowUp: () => select(selected - 1),
      ArrowDown: () => select(selected + 1),
      Enter: async () => {
        const index = selected;
        if (await stamp(piece().rows[index])) select(index + 1);
      },
    };
    if (!(event.key in actions)) return;
    event.preventDefault();
    if (event.key === 'Enter' && event.repeat) return;
    await actions[event.key]();
  });

  for (const id of ['production', 'piece']) {
    $(id).addEventListener('change', () => {
      localStorage.setItem(`stamp-${id}`, $(id).value);
      $(id).blur();
      selected = 0;
      message('');
      render();
      showVideo();
    });
  }
  // Pick up edits made in a text editor in the meantime.
  window.addEventListener('focus', () => refresh());

  window.onYouTubeIframeAPIReady = () => {
    player = new YT.Player('player', {
      width: '100%',
      height: '100%',
      playerVars: { playsinline: 1, origin: location.origin },
      events: { onReady: () => { ready = true; showVideo(); } },
    });
  };
  const api = document.createElement('script');
  api.src = 'https://www.youtube.com/iframe_api';
  api.onerror = () => message('Could not load the YouTube player (offline?).');
  document.head.append(api);
  refresh();
}

const STAMP_PAGE = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="referrer" content="strict-origin-when-cross-origin">
<title>Stamp timecodes</title>
<style>
  * { box-sizing: border-box; }
  [hidden] { display: none !important; }
  body { margin: 0; font: 15px/1.4 system-ui, sans-serif; height: 100vh; display: flex; flex-direction: column; }
  header { display: flex; flex-wrap: wrap; gap: 10px; padding: 8px 10px; border-bottom: 1px solid #ccc; align-items: center; }
  select { max-width: 100%; font: inherit; }
  #message { color: #8b1e2d; font-weight: 600; white-space: pre-wrap; }
  main { flex: 1; min-height: 0; display: flex; }
  .video { flex: 1; padding: 10px; }
  .box { aspect-ratio: 16 / 9; }
  #frame, #frame iframe { width: 100%; height: 100%; }
  #no-video { border: 2px dashed #999; padding: 20px; }
  ol { flex: 1; overflow: auto; list-style: none; margin: 0; padding: 0; }
  li { display: flex; gap: 6px; align-items: center; padding: 5px 8px; border-bottom: 1px solid #eee; cursor: pointer; }
  li.selected { background: #fff0b8; }
  li .text { flex: 1; min-width: 0; }
  li button { font: inherit; min-width: 4.5em; }
  @media (max-width: 800px) { main { flex-direction: column; } .video { flex: none; } }
</style>
</head>
<body>
<header>
  <a href="/">Preview</a>
  <label>Production <select id="production"></select></label>
  <label>Piece <select id="piece"></select></label>
  <span id="message" role="status"></span>
</header>
<main>
  <div class="video">
    <div class="box">
      <div id="frame"><div id="player"></div></div>
      <div id="no-video" hidden>No video for this production / piece. Put a YouTube id in the
      <code>youtube:</code> line of the file in <code>content/productions/</code>, then come back here.</div>
    </div>
    <p>Space play/pause · ← → 5 s · ↑ ↓ choose row · Enter stamp and go to next.<br>
    Keys work when the video itself is not focused: click a row first.</p>
  </div>
  <ol id="rows"></ol>
</main>
<script src="/stamp.js"></script>
</body>
</html>
`;

function writeStamp({ production, number, ref, time }) {
  const content = loadContent(root);
  if (content.errors.length) throw new Error(content.errors.map(formatProblem).join('\n'));
  // The key must name an existing production, so no other path can be written.
  if (!PRODUCTION_KEY.test(production) || !content.productions.some((p) => p.key === production)) {
    throw new Error('unknown production');
  }
  const n = content.numbers.find((x) => x.key === number);
  if (!n) throw new Error('unknown number');
  if (ref !== 'start' && !n.lineIndex.has(ref) && !n.comments.has(ref)) throw new Error('unknown ref');
  if (time !== null && !(Number.isSafeInteger(time) && time >= 0)) throw new Error('bad time');

  const rel = `content/productions/${production}.txt`;
  const file = path.join(root, rel);
  const before = fs.readFileSync(file, 'utf8');
  const after = setEntry(before, number, ref, time === null ? null : formatTime(time));
  if (after === before) return;
  const errors = [];
  parseProduction(after, rel, new Map(content.numbers.map((x) => [x.key, x])), errors);
  if (errors.length) throw new Error(errors.map(formatProblem).join('\n'));
  // Write through a hidden temporary file so a crash cannot leave a half-written file.
  const temp = path.join(path.dirname(file), `.${production}.tmp`);
  fs.writeFileSync(temp, after, { mode: fs.statSync(file).mode });
  fs.renameSync(temp, file);
}

function preview(res, pathname) {
  const content = loadContent(root);
  if (content.errors.length) return send(res, 500, 'text/html', errorPage(content.errors));
  const name = pathname.endsWith('/') ? `${pathname.slice(1)}index.html` : pathname.slice(1);
  const files = renderSite(content, root);
  if (!files.has(name)) return send(res, 404, 'text/plain', 'not found');
  return send(res, 200, TYPES[path.extname(name)] ?? 'text/plain', files.get(name));
}

const server = http.createServer((req, res) => {
  const hosts = [`127.0.0.1:${server.address().port}`, `localhost:${server.address().port}`];
  const { host } = req.headers;
  if (!hosts.includes(host)) return send(res, 403, 'text/plain', 'forbidden host');
  try {
    const { pathname } = new URL(req.url, `http://${host}`);
    if (req.method === 'POST' && pathname === '/api/stamp') {
      if (![`http://${host}`, EXTENSION_ORIGIN].includes(req.headers.origin)) {
        return sendJson(res, 403, { error: 'forbidden origin' });
      }
      if (req.headers['content-type']?.split(';')[0].trim() !== 'application/json') {
        return sendJson(res, 415, { error: 'content type must be application/json' });
      }
      let body = '';
      req.setEncoding('utf8');
      req.on('data', (chunk) => {
        body += chunk;
        if (body.length > 10000) req.destroy();
      });
      req.on('end', () => {
        try {
          const request = JSON.parse(body);
          writeStamp(request);
          sendJson(res, 200, { ok: true, time: request.time === null ? null : formatTime(request.time) });
        } catch (e) {
          sendJson(res, 400, { error: e.message });
        }
      });
      return undefined;
    }
    if (req.method !== 'GET') return send(res, 405, 'text/plain', 'method not allowed');
    if (pathname === '/stamp') return send(res, 200, 'text/html', STAMP_PAGE);
    if (pathname === '/stamp.js') return send(res, 200, 'text/javascript', `(${stampClient})();\n`);
    if (pathname === '/api/data') {
      const content = loadContent(root);
      if (content.errors.length) return sendJson(res, 500, { error: content.errors.map(formatProblem).join('\n') });
      return sendJson(res, 200, stampData(content));
    }
    return preview(res, pathname);
  } catch (e) {
    console.error(e);
    return send(res, 500, 'text/plain', e.message);
  }
});

server.listen(port, '127.0.0.1', () => {
  const url = `http://127.0.0.1:${server.address().port}`;
  console.log(`Preview:  ${url}/\nStamping: ${url}/stamp\nStop with Ctrl-C.`);
});
