#include "DisplayDriver.h"
#include "DeviceCore.h"
#include "VietnameseFont.h"
#include "Storage.h"

void initBacklight() {
  ledcSetup(LCD_BL_CHANNEL, LCD_BL_FREQ_HZ, LCD_BL_RES_BITS);
  ledcAttachPin(LCD_BL_PIN, LCD_BL_CHANNEL);
  ledcWrite(LCD_BL_CHANNEL, 0);
  lastAppliedBacklight = 0;
}


void setBacklight(uint8_t brightness) {
  if ((int16_t)brightness == lastAppliedBacklight) return;
  lastAppliedBacklight = (int16_t)brightness;
  uint32_t duty = 0;
  if (brightness >= 255) {
    duty = LCD_BL_MAX_DUTY;
  } else if (brightness > 0) {
    duty = ((uint32_t)brightness * LCD_BL_MAX_DUTY + 127UL) / 255UL;
    if (duty < LCD_BL_MIN_NONZERO_DUTY) duty = LCD_BL_MIN_NONZERO_DUTY;
  }
  ledcWrite(LCD_BL_CHANNEL, duty);
}


void wakeScreen() {
  lastTouchOrActivity = millis();
  if (screenDimmed || screenBlanked) {
    setBacklight(settings.lcdBrightActive);
    screenDimmed = false;
    screenBlanked = false;
  }
}


void useVnFont() {
  if (vnFontReady) {
    lcd.setFont(&vnFont);
    lcd.setTextSize(1);
  } else {
    lcd.setFont(&lgfx::fonts::Font0);
    lcd.setTextSize(1);
  }
}


void useMonoFont(uint8_t size) {
  lcd.setFont(&lgfx::fonts::Font0);
  lcd.setTextSize(size);
}


void initDisplayAndTouch() {
  initBacklight();

  lcd.init();
  lcd.setRotation(1); // Landscape (320 x 240)
  lcd.fillScreen(TFT_BLACK);
  vnFontWrapper.set(vnFont10_vlw, sizeof(vnFont10_vlw));
  vnFontReady = vnFont.loadFont(&vnFontWrapper);
  useVnFont();
  setBacklight(settings.lcdBrightActive);

  // Nâng bus I2C lên 400kHz Fast Mode (tương thích cả FT6336G và DF2301Q)
  Wire.setPins(CTP_SDA, CTP_SCL);
  Wire.begin(CTP_SDA, CTP_SCL, 400000U);
  Wire.setTimeOut(50);

  pinMode(CTP_RST, OUTPUT);
  digitalWrite(CTP_RST, LOW);
  delay(10);
  digitalWrite(CTP_RST, HIGH);
  delay(150);

  pinMode(CTP_INT, INPUT_PULLUP);

  Wire.beginTransmission(FT6336_ADDR);
  if (Wire.endTransmission() == 0) {
    Serial.println("[TOUCH] FT6336G (0x38) SAN SANG (Che do sieu nhay).");
    touchAvailable = true;

    Wire.beginTransmission(FT6336_ADDR);
    Wire.write(0x80);
    Wire.write(14);
    Wire.endTransmission();

    Wire.beginTransmission(FT6336_ADDR);
    Wire.write(0x86);
    Wire.write(0x00);
    Wire.endTransmission();

    Wire.beginTransmission(FT6336_ADDR);
    Wire.write(0x88);
    Wire.write(6);
    Wire.endTransmission();

    Wire.beginTransmission(FT6336_ADDR);
    Wire.write(0xA4);
    Wire.write(0x00);
    Wire.endTransmission();
  } else {
    Serial.println("[TOUCH] Khong tim thay FT6336G (0x38).");
    touchAvailable = false;
  }

  lastTouchOrActivity = millis();
  screenDimmed = false;
}


bool getTouch(uint16_t *x, uint16_t *y) {
  static bool waitReleaseAfterWake = false;
  static unsigned long wakeTouchLastMs = 0;

  if (!touchAvailable) return false;
  if (digitalRead(CTP_INT) == HIGH) {
    if (waitReleaseAfterWake && (millis() - wakeTouchLastMs > 100UL)) {
      waitReleaseAfterWake = false;
    }
    return false;
  }

  uint8_t d[5];
  Wire.beginTransmission(FT6336_ADDR);
  Wire.write(0x02);
  if (Wire.endTransmission(false) != 0) return false;

  Wire.requestFrom((uint8_t)FT6336_ADDR, (uint8_t)5);
  for (int i = 0; i < 5; i++) {
    d[i] = Wire.available() ? Wire.read() : 0;
  }

  if ((d[0] & 0x0F) == 0) {
    if (waitReleaseAfterWake && (millis() - wakeTouchLastMs > 100UL)) {
      waitReleaseAfterWake = false;
    }
    return false;
  }

  uint16_t rx = ((uint16_t)(d[1] & 0x0F) << 8) | d[2];
  uint16_t ry = ((uint16_t)(d[3] & 0x0F) << 8) | d[4];
  if (rx >= 240 || ry >= 320) return false;

  *x = constrain(319 - ry, 0, 319);
  *y = constrain(rx, 0, 239);

  bool wasBlanked = screenBlanked;
  noteUserAwakeInteraction();
  wakeScreen();
  // Nếu màn hình đang tắt hẳn đèn nền trong giờ ngủ sâu, nuốt trọn cú chạm đánh thức cho tới khi nhả tay
  if (wasBlanked || waitReleaseAfterWake) {
    waitReleaseAfterWake = true;
    wakeTouchLastMs = millis();
    return false;
  }
  return true;
}


const char* getWeatherDesc(int code) {
  if (code == 0) return "Trời quang";
  if (code <= 3) return "Nhiều mây";
  if (code <= 48) return "Sương mù";
  if (code <= 55) return "Mưa phùn";
  if (code <= 65) return "Có mưa";
  if (code <= 82) return "Mưa rào";
  if (code >= 95) return "Giông sét";
  return "Có mưa";
}


int getDayPeriod(int hour) {
  if (hour >= 5 && hour <= 10)  return 0; // Bình minh / Buổi sáng
  if (hour >= 11 && hour <= 15) return 1; // Mặt trời đứng bóng / Buổi trưa
  if (hour >= 16 && hour <= 18) return 2; // Hoàng hôn / Buổi chiều
  return 3;                               // Mặt trăng & sao / Ban đêm
}


void drawDayPeriodIcon(int x, int y, int hour, uint16_t bgCol) {
  int period = getDayPeriod(hour);
  const char* pngPaths[4] = {
    "/icons/morning.png",
    "/icons/noon.png",
    "/icons/afternoon.png",
    "/icons/night.png"
  };

  lcd.fillRect(x, y, 28, 28, bgCol);

  // Nếu trên thẻ SD có sẵn file PNG -> Vẽ trực tiếp từ thẻ SD
  if (sdCardMounted && SD_MMC.exists(pngPaths[period])) {
    lcd.drawPngFile(SD_MMC, pngPaths[period], x, y, 28, 28);
    return;
  }

  // Fallback Vector sắc nét nếu chưa chép file PNG vào thẻ
  int cx = x + 14;
  int cy = y + 14;
  if (period == 0) {
    // SÁNG (Bình minh): Đường chân trời + Nửa mặt trời mọc + Tia nắng ấm
    uint16_t sunCol = lcd.color565(255, 200, 40);
    lcd.fillCircle(cx, cy + 3, 6, sunCol);
    lcd.fillRect(x + 2, cy + 4, 24, 10, bgCol);
    lcd.drawFastHLine(x + 3, cy + 4, 22, lcd.color565(120, 180, 255));
    lcd.drawLine(cx, cy - 7, cx, cy - 4, sunCol);
    lcd.drawLine(cx - 7, cy - 4, cx - 5, cy - 2, sunCol);
    lcd.drawLine(cx + 7, cy - 4, cx + 5, cy - 2, sunCol);
  } else if (period == 1) {
    // TRƯA (Nắng gắt): Mặt trời tròn rực rỡ giữa trời + 8 tia nắng
    uint16_t sunCol = lcd.color565(255, 225, 0);
    lcd.fillCircle(cx, cy, 6, sunCol);
    for (int a = 0; a < 8; a++) {
      float rad = a * 0.785398f;
      int x1 = cx + (int)roundf(cosf(rad) * 8.0f);
      int y1 = cy + (int)roundf(sinf(rad) * 8.0f);
      int x2 = cx + (int)roundf(cosf(rad) * 11.0f);
      int y2 = cy + (int)roundf(sinf(rad) * 11.0f);
      lcd.drawLine(x1, y1, x2, y2, sunCol);
    }
  } else if (period == 2) {
    // CHIỀU (Hoàng hôn): Mặt trời cam đỏ lặn dần xuống sóng nước
    uint16_t setCol = lcd.color565(255, 110, 30);
    lcd.fillCircle(cx, cy + 2, 7, setCol);
    lcd.fillRect(x + 2, cy + 3, 24, 11, bgCol);
    lcd.drawFastHLine(x + 2, cy + 3, 24, lcd.color565(255, 160, 60));
    lcd.drawFastHLine(x + 5, cy + 7, 18, lcd.color565(90, 140, 210));
  } else {
    // ĐÊM: Mặt trăng lưỡi liềm vàng dịu + 2 ngôi sao
    uint16_t moonCol = lcd.color565(255, 230, 110);
    lcd.fillCircle(cx - 1, cy + 1, 7, moonCol);
    lcd.fillCircle(cx + 3, cy - 2, 6, bgCol);
    lcd.drawPixel(x + 5, y + 6, TFT_WHITE);
    lcd.drawPixel(x + 22, y + 7, TFT_CYAN);
    lcd.drawPixel(x + 20, y + 20, TFT_WHITE);
  }
}


void drawWeatherConditionIcon(int x, int y, int wmoCode, uint16_t bgCol) {
  const char* pngPath = "/icons/clear.png";
  if (wmoCode == 0)       pngPath = "/icons/clear.png";
  else if (wmoCode <= 3)  pngPath = "/icons/cloudy.png";
  else if (wmoCode <= 48) pngPath = "/icons/fog.png";
  else if (wmoCode <= 82) pngPath = "/icons/rain.png";
  else                    pngPath = "/icons/storm.png";

  lcd.fillRect(x, y, 28, 28, bgCol);

  if (sdCardMounted && SD_MMC.exists(pngPath)) {
    lcd.drawPngFile(SD_MMC, pngPath, x, y, 28, 28);
    return;
  }

  // Fallback Vector cho Thời tiết
  uint16_t cloudCol = lcd.color565(195, 210, 225);
  if (wmoCode == 0) {
    // Trời quang: Ngôi sao lấp lánh / Nắng đẹp
    uint16_t col = lcd.color565(100, 230, 160);
    lcd.fillCircle(x + 14, y + 14, 5, col);
    lcd.drawCircle(x + 14, y + 14, 9, col);
  } else if (wmoCode <= 3) {
    // Nhiều mây
    lcd.fillCircle(x + 10, y + 15, 5, cloudCol);
    lcd.fillCircle(x + 16, y + 12, 6, cloudCol);
    lcd.fillCircle(x + 21, y + 15, 4, cloudCol);
    lcd.fillRect(x + 10, y + 14, 11, 6, cloudCol);
  } else if (wmoCode <= 48) {
    // Sương mù
    for (int i = 0; i < 3; i++) {
      lcd.drawFastHLine(x + 4, y + 9 + i * 5, 20, cloudCol);
      lcd.drawFastHLine(x + 6, y + 10 + i * 5, 16, cloudCol);
    }
  } else if (wmoCode <= 82) {
    // Mưa: Đám mây + 3 hạt mưa xanh
    lcd.fillCircle(x + 10, y + 11, 4, cloudCol);
    lcd.fillCircle(x + 15, y + 9, 5, cloudCol);
    lcd.fillCircle(x + 20, y + 11, 4, cloudCol);
    lcd.fillRect(x + 10, y + 10, 10, 5, cloudCol);
    uint16_t dropCol = lcd.color565(70, 185, 255);
    lcd.drawLine(x + 9,  y + 18, x + 7,  y + 24, dropCol);
    lcd.drawLine(x + 15, y + 18, x + 13, y + 24, dropCol);
    lcd.drawLine(x + 21, y + 18, x + 19, y + 24, dropCol);
  } else {
    // Giông sét: Đám mây xám + Tia sét vàng
    uint16_t darkCloud = lcd.color565(140, 155, 175);
    lcd.fillCircle(x + 10, y + 10, 4, darkCloud);
    lcd.fillCircle(x + 15, y + 8, 5, darkCloud);
    lcd.fillCircle(x + 20, y + 10, 4, darkCloud);
    lcd.fillRect(x + 10, y + 9, 10, 5, darkCloud);
    lcd.drawLine(x + 16, y + 14, x + 12, y + 20, TFT_YELLOW);
    lcd.drawLine(x + 12, y + 20, x + 16, y + 20, TFT_YELLOW);
    lcd.drawLine(x + 16, y + 20, x + 13, y + 26, TFT_YELLOW);
  }
}


ActionDesc getActionDesc(uint8_t id) {
  switch (id) {
    case ACT_ID_LAMP_TOGGLE:    return {"ĐÈN", "BẬT/TẮT", "ĐÈN", 0x2465};
    case ACT_ID_FAN_TOGGLE:     return {"QUẠT", "BẬT/TẮT", "QUẠT", 0x1376};
    case ACT_ID_FAN_ON:         return {"QUẠT", "BẬT", "QUẠT ON", 0x1376};
    case ACT_ID_NIGHT_MODE:     return {"CHẾ ĐỘ", "NGỦ ĐÊM", "NGỦ", 0x71B5};
    case ACT_ID_LAMP_MINUS:     return {"-", "SÁNG", "SÁNG -", 0x29C8};
    case ACT_ID_LAMP_PLUS:      return {"+", "SÁNG", "SÁNG +", 0x29C8};
    case ACT_ID_LAMP_MAX:       return {"ĐÈN", "TỐI ĐA", "TỐI ĐA", 0xEAA2};
    case ACT_ID_OFF_ALL:        return {"TẮT", "TẤT CẢ", "TẮT HẾT", 0xB924};
    case ACT_ID_OPEN_GIF:       return {"XEM", "GIF", "GIF", 0x0C93};
    case ACT_ID_SD_TOGGLE:      return {"THÁO", "THẺ SD", "THẺ SD", 0xB4A2};

    case ACT_ID_FFT_POWER:      return {"FFT", "BẬT/TẮT", "FFT ON", 0x05B5};
    case ACT_ID_FFT_AUTO:       return {"TỰ ĐỘNG", "FFT", "TĐ FFT", 0x24C8};
    case ACT_ID_FFT_NIGHT:      return {"FFT", "NGỦ/MAX", "FFT NGỦ", 0x71B5};
    case ACT_ID_FFT_BR_UP:      return {"FFT +", "SÁNG", "FFT +", 0x4A6B};
    case ACT_ID_FFT_BR_DOWN:    return {"FFT -", "SÁNG", "FFT -", 0x4A6B};
    case ACT_ID_FFT_SPD_UP:     return {"FFT +", "TỐC ĐỘ", "SPD +", 0x62AA};
    case ACT_ID_FFT_SPD_DOWN:   return {"FFT -", "TỐC ĐỘ", "SPD -", 0x62AA};
    case ACT_ID_FFT_THEME_PREV: return {"CHỦ ĐỀ", "< TRÁI", "THM <", 0x52AC};
    case ACT_ID_FFT_THEME_NEXT: return {"CHỦ ĐỀ", "PHẢI >", "THM >", 0x52AC};
    case ACT_ID_FFT_THEME_0:    return {"CHỦ ĐỀ 0", "F1 INFO", "T0:F1", 0x04F5};
    case ACT_ID_FFT_THEME_1:    return {"CHỦ ĐỀ 1", "LỬA", "T1:LỬA", 0xD262};
    case ACT_ID_FFT_THEME_2:    return {"CHỦ ĐỀ 2", "MƯA", "T2:MƯA", 0x0644};
    case ACT_ID_FFT_THEME_3:    return {"CHỦ ĐỀ 3", "SÓNG", "T3:SÓNG", 0x037B};
    case ACT_ID_FFT_THEME_4:    return {"CHỦ ĐỀ 4", "NYAN", "T4:NYAN", 0x999B};
    case ACT_ID_FFT_THEME_5:    return {"CHỦ ĐỀ 5", "BÁNH KEM", "T5:BÁNH", 0xD1CA};
    case ACT_ID_FFT_THEME_6:    return {"CHỦ ĐỀ 6", "SAO BĂNG", "T6:SB", 0x41B3};
    case ACT_ID_FFT_THEME_7:    return {"CHỦ ĐỀ 7", "PHÒNG NGỦ", "T7:PHÒNG", 0x0554};
    case ACT_ID_AUTO_TOGGLE:    return {"TỰ ĐỘNG", "ĐÈN", "TĐ ĐÈN", 0x14A8};
    case ACT_ID_SCREEN_LEFT:    return {"MÀN", "< TRÁI", "MH <", 0x2355};
    case ACT_ID_SCREEN_RIGHT:   return {"MÀN", "PHẢI >", "MH >", 0x2355};
    case ACT_ID_TOGGLE_HEALTH:  return {"BẢNG", "TRẠNG THÁI", "TR.THÁI", 0x04D4};
    case ACT_ID_BED_TEMP_MANUAL: return {"TẠM", "ĐÈN/Q", "TẠM ĐÈN", 0xC440};
    case ACT_ID_FFT_TEMP_MANUAL: return {"TẠM", "LED FFT", "TẠM FFT", 0xC440};
    default:                    return {"--", "--", "--", 0x39E7};
  }
}


void resetDashboardCache() {
  uiCache.initialized = false;
  uiCache.roomLuxInt = -1;
  settingsDirtyRedraw = true;
  settingsCache.initialized = false;
  fftTabDirtyRedraw = true;
  fftCache.initialized = false;
  editorTabDirtyRedraw = true;
}


static bool isStepActionId(uint8_t id) {
  return (id == ACT_ID_LAMP_MINUS || id == ACT_ID_LAMP_PLUS);
}


void getDashboardSlotRect(int slot, int& bx, int& bw) {
  if (isStepActionId(dashboardSlots[3]) && isStepActionId(dashboardSlots[4])) {
    if (slot == 0)      { bx = 6;   bw = 70; }
    else if (slot == 1) { bx = 81;  bw = 70; }
    else if (slot == 2) { bx = 156; bw = 70; }
    else if (slot == 3) { bx = 231; bw = 38; }
    else                { bx = 274; bw = 38; }
  } else {
    bx = 6 + slot * 62;
    bw = 58;
  }
}


void drawRstButton(uint8_t holdPct) {
  const int bx = 6, by = 148, bw = 150, bh = 46;
  uint16_t baseCol = UiCol::ROSE_BG;
  uint16_t fillCol = UiCol::WARN_AC;
  uint16_t brdCol  = (holdPct > 0) ? UiCol::AMBER_AC : UiCol::ROSE_AC;

  lcd.fillRoundRect(bx, by, bw, bh, 6, baseCol);
  if (holdPct > 0) {
    int fillW = map(constrain(holdPct, 0, 100), 0, 100, 0, bw - 4);
    if (fillW > 0) {
      lcd.fillRect(bx + 2, by + 2, fillW, bh - 4, fillCol);
    }
  }
  lcd.drawRoundRect(bx, by, bw, bh, 6, brdCol);
  useVnFont();
  lcd.setTextColor(UiCol::TEXT_PRI);
  lcd.drawCenterString("RST BEDLIGHT", bx + bw / 2, by + 7);
  lcd.setTextColor(holdPct > 0 ? UiCol::TEXT_PRI : UiCol::TEXT_SEC);
  lcd.drawCenterString(holdPct > 0 ? "Đang giữ..." : "Giữ 1s để Reset", bx + bw / 2, by + 24);
}


void drawFftRstButton(uint8_t holdPct) {
  const int bx = 164, by = 148, bw = 150, bh = 46;
  bool fftOn = fftNodeOnline && lastFftTelemetryMs > 0 &&
               (int32_t)(millis() - lastFftTelemetryMs) < (int32_t)ESPNOW_TELEM_TIMEOUT_MS;
  uint16_t baseCol = UiCol::WARN_BG;
  uint16_t fillCol = UiCol::AMBER_BAR;
  uint16_t brdCol  = (holdPct > 0) ? UiCol::AMBER_AC : (fftOn ? UiCol::WARN_AC : UiCol::BORDER);

  lcd.fillRoundRect(bx, by, bw, bh, 6, baseCol);
  if (holdPct > 0) {
    int fillW = map(constrain(holdPct, 0, 100), 0, 100, 0, bw - 4);
    if (fillW > 0) {
      lcd.fillRect(bx + 2, by + 2, fillW, bh - 4, fillCol);
    }
  }
  lcd.drawRoundRect(bx, by, bw, bh, 6, brdCol);
  lcd.fillCircle(bx + bw - 10, by + 10, 3, fftOn ? UiCol::EMER_AC : UiCol::WARN_AC);
  useVnFont();
  lcd.setTextColor(UiCol::TEXT_PRI);
  lcd.drawCenterString("RST LED FFT", bx + bw / 2, by + 7);
  lcd.setTextColor(holdPct > 0 ? UiCol::TEXT_PRI : (fftOn ? UiCol::EMER_AC : UiCol::WARN_AC));
  lcd.drawCenterString(holdPct > 0 ? "Đang giữ..." : (fftOn ? "ONLINE · Giữ 1s" : "CHỜ · Giữ 1s"), bx + bw / 2, by + 24);
}


void drawDashboardSlot(int slot, uint8_t actId, bool isLampOn, bool isFanOn, bool isFftOn, bool autoEnabled, bool fftAutoEn, bool isNightLamp) {
  int bx = 0, bw = 0;
  int by = 172, bh = 62;
  getDashboardSlotRect(slot, bx, bw);

  ActionDesc desc = getActionDesc(actId);
  uint16_t bgCol  = UiCol::TILE_OFF;
  uint16_t brdCol = UiCol::BORDER;
  uint16_t l1Col  = UiCol::TEXT_PRI;
  uint16_t l2Col  = UiCol::TEXT_MUTE;
  uint16_t dotCol = 0;
  const char* line1 = desc.l1;
  const char* line2 = desc.l2;

  if (actId == ACT_ID_LAMP_TOGGLE) {
    line1 = "ĐÈN";
    if (isLampOn) {
      bgCol = UiCol::AMBER_BG; brdCol = UiCol::AMBER_AC;
      l1Col = UiCol::TEXT_PRI; l2Col  = UiCol::AMBER_AC;
      dotCol = UiCol::AMBER_AC; line2 = "ĐANG BẬT";
    } else {
      line2 = "ĐANG TẮT";
    }
  } else if (actId == ACT_ID_FAN_TOGGLE) {
    line1 = "QUẠT";
    if (isFanOn) {
      bgCol = UiCol::SKY_BG; brdCol = UiCol::SKY_AC;
      l1Col = UiCol::TEXT_PRI; l2Col = UiCol::SKY_AC;
      dotCol = UiCol::SKY_AC; line2 = "ĐANG BẬT";
    } else {
      line2 = "ĐANG TẮT";
    }
  } else if (actId == ACT_ID_FFT_POWER) {
    line1 = "LED FFT";
    if (isFftOn) {
      bgCol = UiCol::VIOLET_BG; brdCol = UiCol::VIOLET_AC;
      l1Col = UiCol::TEXT_PRI; l2Col = UiCol::CYAN_AC;
      dotCol = UiCol::CYAN_AC; line2 = "ĐANG BẬT";
    } else {
      line2 = "ĐANG TẮT";
    }
  } else if (actId == ACT_ID_AUTO_TOGGLE) {
    line1 = "AUTO ĐÈN";
    if (autoEnabled) {
      bgCol = UiCol::EMER_BG; brdCol = UiCol::EMER_AC;
      l1Col = UiCol::TEXT_PRI; l2Col = UiCol::EMER_AC;
      dotCol = UiCol::EMER_AC; line2 = "BẬT";
    } else {
      bgCol = UiCol::ROSE_BG; brdCol = UiCol::ROSE_AC;
      l1Col = UiCol::TEXT_PRI; l2Col = UiCol::ROSE_AC;
      line2 = "TẮT";
    }
  } else if (actId == ACT_ID_FFT_AUTO) {
    line1 = "AUTO FFT";
    if (fftAutoEn) {
      bgCol = UiCol::EMER_BG; brdCol = UiCol::EMER_AC;
      l1Col = UiCol::TEXT_PRI; l2Col = UiCol::EMER_AC;
      dotCol = UiCol::EMER_AC; line2 = "BẬT";
    } else {
      bgCol = UiCol::ROSE_BG; brdCol = UiCol::ROSE_AC;
      l1Col = UiCol::TEXT_PRI; l2Col = UiCol::ROSE_AC;
      line2 = "TẮT";
    }
  } else if (actId == ACT_ID_NIGHT_MODE) {
    if (isNightLamp) {
      bgCol = UiCol::VIOLET_BG; brdCol = UiCol::VIOLET_AC;
      l1Col = UiCol::TEXT_PRI; l2Col = UiCol::VIOLET_AC;
      dotCol = UiCol::VIOLET_AC;
      line1 = "NGỦ ĐÊM"; line2 = "ĐANG BẬT";
    } else if (isLampOn) {
      bgCol = UiCol::AMBER_BG; brdCol = UiCol::AMBER_AC;
      l1Col = UiCol::TEXT_PRI; l2Col = UiCol::AMBER_AC;
      dotCol = UiCol::AMBER_AC;
      line1 = "ĐÈN MAX"; line2 = "ĐANG SÁNG";
    } else {
      line1 = "NGỦ/MAX"; line2 = "CHẠM";
    }
  } else if (actId == ACT_ID_OFF_ALL) {
    bgCol = UiCol::ROSE_BG; brdCol = UiCol::ROSE_AC;
    l1Col = UiCol::TEXT_PRI; l2Col = UiCol::ROSE_AC;
    line1 = "TẮT HẾT"; line2 = "TẤT CẢ";
  } else if (actId == ACT_ID_BED_TEMP_MANUAL) {
    line1 = "TẠM ĐÈN";
    if (bedTempManual) {
      bgCol = UiCol::AMBER_BG; brdCol = UiCol::AMBER_AC;
      l1Col = UiCol::TEXT_PRI; l2Col = UiCol::AMBER_AC;
      dotCol = UiCol::AMBER_AC; line2 = "KHÓA 1H";
    } else {
      line2 = "TẮT";
    }
  } else if (actId == ACT_ID_FFT_TEMP_MANUAL) {
    line1 = "TẠM FFT";
    if (fftTempManual) {
      bgCol = UiCol::AMBER_BG; brdCol = UiCol::AMBER_AC;
      l1Col = UiCol::TEXT_PRI; l2Col = UiCol::AMBER_AC;
      dotCol = UiCol::AMBER_AC; line2 = "KHÓA 1H";
    } else {
      line2 = "TẮT";
    }
  }

  lcd.fillRoundRect(bx, by, bw, bh, 7, bgCol);
  lcd.drawRoundRect(bx, by, bw, bh, 7, brdCol);
  if (dotCol != 0) {
    lcd.fillCircle(bx + bw - 8, by + 8, 3, dotCol);
  }
  int cx = bx + bw / 2;

  if (bw < 45 && (line1[0] == '-' || line1[0] == '+')) {
    useMonoFont(2);
    lcd.setTextColor(UiCol::TEXT_PRI, bgCol);
    lcd.drawCenterString(line1, cx, by + 21);
    useVnFont();
  } else {
    useVnFont();
    lcd.setTextColor(l1Col, bgCol);
    lcd.drawCenterString(line1, cx, by + 13);
    lcd.setTextColor(l2Col, bgCol);
    lcd.drawCenterString(line2, cx, by + 33);
  }
}

