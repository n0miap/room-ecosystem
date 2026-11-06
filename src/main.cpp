#include "Config.h"
#include "AudioFFT.h"
#include "APIFetch.h"
#include "GestureControl.h"
#include "Effects.h"

void setup() {
  Serial.begin(115200);

  matrix.begin();
  matrix.setRotation(2);
  matrix.setTextWrap(false);
  matrix.setBrightness(30); 
  matrix.fillScreen(0);

  matrix.setCursor(0, 0); matrix.setTextColor(matrix.Color(0, 255, 255)); matrix.print("WiFi"); matrix.show();

  // Ép ESP32 dùng IP Tĩnh 192.168.100.145 TRƯỚC KHI kết nối
  if (!WiFi.config(local_IP, gateway, subnet, primaryDNS, secondaryDNS)) {
    Serial.println("❌ Static IP Failed!");
  }
  WiFi.begin(ssid, password);
  while (WiFi.status() != WL_CONNECTED) { delay(300); }
  Serial.print("ESP32 IP: "); Serial.println(WiFi.localIP());

  configTime(gmtOffset_sec, daylightOffset_sec, ntpServer);

  matrix.fillScreen(0); matrix.setCursor(0, 4); matrix.setTextColor(matrix.Color(0, 255, 0)); matrix.print("OK!"); matrix.show();
  delay(800);

  udp.begin(localPort);
  ArduinoOTA.setHostname("ESP32-LED-Dashboard");
  ArduinoOTA.begin();

  // KHỞI TẠO CÁC TASK CHẠY NGẦM TRÊN CORE 0
  xTaskCreatePinnedToCore(f1FetchTask, "F1FetchTask", 8192, NULL, 1, NULL, 0);
  xTaskCreatePinnedToCore(gestureTask, "GestureTask", 4096, NULL, 1, NULL, 0);
}

void loop() {
  ArduinoOTA.handle();

  int packetSize = udp.parsePacket();
  bool newAudioFrame = false;

  if (packetSize >= SAMPLES * sizeof(float)) {
    udp.read((char*)vReal, SAMPLES * sizeof(float));
    int extraBytes = packetSize - (SAMPLES * sizeof(float));
    if (extraBytes > 0 && extraBytes < 256) {
      char buf[256]; int readLen = udp.read(buf, extraBytes); buf[readLen] = '\0'; currentTrack = String(buf);
    } else { while (udp.available() > 0) udp.read(); }

    float maxAmp = 0;
    for (int i = 0; i < SAMPLES; i++) { float amp = fabs(vReal[i]); if (amp > maxAmp) maxAmp = amp; }
    if (maxAmp > 0.005f) { newAudioFrame = true; lastAudioTime = millis(); }
  }

  if (millis() - lastAudioTime <= IDLE_TIMEOUT_MS) {
    currentState = STATE_VISUALIZER;
    if (newAudioFrame) processAudioFFT();
  } else {
    currentState = STATE_STANDBY;
  }

  unsigned long now = millis();
  if (now - lastRenderTime >= FRAME_INTERVAL) {
    lastRenderTime = now;
    checkAutoBrightness();

    // 1. Gesture ép TẮT (ưu tiên tuyệt đối) -> Tắt màn hình
    if (screenPowerMode == SCREEN_FORCE_OFF) {
      matrix.fillScreen(0);
      matrix.show();
      return;
    }

    // 2. Chế độ SCREEN_AUTO: Tự động ngủ từ 0h đến 6h sáng
    if (screenPowerMode == SCREEN_AUTO) {
      struct tm timeinfo;
      if (getFastLocalTime(&timeinfo) && (timeinfo.tm_hour >= 0 && timeinfo.tm_hour < 6)) {
        matrix.fillScreen(0);
        matrix.show();
        return;
      }
    }

    // 3. Nếu screenPowerMode == SCREEN_FORCE_ON: Bỏ qua AutoSleep và vẽ bình thường!
    if (currentState == STATE_VISUALIZER) renderVisualizerFrame();
    else renderStandbyThemeManager();
  }
}
