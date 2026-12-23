"""每次上傳前執行：更新版本號，讓手機自動載入最新檔案。"""
import re,time
v=time.strftime('%Y%m%d%H%M%S')
for f in ('index.html','app.html'):
    t=open(f,encoding='utf-8',newline='').read()
    t=re.sub(r'<script data-version>.*?</script>','',t,flags=re.S)
    t=re.sub(r'((?:href|src)=)"?((?:vendor/leaflet/)?[\w-]+\.(?:css|js))(?:\?v=\d+)?"?',rf'\1"\2?v={v}"',t)
    check=f"<script data-version>fetch('version.txt?'+Date.now(),{{cache:'no-store'}}).then(r=>r.ok?r.text():'').then(v=>{{v=v.trim();if(/^\\d+$/.test(v)&&v!=='{v}'&&!location.search.includes(v))location.replace(location.pathname+'?v='+v);}}).catch(()=>{{}});</script>"
    t=t.replace('</head>',check+'</head>',1)
    open(f,'w',encoding='utf-8',newline='').write(t)
open('version.txt','w').write(v+'\n');print(v)
