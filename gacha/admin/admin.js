'use strict';
// Archive season numbering starts at 1; retain source IDs for storage and imports.
const seasonNumber = id => Number(id) - 2;
const seasonLabel = id => 'Season ' + seasonNumber(id);
const $=id=>document.getElementById(id);
const cfg=window.GACHA_ADMIN_CONFIG||{};
const configured=/^https:\/\/[a-z0-9]+\.supabase\.co$/.test(cfg.url||'')&&/^sb_publishable_/.test(cfg.publishableKey||'')&&typeof cfg.adminEmail==='string'&&cfg.adminEmail.includes('@');
let session=null;
let cards=[],activeSeason=null,latestBackup=null,seasonStatus=null;
const loginStatus=$('login-status');
const fmt=c=>Number.isFinite(c.dropChance)?c.dropChance.toLocaleString('hu-HU',{minimumFractionDigits:3,maximumFractionDigits:3})+'%':'—';
async function api(path,token,options={}){
  const res=await fetch(cfg.url+path,{...options,headers:{apikey:cfg.publishableKey,'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{})},cache:'no-store'});
  if(!res.ok){const err=Error('Request rejected');err.status=res.status;throw err;}
  const body=await res.text();return body?JSON.parse(body):null;
}
function lock(message){clearDiscovery();session=null;seasonStatus=null;$('auto-checked').textContent='';$('bridge-health').textContent='Állapot lekérése…';$('season-catalog-text').value='';$('season-catalog-file').value='';$('season-message').textContent='';$('final-backups').replaceChildren();$('pause-confirm').checked=false;$('reset-confirm').checked=false;$('auto-code').value='';$('auto-code').type='password';$('auto-copy').disabled=true;$('auto-status').textContent='';$('bridge-code').value='';$('bridge-copy').disabled=true;$('bridge-status').textContent='';$('collection-file').value='';$('import-collections').disabled=true;$('collection-status').textContent='';cards=[];activeSeason=null;latestBackup=null;$('backup').disabled=true;$('download').disabled=true;$('dashboard').hidden=true;$('login').hidden=false;$('password').value='';loginStatus.textContent=message;}
async function show(data){
  const token=data.access_token;
  const seasons=await api('/rest/v1/gacha_seasons?status=in.(active,draft)&select=season,title,last_sync_at,status&order=season.desc',token);
  const s=seasons.find(x=>x.status==='active')||seasons.find(x=>x.status==='draft');if(!s)throw Error('No active season');
  const records=await api('/rest/v1/gacha_cards?season=eq.'+s.season+'&select=*&order=card_id.asc',token);
  const weight=records.filter(c=>c.active).reduce((sum,c)=>sum+Number(c.weight),0);
  cards=records.map(c=>({id:String(c.card_id).padStart(3,'0'),name:c.name,season:c.season,stars:c.stars,weight:Number(c.weight),active:c.active,source:c.source_image,image:c.image_path||c.source_image,dropChance:c.active&&weight?Number(c.weight)/weight*100:0}));
  const backups=await api('/rest/v1/gacha_backups?season=eq.'+s.season+'&select=id,created_at&order=created_at.desc&limit=1',token);
  clearDiscovery();
  session=data;activeSeason=s.season;seasonStatus=s.status;latestBackup=backups[0]||null;
  $('active-season').textContent=seasonLabel(s.season)+(s.status==='draft'?' · Előkészítés':'');
  $('sync-time').textContent=s.last_sync_at?new Date(s.last_sync_at).toLocaleString('hu-HU'):'Még nem szinkronizált';
  $('card-count').textContent=String(cards.filter(c=>c.active).length);
  $('catalog-rows').replaceChildren(...cards.map(c=>{const row=document.createElement('tr');for(const v of [c.id,c.name+(c.active?'':' (inaktív)'),'★'.repeat(c.stars),fmt(c)]){const td=document.createElement('td');td.textContent=v;row.append(td)}return row}));
  $('backup').disabled=s.status!=='active';$('download').disabled=!latestBackup;
  $('backup-status').textContent=latestBackup?'Utolsó adatbázismentés: '+new Date(latestBackup.created_at).toLocaleString('hu-HU'):'Még nincs adatbázismentés.';
  $('login').hidden=true;$('dashboard').hidden=false;
  loadDiscovery(data,s);
  refreshAutoStatus().catch(()=>{});renderSeasonManager(s);refreshFinalBackups().catch(()=>{$('final-backups').textContent='A végleges mentések listája nem elérhető.';});
}
async function authorize(data){
  if(!data?.access_token||!data?.user?.id)throw Error('Invalid session');
  const user=await api('/auth/v1/user',data.access_token);
  const allowed=await api('/rest/v1/gacha_admins?select=user_id&user_id=eq.'+encodeURIComponent(user.id),data.access_token);
  if(user.id!==data.user.id||!Array.isArray(allowed)||!allowed.some(x=>x.user_id===user.id))throw Error('Not authorized');
}
$('login-button').disabled=!configured;
if(configured)loginStatus.textContent='';
$('login-form').addEventListener('submit',async e=>{
  e.preventDefault();if(!configured||$('login-button').disabled)return;
  $('login-button').disabled=true;loginStatus.textContent='Ellenőrzés…';
  let data,step='auth';
  try{
    if($('username').value.trim().toLowerCase()!=='admin')throw Error('Invalid login');
    data=await api('/auth/v1/token?grant_type=password',null,{method:'POST',body:JSON.stringify({email:cfg.adminEmail,password:$('password').value})});
    step='permission';await authorize(data);$('password').value='';step='dashboard';await show(data);
  }catch(error){if(data?.access_token)await api('/auth/v1/logout',data.access_token,{method:'POST'}).catch(()=>{});lock(step==='auth'?'Sikertelen belépés. Ellenőrizd a felhasználónevet és a Supabase-jelszót.':step==='permission'?'Az admin jogosultság ellenőrzése sikertelen.':'A belépés sikerült, de az adatbázis lekérése sikertelen.');}
  finally{$('login-button').disabled=!configured;}
});
$('logout').addEventListener('click',()=>{const token=session?.access_token;lock('Kijelentkezve.');if(token)api('/auth/v1/logout',token,{method:'POST'}).catch(()=>{});});
function downloadJson(data,name){const url=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:'application/json'}));const a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
async function adminAction(fn){const current=session;if(!current)return;try{await authorize(current);if(session!==current)return;await fn(current.access_token,current);}catch{if(session===current)$('backup-status').textContent='A művelet nem sikerült. Ellenőrizd a kapcsolatot vagy jelentkezz be újra.';}}
$('export').addEventListener('click',()=>adminAction(async()=>downloadJson({season:activeSeason,archiveSeason:seasonNumber(activeSeason),cards},'season-'+seasonNumber(activeSeason)+'-catalog.json')));
$('backup').addEventListener('click',async()=>{if($('backup').disabled)return;$('backup').disabled=true;await adminAction(async(token,current)=>{const season=activeSeason;const id=await api('/rest/v1/rpc/gacha_create_manual_backup',token,{method:'POST',body:JSON.stringify({p_season:season})});const rows=await api('/rest/v1/gacha_backups?id=eq.'+encodeURIComponent(id)+'&select=id,created_at',token);if(session!==current)return;if(!rows.length)throw Error('Missing backup');latestBackup=rows[0];$('download').disabled=false;$('backup-status').textContent='Adatbázismentés elkészült: '+new Date(latestBackup.created_at).toLocaleString('hu-HU')+' (nem StreamElements mentés).';});$('backup').disabled=!session||seasonStatus!=='active';});
$('download').addEventListener('click',()=>adminAction(async(token,current)=>{if(!latestBackup)return;const rows=await api('/rest/v1/gacha_backups?id=eq.'+encodeURIComponent(latestBackup.id)+'&select=snapshot,season,created_at',token);if(session!==current)return;if(!rows.length)throw Error('Missing backup');downloadJson(rows[0].snapshot,'season-'+seasonNumber(rows[0].season)+'-database-backup.json');}));

$('collection-file').addEventListener('change',()=>{$('import-collections').disabled=!session||seasonStatus!=='active'||!$('collection-file').files.length;});
$('import-collections').addEventListener('click',async()=>{
 const current=session,file=$('collection-file').files[0],status=$('collection-status');
 if(!current||seasonStatus!=='active'||!file||$('import-collections').disabled)return;
 $('import-collections').disabled=true;
 try{
  if(file.size>10000000)throw Error('Túl nagy JSON fájl.');
  const data=JSON.parse(await file.text());
  const revealed=data.revealedCardsByUser,counts=data.revealedCountsByUser;
  if(!revealed||!counts||Array.isArray(revealed)||Array.isArray(counts)||typeof revealed!=='object'||typeof counts!=='object')throw Error('Mindkét store-térkép szükséges.');
  if(!Object.keys(revealed).length&&!Object.keys(counts).length)throw Error('Üres mentés nem importálható.');
  if(!confirm('A '+seasonLabel(activeSeason)+' teljes gyűjteményét importálod. A rendszer megőrzi az előző mentést, és gyanús adatvesztés esetén megszakítja. Folytatod?'))return;
  await authorize(current);if(session!==current)return;
  status.textContent='Konvertálás és ellenőrzés…';
  const result=await api('/rest/v1/rpc/gacha_import_collections',current.access_token,{method:'POST',body:JSON.stringify({p_season:activeSeason,p_revealed:revealed,p_counts:counts})});
  if(session!==current)return;
  status.textContent='Mentve: '+result.users+' gyűjtő, '+result.total+' kártya, '+result.unique_entries+' gyűjtő-kártya pár.';
  await show(current);
 }catch(e){if(session===current)status.textContent=e.status?'Import elutasítva vagy kapcsolati hiba. A korábbi adatok megmaradnak.':e.message||'Sikertelen import.';}
 finally{if(session===current)$('import-collections').disabled=!$('collection-file').files.length;}
});
$('verify-images').addEventListener('click',async()=>{
 const current=session,status=$('image-status');if(!current)return;
 $('verify-images').disabled=true;status.textContent='Képek ellenőrzése…';
 try{
  const res=await fetch('/gacha/assets/cards/manifest.json',{cache:'no-store'});if(!res.ok)throw Error('Még nincs publikált képmanifest.');
  const manifest=await res.json();const active=cards.filter(c=>c.active);let ok=0,bytes=0;
  const report=await discCall(current.access_token,activeSeason,'read').catch(()=>null);
  const privateIds=new Set(report?.private_images||[]);
  for(let i=0;i<active.length;i+=6){await Promise.all(active.slice(i,i+6).map(async c=>{if(privateIds.has(Number(c.id))){ok++;return;}const e=manifest.cards?.[c.season+':'+c.id];if(!e||!/^\/gacha\/assets\/cards\/season-\d+\/\d{3}\.webp$/.test(e.path))return;try{const r=await fetch(e.path,{method:'HEAD',cache:'no-store'});if(r.ok&&r.headers.get('content-type')?.includes('image/webp')){ok++;bytes+=Number(e.bytes)||0;}}catch{}}));}
  if(session===current)status.textContent=ok+'/'+active.length+' kép elérhető · Privát: '+privateIds.size+' · Nyilvános: '+(bytes/1024/1024).toFixed(2)+' MB';
 }catch(e){if(session===current)status.textContent=e.message||'Képek nem elérhetők.';}finally{$('verify-images').disabled=false;}
});

$('se-test').addEventListener('click',async()=>{
 const current=session,status=$('se-test-status'),button=$('se-test');if(!current||button.disabled)return;
 button.disabled=true;status.textContent='Kapcsolat ellenőrzése…';
 try{
  await authorize(current);if(session!==current)return;
  const r=await api('/functions/v1/gacha-se-connection-test',current.access_token,{method:'POST',body:'{}'});
  if(session!==current)return;
  const messages={account_verified:'JWT és Account ID rendben. A widget store közvetlen olvasása még nincs igazolva.',secrets_missing:'Hiányzik az egyik Supabase Secret.',account_format_invalid:'Az Account ID formátuma hibás.',account_mismatch:'A JWT másik csatornához tartozik.',account_response_unrecognized:'A csatorna válasza nem felismerhető.',connection_test_failed:'A kapcsolat ellenőrzése sikertelen.',streamelements_http_error:'StreamElements API hiba: '+String(r.upstreamStatus||'')};
  status.textContent=messages[r.code]||'A kapcsolat nem igazolt.';
 }catch(e){if(session===current)status.textContent='Teszt sikertelen ('+String(e.status||'kapcsolati hiba')+'). Jelentkezz be újra, ha lejárt a munkamenet.';}finally{button.disabled=false;}
});

const hexBytes=b=>Array.from(b,v=>v.toString(16).padStart(2,'0')).join('');
$('bridge-create').addEventListener('click',async()=>{
 const current=session,button=$('bridge-create'),status=$('bridge-status');
 if(!current||button.disabled)return;
 button.disabled=true;
 try{
  await authorize(current);if(session!==current)return;
  const code=hexBytes(crypto.getRandomValues(new Uint8Array(16)));
  const hash=hexBytes(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(code))));
  await api('/rest/v1/gacha_bridge_inbox',current.access_token,{method:'POST',body:JSON.stringify({code_hash:hash,owner_id:current.user.id,season:activeSeason,expires_at:new Date(Date.now()+15*60*1000).toISOString()})});
  if(session!==current)return;
  $('bridge-code').value=code;$('bridge-copy').disabled=false;
  status.textContent='Másold a kódot a Data Bridge widgetbe. Egyszer használható, 15 percig él.';
 }catch{if(session===current)status.textContent='A kód létrehozása sikertelen.';}finally{button.disabled=false;}
});
$('bridge-copy').addEventListener('click',async()=>{
 const field=$('bridge-code');if(!session||!field.value)return;
 try{await navigator.clipboard.writeText(field.value);$('bridge-status').textContent='Kód másolva.';}catch{field.focus();field.select();$('bridge-status').textContent='Jelöld ki és másold ki a kódot.';}
});
$('bridge-receive').addEventListener('click',async()=>{
 const current=session,button=$('bridge-receive'),status=$('bridge-status');
 if(!current||button.disabled)return;
 button.disabled=true;
 try{
  await authorize(current);if(session!==current)return;
  const season=activeSeason;
  const list=await api('/rest/v1/gacha_bridge_inbox?season=eq.'+season+'&received_at=not.is.null&select=code_hash,received_at,payload&order=received_at.desc&limit=1',current.access_token);
  if(session!==current)return;
  const row=list[0];if(!row?.payload){status.textContent='Még nincs beérkezett adat. Először küldd át a widgetből.';return;}
  const cards=row.payload.revealedCardsByUser,counts=row.payload.revealedCountsByUser;
  const users=new Set([...Object.keys(cards),...Object.keys(counts)]).size;
  if(!confirm(users+' felhasználó adatai érkeztek a '+seasonLabel(season)+' szezonhoz. Importálod és közzéteszed a gyűjteményeket?'))return;
  status.textContent='Importálás és ellenőrzés…';
  const result=await api('/rest/v1/rpc/gacha_import_collections',current.access_token,{method:'POST',body:JSON.stringify({p_season:season,p_revealed:cards,p_counts:counts})});
  if(session!==current)return;
  status.textContent='Mentve: '+result.users+' gyűjtő, '+result.total+' kártya.';
  try{await api('/rest/v1/gacha_bridge_inbox?code_hash=eq.'+encodeURIComponent(row.code_hash),current.access_token,{method:'DELETE'});}catch{status.textContent+=' A bejövő mentés törlése nem sikerült.';}
  $('bridge-code').value='';$('bridge-copy').disabled=true;
  await show(current).catch(()=>{status.textContent+=' A nézet frissítéséhez jelentkezz be újra.';});
 }catch{if(session===current)status.textContent='Import sikertelen vagy elutasítva. A meglévő adatok nem törlődnek.';}finally{button.disabled=false;}
});

let autoStatusRequest=0, autoStatusPending=0;
async function refreshAutoStatus(){
 const current=session,season=activeSeason;if(!current||season===null)return;
 const request=++autoStatusRequest;autoStatusPending++;
 try{
  const [rows,seasons]=await Promise.all([
   api('/rest/v1/gacha_auto_bridge?season=eq.'+season+'&select=enabled,expires_at,last_received_at,last_result',current.access_token,{signal:AbortSignal.timeout(10000)}),
   api('/rest/v1/gacha_seasons?season=eq.'+season+'&select=last_sync_at,status',current.access_token,{signal:AbortSignal.timeout(10000)})
  ]);
  if(session!==current||activeSeason!==season||request!==autoStatusRequest)return;
  const r=rows[0],s=seasons[0],live=r?.enabled&&Date.parse(r.expires_at)>Date.now();
  const recent=live&&r?.last_received_at&&Date.now()-Date.parse(r.last_received_at)<12*60000;
  $('auto-status').textContent=!live?'Kikapcsolva / lejárt':(recent?'Aktív · utolsó fogadás: ':'Kulcs aktív · nincs friss fogadás: ')+(r.last_received_at?new Date(r.last_received_at).toLocaleString('hu-HU'):'—')+' · Lejár: '+new Date(r.expires_at).toLocaleString('hu-HU');
  if(live&&r.last_result)$('auto-status').textContent+=' · '+r.last_result.users+' gyűjtő, '+r.last_result.total+' kártya';
  $('sync-time').textContent=s?.last_sync_at?new Date(s.last_sync_at).toLocaleString('hu-HU'):'Még nem szinkronizált';
  $('bridge-health').textContent=recent?'Auto Bridge online':live?'Nincs friss adat':'Auto Bridge kikapcsolva';
  $('auto-checked').textContent='Állapot ellenőrizve: '+new Date().toLocaleTimeString('hu-HU')+' · Automatikus ellenőrzés 30 mp-enként.';
  if(live&&!recent)$('auto-checked').textContent+=' Nyisd meg a privát Data Bridge-et, és ellenőrizd, hogy fut-e.';
 }catch(e){
  if(session===current&&activeSeason===season&&request===autoStatusRequest){
   $('auto-checked').textContent=e.status===401?'A munkamenet lejárt. Jelentkezz be újra.':'Az állapot lekérése sikertelen; a következő ellenőrzés automatikus.';
   $('bridge-health').textContent='Állapot nem ellenőrizhető';
  }
 }finally{autoStatusPending--;}
}
function pollAutoStatus(){if(session&&!document.hidden&&!autoStatusPending)refreshAutoStatus();}
setInterval(pollAutoStatus,30000);
document.addEventListener('visibilitychange',pollAutoStatus);
window.addEventListener('focus',pollAutoStatus);
$('auto-refresh').addEventListener('click',()=>refreshAutoStatus());
$('auto-create').addEventListener('click',async()=>{
 const current=session,button=$('auto-create');if(!current||button.disabled)return;
 if(!confirm('Új 30 napos kulcs létrehozása? A korábbi automatikus kulcs érvénytelenné válik.'))return;
 button.disabled=true;
 try{
  await authorize(current);if(session!==current)return;
  const key=hexBytes(crypto.getRandomValues(new Uint8Array(16)));
  const hash=hexBytes(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(key))));
  await api('/rest/v1/rpc/gacha_auto_configure',current.access_token,{method:'POST',body:JSON.stringify({p_season:activeSeason,p_key_hash:hash})});
  if(session!==current)return;
  $('auto-code').value=key;$('auto-code').type='password';$('auto-copy').disabled=false;
  await refreshAutoStatus();
 }catch{if(session===current)$('auto-status').textContent='Kulcs létrehozása sikertelen.';}finally{button.disabled=false;}
});
$('auto-show').addEventListener('click',()=>{const f=$('auto-code');if(f.value)f.type=f.type==='password'?'text':'password';});
$('auto-copy').addEventListener('click',async()=>{const f=$('auto-code');if(!session||!f.value)return;try{await navigator.clipboard.writeText(f.value);$('auto-status').textContent='Auto Sync Key másolva.';}catch{f.type='text';f.focus();f.select();$('auto-status').textContent='Jelöld ki és másold ki a kulcsot.';}});
$('auto-disable').addEventListener('click',async()=>{
 const current=session;if(!current||!confirm('Leállítod az automatikus szinkronizálást?'))return;
 try{await authorize(current);if(session!==current)return;await api('/rest/v1/rpc/gacha_auto_disable',current.access_token,{method:'POST',body:JSON.stringify({p_season:activeSeason})});if(session!==current)return;$('auto-code').value='';$('auto-copy').disabled=true;await refreshAutoStatus();}catch{$('auto-status').textContent='Leállítás sikertelen.';}
});

const seasonErrors={fresh_sync_required:'Először készíts friss, sikeres StreamElements mentést (15 percen belüli).',matching_raw_snapshot_required:'A legutóbbi nyers mentés nem egyezik a kollekciókkal. Szinkronizálj újra.',image_archive_incomplete:'Hiányzik legalább egy archivált kép. Indíts privát WebP-mentést.',image_manifest_missing:'A GitHub képmanifest nem elérhető.',season_number_already_used_or_not_forward:'Csak új, nagyobb szezon szám adható meg.',invalid_new_season:'Érvénytelen szezon szám vagy név.',empty_collection:'Üres szezon nem zárható le.',catalog_required:'Előbb importáld az új kártyakatalógust.',invalid_card:'Érvénytelen kártyaadat.',invalid_catalog_size:'1–51 kártya szükséges.',no_drawable_cards:'Legalább egy sorsolható kártya kell.',draft_required:'A szezon már nem előkészítés alatt áll.',operation_rejected:'A szerver elutasította a műveletet. Nem történt részleges szezonváltás.'};
function renderSeasonManager(s){
 const draft=s.status==='draft';
 $('season-state').textContent=seasonLabel(s.season)+' · '+s.title+' · '+(draft?'Előkészítés':'Aktív');
 $('season-rollover').hidden=draft;$('season-draft').hidden=!draft;
 $('next-number').min=String(seasonNumber(s.season)+1);$('next-number').value=String(seasonNumber(s.season)+1);
 $('pause-confirm').checked=false;$('reset-confirm').checked=false;
 for(const id of ['auto-create','bridge-create','bridge-receive','auto-disable','backup'])$(id).disabled=draft;
 $('import-collections').disabled=draft||!$('collection-file').files.length;
 $('season-activate').disabled=!draft||!cards.some(c=>c.active&&c.weight>0);
}
async function seasonCall(current,data){
 const response=await fetch(cfg.url+'/functions/v1/gacha-season-management',{method:'POST',headers:{apikey:cfg.publishableKey,Authorization:'Bearer '+current.access_token,'Content-Type':'application/json'},body:JSON.stringify(data),cache:'no-store'});
 const r=await response.json();
 if(!response.ok||!r.ok)throw Error(seasonErrors[r.error]||'A művelet nem sikerült. Ellenőrizd az állapotot, mielőtt újra próbálod.');
 return r.result;
}
async function refreshFinalBackups(){
 const current=session;if(!current)return;
 const rows=await api('/rest/v1/gacha_backups?kind=eq.final&select=id,season,created_at&order=season.desc',current.access_token);
 if(session!==current)return;
 const host=$('final-backups');host.replaceChildren();
 if(!rows.length){host.textContent='Még nincs lezárt szezon.';return;}
 for(const r of rows){
  const button=document.createElement('button');button.className='button';button.type='button';
  button.textContent=seasonLabel(r.season)+' · Final backup JSON';
  button.onclick=()=>adminAction(async(token,who)=>{const a=await api('/rest/v1/gacha_backups?id=eq.'+encodeURIComponent(r.id)+'&select=snapshot',token);if(session===who&&a[0])downloadJson(a[0].snapshot,'season-'+seasonNumber(r.season)+'-final-backup.json');});
  host.append(button);
 }
}
async function runSeasonAction(id,fn){
 const current=session,button=$(id),status=$('season-message');if(!current||button.disabled)return;
 button.disabled=true;try{await authorize(current);if(session!==current)return;await fn(current,status);}catch(e){if(session===current)status.textContent=e.message||'Sikertelen művelet.';}finally{if(session===current)button.disabled=id==='season-activate'&&(!cards.some(c=>c.active&&c.weight>0)||seasonStatus!=='draft');}
}
$('season-finalize').addEventListener('click',()=>runSeasonAction('season-finalize',async(current,status)=>{
 if(seasonStatus!=='active'||!$('pause-confirm').checked)throw Error('Erősítsd meg, hogy a húzások leálltak és még nem volt reset.');
 const number=Number($('next-number').value),title=$('next-title').value.trim(),old=activeSeason;
 if(!Number.isInteger(number)||number<=seasonNumber(old)||number>9999||!title||title.length>100)throw Error('Adj meg nagyobb, egész szezon számot és kollekciónevet.');
 if(!confirm(seasonLabel(old)+' végleges mentése és lezárása, majd Season '+number+' előkészítése. A lezárás nem visszavonható. Folytatod?'))return;
 status.textContent='Végleges mentés és archiválás…';
 const r=await seasonCall(current,{action:'rollover',season:old,number,title,confirm:true});
 if(session!==current)return;
 $('auto-code').value='';$('auto-copy').disabled=true;$('bridge-code').value='';$('bridge-copy').disabled=true;
 status.textContent='Lezárva: '+r.users+' gyűjtő, '+r.total+' kártya. Season '+r.new_season+' előkészítve. Csak most végezd el a StreamElements resetet.';
 await show(current).catch(()=>{status.textContent+=' A nézethez jelentkezz be újra.';});
}));
function parseNewCards(data){
 const rows=[];
 if(Array.isArray(data)||Array.isArray(data?.cards)){
  for(const c of (Array.isArray(data)?data:data.cards)){
   const image=c.source_image??c.image??null;
   rows.push({card_id:Number(c.card_id??c.id),name:String(c.name??''),stars:Number(c.stars),weight:Number(c.weight),source_image:image,active:c.active===undefined?!!image:c.active===true});
  }
 }else{
  const count=Number(data?.totalCards);
  if(!Number.isInteger(count)||count<1||count>51)throw Error('A DATA totalCards mezője hiányzik vagy hibás.');
  for(let i=1;i<=count;i++){
   const image=data['card'+i+'Image']||null,weight=Number(data['card'+i+'Percentage']??0),stars=Number(data['card'+i+'Stars']??(i===51?6:NaN));
   rows.push({card_id:i,name:String(data['card'+i+'Name']|| (i===51?'Secret 6★ Card':'')),stars,weight,source_image:image,active:!!image});
  }
 }
 if(!rows.length||rows.length>51||new Set(rows.map(c=>c.card_id)).size!==rows.length||rows.some(c=>!Number.isInteger(c.card_id)||c.card_id<1||c.card_id>51||!c.name.trim()||!Number.isInteger(c.stars)||c.stars<1||c.stars>6||!Number.isFinite(c.weight)||c.weight<0||(c.active&&!/^https:\/\/cdn\.streamelements\.com\/uploads\/[A-Za-z0-9_-]+\.(png|webp|jpg|jpeg)$/.test(c.source_image||''))||(!c.active&&c.weight!==0)))throw Error('Érvénytelen vagy hiányos kártyakatalógus.');
 return rows;
}
$('season-import').addEventListener('click',()=>runSeasonAction('season-import',async(current,status)=>{
 if(seasonStatus!=='draft')throw Error('Csak előkészítés alatt álló szezonhoz importálható katalógus.');
 const f=$('season-catalog-file').files[0];if(f&&f.size>1000000)throw Error('A fájl túl nagy.');
 const raw=f?await f.text():$('season-catalog-text').value;
 if(raw.length>1000000)throw Error('A JSON túl nagy.');
 const rows=parseNewCards(JSON.parse(raw));
 if(!confirm(rows.filter(c=>c.active).length+' aktív kártya importálása a '+seasonLabel(activeSeason)+' szezonhoz?'))return;
 const n=await seasonCall(current,{action:'catalog',season:activeSeason,cards:rows});
 if(session!==current)return;
 $('season-catalog-text').value='';$('season-catalog-file').value='';status.textContent=n+' kártyahely mentve.';
 await show(current);
}));
$('season-activate').addEventListener('click',()=>runSeasonAction('season-activate',async(current,status)=>{
 if(seasonStatus!=='draft'||!$('reset-confirm').checked)throw Error('Erősítsd meg a StreamElements resetet és az új készletet.');
 if(!confirm(seasonLabel(activeSeason)+' aktiválása üres gyűjteményekkel és ranglistával?'))return;
 const r=await seasonCall(current,{action:'activate',season:activeSeason,resetConfirmed:true});
 if(session!==current)return;
 status.textContent='Season '+r.season+' aktív. Generálj új Auto Sync Key-t; a képek archiválásához indítsd a GitHub képkonvertálót.';
 await show(current);
}));

const discLabels={
  enabled:'Közösségi felfedezés engedélyezése',progress:'Felfedezési folyamatjelző megjelenítése',
  show_first:'Első felfedező megjelenítése',recent:'Legutóbbi felfedezések megjelenítése',
  board:'Felfedezők ranglistájának megjelenítése',reveal_end:'Összes kártya felfedése a szezon végén'
};
function clearDiscovery(){
  $('disc-controls').disabled=true;
  $('disc-key').value='';
  $('disc-card').replaceChildren();
  $('disc-options').replaceChildren();
  $('disc-state').textContent='';
}
function discCall(token,season,action,data={}){
  return api('/rest/v1/rpc/discovery_admin',token,{method:'POST',
    body:JSON.stringify({p_season:season,p_action:action,p_data:data})});
}
function showStats(r){
  $('disc-state').textContent=seasonNumber(r.season)+'. szezon (azonosító: '+r.season+') · '+r.found+'/'+r.total+' · '+Number(r.percent).toLocaleString('hu-HU')+
    '% · Kézi felfedés: '+r.manual.length+' · Privát képek: '+r.private_images.length;
}
async function loadDiscovery(current,s){
  if(s.status!=='active'){$('disc-state').textContent='Az aktiválás után elérhető.';return;}
  try{
    const r=await discCall(current.access_token,s.season,'read');
    if(current!==session||activeSeason!==s.season)return;
    for(const [key,title] of Object.entries(discLabels)){
      const label=document.createElement('label'),input=document.createElement('input');
      input.type='checkbox';input.id='disc-'+key;input.checked=r.settings[key];
      label.append(input,title);$('disc-options').append(label);
    }
    for(const c of cards.filter(c=>c.active))$('disc-card').add(new Option(c.id+' · '+c.name,c.id));
    showStats(r);$('disc-controls').disabled=false;
  }catch{if(session===current)$('disc-state').textContent='A közösségi felfedezés nem érhető el.';}
}
async function privateWebp(card){
  const res=await fetch(card.source,{cache:'no-store',redirect:'error',signal:AbortSignal.timeout(15000)});
  if(!res.ok)throw Error('Image unavailable');
  const bitmap=await createImageBitmap(await res.blob());
  const scale=Math.min(1,384/bitmap.width,512/bitmap.height);
  const canvas=document.createElement('canvas');
  canvas.width=Math.max(1,Math.round(bitmap.width*scale));
  canvas.height=Math.max(1,Math.round(bitmap.height*scale));
  canvas.getContext('2d').drawImage(bitmap,0,0,canvas.width,canvas.height);bitmap.close();
  const url=canvas.toDataURL('image/webp',0.85);
  if(!url.startsWith('data:image/webp;base64,'))throw Error('WebP required');
  return url.split(',')[1];
}
$('disc-copy').onclick=async()=>{
  if(!$('disc-key').value)return;
  try{await navigator.clipboard.writeText($('disc-key').value);$('disc-state').textContent='Kulcs másolva.';}
  catch{$('disc-key').select();}
};
$('disc-controls').addEventListener('click',e=>{
  const button=e.target.closest('button[data-action]');
  if(!button||$('disc-controls').disabled)return;
  const action=button.dataset.action,season=activeSeason,card=$('disc-card');
  const label=button.textContent+(action==='reveal'?' · '+card.selectedOptions[0]?.text:'');
  if(!['recalculate','export'].includes(action)&&!confirm(seasonNumber(season)+'. szezon · '+label+'?'+
    (action==='key'?' A régi eseménykulcs érvényét veszti.':'')+
    (action==='settings'&&!$('disc-enabled').checked?' Minden lap látható lesz.':'')))return;
  const data=Object.fromEntries(Object.keys(discLabels).map(k=>[k,$('disc-'+k).checked]));
  data.id=Number(card.value);
  adminAction(async(token,current)=>{
    if(season!==activeSeason||$('disc-controls').disabled)return;
    const valid=()=>session===current&&season===activeSeason;
    $('disc-controls').disabled=true;
    try{
      let result;
      if(action==='archive'){
        result=await discCall(token,season,'read');
        for(const c of cards.filter(c=>c.active&&!result.private_images.includes(Number(c.id)))){
          if(!valid())return;
          $('disc-state').textContent='Privát mentés · '+c.id;
          const webp=await privateWebp(c);
          if(!valid())return;
          result=await discCall(token,season,action,{id:Number(c.id),source:c.source,webp});
        }
      }else result=await discCall(token,season,action,data);
      if(!valid())return;
      if(action==='key'){
        $('disc-key').value=result.key;
        $('disc-state').textContent='Másold ki az új kulcsot most. Belső szezonazonosító: '+season;
        return;
      }
      if(action==='disable_key')$('disc-key').value='';
      if(action==='export')downloadJson(result,'discovery-season-'+seasonNumber(season)+'.json');
      showStats(result);
    }catch{if(valid())$('disc-state').textContent='A művelet nem sikerült. A már mentett képek megmaradtak. Próbáld újra.';}
    finally{if(valid())$('disc-controls').disabled=false;}
  });
});
