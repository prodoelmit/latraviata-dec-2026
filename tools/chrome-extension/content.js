// The stamping panel on youtube.com watch pages.
(() => {
  const { videoIdFromUrl, matches, knownVideos, resumeRow } = globalThis.TraviataStamp;
  const OFFLINE = 'The editor isn’t running.\nIn the traviata folder run:  node tools/edit.mjs';

  const state = {
    videoId: null, // of the page the panel currently describes
    data: null, // last /api/data answer, null while unavailable
    problem: '', // why there is no data
    offline: false,
    selected: 0,
    shown: '', // "production/number" that `selected` belongs to
    selectedRef: null,
    busy: false,
    forced: false, // opened from the toolbar icon on a video without a production
  };
  let saved = { collapsed: false, known: null, choices: {} };
  let ui = null;
  let sequence = 0;

  function element(tag, props = {}, ...children) {
    const node = Object.assign(document.createElement(tag), props);
    node.append(...children);
    return node;
  }

  function button(label, action, props = {}) {
    const b = element('button', { type: 'button', textContent: label, ...props });
    // Keep focus where it was, so YouTube and the stamping keys carry on working.
    b.addEventListener('mousedown', (event) => event.preventDefault());
    b.addEventListener('click', action);
    return b;
  }

  const CSS = `
    :host { all: initial; }
    * { box-sizing: border-box; font: 13px/1.35 system-ui, sans-serif; }
    [hidden] { display: none !important; }
    .panel { position: fixed; z-index: 2147483647; top: 64px; right: 12px; bottom: 12px; width: 360px;
      display: flex; flex-direction: column; background: #fff; color: #111; border: 2px solid #8b1e2d;
      border-radius: 8px; box-shadow: 0 6px 24px #0006; overflow: hidden; }
    .panel.small { bottom: auto; }
    .tab { position: fixed; z-index: 2147483647; right: 12px; bottom: 12px; padding: 8px 12px;
      background: #8b1e2d; color: #fff; border: 0; border-radius: 6px; cursor: pointer; }
    header { display: flex; gap: 6px; align-items: center; padding: 6px 8px; background: #8b1e2d; color: #fff; }
    header strong { flex: 1; font-weight: 700; color: inherit; }
    button { cursor: pointer; background: #eee; color: #111; border: 1px solid #aaa; border-radius: 4px; padding: 2px 7px; }
    button:disabled { cursor: default; opacity: .5; }
    select { margin: 6px 8px 0; padding: 3px; background: #fff; color: #111; }
    .message { padding: 6px 8px; color: #8b1e2d; font-weight: 600; white-space: pre-wrap; }
    .message:empty { display: none; }
    ol { flex: 1; min-height: 0; overflow: auto; margin: 6px 0 0; padding: 0; list-style: none; border-top: 1px solid #ccc; }
    li { display: flex; gap: 6px; align-items: flex-start; padding: 5px 8px; border-bottom: 1px solid #eee; cursor: pointer; }
    li.selected { background: #fff0b8; box-shadow: inset 4px 0 #8b1e2d; }
    .ref { min-width: 2.6em; color: #666; overflow-wrap: anywhere; max-width: 6em; }
    .text { flex: 1; min-width: 0; display: flex; flex-direction: column; }
    .en { color: #555; font-style: italic; }
    .time { font-variant-numeric: tabular-nums; }
    footer { padding: 8px; border-top: 1px solid #ccc; display: flex; flex-direction: column; gap: 5px; }
    .stamp { padding: 9px; font-weight: 700; background: #8b1e2d; color: #fff; border-color: #8b1e2d; }
    footer span { color: #555; font-size: 12px; }
  `;

  function build() {
    const host = element('div', { id: 'traviata-stamp' });
    const root = host.attachShadow({ mode: 'open' });
    const production = element('select', { title: 'Production' });
    const number = element('select', { title: 'Number' });
    const message = element('div', { className: 'message' });
    message.setAttribute('role', 'status');
    const rows = element('ol');
    const stampButton = button('Stamp current time  (S)', () => stampSelected(), { className: 'stamp' });
    const retry = button('Retry', () => refresh());
    const footer = element('footer', {}, stampButton,
      element('span', { textContent: 'S stamp and go to next · [ ] previous / next row · click a time to jump there' }));
    const panel = element('div', { className: 'panel' },
      element('header', {}, element('strong', { textContent: 'Traviata stamp' }),
        button('–', () => collapse(true), { title: 'Collapse (turns the keys off)' })),
      production, number, message, retry, rows, footer);
    const tab = button('Traviata stamp ▸', () => collapse(false), { className: 'tab' });
    root.append(element('style', { textContent: CSS }), panel, tab);

    production.addEventListener('change', () => choose({ production: production.value }));
    number.addEventListener('change', () => choose({ number: number.value }));
    ui = { host, panel, tab, production, number, message, retry, rows, footer, stampButton };
  }

  function collapse(value) {
    saved.collapsed = value;
    chrome.storage.local.set({ collapsed: value });
    render();
  }

  function choose(change) {
    saved.choices[state.videoId] = { ...saved.choices[state.videoId], ...change };
    chrome.storage.local.set({ choices: saved.choices });
    ui.production.blur();
    ui.number.blur();
    say('');
    render();
  }

  // What the panel is showing: { production, numbers, number, entries }, or null.
  function current() {
    if (!state.data || !state.videoId) return null;
    const found = matches(state.data, state.videoId);
    if (!found.length) return null;
    const choice = saved.choices[state.videoId] ?? {};
    const match = found.find((m) => m.production.key === choice.production) ?? found[0];
    const number = match.numbers.find((n) => n.key === choice.number)
      ?? match.numbers.findLast((n) => Object.keys(match.production.sections[n.key]?.entries ?? {}).length)
      ?? match.numbers[0];
    return { found, ...match, number, entries: match.production.sections[number.key]?.entries ?? {} };
  }

  const say = (text) => { if (ui) ui.message.textContent = text; };

  const visible = (view) => Boolean(state.videoId) && (Boolean(view) || state.forced
    // Editor unavailable: only speak up on videos that may be ours.
    || (Boolean(state.problem) && (!saved.known || saved.known.includes(state.videoId))));

  function render() {
    const view = current();
    if (!visible(view)) {
      ui?.host.remove();
      return;
    }
    if (!ui) build();
    const parent = document.fullscreenElement ?? document.documentElement;
    if (ui.host.parentNode !== parent) parent.append(ui.host);
    ui.panel.hidden = saved.collapsed;
    ui.tab.hidden = !saved.collapsed;
    ui.panel.classList.toggle('small', !view);
    for (const node of [ui.number, ui.rows, ui.footer]) node.hidden = !view;
    ui.production.hidden = !view || view.found.length < 2;
    ui.retry.hidden = Boolean(view);
    if (!view) {
      say(state.problem || (state.data
        ? `No production in content/productions/ uses this video (${state.videoId}).` : 'Loading…'));
      return;
    }

    const { production, number, entries } = view;
    ui.production.replaceChildren(...view.found.map((m) => new Option(m.production.label, m.production.key)));
    ui.production.value = production.key;
    ui.number.replaceChildren(...view.numbers.map((n) => new Option(`${n.key} — ${n.title}`, n.key)));
    ui.number.value = number.key;

    const key = `${state.videoId}/${production.key}/${number.key}`;
    if (state.shown !== key) {
      state.shown = key;
      state.selected = resumeRow(number.rows, entries);
    } else {
      // Rows may have moved after an edit in a text editor.
      const index = number.rows.findIndex((r) => r.ref === state.selectedRef);
      if (index >= 0) state.selected = index;
    }

    const scroll = ui.rows.scrollTop;
    ui.rows.replaceChildren(...number.rows.map((row, index) => {
      const entry = entries[row.ref];
      const text = element('span', { className: 'text' },
        element('span', { textContent: row.text }),
        element('span', { className: 'en', textContent: row.en }));
      const li = element('li', {},
        element('span', { className: 'ref', textContent: row.kind === 'line' ? row.ref : row.kind === 'start' ? 'start' : `${row.kind} ${row.ref}` }),
        text);
      if (entry) {
        li.append(
          button(entry.time, (event) => { event.stopPropagation(); select(index); seek(entry.seconds); },
            { className: 'time', title: entry.label || 'Jump there' }),
          button('×', (event) => { event.stopPropagation(); select(index); write(row, null); },
            { title: 'Clear this time' }));
      }
      li.addEventListener('click', () => select(index));
      return li;
    }));
    ui.rows.scrollTop = scroll;
    select(state.selected);
  }

  function select(index) {
    const view = current();
    if (!view || !ui) return;
    state.selected = Math.max(0, Math.min(index, view.number.rows.length - 1));
    state.selectedRef = view.number.rows[state.selected].ref;
    [...ui.rows.children].forEach((li, i) => li.classList.toggle('selected', i === state.selected));
    // Keep a couple of following rows in sight.
    const li = ui.rows.children[state.selected];
    if (!li || !ui.rows.clientHeight) return;
    const box = ui.rows.getBoundingClientRect();
    const own = li.getBoundingClientRect();
    if (own.top < box.top || own.bottom > box.bottom - 2 * own.height) {
      ui.rows.scrollTop += own.top - box.top - box.height / 3;
    }
  }

  async function send(message) {
    try {
      return await chrome.runtime.sendMessage(message);
    } catch {
      return { error: 'The extension was reloaded or updated. Reload this page.' };
    }
  }

  async function refresh() {
    if (!state.videoId) return;
    const mine = ++sequence;
    const answer = await send({ type: 'data' });
    if (mine !== sequence) return;
    // Nothing new: leave the panel alone, so a click that focused the window isn't lost.
    if (answer.body && ui?.host.isConnected && JSON.stringify(answer.body) === JSON.stringify(state.data)) return;
    const hadProblem = Boolean(state.problem);
    state.offline = Boolean(answer.offline);
    if (answer.body && answer.body.numbers[0]?.rows[0]?.en === undefined) {
      state.data = null;
      state.problem = 'The running editor is older than this extension. Stop it (Ctrl-C) and run node tools/edit.mjs again.';
    } else if (answer.body) {
      state.data = answer.body;
      state.problem = '';
      saved.known = knownVideos(answer.body);
      chrome.storage.local.set({ known: saved.known });
    } else {
      state.data = null;
      state.problem = answer.offline ? OFFLINE : answer.error;
    }
    if (hadProblem && !state.problem) say('');
    render();
  }

  const video = () => document.querySelector('#movie_player video');

  // Why the player's clock can't be trusted for this video right now, or null.
  function notReady() {
    if (videoIdFromUrl(location.href) !== state.videoId) return 'The page is changing videos.';
    const page = document.querySelector('ytd-watch-flexy')?.getAttribute('video-id');
    if (page && page !== state.videoId) return 'The new video is still loading.';
    if (document.querySelector('#movie_player.ad-showing, #movie_player.ad-interrupting')) {
      return 'An ad is playing — nothing stamped.';
    }
    if (!(video()?.readyState >= 1)) return 'The video is not ready.';
    return null;
  }

  function seek(seconds) {
    const reason = notReady();
    if (reason) say(reason);
    else video().currentTime = seconds;
  }

  async function write(row, time) {
    const view = current();
    if (!view || state.busy) return;
    state.busy = true;
    ui.stampButton.disabled = true;
    const shown = state.shown;
    const answer = await send({
      type: 'stamp', production: view.production.key, number: view.number.key, ref: row.ref, time,
    });
    if (answer.body) {
      await refresh();
      // Advance only if the user has not moved elsewhere in the meantime.
      const now = current();
      if (time !== null && now && state.shown === shown && state.selectedRef === row.ref) {
        select(state.selected + 1);
      }
      const last = time !== null && now?.number.rows.at(-1).ref === row.ref;
      say(`${row.ref}: ${time === null ? 'cleared' : `set to ${answer.body.time}`}${last ? ' (last row)' : ''}`);
    } else if (answer.offline) {
      await refresh();
      say(`NOT saved (${row.ref}).\n${OFFLINE}`);
    } else {
      say(`NOT saved: ${answer.error === 'forbidden origin'
        ? 'the editor refused the extension. Restart node tools/edit.mjs.' : answer.error}`);
    }
    state.busy = false;
    ui.stampButton.disabled = false;
  }

  function stampSelected() {
    const view = current();
    if (!view) return;
    if (state.busy) {
      say('Still saving the previous stamp.');
      return;
    }
    const reason = notReady();
    if (reason) say(reason);
    else write(view.number.rows[state.selected], Math.floor(video().currentTime));
  }

  const KEYS = {
    KeyS: () => stampSelected(),
    BracketLeft: () => select(state.selected - 1),
    BracketRight: () => select(state.selected + 1),
  };

  // Registered at document_start in the capture phase, so it runs before YouTube's
  // own handlers. event.code makes the keys work with a Greek layout too.
  window.addEventListener('keydown', (event) => {
    if (!(event.code in KEYS) || event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return;
    if (saved.collapsed || !ui?.host.isConnected || !current()) return;
    const target = event.composedPath()[0];
    if (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    if (event.code === 'KeyS' && event.repeat) return;
    KEYS[event.code]();
  }, true);

  // YouTube changes pages without reloading.
  function navigated() {
    const id = videoIdFromUrl(location.href);
    if (id === state.videoId) return;
    state.videoId = id;
    state.forced = false;
    say('');
    render();
    refresh();
  }

  chrome.runtime.onMessage.addListener((message) => {
    if (message.type !== 'toggle' || !state.videoId) return;
    if (ui?.host.isConnected && !saved.collapsed) collapse(true);
    else {
      state.forced = true;
      collapse(false);
      refresh();
    }
  });

  chrome.storage.local.get(saved).then((stored) => {
    saved = stored;
    navigated();
    document.addEventListener('yt-navigate-finish', navigated);
    document.addEventListener('fullscreenchange', () => render());
    // Pick up edits made in a text editor in the meantime.
    window.addEventListener('focus', () => refresh());
    setInterval(navigated, 1000);
    // Notice the editor being started without needing a click.
    setInterval(() => { if (state.problem && ui?.host.isConnected && !document.hidden) refresh(); }, 3000);
  });
})();
