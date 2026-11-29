#ifndef API_FETCH_H
#define API_FETCH_H

#include "Config.h"

inline void fetchWeatherData() {
  if (WiFi.status() != WL_CONNECTED || isOtaUpdating) return;
  // Nếu Bedlight mới đồng bộ thời tiết trong 20 phút gần đây thì dùng luôn dữ liệu từ Bedlight
  if (bedlightWxValid && (millis() - bedlightWxLastMs < 1200000UL)) return;

  HTTPClient http;
  String url = "http://api.open-meteo.com/v1/forecast?latitude=10.7492&longitude=106.6425&current=temperature_2m&hourly=precipitation_probability&forecast_hours=3&timezone=Asia%2FBangkok";

  if (http.begin(url)) {
    http.setTimeout(5000);
    if (http.GET() == HTTP_CODE_OK) {
      JsonDocument doc;
      if (!deserializeJson(doc, http.getString())) {
        if (!doc["current"]["temperature_2m"].isNull()) {
          currentTemp = (int)roundf(doc["current"]["temperature_2m"].as<float>());
        }
        JsonArray probs = doc["hourly"]["precipitation_probability"].as<JsonArray>();
        int maxRain = 0;
        for (size_t i = 0; i < probs.size() && i < 3; i++) {
          int p = probs[i] | 0;
          if (p > maxRain) maxRain = p;
        }
        rainChance = constrain(maxRain, 0, 100);
        Serial.printf("☀️ Fallback weather updated: %d°C | Rain: %d%%\n", currentTemp, rainChance);
      }
    }
    http.end();
  }
}

inline String getConstructorCode(String cId, String cName) {
  if (cId == "mclaren") return "MCL"; if (cId == "red_bull") return "RBR";
  if (cId == "ferrari") return "FER"; if (cId == "mercedes") return "MER";
  if (cId == "aston_martin") return "AMR"; if (cId == "rb") return "RB";
  if (cId == "haas") return "HAS"; if (cId == "alpine") return "ALP";
  if (cId == "williams") return "WIL"; if (cId == "sauber") return "SAU";
  String code = cName.substring(0, min(3, (int)cName.length())); code.toUpperCase(); return code;
}

inline void fetchF1DataFromWeb() {
  if (WiFi.status() != WL_CONNECTED || isOtaUpdating) return;
  WiFiClientSecure client; client.setInsecure(); client.setTimeout(6);
  HTTPClient http;
  http.setTimeout(6000);
  String baseUrl = "https://api.jolpi.ca/ergast/f1/current";

  if (http.begin(client, baseUrl + "/last/results.json")) {
    if (http.GET() == HTTP_CODE_OK) {
      JsonDocument filter;
      filter["MRData"]["RaceTable"]["Races"][0]["raceName"] = true;
      filter["MRData"]["RaceTable"]["Races"][0]["Results"][0]["Driver"]["code"] = true;
      JsonDocument doc;
      if (!deserializeJson(doc, http.getString(), DeserializationOption::Filter(filter))) {
        JsonArray races = doc["MRData"]["RaceTable"]["Races"].as<JsonArray>();
        if (races.size() > 0) {
          JsonObject race = races[0];
          String raceName = race["raceName"] | "";
          raceName.replace(" Grand Prix", "");
          JsonArray results = race["Results"].as<JsonArray>();
          if (raceName.length() > 0 && results.size() > 0) {
            String p1 = results.size() > 0 ? String(results[0]["Driver"]["code"] | "---") : "---";
            String p2 = results.size() > 1 ? String(results[1]["Driver"]["code"] | "---") : "---";
            String p3 = results.size() > 2 ? String(results[2]["Driver"]["code"] | "---") : "---";
            String s = "LAST GP: " + raceName + " - 1." + p1 + " 2." + p2 + " 3." + p3;
            setF1Texts(&s, nullptr, nullptr, nullptr);
          }
        }
      }
    }
    http.end();
  }

  if (isOtaUpdating) return;

  if (http.begin(client, baseUrl + "/next.json")) {
    if (http.GET() == HTTP_CODE_OK) {
      JsonDocument filter;
      filter["MRData"]["RaceTable"]["Races"][0]["raceName"] = true;
      filter["MRData"]["RaceTable"]["Races"][0]["date"] = true;
      filter["MRData"]["RaceTable"]["Races"][0]["time"] = true;
      JsonDocument doc;
      if (!deserializeJson(doc, http.getString(), DeserializationOption::Filter(filter))) {
        JsonArray races = doc["MRData"]["RaceTable"]["Races"].as<JsonArray>();
        if (races.size() > 0) {
          JsonObject race = races[0];
          String raceName = race["raceName"] | "";
          raceName.replace(" Grand Prix", "");
          String dateStr = race["date"] | "";
          String timeStr = race["time"] | "00:00:00Z";
          int y = 0, m = 0, d = 0, H = 0, M = 0, S = 0;
          if (raceName.length() > 0 && sscanf(dateStr.c_str(), "%d-%d-%d", &y, &m, &d) == 3) {
            sscanf(timeStr.c_str(), "%d:%d:%d", &H, &M, &S);
            struct tm raceTm = {0};
            raceTm.tm_year = y - 1900; raceTm.tm_mon = m - 1; raceTm.tm_mday = d;
            raceTm.tm_hour = H; raceTm.tm_min = M; raceTm.tm_sec = S;
            time_t raceTime = mktime(&raceTm) + gmtOffset_sec;
            time_t nowTime; time(&nowTime);
            double diffSec = difftime(raceTime, nowTime);
            String s;
            if (diffSec > 0) {
              long days = (long)(diffSec / 86400);
              long hours = ((long)diffSec % 86400) / 3600;
              long mins = ((long)diffSec % 3600) / 60;
              s = "NEXT: " + raceName + " (" + String(days) + "d " + String(hours) + "h " + String(mins) + "m)";
            } else {
              s = "RACE WEEKEND: " + raceName;
            }
            setF1Texts(nullptr, &s, nullptr, nullptr);
          }
        }
      }
    }
    http.end();
  }

  if (isOtaUpdating) return;

  if (http.begin(client, baseUrl + "/driverStandings.json")) {
    if (http.GET() == HTTP_CODE_OK) {
      JsonDocument filter;
      filter["MRData"]["StandingsTable"]["StandingsLists"][0]["DriverStandings"][0]["points"] = true;
      filter["MRData"]["StandingsTable"]["StandingsLists"][0]["DriverStandings"][0]["Driver"]["code"] = true;
      JsonDocument doc;
      if (!deserializeJson(doc, http.getString(), DeserializationOption::Filter(filter))) {
        JsonArray lists = doc["MRData"]["StandingsTable"]["StandingsLists"].as<JsonArray>();
        if (lists.size() > 0) {
          JsonArray standings = lists[0]["DriverStandings"].as<JsonArray>();
          if (standings.size() >= 3) {
            String s = "WDC: 1." + String(standings[0]["Driver"]["code"] | "---") + "(" + String(standings[0]["points"] | "0") + "p) 2." +
                       String(standings[1]["Driver"]["code"] | "---") + "(" + String(standings[1]["points"] | "0") + "p) 3." +
                       String(standings[2]["Driver"]["code"] | "---") + "(" + String(standings[2]["points"] | "0") + "p)";
            setF1Texts(nullptr, nullptr, &s, nullptr);
          }
        }
      }
    }
    http.end();
  }

  if (isOtaUpdating) return;

  if (http.begin(client, baseUrl + "/constructorStandings.json")) {
    if (http.GET() == HTTP_CODE_OK) {
      JsonDocument filter;
      filter["MRData"]["StandingsTable"]["StandingsLists"][0]["ConstructorStandings"][0]["points"] = true;
      filter["MRData"]["StandingsTable"]["StandingsLists"][0]["ConstructorStandings"][0]["Constructor"]["constructorId"] = true;
      filter["MRData"]["StandingsTable"]["StandingsLists"][0]["ConstructorStandings"][0]["Constructor"]["name"] = true;
      JsonDocument doc;
      if (!deserializeJson(doc, http.getString(), DeserializationOption::Filter(filter))) {
        JsonArray lists = doc["MRData"]["StandingsTable"]["StandingsLists"].as<JsonArray>();
        if (lists.size() > 0) {
          JsonArray cStandings = lists[0]["ConstructorStandings"].as<JsonArray>();
          if (cStandings.size() >= 3) {
            String c1 = getConstructorCode(String(cStandings[0]["Constructor"]["constructorId"] | ""), String(cStandings[0]["Constructor"]["name"] | "---"));
            String c2 = getConstructorCode(String(cStandings[1]["Constructor"]["constructorId"] | ""), String(cStandings[1]["Constructor"]["name"] | "---"));
            String c3 = getConstructorCode(String(cStandings[2]["Constructor"]["constructorId"] | ""), String(cStandings[2]["Constructor"]["name"] | "---"));
            String s = "WCC: 1." + c1 + "(" + String(cStandings[0]["points"] | "0") + "p) 2." +
                       c2 + "(" + String(cStandings[1]["points"] | "0") + "p) 3." +
                       c3 + "(" + String(cStandings[2]["points"] | "0") + "p)";
            setF1Texts(nullptr, nullptr, nullptr, &s);
          }
        }
      }
    }
    http.end();
  }
  Serial.println("🏎️ [ESP32 F1 & WEATHER FETCH DONE]");
}

inline void f1FetchTask(void * pvParameters) {
  (void)pvParameters;
  vTaskDelay(pdMS_TO_TICKS(1500));
  for (;;) {
    if (!isOtaUpdating) {
      fetchWeatherData();
      fetchF1DataFromWeb();
    }
    vTaskDelay(pdMS_TO_TICKS(300000)); // 5 phút thay vì 60s để tránh spam TLS/heap
  }
}

#endif