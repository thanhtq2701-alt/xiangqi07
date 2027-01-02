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
  // A first visit meets the start screen: without its menus from the first moment, the page does not jump.
  try { if (!root.localStorage.length && !root.location.hash) page.classList.add('v6-entry-active'); } catch {}
  // A script that never arrives must not leave the page empty or without its menus.
  root.setTimeout(() => { page.classList?.remove('opening-en'); page.classList?.remove('v6-entry-active'); }, 8000);
  if (language !== 'en') return;
  page.lang = 'en'; page.classList?.add('opening-en');
  // The English texts are not part of the page (v6-ui.js runs them); asked for here, they arrive with the other files, but
  // not before the ones that build the page.
  for (const text of root.document.querySelectorAll?.('script[data-english]') || []) {
    root.document.head.appendChild(Object.assign(root.document.createElement('link'), {rel:'preload', as:'script', fetchPriority:'low', href:text.getAttribute('src')}));
  }
})(window);
