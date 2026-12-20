#ifndef WEB_DASHBOARD_HTML_H
#define WEB_DASHBOARD_HTML_H

#include <pgmspace.h>

// Trang cứu hộ /lite 4-tab Modern Smart Home Dark (~9 KB) khi chưa có thẻ SD /www hoặc cần nạp lại UI & Web OTA.
static const char WEB_INDEX_HTML[] PROGMEM = R"rawliteral(
<!doctype html><html lang="vi"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Bedlight Lite (Rescue UI)</title>
<style>
:root{--bg:#090d16;--card:#111826;--bd:#233047;--txt:#f1f5f9;--mut:#94a3b8;--acc:#22d3ee;--ok:#10b981;--warn:#f59e0b;--bad:#f43f5e}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--txt);font-family:system-ui,-apple-system,sans-serif;padding:12px}
.wrap{max-width:780px;margin:0 auto;display:grid;gap:10px}
.card{background:var(--card);border:1px solid var(--bd);border-radius:14px;padding:12px}
.hdr{display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px}
h1{font-size:15px;margin:0;color:var(--acc)}h2{font-size:12px;margin:0 0 8px;color:var(--acc);text-transform:uppercase;letter-spacing:.04em}
.tabs{display:flex;gap:6px;flex-wrap:wrap}.tab{padding:6px 10px;border-radius:10px;border:1px solid transparent;background:transparent;color:var(--mut);font-size:12px;font-weight:600;cursor:pointer}
.tab.act{background:rgba(34,211,238,.16);border-color:rgba(34,211,238,.45);color:#cffafe}
.row{display:flex;gap:7px;align-items:center;flex-wrap:wrap;margin:6px 0}
.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(108px,1fr));gap:6px}
.kpi{background:#0b1120;border:1px solid var(--bd);border-radius:10px;padding:8px;font-size:11px;color:var(--mut)}.kpi b{display:block;font-size:14px;color:var(--txt);margin-top:2px}
.pill{font-size:11px;padding:3px 9px;border-radius:999px;background:#1e293b;border:1px solid var(--bd);color:var(--mut)}
button,.btn{background:#182235;color:var(--txt);border:1px solid #334155;border-radius:9px;padding:7px 11px;font-size:12px;font-weight:600;cursor:pointer;text-decoration:none}
button:hover,.btn:hover{border-color:var(--acc)}.b-on{background:rgba(16,185,129,.22);border-color:var(--ok);color:#6ee7b7}.b-warn{background:rgba(245,158,11,.2);border-color:var(--warn);color:#fcd34d}.b-off{background:rgba(244,63,94,.2);border-color:var(--bad);color:#fda4af}.b-acc{background:rgba(34,211,238,.18);border-color:var(--acc);color:#cffafe}
input[type=text],input[type=password],input[type=file]{background:#090f1c;color:#fff;border:1px solid var(--bd);border-radius:8px;padding:6px 9px;font-size:12px}
input[type=range]{width:100%;accent-color:var(--acc)}.mut{font-size:12px;color:var(--mut)}.hid{display:none}
</style></head><body><div class="wrap">
<div class="card hdr">
  <div><h1>Bedlight Lite (4-Tab Rescue)</h1><div id="meta" class="mut">Đang đọc trạng thái...</div></div>
  <div class="tabs">
    <button id="tb0" class="tab act" onclick="swTab(0)">Điều khiển</button>
    <button id="tb1" class="tab" onclick="swTab(1)">LED FFT</button>
    <button id="tb2" class="tab" onclick="swTab(2)">Hệ thống</button>
    <button id="tb3" class="tab" onclick="swTab(3)">SD / OTA</button>
  </div>
  <div class="row" style="margin:0"><span id="badge" class="pill">--</span><a class="btn b-acc" href="/">UI Đầy đủ</a></div>
</div>

<div id="p0" class="grid" style="grid-template-columns:1fr;gap:10px">
  <div class="card">
    <h2>Phòng ngủ &amp; Radar</h2>
    <div class="grid">
      <div class="kpi">Nhiệt độ<b id="kT">--</b></div>
      <div class="kpi">Độ ẩm<b id="kH">--</b></div>
      <div class="kpi">CO₂<b id="kC">--</b></div>
      <div class="kpi">Ánh sáng<b id="kL">--</b></div>
      <div class="kpi">Radar<b id="kR">--</b></div>
    </div>
  </div>
  <div class="card">
    <h2>Đèn ngủ &amp; Quạt</h2>
    <div class="row">
      <button id="bLmp" onclick="ctrl({action:1})">Đèn: --</button>
      <button id="bFan" onclick="ctrl({action:2})">Quạt: --</button>
      <button id="bAuto" onclick="ctrl({action:26})">Auto Đèn: --</button>
      <button id="bBedMan" onclick="ctrl({action:32})">Thủ công tạm: --</button>
      <button onclick="ctrl({lamp:25})">Ngủ</button>
      <button onclick="ctrl({lamp:255})">100%</button>
      <button class="b-off" onclick="ctrl({action:7})">Tắt hết</button>
    </div>
    <div class="row" style="margin-top:8px">
      <span class="mut">Độ sáng đèn: <b id="brLbl">0</b></span>
      <input id="br" type="range" min="0" max="255" oninput="$('brLbl').textContent=this.value" onchange="ctrl({lamp:+this.value})">
    </div>
  </div>
</div>

<div id="p1" class="card hid">
  <h2>Bảng LED Matrix FFT 32×16 <span id="fftMeta" class="pill" style="margin-left:6px">--</span></h2>
  <div class="row">
    <button id="bFft" onclick="ctrl({fft_power:'toggle'})">FFT: --</button>
    <button id="bFftAuto" onclick="ctrl({action:11})">Auto FFT: --</button>
    <button id="bFftMan" onclick="ctrl({action:33})">Thủ công tạm: --</button>
    <button onclick="ctrl({action:25})">Ngủ/Max</button>
  </div>
  <div class="row"><span class="mut">Độ sáng FFT: <b id="fBrLbl">180</b></span><input id="fBr" type="range" min="10" max="255" oninput="$('fBrLbl').textContent=this.value" onchange="ctrl({fft_br:+this.value})"></div>
  <div class="row"><span class="mut">Tốc độ FFT: <b id="fSpdLbl">100%</b></span><input id="fSpd" type="range" min="10" max="200" oninput="$('fSpdLbl').textContent=this.value+'%'" onchange="ctrl({fft_spd:+this.value})"></div>
  <div class="grid" id="thmGrid"></div>
</div>

<div id="p2" class="grid hid" style="grid-template-columns:1fr;gap:10px">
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
    <h2>Sức khỏe &amp; Điều khiển Hệ thống</h2>
    <div id="hLine" class="mut" style="margin-bottom:8px">--</div>
    <div class="row">
      <button id="bSd" onclick="scr('sd_toggle')">SD: --</button>
      <button class="b-warn" onclick="if(confirm('Khởi động lại ESP32-S3 LED FFT?'))scr('fft_reboot')">Reboot LED FFT</button>
      <button class="b-off" onclick="if(confirm('Khởi động lại ESP32 Bedlight?'))scr('reboot')">Reboot Bedlight</button>
    </div>
  </div>
</div>

<div id="p3" class="grid hid" style="grid-template-columns:1fr;gap:10px">
  <div class="card">
    <h2>Khôi phục Web UI đầy đủ lên SD (/www)</h2>
    <div class="row"><input id="wwwDir" type="file" webkitdirectory multiple><button class="b-acc" onclick="upWww('wwwDir',true)">Upload thư mục vui vui</button></div>
    <div class="row"><input id="wwwFiles" type="file" multiple><input id="wwwPrefix" type="text" placeholder="Thư mục con (vd: js/)" style="width:170px"><button onclick="upWww('wwwFiles',false)">Upload từng file</button></div>
    <div id="wwwMsg" class="mut"></div>
  </div>
  <div class="card">
    <h2>Cứu hộ Web OTA (.bin)</h2>
    <div class="row"><input id="otaFile" type="file" accept=".bin" style="flex:1"><button class="b-on" onclick="upOta()">Nạp Firmware OTA</button></div>
    <div id="otaMsg" class="mut"></div>
  </div>
</div>
</div>
<script>
const $=id=>document.getElementById(id),K='ee_bedlight_device_token';
const THMS=['0: F1','1: Lửa','2: Mưa','3: Sóng','4: Nyan','5: Bánh','6: Sao băng','7: Phòng'];
let curTab=0;
function swTab(n){curTab=n;for(let i=0;i<4;i++){$('p'+i).classList.toggle('hid',i!==n);$('tb'+i).classList.toggle('act',i===n);}}
function getTok(){return(localStorage.getItem(K)||'').trim();}
function saveTok(){const v=$('tok').value.trim();if(v)localStorage.setItem(K,v);else localStorage.removeItem(K);$('tokMsg').textContent=v?'Đã lưu token.':'Đã xóa token.';}
function hdrs(x={}){const t=getTok();if(t)x['X-Device-Token']=t;return x;}
async function postForm(p,o){
  const r=await fetch('/api/'+p,{method:'POST',headers:hdrs({'Content-Type':'application/x-www-form-urlencoded'}),body:new URLSearchParams(o).toString()});
  if(r.status===401){$('tokMsg').textContent='HTTP 401: Thiếu hoặc sai X-Device-Token!';swTab(2);throw new Error('401');}
  setTimeout(loadAll,220);
}
function ctrl(o){postForm('control',o).catch(()=>{});}
function scr(c){postForm('screen',{cmd:c}).catch(()=>{});}
function mkBtnCls(b,on,clsOn){b.className=on?clsOn:'';}
async function loadAll(){
  try{
    const [sr,hr]=await Promise.all([fetch('/api/status',{cache:'no-store'}),fetch('/api/health',{cache:'no-store'})]);
    const s=await sr.json(),h=await hr.json(),rm=s.room||{},b=h.bedlight||{},f=h.fft||{};
    $('badge').textContent=s.sd?'SD OK':'No SD';
    $('meta').textContent=`${s.time||'--'} · IP ${s.ip||'--'} · ${s.rssi||'--'}dBm · Up ${s.uptimeSec||0}s`;
    $('kT').textContent=rm.hasTemp?Number(rm.temp).toFixed(1)+' °C':'--';
    $('kH').textContent=rm.hum>0?Number(rm.hum).toFixed(0)+' %':'--';
    $('kC').textContent=rm.co2>0?rm.co2+' ppm':'--';
    $('kL').textContent=rm.vemlOk?Number(rm.lux||0).toFixed(1)+' Lx':'--';
    $('kR').textContent=s.radar?(s.dist+' cm'):(s.cd>=0?`Tắt ${s.cd}s`:'Trống');
    $('br').value=s.lamp||0;$('brLbl').textContent=s.lamp||0;
    $('bLmp').textContent=s.lamp>0?`Đèn: ${Math.round(s.lamp*100/255)}%`:'Đèn: TẮT';mkBtnCls($('bLmp'),s.lamp>0,'b-warn');
    $('bFan').textContent=s.fan?'Quạt: BẬT':'Quạt: TẮT';mkBtnCls($('bFan'),!!s.fan,'b-acc');
    $('bAuto').textContent=s.autoMode!==false?'Auto Đèn: BẬT':'Auto Đèn: TẮT';$('bAuto').className=s.autoMode!==false?'b-on':'b-off';
    $('bBedMan').textContent=s.bedTempManual?'Thủ công tạm: BẬT':'Thủ công tạm: TẮT';mkBtnCls($('bBedMan'),!!s.bedTempManual,'b-warn');
    $('bFft').textContent=s.fftOn?'FFT: BẬT':'FFT: TẮT';mkBtnCls($('bFft'),!!s.fftOn,'b-acc');
    $('bFftAuto').textContent=s.fftAutoMode!==false?'Auto FFT: BẬT':'Auto FFT: TẮT';$('bFftAuto').className=s.fftAutoMode!==false?'b-on':'b-off';
    $('bFftMan').textContent=s.fftTempManual?'Thủ công tạm: BẬT':'Thủ công tạm: TẮT';mkBtnCls($('bFftMan'),!!s.fftTempManual,'b-warn');
    $('fftMeta').textContent=s.fftOnline?(s.fftHealthOk?`${s.fftEstMa||0}mA · HW ${s.fftHwBr||0}`:'Online'):'Offline';
    $('fBr').value=s.fftBr||180;$('fBrLbl').textContent=s.fftBr||180;
    $('fSpd').value=s.fftSpd||100;$('fSpdLbl').textContent=(s.fftSpd||100)+'%';
    $('thmGrid').innerHTML=THMS.map((n,i)=>`<button class="${s.fftTheme==i?'b-acc':''}" onclick="ctrl({fft_theme:${i}})">${n}</button>`).join('');
    $('bSd').textContent=s.sd?'Tháo thẻ SD':'Đọc lại thẻ SD';
    $('hLine').textContent=`Bedlight Heap ${b.freeHeapKb||'--'}/${b.minFreeHeapKb||'--'} KB · Drops WF:${b.wifiDrops||0} FB:${b.fbFails||0} | FFT ${f.online?'ON':'OFF'} Heap ${f.freeHeapKb||'--'} KB`;
  }catch(e){$('meta').textContent='Không đọc được /api/status';}
}
async function upWww(inpId,isDir){
  const files=Array.from($(inpId).files||[]);if(!files.length)return alert('Chưa chọn file!');
  const pre=$('wwwPrefix')?$('wwwPrefix').value.trim().replace(/^\/+|\/+$/g,''):'';
  let ok=0,fail=0;
  for(let i=0;i<files.length;i++){
    const f=files[i],rel=isDir&&f.webkitRelativePath?f.webkitRelativePath.replace(/^[^/]+\//,''):(pre?pre+'/'+f.name:f.name);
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
