#ifndef API_FETCH_H
#define API_FETCH_H

#include "Config.h"

inline void fetchWeatherData() {
  if (WiFi.status() != WL_CONNECTED) return;
  WiFiClientSecure client; client.setInsecure(); HTTPClient http;
  String url = "https://api.open-meteo.com/v1/forecast?latitude=10.7492&longitude=106.6425&current=temperature_2m&hourly=precipitation_probability&forecast_hours=1&timezone=Asia%2FBangkok";

  if (http.begin(client, url)) {
    http.setTimeout(5000);
    if (http.GET() == HTTP_CODE_OK) {
      JsonDocument doc;
      if (!deserializeJson(doc, http.getString())) {
        currentTemp = (int)roundf(doc["current"]["temperature_2m"].as<float>());
        rainChance  = doc["hourly"]["precipitation_probability"][0].as<int>();
        Serial.printf("☀️ Weather updated: %d°C | Rain: %d%%\n", currentTemp, rainChance);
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
  String code = cName.substring(0, 3); code.toUpperCase(); return code;
}

inline void fetchF1DataFromWeb() {
  if (WiFi.status() != WL_CONNECTED) return;
  WiFiClientSecure client; client.setInsecure(); HTTPClient http;
  String baseUrl = "https://api.jolpi.ca/ergast/f1/current";

  if (http.begin(client, baseUrl + "/last/results.json")) {
    if (http.GET() == HTTP_CODE_OK) {
      JsonDocument doc; deserializeJson(doc, http.getString());
      JsonObject race = doc["MRData"]["RaceTable"]["Races"][0];
      String raceName = race["raceName"].as<String>(); raceName.replace(" Grand Prix", "");
      JsonArray results = race["Results"].as<JsonArray>();
      String p1 = results.size() > 0 ? results[0]["Driver"]["code"].as<String>() : "---";
      String p2 = results.size() > 1 ? results[1]["Driver"]["code"].as<String>() : "---";
      String p3 = results.size() > 2 ? results[2]["Driver"]["code"].as<String>() : "---";
      f1LastWinText = "LAST GP: " + raceName + " - 1." + p1 + " 2." + p2 + " 3." + p3;
    }
    http.end();
  }

  if (http.begin(client, baseUrl + "/next.json")) {
    if (http.GET() == HTTP_CODE_OK) {
      JsonDocument doc; deserializeJson(doc, http.getString());
      JsonObject race = doc["MRData"]["RaceTable"]["Races"][0];
      String raceName = race["raceName"].as<String>(); raceName.replace(" Grand Prix", "");
      String dateStr = race["date"].as<String>(), timeStr = race["time"].as<String>();
      int y, m, d, H, M, S; sscanf(dateStr.c_str(), "%d-%d-%d", &y, &m, &d); sscanf(timeStr.c_str(), "%d:%d:%d", &H, &M, &S);
      struct tm raceTm = {0}; raceTm.tm_year = y - 1900; raceTm.tm_mon = m - 1; raceTm.tm_mday = d; raceTm.tm_hour = H; raceTm.tm_min = M; raceTm.tm_sec = S;
      time_t raceTime = mktime(&raceTm) + gmtOffset_sec; time_t nowTime; time(&nowTime);
      double diffSec = difftime(raceTime, nowTime);
      if (diffSec > 0) {
        long days = diffSec / 86400, hours = ((long)diffSec % 86400) / 3600, mins = ((long)diffSec % 3600) / 60;
        f1CountdownText = "NEXT: " + raceName + " (" + String(days) + "d " + String(hours) + "h " + String(mins) + "m)";
      } else f1CountdownText = "RACE WEEKEND: " + raceName;
    }
    http.end();
  }

  if (http.begin(client, baseUrl + "/driverStandings.json")) {
    if (http.GET() == HTTP_CODE_OK) {
      JsonDocument doc; deserializeJson(doc, http.getString());
      JsonArray standings = doc["MRData"]["StandingsTable"]["StandingsLists"][0]["DriverStandings"].as<JsonArray>();
      f1WdcText = "WDC: 1." + standings[0]["Driver"]["code"].as<String>() + "(" + standings[0]["points"].as<String>() + "p) 2." + standings[1]["Driver"]["code"].as<String>() + "(" + standings[1]["points"].as<String>() + "p) 3." + standings[2]["Driver"]["code"].as<String>() + "(" + standings[2]["points"].as<String>() + "p)";
    }
    http.end();
  }

  if (http.begin(client, baseUrl + "/constructorStandings.json")) {
    if (http.GET() == HTTP_CODE_OK) {
      JsonDocument doc; deserializeJson(doc, http.getString());
      JsonArray cStandings = doc["MRData"]["StandingsTable"]["StandingsLists"][0]["ConstructorStandings"].as<JsonArray>();
      String c1 = getConstructorCode(cStandings[0]["Constructor"]["constructorId"].as<String>(), cStandings[0]["Constructor"]["name"].as<String>());
      String c2 = getConstructorCode(cStandings[1]["Constructor"]["constructorId"].as<String>(), cStandings[1]["Constructor"]["name"].as<String>());
      String c3 = getConstructorCode(cStandings[2]["Constructor"]["constructorId"].as<String>(), cStandings[2]["Constructor"]["name"].as<String>());
      f1WccText = "WCC: 1." + c1 + "(" + cStandings[0]["points"].as<String>() + "p) 2." + c2 + "(" + cStandings[1]["points"].as<String>() + "p) 3." + c3 + "(" + cStandings[2]["points"].as<String>() + "p)";
    }
    http.end();
  }
  Serial.println("🏎️ [ESP32 F1 & WEATHER FETCH SUCCESS]");
}

inline void f1FetchTask(void * pvParameters) {
  for (;;) { fetchWeatherData(); fetchF1DataFromWeb(); vTaskDelay(pdMS_TO_TICKS(60000)); }
}

#endif