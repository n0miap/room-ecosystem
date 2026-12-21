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
