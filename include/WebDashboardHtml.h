#ifndef WEB_DASHBOARD_HTML_H
#define WEB_DASHBOARD_HTML_H

#include <pgmspace.h>

// Trang cứu hộ /lite gọn nhẹ (~9 KB) khi chưa có thẻ SD /www hoặc cần nạp lại UI & Web OTA.
static const char WEB_INDEX_HTML[] PROGMEM = R"rawliteral(
<!doctype html><html lang="vi"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Bedlight Lite (Rescue UI)</title>
<style>
:root{--bg:#0b1120;--card:#111827;--bd:#243247;--txt:#e5edf7;--mut:#94a3b8;--acc:#22d3ee;--ok:#10b981;--warn:#f59e0b;--bad:#ef4444}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--txt);font-family:system-ui,-apple-system,sans-serif;padding:12px}
.wrap{max-width:720px;margin:0 auto;display:grid;gap:10px}
.card{background:var(--card);border:1px solid var(--bd);border-radius:12px;padding:12px}
.hdr{display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px}
h1{font-size:16px;margin:0;color:var(--acc)}h2{font-size:13px;margin:0 0 8px;color:var(--acc);text-transform:uppercase}
.row{display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin:6px 0}
.pill{font-size:11px;padding:3px 9px;border-radius:999px;background:#1e293b;border:1px solid var(--bd);color:var(--mut)}
button,.btn{background:#1e293b;color:#fff;border:1px solid #334155;border-radius:8px;padding:7px 11px;font-size:12px;cursor:pointer;text-decoration:none}
button:hover,.btn:hover{border-color:var(--acc)}.b-on{background:#065f46;border-color:var(--ok)}.b-off{background:#7f1d1d;border-color:var(--bad)}.b-acc{background:#0e7490;border-color:var(--acc)}
input[type=text],input[type=password],input[type=file]{background:#090f1c;color:#fff;border:1px solid var(--bd);border-radius:8px;padding:6px 9px;font-size:12px}
input[type=range]{width:100%;accent-color:var(--acc)}.mut{font-size:12px;color:var(--mut)}
</style></head><body><div class="wrap">
<div class="card hdr">
  <div><h1>Bedlight Lite (Rescue)</h1><div id="meta" class="mut">Đang đọc trạng thái...</div></div>
  <div class="row"><span id="badge" class="pill">--</span><a class="btn b-acc" href="/">Mở UI Đầy đủ (SD)</a></div>
</div>
<div class="card">
  <h2>Xác thực X-Device-Token</h2>
  <div class="row">
    <input id="tok" type="password" placeholder="Dán DEVICE_API_TOKEN" style="flex:1;min-width:180px">
    <button class="b-acc" onclick="saveTok()">Lưu Token</button>
    <button onclick="loadAll()">Làm mới</button>
  </div>
  <div id="tokMsg" class="mut"></div>
</div>
<div class="card">
  <h2>Điều khiển Khẩn cấp</h2>
  <div class="row">
    <button class="b-on" onclick="ctrl({lamp:255})">Đèn MAX</button>
    <button onclick="ctrl({lamp:25})">Đèn Ngủ</button>
    <button class="b-off" onclick="ctrl({lamp:0})">Tắt Đèn</button>
    <button class="b-acc" onclick="ctrl({action:2})">Bật/Tắt Quạt</button>
    <button onclick="ctrl({action:26})">Auto Đèn</button>
    <button onclick="ctrl({action:10})">Bật/Tắt FFT</button>
    <button class="b-off" onclick="if(confirm('Khởi động lại ESP32?'))scr('reboot')">Reboot</button>
  </div>
  <div class="row" style="margin-top:8px">
    <span class="mut">Độ sáng: <b id="brLbl">0</b></span>
    <input id="br" type="range" min="0" max="255" oninput="$('brLbl').textContent=this.value" onchange="ctrl({lamp:+this.value})">
  </div>
  <div id="stLine" class="mut"></div>
</div>
<div class="card">
  <h2>Khôi phục Web UI đầy đủ lên SD (/www)</h2>
  <div class="row">
    <input id="wwwDir" type="file" webkitdirectory multiple>
    <button class="b-acc" onclick="upWww('wwwDir',true)">Upload cả thư mục vui vui</button>
  </div>
  <div class="row">
    <input id="wwwFiles" type="file" multiple>
    <input id="wwwPrefix" type="text" placeholder="Thư mục con (vd: js/ hoặc để trống)" style="width:200px">
    <button onclick="upWww('wwwFiles',false)">Upload từng file</button>
  </div>
  <div id="wwwMsg" class="mut"></div>
</div>
<div class="card">
  <h2>Cứu hộ Web OTA (.bin)</h2>
  <div class="row">
    <input id="otaFile" type="file" accept=".bin" style="flex:1">
    <button class="b-on" onclick="upOta()">Nạp Firmware OTA</button>
  </div>
  <div id="otaMsg" class="mut"></div>
</div>
</div>
<script>
const $=id=>document.getElementById(id);
const K='ee_bedlight_device_token';
function getTok(){return (localStorage.getItem(K)||'').trim();}
function saveTok(){const v=$('tok').value.trim();if(v)localStorage.setItem(K,v);else localStorage.removeItem(K);$('tokMsg').textContent=v?'Đã lưu token vào trình duyệt.':'Đã xóa token.';}
function hdrs(x={}){const t=getTok();if(t)x['X-Device-Token']=t;return x;}
async function postForm(p,o){
  const r=await fetch('/api/'+p,{method:'POST',headers:hdrs({'Content-Type':'application/x-www-form-urlencoded'}),body:new URLSearchParams(o).toString()});
  if(r.status===401){$('tokMsg').textContent='HTTP 401: Thiếu hoặc sai X-Device-Token!';throw new Error('401');}
  setTimeout(loadAll,200);
}
function ctrl(o){postForm('control',o).catch(()=>{});}
function scr(c){postForm('screen',{cmd:c}).catch(()=>{});}
async function loadAll(){
  try{
    const [sr,hr]=await Promise.all([fetch('/api/status',{cache:'no-store'}),fetch('/api/health',{cache:'no-store'})]);
    const s=await sr.json(),h=await hr.json();
    $('badge').textContent=s.sd?'SD OK':'No SD';
    $('br').value=s.lamp||0;$('brLbl').textContent=s.lamp||0;
    const b=h.bedlight||{};
    $('meta').textContent=`IP ${s.ip||'--'} | Up ${s.uptimeSec||0}s | Heap ${b.freeHeapKb||'--'}/${b.minFreeHeapKb||'--'} KB`;
    $('stLine').textContent=`Đèn:${s.lamp} | Quạt:${s.fan?'ON':'OFF'} | Auto:${s.autoMode?'ON':'OFF'} | FFT:${s.fftOn?'ON':'OFF'} | Radar:${s.radar?s.dist+'cm':'Trống'}`;
  }catch(e){$('meta').textContent='Không đọc được /api/status';}
}
async function upWww(inpId,isDir){
  const files=Array.from($(inpId).files||[]);if(!files.length)return alert('Chưa chọn file!');
  const pre=$('wwwPrefix')?$('wwwPrefix').value.trim().replace(/^\/+|\/+$/g,''):'';
  let ok=0,fail=0;
  for(let i=0;i<files.length;i++){
    const f=files[i];
    let rel=isDir&&f.webkitRelativePath?f.webkitRelativePath.replace(/^[^/]+\//,''):(pre?pre+'/'+f.name:f.name);
    if(rel.startsWith('.git/')||rel.includes('node_modules/'))continue;
    $('wwwMsg').textContent=`Đang tải (${i+1}/${files.length}): ${rel}`;
    const fd=new FormData();fd.append('file',f,f.name);
    const r=await fetch('/api/www/upload?path='+encodeURIComponent(rel),{method:'POST',headers:hdrs(),body:fd});
    if(r.ok)ok++;else fail++;
  }
  $('wwwMsg').textContent=`Hoàn tất: ${ok} thành công, ${fail} lỗi.`;
}
function upOta(){
  const f=($('otaFile').files||[])[0];if(!f||!f.name.toLowerCase().endsWith('.bin'))return alert('Chọn file .bin!');
  const fd=new FormData();fd.append('file',f,f.name);
  const x=new XMLHttpRequest();
  x.upload.onprogress=e=>{if(e.lengthComputable)$('otaMsg').textContent='Đang nạp: '+Math.round(e.loaded*100/e.total)+'%';};
  x.onload=()=>{$('otaMsg').textContent=x.status===200?'OTA OK! Đang khởi động lại...':'Lỗi '+x.status+': '+x.responseText;};
  x.onerror=()=>{$('otaMsg').textContent='Mất kết nối OTA';};
  x.open('POST','/api/ota/firmware');const t=getTok();if(t)x.setRequestHeader('X-Device-Token',t);x.send(fd);
}
window.addEventListener('DOMContentLoaded',()=>{$('tok').value=getTok();loadAll();});
</script></body></html>
)rawliteral";

#endif // WEB_DASHBOARD_HTML_H
