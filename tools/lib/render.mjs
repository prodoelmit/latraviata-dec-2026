// HTML generation. renderSite() returns every output file in memory.
import fs from 'node:fs';
import path from 'node:path';

// Interface texts as [English, Greek].
const ACTS = {
  1: ['Act One', 'Πράξη πρώτη'],
  2: ['Act Two', 'Πράξη δεύτερη'],
  3: ['Act Three', 'Πράξη τρίτη'],
};
const STATE_LABEL = {
  onstage: ['On stage', 'Στη σκηνή'],
  waiting: ['Waiting offstage — follow the action', 'Αναμονή εκτός σκηνής — παρακολουθήστε τη δράση'],
  offstage: ['Singing offstage', 'Τραγούδι εκτός σκηνής'],
  absent: ['Chorus not involved', 'Η χορωδία δεν συμμετέχει'],
};
const STATE_SHORT = {
  onstage: ['On stage', 'Στη σκηνή'],
  waiting: ['Waiting', 'Αναμονή'],
  offstage: ['Offstage', 'Εκτός σκηνής'],
  absent: ['Not involved', 'Δεν συμμετέχει'],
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
  women: ['Women', 'Γυναίκες'],
  men: ['Men', 'Άνδρες'],
  lines: ['lines', 'στίχοι'],
  spanEnd: ['▲ end of “Meanwhile”, lines', '▲ τέλος του «Στο μεταξύ», στίχοι'],
  chorus: ['chorus', 'χορωδία'],
  leadIn: ['Lead-in to', 'Εισαγωγή στο'],
  videos: ['Videos — compare productions', 'Βίντεο — σύγκριση παραστάσεων'],
  production: ['Production', 'Παράσταση'],
  placeholderMark: [' (placeholder)', ' (προσωρινή)'],
  placeholderVideo: [
    'Placeholder production — no video has been added yet.',
    'Προσωρινή παράσταση — δεν έχει προστεθεί ακόμη βίντεο.',
  ],
  openYouTube: ['Open on YouTube ↗', 'Άνοιγμα στο YouTube ↗'],
  needsJs: ['Videos need JavaScript.', 'Τα βίντεο χρειάζονται JavaScript.'],
  play: ['Play this moment in the video', 'Αναπαραγωγή αυτής της στιγμής στο βίντεο'],
  openMoment: ['Open this moment on YouTube', 'Άνοιγμα αυτής της στιγμής στο YouTube'],
  linkOnly: [
    'This video cannot be played here. Open it on YouTube.',
    'Αυτό το βίντεο δεν μπορεί να αναπαραχθεί εδώ. Ανοίξτε το στο YouTube.',
  ],
  translation: ['Translation', 'Μετάφραση'],
  off: ['Off', 'Χωρίς'],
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

function page({ title, root, body, data = null }) {
  const json = data ? `<script type="application/json" id="data">${JSON.stringify(data).replace(/</g, '\\u003c')}</script>\n` : '';
  return `<!doctype html>
<html lang="it" data-lang="en" data-tr="on" data-directions="show">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="referrer" content="strict-origin-when-cross-origin">
<title${textData(title)}>${esc(title[0])}</title>
<link rel="stylesheet" href="${root}style.css">
<script>try{var d=document.documentElement.dataset,s=localStorage,l=s.getItem('lang');if(l==='en'||l==='el')d.lang=l;if(s.getItem('tr')==='off')d.tr='off';if(s.getItem('directions')==='hide')d.directions='hide'}catch(e){}</script>
<script defer src="${root}app.js"></script>
</head>
<body>
${body}
${json}</body>
</html>
`;
}

const langSwitch = `<div class="langs" role="group"${ariaLabel(UI.translation)}>${[
  ['off', ui(UI.off)],
  ['en', 'EN'],
  ['el', 'ΕΛ'],
].map(([v, label]) => `<button type="button" data-set-lang="${v}" aria-pressed="false">${label}</button>`).join('')}</div>`;

const directionsToggle = `<label class="toggle" hidden><input type="checkbox" id="hide-directions"> ${ui(UI.hideDirections)}</label>`;

function stateBadge(state, { short = false } = {}) {
  const labels = short ? STATE_SHORT : STATE_LABEL;
  if (state.all) return `<span class="state s-${state.all}">${ui(labels[state.all])}</span>`;
  return ['women', 'men']
    .map((g) => `<span class="state s-${state[g]}">${ui(UI[g])}: ${ui(labels[state[g]])}</span>`)
    .join('');
}

// Both stay hidden until app.js knows what the selected production offers for this moment:
// a button for the embedded player, or a link for a video that can only be watched on YouTube.
const playButton = (numberKey, ref) => {
  const moment = `data-moment="${esc(`${numberKey}/${ref}`)}"`;
  return `<button type="button" class="play" ${moment}${ariaLabel(UI.play)} hidden>▶</button>`
    + `<a class="play" ${moment}${ariaLabel(UI.openMoment)} target="_blank" rel="noopener" hidden>↗</a>`;
};

function comment(item, numberKey, extraClass = '') {
  const range = item.kind === 'span' ? ` · ${ui(UI.lines)} ${esc(item.from)}–${esc(item.to)}` : '';
  return `<aside class="comment k-${item.kind}${extraClass}" id="${esc(`${numberKey}--${item.id}`)}">
<div class="c-head"><span>${ui(KIND_LABEL[item.kind])}${range}</span>${playButton(numberKey, item.id)}</div>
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

function partBody(part, cast) {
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
      out.push(row(comment(span.item, number.key, ` c${span.lane % RAIL_COLOURS}`), active));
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
<span class="n">${esc(item.id)}</span><div class="text"><div class="it">${esc(item.text)}</div>${translations(item.tr)}</div>${playButton(number.key, item.id)}
</div>`, active));
    } else if (item.type === 'direction') {
      out.push(row(`<div class="direction">${localised(item.tr, item.text, 'it')}</div>`, active));
    } else if (item.type === 'chorus') {
      out.push(row(`<div class="state-change">${stateBadge(item.state)}</div>`, active));
    } else if (item.kind === 'note') {
      out.push(row(comment(item, number.key), active));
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
const transitions = (pairs) => {
  const html = pairs.flatMap(([part, kind]) =>
    part.items.filter((i) => i.kind === kind).map((i) => comment(i, part.number.key)));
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

// The moments of a page in the order they are shown; the player opens at the first
// one the selected production has a time for.
const momentsOf = (parts) => parts.flatMap((part) => [
  ...(part.first ? ['start'] : []),
  ...part.items.flatMap((i) => (i.type === 'line' || i.type === 'comment' ? [i.id] : [])),
].map((ref) => `${part.number.key}/${ref}`));

// A page offers only the productions with a time for at least one of its moments.
const stampedOn = (parts, productions) => {
  const moments = momentsOf(parts).map((m) => m.split('/'));
  return productions.filter((p) => moments.some(([number, ref]) => p.sections.get(number)?.entries.has(ref)));
};

// Times for every moment shown on a page.
function pageData(parts, productions) {
  return {
    order: momentsOf(parts),
    productions: productions.map((p) => {
      const videos = {};
      const moments = {};
      for (const { number: n } of parts) {
        const section = p.sections.get(n.key);
        videos[n.key] = section?.video ?? p.video;
        for (const [ref, e] of section?.entries ?? []) moments[`${n.key}/${ref}`] = [e.seconds, e.label];
      }
      return { key: p.key, label: pick(p.labelTr, p.label), note: pick(p.noteTr, p.note), embed: p.embed, videos, moments };
    }),
    placeholder: UI.placeholderVideo,
    linkOnly: UI.linkOnly,
  };
}

const videoBlock = (productions) =>
  productions.length === 0
    ? ''
    : `<details id="video" class="video">
<summary>${ui(UI.videos)}</summary>
<div class="video-body">
<label>${ui(UI.production)} <select id="production">${productions
        .map((p) => {
          const label = pick(p.labelTr, p.label).map((l, i) => (p.video === 'TODO' ? l + UI.placeholderMark[i] : l));
          return `<option value="${esc(p.key)}"${textData(label)}>${esc(label[0])}</option>`;
        })
        .join('')}</select></label>
<p id="video-note" class="muted"></p>
<div id="player"></div>
<p class="video-links"><a id="open-youtube" target="_blank" rel="noopener" hidden>${ui(UI.openYouTube)}</a> <span id="moment-label" class="muted"></span></p>
</div>
</details>
<noscript><p class="muted">${ui(UI.needsJs)}</p></noscript>`;

// There is no Italian summary, so each language falls back to the other.
function summary(header) {
  const tr = headerTr(header, 'summary');
  const base = tr.en || tr.el;
  return base ? `<p class="summary">${localised(tr, base, tr.en ? 'en' : 'el')}</p>` : '';
}

function partSection(part, piece, cast) {
  const { number } = part;
  const { header } = number;
  // A part that begins inside a number has no title or start time of its own.
  const heading = part.first
    ? `<h2>${headerText(header, 'title')}</h2>${playButton(number.key, 'start')}\n${summary(header)}`
    : '';
  return `<section class="part">
<div class="title">
${part.leadIn ? `<p class="lead-in">${ui(UI.leadIn)} No.${piece.no}</p>` : ''}
<p class="muted scene">${header.scene ? headerText(header, 'scene') : ui(ACTS[header.act])}</p>
${heading}
<div class="state-change">${stateBadge(part.chorus)}</div>
</div>
${partBody(part, cast)}
</section>`;
}

function piecePage(content, index) {
  const { pieces, cast, site } = content;
  const piece = pieces[index];
  const prev = pieces[index - 1];
  const next = pieces[index + 1];
  const { parts } = piece;
  const productions = stampedOn(parts, content.productions);
  const sections = parts.map((part, i) => [
    i ? transitions([[parts[i - 1], 'after'], [part, 'before']]) : '',
    partSection(part, piece, cast),
  ].join('\n'));
  const sources = [...new Set(parts.map((p) => p.number.header.source).filter(Boolean))];
  const body = `<header class="bar"><a href="../index.html" class="home"${ariaLabel(UI.contents)}>☰</a><span class="bar-title">${pieceName(piece)}</span>${langSwitch}</header>
<main class="number">
${navigation(prev, next)}
${directionsToggle}
${videoBlock(productions)}
<h1>${pieceName(piece)}</h1>
${transitions([[parts[0], 'before']])}
${sections.join('\n')}
${transitions([[parts.at(-1), 'after']])}
${navigation(prev, next)}
${sources.map((source) => `<footer class="muted">${ui(UI.source)} ${esc(source)}</footer>`).join('\n')}
</main>`;
  return page({
    title: plainHeader(site, 'title').map((t) => `${piece.label} — ${t}`),
    root: '../',
    body,
    data: productions.length ? pageData(parts, productions) : null,
  });
}

function indexPage({ site, pieces }) {
  const acts = Object.entries(ACTS).map(([act, name]) => {
    const rows = pieces.filter((p) => p.parts[0].number.header.act === act).map((p) => {
      // The chorus state at the start, followed by each later change.
      const states = p.parts
        .flatMap((part) => [part.chorus, ...part.items.filter((i) => i.type === 'chorus').map((i) => i.state)])
        .map((state) => stateBadge(state, { short: true }));
      const badges = states.filter((s, i) => s !== states[i - 1]).join('<span class="arrow">→</span>');
      return `<li><a href="n/${p.key}.html"><span class="num-title">${pieceName(p)}</span><span class="badges">${badges}</span></a></li>`;
    });
    return rows.length ? `<h2>${ui(name)}</h2>\n<ol class="numbers">\n${rows.join('\n')}\n</ol>` : '';
  });
  const body = `<header class="bar"><span class="bar-title">${headerText(site, 'title')}</span>${langSwitch}</header>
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
