#ifndef WEB_DASHBOARD_HTML_H
#define WEB_DASHBOARD_HTML_H

#include <pgmspace.h>

static const char WEB_INDEX_HTML[] PROGMEM = R"rawliteral(
<!doctype html><html lang="vi"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Smart Bedlight & FFT Pro</title>
<style>
:root{--bg:#0b0f17;--card:#141a26;--card2:#0f141e;--bd:#253146;--txt:#e6edf7;--mut:#8fa1bc;--acc:#00d2ff;--ok:#22c55e;--warn:#f59e0b;--bad:#ef4444}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--txt);font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;padding:12px}
.wrap{max-width:1060px;margin:0 auto;display:grid;gap:12px}
.hdr{display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;background:var(--card);border:1px solid var(--bd);border-radius:10px;padding:10px 14px}
.hdr h1{font-size:17px;margin:0;color:var(--acc)}
.pill{font-size:12px;padding:3px 10px;border-radius:999px;background:#1d2636;border:1px solid var(--bd);color:var(--mut)}
.tabs{display:flex;gap:6px;flex-wrap:wrap}
.tab{background:#151c29;color:var(--mut);border:1px solid var(--bd);border-radius:8px;padding:8px 13px;font-size:13px;font-weight:600;cursor:pointer}
.tab.active{background:#0e7490;color:#fff;border-color:var(--acc)}
.pane{display:none;gap:12px}.pane.active{display:grid}
.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(300px,1fr));gap:12px}
.card{background:var(--card);border:1px solid var(--bd);border-radius:10px;padding:12px}
.card h2{margin:0 0 10px;font-size:14px;color:var(--acc);border-bottom:1px solid var(--bd);padding-bottom:6px;display:flex;justify-content:space-between;align-items:center;gap:6px}
.row{display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin:8px 0}
.kv{display:grid;grid-template-columns:repeat(auto-fit,minmax(125px,1fr));gap:6px;font-size:13px}
.kv>div{background:var(--card2);padding:7px 9px;border-radius:6px;border:1px solid #1e2738}.kv b{color:#fff}
button,.btn{background:#1f2b3e;color:#fff;border:1px solid #354764;border-radius:6px;padding:7px 11px;font-size:13px;cursor:pointer;text-decoration:none;display:inline-block}
button:hover,.btn:hover{border-color:var(--acc)}
.b-on{background:#166534;border-color:#22c55e}.b-off{background:#7f1d1d;border-color:#ef4444}.b-acc{background:#0e7490;border-color:#00d2ff}.b-warn{background:#92400e;border-color:#f59e0b}
input[type=range]{width:100%;accent-color:var(--acc)}
input[type=text],input[type=number],input[type=file],select{background:var(--card2);color:#fff;border:1px solid var(--bd);border-radius:6px;padding:6px 8px;font-size:13px}
.rbar{position:relative;height:12px;background:#0a0e15;border:1px solid var(--bd);border-radius:999px;overflow:hidden;margin:6px 0}
.rfill{height:100%;background:linear-gradient(90deg,#22c55e,#00d2ff);transition:width .2s}
.rmark{position:absolute;top:0;bottom:0;width:2px;background:#f59e0b}
.wx-h{display:grid;grid-template-columns:repeat(6,1fr);gap:6px;text-align:center;font-size:12px;margin-bottom:10px}
.wx-h>div{background:var(--card2);padding:6px 4px;border-radius:6px;border:1px solid #1e2738}
.wx-d{display:grid;gap:4px;font-size:12px}
.wx-dr{display:grid;grid-template-columns:82px 62px 38px 28px 1fr 38px;align-items:center;gap:6px;background:var(--card2);padding:5px 8px;border-radius:6px}
.dbar{height:6px;background:#1f293a;border-radius:999px;position:relative;overflow:hidden}.dfill{position:absolute;top:0;bottom:0;background:linear-gradient(90deg,#38bdf8,#f59e0b);border-radius:999px}
.gif-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(160px,1fr));gap:10px;margin-top:10px}
.gif-card{background:var(--card2);border:1px solid var(--bd);border-radius:8px;padding:8px;display:grid;gap:6px;text-align:center}
.gif-card img{width:100%;height:105px;object-fit:contain;background:#000;border-radius:4px}
.ir-tbl{display:grid;gap:6px;max-height:460px;overflow:auto}
.ir-row{display:grid;grid-template-columns:155px 108px repeat(3,auto);gap:6px;align-items:center;background:var(--card2);padding:6px 8px;border-radius:6px;font-size:12px}
canvas{width:100%;background:var(--card2);border:1px solid #1e2738;border-radius:8px;display:block;cursor:crosshair}
.ch1{height:200px}.ch2{height:170px}.ch3{height:165px}.ch-sm{height:185px;cursor:default}
.ch-box{background:var(--card2);border:1px solid #1e2738;border-radius:8px;padding:8px;display:grid;gap:6px}
.ch-hdr{display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:6px;font-size:12px;font-weight:600}
.chip{font-size:11px;padding:2px 7px;border-radius:999px;background:#0b1019;border:1px solid #2b3a52;color:#cbd5e1;cursor:pointer;display:inline-flex;align-items:center;gap:4px}
.chip.off{opacity:.45}.chip.act{border-color:var(--acc);color:#67e8f9;background:rgba(0,210,255,.12)}
.charts-wrap{position:relative;display:grid;gap:8px}
#chartTip{position:absolute;z-index:20;display:none;pointer-events:none;min-width:195px;max-width:255px;background:rgba(9,13,22,.96);border:1px solid rgba(0,210,255,.45);border-radius:8px;padding:7px 9px;font-size:11px;line-height:1.4;color:#e2e8f0;box-shadow:0 8px 24px rgba(0,0,0,.55)}
.note{font-size:12px;color:var(--mut)}
@media(max-width:600px){.wx-h{grid-template-columns:repeat(3,1fr)}.ir-row{grid-template-columns:1fr 100px auto auto auto}}
</style></head><body><div class="wrap">
<div class="hdr">
  <h1>SMART BEDLIGHT &amp; FFT PRO</h1>
  <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center">
    <span class="pill" id="wsBadge">Đang kết nối WS...</span>
    <span class="pill" id="topMeta">Đang tải...</span>
  </div>
</div>

<div class="tabs">
  <button class="tab active" onclick="showTab(0,this)">Điều khiển</button>
  <button class="tab" onclick="showTab(6,this)">Thời tiết</button>
  <button class="tab" onclick="showTab(1,this)">Cài đặt Đèn</button>
  <button class="tab" onclick="showTab(5,this)">Cài đặt FFT</button>
  <button class="tab" onclick="showTab(2,this)">Remote IR</button>
  <button class="tab" onclick="showTab(3,this)">Thẻ SD &amp; GIF</button>
  <button class="tab" onclick="showTab(4,this)">Nhật ký &amp; Biểu đồ</button>
</div>

<!-- TAB 0: ĐIỀU KHIỂN -->
<div class="pane active" id="p0">
  <div class="card">
    <h2><span>Kịch bản nhanh (Quick Scenes)</span><span class="pill" id="sleepMeta">Hẹn giờ: Tắt</span></h2>
    <div class="row">
      <button class="b-acc" onclick="scene('work')">Học / Làm việc</button>
      <button class="b-on" onclick="scene('chill')">Thư giãn / Nghe nhạc</button>
      <button class="b-warn" onclick="scene('sleep')">Đi ngủ</button>
      <button class="b-off" onclick="scene('off')">Tắt hết cả phòng</button>
    </div>
    <div class="row">
      <span class="note">Hẹn giờ đi ngủ (tự mờ dần 60s cuối):</span>
      <button onclick="setSleep(15)">15p</button><button onclick="setSleep(30)">30p</button>
      <button onclick="setSleep(45)">45p</button><button onclick="setSleep(60)">60p</button>
      <button class="b-off" onclick="setSleep(0)">Hủy</button>
    </div>
  </div>

  <div class="grid">
    <div class="card">
      <h2><span>Đèn ngủ &amp; Cảm biến Radar HLK</span><span class="pill" id="radarBadge">--</span></h2>
      <div class="kv">
        <div>Đèn ngủ: <b id="lampVal">--</b></div>
        <div>Quạt: <b id="fanVal">--</b></div>
      </div>
      <div class="rbar"><div class="rfill" id="rFill" style="width:0%"></div><div class="rmark" id="rMark" title="Ngưỡng tối đa"></div></div>
      <div class="note" id="rDistTxt">Khoảng cách: -- cm</div>
      <div class="row"><span class="note">Độ sáng đèn: <b id="lampPct">0%</b></span><input id="lampSlider" type="range" min="0" max="255" value="0" oninput="onSlide('lamp',this.value)" onchange="ctrl({lamp:Number(this.value)})"></div>
      <div class="row">
        <button id="autoModeBtn" class="b-on" onclick="ctrl({action:26})">Tự động Đèn: ĐANG BẬT</button>
        <button class="b-acc" onclick="ctrl({action:1})">Bật/Tắt Đèn</button>
        <button class="b-acc" onclick="ctrl({action:2})">Bật/Tắt Quạt</button>
        <button onclick="ctrl({action:3})">Ngủ / Tối đa</button>
        <button class="b-off" onclick="ctrl({action:7})">Tắt Tất Cả</button>
      </div>
    </div>

    <div class="card">
      <h2><span>Bảng LED Matrix FFT 32x16</span><span class="pill" id="fftBadge">--</span></h2>
      <div class="kv">
        <div>Chế độ: <b id="fftMode">--</b></div>
        <div>Chủ đề: <b id="fftTheme">--</b></div>
      </div>
      <div class="row" style="font-size:13px;color:#fde047">Đang phát: <b id="fftTrack">--</b></div>
      <div class="row"><span class="note">Độ sáng LED: <b id="fftBrLbl">180</b></span><input id="fftBr" type="range" min="10" max="255" value="180" oninput="onSlide('fft_br',this.value)" onchange="ctrl({fft_br:Number(this.value)})"></div>
      <div class="row"><span class="note">Tốc độ hiệu ứng: <b id="fftSpdLbl">100%</b></span><input id="fftSpd" type="range" min="10" max="200" value="100" oninput="onSlide('fft_spd',this.value)" onchange="ctrl({fft_spd:Number(this.value)})"></div>
      <div class="row">
        <button class="b-acc" onclick="ctrl({fft_power:'toggle'})">Bật/Tắt FFT</button>
        <button id="fftAutoBtn" class="b-on" onclick="ctrl({action:11})">Tự động FFT: ĐANG BẬT</button>
        <button onclick="ctrl({action:25})">Ngủ/Max FFT</button>
      </div>
      <div class="row" id="themeBtns">
        <button onclick="ctrl({fft_theme:0})">0:F1</button><button onclick="ctrl({fft_theme:1})">1:Lửa</button>
        <button onclick="ctrl({fft_theme:2})">2:Mưa</button><button onclick="ctrl({fft_theme:3})">3:Sóng</button>
        <button onclick="ctrl({fft_theme:4})">4:Nyan</button><button onclick="ctrl({fft_theme:5})">5:Bánh kem</button>
        <button onclick="ctrl({fft_theme:6})">6:Sao băng</button><button onclick="ctrl({fft_theme:7})">7:Phòng</button>
      </div>
    </div>
  </div>

  <div class="card" style="margin-bottom:12px">
    <h2><span>Môi trường Phòng Ngủ (SHT45 • SCD40 • DS3231)</span><span class="pill" id="roomBadge">--</span></h2>
    <div class="kv">
      <div>Nhiệt độ phòng: <b id="roomTemp">--</b></div>
      <div>Độ ẩm phòng: <b id="roomHum">--</b></div>
      <div>Nồng độ CO2: <b id="roomCo2">--</b></div>
      <div>Cảm biến FFT: <b id="roomSens">--</b></div>
      <div>Auto Quạt (Nh/CO2): <b id="fanAutoLbl">--</b></div>
    </div>
  </div>

  <div class="grid">
    <div class="card">
      <h2><span>Màn hình 2.8" &amp; Hệ thống</span><span class="pill" id="tabMeta">Tab 0</span></h2>
      <div class="row">
        <button onclick="scr('tab',0)">Chính</button><button onclick="scr('tab',5)">Thời tiết</button>
        <button onclick="scr('tab',2)">GIF</button><button onclick="scr('tab',3)">FFT</button>
        <button onclick="scr('tab',1)">Cài đặt</button><button onclick="scr('tab',4)">Học IR</button><button onclick="scr('tab',6)">Giám sát</button>
      </div>
      <div class="row">
        <button class="b-on" onclick="scr('wake')">Sáng LCD</button>
        <button onclick="scr('blank')">Tắt nền LCD</button>
        <button class="b-acc" onclick="scr('gif_next')">Đổi GIF</button>
        <button onclick="scr('gif_pin')" id="pinBtn">Ghim GIF</button>
        <button onclick="scr('gif_hud')" id="hudBtn">HUD GIF</button>
        <button class="b-off" onclick="if(confirm('Khởi động lại ESP32 Bedlight?'))scr('reboot')">Khởi động lại</button>
      </div>
    </div>
  </div>
</div>

<!-- TAB 1: CÀI ĐẶT -->
<div class="pane" id="p1">
  <div class="grid">
    <div class="card">
      <h2><span>Cấu hình Hệ thống (NVS Flash)</span><span class="pill" id="cfgLiveDist">Radar: --</span></h2>
      <div class="kv">
        <div>Ngưỡng Radar (cm)<br><input id="cMaxDist" type="number" min="0" max="1000" step="1" style="width:100%"></div>
        <div>Trễ tắt Radar (giây)<br><input id="cOffDelay" type="number" min="0" max="3600" step="1" style="width:100%"></div>
        <div>Sáng đèn ngủ (0..255)<br><input id="cNightBr" type="number" min="0" max="255" step="1" style="width:100%"></div>
        <div>Giờ tối (HH:MM)<br><input id="cEveT" type="time" style="width:100%"></div>
        <div>Giờ đêm (HH:MM)<br><input id="cNigT" type="time" style="width:100%"></div>
        <div>Giờ tắt hẳn (HH:MM)<br><input id="cCurT" type="time" style="width:100%"></div>
        <div>Giờ thức dậy (HH:MM)<br><input id="cWakT" type="time" style="width:100%"></div>
        <div>Sáng LCD ngày (0..255)<br><input id="cLcdBrAct" type="number" min="0" max="255" step="1" style="width:100%"></div>
        <div>Sáng LCD đêm/mờ (0..255)<br><input id="cLcdBrDim" type="number" min="0" max="255" step="1" style="width:100%"></div>
        <div>Tự mờ LCD (0=Tắt, s)<br><input id="cLcdDimSec" type="number" min="0" max="3600" step="1" style="width:100%"></div>
      </div>
      <div class="row">
        <button class="b-on" onclick="saveSettings(false)">Lưu vào Flash</button>
        <button class="b-warn" onclick="if(confirm('Khôi phục cấu hình mặc định?'))saveSettings(true)">Mặc định</button>
      </div>
      <div class="note" id="cfgSaveMsg"></div>
    </div>

    <div class="card">
      <h2><span>Tùy biến 5 Nút bấm nhanh Màn hình</span><button class="b-on" onclick="saveSlots()">Lưu 5 nút</button></h2>
      <div class="kv" id="slotGrid"></div>
      <div class="note" id="slotMsg" style="margin-top:8px"></div>
    </div>
  </div>

  <div class="card" style="margin-bottom:12px">
    <h2><span>Tự động Quạt theo Môi trường (SHT45 + SCD40)</span><span class="pill" id="fanCliBadge">--</span></h2>
    <div class="kv">
      <div><label style="display:flex;align-items:center;gap:6px;cursor:pointer"><input id="cFanCliEn" type="checkbox"> Bật Auto Quạt Nhiệt/CO2</label></div>
      <div><label style="display:flex;align-items:center;gap:6px;cursor:pointer"><input id="cFanSlpEn" type="checkbox"> Cho phép chạy lúc Ngủ sâu</label></div>
      <div>Ngưỡng Nhiệt BẬT (°C)<br><input id="cFanTempOn" type="number" min="20" max="38" step="0.5" style="width:100%"></div>
      <div>Ngưỡng CO2 BẬT (ppm)<br><input id="cFanCo2On" type="number" min="600" max="2500" step="50" style="width:100%"></div>
    </div>
    <div class="row">
      <button class="b-on" onclick="saveClimateSettings(false)">Lưu Auto Quạt</button>
      <button class="b-warn" onclick="if(confirm('Khôi phục cài đặt Auto Quạt về mặc định?'))saveClimateSettings(true)">Mặc định Auto</button>
      <button class="b-acc" onclick="calibrateScd40()">Hiệu chuẩn SCD40 (400 ppm)</button>
      <button class="b-warn" onclick="reinitScd40()">Reset SCD40</button>
      <button onclick="selfTestScd40()">Self-Test SCD40</button>
    </div>
    <div class="note" id="fanCliSaveMsg"></div>
    <div class="note" style="margin-top:4px">Tự tắt khi mát &lt;= (Ngưỡng - 1.0°C) và thoáng &lt;= (Ngưỡng - 150 ppm), giữ tối thiểu 3 phút chống đảo relay.</div>
  </div>

  <div class="grid">
    <div class="card">
      <h2><span>Tọa độ Thời tiết (Ở nhà)</span><button onclick="setBinhTien()">Mặc định Bình Tiên Q.6</button></h2>
      <div class="row">
        Tên <input id="locNameIn" type="text" style="width:140px" placeholder="P. Bình Tiên, Q.6">
        Vĩ độ <input id="latIn" type="text" style="width:95px">
        Kinh độ <input id="lonIn" type="text" style="width:95px">
        <button class="b-acc" onclick="saveLoc()">Lưu &amp; Cập nhật</button>
        <button class="b-on" onclick="syncHomeToPhone()">Lấy từ ĐT</button>
      </div>
      <div class="note" id="locMsg"></div>
    </div>

    <div class="card">
      <h2><span>Sức khỏe Hệ thống (ESP32-S3)</span></h2>
      <div class="kv" id="sysHealth"></div>
    </div>
  </div>
</div>

<!-- TAB 2: REMOTE IR -->
<div class="pane" id="p2">
  <div class="card">
    <h2><span>Cài đặt 30 Phím Remote IR</span><span class="pill" id="irLastBadge">Mã vừa bấm: --</span></h2>
    <div class="row">
      <button class="b-on" onclick="irOp('save')">Lưu 30 phím vào Flash</button>
      <button class="b-warn" onclick="if(confirm('Khôi phục 30 phím về mặc định (chưa lưu Flash)?'))irOp('reset')">Mặc định</button>
      <a class="btn b-acc" href="/api/ir/export" download="bedlight_ir_backup.json">Xuất .json</a>
      <input type="file" id="irFile" accept=".json,application/json" style="width:200px">
      <button onclick="importIr()">Khôi phục .json</button>
    </div>
    <div class="note" id="irStatusMsg">Bấm [Học] rồi chĩa remote vào mắt thu IR trên Bedlight để gán mã trực tiếp.</div>
    <div class="ir-tbl" id="irList" style="margin-top:8px"></div>
  </div>
</div>

<!-- TAB 3: THẺ SD & GIF -->
<div class="pane" id="p3">
  <div class="card">
    <h2><span>Quản lý Thẻ SD &amp; Thư viện GIF (/gifs)</span>
      <span><button onclick="scr('sd_toggle')" id="sdBtn">Tháo / Đọc SD</button> <button onclick="loadGifs()">Tải lại</button></span>
    </h2>
    <div class="kv"><div>Trạng thái SD: <b id="sdStat">--</b></div><div>Dung lượng đã dùng: <b id="sdCap">--</b></div></div>
    <div class="row">
      <input type="file" id="gifFile" accept=".gif,image/gif" multiple style="flex:1">
      <button class="b-acc" onclick="uploadGifs()">Tải lên nhiều GIF</button>
    </div>
    <div class="note" id="upProg">Chọn 1 hoặc nhiều tệp .gif (khuyến nghị &lt;= 320x240) để tải lên qua Wi-Fi.</div>
    <div class="gif-grid" id="gifList"></div>
  </div>
</div>

<!-- TAB 4: NHẬT KÝ & BIỂU ĐỒ -->
<div class="pane" id="p4">
  <div class="card">
    <h2><span>Nhật ký Giấc ngủ &amp; Môi trường (/logs/sleep.csv)</span>
      <span>
        <select id="logSpan" onchange="drawLogs()">
          <option value="60">1 giờ gần nhất</option>
          <option value="180">3 giờ gần nhất</option>
          <option value="360">6 giờ gần nhất</option>
          <option value="720">12 giờ gần nhất</option>
          <option value="1440" selected>24 giờ gần nhất</option>
          <option value="4320">3 ngày gần nhất</option>
          <option value="10080">7 ngày gần nhất</option>
          <option value="0">Tất cả</option>
        </select>
        <button onclick="loadLogs()">Tải lại</button>
        <a class="btn b-acc" href="/api/logs?download=1" download="sleep.csv">Tải CSV</a>
        <a class="btn b-on" href="/api/sleep_sessions?download=1" download="sleep_sessions.csv">Tải Lịch sử Ngủ</a>
        <button class="b-off" onclick="clearLogs()">Xóa log thô</button>
        <button class="b-off" onclick="clearSleepSessions()">Xóa LS Ngủ</button>
      </span>
    </h2>
    <div id="sleepLiveBox" style="background:#0b1220;border:1px solid #1e293b;border-radius:10px;padding:10px;margin-bottom:10px">
      <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:8px;margin-bottom:6px">
        <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">
          <span class="pill" id="slpStBadge">ĐANG THỨC</span>
          <b id="slpDurTxt" style="font-size:13px">--</b>
          <span class="note" id="slpReasonTxt">Đang chờ dữ liệu...</span>
        </div>
        <button id="slpDismissBtn" class="b-off" style="display:none;padding:4px 9px;font-size:11px" onclick="dismissSleep()">Đang thức / Hủy phiên</button>
      </div>
      <div class="note" id="slpRadarTxt" style="font-family:monospace;font-size:11px;margin-bottom:6px">Radar Live: --</div>
      <details style="border-top:1px solid #1e293b;padding-top:6px">
        <summary style="cursor:pointer;font-size:12px;color:#38bdf8;font-weight:600">Cài đặt Nhận diện Giấc ngủ (Vùng giường &amp; Độ nhạy)</summary>
        <div class="kv" style="margin-top:8px">
          <div>Vùng giường Tối thiểu (cm)<br><input id="cSlpMinD" type="number" min="0" max="600" step="5" style="width:100%"></div>
          <div>Vùng giường Tối đa (cm, 0=Chung)<br><input id="cSlpMaxD" type="number" min="0" max="600" step="5" style="width:100%"></div>
          <div>Ngưỡng MoveEnergy (1..100)<br><input id="cSlpMvMax" type="number" min="1" max="100" step="1" style="width:100%"></div>
          <div>Đèn tối đa ban đêm (0..100)<br><input id="cSlpLmpMx" type="number" min="0" max="100" step="1" style="width:100%"></div>
          <div>Thời lượng tối thiểu (phút)<br><input id="cSlpMinM" type="number" min="15" max="180" step="5" style="width:100%"></div>
          <div><label style="display:flex;align-items:center;gap:6px;cursor:pointer;margin-top:14px"><input id="cSlpNapEn" type="checkbox"> Tự nhận diện ngủ trưa</label></div>
        </div>
        <div class="row" style="margin-top:8px">
          <button type="button" class="b-acc" onclick="calibrateBedZone()">Lấy theo vị trí hiện tại (±40cm)</button>
          <button type="button" class="b-on" onclick="saveSleepSettings(false)">Lưu Giấc ngủ</button>
          <button type="button" class="b-warn" onclick="if(confirm('Khôi phục cài đặt nhận diện giấc ngủ mặc định?'))saveSleepSettings(true)">Mặc định</button>
        </div>
        <div class="note" id="slpCfgMsg" style="margin-top:4px"></div>
      </details>
    </div>
    <div class="kv" id="logStats" style="margin-bottom:8px;grid-template-columns:repeat(auto-fit,minmax(145px,1fr))"></div>
    <div class="charts-wrap" id="chartsWrap">
      <div id="chartTip"></div>
      <div class="ch-box">
        <div class="ch-hdr"><span style="color:#facc15">1. Nhiệt độ &amp; Độ ẩm (Phòng SHT45 vs Ngoài trời)</span><span id="leg1" style="display:flex;gap:4px;flex-wrap:wrap"></span></div>
        <canvas id="logChart1" class="ch1" width="960" height="200"></canvas>
      </div>
      <div class="ch-box">
        <div class="ch-hdr"><span style="color:#c084fc">2. CO₂ Phòng (SCD40) &amp; Quạt Senko</span><span id="leg2" style="display:flex;gap:4px;flex-wrap:wrap"></span></div>
        <canvas id="logChart2" class="ch2" width="960" height="170"></canvas>
      </div>
      <div class="ch-box">
        <div class="ch-hdr"><span style="color:#22c55e">3. Radar Hiện diện (Nằm yên / Di chuyển / Khoảng cách) &amp; Đèn</span><span id="leg3" style="display:flex;gap:4px;flex-wrap:wrap"></span></div>
        <canvas id="logChart3" class="ch3" width="960" height="165"></canvas>
      </div>
    </div>
    <div class="note" id="logInfo" style="margin-top:6px">Đang chờ dữ liệu...</div>
    <div id="sleepSummary" style="margin-top:10px;display:grid;gap:10px"></div>
  </div>
</div>

<!-- TAB 5: CÀI ĐẶT FFT -->
<div class="pane" id="p5">
  <div class="grid">
    <div class="card">
      <h2><span>Cài đặt Độ sáng Tự động FFT theo Khung giờ (NVS Flash)</span><span class="pill" id="fftCfgBadge">--</span></h2>
      <div class="kv">
        <div>Sáng Ban ngày THỰC (0..255) <b id="cFftDayPct" style="color:var(--acc)">--</b><br><input id="cFftDayBr" type="number" min="0" max="80" step="1" style="width:100%" oninput="fftPctUpd()"></div>
        <div>Sáng Chiều tối THỰC (0..255, 0=Tắt) <b id="cFftEvePct" style="color:var(--acc)">--</b><br><input id="cFftEveBr" type="number" min="0" max="80" step="1" style="width:100%" oninput="fftPctUpd()"></div>
        <div>Sáng Ban đêm THỰC (0..255, 0=Tắt) <b id="cFftNightPct" style="color:var(--acc)">--</b><br><input id="cFftNightBr" type="number" min="0" max="80" step="1" style="width:100%" oninput="fftPctUpd()"></div>
        <div>Khóa an toàn dòng/độ sáng<br><select id="cFftUnlock" style="width:100%" onchange="fftLimitsUpd()"><option value="0">🔒 Khóa (≤1800mA, sáng ≤80)</option><option value="1">🔓 Mở khóa (≤4000mA, sáng ≤255)</option><option value="2">⚠ Xác nhận lần 2 (≤8000mA)</option></select></div>
        <div>Trần dòng LED FFT (mA) <b id="cFftMaText" style="color:var(--acc)">--</b><br><input id="cFftMaxMa" type="number" min="500" max="1800" step="100" style="width:100%"></div>
        <div>Tốc độ hiệu ứng (%) <b id="cFftSpdPct" style="color:var(--acc)">--</b><br><input id="cFftSpdIn" type="number" min="10" max="200" step="5" style="width:100%" onchange="ctrl({fft_spd:Number(this.value)})"></div>
      </div>
      <div class="row">
        <button class="b-on" onclick="saveFftSettings(false)">Lưu cài đặt FFT</button>
        <button class="b-warn" onclick="if(confirm('Khôi phục cài đặt FFT về mặc định?'))saveFftSettings(true)">Mặc định FFT</button>
      </div>
      <div class="note" id="fftCfgSaveMsg"></div>
      <div class="note" id="fftSchedSummary" style="margin-top:6px">Khung giờ dùng chung từ mục Cài đặt Đèn (Ban đêm giữ nguyên Theme hiện tại và chỉ giảm sáng).</div>
    </div>

    <div class="card">
      <h2><span>Trạng thái &amp; Tự động FFT</span></h2>
      <div class="kv">
        <div>Kết nối ESP-NOW: <b id="fftCfgOnline">--</b></div>
        <div>Nguồn hiện tại: <b id="fftCfgMode">--</b></div>
        <div>Chủ đề đang chạy: <b id="fftCfgTheme">--</b></div>
        <div>Độ sáng thủ công: <b id="fftCfgManBr">--</b></div>
        <div>Độ sáng LED thực: <b id="fftCfgHwBr">--</b></div>
        <div>Dòng LED thực / Trần: <b id="fftCfgMaLive">--</b></div>
      </div>
      <div class="row" style="margin-top:10px">
        <button id="fftCfgAutoBtn" class="b-on" onclick="ctrl({action:11})">Tự động FFT: --</button>
        <button class="b-acc" onclick="ctrl({fft_power:'toggle'})">Bật/Tắt nhanh FFT</button>
      </div>
      <div class="note" style="margin-top:8px">Khi bật Tự động FFT, bảng LED sẽ tự điều chỉnh độ sáng theo Ban ngày / Chiều tối / Ban đêm và tắt vào giờ giới nghiêm hoặc khi rời phòng.</div>
    </div>
  </div>
</div>

<!-- TAB 6: THỜI TIẾT (2 NHÁNH) -->
<div class="pane" id="p6">
  <div class="card">
    <h2>
      <span>Dự báo Thời tiết — 2 Nhánh</span>
      <span style="display:flex;gap:6px;flex-wrap:wrap">
        <button onclick="refreshAllWeather()">Làm mới tất cả</button>
        <button class="b-on" id="syncHomeBtn" onclick="syncHomeToPhone()">Cập nhật vị trí Nhà theo Điện thoại</button>
      </span>
    </h2>
    <div class="note">Màn hình LCD Bedlight chỉ hiển thị thời tiết <b>Ở nhà</b>. Nhánh <b>Theo điện thoại</b> tự cập nhật vị trí &amp; thời tiết mỗi 1 phút (yêu cầu HTTPS hoặc localhost trên trình duyệt).</div>
    <div class="note" id="homeSyncMsg" style="margin-top:6px;color:var(--ok)"></div>
  </div>

  <div class="grid">
    <div class="card">
      <h2><span>Ở nhà (LCD): <b id="homeWxName" style="color:#fff">P. Bình Tiên, Q.6</b></span><span><button onclick="scr('wx_loc',0)">LCD</button> <button onclick="loadWeather(true)">Làm mới</button></span></h2>
      <div class="note" id="homeWxMeta" style="margin-bottom:8px">--</div>
      <div id="rainAlertBanner" style="display:none;background:#0c4a6e;border:1px solid #38bdf8;color:#e0f2fe;padding:7px 10px;border-radius:8px;font-size:12px;margin-bottom:8px"></div>
      <div class="kv" id="homeWxCur" style="margin-bottom:8px"></div>
      <div class="wx-h" id="wxHourly"><div class="note">Đang tải...</div></div>
      <div class="wx-d" id="wxDaily"></div>
    </div>

    <div class="card">
      <h2><span>Theo điện thoại: <b id="phoneWxName" style="color:#fff">Chưa định vị</b></span><button id="phoneRefreshBtn" onclick="loadPhoneWeather(true)">Làm mới</button></h2>
      <div class="note" id="phoneWxMeta" style="margin-bottom:8px">Tự động cập nhật mỗi 1 phút khi mở tab này</div>
      <div id="phoneWxErr" style="display:none;background:#450a0a;border:1px solid #ef4444;color:#fecaca;padding:7px 10px;border-radius:8px;font-size:12px;margin-bottom:8px"></div>
      <div id="phoneRainBanner" style="display:none;background:#0c4a6e;border:1px solid #38bdf8;color:#e0f2fe;padding:7px 10px;border-radius:8px;font-size:12px;margin-bottom:8px"></div>
      <div class="kv" id="phoneWxCur" style="margin-bottom:8px"></div>
      <div class="wx-h" id="phoneWxHourly"><div class="note">Mở tab để tự định vị GPS...</div></div>
      <div class="wx-d" id="phoneWxDaily"></div>
      <div class="row" style="margin-top:10px">
        <button class="b-acc" onclick="syncHomeToPhone()">Đặt vị trí này làm Nhà (Đồng bộ LCD)</button>
        <button class="b-on" onclick="prefillFavFromPhone()">Lưu vào Ưa thích</button>
      </div>
    </div>
  </div>

  <div class="card" style="margin-top:12px">
    <h2><span>Vị trí ưa thích (Theo dõi từ xa &amp; LCD) <span class="pill" id="favCountPill">0/8</span></span><button onclick="refreshFavsWeather()">Làm mới tất cả</button></h2>
    <div class="row">
      <input id="favNameIn" type="text" placeholder="Tên vị trí (vd: Công ty)" style="width:155px">
      <input id="favLatIn" type="text" placeholder="Vĩ độ" style="width:92px">
      <input id="favLonIn" type="text" placeholder="Kinh độ" style="width:92px">
      <button onclick="prefillFavFromPhone()">Lấy từ ĐT</button>
      <button class="b-on" onclick="addFavLoc()">+ Lưu ưa thích</button>
    </div>
    <div class="note" id="favMsg" style="margin-bottom:8px">Bấm nút <b>LCD</b> ở từng vị trí hoặc bấm <b>&lt; / &gt;</b> ngay trên màn hình Bedlight để chuyển qua lại.</div>
    <div class="grid" id="favGrid"><div class="note">Chưa có vị trí ưa thích nào.</div></div>
  </div>
</div>
</div>

<script>
const $ = id => document.getElementById(id);
const ACTIONS = [
  [1,'1. Bật/Tắt Đèn'],[2,'2. Bật/Tắt Quạt'],[3,'3. Đèn Ngủ/Max'],[4,'4. Giảm sáng (-)'],[5,'5. Tăng sáng (+)'],
  [6,'6. Đèn Tối đa 100%'],[7,'7. Tắt tất cả'],[8,'8. Mở GIF'],[9,'9. Tháo/Đọc SD'],[10,'10. FFT Bật/Tắt'],
  [11,'11. Bật/Tắt Tự động FFT'],[12,'12. FFT Tăng sáng'],[13,'13. FFT Giảm sáng'],[14,'14. FFT Tăng tốc'],
  [15,'15. FFT Giảm tốc'],[16,'16. FFT Chủ đề <'],[17,'17. FFT Chủ đề >'],[18,'18. Chủ đề 0: F1'],
  [19,'19. Chủ đề 1: Lửa'],[20,'20. Chủ đề 2: Mưa'],[21,'21. Chủ đề 3: Sóng'],[22,'22. Chủ đề 4: Nyan'],
  [23,'23. Chủ đề 5: Bánh kem'],[24,'24. Bật Quạt ON'],[25,'25. FFT Ngủ/Max'],[26,'26. Bật/Tắt Tự động Đèn'],
  [27,'27. Màn hình < Trái'],[28,'28. Màn hình Phải >'],[29,'29. Chủ đề 6: Sao băng'],[30,'30. Chủ đề 7: Phòng ngủ'],
  [31,'31. Bảng Trạng thái']
];
let cachedRows = [], cachedSessions = [], activeRows = [], cfgInit = false, lastIrVer = '', ws = null, wsTimer = null, slideAt = 0, lastStatusObj = null;
let logVis = { roomT: true, outT: true, roomH: true, outH: false, rain: true, thresh: true, dist: true, lamp: true, moveEng: true };
let logHoverIdx = -1, sleepFilter = 'ALL', hourlyMetric = 'temp';
let lastThresh = { fanTempOn: 28.5, fanCo2On: 1000, maxDist: 250, sleepMinDist: 0, sleepMaxDist: 0 };
let homeLoc = { lat: '10.7492', lon: '106.6425', name: 'P. Bình Tiên, Q.6' };
let homeLocHoldUntil = 0, phoneWxTimer = null, phoneWxBusy = false, phoneLast = null, favLocs = [], favUpdatedAt = 0;

function escH(s){ return String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])); }
function showTab(idx, btn){
  document.querySelectorAll('.pane').forEach(p=>p.classList.toggle('active', p.id === 'p' + idx));
  document.querySelectorAll('.tab').forEach(b=>b.classList.remove('active'));
  if(btn) btn.classList.add('active');
  if(idx===2) loadIrList();
  if(idx===3) loadGifs();
  if(idx===4) loadLogs();
  if(idx===6){
    loadWeather(false);
    loadPhoneWeather(false);
    loadFavLocs().then(()=>refreshFavsWeather());
    startPhoneWxAuto();
  } else {
    stopPhoneWxAuto();
  }
}
function fmtUptime(s){ const d=Math.floor(s/86400),h=Math.floor((s%86400)/3600),m=Math.floor((s%3600)/60); return (d?d+'n ':'')+h+'g '+m+'p '+(s%60)+'s'; }
function wsSend(obj){
  if(ws && ws.readyState === 1){ ws.send(JSON.stringify(obj)); return true; }
  return false;
}
async function postForm(url, obj){
  const body = new URLSearchParams(obj).toString();
  const r = await fetch(url,{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body});
  if(!ws || ws.readyState !== 1) setTimeout(refreshStatus,120);
  return r;
}
function ctrl(p){ if(!wsSend(Object.assign({type:'ctrl'},p))) return postForm('/api/control', p); }
function scene(s){ if(!wsSend({type:'scene',scene:s})) return postForm('/api/scene', {scene:s}); }
function setSleep(m){ if(!wsSend({type:'sleep',min:m})) return postForm('/api/sleeptimer', {min:m}); }
function scr(c,v){ if(!wsSend(v!==undefined?{type:'screen',cmd:c,val:v}:{type:'screen',cmd:c})) return postForm('/api/screen', v!==undefined?{cmd:c,val:v}:{cmd:c}); }

function onSlide(key, val){
  if(key==='lamp') $('lampPct').textContent = Math.round(val*100/255)+'%';
  if(key==='fft_br') $('fftBrLbl').textContent = val;
  if(key==='fft_spd') $('fftSpdLbl').textContent = val+'%';
  const now = Date.now();
  if(now - slideAt >= 45){
    slideAt = now;
    const msg = {type:'ctrl'}; msg[key] = Number(val);
    wsSend(msg);
  }
}

function initSlotSelects(){
  const g = $('slotGrid');
  g.innerHTML = [0,1,2,3,4].map(i=>`<div>Ô nút ${i+1}<br><select id="slot${i}" style="width:100%">${ACTIONS.map(a=>`<option value="${a[0]}">${a[1]}</option>`).join('')}</select></div>`).join('');
}
initSlotSelects();

function applyStatus(d){
  lastStatusObj = d;
  $('topMeta').textContent = `${d.time||'--:--:--'} | RSSI: ${d.rssi}dBm | SD: ${d.sd?'OK':'--'} | ${d.ip}`;
  const ab = $('autoModeBtn');
  if(ab){
    const on = d.autoMode !== false;
    ab.textContent = on ? 'Tự động Đèn: ĐANG BẬT' : 'Tự động Đèn: ĐANG TẮT';
    ab.className = on ? 'b-on' : 'b-off';
  }
  const fb = $('fftAutoBtn');
  if(fb){
    const fon = d.fftAutoMode !== false;
    fb.textContent = fon ? 'Tự động FFT: ĐANG BẬT' : 'Tự động FFT: ĐANG TẮT';
    fb.className = fon ? 'b-on' : 'b-off';
  }
  $('radarBadge').textContent = d.radar ? `CÓ NGƯỜI (${d.dist}cm)` : (d.cd>=0?`TẮT SAU ${d.cd}s`:'PHÒNG TRỐNG');
  $('radarBadge').style.color = d.radar ? 'var(--ok)' : 'var(--mut)';
  $('cfgLiveDist').textContent = `Radar: ${d.radar?d.dist+'cm':'Trống'}`;
  const maxD = Math.max(0, Number(d.settings?.maxDist ?? 250));
  $('rFill').style.width = Math.min(100, (d.dist*100)/600) + '%';
  $('rMark').style.left = Math.min(100, (maxD*100)/600) + '%';
  $('rDistTxt').textContent = `Khoảng cách: ${d.dist} cm / Ngưỡng cài: ${maxD} cm`;
  $('lampVal').textContent = d.lamp>0 ? `${Math.round(d.lamp*100/255)}% (${d.lamp})` : 'TẮT';
  $('lampPct').textContent = `${Math.round(d.lamp*100/255)}%`;
  if(document.activeElement !== $('lampSlider')) $('lampSlider').value = d.lamp;
  $('fanVal').textContent = d.fan ? 'ĐANG BẬT' : 'TẮT';
  $('sleepMeta').textContent = d.sleepRemSec>=0 ? `Hẹn giờ còn: ${Math.floor(d.sleepRemSec/60)}p ${d.sleepRemSec%60}s` : 'Hẹn giờ: Tắt';
  $('sleepMeta').style.color = d.sleepRemSec>=0 ? 'var(--warn)' : 'var(--mut)';
  $('fftBadge').textContent = d.fftOnline ? (d.fftOn?'TRỰC TUYẾN (BẬT)':'TRỰC TUYẾN (TẮT)') : 'NGOẠI TUYẾN';
  $('fftBadge').style.color = d.fftOnline ? 'var(--ok)' : 'var(--warn)';
  const fftModeTxt = d.fftMode==2 ? (d.fftOn?'TỰ ĐỘNG SYNC':'TỰ ĐỘNG (TẮT)') : (d.fftMode==1 ? (d.fftAutoMode!==false?'THỦ CÔNG (TẠM)':'THỦ CÔNG') : 'TẮT');
  $('fftMode').textContent = fftModeTxt;
  const tNm = ['0: F1','1: Lửa','2: Mưa','3: Sóng','4: Nyan','5: Bánh kem','6: Sao băng','7: Phòng ngủ'];
  $('fftTheme').textContent = tNm[d.fftTheme] || `Chủ đề ${d.fftTheme}`;
  if($('roomBadge')){
    const rm = d.room || {};
    const ok = !!rm.valid;
    const envOnline = ok || (rm.ageSec !== undefined && Number(rm.ageSec) < 15);
    const co2 = ok ? Number(rm.co2 || 0) : 0;
    $('roomBadge').textContent = (envOnline && rm.scdFail) ? 'SCD40 LỖI!' : ((envOnline && rm.scdStale) ? 'PHỤC HỒI CO2' : (!ok ? 'CHỜ DỮ LIỆU' : (co2 >= 1200 ? 'CO2 CAO!' : (co2 >= 800 ? 'HƠI BÍ' : 'THOÁNG'))));
    $('roomBadge').style.color = (envOnline && rm.scdFail) ? 'var(--bad)' : ((envOnline && rm.scdStale) ? 'var(--warn)' : (!ok ? 'var(--mut)' : (co2 >= 1200 ? 'var(--bad)' : (co2 >= 800 ? 'var(--warn)' : 'var(--ok)'))));
    $('roomTemp').textContent = (ok && rm.hasTemp) ? (Number(rm.temp).toFixed(1) + ' °C') : '--';
    $('roomHum').textContent = (ok && Number(rm.hum) > 0) ? (Number(rm.hum).toFixed(1) + ' %') : '--';
    $('roomCo2').textContent = co2 > 0 ? (co2 + ' ppm') : (envOnline && rm.scdFail ? 'Lỗi ST' : (envOnline && rm.scdStale ? 'Phục hồi...' : (envOnline && rm.scdZero ? '0 ppm' : '--')));
    $('roomCo2').style.color = co2 >= 1200 ? 'var(--bad)' : (co2 >= 800 ? 'var(--warn)' : (co2 > 0 ? 'var(--ok)' : ((envOnline && (rm.scdFail || rm.scdStale || rm.scdZero)) ? 'var(--warn)' : '')));
    const scdLbl = rm.scdFail ? 'LỖI' : (rm.scdZero ? '0' : (rm.scdStale ? 'REINIT' : (rm.scdOk ? 'OK' : '--')));
    $('roomSens').textContent = `SHT:${rm.shtOk?'OK':'--'} SCD:${scdLbl} RTC:${rm.rtcValid?'OK':(rm.rtcOk?'0':'--')} PAJ:${rm.pajOk?'OK':'--'}`;
    if($('fanAutoLbl')) $('fanAutoLbl').textContent = d.fanAutoReason || '--';
    if($('fanCliBadge')) $('fanCliBadge').textContent = d.fanAutoReason || '--';
  }
  const rbBanner = $('rainAlertBanner');
  if(rbBanner){
    const rp = Number(d.rainAlertPct||0);
    if(rp >= 70){ rbBanner.style.display='block'; rbBanner.textContent = `Cảnh báo mưa sắp tới (3h tới): xác suất ${rp}% — nhớ mang áo mưa / đóng cửa sổ!`; }
    else { rbBanner.style.display='none'; }
  }
  $('fftTrack').textContent = d.fftTrack || '--';
  $('fftBrLbl').textContent = d.fftBr;
  if(document.activeElement !== $('fftBr')) $('fftBr').value = d.fftBr;
  $('fftSpdLbl').textContent = d.fftSpd + '%';
  if(document.activeElement !== $('fftSpd')) $('fftSpd').value = d.fftSpd;
  if($('fftCfgBadge')){
    $('fftCfgBadge').textContent = d.fftOnline ? (d.fftOn?'ON':'OFF') : 'OFFLINE';
    $('fftCfgBadge').style.color = d.fftOnline ? 'var(--ok)' : 'var(--warn)';
    $('fftCfgOnline').textContent = d.fftOnline ? 'Đã kết nối' : 'Mất kết nối';
    $('fftCfgMode').textContent = fftModeTxt;
    $('fftCfgTheme').textContent = tNm[d.fftTheme] || `Chủ đề ${d.fftTheme}`;
    $('fftCfgManBr').textContent = `${d.fftBr} (${Math.round(d.fftBr*100/255)}%)`;
    if($('fftCfgHwBr')){
      const hOn = !!d.fftHealthOk, hw = Number(d.fftHwBr||0), est = Number(d.fftEstMa||0), sc = Number(d.fftScalePct||100), cap = Number((d.settings&&d.settings.fftMaxMa)||1800);
      $('fftCfgHwBr').textContent = hOn ? `${hw}/255 (${Math.round(hw*100/255)}%)` : '--';
      $('fftCfgMaLive').textContent = hOn ? `${est} / ${cap} mA (${sc}%)` : '--';
    }
    $('cFftSpdPct').textContent = d.fftSpd + '%';
    if(document.activeElement !== $('cFftSpdIn')) $('cFftSpdIn').value = d.fftSpd;
    const fcb = $('fftCfgAutoBtn');
    if(fcb){
      const fon = d.fftAutoMode !== false;
      fcb.textContent = fon ? 'Tự động FFT: ĐANG BẬT' : 'Tự động FFT: ĐANG TẮT';
      fcb.className = fon ? 'b-on' : 'b-off';
    }
  }
  Array.from($('themeBtns').children).forEach((b,i)=>b.className=(d.fftOnline && d.fftTheme===i)?'b-acc':'');
  $('tabMeta').textContent = `Tab ${d.curTab}${d.screenBlanked?' (LCD Tắt)':''}`;
  $('pinBtn').textContent = d.gifPinned ? 'Bỏ ghim GIF' : 'Ghim GIF';
  $('hudBtn').textContent = d.gifHud ? 'Ẩn HUD' : 'Hiện HUD';
  $('sdStat').textContent = d.sd ? 'Đã kết nối' : 'Đã ngắt / Không có';
  $('sdCap').textContent = d.sd ? `${d.sdUsedMb} / ${d.sdTotalMb} MB` : '--';
  $('sdBtn').textContent = d.sd ? 'Tháo Thẻ SD' : 'Đọc lại Thẻ SD';
  $('sysHealth').innerHTML = `<div>Thời gian chạy: <b>${fmtUptime(d.uptimeSec||0)}</b></div><div>RAM trống: <b>${Number(d.freeHeapKb||0)} KB</b></div><div>Wi-Fi RSSI: <b>${Number(d.rssi||0)} dBm</b></div><div>Nhiệt độ chip: <b>${Number(d.chipTemp||0).toFixed(1)} °C</b></div><div>Tên miền: <b>${escH(d.host)}.local</b></div><div>Địa chỉ IP: <b>${escH(d.ip)}</b></div>`;

  if(d.settings){
    if(d.settings.fanTempOn!=null) lastThresh.fanTempOn = Number(d.settings.fanTempOn)||28.5;
    if(d.settings.fanCo2On!=null) lastThresh.fanCo2On = Number(d.settings.fanCo2On)||1000;
    if(d.settings.maxDist!=null) lastThresh.maxDist = Number(d.settings.maxDist)||250;
    if(d.settings.sleepMinDist!=null) lastThresh.sleepMinDist = Number(d.settings.sleepMinDist)||0;
    if(d.settings.sleepMaxDist!=null) lastThresh.sleepMaxDist = Number(d.settings.sleepMaxDist)||0;
  }
  if($('slpStBadge')){
    const slp = d.sleep || {};
    const st = Number(slp.state || 0);
    const stNm = st===2?'ĐANG NGỦ':(st===1?'ĐANG VÀO GIẤC':(st===3?'CHỜ XÁC NHẬN THỨC':'ĐANG THỨC'));
    const stCol = st===2?'#c084fc':(st===1?'#818cf8':(st===3?'#fbbf24':'#8fa1bc'));
    $('slpStBadge').textContent = stNm;
    $('slpStBadge').style.color = stCol;
    const dm = Number(slp.durMin || 0);
    const dh = Math.floor(dm/60), dr = dm%60;
    $('slpDurTxt').textContent = st>0 ? `${dh>0?dh+'g '+dr+'p':dr+'p'}${st>=2&&slp.stillPct!=null?' · Yên '+slp.stillPct+'%':''}` : (slp.dismissRemMin>0 ? `Khóa ${slp.dismissRemMin}p` : '--');
    $('slpReasonTxt').textContent = slp.reason || '--';
    const rsLbl = d.radarState===2?'STATIC':(d.radarState===1?'MOVING':(d.radarState===3?'BOTH':'NONE'));
    $('slpRadarTxt').textContent = `Radar: ${d.radar?d.dist+'cm':'Trống'} (${rsLbl}) · MoveEng=${d.radarMoveEng??0} · StatEng=${d.radarStatEng??0} · FFT=${d.fftViz?'Nhảy nhạc':'Tĩnh'}`;
    $('slpDismissBtn').style.display = (st > 0) ? 'inline-block' : 'none';
  }
  if(!cfgInit && d.settings){
    cfgInit = true;
    const fmtHM = (h,m) => String(Math.max(0,Math.min(23,Number(h)||0))).padStart(2,'0')+':'+String(Math.max(0,Math.min(59,Number(m)||0))).padStart(2,'0');
    $('cMaxDist').value = d.settings.maxDist; $('cOffDelay').value = d.settings.offDelay;
    $('cNightBr').value = d.settings.nightBr;
    $('cEveT').value = fmtHM(d.settings.eveHour, d.settings.eveMin??0);
    $('cNigT').value = fmtHM(d.settings.nigHour, d.settings.nigMin??0);
    $('cCurT').value = fmtHM(d.settings.curHour, d.settings.curMin??0);
    $('cWakT').value = fmtHM(d.settings.wakHour, d.settings.wakMin??0);
    $('cLcdBrAct').value = d.settings.lcdBrAct ?? 220;
    $('cLcdBrDim').value = d.settings.lcdBrDim ?? 15;
    $('cLcdDimSec').value = d.settings.lcdDimSec ?? 25;
    if($('cFftEveBr')){
      const fd = d.settings.fftDayBr ?? 80, fe = d.settings.fftEveBr ?? 80, fn = d.settings.fftNightBr ?? 8;
      $('cFftUnlock').value = d.settings.fftUnlockLvl ?? 0;
      $('cFftMaxMa').value = d.settings.fftMaxMa ?? 1800;
      $('cFftDayBr').value = fd; $('cFftEveBr').value = fe; $('cFftNightBr').value = fn;
      fftLimitsUpd();
      const pctTxt = v => Number(v)===0 ? 'Tắt' : Math.round(Number(v)*100/255)+'%';
      $('fftSchedSummary').textContent = `Khung giờ: Ngày ${pctTxt($('cFftDayBr').value)} (${fmtHM(d.settings.wakHour,d.settings.wakMin??0)}→${fmtHM(d.settings.eveHour,d.settings.eveMin??0)}) | Tối ${pctTxt($('cFftEveBr').value)} (${fmtHM(d.settings.eveHour,d.settings.eveMin??0)}→${fmtHM(d.settings.nigHour,d.settings.nigMin??0)}) | Đêm ${pctTxt($('cFftNightBr').value)} (${fmtHM(d.settings.nigHour,d.settings.nigMin??0)}→${fmtHM(d.settings.curHour,d.settings.curMin??0)})`;
    }
    if($('cFanCliEn')){
      $('cFanCliEn').checked = d.settings.fanCliEn !== false;
      $('cFanSlpEn').checked = !!d.settings.fanSlpEn;
      $('cFanTempOn').value = Number(d.settings.fanTempOn ?? 28.5).toFixed(1);
      $('cFanCo2On').value = Number(d.settings.fanCo2On ?? 1000);
    }
    if($('cSlpMinD')){
      $('cSlpMinD').value = d.settings.sleepMinDist ?? 0;
      $('cSlpMaxD').value = d.settings.sleepMaxDist ?? 0;
      $('cSlpMvMax').value = d.settings.sleepMoveMax ?? 20;
      $('cSlpLmpMx').value = d.settings.sleepMaxLampBr ?? 12;
      $('cSlpMinM').value = d.settings.sleepMinDur ?? 30;
      $('cSlpNapEn').checked = d.settings.sleepDayNap !== false;
    }
    if($('latIn')) $('latIn').value = d.lat;
    if($('lonIn')) $('lonIn').value = d.lon;
    if($('locNameIn')) $('locNameIn').value = d.locName || 'P. Bình Tiên, Q.6';
    if(d.slots) d.slots.forEach((v,i)=>{ const s=$('slot'+i); if(s) s.value=v; });
  }
  if(Date.now() >= homeLocHoldUntil && d.lat && d.lon){
    homeLoc = { lat: String(d.lat), lon: String(d.lon), name: String(d.locName || homeLoc.name || 'Ở nhà') };
    if($('homeWxName')) $('homeWxName').textContent = homeLoc.name;
    if($('homeWxMeta')) $('homeWxMeta').textContent = `${homeLoc.lat}, ${homeLoc.lon} · Đồng bộ ESP32 (LCD)`;
  }
  const irSig = `${d.webIrLearnIdx}|${d.irUnsaved}|${d.lastIrHex}`;
  if(d.lastIrHex) $('irLastBadge').textContent = 'Mã vừa bấm: ' + d.lastIrHex;
  if($('p2').classList.contains('active') && irSig !== lastIrVer){ lastIrVer = irSig; loadIrList(); }
  if($('p4') && $('p4').classList.contains('active') && typeof refreshLogLiveViews === 'function'){ refreshLogLiveViews(d); }
}

async function refreshStatus(){
  try{ const r = await fetch('/api/status'); applyStatus(await r.json()); }catch(e){}
}

function connectWS(){
  try{
    const proto = location.protocol==='https:' ? 'wss://' : 'ws://';
    ws = new WebSocket(proto + location.hostname + ':81/');
    ws.onopen = ()=>{ $('wsBadge').textContent='WS Realtime'; $('wsBadge').style.color='var(--ok)'; };
    ws.onmessage = ev=>{ try{ applyStatus(JSON.parse(ev.data)); }catch(e){} };
    ws.onclose = ()=>{
      $('wsBadge').textContent='Polling (2s)'; $('wsBadge').style.color='var(--warn)';
      clearTimeout(wsTimer); wsTimer = setTimeout(connectWS, 2500);
    };
    ws.onerror = ()=>{ try{ ws.close(); }catch(e){} };
  }catch(e){}
}

const wxTxt = c => c==0?'Nắng':c<=3?'Có mây':c<=48?'Sương':c<=57?'Mưa nhẹ':c<=82?'Có mưa':'Giông';
function renderWxCards(curId, hId, dId, bId, w){
  const rb = $(bId);
  if(rb){
    let maxR = Number(w.rainProb||0);
    (w.hourly||[]).slice(0,2).forEach(x=>{ if(Number(x.rain||0)>maxR) maxR=Number(x.rain||0); });
    if(maxR>=70){ rb.style.display='block'; rb.textContent=`Cảnh báo mưa sắp tới (3h tới): ${maxR}%`; }
    else rb.style.display='none';
  }
  if($(curId)){
    $(curId).innerHTML = `<div>Nhiệt độ: <b>${Number(w.temp||0).toFixed(1)}°C</b></div><div>Thời tiết: <b>${wxTxt(w.weatherCode)}</b></div><div>Độ ẩm: <b>${w.hum??'--'}%</b></div><div>Khả năng mưa: <b>${w.rainProb??0}%</b></div>`;
  }
  $(hId).innerHTML = (w.hourly||[]).map((h,i)=>`<div><div style="color:${i?'#8fa1bc':'#00d2ff'}">${i?String(h.hour).padStart(2,'0')+'h':'Bây giờ'}</div><b style="font-size:14px">${h.temp}°C</b><div class="note" style="color:${h.rain>=30?'#38bdf8':'#64748b'}">${h.rain}% mưa</div></div>`).join('');
  const dows = ['CN','T2','T3','T4','T5','T6','T7'], ds = w.daily || [];
  let mn=99,mx=-99; ds.forEach(x=>{if(x.min<mn)mn=x.min;if(x.max>mx)mx=x.max;}); const sp=Math.max(1,mx-mn);
  $(dId).innerHTML = ds.map((x,i)=>{
    const l = Math.round(((x.min-mn)*100)/sp), wid = Math.max(8, Math.round(((x.max-x.min)*100)/sp));
    const nm = i===0?`H.Nay ${x.day}/${x.month}`:`${dows[x.dow]||'--'} ${x.day}/${x.month}`;
    return `<div class="wx-dr"><b style="color:${i===0?'#00d2ff':x.dow===0?'#f59e0b':'#fff'}">${nm}</b><span class="note">${wxTxt(x.code)}</span><span style="color:${x.rain>=40?'#38bdf8':'#64748b'}">${x.rain}%</span><span style="color:#93c5fd">${x.min}°</span><div class="dbar"><div class="dfill" style="left:${l}%;width:${Math.min(100-l,wid)}%"></div></div><b style="color:#fbbf24">${x.max}°C</b></div>`;
  }).join('');
}

let omBlockedUntil = 0;
function metSymToWmo(s){
  s = String(s||'');
  if(s.includes('thunder')) return 95;
  if(s.includes('heavyrain')) return 65;
  if(s.includes('rain')||s.includes('sleet')) return 61;
  if(s.includes('drizzle')) return 51;
  if(s.includes('fog')) return 45;
  if(s.includes('cloudy')) return 3;
  if(s.includes('fair')||s.includes('partly')) return 1;
  if(s.includes('clearsky')) return 0;
  return 3;
}
function metRainProb(mm, s){
  if(mm>=2.0) return 90; if(mm>=0.8) return 75; if(mm>=0.3) return 55; if(mm>=0.1) return 35;
  s = String(s||'');
  if(s.includes('thunder')) return 80;
  if(s.includes('rain')||s.includes('sleet')) return 60;
  return 0;
}
async function fetchMetNorwayWx(lat, lon){
  const u = `https://api.met.no/weatherapi/locationforecast/2.0/compact?lat=${Number(lat).toFixed(4)}&lon=${Number(lon).toFixed(4)}`;
  const r = await fetch(u);
  if(!r.ok) throw new Error('MET HTTP '+r.status);
  const j = await r.json();
  const ts = j?.properties?.timeseries || [];
  if(!ts.length) throw new Error('MET empty');
  const f0 = ts[0], i0 = f0?.data?.instant?.details || {};
  const n1 = f0?.data?.next_1_hours, n6 = f0?.data?.next_6_hours;
  const sym0 = n1?.summary?.symbol_code || n6?.summary?.symbol_code || '';
  const pr0 = Number(n1?.details?.precipitation_amount ?? n6?.details?.precipitation_amount ?? 0);
  const hourly = [];
  for(let idx=0; idx<ts.length && hourly.length<6; idx+=3){
    const e = ts[idx], dt = new Date(e.time);
    const e1 = e?.data?.next_1_hours, e6 = e?.data?.next_6_hours;
    const sym = e1?.summary?.symbol_code || e6?.summary?.symbol_code || '';
    const pr = Number(e1?.details?.precipitation_amount ?? e6?.details?.precipitation_amount ?? 0);
    hourly.push({ hour: dt.getHours(), temp: Math.round(Number(e?.data?.instant?.details?.air_temperature||0)), rain: metRainProb(pr, sym), code: metSymToWmo(sym) });
  }
  const dMap = new Map();
  ts.forEach(e=>{
    const dt = new Date(e.time), k = `${dt.getFullYear()}-${dt.getMonth()+1}-${dt.getDate()}`;
    if(!dMap.has(k)){
      if(dMap.size>=7) return;
      dMap.set(k, { month:dt.getMonth()+1, day:dt.getDate(), dow:dt.getDay(), min:999, max:-999, rain:0, code:0, hasDay:false });
    }
    const o = dMap.get(k), t = Number(e?.data?.instant?.details?.air_temperature||0), h = dt.getHours();
    if(t<o.min) o.min=t; if(t>o.max) o.max=t;
    const e6 = e?.data?.next_6_hours, e1 = e?.data?.next_1_hours;
    const sym = e6?.summary?.symbol_code || e1?.summary?.symbol_code || '';
    const pr = Number(e6?.details?.precipitation_amount ?? e1?.details?.precipitation_amount ?? 0);
    const rp = metRainProb(pr, sym), wmo = metSymToWmo(sym);
    if(rp>o.rain) o.rain=rp;
    if(!o.hasDay || (h>=10&&h<=16) || wmo>o.code){ if(h>=10&&h<=16) o.hasDay=true; if(wmo>=o.code||(h>=10&&h<=16)) o.code=wmo; }
  });
  const daily = Array.from(dMap.values()).map(o=>({ month:o.month, day:o.day, dow:o.dow, min:Math.round(o.min<900?o.min:0), max:Math.round(o.max>-900?o.max:0), rain:o.rain, code:o.code }));
  return { valid:true, temp:Number(i0.air_temperature||0), hum:Math.round(Number(i0.relative_humidity||0)), rainProb:metRainProb(pr0, sym0), rainMm:pr0, weatherCode:metSymToWmo(sym0), hourly, daily };
}
async function fetchOpenMeteoWx(lat, lon){
  if(Date.now() >= omBlockedUntil){
    try{
      const u = `https://api.open-meteo.com/v1/forecast?latitude=${encodeURIComponent(lat)}&longitude=${encodeURIComponent(lon)}&current=temperature_2m,relative_humidity_2m,rain,weather_code&hourly=temperature_2m,precipitation_probability,weather_code&forecast_hours=16&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max&forecast_days=7&timezone=auto`;
      const r = await fetch(u);
      if(r.status === 429){
        const ra = parseInt(r.headers.get('Retry-After')||'1800',10);
        omBlockedUntil = Date.now() + Math.max(900, Math.min(21600, isFinite(ra)?ra:1800))*1000;
        throw new Error('429');
      }
      if(!r.ok) throw new Error('HTTP '+r.status);
      const j = await r.json();
      const h = j.hourly||{}, d = j.daily||{}, c = j.current||{};
      const hourly = [];
      for(let idx=0; idx<16 && hourly.length<6; idx+=3){
        if(h.time && h.time[idx]){
          hourly.push({ hour: parseInt(String(h.time[idx]).slice(11,13),10)||0, temp: Math.round(h.temperature_2m[idx]||0), rain: Math.round(h.precipitation_probability[idx]||0), code: h.weather_code[idx]||0 });
        }
      }
      const daily = (d.time||[]).slice(0,7).map((ds,i)=>{
        const p = String(ds).split('-').map(Number);
        const dt = new Date(p[0], (p[1]||1)-1, p[2]||1);
        return { month:p[1]||1, day:p[2]||1, dow:dt.getDay(), min:Math.round(d.temperature_2m_min[i]||0), max:Math.round(d.temperature_2m_max[i]||0), rain:Math.round(d.precipitation_probability_max[i]||0), code:d.weather_code[i]||0 };
      });
      return { valid:true, temp:c.temperature_2m||0, hum:c.relative_humidity_2m||0, rainProb:hourly[0]?.rain||0, rainMm:c.rain||0, weatherCode:c.weather_code||0, hourly, daily };
    }catch(e){}
  }
  return fetchMetNorwayWx(lat, lon);
}

function distText(lat1, lon1, lat2, lon2){
  const r=Math.PI/180, dLat=(lat2-lat1)*r, dLon=(lon2-lon1)*r;
  const a=Math.sin(dLat/2)**2 + Math.cos(lat1*r)*Math.cos(lat2*r)*Math.sin(dLon/2)**2;
  const km=6371*2*Math.atan2(Math.sqrt(a),Math.sqrt(1-a));
  return km<1 ? `${Math.round(km*1000)} m` : `${km.toFixed(1)} km`;
}

async function revGeo(lat, lon){
  try{
    const r = await fetch(`https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=${lat}&longitude=${lon}&localityLanguage=vi`);
    if(!r.ok) throw new Error();
    const g = await r.json();
    const clean = s => String(s||'').replace(/^Phường\s+/i,'P. ').replace(/^Quận\s+/i,'Q. ').replace(/^Thành phố\s+/i,'TP. ').replace(/^Huyện\s+/i,'H. ').trim();
    const parts = [clean(g.locality), clean(g.city || g.principalSubdivision)].filter((v,i,a)=>v && a.indexOf(v)===i);
    if(parts.length) return parts.slice(0,2).join(', ');
  }catch(e){}
  return `${Number(lat).toFixed(4)}, ${Number(lon).toFixed(4)}`;
}

function getPhonePos(fresh){
  return new Promise((res,rej)=>{
    if(!window.isSecureContext) return rej('Cần mở qua HTTPS (PWA) hoặc localhost để trình duyệt cấp GPS trên điện thoại.');
    if(!navigator.geolocation) return rej('Trình duyệt không hỗ trợ GPS Geolocation.');
    navigator.geolocation.getCurrentPosition(res, err=>{
      if(!fresh && (err.code===2 || err.code===3)){
        navigator.geolocation.getCurrentPosition(res, e2=>rej(e2.message||'Không lấy được GPS'), {enableHighAccuracy:false,timeout:10000,maximumAge:60000});
      } else {
        rej(err.code===1 ? 'Bạn chưa cấp quyền vị trí (GPS) cho trình duyệt.' : (err.message||'Lỗi định vị GPS'));
      }
    }, {enableHighAccuracy:true, timeout:12000, maximumAge:fresh?0:25000});
  });
}

async function loadWeather(force){
  if(force){
    await scr('wx_refresh');
    setTimeout(()=>loadWeather(false), 1800);
  }
  const r = await fetch('/api/weather'); const w = await r.json();
  if(!w.valid){ $('wxHourly').innerHTML='<div class="note">Đang tải dữ liệu thời tiết...</div>'; $('wxDaily').innerHTML=''; return; }
  if(Date.now()>=homeLocHoldUntil && w.lat && w.lon){
    homeLoc = { lat:String(w.lat), lon:String(w.lon), name:String(w.locName||homeLoc.name||'Ở nhà') };
  }
  if($('homeWxName')) $('homeWxName').textContent = homeLoc.name;
  if($('homeWxMeta')) $('homeWxMeta').textContent = `${homeLoc.lat}, ${homeLoc.lon} · Đồng bộ ESP32 (LCD)`;
  renderWxCards('homeWxCur', 'wxHourly', 'wxDaily', 'rainAlertBanner', w);
}

async function loadPhoneWeather(manual){
  if(phoneWxBusy || !$('phoneWxHourly')) return;
  phoneWxBusy = true;
  if($('phoneRefreshBtn')) $('phoneRefreshBtn').textContent = manual ? 'Đang định vị...' : 'Đang tải...';
  try{
    const pos = await getPhonePos(Boolean(manual));
    const lat = pos.coords.latitude, lon = pos.coords.longitude, acc = Math.round(pos.coords.accuracy||0);
    const [w, name] = await Promise.all([fetchOpenMeteoWx(lat, lon), revGeo(lat, lon)]);
    phoneLast = { lat, lon, acc, name, at: Date.now() };
    if($('phoneWxErr')) $('phoneWxErr').style.display='none';
    if($('phoneWxName')) $('phoneWxName').textContent = name;
    const dTxt = distText(lat, lon, parseFloat(homeLoc.lat), parseFloat(homeLoc.lon));
    if($('phoneWxMeta')) $('phoneWxMeta').textContent = `${lat.toFixed(4)}, ${lon.toFixed(4)} (±${acc}m) · Cách nhà ${dTxt} · ${new Date().toLocaleTimeString('vi-VN')}`;
    renderWxCards('phoneWxCur', 'phoneWxHourly', 'phoneWxDaily', 'phoneRainBanner', w);
  }catch(e){
    if($('phoneWxErr')){ $('phoneWxErr').style.display='block'; $('phoneWxErr').textContent = String(e?.message||e); }
  }finally{
    phoneWxBusy = false;
    if($('phoneRefreshBtn')) $('phoneRefreshBtn').textContent = 'Làm mới';
  }
}

function startPhoneWxAuto(){
  stopPhoneWxAuto();
  phoneWxTimer = setInterval(()=>{ if(!document.hidden && $('p6')?.classList.contains('active')) loadPhoneWeather(false); }, 60000);
}
function stopPhoneWxAuto(){ if(phoneWxTimer){ clearInterval(phoneWxTimer); phoneWxTimer=null; } }
function refreshAllWeather(){ loadWeather(true); loadPhoneWeather(true); refreshFavsWeather(); }

async function loadFavLocs(){
  try{
    const r = await fetch('/api/favorites');
    const d = await r.json();
    if(d && Array.isArray(d.items)) favLocs = d.items;
    if(d && d.updatedAt !== undefined) favUpdatedAt = Math.max(favUpdatedAt, Number(d.updatedAt)||0);
  }catch(e){}
  renderFavCards();
}

async function saveFavLocs(items){
  favUpdatedAt = Math.max(Math.floor(Date.now()/1000), favUpdatedAt + 1);
  const r = await fetch('/api/favorites',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({updatedAt:favUpdatedAt,items})});
  if(r.ok){ favLocs = items; renderFavCards(); refreshFavsWeather(); }
  return r.ok;
}

function renderFavCards(){
  if($('favCountPill')) $('favCountPill').textContent = `${favLocs.length}/8`;
  const g = $('favGrid'); if(!g) return;
  if(!favLocs.length){ g.innerHTML='<div class="note">Chưa có vị trí ưa thích nào.</div>'; return; }
  g.innerHTML = favLocs.map((f,i)=>`<div class="card" style="background:var(--card2)">
    <h2><span>#${i+1}: ${escH(f.name)}</span><span style="display:flex;gap:4px">
      <button onclick="scr('wx_loc',${i+1})">LCD</button>
      <button data-id="${escH(f.id)}" onclick="renameFavLoc(this.dataset.id)">Đổi tên</button>
      <button class="b-off" data-id="${escH(f.id)}" onclick="delFavLoc(this.dataset.id)">Xóa</button>
    </span></h2>
    <div class="note" style="margin-bottom:6px">${escH(f.lat)}, ${escH(f.lon)} · Cách nhà ${distText(parseFloat(f.lat),parseFloat(f.lon),parseFloat(homeLoc.lat),parseFloat(homeLoc.lon))}</div>
    <div class="kv" id="favCur_${escH(f.id)}"><div class="note">Đang tải...</div></div>
  </div>`).join('');
}

async function refreshFavsWeather(){
  for(const f of favLocs){
    try{
      const w = await fetchOpenMeteoWx(f.lat, f.lon);
      const el = $('favCur_'+f.id);
      if(el) el.innerHTML = `<div>Nhiệt độ: <b>${Number(w.temp||0).toFixed(1)}°C</b></div><div>Thời tiết: <b>${wxTxt(w.weatherCode)}</b></div><div>Độ ẩm: <b>${w.hum??'--'}%</b></div><div>Mưa: <b>${w.rainProb??0}%</b></div>`;
    }catch(e){}
  }
}

async function prefillFavFromPhone(){
  try{
    const pos = await getPhonePos(false);
    const lat = pos.coords.latitude.toFixed(5), lon = pos.coords.longitude.toFixed(5);
    const nm = await revGeo(pos.coords.latitude, pos.coords.longitude);
    if($('favLatIn')) $('favLatIn').value = lat;
    if($('favLonIn')) $('favLonIn').value = lon;
    if($('favNameIn')) $('favNameIn').value = nm;
    if($('favMsg')) $('favMsg').textContent = `Đã điền tọa độ điện thoại (${nm}). Sửa tên nếu cần rồi bấm + Lưu ưa thích.`;
  }catch(e){ if($('favMsg')) $('favMsg').textContent = String(e?.message||e); }
}

async function addFavLoc(){
  const name=$('favNameIn').value.trim(), lat=$('favLatIn').value.trim(), lon=$('favLonIn').value.trim();
  const la=Number(lat), lo=Number(lon);
  if(!name || !Number.isFinite(la) || !Number.isFinite(lo) || la<-90 || la>90 || lo<-180 || lo>180){
    $('favMsg').textContent='Nhập đủ Tên, Vĩ độ (-90..90), Kinh độ (-180..180)!'; return;
  }
  if(favLocs.length>=8){ $('favMsg').textContent='Tối đa 8 vị trí ưa thích!'; return; }
  const next = favLocs.concat([{id:'fav_'+Date.now().toString(36), name, lat:la.toFixed(5), lon:lo.toFixed(5)}]);
  if(await saveFavLocs(next)){
    $('favNameIn').value=''; $('favLatIn').value=''; $('favLonIn').value='';
    $('favMsg').textContent='Đã lưu vị trí ưa thích & đồng bộ LCD!';
  } else $('favMsg').textContent='Lỗi lưu vị trí!';
}

async function renameFavLoc(id){
  const cur = favLocs.find(x=>x.id===id); if(!cur) return;
  const n = prompt('Tên mới cho vị trí:', cur.name);
  if(!n || !n.trim()) return;
  await saveFavLocs(favLocs.map(x=>x.id===id?Object.assign({},x,{name:n.trim()}):x));
}

async function delFavLoc(id){
  if(!confirm('Xóa vị trí ưa thích này?')) return;
  await saveFavLocs(favLocs.filter(x=>x.id!==id));
}

async function syncHomeToPhone(){
  const msgEl = $('p1')?.classList.contains('active') ? ($('locMsg') || $('homeSyncMsg')) : ($('homeSyncMsg') || $('locMsg'));
  const setMsg = txt => { if($('homeSyncMsg')) $('homeSyncMsg').textContent = txt; if($('locMsg')) $('locMsg').textContent = txt; };
  try{
    if(msgEl) setMsg('Đang lấy vị trí GPS chính xác từ điện thoại...');
    const pos = await getPhonePos(true);
    const lat = pos.coords.latitude.toFixed(5), lon = pos.coords.longitude.toFixed(5), acc = Math.round(pos.coords.accuracy||0);
    const name = await revGeo(pos.coords.latitude, pos.coords.longitude);
    if(!confirm(`Cập nhật vị trí Ở nhà thành:\n${name}\n(${lat}, ${lon}, sai số ±${acc}m)\n\nMàn hình LCD Bedlight sẽ hiển thị thời tiết theo vị trí này?`)) return;
    const r = await postForm('/api/location', { lat, lon, name });
    if(!r.ok) throw new Error('HTTP '+r.status);
    homeLoc = { lat, lon, name };
    homeLocHoldUntil = Date.now() + 8000;
    if($('latIn')) $('latIn').value = lat;
    if($('lonIn')) $('lonIn').value = lon;
    if($('locNameIn')) $('locNameIn').value = name;
    if($('homeWxName')) $('homeWxName').textContent = name;
    if($('homeWxMeta')) $('homeWxMeta').textContent = `${lat}, ${lon} · Đang đồng bộ ESP32...`;
    if(msgEl) setMsg(`Đã cập nhật Nhà thành ${name} (${lat}, ${lon})!`);
    setTimeout(()=>loadWeather(false), 2200);
    setTimeout(()=>loadWeather(false), 5000);
  }catch(e){
    if(msgEl) setMsg('Lỗi cập nhật Nhà: ' + (e?.message||e));
  }
}

async function saveSettings(reset){
  const parseHM = v => { const p = String(v||'0:0').split(':'); return [parseInt(p[0],10)||0, parseInt(p[1],10)||0]; };
  const [eh, em] = parseHM($('cEveT').value);
  const [nh, nm] = parseHM($('cNigT').value);
  const [ch, cm] = parseHM($('cCurT').value);
  const [wh, wm] = parseHM($('cWakT').value);
  const body = reset ? {reset:1} : {
    maxDist:$('cMaxDist').value, offDelay:$('cOffDelay').value, nightBr:$('cNightBr').value,
    eveHour:eh, eveMin:em, nigHour:nh, nigMin:nm, curHour:ch, curMin:cm, wakHour:wh, wakMin:wm,
    lcdBrAct:$('cLcdBrAct').value, lcdBrDim:$('cLcdBrDim').value, lcdDimSec:$('cLcdDimSec').value
  };
  const r = await postForm('/api/settings', body);
  cfgInit = false;
  if(r.ok && !reset){ lastThresh.maxDist = parseInt($('cMaxDist').value,10)||250; if(cachedRows.length) drawLogs(); }
  $('cfgSaveMsg').textContent = r.ok ? 'Đã lưu cấu hình vào Flash NVS!' : 'Lỗi lưu cấu hình!';
}
function fftPctUpd(){
  [['cFftDayBr','cFftDayPct'],['cFftEveBr','cFftEvePct'],['cFftNightBr','cFftNightPct']].forEach(function(p){
    const v = Number($(p[0]).value)||0;
    $(p[1]).textContent = v==0?'Tắt':Math.round(v*100/255)+'% ('+v+'/255)';
  });
  $('cFftMaText').textContent = ($('cFftMaxMa').value||0)+' mA';
}
function fftLimitsUpd(){
  const l = Number($('cFftUnlock').value)||0;
  const hw = l?255:80, ma = l>=2?8000:(l==1?4000:1800);
  ['cFftDayBr','cFftEveBr','cFftNightBr'].forEach(function(id){ const e=$(id); e.max=hw; if(Number(e.value)>hw) e.value=hw; });
  const m = $('cFftMaxMa'); m.max = ma; if(Number(m.value)>ma) m.value = ma;
  fftPctUpd();
}
async function saveFftSettings(reset){
  if(!reset && Number($('cFftUnlock').value)>=2 && !confirm('CẢNH BÁO: trần dòng tới 8000mA có thể quá tải dây/PCB/đầu cấp nguồn. Chắc chắn mở khóa?')) return;
  const body = reset ? {reset:2} : {
    fftUnlockLvl:$('cFftUnlock').value, fftDayBr:$('cFftDayBr').value, fftEveBr:$('cFftEveBr').value, fftNightBr:$('cFftNightBr').value, fftMaxMa:$('cFftMaxMa').value
  };
  const r = await postForm('/api/settings', body);
  cfgInit = false;
  $('fftCfgSaveMsg').textContent = r.ok ? 'Đã lưu cài đặt FFT vào Flash NVS!' : 'Lỗi lưu cài đặt FFT!';
}
async function saveClimateSettings(reset){
  const tOn = parseFloat($('cFanTempOn').value) || 28.5;
  const body = reset ? {reset:3} : {
    fanCliEn: $('cFanCliEn').checked ? 1 : 0,
    fanSlpEn: $('cFanSlpEn').checked ? 1 : 0,
    fanTempOnX10: Math.round(tOn * 10),
    fanCo2On: parseInt($('cFanCo2On').value, 10) || 1000
  };
  const r = await postForm('/api/settings', body);
  cfgInit = false;
  if(r.ok && !reset){ lastThresh.fanTempOn = tOn; lastThresh.fanCo2On = parseInt($('cFanCo2On').value,10)||1000; if(cachedRows.length) drawLogs(); }
  $('fanCliSaveMsg').textContent = r.ok ? 'Đã lưu cài đặt Auto Quạt vào Flash NVS!' : 'Lỗi lưu cài đặt Auto Quạt!';
}
async function calibrateScd40(){
  if(!confirm('Đưa cụm cảm biến ra nơi thoáng khí (~400 ppm) 2-3 phút rồi bấm OK để hiệu chuẩn SCD40?')) return;
  const r = await postForm('/api/scd40/calibrate', {});
  $('fanCliSaveMsg').textContent = r.ok ? 'Đã gửi lệnh hiệu chuẩn SCD40 (400 ppm) sang node FFT!' : 'Lỗi gửi lệnh hiệu chuẩn!';
}
async function reinitScd40(){
  const r = await postForm('/api/scd40/reinit', {});
  $('fanCliSaveMsg').textContent = r.ok ? 'Đã gửi lệnh Reset/Reinit SCD40 sang node FFT!' : 'Lỗi gửi lệnh Reset SCD40!';
}
async function selfTestScd40(){
  if(!confirm('Chạy Self-Test SCD40 (~10 giây, sẽ tạm dừng đo CO2 trong 10s)?')) return;
  const r = await postForm('/api/scd40/selftest', {});
  $('fanCliSaveMsg').textContent = r.ok ? 'Đã gửi lệnh Self-Test SCD40 sang FFT, chờ ~11 giây để xem kết quả!' : 'Lỗi gửi lệnh Self-Test!';
}
async function saveSleepSettings(reset){
  const pInt = (v, fb) => { const n = parseInt(v, 10); return Number.isNaN(n) ? fb : n; };
  const body = reset ? {reset:4} : {
    sleepMinDist: pInt($('cSlpMinD').value, 0),
    sleepMaxDist: pInt($('cSlpMaxD').value, 0),
    sleepMoveMax: pInt($('cSlpMvMax').value, 20),
    sleepMaxLampBr: pInt($('cSlpLmpMx').value, 12),
    sleepMinDur: pInt($('cSlpMinM').value, 30),
    sleepDayNap: $('cSlpNapEn').checked ? 1 : 0
  };
  const r = await postForm('/api/settings', body);
  cfgInit = false;
  if(r.ok && !reset){ lastThresh.sleepMinDist = body.sleepMinDist; lastThresh.sleepMaxDist = body.sleepMaxDist; if(cachedRows.length) drawLogs(); }
  $('slpCfgMsg').textContent = r.ok ? 'Đã lưu cài đặt nhận diện giấc ngủ vào Flash NVS!' : 'Lỗi lưu cài đặt giấc ngủ!';
}
function calibrateBedZone(){
  if(!lastStatusObj || !lastStatusObj.radar){ $('slpCfgMsg').textContent='Radar đang trống — hãy nằm lên giường rồi bấm lại!'; return; }
  const d = Number(lastStatusObj.dist||0);
  if(d<=0){ $('cSlpMinD').value=0; $('cSlpMaxD').value=115; }
  else { $('cSlpMinD').value=Math.max(0,d-40); $('cSlpMaxD').value=Math.min(600,d+40); }
  $('slpCfgMsg').textContent = `Đã gợi ý vùng giường ${$('cSlpMinD').value}–${$('cSlpMaxD').value} cm (bấm Lưu Giấc ngủ để áp dụng).`;
}
async function dismissSleep(){
  if(!confirm('Xác nhận bạn đang thức? Hệ thống sẽ hủy phiên đang chạy và tạm khóa nhận diện 30 phút.')) return;
  await postForm('/api/sleep/dismiss', {});
  refreshStatus();
}
async function deleteSleepSession(btn){
  const st = btn?.dataset?.s || '', en = btn?.dataset?.e || '';
  if(!st || !en) return;
  if(!confirm(`Xóa phiên ngủ ${st} → ${en} khỏi lịch sử?`)) return;
  const r = await postForm('/api/sleep_sessions/delete', {startTS:st, endTS:en});
  if(r.ok) loadLogs();
}
async function saveSlots(){
  const body = {s0:$('slot0').value,s1:$('slot1').value,s2:$('slot2').value,s3:$('slot3').value,s4:$('slot4').value};
  const r = await postForm('/api/slots', body);
  $('slotMsg').textContent = r.ok ? 'Đã lưu 5 ô nút bấm vào Flash NVS!' : 'Lỗi lưu nút bấm!';
}
function setBinhTien(){ $('latIn').value='10.7492'; $('lonIn').value='106.6425'; if($('locNameIn')) $('locNameIn').value='P. Bình Tiên, Q.6'; }
async function saveLoc(){
  const lat=$('latIn').value.trim(), lon=$('lonIn').value.trim(), name=$('locNameIn')?$('locNameIn').value.trim():'';
  const r = await postForm('/api/location', {lat, lon, name});
  $('locMsg').textContent = r.ok ? 'Đã cập nhật tọa độ Nhà và đang tải lại thời tiết!' : 'Lỗi cập nhật tọa độ!';
  if(r.ok){
    homeLoc = { lat, lon, name: name || homeLoc.name };
    homeLocHoldUntil = Date.now() + 8000;
    setTimeout(()=>loadWeather(false), 2000);
  }
}

async function loadIrList(){
  const r = await fetch('/api/ir/list'); const d = await r.json();
  $('irStatusMsg').textContent = d.learnIdx>=0 ? `>>> ĐANG CHỜ BẤM REMOTE CHO PHÍM #${d.learnIdx+1} <<<` :
    (d.unsaved ? '* CÓ THAY ĐỔI CHƯA LƯU FLASH! Nhớ bấm [Lưu 30 phím vào Flash].' : 'Sẵn sàng. Bấm [Học] hoặc sửa mã HEX rồi bấm [Lưu].');
  $('irStatusMsg').style.color = (d.learnIdx>=0||d.unsaved) ? 'var(--warn)' : 'var(--mut)';
  $('irList').innerHTML = d.keys.map(k=>`<div class="ir-row"><b>${escH(k.label)}</b><input id="irh${Number(k.index)}" type="text" value="${escH(k.codeHex)}" onchange="irSet(${Number(k.index)},this.value)"><button class="${d.learnIdx===k.index?'b-warn':'b-acc'}" onclick="irOp('learn',${Number(k.index)})">${d.learnIdx===k.index?'Hủy học':'Học'}</button><button onclick="irOp('test',${Number(k.index)})">Thử</button><button class="b-off" onclick="irOp('clear',${Number(k.index)})">Xóa</button></div>`).join('');
}
async function irOp(op, idx){ await postForm('/api/ir/action', idx!==undefined?{op,idx}:{op}); loadIrList(); }
async function irSet(idx, hex){ await postForm('/api/ir/action', {op:'set',idx,hex}); loadIrList(); }
async function importIr(){
  const f = $('irFile').files[0]; if(!f){alert('Chọn tệp JSON sao lưu IR!');return;}
  const r = await fetch('/api/ir/import',{method:'POST',headers:{'Content-Type':'application/json'},body:await f.text()});
  $('irStatusMsg').textContent = r.ok ? 'Đã khôi phục và lưu 30 phím IR vào Flash!' : 'Tệp JSON không hợp lệ!';
  loadIrList();
}

async function loadGifs(){
  const r = await fetch('/api/gifs'); const d = await r.json();
  const el = $('gifList');
  if(!d.mounted){ el.innerHTML='<div class="note">Chưa cắm thẻ microSD.</div>'; return; }
  if(!d.files.length){ el.innerHTML='<div class="note">Chưa có tệp .gif nào trong /gifs.</div>'; return; }
  el.innerHTML = d.files.map(f=>`<div class="gif-card"><img src="/api/gifs/raw?name=${encodeURIComponent(f.name)}" loading="lazy" alt="${escH(f.name)}"><div style="font-size:12px;word-break:break-all"><b>${escH(f.name)}</b> <span class="note">(${Math.round(f.size/1024)}KB)</span></div><div class="row" style="justify-content:center;margin:2px 0"><button class="b-acc" data-gif="${escH(f.name)}" onclick="playGif(this.dataset.gif)">Phát</button><button class="b-off" data-gif="${escH(f.name)}" onclick="delGif(this.dataset.gif)">Xóa</button></div></div>`).join('');
}
async function uploadGifs(){
  const files = Array.from($('gifFile').files||[]);
  if(!files.length){ alert('Chọn ít nhất 1 tệp .gif!'); return; }
  let okCount = 0, failCount = 0;
  for(let i=0;i<files.length;i++){
    const f = files[i];
    const ok = await new Promise(res=>{
      const fd = new FormData(); fd.append('file', f, f.name);
      const xhr = new XMLHttpRequest();
      xhr.upload.onprogress = e => { if(e.lengthComputable) $('upProg').textContent = `Đang tải (${i+1}/${files.length}) ${f.name}: ${Math.round(e.loaded*100/e.total)}%`; };
      xhr.onload = () => res(xhr.status >= 200 && xhr.status < 300);
      xhr.onerror = () => res(false);
      xhr.open('POST','/api/gifs/upload'); xhr.send(fd);
    });
    if(ok) okCount++; else failCount++;
  }
  $('upProg').textContent = failCount ? `Đã tải ${okCount}/${files.length} tệp GIF (lỗi ${failCount} tệp).` : `Đã tải lên xong ${okCount} tệp GIF!`;
  $('gifFile').value = '';
  loadGifs();
}
async function delGif(n){ if(confirm('Xóa '+n+' khỏi thẻ SD?')){ await postForm('/api/gifs/delete',{name:n}); loadGifs(); } }
function playGif(n){ return postForm('/api/gifs/play',{name:n}); }

async function loadLogs(){
  const [r1, r2] = await Promise.all([fetch('/api/logs'), fetch('/api/sleep_sessions')]);
  const txt = await r1.text(), sTxt = r2.ok ? await r2.text() : '';
  cachedRows = txt.trim().split('\n').slice(1).filter(Boolean).map(l=>{
    const p=l.split(',');
    const rs=(p[4]||'').trim();
    const occ=(rs!=='' && rs!=='NONE' && rs!=='0');
    const outTR=parseFloat(p[1]), outHR=parseFloat(p[2]);
    const outT=isNaN(outTR)?null:outTR, outH=isNaN(outHR)?null:outHR;
    const rtR=(p.length>=9 && p[8].trim()!=='')?parseFloat(p[8]):NaN;
    const rhR=(p.length>=10 && p[9].trim()!=='')?parseFloat(p[9]):NaN;
    const roomT=isNaN(rtR)?null:rtR, roomH=isNaN(rhR)?null:rhR;
    const co2=(p.length>=11 && p[10].trim()!=='')?(parseInt(p[10],10)||0):0;
    const moveEng=(p.length>=12 && p[11].trim()!=='')?(parseInt(p[11],10)||0):null;
    const sleepState=(p.length>=13 && p[12].trim()!=='')?(parseInt(p[12],10)||0):null;
    const lampBr=parseInt(p[6],10)||0;
    return {
      ts:(p[0]||'').trim(), outT, outH, rain:parseInt(p[3],10)||0,
      rState:rs, rDist:parseInt(p[5],10)||0,
      isStatic:rs==='STATIC_SLEEP', isMoving:rs==='MOVING'||rs==='BOTH',
      roomT, roomH,
      t:roomT!==null?roomT:(outT!==null?outT:0),
      h:roomH!==null?roomH:(outH!==null?outH:0),
      co2, moveEng, sleepState, occ, lampBr, lampPct:Math.round(Math.min(255,Math.max(0,lampBr))*100/255),
      lamp:lampBr>0, fan:(parseInt(p[7],10)||0)>0
    };
  });
  cachedSessions = sTxt.trim().split('\n').slice(1).filter(Boolean).map(l=>{
    const p=l.split(','); if(p.length<4) return null;
    const sMs=new Date(p[0].replace(' ','T')).getTime(), eMs=new Date(p[1].replace(' ','T')).getTime();
    if(isNaN(sMs)||isNaN(eMs)) return null;
    const stillPct=(p.length>=10 && p[9].trim()!=='')?parseInt(p[9],10):null;
    return {startTS:p[0],endTS:p[1],sMs,eMs,durMin:parseInt(p[2],10)||0,type:(p[3]||'SHORT').trim(),avgT:parseFloat(p[4])||0,avgH:parseInt(p[5],10)||0,avgCo2:parseInt(p[6],10)||0,maxCo2:parseInt(p[7],10)||0,fanPct:parseInt(p[8],10)||0,stillPct,saved:true};
  }).filter(Boolean);
  logHoverIdx = -1;
  drawLogs();
}
function getThresholds(){
  const tE=$('cFanTempOn'), cE=$('cFanCo2On'), dE=$('cMaxDist');
  return {
    fanTempOn: (tE && tE.value!=='' && !isNaN(parseFloat(tE.value))) ? parseFloat(tE.value) : lastThresh.fanTempOn,
    fanCo2On:  (cE && cE.value!=='' && !isNaN(parseInt(cE.value,10))) ? parseInt(cE.value,10) : lastThresh.fanCo2On,
    maxDist:   (dE && dE.value!=='' && !isNaN(parseInt(dE.value,10))) ? parseInt(dE.value,10) : lastThresh.maxDist,
    sleepMinDist: lastThresh.sleepMinDist||0,
    sleepMaxDist: lastThresh.sleepMaxDist||0
  };
}
function autoRange(vals, minSpan, padFrac, cMin, cMax){
  let mn=Infinity, mx=-Infinity;
  vals.forEach(v=>{ if(v!==null && v!==undefined && isFinite(v)){ if(v<mn)mn=v; if(v>mx)mx=v; } });
  if(!isFinite(mn)||!isFinite(mx)) return [cMin??0, cMax??100];
  let sp=mx-mn;
  if(sp<minSpan){ const mid=(mn+mx)/2; mn=mid-minSpan/2; mx=mid+minSpan/2; sp=minSpan; }
  const p=sp*(padFrac||0.12); mn-=p; mx+=p;
  if(cMin!==undefined && mn<cMin) mn=cMin;
  if(cMax!==undefined && mx>cMax) mx=cMax;
  if(mx<=mn) mx=mn+minSpan;
  return [mn, mx];
}
function toggleVis(k){ if(k in logVis){ logVis[k]=!logVis[k]; renderLogLegends(); renderChartsOnly(); } }
function setSleepFilter(f){ sleepFilter=f||'ALL'; renderSleepSection(); }
function setHourlyMetric(m){ hourlyMetric=m||'temp'; renderSleepSection(); }
function renderLogLegends(){
  const chip=(k,lbl,col,d)=>`<button type="button" class="chip ${logVis[k]?'':'off'}" onclick="toggleVis('${k}')"><span style="width:10px;border-top:2px ${d?'dashed':'solid'} ${col}"></span>${lbl}</button>`;
  if($('leg1')) $('leg1').innerHTML = chip('roomT','Nhiệt phòng','#facc15',0)+chip('outT','Nhiệt ngoài','#fb923c',1)+chip('roomH','Ẩm phòng','#38bdf8',0)+chip('outH','Ẩm ngoài','#94a3b8',1)+chip('rain','Mưa %','#3b82f6',0)+chip('thresh','Ngưỡng','#f43f5e',1);
  if($('leg2')) $('leg2').innerHTML = `<span class="chip"><span style="width:9px;border-top:2px solid #c084fc"></span>CO₂</span>`+chip('thresh','Ngưỡng/1200','#f59e0b',1)+`<span class="chip"><span style="width:9px;border-top:4px solid #22d3ee"></span>Quạt ON</span>`;
  if($('leg3')) $('leg3').innerHTML = chip('dist','Khoảng cách','#22d3ee',0)+chip('lamp','Đèn %','#f59e0b',0)+chip('moveEng','MoveEng','#fb7185',1)+`<span class="chip" style="border-color:#a855f7;color:#d8b4fe">Đang ngủ</span><span class="chip" style="border-color:#6366f1;color:#a5b4fc">Nằm yên</span><span class="chip" style="border-color:#22c55e;color:#86efac">Di chuyển</span>`;
}
function bindChartEvents(){
  const padL=46, padR=44;
  let touchHideT=null;
  const mv=(e,c)=>{
    if(touchHideT){clearTimeout(touchHideT);touchHideT=null;}
    if(!activeRows || activeRows.length<2) return;
    const r=c.getBoundingClientRect(); if(!r.width) return;
    const t=e.touches&&e.touches[0]?e.touches[0]:null;
    const cx=t?t.clientX:e.clientX, cy=t?t.clientY:e.clientY;
    const x=((cx-r.left)/r.width)*c.width, W=c.width-padL-padR;
    const idx=Math.round(Math.max(0,Math.min(1,(x-padL)/Math.max(1,W)))*(activeRows.length-1));
    if(idx!==logHoverIdx){ logHoverIdx=idx; renderChartsOnly(); }
    const rw=activeRows[idx], tip=$('chartTip'), wr=$('chartsWrap');
    if(!tip||!wr||!rw) return;
    const rs=rw.isStatic?'Nằm yên (STATIC)':(rw.isMoving?'Di chuyển':'Không người');
    const slpS=rw.sleepState===2?' · <b style="color:#c084fc">Đang ngủ</b>':(rw.sleepState===1?' · <b style="color:#818cf8">Vào giấc</b>':(rw.sleepState===3?' · <b style="color:#fbbf24">Chờ dậy</b>':''));
    tip.innerHTML=`<div style="color:#00d2ff;font-weight:700;margin-bottom:3px">${escH(rw.ts)}</div>`
      +`<div>Phòng: <b style="color:#facc15">${rw.roomT!==null?rw.roomT.toFixed(1)+'°C':'--'} · ${rw.roomH!==null?Math.round(rw.roomH)+'%':'--'}</b></div>`
      +`<div>Ngoài / Mưa: ${rw.outT!==null?rw.outT.toFixed(1)+'°C':'--'} · ${rw.outH!==null?Math.round(rw.outH)+'%':'--'} · ${rw.rain}%</div>`
      +`<div>CO₂ / Quạt: <b>${rw.co2>0?rw.co2+' ppm':'--'}</b> (${rw.fan?'Quạt BẬT':'Tắt'})</div>`
      +`<div>Radar: ${rs}${rw.occ?' ('+rw.rDist+'cm)':''}${rw.moveEng!==null?' · Move '+rw.moveEng:''} · Đèn ${rw.lampPct}%${slpS}</div>`;
    tip.style.display='block';
    const wR=wr.getBoundingClientRect(), tw=tip.offsetWidth||210, th=tip.offsetHeight||95;
    let lx=cx-wR.left+14; if(lx+tw>wR.width-6) lx=Math.max(6,cx-wR.left-tw-14);
    const ty=Math.max(4,Math.min(wR.height-th-4,cy-wR.top-th/2));
    tip.style.left=Math.round(lx)+'px'; tip.style.top=Math.round(ty)+'px';
  };
  const lv=()=>{ if(touchHideT){clearTimeout(touchHideT);touchHideT=null;} if(logHoverIdx!==-1){logHoverIdx=-1;renderChartsOnly();} const t=$('chartTip'); if(t)t.style.display='none'; };
  ['logChart1','logChart2','logChart3'].forEach(id=>{
    const c=$(id); if(!c||c.dataset.b==='1')return; c.dataset.b='1';
    c.addEventListener('mousemove',e=>mv(e,c)); c.addEventListener('mouseleave',lv);
    c.addEventListener('touchstart',e=>mv(e,c),{passive:true}); c.addEventListener('touchmove',e=>mv(e,c),{passive:true});
    c.addEventListener('touchend',()=>{if(touchHideT)clearTimeout(touchHideT);touchHideT=setTimeout(lv,1500);},{passive:true});
  });
}
function renderChartsOnly(){
  const rows=activeRows, c1=$('logChart1'), c2=$('logChart2'), c3=$('logChart3');
  if(!c1||!c2||!c3) return;
  const clr=(c,msg)=>{ const x=c.getContext('2d'); x.clearRect(0,0,c.width,c.height); x.fillStyle='#64748b'; x.font='12px sans-serif'; x.fillText(msg,48,Math.round(c.height/2)); };
  if(!rows||rows.length<2){ clr(c1,'Chưa đủ dữ liệu (/logs/sleep.csv)'); clr(c2,'Chưa đủ dữ liệu CO₂'); clr(c3,'Chưa đủ dữ liệu Radar & Đèn'); return; }
  const thr=getThresholds(), padL=46, padR=44, padT=14, padB=24, n=rows.length;
  const xAt=(i,W)=>padL+(i*W)/Math.max(1,n-1);
  const grid=(ctx,c,mnL,mxL,fL,cL,mnR,mxR,fR,cR)=>{
    const W=c.width-padL-padR, H=c.height-padT-padB;
    ctx.strokeStyle='#1e293b'; ctx.lineWidth=1; ctx.strokeRect(padL,padT,W,H);
    ctx.font='10px monospace';
    for(let s=0;s<=4;s++){
      const rt=s/4, y=padT+H-rt*H;
      if(s>0&&s<4){ ctx.save(); ctx.setLineDash([3,4]); ctx.strokeStyle='rgba(148,163,184,0.16)'; ctx.beginPath(); ctx.moveTo(padL,y); ctx.lineTo(padL+W,y); ctx.stroke(); ctx.restore(); }
      if(fL){ ctx.fillStyle=cL||'#94a3b8'; ctx.textAlign='right'; ctx.fillText(fL(mnL+rt*(mxL-mnL)),padL-5,y+3); }
      if(fR){ ctx.fillStyle=cR||'#94a3b8'; ctx.textAlign='left'; ctx.fillText(fR(mnR+rt*(mxR-mnR)),padL+W+5,y+3); }
    }
    const tc=Math.min(6,Math.max(2,Math.floor(n/6)));
    ctx.fillStyle='#64748b'; ctx.font='10px sans-serif';
    for(let t=0;t<tc;t++){
      const idx=Math.round(t*(n-1)/Math.max(1,tc-1));
      ctx.textAlign=t===0?'left':(t===tc-1?'right':'center');
      ctx.fillText(String(rows[idx].ts).slice(5,16),xAt(idx,W),c.height-6);
    }
    ctx.textAlign='left'; return {W,H};
  };
  const hLine=(ctx,W,H,v,mn,mx,col,lbl,ar)=>{
    if(v<mn||v>mx) return;
    const y=padT+H-((v-mn)/Math.max(1e-6,mx-mn))*H;
    ctx.save(); ctx.setLineDash([5,4]); ctx.strokeStyle=col; ctx.lineWidth=1.2;
    ctx.beginPath(); ctx.moveTo(padL,y); ctx.lineTo(padL+W,y); ctx.stroke();
    ctx.fillStyle=col; ctx.font='bold 10px sans-serif'; ctx.textAlign=ar?'right':'left';
    ctx.fillText(lbl, ar?(padL+W-4):(padL+4), Math.max(padT+10,y-3)); ctx.restore();
  };
  const line=(ctx,W,H,vals,mn,mx,col,dsh,fill)=>{
    ctx.save(); ctx.strokeStyle=col; ctx.lineWidth=dsh?1.5:2; if(dsh) ctx.setLineDash([4,3]);
    ctx.beginPath(); let st=false, fx=0, lx=0, cnt=0;
    vals.forEach((v,i)=>{
      if(v===null||v===undefined||!isFinite(v)){st=false;return;}
      const x=xAt(i,W), y=padT+H-((Math.max(mn,Math.min(mx,v))-mn)/Math.max(1e-6,mx-mn))*H;
      if(!st){ctx.moveTo(x,y);fx=x;} else ctx.lineTo(x,y); lx=x; cnt++; st=true;
    });
    ctx.stroke();
    if(fill && cnt>=2){ ctx.setLineDash([]); ctx.lineTo(lx,padT+H); ctx.lineTo(fx,padT+H); ctx.closePath(); ctx.fillStyle=fill; ctx.fill(); }
    ctx.restore();
  };
  const xhair=(ctx,W,H,mk)=>{
    if(logHoverIdx<0||logHoverIdx>=n) return;
    const x=xAt(logHoverIdx,W);
    ctx.save(); ctx.strokeStyle='rgba(226,232,240,0.65)'; ctx.setLineDash([3,3]);
    ctx.beginPath(); ctx.moveTo(x,padT); ctx.lineTo(x,padT+H); ctx.stroke(); ctx.setLineDash([]);
    mk.forEach(m=>{ if(m.v===null||m.v===undefined||!isFinite(m.v))return; const y=padT+H-((Math.max(m.mn,Math.min(m.mx,m.v))-m.mn)/Math.max(1e-6,m.mx-m.mn))*H; ctx.fillStyle=m.col; ctx.beginPath(); ctx.arc(x,y,3.6,0,6.29); ctx.fill(); });
    ctx.restore();
  };
  const liveDot=(ctx,W,H,v,mn,mx,col)=>{
    if(v===null||v===undefined||!isFinite(v)) return;
    const x=padL+W, y=padT+H-((Math.max(mn,Math.min(mx,v))-mn)/Math.max(1e-6,mx-mn))*H;
    ctx.save();
    ctx.globalAlpha=0.28; ctx.fillStyle=col; ctx.beginPath(); ctx.arc(x,y,7,0,6.29); ctx.fill();
    ctx.globalAlpha=1; ctx.fillStyle=col; ctx.beginPath(); ctx.arc(x,y,3.6,0,6.29); ctx.fill();
    ctx.strokeStyle='#ffffff'; ctx.lineWidth=1.2; ctx.stroke();
    ctx.restore();
  };
  const ls=lastStatusObj||null, lrm=(ls&&ls.room)?ls.room:{};
  const liveT=(lrm.valid&&lrm.hasTemp&&isFinite(Number(lrm.temp)))?Number(lrm.temp):null;
  const liveH=(lrm.valid&&Number(lrm.hum)>0&&isFinite(Number(lrm.hum)))?Number(lrm.hum):null;
  const liveC=(lrm.valid&&Number(lrm.co2)>0)?Number(lrm.co2):null;
  const liveD=(ls&&ls.radar&&Number(ls.dist)>0)?Number(ls.dist):null;
  const liveL=(ls&&ls.lamp!==undefined)?Math.round(Math.min(255,Math.max(0,Number(ls.lamp)||0))*100/255):null;
  {
    const ctx=c1.getContext('2d'); ctx.clearRect(0,0,c1.width,c1.height);
    const tV=[], hV=[];
    if(logVis.roomT){ rows.forEach(r=>{if(r.roomT!==null)tV.push(r.roomT);}); if(liveT!==null)tV.push(liveT); }
    if(logVis.outT) rows.forEach(r=>{if(r.outT!==null)tV.push(r.outT);});
    if(logVis.thresh && tV.length) tV.push(thr.fanTempOn, thr.fanTempOn-1);
    const [tMn,tMx]=autoRange(tV.length?tV:[22,34],4,0.12,10,46);
    if(logVis.roomH){ rows.forEach(r=>{if(r.roomH!==null)hV.push(r.roomH);}); if(liveH!==null)hV.push(liveH); }
    if(logVis.outH) rows.forEach(r=>{if(r.outH!==null)hV.push(r.outH);});
    const [hMn,hMx]=autoRange(hV.length?hV:[30,95],16,0.1,0,100);
    const W=c1.width-padL-padR, H=c1.height-padT-padB;
    if(logVis.rain){ ctx.save(); ctx.beginPath(); ctx.rect(padL,padT,W,H); ctx.clip(); const bw=Math.max(2,W/n); rows.forEach((rw,i)=>{ if(rw.rain>0){ const rh=(Math.min(100,rw.rain)/100)*H*0.45; ctx.fillStyle=rw.rain>=70?'rgba(59,130,246,0.3)':'rgba(59,130,246,0.16)'; ctx.fillRect(xAt(i,W),padT+H-rh,bw,rh); } }); ctx.restore(); }
    grid(ctx,c1,tMn,tMx,v=>v.toFixed(1)+'°','#facc15',hMn,hMx,v=>Math.round(v)+'%','#38bdf8');
    if(logVis.thresh){ hLine(ctx,W,H,thr.fanTempOn,tMn,tMx,'rgba(244,63,94,0.75)',`Bật Quạt ${thr.fanTempOn.toFixed(1)}°`,0); hLine(ctx,W,H,thr.fanTempOn-1,tMn,tMx,'rgba(56,189,248,0.45)',`Tắt ${(thr.fanTempOn-1).toFixed(1)}°`,1); }
    if(logVis.outH) line(ctx,W,H,rows.map(r=>r.outH),hMn,hMx,'#94a3b8',1);
    if(logVis.roomH){ line(ctx,W,H,rows.map(r=>r.roomH),hMn,hMx,'#38bdf8',0); liveDot(ctx,W,H,liveH,hMn,hMx,'#38bdf8'); }
    if(logVis.outT) line(ctx,W,H,rows.map(r=>r.outT),tMn,tMx,'#fb923c',1);
    if(logVis.roomT){ line(ctx,W,H,rows.map(r=>r.roomT),tMn,tMx,'#facc15',0); liveDot(ctx,W,H,liveT,tMn,tMx,'#facc15'); }
    if(logHoverIdx>=0 && logHoverIdx<n){ const hr=rows[logHoverIdx]; xhair(ctx,W,H,[logVis.roomT?{v:hr.roomT,mn:tMn,mx:tMx,col:'#facc15'}:{},logVis.outT?{v:hr.outT,mn:tMn,mx:tMx,col:'#fb923c'}:{},logVis.roomH?{v:hr.roomH,mn:hMn,mx:hMx,col:'#38bdf8'}:{},logVis.outH?{v:hr.outH,mn:hMn,mx:hMx,col:'#94a3b8'}:{}]); }
  }
  {
    const ctx=c2.getContext('2d'); ctx.clearRect(0,0,c2.width,c2.height);
    const W=c2.width-padL-padR, H=c2.height-padT-padB;
    const cV=rows.filter(r=>r.co2>0).map(r=>r.co2);
    if(liveC!==null) cV.push(liveC);
    const [cMn,cMx]=autoRange(cV.length?[...cV,400,thr.fanCo2On,1200]:[400,1400],400,0.08,350,5000);
    const bnd=(a,b,cl)=>{ const l=Math.max(cMn,a),h=Math.min(cMx,b); if(h<=l)return; const y1=padT+H-((h-cMn)/(cMx-cMn))*H, y2=padT+H-((l-cMn)/(cMx-cMn))*H; ctx.fillStyle=cl; ctx.fillRect(padL,y1,W,Math.max(1,y2-y1)); };
    bnd(350,800,'rgba(16,185,129,0.06)'); bnd(800,1200,'rgba(245,158,11,0.07)'); bnd(1200,5000,'rgba(244,63,94,0.09)');
    ctx.save(); ctx.beginPath(); ctx.rect(padL,padT,W,H); ctx.clip();
    const bw=Math.max(2,W/n); rows.forEach((rw,i)=>{ if(rw.fan){ ctx.fillStyle='rgba(34,211,238,0.85)'; ctx.fillRect(xAt(i,W),padT+H-6,bw,5); } });
    ctx.restore();
    grid(ctx,c2,cMn,cMx,v=>String(Math.round(v)),'#c084fc');
    if(logVis.thresh){ hLine(ctx,W,H,thr.fanCo2On,cMn,cMx,'rgba(245,158,11,0.8)',`Bật Quạt ${thr.fanCo2On} ppm`,0); hLine(ctx,W,H,1200,cMn,cMx,'rgba(244,63,94,0.75)','Cảnh báo 1200 ppm',1); }
    if(cV.length){ const g=ctx.createLinearGradient(0,padT,0,padT+H); g.addColorStop(0,'rgba(192,132,252,0.28)'); g.addColorStop(1,'rgba(192,132,252,0.02)'); line(ctx,W,H,rows.map(r=>r.co2>0?r.co2:null),cMn,cMx,'#c084fc',0,g); liveDot(ctx,W,H,liveC,cMn,cMx,'#c084fc'); }
    if(logHoverIdx>=0 && logHoverIdx<n){ const hr=rows[logHoverIdx]; xhair(ctx,W,H,[{v:hr.co2>0?hr.co2:null,mn:cMn,mx:cMx,col:'#c084fc'}]); }
  }
  {
    const ctx=c3.getContext('2d'); ctx.clearRect(0,0,c3.width,c3.height);
    const W=c3.width-padL-padR, H=c3.height-padT-padB, bw=Math.max(2,W/n);
    ctx.save(); ctx.beginPath(); ctx.rect(padL,padT,W,H); ctx.clip();
    rows.forEach((rw,i)=>{
      if(rw.sleepState===2||rw.sleepState===3){ctx.fillStyle='rgba(168,85,247,0.28)';ctx.fillRect(xAt(i,W),padT,bw,H);}
      else if(rw.sleepState===1){ctx.fillStyle='rgba(99,102,241,0.16)';ctx.fillRect(xAt(i,W),padT,bw,H);}
      else if(rw.isStatic){ctx.fillStyle='rgba(99,102,241,0.18)';ctx.fillRect(xAt(i,W),padT,bw,H);}
      else if(rw.occ){ctx.fillStyle='rgba(34,197,94,0.16)';ctx.fillRect(xAt(i,W),padT,bw,H);}
    });
    ctx.restore();
    const dV=rows.filter(r=>r.occ&&r.rDist>0).map(r=>r.rDist); if(liveD!==null)dV.push(liveD); dV.push(thr.maxDist);
    if(thr.sleepMaxDist>0) dV.push(thr.sleepMaxDist);
    const [dMn,dMx]=autoRange(dV,100,0.1,0,600);
    grid(ctx,c3,dMn,dMx,v=>Math.round(v)+'cm','#22d3ee',0,100,v=>Math.round(v)+'%','#f59e0b');
    if(logVis.thresh && logVis.dist){
      hLine(ctx,W,H,thr.maxDist,dMn,dMx,'rgba(34,211,238,0.5)',`Ngưỡng Radar ${thr.maxDist}cm`,0);
      if(thr.sleepMaxDist>0) hLine(ctx,W,H,thr.sleepMaxDist,dMn,dMx,'rgba(168,85,247,0.65)',`Giường <=${thr.sleepMaxDist}cm`,1);
      if(thr.sleepMinDist>0) hLine(ctx,W,H,thr.sleepMinDist,dMn,dMx,'rgba(168,85,247,0.45)',`Giường >=${thr.sleepMinDist}cm`,1);
    }
    if(logVis.lamp){ line(ctx,W,H,rows.map(r=>r.lampPct),0,100,'#f59e0b',0,'rgba(245,158,11,0.12)'); liveDot(ctx,W,H,liveL,0,100,'#f59e0b'); }
    if(logVis.moveEng) line(ctx,W,H,rows.map(r=>r.moveEng),0,100,'#fb7185',1);
    if(logVis.dist){ line(ctx,W,H,rows.map(r=>(r.occ&&r.rDist>0)?r.rDist:null),dMn,dMx,'#22d3ee',0); liveDot(ctx,W,H,liveD,dMn,dMx,'#22d3ee'); }
    if(logHoverIdx>=0 && logHoverIdx<n){ const hr=rows[logHoverIdx]; xhair(ctx,W,H,[logVis.dist?{v:(hr.occ&&hr.rDist>0)?hr.rDist:null,mn:dMn,mx:dMx,col:'#22d3ee'}:{},logVis.lamp?{v:hr.lampPct,mn:0,mx:100,col:'#f59e0b'}:{},logVis.moveEng?{v:hr.moveEng,mn:0,mx:100,col:'#fb7185'}:{}]); }
  }
}
let logSpanSummary = null;
function renderLogKpiCards(){
  const host=$('logStats'); if(!host) return;
  const s=logSpanSummary, ls=lastStatusObj, rm=(ls&&ls.room)?ls.room:{};
  const envOk=!!rm.valid, envOn=envOk||(rm.ageSec!==undefined&&Number(rm.ageSec)<15);
  const liveTag='<span style="color:#34d399;font-size:10px;font-weight:700">● LIVE</span>';
  const hasT=!!(envOk&&rm.hasTemp&&isFinite(Number(rm.temp)));
  const tBig=hasT?(Number(rm.temp).toFixed(1)+'°C'):(s?s.avgT.toFixed(1)+'°C':'--');
  const tSub=s?`TB ${s.avgT.toFixed(1)}° · ${s.rTN?`${s.rTMin.toFixed(1)}–${s.rTMax.toFixed(1)}°`:'Ngoài'}${s.dlt!==null?` (Δ${s.dlt>=0?'+':''}${s.dlt.toFixed(1)}°)`:''}`:'Chờ log 1p...';
  const hasH=!!(envOk&&Number(rm.hum)>0);
  const hBig=hasH?(Number(rm.hum).toFixed(1)+'%'):(s?s.avgH+'%':'--');
  const hSub=s?`TB ${s.avgH}%${s.oHN?` · Ngoài ${Math.round(s.oHS/s.oHN)}%`:''}`:'Chờ log 1p...';
  const co2=envOk?Number(rm.co2||0):0;
  let cBig='--', cCol='#c084fc';
  if(co2>0){ cBig=co2+' ppm'; cCol=co2>=1200?'#fb7185':(co2>=800?'#fbbf24':'#c084fc'); }
  else if(envOn&&rm.scdFail){ cBig='Lỗi Self-Test'; cCol='#fb7185'; }
  else if(envOn&&rm.scdStale){ cBig='Đang phục hồi...'; cCol='#fbbf24'; }
  else if(envOn&&rm.scdZero){ cBig='0 ppm'; cCol='#fbbf24'; }
  else if(s&&s.cN){ cBig=`TB ${Math.round(s.cS/s.cN)}`; cCol=s.cMax>=1200?'#fb7185':'#c084fc'; }
  const cSub=(s&&s.cN)?`TB ${Math.round(s.cS/s.cN)} / Đỉnh ${s.cMax} · >=${s.co2On}: ${s.overStr}`:(s?'Chưa có mẫu CO₂':'Chờ log 1p...');
  let rBig='--';
  if(ls&&ls.radar!==undefined){
    const rSt=ls.radarState===2?'Yên':(ls.radarState===1||ls.radarState===3?'Động':'');
    rBig=ls.radar?`CÓ NGƯỜI (${ls.dist||0}cm${rSt?' · '+rSt:''})`:'TRỐNG';
  } else if(s){ rBig=`${s.occPct}% có người`; }
  const rSub=s?`CSV: ${s.occPct}% (Yên ${s.stPct}% · Động ${s.mvPct}%)`:'Chờ log 1p...';
  let lBig='--';
  if(ls&&ls.lamp!==undefined){ const lp=Math.round(Math.min(255,Math.max(0,Number(ls.lamp)||0))*100/255); lBig=lp>0?`${lp}%`:'TẮT'; }
  else if(s){ lBig=`${s.lPct}%`; }
  const lSub=s?`CSV: ${s.lPct}% · Tổng ${(s.lM/60).toFixed(1)}g`:'Chờ log 1p...';
  let fBig='--';
  if(ls&&ls.fan!==undefined){ fBig=ls.fan?'ĐANG BẬT':'TẮT'; }
  else if(s){ fBig=`${s.fPct}%`; }
  const fSub=(ls&&ls.fanAutoReason)?`${escH(ls.fanAutoReason)}${s?` · ${(s.fM/60).toFixed(1)}g`:''}`:(s?`CSV: ${s.fPct}% · ${(s.fM/60).toFixed(1)}g`:'Chờ log 1p...');
  host.innerHTML=`<div>Nhiệt phòng (SHT45) ${liveTag}<br><b style="color:#facc15">${tBig}</b> <span class="note">${tSub}</span></div>`
    +`<div>Độ ẩm phòng ${liveTag}<br><b style="color:#38bdf8">${hBig}</b> <span class="note">${hSub}</span></div>`
    +`<div>CO₂ (SCD40) ${liveTag}<br><b style="color:${cCol}">${cBig}</b> <span class="note">${cSub}</span></div>`
    +`<div>Radar hiện diện ${liveTag}<br><b style="color:${ls&&ls.radar?'#22c55e':'#94a3b8'}">${rBig}</b> <span class="note">${rSub}</span></div>`
    +`<div>Đèn chính ${liveTag}<br><b style="color:#f59e0b">${lBig}</b> <span class="note">${lSub}</span></div>`
    +`<div>Quạt Senko ${liveTag}<br><b style="color:#00d2ff">${fBig}</b> <span class="note">${fSub}</span></div>`;
}
function refreshLogLiveViews(d){
  if(d) lastStatusObj=d;
  renderLogKpiCards();
  if(activeRows&&activeRows.length>=2&&logHoverIdx===-1) renderChartsOnly();
}
function filterRowsBySpan(allRows, spanMin){
  if(!allRows || !allRows.length || spanMin<=0) return allRows || [];
  const lastDt = new Date(String(allRows[allRows.length-1].ts||'').replace(' ','T'));
  if(!isNaN(lastDt.getTime())){
    const cutoff = lastDt.getTime() - spanMin*60000;
    const filtered = allRows.filter(r=>{ const dt=new Date(String(r.ts||'').replace(' ','T')); return !isNaN(dt.getTime()) && dt.getTime()>=cutoff; });
    if(filtered.length>=2) return filtered;
  }
  return allRows.slice(-spanMin);
}
function drawLogs(){
  const rawVal = $('logSpan').value;
  const span = rawVal==='0' ? 0 : (parseInt(rawVal,10)||1440);
  const rows = filterRowsBySpan(cachedRows, span);
  activeRows = rows;
  if(logHoverIdx >= rows.length) logHoverIdx = -1;
  renderLogLegends(); bindChartEvents(); renderChartsOnly();
  const thr = getThresholds();
  if(rows.length >= 2){
    let rTS=0,rTN=0,rTMin=99,rTMax=-99,oTS=0,oTN=0,rHS=0,rHN=0,oHS=0,oHN=0,cS=0,cN=0,cMax=0,cOver=0,occM=0,stM=0,mvM=0,lM=0,fM=0,tM=0;
    rows.forEach((r,i)=>{
      let step=1;
      if(i>0){ const dt=new Date(r.ts.replace(' ','T')), pv=new Date(rows[i-1].ts.replace(' ','T')), d=(dt-pv)/60000; if(d>=0.3&&d<=15)step=d; }
      tM+=step;
      if(r.roomT!==null){rTS+=r.roomT;rTN++;if(r.roomT<rTMin)rTMin=r.roomT;if(r.roomT>rTMax)rTMax=r.roomT;}
      if(r.outT!==null){oTS+=r.outT;oTN++;}
      if(r.roomH!==null){rHS+=r.roomH;rHN++;}
      if(r.outH!==null){oHS+=r.outH;oHN++;}
      if(r.co2>0){cS+=r.co2;cN++;if(r.co2>cMax)cMax=r.co2;if(r.co2>=thr.fanCo2On)cOver+=step;}
      if(r.occ){occM+=step;if(r.isStatic)stM+=step;else mvM+=step;}
      if(r.lamp)lM+=step; if(r.fan)fM+=step;
    });
    const avgT=rTN?(rTS/rTN):(oTN?oTS/oTN:0), avgOT=oTN?(oTS/oTN):null, dlt=(rTN&&avgOT!==null)?(avgT-avgOT):null;
    const avgH=rHN?Math.round(rHS/rHN):(oHN?Math.round(oHS/oHN):0);
    const fmtM=m=>{const x=Math.round(m),h=Math.floor(x/60),rm=x%60;return h?`${h}g ${rm}p`:`${rm}p`;};
    logSpanSummary = {
      avgT, rTN, rTMin, rTMax, dlt, avgH, oHN, oHS, cS, cN, cMax,
      co2On: thr.fanCo2On, overStr: fmtM(cOver),
      occPct: Math.round(occM*100/Math.max(1,tM)),
      stPct: Math.round(stM*100/Math.max(1,tM)),
      mvPct: Math.round(mvM*100/Math.max(1,tM)),
      lPct: Math.round(lM*100/Math.max(1,tM)), lM,
      fPct: Math.round(fM*100/Math.max(1,tM)), fM
    };
    renderLogKpiCards();
    $('logInfo').textContent = `Hiển thị ${rows.length} mẫu (${rows[0].ts} → ${rows[rows.length-1].ts}) · Rê/chạm lên biểu đồ để soi đồng bộ`;
  } else {
    logSpanSummary = null;
    renderLogKpiCards();
    $('logInfo').textContent='Chưa đủ dữ liệu trong /logs/sleep.csv';
  }
  renderSleepSection();
}
function renderSleepSection(){
  const ss = $('sleepSummary'); if(!ss) return;
  let lMin=0, fMin=0;
  cachedRows.forEach((rw, idx)=>{
    const dt = new Date(rw.ts.replace(' ','T')); if(isNaN(dt)) return;
    let step = 1;
    if(idx>0){ const p=new Date(cachedRows[idx-1].ts.replace(' ','T')); const d=(dt-p)/60000; if(d>=0.3&&d<=15)step=d; }
    if(rw.lamp) lMin+=step;
    if(rw.fan) fMin+=step;
  });
  const merged = cachedSessions.slice();
  merged.sort((a,b)=>b.sMs-a.sMs);
  const typeLbl = t => t==='NIGHT'?'Ngủ đêm':(t==='NAP'?'Ngủ trưa':'Ngủ ngắn');
  const fmtDur = m => { const x=Math.max(0,Math.round(m)), h=Math.floor(x/60), r=x%60; return h?`${h}g ${r}p`:`${r}p`; };
  const nightOnly = merged.filter(x=>x.type==='NIGHT'||x.durMin>=180);
  const avgSlp = nightOnly.length ? nightOnly.reduce((a,b)=>a+b.durMin,0)/nightOnly.length : (merged.length ? merged.reduce((a,b)=>a+b.durMin,0)/merged.length : 0);
  let pkS=null; merged.forEach(s=>{if((s.maxCo2||0)>(pkS?pkS.maxCo2:0))pkS=s;});
  const filt = merged.filter(s=>sleepFilter==='ALL'||s.type===sleepFilter);
  const fB=(k,lbl)=>`<button type="button" class="chip ${sleepFilter===k?'act':''}" onclick="setSleepFilter('${k}')">${lbl} (${k==='ALL'?merged.length:merged.filter(x=>x.type===k).length})</button>`;
  const hB=(k,lbl)=>`<button type="button" class="chip ${hourlyMetric===k?'act':''}" onclick="setHourlyMetric('${k}')">${lbl}</button>`;
  const co2Td=(a,m)=>{ if(!a&&!m)return'--'; const c=(m>=1200||a>=1100)?'#fb7185':((m>=900||a>=800)?'#fbbf24':'#34d399'); const txt=(m>=1200||a>=1100)?'Bí':((m>=900||a>=800)?'Hơi bí':'Tốt'); return `<span style="color:${c}">${a} (${m}) · ${txt}</span>`; };
  const rowsHtml = filt.slice(0,70).map(x=>`<tr><td>${escH(x.startTS.slice(5,16))} → ${escH(x.endTS.slice(11,16))}</td><td>${typeLbl(x.type)}</td><td><b>${fmtDur(x.durMin)}</b></td><td>${x.stillPct!==null&&x.stillPct!==undefined?x.stillPct+'%':'--'}</td><td>${x.avgT>0?x.avgT.toFixed(1)+'°C':'--'} / ${x.avgH>0?x.avgH+'%':'--'}</td><td>${co2Td(x.avgCo2,x.maxCo2)}</td><td>${x.fanPct}%</td><td><button type="button" class="b-off" style="padding:2px 6px;font-size:10px" data-s="${escH(x.startTS)}" data-e="${escH(x.endTS)}" onclick="deleteSleepSession(this)">Xóa</button></td></tr>`).join('');
  ss.innerHTML = `<div class="kv"><div>Ngủ TB / đêm (${merged.length} phiên)<br><b style="color:#22c55e">${avgSlp?fmtDur(avgSlp):'--'}</b></div><div>Phiên gần nhất (24/7)<br><b>${merged[0]?`${escH(merged[0].startTS.slice(5,16))} (${fmtDur(merged[0].durMin)})`:'--'}</b></div><div>Đỉnh CO₂ lúc ngủ<br><b style="color:${pkS&&pkS.maxCo2>=1200?'#fb7185':'#c084fc'}">${pkS?`${pkS.maxCo2} ppm (${escH(pkS.startTS.slice(5,10))})`:'--'}</b></div><div>Tổng Đèn / Quạt (CSV)<br><b style="color:#00d2ff">${(lMin/60).toFixed(1)}g / ${(fMin/60).toFixed(1)}g</b></div></div>`
    + `<div class="grid"><div class="ch-box"><div class="ch-hdr"><span style="color:#818cf8">Xu hướng Giấc ngủ (14 ngày)</span><span class="note">Đêm / Trưa / Ngắn · Mục tiêu 8g</span></div><canvas id="sleepTrendChart" class="ch-sm" width="480" height="185"></canvas></div>`
    + `<div class="ch-box"><div class="ch-hdr"><span style="color:#c084fc">Phân bố 24 khung giờ</span><span style="display:flex;gap:4px;flex-wrap:wrap">${hB('temp','Nhiệt')}${hB('co2','CO₂')}${hB('occ','Có người')}${hB('dev','Quạt/Đèn')}</span></div><canvas id="hourlyChart" class="ch-sm" width="480" height="185"></canvas></div></div>`
    + `<div class="ch-box"><div class="ch-hdr"><span style="color:#22c55e">Lịch sử Giấc ngủ (24/7)</span><span style="display:flex;gap:4px;flex-wrap:wrap">${fB('ALL','Tất cả')}${fB('NIGHT','Ngủ đêm')}${fB('NAP','Ngủ trưa')}${fB('SHORT','Ngủ ngắn')}</span></div>`
    + (filt.length ? `<div style="max-height:220px;overflow:auto"><table style="width:100%;font-size:12px;border-collapse:collapse;text-align:left"><thead><tr style="color:#8fa1bc"><th>Thời gian</th><th>Loại</th><th>Thời lượng</th><th>Yên tĩnh</th><th>Nhiệt / Ẩm</th><th>CO₂ (Chất lượng)</th><th>Quạt</th><th></th></tr></thead><tbody>${rowsHtml}</tbody></table></div>` : '<div class="note">Không có phiên ngủ nào khớp bộ lọc.</div>') + `</div>`;

  // Vẽ Xu hướng 14 ngày
  const tc=$('sleepTrendChart');
  if(tc){
    const ctx=tc.getContext('2d'); ctx.clearRect(0,0,tc.width,tc.height);
    const byD={}; merged.forEach(s=>{ const d=String(s.startTS||'').slice(0,10); if(d.length<10)return; if(!byD[d])byD[d]={n:0,p:0,s:0,mc:0}; if(s.type==='NIGHT')byD[d].n+=s.durMin/60; else if(s.type==='NAP')byD[d].p+=s.durMin/60; else byD[d].s+=s.durMin/60; if((s.maxCo2||0)>byD[d].mc)byD[d].mc=s.maxCo2; });
    const days=Object.keys(byD).sort().slice(-14);
    if(days.length){
      const mx=Math.max(9.5,...days.map(d=>byD[d].n+byD[d].p+byD[d].s+0.8)), pL=30,pR=10,pT=14,pB=24,W=tc.width-pL-pR,H=tc.height-pT-pB;
      ctx.strokeStyle='#1e293b'; ctx.strokeRect(pL,pT,W,H);
      const y8=pT+H-(8/mx)*H; ctx.save(); ctx.setLineDash([4,3]); ctx.strokeStyle='rgba(34,197,94,0.65)'; ctx.beginPath(); ctx.moveTo(pL,y8); ctx.lineTo(pL+W,y8); ctx.stroke(); ctx.restore();
      const sw=W/days.length, bw=Math.max(8,Math.min(26,sw*0.62));
      days.forEach((d,i)=>{
        const b=byD[d], x=pL+i*sw+(sw-bw)/2; let cy=pT+H;
        const sg=(h,cl)=>{if(h<=0)return;const sh=(h/mx)*H;ctx.fillStyle=cl;ctx.fillRect(x,cy-sh,bw,sh);cy-=sh;};
        sg(b.n,'#818cf8'); sg(b.p,'#fbbf24'); sg(b.s,'#22d3ee');
        ctx.fillStyle='#cbd5e1'; ctx.font='9px sans-serif'; ctx.textAlign='center'; ctx.fillText((b.n+b.p+b.s).toFixed(1),x+bw/2,Math.max(pT+9,cy-4));
        if(b.mc>=1200){ctx.fillStyle='#fb7185';ctx.beginPath();ctx.arc(x+bw/2,Math.max(pT+4,cy-13),3,0,6.29);ctx.fill();}
        ctx.fillStyle='#64748b'; ctx.font='9px monospace'; ctx.fillText(d.slice(8),x+bw/2,tc.height-6);
      });
      ctx.textAlign='left';
    }
  }
  // Vẽ Phân bố 24 khung giờ
  const hc=$('hourlyChart');
  if(hc){
    const ctx=hc.getContext('2d'); ctx.clearRect(0,0,hc.width,hc.height);
    const bk=Array.from({length:24},()=>({ts:0,tn:0,cs:0,cn:0,oc:0,fn:0,ln:0,n:0}));
    cachedRows.forEach(r=>{ const dt=new Date(r.ts.replace(' ','T')); if(isNaN(dt))return; const b=bk[dt.getHours()]; b.n++; const tv=r.roomT!==null?r.roomT:r.outT; if(tv!==null&&isFinite(tv)){b.ts+=tv;b.tn++;} if(r.co2>0){b.cs+=r.co2;b.cn++;} if(r.occ)b.oc++; if(r.fan)b.fn++; if(r.lamp)b.ln++; });
    if(bk.some(b=>b.n>0)){
      const thr=getThresholds(), m=hourlyMetric;
      const v1=bk.map(b=>m==='temp'?(b.tn?b.ts/b.tn:null):(m==='co2'?(b.cn?b.cs/b.cn:null):(m==='occ'?(b.n?b.oc*100/b.n:null):(b.n?b.fn*100/b.n:0))));
      const v2=(m==='dev')?bk.map(b=>b.n?b.ln*100/b.n:0):null;
      let mn=0,mx=100;
      if(m==='temp')[mn,mx]=autoRange([...v1.filter(v=>v!==null),thr.fanTempOn],4,0.14,15,45);
      else if(m==='co2')[mn,mx]=autoRange([...v1.filter(v=>v!==null),400,thr.fanCo2On],350,0.1,350,3000);
      const pL=36,pR=8,pT=14,pB=24,W=hc.width-pL-pR,H=hc.height-pT-pB,sw=W/24;
      ctx.strokeStyle='#1e293b'; ctx.strokeRect(pL,pT,W,H);
      ctx.font='9px monospace'; ctx.fillStyle='#64748b'; ctx.textAlign='right';
      [0,0.5,1].forEach(rt=>{ const v=mn+rt*(mx-mn), y=pT+H-rt*H; ctx.fillText(m==='temp'?v.toFixed(0)+'°':(m==='co2'?String(Math.round(v)):Math.round(v)+'%'),pL-4,y+3); });
      for(let h=0;h<24;h++){
        const x=pL+h*sw;
        if(m==='dev'){ const bw=Math.max(3,sw*0.36); ctx.fillStyle='#22d3ee'; ctx.fillRect(x+2,pT+H-(v1[h]/100)*H,bw,(v1[h]/100)*H); ctx.fillStyle='#f59e0b'; ctx.fillRect(x+2+bw+1,pT+H-(v2[h]/100)*H,bw,(v2[h]/100)*H); }
        else if(v1[h]!==null){ const bw=Math.max(5,sw*0.68), bh=Math.max(0.02,Math.min(1,(v1[h]-mn)/Math.max(1e-6,mx-mn)))*H; ctx.fillStyle=m==='temp'?(v1[h]>=thr.fanTempOn?'#fb7185':'#fbbf24'):(m==='co2'?(v1[h]>=1200?'#fb7185':(v1[h]>=thr.fanCo2On?'#fbbf24':'#c084fc')):'#22c55e'); ctx.fillRect(x+(sw-bw)/2,pT+H-bh,bw,bh); }
        if(h%3===0){ ctx.fillStyle='#64748b'; ctx.textAlign='center'; ctx.fillText(h+'h',x+sw/2,hc.height-6); }
      }
      ctx.textAlign='left';
    }
  }
}
async function clearLogs(){ if(confirm('Xóa tệp log thô /logs/sleep.csv (vẫn giữ lịch sử các giấc ngủ đã lưu)?')){ await postForm('/api/logs/clear',{scope:'raw'}); cachedRows=[]; drawLogs(); } }
async function clearSleepSessions(){ if(confirm('Xóa toàn bộ lịch sử các giấc ngủ đã lưu (/logs/sleep_sessions.csv)?')){ await postForm('/api/logs/clear',{scope:'sessions'}); cachedSessions=[]; drawLogs(); } }

refreshStatus(); connectWS(); loadWeather(false); loadGifs(); loadLogs();
setInterval(()=>{ if(!ws || ws.readyState !== 1) refreshStatus(); }, 2000);
setInterval(()=>loadWeather(false), 60000);
setInterval(()=>{ if(!document.hidden && $('p4') && $('p4').classList.contains('act') && logHoverIdx===-1) loadLogs(); }, 60000);
</script></body></html>
)rawliteral";

#endif // WEB_DASHBOARD_HTML_H
