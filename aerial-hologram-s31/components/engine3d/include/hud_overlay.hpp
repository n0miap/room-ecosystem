#pragma once

#include <cstdint>

namespace engine3d {

inline constexpr int SCREEN_W = 480;
inline constexpr int SCREEN_H = 272;
inline constexpr int STRIP_COUNT = 8;
inline constexpr int STRIP_H = 34;  // 8 * 34 = 272

struct AirTouchButtonRect {
    int16_t x;
    int16_t y;
    int16_t w;
    int16_t h;
    const char* label;
    bool hovered;
    bool active;
};

struct HudState {
    const char* model_name = "GEODESIC CORE";
    const char* style_name = "FLAT+RIM";
    uint16_t fps_x10 = 600;
    uint16_t tri_count = 0;
    float explode = 0.0f;
    bool hand_present = false;
    float cursor_x = 0.5f;   // normalized [0, 1]
    float cursor_y = 0.5f;   // normalized [0, 1]
    float cursor_z = 0.0f;   // normalized [0, 1] depth toward focal click plane
    uint16_t primary565 = 0x07FF;
    uint16_t accent565 = 0xFFFF;
    AirTouchButtonRect buttons[4] = {};
};

// Draws HUD elements clipped strictly to [strip_y0, strip_y0 + STRIP_H).
void renderHudStrip(uint16_t* strip_color, int strip_y0, const HudState& hud);

}  // namespace engine3d
