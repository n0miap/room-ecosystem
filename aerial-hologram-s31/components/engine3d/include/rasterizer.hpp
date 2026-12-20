#pragma once

#include <cstdint>

#include "hud_overlay.hpp"
#include "math3d.hpp"
#include "mesh.hpp"

namespace engine3d {

enum class RenderStyle : uint8_t {
    WireframeXRay = 0,
    FlatRim = 1,
    GouraudRim = 2,
    PointCloud = 3
};

enum class HoloPalette : uint8_t {
    JarvisCyan = 0,
    IronAmber = 1,
    MatrixEmerald = 2,
    PlasmaViolet = 3
};

inline const char* renderStyleName(RenderStyle s) {
    switch (s) {
        case RenderStyle::WireframeXRay: return "WIRE X-RAY";
        case RenderStyle::FlatRim: return "FLAT+RIM";
        case RenderStyle::GouraudRim: return "GOURAUD";
        case RenderStyle::PointCloud: return "POINT CLOUD";
    }
    return "FLAT+RIM";
}

inline const char* paletteName(HoloPalette p) {
    switch (p) {
        case HoloPalette::JarvisCyan: return "JARVIS CYAN";
        case HoloPalette::IronAmber: return "IRON AMBER";
        case HoloPalette::MatrixEmerald: return "EMERALD";
        case HoloPalette::PlasmaViolet: return "PLASMA";
    }
    return "JARVIS CYAN";
}

struct PaletteColors {
    uint16_t primary565;
    uint16_t rim565;
    uint16_t core565;
    uint16_t hud565;
};

inline PaletteColors getPaletteColors(HoloPalette p) {
    switch (p) {
        case HoloPalette::JarvisCyan:
            return {rgb565(24, 185, 255), rgb565(185, 252, 255), rgb565(6, 55, 95), rgb565(0, 225, 255)};
        case HoloPalette::IronAmber:
            return {rgb565(255, 145, 24), rgb565(255, 244, 175), rgb565(85, 32, 4), rgb565(255, 175, 45)};
        case HoloPalette::MatrixEmerald:
            return {rgb565(24, 225, 115), rgb565(195, 255, 220), rgb565(6, 70, 36), rgb565(45, 255, 145)};
        case HoloPalette::PlasmaViolet:
            return {rgb565(190, 75, 255), rgb565(245, 200, 255), rgb565(58, 12, 96), rgb565(215, 115, 255)};
    }
    return getPaletteColors(HoloPalette::JarvisCyan);
}

struct RenderConfig {
    RenderStyle style = RenderStyle::FlatRim;
    HoloPalette palette = HoloPalette::JarvisCyan;
    float yaw = 0.4f;
    float pitch = 0.25f;
    float scale = 1.0f;
    float explode = 0.0f;
    bool flip_x = false;
    bool flip_y = false;
    bool show_hud = true;
};

class TiledRasterizer {
public:
    static constexpr size_t MAX_RAST_VERTS = 2048;
    static constexpr size_t MAX_ACTIVE_TRIS = 3072;
    static constexpr size_t MAX_BUCKET_TRIS = 1536;

    TiledRasterizer() = default;

    // Runs on Core 0: transforms vertices, culls backfaces, and bins triangles into 8 strips.
    void prepareFrame(const MeshView& mesh, const RenderConfig& cfg);

    // Runs on Core 1: clears 480x34 strip buffers, rasterizes triangles, draws HUD, applies optical flip.
    // Returns non-black pixel count inside the rendered strip.
    uint32_t renderStrip(int strip_idx,
                         uint16_t* strip_color_buf,
                         uint16_t* strip_z_buf,
                         const RenderConfig& cfg,
                         const HudState& hud) const;

    uint16_t visibleTriCount() const { return active_tri_count_; }
    uint16_t bucketCount(int strip_idx) const {
        return (strip_idx >= 0 && strip_idx < STRIP_COUNT) ? bucket_counts_[strip_idx] : 0;
    }

private:
    struct ProjVert {
        float sx = 0.0f;
        float sy = 0.0f;
        float depth_u16 = 65535.0f;  // mapped [0..65534]
        float lum = 0.0f;
        float rim = 0.0f;
        bool valid = false;
    };

    struct ScreenTri {
        uint16_t v0 = 0;
        uint16_t v1 = 0;
        uint16_t v2 = 0;
        uint16_t flat_color = 0;
        uint16_t c0 = 0;
        uint16_t c1 = 0;
        uint16_t c2 = 0;
        uint16_t wire_color = 0;
    };

    ProjVert proj_verts_[MAX_RAST_VERTS] = {};
    uint16_t proj_vert_count_ = 0;
    ScreenTri screen_tris_[MAX_ACTIVE_TRIS] = {};
    uint16_t active_tri_count_ = 0;

    uint16_t buckets_[STRIP_COUNT][MAX_BUCKET_TRIS] = {};
    uint16_t bucket_counts_[STRIP_COUNT] = {};
};

}  // namespace engine3d
