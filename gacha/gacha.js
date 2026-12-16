'use strict';
/* Shared preference with the CherryHUB homepage; apply before archive rendering. */
(function initGachaTheme(){
  const root=document.documentElement, button=document.getElementById('gacha-theme-toggle');
  const key='cherryhub-theme', meta=document.querySelector('meta[name="theme-color"]');
  function apply(theme,save=false){
    const dark=theme==='dark';
    root.dataset.theme=dark?'dark':'light';
    if(save){try{localStorage.setItem(key,root.dataset.theme)}catch{}}
    button.textContent=dark?'☀️ Light Mode':'🌙 Dark Mode';
    button.setAttribute('aria-label',dark?'Light Mode bekapcsolása':'Dark Mode bekapcsolása');
    button.setAttribute('aria-pressed',String(dark));
    meta?.setAttribute('content',dark?'#140811':'#fff0f5');
  }
  apply(root.dataset.theme);
  button.addEventListener('click',()=>apply(root.dataset.theme==='dark'?'light':'dark',true));
  window.addEventListener('storage',e=>{if(e.key===key)apply(e.newValue)});
})();
// Archive season numbering starts at 1; retain source IDs for storage and imports.
const seasonNumber = id => Number(id) - 2;
const seasonLabel = id => 'Season ' + seasonNumber(id) + (seasonNumber(id)===1?' · Autumn Edition':'');
const pages = {discovery:'Kártya felfedezés',cards:'Card Database',seasons:'Seasons',leaderboard:'Leaderboard',collectors:'Collectors'};
let lastView = null;
const mobileLayout = matchMedia('(max-width:760px)');
function setMobileSearch(open){
  const panel=document.getElementById('search-panel'),toggle=document.getElementById('mobile-search-toggle');
  panel.dataset.mobileExpanded=String(open);
  toggle.setAttribute('aria-expanded',String(open));
  toggle.setAttribute('aria-label',open?'Kereső bezárása':'Kereső megnyitása');
}
function resetMobileViewport(){
  if(!mobileLayout.matches)return;
  setMobileSearch(false);
  window.scrollTo({top:0,left:0,behavior:'instant'});
}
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
  document.getElementById('main').dataset.view=tab;
  const title = document.getElementById('page-title');
  title.textContent = pages[tab];
  document.title = pages[tab] + ' | HappyCherryChan Twitch Gacha';
  if (lastView !== tab) {
    if(lastView !== null)resetMobileViewport();
    const view = document.getElementById('view-' + tab);
    if (!matchMedia('(prefers-reduced-motion: reduce)').matches && typeof view.animate === 'function') {
      view.animate([{opacity:0,transform:'translateY(7px)'},{opacity:1,transform:'translateY(0)'}],{duration:240,easing:'ease-out'});
      title.animate([{opacity:.55},{opacity:1}],{duration:220,easing:'ease-out'});
    }
    lastView = tab;
  }
}
window.addEventListener('hashchange', renderView);
renderView();
document.getElementById('mobile-search-toggle').addEventListener('click',()=>{
  const open=document.getElementById('search-panel').dataset.mobileExpanded!=='true';
  setMobileSearch(open);
  if(open)document.getElementById('global-query').focus({preventScroll:true});
});
document.getElementById('share').addEventListener('click', async () => {
  const status = document.getElementById('share-status');
  const url = new URL('/gacha/#cards', location.origin).href;
  try {
    if (navigator.share) {
      await navigator.share({title:'HappyCherryChan Twitch Gacha',url});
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
// The public catalog is empty until a filtered response arrives.
const $ = id => document.getElementById(id);
let discovery = new Map();
const cards=[],collectors=[];
const mode = $('search-mode'), query = $('global-query'), star = $('star-filter'), sort = $('card-sort');
const cardSeason=$('card-season'), leaderSeason=$('leader-season');
const seasons=[3];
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
function initSeasons(){
  cardSeason.replaceChildren();
  const all=element('option','','Összes Season');all.value='all';cardSeason.append(all);
  leaderSeason.replaceChildren();
  const entries=$('season-list');entries.replaceChildren();
  for(const season of seasons){
    for(const select of [cardSeason,leaderSeason]){
      const option=element('option','',seasonLabel(season));option.value=String(season);select.append(option);
    }
    const row=element('article','season-entry');
    const number=element('span','season-number',String(seasonNumber(season)).padStart(2,'0'));
    const title=element('h3','',seasonLabel(season));
    const link=element('a','button','Kártyák ›');link.href='#cards';
    link.addEventListener('click',()=>{mode.value='cards';query.value='';query.placeholder='Kártyanév vagy azonosító…';cardSeason.value=String(season);star.value='all';searchChanged()});
    row.append(number,title,link);entries.append(row);
  }
  cardSeason.value='all';leaderSeason.value=String(seasons[seasons.length-1]);
}
function makeCard(card, detail=false) {
  const button=element('button','gacha-card');button.type='button';
  button.dataset.stars=String(card.stars);
  button.setAttribute('aria-label',card.name+', '+card.stars+' csillag'+(card.preview?', tesztkártya':''));
  if(!detail)button.setAttribute('aria-pressed',String(selected===card));
  const frame=element('span','card-frame'), art=element('span','card-window'), img=element('img','card-picture'+(card.preview?' demo-picture':''));
  if(card.hidden){
    button.classList.add('unknown');
    button.disabled=true;
    button.removeAttribute('aria-pressed');
    art.textContent='?';
    frame.append(art,element('span','card-stars','★'.repeat(card.stars)));
    button.append(frame,element('span','card-name','Felfedezetlen'));
    return button;
  }
  if(!card.preview)backupArt(img,card);
  img.alt='';img.src=(!detail&&card.thumbnail)||card.image;img.draggable=false;img.loading=detail?'eager':'lazy';img.decoding='async';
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
  $('detail-description').textContent=card.first ? 'Első felfedező: '+card.first+' · '+dateOf(card) : card.description||'';
  $('detail-rarity').textContent='★'.repeat(card.stars);
  $('detail-season').textContent=card.preview?'Teszt':String(seasonNumber(card.season));
  $('detail-id').textContent=card.preview?'—':String(card.id);
  $('detail-drop').textContent=Number.isFinite(card.dropChance)?card.dropChance.toLocaleString('hu-HU',{minimumFractionDigits:3,maximumFractionDigits:3})+'%':'—';
  for(const node of $('card-gallery').children)node.setAttribute('aria-pressed',String(node.dataset.cardId===String(card.season??'preview')+':'+String(card.id)));
}
function renderCards() {

  const q=getQuery('cards');
  let list=cards.filter(c=>(q||cardSeason.value==='all'||c.preview||String(c.season)===cardSeason.value)&&(q||star.value==='all'||String(c.stars)===star.value)&&(!q||(!c.hidden&&(normalize(c.name).includes(q)||normalize(c.id).includes(q)))));
  if(sort.value==='high')list.sort((a,b)=>b.stars-a.stars);
  if(sort.value==='low')list.sort((a,b)=>a.stars-b.stars);
  if(sort.value==='name')list.sort((a,b)=>String(a.name).localeCompare(String(b.name),'hu'));
  const gallery=$('card-gallery');
  gallery.replaceChildren(...list.map(c=>{const node=makeCard(c);if(!c.hidden)node.dataset.cardId=String(c.season??'preview')+':'+String(c.id);return node}));
  $('gallery-status').textContent=list.length?list.length+' kártya':cards.length?'Nincs találat.':'A katalógus betöltése…';
  const choice=list.includes(selected)?selected:list.find(c=>!c.hidden);
  if(choice)selectCard(choice);
  else {selected=null;$('detail-card').replaceChildren();$('detail-name').textContent='Nincs kiválasztott kártya';$('detail-description').textContent='';for(const id of ['detail-rarity','detail-season','detail-id','detail-drop'])$(id).textContent='—'}
}
function rankSeason(season,key){
  return collectors.filter(c=>c.season===season).sort((a,b)=>(Number(b[key])||0)-(Number(a[key])||0)||String(a.name).localeCompare(String(b.name),'hu')).map((c,i)=>({c,rank:i+1}));
}
function renderLeaders(){

  const q=getQuery('users'), key=$('leader-sort').value, chosen=Number(leaderSeason.value);
  const ranked=q?seasons.flatMap(season=>rankSeason(season,key)):rankSeason(chosen,key);
  // Cap the displayed leaderboard, not the underlying collector data.
  // Explicit username searches may still find collectors outside the default top 50.
  const filtered=ranked.filter(({c})=>!q||normalize(c.name).includes(q)).slice(0,50);
  const top=$('top-ranks');top.replaceChildren();
  const topThree=rankSeason(chosen,'total').slice(0,3);
  for(let i=0;i<3;i++){
    const row=element('div'),c=topThree[i]?.c;
    row.append(element('span','medal '+['gold','silver','bronze'][i],String(i+1)),element('span','',c?c.name:'—'),element('span','',String(c?.total??'—')));top.append(row);
  }
  top.setAttribute('aria-label',topThree.length?'Top 3':'Még nincs ranglista');
  const tbody=$('leader-rows');tbody.replaceChildren();
  $('leader-count').textContent=collectors.length?filtered.length+' találat':'Nincs importálva';
  if(!filtered.length){const tr=element('tr'),td=element('td','table-empty',collectors.length?'Nincs találat.':'Még nincs importált adat.');td.colSpan=6;tr.append(td);tbody.append(tr)}
  for(const {c,rank} of filtered){const tr=element('tr');for(const v of [rank,c.name,seasonLabel(c.season),c.total,c.unique,c.completion==null?'—':c.completion+'%'])tr.append(element('td','',String(v??'—')));tbody.append(tr)}
  const list=$('collector-list');list.replaceChildren();
  const people=new Map();
  for(const c of collectors){if(q&&!normalize(c.name).includes(q))continue;const id=String(c.id??normalize(c.name));if(!people.has(id)||people.get(id).season<c.season)people.set(id,c)}
  const matches=[...people.values()].sort((a,b)=>String(a.name).localeCompare(String(b.name),'hu'));
  list.className=matches.length?'':'empty-message';
  if(!matches.length)list.append(element('p','muted',collectors.length?'Nincs találat.':'A gyűjtők listája még nem elérhető.'));
  for(const c of matches)list.append(element('div','collector-row',c.name));
}
function updateSearchStatus(){
  const q=normalize(query.value), data=mode.value==='users'?collectors:cards;
  $('search-status').textContent=q?(data.length?'':'Még nincs importált adat.'):'';
}
function searchChanged(){renderCards();renderLeaders();updateSearchStatus()}
mode.addEventListener('change',()=>{query.value='';query.placeholder=mode.value==='users'?'Twitch felhasználónév…':'Kártyanév vagy azonosító…';searchChanged()});
query.addEventListener('input',searchChanged);
$('global-search').addEventListener('submit',e=>{e.preventDefault();if(mode.value==='cards'&&normalize(query.value)){cardSeason.value='all';star.value='all'}location.hash=mode.value==='users'?'leaderboard':'cards';searchChanged();if(mobileLayout.matches){query.blur();resetMobileViewport()}});
star.addEventListener('change',renderCards);sort.addEventListener('change',renderCards);$('leader-sort').addEventListener('change',renderLeaders);
cardSeason.addEventListener('change',()=>{if(mode.value==='cards'){query.value='';updateSearchStatus()}renderCards()});
star.addEventListener('change',()=>{if(mode.value==='cards'&&query.value){query.value='';updateSearchStatus();renderCards()}});
leaderSeason.addEventListener('change',()=>{if(mode.value==='users'){query.value='';updateSearchStatus()}renderLeaders()});
/* Archive-wide totals are independent of the current search and season filter.
   The static catalog can show card/season counts, but not live opening totals. */
const metricFormat=new Intl.NumberFormat('hu-HU');
function renderArchiveSummary(ranks){
  $('archive-card-count').textContent=metricFormat.format(cards.length);
  $('archive-season-count').textContent=metricFormat.format(new Set(seasons).size);
  if(ranks===undefined)return;
  const complete=Array.isArray(ranks)&&ranks.length<1000&&ranks.every(r=>r.stars5!=null&&Number.isSafeInteger(Number(r.stars5))&&Number(r.stars5)>=0);
  $('archive-five-count').textContent=complete?metricFormat.format(ranks.reduce((sum,r)=>sum+Number(r.stars5),0)):'—';
}
initSeasons();renderCards();renderLeaders();renderArchiveSummary();

// Only use a server-filtered catalog.
let catalogFetchedAt=0,catalogLoading=false,catalogSignature=null;
const localImagePath=(entry,c)=>entry&&entry.source===c.source_image&&/^\/gacha\/assets\/cards\/season-\d+\/\d{3}\.webp$/.test(entry.path)?entry.path:null;
async function refreshPublicCatalog(){
 if(catalogLoading||Date.now()-catalogFetchedAt<120000)return;
 const cfg=window.GACHA_ADMIN_CONFIG;if(!cfg?.url||!cfg?.publishableKey)return;
 catalogLoading=true;
 try{
  const read=async path=>{const r=await fetch(cfg.url+'/rest/v1/'+path,{headers:{apikey:cfg.publishableKey},signal:AbortSignal.timeout(8000),cache:'no-store'});if(!r.ok)throw Error('Catalog unavailable');return r.json();};
  const [ss,manifest,ranks]=await Promise.all([read('rpc/discovery_catalog'),fetch('/gacha/assets/cards/manifest.json',{signal:AbortSignal.timeout(8000),cache:'no-store'}).then(r=>r.ok?r.json():null).catch(()=>null),read('gacha_public_rankings?select=season,username,display_name,total,unique_cards,completion,rank,stars1,stars2,stars3,stars4,stars5,stars6&order=season.asc,rank.asc&limit=1000').catch(()=>null)]);
  if(!Array.isArray(ss)||!ss.length)throw Error('Incomplete catalog');
  const signature=JSON.stringify([ss,manifest,ranks]);
  if(signature===catalogSignature){catalogFetchedAt=Date.now();return;}
  const next=ss.flatMap(s=>s.cards.map(c=>{
    const base={season:s.season,stars:c.stars};
    if(c.hidden)return {...base,hidden:true,name:'Felfedezetlen'};
    const id=String(c.card_id).padStart(3,'0');
    return {...base,id,name:c.name,found:c.found,kind:c.kind,at:c.at,first:c.first,
      image:localImagePath(manifest?.cards?.[s.season+':'+id],c)||c.image_path||c.source_image,
      thumbnail:c.thumbnail_path||null,dropChance:Number(c.chance)};
  }));
  if(next.some(c=>!Number.isInteger(c.stars)||(!c.hidden&&(!c.image||!Number.isFinite(c.dropChance)))))throw Error('Invalid catalog');
  discovery=new Map(ss.map(s=>[s.season,s]));
  const oldCard=cardSeason.value,oldLeader=leaderSeason.value,oldSelected=selected,firstLoad=!catalogFetchedAt;
  if(Array.isArray(ranks)&&ranks.length<1000)collectors.splice(0,collectors.length,...ranks.map(r=>({id:r.username,name:r.display_name,season:r.season,total:Number(r.total),unique:Number(r.unique_cards),completion:Number(r.completion),rank:Number(r.rank),rarity:[r.stars1,r.stars2,r.stars3,r.stars4,r.stars5,r.stars6].map(Number)})));
  cards.splice(0,cards.length,...next);seasons.splice(0,seasons.length,...ss.map(s=>s.season));
  populateDiscovery();
  initSeasons();if(oldCard==='all'||seasons.includes(Number(oldCard)))cardSeason.value=oldCard;if(!firstLoad&&seasons.includes(Number(oldLeader)))leaderSeason.value=oldLeader;else if(ss.some(s=>s.status==='active'))leaderSeason.value=String(ss.find(s=>s.status==='active').season);
  selected=oldSelected?cards.find(c=>c.season===oldSelected.season&&c.id===oldSelected.id)||null:null;
  renderCards();renderLeaders();renderArchiveSummary(ranks);catalogSignature=signature;catalogFetchedAt=Date.now();
 }catch{if(!catalogFetchedAt)$('disc-message').textContent=$('gallery-status').textContent='A katalógus nem érhető el. Automatikusan újrapróbáljuk.';}finally{catalogLoading=false;}
}
refreshPublicCatalog();
function pollPublicCatalog(){if(!document.hidden)refreshPublicCatalog();}
setInterval(pollPublicCatalog,30000);
document.addEventListener('visibilitychange',pollPublicCatalog);
window.addEventListener('focus',pollPublicCatalog);

function backupArt(img,card){
  img.addEventListener('error',async()=>{
    const cfg=window.GACHA_ADMIN_CONFIG;
    try{
      const response=await fetch(cfg.url+'/rest/v1/rpc/discovery_art?p_season='+card.season+'&p_card='+Number(card.id),
        {headers:{apikey:cfg.publishableKey},cache:'no-store',signal:AbortSignal.timeout(8000)});
      const data=response.ok&&await response.json();
      if(data)img.src='data:image/webp;base64,'+data.replace(/\s/g,'');
    }catch{/* Leave the card name visible if both sources fail. */}
  },{once:true});
}
function dateOf(card){
  return new Date(card.at).toLocaleString('hu-HU',{dateStyle:'short',timeStyle:'short'});
}
function populateDiscovery(){
  const select=$('discovery-season'),previous=Number(select.value);
  const rows=[...discovery.values()].reverse();
  const chosen=rows.find(s=>s.season===previous)||rows.find(s=>s.status==='active')||rows[0];
  select.replaceChildren(...rows.map(s=>{
    const option=element('option','',seasonNumber(s.season)+'. szezon'+(s.status==='active'?' · Aktív':''));
    option.value=String(s.season);return option;
  }));
  select.value=String(chosen?.season??'');
  renderDiscovery();
}
$('discovery-season').addEventListener('change',renderDiscovery);
$('discovery-cards').addEventListener('click',()=>{
  cardSeason.value=$('discovery-season').value||'all';
  query.value='';star.value='all';mode.value='cards';query.placeholder='Kártyanév vagy azonosító…';
  searchChanged();
});
function discTag(n,caption){
  const tag=element('span','disc-tag'),star=element('b','',n+'★');
  tag.dataset.tier=String(n);
  tag.append(star,element('span','',caption));
  return tag;
}
function renderDiscovery(){
  const s=discovery.get(Number($('discovery-season').value));
  const stats=$('community'),recent=$('disc-recent'),board=$('discovery-board'),message=$('disc-message');
  for(const panel of [stats,recent,board]){panel.replaceChildren();panel.hidden=true}
  message.hidden=false;
  message.textContent='Ehhez a szezonhoz nincs nyilvános felfedezési statisztika.';
  if(!s?.settings)return;
  const items=cards.filter(c=>c.season===s.season),found=items.filter(c=>c.found);
  if(s.settings.progress){
    stats.hidden=false;
    const percent=items.length?100*found.length/items.length:0;
    const line=element('div','discovery-line');
    line.append(element('h2','','Közösségi felfedezés'),element('strong','disc-percent',percent.toLocaleString('hu-HU',{maximumFractionDigits:1})+'%'));
    const track=element('div','discovery-track'),fill=element('i');
    fill.style.width=percent+'%';track.append(fill);
    const tags=element('div','disc-tags');
    for(const n of [...new Set(items.map(c=>c.stars))].sort()){
      tags.append(discTag(n,found.filter(c=>c.stars===n).length+' / '+items.filter(c=>c.stars===n).length));
    }
    stats.append(line,element('div','disc-caption',found.length+' / '+items.length+' felfedezett kártya · '+(items.length-found.length)+' felfedezetlen'),track,tags);
  }
  if(s.settings.recent){
    recent.hidden=false;
    recent.append(element('h2','','Legutóbbi felfedezések'));
    const latest=found.filter(c=>c.at).sort((a,b)=>Date.parse(b.at)-Date.parse(a.at)).slice(0,5);
    if(!latest.length)recent.append(element('p','disc-caption','Még nincs új felfedezés.'));
    for(const c of latest){
      const row=element('div','discovery-row'),img=element('img'),label=element('div');
      img.alt='';img.loading='lazy';backupArt(img,c);img.src=c.thumbnail||c.image;
      label.append(element('strong','',c.name),element('small','disc-caption',(c.first?c.first+' · ':'')+(c.kind==='snapshot'?'Első észlelés · ':'')+dateOf(c)));
      row.append(img,label,discTag(c.stars,''));recent.append(row);
    }
  }
  if(s.settings.board){
    board.hidden=false;
    board.append(element('h2','','Felfedezők ranglistája'),element('p','disc-caption','Csak az igazolt első nyitások számítanak.'));
    const list=element('ol','disc-list');
    for(const entry of s.leaders||[]){
      const row=element('li','disc-rank'),rank=element('span','disc-medal',String(entry.rank));
      row.dataset.place=String(entry.rank);row.value=entry.rank;
      rank.setAttribute('aria-label',entry.rank+'. hely');
      const body=element('div','disc-player'),tags=element('div','disc-tags');
      for(const [n,count] of Object.entries(entry.rarity))tags.append(discTag(n,'× '+count));
      body.append(element('strong','',entry.name),tags);
      const score=element('div','disc-score');
      score.append(element('strong','',String(entry.total)),element('small','','kártya'));
      row.append(rank,body,score);list.append(row);
    }
    board.append(list.children.length?list:element('p','disc-caption','Még nincs igazolt első nyitás.'));
  }
  message.hidden=!(stats.hidden&&recent.hidden&&board.hidden);
}
