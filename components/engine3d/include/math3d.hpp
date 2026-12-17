#pragma once

#include <algorithm>
#include <cmath>
#include <cstdint>

namespace engine3d {

struct Vec2 {
    float x = 0.0f;
    float y = 0.0f;
};

struct Vec3 {
    float x = 0.0f;
    float y = 0.0f;
    float z = 0.0f;

    constexpr Vec3() = default;
    constexpr Vec3(float x_, float y_, float z_) : x(x_), y(y_), z(z_) {}

    constexpr Vec3 operator+(const Vec3& r) const { return {x + r.x, y + r.y, z + r.z}; }
    constexpr Vec3 operator-(const Vec3& r) const { return {x - r.x, y - r.y, z - r.z}; }
    constexpr Vec3 operator*(float s) const { return {x * s, y * s, z * s}; }

    constexpr float dot(const Vec3& r) const { return x * r.x + y * r.y + z * r.z; }
    constexpr Vec3 cross(const Vec3& r) const {
        return {y * r.z - z * r.y, z * r.x - x * r.z, x * r.y - y * r.x};
    }
    float length() const { return std::sqrt(dot(*this)); }
    Vec3 normalized() const {
        const float len = length();
        if (len < 1e-6f) return {0.0f, 0.0f, 1.0f};
        const float inv = 1.0f / len;
        return {x * inv, y * inv, z * inv};
    }
};

struct Vec4 {
    float x = 0.0f;
    float y = 0.0f;
    float z = 0.0f;
    float w = 1.0f;
};

struct Mat4 {
    // Row-major 4x4 matrix
    float m[16] = {
        1, 0, 0, 0,
        0, 1, 0, 0,
        0, 0, 1, 0,
        0, 0, 0, 1
    };

    static Mat4 identity() { return Mat4{}; }

    static Mat4 translation(float tx, float ty, float tz) {
        Mat4 r;
        r.m[3] = tx;
        r.m[7] = ty;
        r.m[11] = tz;
        return r;
    }

    static Mat4 scale(float sx, float sy, float sz) {
        Mat4 r;
        r.m[0] = sx;
        r.m[5] = sy;
        r.m[10] = sz;
        return r;
    }

    static Mat4 rotationX(float rad) {
        Mat4 r;
        const float c = std::cos(rad), s = std::sin(rad);
        r.m[5] = c;  r.m[6] = -s;
        r.m[9] = s;  r.m[10] = c;
        return r;
    }

    static Mat4 rotationY(float rad) {
        Mat4 r;
        const float c = std::cos(rad), s = std::sin(rad);
        r.m[0] = c;  r.m[2] = s;
        r.m[8] = -s; r.m[10] = c;
        return r;
    }

    static Mat4 rotationZ(float rad) {
        Mat4 r;
        const float c = std::cos(rad), s = std::sin(rad);
        r.m[0] = c; r.m[1] = -s;
        r.m[4] = s; r.m[5] = c;
        return r;
    }

    static Mat4 perspective(float fov_y_rad, float aspect, float zn, float zf) {
        Mat4 r{};
        for (int i = 0; i < 16; ++i) r.m[i] = 0.0f;
        const float f = 1.0f / std::tan(fov_y_rad * 0.5f);
        r.m[0] = f / aspect;
        r.m[5] = f;
        r.m[10] = zf / (zf - zn);
        r.m[11] = -(zf * zn) / (zf - zn);
        r.m[14] = 1.0f;
        return r;
    }

    Mat4 mul(const Mat4& b) const {
        Mat4 out{};
        for (int r = 0; r < 4; ++r) {
            const float* row = &m[r * 4];
            for (int c = 0; c < 4; ++c) {
                out.m[r * 4 + c] =
                    row[0] * b.m[0 * 4 + c] +
                    row[1] * b.m[1 * 4 + c] +
                    row[2] * b.m[2 * 4 + c] +
                    row[3] * b.m[3 * 4 + c];
            }
        }
        return out;
    }

    Vec4 transformPoint4(const Vec3& v) const {
        return {
            m[0] * v.x + m[1] * v.y + m[2] * v.z + m[3],
            m[4] * v.x + m[5] * v.y + m[6] * v.z + m[7],
            m[8] * v.x + m[9] * v.y + m[10] * v.z + m[11],
            m[12] * v.x + m[13] * v.y + m[14] * v.z + m[15]
        };
    }

    Vec3 transformDir(const Vec3& v) const {
        return {
            m[0] * v.x + m[1] * v.y + m[2] * v.z,
            m[4] * v.x + m[5] * v.y + m[6] * v.z,
            m[8] * v.x + m[9] * v.y + m[10] * v.z
        };
    }
};

constexpr uint16_t rgb565(uint8_t r, uint8_t g, uint8_t b) {
    return static_cast<uint16_t>(((r & 0xF8) << 8) | ((g & 0xFC) << 3) | (b >> 3));
}

inline uint16_t rgb565Scale(uint16_t c, float factor) {
    const float k = std::clamp(factor, 0.0f, 1.5f);
    const uint32_t r = static_cast<uint32_t>(std::min(31.0f, ((c >> 11) & 0x1F) * k));
    const uint32_t g = static_cast<uint32_t>(std::min(63.0f, ((c >> 5) & 0x3F) * k));
    const uint32_t b = static_cast<uint32_t>(std::min(31.0f, (c & 0x1F) * k));
    return static_cast<uint16_t>((r << 11) | (g << 5) | b);
}

inline uint16_t rgb565AddSat(uint16_t a, uint16_t b) {
    const uint32_t r = std::min<uint32_t>(31, ((a >> 11) & 0x1F) + ((b >> 11) & 0x1F));
    const uint32_t g = std::min<uint32_t>(63, ((a >> 5) & 0x3F) + ((b >> 5) & 0x3F));
    const uint32_t bl = std::min<uint32_t>(31, (a & 0x1F) + (b & 0x1F));
    return static_cast<uint16_t>((r << 11) | (g << 5) | bl);
}

inline uint16_t rgb565Lerp(uint16_t a, uint16_t b, float t) {
    const float u = std::clamp(t, 0.0f, 1.0f);
    const float iu = 1.0f - u;
    const uint32_t r = static_cast<uint32_t>(((a >> 11) & 0x1F) * iu + ((b >> 11) & 0x1F) * u);
    const uint32_t g = static_cast<uint32_t>(((a >> 5) & 0x3F) * iu + ((b >> 5) & 0x3F) * u);
    const uint32_t bl = static_cast<uint32_t>((a & 0x1F) * iu + (b & 0x1F) * u);
    return static_cast<uint16_t>((r << 11) | (g << 5) | bl);
}

inline void rgb565ToRgb888(uint16_t c, uint8_t& r, uint8_t& g, uint8_t& b) {
    const uint8_t r5 = (c >> 11) & 0x1F;
    const uint8_t g6 = (c >> 5) & 0x3F;
    const uint8_t b5 = c & 0x1F;
    r = static_cast<uint8_t>((r5 << 3) | (r5 >> 2));
    g = static_cast<uint8_t>((g6 << 2) | (g6 >> 4));
    b = static_cast<uint8_t>((b5 << 3) | (b5 >> 2));
}

}  // namespace engine3d
