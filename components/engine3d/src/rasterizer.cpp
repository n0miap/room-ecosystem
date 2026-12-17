#include "rasterizer.hpp"

#include <algorithm>
#include <cmath>
#include <cstring>

namespace engine3d {
namespace {

inline void drawLineZClip(uint16_t* color_buf,
                          uint16_t* z_buf,
                          int strip_y0,
                          int x0, int y0, uint16_t z0,
                          int x1, int y1, uint16_t z1,
                          uint16_t col,
                          bool additive) {
    const int strip_y1 = strip_y0 + STRIP_H - 1;
    if (std::max(y0, y1) < strip_y0 || std::min(y0, y1) > strip_y1) return;
    if (std::max(x0, x1) < 0 || std::min(x0, x1) >= SCREEN_W) return;

    int dx = std::abs(x1 - x0), sx = x0 < x1 ? 1 : -1;
    int dy = -std::abs(y1 - y0), sy = y0 < y1 ? 1 : -1;
    int err = dx + dy;
    const int steps = std::max(dx, -dy);
    int step = 0;

    for (;;) {
        if (x0 >= 0 && x0 < SCREEN_W && y0 >= strip_y0 && y0 <= strip_y1) {
            const int idx = (y0 - strip_y0) * SCREEN_W + x0;
            const float t = (steps > 0) ? (static_cast<float>(step) / steps) : 0.0f;
            const uint16_t z = static_cast<uint16_t>(z0 + (static_cast<int32_t>(z1) - z0) * t);
            if (additive) {
                color_buf[idx] = rgb565AddSat(color_buf[idx], col);
            } else if (z <= z_buf[idx]) {
                z_buf[idx] = z;
                color_buf[idx] = col;
            }
        }
        if (x0 == x1 && y0 == y1) break;
        const int e2 = 2 * err;
        if (e2 >= dy) { err += dy; x0 += sx; }
        if (e2 <= dx) { err += dx; y0 += sy; }
        ++step;
    }
}

struct EdgeVert {
    float x, y, z;
    uint8_t r, g, b;
};

void drawFlatSpanStrip(uint16_t* color_buf,
                       uint16_t* z_buf,
                       int ly,
                       float x_l, float z_l,
                       float x_r, float z_r,
                       uint16_t col) {
    if (x_l > x_r) {
        std::swap(x_l, x_r);
        std::swap(z_l, z_r);
    }
    int ix0 = static_cast<int>(std::ceil(x_l));
    int ix1 = static_cast<int>(std::floor(x_r));
    if (ix1 < 0 || ix0 >= SCREEN_W || ix0 > ix1) return;
    const float span = std::max(1.0f, x_r - x_l);
    const float dz = (z_r - z_l) / span;
    if (ix0 < 0) ix0 = 0;
    if (ix1 >= SCREEN_W) ix1 = SCREEN_W - 1;

    float z = z_l + (ix0 - x_l) * dz;
    const int row_off = ly * SCREEN_W;
    for (int x = ix0; x <= ix1; ++x) {
        const uint16_t zu = static_cast<uint16_t>(std::clamp(z, 0.0f, 65534.0f));
        const int idx = row_off + x;
        if (zu < z_buf[idx]) {
            z_buf[idx] = zu;
            color_buf[idx] = col;
        }
        z += dz;
    }
}

void drawGouraudSpanStrip(uint16_t* color_buf,
                          uint16_t* z_buf,
                          int ly,
                          float x_l, float z_l, float r_l, float g_l, float b_l,
                          float x_r, float z_r, float r_r, float g_r, float b_r) {
    if (x_l > x_r) {
        std::swap(x_l, x_r);
        std::swap(z_l, z_r);
        std::swap(r_l, r_r);
        std::swap(g_l, g_r);
        std::swap(b_l, b_r);
    }
    int ix0 = static_cast<int>(std::ceil(x_l));
    int ix1 = static_cast<int>(std::floor(x_r));
    if (ix1 < 0 || ix0 >= SCREEN_W || ix0 > ix1) return;
    const float inv = 1.0f / std::max(1.0f, x_r - x_l);
    const float dz = (z_r - z_l) * inv;
    const float dr = (r_r - r_l) * inv;
    const float dg = (g_r - g_l) * inv;
    const float db = (b_r - b_l) * inv;

    if (ix0 < 0) ix0 = 0;
    if (ix1 >= SCREEN_W) ix1 = SCREEN_W - 1;
    const float dx0 = static_cast<float>(ix0) - x_l;
    float z = z_l + dx0 * dz;
    float r = r_l + dx0 * dr;
    float g = g_l + dx0 * dg;
    float b = b_l + dx0 * db;

    const int row_off = ly * SCREEN_W;
    for (int x = ix0; x <= ix1; ++x) {
        const uint16_t zu = static_cast<uint16_t>(std::clamp(z, 0.0f, 65534.0f));
        const int idx = row_off + x;
        if (zu < z_buf[idx]) {
            z_buf[idx] = zu;
            const uint8_t cr = static_cast<uint8_t>(std::clamp(r, 0.0f, 255.0f));
            const uint8_t cg = static_cast<uint8_t>(std::clamp(g, 0.0f, 255.0f));
            const uint8_t cb = static_cast<uint8_t>(std::clamp(b, 0.0f, 255.0f));
            color_buf[idx] = rgb565(cr, cg, cb);
        }
        z += dz;
        r += dr;
        g += dg;
        b += db;
    }
}

}  // namespace

void TiledRasterizer::prepareFrame(const MeshView& mesh, const RenderConfig& cfg) {
    active_tri_count_ = 0;
    proj_vert_count_ = 0;
    std::memset(bucket_counts_, 0, sizeof(bucket_counts_));

    if (!mesh.vertices || !mesh.triangles || mesh.vert_count == 0 || mesh.tri_count == 0) {
        return;
    }

    const uint16_t n_verts = static_cast<uint16_t>(std::min<size_t>(mesh.vert_count, MAX_RAST_VERTS));
    proj_vert_count_ = n_verts;

    const Mat4 rot = Mat4::rotationY(cfg.yaw).mul(Mat4::rotationX(cfg.pitch));
    const Mat4 model = Mat4::translation(0.0f, -0.05f, 2.75f)
                           .mul(rot)
                           .mul(Mat4::scale(cfg.scale, cfg.scale, cfg.scale));
    const Mat4 proj = Mat4::perspective(0.78f, static_cast<float>(SCREEN_W) / SCREEN_H, 0.4f, 20.0f);
    const Mat4 mvp = proj.mul(model);

    const Vec3 light_dir = Vec3(-0.45f, 0.65f, -0.60f).normalized();
    const PaletteColors pal = getPaletteColors(cfg.palette);

    for (uint16_t i = 0; i < n_verts; ++i) {
        const Vertex& v = mesh.vertices[i];
        Vec3 pos(v.x, v.y, v.z);
        if (cfg.explode > 0.001f && v.group_id < mesh.group_count && mesh.groups) {
            const SubMeshGroup& grp = mesh.groups[v.group_id];
            pos.x += grp.ex * cfg.explode;
            pos.y += grp.ey * cfg.explode;
            pos.z += grp.ez * cfg.explode;
        }
        const Vec4 clip = mvp.transformPoint4(pos);
        if (clip.w <= 0.1f) {
            proj_verts_[i].valid = false;
            continue;
        }
        const float inv_w = 1.0f / clip.w;
        const float ndc_x = clip.x * inv_w;
        const float ndc_y = clip.y * inv_w;
        const float ndc_z = clip.z * inv_w;

        const Vec3 wn = rot.transformDir({v.nx, v.ny, v.nz}).normalized();
        const float ndl = std::max(0.0f, wn.dot(light_dir));
        const float rim = std::pow(1.0f - std::min(1.0f, std::fabs(wn.z)), 2.2f);

        proj_verts_[i].sx = (ndc_x * 0.5f + 0.5f) * (SCREEN_W - 1);
        proj_verts_[i].sy = (0.5f - ndc_y * 0.5f) * (SCREEN_H - 1);
        proj_verts_[i].depth_u16 = std::clamp(ndc_z, 0.0f, 1.0f) * 65534.0f;
        proj_verts_[i].lum = 0.18f + 0.72f * ndl;
        proj_verts_[i].rim = rim;
        proj_verts_[i].valid = true;
    }

    const bool cull = (cfg.style == RenderStyle::FlatRim || cfg.style == RenderStyle::GouraudRim);
    const uint16_t n_tris = static_cast<uint16_t>(std::min<size_t>(mesh.tri_count, MAX_ACTIVE_TRIS));

    for (uint16_t t = 0; t < n_tris; ++t) {
        const Triangle& tri = mesh.triangles[t];
        if (tri.i0 >= n_verts || tri.i1 >= n_verts || tri.i2 >= n_verts) continue;
        const ProjVert& p0 = proj_verts_[tri.i0];
        const ProjVert& p1 = proj_verts_[tri.i1];
        const ProjVert& p2 = proj_verts_[tri.i2];
        if (!p0.valid || !p1.valid || !p2.valid) continue;

        const float area2 = (p1.sx - p0.sx) * (p2.sy - p0.sy) - (p1.sy - p0.sy) * (p2.sx - p0.sx);
        if (cull && area2 >= 0.0f) continue;

        const float min_x = std::min({p0.sx, p1.sx, p2.sx});
        const float max_x = std::max({p0.sx, p1.sx, p2.sx});
        const float min_y = std::min({p0.sy, p1.sy, p2.sy});
        const float max_y = std::max({p0.sy, p1.sy, p2.sy});
        if (max_x < 0.0f || min_x >= SCREEN_W || max_y < 0.0f || min_y >= SCREEN_H) continue;

        const uint16_t st_idx = active_tri_count_++;
        ScreenTri& st = screen_tris_[st_idx];
        st.v0 = tri.i0;
        st.v1 = tri.i1;
        st.v2 = tri.i2;

        uint16_t grp_base = pal.primary565;
        if (tri.group_id < mesh.group_count && mesh.groups) {
            grp_base = rgb565Lerp(pal.primary565, mesh.groups[tri.group_id].accent565, 0.35f);
        }

        const auto shadeVert = [&](const ProjVert& pv) -> uint16_t {
            const uint16_t base = rgb565Lerp(pal.core565, grp_base, pv.lum);
            return rgb565Lerp(base, pal.rim565, pv.rim * 0.72f);
        };

        st.c0 = shadeVert(p0);
        st.c1 = shadeVert(p1);
        st.c2 = shadeVert(p2);

        // Flat shading uses rotated face normal
        const Vertex& v0 = mesh.vertices[tri.i0];
        const Vertex& v1 = mesh.vertices[tri.i1];
        const Vertex& v2 = mesh.vertices[tri.i2];
        const Vec3 e1(v1.x - v0.x, v1.y - v0.y, v1.z - v0.z);
        const Vec3 e2(v2.x - v0.x, v2.y - v0.y, v2.z - v0.z);
        const Vec3 fn = rot.transformDir(e1.cross(e2)).normalized();
        const float f_ndl = std::max(0.0f, fn.dot(light_dir));
        const float f_rim = std::pow(1.0f - std::min(1.0f, std::fabs(fn.z)), 2.2f);
        st.flat_color = rgb565Lerp(rgb565Lerp(pal.core565, grp_base, 0.16f + 0.78f * f_ndl), pal.rim565, f_rim * 0.75f);
        st.wire_color = rgb565Lerp(grp_base, pal.rim565, 0.35f);

        const int s0 = std::clamp(static_cast<int>(std::floor(min_y)) / STRIP_H, 0, STRIP_COUNT - 1);
        const int s1 = std::clamp(static_cast<int>(std::ceil(max_y)) / STRIP_H, 0, STRIP_COUNT - 1);
        for (int s = s0; s <= s1; ++s) {
            if (bucket_counts_[s] < MAX_BUCKET_TRIS) {
                buckets_[s][bucket_counts_[s]++] = st_idx;
            }
        }
        if (active_tri_count_ >= MAX_ACTIVE_TRIS) break;
    }
}

uint32_t TiledRasterizer::renderStrip(int strip_idx,
                                      uint16_t* strip_color_buf,
                                      uint16_t* strip_z_buf,
                                      const RenderConfig& cfg,
                                      const HudState& hud) const {
    if (strip_idx < 0 || strip_idx >= STRIP_COUNT || !strip_color_buf || !strip_z_buf) return 0;

    constexpr int kPixels = SCREEN_W * STRIP_H;
    std::memset(strip_color_buf, 0x00, kPixels * sizeof(uint16_t));
    std::memset(strip_z_buf, 0xFF, kPixels * sizeof(uint16_t));

    const int logical_strip = cfg.flip_y ? (STRIP_COUNT - 1 - strip_idx) : strip_idx;
    const int strip_y0 = logical_strip * STRIP_H;
    const int strip_y1 = strip_y0 + STRIP_H - 1;

    if (cfg.style == RenderStyle::PointCloud) {
        const PaletteColors pal = getPaletteColors(cfg.palette);
        for (uint16_t i = 0; i < proj_vert_count_; ++i) {
            const ProjVert& pv = proj_verts_[i];
            if (!pv.valid) continue;
            const int px = static_cast<int>(pv.sx + 0.5f);
            const int py = static_cast<int>(pv.sy + 0.5f);
            if (py < strip_y0 - 1 || py > strip_y1 + 1 || px < 0 || px >= SCREEN_W) continue;
            const uint16_t zu = static_cast<uint16_t>(std::clamp(pv.depth_u16, 0.0f, 65534.0f));
            const uint16_t col = rgb565Lerp(pal.rim565, pal.primary565, std::clamp(pv.depth_u16 / 65534.0f, 0.0f, 1.0f));
            for (int dy = 0; dy <= 1; ++dy) {
                for (int dx = 0; dx <= 1; ++dx) {
                    const int x = px + dx, y = py + dy;
                    if (x >= 0 && x < SCREEN_W && y >= strip_y0 && y <= strip_y1) {
                        const int idx = (y - strip_y0) * SCREEN_W + x;
                        if (zu <= strip_z_buf[idx]) {
                            strip_z_buf[idx] = zu;
                            strip_color_buf[idx] = (dx == 0 && dy == 0) ? col : rgb565Scale(col, 0.55f);
                        }
                    }
                }
            }
        }
    } else {
        const uint16_t bcount = bucket_counts_[logical_strip];
        for (uint16_t b = 0; b < bcount; ++b) {
            const ScreenTri& st = screen_tris_[buckets_[logical_strip][b]];
            const ProjVert& p0 = proj_verts_[st.v0];
            const ProjVert& p1 = proj_verts_[st.v1];
            const ProjVert& p2 = proj_verts_[st.v2];

            if (cfg.style == RenderStyle::WireframeXRay) {
                const uint16_t wc = rgb565Scale(st.wire_color, 0.65f);
                drawLineZClip(strip_color_buf, strip_z_buf, strip_y0,
                              static_cast<int>(p0.sx), static_cast<int>(p0.sy), static_cast<uint16_t>(p0.depth_u16),
                              static_cast<int>(p1.sx), static_cast<int>(p1.sy), static_cast<uint16_t>(p1.depth_u16),
                              wc, true);
                drawLineZClip(strip_color_buf, strip_z_buf, strip_y0,
                              static_cast<int>(p1.sx), static_cast<int>(p1.sy), static_cast<uint16_t>(p1.depth_u16),
                              static_cast<int>(p2.sx), static_cast<int>(p2.sy), static_cast<uint16_t>(p2.depth_u16),
                              wc, true);
                drawLineZClip(strip_color_buf, strip_z_buf, strip_y0,
                              static_cast<int>(p2.sx), static_cast<int>(p2.sy), static_cast<uint16_t>(p2.depth_u16),
                              static_cast<int>(p0.sx), static_cast<int>(p0.sy), static_cast<uint16_t>(p0.depth_u16),
                              wc, true);
                continue;
            }

            EdgeVert v[3];
            const auto fillEdgeVert = [&](EdgeVert& ev, const ProjVert& pv, uint16_t c) {
                ev.x = pv.sx;
                ev.y = pv.sy;
                ev.z = pv.depth_u16;
                rgb565ToRgb888(c, ev.r, ev.g, ev.b);
            };
            fillEdgeVert(v[0], p0, st.c0);
            fillEdgeVert(v[1], p1, st.c1);
            fillEdgeVert(v[2], p2, st.c2);

            if (v[0].y > v[1].y) std::swap(v[0], v[1]);
            if (v[1].y > v[2].y) std::swap(v[1], v[2]);
            if (v[0].y > v[1].y) std::swap(v[0], v[1]);

            const int iy_start = std::max(strip_y0, static_cast<int>(std::ceil(v[0].y)));
            const int iy_end = std::min(strip_y1, static_cast<int>(std::floor(v[2].y)));
            if (iy_start > iy_end) continue;

            const float dy_total = v[2].y - v[0].y;
            if (dy_total < 0.5f) continue;

            for (int y = iy_start; y <= iy_end; ++y) {
                const float fy = static_cast<float>(y);
                const float t_long = std::clamp((fy - v[0].y) / dy_total, 0.0f, 1.0f);
                const float xa = v[0].x + (v[2].x - v[0].x) * t_long;
                const float za = v[0].z + (v[2].z - v[0].z) * t_long;

                const bool lower = (fy >= v[1].y);
                const EdgeVert& sA = lower ? v[1] : v[0];
                const EdgeVert& sB = lower ? v[2] : v[1];
                const float dy_seg = std::max(0.001f, sB.y - sA.y);
                const float t_seg = std::clamp((fy - sA.y) / dy_seg, 0.0f, 1.0f);
                const float xb = sA.x + (sB.x - sA.x) * t_seg;
                const float zb = sA.z + (sB.z - sA.z) * t_seg;

                const int ly = y - strip_y0;
                if (cfg.style == RenderStyle::FlatRim) {
                    drawFlatSpanStrip(strip_color_buf, strip_z_buf, ly, xa, za, xb, zb, st.flat_color);
                } else {
                    const float ra = v[0].r + (v[2].r - v[0].r) * t_long;
                    const float ga = v[0].g + (v[2].g - v[0].g) * t_long;
                    const float ba = v[0].b + (v[2].b - v[0].b) * t_long;
                    const float rb = sA.r + (sB.r - sA.r) * t_seg;
                    const float gb = sA.g + (sB.g - sA.g) * t_seg;
                    const float bb = sA.b + (sB.b - sA.b) * t_seg;
                    drawGouraudSpanStrip(strip_color_buf, strip_z_buf, ly, xa, za, ra, ga, ba, xb, zb, rb, gb, bb);
                }
            }
        }
    }

    if (cfg.show_hud) {
        renderHudStrip(strip_color_buf, strip_y0, hud);
    }

    if (cfg.flip_y) {
        for (int ly = 0; ly < STRIP_H / 2; ++ly) {
            uint16_t* top = strip_color_buf + ly * SCREEN_W;
            uint16_t* bot = strip_color_buf + (STRIP_H - 1 - ly) * SCREEN_W;
            for (int x = 0; x < SCREEN_W; ++x) std::swap(top[x], bot[x]);
        }
    }
    if (cfg.flip_x) {
        for (int ly = 0; ly < STRIP_H; ++ly) {
            uint16_t* row = strip_color_buf + ly * SCREEN_W;
            std::reverse(row, row + SCREEN_W);
        }
    }

    uint32_t non_black = 0;
    for (int i = 0; i < kPixels; ++i) {
        if (strip_color_buf[i] != 0) ++non_black;
    }
    return non_black;
}

}  // namespace engine3d
