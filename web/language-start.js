/* Runs before the page is drawn. The page in index.html is written in Vietnamese and turns English once every script is
 * here; until then an English reader sees no Vietnamese text (style.css, .opening-en). v6-ui.js takes the mark away. */
(function (root) {
  'use strict';
  const page = root.document.documentElement, KEY = 'co-chill-interface-language-v6:';   // the choices v6-ui.js saves
  let language = null;
  try { language = new URLSearchParams(root.location.search).get('lang'); } catch {}
  // Nobody is known yet: the guest's own choice, else English only when every account on this device reads English.
  if (!['vi', 'en'].includes(language)) try {
    const store = root.localStorage, saved = Object.keys(store).filter(key => key.startsWith(KEY)).map(key => store.getItem(key));
    language = store.getItem(KEY + 'guest') || (saved.length && saved.every(value => value === 'en') ? 'en' : 'vi');
  } catch {}
  if (language !== 'en') return;
  page.lang = 'en'; page.classList?.add('opening-en');
  // A script that never arrives must not leave the page empty.
  root.setTimeout(() => page.classList?.remove('opening-en'), 8000);
})(window);
