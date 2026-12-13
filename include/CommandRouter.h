#ifndef COMMAND_ROUTER_H
#define COMMAND_ROUTER_H

#include "Config.h"

// =============================================================================
// --- UNIFIED COMMAND & SETTINGS ROUTER (SINGLE SOURCE OF TRUTH) ---
// Dùng chung cho HTTP WebDashboard, WebSocket (:81) và Firebase Cloud Bridge
// =============================================================================

int cmdJsonInt(JsonVariantConst v, int defVal = 0);

bool cmdParseBool(const char* raw, bool defVal = false);

bool cmdJsonBool(JsonVariantConst v, bool defVal = false);

void applyControlArgs(bool hasLamp, int lampVal, bool hasFan, int fanVal,
                             bool hasAction, int actVal, const String* fftPwrStr,
                             bool hasFftBr, int fftBrVal, bool hasFftSpd, int fftSpdVal,
                             bool hasFftTheme, int fftThemeVal);

void applySceneCmd(const String& s);

bool applyScreenCmd(const String& c, int val);

void cmdApplySettingsPatch(JsonVariantConst doc);

void cmdApplySlotsPatch(JsonVariantConst doc);

bool cmdApplyIrAction(const char* opRaw, int idx, const char* hexStr);

void cmdApplyLogsClear(const char* scopeRaw);

bool saveLocationConfigToSD(const String& lat, const String& lon, const String& rawLocName = "");

#endif // COMMAND_ROUTER_H
