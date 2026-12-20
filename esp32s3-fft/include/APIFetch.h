#ifndef API_FETCH_H
#define API_FETCH_H

#include "Config.h"

inline unsigned long fftOpenMeteoBlockedUntilMs = 0;

uint8_t fftMetRainProb(float precipMm, const char* sym);

bool fetchMetNorwayPoint(WiFiClientSecure& client, HTTPClient& http, const char* lat, const char* lon, int16_t& outTemp, uint8_t& outRain);

bool fetchOpenMeteoPoint(HTTPClient& http, WiFiClientSecure& metClient, HTTPClient& metHttp, const char* lat, const char* lon, int16_t& outTemp, uint8_t& outRain);

void fetchWeatherData(WiFiClientSecure& tlsClient, HTTPClient& http);

String getConstructorCode(String cId, String cName);

void fetchF1DataFromWeb(WiFiClientSecure& client, HTTPClient& http);

inline uint32_t fftLastFavUpdatedAt = 0;
inline bool fftFavConfigLoaded = false;

void sanitizeLedAsciiTag(const char* src, char* dst, size_t dstSz);

bool syncFavoriteLocationsFromFirebase(WiFiClientSecure& client, HTTPClient& http, bool forceFull = false);

void fetchFavoriteLocationsWeather(WiFiClientSecure& metClient, HTTPClient& metHttp, bool onlyMissing = false);

void f1FetchTask(void * pvParameters);

#endif