// HTML generation. renderSite() returns every output file in memory.
import fs from 'node:fs';
import path from 'node:path';

const ACTS = { 1: 'Atto primo', 2: 'Atto secondo', 3: 'Atto terzo' };
const STATE_LABEL = {
  onstage: 'On stage',
  waiting: 'Waiting offstage — follow the action',
  offstage: 'Singing offstage',
  absent: 'Chorus not involved',
};
const STATE_SHORT = { onstage: 'On stage', waiting: 'Waiting', offstage: 'Offstage', absent: 'Not involved' };
const KIND_LABEL = { note: 'Note', span: 'Meanwhile', before: 'Transition', after: 'Transition' };
const LANGS = ['en', 'el'];
const RAIL_COLOURS = 4;

export const escapeHtml = (s) =>
  String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const esc = escapeHtml;

const translations = (tr, cls = 'tr') =>
  LANGS.filter((l) => tr[l]).map((l) => `<div class="${cls} t-${l}" lang="${l}">${esc(tr[l])}</div>`).join('');

const headerTranslations = (header, name, cls) =>
  translations({ en: header[`${name}.en`], el: header[`${name}.el`] }, cls);

function page({ title, root, body, data = null }) {
  const json = data ? `<script type="application/json" id="data">${JSON.stringify(data).replace(/</g, '\\u003c')}</script>\n` : '';
  return `<!doctype html>
<html lang="it" data-lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="referrer" content="strict-origin-when-cross-origin">
<title>${esc(title)}</title>
<link rel="stylesheet" href="${root}style.css">
<script>try{var l=localStorage.getItem('lang');if(l==='off'||l==='en'||l==='el')document.documentElement.dataset.lang=l}catch(e){}</script>
<script defer src="${root}app.js"></script>
</head>
<body>
${body}
${json}</body>
</html>
`;
}

const langSwitch = `<div class="langs" role="group" aria-label="Translation">${[
  ['off', 'Off'],
  ['en', 'EN'],
  ['el', 'ΕΛ'],
].map(([v, label]) => `<button type="button" data-set-lang="${v}" aria-pressed="false">${label}</button>`).join('')}</div>`;

function stateBadge(state, { short = false } = {}) {
  const labels = short ? STATE_SHORT : STATE_LABEL;
  if (state.all) return `<span class="state s-${state.all}">${labels[state.all]}</span>`;
  return ['women', 'men']
    .map((g) => `<span class="state s-${state[g]}">${g === 'women' ? 'Women' : 'Men'}: ${labels[state[g]]}</span>`)
    .join('');
}

const exampleBadge = (id) => (id.startsWith('ex-') ? '<span class="example">EXAMPLE</span> ' : '');

const playButton = (numberKey, ref) =>
  `<button type="button" class="play" data-moment="${esc(`${numberKey}/${ref}`)}" aria-label="Play this moment in the video" hidden>▶</button>`;

function comment(item, numberKey, extraClass = '') {
  const has = LANGS.filter((l) => item.tr[l]).map((l) => ` has-${l}`).join('');
  const range = item.kind === 'span' ? ` · lines ${esc(item.from)}–${esc(item.to)}` : '';
  return `<aside class="comment k-${item.kind}${has}${extraClass}" id="${esc(`${numberKey}--${item.id}`)}">
<div class="c-head"><span>${exampleBadge(item.id)}${KIND_LABEL[item.kind]}${range}</span>${playButton(numberKey, item.id)}</div>
<div class="c-main">${esc(item.text)}</div>${translations(item.tr, 'c-tr')}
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

function numberBody(number, cast) {
  const { items } = number;
  const { spans, lanes } = layoutSpans(number);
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
      const names = item.keys.map((k, i) => people[i]?.name ?? k).join(' + ');
      out.push(row(`<h3 class="speaker${chorus ? ' chorus' : ''}">${esc(names)}${chorus ? ' <small>coro</small>' : ''}</h3>`, active));
    } else if (item.type === 'line') {
      const chorus = item.keys.some((k) => cast.get(k)?.type === 'chorus');
      out.push(row(`<div class="line${chorus ? ' chorus' : ''}" id="l${esc(item.id)}">
<span class="n">${esc(item.id)}</span><div class="text"><div class="it">${esc(item.text)}</div>${translations(item.tr)}</div>${playButton(number.key, item.id)}
</div>`, active));
    } else if (item.type === 'direction') {
      out.push(row(`<div class="direction"><div class="it">${esc(item.text)}</div>${translations(item.tr)}</div>`, active));
    } else if (item.type === 'chorus') {
      out.push(row(`<div class="state-change">${stateBadge(item.state)}</div>`, active));
    } else if (item.kind === 'note') {
      out.push(row(comment(item, number.key), active));
    }
    for (const span of spans.filter((s) => s.end === index)) {
      out.push(row(
        `<div class="span-end c${span.lane % RAIL_COLOURS}">▲ end of “Meanwhile”, lines ${esc(span.item.from)}–${esc(span.item.to)}</div>`,
        active.filter((s) => s === span || s.end > index),
      ));
    }
  });
  return `<div class="libretto" style="--lanes:${lanes}">\n${out.join('\n')}\n</div>`;
}

const transitions = (pairs) => {
  const html = pairs.flatMap(([number, kind]) =>
    number ? number.items.filter((i) => i.kind === kind).map((i) => comment(i, number.key)) : []);
  return html.length ? `<section class="transitions">${html.join('\n')}</section>` : '';
};

function navigation(prev, next) {
  const link = (n, cls, label) =>
    n
      ? `<a class="${cls}" href="${n.key}.html" rel="${cls}"><small>${label}</small><span lang="it">${esc(n.header.title)}</span></a>`
      : `<a class="${cls}" href="../index.html"><small>${label}</small><span>Contents</span></a>`;
  return `<nav class="pager">${link(prev, 'prev', '← Previous')}${link(next, 'next', 'Next →')}</nav>`;
}

// Times for every moment shown on a page (its own, plus neighbours' transitions).
function pageData(shown, current, productions) {
  return {
    current: current.key,
    productions: productions.map((p) => {
      const videos = {};
      const moments = {};
      for (const n of shown) {
        const section = p.sections.get(n.key);
        videos[n.key] = section?.video ?? p.video;
        for (const [ref, e] of section?.entries ?? []) moments[`${n.key}/${ref}`] = [e.seconds, e.label];
      }
      return { key: p.key, label: p.label, note: p.note, videos, moments };
    }),
  };
}

const videoBlock = (number, productions) =>
  productions.length === 0
    ? ''
    : `<details id="video" class="video">
<summary>Videos — compare productions</summary>
<div class="video-body">
<label>Production <select id="production">${productions
        .map((p) => `<option value="${esc(p.key)}">${esc(p.label)}${p.video === 'TODO' ? ' (placeholder)' : ''}</option>`)
        .join('')}</select></label>
<p id="video-note" class="muted"></p>
<div id="player"></div>
<p class="video-links"><a id="open-youtube" target="_blank" rel="noopener" hidden>Open on YouTube ↗</a> <span id="moment-label" class="muted"></span></p>
</div>
</details>
<noscript><p class="muted">Videos need JavaScript.</p></noscript>`;

function numberPage(content, index) {
  const { numbers, cast, productions, site } = content;
  const number = numbers[index];
  const prev = numbers[index - 1];
  const next = numbers[index + 1];
  const { header } = number;
  const body = `<header class="bar"><a href="../index.html" class="home" aria-label="Contents">☰</a><span class="bar-title" lang="it">${esc(header.title)}</span>${langSwitch}</header>
<main>
${navigation(prev, next)}
${videoBlock(number, productions)}
${transitions([[prev, 'after'], [number, 'before']])}
<div class="title">
<p class="muted">${header.scene ? esc(header.scene) : ACTS[header.act]}</p>
<h1 lang="it">${esc(header.title)}</h1>${playButton(number.key, 'start')}
${headerTranslations(header, 'title', 'tr')}
${headerTranslations(header, 'summary', 'tr summary')}
<div class="state-change">${stateBadge(number.chorus)}</div>
</div>
${numberBody(number, cast)}
${transitions([[number, 'after'], [next, 'before']])}
${navigation(prev, next)}
${header.source ? `<footer class="muted">Italian text: ${esc(header.source)}</footer>` : ''}
</main>`;
  const shown = [prev, number, next].filter(Boolean);
  return page({
    title: `${header.title} — ${site.title}`,
    root: '../',
    body,
    data: productions.length ? pageData(shown, number, productions) : null,
  });
}

function indexPage({ site, numbers }) {
  const acts = Object.entries(ACTS).map(([act, name]) => {
    const rows = numbers.filter((n) => n.header.act === act).map((n) => {
      // The chorus state at the start, followed by each later change.
      const states = [n.chorus, ...n.items.filter((i) => i.type === 'chorus').map((i) => i.state)];
      const badges = states.map((s) => stateBadge(s, { short: true })).join('<span class="arrow">→</span>');
      return `<li><a href="n/${n.key}.html"><span class="num-title" lang="it">${esc(n.header.title)}</span>${headerTranslations(n.header, 'title', 'tr')}<span class="badges">${badges}</span></a></li>`;
    });
    return rows.length ? `<h2 lang="it">${name}</h2>\n<ol class="numbers">\n${rows.join('\n')}\n</ol>` : '';
  });
  const body = `<header class="bar"><span class="bar-title">${esc(site.title)}</span>${langSwitch}</header>
<main>
<h1 lang="it">${esc(site.title)}</h1>
${site.subtitle ? `<p class="muted">${esc(site.subtitle)}</p>` : ''}
${acts.join('\n')}
</main>`;
  return page({ title: site.title, root: '', body });
}

// root: project directory (for assets/). Returns Map of output path -> string.
export function renderSite(content, root) {
  const files = new Map([['index.html', indexPage(content)]]);
  content.numbers.forEach((n, i) => files.set(`n/${n.key}.html`, numberPage(content, i)));
  for (const asset of ['style.css', 'app.js']) {
    files.set(asset, fs.readFileSync(path.join(root, 'assets', asset), 'utf8'));
  }
  files.set('.nojekyll', '');
  return files;
}
