// Language, display and theme switches, and the video player. All content is already in the HTML.
(() => {
  const html = document.documentElement;
  const store = {
    get(key) {
      try { return localStorage.getItem(key); } catch { return null; }
    },
    set(key, value) {
      try { localStorage.setItem(key, value); } catch { /* private mode */ }
    },
  };

  const LANGS = ['en', 'el'];
  const langButtons = [...document.querySelectorAll('[data-set-lang]')];
  const directions = document.getElementById('hide-directions');
  const theme = document.getElementById('theme');

  // Brings the controls, and the texts CSS cannot switch, in line with the settings.
  const show = () => {
    const { lang, tr } = html.dataset;
    for (const b of langButtons) {
      const value = b.dataset.setLang;
      b.setAttribute('aria-pressed', String(value === 'off' ? tr === 'off' : tr === 'on' && value === lang));
      b.dataset.current = String(value === lang);
    }
    if (directions) directions.checked = html.dataset.directions === 'hide';
    if (theme) theme.value = html.dataset.theme;
    for (const e of document.querySelectorAll('[data-text-en]')) e.textContent = e.getAttribute(`data-text-${lang}`);
    for (const e of document.querySelectorAll('[data-label-en]')) {
      e.setAttribute('aria-label', e.getAttribute(`data-label-${lang}`));
    }
  };
  // Keeps the line being read in place when text above it appears, disappears or changes.
  const keepInPlace = (element, change) => {
    const before = element.getBoundingClientRect().top;
    change();
    window.scrollBy(0, element.getBoundingClientRect().top - before);
  };
  const choose = (settings) => {
    const anchor = [...document.querySelectorAll('.line')].find((l) => l.getBoundingClientRect().top > 60);
    const change = () => {
      Object.assign(html.dataset, settings);
      show();
    };
    if (anchor && window.scrollY > 0) keepInPlace(anchor, change);
    else change();
    for (const [key, value] of Object.entries(settings)) store.set(key, value);
  };
  for (const button of langButtons) {
    button.addEventListener('click', () => {
      const value = button.dataset.setLang;
      // "Off" hides the translation of sung lines only; everything else keeps its language.
      choose(value === 'off' ? { tr: 'off' } : { lang: value, tr: 'on' });
    });
  }
  if (directions) {
    directions.parentElement.hidden = false;
    directions.addEventListener('change', () => choose({ directions: directions.checked ? 'hide' : 'show' }));
  }
  if (theme) {
    theme.parentElement.hidden = false;
    theme.addEventListener('change', () => choose({ theme: theme.value }));
  }
  show();
  // A page restored by the back button must pick up a choice made elsewhere.
  window.addEventListener('pageshow', () => {
    const allowed = { lang: LANGS, tr: ['on', 'off'], directions: ['show', 'hide'], theme: ['auto', 'light', 'dark'] };
    for (const [key, values] of Object.entries(allowed)) {
      if (values.includes(store.get(key))) html.dataset[key] = store.get(key);
    }
    show();
  });

  const dataElement = document.getElementById('data');
  const block = document.getElementById('video');
  if (!dataElement || !block) return;

  const data = JSON.parse(dataElement.textContent);
  const select = document.getElementById('production');
  const player = document.getElementById('player');
  const note = document.getElementById('video-note');
  const link = document.getElementById('open-youtube');
  const momentLabel = document.getElementById('moment-label');
  const playButtons = [...document.querySelectorAll('button[data-moment]')];
  const momentLinks = [...document.querySelectorAll('a[data-moment]')];
  let moment = null; // none chosen: the page opens at its first stamped moment

  const saved = store.get('production');
  if (data.productions.some((p) => p.key === saved)) select.value = saved;
  const production = () => data.productions.find((p) => p.key === select.value) ?? data.productions[0];
  const videoOf = (p, m) => p.videos[m.split('/')[0]];
  const playable = (p, m) => m in p.moments && videoOf(p, m) && videoOf(p, m) !== 'TODO';

  // Sets a text in both languages and shows the chosen one.
  const setText = (element, [en, el]) => {
    element.dataset.textEn = en;
    element.dataset.textEl = el;
    element.textContent = html.dataset.lang === 'el' ? el : en;
  };

  const watchUrl = (video, seconds) => `https://www.youtube.com/watch?v=${encodeURIComponent(video)}&t=${seconds}s`;

  // The chosen moment, or else the first one of this page the production has a time for.
  const targetOf = (p) =>
    (moment in p.moments ? moment : data.order.find((m) => m in p.moments) ?? data.order[0]);

  const showButtons = () => {
    const p = production();
    for (const b of playButtons) b.hidden = !p.embed || !playable(p, b.dataset.moment);
    for (const a of momentLinks) {
      const m = a.dataset.moment;
      a.hidden = p.embed || !playable(p, m);
      if (a.hidden) a.removeAttribute('href');
      else a.href = watchUrl(videoOf(p, m), p.moments[m][0]);
    }
  };

  const showMessage = (text) => {
    const box = document.createElement('div');
    box.className = 'placeholder';
    setText(box, text);
    player.append(box);
  };

  const load = (autoplay) => {
    const p = production();
    const target = targetOf(p);
    const video = videoOf(p, target);
    const [seconds = 0, label = ''] = p.moments[target] ?? [];
    setText(note, p.note);
    player.replaceChildren();
    momentLabel.textContent = label;
    if (!video || video === 'TODO') {
      showMessage(data.placeholder);
      link.hidden = true;
      return;
    }
    link.href = watchUrl(video, seconds);
    link.hidden = false;
    if (!p.embed) {
      showMessage(data.linkOnly);
      return;
    }
    const frame = document.createElement('iframe');
    frame.referrerPolicy = 'strict-origin-when-cross-origin';
    frame.allow = 'autoplay; encrypted-media; picture-in-picture; fullscreen';
    frame.allowFullscreen = true;
    frame.title = p.label[html.dataset.lang === 'el' ? 1 : 0];
    const id = encodeURIComponent(video);
    frame.src = `https://www.youtube-nocookie.com/embed/${id}?start=${seconds}&playsinline=1${autoplay ? '&autoplay=1' : ''}`;
    player.append(frame);
  };

  // "toggle" fires asynchronously, so the click handler loads the player itself.
  block.addEventListener('toggle', () => {
    if (!block.open) {
      player.replaceChildren();
      moment = null;
    } else if (!player.firstChild) load(false);
  });
  select.addEventListener('change', () => {
    store.set('production', select.value);
    showButtons();
    if (block.open) load(false);
  });
  for (const button of playButtons) {
    button.addEventListener('click', () => {
      keepInPlace(button, () => {
        moment = button.dataset.moment;
        block.open = true;
        load(true);
      });
    });
  }
  showButtons();
})();
