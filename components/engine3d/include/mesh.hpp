#pragma once

#include <cstddef>
#include <cstdint>

namespace engine3d {

inline constexpr uint32_t H3D_MAGIC = 0x31443348u;  // "H3D1" little-endian
inline constexpr uint16_t H3D_VERSION = 1;
inline constexpr size_t MAX_GROUPS = 16;
inline constexpr size_t MAX_VERTS = 4096;
inline constexpr size_t MAX_TRIS = 6144;

struct SubMeshGroup {
    float ex = 0.0f;
    float ey = 0.0f;
    float ez = 0.0f;
    uint16_t accent565 = 0x07FF;
    uint16_t reserved = 0;
};

struct Vertex {
    float x = 0.0f;
    float y = 0.0f;
    float z = 0.0f;
    float nx = 0.0f;
    float ny = 0.0f;
    float nz = 1.0f;
    uint8_t group_id = 0;
    uint8_t pad[3] = {0, 0, 0};
};

struct Triangle {
    uint16_t i0 = 0;
    uint16_t i1 = 0;
    uint16_t i2 = 0;
    uint8_t group_id = 0;
    uint8_t pad = 0;
};

#pragma pack(push, 1)
struct H3dHeader {
    uint32_t magic;
    uint16_t version;
    uint16_t vert_count;
    uint16_t tri_count;
    uint8_t group_count;
    uint8_t flags;
    uint32_t payload_crc32;
};
#pragma pack(pop)

static_assert(sizeof(H3dHeader) == 16, "H3dHeader must be 16 bytes");
static_assert(sizeof(SubMeshGroup) == 16, "SubMeshGroup must be 16 bytes");
static_assert(sizeof(Vertex) == 28, "Vertex must be 28 bytes");
static_assert(sizeof(Triangle) == 8, "Triangle must be 8 bytes");

struct MeshView {
    const char* name = "Unnamed";
    const SubMeshGroup* groups = nullptr;
    uint8_t group_count = 0;
    const Vertex* vertices = nullptr;
    uint16_t vert_count = 0;
    const Triangle* triangles = nullptr;
    uint16_t tri_count = 0;
};

inline uint32_t crc32_ieee(const uint8_t* data, size_t len) {
    uint32_t crc = 0xFFFFFFFFu;
    for (size_t i = 0; i < len; ++i) {
        crc ^= data[i];
        for (int b = 0; b < 8; ++b) {
            const uint32_t mask = static_cast<uint32_t>(-static_cast<int32_t>(crc & 1u));
            crc = (crc >> 1) ^ (0xEDB88320u & mask);
        }
    }
    return ~crc;
}

inline bool parseH3dBuffer(const uint8_t* buf, size_t len, MeshView& out, const char* label = "Custom .h3d") {
    if (!buf || len < sizeof(H3dHeader)) return false;
    const auto* hdr = reinterpret_cast<const H3dHeader*>(buf);
    if (hdr->magic != H3D_MAGIC || hdr->version != H3D_VERSION) return false;
    if (hdr->group_count == 0 || hdr->group_count > MAX_GROUPS) return false;
    if (hdr->vert_count == 0 || hdr->vert_count > MAX_VERTS) return false;
    if (hdr->tri_count == 0 || hdr->tri_count > MAX_TRIS) return false;

    const size_t groups_bytes = static_cast<size_t>(hdr->group_count) * sizeof(SubMeshGroup);
    const size_t verts_bytes = static_cast<size_t>(hdr->vert_count) * sizeof(Vertex);
    const size_t tris_bytes = static_cast<size_t>(hdr->tri_count) * sizeof(Triangle);
    const size_t payload_bytes = groups_bytes + verts_bytes + tris_bytes;
    if (len < sizeof(H3dHeader) + payload_bytes) return false;

    const uint8_t* payload = buf + sizeof(H3dHeader);
    if (crc32_ieee(payload, payload_bytes) != hdr->payload_crc32) return false;

    const auto* groups = reinterpret_cast<const SubMeshGroup*>(payload);
    const auto* verts = reinterpret_cast<const Vertex*>(payload + groups_bytes);
    const auto* tris = reinterpret_cast<const Triangle*>(payload + groups_bytes + verts_bytes);

    for (uint16_t t = 0; t < hdr->tri_count; ++t) {
        if (tris[t].i0 >= hdr->vert_count || tris[t].i1 >= hdr->vert_count || tris[t].i2 >= hdr->vert_count) {
            return false;
        }
        if (tris[t].group_id >= hdr->group_count) {
            return false;
        }
    }

    out.name = label;
    out.groups = groups;
    out.group_count = hdr->group_count;
    out.vertices = verts;
    out.vert_count = hdr->vert_count;
    out.triangles = tris;
    out.tri_count = hdr->tri_count;
    return true;
}

}  // namespace engine3d
