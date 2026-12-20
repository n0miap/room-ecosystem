// =========================================================================
// MINI-PROTEUS: ITERATIVE NETLIST SOLVER & WIRING / UI ACTIONS
// =========================================================================

// Fast structural helpers replacing JSON.stringify/JSON.parse in hot solver passes
function phPrSnapshotNetState(netState) {
  const snap = {};
  for (const k in netState) {
    const s = netState[k];
    if (s) snap[k] = { state: s.state, volts: s.volts, logic: s.logic, mode: s.mode, raw: s.raw, eqR: s.eqR, railShort: s.railShort };
  }
  return snap;
}

function phPrNetStatesEqual(a, b) {
  const keysA = Object.keys(a);
  if (keysA.length !== Object.keys(b).length) return false;
  for (let i = 0; i < keysA.length; i++) {
    const k = keysA[i];
    const sa = a[k];
    const sb = b[k];
    if (!sb) return false;
    if (sa.state !== sb.state || sa.volts !== sb.volts || sa.logic !== sb.logic ||
        sa.mode !== sb.mode || sa.raw !== sb.raw || sa.eqR !== sb.eqR || sa.railShort !== sb.railShort) {
      return false;
    }
  }
  return true;
}

function phPrCloneStateFast(val) {
  if (val === null || typeof val !== 'object') return val;
  if (Array.isArray(val)) {
    const len = val.length;
    const out = new Array(len);
    for (let i = 0; i < len; i++) {
      const item = val[i];
      out[i] = (item !== null && typeof item === 'object') ? phPrCloneStateFast(item) : item;
    }
    return out;
  }
  if (ArrayBuffer.isView(val)) return val.slice();
  const out = {};
  for (const k in val) {
    if (Object.prototype.hasOwnProperty.call(val, k)) {
      const v = val[k];
      out[k] = (v !== null && typeof v === 'object') ? phPrCloneStateFast(v) : v;
    }
  }
  return out;
}

// ---------- Iterative Netlist Propagation Solver ----------
function phProteusSolveCircuit(circuit, clockPulse = false) {
  const keyOf = (nodeId, pinId) => `${nodeId}:${pinId}`;
  const parent = {};
  const find = (x) => {
    if (!parent[x]) parent[x] = x;
    return parent[x] === x ? x : (parent[x] = find(parent[x]));
  };
  const union = (a, b) => {
    const ra = find(a), rb = find(b);
    if (ra !== rb) parent[ra] = rb;
  };

  circuit.nodes.forEach(n => {
    const m = PH_PROTEUS_MODELS[n.type];
    if (!m) return;
    if (!n.state || typeof n.state !== 'object') n.state = m.initState();
    m.pins.forEach(p => find(keyOf(n.id, p.id)));
  });
  circuit.wires.forEach(w => {
    if (!w || !w.from || !w.to) return;
    union(keyOf(w.from.nodeId, w.from.pinId), keyOf(w.to.nodeId, w.to.pinId));
  });

  // Group pins by net root
  const nets = {};
  circuit.nodes.forEach(n => {
    const m = PH_PROTEUS_MODELS[n.type];
    if (!m) return;
    m.pins.forEach(p => {
      const k = keyOf(n.id, p.id);
      const r = find(k);
      if (!nets[r]) nets[r] = [];
      const nodeRk = n.type === 'PULL_UP'
        ? phPrClamp(Number(n.state?.rk ?? 4.7), 0.1, 1000)
        : n.type === 'PULL_DOWN'
          ? phPrClamp(Number(n.state?.rk ?? 10.0), 0.1, 1000)
          : 1;
      nets[r].push({
        nodeId: n.id,
        pinId: p.id,
        dir: p.dir,
        kind: m.kind,
        isAnalogOut: phPrPinIsAnalogOut(m),
        rail: m.rail || null,
        strength: m.strength || 'strong',
        conductance: m.strength === 'weak' ? (1 / Math.max(0.1, nodeRk)) : (m.conductance || 1)
      });
    });
  });

  // Detect external weak pull-up resistors attached to open-collector comparator OUT pins (LM311 / LM393)
  circuit.nodes.forEach(n => {
    if (n.type === 'LM311' || n.type === 'LM393') {
      const outNet = nets[find(keyOf(n.id, 'OUT'))] || [];
      n.state._extPullUp = outNet.some(mem => mem.dir === 'out' && mem.rail === 'pullup');
    }
  });

  // Seed netState from previously settled circuit.pinMeta so combinational gates never glitch on Pass 0
  const netState = {};
  const prevMeta = (circuit && circuit.pinMeta && typeof circuit.pinMeta === 'object') ? circuit.pinMeta : null;
  if (prevMeta) {
    Object.entries(nets).forEach(([root, members]) => {
      let seeded = null;
      for (const mem of members) {
        if (mem.dir === 'out') {
          const pm = prevMeta[keyOf(mem.nodeId, mem.pinId)];
          if (pm && pm.state) { seeded = { ...pm }; break; }
        }
      }
      if (!seeded) {
        for (const mem of members) {
          const pm = prevMeta[keyOf(mem.nodeId, mem.pinId)];
          if (pm && pm.state) { seeded = { ...pm }; break; }
        }
      }
      if (seeded) netState[root] = seeded;
    });
  }

  const STATEFUL_RECEIVER_TYPES = new Set(['74LS14', '74LS161', '74LS173', '74LS193', '74LS195', '74LS74', '74LS76', '74LS90', '74LS373', '74LS374', '74LS595', 'CD4017', 'CD4511', '6264', 'NE555', 'SCOPE_MINI']);
  const nodeNotes = {};
  const nodeWarns = {};
  const driverVals = {};

  const runPasses = (maxPasses, isHighPulse, settleOnly = false) => {
    for (let pass = 0; pass < maxPasses; pass++) {
      const prevSnapshot = phPrSnapshotNetState(netState);

      // 1. Evaluate every node from current net values
      circuit.nodes.forEach(n => {
        const m = PH_PROTEUS_MODELS[n.type];
        if (!m) return;
        const inMap = {};
        m.pins.forEach(p => {
          if (p.dir === 'in') {
            const r = find(keyOf(n.id, p.id));
            const ns = netState[r];
            if (ns !== undefined) {
              if (ns.state === 'Z' || ns.state === 'ERR') {
                inMap[p.id] = ns.state;
              } else {
                inMap[p.id] = phPrPinExpectsAnalog(m, p) ? ns.volts : ns.logic;
              }
            }
          }
        });
        // Only pulse CLOCK_GEN / WAVE_GEN on pass 0, NE555 if TRIG & THRES unwired (astable), OR sequential ICs whose CLK pin is unwired
        const hasClkPin = m.pins.some(p => p.id === 'CLK');
        const clkPinWired = hasClkPin && (nets[find(keyOf(n.id, 'CLK'))]?.length || 0) > 1;
        const c193Unwired = n.type === '74LS193'
          && (nets[find(keyOf(n.id, 'UP'))]?.length || 0) <= 1
          && (nets[find(keyOf(n.id, 'DN'))]?.length || 0) <= 1;
        const ne555Astable = n.type === 'NE555'
          && (nets[find(keyOf(n.id, 'TRIG'))]?.length || 0) <= 1
          && (nets[find(keyOf(n.id, 'THRES'))]?.length || 0) <= 1;
        const nodeDoClk = !settleOnly && isHighPulse && pass === 0 && (n.type === 'CLOCK_GEN' || n.type === 'WAVE_GEN' || ne555Astable || c193Unwired || (hasClkPin && !clkPinWired));
        // During combinational settleOnly passes, evaluate stateful receivers on a cloned state so Pass-0 defaults never wipe registers/SRAM or trigger phantom edges
        const evalState = (settleOnly && STATEFUL_RECEIVER_TYPES.has(n.type))
          ? phPrCloneStateFast(n.state)
          : n.state;
        const res = m.eval(inMap, evalState, nodeDoClk);
        nodeNotes[n.id] = res.note || '';
        nodeWarns[n.id] = res.warn || '';
        Object.entries(res.outputs || {}).forEach(([pid, val]) => {
          driverVals[keyOf(n.id, pid)] = val;
        });
      });

      // 2. Resolve each net from its driving pins (unified voltage + strength + digital semantics)
      Object.entries(nets).forEach(([root, members]) => {
        const strongDrivers = [];
        const weakDrivers = [];
        members.forEach(mem => {
          if (mem.dir === 'out') {
            const v = driverVals[keyOf(mem.nodeId, mem.pinId)];
            if (v !== undefined && v !== 'Z') {
              const volts = mem.isAnalogOut ? phPrVolt(v, 0) : (phPrBit(v, 0) ? 5.0 : 0.0);
              const drv = {
                v,
                volts,
                isAnalogOut: mem.isAnalogOut,
                rail: mem.rail,
                strength: mem.strength || 'strong',
                conductance: mem.conductance || 1
              };
              if (drv.strength === 'weak') weakDrivers.push(drv);
              else strongDrivers.push(drv);
            }
          }
        });

        if (strongDrivers.length === 0 && weakDrivers.length === 0) {
          netState[root] = { state: 'Z', raw: 'Z', mode: 'z' };
        } else if (strongDrivers.length > 0) {
          // Strong drivers dominate weak pull-up/pull-down resistors without contention
          const allVolts = strongDrivers.map(d => d.volts);
          const spread = strongDrivers.length > 1 ? (Math.max(...allVolts) - Math.min(...allVolts)) : 0;
          if (spread > 0.5) {
            const railShort = strongDrivers.some(d => !!d.rail);
            netState[root] = { state: 'ERR', raw: 'ERR', mode: 'err', railShort };
          } else {
            const avgV = allVolts.reduce((a, b) => a + b, 0) / allVolts.length;
            const logic = avgV >= 2.4 ? 1 : 0;
            const hasVcc12 = strongDrivers.some(d => d.rail === 'vcc12');
            const hasVee12 = strongDrivers.some(d => d.rail === 'vee12');
            const hasVcc = strongDrivers.some(d => d.rail === 'vcc');
            const hasGnd = strongDrivers.some(d => d.rail === 'gnd');
            const hasNonRailAnalog = strongDrivers.some(d => d.isAnalogOut && !d.rail);
            const mode = hasVcc12 ? 'vcc12' : hasVee12 ? 'vee12' : hasVcc ? 'vcc' : hasGnd ? 'gnd' : hasNonRailAnalog ? 'analog' : 'digital';
            const raw = mode === 'digital' ? logic : avgV;
            netState[root] = { state: 'OK', volts: avgV, logic, mode, raw };
          }
        } else {
          // Only weak pull-up / pull-down drivers active: resolve via conductance-weighted divider
          const totalG = weakDrivers.reduce((acc, d) => acc + d.conductance, 0);
          const weightedV = weakDrivers.reduce((acc, d) => acc + d.volts * d.conductance, 0) / Math.max(0.0001, totalG);
          const logic = weightedV >= 2.4 ? 1 : 0;
          const allPu = weakDrivers.every(d => d.rail === 'pullup');
          const allPd = weakDrivers.every(d => d.rail === 'pulldown');
          const mode = allPu ? 'pullup' : allPd ? 'pulldown' : 'analog';
          const eqR = 1 / Math.max(0.0001, totalG);
          netState[root] = { state: 'OK', volts: weightedV, logic, mode, raw: weightedV, eqR };
        }
      });

      if (!(isHighPulse && pass === 0) && phPrNetStatesEqual(netState, prevSnapshot)) break;
    }
  };

  // Always settle combinational logic first without mutating flip-flop/SRAM state
  runPasses(6, false, true);

  if (clockPulse) {
    // Commit idle state before rising edge, then propagate clock pulse, then falling edge
    runPasses(4, false, false);
    runPasses(8, true, false);
    // Return CLOCK_GEN back to 0 (falling edge) so prevClk resets cleanly for next rising edge
    circuit.nodes.forEach(n => { if (n.type === 'CLOCK_GEN') n.state.val = 0; });
    runPasses(4, false, false);
    // Record settled Mini-Scope samples after propagation completes
    circuit.nodes.forEach(n => {
      if (n.type === 'SCOPE_MINI') {
        const ns = netState[find(keyOf(n.id, 'VIN'))];
        if (ns && ns.state === 'OK') {
          if (!Array.isArray(n.state.samples)) n.state.samples = [];
          const num = ns.volts;
          n.state.samples.push(num);
          if (n.state.samples.length > 40) n.state.samples.shift();
          n.state.last = num;
          n.state.hiZ = false;
          n.state.err = false;
          nodeNotes[n.id] = `${num >= 0 ? '+' : ''}${num.toFixed(2)}V (${n.state.samples.length}/40)`;
        }
      }
    });
  } else {
    runPasses(8, false, false);
  }

  const warnings = [];
  circuit.nodes.forEach(n => {
    if (nodeWarns[n.id]) warnings.push(`${n.type} (${n.id}): ${nodeWarns[n.id]}`);
  });

  // Map root net values, metadata & net roots back to every pin key & collect contention warnings
  const flatPins = {};
  const flatMeta = {};
  const flatRoots = {};
  let hasContention = false;
  let hasRailShort = false;
  Object.entries(nets).forEach(([root, members]) => {
    const ns = netState[root] || { state: 'Z', raw: 'Z', mode: 'z' };
    if (ns.state === 'ERR') {
      hasContention = true;
      if (ns.railShort) hasRailShort = true;
    }
    members.forEach(mem => {
      const k = keyOf(mem.nodeId, mem.pinId);
      flatPins[k] = ns.raw;
      flatMeta[k] = ns;
      flatRoots[k] = root;
    });
  });
  if (hasRailShort) {
    warnings.unshift('NGUY HIỂM NGẮN MẠCH NGUỒN (+5V / ±12V ↔ GND / SHORT CIRCUIT): Đường nguồn mạnh đang chập trực tiếp với mức áp ngược trên cùng một dây!');
  } else if (hasContention) {
    warnings.unshift('NGUY HIỂM XUNG ĐỘT BUS (SHORT CIRCUIT): Có ≥ 2 ngõ ra đang lái mức ngược nhau trên cùng một dây!');
  }

  circuit.pinValues = flatPins;
  circuit.pinMeta = flatMeta;
  circuit.pinRoots = flatRoots;
  circuit.nodeNotes = nodeNotes;
  circuit.warnings = warnings;
  return circuit;
}

function phProteusPinCoords(node, pinId) {
  if (node && node.type === 'JUNCTION') return { x: node.x + 8, y: node.y + 8 };
  const m = PH_PROTEUS_MODELS[node.type];
  if (!m) return { x: node.x, y: node.y };
  const targetPin = m.pins.find(x => x.id === pinId);
  const side = targetPin ? targetPin.side : 'L';
  const sidePins = m.pins.filter(p => p.side === side);
  const idx = sidePins.findIndex(p => p.id === pinId);
  const x = side === 'R' ? (node.x + m.w) : node.x;
  const y = idx < 0 ? (node.y + PH_PR_PIN_TOP) : (node.y + PH_PR_PIN_TOP + idx * PH_PR_GRID);
  return { x, y };
}

function phProteusWireColor(val, meta) {
  if (val === 'ERR' || meta?.state === 'ERR') return '#ef4444';
  if (val === 'Z' || val === undefined || meta?.state === 'Z') return '#f59e0b';
  if (meta?.mode === 'vcc12') return '#fb923c';
  if (meta?.mode === 'vee12') return '#c084fc';
  if (meta?.mode === 'vcc') return '#fb7185';
  if (meta?.mode === 'gnd') return '#64748b';
  if (meta?.mode === 'pullup') return '#34d399';
  if (meta?.mode === 'pulldown') return '#94a3b8';
  if (meta?.mode === 'analog') {
    const num = typeof meta.volts === 'number' ? meta.volts : phPrVolt(val, 0);
    if (Math.abs(num) >= 11.8) return '#ef4444';
    return num >= 0 ? '#38bdf8' : '#a855f7';
  }
  if (val === 1) return '#10b981';
  if (val === 0) return '#64748b';
  if (typeof val === 'number') {
    if (Math.abs(val) >= 11.8) return '#ef4444';
    return val >= 0 ? '#38bdf8' : '#a855f7';
  }
  return '#64748b';
}

function phProteusFormatVal(val, meta) {
  if (val === 'ERR' || meta?.state === 'ERR') return 'ERR! (Ngắn mạch)';
  if (val === 'Z' || val === undefined || meta?.state === 'Z') return 'Hi-Z';
  if (meta?.mode === 'vcc12') return '+12.0V (Rail+)';
  if (meta?.mode === 'vee12') return '-12.0V (Rail-)';
  if (meta?.mode === 'vcc') return '+5.0V (VCC)';
  if (meta?.mode === 'gnd') return '0.0V (GND)';
  if (meta?.mode === 'pullup') {
    const r = Number.isFinite(meta.eqR) ? meta.eqR : 4.7;
    return `+5.0V (Pull-up ${phPrFmtRk(r)}kΩ)`;
  }
  if (meta?.mode === 'pulldown') {
    const r = Number.isFinite(meta.eqR) ? meta.eqR : 10.0;
    return `0.0V (Pull-down ${phPrFmtRk(r)}kΩ)`;
  }
  if (meta?.mode === 'analog') {
    const num = typeof meta.volts === 'number' ? meta.volts : phPrVolt(val, 0);
    return `${num >= 0 ? '+' : ''}${num.toFixed(2)}V`;
  }
  if (val === 1) return '1 (+5V)';
  if (val === 0) return '0 (0V)';
  if (typeof val === 'number') return `${val >= 0 ? '+' : ''}${val.toFixed(1)}V`;
  return String(val);
}

// ---------- Proteus UI Actions ----------
function phProteusLoadPreset(key) {
  phProteusStopAutoClock();
  _phPrWireTrail = [];
  _phPrWireUndoPushed = false;
  const pid = phProteusActiveId();
  const prev = phProteusGetCircuit(pid);
  const next = phProteusClonePreset(key);
  next.undoStack = Array.isArray(prev.undoStack) ? prev.undoStack.slice(-19) : [];
  next.undoStack.push(JSON.stringify({ nodes: prev.nodes, wires: prev.wires, presetKey: prev.presetKey }));
  phProteusCircuits[pid] = next;
  phProteusClearDraft(pid);
  phProteusRefreshSandbox();
}

function phProteusAppendPreset(key) {
  const pre = PH_PROTEUS_PRESETS[key];
  if (!pre) return;
  const c = phProteusGetCircuit();
  if (_phPrWireTrail.length > 0 || c.selectedPin) phProteusCancelWireHold();
  phProteusPushUndo(c);
  const stamp = Date.now().toString(36).slice(-4) + c.nodes.length;
  let existMaxX = 0;
  let existMinY = 40;
  if (c.nodes.length > 0) {
    existMaxX = -Infinity;
    existMinY = Infinity;
    c.nodes.forEach(n => {
      const m = PH_PROTEUS_MODELS[n.type] || { w: 120, h: 80 };
      if (n.x + m.w > existMaxX) existMaxX = n.x + m.w;
      if (n.y < existMinY) existMinY = n.y;
    });
  }
  let preMinX = Infinity;
  let preMinY = Infinity;
  pre.nodes.forEach(n => {
    if (n.x < preMinX) preMinX = n.x;
    if (n.y < preMinY) preMinY = n.y;
  });
  const baseX = c.nodes.length ? Math.round((existMaxX + 80) / PH_PR_GRID) * PH_PR_GRID : Math.round(preMinX / PH_PR_GRID) * PH_PR_GRID;
  const baseY = c.nodes.length ? Math.round(existMinY / PH_PR_GRID) * PH_PR_GRID : Math.round(preMinY / PH_PR_GRID) * PH_PR_GRID;
  const idMap = {};
  const newIds = [];
  pre.nodes.forEach((n) => {
    const newId = phProteusNextId(`${n.id}_`);
    idMap[n.id] = newId;
    newIds.push(newId);
    const cloned = {
      id: newId,
      type: n.type,
      x: baseX + (n.x - preMinX),
      y: baseY + (n.y - preMinY),
      state: JSON.parse(JSON.stringify(n.state || {}))
    };
    c.nodes.push(phProteusSnapNodePos(cloned, false));
  });
  pre.wires.forEach((w) => {
    c.wires.push({
      id: phProteusNextId('w_'),
      from: { nodeId: idMap[w.from.nodeId] || w.from.nodeId, pinId: w.from.pinId },
      to: { nodeId: idMap[w.to.nodeId] || w.to.nodeId, pinId: w.to.pinId }
    });
  });
  phProteusSetSelection(c, newIds);
  c.selectedWireId = null;
  c.selectedPin = null;
  c.presetKey = 'custom';
  phProteusFitView(c);
  phProteusScheduleDraftSave(null, c);
  phProteusRefreshSandbox();
}

function phProteusAddNode(type, silent) {
  const pid = phProteusActiveId();
  const c = phProteusGetCircuit(pid);
  const m = PH_PROTEUS_MODELS[type];
  if (!m) return;
  if (_phPrWireTrail.length > 0 || c.selectedPin) phProteusCancelWireHold();
  phProteusPushUndo(c);
  const id = phProteusNextId('u');
  const v = phProteusEnsureView(c);
  const vw = PH_PR_BASE_W / v.zoom;
  const vh = PH_PR_BASE_H / v.zoom;
  const pad = 40;
  const spanX = Math.max(20, Math.min(240, vw - m.w - pad * 2));
  const spanY = Math.max(20, Math.min(160, vh - m.h - pad * 2));
  const minX = v.panX + pad;
  const maxX = v.panX + Math.max(pad, vw - m.w - pad);
  const minY = v.panY + pad;
  const maxY = v.panY + Math.max(pad, vh - m.h - pad);
  const baseX = v.panX + Math.max(pad, vw * 0.22);
  const baseY = v.panY + Math.max(pad, vh * 0.22);
  let x = Math.round(Math.max(minX, Math.min(maxX, baseX + ((c.nodes.length * 40) % spanX))) / PH_PR_GRID) * PH_PR_GRID;
  let y = Math.round(Math.max(minY, Math.min(maxY, baseY + ((c.nodes.length * 40) % spanY))) / PH_PR_GRID) * PH_PR_GRID;
  for (let tries = 0; tries < 12; tries++) {
    const collides = c.nodes.some(nd => Math.abs(nd.x - x) < 20 && Math.abs(nd.y - y) < 20);
    if (!collides) break;
    x = Math.round((minX + ((x - minX + 40) % Math.max(40, maxX - minX + 20))) / PH_PR_GRID) * PH_PR_GRID;
    y = Math.round((minY + ((y - minY + 40) % Math.max(40, maxY - minY + 20))) / PH_PR_GRID) * PH_PR_GRID;
  }
  const newNode = phProteusSnapNodePos({ id, type, x, y, state: m.initState() }, false);
  c.nodes.push(newNode);
  c.selectedWireId = null;
  phProteusSetSelection(c, [id]);
  c.presetKey = 'custom';
  phProteusScheduleDraftSave(pid, c);
  if (!silent) phProteusRefreshLive(false);
}

function phProteusDeleteNodeById(ev, nodeId) {
  if (ev && typeof ev.stopPropagation === 'function') ev.stopPropagation();
  const c = phProteusGetCircuit();
  if (!nodeId || !c.nodes.some(n => n.id === nodeId)) return;
  if (_phPrWireTrail.length > 0 || c.selectedPin) phProteusCancelWireHold();
  phProteusPushUndo(c);
  const candIds = new Set();
  c.nodes = c.nodes.filter(n => n.id !== nodeId);
  c.wires = c.wires.filter(w => {
    const rm = w.from.nodeId === nodeId || w.to.nodeId === nodeId;
    if (rm) { candIds.add(w.from.nodeId); candIds.add(w.to.nodeId); }
    return !rm;
  });
  phProteusPruneOrphanJunctions(c, candIds);
  if (c.selectedWireId && !c.wires.some(w => w.id === c.selectedWireId)) c.selectedWireId = null;
  phProteusSetSelection(c, phProteusGetSelectedIds(c).filter(id => id !== nodeId));
  if (c.selectedPin && c.selectedPin.nodeId === nodeId) c.selectedPin = null;
  c.presetKey = 'custom';
  phProteusScheduleDraftSave(null, c);
  phProteusRefreshLive(false);
}

function phProteusDeleteSelectedNodes() {
  const c = phProteusGetCircuit();
  const sel = phProteusGetSelectedIds(c);
  if (!sel.length) return;
  if (_phPrWireTrail.length > 0 || c.selectedPin) phProteusCancelWireHold();
  const delSet = new Set(sel);
  phProteusPushUndo(c);
  const candIds = new Set();
  c.nodes = c.nodes.filter(n => !delSet.has(n.id));
  c.wires = c.wires.filter(w => {
    const rm = delSet.has(w.from.nodeId) || delSet.has(w.to.nodeId);
    if (rm) { candIds.add(w.from.nodeId); candIds.add(w.to.nodeId); }
    return !rm;
  });
  phProteusPruneOrphanJunctions(c, candIds);
  if (c.selectedWireId && !c.wires.some(w => w.id === c.selectedWireId)) c.selectedWireId = null;
  if (c.selectedPin && delSet.has(c.selectedPin.nodeId)) c.selectedPin = null;
  phProteusSetSelection(c, []);
  c.presetKey = 'custom';
  phProteusScheduleDraftSave(null, c);
  phProteusRefreshLive(false);
}

function phProteusCloneGroupData(c, ids) {
  const idSet = new Set(ids);
  const nodes = c.nodes.filter(n => idSet.has(n.id)).map(n => JSON.parse(JSON.stringify(n)));
  const wires = c.wires.filter(w => idSet.has(w.from.nodeId) && idSet.has(w.to.nodeId)).map(w => JSON.parse(JSON.stringify(w)));
  return { nodes, wires };
}

function phProteusInsertBlock(c, block, offsetX = 40, offsetY = 40) {
  if (!block || !block.nodes || !block.nodes.length) return [];
  phProteusPushUndo(c);
  const idMap = {};
  const newIds = [];
  block.nodes.forEach((n) => {
    const m = PH_PROTEUS_MODELS[n.type];
    if (!m) return;
    const newId = phProteusNextId('u_');
    idMap[n.id] = newId;
    newIds.push(newId);
    const cloned = {
      id: newId,
      type: n.type,
      x: (Number.isFinite(n.x) ? n.x : 40) + offsetX,
      y: (Number.isFinite(n.y) ? n.y : 40) + offsetY,
      state: JSON.parse(JSON.stringify(n.state || m.initState()))
    };
    c.nodes.push(phProteusSnapNodePos(cloned, false));
  });
  (block.wires || []).forEach((w) => {
    if (w && w.from && w.to && idMap[w.from.nodeId] && idMap[w.to.nodeId]) {
      c.wires.push({
        id: phProteusNextId('w_'),
        from: { nodeId: idMap[w.from.nodeId], pinId: w.from.pinId },
        to: { nodeId: idMap[w.to.nodeId], pinId: w.to.pinId }
      });
    }
  });
  phProteusSetSelection(c, newIds);
  c.presetKey = 'custom';
  return newIds;
}

function phProteusCopySelected() {
  const c = phProteusGetCircuit();
  const sel = phProteusGetSelectedIds(c);
  if (!sel.length) return;
  _phProteusClipboard = phProteusCloneGroupData(c, sel);
}

function phProteusPasteClipboard() {
  if (!_phProteusClipboard || !_phProteusClipboard.nodes.length) return;
  const c = phProteusGetCircuit();
  c.selectedWireId = null;
  phProteusInsertBlock(c, _phProteusClipboard, 30, 30);
  phProteusScheduleDraftSave(null, c);
  phProteusRefreshLive(false);
}

function phProteusDuplicateSelected() {
  const c = phProteusGetCircuit();
  const sel = phProteusGetSelectedIds(c);
  if (!sel.length) return;
  const block = phProteusCloneGroupData(c, sel);
  c.selectedWireId = null;
  phProteusInsertBlock(c, block, 30, 30);
  phProteusScheduleDraftSave(null, c);
  phProteusRefreshLive(false);
}

function phProteusPruneOrphanJunctions(c, candidateIds) {
  if (!c || !candidateIds || candidateIds.size === 0) return false;
  const liveIds = new Set();
  (c.wires || []).forEach(w => {
    if (w && w.from && w.to) {
      liveIds.add(w.from.nodeId);
      liveIds.add(w.to.nodeId);
    }
  });
  const pruned = new Set();
  c.nodes = (c.nodes || []).filter(n => {
    if (n.type === 'JUNCTION' && candidateIds.has(n.id) && !liveIds.has(n.id)) {
      pruned.add(n.id);
      return false;
    }
    return true;
  });
  if (pruned.size > 0) {
    const curSel = phProteusGetSelectedIds(c).filter(id => !pruned.has(id));
    phProteusSetSelection(c, curSel);
    if (c.selectedPin && pruned.has(c.selectedPin.nodeId)) {
      c.selectedPin = null;
      _phPrWireTrail = [];
      _phPrWireUndoPushed = false;
    }
    return true;
  }
  return false;
}

function phProteusSnapWireTarget(c, rawPt, freeMode) {
  const srcNode = (c && c.selectedPin) ? c.nodes.find(n => n.id === c.selectedPin.nodeId) : null;
  if (!srcNode || !rawPt) return { x: Math.round(rawPt?.x || 0), y: Math.round(rawPt?.y || 0), free: !!freeMode };
  const p1 = phProteusPinCoords(srcNode, c.selectedPin.pinId);
  if (freeMode) return { x: Math.round(rawPt.x), y: Math.round(rawPt.y), free: true };
  const gx = Math.round(rawPt.x / PH_PR_GRID) * PH_PR_GRID;
  const gy = Math.round(rawPt.y / PH_PR_GRID) * PH_PR_GRID;
  if (Math.abs(rawPt.x - p1.x) >= Math.abs(rawPt.y - p1.y)) {
    return { x: gx, y: p1.y, free: false };
  }
  return { x: p1.x, y: gy, free: false };
}

function phProteusUpdatePreviewWireAt(c, pt, freeMode) {
  if (typeof document === 'undefined' || !c) return;
  const prevWire = document.getElementById('phPrPreviewWire');
  if (!prevWire) return;
  if (!c.selectedPin || !pt) {
    prevWire.setAttribute('visibility', 'hidden');
    return;
  }
  const srcNode = c.nodes.find(n => n.id === c.selectedPin.nodeId);
  if (!srcNode) {
    prevWire.setAttribute('visibility', 'hidden');
    return;
  }
  const isFree = (typeof freeMode === 'boolean') ? freeMode : phProteusIsFreeMode(_phPrShiftDown);
  const p1 = phProteusPinCoords(srcNode, c.selectedPin.pinId);
  const target = phProteusSnapWireTarget(c, pt, isFree);
  if (phProteusWireStyle === 'ortho') {
    if (!target.free || Math.abs(target.x - p1.x) < 0.5 || Math.abs(target.y - p1.y) < 0.5) {
      prevWire.setAttribute('d', `M ${p1.x} ${p1.y} L ${target.x} ${target.y}`);
    } else {
      prevWire.setAttribute('d', phProteusRoundedOrthoPath([[p1.x, p1.y], [target.x, p1.y], [target.x, target.y]], 5));
    }
  } else {
    const mx = Math.round((p1.x + target.x) / 2);
    prevWire.setAttribute('d', `M ${p1.x} ${p1.y} C ${mx} ${p1.y}, ${mx} ${target.y}, ${target.x.toFixed(1)} ${target.y.toFixed(1)}`);
  }
  prevWire.setAttribute('visibility', 'visible');
}

function phProteusCancelWireHold() {
  const c = phProteusGetCircuit();
  if (!c.selectedPin && _phPrWireTrail.length === 0) return;
  let removedAny = false;
  if (_phPrWireTrail.length > 0) {
    const candJunctions = new Set();
    const trailWires = new Set();
    _phPrWireTrail.forEach(step => {
      if (step.wireId) trailWires.add(step.wireId);
      if (step.junctionId) candJunctions.add(step.junctionId);
    });
    const beforeW = c.wires.length;
    c.wires = c.wires.filter(w => !trailWires.has(w.id));
    if (c.wires.length !== beforeW) removedAny = true;
    if (phProteusPruneOrphanJunctions(c, candJunctions)) removedAny = true;
    if (_phPrWireUndoPushed && Array.isArray(c.undoStack) && c.undoStack.length > 0) {
      c.undoStack.pop();
    }
  }
  _phPrWireTrail = [];
  _phPrWireUndoPushed = false;
  c.selectedPin = null;
  if (removedAny) phProteusScheduleDraftSave(null, c);
  phProteusRefreshLive(!removedAny);
}

function phProteusStepBackWireHold(ev) {
  const c = phProteusGetCircuit();
  if (!c.selectedPin) return false;
  if (_phPrWireTrail.length > 0) {
    const last = _phPrWireTrail.pop();
    c.wires = c.wires.filter(w => w.id !== last.wireId);
    c.selectedPin = last.prevPin ? { ...last.prevPin } : null;
    if (last.junctionId) phProteusPruneOrphanJunctions(c, new Set([last.junctionId]));
    if (_phPrWireTrail.length === 0 && _phPrWireUndoPushed) {
      if (Array.isArray(c.undoStack) && c.undoStack.length > 0) c.undoStack.pop();
      _phPrWireUndoPushed = false;
    }
    phProteusScheduleDraftSave(null, c);
    phProteusRefreshLive(false);
    if (c.selectedPin && ev && typeof ev.clientX === 'number' && typeof ev.clientY === 'number') {
      const svg = phProteusGetLiveSvg(null);
      if (svg) phProteusUpdatePreviewWireAt(c, phProteusClientToWorld(svg, c, ev.clientX, ev.clientY), phProteusIsFreeMode(ev.shiftKey));
    }
    return true;
  }
  phProteusCancelWireHold();
  return true;
}

function phProteusAddBendPoint(wx, wy, freeMode) {
  const c = phProteusGetCircuit();
  if (!c.selectedPin) return null;
  const srcNode = c.nodes.find(n => n.id === c.selectedPin.nodeId);
  if (!srcNode) {
    _phPrWireTrail = [];
    _phPrWireUndoPushed = false;
    c.selectedPin = null;
    phProteusRefreshLive(true);
    return null;
  }
  const isFree = (typeof freeMode === 'boolean') ? freeMode : phProteusIsFreeMode(false);
  const p1 = phProteusPinCoords(srcNode, c.selectedPin.pinId);
  const target = phProteusSnapWireTarget(c, { x: wx, y: wy }, isFree);
  const cx = target.x;
  const cy = target.y;
  if (Math.hypot(cx - p1.x, cy - p1.y) < 4) return null;
  // If user clicks right on top of an existing JUNCTION dot, plug into it and finish wire!
  const existingJ = c.nodes.find(n => n.type === 'JUNCTION' && Math.hypot((n.x + 8) - cx, (n.y + 8) - cy) <= 12);
  if (existingJ && existingJ.id !== c.selectedPin.nodeId) {
    phProteusPinClick(null, existingJ.id, 'J');
    return existingJ;
  }
  if (!_phPrWireUndoPushed) {
    phProteusPushUndo(c);
    _phPrWireUndoPushed = true;
  }
  const prevPin = { nodeId: c.selectedPin.nodeId, pinId: c.selectedPin.pinId };
  const jNode = { id: phProteusNextId('j_'), type: 'JUNCTION', x: cx - 8, y: cy - 8, state: {} };
  const wireId = phProteusNextId('w_');
  c.nodes.push(jNode);
  c.wires.push({
    id: wireId,
    from: { ...prevPin },
    to: { nodeId: jNode.id, pinId: 'J' }
  });
  _phPrWireTrail.push({ prevPin, junctionId: jNode.id, wireId });
  c.selectedPin = { nodeId: jNode.id, pinId: 'J' };
  c.selectedWireId = null;
  _phPrLastBendTs = Date.now();
  c.presetKey = 'custom';
  phProteusScheduleDraftSave(null, c);
  phProteusRefreshLive(false);
  phProteusUpdatePreviewWireAt(c, { x: cx, y: cy }, isFree);
  return jNode;
}

function phProteusProjectPointOnWire(c, w, wIdx, rawPt, freeMode) {
  if (!c || !w || !rawPt) return null;
  const n1 = c.nodes.find(n => n.id === w.from.nodeId);
  const n2 = c.nodes.find(n => n.id === w.to.nodeId);
  if (!n1 || !n2) return null;
  const p1 = phProteusPinCoords(n1, w.from.pinId);
  const p2 = phProteusPinCoords(n2, w.to.pinId);
  let rawPts;
  if (phProteusWireStyle === 'ortho') {
    rawPts = phProteusWirePoints(n1, w.from.pinId, n2, w.to.pinId, wIdx) || [[p1.x, p1.y], [p2.x, p2.y]];
  } else if (n1.type === 'JUNCTION' && n2.type === 'JUNCTION') {
    rawPts = [[p1.x, p1.y], [p2.x, p2.y]];
  } else {
    const mx = Math.round((p1.x + p2.x) / 2);
    rawPts = [];
    const steps = 16;
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const mt = 1 - t;
      const bx = mt * mt * mt * p1.x + 3 * mt * mt * t * mx + 3 * mt * t * t * mx + t * t * t * p2.x;
      const by = mt * mt * mt * p1.y + 3 * mt * mt * t * p1.y + 3 * mt * t * t * p2.y + t * t * t * p2.y;
      rawPts.push([bx, by]);
    }
  }
  const pts = [];
  rawPts.forEach(pt => {
    const prev = pts[pts.length - 1];
    if (!prev || Math.hypot(pt[0] - prev[0], pt[1] - prev[1]) > 0.5) pts.push([pt[0], pt[1]]);
  });
  if (pts.length < 2) return null;

  let bestDist = Infinity, bestX = pts[0][0], bestY = pts[0][1], bestSegIdx = 0;
  for (let i = 0; i < pts.length - 1; i++) {
    const ax = pts[i][0], ay = pts[i][1], bx = pts[i + 1][0], by = pts[i + 1][1];
    const dx = bx - ax, dy = by - ay;
    const len2 = dx * dx + dy * dy;
    const t = len2 > 0.01 ? Math.max(0, Math.min(1, ((rawPt.x - ax) * dx + (rawPt.y - ay) * dy) / len2)) : 0;
    const px = ax + dx * t, py = ay + dy * t;
    const d = Math.hypot(rawPt.x - px, rawPt.y - py);
    if (d < bestDist) {
      bestDist = d;
      bestX = px;
      bestY = py;
      bestSegIdx = i;
    }
  }
  const segA = pts[bestSegIdx];
  const segB = pts[bestSegIdx + 1];
  const isHorizontal = phProteusWireStyle === 'ortho' && Math.abs(segA[1] - segB[1]) < 1 && Math.abs(segA[0] - segB[0]) >= 1;
  const isVertical = phProteusWireStyle === 'ortho' && Math.abs(segA[0] - segB[0]) < 1 && Math.abs(segA[1] - segB[1]) >= 1;
  let sx, sy;
  if (freeMode) {
    sx = Math.round(bestX);
    sy = Math.round(bestY);
  } else if (isHorizontal) {
    const lo = Math.min(segA[0], segB[0]), hi = Math.max(segA[0], segB[0]);
    sx = Math.round(bestX / PH_PR_GRID) * PH_PR_GRID;
    if (hi - lo >= PH_PR_GRID) sx = Math.max(Math.ceil(lo / PH_PR_GRID) * PH_PR_GRID, Math.min(Math.floor(hi / PH_PR_GRID) * PH_PR_GRID, sx));
    sy = Math.round(segA[1]);
  } else if (isVertical) {
    const lo = Math.min(segA[1], segB[1]), hi = Math.max(segA[1], segB[1]);
    sx = Math.round(segA[0]);
    sy = Math.round(bestY / PH_PR_GRID) * PH_PR_GRID;
    if (hi - lo >= PH_PR_GRID) sy = Math.max(Math.ceil(lo / PH_PR_GRID) * PH_PR_GRID, Math.min(Math.floor(hi / PH_PR_GRID) * PH_PR_GRID, sy));
  } else {
    sx = Math.round(bestX / PH_PR_GRID) * PH_PR_GRID;
    sy = Math.round(bestY / PH_PR_GRID) * PH_PR_GRID;
  }
  return { x: sx, y: sy, rawX: bestX, rawY: bestY, dist: bestDist, segIndex: bestSegIdx, segA, segB, isHorizontal, isVertical, pts };
}

function phProteusTapWireAtEvent(ev, wireId) {
  const c = phProteusGetCircuit();
  if (!c.selectedPin) return null;
  const wIdx = c.wires.findIndex(w => w.id === wireId);
  if (wIdx < 0) return null;
  const w = c.wires[wIdx];
  // Ignore clicking a wire currently trailing from the held junction, or already directly incident on c.selectedPin (avoids hidden parallel duplicate)
  const topTrail = _phPrWireTrail[_phPrWireTrail.length - 1];
  if (topTrail && topTrail.wireId === w.id) return null;
  const sp = c.selectedPin;
  if ((w.from.nodeId === sp.nodeId && w.from.pinId === sp.pinId) || (w.to.nodeId === sp.nodeId && w.to.pinId === sp.pinId)) {
    return null;
  }
  const n1 = c.nodes.find(n => n.id === w.from.nodeId);
  const n2 = c.nodes.find(n => n.id === w.to.nodeId);
  if (!n1 || !n2) return null;

  const isFree = phProteusIsFreeMode(ev && ev.shiftKey);
  let cx, cy;
  const svg = phProteusGetLiveSvg(null);
  if (svg && ev && typeof ev.clientX === 'number' && typeof ev.clientY === 'number') {
    const pt = phProteusClientToWorld(svg, c, ev.clientX, ev.clientY);
    const hit = phProteusProjectPointOnWire(c, w, wIdx, pt, isFree);
    cx = hit ? hit.x : Math.round(pt.x);
    cy = hit ? hit.y : Math.round(pt.y);
  } else {
    const mid = phProteusWireMidpoint(n1, w.from.pinId, n2, w.to.pinId, wIdx);
    const snapGrid = isFree ? 1 : PH_PR_GRID;
    cx = Math.round(mid.x / snapGrid) * snapGrid;
    cy = Math.round(mid.y / snapGrid) * snapGrid;
  }

  // Snap to endpoint junction if click is right next to it
  for (const endNode of [n1, n2]) {
    if (endNode.type === 'JUNCTION' && endNode.id !== c.selectedPin.nodeId && Math.hypot((endNode.x + 8) - cx, (endNode.y + 8) - cy) <= 12) {
      phProteusPinClick(null, endNode.id, 'J');
      return endNode;
    }
  }

  if (!_phPrWireUndoPushed) {
    phProteusPushUndo(c);
    _phPrWireUndoPushed = true;
  }
  const jNode = { id: phProteusNextId('j_'), type: 'JUNCTION', x: cx - 8, y: cy - 8, state: {} };
  c.nodes.push(jNode);
  c.wires.splice(wIdx, 1,
    { id: phProteusNextId('w_'), from: { ...w.from }, to: { nodeId: jNode.id, pinId: 'J' } },
    { id: phProteusNextId('w_'), from: { nodeId: jNode.id, pinId: 'J' }, to: { ...w.to } }
  );
  c.wires.push({
    id: phProteusNextId('w_'),
    from: { nodeId: c.selectedPin.nodeId, pinId: c.selectedPin.pinId },
    to: { nodeId: jNode.id, pinId: 'J' }
  });
  c.selectedPin = null;
  _phPrWireTrail = [];
  _phPrWireUndoPushed = false;
  c.selectedWireId = null;
  c._wireClickPt = null;
  c.presetKey = 'custom';
  phProteusScheduleDraftSave(null, c);
  phProteusRefreshLive(false);
  return jNode;
}

function phProteusSplitWireWithBend(ev, wireId, wx, wy, startDragNow, freeMode) {
  if (ev && typeof ev.stopPropagation === 'function') ev.stopPropagation();
  if (ev && typeof ev.preventDefault === 'function') ev.preventDefault();
  phProteusBlurActiveInput();
  const c = phProteusGetCircuit();
  const wIdx = c.wires.findIndex(w => w.id === (wireId || c.selectedWireId));
  if (wIdx < 0) return null;
  const w = c.wires[wIdx];
  const n1 = c.nodes.find(n => n.id === w.from.nodeId);
  const n2 = c.nodes.find(n => n.id === w.to.nodeId);
  if (!n1 || !n2) return null;
  const isFree = (typeof freeMode === 'boolean') ? freeMode : phProteusIsFreeMode(ev && ev.shiftKey);
  let bx = wx, by = wy;
  let alreadyProjected = false;
  if (!Number.isFinite(bx) || !Number.isFinite(by)) {
    if (c._wireClickPt && c._wireClickPt.wireId === w.id && Number.isFinite(c._wireClickPt.x) && Number.isFinite(c._wireClickPt.y)) {
      bx = c._wireClickPt.x;
      by = c._wireClickPt.y;
      alreadyProjected = true;
    } else {
      const svg = phProteusGetLiveSvg(null);
      if (svg && ev && typeof ev.clientX === 'number' && typeof ev.clientY === 'number') {
        const hit = phProteusProjectPointOnWire(c, w, wIdx, phProteusClientToWorld(svg, c, ev.clientX, ev.clientY), isFree);
        if (hit) { bx = hit.x; by = hit.y; alreadyProjected = true; }
      }
      if (!Number.isFinite(bx) || !Number.isFinite(by)) {
        const mid = phProteusWireMidpoint(n1, w.from.pinId, n2, w.to.pinId, wIdx);
        bx = mid.x; by = mid.y;
      }
    }
  }
  if (!alreadyProjected) {
    const projected = phProteusProjectPointOnWire(c, w, wIdx, { x: bx, y: by }, isFree);
    if (projected) { bx = projected.x; by = projected.y; }
  }
  const cx = Math.round(bx);
  const cy = Math.round(by);
  phProteusPushUndo(c);
  const jNode = { id: phProteusNextId('j_'), type: 'JUNCTION', x: cx - 8, y: cy - 8, state: {} };
  c.nodes.push(jNode);
  c.wires.splice(wIdx, 1,
    { id: phProteusNextId('w_'), from: { ...w.from }, to: { nodeId: jNode.id, pinId: 'J' } },
    { id: phProteusNextId('w_'), from: { nodeId: jNode.id, pinId: 'J' }, to: { ...w.to } }
  );
  c.selectedWireId = null;
  c._wireClickPt = null;
  c.selectedPin = null;
  phProteusSetSelection(c, [jNode.id]);
  c.presetKey = 'custom';
  phProteusScheduleDraftSave(null, c);
  phProteusRefreshLive(false);
  if (startDragNow && ev) {
    phProteusStartDrag(ev, jNode.id);
  }
  return jNode;
}

function phProteusBypassJunction(ev, nodeId) {
  if (ev && typeof ev.stopPropagation === 'function') ev.stopPropagation();
  const c = phProteusGetCircuit();
  const jNode = c.nodes.find(n => n.id === nodeId && n.type === 'JUNCTION');
  if (!jNode) return;
  const inc = c.wires.filter(w => w.from.nodeId === nodeId || w.to.nodeId === nodeId);
  if (inc.length !== 2) return;
  if (c.selectedPin && c.selectedPin.nodeId === nodeId) {
    _phPrWireTrail = [];
    _phPrWireUndoPushed = false;
    c.selectedPin = null;
  }
  const endOf = (w) => (w.from.nodeId === nodeId ? { ...w.to } : { ...w.from });
  const a = endOf(inc[0]), b = endOf(inc[1]);
  phProteusPushUndo(c);
  c.wires = c.wires.filter(w => w.from.nodeId !== nodeId && w.to.nodeId !== nodeId);
  c.nodes = c.nodes.filter(n => n.id !== nodeId);
  if (!(a.nodeId === b.nodeId && a.pinId === b.pinId)) {
    const dup = c.wires.some(w =>
      (w.from.nodeId === a.nodeId && w.from.pinId === a.pinId && w.to.nodeId === b.nodeId && w.to.pinId === b.pinId) ||
      (w.to.nodeId === a.nodeId && w.to.pinId === a.pinId && w.from.nodeId === b.nodeId && w.from.pinId === b.pinId)
    );
    if (!dup) c.wires.push({ id: phProteusNextId('w_'), from: a, to: b });
  }
  phProteusSetSelection(c, []);
  c.presetKey = 'custom';
  phProteusScheduleDraftSave(null, c);
  phProteusRefreshLive(false);
}

function phProteusMergeCollinearJunctions(c, candidateIds) {
  if (!c || !Array.isArray(c.nodes) || !Array.isArray(c.wires)) return 0;
  const candSet = candidateIds ? new Set(candidateIds) : null;
  let mergedTotal = 0;
  for (let pass = 0; pass < 64; pass++) {
    let mergedThisPass = false;
    for (let i = 0; i < c.nodes.length; i++) {
      const j = c.nodes[i];
      if (!j || j.type !== 'JUNCTION') continue;
      if (candSet && !candSet.has(j.id)) continue;
      if (c.selectedPin && c.selectedPin.nodeId === j.id) continue;
      const inc = c.wires.filter(w => w.from.nodeId === j.id || w.to.nodeId === j.id);
      if (inc.length !== 2) continue;
      const endOf = (w) => (w.from.nodeId === j.id ? { ...w.to } : { ...w.from });
      const a = endOf(inc[0]), b = endOf(inc[1]);
      if (a.nodeId === j.id || b.nodeId === j.id) continue;
      if (a.nodeId === b.nodeId && a.pinId === b.pinId) continue;
      const nA = c.nodes.find(n => n.id === a.nodeId);
      const nB = c.nodes.find(n => n.id === b.nodeId);
      if (!nA || !nB) continue;

      const pA = phProteusPinCoords(nA, a.pinId);
      const pJ = { x: j.x + 8, y: j.y + 8 };
      const pB = phProteusPinCoords(nB, b.pinId);
      const onH = Math.abs(pA.y - pJ.y) < 1 && Math.abs(pJ.y - pB.y) < 1 && pJ.x >= Math.min(pA.x, pB.x) - 1 && pJ.x <= Math.max(pA.x, pB.x) + 1;
      const onV = Math.abs(pA.x - pJ.x) < 1 && Math.abs(pJ.x - pB.x) < 1 && pJ.y >= Math.min(pA.y, pB.y) - 1 && pJ.y <= Math.max(pA.y, pB.y) + 1;
      const nearEnd = Math.hypot(pJ.x - pA.x, pJ.y - pA.y) < 2 || Math.hypot(pJ.x - pB.x, pJ.y - pB.y) < 2;
      if (!onH && !onV && !nearEnd) continue;

      if (phProteusWireStyle === 'ortho' && !nearEnd) {
        const directPts = phProteusWirePoints(nA, a.pinId, nB, b.pinId, 0);
        if (!directPts || directPts.length < 2) continue;
        const straightH = onH && directPts.every(p => Math.abs(p[1] - pA.y) < 1);
        const straightV = onV && directPts.every(p => Math.abs(p[0] - pA.x) < 1);
        if (!straightH && !straightV) continue;
      }

      c.wires = c.wires.filter(w => w.from.nodeId !== j.id && w.to.nodeId !== j.id);
      c.nodes = c.nodes.filter(n => n.id !== j.id);
      const dup = c.wires.some(w =>
        (w.from.nodeId === a.nodeId && w.from.pinId === a.pinId && w.to.nodeId === b.nodeId && w.to.pinId === b.pinId) ||
        (w.to.nodeId === a.nodeId && w.to.pinId === a.pinId && w.from.nodeId === b.nodeId && w.from.pinId === b.pinId)
      );
      if (!dup) c.wires.push({ id: phProteusNextId('w_'), from: a, to: b });
      if (candSet) {
        if (nA.type === 'JUNCTION') candSet.add(nA.id);
        if (nB.type === 'JUNCTION') candSet.add(nB.id);
      }
      phProteusSetSelection(c, phProteusGetSelectedIds(c).filter(id => id !== j.id));
      mergedTotal++;
      mergedThisPass = true;
      break;
    }
    if (!mergedThisPass) break;
  }
  return mergedTotal;
}

function phProteusFindNearestPin(c, pt, maxDist = 16, excludeNodeId = null) {
  if (!c || !pt) return null;
  let best = null;
  c.nodes.forEach(n => {
    if (!n || n.id === excludeNodeId) return;
    const m = PH_PROTEUS_MODELS[n.type];
    if (!m || !Array.isArray(m.pins)) return;
    m.pins.forEach(p => {
      const coords = phProteusPinCoords(n, p.id);
      const dist = Math.hypot(coords.x - pt.x, coords.y - pt.y);
      if (dist <= maxDist && (!best || dist < best.dist)) {
        best = { nodeId: n.id, pinId: p.id, dist };
      }
    });
  });
  return best;
}

function phProteusFindNearestWire(c, pt, maxDist = 10, excludeNodeId = null) {
  if (!c || !pt) return null;
  let best = null;
  c.wires.forEach((w, wIdx) => {
    if (!w) return;
    if (excludeNodeId && (w.from.nodeId === excludeNodeId || w.to.nodeId === excludeNodeId)) return;
    const hit = phProteusProjectPointOnWire(c, w, wIdx, pt, false);
    if (hit && hit.dist <= maxDist && (!best || hit.dist < best.hit.dist)) {
      best = { wire: w, wIdx, hit };
    }
  });
  return best;
}

function phProteusStartWireFromJunction(ev, nodeId) {
  if (ev && typeof ev.stopPropagation === 'function') ev.stopPropagation();
  const c = phProteusGetCircuit();
  if (!c.nodes.some(n => n.id === nodeId && n.type === 'JUNCTION')) return;
  _phPrWireTrail = [];
  _phPrWireUndoPushed = false;
  c.selectedWireId = null;
  c._wireClickPt = null;
  c.selectedPin = { nodeId, pinId: 'J' };
  _phPrLastBendTs = Date.now();
  phProteusRefreshLive(true);
}

function phProteusPullWireFromJunction(ev, nodeId) {
  if (ev && typeof ev.stopPropagation === 'function') ev.stopPropagation();
  if (ev && typeof ev.preventDefault === 'function') ev.preventDefault();
  phProteusBlurActiveInput();
  const c = phProteusGetCircuit();
  const jNode = c.nodes.find(n => n.id === nodeId && n.type === 'JUNCTION');
  if (!jNode) return;
  phProteusCancelActiveGesture();
  phProteusStartWireFromJunction(null, nodeId);

  const svg = phProteusGetLiveSvg(null);
  if (!svg || !ev || typeof ev.clientX !== 'number' || typeof ev.clientY !== 'number') return;

  const startPt = phProteusClientToWorld(svg, c, ev.clientX, ev.clientY);
  _phPrLastPointerWorld = startPt;
  phProteusUpdatePreviewWireAt(c, startPt, phProteusIsFreeMode(ev.shiftKey));
  const jCenter = { x: jNode.x + 8, y: jNode.y + 8 };
  const ptrId = ev.pointerId;
  let pulled = false;

  const onMove = (me) => {
    if (ptrId !== undefined && me && me.pointerId !== undefined && me.pointerId !== ptrId) return;
    const liveSvg = phProteusGetLiveSvg(null);
    if (!liveSvg || !c.selectedPin || c.selectedPin.nodeId !== nodeId) return;
    const curPt = phProteusClientToWorld(liveSvg, c, me.clientX, me.clientY);
    _phPrLastPointerWorld = curPt;
    if (Math.hypot(curPt.x - jCenter.x, curPt.y - jCenter.y) > 16) pulled = true;
    phProteusUpdatePreviewWireAt(c, curPt, phProteusIsFreeMode(me.shiftKey));
  };

  const cleanup = () => {
    if (typeof window !== 'undefined') {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', cleanup);
    }
    if (_phPrCancelGesture === cleanup) _phPrCancelGesture = null;
  };

  const onUp = (ue) => {
    if (ptrId !== undefined && ue && ue.pointerId !== undefined && ue.pointerId !== ptrId) return;
    cleanup();
    if (!pulled || !c.selectedPin || c.selectedPin.nodeId !== nodeId) return;
    const liveSvg = phProteusGetLiveSvg(null);
    const curPt = (liveSvg && ue && typeof ue.clientX === 'number' && typeof ue.clientY === 'number')
      ? phProteusClientToWorld(liveSvg, c, ue.clientX, ue.clientY)
      : _phPrLastPointerWorld;
    if (!curPt) return;
    const nearPin = phProteusFindNearestPin(c, curPt, 16, nodeId);
    if (nearPin) {
      phProteusPinClick(null, nearPin.nodeId, nearPin.pinId);
      return;
    }
    const nearWire = phProteusFindNearestWire(c, curPt, 10, nodeId);
    if (nearWire) {
      phProteusTapWireAtEvent(ue, nearWire.wire.id);
      return;
    }
    phProteusAddBendPoint(curPt.x, curPt.y, phProteusIsFreeMode(ue && ue.shiftKey));
  };

  _phPrCancelGesture = cleanup;
  if (typeof window !== 'undefined') {
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', cleanup);
  }
}

function phProteusPinClick(ev, nodeId, pinId) {
  if (ev && typeof ev.stopPropagation === 'function') ev.stopPropagation();
  phProteusBlurActiveInput();
  const c = phProteusGetCircuit();
  c.selectedWireId = null;
  c._wireClickPt = null;
  if (c.selectedPin && !c.nodes.some(n => n.id === c.selectedPin.nodeId)) {
    _phPrWireTrail = [];
    _phPrWireUndoPushed = false;
    c.selectedPin = null;
  }
  let circuitChanged = false;
  if (!c.selectedPin) {
    _phPrWireTrail = [];
    _phPrWireUndoPushed = false;
    c.selectedPin = { nodeId, pinId };
  } else if (c.selectedPin.nodeId === nodeId && c.selectedPin.pinId === pinId) {
    const sameNode = c.nodes.find(n => n.id === nodeId);
    if ((_phPrWireTrail.length > 0 || (sameNode && sameNode.type === 'JUNCTION')) && (Date.now() - _phPrLastBendTs) < 350) return;
    phProteusCancelWireHold();
    return;
  } else {
    const src = { nodeId: c.selectedPin.nodeId, pinId: c.selectedPin.pinId };
    const dst = { nodeId, pinId };
    const exists = c.wires.some(w =>
      (w.from.nodeId === src.nodeId && w.from.pinId === src.pinId && w.to.nodeId === dst.nodeId && w.to.pinId === dst.pinId) ||
      (w.to.nodeId === src.nodeId && w.to.pinId === src.pinId && w.from.nodeId === dst.nodeId && w.from.pinId === dst.pinId)
    );
    if (!exists) {
      if (!_phPrWireUndoPushed) phProteusPushUndo(c);
      c.wires.push({ id: phProteusNextId('w_'), from: src, to: dst });
      c.presetKey = 'custom';
      circuitChanged = true;
      phProteusScheduleDraftSave(null, c);
    }
    _phPrWireTrail = [];
    _phPrWireUndoPushed = false;
    c.selectedPin = null;
  }
  phProteusRefreshLive(!circuitChanged);
}

function phProteusWireClick(ev, wireId, hitOpt) {
  if (ev && typeof ev.stopPropagation === 'function') ev.stopPropagation();
  phProteusBlurActiveInput();
  const c = phProteusGetCircuit();
  if (!wireId || !c.wires.some(w => w.id === wireId)) return;
  if (c.selectedPin) {
    phProteusTapWireAtEvent(ev, wireId);
    return;
  }
  const now = Date.now();
  const isDouble = (ev && Number(ev.detail) >= 2) || (_phPrLastWireClick.id === wireId && (now - _phPrLastWireClick.ts) < 380);
  if (isDouble) {
    _phPrLastWireClick = { id: null, ts: 0 };
    c._wireClickPt = null;
    phProteusDeleteWire(ev, wireId);
    return;
  }
  _phPrLastWireClick = { id: wireId, ts: now };
  c.selectedPin = null;
  phProteusSetSelection(c, []);
  let clickPt = hitOpt || null;
  if (!clickPt && ev && typeof ev.clientX === 'number' && typeof ev.clientY === 'number') {
    const svg = phProteusGetLiveSvg(null);
    const wIdx = c.wires.findIndex(w => w.id === wireId);
    if (svg && wIdx >= 0) {
      clickPt = phProteusProjectPointOnWire(c, c.wires[wIdx], wIdx, phProteusClientToWorld(svg, c, ev.clientX, ev.clientY), phProteusIsFreeMode(ev.shiftKey));
    }
  }
  if (c.selectedWireId === wireId) {
    if (clickPt && c._wireClickPt && c._wireClickPt.wireId === wireId && Math.hypot(clickPt.x - c._wireClickPt.x, clickPt.y - c._wireClickPt.y) > 14) {
      c.selectedWireId = wireId;
      c._wireClickPt = { wireId, x: clickPt.x, y: clickPt.y };
    } else {
      c.selectedWireId = null;
      c._wireClickPt = null;
    }
  } else {
    c.selectedWireId = wireId;
    c._wireClickPt = clickPt ? { wireId, x: clickPt.x, y: clickPt.y } : null;
  }
  phProteusRefreshLive(true);
}

function phProteusDeleteWire(ev, wireId) {
  if (ev && typeof ev.stopPropagation === 'function') ev.stopPropagation();
  const c = phProteusGetCircuit();
  const targetId = wireId || c.selectedWireId;
  const targetW = c.wires.find(w => w.id === targetId);
  if (!targetW) return;
  phProteusPushUndo(c);
  const candIds = new Set([targetW.from.nodeId, targetW.to.nodeId]);
  c.wires = c.wires.filter(w => w.id !== targetId);
  phProteusPruneOrphanJunctions(c, candIds);
  if (c.selectedWireId === targetId) c.selectedWireId = null;
  c.presetKey = 'custom';
  phProteusScheduleDraftSave(null, c);
  phProteusRefreshLive(false);
}

function phProteusDeleteNetWires(ev, wireId) {
  if (ev && typeof ev.stopPropagation === 'function') ev.stopPropagation();
  const c = phProteusGetCircuit();
  const wObj = c.wires.find(w => w.id === (wireId || c.selectedWireId));
  if (!wObj) return;
  const root = c.pinRoots?.[`${wObj.from.nodeId}:${wObj.from.pinId}`];
  if (!root) { phProteusDeleteWire(ev, wObj.id); return; }
  phProteusPushUndo(c);
  const candIds = new Set();
  c.wires = c.wires.filter(w => {
    const inNet = c.pinRoots?.[`${w.from.nodeId}:${w.from.pinId}`] === root;
    if (inNet) {
      candIds.add(w.from.nodeId);
      candIds.add(w.to.nodeId);
    }
    return !inNet;
  });
  phProteusPruneOrphanJunctions(c, candIds);
  c.selectedWireId = null;
  c.presetKey = 'custom';
  phProteusScheduleDraftSave(null, c);
  phProteusRefreshLive(false);
}

function phProteusNodeAction(ev, nodeId, action, delta) {
  if (ev && typeof ev.stopPropagation === 'function') ev.stopPropagation();
  const c = phProteusGetCircuit();
  const node = c.nodes.find(n => n.id === nodeId);
  if (!node) return;
  if (action === 'select') {
    c.selectedWireId = null;
    if (ev && ev.shiftKey) {
      const cur = phProteusGetSelectedIds(c);
      phProteusSetSelection(c, cur.includes(nodeId) ? cur.filter(x => x !== nodeId) : [...cur, nodeId]);
    } else if (!phProteusGetSelectedIds(c).includes(nodeId)) {
      phProteusSetSelection(c, [nodeId]);
    }
    phProteusRefreshLive(true);
    return;
  } else if (action === 'toggleBit') {
    node.state.val = node.state.val ? 0 : 1;
  } else if (action === 'step4') {
    node.state.val = ((node.state.val || 0) + Number(delta) + 16) & 0x0F;
  } else if (action === 'stepV') {
    const step = (ev && ev.shiftKey) ? (Number(delta) * 0.1) : Number(delta);
    node.state.v = Math.max(-12, Math.min(12, Math.round(((node.state.v || 0) + step) * 10) / 10));
  } else if (action === 'pulse') {
    phProteusSolveCircuit(c, true);
    phProteusRefreshLive(true);
    return;
  } else if (action === 'cycleWave') {
    const order = ['sine', 'tri', 'sq'];
    node.state.wave = order[(order.indexOf(node.state.wave || 'sine') + 1) % order.length];
  }
  phProteusScheduleDraftSave(null, c);
  phProteusRefreshLive(false);
}

function phProteusInspectorAction(nodeId, key, val) {
  const c = phProteusGetCircuit();
  const node = c.nodes.find(n => n.id === nodeId);
  if (!node) return;
  if (key === 'dcV') {
    node.state.v = phPrClamp(Number(val), -12, 12);
    const lbl = document.getElementById('phPrInspDcVal');
    if (lbl) lbl.textContent = `${node.state.v >= 0 ? '+' : ''}${node.state.v.toFixed(1)}V`;
    phProteusScheduleDraftSave(null, c);
    phProteusRefreshLive(false, true);
    return;
  }
  if (key === 'dcPreset') {
    node.state.v = phPrClamp(Number(val), -12, 12);
    phProteusScheduleDraftSave(null, c);
    phProteusRefreshLive(false, false);
    return;
  }
  if (key === 'pullRk') {
    const rk = phPrClamp(Math.round(Number(val) * 10) / 10, 0.5, 100);
    node.state.rk = rk;
    const lbl = document.getElementById('phPrInspRkVal');
    if (lbl) lbl.textContent = `${phPrFmtRk(rk)}kΩ`;
    phProteusScheduleDraftSave(null, c);
    phProteusRefreshLive(false, true);
    return;
  }
  if (key === 'pullRkPreset') {
    node.state.rk = phPrClamp(Number(val), 0.5, 100);
    phProteusScheduleDraftSave(null, c);
    phProteusRefreshLive(false, false);
    return;
  }
  if (key === 'tl431R1') {
    node.state.r1 = Math.max(0, Math.min(40, Number(val)));
    const lbl = document.getElementById('phPrInspR1Val');
    if (lbl) lbl.textContent = `${node.state.r1.toFixed(2)}kΩ`;
    phProteusScheduleDraftSave(null, c);
    phProteusRefreshLive(false, true);
    return;
  }
  if (key === 'tl431Preset') {
    node.state.r1 = Number(val);
    phProteusScheduleDraftSave(null, c);
    phProteusRefreshLive(false, false);
    return;
  }
  if (key === 'waveType') {
    node.state.wave = val;
    phProteusScheduleDraftSave(null, c);
    phProteusRefreshLive(false, false);
    return;
  }
  if (key === 'waveAmp') {
    node.state.amp = Math.max(0.5, Math.min(10, Number(val)));
    const lbl = document.getElementById('phPrInspAmpVal');
    if (lbl) lbl.textContent = `${node.state.amp.toFixed(1)}V`;
    phProteusScheduleDraftSave(null, c);
    phProteusRefreshLive(false, true);
    return;
  }
  if (key === 'waveStep') {
    node.state.stepDeg = Math.max(10, Math.min(90, Number(val)));
    const lbl = document.getElementById('phPrInspStepVal');
    if (lbl) lbl.textContent = `${node.state.stepDeg}°`;
    phProteusScheduleDraftSave(null, c);
    phProteusRefreshLive(false, true);
    return;
  }
  if (key === 'sramCell') {
    const idx = Number(val) & 0x0F;
    if (!Array.isArray(node.state.mem)) node.state.mem = new Array(16).fill(0);
    const curHex = (node.state.mem[idx] & 0x0F).toString(16).toUpperCase();
    const entered = typeof prompt === 'function' ? prompt(`Nhập giá trị Hex 4-bit (0–F) cho ô SRAM[${idx}]:`, curHex) : null;
    if (entered !== null) {
      const parsed = parseInt(String(entered).trim(), 16);
      if (!Number.isNaN(parsed)) {
        node.state.mem[idx] = parsed & 0x0F;
        phProteusScheduleDraftSave(null, c);
        phProteusRefreshLive(false, false);
      }
    }
    return;
  }
  if (key === 'sramWriteVal') {
    node.state.writeVal = Number(val) & 0x0F;
    phProteusScheduleDraftSave(null, c);
    phProteusRefreshLive(false, false);
    return;
  }
  if (key === 'lm358Mode') {
    node.state.mode = val;
    phProteusScheduleDraftSave(null, c);
    phProteusRefreshLive(false, false);
    return;
  }
  if (key === 'lm358Gain') {
    node.state.gain = phPrClamp(Number(val), 0.5, 10.0);
    const lbl = document.getElementById('phPrInspGainVal');
    if (lbl) lbl.textContent = `${node.state.gain.toFixed(1)}×`;
    phProteusScheduleDraftSave(null, c);
    phProteusRefreshLive(false, true);
    return;
  }
  if (key === 'lm358Vcc') {
    node.state.vcc = Number(val) === 5 ? 5.0 : 12.0;
    phProteusScheduleDraftSave(null, c);
    phProteusRefreshLive(false, false);
    return;
  }
  if (key === 'lm741Gain') {
    node.state.gain = phPrClamp(Number(val), 0.5, 20.0);
    const lbl = document.getElementById('phPrInsp741GainVal');
    if (lbl) lbl.textContent = `${node.state.gain.toFixed(1)}×`;
    phProteusScheduleDraftSave(null, c);
    phProteusRefreshLive(false, true);
    return;
  }
  if (key === 'lm741OpenLoop') {
    node.state.openLoop = !node.state.openLoop;
    phProteusScheduleDraftSave(null, c);
    phProteusRefreshLive(false, false);
    return;
  }
  if (key === 'lm324Mode') {
    node.state.mode = val;
    phProteusScheduleDraftSave(null, c);
    phProteusRefreshLive(false, false);
    return;
  }
  if (key === 'lm317Vset') {
    node.state.vset = phPrClamp(Math.round(Number(val) * 20) / 20, 1.25, 10.0);
    const lbl = document.getElementById('phPrInsp317Val');
    if (lbl) lbl.textContent = `+${node.state.vset.toFixed(2)}V`;
    phProteusScheduleDraftSave(null, c);
    phProteusRefreshLive(false, true);
    return;
  }
  if (key === 'lm317Preset') {
    node.state.vset = phPrClamp(Number(val), 1.25, 10.0);
    phProteusScheduleDraftSave(null, c);
    phProteusRefreshLive(false, false);
    return;
  }
  if (key === 'alu181Op') {
    node.state.op = String(val || 'ADD');
    phProteusScheduleDraftSave(null, c);
    phProteusRefreshLive(false, false);
    return;
  }
  if (key === 'resetReg') {
    if ('q' in node.state) node.state.q = 0;
    if ('step' in node.state) node.state.step = 0;
    if ('shift' in node.state) node.state.shift = 0;
    if ('latch' in node.state) node.state.latch = 0;
    if ('bcd' in node.state) node.state.bcd = 0;
    phProteusScheduleDraftSave(null, c);
    phProteusRefreshLive(false, false);
    return;
  }
  if (key === 'clearScope') {
    node.state.samples = [];
    phProteusScheduleDraftSave(null, c);
    phProteusRefreshLive(false, false);
    return;
  }
}

function phProteusFilterLib(cat, query) {
  if (cat !== undefined && cat !== null) phProteusLibCat = cat;
  if (query !== undefined && query !== null) phProteusLibQuery = query;
  const wrap = document.getElementById('phPrLibChipsWrap');
  if (wrap && query !== undefined) {
    wrap.innerHTML = phProteusRenderLibChipsHtml();
    return;
  }
  phProteusRefreshSandbox();
}

function phProteusSetPresetCat(cat) {
  phProteusPresetCat = cat;
  phProteusRefreshSandbox();
}

function phProteusSanitizeId(rawId, usedSet, prefix) {
  let clean = String(rawId ?? '').replace(/[^A-Za-z0-9_-]/g, '_');
  if (!clean || !/^[A-Za-z0-9]/.test(clean)) clean = phProteusNextId(prefix);
  if (clean.length > 48) clean = clean.slice(0, 48);
  while (usedSet.has(clean)) clean = phProteusNextId(prefix);
  usedSet.add(clean);
  return clean;
}

function phProteusSanitizeImportedCircuit(parsed) {
  const usedNodeIds = new Set();
  const idMap = new Map();
  const cleanNodes = [];
  (parsed.nodes || []).forEach(n => {
    if (!n || !n.id || !PH_PROTEUS_MODELS[n.type]) return;
    const origId = String(n.id);
    if (idMap.has(origId)) return;
    const safeId = phProteusSanitizeId(origId, usedNodeIds, 'u_');
    idMap.set(origId, safeId);
    cleanNodes.push({
      id: safeId,
      type: n.type,
      x: Number.isFinite(Number(n.x)) ? Number(n.x) : 40,
      y: Number.isFinite(Number(n.y)) ? Number(n.y) : 40,
      state: (n.state && typeof n.state === 'object') ? JSON.parse(JSON.stringify(n.state)) : PH_PROTEUS_MODELS[n.type].initState()
    });
  });
  const nodeModelMap = new Map(cleanNodes.map(n => [n.id, PH_PROTEUS_MODELS[n.type]]));
  const usedWireIds = new Set();
  const cleanWires = [];
  (parsed.wires || []).forEach(w => {
    if (!w || !w.from || !w.to) return;
    const fromNodeId = idMap.get(String(w.from.nodeId));
    const toNodeId = idMap.get(String(w.to.nodeId));
    if (!fromNodeId || !toNodeId) return;
    const m1 = nodeModelMap.get(fromNodeId);
    const m2 = nodeModelMap.get(toNodeId);
    const fromPinId = String(w.from.pinId || '');
    const toPinId = String(w.to.pinId || '');
    if (!m1 || !m2 || !m1.pins.some(p => p.id === fromPinId) || !m2.pins.some(p => p.id === toPinId)) return;
    cleanWires.push({
      id: phProteusSanitizeId(w.id, usedWireIds, 'w_'),
      from: { nodeId: fromNodeId, pinId: fromPinId },
      to: { nodeId: toNodeId, pinId: toPinId }
    });
  });
  return { nodes: cleanNodes, wires: cleanWires };
}

function phProteusToolbarAction(action) {
  const pid = phProteusActiveId();
  const c = phProteusGetCircuit(pid);
  if (action === 'pulseAll') {
    phProteusSolveCircuit(c, true);
    phProteusRefreshLive(true);
    return;
  }
  if (action === 'toggleAutoClk') {
    if (c.autoClk) {
      phProteusStopAutoClock();
    } else {
      c.autoClk = true;
      _phProteusClkTimer = setInterval(() => {
        if (document.hidden) return;
        const protView = document.getElementById('proteusAppView');
        const inStandalone = (typeof blCurrentApp !== 'undefined' && blCurrentApp === 'proteus')
          && (!protView || !protView.classList || !protView.classList.contains('hidden'));
        const projView = document.getElementById('projectsAppView');
        const inLegacySim = (typeof blCurrentApp !== 'undefined' && blCurrentApp === 'projects')
          && (!projView || !projView.classList || !projView.classList.contains('hidden'));
        if (typeof blCurrentApp !== 'undefined' && !inStandalone && !inLegacySim) return;
        const cur = phProteusGetCircuit();
        if (!cur.autoClk) { phProteusStopAutoClock(); return; }
        if (_phProteusDrag || _phProteusWireDrag || _phProteusPan || _phProteusMarquee) return;
        phProteusSolveCircuit(cur, true);
        phProteusRefreshLive(true, true);
      }, 650);
    }
    phProteusRefreshLive(true, true);
    return;
  } else if (action === 'deleteNode') {
    phProteusDeleteSelectedNodes();
    return;
  } else if (action === 'deleteWire') {
    phProteusDeleteWire(null, c.selectedWireId);
    return;
  } else if (action === 'dupNode') {
    phProteusDuplicateSelected();
    return;
  } else if (action === 'selectAll') {
    c.selectedWireId = null;
    c._wireClickPt = null;
    phProteusSetSelection(c, c.nodes.map(n => n.id));
    phProteusRefreshLive(true);
    return;
  } else if (action === 'snapGrid') {
    phProteusSnapAllToGrid();
    return;
  } else if (action === 'undo' && c.undoStack && c.undoStack.length > 0) {
    try {
      if (!Array.isArray(c.redoStack)) c.redoStack = [];
      c.redoStack.push(JSON.stringify({ nodes: c.nodes, wires: c.wires, presetKey: c.presetKey }));
      const snap = JSON.parse(c.undoStack.pop());
      c.nodes = snap.nodes || [];
      c.wires = snap.wires || [];
      c.presetKey = snap.presetKey || 'custom';
      _phPrWireTrail = [];
      _phPrWireUndoPushed = false;
      c.selectedPin = null;
      c.selectedWireId = null;
      c.pinMeta = {};
      phProteusSetSelection(c, []);
      phProteusScheduleDraftSave(pid, c);
      phProteusRefreshLive(false);
      return;
    } catch (_) {}
  } else if (action === 'redo' && c.redoStack && c.redoStack.length > 0) {
    try {
      if (!Array.isArray(c.undoStack)) c.undoStack = [];
      c.undoStack.push(JSON.stringify({ nodes: c.nodes, wires: c.wires, presetKey: c.presetKey }));
      const snap = JSON.parse(c.redoStack.pop());
      c.nodes = snap.nodes || [];
      c.wires = snap.wires || [];
      c.presetKey = snap.presetKey || 'custom';
      _phPrWireTrail = [];
      _phPrWireUndoPushed = false;
      c.selectedPin = null;
      c.selectedWireId = null;
      c.pinMeta = {};
      phProteusSetSelection(c, []);
      phProteusScheduleDraftSave(pid, c);
      phProteusRefreshLive(false);
      return;
    } catch (_) {}
  } else if (action === 'clear') {
    phProteusStopAutoClock();
    phProteusPushUndo(c);
    _phPrWireTrail = []; _phPrWireUndoPushed = false;
    c.nodes = []; c.wires = []; c.selectedPin = null; c.selectedWireId = null; c.pinMeta = {}; phProteusSetSelection(c, []); c.presetKey = 'blank';
    c.view = { panX: 0, panY: 0, zoom: 1.0 };
    phProteusApplyViewBox(c);
    phProteusScheduleDraftSave(pid, c);
    phProteusRefreshLive(false);
    return;
  } else if (action === 'save') {
    const payload = {
      nodes: JSON.parse(JSON.stringify(c.nodes)),
      wires: JSON.parse(JSON.stringify(c.wires)),
      view: { ...phProteusEnsureView(c) },
      savedAt: Date.now()
    };
    try { localStorage.setItem(`ee_ph_proteus_${pid}`, JSON.stringify(payload)); } catch (_) {}
    if (pid === 'sandbox') {
      if (typeof projectWorkspaceState !== 'undefined' && projectWorkspaceState && typeof projectWorkspaceState === 'object') {
        projectWorkspaceState.proteusSandbox = JSON.parse(JSON.stringify(payload));
        if (typeof phPersistState === 'function') phPersistState(false);
      } else if (typeof window !== 'undefined') {
        window.projectWorkspaceState = window.projectWorkspaceState || {};
        window.projectWorkspaceState.proteusSandbox = JSON.parse(JSON.stringify(payload));
        if (typeof phPersistState === 'function') phPersistState(false);
      }
    } else if (typeof phGetProjectState === 'function') {
      const pSt = phGetProjectState(pid);
      if (pSt) {
        pSt.savedProteus = JSON.parse(JSON.stringify(payload));
        if (typeof phPersistState === 'function') phPersistState(false);
      }
    }
    phProteusNotify('Đã lưu mạch Mini-Proteus (Local + Cloud Vault)!');
    return;
  } else if (action === 'loadSaved') {
    try {
      const wsState = (typeof projectWorkspaceState !== 'undefined' && projectWorkspaceState && typeof projectWorkspaceState === 'object')
        ? projectWorkspaceState
        : (typeof window !== 'undefined' && window.projectWorkspaceState && typeof window.projectWorkspaceState === 'object' ? window.projectWorkspaceState : null);
      const isValidSaved = (obj) => !!(obj && Array.isArray(obj.nodes) && Array.isArray(obj.wires));
      const parseLocalKey = (k) => {
        try {
          const raw = localStorage.getItem(k);
          if (!raw) return null;
          const p = JSON.parse(raw);
          return isValidSaved(p) ? p : null;
        } catch (_) { return null; }
      };
      const pickBest = (candidates) => {
        const valid = candidates.filter(x => x && isValidSaved(x.data));
        if (!valid.length) return null;
        valid.sort((a, b) => {
          const dt = (Number(b.data.savedAt) || 0) - (Number(a.data.savedAt) || 0);
          if (dt !== 0) return dt;
          return (b.preferCloud ? 1 : 0) - (a.preferCloud ? 1 : 0);
        });
        return JSON.parse(JSON.stringify(valid[0].data));
      };

      const cloudPrimary = pid === 'sandbox'
        ? (wsState && isValidSaved(wsState.proteusSandbox) ? wsState.proteusSandbox : null)
        : (typeof phGetProjectState === 'function' ? (phGetProjectState(pid)?.savedProteus || null) : null);
      const localPrimary = parseLocalKey(`ee_ph_proteus_${pid}`);
      let parsed = pickBest([
        { data: cloudPrimary, preferCloud: true },
        { data: localPrimary, preferCloud: false }
      ]);

      if (!parsed && pid === 'sandbox') {
        parsed = pickBest([
          { data: wsState?.sap1_8bit?.savedProteus, preferCloud: true },
          { data: wsState?.analog_comp?.savedProteus, preferCloud: true },
          { data: parseLocalKey('ee_ph_proteus_sap1_8bit'), preferCloud: false },
          { data: parseLocalKey('ee_ph_proteus_analog_comp'), preferCloud: false }
        ]);
      }

      if (parsed && Array.isArray(parsed.nodes) && Array.isArray(parsed.wires)) {
        const { nodes: cleanNodes, wires: cleanWires } = phProteusSanitizeImportedCircuit(parsed);
        phProteusPushUndo(c);
        _phPrWireTrail = []; _phPrWireUndoPushed = false;
        c.nodes = cleanNodes; c.wires = cleanWires; c.selectedPin = null; c.selectedWireId = null; c.pinMeta = {}; phProteusSetSelection(c, []); c.presetKey = 'saved';
        if (parsed.view) { c.view = parsed.view; phProteusEnsureView(c); }
        phProteusScheduleDraftSave(pid, c);
        phProteusNotify(`Đã mở lại mạch đã lưu (${c.nodes.length} khối, ${c.wires.length} dây)!`);
      } else {
        phProteusNotify('Chưa có mạch Mini-Proteus nào được lưu!');
        return;
      }
    } catch (_) {
      phProteusNotify('Lỗi khi đọc dữ liệu mạch đã lưu!');
      return;
    }
  } else if (action === 'exportJson') {
    const payload = JSON.stringify({ version: 1, projectId: pid, nodes: c.nodes, wires: c.wires, view: phProteusEnsureView(c) }, null, 2);
    try {
      if (typeof Blob !== 'undefined' && typeof URL !== 'undefined' && typeof document !== 'undefined') {
        const blob = new Blob([payload], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `mini_proteus_${pid}.json`;
        a.click();
        setTimeout(() => { try { URL.revokeObjectURL(url); } catch (_) {} }, 1000);
        phProteusNotify(`Đã xuất file mini_proteus_${pid}.json!`);
        return;
      }
    } catch (_) {}
    if (navigator?.clipboard?.writeText) {
      navigator.clipboard.writeText(payload).then(() => phProteusNotify('Đã copy JSON mạch vào Clipboard!'));
    }
    return;
  } else if (action === 'importJson') {
    const raw = typeof prompt === 'function' ? prompt('Dán nội dung JSON mạch Mini-Proteus để nạp:', '') : '';
    if (!raw || !raw.trim()) return;
    try {
      const parsed = JSON.parse(raw);
      if (!Array.isArray(parsed.nodes) || !Array.isArray(parsed.wires)) throw new Error('Invalid');
      const { nodes: validNodes, wires: validWires } = phProteusSanitizeImportedCircuit(parsed);
      phProteusPushUndo(c);
      _phPrWireTrail = [];
      _phPrWireUndoPushed = false;
      c.nodes = validNodes;
      c.wires = validWires;
      c.selectedPin = null;
      c.selectedWireId = null;
      c.pinMeta = {};
      phProteusSetSelection(c, []);
      c.presetKey = 'imported';
      if (parsed.view) { c.view = parsed.view; phProteusEnsureView(c); }
      else phProteusFitView(c);
      phProteusScheduleDraftSave(pid, c);
      phProteusNotify(`Đã nhập mạch JSON (${validNodes.length} khối, ${validWires.length} dây)!`);
    } catch (_) {
      phProteusNotify('JSON mạch không hợp lệ!');
      return;
    }
  }
  phProteusRefreshSandbox();
}
