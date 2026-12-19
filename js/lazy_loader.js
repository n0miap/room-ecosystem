// =========================================================================
// MODULE: LAZY WORKSPACE BUNDLE LOADER & ENTRY-POINT STUBS
// Nạp theo nhu cầu các workspace nặng (Bedlight, Projects Hub/Proteus, 74xx, Batch, Knowledge DB)
// =========================================================================

(function () {
  window.EE_ASSET_VER = '61';

  const BUNDLES = {
    bedlight: [
      'js/bedlight.js',
      'js/bedlight_weather.js',
      'js/bedlight_logs.js',
      'js/bedlight_tools.js'
    ],
    projects_hub: [
      'js/project_blueprints.js',
      'js/projects_sim.js',
      'js/projects_proteus.js',
      'js/projects_proteus_lib.js',
      'js/projects_proteus_sim.js',
      'js/projects_proteus_ui.js',
      'js/projects_proteus_docs.js',
      'js/projects_hub.js'
    ],
    achievement74: [
      'js/achievement74.js'
    ],
    batch_scan: [
      'js/batch_scan.js'
    ],
    knowledge_db: [
      'js/knowledge_db.js'
    ],
    room_brain: [
      'js/room_brain.js'
    ]
  };

  window.EE_LAZY_BUNDLES = BUNDLES;

  const _loadedScripts = new Set();
  const _scriptPromises = new Map();
  const _bundlePromises = new Map();

  function loadScriptOnce(src) {
    if (_loadedScripts.has(src)) return Promise.resolve();
    if (_scriptPromises.has(src)) return _scriptPromises.get(src);

    const ver = window.EE_ASSET_VER || '40';
    const url = src + (src.includes('?') ? '&' : '?') + 'v=' + encodeURIComponent(ver);
    const p = new Promise((resolve, reject) => {
      const el = document.createElement('script');
      el.src = url;
      el.async = false;
      el.onload = () => {
        _loadedScripts.add(src);
        resolve();
      };
      el.onerror = () => {
        _scriptPromises.delete(src);
        reject(new Error('Failed to load script bundle: ' + src));
      };
      document.body.appendChild(el);
    });
    _scriptPromises.set(src, p);
    return p;
  }

  window.eeLazyLoad = function eeLazyLoad(bundleName) {
    const files = BUNDLES[bundleName];
    if (!files) return Promise.reject(new Error('Unknown bundle: ' + bundleName));
    if (_bundlePromises.has(bundleName)) return _bundlePromises.get(bundleName);

    const chain = (async () => {
      for (const file of files) {
        await loadScriptOnce(file);
      }
    })();

    chain.catch(() => {
      _bundlePromises.delete(bundleName);
    });
    _bundlePromises.set(bundleName, chain);
    return chain;
  };

  window.eeIsBundleLoaded = function (bundleName) {
    const files = BUNDLES[bundleName];
    return Array.isArray(files) && files.every((f) => _loadedScripts.has(f));
  };

  function defineLazyEntry(bundleName, fnName) {
    if (typeof window[fnName] === 'function' && !window[fnName].__isLazyStub) return;
    const stub = async function (...args) {
      await window.eeLazyLoad(bundleName);
      const impl = window[fnName];
      if (typeof impl === 'function' && impl !== stub && !impl.__isLazyStub) {
        return impl.apply(this, args);
      }
      return undefined;
    };
    stub.__isLazyStub = true;
    window[fnName] = stub;
  }

  // Custom stub cho switchWorkspaceApp: nạp đúng bundle theo tab đích
  if (typeof window.switchWorkspaceApp !== 'function' || window.switchWorkspaceApp.__isLazyStub) {
    const switchStub = async function (targetApp) {
      if (targetApp === 'projects' || targetApp === 'proteus') {
        await Promise.all([window.eeLazyLoad('projects_hub'), window.eeLazyLoad('bedlight')]);
      } else if (targetApp === 'room_brain') {
        await Promise.all([window.eeLazyLoad('room_brain'), window.eeLazyLoad('bedlight')]);
      } else {
        await window.eeLazyLoad('bedlight');
      }
      const impl = window.switchWorkspaceApp;
      if (typeof impl === 'function' && impl !== switchStub && !impl.__isLazyStub) {
        return impl.call(this, targetApp);
      }
      return undefined;
    };
    switchStub.__isLazyStub = true;
    window.switchWorkspaceApp = switchStub;
  }

  // Bedlight & Owner controls
  [
    'loadBedlightHostSetting',
    'testBedlightGatewayConnection',
    'saveBedlightHostSetting',
    'startOwnerBedlightOnUnlock',
    'blRefreshStatus',
    'onBedlightTunnelUpdated'
  ].forEach((fn) => defineLazyEntry('bedlight', fn));

  // Projects Hub & Mini-Proteus
  [
    'refreshProjectsHubIfOpen',
    'phSelectProject',
    'phSelectSubTab',
    'phProteusSyncLibraryCacheFromWorkspace',
    'phProteusRefreshUserLibraryMount'
  ].forEach((fn) => defineLazyEntry('projects_hub', fn));

  // IC 74xx Achievements & Sub-categories / Replacement Lookup
  [
    'open74AchievementModal',
    'close74AchievementModal',
    'set74AchievementStatusFilter',
    'set74AchievementSubCatFilter',
    'set74AchievementSearch',
    'filterPartsBy74Code',
    'update74AchievementHeaderBadge',
    'renderLogicSubCategoryBar',
    'handleCategoryChange',
    'setLogicSubCategory',
    'setAnalogSubCategory',
    'openReplaceModal',
    'closeReplaceModal',
    'openAnalogGuideModal',
    'closeAnalogGuideModal',
    'quickAdd74ToInventory'
  ].forEach((fn) => defineLazyEntry('achievement74', fn));

  // Batch Enrich & 4-Shop Scraper / Buy Modal
  [
    'openBatchEnrichModal',
    'closeBatchEnrichModal',
    'toggleBatchEnrich',
    'openBuyModal',
    'closeBuyModal',
    'openBuyModalForExternal',
    'selectShopAsPrimaryBuyUrl',
    'refreshBuyModalOnline',
    'refreshPrimaryBuyUrlPrice',
    'previewCurrentFormBuyShops',
    'onPartBuyUrlInput',
    'fetchPriceFromBuyUrlInput'
  ].forEach((fn) => defineLazyEntry('batch_scan', fn));

  // Knowledge Dictionary DB
  [
    'openKnowledgeModal',
    'closeKnowledgeModal',
    'updateKnowledgeDbUI',
    'setKnowledgeSourceFilter',
    'setKnowledgeCategoryFilter',
    'setKnowledgeSearch',
    'clearKnowledgeSearch',
    'loadMoreKnowledge',
    'saveKnowledgeForm',
    'cancelEditKnowledgeItem',
    'editKnowledgeItem',
    'deleteKnowledgeItem',
    'quickAddPartFromKnowledge',
    'fetchAiForKnowledgeForm',
    'importKnowledgeCache'
  ].forEach((fn) => defineLazyEntry('knowledge_db', fn));

  // Room Brain & Anna Waifu Workspace
  [
    'renderRoomBrainWorkspace',
    'refreshRoomBrainIfOpen',
    'rbUpdateHeaderBadge',
    'rbResetSessionCache'
  ].forEach((fn) => defineLazyEntry('room_brain', fn));

  window.addEventListener('DOMContentLoaded', () => {
    try {
      const savedApp = sessionStorage.getItem('ee_active_workspace_app');
      if (savedApp === 'projects' || savedApp === 'proteus') {
        Promise.all([window.eeLazyLoad('projects_hub'), window.eeLazyLoad('bedlight')]).catch(() => {});
      } else if (savedApp === 'room_brain') {
        Promise.all([window.eeLazyLoad('room_brain'), window.eeLazyLoad('bedlight')]).catch(() => {});
      } else if (savedApp === 'bedlight') {
        window.eeLazyLoad('bedlight').catch(() => {});
      }
      const idle = window.requestIdleCallback || ((cb) => setTimeout(cb, 1200));
      idle(() => {
        window.eeLazyLoad('achievement74').then(() => {
          if (typeof update74AchievementHeaderBadge === 'function' && !update74AchievementHeaderBadge.__isLazyStub) {
            update74AchievementHeaderBadge();
          }
        }).catch(() => {});
        if (typeof isOwnerAccount === 'function' && isOwnerAccount()) {
          window.eeLazyLoad('room_brain').then(() => {
            if (typeof rbUpdateHeaderBadge === 'function' && !rbUpdateHeaderBadge.__isLazyStub) {
              rbUpdateHeaderBadge();
            }
          }).catch(() => {});
        }
      });
    } catch (e) {}
  });
})();
