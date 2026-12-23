'use strict';
const M=window.PrototypeModel,$=id=>document.getElementById(id),app=$('app'),audio=$('navigationAudio'),approachAudio=$('approachAudio');
let storage;try{storage=window.localStorage;}catch{storage={getItem:()=>null,setItem:()=>{}};}
let preferences=M.readStored(storage),view='home',selected=M.places[0],query='',progress=0,running=false,lastTick=0,raf=0,gatePassed=false,toastTimer=0,activeCue=null;
let camera={x:0,y:0,zoom:1};
let browseSelection='zone',searchBack='home';
const icon=(name)=>`<svg class="icon" aria-hidden="true"><use href="#i-${name}"></use></svg>`;
function persist(){try{storage.setItem('mototurn-prototype',JSON.stringify(preferences));}catch{}}
function toast(message){$('toast').textContent=message;$('toast').hidden=false;clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('toast').hidden=true,2700);}
function tabs(active){return `<nav class="tabbar" aria-label="App 主要選單">${[['home','home','首頁'],['map','map','地圖'],['favorites','star','收藏'],['settings','settings','設定']].map(([id,i,title])=>`<button data-action="view" data-view="${id}" class="${id===active?'active':''}" ${id===active?'aria-current="page"':''}>${icon(i)}<span>${title}</span></button>`).join('')}</nav>`;}
function heading(title,back=title==='搜尋目的地'?searchBack:'home'){return `<div class="view-header"><button class="icon-button" data-action="view" data-view="${back}" aria-label="返回${back==='route'?'路線預覽':back==='map'?'地圖':'首頁'}">${icon('back')}</button><h2>${title}</h2></div>`;}
function placeRows(places){return places.map(p=>`<button class="place-row" data-action="place" data-id="${p.id}"><span class="place-icon">${icon('pin')}</span><span class="place-copy"><strong>${p.name}</strong><small>${p.address} · 示範地點</small></span><span class="distance">${p.distance}</span></button>`).join('');}
function mapMarkup(type='route'){
  const home=type==='home';
  return `<svg class="map-svg" viewBox="${home?'0 330 660 520':'0 0 660 1100'}" preserveAspectRatio="xMidYMid ${home?'slice':'meet'}" aria-label="可拖曳及縮放的虛構街廓地圖"><g class="map-camera"><image href="media/app-basemap-wide.png" x="-570" y="-700" width="1800" height="2700"/><g class="route-one" ${home?'opacity=".7"':''}><path d="M375 1050V960L418 885V620H498" fill="none" stroke="#0F3B27" stroke-width="19" stroke-linecap="round" stroke-linejoin="round"/><path d="M375 1050V960L418 885V620H498" fill="none" stroke="#92FF5F" stroke-width="9" stroke-linecap="round" stroke-linejoin="round"/></g><path class="route-two" d="M498 620H86" fill="none" stroke="#8FB39B" stroke-width="5" stroke-dasharray="11 15" stroke-linecap="round"/><path class="route-core" d="M498 620H86" fill="none" stroke="#92FF5F" stroke-width="9" stroke-linecap="round" opacity="0"/><g data-action="zone" tabindex="0" role="button" aria-label="查看文和路與學府路待轉區"><rect x="473" y="598" width="51" height="44" rx="8" fill="#F7F9F7" stroke="#FF7036" stroke-width="4"/><circle cx="498" cy="620" r="7" fill="#0F3B27"/></g><g class="rider" transform="translate(375 1030)"><circle r="34" fill="#CFF1D2"/><circle r="26" fill="white"/><circle r="21" fill="#0F3B27"/><path class="rider-arrow" d="M0-17 12 12 0 5-12 12Z" fill="#92FF5F"/></g></g></svg>${home?'':`<div class="map-zoom"><button data-action="zoom-in" aria-label="放大地圖">+</button><button data-action="zoom-out" aria-label="縮小地圖">−</button><button data-action="recenter" aria-label="重新置中地圖">${icon('locate')}</button></div>`}`;
}
function browseMap(){
  const p=M.places.find(p=>p.id===browseSelection),title=p?p.name:'文和路 × 學府路',detail=p?`${p.address} · 示範地點`:'右前方待轉區 · 示範路口';
  return `<section class="view browse-view" style="overflow:hidden"><div class="map-panel browse-panel">${mapMarkup('browse')}<div class="map-topbar"><button class="map-search" data-action="view" data-view="search">${icon('search')}<span>搜尋地圖上的地點</span></button></div></div><section class="bottom-sheet browse-sheet"><div class="sheet-handle"></div><p class="eyebrow">${p?'地點資訊':'附近待轉路口'}</p><h2>${title}</h2><p class="browse-detail">${detail}</p><button class="primary wide" data-action="browse-route">${p?'查看前往路線':'查看待轉動線'}</button><p class="browse-caption">可點選地點或橘框待轉區 · 虛構街廓</p></section></section>${tabs('map')}`;
}
function setupBrowsePoints(){
  if(view!=='map')return;
  const group=app.querySelector('.map-camera');if(!group)return;
  const overview=document.createElement('button');overview.dataset.action='overview';overview.setAttribute('aria-label','查看完整地圖範圍');overview.innerHTML=icon('map');app.querySelector('.map-zoom').append(overview);
  app.querySelector('.route-one').style.display='none';app.querySelector('.route-two').style.display='none';
  const ns='http://www.w3.org/2000/svg';
  for(const [id,x,y]of [['cafe',198,239],['library',555,278],['park',68,488]]){
    const p=M.places.find(p=>p.id===id),g=document.createElementNS(ns,'g');g.setAttribute('transform',`translate(${x} ${y})`);g.setAttribute('data-action','map-place');g.setAttribute('data-id',id);g.setAttribute('role','button');g.setAttribute('tabindex','0');g.setAttribute('aria-label',`在地圖上查看${p.name}`);
    g.innerHTML=`<circle r="18" fill="${browseSelection===id?'#0F3B27':'white'}" stroke="#0F3B27" stroke-width="3"/><circle r="6" fill="${browseSelection===id?'white':'#0F3B27'}"/><rect x="-61" y="22" width="122" height="33" rx="10" fill="white"/><text x="0" y="44" text-anchor="middle" font-size="18" font-family="sans-serif" fill="#3F5E4D">${p.name}</text>`;
    group.append(g);
  }
}
function demoHome(){
  const recent=preferences.recents.length?preferences.recents.map(id=>M.places.find(p=>p.id===id)):M.places;
  return `<section class="view with-tabs"><div class="brand-row"><span class="app-brand"><span class="brand-icon">${icon('route')}</span>MotoTurn</span><span class="small-label">示範模式</span></div><h2 class="home-title">今天，想騎去哪裡？</h2><button class="search-button" data-action="view" data-view="search">${icon('search')}<span>輸入目的地</span></button><div class="shortcuts"><button class="shortcut" data-action="place" data-id="park">${icon('pin')}文和公園</button><button class="shortcut" data-action="place" data-id="library">${icon('pin')}城市圖書館</button></div><div class="section-title"><h2>附近待轉路口</h2><span>虛構街廓</span></div><div class="home-map">${mapMarkup('home')}<span class="map-caption">文和路 × 學府路</span></div><div class="section-title"><h2>${preferences.recents.length?'最近搜尋':'推薦目的地'}</h2><span>示範地點</span></div><div class="place-list">${placeRows(recent)}</div></section>${tabs('home')}`;
}
function home(){return `<section class="view with-tabs"><div class="brand-row"><span class="app-brand"><span class="brand-icon">${icon('route')}</span>MotoTurn</span><span class="small-label">斗六</span></div><h2 class="home-title">今天，從雲科出發。</h2>${RealRoad.card()}</section>${tabs('home')}`;}
function searchView(){return `<section class="view">${heading('搜尋目的地')}<label class="search-field">${icon('search')}<input id="destinationSearch" type="search" placeholder="地點、路名或類別" aria-label="搜尋示範目的地" autocomplete="off"><button class="muted-button" data-action="clear-search" aria-label="清除搜尋">清除</button></label><div class="section-title"><h2>搜尋結果</h2><span id="resultCount">${M.places.length} 個地點</span></div><div class="place-list" id="searchResults"></div><p class="result-note">此原型提供三個示範地點，可搜尋咖啡、公園或圖書館。</p></section>`;}
function route(){const saved=preferences.favorites.includes(selected.id);return `<section class="view" style="overflow:hidden"><div class="map-panel">${mapMarkup()}<div class="map-topbar"><button class="icon-button" data-action="view" data-view="search" aria-label="返回目的地搜尋">${icon('back')}</button><div class="map-pill"><strong>${selected.name}</strong><small>${selected.address} · 示範路線</small></div></div></div><section class="bottom-sheet"><div class="sheet-handle"></div><div class="route-heading"><h2><span class="blue">${selected.minutes} 分鐘</span></h2><span class="small-label">${selected.distance}</span></div><p class="route-meta">機車路線 · 文和路、學府路</p><div class="route-feature">${icon('route')}下一個路口需兩段式左轉</div><div class="route-action"><button class="primary" data-action="start">開始示範導航</button><button class="save-button ${saved?'saved':''}" data-action="favorite" aria-label="${saved?'取消收藏':'收藏目的地'}" aria-pressed="${saved}">${icon('star')}</button></div></section></section>`;}
function nav(){return `<section class="view" style="overflow:hidden"><div class="map-panel">${mapMarkup()}<div class="map-topbar"><button class="icon-button" data-action="stop" aria-label="結束導航">${icon('back')}</button><div class="map-pill"><strong id="navDestination">前往 ${selected.name}</strong><small id="navNext">文和路 × 學府路</small></div><button class="icon-button" data-action="voice" aria-label="切換語音提醒" aria-pressed="${preferences.voice}">${icon('volume')}</button></div></div><section class="bottom-sheet nav-sheet"><div class="sheet-handle"></div><p class="eyebrow" id="navEyebrow"></p><h2 id="navTitle"></h2><p class="nav-detail" id="navDetail"></p><div class="nav-actions"><button class="primary" data-action="play" id="navPlay">暫停示範</button><button class="secondary" data-action="stop">結束</button></div><p class="nav-footer"><span>示範位置 · 非真實 GPS</span><span id="navSignal" class="signal-badge"></span></p></section></section>`;}
function favorites(){const items=M.places.filter(p=>preferences.favorites.includes(p.id));return `<section class="view with-tabs">${heading('收藏地點')}<div class="place-list">${items.length?placeRows(items):`<div class="empty">${icon('star')}<br>還沒有收藏的地點。<br>在路線預覽點選星號即可儲存。</div>`}</div></section>${tabs('favorites')}`;}
function settings(){return `<section class="view with-tabs">${heading('設定')}<div class="settings"><label class="settings-row"><span><strong>語音提醒</strong><small>只播放關鍵路口指引</small></span><input id="voiceSetting" class="toggle" type="checkbox" role="switch" aria-label="語音提醒" ${preferences.voice?'checked':''}></label><div class="distance-setting"><div class="distance-heading"><label for="reminderDistance">提醒距離</label><output id="distanceValue" for="reminderDistance" aria-live="polite">${preferences.reminderDistance} 公尺</output></div><input id="reminderDistance" type="range" min="100" max="200" step="1" value="${preferences.reminderDistance}" aria-label="提醒距離" aria-valuetext="${preferences.reminderDistance} 公尺"><div class="distance-scale"><span>100 公尺</span><span>200 公尺</span></div><div class="distance-help"><small>自動儲存 · 預設 150 公尺</small><button class="muted-button" data-action="reset-distance">恢復預設</button></div></div><div class="settings-row"><span><strong>地圖與路線</strong><small>雲科大至斗六車站真實路網</small></span><span class="small-label">示範資料</span></div><p class="settings-description">真實地圖採 OpenStreetMap，路線採機車模式規劃，避開國道與快速公路；待轉區位置與燈號為模擬。此原型不使用真實 GPS。實際行駛請依現場標誌、號誌與標線。</p><button class="secondary wide" data-action="reset-saved">清除收藏與最近搜尋</button></div></section>${tabs('settings')}`;}
function complete(){return `<section class="view complete"><div class="complete-icon">✓</div><h2>示範導航完成</h2><p>已完成下一個路口的兩段式左轉。<br>目的地：${selected.name}</p><div class="trip-summary"><div><strong>1 次</strong><span>待轉路口</span></div><div><strong>32 秒</strong><span>完整流程</span></div></div><button class="primary" data-action="view" data-view="home">回到首頁</button><button class="muted-button" data-action="view" data-view="route">再次查看路線</button></section>`;}
function render(){
  RealRoad.destroy();
  app.innerHTML=({home,demoHome,map:()=>RealRoad.html(),search:searchView,route,nav,favorites,settings,complete}[view]||home)();
  $('simController').hidden=view!=='nav';document.querySelectorAll('[data-step]').forEach(e=>e.classList.toggle('current',e.dataset.step===(view==='complete'?'nav':view)));
  if(view==='map')RealRoad.mount();setupMap();if(view==='search'){const input=$('destinationSearch');input.value=query;updateSearch();input.addEventListener('input',()=>{query=input.value;updateSearch();});}
  if(view==='settings'){$('voiceSetting').onchange=e=>setVoice(e.target.checked);$('reminderDistance').oninput=e=>setReminderDistance(Number(e.target.value));}
  if(view==='nav')updateNav();
}
function go(next){if(next==='search'&&view!=='search')searchBack=view==='map'?'map':'home';if(view==='nav'&&next!=='nav')pause();view=next;camera={x:0,y:0,zoom:next==='map'?.8:1};$('toast').hidden=true;render();}
function updateSearch(){const result=M.search(query);$('searchResults').innerHTML=result.length?placeRows(result):'<div class="empty">沒有符合的示範地點。<br>試試「咖啡」、「公園」或「圖書館」。</div>';$('resultCount').textContent=`${result.length} 個地點`;}
function selectPlace(id){selected=M.places.find(p=>p.id===id)||M.places[0];preferences.recents=[selected.id,...preferences.recents.filter(x=>x!==selected.id)].slice(0,3);persist();go('route');}
function setReminderDistance(value){preferences.reminderDistance=M.reminderDistance(value);persist();if($('distanceValue'))$('distanceValue').textContent=`${preferences.reminderDistance} 公尺`;if($('reminderDistance')){$('reminderDistance').value=preferences.reminderDistance;$('reminderDistance').setAttribute('aria-valuetext',`${preferences.reminderDistance} 公尺`);}}
function setVoice(value){preferences.voice=value;persist();syncAudio(value&&view==='nav'&&running);const button=app.querySelector('[data-action="voice"]');if(button)button.setAttribute('aria-pressed',value);toast(value?'語音提醒已開啟':'語音提醒已關閉');}
function updateAudio(force=false){
  const cue=running&&preferences.voice?M.audioCue(progress,preferences.reminderDistance):null;
  if(!cue){audio.pause();approachAudio.pause();activeCue=null;return;}
  if(force||activeCue!==cue.id){audio.pause();approachAudio.pause();activeCue=cue.id;const track=cue.source==='approach'?approachAudio:audio;try{track.currentTime=cue.offset;}catch{}track.play().catch(()=>toast('語音無法播放，請使用畫面提示'));}
}
function syncAudio(playNow){audio.pause();approachAudio.pause();activeCue=null;if(playNow)updateAudio(true);}
function pause(){running=false;cancelAnimationFrame(raf);syncAudio(false);if(view==='nav')updateNav();}
function resume(){if(view!=='nav')return;if(progress>=32){finish();return;}running=true;lastTick=performance.now();syncAudio(true);updateNav();raf=requestAnimationFrame(tick);}
function tick(now){if(!running||view!=='nav')return;const next=Math.min(32,progress+(now-lastTick)/1000);lastTick=now;
  if(!gatePassed&&progress<18.8&&next>=18.8){progress=18.8;pause();syncAudio(false);return;}
  progress=next;if(progress>=32){finish();return;}updateAudio();updateNav();raf=requestAnimationFrame(tick);
}
function start(){pause();progress=0;gatePassed=false;go('nav');resume();}
function finish(){progress=32;pause();go('complete');}
function seek(value){progress=M.clamp(Number(value)||0,0,32);gatePassed=progress>=23;lastTick=performance.now();if(progress>=32){finish();return;}syncAudio(running);updateNav();}
function updateNav(){if(view!=='nav')return;const s=M.phase(progress,preferences.reminderDistance),[x,y,h]=M.rider(progress,preferences.reminderDistance);$('navEyebrow').textContent=s.eyebrow;$('navTitle').textContent=s.label;$('navDetail').textContent=s.detail;$('navPlay').textContent=s.id==='wait'?'模擬綠燈':running?'暫停示範':'繼續示範';$('navSignal').textContent=s.signal==='red'?'西向紅燈':s.signal==='green'?'西向綠燈':'';$('navSignal').classList.toggle('green',s.signal==='green');$('tripProgress').value=progress;$('progressTime').textContent=`${Math.floor(progress)} / 32 秒`;
  app.querySelector('.rider')?.setAttribute('transform',`translate(${x} ${y})`);app.querySelector('.rider-arrow')?.setAttribute('transform',`rotate(${h})`);
  const first=app.querySelector('.route-one'),second=app.querySelector('.route-two');if(first)first.style.opacity=progress>=23?'.3':'1';if(second){second.setAttribute('stroke',progress>=23?'#0F3B27':'#8FB39B');second.setAttribute('stroke-dasharray',progress>=23?'':'11 15');second.setAttribute('stroke-width',progress>=23?'19':'5');app.querySelector('.route-core')?.setAttribute('opacity',progress>=23?'1':'0');}
}
function cameraRender(){camera=M.mapCamera(camera);app.querySelector('.map-camera')?.setAttribute('transform',`translate(${camera.x} ${camera.y}) translate(330 550) scale(${camera.zoom}) translate(-330 -550)`);}
function zoom(amount){camera.zoom=M.clamp(camera.zoom+amount,.45,2.5);cameraRender();}
function setupMap(){const svg=app.querySelector('.map-svg');if(!svg)return;let drag=null;
  svg.addEventListener('pointerdown',e=>{if(e.button!==0)return;delete svg.dataset.dragged;if(e.target.closest('[data-action]'))return;drag={x:e.clientX,y:e.clientY,px:camera.x,py:camera.y,moved:false};svg.setPointerCapture(e.pointerId);svg.classList.add('dragging');});
  svg.addEventListener('pointermove',e=>{if(!drag)return;const dx=e.clientX-drag.x,dy=e.clientY-drag.y;drag.moved=Math.hypot(dx,dy)>4;const ratio=660/svg.getBoundingClientRect().width;camera.x=drag.px+dx*ratio;camera.y=drag.py+dy*ratio;cameraRender();});
  const end=()=>{if(drag?.moved)svg.dataset.dragged='true';drag=null;svg.classList.remove('dragging');};['pointerup','pointercancel','lostpointercapture'].forEach(name=>svg.addEventListener(name,end));
  svg.addEventListener('wheel',e=>{e.preventDefault();zoom(e.deltaY<0?.1:-.1);},{passive:false});cameraRender();
}
app.addEventListener('click',e=>{
  const a=e.target.closest('[data-action]');if(!a)return;const svg=a.closest('.map-svg');if(svg?.dataset.dragged==='true'){delete svg.dataset.dragged;return;}
  const action=a.dataset.action;
  if(action==='view')go(a.dataset.view);
  if(action==='place')selectPlace(a.dataset.id);
  if(action==='map-place'){browseSelection=a.dataset.id;render();}
  if(action==='browse-route')selectPlace(browseSelection==='zone'?'cafe':browseSelection);
  if(action==='clear-search'){query='';$('destinationSearch').value='';updateSearch();$('destinationSearch').focus();}
  if(action==='favorite'){const i=preferences.favorites.indexOf(selected.id);if(i===-1)preferences.favorites.push(selected.id);else preferences.favorites.splice(i,1);persist();render();toast(i===-1?'已收藏目的地':'已取消收藏');}
  if(action==='start')start();
  if(action==='play'){if(M.phase(progress,preferences.reminderDistance).id==='wait'){gatePassed=true;progress=23;resume();}else running?pause():resume();}
  if(action==='stop'){pause();$('stopDialog').showModal();}
  if(action==='voice')setVoice(!preferences.voice);
  if(action==='reset-distance'){setReminderDistance(150);toast('提醒距離已恢復為 150 公尺');}
  if(action==='zoom-in')zoom(.2);if(action==='zoom-out')zoom(-.2);if(action==='recenter'){camera={x:0,y:0,zoom:1};cameraRender();}
  if(action==='overview'){camera={x:0,y:0,zoom:.45};cameraRender();}
  if(action==='zone'){if(view==='home'||view==='map'){browseSelection='zone';view==='map'?render():go('map');}else toast('文和路 × 學府路：右前方待轉區（示範）');}
  if(action==='reset-saved'){preferences.favorites=[];preferences.recents=[];persist();toast('已清除收藏與最近搜尋');}
});
app.addEventListener('keydown',e=>{if((e.key==='Enter'||e.key===' ')&&e.target.matches('[data-action="zone"],[data-action="map-place"]')){e.preventDefault();e.target.dispatchEvent(new MouseEvent('click',{bubbles:true}));}});
$('tripProgress').oninput=e=>{const value=e.target.value;pause();seek(value);};document.querySelectorAll('[data-jump]').forEach(b=>b.onclick=()=>{pause();seek(b.dataset.jump==='reminder'?M.reminderTime(preferences.reminderDistance):Number(b.dataset.jump));});
$('resetApp').onclick=()=>go('home');$('cancelStop').onclick=()=>{$('stopDialog').close();resume();};$('confirmStop').onclick=()=>{$('stopDialog').close();go('route');};$('stopDialog').addEventListener('cancel',()=>resume());
document.addEventListener('visibilitychange',()=>{if(document.hidden&&running)pause();});window.addEventListener('pagehide',()=>pause());render();
