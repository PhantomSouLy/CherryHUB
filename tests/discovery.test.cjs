// Run from the repository root with node --test tests/discovery.test.cjs
const {test}=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm');
const read=path=>require('node:fs').readFileSync(path,'utf8');
test('one committed event per card, retry, premium, missing identity and old owners',async()=>{
  const sent=[];
  const env={AbortSignal,setTimeout:fn=>fn(),fetch:async(url,opt)=>{
    sent.push(JSON.parse(opt.body));
    if(sent.length===1)throw Error('offline');
    return {ok:true,json:async()=>true};
  }};
  const capture=vm.runInNewContext(read('gacha/tools/discovery-widget.js')+';createCherryDiscovery({season:4})',env);
  const event={cardId:1,twitchId:'1234',displayName:'Test',source:'normal',revealedCardsByUser:{},revealedCountsByUser:{}};
  const first=capture(event),second=capture({...event,twitchId:'2345'});
  await Promise.all([first(),second()]);
  await capture({...event,source:'premium',cardId:5})();
  await capture({...event,cardId:6,twitchId:null})();
  await capture({...event,cardId:7,revealedCardsByUser:{previous:['7']}})();
  await capture({...event,cardId:8,revealedCountsByUser:{previous:{8:2}}})();
  assert.equal(sent.length,3);assert.deepEqual(sent[0],sent[1]);
  assert.equal(sent[0].p_twitch,'1234');assert.equal(sent[2].p_source,'premium');
});
class Node {
  constructor(tag){Object.assign(this,{tag,children:[],dataset:{},style:{},textContent:'',value:'',classList:{add(){}}});}
  addEventListener(){} setAttribute(){} removeAttribute(){}
  append(...items){this.children.push(...items)}
  replaceChildren(...items){this.children=items}
  get childElementCount(){return this.children.length}
  querySelector(tag){return this.children.find(x=>x.tag===tag)}
  get text(){return this.textContent+this.children.map(x=>x.text).join(' ')}
}
for(const width of [375,1440])test('gallery logic with simulated media query '+width,async()=>{
  const ids=new Map(Array.from(read('gacha/index.html').matchAll(/ id="([^"]+)"/g),m=>[m[1],new Node(m[1])]));
  const get=id=>ids.get(id);
  get('star-filter').value='all';
  const empty=[1,1,2,3,4,5,6].map(stars=>({hidden:true,stars}));
  const season={season:4,status:'active',cards:empty,leaders:[],settings:{progress:true,recent:true,board:true}};
  const env=vm.createContext({document:{getElementById:get,createElement:t=>new Node(t),documentElement:new Node('html'),
    querySelector(){},querySelectorAll:()=>[],addEventListener(){}},
    matchMedia:q=>({matches:width<760&&q.includes('max-width')}),window:{scrollTo(){},addEventListener(){},GACHA_ADMIN_CONFIG:{url:'mock',publishableKey:'mock'}},
    location:{hash:'#cards'},setInterval(){},AbortSignal,fetch:async url=>({ok:true,json:async()=>url.endsWith('discovery_catalog')?[season]:[]})});
  vm.runInContext(read('gacha/gacha.js'),env);
  await new Promise(resolve=>setImmediate(resolve));
  const refresh=()=>vm.runInContext('catalogFetchedAt=0;refreshPublicCatalog()',env);
  const gallery=get('card-gallery'),panel=get('community');
  assert.equal(gallery.children.length,7);
  assert.ok(gallery.children.every(n=>n.disabled&&!n.dataset.cardId&&n.text.includes('?')&&!JSON.stringify(n).includes('"src"')));
  assert.match(panel.text,/0 \/ 7/);
  season.cards=empty.map((c,i)=>({...c,hidden:false,name:'Card'+i,card_id:i+1,source_image:'image',found:true,chance:10,
    kind:i?'snapshot':'normal',first:i?null:'Cherry',at:new Date(1000+i).toISOString()}));
  season.leaders=[{name:'Cherry',rank:1,total:1,rarity:{1:1}}];
  await refresh();
  assert.match(panel.text,/100%/);assert.match(get('detail-description').text,/Cherry/);
  assert.equal(get('disc-recent').children.length,6);
  vm.runInContext("location.hash='#discovery';renderView()",env);
  assert.equal(get('view-discovery').hidden,false);
  assert.equal(get('view-cards').hidden,true);
  assert.equal(get('page-title').textContent,'Kártya felfedezés');
  assert.equal(get('discovery-board').querySelector('ol').children[0].dataset.place,'1');
  vm.runInContext("location.hash='#cards';renderView()",env);
  assert.equal(get('view-discovery').hidden,true);
  assert.match(get('discovery-board').text,/Cherry/);
  get('star-filter').value='5';vm.runInContext('renderCards()',env);
  assert.equal(gallery.children.length,1);
  season.settings=null;season.cards=empty;await refresh();
  assert.ok(panel.hidden);assert.equal(get('detail-card').children.length,0);
  assert.equal(gallery.children.length,1);assert.ok(gallery.children[0].disabled);
});
