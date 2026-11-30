// Language, display and theme switches. All content is already in the HTML.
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
    const { lang } = html.dataset;
    for (const b of langButtons) b.setAttribute('aria-pressed', String(b.dataset.setLang === lang));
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
    button.addEventListener('click', () => choose({ lang: button.dataset.setLang }));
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
    const allowed = { lang: LANGS, directions: ['show', 'hide'], theme: ['auto', 'light', 'dark'] };
    for (const [key, values] of Object.entries(allowed)) {
      if (values.includes(store.get(key))) html.dataset[key] = store.get(key);
    }
    show();
  });
})();
