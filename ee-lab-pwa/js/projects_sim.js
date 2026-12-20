// =========================================================================
// EE Lab Workspace — Interactive Theory Wiring Diagrams & Architecture Simulators
// 1. Generative-UI Interactive SVG Schematics (SAP-1 W-Bus/Modules & Analog Patchbay/Modules)
// 2. SAP-1 Custom 8-Bit TTL CPU (T0-T5, W-Bus, 16-Opcode SRAM 6264, 3-Branch ALU)
// 3. Modular Analog Computer RK4 ODE + Virtual ZOYI ZT-703S Scope & DMM 25,000
// =========================================================================

// ================= SHARED UTILS & STATE =================
function phSimEsc(str) {
  if (typeof phEsc === 'function') return phEsc(str);
  return String(str ?? '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

function phHex2(v) {
  return ((v & 0xFF) >>> 0).toString(16).toUpperCase().padStart(2, '0');
}

function phBin8(v) {
  const b = ((v & 0xFF) >>> 0).toString(2).padStart(8, '0');
  return `${b.slice(0, 4)} ${b.slice(4)}`;
}

function phBin4(v) {
  return ((v & 0x0F) >>> 0).toString(2).padStart(4, '0');
}

const phDiagState = {
  sap1_wbus: {
    preset: 'fetch1',
    co: 1, mi: 1, ro: 0, ri: 0, ii: 0, io: 0, eo: 0, ai: 0, ao: 0, bi: 0, oi: 0, fi: 0, su: 0,
    vals: { pc: 0x02, ram: 0x1E, ir: 0x1E, alu: 42, a: 14, b: 28 }
  },
  sap1_modules: {
    tab: 'ram', // 'ram' | 'alu' | 's195'
    ram: { progRun: 0, clk: 0, ri: 0, ro: 0, use257: 1, oe257: 0, dipAddr: 0x0E, marAddr: 0x01, dipData: 0x2F, busData: 0x1C, stored: 0x1E, writeFlash: '' },
    alu: { op1: 0, op0: 0, su: 0, s1: 0, s0: 0, shld: 0, a: 0x06, b: 0x03 },
    s195: { shld: 1, sin: 1, clr: 1, tiedJk: 1, qdPin12: 1, reg: 0x5A, clkCount: 0, lastNote: 'Sẵn sàng dịch phải (J = ~K = S_IN)' }
  },
  analog_patchbay: {
    preset: 'chua', // 'free' | 'rlc' | 'chua' | 'lorenz' | 'bounce' | 'psu'
    activeBoard: 'BB3',
    bulkCaps: true,
    railsOk: true,
    adTrim: true
  },
  analog_modules: {
    tab: 'int', // 'int' | 'lm311' | 'ad633'
    int: { mode: 'OP', cap: '100nF', vin: 2.0, vic: -4.0, vout: -2.0, tMs: 1.0 },
    lm311: { vin: 1.5, vref: 0.0, hysteresis: true, pullup: true, pin1Gnd: true, outHigh: true, chA: 5.0, chB: -5.0 },
    ad633: { mode: 'mul', x: 6.0, y: 5.0, z: 1.0 }
  }
};

// Active simulation timers / handles & mode
let phSimSubMode = 'arch'; // 'arch' | 'ic_bench' | 'proteus'
let _phSap1Timer = null;
let _phAnalogRaf = null;
let _phAnalogWasRunning = false;
let _phVisibilityBound = false;

function phStopSimLoop() {
  if (_phSap1Timer !== null) {
    clearInterval(_phSap1Timer);
    _phSap1Timer = null;
  }
  if (_phSap1Sim) _phSap1Sim.autoRun = false;

  if (_phAnalogRaf !== null && typeof cancelAnimationFrame === 'function') {
    cancelAnimationFrame(_phAnalogRaf);
    _phAnalogRaf = null;
  }
  if (_phAnalogSim) {
    _phAnalogSim.running = false;
  }
  if (typeof phProteusStopAutoClock === 'function') phProteusStopAutoClock();
}

if (typeof document !== 'undefined' && !_phVisibilityBound) {
  _phVisibilityBound = true;
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      _phAnalogWasRunning = !!(_phAnalogSim && _phAnalogSim.running);
      phStopSimLoop();
    } else if (_phAnalogWasRunning && typeof phSubTab !== 'undefined' && phSubTab === 'sim' && phSimSubMode === 'arch' && typeof phActiveProjectId !== 'undefined' && phActiveProjectId === 'analog_comp') {
      const view = document.getElementById('projectsAppView');
      if (!view || !view.classList.contains('hidden')) {
        _phAnalogWasRunning = false;
        phStartAnalogLoop();
      }
    }
  });
}

// =========================================================================
// PART 1: INTERACTIVE THEORY WIRING DIAGRAMS (GENERATIVE UI)
// =========================================================================
function phMountTheoryDiagrams(projId) {
  const container = document.getElementById('projectsAppView') || document;
  container.querySelectorAll('[data-ph-diag]').forEach(mount => {
    const diagId = mount.dataset.phDiag;
    if (diagId) {
      mount.innerHTML = phRenderTheoryDiagram(diagId, projId);
    }
  });
}

function phRefreshDiagram(diagId) {
  const mount = document.getElementById(`phDiagMount_${diagId}`);
  if (!mount) return;
  mount.innerHTML = phRenderTheoryDiagram(diagId);
}

function phRenderTheoryDiagram(diagId) {
  if (diagId === 'sap1_wbus') return phDiagSap1WBus();
  if (diagId === 'sap1_modules') return phDiagSap1Modules();
  if (diagId === 'analog_patchbay') return phDiagAnalogPatchbay();
  if (diagId === 'analog_modules') return phDiagAnalogModules();
  return '';
}

function phDiagApplyWBusPreset(preset) {
  const s = phDiagState.sap1_wbus;
  s.preset = preset;
  s.co = s.mi = s.ro = s.ri = s.ii = s.io = s.eo = s.ai = s.ao = s.bi = s.oi = s.fi = s.su = 0;
  if (preset === 'fetch1') { s.co = 1; s.mi = 1; }
  else if (preset === 'fetch2') { s.ro = 1; s.ii = 1; }
  else if (preset === 'addexec') { s.eo = 1; s.ai = 1; s.fi = 1; }
  else if (preset === 'contention') { s.ro = 1; s.eo = 1; }
  phRefreshDiagram('sap1_wbus');
}

function phDiagToggleWBusSig(sig) {
  const s = phDiagState.sap1_wbus;
  s.preset = 'custom';
  s[sig] = s[sig] ? 0 : 1;
  phRefreshDiagram('sap1_wbus');
}

function phDiagSap1WBus() {
  const s = phDiagState.sap1_wbus;
  const writers = [];
  if (s.co) writers.push({ key: 'co', label: 'PC (~CO)', val: s.vals.pc & 0x0F });
  if (s.ro) writers.push({ key: 'ro', label: 'SRAM (~RO)', val: s.vals.ram });
  if (s.io) writers.push({ key: 'io', label: 'IR (~IO)', val: s.vals.ir & 0x0F });
  if (s.ao) writers.push({ key: 'ao', label: 'REG A (~AO)', val: s.vals.a });
  if (s.eo) writers.push({ key: 'eo', label: 'ALU (~EO)', val: s.vals.alu });

  const readers = [];
  if (s.mi) readers.push({ key: 'mi', label: 'MAR (~MI)' });
  if (s.ri) readers.push({ key: 'ri', label: 'SRAM (~RI)' });
  if (s.ii) readers.push({ key: 'ii', label: 'IR (~II)' });
  if (s.ai) readers.push({ key: 'ai', label: 'REG A (~AI)' });
  if (s.bi) readers.push({ key: 'bi', label: 'REG B (~BI)' });
  if (s.oi) readers.push({ key: 'oi', label: 'OUT (~OI)' });
  if (s.fi) readers.push({ key: 'fi', label: 'FLAG (~FI)' });

  const contention = writers.length >= 2;
  const hasWriter = writers.length === 1;
  const busVal = hasWriter ? writers[0].val : (contention ? ((writers[0].val ^ writers[1].val) & 0xFF) : null);
  const busColor = contention ? '#ef4444' : hasWriter ? '#10b981' : '#334155';

  const sigBtns = [
    ['co', '~CO', 'emerald'], ['mi', '~MI', 'sky'], ['ro', '~RO', 'emerald'], ['ri', '~RI', 'sky'],
    ['ii', '~II', 'sky'], ['io', '~IO', 'emerald'], ['ai', '~AI', 'sky'], ['ao', '~AO', 'emerald'],
    ['bi', '~BI', 'sky'], ['eo', '~EO', 'emerald'], ['fi', '~FI', 'amber'], ['oi', '~OI', 'sky']
  ];

  const blocks = [
    { id: 'pc', x: 24, y: 36, w: 190, h: 52, title: 'PC (74LS161+245)', sub: `PC=${phHex2(s.vals.pc)}h`, side: 'L', sigOut: 'co', outY: 62 },
    { id: 'mar', x: 24, y: 108, w: 190, h: 52, title: 'MAR (74LS173+157)', sub: 'Addr A0-A3', side: 'L', sigIn: 'mi', inY: 134 },
    { id: 'ram', x: 24, y: 180, w: 190, h: 58, title: 'SRAM 6264 (8Kx8)', sub: `M[E]=${phHex2(s.vals.ram)}h`, side: 'L', sigIn: 'ri', inY: 198, sigOut: 'ro', outY: 220 },
    { id: 'ir', x: 24, y: 258, w: 190, h: 58, title: 'IR (74LS173+245)', sub: `IR=${phHex2(s.vals.ir)}h`, side: 'L', sigIn: 'ii', inY: 276, sigOut: 'io', outY: 298 },
    { id: 'rega', x: 586, y: 36, w: 200, h: 58, title: 'REG A (2x173+245)', sub: `A=${s.vals.a} (${phHex2(s.vals.a)}h)`, side: 'R', sigIn: 'ai', inY: 54, sigOut: 'ao', outY: 76 },
    { id: 'alu', x: 586, y: 114, w: 200, h: 66, title: 'ALU 3 NHÁNH', sub: `SUM=${s.vals.alu} (${phHex2(s.vals.alu)}h)`, side: 'R', sigOut: 'eo', outY: 147 },
    { id: 'regb', x: 586, y: 198, w: 200, h: 52, title: 'REG B (2x74LS173)', sub: `B=${s.vals.b} (${phHex2(s.vals.b)}h)`, side: 'R', sigIn: 'bi', inY: 224 },
    { id: 'out', x: 586, y: 266, w: 200, h: 50, title: 'OUTPUT / FLAG', sub: `~FI=${s.fi} • ~OI=${s.oi}`, side: 'R', sigIn: 'oi', inY: 291 }
  ];

  const renderWires = blocks.map(b => {
    const outActive = b.sigOut && s[b.sigOut];
    const inActive = b.sigIn && s[b.sigIn];
    const xBlock = b.side === 'L' ? (b.x + b.w) : b.x;
    const xBus = b.side === 'L' ? 388 : 422;
    let paths = '';
    if (b.sigOut) {
      const col = outActive ? (contention ? '#ef4444' : '#10b981') : '#334155';
      paths += `<line x1="${xBlock}" y1="${b.outY}" x2="${xBus}" y2="${b.outY}" stroke="${col}" stroke-width="${outActive ? 3.2 : 1.5}" class="${outActive ? 'ph-wire-flow' : ''}" />`;
      paths += `<rect x="${b.side === 'L' ? 255 : 465}" y="${b.outY - 11}" width="54" height="20" rx="5" fill="${outActive ? (contention ? '#7f1d1d' : '#064e3b') : '#0f172a'}" stroke="${col}" />`;
      paths += `<text x="${b.side === 'L' ? 282 : 492}" y="${b.outY + 3}" text-anchor="middle" fill="${outActive ? '#ecfdf5' : '#64748b'}" font-size="11" font-family="monospace" font-weight="bold">~${b.sigOut.toUpperCase()}=${outActive ? 0 : 1}</text>`;
    }
    if (b.sigIn) {
      const col = inActive ? '#38bdf8' : '#334155';
      paths += `<line x1="${xBus}" y1="${b.inY}" x2="${xBlock}" y2="${b.inY}" stroke="${col}" stroke-width="${inActive ? 3.2 : 1.5}" class="${inActive ? 'ph-wire-flow' : ''}" />`;
      paths += `<rect x="${b.side === 'L' ? 255 : 465}" y="${b.inY - 11}" width="54" height="20" rx="5" fill="${inActive ? '#0c4a6e' : '#0f172a'}" stroke="${col}" />`;
      paths += `<text x="${b.side === 'L' ? 282 : 492}" y="${b.inY + 3}" text-anchor="middle" fill="${inActive ? '#e0f2fe' : '#64748b'}" font-size="11" font-family="monospace" font-weight="bold">~${b.sigIn.toUpperCase()}=${inActive ? 0 : 1}</text>`;
    }
    return paths;
  }).join('');

  const summaryText = contention
    ? `NGUY HIỂM BUS CONTENTION! ${writers.map(w => w.label).join(' & ')} cùng lái W-Bus (D0-D7) → Ngắn mạch 5V-GND! Chỉ được bật TỐI ĐA 1 tín hiệu ...O tại một thời điểm.`
    : hasWriter
      ? `${writers[0].label} đang đẩy 0x${phHex2(busVal)} (${phBin8(busVal)}) lên W-Bus → ${readers.length ? readers.map(r => r.label).join(', ') + ' nhận ở CLK↑.' : 'Chưa có thanh ghi nào bật ...I để nạp.'}`
      : 'W-Bus đang thả nổi (Hi-Z) vì mọi van xuất 74LS245 đều tắt (=1). Chọn Fetch T0 / T1 / Add hoặc bấm tín hiệu bên trên!';

  return `
    <div class="bg-[#090d16] border ${contention ? 'border-rose-500/70' : 'border-slate-800'} rounded-xl overflow-hidden">
      <div class="px-3.5 py-2.5 bg-slate-900/90 border-b border-slate-800 flex flex-wrap items-center justify-between gap-2">
        <div>
          <div class="text-xs font-bold text-white flex items-center gap-2">
            <span class="w-2 h-2 rounded-full ${contention ? 'bg-rose-500 animate-ping' : hasWriter ? 'bg-emerald-400' : 'bg-slate-500'}"></span>
            Sơ đồ W-Bus 8-bit Tương Tác (SAP-1 Custom)
          </div>
          <div class="text-[11px] text-slate-400 mt-0.5">Bấm kịch bản hoặc từng tín hiệu tích cực-LOW để soi luồng dữ liệu & phát hiện xung đột Bus</div>
        </div>
        <div class="flex flex-wrap gap-1.5">
          ${[
            ['idle', 'Idle (Hi-Z)'],
            ['fetch1', 'T0: Fetch (~CO+~MI)'],
            ['fetch2', 'T1: Nạp IR (~RO+~II)'],
            ['addexec', 'T4: Cộng (~EO+~AI+~FI)'],
            ['contention', 'Test Lỗi 2 Van (~RO+~EO)']
          ].map(([id, lbl]) => `
            <button type="button" onclick="phDiagApplyWBusPreset('${id}')"
              class="px-2 py-1 rounded-lg text-[11px] font-semibold border transition ${s.preset === id ? (id === 'contention' ? 'bg-rose-600 text-white border-rose-400' : 'bg-sky-600 text-white border-sky-400') : 'bg-slate-950 text-slate-300 border-slate-700 hover:border-slate-500'}">${lbl}</button>
          `).join('')}
        </div>
      </div>

      <div class="px-3 py-2 bg-slate-950/80 border-b border-slate-800/80 flex flex-wrap items-center gap-1.5">
        <span class="text-[11px] text-slate-400 mr-1">Bấm bật/tắt (0=Active):</span>
        ${sigBtns.map(([k, lbl, tone]) => {
          const on = !!s[k];
          const cls = on
            ? (tone === 'emerald' ? 'bg-emerald-600 text-white border-emerald-400 font-bold' : tone === 'amber' ? 'bg-amber-500 text-slate-950 border-amber-300 font-bold' : 'bg-sky-600 text-white border-sky-400 font-bold')
            : 'bg-slate-900 text-slate-400 border-slate-700 hover:text-white';
          return `<button type="button" onclick="phDiagToggleWBusSig('${k}')" class="px-2 py-0.5 rounded font-mono text-[11px] border transition ${cls}">${lbl}=${on ? 0 : 1}</button>`;
        }).join('')}
        <span class="ml-auto flex items-center gap-1 text-[11px]">
          <span class="text-slate-500">Soi IC:</span>
          ${['6264', '74LS245', '74LS173', '74LS161'].map(ic => `<button type="button" onclick="phJumpToIc('${ic}')" class="px-1.5 py-0.5 rounded bg-violet-500/15 hover:bg-violet-500/30 text-violet-300 border border-violet-500/30 font-mono">${ic}</button>`).join('')}
        </span>
      </div>

      <div class="p-2.5 overflow-x-auto">
        <svg viewBox="0 0 810 340" class="w-full min-w-[620px] max-w-[810px] h-auto mx-auto select-none" role="img" aria-label="Sơ đồ W-Bus 8-bit tương tác">
          <rect x="0" y="0" width="810" height="340" rx="10" fill="#090d16"/>
          <!-- Central 8-bit W-Bus -->
          <rect x="388" y="18" width="34" height="304" rx="8" fill="${contention ? '#450a0a' : hasWriter ? '#052e16' : '#0f172a'}" stroke="${busColor}" stroke-width="${contention || hasWriter ? 2.5 : 1.5}"/>
          <text x="405" y="138" text-anchor="middle" fill="${contention ? '#fca5a5' : hasWriter ? '#6ee7b7' : '#94a3b8'}" font-size="12" font-weight="bold" font-family="monospace" transform="rotate(-90 405 150)">W-BUS 8-BIT (D0–D7)</text>
          <rect x="360" y="294" width="90" height="24" rx="6" fill="#020617" stroke="${busColor}"/>
          <text x="405" y="310" text-anchor="middle" fill="${contention ? '#f87171' : hasWriter ? '#34d399' : '#94a3b8'}" font-size="12" font-family="monospace" font-weight="bold">${contention ? 'ERR! CLASH' : busVal !== null ? `0x${phHex2(busVal)}` : 'Hi-Z'}</text>

          ${renderWires}

          ${blocks.map(b => {
            const outOn = b.sigOut && s[b.sigOut];
            const inOn = b.sigIn && s[b.sigIn];
            const stroke = outOn ? (contention ? '#ef4444' : '#10b981') : inOn ? '#38bdf8' : '#334155';
            const fill = outOn ? (contention ? '#2a0b10' : '#082019') : inOn ? '#091b2e' : '#131b2b';
            return `
              <rect x="${b.x}" y="${b.y}" width="${b.w}" height="${b.h}" rx="8" fill="${fill}" stroke="${stroke}" stroke-width="${outOn || inOn ? 2.2 : 1.3}"/>
              <text x="${b.x + 12}" y="${b.y + 21}" fill="#f8fafc" font-size="12" font-weight="bold" font-family="sans-serif">${phSimEsc(b.title)}</text>
              <text x="${b.x + 12}" y="${b.y + 40}" fill="${outOn ? '#6ee7b7' : inOn ? '#7dd3fc' : '#94a3b8'}" font-size="12" font-family="monospace">${phSimEsc(b.sub)}</text>
            `;
          }).join('')}
        </svg>
      </div>

      <div class="px-3.5 py-2 border-t border-slate-800 bg-slate-900/80 text-xs flex flex-wrap items-center justify-between gap-2">
        <span class="${contention ? 'text-rose-300 font-semibold' : hasWriter ? 'text-emerald-300' : 'text-slate-300'}">${phSimEsc(summaryText)}</span>
        <span class="font-mono text-[11px] text-slate-400">Active Writers: ${writers.length}/1</span>
      </div>
    </div>
  `;
}

function phDiagSap1ModulesTab(tab) {
  phDiagState.sap1_modules.tab = tab;
  phRefreshDiagram('sap1_modules');
}

function phDiagSap1ModulesAction(action, arg) {
  const st = phDiagState.sap1_modules;
  if (action === 'ram_toggle') st.ram[arg] = st.ram[arg] ? 0 : 1;
  else if (action === 'ram_pulse') {
    const r = st.ram;
    if (r.progRun === 1 && r.ri === 0) {
      r.writeFlash = 'Bị chặn: Đang ở chế độ RUN nhưng ~RI = 1 (không bật ghi RAM). Hãy bật ~RI=0 hoặc chuyển sang PROG=0!';
      phRefreshDiagram('sap1_modules');
      return;
    }
    const activeAddr = r.progRun === 0 ? r.dipAddr : r.marAddr;
    const activeData = r.progRun === 0 ? r.dipData : r.busData;
    r.stored = activeData;
    r.writeFlash = `Đã ghi 0x${phHex2(activeData)} vào ô [${phBin4(activeAddr)}] theo chế độ ${r.progRun === 0 ? 'PROG (DIP)' : 'RUN (STA, ~RI=0)'}!`;
    if (r.progRun === 0) r.writeFlash += ' (Nút ghi ~WE đã tạo xung LOW 10ms).';
  } else if (action === 'alu_toggle') st.alu[arg] = st.alu[arg] ? 0 : 1;
  else if (action === 'alu_step_a') st.alu.a = (st.alu.a + arg + 16) & 0x0F;
  else if (action === 'alu_step_b') st.alu.b = (st.alu.b + arg + 16) & 0x0F;
  else if (action === 's195_toggle') {
    st.s195[arg] = st.s195[arg] ? 0 : 1;
    if (arg === 'clr' && st.s195.clr === 0) {
      st.s195.reg = 0;
      st.s195.lastNote = '~CLR = 0 → Xóa bất đồng bộ toàn bộ 8 bit Q0..Q7 về 0000 0000 ngay lập tức!';
    }
  } else if (action === 's195_clk') {
    const x = st.s195;
    x.clkCount += 1;
    if (x.clr === 0) {
      x.reg = 0;
      x.lastNote = 'Không dịch vì ~CLR = 0 đang giữ xóa!';
    } else if (x.shld === 0) {
      x.reg = 0xA6;
      x.lastNote = '~SH/LD = 0 → Nạp song song A0..A7 = 1010 0110 (0xA6) tại CLK↑!';
    } else {
      const bit0 = x.tiedJk ? x.sin : (x.sin ? 1 : (x.reg & 1));
      const carry3 = (x.reg >> 3) & 1;
      const chip1New = (((x.reg & 0x0F) << 1) | bit0) & 0x0F;
      const bridge = x.qdPin12 ? carry3 : (carry3 ^ 1);
      const chip2New = ((((x.reg >> 4) & 0x0F) << 1) | bridge) & 0x0F;
      x.reg = ((chip2New << 4) | chip1New) & 0xFF;
      x.lastNote = !x.qdPin12
        ? 'CẠM BẪY! Cắm nhầm chân 11 (~QD đảo) nên bit truyền sang IC #2 bị ĐẢO NGƯỢC!'
        : !x.tiedJk
          ? 'CẠM BẪY! Quên chập J = ~K → S_IN=0 bị kẹt ở mode Hold/Set sai!'
          : `CLK↑ #${x.clkCount}: Dịch Q0→Q7 (S_IN=${x.sin} → Q0, Pin12 QD=${carry3} → Q4=${bridge}).`;
    }
  }
  phRefreshDiagram('sap1_modules');
}

function phDiagSap1Modules() {
  const st = phDiagState.sap1_modules;
  const tabs = [
    ['ram', '1. RAM 6264 + 74LS257/157 + Xung ghi'],
    ['alu', '2. ALU 74LS138 + 3× 74LS245'],
    ['s195', '3. Cạm bẫy 74LS195 Shift Register']
  ];

  let body = '';
  if (st.tab === 'ram') {
    const r = st.ram;
    const isRun = r.progRun === 1;
    const muxAddr = isRun ? r.marAddr : r.dipAddr;
    const isTriState257 = !!r.use257;
    const weNote = !isRun ? 'Nhấn nút Write (Pin 27 LOW) để nạp DIP xuống SRAM 6264' : (r.ri ? '~RI=0 & !CLK → Tự động ghi W-Bus (lệnh STA)' : 'Đọc SRAM: Pin 20 (~CE1)=GND, Pin 26 (CE2)=+5V, Pin 22 (~OE)=!~RO');
    body = `
      <div class="px-3 py-2 bg-slate-950/80 border-b border-slate-800/80 flex flex-wrap gap-1.5 items-center">
        <button type="button" onclick="phDiagSap1ModulesAction('ram_toggle','progRun')" class="px-2.5 py-1 rounded-lg text-xs font-bold font-mono border ${isRun ? 'bg-emerald-600 text-white border-emerald-400' : 'bg-amber-500 text-slate-950 border-amber-300'}">Pin 1 A/~B: ${isRun ? 'RUN (1)' : 'PROG (0)'}</button>
        <button type="button" onclick="phDiagSap1ModulesAction('ram_toggle','ri')" class="px-2 py-1 rounded-lg text-xs font-mono border ${r.ri ? 'bg-sky-600 text-white border-sky-400' : 'bg-slate-900 text-slate-300 border-slate-700'}">~RI=${r.ri ? 0 : 1}</button>
        <button type="button" onclick="phDiagSap1ModulesAction('ram_toggle','ro')" class="px-2 py-1 rounded-lg text-xs font-mono border ${r.ro ? 'bg-emerald-600 text-white border-emerald-400' : 'bg-slate-900 text-slate-300 border-slate-700'}">~RO=${r.ro ? 0 : 1}</button>
        <button type="button" onclick="phDiagSap1ModulesAction('ram_toggle','use257')" class="px-2 py-1 rounded-lg text-xs font-mono border ${r.use257 ? 'bg-violet-600 text-white border-violet-400' : 'bg-slate-900 text-slate-300 border-slate-700'}">IC: ${r.use257 ? '74LS257 (Tri-State)' : '74LS157 (Always On)'}</button>
        <button type="button" onclick="phDiagSap1ModulesAction('ram_pulse')" class="px-2.5 py-1 rounded-lg text-xs font-bold bg-rose-600 hover:bg-rose-500 text-white border border-rose-400 ml-auto">⚡ Nhấn Xung Ghi (~WE)</button>
      </div>
      <div class="p-2.5 overflow-x-auto">
        <svg viewBox="0 0 780 250" class="w-full min-w-[560px] max-w-[780px] h-auto mx-auto select-none">
          <rect x="0" y="0" width="780" height="250" rx="10" fill="#090d16"/>
          <!-- Inputs DIP vs MAR -->
          <rect x="20" y="24" width="165" height="52" rx="8" fill="${!isRun ? '#2b1c07' : '#131b2b'}" stroke="${!isRun ? '#f59e0b' : '#334155'}" stroke-width="${!isRun ? 2 : 1.2}"/>
          <text x="102" y="45" text-anchor="middle" fill="#fcd34d" font-size="12" font-weight="bold">DIP Nạp Tay (PROG)</text>
          <text x="102" y="64" text-anchor="middle" fill="#e2e8f0" font-size="12" font-family="monospace">A=${phBin4(r.dipAddr)} • D=${phHex2(r.dipData)}h</text>

          <rect x="20" y="138" width="165" height="52" rx="8" fill="${isRun ? '#082019' : '#131b2b'}" stroke="${isRun ? '#10b981' : '#334155'}" stroke-width="${isRun ? 2 : 1.2}"/>
          <text x="102" y="159" text-anchor="middle" fill="#6ee7b7" font-size="12" font-weight="bold">MAR + W-Bus (RUN)</text>
          <text x="102" y="178" text-anchor="middle" fill="#e2e8f0" font-size="12" font-family="monospace">A=${phBin4(r.marAddr)} • D=${phHex2(r.busData)}h</text>

          <!-- MUX 2->1 switch blade -->
          <line x1="185" y1="50" x2="292" y2="76" stroke="${!isRun ? '#f59e0b' : '#334155'}" stroke-width="${!isRun ? 3 : 1.5}" class="${!isRun ? 'ph-wire-flow' : ''}"/>
          <line x1="185" y1="164" x2="292" y2="138" stroke="${isRun ? '#10b981' : '#334155'}" stroke-width="${isRun ? 3 : 1.5}" class="${isRun ? 'ph-wire-flow' : ''}"/>
          <rect x="275" y="40" width="135" height="132" rx="10" fill="#131b2b" stroke="#64748b" stroke-width="1.8"/>
          <text x="342" y="60" text-anchor="middle" fill="#f8fafc" font-size="12" font-weight="bold">${r.use257 ? '74LS257 MUX' : '74LS157 MUX'}</text>
          <text x="292" y="80" fill="#cbd5e1" font-size="11" font-family="monospace">A</text>
          <text x="292" y="142" fill="#cbd5e1" font-size="11" font-family="monospace">B</text>
          <text x="382" y="112" fill="#cbd5e1" font-size="11" font-family="monospace">Y</text>
          <circle cx="312" cy="76" r="4" fill="${!isRun ? '#f59e0b' : '#475569'}"/>
          <circle cx="312" cy="138" r="4" fill="${isRun ? '#10b981' : '#475569'}"/>
          <circle cx="372" cy="108" r="4" fill="${isRun ? '#10b981' : '#f59e0b'}"/>
          <line x1="312" y1="${isRun ? 138 : 76}" x2="372" y2="108" stroke="${isRun ? '#10b981' : '#f59e0b'}" stroke-width="3.5" stroke-linecap="round"/>
          <text x="342" y="160" text-anchor="middle" fill="#94a3b8" font-size="11" font-family="monospace">S=${r.progRun} • ~OE(15)=GND</text>

          <!-- Output wire to SRAM 6264 -->
          <line x1="410" y1="108" x2="500" y2="108" stroke="${isRun ? '#10b981' : '#f59e0b'}" stroke-width="3" class="ph-wire-flow"/>
          <rect x="500" y="34" width="252" height="176" rx="10" fill="#131b2b" stroke="#38bdf8" stroke-width="1.8"/>
          <text x="626" y="58" text-anchor="middle" fill="#7dd3fc" font-size="13" font-weight="bold">SRAM 6264 (8Kx8 DIP-28)</text>
          <text x="518" y="86" fill="#cbd5e1" font-size="12" font-family="monospace">A0..A3 = ${phBin4(muxAddr)} | A4..A12=GND</text>
          <text x="518" y="108" fill="#cbd5e1" font-size="12" font-family="monospace">Pin 20 ~CE1=GND | Pin 26 CE2=+5V!</text>
          <text x="518" y="130" fill="${r.ro ? '#6ee7b7' : '#94a3b8'}" font-size="12" font-family="monospace">Pin 22 ~OE = ${r.ro ? '0 (Xuất Bus)' : '1 (Hi-Z)'}</text>
          <text x="518" y="152" fill="#f8fafc" font-size="12" font-family="monospace">Ô đang giữ = 0x${phHex2(r.stored)}</text>
          <text x="518" y="182" fill="#fbbf24" font-size="11" font-family="monospace">${isTriState257 ? '74LS257 Tri-State an toàn khi nối chung Bus I/O!' : 'Cảnh báo: 74LS157 không có Hi-Z để nhả Bus!'}</text>
        </svg>
      </div>
      <div class="px-3.5 py-2 border-t border-slate-800 bg-slate-900/80 text-xs text-sky-300">
        ${phSimEsc(r.writeFlash || weNote)}
      </div>
    `;
  } else if (st.tab === 'alu') {
    const a = st.alu;
    const op = (a.op1 << 1) | a.op0;
    const sumVal = a.su ? ((a.a - a.b) & 0xFF) : ((a.a + a.b) & 0xFF);
    const logicFuncs = [a.a & a.b, a.a | a.b, a.a ^ a.b, (~a.a) & 0x0F];
    const logicNames = ['AND', 'OR', 'XOR', 'NOT A'];
    const shiftVal = a.shld ? ((a.a >> 1) & 0x0F) : a.a;
    const outVal = op === 0 ? sumVal : op === 1 ? logicFuncs[a.s1 * 2 + a.s0] : op === 2 ? shiftVal : null;
    body = `
      <div class="px-3 py-2 bg-slate-950/80 border-b border-slate-800/80 flex flex-wrap gap-1.5 items-center">
        ${['op1', 'op0', 'su', 's1', 's0', 'shld'].map(k => `
          <button type="button" onclick="phDiagSap1ModulesAction('alu_toggle','${k}')" class="px-2 py-0.5 rounded font-mono text-[11px] border ${a[k] ? 'bg-violet-600 text-white border-violet-400 font-bold' : 'bg-slate-900 text-slate-300 border-slate-700'}">${k.toUpperCase()}=${a[k]}</button>
        `).join('')}
        <span class="text-xs font-mono text-sky-300 ml-auto flex items-center gap-1">
          A=${a.a} <button type="button" onclick="phDiagSap1ModulesAction('alu_step_a',-1)" class="px-1.5 rounded bg-slate-800">-1</button><button type="button" onclick="phDiagSap1ModulesAction('alu_step_a',1)" class="px-1.5 rounded bg-slate-800">+1</button>
          | B=${a.b} <button type="button" onclick="phDiagSap1ModulesAction('alu_step_b',-1)" class="px-1.5 rounded bg-slate-800">-1</button><button type="button" onclick="phDiagSap1ModulesAction('alu_step_b',1)" class="px-1.5 rounded bg-slate-800">+1</button>
        </span>
      </div>
      <div class="p-2.5 overflow-x-auto">
        <svg viewBox="0 0 780 230" class="w-full min-w-[540px] max-w-[780px] h-auto mx-auto select-none">
          <rect x="0" y="0" width="780" height="230" rx="10" fill="#090d16"/>
          <!-- 74LS138 Decoder -->
          <rect x="20" y="34" width="175" height="162" rx="10" fill="#131b2b" stroke="#a855f7" stroke-width="1.8"/>
          <text x="107" y="58" text-anchor="middle" fill="#e9d5ff" font-size="13" font-weight="bold">74LS138 Decoder</text>
          <text x="107" y="78" text-anchor="middle" fill="#cbd5e1" font-size="12" font-family="monospace">B=OP1(${a.op1}) A=OP0(${a.op0})</text>
          ${[0, 1, 2, 3].map(yIdx => {
            const act = op === yIdx;
            const yy = 104 + yIdx * 24;
            return `
              <rect x="135" y="${yy - 13}" width="52" height="19" rx="4" fill="${act ? '#064e3b' : '#0f172a'}" stroke="${act ? '#10b981' : '#334155'}"/>
              <text x="161" y="${yy}" text-anchor="middle" fill="${act ? '#6ee7b7' : '#64748b'}" font-size="11" font-family="monospace" font-weight="bold">~Y${yIdx}=${act ? 0 : 1}</text>
              ${yIdx < 3 ? `<line x1="195" y1="${yy - 4}" x2="295" y2="${48 + yIdx * 62}" stroke="${act ? '#10b981' : '#334155'}" stroke-width="${act ? 2.8 : 1.3}" class="${act ? 'ph-wire-flow' : ''}"/>` : ''}
            `;
          }).join('')}
          <!-- 3 Branches -->
          ${[
            { idx: 0, y: 24, name: `Nhánh 1: ADD/SUB (74LS283+86)`, val: `${a.a} ${a.su ? '-' : '+'} ${a.b} = ${sumVal}` },
            { idx: 1, y: 86, name: `Nhánh 2: LOGIC (${logicNames[a.s1 * 2 + a.s0]})`, val: `KQ = 0x${phHex2(logicFuncs[a.s1 * 2 + a.s0])}` },
            { idx: 2, y: 148, name: `Nhánh 3: SHIFT (2× 74LS195)`, val: a.shld ? `Shift → ${phBin4(shiftVal)}` : `Load A = ${phBin4(shiftVal)}` }
          ].map(br => {
            const act = op === br.idx;
            return `
              <rect x="295" y="${br.y}" width="290" height="48" rx="8" fill="${act ? '#082019' : '#131b2b'}" stroke="${act ? '#10b981' : '#334155'}" stroke-width="${act ? 2 : 1.2}"/>
              <text x="309" y="${br.y + 20}" fill="${act ? '#ecfdf5' : '#94a3b8'}" font-size="12" font-weight="bold">${br.name}</text>
              <text x="309" y="${br.y + 39}" fill="${act ? '#34d399' : '#64748b'}" font-size="12" font-family="monospace">${br.val} → 74LS245 (~OE=${act ? 0 : 1})</text>
              <line x1="585" y1="${br.y + 24}" x2="640" y2="110" stroke="${act ? '#10b981' : '#334155'}" stroke-width="${act ? 3 : 1.3}"/>
            `;
          }).join('')}
          <rect x="640" y="76" width="120" height="68" rx="10" fill="#131b2b" stroke="${outVal !== null ? '#10b981' : '#475569'}" stroke-width="2"/>
          <text x="700" y="102" text-anchor="middle" fill="#cbd5e1" font-size="12" font-weight="bold">ALU_OUT</text>
          <text x="700" y="126" text-anchor="middle" fill="${outVal !== null ? '#34d399' : '#94a3b8'}" font-size="13" font-family="monospace" font-weight="bold">${outVal !== null ? `${outVal} (0x${phHex2(outVal)})` : 'Hi-Z'}</text>
        </svg>
      </div>
      <div class="px-3.5 py-2 border-t border-slate-800 bg-slate-900/80 text-xs text-slate-300">
        Chỉ duy nhất 1 trong 3 cổng ~Y0..~Y2 của 74LS138 xuống mức 0 tại một thời điểm, đảm bảo 3 chip 74LS245 không bao giờ tranh chấp ngõ ALU_OUT.
      </div>
    `;
  } else {
    const x = st.s195;
    const bits = [];
    for (let i = 0; i < 8; i++) bits.push((x.reg >> i) & 1);
    body = `
      <div class="px-3 py-2 bg-slate-950/80 border-b border-slate-800/80 flex flex-wrap gap-1.5 items-center">
        <button type="button" onclick="phDiagSap1ModulesAction('s195_toggle','shld')" class="px-2 py-1 rounded font-mono text-xs border ${x.shld ? 'bg-sky-600 text-white border-sky-400' : 'bg-amber-500 text-slate-950 border-amber-300 font-bold'}">~SH/LD(Pin9)=${x.shld} (${x.shld ? 'SHIFT' : 'LOAD'})</button>
        <button type="button" onclick="phDiagSap1ModulesAction('s195_toggle','sin')" class="px-2 py-1 rounded font-mono text-xs border ${x.sin ? 'bg-emerald-600 text-white border-emerald-400' : 'bg-slate-900 text-slate-300 border-slate-700'}">S_IN=${x.sin}</button>
        <button type="button" onclick="phDiagSap1ModulesAction('s195_toggle','clr')" class="px-2 py-1 rounded font-mono text-xs border ${x.clr ? 'bg-slate-900 text-slate-200 border-slate-700' : 'bg-rose-600 text-white border-rose-400'}">~CLR(Pin1)=${x.clr}</button>
        <button type="button" onclick="phDiagSap1ModulesAction('s195_toggle','tiedJk')" class="px-2 py-1 rounded font-mono text-xs border ${x.tiedJk ? 'bg-emerald-950 text-emerald-300 border-emerald-500/50' : 'bg-rose-950 text-rose-300 border-rose-500'}">${x.tiedJk ? '✓ Chập J=~K' : '✗ Hở ~K!'}</button>
        <button type="button" onclick="phDiagSap1ModulesAction('s195_toggle','qdPin12')" class="px-2 py-1 rounded font-mono text-xs border ${x.qdPin12 ? 'bg-emerald-950 text-emerald-300 border-emerald-500/50' : 'bg-rose-950 text-rose-300 border-rose-500'}">${x.qdPin12 ? '✓ Nối QD (Pin12)' : '✗ Nhầm ~QD (Pin11)!'}</button>
        <button type="button" onclick="phDiagSap1ModulesAction('s195_clk')" class="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs ml-auto">⚡ Xung CLK ↑</button>
      </div>
      <div class="p-2.5 overflow-x-auto">
        <svg viewBox="0 0 780 190" class="w-full min-w-[540px] max-w-[780px] h-auto mx-auto select-none">
          <rect x="0" y="0" width="780" height="190" rx="10" fill="#090d16"/>
          <rect x="30" y="28" width="320" height="118" rx="10" fill="#131b2b" stroke="${x.tiedJk ? '#38bdf8' : '#ef4444'}" stroke-width="1.8"/>
          <text x="190" y="50" text-anchor="middle" fill="#7dd3fc" font-size="12" font-weight="bold">74LS195 #1 (Q0–Q3) • J(2)=~K(3)</text>
          <rect x="430" y="28" width="320" height="118" rx="10" fill="#131b2b" stroke="${x.qdPin12 ? '#38bdf8' : '#ef4444'}" stroke-width="1.8"/>
          <text x="590" y="50" text-anchor="middle" fill="#7dd3fc" font-size="12" font-weight="bold">74LS195 #2 (Q4–Q7)</text>
          <!-- Cascade Pin 12 bridge -->
          <line x1="350" y1="95" x2="430" y2="95" stroke="${x.qdPin12 ? '#10b981' : '#ef4444'}" stroke-width="3" class="ph-wire-flow"/>
          <text x="390" y="86" text-anchor="middle" fill="${x.qdPin12 ? '#6ee7b7' : '#fca5a5'}" font-size="11" font-family="monospace">${x.qdPin12 ? 'Pin12 QD' : 'ERR ~QD'}</text>
          ${bits.map((b, i) => {
            const xBox = i < 4 ? (55 + i * 70) : (455 + (i - 4) * 70);
            return `
              <rect x="${xBox}" y="72" width="54" height="54" rx="8" fill="${b ? '#064e3b' : '#0f172a'}" stroke="${b ? '#10b981' : '#475569'}" stroke-width="2"/>
              <text x="${xBox + 27}" y="98" text-anchor="middle" fill="${b ? '#ecfdf5' : '#94a3b8'}" font-size="16" font-weight="bold" font-family="monospace">${b}</text>
              <text x="${xBox + 27}" y="118" text-anchor="middle" fill="#94a3b8" font-size="11" font-family="monospace">Q${i}</text>
            `;
          }).join('')}
        </svg>
      </div>
      <div class="px-3.5 py-2 border-t border-slate-800 bg-slate-900/80 text-xs ${(!x.qdPin12 || !x.tiedJk) ? 'text-rose-300 font-semibold' : 'text-emerald-300'}">
        ${phSimEsc(x.lastNote)} (Giá trị hiện tại: ${phBin8(x.reg)} = 0x${phHex2(x.reg)})
      </div>
    `;
  }

  return `
    <div class="bg-[#090d16] border border-slate-800 rounded-xl overflow-hidden">
      <div class="px-3.5 py-2.5 bg-slate-900/90 border-b border-slate-800 flex flex-wrap items-center justify-between gap-2">
        <span class="text-xs font-bold text-white">Mô phỏng Sơ đồ Đấu nối 3 Nhánh Cốt Lõi (SAP-1 Modules)</span>
        <div class="flex flex-wrap gap-1.5">
          ${tabs.map(([id, lbl]) => `
            <button type="button" onclick="phDiagSap1ModulesTab('${id}')"
              class="px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition ${st.tab === id ? 'bg-sky-600 text-white border-sky-400' : 'bg-slate-950 text-slate-300 border-slate-700 hover:border-slate-500'}">${lbl}</button>
          `).join('')}
        </div>
      </div>
      ${body}
    </div>
  `;
}

// ---------- Analog Patchbay Interactive Diagram ----------
function phDiagAnalogPatchAction(key, val) {
  const s = phDiagState.analog_patchbay;
  if (key === 'preset') { s.preset = val; s.activeBoard = val === 'chua' ? 'BB7' : val === 'lorenz' ? 'BB6' : val === 'psu' ? 'BB1' : 'BB3'; }
  else if (key === 'board') s.activeBoard = val;
  else s[key] = !s[key];
  phRefreshDiagram('analog_patchbay');
}

function phDiagAnalogPatchbay() {
  const s = phDiagState.analog_patchbay;
  const presets = [
    ['rlc', 'Dao động Sin (RLC)'],
    ['chua', 'Chua Double Scroll'],
    ['lorenz', 'Lorenz 3D (2× AD633)'],
    ['bounce', 'Bouncing Ball (LM311)'],
    ['psu', 'Kiểm tra Điểm Sao & Tụ']
  ];
  const boards = [
    { id: 'BB1', x: 24, y: 24, name: 'BB1: Nguồn Sao ±12V', sub: s.bulkCaps ? '100µF + 100nF OK' : 'THIẾU TỤ LỌC!', warn: !s.bulkCaps || !s.railsOk },
    { id: 'BB2', x: 214, y: 24, name: 'BB2: POT & V_IC ±5V', sub: '3× Pot 10kΩ + ±5V' },
    { id: 'BB3', x: 404, y: 24, name: 'BB3: INT 1–3 + DG412', sub: '100nF Film + TL074' },
    { id: 'BB4', x: 594, y: 24, name: 'BB4: INT 4–6 + DG412', sub: 'Bậc 3 / Ghép đôi' },
    { id: 'BB5', x: 24, y: 148, name: 'BB5: SUM & INV', sub: 'Σ trọng số 10k/100k' },
    { id: 'BB6', x: 214, y: 148, name: 'BB6: 2× AD633JN', sub: s.adTrim ? 'Nhân (XY)/10 + Z' : 'Cần cân Offset!' },
    { id: 'BB7', x: 404, y: 148, name: 'BB7: LM311 + DG413', sub: 'Pull-up 4.7kΩ + Diode' },
    { id: 'BB8', x: 594, y: 148, name: 'BB8: ZOYI ZT-703S', sub: 'CH1 (X) • CH2 (Y/Z)' }
  ];

  const routeMap = {
    rlc: [['BB2', 'BB3', '#f59e0b'], ['BB3', 'BB5', '#10b981'], ['BB5', 'BB3', '#38bdf8'], ['BB3', 'BB8', '#10b981']],
    chua: [['BB3', 'BB7', '#a855f7'], ['BB7', 'BB5', '#f43f5e'], ['BB5', 'BB3', '#10b981'], ['BB3', 'BB8', '#10b981']],
    lorenz: [['BB3', 'BB6', '#38bdf8'], ['BB6', 'BB5', '#10b981'], ['BB5', 'BB3', '#f59e0b'], ['BB3', 'BB8', '#10b981']],
    bounce: [['BB3', 'BB7', '#f43f5e'], ['BB7', 'BB4', '#38bdf8'], ['BB4', 'BB8', '#10b981']],
    psu: [['BB1', 'BB3', '#ef4444'], ['BB1', 'BB5', '#ef4444'], ['BB1', 'BB6', '#ef4444'], ['BB1', 'BB7', '#ef4444']]
  };

  const centerOf = (id) => {
    const b = boards.find(x => x.id === id);
    return b ? { x: b.x + 86, y: b.y + 42 } : { x: 0, y: 0 };
  };
  const wires = (routeMap[s.preset] || []).map(([from, to, col]) => {
    const p1 = centerOf(from), p2 = centerOf(to);
    return `<line x1="${p1.x}" y1="${p1.y}" x2="${p2.x}" y2="${p2.y}" stroke="${s.bulkCaps && s.railsOk ? col : '#ef4444'}" stroke-width="2.6" class="ph-wire-flow" stroke-opacity="0.85"/>`;
  }).join('');

  const healthWarn = !s.bulkCaps || !s.railsOk;
  return `
    <div class="bg-[#090d16] border ${healthWarn ? 'border-rose-500/70' : 'border-slate-800'} rounded-xl overflow-hidden">
      <div class="px-3.5 py-2.5 bg-slate-900/90 border-b border-slate-800 flex flex-wrap items-center justify-between gap-2">
        <div class="flex items-center gap-2 flex-wrap">
          <span class="text-xs font-bold text-white">Patchbay 8 Breadboard & Nguồn Sao (±12V) Tương tác</span>
          ${['TL074', 'DG412DJ', 'AD633JN', 'LM311'].map(ic => `<button type="button" onclick="phJumpToIc('${ic}')" class="px-1.5 py-0.5 rounded bg-violet-500/15 hover:bg-violet-500/30 text-violet-300 border border-violet-500/30 font-mono text-[10px]">Soi ${ic}</button>`).join('')}
        </div>
        <div class="flex flex-wrap gap-1.5">
          ${presets.map(([id, lbl]) => `
            <button type="button" onclick="phDiagAnalogPatchAction('preset','${id}')" class="px-2 py-1 rounded-lg text-[11px] font-semibold border ${s.preset === id ? 'bg-violet-600 text-white border-violet-400' : 'bg-slate-950 text-slate-300 border-slate-700'}">${lbl}</button>
          `).join('')}
        </div>
      </div>
      <div class="px-3 py-2 bg-slate-950/80 border-b border-slate-800/80 flex flex-wrap gap-2 text-xs">
        <button type="button" onclick="phDiagAnalogPatchAction('bulkCaps')" class="px-2.5 py-1 rounded-lg border ${s.bulkCaps ? 'bg-emerald-950 text-emerald-300 border-emerald-500/50' : 'bg-rose-950 text-rose-300 border-rose-500'}">${s.bulkCaps ? '✓ Tụ Bypass 100nF/100µF' : '✗ Rút tụ Bypass!'}</button>
        <button type="button" onclick="phDiagAnalogPatchAction('railsOk')" class="px-2.5 py-1 rounded-lg border ${s.railsOk ? 'bg-emerald-950 text-emerald-300 border-emerald-500/50' : 'bg-rose-950 text-rose-300 border-rose-500'}">${s.railsOk ? '✓ Đúng cực ±12V' : '✗ Đảo cực Pin 4/11 TL074!'}</button>
        <span class="text-[11px] text-slate-400 self-center ml-auto">Đang chọn: <b class="text-white">${s.activeBoard}</b></span>
      </div>
      <div class="p-2.5 overflow-x-auto">
        <svg viewBox="0 0 790 250" class="w-full min-w-[580px] max-w-[790px] h-auto mx-auto select-none">
          <rect x="0" y="0" width="790" height="250" rx="10" fill="#090d16"/>
          ${wires}
          ${boards.map(b => {
            const act = s.activeBoard === b.id;
            const stroke = b.warn ? '#ef4444' : act ? '#38bdf8' : '#334155';
            return `
              <g class="cursor-pointer" onclick="phDiagAnalogPatchAction('board','${b.id}')">
                <rect x="${b.x}" y="${b.y}" width="172" height="84" rx="10" fill="${b.warn ? '#2a0b10' : act ? '#0c1c30' : '#131b2b'}" stroke="${stroke}" stroke-width="${act || b.warn ? 2.2 : 1.4}"/>
                <text x="${b.x + 10}" y="${b.y + 30}" fill="#f8fafc" font-size="12" font-weight="bold">${phSimEsc(b.name)}</text>
                <text x="${b.x + 10}" y="${b.y + 54}" fill="${b.warn ? '#fca5a5' : '#94a3b8'}" font-size="11" font-family="monospace">${phSimEsc(b.sub)}</text>
              </g>
            `;
          }).join('')}
        </svg>
      </div>
      <div class="px-3.5 py-2 border-t border-slate-800 bg-slate-900/80 text-xs ${healthWarn ? 'text-rose-300 font-semibold' : 'text-slate-300'}">
        ${!s.railsOk ? 'NGUY HIỂM! Ngược nguồn Pin 4 (+12V) & Pin 11 (-12V) trên TL074 sẽ làm nóng chảy chip trong 3 giây!' : !s.bulkCaps ? 'Thiếu tụ lọc Ceramic 100nF sát chân Op-Amp sẽ gây tự kích (oscillation) tần số cao trên Oscilloscope!' : 'Mạch nguồn hình sao ổn định: tất cả dây mass GND hội tụ về 1 điểm tại BB1 để không tạo Ground Loop.'}
      </div>
    </div>
  `;
}

// ---------- Analog Core Modules Interactive Diagram ----------
function phDiagAnalogModTab(tab) {
  phDiagState.analog_modules.tab = tab;
  phRefreshDiagram('analog_modules');
}

function phDiagEvalLm311(l) {
  const h = l.hysteresis ? 0.45 : 0.0;
  if (l.vin > l.vref + h) l.outHigh = true;
  else if (l.vin < l.vref - h) l.outHigh = false;
}

function phDiagAnalogModSvgHtml(s) {
  if (s.tab === 'int') {
    const x = s.int;
    const swOp = x.mode === 'OP';
    const swIc = x.mode === 'IC';
    const sat = Math.abs(x.vout) >= 11.8;
    return `
      <div class="p-2.5 overflow-x-auto">
        <svg viewBox="0 0 780 215" class="w-full min-w-[540px] max-w-[780px] h-auto mx-auto select-none">
          <rect x="0" y="0" width="780" height="215" rx="10" fill="#090d16"/>
          <text x="32" y="122" fill="#7dd3fc" font-size="13" font-family="monospace">Vin=${x.vin.toFixed(1)}V</text>
          <rect x="118" y="102" width="68" height="28" rx="4" fill="#131b2b" stroke="#64748b"/>
          <text x="152" y="120" text-anchor="middle" fill="#cbd5e1" font-size="12" font-family="monospace">10kΩ</text>
          <line x1="186" y1="116" x2="275" y2="116" stroke="${swOp ? '#10b981' : '#334155'}" stroke-width="${swOp ? 3 : 1.5}" class="${swOp ? 'ph-wire-flow' : ''}"/>
          <rect x="210" y="88" width="54" height="22" rx="4" fill="${swOp ? '#064e3b' : '#0f172a'}" stroke="${swOp ? '#10b981' : '#475569'}"/>
          <text x="237" y="103" text-anchor="middle" fill="${swOp ? '#6ee7b7' : '#94a3b8'}" font-size="11" font-family="monospace">SW_OP:${swOp ? 'ON' : 'OFF'}</text>
          <circle cx="290" cy="116" r="4.5" fill="#38bdf8"/>
          <text x="290" y="152" text-anchor="middle" fill="#94a3b8" font-size="11" font-family="monospace">Virtual GND</text>
          <line x1="290" y1="116" x2="290" y2="48" stroke="#38bdf8" stroke-width="2"/>
          <line x1="290" y1="48" x2="540" y2="48" stroke="#38bdf8" stroke-width="2"/>
          <rect x="378" y="34" width="84" height="28" rx="5" fill="#131b2b" stroke="#38bdf8"/>
          <text x="420" y="52" text-anchor="middle" fill="#7dd3fc" font-size="12" font-family="monospace">C=${x.cap}</text>
          <line x1="540" y1="48" x2="540" y2="122" stroke="#38bdf8" stroke-width="2"/>
          <rect x="366" y="74" width="108" height="24" rx="5" fill="${swIc ? '#451a03' : '#0f172a'}" stroke="${swIc ? '#f59e0b' : '#475569'}"/>
          <text x="420" y="90" text-anchor="middle" fill="${swIc ? '#fcd34d' : '#94a3b8'}" font-size="11" font-family="monospace">SW_IC:${swIc ? `NẠP ${x.vic}V` : 'NGẮT'}</text>
          <polygon points="345,102 345,172 475,137" fill="#131b2b" stroke="#64748b" stroke-width="2"/>
          <text x="365" y="126" fill="#f8fafc" font-size="14" font-weight="bold">−</text>
          <text x="365" y="156" fill="#f8fafc" font-size="14" font-weight="bold">+</text>
          <line x1="290" y1="116" x2="345" y2="116" stroke="#38bdf8" stroke-width="2"/>
          <line x1="345" y1="152" x2="318" y2="152" stroke="#64748b" stroke-width="2"/>
          <text x="292" y="176" fill="#94a3b8" font-size="11" font-family="monospace">GND</text>
          <line x1="475" y1="137" x2="580" y2="137" stroke="${sat ? '#ef4444' : '#10b981'}" stroke-width="3" class="${swOp ? 'ph-wire-flow' : ''}"/>
          <rect x="580" y="106" width="170" height="62" rx="10" fill="${sat ? '#450a0a' : '#082019'}" stroke="${sat ? '#ef4444' : '#10b981'}" stroke-width="2"/>
          <text x="665" y="131" text-anchor="middle" fill="#cbd5e1" font-size="12">V_out (${x.mode})</text>
          <text x="665" y="154" text-anchor="middle" fill="${sat ? '#fca5a5' : '#34d399'}" font-size="16" font-weight="bold" font-family="monospace">${x.vout >= 0 ? '+' : ''}${x.vout.toFixed(2)} V</text>
        </svg>
      </div>
      <div class="px-3.5 py-2 border-t border-slate-800 bg-slate-900/80 text-xs ${sat ? 'text-rose-300 font-semibold' : 'text-slate-300'}">
        ${sat ? '⚠️ Chạm ngưỡng bão hòa ±12.5V! Phải giảm độ lợi hoặc chuyển về IC!' : x.mode === 'HOLD' ? 'Chế độ HOLD: cả SW_OP và SW_IC đều hở → tụ C giữ nguyên điện áp vô hạn (chỉ trôi rất chậm).' : `t = ${x.tMs.toFixed(1)} ms | Tích phân đảo dấu: dV_out/dt = -V_in / (10kΩ × ${x.cap}).`}
      </div>
    `;
  }
  if (s.tab === 'lm311') {
    const l = s.lm311;
    const outPin7 = !l.pin1Gnd ? 'ERR (-12V)' : !l.pullup ? 'FLOATING!' : (l.outHigh ? '+5.0 V (HIGH)' : '0.0 V (LOW)');
    const muxV = l.outHigh ? l.chA : l.chB;
    const trap = !l.pullup || !l.pin1Gnd;
    return `
      <div class="p-2.5 overflow-x-auto">
        <svg viewBox="0 0 780 190" class="w-full min-w-[540px] max-w-[780px] h-auto mx-auto select-none">
          <rect x="0" y="0" width="780" height="190" rx="10" fill="#090d16"/>
          <rect x="30" y="34" width="210" height="118" rx="10" fill="#131b2b" stroke="${trap ? '#ef4444' : '#a855f7'}" stroke-width="2"/>
          <text x="135" y="58" text-anchor="middle" fill="#e9d5ff" font-size="13" font-weight="bold">LM311 Comparator</text>
          <text x="45" y="88" fill="#7dd3fc" font-size="12" font-family="monospace">+ V_in = ${l.vin.toFixed(1)}V</text>
          <text x="45" y="110" fill="#fcd34d" font-size="12" font-family="monospace">- V_ref = ${l.vref.toFixed(1)}V</text>
          <text x="45" y="136" fill="${l.pin1Gnd ? '#6ee7b7' : '#fca5a5'}" font-size="11" font-family="monospace">Pin 1 GND_Out = ${l.pin1Gnd ? '0V' : '-12V!'}</text>
          <line x1="240" y1="92" x2="430" y2="92" stroke="${trap ? '#ef4444' : l.outHigh ? '#10b981' : '#f59e0b'}" stroke-width="3" class="${!trap ? 'ph-wire-flow' : ''}"/>
          <rect x="278" y="64" width="115" height="22" rx="4" fill="#020617" stroke="${trap ? '#ef4444' : '#475569'}"/>
          <text x="335" y="79" text-anchor="middle" fill="${trap ? '#fca5a5' : '#f8fafc'}" font-size="11" font-family="monospace">${outPin7}</text>
          <rect x="430" y="34" width="205" height="118" rx="10" fill="#131b2b" stroke="#38bdf8" stroke-width="1.8"/>
          <text x="532" y="58" text-anchor="middle" fill="#7dd3fc" font-size="13" font-weight="bold">DG413DJ SPDT MUX</text>
          <text x="452" y="84" fill="${l.outHigh ? '#6ee7b7' : '#64748b'}" font-size="12" font-family="monospace">Ch A (+5V)</text>
          <text x="452" y="128" fill="${!l.outHigh ? '#fbbf24' : '#64748b'}" font-size="12" font-family="monospace">Ch B (-5V)</text>
          <line x1="538" y1="${l.outHigh ? 80 : 124}" x2="600" y2="102" stroke="#10b981" stroke-width="3.5" stroke-linecap="round"/>
          <line x1="635" y1="102" x2="682" y2="102" stroke="#10b981" stroke-width="3"/>
          <rect x="682" y="72" width="76" height="60" rx="8" fill="#082019" stroke="#10b981"/>
          <text x="720" y="96" text-anchor="middle" fill="#cbd5e1" font-size="11">MUX_OUT</text>
          <text x="720" y="118" text-anchor="middle" fill="#34d399" font-size="14" font-weight="bold" font-family="monospace">${trap ? 'ERR' : `${muxV >= 0 ? '+' : ''}${muxV}V`}</text>
        </svg>
      </div>
      <div class="px-3.5 py-2 border-t border-slate-800 bg-slate-900/80 text-xs ${trap ? 'text-rose-300 font-semibold' : 'text-slate-300'}">
        ${!l.pullup ? 'CẠM BẪY: LM311 là ngõ ra Open-Collector! Không gắn điện trở kéo lên 4.7kΩ lên +5V thì chân 7 sẽ lơ lửng không kích nổi DG413DJ.' : !l.pin1Gnd ? 'CẠM BẪY: Pin 1 của LM311 phải nối GND (0V) để xuất logic 0V/+5V chuẩn CMOS, không nối xuống -12V!' : `So sánh thành công → MUX xuất ${muxV}V (Hysteresis giúp không bị nhiễu chuyển mạch quanh ngưỡng V_ref=${l.vref.toFixed(1)}V).`}
      </div>
    `;
  }
  const d = s.ad633;
  const isDiv = d.mode === 'div';
  const divUnsafe = isDiv && d.x > -0.25;
  const rawW = isDiv ? (divUnsafe ? 12.5 : (-10 * d.z) / d.x) : ((d.x * d.y) / 10.0 + d.z);
  const w = Math.max(-12.5, Math.min(12.5, rawW));
  const sat = Math.abs(rawW) >= 12.0;
  return `
    <div class="p-2.5 overflow-x-auto">
      <svg viewBox="0 0 780 185" class="w-full min-w-[540px] max-w-[780px] h-auto mx-auto select-none">
        <rect x="0" y="0" width="780" height="185" rx="10" fill="#090d16"/>
        <rect x="240" y="28" width="260" height="128" rx="12" fill="#131b2b" stroke="${divUnsafe || sat ? '#ef4444' : '#10b981'}" stroke-width="2"/>
        <text x="370" y="56" text-anchor="middle" fill="#f8fafc" font-size="14" font-weight="bold">AD633JN (8-Pin DIP)</text>
        <text x="370" y="82" text-anchor="middle" fill="#94a3b8" font-size="12" font-family="monospace">${isDiv ? 'OpAmp + AD633 Hồi tiếp âm' : 'W = (X1-X2)(Y1-Y2)/10V + Z'}</text>
        <text x="370" y="106" text-anchor="middle" fill="#cbd5e1" font-size="12" font-family="monospace">SF = 10.0 V chuẩn nội</text>
        <text x="370" y="132" text-anchor="middle" fill="#64748b" font-size="11" font-family="monospace">X2 = Y2 = GND (nối đất nếu single-ended)</text>
        <text x="40" y="60" fill="#7dd3fc" font-size="13" font-family="monospace">X1 = ${d.x.toFixed(1)}V</text>
        <text x="40" y="96" fill="#6ee7b7" font-size="13" font-family="monospace">Y1 = ${d.y.toFixed(1)}V</text>
        <text x="40" y="132" fill="#fcd34d" font-size="13" font-family="monospace">Z = ${d.z.toFixed(1)}V</text>
        <line x1="145" y1="55" x2="240" y2="55" stroke="#38bdf8" stroke-width="2.5" class="ph-wire-flow"/>
        <line x1="145" y1="91" x2="240" y2="91" stroke="#10b981" stroke-width="2.5" class="ph-wire-flow"/>
        <line x1="145" y1="127" x2="240" y2="127" stroke="#f59e0b" stroke-width="2.5" class="ph-wire-flow"/>
        <line x1="500" y1="92" x2="575" y2="92" stroke="${divUnsafe || sat ? '#ef4444' : '#10b981'}" stroke-width="3" class="ph-wire-flow"/>
        <rect x="575" y="56" width="175" height="72" rx="10" fill="${divUnsafe || sat ? '#450a0a' : '#082019'}" stroke="${divUnsafe || sat ? '#ef4444' : '#10b981'}" stroke-width="2"/>
        <text x="662" y="82" text-anchor="middle" fill="#cbd5e1" font-size="12">Pin 7 (W Out)</text>
        <text x="662" y="108" text-anchor="middle" fill="${divUnsafe || sat ? '#fca5a5' : '#34d399'}" font-size="17" font-weight="bold" font-family="monospace">${w >= 0 ? '+' : ''}${w.toFixed(2)} V</text>
      </svg>
    </div>
    <div class="px-3.5 py-2 border-t border-slate-800 bg-slate-900/80 text-xs ${divUnsafe || sat ? 'text-rose-300 font-semibold' : 'text-slate-300'}">
      ${divUnsafe ? 'NGUY HIỂM LATCH-UP: Chế độ Chia đòi hỏi X < -0.25V (mẫu số ÂM tuyệt đối)! Nếu X ≥ 0 sẽ đảo dấu hồi tiếp thành dương → bão hòa cứng ±12.5V!' : sat ? '⚠️ Ngõ ra W vượt ±12V bão hòa Op-Amp!' : `Kết quả AD633 hợp lệ: ${w.toFixed(2)}V (trong dải tuyến tính ±10V).`}
    </div>
  `;
}

function phDiagAnalogModAction(action, arg, val) {
  const s = phDiagState.analog_modules;
  let sliderOnly = false;
  let lblId = '';
  let lblText = '';

  if (action === 'int_mode') {
    s.int.mode = arg;
    if (arg === 'IC') { s.int.vout = s.int.vic; s.int.tMs = 0; }
  } else if (action === 'int_cap') s.int.cap = arg;
  else if (action === 'int_vin') {
    s.int.vin = Number(arg);
    sliderOnly = true; lblId = 'phDiagVal_int_vin'; lblText = `${s.int.vin.toFixed(1)}V`;
  } else if (action === 'int_vic') {
    s.int.vic = Number(arg);
    if (s.int.mode === 'IC') s.int.vout = s.int.vic;
    sliderOnly = true; lblId = 'phDiagVal_int_vic'; lblText = `${s.int.vic.toFixed(1)}V`;
  } else if (action === 'int_step') {
    const tauMs = s.int.cap === '10nF' ? 0.1 : s.int.cap === '100nF' ? 1.0 : 10.0;
    const dt = 0.5;
    if (s.int.mode === 'IC') s.int.vout = s.int.vic;
    else if (s.int.mode === 'OP') {
      s.int.tMs += dt;
      s.int.vout = Math.max(-12.5, Math.min(12.5, s.int.vout - (s.int.vin * dt) / tauMs));
    }
  } else if (action === 'lm_vin') {
    s.lm311.vin = Number(arg);
    phDiagEvalLm311(s.lm311);
    sliderOnly = true; lblId = 'phDiagVal_lm_vin'; lblText = `${s.lm311.vin.toFixed(1)}V`;
  } else if (action === 'lm_vref') {
    s.lm311.vref = Number(arg);
    phDiagEvalLm311(s.lm311);
    sliderOnly = true; lblId = 'phDiagVal_lm_vref'; lblText = `${s.lm311.vref.toFixed(1)}V`;
  } else if (action === 'lm_toggle') {
    s.lm311[arg] = !s.lm311[arg];
    if (arg === 'hysteresis') phDiagEvalLm311(s.lm311);
  } else if (action === 'ad_mode') {
    s.ad633.mode = arg;
  } else if (action === 'ad_val') {
    s.ad633[arg] = Number(val);
    sliderOnly = true; lblId = `phDiagVal_ad_${arg}`; lblText = `${s.ad633[arg].toFixed(1)}V`;
  }

  if (sliderOnly) {
    const lblEl = document.getElementById(lblId);
    if (lblEl) lblEl.textContent = lblText;
    const svgWrap = document.getElementById('phDiagAnalogModSvgWrap');
    if (svgWrap) {
      svgWrap.innerHTML = phDiagAnalogModSvgHtml(s);
      return;
    }
  }
  phRefreshDiagram('analog_modules');
}

function phDiagAnalogModules() {
  const s = phDiagState.analog_modules;
  const tabs = [
    ['int', '1. INT 3 Chế độ (DG412DJ)'],
    ['lm311', '2. LM311 Hysteresis + MUX'],
    ['ad633', '3. AD633JN Nhân / Chia']
  ];

  let controlsBar = '';
  if (s.tab === 'int') {
    const x = s.int;
    controlsBar = `
      <div class="px-3 py-2 bg-slate-950/80 border-b border-slate-800/80 flex flex-wrap gap-2 items-center text-xs">
        <div class="inline-flex rounded-lg bg-slate-900 border border-slate-700 p-0.5">
          ${['IC', 'OP', 'HOLD'].map(m => `<button type="button" onclick="phDiagAnalogModAction('int_mode','${m}')" class="px-2.5 py-0.5 rounded font-bold ${x.mode === m ? 'bg-violet-500 text-white' : 'text-slate-400'}">${m}</button>`).join('')}
        </div>
        <div class="inline-flex rounded-lg bg-slate-900 border border-slate-700 p-0.5">
          ${['10nF', '100nF', '1uF'].map(c => `<button type="button" onclick="phDiagAnalogModAction('int_cap','${c}')" class="px-2 py-0.5 rounded font-mono ${x.cap === c ? 'bg-sky-600 text-white' : 'text-slate-400'}">${c}</button>`).join('')}
        </div>
        <label class="flex items-center gap-1.5 text-slate-300">V_in: <input type="range" min="-5" max="5" step="0.5" value="${x.vin}" oninput="phDiagAnalogModAction('int_vin',this.value)" class="w-20 accent-sky-500"><span id="phDiagVal_int_vin" class="font-mono text-sky-300 w-10">${x.vin.toFixed(1)}V</span></label>
        <label class="flex items-center gap-1.5 text-slate-300">V_IC: <input type="range" min="-8" max="8" step="0.5" value="${x.vic}" oninput="phDiagAnalogModAction('int_vic',this.value)" class="w-20 accent-amber-500"><span id="phDiagVal_int_vic" class="font-mono text-amber-300 w-10">${x.vic.toFixed(1)}V</span></label>
        <button type="button" onclick="phDiagAnalogModAction('int_step')" class="px-2.5 py-1 rounded bg-emerald-600 hover:bg-emerald-500 text-white font-bold ml-auto">+0.5 ms Tích phân</button>
      </div>
    `;
  } else if (s.tab === 'lm311') {
    const l = s.lm311;
    controlsBar = `
      <div class="px-3 py-2 bg-slate-950/80 border-b border-slate-800/80 flex flex-wrap gap-2 items-center text-xs">
        <label class="flex items-center gap-1 text-slate-300">V_in: <input type="range" min="-5" max="5" step="0.2" value="${l.vin}" oninput="phDiagAnalogModAction('lm_vin',this.value)" class="w-24 accent-sky-500"><span id="phDiagVal_lm_vin" class="font-mono text-sky-300 w-10">${l.vin.toFixed(1)}V</span></label>
        <label class="flex items-center gap-1 text-slate-300">V_ref: <input type="range" min="-3" max="3" step="0.5" value="${l.vref}" oninput="phDiagAnalogModAction('lm_vref',this.value)" class="w-20 accent-amber-500"><span id="phDiagVal_lm_vref" class="font-mono text-amber-300 w-10">${l.vref.toFixed(1)}V</span></label>
        <button type="button" onclick="phDiagAnalogModAction('lm_toggle','hysteresis')" class="px-2 py-0.5 rounded border ${l.hysteresis ? 'bg-sky-950 text-sky-300 border-sky-500' : 'bg-slate-900 text-slate-400 border-slate-700'}">Hysteresis Rf: ${l.hysteresis ? 'ON (±0.45V)' : 'OFF'}</button>
        <button type="button" onclick="phDiagAnalogModAction('lm_toggle','pullup')" class="px-2 py-0.5 rounded border ${l.pullup ? 'bg-emerald-950 text-emerald-300 border-emerald-500' : 'bg-rose-950 text-rose-300 border-rose-500'}">${l.pullup ? '✓ Pull-up 4.7kΩ' : '✗ Rút Pull-up!'}</button>
        <button type="button" onclick="phDiagAnalogModAction('lm_toggle','pin1Gnd')" class="px-2 py-0.5 rounded border ${l.pin1Gnd ? 'bg-emerald-950 text-emerald-300 border-emerald-500' : 'bg-rose-950 text-rose-300 border-rose-500'}">${l.pin1Gnd ? '✓ Pin 1 = GND' : '✗ Pin 1 = -12V!'}</button>
      </div>
    `;
  } else {
    const d = s.ad633;
    const isDiv = d.mode === 'div';
    controlsBar = `
      <div class="px-3 py-2 bg-slate-950/80 border-b border-slate-800/80 flex flex-wrap gap-2 items-center text-xs">
        <div class="inline-flex rounded-lg bg-slate-900 border border-slate-700 p-0.5">
          <button type="button" onclick="phDiagAnalogModAction('ad_mode','mul')" class="px-2.5 py-0.5 rounded font-bold ${!isDiv ? 'bg-sky-600 text-white' : 'text-slate-400'}">Nhân: (X·Y)/10 + Z</button>
          <button type="button" onclick="phDiagAnalogModAction('ad_mode','div')" class="px-2.5 py-0.5 rounded font-bold ${isDiv ? 'bg-rose-600 text-white' : 'text-slate-400'}">Chia (Hồi tiếp âm): -10Z / X</button>
        </div>
        <label class="flex items-center gap-1 text-slate-300">X: <input type="range" min="-10" max="10" step="0.5" value="${d.x}" oninput="phDiagAnalogModAction('ad_val','x',this.value)" class="w-20 accent-sky-500"><span id="phDiagVal_ad_x" class="font-mono text-sky-300 w-10">${d.x.toFixed(1)}V</span></label>
        <label class="flex items-center gap-1 text-slate-300">Y: <input type="range" min="-10" max="10" step="0.5" value="${d.y}" oninput="phDiagAnalogModAction('ad_val','y',this.value)" class="w-20 accent-emerald-500"><span id="phDiagVal_ad_y" class="font-mono text-emerald-300 w-10">${d.y.toFixed(1)}V</span></label>
        <label class="flex items-center gap-1 text-slate-300">Z: <input type="range" min="-10" max="10" step="0.5" value="${d.z}" oninput="phDiagAnalogModAction('ad_val','z',this.value)" class="w-20 accent-amber-500"><span id="phDiagVal_ad_z" class="font-mono text-amber-300 w-10">${d.z.toFixed(1)}V</span></label>
      </div>
    `;
  }

  const body = `${controlsBar}<div id="phDiagAnalogModSvgWrap">${phDiagAnalogModSvgHtml(s)}</div>`;
  const icJump = s.tab === 'int' ? 'DG412DJ' : s.tab === 'lm311' ? 'LM311' : 'AD633JN';

  return `
    <div class="bg-[#090d16] border border-slate-800 rounded-xl overflow-hidden">
      <div class="px-3.5 py-2.5 bg-slate-900/90 border-b border-slate-800 flex flex-wrap items-center justify-between gap-2">
        <div class="flex items-center gap-2 flex-wrap">
          <span class="text-xs font-bold text-white">Mô phỏng Sơ đồ 4 Module Cốt Lõi (Analog Hardware)</span>
          <button type="button" onclick="phJumpToIc('${icJump}')" class="px-1.5 py-0.5 rounded bg-violet-500/15 hover:bg-violet-500/30 text-violet-300 border border-violet-500/30 font-mono text-[10px]">Soi chân ${icJump}</button>
        </div>
        <div class="flex flex-wrap gap-1.5">
          ${tabs.map(([id, lbl]) => `
            <button type="button" onclick="phDiagAnalogModTab('${id}')"
              class="px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition ${s.tab === id ? 'bg-violet-600 text-white border-violet-400' : 'bg-slate-950 text-slate-300 border-slate-700 hover:border-slate-500'}">${lbl}</button>
          `).join('')}
        </div>
      </div>
      ${body}
    </div>
  `;
}

// =========================================================================
// PART 2: SAP-1 CUSTOM 8-BIT TTL FULL CPU & ALU SIMULATOR
// =========================================================================
const PH_SAP1_OPCODES = [
  { code: 0x0, mnem: 'NOP', hasArg: false, desc: 'Không làm gì' },
  { code: 0x1, mnem: 'LDA', hasArg: true,  desc: 'A ← RAM[addr]' },
  { code: 0x2, mnem: 'ADD', hasArg: true,  desc: 'A ← A + RAM[addr]' },
  { code: 0x3, mnem: 'SUB', hasArg: true,  desc: 'A ← A - RAM[addr]' },
  { code: 0x4, mnem: 'STA', hasArg: true,  desc: 'RAM[addr] ← A' },
  { code: 0x5, mnem: 'LDI', hasArg: true,  desc: 'A ← imm4 (0..15)' },
  { code: 0x6, mnem: 'JMP', hasArg: true,  desc: 'PC ← addr' },
  { code: 0x7, mnem: 'JC',  hasArg: true,  desc: 'Nếu C=1: PC ← addr' },
  { code: 0x8, mnem: 'JZ',  hasArg: true,  desc: 'Nếu Z=1: PC ← addr' },
  { code: 0x9, mnem: 'AND', hasArg: true,  desc: 'A ← A & RAM[addr]' },
  { code: 0xA, mnem: 'OR',  hasArg: true,  desc: 'A ← A | RAM[addr]' },
  { code: 0xB, mnem: 'XOR', hasArg: true,  desc: 'A ← A ^ RAM[addr]' },
  { code: 0xC, mnem: 'NOT', hasArg: false, desc: 'A ← ~A (đảo 8 bit)' },
  { code: 0xD, mnem: 'SHL', hasArg: false, desc: 'A ← A << 1 (dịch bit)' },
  { code: 0xE, mnem: 'OUT', hasArg: false, desc: 'OUT ← A (LED / 7-Seg)' },
  { code: 0xF, mnem: 'HLT', hasArg: false, desc: 'Dừng Clock (HLT = 1)' }
];

const PH_SAP1_PRESETS = {
  add42: {
    title: 'Mẫu 1: Cộng 14 + 28 = 42 (Bring-Up Chuẩn)',
    note: 'LDA 14 (0x1E) → ADD 15 (0x2F) → OUT (0xE0) → HLT (0xF0), RAM[14]=14, RAM[15]=28',
    ram: [0x1E, 0x2F, 0xE0, 0xF0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 14, 28]
  },
  sub_jz: {
    title: 'Mẫu 2: Đếm ngược SUB + JZ (9 → 0)',
    note: 'Mỗi vòng trừ 3 cho đến A=0 thì cờ Z=1 kích JZ nhảy thẳng tới OUT & HLT!',
    ram: [0x1E, 0xE0, 0x3F, 0x85, 0x61, 0xE0, 0xF0, 0, 0, 0, 0, 0, 0, 0, 9, 3]
  },
  carry_jc: {
    title: 'Mẫu 3: Tràn 255 + 1 → Cờ Carry JC',
    note: '255 + 1 = 0, C=1 → JC nhảy tới địa chỉ 5 xuất 99 ra OUT!',
    ram: [0x1E, 0x2F, 0x75, 0xE0, 0xF0, 0x1D, 0xE0, 0xF0, 0, 0, 0, 0, 0, 99, 255, 1]
  },
  logic_shift: {
    title: 'Mẫu 4: ALU Logic & Dịch Bit (LDI, XOR, SHL)',
    note: 'A = 0x05 → XOR 0x03 (=0x06) → SHL (=0x0C = 12) → OUT → HLT',
    ram: [0x55, 0xBF, 0xD0, 0xE0, 0xF0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0x03]
  }
};

function phSap1CreateState(presetKey = 'add42') {
  const pre = PH_SAP1_PRESETS[presetKey] || PH_SAP1_PRESETS.add42;
  return {
    presetKey,
    mode: 'RUN', // 'PROG' | 'RUN'
    ram: pre.ram.slice(0, 16),
    pc: 0, mar: 0, ir: 0, a: 0, b: 0, out: 0,
    flagC: 0, flagZ: 0, wbus: null, tState: 0, halted: false,
    cycles: 0, autoRun: false, hz: 6,
    activeSigs: [],
    trace: [],
    asmAddr: 0,
    asmOp: '1',
    asmArg: 14,
    batchAsmOpen: false,
    batchAsmText: 'LDA 14\nADD 15\nOUT\nHLT\n@14 14\n@15 28',
    lastLog: `Đã nạp "${pre.title}". Bấm Step T-State hoặc Chạy Tự động!`,
    benchA: 0x05, benchB: 0x03, benchOp1: 0, benchOp0: 0, benchSu: 0, benchS1: 1, benchS0: 0, benchShld: 1
  };
}

let _phSap1Sim = phSap1CreateState('add42');

function phSap1Reset(keepRam = true) {
  phStopSimLoop();
  const ramCopy = _phSap1Sim.ram.slice(0, 16);
  const presetKey = _phSap1Sim.presetKey;
  const hz = _phSap1Sim.hz;
  _phSap1Sim = phSap1CreateState(presetKey);
  if (keepRam) _phSap1Sim.ram = ramCopy;
  _phSap1Sim.hz = hz;
  _phSap1Sim.lastLog = 'Đã Reset PC=0, MAR=0, IR=0, T0 (giữ nguyên dữ liệu SRAM 6264).';
  phSap1RefreshDom();
}

function phSap1LoadPreset(key) {
  phStopSimLoop();
  const hz = _phSap1Sim ? _phSap1Sim.hz : 6;
  _phSap1Sim = phSap1CreateState(key);
  _phSap1Sim.hz = hz;
  phSap1RefreshDom();
}

function phSap1FormatWord(byteVal) {
  const op = PH_SAP1_OPCODES[(byteVal >> 4) & 0x0F];
  const arg = byteVal & 0x0F;
  return op.hasArg ? `${op.mnem} ${arg}` : op.mnem;
}

function phSap1EvalAlu(a, b, op1, op0, su, s1, s0, shld) {
  const op = ((op1 & 1) << 1) | (op0 & 1);
  let raw = 0, carry = 0, hiZ = false, branch = '';
  if (op === 0) {
    branch = su ? 'ADD/SUB (Trừ A - B)' : 'ADD/SUB (Cộng A + B)';
    raw = su ? (a - b) : (a + b);
    carry = su ? (a >= b ? 1 : 0) : (raw > 255 ? 1 : 0);
    raw &= 0xFF;
  } else if (op === 1) {
    const sel = ((s1 & 1) << 1) | (s0 & 1);
    const ops = [a & b, a | b, a ^ b, (~a) & 0xFF];
    branch = `LOGIC (${['AND', 'OR', 'XOR', 'NOT A'][sel]})`;
    raw = ops[sel] & 0xFF;
  } else if (op === 2) {
    branch = shld ? 'SHIFT (Dịch trái/phải 74LS195)' : 'SHIFT (Load A)';
    carry = shld ? ((a >> 7) & 1) : 0;
    raw = shld ? ((a << 1) & 0xFF) : (a & 0xFF);
  } else {
    branch = 'Hi-Z (~Y3 trống)';
    hiZ = true;
  }
  return { result: hiZ ? null : raw, carry, zero: raw === 0 ? 1 : 0, hiZ, branch };
}

function phSap1StepTState(sim) {
  const s = sim || _phSap1Sim;
  if (s.mode === 'PROG') {
    s.lastLog = 'Đang ở chế độ PROG = 0 (khóa CPU). Hãy chuyển công tắc sang RUN = 1 để chạy!';
    s.activeSigs = [];
    return s;
  }
  if (s.halted) {
    s.lastLog = 'CPU đang dừng tại HLT (HLT = 1 khóa System CLK). Nhấn Reset để chạy lại.';
    s.activeSigs = ['HLT'];
    return s;
  }

  const t = s.tState;
  s.cycles += 1;
  s.wbus = null;
  s.activeSigs = [];
  const pushTrace = () => {
    if (!Array.isArray(s.trace)) s.trace = [];
    s.trace.push({ cycle: s.cycles, t, pc: s.pc, ir: s.ir, log: s.lastLog });
    if (s.trace.length > 12) s.trace.shift();
  };

  if (t === 0) {
    s.wbus = s.pc & 0x0F;
    s.mar = s.wbus;
    s.activeSigs = ['~CO', '~MI'];
    s.lastLog = `T0 (Fetch 1): ~CO + ~MI → PC (0x${phHex2(s.pc)}) qua W-Bus vào MAR.`;
    s.tState = 1;
    pushTrace();
    return s;
  }
  if (t === 1) {
    s.wbus = s.ram[s.mar & 0x0F] & 0xFF;
    s.ir = s.wbus;
    s.pc = (s.pc + 1) & 0x0F;
    s.activeSigs = ['~RO', '~II', 'CE'];
    s.lastLog = `T1 (Fetch 2): ~RO + ~II + CE → RAM[${s.mar}]=0x${phHex2(s.ir)} (${phSap1FormatWord(s.ir)}) vào IR; PC→${s.pc}.`;
    s.tState = 2;
    pushTrace();
    return s;
  }

  const op = (s.ir >> 4) & 0x0F;
  const arg = s.ir & 0x0F;
  const finishInstr = (msg) => {
    s.lastLog = msg;
    s.tState = 0;
  };

  switch (op) {
    case 0x0: // NOP
      finishInstr(`T${t} (NOP): Không thao tác, về T0.`);
      break;
    case 0x1: // LDA
      if (t === 2) { s.wbus = arg; s.mar = arg; s.activeSigs = ['~IO', '~MI']; s.lastLog = `T2 (LDA): ~IO + ~MI → MAR = ${arg}.`; s.tState = 3; }
      else { s.wbus = s.ram[s.mar & 0x0F] & 0xFF; s.a = s.wbus; s.activeSigs = ['~RO', '~AI']; finishInstr(`T3 (LDA): ~RO + ~AI → Reg A = ${s.a} (0x${phHex2(s.a)}).`); }
      break;
    case 0x2: // ADD
    case 0x3: // SUB
    case 0x9: // AND
    case 0xA: // OR
    case 0xB: { // XOR
      if (t === 2) { s.wbus = arg; s.mar = arg; s.activeSigs = ['~IO', '~MI']; s.lastLog = `T2 (${PH_SAP1_OPCODES[op].mnem}): ~IO + ~MI → MAR = ${arg}.`; s.tState = 3; }
      else if (t === 3) { s.wbus = s.ram[s.mar & 0x0F] & 0xFF; s.b = s.wbus; s.activeSigs = ['~RO', '~BI']; s.lastLog = `T3 (${PH_SAP1_OPCODES[op].mnem}): ~RO + ~BI → Reg B = ${s.b} (0x${phHex2(s.b)}).`; s.tState = 4; }
      else {
        const op1 = (op >= 9) ? 0 : 0;
        const op0 = (op >= 9) ? 1 : 0;
        const su = (op === 3) ? 1 : 0;
        const logicSel = op === 9 ? [0, 0] : op === 10 ? [0, 1] : op === 11 ? [1, 0] : [0, 0];
        const res = phSap1EvalAlu(s.a, s.b, op1, op0, su, logicSel[0], logicSel[1], 0);
        s.wbus = res.result;
        s.a = res.result;
        s.flagC = res.carry;
        s.flagZ = res.zero;
        s.activeSigs = ['~EO', '~AI', '~FI', ...(su ? ['SU'] : [])];
        finishInstr(`T4 (${PH_SAP1_OPCODES[op].mnem}): ALU=${s.a} (C=${s.flagC}, Z=${s.flagZ}) → ~EO + ~AI + ~FI.`);
      }
      break;
    }
    case 0x4: // STA
      if (t === 2) { s.wbus = arg; s.mar = arg; s.activeSigs = ['~IO', '~MI']; s.lastLog = `T2 (STA): ~IO + ~MI → MAR = ${arg}.`; s.tState = 3; }
      else { s.wbus = s.a & 0xFF; s.ram[s.mar & 0x0F] = s.wbus; s.activeSigs = ['~AO', '~RI']; finishInstr(`T3 (STA): ~AO + ~RI → Ghi RAM[${s.mar}] = ${s.wbus}.`); }
      break;
    case 0x5: // LDI
      s.wbus = arg; s.a = arg; s.activeSigs = ['~IO', '~AI'];
      finishInstr(`T2 (LDI): ~IO + ~AI → Nạp trực tiếp Reg A = ${s.a}.`);
      break;
    case 0x6: // JMP
      s.wbus = arg; s.pc = arg; s.activeSigs = ['~IO', '~JMP'];
      finishInstr(`T2 (JMP): ~IO + ~JMP → Nhảy PC = ${arg}.`);
      break;
    case 0x7: // JC
      if (s.flagC) { s.wbus = arg; s.pc = arg; s.activeSigs = ['~IO', '~JMP']; finishInstr(`T2 (JC): C=1 → Nhảy PC = ${arg}.`); }
      else finishInstr(`T2 (JC): C=0 → Không nhảy, tiếp tục PC=${s.pc}.`);
      break;
    case 0x8: // JZ
      if (s.flagZ) { s.wbus = arg; s.pc = arg; s.activeSigs = ['~IO', '~JMP']; finishInstr(`T2 (JZ): Z=1 → Nhảy PC = ${arg}.`); }
      else finishInstr(`T2 (JZ): Z=0 → Không nhảy, tiếp tục PC=${s.pc}.`);
      break;
    case 0xC: { // NOT
      const res = phSap1EvalAlu(s.a, s.b, 0, 1, 0, 1, 1, 0);
      s.wbus = res.result; s.a = res.result; s.flagC = res.carry; s.flagZ = res.zero;
      s.activeSigs = ['~EO', '~AI', '~FI'];
      finishInstr(`T2 (NOT): Đảo bit Reg A → 0x${phHex2(s.a)} (Z=${s.flagZ}).`);
      break;
    }
    case 0xD: { // SHL
      if (t === 2) { s.activeSigs = ['OP1', '~SH/LD=0']; s.lastLog = `T2 (SHL): OP1OP0=10, ~SH/LD=0 → Nạp A vào 74LS195.`; s.tState = 3; }
      else {
        const res = phSap1EvalAlu(s.a, s.b, 1, 0, 0, 0, 0, 1);
        s.wbus = res.result; s.a = res.result; s.flagC = res.carry; s.flagZ = res.zero;
        s.activeSigs = ['OP1', '~SH/LD=1', '~EO', '~AI', '~FI'];
        finishInstr(`T3 (SHL): Dịch 1 bit → Reg A = ${s.a} (C=${s.flagC}, Z=${s.flagZ}).`);
      }
      break;
    }
    case 0xE: // OUT
      s.wbus = s.a & 0xFF; s.out = s.wbus; s.activeSigs = ['~AO', '~OI'];
      finishInstr(`T2 (OUT): ~AO + ~OI → Hiển thị Output = ${s.out} (0x${phHex2(s.out)}).`);
      break;
    case 0xF: // HLT
      s.halted = true; s.activeSigs = ['HLT'];
      finishInstr(`T2 (HLT): Kéo HLT = 1 khóa xung System CLK. Kết quả OUT = ${s.out}!`);
      break;
  }
  pushTrace();
  return s;
}

function phSap1AssembleBatch(rawText, sim) {
  const s = sim || _phSap1Sim;
  const opByMnem = {};
  PH_SAP1_OPCODES.forEach(o => { opByMnem[o.mnem] = o; });
  const nextRam = new Array(16).fill(0);
  let cursor = 0;
  let loadedCount = 0;
  const errors = [];
  const lines = String(rawText || '').split(/\r?\n/);

  lines.forEach((rawLine, lineIdx) => {
    const clean = rawLine.replace(/(?:;|\/\/).*$/, '').trim();
    if (!clean) return;
    let line = clean;
    // Optional explicit address prefix: "@14 28" or "14: LDA 15"
    const atMatch = line.match(/^@(\d+|0x[0-9a-f]+)\s+(.+)$/i) || line.match(/^(\d+|0x[0-9a-f]+)\s*:\s*(.+)$/i);
    if (atMatch) {
      const addrParsed = atMatch[1].toLowerCase().startsWith('0x') ? parseInt(atMatch[1], 16) : parseInt(atMatch[1], 10);
      if (Number.isNaN(addrParsed) || addrParsed < 0 || addrParsed > 15) {
        errors.push(`Dòng ${lineIdx + 1}: Địa chỉ "${atMatch[1]}" phải nằm trong 0–15.`);
        return;
      }
      cursor = addrParsed;
      line = atMatch[2].trim();
    }
    if (cursor > 15) {
      errors.push(`Dòng ${lineIdx + 1}: Vượt quá 16 byte SRAM 6264.`);
      return;
    }
    const parts = line.split(/\s+/);
    const head = parts[0].toUpperCase();
    const parseNum = (tok) => {
      if (tok === undefined) return NaN;
      return /^0x/i.test(tok) ? parseInt(tok, 16) : parseInt(tok, 10);
    };
    if (head === 'DATA' || head === 'DB') {
      const v = parseNum(parts[1]);
      if (Number.isNaN(v) || v < 0 || v > 255) { errors.push(`Dòng ${lineIdx + 1}: Giá trị DATA phải từ 0–255.`); return; }
      nextRam[cursor++] = v & 0xFF;
      loadedCount++;
      return;
    }
    if (opByMnem[head]) {
      const spec = opByMnem[head];
      let arg = 0;
      if (spec.hasArg) {
        arg = parseNum(parts[1]);
        if (Number.isNaN(arg) || arg < 0 || arg > 15) { errors.push(`Dòng ${lineIdx + 1}: Lệnh ${head} cần toán hạng 0–15.`); return; }
      }
      nextRam[cursor++] = ((spec.code & 0x0F) << 4) | (arg & 0x0F);
      loadedCount++;
      return;
    }
    const directNum = parseNum(head);
    if (!Number.isNaN(directNum) && directNum >= 0 && directNum <= 255) {
      nextRam[cursor++] = directNum & 0xFF;
      loadedCount++;
      return;
    }
    errors.push(`Dòng ${lineIdx + 1}: Không hiểu lệnh "${head}".`);
  });

  if (errors.length > 0) {
    s.lastLog = `Lỗi biên dịch Assembly: ${errors[0]}`;
    return { ok: false, errors, loadedCount: 0 };
  }
  s.ram = nextRam;
  s.pc = 0; s.mar = 0; s.ir = 0; s.a = 0; s.b = 0; s.out = 0;
  s.flagC = 0; s.flagZ = 0; s.wbus = null; s.tState = 0; s.halted = false;
  s.cycles = 0; s.activeSigs = []; s.trace = [];
  s.batchAsmText = String(rawText || '');
  s.lastLog = `Batch Assembler: Biên dịch & nạp thành công ${loadedCount} ô nhớ vào SRAM 6264 (PC=0 sẵn sàng chạy)!`;
  return { ok: true, errors: [], loadedCount };
}

function phSap1StepInstruction(sim) {
  const s = sim || _phSap1Sim;
  if (s.mode === 'PROG' || s.halted) return phSap1StepTState(s);
  let guard = 0;
  do {
    phSap1StepTState(s);
    guard += 1;
  } while (s.tState !== 0 && !s.halted && guard < 10);
  return s;
}

function phSap1UiAction(action, a1, a2) {
  const s = _phSap1Sim;
  if (action === 'stepT') {
    phStopSimLoop();
    phSap1StepTState(s);
  } else if (action === 'stepI') {
    phStopSimLoop();
    phSap1StepInstruction(s);
  } else if (action === 'toggleAuto') {
    if (s.autoRun) {
      phStopSimLoop();
    } else {
      if (s.mode === 'PROG') s.mode = 'RUN';
      if (s.halted) phSap1Reset(true);
      _phSap1Sim.autoRun = true;
      const ms = Math.max(40, Math.round(1000 / Math.max(1, _phSap1Sim.hz)));
      _phSap1Timer = setInterval(() => {
        if (!_phSap1Sim.autoRun || _phSap1Sim.halted || _phSap1Sim.mode !== 'RUN') {
          phStopSimLoop();
          phSap1RefreshDom(true);
          return;
        }
        phSap1StepTState(_phSap1Sim);
        if (_phSap1Sim.halted) phStopSimLoop();
        phSap1RefreshDom(true);
      }, ms);
    }
  } else if (action === 'setHz') {
    s.hz = Number(a1);
    const lbl = document.getElementById('phSap1HzVal');
    if (lbl) lbl.textContent = `${s.hz} Hz`;
    if (s.autoRun && _phSap1Timer !== null) {
      clearInterval(_phSap1Timer);
      const ms = Math.max(40, Math.round(1000 / Math.max(1, s.hz)));
      _phSap1Timer = setInterval(() => {
        if (!_phSap1Sim.autoRun || _phSap1Sim.halted || _phSap1Sim.mode !== 'RUN') {
          phStopSimLoop();
          phSap1RefreshDom(true);
          return;
        }
        phSap1StepTState(_phSap1Sim);
        if (_phSap1Sim.halted) phStopSimLoop();
        phSap1RefreshDom(true);
      }, ms);
    }
    return;
  } else if (action === 'setMode') {
    s.mode = a1;
    if (a1 === 'PROG') phStopSimLoop();
  } else if (action === 'editRam') {
    if (s.mode === 'PROG') {
      const idx = Number(a1) & 0x0F;
      const parsed = parseInt(String(a2 || '0').trim(), 16);
      if (!Number.isNaN(parsed)) {
        s.ram[idx] = parsed & 0xFF;
        s.lastLog = `PROG=0: Đã nạp tay SRAM[${idx}] = 0x${phHex2(s.ram[idx])} (${phSap1FormatWord(s.ram[idx])}).`;
      }
    }
  } else if (action === 'assemble') {
    if (s.mode === 'PROG') {
      const addrEl = document.getElementById('phAsmAddr');
      const opEl = document.getElementById('phAsmOp');
      const argEl = document.getElementById('phAsmArg');
      const addr = Math.max(0, Math.min(15, Number(addrEl?.value) || 0));
      const opVal = opEl?.value || '0';
      const argVal = Number(argEl?.value) || 0;
      const byteVal = opVal === 'DATA' ? (argVal & 0xFF) : (((parseInt(opVal, 16) & 0x0F) << 4) | (argVal & 0x0F));
      s.ram[addr] = byteVal;
      s.asmAddr = (addr + 1) & 0x0F;
      s.asmOp = opVal;
      s.asmArg = argVal;
      s.lastLog = `Mini-Assembler: Nạp SRAM[${addr}] = 0x${phHex2(byteVal)} (${opVal === 'DATA' ? `DATA ${byteVal}` : phSap1FormatWord(byteVal)}). Con trỏ → Ô ${s.asmAddr}.`;
    }
  } else if (action === 'toggleBatchAsm') {
    s.batchAsmOpen = !s.batchAsmOpen;
  } else if (action === 'assembleBatch') {
    if (s.mode === 'PROG') {
      const txtEl = document.getElementById('phSap1BatchAsmText');
      const raw = txtEl ? txtEl.value : s.batchAsmText;
      phSap1AssembleBatch(raw, s);
    }
  } else if (action === 'bench') {
    if (a1 === 'a') s.benchA = Math.max(0, Math.min(255, Number(a2) || 0));
    else if (a1 === 'b') s.benchB = Math.max(0, Math.min(255, Number(a2) || 0));
    else s[a1] = s[a1] ? 0 : 1;
  }
  phSap1RefreshDom(false);
}

function phSap1RefreshDom(bodyOnly) {
  const ramGrid = document.querySelector('[data-ph-scroll-id="sap1RamGrid"]');
  const prevRamTop = ramGrid ? ramGrid.scrollTop : 0;

  if (bodyOnly) {
    const bodyEl = document.getElementById('phSap1LiveBody');
    const autoBtn = document.getElementById('phSap1AutoBtn');
    if (autoBtn) {
      autoBtn.className = `px-3 py-1.5 rounded-lg ${_phSap1Sim.autoRun ? 'bg-rose-600 hover:bg-rose-500 text-white' : 'bg-emerald-600 hover:bg-emerald-500 text-white'} text-xs font-bold`;
      autoBtn.textContent = _phSap1Sim.autoRun ? '⏸ Dừng Auto' : '▶ Auto Run';
    }
    if (bodyEl) {
      bodyEl.innerHTML = phRenderSap1LiveBodyHtml();
      const newRam = document.querySelector('[data-ph-scroll-id="sap1RamGrid"]');
      if (newRam) newRam.scrollTop = prevRamTop;
      return;
    }
  }

  const mount = document.getElementById('phSimRootMount');
  if (!mount) return;
  mount.innerHTML = phRenderSap1SimInner();
  const newRam = document.querySelector('[data-ph-scroll-id="sap1RamGrid"]');
  if (newRam) newRam.scrollTop = prevRamTop;
  if (typeof lucide !== 'undefined') lucide.createIcons();
}

function phRenderSap1LiveWBusSvg(s) {
  const has = (sig) => s.activeSigs.includes(sig);
  const wOn = s.wbus !== null;
  const nodes = [
    { x: 14, y: 12, w: 128, h: 32, t: `PC: ${phHex2(s.pc).slice(1)}h`, out: has('~CO'), inn: has('~JMP') },
    { x: 14, y: 52, w: 128, h: 32, t: `MAR: ${s.mar}`, out: false, inn: has('~MI') },
    { x: 14, y: 92, w: 128, h: 32, t: `RAM[${s.mar}]=${phHex2(s.ram[s.mar & 0xF])}`, out: has('~RO'), inn: has('~RI') },
    { x: 14, y: 132, w: 128, h: 32, t: `IR: ${phSap1FormatWord(s.ir)}`, out: has('~IO'), inn: has('~II') },
    { x: 258, y: 12, w: 128, h: 32, t: `REG A: ${s.a}`, out: has('~AO'), inn: has('~AI') },
    { x: 258, y: 52, w: 128, h: 32, t: `ALU (C=${s.flagC} Z=${s.flagZ})`, out: has('~EO'), inn: has('~FI') },
    { x: 258, y: 92, w: 128, h: 32, t: `REG B: ${s.b}`, out: false, inn: has('~BI') },
    { x: 258, y: 132, w: 128, h: 32, t: `OUT: ${s.out}`, out: false, inn: has('~OI') }
  ];
  return `
    <svg viewBox="0 0 400 176" class="w-full h-auto bg-[#090d16] rounded-xl border border-slate-800 select-none">
      <rect x="184" y="10" width="32" height="156" rx="6" fill="${wOn ? '#052e16' : '#0f172a'}" stroke="${wOn ? '#10b981' : '#334155'}" stroke-width="${wOn ? 2 : 1.2}"/>
      <text x="200" y="88" text-anchor="middle" fill="${wOn ? '#6ee7b7' : '#64748b'}" font-size="10" font-family="monospace" font-weight="bold" transform="rotate(-90 200 88)">${wOn ? `W-BUS 0x${phHex2(s.wbus)}` : 'W-BUS Hi-Z'}</text>
      ${nodes.map(n => {
        const isLeft = n.x < 180;
        const x1 = isLeft ? n.x + n.w : n.x;
        const x2 = isLeft ? 184 : 216;
        const yMid = n.y + n.h / 2;
        const col = n.out ? '#10b981' : n.inn ? '#38bdf8' : '#334155';
        return `
          <line x1="${x1}" y1="${yMid}" x2="${x2}" y2="${yMid}" stroke="${col}" stroke-width="${n.out || n.inn ? 2.6 : 1.2}" class="${n.out || n.inn ? 'ph-wire-flow' : ''}"/>
          <rect x="${n.x}" y="${n.y}" width="${n.w}" height="${n.h}" rx="6" fill="${n.out ? '#082019' : n.inn ? '#091b2e' : '#131b2b'}" stroke="${col}" stroke-width="${n.out || n.inn ? 1.8 : 1}"/>
          <text x="${n.x + 8}" y="${n.y + 20}" fill="${n.out ? '#6ee7b7' : n.inn ? '#7dd3fc' : '#cbd5e1'}" font-size="11" font-family="monospace" font-weight="${n.out || n.inn ? 'bold' : 'normal'}">${phSimEsc(n.t)}</text>
        `;
      }).join('')}
    </svg>
  `;
}

function phRenderSap1LiveBodyHtml() {
  const s = _phSap1Sim;
  const benchRes = phSap1EvalAlu(s.benchA, s.benchB, s.benchOp1, s.benchOp0, s.benchSu, s.benchS1, s.benchS0, s.benchShld);
  const sigBadge = (sig) => s.activeSigs.includes(sig);

  return `
    <div class="flex flex-col gap-4">
      <div class="px-3 py-2 rounded-xl bg-slate-950 border ${s.halted ? 'border-amber-500/50 text-amber-300' : 'border-slate-800 text-sky-300'} text-xs font-mono flex flex-wrap justify-between gap-2">
        <span>${phSimEsc(s.lastLog)}</span>
        <span class="text-slate-400">Chu kỳ CLK: ${s.cycles} • T-State kế: T${s.tState}</span>
      </div>

      <div class="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <!-- Left 7 cols: Live W-Bus + Registers + Output + ALU Bench -->
        <div class="lg:col-span-7 bg-slate-900 border border-slate-800 rounded-2xl p-4 flex flex-col gap-3">
          ${phRenderSap1LiveWBusSvg(s)}

          <div class="grid grid-cols-2 sm:grid-cols-3 gap-2">
            ${[
              ['Program Counter (PC)', `0x${phHex2(s.pc).slice(1)} (${s.pc})`, phBin4(s.pc), 'border-sky-500/30 text-sky-300'],
              ['MAR (74LS173+157)', `Addr ${s.mar}`, phBin4(s.mar), 'border-slate-700 text-slate-200'],
              ['Instr. Reg (IR)', phSap1FormatWord(s.ir), `0x${phHex2(s.ir)} • ${phBin8(s.ir)}`, 'border-violet-500/30 text-violet-300'],
              ['Reg A (Accum.)', `${s.a} (0x${phHex2(s.a)})`, phBin8(s.a), 'border-emerald-500/40 text-emerald-300'],
              ['Reg B (Operand)', `${s.b} (0x${phHex2(s.b)})`, phBin8(s.b), 'border-slate-700 text-slate-200'],
              ['W-Bus (D0–D7)', s.wbus === null ? 'Hi-Z' : `${s.wbus} (0x${phHex2(s.wbus)})`, s.wbus === null ? '---- ----' : phBin8(s.wbus), s.wbus !== null ? 'border-emerald-400 bg-emerald-950/30 text-emerald-300' : 'border-slate-800 text-slate-400']
            ].map(([lbl, main, sub, cls]) => `
              <div class="bg-slate-950/90 border rounded-xl p-2 ${cls}">
                <div class="text-[10px] text-slate-400">${lbl}</div>
                <div class="font-mono font-bold text-xs mt-0.5">${main}</div>
                <div class="font-mono text-[10px] opacity-80">${sub}</div>
              </div>
            `).join('')}
          </div>

          <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div class="bg-slate-950 border border-emerald-500/35 rounded-xl p-3 flex items-center justify-between">
              <div>
                <div class="text-[11px] text-slate-400">OUTPUT DISPLAY (LED / 7-SEG)</div>
                <div class="font-mono text-2xl font-extrabold text-emerald-400 tracking-wider mt-0.5">${s.out} <span class="text-sm text-emerald-300/75">(0x${phHex2(s.out)})</span></div>
                <div class="font-mono text-xs text-slate-400 mt-0.5">${phBin8(s.out)}</div>
              </div>
              <div class="flex flex-col gap-1 text-xs font-mono">
                <span class="px-2 py-0.5 rounded border ${s.flagC ? 'bg-amber-500/20 text-amber-300 border-amber-400' : 'bg-slate-900 text-slate-500 border-slate-800'}">C = ${s.flagC}</span>
                <span class="px-2 py-0.5 rounded border ${s.flagZ ? 'bg-sky-500/20 text-sky-300 border-sky-400' : 'bg-slate-900 text-slate-500 border-slate-800'}">Z = ${s.flagZ}</span>
                <span class="px-2 py-0.5 rounded border ${s.halted ? 'bg-rose-500/20 text-rose-300 border-rose-400' : 'bg-slate-900 text-slate-500 border-slate-800'}">HLT=${s.halted ? 1 : 0}</span>
              </div>
            </div>

            <div class="bg-slate-950 border border-slate-800 rounded-xl p-3">
              <div class="text-[11px] text-slate-400 mb-1.5">Control Word đang tích cực:</div>
              <div class="flex flex-wrap gap-1 font-mono text-[11px]">
                ${['~CO', '~MI', '~RO', '~RI', '~II', '~IO', '~AI', '~AO', '~BI', '~EO', 'SU', '~OI', '~FI', 'CE', '~JMP', 'HLT'].map(sig => `
                  <span class="px-1.5 py-0.5 rounded border ${sigBadge(sig) ? 'bg-emerald-600 text-white border-emerald-400 font-bold' : 'bg-slate-900 text-slate-500 border-slate-800'}">${sig}</span>
                `).join('')}
              </div>
            </div>
          </div>

          <div class="bg-slate-950/90 border border-violet-500/30 rounded-xl p-3 flex flex-col gap-2">
            <div class="flex flex-wrap items-center justify-between gap-2">
              <span class="text-xs font-bold text-violet-300">ALU 3-Branch Standalone Bench</span>
              <span class="font-mono text-xs text-emerald-300 font-bold">${benchRes.hiZ ? 'Hi-Z' : `ALU_OUT = ${benchRes.result} (0x${phHex2(benchRes.result)})`} • C=${benchRes.carry} Z=${benchRes.zero}</span>
            </div>
            <div class="flex flex-wrap items-center gap-2 text-xs">
              <label class="flex items-center gap-1 text-slate-300">A: <input type="number" min="0" max="255" value="${s.benchA}" onchange="phSap1UiAction('bench','a',this.value)" class="w-14 bg-slate-900 border border-slate-700 rounded px-1.5 py-0.5 font-mono text-white"></label>
              <label class="flex items-center gap-1 text-slate-300">B: <input type="number" min="0" max="255" value="${s.benchB}" onchange="phSap1UiAction('bench','b',this.value)" class="w-14 bg-slate-900 border border-slate-700 rounded px-1.5 py-0.5 font-mono text-white"></label>
              ${[['benchOp1', 'OP1'], ['benchOp0', 'OP0'], ['benchSu', 'SU'], ['benchS1', 'S1'], ['benchS0', 'S0'], ['benchShld', '~SH/LD']].map(([k, lbl]) => `
                <button type="button" onclick="phSap1UiAction('bench','${k}')" class="px-2 py-0.5 rounded font-mono border ${s[k] ? 'bg-violet-600 text-white border-violet-400' : 'bg-slate-900 text-slate-300 border-slate-700'}">${lbl}=${s[k]}</button>
              `).join('')}
            </div>
            <div class="text-[11px] text-slate-400">Nhánh đang mở: <b class="text-sky-300">${phSimEsc(benchRes.branch)}</b> • Mẹo: 74LS195 phần cứng dịch phải (Q0→Q7); để chạy lệnh SHL thì cắm ngược dây A7→QA.</div>
          </div>
          <div class="bg-slate-950/90 border border-slate-800 rounded-xl p-2.5 flex flex-col gap-1.5">
            <div class="flex items-center justify-between text-[11px]">
              <span class="font-bold text-slate-300">Lịch sử Micro-Step (Trace Log)</span>
              <span class="font-mono text-slate-500">${(s.trace || []).length} bước gần nhất</span>
            </div>
            <div class="max-h-28 overflow-y-auto space-y-0.5 font-mono text-[10.5px]">
              ${(s.trace || []).length === 0
                ? `<div class="text-slate-500">Chưa chạy xung nào. Bấm Step 1 T-State hoặc Auto Run để theo dõi từng chu kỳ!</div>`
                : (s.trace || []).slice(-8).reverse().map(tr => `<div class="text-slate-300 truncate"><span class="text-sky-400">#${tr.cycle}</span> ${phSimEsc(tr.log)}</div>`).join('')}
            </div>
          </div>
        </div>

        <!-- Right 5 cols: Mini-Assembler + Batch Assembler + Editable SRAM 6264 -->
        <div class="lg:col-span-5 bg-slate-900 border border-slate-800 rounded-2xl p-4 flex flex-col gap-2.5">
          <div class="flex items-center justify-between">
            <span class="font-bold text-sm text-white">SRAM 6264 (16 Byte SAP-1)</span>
            <span class="text-[11px] ${s.mode === 'PROG' ? 'text-amber-300 font-semibold' : 'text-slate-400'}">${s.mode === 'PROG' ? 'Đang mở nạp (PROG=0)' : 'Chuyển PROG=0 để sửa'}</span>
          </div>
          ${s.mode === 'PROG' ? `
            <div class="bg-amber-950/25 border border-amber-500/35 rounded-xl p-2.5 flex flex-wrap items-center gap-1.5 text-xs">
              <div class="flex items-center justify-between w-full">
                <span class="text-[11px] font-bold text-amber-300">Mini-Assembler nạp nhanh vào 6264:</span>
                <button type="button" onclick="phSap1UiAction('toggleBatchAsm')" class="text-[10px] px-2 py-0.5 rounded bg-slate-900 hover:bg-slate-800 text-sky-300 border border-sky-500/35 font-semibold">${s.batchAsmOpen ? 'Ẩn code nhiều dòng' : '+ Code nhiều dòng'}</button>
              </div>
              <select id="phAsmAddr" class="bg-slate-950 border border-slate-700 rounded px-1.5 py-1 text-white font-mono">
                ${Array.from({ length: 16 }, (_, i) => `<option value="${i}" ${(s.asmAddr ?? 0) === i ? 'selected' : ''}>Ô ${i} (${phHex2(i).slice(1)}h)</option>`).join('')}
              </select>
              <select id="phAsmOp" class="bg-slate-950 border border-slate-700 rounded px-1.5 py-1 text-sky-300 font-mono">
                ${PH_SAP1_OPCODES.map(o => `<option value="${o.code.toString(16)}" ${String(s.asmOp ?? '1') === o.code.toString(16) ? 'selected' : ''}>${o.mnem} (${o.code.toString(16).toUpperCase()}h)</option>`).join('')}
                <option value="DATA" ${s.asmOp === 'DATA' ? 'selected' : ''}>DATA (0–255)</option>
              </select>
              <input id="phAsmArg" type="number" min="0" max="255" value="${s.asmArg ?? 14}" class="w-16 bg-slate-950 border border-slate-700 rounded px-1.5 py-1 font-mono text-white" title="Địa chỉ 0-15 hoặc số 0-255">
              <button type="button" onclick="phSap1UiAction('assemble')" class="px-2.5 py-1 rounded bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold ml-auto">Nạp ô</button>
              ${s.batchAsmOpen ? `
                <div class="w-full pt-2 mt-1 border-t border-amber-500/25 flex flex-col gap-1.5">
                  <textarea id="phSap1BatchAsmText" rows="5" placeholder="LDA 14&#10;ADD 15&#10;OUT&#10;HLT&#10;@14 14&#10;@15 28"
                    class="w-full bg-slate-950 border border-slate-700 rounded-lg p-2 font-mono text-[11px] text-emerald-200 focus:outline-none focus:border-amber-400">${phSimEsc(s.batchAsmText || '')}</textarea>
                  <div class="flex items-center justify-between gap-2">
                    <span class="text-[10px] text-slate-400">Hỗ trợ: LDA/ADD/SUB/STA/LDI/JMP/JC/JZ/AND/OR/XOR/NOT/SHL/OUT/HLT, DATA, @addr val</span>
                    <button type="button" onclick="phSap1UiAction('assembleBatch')" class="px-2.5 py-1 rounded bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-[11px] shrink-0">Biên dịch & Nạp RAM</button>
                  </div>
                </div>
              ` : ''}
            </div>
          ` : ''}
          <div class="grid grid-cols-2 gap-1.5 max-h-[380px] overflow-y-auto pr-1" data-ph-scroll-id="sap1RamGrid">
            ${s.ram.map((val, idx) => {
              const isPc = s.pc === idx;
              const isMar = s.mar === idx;
              return `
                <div class="flex items-center justify-between gap-1.5 px-2 py-1.5 rounded-lg border text-xs font-mono ${isPc ? 'bg-sky-950/60 border-sky-400' : isMar ? 'bg-emerald-950/30 border-emerald-500/40' : 'bg-slate-950 border-slate-800'}">
                  <span class="text-slate-400 w-6">${phHex2(idx).slice(1)}:</span>
                  <input type="text" maxlength="2" value="${phHex2(val)}" ${s.mode !== 'PROG' ? 'readonly' : ''}
                    onchange="phSap1UiAction('editRam',${idx},this.value)"
                    class="w-9 bg-slate-900 border ${s.mode === 'PROG' ? 'border-amber-500/50 text-amber-200' : 'border-slate-800 text-white'} rounded px-1 py-0.5 text-center uppercase focus:outline-none">
                  <span class="text-[11px] text-sky-300 flex-1 text-right truncate">${phSimEsc(phSap1FormatWord(val))}</span>
                </div>
              `;
            }).join('')}
          </div>
        </div>
      </div>
    </div>
  `;
}

function phRenderSap1SimInner() {
  const s = _phSap1Sim;
  return `
    <div class="flex flex-col gap-4">
      <!-- Top Control Deck (kept stable while dragging Hz slider or running Auto Clock) -->
      <div class="bg-slate-900 border border-slate-800 rounded-2xl p-4 flex flex-col gap-3">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 class="font-bold text-base text-white flex items-center gap-2">
              <i data-lucide="cpu" class="w-5 h-5 text-sky-400"></i>
              <span>Giả lập Kiến trúc CPU SAP-1 Custom (8-bit TTL + SRAM 6264)</span>
            </h3>
            <p class="text-xs text-slate-400 mt-0.5">Kiểm tra Fetch–Decode–Execute, thanh ghi, cờ Carry/Zero & nạp lệnh Assembly trước khi cắm dây breadboard.</p>
          </div>
          <div class="flex flex-wrap gap-1.5">
            ${Object.entries(PH_SAP1_PRESETS).map(([k, p]) => `
              <button type="button" onclick="phSap1LoadPreset('${k}')" class="px-2.5 py-1 rounded-lg text-xs font-semibold border transition ${s.presetKey === k ? 'bg-sky-600 text-white border-sky-400' : 'bg-slate-950 text-slate-300 border-slate-700 hover:border-slate-500'}">${phSimEsc(p.title.split(':')[0])}: ${phSimEsc(p.title.split(':')[1] || '')}</button>
            `).join('')}
          </div>
        </div>

        <div class="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-800">
          <div class="inline-flex rounded-lg bg-slate-950 border border-slate-700 p-0.5">
            <button type="button" onclick="phSap1UiAction('setMode','PROG')" class="px-2.5 py-1 rounded text-xs font-bold ${s.mode === 'PROG' ? 'bg-amber-500 text-slate-950' : 'text-slate-400'}">PROG = 0 (Nạp RAM)</button>
            <button type="button" onclick="phSap1UiAction('setMode','RUN')" class="px-2.5 py-1 rounded text-xs font-bold ${s.mode === 'RUN' ? 'bg-emerald-500 text-slate-950' : 'text-slate-400'}">RUN = 1 (Chạy CPU)</button>
          </div>
          <button type="button" onclick="phSap1UiAction('stepT')" class="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-white border border-slate-600 text-xs font-semibold">Step 1 T-State</button>
          <button type="button" onclick="phSap1UiAction('stepI')" class="px-3 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-500 text-white text-xs font-semibold">Step 1 Lệnh</button>
          <button id="phSap1AutoBtn" type="button" onclick="phSap1UiAction('toggleAuto')" class="px-3 py-1.5 rounded-lg ${s.autoRun ? 'bg-rose-600 hover:bg-rose-500 text-white' : 'bg-emerald-600 hover:bg-emerald-500 text-white'} text-xs font-bold">${s.autoRun ? '⏸ Dừng Auto' : '▶ Auto Run'}</button>
          <button type="button" onclick="phSap1Reset(true)" class="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-xs">Reset PC/Reg</button>
          <label class="flex items-center gap-1.5 text-xs text-slate-300 ml-auto">Clock:
            <input id="phSap1HzSlider" type="range" min="1" max="20" value="${s.hz}" oninput="phSap1UiAction('setHz',this.value)" class="w-20 accent-emerald-500">
            <span id="phSap1HzVal" class="font-mono text-emerald-300 w-10">${s.hz} Hz</span>
          </label>
        </div>
      </div>

      <div id="phSap1LiveBody">${phRenderSap1LiveBodyHtml()}</div>
    </div>
  `;
}

// =========================================================================
// PART 3: MODULAR ANALOG COMPUTER RK4 ODE + ZOYI ZT-703S SCOPE & DMM 25,000
// =========================================================================
const PH_ANALOG_PRESETS = {
  newton_rc: {
    level: 'Cấp 1', name: 'Newton Làm nguội / Mạch RC',
    eq: 'dX/dt = -k·X', ch1Label: 'X(t)', ch2Label: 'dX/dt',
    params: [{ id: 'k', label: 'Độ rã k', min: 0.2, max: 3.0, step: 0.1, def: 1.0 }],
    ic: [9.0, -9.0], xyDefault: false, gainScale: 1.0,
    deriv(s, p) { const k = p.k ?? 1.0; return [-k * s[0], -k * s[1]]; }
  },
  rlc_2nd: {
    level: 'Cấp 2', name: 'Dao động Điều hòa / RLC Bậc 2',
    eq: 'dX/dt = Y,  dY/dt = -ω²X - 2ζωY', ch1Label: 'Vị trí X', ch2Label: 'Vận tốc Y',
    params: [
      { id: 'w', label: 'Tần số ω', min: 0.5, max: 4.0, step: 0.1, def: 2.0 },
      { id: 'zeta', label: 'Tắt dần ζ', min: 0.0, max: 0.6, step: 0.02, def: 0.04 }
    ],
    ic: [8.0, 0.0], xyDefault: true, gainScale: 1.0,
    deriv(s, p) { const w = p.w ?? 2.0, z = p.zeta ?? 0.04; return [s[1], -w * w * s[0] - 2 * z * w * s[1]]; }
  },
  coupled_beats: {
    level: 'Cấp 2+', name: 'Phách Giao thoa 2 Dao động ghép đôi',
    eq: '2 con lắc ghép lò xo κ (X1, V1, X2, V2)', ch1Label: 'X1 (Con lắc 1)', ch2Label: 'X2 (Con lắc 2)',
    params: [
      { id: 'w', label: 'ω₀', min: 1.0, max: 3.5, step: 0.1, def: 2.2 },
      { id: 'k', label: 'Khớp nối κ', min: 0.1, max: 1.5, step: 0.05, def: 0.45 }
    ],
    ic: [7.5, 0.0, 0.0, 0.0], xyDefault: false, gainScale: 1.0,
    deriv(s, p) {
      const w = p.w ?? 2.2, k = p.k ?? 0.45;
      return [s[1], -w * w * s[0] + k * (s[2] - s[0]), s[3], -w * w * s[2] + k * (s[0] - s[2])];
    },
    readCh2(s) { return s[2]; }
  },
  coulomb: {
    level: 'Cấp 3', name: 'Ma sát khô Coulomb (LM311 + MUX)',
    eq: 'dX/dt = V,  dV/dt = -ω²X - μ·sign(V)', ch1Label: 'X(t)', ch2Label: 'V(t)',
    params: [
      { id: 'w', label: 'ω', min: 0.8, max: 3.0, step: 0.1, def: 1.8 },
      { id: 'mu', label: 'Ma sát μ', min: 0.1, max: 2.0, step: 0.1, def: 0.55 }
    ],
    ic: [8.5, 0.0], xyDefault: true, gainScale: 1.0,
    deriv(s, p) {
      const w = p.w ?? 1.8, mu = p.mu ?? 0.55;
      const sgn = Math.abs(s[1]) < 0.08 ? (s[1] / 0.08) : Math.sign(s[1]);
      return [s[1], -w * w * s[0] - mu * sgn];
    }
  },
  bouncing_ball: {
    level: 'Cấp 4', name: 'Quả bóng nảy 2D (LM311 Đảo xung)',
    eq: 'dY/dt = Vy, dVy/dt = -g + xung nảy tường sàn', ch1Label: 'Ngang X', ch2Label: 'Cao Y',
    params: [
      { id: 'g', label: 'Trọng lực g', min: 1.5, max: 6.0, step: 0.2, def: 3.6 },
      { id: 'e', label: 'Độ nảy e', min: 0.5, max: 0.98, step: 0.02, def: 0.88 }
    ],
    ic: [-8.0, 2.2, 6.0, 0.0], xyDefault: true, gainScale: 1.0,
    deriv(s, p) {
      const g = p.g ?? 3.6;
      return [s[1], 0.0, s[3], -g];
    },
    postStep(s, p) {
      const e = p.e ?? 0.88;
      if (s[2] <= -6.0 && s[3] < 0) { s[2] = -6.0; s[3] = -e * s[3]; }
      if (s[0] >= 8.5 && s[1] > 0) { s[0] = 8.5; s[1] = -s[1]; }
      if (s[0] <= -8.5 && s[1] < 0) { s[0] = -8.5; s[1] = -s[1]; }
    },
    readCh2(s) { return s[2]; }
  },
  chua: {
    level: 'Cấp 5', name: 'Mạch Hỗn loạn Chua (Double Scroll)',
    eq: 'dx=α(y-x-f(x)), dy=x-y+z, dz=-βy', ch1Label: 'VC1 (X)', ch2Label: 'VC2 (Y)',
    params: [
      { id: 'alpha', label: 'α (Slope)', min: 6.0, max: 12.0, step: 0.2, def: 9.6 },
      { id: 'beta', label: 'β (Cuộn cảm)', min: 12.0, max: 18.0, step: 0.2, def: 14.87 }
    ],
    ic: [0.5, 0.0, -0.3], xyDefault: true, gainScale: 2.2,
    deriv(s, p) {
      const alpha = p.alpha ?? 9.6, beta = p.beta ?? 14.87;
      const m0 = -1.143, m1 = -0.714;
      const x = s[0] / 2.2, y = s[1] / 2.2, z = s[2] / 2.2;
      const fx = m1 * x + 0.5 * (m0 - m1) * (Math.abs(x + 1) - Math.abs(x - 1));
      return [alpha * (y - x - fx) * 2.2, (x - y + z) * 2.2, (-beta * y) * 2.2];
    }
  },
  lorenz: {
    level: 'Cấp 6', name: 'Bướm Lorenz 3D (2× AD633JN)',
    eq: 'dX=σ(Y-X), dY=X(ρ-Z)-Y, dZ=XY-βZ (Scaled ±8V)', ch1Label: 'X (Cánh trái/phải)', ch2Label: 'Z (Chiều cao)',
    params: [
      { id: 'rho', label: 'ρ (Rayleigh)', min: 18, max: 35, step: 0.5, def: 28.0 },
      { id: 'sigma', label: 'σ (Prandtl)', min: 6, max: 14, step: 0.5, def: 10.0 }
    ],
    ic: [1.5, 1.5, 3.0], xyDefault: true, gainScale: 1.0,
    deriv(s, p) {
      // Scaled 1 unit = 0.25V so attractor orbits ~[-7V..+8V] cleanly within ±12V rails
      const sc = 4.0;
      const x = s[0] * sc, y = s[1] * sc, z = s[2] * sc + 16;
      const sig = p.sigma ?? 10.0, rho = p.rho ?? 28.0, bet = 8 / 3;
      const dx = sig * (y - x), dy = x * (rho - z) - y, dz = x * y - bet * z;
      return [dx / (sc * 6.0), dy / (sc * 6.0), dz / (sc * 6.0)];
    },
    readCh2(s) { return s[2] - 2.0; }
  },
  vdp_ecg: {
    level: 'Cấp 7', name: 'Van der Pol Oscillator (Xung Nhịp tim ECG)',
    eq: 'dX/dt = Y,  dY/dt = μ(1 - 0.15X²)Y - X', ch1Label: 'Điện thế X', ch2Label: 'Tốc độ Y',
    params: [
      { id: 'mu', label: 'Phi tuyến μ', min: 0.2, max: 3.5, step: 0.1, def: 2.2 }
    ],
    ic: [2.0, 0.0], xyDefault: false, gainScale: 1.0,
    deriv(s, p) {
      const mu = p.mu ?? 2.2;
      return [s[1], mu * (1 - 0.15 * s[0] * s[0]) * s[1] - s[0]];
    }
  },
  henon_heiles: {
    level: 'Cấp 7', name: 'Thiên thể Hénon–Heiles (Hamiltonian)',
    eq: '2× AD633JN: px=-x-2λxy, py=-y-λ(x²-y²)', ch1Label: 'Quỹ đạo X', ch2Label: 'Quỹ đạo Y',
    params: [
      { id: 'lam', label: 'Nhiễu loạn λ', min: 0.05, max: 0.35, step: 0.01, def: 0.18 }
    ],
    ic: [0.0, 3.6, 2.2, 2.8], xyDefault: true, gainScale: 1.0,
    deriv(s, p) {
      const l = p.lam ?? 0.18;
      return [s[1], -s[0] - 2 * l * s[0] * s[2], s[3], -s[2] - l * (s[0] * s[0] - s[2] * s[2])];
    },
    readCh2(s) { return s[2]; }
  }
};

function phAnalogChannelNames(presetKey) {
  const map = {
    newton_rc: ['X(t)', 'dX/dt'],
    rlc_2nd: ['X (Vị trí)', 'Y (Vận tốc)'],
    coupled_beats: ['X1', 'V1', 'X2', 'V2'],
    coulomb: ['X(t)', 'V(t)'],
    bouncing_ball: ['X (Ngang)', 'Vx', 'Y (Cao)', 'Vy'],
    chua: ['VC1 (X)', 'VC2 (Y)', 'IL (Z)'],
    lorenz: ['X', 'Y', 'Z (Scaled)'],
    vdp_ecg: ['X (ECG)', 'Y (dX/dt)'],
    henon_heiles: ['X', 'Px', 'Y', 'Py']
  };
  return map[presetKey] || ['CH1', 'CH2'];
}

function phAnalogChannelValue(s, idx) {
  if (!s || !Array.isArray(s.state)) return 0;
  const i = Math.max(0, Math.min(s.state.length - 1, idx || 0));
  return (s.presetKey === 'lorenz' && i === 2) ? ((s.state[2] ?? 0) - 2.0) : (s.state[i] ?? 0);
}

function phAnalogReadChannels(s) {
  const pre = PH_ANALOG_PRESETS[s.presetKey] || PH_ANALOG_PRESETS.chua;
  const n = s.state.length;
  const i1 = Math.max(0, Math.min(n - 1, s.ch1Idx ?? 0));
  const i2 = Math.max(0, Math.min(n - 1, s.ch2Idx ?? (typeof pre.readCh2 === 'function' ? Math.min(2, n - 1) : Math.min(1, n - 1))));
  const v1 = phAnalogChannelValue(s, i1);
  const v2 = phAnalogChannelValue(s, i2);
  return { ch1: v1, ch2: v2, i1, i2 };
}

function phAnalogInitState(presetKey = 'chua') {
  const pre = PH_ANALOG_PRESETS[presetKey] || PH_ANALOG_PRESETS.chua;
  const params = {};
  (pre.params || []).forEach(pr => { params[pr.id] = pr.def; });
  const defaultCh2 = typeof pre.readCh2 === 'function' ? Math.min(2, pre.ic.length - 1) : Math.min(1, pre.ic.length - 1);
  return {
    presetKey,
    intMode: 'OP', // 'IC' | 'OP' | 'HOLD'
    capMode: '100nF', // '10nF' | '100nF' | '1uF'
    scopeMode: pre.xyDefault ? 'XY' : 'YT', // 'YT' | 'XY'
    vDiv: 2.5, // 1.0 | 2.5 | 5.0 V/div
    paused: false,
    ch1Idx: 0,
    ch2Idx: defaultCh2,
    running: true,
    t: 0,
    state: pre.ic.slice(),
    params,
    vicOffset: 0,
    satWarning: false,
    history: []
  };
}

let _phAnalogSim = phAnalogInitState('chua');

function phAnalogStepRk4(sim, h = 0.02) {
  const s = sim || _phAnalogSim;
  const pre = PH_ANALOG_PRESETS[s.presetKey] || PH_ANALOG_PRESETS.chua;
  if (s.intMode === 'IC') {
    s.t = 0;
    s.state = pre.ic.map((v, i) => i === 0 ? Math.max(-12, Math.min(12, v + (s.vicOffset || 0))) : v);
    s.satWarning = false;
    return s;
  }
  if (s.intMode === 'HOLD') return s;

  const n = s.state.length;
  const clampV = (arr) => {
    for (let i = 0; i < n; i++) {
      if (!Number.isFinite(arr[i])) arr[i] = 0;
      if (arr[i] > 12.5) { arr[i] = 12.5; s.satWarning = true; }
      else if (arr[i] < -12.5) { arr[i] = -12.5; s.satWarning = true; }
    }
    return arr;
  };

  const k1 = pre.deriv(s.state, s.params);
  const y2 = s.state.map((v, i) => v + 0.5 * h * k1[i]);
  const k2 = pre.deriv(y2, s.params);
  const y3 = s.state.map((v, i) => v + 0.5 * h * k2[i]);
  const k3 = pre.deriv(y3, s.params);
  const y4 = s.state.map((v, i) => v + h * k3[i]);
  const k4 = pre.deriv(y4, s.params);

  let sat = false;
  for (let i = 0; i < n; i++) {
    s.state[i] += (h / 6) * (k1[i] + 2 * k2[i] + 2 * k3[i] + k4[i]);
    if (!Number.isFinite(s.state[i]) || Math.abs(s.state[i]) >= 11.8) sat = true;
  }
  clampV(s.state);
  if (typeof pre.postStep === 'function') pre.postStep(s.state, s.params);
  s.satWarning = sat;
  s.t += h;

  const { ch1, ch2 } = phAnalogReadChannels(s);
  s.history.push({ ch1, ch2, t: s.t });
  if (s.history.length > 900) s.history.shift();
  return s;
}

function phAnalogDrawCanvas() {
  const canvas = document.getElementById('phAnalogScopeCanvas');
  if (!canvas || typeof canvas.getContext !== 'function') return;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const rectW = canvas.clientWidth || 640;
  const rectH = canvas.clientHeight || 320;
  const dpr = Math.min(2, typeof window !== 'undefined' ? (window.devicePixelRatio || 1) : 1);
  if (canvas.width !== Math.round(rectW * dpr) || canvas.height !== Math.round(rectH * dpr)) {
    canvas.width = Math.round(rectW * dpr);
    canvas.height = Math.round(rectH * dpr);
  }
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

  // Dark ZOYI ZT-703S Graticule
  ctx.fillStyle = '#050912';
  ctx.fillRect(0, 0, rectW, rectH);
  ctx.strokeStyle = '#172338';
  ctx.lineWidth = 1;
  const cols = 10, rows = 8;
  for (let i = 1; i < cols; i++) {
    const x = (rectW / cols) * i;
    ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, rectH); ctx.stroke();
  }
  for (let j = 1; j < rows; j++) {
    const y = (rectH / rows) * j;
    ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(rectW, y); ctx.stroke();
  }
  // Center Crosshair
  ctx.strokeStyle = '#283955';
  ctx.beginPath(); ctx.moveTo(0, rectH / 2); ctx.lineTo(rectW, rectH / 2); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(rectW / 2, 0); ctx.lineTo(rectW / 2, rectH); ctx.stroke();

  const s = _phAnalogSim;
  const pre = PH_ANALOG_PRESETS[s.presetKey] || PH_ANALOG_PRESETS.chua;
  const chNames = phAnalogChannelNames(s.presetKey);
  const { ch1, ch2, i1, i2 } = phAnalogReadChannels(s);
  const pts = s.history;
  const vDiv = s.vDiv || 2.5;
  const maxV = vDiv * 4.0; // 4 divisions each half -> ±4V, ±10V, or ±20V
  const scaleY = (rectH * 0.5) / maxV;
  const cy = rectH / 2;

  if (s.scopeMode === 'XY') {
    const scaleX = (rectW * 0.44) / maxV;
    const scaleYxy = (rectH * 0.46) / maxV;
    const cx = rectW / 2;
    const total = pts.length;
    if (total >= 2) {
      for (let i = 1; i < total; i++) {
        const alpha = Math.max(0.08, i / total);
        ctx.strokeStyle = `rgba(56, 189, 248, ${alpha.toFixed(2)})`;
        ctx.lineWidth = i > total - 40 ? 2.2 : 1.4;
        ctx.beginPath();
        ctx.moveTo(cx + pts[i - 1].ch1 * scaleX, cy - pts[i - 1].ch2 * scaleYxy);
        ctx.lineTo(cx + pts[i].ch1 * scaleX, cy - pts[i].ch2 * scaleYxy);
        ctx.stroke();
      }
    }
    const px = total >= 1 ? pts[total - 1].ch1 : ch1;
    const py = total >= 1 ? pts[total - 1].ch2 : ch2;
    ctx.fillStyle = s.intMode === 'IC' ? '#f59e0b' : '#34d399';
    ctx.beginPath();
    ctx.arc(cx + px * scaleX, cy - py * scaleYxy, s.intMode === 'IC' ? 5.5 : 4, 0, Math.PI * 2);
    ctx.fill();
  } else {
    if (pts.length >= 2) {
      const slice = pts.slice(-340);
      const dx = rectW / Math.max(1, slice.length - 1);
      ctx.strokeStyle = '#facc15';
      ctx.lineWidth = 2;
      ctx.beginPath();
      slice.forEach((p, i) => {
        const x = i * dx, y = cy - p.ch1 * scaleY;
        if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      });
      ctx.stroke();
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      slice.forEach((p, i) => {
        const x = i * dx, y = cy - p.ch2 * scaleY;
        if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      });
      ctx.stroke();
    } else {
      // Static DC operating lines (e.g. IC mode)
      ctx.strokeStyle = '#facc15';
      ctx.lineWidth = 1.8;
      ctx.beginPath(); ctx.moveTo(0, cy - ch1 * scaleY); ctx.lineTo(rectW, cy - ch1 * scaleY); ctx.stroke();
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 1.8;
      ctx.beginPath(); ctx.moveTo(0, cy - ch2 * scaleY); ctx.lineTo(rectW, cy - ch2 * scaleY); ctx.stroke();
    }
  }

  // On-Canvas HUD Legend & Axis Scale (included in saved PNG!)
  if (typeof ctx.fillText === 'function') {
    ctx.font = 'bold 11px monospace';
    ctx.fillStyle = 'rgba(15, 23, 42, 0.78)';
    ctx.fillRect(8, 6, Math.min(rectW - 16, 310), 20);
    ctx.fillStyle = '#e2e8f0';
    ctx.fillText(`${pre.level}: ${pre.name.split('(')[0].trim().slice(0, 26)} [${s.scopeMode} • ${vDiv}V/div]`, 14, 20);

    ctx.fillStyle = 'rgba(15, 23, 42, 0.78)';
    ctx.fillRect(rectW - 220, 6, 212, 34);
    ctx.fillStyle = '#facc15';
    ctx.fillText(`CH1 ${chNames[i1] || 'CH1'}: ${ch1 >= 0 ? '+' : ''}${ch1.toFixed(2)}V`, rectW - 212, 20);
    ctx.fillStyle = '#38bdf8';
    ctx.fillText(`CH2 ${chNames[i2] || 'CH2'}: ${ch2 >= 0 ? '+' : ''}${ch2.toFixed(2)}V`, rectW - 212, 35);

    ctx.font = '10px monospace';
    ctx.fillStyle = '#64748b';
    ctx.fillText(`+${maxV.toFixed(0)}V`, 6, 38);
    ctx.fillText('0V', 6, cy - 3);
    ctx.fillText(`-${maxV.toFixed(0)}V`, 6, rectH - 6);
  }
}

function phAnalogUpdateTelemetryDom() {
  const s = _phAnalogSim;
  const chNames = phAnalogChannelNames(s.presetKey);
  const { ch1, ch2, i1, i2 } = phAnalogReadChannels(s);
  const dmmEl = document.getElementById('phAnalogDmmReadout');
  const dmm1 = document.getElementById('phAnalogDmmCh1');
  const dmm2 = document.getElementById('phAnalogDmmCh2');
  const statsEl = document.getElementById('phAnalogStatsReadout');
  const satEl = document.getElementById('phAnalogSatAlert');

  if (dmmEl) {
    dmmEl.textContent = `CH1 (${chNames[i1] || 'CH1'}): ${ch1 >= 0 ? '+' : ''}${ch1.toFixed(3)} V  |  CH2 (${chNames[i2] || 'CH2'}): ${ch2 >= 0 ? '+' : ''}${ch2.toFixed(3)} V  |  t = ${s.t.toFixed(2)} s`;
  }
  if (dmm1) dmm1.textContent = `CH1 (${chNames[i1] || 'CH1'}): ${ch1 >= 0 ? '+' : ''}${ch1.toFixed(4)} V`;
  if (dmm2) dmm2.textContent = `CH2 (${chNames[i2] || 'CH2'}): ${ch2 >= 0 ? '+' : ''}${ch2.toFixed(4)} V`;
  if (statsEl && s.history.length > 1) {
    const win = s.history.slice(-240);
    let min1 = Infinity, max1 = -Infinity, min2 = Infinity, max2 = -Infinity;
    for (let k = 0; k < win.length; k++) {
      if (win[k].ch1 < min1) min1 = win[k].ch1;
      if (win[k].ch1 > max1) max1 = win[k].ch1;
      if (win[k].ch2 < min2) min2 = win[k].ch2;
      if (win[k].ch2 > max2) max2 = win[k].ch2;
    }
    statsEl.textContent = `CH1 Vpp=${(max1 - min1).toFixed(2)}V [${min1.toFixed(1)}, ${max1.toFixed(1)}] • CH2 Vpp=${(max2 - min2).toFixed(2)}V [${min2.toFixed(1)}, ${max2.toFixed(1)}]`;
  }
  if (satEl) {
    satEl.classList.toggle('hidden', !s.satWarning);
  }
}

function phStartAnalogLoop() {
  if (_phAnalogRaf !== null && typeof cancelAnimationFrame === 'function') {
    cancelAnimationFrame(_phAnalogRaf);
    _phAnalogRaf = null;
  }
  _phAnalogSim.running = true;
  const tick = () => {
    if (!_phAnalogSim.running || _phAnalogSim.paused || phSimSubMode !== 'arch' || (typeof phSubTab !== 'undefined' && phSubTab !== 'sim') || (typeof phActiveProjectId !== 'undefined' && phActiveProjectId !== 'analog_comp')) {
      _phAnalogRaf = null;
      return;
    }
    const subSteps = _phAnalogSim.capMode === '10nF' ? 6 : _phAnalogSim.capMode === '1uF' ? 1 : 3;
    const h = _phAnalogSim.capMode === '1uF' ? 0.008 : 0.016;
    for (let i = 0; i < subSteps; i++) phAnalogStepRk4(_phAnalogSim, h);
    phAnalogDrawCanvas();
    phAnalogUpdateTelemetryDom();
    if (typeof requestAnimationFrame === 'function') {
      _phAnalogRaf = requestAnimationFrame(tick);
    }
  };
  if (_phAnalogSim.paused) {
    phAnalogDrawCanvas();
    phAnalogUpdateTelemetryDom();
    return;
  }
  if (typeof requestAnimationFrame === 'function') {
    _phAnalogRaf = requestAnimationFrame(tick);
  } else {
    phAnalogStepRk4(_phAnalogSim, 0.016);
  }
}

function phAnalogSavePng() {
  const canvas = document.getElementById('phAnalogScopeCanvas');
  if (!canvas || typeof canvas.toDataURL !== 'function' || typeof document === 'undefined') return;
  const a = document.createElement('a');
  a.href = canvas.toDataURL('image/png');
  a.download = `analog_${_phAnalogSim.presetKey}_${_phAnalogSim.scopeMode}.png`;
  a.click();
}

function phAnalogUiAction(action, a1, a2) {
  const s = _phAnalogSim;
  if (action === 'preset') {
    const cap = s.capMode;
    _phAnalogSim = phAnalogInitState(a1);
    _phAnalogSim.capMode = cap;
    for (let i = 0; i < 60; i++) phAnalogStepRk4(_phAnalogSim, 0.016);
    phAnalogRefreshDom();
    phStartAnalogLoop();
    return;
  }
  if (action === 'param') {
    s.params[a1] = Number(a2);
    const el = document.getElementById(`phAnalogParamVal_${a1}`);
    if (el) el.textContent = Number(s.params[a1]).toFixed(2);
    return;
  }
  if (action === 'vic') {
    s.vicOffset = Number(a1);
    const el = document.getElementById('phAnalogVicVal');
    if (el) el.textContent = `${s.vicOffset >= 0 ? '+' : ''}${s.vicOffset.toFixed(1)}V`;
    if (s.intMode === 'IC') {
      phAnalogStepRk4(s, 0.016);
      phAnalogDrawCanvas();
      phAnalogUpdateTelemetryDom();
    }
    return;
  }
  if (action === 'intMode') {
    s.intMode = a1;
    if (a1 === 'IC') {
      s.history = [];
      phAnalogStepRk4(s, 0.016);
    } else if (a1 === 'OP') {
      s.paused = false;
      phAnalogRefreshDom();
      phStartAnalogLoop();
      return;
    }
  } else if (action === 'capMode') {
    s.capMode = a1;
  } else if (action === 'vDiv') {
    s.vDiv = Number(a1) || 2.5;
  } else if (action === 'togglePause') {
    s.paused = !s.paused;
    phAnalogRefreshDom();
    if (!s.paused) phStartAnalogLoop();
    return;
  } else if (action === 'scopeMode') {
    s.scopeMode = a1;
  } else if (action === 'ch1') {
    s.ch1Idx = Number(a1) || 0;
    s.history = [];
  } else if (action === 'ch2') {
    s.ch2Idx = Number(a1) || 0;
    s.history = [];
  } else if (action === 'clearTrace') {
    s.history = [];
    s.intMode = 'IC';
    phAnalogStepRk4(s, 0.016);
    s.intMode = 'OP';
    s.paused = false;
    phAnalogRefreshDom();
    phStartAnalogLoop();
    return;
  }
  phAnalogRefreshDom();
}

function phAnalogRefreshDom() {
  const mount = document.getElementById('phSimRootMount');
  if (!mount) return;
  mount.innerHTML = phRenderAnalogSimInner();
  if (typeof lucide !== 'undefined') lucide.createIcons();
  phAnalogDrawCanvas();
  phAnalogUpdateTelemetryDom();
}

function phRenderAnalogSimInner() {
  const s = _phAnalogSim;
  const pre = PH_ANALOG_PRESETS[s.presetKey] || PH_ANALOG_PRESETS.chua;
  const chNames = phAnalogChannelNames(s.presetKey);
  const { ch1, ch2, i1, i2 } = phAnalogReadChannels(s);

  return `
    <div class="flex flex-col gap-4">
      <div class="bg-slate-900 border border-slate-800 rounded-2xl p-4 flex flex-col gap-3">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 class="font-bold text-base text-white flex items-center gap-2">
              <i data-lucide="activity" class="w-5 h-5 text-violet-400"></i>
              <span>Giả lập Máy tính Analog RK4 & Dao động ký ZOYI ZT-703S</span>
            </h3>
            <p class="text-xs text-slate-400 mt-0.5">${phSimEsc(pre.level)} — <b>${phSimEsc(pre.name)}</b>: <span class="font-mono text-sky-300">${phSimEsc(pre.eq)}</span></p>
          </div>
          <div id="phAnalogSatAlert" class="${s.satWarning ? '' : 'hidden'} px-2.5 py-1 rounded-lg bg-rose-600/20 border border-rose-500 text-rose-300 text-xs font-bold">
            ⚠️ BÃO HÒA ±12.5V (TL074 Rail Clamp)
          </div>
        </div>

        <div class="flex flex-wrap gap-1.5">
          ${Object.entries(PH_ANALOG_PRESETS).map(([k, p]) => `
            <button type="button" onclick="phAnalogUiAction('preset','${k}')"
              class="px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition ${s.presetKey === k ? 'bg-violet-600 text-white border-violet-400' : 'bg-slate-950 text-slate-300 border-slate-700 hover:border-slate-500'}">${phSimEsc(p.level)}: ${phSimEsc(p.name.split('(')[0].trim())}</button>
          `).join('')}
        </div>

        <div class="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-800">
          <div class="inline-flex rounded-lg bg-slate-950 border border-slate-700 p-0.5">
            ${['IC', 'OP', 'HOLD'].map(m => `
              <button type="button" onclick="phAnalogUiAction('intMode','${m}')" class="px-2.5 py-1 rounded text-xs font-bold ${s.intMode === m ? 'bg-violet-500 text-white' : 'text-slate-400'}">${m}</button>
            `).join('')}
          </div>
          <div class="inline-flex rounded-lg bg-slate-950 border border-slate-700 p-0.5">
            ${['10nF', '100nF', '1uF'].map(c => `
              <button type="button" onclick="phAnalogUiAction('capMode','${c}')" class="px-2 py-1 rounded text-xs font-mono ${s.capMode === c ? 'bg-sky-600 text-white font-bold' : 'text-slate-400'}">${c === '1uF' ? '1µF' : c}</button>
            `).join('')}
          </div>
          <div class="inline-flex rounded-lg bg-slate-950 border border-slate-700 p-0.5">
            <button type="button" onclick="phAnalogUiAction('scopeMode','YT')" class="px-2.5 py-1 rounded text-xs font-bold ${s.scopeMode === 'YT' ? 'bg-emerald-600 text-white' : 'text-slate-400'}">Scope Y-T</button>
            <button type="button" onclick="phAnalogUiAction('scopeMode','XY')" class="px-2.5 py-1 rounded text-xs font-bold ${s.scopeMode === 'XY' ? 'bg-emerald-600 text-white' : 'text-slate-400'}">Scope X-Y + Afterglow</button>
          </div>
          <div class="inline-flex rounded-lg bg-slate-950 border border-slate-700 p-0.5" title="Độ nhạy thang đo V/div">
            ${[1, 2.5, 5].map(vd => `
              <button type="button" onclick="phAnalogUiAction('vDiv',${vd})" class="px-2 py-1 rounded text-[11px] font-mono ${(s.vDiv || 2.5) === vd ? 'bg-amber-500 text-slate-950 font-bold' : 'text-slate-400'}">${vd}V/d</button>
            `).join('')}
          </div>
          <div class="flex items-center gap-1.5 text-xs">
            <select onchange="phAnalogUiAction('ch1',this.value)" class="bg-slate-950 border border-amber-500/40 rounded px-1.5 py-1 text-amber-300 font-mono" title="Chọn trục CH1">
              ${chNames.map((nm, idx) => `<option value="${idx}" ${i1 === idx ? 'selected' : ''}>CH1: ${phSimEsc(nm)}</option>`).join('')}
            </select>
            <select onchange="phAnalogUiAction('ch2',this.value)" class="bg-slate-950 border border-sky-500/40 rounded px-1.5 py-1 text-sky-300 font-mono" title="Chọn trục CH2">
              ${chNames.map((nm, idx) => `<option value="${idx}" ${i2 === idx ? 'selected' : ''}>CH2: ${phSimEsc(nm)}</option>`).join('')}
            </select>
          </div>
          <div class="flex items-center gap-1.5 ml-auto">
            <button type="button" onclick="phAnalogUiAction('togglePause')" class="px-2.5 py-1 rounded-lg ${s.paused ? 'bg-emerald-600 text-white' : 'bg-slate-800 hover:bg-slate-700 text-amber-300 border border-slate-600'} text-xs font-semibold">${s.paused ? '▶ Tiếp tục' : '⏸ Tạm dừng'}</button>
            <button type="button" onclick="phAnalogSavePng()" class="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-sky-300 border border-slate-600 text-xs">📷 Lưu PNG</button>
            <button type="button" onclick="phAnalogUiAction('clearTrace')" class="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-600 text-xs">↻ Reset</button>
          </div>
        </div>
      </div>

      <div class="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div class="lg:col-span-8 bg-[#090d16] border border-slate-800 rounded-2xl p-3 flex flex-col gap-2">
          <div class="flex items-center justify-between text-xs px-1">
            <span class="font-bold text-emerald-300 font-mono">ZOYI ZT-703S VIRTUAL OSCILLOSCOPE (${s.scopeMode}${s.paused ? ' • PAUSED' : ''})</span>
            <span class="text-slate-400 font-mono">${s.vDiv || 2.5}V/div • ±${((s.vDiv || 2.5) * 4).toFixed(0)}V Scale</span>
          </div>
          <canvas id="phAnalogScopeCanvas" class="ph-sim-canvas w-full h-[320px] rounded-xl border border-slate-800 block"></canvas>
          <div id="phAnalogDmmReadout" class="px-3 py-1.5 rounded-lg bg-slate-950 border border-slate-800 font-mono text-xs text-sky-300 text-center">
            CH1 (${phSimEsc(chNames[i1])}): ${ch1 >= 0 ? '+' : ''}${ch1.toFixed(3)} V  |  CH2 (${phSimEsc(chNames[i2])}): ${ch2 >= 0 ? '+' : ''}${ch2.toFixed(3)} V  |  t = ${s.t.toFixed(2)} s
          </div>
          <div id="phAnalogStatsReadout" class="px-2 text-[11px] font-mono text-slate-400 text-center">Đang đo biên độ Vpp / Vmin / Vmax...</div>
        </div>

        <div class="lg:col-span-4 bg-slate-900 border border-slate-800 rounded-2xl p-4 flex flex-col gap-3">
          <h4 class="font-bold text-sm text-amber-300 flex items-center gap-1.5">
            <i data-lucide="sliders" class="w-4 h-4"></i> Biến trở POT 10kΩ & DMM 25,000
          </h4>
          <div class="space-y-3 bg-slate-950/90 border border-slate-800 rounded-xl p-3">
            ${(pre.params || []).map(pr => `
              <label class="flex flex-col gap-1 text-xs text-slate-300">
                <div class="flex justify-between">
                  <span>${phSimEsc(pr.label)}</span>
                  <span id="phAnalogParamVal_${pr.id}" class="font-mono text-sky-300 font-bold">${Number(s.params[pr.id]).toFixed(2)}</span>
                </div>
                <input type="range" min="${pr.min}" max="${pr.max}" step="${pr.step}" value="${s.params[pr.id]}"
                  oninput="phAnalogUiAction('param','${pr.id}',this.value)" class="w-full accent-violet-500">
              </label>
            `).join('')}
            <label class="flex flex-col gap-1 text-xs text-slate-300 pt-2 border-t border-slate-800">
              <div class="flex justify-between">
                <span>V_IC Offset (BB2)</span>
                <span id="phAnalogVicVal" class="font-mono text-amber-300 font-bold">${s.vicOffset >= 0 ? '+' : ''}${s.vicOffset.toFixed(1)}V</span>
              </div>
              <input type="range" min="-5" max="5" step="0.5" value="${s.vicOffset}"
                oninput="phAnalogUiAction('vic',this.value)" class="w-full accent-amber-500">
            </label>
          </div>
          <div class="bg-slate-950 border border-emerald-500/30 rounded-xl p-3 text-xs space-y-1 font-mono">
            <div class="text-slate-400">DMM 25,000 COUNTS DCV (LIVE)</div>
            <div id="phAnalogDmmCh1" class="text-emerald-300">CH1 (${phSimEsc(chNames[i1])}): ${ch1 >= 0 ? '+' : ''}${ch1.toFixed(4)} V</div>
            <div id="phAnalogDmmCh2" class="text-sky-300">CH2 (${phSimEsc(chNames[i2])}): ${ch2 >= 0 ? '+' : ''}${ch2.toFixed(4)} V</div>
            <div class="text-slate-400 text-[11px] pt-1 font-sans">Mẹo: Kéo thanh POT trực tiếp để quan sát đồ thị phản hồi mượt theo thời gian thực.</div>
          </div>
        </div>
      </div>
    </div>
  `;
}

// =========================================================================
// PART 4: HUB ENTRYPOINTS & 3-MODE SIMULATOR SWITCHER
// =========================================================================
function phSelectSimSubMode(mode, preselectIcId) {
  phStopSimLoop();
  phSimSubMode = mode;
  if (preselectIcId && typeof phProteusSelectSingleIc === 'function') {
    phProteusSelectSingleIc(preselectIcId, true);
  }
  const bp = typeof phGetBlueprint === 'function' ? phGetBlueprint() : null;
  const wrap = document.getElementById('phSimTabContainer');
  if (wrap && bp) {
    wrap.innerHTML = phRenderSimTabInner(bp);
    if (typeof lucide !== 'undefined') lucide.createIcons();
    phMountActiveSimulator(bp.id);
  } else if (typeof renderProjectsWorkspace === 'function') {
    renderProjectsWorkspace();
  }
}

function phJumpToIcSimulator(icId) {
  phSimSubMode = 'ic_bench';
  if (typeof phProteusSelectSingleIc === 'function') phProteusSelectSingleIc(icId, true);
  if (typeof phSelectSubTab === 'function') phSelectSubTab('sim');
}

function phRenderSimTabInner(bp) {
  const isSap = bp && bp.id === 'sap1_8bit';
  const modes = [
    ['arch', isSap ? '1. CPU SAP-1 Toàn Hệ Thống' : '1. Máy tính Analog RK4 & Scope', isSap ? 'cpu' : 'activity'],
    ['ic_bench', `2. Test từng con IC (${(bp?.icProfiles || []).length} IC)`, 'microchip']
  ];
  if (phSimSubMode === 'proteus') phSimSubMode = 'arch';

  let bodyHtml = '';
  if (phSimSubMode === 'ic_bench') {
    bodyHtml = typeof phRenderProteusIcBench === 'function'
      ? phRenderProteusIcBench(bp)
      : '<div class="bg-slate-900 border border-slate-800 rounded-2xl p-6 text-center text-xs text-slate-400">Đang tải bộ test từng IC...</div>';
  } else {
    bodyHtml = isSap ? phRenderSap1SimInner() : phRenderAnalogSimInner();
  }

  return `
    <div class="flex flex-col gap-3">
      <div class="bg-slate-900/90 border border-slate-800 rounded-2xl p-2 flex flex-wrap gap-1.5 items-center">
        ${modes.map(([id, lbl, icon]) => `
          <button type="button" onclick="phSelectSimSubMode('${id}')"
            class="flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold border transition ${phSimSubMode === id ? (isSap ? 'bg-sky-600 text-white border-sky-400 shadow' : 'bg-violet-600 text-white border-violet-400 shadow') : 'bg-slate-950 text-slate-300 border-slate-800 hover:border-slate-600'}">
            <i data-lucide="${icon}" class="w-3.5 h-3.5"></i>
            <span>${lbl}</span>
          </button>
        `).join('')}
        <button type="button" onclick="if(typeof switchWorkspaceApp==='function') switchWorkspaceApp('proteus')"
          class="ml-auto flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold border border-sky-500/40 bg-sky-500/15 hover:bg-sky-500/25 text-sky-300 transition">
          <i data-lucide="circuit-board" class="w-3.5 h-3.5"></i>
          <span>Mở tab Mini-Proteus độc lập ↗</span>
        </button>
      </div>
      <div id="phSimRootMount">${bodyHtml}</div>
    </div>
  `;
}

function phRenderSimTab(bp) {
  return `<div id="phSimTabContainer">${phRenderSimTabInner(bp)}</div>`;
}

function phMountActiveSimulator(projId) {
  if (phSimSubMode === 'proteus') {
    if (typeof phProteusMountSandbox === 'function') phProteusMountSandbox(projId);
    return;
  }
  if (phSimSubMode === 'ic_bench') {
    if (typeof phProteusMountIcBench === 'function') phProteusMountIcBench(projId);
    return;
  }
  if (projId === 'analog_comp') {
    if (_phSap1Timer !== null) { clearInterval(_phSap1Timer); _phSap1Timer = null; }
    if (_phAnalogSim.history.length === 0) {
      for (let i = 0; i < 60; i++) phAnalogStepRk4(_phAnalogSim, 0.016);
    }
    phStartAnalogLoop();
  } else {
    if (_phAnalogRaf !== null && typeof cancelAnimationFrame === 'function') {
      cancelAnimationFrame(_phAnalogRaf);
      _phAnalogRaf = null;
    }
    _phAnalogSim.running = false;
  }
}
