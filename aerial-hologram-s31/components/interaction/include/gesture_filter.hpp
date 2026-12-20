#pragma once

#include <cstdint>

namespace interaction {

struct ToFFrame {
    uint16_t dist_mm[64] = {};
    uint8_t status[64] = {};
    uint8_t grid_dim = 8;  // 8 (8x8 @ 15 Hz) or 4 (4x4 @ 60 Hz)
};

struct HandPose {
    bool present = false;
    float x = 0.5f;         // normalized [0, 1] left -> right
    float y = 0.5f;         // normalized [0, 1] top -> bottom
    float z = 0.0f;         // normalized [0, 1] depth toward focal click plane (1.0 = closest)
    float raw_z_mm = 300.0f;
};

struct MotionOutput {
    float yaw = 0.45f;
    float pitch = 0.25f;
    float scale = 1.0f;
    float explode = 0.0f;
    HandPose hand{};
};

class GestureFilter {
public:
    static constexpr uint16_t kMinDistMm = 50;
    static constexpr uint16_t kMaxDistMm = 300;

    void reset();

    // Feed a new VL53L5CX frame (or call with nullptr to advance momentum inertia at 60 Hz)
    void update(const ToFFrame* frame, float dt_sec);

    const MotionOutput& output() const { return out_; }

    // Manual overrides (e.g., from EC11 encoder or Web/SimPC UI)
    void setExplodeTarget(float target_0_to_1);
    float explodeTarget() const { return explode_target_; }

private:
    MotionOutput out_{};
    float prev_x_ = 0.5f;
    float prev_y_ = 0.5f;
    bool had_hand_ = false;
    float vel_yaw_ = 0.35f;   // gentle idle spin when untouched
    float vel_pitch_ = 0.0f;
    float scale_target_ = 1.0f;
    float explode_target_ = 0.0f;
};

}  // namespace interaction
