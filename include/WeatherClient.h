#ifndef WEATHER_CLIENT_H
#define WEATHER_CLIENT_H

#include "Config.h"
class WiFiClientSecure;

// =============================================================================
// --- 7. LẤY THÔNG TIN THỜI TIẾT THỜI GIAN THỰC (THREAD-SAFE) ---
// =============================================================================
uint8_t calcDayOfWeek(int y, int m, int d);

inline unsigned long openMeteoBlockedUntilMs = 0;
inline std::atomic<bool> weatherCacheSavePending{false};

int64_t wxDaysFromCivil(int y, int m, int d);

void wxCivilFromDays(int64_t z, int& y, int& m, int& d);

bool utcIsoToLocalGmt7(const char* iso, int& ly, int& lm, int& ld, int& lH, uint8_t& lDow);

int metSymbolToWmo(const char* sym);

int metRainProbFromData(float precipMm, const char* sym);

bool fetchMetNorwayForCoords(const String& latCopy, const String& lonCopy, WeatherInfo& outW, WiFiClientSecure& client);

bool fetchWeatherForCoords(const String& latCopy, const String& lonCopy, WeatherInfo& outW, WiFiClientSecure& tlsClient);

int getFavLocCountSafe();

void fetchWeather(WiFiClientSecure& tlsClient);

WeatherInfo getWeatherSnapshot();

#define WX_CACHE_MAGIC 0x57584331UL
struct WeatherCacheFile {
  uint32_t magic;
  char lat[16];
  char lon[16];
  WeatherInfo info;
};

void saveWeatherCacheOnCore1();

void loadWeatherCacheOnCore1();

bool fetchFavWeather(int idx, WiFiClientSecure& tlsClient);

WeatherInfo getWeatherSnapshot();

WeatherInfo getFavWeatherSnapshot(int idx);

WeatherInfo getActiveWeatherTabSnapshot(String& outName, bool& outIsHome, int& outIdx, int& outTotal);

String buildFavoritesJson();

void saveFavoritesToNVSAndSD(const String& jsonStr, uint32_t updatedAt);

bool applyFavoritesJson(const String& jsonStr, bool persist, bool markFbDirty, bool allowOlder = false);

void loadFavoritesFromNVS();

void loadFavoritesFromSDIfEmpty();


#endif // WEATHER_CLIENT_H
