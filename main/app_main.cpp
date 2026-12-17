#include <cstdint>
#include <memory>

#include "esp_heap_caps.h"
#include "esp_log.h"
#include "esp_timer.h"
#include "freertos/FreeRTOS.h"
#include "freertos/task.h"

#include "air_touch_ui.hpp"
#include "board_pins.hpp"
#include "builtin_meshes.hpp"
#include "gesture_filter.hpp"
#include "hud_overlay.hpp"
#include "rasterizer.hpp"

namespace {
constexpr const char* TAG = "holo_s31";
}  // namespace

extern "C" void app_main(void) {
    ESP_LOGI(TAG, "Aerial 3D Hologram Workstation (ESP32-S31) Phase 0 Bring-Up");
    ESP_LOGI(TAG, "Display iface=%d, Optical flip=(X:%d, Y:%d), LCD_CS=%d, TOF_SCL=%d",
             HOLO_DISPLAY_IFACE, HOLO_OPTICAL_FLIP_X, HOLO_OPTICAL_FLIP_Y,
             board_pins::LCD_CS, board_pins::TOF_I2C_SCL);

    constexpr size_t kStripBytes = engine3d::SCREEN_W * engine3d::STRIP_H * sizeof(uint16_t);
    auto* color_strip_a = static_cast<uint16_t*>(heap_caps_malloc(kStripBytes, MALLOC_CAP_INTERNAL | MALLOC_CAP_8BIT));
    auto* color_strip_b = static_cast<uint16_t*>(heap_caps_malloc(kStripBytes, MALLOC_CAP_INTERNAL | MALLOC_CAP_8BIT));
    auto* z_strip = static_cast<uint16_t*>(heap_caps_malloc(kStripBytes, MALLOC_CAP_INTERNAL | MALLOC_CAP_8BIT));

    std::unique_ptr<engine3d::TiledRasterizer> rasterizer(new (std::nothrow) engine3d::TiledRasterizer());
    if (!color_strip_a || !color_strip_b || !z_strip || !rasterizer) {
        ESP_LOGE(TAG, "Failed to allocate internal SRAM strip/rasterizer buffers!");
        return;
    }

    interaction::GestureFilter gesture;
    interaction::AirTouchUI air_ui;

    // Synthetic ToF click probe over the EXPLODE button
    interaction::ToFFrame tof{};
    for (int r = 0; r < 8; ++r) {
        for (int c = 0; c < 8; ++c) {
            const int idx = r * 8 + c;
            tof.dist_mm[idx] = (r == 7 && (c == 2 || c == 3)) ? 110 : 450;
            tof.status[idx] = (r == 7 && (c == 2 || c == 3)) ? 5 : 0;
        }
    }
    gesture.update(&tof, 0.016f);
    const auto evt = air_ui.update(gesture.output().hand, 500);
    if (evt == interaction::AirTouchEvent::ClickExplode) {
        gesture.setExplodeTarget(0.75f);
        air_ui.setExplodeActive(true);
    }
    gesture.update(nullptr, 0.050f);

    const engine3d::MeshView* meshes[2] = {
        &engine3d::getGeodesicCoreMesh(),
        &engine3d::getPlanetaryGearboxMesh(),
    };

    const engine3d::RenderStyle styles[4] = {
        engine3d::RenderStyle::WireframeXRay,
        engine3d::RenderStyle::FlatRim,
        engine3d::RenderStyle::GouraudRim,
        engine3d::RenderStyle::PointCloud,
    };

    for (int m = 0; m < 2; ++m) {
        for (int s = 0; s < 4; ++s) {
            engine3d::RenderConfig cfg;
            cfg.style = styles[s];
            cfg.palette = static_cast<engine3d::HoloPalette>(s);
            cfg.yaw = 0.7f;
            cfg.pitch = 0.35f;
            cfg.scale = gesture.output().scale;
            cfg.explode = gesture.output().explode;
            cfg.flip_x = (HOLO_OPTICAL_FLIP_X != 0);
            cfg.flip_y = (HOLO_OPTICAL_FLIP_Y != 0);
            cfg.show_hud = true;

            const int64_t t0 = esp_timer_get_time();
            rasterizer->prepareFrame(*meshes[m], cfg);

            engine3d::HudState hud;
            const auto pal = engine3d::getPaletteColors(cfg.palette);
            hud.model_name = meshes[m]->name;
            hud.style_name = engine3d::renderStyleName(cfg.style);
            hud.tri_count = rasterizer->visibleTriCount();
            hud.explode = cfg.explode;
            hud.hand_present = gesture.output().hand.present;
            hud.cursor_x = gesture.output().hand.x;
            hud.cursor_y = gesture.output().hand.y;
            hud.cursor_z = gesture.output().hand.z;
            hud.primary565 = pal.hud565;
            hud.accent565 = pal.rim565;
            for (int b = 0; b < 4; ++b) {
                const auto& src = air_ui.button(b);
                hud.buttons[b] = {src.x, src.y, src.w, src.h, src.label, src.hovered, src.active};
            }

            uint32_t non_black_total = 0;
            for (int st = 0; st < engine3d::STRIP_COUNT; ++st) {
                uint16_t* dst = (st & 1) ? color_strip_b : color_strip_a;
                non_black_total += rasterizer->renderStrip(st, dst, z_strip, cfg, hud);
            }
            const int64_t dt_us = esp_timer_get_time() - t0;
            ESP_LOGI(TAG, "SelfTest [%s | %s]: tris=%u lit_px=%lu frame_us=%lld",
                     meshes[m]->name, engine3d::renderStyleName(cfg.style),
                     rasterizer->visibleTriCount(),
                     static_cast<unsigned long>(non_black_total),
                     static_cast<long long>(dt_us));
        }
    }

    ESP_LOGI(TAG, "Free internal heap after allocations: %u bytes",
             static_cast<unsigned>(heap_caps_get_free_size(MALLOC_CAP_INTERNAL)));

    while (true) {
        vTaskDelay(pdMS_TO_TICKS(1000));
    }
}
