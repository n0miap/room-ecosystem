#include "gesture_filter.hpp"

#include <algorithm>
#include <cmath>

namespace interaction {

void GestureFilter::reset() {
    out_ = MotionOutput{};
    prev_x_ = 0.5f;
    prev_y_ = 0.5f;
    had_hand_ = false;
    vel_yaw_ = 0.35f;
    vel_pitch_ = 0.0f;
    scale_target_ = 1.0f;
    explode_target_ = 0.0f;
}

void GestureFilter::setExplodeTarget(float target_0_to_1) {
    explode_target_ = std::clamp(target_0_to_1, 0.0f, 1.0f);
}

void GestureFilter::update(const ToFFrame* frame, float dt_sec) {
    const float dt = std::clamp(dt_sec, 0.001f, 0.1f);

    if (frame) {
        const int dim = (frame->grid_dim == 4) ? 4 : 8;
        const int count = dim * dim;

        double sum_w = 0.0;
        double sum_x = 0.0;
        double sum_y = 0.0;
        double sum_z = 0.0;
        int valid_cells = 0;

        for (int idx = 0; idx < count; ++idx) {
            const uint8_t st = frame->status[idx];
            const uint16_t d = frame->dist_mm[idx];
            // VL53L5CX datasheet: target_status 5 (valid) or 9 (valid wrapped/merged)
            if ((st != 5 && st != 9) || d < kMinDistMm || d > kMaxDistMm) {
                continue;
            }
            const int gx = idx % dim;
            const int gy = idx / dim;
            const double nx = (static_cast<double>(gx) + 0.5) / dim;
            const double ny = (static_cast<double>(gy) + 0.5) / dim;
            // Inverse-distance weighting emphasizes closest fingertip
            const double inv_d = 1.0 / static_cast<double>(d);
            const double w = inv_d * inv_d;
            sum_w += w;
            sum_x += w * nx;
            sum_y += w * ny;
            sum_z += w * static_cast<double>(d);
            ++valid_cells;
        }

        if (valid_cells >= 1 && sum_w > 0.0) {
            const float rx = static_cast<float>(sum_x / sum_w);
            const float ry = static_cast<float>(sum_y / sum_w);
            const float rz_mm = static_cast<float>(sum_z / sum_w);
            const float rz_norm = std::clamp((static_cast<float>(kMaxDistMm) - rz_mm) /
                                             static_cast<float>(kMaxDistMm - kMinDistMm),
                                             0.0f, 1.0f);

            const float alpha = 0.35f;
            if (!had_hand_) {
                out_.hand.x = rx;
                out_.hand.y = ry;
                out_.hand.z = rz_norm;
                out_.hand.raw_z_mm = rz_mm;
                prev_x_ = rx;
                prev_y_ = ry;
                had_hand_ = true;
            } else {
                out_.hand.x += alpha * (rx - out_.hand.x);
                out_.hand.y += alpha * (ry - out_.hand.y);
                out_.hand.z += alpha * (rz_norm - out_.hand.z);
                out_.hand.raw_z_mm += alpha * (rz_mm - out_.hand.raw_z_mm);

                const float dx = out_.hand.x - prev_x_;
                const float dy = out_.hand.y - prev_y_;
                prev_x_ = out_.hand.x;
                prev_y_ = out_.hand.y;

                // Only apply rotation impulse while hand is above bottom Air-Touch button row
                if (out_.hand.y < 0.80f) {
                    vel_yaw_ = std::clamp(dx * 16.0f / std::max(0.015f, dt), -6.0f, 6.0f);
                    vel_pitch_ = std::clamp(dy * 10.0f / std::max(0.015f, dt), -4.0f, 4.0f);
                    scale_target_ = 0.72f + 0.65f * out_.hand.z;
                }
            }
            out_.hand.present = true;
        } else {
            out_.hand.present = false;
            had_hand_ = false;
        }
    }

    out_.yaw += vel_yaw_ * dt;
    out_.pitch = std::clamp(out_.pitch + vel_pitch_ * dt, -1.25f, 1.25f);

    const float damp = std::exp(-3.8f * dt);
    if (!out_.hand.present) {
        // Return gently to slow showcase spin
        vel_yaw_ = 0.32f + (vel_yaw_ - 0.32f) * damp;
        vel_pitch_ *= damp;
    } else {
        vel_yaw_ *= std::exp(-5.0f * dt);
        vel_pitch_ *= std::exp(-5.0f * dt);
    }

    const float smooth = 1.0f - std::exp(-8.0f * dt);
    out_.scale += smooth * (scale_target_ - out_.scale);
    out_.explode += smooth * (explode_target_ - out_.explode);
}

}  // namespace interaction
