#include "Config.h"
#include "Device.h"

// Cờ ghi nhận đã chạy kiểm tra giờ giới nghiêm
bool curfewExecuted = false;

void setup() {
  Serial.begin(115200);
  delay(500);
  Serial.println("\n--- KHOI DONG HE THONG DEN NGU THONG MINH ---");

  // 1. Cấu hình chân MOSFET PWM điều khiển đèn
  ledcSetup(PWM_CHANNEL, PWM_FREQ, PWM_RESOLUTION);
  ledcAttachPin(MOSFET_PIN, PWM_CHANNEL);
  ledcWrite(PWM_CHANNEL, 0);

  // 2. Cấu hình chân Radar HLK-LD2410C
  pinMode(HLK_OUT_PIN, INPUT);
  lastHlkState = digitalRead(HLK_OUT_PIN);

  // 3. Khởi tạo mắt nhận Remote hồng ngoại (IR)
  IrReceiver.begin(IR_RECEIVE_PIN, DISABLE_LED_FEEDBACK);
  Serial.println("IR Remote: San sang");

  // 4. Khởi tạo Module nhận dạng giọng nói DFRobot DF2301Q (UART)
  voiceSerial.begin(9600, SERIAL_8N1, VOICE_RX_PIN, VOICE_TX_PIN);
  if (asr.begin()) {
    Serial.println("Voice DF2301Q: San sang");
    voiceReady = true;
  } else {
    Serial.println("Voice DF2301Q: Loi hoac chua ket noi!");
  }

  // 5. Kết nối WiFi lấy giờ NTP (chờ tối đa 5s, không chặn hệ thống nếu rớt mạng)
  WiFi.mode(WIFI_STA);
  WiFi.begin(ssid, pass);
  Serial.print("WiFi: Dang ket noi de dong bo NTP");
  unsigned long startWifi = millis();
  while (WiFi.status() != WL_CONNECTED && millis() - startWifi < 5000) {
    delay(200);
    Serial.print(".");
  }
  Serial.println();

  if (WiFi.status() == WL_CONNECTED) {
    Serial.println("WiFi: Ket noi thanh cong!");
    syncNTPTime();
  } else {
    Serial.println("WiFi: Khong ket noi duoc, tiep tuc o che do Offline.");
  }
  
  Serial.println("--- HE THONG DA SAN SANG HOAT DONG ---\n");
}

void loop() {
  // 1. Luôn cập nhật hiệu ứng fade đèn (Non-blocking, phản hồi tức thì)
  updateLightFade();

  // 2. Xử lý Remote IR (Quyền ưu tiên cao nhất - Bypass 1h sáng)
  if (IrReceiver.decode()) {
    unsigned long irCode = IrReceiver.decodedIRData.decodedRawData;
    if (irCode > 0) {
      Serial.printf("[IR] Ma nhan duoc: 0x%08lX\n", irCode);
      if (irCode == CODE_POWER_BTN) {
        // Đang sáng -> Tắt; Đang tắt -> Bật (Bypass khung giờ ngủ sâu)
        if (targetBrightness > 0) {
          systemTurnOFF(true);
        } else {
          systemTurnON(true);
        }
      }
      else if (irCode == CODE_NGU) {
        // Đưa về chế độ ngủ dịu nhẹ
        setTargetBrightness(NIGHT_MODE, true);
      }
      else if (irCode == CODE_TANG) {
        changeBrightness(STEP_IR);
      }
      else if (irCode == CODE_GIAM) {
        changeBrightness(-STEP_IR);
      }
      else if (irCode == CODE_EXIT) {
        systemTurnOFF(true);
      }
      delay(150); // Chống dội phím remote
    }
    IrReceiver.resume();
  }

  // 3. Xử lý Lệnh giọng nói DF2301Q (Ưu tiên cao - Bypass 1h sáng)
  if (voiceReady) {
    uint8_t CMDID = asr.getCMDID();
    if (CMDID != 0) {
      Serial.printf("[VOICE] CMDID: %d\n", CMDID);
      switch (CMDID) {
        case 103:
        case 5:
          systemTurnON(true); // Bật đèn
          break;
        case 104:
        case 6:
          systemTurnOFF(true); // Tắt đèn
          break;
        case 7:
          setTargetBrightness(NIGHT_MODE, true); // Chế độ ngủ
          break;
        case 105:
        case 8:
          changeBrightness(STEP_VOICE); // Tăng sáng
          break;
        case 106:
        case 9:
          changeBrightness(-STEP_VOICE); // Giảm sáng
          break;
      }
    }
  }

  // 4. Xử lý Cảm biến hiện diện Radar HLK-LD2410C
  bool currentHlkState = digitalRead(HLK_OUT_PIN);
  if (currentHlkState != lastHlkState) {
    if (currentHlkState == HIGH) {
      Serial.println("[RADAR] Phat hien co nguoi trong phong (HIGH)");
      // Chỉ tự bật nếu đèn chưa bật và người dùng không chủ động tắt tay trước đó
      if (!systemActive && !manualSleep) {
        if (!isDeepSleepTime()) {
          systemTurnON(false);
        } else {
          Serial.println("[RADAR] Trong gio ngu sau (01h-06h), khong tu dong bat den.");
        }
      } else if (manualSleep) {
        Serial.println("[RADAR] Nguoi dung da tat tay truoc do, giu nguyen trang thai tat.");
      }
    } else {
      Serial.println("[RADAR] Khong con nguoi trong phong (LOW)");
      // Người đã rời phòng: Tắt đèn và reset toàn bộ cờ thủ công
      systemTurnOFF(false);
      manualSleep = false;
      manualOverride = false;
    }
    lastHlkState = currentHlkState;
  }

  // 5. Kiểm tra Giờ giới nghiêm tự động tắt (01:00:00 sáng)
  int currentHour = getHour();
  if (currentHour == GIO_TAT_HET) {
    struct tm timeinfo;
    if (!curfewExecuted && getLocalTime(&timeinfo) && timeinfo.tm_min == 0 && timeinfo.tm_sec < 5) {
      // Chỉ tự động tắt nếu đèn bật tự động từ trước (nếu người dùng vừa bật bằng IR/Voice thì không tắt ép buộc)
      if (systemActive && !manualOverride) {
        Serial.println("[CURFEW] 01h00 sang: Tu dong tat den ngu.");
        systemTurnOFF(false);
      }
      curfewExecuted = true;
    }
  } else {
    // Reset cờ kiểm tra khi sang giờ khác
    curfewExecuted = false;
  }
}