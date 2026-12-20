cmake_minimum_required(VERSION 3.16)
project(aerial_hologram_sim LANGUAGES CXX)

set(CMAKE_CXX_STANDARD 17)
set(CMAKE_CXX_STANDARD_REQUIRED ON)

find_package(SDL2 REQUIRED)

add_executable(holo_sim
    main_sdl2.cpp
    ../components/engine3d/src/builtin_meshes.cpp
    ../components/engine3d/src/hud_overlay.cpp
    ../components/engine3d/src/rasterizer.cpp
    ../components/interaction/src/gesture_filter.cpp
    ../components/interaction/src/air_touch_ui.cpp
)

target_include_directories(holo_sim PRIVATE
    ../components/engine3d/include
    ../components/interaction/include
)

target_link_libraries(holo_sim PRIVATE SDL2::SDL2)
