// =========================================================================
// MINI-PROTEUS: CANVAS POINTER/DRAG/PAN, WIRE ROUTER, SVG & INSPECTOR
// =========================================================================

// ---------- Canvas Pan, Marquee Box Select, Rubber-Band Wire & Group Drag ----------
function phProteusCanvasPointerMove(ev) {
  const c = phProteusGetCircuit();
  const prevWire = document.getElementById('phPrPreviewWire');
  const svg = phProteusGetLiveSvg(null);
  if (!svg || !ev || typeof ev.clientX !== 'number' || typeof ev.clientY !== 'number') return;
  const pt = phProteusClientToWorld(svg, c, ev.clientX, ev.clientY);
  _phPrLastPointerWorld = pt;
  if (!c.selectedPin) {
    if (prevWire && prevWire.getAttribute('visibility') !== 'hidden') {
      prevWire.setAttribute('visibility', 'hidden');
    }
    return;
  }
  if (!prevWire) return;
  phProteusUpdatePreviewWireAt(c, pt, phProteusIsFreeMode(ev.shiftKey));
}

function phProteusStartPan(ev) {
  phProteusBlurActiveInput();
  const svg = phProteusGetLiveSvg(null);
  if (!svg || typeof svg.getBoundingClientRect !== 'function') return;
  phProteusCancelActiveGesture();
  const c = phProteusGetCircuit();
  const { v, scale } = phProteusGetSvgMetrics(svg, c);
  const invScale = 1 / Math.max(0.0001, scale);
  const ptrId = ev.pointerId;
  _phProteusPan = {
    startX: ev.clientX,
    startY: ev.clientY,
    origPanX: v.panX,
    origPanY: v.panY,
    invScale,
    pointerId: ptrId,
    button: ev.button,
    moved: false
  };
  svg.style.cursor = 'grabbing';
  try { if (typeof svg.setPointerCapture === 'function' && ptrId !== undefined) svg.setPointerCapture(ptrId); } catch (_) {}

  const onMove = (me) => {
    if (!_phProteusPan) return;
    if (_phProteusPan.pointerId !== undefined && me.pointerId !== undefined && me.pointerId !== _phProteusPan.pointerId) return;
    if (Math.hypot(me.clientX - _phProteusPan.startX, me.clientY - _phProteusPan.startY) > 4) _phProteusPan.moved = true;
    v.panX = _phProteusPan.origPanX - (me.clientX - _phProteusPan.startX) * _phProteusPan.invScale;
    v.panY = _phProteusPan.origPanY - (me.clientY - _phProteusPan.startY) * _phProteusPan.invScale;
    phProteusApplyViewBox(c);
  };
  const cleanup = () => {
    if (typeof window !== 'undefined') {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
    }
    const sEl = phProteusGetLiveSvg(null);
    if (sEl) {
      try { if (typeof sEl.releasePointerCapture === 'function' && ptrId !== undefined) sEl.releasePointerCapture(ptrId); } catch (_) {}
      sEl.style.cursor = (phProteusToolMode === 'pan' || _phProteusSpaceDown) ? 'grab' : 'crosshair';
    }
    _phProteusPan = null;
    if (_phPrCancelGesture === cleanup) _phPrCancelGesture = null;
  };
  const onUp = (ue) => {
    if (_phProteusPan && _phProteusPan.pointerId !== undefined && ue && ue.pointerId !== undefined && ue.pointerId !== _phProteusPan.pointerId) return;
    const wasQuickRightClick = !!(_phProteusPan && _phProteusPan.button === 2 && !_phProteusPan.moved);
    cleanup();
    if (wasQuickRightClick && c.selectedPin) {
      phProteusStepBackWireHold(ue);
    }
  };
  _phPrCancelGesture = cleanup;
  if (typeof window !== 'undefined') {
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  }
}

function phProteusCanvasPointerDown(ev) {
  if (!ev) return;
  if (_phPrPointers.size >= 2) return;
  const isPanGesture = ev.button === 1 || ev.button === 2 || _phProteusSpaceDown || phProteusToolMode === 'pan';
  if (isPanGesture) {
    if (typeof ev.preventDefault === 'function') ev.preventDefault();
    phProteusStartPan(ev);
    return;
  }
  if (ev.button !== 0) return;

  // Left-click drag on empty canvas -> Single-click bend if wiring (Proteus/LTspice style), else Marquee Box Selection!
  const svg = phProteusGetLiveSvg(null);
  if (!svg || typeof svg.getBoundingClientRect !== 'function') return;
  phProteusCancelActiveGesture();
  const c = phProteusGetCircuit();
  const startPt = phProteusClientToWorld(svg, c, ev.clientX, ev.clientY);
  _phPrLastPointerWorld = startPt;
  if (c.selectedPin) {
    phProteusAddBendPoint(startPt.x, startPt.y, phProteusIsFreeMode(ev.shiftKey));
    return;
  }
  const additive = !!ev.shiftKey;
  const ptrId = ev.pointerId;
  _phProteusMarquee = { x1: startPt.x, y1: startPt.y, x2: startPt.x, y2: startPt.y, moved: false, pointerId: ptrId };

  const onMove = (me) => {
    if (!_phProteusMarquee) return;
    if (_phProteusMarquee.pointerId !== undefined && me.pointerId !== undefined && me.pointerId !== _phProteusMarquee.pointerId) return;
    const liveSvg = phProteusGetLiveSvg(null);
    if (!liveSvg) return;
    const curPt = phProteusClientToWorld(liveSvg, c, me.clientX, me.clientY);
    _phProteusMarquee.x2 = curPt.x;
    _phProteusMarquee.y2 = curPt.y;
    const dx = Math.abs(curPt.x - _phProteusMarquee.x1);
    const dy = Math.abs(curPt.y - _phProteusMarquee.y1);
    if (dx > 4 || dy > 4) _phProteusMarquee.moved = true;
    const rectEl = document.getElementById('phPrMarqueeRect');
    if (rectEl && _phProteusMarquee.moved) {
      rectEl.setAttribute('x', Math.min(_phProteusMarquee.x1, curPt.x).toFixed(1));
      rectEl.setAttribute('y', Math.min(_phProteusMarquee.y1, curPt.y).toFixed(1));
      rectEl.setAttribute('width', dx.toFixed(1));
      rectEl.setAttribute('height', dy.toFixed(1));
      rectEl.setAttribute('visibility', 'visible');
    }
  };

  const cleanup = () => {
    if (typeof window !== 'undefined') {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onCancel);
    }
    const rectEl = document.getElementById('phPrMarqueeRect');
    if (rectEl) rectEl.setAttribute('visibility', 'hidden');
    _phProteusMarquee = null;
    if (_phPrCancelGesture === cleanup) _phPrCancelGesture = null;
  };

  const onCancel = () => {
    cleanup();
  };

  const onUp = (ue) => {
    if (_phProteusMarquee && _phProteusMarquee.pointerId !== undefined && ue && ue.pointerId !== undefined && ue.pointerId !== _phProteusMarquee.pointerId) return;
    const mq = _phProteusMarquee;
    cleanup();
    if (!mq) return;
    if (mq.moved) {
      c.selectedWireId = null;
      phProteusSelectInRect(c, mq.x1, mq.y1, mq.x2, mq.y2, additive);
      phProteusRefreshLive(true);
    } else if (c.selectedPin) {
      // Holding a wire: double-click on empty canvas inserts a snapped bending point (JUNCTION) & keeps wiring!
      const now = Date.now();
      const isDbl = (ev && Number(ev.detail) >= 2)
        || (now - _phPrLastCanvasClick.ts < 420 && Math.hypot(mq.x1 - _phPrLastCanvasClick.x, mq.y1 - _phPrLastCanvasClick.y) <= 24);
      if (isDbl) {
        _phPrLastCanvasClick = { x: 0, y: 0, ts: 0 };
        phProteusAddBendPoint(mq.x1, mq.y1);
      } else {
        _phPrLastCanvasClick = { x: mq.x1, y: mq.y1, ts: now };
      }
    } else if (!additive) {
      const hadSel = phProteusGetSelectedIds(c).length > 0 || !!c.selectedPin || !!c.selectedWireId;
      c.selectedPin = null;
      c.selectedWireId = null;
      phProteusSetSelection(c, []);
      if (hadSel) phProteusRefreshLive(true);
    }
  };

  _phPrCancelGesture = cleanup;
  if (typeof window !== 'undefined') {
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onCancel);
  }
}

// Direct Wire-Segment Dragging, Alt+Click Arbitrary Bend Insertion & Click Handling
function phProteusWirePointerDown(ev, wireId) {
  if (!ev) return;
  if (ev.button === 1 || ev.button === 2 || _phProteusSpaceDown || phProteusToolMode === 'pan') {
    if (typeof ev.stopPropagation === 'function') ev.stopPropagation();
    if (typeof ev.preventDefault === 'function') ev.preventDefault();
    phProteusStartPan(ev);
    return;
  }
  if (ev.button !== 0) return;
  phProteusBlurActiveInput();
  if (typeof ev.stopPropagation === 'function') ev.stopPropagation();
  if (typeof ev.preventDefault === 'function') ev.preventDefault();

  const c = phProteusGetCircuit();
  const wIdx = c.wires.findIndex(w => w.id === wireId);
  if (wIdx < 0) return;
  const w = c.wires[wIdx];

  if (c.selectedPin) {
    phProteusTapWireAtEvent(ev, wireId);
    return;
  }

  const svg = phProteusGetLiveSvg(null);
  if (!svg || typeof svg.getBoundingClientRect !== 'function') {
    phProteusWireClick(ev, wireId);
    return;
  }
  phProteusCancelActiveGesture();

  const startPt = (typeof ev.clientX === 'number' && typeof ev.clientY === 'number')
    ? phProteusClientToWorld(svg, c, ev.clientX, ev.clientY)
    : phProteusWireMidpoint(
        c.nodes.find(n => n.id === w.from.nodeId),
        w.from.pinId,
        c.nodes.find(n => n.id === w.to.nodeId),
        w.to.pinId,
        wIdx
      );
  _phPrLastPointerWorld = startPt;
  const isFreeStart = phProteusIsFreeMode(ev.shiftKey);
  const hit = phProteusProjectPointOnWire(c, w, wIdx, startPt, isFreeStart);
  if (!hit) {
    phProteusWireClick(ev, wireId);
    return;
  }

  if (ev.altKey) {
    phProteusSplitWireWithBend(ev, wireId, hit.x, hit.y, true, isFreeStart);
    return;
  }

  const ptrId = ev.pointerId;
  try { if (typeof svg.setPointerCapture === 'function' && ptrId !== undefined) svg.setPointerCapture(ptrId); } catch (_) {}

  const canSlideJunction = (node, axis) => {
    if (!node || node.type !== 'JUNCTION') return false;
    const inc = c.wires.filter(x => x.from.nodeId === node.id || x.to.nodeId === node.id);
    if (inc.length !== 2) return false;
    const otherW = inc.find(x => x.id !== wireId);
    if (!otherW) return false;
    const on1 = c.nodes.find(n => n.id === otherW.from.nodeId);
    const on2 = c.nodes.find(n => n.id === otherW.to.nodeId);
    if (!on1 || !on2) return false;
    const pJ = { x: node.x + 8, y: node.y + 8 };
    const otherIdx = c.wires.indexOf(otherW);
    const pts = phProteusWirePoints(on1, otherW.from.pinId, on2, otherW.to.pinId, otherIdx);
    let adj = null;
    if (pts && pts.length >= 2) {
      adj = otherW.to.nodeId === node.id ? pts[pts.length - 2] : pts[1];
    } else {
      const otherEnd = otherW.from.nodeId === node.id ? otherW.to : otherW.from;
      const otherNode = c.nodes.find(n => n.id === otherEnd.nodeId);
      if (otherNode) {
        const pO = phProteusPinCoords(otherNode, otherEnd.pinId);
        adj = [pO.x, pO.y];
      }
    }
    if (!adj) return false;
    return axis === 'x' ? Math.abs(adj[1] - pJ.y) < 1.5 : Math.abs(adj[0] - pJ.x) < 1.5;
  };

  const dragAxis = (phProteusWireStyle === 'ortho')
    ? (hit.isHorizontal ? 'y' : (hit.isVertical ? 'x' : null))
    : null;

  _phProteusWireDrag = {
    wireId,
    startWx: startPt.x,
    startWy: startPt.y,
    dragAxis,
    moved: false,
    materialized: false,
    moveIds: [],
    origPos: {},
    touchedJunctionIds: new Set(),
    pointerId: ptrId
  };

  const materialize = (shiftKey) => {
    const wd = _phProteusWireDrag;
    if (!wd || wd.materialized) return;
    wd.materialized = true;
    phProteusPushUndo(c);
    const curWIdx = c.wires.findIndex(x => x.id === wireId);
    if (curWIdx < 0) return;
    const curW = c.wires[curWIdx];
    const n1 = c.nodes.find(n => n.id === curW.from.nodeId);
    const n2 = c.nodes.find(n => n.id === curW.to.nodeId);
    if (!n1 || !n2) return;

    const freeNow = phProteusIsFreeMode(shiftKey);
    const pts = hit.pts;
    const si = hit.segIndex;
    const A = pts[si];
    const B = pts[si + 1];
    const segLen = Math.hypot(B[0] - A[0], B[1] - A[1]);
    const dirX = segLen > 0.01 ? (B[0] - A[0]) / segLen : 0;
    const dirY = segLen > 0.01 ? (B[1] - A[1]) / segLen : 0;

    if (phProteusWireStyle === 'ortho' && wd.dragAxis) {
      let startJ = null, endJ = null;
      const newJs = [];

      if (si === 0 && canSlideJunction(n1, wd.dragAxis)) {
        startJ = n1;
      } else if (si > 0) {
        const jx = wd.dragAxis === 'y' && !freeNow ? Math.round(A[0] / PH_PR_GRID) * PH_PR_GRID : Math.round(A[0]);
        const jy = wd.dragAxis === 'x' && !freeNow ? Math.round(A[1] / PH_PR_GRID) * PH_PR_GRID : Math.round(A[1]);
        startJ = { id: phProteusNextId('j_'), type: 'JUNCTION', x: jx - 8, y: jy - 8, state: {} };
        newJs.push(startJ);
      } else if (segLen >= PH_PR_GRID * 2) {
        const rawX = A[0] + dirX * PH_PR_GRID;
        const rawY = A[1] + dirY * PH_PR_GRID;
        const jx = wd.dragAxis === 'y' && !freeNow ? Math.round(rawX / PH_PR_GRID) * PH_PR_GRID : Math.round(rawX);
        const jy = wd.dragAxis === 'x' && !freeNow ? Math.round(rawY / PH_PR_GRID) * PH_PR_GRID : Math.round(rawY);
        startJ = { id: phProteusNextId('j_'), type: 'JUNCTION', x: jx - 8, y: jy - 8, state: {} };
        newJs.push(startJ);
      }

      if (si + 1 === pts.length - 1 && canSlideJunction(n2, wd.dragAxis)) {
        endJ = n2;
      } else if (si + 1 < pts.length - 1) {
        const jx = wd.dragAxis === 'y' && !freeNow ? Math.round(B[0] / PH_PR_GRID) * PH_PR_GRID : Math.round(B[0]);
        const jy = wd.dragAxis === 'x' && !freeNow ? Math.round(B[1] / PH_PR_GRID) * PH_PR_GRID : Math.round(B[1]);
        endJ = { id: phProteusNextId('j_'), type: 'JUNCTION', x: jx - 8, y: jy - 8, state: {} };
        newJs.push(endJ);
      } else if (segLen >= PH_PR_GRID * 2) {
        const rawX = B[0] - dirX * PH_PR_GRID;
        const rawY = B[1] - dirY * PH_PR_GRID;
        const jx = wd.dragAxis === 'y' && !freeNow ? Math.round(rawX / PH_PR_GRID) * PH_PR_GRID : Math.round(rawX);
        const jy = wd.dragAxis === 'x' && !freeNow ? Math.round(rawY / PH_PR_GRID) * PH_PR_GRID : Math.round(rawY);
        endJ = { id: phProteusNextId('j_'), type: 'JUNCTION', x: jx - 8, y: jy - 8, state: {} };
        newJs.push(endJ);
      }

      if (!startJ && !endJ) {
        const mx = freeNow ? Math.round((A[0] + B[0]) / 2) : Math.round(((A[0] + B[0]) / 2) / PH_PR_GRID) * PH_PR_GRID;
        const my = freeNow ? Math.round((A[1] + B[1]) / 2) : Math.round(((A[1] + B[1]) / 2) / PH_PR_GRID) * PH_PR_GRID;
        startJ = { id: phProteusNextId('j_'), type: 'JUNCTION', x: mx - 8, y: my - 8, state: {} };
        newJs.push(startJ);
      } else if (startJ && endJ && startJ.id !== endJ.id && Math.hypot(startJ.x - endJ.x, startJ.y - endJ.y) < 4) {
        const idxDrop = newJs.indexOf(endJ);
        if (idxDrop >= 0) newJs.splice(idxDrop, 1);
        endJ = null;
      }

      if (newJs.length > 0) {
        newJs.forEach(j => c.nodes.push(j));
        const chain = [];
        let prevEnd = { ...curW.from };
        newJs.forEach(j => {
          const jEnd = { nodeId: j.id, pinId: 'J' };
          chain.push({ id: phProteusNextId('w_'), from: prevEnd, to: jEnd });
          prevEnd = { ...jEnd };
        });
        chain.push({ id: phProteusNextId('w_'), from: prevEnd, to: { ...curW.to } });
        c.wires.splice(curWIdx, 1, ...chain);
      }

      [startJ, endJ].forEach(j => {
        if (j && !wd.moveIds.includes(j.id)) {
          wd.moveIds.push(j.id);
          wd.origPos[j.id] = { x: j.x, y: j.y };
          wd.touchedJunctionIds.add(j.id);
        }
      });
    } else {
      const jNew = { id: phProteusNextId('j_'), type: 'JUNCTION', x: hit.x - 8, y: hit.y - 8, state: {} };
      c.nodes.push(jNew);
      c.wires.splice(curWIdx, 1,
        { id: phProteusNextId('w_'), from: { ...curW.from }, to: { nodeId: jNew.id, pinId: 'J' } },
        { id: phProteusNextId('w_'), from: { nodeId: jNew.id, pinId: 'J' }, to: { ...curW.to } }
      );
      wd.dragAxis = null;
      wd.moveIds = [jNew.id];
      wd.origPos[jNew.id] = { x: jNew.x, y: jNew.y };
      wd.touchedJunctionIds.add(jNew.id);
    }
    c.selectedWireId = null;
    c._wireClickPt = null;
    phProteusSetSelection(c, wd.moveIds.slice());
  };

  const onMove = (me) => {
    const wd = _phProteusWireDrag;
    if (!wd) return;
    if (wd.pointerId !== undefined && me.pointerId !== undefined && me.pointerId !== wd.pointerId) return;
    const liveSvg = phProteusGetLiveSvg(null);
    if (!liveSvg) return;
    const curPt = phProteusClientToWorld(liveSvg, c, me.clientX, me.clientY);
    _phPrLastPointerWorld = curPt;
    const dx = curPt.x - wd.startWx;
    const dy = curPt.y - wd.startWy;
    const crossed = wd.dragAxis === 'y'
      ? Math.abs(dy) > 5
      : wd.dragAxis === 'x'
        ? Math.abs(dx) > 5
        : Math.hypot(dx, dy) > 5;
    if (crossed) wd.moved = true;
    if (!wd.moved) return;
    if (!wd.materialized) materialize(me.shiftKey);

    const freeDrag = phProteusIsFreeMode(me.shiftKey);
    let anyChanged = false;
    wd.moveIds.forEach(id => {
      const nd = c.nodes.find(x => x.id === id);
      const op = wd.origPos[id];
      if (!nd || !op) return;
      let cx = op.x + 8;
      let cy = op.y + 8;
      if (wd.dragAxis === 'y') {
        cy = freeDrag ? Math.round(op.y + 8 + dy) : Math.round((op.y + 8 + dy) / PH_PR_GRID) * PH_PR_GRID;
      } else if (wd.dragAxis === 'x') {
        cx = freeDrag ? Math.round(op.x + 8 + dx) : Math.round((op.x + 8 + dx) / PH_PR_GRID) * PH_PR_GRID;
      } else {
        cx = freeDrag ? Math.round(op.x + 8 + dx) : Math.round((op.x + 8 + dx) / PH_PR_GRID) * PH_PR_GRID;
        cy = freeDrag ? Math.round(op.y + 8 + dy) : Math.round((op.y + 8 + dy) / PH_PR_GRID) * PH_PR_GRID;
      }
      const nx = cx - 8, ny = cy - 8;
      if (nx !== nd.x || ny !== nd.y) {
        nd.x = nx;
        nd.y = ny;
        anyChanged = true;
      }
    });
    if (anyChanged || wd.moveIds.length) phProteusRefreshSvgOnly(true);
  };

  const cleanup = () => {
    if (typeof window !== 'undefined') {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onCancel);
    }
    const sEl = phProteusGetLiveSvg(null);
    if (sEl) {
      try { if (typeof sEl.releasePointerCapture === 'function' && ptrId !== undefined) sEl.releasePointerCapture(ptrId); } catch (_) {}
    }
    _phProteusWireDrag = null;
    if (_phPrCancelGesture === cleanup) _phPrCancelGesture = null;
  };

  const onCancel = () => {
    cleanup();
    phProteusRefreshLive(true);
  };

  const onUp = (ue) => {
    const wd = _phProteusWireDrag;
    if (wd && wd.pointerId !== undefined && ue && ue.pointerId !== undefined && ue.pointerId !== wd.pointerId) return;
    const wasMoved = !!(wd && wd.moved);
    const touchedIds = wd ? new Set(wd.touchedJunctionIds) : new Set();
    cleanup();
    if (wasMoved) {
      c.wires.forEach(xw => {
        if (touchedIds.has(xw.from.nodeId) || touchedIds.has(xw.to.nodeId)) {
          const nA = c.nodes.find(n => n.id === xw.from.nodeId);
          const nB = c.nodes.find(n => n.id === xw.to.nodeId);
          if (nA && nA.type === 'JUNCTION') touchedIds.add(nA.id);
          if (nB && nB.type === 'JUNCTION') touchedIds.add(nB.id);
        }
      });
      phProteusMergeCollinearJunctions(c, touchedIds);
      c.selectedWireId = null;
      c._wireClickPt = null;
      c.presetKey = 'custom';
      phProteusScheduleDraftSave(null, c);
      phProteusRefreshLive(false);
      return;
    }
    phProteusWireClick(ev, wireId, hit);
  };

  _phPrCancelGesture = cleanup;
  if (typeof window !== 'undefined') {
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onCancel);
  }
}

// Smooth Single or Multi-Node SVG Dragging (in world coordinates, persistent SVG!)
function phProteusStartDrag(ev, nodeId) {
  if (!ev) return;
  if (ev.button === 1 || ev.button === 2 || _phProteusSpaceDown || phProteusToolMode === 'pan') {
    if (typeof ev.stopPropagation === 'function') ev.stopPropagation();
    if (typeof ev.preventDefault === 'function') ev.preventDefault();
    phProteusStartPan(ev);
    return;
  }
  if (ev.button !== 0) return;
  phProteusBlurActiveInput();
  if (typeof ev.stopPropagation === 'function') ev.stopPropagation();
  if (typeof ev.preventDefault === 'function') ev.preventDefault();

  const svg = phProteusGetLiveSvg(null);
  if (!svg || typeof svg.getBoundingClientRect !== 'function') return;
  phProteusCancelActiveGesture();
  const c = phProteusGetCircuit();
  const node = c.nodes.find(n => n.id === nodeId);
  if (!node) return;
  // If user is currently holding a wire and clicks a JUNCTION dot, plug the wire straight into it!
  if (node.type === 'JUNCTION' && c.selectedPin) {
    phProteusPinClick(ev, nodeId, 'J');
    return;
  }
  // Alt+Drag on a JUNCTION directly pulls a branch wire out of it!
  if (node.type === 'JUNCTION' && !c.selectedPin && ev.altKey) {
    phProteusPullWireFromJunction(ev, nodeId);
    return;
  }

  c.selectedWireId = null;
  c._wireClickPt = null;
  let curSel = phProteusGetSelectedIds(c);
  let shiftToggleId = null;
  if (ev.shiftKey) {
    if (curSel.includes(nodeId)) {
      // Delay deselect to onUp (if !moved) so Shift+drag on an already-selected IC works smoothly in free mode!
      shiftToggleId = nodeId;
    } else {
      curSel = [...curSel, nodeId];
      phProteusSetSelection(c, curSel);
    }
  } else if (!curSel.includes(nodeId)) {
    curSel = [nodeId];
    phProteusSetSelection(c, curSel);
  }

  const startPt = phProteusClientToWorld(svg, c, ev.clientX, ev.clientY);
  _phPrLastPointerWorld = startPt;
  const origPos = {};
  curSel.forEach(id => {
    const nd = c.nodes.find(x => x.id === id);
    if (nd) origPos[id] = { x: nd.x, y: nd.y };
  });

  const ptrId = ev.pointerId;
  try { if (typeof svg.setPointerCapture === 'function' && ptrId !== undefined) svg.setPointerCapture(ptrId); } catch (_) {}

  const applyAt = (curPt, shiftHeld) => {
    if (!_phProteusDrag || !curPt) return;
    _phProteusDrag.lastCurPt = curPt;
    const dx = curPt.x - _phProteusDrag.startWx;
    const dy = curPt.y - _phProteusDrag.startWy;
    if (Math.abs(dx) > 3 || Math.abs(dy) > 3) _phProteusDrag.moved = true;
    if (!_phProteusDrag.moved) return;
    if (!_phProteusDrag.undoSaved) {
      if (_phPrWireTrail.length > 0 || c.selectedPin) phProteusCancelWireHold();
      phProteusPushUndo(c);
      _phProteusDrag.undoSaved = true;
    }
    const freeDrag = phProteusIsFreeMode(shiftHeld);
    let anyPosChanged = false;
    _phProteusDrag.ids.forEach(id => {
      const nd = c.nodes.find(x => x.id === id);
      const op = _phProteusDrag.origPos[id];
      if (!nd || !op) return;
      let nx, ny;
      if (freeDrag) {
        nx = Math.round(op.x + dx);
        ny = Math.round(op.y + dy);
      } else if (nd.type === 'JUNCTION') {
        const cx = Math.round((op.x + 8 + dx) / PH_PR_GRID) * PH_PR_GRID;
        const cy = Math.round((op.y + 8 + dy) / PH_PR_GRID) * PH_PR_GRID;
        nx = cx - 8;
        ny = cy - 8;
      } else {
        nx = Math.round((op.x + dx) / PH_PR_GRID) * PH_PR_GRID;
        ny = Math.round((op.y + dy) / PH_PR_GRID) * PH_PR_GRID;
      }
      if (nx !== nd.x || ny !== nd.y) {
        nd.x = nx;
        nd.y = ny;
        anyPosChanged = true;
      }
    });
    if (anyPosChanged) phProteusRefreshSvgOnly(true);
  };

  _phProteusDrag = {
    startWx: startPt.x,
    startWy: startPt.y,
    lastCurPt: startPt,
    origPos,
    ids: curSel.slice(),
    moved: false,
    undoSaved: false,
    shiftToggleId,
    applyAt,
    pointerId: ptrId
  };

  const onMove = (me) => {
    if (!_phProteusDrag) return;
    if (_phProteusDrag.pointerId !== undefined && me.pointerId !== undefined && me.pointerId !== _phProteusDrag.pointerId) return;
    const liveSvg = phProteusGetLiveSvg(null);
    if (!liveSvg) return;
    const curPt = phProteusClientToWorld(liveSvg, c, me.clientX, me.clientY);
    _phPrLastPointerWorld = curPt;
    applyAt(curPt, me.shiftKey);
  };

  const cleanup = () => {
    if (typeof window !== 'undefined') {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onCancel);
    }
    const sEl = phProteusGetLiveSvg(null);
    if (sEl) {
      try { if (typeof sEl.releasePointerCapture === 'function' && ptrId !== undefined) sEl.releasePointerCapture(ptrId); } catch (_) {}
    }
    _phProteusDrag = null;
    if (_phPrCancelGesture === cleanup) _phPrCancelGesture = null;
  };

  const onCancel = () => {
    cleanup();
    phProteusRefreshLive(true);
  };

  const onUp = (ue) => {
    if (_phProteusDrag && _phProteusDrag.pointerId !== undefined && ue && ue.pointerId !== undefined && ue.pointerId !== _phProteusDrag.pointerId) return;
    const wasMoved = !!(_phProteusDrag && _phProteusDrag.moved);
    const shiftToggleId = _phProteusDrag ? _phProteusDrag.shiftToggleId : null;
    const draggedIds = _phProteusDrag ? _phProteusDrag.ids.slice() : [nodeId];
    cleanup();
    if (wasMoved) {
      _phPrLastNodeClick = { id: null, ts: 0 };
      const candIds = new Set();
      draggedIds.forEach(id => candIds.add(id));
      c.wires.forEach(xw => {
        if (candIds.has(xw.from.nodeId) || candIds.has(xw.to.nodeId)) {
          const nA = c.nodes.find(x => x.id === xw.from.nodeId);
          const nB = c.nodes.find(x => x.id === xw.to.nodeId);
          if (nA && nA.type === 'JUNCTION') candIds.add(nA.id);
          if (nB && nB.type === 'JUNCTION') candIds.add(nB.id);
        }
      });
      const merged = phProteusMergeCollinearJunctions(c, candIds);
      phProteusScheduleDraftSave(null, c);
      phProteusRefreshLive(merged === 0);
      return;
    }
    if (shiftToggleId) {
      const nextSel = phProteusGetSelectedIds(c).filter(id => id !== shiftToggleId);
      phProteusSetSelection(c, nextSel);
      phProteusRefreshLive(true);
      return;
    }
    if (node.type === 'JUNCTION' && !(ue && ue.shiftKey) && phProteusGetSelectedIds(c).length === 1) {
      _phPrLastNodeClick = { id: null, ts: 0 };
      _phPrWireTrail = [];
      _phPrWireUndoPushed = false;
      c.selectedPin = { nodeId, pinId: 'J' };
      c.selectedWireId = null;
      _phPrLastBendTs = Date.now();
      phProteusRefreshLive(true);
      const liveSvg = phProteusGetLiveSvg(null);
      const cx = ue && typeof ue.clientX === 'number' ? ue.clientX : ev.clientX;
      const cy = ue && typeof ue.clientY === 'number' ? ue.clientY : ev.clientY;
      if (liveSvg && typeof cx === 'number' && typeof cy === 'number') {
        const pt = phProteusClientToWorld(liveSvg, c, cx, cy);
        _phPrLastPointerWorld = pt;
        phProteusUpdatePreviewWireAt(c, pt, phProteusIsFreeMode(ue && ue.shiftKey));
      }
      return;
    }
    const now = Date.now();
    const isDbl = (ev && Number(ev.detail) >= 2) || (_phPrLastNodeClick.id === nodeId && (now - _phPrLastNodeClick.ts) < 400);
    if (isDbl) {
      _phPrLastNodeClick = { id: null, ts: 0 };
      if (node.type === 'JUNCTION') {
        c.selectedPin = { nodeId, pinId: 'J' };
        c.selectedWireId = null;
        phProteusRefreshLive(true);
      } else if (typeof phProteusOpenPropModal === 'function') {
        phProteusRefreshLive(true);
        phProteusOpenPropModal(nodeId);
      }
      return;
    }
    _phPrLastNodeClick = { id: nodeId, ts: now };
    phProteusRefreshLive(true);
  };

  _phPrCancelGesture = cleanup;
  if (typeof window !== 'undefined') {
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onCancel);
  }
}

function phProteusAttachSvgEvents() {
  const svg = document.getElementById('phProteusSvg');
  if (!svg || svg.dataset?.phWheelBound === '1') return;
  if (svg.dataset) svg.dataset.phWheelBound = '1';
  _phPrPointers.clear();
  _phPrPinch = null;
  if (typeof svg.addEventListener === 'function') {
    svg.addEventListener('wheel', (e) => {
      e.preventDefault();
      const factor = e.deltaY < 0 ? 1.12 : (1 / 1.12);
      phProteusZoomAt(factor, e.clientX, e.clientY);
    }, { passive: false });

    svg.addEventListener('pointerdown', (e) => {
      if (e.pointerType !== 'touch') return;
      _phPrPointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (_phPrPointers.size === 2) {
        phProteusCancelActiveGesture();
        const pts = Array.from(_phPrPointers.values());
        const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
        _phPrPinch = { dist: Math.max(10, dist) };
      }
    }, { capture: true });
    svg.addEventListener('pointermove', (e) => {
      if (e.pointerType !== 'touch' || !_phPrPointers.has(e.pointerId)) return;
      _phPrPointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (_phPrPointers.size === 2 && _phPrPinch) {
        const pts = Array.from(_phPrPointers.values());
        const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
        const midX = (pts[0].x + pts[1].x) / 2;
        const midY = (pts[0].y + pts[1].y) / 2;
        const ratio = dist / Math.max(10, _phPrPinch.dist);
        if (Math.abs(ratio - 1) > 0.025) {
          phProteusZoomAt(ratio, midX, midY);
          _phPrPinch.dist = Math.max(10, dist);
        }
      }
    });
    const clearTouchPtr = (e) => {
      if (e.pointerType !== 'touch') return;
      _phPrPointers.delete(e.pointerId);
      if (_phPrPointers.size < 2) _phPrPinch = null;
    };
    svg.addEventListener('pointerup', clearTouchPtr);
    svg.addEventListener('pointercancel', clearTouchPtr);
  }
}

function phProteusRoundedOrthoPath(pts, radius = 5) {
  if (!Array.isArray(pts) || pts.length < 2) return '';
  // Remove consecutive duplicate points & collinear intermediate points
  const dedup = [];
  pts.forEach(p => {
    const x = Math.round(p[0] * 10) / 10;
    const y = Math.round(p[1] * 10) / 10;
    const prev = dedup[dedup.length - 1];
    if (!prev || Math.hypot(x - prev[0], y - prev[1]) > 0.5) dedup.push([x, y]);
  });
  if (dedup.length < 2) return '';
  const clean = [dedup[0]];
  for (let i = 1; i < dedup.length - 1; i++) {
    const a = clean[clean.length - 1], b = dedup[i], c = dedup[i + 1];
    const sameX = Math.abs(a[0] - b[0]) < 0.5 && Math.abs(b[0] - c[0]) < 0.5;
    const sameY = Math.abs(a[1] - b[1]) < 0.5 && Math.abs(b[1] - c[1]) < 0.5;
    if (!sameX && !sameY) clean.push(b);
  }
  clean.push(dedup[dedup.length - 1]);
  if (clean.length === 2) return `M ${clean[0][0]} ${clean[0][1]} L ${clean[1][0]} ${clean[1][1]}`;
  let d = `M ${clean[0][0]} ${clean[0][1]}`;
  for (let i = 1; i < clean.length - 1; i++) {
    const a = clean[i - 1], b = clean[i], c = clean[i + 1];
    const d1 = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const d2 = Math.hypot(c[0] - b[0], c[1] - b[1]);
    const r = Math.min(radius, d1 / 2, d2 / 2);
    if (r < 0.8) {
      d += ` L ${b[0]} ${b[1]}`;
      continue;
    }
    const p1x = (b[0] - ((b[0] - a[0]) / d1) * r).toFixed(1);
    const p1y = (b[1] - ((b[1] - a[1]) / d1) * r).toFixed(1);
    const p2x = (b[0] + ((c[0] - b[0]) / d2) * r).toFixed(1);
    const p2y = (b[1] + ((c[1] - b[1]) / d2) * r).toFixed(1);
    d += ` L ${p1x} ${p1y} Q ${b[0]} ${b[1]} ${p2x} ${p2y}`;
  }
  const last = clean[clean.length - 1];
  d += ` L ${last[0]} ${last[1]}`;
  return d;
}

function phProteusWirePoints(n1, p1Id, n2, p2Id, wireIdx = 0) {
  const p1 = phProteusPinCoords(n1, p1Id);
  const p2 = phProteusPinCoords(n2, p2Id);
  if (phProteusWireStyle !== 'ortho') return null;

  const isJ1 = n1.type === 'JUNCTION';
  const isJ2 = n2.type === 'JUNCTION';
  const m1 = PH_PROTEUS_MODELS[n1.type] || { w: 120, h: 80, pins: [] };
  const m2 = PH_PROTEUS_MODELS[n2.type] || { w: 120, h: 80, pins: [] };
  const pin1 = m1.pins.find(p => p.id === p1Id);
  const pin2 = m2.pins.find(p => p.id === p2Id);
  const s1 = pin1 ? pin1.side : 'R';
  const s2 = pin2 ? pin2.side : 'L';

  // Junction-aware clean Manhattan routing (allows user to freely position corners & T-taps!)
  if (isJ1 && isJ2) {
    if (Math.abs(p1.x - p2.x) < 1 || Math.abs(p1.y - p2.y) < 1) return [[p1.x, p1.y], [p2.x, p2.y]];
    return [[p1.x, p1.y], [p2.x, p1.y], [p2.x, p2.y]];
  }
  if (!isJ1 && isJ2) {
    const exitOk = (s1 === 'R' && p2.x >= p1.x + 6) || (s1 === 'L' && p2.x <= p1.x - 6);
    if (exitOk) return [[p1.x, p1.y], [p2.x, p1.y], [p2.x, p2.y]];
    const sx1 = p1.x + (s1 === 'R' ? 18 : -18);
    return [[p1.x, p1.y], [sx1, p1.y], [sx1, p2.y], [p2.x, p2.y]];
  }
  if (isJ1 && !isJ2) {
    const entryOk = (s2 === 'L' && p1.x <= p2.x - 6) || (s2 === 'R' && p1.x >= p2.x + 6);
    if (entryOk) return [[p1.x, p1.y], [p1.x, p2.y], [p2.x, p2.y]];
    const sx2 = p2.x + (s2 === 'R' ? 18 : -18);
    return [[p1.x, p1.y], [sx2, p1.y], [sx2, p2.y], [p2.x, p2.y]];
  }

  const stub = 20;
  const sx1 = p1.x + (s1 === 'R' ? stub : -stub);
  const sx2 = p2.x + (s2 === 'R' ? stub : -stub);
  const stagger = ((wireIdx % 5) - 2) * 6;

  // Case 1: Same-side pins — route outside unless a horizontal leg would cross the opposite body
  if (s1 === s2) {
    const busX = s1 === 'R'
      ? Math.max(sx1, sx2) + (wireIdx % 4) * 7
      : Math.min(sx1, sx2) - (wireIdx % 4) * 7;
    const hSegHitsBox = (xa, xb, y, n, m) => {
      const lo = Math.min(xa, xb), hi = Math.max(xa, xb);
      return hi > n.x + 2 && lo < n.x + m.w - 2 && y >= n.y - 4 && y <= n.y + m.h + 16;
    };
    const crossesBody = hSegHitsBox(p1.x, busX, p1.y, n2, m2) || hSegHitsBox(p2.x, busX, p2.y, n1, m1);
    if (!crossesBody) return [[p1.x, p1.y], [busX, p1.y], [busX, p2.y], [p2.x, p2.y]];
  }

  // Case 2: Forward clean path
  const isForward = (s1 === 'R' && sx1 <= sx2) || (s1 === 'L' && sx1 >= sx2);
  if (isForward) {
    if (Math.abs(p1.y - p2.y) < 1) return [[p1.x, p1.y], [p2.x, p2.y]];
    const lo = Math.min(sx1, sx2), hi = Math.max(sx1, sx2);
    const midX = Math.max(lo, Math.min(hi, Math.round((sx1 + sx2) / 2) + stagger));
    return [[p1.x, p1.y], [midX, p1.y], [midX, p2.y], [p2.x, p2.y]];
  }

  // Case 3: Back-loop / feedback wire — route through open vertical gap or around top/bottom of IC bodies
  const top1 = n1.y, bot1 = n1.y + m1.h + 16;
  const top2 = n2.y, bot2 = n2.y + m2.h + 16;
  const lane = (wireIdx % 4) * 8;
  let routeY;
  if (bot1 + 16 <= top2) {
    routeY = Math.round((bot1 + top2) / 2) + (lane - 12) * 0.5;
  } else if (bot2 + 16 <= top1) {
    routeY = Math.round((bot2 + top1) / 2) + (lane - 12) * 0.5;
  } else {
    const aboveY = Math.min(top1, top2) - 18 - lane;
    const belowY = Math.max(bot1, bot2) + 12 + lane;
    const midPinY = (p1.y + p2.y) / 2;
    routeY = Math.abs(midPinY - aboveY) <= Math.abs(belowY - midPinY) ? aboveY : belowY;
  }
  return [
    [p1.x, p1.y],
    [sx1, p1.y],
    [sx1, routeY],
    [sx2, routeY],
    [sx2, p2.y],
    [p2.x, p2.y]
  ];
}

function phProteusWireMidpoint(n1, p1Id, n2, p2Id, wireIdx = 0) {
  const pts = phProteusWirePoints(n1, p1Id, n2, p2Id, wireIdx);
  if (pts && pts.length >= 2) {
    let total = 0;
    const segs = [];
    for (let i = 0; i < pts.length - 1; i++) {
      const len = Math.hypot(pts[i + 1][0] - pts[i][0], pts[i + 1][1] - pts[i][1]);
      segs.push({ a: pts[i], b: pts[i + 1], len });
      total += len;
    }
    let half = total / 2;
    for (const s of segs) {
      if (half <= s.len && s.len > 0.1) {
        const t = half / s.len;
        return { x: s.a[0] + (s.b[0] - s.a[0]) * t, y: s.a[1] + (s.b[1] - s.a[1]) * t };
      }
      half -= s.len;
    }
  }
  const p1 = phProteusPinCoords(n1, p1Id);
  const p2 = phProteusPinCoords(n2, p2Id);
  return { x: (p1.x + p2.x) / 2, y: (p1.y + p2.y) / 2 };
}

function phProteusWirePath(n1, p1Id, n2, p2Id, wireIdx = 0) {
  const p1 = phProteusPinCoords(n1, p1Id);
  const p2 = phProteusPinCoords(n2, p2Id);
  if (phProteusWireStyle !== 'ortho') {
    if (n1.type === 'JUNCTION' && n2.type === 'JUNCTION') {
      return `M ${p1.x} ${p1.y} L ${p2.x} ${p2.y}`;
    }
    const mx = Math.round((p1.x + p2.x) / 2);
    return `M ${p1.x} ${p1.y} C ${mx} ${p1.y}, ${mx} ${p2.y}, ${p2.x} ${p2.y}`;
  }
  const pts = phProteusWirePoints(n1, p1Id, n2, p2Id, wireIdx);
  return phProteusRoundedOrthoPath(pts);
}

function phProteusRenderSceneInnerHtml(c) {
  const v = phProteusEnsureView(c);
  const vw = PH_PR_BASE_W / v.zoom;
  const vh = PH_PR_BASE_H / v.zoom;
  const selSet = new Set(phProteusGetSelectedIds(c));

  // Count incident wires per pin (for solder junction dots) & find highlighted net root
  const wireCountByPin = {};
  c.wires.forEach(w => {
    if (!w || !w.from || !w.to) return;
    const k1 = `${w.from.nodeId}:${w.from.pinId}`;
    const k2 = `${w.to.nodeId}:${w.to.pinId}`;
    wireCountByPin[k1] = (wireCountByPin[k1] || 0) + 1;
    wireCountByPin[k2] = (wireCountByPin[k2] || 0) + 1;
  });
  let hlRoot = null;
  if (c.selectedWireId) {
    const sw = c.wires.find(w => w.id === c.selectedWireId);
    if (sw) hlRoot = c.pinRoots ? c.pinRoots[`${sw.from.nodeId}:${sw.from.pinId}`] : null;
  } else if (c.selectedPin) {
    hlRoot = c.pinRoots ? c.pinRoots[`${c.selectedPin.nodeId}:${c.selectedPin.pinId}`] : null;
  }

  const wiresSvg = c.wires.map((w, wIdx) => {
    const n1 = c.nodes.find(n => n.id === w.from.nodeId);
    const n2 = c.nodes.find(n => n.id === w.to.nodeId);
    if (!n1 || !n2) return '';
    const k = `${w.from.nodeId}:${w.from.pinId}`;
    const val = c.pinValues[k];
    const meta = c.pinMeta ? c.pinMeta[k] : null;
    const col = phProteusWireColor(val, meta);
    const d = phProteusWirePath(n1, w.from.pinId, n2, w.to.pinId, wIdx);
    const isSelWire = c.selectedWireId === w.id;
    const isNetHl = !!(hlRoot && c.pinRoots && c.pinRoots[k] === hlRoot);
    const active = val === 1 || val === 'ERR' || meta?.mode === 'vcc' || meta?.mode === 'vcc12' || meta?.mode === 'vee12' || meta?.mode === 'pullup' || (meta?.mode === 'analog' && Math.abs(meta.volts) > 0.2) || (typeof val === 'number' && !meta && Math.abs(val) > 0.2);
    const swW = isSelWire ? 3.8 : val === 'ERR' ? 3.5 : active ? 2.8 : 1.8;
    const halo = isNetHl
      ? `<path d="${d}" fill="none" stroke="${isSelWire ? '#ffffff' : '#38bdf8'}" stroke-opacity="${isSelWire ? '0.52' : '0.34'}" stroke-width="${isSelWire ? 9 : 7}" stroke-linecap="round" pointer-events="none"/>`
      : '';
    const bendHandle = isSelWire ? (() => {
      const handlePt = (c._wireClickPt && c._wireClickPt.wireId === w.id && Number.isFinite(c._wireClickPt.x) && Number.isFinite(c._wireClickPt.y))
        ? c._wireClickPt
        : phProteusWireMidpoint(n1, w.from.pinId, n2, w.to.pinId, wIdx);
      const mx = handlePt.x.toFixed(1), my = handlePt.y.toFixed(1);
      return `
        <g class="cursor-grab" onpointerdown="phProteusSplitWireWithBend(event,'${phPrEsc(w.id)}',${mx},${my},true)" onclick="event.stopPropagation()">
          <title>Kéo hoặc bấm để đặt điểm bẻ góc / ngã rẽ chữ T ngay tại vị trí vừa bấm</title>
          <circle cx="${mx}" cy="${my}" r="11" fill="transparent"/>
          <circle cx="${mx}" cy="${my}" r="7" fill="#0c4a6e" stroke="#38bdf8" stroke-width="1.6"/>
          <text x="${mx}" y="${(handlePt.y + 3.5).toFixed(1)}" text-anchor="middle" fill="#e0f2fe" font-size="11" font-weight="bold" pointer-events="none">+</text>
        </g>
      `;
    })() : '';
    return `
      <g class="cursor-pointer" onpointerdown="phProteusWirePointerDown(event,'${phPrEsc(w.id)}')" onclick="event.stopPropagation()">
        <title>Kéo trực tiếp đoạn dây để dời vị trí • Bấm bất kỳ đâu rồi bấm (+) hoặc Alt+Click để đặt điểm bẻ góc ngay tại đó • Đang cầm dây: bấm để cắm nhánh chữ T • Del hoặc nháy đúp để xóa (${phPrEsc(w.from.nodeId)}.${phPrEsc(w.from.pinId)} ↔ ${phPrEsc(w.to.nodeId)}.${phPrEsc(w.to.pinId)} = ${phProteusFormatVal(val, meta)})</title>
        <path d="${d}" fill="none" stroke="transparent" stroke-width="12"/>
        ${halo}
        <path d="${d}" fill="none" stroke="${col}" stroke-width="${swW}" ${val === 'Z' ? 'stroke-dasharray="5 4"' : ''} class="${active ? 'ph-wire-flow' : ''}"/>
      </g>
      ${bendHandle}
    `;
  }).join('');

  const nodesSvg = c.nodes.map(n => {
    const m = PH_PROTEUS_MODELS[n.type];
    if (!m) return '';
    const isSel = selSet.has(n.id);
    if (n.type === 'JUNCTION') {
      const cx = n.x + 8, cy = n.y + 8;
      const pk = `${n.id}:J`;
      const val = c.pinValues[pk];
      const meta = c.pinMeta ? c.pinMeta[pk] : null;
      const pCol = phProteusWireColor(val, meta);
      const incCount = wireCountByPin[pk] || 0;
      const isWiringFrom = c.selectedPin && c.selectedPin.nodeId === n.id;
      const isPinNetHl = !!(hlRoot && c.pinRoots && c.pinRoots[pk] === hlRoot);
      const canTapNow = !!(c.selectedPin && c.selectedPin.nodeId !== n.id);
      const rCore = isWiringFrom ? 6.5 : incCount >= 3 ? 5.5 : 4.5;
      return `
        <g class="${canTapNow ? 'cursor-crosshair' : 'cursor-grab'}" onpointerdown="phProteusStartDrag(event,'${n.id}')">
          <title>Điểm bẻ góc / Nối nhánh (${incCount} dây • ${phProteusFormatVal(val, meta)}) — Bấm 1 lần để kéo dây nhánh mới • Kéo chấm tròn để dời góc • Alt+Kéo (hoặc kéo nút ↗) để rút dây trực tiếp</title>
          <circle cx="${cx}" cy="${cy}" r="13" fill="transparent"/>
          ${canTapNow ? `<circle cx="${cx}" cy="${cy}" r="9.5" fill="rgba(56,189,248,0.12)" stroke="#38bdf8" stroke-width="1.3" stroke-dasharray="3 2" pointer-events="none"/>` : ''}
          ${(isSel || isPinNetHl) ? `<circle cx="${cx}" cy="${cy}" r="8.5" fill="none" stroke="${isSel ? '#38bdf8' : '#7dd3fc'}" stroke-width="1.8" pointer-events="none"/>` : ''}
          <circle cx="${cx}" cy="${cy}" r="${rCore}" fill="${isWiringFrom ? '#38bdf8' : pCol}" stroke="${isSel || isWiringFrom ? '#ffffff' : '#0f172a'}" stroke-width="1.6"/>
        </g>
        ${isSel && !c.selectedPin ? `
          <g class="cursor-crosshair" onpointerdown="phProteusPullWireFromJunction(event,'${n.id}')" onclick="event.stopPropagation()">
            <title>Kéo dây trực tiếp ra từ điểm bẻ góc này</title>
            <circle cx="${cx + 15}" cy="${cy - 15}" r="10" fill="transparent"/>
            <circle cx="${cx + 15}" cy="${cy - 15}" r="6.5" fill="#0284c7" stroke="#e0f2fe" stroke-width="1.3"/>
            <text x="${cx + 15}" y="${cy - 11.5}" text-anchor="middle" fill="#ffffff" font-size="9" font-weight="bold" pointer-events="none">↗</text>
          </g>
        ` : ''}
      `;
    }
    const note = c.nodeNotes[n.id] || '';
    const isErr = m.pins.some(p => c.pinValues[`${n.id}:${p.id}`] === 'ERR');
    const bodyFill = n.type === 'VCC_5V' ? '#241019'
      : n.type === 'VCC_12V' ? '#23180c'
        : n.type === 'VEE_N12V' ? '#1c1028'
          : n.type === 'PULL_UP' ? '#0c201b'
            : (n.type === 'GND' || n.type === 'PULL_DOWN') ? '#0f172a'
              : '#131b2b';
    const borderCol = isErr ? '#ef4444'
      : isSel ? '#38bdf8'
        : n.type === 'VCC_5V' ? '#fb7185'
          : n.type === 'VCC_12V' ? '#fb923c'
            : n.type === 'VEE_N12V' ? '#c084fc'
              : n.type === 'PULL_UP' ? '#34d399'
                : n.type === 'PULL_DOWN' ? '#64748b'
                  : n.type === 'GND' ? '#94a3b8'
                    : (m.kind === 'source' ? '#f59e0b' : m.kind === 'probe' ? '#10b981' : '#475569');

    let extraUi = '';
    if (n.type === 'VCC_5V') {
      const cx = n.x + 24, topY = n.y + 24;
      extraUi = `
        <line x1="${cx - 11}" y1="${topY}" x2="${cx + 11}" y2="${topY}" stroke="#fb7185" stroke-width="2.6" stroke-linecap="round" pointer-events="none"/>
        <polygon points="${cx},${topY - 6} ${cx - 6},${topY} ${cx + 6},${topY}" fill="#fb7185" pointer-events="none"/>
        <line x1="${cx}" y1="${topY}" x2="${cx}" y2="${topY + 13}" stroke="#fb7185" stroke-width="2.2" stroke-linecap="round" pointer-events="none"/>
        <circle cx="${cx}" cy="${topY + 15}" r="2.5" fill="#fda4af" pointer-events="none"/>
      `;
    } else if (n.type === 'VCC_12V') {
      const cx = n.x + 24, topY = n.y + 24;
      extraUi = `
        <line x1="${cx - 11}" y1="${topY}" x2="${cx + 11}" y2="${topY}" stroke="#fb923c" stroke-width="2.6" stroke-linecap="round" pointer-events="none"/>
        <polygon points="${cx},${topY - 6} ${cx - 6},${topY} ${cx + 6},${topY}" fill="#fb923c" pointer-events="none"/>
        <line x1="${cx}" y1="${topY}" x2="${cx}" y2="${topY + 13}" stroke="#fb923c" stroke-width="2.2" stroke-linecap="round" pointer-events="none"/>
        <circle cx="${cx}" cy="${topY + 15}" r="2.5" fill="#fed7aa" pointer-events="none"/>
      `;
    } else if (n.type === 'VEE_N12V') {
      const cx = n.x + 24, topY = n.y + 19;
      extraUi = `
        <circle cx="${cx}" cy="${topY + 1}" r="2.5" fill="#e9d5ff" pointer-events="none"/>
        <line x1="${cx}" y1="${topY + 3}" x2="${cx}" y2="${topY + 15}" stroke="#c084fc" stroke-width="2.2" stroke-linecap="round" pointer-events="none"/>
        <line x1="${cx - 11}" y1="${topY + 15}" x2="${cx + 11}" y2="${topY + 15}" stroke="#c084fc" stroke-width="2.6" stroke-linecap="round" pointer-events="none"/>
        <polygon points="${cx},${topY + 21} ${cx - 6},${topY + 15} ${cx + 6},${topY + 15}" fill="#c084fc" pointer-events="none"/>
      `;
    } else if (n.type === 'GND') {
      const cx = n.x + 24, topY = n.y + 19;
      extraUi = `
        <line x1="${cx}" y1="${topY}" x2="${cx}" y2="${topY + 9}" stroke="#cbd5e1" stroke-width="2.2" stroke-linecap="round" pointer-events="none"/>
        <line x1="${cx - 12}" y1="${topY + 9}" x2="${cx + 12}" y2="${topY + 9}" stroke="#cbd5e1" stroke-width="2.3" stroke-linecap="round" pointer-events="none"/>
        <line x1="${cx - 8}" y1="${topY + 14}" x2="${cx + 8}" y2="${topY + 14}" stroke="#94a3b8" stroke-width="2" stroke-linecap="round" pointer-events="none"/>
        <line x1="${cx - 4}" y1="${topY + 19}" x2="${cx + 4}" y2="${topY + 19}" stroke="#64748b" stroke-width="1.8" stroke-linecap="round" pointer-events="none"/>
      `;
    } else if (n.type === 'PULL_UP') {
      const cx = n.x + 24, topY = n.y + 18;
      extraUi = `
        <line x1="${cx - 9}" y1="${topY}" x2="${cx + 9}" y2="${topY}" stroke="#fb7185" stroke-width="2.2" stroke-linecap="round" pointer-events="none"/>
        <polyline points="${cx},${topY} ${cx},${topY + 4} ${cx - 5},${topY + 7} ${cx + 5},${topY + 11} ${cx - 5},${topY + 15} ${cx + 5},${topY + 19} ${cx},${topY + 22} ${cx},${topY + 26}" fill="none" stroke="#34d399" stroke-width="1.9" stroke-linejoin="round" stroke-linecap="round" pointer-events="none"/>
        <circle cx="${cx}" cy="${topY + 26}" r="2.2" fill="#6ee7b7" pointer-events="none"/>
      `;
    } else if (n.type === 'PULL_DOWN') {
      const cx = n.x + 24, topY = n.y + 18;
      extraUi = `
        <circle cx="${cx}" cy="${topY + 1}" r="2.2" fill="#cbd5e1" pointer-events="none"/>
        <polyline points="${cx},${topY + 2} ${cx},${topY + 5} ${cx - 5},${topY + 8} ${cx + 5},${topY + 12} ${cx - 5},${topY + 16} ${cx},${topY + 19} ${cx},${topY + 22}" fill="none" stroke="#94a3b8" stroke-width="1.9" stroke-linejoin="round" stroke-linecap="round" pointer-events="none"/>
        <line x1="${cx - 9}" y1="${topY + 22}" x2="${cx + 9}" y2="${topY + 22}" stroke="#cbd5e1" stroke-width="2" stroke-linecap="round" pointer-events="none"/>
        <line x1="${cx - 5}" y1="${topY + 26}" x2="${cx + 5}" y2="${topY + 26}" stroke="#64748b" stroke-width="1.7" stroke-linecap="round" pointer-events="none"/>
      `;
    } else if (n.type === 'INPUT_BIT') {
      const on = !!n.state.val;
      extraUi = `<rect x="${n.x + 10}" y="${n.y + 19}" width="44" height="20" rx="5" fill="${on ? '#059669' : '#1e293b'}" class="cursor-pointer" onpointerdown="event.stopPropagation()" onclick="phProteusNodeAction(event,'${n.id}','toggleBit')"/><text x="${n.x + 32}" y="${n.y + 33}" text-anchor="middle" fill="#fff" font-size="11" font-family="monospace" font-weight="bold" pointer-events="none">${on ? '1' : '0'}</text>`;
    } else if (n.type === 'INPUT_4BIT') {
      extraUi = `
        <rect x="${n.x + 10}" y="${n.y + 52}" width="26" height="20" rx="4" fill="#1e293b" stroke="#475569" class="cursor-pointer" onpointerdown="event.stopPropagation()" onclick="phProteusNodeAction(event,'${n.id}','step4',-1)"/><text x="${n.x + 23}" y="${n.y + 66}" text-anchor="middle" fill="#fff" font-size="11" font-family="monospace" pointer-events="none">-1</text>
        <rect x="${n.x + 42}" y="${n.y + 52}" width="26" height="20" rx="4" fill="#1e293b" stroke="#475569" class="cursor-pointer" onpointerdown="event.stopPropagation()" onclick="phProteusNodeAction(event,'${n.id}','step4',1)"/><text x="${n.x + 55}" y="${n.y + 66}" text-anchor="middle" fill="#fff" font-size="11" font-family="monospace" pointer-events="none">+1</text>
      `;
    } else if (n.type === 'DC_SOURCE') {
      extraUi = `
        <rect x="${n.x + 8}" y="${n.y + 30}" width="28" height="18" rx="4" fill="#1e293b" stroke="#475569" class="cursor-pointer" onpointerdown="event.stopPropagation()" onclick="phProteusNodeAction(event,'${n.id}','stepV',-1)"/><text x="${n.x + 22}" y="${n.y + 43}" text-anchor="middle" fill="#fff" font-size="10" font-family="monospace" pointer-events="none">-1V</text>
        <rect x="${n.x + 40}" y="${n.y + 30}" width="28" height="18" rx="4" fill="#1e293b" stroke="#475569" class="cursor-pointer" onpointerdown="event.stopPropagation()" onclick="phProteusNodeAction(event,'${n.id}','stepV',1)"/><text x="${n.x + 54}" y="${n.y + 43}" text-anchor="middle" fill="#fff" font-size="10" font-family="monospace" pointer-events="none">+1V</text>
      `;
    } else if (n.type === 'VOLTMETER') {
      const disp = n.state.err ? 'ERR!' : n.state.hiZ ? 'Hi-Z' : `${n.state.v >= 0 ? '+' : ''}${Number(n.state.v || 0).toFixed(2)}V`;
      const dispCol = n.state.err || n.state.sat ? '#f87171' : n.state.hiZ ? '#fbbf24' : '#38bdf8';
      extraUi = `
        <rect x="${n.x + 34}" y="${n.y + 21}" width="${m.w - 42}" height="24" rx="5" fill="#040812" stroke="#1e293b" stroke-width="1" pointer-events="none"/>
        <text x="${n.x + 34 + (m.w - 42) / 2}" y="${n.y + 37}" text-anchor="middle" fill="${dispCol}" font-size="12" font-family="monospace" font-weight="bold" pointer-events="none">${phPrEsc(disp)}</text>
      `;
    } else if (n.type === 'CLOCK_GEN') {
      extraUi = `<rect x="${n.x + 8}" y="${n.y + 24}" width="54" height="20" rx="5" fill="#059669" class="cursor-pointer" onpointerdown="event.stopPropagation()" onclick="phProteusNodeAction(event,'${n.id}','pulse')"/><text x="${n.x + 35}" y="${n.y + 38}" text-anchor="middle" fill="#fff" font-size="10" font-weight="bold" pointer-events="none">⚡ CLK↑</text>`;
    } else if (n.type === 'HEX_DISPLAY') {
      extraUi = `<text x="${n.x + m.w - 30}" y="${n.y + 68}" text-anchor="middle" fill="${n.state.err ? '#f87171' : n.state.hiZ ? '#fbbf24' : '#34d399'}" font-size="30" font-family="monospace" font-weight="bold" pointer-events="none">${phPrEsc(n.state.hex || '0')}</text>`;
    } else if (n.type === '74LS47' || n.type === 'CD4511') {
      const sm = Number(n.state.segMask ?? 0x3F);
      const bx = n.x + 64, by = n.y + 62;
      const onCol = n.type === 'CD4511' ? '#34d399' : '#f43f5e';
      const segCol = (bit) => (sm & bit) ? onCol : '#1e293b';
      extraUi = `
        <rect x="${bx - 5}" y="${by - 6}" width="36" height="54" rx="5" fill="#040812" stroke="#1e293b" stroke-width="1" pointer-events="none"/>
        <line x1="${bx + 4}" y1="${by}" x2="${bx + 22}" y2="${by}" stroke="${segCol(1)}" stroke-width="3.2" stroke-linecap="round" pointer-events="none"/>
        <line x1="${bx + 24}" y1="${by + 2}" x2="${bx + 24}" y2="${by + 19}" stroke="${segCol(2)}" stroke-width="3.2" stroke-linecap="round" pointer-events="none"/>
        <line x1="${bx + 24}" y1="${by + 23}" x2="${bx + 24}" y2="${by + 40}" stroke="${segCol(4)}" stroke-width="3.2" stroke-linecap="round" pointer-events="none"/>
        <line x1="${bx + 4}" y1="${by + 42}" x2="${bx + 22}" y2="${by + 42}" stroke="${segCol(8)}" stroke-width="3.2" stroke-linecap="round" pointer-events="none"/>
        <line x1="${bx + 2}" y1="${by + 23}" x2="${bx + 2}" y2="${by + 40}" stroke="${segCol(16)}" stroke-width="3.2" stroke-linecap="round" pointer-events="none"/>
        <line x1="${bx + 2}" y1="${by + 2}" x2="${bx + 2}" y2="${by + 19}" stroke="${segCol(32)}" stroke-width="3.2" stroke-linecap="round" pointer-events="none"/>
        <line x1="${bx + 4}" y1="${by + 21}" x2="${bx + 22}" y2="${by + 21}" stroke="${segCol(64)}" stroke-width="3.2" stroke-linecap="round" pointer-events="none"/>
      `;
    } else if (n.type === 'LED_PROBE') {
      const lv = n.state.last;
      const fill = lv === 'ERR' ? '#ef4444' : lv === 'Z' ? '#f59e0b' : (phPrBit(lv) ? '#10b981' : '#1e293b');
      extraUi = `<circle cx="${n.x + m.w - 22}" cy="${n.y + 28}" r="10" fill="${fill}" stroke="#cbd5e1" stroke-width="1.5" pointer-events="none"/>`;
    } else if (n.type === 'WAVE_GEN') {
      const wType = n.state.wave || 'sine';
      const wTxt = wType === 'sq' ? '⊓⊔' : wType === 'tri' ? '∧∨' : '∿';
      extraUi = `
        <rect x="${n.x + 8}" y="${n.y + 28}" width="32" height="22" rx="4" fill="#1e293b" stroke="#38bdf8" class="cursor-pointer" onpointerdown="event.stopPropagation()" onclick="phProteusNodeAction(event,'${n.id}','cycleWave')"/><text x="${n.x + 24}" y="${n.y + 43}" text-anchor="middle" fill="#7dd3fc" font-size="12" font-weight="bold" pointer-events="none">${wTxt}</text>
        <rect x="${n.x + 44}" y="${n.y + 28}" width="42" height="22" rx="4" fill="#059669" class="cursor-pointer" onpointerdown="event.stopPropagation()" onclick="phProteusNodeAction(event,'${n.id}','pulse')"/><text x="${n.x + 65}" y="${n.y + 42}" text-anchor="middle" fill="#fff" font-size="9.5" font-weight="bold" pointer-events="none">⚡ Bước</text>
      `;
    } else if (n.type === 'SCOPE_MINI') {
      const sx = n.x + 38, sy = n.y + 20, sw = m.w - 48, sh = m.h - 28;
      const midY = sy + sh / 2;
      const samples = Array.isArray(n.state.samples) ? n.state.samples : [];
      const polyPts = samples.length >= 2
        ? samples.map((val, idx) => {
          const px = sx + (idx / Math.max(1, samples.length - 1)) * sw;
          const py = midY - (phPrClamp(val, -12, 12) / 12.5) * (sh * 0.44);
          return `${px.toFixed(1)},${py.toFixed(1)}`;
        }).join(' ')
        : samples.length === 1
          ? `${sx.toFixed(1)},${(midY - (phPrClamp(samples[0], -12, 12) / 12.5) * (sh * 0.44)).toFixed(1)} ${(sx + sw).toFixed(1)},${(midY - (phPrClamp(samples[0], -12, 12) / 12.5) * (sh * 0.44)).toFixed(1)}`
          : '';
      extraUi = `
        <rect x="${sx}" y="${sy}" width="${sw}" height="${sh}" rx="5" fill="#040812" stroke="${n.state.err ? '#ef4444' : '#1e293b'}" stroke-width="1" pointer-events="none"/>
        <line x1="${sx}" y1="${midY}" x2="${sx + sw}" y2="${midY}" stroke="#1e293b" stroke-dasharray="3 2" stroke-width="1" pointer-events="none"/>
        ${n.state.err
          ? `<text x="${sx + sw / 2}" y="${midY + 3}" text-anchor="middle" fill="#f87171" font-size="9" font-family="monospace" font-weight="bold" pointer-events="none">ERR! SHORT</text>`
          : (polyPts ? `<polyline points="${polyPts}" fill="none" stroke="#34d399" stroke-width="1.8" stroke-linejoin="round" pointer-events="none"/>` : `<text x="${sx + sw / 2}" y="${midY + 3}" text-anchor="middle" fill="#475569" font-size="8.5" font-family="monospace" pointer-events="none">Bấm CLK↑</text>`)}
      `;
    }

    const pinsSvg = m.pins.map(p => {
      const pt = phProteusPinCoords(n, p.id);
      const pk = `${n.id}:${p.id}`;
      const val = c.pinValues[pk];
      const meta = c.pinMeta ? c.pinMeta[pk] : null;
      const pCol = phProteusWireColor(val, meta);
      const isWiringFrom = c.selectedPin && c.selectedPin.nodeId === n.id && c.selectedPin.pinId === p.id;
      const isPinNetHl = !!(hlRoot && c.pinRoots && c.pinRoots[pk] === hlRoot);
      const isJunction = (wireCountByPin[pk] || 0) >= 2;
      const lblX = p.side === 'L' ? (pt.x + 9) : (pt.x - 9);
      const anchor = p.side === 'L' ? 'start' : 'end';
      let pinLabel = p.label;
      if (n.type === 'PULL_UP' && p.id === 'OUT') {
        const rk = phPrClamp(Number(n.state?.rk ?? 4.7), 0.1, 1000);
        pinLabel = `${phPrFmtRk(rk)}k↑`;
      } else if (n.type === 'PULL_DOWN' && p.id === 'OUT') {
        const rk = phPrClamp(Number(n.state?.rk ?? 10.0), 0.1, 1000);
        pinLabel = `${phPrFmtRk(rk)}k↓`;
      }
      return `
        <g class="cursor-pointer" onpointerdown="if(event.button===0) event.stopPropagation()" onclick="phProteusPinClick(event,'${n.id}','${p.id}')">
          <title>${phPrEsc(m.code)}.${phPrEsc(pinLabel)} = ${phProteusFormatVal(val, meta)} (Bấm để nối dây)</title>
          <circle cx="${pt.x}" cy="${pt.y}" r="11" fill="transparent"/>
          ${isPinNetHl ? `<circle cx="${pt.x}" cy="${pt.y}" r="9" fill="none" stroke="#38bdf8" stroke-width="1.7" pointer-events="none"/>` : ''}
          ${isJunction ? `<circle cx="${pt.x}" cy="${pt.y}" r="7" fill="none" stroke="${pCol}" stroke-opacity="0.7" stroke-width="1.4" pointer-events="none"/>` : ''}
          <circle cx="${pt.x}" cy="${pt.y}" r="${isWiringFrom ? 7 : 5}" fill="${isWiringFrom ? '#38bdf8' : pCol}" stroke="${isWiringFrom || isPinNetHl ? '#ffffff' : '#0f172a'}" stroke-width="1.8"/>
          <text x="${lblX}" y="${pt.y + 3.5}" text-anchor="${anchor}" fill="#cbd5e1" font-size="9.5" font-family="monospace" pointer-events="none">${phPrEsc(pinLabel)}</text>
        </g>
      `;
    }).join('');

    const delBadge = `
      <g class="cursor-pointer" onpointerdown="event.stopPropagation()" onclick="phProteusDeleteNodeById(event,'${n.id}')">
        <title>Xóa nhanh ${phPrEsc(m.code)} (hoặc chọn rồi bấm phím Del)</title>
        <circle cx="${n.x + m.w - 4}" cy="${n.y + 4}" r="8" fill="#7f1d1d" stroke="#f87171" stroke-width="1.3"/>
        <text x="${n.x + m.w - 4}" y="${n.y + 7.5}" text-anchor="middle" fill="#fecaca" font-size="11" font-weight="bold" pointer-events="none">×</text>
      </g>
    `;

    const titleCol = n.type === 'VCC_5V' ? '#fda4af'
      : n.type === 'VCC_12V' ? '#fdba74'
        : n.type === 'VEE_N12V' ? '#e9d5ff'
          : n.type === 'PULL_UP' ? '#6ee7b7'
            : (n.type === 'GND' || n.type === 'PULL_DOWN') ? '#cbd5e1'
              : '#f8fafc';
    const noteCol = isErr ? '#fca5a5'
      : n.type === 'VCC_5V' ? '#fda4af'
        : n.type === 'VCC_12V' ? '#fdba74'
          : n.type === 'VEE_N12V' ? '#d8b4fe'
            : n.type === 'PULL_UP' ? '#6ee7b7'
              : (n.type === 'GND' || n.type === 'PULL_DOWN') ? '#94a3b8'
                : '#7dd3fc';

    return `
      <g>
        ${isSel ? `<rect x="${n.x - 4}" y="${n.y - 4}" width="${m.w + 8}" height="${m.h + 8}" rx="11" fill="rgba(56,189,248,0.08)" stroke="#38bdf8" stroke-width="1.4" stroke-dasharray="4 3" pointer-events="none"/>` : ''}
        <rect x="${n.x}" y="${n.y}" width="${m.w}" height="${m.h}" rx="8" fill="${bodyFill}" stroke="${borderCol}" stroke-width="${isSel || isErr ? 2.2 : 1.4}"
          class="cursor-grab" onpointerdown="phProteusStartDrag(event,'${n.id}')"><title>${phPrEsc(m.code)} — ${phPrEsc(m.label)} • Kéo để di chuyển • Nháy đúp để xem thuộc tính &amp; Pinout</title></rect>
        <text x="${n.x + m.w / 2 - 4}" y="${n.y + 13}" text-anchor="middle" fill="${titleCol}" font-size="11" font-weight="bold" font-family="monospace" pointer-events="none">${phPrEsc(m.code)}</text>
        ${note ? `<text x="${n.x + m.w / 2}" y="${n.y + m.h + 12}" text-anchor="middle" fill="${noteCol}" font-size="10" font-family="monospace" pointer-events="none">${phPrEsc(note)}</text>` : ''}
        ${extraUi}
        ${pinsSvg}
        ${delBadge}
      </g>
    `;
  }).join('');

  return `
    ${c.nodes.length === 0 ? `<text x="${v.panX + vw / 2}" y="${v.panY + vh / 2}" text-anchor="middle" fill="#475569" font-size="15" font-family="sans-serif" pointer-events="none">Sandbox trống — Bấm IC ở kho bên trên để thả vào mạch, hoặc gọi 1 mẫu sẵn!</text>` : ''}
    ${wiresSvg}
    ${nodesSvg}
  `;
}

function phProteusRenderSvgHtml(c) {
  const v = phProteusEnsureView(c);
  const vw = PH_PR_BASE_W / v.zoom;
  const vh = PH_PR_BASE_H / v.zoom;
  const bx = Math.floor((v.panX - vw) / 20) * 20;
  const by = Math.floor((v.panY - vh) / 20) * 20;
  const bw = Math.ceil(vw * 3);
  const bh = Math.ceil(vh * 3);
  const cursorStyle = (phProteusToolMode === 'pan' || _phProteusSpaceDown) ? 'grab' : 'crosshair';
  return `
    <svg id="phProteusSvg" viewBox="${v.panX.toFixed(1)} ${v.panY.toFixed(1)} ${vw.toFixed(1)} ${vh.toFixed(1)}"
      onpointerdown="phProteusCanvasPointerDown(event)"
      onpointermove="phProteusCanvasPointerMove(event)"
      oncontextmenu="return false;"
      class="w-full h-[520px] select-none block rounded-xl" style="-webkit-user-select:none; user-select:none; touch-action:none; cursor:${cursorStyle};">
      <defs>
        <pattern id="phPrGrid" width="20" height="20" patternUnits="userSpaceOnUse">
          <path d="M 20 0 L 0 0 0 20" fill="none" stroke="#121c2e" stroke-width="0.65"/>
          <circle cx="0" cy="0" r="1.25" fill="#2a3a54"/>
          <circle cx="20" cy="0" r="1.25" fill="#2a3a54"/>
          <circle cx="0" cy="20" r="1.25" fill="#2a3a54"/>
          <circle cx="20" cy="20" r="1.25" fill="#2a3a54"/>
        </pattern>
      </defs>
      <rect id="phPrInfiniteBg" x="${bx}" y="${by}" width="${bw}" height="${bh}" fill="#070b14"/>
      <rect id="phPrInfiniteGrid" x="${bx}" y="${by}" width="${bw}" height="${bh}" fill="url(#phPrGrid)"/>
      <g id="phPrScene">${phProteusRenderSceneInnerHtml(c)}</g>
      <path id="phPrPreviewWire" d="" fill="none" stroke="#38bdf8" stroke-width="2.2" stroke-dasharray="6 4" visibility="hidden" pointer-events="none"/>
      <rect id="phPrMarqueeRect" x="0" y="0" width="0" height="0" fill="rgba(56,189,248,0.14)" stroke="#38bdf8" stroke-width="1.5" stroke-dasharray="5 3" visibility="hidden" pointer-events="none"/>
    </svg>
  `;
}

function phProteusLibSortRank(id, m) {
  const fixedOrder = [
    'VCC_5V', 'GND', 'VCC_12V', 'VEE_N12V', 'PULL_UP', 'PULL_DOWN', 'JUNCTION',
    'INPUT_BIT', 'INPUT_4BIT', 'CLOCK_GEN', 'DC_SOURCE', 'WAVE_GEN',
    'LED_PROBE', 'HEX_DISPLAY', 'VOLTMETER', 'SCOPE_MINI'
  ];
  const fi = fixedOrder.indexOf(id);
  if (fi >= 0) return [0, fi, id];
  if (m.kind === 'digital') {
    const numMatch = id.match(/^74LS(\d+)$/i);
    if (numMatch) return [1, Number(numMatch[1]), id];
    if (id.startsWith('CD')) return [2, 0, id];
    return [3, 0, id]; // 6264 SRAM after 74LS & CD40
  }
  return [4, m.kind === 'mixed' ? 1 : 0, id];
}

function phProteusRenderLibChipsHtml() {
  const q = phProteusLibQuery.trim().toLowerCase();
  const entries = Object.entries(PH_PROTEUS_MODELS).filter(([id, m]) => {
    const catOk = phProteusLibCat === 'all'
      || (phProteusLibCat === 'io' && (m.kind === 'source' || m.kind === 'probe' || m.kind === 'junction'))
      || (phProteusLibCat === 'digital' && m.kind === 'digital')
      || (phProteusLibCat === 'analog' && (m.kind === 'analog' || m.kind === 'mixed'));
    if (!catOk) return false;
    if (!q) return true;
    return `${id} ${m.code} ${m.label}`.toLowerCase().includes(q);
  }).sort(([idA, mA], [idB, mB]) => {
    const rA = phProteusLibSortRank(idA, mA);
    const rB = phProteusLibSortRank(idB, mB);
    if (rA[0] !== rB[0]) return rA[0] - rB[0];
    if (rA[1] !== rB[1]) return rA[1] - rB[1];
    return String(rA[2]).localeCompare(String(rB[2]));
  });
  if (!entries.length) return `<span class="text-[11px] text-slate-500">Không tìm thấy linh kiện khớp "${phPrEsc(phProteusLibQuery)}".</span>`;
  return entries.map(([id, m]) => {
    const tone = id === 'VCC_5V' ? 'border-rose-500/60 text-rose-200 bg-rose-950/40 hover:bg-rose-500/20 font-bold'
      : id === 'GND' ? 'border-slate-500/70 text-slate-200 bg-slate-900 hover:bg-slate-700/60 font-bold'
        : id === 'VCC_12V' ? 'border-orange-500/60 text-orange-200 bg-orange-950/35 hover:bg-orange-500/20 font-bold'
          : id === 'VEE_N12V' ? 'border-purple-500/60 text-purple-200 bg-purple-950/35 hover:bg-purple-500/20 font-bold'
            : id === 'PULL_UP' ? 'border-emerald-500/60 text-emerald-200 bg-emerald-950/35 hover:bg-emerald-500/20 font-bold'
              : id === 'PULL_DOWN' ? 'border-slate-500/60 text-slate-300 bg-slate-900/90 hover:bg-slate-700/60 font-bold'
                : id === 'JUNCTION' ? 'border-cyan-500/60 text-cyan-200 bg-cyan-950/35 hover:bg-cyan-500/20 font-bold'
                  : m.kind === 'source' ? 'border-amber-500/40 text-amber-200 hover:bg-amber-500/15'
                    : m.kind === 'probe' ? 'border-emerald-500/40 text-emerald-200 hover:bg-emerald-500/15'
                      : m.kind === 'digital' ? 'border-sky-500/40 text-sky-200 hover:bg-sky-500/15'
                        : 'border-violet-500/40 text-violet-200 hover:bg-violet-500/15';
    const prefix = (id === 'VCC_5V' || id === 'VCC_12V' || id === 'VEE_N12V') ? '⚡ ' : id === 'GND' ? '⏚ ' : (id === 'PULL_UP' || id === 'PULL_DOWN') ? '⏧ ' : id === 'JUNCTION' ? '● ' : '+ ';
    return `<button type="button" onclick="phProteusAddNode('${phPrEsc(id)}')" title="${phPrEsc(m.label)}" class="px-2 py-1 rounded-lg bg-slate-950 border ${tone} text-[11px] font-mono transition">${prefix}${phPrEsc(m.code)}</button>`;
  }).join('');
}

function phProteusRenderInspectorHtml(c) {
  if (c.selectedWireId) {
    const w = c.wires.find(x => x.id === c.selectedWireId);
    if (w) {
      const n1 = c.nodes.find(x => x.id === w.from.nodeId);
      const n2 = c.nodes.find(x => x.id === w.to.nodeId);
      const k = `${w.from.nodeId}:${w.from.pinId}`;
      const val = c.pinValues[k];
      const meta = c.pinMeta ? c.pinMeta[k] : null;
      const root = c.pinRoots ? c.pinRoots[k] : null;
      const netWires = root ? c.wires.filter(x => c.pinRoots && c.pinRoots[`${x.from.nodeId}:${x.from.pinId}`] === root) : [w];
      const netPins = root ? Object.entries(c.pinRoots).filter(([, r]) => r === root).length : 2;
      const n1Lbl = `${PH_PROTEUS_MODELS[n1?.type]?.code || w.from.nodeId}.${w.from.pinId}`;
      const n2Lbl = `${PH_PROTEUS_MODELS[n2?.type]?.code || w.to.nodeId}.${w.to.pinId}`;
      return `
        <div class="px-3 py-2 rounded-xl bg-slate-950/90 border border-sky-400/50 text-xs flex flex-wrap items-center gap-2.5">
          <span class="font-mono font-bold text-sky-300">🧵 Dây đang chọn: ${phPrEsc(n1Lbl)} ↔ ${phPrEsc(n2Lbl)}</span>
          <span class="font-mono text-emerald-300 text-[11px] px-1.5 py-0.5 rounded bg-emerald-950/50 border border-emerald-500/30">${phPrEsc(phProteusFormatVal(val, meta))}</span>
          <span class="text-slate-400 text-[11px]">Cùng mạng (Net): <b class="text-sky-200">${netWires.length}</b> dây • <b class="text-sky-200">${netPins}</b> chân đang sáng</span>
          <div class="flex items-center gap-1.5 ml-auto flex-wrap">
            <button type="button" onclick="phProteusSplitWireWithBend(event,'${phPrEsc(w.id)}')" class="px-2.5 py-1 rounded-lg bg-sky-600/25 hover:bg-sky-600/40 text-sky-200 border border-sky-400/50 font-bold text-[11px]" title="Chèn điểm bẻ góc / ngã rẽ chữ T ngay tại vị trí vừa bấm trên dây (hoặc Alt+Click)">📐 + Điểm bẻ tại đây</button>
            <button type="button" onclick="phProteusDeleteWire(event,'${phPrEsc(w.id)}')" class="px-2.5 py-1 rounded-lg bg-rose-600 hover:bg-rose-500 text-white font-bold text-[11px]">🗑 Xóa dây này (Del)</button>
            ${netWires.length > 1 ? `<button type="button" onclick="phProteusDeleteNetWires(event,'${phPrEsc(w.id)}')" class="px-2 py-1 rounded-lg bg-rose-950/80 hover:bg-rose-900 text-rose-200 border border-rose-500/40 text-[11px]">Xóa cả mạng (${netWires.length})</button>` : ''}
          </div>
        </div>
      `;
    }
  }
  const selIds = phProteusGetSelectedIds(c);
  if (selIds.length !== 1) return '';
  const n = c.nodes.find(x => x.id === selIds[0]);
  if (!n) return '';
  const m = PH_PROTEUS_MODELS[n.type];
  if (!m) return '';
  if (n.type === 'JUNCTION') {
    const pk = `${n.id}:J`;
    const val = c.pinValues[pk];
    const meta = c.pinMeta ? c.pinMeta[pk] : null;
    const incCount = c.wires.filter(w => w.from.nodeId === n.id || w.to.nodeId === n.id).length;
    return `
      <div class="px-3 py-2 rounded-xl bg-slate-950/90 border border-cyan-400/50 text-xs flex flex-wrap items-center gap-2.5">
        <span class="font-mono font-bold text-cyan-300">● Điểm bẻ dây / Ngã rẽ chữ T</span>
        <span class="font-mono text-emerald-300 text-[11px] px-1.5 py-0.5 rounded bg-emerald-950/50 border border-emerald-500/30">${phPrEsc(phProteusFormatVal(val, meta))}</span>
        <span class="text-slate-400 text-[11px]">Đang nối <b class="text-cyan-200">${incCount}</b> nhánh • Bấm 1 lần hoặc kéo nút ↗ để rút dây nhánh mới • Kéo chấm tròn để dời góc</span>
        <div class="flex items-center gap-1.5 ml-auto flex-wrap">
          <button type="button" onclick="phProteusStartWireFromJunction(event,'${phPrEsc(n.id)}')" class="px-2.5 py-1 rounded-lg bg-sky-600 hover:bg-sky-500 text-white font-bold text-[11px]">🔌 Nối nhánh dây từ đây</button>
          ${incCount === 2 ? `<button type="button" onclick="phProteusBypassJunction(event,'${phPrEsc(n.id)}')" class="px-2 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-amber-300 border border-slate-700 text-[11px]">〰 Tháo góc (nối thẳng)</button>` : ''}
          <button type="button" onclick="phProteusDeleteNodeById(event,'${phPrEsc(n.id)}')" class="px-2 py-1 rounded-lg bg-rose-600 hover:bg-rose-500 text-white font-bold text-[11px]">🗑 Xóa</button>
        </div>
      </div>
    `;
  }
  const note = c.nodeNotes[n.id] || '';
  const allBps = typeof phGetBlueprints === 'function' ? phGetBlueprints() : (typeof phGetBlueprint === 'function' && phGetBlueprint() ? [phGetBlueprint()] : []);
  const hasPinout = allBps.some(bp => (bp.icProfiles || []).some(ic => ic.id === n.type || ic.code === m.code));

  let controls = '';
  if (n.type === 'DC_SOURCE') {
    const v = Number(n.state.v ?? 0);
    controls = `
      <label class="flex items-center gap-1.5 text-slate-300">
        <span>Áp DC:</span>
        <input type="range" min="-12" max="12" step="0.1" value="${v}" oninput="phProteusInspectorAction('${n.id}','dcV',this.value)" class="w-28 accent-amber-500">
        <span id="phPrInspDcVal" class="font-mono text-amber-300 w-12 font-bold">${v >= 0 ? '+' : ''}${v.toFixed(1)}V</span>
      </label>
      <div class="flex flex-wrap gap-1">
        ${[-10, -5, 0, 2.5, 5, 10].map(pv => `<button type="button" onclick="phProteusInspectorAction('${n.id}','dcPreset',${pv})" class="px-1.5 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 font-mono text-[10px]">${pv >= 0 ? '+' : ''}${pv}V</button>`).join('')}
      </div>
    `;
  } else if (n.type === 'TL431') {
    const r1 = Number(n.state.r1 ?? 30.06);
    controls = `
      <label class="flex items-center gap-1.5 text-slate-300">
        <span>R1:</span>
        <input type="range" min="0" max="40" step="0.1" value="${r1}" oninput="phProteusInspectorAction('${n.id}','tl431R1',this.value)" class="w-28 accent-sky-500">
        <span id="phPrInspR1Val" class="font-mono text-sky-300 w-16 font-bold">${r1.toFixed(2)}kΩ</span>
      </label>
      <button type="button" onclick="phProteusInspectorAction('${n.id}','tl431Preset',30.06)" class="px-2 py-0.5 rounded bg-emerald-600/20 text-emerald-300 border border-emerald-500/40 font-mono text-[10px]">Chuẩn 30.06kΩ (+10.00V)</button>
    `;
  } else if (n.type === 'WAVE_GEN') {
    const w = n.state.wave || 'sine';
    const amp = Number(n.state.amp ?? 8.0);
    const stepDeg = Number(n.state.stepDeg ?? 30);
    controls = `
      <div class="inline-flex rounded bg-slate-900 border border-slate-700 p-0.5">
        ${[['sine', 'Sin'], ['tri', 'Tam giác'], ['sq', 'Vuông']].map(([id, lb]) => `<button type="button" onclick="phProteusInspectorAction('${n.id}','waveType','${id}')" class="px-2 py-0.5 rounded text-[10px] font-bold ${w === id ? 'bg-sky-600 text-white' : 'text-slate-400'}">${lb}</button>`).join('')}
      </div>
      <label class="flex items-center gap-1 text-slate-300">Biên độ: <input type="range" min="1" max="10" step="0.5" value="${amp}" oninput="phProteusInspectorAction('${n.id}','waveAmp',this.value)" class="w-20 accent-sky-500"><span id="phPrInspAmpVal" class="font-mono text-sky-300 w-10">${amp.toFixed(1)}V</span></label>
      <label class="flex items-center gap-1 text-slate-300">Bước pha: <input type="range" min="10" max="90" step="5" value="${stepDeg}" oninput="phProteusInspectorAction('${n.id}','waveStep',this.value)" class="w-16 accent-emerald-500"><span id="phPrInspStepVal" class="font-mono text-emerald-300 w-8">${stepDeg}°</span></label>
    `;
  } else if (n.type === '6264') {
    const mem = Array.isArray(n.state.mem) ? n.state.mem : new Array(16).fill(0);
    const wv = (n.state.writeVal ?? 0xA) & 0x0F;
    controls = `
      <label class="flex items-center gap-1 text-slate-300">Ghi mặc định (~WE=0):
        <select onchange="phProteusInspectorAction('${n.id}','sramWriteVal',this.value)" class="bg-slate-900 border border-slate-700 rounded px-1.5 py-0.5 font-mono text-amber-300 text-[11px]">
          ${Array.from({ length: 16 }, (_, idx) => `<option value="${idx}" ${wv === idx ? 'selected' : ''}>0x${idx.toString(16).toUpperCase()}</option>`).join('')}
        </select>
      </label>
      <div class="flex flex-wrap gap-1 items-center">
        <span class="text-[10px] text-slate-400">16 ô SRAM (bấm sửa):</span>
        ${mem.slice(0, 16).map((v, idx) => `<button type="button" onclick="phProteusInspectorAction('${n.id}','sramCell',${idx})" class="px-1.5 py-0.5 rounded bg-slate-900 hover:bg-slate-800 border border-slate-700 font-mono text-[10px] text-sky-300" title="Sửa ô ${idx}">${idx.toString(16).toUpperCase()}:${(v & 0xF).toString(16).toUpperCase()}</button>`).join('')}
      </div>
    `;
  } else if (['74LS161', '74LS173', '74LS193', '74LS195', '74LS74', '74LS76', '74LS90', '74LS373', '74LS374', '74LS595', 'CD4017', 'CD4511'].includes(n.type)) {
    controls = `<button type="button" onclick="phProteusInspectorAction('${n.id}','resetReg')" class="px-2 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-amber-300 border border-slate-700 text-[11px] font-mono">Reset Q = 0</button>`;
  } else if (n.type === '74LS181') {
    const op = n.state.op || 'ADD';
    controls = `
      <div class="inline-flex flex-wrap rounded bg-slate-900 border border-slate-700 p-0.5 gap-0.5">
        ${['ADD', 'SUB', 'INC', 'DEC', 'AND', 'OR', 'XOR', 'NOT'].map(code => `<button type="button" onclick="phProteusInspectorAction('${n.id}','alu181Op','${code}')" class="px-1.5 py-0.5 rounded font-mono text-[10px] font-bold ${op === code ? 'bg-sky-600 text-white' : 'text-slate-400 hover:text-white'}">${code}</button>`).join('')}
      </div>
    `;
  } else if (n.type === 'LM358') {
    const md = n.state.mode || 'noninv';
    const g = Number(n.state.gain ?? 2.0);
    const vcc = Number(n.state.vcc ?? 12.0);
    controls = `
      <div class="inline-flex rounded bg-slate-900 border border-slate-700 p-0.5">
        ${[['noninv', 'KĐ +'], ['inv', 'KĐ −'], ['buf', 'Đệm 1×'], ['diff', 'Trừ Δ']].map(([id, lb]) => `<button type="button" onclick="phProteusInspectorAction('${n.id}','lm358Mode','${id}')" class="px-1.5 py-0.5 rounded text-[10px] font-bold ${md === id ? 'bg-violet-600 text-white' : 'text-slate-400'}">${lb}</button>`).join('')}
      </div>
      ${md !== 'buf' ? `<label class="flex items-center gap-1 text-slate-300">Gain: <input type="range" min="0.5" max="10" step="0.5" value="${g}" oninput="phProteusInspectorAction('${n.id}','lm358Gain',this.value)" class="w-20 accent-violet-500"><span id="phPrInspGainVal" class="font-mono text-violet-300 w-9">${g.toFixed(1)}×</span></label>` : ''}
      <div class="inline-flex rounded bg-slate-900 border border-slate-700 p-0.5">
        ${[5, 12].map(rv => `<button type="button" onclick="phProteusInspectorAction('${n.id}','lm358Vcc',${rv})" class="px-1.5 py-0.5 rounded font-mono text-[10px] ${Math.abs(vcc - rv) < 1 ? 'bg-amber-600 text-white font-bold' : 'text-slate-400'}">Vcc ${rv}V</button>`).join('')}
      </div>
    `;
  } else if (n.type === 'LM741') {
    const g = Number(n.state.gain ?? 2.0);
    const ol = !!n.state.openLoop;
    controls = `
      <button type="button" onclick="phProteusInspectorAction('${n.id}','lm741OpenLoop')" class="px-2 py-0.5 rounded text-[10px] font-bold border ${ol ? 'bg-amber-600 text-white border-amber-400' : 'bg-slate-800 text-slate-300 border-slate-700'}">${ol ? 'Chế độ: Vòng hở (So sánh)' : 'Chế độ: Khuếch đại kín'}</button>
      ${!ol ? `<label class="flex items-center gap-1 text-slate-300">Gain: <input type="range" min="0.5" max="20" step="0.5" value="${g}" oninput="phProteusInspectorAction('${n.id}','lm741Gain',this.value)" class="w-20 accent-violet-500"><span id="phPrInsp741GainVal" class="font-mono text-violet-300 w-9">${g.toFixed(1)}×</span></label>` : ''}
    `;
  } else if (n.type === 'LM324') {
    const md = n.state.mode || 'rect';
    controls = `
      <div class="inline-flex rounded bg-slate-900 border border-slate-700 p-0.5">
        ${[['rect', 'Chỉnh lưu +'], ['avg', 'Trung bình'], ['sub', 'Hiệu V1−V2']].map(([id, lb]) => `<button type="button" onclick="phProteusInspectorAction('${n.id}','lm324Mode','${id}')" class="px-2 py-0.5 rounded text-[10px] font-bold ${md === id ? 'bg-violet-600 text-white' : 'text-slate-400'}">${lb}</button>`).join('')}
      </div>
    `;
  } else if (n.type === 'LM317') {
    const vs = Number(n.state.vset ?? 3.3);
    controls = `
      <label class="flex items-center gap-1.5 text-slate-300">
        <span>Vout đặt:</span>
        <input type="range" min="1.25" max="10" step="0.05" value="${vs}" oninput="phProteusInspectorAction('${n.id}','lm317Vset',this.value)" class="w-24 accent-amber-500">
        <span id="phPrInsp317Val" class="font-mono text-amber-300 w-14 font-bold">+${vs.toFixed(2)}V</span>
      </label>
      <div class="flex flex-wrap gap-1">
        ${[1.25, 3.3, 5.0, 9.0].map(pv => `<button type="button" onclick="phProteusInspectorAction('${n.id}','lm317Preset',${pv})" class="px-1.5 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 font-mono text-[10px]">${pv}V</button>`).join('')}
      </div>
    `;
  } else if (n.type === 'LM393') {
    controls = `<span class="text-[11px] text-amber-300">Cực thu hở (Open-Collector): kéo 0V khi IN+ &lt; IN−, nhả Hi-Z khi IN+ ≥ IN− → nhớ nối thêm <b>R_PU</b> vào chân OUT!</span>`;
  } else if (n.type === 'LM7805') {
    controls = `<span class="text-[11px] text-emerald-300">Ổn áp tuyến tính +5.00V: cấp <b>+12V</b> (hoặc ≥7V) vào Vin để ổn áp đủ 5V.</span>`;
  } else if (n.type === 'DAC0808') {
    controls = `<span class="text-[11px] text-sky-300">Vout = (D3..D0 / 15) × Vref (mặc định Vref = +5V nếu bỏ trống; nối +12V để dải 0..12V).</span>`;
  } else if (n.type === 'ADC0804') {
    controls = `<span class="text-[11px] text-sky-300">Chuyển Vin (0..Vref) thành 4-bit nhị phân D0..D3 (mặc định Vref = +5V).</span>`;
  } else if (n.type === 'VCC_5V') {
    controls = `<span class="text-[11px] text-rose-300">Đường nguồn cố định <b>+5.00V / Logic 1</b> — dùng kéo chân CE2, ~CLR, ~LD, G1 (chập trực tiếp vào GND sẽ báo ngắn mạch).</span>`;
  } else if (n.type === 'GND') {
    controls = `<span class="text-[11px] text-slate-300">Đường Mass chuẩn <b>0.00V / Logic 0</b> — dùng nối ~CE1, ~OE, ~G2, C0, tham chiếu 0V cho mạch Digital &amp; Analog.</span>`;
  } else if (n.type === 'VCC_12V') {
    controls = `<span class="text-[11px] text-orange-300">Đường nguồn Analog dương <b>+12.0V</b> cho TL074/AD633/DG412 (cắm nhầm vào MCP602/CD4066 sẽ cảnh báo cháy chip!).</span>`;
  } else if (n.type === 'VEE_N12V') {
    controls = `<span class="text-[11px] text-purple-300">Đường nguồn Analog âm <b>-12.0V</b> cho mạch ±12V (Op-Amp, Multiplier, Analog Switch).</span>`;
  } else if (n.type === 'PULL_UP' || n.type === 'PULL_DOWN') {
    const isPu = n.type === 'PULL_UP';
    const rk = phPrClamp(Number(n.state?.rk ?? (isPu ? 4.7 : 10.0)), 0.5, 100);
    const rkTxt = `${phPrFmtRk(rk)}kΩ`;
    controls = `
      <label class="flex items-center gap-1.5 text-slate-300">
        <span>Điện trở R:</span>
        <input type="range" min="0.5" max="100" step="0.1" value="${rk}" oninput="phProteusInspectorAction('${n.id}','pullRk',this.value)" class="w-28 ${isPu ? 'accent-emerald-500' : 'accent-slate-400'}">
        <span id="phPrInspRkVal" class="font-mono ${isPu ? 'text-emerald-300' : 'text-slate-200'} w-14 font-bold">${rkTxt}</span>
      </label>
      <div class="flex flex-wrap gap-1">
        ${[1, 4.7, 10, 47, 100].map(rv => `<button type="button" onclick="phProteusInspectorAction('${n.id}','pullRkPreset',${rv})" class="px-1.5 py-0.5 rounded font-mono text-[10px] ${Math.abs(rk - rv) < 0.05 ? (isPu ? 'bg-emerald-600 text-white font-bold' : 'bg-slate-600 text-white font-bold') : 'bg-slate-800 hover:bg-slate-700 text-slate-200'}">${rv}kΩ</button>`).join('')}
      </div>
    `;
  } else if (n.type === 'SCOPE_MINI') {
    controls = `<button type="button" onclick="phProteusInspectorAction('${n.id}','clearScope')" class="px-2 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-sky-300 border border-slate-700 text-[11px]">Xóa sóng</button>`;
  }

  return `
    <div class="px-3 py-2 rounded-xl bg-slate-950/90 border border-sky-500/35 text-xs flex flex-wrap items-center gap-2.5">
      <span class="font-mono font-bold text-sky-300">🔧 ${phPrEsc(m.code)}</span>
      <span class="text-slate-400 text-[11px]">${phPrEsc(m.label)}</span>
      ${note ? `<span class="font-mono text-emerald-300 text-[11px] px-1.5 py-0.5 rounded bg-emerald-950/50 border border-emerald-500/30">${phPrEsc(note)}</span>` : ''}
      ${controls}
      <div class="flex items-center gap-1.5 ml-auto flex-wrap">
        <button type="button" onclick="if(typeof phProteusOpenPropModal==='function') phProteusOpenPropModal('${phPrEsc(n.id)}')" class="px-2.5 py-0.5 rounded bg-sky-500/20 hover:bg-sky-500/35 text-sky-200 border border-sky-400/50 text-[11px] font-semibold" title="Hoặc nháy đúp trực tiếp vào IC trên bảng mạch">📋 Thuộc tính &amp; Pinout</button>
        ${hasPinout ? `<button type="button" onclick="phJumpToIc('${phPrEsc(n.type)}')" class="px-2 py-0.5 rounded bg-violet-500/20 hover:bg-violet-500/30 text-violet-300 border border-violet-500/40 text-[11px] font-semibold">Soi chân Dự Án</button>` : ''}
      </div>
    </div>
  `;
}

function phProteusRenderUndoRedoHtml(c) {
  return `
    <button type="button" onclick="phProteusToolbarAction('clear')" class="px-2.5 py-1 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 text-amber-300 border border-amber-500/40 text-xs font-bold">📄 Mạch trống</button>
    <button type="button" onclick="phProteusToolbarAction('undo')" ${!(c.undoStack && c.undoStack.length) ? 'disabled' : ''} class="px-2 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-slate-200 border border-slate-700 text-xs" title="Hoàn tác (Ctrl+Z)">↩ (${c.undoStack ? c.undoStack.length : 0})</button>
    <button type="button" onclick="phProteusToolbarAction('redo')" ${!(c.redoStack && c.redoStack.length) ? 'disabled' : ''} class="px-2 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-slate-200 border border-slate-700 text-xs" title="Làm lại (Ctrl+Y)">↪ (${c.redoStack ? c.redoStack.length : 0})</button>
  `;
}

function phProteusRenderActionBarHtml(c) {
  const selIds = phProteusGetSelectedIds(c);
  const selFirst = selIds.length === 1 ? c.nodes.find(n => n.id === selIds[0]) : null;
  const selLabel = selIds.length > 1
    ? `Đang chọn ${selIds.length} khối (kéo 1 khối để di chuyển cả nhóm)`
    : selFirst ? `Đang chọn: ${PH_PROTEUS_MODELS[selFirst.type]?.code || selFirst.type}` : '';
  const offGridCnt = phProteusCountOffGridNodes(c);
  return `
    <button type="button" onclick="phProteusToolbarAction('pulseAll')" class="px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-bold">⚡ Xung CLK ↑</button>
    <button type="button" onclick="phProteusToolbarAction('toggleAutoClk')" class="px-2.5 py-1.5 rounded-lg ${c.autoClk ? 'bg-rose-600 text-white' : 'bg-slate-800 text-slate-200 border border-slate-700'} font-semibold">${c.autoClk ? '⏸ Dừng CLK' : '▶ Auto CLK'}</button>
    <button type="button" onclick="phProteusToolbarAction('selectAll')" class="px-2 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700" title="Chọn tất cả (Ctrl+A)">Chọn hết</button>
    <button type="button" onclick="phProteusToolbarAction('snapGrid')" class="px-2.5 py-1.5 rounded-lg ${offGridCnt > 0 ? 'bg-amber-500/20 hover:bg-amber-500/35 text-amber-200 border border-amber-400/50 font-bold' : 'bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700'}" title="Căn toàn bộ IC &amp; điểm bẻ (kể cả mạch lưu cũ) khớp đúng ô lưới 20px">⊞ Căn lưới${offGridCnt > 0 ? ` (${offGridCnt})` : ''}</button>
    ${selIds.length > 0 ? `
      <span class="text-[11px] font-mono text-sky-300 px-2 py-1 rounded bg-sky-950/60 border border-sky-500/30">${phPrEsc(selLabel)}</span>
      <button type="button" onclick="phProteusToolbarAction('dupNode')" class="px-2.5 py-1.5 rounded-lg bg-sky-500/15 hover:bg-sky-500/30 text-sky-300 border border-sky-500/40 font-semibold" title="Nhân bản cả cụm (Ctrl+D)">📋 Nhân bản</button>
      <button type="button" onclick="phProteusToolbarAction('deleteNode')" class="px-2.5 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white font-bold">🗑 Xóa (${selIds.length})</button>
    ` : c.selectedWireId ? `
      <button type="button" onclick="phProteusToolbarAction('deleteWire')" class="px-2.5 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white font-bold">🗑 Xóa dây (Del)</button>
    ` : ''}
    <div class="flex items-center gap-1.5 ml-auto flex-wrap">
      <button type="button" onclick="phProteusToggleSaveForm()" class="px-2.5 py-1.5 rounded-lg bg-amber-500/20 hover:bg-amber-500/35 text-amber-200 border border-amber-400/50 font-bold" title="Lưu setup mạch với tên vào Thư viện Fav (Cloud Vault)">⭐ Lưu Thư viện</button>
      <button type="button" onclick="phProteusToolbarAction('save')" class="px-2 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-amber-300 border border-slate-700" title="Lưu nhanh 1-click (Local + Cloud Vault)">💾 Lưu nhanh</button>
      <button type="button" onclick="phProteusToolbarAction('loadSaved')" class="px-2 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-sky-300 border border-slate-700" title="Mở mạch đã lưu nhanh">📂 Mở lưu</button>
      <button type="button" onclick="phProteusToolbarAction('exportJson')" class="px-2 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-emerald-300 border border-slate-700" title="Xuất file JSON mạch">⬇ JSON</button>
      <button type="button" onclick="phProteusToolbarAction('importJson')" class="px-2 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-violet-300 border border-violet-700" title="Nhập mạch từ JSON">⬆ Nhập</button>
    </div>
  `;
}

function phProteusRenderWireHintHtml(c) {
  if (!c.selectedPin) return '';
  const srcNode = c.nodes.find(n => n.id === c.selectedPin.nodeId);
  const srcLbl = srcNode?.type === 'JUNCTION'
    ? 'Điểm bẻ góc (DOT)'
    : `${PH_PROTEUS_MODELS[srcNode?.type]?.code || c.selectedPin.nodeId}.${c.selectedPin.pinId}`;
  const bends = _phPrWireTrail.length;
  const modeText = phProteusSnapGrid
    ? `<b>Đi thẳng theo lưới 20px</b> (bấm nền 1 lần để bẻ góc, giữ <kbd class="px-1 rounded bg-slate-800 text-slate-200">Shift</kbd> đi tự do)`
    : `<b>Chế độ đi tự do</b> (giữ <kbd class="px-1 rounded bg-slate-800 text-slate-200">Shift</kbd> để bám lưới 20px &amp; khóa trục thẳng)`;
  return `
    <div class="px-3 py-1.5 rounded-lg bg-sky-950/60 border border-sky-400/60 text-xs text-sky-200 font-mono flex flex-wrap items-center justify-between gap-2">
      <span>🔌 Đang kéo dây từ <b>${phPrEsc(srcLbl)}</b>${bends ? ` (${bends} góc bẻ)` : ''} → ${modeText} • <b>Chuột phải</b> lùi góc • <b>Esc</b> hủy.</span>
      <div class="flex items-center gap-1.5 shrink-0">
        ${bends ? `<button type="button" onclick="phProteusStepBackWireHold()" class="px-2 py-0.5 rounded bg-amber-600/80 hover:bg-amber-500 text-white text-[11px] font-sans font-bold">↶ Lùi 1 góc</button>` : ''}
        <button type="button" onclick="phProteusCancelWireHold()" class="px-2 py-0.5 rounded bg-rose-600/80 hover:bg-rose-500 text-white text-[11px] font-sans font-bold">✕ Hủy dây</button>
      </div>
    </div>
  `;
}

function phProteusRenderToolModeHtml() {
  const isOrtho = phProteusWireStyle === 'ortho';
  return `
    <button type="button" onclick="phProteusSetToolMode('select')" title="Chọn & kéo khoanh vùng nhiều IC (Phím V)"
      class="px-2.5 py-1 rounded-lg font-bold transition ${phProteusToolMode === 'select' ? 'bg-sky-600 text-white' : 'text-slate-300 hover:text-white'}">↖ Chọn vùng (V)</button>
    <button type="button" onclick="phProteusSetToolMode('pan')" title="Kéo di chuyển toàn bộ bảng mạch (Phím H hoặc giữ Space / Chuột phải)"
      class="px-2.5 py-1 rounded-lg font-bold transition ${phProteusToolMode === 'pan' ? 'bg-amber-500 text-slate-950' : 'text-slate-300 hover:text-white'}">✋ Kéo bảng (H)</button>
    <span class="w-px my-1 bg-slate-700/80"></span>
    <button type="button" onclick="phProteusToggleWireStyle()" title="Đổi kiểu đi dây Cong / Vuông góc né thân IC (Phím R)"
      class="px-2.5 py-1 rounded-lg font-bold transition ${isOrtho ? 'bg-emerald-600 text-white' : 'text-slate-300 hover:text-white'}">${isOrtho ? '⎾ Dây vuông (R)' : '〰 Dây cong (R)'}</button>
    <span class="w-px my-1 bg-slate-700/80"></span>
    <button type="button" onclick="phProteusToggleGridSnap()" title="Bật/tắt bám lưới 20px &amp; khóa trục thẳng (Phím G • Giữ Shift để đảo nhanh)"
      class="px-2.5 py-1 rounded-lg font-bold transition ${phProteusSnapGrid ? 'bg-cyan-600 text-white' : 'text-slate-300 hover:text-white'}">${phProteusSnapGrid ? '⊞ Lưới 20px (G)' : '⊹ Tự do (G)'}</button>
  `;
}

function phProteusRenderPresetsGridHtml(c, bp) {
  const isSap = !bp || bp.id === 'sap1_8bit';
  const activePresetCat = phProteusPresetCat === 'auto' ? (isSap ? 'digital' : 'analog') : phProteusPresetCat;
  const filteredPresets = Object.entries(PH_PROTEUS_PRESETS).filter(([, p]) => {
    const pCat = p.cat || (p.proj === 'analog_comp' ? 'analog' : 'digital');
    return activePresetCat === 'all' || pCat === activePresetCat;
  });
  return filteredPresets.map(([k, p]) => {
    const active = c.presetKey === k;
    return `
      <div class="flex items-center gap-1 rounded-xl border p-1.5 transition ${active ? 'bg-sky-950/50 border-sky-400/70' : 'bg-slate-950/80 border-slate-800 hover:border-slate-600'}">
        <button type="button" onclick="phProteusLoadPreset('${k}')" class="flex-1 text-left px-1.5 py-0.5 text-[11px] font-medium ${active ? 'text-white font-bold' : 'text-slate-300 hover:text-white'} truncate" title="Thay toàn bộ mạch bằng mẫu này">${phPrEsc(p.name)}</button>
        <button type="button" onclick="phProteusAppendPreset('${k}')" class="px-2 py-1 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/30 text-emerald-300 border border-emerald-500/30 text-[10px] font-bold shrink-0" title="Ghép thêm khối mạch này vào sandbox đang mở">+ Ghép</button>
      </div>
    `;
  }).join('');
}

function phProteusRefreshSvgOnly(skipSolve) {
  const c = phProteusGetCircuit();
  if (!skipSolve) phProteusSolveCircuit(c, false);
  const scene = document.getElementById('phPrScene');
  if (scene) {
    scene.innerHTML = phProteusRenderSceneInnerHtml(c);
    return;
  }
  const wrap = document.getElementById('phProteusCanvasWrap');
  if (wrap) {
    wrap.innerHTML = phProteusRenderSvgHtml(c);
    phProteusAttachSvgEvents();
  }
}

function phProteusRefreshLive(skipSolve, keepInspector) {
  const c = phProteusGetCircuit();
  if (!skipSolve) phProteusSolveCircuit(c, false);
  if (c.selectedWireId && !c.wires.some(w => w.id === c.selectedWireId)) c.selectedWireId = null;
  const scene = document.getElementById('phPrScene');
  if (scene) {
    scene.innerHTML = phProteusRenderSceneInnerHtml(c);
  } else {
    const wrap = document.getElementById('phProteusCanvasWrap');
    if (wrap) {
      wrap.innerHTML = phProteusRenderSvgHtml(c);
      phProteusAttachSvgEvents();
    } else {
      phProteusRefreshSandbox(true);
      return;
    }
  }
  const prevWire = document.getElementById('phPrPreviewWire');
  if (prevWire && !c.selectedPin) prevWire.setAttribute('visibility', 'hidden');
  const svg = document.getElementById('phProteusSvg');
  if (svg) svg.style.cursor = (phProteusToolMode === 'pan' || _phProteusSpaceDown) ? 'grab' : 'crosshair';
  const undoEl = document.getElementById('phPrUndoRedoMount');
  if (undoEl) undoEl.innerHTML = phProteusRenderUndoRedoHtml(c);
  const actEl = document.getElementById('phPrActionBarMount');
  if (actEl) actEl.innerHTML = phProteusRenderActionBarHtml(c);
  const hintEl = document.getElementById('phPrWireHintMount');
  if (hintEl) hintEl.innerHTML = phProteusRenderWireHintHtml(c);
  const toolEl = document.getElementById('phPrToolModeMount');
  if (toolEl) toolEl.innerHTML = phProteusRenderToolModeHtml();
  const warnEl = document.getElementById('phPrWarningsMount');
  if (warnEl) {
    warnEl.innerHTML = c.warnings.length
      ? `<div class="px-3 py-2 rounded-lg bg-rose-950/60 border border-rose-500 text-xs text-rose-200 font-semibold space-y-0.5">${c.warnings.map(w => `<div>⚠️ ${phPrEsc(w)}</div>`).join('')}</div>`
      : '';
  }
  const statEl = document.getElementById('phPrStatusCount');
  if (statEl) {
    const jCnt = c.nodes.filter(n => n.type === 'JUNCTION').length;
    const icCnt = c.nodes.length - jCnt;
    statEl.textContent = `IC/Khối: ${icCnt}${jCnt ? ` • Điểm bẻ: ${jCnt}` : ''} • Dây nối: ${c.wires.length}${c._hasDraft ? ' • Tự lưu nháp ✓' : ''}`;
  }
  const preEl = document.getElementById('phPrPresetsGridMount');
  if (preEl) {
    const bp = typeof phGetBlueprint === 'function' ? phGetBlueprint() : null;
    preEl.innerHTML = phProteusRenderPresetsGridHtml(c, bp);
  }
  if (!keepInspector) {
    const inspEl = document.getElementById('phPrInspectorMount');
    if (inspEl) inspEl.innerHTML = phProteusRenderInspectorHtml(c);
  }
  if (typeof phProteusRefreshOpenPropModal === 'function') phProteusRefreshOpenPropModal();
}

function phProteusRefreshSandbox(skipSolve) {
  const mount = document.getElementById('phProteusRootMount') || document.getElementById('phSimRootMount');
  if (!mount) return;
  const c = phProteusGetCircuit();
  if (!skipSolve) phProteusSolveCircuit(c, false);
  const bp = typeof phGetBlueprint === 'function' ? phGetBlueprint() : null;
  mount.innerHTML = phRenderProteusSandbox(bp, true);
  if (typeof lucide !== 'undefined') lucide.createIcons();
  phProteusAttachSvgEvents();
}

function renderProteusWorkspace() {
  const view = document.getElementById('proteusAppView');
  if (!view) return;
  const badge = document.getElementById('prHeaderBadge');
  if (badge) badge.textContent = String(Object.keys(PH_PROTEUS_MODELS).length);
  const c = phProteusGetCircuit();
  phProteusSolveCircuit(c, false);
  const bp = typeof phGetBlueprint === 'function' ? phGetBlueprint() : null;
  view.innerHTML = `<div id="phProteusRootMount">${phRenderProteusSandbox(bp, true)}</div>`;
  if (typeof lucide !== 'undefined') lucide.createIcons();
  phProteusMountSandbox();
}

function phRenderProteusSandbox(bp, alreadySolved) {
  phProteusBindKeyboardOnce();
  const c = phProteusGetCircuit();
  const v = phProteusEnsureView(c);
  if (!alreadySolved) phProteusSolveCircuit(c, false);
  const isSap = !bp || bp.id === 'sap1_8bit';
  const activePresetCat = phProteusPresetCat === 'auto' ? (isSap ? 'digital' : 'analog') : phProteusPresetCat;
  const allPresets = Object.entries(PH_PROTEUS_PRESETS);
  const digPresetCount = allPresets.filter(([, p]) => (p.cat || (p.proj === 'analog_comp' ? 'analog' : 'digital')) === 'digital').length;
  const anaPresetCount = allPresets.filter(([, p]) => (p.cat || (p.proj === 'analog_comp' ? 'analog' : 'digital')) === 'analog').length;

  return `
    <div class="flex flex-col gap-3">
      <!-- 1. Free Component Library (1-click spawn ANY Digital + Analog + Mixed + Source/Probe) -->
      <div class="bg-slate-900 border border-slate-800 rounded-2xl p-3.5 flex flex-col gap-2.5">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 class="font-bold text-sm text-white">Mini-Proteus Sandbox Tự Do (Pan • Zoom • Chọn vùng • Digital + Analog)</h3>
            <p class="text-[11px] text-slate-400">IC &amp; dây mặc định <b class="text-emerald-300">bắt đúng từng ô lưới 20px</b> và đi đường thẳng vuông góc (giữ <kbd class="px-1 rounded bg-slate-800 text-slate-200">Shift</kbd> để kéo/đi tự do) • Bấm 1 lần trên nền để bẻ góc • Chuột phải lùi góc • Nháy đúp IC xem thuộc tính.</p>
          </div>
          <div id="phPrUndoRedoMount" class="flex items-center gap-1.5 flex-wrap">
            ${phProteusRenderUndoRedoHtml(c)}
          </div>
        </div>

        <!-- Category tabs + Search + 1-click chips -->
        <div class="flex flex-wrap items-center gap-1.5 pt-2 border-t border-slate-800">
          ${(() => {
            const allModels = Object.values(PH_PROTEUS_MODELS);
            const ioCount = allModels.filter(m => m.kind === 'source' || m.kind === 'probe' || m.kind === 'junction').length;
            const digCount = allModels.filter(m => m.kind === 'digital').length;
            const anaCount = allModels.filter(m => m.kind === 'analog' || m.kind === 'mixed').length;
            return [
              ['all', `Tất cả (${allModels.length})`],
              ['io', `Nguồn & Đo (${ioCount})`],
              ['digital', `Digital TTL (${digCount})`],
              ['analog', `Analog & Mixed (${anaCount})`]
            ];
          })().map(([cat, lbl]) => `
            <button type="button" onclick="phProteusFilterLib('${cat}')" class="px-2 py-1 rounded-lg text-[11px] font-semibold border transition ${phProteusLibCat === cat ? 'bg-sky-600 text-white border-sky-400' : 'bg-slate-950 text-slate-400 border-slate-800 hover:text-white'}">${lbl}</button>
          `).join('')}
          <input id="phPrLibSearch" type="text" value="${phPrEsc(phProteusLibQuery)}" oninput="phProteusFilterLib(null,this.value)" placeholder="Tìm (+5V, GND, ±12V, R_PU, 74LS...)"
            class="bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1 text-xs text-slate-100 placeholder-slate-500 focus:outline-none focus:border-sky-500 ml-auto w-52">
        </div>
        <div id="phPrLibChipsWrap" class="flex flex-wrap gap-1.5">
          ${phProteusRenderLibChipsHtml()}
        </div>

        <!-- Action Toolbar -->
        <div id="phPrActionBarMount" class="flex flex-wrap items-center gap-1.5 pt-2 border-t border-slate-800 text-xs">
          ${phProteusRenderActionBarHtml(c)}
        </div>

        <div id="phPrSaveLibFormMount">${phProteusRenderSaveLibFormHtml(c)}</div>

        <div id="phPrInspectorMount">${phProteusRenderInspectorHtml(c)}</div>

        <div id="phPrWireHintMount">${phProteusRenderWireHintHtml(c)}</div>
        <div id="phPrWarningsMount">
          ${c.warnings.length ? `
            <div class="px-3 py-2 rounded-lg bg-rose-950/60 border border-rose-500 text-xs text-rose-200 font-semibold space-y-0.5">
              ${c.warnings.map(w => `<div>⚠️ ${phPrEsc(w)}</div>`).join('')}
            </div>
          ` : ''}
        </div>
      </div>

      <!-- 2. Infinite Pan/Zoom/Marquee Schematic Canvas with Floating HUD -->
      <div class="relative bg-[#070b14] border border-slate-800 rounded-2xl overflow-hidden">
        <!-- Top-Left Tool Mode Switcher (Select Marquee vs Hand Pan) -->
        <div id="phPrToolModeMount" class="absolute top-2.5 left-2.5 z-10 inline-flex rounded-xl bg-slate-900/90 backdrop-blur border border-slate-700 p-0.5 text-[11px] shadow-lg">
          ${phProteusRenderToolModeHtml()}
        </div>

        <!-- Bottom-Right Zoom & Fit HUD -->
        <div class="absolute bottom-2.5 right-2.5 z-10 inline-flex items-center gap-1 rounded-xl bg-slate-900/90 backdrop-blur border border-slate-700 px-1.5 py-1 text-xs shadow-lg font-mono">
          <button type="button" onclick="phProteusZoomAt(1/1.2)" class="w-7 h-7 rounded-lg bg-slate-800 hover:bg-slate-700 text-white font-bold" title="Thu nhỏ (-)">−</button>
          <button id="phPrZoomBadge" type="button" onclick="phProteusResetZoom100()" class="px-2 h-7 rounded-lg hover:bg-slate-800 text-sky-300 font-bold" title="Đặt lại 100%">${Math.round(v.zoom * 100)}%</button>
          <button type="button" onclick="phProteusZoomAt(1.2)" class="w-7 h-7 rounded-lg bg-slate-800 hover:bg-slate-700 text-white font-bold" title="Phóng to (+)">+</button>
          <button type="button" onclick="phProteusFitView()" class="px-2 h-7 rounded-lg bg-sky-600/20 hover:bg-sky-600/35 text-sky-300 border border-sky-500/40 font-sans text-[11px] font-bold" title="Căn vừa toàn bộ mạch (Phím 0)">⊡ Vừa khung</button>
        </div>

        <div id="phProteusCanvasWrap">${phProteusRenderSvgHtml(c)}</div>
      </div>

      <!-- 3. Personal Saved Circuits & Favorites Library -->
      <div id="phPrMyLibraryMount">
        ${phProteusRenderUserLibraryHtml(c)}
      </div>

      <!-- 4. Rich Ready-Made Presets Library (Load OR Append onto sandbox!) -->
      <div class="bg-slate-900 border border-slate-800 rounded-2xl p-3.5 flex flex-col gap-2.5">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <span class="text-xs font-bold text-white">Kho Mạch Mẫu Sẵn (Gọi thay mạch hoặc bấm "+ Ghép" để chèn thêm vào mạch hiện tại)</span>
          <div class="inline-flex rounded-lg bg-slate-950 border border-slate-700 p-0.5 text-[11px]">
            ${[
              ['digital', `Mẫu Digital / SAP-1 (${digPresetCount})`],
              ['analog', `Mẫu Analog & Mixed (${anaPresetCount})`],
              ['all', `Tất cả (${allPresets.length})`]
            ].map(([cat, lbl]) => `
              <button type="button" onclick="phProteusSetPresetCat('${cat}')" class="px-2.5 py-1 rounded font-semibold ${activePresetCat === cat ? 'bg-violet-600 text-white' : 'text-slate-400 hover:text-white'}">${lbl}</button>
            `).join('')}
          </div>
        </div>
        <div id="phPrPresetsGridMount" class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-1.5">
          ${phProteusRenderPresetsGridHtml(c, bp)}
        </div>
      </div>

      <div class="px-3 py-2 bg-slate-900/70 border border-slate-800 rounded-xl text-[11px] text-slate-400 flex flex-wrap gap-3 justify-between">
        <span>Phím tắt: <b class="text-slate-200">V</b> Chọn vùng • <b class="text-slate-200">H / Space</b> Kéo bảng • <b class="text-slate-200">R</b> Dây cong/vuông • <b class="text-slate-200">G</b> Lưới 20px • <b class="text-slate-200">Alt+Click</b> Đặt điểm bẻ • <b class="text-slate-200">+ / − / 0</b> Zoom &amp; Vừa khung • <b class="text-slate-200">Ctrl+A/C/V/D/Z/Y</b> • <b class="text-slate-200">←↑→↓</b> Dịch 20px (Shift: 5px) • <b class="text-slate-200">Del</b> Xóa</span>
        <span id="phPrStatusCount" class="font-mono text-slate-300">IC/Khối: ${c.nodes.length} • Dây nối: ${c.wires.length}${c._hasDraft ? ' • Tự lưu nháp ✓' : ''}</span>
      </div>
    </div>
  `;
}

function phProteusMountSandbox() {
  phProteusBindKeyboardOnce();
  phProteusAttachSvgEvents();
}
