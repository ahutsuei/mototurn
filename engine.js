(function(root){
  const rad=x=>x*Math.PI/180;
  const angle=(a,b)=>Math.abs(((a-b+540)%360)-180);
  function distance(a,b){const h=Math.sin(rad(b.lat-a.lat)/2)**2+Math.cos(rad(a.lat))*Math.cos(rad(b.lat))*Math.sin(rad(b.lon-a.lon)/2)**2;return 6371000*2*Math.atan2(Math.sqrt(h),Math.sqrt(Math.max(0,1-h)));}
  function bearing(a,b){const dl=rad(b.lon-a.lon);return (Math.atan2(Math.sin(dl)*Math.cos(rad(b.lat)),Math.cos(rad(a.lat))*Math.sin(rad(b.lat))-Math.sin(rad(a.lat))*Math.cos(rad(b.lat))*Math.cos(dl))*180/Math.PI+360)%360;}
  function eligible({distance:d,accuracy,speed,heading,approachHeading,targetBearing,straight=false}){
    return [d,accuracy,speed,heading,approachHeading,targetBearing].every(Number.isFinite)&&d>=15&&d<=150&&accuracy>=0&&accuracy<=30&&speed>=1.5&&!straight&&angle(heading,approachHeading)<=35&&angle(heading,targetBearing)<=45;
  }
  function validateZones(value){
    if(!Array.isArray(value)||value.length>2000)throw Error('需為 JSON 陣列，最多 2000 筆');
    const ids=new Set();
    return value.map((z,i)=>{
      if(!z||typeof z.id!=='string'||!z.id.trim()||ids.has(z.id)||typeof z.name!=='string'||!z.name.trim()||z.name.length>100||!Number.isFinite(z.lat)||Math.abs(z.lat)>90||!Number.isFinite(z.lon)||Math.abs(z.lon)>180||!Number.isFinite(z.approachHeading)||z.approachHeading<0||z.approachHeading>=360||z.verified!==true||typeof z.source!=='string'||!z.source.trim()||typeof z.verifiedOn!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(z.verifiedOn))throw Error(`第 ${i+1} 筆格式錯誤、ID 重複或未附查核資料`);
      ids.add(z.id);return {...z};
    });
  }
  const api={angle,distance,bearing,eligible,validateZones};
  if(typeof module!=='undefined')module.exports=api;else root.MotoEngine=api;
})(typeof window!=='undefined'?window:globalThis);
