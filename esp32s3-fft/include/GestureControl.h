#ifndef GESTURE_CONTROL_H
#define GESTURE_CONTROL_H

#include "Config.h"
#include "RoomSensors.h"

bool probeAndInitGesture();

// Task I2C dùng chung duy nhất (sở hữu trọn quyền bus Wire IO8/IO9 ở 100kHz)
// Đọc: PAJ7620 (0x73), SHT45 (0x44), SCD40 (0x62), DS3231 (0x68)
void gestureTask(void * pvParameters);

#endif
