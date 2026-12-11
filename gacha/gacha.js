'use strict';
const pages = {
  cards: ['Card Database','Fedezd fel Cherry kártyavilágát és a szezonok emlékeit!'],
  seasons: ['Season Archive','A korábbi és aktuális szezonok emlékei egy helyen.'],
  leaderboard: ['Leaderboard','A gyűjtők szezononkénti eredményei.'],
  collectors: ['Collectors','Ismerd meg a Gacha közösség gyűjtőit.']
};
function renderView() {
  const hash = location.hash.slice(1);
  const tab = Object.prototype.hasOwnProperty.call(pages, hash) ? hash : 'cards';
  for (const key of Object.keys(pages)) {
    document.getElementById('view-' + key).hidden = key !== tab;
  }
  for (const link of document.querySelectorAll('[data-tab]')) {
    if (link.dataset.tab === tab) link.setAttribute('aria-current','page');
    else link.removeAttribute('aria-current');
  }
  document.getElementById('page-title').textContent = pages[tab][0];
  document.getElementById('page-subtitle').textContent = pages[tab][1];
  document.title = pages[tab][0] + ' | HappyCherryChan Gacha Archive';
}
window.addEventListener('hashchange', renderView);
renderView();
document.getElementById('share').addEventListener('click', async () => {
  const status = document.getElementById('share-status');
  const url = new URL('/gacha/#cards', location.origin).href;
  try {
    if (navigator.share) {
      await navigator.share({title:'HappyCherryChan Gacha Archive',url});
      status.textContent = '';
      return;
    }
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(url);
      status.textContent = 'A linket a vágólapra másoltuk.';
      return;
    }
  } catch (error) {
    if (error && error.name === 'AbortError') return;
  }
  status.textContent = 'Megosztható link: ' + url;
});