// Private StreamElements widget only. Configure once, before the first live draw.
// Call capture() before updating the two collection maps, commit() only after success.
function createCherryDiscovery({url,publishableKey,season,eventKey}) {
  const claimed=new Set();
  let queue=Promise.resolve();
  return function capture({cardId,twitchId,displayName,source,revealedCardsByUser,revealedCountsByUser}){
    const id=Number(cardId);
    const skip=()=>{};
    if(!Number.isInteger(id)||id<1||claimed.has(id))return skip;
    const map=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
    if(!map(revealedCardsByUser)||!map(revealedCountsByUser))return skip;
    if(Object.values(revealedCardsByUser).some(ids=>!Array.isArray(ids)||ids.some(v=>Number(v)===id))||
       Object.values(revealedCountsByUser).some(counts=>!map(counts)||Object.keys(counts).some(k=>Number(k)===id&&Number(counts[k])>0)))return skip;
    const body=JSON.stringify({p_season:season,p_key:eventKey,p_card:id,p_source:source,
      p_twitch:String(twitchId),p_name:displayName,p_at:new Date().toISOString()});
    return function commit(){
      if(claimed.has(id))return;
      claimed.add(id);
      if(!/^[1-9]\d{0,19}$/.test(String(twitchId))||!String(displayName??'').trim()||
         !['normal','premium'].includes(source))return;
      queue=queue.then(async()=>{
        for(const delay of [0,1500,5000]){
          if(delay)await new Promise(resolve=>setTimeout(resolve,delay));
          try{
            const res=await fetch(url+'/rest/v1/rpc/discovery_open',{method:'POST',
              headers:{apikey:publishableKey,'Content-Type':'application/json'},
              body,cache:'no-store',signal:AbortSignal.timeout(6000)});
            if(res.ok&&await res.json()===true)return;
            if(res.ok||res.status===401||res.status===403)break;
          }catch{/* Retry the same event, never a later owner. */}
        }
        console.warn('Discovery event unavailable. Collection sync remains active.');
      });
      return queue;
    };
  };
}
