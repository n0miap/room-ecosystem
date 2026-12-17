#!/usr/bin/env python3
"""
Convert Wavefront .OBJ (supports multi-group o/g for Exploded-View) into
Aerial 3D Hologram binary (.h3d, H3D1 format) and/or C++17 header (.hpp).

Zero third-party dependencies (Python 3 standard library only).
"""

from __future__ import annotations

import argparse
import math
import os
import struct
import tempfile
import zlib
from collections import defaultdict
from typing import Dict, List, Sequence, Tuple

H3D_MAGIC = 0x31443348  # "H3D1" little-endian
H3D_VERSION = 1
MAX_GROUPS = 16
MAX_VERTS = 4096
MAX_TRIS = 6144

HEADER_FMT = "<IHHHBBI"     # 16 bytes
GROUP_FMT = "<fffHH"        # 16 bytes
VERTEX_FMT = "<ffffffB3B"   # 28 bytes
TRI_FMT = "<HHHBB"          # 8 bytes

ACCENT_PALETTE_565 = [
    0x07FF,  # cyan
    0xFEA0,  # amber
    0x07EC,  # emerald
    0xD8FF,  # violet
    0xFD20,  # orange
    0x67FF,  # ice blue
]


def parse_obj(text: str) -> Tuple[List[Tuple[float, float, float]], List[Tuple[int, int, int, int]], List[str]]:
    raw_verts: List[Tuple[float, float, float]] = []
    raw_tris: List[Tuple[int, int, int, int]] = []
    group_names: List[str] = ["default"]
    group_map: Dict[str, int] = {"default": 0}
    cur_gid = 0

    for raw_line in text.splitlines():
        line = raw_line.strip()
        if not line or line.startswith("#"):
            continue
        parts = line.split()
        tag = parts[0]
        if tag == "v" and len(parts) >= 4:
            raw_verts.append((float(parts[1]), float(parts[2]), float(parts[3])))
        elif tag in ("o", "g") and len(parts) >= 2:
            name = " ".join(parts[1:])
            if name not in group_map:
                if len(group_names) < MAX_GROUPS:
                    group_map[name] = len(group_names)
                    group_names.append(name)
                else:
                    group_map[name] = len(group_names) - 1
            cur_gid = group_map[name]
        elif tag == "f" and len(parts) >= 4:
            idxs: List[int] = []
            for tok in parts[1:]:
                vi_str = tok.split("/")[0]
                if not vi_str:
                    continue
                vi = int(vi_str)
                if vi < 0:
                    vi = len(raw_verts) + vi
                else:
                    vi -= 1
                if 0 <= vi < len(raw_verts):
                    idxs.append(vi)
            for k in range(1, len(idxs) - 1):
                a, b, c = idxs[0], idxs[k], idxs[k + 1]
                if a != b and b != c and a != c:
                    raw_tris.append((a, b, c, cur_gid))

    return raw_verts, raw_tris, group_names


def normalize_vertices(verts: List[Tuple[float, float, float]]) -> List[Tuple[float, float, float]]:
    if not verts:
        return verts
    xs = [v[0] for v in verts]
    ys = [v[1] for v in verts]
    zs = [v[2] for v in verts]
    cx = 0.5 * (min(xs) + max(xs))
    cy = 0.5 * (min(ys) + max(ys))
    cz = 0.5 * (min(zs) + max(zs))
    max_r = max(
        math.sqrt((v[0] - cx) ** 2 + (v[1] - cy) ** 2 + (v[2] - cz) ** 2)
        for v in verts
    )
    inv_r = 1.0 / max(1e-6, max_r)
    return [((v[0] - cx) * inv_r, (v[1] - cy) * inv_r, (v[2] - cz) * inv_r) for v in verts]


def decimate_vertex_cluster(
    verts: List[Tuple[float, float, float]],
    tris: List[Tuple[int, int, int, int]],
    max_tris: int,
) -> Tuple[List[Tuple[float, float, float]], List[Tuple[int, int, int, int]]]:
    if len(tris) <= max_tris and len(verts) <= MAX_VERTS:
        return verts, tris

    grid_res = 48
    cur_v, cur_t = verts, tris
    while grid_res >= 8 and (len(cur_t) > max_tris or len(cur_v) > MAX_VERTS):
        cell_map: Dict[Tuple[int, int, int], int] = {}
        cell_accum: List[List[float]] = []
        remap: List[int] = [0] * len(verts)

        for i, (x, y, z) in enumerate(verts):
            key = (
                int(math.floor((x + 1.0) * 0.5 * grid_res)),
                int(math.floor((y + 1.0) * 0.5 * grid_res)),
                int(math.floor((z + 1.0) * 0.5 * grid_res)),
            )
            if key not in cell_map:
                cell_map[key] = len(cell_accum)
                cell_accum.append([0.0, 0.0, 0.0, 0.0])
            cid = cell_map[key]
            remap[i] = cid
            cell_accum[cid][0] += x
            cell_accum[cid][1] += y
            cell_accum[cid][2] += z
            cell_accum[cid][3] += 1.0

        new_verts = [(a[0] / a[3], a[1] / a[3], a[2] / a[3]) for a in cell_accum]
        seen = set()
        new_tris: List[Tuple[int, int, int, int]] = []
        for a, b, c, g in tris:
            ra, rb, rc = remap[a], remap[b], remap[c]
            if ra == rb or rb == rc or ra == rc:
                continue
            sig = (min(ra, rb, rc), sorted((ra, rb, rc))[1], max(ra, rb, rc), g)
            if sig in seen:
                continue
            seen.add(sig)
            new_tris.append((ra, rb, rc, g))

        cur_v, cur_t = new_verts, new_tris
        grid_res = int(grid_res * 0.78)

    if len(cur_t) > max_tris:
        cur_t = cur_t[:max_tris]
    return cur_v, cur_t


def build_h3d_bytes(
    verts: Sequence[Tuple[float, float, float]],
    tris: Sequence[Tuple[int, int, int, int]],
    group_names: Sequence[str],
) -> Tuple[bytes, int, int, int]:
    # Split shared vertices across groups so each vertex has an unambiguous group_id
    used_pairs: Dict[Tuple[int, int], int] = {}
    out_verts_pos: List[Tuple[float, float, float]] = []
    out_verts_grp: List[int] = []
    out_tris: List[Tuple[int, int, int, int]] = []

    used_groups = sorted({g for _, _, _, g in tris}) or [0]
    grp_remap = {g: i for i, g in enumerate(used_groups[:MAX_GROUPS])}

    for a, b, c, g_orig in tris[:MAX_TRIS]:
        g = grp_remap.get(g_orig, 0)
        mapped = []
        for v_idx in (a, b, c):
            key = (v_idx, g)
            if key not in used_pairs:
                if len(out_verts_pos) >= MAX_VERTS:
                    break
                used_pairs[key] = len(out_verts_pos)
                out_verts_pos.append(verts[v_idx])
                out_verts_grp.append(g)
            mapped.append(used_pairs[key])
        if len(mapped) == 3:
            out_tris.append((mapped[0], mapped[1], mapped[2], g))

    n_verts = len(out_verts_pos)
    n_tris = len(out_tris)
    n_groups = max(1, len(grp_remap))

    # Area-weighted smooth vertex normals
    normals = [[0.0, 0.0, 0.0] for _ in range(n_verts)]
    grp_cent = [[0.0, 0.0, 0.0, 0.0] for _ in range(n_groups)]
    for i, (x, y, z) in enumerate(out_verts_pos):
        g = out_verts_grp[i]
        grp_cent[g][0] += x
        grp_cent[g][1] += y
        grp_cent[g][2] += z
        grp_cent[g][3] += 1.0

    for a, b, c, _ in out_tris:
        ax, ay, az = out_verts_pos[a]
        bx, by, bz = out_verts_pos[b]
        cx, cy, cz = out_verts_pos[c]
        e1 = (bx - ax, by - ay, bz - az)
        e2 = (cx - ax, cy - ay, cz - az)
        nx = e1[1] * e2[2] - e1[2] * e2[1]
        ny = e1[2] * e2[0] - e1[0] * e2[2]
        nz = e1[0] * e2[1] - e1[1] * e2[0]
        for vi in (a, b, c):
            normals[vi][0] += nx
            normals[vi][1] += ny
            normals[vi][2] += nz

    payload = bytearray()
    for g in range(n_groups):
        cnt = max(1.0, grp_cent[g][3])
        ex = grp_cent[g][0] / cnt
        ey = grp_cent[g][1] / cnt
        ez = grp_cent[g][2] / cnt
        mag = math.sqrt(ex * ex + ey * ey + ez * ez)
        if mag > 1e-4:
            ex, ey, ez = (ex / mag) * 0.65, (ey / mag) * 0.65, (ez / mag) * 0.65
        else:
            ang = (2.0 * math.pi * g) / max(1, n_groups)
            ex, ey, ez = 0.5 * math.cos(ang), 0.25 * math.sin(ang), 0.5 * math.sin(ang)
        accent = ACCENT_PALETTE_565[g % len(ACCENT_PALETTE_565)]
        payload.extend(struct.pack(GROUP_FMT, ex, ey, ez, accent, 0))

    for i, (x, y, z) in enumerate(out_verts_pos):
        nx, ny, nz = normals[i]
        nlen = math.sqrt(nx * nx + ny * ny + nz * nz)
        if nlen < 1e-6:
            nx, ny, nz = 0.0, 0.0, 1.0
        else:
            nx, ny, nz = nx / nlen, ny / nlen, nz / nlen
        payload.extend(struct.pack(VERTEX_FMT, x, y, z, nx, ny, nz, out_verts_grp[i], 0, 0, 0))

    for a, b, c, g in out_tris:
        payload.extend(struct.pack(TRI_FMT, a, b, c, g, 0))

    crc = zlib.crc32(payload) & 0xFFFFFFFF
    header = struct.pack(HEADER_FMT, H3D_MAGIC, H3D_VERSION, n_verts, n_tris, n_groups, 1, crc)
    return bytes(header + payload), n_verts, n_tris, n_groups


def verify_h3d_bytes(blob: bytes) -> Tuple[int, int, int, int]:
    if len(blob) < 16:
        raise ValueError("H3D blob smaller than 16-byte header")
    magic, ver, n_verts, n_tris, n_groups, _flags, crc = struct.unpack(HEADER_FMT, blob[:16])
    if magic != H3D_MAGIC or ver != H3D_VERSION:
        raise ValueError(f"Bad H3D header magic/version: {magic:#x} v{ver}")
    expected_len = 16 + n_groups * 16 + n_verts * 28 + n_tris * 8
    if len(blob) != expected_len:
        raise ValueError(f"Size mismatch: got {len(blob)}, expected {expected_len}")
    actual_crc = zlib.crc32(blob[16:]) & 0xFFFFFFFF
    if actual_crc != crc:
        raise ValueError(f"CRC32 mismatch: got {actual_crc:#x}, expected {crc:#x}")
    return n_verts, n_tris, n_groups, crc


def write_hpp(path: str, symbol: str, blob: bytes) -> None:
    lines = [
        "#pragma once",
        "#include <cstddef>",
        "#include <cstdint>",
        "",
        f"inline constexpr uint8_t {symbol}_h3d[] = {{",
    ]
    for off in range(0, len(blob), 16):
        chunk = ", ".join(f"0x{b:02X}" for b in blob[off : off + 16])
        lines.append(f"    {chunk},")
    lines.append("};")
    lines.append(f"inline constexpr size_t {symbol}_h3d_len = sizeof({symbol}_h3d);")
    with open(path, "w", encoding="utf-8") as f:
        f.write("\n".join(lines) + "\n")


def run_self_test() -> None:
    sample_obj = """
    o cube_a
    v -1 -1 -1
    v  1 -1 -1
    v  1  1 -1
    v -1  1 -1
    v -1 -1  1
    v  1 -1  1
    v  1  1  1
    v -1  1  1
    f 1 2 3 4
    f 5 6 7 8
    o pyramid_b
    v  2 -1 -1
    v  4 -1 -1
    v  3  1 -1
    v  3  0  1
    f 9 10 11
    f 9 10 12
    f 10 11 12
    f 11 9 12
    """
    verts, tris, groups = parse_obj(sample_obj)
    verts = normalize_vertices(verts)
    verts, tris = decimate_vertex_cluster(verts, tris, max_tris=2000)
    blob, nv, nt, ng = build_h3d_bytes(verts, tris, groups)
    with tempfile.TemporaryDirectory() as td:
        out_path = os.path.join(td, "test.h3d")
        with open(out_path, "wb") as f:
            f.write(blob)
        with open(out_path, "rb") as f:
            loaded = f.read()
        v_nv, v_nt, v_ng, v_crc = verify_h3d_bytes(loaded)
    assert (v_nv, v_nt, v_ng) == (nv, nt, ng) and v_ng == 2 and v_nt == 8
    print(f"SELF_TEST_OK: magic=H3D1 verts={v_nv} tris={v_nt} groups={v_ng} bytes={len(blob)} crc32=0x{v_crc:08X}")


def main() -> int:
    ap = argparse.ArgumentParser(description="Convert .OBJ to Aerial Hologram .h3d / .hpp")
    ap.add_argument("input", nargs="?", help="Input .obj file path")
    ap.add_argument("-o", "--output", help="Output .h3d file path")
    ap.add_argument("--hpp", help="Optional C++ header output path")
    ap.add_argument("--symbol", default="custom_mesh", help="C++ array symbol prefix for --hpp")
    ap.add_argument("--max-tris", type=int, default=2000, help="Target max triangle count (default 2000)")
    ap.add_argument("--self-test", action="store_true", help="Run round-trip H3D1 & CRC32 verification")
    args = ap.parse_args()

    if args.self_test:
        run_self_test()
        return 0
    if not args.input:
        ap.error("input .obj path required unless --self-test is passed")

    with open(args.input, "r", encoding="utf-8", errors="ignore") as f:
        verts, tris, groups = parse_obj(f.read())
    if not verts or not tris:
        raise SystemExit("No valid vertices/faces found in .obj")

    verts = normalize_vertices(verts)
    verts, tris = decimate_vertex_cluster(verts, tris, max_tris=args.max_tris)
    blob, nv, nt, ng = build_h3d_bytes(verts, tris, groups)
    verify_h3d_bytes(blob)

    out_h3d = args.output or (os.path.splitext(args.input)[0] + ".h3d")
    with open(out_h3d, "wb") as f:
        f.write(blob)
    print(f"Wrote {out_h3d}: verts={nv} tris={nt} groups={ng} size={len(blob)} bytes")

    if args.hpp:
        write_hpp(args.hpp, args.symbol, blob)
        print(f"Wrote C++ header {args.hpp}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
