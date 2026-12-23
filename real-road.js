'use strict';
window.RealRoad=(()=>{
const ORIGIN=[120.534101,23.69614],WAIT=6;
const COLORS={right:'#2377ef',enter:'#e06a00',wait:'#d3303f',go:'#14845a'};
const $=id=>document.getElementById(id);
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';');
const json=async url=>{const r=await fetch(url);if(!r.ok)throw Error('資料載入失敗');return r.json();};
const mapData=json('data/douliu-map.json');mapData.catch(()=>{});
let dest=null,routeCache={},query='',results=[],searchNo=0;
let map=null,marker=null,trip=null,epoch=0,frame=0,last=0;
let s=0,playing=false,mode='full',follow=true,waitLeft=0,waited=null,shown='',simIndex=0,clipTimer=0;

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
function card(){
  return `<style>.rr-search{display:flex;gap:8px;margin:18px 22px 10px}#rrResults{padding:0 22px}.rr-search input{flex:1;min-width:0;border:1px solid #d5dee8;border-radius:14px;padding:14px;font:inherit;font-size:16px;background:#fff;color:#183653}.rr-search button{border:0;border-radius:14px;padding:0 18px;background:#2377ef;color:#fff;font:inherit;font-size:15px}.rr-row{display:block;width:100%;text-align:left;border:0;border-bottom:1px solid #e8edf2;background:none;padding:13px 4px;font:inherit;cursor:pointer}.rr-row strong{display:block;font-size:15px;color:#183653}.rr-row small,.rr-note{font-size:12px;color:#64758a;line-height:1.6}</style><form class="rr-search" id="rrForm" role="search"><input id="rrQuery" type="search" value="${esc(query)}" placeholder="搜尋路段或店名" aria-label="搜尋路段或店名" autocomplete="off"><button>搜尋</button></form><div id="rrResults" aria-live="polite">${resultHtml()}</div>`;
}
function resultHtml(note=''){
  const rows=query.trim()?results:[{name:'斗六火車站',detail:'預設路線 · 2.1 公里',preset:true}];
  return rows.map((p,i)=>`<button class="rr-row" data-pick="${i}"><strong>${esc(p.name)}</strong><small>${esc(p.detail)}</small></button>`).join('')+`<p class="rr-note">${note||(query.trim()?'按「搜尋」可查詢店名 · © OpenStreetMap':'從雲科大出發，選擇目的地後可模擬待轉提醒。')}</p>`;
}
function showResults(note){if($('rrResults'))$('rrResults').innerHTML=resultHtml(note);}
async function searchLocal(){
  const no=++searchNo,q=query.trim().toLowerCase();
  const all=await localPlaces.catch(()=>[]);if(no!==searchNo)return;
  results=q?all.filter(p=>p.name.toLowerCase().includes(q)).sort((a,b)=>a.name.length-b.name.length).slice(0,6):[];showResults();
}
async function searchShops(){
  if(!query.trim())return;
  await searchLocal();const no=++searchNo;showResults('搜尋店家中…');
  try{
    const list=await json('https://nominatim.openstreetmap.org/search?format=jsonv2&limit=8&bounded=1&viewbox=120.49,23.75,120.60,23.66&accept-language=zh-TW&q='+encodeURIComponent(query.trim()));
    if(no!==searchNo)return;
    const shops=list.filter(x=>x.category!=='highway').map(x=>({name:x.name||query.trim(),detail:x.display_name.split(', ').slice(1,4).join(' · '),at:[Number(x.lon),Number(x.lat)]}));
    const names=new Set(shops.map(p=>p.name));
    results=[...shops,...results.filter(p=>!names.has(p.name))];
    showResults(results.length?'':'找不到符合的路段或店家，請換個關鍵字。');
  }catch{if(no===searchNo)showResults('店名搜尋暫時無法使用，仍可搜尋路段。');}
}
document.addEventListener('input',e=>{if(e.target.id==='rrQuery'){query=e.target.value;searchLocal();}});
document.addEventListener('submit',e=>{if(e.target.id==='rrForm'){e.preventDefault();searchShops();}});
document.addEventListener('click',e=>{
  const b=e.target.closest?.('[data-pick]');if(!b)return;
  const p=(query.trim()?results:[{preset:true}])[b.dataset.pick];if(!p)return;
  dest=p.preset?null:p;simIndex=0;go('map');
});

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
  return `<style>.rr-favs{padding:0 22px}.rr-fav{display:flex;align-items:center;border-bottom:1px solid #e8edf2}.rr-fav .rr-row{flex:1;min-width:0;text-align:left;border:0;background:none;padding:14px 4px;font:inherit;cursor:pointer}.rr-fav strong{display:block;font-size:15px;color:#183653}.rr-fav small{font-size:12px;color:#64758a}</style><section class="view with-tabs">${heading('收藏地點')}<div class="rr-favs">${rows}</div>${demo.length?`<div class="place-list">${placeRows(demo)}</div>`:''}${saved.length||demo.length?'':`<div class="empty">${icon('star')}<br>還沒有收藏的地點。<br>搜尋目的地後，在地圖頁點「收藏」。</div>`}</section>${tabs('favorites')}`;
}
const useFavorites=()=>{window.favorites=favoritesView;};
if(typeof window.favorites==='function')useFavorites();else document.addEventListener('DOMContentLoaded',useFavorites);
document.addEventListener('click',e=>{
  const hit=n=>e.target.closest?.(`[${n}]`);
  if(hit('data-fav-toggle')){toggleSaved(dest||STATION);hit('data-fav-toggle').textContent=favText();}
  else if(hit('data-fav-open')){const p=saved[hit('data-fav-open').dataset.favOpen];if(p){dest=p.preset?null:p;simIndex=0;go('map');}}
  else if(hit('data-fav-remove')){const p=saved[hit('data-fav-remove').dataset.favRemove];if(p){toggleSaved(p);render();}}
  else if(hit('data-action="reset-saved"')){saved=[];store();}
});

/* ---------- 路線與待轉路徑 ---------- */
function loadRoute(){
  const key=dest?dest.at.join():'preset';
  if(!routeCache[key]){
    routeCache[key]=dest?json(`https://router.project-osrm.org/route/v1/driving/${ORIGIN.join()};${dest.at.join()}?overview=full&geometries=geojson&steps=true`).then(j=>{
      const r=j.routes[0];return {coordinates:r.geometry.coordinates,steps:r.legs[0].steps.map(x=>({name:x.name,type:x.maneuver.type,location:x.maneuver.location}))};
    }):json('data/douliu-route.json');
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
  const src=route.coordinates.map(toXY),cum=measure(src),total=cum.at(-1),roads=[],turns=[],path=[];
  let from=0,done=-1;
  route.steps.forEach((step,k)=>{
    const l=toXY(step.location);let i=from;
    for(let j=from;j<src.length;j++)if(Math.hypot(src[j][0]-l[0],src[j][1]-l[1])<Math.hypot(src[i][0]-l[0],src[i][1]-l[1])-.01)i=j;
    from=i;const d=cum[i];if(step.type!=='arrive')roads.push([d,step.name||'未命名道路']);
    if(!k||/arrive|new name|roundabout|rotary/.test(step.type)||d-50<done||d+45>total)return;
    const J=src[i],u=unit(along(src,cum,d-20),J),n=unit(J,along(src,cum,d+20));
    const angle=Math.atan2(u[0]*n[1]-u[1]*n[0],u[0]*n[0]+u[1]*n[1])*180/Math.PI;
    if(angle<40||angle>150)return;
    src.forEach((p,j)=>{if(cum[j]>done&&cum[j]<d-45)path.push(p);});
    const right=[u[1],-u[0]],a=path.length;
    path.push(along(src,cum,d-45),add(J,u,-25,right,3),add(J,u,4,right,4),add(J,u,10,n,-7),add(J,u,6,n,12),along(src,cum,d+40));
    turns.push({a,u,n,box:path[a+3],road:step.name||'下一條路'});done=d+40;
  });
  src.forEach((p,j)=>{if(cum[j]>done)path.push(p);});
  const c=measure(path);
  for(const t of turns){t.start=c[t.a];t.cross=t.start+45;t.stop=c[t.a+3];t.exit=c[t.a+5];}
  return {path,c,total:c.at(-1),km:total/1000,roads,turns,toLL};
}

/* ---------- 提醒階段與語音 ---------- */
const reminder=()=>typeof preferences==='undefined'?150:preferences.reminderDistance;
const voiceOn=()=>typeof preferences==='undefined'||preferences.voice;
function phase(){
  for(const t of trip.turns){
    if(s>t.exit+20)continue;
    const d=t.cross-s;
    if(d>reminder())return null;
    if(d>40)return {id:'right',t,big:Math.round(d/10)*10+' 公尺',title:'提前靠右，準備待轉',sub:`兩段式左轉往${t.road}`};
    if(s<t.stop)return {id:'enter',t,big:'直行',title:'通過路口，進入待轉區',sub:'請勿直接左轉'};
    if(waited!==t&&s===t.stop)return {id:'wait',t,big:Math.ceil(waitLeft)+' 秒',title:'在待轉區停等',sub:`等候${t.road}方向綠燈`};
    return {id:'go',t,big:'綠燈',title:'確認安全後直行',sub:`進入${t.road}`};
  }
  return null;
}
function silence(){clearTimeout(clipTimer);$('approachAudio')?.pause();$('navigationAudio')?.pause();}
function speak(id){
  silence();if(!voiceOn())return;
  const [el,a,b]=id==='right'?['approachAudio',0,3.2]:['navigationAudio',...{enter:[10,13.8],wait:[16.4,18.8],go:[23.3,27]}[id]];
  const audio=$(el);if(!audio)return;
  try{audio.currentTime=a;}catch{}
  audio.play().catch(()=>{});clipTimer=setTimeout(()=>audio.pause(),(b-a)*1000);
}

/* ---------- 地圖畫面 ---------- */
function html(){
  const name=esc(dest?dest.name:'斗六火車站');
  return `<style>.view.real-view{bottom:69px}.rr-alert{position:absolute;top:12px;left:12px;right:12px;z-index:460;display:flex;align-items:center;gap:14px;border-radius:18px;padding:14px 16px;color:#fff;box-shadow:0 6px 20px #18334d40}.rr-alert[hidden]{display:none}.rr-alert b{font-size:25px;white-space:nowrap}.rr-alert strong{display:block;font-size:17px}.rr-alert span{font-size:13px}.real-sheet .rr-sim{width:100%;margin-bottom:10px}.real-sheet .rr-row2{display:flex;gap:10px}.rr-row2 button{flex:1}</style><section class="view real-view"><div class="real-map" id="realMap" aria-label="雲科大至${name}路線地圖"></div><div class="rr-alert" id="rrAlert" hidden><b id="rrBig"></b><div role="status"><strong id="rrTitle"></strong><span id="rrSub"></span></div></div><div class="real-map-title" id="rrName"><strong>雲科大 → ${name}</strong><span>真實路網 · 模擬位置</span></div><div class="real-map-tools"><button data-real="fit">全程</button><button data-real="follow" aria-pressed="true">跟隨</button></div><section class="real-sheet"><div class="real-route-heading"><h2 id="realDistance">規劃中</h2><span><button class="muted-button" data-fav-toggle>${favText()}</button><button class="muted-button" data-action="view" data-view="home">更換目的地</button></span></div><p id="realRoad">正在載入路線</p><button class="primary rr-sim" id="rrSim" data-real="sim" disabled>載入地圖中</button><label class="real-progress-label" for="realProgress"><span>全程進度</span><output id="realPercent">0%</output></label><input id="realProgress" type="range" min="0" max="100" step="0.1" value="0" aria-label="路線進度"><div class="rr-row2"><button class="secondary" id="realPlay" data-real="play" disabled>播放全程</button><button class="secondary" data-real="base">切換底圖</button></div><p class="real-note">待轉區位置與燈號為模擬，未核實現場規定。路線採汽車路徑，請依現場標誌、標線行駛。</p></section></section>${typeof tabs==='function'?tabs('map'):''}`;
}
function destroy(){epoch++;cancelAnimationFrame(frame);playing=false;silence();const old=map;map=null;trip=null;try{old?.remove();}catch(e){console.warn('地圖清理失敗',e);}}
function fit(){map.fitBounds(L.latLngBounds(trip.path.map(trip.toLL)),{paddingTopLeft:[30,85],paddingBottomRight:[65,25],animate:false});}
function update(){
  if(!map||!trip)return;
  const p=trip.toLL(along(trip.path,trip.c,s)),now=phase(),key=now?now.id+trip.turns.indexOf(now.t):'';
  marker.setLatLng(p);
  if(key!==shown){
    const zoom=now?(now.id==='right'?18:19):16;
    if(follow&&playing)map.setView(p,zoom,{animate:false});
    if(now){$('rrTitle').textContent=now.title;$('rrSub').textContent=now.sub;$('rrAlert').style.background=COLORS[now.id];if(playing)speak(now.id);}
    shown=key;
  }else if(follow&&playing)map.panTo(p,{animate:false});
  $('rrAlert').hidden=!now;$('rrName').hidden=!!now;if(now)$('rrBig').textContent=now.big;
  $('realProgress').value=s/trip.total*100;$('realPercent').textContent=Math.round(s/trip.total*100)+'%';
  $('realRoad').textContent=s>=trip.total?'已抵達目的地':trip.roads.filter(r=>r[0]<=s+1).at(-1)?.[1]||'';
  const n=trip.turns.length,simOn=playing&&mode==='sim';
  $('rrSim').disabled=!n;$('rrSim').textContent=!n?'此路線沒有可模擬的左轉路口':simOn?'暫停模擬':`模擬待轉提醒${n>1?`（路口 ${simIndex%n+1}/${n}）`:''}`;
  $('realPlay').disabled=false;$('realPlay').textContent=playing&&mode==='full'?'暫停':'播放全程';
}
function stop(){playing=false;cancelAnimationFrame(frame);silence();update();}
function run(next){mode=next;playing=true;shown='';last=performance.now();cancelAnimationFrame(frame);update();frame=requestAnimationFrame(tick);}
function tick(time){
  if(!playing||!map)return;
  const dt=Math.min(.1,Math.max(0,(time-last)/1000));last=time;
  const t=trip.turns.find(t=>s<=t.exit+20);
  if(t&&s===t.stop&&waited!==t){waitLeft-=dt;if(waitLeft<=0)waited=t;}
  else{
    const near=t&&s>t.cross-reminder()-40,speed=!near?47:s<t.start?13.9:s<t.stop?5:8;
    let to=Math.min(trip.total,s+speed*dt);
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
  if(a==='base'){map.hasLayer(map.rrTiles)?map.removeLayer(map.rrTiles):map.rrTiles.addTo(map);}
  if(a==='sim'){
    if(playing&&mode==='sim')stop();
    else{const t=trip.turns[simIndex%trip.turns.length],begin=Math.max(0,t.cross-reminder()-40);if(mode!=='sim'||s<begin||s>=t.exit+20){s=begin;waited=null;}follow=true;run('sim');}
  }
  if(a==='play'){if(playing&&mode==='full')stop();else{if(s>=trip.total||mode==='sim'){s=0;waited=null;}follow=true;run('full');}}
  document.querySelector('[data-real="follow"]').setAttribute('aria-pressed',follow);
}
async function mount(){
  destroy();const token=epoch;s=0;mode='full';follow=true;waited=null;shown='';
  try{
    const [data,route]=await Promise.all([mapData,loadRoute()]);
    if(token!==epoch||!$('realMap'))return;
    trip=buildTrip(route);
    map=L.map('realMap',{zoomControl:false,preferCanvas:true,minZoom:12,maxZoom:19});
    fit();
    map.createPane('network').style.zIndex=150;
    L.control.zoom({position:'topright'}).addTo(map);
    map.attributionControl.setPrefix(false);
    map.attributionControl.addAttribution('<a href="https://www.openstreetmap.org/copyright">© OpenStreetMap contributors</a>');
    const major=f=>['primary','secondary','tertiary'].includes(f.properties.highway);
    L.geoJSON(data,{pane:'network',style:f=>f.properties.kind==='building'?{color:'#dce1e5',weight:.5,fillColor:'#e7ebee',fillOpacity:1}:f.properties.kind==='park'?{color:'#c2dbc5',weight:1,fillColor:'#dcebdc',fillOpacity:1}:{color:'#fff',weight:major(f)?7:3}}).addTo(map);
    map.rrTiles=L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:19}).addTo(map);
    const renderer=L.svg(),line=trip.path.map(trip.toLL),draw=(pts,color,weight)=>L.polyline(pts,{renderer,color,weight,opacity:.95}).addTo(map);
    draw(line,'#fff',10);draw(line,'#2377ef',6);
    for(const t of trip.turns){
      draw(line.slice(t.a,t.a+6),'#f28a1c',6);
      const corners=[[-4,-2.5],[4,-2.5],[4,2.5],[-4,2.5]].map(([x,y])=>trip.toLL(add(t.box,t.u,x,t.n,y)));
      L.polygon(corners,{renderer,color:'#d3303f',weight:3,fillColor:'#fff',fillOpacity:.7}).addTo(map).bindTooltip('待轉區（模擬）',{permanent:true,direction:'right',offset:[14,0]});
    }
    for(const p of [line[0],line.at(-1)])L.circleMarker(p,{renderer,radius:7,color:'#fff',weight:3,fillColor:'#1c354c',fillOpacity:1}).addTo(map);
    marker=L.circleMarker(line[0],{renderer,radius:9,color:'#fff',weight:3,fillColor:'#2377ef',fillOpacity:1}).addTo(map);
    map.on('dragstart',()=>{follow=false;document.querySelector('[data-real="follow"]').setAttribute('aria-pressed','false');});
    $('realDistance').textContent=trip.km.toFixed(1)+' 公里';
    document.querySelector('.real-view').onclick=onClick;
    $('realProgress').oninput=e=>{const v=Number(e.target.value)/100*trip.total;mode='full';waited=trip.turns.find(t=>v>=t.stop&&v<=t.exit+20)||null;s=v;stop();};
    update();
  }catch(e){
    console.error(e);if(token!==epoch||!$('rrSim'))return;
    $('realDistance').textContent='載入失敗';$('realRoad').textContent='無法取得路線，請檢查網路後更換目的地或重新整理。';$('rrSim').textContent='無法模擬';
  }
}
document.addEventListener('visibilitychange',()=>{if(document.hidden&&playing)stop();});
return {html,card,mount,destroy};
})();
