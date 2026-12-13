#ifndef WEATHER_CLIENT_H
#define WEATHER_CLIENT_H

#include "DeviceCore.h"

// =============================================================================
// --- 7. LẤY THÔNG TIN THỜI TIẾT THỜI GIAN THỰC (THREAD-SAFE) ---
// =============================================================================
inline uint8_t calcDayOfWeek(int y, int m, int d) {
  static const int t[] = {0, 3, 2, 5, 0, 3, 5, 1, 4, 6, 2, 4};
  if (m < 3) y -= 1;
  return (uint8_t)((y + y / 4 - y / 100 + y / 400 + t[m - 1] + d) % 7); // 0=CN, 1=T2..6=T7
}

inline unsigned long openMeteoBlockedUntilMs = 0;
inline std::atomic<bool> weatherCacheSavePending{false};

inline int64_t wxDaysFromCivil(int y, int m, int d) {
  y -= m <= 2;
  const int era = (y >= 0 ? y : y - 399) / 400;
  const unsigned yoe = (unsigned)(y - era * 400);
  const unsigned doy = (153 * (m + (m > 2 ? -3 : 9)) + 2) / 5 + d - 1;
  const unsigned doe = yoe * 365 + yoe / 4 - yoe / 100 + doy;
  return (int64_t)era * 146097 + (int64_t)doe - 719468;
}

inline void wxCivilFromDays(int64_t z, int& y, int& m, int& d) {
  z += 719468;
  const int64_t era = (z >= 0 ? z : z - 146096) / 146097;
  const unsigned doe = (unsigned)(z - era * 146097);
  const unsigned yoe = (doe - doe / 1460 + doe / 36524 - doe / 146096) / 365;
  y = (int)yoe + (int)(era * 400);
  const unsigned doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
  const unsigned mp = (5 * doy + 2) / 153;
  d = (int)(doy - (153 * mp + 2) / 5 + 1);
  m = (int)(mp + (mp < 10 ? 3 : -9));
  y += (m <= 2);
}

inline bool utcIsoToLocalGmt7(const char* iso, int& ly, int& lm, int& ld, int& lH, uint8_t& lDow) {
  if (!iso || strlen(iso) < 13) return false;
  int y = 0, m = 0, d = 0, H = 0, M = 0, S = 0;
  if (sscanf(iso, "%d-%d-%dT%d:%d:%d", &y, &m, &d, &H, &M, &S) < 4) return false;
  int64_t days = wxDaysFromCivil(y, m, d);
  H += 7;
  if (H >= 24) {
    H -= 24;
    days += 1;
  }
  wxCivilFromDays(days, ly, lm, ld);
  lH = H;
  lDow = calcDayOfWeek(ly, lm, ld);
  return true;
}

inline int metSymbolToWmo(const char* sym) {
  if (!sym || sym[0] == '\0') return 3;
  if (strstr(sym, "thunder")) return 95;
  if (strstr(sym, "heavyrain")) return 65;
  if (strstr(sym, "rain") || strstr(sym, "sleet")) return 61;
  if (strstr(sym, "drizzle")) return 51;
  if (strstr(sym, "fog")) return 45;
  if (strstr(sym, "cloudy")) return 3;
  if (strstr(sym, "fair") || strstr(sym, "partly")) return 1;
  if (strstr(sym, "clearsky")) return 0;
  return 3;
}

inline int metRainProbFromData(float precipMm, const char* sym) {
  if (precipMm >= 2.0f) return 90;
  if (precipMm >= 0.8f) return 75;
  if (precipMm >= 0.3f) return 55;
  if (precipMm >= 0.1f) return 35;
  if (sym && strstr(sym, "thunder")) return 80;
  if (sym && (strstr(sym, "rain") || strstr(sym, "sleet"))) return 60;
  return 0;
}

inline bool fetchMetNorwayForCoords(const String& latCopy, const String& lonCopy, WeatherInfo& outW, WiFiClientSecure& client) {
  if (WiFi.status() != WL_CONNECTED) return false;
  if (!parseValidLatLon(latCopy, lonCopy)) return false;

  char latBuf[16], lonBuf[16];
  snprintf(latBuf, sizeof(latBuf), "%.4f", strtod(latCopy.c_str(), nullptr));
  snprintf(lonBuf, sizeof(lonBuf), "%.4f", strtod(lonCopy.c_str(), nullptr));

  client.stop();
  client.setInsecure();
  client.setTimeout(8);

  HTTPClient http;
  http.setReuse(false);
  String url = String("https://api.met.no/weatherapi/locationforecast/2.0/compact?lat=") + latBuf + "&lon=" + lonBuf;
  if (!http.begin(client, url)) return false;
  http.useHTTP10(true);
  http.setTimeout(8000);
  http.setUserAgent("SmartBedlightESP32/1.0 (github.com/n0miap/bedlight)");

  int httpCode = http.GET();
  bool ok = false;
  if (httpCode == HTTP_CODE_OK) {
    JsonDocument filter;
    JsonObject ts0 = filter["properties"]["timeseries"][0].to<JsonObject>();
    ts0["time"] = true;
    ts0["data"]["instant"]["details"]["air_temperature"] = true;
    ts0["data"]["instant"]["details"]["relative_humidity"] = true;
    ts0["data"]["next_1_hours"]["summary"]["symbol_code"] = true;
    ts0["data"]["next_1_hours"]["details"]["precipitation_amount"] = true;
    ts0["data"]["next_6_hours"]["summary"]["symbol_code"] = true;
    ts0["data"]["next_6_hours"]["details"]["precipitation_amount"] = true;

    JsonDocument doc;
    DeserializationError err = deserializeJson(doc, http.getStream(), DeserializationOption::Filter(filter));
    if (!err) {
      JsonArray ts = doc["properties"]["timeseries"].as<JsonArray>();
      if (ts.size() > 0) {
        WeatherInfo tempW;
        JsonObject first = ts[0];
        JsonObject inst0 = first["data"]["instant"]["details"];
        tempW.temp = inst0["air_temperature"] | 0.0f;
        tempW.humidity = (int)roundf(inst0["relative_humidity"] | 0.0f);

        const char* sym0 = first["data"]["next_1_hours"]["summary"]["symbol_code"] | "";
        float precip0 = first["data"]["next_1_hours"]["details"]["precipitation_amount"] | -1.0f;
        if (sym0[0] == '\0') sym0 = first["data"]["next_6_hours"]["summary"]["symbol_code"] | "";
        if (precip0 < 0.0f) precip0 = first["data"]["next_6_hours"]["details"]["precipitation_amount"] | 0.0f;
        if (precip0 < 0.0f) precip0 = 0.0f;

        tempW.rainMm = precip0;
        tempW.weatherCode = metSymbolToWmo(sym0);
        tempW.rainProb = metRainProbFromData(precip0, sym0);

        uint8_t hCnt = 0;
        for (size_t idx = 0; idx < ts.size() && hCnt < 6; idx += 3) {
          JsonObject entry = ts[idx];
          const char* iso = entry["time"] | "";
          int ly = 0, lm = 0, ld = 0, lH = 0;
          uint8_t lDow = 0;
          if (!utcIsoToLocalGmt7(iso, ly, lm, ld, lH, lDow)) continue;
          float tVal = entry["data"]["instant"]["details"]["air_temperature"] | 0.0f;
          const char* sym = entry["data"]["next_1_hours"]["summary"]["symbol_code"] | "";
          float pr = entry["data"]["next_1_hours"]["details"]["precipitation_amount"] | -1.0f;
          if (sym[0] == '\0') sym = entry["data"]["next_6_hours"]["summary"]["symbol_code"] | "";
          if (pr < 0.0f) pr = entry["data"]["next_6_hours"]["details"]["precipitation_amount"] | 0.0f;
          if (pr < 0.0f) pr = 0.0f;

          tempW.hourly[hCnt].hour = (uint8_t)lH;
          tempW.hourly[hCnt].tempC = (int8_t)roundf(tVal);
          tempW.hourly[hCnt].rainProb = (uint8_t)metRainProbFromData(pr, sym);
          tempW.hourly[hCnt].weatherCode = (uint8_t)metSymbolToWmo(sym);
          hCnt++;
        }
        tempW.hourlyCount = hCnt;

        struct DailyAcc {
          int y = 0, m = 0, d = 0;
          uint8_t dow = 0;
          float minT = 999.0f;
          float maxT = -999.0f;
          int maxRain = 0;
          int code = 0;
          bool hasDayCode = false;
          bool used = false;
        } daysAcc[7];
        uint8_t dCnt = 0;

        for (size_t idx = 0; idx < ts.size(); idx++) {
          JsonObject entry = ts[idx];
          const char* iso = entry["time"] | "";
          int ly = 0, lm = 0, ld = 0, lH = 0;
          uint8_t lDow = 0;
          if (!utcIsoToLocalGmt7(iso, ly, lm, ld, lH, lDow)) continue;

          int slot = -1;
          for (int k = 0; k < dCnt; k++) {
            if (daysAcc[k].y == ly && daysAcc[k].m == lm && daysAcc[k].d == ld) {
              slot = k;
              break;
            }
          }
          if (slot < 0) {
            if (dCnt >= 7) break;
            slot = dCnt++;
            daysAcc[slot].y = ly;
            daysAcc[slot].m = lm;
            daysAcc[slot].d = ld;
            daysAcc[slot].dow = lDow;
            daysAcc[slot].used = true;
          }

          float tVal = entry["data"]["instant"]["details"]["air_temperature"] | 0.0f;
          if (tVal < daysAcc[slot].minT) daysAcc[slot].minT = tVal;
          if (tVal > daysAcc[slot].maxT) daysAcc[slot].maxT = tVal;

          const char* sym = entry["data"]["next_6_hours"]["summary"]["symbol_code"] | "";
          float pr = entry["data"]["next_6_hours"]["details"]["precipitation_amount"] | -1.0f;
          if (sym[0] == '\0') sym = entry["data"]["next_1_hours"]["summary"]["symbol_code"] | "";
          if (pr < 0.0f) pr = entry["data"]["next_1_hours"]["details"]["precipitation_amount"] | 0.0f;
          if (pr < 0.0f) pr = 0.0f;

          int rp = metRainProbFromData(pr, sym);
          if (rp > daysAcc[slot].maxRain) daysAcc[slot].maxRain = rp;
          int wmo = metSymbolToWmo(sym);
          if (!daysAcc[slot].hasDayCode || (lH >= 10 && lH <= 16) || wmo > daysAcc[slot].code) {
            if (lH >= 10 && lH <= 16) daysAcc[slot].hasDayCode = true;
            if (wmo >= daysAcc[slot].code || (lH >= 10 && lH <= 16)) daysAcc[slot].code = wmo;
          }
        }

        for (int k = 0; k < dCnt; k++) {
          tempW.daily[k].month = (uint8_t)daysAcc[k].m;
          tempW.daily[k].day = (uint8_t)daysAcc[k].d;
          tempW.daily[k].dow = daysAcc[k].dow;
          tempW.daily[k].tempMin = (int8_t)roundf(daysAcc[k].minT < 900.0f ? daysAcc[k].minT : tempW.temp);
          tempW.daily[k].tempMax = (int8_t)roundf(daysAcc[k].maxT > -900.0f ? daysAcc[k].maxT : tempW.temp);
          tempW.daily[k].rainProb = (uint8_t)constrain(daysAcc[k].maxRain, 0, 100);
          tempW.daily[k].weatherCode = (uint8_t)daysAcc[k].code;
        }
        tempW.dailyCount = dCnt;

        tempW.valid = true;
        tempW.lastUpdate = millis();
        outW = tempW;
        ok = true;
        Serial.printf("[WEATHER] MET Norway OK (%s,%s): %.1fC, RH %d%%\n", latBuf, lonBuf, tempW.temp, tempW.humidity);
      }
    } else {
      Serial.printf("[WEATHER] MET Norway JSON err: %s\n", err.c_str());
    }
  } else {
    Serial.printf("[WEATHER] MET Norway HTTP %d\n", httpCode);
  }
  http.end();
  client.stop();
  return ok;
}

inline bool fetchWeatherForCoords(const String& latCopy, const String& lonCopy, WeatherInfo& outW, WiFiClientSecure& tlsClient) {
  if (WiFi.status() != WL_CONNECTED) return false;
  if (!parseValidLatLon(latCopy, lonCopy)) return false;

  if (openMeteoBlockedUntilMs != 0 && (int32_t)(millis() - openMeteoBlockedUntilMs) >= 0) {
    openMeteoBlockedUntilMs = 0;
  }
  bool omBlocked = (openMeteoBlockedUntilMs != 0);
  if (!omBlocked) {
    HTTPClient http;
    String url = String("http://api.open-meteo.com/v1/forecast?latitude=") + latCopy +
                 "&longitude=" + lonCopy +
                 "&current=temperature_2m,relative_humidity_2m,rain,weather_code"
                 "&hourly=temperature_2m,precipitation_probability,weather_code&forecast_hours=16"
                 "&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max&forecast_days=7"
                 "&timezone=auto";
    http.begin(url);
    http.setTimeout(5000);
    const char* hdrs[] = {"Retry-After"};
    http.collectHeaders(hdrs, 1);
    int httpCode = http.GET();
    bool ok = false;

    if (httpCode == HTTP_CODE_OK) {
      String payload = http.getString();
      JsonDocument doc;
      if (!deserializeJson(doc, payload)) {
        WeatherInfo tempW;
        tempW.temp = doc["current"]["temperature_2m"] | 0.0f;
        tempW.humidity = doc["current"]["relative_humidity_2m"] | 0;
        tempW.rainMm = doc["current"]["rain"] | 0.0f;
        tempW.weatherCode = doc["current"]["weather_code"] | 0;
        tempW.rainProb = doc["hourly"]["precipitation_probability"][0] | 0;

        JsonArray hTimes = doc["hourly"]["time"].as<JsonArray>();
        JsonArray hTemps = doc["hourly"]["temperature_2m"].as<JsonArray>();
        JsonArray hRains = doc["hourly"]["precipitation_probability"].as<JsonArray>();
        JsonArray hCodes = doc["hourly"]["weather_code"].as<JsonArray>();
        uint8_t hCnt = 0;
        for (int idx = 0; idx < 16 && hCnt < 6; idx += 3) {
          if (idx < (int)hTimes.size() && idx < (int)hTemps.size() &&
              idx < (int)hRains.size() && idx < (int)hCodes.size()) {
            const char* ts = hTimes[idx] | "";
            tempW.hourly[hCnt].hour = (strlen(ts) >= 13) ? (uint8_t)atoi(ts + 11) : (uint8_t)(idx % 24);
            tempW.hourly[hCnt].tempC = (int8_t)roundf(hTemps[idx] | 0.0f);
            tempW.hourly[hCnt].rainProb = (uint8_t)constrain((int)(hRains[idx] | 0), 0, 100);
            tempW.hourly[hCnt].weatherCode = (uint8_t)(hCodes[idx] | 0);
            hCnt++;
          }
        }
        tempW.hourlyCount = hCnt;

        JsonArray dTimes = doc["daily"]["time"].as<JsonArray>();
        JsonArray dCodes = doc["daily"]["weather_code"].as<JsonArray>();
        JsonArray dMax   = doc["daily"]["temperature_2m_max"].as<JsonArray>();
        JsonArray dMin   = doc["daily"]["temperature_2m_min"].as<JsonArray>();
        JsonArray dRain  = doc["daily"]["precipitation_probability_max"].as<JsonArray>();
        uint8_t dCnt = 0;
        for (int d = 0; d < 7; d++) {
          if (d < (int)dTimes.size() && d < (int)dCodes.size() &&
              d < (int)dMax.size() && d < (int)dMin.size() && d < (int)dRain.size()) {
            const char* ds = dTimes[d] | "";
            int y = 2026, m = 1, day = 1;
            if (sscanf(ds, "%d-%d-%d", &y, &m, &day) == 3) {
              tempW.daily[dCnt].month = (uint8_t)m;
              tempW.daily[dCnt].day = (uint8_t)day;
              tempW.daily[dCnt].dow = calcDayOfWeek(y, m, day);
              tempW.daily[dCnt].tempMin = (int8_t)roundf(dMin[d] | 0.0f);
              tempW.daily[dCnt].tempMax = (int8_t)roundf(dMax[d] | 0.0f);
              tempW.daily[dCnt].rainProb = (uint8_t)constrain((int)(dRain[d] | 0), 0, 100);
              tempW.daily[dCnt].weatherCode = (uint8_t)(dCodes[d] | 0);
              dCnt++;
            }
          }
        }
        tempW.dailyCount = dCnt;

        tempW.valid = true;
        tempW.lastUpdate = millis();
        outW = tempW;
        ok = true;
      }
    } else if (httpCode == 429) {
      unsigned long retrySec = 1800UL;
      if (http.hasHeader("Retry-After")) {
        unsigned long parsed = strtoul(http.header("Retry-After").c_str(), nullptr, 10);
        if (parsed >= 900UL) retrySec = min(parsed, 21600UL);
      }
      openMeteoBlockedUntilMs = millis() + retrySec * 1000UL;
      Serial.printf("[WEATHER] Open-Meteo 429 -> cooldown %lus, fallback MET Norway\n", retrySec);
    } else {
      Serial.printf("[WEATHER] Open-Meteo HTTP %d -> fallback MET Norway\n", httpCode);
    }
    http.end();
    if (ok) return true;
  }

  return fetchMetNorwayForCoords(latCopy, lonCopy, outW, tlsClient);
}

inline int getFavLocCountSafe() {
  int cnt = 0;
  if (!netCfgMutex) {
    cnt = constrain(favLocCount, 0, MAX_FAV_LOCATIONS);
  } else if (xSemaphoreTake(netCfgMutex, pdMS_TO_TICKS(20)) == pdTRUE) {
    cnt = constrain(favLocCount, 0, MAX_FAV_LOCATIONS);
    xSemaphoreGive(netCfgMutex);
  }
  return cnt;
}

inline void fetchWeather(WiFiClientSecure& tlsClient) {
  if (WiFi.status() != WL_CONNECTED) return;

  String latCopy = WEATHER_LAT;
  String lonCopy = WEATHER_LON;
  if (!netCfgMutex) {
    latCopy = netCfg.weatherLat;
    lonCopy = netCfg.weatherLon;
  } else if (xSemaphoreTake(netCfgMutex, pdMS_TO_TICKS(50)) == pdTRUE) {
    latCopy = netCfg.weatherLat;
    lonCopy = netCfg.weatherLon;
    xSemaphoreGive(netCfgMutex);
  } else {
    return;
  }

  WeatherInfo tempW;
  if (fetchWeatherForCoords(latCopy, lonCopy, tempW, tlsClient)) {
    if (!weatherMutex) {
      weather = tempW;
    } else if (xSemaphoreTake(weatherMutex, pdMS_TO_TICKS(50)) == pdTRUE) {
      weather = tempW;
      xSemaphoreGive(weatherMutex);
    }
    weatherCacheSavePending = true;
  }
}

inline WeatherInfo getWeatherSnapshot();

#define WX_CACHE_MAGIC 0x57584331UL
struct WeatherCacheFile {
  uint32_t magic;
  char lat[16];
  char lon[16];
  WeatherInfo info;
};

inline void saveWeatherCacheOnCore1() {
  static unsigned long lastNvsWxSaveMs = 0;
  String latCopy = WEATHER_LAT;
  String lonCopy = WEATHER_LON;
  if (!netCfgMutex) {
    latCopy = netCfg.weatherLat;
    lonCopy = netCfg.weatherLon;
  } else if (xSemaphoreTake(netCfgMutex, pdMS_TO_TICKS(20)) == pdTRUE) {
    latCopy = netCfg.weatherLat;
    lonCopy = netCfg.weatherLon;
    xSemaphoreGive(netCfgMutex);
  } else {
    return;
  }
  WeatherInfo snap = getWeatherSnapshot();
  if (!snap.valid) return;

  WeatherCacheFile cf = {};
  cf.magic = WX_CACHE_MAGIC;
  strlcpy(cf.lat, latCopy.c_str(), sizeof(cf.lat));
  strlcpy(cf.lon, lonCopy.c_str(), sizeof(cf.lon));
  cf.info = snap;

  if (sdCardMounted && !isOtaUpdating) {
    File wf = SD_MMC.open("/weather_cache.tmp", FILE_WRITE);
    if (wf) {
      size_t w = wf.write((const uint8_t*)&cf, sizeof(cf));
      wf.close();
      if (w == sizeof(cf)) atomicRenameOnSD("/weather_cache.tmp", "/weather_cache.bin");
      else SD_MMC.remove("/weather_cache.tmp");
    }
  }

  unsigned long now = millis();
  if (lastNvsWxSaveMs == 0 || (uint32_t)(now - lastNvsWxSaveMs) >= 1800000UL) {
    lastNvsWxSaveMs = now;
    prefs.begin("bedlight_wx", false);
    prefs.putBytes("wx", &cf, sizeof(cf));
    prefs.end();
  }
}

inline void loadWeatherCacheOnCore1() {
  String latCopy = WEATHER_LAT;
  String lonCopy = WEATHER_LON;
  if (!netCfgMutex) {
    latCopy = netCfg.weatherLat;
    lonCopy = netCfg.weatherLon;
  } else if (xSemaphoreTake(netCfgMutex, pdMS_TO_TICKS(50)) == pdTRUE) {
    latCopy = netCfg.weatherLat;
    lonCopy = netCfg.weatherLon;
    xSemaphoreGive(netCfgMutex);
  }

  WeatherCacheFile cf = {};
  bool loaded = false;
  if (sdCardMounted && SD_MMC.exists("/weather_cache.bin")) {
    File f = SD_MMC.open("/weather_cache.bin", FILE_READ);
    if (f) {
      if (f.size() == sizeof(cf) && f.read((uint8_t*)&cf, sizeof(cf)) == sizeof(cf)) {
        loaded = true;
      }
      f.close();
    }
  }
  if (!loaded) {
    prefs.begin("bedlight_wx", true);
    if (prefs.getBytesLength("wx") == sizeof(cf)) {
      if (prefs.getBytes("wx", &cf, sizeof(cf)) == sizeof(cf)) {
        loaded = true;
      }
    }
    prefs.end();
  }
  if (loaded && cf.magic == WX_CACHE_MAGIC && cf.info.valid &&
      strcmp(cf.lat, latCopy.c_str()) == 0 && strcmp(cf.lon, lonCopy.c_str()) == 0) {
    cf.info.lastUpdate = millis();
    if (!weatherMutex) {
      weather = cf.info;
    } else if (xSemaphoreTake(weatherMutex, pdMS_TO_TICKS(50)) == pdTRUE) {
      weather = cf.info;
      xSemaphoreGive(weatherMutex);
    }
    Serial.printf("[WEATHER] Khoi phuc cache (%.1fC, %d%%) tu SD/NVS\n", cf.info.temp, cf.info.humidity);
  }
}

inline bool fetchFavWeather(int idx, WiFiClientSecure& tlsClient) {
  if (idx < 0 || idx >= MAX_FAV_LOCATIONS || WiFi.status() != WL_CONNECTED) return false;
  String latCopy = "";
  String lonCopy = "";
  if (!netCfgMutex) {
    if (idx < favLocCount) {
      latCopy = favLocs[idx].lat;
      lonCopy = favLocs[idx].lon;
    }
  } else if (xSemaphoreTake(netCfgMutex, pdMS_TO_TICKS(50)) == pdTRUE) {
    if (idx < favLocCount) {
      latCopy = favLocs[idx].lat;
      lonCopy = favLocs[idx].lon;
    }
    xSemaphoreGive(netCfgMutex);
  } else {
    return false;
  }
  if (latCopy.length() == 0 || lonCopy.length() == 0) return false;

  WeatherInfo tempW;
  if (fetchWeatherForCoords(latCopy, lonCopy, tempW, tlsClient)) {
    int targetIdx = -1;
    if (!netCfgMutex) {
      for (int j = 0; j < favLocCount && j < MAX_FAV_LOCATIONS; j++) {
        if (favLocs[j].lat == latCopy && favLocs[j].lon == lonCopy) { targetIdx = j; break; }
      }
    } else if (xSemaphoreTake(netCfgMutex, pdMS_TO_TICKS(50)) == pdTRUE) {
      for (int j = 0; j < favLocCount && j < MAX_FAV_LOCATIONS; j++) {
        if (favLocs[j].lat == latCopy && favLocs[j].lon == lonCopy) { targetIdx = j; break; }
      }
      xSemaphoreGive(netCfgMutex);
    }
    if (targetIdx < 0) return false;

    if (!weatherMutex) {
      favWeather[targetIdx] = tempW;
      return true;
    } else if (xSemaphoreTake(weatherMutex, pdMS_TO_TICKS(50)) == pdTRUE) {
      favWeather[targetIdx] = tempW;
      xSemaphoreGive(weatherMutex);
      return true;
    }
  }
  return false;
}

inline WeatherInfo getWeatherSnapshot() {
  WeatherInfo snap;
  if (!weatherMutex) {
    snap = weather;
  } else if (xSemaphoreTake(weatherMutex, pdMS_TO_TICKS(20)) == pdTRUE) {
    snap = weather;
    xSemaphoreGive(weatherMutex);
  }
  return snap;
}

inline WeatherInfo getFavWeatherSnapshot(int idx) {
  WeatherInfo snap;
  if (idx < 0 || idx >= MAX_FAV_LOCATIONS) return snap;
  if (!weatherMutex) {
    snap = favWeather[idx];
  } else if (xSemaphoreTake(weatherMutex, pdMS_TO_TICKS(20)) == pdTRUE) {
    snap = favWeather[idx];
    xSemaphoreGive(weatherMutex);
  }
  return snap;
}

inline WeatherInfo getActiveWeatherTabSnapshot(String& outName, bool& outIsHome, int& outIdx, int& outTotal) {
  int cnt = 0;
  String homeName = WEATHER_LOC_NAME;
  String favName = "";
  int reqIdx = weatherViewIndex;

  if (!netCfgMutex) {
    cnt = constrain(favLocCount, 0, MAX_FAV_LOCATIONS);
    homeName = netCfg.weatherName;
    if (reqIdx < 0 || reqIdx > cnt) reqIdx = 0;
    if (reqIdx > 0) favName = favLocs[reqIdx - 1].name;
  } else if (xSemaphoreTake(netCfgMutex, pdMS_TO_TICKS(20)) == pdTRUE) {
    cnt = constrain(favLocCount, 0, MAX_FAV_LOCATIONS);
    homeName = netCfg.weatherName;
    if (reqIdx < 0 || reqIdx > cnt) reqIdx = 0;
    if (reqIdx > 0) favName = favLocs[reqIdx - 1].name;
    xSemaphoreGive(netCfgMutex);
  } else {
    outTotal = 1;
    outIdx = 0;
    outIsHome = true;
    outName = homeName;
    return WeatherInfo();
  }

  weatherViewIndex = reqIdx;
  outTotal = cnt + 1;
  outIdx = reqIdx;
  outIsHome = (reqIdx == 0);
  outName = outIsHome ? homeName : favName;
  return outIsHome ? getWeatherSnapshot() : getFavWeatherSnapshot(reqIdx - 1);
}

inline String buildFavoritesJson() {
  JsonDocument doc;
  if (!netCfgMutex) {
    doc["updatedAt"] = favLocUpdatedAt;
    JsonArray arr = doc["items"].to<JsonArray>();
    for (int i = 0; i < favLocCount && i < MAX_FAV_LOCATIONS; i++) {
      JsonObject o = arr.add<JsonObject>();
      o["id"] = favLocs[i].id;
      o["name"] = favLocs[i].name;
      o["lat"] = favLocs[i].lat;
      o["lon"] = favLocs[i].lon;
    }
  } else if (xSemaphoreTake(netCfgMutex, pdMS_TO_TICKS(100)) == pdTRUE) {
    doc["updatedAt"] = favLocUpdatedAt;
    JsonArray arr = doc["items"].to<JsonArray>();
    for (int i = 0; i < favLocCount && i < MAX_FAV_LOCATIONS; i++) {
      JsonObject o = arr.add<JsonObject>();
      o["id"] = favLocs[i].id;
      o["name"] = favLocs[i].name;
      o["lat"] = favLocs[i].lat;
      o["lon"] = favLocs[i].lon;
    }
    xSemaphoreGive(netCfgMutex);
  } else {
    return "";
  }
  String out;
  serializeJson(doc, out);
  return out;
}

inline void saveFavoritesToNVSAndSD(const String& jsonStr, uint32_t updatedAt) {
  prefs.begin("bedlight_favs", false);
  prefs.putString("json", jsonStr);
  prefs.putULong("upd", updatedAt);
  prefs.end();

  if (sdCardMounted && !isOtaUpdating) {
    File wf = SD_MMC.open("/favorites.tmp", FILE_WRITE);
    if (wf) {
      size_t w = wf.print(jsonStr);
      wf.close();
      if (w > 0) atomicRenameOnSD("/favorites.tmp", "/favorites.json");
      else SD_MMC.remove("/favorites.tmp");
    }
  }
  Serial.printf("[FAV] Da luu %d vi tri ua thich vao NVS/SD (upd=%lu)\n", favLocCount, (unsigned long)updatedAt);
}

inline bool applyFavoritesJson(const String& jsonStr, bool persist, bool markFbDirty, bool allowOlder = false) {
  JsonDocument doc;
  if (deserializeJson(doc, jsonStr)) return false;

  JsonArray arr;
  bool hasArr = false;
  uint32_t incomingUpd = 0;
  if (doc.is<JsonArray>()) {
    arr = doc.as<JsonArray>();
    hasArr = true;
  } else if (doc.is<JsonObject>() && doc["items"].is<JsonArray>()) {
    arr = doc["items"].as<JsonArray>();
    incomingUpd = doc["updatedAt"] | 0;
    hasArr = true;
  } else if (doc.is<JsonObject>() && !doc["updatedAt"].isNull()) {
    // Firebase RTDB strips empty arrays (items: []), leaving only {"updatedAt": ...}
    incomingUpd = doc["updatedAt"] | 0;
    hasArr = false;
  } else {
    return false;
  }

  if (!allowOlder && incomingUpd > 0 && favLocUpdatedAt > 0 && incomingUpd <= favLocUpdatedAt) {
    return false;
  }

  FavLocationItem nextItems[MAX_FAV_LOCATIONS];
  int nextCnt = 0;
  if (hasArr) {
    for (JsonObject o : arr) {
      if (nextCnt >= MAX_FAV_LOCATIONS) break;
      String lat = o["lat"] | "";
      String lon = o["lon"] | "";
      lat.trim();
      lon.trim();
      if (!parseValidLatLon(lat, lon)) continue;

      String name = sanitizeWeatherLocName(String(o["name"] | ""));
      if (name.length() == 0) name = String("Vị trí ") + String(nextCnt + 1);

      String id = sanitizeFavId(String(o["id"] | ""));
      if (id.length() == 0) id = String("fav_") + String(nextCnt + 1);

      nextItems[nextCnt].id = id;
      nextItems[nextCnt].name = name;
      nextItems[nextCnt].lat = lat;
      nextItems[nextCnt].lon = lon;
      nextCnt++;
    }
  }

  uint32_t finalUpd = incomingUpd;
  if (finalUpd == 0) {
    time_t nowT = time(nullptr);
    finalUpd = (nowT > 1700000000) ? (uint32_t)nowT : (favLocUpdatedAt + 1);
  }

  FavLocationItem oldItems[MAX_FAV_LOCATIONS];
  int oldCnt = 0;
  uint32_t oldUpd = 0;
  if (!netCfgMutex) {
    oldCnt = constrain(favLocCount, 0, MAX_FAV_LOCATIONS);
    oldUpd = favLocUpdatedAt;
    for (int i = 0; i < oldCnt; i++) oldItems[i] = favLocs[i];
    for (int i = 0; i < MAX_FAV_LOCATIONS; i++) {
      favLocs[i] = (i < nextCnt) ? nextItems[i] : FavLocationItem();
    }
    favLocCount = nextCnt;
    favLocUpdatedAt = finalUpd;
  } else if (xSemaphoreTake(netCfgMutex, pdMS_TO_TICKS(200)) == pdTRUE) {
    oldCnt = constrain(favLocCount, 0, MAX_FAV_LOCATIONS);
    oldUpd = favLocUpdatedAt;
    for (int i = 0; i < oldCnt; i++) oldItems[i] = favLocs[i];
    for (int i = 0; i < MAX_FAV_LOCATIONS; i++) {
      favLocs[i] = (i < nextCnt) ? nextItems[i] : FavLocationItem();
    }
    favLocCount = nextCnt;
    favLocUpdatedAt = finalUpd;
    xSemaphoreGive(netCfgMutex);
  } else {
    return false;
  }

  bool sameItems = (nextCnt == oldCnt);
  if (sameItems) {
    for (int i = 0; i < nextCnt; i++) {
      if (oldItems[i].id != nextItems[i].id || oldItems[i].name != nextItems[i].name ||
          oldItems[i].lat != nextItems[i].lat || oldItems[i].lon != nextItems[i].lon) {
        sameItems = false;
        break;
      }
    }
  }

  if (sameItems && finalUpd <= oldUpd) {
    return true;
  }

  if (!sameItems) {
    if (!weatherMutex) {
      WeatherInfo oldWx[MAX_FAV_LOCATIONS];
      for (int i = 0; i < oldCnt; i++) oldWx[i] = favWeather[i];
      for (int i = 0; i < MAX_FAV_LOCATIONS; i++) favWeather[i] = WeatherInfo();
      for (int i = 0; i < nextCnt; i++) {
        for (int j = 0; j < oldCnt; j++) {
          if (oldWx[j].valid && oldItems[j].lat == nextItems[i].lat && oldItems[j].lon == nextItems[i].lon) {
            favWeather[i] = oldWx[j];
            break;
          }
        }
      }
    } else if (xSemaphoreTake(weatherMutex, pdMS_TO_TICKS(100)) == pdTRUE) {
      WeatherInfo oldWx[MAX_FAV_LOCATIONS];
      for (int i = 0; i < oldCnt; i++) oldWx[i] = favWeather[i];
      for (int i = 0; i < MAX_FAV_LOCATIONS; i++) favWeather[i] = WeatherInfo();
      for (int i = 0; i < nextCnt; i++) {
        for (int j = 0; j < oldCnt; j++) {
          if (oldWx[j].valid && oldItems[j].lat == nextItems[i].lat && oldItems[j].lon == nextItems[i].lon) {
            favWeather[i] = oldWx[j];
            break;
          }
        }
      }
      xSemaphoreGive(weatherMutex);
    }
    if (weatherViewIndex > nextCnt) weatherViewIndex = 0;
  }

  if (persist) {
    String fj = buildFavoritesJson();
    if (fj.length() > 2) saveFavoritesToNVSAndSD(fj, finalUpd);
  }
  if (markFbDirty) {
    firebaseFavoritesDirtyFlag = true;
  }
  if (!sameItems) {
    favWeatherForceIdx = -2;
    weatherTabDirtyRedraw = true;
  }
  webStatusDirty = true;
  return true;
}

inline void loadFavoritesFromNVS() {
  prefs.begin("bedlight_favs", true);
  String saved = prefs.getString("json", "");
  prefs.end();
  if (saved.length() > 2) {
    applyFavoritesJson(saved, false, false, true);
    Serial.printf("[NVS] Da tai %d vi tri ua thich\n", favLocCount);
  }
}

inline void loadFavoritesFromSDIfEmpty() {
  if (favLocCount > 0 || !sdCardMounted || !SD_MMC.exists("/favorites.json")) return;
  File f = SD_MMC.open("/favorites.json", FILE_READ);
  if (!f) return;
  String raw = f.readString();
  f.close();
  if (raw.length() > 2) {
    applyFavoritesJson(raw, true, false, true);
    Serial.printf("[SD] Da khoi phuc %d vi tri ua thich tu /favorites.json\n", favLocCount);
  }
}


#endif // WEATHER_CLIENT_H
