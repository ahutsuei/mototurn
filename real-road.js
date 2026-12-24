'use strict';
window.RealRoad=(()=>{
const HOME={name:'雲科大',detail:'預設起點',at:[120.534101,23.69614]},WAIT=6;
// 各階段的底色、文字色、重點色；橘色只用在停等
const COLORS={right:['#92FF5F','#0F3B27','#0F3B27'],enter:['#BFF2F0','#0F3B27','#0F3B27'],wait:['#0F3B27','#F7F9F7','#FF7036'],go:['#92FF5F','#0F3B27','#0F3B27']};
const $=id=>document.getElementById(id);
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';');
const json=async url=>{const r=await fetch(url);if(!r.ok)throw Error('資料載入失敗');return r.json();};
const mapData=json('data/douliu-map.json');mapData.catch(()=>{});
let dest=null,routeCache={},query='',results=[],searchNo=0;
let map=null,marker=null,trip=null,epoch=0,frame=0,last=0;
let s=0,playing=false,mode='full',follow=true,waitLeft=0,waited=null,shown='',simIndex=0;

/* ---------- 搜尋路段與店名 ---------- */
const localPlaces=mapData.then(d=>{
  const found=new Map();
  for(const f of d.features){
    const {name,kind}=f.properties;if(!name)continue;
    let c=f.geometry.coordinates;while(Array.isArray(c[0][0]))c=c[0];
    const old=found.get(name);
    if(!old||(kind==='road'&&c.length>old.size))found.set(name,{name,detail:kind==='road'?'路段':kind==='park'?'公園':'建築',at:c[Math.floor(c.length/2)],size:c.length});
  }
  return [...found.values()];
});
localPlaces.catch(()=>{});
const CATEGORIES={cafe:['咖啡','[amenity=cafe]'],food:['餐廳','[amenity=restaurant]'],store:['超商','[shop=convenience]'],market:['超市','[shop=supermarket]'],fuel:['加油站','[amenity=fuel]'],hospital:['醫院','[amenity=hospital]']};
const STATION_PLACE={name:'斗六火車站',at:[120.540993,23.711082],preset:true};
const PICKS=['雲林縣文化中心','龍潭健康公園','環球中華影城','斗六棒球場','雲林溪美食廣場'];
const RECENT_KEY='mototurn-real-recents';
const START_KEY='mototurn-start';
const goodPlace=p=>p&&typeof p.name==='string'&&Array.isArray(p.at)&&p.at.length===2&&p.at.every(Number.isFinite);
let start=HOME,choosingStart=false;
try{const v=JSON.parse(localStorage.getItem(START_KEY)||'null');if(goodPlace(v))start=v;}catch{}
const isHome=()=>start.at.join()===HOME.at.join();
const around=r=>[start.at[0]-r,start.at[1]+r,start.at[0]+r,start.at[1]-r].map(n=>n.toFixed(4)).join();
function setStart(p,next='home'){
  start={name:p.name,detail:p.detail||'',at:p.at};choosingStart=false;query='';results=[];category=null;categoryCache={};simIndex=0;
  // 目前位置只用在這一次，不存進瀏覽器
  try{p.live?localStorage.removeItem(START_KEY):localStorage.setItem(START_KEY,JSON.stringify(start));}catch{}
  go(next);toast('起點已設為'+start.name);
}
function useLocation(){
  if(!navigator.geolocation){toast('這個瀏覽器不支援定位');return;}
  toast('正在取得目前位置…');
  navigator.geolocation.getCurrentPosition(p=>setStart({name:'目前位置',at:[Number(p.coords.longitude.toFixed(6)),Number(p.coords.latitude.toFixed(6))],live:true}),
    e=>toast(e.code===1?'沒有定位權限，請在瀏覽器設定允許':'暫時無法定位，請改用搜尋'),{enableHighAccuracy:true,timeout:12000,maximumAge:30000});
}
let category=null,categoryCache={},picks=[STATION_PLACE],shownPlaces=[],recents=[];
try{const v=JSON.parse(localStorage.getItem(RECENT_KEY)||'[]');if(Array.isArray(v))recents=v.filter(p=>p&&typeof p.name==='string'&&Array.isArray(p.at)&&p.at.length===2&&p.at.every(Number.isFinite)).slice(0,3);}catch{}
function saveRecents(){try{localStorage.setItem(RECENT_KEY,JSON.stringify(recents));}catch{}}
localPlaces.then(all=>{picks=[STATION_PLACE,...PICKS.map(n=>all.find(p=>p.name===n)).filter(Boolean)];if(!query.trim()&&!category)showResults();},()=>{});
const metres=p=>Math.hypot((p.at[0]-start.at[0])*101900,(p.at[1]-start.at[1])*110700);
const away=p=>{const m=metres(p);return '直線 '+(m<1000?Math.round(m/10)*10+' 公尺':(m/1000).toFixed(1)+' 公里');};
function fromOsm(x,fallback){
  const parts=x.display_name.split(', ');if(x.name)parts.shift();
  const number=/^\d[\d;,-]*$/.test(parts[0])?parts.shift():'';
  return {name:x.name||fallback,detail:(parts[0]||'')+(number?number.split(';')[0]+'號':''),at:[Number(x.lon),Number(x.lat)]};
}
const osmSearch=(q,limit,box)=>json(`https://nominatim.openstreetmap.org/search?format=jsonv2&limit=${limit}${box?'&bounded=1&viewbox='+box:'&countrycodes=tw'}&accept-language=zh-TW&q=${encodeURIComponent(q)}`);
function card(){
  return `<style>.rr-search{display:flex;gap:8px;margin:18px 22px 14px}#rrResults{padding:0 22px}.rr-search input{flex:1;min-width:0;border:1px solid #B9D0BF;border-radius:14px;padding:14px;font:inherit;font-size:16px;background:#fff;color:#0F3B27}.rr-search button{border:0;border-radius:14px;padding:0 18px;background:#92FF5F;color:#0F3B27;font:inherit;font-size:15px;font-weight:600}.rr-chips{display:grid;grid-template-columns:repeat(3,1fr);gap:8px;padding:0 22px 6px}.rr-chips button{border:0;border-radius:12px;padding:11px 4px;background:#CFF1D2;color:#0F3B27;font-size:14px}.rr-chips button[aria-pressed=true]{background:#0F3B27;color:#92FF5F;font-weight:600}.rr-head{font-size:15px;margin:18px 0 8px;color:#0F3B27}.rr-grid{display:grid;grid-template-columns:1fr 1fr;gap:9px}.rr-tile{text-align:left;border:1px solid #DAE7DC;border-radius:14px;background:#fff;padding:13px 12px;min-width:0}.rr-tile strong,.rr-row strong{display:block;font-size:15px;color:#0F3B27}.rr-tile small,.rr-row small,.rr-note{font-size:12px;color:#587265;line-height:1.6}.rr-row{display:block;width:100%;text-align:left;border:0;border-bottom:1px solid #DAE7DC;background:none;padding:12px 4px;font:inherit;cursor:pointer}.rr-start{display:flex;align-items:center;gap:11px;width:calc(100% - 44px);margin:4px 22px 0;text-align:left;border:1px solid #DAE7DC;border-radius:14px;background:#fff;padding:12px 14px;color:#0F3B27}.rr-start i{width:12px;height:12px;border-radius:50%;background:#92FF5F;border:3px solid #0F3B27;flex:none}.rr-start span{flex:1;min-width:0}.rr-start small{display:block;font-size:12px;color:#587265}.rr-start strong{display:block;font-size:15px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.rr-start em{font-style:normal;font-size:13px;font-weight:600;flex:none}.rr-start[aria-expanded=true]{border-color:#0F3B27;box-shadow:inset 0 0 0 1px #0F3B27}</style><button class="rr-start" id="rrStart" aria-expanded="${choosingStart}"><i></i><span><small>起點</small><strong>${esc(start.name)}</strong></span><em>${choosingStart?'取消':'更換'}</em></button><form class="rr-search" id="rrForm" role="search"><input id="rrQuery" type="search" value="${esc(query)}" placeholder="${choosingStart?'搜尋起點：地址、路名、店名':'搜尋目的地：路名或店名'}" aria-label="${choosingStart?'搜尋起點':'搜尋目的地'}" autocomplete="off"><button>搜尋</button></form><div class="rr-chips" role="group" aria-label="附近店家分類">${Object.entries(CATEGORIES).map(([id,[name]])=>`<button data-category="${id}" aria-pressed="${id===category}">${name}</button>`).join('')}</div><div id="rrResults" aria-live="polite">${resultHtml()}</div>`;
}
function resultHtml(note=''){
  shownPlaces=[];
  const item=(p,tile)=>{const i=shownPlaces.push(p)-1;return `<button class="${tile?'rr-tile':'rr-row'}" data-pick="${i}"><strong>${esc(p.name)}</strong><small>${tile?'':p.detail?esc(p.detail)+' · ':''}${away(p)}</small></button>`;};
  if(query.trim())return results.map(p=>item(p)).join('')+`<p class="rr-note">${note||'按「搜尋」可查詢店名 · © OpenStreetMap'}</p>`;
  if(category){
    const list=categoryCache[category]||[];
    return `<h3 class="rr-head">離${esc(start.name)}最近的${CATEGORIES[category][0]}</h3>`+list.map(p=>item(p)).join('')+`<p class="rr-note">${note||(list.length?'© OpenStreetMap，可能不含所有店家':'載入中…')}</p>`;
  }
  if(choosingStart)return `<button class="rr-row" id="rrLocate"><strong>使用目前位置</strong><small>需允許定位；座標只傳給地圖服務規劃路線</small></button>`+[HOME,{...STATION_PLACE,preset:false},...recents].filter(p=>p.at.join()!==start.at.join()).map(p=>item(p)).join('')+`<p class="rr-note">也可以到地圖頁點任一處，選「從這裡出發」。</p>`;
  return (recents.length?`<h3 class="rr-head">最近查看</h3>`+recents.map(p=>item(p)).join(''):'')+`<h3 class="rr-head">推薦目的地</h3><div class="rr-grid">${picks.map(p=>item(p,true)).join('')}</div><p class="rr-note">也可以到地圖頁，點任一處直接前往。</p>`;
}
function showResults(note){if($('rrResults'))$('rrResults').innerHTML=resultHtml(note);document.querySelectorAll('[data-category]').forEach(b=>b.setAttribute('aria-pressed',b.dataset.category===category));}
async function searchLocal(){
  category=null;const no=++searchNo,q=query.trim().toLowerCase();
  const all=await localPlaces.catch(()=>[]);if(no!==searchNo)return;
  results=q?all.filter(p=>p.name.toLowerCase().includes(q)).sort((a,b)=>a.name.length-b.name.length).slice(0,6):[];showResults();
}
async function searchShops(){
  if(!query.trim())return;
  await searchLocal();const no=++searchNo;showResults('搜尋店家中…');
  try{
    const list=await osmSearch(query.trim(),8,around(.055));
    if(no!==searchNo)return;
    let shops=list.filter(x=>x.category!=='highway').map(x=>fromOsm(x,query.trim()));
    if(!shops.length&&!results.length){
      const wide=await osmSearch(query.trim(),8,'');if(no!==searchNo)return;
      shops=wide.map(x=>{const p=fromOsm(x,query.trim()),city=x.display_name.split(', ').find(s=>/[縣市]$/.test(s)&&s!==p.name)||'';return {...p,detail:p.detail===city?city:city+p.detail};});
    }
    const names=new Set(shops.map(p=>p.name));
    results=[...shops,...results.filter(p=>!names.has(p.name))];
    showResults(results.length?'':'找不到符合的路段或店家，請換個關鍵字。');
  }catch{if(no===searchNo)showResults('店名搜尋暫時無法使用，仍可搜尋路段。');}
}
async function pickCategory(id){
  const no=++searchNo;query='';if($('rrQuery'))$('rrQuery').value='';
  category=category===id?null:id;showResults();
  if(!category||categoryCache[id])return;
  try{
    const list=(await osmSearch(CATEGORIES[id][1],40,around(.027))).filter(x=>x.name).map(x=>fromOsm(x)).sort((a,b)=>metres(a)-metres(b)).slice(0,8);
    if(list.length)categoryCache[id]=list;
    if(no===searchNo)showResults(list.length?'':'附近沒有找到資料。');
  }catch{if(no===searchNo)showResults('暫時無法載入，請稍後再試。');}
}
document.addEventListener('input',e=>{if(e.target.id==='rrQuery'){query=e.target.value;searchLocal();}});
document.addEventListener('submit',e=>{if(e.target.id==='rrForm'){e.preventDefault();searchShops();}});
document.addEventListener('click',e=>{
  const chip=e.target.closest?.('[data-category]');if(chip){pickCategory(chip.dataset.category);return;}
  if(e.target.closest?.('#rrStart')){choosingStart=!choosingStart;query='';results=[];category=null;go('home');if(choosingStart)$('rrQuery').focus();return;}
  if(e.target.closest?.('#rrLocate')){useLocation();return;}
  const b=e.target.closest?.('[data-pick]');if(!b)return;
  const p=shownPlaces[b.dataset.pick];if(!p)return;
  if(choosingStart)setStart(p);else choose(p);
});
function choose(p){
  if(metres(p)<40){toast('目的地就在起點旁邊，請選別的地方');return;}
  if(!p.preset){recents=[{name:p.name,detail:p.detail,at:p.at},...recents.filter(x=>x.at.join()!==p.at.join())].slice(0,3);saveRecents();}
  dest=p.preset?null:p;simIndex=0;go('map');
}

/* ---------- 收藏真實地點 ---------- */
const FAV_KEY='mototurn-real-favorites',STATION={name:'斗六火車站',detail:'預設路線 · 2.1 公里',preset:true};
const idOf=p=>p.preset?'preset':p.at.join();
let saved=[];
try{const v=JSON.parse(localStorage.getItem(FAV_KEY)||'[]');if(Array.isArray(v))saved=v.filter(p=>p&&typeof p.name==='string'&&(p.preset||(Array.isArray(p.at)&&p.at.length===2&&p.at.every(Number.isFinite))));}catch{}
const isSaved=p=>saved.some(x=>idOf(x)===idOf(p));
const favText=()=>isSaved(dest||STATION)?'★ 已收藏':'☆ 收藏';
function store(){try{localStorage.setItem(FAV_KEY,JSON.stringify(saved));}catch{}}
function toggleSaved(p){
  const had=isSaved(p);
  saved=had?saved.filter(x=>idOf(x)!==idOf(p)):[{name:p.name,detail:p.detail,...(p.preset?{preset:true}:{at:p.at})},...saved];
  store();toast(had?'已取消收藏':'已收藏'+p.name);
}
function favoritesView(){
  const demo=M.places.filter(p=>preferences.favorites.includes(p.id));
  const rows=saved.map((p,i)=>`<div class="rr-fav"><button class="rr-row" data-fav-open="${i}"><strong>${esc(p.name)}</strong><small>${esc(p.detail)}</small></button><button class="muted-button" data-fav-remove="${i}" aria-label="移除收藏${esc(p.name)}">移除</button></div>`).join('');
  return `<style>.rr-favs{padding:0 22px}.rr-fav{display:flex;align-items:center;border-bottom:1px solid #DAE7DC}.rr-fav .rr-row{flex:1;min-width:0;text-align:left;border:0;background:none;padding:14px 4px;font:inherit;cursor:pointer}.rr-fav strong{display:block;font-size:15px;color:#0F3B27}.rr-fav small{font-size:12px;color:#587265}</style><section class="view with-tabs">${heading('收藏地點')}<div class="rr-favs">${rows}</div>${demo.length?`<div class="place-list">${placeRows(demo)}</div>`:''}${saved.length||demo.length?'':`<div class="empty">${icon('star')}<br>還沒有收藏的地點。<br>搜尋目的地後，在地圖頁點「收藏」。</div>`}</section>${tabs('favorites')}`;
}
const useFavorites=()=>{window.favorites=favoritesView;};
if(typeof window.favorites==='function')useFavorites();else document.addEventListener('DOMContentLoaded',useFavorites);
document.addEventListener('click',e=>{
  const hit=n=>e.target.closest?.(`[${n}]`);
  if(hit('data-fav-toggle')){toggleSaved(dest||STATION);hit('data-fav-toggle').textContent=favText();}
  else if(hit('data-fav-open')){const p=saved[hit('data-fav-open').dataset.favOpen];if(p){dest=p.preset?null:p;simIndex=0;go('map');}}
  else if(hit('data-fav-remove')){const p=saved[hit('data-fav-remove').dataset.favRemove];if(p){toggleSaved(p);render();}}
  else if(hit('data-action="reset-saved"')){saved=[];store();recents=[];saveRecents();}
});

/* ---------- 待轉規定：人工查證的路口資料 ---------- */
let junctions=[];
const junctionData=json('data/junctions.json?v=2').then(d=>{junctions=d.junctions;}).catch(()=>{});
const survey=()=>{try{return JSON.parse(localStorage.getItem('mototurn-survey')||'{}')||{};}catch{return {};}};
// 回傳 required 需待轉、optional 皆可、direct 可直接左轉；沒有資料時為 null
function ruleFor([lat,lon],heading){
  const mine=survey();let best=null,gap=50;
  for(const j of junctions){
    const m=Math.hypot((j.at[0]-lon)*101900,(j.at[1]-lat)*110700);if(m>=gap)continue;
    const a=j.approaches.find(a=>Math.abs((a.heading-heading+540)%360-180)<40);if(a){best=a;gap=m;}
  }
  const status=best&&(mine[best.id]?.status||best.status);
  return ['required','optional','direct'].includes(status)?status:null;
}

/* ---------- 路線與待轉路徑 ---------- */
function decodeShape(text){
  const out=[];let i=0,lat=0,lon=0;
  const read=()=>{let shift=0,value=0,b;do{b=text.charCodeAt(i++)-63;value|=(b&31)<<shift;shift+=5;}while(b>=32);return value&1?~(value>>1):value>>1;};
  while(i<text.length){lat+=read();lon+=read();out.push([lon/1e6,lat/1e6]);}
  return out;
}
// Valhalla 機車模式：避開國道與快速公路
async function scooterRoute(at){
  const ORIGIN=start.at;
  const request={locations:[{lat:ORIGIN[1],lon:ORIGIN[0]},{lat:at[1],lon:at[0]}],costing:'motor_scooter',costing_options:{motor_scooter:{use_ferry:0}},units:'kilometers',language:'zh-TW'};
  const leg=(await json('https://valhalla1.openstreetmap.de/route?json='+encodeURIComponent(JSON.stringify(request)))).trip.legs[0];
  const coordinates=decodeShape(leg.shape),end=coordinates.at(-1);
  const steps=leg.maneuvers.map(m=>{
    const names=m.begin_street_names||m.street_names||[];
    return {name:names.find(n=>!/^\d/.test(n))||names[0]||'',index:m.begin_shape_index,type:m.type<=3?'depart':m.type<=6?'arrive':m.type<=8?'new name':m.type===26||m.type===27?'roundabout':'turn'};
  });
  // 起點離道路太近時，略過開頭幾公尺的無名路段
  if(steps.length>2&&leg.maneuvers[0].length<.03){
    const cut=steps[1].index;steps.shift();coordinates.splice(0,cut);
    steps.forEach(x=>{x.index-=cut;});steps[0].type='depart';
  }
  return {coordinates,steps,snap:Math.hypot((end[0]-at[0])*101900,(end[1]-at[1])*110700)};
}
function loadRoute(){
  const key=start.at.join()+'>'+(dest?dest.at.join():'preset');
  if(!routeCache[key]){
    routeCache[key]=dest||!isHome()?scooterRoute(dest?dest.at:STATION_PLACE.at):json('data/douliu-route.json');
    routeCache[key].catch(()=>delete routeCache[key]);
  }
  return routeCache[key];
}
const add=(p,u,a,v=[0,0],b=0)=>[p[0]+u[0]*a+v[0]*b,p[1]+u[1]*a+v[1]*b];
const unit=(a,b)=>{const d=Math.hypot(b[0]-a[0],b[1]-a[1])||1;return [(b[0]-a[0])/d,(b[1]-a[1])/d];};
const measure=p=>{const c=[0];for(let i=1;i<p.length;i++)c.push(c[i-1]+Math.hypot(p[i][0]-p[i-1][0],p[i][1]-p[i-1][1]));return c;};
function along(p,c,d){d=Math.max(0,Math.min(c.at(-1),d));let i=1;while(i<c.length-1&&c[i]<d)i++;const k=(d-c[i-1])/(c[i]-c[i-1]||1);return [p[i-1][0]+(p[i][0]-p[i-1][0])*k,p[i-1][1]+(p[i][1]-p[i-1][1])*k];}
function buildTrip(route){
  const [lon0,lat0]=route.coordinates[0],kx=111320*Math.cos(lat0*Math.PI/180),ky=110700;
  const toXY=c=>[(c[0]-lon0)*kx,(c[1]-lat0)*ky],toLL=p=>[lat0+p[1]/ky,lon0+p[0]/kx];
  const src=route.coordinates.map(toXY),cum=measure(src),total=cum.at(-1),roads=[],turns=[],path=[],guides=[];
  let from=0,done=-1;
  route.steps.forEach((step,k)=>{
    let i=step.index??from;
    if(step.index===undefined){const l=toXY(step.location);for(let j=from;j<src.length;j++){const gap=Math.hypot(src[j][0]-l[0],src[j][1]-l[1]);if(gap<Math.hypot(src[i][0]-l[0],src[i][1]-l[1])-.01)i=j;if(gap<1)break;}}
    from=i;const d=cum[i];if(step.type!=='arrive')roads.push([d,step.name||'未命名道路']);
    if(step.type==='arrive'){guides.push({d:total,name:'',text:'抵達目的地'});return;}
    if(!k)return;
    const J=src[i],u=unit(along(src,cum,d-20),J),n=unit(J,along(src,cum,d+20));
    const angle=Math.atan2(u[0]*n[1]-u[1]*n[0],u[0]*n[0]+u[1]*n[1])*180/Math.PI;
    const round=/roundabout|rotary/.test(step.type),size=Math.abs(angle),side=angle>0?'左':'右';
    if(!round&&size<25)return;
    const guide={d,name:step.name||'未命名道路',text:round?'進入圓環':size>150?'迴轉':size<50?'靠'+side:side+'轉'};guides.push(guide);
    if(round||step.type==='new name'||d-50<done||d+45>total||angle<40||angle>150)return;
    const rule=ruleFor(toLL(J),(Math.atan2(u[0],u[1])*180/Math.PI+360)%360);
    if(rule==='direct'){guide.text='左轉，未見待轉標誌';return;}
    src.forEach((p,j)=>{if(cum[j]>done&&cum[j]<d-45)path.push(p);});
    const right=[u[1],-u[0]],a=path.length;
    path.push(along(src,cum,d-45),add(J,u,-25,right,3),add(J,u,4,right,4),add(J,u,10,n,-7),add(J,u,6,n,12),along(src,cum,d+40));
    turns.push({rule,a,d,guide,u,n,box:path[a+3],road:step.name||'下一條路'});done=d+40;
  });
  src.forEach((p,j)=>{if(cum[j]>done)path.push(p);});
  const c=measure(path);
  for(const t of turns){t.start=c[t.a];t.cross=t.start+45;t.stop=c[t.a+3];t.exit=c[t.a+5];}
  // 待轉路徑會讓里程略為改變，換算成實際播放里程
  for(const g of guides){const t=turns.find(t=>t.guide===g),prev=turns.filter(t=>t.d<g.d).at(-1);g.s=t?t.cross:g.name?g.d+(prev?prev.exit-prev.d-40:0):c.at(-1);if(t)g.text={required:'左轉，需待轉',optional:'左轉，可待轉'}[t.rule]||'左轉，待轉未查證';}
  return {guides,path,c,total:c.at(-1),km:total/1000,roads,turns,toLL};
}

/* ---------- 提醒階段與語音 ---------- */
const reminder=()=>typeof preferences==='undefined'?150:preferences.reminderDistance;
const voiceOn=()=>typeof preferences==='undefined'||preferences.voice;
function phase(){
  for(const t of trip.turns){
    if(s>t.exit+20)continue;
    const d=t.cross-s;
    if(d>reminder())return null;
    const known={required:'此路口需待轉',optional:'可待轉，也可直接左轉'}[t.rule]||'規定未查證，請看現場標誌';
    if(d>40)return {id:'right',t,big:Math.round(d/10)*10+' 公尺',title:'提前靠右，準備待轉',sub:known};
    if(s<t.stop)return {id:'enter',t,big:'直行',title:'通過路口，進入待轉區',sub:t.rule==='required'?'請勿直接左轉':known};
    if(waited!==t&&s===t.stop)return {id:'wait',t,big:Math.ceil(waitLeft)+' 秒',title:'在待轉區停等',sub:`等候${t.road}方向綠燈`};
    return {id:'go',t,big:'綠燈',title:'確認安全後直行',sub:`進入${t.road}`};
  }
  return null;
}
// 標準國語錄音，每台裝置聽到的都一樣
const VOICES={f1:'女聲一',f2:'女聲二',m1:'男聲'},VOICE_KEY='mototurn-voice';
let voiceId='f1';
try{const v=localStorage.getItem(VOICE_KEY);if(VOICES[v])voiceId=v;}catch{}
const clip=new Audio();clip.preload='auto';
const clipUrl=id=>`media/voice/${voiceId}-${id}.mp3?v=2`;
const preloadVoice=()=>['right','enter','wait','go'].forEach(id=>fetch(clipUrl(id)).catch(()=>{}));
function silence(){clip.pause();}
function playClip(id){clip.src=clipUrl(id);clip.play().catch(e=>{if(e.name!=='AbortError')toast('語音無法播放，請使用畫面提示');});}
function speak(id){silence();if(voiceOn())playClip(id);}
// iPhone 要先在點按當下播放過一次，之後的提醒才會出聲
let unlocked=false;
function unlockVoice(){if(unlocked)return;unlocked=true;preloadVoice();clip.muted=true;clip.src=clipUrl('right');clip.play().catch(()=>{}).finally(()=>{clip.pause();clip.muted=false;});}
const voiceSettings=()=>`<style>.rr-voice{padding:18px 0;border-bottom:1px solid #DAE7DC}.rr-voice label{display:block;font-size:15px;font-weight:500;margin-bottom:10px}.rr-voice div{display:flex;gap:8px}.rr-voice select{flex:1;min-width:0;border:1px solid #B9D0BF;border-radius:12px;padding:11px;font:inherit;font-size:16px;background:#fff;color:#0F3B27}.rr-voice button{padding:11px 16px;font-size:14px}</style><div class="rr-voice"><label for="rrVoice">選擇語音</label><div><select id="rrVoice">${Object.entries(VOICES).map(([id,name])=>`<option value="${id}" ${id===voiceId?'selected':''}>${name}</option>`).join('')}</select><button class="primary" id="rrVoiceTest">試聽</button></div></div>`;
document.addEventListener('change',e=>{if(e.target.id!=='rrVoice')return;voiceId=e.target.value;try{localStorage.setItem(VOICE_KEY,voiceId);}catch{}playClip('right');preloadVoice();});
document.addEventListener('click',e=>{if(e.target.closest?.('#rrVoiceTest'))playClip('right');});

/* ---------- 待轉示意圖 ---------- */
const GUIDE={right:'① 靠右，準備直行',enter:'① 直行到待轉區',wait:'② 等這個方向綠燈',go:'② 綠燈，往前騎'};
const guideHtml=()=>`<div class="rr-guide" id="rrGuide" hidden><svg viewBox="0 0 140 140" role="img" aria-label="待轉示意圖：先直行到右前方待轉區，再等綠燈往左"><rect width="140" height="140" fill="#E3EFE5"/><path d="M44 0h52v140H44zM0 44h140v52H0z" fill="#8FA898"/><path d="M70 0v40M70 100v40M0 70h40M100 70h40" stroke="#fff" stroke-width="1.500" stroke-dasharray="6 5"/><path d="M71 100h25M104 45v24" stroke="#fff" stroke-width="3"/><path class="g1" d="M84 134Q90 118 90 100V64"/><path class="g2" d="M86 57H12M21 49l-9 8 9 8"/><rect x="82" y="46" width="19" height="22" rx="3" fill="#fff" stroke="#FF7036" stroke-width="3"/><circle class="light" cx="116" cy="26" r="8"/><g class="dot"><circle r="8" fill="#0F3B27" stroke="#fff" stroke-width="2.500"/><path d="M0-4.500 3.500 3.500 0 1.500-3.500 3.500z" fill="#92FF5F"/></g></svg><p id="rrGuideText"></p></div>`;

/* ---------- 地圖畫面 ---------- */
function html(){
  const name=esc(dest?dest.name:'斗六火車站');
  return `<style>.view.real-view{bottom:69px}.rr-pop{display:grid;gap:4px;font-size:13px}.rr-pop strong{font-size:15px;color:#0F3B27}.rr-pop small{color:#587265;font-size:12px}.rr-pop button{margin-top:4px;padding:11px;font-size:14px}.real-map .leaflet-popup-content-wrapper{border-radius:16px}.real-map-title strong{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.real-map{margin:0}.rr-street{position:absolute;left:12px;bottom:calc(100% - var(--map-h,60%) + 12px);z-index:450;display:flex;align-items:center;gap:9px;background:#fff;color:#0F3B27;text-decoration:none;border-radius:16px;padding:9px 14px 9px 10px;box-shadow:0 3px 14px #18334d33}.rr-street svg{width:26px;height:26px;padding:5px;border-radius:10px;background:#92FF5F;fill:currentColor;box-sizing:content-box}.rr-street b{display:block;font-size:14px}.rr-street small{display:block;font-size:12px;color:#587265;max-width:120px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.rr-pop a{display:block;text-align:center;padding:9px;border-radius:12px;background:#CFF1D2;color:#0F3B27!important;text-decoration:none;font-size:14px;font-weight:600}.rr-alert{position:absolute;top:12px;left:12px;right:12px;z-index:460;display:flex;align-items:center;gap:14px;border-radius:18px;padding:14px 16px;color:#fff;box-shadow:0 6px 20px #18334d40}#realDistance{white-space:nowrap;font-variant-numeric:tabular-nums}.rr-alert[hidden]{display:none}.rr-alert b{font-size:25px;white-space:nowrap}.rr-alert strong{display:block;font-size:17px}.rr-alert span{font-size:13px}.real-sheet .rr-row2{display:grid;grid-template-columns:1.35fr 1fr;gap:10px;margin-bottom:6px}.rr-row2 button{padding:14px 8px}.rr-guide{position:absolute;left:12px;top:96px;z-index:455;width:138px;background:#fff;border-radius:18px;padding:7px 7px 9px;box-shadow:0 5px 18px #18334d38}.rr-guide[hidden]{display:none}.rr-guide svg{display:block;width:100%;border-radius:12px}.rr-guide p{margin:8px 2px 0;font-size:13px;font-weight:600;color:#0F3B27;text-align:center}.rr-guide .g1,.rr-guide .g2{fill:none;stroke:#0F3B27;stroke-width:5;stroke-linecap:round;stroke-linejoin:round;opacity:.22;transition:opacity .4s,stroke .4s}.rr-guide[data-stage=right] .g1,.rr-guide[data-stage=enter] .g1,.rr-guide[data-stage=wait] .g2,.rr-guide[data-stage=go] .g2{stroke:#92FF5F;opacity:1}.rr-guide .light{fill:#6F8A7B;stroke:#fff;stroke-width:2}.rr-guide[data-stage=wait] .light{fill:#FF7036}.rr-guide[data-stage=go] .light{fill:#3FD12F}.rr-guide .dot{transform:translate(84px,128px)}.rr-guide[data-stage=right] .dot{transform:translate(90px,108px);transition:transform 2.500s}.rr-guide[data-stage=enter] .dot{transform:translate(91px,57px);transition:transform 6s}.rr-guide[data-stage=wait] .dot{transform:translate(91px,57px) rotate(-90deg);transition:transform .6s}.rr-guide[data-stage=go] .dot{transform:translate(16px,57px) rotate(-90deg);transition:transform 5s linear}@media(prefers-reduced-motion:reduce){.rr-guide .dot{transition:none!important}}</style><section class="view real-view">${guideHtml()}<div class="real-map" id="realMap" aria-label="${esc(start.name)}至${name}路線地圖"></div><div class="rr-alert" id="rrAlert" hidden><b id="rrBig"></b><div role="status"><strong id="rrTitle"></strong><span id="rrSub"></span></div></div><div class="real-map-title" id="rrName"><strong id="rrNext">規劃路線中</strong><span id="rrNextSub">往 ${name}</span></div><a class="rr-street" id="rrStreet" target="_blank" rel="noopener" aria-label="在 Google 地圖查看街景"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="5" r="3"/><path d="M8.5 9.5h7l-1 6h-1l-.5 5h-2l-.5-5h-1z"/><path d="M6 17c-2 .5-3.5 1.300-3.500 2.300C2.500 21 7 22 12 22s9.500-1 9.500-2.700c0-1-1.500-1.800-3.500-2.300" fill="none" stroke="currentColor" stroke-width="1.6"/></svg><span><b>看街景</b><small id="rrStreetName"></small></span></a><div class="real-map-tools"><button data-real="fit">全程</button><button data-real="follow" aria-pressed="true">跟隨</button></div><section class="real-sheet"><div class="real-route-heading"><h2 id="realDistance">規劃中</h2><span><button class="muted-button" data-fav-toggle>${favText()}</button><button class="muted-button" data-action="view" data-view="home">更換目的地</button></span></div><p id="realRoad">正在載入路線</p><div class="rr-row2"><button class="primary rr-sim" id="rrSim" data-real="sim" disabled>載入地圖中</button><button class="secondary" id="realPlay" data-real="play" disabled>播放全程</button></div></section></section>${typeof tabs==='function'?tabs('map'):''}`;
}
function destroy(){epoch++;cancelAnimationFrame(frame);playing=false;silence();const old=map;map=null;trip=null;try{old?.remove();}catch(e){console.warn('地圖清理失敗',e);}}
function fit(){map.fitBounds(L.latLngBounds(trip.path.map(trip.toLL)),{paddingTopLeft:[30,85],paddingBottomRight:[65,25],animate:false});}
function update(){
  if(!map||!trip)return;
  const p=trip.toLL(along(trip.path,trip.c,s)),now=phase(),key=now?now.id+trip.turns.indexOf(now.t):'';
  marker.setLatLng(p);
  if(key!==shown){
    const zoom=now&&now.id!=='right'?18:rideZoom();
    if(follow&&playing)map.setView(p,zoom,{animate:false});
    if(now){$('rrTitle').textContent=now.title;$('rrSub').textContent=now.sub;[$('rrAlert').style.background,$('rrAlert').style.color,$('rrBig').style.color]=COLORS[now.id];if(playing)speak(now.id);}
    shown=key;
  }else if(follow&&playing)map.getZoom()<RIDE_MIN_ZOOM?map.setView(p,rideZoom(),{animate:false}):map.panTo(p,{animate:false});
  $('rrGuide').hidden=!now;if(now&&$('rrGuide').dataset.stage!==now.id){$('rrGuide').getBoundingClientRect();$('rrGuide').dataset.stage=now.id;$('rrGuideText').textContent=GUIDE[now.id];}if(!now)delete $('rrGuide').dataset.stage;
  $('rrAlert').hidden=!now;$('rrName').hidden=!!now;if(now)$('rrBig').textContent=now.big;
  $('realRoad').textContent=s>=trip.total?'已抵達目的地':'往'+(dest?dest.name:'斗六火車站')+' · '+(trip.roads.filter(r=>r[0]<=s+1).at(-1)?.[1]||'');showNext();showStreet();showRemaining();
  const n=trip.turns.length,simOn=playing&&mode==='sim';
  $('rrSim').disabled=!n;$('rrSim').textContent=!n?'沒有待轉路口':simOn?'暫停模擬':`待轉提醒${n>1?` ${simIndex%n+1}/${n}`:''}`;
  $('realPlay').disabled=false;$('realPlay').textContent=playing&&mode==='full'?'暫停':'播放全程';
}
// 騎乘中地圖不小於 17 級（約看得到前後 150 公尺），路口再放大；長途快轉時用 17 級避免閃爍
const RIDE_MIN_ZOOM=16;
const rideZoom=()=>trip.total>9000&&!phase()?RIDE_MIN_ZOOM:17;
function showRemaining(){
  const m=trip.total-s,text=m>=995?(m/1000).toFixed(1)+' 公里':Math.round(m/10)*10+' 公尺';
  $('realDistance').textContent=m<1?'已抵達':s>0?'剩 '+text:text;
}
function showNext(){
  const g=trip.guides.find(g=>g.s>s+1);
  if(!g){$('rrNext').textContent='已抵達目的地';$('rrNextSub').textContent=dest?dest.name:'斗六火車站';return;}
  const m=g.s-s,far=m<1000?Math.max(10,Math.round(m/10)*10)+' 公尺後':(m/1000).toFixed(1)+' 公里後';
  $('rrNext').textContent=g.name?'下一個路口：'+g.name:'前方目的地：'+(dest?dest.name:'斗六火車站');$('rrNextSub').textContent=far+g.text;
}
// Google 地圖官方連結，不需金鑰；手機會直接開啟 Google 地圖的街景
const streetUrl=(lat,lon,heading)=>`https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=${lat.toFixed(6)},${lon.toFixed(6)}${heading===undefined?'':'&heading='+Math.round(heading)}`;
function showStreet(){
  const g=trip.guides.find(g=>g.s>s+1)||trip.guides.at(-1),link=$('rrStreet');if(!g||!link)return;
  const end=!g.name,a=along(trip.path,trip.c,g.s-(end?0:25)),b=along(trip.path,trip.c,g.s-(end?25:45));
  const [lat,lon]=trip.toLL(a),heading=(Math.atan2(a[0]-b[0],a[1]-b[1])*180/Math.PI+360)%360;
  link.href=streetUrl(lat,lon,heading);$('rrStreetName').textContent=end?'目的地':g.name+(/路口$/.test(g.name)?'':'口');
}
function stop(){playing=false;cancelAnimationFrame(frame);silence();update();}
function run(next){unlockVoice();mode=next;playing=true;shown=null;last=performance.now();cancelAnimationFrame(frame);update();frame=requestAnimationFrame(tick);}
function tick(time){
  if(!playing||!map)return;
  const dt=Math.min(.1,Math.max(0,(time-last)/1000));last=time;
  const t=trip.turns.find(t=>s<=t.exit+20);
  if(t&&s===t.stop&&waited!==t){waitLeft-=dt;if(waitLeft<=0)waited=t;}
  else{
    const near=t&&s>t.cross-reminder()-40,speed=!near?Math.max(47,trip.total/60):s<t.start?13.9:s<t.stop?5:8;
    let to=Math.min(trip.total,s+speed*dt);
    if(t&&!near)to=Math.min(to,Math.max(s,t.cross-reminder()-39.9));
    if(t&&s<t.stop&&to>=t.stop){to=t.stop;waitLeft=WAIT;waited=null;}
    if(mode==='sim'&&t&&to>=t.exit+20){s=t.exit+20;simIndex++;stop();$('realRoad').textContent='待轉完成，已進入'+t.road;return;}
    s=to;
  }
  if(s>=trip.total){stop();return;}
  update();frame=requestAnimationFrame(tick);
}
function onClick(e){
  const b=e.target.closest('[data-real]');if(!b||!trip)return;
  const a=b.dataset.real;
  if(a==='fit'){follow=false;fit();}
  if(a==='follow'){follow=!follow;if(follow)map.panTo(marker.getLatLng());}
  if(a==='sim'){
    if(playing&&mode==='sim')stop();
    else{const t=trip.turns[simIndex%trip.turns.length],begin=Math.max(0,t.cross-reminder()-40);if(mode!=='sim'||s<begin||s>=t.exit+20){s=begin;waited=null;}follow=true;run('sim');}
  }
  if(a==='play'){if(playing&&mode==='full')stop();else{if(s>=trip.total||mode==='sim'){s=0;waited=null;}follow=true;run('full');}}
  document.querySelector('[data-real="follow"]').setAttribute('aria-pressed',follow);
}
async function offerPlace(latlng){
  const at=[Number(latlng.lng.toFixed(6)),Number(latlng.lat.toFixed(6))],place={name:'地圖上的位置',detail:'',at},own=map;
  const box=document.createElement('div');box.className='rr-pop';
  box.innerHTML=`<strong>查詢地點中…</strong><small>${away(place)}</small><button class="primary">前往這裡</button><button class="secondary rr-from">從這裡出發</button><a target="_blank" rel="noopener" href="${streetUrl(at[1],at[0])}">看街景</a>`;
  const popup=L.popup({closeButton:false,minWidth:170,autoPanPaddingTopLeft:[16,96],autoPanPaddingBottomRight:[16,16]}).setLatLng(latlng).setContent(box).openOn(map);
  box.querySelector('button').onclick=()=>choose(place);
  box.querySelector('.rr-from').onclick=()=>{const to=dest||STATION_PLACE;if(Math.hypot((to.at[0]-at[0])*101900,(to.at[1]-at[1])*110700)<40){toast('這裡就是目的地，請選別的起點');return;}setStart(place,'map');};
  try{
    const x=await json(`https://nominatim.openstreetmap.org/reverse?format=jsonv2&zoom=18&accept-language=zh-TW&lat=${at[1]}&lon=${at[0]}`);
    if(x.display_name){const p=fromOsm(x,'');place.name=p.name||p.detail||place.name;place.detail=p.name?p.detail:'';}
  }catch{}
  if(map===own&&popup.isOpen()){box.querySelector('strong').textContent=place.name;if(place.detail)box.querySelector('small').textContent=place.detail+' · '+away(place);popup.update();}
}
async function mount(){
  destroy();const token=epoch;s=0;mode='full';follow=true;waited=null;shown='';
  try{
    const [data,route]=await Promise.all([mapData,loadRoute(),junctionData]);
    if(token!==epoch||!$('realMap'))return;
    trip=buildTrip(route);
    map=L.map('realMap',{zoomControl:false,preferCanvas:true,minZoom:7,maxZoom:18});
    fit();
    map.createPane('network').style.zIndex=150;
    L.control.zoom({position:'topright'}).addTo(map);
    map.attributionControl.setPrefix(false);
    map.attributionControl.addAttribution('<a href="https://www.openstreetmap.org/copyright">© OpenStreetMap contributors</a>');
    const major=f=>['primary','secondary','tertiary'].includes(f.properties.highway);
    L.geoJSON(data,{pane:'network',style:f=>f.properties.kind==='building'?{color:'#CADBCE',weight:.5,fillColor:'#DDE9DF',fillOpacity:1}:f.properties.kind==='park'?{color:'#B5E2BA',weight:1,fillColor:'#CFF1D2',fillOpacity:1}:{color:'#fff',weight:major(f)?7:3}}).addTo(map);
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:18,maxNativeZoom:16}).addTo(map);
    const renderer=L.svg(),line=trip.path.map(trip.toLL),draw=(pts,color,weight)=>L.polyline(pts,{renderer,color,weight,opacity:.95}).addTo(map);
    draw(line,'#fff',13);draw(line,'#0F3B27',10);draw(line,'#92FF5F',5);
    for(const t of trip.turns){
      
      const corners=[[-4,-2.5],[4,-2.5],[4,2.5],[-4,2.5]].map(([x,y])=>trip.toLL(add(t.box,t.u,x,t.n,y)));
      L.polygon(corners,{renderer,color:'#FF7036',weight:3,fillColor:'#fff',fillOpacity:.7}).addTo(map).bindTooltip('待轉區（模擬）',{permanent:trip.turns.length<4,direction:'right',offset:[14,0]});
    }
    for(const p of [line[0],line.at(-1)])L.circleMarker(p,{renderer,radius:7,color:'#fff',weight:3,fillColor:'#0F3B27',fillOpacity:1}).addTo(map);
    marker=L.circleMarker(line[0],{renderer,radius:10,color:'#0F3B27',weight:4,fillColor:'#92FF5F',fillOpacity:1}).addTo(map);
    map.on('click',e=>{if(playing)stop();follow=false;document.querySelector('[data-real="follow"]').setAttribute('aria-pressed','false');offerPlace(e.latlng);});
    if(route.snap>300)toast('這裡沒有道路，已改到最近的道路');
    map.on('dragstart',()=>{follow=false;document.querySelector('[data-real="follow"]').setAttribute('aria-pressed','false');});
    const view=document.querySelector('.real-view'),fitStreet=()=>view.style.setProperty('--map-h',$('realMap')?.offsetHeight+'px');fitStreet();map.on('resize',fitStreet);
    view.onclick=onClick;
    update();
  }catch(e){
    console.error(e);if(token!==epoch||!$('rrSim'))return;
    $('realDistance').textContent='載入失敗';$('rrNext').textContent='無法規劃路線';$('realRoad').textContent='無法前往這裡，可能沒有道路相連或網路中斷，請更換目的地。';$('rrSim').textContent='無法模擬';
  }
}
document.addEventListener('visibilitychange',()=>{if(document.hidden&&playing)stop();});
return {html,card,mount,destroy,voiceSettings,startName:()=>start.name};
})();
