#ifndef API_FETCH_H
#define API_FETCH_H

#include "Config.h"

inline unsigned long fftOpenMeteoBlockedUntilMs = 0;

inline uint8_t fftMetRainProb(float precipMm, const char* sym) {
  if (precipMm >= 2.0f) return 90;
  if (precipMm >= 0.8f) return 75;
  if (precipMm >= 0.3f) return 55;
  if (precipMm >= 0.1f) return 35;
  if (sym && strstr(sym, "thunder")) return 80;
  if (sym && (strstr(sym, "rain") || strstr(sym, "sleet"))) return 60;
  return 0;
}

inline bool fetchMetNorwayPoint(WiFiClientSecure& client, HTTPClient& http, const char* lat, const char* lon, int16_t& outTemp, uint8_t& outRain) {
  if (!lat || !lon || lat[0] == '\0' || lon[0] == '\0') return false;
  char latBuf[16], lonBuf[16];
  snprintf(latBuf, sizeof(latBuf), "%.4f", strtod(lat, nullptr));
  snprintf(lonBuf, sizeof(lonBuf), "%.4f", strtod(lon, nullptr));

  http.end();
  client.stop();
  client.setInsecure();
  client.setTimeout(7);

  String url = String("https://api.met.no/weatherapi/locationforecast/2.0/compact?lat=") + latBuf + "&lon=" + lonBuf;
  bool ok = false;
  if (http.begin(client, url)) {
    http.setReuse(false);
    http.useHTTP10(true);
    http.setTimeout(7000);
    http.setUserAgent("SmartBedlightESP32-FFT/1.0 (github.com/n0miap/esp32s3-fft)");
    if (http.GET() == HTTP_CODE_OK) {
      JsonDocument filter;
      JsonObject ts0 = filter["properties"]["timeseries"][0].to<JsonObject>();
      ts0["data"]["instant"]["details"]["air_temperature"] = true;
      ts0["data"]["next_1_hours"]["summary"]["symbol_code"] = true;
      ts0["data"]["next_1_hours"]["details"]["precipitation_amount"] = true;
      ts0["data"]["next_6_hours"]["summary"]["symbol_code"] = true;
      ts0["data"]["next_6_hours"]["details"]["precipitation_amount"] = true;
      JsonDocument doc;
      if (!deserializeJson(doc, http.getStream(), DeserializationOption::Filter(filter))) {
        JsonArray ts = doc["properties"]["timeseries"].as<JsonArray>();
        if (ts.size() > 0 && !ts[0]["data"]["instant"]["details"]["air_temperature"].isNull()) {
          outTemp = (int16_t)roundf(ts[0]["data"]["instant"]["details"]["air_temperature"].as<float>());
          uint8_t maxRain = 0;
          for (size_t i = 0; i < ts.size() && i < 3; i++) {
            const char* sym = ts[i]["data"]["next_1_hours"]["summary"]["symbol_code"] | "";
            float pr = ts[i]["data"]["next_1_hours"]["details"]["precipitation_amount"] | -1.0f;
            if (sym[0] == '\0') sym = ts[i]["data"]["next_6_hours"]["summary"]["symbol_code"] | "";
            if (pr < 0.0f) pr = ts[i]["data"]["next_6_hours"]["details"]["precipitation_amount"] | 0.0f;
            if (pr < 0.0f) pr = 0.0f;
            uint8_t rp = fftMetRainProb(pr, sym);
            if (rp > maxRain) maxRain = rp;
          }
          outRain = maxRain;
          ok = true;
        }
      }
    }
    http.end();
  }
  return ok;
}

inline bool fetchOpenMeteoPoint(HTTPClient& http, WiFiClientSecure& metClient, HTTPClient& metHttp, const char* lat, const char* lon, int16_t& outTemp, uint8_t& outRain) {
  if (!lat || !lon || lat[0] == '\0' || lon[0] == '\0') return false;
  bool omBlocked = (fftOpenMeteoBlockedUntilMs > 0 && (int32_t)(millis() - fftOpenMeteoBlockedUntilMs) < 0);
  if (!omBlocked) {
    String url = String("http://api.open-meteo.com/v1/forecast?latitude=") + lat +
                 "&longitude=" + lon +
                 "&current=temperature_2m&hourly=precipitation_probability&forecast_hours=3&timezone=auto";
    bool ok = false;
    if (http.begin(url)) {
      http.setTimeout(5000);
      const char* hdrs[] = {"Retry-After"};
      http.collectHeaders(hdrs, 1);
      int code = http.GET();
      if (code == HTTP_CODE_OK) {
        JsonDocument doc;
        if (!deserializeJson(doc, http.getString())) {
          if (!doc["current"]["temperature_2m"].isNull()) {
            outTemp = (int16_t)roundf(doc["current"]["temperature_2m"].as<float>());
            JsonArray probs = doc["hourly"]["precipitation_probability"].as<JsonArray>();
            int maxRain = 0;
            for (size_t i = 0; i < probs.size() && i < 3; i++) {
              int p = probs[i] | 0;
              if (p > maxRain) maxRain = p;
            }
            outRain = (uint8_t)constrain(maxRain, 0, 100);
            ok = true;
          }
        }
      } else if (code == 429) {
        unsigned long retrySec = 1800UL;
        if (http.hasHeader("Retry-After")) {
          unsigned long parsed = strtoul(http.header("Retry-After").c_str(), nullptr, 10);
          if (parsed >= 900UL) retrySec = min(parsed, 21600UL);
        }
        fftOpenMeteoBlockedUntilMs = millis() + retrySec * 1000UL;
        Serial.printf("⚠️ [FFT-WX] Open-Meteo 429 -> cooldown %lus, fallback MET Norway\n", retrySec);
      }
      http.end();
    }
    if (ok) return true;
  }
  return fetchMetNorwayPoint(metClient, metHttp, lat, lon, outTemp, outRain);
}

inline void fetchWeatherData(WiFiClientSecure& tlsClient, HTTPClient& http) {
  if (WiFi.status() != WL_CONNECTED || isOtaUpdating) return;
  // Nếu Bedlight mới đồng bộ thời tiết trong 20 phút gần đây thì dùng luôn dữ liệu từ Bedlight
  if (bedlightWxValid && (millis() - bedlightWxLastMs < 1200000UL)) return;

  HTTPClient plainHttp;
  int16_t tC = 0;
  uint8_t rP = 0;
  if (fetchOpenMeteoPoint(plainHttp, tlsClient, http, HOME_LAT, HOME_LON, tC, rP)) {
    currentTemp = (int)tC;
    rainChance = (int)rP;
    Serial.printf("☀️ Fallback weather updated: %d°C | Rain: %d%%\n", currentTemp, rainChance);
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

inline void fetchF1DataFromWeb(WiFiClientSecure& client, HTTPClient& http) {
  if (WiFi.status() != WL_CONNECTED || isOtaUpdating) return;
  http.end();
  client.stop();
  client.setInsecure();
  client.setTimeout(6);
  http.setReuse(true);
  http.setTimeout(6000);
  http.useHTTP10(true);
  String baseUrl = "https://api.jolpi.ca/ergast/f1/current";

  if (http.begin(client, baseUrl + "/last/results.json")) {
    if (http.GET() == HTTP_CODE_OK) {
      JsonDocument filter;
      filter["MRData"]["RaceTable"]["Races"][0]["raceName"] = true;
      filter["MRData"]["RaceTable"]["Races"][0]["Results"][0]["Driver"]["code"] = true;
      JsonDocument doc;
      if (!deserializeJson(doc, http.getStream(), DeserializationOption::Filter(filter))) {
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
      if (!deserializeJson(doc, http.getStream(), DeserializationOption::Filter(filter))) {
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
            uint32_t raceEpoch = civilUtcToEpoch(y, m, d, H, M, S);
            time_t nowTime = time(nullptr);
            String s;
            if ((uint32_t)nowTime < 1700000000UL || raceEpoch == 0) {
              s = "NEXT: " + raceName;
            } else {
              int64_t diffSec = (int64_t)raceEpoch - (int64_t)nowTime;
              if (diffSec > 0) {
                long days = (long)(diffSec / 86400LL);
                long hours = (long)((diffSec % 86400LL) / 3600LL);
                long mins = (long)((diffSec % 3600LL) / 60LL);
                s = "NEXT: " + raceName + " (" + String(days) + "d " + String(hours) + "h " + String(mins) + "m)";
              } else {
                s = "RACE WEEKEND: " + raceName;
              }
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
      if (!deserializeJson(doc, http.getStream(), DeserializationOption::Filter(filter))) {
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
      if (!deserializeJson(doc, http.getStream(), DeserializationOption::Filter(filter))) {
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

inline uint32_t fftLastFavUpdatedAt = 0;
inline bool fftFavConfigLoaded = false;

inline void sanitizeLedAsciiTag(const char* src, char* dst, size_t dstSz) {
  if (!dst || dstSz == 0) return;
  size_t outPos = 0;
  bool lastSpace = true;
  if (src) {
    for (size_t i = 0; src[i] != '\0' && outPos + 1 < dstSz; i++) {
      unsigned char c = (unsigned char)src[i];
      unsigned char folded = 0;
      if (c < 0x80) {
        folded = (c >= 'a' && c <= 'z') ? (unsigned char)(c - 'a' + 'A') : c;
      } else if ((c == 0xC3 || c == 0xC4 || c == 0xC5 || c == 0xC6) && src[i + 1] != '\0') {
        unsigned char b2 = (unsigned char)src[i + 1];
        i += 1;
        if (c == 0xC3) {
          if ((b2 >= 0x80 && b2 <= 0x85) || (b2 >= 0xA0 && b2 <= 0xA5)) folded = 'A';
          else if ((b2 >= 0x88 && b2 <= 0x8B) || (b2 >= 0xA8 && b2 <= 0xAB)) folded = 'E';
          else if ((b2 >= 0x8C && b2 <= 0x8F) || (b2 >= 0xAC && b2 <= 0xAF)) folded = 'I';
          else if ((b2 >= 0x92 && b2 <= 0x96) || (b2 >= 0xB2 && b2 <= 0xB6)) folded = 'O';
          else if ((b2 >= 0x99 && b2 <= 0x9C) || (b2 >= 0xB9 && b2 <= 0xBC)) folded = 'U';
          else if (b2 == 0x9D || b2 == 0xBD || b2 == 0xBF) folded = 'Y';
        } else if (c == 0xC4) {
          if (b2 == 0x82 || b2 == 0x83) folded = 'A';
          else if (b2 == 0x90 || b2 == 0x91) folded = 'D';
          else if (b2 == 0xA8 || b2 == 0xA9) folded = 'I';
        } else if (c == 0xC5) {
          if (b2 == 0xA8 || b2 == 0xA9) folded = 'U';
        } else if (c == 0xC6) {
          if (b2 == 0xA0 || b2 == 0xA1) folded = 'O';
          else if (b2 == 0xAF || b2 == 0xB0) folded = 'U';
        }
      } else if (c == 0xE1 && src[i + 1] != '\0' && src[i + 2] != '\0') {
        unsigned char b2 = (unsigned char)src[i + 1];
        unsigned char b3 = (unsigned char)src[i + 2];
        i += 2;
        if (b2 == 0xBA) {
          if (b3 >= 0xA0 && b3 <= 0xB7) folded = 'A';
          else if (b3 >= 0xB8 && b3 <= 0xBF) folded = 'E';
        } else if (b2 == 0xBB) {
          if (b3 >= 0x80 && b3 <= 0x87) folded = 'E';
          else if (b3 >= 0x88 && b3 <= 0x8B) folded = 'I';
          else if (b3 >= 0x8C && b3 <= 0xA3) folded = 'O';
          else if (b3 >= 0xA4 && b3 <= 0xB1) folded = 'U';
          else if (b3 >= 0xB2 && b3 <= 0xB9) folded = 'Y';
        }
      } else {
        continue;
      }

      if ((folded >= 'A' && folded <= 'Z') || (folded >= '0' && folded <= '9') ||
          folded == '-' || folded == '.' || folded == '/') {
        dst[outPos++] = (char)folded;
        lastSpace = false;
      } else if (folded == ' ' && !lastSpace) {
        dst[outPos++] = ' ';
        lastSpace = true;
      }
    }
  }
  while (outPos > 0 && dst[outPos - 1] == ' ') outPos--;
  dst[outPos] = '\0';
  if (outPos == 0) strlcpy(dst, "LOC", dstSz);
}

inline bool syncFavoriteLocationsFromFirebase(WiFiClientSecure& client, HTTPClient& http, bool forceFull = false) {
  if (WiFi.status() != WL_CONNECTED || isOtaUpdating) return false;

  if (!forceFull && fftFavConfigLoaded) {
    if (http.begin(client, String(FFT_FIREBASE_RTDB_BASE) + "/favorites/updatedAt.json")) {
      int code = http.GET();
      if (code == HTTP_CODE_OK) {
        String ts = http.getString();
        ts.trim();
        http.end();
        if (ts == "null") {
          if (fftFavLocCount == 0 && fftLastFavUpdatedAt == 0) return false;
        } else {
          uint32_t remoteUpd = (uint32_t)strtoul(ts.c_str(), nullptr, 10);
          if (remoteUpd == fftLastFavUpdatedAt) return false;
        }
      } else {
        http.end();
        return false;
      }
    } else {
      return false;
    }
  }

  if (!http.begin(client, String(FFT_FIREBASE_RTDB_BASE) + "/favorites.json")) {
    return false;
  }
  int code = http.GET();
  if (code != HTTP_CODE_OK) {
    http.end();
    return false;
  }
  String payload = http.getString();
  http.end();
  payload.trim();

  if (payload.length() == 0 || payload == "null") {
    if (!fftWxMutex) {
      fftFavLocCount = 0;
      strlcpy(fftWxMode, "cycle", sizeof(fftWxMode));
      fftWxCycleSec = 6;
    } else if (xSemaphoreTake(fftWxMutex, pdMS_TO_TICKS(100)) == pdTRUE) {
      fftFavLocCount = 0;
      strlcpy(fftWxMode, "cycle", sizeof(fftWxMode));
      fftWxCycleSec = 6;
      xSemaphoreGive(fftWxMutex);
    } else {
      return false;
    }
    fftLastFavUpdatedAt = 0;
    fftFavConfigLoaded = true;
    return false;
  }

  JsonDocument doc;
  if (deserializeJson(doc, payload)) return false;

  uint32_t newUpd = doc["updatedAt"] | 0UL;
  const char* newMode = doc["fftMode"] | "cycle";
  uint8_t newCycle = (uint8_t)constrain((int)(doc["fftCycleSec"] | 6), 3, 30);
  bool hasArr = doc["items"].is<JsonArray>();
  JsonArray items = hasArr ? doc["items"].as<JsonArray>() : JsonArray();

  FftFavLocation oldLocs[FFT_MAX_FAV_LOCS] = {};
  int oldCount = 0;
  if (!fftWxMutex) {
    oldCount = min(fftFavLocCount, FFT_MAX_FAV_LOCS);
    if (oldCount > 0) memcpy(oldLocs, fftFavLocs, oldCount * sizeof(FftFavLocation));
  } else if (xSemaphoreTake(fftWxMutex, pdMS_TO_TICKS(100)) == pdTRUE) {
    oldCount = min(fftFavLocCount, FFT_MAX_FAV_LOCS);
    if (oldCount > 0) memcpy(oldLocs, fftFavLocs, oldCount * sizeof(FftFavLocation));
    xSemaphoreGive(fftWxMutex);
  } else {
    return false;
  }

  FftFavLocation nextLocs[FFT_MAX_FAV_LOCS] = {};
  int nextCount = 0;
  if (hasArr) {
    for (JsonObject obj : items) {
      if (nextCount >= FFT_MAX_FAV_LOCS) break;
      const char* id = obj["id"] | "";
      const char* lat = obj["lat"] | "";
      const char* lon = obj["lon"] | "";
      const char* tag = obj["tag"] | (obj["name"] | "LOC");
      if (id[0] == '\0' || lat[0] == '\0' || lon[0] == '\0') continue;

      FftFavLocation& dst = nextLocs[nextCount];
      strlcpy(dst.id, id, sizeof(dst.id));
      sanitizeLedAsciiTag(tag, dst.tag, sizeof(dst.tag));
      strlcpy(dst.lat, lat, sizeof(dst.lat));
      strlcpy(dst.lon, lon, sizeof(dst.lon));
      dst.showOnFft = obj["showOnFft"].isNull() ? true : obj["showOnFft"].as<bool>();
      dst.tempC = 0;
      dst.rainProb = 0;
      dst.weatherValid = false;

      for (int k = 0; k < oldCount; k++) {
        if (strcmp(oldLocs[k].id, dst.id) == 0 &&
            strcmp(oldLocs[k].lat, dst.lat) == 0 &&
            strcmp(oldLocs[k].lon, dst.lon) == 0) {
          dst.tempC = oldLocs[k].tempC;
          dst.rainProb = oldLocs[k].rainProb;
          dst.weatherValid = oldLocs[k].weatherValid;
          break;
        }
      }
      nextCount++;
    }
  }

  if (!fftWxMutex) {
    memset(fftFavLocs, 0, sizeof(fftFavLocs));
    if (nextCount > 0) memcpy(fftFavLocs, nextLocs, nextCount * sizeof(FftFavLocation));
    fftFavLocCount = nextCount;
    strlcpy(fftWxMode, (newMode && newMode[0] != '\0') ? newMode : "cycle", sizeof(fftWxMode));
    fftWxCycleSec = newCycle;
  } else if (xSemaphoreTake(fftWxMutex, pdMS_TO_TICKS(100)) == pdTRUE) {
    memset(fftFavLocs, 0, sizeof(fftFavLocs));
    if (nextCount > 0) memcpy(fftFavLocs, nextLocs, nextCount * sizeof(FftFavLocation));
    fftFavLocCount = nextCount;
    strlcpy(fftWxMode, (newMode && newMode[0] != '\0') ? newMode : "cycle", sizeof(fftWxMode));
    fftWxCycleSec = newCycle;
    xSemaphoreGive(fftWxMutex);
  } else {
    return false;
  }

  fftLastFavUpdatedAt = newUpd;
  fftFavConfigLoaded = true;
  Serial.printf("📍 [FFT-FAV] Synced %d favorite locs (mode=%s, cycle=%us)\n", nextCount, newMode, newCycle);
  return true;
}

inline void fetchFavoriteLocationsWeather(WiFiClientSecure& metClient, HTTPClient& metHttp, bool onlyMissing = false) {
  if (WiFi.status() != WL_CONNECTED || isOtaUpdating) return;
  FftFavLocation localLocs[FFT_MAX_FAV_LOCS] = {};
  int localCount = 0;
  char modeCopy[40] = "cycle";

  if (!fftWxMutex) {
    localCount = min(fftFavLocCount, FFT_MAX_FAV_LOCS);
    if (localCount > 0) memcpy(localLocs, fftFavLocs, localCount * sizeof(FftFavLocation));
    strlcpy(modeCopy, fftWxMode, sizeof(modeCopy));
  } else if (xSemaphoreTake(fftWxMutex, pdMS_TO_TICKS(100)) == pdTRUE) {
    localCount = min(fftFavLocCount, FFT_MAX_FAV_LOCS);
    if (localCount > 0) memcpy(localLocs, fftFavLocs, localCount * sizeof(FftFavLocation));
    strlcpy(modeCopy, fftWxMode, sizeof(modeCopy));
    xSemaphoreGive(fftWxMutex);
  } else {
    return;
  }

  if (localCount == 0) return;

  HTTPClient http;
  for (int i = 0; i < localCount; i++) {
    if (isOtaUpdating || WiFi.status() != WL_CONNECTED) break;
    bool needed = localLocs[i].showOnFft || (strcmp(localLocs[i].id, modeCopy) == 0);
    if (!needed) continue;
    if (onlyMissing && localLocs[i].weatherValid) continue;

    int16_t tC = 0;
    uint8_t rP = 0;
    if (fetchOpenMeteoPoint(http, metClient, metHttp, localLocs[i].lat, localLocs[i].lon, tC, rP)) {
      if (fftWxMutex && xSemaphoreTake(fftWxMutex, pdMS_TO_TICKS(50)) == pdTRUE) {
        for (int j = 0; j < fftFavLocCount && j < FFT_MAX_FAV_LOCS; j++) {
          if (strcmp(fftFavLocs[j].id, localLocs[i].id) == 0) {
            fftFavLocs[j].tempC = tC;
            fftFavLocs[j].rainProb = rP;
            fftFavLocs[j].weatherValid = true;
            break;
          }
        }
        xSemaphoreGive(fftWxMutex);
      }
      Serial.printf("🌤️ [FFT-FAV] %s: %d°C | Rain %u%%\n", localLocs[i].tag, (int)tC, rP);
    }
    vTaskDelay(pdMS_TO_TICKS(50));
  }
}

inline void f1FetchTask(void * pvParameters) {
  (void)pvParameters;
  vTaskDelay(pdMS_TO_TICKS(1500));

  WiFiClientSecure tlsClient;
  tlsClient.setInsecure();
  tlsClient.setTimeout(7);
  HTTPClient sharedHttp;
  sharedHttp.setReuse(true);
  sharedHttp.setTimeout(7000);

  unsigned long lastMainFetchMs = 0;
  unsigned long lastF1FetchMs = 0;
  unsigned long lastFavPollMs = 0;

  for (;;) {
    if (!isOtaUpdating && WiFi.status() == WL_CONNECTED) {
      unsigned long now = millis();
      if (lastMainFetchMs == 0 || (now - lastMainFetchMs >= 300000UL)) {
        lastMainFetchMs = now;
        lastFavPollMs = now;
        fftFavForceRefresh.store(false);
        fetchWeatherData(tlsClient, sharedHttp);
        sharedHttp.end();
        tlsClient.stop();
        sharedHttp.setReuse(true);
        syncFavoriteLocationsFromFirebase(tlsClient, sharedHttp, true);
        fetchFavoriteLocationsWeather(tlsClient, sharedHttp, false);
        if (lastF1FetchMs == 0 || (now - lastF1FetchMs >= 1800000UL)) {
          lastF1FetchMs = now;
          fetchF1DataFromWeb(tlsClient, sharedHttp);
        }
        sharedHttp.end();
        tlsClient.stop();
      } else if (fftFavForceRefresh.load() || (now - lastFavPollMs >= 60000UL)) {
        bool forced = fftFavForceRefresh.exchange(false);
        lastFavPollMs = now;
        sharedHttp.end();
        tlsClient.stop();
        sharedHttp.setReuse(true);
        if (syncFavoriteLocationsFromFirebase(tlsClient, sharedHttp, forced) || forced) {
          fetchFavoriteLocationsWeather(tlsClient, sharedHttp, !forced);
        }
        sharedHttp.end();
        tlsClient.stop();
      }
    }
    vTaskDelay(pdMS_TO_TICKS(500));
  }
}

#endif