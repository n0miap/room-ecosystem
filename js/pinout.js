// =========================================================================
// MODULE: PINOUT & COMPONENT INTELLIGENCE (SƠ ĐỒ CHÂN & CÀO ẢNH SERVER)
// =========================================================================

    function handlePartNameInput() {
      const nameInput = document.getElementById('partName');
      const descInput = document.getElementById('partDesc');
      const pinoutInput = document.getElementById('partPinout');
      const badge = document.getElementById('descAutoBadge');
      const rawName = nameInput.value.trim();
      if (!rawName) {
        if (badge) badge.classList.add('hidden');
        return;
      }
      const local = lookupComponentKnowledge(rawName);
      if (local) {
        if (!descInput.value || descInput.value === lastAutoFilledDesc) {
          descInput.value = local.desc;
          lastAutoFilledDesc = local.desc;
        }
        const pkgInput = document.getElementById('partPackage');
        if (pkgInput && !pkgInput.value && local.pkg) {
          pkgInput.value = local.pkg;
        }
        if (local.cat) {
          const catSelect = document.getElementById('partCategory');
          if (catSelect) {
            const matched = findCategoryMatch(local.cat);
            if (matched) catSelect.value = matched;
          }
        }
        handleCategoryChange();
        const currentCatVal = document.getElementById('partCategory')?.value;
        if (isLogicCategory(currentCatVal)) {
          const autoSub = (local && local.subCat) || determineLogicSubcategory(rawName, descInput.value);
          const subSelect = document.getElementById('partSubCategory');
          if (subSelect && autoSub) subSelect.value = autoSub;
        } else if (isAnalogCategory(currentCatVal)) {
          const autoSub = (local && local.subCat) || determineAnalogSubcategory(rawName, descInput.value);
          const subSelect = document.getElementById('partSubCategory');
          if (subSelect && autoSub) subSelect.value = autoSub;
        }
        let pinoutAdded = false;
        if (local.pinout && pinoutInput && !pinoutInput.value.trim()) {
          selectPinoutThumb(local.pinout);
          pinoutAdded = true;
        }
        if (badge) {
          badge.innerHTML = `<i data-lucide="check-circle" class="w-3.5 h-3.5 text-emerald-400"></i> <span>Tự nhận diện: ${escapeHtml(local.desc)}${pinoutAdded ? ' • Đã gắn ảnh Pinout ✓' : ''}</span>`;
          badge.classList.remove('hidden');
          lucide.createIcons();
        }
      } else {
        if (badge) {
          badge.innerHTML = `<i data-lucide="info" class="w-3.5 h-3.5 text-cyan-400"></i> <span>Chưa có trong DB. <button type="button" data-name="${escapeHtml(rawName)}" onclick="openKnowledgeModal(this.dataset.name)" class="text-cyan-300 underline font-semibold hover:text-white">+ Tự thêm mô tả</button> <span class="text-slate-500">hoặc</span> <button type="button" onclick="askAiForDesc(true)" class="text-emerald-300 underline font-semibold hover:text-white">Dùng AI</button></span>`;
          badge.classList.remove('hidden');
          if (window.lucide) lucide.createIcons();
        }
      }
    }

    function handlePartNameBlur() {
      const descInput = document.getElementById('partDesc');
      const pinoutInput = document.getElementById('partPinout');
      const datasheetInput = document.getElementById('partDatasheet');
      if (!descInput.value.trim()) {
        autoSuggestDesc(false);
      } else {
        if (!pinoutInput.value.trim()) autoFetchPinout(true);
        if (datasheetInput && !datasheetInput.value.trim()) autoFetchDatasheet(true);
      }
    }

        function normalize74Candidates(rawName) {
      if (!rawName) return [];
      let clean = String(rawName).trim().toUpperCase();
      clean = clean.replace(/\(.*?\)|\[.*?\]/g, '');
      clean = clean.replace(/\b(DIP|SOP|SOIC|TSSOP|QFP|PDIP|CDIP)[\s\-_0-9]*\b/gi, '');
      clean = clean.replace(/[\s\-_]/g, '');
      const stripped = clean.replace(/^(SN|MC|HD|DM|TC|HCF|HEF|MM|TI|GD|KS|UT|CD)/i, '');

      const candidates = [];
      const m = stripped.match(/^(?:74|54)([A-Z]{0,4})?(\d{1,2}[A-Z]{1,2}\d{2,4}|\d{2,4})([A-Z]*)$/i);
      if (m) {
        const numPart = m[2];
        candidates.push(`74${numPart}`);
        candidates.push(numPart);
        if (numPart.length === 1) {
          candidates.push(`740${numPart}`);
        } else if (numPart.length >= 3 && numPart.startsWith('0')) {
          candidates.push(`74${numPart.replace(/^0+/, '')}`);
        }
      }

      candidates.push(stripped);
      if (!stripped.startsWith('74')) {
        candidates.push(`74${stripped}`);
        if (stripped.length === 1) candidates.push(`740${stripped}`);
      }

      return Array.from(new Set(candidates.filter(Boolean)));
    }

    async function autoSuggestDesc(manualClick = false) {
      const nameInput = document.getElementById('partName');
      const descInput = document.getElementById('partDesc');
      const pinoutInput = document.getElementById('partPinout');
      const badge = document.getElementById('descAutoBadge');
      const rawName = nameInput.value.trim();
      if (!rawName) {
        if (manualClick) alert('Hãy nhập Tên / Mã linh kiện trước đã bạn ơi!');
        return;
      }

      const local = lookupComponentKnowledge(rawName);
      if (local) {
        if (!descInput.value || manualClick) descInput.value = local.desc;
        const pkgInput = document.getElementById('partPackage');
        if (pkgInput && (!pkgInput.value || manualClick)) pkgInput.value = local.pkg || '';
        if (local.cat) {
          const catSelect = document.getElementById('partCategory');
          if (catSelect) {
            const matched = findCategoryMatch(local.cat);
            if (matched) catSelect.value = matched;
          }
        }
        handleCategoryChange();
        const currentCatVal = document.getElementById('partCategory')?.value;
        if (isLogicCategory(currentCatVal)) {
          const autoSub = (local && local.subCat) || determineLogicSubcategory(rawName, descInput.value);
          const subSelect = document.getElementById('partSubCategory');
          if (subSelect && autoSub) subSelect.value = autoSub;
        } else if (isAnalogCategory(currentCatVal)) {
          const autoSub = (local && local.subCat) || determineAnalogSubcategory(rawName, descInput.value);
          const subSelect = document.getElementById('partSubCategory');
          if (subSelect && autoSub) subSelect.value = autoSub;
        }
        let pinoutAdded = false;
        if (local.pinout && pinoutInput && !pinoutInput.value.trim()) {
          selectPinoutThumb(local.pinout);
          pinoutAdded = true;
        } else if (pinoutInput && !pinoutInput.value.trim()) {
          autoFetchPinout(true);
        }
        if (badge) {
          badge.innerHTML = `<i data-lucide="check-circle" class="w-3.5 h-3.5 text-emerald-400"></i> <span>Tự điền: ${escapeHtml(local.desc)}${pinoutAdded ? ' • Đã gắn ảnh Pinout ✓' : ''}</span>`;
          badge.classList.remove('hidden');
          lucide.createIcons();
        }
        return;
      }

      // TẦNG 2: LUNA 6.0 / CHATGPT AI OVERVIEW (Kèm bộ nhớ cache 0 token)
      if (typeof askAiForDesc === 'function') {
        await askAiForDesc(manualClick);
      } else {
        if (badge) {
          badge.innerHTML = `<i data-lucide="info" class="w-3.5 h-3.5 text-amber-400"></i> <span>Chưa tìm thấy mô tả trong database. <button type="button" data-name="${escapeHtml(rawName)}" onclick="openKnowledgeModal(this.dataset.name)" class="text-cyan-300 underline font-semibold hover:text-white">+ Tự thêm mô tả</button></span>`;
          badge.classList.remove('hidden');
          if (window.lucide) lucide.createIcons();
        }
      }
    }

    // TOGGLE FAVORITE / GHIM LINH KIỆN


    // ================= MODAL PINOUT & DATASHEET =================
    function openPinoutModal(id) {
      const p = parts.find(x => x.id === id);
      if (!p) return;
      document.getElementById('pinoutTitle').innerText = p.name;
      document.getElementById('pinoutSub').innerText = `${p.package || 'N/A'} • ${p.location}`;
      document.getElementById('pinoutNotes').innerText = p.notes || 'Chưa có ghi chú kỹ thuật cho linh kiện này.';

      const imgContainer = document.getElementById('pinoutImgContainer');
      const noImg = document.getElementById('pinoutNoImg');
      const img = document.getElementById('pinoutImg');
      const fallback = document.getElementById('pinoutImgFallback');
      if (fallback) fallback.classList.add('hidden');
      if (img) { img.classList.remove('hidden'); delete img.dataset.retried; }

      const safePinout = safeHttpUrl(p.pinout ? p.pinout.trim().replace(/ /g, '%20') : '');
      if (safePinout) {
        img.src = safePinout;
        imgContainer.classList.remove('hidden');
        noImg.classList.add('hidden');
        const directLink = document.getElementById('pinoutDirectLink');
        if (directLink) directLink.href = safePinout;
        const editBtn = document.getElementById('pinoutEditBtn');
        if (editBtn) editBtn.onclick = () => { closePinoutModal(); openPartModal(p.id); };
      } else {
        img.src = '';
        imgContainer.classList.add('hidden');
        noImg.classList.remove('hidden');
        document.getElementById('googlePinoutLink').href = `https://www.google.com/search?tbm=isch&q=${encodeURIComponent(p.name + ' pinout')}`;
      }

      const safeDs = safeHttpUrl(p.datasheet);
      const safeId = escapeHtml(p.id);
      const actions = document.getElementById('pinoutActionLinks');
      actions.innerHTML = `
        ${safeDs
          ? `<a href="${escapeHtml(safeDs)}" target="_blank" rel="noopener noreferrer" class="flex-1 bg-sky-600/20 hover:bg-sky-600/30 border border-sky-500/40 text-sky-300 py-2 rounded-xl text-xs font-medium flex items-center justify-center gap-1.5"><i data-lucide="file-text" class="w-4 h-4"></i> Mở Datasheet PDF</a>`
          : `<button type="button" id="btnPinoutModalAutoDs" onclick="autoFetchDatasheetForPart('${safeId}')" class="flex-1 bg-sky-600/20 hover:bg-sky-600/30 border border-sky-500/40 text-sky-300 py-2 rounded-xl text-xs font-medium flex items-center justify-center gap-1.5 transition"><i data-lucide="sparkles" class="w-4 h-4"></i> Auto tìm Datasheet PDF</button>`}
        <button type="button" id="btnPinoutModalRefetchImg" onclick="refetchPinoutImgForPart('${safeId}')" class="px-3 bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/35 text-amber-300 py-2 rounded-xl text-xs font-medium flex items-center justify-center gap-1.5 transition" title="Cào lại ảnh Pinout chuẩn từ server">
          <i data-lucide="refresh-cw" class="w-3.5 h-3.5"></i> Quét lại ảnh
        </button>
        <a href="https://www.google.com/search?q=${encodeURIComponent(p.name + ' datasheet pdf')}" target="_blank" rel="noopener noreferrer" class="px-3 bg-slate-800 hover:bg-slate-700 text-slate-300 py-2 rounded-xl text-xs font-medium flex items-center justify-center gap-1.5"><i data-lucide="search" class="w-4 h-4"></i> Google PDF</a>
      `;

      document.getElementById('pinoutModal').classList.remove('hidden');
      lucide.createIcons();
    }

    async function handlePinoutImgError(img) {
      if (img.dataset.retried) {
        img.classList.add('hidden');
        const fallback = document.getElementById('pinoutImgFallback');
        if (fallback) fallback.classList.remove('hidden');
        if (typeof lucide !== 'undefined') lucide.createIcons();
        return;
      }
      img.dataset.retried = "true";

      const titleEl = document.getElementById('pinoutTitle');
      const partName = titleEl ? titleEl.innerText.trim() : '';
      if (partName && pinoutServerUrl) {
        try {
          const res = await fetch(`${pinoutServerUrl}/api/pinout?name=${encodeURIComponent(partName)}`);
          if (res.ok) {
            const items = await res.json();
            if (Array.isArray(items) && items.length > 0) {
              const newUrl = safeHttpUrl(items[0].link);
              if (newUrl) {
                img.src = newUrl;
                const curPart = parts.find(x => x.name.toLowerCase() === partName.toLowerCase());
                if (curPart) {
                  curPart.pinout = newUrl;
                  saveData();
                }
                const directLink = document.getElementById('pinoutDirectLink');
                if (directLink) directLink.href = newUrl;
                return;
              }
            }
          }
        } catch (e) {
          console.log('Self-heal error:', e);
        }
      }

      img.classList.add('hidden');
      const fallback = document.getElementById('pinoutImgFallback');
      if (fallback) fallback.classList.remove('hidden');
      if (typeof lucide !== 'undefined') lucide.createIcons();
    }

    function closePinoutModal() {
      document.getElementById('pinoutModal').classList.add('hidden');
    }



    // ================= SERVER CÀO ẢNH PINOUT (LOCAL / PI 5) =================
    let defaultServerUrl = 'http://localhost:5000';
    if (window.location.protocol.startsWith('http') && window.location.port === '5000') {
      defaultServerUrl = window.location.origin;
    }
    let pinoutServerUrl = localStorage.getItem('ee_pinout_server_url') || defaultServerUrl;

    async function refreshTunnelUrlFromFirebase() {
      if (!cloudUrl) return null;
      try {
        const res = await fetch(cloudUrl, { cache: 'no-store' });
        const data = await res.json();
        const rawCand = (data && typeof data.workerUrl === 'string' && data.workerUrl.startsWith('https://'))
          ? data.workerUrl.trim().replace(/\/$/, '')
          : ((data && typeof data.tunnelUrl === 'string' && data.tunnelUrl.startsWith('https://')) ? data.tunnelUrl.trim().replace(/\/$/, '') : '');
        const cand = (rawCand && (typeof isTrustedWorkerUrl !== 'function' || isTrustedWorkerUrl(rawCand))) ? rawCand : '';
        if (cand && (!pinoutServerUrl || !pinoutServerUrl.includes('workers.dev') || cand.includes('workers.dev'))) {
          if (cand !== pinoutServerUrl) {
            console.log('[Auto-Sync] Cap nhat Scraper URL tu Cloud: ' + cand);
            pinoutServerUrl = cand;
            localStorage.setItem('ee_pinout_server_url', pinoutServerUrl);
            const sInput = document.getElementById('pinoutServerUrlInput');
            if (sInput) sInput.value = pinoutServerUrl;
            return cand;
          }
        }
      } catch(e) {}
      return null;
    }

    async function savePinoutServerConfig() {
      let url = document.getElementById('pinoutServerUrlInput').value.trim();
      if (!url) url = 'http://localhost:5000';
      url = url.replace(/\/$/, '');
      pinoutServerUrl = url;
      localStorage.setItem('ee_pinout_server_url', pinoutServerUrl);
      if (url.startsWith('https://')) {
        try { localStorage.setItem('ee_trusted_worker_origin', new URL(url).origin); } catch (_) {}
        if (typeof saveData === 'function' && typeof isAuthenticated === 'function' && isAuthenticated()) {
          saveData();
        }
      }

      if (url.startsWith('https://')) {
        if (cloudUrl) {
          const patchPayload = url.includes('workers.dev')
            ? { workerUrl: url, workerUpdatedAt: new Date().toISOString() }
            : { tunnelUrl: url, tunnelUpdatedAt: new Date().toISOString() };
          try {
            await fetch(cloudUrl, {
              method: 'PATCH',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify(patchPayload)
            });
          } catch(e) {}
        }
        if (window.location.port === '5000') {
          try {
            await fetch('http://localhost:5000/api/tunnel/config', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ fixedUrl: url })
            });
          } catch(e) {}
        }
      }

      testPinoutServerConnection();
    }

    function updateServerTypeBadge(serverUrl) {
      const badge = document.getElementById('currentServerTypeBadge');
      if (!badge) return;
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
      } else {
        badge.textContent = 'Custom URL';
        badge.className = 'text-[10px] text-purple-300 bg-purple-500/20 px-1.5 py-0.5 rounded font-mono';
      }
    }

    async function testPinoutServerConnection() {
      const typed = (document.getElementById('pinoutServerUrlInput')?.value || '').trim().replace(/\/$/, '');
      const testUrl = typed || pinoutServerUrl;
      updateServerTypeBadge(testUrl);
      const statusEl = document.getElementById('pinoutServerStatus');
      statusEl.textContent = 'Đang kiểm tra kết nối tới ' + testUrl + '...';
      statusEl.className = 'text-[11px] text-center mt-1.5 text-sky-400 font-medium';
      try {
        const res = await fetch(testUrl + '/health', { method: 'GET' });
        if (res.ok) {
          pinoutServerUrl = testUrl;
          localStorage.setItem('ee_pinout_server_url', testUrl);
          statusEl.textContent = '✓ Kết nối thành công! Server đang hoạt động tốt.';
          statusEl.className = 'text-[11px] text-center mt-1.5 text-emerald-400 font-medium';
        } else {
          statusEl.textContent = '⚠ Server phản hồi mã lỗi: ' + res.status;
          statusEl.className = 'text-[11px] text-center mt-1.5 text-amber-400 font-medium';
        }
      } catch (err) {
        const refUrl = await refreshTunnelUrlFromFirebase();
        if (refUrl && (!typed || typed === refUrl)) {
          try {
            const res2 = await fetch(refUrl + '/health', { method: 'GET' });
            if (res2.ok) {
              statusEl.textContent = '✓ Đã tự động kết nối qua Cloud: ' + refUrl;
              statusEl.className = 'text-[11px] text-center mt-1.5 text-emerald-400 font-medium';
              return;
            }
          } catch(e2) {}
        }
        statusEl.textContent = '✕ Chưa kết nối được. Kiểm tra lại URL hoặc CORS trên Worker/Server!';
        statusEl.className = 'text-[11px] text-center mt-1.5 text-rose-400 font-medium';
      }
    }

    function doesPinoutTitleMatchPart(title = '', url = '', partName = '') {
      const clean = String(partName || '').trim().toLowerCase();
      if (!clean) return false;
      const compact = clean.replace(/[^a-z0-9]/g, '');
      const noPrefix = compact.replace(/^(sn|mc|hd|dm|tc|hcf|hef|mm|cd)(?=74|40|45)/, '');
      const hay = `${title} ${url}`.toLowerCase();
      const hayCompact = hay.replace(/[^a-z0-9]/g, '');
      return hay.includes(clean) || (compact && hayCompact.includes(compact)) || (noPrefix.length >= 4 && hayCompact.includes(noPrefix));
    }

    function _mergeFetchSignal(extSignal, timeoutMs) {
      const tSig = AbortSignal.timeout(timeoutMs);
      if (extSignal && typeof AbortSignal.any === 'function') {
        return AbortSignal.any([extSignal, tSig]);
      }
      return extSignal || tSig;
    }

    async function fetchPinoutImageForPart(name, pkg = '', signal = null) {
      if (!name) return null;
      const local = lookupComponentKnowledge(name);
      if (local && local.pinout) return local.pinout;

      const baseServer = String(pinoutServerUrl || '').trim().replace(/\/+$/, '');
      if (baseServer) {
        try {
          const res = await fetch(`${baseServer}/api/pinout?name=${encodeURIComponent(name)}&pkg=${encodeURIComponent(pkg)}`, { signal: _mergeFetchSignal(signal, 10000) });
          if (res.ok) {
            const data = await res.json();
            if (Array.isArray(data) && data.length > 0 && data[0].link) {
              return data[0].link;
            }
          }
        } catch(e) {
          const refUrl = await refreshTunnelUrlFromFirebase();
          if (refUrl) {
            try {
              const res2 = await fetch(`${refUrl.replace(/\/+$/, '')}/api/pinout?name=${encodeURIComponent(name)}&pkg=${encodeURIComponent(pkg)}`, { signal: AbortSignal.timeout(10000) });
              if (res2.ok) {
                const data2 = await res2.json();
                if (Array.isArray(data2) && data2.length > 0 && data2[0].link) return data2[0].link;
              }
            } catch(e2) {}
          }
        }
      }

      try {
        const wikiUrl = `https://commons.wikimedia.org/w/api.php?action=query&generator=search&gsrsearch=${encodeURIComponent(name + ' pinout')}&gsrnamespace=6&gsrlimit=6&prop=imageinfo&iiprop=url|thumburl&iiurlwidth=500&format=json&origin=*`;
        const res = await fetch(wikiUrl, { signal: AbortSignal.timeout(4000) });
        const data = await res.json();
        if (data && data.query && data.query.pages) {
          for (const pageId in data.query.pages) {
            const p = data.query.pages[pageId];
            const info = p.imageinfo && p.imageinfo[0];
            if (info && info.url && doesPinoutTitleMatchPart(p.title || '', info.url, name)) {
              return info.thumburl || info.url;
            }
          }
        }
      } catch(e) {}

      return null;
    }

    async function refetchPinoutImgForPart(partId) {
      const p = parts.find(x => x.id === partId);
      if (!p) return;
      const btn = document.getElementById('btnPinoutModalRefetchImg');
      if (btn) {
        btn.disabled = true;
        btn.innerHTML = '<i data-lucide="loader-2" class="w-3.5 h-3.5 animate-spin"></i> Đang quét...';
        if (window.lucide) lucide.createIcons();
      }
      try {
        const baseServer = String(pinoutServerUrl || '').trim().replace(/\/+$/, '');
        let newUrl = null;
        if (baseServer) {
          const res = await fetch(`${baseServer}/api/pinout?name=${encodeURIComponent(p.name)}&pkg=${encodeURIComponent(p.package || '')}`, { signal: AbortSignal.timeout(10000) });
          if (res.ok) {
            const items = await res.json();
            if (Array.isArray(items) && items.length > 0 && items[0].link) newUrl = items[0].link;
          }
        }
        if (!newUrl) newUrl = await fetchPinoutImageForPart(p.name, p.package || '');
        if (newUrl) {
          p.pinout = newUrl;
          saveData();
          openPinoutModal(p.id);
        } else {
          alert(`Chưa tìm thấy ảnh Pinout khớp cho "${p.name}". Bạn có thể vào Sửa linh kiện và dán ảnh Ctrl + V trực tiếp nhé!`);
        }
      } catch (e) {
        alert('Lỗi kết nối Server / Cloudflare Worker khi quét lại ảnh.');
      } finally {
        if (btn) {
          btn.disabled = false;
          btn.innerHTML = '<i data-lucide="refresh-cw" class="w-3.5 h-3.5"></i> Quét lại ảnh';
          if (window.lucide) lucide.createIcons();
        }
      }
    }

    async function fetchDatasheetForPart(name, pkg = '', signal = null) {
      if (!name) return { ok: false, best: null, items: [] };
      const local = lookupComponentKnowledge(name);
      if (local && local.datasheet) {
        const item = { url: local.datasheet, title: `${name} Datasheet (Từ điển IC)`, brand: '', model: name, package: local.pkg || pkg, source: 'local' };
        return { ok: true, best: item, items: [item] };
      }

      const baseServer = String(pinoutServerUrl || '').trim().replace(/\/+$/, '');
      if (baseServer) {
        try {
          const res = await fetch(`${baseServer}/api/datasheet?name=${encodeURIComponent(name)}&pkg=${encodeURIComponent(pkg)}`, { signal: _mergeFetchSignal(signal, 10000) });
          if (res.ok) {
            const data = await res.json();
            if (data && Array.isArray(data.items) && data.items.length > 0) {
              return { ok: true, best: data.best || data.items[0], items: data.items };
            }
          }
        } catch (e) {}
      }

      try {
        if (!window.__wiki74Cache) {
          const cRes = await fetch('wiki_7400_cache.json', { signal: AbortSignal.timeout(2500) });
          if (cRes.ok) window.__wiki74Cache = await cRes.json();
        }
        if (window.__wiki74Cache) {
          const cands = normalize74Candidates(name);
          for (const cand of cands) {
            if (window.__wiki74Cache[cand] && window.__wiki74Cache[cand].datasheet) {
              const it = { url: window.__wiki74Cache[cand].datasheet, title: `${name} Datasheet (Wikipedia 7400)`, brand: '', model: name, package: pkg, source: 'wiki_7400' };
              return { ok: true, best: it, items: [it] };
            }
          }
        }
      } catch (e) {}

      return { ok: false, best: null, items: [] };
    }

    function selectDatasheetLink(url) {
      const dsInput = document.getElementById('partDatasheet');
      if (dsInput) dsInput.value = url ? url.trim() : '';
      const box = document.getElementById('datasheetAutoResults');
      if (box) box.classList.add('hidden');
    }

    async function autoFetchDatasheet(silent = false) {
      const name = document.getElementById('partName')?.value?.trim() || '';
      const pkg = document.getElementById('partPackage')?.value?.trim() || '';
      const dsInput = document.getElementById('partDatasheet');
      if (silent && dsInput && dsInput.value.trim()) return;
      if (!name) {
        if (!silent) {
          alert('Nhập mã linh kiện trước đã bạn ơi!');
          document.getElementById('partName')?.focus();
        }
        return;
      }

      const btn = document.getElementById('btnAutoDatasheet');
      const box = document.getElementById('datasheetAutoResults');
      const list = document.getElementById('datasheetAutoList');
      const statusEl = document.getElementById('datasheetResultStatus');

      if (!silent && btn && box && list && statusEl) {
        btn.disabled = true;
        btn.innerHTML = '<i data-lucide="loader-2" class="w-3 h-3 animate-spin"></i> Đang tìm PDF...';
        box.classList.remove('hidden');
        statusEl.textContent = '';
        list.innerHTML = '<p class="text-[11px] text-slate-400 text-center py-2 flex items-center justify-center gap-1.5"><i data-lucide="loader-2" class="w-3.5 h-3.5 animate-spin text-sky-400"></i> Đang cào Datasheet PDF chính hãng (TI, Espressif, LCSC)...</p>';
        if (window.lucide) lucide.createIcons();
      }

      const ds = await fetchDatasheetForPart(name, pkg);

      if (ds.ok && ds.best) {
        if (dsInput && (!dsInput.value.trim() || silent)) {
          dsInput.value = ds.best.url;
        }
        if (!silent && statusEl && list) {
          statusEl.innerHTML = `<span class="text-emerald-400 font-medium">✓ Tìm thấy ${ds.items.length} Datasheet PDF chính hãng:</span>`;
          list.innerHTML = ds.items.map((it) => {
            const safeUrl = safeHttpUrl(it.url);
            return `
            <div class="flex items-center justify-between gap-2 bg-slate-900/90 border border-slate-700/80 rounded-lg px-2 py-1.5 text-[11px]">
              <div class="min-w-0 flex-1">
                <p class="text-slate-200 font-medium truncate" title="${escapeHtml(it.title || '')}">${escapeHtml(it.title || it.url)}</p>
                <p class="text-[10px] text-sky-400 font-mono truncate">${escapeHtml(it.source || '')}</p>
              </div>
              <div class="flex items-center gap-1.5 shrink-0">
                ${safeUrl ? `<a href="${escapeHtml(safeUrl)}" target="_blank" rel="noopener noreferrer" class="px-2 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-sky-300 border border-slate-600 text-[10px]">Mở PDF</a>` : ''}
                ${safeUrl ? `<button type="button" data-url="${escapeHtml(safeUrl)}" onclick="selectDatasheetLink(this.dataset.url)" class="px-2 py-0.5 rounded bg-emerald-600 hover:bg-emerald-500 text-white font-semibold text-[10px]">Chọn</button>` : ''}
              </div>
            </div>
          `;
          }).join('');
        }
      } else if (!silent && statusEl && list) {
        statusEl.innerHTML = `<span class="text-amber-400">Không tìm thấy PDF tự động cho "${escapeHtml(name)}".</span>`;
        list.innerHTML = `<p class="text-[11px] text-slate-400">Hãy bấm nút <button type="button" onclick="searchGoogle('datasheet')" class="text-sky-400 underline">Tìm PDF</button> trên Google hoặc kiểm tra URL Server/Cloudflare Worker.</p>`;
      }

      if (!silent && btn) {
        btn.disabled = false;
        btn.innerHTML = '<i data-lucide="sparkles" class="w-3 h-3"></i> Auto tìm PDF';
        if (window.lucide) lucide.createIcons();
      }
    }

    async function autoFetchDatasheetForPart(partId) {
      const p = parts.find(x => x.id === partId);
      if (!p) return;
      const btn = document.getElementById('btnPinoutModalAutoDs');
      if (btn) {
        btn.disabled = true;
        btn.innerHTML = '<i data-lucide="loader-2" class="w-4 h-4 animate-spin"></i> Đang tìm PDF...';
        if (window.lucide) lucide.createIcons();
      }
      const ds = await fetchDatasheetForPart(p.name, p.package || '');
      if (ds.ok && ds.best) {
        p.datasheet = ds.best.url;
        saveData();
        renderParts();
        openPinoutModal(p.id);
      } else {
        if (btn) {
          btn.disabled = false;
          btn.innerHTML = '<i data-lucide="sparkles" class="w-4 h-4"></i> Không thấy PDF';
          if (window.lucide) lucide.createIcons();
        }
      }
    }

    async function fetchDescForPart(name, signal = null) {
      if (!name) return null;
      const local = lookupComponentKnowledge(name);
      if (local && local.desc) return { desc: local.desc, pkg: local.pkg, cat: local.cat, datasheet: local.datasheet || '' };

      if (pinoutServerUrl) {
        try {
          const sRes = await fetch(`${pinoutServerUrl}/api/desc?name=${encodeURIComponent(name)}`, { signal: _mergeFetchSignal(signal, 2500) });
          if (sRes.ok) {
            const sData = await sRes.json();
            if (sData && sData.desc) return { desc: sData.desc, pkg: '', cat: sData.source === 'wiki_vi_7400' ? 'Logic IC' : '', datasheet: sData.datasheet || '' };
          }
        } catch(e) {}
      }

      // Fallback cache 7400
      try {
        if (!window.__wiki74Cache) {
          const cRes = await fetch('wiki_7400_cache.json', { signal: AbortSignal.timeout(2000) });
          if (cRes.ok) window.__wiki74Cache = await cRes.json();
        }
        if (window.__wiki74Cache) {
          const cands = normalize74Candidates(name);
          for (const cand of cands) {
            if (window.__wiki74Cache[cand]) {
              const it = window.__wiki74Cache[cand];
              return { desc: it.desc, pkg: '', cat: 'Logic IC', datasheet: it.datasheet || '' };
            }
          }
        }
      } catch(e) {}

      const wikiQueries = [name, `${name} integrated circuit`, name.replace(/([0-9]+)/, ' $1')];
      for (const q of wikiQueries) {
        try {
          const wRes = await fetch(`https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(q)}`, { signal: AbortSignal.timeout(3000) });
          if (wRes.ok) {
            const wData = await wRes.json();
            if (wData.extract) {
              const s = wData.extract.split('. ')[0].trim();
              if (s && s.length < 160) return { desc: s, pkg: '', cat: '' };
            }
          }
        } catch(e) {}
      }

      return null;
    }

    async function autoFetchPinout(silent = false) {
      const name = document.getElementById('partName').value.trim();
      const pkg = document.getElementById('partPackage').value.trim();
      const pinoutInput = document.getElementById('partPinout');

      if (silent && pinoutInput && pinoutInput.value.trim()) return;

      if (!name) {
        if (!silent) {
          alert('Nhập mã linh kiện trước đã bạn ơi!');
          document.getElementById('partName').focus();
        }
        return;
      }

      // 1. Kiểm tra từ điển có sẵn link pinout chuẩn nét không
      const local = lookupComponentKnowledge(name);
      if (local && local.pinout) {
        if (!pinoutInput.value.trim() || !silent) {
          selectPinoutThumb(local.pinout);
          const badge = document.getElementById('descAutoBadge');
          if (badge && !badge.classList.contains('hidden') && !badge.innerHTML.includes('Pinout')) {
            badge.innerHTML += ` <span class="text-sky-300 font-semibold">• Đã gắn ảnh Pinout ✓</span>`;
          }
        }
        return;
      }

      const btn = document.getElementById('btnAutoPinout');
      const resultsBox = document.getElementById('pinoutAutoResults');
      const thumbsList = document.getElementById('pinoutThumbsList');
      const statusEl = document.getElementById('pinoutResultStatus');

      if (!silent) {
        btn.innerHTML = '<i data-lucide="loader-2" class="w-3 h-3 animate-spin"></i> Đang tìm...';
        btn.disabled = true;
        resultsBox.classList.remove('hidden');
        thumbsList.innerHTML = '<p class="col-span-4 text-[11px] text-slate-400 text-center py-3 flex items-center justify-center gap-1.5"><i data-lucide="loader-2" class="w-3.5 h-3.5 animate-spin text-amber-400"></i> Đang cào ảnh pinout...</p>';
        statusEl.textContent = '';
        lucide.createIcons();
      }

      let items = [];
      let sourceName = '';
      try {
      // 1. Thử gọi Server / Cloudflare Worker (tăng timeout 10s để đủ quét WP + Bing + Wikimedia)
      const baseServer = String(pinoutServerUrl || '').trim().replace(/\/+$/, '');
      if (baseServer) {
        try {
          const res = await fetch(`${baseServer}/api/pinout?name=${encodeURIComponent(name)}&pkg=${encodeURIComponent(pkg)}`, { signal: AbortSignal.timeout(10000) });
          if (res.ok) {
            const data = await res.json();
            if (Array.isArray(data) && data.length > 0) {
              items = data;
              sourceName = 'Server / Cloudflare Worker';
            }
          }
        } catch (e) {
          console.log('Server pinout error, chuyển sang Wikimedia...', e);
        }
      }

      // 2. Fallback sang Wikimedia Commons (vẫn lọc khớp tên linh kiện)
      if (items.length === 0) {
        try {
          const wikiUrl = `https://commons.wikimedia.org/w/api.php?action=query&generator=search&gsrsearch=${encodeURIComponent(name + ' pinout')}&gsrnamespace=6&gsrlimit=6&prop=imageinfo&iiprop=url|thumburl&iiurlwidth=400&format=json&origin=*`;
          const res = await fetch(wikiUrl, { signal: AbortSignal.timeout(4500) });
          const data = await res.json();
          if (data && data.query && data.query.pages) {
            for (const pageId in data.query.pages) {
              const p = data.query.pages[pageId];
              const info = p.imageinfo && p.imageinfo[0];
              if (info && info.url && doesPinoutTitleMatchPart(p.title || '', info.url, name)) {
                items.push({
                  link: info.thumburl || info.url,
                  thumb: info.thumburl || info.url,
                  title: p.title
                });
              }
            }
            if (items.length > 0) sourceName = 'Wikimedia Commons';
          }
        } catch (e) {
          console.log('Wikimedia error:', e);
        }
      }

      // 3. Hiển thị ảnh
      if (items.length > 0) {
        const curName = document.getElementById('partName')?.value?.trim() || '';
        if (!pinoutInput.value.trim() && curName === name) {
          selectPinoutThumb(items[0].link);
          const badge = document.getElementById('descAutoBadge');
          if (badge && !badge.classList.contains('hidden') && !badge.innerHTML.includes('Pinout')) {
            badge.innerHTML += ` <span class="text-sky-300 font-semibold">• Đã gắn ảnh Pinout ✓</span>`;
          }
        }

        if (!silent) {
          statusEl.innerHTML = `<span class="text-emerald-400 font-medium">✓ Tìm thấy ${items.length} ảnh (${escapeHtml(sourceName)}):</span>`;
          thumbsList.innerHTML = items.map((item, idx) => {
            const safeLink = safeHttpUrl(item.link);
            const safeThumb = safeHttpUrl(item.thumb || item.link);
            if (!safeLink || !safeThumb) return '';
            return `
            <button type="button" data-link="${escapeHtml(safeLink)}" onclick="selectPinoutThumb(this.dataset.link)"
              class="relative group rounded-lg overflow-hidden border-2 border-slate-700 hover:border-amber-400 transition bg-white"
              title="${escapeHtml(item.title || 'Pinout')}">
              <img src="${escapeHtml(safeThumb)}" alt="pinout ${idx+1}"
                class="w-full h-16 object-contain"
                onerror="this.parentElement.style.display='none'">
              <div class="absolute inset-0 bg-black/50 opacity-0 group-hover:opacity-100 transition flex items-center justify-center">
                <span class="text-[10px] text-white font-bold">Chọn</span>
              </div>
            </button>
          `;
          }).join('');
        }
      } else if (!silent) {
        statusEl.innerHTML = `<span class="text-amber-400">Chưa tìm thấy ảnh tự động:</span>`;
        thumbsList.innerHTML = `<div class="col-span-4 p-3 bg-slate-800 border border-slate-700 rounded-lg text-slate-300 text-xs leading-relaxed">
          <p class="font-bold text-amber-300 mb-1 flex items-center gap-1">💡 Mẹo tìm / gắn ảnh Pinout nhanh:</p>
          1. <b>Cloudflare Worker 24/7:</b> Hãy nhớ Deploy bản <code>worker.js</code> mới nhất để tự vẽ sơ đồ chân từ EasyEDA / LCSC cho cả những IC hiếm như <code>DG411, DG412...</code><br>
          2. <b>Dán trực tiếp (Ctrl + V):</b> Bấm nút <i>"Google"</i> kế bên để xem ảnh &rarr; Chuột phải <i>"Sao chép hình ảnh"</i> &rarr; Bấm vào ô Pinout rồi ấn <b>Ctrl + V</b> là ảnh tự dán vào luôn!
        </div>`;
      }
      } finally {
        if (!silent && btn) {
          btn.innerHTML = '<i data-lucide="sparkles" class="w-3 h-3"></i> Auto tìm ảnh';
          btn.disabled = false;
          if (window.lucide) lucide.createIcons();
        }
      }
    }

    function selectPinoutThumb(imgUrl) {
      const cleanUrl = imgUrl ? imgUrl.trim().replace(/ /g, '%20') : '';
      document.getElementById('partPinout').value = cleanUrl;
      document.getElementById('pinoutAutoResults').classList.add('hidden');
      showPinoutPreview(imgUrl);
    }

    function onPinoutInputChange() {
      const val = document.getElementById('partPinout').value.trim();
      document.getElementById('pinoutAutoResults').classList.add('hidden');
      if (val) showPinoutPreview(val);
      else hidePinoutPreview();
    }

    function showPinoutPreview(url) {
      const preview = document.getElementById('pinoutMiniPreview');
      document.getElementById('pinoutMiniImg').src = url;
      document.getElementById('pinoutMiniUrl').textContent = url;
      preview.classList.remove('hidden');
    }

    function hidePinoutPreview() {
      document.getElementById('pinoutMiniPreview').classList.add('hidden');
    }

    function clearPinout() {
      document.getElementById('partPinout').value = '';
      hidePinoutPreview();
      document.getElementById('pinoutAutoResults').classList.add('hidden');
    }

    // Hỗ trợ Ctrl + V dán ảnh trực tiếp từ clipboard vào ô Pinout (tự nén <= 900px để nhẹ Vault)
    function compressPastedImageDataUrl(rawDataUrl, maxDim = 900) {
      return new Promise((resolve) => {
        const img = new Image();
        img.onload = () => {
          try {
            let w = img.naturalWidth || img.width;
            let h = img.naturalHeight || img.height;
            if (w > maxDim || h > maxDim) {
              const scale = maxDim / Math.max(w, h);
              w = Math.max(1, Math.round(w * scale));
              h = Math.max(1, Math.round(h * scale));
            }
            const canvas = document.createElement('canvas');
            canvas.width = w;
            canvas.height = h;
            const ctx = canvas.getContext('2d');
            ctx.fillStyle = '#ffffff';
            ctx.fillRect(0, 0, w, h);
            ctx.drawImage(img, 0, 0, w, h);
            let out = canvas.toDataURL('image/webp', 0.82);
            if (!out || !out.startsWith('data:image/webp')) {
              out = canvas.toDataURL('image/jpeg', 0.82);
            }
            resolve((out && out.length < rawDataUrl.length) ? out : rawDataUrl);
          } catch (_) {
            resolve(rawDataUrl);
          }
        };
        img.onerror = () => resolve(rawDataUrl);
        img.src = rawDataUrl;
      });
    }

    function setupPinoutClipboardPaste() {
      const pinoutInput = document.getElementById('partPinout');
      if (!pinoutInput) return;
      pinoutInput.addEventListener('paste', (e) => {
        const items = (e.clipboardData || window.clipboardData)?.items;
        if (!items) return;
        for (const item of items) {
          if (item.type.indexOf('image') !== -1) {
            e.preventDefault();
            const blob = item.getAsFile();
            if (!blob) continue;
            const reader = new FileReader();
            reader.onload = async (event) => {
              const compressedUrl = await compressPastedImageDataUrl(event.target.result);
              pinoutInput.value = compressedUrl;
              showPinoutPreview(compressedUrl);
              document.getElementById('pinoutAutoResults').classList.add('hidden');
            };
            reader.readAsDataURL(blob);
            break;
          }
        }
      });
    }

