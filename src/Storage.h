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
  if (!dir || !dir.isDirectory()) return;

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
  if (now < nextGifFrameDueMs) return;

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

// =============================================================================
// --- 5. GHI NHẬT KÝ GIẤC NGỦ & MÔI TRƯỜNG VÀO /logs/sleep.csv MỖI 1 PHÚT ---
// =============================================================================
inline void logSleepAndEnvironmentCSV(
    bool hasTime, const struct tm& timeinfo,
    const WeatherInfo& w,
    uint8_t radarType, uint16_t radarDistCm,
    int lampBr, bool fanOn,
    bool roomValid = false, float roomTempC = 0.0f,
    float roomHumPct = 0.0f, uint16_t co2Ppm = 0)
{
  if (!sdCardMounted || sdBusyTransfer || isOtaUpdating) return;
  unsigned long now = millis();
  if (now < 15000UL) return; // Chờ cảm biến / NTP / thời tiết ổn định sau boot
  if (lastSleepLogMs != 0 && (now - lastSleepLogMs < SLEEP_LOG_INTERVAL_MS)) return;
  lastSleepLogMs = now;

  if (!SD_MMC.exists("/logs")) SD_MMC.mkdir("/logs");
  if (SD_MMC.exists("/logs/sleep.csv")) {
    File chk = SD_MMC.open("/logs/sleep.csv", FILE_READ);
    if (chk) {
      size_t sz = chk.size();
      chk.close();
      if (sz > 1048576UL) {
        if (SD_MMC.exists("/logs/sleep_prev.csv")) SD_MMC.remove("/logs/sleep_prev.csv");
        SD_MMC.rename("/logs/sleep.csv", "/logs/sleep_prev.csv");
      }
    }
  }
  bool writeHeader = !SD_MMC.exists("/logs/sleep.csv");
  File f = SD_MMC.open("/logs/sleep.csv", FILE_APPEND);
  if (!f) return;

  if (writeHeader) {
    f.println("Timestamp,TempC,HumidityPct,RainProbPct,RadarState,RadarDistCm,LampBr,FanOn,RoomTempC,RoomHumPct,Co2Ppm");
  }

  char timeBuf[24];
  if (hasTime) {
    snprintf(timeBuf, sizeof(timeBuf), "%04d-%02d-%02d %02d:%02d:%02d",
             timeinfo.tm_year + 1900, timeinfo.tm_mon + 1, timeinfo.tm_mday,
             timeinfo.tm_hour, timeinfo.tm_min, timeinfo.tm_sec);
  } else {
    snprintf(timeBuf, sizeof(timeBuf), "Uptime_%lus", now / 1000UL);
  }

  const char* rStateStr = (radarType == 0) ? "NONE" :
                          (radarType == 1) ? "MOVING" :
                          (radarType == 2) ? "STATIC_SLEEP" : "BOTH";

  char rtBuf[12] = "";
  char rhBuf[12] = "";
  char co2Buf[12] = "";
  if (roomValid) {
    if (roomTempC > -90.0f) snprintf(rtBuf, sizeof(rtBuf), "%.1f", roomTempC);
    if (roomHumPct > 0.0f) snprintf(rhBuf, sizeof(rhBuf), "%.1f", roomHumPct);
    if (co2Ppm > 0) snprintf(co2Buf, sizeof(co2Buf), "%u", (unsigned int)co2Ppm);
  }

  f.printf("%s,%.1f,%d,%d,%s,%u,%d,%d,%s,%s,%s\n",
           timeBuf, w.temp, w.humidity, w.rainProb,
           rStateStr, radarDistCm, lampBr, fanOn ? 1 : 0,
           rtBuf, rhBuf, co2Buf);
  f.close();
  Serial.printf("[SD-LOG] Da ghi 1 dong vao /logs/sleep.csv (%s)\n", timeBuf);
}

// =============================================================================
// --- 5B. LƯU TRỮ DÀI HẠN CÁC PHIÊN NGỦ (24/7: ĐÊM + TRƯA) -> /logs/sleep_sessions.csv ---
// =============================================================================
struct SleepSessionTracker {
  bool active = false;
  uint32_t startEpoch = 0;
  uint32_t lastOccEpoch = 0;
  unsigned long awayStartMs = 0;
  bool awayByBrightLamp = false;
  float tempSum = 0.0f;
  uint32_t tempCnt = 0;
  float humSum = 0.0f;
  uint32_t humCnt = 0;
  uint64_t co2Sum = 0;
  uint32_t co2Cnt = 0;
  uint16_t maxCo2 = 0;
  uint32_t fanTicks = 0;
  uint32_t totalTicks = 0;
};

inline SleepSessionTracker sleepTracker;

inline bool updateSleepSessionTracker(
    bool hasTime, const struct tm& timeinfo,
    bool occ, int lampBr, bool fanOn,
    const WeatherInfo& w,
    bool roomValid, float roomTempC, float roomHumPct, uint16_t co2Ppm)
{
  (void)timeinfo;
  static unsigned long lastTrackMs = 0;
  unsigned long nowMs = millis();
  if (nowMs < 15000UL) return false;
  if (lastTrackMs != 0 && (nowMs - lastTrackMs < 10000UL)) return false;
  lastTrackMs = nowMs;

  if (!hasTime) return false;
  uint32_t nowEpoch = (uint32_t)time(nullptr);
  if (nowEpoch < 1700000000UL) return false;

  bool sleepingNow = occ && (lampBr <= 65);
  if (sleepingNow) {
    if (!sleepTracker.active) {
      sleepTracker = SleepSessionTracker();
      sleepTracker.active = true;
      sleepTracker.startEpoch = nowEpoch;
    }
    sleepTracker.lastOccEpoch = nowEpoch;
    sleepTracker.awayStartMs = 0;
    sleepTracker.awayByBrightLamp = false;

    if (roomValid && roomTempC > -90.0f) {
      sleepTracker.tempSum += roomTempC;
      sleepTracker.tempCnt++;
    } else if (w.valid) {
      sleepTracker.tempSum += w.temp;
      sleepTracker.tempCnt++;
    }
    if (roomValid && roomHumPct > 0.0f) {
      sleepTracker.humSum += roomHumPct;
      sleepTracker.humCnt++;
    } else if (w.valid && w.humidity > 0) {
      sleepTracker.humSum += (float)w.humidity;
      sleepTracker.humCnt++;
    }
    if (roomValid && co2Ppm > 0) {
      sleepTracker.co2Sum += co2Ppm;
      sleepTracker.co2Cnt++;
      if (co2Ppm > sleepTracker.maxCo2) sleepTracker.maxCo2 = co2Ppm;
    }
    if (fanOn) sleepTracker.fanTicks++;
    sleepTracker.totalTicks++;
    return false;
  }

  if (!sleepTracker.active) return false;

  if (sleepTracker.awayStartMs == 0) {
    sleepTracker.awayStartMs = nowMs;
    sleepTracker.awayByBrightLamp = (occ && lampBr > 65);
    return false;
  }

  unsigned long graceMs = sleepTracker.awayByBrightLamp ? (5UL * 60000UL) : (15UL * 60000UL);
  if (occ && lampBr > 65 && !sleepTracker.awayByBrightLamp) {
    sleepTracker.awayByBrightLamp = true;
  }
  if (nowMs - sleepTracker.awayStartMs < graceMs) return false;

  // Kết thúc phiên ngủ: kiểm tra thời lượng >= 25 phút trước khi ghi vĩnh viễn
  uint32_t durMin = (sleepTracker.lastOccEpoch > sleepTracker.startEpoch)
                    ? ((sleepTracker.lastOccEpoch - sleepTracker.startEpoch) / 60UL)
                    : 0UL;
  if (durMin >= 25 && sdCardMounted && (sdBusyTransfer || isOtaUpdating)) {
    return false; // Hoãn reset để ghi lại ngay khi truyền SD kết thúc
  }
  bool saved = false;

  if (durMin >= 25 && sdCardMounted && !sdBusyTransfer && !isOtaUpdating) {
    time_t tS = (time_t)sleepTracker.startEpoch;
    time_t tE = (time_t)sleepTracker.lastOccEpoch;
    struct tm stTm = {}, enTm = {};
    localtime_r(&tS, &stTm);
    localtime_r(&tE, &enTm);

    int stH = stTm.tm_hour;
    const char* sType = (durMin >= 240 || stH >= 20 || stH <= 5) ? "NIGHT"
                      : ((stH >= 11 && stH <= 16) ? "NAP" : "SHORT");

    if (!SD_MMC.exists("/logs")) SD_MMC.mkdir("/logs");
    if (SD_MMC.exists("/logs/sleep_sessions.csv")) {
      File chk = SD_MMC.open("/logs/sleep_sessions.csv", FILE_READ);
      if (chk) {
        size_t sz = chk.size();
        chk.close();
        if (sz > 524288UL) {
          if (SD_MMC.exists("/logs/sleep_sessions_prev.csv")) SD_MMC.remove("/logs/sleep_sessions_prev.csv");
          SD_MMC.rename("/logs/sleep_sessions.csv", "/logs/sleep_sessions_prev.csv");
        }
      }
    }
    bool writeHdr = !SD_MMC.exists("/logs/sleep_sessions.csv");
    File sf = SD_MMC.open("/logs/sleep_sessions.csv", FILE_APPEND);
    if (sf) {
      if (writeHdr) {
        sf.println("StartTS,EndTS,DurMin,Type,AvgTempC,AvgHumPct,AvgCo2Ppm,MaxCo2Ppm,FanPct");
      }
      char stStr[20], enStr[20];
      snprintf(stStr, sizeof(stStr), "%04d-%02d-%02d %02d:%02d",
               stTm.tm_year + 1900, stTm.tm_mon + 1, stTm.tm_mday, stTm.tm_hour, stTm.tm_min);
      snprintf(enStr, sizeof(enStr), "%04d-%02d-%02d %02d:%02d",
               enTm.tm_year + 1900, enTm.tm_mon + 1, enTm.tm_mday, enTm.tm_hour, enTm.tm_min);
      float avgT = sleepTracker.tempCnt ? (sleepTracker.tempSum / (float)sleepTracker.tempCnt) : 0.0f;
      int avgH = sleepTracker.humCnt ? (int)roundf(sleepTracker.humSum / (float)sleepTracker.humCnt) : 0;
      uint32_t avgCo2 = sleepTracker.co2Cnt ? (uint32_t)(sleepTracker.co2Sum / sleepTracker.co2Cnt) : 0UL;
      int fanPct = sleepTracker.totalTicks ? (int)((sleepTracker.fanTicks * 100UL) / sleepTracker.totalTicks) : 0;

      sf.printf("%s,%s,%lu,%s,%.1f,%d,%lu,%u,%d\n",
                stStr, enStr, (unsigned long)durMin, sType,
                avgT, avgH, (unsigned long)avgCo2, (unsigned int)sleepTracker.maxCo2, fanPct);
      sf.close();
      saved = true;
      Serial.printf("[SLEEP] Da luu phien ngu %s (%s -> %s, %lup)\n",
                    sType, stStr, enStr, (unsigned long)durMin);
    }
  }

  sleepTracker = SleepSessionTracker();
  return saved;
}

inline void processPendingHealthLogWrites() {
  if (!sdCardMounted || isOtaUpdating) return;
  while (true) {
    HealthLogEntry item = {};
    bool hasItem = false;
    if (!healthMutex) {
      if (healthSdTail != healthSdHead) {
        item = healthSdQueue[healthSdTail];
        healthSdTail = (healthSdTail + 1) % HEALTH_SD_Q_CAP;
        hasItem = true;
      }
    } else if (xSemaphoreTake(healthMutex, pdMS_TO_TICKS(20)) == pdTRUE) {
      if (healthSdTail != healthSdHead) {
        item = healthSdQueue[healthSdTail];
        healthSdTail = (healthSdTail + 1) % HEALTH_SD_Q_CAP;
        hasItem = true;
      }
      xSemaphoreGive(healthMutex);
    } else {
      break;
    }
    if (!hasItem) break;

    if (!SD_MMC.exists("/logs")) SD_MMC.mkdir("/logs");
    // Giữ kích thước file dưới 128 KB để không đầy thẻ
    if (SD_MMC.exists("/logs/health.csv")) {
      File chk = SD_MMC.open("/logs/health.csv", FILE_READ);
      if (chk) {
        size_t sz = chk.size();
        chk.close();
        if (sz > 131072UL) {
          if (SD_MMC.exists("/logs/health_prev.csv")) SD_MMC.remove("/logs/health_prev.csv");
          SD_MMC.rename("/logs/health.csv", "/logs/health_prev.csv");
        }
      }
    }
    bool writeHdr = !SD_MMC.exists("/logs/health.csv");
    File hf = SD_MMC.open("/logs/health.csv", FILE_APPEND);
    if (hf) {
      if (writeHdr) hf.println("Time,Device,Level,Message");
      String safeMsg(item.msg);
      safeMsg.replace(",", ";");
      hf.printf("%s,%s,%s,%s\n", item.ts, item.dev, item.lvl, safeMsg.c_str());
      hf.close();
    }
  }
}

inline void clearHealthLogsAll() {
  if (!healthMutex) {
    healthLogCount = 0;
    healthLogHead = 0;
    healthSdHead = 0;
    healthSdTail = 0;
  } else if (xSemaphoreTake(healthMutex, pdMS_TO_TICKS(200)) == pdTRUE) {
    healthLogCount = 0;
    healthLogHead = 0;
    healthSdHead = 0;
    healthSdTail = 0;
    xSemaphoreGive(healthMutex);
  } else {
    return;
  }
  if (sdCardMounted && SD_MMC.exists("/logs/health.csv")) {
    SD_MMC.remove("/logs/health.csv");
  }
  firebaseHealthDirtyFlag = true;
  healthTabDataDirty = true;
}

// =============================================================================
// --- 6. HỆ THỐNG SAO LƯU KHO XOAY VÒNG 7 KHUNG GIỜ TRÊN THẺ SD (/backups/) ---
// =============================================================================
inline volatile bool firebaseBackupsDirtyFlag = false;
inline SemaphoreHandle_t backupHandoffMutex = nullptr;
inline uint8_t* pendingCloudBackupBuf = nullptr;
inline size_t   pendingCloudBackupLen = 0;
inline String   pendingCloudBackupSlot = "";
inline String   pendingCloudBackupIso = "";
inline uint32_t pendingCloudBackupEpoch = 0;
inline volatile bool pendingCloudBackupReady = false;
inline volatile bool cloudBackupRequestNow = false;
inline String   cloudBackupLastStatus = "Chưa chạy";
inline String   lastAutoCloudSlotStamp = "";

inline void setCloudBackupStatus(const String& status) {
  if (!backupHandoffMutex) {
    cloudBackupLastStatus = status;
  } else if (xSemaphoreTake(backupHandoffMutex, pdMS_TO_TICKS(50)) == pdTRUE) {
    cloudBackupLastStatus = status;
    xSemaphoreGive(backupHandoffMutex);
  }
}

inline String getCloudBackupStatus() {
  String out = "Đang bận...";
  if (!backupHandoffMutex) {
    out = cloudBackupLastStatus;
  } else if (xSemaphoreTake(backupHandoffMutex, pdMS_TO_TICKS(50)) == pdTRUE) {
    out = cloudBackupLastStatus;
    xSemaphoreGive(backupHandoffMutex);
  }
  return out;
}

inline String getBackupSlotForHour(int hour) {
  if (hour >= 6 && hour < 12)  return "slot_sang";
  if (hour >= 12 && hour < 18) return "slot_trua";
  if (hour >= 18 && hour < 24) return "slot_toi";
  return "slot_dem";
}

inline String sanitizeBackupSlot(String raw) {
  raw.trim();
  if (raw == "slot_sang" || raw == "slot_trua" || raw == "slot_toi" || raw == "slot_dem" ||
      raw == "daily_chan" || raw == "daily_le" || raw == "weekly") {
    return raw;
  }
  return "";
}

inline String sanitizeBackupType(String raw) {
  raw.trim();
  if (raw == "plain" || raw == "cloud") return raw;
  return "";
}

inline bool formatBackupIsoAndEpoch(String& outIso, uint32_t& outEpoch, struct tm& outTi) {
  time_t nowT = time(nullptr);
  localtime_r(&nowT, &outTi);
  if (outTi.tm_year + 1900 >= 2020) {
    outEpoch = (uint32_t)nowT;
    char buf[32];
    snprintf(buf, sizeof(buf), "%04d-%02d-%02dT%02d:%02d:%02d+07:00",
             outTi.tm_year + 1900, outTi.tm_mon + 1, outTi.tm_mday,
             outTi.tm_hour, outTi.tm_min, outTi.tm_sec);
    outIso = String(buf);
    return true;
  }
  outEpoch = 0;
  outIso = "";
  return false;
}

inline void ensureBackupDirsOnSD() {
  if (!sdCardMounted) return;
  if (!SD_MMC.exists("/backups"))       SD_MMC.mkdir("/backups");
  if (!SD_MMC.exists("/backups/plain")) SD_MMC.mkdir("/backups/plain");
  if (!SD_MMC.exists("/backups/cloud")) SD_MMC.mkdir("/backups/cloud");
}

inline bool atomicRenameOnSD(const String& tmpPath, const String& finalPath) {
  if (!sdCardMounted || !SD_MMC.exists(tmpPath)) return false;
  if (SD_MMC.exists(finalPath)) SD_MMC.remove(finalPath);
  if (SD_MMC.rename(tmpPath, finalPath)) return true;
  return false;
}

inline bool copyFileAtomicOnSD(const String& srcPath, const String& dstPath) {
  if (!sdCardMounted || !SD_MMC.exists(srcPath)) return false;
  File src = SD_MMC.open(srcPath, FILE_READ);
  if (!src || src.isDirectory()) {
    if (src) src.close();
    return false;
  }
  size_t expectedSz = src.size();
  String tmpPath = dstPath + ".tmp";
  if (SD_MMC.exists(tmpPath)) SD_MMC.remove(tmpPath);
  File dst = SD_MMC.open(tmpPath, FILE_WRITE);
  if (!dst) {
    src.close();
    return false;
  }
  uint8_t buf[2048];
  size_t copied = 0;
  while (src.available()) {
    int n = src.read(buf, sizeof(buf));
    if (n <= 0) break;
    size_t w = dst.write(buf, (size_t)n);
    if (w != (size_t)n) {
      src.close();
      dst.close();
      SD_MMC.remove(tmpPath);
      return false;
    }
    copied += w;
    esp_task_wdt_reset();
  }
  src.close();
  dst.close();
  if (copied != expectedSz) {
    SD_MMC.remove(tmpPath);
    return false;
  }
  return atomicRenameOnSD(tmpPath, dstPath);
}

inline void loadBackupMetaDoc(JsonDocument& doc) {
  doc.clear();
  if (!sdCardMounted || !SD_MMC.exists("/backups/meta.json")) return;
  File f = SD_MMC.open("/backups/meta.json", FILE_READ);
  if (!f) return;
  DeserializationError err = deserializeJson(doc, f);
  f.close();
  if (err) doc.clear();
}

inline bool saveBackupMetaDoc(JsonDocument& doc) {
  ensureBackupDirsOnSD();
  File f = SD_MMC.open("/backups/meta.tmp", FILE_WRITE);
  if (!f) return false;
  size_t w = serializeJson(doc, f);
  f.close();
  if (w == 0) {
    SD_MMC.remove("/backups/meta.tmp");
    return false;
  }
  return atomicRenameOnSD("/backups/meta.tmp", "/backups/meta.json");
}

inline void recordBackupSlotMeta(const char* type, const char* slot, uint32_t sizeBytes,
                                 int partsCount, int boxesCount,
                                 const String& isoStr, uint32_t epoch) {
  if (!sdCardMounted) return;
  JsonDocument doc;
  loadBackupMetaDoc(doc);
  JsonObject typeObj = doc[type].is<JsonObject>() ? doc[type].as<JsonObject>() : doc[type].to<JsonObject>();
  JsonObject slotObj = typeObj[slot].is<JsonObject>() ? typeObj[slot].as<JsonObject>() : typeObj[slot].to<JsonObject>();
  slotObj["size"] = sizeBytes;
  if (partsCount >= 0) slotObj["partsCount"] = partsCount;
  if (boxesCount >= 0) slotObj["boxesCount"] = boxesCount;
  slotObj["savedAt"] = isoStr;
  slotObj["epoch"] = epoch;
  saveBackupMetaDoc(doc);
}

inline bool hasBackupForDateSlot(const char* type, const String& datePrefix, const String& slot) {
  if (!sdCardMounted) return false;
  String fp = String("/backups/") + type + "/" + slot + ".json";
  if (!SD_MMC.exists(fp)) return false;
  JsonDocument doc;
  loadBackupMetaDoc(doc);
  if (!doc[type].is<JsonObject>()) return false;
  JsonObject tObj = doc[type].as<JsonObject>();
  if (!tObj[slot].is<JsonObject>()) return false;
  String savedAt = tObj[slot]["savedAt"] | "";
  return datePrefix.length() >= 10 && savedAt.startsWith(datePrefix);
}

inline void rotateLongTermBackupsOnSD(const char* type, const String& slotFilePath,
                                      uint32_t sizeBytes, const struct tm& ti, uint32_t epoch,
                                      int partsCount, int boxesCount, const String& isoStr) {
  if (!sdCardMounted || !SD_MMC.exists(slotFilePath)) return;
  if (ti.tm_year + 1900 < 2020) return;

  char dateBuf[16];
  snprintf(dateBuf, sizeof(dateBuf), "%04d-%02d-%02d",
           ti.tm_year + 1900, ti.tm_mon + 1, ti.tm_mday);
  String todayPrefix(dateBuf);

  JsonDocument meta;
  loadBackupMetaDoc(meta);
  JsonObject tObj = meta[type].is<JsonObject>() ? meta[type].as<JsonObject>() : meta[type].to<JsonObject>();

  // 1. Snapshot theo ngày chẵn / lẻ (cập nhật 1 lần/ngày)
  const char* dailySlot = (ti.tm_mday % 2 == 0) ? "daily_chan" : "daily_le";
  String dailyPath = String("/backups/") + type + "/" + dailySlot + ".json";
  String dailySavedAt = tObj[dailySlot]["savedAt"] | "";
  if (!SD_MMC.exists(dailyPath) || !dailySavedAt.startsWith(todayPrefix)) {
    if (copyFileAtomicOnSD(slotFilePath, dailyPath)) {
      recordBackupSlotMeta(type, dailySlot, sizeBytes, partsCount, boxesCount, isoStr, epoch);
    }
  }

  // 2. Snapshot hàng tuần (Chủ nhật hoặc quá 6.5 ngày / chưa có)
  String weeklyPath = String("/backups/") + type + "/weekly.json";
  String weeklySavedAt = tObj["weekly"]["savedAt"] | "";
  uint32_t weeklyEpoch = tObj["weekly"]["epoch"] | 0;
  bool needWeekly = !SD_MMC.exists(weeklyPath) || weeklyEpoch == 0;
  if (!needWeekly && ti.tm_wday == 0 && !weeklySavedAt.startsWith(todayPrefix)) {
    needWeekly = true;
  }
  if (!needWeekly && epoch > weeklyEpoch && (epoch - weeklyEpoch >= 561600UL)) {
    needWeekly = true;
  }
  if (needWeekly) {
    if (copyFileAtomicOnSD(slotFilePath, weeklyPath)) {
      recordBackupSlotMeta(type, "weekly", sizeBytes, partsCount, boxesCount, isoStr, epoch);
    }
  }
}

inline String buildBackupListJson() {
  JsonDocument meta;
  loadBackupMetaDoc(meta);

  JsonDocument out;
  out["sdMounted"] = sdCardMounted;
  out["sdUsedMb"] = sdCardMounted ? (uint32_t)(SD_MMC.usedBytes() / (1024ULL * 1024ULL)) : 0;
  out["sdTotalMb"] = sdCardMounted ? (uint32_t)(SD_MMC.totalBytes() / (1024ULL * 1024ULL)) : 0;

  String isoNow;
  uint32_t epNow = 0;
  struct tm tiNow;
  bool hasTm = formatBackupIsoAndEpoch(isoNow, epNow, tiNow);
  out["updatedAt"] = hasTm ? isoNow : "";
  out["epoch"] = epNow;
  out["currentSlot"] = hasTm ? getBackupSlotForHour(tiNow.tm_hour) : "slot_sang";
  out["cloudInProgress"] = (bool)cloudBackupInProgress;
  out["lastCloudStatus"] = getCloudBackupStatus();

  const char* slotNames[7] = {"slot_sang", "slot_trua", "slot_toi", "slot_dem", "daily_chan", "daily_le", "weekly"};
  const char* typeNames[2] = {"plain", "cloud"};

  for (int ti = 0; ti < 2; ti++) {
    const char* tp = typeNames[ti];
    JsonObject dstType = out[tp].to<JsonObject>();
    JsonObject srcType = meta[tp].is<JsonObject>() ? meta[tp].as<JsonObject>() : JsonObject();
    for (int si = 0; si < 7; si++) {
      const char* sl = slotNames[si];
      String fp = String("/backups/") + tp + "/" + sl + ".json";
      bool exists = sdCardMounted && SD_MMC.exists(fp);
      uint32_t fsz = 0;
      if (exists) {
        File f = SD_MMC.open(fp, FILE_READ);
        if (f) { fsz = (uint32_t)f.size(); f.close(); }
      }
      if (!exists && srcType.isNull()) continue;
      if (!exists) continue;
      JsonObject slotObj = dstType[sl].to<JsonObject>();
      slotObj["exists"] = true;
      slotObj["size"] = fsz;
      if (!srcType.isNull() && srcType[sl].is<JsonObject>()) {
        JsonObject m = srcType[sl].as<JsonObject>();
        slotObj["savedAt"] = m["savedAt"] | "";
        slotObj["epoch"] = m["epoch"] | 0;
        if (!m["partsCount"].isNull()) slotObj["partsCount"] = m["partsCount"] | 0;
        if (!m["boxesCount"].isNull()) slotObj["boxesCount"] = m["boxesCount"] | 0;
      } else {
        slotObj["savedAt"] = "";
        slotObj["epoch"] = 0;
      }
    }
  }

  String res;
  serializeJson(out, res);
  return res;
}

inline void processPendingCloudBackupWrite() {
  // Kiểm tra lịch tự động kéo Cloud -> SD trên Core 1 (để không đụng SD_MMC từ Core 0)
  static unsigned long lastScheduleCheckMs = 0;
  static unsigned long lastAutoTriggerMs = 0;
  static const unsigned long startupMs = millis();
  unsigned long now = millis();
  if (sdCardMounted && !isOtaUpdating && !pendingCloudBackupReady && !cloudBackupInProgress && !cloudBackupRequestNow) {
    if ((now - startupMs >= 45000UL) && (now - lastScheduleCheckMs >= 30000UL)) {
      lastScheduleCheckMs = now;
      if (lastAutoTriggerMs == 0 || (now - lastAutoTriggerMs >= 180000UL)) {
        String isoChk;
        uint32_t epChk = 0;
        struct tm tiChk;
        if (formatBackupIsoAndEpoch(isoChk, epChk, tiChk)) {
          char dBuf[16];
          snprintf(dBuf, sizeof(dBuf), "%04d-%02d-%02d",
                   tiChk.tm_year + 1900, tiChk.tm_mon + 1, tiChk.tm_mday);
          String datePref(dBuf);
          String curSlot = getBackupSlotForHour(tiChk.tm_hour);
          String curStamp = datePref + "_" + curSlot;
          if (curStamp != lastAutoCloudSlotStamp) {
            if (hasBackupForDateSlot("cloud", datePref, curSlot)) {
              lastAutoCloudSlotStamp = curStamp;
            } else {
              lastAutoTriggerMs = now;
              cloudBackupRequestNow = true;
            }
          }
        }
      }
    }
  }

  if (!pendingCloudBackupReady) return;

  uint8_t* buf = nullptr;
  size_t len = 0;
  String slot, isoStr;
  uint32_t epoch = 0;

  if (!backupHandoffMutex) {
    if (pendingCloudBackupReady) {
      buf = pendingCloudBackupBuf;
      len = pendingCloudBackupLen;
      slot = pendingCloudBackupSlot;
      isoStr = pendingCloudBackupIso;
      epoch = pendingCloudBackupEpoch;
      pendingCloudBackupBuf = nullptr;
      pendingCloudBackupLen = 0;
      pendingCloudBackupReady = false;
    }
  } else if (xSemaphoreTake(backupHandoffMutex, pdMS_TO_TICKS(100)) == pdTRUE) {
    if (pendingCloudBackupReady) {
      buf = pendingCloudBackupBuf;
      len = pendingCloudBackupLen;
      slot = pendingCloudBackupSlot;
      isoStr = pendingCloudBackupIso;
      epoch = pendingCloudBackupEpoch;
      pendingCloudBackupBuf = nullptr;
      pendingCloudBackupLen = 0;
      pendingCloudBackupReady = false;
    }
    xSemaphoreGive(backupHandoffMutex);
  } else {
    return;
  }

  if (!buf || len == 0 || !sdCardMounted) {
    if (buf) free(buf);
    setCloudBackupStatus("Lỗi: Thẻ SD không sẵn sàng");
    cloudBackupInProgress = false;
    firebaseBackupsDirtyFlag = true;
    return;
  }

  uint64_t totalB = SD_MMC.totalBytes();
  uint64_t usedB = SD_MMC.usedBytes();
  if (totalB > 0 && (totalB <= usedB || (totalB - usedB) < (uint64_t)len + 65536ULL)) {
    free(buf);
    setCloudBackupStatus("Lỗi: Thẻ SD không đủ dung lượng");
    cloudBackupInProgress = false;
    firebaseBackupsDirtyFlag = true;
    return;
  }

  stopGifPlayer();
  ensureBackupDirsOnSD();

  String tmpPath = "/backups/cloud/" + slot + ".tmp";
  String finalPath = "/backups/cloud/" + slot + ".json";
  if (SD_MMC.exists(tmpPath)) SD_MMC.remove(tmpPath);

  bool ok = false;
  File f = SD_MMC.open(tmpPath, FILE_WRITE);
  if (f) {
    size_t written = 0;
    const size_t chunkSz = 4096;
    ok = true;
    while (written < len) {
      size_t n = (len - written > chunkSz) ? chunkSz : (len - written);
      size_t w = f.write(buf + written, n);
      if (w != n) {
        ok = false;
        break;
      }
      written += w;
      esp_task_wdt_reset();
    }
    f.close();
  }
  free(buf);

  if (ok && atomicRenameOnSD(tmpPath, finalPath)) {
    struct tm ti;
    String curIso;
    uint32_t curEp = 0;
    formatBackupIsoAndEpoch(curIso, curEp, ti);
    if (isoStr.length() == 0) isoStr = curIso;
    if (epoch == 0) epoch = curEp;

    recordBackupSlotMeta("cloud", slot.c_str(), (uint32_t)len, -1, -1, isoStr, epoch);
    rotateLongTermBackupsOnSD("cloud", finalPath, (uint32_t)len, ti, epoch, -1, -1, isoStr);
    if (isoStr.length() >= 10) {
      lastAutoCloudSlotStamp = isoStr.substring(0, 10) + "_" + slot;
    }
    setCloudBackupStatus("OK (" + slot + ", " + String((unsigned long)(len / 1024)) + " KB)");
    Serial.printf("[SD-BACKUP] Da luu Cloud backup %s (%u bytes)\n", finalPath.c_str(), (unsigned int)len);
  } else {
    SD_MMC.remove(tmpPath);
    setCloudBackupStatus("Lỗi ghi thẻ SD");
    Serial.println("[SD-BACKUP] Loi ghi file Cloud backup vao SD!");
  }

  cloudBackupInProgress = false;
  firebaseBackupsDirtyFlag = true;
}

#endif