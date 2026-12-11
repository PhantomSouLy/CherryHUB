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
/* Rarity preview and future archive search. Preview records never enter the real catalog. */
const $ = id => document.getElementById(id);
const catalog = window.CHERRY_GACHA || {cards:[],collectors:[]};
const previews = Array.from({length:6}, (_, i) => ({
  id:'preview-'+(i+1), name:(i+1)+' csillagos előnézet', stars:i+1,
  image:'/gacha/assets/cherry.webp', description:'Technikai tesztkártya. Nem valódi gyűjthető lap.', preview:true
}));
const cards = Array.isArray(catalog.cards) ? catalog.cards.filter(c => c && c.season===3 && Number.isInteger(c.stars) && c.stars>=1 && c.stars<=6) : [];
const collectors = Array.isArray(catalog.collectors) ? catalog.collectors.filter(c=>c && c.season===3) : [];
const mode = $('search-mode'), query = $('global-query'), star = $('star-filter'), sort = $('card-sort');
let selected = null;
const normalize = v => String(v ?? '').trim().toLocaleLowerCase('hu-HU');
const getQuery = type => mode.value===type ? normalize(query.value) : '';
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
function element(tag, cls, text) {
  const node=document.createElement(tag);
  if(cls)node.className=cls;
  if(text!==undefined)node.textContent=text;
  return node;
}
function makeCard(card, detail=false) {
  const button=element('button','gacha-card');button.type='button';
  button.dataset.stars=String(card.stars);
  button.setAttribute('aria-label',card.name+', '+card.stars+' csillag'+(card.preview?', tesztkártya':''));
  if(!detail)button.setAttribute('aria-pressed',String(selected===card));
  const frame=element('span','card-frame'), art=element('span','card-window'), img=element('img','card-picture'+(card.preview?' demo-picture':''));
  img.alt='';img.src=card.image;img.draggable=false;img.loading=detail?'eager':'lazy';img.decoding='async';
  art.append(img);frame.append(art,element('span','card-foil'));
  const stars=element('span','card-stars','★'.repeat(card.stars));stars.setAttribute('aria-hidden','true');frame.append(stars);
  button.append(frame);
  if(!detail)button.append(element('span','card-name',card.name));
  // Measure the unmoving button, not the tilted artwork/frame. This prevents
  // pointer feedback loops as the card turns and leaves a stable touch target.
  let bounds=null, pointer=null, raf=0, latest=null;
  const motionKeys=['--card-rx','--card-ry','--card-x','--card-y','--rx','--ry','--px','--py','--mx','--my'];
  function paint() {
    raf=0;if(!latest||!bounds||reduced.matches)return;
    const clamp=n=>Math.max(0,Math.min(1,n));
    const x=clamp((latest.x-bounds.left)/bounds.width),y=clamp((latest.y-bounds.top)/bounds.height);
    const dx=x-.5,dy=y-.5;
    // Rigid outer card: the border, artwork window, foil and stars rotate together.
    button.style.setProperty('--card-rx',(-dy*34).toFixed(2)+'deg');
    button.style.setProperty('--card-ry',(dx*38).toFixed(2)+'deg');
    button.style.setProperty('--card-x',(dx*9).toFixed(2)+'px');
    button.style.setProperty('--card-y',(dy*7).toFixed(2)+'px');
    // Independent inner parallax: counter-rotation and movement behind the frame.
    button.style.setProperty('--rx',(dy*12).toFixed(2)+'deg');
    button.style.setProperty('--ry',(-dx*14).toFixed(2)+'deg');
    const depth=Math.min(24,bounds.width*.12);
    button.style.setProperty('--px',(-dx*depth).toFixed(2)+'px');
    button.style.setProperty('--py',(-dy*depth).toFixed(2)+'px');
    button.style.setProperty('--mx',(x*100).toFixed(1)+'%');
    button.style.setProperty('--my',(y*100).toFixed(1)+'%');
  }
  function move(e){latest={x:e.clientX,y:e.clientY};if(!raf)raf=requestAnimationFrame(paint)}
  function activate(e){
    if(reduced.matches)return;
    const rect=button.getBoundingClientRect();
    bounds={left:rect.left,top:rect.top,width:rect.width,height:frame.offsetHeight||rect.height};
    if(!bounds.width||!bounds.height){bounds=null;return}
    button.classList.add('is-active');move(e);
  }
  function reset(){
    if(raf)cancelAnimationFrame(raf);raf=0;latest=null;bounds=null;pointer=null;
    button.classList.remove('is-active');
    for(const key of motionKeys)button.style.removeProperty(key);
  }
  button.addEventListener('pointerenter',e=>{if(e.pointerType==='mouse')activate(e)});
  button.addEventListener('pointermove',e=>{
    if(pointer===e.pointerId)move(e);
    else if(e.pointerType==='mouse'&&pointer===null){
      if(!bounds)activate(e);else move(e);
    }
  });
  button.addEventListener('pointerleave',()=>{if(pointer===null)reset()});
  button.addEventListener('pointerdown',e=>{
    if(e.pointerType==='mouse'||!e.isPrimary||reduced.matches||pointer!==null)return;
    pointer=e.pointerId;activate(e);button.setPointerCapture(e.pointerId);
    if(!detail&&selected!==card)selectCard(card);
  });
  button.addEventListener('pointerup',e=>{if(pointer===e.pointerId)reset()});
  button.addEventListener('pointercancel',e=>{if(pointer===e.pointerId||pointer===null)reset()});
  button.addEventListener('lostpointercapture',e=>{if(pointer===e.pointerId)reset()});
  button.addEventListener('blur',reset);
  button.addEventListener('click',()=>{if(!detail&&selected!==card)selectCard(card)});
  return button;
}
function selectCard(card) {
  selected=card;
  $('detail-card').replaceChildren(makeCard(card,true));
  $('detail-name').textContent=card.name;
  $('detail-description').textContent=card.description||'';
  $('detail-rarity').textContent='★'.repeat(card.stars);
  $('detail-season').textContent=card.preview?'Teszt':String(card.season);
  $('detail-id').textContent=card.preview?'—':String(card.id);
  for(const node of $('card-gallery').children)node.setAttribute('aria-pressed',String(node.dataset.cardId===String(card.id)));
}
function renderCards() {
  const q=getQuery('cards'), isPreview=cards.length===0&&!q;
  let list=(isPreview?previews:cards).filter(c=>(star.value==='all'||String(c.stars)===star.value)&&(!q||normalize(c.name).includes(q)||normalize(c.id).includes(q)));
  if(sort.value==='high')list.sort((a,b)=>b.stars-a.stars);
  if(sort.value==='low')list.sort((a,b)=>a.stars-b.stars);
  if(sort.value==='name')list.sort((a,b)=>String(a.name).localeCompare(String(b.name),'hu'));
  $('preview-note').hidden=!isPreview;
  const gallery=$('card-gallery');
  gallery.replaceChildren(...list.map(c=>{const node=makeCard(c);node.dataset.cardId=String(c.id);return node}));
  $('gallery-status').textContent=isPreview?'A valódi Season 3 kártyák még nincsenek importálva.':list.length?list.length+' kártya':cards.length?'Nincs találat.':'A kártyaadatbázis még nincs bekötve.';
  if(list.length){selectCard(list.includes(selected)?selected:list[0])}
  else {selected=null;$('detail-card').replaceChildren();$('detail-name').textContent='Nincs kiválasztott kártya';$('detail-description').textContent='';for(const id of ['detail-rarity','detail-season','detail-id'])$(id).textContent='—'}
}
function renderLeaders(){
  const q=getQuery('users'), key=$('leader-sort').value;
  const ranked=collectors.slice().sort((a,b)=>(Number(b[key])||0)-(Number(a[key])||0)||String(a.name).localeCompare(String(b.name),'hu'));
  const filtered=ranked.map((c,i)=>({c,rank:i+1})).filter(({c})=>!q||normalize(c.name).includes(q));
  const tbody=$('leader-rows');tbody.replaceChildren();
  $('leader-count').textContent=collectors.length?filtered.length+' találat':'Nincs importálva';
  if(!filtered.length){const tr=element('tr'),td=element('td','table-empty',collectors.length?'Nincs találat.':'A felhasználói adatok még nincsenek importálva.');td.colSpan=5;tr.append(td);tbody.append(tr)}
  for(const {c,rank} of filtered){const tr=element('tr');for(const v of [rank,c.name,c.total,c.unique,c.completion==null?'—':c.completion+'%'])tr.append(element('td','',String(v??'—')));tbody.append(tr)}
  const list=$('collector-list');list.replaceChildren();list.className=filtered.length?'':'empty-message';
  if(!filtered.length)list.append(element('p','muted',collectors.length?'Nincs találat.':'A gyűjtők listája még nem elérhető.'));
  for(const {c} of filtered)list.append(element('div','collector-row',c.name));
}
function updateSearchStatus(){
  const q=normalize(query.value), data=mode.value==='users'?collectors:cards;
  $('search-status').textContent=q?(data.length?'A keresés a '+(mode.value==='users'?'felhasználók':'kártyák')+' között történik.':'Még nincs importált '+(mode.value==='users'?'felhasználói':'kártya')+' adat, így valódi találat sem lehet.'):'';
}
function searchChanged(){renderCards();renderLeaders();updateSearchStatus()}
mode.addEventListener('change',()=>{query.value='';query.placeholder=mode.value==='users'?'Twitch felhasználónév…':'Kártyanév vagy azonosító…';searchChanged()});
query.addEventListener('input',searchChanged);
$('global-search').addEventListener('submit',e=>{e.preventDefault();location.hash=mode.value==='users'?'leaderboard':'cards';searchChanged()});
star.addEventListener('change',renderCards);sort.addEventListener('change',renderCards);$('leader-sort').addEventListener('change',renderLeaders);
renderCards();renderLeaders();
