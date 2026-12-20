#include "hud_overlay.hpp"

#include <algorithm>
#include <cstdio>

#include "math3d.hpp"

namespace engine3d {
namespace {

// Compact 5x7 uppercase + digit + symbol glyph rows (5 bits wide, MSB=left)
struct Glyph5x7 {
    char ch;
    uint8_t rows[7];
};

constexpr Glyph5x7 kFont[] = {
    {' ', {0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00}},
    {'.', {0x00, 0x00, 0x00, 0x00, 0x00, 0x06, 0x06}},
    {':', {0x00, 0x06, 0x06, 0x00, 0x06, 0x06, 0x00}},
    {'-', {0x00, 0x00, 0x00, 0x1F, 0x00, 0x00, 0x00}},
    {'+', {0x00, 0x04, 0x04, 0x1F, 0x04, 0x04, 0x00}},
    {'/', {0x01, 0x02, 0x02, 0x04, 0x08, 0x08, 0x10}},
    {'%', {0x19, 0x1A, 0x02, 0x04, 0x08, 0x0B, 0x13}},
    {'0', {0x0E, 0x11, 0x13, 0x15, 0x19, 0x11, 0x0E}},
    {'1', {0x04, 0x0C, 0x04, 0x04, 0x04, 0x04, 0x0E}},
    {'2', {0x0E, 0x11, 0x01, 0x06, 0x08, 0x10, 0x1F}},
    {'3', {0x1F, 0x02, 0x04, 0x06, 0x01, 0x11, 0x0E}},
    {'4', {0x02, 0x06, 0x0A, 0x12, 0x1F, 0x02, 0x02}},
    {'5', {0x1F, 0x10, 0x1E, 0x01, 0x01, 0x11, 0x0E}},
    {'6', {0x06, 0x08, 0x10, 0x1E, 0x11, 0x11, 0x0E}},
    {'7', {0x1F, 0x01, 0x02, 0x04, 0x08, 0x08, 0x08}},
    {'8', {0x0E, 0x11, 0x11, 0x0E, 0x11, 0x11, 0x0E}},
    {'9', {0x0E, 0x11, 0x11, 0x0F, 0x01, 0x02, 0x0C}},
    {'A', {0x0E, 0x11, 0x11, 0x1F, 0x11, 0x11, 0x11}},
    {'B', {0x1E, 0x11, 0x11, 0x1E, 0x11, 0x11, 0x1E}},
    {'C', {0x0E, 0x11, 0x10, 0x10, 0x10, 0x11, 0x0E}},
    {'D', {0x1C, 0x12, 0x11, 0x11, 0x11, 0x12, 0x1C}},
    {'E', {0x1F, 0x10, 0x10, 0x1E, 0x10, 0x10, 0x1F}},
    {'F', {0x1F, 0x10, 0x10, 0x1E, 0x10, 0x10, 0x10}},
    {'G', {0x0E, 0x11, 0x10, 0x17, 0x11, 0x11, 0x0F}},
    {'H', {0x11, 0x11, 0x11, 0x1F, 0x11, 0x11, 0x11}},
    {'I', {0x0E, 0x04, 0x04, 0x04, 0x04, 0x04, 0x0E}},
    {'J', {0x07, 0x02, 0x02, 0x02, 0x02, 0x12, 0x0C}},
    {'K', {0x11, 0x12, 0x14, 0x18, 0x14, 0x12, 0x11}},
    {'L', {0x10, 0x10, 0x10, 0x10, 0x10, 0x10, 0x1F}},
    {'M', {0x11, 0x1B, 0x15, 0x15, 0x11, 0x11, 0x11}},
    {'N', {0x11, 0x19, 0x15, 0x13, 0x11, 0x11, 0x11}},
    {'O', {0x0E, 0x11, 0x11, 0x11, 0x11, 0x11, 0x0E}},
    {'P', {0x1E, 0x11, 0x11, 0x1E, 0x10, 0x10, 0x10}},
    {'Q', {0x0E, 0x11, 0x11, 0x11, 0x15, 0x12, 0x0D}},
    {'R', {0x1E, 0x11, 0x11, 0x1E, 0x14, 0x12, 0x11}},
    {'S', {0x0F, 0x10, 0x10, 0x0E, 0x01, 0x01, 0x1E}},
    {'T', {0x1F, 0x04, 0x04, 0x04, 0x04, 0x04, 0x04}},
    {'U', {0x11, 0x11, 0x11, 0x11, 0x11, 0x11, 0x0E}},
    {'V', {0x11, 0x11, 0x11, 0x11, 0x11, 0x0A, 0x04}},
    {'W', {0x11, 0x11, 0x11, 0x15, 0x15, 0x1B, 0x11}},
    {'X', {0x11, 0x11, 0x0A, 0x04, 0x0A, 0x11, 0x11}},
    {'Y', {0x11, 0x11, 0x0A, 0x04, 0x04, 0x04, 0x04}},
    {'Z', {0x1F, 0x01, 0x02, 0x04, 0x08, 0x10, 0x1F}},
};

const uint8_t* findGlyph(char c) {
    if (c >= 'a' && c <= 'z') c = static_cast<char>(c - 'a' + 'A');
    for (const auto& g : kFont) {
        if (g.ch == c) return g.rows;
    }
    return kFont[0].rows;
}

inline void putPixelStrip(uint16_t* buf, int strip_y0, int x, int y, uint16_t c) {
    if (x < 0 || x >= SCREEN_W) return;
    const int ly = y - strip_y0;
    if (ly < 0 || ly >= STRIP_H) return;
    buf[ly * SCREEN_W + x] = c;
}

inline void putPixelBlendStrip(uint16_t* buf, int strip_y0, int x, int y, uint16_t c) {
    if (x < 0 || x >= SCREEN_W) return;
    const int ly = y - strip_y0;
    if (ly < 0 || ly >= STRIP_H) return;
    uint16_t& dst = buf[ly * SCREEN_W + x];
    dst = rgb565AddSat(dst, c);
}

void drawHLineClip(uint16_t* buf, int strip_y0, int x0, int x1, int y, uint16_t c) {
    if (y < strip_y0 || y >= strip_y0 + STRIP_H) return;
    const int lo = std::max(0, std::min(x0, x1));
    const int hi = std::min(SCREEN_W - 1, std::max(x0, x1));
    const int ly = y - strip_y0;
    for (int x = lo; x <= hi; ++x) {
        buf[ly * SCREEN_W + x] = rgb565AddSat(buf[ly * SCREEN_W + x], c);
    }
}

void drawVLineClip(uint16_t* buf, int strip_y0, int x, int y0, int y1, uint16_t c) {
    if (x < 0 || x >= SCREEN_W) return;
    const int lo = std::max(strip_y0, std::min(y0, y1));
    const int hi = std::min(strip_y0 + STRIP_H - 1, std::max(y0, y1));
    for (int y = lo; y <= hi; ++y) {
        putPixelBlendStrip(buf, strip_y0, x, y, c);
    }
}

void drawRectOutlineClip(uint16_t* buf, int strip_y0, int x, int y, int w, int h, uint16_t c) {
    if (w <= 1 || h <= 1) return;
    drawHLineClip(buf, strip_y0, x, x + w - 1, y, c);
    drawHLineClip(buf, strip_y0, x, x + w - 1, y + h - 1, c);
    drawVLineClip(buf, strip_y0, x, y, y + h - 1, c);
    drawVLineClip(buf, strip_y0, x + w - 1, y, y + h - 1, c);
}

void fillRectBlendClip(uint16_t* buf, int strip_y0, int x, int y, int w, int h, uint16_t c) {
    const int lo_y = std::max(strip_y0, y);
    const int hi_y = std::min(strip_y0 + STRIP_H - 1, y + h - 1);
    const int lo_x = std::max(0, x);
    const int hi_x = std::min(SCREEN_W - 1, x + w - 1);
    for (int py = lo_y; py <= hi_y; ++py) {
        const int ly = py - strip_y0;
        for (int px = lo_x; px <= hi_x; ++px) {
            buf[ly * SCREEN_W + px] = rgb565AddSat(buf[ly * SCREEN_W + px], c);
        }
    }
}

void drawCircleClip(uint16_t* buf, int strip_y0, int cx, int cy, int r, uint16_t c) {
    if (cy + r < strip_y0 || cy - r >= strip_y0 + STRIP_H) return;
    int x = r, y = 0, err = 1 - x;
    while (x >= y) {
        putPixelBlendStrip(buf, strip_y0, cx + x, cy + y, c);
        putPixelBlendStrip(buf, strip_y0, cx + y, cy + x, c);
        putPixelBlendStrip(buf, strip_y0, cx - y, cy + x, c);
        putPixelBlendStrip(buf, strip_y0, cx - x, cy + y, c);
        putPixelBlendStrip(buf, strip_y0, cx - x, cy - y, c);
        putPixelBlendStrip(buf, strip_y0, cx - y, cy - x, c);
        putPixelBlendStrip(buf, strip_y0, cx + y, cy - x, c);
        putPixelBlendStrip(buf, strip_y0, cx + x, cy - y, c);
        ++y;
        if (err < 0) {
            err += 2 * y + 1;
        } else {
            --x;
            err += 2 * (y - x) + 1;
        }
    }
}

void drawTextClip(uint16_t* buf, int strip_y0, int x, int y, const char* text, uint16_t c) {
    if (!text) return;
    if (y + 7 < strip_y0 || y >= strip_y0 + STRIP_H) return;
    int cx = x;
    for (const char* p = text; *p; ++p) {
        const uint8_t* rows = findGlyph(*p);
        for (int ry = 0; ry < 7; ++ry) {
            const int py = y + ry;
            if (py < strip_y0 || py >= strip_y0 + STRIP_H) continue;
            const uint8_t bits = rows[ry];
            for (int rx = 0; rx < 5; ++rx) {
                if (bits & (0x10 >> rx)) {
                    putPixelStrip(buf, strip_y0, cx + rx, py, c);
                }
            }
        }
        cx += 6;
    }
}

}  // namespace

void renderHudStrip(uint16_t* strip_color, int strip_y0, const HudState& hud) {
    const uint16_t dim = rgb565Scale(hud.primary565, 0.35f);
    const uint16_t bright = hud.accent565;

    // Corner framing brackets
    drawHLineClip(strip_color, strip_y0, 8, 28, 8, hud.primary565);
    drawVLineClip(strip_color, strip_y0, 8, 8, 24, hud.primary565);
    drawHLineClip(strip_color, strip_y0, SCREEN_W - 29, SCREEN_W - 9, 8, hud.primary565);
    drawVLineClip(strip_color, strip_y0, SCREEN_W - 9, 8, 24, hud.primary565);

    drawHLineClip(strip_color, strip_y0, 8, 28, SCREEN_H - 9, hud.primary565);
    drawVLineClip(strip_color, strip_y0, 8, SCREEN_H - 25, SCREEN_H - 9, hud.primary565);
    drawHLineClip(strip_color, strip_y0, SCREEN_W - 29, SCREEN_W - 9, SCREEN_H - 9, hud.primary565);
    drawVLineClip(strip_color, strip_y0, SCREEN_W - 9, SCREEN_H - 25, SCREEN_H - 9, hud.primary565);

    // Concentric sci-fi radar rings
    drawCircleClip(strip_color, strip_y0, SCREEN_W / 2, SCREEN_H / 2, 114, dim);
    drawCircleClip(strip_color, strip_y0, SCREEN_W / 2, SCREEN_H / 2, 92, rgb565Scale(hud.primary565, 0.20f));

    // Top telemetry strip
    char buf[48];
    std::snprintf(buf, sizeof(buf), "%s  [%s]", hud.model_name ? hud.model_name : "MESH",
                  hud.style_name ? hud.style_name : "FLAT+RIM");
    drawTextClip(strip_color, strip_y0, 16, 12, buf, bright);

    std::snprintf(buf, sizeof(buf), "FPS:%u.%u  TRI:%u  EXP:%d%%",
                  hud.fps_x10 / 10, hud.fps_x10 % 10,
                  hud.tri_count,
                  static_cast<int>(hud.explode * 100.0f + 0.5f));
    drawTextClip(strip_color, strip_y0, SCREEN_W - 216, 12, buf, hud.primary565);

    // Floating Air-Touch 3D buttons along bottom focal plane
    for (int i = 0; i < 4; ++i) {
        const auto& btn = hud.buttons[i];
        if (btn.w <= 0 || btn.h <= 0 || !btn.label) continue;
        const uint16_t fill = btn.active ? rgb565Scale(hud.primary565, 0.45f)
                                         : (btn.hovered ? rgb565Scale(hud.primary565, 0.24f)
                                                        : rgb565Scale(hud.primary565, 0.08f));
        fillRectBlendClip(strip_color, strip_y0, btn.x, btn.y, btn.w, btn.h, fill);
        drawRectOutlineClip(strip_color, strip_y0, btn.x, btn.y, btn.w, btn.h,
                            (btn.hovered || btn.active) ? bright : hud.primary565);
        drawTextClip(strip_color, strip_y0, btn.x + 8, btn.y + (btn.h - 7) / 2, btn.label,
                     (btn.hovered || btn.active) ? bright : hud.primary565);
    }

    // 3D Hand cursor reticle
    if (hud.hand_present) {
        const int cx = static_cast<int>(std::clamp(hud.cursor_x, 0.0f, 1.0f) * (SCREEN_W - 1));
        const int cy = static_cast<int>(std::clamp(hud.cursor_y, 0.0f, 1.0f) * (SCREEN_H - 1));
        const int radius = std::max(4, static_cast<int>(16.0f - hud.cursor_z * 11.0f));
        const uint16_t cur_col = (hud.cursor_z >= 0.68f) ? rgb565(255, 255, 140) : bright;
        drawCircleClip(strip_color, strip_y0, cx, cy, radius, cur_col);
        drawHLineClip(strip_color, strip_y0, cx - radius - 4, cx + radius + 4, cy, dim);
        drawVLineClip(strip_color, strip_y0, cx, cy - radius - 4, cy + radius + 4, dim);
    }
}

}  // namespace engine3d
