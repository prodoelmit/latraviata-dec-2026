// HTML generation. renderSite() returns every output file in memory.
import fs from 'node:fs';
import path from 'node:path';

// Interface texts as [English, Greek].
const ACTS = {
  1: ['Act One', 'Πράξη πρώτη'],
  2: ['Act Two', 'Πράξη δεύτερη'],
  3: ['Act Three', 'Πράξη τρίτη'],
};
const TRANSITION = ['Transition', 'Μετάβαση'];
const KIND_LABEL = {
  note: ['Note', 'Σημείωση'],
  span: ['Meanwhile', 'Στο μεταξύ'],
  before: TRANSITION,
  after: TRANSITION,
};
const UI = {
  contents: ['Contents', 'Περιεχόμενα'],
  previous: ['← Previous', '← Προηγούμενο'],
  next: ['Next →', 'Επόμενο →'],
  lines: ['lines', 'στίχοι'],
  spanEnd: ['▲ end of “Meanwhile”, lines', '▲ τέλος του «Στο μεταξύ», στίχοι'],
  chorus: ['chorus', 'χορωδία'],
  leadIn: ['Lead-in to', 'Εισαγωγή στο'],
  openMoment: ['Open this moment on YouTube', 'Άνοιγμα αυτής της στιγμής στο YouTube'],
  translation: ['Translation', 'Μετάφραση'],
  theme: ['Theme', 'Θέμα'],
  themeAuto: ['Auto (system)', 'Αυτόματο (σύστημα)'],
  themeLight: ['Light', 'Φωτεινό'],
  themeDark: ['Dark', 'Σκούρο'],
  hideDirections: ['Hide stage directions', 'Απόκρυψη σκηνικών οδηγιών'],
  source: ['Italian text:', 'Ιταλικό κείμενο:'],
};
const LANGS = ['en', 'el'];
const RAIL_COLOURS = 4;

export const escapeHtml = (s) =>
  String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const esc = escapeHtml;

// Translation of a sung line; the Italian stays above it.
const translations = (tr) =>
  LANGS.filter((l) => tr[l]).map((l) => `<div class="tr t-${l}" lang="${l}">${esc(tr[l])}</div>`).join('');

// The [en, el] variants of a text that is not sung, falling back to the base text.
const pick = (tr, base) => LANGS.map((l) => tr[l] || base);

// Text that is not sung: only the variant in the chosen language is visible (see style.css).
function localised(tr, base = '', baseLang = '') {
  const [en, el] = LANGS.map((l) => ({ text: tr[l] || base, lang: tr[l] ? l : baseLang }));
  const span = (v, cls = '') => `<span${cls} lang="${v.lang}">${esc(v.text)}</span>`;
  return en.text === el.text ? span(en) : span(en, ' class="l-en"') + span(el, ' class="l-el"');
}
const ui = ([en, el]) => localised({ en, el });

// Where markup is not allowed (attributes, <title>, <option>), app.js swaps the text.
const textData = ([en, el]) => ` data-text-en="${esc(en)}" data-text-el="${esc(el)}"`;
const ariaLabel = ([en, el]) => ` aria-label="${esc(en)}" data-label-en="${esc(en)}" data-label-el="${esc(el)}"`;

const headerTr = (header, name) => ({ en: header[`${name}.en`], el: header[`${name}.el`] });
const headerText = (header, name) => localised(headerTr(header, name), header[name], 'it');
const plainHeader = (header, name) => pick(headerTr(header, name), header[name]);

function page({ title, root, body }) {
  return `<!doctype html>
<html lang="it" data-lang="en" data-directions="show" data-theme="auto">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title${textData(title)}>${esc(title[0])}</title>
<link rel="stylesheet" href="${root}style.css">
<script>try{var d=document.documentElement.dataset,s=localStorage,l=s.getItem('lang');if(l==='en'||l==='el')d.lang=l;if(s.getItem('directions')==='hide')d.directions='hide';var t=s.getItem('theme');if(t==='light'||t==='dark')d.theme=t}catch(e){}</script>
<script defer src="${root}app.js"></script>
</head>
<body>
${body}
</body>
</html>
`;
}

const langSwitch = `<div class="langs" role="group"${ariaLabel(UI.translation)}>${[
  ['en', '🇬🇧', 'English'],
  ['el', '🇬🇷', 'Ελληνικά'],
].map(([v, label, name]) => `<button type="button" data-set-lang="${v}" aria-label="${name}" title="${name}" aria-pressed="false">${label}</button>`).join('')}</div>`;

// A native menu behind an icon (see style.css), so the header stays narrow on phones.
const themeSwitch = `<label class="theme" hidden><select id="theme"${ariaLabel(UI.theme)}>${[
  ['auto', UI.themeAuto],
  ['light', UI.themeLight],
  ['dark', UI.themeDark],
].map(([v, label]) => `<option value="${v}"${textData(label)}>${esc(label[0])}</option>`).join('')}</select></label>`;

const directionsToggle = `<label class="toggle" hidden><input type="checkbox" id="hide-directions"> ${ui(UI.hideDirections)}</label>`;

// Links that open YouTube at this moment, one for each production that has a time for it.
function momentLinks(productions, numberKey, ref) {
  const links = productions.flatMap((p) => {
    const section = p.sections.get(numberKey);
    const entry = section?.entries.get(ref);
    const video = section?.video ?? p.video;
    if (!entry || video === 'TODO') return [];
    const [en, el] = pick(p.labelTr, p.label);
    const label = UI.openMoment.map((text, i) => `${text}: ${[en, el][i]}`);
    const url = `https://www.youtube.com/watch?v=${encodeURIComponent(video)}&t=${entry.seconds}s`;
    const title = [p.label, entry.label].filter(Boolean).join(' — ');
    return [`<a class="play" href="${esc(url)}" title="${esc(title)}"${ariaLabel(label)} target="_blank" rel="noopener">↗</a>`];
  });
  return links.length ? `<span class="plays">${links.join('')}</span>` : '';
}

function comment(item, numberKey, productions, extraClass = '') {
  const range = item.kind === 'span' ? ` · ${ui(UI.lines)} ${esc(item.from)}–${esc(item.to)}` : '';
  return `<aside class="comment k-${item.kind}${extraClass}" id="${esc(`${numberKey}--${item.id}`)}">
<div class="c-head"><span>${ui(KIND_LABEL[item.kind])}${range}</span>${momentLinks(productions, numberKey, item.id)}</div>
<div class="c-main">${localised(item.tr, item.text)}</div>
</aside>`;
}

// Gives each span a lane (rail column) so that overlapping spans run in parallel.
function layoutSpans(number) {
  const spans = number.items
    .filter((i) => i.kind === 'span')
    .map((s) => ({ item: s, start: number.lineIndex.get(s.from), end: number.lineIndex.get(s.to) }))
    .sort((a, b) => a.start - b.start || b.end - a.end);
  const laneEnds = [];
  for (const span of spans) {
    let lane = laneEnds.findIndex((end) => end < span.start);
    if (lane < 0) lane = laneEnds.length;
    laneEnds[lane] = span.end;
    span.lane = lane;
  }
  return { spans, lanes: laneEnds.length };
}

const lineAnchor = (numberKey, id) => `${numberKey}--l.${id}`; // no comment id has a dot

function partBody(part, cast, productions) {
  const { items, number } = part;
  const { spans, lanes } = layoutSpans(part);
  // A span box goes above the speaker tag and directions that lead into its first line.
  for (const span of spans) {
    let at = span.start;
    while (at > 0 && ['tag', 'direction'].includes(items[at - 1].type)) at--;
    span.boxAt = at;
  }
  const rails = (active) =>
    active.map((s) => `<i class="rail c${s.lane % RAIL_COLOURS}" style="--lane:${s.lane}"></i>`).join('');
  const row = (html, active) => `<div class="row">${rails(active)}${html}</div>`;

  const out = [];
  items.forEach((item, index) => {
    for (const span of spans.filter((s) => s.boxAt === index)) {
      const active = spans.filter((s) => (s.boxAt < index && s.end >= index) || (s.boxAt === index && s.lane <= span.lane));
      out.push(row(comment(span.item, number.key, productions, ` c${span.lane % RAIL_COLOURS}`), active));
    }
    const active = spans.filter((s) => s.boxAt <= index && s.end >= index);
    if (item.type === 'tag') {
      const people = item.keys.map((k) => cast.get(k));
      const chorus = people.some((p) => p?.type === 'chorus');
      const names = item.keys.map((k, i) => localised(people[i]?.tr ?? {}, people[i]?.name ?? k, 'it')).join(' + ');
      out.push(row(`<h3 class="speaker${chorus ? ' chorus' : ''}">${names}${chorus ? ` <small>${ui(UI.chorus)}</small>` : ''}</h3>`, active));
    } else if (item.type === 'line') {
      const chorus = item.keys.some((k) => cast.get(k)?.type === 'chorus');
      out.push(row(`<div class="line${chorus ? ' chorus' : ''}" id="${esc(lineAnchor(number.key, item.id))}">
<span class="n">${esc(item.id)}</span><div class="text"><div class="it">${esc(item.text)}</div>${translations(item.tr)}</div>${momentLinks(productions, number.key, item.id)}
</div>`, active));
    } else if (item.type === 'direction') {
      out.push(row(`<div class="direction">${localised(item.tr, item.text, 'it')}</div>`, active));
    } else if (item.kind === 'note') {
      out.push(row(comment(item, number.key, productions), active));
    }
    for (const span of spans.filter((s) => s.end === index)) {
      out.push(row(
        `<div class="span-end c${span.lane % RAIL_COLOURS}">${ui(UI.spanEnd)} ${esc(span.item.from)}–${esc(span.item.to)}</div>`,
        active.filter((s) => s === span || s.end > index),
      ));
    }
  });
  return `<div class="libretto" style="--lanes:${lanes}">\n${out.join('\n')}\n</div>`;
}

// pairs: [part, kind]. A number split between pieces has each transition on one side only.
const transitions = (pairs, productions) => {
  const html = pairs.flatMap(([part, kind]) =>
    part.items.filter((i) => i.kind === kind).map((i) => comment(i, part.number.key, productions)));
  return html.length ? `<section class="transitions">${html.join('\n')}</section>` : '';
};

const pieceName = (piece) => `<span lang="it">${esc(piece.label)}</span>`;

function navigation(prev, next) {
  const link = (p, cls, label) =>
    p
      ? `<a class="${cls}" href="${p.key}.html" rel="${cls}"><small>${ui(label)}</small>${pieceName(p)}</a>`
      : `<a class="${cls}" href="../index.html"><small>${ui(label)}</small>${ui(UI.contents)}</a>`;
  return `<nav class="pager">${link(prev, 'prev', UI.previous)}${link(next, 'next', UI.next)}</nav>`;
}

// There is no Italian summary, so each language falls back to the other.
function summary(header) {
  const tr = headerTr(header, 'summary');
  const base = tr.en || tr.el;
  return base ? `<p class="summary">${localised(tr, base, tr.en ? 'en' : 'el')}</p>` : '';
}

function partSection(part, piece, cast, productions) {
  const { number } = part;
  const { header } = number;
  // A part that begins inside a number has no title or start time of its own.
  const heading = part.first
    ? `<div class="heading"><h2>${headerText(header, 'title')}</h2>${momentLinks(productions, number.key, 'start')}</div>\n${summary(header)}`
    : '';
  return `<section class="part">
<div class="title">
${part.leadIn ? `<p class="lead-in">${ui(UI.leadIn)} No.${piece.no}</p>` : ''}
<p class="muted scene">${header.scene ? headerText(header, 'scene') : ui(ACTS[header.act])}</p>
${heading}
</div>
${partBody(part, cast, productions)}
</section>`;
}

function piecePage(content, index) {
  const { pieces, cast, site } = content;
  const piece = pieces[index];
  const prev = pieces[index - 1];
  const next = pieces[index + 1];
  const { parts } = piece;
  const productions = content.productions.filter((p) => !p.hidden);
  const sections = parts.map((part, i) => [
    i ? transitions([[parts[i - 1], 'after'], [part, 'before']], productions) : '',
    partSection(part, piece, cast, productions),
  ].join('\n'));
  const sources = [...new Set(parts.map((p) => p.number.header.source).filter(Boolean))];
  const body = `<header class="bar"><a href="../index.html" class="home"${ariaLabel(UI.contents)}>☰</a><span class="bar-title">${pieceName(piece)}</span>${langSwitch}${themeSwitch}</header>
<main class="number">
${navigation(prev, next)}
${directionsToggle}
<h1>${pieceName(piece)}</h1>
${transitions([[parts[0], 'before']], productions)}
${sections.join('\n')}
${transitions([[parts.at(-1), 'after']], productions)}
${navigation(prev, next)}
${sources.map((source) => `<footer class="muted">${ui(UI.source)} ${esc(source)}</footer>`).join('\n')}
</main>`;
  return page({
    title: plainHeader(site, 'title').map((t) => `${piece.label} — ${t}`),
    root: '../',
    body,
  });
}

function indexPage({ site, pieces }) {
  const acts = Object.entries(ACTS).map(([act, name]) => {
    const rows = pieces.filter((p) => p.parts[0].number.header.act === act).map((p) =>
      `<li><a href="n/${p.key}.html"><span class="num-title">${pieceName(p)}</span></a></li>`);
    return rows.length ? `<h2>${ui(name)}</h2>\n<ol class="numbers">\n${rows.join('\n')}\n</ol>` : '';
  });
  const body = `<header class="bar"><span class="bar-title">${headerText(site, 'title')}</span>${langSwitch}${themeSwitch}</header>
<main>
<h1>${headerText(site, 'title')}</h1>
${site.subtitle ? `<p class="muted">${headerText(site, 'subtitle')}</p>` : ''}
${acts.join('\n')}
</main>`;
  return page({ title: plainHeader(site, 'title'), root: '', body });
}

// root: project directory (for assets/). Returns Map of output path -> string.
export function renderSite(content, root) {
  const files = new Map([['index.html', indexPage(content)]]);
  content.pieces.forEach((p, i) => files.set(`n/${p.key}.html`, piecePage(content, i)));
  for (const asset of ['style.css', 'app.js']) {
    files.set(asset, fs.readFileSync(path.join(root, 'assets', asset), 'utf8'));
  }
  files.set('.nojekyll', '');
  return files;
}
