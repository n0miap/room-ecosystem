#include <SDL2/SDL.h>

#include <algorithm>
#include <array>
#include <cstdint>
#include <fstream>
#include <vector>

#include "air_touch_ui.hpp"
#include "builtin_meshes.hpp"
#include "gesture_filter.hpp"
#include "hud_overlay.hpp"
#include "math3d.hpp"
#include "mesh.hpp"
#include "rasterizer.hpp"

int main(int argc, char** argv) {
    if (SDL_Init(SDL_INIT_VIDEO) != 0) return 1;

    SDL_Window* win = SDL_CreateWindow(
        "Aerial 3D Hologram Workstation - C++17 SDL2 Sim (480x272 @ 2x)",
        SDL_WINDOWPOS_CENTERED, SDL_WINDOWPOS_CENTERED,
        engine3d::SCREEN_W * 2, engine3d::SCREEN_H * 2, SDL_WINDOW_SHOWN);
    SDL_Renderer* ren = SDL_CreateRenderer(win, -1, SDL_RENDERER_ACCELERATED | SDL_RENDERER_PRESENTVSYNC);
    SDL_Texture* tex = SDL_CreateTexture(
        ren, SDL_PIXELFORMAT_RGB565, SDL_TEXTUREACCESS_STREAMING,
        engine3d::SCREEN_W, engine3d::SCREEN_H);

    std::vector<uint8_t> custom_blob;
    engine3d::MeshView custom_mesh{};
    bool has_custom = false;
    if (argc >= 2) {
        std::ifstream ifs(argv[1], std::ios::binary);
        if (ifs) {
            custom_blob.assign(std::istreambuf_iterator<char>(ifs), {});
            has_custom = engine3d::parseH3dBuffer(custom_blob.data(), custom_blob.size(), custom_mesh, "CUSTOM .H3D");
        }
    }

    engine3d::TiledRasterizer rasterizer;
    interaction::GestureFilter gesture;
    interaction::AirTouchUI air_ui;

    std::array<uint16_t, engine3d::SCREEN_W * engine3d::STRIP_H> color_strip{};
    std::array<uint16_t, engine3d::SCREEN_W * engine3d::STRIP_H> z_strip{};
    std::array<uint16_t, engine3d::SCREEN_W * engine3d::SCREEN_H> full_rgb565{};

    int style_idx = 1;
    int pal_idx = 0;
    int model_idx = has_custom ? 2 : 0;
    bool flip_x = false;
    bool explode_on = false;
    bool hand_active = false;
    float sim_x = 0.5f, sim_y = 0.5f, sim_z_mm = 190.0f;
    uint32_t last_ticks = SDL_GetTicks();
    bool running = true;

    while (running) {
        SDL_Event ev;
        while (SDL_PollEvent(&ev)) {
            if (ev.type == SDL_QUIT) running = false;
            if (ev.type == SDL_KEYDOWN) {
                switch (ev.key.keysym.sym) {
                    case SDLK_1: style_idx = 0; break;
                    case SDLK_2: style_idx = 1; break;
                    case SDLK_3: style_idx = 2; break;
                    case SDLK_4: style_idx = 3; break;
                    case SDLK_e: explode_on = !explode_on; gesture.setExplodeTarget(explode_on ? 0.85f : 0.0f); air_ui.setExplodeActive(explode_on); break;
                    case SDLK_m: model_idx = (model_idx + 1) % (has_custom ? 3 : 2); break;
                    case SDLK_c: pal_idx = (pal_idx + 1) % 4; break;
                    case SDLK_f: flip_x = !flip_x; break;
                    case SDLK_SPACE: sim_z_mm = 90.0f; hand_active = true; break;
                    default: break;
                }
            } else if (ev.type == SDL_KEYUP && ev.key.keysym.sym == SDLK_SPACE) {
                sim_z_mm = 190.0f;
            } else if (ev.type == SDL_MOUSEMOTION) {
                sim_x = static_cast<float>(ev.motion.x) / (engine3d::SCREEN_W * 2);
                sim_y = static_cast<float>(ev.motion.y) / (engine3d::SCREEN_H * 2);
                hand_active = true;
            } else if (ev.type == SDL_MOUSEBUTTONDOWN) {
                sim_z_mm = 90.0f;
                hand_active = true;
            } else if (ev.type == SDL_MOUSEBUTTONUP) {
                sim_z_mm = 190.0f;
            } else if (ev.type == SDL_MOUSEWHEEL) {
                sim_z_mm = std::clamp(sim_z_mm - ev.wheel.y * 15.0f, 60.0f, 290.0f);
            }
        }

        const uint32_t now = SDL_GetTicks();
        const float dt = std::max(0.001f, (now - last_ticks) / 1000.0f);
        last_ticks = now;

        interaction::ToFFrame tof{};
        if (hand_active) {
            const int gx = std::clamp(static_cast<int>(sim_x * 8.0f), 0, 7);
            const int gy = std::clamp(static_cast<int>(sim_y * 8.0f), 0, 7);
            for (int r = 0; r < 8; ++r) {
                for (int c = 0; c < 8; ++c) {
                    if (std::abs(r - gy) <= 1 && std::abs(c - gx) <= 1) {
                        const int idx = r * 8 + c;
                        tof.dist_mm[idx] = static_cast<uint16_t>(sim_z_mm);
                        tof.status[idx] = 5;
                    }
                }
            }
        }
        gesture.update(&tof, dt);

        const auto ae = air_ui.update(gesture.output().hand, now);
        if (ae == interaction::AirTouchEvent::ClickStyle) style_idx = (style_idx + 1) % 4;
        if (ae == interaction::AirTouchEvent::ClickExplode) {
            explode_on = !explode_on;
            gesture.setExplodeTarget(explode_on ? 0.85f : 0.0f);
            air_ui.setExplodeActive(explode_on);
        }
        if (ae == interaction::AirTouchEvent::ClickModel) model_idx = (model_idx + 1) % (has_custom ? 3 : 2);
        if (ae == interaction::AirTouchEvent::ClickPalette) pal_idx = (pal_idx + 1) % 4;

        const engine3d::MeshView& mesh =
            (model_idx == 2 && has_custom) ? custom_mesh
            : (model_idx == 1 ? engine3d::getPlanetaryGearboxMesh() : engine3d::getGeodesicCoreMesh());

        engine3d::RenderConfig cfg;
        cfg.style = static_cast<engine3d::RenderStyle>(style_idx);
        cfg.palette = static_cast<engine3d::HoloPalette>(pal_idx);
        cfg.yaw = gesture.output().yaw;
        cfg.pitch = gesture.output().pitch;
        cfg.scale = gesture.output().scale;
        cfg.explode = gesture.output().explode;
        cfg.flip_x = flip_x;

        rasterizer.prepareFrame(mesh, cfg);

        engine3d::HudState hud;
        const auto pal = engine3d::getPaletteColors(cfg.palette);
        hud.model_name = mesh.name;
        hud.style_name = engine3d::renderStyleName(cfg.style);
        hud.fps_x10 = static_cast<uint16_t>(std::min(999.0f, 10.0f / dt));
        hud.tri_count = rasterizer.visibleTriCount();
        hud.explode = cfg.explode;
        hud.hand_present = gesture.output().hand.present;
        hud.cursor_x = gesture.output().hand.x;
        hud.cursor_y = gesture.output().hand.y;
        hud.cursor_z = gesture.output().hand.z;
        hud.primary565 = pal.hud565;
        hud.accent565 = pal.rim565;
        for (int b = 0; b < 4; ++b) {
            const auto& sb = air_ui.button(b);
            hud.buttons[b] = {sb.x, sb.y, sb.w, sb.h, sb.label, sb.hovered, sb.active};
        }

        for (int st = 0; st < engine3d::STRIP_COUNT; ++st) {
            rasterizer.renderStrip(st, color_strip.data(), z_strip.data(), cfg, hud);
            std::copy(color_strip.begin(), color_strip.end(),
                      full_rgb565.begin() + st * engine3d::SCREEN_W * engine3d::STRIP_H);
        }

        SDL_UpdateTexture(tex, nullptr, full_rgb565.data(), engine3d::SCREEN_W * sizeof(uint16_t));
        SDL_RenderClear(ren);
        SDL_RenderCopy(ren, tex, nullptr, nullptr);
        SDL_RenderPresent(ren);
    }

    SDL_DestroyTexture(tex);
    SDL_DestroyRenderer(ren);
    SDL_DestroyWindow(win);
    SDL_Quit();
    return 0;
}
