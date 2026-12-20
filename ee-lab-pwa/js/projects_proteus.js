// =========================================================================
// EE Lab Workspace — Single-IC Pin-Level Bench (24 ICs) & Mini-Proteus Sandbox
// Supports Digital TTL (16 SAP-1 ICs), Analog/Mixed (8 ICs), Sources, Probes,
// Pin-to-Pin Wiring, Dragging, Iterative Netlist Propagation & Contention Check
// =========================================================================

function phPrEsc(str) {
  if (typeof phEsc === 'function') return phEsc(str);
  return String(str ?? '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

function phPrBit(v, def = 0) {
  if (v === 1 || v === true) return 1;
  if (v === 0 || v === false) return 0;
  if (typeof v === 'number' && Number.isFinite(v)) return v >= 2.4 ? 1 : 0;
  return def;
}

function phPrVolt(v, def = 0) {
  if (v === true) return 5.0;
  if (v === false) return 0.0;
  if (typeof v === 'number' && Number.isFinite(v)) return v;
  return def;
}

function phPrClamp(v, lo = -12.5, hi = 12.5) {
  return Math.max(lo, Math.min(hi, Number.isFinite(v) ? v : 0));
}

function phPrFmtRk(rk) {
  const r = Math.round(phPrClamp(Number(rk), 0.1, 1000) * 10) / 10;
  return Math.abs(r - Math.round(r)) < 0.05 ? String(Math.round(r)) : r.toFixed(1);
}

function phPrPinIsAnalogOut(model) {
  if (!model) return false;
  return !!model.analogOut || model.kind === 'analog' || model.code === 'DG412DJ' || model.code === 'CD4066' || model.code === 'LM311';
}

function phPrPinExpectsAnalog(model, pin) {
  if (!model || !pin) return false;
  if (model.code === 'VOLTMETER' || model.code === 'DMM_V' || model.code === 'SCOPE_MINI' || model.code === 'SCOPE_M') return true;
  if (model.kind === 'analog') return true;
  if (model.code === 'NE555' && (pin.id === 'TRIG' || pin.id === 'THRES')) return true;
  if (model.code === 'DG412DJ' && (pin.id === 'S1' || pin.id === 'S2')) return true;
  if ((model.code === 'LM311' || model.code === 'LM393') && (pin.id === 'VP' || pin.id === 'VN')) return true;
  if (model.code === 'CD4066' && pin.id === 'IN') return true;
  if (model.code === 'DAC0808' && pin.id === 'VREF') return true;
  if (model.code === 'ADC0804' && (pin.id === 'VIN' || pin.id === 'VREF')) return true;
  if (model.code === '74LS14') return true;
  return false;
}

// =========================================================================
// PART 1: UNIVERSAL IC & LAB COMPONENT BEHAVIORAL MODELS (ALL 24 ICs + 15 TOOLS)
// =========================================================================
const PH_PROTEUS_MODELS = {
  // ---------- VIRTUAL LAB POWER RAILS, PULL RESISTORS, SOURCES & PROBES ----------
  JUNCTION: {
    code: 'DOT', label: 'Điểm bẻ góc / Nối nhánh chữ T (Junction / T-Tap)', kind: 'junction', domain: 'both', w: 16, h: 16,
    pins: [{ id: 'J', label: 'J', side: 'C', dir: 'bi' }],
    initState: () => ({}),
    eval() { return { outputs: {}, note: '' }; }
  },
  VCC_5V: {
    code: '+5V', label: 'Nguồn +5V (VCC / Power Rail / Logic 1)', kind: 'source', domain: 'both', analogOut: true, rail: 'vcc', strength: 'strong', w: 88, h: 48,
    pins: [{ id: 'OUT', label: '+5V', side: 'R', dir: 'out' }],
    initState: () => ({}),
    eval() { return { outputs: { OUT: 5.0 }, note: '+5.0V (HIGH)' }; }
  },
  GND: {
    code: 'GND', label: 'Mass 0V (Ground / GND / Logic 0)', kind: 'source', domain: 'both', analogOut: true, rail: 'gnd', strength: 'strong', w: 88, h: 48,
    pins: [{ id: 'OUT', label: '0V', side: 'R', dir: 'out' }],
    initState: () => ({}),
    eval() { return { outputs: { OUT: 0.0 }, note: '0.0V (GND)' }; }
  },
  VCC_12V: {
    code: '+12V', label: 'Nguồn Analog +12V (VCC+ / Rail Dương)', kind: 'source', domain: 'analog', analogOut: true, rail: 'vcc12', strength: 'strong', w: 92, h: 48,
    pins: [{ id: 'OUT', label: '+12V', side: 'R', dir: 'out' }],
    initState: () => ({}),
    eval() { return { outputs: { OUT: 12.0 }, note: '+12.0V (Rail+)' }; }
  },
  VEE_N12V: {
    code: '-12V', label: 'Nguồn Analog -12V (VEE- / Rail Âm)', kind: 'source', domain: 'analog', analogOut: true, rail: 'vee12', strength: 'strong', w: 92, h: 48,
    pins: [{ id: 'OUT', label: '-12V', side: 'R', dir: 'out' }],
    initState: () => ({}),
    eval() { return { outputs: { OUT: -12.0 }, note: '-12.0V (Rail-)' }; }
  },
  PULL_UP: {
    code: 'R_PU', label: 'Điện trở Kéo Lên 4.7kΩ → +5V (Pull-up yếu cho Open-Collector / Bus)', kind: 'source', domain: 'both', analogOut: true, rail: 'pullup', strength: 'weak', conductance: 1 / 4.7, w: 98, h: 50,
    pins: [{ id: 'OUT', label: '4.7k↑', side: 'R', dir: 'out' }],
    initState: () => ({ rk: 4.7 }),
    eval(_in, st) {
      const rk = phPrClamp(Number(st.rk ?? 4.7), 0.1, 1000);
      return { outputs: { OUT: 5.0 }, note: `${phPrFmtRk(rk)}kΩ → +5V` };
    }
  },
  PULL_DOWN: {
    code: 'R_PD', label: 'Điện trở Kéo Xuống 10kΩ → GND (Pull-down yếu cho Bus / Input)', kind: 'source', domain: 'both', analogOut: true, rail: 'pulldown', strength: 'weak', conductance: 1 / 10.0, w: 98, h: 50,
    pins: [{ id: 'OUT', label: '10k↓', side: 'R', dir: 'out' }],
    initState: () => ({ rk: 10.0 }),
    eval(_in, st) {
      const rk = phPrClamp(Number(st.rk ?? 10.0), 0.1, 1000);
      return { outputs: { OUT: 0.0 }, note: `${phPrFmtRk(rk)}kΩ → GND` };
    }
  },
  INPUT_BIT: {
    code: 'SW_BIT', label: 'Công tắc 1-bit', kind: 'source', domain: 'sap1', w: 96, h: 46,
    pins: [{ id: 'OUT', label: 'OUT', side: 'R', dir: 'out' }],
    initState: () => ({ val: 0 }),
    eval(_in, st) { return { outputs: { OUT: st.val ? 1 : 0 }, note: `Bit = ${st.val ? 1 : 0}` }; }
  },
  INPUT_4BIT: {
    code: 'DIP_4B', label: 'DIP Switch 4-bit', kind: 'source', domain: 'sap1', w: 112, h: 108,
    pins: [
      { id: 'D0', label: 'D0', side: 'R', dir: 'out' },
      { id: 'D1', label: 'D1', side: 'R', dir: 'out' },
      { id: 'D2', label: 'D2', side: 'R', dir: 'out' },
      { id: 'D3', label: 'D3', side: 'R', dir: 'out' }
    ],
    initState: () => ({ val: 5 }),
    eval(_in, st) {
      const v = st.val & 0x0F;
      return {
        outputs: { D0: v & 1, D1: (v >> 1) & 1, D2: (v >> 2) & 1, D3: (v >> 3) & 1 },
        note: `0x${v.toString(16).toUpperCase()} (${v})`
      };
    }
  },
  CLOCK_GEN: {
    code: 'CLK_GEN', label: 'Nguồn xung CLK', kind: 'source', domain: 'both', w: 104, h: 52,
    pins: [{ id: 'CLK', label: 'CLK', side: 'R', dir: 'out' }],
    initState: () => ({ val: 0, pulses: 0 }),
    eval(_in, st, clkPulse) {
      if (clkPulse) { st.val = 1; st.pulses = (st.pulses || 0) + 1; }
      return { outputs: { CLK: st.val ? 1 : 0 }, note: `Xung #${st.pulses || 0}` };
    }
  },
  LED_PROBE: {
    code: 'LED', label: 'Đèn LED Logic', kind: 'probe', domain: 'sap1', w: 92, h: 46,
    pins: [{ id: 'IN', label: 'IN', side: 'L', dir: 'in' }],
    initState: () => ({ last: 'Z' }),
    eval(inp, st) {
      st.last = inp.IN ?? 'Z';
      return { outputs: {}, note: st.last === 'ERR' ? 'CLASH!' : st.last === 'Z' ? 'Hi-Z' : (phPrBit(st.last) ? 'HIGH (1)' : 'LOW (0)') };
    }
  },
  HEX_DISPLAY: {
    code: 'HEX_7S', label: 'Màn hình Hex 4-bit', kind: 'probe', domain: 'sap1', w: 112, h: 108,
    pins: [
      { id: 'D0', label: 'D0', side: 'L', dir: 'in' },
      { id: 'D1', label: 'D1', side: 'L', dir: 'in' },
      { id: 'D2', label: 'D2', side: 'L', dir: 'in' },
      { id: 'D3', label: 'D3', side: 'L', dir: 'in' }
    ],
    initState: () => ({ hex: '0', dec: 0, hiZ: false, err: false }),
    eval(inp, st) {
      const raw = [inp.D0, inp.D1, inp.D2, inp.D3];
      st.err = raw.some(x => x === 'ERR');
      st.hiZ = !st.err && raw.every(x => x === undefined || x === 'Z');
      const v = (phPrBit(inp.D0) | (phPrBit(inp.D1) << 1) | (phPrBit(inp.D2) << 2) | (phPrBit(inp.D3) << 3)) & 0x0F;
      st.dec = v;
      st.hex = st.err ? 'E' : st.hiZ ? '-' : v.toString(16).toUpperCase();
      return { outputs: {}, note: st.err ? 'BUS ERR' : st.hiZ ? 'Hi-Z' : `${st.hex}h (${v})` };
    }
  },
  DC_SOURCE: {
    code: 'DC_POT', label: 'Nguồn DC / Pot ±10V', kind: 'source', domain: 'analog', analogOut: true, w: 118, h: 56,
    pins: [{ id: 'VOUT', label: 'Vout', side: 'R', dir: 'out' }],
    initState: () => ({ v: 4.0 }),
    eval(_in, st) {
      const v = phPrClamp(st.v, -12, 12);
      return { outputs: { VOUT: v }, note: `${v >= 0 ? '+' : ''}${v.toFixed(1)}V` };
    }
  },
  VOLTMETER: {
    code: 'DMM_V', label: 'Vôn kế DMM (±12V)', kind: 'probe', domain: 'analog', w: 124, h: 58,
    pins: [{ id: 'VIN', label: 'Vin', side: 'L', dir: 'in' }],
    initState: () => ({ v: 0, hiZ: true, sat: false, err: false }),
    eval(inp, st) {
      if (inp.VIN === 'ERR') {
        st.err = true; st.hiZ = false; st.sat = false;
        return { outputs: {}, note: 'ERR! NGẮN MẠCH' };
      }
      st.err = false;
      if (inp.VIN === undefined || inp.VIN === 'Z') {
        st.hiZ = true; st.sat = false;
        return { outputs: {}, note: 'Hi-Z' };
      }
      st.hiZ = false;
      st.v = phPrVolt(inp.VIN, 0);
      st.sat = Math.abs(st.v) >= 11.8;
      return { outputs: {}, note: `${st.v >= 0 ? '+' : ''}${st.v.toFixed(2)}V` };
    }
  },
  WAVE_GEN: {
    code: 'WAVE_GEN', label: 'Nguồn Sóng Sin/Tam giác ±10V', kind: 'source', domain: 'analog', analogOut: true, w: 126, h: 64,
    pins: [{ id: 'VOUT', label: 'Vout', side: 'R', dir: 'out' }],
    initState: () => ({ wave: 'sine', amp: 8.0, phase: 0, stepDeg: 30 }),
    eval(_in, st, clkPulse) {
      const step = Number(st.stepDeg) || 30;
      if (clkPulse) st.phase = ((Number(st.phase) || 0) + step) % 360;
      const amp = phPrClamp(Number(st.amp ?? 8.0), 0.5, 10.0);
      const p = ((Number(st.phase) || 0) % 360 + 360) % 360;
      let v = 0;
      if (st.wave === 'sq') v = p < 180 ? amp : -amp;
      else if (st.wave === 'tri') {
        const t = p / 360;
        v = amp * (t < 0.25 ? 4 * t : t < 0.75 ? 2 - 4 * t : 4 * t - 4);
      } else {
        v = amp * Math.sin((p * Math.PI) / 180);
      }
      v = phPrClamp(v, -12, 12);
      st.last = v;
      const wLbl = st.wave === 'sq' ? 'Vuông' : st.wave === 'tri' ? 'Tam giác' : 'Sin';
      return { outputs: { VOUT: v }, note: `${wLbl} ${v >= 0 ? '+' : ''}${v.toFixed(2)}V (${Math.round(p)}°)` };
    }
  },
  SCOPE_MINI: {
    code: 'SCOPE_M', label: 'Mini-Scope (40 mẫu)', kind: 'probe', domain: 'analog', w: 168, h: 98,
    pins: [{ id: 'VIN', label: 'Vin', side: 'L', dir: 'in' }],
    initState: () => ({ samples: [], last: 0, hiZ: true, err: false }),
    eval(inp, st) {
      if (!Array.isArray(st.samples)) st.samples = [];
      if (inp.VIN === 'ERR') {
        st.err = true; st.hiZ = false;
        return { outputs: {}, note: 'ERR! NGẮN MẠCH' };
      }
      st.err = false;
      if (inp.VIN === undefined || inp.VIN === 'Z') {
        st.hiZ = true;
        return { outputs: {}, note: `Hi-Z (${st.samples.length} mẫu)` };
      }
      st.hiZ = false;
      st.last = phPrVolt(inp.VIN, 0);
      if (st.samples.length === 0) st.samples.push(st.last);
      return { outputs: {}, note: `${st.last >= 0 ? '+' : ''}${st.last.toFixed(2)}V (${st.samples.length}/40)` };
    }
  },

  // ---------- 16 DIGITAL TTL ICs (SAP-1) ----------
  '74LS00': {
    code: '74LS00', label: 'Quad 2-in NAND', kind: 'digital', domain: 'sap1', w: 130, h: 120,
    pins: [
      { id: '1A', label: '1A(1)', side: 'L', dir: 'in' }, { id: '1B', label: '1B(2)', side: 'L', dir: 'in' },
      { id: '2A', label: '2A(4)', side: 'L', dir: 'in' }, { id: '2B', label: '2B(5)', side: 'L', dir: 'in' },
      { id: '1Y', label: '1Y(3)', side: 'R', dir: 'out' }, { id: '2Y', label: '2Y(6)', side: 'R', dir: 'out' }
    ],
    initState: () => ({}),
    eval(i) {
      const y1 = (phPrBit(i['1A']) & phPrBit(i['1B'])) ? 0 : 1;
      const y2 = (phPrBit(i['2A']) & phPrBit(i['2B'])) ? 0 : 1;
      return { outputs: { '1Y': y1, '2Y': y2 }, note: `1Y=${y1}, 2Y=${y2} (NAND)` };
    }
  },
  '74LS04': {
    code: '74LS04', label: 'Hex Inverter (NOT)', kind: 'digital', domain: 'sap1', w: 124, h: 98,
    pins: [
      { id: '1A', label: '1A(1)', side: 'L', dir: 'in' }, { id: '2A', label: '2A(3)', side: 'L', dir: 'in' }, { id: '3A', label: '3A(5)', side: 'L', dir: 'in' },
      { id: '1Y', label: '1Y(2)', side: 'R', dir: 'out' }, { id: '2Y', label: '2Y(4)', side: 'R', dir: 'out' }, { id: '3Y', label: '3Y(6)', side: 'R', dir: 'out' }
    ],
    initState: () => ({}),
    eval(i) {
      const y1 = phPrBit(i['1A']) ^ 1, y2 = phPrBit(i['2A']) ^ 1, y3 = phPrBit(i['3A']) ^ 1;
      return { outputs: { '1Y': y1, '2Y': y2, '3Y': y3 }, note: `~A = ${y1}${y2}${y3}` };
    }
  },
  '74LS08': {
    code: '74LS08', label: 'Quad 2-in AND', kind: 'digital', domain: 'sap1', w: 130, h: 120,
    pins: [
      { id: '1A', label: '1A(1)', side: 'L', dir: 'in' }, { id: '1B', label: '1B(2)', side: 'L', dir: 'in' },
      { id: '2A', label: '2A(4)', side: 'L', dir: 'in' }, { id: '2B', label: '2B(5)', side: 'L', dir: 'in' },
      { id: '1Y', label: '1Y(3)', side: 'R', dir: 'out' }, { id: '2Y', label: '2Y(6)', side: 'R', dir: 'out' }
    ],
    initState: () => ({}),
    eval(i) {
      const y1 = phPrBit(i['1A']) & phPrBit(i['1B']);
      const y2 = phPrBit(i['2A']) & phPrBit(i['2B']);
      return { outputs: { '1Y': y1, '2Y': y2 }, note: `1Y=${y1}, 2Y=${y2} (AND)` };
    }
  },
  '74LS32': {
    code: '74LS32', label: 'Quad 2-in OR', kind: 'digital', domain: 'sap1', w: 130, h: 120,
    pins: [
      { id: '1A', label: '1A(1)', side: 'L', dir: 'in' }, { id: '1B', label: '1B(2)', side: 'L', dir: 'in' },
      { id: '2A', label: '2A(4)', side: 'L', dir: 'in' }, { id: '2B', label: '2B(5)', side: 'L', dir: 'in' },
      { id: '1Y', label: '1Y(3)', side: 'R', dir: 'out' }, { id: '2Y', label: '2Y(6)', side: 'R', dir: 'out' }
    ],
    initState: () => ({}),
    eval(i) {
      const y1 = phPrBit(i['1A']) | phPrBit(i['1B']);
      const y2 = phPrBit(i['2A']) | phPrBit(i['2B']);
      return { outputs: { '1Y': y1, '2Y': y2 }, note: `1Y=${y1}, 2Y=${y2} (OR)` };
    }
  },
  '74LS86': {
    code: '74LS86', label: 'Quad 2-in XOR (Bù 2)', kind: 'digital', domain: 'sap1', w: 138, h: 146,
    pins: [
      { id: 'SU', label: 'SU(B-com)', side: 'L', dir: 'in' },
      { id: 'A0', label: 'A0(1)', side: 'L', dir: 'in' }, { id: 'A1', label: 'A1(4)', side: 'L', dir: 'in' },
      { id: 'A2', label: 'A2(9)', side: 'L', dir: 'in' }, { id: 'A3', label: 'A3(12)', side: 'L', dir: 'in' },
      { id: 'Y0', label: 'Y0(3)', side: 'R', dir: 'out' }, { id: 'Y1', label: 'Y1(6)', side: 'R', dir: 'out' },
      { id: 'Y2', label: 'Y2(8)', side: 'R', dir: 'out' }, { id: 'Y3', label: 'Y3(11)', side: 'R', dir: 'out' }
    ],
    initState: () => ({}),
    eval(i) {
      const su = phPrBit(i.SU);
      const y0 = phPrBit(i.A0) ^ su, y1 = phPrBit(i.A1) ^ su, y2 = phPrBit(i.A2) ^ su, y3 = phPrBit(i.A3) ^ su;
      return { outputs: { Y0: y0, Y1: y1, Y2: y2, Y3: y3 }, note: su ? 'SU=1: Đảo 4 bit B' : 'SU=0: Giữ nguyên B' };
    }
  },
  '74LS138': {
    code: '74LS138', label: '3-to-8 Decoder (~Y)', kind: 'digital', domain: 'sap1', w: 148, h: 196,
    pins: [
      { id: 'A', label: 'A(1)', side: 'L', dir: 'in' }, { id: 'B', label: 'B(2)', side: 'L', dir: 'in' }, { id: 'C', label: 'C(3)', side: 'L', dir: 'in' },
      { id: 'G1', label: 'G1(6)', side: 'L', dir: 'in' }, { id: 'G2', label: '~G2(4,5)', side: 'L', dir: 'in' },
      { id: 'Y0', label: '~Y0(15)', side: 'R', dir: 'out' }, { id: 'Y1', label: '~Y1(14)', side: 'R', dir: 'out' },
      { id: 'Y2', label: '~Y2(13)', side: 'R', dir: 'out' }, { id: 'Y3', label: '~Y3(12)', side: 'R', dir: 'out' },
      { id: 'Y4', label: '~Y4(11)', side: 'R', dir: 'out' }, { id: 'Y5', label: '~Y5(10)', side: 'R', dir: 'out' },
      { id: 'Y6', label: '~Y6(9)', side: 'R', dir: 'out' }, { id: 'Y7', label: '~Y7(7)', side: 'R', dir: 'out' }
    ],
    initState: () => ({}),
    eval(i) {
      const en = phPrBit(i.G1, 1) === 1 && phPrBit(i.G2, 0) === 0;
      const idx = phPrBit(i.A) | (phPrBit(i.B) << 1) | (phPrBit(i.C) << 2);
      const out = { Y0: 1, Y1: 1, Y2: 1, Y3: 1, Y4: 1, Y5: 1, Y6: 1, Y7: 1 };
      if (en && idx <= 7) out[`Y${idx}`] = 0;
      return { outputs: out, note: en ? `Active ~Y${idx}=0` : 'Disabled (G1=1,~G2=0)' };
    }
  },
  '74LS157': {
    code: '74LS157', label: 'Quad 2→1 MUX', kind: 'digital', domain: 'sap1', w: 140, h: 158,
    pins: [
      { id: 'S', label: 'S(1)', side: 'L', dir: 'in' }, { id: 'G', label: '~G(15)', side: 'L', dir: 'in' },
      { id: 'A0', label: '1A(2)', side: 'L', dir: 'in' }, { id: 'B0', label: '1B(3)', side: 'L', dir: 'in' },
      { id: 'A1', label: '2A(5)', side: 'L', dir: 'in' }, { id: 'B1', label: '2B(6)', side: 'L', dir: 'in' },
      { id: 'Y0', label: '1Y(4)', side: 'R', dir: 'out' }, { id: 'Y1', label: '2Y(7)', side: 'R', dir: 'out' }
    ],
    initState: () => ({}),
    eval(i) {
      const g = phPrBit(i.G, 0), s = phPrBit(i.S, 0);
      if (g === 1) return { outputs: { Y0: 0, Y1: 0 }, note: '~G=1 → Xuất 0' };
      const y0 = s ? phPrBit(i.B0) : phPrBit(i.A0);
      const y1 = s ? phPrBit(i.B1) : phPrBit(i.A1);
      return { outputs: { Y0: y0, Y1: y1 }, note: s ? 'Chọn kênh B' : 'Chọn kênh A' };
    }
  },
  '74LS257': {
    code: '74LS257', label: 'Quad 2→1 MUX (Hi-Z)', kind: 'digital', domain: 'sap1', w: 146, h: 158,
    pins: [
      { id: 'S', label: 'S(1)', side: 'L', dir: 'in' }, { id: 'OE', label: '~OE(15)', side: 'L', dir: 'in' },
      { id: 'A0', label: '1A(2)', side: 'L', dir: 'in' }, { id: 'B0', label: '1B(3)', side: 'L', dir: 'in' },
      { id: 'A1', label: '2A(5)', side: 'L', dir: 'in' }, { id: 'B1', label: '2B(6)', side: 'L', dir: 'in' },
      { id: 'Y0', label: '1Y(4)', side: 'R', dir: 'out' }, { id: 'Y1', label: '2Y(7)', side: 'R', dir: 'out' }
    ],
    initState: () => ({}),
    eval(i) {
      const oe = phPrBit(i.OE, 0), s = phPrBit(i.S, 0);
      if (oe === 1) return { outputs: { Y0: 'Z', Y1: 'Z' }, note: '~OE=1 → Hi-Z an toàn Bus' };
      const y0 = s ? phPrBit(i.B0) : phPrBit(i.A0);
      const y1 = s ? phPrBit(i.B1) : phPrBit(i.A1);
      return { outputs: { Y0: y0, Y1: y1 }, note: s ? 'Chọn B → Y' : 'Chọn A → Y' };
    }
  },
  '74LS153': {
    code: '74LS153', label: 'Dual 4→1 MUX (ALU)', kind: 'digital', domain: 'sap1', w: 146, h: 162,
    pins: [
      { id: 'S1', label: 'S1(2)', side: 'L', dir: 'in' }, { id: 'S0', label: 'S0(14)', side: 'L', dir: 'in' },
      { id: 'I0', label: 'I0(6)', side: 'L', dir: 'in' }, { id: 'I1', label: 'I1(5)', side: 'L', dir: 'in' },
      { id: 'I2', label: 'I2(4)', side: 'L', dir: 'in' }, { id: 'I3', label: 'I3(3)', side: 'L', dir: 'in' },
      { id: 'Y', label: '1Y(7)', side: 'R', dir: 'out' }
    ],
    initState: () => ({}),
    eval(i) {
      const sel = (phPrBit(i.S1) << 1) | phPrBit(i.S0);
      const y = phPrBit(i[`I${sel}`]);
      return { outputs: { Y: y }, note: `S1S0=${phPrBit(i.S1)}${phPrBit(i.S0)} → I${sel}=${y}` };
    }
  },
  '74LS283': {
    code: '74LS283', label: '4-Bit Fast Adder', kind: 'digital', domain: 'sap1', w: 152, h: 204,
    pins: [
      { id: 'C0', label: 'C0(7)', side: 'L', dir: 'in' },
      { id: 'A0', label: 'A1(5)', side: 'L', dir: 'in' }, { id: 'A1', label: 'A2(3)', side: 'L', dir: 'in' },
      { id: 'A2', label: 'A3(14)', side: 'L', dir: 'in' }, { id: 'A3', label: 'A4(12)', side: 'L', dir: 'in' },
      { id: 'B0', label: 'B1(6)', side: 'L', dir: 'in' }, { id: 'B1', label: 'B2(2)', side: 'L', dir: 'in' },
      { id: 'B2', label: 'B3(15)', side: 'L', dir: 'in' }, { id: 'B3', label: 'B4(11)', side: 'L', dir: 'in' },
      { id: 'S0', label: 'Σ1(4)', side: 'R', dir: 'out' }, { id: 'S1', label: 'Σ2(1)', side: 'R', dir: 'out' },
      { id: 'S2', label: 'Σ3(13)', side: 'R', dir: 'out' }, { id: 'S3', label: 'Σ4(10)', side: 'R', dir: 'out' },
      { id: 'C4', label: 'C4(9)', side: 'R', dir: 'out' }
    ],
    initState: () => ({}),
    eval(i) {
      const a = phPrBit(i.A0) | (phPrBit(i.A1) << 1) | (phPrBit(i.A2) << 2) | (phPrBit(i.A3) << 3);
      const b = phPrBit(i.B0) | (phPrBit(i.B1) << 1) | (phPrBit(i.B2) << 2) | (phPrBit(i.B3) << 3);
      const c0 = phPrBit(i.C0);
      const sum = a + b + c0;
      return {
        outputs: { S0: sum & 1, S1: (sum >> 1) & 1, S2: (sum >> 2) & 1, S3: (sum >> 3) & 1, C4: (sum >> 4) & 1 },
        note: `${a}+${b}+${c0} = ${sum & 15} (C4=${(sum >> 4) & 1})`
      };
    }
  },
  '74LS161': {
    code: '74LS161', label: '4-Bit Sync Counter', kind: 'digital', domain: 'sap1', w: 150, h: 192,
    pins: [
      { id: 'CLK', label: 'CLK(2)', side: 'L', dir: 'in' }, { id: 'CLR', label: '~CLR(1)', side: 'L', dir: 'in' },
      { id: 'LOAD', label: '~LD(9)', side: 'L', dir: 'in' }, { id: 'EN', label: 'EN(7,10)', side: 'L', dir: 'in' },
      { id: 'P0', label: 'P0(3)', side: 'L', dir: 'in' }, { id: 'P1', label: 'P1(4)', side: 'L', dir: 'in' },
      { id: 'P2', label: 'P2(5)', side: 'L', dir: 'in' }, { id: 'P3', label: 'P3(6)', side: 'L', dir: 'in' },
      { id: 'Q0', label: 'Q0(14)', side: 'R', dir: 'out' }, { id: 'Q1', label: 'Q1(13)', side: 'R', dir: 'out' },
      { id: 'Q2', label: 'Q2(12)', side: 'R', dir: 'out' }, { id: 'Q3', label: 'Q3(11)', side: 'R', dir: 'out' },
      { id: 'RCO', label: 'RCO(15)', side: 'R', dir: 'out' }
    ],
    initState: () => ({ q: 0, prevClk: 0 }),
    eval(i, st, clkPulse) {
      const clr = phPrBit(i.CLR, 1), ld = phPrBit(i.LOAD, 1), en = phPrBit(i.EN, 1);
      const hasClkIn = i.CLK !== undefined;
      const clk = clkPulse ? 1 : (hasClkIn ? phPrBit(i.CLK, 0) : (st.prevClk || 0));
      const rising = clkPulse || (hasClkIn && clk === 1 && st.prevClk === 0);
      if (clkPulse) st.prevClk = 0;
      else if (hasClkIn) st.prevClk = clk;
      if (clr === 0) st.q = 0;
      else if (rising) {
        if (ld === 0) st.q = (phPrBit(i.P0) | (phPrBit(i.P1) << 1) | (phPrBit(i.P2) << 2) | (phPrBit(i.P3) << 3)) & 0x0F;
        else if (en === 1) st.q = (st.q + 1) & 0x0F;
      }
      const q = st.q;
      return {
        outputs: { Q0: q & 1, Q1: (q >> 1) & 1, Q2: (q >> 2) & 1, Q3: (q >> 3) & 1, RCO: (q === 15 && en === 1) ? 1 : 0 },
        note: `PC = ${q} (0x${q.toString(16).toUpperCase()})`
      };
    }
  },
  '74LS173': {
    code: '74LS173', label: '4-Bit D Register', kind: 'digital', domain: 'sap1', w: 148, h: 170,
    pins: [
      { id: 'CLK', label: 'CLK(7)', side: 'L', dir: 'in' }, { id: 'CLR', label: 'CLR(15)', side: 'L', dir: 'in' },
      { id: 'EN', label: '~E(9,10)', side: 'L', dir: 'in' }, { id: 'OE', label: '~OE(1,2)', side: 'L', dir: 'in' },
      { id: 'D0', label: 'D0(14)', side: 'L', dir: 'in' }, { id: 'D1', label: 'D1(13)', side: 'L', dir: 'in' },
      { id: 'D2', label: 'D2(12)', side: 'L', dir: 'in' }, { id: 'D3', label: 'D3(11)', side: 'L', dir: 'in' },
      { id: 'Q0', label: 'Q0(3)', side: 'R', dir: 'out' }, { id: 'Q1', label: 'Q1(4)', side: 'R', dir: 'out' },
      { id: 'Q2', label: 'Q2(5)', side: 'R', dir: 'out' }, { id: 'Q3', label: 'Q3(6)', side: 'R', dir: 'out' }
    ],
    initState: () => ({ q: 0, prevClk: 0 }),
    eval(i, st, clkPulse) {
      const clr = phPrBit(i.CLR, 0), en = phPrBit(i.EN, 0), oe = phPrBit(i.OE, 0);
      const hasClkIn = i.CLK !== undefined;
      const clk = clkPulse ? 1 : (hasClkIn ? phPrBit(i.CLK, 0) : (st.prevClk || 0));
      const rising = clkPulse || (hasClkIn && clk === 1 && st.prevClk === 0);
      if (clkPulse) st.prevClk = 0;
      else if (hasClkIn) st.prevClk = clk;
      if (clr === 1) st.q = 0;
      else if (rising && en === 0) {
        st.q = phPrBit(i.D0) | (phPrBit(i.D1) << 1) | (phPrBit(i.D2) << 2) | (phPrBit(i.D3) << 3);
      }
      if (oe === 1) return { outputs: { Q0: 'Z', Q1: 'Z', Q2: 'Z', Q3: 'Z' }, note: `Lưu ${st.q} (Hi-Z)` };
      return {
        outputs: { Q0: st.q & 1, Q1: (st.q >> 1) & 1, Q2: (st.q >> 2) & 1, Q3: (st.q >> 3) & 1 },
        note: `Q = 0x${st.q.toString(16).toUpperCase()} (${st.q})`
      };
    }
  },
  '74LS195': {
    code: '74LS195', label: '4-Bit Shift Reg (J,~K)', kind: 'digital', domain: 'sap1', w: 152, h: 204,
    pins: [
      { id: 'CLK', label: 'CLK(10)', side: 'L', dir: 'in' }, { id: 'CLR', label: '~CLR(1)', side: 'L', dir: 'in' },
      { id: 'SHLD', label: '~SH/LD(9)', side: 'L', dir: 'in' }, { id: 'J', label: 'J(2)', side: 'L', dir: 'in' },
      { id: 'K', label: '~K(3)', side: 'L', dir: 'in' }, { id: 'A', label: 'A(4)', side: 'L', dir: 'in' },
      { id: 'B', label: 'B(5)', side: 'L', dir: 'in' }, { id: 'C', label: 'C(6)', side: 'L', dir: 'in' },
      { id: 'D', label: 'D(7)', side: 'L', dir: 'in' },
      { id: 'QA', label: 'QA(15)', side: 'R', dir: 'out' }, { id: 'QB', label: 'QB(14)', side: 'R', dir: 'out' },
      { id: 'QC', label: 'QC(13)', side: 'R', dir: 'out' }, { id: 'QD', label: 'QD(12)', side: 'R', dir: 'out' },
      { id: 'NQD', label: '~QD(11)', side: 'R', dir: 'out' }
    ],
    initState: () => ({ q: 0x5, prevClk: 0 }),
    eval(i, st, clkPulse) {
      const clr = phPrBit(i.CLR, 1), shld = phPrBit(i.SHLD, 1), j = phPrBit(i.J, 1), k = phPrBit(i.K, 1);
      const hasClkIn = i.CLK !== undefined;
      const clk = clkPulse ? 1 : (hasClkIn ? phPrBit(i.CLK, 0) : (st.prevClk || 0));
      const rising = clkPulse || (hasClkIn && clk === 1 && st.prevClk === 0);
      if (clkPulse) st.prevClk = 0;
      else if (hasClkIn) st.prevClk = clk;
      if (clr === 0) st.q = 0;
      else if (rising) {
        if (shld === 0) {
          st.q = phPrBit(i.A, 0) | (phPrBit(i.B, 0) << 1) | (phPrBit(i.C, 0) << 2) | (phPrBit(i.D, 0) << 3);
        } else {
          let qaNew = st.q & 1;
          if (j === 1 && k === 1) qaNew = 1;
          else if (j === 0 && k === 0) qaNew = 0;
          else if (j === 1 && k === 0) qaNew = qaNew ^ 1;
          st.q = ((st.q << 1) & 0x0E) | qaNew;
        }
      }
      const q = st.q;
      const warn = (shld === 1 && j !== k) ? 'Cảnh báo: J ≠ ~K (chưa chập Pin 2–3)!' : '';
      return {
        outputs: { QA: q & 1, QB: (q >> 1) & 1, QC: (q >> 2) & 1, QD: (q >> 3) & 1, NQD: ((q >> 3) & 1) ^ 1 },
        note: `Q=${phBin4(q)}`, warn
      };
    }
  },
  '74LS245': {
    code: '74LS245', label: 'Bus Transceiver (Hi-Z)', kind: 'digital', domain: 'sap1', w: 150, h: 152,
    pins: [
      { id: 'OE', label: '~OE(19)', side: 'L', dir: 'in' }, { id: 'DIR', label: 'DIR(1)', side: 'L', dir: 'in' },
      { id: 'A0', label: 'A0(2)', side: 'L', dir: 'in' }, { id: 'A1', label: 'A1(3)', side: 'L', dir: 'in' },
      { id: 'A2', label: 'A2(4)', side: 'L', dir: 'in' }, { id: 'A3', label: 'A3(5)', side: 'L', dir: 'in' },
      { id: 'B0', label: 'B0(18)', side: 'R', dir: 'out' }, { id: 'B1', label: 'B1(17)', side: 'R', dir: 'out' },
      { id: 'B2', label: 'B2(16)', side: 'R', dir: 'out' }, { id: 'B3', label: 'B3(15)', side: 'R', dir: 'out' }
    ],
    initState: () => ({}),
    eval(i) {
      const oe = phPrBit(i.OE, 0), dir = phPrBit(i.DIR, 1);
      if (oe === 1) return { outputs: { B0: 'Z', B1: 'Z', B2: 'Z', B3: 'Z' }, note: '~OE=1 → Hi-Z cô lập Bus' };
      if (dir === 0) return { outputs: { B0: 'Z', B1: 'Z', B2: 'Z', B3: 'Z' }, note: 'DIR=0 (B→A: B đang ở ngõ vào)' };
      return {
        outputs: { B0: phPrBit(i.A0), B1: phPrBit(i.A1), B2: phPrBit(i.A2), B3: phPrBit(i.A3) },
        note: 'A → B (Mở van)'
      };
    }
  },
  '6264': {
    code: '6264', label: 'SRAM 8K×8 (16-Byte)', kind: 'digital', domain: 'sap1', w: 160, h: 248,
    pins: [
      { id: 'A0', label: 'A0(10)', side: 'L', dir: 'in' }, { id: 'A1', label: 'A1(9)', side: 'L', dir: 'in' },
      { id: 'A2', label: 'A2(8)', side: 'L', dir: 'in' }, { id: 'A3', label: 'A3(7)', side: 'L', dir: 'in' },
      { id: 'CE1', label: '~CE1(20)', side: 'L', dir: 'in' }, { id: 'CE2', label: 'CE2(26)', side: 'L', dir: 'in' },
      { id: 'OE', label: '~OE(22)', side: 'L', dir: 'in' }, { id: 'WE', label: '~WE(27)', side: 'L', dir: 'in' },
      { id: 'DIN0', label: 'DI0', side: 'L', dir: 'in' }, { id: 'DIN1', label: 'DI1', side: 'L', dir: 'in' },
      { id: 'DIN2', label: 'DI2', side: 'L', dir: 'in' }, { id: 'DIN3', label: 'DI3', side: 'L', dir: 'in' },
      { id: 'D0', label: 'IO0(11)', side: 'R', dir: 'out' }, { id: 'D1', label: 'IO1(12)', side: 'R', dir: 'out' },
      { id: 'D2', label: 'IO2(13)', side: 'R', dir: 'out' }, { id: 'D3', label: 'IO3(15)', side: 'R', dir: 'out' }
    ],
    initState: () => ({ mem: [0xE, 0xF, 0x0, 0x5, 0x9, 0xA, 0x3, 0xC, 0, 0, 0, 0, 0, 0, 0xE, 0xC], writeVal: 0xA }),
    eval(i, st) {
      if (!Array.isArray(st.mem)) st.mem = [0xE, 0xF, 0x0, 0x5, 0x9, 0xA, 0x3, 0xC, 0, 0, 0, 0, 0, 0, 0xE, 0xC];
      const addr = (phPrBit(i.A0) | (phPrBit(i.A1) << 1) | (phPrBit(i.A2) << 2) | (phPrBit(i.A3) << 3)) & 0x0F;
      const ce1 = phPrBit(i.CE1, 0), ce2 = phPrBit(i.CE2, 1), oe = phPrBit(i.OE, 0), we = phPrBit(i.WE, 1);
      if (ce1 === 1 || ce2 === 0) {
        return { outputs: { D0: 'Z', D1: 'Z', D2: 'Z', D3: 'Z' }, note: 'Chip Disable (Hi-Z)', warn: ce2 === 0 ? 'CẠM BẪY: Pin 26 (CE2) đang = 0! Phải nối +5V.' : '' };
      }
      if (we === 0) {
        const hasDin = [i.DIN0, i.DIN1, i.DIN2, i.DIN3].some(v => v !== undefined && v !== 'Z');
        const val = hasDin
          ? ((phPrBit(i.DIN0, 0) | (phPrBit(i.DIN1, 0) << 1) | (phPrBit(i.DIN2, 0) << 2) | (phPrBit(i.DIN3, 0) << 3)) & 0x0F)
          : ((st.writeVal !== undefined ? st.writeVal : st.mem[addr]) & 0x0F);
        st.mem[addr] = val;
        return { outputs: { D0: 'Z', D1: 'Z', D2: 'Z', D3: 'Z' }, note: `GHI M[${addr}]=0x${val.toString(16).toUpperCase()}` };
      }
      if (oe === 1) return { outputs: { D0: 'Z', D1: 'Z', D2: 'Z', D3: 'Z' }, note: '~OE=1 → Hi-Z' };
      const v = st.mem[addr] & 0x0F;
      return { outputs: { D0: v & 1, D1: (v >> 1) & 1, D2: (v >> 2) & 1, D3: (v >> 3) & 1 }, note: `ĐỌC M[${addr}]=0x${v.toString(16).toUpperCase()}` };
    }
  },
  // ---------- EXTRA DIGITAL TTL / CMOS ICs (SANDBOX LIBRARY) ----------
  '74LS02': {
    code: '74LS02', label: 'Quad 2-in NOR Gate', kind: 'digital', domain: 'sap1', w: 130, h: 120,
    pins: [
      { id: '1A', label: '1A(2)', side: 'L', dir: 'in' }, { id: '1B', label: '1B(3)', side: 'L', dir: 'in' },
      { id: '2A', label: '2A(5)', side: 'L', dir: 'in' }, { id: '2B', label: '2B(6)', side: 'L', dir: 'in' },
      { id: '1Y', label: '1Y(1)', side: 'R', dir: 'out' }, { id: '2Y', label: '2Y(4)', side: 'R', dir: 'out' }
    ],
    initState: () => ({}),
    eval(i) {
      const y1 = (phPrBit(i['1A']) | phPrBit(i['1B'])) ? 0 : 1;
      const y2 = (phPrBit(i['2A']) | phPrBit(i['2B'])) ? 0 : 1;
      return { outputs: { '1Y': y1, '2Y': y2 }, note: `1Y=${y1}, 2Y=${y2} (NOR)` };
    }
  },
  '74LS74': {
    code: '74LS74', label: 'Dual D Flip-Flop (~PRE/~CLR)', kind: 'digital', domain: 'sap1', w: 148, h: 126,
    pins: [
      { id: 'CLK', label: 'CLK(3)', side: 'L', dir: 'in' }, { id: 'D', label: 'D(2)', side: 'L', dir: 'in' },
      { id: 'PRE', label: '~PRE(4)', side: 'L', dir: 'in' }, { id: 'CLR', label: '~CLR(1)', side: 'L', dir: 'in' },
      { id: 'Q', label: 'Q(5)', side: 'R', dir: 'out' }, { id: 'NQ', label: '~Q(6)', side: 'R', dir: 'out' }
    ],
    initState: () => ({ q: 0, prevClk: 0 }),
    eval(i, st, clkPulse) {
      const pre = phPrBit(i.PRE, 1), clr = phPrBit(i.CLR, 1);
      const hasClkIn = i.CLK !== undefined;
      const clk = clkPulse ? 1 : (hasClkIn ? phPrBit(i.CLK, 0) : (st.prevClk || 0));
      const rising = clkPulse || (hasClkIn && clk === 1 && st.prevClk === 0);
      if (clkPulse) st.prevClk = 0;
      else if (hasClkIn) st.prevClk = clk;
      if (pre === 0 && clr === 0) {
        return { outputs: { Q: 1, NQ: 1 }, note: 'Q=1, ~Q=1 (Cấm!)', warn: 'Cảnh báo 74LS74: ~PRE=0 và ~CLR=0 đồng thời (trạng thái bất định)!' };
      }
      if (pre === 0) st.q = 1;
      else if (clr === 0) st.q = 0;
      else if (rising) st.q = phPrBit(i.D, 0);
      return { outputs: { Q: st.q, NQ: st.q ^ 1 }, note: `D-FF: Q=${st.q}, ~Q=${st.q ^ 1}` };
    }
  },
  '74LS76': {
    code: '74LS76', label: 'Dual JK Flip-Flop (Toggle)', kind: 'digital', domain: 'sap1', w: 150, h: 146,
    pins: [
      { id: 'CLK', label: 'CLK(1)', side: 'L', dir: 'in' },
      { id: 'J', label: 'J(4)', side: 'L', dir: 'in' }, { id: 'K', label: 'K(16)', side: 'L', dir: 'in' },
      { id: 'PRE', label: '~PRE(2)', side: 'L', dir: 'in' }, { id: 'CLR', label: '~CLR(3)', side: 'L', dir: 'in' },
      { id: 'Q', label: 'Q(15)', side: 'R', dir: 'out' }, { id: 'NQ', label: '~Q(14)', side: 'R', dir: 'out' }
    ],
    initState: () => ({ q: 0, prevClk: 0 }),
    eval(i, st, clkPulse) {
      const pre = phPrBit(i.PRE, 1), clr = phPrBit(i.CLR, 1);
      const j = phPrBit(i.J, 1), k = phPrBit(i.K, 1);
      const hasClkIn = i.CLK !== undefined;
      const clk = clkPulse ? 1 : (hasClkIn ? phPrBit(i.CLK, 0) : (st.prevClk || 0));
      const rising = clkPulse || (hasClkIn && clk === 1 && st.prevClk === 0);
      if (clkPulse) st.prevClk = 0;
      else if (hasClkIn) st.prevClk = clk;
      if (pre === 0 && clr === 0) {
        return { outputs: { Q: 1, NQ: 1 }, note: 'Q=1, ~Q=1 (Cấm!)', warn: 'Cảnh báo 74LS76: ~PRE=0 và ~CLR=0 đồng thời!' };
      }
      if (pre === 0) st.q = 1;
      else if (clr === 0) st.q = 0;
      else if (rising) {
        if (j === 1 && k === 0) st.q = 1;
        else if (j === 0 && k === 1) st.q = 0;
        else if (j === 1 && k === 1) st.q = st.q ^ 1;
      }
      const modeLbl = j && k ? 'Toggle' : j ? 'Set' : k ? 'Reset' : 'Hold';
      return { outputs: { Q: st.q, NQ: st.q ^ 1 }, note: `JK(${modeLbl}): Q=${st.q}` };
    }
  },
  '74LS47': {
    code: '74LS47', label: 'BCD → LED 7 Đoạn (Anode chung)', kind: 'digital', domain: 'sap1', w: 162, h: 176,
    pins: [
      { id: 'A0', label: 'A0(7)', side: 'L', dir: 'in' }, { id: 'A1', label: 'A1(1)', side: 'L', dir: 'in' },
      { id: 'A2', label: 'A2(2)', side: 'L', dir: 'in' }, { id: 'A3', label: 'A3(6)', side: 'L', dir: 'in' },
      { id: 'LT', label: '~LT(3)', side: 'L', dir: 'in' }, { id: 'BI', label: '~BI(4)', side: 'L', dir: 'in' },
      { id: 'a', label: '~a(13)', side: 'R', dir: 'out' }, { id: 'b', label: '~b(12)', side: 'R', dir: 'out' },
      { id: 'c', label: '~c(11)', side: 'R', dir: 'out' }, { id: 'd', label: '~d(10)', side: 'R', dir: 'out' },
      { id: 'e', label: '~e(9)', side: 'R', dir: 'out' }, { id: 'f', label: '~f(15)', side: 'R', dir: 'out' },
      { id: 'g', label: '~g(14)', side: 'R', dir: 'out' }
    ],
    initState: () => ({ segMask: 0x3F, digit: '0' }),
    eval(i, st) {
      // Bit order: a=bit0 .. g=bit6 (1 = LED segment ON)
      const table = [0x3F, 0x06, 0x5B, 0x4F, 0x66, 0x6D, 0x7D, 0x07, 0x7F, 0x6F, 0x58, 0x4C, 0x62, 0x69, 0x78, 0x00];
      const bi = phPrBit(i.BI, 1), lt = phPrBit(i.LT, 1);
      const bcd = (phPrBit(i.A0) | (phPrBit(i.A1) << 1) | (phPrBit(i.A2) << 2) | (phPrBit(i.A3) << 3)) & 0x0F;
      let mask = table[bcd] ?? 0;
      let digit = bcd <= 9 ? String(bcd) : (bcd === 15 ? ' ' : '?');
      if (bi === 0) { mask = 0; digit = ' '; }
      else if (lt === 0) { mask = 0x7F; digit = '8'; }
      st.segMask = mask;
      st.digit = digit;
      // 74LS47 outputs are active-LOW (0 = ON)
      return {
        outputs: {
          a: (mask & 1) ? 0 : 1, b: (mask & 2) ? 0 : 1, c: (mask & 4) ? 0 : 1,
          d: (mask & 8) ? 0 : 1, e: (mask & 16) ? 0 : 1, f: (mask & 32) ? 0 : 1, g: (mask & 64) ? 0 : 1
        },
        note: bi === 0 ? 'Blank (~BI=0)' : lt === 0 ? 'Lamp Test (8)' : `BCD = ${bcd}`
      };
    }
  },
  '74LS85': {
    code: '74LS85', label: '4-Bit Magnitude Comparator', kind: 'digital', domain: 'sap1', w: 156, h: 196,
    pins: [
      { id: 'A0', label: 'A0(10)', side: 'L', dir: 'in' }, { id: 'A1', label: 'A1(12)', side: 'L', dir: 'in' },
      { id: 'A2', label: 'A2(13)', side: 'L', dir: 'in' }, { id: 'A3', label: 'A3(15)', side: 'L', dir: 'in' },
      { id: 'B0', label: 'B0(9)', side: 'L', dir: 'in' }, { id: 'B1', label: 'B1(11)', side: 'L', dir: 'in' },
      { id: 'B2', label: 'B2(14)', side: 'L', dir: 'in' }, { id: 'B3', label: 'B3(1)', side: 'L', dir: 'in' },
      { id: 'AGB', label: 'A>B(5)', side: 'R', dir: 'out' }, { id: 'AEB', label: 'A=B(6)', side: 'R', dir: 'out' },
      { id: 'ALB', label: 'A<B(7)', side: 'R', dir: 'out' }
    ],
    initState: () => ({}),
    eval(i) {
      const a = phPrBit(i.A0) | (phPrBit(i.A1) << 1) | (phPrBit(i.A2) << 2) | (phPrBit(i.A3) << 3);
      const b = phPrBit(i.B0) | (phPrBit(i.B1) << 1) | (phPrBit(i.B2) << 2) | (phPrBit(i.B3) << 3);
      const agb = a > b ? 1 : 0, aeb = a === b ? 1 : 0, alb = a < b ? 1 : 0;
      const sym = agb ? '>' : aeb ? '=' : '<';
      return { outputs: { AGB: agb, AEB: aeb, ALB: alb }, note: `A(${a}) ${sym} B(${b})` };
    }
  },
  '74LS90': {
    code: '74LS90', label: 'Decade Counter (BCD 0–9)', kind: 'digital', domain: 'sap1', w: 146, h: 132,
    pins: [
      { id: 'CLK', label: 'CLK(14)', side: 'L', dir: 'in' },
      { id: 'R0', label: 'R0(2,3)', side: 'L', dir: 'in' }, { id: 'R9', label: 'R9(6,7)', side: 'L', dir: 'in' },
      { id: 'QA', label: 'QA(12)', side: 'R', dir: 'out' }, { id: 'QB', label: 'QB(9)', side: 'R', dir: 'out' },
      { id: 'QC', label: 'QC(8)', side: 'R', dir: 'out' }, { id: 'QD', label: 'QD(11)', side: 'R', dir: 'out' }
    ],
    initState: () => ({ q: 0, prevClk: 0 }),
    eval(i, st, clkPulse) {
      const r0 = phPrBit(i.R0, 0), r9 = phPrBit(i.R9, 0);
      const hasClkIn = i.CLK !== undefined;
      const clk = clkPulse ? 1 : (hasClkIn ? phPrBit(i.CLK, 0) : (st.prevClk || 0));
      const rising = clkPulse || (hasClkIn && clk === 1 && st.prevClk === 0);
      if (clkPulse) st.prevClk = 0;
      else if (hasClkIn) st.prevClk = clk;
      if (r9 === 1) st.q = 9;
      else if (r0 === 1) st.q = 0;
      else if (rising) st.q = ((st.q || 0) + 1) % 10;
      const q = st.q;
      return {
        outputs: { QA: q & 1, QB: (q >> 1) & 1, QC: (q >> 2) & 1, QD: (q >> 3) & 1 },
        note: `BCD = ${q} (0–9)`
      };
    }
  },
  '74LS139': {
    code: '74LS139', label: '2-to-4 Decoder (~Y)', kind: 'digital', domain: 'sap1', w: 142, h: 128,
    pins: [
      { id: 'G', label: '~G(1)', side: 'L', dir: 'in' },
      { id: 'A', label: 'A(2)', side: 'L', dir: 'in' }, { id: 'B', label: 'B(3)', side: 'L', dir: 'in' },
      { id: 'Y0', label: '~Y0(4)', side: 'R', dir: 'out' }, { id: 'Y1', label: '~Y1(5)', side: 'R', dir: 'out' },
      { id: 'Y2', label: '~Y2(6)', side: 'R', dir: 'out' }, { id: 'Y3', label: '~Y3(7)', side: 'R', dir: 'out' }
    ],
    initState: () => ({}),
    eval(i) {
      const g = phPrBit(i.G, 0);
      const idx = phPrBit(i.A) | (phPrBit(i.B) << 1);
      const out = { Y0: 1, Y1: 1, Y2: 1, Y3: 1 };
      if (g === 0) out[`Y${idx}`] = 0;
      return { outputs: out, note: g === 0 ? `Active ~Y${idx}=0` : 'Disabled (~G=1)' };
    }
  },
  '74LS148': {
    code: '74LS148', label: '8→3 Priority Encoder (~In)', kind: 'digital', domain: 'sap1', w: 160, h: 196,
    pins: [
      { id: 'I0', label: '~I0(10)', side: 'L', dir: 'in' }, { id: 'I1', label: '~I1(11)', side: 'L', dir: 'in' },
      { id: 'I2', label: '~I2(12)', side: 'L', dir: 'in' }, { id: 'I3', label: '~I3(13)', side: 'L', dir: 'in' },
      { id: 'I4', label: '~I4(1)', side: 'L', dir: 'in' }, { id: 'I5', label: '~I5(2)', side: 'L', dir: 'in' },
      { id: 'I6', label: '~I6(3)', side: 'L', dir: 'in' }, { id: 'I7', label: '~I7(4)', side: 'L', dir: 'in' },
      { id: 'A0', label: '~A0(9)', side: 'R', dir: 'out' }, { id: 'A1', label: '~A1(7)', side: 'R', dir: 'out' },
      { id: 'A2', label: '~A2(6)', side: 'R', dir: 'out' }, { id: 'GS', label: '~GS(14)', side: 'R', dir: 'out' }
    ],
    initState: () => ({}),
    eval(i) {
      let hi = -1;
      for (let b = 7; b >= 0; b--) {
        if (phPrBit(i[`I${b}`], 1) === 0) { hi = b; break; }
      }
      if (hi < 0) return { outputs: { A0: 1, A1: 1, A2: 1, GS: 1 }, note: 'Idle (kéo ~Ix=0)' };
      const inv = (~hi) & 7;
      return {
        outputs: { A0: inv & 1, A1: (inv >> 1) & 1, A2: (inv >> 2) & 1, GS: 0 },
        note: `Ưu tiên ~I${hi} → mã ${hi}`
      };
    }
  },
  '74LS595': {
    code: '74LS595', label: '8-Bit Shift Reg SIPO (Arduino)', kind: 'digital', domain: 'sap1', w: 158, h: 168,
    pins: [
      { id: 'SER', label: 'SER(14)', side: 'L', dir: 'in' }, { id: 'CLK', label: 'SRCLK(11)', side: 'L', dir: 'in' },
      { id: 'RCLK', label: 'RCLK(12)', side: 'L', dir: 'in' }, { id: 'CLR', label: '~SRCLR(10)', side: 'L', dir: 'in' },
      { id: 'OE', label: '~OE(13)', side: 'L', dir: 'in' },
      { id: 'Q0', label: 'QA(15)', side: 'R', dir: 'out' }, { id: 'Q1', label: 'QB(1)', side: 'R', dir: 'out' },
      { id: 'Q2', label: 'QC(2)', side: 'R', dir: 'out' }, { id: 'Q3', label: 'QD(3)', side: 'R', dir: 'out' },
      { id: 'QH', label: 'QH\'(9)', side: 'R', dir: 'out' }
    ],
    initState: () => ({ shift: 0, latch: 0, prevClk: 0, prevRclk: 0 }),
    eval(i, st, clkPulse) {
      const clr = phPrBit(i.CLR, 1), oe = phPrBit(i.OE, 0), ser = phPrBit(i.SER, 0);
      const hasClkIn = i.CLK !== undefined;
      const clk = clkPulse ? 1 : (hasClkIn ? phPrBit(i.CLK, 0) : (st.prevClk || 0));
      const srRising = clkPulse || (hasClkIn && clk === 1 && st.prevClk === 0);
      if (clkPulse) st.prevClk = 0;
      else if (hasClkIn) st.prevClk = clk;

      const hasRclk = i.RCLK !== undefined && i.RCLK !== 'Z';
      const rclk = hasRclk ? phPrBit(i.RCLK, 0) : 0;
      const rcRising = hasRclk && rclk === 1 && st.prevRclk === 0;
      if (hasRclk) st.prevRclk = rclk;

      if (clr === 0) st.shift = 0;
      else if (srRising) st.shift = (((st.shift || 0) << 1) | ser) & 0xFF;

      if (rcRising || (!hasRclk && (srRising || clr === 0))) st.latch = st.shift;
      const q = st.latch || 0;
      const qh = (st.shift >> 7) & 1;
      if (oe === 1) return { outputs: { Q0: 'Z', Q1: 'Z', Q2: 'Z', Q3: 'Z', QH: qh }, note: `Lưu 0x${(q & 0xF).toString(16).toUpperCase()} (Hi-Z)` };
      return {
        outputs: { Q0: q & 1, Q1: (q >> 1) & 1, Q2: (q >> 2) & 1, Q3: (q >> 3) & 1, QH: qh },
        note: `SIPO = ${phBin4(q & 0xF)} (0x${(q & 0xF).toString(16).toUpperCase()})`
      };
    }
  },
  CD4017: {
    code: 'CD4017', label: 'Johnson Decade Counter (Q0–Q9 Chạy LED)', kind: 'digital', domain: 'sap1', w: 156, h: 234,
    pins: [
      { id: 'CLK', label: 'CLK(14)', side: 'L', dir: 'in' },
      { id: 'EN', label: '~INH(13)', side: 'L', dir: 'in' }, { id: 'RST', label: 'RST(15)', side: 'L', dir: 'in' },
      { id: 'Q0', label: 'Q0(3)', side: 'R', dir: 'out' }, { id: 'Q1', label: 'Q1(2)', side: 'R', dir: 'out' },
      { id: 'Q2', label: 'Q2(4)', side: 'R', dir: 'out' }, { id: 'Q3', label: 'Q3(7)', side: 'R', dir: 'out' },
      { id: 'Q4', label: 'Q4(10)', side: 'R', dir: 'out' }, { id: 'Q5', label: 'Q5(1)', side: 'R', dir: 'out' },
      { id: 'Q6', label: 'Q6(5)', side: 'R', dir: 'out' }, { id: 'Q7', label: 'Q7(6)', side: 'R', dir: 'out' },
      { id: 'Q8', label: 'Q8(9)', side: 'R', dir: 'out' }, { id: 'Q9', label: 'Q9(11)', side: 'R', dir: 'out' },
      { id: 'CO', label: 'CO(12)', side: 'R', dir: 'out' }
    ],
    initState: () => ({ step: 0, prevClk: 0 }),
    eval(i, st, clkPulse) {
      const rst = phPrBit(i.RST, 0), inh = phPrBit(i.EN, 0);
      const hasClkIn = i.CLK !== undefined;
      const clk = clkPulse ? 1 : (hasClkIn ? phPrBit(i.CLK, 0) : (st.prevClk || 0));
      const rising = clkPulse || (hasClkIn && clk === 1 && st.prevClk === 0);
      if (clkPulse) st.prevClk = 0;
      else if (hasClkIn) st.prevClk = clk;
      if (rst === 1) st.step = 0;
      else if (rising && inh === 0) st.step = ((st.step || 0) + 1) % 10;
      const s = st.step || 0;
      const out = { Q0: 0, Q1: 0, Q2: 0, Q3: 0, Q4: 0, Q5: 0, Q6: 0, Q7: 0, Q8: 0, Q9: 0, CO: s < 5 ? 1 : 0 };
      out[`Q${s}`] = 1;
      return { outputs: out, note: `Bước Q${s} (0–9)` };
    }
  },
  '74LS14': {
    code: '74LS14', label: 'Hex Schmitt Trigger NOT (Trễ 0.9V/1.7V)', kind: 'digital', domain: 'both', w: 142, h: 112,
    pins: [
      { id: '1A', label: '1A(1)', side: 'L', dir: 'in' }, { id: '2A', label: '2A(3)', side: 'L', dir: 'in' }, { id: '3A', label: '3A(5)', side: 'L', dir: 'in' },
      { id: '1Y', label: '1Y(2)', side: 'R', dir: 'out' }, { id: '2Y', label: '2Y(4)', side: 'R', dir: 'out' }, { id: '3Y', label: '3Y(6)', side: 'R', dir: 'out' }
    ],
    initState: () => ({ y1: 1, y2: 1, y3: 1 }),
    eval(i, st) {
      const stepGate = (inVal, key) => {
        if (inVal === undefined || inVal === 'Z') { st[key] = 1; return 1; }
        const v = phPrVolt(inVal, 0);
        if (v >= 1.7) st[key] = 0;
        else if (v <= 0.9) st[key] = 1;
        return st[key] ? 1 : 0;
      };
      const y1 = stepGate(i['1A'], 'y1');
      const y2 = stepGate(i['2A'], 'y2');
      const y3 = stepGate(i['3A'], 'y3');
      return { outputs: { '1Y': y1, '2Y': y2, '3Y': y3 }, note: `Schmitt ${y1}${y2}${y3} (VT 0.9/1.7V)` };
    }
  },
  '74LS10': {
    code: '74LS10', label: 'Triple 3-Input NAND Gate', kind: 'digital', domain: 'sap1', w: 140, h: 148,
    pins: [
      { id: '1A', label: '1A(1)', side: 'L', dir: 'in' }, { id: '1B', label: '1B(2)', side: 'L', dir: 'in' }, { id: '1C', label: '1C(13)', side: 'L', dir: 'in' },
      { id: '2A', label: '2A(3)', side: 'L', dir: 'in' }, { id: '2B', label: '2B(4)', side: 'L', dir: 'in' }, { id: '2C', label: '2C(5)', side: 'L', dir: 'in' },
      { id: '1Y', label: '1Y(12)', side: 'R', dir: 'out' }, { id: '2Y', label: '2Y(6)', side: 'R', dir: 'out' }
    ],
    initState: () => ({}),
    eval(i) {
      const y1 = (phPrBit(i['1A'], 1) & phPrBit(i['1B'], 1) & phPrBit(i['1C'], 1)) ? 0 : 1;
      const y2 = (phPrBit(i['2A'], 1) & phPrBit(i['2B'], 1) & phPrBit(i['2C'], 1)) ? 0 : 1;
      return { outputs: { '1Y': y1, '2Y': y2 }, note: `3-in NAND: ${y1},${y2}` };
    }
  },
  '74LS11': {
    code: '74LS11', label: 'Triple 3-Input AND Gate', kind: 'digital', domain: 'sap1', w: 140, h: 148,
    pins: [
      { id: '1A', label: '1A(1)', side: 'L', dir: 'in' }, { id: '1B', label: '1B(2)', side: 'L', dir: 'in' }, { id: '1C', label: '1C(13)', side: 'L', dir: 'in' },
      { id: '2A', label: '2A(3)', side: 'L', dir: 'in' }, { id: '2B', label: '2B(4)', side: 'L', dir: 'in' }, { id: '2C', label: '2C(5)', side: 'L', dir: 'in' },
      { id: '1Y', label: '1Y(12)', side: 'R', dir: 'out' }, { id: '2Y', label: '2Y(6)', side: 'R', dir: 'out' }
    ],
    initState: () => ({}),
    eval(i) {
      const y1 = (phPrBit(i['1A'], 0) & phPrBit(i['1B'], 0) & phPrBit(i['1C'], 0)) ? 1 : 0;
      const y2 = (phPrBit(i['2A'], 0) & phPrBit(i['2B'], 0) & phPrBit(i['2C'], 0)) ? 1 : 0;
      return { outputs: { '1Y': y1, '2Y': y2 }, note: `3-in AND: ${y1},${y2}` };
    }
  },
  '74LS27': {
    code: '74LS27', label: 'Triple 3-Input NOR Gate', kind: 'digital', domain: 'sap1', w: 140, h: 148,
    pins: [
      { id: '1A', label: '1A(1)', side: 'L', dir: 'in' }, { id: '1B', label: '1B(2)', side: 'L', dir: 'in' }, { id: '1C', label: '1C(13)', side: 'L', dir: 'in' },
      { id: '2A', label: '2A(3)', side: 'L', dir: 'in' }, { id: '2B', label: '2B(4)', side: 'L', dir: 'in' }, { id: '2C', label: '2C(5)', side: 'L', dir: 'in' },
      { id: '1Y', label: '1Y(12)', side: 'R', dir: 'out' }, { id: '2Y', label: '2Y(6)', side: 'R', dir: 'out' }
    ],
    initState: () => ({}),
    eval(i) {
      const y1 = (phPrBit(i['1A'], 0) | phPrBit(i['1B'], 0) | phPrBit(i['1C'], 0)) ? 0 : 1;
      const y2 = (phPrBit(i['2A'], 0) | phPrBit(i['2B'], 0) | phPrBit(i['2C'], 0)) ? 0 : 1;
      return { outputs: { '1Y': y1, '2Y': y2 }, note: `3-in NOR: ${y1},${y2}` };
    }
  },
  '74LS20': {
    code: '74LS20', label: 'Dual 4-Input NAND Gate', kind: 'digital', domain: 'sap1', w: 144, h: 178,
    pins: [
      { id: '1A', label: '1A(1)', side: 'L', dir: 'in' }, { id: '1B', label: '1B(2)', side: 'L', dir: 'in' },
      { id: '1C', label: '1C(4)', side: 'L', dir: 'in' }, { id: '1D', label: '1D(5)', side: 'L', dir: 'in' },
      { id: '2A', label: '2A(9)', side: 'L', dir: 'in' }, { id: '2B', label: '2B(10)', side: 'L', dir: 'in' },
      { id: '2C', label: '2C(12)', side: 'L', dir: 'in' }, { id: '2D', label: '2D(13)', side: 'L', dir: 'in' },
      { id: '1Y', label: '1Y(6)', side: 'R', dir: 'out' }, { id: '2Y', label: '2Y(8)', side: 'R', dir: 'out' }
    ],
    initState: () => ({}),
    eval(i) {
      const y1 = (phPrBit(i['1A'], 1) & phPrBit(i['1B'], 1) & phPrBit(i['1C'], 1) & phPrBit(i['1D'], 1)) ? 0 : 1;
      const y2 = (phPrBit(i['2A'], 1) & phPrBit(i['2B'], 1) & phPrBit(i['2C'], 1) & phPrBit(i['2D'], 1)) ? 0 : 1;
      return { outputs: { '1Y': y1, '2Y': y2 }, note: `4-in NAND: ${y1},${y2}` };
    }
  },
  '74LS21': {
    code: '74LS21', label: 'Dual 4-Input AND Gate', kind: 'digital', domain: 'sap1', w: 144, h: 178,
    pins: [
      { id: '1A', label: '1A(1)', side: 'L', dir: 'in' }, { id: '1B', label: '1B(2)', side: 'L', dir: 'in' },
      { id: '1C', label: '1C(4)', side: 'L', dir: 'in' }, { id: '1D', label: '1D(5)', side: 'L', dir: 'in' },
      { id: '2A', label: '2A(9)', side: 'L', dir: 'in' }, { id: '2B', label: '2B(10)', side: 'L', dir: 'in' },
      { id: '2C', label: '2C(12)', side: 'L', dir: 'in' }, { id: '2D', label: '2D(13)', side: 'L', dir: 'in' },
      { id: '1Y', label: '1Y(6)', side: 'R', dir: 'out' }, { id: '2Y', label: '2Y(8)', side: 'R', dir: 'out' }
    ],
    initState: () => ({}),
    eval(i) {
      const y1 = (phPrBit(i['1A'], 0) & phPrBit(i['1B'], 0) & phPrBit(i['1C'], 0) & phPrBit(i['1D'], 0)) ? 1 : 0;
      const y2 = (phPrBit(i['2A'], 0) & phPrBit(i['2B'], 0) & phPrBit(i['2C'], 0) & phPrBit(i['2D'], 0)) ? 1 : 0;
      return { outputs: { '1Y': y1, '2Y': y2 }, note: `4-in AND: ${y1},${y2}` };
    }
  },
  '74LS30': {
    code: '74LS30', label: '8-Input NAND Gate (Giải mã 8 bit)', kind: 'digital', domain: 'sap1', w: 142, h: 178,
    pins: [
      { id: 'A', label: 'A(1)', side: 'L', dir: 'in' }, { id: 'B', label: 'B(2)', side: 'L', dir: 'in' },
      { id: 'C', label: 'C(3)', side: 'L', dir: 'in' }, { id: 'D', label: 'D(4)', side: 'L', dir: 'in' },
      { id: 'E', label: 'E(5)', side: 'L', dir: 'in' }, { id: 'F', label: 'F(6)', side: 'L', dir: 'in' },
      { id: 'G', label: 'G(11)', side: 'L', dir: 'in' }, { id: 'H', label: 'H(12)', side: 'L', dir: 'in' },
      { id: 'Y', label: 'Y(8)', side: 'R', dir: 'out' }
    ],
    initState: () => ({}),
    eval(i) {
      const ks = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'];
      let highCnt = 0;
      ks.forEach(k => { if (phPrBit(i[k], 1) === 1) highCnt++; });
      const y = highCnt === 8 ? 0 : 1;
      return { outputs: { Y: y }, note: `8-in NAND (${highCnt}/8=1) → Y=${y}` };
    }
  },
  '74LS266': {
    code: '74LS266', label: 'Quad 2-Input XNOR (So bằng)', kind: 'digital', domain: 'sap1', w: 136, h: 112,
    pins: [
      { id: '1A', label: '1A(1)', side: 'L', dir: 'in' }, { id: '1B', label: '1B(2)', side: 'L', dir: 'in' },
      { id: '2A', label: '2A(5)', side: 'L', dir: 'in' }, { id: '2B', label: '2B(6)', side: 'L', dir: 'in' },
      { id: '1Y', label: '1Y(3)', side: 'R', dir: 'out' }, { id: '2Y', label: '2Y(4)', side: 'R', dir: 'out' }
    ],
    initState: () => ({}),
    eval(i) {
      const y1 = phPrBit(i['1A'], 0) === phPrBit(i['1B'], 0) ? 1 : 0;
      const y2 = phPrBit(i['2A'], 0) === phPrBit(i['2B'], 0) ? 1 : 0;
      return { outputs: { '1Y': y1, '2Y': y2 }, note: `XNOR = ${y1},${y2}` };
    }
  },
  '74LS125': {
    code: '74LS125', label: 'Quad Tri-State Buffer (~OE)', kind: 'digital', domain: 'sap1', w: 144, h: 116,
    pins: [
      { id: '1OE', label: '~1OE(1)', side: 'L', dir: 'in' }, { id: '1A', label: '1A(2)', side: 'L', dir: 'in' },
      { id: '2OE', label: '~2OE(4)', side: 'L', dir: 'in' }, { id: '2A', label: '2A(5)', side: 'L', dir: 'in' },
      { id: '1Y', label: '1Y(3)', side: 'R', dir: 'out' }, { id: '2Y', label: '2Y(6)', side: 'R', dir: 'out' }
    ],
    initState: () => ({}),
    eval(i) {
      const oe1 = phPrBit(i['1OE'], 0), oe2 = phPrBit(i['2OE'], 0);
      const y1 = oe1 === 0 ? phPrBit(i['1A'], 0) : 'Z';
      const y2 = oe2 === 0 ? phPrBit(i['2A'], 0) : 'Z';
      return { outputs: { '1Y': y1, '2Y': y2 }, note: `Buf: ${y1},${y2}` };
    }
  },
  '74LS151': {
    code: '74LS151', label: '8-to-1 Multiplexer (Chọn 1/8)', kind: 'digital', domain: 'sap1', w: 156, h: 244,
    pins: [
      { id: 'D0', label: 'D0(4)', side: 'L', dir: 'in' }, { id: 'D1', label: 'D1(3)', side: 'L', dir: 'in' },
      { id: 'D2', label: 'D2(2)', side: 'L', dir: 'in' }, { id: 'D3', label: 'D3(1)', side: 'L', dir: 'in' },
      { id: 'D4', label: 'D4(15)', side: 'L', dir: 'in' }, { id: 'D5', label: 'D5(14)', side: 'L', dir: 'in' },
      { id: 'D6', label: 'D6(13)', side: 'L', dir: 'in' }, { id: 'D7', label: 'D7(12)', side: 'L', dir: 'in' },
      { id: 'S0', label: 'S0(11)', side: 'L', dir: 'in' }, { id: 'S1', label: 'S1(10)', side: 'L', dir: 'in' },
      { id: 'S2', label: 'S2(9)', side: 'L', dir: 'in' }, { id: 'G', label: '~G(7)', side: 'L', dir: 'in' },
      { id: 'Y', label: 'Y(5)', side: 'R', dir: 'out' }, { id: 'W', label: '~W(6)', side: 'R', dir: 'out' }
    ],
    initState: () => ({}),
    eval(i) {
      const g = phPrBit(i.G, 0);
      const sel = (phPrBit(i.S2, 0) << 2) | (phPrBit(i.S1, 0) << 1) | phPrBit(i.S0, 0);
      const y = g === 1 ? 0 : phPrBit(i[`D${sel}`], 0);
      return { outputs: { Y: y, W: y ^ 1 }, note: g === 1 ? 'Tắt (~G=1)' : `D${sel} → Y=${y}` };
    }
  },
  '74LS193': {
    code: '74LS193', label: '4-Bit Sync Up/Down Counter', kind: 'digital', domain: 'sap1', w: 162, h: 184,
    pins: [
      { id: 'UP', label: 'UP(5)', side: 'L', dir: 'in' }, { id: 'DN', label: 'DN(4)', side: 'L', dir: 'in' },
      { id: 'PL', label: '~PL(11)', side: 'L', dir: 'in' }, { id: 'MR', label: 'MR(14)', side: 'L', dir: 'in' },
      { id: 'D0', label: 'D0(15)', side: 'L', dir: 'in' }, { id: 'D1', label: 'D1(1)', side: 'L', dir: 'in' },
      { id: 'D2', label: 'D2(10)', side: 'L', dir: 'in' }, { id: 'D3', label: 'D3(9)', side: 'L', dir: 'in' },
      { id: 'Q0', label: 'Q0(3)', side: 'R', dir: 'out' }, { id: 'Q1', label: 'Q1(2)', side: 'R', dir: 'out' },
      { id: 'Q2', label: 'Q2(6)', side: 'R', dir: 'out' }, { id: 'Q3', label: 'Q3(7)', side: 'R', dir: 'out' },
      { id: 'TCU', label: '~TCU(12)', side: 'R', dir: 'out' }, { id: 'TCD', label: '~TCD(13)', side: 'R', dir: 'out' }
    ],
    initState: () => ({ q: 0, prevUp: 1, prevDn: 1 }),
    eval(i, st, clkPulse) {
      const mr = phPrBit(i.MR, 0), pl = phPrBit(i.PL, 1);
      const hasUp = i.UP !== undefined && i.UP !== 'Z';
      const hasDn = i.DN !== undefined && i.DN !== 'Z';
      const up = clkPulse ? 1 : (hasUp ? phPrBit(i.UP, 1) : (st.prevUp ?? 1));
      const dn = hasDn ? phPrBit(i.DN, 1) : (st.prevDn ?? 1);
      const upRise = clkPulse || (hasUp && up === 1 && st.prevUp === 0);
      const dnRise = !clkPulse && hasDn && dn === 1 && st.prevDn === 0;
      if (clkPulse) st.prevUp = 0;
      else if (hasUp) st.prevUp = up;
      if (hasDn) st.prevDn = dn;

      const dVal = (phPrBit(i.D3, 0) << 3) | (phPrBit(i.D2, 0) << 2) | (phPrBit(i.D1, 0) << 1) | phPrBit(i.D0, 0);
      if (mr === 1) st.q = 0;
      else if (pl === 0) st.q = dVal;
      else if (upRise) st.q = ((st.q || 0) + 1) & 0x0F;
      else if (dnRise) st.q = ((st.q || 0) + 15) & 0x0F;

      const q = st.q || 0;
      const tcu = (q === 15 && up === 0) ? 0 : 1;
      const tcd = (q === 0 && dn === 0) ? 0 : 1;
      return {
        outputs: { Q0: q & 1, Q1: (q >> 1) & 1, Q2: (q >> 2) & 1, Q3: (q >> 3) & 1, TCU: tcu, TCD: tcd },
        note: `Up/Dn = ${q} (${phBin4(q)})`
      };
    }
  },
  '74LS373': {
    code: '74LS373', label: 'Octal Transparent D-Latch (8-Bit)', kind: 'digital', domain: 'sap1', w: 158, h: 214,
    pins: [
      { id: 'LE', label: 'LE(11)', side: 'L', dir: 'in' }, { id: 'OE', label: '~OE(1)', side: 'L', dir: 'in' },
      { id: 'D0', label: 'D0(3)', side: 'L', dir: 'in' }, { id: 'D1', label: 'D1(4)', side: 'L', dir: 'in' },
      { id: 'D2', label: 'D2(7)', side: 'L', dir: 'in' }, { id: 'D3', label: 'D3(8)', side: 'L', dir: 'in' },
      { id: 'D4', label: 'D4(13)', side: 'L', dir: 'in' }, { id: 'D5', label: 'D5(14)', side: 'L', dir: 'in' },
      { id: 'D6', label: 'D6(17)', side: 'L', dir: 'in' }, { id: 'D7', label: 'D7(18)', side: 'L', dir: 'in' },
      { id: 'Q0', label: 'Q0(2)', side: 'R', dir: 'out' }, { id: 'Q1', label: 'Q1(5)', side: 'R', dir: 'out' },
      { id: 'Q2', label: 'Q2(6)', side: 'R', dir: 'out' }, { id: 'Q3', label: 'Q3(9)', side: 'R', dir: 'out' },
      { id: 'Q4', label: 'Q4(12)', side: 'R', dir: 'out' }, { id: 'Q5', label: 'Q5(15)', side: 'R', dir: 'out' },
      { id: 'Q6', label: 'Q6(16)', side: 'R', dir: 'out' }, { id: 'Q7', label: 'Q7(19)', side: 'R', dir: 'out' }
    ],
    initState: () => ({ latch: 0 }),
    eval(i, st) {
      const le = phPrBit(i.LE, 1), oe = phPrBit(i.OE, 0);
      if (le === 1) {
        let d = 0;
        for (let b = 0; b < 8; b++) d |= (phPrBit(i[`D${b}`], 0) << b);
        st.latch = d;
      }
      const q = st.latch || 0;
      const outputs = {};
      for (let b = 0; b < 8; b++) outputs[`Q${b}`] = oe === 1 ? 'Z' : ((q >> b) & 1);
      return { outputs, note: `${oe === 1 ? 'Hi-Z ' : ''}0x${q.toString(16).toUpperCase().padStart(2, '0')} (${le ? 'Trong' : 'Chốt'})` };
    }
  },
  '74LS374': {
    code: '74LS374', label: 'Octal Edge D Flip-Flop (8-Bit Reg)', kind: 'digital', domain: 'sap1', w: 158, h: 214,
    pins: [
      { id: 'CLK', label: 'CLK(11)', side: 'L', dir: 'in' }, { id: 'OE', label: '~OE(1)', side: 'L', dir: 'in' },
      { id: 'D0', label: 'D0(3)', side: 'L', dir: 'in' }, { id: 'D1', label: 'D1(4)', side: 'L', dir: 'in' },
      { id: 'D2', label: 'D2(7)', side: 'L', dir: 'in' }, { id: 'D3', label: 'D3(8)', side: 'L', dir: 'in' },
      { id: 'D4', label: 'D4(13)', side: 'L', dir: 'in' }, { id: 'D5', label: 'D5(14)', side: 'L', dir: 'in' },
      { id: 'D6', label: 'D6(17)', side: 'L', dir: 'in' }, { id: 'D7', label: 'D7(18)', side: 'L', dir: 'in' },
      { id: 'Q0', label: 'Q0(2)', side: 'R', dir: 'out' }, { id: 'Q1', label: 'Q1(5)', side: 'R', dir: 'out' },
      { id: 'Q2', label: 'Q2(6)', side: 'R', dir: 'out' }, { id: 'Q3', label: 'Q3(9)', side: 'R', dir: 'out' },
      { id: 'Q4', label: 'Q4(12)', side: 'R', dir: 'out' }, { id: 'Q5', label: 'Q5(15)', side: 'R', dir: 'out' },
      { id: 'Q6', label: 'Q6(16)', side: 'R', dir: 'out' }, { id: 'Q7', label: 'Q7(19)', side: 'R', dir: 'out' }
    ],
    initState: () => ({ q: 0, prevClk: 0 }),
    eval(i, st, clkPulse) {
      const oe = phPrBit(i.OE, 0);
      const hasClk = i.CLK !== undefined && i.CLK !== 'Z';
      const clk = clkPulse ? 1 : (hasClk ? phPrBit(i.CLK, 0) : (st.prevClk || 0));
      const rising = clkPulse || (hasClk && clk === 1 && st.prevClk === 0);
      if (clkPulse) st.prevClk = 0;
      else if (hasClk) st.prevClk = clk;
      if (rising) {
        let d = 0;
        for (let b = 0; b < 8; b++) d |= (phPrBit(i[`D${b}`], 0) << b);
        st.q = d;
      }
      const q = st.q || 0;
      const outputs = {};
      for (let b = 0; b < 8; b++) outputs[`Q${b}`] = oe === 1 ? 'Z' : ((q >> b) & 1);
      return { outputs, note: `${oe === 1 ? 'Hi-Z ' : ''}Reg 0x${q.toString(16).toUpperCase().padStart(2, '0')}` };
    }
  },
  '74LS181': {
    code: '74LS181', label: '4-Bit ALU (Số học & Logic)', kind: 'digital', domain: 'sap1', w: 164, h: 218,
    pins: [
      { id: 'A0', label: 'A0(2)', side: 'L', dir: 'in' }, { id: 'A1', label: 'A1(23)', side: 'L', dir: 'in' },
      { id: 'A2', label: 'A2(21)', side: 'L', dir: 'in' }, { id: 'A3', label: 'A3(19)', side: 'L', dir: 'in' },
      { id: 'B0', label: 'B0(1)', side: 'L', dir: 'in' }, { id: 'B1', label: 'B1(22)', side: 'L', dir: 'in' },
      { id: 'B2', label: 'B2(20)', side: 'L', dir: 'in' }, { id: 'B3', label: 'B3(18)', side: 'L', dir: 'in' },
      { id: 'M', label: 'M(8)', side: 'L', dir: 'in' }, { id: 'CN', label: 'Cn(7)', side: 'L', dir: 'in' },
      { id: 'F0', label: 'F0(9)', side: 'R', dir: 'out' }, { id: 'F1', label: 'F1(10)', side: 'R', dir: 'out' },
      { id: 'F2', label: 'F2(11)', side: 'R', dir: 'out' }, { id: 'F3', label: 'F3(13)', side: 'R', dir: 'out' },
      { id: 'AEB', label: 'A=B(14)', side: 'R', dir: 'out' }, { id: 'COUT', label: 'Cout(16)', side: 'R', dir: 'out' }
    ],
    initState: () => ({ op: 'ADD' }),
    eval(i, st) {
      const a = (phPrBit(i.A3, 0) << 3) | (phPrBit(i.A2, 0) << 2) | (phPrBit(i.A1, 0) << 1) | phPrBit(i.A0, 0);
      const b = (phPrBit(i.B3, 0) << 3) | (phPrBit(i.B2, 0) << 2) | (phPrBit(i.B1, 0) << 1) | phPrBit(i.B0, 0);
      const cn = phPrBit(i.CN, 0);
      const mPin = phPrBit(i.M, 0);
      const op = st.op || 'ADD';
      let f = 0, cout = 0, lbl = op;
      if (op === 'ADD' && !mPin) { const s = a + b + cn; f = s & 0xF; cout = (s >> 4) & 1; lbl = `${a}+${b}${cn ? '+1' : ''}`; }
      else if (op === 'SUB' && !mPin) { const s = a + ((~b) & 0xF) + (1 - cn); f = s & 0xF; cout = (s >> 4) & 1; lbl = `${a}−${b}`; }
      else if (op === 'INC' && !mPin) { const s = a + 1; f = s & 0xF; cout = (s >> 4) & 1; lbl = `${a}+1`; }
      else if (op === 'DEC' && !mPin) { const s = a + 15; f = s & 0xF; cout = (s >> 4) & 1; lbl = `${a}−1`; }
      else if (op === 'AND' || (mPin && op === 'ADD')) { f = a & b; lbl = `${a}&${b}`; }
      else if (op === 'OR' || (mPin && op === 'SUB')) { f = a | b; lbl = `${a}|${b}`; }
      else if (op === 'XOR') { f = a ^ b; lbl = `${a}^${b}`; }
      else { f = (~a) & 0xF; lbl = `~${a}`; }
      return {
        outputs: { F0: f & 1, F1: (f >> 1) & 1, F2: (f >> 2) & 1, F3: (f >> 3) & 1, AEB: a === b ? 1 : 0, COUT: cout },
        note: `ALU ${lbl}=${f} (0x${f.toString(16).toUpperCase()})`
      };
    }
  },
  CD4511: {
    code: 'CD4511', label: 'CMOS BCD → 7-Seg Latch/Driver', kind: 'digital', domain: 'sap1', w: 158, h: 176,
    pins: [
      { id: 'A0', label: 'A(7)', side: 'L', dir: 'in' }, { id: 'A1', label: 'B(1)', side: 'L', dir: 'in' },
      { id: 'A2', label: 'C(2)', side: 'L', dir: 'in' }, { id: 'A3', label: 'D(6)', side: 'L', dir: 'in' },
      { id: 'LE', label: 'LE(5)', side: 'L', dir: 'in' }, { id: 'BI', label: '~BI(4)', side: 'L', dir: 'in' },
      { id: 'LT', label: '~LT(3)', side: 'L', dir: 'in' },
      { id: 'SA', label: 'a(13)', side: 'R', dir: 'out' }, { id: 'SB', label: 'b(12)', side: 'R', dir: 'out' },
      { id: 'SC', label: 'c(11)', side: 'R', dir: 'out' }, { id: 'SD', label: 'd(10)', side: 'R', dir: 'out' },
      { id: 'SE', label: 'e(9)', side: 'R', dir: 'out' }, { id: 'SF', label: 'f(15)', side: 'R', dir: 'out' },
      { id: 'SG', label: 'g(14)', side: 'R', dir: 'out' }
    ],
    initState: () => ({ bcd: 0, segMask: 0x3F }),
    eval(i, st) {
      const lt = phPrBit(i.LT, 1), bi = phPrBit(i.BI, 1), le = phPrBit(i.LE, 0);
      if (le === 0) {
        st.bcd = (phPrBit(i.A3, 0) << 3) | (phPrBit(i.A2, 0) << 2) | (phPrBit(i.A1, 0) << 1) | phPrBit(i.A0, 0);
      }
      const bcd = st.bcd || 0;
      const tbl = [0x3F, 0x06, 0x5B, 0x4F, 0x66, 0x6D, 0x7D, 0x07, 0x7F, 0x6F];
      let seg = bcd <= 9 ? tbl[bcd] : 0x00; // CD4511 blanks on 10..15!
      if (lt === 0) seg = 0x7F;
      else if (bi === 0) seg = 0x00;
      st.segMask = seg;
      return {
        outputs: {
          SA: (seg >> 0) & 1, SB: (seg >> 1) & 1, SC: (seg >> 2) & 1,
          SD: (seg >> 3) & 1, SE: (seg >> 4) & 1, SF: (seg >> 5) & 1, SG: (seg >> 6) & 1
        },
        note: lt === 0 ? 'Lamp Test (8)' : bi === 0 ? 'Blank' : bcd <= 9 ? `BCD=${bcd}${le ? ' (Chốt)' : ''}` : `Blank (${bcd}>9)`
      };
    }
  },
  NE555: {
    code: 'NE555', label: 'Timer / Debounce', kind: 'mixed', domain: 'both', w: 132, h: 108,
    pins: [
      { id: 'TRIG', label: 'TRIG(2)', side: 'L', dir: 'in' }, { id: 'THRES', label: 'THRS(6)', side: 'L', dir: 'in' },
      { id: 'RST', label: '~RST(4)', side: 'L', dir: 'in' },
      { id: 'OUT', label: 'OUT(3)', side: 'R', dir: 'out' }, { id: 'DISCH', label: 'DISC(7)', side: 'R', dir: 'out' }
    ],
    initState: () => ({ out: 0 }),
    eval(i, st, clkPulse) {
      const rst = phPrBit(i.RST, 1);
      const trigV = phPrVolt(i.TRIG, 3.0);
      const thresV = phPrVolt(i.THRES, 2.0);
      if (rst === 0) st.out = 0;
      else if (trigV < 1.67) st.out = 1;
      else if (thresV > 3.33) st.out = 0;
      else if (clkPulse) st.out = st.out ^ 1;
      return { outputs: { OUT: st.out, DISCH: st.out ? 'Z' : 0 }, note: `OUT=${st.out ? '+5V (1)' : '0V (0)'}` };
    }
  },

  // ---------- 7 ANALOG / MIXED ICs ----------
  TL074: {
    code: 'TL074', label: 'Quad JFET Op-Amp', kind: 'analog', domain: 'analog', w: 152, h: 120,
    pins: [
      { id: 'V1', label: 'In1 (10k)', side: 'L', dir: 'in' }, { id: 'V2', label: 'In2 (10k)', side: 'L', dir: 'in' },
      { id: 'VP', label: 'NonInv(+)', side: 'L', dir: 'in' },
      { id: 'OUT', label: 'OUT(1)', side: 'R', dir: 'out' }
    ],
    initState: () => ({ gain: -1, vcc: 12, vee: -12 }),
    eval(i, st) {
      const v1 = phPrVolt(i.V1, 0), v2 = phPrVolt(i.V2, 0), vp = phPrVolt(i.VP, 0);
      const raw = vp * 3 - (v1 + v2);
      const out = phPrClamp(raw, -11.8, 11.8);
      const warn = Math.abs(raw) >= 11.8 ? '⚠️ Bão hòa ±11.8V (TL074 rail)!' : '';
      return { outputs: { OUT: out }, note: `ΣOut = ${out >= 0 ? '+' : ''}${out.toFixed(2)}V`, warn };
    }
  },
  AD633JN: {
    code: 'AD633JN', label: '4-Quad Multiplier', kind: 'analog', domain: 'analog', w: 152, h: 132,
    pins: [
      { id: 'X1', label: 'X1(1)', side: 'L', dir: 'in' }, { id: 'X2', label: 'X2(2)', side: 'L', dir: 'in' },
      { id: 'Y1', label: 'Y1(3)', side: 'L', dir: 'in' }, { id: 'Z', label: 'Z(6)', side: 'L', dir: 'in' },
      { id: 'W', label: 'W(7)', side: 'R', dir: 'out' }
    ],
    initState: () => ({}),
    eval(i) {
      const x = phPrVolt(i.X1, 0) - phPrVolt(i.X2, 0);
      const y = phPrVolt(i.Y1, 0);
      const z = phPrVolt(i.Z, 0);
      const raw = (x * y) / 10.0 + z;
      const w = phPrClamp(raw, -12.5, 12.5);
      return { outputs: { W: w }, note: `W=${w >= 0 ? '+' : ''}${w.toFixed(2)}V`, warn: Math.abs(raw) >= 12 ? '⚠️ Bão hòa AD633 ±12.5V!' : '' };
    }
  },
  DG412DJ: {
    code: 'DG412DJ', label: 'Quad Analog SW (NO)', kind: 'mixed', domain: 'analog', w: 152, h: 120,
    pins: [
      { id: 'IN1', label: 'IN1(1)', side: 'L', dir: 'in' }, { id: 'S1', label: 'S1(3)', side: 'L', dir: 'in' },
      { id: 'IN2', label: 'IN2(16)', side: 'L', dir: 'in' }, { id: 'S2', label: 'S2(14)', side: 'L', dir: 'in' },
      { id: 'D1', label: 'D1(2)', side: 'R', dir: 'out' }, { id: 'D2', label: 'D2(15)', side: 'R', dir: 'out' }
    ],
    initState: () => ({}),
    eval(i) {
      const on1 = phPrBit(i.IN1, 0) === 1, on2 = phPrBit(i.IN2, 0) === 1;
      const d1 = on1 ? (i.S1 !== undefined && i.S1 !== 'Z' ? phPrVolt(i.S1, 0) : 0) : 'Z';
      const d2 = on2 ? (i.S2 !== undefined && i.S2 !== 'Z' ? phPrVolt(i.S2, 0) : 0) : 'Z';
      return { outputs: { D1: d1, D2: d2 }, note: `SW1:${on1 ? 'ĐÓNG' : 'HỞ'} • SW2:${on2 ? 'ĐÓNG' : 'HỞ'}` };
    }
  },
  LM311: {
    code: 'LM311', label: 'Voltage Comparator', kind: 'mixed', domain: 'analog', w: 146, h: 112,
    pins: [
      { id: 'VP', label: 'IN+(2)', side: 'L', dir: 'in' }, { id: 'VN', label: 'IN-(3)', side: 'L', dir: 'in' },
      { id: 'PU', label: 'PullUp(7)', side: 'L', dir: 'in' },
      { id: 'OUT', label: 'OUT(7)', side: 'R', dir: 'out' }
    ],
    initState: () => ({ pullup: 1, pin1Gnd: 1 }),
    eval(i, st) {
      const vp = phPrVolt(i.VP, 0), vn = phPrVolt(i.VN, 0);
      const hasPu = i.PU !== undefined && i.PU !== 'Z' && i.PU !== 'ERR';
      const pu = hasPu ? phPrBit(i.PU, 1) : st.pullup;
      const extPu = !!st._extPullUp;
      if (!pu && !extPu) return { outputs: { OUT: 'Z' }, note: 'FLOATING!', warn: 'CẠM BẪY: LM311 cần điện trở Pull-up 4.7kΩ (R_PU) lên +5V!' };
      const high = vp >= vn;
      if (extPu && !pu) {
        return { outputs: { OUT: high ? 'Z' : 0.0 }, note: high ? '+5V (R_PU kéo lên)' : '0V (Open-Coll kéo xuống)' };
      }
      return { outputs: { OUT: high ? 5.0 : 0.0 }, note: high ? '+5V (HIGH)' : '0V (LOW)' };
    }
  },
  TL431: {
    code: 'TL431', label: 'Ref ±10.00V (TO-92)', kind: 'analog', domain: 'analog', w: 138, h: 86,
    pins: [
      { id: 'R1', label: 'R1(kΩ)', side: 'L', dir: 'in' },
      { id: 'VK', label: 'K Out', side: 'R', dir: 'out' }
    ],
    initState: () => ({ r1: 30.06, r2: 10.0 }),
    eval(i, st) {
      const hasR1 = i.R1 !== undefined && i.R1 !== 'Z' && i.R1 !== 'ERR';
      const r1 = hasR1 ? Math.max(0, phPrVolt(i.R1, st.r1)) : st.r1;
      const vk = phPrClamp(2.495 * (1 + r1 / Math.max(0.1, st.r2)), 2.5, 11.8);
      return { outputs: { VK: vk }, note: `V_K = +${vk.toFixed(3)}V` };
    }
  },
  MCP602: {
    code: 'MCP602', label: 'Dual Op-Amp (CHỈ 5V!)', kind: 'analog', domain: 'analog', w: 152, h: 104,
    pins: [
      { id: 'VIN', label: 'Vin(3)', side: 'L', dir: 'in' },
      { id: 'OUT', label: 'Vout(1)', side: 'R', dir: 'out' }
    ],
    initState: () => ({ vcc: 5.0 }),
    eval(i, st) {
      const vin = phPrVolt(i.VIN, 2.5);
      const burn = vin > 5.5 || vin < -0.5 || st.vcc > 5.5;
      const out = phPrClamp(vin, 0, 5.0);
      return { outputs: { OUT: out }, note: burn ? '⚠️ QUÁ ÁP >5.5V!' : `Rail 5V: ${out.toFixed(2)}V`, warn: burn ? 'NGUY HIỂM CHÁY CHIP! MCP602 tuyệt đối chỉ dùng +5V (0..5V)!' : '' };
    }
  },
  CD4066: {
    code: 'CD4066', label: 'Quad Switch (CHỈ 5V)', kind: 'mixed', domain: 'analog', w: 148, h: 104,
    pins: [
      { id: 'CTRL', label: 'C1(13)', side: 'L', dir: 'in' }, { id: 'IN', label: 'I1(1)', side: 'L', dir: 'in' },
      { id: 'OUT', label: 'O1(2)', side: 'R', dir: 'out' }
    ],
    initState: () => ({}),
    eval(i) {
      const on = phPrBit(i.CTRL, 0) === 1;
      const vin = phPrVolt(i.IN, 0);
      const warn = (vin < -0.3 || vin > 5.3) ? 'CẢNH BÁO: CD4066 không chịu ±12V! Phải dùng DG412DJ.' : '';
      return { outputs: { OUT: on ? phPrClamp(vin, 0, 5) : 'Z' }, note: on ? `ĐÓNG (${phPrClamp(vin, 0, 5).toFixed(1)}V)` : 'HỞ (Hi-Z)', warn };
    }
  },
  // ---------- EXTRA ANALOG & MIXED-SIGNAL ICs (SANDBOX LIBRARY) ----------
  LM358: {
    code: 'LM358', label: 'Dual Op-Amp (Nguồn đơn 0..12V)', kind: 'analog', domain: 'analog', w: 154, h: 112,
    pins: [
      { id: 'VP', label: 'IN+(3)', side: 'L', dir: 'in' }, { id: 'VN', label: 'IN-(2)', side: 'L', dir: 'in' },
      { id: 'OUT', label: 'OUT(1)', side: 'R', dir: 'out' }
    ],
    initState: () => ({ mode: 'noninv', gain: 2.0, vcc: 12.0 }),
    eval(i, st) {
      const vp = phPrVolt(i.VP, 0), vn = phPrVolt(i.VN, 0);
      const gain = phPrClamp(Number(st.gain ?? 2.0), 0.5, 10.0);
      const railHi = Math.max(3.5, Number(st.vcc ?? 12.0) - 1.5);
      let raw = vp * gain;
      let lbl = `×${gain.toFixed(1)}`;
      if (st.mode === 'inv') { raw = -vn * gain; lbl = `−${gain.toFixed(1)}×`; }
      else if (st.mode === 'buf') { raw = vp; lbl = '1× Đệm'; }
      else if (st.mode === 'diff') { raw = (vp - vn) * gain; lbl = `Δ×${gain.toFixed(1)}`; }
      const out = phPrClamp(raw, 0, railHi);
      const warn = raw < -0.1 ? 'LM358 nguồn đơn (0..Vcc) cắt phần âm về 0V!' : (raw > railHi + 0.05 ? `Bão hòa trên LM358 (+${railHi.toFixed(1)}V)!` : '');
      return { outputs: { OUT: out }, note: `${lbl} = +${out.toFixed(2)}V`, warn };
    }
  },
  LM741: {
    code: 'LM741', label: 'Classic Op-Amp (±12V)', kind: 'analog', domain: 'analog', w: 150, h: 112,
    pins: [
      { id: 'VP', label: 'IN+(3)', side: 'L', dir: 'in' }, { id: 'VN', label: 'IN-(2)', side: 'L', dir: 'in' },
      { id: 'OUT', label: 'OUT(6)', side: 'R', dir: 'out' }
    ],
    initState: () => ({ gain: 2.0, openLoop: false }),
    eval(i, st) {
      const vp = phPrVolt(i.VP, 0), vn = phPrVolt(i.VN, 0);
      const gain = st.openLoop ? 1000 : phPrClamp(Number(st.gain ?? 2.0), 0.5, 20.0);
      const raw = (vp - vn) * gain;
      const out = phPrClamp(raw, -11.5, 11.5);
      const warn = (!st.openLoop && Math.abs(raw) > 11.5) ? '⚠️ Bão hòa LM741 ±11.5V!' : '';
      return { outputs: { OUT: out }, note: `${st.openLoop ? 'OL' : `G=${gain.toFixed(1)}`} → ${out >= 0 ? '+' : ''}${out.toFixed(2)}V`, warn };
    }
  },
  LM324: {
    code: 'LM324', label: 'Quad Op-Amp (Chỉnh lưu / TB)', kind: 'analog', domain: 'analog', w: 152, h: 112,
    pins: [
      { id: 'V1', label: 'IN1(3)', side: 'L', dir: 'in' }, { id: 'V2', label: 'IN2(2)', side: 'L', dir: 'in' },
      { id: 'OUT', label: 'OUT(1)', side: 'R', dir: 'out' }
    ],
    initState: () => ({ mode: 'rect' }),
    eval(i, st) {
      const v1 = phPrVolt(i.V1, 0), v2 = phPrVolt(i.V2, 0);
      let out = 0, lbl = 'Rect';
      if (st.mode === 'avg') { out = phPrClamp((v1 + v2) / 2, 0, 10.5); lbl = 'Avg'; }
      else if (st.mode === 'sub') { out = phPrClamp(v1 - v2, 0, 10.5); lbl = 'V1−V2'; }
      else { out = phPrClamp(Math.max(0, v1), 0, 10.5); lbl = 'Rect+'; }
      return { outputs: { OUT: out }, note: `${lbl} = +${out.toFixed(2)}V` };
    }
  },
  LM393: {
    code: 'LM393', label: 'Dual Comparator (Open-Collector)', kind: 'mixed', domain: 'analog', analogOut: true, w: 150, h: 108,
    pins: [
      { id: 'VP', label: 'IN+(3)', side: 'L', dir: 'in' }, { id: 'VN', label: 'IN-(2)', side: 'L', dir: 'in' },
      { id: 'OUT', label: 'OUT(1)', side: 'R', dir: 'out' }
    ],
    initState: () => ({}),
    eval(i, st) {
      const vp = phPrVolt(i.VP, 0), vn = phPrVolt(i.VN, 0);
      const high = vp >= vn;
      if (!high) return { outputs: { OUT: 0.0 }, note: '0V (Open-Coll LOW)' };
      if (st._extPullUp) return { outputs: { OUT: 'Z' }, note: '+5V (R_PU kéo lên)' };
      return { outputs: { OUT: 'Z' }, note: 'Hi-Z (Thiếu R_PU!)', warn: 'CẠM BẪY: LM393 cực thu hở (Open-Collector) — hãy nối R_PU vào chân OUT!' };
    }
  },
  LM7805: {
    code: 'LM7805', label: 'Ổn áp tuyến tính +5V (TO-220)', kind: 'analog', domain: 'analog', analogOut: true, w: 144, h: 86,
    pins: [
      { id: 'VIN', label: 'Vin(1)', side: 'L', dir: 'in' },
      { id: 'VOUT', label: '+5V(3)', side: 'R', dir: 'out' }
    ],
    initState: () => ({}),
    eval(i) {
      if (i.VIN === undefined || i.VIN === 'Z') return { outputs: { VOUT: 0.0 }, note: 'Chưa cấp Vin (≥7V)' };
      const vin = phPrVolt(i.VIN, 0);
      if (vin < -0.2) return { outputs: { VOUT: 0.0 }, note: '⚠️ ĐẢO CỰC!', warn: 'NGUY HIỂM: Cấp điện áp âm vào LM7805 (cháy ổn áp)!' };
      if (vin < 7.0) {
        const drop = Math.max(0, vin - 2.0);
        return { outputs: { VOUT: drop }, note: `Dropout: +${drop.toFixed(2)}V`, warn: `LM7805 thiếu áp đầu vào (${vin.toFixed(1)}V < 7.0V dropout)!` };
      }
      return { outputs: { VOUT: 5.0 }, note: '+5.00V (Ổn áp chuẩn)' };
    }
  },
  LM317: {
    code: 'LM317', label: 'Ổn áp chỉnh áp 1.25–10V', kind: 'analog', domain: 'analog', analogOut: true, w: 146, h: 88,
    pins: [
      { id: 'VIN', label: 'Vin(3)', side: 'L', dir: 'in' },
      { id: 'VOUT', label: 'Vout(2)', side: 'R', dir: 'out' }
    ],
    initState: () => ({ vset: 3.3 }),
    eval(i, st) {
      const vset = phPrClamp(Number(st.vset ?? 3.3), 1.25, 10.0);
      if (i.VIN === undefined || i.VIN === 'Z') return { outputs: { VOUT: 0.0 }, note: `Đặt ${vset.toFixed(2)}V (cần Vin)` };
      const vin = phPrVolt(i.VIN, 0);
      if (vin < -0.2) return { outputs: { VOUT: 0.0 }, note: '⚠️ ĐẢO CỰC!', warn: 'NGUY HIỂM: Điện áp âm vào LM317!' };
      const maxOut = Math.max(0, vin - 2.0);
      const out = Math.min(vset, maxOut);
      const warn = vin < vset + 2.0 ? `LM317 bị Dropout: cần Vin ≥ ${(vset + 2.0).toFixed(1)}V để đạt +${vset.toFixed(2)}V!` : '';
      return { outputs: { VOUT: out }, note: `+${out.toFixed(2)}V (đặt ${vset.toFixed(1)}V)`, warn };
    }
  },
  DAC0808: {
    code: 'DAC0808', label: 'DAC 4-Bit R-2R (Số → Tương tự)', kind: 'mixed', domain: 'both', analogOut: true, w: 154, h: 152,
    pins: [
      { id: 'D0', label: 'D0(5)', side: 'L', dir: 'in' }, { id: 'D1', label: 'D1(6)', side: 'L', dir: 'in' },
      { id: 'D2', label: 'D2(7)', side: 'L', dir: 'in' }, { id: 'D3', label: 'D3(8)', side: 'L', dir: 'in' },
      { id: 'VREF', label: 'Vref(14)', side: 'L', dir: 'in' },
      { id: 'VOUT', label: 'Vout(4)', side: 'R', dir: 'out' }
    ],
    initState: () => ({}),
    eval(i) {
      const code = (phPrBit(i.D0) | (phPrBit(i.D1) << 1) | (phPrBit(i.D2) << 2) | (phPrBit(i.D3) << 3)) & 0x0F;
      const hasRef = i.VREF !== undefined && i.VREF !== 'Z' && i.VREF !== 'ERR';
      const vref = hasRef ? phPrClamp(phPrVolt(i.VREF, 5.0), -12, 12) : 5.0;
      const vout = phPrClamp((code / 15.0) * vref, -12, 12);
      return { outputs: { VOUT: vout }, note: `${code}/15 → ${vout >= 0 ? '+' : ''}${vout.toFixed(2)}V` };
    }
  },
  ADC0804: {
    code: 'ADC0804', label: 'ADC 4-Bit (Tương tự → Số)', kind: 'mixed', domain: 'both', w: 154, h: 146,
    pins: [
      { id: 'VIN', label: 'Vin(6)', side: 'L', dir: 'in' }, { id: 'VREF', label: 'Vref(9)', side: 'L', dir: 'in' },
      { id: 'D0', label: 'D0(18)', side: 'R', dir: 'out' }, { id: 'D1', label: 'D1(17)', side: 'R', dir: 'out' },
      { id: 'D2', label: 'D2(16)', side: 'R', dir: 'out' }, { id: 'D3', label: 'D3(15)', side: 'R', dir: 'out' }
    ],
    initState: () => ({}),
    eval(i) {
      const hasRef = i.VREF !== undefined && i.VREF !== 'Z' && i.VREF !== 'ERR';
      const vref = Math.max(0.5, hasRef ? phPrVolt(i.VREF, 5.0) : 5.0);
      const vin = phPrVolt(i.VIN, 0);
      const ratio = Math.max(0, Math.min(1, vin / vref));
      const code = Math.round(ratio * 15) & 0x0F;
      const warn = vin > vref + 0.3 || vin < -0.3 ? `ADC0804 bão hòa ngoài [0..${vref.toFixed(1)}V]!` : '';
      return {
        outputs: { D0: code & 1, D1: (code >> 1) & 1, D2: (code >> 2) & 1, D3: (code >> 3) & 1 },
        note: `0x${code.toString(16).toUpperCase()} (${code}/15)`, warn
      };
    }
  }
};

const PH_PR_GRID = 20;
const PH_PR_PIN_TOP = 40;
Object.values(PH_PROTEUS_MODELS).forEach(m => {
  if (!m || m.kind === 'junction') return;
  m.w = Math.ceil((m.w || 100) / PH_PR_GRID) * PH_PR_GRID;
  const leftCnt = (m.pins || []).filter(p => p.side === 'L').length;
  const rightCnt = (m.pins || []).filter(p => p.side === 'R').length;
  const maxPins = Math.max(leftCnt, rightCnt, 1);
  const minH = PH_PR_PIN_TOP + Math.max(0, maxPins - 1) * PH_PR_GRID + PH_PR_GRID;
  m.h = Math.max(Math.ceil((m.h || 60) / PH_PR_GRID) * PH_PR_GRID, minH);
});

// =========================================================================
// PART 2: MODE 2 — SINGLE-IC PIN-LEVEL BENCH (TEST TỪNG CON IC)
// =========================================================================
const phIcBenchState = {
  sap1_8bit: { icId: '74LS283', inputs: {}, states: {} },
  analog_comp: { icId: 'AD633JN', inputs: {}, states: {} }
};

function phProteusSelectSingleIc(icId, silent) {
  const projId = typeof phActiveProjectId !== 'undefined' ? phActiveProjectId : 'sap1_8bit';
  if (!phIcBenchState[projId]) phIcBenchState[projId] = { icId, inputs: {}, states: {} };
  phIcBenchState[projId].icId = icId;
  if (!silent) phProteusRefreshIcBench();
}

function phPrSinglePinMeta(model, pin) {
  if (!model || !pin) return { isAnalog: false, min: -10, max: 10, step: 0.5, unit: 'V' };
  const code = model.code;
  if (code === 'TL431' && pin.id === 'R1') return { isAnalog: true, min: 0, max: 40, step: 0.5, unit: 'kΩ' };
  if (code === 'TL431' && pin.id === 'VK') return { isAnalog: true, min: 0, max: 12, step: 0.1, unit: 'V' };
  if (code === 'NE555' && (pin.id === 'TRIG' || pin.id === 'THRES')) return { isAnalog: true, min: 0, max: 5, step: 0.1, unit: 'V' };
  if ((code === 'MCP602' && (pin.id === 'VIN' || pin.id === 'OUT')) || (code === 'CD4066' && (pin.id === 'IN' || pin.id === 'OUT'))) {
    return { isAnalog: true, min: -1, max: 12, step: 0.5, unit: 'V' };
  }
  if (model.kind === 'analog') return { isAnalog: true, min: -10, max: 10, step: 0.5, unit: 'V' };
  if (model.domain === 'analog' && ['VP', 'VN', 'S1', 'S2', 'D1', 'D2', 'VIN', 'IN', 'OUT', 'W', 'VK'].includes(pin.id)) {
    return { isAnalog: true, min: -10, max: 10, step: 0.5, unit: 'V' };
  }
  return { isAnalog: false, min: 0, max: 1, step: 1, unit: '' };
}

function phProteusGetSingleBench(projId) {
  const bp = typeof phGetBlueprint === 'function' ? phGetBlueprint(projId) : null;
  if (!phIcBenchState[projId]) {
    phIcBenchState[projId] = { icId: bp?.icProfiles?.[0]?.id || '74LS283', inputs: {}, states: {} };
  }
  const st = phIcBenchState[projId];
  if (!PH_PROTEUS_MODELS[st.icId]) st.icId = bp?.icProfiles?.[0]?.id || '74LS283';
  const model = PH_PROTEUS_MODELS[st.icId];
  if (!st.inputs[st.icId]) {
    const icOverrides = {
      '74LS161': { CLK: 0, CLR: 1, LOAD: 1, EN: 1, P0: 1, P1: 0, P2: 1, P3: 0 },
      '74LS173': { CLK: 0, CLR: 0, EN: 0, OE: 0, D0: 1, D1: 0, D2: 1, D3: 0 },
      '74LS195': { CLK: 0, CLR: 1, SHLD: 1, J: 1, K: 1, A: 1, B: 0, C: 1, D: 0 },
      '6264': { A0: 0, A1: 0, A2: 0, A3: 0, CE1: 0, CE2: 1, OE: 0, WE: 1, DIN0: 1, DIN1: 0, DIN2: 1, DIN3: 0 },
      TL431: { R1: 30.06 },
      NE555: { TRIG: 3.0, THRES: 2.0, RST: 1 },
      MCP602: { VIN: 2.5 },
      CD4066: { CTRL: 1, IN: 3.3 },
      DG412DJ: { IN1: 1, S1: 4.0, IN2: 0, S2: -2.0 },
      LM311: { VP: 2.0, VN: 0.0, PU: 1 }
    };
    const defIn = {};
    const ov = icOverrides[st.icId] || {};
    model.pins.filter(p => p.dir === 'in').forEach(p => {
      if (Object.prototype.hasOwnProperty.call(ov, p.id)) defIn[p.id] = ov[p.id];
      else if (['CLR', 'G1', 'CE2', 'RST', 'DIR', 'EN', 'SHLD', 'J', 'K', 'PU', 'WE', 'LOAD'].includes(p.id)) defIn[p.id] = 1;
      else if (phPrSinglePinMeta(model, p).isAnalog) defIn[p.id] = p.id === 'X1' ? 6.0 : p.id === 'Y1' ? 5.0 : p.id === 'Z' ? 1.0 : p.id === 'V1' ? 4.0 : p.id === 'V2' ? 2.0 : 0.0;
      else defIn[p.id] = 0;
    });
    st.inputs[st.icId] = defIn;
  }
  if (!st.states[st.icId]) st.states[st.icId] = model.initState();
  return { st, model, inputs: st.inputs[st.icId], icState: st.states[st.icId] };
}

function phProteusIcBenchAction(action, pinId, val) {
  const projId = typeof phActiveProjectId !== 'undefined' ? phActiveProjectId : 'sap1_8bit';
  const { st, model, inputs, icState } = phProteusGetSingleBench(projId);
  if (action === 'toggle') {
    inputs[pinId] = inputs[pinId] ? 0 : 1;
    phProteusRefreshIcBench();
  } else if (action === 'analog') {
    inputs[pinId] = Number(val);
    const pinObj = model.pins.find(p => p.id === pinId);
    const meta = phPrSinglePinMeta(model, pinObj);
    const lbl = document.getElementById(`phPrSingleVal_${pinId}`);
    if (lbl) lbl.textContent = `${inputs[pinId].toFixed(1)}${meta.unit || 'V'}`;
    const svgWrap = document.getElementById('phPrSingleSvgWrap');
    if (svgWrap) {
      svgWrap.innerHTML = phRenderSingleIcSvgAndResult(st.icId, model, inputs, icState, false);
      return;
    }
    phProteusRefreshIcBench();
  } else if (action === 'clk') {
    const svgWrap = document.getElementById('phPrSingleSvgWrap');
    const html = phRenderSingleIcSvgAndResult(st.icId, model, inputs, icState, true);
    if (svgWrap) svgWrap.innerHTML = html;
    else phProteusRefreshIcBench();
  } else if (action === 'reset') {
    st.states[st.icId] = model.initState();
    delete st.inputs[st.icId];
    phProteusRefreshIcBench();
  } else if (action === 'sendToProteus') {
    phProteusAddNode(st.icId, true);
    if (typeof switchWorkspaceApp === 'function') switchWorkspaceApp('proteus');
    else if (typeof phSelectSimSubMode === 'function') phSelectSimSubMode('proteus');
  }
}

function phProteusRefreshIcBench() {
  const bp = typeof phGetBlueprint === 'function' ? phGetBlueprint() : null;
  const mount = document.getElementById('phSimRootMount');
  if (!mount || !bp) return;
  mount.innerHTML = phRenderProteusIcBench(bp);
  if (typeof lucide !== 'undefined') lucide.createIcons();
}

function phRenderSingleIcSvgAndResult(icId, model, inputs, icState, clkPulse) {
  const res = model.eval(inputs, icState, !!clkPulse);
  const leftPins = model.pins.filter(p => p.side === 'L');
  const rightPins = model.pins.filter(p => p.side === 'R');
  const rows = Math.max(leftPins.length, rightPins.length, 3);
  const svgH = Math.max(210, 74 + rows * 32);
  const bodyH = rows * 32 + 20;
  const bodyX = 240, bodyW = 240, bodyY = 32;

  const pinBadgeColor = (val, isAnalog, unit = 'V') => {
    if (val === 'ERR') return { fill: '#7f1d1d', stroke: '#ef4444', txt: '#fecaca', disp: 'ERR' };
    if (val === 'Z' || val === undefined) return { fill: '#451a03', stroke: '#f59e0b', txt: '#fde68a', disp: 'Hi-Z' };
    if (isAnalog) {
      const num = Number(val);
      const isOhm = unit === 'kΩ';
      const sat = !isOhm && Math.abs(num) >= 11.8;
      return {
        fill: sat ? '#7f1d1d' : num >= 0 ? '#0c4a6e' : '#3b0764',
        stroke: sat ? '#ef4444' : num >= 0 ? '#38bdf8' : '#a855f7',
        txt: '#f8fafc',
        disp: isOhm ? `${num.toFixed(1)}kΩ` : `${num >= 0 ? '+' : ''}${num.toFixed(2)}V`
      };
    }
    return phPrBit(val)
      ? { fill: '#064e3b', stroke: '#10b981', txt: '#ecfdf5', disp: '1' }
      : { fill: '#0f172a', stroke: '#475569', txt: '#94a3b8', disp: '0' };
  };

  const leftSvg = leftPins.map((p, idx) => {
    const y = bodyY + 26 + idx * 32;
    const meta = phPrSinglePinMeta(model, p);
    const c = pinBadgeColor(inputs[p.id], meta.isAnalog, meta.unit);
    return `
      <g class="${meta.isAnalog ? '' : 'cursor-pointer'}" ${meta.isAnalog ? '' : `onclick="phProteusIcBenchAction('toggle','${p.id}')"`}>
        <line x1="150" y1="${y}" x2="${bodyX}" y2="${y}" stroke="${c.stroke}" stroke-width="2.5"/>
        <rect x="64" y="${y - 12}" width="86" height="24" rx="6" fill="${c.fill}" stroke="${c.stroke}" stroke-width="1.6"/>
        <text x="107" y="${y + 4}" text-anchor="middle" fill="${c.txt}" font-size="12" font-family="monospace" font-weight="bold">${c.disp}</text>
        <text x="${bodyX + 12}" y="${y + 4}" fill="#e2e8f0" font-size="12" font-family="monospace">${phPrEsc(p.label)}</text>
      </g>
    `;
  }).join('');

  const rightSvg = rightPins.map((p, idx) => {
    const y = bodyY + 26 + idx * 32;
    const meta = phPrSinglePinMeta(model, p);
    const val = res.outputs[p.id];
    const c = pinBadgeColor(val, meta.isAnalog, meta.unit);
    return `
      <g>
        <line x1="${bodyX + bodyW}" y1="${y}" x2="570" y2="${y}" stroke="${c.stroke}" stroke-width="2.6" class="${val === 1 || (typeof val === 'number' && Math.abs(val) > 0.2) ? 'ph-wire-flow' : ''}"/>
        <rect x="570" y="${y - 12}" width="92" height="24" rx="6" fill="${c.fill}" stroke="${c.stroke}" stroke-width="1.6"/>
        <text x="616" y="${y + 4}" text-anchor="middle" fill="${c.txt}" font-size="12" font-family="monospace" font-weight="bold">${c.disp}</text>
        <text x="${bodyX + bodyW - 12}" y="${y + 4}" text-anchor="end" fill="#cbd5e1" font-size="12" font-family="monospace">${phPrEsc(p.label)}</text>
      </g>
    `;
  }).join('');

  return `
    <div class="p-3 overflow-x-auto">
      <svg viewBox="0 0 720 ${svgH}" class="w-full min-w-[540px] max-w-[720px] h-auto mx-auto select-none">
        <rect x="0" y="0" width="720" height="${svgH}" rx="12" fill="#070b14" stroke="#1e293b"/>
        <rect x="${bodyX}" y="${bodyY}" width="${bodyW}" height="${bodyH}" rx="12" fill="#131b2b" stroke="${res.warn ? '#ef4444' : '#38bdf8'}" stroke-width="2.2"/>
        <path d="M ${bodyX + bodyW / 2 - 14} ${bodyY} A 14 14 0 0 0 ${bodyX + bodyW / 2 + 14} ${bodyY}" fill="#070b14" stroke="#64748b" stroke-width="1.6"/>
        <text x="${bodyX + bodyW / 2}" y="${bodyY + bodyH / 2 - 2}" text-anchor="middle" fill="#f8fafc" font-size="16" font-weight="bold" font-family="monospace">${phPrEsc(model.code)}</text>
        <text x="${bodyX + bodyW / 2}" y="${bodyY + bodyH / 2 + 18}" text-anchor="middle" fill="#94a3b8" font-size="11">${phPrEsc(model.label)}</text>
        ${leftSvg}
        ${rightSvg}
      </svg>
    </div>
    <div class="px-4 py-2.5 border-t border-slate-800 bg-slate-900/90 text-xs flex flex-wrap items-center justify-between gap-2">
      <span class="${res.warn ? 'text-rose-300 font-bold' : 'text-emerald-300 font-mono'}">${phPrEsc(res.warn || res.note)}</span>
      <span class="text-slate-400 text-[11px]">Bấm trực tiếp vào hộp bit bên trái trên chip hoặc kéo thanh trượt để kiểm tra chân ngõ ra.</span>
    </div>
  `;
}

function phRenderProteusIcBench(bp) {
  const { st, model, inputs, icState } = phProteusGetSingleBench(bp.id);
  const ics = bp.icProfiles || [];
  const icProf = ics.find(x => x.id === st.icId) || null;
  const hasClock = model.pins.some(p => p.id === 'CLK') || st.icId === 'NE555';
  const analogInPins = model.pins.filter(p => p.dir === 'in' && phPrSinglePinMeta(model, p).isAnalog);

  return `
    <div class="flex flex-col gap-3">
      <!-- IC Picker -->
      <div class="bg-slate-900 border border-slate-800 rounded-2xl p-3.5 flex flex-col gap-2.5">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 class="font-bold text-sm text-white">Bàn Test Từng Con IC Độc Lập (${ics.length} IC của ${phPrEsc(bp.shortName)})</h3>
            <p class="text-[11px] text-slate-400">Kiểm tra bảng chân trị, xung clock, Hi-Z & cạm bẫy chân IC trước khi cắm vào breadboard.</p>
          </div>
          <div class="flex flex-wrap gap-1.5">
            ${hasClock ? `<button type="button" onclick="phProteusIcBenchAction('clk')" class="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold">⚡ Xung CLK ↑</button>` : ''}
            <button type="button" onclick="phProteusIcBenchAction('sendToProteus')" class="px-3 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-500 text-white text-xs font-bold">+ Nối vào Mini-Proteus</button>
            <button type="button" onclick="phJumpToIc('${phPrEsc(st.icId)}')" class="px-2.5 py-1.5 rounded-lg bg-violet-500/20 hover:bg-violet-500/30 text-violet-300 border border-violet-500/40 text-xs">Soi sơ đồ chân</button>
            <button type="button" onclick="phProteusIcBenchAction('reset')" class="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700 text-xs">Reset</button>
          </div>
        </div>
        <div class="flex flex-wrap gap-1.5">
          ${ics.map(ic => `
            <button type="button" onclick="phProteusSelectSingleIc('${phPrEsc(ic.id)}')"
              class="px-2.5 py-1 rounded-lg font-mono text-xs border transition ${st.icId === ic.id ? 'bg-sky-600 text-white border-sky-400 font-bold' : 'bg-slate-950 text-slate-300 border-slate-800 hover:border-slate-600'}">${phPrEsc(ic.code)}</button>
          `).join('')}
        </div>
      </div>

      <!-- Interactive Chip Canvas & Analog Input Sliders -->
      <div class="bg-[#090d16] border border-slate-800 rounded-2xl overflow-hidden">
        ${analogInPins.length ? `
          <div class="px-3.5 py-2.5 bg-slate-950/90 border-b border-slate-800 flex flex-wrap gap-3 items-center text-xs">
            <span class="text-slate-400 font-semibold">Chỉnh thông số vào:</span>
            ${analogInPins.map(p => {
              const meta = phPrSinglePinMeta(model, p);
              const v = Number(inputs[p.id] ?? 0);
              return `
                <label class="flex items-center gap-1.5 text-slate-300">
                  <span>${phPrEsc(p.label)}:</span>
                  <input type="range" min="${meta.min}" max="${meta.max}" step="${meta.step}" value="${v}" oninput="phProteusIcBenchAction('analog','${p.id}',this.value)" class="w-24 accent-sky-500">
                  <span id="phPrSingleVal_${p.id}" class="font-mono text-sky-300 w-14">${v.toFixed(1)}${meta.unit || 'V'}</span>
                </label>
              `;
            }).join('')}
          </div>
        ` : ''}
        <div id="phPrSingleSvgWrap">
          ${phRenderSingleIcSvgAndResult(st.icId, model, inputs, icState, false)}
        </div>
      </div>

      ${icProf ? `
        <div class="bg-slate-900/90 border border-slate-800 rounded-2xl p-3.5 text-xs flex flex-col gap-1.5">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <span class="font-bold text-amber-300 font-mono">📌 Nguồn & Vai trò: ${phPrEsc(icProf.powerPins)}</span>
            <span class="text-[11px] text-slate-400">${phPrEsc(icProf.pkg)} • ${phPrEsc(icProf.module)}</span>
          </div>
          <p class="text-slate-300">${phPrEsc(icProf.role)}</p>
          ${(icProf.traps || []).length ? `
            <div class="pt-1.5 border-t border-slate-800 text-rose-200/90 space-y-0.5">
              ${icProf.traps.map(tr => `<div>⚠️ ${phPrEsc(tr)}</div>`).join('')}
            </div>
          ` : ''}
        </div>
      ` : ''}
    </div>
  `;
}

function phProteusMountIcBench() { /* All interactive via SVG clicks & range handlers */ }
