// The only parser of content/. Used by build.mjs and edit.mjs. Format: DESIGN.md sections 3-5.
import fs from 'node:fs';
import path from 'node:path';

export const NUMBER_KEY = /^a[1-3]-\d{2}-[a-z0-9-]+$/;
export const PRODUCTION_KEY = /^[A-Za-z0-9][A-Za-z0-9_-]*$/;
const LINE_ID = /^\d+[a-z]?$/;
const COMMENT_ID = /^[a-z][a-z0-9-]*$/;
const CAST_KEY = /^[A-Z0-9-]+$/;
const VIDEO_ID = /^[A-Za-z0-9_-]{11}$/;
const STATES = ['onstage', 'waiting', 'offstage', 'absent'];

function splitLines(text) {
  return text.replace(/^﻿/, '').split(/\r?\n/);
}

const isRemark = (line) => line.trimStart().startsWith('%');

function reporter(file, errors) {
  return (line, message) => errors.push({ file, line, message });
}

// Reads `key: value` lines up to the first blank line; returns the index of the next line.
function readHeader(lines, allowed, header, err, isEnd = () => false) {
  let i = 0;
  for (; i < lines.length; i++) {
    const text = lines[i].trim();
    if (text === '') return i + 1;
    if (isRemark(text)) continue;
    if (isEnd(text)) return i;
    const m = text.match(/^([A-Za-z][A-Za-z.]*)\s*:(.*)$/);
    if (!m) err(i + 1, `expected a "key: value" header line (a blank line ends the header), got "${text}"`);
    else if (!allowed.includes(m[1])) err(i + 1, `unknown header key "${m[1]}" (allowed: ${allowed.join(', ')})`);
    else if (m[1] in header) err(i + 1, `header key "${m[1]}" given twice`);
    else header[m[1]] = m[2].trim();
  }
  return i;
}

export function parseSite(text, file, errors) {
  const err = reporter(file, errors);
  const lines = splitLines(text);
  const header = {};
  for (let i = readHeader(lines, ['title', 'title.en', 'title.el', 'subtitle', 'subtitle.en', 'subtitle.el'], header, err); i < lines.length; i++) {
    const t = lines[i].trim();
    if (t && !isRemark(t)) err(i + 1, `unrecognised line "${t}"`);
  }
  if (!header.title) err(1, 'missing header key "title"');
  return header;
}

export function parseCast(text, file, errors) {
  const err = reporter(file, errors);
  const cast = new Map();
  let open = null; // entry that indented en:/el: lines attach to
  splitLines(text).forEach((raw, i) => {
    const t = raw.trim();
    if (!t || isRemark(t)) return;
    const tr = /^\s/.test(raw) ? t.match(/^(en|el)\s*:(.*)$/) : null;
    if (tr) {
      if (!open) err(i + 1, `"${tr[1]}:" does not follow a cast entry`);
      else if (tr[1] in open.tr) err(i + 1, `second "${tr[1]}:" for the same entry`);
      else open.tr[tr[1]] = tr[2].trim();
      return;
    }
    open = null;
    const [key, name, type, voices, ...rest] = t.split('|').map((s) => s.trim());
    const solo = type === 'solo' && voices === undefined;
    const chorus = type === 'chorus' && ['women', 'men', 'all'].includes(voices) && rest.length === 0;
    if (!CAST_KEY.test(key) || !name || !(solo || chorus)) {
      err(i + 1, 'expected "KEY | Name | solo" or "KEY | Name | chorus | women|men|all"');
    } else if (cast.has(key)) err(i + 1, `cast key "${key}" given twice`);
    else {
      open = { name, type, voices: voices ?? null, tr: {} };
      cast.set(key, open);
    }
  });
  return cast;
}

function parseState(text) {
  if (STATES.includes(text)) return { all: text };
  const parts = text.split(/\s+/);
  const state = {};
  for (const part of parts) {
    const [group, value] = part.split('=');
    if (!['women', 'men'].includes(group) || !STATES.includes(value) || group in state) return null;
    state[group] = value;
  }
  return parts.length === 2 ? state : null;
}

const STATE_HELP = `${STATES.join('|')}, or "women=<state> men=<state>"`;

// cast may be null, in which case speaker keys are not checked.
export function parseNumber(text, file, cast, errors, warnings) {
  const err = reporter(file, errors);
  const warn = reporter(file, warnings);
  const key = path.basename(file, '.txt');
  if (!NUMBER_KEY.test(key)) err(1, `file name "${key}" must look like a1-10-some-name`);

  const lines = splitLines(text);
  const header = {};
  const allowed = ['title', 'title.en', 'title.el', 'act', 'scene', 'scene.en', 'scene.el', 'chorus', 'source', 'summary.en', 'summary.el'];
  const start = readHeader(lines, allowed, header, err);

  for (const k of ['title', 'act', 'chorus']) if (!header[k]) err(1, `missing header key "${k}"`);
  const translated = header.scene ? ['title', 'scene'] : ['title'];
  for (const k of translated.flatMap((name) => [`${name}.en`, `${name}.el`])) if (!header[k]) warn(1, `missing translation "${k}"`);
  if (header.act && (!/^[1-3]$/.test(header.act) || !key.startsWith(`a${header.act}-`))) {
    err(1, `"act: ${header.act}" must be 1-3 and match the file name "${key}"`);
  }
  const chorus = header.chorus ? parseState(header.chorus) : null;
  if (header.chorus && !chorus) err(1, `bad chorus state "${header.chorus}" (use ${STATE_HELP})`);

  const items = [];
  const lineIndex = new Map(); // line id -> index in items
  const comments = new Map(); // comment id -> comment item
  let tag = null;
  let open = null; // item that indented en:/el: lines attach to

  const addComment = (kind, no, id, body, extra) => {
    const item = { type: 'comment', kind, id, text: body, tr: {}, line: no, ...extra };
    if (!COMMENT_ID.test(id)) err(no, `bad comment id "${id}" (lower-case letter first, then letters, digits, hyphens)`);
    else if (id === 'start') err(no, '"start" is reserved and cannot be a comment id');
    else if (comments.has(id)) err(no, `comment id "${id}" used twice`);
    else comments.set(id, item);
    items.push(item);
    open = item;
  };

  for (let i = start; i < lines.length; i++) {
    const raw = lines[i];
    const t = raw.trim();
    const no = i + 1;
    if (!t || isRemark(t)) continue;

    const tr = /^\s/.test(raw) ? t.match(/^(en|el)\s*:(.*)$/) : null;
    if (tr) {
      if (!open) err(no, `"${tr[1]}:" does not follow a sung line, stage direction or comment`);
      else if (tr[1] in open.tr) err(no, `second "${tr[1]}:" for the same item`);
      else open.tr[tr[1]] = tr[2].trim();
      continue;
    }

    open = null;
    let m;
    if (t.startsWith('[')) {
      m = t.match(/^\[([^\]]+)\]$/);
      if (!m) {
        err(no, `bad speaker tag "${t}" (use [KEY] or [KEY + KEY])`);
        continue;
      }
      const keys = m[1].split('+').map((s) => s.trim());
      for (const k of keys) {
        if (!CAST_KEY.test(k) || (cast && !cast.has(k))) err(no, `speaker "${k}" is not in cast.txt`);
      }
      tag = keys;
      items.push({ type: 'tag', keys, line: no });
    } else if (t.startsWith('~')) {
      const body = t.slice(1).trim();
      if (!body) err(no, 'empty stage direction');
      open = { type: 'direction', text: body, tr: {}, line: no };
      items.push(open);
    } else if (t.startsWith('@')) {
      const [, command, rest] = t.match(/^@(\S*)\s*(.*)$/);
      if (command === 'chorus') {
        const state = parseState(rest);
        if (!state) err(no, `bad chorus state "${rest}" (use ${STATE_HELP})`);
        else items.push({ type: 'chorus', state, line: no });
      } else if (['note', 'before', 'after'].includes(command)) {
        m = rest.match(/^(\S+)\s+(.+)$/);
        if (!m) err(no, `expected "@${command} <id> <text>"`);
        else addComment(command, no, m[1], m[2]);
      } else if (command === 'span') {
        m = rest.match(/^(\S+)\s+(\d+[a-z]?)\.\.(\d+[a-z]?)\s+(.+)$/);
        if (!m) err(no, 'expected "@span <id> <from>..<to> <text>"');
        else addComment('span', no, m[1], m[4], { from: m[2], to: m[3] });
      } else err(no, `unknown command "@${command}"`);
    } else if ((m = t.match(/^([^|\s]+)\s*\|(.*)$/))) {
      const [, id, body] = m;
      if (!LINE_ID.test(id)) err(no, `bad line id "${id}" (digits plus an optional letter)`);
      if (!body.trim()) err(no, `line ${id} has no Italian text`);
      if (!tag) err(no, `line ${id} has no [SPEAKER] tag above it`);
      open = { type: 'line', id, text: body.trim(), keys: tag ?? [], tr: {}, line: no };
      if (lineIndex.has(id)) err(no, `line id "${id}" used twice`);
      else lineIndex.set(id, items.length);
      items.push(open);
    } else err(no, `unrecognised line "${t}"`);
  }

  for (const item of items) {
    if (item.type === 'line' || item.type === 'direction') {
      for (const lang of ['en', 'el']) {
        if (!item.tr[lang]) {
          const what = item.type === 'line' ? `line ${item.id}` : 'stage direction';
          warn(item.line, `missing "${lang}:" translation for ${what}`);
        }
      }
    } else if (item.kind === 'span') {
      const from = lineIndex.get(item.from);
      const to = lineIndex.get(item.to);
      if (from === undefined) err(item.line, `@span ${item.id}: no line "${item.from}" in this file`);
      if (to === undefined) err(item.line, `@span ${item.id}: no line "${item.to}" in this file`);
      if (from > to) err(item.line, `@span ${item.id}: line "${item.from}" comes after "${item.to}"`);
    }
  }

  return { key, header, chorus, items, lineIndex, comments };
}

// Returns a video id, "TODO", or null when unrecognised.
export function parseVideo(value) {
  if (value === 'TODO' || VIDEO_ID.test(value)) return value;
  const url = parseUrl(value);
  return url?.id ?? null;
}

function parseUrl(value) {
  let url;
  try {
    url = new URL(value);
  } catch {
    return null;
  }
  const host = url.hostname.replace(/^(www|m|music)\./, '');
  let id = null;
  if (host === 'youtu.be') id = url.pathname.slice(1);
  else if (host === 'youtube.com' || host === 'youtube-nocookie.com') {
    id = url.pathname === '/watch'
      ? url.searchParams.get('v')
      : url.pathname.match(/^\/(?:embed|shorts|live)\/([^/]+)$/)?.[1];
  }
  if (!id || !VIDEO_ID.test(id)) return null;
  return { id, t: url.searchParams.get('t') ?? url.searchParams.get('start') };
}

// Returns { seconds, videoId? } or null.
export function parseTime(value) {
  if (/^\d+$/.test(value)) return { seconds: Number(value) };
  let m = value.match(/^(?:(\d+):([0-5]\d)|(\d+)):([0-5]\d)$/);
  if (m) {
    const [, h, mm, min, ss] = m;
    return { seconds: h === undefined ? Number(min) * 60 + Number(ss) : Number(h) * 3600 + Number(mm) * 60 + Number(ss) };
  }
  const url = parseUrl(value);
  if (!url?.t) return null;
  m = url.t.match(/^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s?)?$/);
  if (!m) return null;
  const [, h = 0, min = 0, s = 0] = m;
  return { seconds: Number(h) * 3600 + Number(min) * 60 + Number(s), videoId: url.id };
}

export function formatTime(seconds) {
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = String(seconds % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${s}` : `${m}:${s}`;
}

// The part of a number between the items at `from` and `to` (exclusive). A transition
// into the number goes with its first part, one out of it with its last part.
function slicePart(number, from, to, leadIn) {
  const first = from === 0;
  const last = to === number.items.length;
  const stray = (kind) => number.items.filter((i, at) => i.kind === kind && (at < from || at >= to));
  const items = [
    ...(last ? stray('after') : []),
    ...number.items.slice(from, to).filter((i) => !(i.kind === 'before' && !first) && !(i.kind === 'after' && !last)),
    ...(first ? stray('before') : []),
  ];
  const lineIndex = new Map(items.flatMap((i, at) => (i.type === 'line' ? [[i.id, at]] : [])));
  // The chorus state in force where the part begins.
  const chorus = number.items.slice(0, from).findLast((i) => i.type === 'chorus')?.state ?? number.chorus;
  return { number, items, lineIndex, chorus, first, last, leadIn };
}

// Where the item list is cut so that line `at` opens a part: the speaker tag, stage
// directions and spans leading into the line stay with it.
function cutBefore(number, at) {
  const line = number.items[at];
  const leadsIn = (i) => i.type === 'tag' || i.type === 'direction' || (i.kind === 'span' && i.from === line.id);
  while (at > 0 && leadsIn(number.items[at - 1])) at--;
  return at;
}

// The choir's pieces. Together they must hold every number, whole and in order.
export function parsePieces(text, file, numbers, errors) {
  const err = reporter(file, errors);
  const lines = splitLines(text);
  const list = [...numbers.values()];
  const pieces = [];
  let piece = null;
  let next = 0; // index in `list` of the number the next entry must name
  let at = 0; // where in that number it must begin
  for (let i = 0; i < lines.length; i++) {
    const t = lines[i].trim();
    const no = i + 1;
    if (!t || isRemark(t)) continue;
    let m;
    if (t.startsWith('==')) {
      m = t.match(/^==\s*(\d+)\s+(.+)$/);
      if (!m) {
        err(no, `expected "== <number> <title>", got "${t}"`);
        continue;
      }
      const n = Number(m[1]);
      if (piece && n <= piece.no) err(no, `piece ${n} must come after piece ${piece.no}`);
      piece = { key: `no-${n}`, no: n, label: `No.${n} ${m[2]}`, line: no, parts: [] };
      pieces.push(piece);
      continue;
    }
    m = t.match(/^(\S+?)(?:\s+(\d+[a-z]?)?\.\.(\d+[a-z]?)?)?(\s+lead-in)?$/);
    if (!m || !piece) {
      err(no, piece ? `expected "<number key> [<from>..<to>] [lead-in]", got "${t}"` : `"${t}" is above the first "== <number> <title>" line`);
      continue;
    }
    const [, key, from, to, leadIn] = m;
    const number = numbers.get(key);
    if (!number) {
      err(no, `unknown number "${key}"`);
      continue;
    }
    const bad = [from, to].find((id) => id && !number.lineIndex.has(id));
    if (bad) {
      err(no, `no line "${bad}" in ${key}`);
      continue;
    }
    const begin = from ? cutBefore(number, number.lineIndex.get(from)) : 0;
    let end = number.items.length;
    if (to) {
      const following = [...number.lineIndex.values()].find((x) => x > number.lineIndex.get(to));
      if (following !== undefined) end = cutBefore(number, following);
    }
    if (number !== list[next] || begin !== at) {
      const expected = list[next] ? `${list[next].key}${at ? ' from where it was left off' : ''}` : 'nothing more';
      err(no, `parts must cover every number once and in file order: expected ${expected}`);
    }
    if (end <= begin) err(no, `empty range in ${key}`);
    piece.parts.push(slicePart(number, begin, end, Boolean(leadIn)));
    const done = end === number.items.length;
    next = list.indexOf(number) + (done ? 1 : 0);
    at = done ? 0 : end;
  }
  for (const p of pieces) if (!p.parts.length) err(p.line, `piece ${p.no} lists no number`);
  if (next < list.length) err(lines.length, `${list[next].key} is not (completely) listed in any piece`);
  for (const part of pieces.flatMap((p) => p.parts)) {
    for (const s of part.items.filter((i) => i.kind === 'span')) {
      if (!part.lineIndex.has(s.from) || !part.lineIndex.has(s.to)) {
        errors.push({ file: `content/numbers/${part.number.key}.txt`, line: s.line, message: `@span ${s.id} crosses a piece boundary; use one in each piece` });
      }
    }
  }
  return pieces;
}

// numbers: Map key -> parsed number, used to check section keys and refs.
export function parseProduction(text, file, numbers, errors) {
  const err = reporter(file, errors);
  const key = path.basename(file, '.txt');
  if (!PRODUCTION_KEY.test(key)) err(1, `bad production file name "${key}"`);
  const lines = splitLines(text);
  const header = {};
  const start = readHeader(lines, ['label', 'label.en', 'label.el', 'youtube', 'hidden', 'embed', 'note', 'note.en', 'note.el', 'order'], header, err, (t) => t.startsWith('=='));
  for (const k of ['label', 'youtube']) if (!header[k]) err(1, `missing header key "${k}"`);
  const video = header.youtube ? parseVideo(header.youtube) : null;
  if (header.youtube && !video) err(1, `"youtube: ${header.youtube}" is not a video id, YouTube URL or TODO`);
  // "embed" no longer changes anything; it stays accepted so that old files keep building.
  for (const k of ['hidden', 'embed']) {
    if (header[k] !== undefined && !['yes', 'no'].includes(header[k])) err(1, `"${k}: ${header[k]}" must be yes or no`);
  }
  if (header.order !== undefined && !/^-?\d+$/.test(header.order)) err(1, `"order: ${header.order}" is not a number`);

  const sections = new Map();
  let section = null;
  for (let i = start; i < lines.length; i++) {
    const t = lines[i].trim();
    const no = i + 1;
    if (!t || isRemark(t)) continue;
    let m;
    if (t.startsWith('==')) {
      const name = t.slice(2).trim();
      section = { key: name, video: null, entries: new Map(), number: numbers.get(name) };
      if (!section.number) err(no, `unknown number "${name}"`);
      if (sections.has(name)) err(no, `section "== ${name}" appears twice`);
      else sections.set(name, section);
    } else if (!section) {
      err(no, `unrecognised line "${t}" (entries go below a "== <number key>" line)`);
    } else if ((m = t.match(/^youtube\s*:(.*)$/))) {
      if (section.video || section.entries.size) err(no, '"youtube:" must come directly below the "==" line');
      section.video = parseVideo(m[1].trim());
      if (!section.video) err(no, `"${t}" is not a video id, YouTube URL or TODO`);
    } else if ((m = t.match(/^(\S+)\s+(\S+)(?:\s+(.*))?$/))) {
      const [, ref, value, label = ''] = m;
      const n = section.number;
      if (n && ref !== 'start' && !n.lineIndex.has(ref) && !n.comments.has(ref)) {
        err(no, `"${ref}" is not "start", a line id or a comment id in ${section.key}`);
      }
      const time = parseTime(value);
      if (!time) err(no, `bad time "${value}" (use m:ss, h:mm:ss, seconds, or a youtu.be/ID?t= link)`);
      else if (time.videoId && time.videoId !== (section.video ?? video)) {
        err(no, `link is for video ${time.videoId}, but this section uses ${section.video ?? video}`);
      }
      if (section.entries.has(ref)) err(no, `"${ref}" has two times in this section`);
      else if (time) section.entries.set(ref, { seconds: time.seconds, label: label.trim() });
    } else err(no, `expected "<ref> <time> [label]", got "${t}"`);
  }

  return {
    key,
    label: header.label ?? key,
    labelTr: { en: header['label.en'], el: header['label.el'] },
    note: header.note ?? '',
    noteTr: { en: header['note.en'], el: header['note.el'] },
    order: header.order === undefined ? Infinity : Number(header.order),
    video,
    hidden: header.hidden === 'yes',
    sections,
  };
}

// Reads and validates the whole content directory. Never throws for content errors.
export function loadContent(root) {
  const errors = [];
  const warnings = [];
  const content = path.join(root, 'content');

  const read = (rel) => {
    try {
      return new TextDecoder('utf-8', { fatal: true }).decode(fs.readFileSync(path.join(content, rel)));
    } catch (e) {
      const message = e.code === 'ENOENT' ? 'file is missing' : `cannot read as UTF-8 (${e.message})`;
      errors.push({ file: `content/${rel}`, line: 1, message });
      return null;
    }
  };
  const list = (dir) => {
    let names = [];
    try {
      names = fs.readdirSync(path.join(content, dir)).filter((n) => !n.startsWith('.')).sort();
    } catch (e) {
      if (e.code !== 'ENOENT') throw e;
    }
    for (const n of names.filter((n) => !n.endsWith('.txt'))) {
      errors.push({ file: `content/${dir}/${n}`, line: 1, message: 'unexpected file (only .txt files belong here)' });
    }
    return names.filter((n) => n.endsWith('.txt')).map((n) => `${dir}/${n}`);
  };

  const siteText = read('site.txt');
  const site = siteText === null ? {} : parseSite(siteText, 'content/site.txt', errors);
  const castText = read('cast.txt');
  const cast = castText === null ? null : parseCast(castText, 'content/cast.txt', errors);

  const numbers = new Map();
  for (const rel of list('numbers')) {
    const text = read(rel);
    if (text === null) continue;
    const n = parseNumber(text, `content/${rel}`, cast, errors, warnings);
    numbers.set(n.key, n);
  }
  if (numbers.size === 0) errors.push({ file: 'content/numbers', line: 1, message: 'no number files found' });

  const piecesText = read('pieces.txt');
  // Checked only once the numbers parse, so one mistake is not reported twice.
  const pieces = piecesText === null || errors.length ? [] : parsePieces(piecesText, 'content/pieces.txt', numbers, errors);

  const productions = [];
  for (const rel of list('productions')) {
    const text = read(rel);
    if (text !== null) productions.push(parseProduction(text, `content/${rel}`, numbers, errors));
  }
  productions.sort((a, b) => (a.order === b.order ? a.key.localeCompare(b.key) : a.order < b.order ? -1 : 1));

  return { site, cast: cast ?? new Map(), numbers: [...numbers.values()], pieces, productions, errors, warnings };
}

export const formatProblem = (p) => `${p.file}:${p.line}: ${p.message}`;
