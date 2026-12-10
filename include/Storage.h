#ifndef STORAGE_H
#define STORAGE_H

#include <vector>
#include <AnimatedGIF.h>
#include <esp_task_wdt.h>
#include "Config.h"
#include "DisplayDriver.h"

// =============================================================================
// --- 1. BIẾN QUẢN LÝ DANH SÁCH GIF & TRÌNH PHÁT ANIMATEDGIF ---
// =============================================================================
inline AnimatedGIF gif;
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
inline void* GIFOpenFile(const char* fname, int32_t* pSize) {
  gifFile = SD_MMC.open(fname, FILE_READ);
  if (gifFile) {
    *pSize = gifFile.size();
    return (void*)&gifFile;
  }
  return nullptr;
}

inline void GIFCloseFile(void* pHandle) {
  File* f = static_cast<File*>(pHandle);
  if (f != nullptr && *f) {
    f->close();
  }
}

inline int32_t GIFReadFile(GIFFILE* pFile, uint8_t* pBuf, int32_t iLen) {
  int32_t iBytesRead = iLen;
  File* f = static_cast<File*>(pFile->fHandle);
  if ((pFile->iSize - pFile->iPos) < iLen) {
    iBytesRead = pFile->iSize - pFile->iPos;
  }
  if (iBytesRead <= 0) return 0;
  iBytesRead = (int32_t)f->read(pBuf, iBytesRead);
  pFile->iPos = f->position();
  return iBytesRead;
}

inline int32_t GIFSeekFile(GIFFILE* pFile, int32_t iPosition) {
  File* f = static_cast<File*>(pFile->fHandle);
  f->seek(iPosition);
  pFile->iPos = (int32_t)f->position();
  return pFile->iPos;
}

// Vẽ từng dòng quét (scanline) của GIF trực tiếp lên màn hình ILI9341V
inline void GIFDraw(GIFDRAW* pDraw) {
  static uint16_t lineBuf[320];

  int y = gifOffsetY + pDraw->iY + pDraw->y;
  if (y < 0 || y >= 240 || pDraw->iWidth <= 0) return;

  // Nếu bật HUD ở cạnh trên (Y = 0..22), chừa vùng HUD ra để không bị nháy chữ
  if (gifShowHud && y < 22) return;

  int x0 = gifOffsetX + pDraw->iX;
  int w  = pDraw->iWidth;
  if (x0 >= 320 || x0 + w <= 0) return;

  uint8_t* s = pDraw->pPixels;
  uint16_t* pal = pDraw->pPalette;

  // Xử lý nền trong suốt (Disposal / Transparency) của frame GIF
  if (pDraw->ucDisposalMethod == 2) {
    for (int i = 0; i < w; i++) {
      if (s[i] == pDraw->ucTransparent) s[i] = pDraw->ucBackground;
    }
    pDraw->ucHasTransparency = 0;
  }

  bool oldSwap = lcd.getSwapBytes();
  lcd.setSwapBytes(true);

  if (pDraw->ucHasTransparency) {
    uint8_t ucTransparent = pDraw->ucTransparent;
    int runStart = -1;
    int runLen = 0;
    for (int i = 0; i < w; i++) {
      int sx = x0 + i;
      if (sx < 0 || sx >= 320) continue;
      uint8_t c = s[i];
      if (c != ucTransparent) {
        if (runStart < 0) runStart = sx;
        if (runLen < 320) lineBuf[runLen++] = pal[c];
      } else if (runLen > 0) {
        lcd.pushImage(runStart, y, runLen, 1, lineBuf);
        runStart = -1;
        runLen = 0;
      }
    }
    if (runLen > 0) {
      lcd.pushImage(runStart, y, runLen, 1, lineBuf);
    }
  } else {
    int startIdx = (x0 < 0) ? -x0 : 0;
    int drawX = max(0, x0);
    int drawW = min(320 - drawX, w - startIdx);
    if (drawW > 0) {
      for (int i = 0; i < drawW; i++) {
        lineBuf[i] = pal[s[startIdx + i]];
      }
      lcd.pushImage(drawX, y, drawW, 1, lineBuf);
    }
  }

  lcd.setSwapBytes(oldSwap);
}

// =============================================================================
// --- 3. KHỞI TẠO THẺ MICROSD, QUÉT THƯ MỤC /gifs & ĐỌC /config.txt ---
// =============================================================================
inline void scanGifDirectory() {
  gifFileList.clear();
  if (!sdCardMounted) return;

  File dir = SD_MMC.open("/gifs");
  if (!dir) return;
  if (!dir.isDirectory()) { dir.close(); return; }

  File entry = dir.openNextFile();
  while (entry) {
    if (!entry.isDirectory()) {
      String name = String(entry.name());
      int sl = name.lastIndexOf('/');
      String base = (sl >= 0) ? name.substring(sl + 1) : name;
      String lower = base;
      lower.toLowerCase();
      if (!base.startsWith(".") && lower.endsWith(".gif")) {
        if (!name.startsWith("/")) name = "/gifs/" + name;
        else if (!name.startsWith("/gifs/")) name = "/gifs" + name;
        gifFileList.push_back(name);
      }
    }
    entry.close();
    entry = dir.openNextFile();
  }
  dir.close();
  Serial.printf("[SD] Tim thay %u file GIF trong /gifs\n", (unsigned int)gifFileList.size());
}

inline void loadConfigFromSD() {
  if (!sdCardMounted) return;

  // Nếu chưa có /config.txt -> Tạo sẵn file mẫu để người dùng tiện chỉnh sau này
  if (!SD_MMC.exists("/config.txt")) {
    File f = SD_MMC.open("/config.txt", FILE_WRITE);
    if (f) {
      f.println("# Cau hinh WiFi va Toa do Thoi tiet Open-Meteo");
      f.printf("ssid=%s\n", ssid);
      f.printf("pass=%s\n", pass);
      f.printf("lat=%s\n", WEATHER_LAT);
      f.printf("lon=%s\n", WEATHER_LON);
      f.printf("locName=%s\n", WEATHER_LOC_NAME);
      f.close();
      Serial.println("[SD] Da tao file mau /config.txt tren the nho.");
    }
    return;
  }

  File f = SD_MMC.open("/config.txt", FILE_READ);
  if (!f) return;

  String sdSsid = "";
  String sdPass = "";
  String sdLat = "";
  String sdLon = "";
  String sdLocName = "";

  while (f.available()) {
    String line = f.readStringUntil('\n');
    line.trim();
    if (line.length() == 0 || line.startsWith("#")) continue;

    int eqPos = line.indexOf('=');
    if (eqPos <= 0) continue;

    String key = line.substring(0, eqPos);
    String val = line.substring(eqPos + 1);
    key.trim();
    val.trim();

    if (key.equalsIgnoreCase("ssid") && val.length() > 0) sdSsid = val;
    else if (key.equalsIgnoreCase("pass") && val.length() > 0) sdPass = val;
    else if (key.equalsIgnoreCase("lat") && val.length() > 0)  sdLat = val;
    else if (key.equalsIgnoreCase("lon") && val.length() > 0)  sdLon = val;
    else if (key.equalsIgnoreCase("locName") && val.length() > 0) sdLocName = sanitizeWeatherLocName(val);
  }
  f.close();

  String logSsid, logName, logLat, logLon;
  String migSsid, migPass, migLat, migLon, migName;
  bool needMigrate = false;

  auto applyCfg = [&]() {
    if (sdSsid.length() > 0) netCfg.wifiSsid = sdSsid;
    if (sdPass.length() > 0) netCfg.wifiPass = sdPass;

    if (!netCfg.hasNvsWeatherLoc) {
      if (sdLat.length() > 0) netCfg.weatherLat = sdLat;
      if (sdLon.length() > 0) netCfg.weatherLon = sdLon;
      if (sdLocName.length() > 0) netCfg.weatherName = sdLocName;

      // Tự động migrate tọa độ cũ sang Phường Bình Tiên (Quận 6, TP.HCM)
      if (netCfg.weatherLat == "10.82" && netCfg.weatherLon == "106.63") {
        netCfg.weatherLat = WEATHER_LAT;
        netCfg.weatherLon = WEATHER_LON;
        netCfg.weatherName = WEATHER_LOC_NAME;
        migSsid = netCfg.wifiSsid;
        migPass = netCfg.wifiPass;
        migLat = netCfg.weatherLat;
        migLon = netCfg.weatherLon;
        migName = netCfg.weatherName;
        needMigrate = true;
      }
    }
    logSsid = netCfg.wifiSsid;
    logName = netCfg.weatherName;
    logLat = netCfg.weatherLat;
    logLon = netCfg.weatherLon;
  };

  if (!netCfgMutex) {
    applyCfg();
  } else if (xSemaphoreTake(netCfgMutex, pdMS_TO_TICKS(200)) == pdTRUE) {
    applyCfg();
    xSemaphoreGive(netCfgMutex);
  } else {
    Serial.println("[SD] Bo qua load /config.txt do netCfgMutex ban");
    return;
  }

  if (needMigrate) {
    File wf = SD_MMC.open("/config.txt", FILE_WRITE);
    if (wf) {
      wf.println("# Cau hinh WiFi va Toa do Thoi tiet Open-Meteo");
      wf.printf("ssid=%s\n", migSsid.c_str());
      wf.printf("pass=%s\n", migPass.c_str());
      wf.printf("lat=%s\n", migLat.c_str());
      wf.printf("lon=%s\n", migLon.c_str());
      wf.printf("locName=%s\n", migName.c_str());
      wf.close();
    }
    Serial.println("[SD] Da tu dong cap nhat toa do /config.txt sang Phuong Binh Tien, Quan 6!");
  }

  Serial.printf("[SD] Nap /config.txt: WiFi='%s', Nha='%s' (%s, %s)\n",
                logSsid.c_str(), logName.c_str(), logLat.c_str(), logLon.c_str());
}

inline bool initSDCard() {
  Serial.println("[SD] Khoi dong khe the nho microSD (1-bit SDIO 20MHz)...");
  // Chỉ dùng đúng 3 chân CLK(38), CMD(40), D0(39) ở chế độ 1-bit để chống lỗi bảng FAT
  SD_MMC.setPins(SD_MMC_CLK_PIN, SD_MMC_CMD_PIN, SD_MMC_D0_PIN);

  if (!SD_MMC.begin("/sdcard", true, false, 20000)) {
    Serial.println("[SD] Thu lai microSD o xung nhip 10MHz...");
    if (!SD_MMC.begin("/sdcard", true, false, 10000)) {
      Serial.println("[SD] Khong tim thay the microSD (Chay che do Vector Fallback).");
      sdCardMounted = false;
      return false;
    }
  }

  if (SD_MMC.cardType() == CARD_NONE) {
    sdCardMounted = false;
    return false;
  }

  sdCardMounted = true;
  uint64_t cardSizeMB = SD_MMC.cardSize() / (1024ULL * 1024ULL);
  Serial.printf("[SD] The microSD SAN SANG! Dung luong: %llu MB\n", cardSizeMB);

  // Chỉ tạo thư mục nếu chưa có sẵn
  if (!SD_MMC.exists("/gifs"))          SD_MMC.mkdir("/gifs");
  if (!SD_MMC.exists("/icons"))         SD_MMC.mkdir("/icons");
  if (!SD_MMC.exists("/logs"))          SD_MMC.mkdir("/logs");
  if (!SD_MMC.exists("/www"))           SD_MMC.mkdir("/www");
  if (!SD_MMC.exists("/www/js"))        SD_MMC.mkdir("/www/js");
  if (!SD_MMC.exists("/www/icons"))     SD_MMC.mkdir("/www/icons");
  if (!SD_MMC.exists("/backups"))       SD_MMC.mkdir("/backups");
  if (!SD_MMC.exists("/backups/plain")) SD_MMC.mkdir("/backups/plain");
  if (!SD_MMC.exists("/backups/cloud")) SD_MMC.mkdir("/backups/cloud");

  loadConfigFromSD();
  scanGifDirectory();
  gif.begin(LITTLE_ENDIAN_PIXELS);
  return true;
}

// =============================================================================
// --- 4. ĐIỀU KHIỂN PHÁT GIF RANDOM + HUD OVERLAY + CHẠY TỐI THIỂU 5 GIÂY ---
// =============================================================================
inline void stopGifPlayer() {
  if (gifIsPlaying) {
    gif.close();
    gifIsPlaying = false;
  }
}

// Ngắt kết nối thẻ microSD an toàn để rút nóng không cần tắt nguồn
inline void ejectSDCard() {
  if (cloudBackupInProgress || sdBusyTransfer) {
    Serial.println("[SD] Dang truyen du lieu, tam hoan thao the!");
    return;
  }
  stopGifPlayer();
  gifFileList.clear();
  currentGifIndex = -1;
  if (sdCardMounted) {
    SD_MMC.end();
  }
  sdCardMounted = false;
  Serial.println("[SD] Da ngat ket noi the microSD an toan (Co the rut the)!");
}

// Nhận lại thẻ microSD sau khi cắm thẻ vào khe
inline bool remountSDCard() {
  bool ok = initSDCard();
  if (ok) {
    Serial.println("[SD] Da ket noi lai the microSD thanh cong!");
  } else {
    Serial.println("[SD] Khong doc duoc the (Kiem tra lai khe cam)!");
  }
  return ok;
}

inline void drawGifHudOverlay(int hour, int min, float tempC, bool validWeather, uint8_t rainAlertPct = 0) {
  if (!gifShowHud) return;
  uint16_t hudBg = lcd.color565(10, 14, 22);
  lcd.fillRect(0, 0, 320, 22, hudBg);
  lcd.drawFastHLine(0, 21, 320, lcd.color565(45, 65, 90));

  useVnFont();
  // Góc trái: Giờ + Nhiệt độ (+ cảnh báo mưa >= 70%)
  char infoBuf[48];
  if (hour >= 0 && validWeather && rainAlertPct >= 70) {
    snprintf(infoBuf, sizeof(infoBuf), "%02d:%02d %.0f°C MƯA %u%%", hour, min, tempC, rainAlertPct);
    lcd.setTextColor(lcd.color565(90, 210, 255), hudBg);
  } else if (hour >= 0 && validWeather) {
    snprintf(infoBuf, sizeof(infoBuf), "%02d:%02d | %.1f°C", hour, min, tempC);
    lcd.setTextColor(TFT_CYAN, hudBg);
  } else if (hour >= 0) {
    snprintf(infoBuf, sizeof(infoBuf), "%02d:%02d", hour, min);
    lcd.setTextColor(TFT_CYAN, hudBg);
  } else {
    snprintf(infoBuf, sizeof(infoBuf), "VUỐT TRÁI <- VỀ CHÍNH");
    lcd.setTextColor(TFT_CYAN, hudBg);
  }
  lcd.drawString(infoBuf, 6, 4);

  // Ở giữa: Ưu tiên hiển thị bài hát đang phát từ FFT, nếu không có thì hiện tên file GIF
  if (fftNodeOnline && lastFftTelemetry.isVisualizerActive && lastFftTelemetry.infoLine1[0] != '\0') {
    char trackHud[40];
    snprintf(trackHud, sizeof(trackHud), "Nhạc: %.22s", lastFftTelemetry.infoLine1);
    lcd.setTextColor(TFT_YELLOW, hudBg);
    lcd.drawCenterString(trackHud, 165, 4);
  } else if (!gifFileList.empty() && currentGifIndex >= 0 && currentGifIndex < (int)gifFileList.size()) {
    String shortName = gifFileList[currentGifIndex];
    int slash = shortName.lastIndexOf('/');
    if (slash >= 0) shortName = shortName.substring(slash + 1);
    lcd.setTextColor(TFT_LIGHTGRAY, hudBg);
    lcd.drawCenterString(shortName.c_str(), 165, 4);
  }

  // Góc phải: Trạng thái GHIM hoặc RANDOM
  if (gifPinned) {
    lcd.setTextColor(TFT_YELLOW, hudBg);
    lcd.drawRightString("[ĐÃ GHIM]", 314, 4);
  } else {
    lcd.setTextColor(TFT_GREEN, hudBg);
    lcd.drawRightString("[NGẪU NHIÊN]", 314, 4);
  }
}

inline bool startGifAtIndex(int idx) {
  stopGifPlayer();
  if (!sdCardMounted) return false;
  if (gifFileList.empty()) scanGifDirectory();
  if (gifFileList.empty() || idx < 0 || idx >= (int)gifFileList.size()) return false;

  currentGifIndex = idx;
  const char* path = gifFileList[currentGifIndex].c_str();
  if (gif.open(path, GIFOpenFile, GIFCloseFile, GIFReadFile, GIFSeekFile, GIFDraw)) {
    gifOffsetX = (320 - gif.getCanvasWidth()) / 2;
    gifOffsetY = (240 - gif.getCanvasHeight()) / 2;
    if (gifShowHud && gifOffsetY < 22) gifOffsetY = 22;

    lcd.fillScreen(TFT_BLACK);
    gifIsPlaying = true;
    gifStartTimeMs = millis();
    nextGifFrameDueMs = 0;
    lastHudDrawMs = 0;
    Serial.printf("[GIF] Dang phat: %s (%dx%d)\n", path, gif.getCanvasWidth(), gif.getCanvasHeight());
    return true;
  }
  return false;
}

inline bool startRandomGif(bool forceNext = false) {
  (void)forceNext;
  stopGifPlayer();
  fallbackStarfieldNeedClear = true;

  if (!sdCardMounted) return false;
  if (gifFileList.empty()) scanGifDirectory();
  if (gifFileList.empty()) return false;

  int count = (int)gifFileList.size();
  int nextIdx = 0;
  if (count > 1) {
    do {
      nextIdx = random(0, count);
    } while (nextIdx == currentGifIndex && count > 1);
  }
  return startGifAtIndex(nextIdx);
}

inline bool startSpecificGifPath(const String& targetPath) {
  if (!sdCardMounted) return false;
  if (gifFileList.empty()) scanGifDirectory();
  for (int i = 0; i < (int)gifFileList.size(); i++) {
    if (gifFileList[i] == targetPath) {
      return startGifAtIndex(i);
    }
  }
  return false;
}

// Chạy hiệu ứng bầu trời sao động nếu thẻ nhớ chưa có file .gif nào
inline void drawFallbackStarfieldScreensaver(int hour, int min, int sec, float tempC, bool validW) {
  static unsigned long lastStarMs = 0;
  unsigned long now = millis();

  if (!gifIsPlaying && fallbackStarfieldNeedClear) {
    lcd.fillScreen(TFT_BLACK);
    fallbackStarfieldNeedClear = false;
    lastStarMs = 0;
  }

  if (!gifIsPlaying && (now - lastStarMs > 180)) {
    lastStarMs = now;
    // Vẽ ngẫu nhiên các ngôi sao lấp lánh
    int sx = random(8, 312);
    int sy = random(28, 225);
    uint16_t starCols[4] = {TFT_WHITE, TFT_CYAN, TFT_YELLOW, lcd.color565(180, 200, 255)};
    lcd.drawPixel(sx, sy, starCols[random(0, 4)]);

    // Khung đồng hồ lớn ở giữa
    uint16_t boxBg = lcd.color565(14, 18, 28);
    lcd.fillRoundRect(50, 68, 220, 105, 8, boxBg);
    lcd.drawRoundRect(50, 68, 220, 105, 8, lcd.color565(60, 90, 140));

    char tStr[16];
    if (hour >= 0) snprintf(tStr, sizeof(tStr), "%02d:%02d:%02d", hour, min, sec);
    else snprintf(tStr, sizeof(tStr), "--:--:--");
    useMonoFont(3);
    lcd.setTextColor(TFT_WHITE, boxBg);
    lcd.drawCenterString(tStr, 160, 82);

    useVnFont();
    lcd.setTextColor(TFT_YELLOW, boxBg);
    if (!sdCardMounted) {
      lcd.drawCenterString("Chưa cắm thẻ microSD", 160, 123);
    } else {
      lcd.drawCenterString("Chép file .gif vào thư mục /gifs trên SD", 160, 123);
    }
    if (fftNodeOnline && lastFftTelemetry.isVisualizerActive && lastFftTelemetry.infoLine1[0] != '\0') {
      char trackLine[44];
      snprintf(trackLine, sizeof(trackLine), "Nhạc: %.24s", lastFftTelemetry.infoLine1);
      lcd.setTextColor(TFT_CYAN, boxBg);
      lcd.drawCenterString(trackLine, 160, 146);
    } else {
      lcd.setTextColor(TFT_CYAN, boxBg);
      lcd.drawCenterString("<< Vuốt sang TRÁI để quay về >>", 160, 146);
    }
  }
}

// Hàm cập nhật từng frame GIF (Non-blocking, gọi trong loop khi currentTab == 2)
inline void updateGifScreen(int hour, int min, int sec, const WeatherInfo& w) {
  unsigned long now = millis();

  // Cập nhật thanh HUD mỗi giây
  uint8_t rainAlert = getUpcomingRainAlertPct(w);
  if (gifShowHud && (now - lastHudDrawMs >= 1000)) {
    lastHudDrawMs = now;
    drawGifHudOverlay(hour, min, w.temp, w.valid, rainAlert);
  }

  static unsigned long lastGifFailMs = 0;
  if (!gifIsPlaying) {
    if (lastGifFailMs != 0 && (now - lastGifFailMs < 3000UL)) {
      drawFallbackStarfieldScreensaver(hour, min, sec, w.temp, w.valid);
      return;
    }
    if (!startRandomGif()) {
      lastGifFailMs = now;
      drawFallbackStarfieldScreensaver(hour, min, sec, w.temp, w.valid);
      return;
    }
    lastGifFailMs = 0;
    drawGifHudOverlay(hour, min, w.temp, w.valid, rainAlert);
  }

  // Chưa đến thời điểm vẽ frame tiếp theo -> Trả quyền ngay cho loop()
  if (nextGifFrameDueMs != 0 && (int32_t)(now - nextGifFrameDueMs) < 0) return;

  int frameDelayMs = 0;
  int result = gif.playFrame(false, &frameDelayMs);

  if (result == 1) {
    // Còn frame tiếp theo trong vòng lặp GIF hiện tại
    nextGifFrameDueMs = now + constrain(frameDelayMs, 15, 500);
    // Nếu 1 file GIF quá dài (> 30s) và không bị Ghim -> Chuyển bài mới
    if (!gifPinned && (now - gifStartTimeMs >= GIF_MAX_PLAY_MS) && gifFileList.size() > 1) {
      startRandomGif(true);
    }
  } else if (result == 0) {
    // Đã chạy hết 1 vòng lặp của file GIF:
    // Kiểm tra đã đủ tối thiểu 5 giây (GIF_MIN_PLAY_MS) chưa
    if (!gifPinned && (now - gifStartTimeMs >= GIF_MIN_PLAY_MS) && gifFileList.size() > 1) {
      startRandomGif(true);
    } else {
      // Chưa đủ 5 giây (hoặc đang Ghim / chỉ có 1 file GIF) -> Tua về đầu chạy tiếp
      gif.reset();
      nextGifFrameDueMs = now + constrain(frameDelayMs, 20, 500);
    }
  } else {
    // File GIF lỗi -> Chuyển sang bài kế tiếp
    startRandomGif(true);
  }
}


#endif // STORAGE_H
