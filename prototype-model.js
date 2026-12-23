(function(root){
  const places=[
    {id:'cafe',name:'青森咖啡',address:'學府路 28 號',distance:'1.8 公里',minutes:6,category:'咖啡'},
    {id:'library',name:'城市圖書館',address:'學府路 66 號',distance:'2.4 公里',minutes:8,category:'圖書館'},
    {id:'park',name:'文和公園',address:'學府路 12 號',distance:'1.2 公里',minutes:5,category:'公園'}
  ];
  const clamp=(v,min,max)=>Math.max(min,Math.min(max,v));
  const ease=p=>{p=clamp(p,0,1);return p*p*(3-2*p);};
  const mix=(a,b,p)=>a+(b-a)*clamp(p,0,1);
  function reminderDistance(value){return Number.isFinite(value)?clamp(Math.round(value),100,200):150;}
  function reminderTime(value=150){const d=reminderDistance(value);return d>=150?(300-d)/50:3+(150-d)/14;}
  function distanceAt(t){return t<3?Math.round(300-t*50):Math.max(65,150-Math.floor((t-3)*14));}
  function audioCue(t,distance=150){
    const start=reminderTime(distance)+.1;
    if(t>=start&&t<start+3.2)return {id:'approach',source:'approach',offset:t-start};
    for(const [id,begin,end]of [['enter',10,13.8],['wait',16.4,18.8],['go',23.3,27]])if(t>=begin&&t<end)return {id,source:'navigation',offset:t};
    return null;
  }
  function mapCamera(value){
    const z=clamp(Number.isFinite(value.zoom)?value.zoom:1,.45,2.5);
    return {x:clamp(Number.isFinite(value.x)?value.x:0,330-900*z,900*z-330),y:clamp(Number.isFinite(value.y)?value.y:0,550-1450*z,1250*z-550),zoom:z};
  }
  function phase(t,distance=150){
    t=clamp(Number.isFinite(t)?t:0,0,32);
    if(t<reminderTime(distance))return {id:'approach',label:'下個路口左轉',detail:'沿規劃路線行駛',eyebrow:`${distanceAt(t)} 公尺後`,signal:null};
    if(t<9)return {id:'right',label:'提前靠右',detail:'確認右側安全，依標線行駛',eyebrow:`${distanceAt(t)} 公尺後`,signal:null};
    if(t<16)return {id:'enter',label:'通過路口後進區',detail:'依號誌直行，沿藍色路線進入',eyebrow:'前方待轉區',signal:null};
    if(t<23)return {id:'wait',label:'停等號誌',detail:'等候此行進方向綠燈',eyebrow:'已進入待轉區',signal:'red'};
    if(t<29)return {id:'go',label:'確認安全後直行',detail:'沿路線完成第二段通行',eyebrow:'綠燈亮起',signal:'green'};
    return {id:'done',label:'兩段式左轉完成',detail:'繼續沿原路線行駛',eyebrow:'已完成',signal:null};
  }
  function rider(t,distance=150){
    t=clamp(t,0,32);
    if(t<9){const start=reminderTime(distance),end=Math.min(start+4,8.5),p=clamp((t-start)/(end-start),0,1);const y=t<3?mix(1030,960,t/3):t<7?mix(960,885,(t-3)/4):mix(885,825,(t-7)/2);return [mix(375,418,ease(p)),y,10*Math.sin(p*Math.PI)];}
    if(t<14)return [418,mix(825,620,ease((t-9)/5)),0];
    if(t<16)return [mix(418,498,ease((t-14)/2)),620,mix(0,90,(t-14)/2)];
    if(t<17)return [498,620,mix(90,270,ease(t-16))];
    if(t<23)return [498,620,270];
    if(t<29)return [mix(498,86,ease((t-23)/6)),620,270];
    return [86,620,270];
  }
  function search(query){const q=String(query).trim().toLocaleLowerCase();return places.filter(p=>[p.name,p.address,p.category].some(x=>x.toLocaleLowerCase().includes(q)));}
  function readStored(storage){
    try{const v=JSON.parse(storage.getItem('mototurn-prototype')||'{}');return {voice:typeof v.voice==='boolean'?v.voice:true,reminderDistance:reminderDistance(v.reminderDistance),favorites:Array.isArray(v.favorites)?v.favorites.filter(id=>places.some(p=>p.id===id)):[],recents:Array.isArray(v.recents)?v.recents.filter(id=>places.some(p=>p.id===id)).slice(0,3):[]};}
    catch{return {voice:true,reminderDistance:150,favorites:[],recents:[]};}
  }
  const api={places,clamp,phase,rider,search,readStored,reminderDistance,reminderTime,distanceAt,audioCue,mapCamera};
  if(typeof module!=='undefined')module.exports=api;else root.PrototypeModel=api;
})(typeof window!=='undefined'?window:globalThis);
