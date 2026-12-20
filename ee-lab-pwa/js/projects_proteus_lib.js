// =========================================================================
// MINI-PROTEUS: PRESETS, SANDBOX STATE, DRAFTS & PERSONAL LIBRARY
// =========================================================================

// =========================================================================
// PART 3: MODE 3 — MULTI-IC MINI-PROTEUS SCHEMATIC & WIRING SANDBOX
// =========================================================================
const PH_PROTEUS_PRESETS = {
  sap1_addsub: {
    proj: 'sap1_8bit', name: '1. Bộ Cộng/Trừ 4-bit (74LS86 + 74LS283 + Hex)',
    nodes: [
      { id: 'swA', type: 'INPUT_4BIT', x: 30, y: 40, state: { val: 6 } },
      { id: 'swB', type: 'INPUT_4BIT', x: 30, y: 185, state: { val: 3 } },
      { id: 'swSU', type: 'INPUT_BIT', x: 30, y: 335, state: { val: 0 } },
      { id: 'uXor', type: '74LS86', x: 240, y: 195, state: {} },
      { id: 'uAdd', type: '74LS283', x: 470, y: 95, state: {} },
      { id: 'hexOut', type: 'HEX_DISPLAY', x: 720, y: 95, state: {} },
      { id: 'ledC4', type: 'LED_PROBE', x: 720, y: 245, state: {} }
    ],
    wires: [
      { id: 'w1', from: { nodeId: 'swA', pinId: 'D0' }, to: { nodeId: 'uAdd', pinId: 'A0' } },
      { id: 'w2', from: { nodeId: 'swA', pinId: 'D1' }, to: { nodeId: 'uAdd', pinId: 'A1' } },
      { id: 'w3', from: { nodeId: 'swA', pinId: 'D2' }, to: { nodeId: 'uAdd', pinId: 'A2' } },
      { id: 'w4', from: { nodeId: 'swA', pinId: 'D3' }, to: { nodeId: 'uAdd', pinId: 'A3' } },
      { id: 'w5', from: { nodeId: 'swB', pinId: 'D0' }, to: { nodeId: 'uXor', pinId: 'A0' } },
      { id: 'w6', from: { nodeId: 'swB', pinId: 'D1' }, to: { nodeId: 'uXor', pinId: 'A1' } },
      { id: 'w7', from: { nodeId: 'swB', pinId: 'D2' }, to: { nodeId: 'uXor', pinId: 'A2' } },
      { id: 'w8', from: { nodeId: 'swB', pinId: 'D3' }, to: { nodeId: 'uXor', pinId: 'A3' } },
      { id: 'w9', from: { nodeId: 'swSU', pinId: 'OUT' }, to: { nodeId: 'uXor', pinId: 'SU' } },
      { id: 'w10', from: { nodeId: 'swSU', pinId: 'OUT' }, to: { nodeId: 'uAdd', pinId: 'C0' } },
      { id: 'w11', from: { nodeId: 'uXor', pinId: 'Y0' }, to: { nodeId: 'uAdd', pinId: 'B0' } },
      { id: 'w12', from: { nodeId: 'uXor', pinId: 'Y1' }, to: { nodeId: 'uAdd', pinId: 'B1' } },
      { id: 'w13', from: { nodeId: 'uXor', pinId: 'Y2' }, to: { nodeId: 'uAdd', pinId: 'B2' } },
      { id: 'w14', from: { nodeId: 'uXor', pinId: 'Y3' }, to: { nodeId: 'uAdd', pinId: 'B3' } },
      { id: 'w15', from: { nodeId: 'uAdd', pinId: 'S0' }, to: { nodeId: 'hexOut', pinId: 'D0' } },
      { id: 'w16', from: { nodeId: 'uAdd', pinId: 'S1' }, to: { nodeId: 'hexOut', pinId: 'D1' } },
      { id: 'w17', from: { nodeId: 'uAdd', pinId: 'S2' }, to: { nodeId: 'hexOut', pinId: 'D2' } },
      { id: 'w18', from: { nodeId: 'uAdd', pinId: 'S3' }, to: { nodeId: 'hexOut', pinId: 'D3' } },
      { id: 'w19', from: { nodeId: 'uAdd', pinId: 'C4' }, to: { nodeId: 'ledC4', pinId: 'IN' } }
    ]
  },
  sap1_pc_bus: {
    proj: 'sap1_8bit', name: '2. Đếm PC + Van Bus (CLK + 74LS161 + 74LS245)',
    nodes: [
      { id: 'clk', type: 'CLOCK_GEN', x: 30, y: 70, state: { val: 0, pulses: 0 } },
      { id: 'swCO', type: 'INPUT_BIT', x: 250, y: 270, state: { val: 0 } },
      { id: 'uPC', type: '74LS161', x: 230, y: 60, state: { q: 2, prevClk: 0 } },
      { id: 'uBus', type: '74LS245', x: 480, y: 90, state: {} },
      { id: 'hexOut', type: 'HEX_DISPLAY', x: 720, y: 110, state: {} }
    ],
    wires: [
      { id: 'w1', from: { nodeId: 'clk', pinId: 'CLK' }, to: { nodeId: 'uPC', pinId: 'CLK' } },
      { id: 'w2', from: { nodeId: 'uPC', pinId: 'Q0' }, to: { nodeId: 'uBus', pinId: 'A0' } },
      { id: 'w3', from: { nodeId: 'uPC', pinId: 'Q1' }, to: { nodeId: 'uBus', pinId: 'A1' } },
      { id: 'w4', from: { nodeId: 'uPC', pinId: 'Q2' }, to: { nodeId: 'uBus', pinId: 'A2' } },
      { id: 'w5', from: { nodeId: 'uPC', pinId: 'Q3' }, to: { nodeId: 'uBus', pinId: 'A3' } },
      { id: 'w6', from: { nodeId: 'swCO', pinId: 'OUT' }, to: { nodeId: 'uBus', pinId: 'OE' } },
      { id: 'w7', from: { nodeId: 'uBus', pinId: 'B0' }, to: { nodeId: 'hexOut', pinId: 'D0' } },
      { id: 'w8', from: { nodeId: 'uBus', pinId: 'B1' }, to: { nodeId: 'hexOut', pinId: 'D1' } },
      { id: 'w9', from: { nodeId: 'uBus', pinId: 'B2' }, to: { nodeId: 'hexOut', pinId: 'D2' } },
      { id: 'w10', from: { nodeId: 'uBus', pinId: 'B3' }, to: { nodeId: 'hexOut', pinId: 'D3' } }
    ]
  },
  sap1_halt: {
    proj: 'sap1_8bit', name: '3. Mạch Khóa Clock HLT (74LS04 + 74LS08)',
    nodes: [
      { id: 'swClk', type: 'INPUT_BIT', x: 40, y: 70, state: { val: 1 } },
      { id: 'swHlt', type: 'INPUT_BIT', x: 40, y: 190, state: { val: 0 } },
      { id: 'uNot', type: '74LS04', x: 250, y: 175, state: {} },
      { id: 'uAnd', type: '74LS08', x: 470, y: 100, state: {} },
      { id: 'ledSys', type: 'LED_PROBE', x: 700, y: 110, state: {} }
    ],
    wires: [
      { id: 'w1', from: { nodeId: 'swClk', pinId: 'OUT' }, to: { nodeId: 'uAnd', pinId: '1A' } },
      { id: 'w2', from: { nodeId: 'swHlt', pinId: 'OUT' }, to: { nodeId: 'uNot', pinId: '1A' } },
      { id: 'w3', from: { nodeId: 'uNot', pinId: '1Y' }, to: { nodeId: 'uAnd', pinId: '1B' } },
      { id: 'w4', from: { nodeId: 'uAnd', pinId: '1Y' }, to: { nodeId: 'ledSys', pinId: 'IN' } }
    ]
  },
  sap1_alu_arb: {
    proj: 'sap1_8bit', name: '4. Trọng tài ALU (74LS138 + 74LS245)',
    nodes: [
      { id: 'swOP0', type: 'INPUT_BIT', x: 35, y: 65, state: { val: 0 } },
      { id: 'swOP1', type: 'INPUT_BIT', x: 35, y: 145, state: { val: 0 } },
      { id: 'dipVal', type: 'INPUT_4BIT', x: 230, y: 265, state: { val: 10 } },
      { id: 'uDec', type: '74LS138', x: 225, y: 55, state: {} },
      { id: 'u245', type: '74LS245', x: 485, y: 120, state: {} },
      { id: 'hexOut', type: 'HEX_DISPLAY', x: 725, y: 135, state: {} }
    ],
    wires: [
      { id: 'w1', from: { nodeId: 'swOP0', pinId: 'OUT' }, to: { nodeId: 'uDec', pinId: 'A' } },
      { id: 'w2', from: { nodeId: 'swOP1', pinId: 'OUT' }, to: { nodeId: 'uDec', pinId: 'B' } },
      { id: 'w3', from: { nodeId: 'uDec', pinId: 'Y0' }, to: { nodeId: 'u245', pinId: 'OE' } },
      { id: 'w4', from: { nodeId: 'dipVal', pinId: 'D0' }, to: { nodeId: 'u245', pinId: 'A0' } },
      { id: 'w5', from: { nodeId: 'dipVal', pinId: 'D1' }, to: { nodeId: 'u245', pinId: 'A1' } },
      { id: 'w6', from: { nodeId: 'dipVal', pinId: 'D2' }, to: { nodeId: 'u245', pinId: 'A2' } },
      { id: 'w7', from: { nodeId: 'dipVal', pinId: 'D3' }, to: { nodeId: 'u245', pinId: 'A3' } },
      { id: 'w8', from: { nodeId: 'u245', pinId: 'B0' }, to: { nodeId: 'hexOut', pinId: 'D0' } },
      { id: 'w9', from: { nodeId: 'u245', pinId: 'B1' }, to: { nodeId: 'hexOut', pinId: 'D1' } },
      { id: 'w10', from: { nodeId: 'u245', pinId: 'B2' }, to: { nodeId: 'hexOut', pinId: 'D2' } },
      { id: 'w11', from: { nodeId: 'u245', pinId: 'B3' }, to: { nodeId: 'hexOut', pinId: 'D3' } }
    ]
  },
  sap1_bus_clash: {
    proj: 'sap1_8bit', cat: 'digital', name: '5. Demo Xung đột Bus (2× 74LS245 cùng mở → ERR!)',
    nodes: [
      { id: 'dip1', type: 'INPUT_4BIT', x: 30, y: 40, state: { val: 5 } },
      { id: 'dip2', type: 'INPUT_4BIT', x: 30, y: 200, state: { val: 10 } },
      { id: 'oe1', type: 'INPUT_BIT', x: 220, y: 15, state: { val: 0 } },
      { id: 'oe2', type: 'INPUT_BIT', x: 220, y: 345, state: { val: 0 } },
      { id: 'u245a', type: '74LS245', x: 340, y: 40, state: {} },
      { id: 'u245b', type: '74LS245', x: 340, y: 215, state: {} },
      { id: 'hexOut', type: 'HEX_DISPLAY', x: 640, y: 130, state: {} }
    ],
    wires: [
      { id: 'w1', from: { nodeId: 'dip1', pinId: 'D0' }, to: { nodeId: 'u245a', pinId: 'A0' } },
      { id: 'w2', from: { nodeId: 'dip1', pinId: 'D1' }, to: { nodeId: 'u245a', pinId: 'A1' } },
      { id: 'w3', from: { nodeId: 'dip1', pinId: 'D2' }, to: { nodeId: 'u245a', pinId: 'A2' } },
      { id: 'w4', from: { nodeId: 'dip1', pinId: 'D3' }, to: { nodeId: 'u245a', pinId: 'A3' } },
      { id: 'w5', from: { nodeId: 'oe1', pinId: 'OUT' }, to: { nodeId: 'u245a', pinId: 'OE' } },
      { id: 'w6', from: { nodeId: 'dip2', pinId: 'D0' }, to: { nodeId: 'u245b', pinId: 'A0' } },
      { id: 'w7', from: { nodeId: 'dip2', pinId: 'D1' }, to: { nodeId: 'u245b', pinId: 'A1' } },
      { id: 'w8', from: { nodeId: 'dip2', pinId: 'D2' }, to: { nodeId: 'u245b', pinId: 'A2' } },
      { id: 'w9', from: { nodeId: 'dip2', pinId: 'D3' }, to: { nodeId: 'u245b', pinId: 'A3' } },
      { id: 'w10', from: { nodeId: 'oe2', pinId: 'OUT' }, to: { nodeId: 'u245b', pinId: 'OE' } },
      { id: 'w11', from: { nodeId: 'u245a', pinId: 'B0' }, to: { nodeId: 'hexOut', pinId: 'D0' } },
      { id: 'w12', from: { nodeId: 'u245a', pinId: 'B1' }, to: { nodeId: 'hexOut', pinId: 'D1' } },
      { id: 'w13', from: { nodeId: 'u245a', pinId: 'B2' }, to: { nodeId: 'hexOut', pinId: 'D2' } },
      { id: 'w14', from: { nodeId: 'u245a', pinId: 'B3' }, to: { nodeId: 'hexOut', pinId: 'D3' } },
      { id: 'w15', from: { nodeId: 'u245b', pinId: 'B0' }, to: { nodeId: 'hexOut', pinId: 'D0' } },
      { id: 'w16', from: { nodeId: 'u245b', pinId: 'B1' }, to: { nodeId: 'hexOut', pinId: 'D1' } },
      { id: 'w17', from: { nodeId: 'u245b', pinId: 'B2' }, to: { nodeId: 'hexOut', pinId: 'D2' } },
      { id: 'w18', from: { nodeId: 'u245b', pinId: 'B3' }, to: { nodeId: 'hexOut', pinId: 'D3' } }
    ]
  },
  sap1_reg173: {
    proj: 'sap1_8bit', cat: 'digital', name: '6. Chốt Thanh ghi MAR/A (DIP + CLK + 74LS173 + Hex)',
    nodes: [
      { id: 'clk', type: 'CLOCK_GEN', x: 30, y: 40, state: { val: 0, pulses: 0 } },
      { id: 'swEn', type: 'INPUT_BIT', x: 30, y: 110, state: { val: 0 } },
      { id: 'swOe', type: 'INPUT_BIT', x: 30, y: 175, state: { val: 0 } },
      { id: 'dipD', type: 'INPUT_4BIT', x: 30, y: 245, state: { val: 12 } },
      { id: 'uReg', type: '74LS173', x: 310, y: 110, state: { q: 0, prevClk: 0 } },
      { id: 'hexQ', type: 'HEX_DISPLAY', x: 610, y: 130, state: {} }
    ],
    wires: [
      { id: 'w1', from: { nodeId: 'clk', pinId: 'CLK' }, to: { nodeId: 'uReg', pinId: 'CLK' } },
      { id: 'w2', from: { nodeId: 'swEn', pinId: 'OUT' }, to: { nodeId: 'uReg', pinId: 'EN' } },
      { id: 'w3', from: { nodeId: 'swOe', pinId: 'OUT' }, to: { nodeId: 'uReg', pinId: 'OE' } },
      { id: 'w4', from: { nodeId: 'dipD', pinId: 'D0' }, to: { nodeId: 'uReg', pinId: 'D0' } },
      { id: 'w5', from: { nodeId: 'dipD', pinId: 'D1' }, to: { nodeId: 'uReg', pinId: 'D1' } },
      { id: 'w6', from: { nodeId: 'dipD', pinId: 'D2' }, to: { nodeId: 'uReg', pinId: 'D2' } },
      { id: 'w7', from: { nodeId: 'dipD', pinId: 'D3' }, to: { nodeId: 'uReg', pinId: 'D3' } },
      { id: 'w8', from: { nodeId: 'uReg', pinId: 'Q0' }, to: { nodeId: 'hexQ', pinId: 'D0' } },
      { id: 'w9', from: { nodeId: 'uReg', pinId: 'Q1' }, to: { nodeId: 'hexQ', pinId: 'D1' } },
      { id: 'w10', from: { nodeId: 'uReg', pinId: 'Q2' }, to: { nodeId: 'hexQ', pinId: 'D2' } },
      { id: 'w11', from: { nodeId: 'uReg', pinId: 'Q3' }, to: { nodeId: 'hexQ', pinId: 'D3' } }
    ]
  },
  sap1_shift195: {
    proj: 'sap1_8bit', cat: 'digital', name: '7. Dịch Bit 74LS195 & Cạm bẫy J/~K',
    nodes: [
      { id: 'clk', type: 'CLOCK_GEN', x: 30, y: 45, state: { val: 0, pulses: 0 } },
      { id: 'swSh', type: 'INPUT_BIT', x: 30, y: 120, state: { val: 1 } },
      { id: 'swJ', type: 'INPUT_BIT', x: 30, y: 185, state: { val: 1 } },
      { id: 'swK', type: 'INPUT_BIT', x: 30, y: 250, state: { val: 1 } },
      { id: 'uSh', type: '74LS195', x: 290, y: 95, state: { q: 5, prevClk: 0 } },
      { id: 'hexQ', type: 'HEX_DISPLAY', x: 600, y: 110, state: {} },
      { id: 'ledNqd', type: 'LED_PROBE', x: 600, y: 255, state: {} }
    ],
    wires: [
      { id: 'w1', from: { nodeId: 'clk', pinId: 'CLK' }, to: { nodeId: 'uSh', pinId: 'CLK' } },
      { id: 'w2', from: { nodeId: 'swSh', pinId: 'OUT' }, to: { nodeId: 'uSh', pinId: 'SHLD' } },
      { id: 'w3', from: { nodeId: 'swJ', pinId: 'OUT' }, to: { nodeId: 'uSh', pinId: 'J' } },
      { id: 'w4', from: { nodeId: 'swK', pinId: 'OUT' }, to: { nodeId: 'uSh', pinId: 'K' } },
      { id: 'w5', from: { nodeId: 'uSh', pinId: 'QA' }, to: { nodeId: 'hexQ', pinId: 'D0' } },
      { id: 'w6', from: { nodeId: 'uSh', pinId: 'QB' }, to: { nodeId: 'hexQ', pinId: 'D1' } },
      { id: 'w7', from: { nodeId: 'uSh', pinId: 'QC' }, to: { nodeId: 'hexQ', pinId: 'D2' } },
      { id: 'w8', from: { nodeId: 'uSh', pinId: 'QD' }, to: { nodeId: 'hexQ', pinId: 'D3' } },
      { id: 'w9', from: { nodeId: 'uSh', pinId: 'NQD' }, to: { nodeId: 'ledNqd', pinId: 'IN' } }
    ]
  },
  sap1_sram6264: {
    proj: 'sap1_8bit', cat: 'digital', name: '8. Đọc SRAM 6264 (DIP Addr + CE2 + ~OE + Hex)',
    nodes: [
      { id: 'dipA', type: 'INPUT_4BIT', x: 30, y: 55, state: { val: 0 } },
      { id: 'swCe2', type: 'INPUT_BIT', x: 30, y: 205, state: { val: 1 } },
      { id: 'swOe', type: 'INPUT_BIT', x: 30, y: 270, state: { val: 0 } },
      { id: 'uRam', type: '6264', x: 295, y: 80, state: { mem: [0xE, 0xF, 0x0, 0x5, 0x9, 0xA, 0x3, 0xC, 1, 2, 3, 4, 5, 6, 0xE, 0xC] } },
      { id: 'hexD', type: 'HEX_DISPLAY', x: 615, y: 120, state: {} }
    ],
    wires: [
      { id: 'w1', from: { nodeId: 'dipA', pinId: 'D0' }, to: { nodeId: 'uRam', pinId: 'A0' } },
      { id: 'w2', from: { nodeId: 'dipA', pinId: 'D1' }, to: { nodeId: 'uRam', pinId: 'A1' } },
      { id: 'w3', from: { nodeId: 'dipA', pinId: 'D2' }, to: { nodeId: 'uRam', pinId: 'A2' } },
      { id: 'w4', from: { nodeId: 'dipA', pinId: 'D3' }, to: { nodeId: 'uRam', pinId: 'A3' } },
      { id: 'w5', from: { nodeId: 'swCe2', pinId: 'OUT' }, to: { nodeId: 'uRam', pinId: 'CE2' } },
      { id: 'w6', from: { nodeId: 'swOe', pinId: 'OUT' }, to: { nodeId: 'uRam', pinId: 'OE' } },
      { id: 'w7', from: { nodeId: 'uRam', pinId: 'D0' }, to: { nodeId: 'hexD', pinId: 'D0' } },
      { id: 'w8', from: { nodeId: 'uRam', pinId: 'D1' }, to: { nodeId: 'hexD', pinId: 'D1' } },
      { id: 'w9', from: { nodeId: 'uRam', pinId: 'D2' }, to: { nodeId: 'hexD', pinId: 'D2' } },
      { id: 'w10', from: { nodeId: 'uRam', pinId: 'D3' }, to: { nodeId: 'hexD', pinId: 'D3' } }
    ]
  },
  sap1_mux257: {
    proj: 'sap1_8bit', cat: 'digital', name: '9. MUX PROG/RUN 74LS257 (2 Kênh + Hi-Z)',
    nodes: [
      { id: 'swS', type: 'INPUT_BIT', x: 30, y: 35, state: { val: 0 } },
      { id: 'swOe', type: 'INPUT_BIT', x: 30, y: 95, state: { val: 0 } },
      { id: 'swA', type: 'INPUT_BIT', x: 30, y: 170, state: { val: 1 } },
      { id: 'swB', type: 'INPUT_BIT', x: 30, y: 235, state: { val: 0 } },
      { id: 'uMux', type: '74LS257', x: 280, y: 80, state: {} },
      { id: 'ledY0', type: 'LED_PROBE', x: 560, y: 120, state: {} }
    ],
    wires: [
      { id: 'w1', from: { nodeId: 'swS', pinId: 'OUT' }, to: { nodeId: 'uMux', pinId: 'S' } },
      { id: 'w2', from: { nodeId: 'swOe', pinId: 'OUT' }, to: { nodeId: 'uMux', pinId: 'OE' } },
      { id: 'w3', from: { nodeId: 'swA', pinId: 'OUT' }, to: { nodeId: 'uMux', pinId: 'A0' } },
      { id: 'w4', from: { nodeId: 'swB', pinId: 'OUT' }, to: { nodeId: 'uMux', pinId: 'B0' } },
      { id: 'w5', from: { nodeId: 'uMux', pinId: 'Y0' }, to: { nodeId: 'ledY0', pinId: 'IN' } }
    ]
  },
  ana_mul: {
    proj: 'analog_comp', cat: 'analog', name: '1. Bộ Nhân AD633JN + Vôn kế (W = XY/10 + Z)',
    nodes: [
      { id: 'vx', type: 'DC_SOURCE', x: 40, y: 50, state: { v: 6.0 } },
      { id: 'vy', type: 'DC_SOURCE', x: 40, y: 155, state: { v: 5.0 } },
      { id: 'vz', type: 'DC_SOURCE', x: 40, y: 260, state: { v: 1.5 } },
      { id: 'uMul', type: 'AD633JN', x: 340, y: 120, state: {} },
      { id: 'dmm', type: 'VOLTMETER', x: 640, y: 155, state: {} }
    ],
    wires: [
      { id: 'w1', from: { nodeId: 'vx', pinId: 'VOUT' }, to: { nodeId: 'uMul', pinId: 'X1' } },
      { id: 'w2', from: { nodeId: 'vy', pinId: 'VOUT' }, to: { nodeId: 'uMul', pinId: 'Y1' } },
      { id: 'w3', from: { nodeId: 'vz', pinId: 'VOUT' }, to: { nodeId: 'uMul', pinId: 'Z' } },
      { id: 'w4', from: { nodeId: 'uMul', pinId: 'W' }, to: { nodeId: 'dmm', pinId: 'VIN' } }
    ]
  },
  ana_square: {
    proj: 'analog_comp', cat: 'analog', name: '2. Bình phương X²/10 bằng AD633JN (Van der Pol)',
    nodes: [
      { id: 'vx', type: 'DC_SOURCE', x: 50, y: 120, state: { v: -7.0 } },
      { id: 'uSq', type: 'AD633JN', x: 330, y: 95, state: {} },
      { id: 'dmm', type: 'VOLTMETER', x: 630, y: 135, state: {} }
    ],
    wires: [
      { id: 'w1', from: { nodeId: 'vx', pinId: 'VOUT' }, to: { nodeId: 'uSq', pinId: 'X1' } },
      { id: 'w2', from: { nodeId: 'vx', pinId: 'VOUT' }, to: { nodeId: 'uSq', pinId: 'Y1' } },
      { id: 'w3', from: { nodeId: 'uSq', pinId: 'W' }, to: { nodeId: 'dmm', pinId: 'VIN' } }
    ]
  },
  ana_comp_sw: {
    proj: 'analog_comp', cat: 'analog', name: '3. LM311 So sánh → Kích cổng DG412DJ',
    nodes: [
      { id: 'vin', type: 'DC_SOURCE', x: 35, y: 50, state: { v: 3.0 } },
      { id: 'vref', type: 'DC_SOURCE', x: 35, y: 145, state: { v: 0.0 } },
      { id: 'vsig', type: 'DC_SOURCE', x: 245, y: 270, state: { v: 8.0 } },
      { id: 'uCmp', type: 'LM311', x: 245, y: 75, state: { pullup: 1, pin1Gnd: 1 } },
      { id: 'uSw', type: 'DG412DJ', x: 485, y: 120, state: {} },
      { id: 'dmm', type: 'VOLTMETER', x: 720, y: 135, state: {} }
    ],
    wires: [
      { id: 'w1', from: { nodeId: 'vin', pinId: 'VOUT' }, to: { nodeId: 'uCmp', pinId: 'VP' } },
      { id: 'w2', from: { nodeId: 'vref', pinId: 'VOUT' }, to: { nodeId: 'uCmp', pinId: 'VN' } },
      { id: 'w3', from: { nodeId: 'uCmp', pinId: 'OUT' }, to: { nodeId: 'uSw', pinId: 'IN1' } },
      { id: 'w4', from: { nodeId: 'vsig', pinId: 'VOUT' }, to: { nodeId: 'uSw', pinId: 'S1' } },
      { id: 'w5', from: { nodeId: 'uSw', pinId: 'D1' }, to: { nodeId: 'dmm', pinId: 'VIN' } }
    ]
  },
  ana_sum: {
    proj: 'analog_comp', cat: 'analog', name: '4. Mạch Cộng Đảo TL074 + Kiểm tra Bão hòa ±12V',
    nodes: [
      { id: 'v1', type: 'DC_SOURCE', x: 40, y: 70, state: { v: 5.0 } },
      { id: 'v2', type: 'DC_SOURCE', x: 40, y: 185, state: { v: 4.0 } },
      { id: 'uOp', type: 'TL074', x: 320, y: 110, state: {} },
      { id: 'dmm', type: 'VOLTMETER', x: 610, y: 140, state: {} }
    ],
    wires: [
      { id: 'w1', from: { nodeId: 'v1', pinId: 'VOUT' }, to: { nodeId: 'uOp', pinId: 'V1' } },
      { id: 'w2', from: { nodeId: 'v2', pinId: 'VOUT' }, to: { nodeId: 'uOp', pinId: 'V2' } },
      { id: 'w3', from: { nodeId: 'uOp', pinId: 'OUT' }, to: { nodeId: 'dmm', pinId: 'VIN' } }
    ]
  },
  ana_cascade: {
    proj: 'analog_comp', cat: 'analog', name: '5. Chuỗi 2 Tầng: AD633JN → TL074 Đảo dấu → DMM',
    nodes: [
      { id: 'vx', type: 'DC_SOURCE', x: 30, y: 45, state: { v: 8.0 } },
      { id: 'vy', type: 'DC_SOURCE', x: 30, y: 135, state: { v: 5.0 } },
      { id: 'vBias', type: 'DC_SOURCE', x: 250, y: 265, state: { v: 2.0 } },
      { id: 'uMul', type: 'AD633JN', x: 245, y: 65, state: {} },
      { id: 'uOp', type: 'TL074', x: 500, y: 115, state: {} },
      { id: 'dmm', type: 'VOLTMETER', x: 750, y: 145, state: {} }
    ],
    wires: [
      { id: 'w1', from: { nodeId: 'vx', pinId: 'VOUT' }, to: { nodeId: 'uMul', pinId: 'X1' } },
      { id: 'w2', from: { nodeId: 'vy', pinId: 'VOUT' }, to: { nodeId: 'uMul', pinId: 'Y1' } },
      { id: 'w3', from: { nodeId: 'uMul', pinId: 'W' }, to: { nodeId: 'uOp', pinId: 'V1' } },
      { id: 'w4', from: { nodeId: 'vBias', pinId: 'VOUT' }, to: { nodeId: 'uOp', pinId: 'V2' } },
      { id: 'w5', from: { nodeId: 'uOp', pinId: 'OUT' }, to: { nodeId: 'dmm', pinId: 'VIN' } }
    ]
  },
  ana_ref_gate: {
    proj: 'analog_comp', cat: 'analog', name: '6. Nguồn Chuẩn TL431 (+10V) → DG412DJ → DMM',
    nodes: [
      { id: 'uRef', type: 'TL431', x: 45, y: 135, state: { r1: 30.06, r2: 10.0 } },
      { id: 'swEn', type: 'INPUT_BIT', x: 55, y: 45, state: { val: 1 } },
      { id: 'uSw', type: 'DG412DJ', x: 325, y: 95, state: {} },
      { id: 'dmm', type: 'VOLTMETER', x: 615, y: 115, state: {} }
    ],
    wires: [
      { id: 'w1', from: { nodeId: 'swEn', pinId: 'OUT' }, to: { nodeId: 'uSw', pinId: 'IN1' } },
      { id: 'w2', from: { nodeId: 'uRef', pinId: 'VK' }, to: { nodeId: 'uSw', pinId: 'S1' } },
      { id: 'w3', from: { nodeId: 'uSw', pinId: 'D1' }, to: { nodeId: 'dmm', pinId: 'VIN' } }
    ]
  },
  ana_mcp_trap: {
    proj: 'analog_comp', cat: 'analog', name: '7. Cạm bẫy Quá áp 9V vào MCP602 (5V-Only)',
    nodes: [
      { id: 'v9', type: 'DC_SOURCE', x: 60, y: 130, state: { v: 9.0 } },
      { id: 'uMcp', type: 'MCP602', x: 340, y: 110, state: { vcc: 5.0 } },
      { id: 'dmm', type: 'VOLTMETER', x: 620, y: 130, state: {} }
    ],
    wires: [
      { id: 'w1', from: { nodeId: 'v9', pinId: 'VOUT' }, to: { nodeId: 'uMcp', pinId: 'VIN' } },
      { id: 'w2', from: { nodeId: 'uMcp', pinId: 'OUT' }, to: { nodeId: 'dmm', pinId: 'VIN' } }
    ]
  },
  ana_mixed_555: {
    proj: 'analog_comp', cat: 'analog', name: '8. Mixed-Signal: NE555 Kích Cổng DG412DJ (Chopper)',
    nodes: [
      { id: 'swRst', type: 'INPUT_BIT', x: 30, y: 80, state: { val: 1 } },
      { id: 'u555', type: 'NE555', x: 200, y: 45, state: { out: 1 } },
      { id: 'vsig', type: 'DC_SOURCE', x: 200, y: 215, state: { v: 7.5 } },
      { id: 'uSw', type: 'DG412DJ', x: 450, y: 105, state: {} },
      { id: 'dmm', type: 'VOLTMETER', x: 700, y: 120, state: {} }
    ],
    wires: [
      { id: 'w0', from: { nodeId: 'swRst', pinId: 'OUT' }, to: { nodeId: 'u555', pinId: 'RST' } },
      { id: 'w1', from: { nodeId: 'u555', pinId: 'OUT' }, to: { nodeId: 'uSw', pinId: 'IN1' } },
      { id: 'w2', from: { nodeId: 'vsig', pinId: 'VOUT' }, to: { nodeId: 'uSw', pinId: 'S1' } },
      { id: 'w3', from: { nodeId: 'uSw', pinId: 'D1' }, to: { nodeId: 'dmm', pinId: 'VIN' } }
    ]
  },
  ana_wave_sq: {
    proj: 'analog_comp', cat: 'analog', name: '9. Sóng Sin → Bình phương AD633JN → Mini-Scope',
    nodes: [
      { id: 'wg', type: 'WAVE_GEN', x: 35, y: 115, state: { wave: 'sine', amp: 8.0, phase: 0, stepDeg: 30 } },
      { id: 'uSq', type: 'AD633JN', x: 270, y: 85, state: {} },
      { id: 'sc', type: 'SCOPE_MINI', x: 525, y: 55, state: { samples: [], last: 0, hiZ: false } },
      { id: 'dmm', type: 'VOLTMETER', x: 540, y: 195, state: {} }
    ],
    wires: [
      { id: 'w1', from: { nodeId: 'wg', pinId: 'VOUT' }, to: { nodeId: 'uSq', pinId: 'X1' } },
      { id: 'w2', from: { nodeId: 'wg', pinId: 'VOUT' }, to: { nodeId: 'uSq', pinId: 'Y1' } },
      { id: 'w3', from: { nodeId: 'uSq', pinId: 'W' }, to: { nodeId: 'sc', pinId: 'VIN' } },
      { id: 'w4', from: { nodeId: 'uSq', pinId: 'W' }, to: { nodeId: 'dmm', pinId: 'VIN' } }
    ]
  },
  sap1_sram_rails: {
    proj: 'sap1_8bit', cat: 'digital', name: '10. Nguồn +5V/GND chuẩn cho SRAM 6264 + Bus Pull-up',
    nodes: [
      { id: 'dipA', type: 'INPUT_4BIT', x: 30, y: 30, state: { val: 0 } },
      { id: 'vcc5', type: 'VCC_5V', x: 40, y: 165, state: {} },
      { id: 'gnd0', type: 'GND', x: 40, y: 235, state: {} },
      { id: 'uRam', type: '6264', x: 280, y: 40, state: { mem: [0xE, 0xF, 0x0, 0x5, 0x9, 0xA, 0x3, 0xC, 1, 2, 3, 4, 5, 6, 0xE, 0xC] } },
      { id: 'rPu', type: 'PULL_UP', x: 490, y: 20, state: {} },
      { id: 'hexD', type: 'HEX_DISPLAY', x: 650, y: 80, state: {} },
      { id: 'dmmD0', type: 'VOLTMETER', x: 645, y: 225, state: {} }
    ],
    wires: [
      { id: 'w1', from: { nodeId: 'dipA', pinId: 'D0' }, to: { nodeId: 'uRam', pinId: 'A0' } },
      { id: 'w2', from: { nodeId: 'dipA', pinId: 'D1' }, to: { nodeId: 'uRam', pinId: 'A1' } },
      { id: 'w3', from: { nodeId: 'dipA', pinId: 'D2' }, to: { nodeId: 'uRam', pinId: 'A2' } },
      { id: 'w4', from: { nodeId: 'dipA', pinId: 'D3' }, to: { nodeId: 'uRam', pinId: 'A3' } },
      { id: 'w5', from: { nodeId: 'vcc5', pinId: 'OUT' }, to: { nodeId: 'uRam', pinId: 'CE2' } },
      { id: 'w6', from: { nodeId: 'gnd0', pinId: 'OUT' }, to: { nodeId: 'uRam', pinId: 'CE1' } },
      { id: 'w7', from: { nodeId: 'gnd0', pinId: 'OUT' }, to: { nodeId: 'uRam', pinId: 'OE' } },
      { id: 'w8', from: { nodeId: 'uRam', pinId: 'D0' }, to: { nodeId: 'hexD', pinId: 'D0' } },
      { id: 'w9', from: { nodeId: 'uRam', pinId: 'D1' }, to: { nodeId: 'hexD', pinId: 'D1' } },
      { id: 'w10', from: { nodeId: 'uRam', pinId: 'D2' }, to: { nodeId: 'hexD', pinId: 'D2' } },
      { id: 'w11', from: { nodeId: 'uRam', pinId: 'D3' }, to: { nodeId: 'hexD', pinId: 'D3' } },
      { id: 'w12', from: { nodeId: 'rPu', pinId: 'OUT' }, to: { nodeId: 'uRam', pinId: 'D0' } },
      { id: 'w13', from: { nodeId: 'uRam', pinId: 'D0' }, to: { nodeId: 'dmmD0', pinId: 'VIN' } }
    ]
  },
  ana_lm311_pullup: {
    proj: 'analog_comp', cat: 'analog', name: '10. LM311 Open-Collector + Kéo lên R_PU 4.7kΩ + Rail ±12V',
    nodes: [
      { id: 'vin', type: 'DC_SOURCE', x: 30, y: 40, state: { v: 3.0 } },
      { id: 'gndRef', type: 'GND', x: 45, y: 135, state: {} },
      { id: 'uCmp', type: 'LM311', x: 255, y: 65, state: { pullup: 0, pin1Gnd: 1 } },
      { id: 'rPu', type: 'PULL_UP', x: 280, y: 215, state: {} },
      { id: 'dmmOut', type: 'VOLTMETER', x: 525, y: 65, state: {} },
      { id: 'ledOut', type: 'LED_PROBE', x: 540, y: 155, state: {} },
      { id: 'v12p', type: 'VCC_12V', x: 45, y: 245, state: {} },
      { id: 'v12n', type: 'VEE_N12V', x: 45, y: 315, state: {} },
      { id: 'dmm12', type: 'VOLTMETER', x: 525, y: 255, state: {} }
    ],
    wires: [
      { id: 'w1', from: { nodeId: 'vin', pinId: 'VOUT' }, to: { nodeId: 'uCmp', pinId: 'VP' } },
      { id: 'w2', from: { nodeId: 'gndRef', pinId: 'OUT' }, to: { nodeId: 'uCmp', pinId: 'VN' } },
      { id: 'w3', from: { nodeId: 'gndRef', pinId: 'OUT' }, to: { nodeId: 'uCmp', pinId: 'PU' } },
      { id: 'w4', from: { nodeId: 'rPu', pinId: 'OUT' }, to: { nodeId: 'uCmp', pinId: 'OUT' } },
      { id: 'w5', from: { nodeId: 'uCmp', pinId: 'OUT' }, to: { nodeId: 'dmmOut', pinId: 'VIN' } },
      { id: 'w6', from: { nodeId: 'uCmp', pinId: 'OUT' }, to: { nodeId: 'ledOut', pinId: 'IN' } },
      { id: 'w7', from: { nodeId: 'v12p', pinId: 'OUT' }, to: { nodeId: 'dmm12', pinId: 'VIN' } }
    ]
  },
  dig_dac_staircase: {
    proj: 'sap1_8bit', cat: 'digital', name: '11. Đếm 74LS161 → DAC0808 → Sóng Bậc Thang (Scope)',
    nodes: [
      { id: 'clk', type: 'CLOCK_GEN', x: 30, y: 75, state: { val: 0, pulses: 0 } },
      { id: 'vcc12', type: 'VCC_12V', x: 30, y: 175, state: {} },
      { id: 'uCnt', type: '74LS161', x: 200, y: 40, state: { q: 0, prevClk: 0 } },
      { id: 'uDac', type: 'DAC0808', x: 420, y: 65, state: {} },
      { id: 'uSc', type: 'SCOPE_MINI', x: 650, y: 45, state: { samples: [], last: 0, hiZ: false } },
      { id: 'uDmm', type: 'VOLTMETER', x: 665, y: 175, state: {} }
    ],
    wires: [
      { id: 'w1', from: { nodeId: 'clk', pinId: 'CLK' }, to: { nodeId: 'uCnt', pinId: 'CLK' } },
      { id: 'w2', from: { nodeId: 'uCnt', pinId: 'Q0' }, to: { nodeId: 'uDac', pinId: 'D0' } },
      { id: 'w3', from: { nodeId: 'uCnt', pinId: 'Q1' }, to: { nodeId: 'uDac', pinId: 'D1' } },
      { id: 'w4', from: { nodeId: 'uCnt', pinId: 'Q2' }, to: { nodeId: 'uDac', pinId: 'D2' } },
      { id: 'w5', from: { nodeId: 'uCnt', pinId: 'Q3' }, to: { nodeId: 'uDac', pinId: 'D3' } },
      { id: 'w6', from: { nodeId: 'vcc12', pinId: 'OUT' }, to: { nodeId: 'uDac', pinId: 'VREF' } },
      { id: 'w7', from: { nodeId: 'uDac', pinId: 'VOUT' }, to: { nodeId: 'uSc', pinId: 'VIN' } },
      { id: 'w8', from: { nodeId: 'uDac', pinId: 'VOUT' }, to: { nodeId: 'uDmm', pinId: 'VIN' } }
    ]
  },
  ana_adc_hex: {
    proj: 'analog_comp', cat: 'analog', name: '11. Ổn áp LM7805 → ADC0804 → Hex & LED 7 Đoạn 74LS47',
    nodes: [
      { id: 'v12', type: 'VCC_12V', x: 25, y: 200, state: {} },
      { id: 'u7805', type: 'LM7805', x: 170, y: 195, state: {} },
      { id: 'vPot', type: 'DC_SOURCE', x: 25, y: 70, state: { v: 3.0 } },
      { id: 'uAdc', type: 'ADC0804', x: 365, y: 75, state: {} },
      { id: 'uHex', type: 'HEX_DISPLAY', x: 600, y: 40, state: {} },
      { id: 'u47', type: '74LS47', x: 600, y: 185, state: {} }
    ],
    wires: [
      { id: 'w1', from: { nodeId: 'v12', pinId: 'OUT' }, to: { nodeId: 'u7805', pinId: 'VIN' } },
      { id: 'w2', from: { nodeId: 'u7805', pinId: 'VOUT' }, to: { nodeId: 'uAdc', pinId: 'VREF' } },
      { id: 'w3', from: { nodeId: 'vPot', pinId: 'VOUT' }, to: { nodeId: 'uAdc', pinId: 'VIN' } },
      { id: 'w4', from: { nodeId: 'uAdc', pinId: 'D0' }, to: { nodeId: 'uHex', pinId: 'D0' } },
      { id: 'w5', from: { nodeId: 'uAdc', pinId: 'D1' }, to: { nodeId: 'uHex', pinId: 'D1' } },
      { id: 'w6', from: { nodeId: 'uAdc', pinId: 'D2' }, to: { nodeId: 'uHex', pinId: 'D2' } },
      { id: 'w7', from: { nodeId: 'uAdc', pinId: 'D3' }, to: { nodeId: 'uHex', pinId: 'D3' } },
      { id: 'w8', from: { nodeId: 'uAdc', pinId: 'D0' }, to: { nodeId: 'u47', pinId: 'A0' } },
      { id: 'w9', from: { nodeId: 'uAdc', pinId: 'D1' }, to: { nodeId: 'u47', pinId: 'A1' } },
      { id: 'w10', from: { nodeId: 'uAdc', pinId: 'D2' }, to: { nodeId: 'u47', pinId: 'A2' } },
      { id: 'w11', from: { nodeId: 'uAdc', pinId: 'D3' }, to: { nodeId: 'u47', pinId: 'A3' } }
    ]
  },
  dig_schmitt_clean: {
    proj: 'sap1_8bit', cat: 'digital', name: '12. Chỉnh dạng sóng vuông bằng Schmitt Trigger 74LS14',
    nodes: [
      { id: 'wg', type: 'WAVE_GEN', x: 30, y: 80, state: { wave: 'sine', amp: 4.5, phase: 0, stepDeg: 30 } },
      { id: 'u14', type: '74LS14', x: 240, y: 75, state: {} },
      { id: 'uLed', type: 'LED_PROBE', x: 470, y: 40, state: {} },
      { id: 'uSc', type: 'SCOPE_MINI', x: 470, y: 120, state: {} }
    ],
    wires: [
      { id: 'w1', from: { nodeId: 'wg', pinId: 'VOUT' }, to: { nodeId: 'u14', pinId: '1A' } },
      { id: 'w2', from: { nodeId: 'u14', pinId: '1Y' }, to: { nodeId: 'uLed', pinId: 'IN' } },
      { id: 'w3', from: { nodeId: 'u14', pinId: '1Y' }, to: { nodeId: 'uSc', pinId: 'VIN' } }
    ]
  }
};

function phProteusSnapNodePos(n, freeMode) {
  if (!n) return n;
  const isJ = n.type === 'JUNCTION';
  if (freeMode) {
    n.x = Math.round(Number.isFinite(n.x) ? n.x : 40);
    n.y = Math.round(Number.isFinite(n.y) ? n.y : 40);
    return n;
  }
  if (isJ) {
    const cx = Math.round(((Number.isFinite(n.x) ? n.x : 40) + 8) / PH_PR_GRID) * PH_PR_GRID;
    const cy = Math.round(((Number.isFinite(n.y) ? n.y : 40) + 8) / PH_PR_GRID) * PH_PR_GRID;
    n.x = cx - 8;
    n.y = cy - 8;
  } else {
    n.x = Math.round((Number.isFinite(n.x) ? n.x : 40) / PH_PR_GRID) * PH_PR_GRID;
    n.y = Math.round((Number.isFinite(n.y) ? n.y : 40) / PH_PR_GRID) * PH_PR_GRID;
  }
  return n;
}

function phProteusIsFreeMode(shiftKey) {
  return phProteusSnapGrid ? !!shiftKey : !shiftKey;
}

function phProteusCountOffGridNodes(c) {
  if (!c || !Array.isArray(c.nodes)) return 0;
  let cnt = 0;
  c.nodes.forEach(n => {
    if (!n) return;
    const probe = { type: n.type, x: n.x, y: n.y };
    phProteusSnapNodePos(probe, false);
    if (Math.abs(probe.x - n.x) >= 0.5 || Math.abs(probe.y - n.y) >= 0.5) cnt++;
  });
  return cnt;
}

function phProteusSnapAllToGrid() {
  const c = phProteusGetCircuit();
  if (!c || !Array.isArray(c.nodes) || c.nodes.length === 0) {
    phProteusNotify('Chưa có linh kiện nào trên bảng mạch!');
    return 0;
  }
  const offCnt = phProteusCountOffGridNodes(c);
  if (offCnt === 0) {
    phProteusNotify('✓ Toàn bộ linh kiện & điểm bẻ đã khớp lưới 20px!');
    return 0;
  }
  phProteusPushUndo(c);
  c.nodes.forEach(n => phProteusSnapNodePos(n, false));
  c._wireClickPt = null;
  c.presetKey = 'custom';
  phProteusScheduleDraftSave(null, c);
  phProteusRefreshLive(true);
  phProteusNotify(`⊞ Đã căn lưới 20px cho ${offCnt} khối/điểm bẻ!`);
  return offCnt;
}

function phProteusClonePreset(key) {
  const pre = PH_PROTEUS_PRESETS[key] || PH_PROTEUS_PRESETS.sap1_addsub;
  const nodes = JSON.parse(JSON.stringify(pre.nodes)).map(n => phProteusSnapNodePos(n, false));
  return {
    presetKey: key,
    nodes,
    wires: JSON.parse(JSON.stringify(pre.wires)),
    selectedPin: null,
    selectedWireId: null,
    selectedNodeId: null,
    selectedNodeIds: [],
    view: { panX: 0, panY: 0, zoom: 1.0 },
    pinValues: {},
    pinMeta: {},
    pinRoots: {},
    nodeNotes: {},
    warnings: [],
    autoClk: false,
    undoStack: [],
    redoStack: []
  };
}

const phProteusCircuits = {};

const PH_PR_BASE_W = 1020;
const PH_PR_BASE_H = 520;
let phProteusLibCat = 'all'; // 'all' | 'io' | 'digital' | 'analog'
let phProteusLibQuery = '';
let phProteusPresetCat = 'all'; // 'all' | 'digital' | 'analog'
let phProteusToolMode = 'select'; // 'select' | 'pan'
let phProteusWireStyle = 'ortho'; // 'ortho' (straight grid routing) | 'curve'
try {
  if (typeof localStorage !== 'undefined') {
    const savedWs = localStorage.getItem('ee_ph_proteus_wire_style');
    if (savedWs === 'ortho' || savedWs === 'curve') phProteusWireStyle = savedWs;
  }
} catch (_) {}
let phProteusSnapGrid = true; // true = 20px grid + axis lock (Shift unlocks); false = free (Shift locks)
try {
  if (typeof localStorage !== 'undefined') {
    const savedSg = localStorage.getItem('ee_ph_proteus_snap_grid');
    if (savedSg === '0' || savedSg === '1') phProteusSnapGrid = savedSg === '1';
  }
} catch (_) {}
let _phProteusClkTimer = null;
let _phProteusDrag = null;
let _phProteusWireDrag = null;
let _phProteusPan = null;
let _phProteusMarquee = null;
let _phProteusSpaceDown = false;
let _phPrShiftDown = false;
let _phPrLastPointerWorld = null;
let _phProteusClipboard = null;
let _phProteusKeyBound = false;
let _phPrPinch = null;
let _phPrUidSeq = 1;
let _phPrCancelGesture = null;
let _phPrLastWireClick = { id: null, ts: 0 };
let _phPrLastCanvasClick = { x: 0, y: 0, ts: 0 };
let _phPrLastNodeClick = { id: null, ts: 0 };
let _phPrWireTrail = [];
let _phPrWireUndoPushed = false;
let _phPrLastBendTs = 0;
let phProteusUserLibFilter = 'all'; // 'all' | 'fav'
let phProteusUserLibQuery = '';
let _phPrSaveFormOpen = false;
let _phPrRenamingLibId = null;
let _phPrDraftTimer = null;
let _phPrPendingDraftPid = null;
const _phPrPointers = new Map();

function phProteusDraftKey(pid) {
  return `ee_ph_proteus_draft_${pid}`;
}

function phProteusSaveDraftNow(projId, circuit) {
  const pid = phProteusActiveId(projId);
  const c = circuit || phProteusCircuits[pid];
  if (!c) return;
  try {
    if (typeof localStorage === 'undefined') return;
    const payload = {
      version: 1,
      presetKey: c.presetKey || 'custom',
      nodes: c.nodes.map(n => {
        const stCopy = JSON.parse(JSON.stringify(n.state || {}));
        delete stCopy._extPullUp;
        return { id: n.id, type: n.type, x: n.x, y: n.y, state: stCopy };
      }),
      wires: JSON.parse(JSON.stringify(c.wires || [])),
      view: { ...phProteusEnsureView(c) },
      savedAt: Date.now()
    };
    localStorage.setItem(phProteusDraftKey(pid), JSON.stringify(payload));
    c._hasDraft = true;
    c._draftSavedAt = payload.savedAt;
  } catch (_) {}
}

function phProteusScheduleDraftSave(projId, circuit) {
  const pid = phProteusActiveId(projId);
  const c = circuit || phProteusCircuits[pid];
  if (!c) return;
  c._hasDraft = true;
  _phPrPendingDraftPid = pid;
  if (_phPrDraftTimer !== null) clearTimeout(_phPrDraftTimer);
  _phPrDraftTimer = setTimeout(() => {
    _phPrDraftTimer = null;
    const p = _phPrPendingDraftPid;
    _phPrPendingDraftPid = null;
    if (p && phProteusCircuits[p]) phProteusSaveDraftNow(p, phProteusCircuits[p]);
  }, 250);
}

function phProteusFlushDraftSave() {
  if (_phPrDraftTimer !== null) {
    clearTimeout(_phPrDraftTimer);
    _phPrDraftTimer = null;
  }
  if (_phPrPendingDraftPid && phProteusCircuits[_phPrPendingDraftPid]) {
    phProteusSaveDraftNow(_phPrPendingDraftPid, phProteusCircuits[_phPrPendingDraftPid]);
    _phPrPendingDraftPid = null;
  }
}

function phProteusClearDraft(projId) {
  const pid = phProteusActiveId(projId);
  if (_phPrPendingDraftPid === pid) {
    if (_phPrDraftTimer !== null) clearTimeout(_phPrDraftTimer);
    _phPrDraftTimer = null;
    _phPrPendingDraftPid = null;
  }
  try {
    if (typeof localStorage !== 'undefined') {
      const keysToClear = [phProteusDraftKey(pid)];
      if (pid === 'sandbox') {
        keysToClear.push(phProteusDraftKey('sap1_8bit'), phProteusDraftKey('analog_comp'));
      }
      keysToClear.forEach(k => {
        if (typeof localStorage.removeItem === 'function') localStorage.removeItem(k);
        else localStorage.setItem(k, '');
      });
    }
  } catch (_) {}
  if (phProteusCircuits[pid]) {
    phProteusCircuits[pid]._hasDraft = false;
    phProteusCircuits[pid]._draftSavedAt = null;
  }
}

function phProteusLoadDraft(pid) {
  try {
    if (typeof localStorage === 'undefined') return null;
    const parseDraft = (key) => {
      try {
        const raw = localStorage.getItem(key);
        if (!raw || !raw.trim()) return null;
        const p = JSON.parse(raw);
        if (!p || !Array.isArray(p.nodes) || !Array.isArray(p.wires)) return null;
        return p;
      } catch (_) {
        return null;
      }
    };
    let parsed = parseDraft(phProteusDraftKey(pid));
    if (!parsed && pid === 'sandbox') {
      const legacyCandidates = [
        parseDraft(phProteusDraftKey('sap1_8bit')),
        parseDraft(phProteusDraftKey('analog_comp'))
      ].filter(Boolean);
      legacyCandidates.sort((a, b) => (Number(b.savedAt) || 0) - (Number(a.savedAt) || 0));
      parsed = legacyCandidates[0] || null;
    }
    if (!parsed) return null;
    const { nodes, wires } = phProteusSanitizeImportedCircuit(parsed);
    const c = phProteusClonePreset(pid === 'analog_comp' ? 'ana_mul' : 'sap1_addsub');
    c.presetKey = typeof parsed.presetKey === 'string' ? parsed.presetKey : 'custom';
    c.nodes = nodes;
    c.wires = wires;
    if (parsed.view) { c.view = parsed.view; phProteusEnsureView(c); }
    c._hasDraft = true;
    c._draftSavedAt = Number(parsed.savedAt) || null;
    return c;
  } catch (_) {
    return null;
  }
}

function phProteusNextId(prefix) {
  _phPrUidSeq += 1;
  return `${prefix}${Date.now().toString(36).slice(-4)}_${_phPrUidSeq}`;
}

function phProteusBlurActiveInput() {
  if (typeof document === 'undefined' || !document.activeElement) return;
  const tag = (document.activeElement.tagName || '').toUpperCase();
  if (['INPUT', 'TEXTAREA', 'SELECT'].includes(tag) && typeof document.activeElement.blur === 'function') {
    document.activeElement.blur();
  }
}

function phProteusCancelActiveGesture() {
  if (typeof _phPrCancelGesture === 'function') {
    const fn = _phPrCancelGesture;
    _phPrCancelGesture = null;
    try { fn(); } catch (_) {}
  }
  _phProteusDrag = null;
  _phProteusWireDrag = null;
  _phProteusPan = null;
  _phProteusMarquee = null;
}

function phProteusNotify(msg) {
  if (typeof phShowToast === 'function') phShowToast(msg);
  else if (typeof showKdbToast === 'function') showKdbToast(msg);
}

function phProteusEnsureView(c) {
  if (!c.view) c.view = { panX: 0, panY: 0, zoom: 1.0 };
  if (!Number.isFinite(c.view.panX)) c.view.panX = 0;
  if (!Number.isFinite(c.view.panY)) c.view.panY = 0;
  if (!Number.isFinite(c.view.zoom)) c.view.zoom = 1.0;
  c.view.zoom = Math.max(0.35, Math.min(2.5, c.view.zoom));
  return c.view;
}

function phProteusGetSelectedIds(c) {
  if (!c) return [];
  if (Array.isArray(c.selectedNodeIds) && c.selectedNodeIds.length) return c.selectedNodeIds;
  return c.selectedNodeId ? [c.selectedNodeId] : [];
}

function phProteusSetSelection(c, ids) {
  const validSet = new Set((c.nodes || []).map(n => n.id));
  const clean = [];
  (ids || []).forEach(id => {
    if (validSet.has(id) && !clean.includes(id)) clean.push(id);
  });
  c.selectedNodeIds = clean;
  c.selectedNodeId = clean[0] || null;
}

function phProteusStopAutoClock() {
  const wasRunning = _phProteusClkTimer !== null || Object.values(phProteusCircuits).some(c => c && c.autoClk);
  if (_phProteusClkTimer !== null) {
    clearInterval(_phProteusClkTimer);
    _phProteusClkTimer = null;
  }
  Object.values(phProteusCircuits).forEach(c => { c.autoClk = false; });
  if (wasRunning && typeof document !== 'undefined') {
    const actMount = document.getElementById('phPrActionBarMount');
    if (actMount) actMount.innerHTML = phProteusRenderActionBarHtml(phProteusGetCircuit());
  }
}

function phProteusResetSessionCache() {
  phProteusStopAutoClock();
  phProteusCancelActiveGesture();
  _phPrWireTrail = [];
  _phPrWireUndoPushed = false;
  if (typeof phProteusClosePropModal === 'function') phProteusClosePropModal();
  if (_phPrDraftTimer !== null) {
    clearTimeout(_phPrDraftTimer);
    _phPrDraftTimer = null;
  }
  _phPrPendingDraftPid = null;
  Object.keys(phProteusCircuits).forEach(k => { delete phProteusCircuits[k]; });
  try {
    if (typeof localStorage !== 'undefined') {
      [
        'ee_ph_proteus_sandbox', 'ee_ph_proteus_sap1_8bit', 'ee_ph_proteus_analog_comp',
        'ee_ph_proteus_draft_sandbox', 'ee_ph_proteus_draft_sap1_8bit', 'ee_ph_proteus_draft_analog_comp',
        'ee_ph_proteus_library_v1'
      ].forEach(k => {
        if (typeof localStorage.removeItem === 'function') localStorage.removeItem(k);
        else localStorage.setItem(k, '');
      });
    }
  } catch (_) {}
}

// ---------- Personal Circuit Library & Favorites (Local + Cloud Vault) ----------
const PH_PR_LIBRARY_KEY = 'ee_ph_proteus_library_v1';

function phProteusGetWorkspaceStateRef(createIfMissing) {
  if (typeof projectWorkspaceState !== 'undefined' && projectWorkspaceState && typeof projectWorkspaceState === 'object') {
    return projectWorkspaceState;
  }
  if (typeof window !== 'undefined') {
    if (window.projectWorkspaceState && typeof window.projectWorkspaceState === 'object') {
      return window.projectWorkspaceState;
    }
    if (createIfMissing) {
      window.projectWorkspaceState = {};
      return window.projectWorkspaceState;
    }
  }
  return null;
}

function phProteusInferCircuitTag(nodes) {
  let hasDig = false, hasAna = false;
  (nodes || []).forEach(n => {
    const m = PH_PROTEUS_MODELS[n.type];
    if (!m) return;
    if (m.kind === 'digital') hasDig = true;
    else if (m.kind === 'analog' || m.kind === 'mixed') hasAna = true;
  });
  if (hasDig && hasAna) return 'Mixed';
  if (hasAna) return 'Analog';
  return 'Digital';
}

function phProteusGetUserLibrary() {
  const ws = phProteusGetWorkspaceStateRef(false);
  let cloudItems = null, cloudTs = 0;
  if (ws && Array.isArray(ws.proteusLibrary)) {
    cloudItems = ws.proteusLibrary;
    cloudTs = Number(ws.proteusLibraryUpdatedAt) || 0;
  }
  let localItems = null, localTs = 0;
  try {
    if (typeof localStorage !== 'undefined') {
      const raw = localStorage.getItem(PH_PR_LIBRARY_KEY);
      if (raw) {
        const p = JSON.parse(raw);
        if (p && Array.isArray(p.items)) {
          localItems = p.items;
          localTs = Number(p.updatedAt) || 0;
        } else if (Array.isArray(p)) {
          localItems = p;
        }
      }
    }
  } catch (_) {}

  let chosen = [];
  if (cloudItems && localItems) {
    chosen = (cloudTs >= localTs) ? cloudItems : localItems;
  } else if (cloudItems) {
    chosen = cloudItems;
  } else if (localItems) {
    chosen = localItems;
  }
  return chosen
    .filter(it => it && typeof it.id === 'string' && Array.isArray(it.nodes) && Array.isArray(it.wires))
    .map(it => JSON.parse(JSON.stringify(it)))
    .sort((a, b) => {
      const fDiff = (b.fav ? 1 : 0) - (a.fav ? 1 : 0);
      if (fDiff !== 0) return fDiff;
      return (Number(b.updatedAt) || Number(b.createdAt) || 0) - (Number(a.updatedAt) || Number(a.createdAt) || 0);
    });
}

function phProteusSyncLibraryCacheFromWorkspace() {
  const ws = phProteusGetWorkspaceStateRef(false);
  try {
    if (typeof localStorage === 'undefined') return;
    if (ws && Array.isArray(ws.proteusLibrary)) {
      const ts = Number(ws.proteusLibraryUpdatedAt) || Date.now();
      localStorage.setItem(PH_PR_LIBRARY_KEY, JSON.stringify({ items: ws.proteusLibrary, updatedAt: ts }));
    } else if (typeof localStorage.removeItem === 'function') {
      localStorage.removeItem(PH_PR_LIBRARY_KEY);
    } else {
      localStorage.setItem(PH_PR_LIBRARY_KEY, '');
    }
  } catch (_) {}
}

function phProteusPersistUserLibrary(items) {
  const clean = (Array.isArray(items) ? items : []).slice(0, 60);
  const ts = Date.now();
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(PH_PR_LIBRARY_KEY, JSON.stringify({ items: clean, updatedAt: ts }));
    }
  } catch (_) {}
  const ws = phProteusGetWorkspaceStateRef(true);
  if (ws) {
    ws.proteusLibrary = JSON.parse(JSON.stringify(clean));
    ws.proteusLibraryUpdatedAt = ts;
    if (typeof phPersistState === 'function') phPersistState(false);
  }
}

function phProteusToggleSaveForm(forceState) {
  _phPrSaveFormOpen = (forceState !== undefined) ? !!forceState : !_phPrSaveFormOpen;
  const el = document.getElementById('phPrSaveLibFormMount');
  if (el) {
    el.innerHTML = phProteusRenderSaveLibFormHtml(phProteusGetCircuit());
    if (_phPrSaveFormOpen) {
      const inp = document.getElementById('phPrLibNameInput');
      if (inp && typeof inp.focus === 'function') { inp.focus(); inp.select?.(); }
    }
  }
}

function phProteusSaveToLibrary(customName, isFav, overwriteId) {
  const c = phProteusGetCircuit();
  if (!c.nodes || c.nodes.length === 0) {
    phProteusNotify('Bảng mạch đang trống — hãy thêm linh kiện trước khi lưu vào Thư viện!');
    return null;
  }
  const list = phProteusGetUserLibrary();
  const now = Date.now();
  const cleanNodes = c.nodes.map(n => {
    const stCopy = JSON.parse(JSON.stringify(n.state || {}));
    delete stCopy._extPullUp;
    return { id: n.id, type: n.type, x: n.x, y: n.y, state: stCopy };
  });
  const cleanWires = JSON.parse(JSON.stringify(c.wires || []));
  const icCount = cleanNodes.filter(n => n.type !== 'JUNCTION').length;
  const tag = phProteusInferCircuitTag(cleanNodes);

  let entry = null;
  if (overwriteId) {
    const idx = list.findIndex(x => x.id === overwriteId);
    if (idx >= 0) {
      entry = {
        ...list[idx],
        name: (customName && String(customName).trim()) ? String(customName).trim().slice(0, 80) : list[idx].name,
        fav: isFav !== undefined ? !!isFav : !!list[idx].fav,
        tag,
        nodes: cleanNodes,
        wires: cleanWires,
        view: { ...phProteusEnsureView(c) },
        nodeCount: icCount,
        wireCount: cleanWires.length,
        updatedAt: now
      };
      list[idx] = entry;
    }
  }
  if (!entry) {
    const rawName = (customName !== undefined && customName !== null) ? String(customName).trim() : '';
    const name = (rawName || `Mạch của tôi #${list.length + 1}`).slice(0, 80);
    entry = {
      id: phProteusNextId('lib_'),
      name,
      fav: isFav !== undefined ? !!isFav : true,
      tag,
      nodes: cleanNodes,
      wires: cleanWires,
      view: { ...phProteusEnsureView(c) },
      nodeCount: icCount,
      wireCount: cleanWires.length,
      createdAt: now,
      updatedAt: now
    };
    list.unshift(entry);
  }
  c.activeLibId = entry.id;
  c.presetKey = `lib:${entry.id}`;
  _phPrSaveFormOpen = false;
  phProteusPersistUserLibrary(list);
  phProteusRefreshUserLibraryMount();
  const formEl = document.getElementById('phPrSaveLibFormMount');
  if (formEl) formEl.innerHTML = '';
  phProteusNotify(`${entry.fav ? '⭐' : '💾'} Đã lưu "${entry.name}" vào Thư viện (Local + Cloud Vault)!`);
  return entry;
}

function phProteusSubmitSaveForm(ev) {
  if (ev && typeof ev.preventDefault === 'function') ev.preventDefault();
  const inp = document.getElementById('phPrLibNameInput');
  const favChk = document.getElementById('phPrLibFavCheck');
  const name = inp ? inp.value.trim() : '';
  const isFav = favChk ? !!favChk.checked : true;
  phProteusSaveToLibrary(name, isFav, null);
}

function phProteusLoadFromLibrary(libId) {
  const list = phProteusGetUserLibrary();
  const item = list.find(x => x.id === libId);
  if (!item) return;
  const c = phProteusGetCircuit();
  phProteusStopAutoClock();
  _phPrWireTrail = [];
  _phPrWireUndoPushed = false;
  phProteusPushUndo(c);
  const { nodes: cleanNodes, wires: cleanWires } = phProteusSanitizeImportedCircuit(item);
  c.nodes = cleanNodes;
  c.wires = cleanWires;
  c.selectedPin = null;
  c.selectedWireId = null;
  c.pinMeta = {};
  phProteusSetSelection(c, []);
  c.activeLibId = item.id;
  c.presetKey = `lib:${item.id}`;
  if (item.view) { c.view = { ...item.view }; phProteusEnsureView(c); }
  phProteusApplyViewBox(c);
  phProteusScheduleDraftSave(null, c);
  phProteusRefreshLive(false);
  phProteusRefreshUserLibraryMount();
  phProteusNotify(`📂 Đã mở mạch "${item.name}" (${cleanNodes.filter(n => n.type !== 'JUNCTION').length} khối, ${cleanWires.length} dây)!`);
}

function phProteusAppendFromLibrary(libId) {
  const list = phProteusGetUserLibrary();
  const item = list.find(x => x.id === libId);
  if (!item) return;
  const c = phProteusGetCircuit();
  if (_phPrWireTrail.length > 0 || c.selectedPin) phProteusCancelWireHold();
  const { nodes: cleanNodes, wires: cleanWires } = phProteusSanitizeImportedCircuit(item);
  let maxRight = 40;
  c.nodes.forEach(n => {
    const m = PH_PROTEUS_MODELS[n.type] || { w: 120 };
    maxRight = Math.max(maxRight, n.x + m.w);
  });
  let minX = Infinity, minY = Infinity;
  cleanNodes.forEach(n => { minX = Math.min(minX, n.x); minY = Math.min(minY, n.y); });
  const offX = c.nodes.length ? Math.round((maxRight + 60 - (Number.isFinite(minX) ? minX : 0)) / PH_PR_GRID) * PH_PR_GRID : 0;
  const offY = c.nodes.length ? Math.round((40 - (Number.isFinite(minY) ? minY : 0)) / PH_PR_GRID) * PH_PR_GRID : 0;
  c.selectedWireId = null;
  c.selectedPin = null;
  phProteusInsertBlock(c, { nodes: cleanNodes, wires: cleanWires }, offX, offY);
  phProteusFitView(c);
  phProteusScheduleDraftSave(null, c);
  phProteusRefreshLive(false);
  phProteusNotify(`+ Đã ghép cụm mạch "${item.name}" vào bảng đang mở!`);
}

function phProteusExportLibrarySlot(libId) {
  const list = phProteusGetUserLibrary();
  const item = list.find(x => x.id === libId);
  if (!item) return null;
  const payload = JSON.stringify({
    version: 1,
    name: item.name,
    tag: item.tag || phProteusInferCircuitTag(item.nodes),
    nodes: item.nodes,
    wires: item.wires,
    view: item.view || { panX: 0, panY: 0, zoom: 1.0 }
  }, null, 2);
  const safeSlug = String(item.name || 'circuit')
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[^A-Za-z0-9_-]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 40) || 'circuit';
  const fileName = `mini_proteus_${safeSlug}.json`;
  try {
    if (typeof Blob !== 'undefined' && typeof URL !== 'undefined' && typeof document !== 'undefined') {
      const blob = new Blob([payload], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = fileName;
      a.click();
      setTimeout(() => { try { URL.revokeObjectURL(url); } catch (_) {} }, 1000);
      phProteusNotify(`⬇ Đã xuất file ${fileName}!`);
      return payload;
    }
  } catch (_) {}
  if (typeof navigator !== 'undefined' && navigator?.clipboard?.writeText) {
    navigator.clipboard.writeText(payload).then(() => phProteusNotify(`📋 Đã copy JSON "${item.name}" vào Clipboard!`));
  }
  return payload;
}

function phProteusToggleFavLibrary(libId) {
  const list = phProteusGetUserLibrary();
  const idx = list.findIndex(x => x.id === libId);
  if (idx < 0) return;
  list[idx].fav = !list[idx].fav;
  list[idx].updatedAt = Date.now();
  phProteusPersistUserLibrary(list);
  phProteusRefreshUserLibraryMount();
}

function phProteusUpdateLibrarySlot(libId, skipConfirm) {
  const list = phProteusGetUserLibrary();
  const item = list.find(x => x.id === libId);
  if (!item) return;
  if (!skipConfirm && typeof confirm === 'function' && !confirm(`Ghi đè mạch "${item.name}" bằng bảng mạch đang vẽ?`)) return;
  phProteusSaveToLibrary(item.name, item.fav, libId);
}

function phProteusStartRenameLibrary(libId) {
  _phPrRenamingLibId = libId || null;
  phProteusRefreshUserLibraryMount();
  if (libId) {
    const inp = document.getElementById('phPrLibRenameInput');
    if (inp && typeof inp.focus === 'function') { inp.focus(); inp.select?.(); }
  }
}

function phProteusConfirmRenameLibrary(libId) {
  const inp = document.getElementById('phPrLibRenameInput');
  const nextName = inp ? inp.value.trim() : '';
  _phPrRenamingLibId = null;
  if (!nextName) { phProteusRefreshUserLibraryMount(); return; }
  const list = phProteusGetUserLibrary();
  const idx = list.findIndex(x => x.id === libId);
  if (idx >= 0) {
    list[idx].name = nextName.slice(0, 80);
    list[idx].updatedAt = Date.now();
    phProteusPersistUserLibrary(list);
    phProteusNotify(`✏ Đã đổi tên thành "${list[idx].name}"!`);
  }
  phProteusRefreshUserLibraryMount();
}

function phProteusDeleteLibrarySlot(libId, skipConfirm) {
  const list = phProteusGetUserLibrary();
  const item = list.find(x => x.id === libId);
  if (!item) return;
  if (!skipConfirm && typeof confirm === 'function' && !confirm(`Xóa mạch "${item.name}" khỏi Thư viện (Local + Cloud Vault)?`)) return;
  const next = list.filter(x => x.id !== libId);
  const c = phProteusGetCircuit();
  if (c.activeLibId === libId) c.activeLibId = null;
  phProteusPersistUserLibrary(next);
  phProteusRefreshUserLibraryMount();
  phProteusNotify(`🗑 Đã xóa "${item.name}" khỏi Thư viện!`);
}

function phProteusSetUserLibFilter(filter, query) {
  if (filter !== undefined && filter !== null) phProteusUserLibFilter = filter;
  if (query !== undefined && query !== null) phProteusUserLibQuery = query;
  if (query !== undefined && query !== null) {
    const cardsEl = document.getElementById('phPrMyLibraryCardsMount');
    if (cardsEl) {
      cardsEl.innerHTML = phProteusRenderUserLibraryCardsHtml(phProteusGetCircuit());
      return;
    }
  }
  phProteusRefreshUserLibraryMount();
}

function phProteusRefreshUserLibraryMount() {
  const el = document.getElementById('phPrMyLibraryMount');
  if (el) el.innerHTML = phProteusRenderUserLibraryHtml(phProteusGetCircuit());
}

function phProteusRenderSaveLibFormHtml(c) {
  if (!_phPrSaveFormOpen) return '';
  const list = phProteusGetUserLibrary();
  const activeItem = c.activeLibId ? list.find(x => x.id === c.activeLibId) : null;
  const preObj = c.presetKey && PH_PROTEUS_PRESETS[c.presetKey] ? PH_PROTEUS_PRESETS[c.presetKey] : null;
  const defaultName = activeItem ? activeItem.name : preObj ? preObj.name.replace(/^\d+\.\s*/, '') : `Setup mạch #${list.length + 1}`;
  return `
    <form onsubmit="phProteusSubmitSaveForm(event)" class="px-3 py-2.5 rounded-xl bg-amber-950/30 border border-amber-400/50 flex flex-wrap items-center gap-2 text-xs">
      <span class="font-bold text-amber-300 shrink-0">⭐ Lưu setup vào Thư viện:</span>
      <input id="phPrLibNameInput" type="text" value="${phPrEsc(defaultName)}" maxlength="80" placeholder="Đặt tên mạch (vd: Đếm 74LS90 + 74LS47)..."
        class="flex-1 min-w-[180px] bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1 text-xs text-white focus:outline-none focus:border-amber-400">
      <label class="inline-flex items-center gap-1.5 text-amber-200 cursor-pointer select-none">
        <input id="phPrLibFavCheck" type="checkbox" checked class="accent-amber-400">
        <span>Ghim ⭐ Fav</span>
      </label>
      <button type="submit" class="px-3 py-1 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold">Lưu mới</button>
      ${activeItem ? `<button type="button" onclick="phProteusSaveToLibrary(document.getElementById('phPrLibNameInput')?.value, document.getElementById('phPrLibFavCheck')?.checked, '${phPrEsc(activeItem.id)}')" class="px-2.5 py-1 rounded-lg bg-sky-600 hover:bg-sky-500 text-white font-semibold" title="Cập nhật đè vào mục đang mở">↻ Cập nhật "${phPrEsc(activeItem.name.slice(0, 22))}"</button>` : ''}
      <button type="button" onclick="phProteusToggleSaveForm(false)" class="px-2 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300">Hủy</button>
    </form>
  `;
}

function phProteusRenderUserLibraryCardsHtml(c, preloadedAll) {
  const all = Array.isArray(preloadedAll) ? preloadedAll : phProteusGetUserLibrary();
  const q = phProteusUserLibQuery.trim().toLowerCase();
  const filtered = all.filter(it => {
    if (phProteusUserLibFilter === 'fav' && !it.fav) return false;
    if (q && !`${it.name} ${it.tag || ''}`.toLowerCase().includes(q)) return false;
    return true;
  });
  const fmtDate = (ts) => {
    if (!ts) return '';
    try {
      const d = new Date(ts);
      return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
    } catch (_) { return ''; }
  };
  if (filtered.length === 0) {
    return `
      <div class="px-3 py-3 rounded-xl bg-slate-950/70 border border-dashed border-slate-800 text-[11px] text-slate-400 text-center">
        ${all.length === 0
          ? 'Chưa có mạch cá nhân nào trong Thư viện. Lắp mạch xong bấm <b class="text-amber-300">+ Lưu mạch hiện tại</b> để cất vào mục Yêu thích (tự đồng bộ giữa máy tính &amp; điện thoại)!'
          : 'Không có mạch nào khớp bộ lọc hiện tại.'}
      </div>
    `;
  }
  return `
    <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
      ${filtered.map(it => {
        const isActive = c.activeLibId === it.id;
        const isRenaming = _phPrRenamingLibId === it.id;
        const tagCol = it.tag === 'Analog' ? 'text-violet-300 bg-violet-950/60 border-violet-500/30'
          : it.tag === 'Mixed' ? 'text-cyan-300 bg-cyan-950/60 border-cyan-500/30'
            : 'text-sky-300 bg-sky-950/60 border-sky-500/30';
        return `
          <div class="flex flex-col gap-1.5 rounded-xl border p-2.5 transition ${isActive ? 'bg-amber-950/25 border-amber-400/70' : 'bg-slate-950/85 border-slate-800 hover:border-slate-600'}">
            <div class="flex items-start gap-1.5">
              <button type="button" onclick="phProteusToggleFavLibrary('${phPrEsc(it.id)}')" class="text-sm leading-none mt-0.5 transition hover:scale-110 ${it.fav ? 'text-amber-400' : 'text-slate-600 hover:text-amber-300'}" title="${it.fav ? 'Bỏ ghim Yêu thích' : 'Ghim vào Yêu thích (Fav)'}">${it.fav ? '★' : '☆'}</button>
              ${isRenaming ? `
                <div class="flex-1 flex items-center gap-1">
                  <input id="phPrLibRenameInput" type="text" value="${phPrEsc(it.name)}" maxlength="80" onkeydown="if(event.key==='Enter'){event.preventDefault();phProteusConfirmRenameLibrary('${phPrEsc(it.id)}')}else if(event.key==='Escape'){phProteusStartRenameLibrary(null)}"
                    class="flex-1 bg-slate-900 border border-amber-400 rounded px-1.5 py-0.5 text-[11px] text-white focus:outline-none">
                  <button type="button" onclick="phProteusConfirmRenameLibrary('${phPrEsc(it.id)}')" class="px-1.5 py-0.5 rounded bg-emerald-600 text-white text-[10px] font-bold">✓</button>
                  <button type="button" onclick="phProteusStartRenameLibrary(null)" class="px-1.5 py-0.5 rounded bg-slate-800 text-slate-300 text-[10px]">✕</button>
                </div>
              ` : `
                <button type="button" onclick="phProteusLoadFromLibrary('${phPrEsc(it.id)}')" class="flex-1 text-left min-w-0" title="Bấm để mở mạch này lên bảng">
                  <div class="text-xs font-bold ${isActive ? 'text-amber-200' : 'text-slate-100 hover:text-white'} truncate">${phPrEsc(it.name)}</div>
                  <div class="text-[10px] text-slate-400 font-mono flex items-center gap-1.5 mt-0.5">
                    <span class="px-1 rounded border ${tagCol}">${phPrEsc(it.tag || 'Digital')}</span>
                    <span>${it.nodeCount ?? it.nodes.length} khối • ${it.wireCount ?? it.wires.length} dây</span>
                    ${it.updatedAt ? `<span class="text-slate-500">• ${fmtDate(it.updatedAt)}</span>` : ''}
                  </div>
                </button>
              `}
            </div>
            <div class="flex items-center gap-1 pt-1 border-t border-slate-800/80 text-[10px]">
              <button type="button" onclick="phProteusLoadFromLibrary('${phPrEsc(it.id)}')" class="px-2 py-0.5 rounded bg-sky-600/25 hover:bg-sky-600/40 text-sky-200 border border-sky-500/40 font-bold">Mở</button>
              <button type="button" onclick="phProteusAppendFromLibrary('${phPrEsc(it.id)}')" class="px-2 py-0.5 rounded bg-emerald-500/15 hover:bg-emerald-500/30 text-emerald-300 border border-emerald-500/30 font-bold" title="Ghép thêm cụm mạch này vào bảng hiện tại">+ Ghép</button>
              <button type="button" onclick="phProteusUpdateLibrarySlot('${phPrEsc(it.id)}')" class="px-1.5 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-amber-300 border border-slate-700" title="Ghi đè bằng mạch đang vẽ">↻ Lưu đè</button>
              <button type="button" onclick="phProteusStartRenameLibrary('${phPrEsc(it.id)}')" class="px-1.5 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700 ml-auto" title="Đổi tên">✏</button>
              <button type="button" onclick="phProteusExportLibrarySlot('${phPrEsc(it.id)}')" class="px-1.5 py-0.5 rounded bg-emerald-950/60 hover:bg-emerald-700 text-emerald-300 hover:text-white border border-emerald-500/30" title="Xuất / tải riêng mạch này thành file .json">⬇</button>
              <button type="button" onclick="phProteusDeleteLibrarySlot('${phPrEsc(it.id)}')" class="px-1.5 py-0.5 rounded bg-rose-950/70 hover:bg-rose-600 text-rose-300 hover:text-white border border-rose-500/30" title="Xóa khỏi thư viện">🗑</button>
            </div>
          </div>
        `;
      }).join('')}
    </div>
  `;
}

function phProteusRenderUserLibraryHtml(c) {
  const all = phProteusGetUserLibrary();
  const favCount = all.filter(x => x.fav).length;

  return `
    <div class="bg-slate-900 border border-amber-500/30 rounded-2xl p-3.5 flex flex-col gap-2.5">
      <div class="flex flex-wrap items-center justify-between gap-2">
        <div class="flex items-center gap-2 flex-wrap">
          <span class="text-xs font-bold text-amber-200">⭐ Thư Viện Mạch Của Tôi &amp; Fav (Đồng bộ Cloud Vault)</span>
          <span class="text-[10px] font-mono px-1.5 py-0.5 rounded bg-amber-950/60 border border-amber-500/30 text-amber-300">${all.length} đã lưu • ${favCount} Fav</span>
        </div>
        <div class="flex items-center gap-1.5 flex-wrap">
          <div class="inline-flex rounded-lg bg-slate-950 border border-slate-700 p-0.5 text-[11px]">
            <button type="button" onclick="phProteusSetUserLibFilter('all')" class="px-2 py-0.5 rounded font-semibold ${phProteusUserLibFilter === 'all' ? 'bg-amber-500 text-slate-950' : 'text-slate-400 hover:text-white'}">Tất cả (${all.length})</button>
            <button type="button" onclick="phProteusSetUserLibFilter('fav')" class="px-2 py-0.5 rounded font-semibold ${phProteusUserLibFilter === 'fav' ? 'bg-amber-500 text-slate-950' : 'text-slate-400 hover:text-white'}">⭐ Yêu thích (${favCount})</button>
          </div>
          ${all.length > 0 ? `<input id="phPrUserLibSearch" type="text" value="${phPrEsc(phProteusUserLibQuery)}" oninput="phProteusSetUserLibFilter(null,this.value)" placeholder="Lọc mạch đã lưu..." class="bg-slate-950 border border-slate-700 rounded-lg px-2 py-1 text-[11px] text-slate-100 placeholder-slate-500 focus:outline-none focus:border-amber-400 w-36">` : ''}
          <button type="button" onclick="phProteusToggleSaveForm(true)" class="px-2.5 py-1 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-[11px]">+ Lưu mạch hiện tại</button>
        </div>
      </div>
      <div id="phPrMyLibraryCardsMount">${phProteusRenderUserLibraryCardsHtml(c, all)}</div>
    </div>
  `;
}

function phProteusActiveId(projId) {
  return projId || 'sandbox';
}

function phProteusGetCircuit(projId) {
  const pid = phProteusActiveId(projId);
  if (!phProteusCircuits[pid]) {
    phProteusCircuits[pid] = phProteusLoadDraft(pid) || phProteusClonePreset(pid === 'analog_comp' ? 'ana_mul' : 'sap1_addsub');
  }
  return phProteusCircuits[pid];
}

function phProteusPushUndo(c) {
  if (!c) return;
  if (!Array.isArray(c.undoStack)) c.undoStack = [];
  c.undoStack.push(JSON.stringify({ nodes: c.nodes, wires: c.wires, presetKey: c.presetKey }));
  if (c.undoStack.length > 25) c.undoStack.shift();
  c.redoStack = [];
}

function phProteusGetLiveSvg(svg) {
  if (svg && svg.isConnected !== false) return svg;
  return typeof document !== 'undefined' ? document.getElementById('phProteusSvg') : svg;
}

function phProteusGetSvgMetrics(svg, c) {
  const liveSvg = phProteusGetLiveSvg(svg);
  const rawRect = liveSvg && typeof liveSvg.getBoundingClientRect === 'function'
    ? liveSvg.getBoundingClientRect()
    : null;
  const hasRect = rawRect && Number(rawRect.width) > 0 && Number(rawRect.height) > 0;
  const rect = hasRect
    ? rawRect
    : { left: 0, top: 0, width: PH_PR_BASE_W, height: PH_PR_BASE_H };
  const v = phProteusEnsureView(c);
  const vw = PH_PR_BASE_W / v.zoom;
  const vh = PH_PR_BASE_H / v.zoom;
  const rw = Math.max(1, Number(rect.width) || PH_PR_BASE_W);
  const rh = Math.max(1, Number(rect.height) || PH_PR_BASE_H);
  const scale = Math.min(rw / vw, rh / vh);
  const offX = (rw - vw * scale) / 2;
  const offY = (rh - vh * scale) / 2;
  return { rect, v, vw, vh, scale, offX, offY, svg: liveSvg };
}

function phProteusClientToWorld(svg, c, clientX, clientY) {
  const { rect, v, vw, vh, scale, offX, offY } = phProteusGetSvgMetrics(svg, c);
  const x = v.panX + (clientX - rect.left - offX) / Math.max(0.0001, scale);
  const y = v.panY + (clientY - rect.top - offY) / Math.max(0.0001, scale);
  return { x, y, vw, vh, rect, scale };
}

function phProteusApplyViewBox(c) {
  const v = phProteusEnsureView(c);
  const vw = PH_PR_BASE_W / v.zoom;
  const vh = PH_PR_BASE_H / v.zoom;
  const svg = document.getElementById('phProteusSvg');
  if (svg && typeof svg.setAttribute === 'function') {
    svg.setAttribute('viewBox', `${v.panX.toFixed(1)} ${v.panY.toFixed(1)} ${vw.toFixed(1)} ${vh.toFixed(1)}`);
  }
  const bg = document.getElementById('phPrInfiniteBg');
  const grid = document.getElementById('phPrInfiniteGrid');
  const bx = Math.floor((v.panX - vw) / 20) * 20;
  const by = Math.floor((v.panY - vh) / 20) * 20;
  const bw = Math.ceil(vw * 3);
  const bh = Math.ceil(vh * 3);
  [bg, grid].forEach(el => {
    if (el && typeof el.setAttribute === 'function') {
      el.setAttribute('x', bx);
      el.setAttribute('y', by);
      el.setAttribute('width', bw);
      el.setAttribute('height', bh);
    }
  });
  const badge = document.getElementById('phPrZoomBadge');
  if (badge) badge.textContent = `${Math.round(v.zoom * 100)}%`;
}

function phProteusZoomAt(factor, clientX, clientY) {
  const c = phProteusGetCircuit();
  const v = phProteusEnsureView(c);
  const svg = document.getElementById('phProteusSvg');
  const oldZoom = v.zoom;
  const newZoom = Math.max(0.35, Math.min(2.5, Math.round(oldZoom * factor * 100) / 100));
  if (Math.abs(newZoom - oldZoom) < 0.001) return;

  const hasCursor = typeof clientX === 'number' && typeof clientY === 'number' && svg && typeof svg.getBoundingClientRect === 'function';
  if (hasCursor) {
    const before = phProteusClientToWorld(svg, c, clientX, clientY);
    v.zoom = newZoom;
    const after = phProteusClientToWorld(svg, c, clientX, clientY);
    v.panX += (before.x - after.x);
    v.panY += (before.y - after.y);
  } else {
    const oldW = PH_PR_BASE_W / oldZoom;
    const oldH = PH_PR_BASE_H / oldZoom;
    const newW = PH_PR_BASE_W / newZoom;
    const newH = PH_PR_BASE_H / newZoom;
    v.panX += (oldW - newW) / 2;
    v.panY += (oldH - newH) / 2;
    v.zoom = newZoom;
  }
  phProteusApplyViewBox(c);
}

function phProteusResetZoom100() {
  const c = phProteusGetCircuit();
  const v = phProteusEnsureView(c);
  if (Math.abs(v.zoom - 1.0) > 0.001) {
    phProteusZoomAt(1.0 / v.zoom);
  } else {
    phProteusApplyViewBox(c);
  }
}

function phProteusFitView(circuit) {
  const c = circuit || phProteusGetCircuit();
  const v = phProteusEnsureView(c);
  if (!c.nodes || c.nodes.length === 0) {
    v.panX = 0; v.panY = 0; v.zoom = 1.0;
    phProteusApplyViewBox(c);
    return;
  }
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  c.nodes.forEach(n => {
    const m = PH_PROTEUS_MODELS[n.type] || { w: 120, h: 80 };
    if (n.x < minX) minX = n.x;
    if (n.y < minY) minY = n.y;
    if (n.x + m.w > maxX) maxX = n.x + m.w;
    if (n.y + m.h + 18 > maxY) maxY = n.y + m.h + 18;
  });
  const pad = 55;
  const contentW = Math.max(200, (maxX - minX) + pad * 2);
  const contentH = Math.max(150, (maxY - minY) + pad * 2);
  v.zoom = Math.max(0.4, Math.min(1.25, Math.min(PH_PR_BASE_W / contentW, PH_PR_BASE_H / contentH)));
  const vw = PH_PR_BASE_W / v.zoom;
  const vh = PH_PR_BASE_H / v.zoom;
  v.panX = (minX + maxX) / 2 - vw / 2;
  v.panY = (minY + maxY) / 2 - vh / 2;
  phProteusApplyViewBox(c);
}

function phProteusSetToolMode(mode) {
  phProteusToolMode = mode === 'pan' ? 'pan' : 'select';
  phProteusRefreshLive(true, true);
}

function phProteusToggleWireStyle(style) {
  phProteusWireStyle = style ? (style === 'ortho' ? 'ortho' : 'curve') : (phProteusWireStyle === 'ortho' ? 'curve' : 'ortho');
  try {
    if (typeof localStorage !== 'undefined') localStorage.setItem('ee_ph_proteus_wire_style', phProteusWireStyle);
  } catch (_) {}
  phProteusRefreshLive(true, true);
}

function phProteusToggleGridSnap(enabled) {
  phProteusSnapGrid = (typeof enabled === 'boolean') ? enabled : !phProteusSnapGrid;
  try {
    if (typeof localStorage !== 'undefined') localStorage.setItem('ee_ph_proteus_snap_grid', phProteusSnapGrid ? '1' : '0');
  } catch (_) {}
  const c = phProteusGetCircuit();
  phProteusRefreshLive(true, true);
  if (c && c.selectedPin && _phPrLastPointerWorld) {
    phProteusUpdatePreviewWireAt(c, _phPrLastPointerWorld, phProteusIsFreeMode(_phPrShiftDown));
  }
}

function phProteusSelectInRect(c, x1, y1, x2, y2, additive) {
  const rx1 = Math.min(x1, x2), ry1 = Math.min(y1, y2);
  const rx2 = Math.max(x1, x2), ry2 = Math.max(y1, y2);
  const hit = [];
  c.nodes.forEach(n => {
    const m = PH_PROTEUS_MODELS[n.type] || { w: 120, h: 80 };
    const nx1 = n.x, ny1 = n.y, nx2 = n.x + m.w, ny2 = n.y + m.h;
    if (nx1 <= rx2 && nx2 >= rx1 && ny1 <= ry2 && ny2 >= ry1) hit.push(n.id);
  });
  if (additive) {
    const merged = [...phProteusGetSelectedIds(c), ...hit];
    phProteusSetSelection(c, merged);
  } else {
    phProteusSetSelection(c, hit);
  }
  return phProteusGetSelectedIds(c);
}

function phProteusBindKeyboardOnce() {
  if (_phProteusKeyBound || typeof document === 'undefined') return;
  _phProteusKeyBound = true;
  document.addEventListener('keydown', (e) => {
    const protView = document.getElementById('proteusAppView');
    const inStandalone = (typeof blCurrentApp !== 'undefined' && blCurrentApp === 'proteus')
      && (!protView || !protView.classList || !protView.classList.contains('hidden'));
    const projView = document.getElementById('projectsAppView');
    const inLegacySim = (typeof blCurrentApp !== 'undefined' && blCurrentApp === 'projects')
      && typeof phSubTab !== 'undefined' && phSubTab === 'sim'
      && typeof phSimSubMode !== 'undefined' && phSimSubMode === 'proteus'
      && (!projView || !projView.classList || !projView.classList.contains('hidden'));
    if (typeof blCurrentApp !== 'undefined' && !inStandalone && !inLegacySim) return;
    if (!document.getElementById('phProteusSvg')) return;
    const propModal = document.getElementById('phPrPropModal');
    if (propModal && !propModal.classList.contains('hidden')) {
      if (e.key === 'Escape' && typeof phProteusClosePropModal === 'function') {
        e.preventDefault();
        phProteusClosePropModal();
      }
      return;
    }
    if (typeof document.querySelector === 'function' && document.querySelector('.fixed.inset-0:not(.hidden)')) return;
    const activeTag = (document.activeElement && document.activeElement.tagName || '').toUpperCase();
    const targetTag = (e.target && e.target.tagName || '').toUpperCase();
    if (['INPUT', 'TEXTAREA', 'SELECT'].includes(activeTag) || ['INPUT', 'TEXTAREA', 'SELECT'].includes(targetTag)) return;
    const c = phProteusGetCircuit();
    const sel = phProteusGetSelectedIds(c);
    const key = e.key;
    const low = key.toLowerCase();

    if (e.key === 'Shift') {
      _phPrShiftDown = true;
      if (c.selectedPin && _phPrLastPointerWorld) {
        phProteusUpdatePreviewWireAt(c, _phPrLastPointerWorld, phProteusIsFreeMode(true));
      }
      if (_phProteusDrag && _phProteusDrag.moved && _phProteusDrag.applyAt && _phProteusDrag.lastCurPt) {
        _phProteusDrag.applyAt(_phProteusDrag.lastCurPt, true);
      }
      return;
    }

    if (e.code === 'Space' || key === ' ') {
      if (activeTag === 'BUTTON' && document.activeElement && typeof document.activeElement.blur === 'function') {
        document.activeElement.blur();
      }
      if (!_phProteusSpaceDown) {
        _phProteusSpaceDown = true;
        const svg = document.getElementById('phProteusSvg');
        if (svg) svg.style.cursor = 'grab';
      }
      e.preventDefault();
      return;
    }
    if ((key === 'Delete' || key === 'Backspace') && (sel.length > 0 || c.selectedWireId)) {
      e.preventDefault();
      if (sel.length > 0) phProteusDeleteSelectedNodes();
      else if (c.selectedWireId) phProteusDeleteWire(null, c.selectedWireId);
    } else if (key === 'Escape') {
      if (_phProteusDrag || _phProteusWireDrag || _phProteusPan || _phProteusMarquee) {
        phProteusCancelActiveGesture();
        phProteusRefreshLive(true);
      } else if (c.selectedPin || c.selectedWireId || sel.length > 0) {
        if (c.selectedPin) {
          c.selectedWireId = null;
          phProteusSetSelection(c, []);
          phProteusCancelWireHold();
        } else {
          c.selectedWireId = null;
          phProteusSetSelection(c, []);
          phProteusRefreshLive(true);
        }
      }
    } else if ((e.ctrlKey || e.metaKey) && low === 'z' && !e.shiftKey) {
      if (c.undoStack && c.undoStack.length > 0) { e.preventDefault(); phProteusToolbarAction('undo'); }
    } else if ((e.ctrlKey || e.metaKey) && (low === 'y' || (low === 'z' && e.shiftKey))) {
      if (c.redoStack && c.redoStack.length > 0) { e.preventDefault(); phProteusToolbarAction('redo'); }
    } else if ((e.ctrlKey || e.metaKey) && low === 'a') {
      e.preventDefault();
      c.selectedWireId = null;
      phProteusSetSelection(c, c.nodes.map(n => n.id));
      phProteusRefreshLive(true);
    } else if ((e.ctrlKey || e.metaKey) && low === 'd' && sel.length > 0) {
      e.preventDefault();
      phProteusDuplicateSelected();
    } else if ((e.ctrlKey || e.metaKey) && low === 'c' && sel.length > 0) {
      e.preventDefault();
      phProteusCopySelected();
    } else if ((e.ctrlKey || e.metaKey) && low === 'v' && _phProteusClipboard) {
      e.preventDefault();
      phProteusPasteClipboard();
    } else if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(key) && sel.length > 0) {
      e.preventDefault();
      const freeNudge = phProteusIsFreeMode(e.shiftKey);
      const step = freeNudge ? 5 : PH_PR_GRID;
      const dx = key === 'ArrowLeft' ? -step : key === 'ArrowRight' ? step : 0;
      const dy = key === 'ArrowUp' ? -step : key === 'ArrowDown' ? step : 0;
      phProteusPushUndo(c);
      sel.forEach(id => {
        const nd = c.nodes.find(n => n.id === id);
        if (nd) {
          nd.x += dx; nd.y += dy;
          if (!freeNudge) phProteusSnapNodePos(nd, false);
        }
      });
      phProteusScheduleDraftSave(null, c);
      phProteusRefreshLive(true, true);
    } else if (key === '+' || key === '=') {
      e.preventDefault();
      phProteusZoomAt(1.15);
    } else if (key === '-') {
      e.preventDefault();
      phProteusZoomAt(1 / 1.15);
    } else if (key === '0') {
      e.preventDefault();
      phProteusFitView(c);
    } else if (!e.ctrlKey && !e.metaKey && low === 'v') {
      phProteusSetToolMode('select');
    } else if (!e.ctrlKey && !e.metaKey && low === 'h') {
      phProteusSetToolMode('pan');
    } else if (!e.ctrlKey && !e.metaKey && low === 'r') {
      phProteusToggleWireStyle();
    } else if (!e.ctrlKey && !e.metaKey && low === 'g') {
      phProteusToggleGridSnap();
    }
  });
  document.addEventListener('keyup', (e) => {
    if (e.key === 'Shift') {
      _phPrShiftDown = false;
      if (document.getElementById('phProteusSvg')) {
        const c = phProteusGetCircuit();
        if (c.selectedPin && _phPrLastPointerWorld) {
          phProteusUpdatePreviewWireAt(c, _phPrLastPointerWorld, phProteusIsFreeMode(false));
        }
        if (_phProteusDrag && _phProteusDrag.moved && _phProteusDrag.applyAt && _phProteusDrag.lastCurPt) {
          _phProteusDrag.applyAt(_phProteusDrag.lastCurPt, false);
        }
      }
      return;
    }
    if (e.code === 'Space' || e.key === ' ') {
      _phProteusSpaceDown = false;
      const svg = document.getElementById('phProteusSvg');
      if (svg) svg.style.cursor = phProteusToolMode === 'pan' ? 'grab' : 'crosshair';
    }
  });
  if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
    const clearWindowTouchPtr = (e) => {
      if (e && e.pointerType === 'touch') {
        _phPrPointers.delete(e.pointerId);
        if (_phPrPointers.size < 2) _phPrPinch = null;
      }
    };
    window.addEventListener('pointerup', clearWindowTouchPtr);
    window.addEventListener('pointercancel', clearWindowTouchPtr);
    window.addEventListener('beforeunload', phProteusFlushDraftSave);
    window.addEventListener('pagehide', phProteusFlushDraftSave);
    window.addEventListener('blur', () => {
      _phProteusSpaceDown = false;
      _phPrShiftDown = false;
      phProteusCancelActiveGesture();
      _phPrPointers.clear();
      _phPrPinch = null;
      const svg = document.getElementById('phProteusSvg');
      if (svg) svg.style.cursor = phProteusToolMode === 'pan' ? 'grab' : 'crosshair';
    });
  }
}
