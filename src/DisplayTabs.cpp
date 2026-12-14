#include "DisplayTabs.h"
#include "DeviceCore.h"
#include "Device.h"
#include "WeatherClient.h"
#include "SleepLogger.h"
#include "Storage.h"

void drawDashboard(
    int hour, int min, int sec,
    bool wifiOk, bool radarPresent, uint16_t radarDistCm, int countdownSec,
    int currentBr, int targetBr,
    bool fanOn,
    const WeatherInfo& w,
    const char* modeName, bool isManual, bool autoEnabled,
    const SystemSettings& cfg, bool fftAutoEn, bool isSleeping)
{
  const uint16_t topBg  = UiCol::TOP;
  const uint16_t cardBg = UiCol::CARD;
  const uint16_t border = UiCol::BORDER;
  const uint16_t divCol = UiCol::DIVIDER;

  bool firstDraw = !uiCache.initialized;
  lcd.startWrite();

  if (firstDraw) {
    lcd.fillScreen(UiCol::BG);
    lcd.fillRect(0, 0, 320, 28, topBg);
    lcd.drawFastHLine(0, 28, 320, divCol);

    // Chấm chỉ trang vuốt: Thời tiết | Chính | FFT (X = 222, 232, 242)
    lcd.fillCircle(222, 14, 2, UiCol::TEXT_MUTE);
    lcd.fillCircle(232, 14, 3, UiCol::CYAN_AC);
    lcd.fillCircle(242, 14, 2, UiCol::TEXT_MUTE);

    // Nút [ CÀI ĐẶT ] duy nhất ở góc phải Top Bar (X = 252..315, Y = 3..24)
    lcd.fillRoundRect(252, 3, 63, 22, 5, UiCol::TILE_OFF);
    lcd.drawRoundRect(252, 3, 63, 22, 5, uiRgb(45, 110, 145));
    useVnFont();
    lcd.setTextColor(UiCol::TEXT_PRI, UiCol::TILE_OFF);
    lcd.drawCenterString("CÀI ĐẶT", 283, 7);

    // Khung Card Trái (Đèn & Quạt & Radar, X=6..170, Y=33..166)
    lcd.fillRoundRect(6, 33, 164, 133, 8, cardBg);
    lcd.drawRoundRect(6, 33, 164, 133, 8, border);
    useVnFont();
    lcd.setTextColor(UiCol::TEXT_SEC, cardBg);
    lcd.drawString("ĐÈN & QUẠT", 12, 37);
    lcd.drawFastHLine(12, 51, 152, divCol);
    lcd.drawFastHLine(12, 108, 152, divCol);

    // Khung Card Phải (Phòng ngủ & Thời tiết, X=176..314, Y=33..166)
    lcd.fillRoundRect(176, 33, 138, 133, 8, cardBg);
    lcd.drawRoundRect(176, 33, 138, 133, 8, border);
    lcd.drawFastHLine(182, 51, 126, divCol);
  }

  // 1. TOP BAR: WiFi, Đồng hồ, Trạng thái Radar
  bool anyCrash = isCrashResetCode(bedResetReason) || (fftHealthOnline && isCrashResetCode(lastFftHealth.resetReason));
  if (firstDraw || wifiOk != uiCache.wifiOk || anyCrash != uiCache.anyCrash) {
    lcd.fillRect(2, 4, 34, 20, topBg);
    uint16_t wfCol = anyCrash ? UiCol::WARN_AC : (wifiOk ? UiCol::EMER_AC : UiCol::ROSE_AC);
    lcd.fillCircle(8, 14, 3, wfCol);
    useVnFont();
    lcd.setTextColor(wfCol, topBg);
    lcd.drawString("WF", 14, 7);
    uiCache.wifiOk = wifiOk;
    uiCache.anyCrash = anyCrash;
  }

  if (firstDraw || hour != uiCache.hour || min != uiCache.min || sec != uiCache.sec) {
    char timeStr[12];
    if (hour >= 0) snprintf(timeStr, sizeof(timeStr), "%02d:%02d:%02d", hour, min, sec);
    else snprintf(timeStr, sizeof(timeStr), "--:--:--");

    lcd.fillRect(36, 3, 104, 22, topBg);
    useMonoFont(2);
    lcd.setTextColor(UiCol::TEXT_PRI, topBg);
    lcd.drawCenterString(timeStr, 88, 6);
    uiCache.hour = hour;
    uiCache.min = min;
    uiCache.sec = sec;
  }

  uint16_t roundedDist = (radarDistCm / 5) * 5;
  if (firstDraw || radarPresent != uiCache.radarPresent || roundedDist != uiCache.radarDistCm || isSleeping != uiCache.isSleeping) {
    uint16_t pBg = UiCol::INSET, pBrd = UiCol::BORDER, pTxt = UiCol::TEXT_MUTE, pDot = UiCol::TEXT_MUTE;
    char rBuf[16];
    if (isSleeping) {
      pBg = UiCol::VIOLET_BG; pBrd = UiCol::VIOLET_AC; pTxt = UiCol::TEXT_PRI; pDot = UiCol::VIOLET_AC;
      snprintf(rBuf, sizeof(rBuf), "NGỦ");
    } else if (radarPresent) {
      pBg = UiCol::EMER_BG; pBrd = UiCol::EMER_AC; pTxt = UiCol::TEXT_PRI; pDot = UiCol::EMER_AC;
      if (radarDistCm == 0) snprintf(rBuf, sizeof(rBuf), "<75cm");
      else snprintf(rBuf, sizeof(rBuf), "%ucm", radarDistCm);
    } else {
      if (radarDistCm > 0 && radarDistCm < 999) snprintf(rBuf, sizeof(rBuf), "%u", radarDistCm);
      else snprintf(rBuf, sizeof(rBuf), "TRỐNG");
    }
    lcd.fillRoundRect(142, 4, 70, 20, 5, pBg);
    lcd.drawRoundRect(142, 4, 70, 20, 5, pBrd);
    lcd.fillCircle(150, 14, 3, pDot);
    useVnFont();
    lcd.setTextColor(pTxt, pBg);
    lcd.drawString(rBuf, 156, 7);
    uiCache.radarPresent = radarPresent;
    uiCache.radarDistCm = roundedDist;
    uiCache.isSleeping = isSleeping;
  }

  // 2. CARD TRÁI: SLIDER ĐỘ SÁNG + QUẠT + AUTO + TRẠNG THÁI
  bool isLampOn = (targetBr > 0 || currentBr > 0);
  if (firstDraw || currentBr != uiCache.currentBr || isLampOn != uiCache.isLampOn) {
    int percent = map(currentBr, 0, MAX_BRIGHTNESS, 0, 100);
    lcd.fillRect(88, 36, 78, 14, cardBg);
    useVnFont();
    char pctStr[16];
    if (isLampOn) {
      snprintf(pctStr, sizeof(pctStr), "%d%%", percent);
      lcd.setTextColor(UiCol::AMBER_AC, cardBg);
    } else {
      snprintf(pctStr, sizeof(pctStr), "TẮT");
      lcd.setTextColor(UiCol::TEXT_MUTE, cardBg);
    }
    lcd.drawRightString(pctStr, 164, 37);

    const int barX = 12, barY = 56, barW = 152, barH = 18;
    lcd.fillRoundRect(barX, barY, barW, barH, 5, UiCol::INSET);
    lcd.drawRoundRect(barX, barY, barW, barH, 5, UiCol::BORDER);
    int innerW = barW - 4;
    int fillW = map(currentBr, 0, MAX_BRIGHTNESS, 0, innerW);
    if (fillW > 0) {
      uint16_t fillCol = (currentBr <= cfg.nightModeBr) ? UiCol::NIGHT_BAR : UiCol::AMBER_BAR;
      lcd.fillRoundRect(barX + 2, barY + 2, fillW, barH - 4, 3, fillCol);
      if (fillW >= 6) {
        lcd.fillRoundRect(barX + 2 + fillW - 4, barY + 2, 4, barH - 4, 2, UiCol::TEXT_PRI);
      }
    }
    uiCache.currentBr = currentBr;
  }

  // Ba nút tương tác nhanh trên Card Trái: [QUẠT] [AUTO] [TẠM]
  if (firstDraw || fanOn != uiCache.fanOn) {
    uint16_t fBg  = fanOn ? UiCol::SKY_BG : UiCol::TILE_OFF;
    uint16_t fBrd = fanOn ? UiCol::SKY_AC : UiCol::BORDER;
    uint16_t fTxt = fanOn ? UiCol::TEXT_PRI : UiCol::TEXT_MUTE;
    lcd.fillRoundRect(12, 80, 48, 23, 5, fBg);
    lcd.drawRoundRect(12, 80, 48, 23, 5, fBrd);
    lcd.fillCircle(19, 91, 2, fanOn ? UiCol::SKY_AC : UiCol::TEXT_MUTE);
    useVnFont();
    lcd.setTextColor(fTxt, fBg);
    lcd.drawString("QUẠT", 24, 84);
  }

  if (firstDraw || autoEnabled != uiCache.autoModeEnabled) {
    uint16_t aBg  = autoEnabled ? UiCol::EMER_BG : UiCol::ROSE_BG;
    uint16_t aBrd = autoEnabled ? UiCol::EMER_AC : UiCol::ROSE_AC;
    lcd.fillRoundRect(64, 80, 50, 23, 5, aBg);
    lcd.drawRoundRect(64, 80, 50, 23, 5, aBrd);
    useVnFont();
    lcd.setTextColor(UiCol::TEXT_PRI, aBg);
    lcd.drawCenterString("AUTO", 89, 84);
  }

  if (firstDraw || bedTempManual != uiCache.bedTempManual) {
    uint16_t tBg  = bedTempManual ? UiCol::AMBER_BG : UiCol::TILE_OFF;
    uint16_t tBrd = bedTempManual ? UiCol::AMBER_AC : UiCol::BORDER;
    uint16_t tTxt = bedTempManual ? UiCol::AMBER_AC : UiCol::TEXT_MUTE;
    lcd.fillRoundRect(118, 80, 46, 23, 5, tBg);
    lcd.drawRoundRect(118, 80, 46, 23, 5, tBrd);
    useVnFont();
    lcd.setTextColor(tTxt, tBg);
    lcd.drawCenterString("TẠM", 141, 84);
  }

  bool curMusicActive = fftNodeOnline && lastFftTelemetry.isVisualizerActive && (lastFftTelemetry.infoLine1[0] != '\0');
  char curTrack[48] = "";
  if (curMusicActive) {
    snprintf(curTrack, sizeof(curTrack), "Nhạc: %.18s", lastFftTelemetry.infoLine1);
  }

  bool modeChanged = firstDraw || (isManual != uiCache.isManual) ||
                     (autoEnabled != uiCache.autoModeEnabled) ||
                     (bedTempManual != uiCache.bedTempManual) ||
                     (countdownSec != uiCache.countdownSec) ||
                     (uiCache.modeName == nullptr) || (strcmp(modeName, uiCache.modeName) != 0) ||
                     (curMusicActive != uiCache.musicActive) ||
                     (curMusicActive && strncmp(curTrack, uiCache.trackName, sizeof(uiCache.trackName)) != 0);
  if (modeChanged) {
    lcd.fillRect(10, 111, 156, 51, cardBg);
    useVnFont();

    if (!autoEnabled) {
      lcd.setTextColor(UiCol::WARN_AC, cardBg);
      lcd.drawString("Thủ công (Tắt Auto)", 12, 113);
    } else if (bedTempManual) {
      lcd.setTextColor(UiCol::AMBER_AC, cardBg);
      lcd.drawString("Thủ công tạm (Khóa 1h)", 12, 113);
    } else {
      lcd.setTextColor(UiCol::TEXT_PRI, cardBg);
      lcd.drawString(modeName, 12, 113);
    }

    char subInfo[56];
    if (countdownSec >= 0) {
      lcd.setTextColor(UiCol::ROSE_AC, cardBg);
      snprintf(subInfo, sizeof(subInfo), "Vắng -> Tắt sau: %ds", countdownSec);
    } else {
      lcd.setTextColor(UiCol::TEXT_SEC, cardBg);
      snprintf(subInfo, sizeof(subInfo), "Radar <=%ucm · %us", cfg.radarMaxDistCm, cfg.radarOffDelaySec);
    }
    lcd.drawString(subInfo, 12, 129);

    if (curMusicActive) {
      lcd.setTextColor(UiCol::CYAN_AC, cardBg);
      lcd.drawString(curTrack, 12, 145);
    } else {
      char curfewStr[44];
      snprintf(curfewStr, sizeof(curfewStr), "Ngủ %02d:%02d - Dậy %02d:%02d",
               cfg.curfewHour, cfg.curfewMin, cfg.wakeHour, cfg.wakeMin);
      lcd.setTextColor(UiCol::TEXT_MUTE, cardBg);
      lcd.drawString(curfewStr, 12, 145);
    }

    uiCache.isManual = isManual;
    uiCache.modeName = modeName;
    uiCache.countdownSec = countdownSec;
    uiCache.musicActive = curMusicActive;
    snprintf(uiCache.trackName, sizeof(uiCache.trackName), "%s", curTrack);
  }

  // 3. CARD PHẢI: PHÒNG NGỦ (SHT45 + SCD40 + VEML7700) + THỜI TIẾT (CHẠM MỞ TAB 5)
  int curPeriod = getDayPeriod(hour);
  uint8_t rainAlert = getUpcomingRainAlertPct(w);
  bool roomValid = fftEnvOnline &&
                   lastFftEnvMs > 0 &&
                   (int32_t)(millis() - lastFftEnvMs) < (int32_t)ESPNOW_ENV_TIMEOUT_MS &&
                   (lastFftEnv.roomTempX10 != -32768 || lastFftEnv.co2Ppm > 0 || roomLuxValid);
  int curRoomHumInt = (lastFftEnv.roomHumX10 != 0xFFFF) ? (int)roundf(lastFftEnv.roomHumX10 / 10.0f) : -1;
  int32_t curLuxInt = roomLuxValid ? (int32_t)lroundf(max(0.0f, roomAmbientLux)) : -1;

  if (firstDraw || roomValid != uiCache.roomValid) {
    lcd.fillRect(180, 35, 130, 15, cardBg);
    useVnFont();
    lcd.setTextColor(roomValid ? UiCol::CYAN_AC : UiCol::AMBER_AC, cardBg);
    lcd.drawString(roomValid ? "PHÒNG NGỦ" : "THỜI TIẾT", 182, 37);
    lcd.setTextColor(UiCol::TEXT_MUTE, cardBg);
    lcd.drawRightString(">", 308, 37);
  }

  if (roomValid) {
    bool cardReset = firstDraw || !uiCache.roomValid;
    if (cardReset) {
      lcd.fillRect(178, 53, 134, 110, cardBg);
      lcd.drawFastHLine(182, 102, 126, divCol);
    }

    if (cardReset || w.valid != uiCache.weatherValid ||
        (w.valid && w.weatherCode != uiCache.weatherCode) ||
        (!w.valid && curPeriod != uiCache.dayPeriod)) {
      if (w.valid) {
        drawWeatherConditionIcon(280, 54, w.weatherCode, cardBg);
      } else {
        drawDayPeriodIcon(280, 54, hour, cardBg);
      }
    }

    bool hasTempNow = (lastFftEnv.roomTempX10 != -32768);
    bool hasTempPrev = (uiCache.roomTempX10 != -32768);
    bool tempPresenceChanged = cardReset || (hasTempNow != hasTempPrev);
    if (tempPresenceChanged || (hasTempNow && lastFftEnv.roomTempX10 != uiCache.roomTempX10)) {
      lcd.fillRect(180, 54, 98, 28, cardBg);
      if (hasTempNow) {
        char tempBuf[16];
        snprintf(tempBuf, sizeof(tempBuf), "%.1fC", lastFftEnv.roomTempX10 / 10.0f);
        useMonoFont(2);
        lcd.setTextColor(UiCol::AMBER_AC, cardBg);
        lcd.drawString(tempBuf, 182, 59);
      } else {
        useVnFont();
        lcd.setTextColor(UiCol::TEXT_SEC, cardBg);
        lcd.drawString("Đọc SHT45...", 182, 60);
      }
    }

    if (cardReset || tempPresenceChanged || (hasTempNow && curRoomHumInt != uiCache.roomHumInt) || curLuxInt != uiCache.roomLuxInt) {
      lcd.fillRect(180, 84, 130, 16, cardBg);
      useVnFont();
      char humBuf[36];
      if (curRoomHumInt >= 0 && curLuxInt >= 0) {
        if (curLuxInt >= 1000) snprintf(humBuf, sizeof(humBuf), "Ẩm %d%% · %.1fkLx", curRoomHumInt, curLuxInt / 1000.0f);
        else snprintf(humBuf, sizeof(humBuf), "Ẩm %d%% · %ld Lx", curRoomHumInt, (long)curLuxInt);
      } else if (curRoomHumInt >= 0) {
        snprintf(humBuf, sizeof(humBuf), "Độ ẩm: %d%%", curRoomHumInt);
      } else if (curLuxInt >= 0) {
        if (curLuxInt >= 1000) snprintf(humBuf, sizeof(humBuf), "Ánh sáng: %.1fkLx", curLuxInt / 1000.0f);
        else snprintf(humBuf, sizeof(humBuf), "Ánh sáng: %ld Lx", (long)curLuxInt);
      } else {
        snprintf(humBuf, sizeof(humBuf), "Ẩm: --%% · -- Lx");
      }
      lcd.setTextColor(UiCol::SKY_AC, cardBg);
      lcd.drawString(humBuf, 182, 85);
    }

    if (cardReset || w.valid != uiCache.weatherValid || w.lastUpdate != uiCache.weatherLastUpdate) {
      lcd.fillRect(180, 106, 130, 17, cardBg);
      useVnFont();
      char outBuf[36];
      if (w.valid) {
        snprintf(outBuf, sizeof(outBuf), "Ngoài: %.0f°C · M:%d%%", w.temp, (int)w.rainProb);
        lcd.setTextColor(UiCol::TEXT_SEC, cardBg);
      } else {
        snprintf(outBuf, sizeof(outBuf), "Ngoài: đang tải...");
        lcd.setTextColor(UiCol::TEXT_MUTE, cardBg);
      }
      lcd.drawString(outBuf, 182, 108);
    }

    bool needPillRedraw = cardReset || (rainAlert != uiCache.rainAlertPct) ||
                          (rainAlert < 70 && lastFftEnv.co2Ppm != uiCache.roomCo2);
    if (needPillRedraw) {
      useVnFont();
      if (rainAlert >= 70) {
        lcd.fillRoundRect(182, 128, 126, 30, 6, UiCol::SKY_BG);
        lcd.drawRoundRect(182, 128, 126, 30, 6, UiCol::SKY_AC);
        char alertBuf[28];
        snprintf(alertBuf, sizeof(alertBuf), "SẮP MƯA %u%%!", rainAlert);
        lcd.setTextColor(UiCol::TEXT_PRI, UiCol::SKY_BG);
        lcd.drawCenterString(alertBuf, 245, 136);
      } else {
        uint16_t co2Bg  = UiCol::EMER_BG;
        uint16_t co2Brd = UiCol::EMER_AC;
        uint16_t co2Txt = UiCol::TEXT_PRI;
        char co2Buf[28];
        if (lastFftEnv.co2Ppm == 0) {
          co2Bg = UiCol::INSET; co2Brd = UiCol::BORDER; co2Txt = UiCol::TEXT_SEC;
          snprintf(co2Buf, sizeof(co2Buf), "CO2: đang đo...");
        } else if (lastFftEnv.co2Ppm >= 1200) {
          co2Bg = UiCol::ROSE_BG; co2Brd = UiCol::ROSE_AC;
          snprintf(co2Buf, sizeof(co2Buf), "CO2: %u ppm!", (unsigned int)lastFftEnv.co2Ppm);
        } else if (lastFftEnv.co2Ppm >= 800) {
          co2Bg = UiCol::WARN_BG; co2Brd = UiCol::WARN_AC;
          snprintf(co2Buf, sizeof(co2Buf), "CO2: %u ppm", (unsigned int)lastFftEnv.co2Ppm);
        } else {
          snprintf(co2Buf, sizeof(co2Buf), "CO2: %u ppm", (unsigned int)lastFftEnv.co2Ppm);
        }
        lcd.fillRoundRect(182, 128, 126, 30, 6, co2Bg);
        lcd.drawRoundRect(182, 128, 126, 30, 6, co2Brd);
        lcd.setTextColor(co2Txt, co2Bg);
        lcd.drawCenterString(co2Buf, 245, 136);
      }
    }

    uiCache.roomValid = true;
    uiCache.roomTempX10 = lastFftEnv.roomTempX10;
    uiCache.roomHumX10 = lastFftEnv.roomHumX10;
    uiCache.roomHumInt = curRoomHumInt;
    uiCache.roomCo2 = lastFftEnv.co2Ppm;
    uiCache.roomLuxInt = curLuxInt;
    uiCache.weatherValid = w.valid;
    uiCache.weatherCode = w.weatherCode;
    uiCache.weatherLastUpdate = w.lastUpdate;
    uiCache.rainAlertPct = rainAlert;
    uiCache.dayPeriod = curPeriod;
  } else if (firstDraw || uiCache.roomValid ||
             w.valid != uiCache.weatherValid ||
             w.lastUpdate != uiCache.weatherLastUpdate ||
             rainAlert != uiCache.rainAlertPct ||
             curPeriod != uiCache.dayPeriod)
  {
    lcd.fillRect(178, 53, 134, 110, cardBg);
    if (w.valid) {
      drawWeatherConditionIcon(280, 54, w.weatherCode, cardBg);

      char tempBuf[16];
      snprintf(tempBuf, sizeof(tempBuf), "%.1fC", w.temp);
      useMonoFont(2);
      lcd.setTextColor(UiCol::AMBER_AC, cardBg);
      lcd.drawString(tempBuf, 182, 59);

      useVnFont();
      char humBuf[28];
      snprintf(humBuf, sizeof(humBuf), "Độ ẩm: %d%%", w.humidity);
      lcd.setTextColor(UiCol::SKY_AC, cardBg);
      lcd.drawString(humBuf, 182, 85);

      lcd.drawFastHLine(182, 102, 126, divCol);
      char rainBuf[32];
      if (w.rainMm > 0.0f) {
        snprintf(rainBuf, sizeof(rainBuf), "Mưa: %.1f mm", w.rainMm);
        lcd.setTextColor(UiCol::ROSE_AC, cardBg);
      } else if (w.rainProb > 0) {
        snprintf(rainBuf, sizeof(rainBuf), "Xác suất mưa: %d%%", w.rainProb);
        lcd.setTextColor(UiCol::SKY_AC, cardBg);
      } else {
        snprintf(rainBuf, sizeof(rainBuf), "Mưa: 0%% (Khô ráo)");
        lcd.setTextColor(UiCol::TEXT_SEC, cardBg);
      }
      lcd.drawString(rainBuf, 182, 108);

      if (rainAlert >= 70) {
        lcd.fillRoundRect(182, 128, 126, 30, 6, UiCol::SKY_BG);
        lcd.drawRoundRect(182, 128, 126, 30, 6, UiCol::SKY_AC);
        char alertBuf[28];
        snprintf(alertBuf, sizeof(alertBuf), "SẮP MƯA %u%%!", rainAlert);
        lcd.setTextColor(UiCol::TEXT_PRI, UiCol::SKY_BG);
        lcd.drawCenterString(alertBuf, 245, 136);
      } else {
        lcd.fillRoundRect(182, 128, 126, 30, 6, UiCol::INSET);
        lcd.drawRoundRect(182, 128, 126, 30, 6, UiCol::BORDER);
        lcd.setTextColor(UiCol::EMER_AC, UiCol::INSET);
        lcd.drawCenterString(getWeatherDesc(w.weatherCode), 245, 136);
      }
    } else {
      drawDayPeriodIcon(280, 54, hour, cardBg);
      useVnFont();
      lcd.setTextColor(UiCol::TEXT_SEC, cardBg);
      lcd.drawString("Đang tải dữ liệu", 182, 62);
      lcd.setTextColor(UiCol::TEXT_MUTE, cardBg);
      lcd.drawString("thời tiết...", 182, 79);
    }
    uiCache.roomValid = false;
    uiCache.roomTempX10 = -32768;
    uiCache.roomHumX10 = 0xFFFF;
    uiCache.roomHumInt = -1;
    uiCache.roomLuxInt = -1;
    uiCache.roomCo2 = 0;
    uiCache.weatherValid = w.valid;
    uiCache.weatherCode = w.weatherCode;
    uiCache.weatherLastUpdate = w.lastUpdate;
    uiCache.rainAlertPct = rainAlert;
    uiCache.dayPeriod = curPeriod;
  }

  // 4. VẼ 5 NÚT BẤM NHANH Ở HÀNG ĐÁY (ĐỘNG THEO NVS DASHBOARD SLOTS)
  bool slotsChanged = false;
  for (int i = 0; i < 5; i++) {
    if (dashboardSlots[i] != uiCache.cachedSlots[i]) {
      slotsChanged = true;
      uiCache.cachedSlots[i] = dashboardSlots[i];
    }
  }

  bool isFftOn = lastFftTelemetry.isMatrixOn;
  bool curFftAuto = fftAutoEn;
  bool curNightLamp = isLampOn && (targetBr <= cfg.nightModeBr + 5);
  if (firstDraw || isLampOn != uiCache.isLampOn || fanOn != uiCache.fanOn || isFftOn != uiCache.isFftOn ||
      autoEnabled != uiCache.autoModeEnabled || bedTempManual != uiCache.bedTempManual ||
      curFftAuto != uiCache.fftAutoEnabled || curNightLamp != uiCache.isNightMode || slotsChanged) {
    for (int s = 0; s < 5; s++) {
      drawDashboardSlot(s, dashboardSlots[s], isLampOn, fanOn, isFftOn, autoEnabled, curFftAuto, curNightLamp);
    }
    uiCache.isLampOn = isLampOn;
    uiCache.fanOn = fanOn;
    uiCache.isFftOn = isFftOn;
    uiCache.autoModeEnabled = autoEnabled;
    uiCache.bedTempManual = bedTempManual;
    uiCache.fftAutoEnabled = curFftAuto;
    uiCache.isNightMode = curNightLamp;
  }

  uiCache.initialized = true;
  lcd.endWrite();
}


void drawSettingsTab(const SystemSettings& cfg, uint16_t liveRadarDistCm, bool radarPresent, bool fftAutoEn, bool fanOn, const char* fanReason) {
  const uint16_t topBg  = UiCol::TOP;
  const uint16_t rowBg  = UiCol::CARD;
  const uint16_t selBg  = UiCol::SEL_BG;
  (void)fanReason;

  lcd.startWrite();
  if (settingsDirtyRedraw) {
    lcd.fillScreen(UiCol::BG);

    lcd.fillRect(0, 0, 320, 28, topBg);
    lcd.drawFastHLine(0, 28, 320, UiCol::DIVIDER);

    // 4 Sub-tabs ở Top Bar: [ĐÈN] [FFT] [T.ĐỘNG] [HỆ THỐNG]
    struct SubTabMeta { int x; int w; const char* txt; };
    const SubTabMeta tabs[4] = {
      {4,   44, "ĐÈN"},
      {51,  42, "FFT"},
      {96,  60, "T.ĐỘNG"},
      {159, 72, "HỆ THỐNG"}
    };
    useVnFont();
    for (int t = 0; t < 4; t++) {
      bool act = (settingsSubTab == t);
      uint16_t bg  = act ? selBg : UiCol::TILE_OFF;
      uint16_t brd = act ? UiCol::SKY_AC : UiCol::BORDER;
      lcd.fillRoundRect(tabs[t].x, 3, tabs[t].w, 22, 5, bg);
      lcd.drawRoundRect(tabs[t].x, 3, tabs[t].w, 22, 5, brd);
      lcd.setTextColor(act ? UiCol::TEXT_PRI : UiCol::TEXT_SEC, bg);
      lcd.drawCenterString(tabs[t].txt, tabs[t].x + tabs[t].w / 2, 7);
    }

    if (settingsSubTab == 3) {
      // Sub-tab 3: HỆ THỐNG (IR, Giám sát, SD card, Reset Bedlight / LED FFT, IP)
      bool anyCrash = isCrashResetCode(bedResetReason) || (fftHealthOnline && isCrashResetCode(lastFftHealth.resetReason));

      // Nút [ HỌC PHÍM IR ] (X=6..156, Y=36..96)
      lcd.fillRoundRect(6, 36, 150, 60, 7, UiCol::CARD);
      lcd.drawRoundRect(6, 36, 150, 60, 7, UiCol::CYAN_AC);
      lcd.setTextColor(UiCol::TEXT_PRI, UiCol::CARD);
      lcd.drawCenterString("HỌC PHÍM IR", 81, 47);
      lcd.setTextColor(UiCol::TEXT_SEC, UiCol::CARD);
      lcd.drawCenterString("30 phím Remote", 81, 67);

      // Nút [ GIÁM SÁT 2 ESP32 ] (X=164..314, Y=36..96)
      uint16_t hBrd = anyCrash ? UiCol::WARN_AC : UiCol::EMER_AC;
      lcd.fillRoundRect(164, 36, 150, 60, 7, UiCol::CARD);
      lcd.drawRoundRect(164, 36, 150, 60, 7, hBrd);
      lcd.setTextColor(UiCol::TEXT_PRI, UiCol::CARD);
      lcd.drawCenterString("GIÁM SÁT 2 ESP32", 239, 47);
      lcd.setTextColor(anyCrash ? UiCol::WARN_AC : UiCol::TEXT_SEC, UiCol::CARD);
      lcd.drawCenterString("Heap · Wi-Fi · Log", 239, 67);

      // Nút [ THÁO / ĐỌC THẺ SD ] (X=6..314, Y=102..142)
      uint16_t sdBg  = sdCardMounted ? UiCol::WARN_BG : UiCol::CYAN_BG;
      uint16_t sdBrd = sdCardMounted ? UiCol::WARN_AC : UiCol::CYAN_AC;
      lcd.fillRoundRect(6, 102, 308, 40, 7, sdBg);
      lcd.drawRoundRect(6, 102, 308, 40, 7, sdBrd);
      lcd.setTextColor(UiCol::TEXT_PRI, sdBg);
      lcd.drawString(sdCardMounted ? "THÁO THẺ SD" : "ĐỌC LẠI THẺ SD", 18, 114);
      lcd.setTextColor(sdCardMounted ? UiCol::WARN_AC : UiCol::CYAN_AC, sdBg);
      lcd.drawRightString(sdCardMounted ? "SD_MMC: ĐANG GẮN" : "SD_MMC: ĐÃ THÁO", 302, 114);

      // Hàng 2 nút Hold-1s: [ RST BEDLIGHT ] & [ RST LED FFT ] (Y=148..194)
      drawRstButton(0);
      drawFftRstButton(0);

      // Dải thông tin Wi-Fi IP + Nút [ < CHÍNH ] (Y=200..234)
      lcd.fillRoundRect(6, 200, 228, 34, 6, UiCol::INSET);
      lcd.drawRoundRect(6, 200, 228, 34, 6, UiCol::BORDER);
      char ipLine[48];
      if (WiFi.status() == WL_CONNECTED) {
        snprintf(ipLine, sizeof(ipLine), "IP: %s · %ddBm", WiFi.localIP().toString().c_str(), WiFi.RSSI());
        lcd.setTextColor(UiCol::TEXT_SEC, UiCol::INSET);
      } else {
        snprintf(ipLine, sizeof(ipLine), "WiFi: Đang mất kết nối");
        lcd.setTextColor(UiCol::ROSE_AC, UiCol::INSET);
      }
      lcd.drawCenterString(ipLine, 120, 210);

      lcd.fillRoundRect(240, 200, 74, 34, 6, UiCol::TILE_OFF);
      lcd.drawRoundRect(240, 200, 74, 34, 6, UiCol::BORDER);
      lcd.setTextColor(UiCol::TEXT_PRI, UiCol::TILE_OFF);
      lcd.drawCenterString("< CHÍNH", 277, 210);
    } else {
      const char* labels[5];
      char values[5][44];
      if (settingsSubTab == 0) {
        labels[0] = "1. K/cách Radar BẬT:";
        labels[1] = "2. Thời gian chờ Tắt:";
        labels[2] = "3. Độ sáng Ngủ đêm:";
        labels[3] = "4. Tối / Đêm:";
        labels[4] = "5. Tắt / Dậy:";
        int nightPercent = map(cfg.nightModeBr, 0, 255, 0, 100);
        snprintf(values[0], sizeof(values[0]), "<= %u cm", cfg.radarMaxDistCm);
        snprintf(values[1], sizeof(values[1]), "%u giây", cfg.radarOffDelaySec);
        snprintf(values[2], sizeof(values[2]), "%d%% (PWM %u)", nightPercent, cfg.nightModeBr);
        snprintf(values[3], sizeof(values[3]), "%02d:%02d | %02d:%02d", cfg.eveningHour, cfg.eveningMin, cfg.nightHour, cfg.nightMin);
        snprintf(values[4], sizeof(values[4]), "%02d:%02d | %02d:%02d", cfg.curfewHour, cfg.curfewMin, cfg.wakeHour, cfg.wakeMin);
      } else if (settingsSubTab == 1) {
        labels[0] = "1. FFT Chiều (thực):";
        labels[1] = "2. FFT Đêm (thực):";
        labels[2] = "3. FFT Tốc độ:";
        labels[3] = "4. FFT Auto Sync:";
        labels[4] = "5. FFT Ngày (thực):";
        if (cfg.fftEveBr == 0) snprintf(values[0], sizeof(values[0]), "TẮT (0)");
        else snprintf(values[0], sizeof(values[0]), "%d%% (%u/255)", (int)((cfg.fftEveBr * 100 + 127) / 255), cfg.fftEveBr);
        if (cfg.fftNightBr == 0) snprintf(values[1], sizeof(values[1]), "TẮT (0)");
        else snprintf(values[1], sizeof(values[1]), "%d%% (%u/255)", (int)((cfg.fftNightBr * 100 + 127) / 255), cfg.fftNightBr);
        snprintf(values[2], sizeof(values[2]), "%u%%", fftSpeedPercent);
        snprintf(values[3], sizeof(values[3]), "%s", fftAutoEn ? "ĐANG BẬT" : "ĐANG TẮT");
        snprintf(values[4], sizeof(values[4]), "%d%% (%u/255)", (int)((cfg.fftDayBr * 100 + 127) / 255), cfg.fftDayBr);
      } else {
        labels[0] = "1. Auto Quạt (Nh/CO2):";
        labels[1] = "2. Ngưỡng Nhiệt BẬT:";
        labels[2] = "3. Ngưỡng CO2 BẬT:";
        labels[3] = "4. Chạy lúc Ngủ sâu:";
        labels[4] = "5. Auto Lux (VEML):";
        snprintf(values[0], sizeof(values[0]), "%s", cfg.fanClimateAuto ? "ĐANG BẬT" : "CHỈ RADAR");
        snprintf(values[1], sizeof(values[1]), "%.1fC (tắt %.1f)",
                 cfg.fanTempOnX10 / 10.0f, (cfg.fanTempOnX10 - FAN_TEMP_HYST_X10) / 10.0f);
        snprintf(values[2], sizeof(values[2]), "%u (tắt %d)",
                 (unsigned int)cfg.fanCo2OnPpm, max(0, (int)cfg.fanCo2OnPpm - FAN_CO2_HYST_PPM));
        snprintf(values[3], sizeof(values[3]), "%s", cfg.fanAllowDeepSleep ? "CÓ (24/7)" : "KHÔNG");
        const char* luxLbl = (cfg.luxLampAuto && cfg.luxFftAuto) ? "ĐÈN + FFT"
                           : (cfg.luxLampAuto ? "CHỈ ĐÈN" : (cfg.luxFftAuto ? "CHỈ FFT" : "TẮT"));
        snprintf(values[4], sizeof(values[4]), "%s", luxLbl);
      }

      for (int i = 0; i < 5; i++) {
        int ry = 34 + i * 27;
        bool sel = (i == selectedSettingRow);
        uint16_t bg  = sel ? selBg : rowBg;
        uint16_t brd = sel ? UiCol::SKY_AC : UiCol::BORDER;

        lcd.fillRoundRect(6, ry, 308, 24, 5, bg);
        lcd.drawRoundRect(6, ry, 308, 24, 5, brd);
        if (sel) {
          lcd.fillRoundRect(8, ry + 4, 3, 16, 1, UiCol::SKY_AC);
        }

        useVnFont();
        lcd.setTextColor(sel ? UiCol::TEXT_PRI : UiCol::TEXT_SEC, bg);
        lcd.drawString(labels[i], 15, ry + 5);

        lcd.setTextColor(sel ? UiCol::AMBER_AC : UiCol::TEXT_PRI, bg);
        lcd.drawRightString(values[i], 306, ry + 5);
      }

      lcd.fillRoundRect(6, 176, 56, 56, 6, UiCol::TILE_OFF);
      lcd.drawRoundRect(6, 176, 56, 56, 6, UiCol::BORDER);
      useMonoFont(2);
      lcd.setTextColor(UiCol::TEXT_PRI, UiCol::TILE_OFF);
      lcd.drawCenterString("-", 34, 196);

      lcd.fillRoundRect(66, 176, 56, 56, 6, UiCol::TILE_OFF);
      lcd.drawRoundRect(66, 176, 56, 56, 6, UiCol::BORDER);
      lcd.drawCenterString("+", 94, 196);

      lcd.fillRoundRect(126, 176, 76, 56, 6, UiCol::EMER_BG);
      lcd.drawRoundRect(126, 176, 76, 56, 6, UiCol::EMER_AC);
      useVnFont();
      lcd.setTextColor(UiCol::TEXT_PRI, UiCol::EMER_BG);
      lcd.drawCenterString("LƯU VÀO", 164, 189);
      lcd.drawCenterString("FLASH", 164, 206);

      lcd.fillRoundRect(206, 176, 54, 56, 6, UiCol::WARN_BG);
      lcd.drawRoundRect(206, 176, 54, 56, 6, UiCol::WARN_AC);
      lcd.setTextColor(UiCol::TEXT_PRI, UiCol::WARN_BG);
      lcd.drawCenterString("MẶC", 233, 189);
      lcd.drawCenterString("ĐỊNH", 233, 206);

      lcd.fillRoundRect(264, 176, 50, 56, 6, UiCol::TILE_OFF);
      lcd.drawRoundRect(264, 176, 50, 56, 6, UiCol::BORDER);
      lcd.setTextColor(UiCol::TEXT_PRI, UiCol::TILE_OFF);
      lcd.drawCenterString("QUAY", 289, 189);
      lcd.drawCenterString("LẠI", 289, 206);
    }

    settingsDirtyRedraw = false;
    settingsCache.initialized = false;
  }

  bool bannerActive = (saveBannerUntilMs > 0 && (int32_t)(millis() - saveBannerUntilMs) < 0);
  uint16_t roundedDist = (liveRadarDistCm / 5) * 5;
  uint16_t badgeKey = 0;
  if (settingsSubTab == 1) {
    badgeKey = (uint16_t)(10000 + (fftNodeOnline ? 100 : 0) + (lastFftTelemetry.isMatrixOn ? 1 : 0));
  } else if (settingsSubTab == 2) {
    badgeKey = (uint16_t)(20000 + (fftEnvOnline ? 2000 : 0) + (fanOn ? 1000 : 0) + (abs(lastFftEnv.roomTempX10) % 900));
  } else if (settingsSubTab == 3) {
    badgeKey = (uint16_t)(30000 + (sdCardMounted ? 2 : 0) + (fftNodeOnline ? 1 : 0));
  } else {
    badgeKey = roundedDist;
  }
  if (!settingsCache.initialized ||
      bannerActive != settingsCache.bannerActive ||
      radarPresent != settingsCache.present ||
      badgeKey != settingsCache.distCm) {
    if (settingsSubTab == 3 && settingsCache.initialized && ((badgeKey ^ settingsCache.distCm) & 1) != 0 && fftRstHoldStartMs == 0) {
      drawFftRstButton(0);
    }
    lcd.fillRect(233, 4, 85, 22, topBg);
    useVnFont();
    char liveStr[28];
    if (bannerActive) {
      lcd.setTextColor(UiCol::EMER_AC, topBg);
      lcd.drawRightString(settingsSubTab == 3 ? "ĐÃ GỬI!" : "ĐÃ LƯU!", 315, 7);
    } else if (settingsSubTab == 0) {
      lcd.setTextColor(radarPresent ? UiCol::EMER_AC : UiCol::WARN_AC, topBg);
      snprintf(liveStr, sizeof(liveStr), "Đo: %u cm", liveRadarDistCm);
      lcd.drawRightString(liveStr, 315, 7);
    } else if (settingsSubTab == 1) {
      if (!fftNodeOnline) {
        lcd.setTextColor(UiCol::ROSE_AC, topBg);
        lcd.drawRightString("FFT: OFF", 315, 7);
      } else {
        lcd.setTextColor(lastFftTelemetry.isMatrixOn ? UiCol::CYAN_AC : UiCol::WARN_AC, topBg);
        lcd.drawRightString(lastFftTelemetry.isMatrixOn ? "FFT: ON" : "FFT: OFF", 315, 7);
      }
    } else if (settingsSubTab == 2) {
      lcd.setTextColor(fanOn ? UiCol::SKY_AC : UiCol::TEXT_SEC, topBg);
      if (fftEnvOnline && lastFftEnv.roomTempX10 != -32768) {
        snprintf(liveStr, sizeof(liveStr), "%.1fC %s", lastFftEnv.roomTempX10 / 10.0f, fanOn ? "Q:ON" : "Q:OFF");
      } else {
        snprintf(liveStr, sizeof(liveStr), "QUẠT:%s", fanOn ? "ON" : "OFF");
      }
      lcd.drawRightString(liveStr, 315, 7);
    } else {
      lcd.setTextColor(sdCardMounted ? UiCol::EMER_AC : UiCol::WARN_AC, topBg);
      lcd.drawRightString(sdCardMounted ? "SD: OK" : "SD: --", 315, 7);
    }
    settingsCache.initialized = true;
    settingsCache.bannerActive = bannerActive;
    settingsCache.present = radarPresent;
    settingsCache.distCm = badgeKey;
  }
  lcd.endWrite();
}


void drawFftControlTab(bool fftAutoEn) {
  const uint16_t topBg  = UiCol::TOP;
  const uint16_t cardBg = UiCol::CARD;
  const uint16_t border = UiCol::BORDER;

  unsigned long nowMs = millis();
  bool online = fftNodeOnline && lastFftTelemetryMs > 0 &&
                (int32_t)(nowMs - lastFftTelemetryMs) < (int32_t)ESPNOW_TELEM_TIMEOUT_MS;
  bool healthOn = fftHealthOnline && lastFftHealthMs > 0 &&
                  (int32_t)(nowMs - lastFftHealthMs) < (int32_t)ESPNOW_HEALTH_TIMEOUT_MS;
  bool fullRedraw = fftTabDirtyRedraw || !fftCache.initialized;

  char l1[40], l2[40];
  snprintf(l1, sizeof(l1), "%.36s", lastFftTelemetry.infoLine1[0] ? lastFftTelemetry.infoLine1 : "---");
  snprintf(l2, sizeof(l2), "%.36s", lastFftTelemetry.infoLine2[0] ? lastFftTelemetry.infoLine2 : "---");

  bool badgeChanged   = fullRedraw || (online != fftCache.online);
  bool cardChanged    = fullRedraw || (online != fftCache.online) ||
                        (healthOn != fftCache.healthOnline) ||
                        (healthOn && (lastFftHealth.estCurrentMa != fftCache.estMa ||
                                      lastFftHealth.hwBrightness != fftCache.hwBr ||
                                      lastFftHealth.powerScalePct != fftCache.scalePct)) ||
                        (lastFftTelemetry.isVisualizerActive != fftCache.isVis) ||
                        (lastFftTelemetry.activeTheme != fftCache.activeTheme) ||
                        (lastFftTelemetry.powerMode != fftCache.powerMode) ||
                        (fftAutoEn != fftCache.fftAuto) ||
                        (fftTempManual != fftCache.fftTempManual) ||
                        (lastFftTelemetry.isMatrixOn != fftCache.isMatrixOn) ||
                        (strcmp(l1, fftCache.l1) != 0) ||
                        (strcmp(l2, fftCache.l2) != 0);
  bool brChanged      = fullRedraw || (fftManualBrightness != fftCache.br);
  bool spdChanged     = fullRedraw || (fftSpeedPercent != fftCache.spd);
  bool pwrBtnChanged  = fullRedraw || (lastFftTelemetry.isMatrixOn != fftCache.isMatrixOn);
  bool autoBtnChanged = fullRedraw || (fftAutoEn != fftCache.fftAuto) || (lastFftTelemetry.powerMode != fftCache.powerMode);
  bool tempBtnChanged = fullRedraw || (fftTempManual != fftCache.fftTempManual);
  bool themesChanged  = fullRedraw || (online != fftCache.online) || (lastFftTelemetry.activeTheme != fftCache.activeTheme);

  if (!fullRedraw && !badgeChanged && !cardChanged && !brChanged && !spdChanged &&
      !pwrBtnChanged && !autoBtnChanged && !tempBtnChanged && !themesChanged) {
    return;
  }

  lcd.startWrite();

  if (fullRedraw) {
    lcd.fillScreen(UiCol::BG);

    // 1. TOP BAR (Y = 0..28)
    lcd.fillRect(0, 0, 320, 28, topBg);
    lcd.drawFastHLine(0, 28, 320, UiCol::DIVIDER);

    lcd.fillRoundRect(4, 3, 62, 22, 5, UiCol::TILE_OFF);
    lcd.drawRoundRect(4, 3, 62, 22, 5, UiCol::BORDER);
    useVnFont();
    lcd.setTextColor(UiCol::TEXT_PRI, UiCol::TILE_OFF);
    lcd.drawCenterString("< CHÍNH", 35, 7);

    lcd.setTextColor(UiCol::CYAN_AC, topBg);
    lcd.drawString("LED MATRIX FFT", 74, 7);

    // 2. KHUNG CARD LIVE INFO (Y = 32..82)
    lcd.fillRoundRect(6, 32, 308, 50, 7, cardBg);
    lcd.drawRoundRect(6, 32, 308, 50, 7, border);

    // 3. KHUNG SLIDERS TĨNH (- / track / +)
    lcd.fillRoundRect(6, 100, 28, 18, 4, UiCol::TILE_OFF);
    lcd.drawRoundRect(6, 100, 28, 18, 4, UiCol::BORDER);
    lcd.fillRoundRect(282, 100, 32, 18, 4, UiCol::TILE_OFF);
    lcd.drawRoundRect(282, 100, 32, 18, 4, UiCol::BORDER);
    lcd.fillRoundRect(38, 100, 240, 18, 4, UiCol::INSET);
    lcd.drawRoundRect(38, 100, 240, 18, 4, UiCol::BORDER);

    lcd.fillRoundRect(6, 132, 28, 18, 4, UiCol::TILE_OFF);
    lcd.drawRoundRect(6, 132, 28, 18, 4, UiCol::BORDER);
    lcd.fillRoundRect(282, 132, 32, 18, 4, UiCol::TILE_OFF);
    lcd.drawRoundRect(282, 132, 32, 18, 4, UiCol::BORDER);
    lcd.fillRoundRect(38, 132, 240, 18, 4, UiCol::INSET);
    lcd.drawRoundRect(38, 132, 240, 18, 4, UiCol::BORDER);

    useMonoFont(1);
    lcd.setTextColor(UiCol::TEXT_PRI, UiCol::TILE_OFF);
    lcd.drawCenterString("-", 20, 105);
    lcd.drawCenterString("+", 298, 105);
    lcd.drawCenterString("-", 20, 137);
    lcd.drawCenterString("+", 298, 137);

    // 4. 2 NÚT CHUYỂN CHỦ ĐỀ (Y = 152..185)
    useVnFont();
    lcd.fillRoundRect(228, 152, 41, 33, 6, UiCol::TILE_OFF);
    lcd.drawRoundRect(228, 152, 41, 33, 6, UiCol::BORDER);
    lcd.setTextColor(UiCol::TEXT_PRI, UiCol::TILE_OFF);
    lcd.drawCenterString("<", 248, 162);

    lcd.fillRoundRect(273, 152, 41, 33, 6, UiCol::TILE_OFF);
    lcd.drawRoundRect(273, 152, 41, 33, 6, UiCol::BORDER);
    lcd.drawCenterString(">", 293, 162);

    fftTabDirtyRedraw = false;
  }

  // Badge ESP-NOW
  if (badgeChanged) {
    uint16_t bBg  = online ? UiCol::EMER_BG : UiCol::WARN_BG;
    uint16_t bBrd = online ? UiCol::EMER_AC : UiCol::WARN_AC;
    lcd.fillRoundRect(218, 3, 96, 22, 5, bBg);
    lcd.drawRoundRect(218, 3, 96, 22, 5, bBrd);
    useVnFont();
    lcd.setTextColor(UiCol::TEXT_PRI, bBg);
    lcd.drawCenterString(online ? "ESP-NOW OK" : "CHỜ KẾT NỐI", 266, 7);
  }

  // Live Info Card (tên theme 0..7 chuẩn + badge dòng mA · HW)
  if (cardChanged) {
    lcd.fillRect(10, 34, 300, 46, cardBg);
    useVnFont();

    if (online) {
      if (lastFftTelemetry.isVisualizerActive) {
        lcd.setTextColor(UiCol::CYAN_AC, cardBg);
        lcd.drawString("NHÁY NHẠC UDP", 12, 35);
      } else {
        char thmTitle[44];
        const char* tNames[FFT_THEME_COUNT] = {
          "F1 DASHBOARD", "LỬA (FIRE)", "MƯA (RAIN)", "SÓNG (WAVES)",
          "NYAN CAT", "BÁNH KEM 19", "SAO BĂNG / TUYẾT", "PHÒNG NGỦ (ENV)"
        };
        snprintf(thmTitle, sizeof(thmTitle), "T%d: %s", lastFftTelemetry.activeTheme,
                 (lastFftTelemetry.activeTheme < FFT_THEME_COUNT) ? tNames[lastFftTelemetry.activeTheme] : "---");
        lcd.setTextColor(UiCol::AMBER_AC, cardBg);
        lcd.drawString(thmTitle, 12, 35);
      }

      char rightMeta[36];
      uint16_t rCol = UiCol::EMER_AC;
      if (fftTempManual) {
        rCol = UiCol::AMBER_AC;
        if (healthOn) snprintf(rightMeta, sizeof(rightMeta), "%umA · H%u · TẠM 1H", lastFftHealth.estCurrentMa, lastFftHealth.hwBrightness);
        else snprintf(rightMeta, sizeof(rightMeta), "TẠM 1H");
      } else if (lastFftTelemetry.powerMode == PWR_OFF) {
        rCol = UiCol::ROSE_AC;
        if (healthOn) snprintf(rightMeta, sizeof(rightMeta), "%umA · OFF", lastFftHealth.estCurrentMa);
        else snprintf(rightMeta, sizeof(rightMeta), "ĐANG TẮT");
      } else if (lastFftTelemetry.powerMode == PWR_FORCE_ON) {
        rCol = UiCol::AMBER_AC;
        if (healthOn) snprintf(rightMeta, sizeof(rightMeta), "%umA · H%u · %s", lastFftHealth.estCurrentMa, lastFftHealth.hwBrightness, fftAutoEn ? "GHI ĐÈ" : "TAY");
        else snprintf(rightMeta, sizeof(rightMeta), fftAutoEn ? "TẠM GHI ĐÈ" : "THỦ CÔNG");
      } else {
        rCol = lastFftTelemetry.isMatrixOn ? ((healthOn && lastFftHealth.powerScalePct < 90) ? UiCol::AMBER_AC : UiCol::CYAN_AC) : UiCol::TEXT_MUTE;
        if (healthOn) snprintf(rightMeta, sizeof(rightMeta), "%umA · H%u · %s", lastFftHealth.estCurrentMa, lastFftHealth.hwBrightness, lastFftTelemetry.isMatrixOn ? "AUTO" : "NGHỈ");
        else snprintf(rightMeta, sizeof(rightMeta), lastFftTelemetry.isMatrixOn ? "TỰ ĐỘNG" : "AUTO (TẮT)");
      }
      lcd.setTextColor(rCol, cardBg);
      lcd.drawRightString(rightMeta, 306, 35);

      lcd.setTextColor(UiCol::TEXT_PRI, cardBg);
      lcd.drawString(l1, 12, 50);
      lcd.setTextColor(UiCol::TEXT_SEC, cardBg);
      lcd.drawString(l2, 12, 64);
    } else {
      lcd.setTextColor(UiCol::WARN_AC, cardBg);
      lcd.drawString("Chưa nhận Telemetry từ LED Matrix 32x16", 12, 41);
      lcd.setTextColor(UiCol::TEXT_SEC, cardBg);
      lcd.drawString("Kiểm tra nguồn 5V & WiFi của Node FFT", 12, 57);
    }
  }

  // Slider 1: Độ sáng LED Matrix
  if (brChanged) {
    int brPct = map(fftManualBrightness, 0, 255, 0, 100);
    char brTitle[52];
    snprintf(brTitle, sizeof(brTitle), "ĐỘ SÁNG LED: %d%% (Mức %u/255)", brPct, fftManualBrightness);
    lcd.fillRect(6, 84, 308, 14, UiCol::BG);
    useVnFont();
    lcd.setTextColor(UiCol::AMBER_AC, UiCol::BG);
    lcd.drawString(brTitle, 6, 84);

    lcd.fillRect(40, 102, 236, 14, UiCol::INSET);
    int fillBrW = map(fftManualBrightness, 0, 255, 0, 236);
    if (fillBrW > 0) {
      lcd.fillRoundRect(40, 102, fillBrW, 14, 2, UiCol::AMBER_BAR);
    }
  }

  // Slider 2: Tốc độ hiệu ứng
  if (spdChanged) {
    char spdTitle[52];
    snprintf(spdTitle, sizeof(spdTitle), "TỐC ĐỘ HIỆU ỨNG: %d%% (x%.2f)", fftSpeedPercent, fftSpeedPercent / 100.0f);
    lcd.fillRect(6, 117, 308, 14, UiCol::BG);
    useVnFont();
    lcd.setTextColor(UiCol::SKY_AC, UiCol::BG);
    lcd.drawString(spdTitle, 6, 117);

    lcd.fillRect(40, 134, 236, 14, UiCol::INSET);
    int fillSpdW = map(constrain((int)fftSpeedPercent, 10, 200), 10, 200, 0, 236);
    if (fillSpdW > 0) {
      lcd.fillRoundRect(40, 134, fillSpdW, 14, 2, UiCol::SKY_AC);
    }
  }

  // Nút BẬT / TẮT nguồn FFT (X=6..72)
  if (pwrBtnChanged) {
    bool on = lastFftTelemetry.isMatrixOn;
    uint16_t pBg  = on ? UiCol::VIOLET_BG : UiCol::TILE_OFF;
    uint16_t pBrd = on ? UiCol::VIOLET_AC : UiCol::BORDER;
    lcd.fillRoundRect(6, 152, 66, 33, 6, pBg);
    lcd.drawRoundRect(6, 152, 66, 33, 6, pBrd);
    lcd.fillCircle(14, 160, 3, on ? UiCol::CYAN_AC : UiCol::TEXT_MUTE);
    useVnFont();
    lcd.setTextColor(on ? UiCol::TEXT_PRI : UiCol::TEXT_SEC, pBg);
    lcd.drawCenterString(on ? "BẬT" : "TẮT", 39, 162);
  }

  // Nút AUTO FFT (X=76..144)
  if (autoBtnChanged) {
    uint16_t aBg  = fftAutoEn ? UiCol::EMER_BG : UiCol::ROSE_BG;
    uint16_t aBrd = fftAutoEn ? UiCol::EMER_AC : UiCol::ROSE_AC;
    lcd.fillRoundRect(76, 152, 68, 33, 6, aBg);
    lcd.drawRoundRect(76, 152, 68, 33, 6, aBrd);
    useVnFont();
    lcd.setTextColor(UiCol::TEXT_PRI, aBg);
    lcd.drawCenterString("AUTO FFT", 110, 155);
    lcd.setTextColor(fftAutoEn ? UiCol::EMER_AC : UiCol::ROSE_AC, aBg);
    lcd.drawCenterString(fftAutoEn ? "BẬT" : "TẮT", 110, 169);
  }

  // Nút TẠM FFT (X=148..224)
  if (tempBtnChanged) {
    uint16_t tBg  = fftTempManual ? UiCol::AMBER_BG : UiCol::TILE_OFF;
    uint16_t tBrd = fftTempManual ? UiCol::AMBER_AC : UiCol::BORDER;
    lcd.fillRoundRect(148, 152, 76, 33, 6, tBg);
    lcd.drawRoundRect(148, 152, 76, 33, 6, tBrd);
    useVnFont();
    lcd.setTextColor(UiCol::TEXT_PRI, tBg);
    lcd.drawCenterString("TẠM FFT", 186, 155);
    lcd.setTextColor(fftTempManual ? UiCol::AMBER_AC : UiCol::TEXT_MUTE, tBg);
    lcd.drawCenterString(fftTempManual ? "KHÓA 1H" : "TẮT", 186, 169);
  }

  // Lưới 8 nút Theme (tối trầm khi tắt, chỉ viền/nền sáng khi đang chọn)
  if (themesChanged) {
    const char* themeNames[FFT_THEME_COUNT] = {
      "0:F1", "1:LỬA", "2:MƯA", "3:SÓNG",
      "4:NYAN", "5:BÁNH", "6:BĂNG", "7:PHÒNG"
    };
    const uint16_t themeAccent[FFT_THEME_COUNT] = {
      UiCol::CYAN_AC, UiCol::WARN_AC, UiCol::EMER_AC, UiCol::SKY_AC,
      UiCol::VIOLET_AC, UiCol::AMBER_AC, uiRgb(129, 140, 248), uiRgb(45, 212, 191)
    };
    const uint16_t themeFill[FFT_THEME_COUNT] = {
      UiCol::CYAN_BG, UiCol::WARN_BG, UiCol::EMER_BG, UiCol::SKY_BG,
      UiCol::VIOLET_BG, UiCol::AMBER_BG, uiRgb(35, 34, 74), uiRgb(14, 62, 58)
    };

    for (int t = 0; t < FFT_THEME_COUNT; t++) {
      int col = t % 4;
      int row = t / 4;
      int tx = 6 + col * 78;
      int ty = 190 + row * 24;
      bool sel = (online && lastFftTelemetry.activeTheme == t);
      uint16_t bg  = sel ? themeFill[t] : UiCol::TILE_OFF;
      uint16_t brd = sel ? themeAccent[t] : UiCol::BORDER;
      lcd.fillRoundRect(tx, ty, 74, 21, 5, bg);
      lcd.drawRoundRect(tx, ty, 74, 21, 5, brd);
      lcd.fillRoundRect(tx + 2, ty + 4, 3, 13, 1, themeAccent[t]);
      useVnFont();
      lcd.setTextColor(sel ? UiCol::TEXT_PRI : UiCol::TEXT_SEC, bg);
      lcd.drawCenterString(themeNames[t], tx + 39, ty + 4);
    }
  }

  fftCache.initialized = true;
  fftCache.online = online;
  fftCache.healthOnline = healthOn;
  fftCache.estMa = healthOn ? lastFftHealth.estCurrentMa : 0;
  fftCache.hwBr = healthOn ? lastFftHealth.hwBrightness : 0;
  fftCache.scalePct = healthOn ? lastFftHealth.powerScalePct : 100;
  fftCache.isVis = lastFftTelemetry.isVisualizerActive;
  fftCache.activeTheme = lastFftTelemetry.activeTheme;
  fftCache.powerMode = lastFftTelemetry.powerMode;
  fftCache.isMatrixOn = lastFftTelemetry.isMatrixOn;
  fftCache.fftAuto = fftAutoEn;
  fftCache.fftTempManual = fftTempManual;
  fftCache.br = fftManualBrightness;
  fftCache.spd = fftSpeedPercent;
  snprintf(fftCache.l1, sizeof(fftCache.l1), "%s", l1);
  snprintf(fftCache.l2, sizeof(fftCache.l2), "%s", l2);

  useVnFont();
  lcd.endWrite();
}


void drawRemoteSetupTab() {
  unsigned long now = millis();
  const uint16_t topBg  = UiCol::TOP;
  const uint16_t cardBg = UiCol::INSET;

  if (editorTabDirtyRedraw) {
    lcd.startWrite();
    lcd.fillScreen(UiCol::BG);

    // 1. TOP BAR (Y = 0..28)
    lcd.fillRect(0, 0, 320, 28, topBg);
    lcd.drawFastHLine(0, 28, 320, UiCol::DIVIDER);

    lcd.fillRoundRect(2, 3, 27, 22, 4, UiCol::TILE_OFF);
    lcd.drawRoundRect(2, 3, 27, 22, 4, UiCol::BORDER);
    useVnFont();
    lcd.setTextColor(UiCol::TEXT_PRI, UiCol::TILE_OFF);
    lcd.drawCenterString("<", 15, 7);

    uint16_t tab1Bg = (irSubTab == 0) ? UiCol::SEL_BG : UiCol::TILE_OFF;
    lcd.fillRoundRect(31, 3, 83, 22, 4, tab1Bg);
    lcd.drawRoundRect(31, 3, 83, 22, 4, (irSubTab == 0) ? UiCol::SKY_AC : UiCol::BORDER);
    lcd.setTextColor((irSubTab == 0) ? UiCol::TEXT_PRI : UiCol::TEXT_SEC, tab1Bg);
    lcd.drawCenterString("1. BEDLIGHT", 72, 7);

    uint16_t tab2Bg = (irSubTab == 1) ? UiCol::SEL_BG : UiCol::TILE_OFF;
    lcd.fillRoundRect(116, 3, 75, 22, 4, tab2Bg);
    lcd.drawRoundRect(116, 3, 75, 22, 4, (irSubTab == 1) ? UiCol::SKY_AC : UiCol::BORDER);
    lcd.setTextColor((irSubTab == 1) ? UiCol::TEXT_PRI : UiCol::TEXT_SEC, tab2Bg);
    lcd.drawCenterString("2. LED FFT", 153, 7);

    lcd.fillRoundRect(193, 3, 41, 22, 4, UiCol::WARN_BG);
    lcd.drawRoundRect(193, 3, 41, 22, 4, UiCol::WARN_AC);
    lcd.setTextColor(UiCol::TEXT_PRI, UiCol::WARN_BG);
    lcd.drawCenterString("XÓA", 213, 7);

    lcd.fillRoundRect(236, 3, 41, 22, 4, UiCol::ROSE_BG);
    lcd.drawRoundRect(236, 3, 41, 22, 4, UiCol::ROSE_AC);
    lcd.setTextColor(UiCol::TEXT_PRI, UiCol::ROSE_BG);
    lcd.drawCenterString("RST", 256, 7);

    uint16_t saveBg     = irHasUnsavedChanges ? UiCol::AMBER_BG : UiCol::EMER_BG;
    uint16_t saveBorder = irHasUnsavedChanges ? UiCol::AMBER_AC : UiCol::EMER_AC;
    lcd.fillRoundRect(279, 3, 40, 22, 4, saveBg);
    lcd.drawRoundRect(279, 3, 40, 22, 4, saveBorder);
    lcd.setTextColor(irHasUnsavedChanges ? UiCol::AMBER_AC : UiCol::TEXT_PRI, saveBg);
    lcd.drawCenterString("LƯU", 299, 7);

    // 2. DÒNG THÔNG BÁO / HƯỚNG DẪN (Y = 30..49)
    lcd.fillRect(0, 30, 320, 19, cardBg);
    lcd.drawFastHLine(0, 49, 320, UiCol::DIVIDER);
    useVnFont();
    if (editorSaveBannerUntilMs > 0 && (int32_t)(now - editorSaveBannerUntilMs) < 0) {
      lcd.setTextColor(UiCol::EMER_AC, cardBg);
      lcd.drawCenterString(">>> ĐÃ LƯU 30 PHÍM REMOTE VÀO FLASH! <<<", 160, 33);
    } else if (lastLearnFeedbackMs > 0 && (uint32_t)(now - lastLearnFeedbackMs) < 2200 && lastLearnedKeyIndex >= 0) {
      char fMsg[96];
      if (lastLearnedCode == 0) {
        lcd.setTextColor(UiCol::WARN_AC, cardBg);
        snprintf(fMsg, sizeof(fMsg), "ĐÃ XÓA [%s] VỀ 0x00000000! (Bấm [LƯU])", irKeys[lastLearnedKeyIndex].label);
      } else {
        lcd.setTextColor(UiCol::AMBER_AC, cardBg);
        snprintf(fMsg, sizeof(fMsg), "ĐÃ HỌC [%s]: 0x%08X (Bấm [LƯU])", irKeys[lastLearnedKeyIndex].label, (unsigned int)lastLearnedCode);
      }
      lcd.drawCenterString(fMsg, 160, 33);
    } else if (irHasUnsavedChanges) {
      lcd.setTextColor(UiCol::AMBER_AC, cardBg);
      lcd.drawCenterString("* CÓ THAY ĐỔI CHƯA LƯU! Nhớ bấm [LƯU]", 160, 33);
    } else {
      lcd.setTextColor(UiCol::TEXT_SEC, cardBg);
      if (irSubTab == 0) {
        lcd.drawCenterString("Chọn ô Bedlight (1..13) -> Bấm Remote / [XÓA]", 160, 33);
      } else {
        lcd.drawCenterString("Chọn ô LED FFT (1..17) -> Bấm Remote / [XÓA]", 160, 33);
      }
    }

    // 3. LƯỚI PHÍM (Y = 53..234)
    if (irSubTab == 0) {
      for (int i = 0; i < 13; i++) {
        int col = i / 5;
        int row = i % 5;
        int bx = 4 + col * 106;
        int by = 53 + row * 36;
        int bw = 100;
        int bh = 33;

        bool isSelected = (i == selectedIrKeyIndex);
        bool isJustLearned = (i == lastLearnedKeyIndex && (now - lastLearnFeedbackMs < 1800));

        uint16_t boxBg     = isJustLearned ? UiCol::EMER_BG : (isSelected ? UiCol::SEL_BG : UiCol::CARD);
        uint16_t boxBorder = isJustLearned ? UiCol::EMER_AC : (isSelected ? UiCol::SKY_AC : UiCol::BORDER);

        lcd.fillRoundRect(bx, by, bw, bh, 5, boxBg);
        lcd.drawRoundRect(bx, by, bw, bh, 5, boxBorder);
        if (isSelected || isJustLearned) {
          lcd.fillRoundRect(bx + 2, by + 4, 3, bh - 8, 1, boxBorder);
        }

        useVnFont();
        lcd.setTextColor(isSelected ? UiCol::TEXT_PRI : UiCol::TEXT_SEC, boxBg);
        lcd.drawString(irKeys[i].label, bx + 7, by + 2);

        char codeBuf[28];
        if (isSelected) {
          snprintf(codeBuf, sizeof(codeBuf), "[ĐANG HỌC]");
          lcd.setTextColor(UiCol::CYAN_AC, boxBg);
        } else if (irKeys[i].code != 0) {
          snprintf(codeBuf, sizeof(codeBuf), "0x%08X", (unsigned int)irKeys[i].code);
          lcd.setTextColor(UiCol::TEXT_MUTE, boxBg);
        } else {
          snprintf(codeBuf, sizeof(codeBuf), "[Chưa cài]");
          lcd.setTextColor(UiCol::TEXT_MUTE, boxBg);
        }
        lcd.drawString(codeBuf, bx + 7, by + 16);
      }
    } else {
      for (int k = 0; k < (TOTAL_IR_KEYS - 13); k++) {
        int i = 13 + k;
        int col = k / 6;
        int row = k % 6;
        int bx = 4 + col * 106;
        int by = 53 + row * 30;
        int bw = 100;
        int bh = 28;

        bool isSelected = (i == selectedIrKeyIndex);
        bool isJustLearned = (i == lastLearnedKeyIndex && (now - lastLearnFeedbackMs < 1800));

        uint16_t boxBg     = isJustLearned ? UiCol::EMER_BG : (isSelected ? UiCol::SEL_BG : UiCol::CARD);
        uint16_t boxBorder = isJustLearned ? UiCol::EMER_AC : (isSelected ? UiCol::SKY_AC : UiCol::BORDER);

        lcd.fillRoundRect(bx, by, bw, bh, 5, boxBg);
        lcd.drawRoundRect(bx, by, bw, bh, 5, boxBorder);
        if (isSelected || isJustLearned) {
          lcd.fillRoundRect(bx + 2, by + 4, 3, bh - 8, 1, boxBorder);
        }

        useVnFont();
        lcd.setTextColor(isSelected ? UiCol::TEXT_PRI : UiCol::TEXT_SEC, boxBg);
        lcd.drawString(irKeys[i].label, bx + 7, by + 1);

        char codeBuf[28];
        if (isSelected) {
          snprintf(codeBuf, sizeof(codeBuf), "[ĐANG HỌC]");
          lcd.setTextColor(UiCol::CYAN_AC, boxBg);
        } else if (irKeys[i].code != 0) {
          snprintf(codeBuf, sizeof(codeBuf), "0x%08X", (unsigned int)irKeys[i].code);
          lcd.setTextColor(UiCol::TEXT_MUTE, boxBg);
        } else {
          snprintf(codeBuf, sizeof(codeBuf), "--");
          lcd.setTextColor(UiCol::TEXT_MUTE, boxBg);
        }
        lcd.drawString(codeBuf, bx + 7, by + 14);
      }
    }

    editorTabDirtyRedraw = false;
    lcd.endWrite();
  }
}


void drawButtonEditorTab() {
  drawRemoteSetupTab();
}


void drawMiniWeatherIcon(int x, int y, uint8_t wmoCode, uint16_t bgCol, int size) {
  int half = size / 2;
  int cx = x + half;
  int cy = y + half;
  uint16_t cloudCol = lcd.color565(195, 210, 225);

  if (wmoCode == 0) {
    uint16_t sunCol = lcd.color565(255, 210, 40);
    int r = max(2, size / 4);
    lcd.fillCircle(cx, cy, r, sunCol);
    lcd.drawFastHLine(cx - half + 1, cy, size - 2, sunCol);
    lcd.drawFastVLine(cx, cy - half + 1, size - 2, sunCol);
  } else if (wmoCode <= 3) {
    int r = max(2, size / 4);
    lcd.fillCircle(cx - r / 2, cy, r, cloudCol);
    lcd.fillCircle(cx + r / 2, cy - 1, r, cloudCol);
    lcd.fillRect(cx - r, cy, r * 2, r + 1, cloudCol);
  } else if (wmoCode <= 48) {
    for (int i = 0; i < 3; i++) {
      lcd.drawFastHLine(x + 1, y + 2 + i * max(2, size / 4), size - 2, cloudCol);
    }
  } else if (wmoCode <= 82) {
    int r = max(2, size / 4);
    lcd.fillCircle(cx - r / 2, cy - 2, r, cloudCol);
    lcd.fillCircle(cx + r / 2, cy - 3, r, cloudCol);
    lcd.fillRect(cx - r, cy - 2, r * 2, r, cloudCol);
    uint16_t dropCol = lcd.color565(75, 190, 255);
    lcd.drawLine(cx - r, cy + 2, cx - r - 1, cy + half - 1, dropCol);
    lcd.drawLine(cx,     cy + 2, cx - 1,     cy + half - 1, dropCol);
    lcd.drawLine(cx + r, cy + 2, cx + r - 1, cy + half - 1, dropCol);
  } else {
    int r = max(2, size / 4);
    uint16_t darkCloud = lcd.color565(145, 160, 180);
    lcd.fillCircle(cx - r / 2, cy - 2, r, darkCloud);
    lcd.fillCircle(cx + r / 2, cy - 3, r, darkCloud);
    lcd.fillRect(cx - r, cy - 2, r * 2, r, darkCloud);
    lcd.drawLine(cx + 1, cy + 1, cx - 2, cy + 4, TFT_YELLOW);
    lcd.drawLine(cx - 2, cy + 4, cx + 1, cy + 4, TFT_YELLOW);
    lcd.drawLine(cx + 1, cy + 4, cx - 1, cy + half, TFT_YELLOW);
  }
  (void)bgCol;
}


const char* getShortWeatherText(uint8_t wmoCode) {
  if (wmoCode == 0)       return "Nắng";
  if (wmoCode <= 3)       return "Có mây";
  if (wmoCode <= 48)      return "Sương";
  if (wmoCode <= 57)      return "Mưa nhẹ";
  if (wmoCode <= 82)      return "Có mưa";
  return "Giông";
}


void drawWeatherForecastTab(const WeatherInfo& w, const String& locName, bool isHome, int viewIdx, int totalLocs) {
  if (!weatherTabDirtyRedraw &&
      (w.lastUpdate == lastWeatherTabDrawUpdateMs) &&
      (viewIdx == lastWeatherTabViewIndex) &&
      (totalLocs == lastWeatherTabTotal) &&
      (locName == lastWeatherTabTitle)) {
    return;
  }

  const uint16_t topBg  = UiCol::TOP;
  const uint16_t cardBg = UiCol::CARD;
  const uint16_t border = UiCol::BORDER;

  lcd.startWrite();
  lcd.fillScreen(UiCol::BG);

  // 1. TOP BAR (Y = 0..26)
  lcd.fillRect(0, 0, 320, 26, topBg);
  lcd.drawFastHLine(0, 26, 320, UiCol::DIVIDER);
  useVnFont();

  auto clampTitleWidth = [&](String s, int maxPx) {
    bool trunc = false;
    while (lcd.textWidth(s.c_str()) > maxPx && s.length() > 4) {
      int cut = s.length() - 1;
      while (cut > 0 && (((uint8_t)s[cut] & 0xC0) == 0x80)) cut--;
      if (cut <= 0) break;
      s.remove(cut);
      trunc = true;
    }
    if (trunc) s += "..";
    return s;
  };

  if (totalLocs > 1) {
    uint16_t navBg = UiCol::TILE_OFF;
    lcd.fillRoundRect(3, 3, 22, 20, 4, navBg);
    lcd.drawRoundRect(3, 3, 22, 20, 4, UiCol::BORDER);
    lcd.setTextColor(UiCol::TEXT_PRI, navBg);
    lcd.drawCenterString("<", 14, 6);

    String prefix = String(viewIdx + 1) + "/" + String(totalLocs) + (isHome ? " NHÀ: " : " ");
    String title = clampTitleWidth(prefix + (locName.length() > 0 ? locName : String("Ở nhà")), 128);
    lcd.setTextColor(isHome ? UiCol::CYAN_AC : UiCol::AMBER_AC, topBg);
    lcd.drawString(title.c_str(), 28, 6);

    lcd.fillRoundRect(165, 3, 22, 20, 4, navBg);
    lcd.drawRoundRect(165, 3, 22, 20, 4, UiCol::BORDER);
    lcd.setTextColor(UiCol::TEXT_PRI, navBg);
    lcd.drawCenterString(">", 176, 6);

    uint16_t refBg  = weatherRefreshingBadge ? UiCol::WARN_BG : UiCol::TILE_OFF;
    uint16_t refBrd = weatherRefreshingBadge ? UiCol::WARN_AC : UiCol::BORDER;
    lcd.fillRoundRect(190, 3, 58, 20, 4, refBg);
    lcd.drawRoundRect(190, 3, 58, 20, 4, refBrd);
    lcd.setTextColor(UiCol::TEXT_PRI, refBg);
    lcd.drawCenterString(weatherRefreshingBadge ? "ĐANG TẢI" : "LÀM MỚI", 219, 6);
  } else {
    String title = clampTitleWidth((locName.length() > 0) ? (String("NHÀ: ") + locName) : String("THỜI TIẾT Ở NHÀ"), 170);
    lcd.setTextColor(UiCol::CYAN_AC, topBg);
    lcd.drawString(title.c_str(), 6, 6);

    uint16_t refBg  = weatherRefreshingBadge ? UiCol::WARN_BG : UiCol::TILE_OFF;
    uint16_t refBrd = weatherRefreshingBadge ? UiCol::WARN_AC : UiCol::BORDER;
    lcd.fillRoundRect(188, 3, 60, 20, 4, refBg);
    lcd.drawRoundRect(188, 3, 60, 20, 4, refBrd);
    lcd.setTextColor(UiCol::TEXT_PRI, refBg);
    lcd.drawCenterString(weatherRefreshingBadge ? "ĐANG TẢI" : "LÀM MỚI", 218, 6);
  }

  lcd.fillRoundRect(252, 3, 64, 20, 4, UiCol::TILE_OFF);
  lcd.drawRoundRect(252, 3, 64, 20, 4, uiRgb(45, 110, 145));
  lcd.setTextColor(UiCol::TEXT_PRI, UiCol::TILE_OFF);
  lcd.drawCenterString("CHÍNH >", 284, 6);

  // 2. KHUNG 1: DỰ BÁO THEO GIỜ (+1G..+12G) (Y = 29..103, H = 74)
  lcd.fillRoundRect(4, 29, 312, 74, 7, cardBg);
  lcd.drawRoundRect(4, 29, 312, 74, 7, border);
  lcd.setTextColor(UiCol::AMBER_AC, cardBg);
  lcd.drawString("THEO GIỜ (+1G..+12G)", 10, 31);

  char curBuf[44];
  if (w.valid) {
    snprintf(curBuf, sizeof(curBuf), "Hiện tại: %.1f°C · %d%%", w.temp, w.humidity);
    lcd.setTextColor(UiCol::SKY_AC, cardBg);
  } else {
    snprintf(curBuf, sizeof(curBuf), "Đang cập nhật...");
    lcd.setTextColor(UiCol::WARN_AC, cardBg);
  }
  lcd.drawRightString(curBuf, 310, 31);
  lcd.drawFastHLine(8, 45, 304, UiCol::DIVIDER);

  if (w.valid && w.hourlyCount > 0) {
    int cnt = min((int)w.hourlyCount, 6);
    for (int i = 0; i < cnt; i++) {
      const HourlyForecastItem& item = w.hourly[i];
      int colX = 10 + i * 50;
      int cx = colX + 25;
      uint16_t colBg = (i == 1) ? UiCol::SEL_BG : cardBg;
      if (i == 1) {
        lcd.fillRoundRect(colX + 2, 47, 46, 53, 4, UiCol::SEL_BG);
        lcd.drawRoundRect(colX + 2, 47, 46, 53, 4, uiRgb(45, 110, 155));
      }

      char hStr[16];
      if (i == 0) {
        snprintf(hStr, sizeof(hStr), "B.giờ");
        lcd.setTextColor(UiCol::CYAN_AC, colBg);
      } else if (i == 1) {
        snprintf(hStr, sizeof(hStr), "+1g %02dh", item.hour);
        lcd.setTextColor(UiCol::SKY_AC, colBg);
      } else {
        snprintf(hStr, sizeof(hStr), "%02dh", item.hour);
        lcd.setTextColor(UiCol::TEXT_SEC, colBg);
      }
      lcd.drawCenterString(hStr, cx, 48);

      drawMiniWeatherIcon(cx - 7, 60, item.weatherCode, colBg, 14);

      char tStr[12];
      snprintf(tStr, sizeof(tStr), "%d°C", (int)item.tempC);
      lcd.setTextColor(UiCol::TEXT_PRI, colBg);
      lcd.drawCenterString(tStr, cx, 75);

      char rStr[8];
      snprintf(rStr, sizeof(rStr), "%u%%", item.rainProb);
      lcd.setTextColor(item.rainProb >= 30 ? UiCol::SKY_AC : UiCol::TEXT_MUTE, colBg);
      lcd.drawCenterString(rStr, cx, 88);

      if (i < cnt - 1 && i != 0 && i != 1) {
        lcd.drawFastVLine(10 + (i + 1) * 50, 49, 50, UiCol::DIVIDER);
      }
    }
  } else {
    lcd.setTextColor(UiCol::TEXT_MUTE, cardBg);
    lcd.drawCenterString("Chưa có dữ liệu dự báo theo giờ", 160, 66);
  }

  // 3. KHUNG 2: DỰ BÁO TRONG TUẦN 7 NGÀY (Y = 107..237, H = 130)
  lcd.fillRoundRect(4, 107, 312, 130, 7, cardBg);
  lcd.drawRoundRect(4, 107, 312, 130, 7, border);
  lcd.setTextColor(UiCol::AMBER_AC, cardBg);
  lcd.drawString("TRONG TUẦN (7 NGÀY)", 10, 109);
  lcd.setTextColor(UiCol::TEXT_MUTE, cardBg);
  lcd.drawRightString("MƯA    THẤP - CAO", 310, 109);
  lcd.drawFastHLine(8, 122, 304, UiCol::DIVIDER);

  if (w.valid && w.dailyCount > 0) {
    int cnt = min((int)w.dailyCount, 7);
    int weekMin = w.daily[0].tempMin;
    int weekMax = w.daily[0].tempMax;
    for (int d = 1; d < cnt; d++) {
      if (w.daily[d].tempMin < weekMin) weekMin = w.daily[d].tempMin;
      if (w.daily[d].tempMax > weekMax) weekMax = w.daily[d].tempMax;
    }
    int span = max(1, weekMax - weekMin);

    static const char* dowNames[7] = {"CN", "T2", "T3", "T4", "T5", "T6", "T7"};
    const int barX = 216;
    const int barW = 60;

    for (int d = 0; d < cnt; d++) {
      const DailyForecastItem& item = w.daily[d];
      int ry = 124 + d * 16;
      uint16_t rowBg = (d % 2 == 0) ? UiCol::INSET : cardBg;
      lcd.fillRect(7, ry, 306, 15, rowBg);

      char dayLabel[18];
      uint16_t dayCol;
      if (d == 0) {
        snprintf(dayLabel, sizeof(dayLabel), "H.Nay %02d/%02d", item.day, item.month);
        dayCol = UiCol::CYAN_AC;
      } else {
        const char* dn = (item.dow < 7) ? dowNames[item.dow] : "--";
        snprintf(dayLabel, sizeof(dayLabel), "%s %02d/%02d", dn, item.day, item.month);
        dayCol = (item.dow == 0) ? UiCol::WARN_AC : UiCol::TEXT_PRI;
      }
      lcd.setTextColor(dayCol, rowBg);
      lcd.drawString(dayLabel, 10, ry + 1);

      drawMiniWeatherIcon(86, ry + 1, item.weatherCode, rowBg, 12);

      lcd.setTextColor(UiCol::TEXT_SEC, rowBg);
      lcd.drawString(getShortWeatherText(item.weatherCode), 104, ry + 1);

      char rStr[8];
      snprintf(rStr, sizeof(rStr), "%u%%", item.rainProb);
      lcd.setTextColor(item.rainProb >= 40 ? UiCol::SKY_AC : UiCol::TEXT_MUTE, rowBg);
      lcd.drawRightString(rStr, 184, ry + 1);

      char minStr[8], maxStr[10];
      snprintf(minStr, sizeof(minStr), "%d", (int)item.tempMin);
      snprintf(maxStr, sizeof(maxStr), "%d°C", (int)item.tempMax);
      lcd.setTextColor(UiCol::SKY_AC, rowBg);
      lcd.drawRightString(minStr, 211, ry + 1);

      lcd.fillRoundRect(barX, ry + 5, barW, 5, 2, UiCol::TILE_OFF);
      int xStart = barX + ((int)(item.tempMin - weekMin) * barW) / span;
      int xEnd   = barX + ((int)(item.tempMax - weekMin) * barW) / span;
      int segW   = max(4, xEnd - xStart);
      if (xStart + segW > barX + barW) xStart = barX + barW - segW;
      lcd.fillRoundRect(xStart, ry + 5, segW, 5, 2, UiCol::AMBER_BAR);

      lcd.setTextColor(UiCol::AMBER_AC, rowBg);
      lcd.drawRightString(maxStr, 310, ry + 1);
    }
  } else {
    lcd.setTextColor(UiCol::TEXT_MUTE, cardBg);
    lcd.drawCenterString("Đang chờ dữ liệu dự báo tuần...", 160, 166);
  }

  weatherTabDirtyRedraw = false;
  lastWeatherTabDrawUpdateMs = w.lastUpdate;
  lastWeatherTabViewIndex = viewIdx;
  lastWeatherTabTotal = totalLocs;
  lastWeatherTabTitle = locName;
  lcd.endWrite();
}


void drawHealthMonitorTab() {
  const uint16_t topBg  = UiCol::TOP;
  const uint16_t cardBg = UiCol::CARD;
  const uint16_t border = UiCol::BORDER;

  static LGFX_Sprite rowSpr(&lcd);
  static bool sprReady = false;
  if (!sprReady) {
    rowSpr.setColorDepth(16);
    sprReady = rowSpr.createSprite(304, 15);
  }

  static char prevBed[5][44] = {};
  static uint16_t prevBedCol[5] = {};
  static char prevFftTitle[28] = {};
  static uint16_t prevFftTitleCol = 0;
  static char prevFft[5][44] = {};
  static uint16_t prevFftCol[5] = {};
  static char prevLog[5][72] = {};
  static uint16_t prevLogCol[5] = {};

  bool full = healthTabDirtyRedraw;
  healthTabDirtyRedraw = false;
  healthTabDataDirty = false;

  auto drawRowFast = [&](int x, int y, int w, const char* txt, uint16_t col, char* cacheTxt, size_t cacheSz, uint16_t& cacheCol) {
    if (!full && cacheCol == col && strcmp(cacheTxt, txt) == 0) return;
    strlcpy(cacheTxt, txt, cacheSz);
    cacheCol = col;
    if (sprReady) {
      rowSpr.fillSprite(cardBg);
      if (vnFontReady) {
        rowSpr.setFont(&vnFont);
        rowSpr.setTextSize(1);
      } else {
        rowSpr.setFont(&lgfx::fonts::Font0);
        rowSpr.setTextSize(1);
      }
      rowSpr.setTextColor(col, cardBg);
      rowSpr.drawString(txt, 0, 0);
      lcd.setClipRect(x, y, w, 15);
      rowSpr.pushSprite(x, y);
      lcd.waitDMA();
      lcd.clearClipRect();
    } else {
      lcd.fillRect(x, y, w, 15, cardBg);
      useVnFont();
      lcd.setTextColor(col, cardBg);
      lcd.drawString(txt, x, y);
    }
  };

  lcd.startWrite();
  if (full) {
    memset(prevBed, 0, sizeof(prevBed));
    memset(prevBedCol, 0, sizeof(prevBedCol));
    memset(prevFftTitle, 0, sizeof(prevFftTitle));
    prevFftTitleCol = 0;
    memset(prevFft, 0, sizeof(prevFft));
    memset(prevFftCol, 0, sizeof(prevFftCol));
    memset(prevLog, 0, sizeof(prevLog));
    memset(prevLogCol, 0, sizeof(prevLogCol));

    lcd.fillScreen(UiCol::BG);
    lcd.fillRect(0, 0, 320, 28, topBg);
    lcd.drawFastHLine(0, 28, 320, UiCol::DIVIDER);

    lcd.fillRoundRect(4, 3, 62, 22, 5, UiCol::TILE_OFF);
    lcd.drawRoundRect(4, 3, 62, 22, 5, UiCol::BORDER);
    useVnFont();
    lcd.setTextColor(UiCol::TEXT_PRI, UiCol::TILE_OFF);
    lcd.drawCenterString("< CHÍNH", 35, 7);

    lcd.setTextColor(UiCol::CYAN_AC, topBg);
    lcd.drawCenterString("GIÁM SÁT 2 ESP32", 158, 7);

    lcd.fillRoundRect(250, 3, 66, 22, 5, UiCol::ROSE_BG);
    lcd.drawRoundRect(250, 3, 66, 22, 5, UiCol::ROSE_AC);
    lcd.setTextColor(UiCol::TEXT_PRI, UiCol::ROSE_BG);
    lcd.drawCenterString("XÓA LOG", 283, 7);

    lcd.fillRoundRect(4, 34, 154, 96, 7, cardBg);
    lcd.drawRoundRect(4, 34, 154, 96, 7, border);
    lcd.fillRoundRect(162, 34, 154, 96, 7, cardBg);
    lcd.drawRoundRect(162, 34, 154, 96, 7, border);
    lcd.fillRoundRect(4, 134, 312, 102, 7, cardBg);
    lcd.drawRoundRect(4, 134, 312, 102, 7, border);

    lcd.setTextColor(UiCol::CYAN_AC, cardBg);
    lcd.drawString("1. BEDLIGHT (CHÍNH)", 10, 38);
    lcd.setTextColor(UiCol::AMBER_AC, cardBg);
    lcd.drawString("NHẬT KÝ SỰ CỐ / REBOOT (2 ESP32):", 10, 138);
  }

  // --- CARD TRÁI: BEDLIGHT ---
  char bBuf[44];
  bool bedCrash = isCrashResetCode(bedResetReason);
  snprintf(bBuf, sizeof(bBuf), "Boot #%lu | %s", (unsigned long)bedBootCount, getResetReasonName(bedResetReason));
  drawRowFast(10, 53, 144, bBuf, bedCrash ? UiCol::ROSE_AC : UiCol::EMER_AC, prevBed[0], sizeof(prevBed[0]), prevBedCol[0]);

  uint32_t bedUp = (uint32_t)(millis() / 1000UL);
  snprintf(bBuf, sizeof(bBuf), "Up: %lug%lup | %.1fC", (unsigned long)(bedUp / 3600), (unsigned long)((bedUp % 3600) / 60), temperatureRead());
  drawRowFast(10, 68, 144, bBuf, UiCol::TEXT_PRI, prevBed[1], sizeof(prevBed[1]), prevBedCol[1]);

  snprintf(bBuf, sizeof(bBuf), "RAM: %u/%u KB", (unsigned int)(ESP.getFreeHeap() / 1024U), (unsigned int)(ESP.getMinFreeHeap() / 1024U));
  drawRowFast(10, 83, 144, bBuf, UiCol::TEXT_SEC, prevBed[2], sizeof(prevBed[2]), prevBedCol[2]);

  snprintf(bBuf, sizeof(bBuf), "WF:%ddBm | Drop:%u/%u", WiFi.RSSI(), (unsigned)bedWifiDrops.load(), (unsigned)bedFbFails.load());
  drawRowFast(10, 98, 144, bBuf, UiCol::TEXT_MUTE, prevBed[3], sizeof(prevBed[3]), prevBedCol[3]);

  snprintf(bBuf, sizeof(bBuf), "ESP-NOW Err: %u | SD:%s", (unsigned)bedEspNowFails.load(), sdCardMounted.load() ? "OK" : "NO");
  drawRowFast(10, 113, 144, bBuf, sdCardMounted ? UiCol::EMER_AC : UiCol::WARN_AC, prevBed[4], sizeof(prevBed[4]), prevBedCol[4]);

  // --- CARD PHẢI: FFT MATRIX ---
  unsigned long nowMs = millis();
  bool fftOn = fftHealthOnline && lastFftHealthMs > 0 &&
               (int32_t)(nowMs - lastFftHealthMs) < (int32_t)ESPNOW_HEALTH_TIMEOUT_MS;
  drawRowFast(168, 38, 144, fftOn ? "2. FFT 32x16 [ONLINE]" : "2. FFT 32x16 [CHỜ]",
              fftOn ? UiCol::EMER_AC : UiCol::WARN_AC, prevFftTitle, sizeof(prevFftTitle), prevFftTitleCol);

  if (lastFftHealth.bootCount > 0) {
    bool fftCrash = isCrashResetCode(lastFftHealth.resetReason);
    snprintf(bBuf, sizeof(bBuf), "Boot #%lu | %s", (unsigned long)lastFftHealth.bootCount, getResetReasonName(lastFftHealth.resetReason));
    drawRowFast(168, 53, 144, bBuf, fftCrash ? UiCol::ROSE_AC : UiCol::EMER_AC, prevFft[0], sizeof(prevFft[0]), prevFftCol[0]);

    snprintf(bBuf, sizeof(bBuf), "Up:%lug%lup | %.1fC", (unsigned long)(lastFftHealth.uptimeSec / 3600), (unsigned long)((lastFftHealth.uptimeSec % 3600) / 60), lastFftHealth.chipTempX10 / 10.0f);
    drawRowFast(168, 68, 144, bBuf, UiCol::TEXT_PRI, prevFft[1], sizeof(prevFft[1]), prevFftCol[1]);

    snprintf(bBuf, sizeof(bBuf), "RAM: %u/%u KB", lastFftHealth.freeHeapKb, lastFftHealth.minFreeHeapKb);
    drawRowFast(168, 83, 144, bBuf, UiCol::TEXT_SEC, prevFft[2], sizeof(prevFft[2]), prevFftCol[2]);

    snprintf(bBuf, sizeof(bBuf), "LED:%umA (%u%%) %ums", lastFftHealth.estCurrentMa, lastFftHealth.powerScalePct, lastFftHealth.maxFrameMs);
    drawRowFast(168, 98, 144, bBuf, (lastFftHealth.powerScalePct < 90) ? UiCol::AMBER_AC : UiCol::CYAN_AC, prevFft[3], sizeof(prevFft[3]), prevFftCol[3]);

    if (fftEnvOnline && (int32_t)(nowMs - lastFftEnvMs) < (int32_t)ESPNOW_ENV_TIMEOUT_MS) {
      if (roomLuxValid) {
        snprintf(bBuf, sizeof(bBuf), "SHT:%s SCD:%s %ldLx",
                 (lastFftEnv.sensorFlags & ENV_FLAG_SHT45_OK) ? "OK" : "--",
                 (lastFftEnv.sensorFlags & ENV_FLAG_SCD40_OK) ? "OK" : "--",
                 (long)lroundf(max(0.0f, roomAmbientLux)));
      } else {
        snprintf(bBuf, sizeof(bBuf), "SHT:%s SCD:%s RTC:%s",
                 (lastFftEnv.sensorFlags & ENV_FLAG_SHT45_OK) ? "OK" : "--",
                 (lastFftEnv.sensorFlags & ENV_FLAG_SCD40_OK) ? "OK" : "--",
                 (lastFftEnv.sensorFlags & ENV_FLAG_DS3231_OK) ? ((lastFftEnv.sensorFlags & ENV_FLAG_RTC_VALID) ? "OK" : "0") : "--");
      }
      bool allSensOk = (lastFftEnv.sensorFlags & ENV_FLAG_SHT45_OK) &&
                       (lastFftEnv.sensorFlags & ENV_FLAG_SCD40_OK) &&
                       (lastFftEnv.sensorFlags & ENV_FLAG_RTC_VALID) &&
                       roomLuxValid;
      drawRowFast(168, 113, 144, bBuf, allSensOk ? UiCol::EMER_AC : UiCol::AMBER_AC, prevFft[4], sizeof(prevFft[4]), prevFftCol[4]);
    } else {
      snprintf(bBuf, sizeof(bBuf), "Drop WF:%u NOW:%u I2C:%u", lastFftHealth.wifiDrops, lastFftHealth.espNowFails, lastFftHealth.i2cRecoveries);
      drawRowFast(168, 113, 144, bBuf, UiCol::TEXT_MUTE, prevFft[4], sizeof(prevFft[4]), prevFftCol[4]);
    }
  } else {
    drawRowFast(168, 53, 144, "", cardBg, prevFft[0], sizeof(prevFft[0]), prevFftCol[0]);
    drawRowFast(168, 68, 144, "Chưa nhận gói Health FFT", UiCol::TEXT_MUTE, prevFft[1], sizeof(prevFft[1]), prevFftCol[1]);
    drawRowFast(168, 83, 144, "", cardBg, prevFft[2], sizeof(prevFft[2]), prevFftCol[2]);
    drawRowFast(168, 98, 144, "", cardBg, prevFft[3], sizeof(prevFft[3]), prevFftCol[3]);
    drawRowFast(168, 113, 144, "", cardBg, prevFft[4], sizeof(prevFft[4]), prevFftCol[4]);
  }

  // --- KHUNG DƯỚI: 5 DÒNG NHẬT KÝ SỰ KIỆN MỚI NHẤT ---
  HealthLogEntry snap[5] = {};
  int nShow = 0;
  auto grabRecent = [&]() {
    int total = healthLogCount;
    nShow = min(5, total);
    for (int i = 0; i < nShow; i++) {
      int idx = (healthLogHead - 1 - i + HEALTH_LOG_CAP) % HEALTH_LOG_CAP;
      snap[i] = healthLogBuf[idx];
    }
  };
  bool gotSnap = false;
  if (!healthMutex) {
    grabRecent();
    gotSnap = true;
  } else if (xSemaphoreTake(healthMutex, pdMS_TO_TICKS(20)) == pdTRUE) {
    grabRecent();
    xSemaphoreGive(healthMutex);
    gotSnap = true;
  }

  if (gotSnap) {
    for (int i = 0; i < 5; i++) {
      int ly = 154 + i * 16;
      if (nShow == 0) {
        if (i == 0) {
          drawRowFast(10, ly, 300, "Chưa có sự cố nào được ghi nhận.", UiCol::TEXT_MUTE, prevLog[i], sizeof(prevLog[i]), prevLogCol[i]);
        } else {
          drawRowFast(10, ly, 300, "", cardBg, prevLog[i], sizeof(prevLog[i]), prevLogCol[i]);
        }
      } else if (i < nShow) {
        uint16_t col = (strcmp(snap[i].lvl, "CRIT") == 0) ? UiCol::ROSE_AC
                     : ((strcmp(snap[i].lvl, "WARN") == 0) ? UiCol::WARN_AC : UiCol::TEXT_SEC);
        char line[72];
        snprintf(line, sizeof(line), "%s [%s] %.36s", snap[i].ts, snap[i].dev, snap[i].msg);
        drawRowFast(10, ly, 300, line, col, prevLog[i], sizeof(prevLog[i]), prevLogCol[i]);
      } else {
        drawRowFast(10, ly, 300, "", cardBg, prevLog[i], sizeof(prevLog[i]), prevLogCol[i]);
      }
    }
  } else {
    healthTabDataDirty = true;
  }

  lcd.endWrite();
}


TouchAction checkTouchAction(uint16_t x, uint16_t y, int* outParam) {
  if (currentTab == 0) {
    // Top Bar (Y <= 30)
    if (y <= 30) {
      if (x <= 248) return ACT_OPEN_HEALTH_TAB;
      return ACT_OPEN_SETTINGS;
    }
    // Chạm Card Phải để mở Tab 5 Thời tiết (Y = 33..166)
    if (x >= 176 && x <= 316 && y >= 33 && y <= 166) {
      return ACT_OPEN_WEATHER_TAB;
    }
    // Thanh kéo độ sáng đèn trên Card Trái (Y = 52..78)
    if (y >= 52 && y <= 78 && x >= 8 && x <= 172) {
      if (outParam) {
        int br = map(constrain((int)x, 12, 164), 12, 164, 0, MAX_BRIGHTNESS);
        *outParam = br;
      }
      return ACT_SLIDER_BRIGHTNESS;
    }
    // Nút Quạt, Auto & Thủ công tạm trên Card Trái (Y = 79..106)
    if (y >= 79 && y <= 106) {
      if (x >= 10 && x <= 61)  return ACT_BTN_FAN;
      if (x >= 62 && x <= 115) return ACT_TOGGLE_AUTO_MODE;
      if (x >= 116 && x <= 168) return ACT_TOGGLE_BED_TEMP_MANUAL;
    }
    // 5 Ô Nút Bấm nhanh ở đáy (Y = 170..238)
    if (y >= 170 && y <= 238) {
      for (int s = 0; s < 5; s++) {
        int bx = 0, bw = 0;
        getDashboardSlotRect(s, bx, bw);
        if ((int)x >= (bx - 2) && (int)x <= (bx + bw + 2)) {
          if (outParam) *outParam = s;
          return ACT_EXECUTE_DASH_SLOT;
        }
      }
    }
  } else if (currentTab == 1) {
    // TAB 1: CÀI ĐẶT (4 SUB-TAB: ĐÈN, FFT, T.ĐỘNG, HỆ THỐNG)
    if (y <= 30) {
      if (x >= 2   && x <= 49)  return ACT_CFG_SUBTAB_BEDLIGHT;
      if (x >= 50  && x <= 94)  return ACT_CFG_SUBTAB_FFT;
      if (x >= 95  && x <= 157) return ACT_CFG_SUBTAB_AUTO;
      if (x >= 158 && x <= 233) return ACT_CFG_SUBTAB_SYSTEM;
    }
    if (settingsSubTab == 3) {
      if (y >= 34 && y <= 98) {
        if (x >= 4 && x <= 158)   return ACT_OPEN_BUTTON_EDITOR;
        if (x >= 162 && x <= 316) return ACT_OPEN_HEALTH_TAB;
      }
      if (y >= 100 && y <= 144 && x >= 4 && x <= 316) {
        return ACT_TOGGLE_SD_EJECT;
      }
      if (y >= 146 && y <= 196) {
        if (x >= 4 && x <= 158)   return ACT_HARD_RESET;
        if (x >= 162 && x <= 316) return ACT_FFT_REBOOT;
      }
      if (y >= 198 && y <= 238 && x >= 236) {
        return ACT_CFG_BACK;
      }
    } else {
      if (y >= 34 && y <= 168) {
        int row = (y - 34) / 27;
        if (row >= 0 && row < 5) {
          if (outParam) *outParam = row;
          return ACT_CFG_SELECT_ROW;
        }
      }
      if (y >= 172 && y <= 238) {
        if (x >= 4   && x <= 63)  return ACT_CFG_MINUS;
        if (x >= 65  && x <= 123) return ACT_CFG_PLUS;
        if (x >= 125 && x <= 203) return ACT_CFG_SAVE;
        if (x >= 205 && x <= 261) return ACT_CFG_DEFAULTS;
        if (x >= 263 && x <= 318) return ACT_CFG_BACK;
      }
    }
  } else if (currentTab == 2) {
    // TAB 2: GIF SCREENSAVER
    if (y <= 36) {
      if (x <= 110) return ACT_GIF_TOGGLE_HUD;
      if (x >= 210) return ACT_GIF_TOGGLE_PIN;
    }
    return ACT_GIF_NEXT;
  } else if (currentTab == 3) {
    // TAB 3: ĐIỀU KHIỂN LED MATRIX FFT
    if (y <= 30) {
      if (x <= 70) return ACT_FFT_BACK;
    }
    // Slider 1: Độ sáng LED (Y = 94..120)
    if (y >= 94 && y <= 120) {
      if (x <= 36) return ACT_FFT_BTN_BR_MINUS;
      if (x >= 280) return ACT_FFT_BTN_BR_PLUS;
      if (outParam) {
        *outParam = map(constrain((int)x, 40, 276), 40, 276, 10, 255);
      }
      return ACT_FFT_SLIDER_BRIGHTNESS;
    }
    // Slider 2: Tốc độ hiệu ứng (Y = 124..150)
    if (y >= 124 && y <= 150) {
      if (x <= 36) return ACT_FFT_BTN_SPD_MINUS;
      if (x >= 280) return ACT_FFT_BTN_SPD_PLUS;
      if (outParam) {
        *outParam = map(constrain((int)x, 40, 276), 40, 276, 10, 200);
      }
      return ACT_FFT_SLIDER_SPEED;
    }
    // Hàng 5 nút nguồn, tự động, tạm & theme (Y = 152..188)
    if (y >= 152 && y <= 188) {
      if (x >= 4   && x <= 73)  return ACT_FFT_POWER_TOGGLE;
      if (x >= 74  && x <= 145) return ACT_FFT_AUTO_SYNC;
      if (x >= 146 && x <= 225) return ACT_TOGGLE_FFT_TEMP_MANUAL;
      if (x >= 226 && x <= 270) return ACT_FFT_THEME_PREV;
      if (x >= 271 && x <= 318) return ACT_FFT_THEME_NEXT;
    }
    // Lưới 8 nút chọn Theme trực tiếp (4 cột x 2 hàng, Y = 190..238)
    if (y >= 190 && y <= 238) {
      int row = (y < 213) ? 0 : 1;
      int col = ((int)x - 6) / 78;
      if (col >= 0 && col < 4) {
        int thm = row * 4 + col;
        if (thm >= 0 && thm < FFT_THEME_COUNT) {
          if (outParam) *outParam = thm;
          return ACT_FFT_SELECT_THEME;
        }
      }
    }
  } else if (currentTab == 4) {
    // TAB 4: CÀI ĐẶT PHÍM REMOTE IR (2 SUB-TAB: BEDLIGHT & LED FFT)
    if (y <= 30) {
      if (x <= 30) return ACT_IR_BACK;
      if (x >= 31 && x <= 113) return ACT_IR_SUBTAB_BEDLIGHT;
      if (x >= 115 && x <= 190) return ACT_IR_SUBTAB_FFT;
      if (x >= 192 && x <= 233) return ACT_IR_CLEAR_KEY;
      if (x >= 235 && x <= 276) return ACT_IR_RESET;
      if (x >= 278) return ACT_IR_SAVE;
    }
    // Lưới các ô phím (Y = 52..234)
    if (y >= 52 && y <= 234) {
      if (irSubTab == 0) {
        int row = (y - 53) / 36;
        if (row >= 0 && row < 5) {
          int col = (x - 4) / 106;
          if (col >= 0 && col < 3) {
            int idx = col * 5 + row;
            if (idx >= 0 && idx < 13) {
              if (outParam) *outParam = idx;
              return ACT_IR_SELECT_KEY;
            }
          }
        }
      } else {
        int row = (y - 53) / 30;
        if (row >= 0 && row < 6) {
          int col = (x - 4) / 106;
          if (col >= 0 && col < 3) {
            int idx = 13 + col * 6 + row;
            if (idx >= 13 && idx < TOTAL_IR_KEYS) {
              if (outParam) *outParam = idx;
              return ACT_IR_SELECT_KEY;
            }
          }
        }
      }
    }
  } else if (currentTab == 5) {
    // TAB 5: DỰ BÁO THỜI TIẾT TRONG NGÀY & TRONG TUẦN
    if (y <= 28) {
      if (x >= 250) return ACT_WEATHER_BACK;
      if (x >= 189 && x < 250) return ACT_WEATHER_REFRESH;
      if (favLocCount > 0) {
        if (x < 30) return ACT_WEATHER_LOC_PREV;
        return ACT_WEATHER_LOC_NEXT;
      }
    }
  } else if (currentTab == 6) {
    // TAB 6: GIÁM SÁT 2 ESP32 & LOG SỰ CỐ
    if (y <= 30) {
      if (x <= 70) return ACT_HEALTH_BACK;
      if (x >= 246) return ACT_HEALTH_CLEAR;
    }
  }
  return ACT_NONE;
}


void adjustSettingRow(int row, int dir) {
  if (settingsSubTab == 3) return;

  if (settingsSubTab == 1) {
    switch (row) {
      case 0:
        settings.fftEveBr = clampFftHw((int)settings.fftEveBr + dir * 5, settings.fftUnlockLvl);
        sendFftCommand(CMD_SYNC_HEARTBEAT);
        break;
      case 1:
        settings.fftNightBr = clampFftHw((int)settings.fftNightBr + dir * 5, settings.fftUnlockLvl);
        sendFftCommand(CMD_SYNC_HEARTBEAT);
        break;
      case 2:
        fftSpeedPercent = (uint8_t)constrain((int)fftSpeedPercent + dir * 5, 10, 200);
        sendFftCommand(CMD_SET_SPEED, fftSpeedPercent);
        break;
      case 3:
        setFftAutoEnabled(!fftAutoEnabled);
        break;
      case 4:
        settings.fftDayBr = clampFftHw((int)settings.fftDayBr + dir * 5, settings.fftUnlockLvl);
        sendFftCommand(CMD_SYNC_HEARTBEAT);
        break;
    }
    settingsDirtyRedraw = true;
    return;
  }

  if (settingsSubTab == 2) {
    switch (row) {
      case 0:
        settings.fanClimateAuto = !settings.fanClimateAuto;
        lastClimateFanChangeMs = 0;
        break;
      case 1:
        settings.fanTempOnX10 = (uint16_t)constrain((int)settings.fanTempOnX10 + dir * 5, 200, 380);
        lastClimateFanChangeMs = 0;
        break;
      case 2:
        settings.fanCo2OnPpm = (uint16_t)constrain((int)settings.fanCo2OnPpm + dir * 50, 600, 2500);
        lastClimateFanChangeMs = 0;
        break;
      case 3:
        settings.fanAllowDeepSleep = !settings.fanAllowDeepSleep;
        lastClimateFanChangeMs = 0;
        break;
      case 4: {
        int st = (settings.luxLampAuto ? 1 : 0) | (settings.luxFftAuto ? 2 : 0);
        int nxt = (st + (dir > 0 ? 1 : 3)) % 4;
        settings.luxLampAuto = (nxt & 1) != 0;
        settings.luxFftAuto  = (nxt & 2) != 0;
        sendFftCommand(CMD_SYNC_HEARTBEAT);
        break;
      }
    }
    settingsDirtyRedraw = true;
    return;
  }

  switch (row) {
    case 0:
      settings.radarMaxDistCm = constrain((int)settings.radarMaxDistCm + dir * 5, 0, 1000);
      break;
    case 1:
      settings.radarOffDelaySec = constrain((int)settings.radarOffDelaySec + dir * 1, 0, 3600);
      break;
    case 2:
      settings.nightModeBr = constrain((int)settings.nightModeBr + dir * 5, 0, 255);
      break;
    case 3:
      if (dir < 0) {
        stepScheduleTime15m(settings.eveningHour, settings.eveningMin);
      } else {
        stepScheduleTime15m(settings.nightHour, settings.nightMin);
      }
      break;
    case 4:
      if (dir < 0) {
        stepScheduleTime15m(settings.curfewHour, settings.curfewMin);
      } else {
        stepScheduleTime15m(settings.wakeHour, settings.wakeMin);
      }
      break;
  }
  settingsDirtyRedraw = true;
}

