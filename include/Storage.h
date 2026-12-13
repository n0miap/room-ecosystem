#ifndef STORAGE_H
#define STORAGE_H

#include <vector>
#include <FS.h>
#include <SD_MMC.h>
#include <AnimatedGIF.h>
#include "Config.h"
#include "DisplayDriver.h"

// =============================================================================
// --- 1. BIẾN QUẢN LÝ DANH SÁCH GIF & TRÌNH PHÁT ANIMATEDGIF ---
// =============================================================================
extern AnimatedGIF gif;
inline File gifFile;
inline std::vector<String> gifFileList;
inline int currentGifIndex = -1;
inline bool gifIsPlaying = false;
inline bool gifPinned = false;       // true = Khóa cố định 1 GIF không tự chuyển
inline bool gifShowHud = true;       // true = Hiện thanh Giờ & Nhiệt độ nhỏ trên góc GIF
inline unsigned long gifStartTimeMs = 0;
inline unsigned long nextGifFrameDueMs = 0;
inline int gifOffsetX = 0;
inline int gifOffsetY = 0;
inline unsigned long lastHudDrawMs = 0;
inline unsigned long lastSleepLogMs = 0;
inline bool fallbackStarfieldNeedClear = true;

// =============================================================================
// --- 2. CALLBACKS ĐỌC FILE & VẼ SCANLINE CHO THƯ VIỆN ANIMATEDGIF ---
// =============================================================================
void* GIFOpenFile(const char* fname, int32_t* pSize);

void GIFCloseFile(void* pHandle);

int32_t GIFReadFile(GIFFILE* pFile, uint8_t* pBuf, int32_t iLen);

int32_t GIFSeekFile(GIFFILE* pFile, int32_t iPosition);

// Vẽ từng dòng quét (scanline) của GIF trực tiếp lên màn hình ILI9341V
void GIFDraw(GIFDRAW* pDraw);

// =============================================================================
// --- 3. KHỞI TẠO THẺ MICROSD, QUÉT THƯ MỤC /gifs & ĐỌC /config.txt ---
// =============================================================================
void scanGifDirectory();

void loadConfigFromSD();

bool initSDCard();

// =============================================================================
// --- 4. ĐIỀU KHIỂN PHÁT GIF RANDOM + HUD OVERLAY + CHẠY TỐI THIỂU 5 GIÂY ---
// =============================================================================
void stopGifPlayer();

// Ngắt kết nối thẻ microSD an toàn để rút nóng không cần tắt nguồn
void ejectSDCard();

// Nhận lại thẻ microSD sau khi cắm thẻ vào khe
bool remountSDCard();

void drawGifHudOverlay(int hour, int min, float tempC, bool validWeather, uint8_t rainAlertPct = 0);

bool startGifAtIndex(int idx);

bool startRandomGif(bool forceNext = false);

bool startSpecificGifPath(const String& targetPath);

// Chạy hiệu ứng bầu trời sao động nếu thẻ nhớ chưa có file .gif nào
void drawFallbackStarfieldScreensaver(int hour, int min, int sec, float tempC, bool validW);

// Hàm cập nhật từng frame GIF (Non-blocking, gọi trong loop khi currentTab == 2)
void updateGifScreen(int hour, int min, int sec, const WeatherInfo& w);


#endif // STORAGE_H
