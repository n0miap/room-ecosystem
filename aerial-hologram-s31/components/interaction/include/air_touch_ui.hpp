#pragma once

#include <cstdint>

#include "gesture_filter.hpp"

namespace interaction {

enum class AirTouchEvent : uint8_t {
    None = 0,
    HoverEnter,
    ClickStyle,
    ClickExplode,
    ClickModel,
    ClickPalette
};

struct AirTouchButton {
    int16_t x;
    int16_t y;
    int16_t w;
    int16_t h;
    const char* label;
    bool hovered;
    bool active;
};

class AirTouchUI {
public:
    static constexpr float kZPressThreshold = 0.68f;
    static constexpr float kZReleaseThreshold = 0.52f;
    static constexpr uint32_t kCooldownMs = 180;

    AirTouchUI();

    AirTouchEvent update(const HandPose& hand, uint32_t now_ms, int screen_w = 480, int screen_h = 272);

    const AirTouchButton& button(int idx) const { return buttons_[idx]; }
    int hoveredIndex() const { return hovered_idx_; }
    void setExplodeActive(bool active) { buttons_[1].active = active; }

private:
    AirTouchButton buttons_[4] = {};
    int hovered_idx_ = -1;
    bool pressed_latched_ = false;
    uint32_t last_click_ms_ = 0;
};

}  // namespace interaction
