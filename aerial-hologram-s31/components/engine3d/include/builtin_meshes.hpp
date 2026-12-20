#pragma once

#include "mesh.hpp"

namespace engine3d {

// 3-group sci-fi core (inner crystal + geodesic shell + dual gimbal rings)
const MeshView& getGeodesicCoreMesh();

// 4-group mechanical planetary gearbox (sun gear + 3 planets + outer ring + end flange)
const MeshView& getPlanetaryGearboxMesh();

}  // namespace engine3d
