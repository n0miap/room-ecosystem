import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

import {
  BLOCKED_MORPH_NAMES,
  EXACT_MORPH_MAP,
  collectBoneMorphIndices,
  collectUsedVertexMorphNames,
  evaluateMorphState,
  findMorphExact,
  parsePmxMetadata,
  pruneGeometryMorphTargets,
} from "../desktop_ui/js/pmx_morph_utils.js";
import {
  PET_SIZE_MAX,
  PET_SIZE_MIN,
  computeLipSyncMorphs,
  computePetWindowLayout,
  inferEmotionFromReply,
  nextPetMode,
  normalizePetSize,
  parseBilingualReply,
  stepDragAndFallPhysics,
  stepLocomotion,
  updateHeadpatTracker,
} from "../desktop_ui/js/pet_behavior.js";
import { renderMarkdown } from "../desktop_ui/js/markdown.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOM_BRAIN_ROOT = path.resolve(__dirname, "..");
const REPO_ROOT = path.resolve(ROOM_BRAIN_ROOT, "..");
const PMX_PATH = path.join(ROOM_BRAIN_ROOT, "data", "avatar", "八奈見杏菜制服01", "八奈見杏菜制服01.pmx");

test("PMX exact-name morph lookup fixes all 7 primary sliders and exposes overlays while blocking unsafe morphs", () => {
  assert.ok(fs.existsSync(PMX_PATH), `Expected PMX model at ${PMX_PATH}`);
  const raw = fs.readFileSync(PMX_PATH);
  const meta = parsePmxMetadata(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength));

  assert.equal(meta.signature, "PMX ");
  assert.equal(meta.materials.length, 29);
  assert.equal(meta.morphs.length, 176);

  // All 7 previously broken sliders MUST resolve to exact JP morphs (never エッジOFF / ShortNeck / にこり右 / etc.)
  const expectedExact = {
    blink: "まばたき",
    smile: "笑い",
    a: "あ",
    i: "い",
    u: "う",
    e: "え",
    o: "お",
    blush: "照れ",
    star_eye: "星目",
    heart_eye: "はぁと",
    hau_eye: "はぅ",
    hachume_eye: "はちゅ目",
    nagomi_eye: "なごみ",
    edge_off: "エッジOFF",
    angry: "怒",
    fun: "楽",
    joy: "喜",
    sorrow: "哀",
    surprised: "驚",
    jitome: "じと目",
    wink: "ウィンク",
    bikkuri: "びっくり",
    fang: "牙",
    giza: "ギザ歯",
    no_highlight: "ハイライトなし",
    pupil_small: "瞳小",
    pupil_big: "瞳大",
  };

  for (const [key, expectedName] of Object.entries(expectedExact)) {
    const found = findMorphExact(meta.morphs, key);
    assert.ok(found, `Morph key '${key}' should resolve`);
    assert.equal(found.name, expectedName, `Morph key '${key}' mapped to '${found.name}', expected '${expectedName}'`);
  }

  // Blocked morphs MUST NEVER be returned or activated
  for (const blocked of BLOCKED_MORPH_NAMES) {
    assert.equal(findMorphExact(meta.morphs, blocked), null, `Blocked morph '${blocked}' must return null`);
  }

  // Evaluate overlays: blush (mat 5), star_eye (mat 15 + ハイライトなし), hau_eye (mat 11 + hides mat 9,10 + 目隠し頂点), edge_off
  const blushState = evaluateMorphState(meta, { blush: 0.8 });
  assert.ok(Math.abs(blushState.materialAlphas[5] - 0.8) < 1e-4, "Blush material 5 alpha should be 0.8");
  assert.equal(blushState.materialAlphas[1], 0.0, "00_Body透過 must remain 0");

  const starState = evaluateMorphState(meta, { star_eye: 1.0 });
  assert.ok(Math.abs(starState.materialAlphas[15] - 1.0) < 1e-4, "Star eye material 15 should be visible");
  assert.equal(starState.vertexWeights["ハイライトなし"], 1.0, "Star eye should hide standard highlight");

  const heartState = evaluateMorphState(meta, { heart_eye: 1.0 });
  assert.ok(Math.abs(heartState.materialAlphas[16] - 1.0) < 1e-4, "Heart eye material 16 should be visible");

  const hauState = evaluateMorphState(meta, { hau_eye: 1.0 });
  assert.ok(Math.abs(hauState.materialAlphas[11] - 1.0) < 1e-4, "Hau eye material 11 should be visible");
  assert.equal(hauState.materialAlphas[9], 0.0, "Hau eye hides standard eyeline mat 9");
  assert.equal(hauState.materialAlphas[10], 0.0, "Hau eye hides standard eyewhite mat 10");
  assert.equal(hauState.vertexWeights["目隠し頂点"], 1.0, "Hau eye activates eye_Hide_Vertex");

  const edgeState = evaluateMorphState(meta, { edge_off: 1.0 });
  assert.equal(edgeState.edgeOff, true);

  // Mouth 'a' expands group into vertex 'あ頂点' + tongue bone quaternion rotations
  const mouthA = evaluateMorphState(meta, { a: 1.0 });
  assert.equal(mouthA.vertexWeights["あ頂点"], 1.0);
  assert.ok(mouthA.boneDeltas.size >= 3, "Mouth 'a' group morph should include tongue bone offsets");
  for (const delta of mouthA.boneDeltas.values()) {
    const qNorm = Math.hypot(delta.qx, delta.qy, delta.qz, delta.qw);
    assert.ok(Math.abs(qNorm - 1.0) < 1e-4, `Bone morph quaternion must stay unit length, got ${qNorm}`);
    assert.ok(Math.abs(delta.qx) > 0.05, "Mouth 'a' tongue bone morph must apply quaternion rotation");
  }

  // Bone morph index set stays tiny (~5-10 bones instead of iterating all 584 skeleton bones every frame)
  const boneMorphIdxSet = collectBoneMorphIndices(meta, Object.keys(EXACT_MORPH_MAP));
  assert.ok(boneMorphIdxSet.size >= 4 && boneMorphIdxSet.size <= 20, `Expected 4..20 bone morph targets, got ${boneMorphIdxSet.size}`);

  // Vertex morph pruning drastically cuts unused morph buffers
  const keepSet = collectUsedVertexMorphNames(meta, Object.keys(EXACT_MORPH_MAP));
  const vertexMorphs = meta.morphs.filter((m) => m.type === "vertex");
  assert.ok(keepSet.size > 20 && keepSet.size <= 50, `Expected ~30-45 used vertex morphs, got ${keepSet.size}`);
  assert.ok(keepSet.size < vertexMorphs.length * 0.5, `Expected >50% morph pruning (${keepSet.size}/${vertexMorphs.length})`);

  const fakeMesh = {
    geometry: {
      morphAttributes: {
        position: vertexMorphs.map((m) => ({ name: m.name })),
      },
    },
    updated: false,
    updateMorphTargets() {
      this.updated = true;
    },
  };
  const pruned = pruneGeometryMorphTargets(fakeMesh, keepSet);
  assert.equal(pruned.total, vertexMorphs.length);
  assert.equal(pruned.kept, keepSet.size);
  assert.equal(fakeMesh.updated, true);
});

test("Desktop UI regression contracts: Incognito toggle, no native prompt/confirm, postMessage origin guards, WebGL dispose", () => {
  const uiDir = path.join(ROOM_BRAIN_ROOT, "desktop_ui");
  const jsDir = path.join(uiDir, "js");

  // 1. Zero blocking native window.prompt / window.confirm across desktop_ui/js
  for (const fname of fs.readdirSync(jsDir)) {
    if (!fname.endsWith(".js")) continue;
    const src = fs.readFileSync(path.join(jsDir, fname), "utf8");
    assert.ok(!/\bwindow\.(prompt|confirm)\s*\(/.test(src), `Found native prompt/confirm in desktop_ui/js/${fname}`);
  }

  // 2. Incognito toggle + clickable exit pill + memory wipe
  const chatJs = fs.readFileSync(path.join(jsDir, "chat.js"), "utf8");
  assert.ok(chatJs.includes("toggleIncognitoMode"), "chat.js must export/use toggleIncognitoMode");
  assert.ok(chatJs.includes("exitIncognitoMode"), "chat.js must define exitIncognitoMode");
  assert.ok(chatJs.includes("lastNormalSessionId"), "chat.js must track lastNormalSessionId");
  assert.ok(chatJs.includes("btnQuietModeToggle"), "chat.js must wire manual quiet mode toggle");
  assert.ok(chatJs.includes("/api/voice/speak"), "chat.js must support on-demand per-message /api/voice/speak");

  // 3. WebGL disposal on tab switch & window hide
  const appJs = fs.readFileSync(path.join(jsDir, "app.js"), "utf8");
  assert.ok(appJs.includes("unmountAvatarFrame"), "app.js must dispose avatar iframe");
  assert.ok(appJs.includes('frame.src = "about:blank"'), "app.js must blank avatar iframe src");
  assert.ok(appJs.includes("annaOnWindowHidden"), "app.js must expose window hide cleanup hook");

  const avatarHtml = fs.readFileSync(path.join(uiDir, "avatar_preview.html"), "utf8");
  assert.ok(avatarHtml.includes("WEBGL_lose_context"), "avatar_preview.html must lose WebGL context on dispose");
  assert.ok(avatarHtml.includes("1.25"), "avatar_preview.html must cap DPR <= 1.25");
  assert.ok(avatarHtml.includes("document.hidden"), "avatar_preview.html must pause rAF when hidden");
  assert.ok(avatarHtml.includes("MMDAnimationHelper"), "avatar_preview.html must support .vmd animation loading");
  for (const preset of ["idle", "wave", "nod", "happy", "shy", "pout", "talk"]) {
    assert.ok(avatarHtml.includes(`data-anim="${preset}"`), `Missing animation preset button '${preset}'`);
  }
  assert.ok(avatarHtml.includes("matHasEdge && !edgeOff"), "OutlineEffect must respect PMX per-material hasEdge flag");
  assert.ok(avatarHtml.includes("lArmZ = -0.58") && avatarHtml.includes("rArmZ = 0.58"), "Idle arms must lower with correct right-handed Z signs");
  assert.ok(avatarHtml.includes("rArmZ = -1.15"), "Wave preset must raise right arm with negative Z");
  assert.ok(avatarHtml.includes('setBoneRot("左目"') && avatarHtml.includes('setBoneRot("右目"'), "Procedural eye gaze must drive 左目/右目 directly");

  // 3b. Modal re-entrancy / Cancel-Enter safety + chat stream abort / audio cleanup
  const apiJs = fs.readFileSync(path.join(jsDir, "api.js"), "utf8");
  assert.ok(apiJs.includes("activeDialogCancel"), "api.js modals must clean up any previous active dialog");
  assert.ok(apiJs.includes("document.activeElement === btnCancel"), "Confirm modal Enter key must respect Cancel focus");
  assert.ok(chatJs.includes("activeAudioCleanup"), "chat.js must revoke previous blobUrl when interrupting audio");
  assert.ok(chatJs.includes("VALID_SPEAK_PRESETS"), "chat.js must sanitize speak preset before POST /api/voice/speak");

  // 4. Tuner & PWA postMessage origin validation (never token in URL query string)
  const tunerFrameJs = fs.readFileSync(path.join(jsDir, "tuner_frame.js"), "utf8");
  const labFrameJs = fs.readFileSync(path.join(jsDir, "lab_frame.js"), "utf8");
  const tunerHtml = fs.readFileSync(path.join(ROOM_BRAIN_ROOT, "tts_worker", "tuner_ui.html"), "utf8");
  const pwaRbJs = fs.readFileSync(path.join(REPO_ROOT, "ee-lab-pwa", "js", "room_brain.js"), "utf8");

  assert.ok(tunerFrameJs.includes("isTrustedLoopbackOrigin") && tunerFrameJs.includes("anna-tuner-auth"));
  assert.ok(!tunerFrameJs.includes("token="), "tuner_frame.js must NEVER put token in URL query string");
  assert.ok(tunerHtml.includes("TRUSTED_LOOPBACK_ORIGIN_RE") && tunerHtml.includes("anna-tuner-auth"));
  assert.ok(labFrameJs.includes("isTrustedLoopbackOrigin") && labFrameJs.includes("anna-pwa-auth"));
  assert.ok(!labFrameJs.includes("token="), "lab_frame.js must NEVER put token in URL query string");
  assert.ok(pwaRbJs.includes("anna-pwa-auth") && pwaRbJs.includes("event.source !== window.parent"));

  // 5. Loopback origin regex check
  const loopbackRe = /^https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/i;
  assert.equal(loopbackRe.test("http://127.0.0.1:8080"), true);
  assert.equal(loopbackRe.test("http://localhost:8090"), true);
  assert.equal(loopbackRe.test("https://evil.example.com"), false);
  assert.equal(loopbackRe.test("http://127.0.0.1.evil.com:8080"), false);
  assert.equal(loopbackRe.test("null"), false);
});

test("3D Anna Desktop Pet behavior: taskbar layout, size clamp, drag/fall physics, 3-mode walk, headpat, JP+Vietsub & lip-sync", () => {
  // 1. Size clamping & mode cycle
  assert.equal(normalizePetSize(50), PET_SIZE_MIN);
  assert.equal(normalizePetSize(999), PET_SIZE_MAX);
  assert.equal(normalizePetSize("bad"), 210);
  assert.equal(nextPetMode("wander"), "follow");
  assert.equal(nextPetMode("follow"), "stay");
  assert.equal(nextPetMode("stay"), "wander");

  // 2. Taskbar-anchored layout keeps feet at workArea.bottom & preserves horizontal center across expand/collapse
  const workArea = { left: 0, top: 0, right: 1920, bottom: 1032 };
  const compact = computePetWindowLayout({ petSize: 220, bubbleOpen: false, menuOpen: false, scale: 1.25, workArea, anchorCenterX: 1000 });
  const withBubble = computePetWindowLayout({ petSize: 220, bubbleOpen: true, menuOpen: false, scale: 1.25, workArea, anchorCenterX: compact.anchorCenterX });
  const withMenu = computePetWindowLayout({ petSize: 220, bubbleOpen: false, menuOpen: true, scale: 1.25, workArea, anchorCenterX: compact.anchorCenterX });

  assert.equal(compact.groundY + compact.physH, workArea.bottom, "Compact pet feet must touch Taskbar top edge");
  assert.equal(withBubble.groundY + withBubble.physH, workArea.bottom, "Bubble-open pet feet must stay on Taskbar top edge");
  assert.equal(withMenu.groundY + withMenu.physH, workArea.bottom, "Menu-open pet feet must stay on Taskbar top edge");
  assert.ok(withBubble.topHeadroomCss >= 300, "Bubble headroom must fit header + JP strip + reply + meta + input without clipping");
  assert.ok(withMenu.topHeadroomCss >= 380, "Menu headroom must fit all 5 sections without clipping off top");
  assert.ok(withBubble.physH > compact.physH, "Speech bubble must expand window upward");
  assert.ok(Math.abs(withBubble.anchorCenterX - compact.anchorCenterX) <= 2, "Anna horizontal center must not jump when bubble opens");

  // Default anchorCenterX=null must place Anna near 82% of workArea (never coerced to 0)
  const defaultAnchor = computePetWindowLayout({ petSize: 210, workArea });
  assert.ok(defaultAnchor.anchorCenterX > workArea.right * 0.75, "Omitted/null anchorCenterX must default near 82% right, not 0");

  // Boundary clamp at right edge
  const edgeLayout = computePetWindowLayout({ petSize: 260, bubbleOpen: true, scale: 1.0, workArea, anchorCenterX: 1910 });
  assert.ok(edgeLayout.winX + edgeLayout.physW <= workArea.right, "Expanded window must clamp inside monitor right edge");

  // High-DPI (150% on 1080p) with max petSize=340 + menuOpen must cap headroom so feet stay flush on Taskbar
  const hiDpiWorkArea = { left: 0, top: 0, right: 1920, bottom: 1020 };
  const hiDpiMenu = computePetWindowLayout({
    petSize: 340,
    menuOpen: true,
    scale: 1.5,
    workArea: hiDpiWorkArea,
    anchorCenterX: 1200,
  });
  assert.ok(hiDpiMenu.physH <= hiDpiWorkArea.bottom - hiDpiWorkArea.top, "High-DPI menu window must not exceed workArea height");
  assert.ok(hiDpiMenu.groundY >= hiDpiWorkArea.top, "High-DPI menu window top must not overflow above monitor workArea");
  assert.equal(hiDpiMenu.groundY + hiDpiMenu.physH, hiDpiWorkArea.bottom, "High-DPI menu pet feet must stay flush on Taskbar top edge");
  assert.equal(hiDpiMenu.stageCssH, 340, "High-DPI headroom cap should preserve Anna's requested stage height");
  assert.ok(hiDpiMenu.topHeadroomCss < 390, "High-DPI headroom must shrink from 390px to fit monitor workArea");

  // Tight high-DPI display (1366x720 @ 175%) must still stay bounded & keep stageCssW <= cssW
  const tightWorkArea = { left: 0, top: 0, right: 1366, bottom: 720 };
  const tightMenu = computePetWindowLayout({
    petSize: 340,
    menuOpen: true,
    scale: 1.75,
    workArea: tightWorkArea,
    anchorCenterX: 700,
  });
  assert.ok(tightMenu.physH <= tightWorkArea.bottom - tightWorkArea.top, "Tight high-DPI window must not exceed workArea height");
  assert.ok(tightMenu.groundY >= tightWorkArea.top, "Tight high-DPI window must stay below top edge");
  assert.equal(tightMenu.groundY + tightMenu.physH, tightWorkArea.bottom, "Tight high-DPI feet must stay flush on Taskbar");
  assert.ok(tightMenu.stageCssW <= tightMenu.cssW, "Stage width must never exceed window CSS width");

  // 3. Drag-and-drop pendulum sway & gravity drop to exact X column on Taskbar
  const physState = {
    physicsState: "dragging",
    winX: 740,
    winY: 220,
    vy: 0,
    dragVx: 800,
    dangleAngle: 0,
    dangleVel: 0,
    landingTimer: 0,
  };
  for (let i = 0; i < 10; i++) {
    stepDragAndFallPhysics(physState, 0.016, { workArea, scale: 1.0, winW: 220, winH: 240 });
  }
  assert.ok(Math.abs(physState.dangleAngle) > 0.05, "Dragging horizontally must induce dangling-leg pendulum angle");

  // Release -> falls smoothly at column X=740 until touching workArea.bottom - 240 = 792
  physState.physicsState = "falling";
  const dropX = physState.winX;
  for (let i = 0; i < 80 && physState.physicsState === "falling"; i++) {
    stepDragAndFallPhysics(physState, 0.016, { workArea, scale: 1.0, winW: 220, winH: 240 });
  }
  assert.equal(physState.physicsState, "landing", "Falling pet must transition to landing bounce on Taskbar");
  assert.equal(physState.winX, dropX, "Pet must land at exact drop column X");
  assert.equal(physState.winY, workArea.bottom - 240, "Pet must land flush on Taskbar top edge");
  for (let i = 0; i < 30; i++) {
    stepDragAndFallPhysics(physState, 0.016, { workArea, scale: 1.0, winW: 220, winH: 240 });
  }
  assert.equal(physState.physicsState, "grounded", "Landing bounce must settle to grounded");

  // 4. 3-mode locomotion: follow mouse, wander patrol, stay still
  const followState = { mode: "follow", physicsState: "grounded", winX: 400, vx: 0, facingYaw: 0, walkPhase: 0, walkBlend: 0 };
  for (let i = 0; i < 30; i++) {
    stepLocomotion(followState, 0.033, { workLeft: 0, workRight: 1920, winW: 220, scale: 1.0, cursorX: 1200, paused: false });
  }
  assert.ok(followState.winX > 520, "Follow mode must walk Anna toward desktop cursor X");
  assert.ok(followState.facingYaw > 0.2, "Follow mode must face walking direction");
  assert.ok(followState.walkBlend > 0.5, "Follow mode must engage walk cycle");

  const followNullCursor = { mode: "follow", physicsState: "grounded", winX: 1000, vx: 0, facingYaw: 0, walkPhase: 0, walkBlend: 0 };
  stepLocomotion(followNullCursor, 0.033, { workLeft: 0, workRight: 1920, winW: 220, scale: 1.0, cursorX: null, paused: false });
  assert.equal(followNullCursor.vx, 0, "Null cursorX in follow mode must not coerce to 0 and sprint left");

  const stayState = { mode: "stay", physicsState: "grounded", winX: 500, vx: 0, facingYaw: 0, walkPhase: 0, walkBlend: 0 };
  for (let i = 0; i < 20; i++) {
    stepLocomotion(stayState, 0.033, { workLeft: 0, workRight: 1920, winW: 220, scale: 1.0, cursorX: 1500, paused: false });
  }
  assert.equal(stayState.winX, 500, "Stay mode must not slide horizontally");

  const wanderState = { mode: "wander", physicsState: "grounded", winX: 500, vx: 0, facingYaw: 0, walkPhase: 0, walkBlend: 0, wanderSubState: "idle", wanderTimer: 0.05 };
  for (let i = 0; i < 35; i++) {
    stepLocomotion(wanderState, 0.033, { workLeft: 0, workRight: 1920, winW: 220, scale: 1.0, cursorX: 500, paused: false, rng: () => 0.85 });
  }
  assert.notEqual(Math.round(wanderState.winX), 500, "Wander mode must patrol autonomously along Taskbar");

  // 5. Headpat detection (back-and-forth strokes on head zone)
  const tracker = { lastX: null, lastDir: 0, flips: 0, travel: 0, lastTime: 0, cooldownUntil: 0 };
  assert.equal(updateHeadpatTracker(tracker, { x: 50, nowMs: 1000, isHeadZone: true }), false);
  assert.equal(updateHeadpatTracker(tracker, { x: 76, nowMs: 1080, isHeadZone: true }), false);
  assert.equal(updateHeadpatTracker(tracker, { x: 52, nowMs: 1160, isHeadZone: true }), false);
  assert.equal(updateHeadpatTracker(tracker, { x: 78, nowMs: 1240, isHeadZone: true }), true, "Headpat must trigger after 2 direction reversals");
  assert.equal(updateHeadpatTracker(tracker, { x: 40, nowMs: 1320, isHeadZone: true }), false, "Headpat cooldown must suppress immediate re-trigger");

  // 6. Bilingual JP + Vietsub parsing & emotion inference & real audio lip-sync
  const liveJpOnly = parseBilingualReply("おはようございます、nomiapくん！", null);
  assert.equal(liveJpOnly.hasJp, true);
  assert.equal(liveJpOnly.streamingJpOnly, true);

  const liveBoth = parseBilingualReply("おはよう！\n---VIETSUB---\nChào buổi sáng nhé!", null);
  assert.equal(liveBoth.jpText, "おはよう！");
  assert.equal(liveBoth.viText, "Chào buổi sáng nhé!");
  assert.equal(liveBoth.hasJp, true);

  const fromDone = parseBilingualReply("", { speak_text: "大好きだよ！", subtitle_text: "Mình thích bạn lắm đó!" });
  assert.equal(fromDone.jpText, "大好きだよ！");
  assert.equal(fromDone.viText, "Mình thích bạn lắm đó!");
  assert.equal(inferEmotionFromReply({ preset: "playful", viText: fromDone.viText, jpText: fromDone.jpText }).mood, "love");
  assert.equal(inferEmotionFromReply({ preset: "tease", viText: "Hihi trêu xíu thôi" }).mood, "tease");
  assert.equal(inferEmotionFromReply({ preset: "playful", viText: "Hứ, không thèm đâu!" }).mood, "pout");

  const silentMouth = computeLipSyncMorphs(0.01, 0.3, 0.4, 0.3, 0);
  assert.equal(silentMouth.a + silentMouth.i + silentMouth.u + silentMouth.e + silentMouth.o, 0);
  const loudMid = computeLipSyncMorphs(0.28, 0.2, 0.6, 0.2, 0.5);
  assert.ok(loudMid.a > 0.4, "Mid-band speech energy must open 'a' mouth morph");

  // 7. Static contracts on 3D pet.html
  const petHtml = fs.readFileSync(path.join(ROOM_BRAIN_ROOT, "desktop_ui", "pet.html"), "utf8");
  assert.ok(petHtml.includes("八奈見杏菜制服01.pmx"), "pet.html must load 3D Anna PMX model");
  assert.ok(petHtml.includes("MMDLoader") && petHtml.includes("MMDAnimationHelper") && petHtml.includes("OutlineEffect"));
  assert.ok(petHtml.includes("WEBGL_lose_context"), "pet.html must dispose WebGL context on close");
  assert.ok(petHtml.includes('language: "ja"'), "pet.html must default to Japanese voice + Vietsub");
  assert.ok(petHtml.includes("/api/voice/transcribe") && petHtml.includes("btnPetMic"), "pet.html must support Mic record -> auto-send");
  assert.ok(petHtml.includes("btnToggleJp") && petHtml.includes("petSizeSlider") && petHtml.includes("btnPickVmd"));
  assert.ok(petHtml.includes("左足${prefix}") && petHtml.includes("左ひざ${prefix}"), "pet.html must drive PMX deform leg bones (左足D/左ひざD)");
  assert.ok(petHtml.includes("waitForPywebviewApi") && petHtml.includes("pywebviewready"), "pet.html must wait for pywebviewready before hydrating native prefs");
  assert.ok(petHtml.includes("envPollInFlight"), "pet.html must enforce single-in-flight desktop env polling");
  assert.ok(petHtml.includes('audioCtx.state === "running"'), "pet.html must not attach createMediaElementSource to a suspended AudioContext");
  assert.ok(petHtml.includes("AbortController") && petHtml.includes("chatReqSeq"), "pet.html must guard against concurrent sendQuick stream interleaving");
  assert.ok(petHtml.includes('setBoneRot("左目光"') && petHtml.includes('setBoneRot("右目光"'), "pet.html eye gaze must also rotate highlight bones");
  assert.ok(petHtml.includes("flushSavePrefsNow"), "pet.html must flush pending pet_prefs before closing");
  assert.ok(petHtml.includes("startMainLoop") && petHtml.includes("on3dRenderFrame"), "pet.html must run shared physics/locomotion tick loop in both 3D and 2D fallback modes");
  assert.ok(petHtml.includes("hadBubbleOrMenu"), "pet.html drag-start must re-layout when only mini reaction pill was open");
  assert.ok(petHtml.includes("--overlay-max-h"), "pet.html must cap #petMenu and #petBubble max-height to available headroom");
  assert.ok(petHtml.includes("bubble-body") && petHtml.includes("pet-menu-body"), "pet.html must scroll inner .bubble-body/.pet-menu-body so ::after speech carets stay unclipped");
  assert.ok(!petHtml.includes("Math.max(96, layout.topHeadroomCss"), "pet.html must not force a 96px floor that overflows short high-DPI headroom");
  assert.ok(petHtml.includes("THREE.LoadingManager") && petHtml.includes("mesh.visible = false"), "pet.html must wait for LoadingManager texture load before revealing PMX mesh");
  assert.ok(petHtml.includes('ev === "error"') && petHtml.includes("audioPlaySeq"), "pet.html must handle SSE error events and sequence-guard playAnnaAudio");

  // 8. Layer 1 audit guards: hotkey rollback, URL validation, Discord tts_url sync, and mic track cleanup
  const appJs = fs.readFileSync(path.join(ROOM_BRAIN_ROOT, "desktop_ui", "js", "app.js"), "utf8");
  assert.ok(appJs.includes("hotkeyChanged") && appJs.includes("hotkeyApplied"), "app.js must track hotkeyChanged/hotkeyApplied");
  assert.ok(appJs.includes("httpUrlRe.test(brainUrlVal)"), "app.js must validate URLs before mutating OS hotkey");
  assert.ok(appJs.includes('currentRoute === "discord" && patch.tts_url !== prevTtsUrl'), "app.js must remount Discord studio when tts_url changes");
  assert.ok(appJs.includes("set_global_hotkey(prevHotkey)"), "app.js must roll back live hotkey if settings API fails");
  const chatJs = fs.readFileSync(path.join(ROOM_BRAIN_ROOT, "desktop_ui", "js", "chat.js"), "utf8");
  assert.ok(chatJs.includes("let stream = null;") && chatJs.includes("if (stream)"), "chat.js toggleMicRecording must stop mic tracks if MediaRecorder throws");
  const tunerHtml = fs.readFileSync(path.join(ROOM_BRAIN_ROOT, "tts_worker", "tuner_ui.html"), "utf8");
  assert.ok(tunerHtml.includes("let stream = null;") && tunerHtml.includes("if (stream)"), "tuner_ui.html toggleRecord must stop mic tracks if MediaRecorder throws");
});

test("Audit fixes: Markdown table/LaTeX edge cases & UI race/XSS guards", () => {
  // 1. Table immediately following paragraph text (no blank line) must render as <table>
  const mdTbl = renderMarkdown("Bảng BOM:\n| Linh kiện | SL |\n| --- | --- |\n| LM358 | 2 |");
  assert.ok(mdTbl.html.includes('<table class="md-table">'), `Expected md-table, got: ${mdTbl.html}`);
  assert.ok(mdTbl.html.includes("<td>LM358</td>"), "Table cell content must render");

  // 2. LaTeX command word boundary: \top must NOT be corrupted by \to -> →
  const mdLatex = renderMarkdown("Xét $A \\to B$ và chuyển vị $M^{\\top}$");
  assert.ok(mdLatex.html.includes("→"), "\\to must render as arrow");
  assert.ok(!mdLatex.html.includes("→p"), "\\top must NOT be corrupted into →p");

  // 3. UI & Tuner static safety contracts
  const uiDir = path.join(ROOM_BRAIN_ROOT, "desktop_ui");
  const jsDir = path.join(uiDir, "js");
  const petHtml = fs.readFileSync(path.join(uiDir, "pet.html"), "utf8");
  const avatarHtml = fs.readFileSync(path.join(uiDir, "avatar_preview.html"), "utf8");
  const appJs = fs.readFileSync(path.join(jsDir, "app.js"), "utf8");
  const chatJs = fs.readFileSync(path.join(jsDir, "chat.js"), "utf8");
  const controlJs = fs.readFileSync(path.join(jsDir, "control.js"), "utf8");
  const discordJs = fs.readFileSync(path.join(jsDir, "discord.js"), "utf8");
  const tunerHtml = fs.readFileSync(path.join(ROOM_BRAIN_ROOT, "tts_worker", "tuner_ui.html"), "utf8");

  assert.ok(avatarHtml.includes("THREE.LoadingManager") && avatarHtml.includes("mesh.visible = false"), "avatar_preview.html must hide mesh until textures load");
  assert.ok(avatarHtml.includes("if (!loadedMesh || !pmxMeta || !meshRevealed) return;"), "avatar_preview.html must gate applyCombinedMorphs on meshRevealed");
  assert.ok(petHtml.includes("if (!loadedMesh || !pmxMeta || !meshRevealed) return;"), "pet.html must gate applyCombinedMorphs on meshRevealed");
  assert.ok(petHtml.includes("function stopActiveAudio() {\n      audioPlaySeq += 1;"), "pet.html stopActiveAudio must invalidate in-flight audioPlaySeq");
  assert.ok(petHtml.includes("let micStarting = false;"), "pet.html must guard togglePetMic against double-click stream leak");
  assert.ok(appJs.includes("patch.global_hotkey = prevHotkey;"), "app.js must not persist OS-rejected global_hotkey to desktop_settings.json");
  assert.ok(chatJs.includes("pendingAttachments") && chatJs.includes("sessionLoadSeq") && chatJs.includes("micStarting"), "chat.js must cap attachments, guard session load races, and prevent double mic streams");
  assert.ok(chatJs.includes("shiftedSubHtml"), "chat.js must offset Vietsub code block indices");
  assert.ok(controlJs.includes("renderSeq") && controlJs.includes("onApprovalsChangedCb"), "control.js must guard subtab races and refresh global approvals");
  assert.ok(!controlJs.includes("await renderMemoriesTab(body);") && !controlJs.includes("await renderPcAgentTab(body);") && !controlJs.includes("await renderPersonaProfileTab(body);"), "control.js internal reloads must not bypass isStale/renderActiveSubtab");
  assert.ok(discordJs.includes("pttHeld") && discordJs.includes("pttChain") && discordJs.includes('addEventListener("blur"') && discordJs.includes("sseReconnectTimer"), "discord.js must serialize PTT, release on blur, and reconnect SSE meter");
  assert.ok(!tunerHtml.includes('MODELS.map((m) => `<option value="${m.name}">') && tunerHtml.includes("REC_STARTING"), "tuner_ui.html must escape model options via DOM and guard mic double-click");
});

test("Offline Three.js vendor bundle covers pet.html and avatar_preview.html with zero CDN refs", () => {
  const uiDir = path.join(ROOM_BRAIN_ROOT, "desktop_ui");
  const vendorRoot = path.join(uiDir, "vendor", "three");
  assert.ok(fs.existsSync(vendorRoot), "Expected offline Three.js vendor directory");

  for (const page of ["pet.html", "avatar_preview.html"]) {
    const html = fs.readFileSync(path.join(uiDir, page), "utf8");
    assert.ok(!/cdn\.jsdelivr\.net|unpkg\.com|cdnjs\.cloudflare\.com/i.test(html), `${page} must not depend on external CDN`);
    assert.ok(html.includes('"three": "./vendor/three/build/three.module.js"'), `${page} importmap must reference local three.module.js`);
    assert.ok(html.includes('"three/addons/": "./vendor/three/examples/jsm/"'), `${page} importmap must reference local jsm addons`);
  }

  const walkJs = (dir) => {
    let out = [];
    for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, ent.name);
      if (ent.isDirectory()) out = out.concat(walkJs(p));
      else if (ent.name.endsWith(".js")) out.push(p);
    }
    return out;
  };
  const files = walkJs(vendorRoot);
  assert.ok(files.length >= 10, `Expected >=10 vendored Three.js files, got ${files.length}`);

  for (const f of files) {
    const txt = fs.readFileSync(f, "utf8");
    const re = /^\s*(?:import|export)\s+[\s\S]*?from\s*['"]([^'"]+)['"]/gm;
    let m;
    while ((m = re.exec(txt)) !== null) {
      const spec = m[1];
      if (spec === "three") continue;
      assert.ok(spec.startsWith("./") || spec.startsWith("../"), `Unexpected bare import '${spec}' in ${f}`);
      assert.ok(fs.existsSync(path.resolve(path.dirname(f), spec)), `Missing vendored dependency '${spec}' imported by ${f}`);
    }
  }

  // Verify shared Quiet Mode & active_session_id sync hooks and telemetry poll
  const apiJs = fs.readFileSync(path.join(uiDir, "js", "api.js"), "utf8");
  const appJs = fs.readFileSync(path.join(uiDir, "js", "app.js"), "utf8");
  const chatJs = fs.readFileSync(path.join(uiDir, "js", "chat.js"), "utf8");
  const petHtml = fs.readFileSync(path.join(uiDir, "pet.html"), "utf8");
  assert.ok(apiJs.includes("export function syncSessionSettings"), "api.js must export syncSessionSettings to prevent stale sessionStorage on F5");
  assert.ok(appJs.includes("setStartMinimized") && appJs.includes("/api/room/status") && appJs.includes("syncSessionSettings"), "app.js must expose start_minimized toggle, room telemetry poll, and session settings sync");
  assert.ok(chatJs.includes("active_session_id") && chatJs.includes("quiet_mode") && chatJs.includes("syncSessionSettings") && chatJs.includes('brainFetch("/api/desktop/settings")'), "chat.js must sync quiet_mode/active_session_id and refresh settings on boot");
  assert.ok(petHtml.includes("syncSharedDesktopSettings") && petHtml.includes("manual_quiet_mode") && petHtml.includes("/api/sessions"), "pet.html must sync Quiet Mode and validate non-default active session against /api/sessions");
});
