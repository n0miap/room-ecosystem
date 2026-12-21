/**
 * Pure PMX v2.0/2.1 binary metadata parser, exact-name morph resolver,
 * group/material/bone morph evaluator, and vertex morph pruner.
 *
 * Zero Three.js import dependency so it can be unit-tested directly in Node.js
 * against real .pmx files and imported by desktop_ui/avatar_preview.html.
 */

export const BLOCKED_MORPH_NAMES = new Set([
  "制服消",
  "body",
  "モデル消し",
  "00_Body透過",
]);

export const EXACT_MORPH_MAP = {
  // 7 primary sliders (exact JP/EN names; NEVER substring .includes())
  blink: ["まばたき", "まばたき目", "Fcl_EYE_Close_Group", "Fcl_EYE_Close"],
  smile: ["笑い", "笑い目", "Fcl_EYE_Joy_Group", "Fcl_EYE_Joy"],
  a: ["あ", "あ頂点", "Fcl_MTH_A_Group", "Fcl_MTH_A"],
  i: ["い", "い頂点", "Fcl_MTH_I_Group", "Fcl_MTH_I"],
  u: ["う", "う頂点", "Fcl_MTH_U_Group", "Fcl_MTH_U"],
  e: ["え", "え頂点", "Fcl_MTH_E_Group", "Fcl_MTH_E"],
  o: ["お", "お頂点", "Fcl_MTH_O_Group", "Fcl_MTH_O"],

  // Hidden anime material/vertex overlays
  blush: ["照れ", "Cheek_Dye"],
  star_eye: ["星目", "eye_Star"],
  heart_eye: ["はぁと", "eye_Heart"],
  hau_eye: ["はぅ", "eye_Hau"],
  hachume_eye: ["はちゅ目", "eye_Hachume"],
  nagomi_eye: ["なごみ", "eye_Nagomi"],
  edge_off: ["エッジOFF", "Edge_Off"],

  // Expressions & eye/mouth details
  angry: ["怒", "Fcl_ALL_Angry"],
  fun: ["楽", "Fcl_ALL_Fun"],
  joy: ["喜", "Fcl_ALL_Joy"],
  sorrow: ["哀", "Fcl_ALL_Sorrow"],
  surprised: ["驚", "Fcl_ALL_Surprised"],
  jitome: ["じと目", "Fcl_EYE_Sorrow"],
  wink: ["ウィンク", "ウィンク目", "Fcl_EYE_Joy_L_Group", "Fcl_EYE_Joy_L"],
  bikkuri: ["びっくり", "Fcl_EYE_Surprised"],
  fang: ["牙", "Fcl_HA_Fung1"],
  giza: ["ギザ歯", "Fcl_HA_Fung2"],
  no_highlight: ["ハイライトなし", "Fcl_EYE_Highlight_Hide"],
  pupil_small: ["瞳小", "eye_Small"],
  pupil_big: ["瞳大", "eye_Big"],
  nikkori: ["にっこり", "Fcl_MTH_Fun"],
  pout_mouth: ["Λ", "Fcl_MTH_Angry"],
  pout_u: ["うー", "Fcl_MTH_Small"],
};

const MORPH_TYPE_NAMES = {
  0: "group",
  1: "vertex",
  2: "bone",
  3: "uv",
  4: "uv1",
  5: "uv2",
  6: "uv3",
  7: "uv4",
  8: "material",
};

/**
 * Parse PMX v2.0/2.1 binary buffer into header, materials, bones, and full morph table
 * (including group, material, bone, and vertex morph metadata).
 */
export function parsePmxMetadata(arrayBuffer) {
  const buf = arrayBuffer instanceof ArrayBuffer ? arrayBuffer : arrayBuffer.buffer.slice(arrayBuffer.byteOffset, arrayBuffer.byteOffset + arrayBuffer.byteLength);
  const dv = new DataView(buf);
  const u8 = new Uint8Array(buf);

  const sig = String.fromCharCode(dv.getUint8(0), dv.getUint8(1), dv.getUint8(2), dv.getUint8(3));
  if (sig !== "PMX ") {
    throw new Error(`Invalid PMX signature: ${sig}`);
  }
  const version = dv.getFloat32(4, true);
  const globalsCount = dv.getUint8(8);
  const g = u8.subarray(9, 9 + globalsCount);
  let off = 9 + globalsCount;

  const encoding = g[0] === 1 ? "utf-8" : "utf-16le";
  const addUv = g[1] || 0;
  const vSize = g[2];
  const tSize = g[3];
  const mSize = g[4];
  const bSize = g[5];
  const moSize = g[6];
  const dec = new TextDecoder(encoding);

  const readStr = () => {
    const len = dv.getInt32(off, true);
    off += 4;
    const safeLen = Math.max(0, len);
    const s = dec.decode(u8.subarray(off, off + safeLen));
    off += safeLen;
    return s;
  };
  const readIdx = (sz, signed = true) => {
    let val = 0;
    if (sz === 1) val = signed ? dv.getInt8(off) : dv.getUint8(off);
    else if (sz === 2) val = signed ? dv.getInt16(off, true) : dv.getUint16(off, true);
    else val = signed ? dv.getInt32(off, true) : dv.getUint32(off, true);
    off += sz;
    return val;
  };

  const nameJp = readStr();
  const nameEn = readStr();
  const commentJp = readStr();
  const commentEn = readStr();

  // Skip vertices
  const vertexCount = dv.getInt32(off, true);
  off += 4;
  for (let i = 0; i < vertexCount; i++) {
    off += 32 + 16 * addUv;
    const wt = dv.getUint8(off);
    off += 1;
    if (wt === 0) off += bSize;
    else if (wt === 1) off += bSize * 2 + 4;
    else if (wt === 2) off += bSize * 4 + 16;
    else if (wt === 3) off += bSize * 2 + 4 + 36;
    off += 4; // edge scale
  }

  // Skip faces
  const faceIndexCount = dv.getInt32(off, true);
  off += 4;
  off += faceIndexCount * vSize;

  // Textures
  const textureCount = dv.getInt32(off, true);
  off += 4;
  const textures = [];
  for (let i = 0; i < textureCount; i++) textures.push(readStr());

  // Materials
  const materialCount = dv.getInt32(off, true);
  off += 4;
  const materials = [];
  for (let i = 0; i < materialCount; i++) {
    const mName = readStr();
    const mNameEn = readStr();
    const diffuse = [
      dv.getFloat32(off, true),
      dv.getFloat32(off + 4, true),
      dv.getFloat32(off + 8, true),
      dv.getFloat32(off + 12, true),
    ];
    off += 16 + 12 + 4 + 12; // diffuse + spec + shininess + ambient
    const bitFlag = dv.getUint8(off);
    off += 1;
    off += 16; // edgeColor
    const edgeSize = dv.getFloat32(off, true);
    off += 4;
    const texIdx = readIdx(tSize, true);
    readIdx(tSize, true); // sphere tex idx
    off += 1; // sphere mode
    const toonFlag = dv.getUint8(off);
    off += 1;
    off += toonFlag === 1 ? 1 : tSize;
    readStr(); // memo
    const faceCount = dv.getInt32(off, true);
    off += 4;
    materials.push({
      index: i,
      name: mName,
      nameEn: mNameEn,
      diffuseAlpha: diffuse[3],
      edgeSize,
      hasEdge: Boolean(bitFlag & 0x10),
      texture: texIdx >= 0 && texIdx < textures.length ? textures[texIdx] : "",
      faceCount,
    });
  }

  // Bones
  const boneCount = dv.getInt32(off, true);
  off += 4;
  const bones = [];
  for (let i = 0; i < boneCount; i++) {
    const bName = readStr();
    const bNameEn = readStr();
    off += 12; // position
    readIdx(bSize, true); // parent
    off += 4; // layer
    const flags = dv.getUint16(off, true);
    off += 2;
    if (flags & 0x0001) readIdx(bSize, true);
    else off += 12;
    if (flags & (0x0100 | 0x0200)) {
      readIdx(bSize, true);
      off += 4;
    }
    if (flags & 0x0400) off += 12;
    if (flags & 0x0800) off += 24;
    if (flags & 0x2000) off += 4;
    if (flags & 0x0020) {
      readIdx(bSize, true);
      off += 8;
      const linkCount = dv.getInt32(off, true);
      off += 4;
      for (let j = 0; j < linkCount; j++) {
        readIdx(bSize, true);
        const limited = dv.getUint8(off);
        off += 1;
        if (limited) off += 24;
      }
    }
    bones.push({ index: i, name: bName, nameEn: bNameEn });
  }

  // Morphs
  const morphCount = dv.getInt32(off, true);
  off += 4;
  const morphs = [];
  for (let i = 0; i < morphCount; i++) {
    const moName = readStr();
    const moNameEn = readStr();
    const panel = dv.getUint8(off);
    const mType = dv.getUint8(off + 1);
    off += 2;
    const offsetCount = dv.getInt32(off, true);
    off += 4;
    const offsets = [];
    for (let j = 0; j < offsetCount; j++) {
      if (mType === 0) {
        const morphIndex = readIdx(moSize, true);
        const ratio = dv.getFloat32(off, true);
        off += 4;
        offsets.push({ morphIndex, ratio });
      } else if (mType === 1) {
        readIdx(vSize, false);
        off += 12;
      } else if (mType === 2) {
        const boneIndex = readIdx(bSize, true);
        const tx = dv.getFloat32(off, true);
        const ty = dv.getFloat32(off + 4, true);
        const tz = dv.getFloat32(off + 8, true);
        const qx = dv.getFloat32(off + 12, true);
        const qy = dv.getFloat32(off + 16, true);
        const qz = dv.getFloat32(off + 20, true);
        const qw = dv.getFloat32(off + 24, true);
        off += 28;
        offsets.push({ boneIndex, tx, ty, tz, qx, qy, qz, qw });
      } else if (mType >= 3 && mType <= 7) {
        readIdx(vSize, false);
        off += 16;
      } else if (mType === 8) {
        const matIndex = readIdx(mSize, true);
        const op = dv.getUint8(off);
        off += 1;
        const diffAlpha = dv.getFloat32(off + 12, true);
        off += 16 + 12 + 4 + 12 + 16; // diff + spec + shininess + amb + edgeColor
        const edgeSize = dv.getFloat32(off, true);
        off += 4 + 16 + 16 + 16; // edgeSize + texTint + envTint + toonTint
        offsets.push({ matIndex, op, diffAlpha, edgeSize });
      }
    }
    morphs.push({
      index: i,
      name: moName,
      nameEn: moNameEn,
      panel,
      type: MORPH_TYPE_NAMES[mType] || String(mType),
      offsetCount,
      offsets,
    });
  }

  return {
    signature: sig,
    version,
    byteLength: buf.byteLength,
    nameJp,
    nameEn,
    commentJp,
    commentEn,
    vertexCount,
    faceCount: Math.floor(faceIndexCount / 3),
    textures,
    materials,
    bones,
    morphs,
  };
}

/**
 * Find a morph strictly by exact-name priority list (NEVER substring .includes()).
 * Blocked/excluded morphs (e.g., 制服消, body) are always rejected.
 */
export function findMorphExact(morphs, keyOrCandidates) {
  const candidates = Array.isArray(keyOrCandidates)
    ? keyOrCandidates
    : EXACT_MORPH_MAP[keyOrCandidates] || [String(keyOrCandidates || "")];
  for (const cand of candidates) {
    const clean = String(cand || "").trim();
    if (!clean || BLOCKED_MORPH_NAMES.has(clean)) continue;
    const low = clean.toLowerCase();
    const hit = morphs.find(
      (m) =>
        !BLOCKED_MORPH_NAMES.has(m.name) &&
        (m.name === clean || (m.nameEn && m.nameEn.toLowerCase() === low))
    );
    if (hit) return hit;
  }
  return null;
}

/**
 * Collect exact Set of vertex morph names referenced by all active UI keys
 * (recursing through group morphs) so unused vertex morphs can be pruned from GPU/JS RAM.
 */
export function collectUsedVertexMorphNames(pmxMeta, keys = Object.keys(EXACT_MORPH_MAP)) {
  const used = new Set();
  const visited = new Set();
  const morphs = pmxMeta?.morphs || [];

  const visit = (morph) => {
    if (!morph || visited.has(morph.index) || BLOCKED_MORPH_NAMES.has(morph.name)) return;
    visited.add(morph.index);
    if (morph.type === "vertex") {
      used.add(morph.name);
    } else if (morph.type === "group") {
      for (const ref of morph.offsets || []) {
        const child = morphs[ref.morphIndex];
        if (child) visit(child);
      }
    }
  };

  for (const key of keys) {
    const m = findMorphExact(morphs, key);
    if (m) visit(m);
  }
  return used;
}

/**
 * Prune unused vertex morph targets from a Three.js SkinnedMesh geometry to cut JS/VRAM footprint.
 * Returns { kept, total, removed }.
 */
export function pruneGeometryMorphTargets(mesh, keepNamesSet) {
  const geom = mesh?.geometry;
  const posArr = geom?.morphAttributes?.position;
  if (!Array.isArray(posArr) || posArr.length === 0) {
    return { kept: 0, total: 0, removed: 0 };
  }
  const total = posArr.length;
  const keepIndices = [];
  for (let i = 0; i < total; i++) {
    const attrName = posArr[i]?.name || "";
    if (attrName && keepNamesSet.has(attrName) && !BLOCKED_MORPH_NAMES.has(attrName)) {
      keepIndices.push(i);
    }
  }
  if (keepIndices.length === 0 || keepIndices.length === total) {
    return { kept: total, total, removed: 0 };
  }
  geom.morphAttributes.position = keepIndices.map((idx) => posArr[idx]);
  if (Array.isArray(geom.morphAttributes.normal) && geom.morphAttributes.normal.length === total) {
    geom.morphAttributes.normal = keepIndices.map((idx) => geom.morphAttributes.normal[idx]);
  }
  if (typeof mesh.updateMorphTargets === "function") {
    mesh.updateMorphTargets();
  }
  return { kept: keepIndices.length, total, removed: total - keepIndices.length };
}

/**
 * Collect exact Set of bone indices referenced by active bone morphs (recursing through group morphs).
 */
export function collectBoneMorphIndices(pmxMeta, keys = Object.keys(EXACT_MORPH_MAP)) {
  const used = new Set();
  const visited = new Set();
  const morphs = pmxMeta?.morphs || [];

  const visit = (morph) => {
    if (!morph || visited.has(morph.index) || BLOCKED_MORPH_NAMES.has(morph.name)) return;
    visited.add(morph.index);
    if (morph.type === "bone") {
      for (const bo of morph.offsets || []) {
        if (typeof bo.boneIndex === "number" && bo.boneIndex >= 0) used.add(bo.boneIndex);
      }
    } else if (morph.type === "group") {
      for (const ref of morph.offsets || []) {
        const child = morphs[ref.morphIndex];
        if (child) visit(child);
      }
    }
  };

  for (const key of keys) {
    const m = findMorphExact(morphs, key);
    if (m) visit(m);
  }
  return used;
}

function slerpIdentityQuat(qx, qy, qz, qw, weight) {
  let x = qx;
  let y = qy;
  let z = qz;
  let w = qw;
  const len = Math.hypot(x, y, z, w);
  if (len < 1e-6) return [0, 0, 0, 1];
  x /= len;
  y /= len;
  z /= len;
  w /= len;
  if (w < 0) {
    x = -x;
    y = -y;
    z = -z;
    w = -w;
  }
  const t = Math.max(0, Math.min(1, weight));
  if (w > 0.9995) {
    const rx = x * t;
    const ry = y * t;
    const rz = z * t;
    const rw = 1 + (w - 1) * t;
    const rl = Math.hypot(rx, ry, rz, rw) || 1;
    return [rx / rl, ry / rl, rz / rl, rw / rl];
  }
  const halfTheta = Math.acos(Math.min(1, Math.max(-1, w)));
  const sinHalf = Math.sin(halfTheta);
  if (Math.abs(sinHalf) < 1e-6) return [0, 0, 0, 1];
  const s0 = Math.sin((1 - t) * halfTheta) / sinHalf;
  const s1 = Math.sin(t * halfTheta) / sinHalf;
  return [x * s1, y * s1, z * s1, s0 + w * s1];
}

function mulQuat(a, b) {
  return [
    a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
    a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
    a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
    a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2],
  ];
}

/**
 * Evaluate a map of active logical morph keys ({ blink: 0.8, star_eye: 1, blush: 0.7, ... })
 * into concrete vertex weights, material alpha/edge states, and bone translation + quaternion offsets.
 */
export function evaluateMorphState(pmxMeta, activeWeights = {}) {
  const morphs = pmxMeta?.morphs || [];
  const materials = pmxMeta?.materials || [];

  const vertexWeights = Object.create(null);
  const matMulAlpha = new Float32Array(materials.length).fill(1.0);
  const matAddAlpha = new Float32Array(materials.length).fill(0.0);
  const boneDeltas = new Map();
  let edgeOffWeight = 0;

  const applyRecursive = (morph, weight, depth = 0) => {
    if (!morph || depth > 5 || Math.abs(weight) < 1e-4) return;
    if (BLOCKED_MORPH_NAMES.has(morph.name)) return;

    if (morph.name === "エッジOFF" || morph.nameEn === "Edge_Off") {
      edgeOffWeight = Math.max(edgeOffWeight, Math.min(1, Math.max(0, weight)));
      return;
    }

    if (morph.type === "vertex") {
      vertexWeights[morph.name] = Math.max(0, Math.min(1, (vertexWeights[morph.name] || 0) + weight));
    } else if (morph.type === "group") {
      for (const ref of morph.offsets || []) {
        const child = morphs[ref.morphIndex];
        if (child) applyRecursive(child, weight * ref.ratio, depth + 1);
      }
    } else if (morph.type === "material") {
      for (const op of morph.offsets || []) {
        const idx = op.matIndex;
        if (idx < 0 || idx >= materials.length) continue;
        if (BLOCKED_MORPH_NAMES.has(materials[idx].name)) continue;
        if (op.op === 0) {
          // Multiply: lerp(1.0, op.diffAlpha, weight)
          const factor = 1.0 + (op.diffAlpha - 1.0) * weight;
          matMulAlpha[idx] *= Math.max(0, Math.min(1, factor));
        } else if (op.op === 1) {
          // Additive alpha (e.g., blush cheek_dye, star/heart/hau/hachume/nagomi eye overlays)
          matAddAlpha[idx] += op.diffAlpha * weight;
        }
      }
    } else if (morph.type === "bone") {
      for (const bo of morph.offsets || []) {
        const prev = boneDeltas.get(bo.boneIndex) || { tx: 0, ty: 0, tz: 0, qx: 0, qy: 0, qz: 0, qw: 1 };
        prev.tx += bo.tx * weight;
        prev.ty += bo.ty * weight;
        prev.tz += bo.tz * weight;
        const dq = slerpIdentityQuat(bo.qx || 0, bo.qy || 0, bo.qz || 0, bo.qw ?? 1, weight);
        const mq = mulQuat([prev.qx, prev.qy, prev.qz, prev.qw], dq);
        const ml = Math.hypot(mq[0], mq[1], mq[2], mq[3]) || 1;
        prev.qx = mq[0] / ml;
        prev.qy = mq[1] / ml;
        prev.qz = mq[2] / ml;
        prev.qw = mq[3] / ml;
        boneDeltas.set(bo.boneIndex, prev);
      }
    }
  };

  for (const [key, rawW] of Object.entries(activeWeights)) {
    const w = Number(rawW);
    if (!Number.isFinite(w) || w <= 0) continue;
    const morph = findMorphExact(morphs, key);
    if (morph) applyRecursive(morph, Math.min(1, w));
  }

  const materialAlphas = materials.map((m, idx) => {
    if (BLOCKED_MORPH_NAMES.has(m.name)) return 0.0;
    const base = m.diffuseAlpha;
    return Math.max(0, Math.min(1, base * matMulAlpha[idx] + matAddAlpha[idx]));
  });

  return {
    vertexWeights,
    materialAlphas,
    boneDeltas,
    edgeOff: edgeOffWeight >= 0.5,
  };
}
