// Translation switch and the video player. All content is already in the HTML.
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

  const langButtons = [...document.querySelectorAll('[data-set-lang]')];
  const showLang = () => {
    for (const b of langButtons) b.setAttribute('aria-pressed', String(b.dataset.setLang === html.dataset.lang));
  };
  // Keeps the line being read in place when translations appear or disappear.
  const keepInPlace = (element, change) => {
    const before = element.getBoundingClientRect().top;
    change();
    window.scrollBy(0, element.getBoundingClientRect().top - before);
  };
  for (const button of langButtons) {
    button.addEventListener('click', () => {
      const anchor = [...document.querySelectorAll('.line')].find((l) => l.getBoundingClientRect().top > 60);
      const change = () => { html.dataset.lang = button.dataset.setLang; };
      if (anchor && window.scrollY > 0) keepInPlace(anchor, change);
      else change();
      store.set('lang', html.dataset.lang);
      showLang();
    });
  }
  showLang();
  // A page restored by the back button must pick up a choice made elsewhere.
  window.addEventListener('pageshow', () => {
    const saved = store.get('lang');
    if (saved) html.dataset.lang = saved;
    showLang();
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
  const playButtons = [...document.querySelectorAll('.play[data-moment]')];
  const start = `${data.current}/start`;
  let moment = start;

  const saved = store.get('production');
  if (data.productions.some((p) => p.key === saved)) select.value = saved;
  const production = () => data.productions.find((p) => p.key === select.value) ?? data.productions[0];
  const videoOf = (p, m) => p.videos[m.split('/')[0]];
  const playable = (p, m) => m in p.moments && videoOf(p, m) && videoOf(p, m) !== 'TODO';

  const showButtons = () => {
    const p = production();
    for (const b of playButtons) b.hidden = !playable(p, b.dataset.moment);
  };

  const load = (autoplay) => {
    const p = production();
    // A moment this production has no time for falls back to the number's start.
    const target = moment in p.moments ? moment : start;
    const video = videoOf(p, target);
    const [seconds = 0, label = ''] = p.moments[target] ?? [];
    note.textContent = p.note;
    player.replaceChildren();
    momentLabel.textContent = label;
    if (!video || video === 'TODO') {
      const placeholder = document.createElement('div');
      placeholder.className = 'placeholder';
      placeholder.textContent = 'Placeholder production — no video has been added yet.';
      player.append(placeholder);
      link.hidden = true;
      return;
    }
    const frame = document.createElement('iframe');
    frame.referrerPolicy = 'strict-origin-when-cross-origin';
    frame.allow = 'autoplay; encrypted-media; picture-in-picture; fullscreen';
    frame.allowFullscreen = true;
    frame.title = p.label;
    const id = encodeURIComponent(video);
    frame.src = `https://www.youtube-nocookie.com/embed/${id}?start=${seconds}&playsinline=1${autoplay ? '&autoplay=1' : ''}`;
    player.append(frame);
    link.href = `https://www.youtube.com/watch?v=${id}&t=${seconds}s`;
    link.hidden = false;
  };

  // "toggle" fires asynchronously, so the click handler loads the player itself.
  block.addEventListener('toggle', () => {
    if (!block.open) {
      player.replaceChildren();
      moment = start;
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
