#include "builtin_meshes.hpp"

#include <cmath>
#include <vector>

#include "math3d.hpp"

namespace engine3d {
namespace {

constexpr float kPi = 3.14159265358979323846f;

struct MeshBuilder {
    SubMeshGroup groups[MAX_GROUPS] = {};
    uint8_t group_count = 0;
    Vertex verts[1200] = {};
    uint16_t vert_count = 0;
    Triangle tris[2000] = {};
    uint16_t tri_count = 0;

    uint8_t addGroup(float ex, float ey, float ez, uint16_t accent565) {
        if (group_count >= MAX_GROUPS) return 0;
        const uint8_t id = group_count++;
        groups[id] = {ex, ey, ez, accent565, 0};
        return id;
    }

    uint16_t addVertex(Vec3 p, Vec3 n, uint8_t gid) {
        if (vert_count >= 1200) return 0;
        const uint16_t idx = vert_count++;
        const Vec3 nn = n.normalized();
        verts[idx] = {p.x, p.y, p.z, nn.x, nn.y, nn.z, gid, {0, 0, 0}};
        return idx;
    }

    void addTri(uint16_t a, uint16_t b, uint16_t c, uint8_t gid) {
        if (tri_count >= 2000) return;
        tris[tri_count++] = {a, b, c, gid, 0};
    }

    void addQuad(uint16_t a, uint16_t b, uint16_t c, uint16_t d, uint8_t gid) {
        addTri(a, b, c, gid);
        addTri(a, c, d, gid);
    }

    void addOctahedron(Vec3 center, float radius, uint8_t gid) {
        const Vec3 pts[6] = {
            {0, radius, 0}, {0, -radius, 0},
            {radius, 0, 0}, {-radius, 0, 0},
            {0, 0, radius}, {0, 0, -radius}
        };
        const uint16_t idx[8][3] = {
            {0, 4, 2}, {0, 2, 5}, {0, 5, 3}, {0, 3, 4},
            {1, 2, 4}, {1, 5, 2}, {1, 3, 5}, {1, 4, 3}
        };
        for (int f = 0; f < 8; ++f) {
            const Vec3 p0 = center + pts[idx[f][0]];
            const Vec3 p1 = center + pts[idx[f][1]];
            const Vec3 p2 = center + pts[idx[f][2]];
            const Vec3 n = (p1 - p0).cross(p2 - p0).normalized();
            const uint16_t v0 = addVertex(p0, n, gid);
            const uint16_t v1 = addVertex(p1, n, gid);
            const uint16_t v2 = addVertex(p2, n, gid);
            addTri(v0, v1, v2, gid);
        }
    }

    void addUvSphere(Vec3 center, float radius, int stacks, int slices, uint8_t gid) {
        const uint16_t base = vert_count;
        for (int i = 0; i <= stacks; ++i) {
            const float v = static_cast<float>(i) / stacks;
            const float phi = v * kPi;
            const float sp = std::sin(phi), cp = std::cos(phi);
            for (int j = 0; j <= slices; ++j) {
                const float u = static_cast<float>(j) / slices;
                const float theta = u * 2.0f * kPi;
                const Vec3 n(sp * std::cos(theta), cp, sp * std::sin(theta));
                addVertex(center + n * radius, n, gid);
            }
        }
        const int row = slices + 1;
        for (int i = 0; i < stacks; ++i) {
            for (int j = 0; j < slices; ++j) {
                const uint16_t a = static_cast<uint16_t>(base + i * row + j);
                const uint16_t b = static_cast<uint16_t>(a + 1);
                const uint16_t c = static_cast<uint16_t>(a + row + 1);
                const uint16_t d = static_cast<uint16_t>(a + row);
                if (i != 0) addTri(a, b, c, gid);
                if (i != stacks - 1) addTri(a, c, d, gid);
            }
        }
    }

    // Ring oriented around local Z or tilted by rotation matrix
    void addTorusRing(float major_r, float minor_r, int segs, int tube_segs, const Mat4& rot, Vec3 offset, uint8_t gid) {
        const uint16_t base = vert_count;
        for (int i = 0; i <= segs; ++i) {
            const float u = (static_cast<float>(i) / segs) * 2.0f * kPi;
            const float cu = std::cos(u), su = std::sin(u);
            for (int j = 0; j <= tube_segs; ++j) {
                const float v = (static_cast<float>(j) / tube_segs) * 2.0f * kPi;
                const float cv = std::cos(v), sv = std::sin(v);
                const float r = major_r + minor_r * cv;
                const Vec3 lp(r * cu, r * su, minor_r * sv);
                const Vec3 ln(cv * cu, cv * su, sv);
                const Vec4 tp = rot.transformPoint4(lp);
                const Vec3 tn = rot.transformDir(ln);
                addVertex(Vec3(tp.x, tp.y, tp.z) + offset, tn, gid);
            }
        }
        const int row = tube_segs + 1;
        for (int i = 0; i < segs; ++i) {
            for (int j = 0; j < tube_segs; ++j) {
                const uint16_t a = static_cast<uint16_t>(base + i * row + j);
                const uint16_t b = static_cast<uint16_t>(a + 1);
                const uint16_t c = static_cast<uint16_t>(a + row + 1);
                const uint16_t d = static_cast<uint16_t>(a + row);
                addQuad(a, b, c, d, gid);
            }
        }
    }

    void addGear(Vec3 center, float r_inner, float r_outer, float half_thick, int teeth, uint8_t gid) {
        const int segs = teeth * 2;
        for (int i = 0; i < segs; ++i) {
            const float a0 = (static_cast<float>(i) / segs) * 2.0f * kPi;
            const float a1 = (static_cast<float>(i + 1) / segs) * 2.0f * kPi;
            const float r0 = (i % 2 == 0) ? r_outer : r_inner;
            const float r1 = (i % 2 == 0) ? r_outer : r_inner;
            const float r_next = ((i + 1) % 2 == 0) ? r_outer : r_inner;

            const Vec3 p0_f(center.x + r0 * std::cos(a0), center.y + r0 * std::sin(a0), center.z + half_thick);
            const Vec3 p1_f(center.x + r1 * std::cos(a1), center.y + r1 * std::sin(a1), center.z + half_thick);
            const Vec3 p0_b(p0_f.x, p0_f.y, center.z - half_thick);
            const Vec3 p1_b(p1_f.x, p1_f.y, center.z - half_thick);
            const Vec3 cf(center.x, center.y, center.z + half_thick);
            const Vec3 cb(center.x, center.y, center.z - half_thick);

            // Front cap
            const uint16_t vcf = addVertex(cf, {0, 0, 1}, gid);
            const uint16_t vf0 = addVertex(p0_f, {0, 0, 1}, gid);
            const uint16_t vf1 = addVertex(p1_f, {0, 0, 1}, gid);
            addTri(vcf, vf0, vf1, gid);

            // Back cap
            const uint16_t vcb = addVertex(cb, {0, 0, -1}, gid);
            const uint16_t vb0 = addVertex(p0_b, {0, 0, -1}, gid);
            const uint16_t vb1 = addVertex(p1_b, {0, 0, -1}, gid);
            addTri(vcb, vb1, vb0, gid);

            // Outer flank
            const Vec3 n_out(std::cos((a0 + a1) * 0.5f), std::sin((a0 + a1) * 0.5f), 0.0f);
            const uint16_t s0 = addVertex(p0_f, n_out, gid);
            const uint16_t s1 = addVertex(p1_f, n_out, gid);
            const uint16_t s2 = addVertex(p1_b, n_out, gid);
            const uint16_t s3 = addVertex(p0_b, n_out, gid);
            addQuad(s0, s3, s2, s1, gid);

            // Tooth step radial wall
            if (std::fabs(r_next - r1) > 1e-4f) {
                const Vec3 pn_f(center.x + r_next * std::cos(a1), center.y + r_next * std::sin(a1), center.z + half_thick);
                const Vec3 pn_b(pn_f.x, pn_f.y, center.z - half_thick);
                const Vec3 tang(-std::sin(a1), std::cos(a1), 0.0f);
                const uint16_t w0 = addVertex(p1_f, tang, gid);
                const uint16_t w1 = addVertex(pn_f, tang, gid);
                const uint16_t w2 = addVertex(pn_b, tang, gid);
                const uint16_t w3 = addVertex(p1_b, tang, gid);
                addQuad(w0, w3, w2, w1, gid);
            }
        }
    }

    void addRingFlange(Vec3 center, float r_in, float r_out, float half_thick, int segs, uint8_t gid) {
        for (int i = 0; i < segs; ++i) {
            const float a0 = (static_cast<float>(i) / segs) * 2.0f * kPi;
            const float a1 = (static_cast<float>(i + 1) / segs) * 2.0f * kPi;
            const float c0 = std::cos(a0), s0 = std::sin(a0);
            const float c1 = std::cos(a1), s1 = std::sin(a1);

            const Vec3 i0f(center.x + r_in * c0, center.y + r_in * s0, center.z + half_thick);
            const Vec3 i1f(center.x + r_in * c1, center.y + r_in * s1, center.z + half_thick);
            const Vec3 o0f(center.x + r_out * c0, center.y + r_out * s0, center.z + half_thick);
            const Vec3 o1f(center.x + r_out * c1, center.y + r_out * s1, center.z + half_thick);

            const Vec3 i0b(i0f.x, i0f.y, center.z - half_thick);
            const Vec3 i1b(i1f.x, i1f.y, center.z - half_thick);
            const Vec3 o0b(o0f.x, o0f.y, center.z - half_thick);
            const Vec3 o1b(o1f.x, o1f.y, center.z - half_thick);

            // Front & back annulus
            addQuad(addVertex(i0f, {0, 0, 1}, gid), addVertex(o0f, {0, 0, 1}, gid),
                    addVertex(o1f, {0, 0, 1}, gid), addVertex(i1f, {0, 0, 1}, gid), gid);
            addQuad(addVertex(i1b, {0, 0, -1}, gid), addVertex(o1b, {0, 0, -1}, gid),
                    addVertex(o0b, {0, 0, -1}, gid), addVertex(i0b, {0, 0, -1}, gid), gid);

            // Outer & inner walls
            const Vec3 no((c0 + c1) * 0.5f, (s0 + s1) * 0.5f, 0.0f);
            addQuad(addVertex(o0f, no, gid), addVertex(o0b, no, gid),
                    addVertex(o1b, no, gid), addVertex(o1f, no, gid), gid);
            const Vec3 ni(-no.x, -no.y, 0.0f);
            addQuad(addVertex(i1f, ni, gid), addVertex(i1b, ni, gid),
                    addVertex(i0b, ni, gid), addVertex(i0f, ni, gid), gid);
        }
    }
};

struct BuiltinStorage {
    MeshBuilder core_builder;
    MeshView core_view{};
    MeshBuilder gear_builder;
    MeshView gear_view{};
    bool initialized = false;
};

BuiltinStorage& storage() {
    static BuiltinStorage s;
    if (s.initialized) return s;

    // 1) Geodesic Core: 3 groups
    {
        auto& b = s.core_builder;
        const uint8_t g_core = b.addGroup(0.0f, 0.0f, -0.55f, rgb565(255, 220, 80));
        const uint8_t g_shell = b.addGroup(0.0f, 0.35f, 0.35f, rgb565(0, 230, 255));
        const uint8_t g_ring1 = b.addGroup(-0.65f, 0.0f, 0.0f, rgb565(120, 240, 255));
        const uint8_t g_ring2 = b.addGroup(0.65f, 0.0f, 0.0f, rgb565(120, 240, 255));

        b.addOctahedron({0, 0, 0}, 0.34f, g_core);
        b.addUvSphere({0, 0, 0}, 0.56f, 8, 12, g_shell);
        b.addTorusRing(0.82f, 0.045f, 20, 6, Mat4::rotationX(0.45f), {0, 0, 0}, g_ring1);
        b.addTorusRing(0.96f, 0.038f, 20, 6, Mat4::rotationY(0.95f).mul(Mat4::rotationX(-0.5f)), {0, 0, 0}, g_ring2);

        s.core_view = {"GEODESIC CORE", b.groups, b.group_count, b.verts, b.vert_count, b.tris, b.tri_count};
    }

    // 2) Planetary Gearbox: 4 groups (Sun, 3 Planets, Outer Ring, Front Carrier Flange)
    {
        auto& b = s.gear_builder;
        const uint8_t g_sun = b.addGroup(0.0f, 0.0f, -0.75f, rgb565(255, 195, 50));
        const uint8_t g_planets = b.addGroup(0.0f, 0.0f, 0.0f, rgb565(65, 225, 255));
        const uint8_t g_ring = b.addGroup(0.0f, 0.0f, 0.45f, rgb565(40, 165, 255));
        const uint8_t g_flange = b.addGroup(0.0f, 0.0f, 0.95f, rgb565(175, 245, 255));

        b.addGear({0.0f, 0.0f, 0.0f}, 0.21f, 0.28f, 0.14f, 8, g_sun);
        for (int p = 0; p < 3; ++p) {
            const float ang = static_cast<float>(p) * (2.0f * kPi / 3.0f);
            const Vec3 pos(0.50f * std::cos(ang), 0.50f * std::sin(ang), 0.0f);
            b.addGear(pos, 0.15f, 0.20f, 0.12f, 6, g_planets);
        }
        b.addRingFlange({0.0f, 0.0f, 0.0f}, 0.76f, 0.94f, 0.14f, 20, g_ring);
        b.addRingFlange({0.0f, 0.0f, 0.22f}, 0.20f, 0.62f, 0.05f, 16, g_flange);

        s.gear_view = {"PLANET GEARBOX", b.groups, b.group_count, b.verts, b.vert_count, b.tris, b.tri_count};
    }

    s.initialized = true;
    return s;
}

}  // namespace

const MeshView& getGeodesicCoreMesh() {
    return storage().core_view;
}

const MeshView& getPlanetaryGearboxMesh() {
    return storage().gear_view;
}

}  // namespace engine3d
