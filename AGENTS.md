# EE Lab Inventory & Smart Bedlight PWA (`ee-lab-pwa` / `n0miap/room-ecosystem`) — Codebase Table of Contents (`AGENTS.md`)

> Consult this map first; read target blocks in 1 shot instead of tiny probes. Lines inside `AUTO-TOC` are auto-synced by `toc-guard`.

## Stack & PWA Rules
- **Stack**: Static PWA (Vanilla JS + Tailwind CDN + Lucide + Service Worker `sw.js`) + Firebase RTDB + Cloudflare Worker proxy (`cloudflare_worker/worker.js`).
- **PWA Cache Busting**: Any edit to JS/HTML/CSS requires bumping `CACHE_NAME` in `sw.js`, keeping `APP_SHELL` in sync, and bumping `?v=` query strings in `index.html`.
- **Cross-Repo Contract**: `js/bedlight*.js` (`BL_ACTIONS`, `/api/*` payloads, Firebase RTDB paths under `/ee_lab_v2/bedlight`, `/logs/sleep.csv` 13-col & `/logs/sleep_sessions.csv` 10-col) must stay synced with `bedlight/include/WebDashboard.h` and `bedlight/include/FirebaseBridge.h`.

## File & Section Map
<!-- AUTO-TOC:ORDER index.html, sw.js, manifest.json, js/app.js, js/data.js, js/auth.js, js/cloud.js, js/ai_cache.js, js/ai.js, js/knowledge_db.js, js/pinout.js, js/boxes.js, js/batch_scan.js, js/achievement74.js, js/projects.js, js/project_blueprints.js, js/projects_hub.js, js/projects_sim.js, js/projects_proteus.js, js/projects_proteus_lib.js, js/projects_proteus_sim.js, js/projects_proteus_ui.js, js/projects_proteus_docs.js, js/bedlight.js, js/bedlight_weather.js, js/bedlight_logs.js, js/bedlight_tools.js, cloudflare_worker/worker.js -->
<!-- AUTO-TOC:DATA js/ai_cache.js, js/data.js, js/project_blueprints.js, manifest.json -->
<!-- AUTO-TOC:DESC sw.js | CACHE_NAME, APP_SHELL, network-first fetch handler -->
<!-- AUTO-TOC:DESC manifest.json | PWA install manifest & icons -->
<!-- AUTO-TOC:DESC js/ai_cache.js | Client cache config stub for AI component lookup -->
<!-- AUTO-TOC:DESC js/data.js | Default boxes/parts/categories seed data + lookupComponentKnowledge + 74xx equivalents -->
<!-- AUTO-TOC:DESC js/project_blueprints.js | Structured theory, BOM & build checklists for sap1_8bit and analog_computer -->
<!-- AUTO-TOC:START -->
| File | Lines | Key Symbols & Line Ranges (Auto-Synced) |
| :--- | :--- | :--- |
| `index.html` | ~2156 | `AUTH GATE: ĐĂNG NHẬP / KHO RIÊNG TƯ…` (`L21-L263`), `VIEW SMART BEDLIGHT & FFT PRO (TÍCH…`/`VIEW DỰ ÁN LAB (SAP-1 8-BIT & ANALO…`..`MODAL 2: THÊM / SỬA LINH KIỆN` (`L264-L666`), `MODAL 3: XEM PINOUT & DATASHEET`..`MODAL 4: CÀI ĐẶT CLOUD & SERVER` (`L667-L1043`), `MODAL 5: QUẢN LÝ DANH MỤC PHÂN LOẠI`..`MODAL 7: AUTO QUÉT MÔ TẢ & PINOUT T…` (`L1044-L1297`), `MODAL 8: SO SÁNH GIÁ & ĐẶT MUA 4 SH…`/`MODAL 9: BẢNG BOM & GOM ĐỒ DỰ ÁN`..`MODAL 10: TRA CỨU IC THAY THẾ TƯƠNG…` (`L1298-L1571`), `MODAL 11: BẢNG THÀNH TÍCH SƯU TẦM I…`..`MODAL 12: TỪ ĐIỂN & DATABASE MÔ TẢ …` (`L1572-L2062`), `MODAL 12: QUẢN LÝ TÀI KHOẢN & BẢO M…`..`Script includes ?v=` (`L2063-L2156`) |
| `sw.js` | ~72 | CACHE_NAME, APP_SHELL, network-first fetch handler |
| `manifest.json` | ~25 | PWA install manifest & icons |
| `js/app.js` | ~1051 | Module (1051 lines) |
| `js/data.js` | ~1648 | Default boxes/parts/categories seed data + lookupComponentKnowledge + 74xx equivalents |
| `js/auth.js` | ~1265 | `_hasSubtleCrypto`/`_randomBytes`..`_hmacWithPads` (`L18-L195`), `_pbkdf2Sha256Js`/`_xtime`..`computeUserId` (`L196-L371`), `computeAuthVerifier`/`encryptVaultJson`..`applyUserSecretsFromVault` (`L372-L569`), `applyDecodedVaultToMemory`/`applyAuthRoleUI`..`initAuthGate` (`L570-L810`), `handleAuthFormSubmit`..`_handleAuthRegister` (`L811-L1064`), `handleAuthLogout`/`openAccountModal`..`checkLegacyPlaintextCloud` (`L1065-L1248`), `purgeLegacyPlaintextCloud` (`L1249-L1265`) |
| `js/cloud.js` | ~829 | Module (829 lines) |
| `js/ai_cache.js` | ~10 | Client cache config stub for AI component lookup |
| `js/ai.js` | ~1262 | `initAiCache`/`fetchCacheFromServer`..`deleteFromAiCache` (`L28-L212`), `clearAiCache`/`exportAiCacheToFile`..`parseAiJsonResponse` (`L213-L403`), `fetchGeminiOverview`..`fetchOpenAiOverview` (`L404-L696`), `fetchAiComponentOverview`/`updateAiSettingsUI`..`clearGeminiConfig` (`L697-L883`), `setQuickGeminiModel`/`toggleGeminiKeyVisibility`..`clearOpenAiConfig` (`L884-L1069`), `setQuickOpenAiModel`/`toggleOpenAiKeyVisibility`..`askAiForDesc` (`L1070-L1262`) |
| `js/knowledge_db.js` | ~792 | `removeKdbAccents`..`openKnowledgeModal` (`L14-L163`), `closeKnowledgeModal`/`populateKdbCategorySelect`..`renderKnowledgeList` (`L164-L418`), `saveKnowledgeForm`..`cancelEditKnowledgeItem` (`L419-L562`), `deleteKnowledgeItem`/`quickAddPartFromKnowledge`..`showKdbToast` (`L563-L708`), `importKnowledgeCache`/`escapeHtmlKdb`..`updateKnowledgeDbUI` (`L709-L792`) |
| `js/pinout.js` | ~892 | Module (892 lines) |
| `js/boxes.js` | ~805 | Module (805 lines) |
| `js/batch_scan.js` | ~904 | Module (904 lines) |
| `js/achievement74.js` | ~1258 | Module (1258 lines) |
| `js/projects.js` | ~853 | Module (853 lines) |
| `js/project_blueprints.js` | ~1833 | Structured theory, BOM & build checklists for sap1_8bit and analog_computer |
| `js/projects_hub.js` | ~2245 | `phGetBlueprints`/`phGetBlueprint`..`phMatchCodesToWarehouse` (`L25-L245`), `phMatchBomToInventory`/`phMatchIcToInventory`..`renderProjectsWorkspace` (`L246-L546`), `phSelectProject`/`phSelectSubTab`..`phCopyProgressReport` (`L547-L766`), `phRenderTheoryListInner`/`phRefreshTheoryListOnly`..`phRenderBomTableInner` (`L767-L1078`), `phRefreshBomTableOnly`/`phRenderBomTab`..`phResetSafetyChecklist` (`L1079-L1530`), `phToggleAcceptanceItem`/`phSetTaskStatus`..`phJumpToIc` (`L1531-L2005`), `phOpenIcPinoutPreview`/`phQuickAddIcToWarehouse`..`refreshProjectsHubIfOpen` (`L2006-L2245`) |
| `js/projects_sim.js` | ~2218 | `phSimEsc`/`phHex2`..`phDiagSap1WBus` (`L9-L279`), `phDiagSap1ModulesTab`/`phDiagSap1ModulesAction`..`phDiagAnalogModAction` (`L280-L774`), `phDiagAnalogModules`/`phSap1CreateState`..`phSap1StepTState` (`L775-L1095`), `phSap1AssembleBatch`/`phSap1StepInstruction`..`phRenderSap1LiveWBusSvg` (`L1096-L1330`), `phRenderSap1LiveBodyHtml`..`phRenderSap1SimInner` (`L1331-L1641`), `phAnalogChannelNames`/`phAnalogChannelValue`..`phAnalogDrawCanvas` (`L1642-L1863`), `phAnalogUpdateTelemetryDom`/`phStartAnalogLoop`..`phMountActiveSimulator` (`L1864-L2218`) |
| `js/projects_proteus.js` | ~1684 | `phPrEsc`/`phPrBit`..`PH_PROTEUS_MODELS` (`L7-L1435`), `phProteusSelectSingleIc`/`phPrSinglePinMeta`..`phRenderProteusIcBench` (`L1436-L1683`), `phProteusMountIcBench` (`L1684-L1684`) |
| `js/projects_proteus_lib.js` | ~1628 | `PH_PROTEUS_PRESETS` (`L8-L469`), `phProteusSnapNodePos`/`phProteusIsFreeMode`..`phProteusLoadDraft` (`L470-L715`), `phProteusNextId`/`phProteusBlurActiveInput`..`phProteusSaveToLibrary` (`L716-L990`), `phProteusSubmitSaveForm`/`phProteusLoadFromLibrary`..`phProteusRenderUserLibraryCardsHtml` (`L991-L1250`), `phProteusRenderUserLibraryHtml`/`phProteusActiveId`..`phProteusBindKeyboardOnce` (`L1251-L1628`) |
| `js/projects_proteus_sim.js` | ~1778 | `phPrSnapshotNetState`/`phPrNetStatesEqual`..`phProteusSolveCircuit` (`L6-L311`), `phProteusPinCoords`/`phProteusWireColor`..`phProteusCloneGroupData` (`L312-L533`), `phProteusInsertBlock`/`phProteusCopySelected`..`phProteusAddBendPoint` (`L534-L763`), `phProteusProjectPointOnWire`/`phProteusTapWireAtEvent`..`phProteusBypassJunction` (`L764-L987`), `phProteusMergeCollinearJunctions`/`phProteusFindNearestPin`..`phProteusWireClick` (`L988-L1244`), `phProteusDeleteWire`/`phProteusDeleteNetWires`..`phProteusInspectorAction` (`L1245-L1486`), `phProteusFilterLib`/`phProteusSetPresetCat`..`phProteusToolbarAction` (`L1487-L1778`) |
| `js/projects_proteus_ui.js` | ~1809 | `phProteusCanvasPointerMove`/`phProteusStartPan`..`phProteusWirePointerDown` (`L6-L486`), `phProteusStartDrag`..`phProteusAttachSvgEvents` (`L487-L747`), `phProteusRoundedOrthoPath`/`phProteusWirePoints`..`phProteusRenderSceneInnerHtml` (`L748-L1219`), `phProteusRenderSvgHtml`/`phProteusLibSortRank`..`phProteusRenderInspectorHtml` (`L1220-L1504`), `phProteusRenderUndoRedoHtml`/`phProteusRenderActionBarHtml`..`phRenderProteusSandbox` (`L1505-L1805`), `phProteusMountSandbox` (`L1806-L1809`) |
| `js/projects_proteus_docs.js` | ~890 | `phProteusInferPinDesc`/`phProteusGetDocForType`..`phProteusRefreshOpenPropModal` (`L584-L767`), `phProteusOpenPropModal` (`L768-L890`) |
| `js/bedlight.js` | ~2392 | `BL_ACTIONS`/`blIsHostedRemote`..`blSetLampPreset` (`L5-L242`), `blShowSettingsSection`..`buildBedlightUI` (`L243-L1447`), `updateAppSwitcherStyles`/`switchWorkspaceApp`..`startBedlightRealtime` (`L1448-L1702`), `stopBedlightRealtime`/`blManualReconnect`..`blCommitSlide` (`L1703-L1924`), `blUpdateHeaderChip`..`blApplyStatus` (`L1925-L2355`), `blRefreshStatus` (`L2356-L2392`) |
| `js/bedlight_weather.js` | ~1084 | `blWeatherCodeText`/`blWeatherIconMeta`..`blFetchMetNorwayWeather` (`L5-L202`), `blFetchOpenMeteoWeather`/`blReverseGeocode`..`blRenderWeatherBranch` (`L203-L483`), `blLoadHomeWeather`/`blRestoreCachedPhoneWeather`..`blSyncHomeToPhoneLocation` (`L484-L710`), `blSaveFavoritesLocal`/`blSetFavLcdMsg`..`blAddFavoriteLocation` (`L711-L914`), `blRenameFavorite`/`blDeleteFavorite`..`blRenderFavGrid` (`L915-L1084`) |
| `js/bedlight_logs.js` | ~1640 | `blShowLogView`/`blToggleSleepSettings`..`blComputeSmoothRadius` (`L7-L229`), `blSmoothSeries`/`blBuildLuxLogTicks`..`blShowChartTooltip` (`L230-L471`), `blSyncCanvasDpr`..`blRenderChartsOnly` (`L472-L1028`), `blFilterRowsBySpan`/`blRenderLogKpiCards`..`blSetSleepFilter` (`L1029-L1249`), `blSetHourlyMetric`/`blDrawSleepTrendChart`..`blRenderSleepAndUsageAnalysis` (`L1250-L1587`), `blDownloadCsv`/`blDownloadSessionsCsv`..`blClearSleepSessions` (`L1588-L1640`) |
| `js/bedlight_tools.js` | ~2463 | `blSaveSettings`/`blFftPctUpd`..`blPushLuxHistory` (`L5-L466`), `blApplyHistorySnapshot`/`blLuxUndo`..`blGetActivePreviewPct` (`L467-L907`), `blSendLuxLivePreview`/`blToggleLuxLivePreview`..`blOnLuxPointChange` (`L908-L1143`), `blRenderLuxCurveInputs`/`blBuildCurveSvgPath`..`blRenderLuxCurveSvg` (`L1144-L1437`), `blRefreshLuxLearnPeriodUI`/`blUpdateLuxLearnOverlay`..`blSyncLuxCurvesIfServerChanged` (`L1438-L1659`), `blRefreshLuxReadoutText`/`blUpdateLuxCurveLiveDots`..`blUploadGifs` (`L1660-L2106`), `blDelGif`/`blPlayGif`..`startOwnerBedlightOnUnlock` (`L2107-L2463`) |
| `cloudflare_worker/worker.js` | ~1919 | `jsonRes`/`decodeHtml`..`handleCacheRoutes` (`L14-L273`), `buildComponentAliases`/`scorePinoutCandidate`..`fetchEasyEdaPins` (`L274-L532`), `escapeXml`/`classifyPinRoleColors`..`searchTiDirectPdf` (`L533-L754`), `searchEspressifPdf`/`searchJlcpcbDatasheets`..`parseTuyetNgaCards` (`L755-L992`), `parseSapoCards`/`buildPartAliases`..`scrapeStructuredShop` (`L993-L1256`), `searchShopProducts`/`extractPriceFromHtmlPage`..`fetchDescription` (`L1257-L1510`), `handlePriceRoutes`/`normalizeGeminiModel`..`handleAiRoutes` (`L1511-L1919`) |
| `cloudflare_worker/src/index.js` | ~35 | Config/data (35 lines) |
| `cloudflare_worker/src/lib/http.js` | ~128 | `jsonRes`/`decodeHtml`..`requireAdminSecret` (`L7-L128`) |
| `cloudflare_worker/src/routes/ai.js` | ~356 | `normalizeGeminiModel`/`getAiComponentPrompt`..`callGeminiInteractions` (`L12-L166`), `callOpenAiOverview`..`handleAiRoutes` (`L167-L356`) |
| `cloudflare_worker/src/routes/cache.js` | ~122 | `getFirebaseAiCacheBase`/`getFirebaseAiCache`..`handleCacheRoutes` (`L6-L122`) |
| `cloudflare_worker/src/routes/pinout.js` | ~688 | `buildComponentAliases`/`scorePinoutCandidate`..`fetchWikimediaPinouts` (`L17-L175`), `findBestJlcpcbComponents`/`fetchEasyEdaPins`..`renderIcPinoutSvg` (`L176-L389`), `fetchEasyEdaPinoutItem`/`searchPinoutImages`..`searchJlcpcbDatasheets` (`L390-L583`), `searchDatasheetPdfs`..`handlePinoutRoutes` (`L584-L688`) |
| `cloudflare_worker/src/routes/price.js` | ~587 | `getFriendlyShopName`/`parseTuyetNgaCards`..`pickBestVariant` (`L5-L166`), `extractFromProductJson`..`scrapeStructuredShop` (`L167-L311`), `searchShopProducts`..`scrapeProductUrlPrice` (`L312-L526`), `fetchDescription`..`handlePriceRoutes` (`L527-L587`) |
| `js/lazy_loader.js` | ~236 | Module (236 lines) |
| `js/room_brain.js` | ~2243 | `rbGetToken`/`rbSetToken`..`rbGetState` (`L323-L542`), `rbPersistState`/`rbComputeProgress`..`rbRenderChecklistTab` (`L543-L899`), `rbRenderControlTab` (`L900-L1168`), `rbRenderArchTab`/`rbRenderBomBatchHtml`..`renderRoomBrainWorkspace` (`L1169-L1490`), `refreshRoomBrainIfOpen`/`rbSetPhaseFilter`..`_rbStartWebSpeechFallback` (`L1491-L1717`), `rbToggleVoiceMic`/`rbSaveConfig`..`rbToggleMemoryPanel` (`L1718-L1938`), `rbLoadChatAndMemories`/`rbClearChatHistory`..`rbDeleteCustomBomItem` (`L1939-L2243`) |
| `scripts/build-worker.mjs` | ~51 | `stripEsmModuleSyntax` |
| `scripts/bump-cache.mjs` | ~64 | Module (64 lines) |
| `tests/auth_crypto.test.mjs` | ~99 | `createAuthSandbox` (`L12`) |
| `tests/bedlight_logs.test.mjs` | ~393 | `createBedlightLogsSandbox` (`L13-L393`) |
| `tests/cross_repo_contract.test.mjs` | ~85 | Module (85 lines) |
| `tests/lux_curve.test.mjs` | ~211 | `createLuxToolsSandbox` (`L11`) |
| `tests/proteus_solver.test.mjs` | ~90 | `createProteusSandbox` (`L12`) |
| `tests/room_brain.test.mjs` | ~279 | `createRoomBrainSandbox` (`L10`) |
| `tests/worker_routes.test.mjs` | ~86 | Module (86 lines) |

> **Graphify (AST)**: 1214 nodes · 3014 edges · 40 communities | Top hubs: `renderRoomBrainWorkspace()` (38), `renderProjectsWorkspace()` (35), `rbGetState()` (32), `blRenderLuxCurveSvg()` (30), `phGetProjectState()` (25)
<!-- AUTO-TOC:END -->
