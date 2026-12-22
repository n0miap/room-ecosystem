/**
 * Pure, zero-DOM/Three.js logic module for 3D Anna Desktop Pet:
 * - Taskbar-anchored window layout & dynamic size math
 * - Drag-and-drop pendulum physics & gravity fall/bounce landing
 * - 3-mode taskbar locomotion (wander / follow / stay)
 * - Headpat & poke interaction detection
 * - Live bilingual JP + Vietsub parsing, emotion inference, and WebAudio lip-sync vowel mapping
 */

export const PET_MODES = ["wander", "follow", "stay"];
export const PET_SIZE_MIN = 120;
export const PET_SIZE_MAX = 340;
export const PET_SIZE_DEFAULT = 210;

export const MODE_META = {
  wander: { label: "Tự đi dạo", shortLabel: "Đi dạo", icon: "🚶" },
  follow: { label: "Theo chuột dọc Taskbar", shortLabel: "Theo chuột", icon: "🖱️" },
  stay: { label: "Đứng yên", shortLabel: "Đứng yên", icon: "🧍" },
};

export const POKE_REACTIONS = [
  { jp: "ちょっ… くすぐったいよ！", vi: "Khoan đã... nhột quá đi!", mood: "surprised", morphs: { bikkuri: 0.85, blush: 0.6 } },
  { jp: "もー！ つつかないでよ〜", vi: "Thôi mà! Đừng chọc mình nữa~", mood: "pout", morphs: { jitome: 0.85, pout_mouth: 0.75, pout_u: 0.4, blush: 0.5 } },
  { jp: "な、なに？ 呼んだ？", vi: "Gì, gì thế? Gọi mình hả?", mood: "wink", morphs: { wink: 0.9, nikkori: 0.7, blush: 0.3 } },
  { jp: "えへへ、かまってほしいの？", vi: "Ehehe, muốn mình chơi cùng hả?", mood: "happy", morphs: { star_eye: 0.9, joy: 0.65, blush: 0.45 } },
];

export const HEADPAT_REACTIONS = [
  { jp: "えへへ… 気持ちいい〜", vi: "Ehehe... dễ chịu quá~", morphs: { smile: 0.85, blush: 0.9, nikkori: 0.8 } },
  { jp: "も、もっと撫でてくれてもいいよ？", vi: "Xoa thêm chút nữa cũng được đó~", morphs: { heart_eye: 0.85, blush: 0.9, nikkori: 0.85 } },
  { jp: "ふにゃ〜… 落ち着くね", vi: "Hựaa~... dễ chịu ghê luôn", morphs: { nagomi_eye: 0.9, blush: 0.8, nikkori: 0.75 } },
];

export function clamp(val, min, max) {
  return Math.max(min, Math.min(max, val));
}

export function normalizePetSize(size) {
  const n = Number(size);
  if (!Number.isFinite(n)) return PET_SIZE_DEFAULT;
  return clamp(Math.round(n), PET_SIZE_MIN, PET_SIZE_MAX);
}

export function nextPetMode(currentMode) {
  const idx = PET_MODES.indexOf(currentMode);
  return PET_MODES[(idx + 1) % PET_MODES.length];
}

/**
 * Compute compact/expanded native window dimensions & position so Anna's feet stay
 * flush with workArea.bottom (top edge of Windows Taskbar) and horizontal center stays steady.
 */
export function computePetWindowLayout({
  petSize = PET_SIZE_DEFAULT,
  bubbleOpen = false,
  menuOpen = false,
  reactionOpen = false,
  scale = 1.0,
  workArea = { left: 0, top: 0, right: 1920, bottom: 1040 },
  anchorCenterX = null,
} = {}) {
  const cleanSize = normalizePetSize(petSize);
  const safeScale = clamp(Number(scale) || 1.0, 0.75, 4.0);
  const wLeft = Number(workArea?.left ?? 0);
  const wTop = Number(workArea?.top ?? 0);
  const rawRight = Number(workArea?.right ?? 1920);
  const rawBottom = Number(workArea?.bottom ?? 1040);
  const availPhysW = Math.max(160, rawRight - wLeft);
  const availPhysH = Math.max(160, rawBottom - wTop);
  const maxCssW = Math.max(160, Math.floor(availPhysW / safeScale));
  const maxCssH = availPhysH / safeScale;

  let stageCssH = cleanSize;
  if (stageCssH > maxCssH) {
    stageCssH = Math.max(80, Math.floor(maxCssH));
  }
  const stageCssW = Math.min(maxCssW, Math.max(152, Math.round(stageCssH * 0.86)));

  let topHeadroomCss = 22;
  if (bubbleOpen) {
    topHeadroomCss = 308;
  } else if (menuOpen) {
    topHeadroomCss = 390;
  } else if (reactionOpen) {
    topHeadroomCss = 76;
  }
  // Cap upward headroom so physH never exceeds monitor workArea height (keeps feet flush on Taskbar at 150%+ DPI)
  const maxHeadroomCss = Math.max(0, Math.floor(maxCssH - stageCssH));
  topHeadroomCss = Math.min(topHeadroomCss, maxHeadroomCss);

  let cssW = Math.max(216, stageCssW + 16);
  if (bubbleOpen || menuOpen) {
    cssW = Math.max(344, stageCssW + 24);
  } else if (reactionOpen) {
    cssW = Math.max(248, stageCssW + 16);
  }
  cssW = Math.min(cssW, maxCssW);

  let cssH = stageCssH + topHeadroomCss;
  let physW = Math.min(availPhysW, Math.round(cssW * safeScale));
  let physH = Math.round(cssH * safeScale);
  if (physH > availPhysH) {
    physH = availPhysH;
    cssH = Math.floor(physH / safeScale);
    topHeadroomCss = Math.max(0, cssH - stageCssH);
  }

  const wRight = Math.max(wLeft + physW, rawRight);
  const wBottom = Math.max(wTop + physH, rawBottom);

  const defaultCenter = wLeft + (wRight - wLeft) * 0.82;
  const hasAnchor =
    anchorCenterX !== null &&
    anchorCenterX !== undefined &&
    anchorCenterX !== "" &&
    Number.isFinite(Number(anchorCenterX));
  const targetCenter = hasAnchor ? Number(anchorCenterX) : defaultCenter;
  const winX = Math.round(clamp(targetCenter - physW / 2, wLeft, wRight - physW));
  const groundY = Math.round(wBottom - physH);

  return {
    petSize: cleanSize,
    scale: safeScale,
    stageCssW,
    stageCssH,
    topHeadroomCss,
    cssW,
    cssH,
    physW,
    physH,
    winX,
    groundY,
    anchorCenterX: winX + physW / 2,
  };
}

/**
 * Step drag-pendulum and gravity fall / Taskbar landing bounce physics.
 * Mutates and returns state.
 */
export function stepDragAndFallPhysics(state, dt, { workArea, scale = 1.0, winH = 240, winW = 220 } = {}) {
  const safeDt = clamp(Number(dt) || 0.016, 0.001, 0.08);
  const safeScale = clamp(Number(scale) || 1.0, 0.75, 4.0);
  const wLeft = Number(workArea?.left ?? 0);
  const wTop = Number(workArea?.top ?? 0);
  const wRight = Math.max(wLeft + winW, Number(workArea?.right ?? 1920));
  const wBottom = Math.max(wTop + winH, Number(workArea?.bottom ?? 1040));
  const groundY = Math.round(wBottom - winH);

  if (state.physicsState === "dragging") {
    // Spring-pendulum driven by horizontal drag velocity so legs dangle & sway realistically
    const dragAcc = clamp(-(state.dragVx || 0) / (900 * safeScale), -0.95, 0.95);
    const springK = 36.0;
    const damping = 5.4;
    const accel = (dragAcc - (state.dangleAngle || 0)) * springK - (state.dangleVel || 0) * damping;
    state.dangleVel = (state.dangleVel || 0) + accel * safeDt;
    state.dangleAngle = clamp((state.dangleAngle || 0) + state.dangleVel * safeDt, -0.85, 0.85);
    state.dragVx = (state.dragVx || 0) * Math.exp(-10 * safeDt);
    state.winY = Math.round(clamp(state.winY, wTop, groundY));
    state.vy = 0;
    return state;
  }

  if (state.physicsState === "falling") {
    const gravity = 2900 * safeScale;
    state.vy = (state.vy || 0) + gravity * safeDt;
    state.winY = (state.winY || 0) + state.vy * safeDt;
    // Clamp X cleanly inside monitor work area while preserving the exact drop column
    state.winX = clamp(state.winX, wLeft, wRight - winW);
    // Gentle pendulum decay while falling
    state.dangleAngle = (state.dangleAngle || 0) * Math.exp(-7 * safeDt);
    state.dangleVel = (state.dangleVel || 0) * Math.exp(-7 * safeDt);

    if (state.winY >= groundY) {
      state.winY = groundY;
      state.vy = 0;
      state.physicsState = "landing";
      state.landingTimer = 0.34;
      state.landingDuration = 0.34;
      state.dangleAngle = 0;
      state.dangleVel = 0;
    }
    return state;
  }

  if (state.physicsState === "landing") {
    state.winY = groundY;
    state.landingTimer = Math.max(0, (state.landingTimer || 0) - safeDt);
    if (state.landingTimer <= 0) {
      state.physicsState = "grounded";
    }
    return state;
  }

  // Grounded
  state.physicsState = "grounded";
  state.winY = groundY;
  state.vy = 0;
  state.dangleAngle = (state.dangleAngle || 0) * Math.exp(-10 * safeDt);
  state.dangleVel = 0;
  return state;
}

/**
 * Step 3-mode taskbar locomotion:
 * - "wander": autonomous patrol along taskbar with random idle pauses & occasional charm poses
 * - "follow": smoothly walks along taskbar toward desktop cursor X
 * - "stay": remains grounded at current X, subtly looking toward cursor
 */
export function stepLocomotion(state, dt, env = {}) {
  const safeDt = clamp(Number(dt) || 0.016, 0.001, 0.08);
  const scale = clamp(Number(env.scale) || 1.0, 0.75, 4.0);
  const winW = Number(env.winW) || 220;
  const workLeft = Number(env.workLeft ?? 0);
  const workRight = Math.max(workLeft + winW, Number(env.workRight ?? 1920));
  const minX = workLeft;
  const maxX = Math.max(workLeft, workRight - winW);
  const centerX = (state.winX || 0) + winW / 2;
  const hasCursorX =
    env.cursorX !== null &&
    env.cursorX !== undefined &&
    env.cursorX !== "" &&
    Number.isFinite(Number(env.cursorX));
  const cursorX = hasCursorX ? Number(env.cursorX) : centerX;
  const paused = Boolean(env.paused) || state.physicsState !== "grounded";
  const rng = typeof env.rng === "function" ? env.rng : Math.random;

  let desiredVx = 0;
  let targetYaw = 0;

  if (paused) {
    desiredVx = 0;
    targetYaw = env.faceFrontWhenPaused ? 0 : (state.facingYaw || 0) * 0.5;
  } else if (state.mode === "stay") {
    desiredVx = 0;
    targetYaw = clamp((cursorX - centerX) / (580 * scale), -0.34, 0.34);
    state.autoIdlePose = null;
  } else if (state.mode === "follow") {
    state.autoIdlePose = null;
    const dx = cursorX - centerX;
    const stopDeadzone = 42 * scale;
    const startDeadzone = 66 * scale;
    const wasMoving = Math.abs(state.vx || 0) > 12 * scale;
    const threshold = wasMoving ? stopDeadzone : startDeadzone;

    if (Math.abs(dx) > threshold) {
      const dir = Math.sign(dx);
      const speed = clamp(Math.abs(dx) * 1.15, 115 * scale, 265 * scale);
      // Do not keep walking into monitor edge
      if ((dir < 0 && state.winX <= minX + 1) || (dir > 0 && state.winX >= maxX - 1)) {
        desiredVx = 0;
        targetYaw = dir * 0.32;
      } else {
        desiredVx = dir * speed;
        targetYaw = dir * 0.68;
      }
    } else {
      desiredVx = 0;
      targetYaw = clamp(dx / (280 * scale), -0.28, 0.28);
    }
  } else {
    // "wander" mode
    if (!state.wanderSubState) {
      state.wanderSubState = "idle";
      state.wanderTimer = 2.0;
    }

    if (state.wanderSubState === "walk") {
      const targetX = clamp(Number(state.wanderTargetX ?? state.winX), minX, maxX);
      const dx = targetX - state.winX;
      if (Math.abs(dx) <= 6 * scale) {
        state.winX = targetX;
        state.wanderSubState = "idle";
        state.wanderTimer = 3.2 + rng() * 4.5;
        // Occasionally do a cute brief sit or wave during idle pause
        const roll = rng();
        if (roll < 0.2) {
          state.autoIdlePose = "sit";
          state.wanderTimer = 4.5 + rng() * 3.5;
        } else if (roll < 0.34) {
          state.autoIdlePose = "wave";
          state.wanderTimer = 2.4;
        } else {
          state.autoIdlePose = null;
        }
        desiredVx = 0;
        targetYaw = 0;
      } else {
        const dir = Math.sign(dx);
        desiredVx = dir * 105 * scale;
        targetYaw = dir * 0.66;
        state.autoIdlePose = null;
      }
    } else {
      desiredVx = 0;
      targetYaw = clamp((cursorX - centerX) / (700 * scale), -0.25, 0.25);
      state.wanderTimer = (state.wanderTimer ?? 2.5) - safeDt;
      if (state.wanderTimer <= 0) {
        state.autoIdlePose = null;
        const span = Math.max(0, maxX - minX);
        if (span > 40 * scale) {
          let nextTarget = minX + rng() * span;
          const minStep = Math.min(span * 0.45, 160 * scale);
          if (Math.abs(nextTarget - state.winX) < minStep) {
            nextTarget = state.winX + (state.winX - minX > span * 0.5 ? -minStep : minStep);
          }
          state.wanderTargetX = clamp(nextTarget, minX, maxX);
          state.wanderSubState = "walk";
        } else {
          state.wanderTimer = 4.0;
        }
      }
    }
  }

  const velAlpha = 1 - Math.exp(-10 * safeDt);
  state.vx = (state.vx || 0) + (desiredVx - (state.vx || 0)) * velAlpha;
  if (Math.abs(state.vx) < 2 && desiredVx === 0) state.vx = 0;

  if (!paused && Math.abs(state.vx) > 1) {
    state.winX = clamp((state.winX || 0) + state.vx * safeDt, minX, maxX);
  }

  const speedNorm = clamp(Math.abs(state.vx) / (110 * scale), 0, 1.35);
  const targetWalkBlend = desiredVx !== 0 ? clamp(speedNorm, 0, 1) : 0;
  state.walkBlend = (state.walkBlend || 0) + (targetWalkBlend - (state.walkBlend || 0)) * (1 - Math.exp(-9 * safeDt));
  if (state.walkBlend > 0.02) {
    state.walkPhase = ((state.walkPhase || 0) + safeDt * (6.2 + speedNorm * 2.2)) % (Math.PI * 2);
  }

  const yawAlpha = 1 - Math.exp(-7.5 * safeDt);
  state.facingYaw = (state.facingYaw || 0) + (targetYaw - (state.facingYaw || 0)) * yawAlpha;
  return state;
}

/**
 * Track back-and-forth pointer strokes over Anna's head to detect a headpat ("xoa đầu").
 */
export function updateHeadpatTracker(tracker, { x, nowMs, isHeadZone }) {
  if (!isHeadZone) {
    tracker.lastX = null;
    tracker.flips = 0;
    tracker.travel = 0;
    return false;
  }
  if (tracker.cooldownUntil && nowMs < tracker.cooldownUntil) {
    tracker.lastX = x;
    return false;
  }
  if (tracker.lastTime && nowMs - tracker.lastTime > 900) {
    tracker.flips = 0;
    tracker.travel = 0;
    tracker.lastDir = 0;
  }
  if (tracker.lastX !== null && tracker.lastX !== undefined) {
    const dx = x - tracker.lastX;
    if (Math.abs(dx) >= 4) {
      const dir = Math.sign(dx);
      tracker.travel = (tracker.travel || 0) + Math.abs(dx);
      if (tracker.lastDir && dir !== tracker.lastDir) {
        tracker.flips = (tracker.flips || 0) + 1;
      }
      tracker.lastDir = dir;
      tracker.lastTime = nowMs;
    }
  } else {
    tracker.lastTime = nowMs;
  }
  tracker.lastX = x;

  if ((tracker.flips || 0) >= 2 && (tracker.travel || 0) >= 42) {
    tracker.flips = 0;
    tracker.travel = 0;
    tracker.cooldownUntil = nowMs + 2200;
    return true;
  }
  return false;
}

/**
 * Parse live SSE stream text or final done payload into Japanese speech + Vietsub subtitle.
 */
const JP_CHAR_RE = /[\u3040-\u30ff\u4e00-\u9faf]/;

export function parseBilingualReply(rawText = "", doneData = null) {
  if (doneData && typeof doneData === "object") {
    const speak = String(doneData.speak_text || "").trim();
    const sub = String(doneData.subtitle_text || "").trim();
    const reply = String(doneData.reply_text || "").trim();

    if (reply.includes("---VIETSUB---")) {
      const [jpPart, viPart] = reply.split("---VIETSUB---", 2);
      const jpClean = jpPart.trim();
      const viClean = viPart.trim();
      return {
        jpText: jpClean || speak,
        viText: viClean || sub || jpClean,
        hasJp: Boolean(jpClean || (speak && speak !== viClean)),
        streamingJpOnly: false,
      };
    }

    if (speak && sub && speak !== sub) {
      return {
        jpText: speak,
        viText: sub,
        hasJp: true,
        streamingJpOnly: false,
      };
    }

    const single = sub || reply || speak;
    const looksJp = JP_CHAR_RE.test(speak) && !sub;
    return {
      jpText: looksJp ? speak : "",
      viText: single,
      hasJp: looksJp,
      streamingJpOnly: false,
    };
  }

  const raw = String(rawText || "");
  if (raw.includes("---VIETSUB---")) {
    const [jpPart, viPart] = raw.split("---VIETSUB---", 2);
    return {
      jpText: jpPart.trim(),
      viText: viPart.trim(),
      hasJp: Boolean(jpPart.trim()),
      streamingJpOnly: false,
    };
  }

  const trimmed = raw.trim();
  if (trimmed && JP_CHAR_RE.test(trimmed)) {
    return {
      jpText: trimmed,
      viText: "",
      hasJp: true,
      streamingJpOnly: true,
    };
  }
  return {
    jpText: "",
    viText: trimmed,
    hasJp: false,
    streamingJpOnly: false,
  };
}

/**
 * Infer Anna's facial expression & subtle gesture automatically from reply preset and content.
 */
export function inferEmotionFromReply({ preset = "playful", viText = "", jpText = "" } = {}) {
  const combined = `${viText || ""} ${jpText || ""}`.toLowerCase();
  const cleanPreset = String(preset || "playful").toLowerCase();

  if (/(yêu|thích quá|thương|cưng|♥|♡|大好き|すき|きゅん)/.test(combined)) {
    return { mood: "love", label: "💖 Rung rinh", morphs: { heart_eye: 1.0, blush: 0.78, nikkori: 0.8 }, gesture: "shy" };
  }
  if (/(phồng má|hứ|dỗi|bực|không thèm|đồ ngốc|ぷん|もう！|べつに|ばか|むぅ)/.test(combined)) {
    return { mood: "pout", label: "😤 Phồng má", morphs: { jitome: 0.82, pout_mouth: 0.72, pout_u: 0.45, blush: 0.48 }, gesture: "pout" };
  }
  if (/(ngại|xấu hổ|đỏ mặt|えへへ|照れ|はずかし)/.test(combined)) {
    return { mood: "shy", label: "😳 Ngại ngùng", morphs: { blush: 0.9, nikkori: 0.55, smile: 0.35 }, gesture: "shy" };
  }
  if (cleanPreset === "alert" || /(cảnh báo|nguy hiểm|ngạc nhiên|ôi trời|\?!|えっ|びっくり|たいへん)/.test(combined)) {
    return { mood: "surprised", label: "😮 Bất ngờ", morphs: { bikkuri: 0.85, surprised: 0.55 }, gesture: "alert" };
  }
  if (/(xin lỗi|tiếc quá|buồn|mệt quá|ごめん|悲し|しょんぼり)/.test(combined)) {
    return { mood: "sorrow", label: "😢 Thương cảm", morphs: { sorrow: 0.75 }, gesture: "nod" };
  }
  if (cleanPreset === "tease") {
    return { mood: "tease", label: "😉 Trêu chọc", morphs: { wink: 0.9, fang: 0.55, nikkori: 0.75 }, gesture: "talk" };
  }
  if (/(tuyệt vời|giỏi quá|xuất sắc|chúc mừng|vui quá|hihi|hehe|やった|すごい|嬉しい|わーい|✨|⭐)/.test(combined)) {
    return { mood: "happy", label: "⭐ Hào hứng", morphs: { star_eye: 1.0, joy: 0.78, blush: 0.45 }, gesture: "happy" };
  }
  if (cleanPreset === "night") {
    return { mood: "night", label: "😌 Êm dịu", morphs: { nagomi_eye: 0.75, nikkori: 0.55, blush: 0.25 }, gesture: "nod" };
  }
  return { mood: "cheerful", label: "😊 Vui vẻ", morphs: { nikkori: 0.65, fun: 0.35 }, gesture: "talk" };
}

/**
 * Map real-time audio RMS amplitude & frequency band ratios into Japanese vowel morph weights.
 */
export function computeLipSyncMorphs(rms, lowRatio = 0.35, midRatio = 0.4, highRatio = 0.25, t = 0) {
  const level = Number(rms) || 0;
  if (level < 0.035) {
    return { a: 0, i: 0, u: 0, e: 0, o: 0 };
  }
  const open = clamp((level - 0.03) * 3.4, 0.08, 0.95);
  const out = { a: 0, i: 0, u: 0, e: 0, o: 0 };

  if (highRatio > 0.36) {
    out.i = open * 0.72;
    out.e = open * 0.42;
  } else if (lowRatio > 0.48) {
    out.o = open * 0.78;
    out.u = open * 0.38;
  } else if (midRatio > 0.42) {
    out.a = open * 0.88;
    out.e = open * 0.22;
  } else {
    // Natural oscillation between Japanese open vowels when spectrum is balanced
    const osc = Math.sin((Number(t) || 0) * 14);
    out.a = open * (0.62 + 0.2 * Math.max(0, osc));
    out.o = open * (0.25 + 0.2 * Math.max(0, -osc));
    out.u = open * 0.18;
  }
  return out;
}
