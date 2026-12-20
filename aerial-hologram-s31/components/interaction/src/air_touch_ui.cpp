#include "air_touch_ui.hpp"

#include <algorithm>

namespace interaction {

AirTouchUI::AirTouchUI() {
    constexpr int16_t y = 236;
    constexpr int16_t h = 24;
    constexpr int16_t w = 96;
    constexpr int16_t gap = 14;
    constexpr int16_t x0 = (480 - (4 * w + 3 * gap)) / 2;
    buttons_[0] = {static_cast<int16_t>(x0 + 0 * (w + gap)), y, w, h, "STYLE", false, false};
    buttons_[1] = {static_cast<int16_t>(x0 + 1 * (w + gap)), y, w, h, "EXPLODE", false, false};
    buttons_[2] = {static_cast<int16_t>(x0 + 2 * (w + gap)), y, w, h, "MODEL", false, false};
    buttons_[3] = {static_cast<int16_t>(x0 + 3 * (w + gap)), y, w, h, "COLOR", false, false};
}

AirTouchEvent AirTouchUI::update(const HandPose& hand, uint32_t now_ms, int screen_w, int screen_h) {
    int new_hover = -1;
    if (hand.present) {
        const int px = static_cast<int>(std::clamp(hand.x, 0.0f, 1.0f) * (screen_w - 1));
        const int py = static_cast<int>(std::clamp(hand.y, 0.0f, 1.0f) * (screen_h - 1));
        for (int i = 0; i < 4; ++i) {
            const auto& b = buttons_[i];
            if (px >= b.x && px < b.x + b.w && py >= b.y && py < b.y + b.h) {
                new_hover = i;
                break;
            }
        }
    }

    for (int i = 0; i < 4; ++i) {
        buttons_[i].hovered = (i == new_hover);
    }

    AirTouchEvent evt = AirTouchEvent::None;
    if (new_hover >= 0 && new_hover != hovered_idx_) {
        evt = AirTouchEvent::HoverEnter;
    }
    hovered_idx_ = new_hover;

    if (!hand.present || hand.z < kZReleaseThreshold) {
        pressed_latched_ = false;
        return evt;
    }

    if (new_hover >= 0 && !pressed_latched_ && hand.z >= kZPressThreshold &&
        (now_ms - last_click_ms_ >= kCooldownMs)) {
        pressed_latched_ = true;
        last_click_ms_ = now_ms;
        switch (new_hover) {
            case 0: return AirTouchEvent::ClickStyle;
            case 1: return AirTouchEvent::ClickExplode;
            case 2: return AirTouchEvent::ClickModel;
            case 3: return AirTouchEvent::ClickPalette;
            default: break;
        }
    }
    return evt;
}

}  // namespace interaction
