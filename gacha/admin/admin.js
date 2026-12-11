'use strict';
const $=id=>document.getElementById(id);
const cfg=window.GACHA_ADMIN_CONFIG||{};
const configured=/^https:\/\/[a-z0-9]+\.supabase\.co$/.test(cfg.url||'')&&/^sb_publishable_/.test(cfg.publishableKey||'')&&typeof cfg.adminEmail==='string'&&cfg.adminEmail.includes('@');
let session=null;
const cards=(window.CHERRY_GACHA?.cards||[]).filter(c=>c.season===3);
const loginStatus=$('login-status');
const fmt=c=>Number.isFinite(c.dropChance)?c.dropChance.toLocaleString('hu-HU',{minimumFractionDigits:3,maximumFractionDigits:3})+'%':'—';
async function api(path,token,options={}){
  const res=await fetch(cfg.url+path,{...options,headers:{apikey:cfg.publishableKey,'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{})},cache:'no-store'});
  if(!res.ok)throw Error('Request rejected');
  return res.json();
}
function lock(message){session=null;$('dashboard').hidden=true;$('login').hidden=false;$('password').value='';loginStatus.textContent=message;}
function show(data){
  session=data;$('login').hidden=true;$('dashboard').hidden=false;
  $('card-count').textContent=String(cards.length);
  $('catalog-rows').replaceChildren(...cards.map(c=>{const row=document.createElement('tr');for(const v of [c.id,c.name,'★'.repeat(c.stars),fmt(c)]){const td=document.createElement('td');td.textContent=v;row.append(td)}return row}));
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
  let data;
  try{
    if($('username').value.trim().toLowerCase()!=='admin')throw Error('Invalid login');
    data=await api('/auth/v1/token?grant_type=password',null,{method:'POST',body:JSON.stringify({email:cfg.adminEmail,password:$('password').value})});
    await authorize(data);$('password').value='';show(data);
  }catch{if(data?.access_token)await api('/auth/v1/logout',data.access_token,{method:'POST'}).catch(()=>{});lock('Sikertelen bejelentkezés vagy nincs admin jogosultság.')}
  finally{$('login-button').disabled=!configured;}
});
$('logout').addEventListener('click',()=>{const token=session?.access_token;lock('Kijelentkezve.');if(token)api('/auth/v1/logout',token,{method:'POST'}).catch(()=>{});});
$('export').addEventListener('click',async()=>{if(!session)return;try{await authorize(session);}catch{lock('A munkamenet lejárt. Jelentkezz be újra.');return;}const url=URL.createObjectURL(new Blob([JSON.stringify({season:3,cards},null,2)],{type:'application/json'}));const a=document.createElement('a');a.href=url;a.download='season-3-catalog.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);});
