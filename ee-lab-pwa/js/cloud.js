// =========================================================================
// MODULE: CLOUD SYNC & BACKUP (ĐỒNG BỘ CLOUD FIREBASE & SAO LƯU DỮ LIỆU)
// =========================================================================

    // ================= LƯU TRỮ & ĐỒNG BỘ CLOUD (MÃ HÓA RIÊNG TƯ TỪNG NGƯỜI) =================
    let _eeCloudSaveInFlight = false;
    let _eeCloudSavePending = false;

    async function saveData() {
      const persistedParts = Array.isArray(parts)
        ? parts.filter((x) => x && !String(x.id || '').startsWith('__ext_') && x.id !== '__temp_form__')
        : [];
      localStorage.setItem('ee_inventory_parts', JSON.stringify(persistedParts));
      localStorage.setItem('ee_inventory_boxes', JSON.stringify(boxes));
      localStorage.setItem('ee_inventory_categories', JSON.stringify(categories));
      localStorage.setItem('ee_inventory_projects', JSON.stringify(projects));
      if (typeof projectWorkspaceState !== 'undefined') {
        try { localStorage.setItem('ee_project_workspace_state', JSON.stringify(projectWorkspaceState || {})); } catch (_) {}
      }

      if (typeof isAuthenticated === 'function' && isAuthenticated()) {
        if (_eeCloudSaveInFlight) {
          _eeCloudSavePending = true;
          return;
        }
        _eeCloudSaveInFlight = true;
        try {
          do {
            _eeCloudSavePending = false;
            updateSyncBadge('syncing');
            const sess = window.eeAuthSession;
            const updatedAtIso = new Date().toISOString();
            const plainVault = {
              version: 3,
              updatedAt: updatedAtIso,
              boxes,
              parts: persistedParts,
              categories,
              projects,
              projectWorkspaceState: (typeof projectWorkspaceState !== 'undefined' && projectWorkspaceState) ? projectWorkspaceState : {},
              secrets: typeof collectUserSecretsForVault === 'function' ? collectUserSecretsForVault() : {},
            };
            const encryptedEnv = await encryptVaultJson(
              plainVault,
              _hexToBytes(sess.encKeyHex),
              _hexToBytes(sess.macKeyHex),
              sess.saltB64
            );
            try {
              localStorage.setItem(`ee_vault_cache_${sess.userId}`, JSON.stringify(encryptedEnv));
              localStorage.setItem('ee_vault_updated_at', updatedAtIso);
            } catch (_) {}

            const vaultUrl = getCurrentVaultUrl();
            const res = await fetch(vaultUrl, {
              method: 'PUT',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify(encryptedEnv),
            });
            updateSyncBadge(res.ok ? 'synced' : 'error');
            if (res.ok && typeof scheduleSdAutoBackup === 'function') {
              scheduleSdAutoBackup('save');
            }
            if (typeof rbScheduleAutoInventorySync === 'function' && !rbScheduleAutoInventorySync.__isLazyStub) {
              rbScheduleAutoInventorySync();
            }
          } while (_eeCloudSavePending);
        } catch (e) {
          updateSyncBadge('error');
        } finally {
          _eeCloudSaveInFlight = false;
        }
        return;
      }

      if (cloudUrl) {
        updateSyncBadge('locked');
        return;
      }
      if (typeof rbScheduleAutoInventorySync === 'function' && !rbScheduleAutoInventorySync.__isLazyStub) {
        rbScheduleAutoInventorySync();
      }
    }

    async function _syncSharedWorkerUrlFromCloud() {
      const rootBase = typeof getFirebaseRootBase === 'function'
        ? getFirebaseRootBase()
        : 'https://nomiap-fe6e5-default-rtdb.asia-southeast1.firebasedatabase.app/ee_lab_v2';
      let workerCandidate = '';
      try {
        const wRes = await fetch(`${rootBase}/workerUrl.json`, { cache: 'no-store' });
        const w = wRes.ok ? await wRes.json() : null;
        const okWorker = w && typeof w === 'string' &&
          (typeof isTrustedWorkerUrl === 'function' ? isTrustedWorkerUrl(w) : false);
        if (okWorker) {
          workerCandidate = w.trim().replace(/\/$/, '');
        }
      } catch (_) {}

      if (workerCandidate && pinoutServerUrl !== workerCandidate) {
        pinoutServerUrl = workerCandidate;
        localStorage.setItem('ee_pinout_server_url', pinoutServerUrl);
        const sInput = document.getElementById('pinoutServerUrlInput');
        if (sInput) sInput.value = pinoutServerUrl;
      }
    }

    async function pullFromCloud(silent = false) {
      if (!cloudUrl) return;
      try {
        updateSyncBadge('syncing');
        await _syncSharedWorkerUrlFromCloud();

        if (typeof isAuthenticated === 'function' && isAuthenticated()) {
          const vaultUrl = getCurrentVaultUrl();
          const res = await fetch(vaultUrl, { cache: 'no-store' });
          if (!res.ok) throw new Error(`Firebase HTTP ${res.status}`);
          const env = await res.json();
          if (env && env.ct) {
            const sess = window.eeAuthSession;
            const data = await decryptVaultJson(
              env,
              _hexToBytes(sess.encKeyHex),
              _hexToBytes(sess.macKeyHex)
            );
            try { localStorage.setItem(`ee_vault_cache_${sess.userId}`, JSON.stringify(env)); } catch (_) {}

            if (Array.isArray(data.parts)) {
              const cloudMs = Date.parse(data.updatedAt || env.updatedAt || '') || 0;
              const localMs = Date.parse(localStorage.getItem('ee_vault_updated_at') || '') || 0;
              const localClearlyNewer = localMs > 0 && cloudMs > 0 && localMs > cloudMs + 5000;
              if (silent && parts.length > 5 && data.parts.length < parts.length && (cloudMs === 0 || localClearlyNewer)) {
                console.warn(`[Vault Sync] Kho trên máy (${parts.length}) mới hơn Cloud (${data.parts.length}). Tự động đồng bộ lên Cloud.`);
                await saveData();
                updateSyncBadge('synced');
                return;
              }
              if (!silent && parts.length > data.parts.length) {
                const confirmed = confirm(`⚠️ CẢNH BÁO: Kho trên thiết bị này đang có ${parts.length} linh kiện, nhưng trên Cloud chỉ có ${data.parts.length} linh kiện.\n\nBạn có chắc chắn muốn TẢI TỪ CLOUD VỀ và ghi đè máy không?`);
                if (!confirmed) {
                  updateSyncBadge('synced');
                  return;
                }
              }

              try {
                localStorage.setItem('ee_inventory_auto_backup', JSON.stringify({
                  savedAt: new Date().toISOString(),
                  boxes, parts, categories, projects,
                  projectWorkspaceState: (typeof projectWorkspaceState !== 'undefined' && projectWorkspaceState) ? projectWorkspaceState : {},
                }));
              } catch (e) {}

              if (typeof applyDecodedVaultToMemory === 'function') {
                applyDecodedVaultToMemory(data);
              } else {
                parts = data.parts;
                if (Array.isArray(data.boxes)) boxes = data.boxes;
                if (Array.isArray(data.categories)) categories = data.categories;
                if (Array.isArray(data.projects)) projects = data.projects;
                if (data.projectWorkspaceState && typeof data.projectWorkspaceState === 'object') {
                  projectWorkspaceState = data.projectWorkspaceState;
                  try { localStorage.setItem('ee_project_workspace_state', JSON.stringify(projectWorkspaceState)); } catch (_) {}
                }
              }

              activePreviewBoxId = boxes[0]?.id || null;
              renderCategories();
              populateCategorySelect();
              populateProjectDatalist();
              renderProjectQuickChips();
              renderParts();
              if (typeof refreshProjectsHubIfOpen === 'function') refreshProjectsHubIfOpen();
              if (typeof phProteusSyncLibraryCacheFromWorkspace === 'function' && !phProteusSyncLibraryCacheFromWorkspace.__isLazyStub) phProteusSyncLibraryCacheFromWorkspace();
              if (typeof phProteusRefreshUserLibraryMount === 'function' && !phProteusRefreshUserLibraryMount.__isLazyStub) phProteusRefreshUserLibraryMount();
            }
            updateSyncBadge('synced');
            if (typeof scheduleSdAutoBackup === 'function') scheduleSdAutoBackup('pull');
            if (typeof rbScheduleAutoInventorySync === 'function' && !rbScheduleAutoInventorySync.__isLazyStub) {
              rbScheduleAutoInventorySync();
            }
            if (!silent) {
              closeSettingsModal();
              alert(`Đã tải và giải mã thành công ${parts.length} linh kiện & ${boxes.length} hộp của riêng bạn!`);
            }
            return;
          } else if (env === null && (parts.length > 0 || boxes.length > 0)) {
            await saveData();
            updateSyncBadge('synced');
            return;
          }
        }

        updateSyncBadge('locked');
      } catch (e) {
        updateSyncBadge('error');
        if (!silent) alert('Không kết nối được hoặc không giải mã được kho từ Cloud!');
      }
    }

    function restoreAutoBackup() {
      const bkpStr = localStorage.getItem('ee_inventory_auto_backup');
      if (!bkpStr) return alert('Chưa có bản lưu dự phòng nào trên máy này.');
      try {
        const bkp = JSON.parse(bkpStr);
        if (bkp && Array.isArray(bkp.parts)) {
          if (!confirm(`Bạn có muốn khôi phục lại bản lưu lúc ${new Date(bkp.savedAt || '').toLocaleString('vi-VN')} với ${bkp.parts.length} linh kiện không?`)) return;
          parts = bkp.parts;
          if (Array.isArray(bkp.boxes)) boxes = bkp.boxes;
          if (Array.isArray(bkp.categories)) categories = bkp.categories;
          if (Array.isArray(bkp.projects)) projects = bkp.projects;
          if (bkp.projectWorkspaceState && typeof bkp.projectWorkspaceState === 'object') {
            projectWorkspaceState = bkp.projectWorkspaceState;
            try { localStorage.setItem('ee_project_workspace_state', JSON.stringify(projectWorkspaceState)); } catch (_) {}
          }
          window._eeAuthJustSynced = true;
          init();
          if (typeof phProteusSyncLibraryCacheFromWorkspace === 'function' && !phProteusSyncLibraryCacheFromWorkspace.__isLazyStub) phProteusSyncLibraryCacheFromWorkspace();
          if (typeof phProteusRefreshUserLibraryMount === 'function' && !phProteusRefreshUserLibraryMount.__isLazyStub) phProteusRefreshUserLibraryMount();
          saveData();
          closeSettingsModal();
          alert(`Đã khôi phục thành công ${parts.length} linh kiện!`);
        }
      } catch (e) {
        alert('Lỗi đọc bản lưu dự phòng!');
      }
    }

    function updateSyncBadge(state) {
      const el = document.getElementById('syncStatus');
      if (!el) return;
      const authed = typeof isAuthenticated === 'function' && isAuthenticated();
      if (!cloudUrl) {
        el.innerHTML = `<span class="w-2 h-2 rounded-full bg-amber-400 inline-block"></span> Lưu trên máy (Local)`;
      } else if (!authed || state === 'locked') {
        el.innerHTML = `<span class="w-2 h-2 rounded-full bg-amber-400 inline-block"></span> Chờ đăng nhập mở khóa kho`;
      } else if (state === 'syncing') {
        el.innerHTML = `<span class="w-2 h-2 rounded-full bg-sky-400 animate-ping inline-block"></span> Đang mã hóa &amp; đồng bộ...`;
      } else if (state === 'error') {
        el.innerHTML = `<span class="w-2 h-2 rounded-full bg-rose-500 inline-block"></span> Lỗi kết nối Cloud`;
      } else {
        el.innerHTML = `<span class="w-2 h-2 rounded-full bg-emerald-400 inline-block"></span> 🔒 Kho riêng đã mã hóa AES-256`;
      }
    }

    function switchSettingsTab(tab = 'cloud') {
      const tabs = ['cloud', 'server', 'backup', 'ai'];
      tabs.forEach(t => {
        const btn = document.getElementById('settingsTabBtn_' + t);
        const pane = document.getElementById('settingsTabPane_' + t);
        if (!btn || !pane) return;
        if (t === tab) {
          btn.className = 'px-3 py-2 text-xs font-semibold rounded-t-lg transition border-b-2 border-emerald-500 text-emerald-400 bg-slate-900 flex items-center gap-1.5 shrink-0';
          pane.classList.remove('hidden');
        } else {
          btn.className = 'px-3 py-2 text-xs font-semibold rounded-t-lg transition border-b-2 border-transparent text-slate-400 hover:text-slate-200 flex items-center gap-1.5 shrink-0';
          pane.classList.add('hidden');
        }
      });
      if (tab === 'ai') {
        if (typeof updateAiSettingsUI === 'function') updateAiSettingsUI();
      } else if (tab === 'backup') {
        if (typeof updateSdBackupSettingsUI === 'function') updateSdBackupSettingsUI();
        if (typeof loadSdBackupList === 'function') loadSdBackupList();
      }
      if (typeof lucide !== 'undefined') lucide.createIcons();
    }

    function openSettingsModal(tab = 'cloud') {
      document.getElementById('cloudUrlInput').value = cloudUrl;
      const serverUrl = typeof pinoutServerUrl !== 'undefined' ? pinoutServerUrl : (localStorage.getItem('ee_pinout_server_url') || '');
      const sInput = document.getElementById('pinoutServerUrlInput');
      if (sInput) sInput.value = serverUrl;
      
      const badge = document.getElementById('currentServerTypeBadge');
      if (badge) {
        if (!serverUrl) {
          badge.textContent = 'Chưa thiết lập';
          badge.className = 'text-[10px] text-slate-400 bg-slate-800 px-1.5 py-0.5 rounded font-mono';
        } else if (serverUrl.includes('localhost') || serverUrl.includes('127.0.0.1')) {
          badge.textContent = 'Laptop (Local)';
          badge.className = 'text-[10px] text-emerald-300 bg-emerald-500/20 px-1.5 py-0.5 rounded font-mono';
        } else if (serverUrl.includes('workers.dev')) {
          badge.textContent = 'Cloudflare Worker 24/7';
          badge.className = 'text-[10px] text-emerald-300 bg-emerald-500/20 px-1.5 py-0.5 rounded font-mono';
        } else if (serverUrl.includes('trycloudflare.com')) {
          badge.textContent = 'Cloudflare HTTPS';
          badge.className = 'text-[10px] text-amber-300 bg-amber-500/20 px-1.5 py-0.5 rounded font-mono';
        } else if (serverUrl.includes('ngrok')) {
          badge.textContent = 'Ngrok Static Domain';
          badge.className = 'text-[10px] text-sky-300 bg-sky-500/20 px-1.5 py-0.5 rounded font-mono';
        } else {
          badge.textContent = 'Custom URL';
          badge.className = 'text-[10px] text-purple-300 bg-purple-500/20 px-1.5 py-0.5 rounded font-mono';
        }
      }

      if (typeof updateAiSettingsUI === 'function') {
        updateAiSettingsUI();
      }
      if (typeof loadBedlightHostSetting === 'function') {
        loadBedlightHostSetting();
      }

      switchSettingsTab(tab);
      document.getElementById('settingsModal').classList.remove('hidden');
      if (typeof lucide !== 'undefined') lucide.createIcons();
    }

    function closeSettingsModal() {
      document.getElementById('settingsModal').classList.add('hidden');
    }

    async function saveCloudConfig() {
      let url = document.getElementById('cloudUrlInput').value.trim();
      if (url && !url.endsWith('.json')) {
        url = url.replace(/\/$/, '') + '/ee_lab_v2.json';
      }
      cloudUrl = url;
      localStorage.setItem('ee_inventory_cloud_url', cloudUrl);
      if (cloudUrl) {
        if (typeof isAuthenticated === 'function' && isAuthenticated()) {
          await saveData();
          alert(`Đã lưu kết nối Cloud & đồng bộ kho mã hóa riêng (${parts.length} linh kiện, ${boxes.length} hộp)!`);
        } else {
          updateSyncBadge('locked');
        }
      } else {
        updateSyncBadge();
      }
      closeSettingsModal();
    }

    function copyCloudUrl() {
      let url = document.getElementById('cloudUrlInput').value.trim() || cloudUrl;
      if (!url) return alert('Chưa có đường link Cloud nào để copy!');
      if (!url.endsWith('.json')) {
        url = url.replace(/\/$/, '') + '/ee_lab_v2.json';
      }
      navigator.clipboard.writeText(url).then(() => {
        alert('Đã sao chép link Cloud:\n' + url + '\n\nHãy gửi link này qua điện thoại (Zalo/Tin nhắn) để dán vào cài đặt trên điện thoại nhé!');
      }).catch(() => {
        prompt('Hãy copy link Cloud dưới đây để gửi qua điện thoại:', url);
      });
    }

    function exportJSON() {
      const payload = {
        version: 2,
        exportedAt: new Date().toISOString(),
        boxes, parts, categories, projects,
        projectWorkspaceState: (typeof projectWorkspaceState !== 'undefined' && projectWorkspaceState) ? projectWorkspaceState : {},
      };
      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `ee-lab-v2-backup-${new Date().toISOString().slice(0,10)}.json`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    }

    async function tryDecryptSdCloudBackupObj(imported) {
      if (!imported || imported.backupType !== 'sd_cloud_encrypted' || !imported.vault || !imported.vault.ct) {
        return null;
      }
      const env = imported.vault;
      if (typeof isAuthenticated === 'function' && isAuthenticated()) {
        try {
          const sess = window.eeAuthSession;
          return await decryptVaultJson(env, _hexToBytes(sess.encKeyHex), _hexToBytes(sess.macKeyHex));
        } catch (_) {}
      }
      const saltB64 = env.salt || imported.account?.salt;
      if (!saltB64 || typeof deriveVaultKeys !== 'function') {
        throw new Error('Không có salt để giải mã bản sao lưu Cloud!');
      }
      const pass = prompt(`Nhập mật khẩu kho (${imported.ownerDisplayName || imported.ownerId || 'Chủ kho'}) để giải mã bản sao lưu SD Cloud:`);
      if (!pass) throw new Error('Đã hủy giải mã.');
      const keys = await deriveVaultKeys(pass, _base64ToBytes(saltB64));
      return await decryptVaultJson(env, keys.encKey, keys.macKey);
    }

    function importJSON(e) {
      const file = e.target.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = async (event) => {
        try {
          let imported = JSON.parse(event.target.result);
          if (imported && imported.backupType === 'sd_cloud_encrypted') {
            imported = await tryDecryptSdCloudBackupObj(imported);
          }
          if (imported && Array.isArray(imported.parts)) {
            parts = imported.parts;
            if (Array.isArray(imported.boxes)) boxes = imported.boxes;
            if (Array.isArray(imported.categories)) categories = imported.categories;
            if (Array.isArray(imported.projects)) projects = imported.projects;
            if (imported.projectWorkspaceState && typeof imported.projectWorkspaceState === 'object') {
              projectWorkspaceState = imported.projectWorkspaceState;
              try { localStorage.setItem('ee_project_workspace_state', JSON.stringify(projectWorkspaceState)); } catch (_) {}
            }
          } else if (Array.isArray(imported)) {
            parts = imported;
          } else {
            return alert('Cấu trúc file JSON không đúng!');
          }
          window._eeAuthJustSynced = true;
          init();
          if (typeof phProteusSyncLibraryCacheFromWorkspace === 'function' && !phProteusSyncLibraryCacheFromWorkspace.__isLazyStub) phProteusSyncLibraryCacheFromWorkspace();
          if (typeof phProteusRefreshUserLibraryMount === 'function' && !phProteusRefreshUserLibraryMount.__isLazyStub) phProteusRefreshUserLibraryMount();
          await saveData();
          closeSettingsModal();
          alert(`Đã khôi phục thành công ${boxes.length} sơ đồ hộp, ${categories.length} phân loại, ${projects.length} dự án và ${parts.length} mã linh kiện!`);
        } catch (err) {
          alert('Lỗi đọc / giải mã file JSON: ' + (err?.message || 'File không hợp lệ!'));
        }
      };
      reader.readAsText(file);
    }

    // ================= SAO LƯU TỰ ĐỘNG 7 KHUNG GIỜ TRÊN THẺ SD ESP32 =================
    const SD_BACKUP_SLOTS = [
      { key: 'slot_sang', label: 'Khung Sáng', range: '06:00 – 11:59', kind: 'window' },
      { key: 'slot_trua', label: 'Khung Trưa / Chiều', range: '12:00 – 17:59', kind: 'window' },
      { key: 'slot_toi', label: 'Khung Tối', range: '18:00 – 23:59', kind: 'window' },
      { key: 'slot_dem', label: 'Khung Đêm', range: '00:00 – 05:59', kind: 'window' },
      { key: 'daily_chan', label: 'Mốc Ngày chẵn', range: 'Ngày 2,4,6...', kind: 'checkpoint' },
      { key: 'daily_le', label: 'Mốc Ngày lẻ', range: 'Ngày 1,3,5...', kind: 'checkpoint' },
      { key: 'weekly', label: 'Mốc Hàng tuần', range: 'Chủ nhật / 7 ngày', kind: 'checkpoint' },
    ];

    let _sdBackupDebounceTimer = null;
    let _sdBackupInFlight = false;

    function getCurrentSdBackupSlot(d = new Date()) {
      const h = d.getHours();
      if (h >= 6 && h < 12) return 'slot_sang';
      if (h >= 12 && h < 18) return 'slot_trua';
      if (h >= 18 && h < 24) return 'slot_toi';
      return 'slot_dem';
    }

    function _getSdLocalDateKey(d = new Date()) {
      const y = d.getFullYear();
      const m = String(d.getMonth() + 1).padStart(2, '0');
      const day = String(d.getDate()).padStart(2, '0');
      return `${y}-${m}-${day}`;
    }

    function isSdAutoBackupEnabled() {
      const raw = localStorage.getItem('ee_sd_auto_backup');
      return raw === null ? true : raw === '1';
    }

    function setSdAutoBackupEnabled(on) {
      localStorage.setItem('ee_sd_auto_backup', on ? '1' : '0');
      updateSdBackupSettingsUI();
    }

    function _isLanDirectToEsp() {
      return typeof getBedlightTransportMode === 'function' && getBedlightTransportMode() === 'direct';
    }

    function _getEspLanOrigin() {
      if (_isLanDirectToEsp()) return window.location.origin;
      const host = typeof getBedlightFallbackHost === 'function' ? getBedlightFallbackHost() : 'esp32-s3-bedlight.local';
      return `http://${host}`;
    }

    function _formatBackupTimeShort(isoStr) {
      if (!isoStr) return '';
      try {
        const d = new Date(isoStr);
        if (isNaN(d.getTime())) return String(isoStr).slice(0, 16);
        const pad = n => String(n).padStart(2, '0');
        return `${pad(d.getDate())}/${pad(d.getMonth() + 1)} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
      } catch (_) {
        return String(isoStr).slice(0, 16);
      }
    }

    function _formatBytesShort(bytes) {
      const b = Number(bytes || 0);
      if (b <= 0) return '0 B';
      if (b >= 1024 * 1024) return (b / (1024 * 1024)).toFixed(2) + ' MB';
      if (b >= 1024) return Math.round(b / 1024) + ' KB';
      return b + ' B';
    }

    function updateSdBackupSettingsUI() {
      const panel = document.getElementById('sdBackupPanel');
      if (!panel) return;
      const owner = typeof isOwnerAccount === 'function' && isOwnerAccount();
      panel.classList.toggle('hidden', !owner);
      if (!owner) return;

      const cb = document.getElementById('sdAutoBackupCheckbox');
      if (cb) cb.checked = isSdAutoBackupEnabled();

      const badge = document.getElementById('sdBackupModeBadge');
      const lanLink = document.getElementById('sdBackupOpenLanLink');
      const direct = _isLanDirectToEsp();
      if (badge) {
        badge.textContent = direct ? 'LAN trực tiếp SD (2 lớp)' : 'Qua Firebase (chỉ xem / kéo Cloud)';
        badge.className = direct
          ? 'text-[10px] px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 font-semibold'
          : 'text-[10px] px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-300 border border-amber-500/30 font-semibold';
      }
      if (lanLink) {
        lanLink.href = _getEspLanOrigin();
        lanLink.classList.toggle('hidden', direct);
      }
    }

    async function backupPlaintextToSdNow(manual = false) {
      if (typeof isOwnerAccount !== 'function' || !isOwnerAccount()) return { ok: false, reason: 'NOT_OWNER' };
      if (!Array.isArray(parts) || parts.length === 0) {
        if (manual) alert('Kho hiện đang trống nên chưa tạo bản backup.');
        return { ok: false, reason: 'EMPTY' };
      }
      if (!_isLanDirectToEsp()) {
        if (manual) {
          alert(`Để đẩy bản giải mã (chống quên mật khẩu) lên thẻ SD, hãy mở trực tiếp giao diện trên ESP32 qua Wi-Fi nhà:\n${_getEspLanOrigin()}\n\n(Bản Cloud mã hóa vẫn được ESP32 tự kéo 24/7 mỗi khung giờ).`);
        }
        return { ok: false, reason: 'NOT_LAN' };
      }
      if (_sdBackupInFlight) return { ok: false, reason: 'BUSY' };

      _sdBackupInFlight = true;
      const msgEl = document.getElementById('sdBackupStatusMsg');
      if (msgEl && manual) msgEl.textContent = 'Đang ghi bản giải mã vào thẻ SD...';

      try {
        const now = new Date();
        const slot = getCurrentSdBackupSlot(now);
        const payload = {
          version: 2,
          backupType: 'sd_plain',
          slot,
          savedAt: now.toISOString(),
          owner: window.eeAuthSession?.displayName || '',
          partsCount: parts.length,
          boxesCount: boxes.length,
          boxes,
          parts,
          categories,
          projects,
          projectWorkspaceState: (typeof projectWorkspaceState !== 'undefined' && projectWorkspaceState) ? projectWorkspaceState : {},
        };
        const jsonStr = JSON.stringify(payload, null, 2);
        const blob = new Blob([jsonStr], { type: 'application/json' });
        const fd = new FormData();
        fd.append('file', blob, `${slot}.json`);

        const url = `${window.location.origin}/api/backup/upload?slot=${encodeURIComponent(slot)}&parts=${parts.length}&boxes=${boxes.length}`;
        const hdrs = typeof getDeviceAuthHeaders === 'function' ? getDeviceAuthHeaders() : {};
        const res = await fetch(url, { method: 'POST', headers: hdrs, body: fd });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const listData = await res.json();

        const stamp = `${_getSdLocalDateKey(now)}_${slot}`;
        try {
          localStorage.setItem('ee_sd_last_plain_stamp', stamp);
          localStorage.setItem('ee_sd_last_plain_ts', String(Date.now()));
        } catch (_) {}

        renderSdBackupList(listData);
        if (msgEl) msgEl.textContent = `✓ Đã lưu bản giải mã vào /backups/plain/${slot}.json (${parts.length} LK)`;
        return { ok: true, slot };
      } catch (e) {
        if (msgEl) msgEl.textContent = `⚠ Không ghi được lên SD: ${e.message || e}`;
        if (manual) alert(`Không ghi được bản backup lên thẻ SD: ${e.message || e}`);
        return { ok: false, error: e };
      } finally {
        _sdBackupInFlight = false;
      }
    }

    async function maybeAutoBackupToSd(reason = 'auto') {
      if (typeof isOwnerAccount !== 'function' || !isOwnerAccount()) return;
      if (!isSdAutoBackupEnabled() || !_isLanDirectToEsp()) return;
      if (!Array.isArray(parts) || parts.length === 0) return;

      const now = new Date();
      const stamp = `${_getSdLocalDateKey(now)}_${getCurrentSdBackupSlot(now)}`;
      const lastStamp = localStorage.getItem('ee_sd_last_plain_stamp') || '';
      const lastTs = Number(localStorage.getItem('ee_sd_last_plain_ts') || '0');
      const ageMs = Date.now() - lastTs;

      if (stamp !== lastStamp || (reason === 'save' && ageMs >= 5 * 60 * 1000)) {
        await backupPlaintextToSdNow(false);
      }
    }

    function scheduleSdAutoBackup(reason = 'save') {
      if (!isSdAutoBackupEnabled() || !_isLanDirectToEsp()) return;
      if (typeof isOwnerAccount !== 'function' || !isOwnerAccount()) return;
      clearTimeout(_sdBackupDebounceTimer);
      _sdBackupDebounceTimer = setTimeout(() => {
        maybeAutoBackupToSd(reason);
      }, 2500);
    }

    async function triggerEspCloudBackupNow() {
      if (typeof isOwnerAccount !== 'function' || !isOwnerAccount()) return;
      const msgEl = document.getElementById('sdBackupStatusMsg');
      if (msgEl) msgEl.textContent = 'Đang lệnh ESP32 kéo bản Cloud Vault mới nhất vào thẻ SD...';
      try {
        if (_isLanDirectToEsp()) {
          const hdrs = typeof getDeviceAuthHeaders === 'function' ? getDeviceAuthHeaders() : {};
          const r = await fetch(`${window.location.origin}/api/backup/run-cloud`, { method: 'POST', headers: hdrs });
          if (!r.ok) throw new Error(`HTTP ${r.status}`);
        } else {
          const fbBase = typeof blGetFirebaseBase === 'function'
            ? blGetFirebaseBase()
            : 'https://nomiap-fe6e5-default-rtdb.asia-southeast1.firebasedatabase.app/ee_lab_v2/bedlight';
          const cmd = { op: 'backup_cloud', id: 'bkp_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6), ts: Date.now() };
          const r = await fetch(`${fbBase}/cmds.json`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(cmd),
          });
          if (!r.ok) throw new Error(`HTTP ${r.status}`);
        }
        setTimeout(() => loadSdBackupList(), 4000);
        setTimeout(() => loadSdBackupList(), 14000);
        setTimeout(() => loadSdBackupList(), 28000);
        setTimeout(() => loadSdBackupList(), 40000);
      } catch (e) {
        if (msgEl) msgEl.textContent = `⚠ Lỗi gửi lệnh backup Cloud: ${e.message || e}`;
      }
    }

    async function loadSdBackupList() {
      const table = document.getElementById('sdBackupSlotTable');
      const msgEl = document.getElementById('sdBackupStatusMsg');
      if (!table) return;
      updateSdBackupSettingsUI();
      try {
        let data = null;
        if (_isLanDirectToEsp()) {
          const r = await fetch(`${window.location.origin}/api/backup/list`, { cache: 'no-store' });
          if (r.ok) data = await r.json();
        } else {
          const fbBase = typeof blGetFirebaseBase === 'function'
            ? blGetFirebaseBase()
            : 'https://nomiap-fe6e5-default-rtdb.asia-southeast1.firebasedatabase.app/ee_lab_v2/bedlight';
          const r = await fetch(`${fbBase}/backups.json`, { cache: 'no-store' });
          if (r.ok) data = await r.json();
        }
        if (data && typeof data === 'object') {
          renderSdBackupList(data);
        } else {
          table.innerHTML = '<div class="text-[11px] text-slate-500 py-2 text-center">ESP32 chưa đồng bộ danh sách backup lên Firebase (hoặc chưa chạy firmware mới).</div>';
        }
      } catch (e) {
        if (msgEl) msgEl.textContent = 'Không tải được trạng thái thẻ SD.';
      }
    }

    function renderSdBackupList(data) {
      const table = document.getElementById('sdBackupSlotTable');
      const msgEl = document.getElementById('sdBackupStatusMsg');
      if (!table || !data) return;

      const direct = _isLanDirectToEsp();
      const lanBase = _getEspLanOrigin();
      const curSlot = data.currentSlot || getCurrentSdBackupSlot();
      const plainMap = data.plain || {};
      const cloudMap = data.cloud || {};

      if (msgEl) {
        const sdInfo = data.sdMounted ? `SD: OK (${data.sdUsedMb || 0}/${data.sdTotalMb || 0} MB)` : 'SD: Chưa gắn';
        const cStat = data.cloudInProgress ? 'Đang tải Cloud...' : (data.lastCloudStatus || 'Sẵn sàng');
        msgEl.textContent = `${sdInfo} • Khung hiện tại: ${curSlot} • Cloud → SD: ${cStat}`;
      }

      const esc = typeof escapeHtml === 'function' ? escapeHtml : (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
      const safeLanBase = (typeof safeHttpUrl === 'function' ? safeHttpUrl(lanBase) : (String(lanBase || '').startsWith('http') ? String(lanBase) : '')) || '';

      const renderCell = (entry, type, slotKey) => {
        if (!entry || !entry.exists) {
          return '<span class="text-[10px] text-slate-600">Chưa có</span>';
        }
        const timeTxt = esc(_formatBackupTimeShort(entry.savedAt) || 'Đã lưu');
        const sizeTxt = esc(_formatBytesShort(entry.size));
        const partsTxt = entry.partsCount ? ` • ${Number(entry.partsCount) || 0} LK` : '';
        const encSlot = encodeURIComponent(slotKey);
        const tok = typeof getDeviceApiToken === 'function' ? getDeviceApiToken() : '';
        const tokQ = tok ? `&token=${encodeURIComponent(tok)}` : '';
        const dlUrl = safeLanBase ? `${safeLanBase}/api/backup/download?type=${encodeURIComponent(type)}&slot=${encSlot}${tokQ}` : '#';
        const fnSlot = esc(slotKey);
        const actions = direct && safeLanBase
          ? `<div class="flex items-center gap-1.5 mt-1">
               <a href="${esc(dlUrl)}" download class="px-1.5 py-0.5 rounded bg-slate-700 hover:bg-slate-600 text-[10px] text-slate-100">Tải</a>
               ${type === 'plain'
                 ? `<button type="button" onclick="restoreSdPlainBackup('${fnSlot}')" class="px-1.5 py-0.5 rounded bg-emerald-600/80 hover:bg-emerald-500 text-[10px] text-white">Khôi phục</button>`
                 : `<button type="button" onclick="restoreSdCloudBackup('${fnSlot}')" class="px-1.5 py-0.5 rounded bg-sky-600/80 hover:bg-sky-500 text-[10px] text-white">Giải mã &amp; Khôi phục</button>`}
             </div>`
          : '';
        return `<div class="leading-tight">
                  <div class="text-[11px] font-medium ${type === 'plain' ? 'text-emerald-300' : 'text-sky-300'}">${timeTxt}</div>
                  <div class="text-[10px] text-slate-400">${sizeTxt}${partsTxt}</div>
                  ${actions}
                </div>`;
      };

      let html = `<div class="divide-y divide-slate-800 border border-slate-800 rounded-xl overflow-hidden bg-slate-950/60">`;
      html += `<div class="grid grid-cols-12 gap-2 px-2.5 py-1.5 bg-slate-900/90 text-[10px] font-bold text-slate-400 uppercase">
        <div class="col-span-4">Khung giờ</div>
        <div class="col-span-4">Giải mã (Quên pass)</div>
        <div class="col-span-4">Cloud 24/7 (ESP32)</div>
      </div>`;

      SD_BACKUP_SLOTS.forEach((s) => {
        const isCur = s.key === curSlot;
        html += `<div class="grid grid-cols-12 gap-2 px-2.5 py-2 items-center ${isCur ? 'bg-emerald-950/20' : ''}">
          <div class="col-span-4">
            <div class="text-[11px] font-semibold ${isCur ? 'text-amber-300' : 'text-slate-200'} flex items-center gap-1 flex-wrap">
              <span>${s.label}</span>
              ${isCur ? '<span class="text-[9px] px-1 py-0.2 rounded bg-amber-500/20 text-amber-300 border border-amber-500/30">Hiện tại</span>' : ''}
            </div>
            <div class="text-[10px] text-slate-500">${s.range}</div>
          </div>
          <div class="col-span-4">${renderCell(plainMap[s.key], 'plain', s.key)}</div>
          <div class="col-span-4">${renderCell(cloudMap[s.key], 'cloud', s.key)}</div>
        </div>`;
      });

      html += `</div>`;
      table.innerHTML = html;
    }

    async function restoreSdPlainBackup(slot) {
      if (!_isLanDirectToEsp()) return;
      try {
        const hdrs = typeof getDeviceAuthHeaders === 'function' ? getDeviceAuthHeaders() : {};
        const res = await fetch(`${window.location.origin}/api/backup/download?type=plain&slot=${encodeURIComponent(slot)}`, { cache: 'no-store', headers: hdrs });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const imported = await res.json();
        if (!imported || !Array.isArray(imported.parts)) {
          return alert('File backup trên thẻ SD không hợp lệ!');
        }
        const when = _formatBackupTimeShort(imported.savedAt) || slot;
        if (!confirm(`Khôi phục kho từ bản SD [${slot}] lúc ${when}?\n• ${imported.parts.length} mã linh kiện\n• ${(imported.boxes || []).length} hộp`)) return;
        parts = imported.parts;
        if (Array.isArray(imported.boxes)) boxes = imported.boxes;
        if (Array.isArray(imported.categories)) categories = imported.categories;
        if (Array.isArray(imported.projects)) projects = imported.projects;
        if (imported.projectWorkspaceState && typeof imported.projectWorkspaceState === 'object') {
          projectWorkspaceState = imported.projectWorkspaceState;
          try { localStorage.setItem('ee_project_workspace_state', JSON.stringify(projectWorkspaceState)); } catch (_) {}
        }
        window._eeAuthJustSynced = true;
        init();
        if (typeof phProteusSyncLibraryCacheFromWorkspace === 'function' && !phProteusSyncLibraryCacheFromWorkspace.__isLazyStub) phProteusSyncLibraryCacheFromWorkspace();
        if (typeof phProteusRefreshUserLibraryMount === 'function' && !phProteusRefreshUserLibraryMount.__isLazyStub) phProteusRefreshUserLibraryMount();
        await saveData();
        closeSettingsModal();
        alert(`✓ Đã khôi phục ${parts.length} linh kiện từ bản sao lưu SD (${slot})!`);
      } catch (e) {
        alert(`Lỗi khôi phục từ SD: ${e.message || e}`);
      }
    }

    async function restoreSdCloudBackup(slot) {
      if (!_isLanDirectToEsp()) return;
      try {
        const hdrs = typeof getDeviceAuthHeaders === 'function' ? getDeviceAuthHeaders() : {};
        const res = await fetch(`${window.location.origin}/api/backup/download?type=cloud&slot=${encodeURIComponent(slot)}`, { cache: 'no-store', headers: hdrs });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const rawObj = await res.json();
        const dec = await tryDecryptSdCloudBackupObj(rawObj);
        if (!dec || !Array.isArray(dec.parts)) {
          return alert('Bản backup Cloud trên thẻ SD không hợp lệ!');
        }
        const when = _formatBackupTimeShort(rawObj.savedAt) || slot;
        if (!confirm(`Giải mã & khôi phục kho từ bản SD Cloud [${slot}] lúc ${when}?\n• ${dec.parts.length} mã linh kiện\n• ${(dec.boxes || []).length} hộp`)) return;
        parts = dec.parts;
        if (Array.isArray(dec.boxes)) boxes = dec.boxes;
        if (Array.isArray(dec.categories)) categories = dec.categories;
        if (Array.isArray(dec.projects)) projects = dec.projects;
        if (dec.projectWorkspaceState && typeof dec.projectWorkspaceState === 'object') {
          projectWorkspaceState = dec.projectWorkspaceState;
          try { localStorage.setItem('ee_project_workspace_state', JSON.stringify(projectWorkspaceState)); } catch (_) {}
        }
        window._eeAuthJustSynced = true;
        init();
        if (typeof phProteusSyncLibraryCacheFromWorkspace === 'function' && !phProteusSyncLibraryCacheFromWorkspace.__isLazyStub) phProteusSyncLibraryCacheFromWorkspace();
        if (typeof phProteusRefreshUserLibraryMount === 'function' && !phProteusRefreshUserLibraryMount.__isLazyStub) phProteusRefreshUserLibraryMount();
        await saveData();
        closeSettingsModal();
        alert(`✓ Đã giải mã & khôi phục ${parts.length} linh kiện từ bản SD Cloud (${slot})!`);
      } catch (e) {
        alert(`Lỗi giải mã bản SD Cloud: ${e.message || e}`);
      }
    }

    async function initAuthGateSdRecovery() {
      const box = document.getElementById('authSdRecoveryLanArea');
      if (!box) return;
      const esc = typeof escapeHtml === 'function' ? escapeHtml : (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
      if (!_isLanDirectToEsp()) {
        const lanOrigin = esc(_getEspLanOrigin());
        box.innerHTML = `<span class="text-slate-400">Đang ở HTTPS. Để tải bản giải mã dự phòng qua Wi-Fi nhà, hãy mở <a href="${lanOrigin}" class="text-amber-300 underline font-mono">${lanOrigin}</a> (hoặc rút thẻ microSD lấy thư mục <code>/backups/plain/</code>).</span>`;
        return;
      }
      try {
        const r = await fetch(`${window.location.origin}/api/backup/list`, { cache: 'no-store' });
        if (!r.ok) return;
        const d = await r.json();
        const plain = d.plain || {};
        const entries = Object.entries(plain)
          .filter(([, v]) => v && v.exists)
          .sort((a, b) => (b[1].epoch || 0) - (a[1].epoch || 0));
        if (entries.length === 0) {
          box.innerHTML = `<span class="text-slate-400">Chưa có bản giải mã nào trong <code>/backups/plain/</code> trên thẻ SD.</span>`;
          return;
        }
        const [bestSlot, bestInfo] = entries[0];
        const tok = typeof getDeviceApiToken === 'function' ? getDeviceApiToken() : '';
        const tokQ = tok ? `&token=${encodeURIComponent(tok)}` : '';
        const dlUrl = `${window.location.origin}/api/backup/download?type=plain&slot=${encodeURIComponent(bestSlot)}${tokQ}`;
        box.innerHTML = `
          <div class="flex items-center justify-between gap-2 flex-wrap">
            <span class="text-emerald-300">Mới nhất: <b>${esc(bestSlot)}</b> (${esc(_formatBackupTimeShort(bestInfo.savedAt))} • ${Number(bestInfo.partsCount) || '?'} LK)</span>
            <a href="${esc(dlUrl)}" download class="px-2.5 py-1 rounded-lg bg-amber-600 hover:bg-amber-500 text-white font-semibold text-[11px]">Tải .JSON cứu hộ</a>
          </div>`;
      } catch (_) {}
    }

    if (typeof window !== 'undefined') {
      setInterval(() => { maybeAutoBackupToSd('interval'); }, 15 * 60 * 1000);
      window.addEventListener('DOMContentLoaded', () => {
        setTimeout(() => { initAuthGateSdRecovery(); }, 800);
      });
    }

