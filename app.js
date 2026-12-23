'use strict';
const $=id=>document.getElementById(id);
const engine=window.MotoEngine;
let mode='sim',running=false,timer=null,watch=null,zones=[],lastPosition=null,simAlerted=false,compact=false;
const cooldown=new Map();
function log(message){const li=document.createElement('li'),t=document.createElement('time'),s=document.createElement('span');t.textContent=new Date().toLocaleTimeString('zh-TW',{hour12:false,hour:'2-digit',minute:'2-digit',second:'2-digit'});s.textContent=message;li.append(t,s);$('log').prepend(li);while($('log').children.length>30)$('log').lastElementChild.remove();}
function speak(message,force=false){
  if(!('speechSynthesis' in window)){$('voiceStatus').textContent='此瀏覽器不支援語音，請使用視覺提醒。';return;}
  if(!force&&!$('voice').checked)return;
  speechSynthesis.cancel();const u=new SpeechSynthesisUtterance(message);u.lang='zh-TW';u.rate=.95;
  const v=speechSynthesis.getVoices().find(v=>/zh[-_]TW/i.test(v.lang));if(v)u.voice=v;
  u.onstart=()=>{$('voiceStatus').textContent='正在播放提醒…';};u.onend=()=>{$('voiceStatus').textContent='語音播放完成';};u.onerror=()=>{$('voiceStatus').textContent='語音無法播放，請確認裝置語音設定。';};
  speechSynthesis.speak(u);
}
function stopSimulation(){running=false;clearInterval(timer);timer=null;$('play').textContent='▶ 開始模擬';$('runBadge').textContent='準備就緒';}
function stopGps(writeLog=true){if(watch!==null){navigator.geolocation.clearWatch(watch);watch=null;if(writeLog)log('已停止 GPS 定位');}$('locate').disabled=false;$('runBadge').textContent='定位已停止';}
function setMode(next){if(mode===next)return;stopSimulation();stopGps(false);if('speechSynthesis'in window)speechSynthesis.cancel();mode=next;
  $('simTab').classList.toggle('active',next==='sim');$('gpsTab').classList.toggle('active',next==='gps');$('simControls').hidden=next!=='sim';$('gpsControls').hidden=next!=='gps';$('gpsLayer').hidden=next!=='gps';$('streetMap').hidden=next==='gps';
  $('controlTitle').textContent=next==='sim'?'騎乘模擬器':'GPS 測試設定';$('controlDescription').textContent=next==='sim'?'拖動距離，或讓騎士自動接近路口。':'真實位置與你匯入的路口比對。';$('modeBadge').textContent=next==='sim'?'示範資料':'真實 GPS';$('mapCaption').textContent=next==='sim'?'示意路網 · 非 Google Maps 圖資':'GPS 測試 · 無即時地圖';
  $('mapsLink').href='https://www.google.com/maps';lastPosition=null;cooldown.clear();
  if(next==='sim'){simAlerted=false;renderSimulation();}else{setFloat('等待定位','—','尚未開始定位，不會發出路口提醒。','尚未啟動');$('gpsMessage').textContent='按右側「開始定位」取得目前座標。位置只在這個瀏覽器中處理。';$('coords').textContent='尚未開始定位';}
  log(next==='sim'?'切換到模擬騎乘':'切換到 GPS 測試（未啟動定位）');
}
function setFloat(title,d,detail,state,alert=false){$('alertTitle').textContent=title;$('distanceText').replaceChildren(document.createTextNode(`${d} `));if(d!=='—'){const small=document.createElement('small');small.textContent='公尺';$('distanceText').append(small);}$('alertDetail').textContent=detail;$('floatState').textContent=state;$('floating').classList.toggle('alert',alert);}
function renderSimulation(){
  const d=Number($('distance').value),scenario=$('scenario').value;$('sliderValue').textContent=d;
  $('rider').setAttribute('transform',`translate(479 ${335+d*.85})`);$('riderArrow').setAttribute('transform',scenario==='opposite'?'rotate(180)':'');
  const hints={normal:'接近 150 公尺時，觸發一次待轉提示。',opposite:'行進方向相反，系統不發出待轉提醒。',poor:'模擬 GPS 精度 80 公尺，暫停路口提醒。',straight:'僅模擬模式知道路線直行，GPS 模式無此資訊。'};
  $('scenarioHint').textContent=hints[scenario];
  const ok=engine.eligible({distance:d,accuracy:scenario==='poor'?80:10,speed:6,heading:scenario==='opposite'?180:0,approachHeading:0,targetBearing:0,straight:scenario==='straight'});
  if(d>170)simAlerted=false;
  if(scenario==='poor')setFloat('GPS 精度不足',d,'模擬定位誤差 80 公尺，路口語音暫停。','精度不足');
  else if(scenario==='opposite')setFloat('反向行駛，不觸發提醒',d,'附近路口位於另一個行進方向。','方向不符');
  else if(scenario==='straight')setFloat('模擬路線：繼續直行',d,'模擬路線不需左轉，因此不發出待轉語音。','模擬路線判斷');
  else if(d<15)setFloat('已接近示範路口',d,'請依現場號誌行駛；這是模擬畫面。','已抵達');
  else if(ok)setFloat('前方有示範待轉區',d,'若需左轉，請留意現場標誌與號誌。','提醒已觸發',true);
  else setFloat('前方有示範待轉區',d,'若需左轉，請留意現場標誌與號誌。','持續偵測中');
  if(ok&&!simAlerted){simAlerted=true;log(`示範提醒：前方約 ${d} 公尺有待轉區`);speak(`示範提醒。前方約 ${d} 公尺有待轉區。若需左轉，請留意現場標誌與號誌。`);}
}
$('play').onclick=()=>{if(running){stopSimulation();log('已暫停模擬');return;}if(Number($('distance').value)<=0){$('distance').value=300;simAlerted=false;}running=true;$('play').textContent='Ⅱ 暫停模擬';$('runBadge').textContent='模擬騎乘中';log('開始模擬騎乘');timer=setInterval(()=>{const d=Math.max(0,Number($('distance').value)-5);$('distance').value=d;renderSimulation();if(d===0){stopSimulation();$('runBadge').textContent='模擬已完成';log('已抵達示範路口');}},300);};
$('reset').onclick=()=>{stopSimulation();$('distance').value=300;$('scenario').value='normal';simAlerted=false;renderSimulation();log('已重設模擬');};
$('distance').oninput=renderSimulation;$('scenario').onchange=()=>{simAlerted=false;renderSimulation();log(`切換情境：${$('scenario').selectedOptions[0].textContent}`);};
$('simTab').onclick=()=>setMode('sim');$('gpsTab').onclick=()=>setMode('gps');
$('testVoice').onclick=()=>speak('示範提醒。前方一百五十公尺有待轉區。若需左轉，請留意現場標誌與號誌。',true);
$('voice').onchange=()=>{if($('voice').checked)speak('語音提醒已開啟',true);else if('speechSynthesis'in window)speechSynthesis.cancel();};
$('clearLog').onclick=()=>{$('log').replaceChildren();log('測試紀錄已清除');};
$('help').onclick=()=>$('helpDialog').showModal();$('closeHelp').onclick=()=>$('helpDialog').close();
$('minimize').onclick=()=>{compact=!compact;$('floatContent').hidden=compact;$('minimize').textContent=compact?'+':'−';$('minimize').setAttribute('aria-label',compact?'展開提醒':'收合提醒');};
let drag=null;
$('dragHandle').addEventListener('pointerdown',e=>{if(e.target.closest('button'))return;const r=$('floating').getBoundingClientRect();drag={dx:e.clientX-r.left,dy:e.clientY-r.top};$('dragHandle').setPointerCapture(e.pointerId);});
$('dragHandle').addEventListener('pointermove',e=>{if(!drag)return;const m=$('map').getBoundingClientRect(),f=$('floating');f.style.left=Math.max(0,Math.min(m.width-f.offsetWidth,e.clientX-m.left-drag.dx))+'px';f.style.top=Math.max(0,Math.min(m.height-f.offsetHeight,e.clientY-m.top-drag.dy))+'px';});
['pointerup','pointercancel','lostpointercapture'].forEach(name=>$('dragHandle').addEventListener(name,()=>drag=null));
window.addEventListener('resize',()=>{const f=$('floating'),m=$('map');f.style.left=Math.max(0,Math.min(f.offsetLeft,m.clientWidth-f.offsetWidth))+'px';f.style.top=Math.max(0,Math.min(f.offsetTop,m.clientHeight-f.offsetHeight))+'px';});
function processPosition(p){
  if(mode!=='gps'||watch===null)return;lastPosition=p;
  const c=p.coords,current={lat:c.latitude,lon:c.longitude};
  $('coords').textContent=`${c.latitude.toFixed(6)}, ${c.longitude.toFixed(6)} · 精度 ±${Math.round(c.accuracy)} m`;
  $('gpsMessage').textContent='位置已取得。此測試不讀取 Google Maps 導航路線。';$('runBadge').textContent='GPS 定位中';
  $('mapsLink').href=`https://www.google.com/maps/search/?api=1&query=${c.latitude},${c.longitude}`;
  if(Date.now()-p.timestamp>10000||c.accuracy>30){setFloat('等待可靠 GPS 定位','—','位置過期或精度不足，語音提醒暫停。','定位品質不足');return;}
  if(!zones.length){setFloat('尚無已確認路口','—','請先匯入資料。沒有資料不代表無需待轉。','定位已取得');return;}
  const nearby=zones.map(z=>({...z,d:engine.distance(current,z),target:engine.bearing(current,z)})).sort((a,b)=>a.d-b.d);
  const closest=nearby[0];
  if(closest.d>500){setFloat('附近無已收錄路口','—','尚未收錄不代表路口無需待轉。','持續定位中');return;}
  const match=nearby.find(z=>engine.eligible({distance:z.d,accuracy:c.accuracy,speed:c.speed,heading:c.heading,approachHeading:z.approachHeading,targetBearing:z.target}));
  const z=match||closest;
  setFloat(z.name,Math.round(z.d),match?'若需左轉，請留意現場標誌與號誌。':'附近有已收錄路口；方向或速度不足，不發出語音。',match?'符合接近條件':'附近路口',Boolean(match));
  if(match){const now=Date.now();if(!cooldown.has(z.id)||now-cooldown.get(z.id)>=120000){cooldown.set(z.id,now);log(`GPS 提醒：${z.name}，約 ${Math.round(z.d)} 公尺`);speak(`前方約 ${Math.round(z.d)} 公尺有已收錄待轉區。若需左轉，請留意現場標誌與號誌。`);}}
}
$('locate').onclick=()=>{
  if(!window.isSecureContext){$('gpsMessage').textContent='定位需 HTTPS 或 localhost，請從安全連線開啟。';log('定位未啟動：需安全連線');return;}
  if(!navigator.geolocation){$('gpsMessage').textContent='此瀏覽器不支援 GPS 定位。';return;}
  stopGps(false);$('locate').disabled=true;$('runBadge').textContent='等待定位';$('gpsMessage').textContent='正在請求位置，請允許瀏覽器定位權限…';
  watch=navigator.geolocation.watchPosition(processPosition,e=>{if(mode!=='gps'||watch===null)return;const message=({1:'定位權限未允許，請到瀏覽器設定開啟。',2:'目前無法取得位置，請檢查手機 GPS。',3:'定位逾時，請到訊號較好的地方再試。'})[e.code]||'定位失敗';stopGps(false);lastPosition=null;$('coords').textContent='沒有有效位置';$('gpsMessage').textContent=message;setFloat('定位未取得','—',message,'提醒暫停');log(message);},{enableHighAccuracy:true,maximumAge:2000,timeout:15000});log('已請求手機 GPS 定位');
};
$('stopGps').onclick=()=>{stopGps();lastPosition=null;$('gpsMessage').textContent='已停止定位。你可以隨時重新開始。';setFloat('定位已停止','—','已停止取得位置，不會發出路口提醒。','已停止');};
setInterval(()=>{if(mode==='gps'&&watch!==null&&lastPosition&&Date.now()-lastPosition.timestamp>15000)setFloat('GPS 位置已過期','—','等待新的可靠位置，提醒暫停。','等待定位更新');},3000);
$('import').onchange=async e=>{const file=e.target.files[0];if(!file)return;try{if(file.size>1024*1024)throw Error('檔案超過 1 MB');const parsed=engine.validateZones(JSON.parse(await file.text()));zones=parsed;cooldown.clear();$('zoneCount').textContent=`已匯入 ${zones.length} 筆路口（本次頁面有效）。已確認標記由資料提供者負責查核。`;log(`已匯入 ${zones.length} 筆路口`);if(lastPosition)processPosition(lastPosition);}catch(error){$('zoneCount').textContent=`匯入失敗：${error.message}。原資料保留。`;log('匯入失敗，請檢查資料格式');}finally{e.target.value='';}};
$('template').onclick=()=>{const data=[{id:'replace-with-verified-id',name:'欄位範例，請替換成實際已查核路口',lat:23,lon:120,approachHeading:0,verified:false,source:'請填入資料來源或現勘紀錄',verifiedOn:'2026-11-13'}];const url=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:'application/json'}));const a=document.createElement('a');a.href=url;a.download='zones-format-example.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);log('已下載格式範例；請查核並替換座標，不可直接用作交通資料');};
window.addEventListener('pagehide',()=>{stopSimulation();stopGps(false);if('speechSynthesis'in window)speechSynthesis.cancel();});
renderSimulation();
