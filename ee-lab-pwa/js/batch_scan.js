// =========================================================================
// MODULE: BATCH SCAN & 4 SHOPS (QUÉT KHO HÀNG LOẠT & SO GIÁ 4 SHOP)
// =========================================================================

    // ================= MODAL 7: AUTO QUÉT MÔ TẢ & PINOUT TOÀN KHO =================
    let isBatchRunning = false;
    let batchCompleted = false;
    let batchAbortController = null;
    let activeBatchRunId = 0;

    function openBatchEnrichModal() {
      batchCompleted = false;
      renderBatchModalStats();
      document.getElementById('batchProgressWrapper').classList.add('hidden');
      document.getElementById('batchSummaryNotice').textContent = '';
      const btn = document.getElementById('btnStartBatch');
      btn.innerHTML = '<i data-lucide="play" class="w-4 h-4 fill-slate-950"></i> Bắt đầu Quét Kho';
      btn.className = 'px-4 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs transition flex items-center gap-1.5 shadow-lg shadow-amber-950/30';
      document.getElementById('batchEnrichModal').classList.remove('hidden');
      lucide.createIcons();
    }

    function closeBatchEnrichModal() {
      if (isBatchRunning) {
        if (!confirm('Quá trình quét đang diễn ra. Bạn có chắc muốn dừng lại và đóng không?')) return;
        isBatchRunning = false;
        activeBatchRunId++;
        if (batchAbortController) batchAbortController.abort();
      }
      document.getElementById('batchEnrichModal').classList.add('hidden');
    }

    function renderBatchModalStats() {
      const total = parts.length;
      const missingDesc = parts.filter(p => !p.desc || !p.desc.trim()).length;
      const missingPinout = parts.filter(p => !p.pinout || !p.pinout.trim()).length;
      const missingDatasheet = parts.filter(p => !p.datasheet || !p.datasheet.trim()).length;
      const missingBuy = parts.filter(p => !isBuyShopsLiveVerified(p.buyShops) && !(p.customBuyMeta && p.customBuyMeta.verified && p.customBuyMeta.priceNum > 0)).length;

      const elTotal = document.getElementById('batchStatTotal');
      const elDesc = document.getElementById('batchStatMissingDesc');
      const elPinout = document.getElementById('batchStatMissingPinout');
      const elDs = document.getElementById('batchStatMissingDatasheet');
      const elBuy = document.getElementById('batchStatMissingBuy');
      if (elTotal) elTotal.innerText = total;
      if (elDesc) elDesc.innerText = missingDesc;
      if (elPinout) elPinout.innerText = missingPinout;
      if (elDs) elDs.innerText = missingDatasheet;
      if (elBuy) elBuy.innerText = missingBuy;
    }

    async function toggleBatchEnrich() {
      if (batchCompleted && !isBatchRunning) {
        closeBatchEnrichModal();
        return;
      }
      if (isBatchRunning) {
        isBatchRunning = false;
        activeBatchRunId++;
        if (batchAbortController) batchAbortController.abort();
        const btn = document.getElementById('btnStartBatch');
        btn.innerHTML = '<i data-lucide="play" class="w-4 h-4 fill-slate-950"></i> Tiếp tục Quét';
        btn.className = 'px-4 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs transition flex items-center gap-1.5';
        document.getElementById('batchCurrentItem').innerHTML = '<span class="text-amber-400">Đã tạm dừng.</span>';
        lucide.createIcons();
        return;
      }

      const doDesc = document.getElementById('batchOptDesc')?.checked ?? true;
      const doPinout = document.getElementById('batchOptPinout')?.checked ?? true;
      const doDatasheet = document.getElementById('batchOptDatasheet')?.checked ?? true;
      const doPkg = document.getElementById('batchOptPkg')?.checked ?? true;
      const doBuy = document.getElementById('batchOptBuy')?.checked ?? true;
      const doSubCat = document.getElementById('batchOptSubCat')?.checked ?? true;

      if (!doDesc && !doPinout && !doDatasheet && !doPkg && !doBuy && !doSubCat) {
        return alert('Vui lòng chọn ít nhất 1 tùy chọn tự động bổ sung!');
      }

      // LỌC CÁC LINH KIỆN CẦN BỔ SUNG (TUYỆT ĐỐI KHÔNG ĐỤNG VÀO LINH KIỆN ĐÃ CÓ ĐẦY ĐỦ)
      const targets = parts.filter(p => {
        const needDesc = doDesc && (!p.desc || !p.desc.trim());
        const needPinout = doPinout && (!p.pinout || !p.pinout.trim());
        const needDatasheet = doDatasheet && (!p.datasheet || !p.datasheet.trim());
        const needPkg = doPkg && (!p.package || !p.package.trim());
        const needBuy = doBuy && (!isBuyShopsLiveVerified(p.buyShops) && !(p.customBuyMeta && p.customBuyMeta.verified && p.customBuyMeta.priceNum > 0));
        const needSubCat = doSubCat && ((isLogicCategory(p.category) || isAnalogCategory(p.category)) && !p.subCategory);
        return needDesc || needPinout || needDatasheet || needPkg || needBuy || needSubCat;
      });

      if (targets.length === 0) {
        alert('Kho linh kiện của bạn đã có đầy đủ thông tin theo các tùy chọn đã chọn! Không có linh kiện nào cần bổ sung.');
        return;
      }

      isBatchRunning = true;
      const myBatchRunId = ++activeBatchRunId;
      batchAbortController = new AbortController();
      const batchSignal = batchAbortController.signal;

      const btn = document.getElementById('btnStartBatch');
      btn.innerHTML = '<i data-lucide="square" class="w-4 h-4 fill-white"></i> Dừng quét';
      btn.className = 'px-4 py-2 rounded-lg bg-rose-600 hover:bg-rose-500 text-white font-bold text-xs transition flex items-center gap-1.5 shadow-lg shadow-rose-950/30';

      const progressWrapper = document.getElementById('batchProgressWrapper');
      progressWrapper.classList.remove('hidden');
      const progressBar = document.getElementById('batchProgressBar');
      const currentItemText = document.getElementById('batchCurrentItem');
      const percentText = document.getElementById('batchPercentText');
      const logBox = document.getElementById('batchLogBox');
      const summaryNotice = document.getElementById('batchSummaryNotice');
      logBox.innerHTML = '';
      summaryNotice.textContent = '';
      lucide.createIcons();

      let updatedDesc = 0;
      let updatedPinout = 0;
      let updatedDatasheet = 0;
      let updatedPkg = 0;
      let updatedBuy = 0;
      let updatedSubCat = 0;

      for (let i = 0; i < targets.length; i++) {
        if (!isBatchRunning || myBatchRunId !== activeBatchRunId) break;
        const p = targets[i];
        const pct = Math.round(((i + 1) / targets.length) * 100);
        progressBar.style.width = pct + '%';
        percentText.innerText = `${pct}% (${i + 1}/${targets.length})`;
        currentItemText.innerHTML = `<span class="inline-block w-3 h-3 border-2 border-amber-400 border-t-transparent rounded-full animate-spin"></span> Đang xử lý: <b>${typeof escapeHtml === 'function' ? escapeHtml(p.name) : p.name}</b>...`;

        let changes = [];

        // 1. TÌM MÔ TẢ & KIỂU CHÂN (CHỈ KHI CHƯA CÓ!)
        if ((doDesc && (!p.desc || !p.desc.trim())) || (doPkg && (!p.package || !p.package.trim()))) {
          const local = lookupComponentKnowledge(p.name);
          if (local) {
            if (doDesc && (!p.desc || !p.desc.trim()) && local.desc) {
              p.desc = local.desc;
              updatedDesc++;
              changes.push(`+ Mô tả`);
            }
            if (doPkg && (!p.package || !p.package.trim()) && local.pkg) {
              p.package = local.pkg;
              updatedPkg++;
              changes.push(`+ Kiểu chân (${local.pkg})`);
            }
          } else if (doDesc && (!p.desc || !p.desc.trim())) {
            try {
              const info = await fetchDescForPart(p.name, batchSignal);
              if (!isBatchRunning || myBatchRunId !== activeBatchRunId) break;
              if (info && info.desc) {
                p.desc = info.desc;
                updatedDesc++;
                changes.push(`+ Mô tả (Online)`);
              }
            } catch(e) {}
          }
        }

        // 2. TÌM ẢNH PINOUT (CHỈ KHI Ô PINOUT ĐANG TRỐNG!)
        if (doPinout && (!p.pinout || !p.pinout.trim())) {
          if (!isBatchRunning || myBatchRunId !== activeBatchRunId) break;
          try {
            const img = await fetchPinoutImageForPart(p.name, p.package || '', batchSignal);
            if (!isBatchRunning || myBatchRunId !== activeBatchRunId) break;
            if (img) {
              p.pinout = img;
              updatedPinout++;
              changes.push(`+ Gắn ảnh Pinout ✓`);
            }
          } catch(e) {}
        }

        // 2.5 TÌM DATASHEET PDF CHÍNH HÃNG (CHỈ KHI ĐANG TRỐNG!)
        if (doDatasheet && (!p.datasheet || !p.datasheet.trim()) && typeof fetchDatasheetForPart === 'function') {
          if (!isBatchRunning || myBatchRunId !== activeBatchRunId) break;
          try {
            const ds = await fetchDatasheetForPart(p.name, p.package || '', batchSignal);
            if (!isBatchRunning || myBatchRunId !== activeBatchRunId) break;
            if (ds && ds.ok && ds.best && ds.best.url) {
              p.datasheet = ds.best.url;
              updatedDatasheet++;
              changes.push(`+ Datasheet PDF (${ds.best.brand || ds.best.source})`);
            }
          } catch(e) {}
        }

        // 3. TÌM LINK ĐẶT MUA CHÍNH XÁC & GIÁ THỰC TẾ 4 SHOP
        if (doBuy && !isBuyShopsLiveVerified(p.buyShops)) {
          if (!isBatchRunning || myBatchRunId !== activeBatchRunId) break;
          try {
            const shops = await fetchShopLinksForPart(p.name, p.package || '', batchSignal);
            if (!isBatchRunning || myBatchRunId !== activeBatchRunId) break;
            if (shops && shops.isLive) {
              p.buyShops = shops;
              const bestShopUrl = getCheapestVerifiedShopUrl(shops);
              if ((!p.buyUrl || isSearchFallbackUrl(p.buyUrl)) && bestShopUrl) {
                p.buyUrl = bestShopUrl;
              }
              p.minPrice = getMinPriceString(shops, p.customBuyMeta || null);
              updatedBuy++;
              changes.push(p.minPrice ? `+ Link SP & Giá (${p.minPrice})` : `+ Đã quét 4 Shop`);
            }
          } catch(e) {}
        }
        if (!isBatchRunning || myBatchRunId !== activeBatchRunId) break;

        // 4. PHÂN LOẠI SÂU SUB-CATALOG CHO LOGIC & ANALOG IC
        if (doSubCat && !p.subCategory) {
          let sub = '';
          if (isLogicCategory(p.category)) {
            sub = determineLogicSubcategory(p.name, p.desc);
          } else if (isAnalogCategory(p.category)) {
            sub = determineAnalogSubcategory(p.name, p.desc);
          }
          if (sub) {
            p.subCategory = sub;
            updatedSubCat++;
            changes.push(`+ Sub-catalog (${sub})`);
          }
        }

        // Ghi nhật ký dòng
        const logLine = document.createElement('div');
        logLine.className = 'py-0.5 flex items-center justify-between border-b border-slate-800/60';
        const safePName = escapeHtml(p.name);
        if (changes.length > 0) {
          logLine.innerHTML = `<span class="font-bold text-white">${safePName}</span> <span class="text-emerald-400 font-sans">${escapeHtml(changes.join(', '))}</span>`;
        } else {
          logLine.innerHTML = `<span class="text-slate-400">${safePName}</span> <span class="text-slate-500 font-sans">Không tìm thấy thêm dữ liệu</span>`;
        }
        logBox.appendChild(logLine);
        logBox.scrollTop = logBox.scrollHeight;

        // Lưu dữ liệu từng đợt
        if ((i + 1) % 4 === 0 || i === targets.length - 1) {
          saveData();
          renderParts();
          renderBatchModalStats();
        }

        await new Promise(r => setTimeout(r, 80));
      }

      if (myBatchRunId !== activeBatchRunId) return;

      isBatchRunning = false;
      batchCompleted = true;
      btn.innerHTML = '<i data-lucide="check" class="w-4 h-4"></i> Hoàn tất';
      btn.className = 'px-4 py-2 rounded-lg bg-emerald-600 text-white font-bold text-xs transition flex items-center gap-1.5';
      currentItemText.innerHTML = `<span class="text-emerald-400 font-bold flex items-center gap-1"><i data-lucide="check-circle" class="w-4 h-4"></i> Quét hoàn tất!</span>`;
      summaryNotice.innerHTML = `Đã bổ sung: <b class="text-emerald-400">${updatedDesc}</b> mô tả • <b class="text-sky-400">${updatedPinout}</b> ảnh pinout • <b class="text-cyan-400">${updatedDatasheet}</b> PDF datasheet • <b class="text-amber-400">${updatedPkg}</b> kiểu chân • <b class="text-rose-400">${updatedBuy}</b> 4 shop • <b class="text-indigo-400">${updatedSubCat}</b> sub-catalog Logic & Analog. Các dữ liệu cũ của bạn được giữ nguyên 100%.`;

      saveData();
      renderParts();
      renderBatchModalStats();
      lucide.createIcons();
    }

    // ================= MODAL 8 & TIỆN ÍCH SO SÁNH GIÁ 4 SHOP =================
    window._pendingCustomBuyMeta = null;

    function isSearchFallbackUrl(url = '') {
      const u = String(url || '').trim();
      if (!u) return true;
      return /\/search\b|\/tim-kiem\b|shopee\.vn\/search/i.test(u);
    }

    function isBuyShopsLiveVerified(shops) {
      if (!shops || typeof shops !== 'object') return false;
      if (shops.isLive === true) return true;
      return ['tuyetnga', 'hshop', 'caka'].some((k) => shops[k] && shops[k].verified === true);
    }

    function parsePriceToNum(raw) {
      if (raw === null || raw === undefined) return null;
      if (typeof raw === 'number') return Number.isFinite(raw) && raw > 0 ? Math.round(raw) : null;
      const s = String(raw).trim();
      if (!s || /\b(k)\b/i.test(s)) return null;
      const m = s.match(/(\d{1,3}(?:[.,]\d{3})+|\d{3,})/);
      if (!m) return null;
      const n = parseInt(m[1].replace(/[.,]/g, ''), 10);
      return Number.isFinite(n) && n > 0 ? n : null;
    }

    function formatVndPrice(num) {
      const n = parsePriceToNum(num);
      if (!n) return '';
      return n.toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.') + '₫';
    }

    function getCheapestVerifiedShopUrl(shops) {
      if (!shops) return '';
      const candidates = ['tuyetnga', 'hshop', 'caka']
        .map((k) => shops[k])
        .filter((item) => item && item.verified && item.url);
      if (candidates.length === 0) return '';
      const priced = candidates
        .map((item) => ({ url: item.url, num: parsePriceToNum(item.priceNum ?? item.price) }))
        .filter((x) => x.num && x.num > 0)
        .sort((a, b) => a.num - b.num);
      return priced.length > 0 ? priced[0].url : candidates[0].url;
    }

    function getMinPriceString(shops, customBuyMeta = null) {
      const nums = [];
      if (customBuyMeta && customBuyMeta.verified) {
        const cn = parsePriceToNum(customBuyMeta.priceNum ?? customBuyMeta.price);
        if (cn) nums.push(cn);
      }
      if (shops) {
        for (const k of ['tuyetnga', 'hshop', 'caka']) {
          const item = shops[k];
          if (item && item.verified && item.available !== false) {
            const n = parsePriceToNum(item.priceNum ?? item.price);
            if (n) nums.push(n);
          }
        }
      }
      if (nums.length === 0) return '';
      return formatVndPrice(Math.min(...nums));
    }

    function generateShopLinksForPart(name, pkg = '') {
      if (!name) return null;
      const cleanName = name.trim();
      const cleanPkg = (pkg || '').trim();
      const query = cleanPkg ? `${cleanName} ${cleanPkg}` : cleanName;
      const encodedQ = encodeURIComponent(query);

      return {
        isLive: false,
        tuyetnga: {
          name: 'Điện tử Tuyết Nga',
          shortName: 'Tuyết Nga',
          url: `https://dientutuyetnga.com/search?type=product&q=${encodedQ}`,
          price: null,
          priceNum: null,
          available: true,
          verified: false,
          isSearchFallback: true,
          pkgMatch: true,
          theme: 'orange',
          note: 'Chưa quét trực tuyến'
        },
        hshop: {
          name: 'HShop.vn',
          shortName: 'HShop',
          url: `https://hshop.vn/search?query=${encodedQ}`,
          price: null,
          priceNum: null,
          available: true,
          verified: false,
          isSearchFallback: true,
          pkgMatch: true,
          theme: 'sky',
          note: 'Chưa quét trực tuyến'
        },
        caka: {
          name: 'Linh kiện Caka',
          shortName: 'Caka.vn',
          url: `https://caka.vn/search?query=${encodedQ}`,
          price: null,
          priceNum: null,
          available: true,
          verified: false,
          isSearchFallback: true,
          pkgMatch: true,
          theme: 'emerald',
          note: 'Chưa quét trực tuyến'
        },
        shopee: {
          name: 'Shopee (Đa dạng shop)',
          shortName: 'Shopee',
          url: `https://shopee.vn/search?keyword=${encodedQ}`,
          price: null,
          priceNum: null,
          available: true,
          verified: false,
          isSearchFallback: true,
          pkgMatch: true,
          theme: 'rose',
          note: 'Mở tìm kiếm Shopee'
        }
      };
    }

    function getNormalizedScraperBaseUrl() {
      const raw = typeof pinoutServerUrl !== 'undefined' ? String(pinoutServerUrl || '').trim() : '';
      return raw.replace(/\/+$/, '');
    }

    async function fetchShopLinksForPart(name, pkg = '', signal = null) {
      if (!name) return null;
      const baseUrl = getNormalizedScraperBaseUrl();
      if (baseUrl) {
        try {
          const tSig = AbortSignal.timeout(15000);
          const combSig = (signal && typeof AbortSignal.any === 'function') ? AbortSignal.any([signal, tSig]) : (signal || tSig);
          const res = await fetch(
            `${baseUrl}/api/shops?name=${encodeURIComponent(name)}&pkg=${encodeURIComponent(pkg)}`,
            { signal: combSig }
          );
          if (res.ok) {
            const data = await res.json();
            if (data && (data.tuyetnga || data.hshop || data.caka || data.shopee)) {
              return { ...data, isLive: data.isLive !== false };
            }
          }
        } catch (e) {}
      }
      return null;
    }

    async function fetchDirectShopUrlPrice(targetUrl, pkg = '') {
      const baseUrl = getNormalizedScraperBaseUrl();
      if (!baseUrl) {
        return { ok: false, message: 'Chưa cấu hình Server/Cloudflare Worker cào dữ liệu ở Cài đặt -> 2. Server & ĐT' };
      }
      const res = await fetch(
        `${baseUrl}/api/shop-price?url=${encodeURIComponent(targetUrl)}&pkg=${encodeURIComponent(pkg)}`,
        { signal: AbortSignal.timeout(12000) }
      );
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return await res.json();
    }

    function shortUrlDisplay(u = '') {
      try {
        const parsed = new URL(u);
        return (parsed.hostname.replace(/^www\./, '') + parsed.pathname).slice(0, 56);
      } catch (_) {
        return String(u || '').slice(0, 56);
      }
    }

    function escapeHtmlAttr(str = '') {
      return String(str || '')
        .replace(/&/g, '&amp;')
        .replace(/"/g, '&quot;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;');
    }

    function onPartBuyUrlInput() {
      const val = document.getElementById('partBuyUrl')?.value?.trim() || '';
      if (!val || (window._pendingCustomBuyMeta && window._pendingCustomBuyMeta.url !== val)) {
        window._pendingCustomBuyMeta = null;
        renderPartBuyPricePreview(null);
      }
    }

    function renderPartBuyPricePreview(meta, errorMsg = '') {
      const box = document.getElementById('partBuyPricePreview');
      if (!box) return;
      if (errorMsg) {
        box.className = 'mt-1.5 text-[11px] rounded-lg px-2.5 py-1.5 border bg-rose-950/30 border-rose-500/35 text-rose-300';
        box.innerText = errorMsg;
        box.classList.remove('hidden');
        return;
      }
      if (!meta || !meta.price) {
        box.classList.add('hidden');
        box.innerHTML = '';
        return;
      }
      box.className = 'mt-1.5 text-[11px] rounded-lg px-2.5 py-1.5 border bg-emerald-950/35 border-emerald-500/40 text-emerald-200 flex items-center justify-between gap-2';
      box.innerHTML = `
        <div class="min-w-0 truncate">
          <span class="text-emerald-400 font-semibold">${escapeHtmlAttr(meta.shopName || 'Shop')}:</span>
          <span class="text-slate-200">${escapeHtmlAttr(meta.title || 'Sản phẩm')}</span>
          ${meta.variantTitle ? `<span class="text-amber-300 font-mono">(${escapeHtmlAttr(meta.variantTitle)})</span>` : ''}
        </div>
        <span class="font-mono font-bold text-emerald-300 shrink-0">${escapeHtmlAttr(meta.price)}</span>
      `;
      box.classList.remove('hidden');
    }

    async function fetchPriceFromBuyUrlInput() {
      const urlInput = document.getElementById('partBuyUrl');
      const targetUrl = urlInput?.value?.trim() || '';
      const pkg = document.getElementById('partPackage')?.value?.trim() || '';
      const btn = document.getElementById('btnFetchBuyUrlPrice');
      if (!targetUrl) {
        return renderPartBuyPricePreview(null, 'Hãy dán link sản phẩm cụ thể vào ô dưới trước nhé!');
      }
      if (btn) {
        btn.disabled = true;
        btn.innerHTML = '<i data-lucide="loader-2" class="w-3 h-3 animate-spin"></i> Đang đọc...';
        lucide.createIcons();
      }
      try {
        const data = await fetchDirectShopUrlPrice(targetUrl, pkg);
        if (data && data.ok && data.price) {
          const meta = {
            url: data.url || targetUrl,
            title: data.title || '',
            variantTitle: data.variantTitle || '',
            price: data.price,
            priceNum: data.priceNum,
            shopName: data.shopName || '',
            inStock: data.inStock !== false,
            verified: true,
            fetchedAt: new Date().toISOString(),
          };
          window._pendingCustomBuyMeta = meta;
          if (data.url && urlInput) urlInput.value = data.url;
          renderPartBuyPricePreview(meta);
        } else {
          window._pendingCustomBuyMeta = null;
          renderPartBuyPricePreview(null, data?.message || 'Không đọc được giá từ link này.');
        }
      } catch (e) {
        window._pendingCustomBuyMeta = null;
        renderPartBuyPricePreview(null, 'Lỗi kết nối Server / Cloudflare Worker khi đọc giá.');
      } finally {
        if (btn) {
          btn.disabled = false;
          btn.innerHTML = '<i data-lucide="tag" class="w-3 h-3"></i> Lấy giá từ link';
          lucide.createIcons();
        }
      }
    }

    let currentBuyModalPartId = null;

    function renderBuyModalPrimaryLink(p) {
      const box = document.getElementById('buyModalPrimaryLinkBox');
      if (!box) return;
      if (!p || !p.buyUrl || isSearchFallbackUrl(p.buyUrl)) {
        box.classList.add('hidden');
        box.innerHTML = '';
        return;
      }

      let matchedPrice = '';
      let matchedTitle = '';
      if (p.customBuyMeta && p.customBuyMeta.url === p.buyUrl && p.customBuyMeta.price) {
        matchedPrice = p.customBuyMeta.price;
        matchedTitle = p.customBuyMeta.title || '';
      } else if (p.buyShops) {
        for (const k of ['tuyetnga', 'hshop', 'caka']) {
          const item = p.buyShops[k];
          if (item && item.url === p.buyUrl) {
            matchedPrice = item.price || '';
            matchedTitle = item.title || '';
            break;
          }
        }
      }

      box.classList.remove('hidden');
      box.innerHTML = `
        <div class="flex items-center justify-between gap-2 flex-wrap">
          <span class="text-emerald-400 font-bold flex items-center gap-1.5">
            <i data-lucide="check-circle-2" class="w-3.5 h-3.5"></i> Link đặt mua chính đã chọn
          </span>
          <div class="flex items-center gap-2">
            ${matchedPrice ? `<span class="font-mono font-bold text-emerald-300 text-sm">${escapeHtmlAttr(matchedPrice)}</span>` : '<span class="text-slate-400 text-[11px]">Chưa lấy giá</span>'}
            <button type="button" id="btnRefreshPrimaryBuyPrice" onclick="refreshPrimaryBuyUrlPrice('${p.id}')" class="px-2 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-emerald-300 border border-emerald-500/30 text-[11px] flex items-center gap-1 transition">
              <i data-lucide="refresh-cw" class="w-3 h-3"></i> Cập nhật giá
            </button>
          </div>
        </div>
        ${matchedTitle ? `<p class="text-slate-200 text-xs truncate">${escapeHtmlAttr(matchedTitle)}</p>` : ''}
        ${safeHttpUrl(p.buyUrl) ? `<a href="${escapeHtmlAttr(safeHttpUrl(p.buyUrl))}" target="_blank" rel="noopener noreferrer" class="text-sky-400 hover:underline font-mono text-[11px] truncate flex items-center gap-1">
          <span>${escapeHtmlAttr(shortUrlDisplay(p.buyUrl))}</span>
          <i data-lucide="external-link" class="w-3 h-3 shrink-0"></i>
        </a>` : '<span class="text-rose-400 text-[11px]">Link không hợp lệ</span>'}
      `;
    }

    function openBuyModal(partId) {
      const p = parts.find(x => x.id === partId);
      if (!p) return;
      currentBuyModalPartId = partId;

      document.getElementById('buyModalPartName').innerText = p.name;
      const pkgBadge = document.getElementById('buyModalPackageBadge');
      if (p.package) {
        pkgBadge.innerText = p.package;
        pkgBadge.classList.remove('hidden');
      } else {
        pkgBadge.classList.add('hidden');
      }
      document.getElementById('buyModalPartDesc').innerText = p.desc || 'Chưa có mô tả chi tiết';
      document.getElementById('buyModalStockQty').innerText = `${p.qty} ${p.package?.includes('Module') ? 'module' : 'con'}`;
      document.getElementById('buyModalInUseQty').innerText = `Cắm mạch: ${p.inUse || 0}`;

      const pkgNotice = document.getElementById('buyModalPkgNotice');
      if (p.package) {
        pkgNotice.innerHTML = `<i data-lucide="check-check" class="w-3.5 h-3.5 text-emerald-400"></i> <span>Ưu tiên đúng kiểu chân <b>${escapeHtmlAttr(p.package)}</b></span>`;
      } else {
        pkgNotice.innerHTML = `<i data-lucide="alert-circle" class="w-3.5 h-3.5 text-amber-400"></i> <span>Chưa chọn kiểu chân (mặc định tìm cả DIP/SMD)</span>`;
      }

      if (!p.buyShops || !p.buyShops.tuyetnga) {
        p.buyShops = generateShopLinksForPart(p.name, p.package || '');
      }

      renderBuyModalPrimaryLink(p);
      renderBuyModalShops(p.buyShops, p.package || '', p);
      document.getElementById('buyModal').classList.remove('hidden');
      lucide.createIcons();

      if (!isBuyShopsLiveVerified(p.buyShops) && getNormalizedScraperBaseUrl()) {
        refreshBuyModalOnline(true);
      }
    }

    function closeBuyModal() {
      document.getElementById('buyModal').classList.add('hidden');
      if (currentBuyModalPartId && (String(currentBuyModalPartId).startsWith('__ext_') || currentBuyModalPartId === '__temp_form__')) {
        parts = parts.filter(x => x.id !== currentBuyModalPartId);
      }
      currentBuyModalPartId = null;
    }

    function selectShopAsPrimaryBuyUrl(shopKey) {
      if (!currentBuyModalPartId) return;
      const p = parts.find(x => x.id === currentBuyModalPartId);
      const item = p?.buyShops?.[shopKey];
      if (!p || !item || !item.url) return;

      p.buyUrl = item.url;
      p.customBuyMeta = {
        url: item.url,
        title: item.title || '',
        variantTitle: item.variantTitle || '',
        price: item.price || '',
        priceNum: item.priceNum || parsePriceToNum(item.price),
        shopName: item.name || shopKey,
        inStock: item.inStock !== false,
        verified: !!item.verified,
        fetchedAt: new Date().toISOString(),
      };
      p.minPrice = getMinPriceString(p.buyShops, p.customBuyMeta);

      if (!String(p.id).startsWith('__')) {
        saveData();
        renderParts();
      }
      // Dong bo vao form Add/Edit neu dang mo
      const formUrlInput = document.getElementById('partBuyUrl');
      const partModalEl = document.getElementById('partModal');
      if (formUrlInput && partModalEl && !partModalEl.classList.contains('hidden')) {
        formUrlInput.value = item.url;
        window._pendingCustomBuyMeta = p.customBuyMeta;
        renderPartBuyPricePreview(p.customBuyMeta);
      }

      renderBuyModalPrimaryLink(p);
      renderBuyModalShops(p.buyShops, p.package || '', p);
      lucide.createIcons();
    }

    async function refreshPrimaryBuyUrlPrice(partId) {
      const p = parts.find(x => x.id === partId);
      if (!p || !p.buyUrl) return;
      const btn = document.getElementById('btnRefreshPrimaryBuyPrice');
      if (btn) {
        btn.disabled = true;
        btn.innerHTML = '<i data-lucide="loader-2" class="w-3 h-3 animate-spin"></i> Đang đọc...';
        lucide.createIcons();
      }
      try {
        const data = await fetchDirectShopUrlPrice(p.buyUrl, p.package || '');
        if (data && data.ok && data.price) {
          p.customBuyMeta = {
            url: data.url || p.buyUrl,
            title: data.title || '',
            variantTitle: data.variantTitle || '',
            price: data.price,
            priceNum: data.priceNum,
            shopName: data.shopName || '',
            inStock: data.inStock !== false,
            verified: true,
            fetchedAt: new Date().toISOString(),
          };
          p.buyUrl = p.customBuyMeta.url;
          p.minPrice = getMinPriceString(p.buyShops, p.customBuyMeta);
          if (!String(p.id).startsWith('__')) {
            saveData();
            renderParts();
          }
          renderBuyModalPrimaryLink(p);
          lucide.createIcons();
        } else {
          alert(data?.message || 'Không lấy được giá trực tiếp từ link này.');
        }
      } catch (e) {
        alert('Lỗi kết nối Server / Cloudflare Worker.');
      } finally {
        const newBtn = document.getElementById('btnRefreshPrimaryBuyPrice');
        if (newBtn) {
          newBtn.disabled = false;
          newBtn.innerHTML = '<i data-lucide="refresh-cw" class="w-3 h-3"></i> Cập nhật giá';
          lucide.createIcons();
        }
      }
    }

    function renderBuyModalShops(shops, pkg = '', partObj = null) {
      const listEl = document.getElementById('buyModalShopsList');
      if (!listEl || !shops) return;

      const shopConfigs = [
        {
          key: 'tuyetnga',
          title: 'Điện tử Tuyết Nga',
          subtitle: 'Chuyên IC số, linh kiện cắm DIP/SMD Nhật Tảo',
          iconColor: 'bg-orange-500/20 text-orange-400 border-orange-500/30',
          btnClass: 'bg-orange-600 hover:bg-orange-500 text-white'
        },
        {
          key: 'hshop',
          title: 'HShop.vn',
          subtitle: 'Mạch nạp, Module, Cảm biến & Vi điều khiển chính hãng',
          iconColor: 'bg-sky-500/20 text-sky-400 border-sky-500/30',
          btnClass: 'bg-sky-600 hover:bg-sky-500 text-white'
        },
        {
          key: 'caka',
          title: 'Linh kiện Caka',
          subtitle: 'Linh kiện rời, IC tương tự & Module thực hành',
          iconColor: 'bg-emerald-500/20 text-emerald-400 border-emerald-500/30',
          btnClass: 'bg-emerald-600 hover:bg-emerald-500 text-white'
        },
        {
          key: 'shopee',
          title: 'Shopee (Đa dạng Shop)',
          subtitle: 'Tổng hợp nhiều nhà bán lẻ, áp mã Freeship & Voucher',
          iconColor: 'bg-rose-500/20 text-rose-400 border-rose-500/30',
          btnClass: 'bg-[#ee4d2d] hover:bg-[#d73211] text-white'
        }
      ];

      const isLiveMode = isBuyShopsLiveVerified(shops);

      listEl.innerHTML = shopConfigs.map(cfg => {
        const item = shops[cfg.key];
        if (!item) return '';

        const isVerified = item.verified === true;
        const isPrimary = !!(partObj && partObj.buyUrl && item.url && partObj.buyUrl === item.url && !isSearchFallbackUrl(item.url));
        const inStock = item.inStock !== false;

        let statusBadge = '';
        if (cfg.key === 'shopee') {
          statusBadge = `<span class="inline-flex items-center gap-1 text-[10px] px-2 py-0.5 rounded-full bg-rose-500/15 text-rose-300 border border-rose-500/30 font-medium">Tìm theo từ khóa</span>`;
        } else if (isVerified) {
          const stockText = inStock ? 'Còn hàng' : 'Tạm hết hàng';
          const stockColor = inStock ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30' : 'bg-amber-500/15 text-amber-300 border-amber-500/30';
          statusBadge = `<span class="inline-flex items-center gap-1 text-[10px] px-2 py-0.5 rounded-full ${stockColor} border font-medium">
            <span class="w-1.5 h-1.5 rounded-full ${inStock ? 'bg-emerald-400' : 'bg-amber-400'}"></span> Link SP thật • ${stockText}
          </span>`;
          if (!item.pkgMatch && pkg) {
            statusBadge += ` <span class="text-[10px] px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-300 border border-amber-500/30">Lưu ý kiểu chân</span>`;
          }
        } else if (isLiveMode) {
          statusBadge = `<span class="inline-flex items-center gap-1 text-[10px] px-2 py-0.5 rounded-full bg-slate-800 text-slate-400 border border-slate-700 font-medium">
            ${escapeHtmlAttr(item.note || 'Không tìm thấy SP khớp')}
          </span>`;
        } else {
          statusBadge = `<span class="inline-flex items-center gap-1 text-[10px] px-2 py-0.5 rounded-full bg-slate-800 text-amber-300 border border-amber-500/30 font-medium">
            Chưa quét trực tuyến
          </span>`;
        }

        const priceLabel = isVerified ? 'Giá tại shop:' : 'Giá trực tiếp:';
        const priceDisplay = isVerified && item.price
          ? `<span class="text-emerald-400 font-bold font-mono text-sm">${escapeHtmlAttr(item.price)}</span>`
          : (cfg.key === 'shopee'
              ? '<span class="text-slate-400 text-xs">Xem trên Shopee</span>'
              : (isLiveMode
                  ? '<span class="text-slate-500 font-mono text-xs">—</span>'
                  : '<span class="text-slate-500 text-xs">Chưa quét</span>'));

        const openBtnLabel = isVerified ? 'Mở trang SP' : (cfg.key === 'shopee' ? 'Tìm Shopee' : 'Tìm thủ công');
        const openBtnClass = isVerified ? cfg.btnClass : 'bg-slate-700 hover:bg-slate-600 text-slate-200';

        return `
        <div class="bg-slate-800/80 border ${isPrimary ? 'border-emerald-500/70 ring-1 ring-emerald-500/30' : (isVerified ? 'border-slate-700/80 hover:border-slate-600' : 'border-slate-800 opacity-85')} rounded-xl p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 transition">
          <div class="flex items-start gap-2.5 min-w-0">
            <div class="w-9 h-9 rounded-lg ${cfg.iconColor} border flex items-center justify-center shrink-0 mt-0.5">
              <i data-lucide="store" class="w-4 h-4"></i>
            </div>
            <div class="min-w-0">
              <div class="flex items-center gap-1.5 flex-wrap">
                <h4 class="font-bold text-white text-sm">${cfg.title}</h4>
                ${statusBadge}
              </div>
              ${isVerified
                ? `<p class="text-xs text-slate-200 font-medium truncate max-w-xs mt-0.5" title="${escapeHtmlAttr(item.title)}">${escapeHtmlAttr(item.title)}${item.variantTitle ? ` <span class="text-amber-300 font-mono text-[11px]">[${escapeHtmlAttr(item.variantTitle)}]</span>` : ''}</p>
                   <p class="text-[10px] text-sky-400/90 font-mono truncate max-w-xs">${escapeHtmlAttr(shortUrlDisplay(item.url))}</p>`
                : `<p class="text-xs text-slate-400 mt-0.5">${cfg.subtitle}</p>`}
            </div>
          </div>

          <div class="flex items-center justify-between sm:justify-end gap-2 shrink-0 pt-2 sm:pt-0 border-t sm:border-t-0 border-slate-700/60">
            <div class="text-right mr-1">
              <span class="text-[10px] text-slate-400 block">${priceLabel}</span>
              ${priceDisplay}
            </div>
            ${isVerified ? `
            <button type="button" onclick="selectShopAsPrimaryBuyUrl('${cfg.key}')" class="px-2.5 py-2 rounded-lg text-[11px] font-medium transition border ${isPrimary ? 'bg-emerald-600/25 border-emerald-500/60 text-emerald-300' : 'bg-slate-900 hover:bg-slate-700 border-slate-600 text-slate-200'}" title="Lưu link & giá này làm link đặt mua chính">
              ${isPrimary ? '✓ Link chính' : 'Chọn link'}
            </button>` : ''}
            ${safeHttpUrl(item.url) ? `<a href="${escapeHtmlAttr(safeHttpUrl(item.url))}" target="_blank" rel="noopener noreferrer"
               class="px-3 py-2 rounded-lg ${openBtnClass} font-semibold text-xs transition flex items-center gap-1.5 shadow-md">
              <span>${openBtnLabel}</span>
              <i data-lucide="external-link" class="w-3.5 h-3.5"></i>
            </a>` : ''}
          </div>
        </div>
        `;
      }).join('');

      lucide.createIcons();
    }

    async function refreshBuyModalOnline(isAuto = false) {
      if (!currentBuyModalPartId) return;
      const p = parts.find(x => x.id === currentBuyModalPartId);
      if (!p) return;

      const btn = document.getElementById('btnRefreshBuyModal');
      if (btn) {
        btn.innerHTML = '<i data-lucide="loader-2" class="w-3 h-3 animate-spin"></i> Đang lấy link &amp; giá thật...';
        btn.disabled = true;
        lucide.createIcons();
      }

      try {
        const liveShops = await fetchShopLinksForPart(p.name, p.package || '');
        if (liveShops && liveShops.isLive) {
          p.buyShops = liveShops;
          const bestUrl = getCheapestVerifiedShopUrl(liveShops);
          if ((!p.buyUrl || isSearchFallbackUrl(p.buyUrl)) && bestUrl) {
            p.buyUrl = bestUrl;
          }
          p.minPrice = getMinPriceString(liveShops, p.customBuyMeta || null);
          if (!String(p.id).startsWith('__')) {
            saveData();
            renderParts();
          }
          renderBuyModalPrimaryLink(p);
          renderBuyModalShops(p.buyShops, p.package || '', p);
        } else if (!isAuto) {
          alert('Chưa kết nối được Server/Cloudflare Worker để cào link & giá trực tiếp. Hãy kiểm tra mục 2. Server & ĐT!');
        }
      } catch (e) {
      } finally {
        if (btn) {
          btn.innerHTML = '<i data-lucide="refresh-cw" class="w-3 h-3"></i> Quét lại giá';
          btn.disabled = false;
          lucide.createIcons();
        }
      }
    }

    function previewCurrentFormBuyShops() {
      const name = document.getElementById('partName').value.trim();
      const pkg = document.getElementById('partPackage').value.trim();
      const currentBuyUrl = document.getElementById('partBuyUrl')?.value?.trim() || '';
      if (!name) {
        return alert('Vui lòng nhập Tên / Mã linh kiện trước đã bạn ơi!');
      }

      const tempPart = {
        id: '__temp_form__',
        name: name,
        package: pkg,
        desc: document.getElementById('partDesc').value.trim() || 'Linh kiện đang nhập',
        qty: document.getElementById('partQty').value || 5,
        inUse: document.getElementById('partInUse').value || 0,
        buyUrl: currentBuyUrl,
        customBuyMeta: window._pendingCustomBuyMeta || null,
        buyShops: generateShopLinksForPart(name, pkg)
      };

      const existingIdx = parts.findIndex(x => x.id === '__temp_form__');
      if (existingIdx > -1) parts[existingIdx] = tempPart;
      else parts.push(tempPart);

      openBuyModal('__temp_form__');
    }

    function openBuyModalForExternal(chipName) {
      const tempId = '__ext_buy_' + Date.now();
      const tempPart = {
        id: tempId,
        name: chipName,
        package: 'DIP',
        desc: 'IC thay thế tương đương',
        qty: 0,
        inUse: 0,
        buyShops: generateShopLinksForPart(chipName, 'DIP')
      };
      parts.push(tempPart);
      closeReplaceModal();
      openBuyModal(tempId);
    }

