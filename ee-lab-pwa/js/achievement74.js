// =========================================================================
// MODULE: 74XX ACHIEVEMENT & CROSS-REF MODAL (BẢNG THÀNH TÍCH IC HỌ 74)
// =========================================================================

    function openReplaceModal(partId) {
      const p = parts.find(x => x.id === partId);
      if (!p) return;
      currentReplacePartId = partId;

      document.getElementById('replaceModalTargetChip').innerText = `${p.name} ${p.package ? `(${p.package})` : ''}`;
      
      const inStockAlts = findInStockReplacements(p.name, p.id);
      const allEquivalents = getEquivalentChips(p.name);

      // Banner trạng thái của chip gốc
      const origBanner = document.getElementById('replaceModalOrigBanner');
      const isOut = Number(p.qty || 0) === 0;
      origBanner.innerHTML = `
        <div class="flex items-center gap-2.5">
          <div class="w-8 h-8 rounded-lg ${isOut ? 'bg-rose-500/20 text-rose-400 border border-rose-500/30' : 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/30'} flex items-center justify-center font-bold">
            ${isOut ? '<i data-lucide="alert-triangle" class="w-4 h-4"></i>' : '<i data-lucide="check" class="w-4 h-4"></i>'}
          </div>
          <div>
            <div class="flex items-center gap-2 flex-wrap">
              <span class="font-bold text-white text-sm">${escapeHtml(p.name)}</span>
              <span class="text-[10px] px-1.5 py-0.2 rounded font-mono ${isOut ? 'bg-rose-950 text-rose-300 border border-rose-800' : 'bg-emerald-950 text-emerald-300 border border-emerald-800'}">
                ${isOut ? 'HẾT HÀNG TRONG HỘP' : `Còn ${Number(p.qty) || 0} con trong hộp`}
              </span>
            </div>
            <p class="text-slate-400 text-[11px] mt-0.5">Vị trí: ${escapeHtml(p.location)} • Đang cắm mạch: ${Number(p.inUse) || 0} con</p>
          </div>
        </div>
        <button data-pid="${escapeHtml(p.id)}" onclick="openBuyModal(this.dataset.pid)" class="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white font-medium text-xs transition flex items-center gap-1 shrink-0 shadow-sm">
          <i data-lucide="shopping-bag" class="w-3.5 h-3.5"></i> Mua thêm
        </button>
      `;

      // Danh sách các IC thay thế
      const listEl = document.getElementById('replaceModalList');
      if (allEquivalents.length === 0) {
        listEl.innerHTML = `
          <div class="bg-slate-800/40 border border-slate-700/60 rounded-xl p-4 text-center text-xs text-slate-400">
            Chưa có dữ liệu IC thay thế tương đương cho mã này.<br>
            <span class="text-[11px] text-slate-500 mt-1 inline-block">Bạn có thể kiểm tra datasheet hoặc tìm mua trực tiếp từ 4 shop.</span>
          </div>
        `;
      } else {
        listEl.innerHTML = allEquivalents.map(eq => {
          const matchInStock = inStockAlts.find(m => {
            const sub = eq.name.split('/').map(s => s.trim().toUpperCase());
            const mClean = m.name.toUpperCase();
            return sub.some(s => mClean.includes(s.replace(/[^A-Z0-9]/g, '')) || s.replace(/[^A-Z0-9]/g, '').includes(mClean));
          });

          return `
          <div class="bg-slate-800/80 border ${matchInStock ? 'border-emerald-500/50 bg-emerald-950/20' : 'border-slate-700/80'} rounded-xl p-3 flex flex-col gap-2 transition">
            <div class="flex items-start justify-between gap-2">
              <div>
                <div class="flex items-center gap-2 flex-wrap">
                  <span class="font-bold text-sm text-white font-mono">${eq.name}</span>
                  <span class="text-[10px] px-2 py-0.5 rounded-full ${eq.type.includes('Khuyên dùng') ? 'bg-amber-500/20 text-amber-300 border border-amber-500/30' : 'bg-slate-700 text-slate-300'} font-medium">
                    ${eq.type}
                  </span>
                  <span class="text-[10px] text-slate-400 font-mono">${eq.compatibility}</span>
                </div>
                <p class="text-xs text-slate-300 mt-1 leading-relaxed">${eq.note}</p>
              </div>

              <!-- Nút hành động -->
              <div class="shrink-0 flex items-center gap-1.5">
                ${matchInStock ? `
                  <button onclick="closeReplaceModal(); locateInBox('${escapeHtml(matchInStock.boxId)}', '${escapeHtml(matchInStock.cell)}', '${escapeHtml(matchInStock.subCell || '')}')" class="px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-medium text-xs transition flex items-center gap-1 shadow-sm" title="Xem vị trí ô trên sơ đồ hộp">
                    <i data-lucide="grid" class="w-3.5 h-3.5"></i> Lấy tại ${escapeHtml(matchInStock.location)}
                  </button>
                ` : `
                  <button data-chip="${escapeHtml(eq.name.split('/')[0].trim())}" onclick="openBuyModalForExternal(this.dataset.chip)" class="px-2.5 py-1.5 rounded-lg bg-slate-700 hover:bg-slate-600 text-slate-200 text-xs transition flex items-center gap-1" title="Tìm mua IC thay thế này từ 4 shop">
                    <i data-lucide="shopping-bag" class="w-3.5 h-3.5 text-rose-400"></i> Mua
                  </button>
                `}
              </div>
            </div>

            ${matchInStock ? `
              <div class="bg-emerald-500/10 border border-emerald-500/30 rounded-lg px-2.5 py-1 flex items-center justify-between text-[11px] text-emerald-300">
                <span class="flex items-center gap-1 font-semibold">
                  <i data-lucide="check-circle-2" class="w-3.5 h-3.5 text-emerald-400"></i>
                  Sẵn có trong kho: <b>${matchInStock.name}</b> (${matchInStock.qty} con)
                </span>
                <span class="font-mono text-emerald-400">${matchInStock.location}</span>
              </div>
            ` : ''}
          </div>
          `;
        }).join('');
      }

      document.getElementById('replaceModal').classList.remove('hidden');
      lucide.createIcons();
    }

    function closeReplaceModal() {
      document.getElementById('replaceModal').classList.add('hidden');
    }



    function renderLogicSubCategoryBar() {
      const bar = document.getElementById('logicSubCategoryBar');
      if (!bar) return;

      const isLogic = isLogicCategory(currentCategory);
      const isAnalog = isAnalogCategory(currentCategory);

      if (!isLogic && !isAnalog) {
        bar.classList.add('hidden');
        return;
      }

      bar.classList.remove('hidden');

      if (isLogic) {
        // --- SUB-CATALOG CHO LOGIC IC (CHỦ ĐỀ INDIGO) ---
        const logicParts = parts.filter(p => isLogicCategory(p.category));
        const isAllActive = currentLogicSubCategory === 'Tất cả';

        let html = `
          <button type="button" onclick="setLogicSubCategory('Tất cả')" class="whitespace-nowrap px-2.5 py-1 rounded-lg text-xs font-medium transition flex items-center gap-1.5 ${isAllActive ? 'bg-indigo-600 text-white shadow-sm font-semibold' : 'bg-slate-800/90 text-slate-300 hover:bg-slate-700 hover:text-white border border-slate-700/80'}">
            <span>Tất cả Logic IC</span>
            <span class="text-[10px] px-1.5 py-0.2 rounded-full ${isAllActive ? 'bg-indigo-800 text-white' : 'bg-slate-900 text-indigo-300'} font-mono">${logicParts.length}</span>
          </button>
        `;

        LOGIC_SUBCAT_LIST.forEach(sub => {
          const count = logicParts.filter(p => (p.subCategory || determineLogicSubcategory(p.name, p.desc)) === sub.id).length;
          const isActive = currentLogicSubCategory === sub.id;
          const escSub = sub.id.replace(/'/g, "\\'");

          html += `
            <button type="button" onclick="setLogicSubCategory('${escSub}')" title="${sub.desc}" class="whitespace-nowrap px-2.5 py-1 rounded-lg text-xs font-medium transition flex items-center gap-1.5 ${isActive ? 'bg-indigo-600 text-white shadow-sm font-semibold' : 'bg-slate-800/90 text-slate-300 hover:bg-slate-700 hover:text-white border border-slate-700/80'}">
              <span>${sub.label}</span>
              <span class="text-[10px] px-1.5 py-0.2 rounded-full ${isActive ? 'bg-indigo-800 text-white' : 'bg-slate-900 text-indigo-300'} font-mono">${count}</span>
            </button>
          `;
        });

        html += `
          <button type="button" onclick="open74AchievementModal()" class="shrink-0 ml-auto px-2.5 py-1 rounded-lg text-xs bg-indigo-500/20 hover:bg-indigo-500/30 text-indigo-300 border border-indigo-500/40 font-medium transition flex items-center gap-1" title="Xem bảng thành tích & tiến độ sưu tầm 74xx">
            <i data-lucide="award" class="w-3.5 h-3.5 text-amber-400"></i>
            <span>Thành Tích 74xx</span>
          </button>
        `;

        bar.innerHTML = html;
      } else if (isAnalog) {
        // --- SUB-CATALOG CHO ANALOG / OP-AMP (CHỦ ĐỀ CYAN) ---
        const analogParts = parts.filter(p => isAnalogCategory(p.category));
        const isAllActive = currentAnalogSubCategory === 'Tất cả';

        let html = `
          <button type="button" onclick="setAnalogSubCategory('Tất cả')" class="whitespace-nowrap px-2.5 py-1 rounded-lg text-xs font-medium transition flex items-center gap-1.5 ${isAllActive ? 'bg-cyan-600 text-white shadow-sm font-semibold' : 'bg-slate-800/90 text-slate-300 hover:bg-slate-700 hover:text-white border border-slate-700/80'}">
            <span>Tất cả Analog / Op-Amp</span>
            <span class="text-[10px] px-1.5 py-0.2 rounded-full ${isAllActive ? 'bg-cyan-800 text-white' : 'bg-slate-900 text-cyan-300'} font-mono">${analogParts.length}</span>
          </button>
        `;

        ANALOG_SUBCAT_LIST.forEach(sub => {
          const count = analogParts.filter(p => (p.subCategory || determineAnalogSubcategory(p.name, p.desc)) === sub.id).length;
          const isActive = currentAnalogSubCategory === sub.id;
          const escSub = sub.id.replace(/'/g, "\\'");

          html += `
            <button type="button" onclick="setAnalogSubCategory('${escSub}')" title="${sub.desc}" class="whitespace-nowrap px-2.5 py-1 rounded-lg text-xs font-medium transition flex items-center gap-1.5 ${isActive ? 'bg-cyan-600 text-white shadow-sm font-semibold' : 'bg-slate-800/90 text-slate-300 hover:bg-slate-700 hover:text-white border border-slate-700/80'}">
              <span>${sub.label}</span>
              <span class="text-[10px] px-1.5 py-0.2 rounded-full ${isActive ? 'bg-cyan-800 text-white' : 'bg-slate-900 text-cyan-300'} font-mono">${count}</span>
            </button>
          `;
        });

        html += `
          <button type="button" onclick="openAnalogGuideModal()" class="shrink-0 ml-auto px-2.5 py-1 rounded-lg text-xs bg-cyan-500/20 hover:bg-cyan-500/30 text-cyan-300 border border-cyan-500/40 font-medium transition flex items-center gap-1" title="Xem cẩm nang & sơ đồ phân loại IC Analog / Op-Amp">
            <i data-lucide="activity" class="w-3.5 h-3.5 text-cyan-400"></i>
            <span>Cẩm Nang Op-Amp</span>
          </button>
        `;

        bar.innerHTML = html;
      }

      if (window.lucide) lucide.createIcons();
    }

    function setLogicSubCategory(subCat) {
      currentLogicSubCategory = subCat;
      renderLogicSubCategoryBar();
      renderParts();
    }

    function setAnalogSubCategory(subCat) {
      currentAnalogSubCategory = subCat;
      renderLogicSubCategoryBar();
      renderParts();
    }

    function handleCategoryChange(chosenCat = null) {
      const cat = chosenCat || document.getElementById('partCategory')?.value;
      const subGroup = document.getElementById('partSubCategoryGroup');
      const subSelect = document.getElementById('partSubCategory');
      const subLabel = document.getElementById('partSubCategoryLabel');
      if (!subGroup || !subSelect) return;

      if (isLogicCategory(cat)) {
        subGroup.className = 'bg-indigo-950/30 border border-indigo-500/30 rounded-xl p-3 flex flex-col gap-1.5';
        if (subLabel) {
          subLabel.className = 'text-xs font-semibold text-indigo-300 flex items-center gap-1.5';
          subLabel.innerHTML = '<i data-lucide="layers" class="w-3.5 h-3.5 text-indigo-400"></i> Phân loại chức năng sâu (Sub-catalog Logic IC)';
        }
        subSelect.className = 'w-full mt-1 bg-slate-900 border border-indigo-500/40 rounded-lg px-3 py-2 text-xs text-indigo-200 focus:border-indigo-400 focus:outline-none';

        const currentVal = subSelect.value;
        subSelect.innerHTML = `
          <option value="">-- Tự động theo tên chip --</option>
          <option value="Cổng Logic">🔲 Cổng Logic (NAND, NOR, AND, OR, NOT, XOR)</option>
          <option value="Bộ Nhớ & Chốt">💾 Bộ Nhớ & Chốt (Flip-Flop, Latch, Register, SRAM, EEPROM)</option>
          <option value="Bộ Đếm & Chia Tần">⏱️ Bộ Đếm & Chia Tần (Binary/Decade Counter, Divider)</option>
          <option value="Thanh Ghi Dịch">🔄 Thanh Ghi Dịch (Shift Register: 74595, 74164, 74165...)</option>
          <option value="Bộ Chọn & Giải Mã">🔀 Bộ Chọn & Giải Mã (MUX, DEMUX, 3-to-8 Decoder, 7447...)</option>
          <option value="Bộ Đệm & Bus">🚦 Bộ Đệm & Bus (Buffer, Line Driver, Bus Transceiver: 74244, 74245...)</option>
          <option value="Số Học & So Sánh">🧮 Số Học & So Sánh (ALU 74181, Full Adder, Magnitude Comparator)</option>
          <option value="Schmitt & Tạo Xung">⚡ Schmitt & Tạo Xung (Schmitt Trigger 7414, Multivibrator 74123, 555)</option>
        `;
        subGroup.classList.remove('hidden');

        const nameVal = document.getElementById('partName')?.value;
        const descVal = document.getElementById('partDesc')?.value;
        if (currentVal && LOGIC_SUBCAT_LIST.some(s => s.id === currentVal)) {
          subSelect.value = currentVal;
        } else if (nameVal) {
          const autoSub = determineLogicSubcategory(nameVal, descVal);
          if (autoSub) subSelect.value = autoSub;
        }
        if (window.lucide) lucide.createIcons();
      } else if (isAnalogCategory(cat)) {
        subGroup.className = 'bg-cyan-950/30 border border-cyan-500/30 rounded-xl p-3 flex flex-col gap-1.5';
        if (subLabel) {
          subLabel.className = 'text-xs font-semibold text-cyan-300 flex items-center gap-1.5';
          subLabel.innerHTML = '<i data-lucide="activity" class="w-3.5 h-3.5 text-cyan-400"></i> Phân loại chức năng sâu (Sub-catalog Analog / Op-Amp)';
        }
        subSelect.className = 'w-full mt-1 bg-slate-900 border border-cyan-500/40 rounded-lg px-3 py-2 text-xs text-cyan-200 focus:border-cyan-400 focus:outline-none';

        const currentVal = subSelect.value;
        subSelect.innerHTML = `
          <option value="">-- Tự động theo tên chip --</option>
          <option value="Op-Amp Đa Dụng">📈 Op-Amp Đa Dụng (LM358, LM324, UA741, RC4558, LF353...)</option>
          <option value="Op-Amp JFET & Âm Thanh">🎵 Op-Amp JFET & Âm Thanh Hi-Fi (TL072, TL082, NE5532, OPA2134...)</option>
          <option value="Op-Amp Chính Xác & Đo Lường">🎯 Op-Amp Chính Xác & Đo Lường (OP07, AD620, INA128, Zero-Drift...)</option>
          <option value="Op-Amp Rail-to-Rail & Nguồn Đơn">🔋 Op-Amp Rail-to-Rail & Nguồn Đơn (MCP6002, LMC6482, OPA340...)</option>
          <option value="Bộ So Sánh Điện Áp">⚖️ Bộ So Sánh Điện Áp (LM393, LM339, LM311, Comparator...)</option>
          <option value="Định Thời & Tạo Sóng">⏱️ Định Thời & Tạo Sóng (NE555, LM555, NE556, ICL8038, XR2206, CD4046...)</option>
          <option value="Khuếch Đại Công Suất Âm Thanh">🔊 Khuếch Đại Công Suất Âm Thanh (LM386, TDA2030, TDA7297, PAM8403...)</option>
          <option value="Tham Chiếu Áp & Mux/Switch Analog">⚡ Tham Chiếu Áp & Mux/Switch Analog (TL431, LM385, CD4051, CD4066...)</option>
        `;
        subGroup.classList.remove('hidden');

        const nameVal = document.getElementById('partName')?.value;
        const descVal = document.getElementById('partDesc')?.value;
        if (currentVal && ANALOG_SUBCAT_LIST.some(s => s.id === currentVal)) {
          subSelect.value = currentVal;
        } else if (nameVal) {
          const autoSub = determineAnalogSubcategory(nameVal, descVal);
          if (autoSub) subSelect.value = autoSub;
        }
        if (window.lucide) lucide.createIcons();
      } else {
        subGroup.classList.add('hidden');
        subSelect.value = '';
      }
    }

    function openAnalogGuideModal() {
      let modal = document.getElementById('analogGuideModal');
      if (!modal) {
        modal = document.createElement('div');
        modal.id = 'analogGuideModal';
        modal.className = 'fixed inset-0 bg-black/80 backdrop-blur-sm z-50 flex items-center justify-center p-4';
        document.body.appendChild(modal);
      }

      const analogParts = parts.filter(p => isAnalogCategory(p.category));

      let cardsHtml = '';
      ANALOG_SUBCAT_LIST.forEach(sub => {
        const subParts = analogParts.filter(p => (p.subCategory || determineAnalogSubcategory(p.name, p.desc)) === sub.id);
        const chipPills = subParts.slice(0, 8).map(p => `<span class="px-2 py-0.5 rounded bg-slate-800 text-cyan-300 text-[11px] font-mono font-semibold border border-slate-700">${p.name} (${p.qty})</span>`).join(' ');

        cardsHtml += `
          <div class="bg-slate-900/90 border border-cyan-500/30 rounded-xl p-4 flex flex-col gap-2 hover:border-cyan-400 transition">
            <div class="flex items-center justify-between">
              <div class="flex items-center gap-2">
                <span class="w-7 h-7 rounded-lg bg-cyan-500/20 text-cyan-400 flex items-center justify-center font-bold text-sm">
                  <i data-lucide="${sub.icon}" class="w-4 h-4"></i>
                </span>
                <h4 class="font-bold text-sm text-white">${sub.label}</h4>
              </div>
              <button type="button" onclick="setAnalogSubCategory('${sub.id}'); closeAnalogGuideModal();" class="text-xs px-2.5 py-1 rounded-lg bg-cyan-600/30 hover:bg-cyan-600 text-cyan-200 transition font-medium">
                Lọc (${subParts.length})
              </button>
            </div>
            <p class="text-xs text-slate-300">${sub.desc}</p>
            <div class="mt-1 flex flex-wrap gap-1.5 items-center">
              ${chipPills || '<span class="text-[11px] text-slate-500 italic">Chưa có chip nào trong kho</span>'}
            </div>
          </div>
        `;
      });

      modal.innerHTML = `
        <div class="bg-slate-900 border border-cyan-500/40 rounded-2xl w-full max-w-3xl max-h-[85vh] flex flex-col shadow-2xl overflow-hidden">
          <div class="p-4 border-b border-slate-800 flex items-center justify-between bg-cyan-950/40">
            <div class="flex items-center gap-2.5">
              <div class="w-9 h-9 rounded-xl bg-cyan-500/20 text-cyan-400 flex items-center justify-center">
                <i data-lucide="activity" class="w-5 h-5"></i>
              </div>
              <div>
                <h3 class="font-bold text-base text-white">Cẩm Nang & Phân Loại Analog / Op-Amp</h3>
                <p class="text-xs text-cyan-300/80">Kho lưu trữ 8 nhóm IC chuyên sâu • Tự động nhận diện 126+ IC Analog</p>
              </div>
            </div>
            <button type="button" onclick="closeAnalogGuideModal()" class="w-8 h-8 rounded-lg bg-slate-800 text-slate-400 hover:text-white flex items-center justify-center hover:bg-slate-700">
              <i data-lucide="x" class="w-4 h-4"></i>
            </button>
          </div>

          <div class="p-4 overflow-y-auto no-scrollbar grid grid-cols-1 md:grid-cols-2 gap-3">
            ${cardsHtml}
          </div>

          <div class="p-3 border-t border-slate-800 bg-slate-950/80 flex items-center justify-between text-xs text-slate-400">
            <span>💡 Bấm <b>Lọc</b> trên từng nhóm để xem ngay các IC thuộc nhóm đó. Bấm <b>ESC</b> để đóng nhanh.</span>
            <button type="button" onclick="closeAnalogGuideModal()" class="px-4 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-white font-medium">Đóng</button>
          </div>
        </div>
      `;

      modal.classList.remove('hidden');
      if (window.lucide) lucide.createIcons();
    }

    function closeAnalogGuideModal() {
      const modal = document.getElementById('analogGuideModal');
      if (modal) modal.classList.add('hidden');
    }



    // =========================================================================
    // FEATURE 2: BẢNG THÀNH TÍCH SƯU TẦM IC HỌ 74 (ACHIEVEMENT / POKEDEX GRID)
    // =========================================================================

    const STANDARD_74_CATALOG = [

      // --- CỔNG LOGIC ---
      { code: '00', name: '7400', subCat: 'Cổng Logic', title: '4 cổng NAND 2 ngõ vào', desc: '4 cổng NAND 2 ngõ vào', pkg: 'DIP-14' },
      { code: '01', name: '7401', subCat: 'Cổng Logic', title: '4 cổng NAND 2 ngõ vào, ngõ ra cực thu hở', desc: '4 cổng NAND 2 ngõ vào, ngõ ra cực thu hở', pkg: 'DIP-14' },
      { code: '02', name: '7402', subCat: 'Cổng Logic', title: '4 cổng NOR 2 ngõ vào', desc: '4 cổng NOR 2 ngõ vào', pkg: 'DIP-14' },
      { code: '03', name: '7403', subCat: 'Cổng Logic', title: '4 cổng NAND 2 ngõ vào, ngõ ra cực thu hở', desc: '4 cổng NAND 2 ngõ vào, ngõ ra cực thu hở', pkg: 'DIP-14' },
      { code: '04', name: '7404', subCat: 'Cổng Logic', title: '6 cổng đảo NOT độc lập', desc: '6 cổng đảo NOT độc lập', pkg: 'DIP-14' },
      { code: '05', name: '7405', subCat: 'Cổng Logic', title: '6 cổng đảo NOT, ngõ ra cực thu hở', desc: '6 cổng đảo NOT, ngõ ra cực thu hở', pkg: 'DIP-14' },
      { code: '08', name: '7408', subCat: 'Cổng Logic', title: '4 cổng AND 2 ngõ vào', desc: '4 cổng AND 2 ngõ vào', pkg: 'DIP-14' },
      { code: '09', name: '7409', subCat: 'Cổng Logic', title: '4 cổng AND 2 ngõ vào, ngõ ra cực thu hở', desc: '4 cổng AND 2 ngõ vào, ngõ ra cực thu hở', pkg: 'DIP-14' },
      { code: '10', name: '7410', subCat: 'Cổng Logic', title: '3 cổng NAND 3 ngõ vào', desc: '3 cổng NAND 3 ngõ vào', pkg: 'DIP-14' },
      { code: '11', name: '7411', subCat: 'Cổng Logic', title: '3 cổng AND 3 ngõ vào', desc: '3 cổng AND 3 ngõ vào', pkg: 'DIP-14' },
      { code: '12', name: '7412', subCat: 'Cổng Logic', title: '3 cổng NAND 3 ngõ vào, ngõ ra cực thu hở', desc: '3 cổng NAND 3 ngõ vào, ngõ ra cực thu hở', pkg: 'DIP-14' },
      { code: '15', name: '7415', subCat: 'Cổng Logic', title: '3 cổng AND 3 ngõ vào, ngõ ra cực thu hở', desc: '3 cổng AND 3 ngõ vào, ngõ ra cực thu hở', pkg: 'DIP-14' },
      { code: '20', name: '7420', subCat: 'Cổng Logic', title: '2 cổng NAND 4 ngõ vào', desc: '2 cổng NAND 4 ngõ vào', pkg: 'DIP-14' },
      { code: '21', name: '7421', subCat: 'Cổng Logic', title: '2 cổng AND 4 ngõ vào', desc: '2 cổng AND 4 ngõ vào', pkg: 'DIP-14' },
      { code: '22', name: '7422', subCat: 'Cổng Logic', title: '2 cổng NAND 4 ngõ vào, ngõ ra cực thu hở', desc: '2 cổng NAND 4 ngõ vào, ngõ ra cực thu hở', pkg: 'DIP-14' },
      { code: '23', name: '7423', subCat: 'Cổng Logic', title: '2 cổng NOR 4 ngõ vào mở rộng được', desc: '2 cổng NOR 4 ngõ vào mở rộng được, có chân Strobe', pkg: 'DIP-14' },
      { code: '25', name: '7425', subCat: 'Cổng Logic', title: '2 cổng NOR 4 ngõ vào, có chân Strobe', desc: '2 cổng NOR 4 ngõ vào, có chân Strobe', pkg: 'DIP-14' },
      { code: '26', name: '7426', subCat: 'Cổng Logic', title: '4 cổng NAND 2 ngõ vào', desc: '4 cổng NAND 2 ngõ vào, ngõ ra cực thu hở chịu áp 15V', pkg: 'DIP-14' },
      { code: '27', name: '7427', subCat: 'Cổng Logic', title: '3 cổng NOR 3 ngõ vào', desc: '3 cổng NOR 3 ngõ vào', pkg: 'DIP-14' },
      { code: '30', name: '7430', subCat: 'Cổng Logic', title: '1 cổng NAND 8 ngõ vào', desc: '1 cổng NAND 8 ngõ vào', pkg: 'DIP-14' },
      { code: '31', name: '7431', subCat: 'Cổng Logic', title: '6 phần tử tạo trễ', desc: '6 phần tử tạo trễ', pkg: 'DIP-14' },
      { code: '32', name: '7432', subCat: 'Cổng Logic', title: '4 cổng OR 2 ngõ vào', desc: '4 cổng OR 2 ngõ vào', pkg: 'DIP-14' },
      { code: '34', name: '7434', subCat: 'Cổng Logic', title: '6 bộ đệm không đảo', desc: '6 bộ đệm không đảo', pkg: 'DIP-14' },
      { code: '35', name: '7435', subCat: 'Cổng Logic', title: '6 bộ đệm không đảo, ngõ ra cực thu hở', desc: '6 bộ đệm không đảo, ngõ ra cực thu hở', pkg: 'DIP-14' },
      { code: '36', name: '7436', subCat: 'Cổng Logic', title: '4 cổng NOR 2 ngõ vào', desc: '4 cổng NOR 2 ngõ vào (sơ đồ chân khác 7402)', pkg: 'DIP-14' },
      { code: '50', name: '7450', subCat: 'Cổng Logic', title: '2 cổng AND-OR-NOT 2-nhánh 2 ngõ vào', desc: '2 cổng AND-OR-NOT 2-nhánh 2 ngõ vào (1 cổng mở rộng được)', pkg: 'DIP-14' },
      { code: '51', name: '7451', subCat: 'Cổng Logic', title: '2 cổng AND-OR-NOT 2-nhánh 2 ngõ vào', desc: '2 cổng AND-OR-NOT 2-nhánh 2 ngõ vào', pkg: 'DIP-14' },
      { code: '52', name: '7452', subCat: 'Cổng Logic', title: 'Cổng AND-OR 4-nhánh 2 ngõ vào', desc: 'Cổng AND-OR 4-nhánh 2 ngõ vào (mở rộng được)', pkg: 'DIP-14' },
      { code: '53', name: '7453', subCat: 'Cổng Logic', title: 'Cổng AND-OR-NOT 4-nhánh 2 ngõ vào', desc: 'Cổng AND-OR-NOT 4-nhánh 2 ngõ vào (mở rộng được)', pkg: 'DIP-14' },
      { code: '54', name: '7454', subCat: 'Cổng Logic', title: 'Cổng logic AND-OR-NOT 3-2-2-3 ngõ vào', desc: 'Cổng logic AND-OR-NOT 3-2-2-3 ngõ vào', pkg: 'DIP-14' },
      { code: '55', name: '7455', subCat: 'Cổng Logic', title: 'Cổng AND-OR-NOT 2-nhánh 4 ngõ vào', desc: 'Cổng AND-OR-NOT 2-nhánh 4 ngõ vào (bản 74H mở rộng được)', pkg: 'DIP-14' },
      { code: '58', name: '7458', subCat: 'Cổng Logic', title: 'Cổng logic kết hợp AND-OR 2 và 3 ngõ vào', desc: 'Cổng logic kết hợp AND-OR 2 và 3 ngõ vào', pkg: 'DIP-14' },
      { code: '59', name: '7459', subCat: 'Cổng Logic', title: 'Cổng logic kết hợp AND-OR-NOT 2 và 3 ngõ vào', desc: 'Cổng logic kết hợp AND-OR-NOT 2 và 3 ngõ vào', pkg: 'DIP-14' },
      { code: '60', name: '7460', subCat: 'Cổng Logic', title: '2 mạch mở rộng 4 ngõ vào', desc: '2 mạch mở rộng 4 ngõ vào', pkg: 'DIP-14' },
      { code: '61', name: '7461', subCat: 'Cổng Logic', title: '3 mạch mở rộng 3 ngõ vào', desc: '3 mạch mở rộng 3 ngõ vào', pkg: 'DIP-14' },
      { code: '62', name: '7462', subCat: 'Cổng Logic', title: 'Cổng mở rộng AND-OR 3-2-2-3 ngõ vào', desc: 'Cổng mở rộng AND-OR 3-2-2-3 ngõ vào', pkg: 'DIP-14' },
      { code: '63', name: '7463', subCat: 'Cổng Logic', title: '6 cổng giao tiếp cảm biến dòng điện', desc: '6 cổng giao tiếp cảm biến dòng điện', pkg: 'DIP-14' },
      { code: '64', name: '7464', subCat: 'Cổng Logic', title: 'Cổng logic AND-OR-NOT 4-2-3-2 ngõ vào', desc: 'Cổng logic AND-OR-NOT 4-2-3-2 ngõ vào', pkg: 'DIP-14' },
      { code: '65', name: '7465', subCat: 'Cổng Logic', title: 'Cổng AND-OR-NOT 4-2-3-2 ngõ vào', desc: 'Cổng AND-OR-NOT 4-2-3-2 ngõ vào, ngõ ra cực thu hở', pkg: 'DIP-14' },
      { code: '81', name: '7481', subCat: 'Cổng Logic', title: 'Bộ nhớ RAM 16-bit', desc: 'Bộ nhớ RAM 16-bit', pkg: 'DIP-16' },
      { code: '84', name: '7484', subCat: 'Cổng Logic', title: 'Bộ nhớ RAM 16-bit', desc: 'Bộ nhớ RAM 16-bit', pkg: 'DIP-16' },
      { code: '86', name: '7486', subCat: 'Cổng Logic', title: '4 cổng XOR 2 ngõ vào', desc: '4 cổng XOR 2 ngõ vào', pkg: 'DIP-14' },
      { code: '87', name: '7487', subCat: 'Cổng Logic', title: 'Phần tử 4-bit xuất thật / bù / mức 0 / mức 1', desc: 'Phần tử 4-bit xuất thật / bù / mức 0 / mức 1', pkg: 'DIP-16' },
      { code: '88', name: '7488', subCat: 'Cổng Logic', title: 'Bộ nhớ chỉ đọc 256-bit', desc: 'Bộ nhớ chỉ đọc (ROM) 256-bit', pkg: 'DIP-14' },
      { code: '89', name: '7489', subCat: 'Cổng Logic', title: 'Bộ nhớ RAM 64-bit', desc: 'Bộ nhớ RAM 64-bit', pkg: 'DIP-16' },
      { code: '120', name: '74120', subCat: 'Cổng Logic', title: 'Bộ đồng bộ hóa / lái xung kép', desc: 'Bộ đồng bộ hóa / lái xung kép', pkg: 'DIP-14' },
      { code: '133', name: '74133', subCat: 'Cổng Logic', title: '1 cổng NAND 13 ngõ vào', desc: '1 cổng NAND 13 ngõ vào', pkg: 'DIP-14' },
      { code: '134', name: '74134', subCat: 'Cổng Logic', title: '1 cổng NAND 12 ngõ vào, ngõ ra 3 trạng thái', desc: '1 cổng NAND 12 ngõ vào, ngõ ra 3 trạng thái', pkg: 'DIP-14' },
      { code: '135', name: '74135', subCat: 'Cổng Logic', title: '4 cổng logic XOR/NOR', desc: '4 cổng logic XOR/NOR', pkg: 'DIP-14' },
      { code: '136', name: '74136', subCat: 'Cổng Logic', title: '4 cổng XOR 2 ngõ vào, ngõ ra cực thu hở', desc: '4 cổng XOR 2 ngõ vào, ngõ ra cực thu hở', pkg: 'DIP-14' },
      { code: '182', name: '74182', subCat: 'Cổng Logic', title: 'Bộ tạo bit nhớ truyền nhanh', desc: 'Bộ tạo bit nhớ truyền nhanh (Look-Ahead Carry)', pkg: 'DIP-14' },
      { code: '184', name: '74184', subCat: 'Cổng Logic', title: 'Bộ chuyển đổi BCD sang nhị phân', desc: 'Bộ chuyển đổi BCD sang nhị phân', pkg: 'DIP-16' },
      { code: '185', name: '74185', subCat: 'Cổng Logic', title: 'Bộ chuyển đổi nhị phân 6-bit sang BCD', desc: 'Bộ chuyển đổi nhị phân 6-bit sang BCD', pkg: 'DIP-16' },
      { code: '186', name: '74186', subCat: 'Cổng Logic', title: 'Bộ nhớ chỉ đọc 512-bit, ngõ ra cực thu hở', desc: 'Bộ nhớ chỉ đọc (ROM) 512-bit (64x8), ngõ ra cực thu hở', pkg: 'DIP-14' },
      { code: '187', name: '74187', subCat: 'Cổng Logic', title: 'Bộ nhớ chỉ đọc 1024-bit, ngõ ra cực thu hở', desc: 'Bộ nhớ chỉ đọc (ROM) 1024-bit (256x4), ngõ ra cực thu hở', pkg: 'DIP-24' },
      { code: '188', name: '74188', subCat: 'Cổng Logic', title: 'Bộ nhớ chỉ đọc lập trình được 256-bit', desc: 'Bộ nhớ chỉ đọc lập trình được (PROM) 256-bit (32x8), ngõ ra cực thu hở', pkg: 'DIP-14' },
      { code: '189', name: '74189', subCat: 'Cổng Logic', title: 'Bộ nhớ RAM 64-bit, ngõ ra đảo 3 trạng thái', desc: 'Bộ nhớ RAM 64-bit (16x4), ngõ ra đảo 3 trạng thái', pkg: 'DIP-16' },
      { code: '200', name: '74200', subCat: 'Cổng Logic', title: 'Bộ nhớ RAM 256-bit, ngõ ra 3 trạng thái', desc: 'Bộ nhớ RAM 256-bit, ngõ ra 3 trạng thái', pkg: 'DIP-14' },
      { code: '201', name: '74201', subCat: 'Cổng Logic', title: 'Bộ nhớ RAM 256-bit, ngõ ra 3 trạng thái', desc: 'Bộ nhớ RAM 256-bit (256x1), ngõ ra 3 trạng thái', pkg: 'DIP-14' },
      { code: '206', name: '74206', subCat: 'Cổng Logic', title: 'Bộ nhớ RAM 256-bit, ngõ ra cực thu hở', desc: 'Bộ nhớ RAM 256-bit, ngõ ra cực thu hở', pkg: 'DIP-14' },
      { code: '209', name: '74209', subCat: 'Cổng Logic', title: 'Bộ nhớ RAM 1024-bit, ngõ ra 3 trạng thái', desc: 'Bộ nhớ RAM 1024-bit (1024x1), ngõ ra 3 trạng thái', pkg: 'DIP-24' },
      { code: '219', name: '74219', subCat: 'Cổng Logic', title: 'Bộ nhớ RAM 64-bit', desc: 'Bộ nhớ RAM 64-bit (16x4), ngõ ra không đảo 3 trạng thái', pkg: 'DIP-16' },
      { code: '260', name: '74260', subCat: 'Cổng Logic', title: '2 cổng NOR 5 ngõ vào', desc: '2 cổng NOR 5 ngõ vào', pkg: 'DIP-14' },
      { code: '264', name: '74264', subCat: 'Cổng Logic', title: 'Bộ tạo bit nhớ truyền nhanh', desc: 'Bộ tạo bit nhớ truyền nhanh (Look-Ahead Carry)', pkg: 'DIP-14' },
      { code: '265', name: '74265', subCat: 'Cổng Logic', title: '4 phần tử ngõ ra bù', desc: '4 phần tử ngõ ra bù', pkg: 'DIP-14' },
      { code: '266', name: '74266', subCat: 'Cổng Logic', title: '4 cổng XNOR 2 ngõ vào, ngõ ra cực thu hở', desc: '4 cổng XNOR 2 ngõ vào, ngõ ra cực thu hở', pkg: 'DIP-14' },
      { code: '270', name: '74270', subCat: 'Cổng Logic', title: 'Bộ nhớ chỉ đọc 2048-bit, ngõ ra cực thu hở', desc: 'Bộ nhớ chỉ đọc (ROM) 2048-bit (512x4), ngõ ra cực thu hở', pkg: 'DIP-20' },
      { code: '271', name: '74271', subCat: 'Cổng Logic', title: 'Bộ nhớ chỉ đọc 2048-bit, ngõ ra cực thu hở', desc: 'Bộ nhớ chỉ đọc (ROM) 2048-bit (256x8), ngõ ra cực thu hở', pkg: 'DIP-20' },
      { code: '275', name: '74275', subCat: 'Cổng Logic', title: 'Mạch cây Wallace 7-bit', desc: 'Mạch cây Wallace 7-bit', pkg: 'DIP-14' },
      { code: '281', name: '74281', subCat: 'Cổng Logic', title: 'Bộ tích lũy nhị phân song song 4-bit', desc: 'Bộ tích lũy nhị phân song song 4-bit', pkg: 'DIP-16' },
      { code: '282', name: '74282', subCat: 'Cổng Logic', title: 'Bộ tạo bit nhớ truyền nhanh có chọn ngõ...', desc: 'Bộ tạo bit nhớ truyền nhanh có chọn ngõ vào nhớ', pkg: 'DIP-14' },
      { code: '287', name: '74287', subCat: 'Cổng Logic', title: 'Bộ nhớ chỉ đọc lập trình được 1024-bit', desc: 'Bộ nhớ chỉ đọc lập trình được (PROM) 1024-bit (256x4), ngõ ra 3 trạng thái', pkg: 'DIP-24' },
      { code: '288', name: '74288', subCat: 'Cổng Logic', title: 'Bộ nhớ chỉ đọc lập trình được 256-bit', desc: 'Bộ nhớ chỉ đọc lập trình được (PROM) 256-bit (32x8), ngõ ra 3 trạng thái', pkg: 'DIP-14' },
      { code: '289', name: '74289', subCat: 'Cổng Logic', title: 'Bộ nhớ RAM 64-bit, ngõ ra cực thu hở', desc: 'Bộ nhớ RAM 64-bit (16x4), ngõ ra cực thu hở', pkg: 'DIP-16' },
      { code: '297', name: '74297', subCat: 'Cổng Logic', title: 'Bộ lọc vòng khóa pha kỹ thuật số', desc: 'Bộ lọc vòng khóa pha (PLL) kỹ thuật số', pkg: 'DIP-14' },
      { code: '301', name: '74301', subCat: 'Cổng Logic', title: 'Bộ nhớ RAM 256-bit, ngõ ra cực thu hở', desc: 'Bộ nhớ RAM 256-bit (256x1), ngõ ra cực thu hở', pkg: 'DIP-14' },
      { code: '309', name: '74309', subCat: 'Cổng Logic', title: 'Bộ nhớ RAM 1024-bit, ngõ ra cực thu hở', desc: 'Bộ nhớ RAM 1024-bit (1024x1), ngõ ra cực thu hở', pkg: 'DIP-24' },
      { code: '314', name: '74314', subCat: 'Cổng Logic', title: 'Bộ nhớ RAM 1024-bit', desc: 'Bộ nhớ RAM 1024-bit', pkg: 'DIP-24' },
      { code: '319', name: '74319', subCat: 'Cổng Logic', title: 'Bộ nhớ RAM 64-bit, ngõ ra cực thu hở', desc: 'Bộ nhớ RAM 64-bit (16x4), ngõ ra cực thu hở', pkg: 'DIP-16' },
      { code: '350', name: '74350', subCat: 'Cổng Logic', title: 'Bộ dịch bit 4-bit, ngõ ra 3 trạng thái', desc: 'Bộ dịch bit 4-bit, ngõ ra 3 trạng thái', pkg: 'DIP-16' },
      { code: '361', name: '74361', subCat: 'Cổng Logic', title: 'Bộ tạo xung định thời chức năng cho bộ...', desc: 'Bộ tạo xung định thời chức năng cho bộ nhớ từ bọt (bubble memory)', pkg: 'DIP-14' },
      { code: '362', name: '74362', subCat: 'Cổng Logic', title: 'Bộ tạo / lái xung clock 4 pha', desc: 'Bộ tạo / lái xung clock 4 pha', pkg: 'DIP-14' },
      { code: '370', name: '74370', subCat: 'Cổng Logic', title: 'Bộ nhớ chỉ đọc 2048-bit, ngõ ra 3 trạng thái', desc: 'Bộ nhớ chỉ đọc (ROM) 2048-bit (512x4), ngõ ra 3 trạng thái', pkg: 'DIP-20' },
      { code: '371', name: '74371', subCat: 'Cổng Logic', title: 'Bộ nhớ chỉ đọc 2048-bit, ngõ ra 3 trạng thái', desc: 'Bộ nhớ chỉ đọc (ROM) 2048-bit (256x8), ngõ ra 3 trạng thái', pkg: 'DIP-20' },
      { code: '386', name: '74386', subCat: 'Cổng Logic', title: '4 cổng XOR 2 ngõ vào', desc: '4 cổng XOR 2 ngõ vào', pkg: 'DIP-14' },
      { code: '387', name: '74387', subCat: 'Cổng Logic', title: 'Bộ nhớ chỉ đọc lập trình được 1024-bit', desc: 'Bộ nhớ chỉ đọc lập trình được (PROM) 1024-bit (256x4), ngõ ra cực thu hở', pkg: 'DIP-24' },
      { code: '424', name: '74424', subCat: 'Cổng Logic', title: 'Bộ tạo / lái xung clock 2 pha', desc: 'Bộ tạo / lái xung clock 2 pha', pkg: 'DIP-14' },
      { code: '425', name: '74425', subCat: 'Cổng Logic', title: '4 cổng logic ngõ ra 3 trạng thái', desc: '4 cổng logic ngõ ra 3 trạng thái, chân cho phép tích cực mức thấp', pkg: 'DIP-14' },
      { code: '426', name: '74426', subCat: 'Cổng Logic', title: '4 cổng logic ngõ ra 3 trạng thái', desc: '4 cổng logic ngõ ra 3 trạng thái, chân cho phép tích cực mức cao', pkg: 'DIP-14' },
      { code: '428', name: '74428', subCat: 'Cổng Logic', title: 'IC điều khiển hệ thống cho CPU 8080A', desc: 'IC điều khiển hệ thống cho CPU 8080A', pkg: 'DIP-14' },
      { code: '438', name: '74438', subCat: 'Cổng Logic', title: 'IC điều khiển hệ thống cho CPU 8080A', desc: 'IC điều khiển hệ thống cho CPU 8080A', pkg: 'DIP-14' },
      { code: '460', name: '74460', subCat: 'Cổng Logic', title: 'Công tắc chuyển mạch truyền bus', desc: 'Công tắc chuyển mạch truyền bus', pkg: 'DIP-14' },
      { code: '462', name: '74462', subCat: 'Cổng Logic', title: 'Bộ phát liên kết cáp quang', desc: 'Bộ phát liên kết cáp quang', pkg: 'DIP-14' },
      { code: '463', name: '74463', subCat: 'Cổng Logic', title: 'Bộ thu liên kết cáp quang', desc: 'Bộ thu liên kết cáp quang', pkg: 'DIP-14' },
      { code: '470', name: '74470', subCat: 'Cổng Logic', title: 'Bộ nhớ chỉ đọc lập trình được 2048-bit', desc: 'Bộ nhớ chỉ đọc lập trình được (PROM) 2048-bit (256x8), ngõ ra cực thu hở', pkg: 'DIP-20' },
      { code: '471', name: '74471', subCat: 'Cổng Logic', title: 'Bộ nhớ chỉ đọc lập trình được 2048-bit', desc: 'Bộ nhớ chỉ đọc lập trình được (PROM) 2048-bit (256x8), ngõ ra 3 trạng thái', pkg: 'DIP-20' },
      { code: '472', name: '74472', subCat: 'Cổng Logic', title: 'Bộ nhớ chỉ đọc lập trình được', desc: 'Bộ nhớ chỉ đọc lập trình được (PROM), ngõ ra cực thu hở', pkg: 'DIP-14' },
      { code: '473', name: '74473', subCat: 'Cổng Logic', title: 'Bộ nhớ chỉ đọc lập trình được', desc: 'Bộ nhớ chỉ đọc lập trình được (PROM), ngõ ra 3 trạng thái', pkg: 'DIP-14' },
      { code: '474', name: '74474', subCat: 'Cổng Logic', title: 'Bộ nhớ chỉ đọc lập trình được', desc: 'Bộ nhớ chỉ đọc lập trình được (PROM), ngõ ra cực thu hở', pkg: 'DIP-14' },
      { code: '475', name: '74475', subCat: 'Cổng Logic', title: 'Bộ nhớ chỉ đọc lập trình được', desc: 'Bộ nhớ chỉ đọc lập trình được (PROM), ngõ ra 3 trạng thái', pkg: 'DIP-14' },
      { code: '481', name: '74481', subCat: 'Cổng Logic', title: 'Phần tử xử lý lát cắt 4-bit ghép tầng được', desc: 'Phần tử xử lý lát cắt (bit-slice) 4-bit ghép tầng được', pkg: 'DIP-16' },
      { code: '482', name: '74482', subCat: 'Cổng Logic', title: 'Phần tử điều khiển lát cắt 4-bit mở rộng...', desc: 'Phần tử điều khiển lát cắt 4-bit mở rộng được', pkg: 'DIP-16' },
      { code: '484', name: '74484', subCat: 'Cổng Logic', title: 'Bộ chuyển đổi BCD sang nhị phân', desc: 'Bộ chuyển đổi BCD sang nhị phân', pkg: 'DIP-16' },
      { code: '485', name: '74485', subCat: 'Cổng Logic', title: 'Bộ chuyển đổi nhị phân sang BCD', desc: 'Bộ chuyển đổi nhị phân sang BCD', pkg: 'DIP-16' },
      { code: '600', name: '74600', subCat: 'Cổng Logic', title: 'Bộ điều khiển làm tươi DRAM cho DRAM 4K/16K', desc: 'Bộ điều khiển làm tươi DRAM (chế độ trong suốt và burst) cho DRAM 4K/16K', pkg: 'DIP-14' },
      { code: '601', name: '74601', subCat: 'Cổng Logic', title: 'Bộ điều khiển làm tươi DRAM cho DRAM 64K', desc: 'Bộ điều khiển làm tươi DRAM (chế độ trong suốt và burst) cho DRAM 64K', pkg: 'DIP-14' },
      { code: '602', name: '74602', subCat: 'Cổng Logic', title: 'Bộ điều khiển làm tươi DRAM cho DRAM 4K/16K', desc: 'Bộ điều khiển làm tươi DRAM (chế độ cycle steal và burst) cho DRAM 4K/16K', pkg: 'DIP-14' },
      { code: '603', name: '74603', subCat: 'Cổng Logic', title: 'Bộ điều khiển làm tươi DRAM cho DRAM 64K', desc: 'Bộ điều khiển làm tươi DRAM (chế độ cycle steal và burst) cho DRAM 64K', pkg: 'DIP-14' },
      { code: '608', name: '74608', subCat: 'Cổng Logic', title: 'Bộ điều khiển chu kỳ bộ nhớ', desc: 'Bộ điều khiển chu kỳ bộ nhớ', pkg: 'DIP-14' },
      { code: '612', name: '74612', subCat: 'Cổng Logic', title: 'Bộ ánh xạ địa chỉ bộ nhớ', desc: 'Bộ ánh xạ địa chỉ bộ nhớ, ngõ ra 3 trạng thái', pkg: 'DIP-14' },
      { code: '613', name: '74613', subCat: 'Cổng Logic', title: 'Bộ ánh xạ địa chỉ bộ nhớ, ngõ ra cực thu hở', desc: 'Bộ ánh xạ địa chỉ bộ nhớ, ngõ ra cực thu hở', pkg: 'DIP-14' },
      { code: '630', name: '74630', subCat: 'Cổng Logic', title: 'Bộ phát hiện và sửa lỗi 16-bit', desc: 'Bộ phát hiện và sửa lỗi (EDAC) 16-bit, ngõ ra 3 trạng thái', pkg: 'DIP-16' },
      { code: '631', name: '74631', subCat: 'Cổng Logic', title: 'Bộ phát hiện và sửa lỗi 16-bit', desc: 'Bộ phát hiện và sửa lỗi (EDAC) 16-bit, ngõ ra cực thu hở', pkg: 'DIP-16' },
      { code: '632', name: '74632', subCat: 'Cổng Logic', title: 'Mạch phát hiện và sửa lỗi song song 32-bit', desc: 'Mạch phát hiện và sửa lỗi song song 32-bit, ngõ ra 3 trạng thái, ghi theo byte', pkg: 'DIP-14' },
      { code: '633', name: '74633', subCat: 'Cổng Logic', title: 'Mạch phát hiện và sửa lỗi song song 32-bit', desc: 'Mạch phát hiện và sửa lỗi song song 32-bit, ngõ ra cực thu hở, ghi theo byte', pkg: 'DIP-14' },
      { code: '634', name: '74634', subCat: 'Cổng Logic', title: 'Mạch phát hiện và sửa lỗi song song 32-bit', desc: 'Mạch phát hiện và sửa lỗi song song 32-bit, ngõ ra 3 trạng thái', pkg: 'DIP-14' },
      { code: '635', name: '74635', subCat: 'Cổng Logic', title: 'Mạch phát hiện và sửa lỗi song song 32-bit', desc: 'Mạch phát hiện và sửa lỗi song song 32-bit, ngõ ra cực thu hở', pkg: 'DIP-14' },
      { code: '681', name: '74681', subCat: 'Cổng Logic', title: 'Bộ tích lũy nhị phân song song 4-bit', desc: 'Bộ tích lũy nhị phân song song 4-bit', pkg: 'DIP-16' },
      { code: '790', name: '74790', subCat: 'Cổng Logic', title: 'Mạch phát hiện và sửa lỗi', desc: 'Mạch phát hiện và sửa lỗi (EDAC)', pkg: 'DIP-14' },
      { code: '804', name: '74804', subCat: 'Cổng Logic', title: '6 mạch lái NAND 2 ngõ vào', desc: '6 mạch lái NAND 2 ngõ vào', pkg: 'DIP-14' },
      { code: '805', name: '74805', subCat: 'Cổng Logic', title: '6 mạch lái NOR 2 ngõ vào', desc: '6 mạch lái NOR 2 ngõ vào', pkg: 'DIP-14' },
      { code: '808', name: '74808', subCat: 'Cổng Logic', title: '6 mạch lái AND 2 ngõ vào', desc: '6 mạch lái AND 2 ngõ vào', pkg: 'DIP-14' },
      { code: '832', name: '74832', subCat: 'Cổng Logic', title: '6 mạch lái OR 2 ngõ vào', desc: '6 mạch lái OR 2 ngõ vào', pkg: 'DIP-14' },
      { code: '882', name: '74882', subCat: 'Cổng Logic', title: 'Bộ tạo bit nhớ truyền nhanh 32-bit', desc: 'Bộ tạo bit nhớ truyền nhanh 32-bit (Look-Ahead Carry)', pkg: 'DIP-14' },
      { code: '888', name: '74888', subCat: 'Cổng Logic', title: 'Bộ xử lý lát cắt 8-bit', desc: 'Bộ xử lý lát cắt (bit-slice) 8-bit', pkg: 'DIP-20' },
      { code: '908', name: '74908', subCat: 'Cổng Logic', title: 'Bộ lái relay CMOS kép chịu áp 30V', desc: 'Bộ lái relay CMOS kép chịu áp 30V', pkg: 'DIP-14' },
      { code: '910', name: '74910', subCat: 'Cổng Logic', title: 'Bộ nhớ RAM tĩnh CMOS 256x1', desc: 'Bộ nhớ RAM tĩnh CMOS (SRAM) 256x1', pkg: 'DIP-14' },
      { code: '911', name: '74911', subCat: 'Cổng Logic', title: 'Bộ điều khiển hiển thị 4 chữ số mở rộng được', desc: 'Bộ điều khiển hiển thị 4 chữ số mở rộng được', pkg: 'DIP-14' },
      { code: '912', name: '74912', subCat: 'Cổng Logic', title: 'Bộ điều khiển và lái hiển thị BCD 6 chữ số', desc: 'Bộ điều khiển và lái hiển thị BCD 6 chữ số', pkg: 'DIP-16' },
      { code: '917', name: '74917', subCat: 'Cổng Logic', title: 'Bộ điều khiển và lái hiển thị Hex 6 chữ số', desc: 'Bộ điều khiển và lái hiển thị Hex 6 chữ số', pkg: 'DIP-14' },
      { code: '918', name: '74918', subCat: 'Cổng Logic', title: 'Bộ lái relay CMOS kép chịu áp 30V', desc: 'Bộ lái relay CMOS kép chịu áp 30V', pkg: 'DIP-14' },
      { code: '920', name: '74920', subCat: 'Cổng Logic', title: 'Bộ nhớ RAM tĩnh CMOS 256x4', desc: 'Bộ nhớ RAM tĩnh CMOS (SRAM) 256x4', pkg: 'DIP-14' },
      { code: '921', name: '74921', subCat: 'Cổng Logic', title: 'Bộ nhớ RAM tĩnh CMOS 256x4', desc: 'Bộ nhớ RAM tĩnh CMOS (SRAM) 256x4', pkg: 'DIP-14' },
      { code: '929', name: '74929', subCat: 'Cổng Logic', title: 'Bộ nhớ RAM tĩnh CMOS 1024x1', desc: 'Bộ nhớ RAM tĩnh CMOS (SRAM) 1024x1', pkg: 'DIP-14' },
      { code: '930', name: '74930', subCat: 'Cổng Logic', title: 'Bộ nhớ RAM tĩnh CMOS 1024x1', desc: 'Bộ nhớ RAM tĩnh CMOS (SRAM) 1024x1', pkg: 'DIP-14' },
      { code: '934', name: '74934', subCat: 'Cổng Logic', title: 'Bộ chuyển đổi ADC', desc: 'Bộ chuyển đổi ADC (=ADC0829, xem datasheet hãng NSC)', pkg: 'DIP-14' },
      { code: '935', name: '74935', subCat: 'Cổng Logic', title: 'IC hỗ trợ vôn kế số 3.5 chữ số cho LED 7...', desc: 'IC hỗ trợ vôn kế số (DVM) 3.5 chữ số cho LED 7 đoạn quét đa hợp', pkg: 'DIP-14' },
      { code: '936', name: '74936', subCat: 'Cổng Logic', title: 'IC hỗ trợ vôn kế số 3.75 chữ số cho LED...', desc: 'IC hỗ trợ vôn kế số (DVM) 3.75 chữ số cho LED 7 đoạn quét đa hợp', pkg: 'DIP-14' },
      { code: '937', name: '74937', subCat: 'Cổng Logic', title: 'Bộ chuyển đổi ADC', desc: 'Bộ chuyển đổi ADC (=ADC3511, xem datasheet hãng NSC)', pkg: 'DIP-14' },
      { code: '938', name: '74938', subCat: 'Cổng Logic', title: 'Bộ chuyển đổi ADC', desc: 'Bộ chuyển đổi ADC (=ADC3711, xem datasheet hãng NSC)', pkg: 'DIP-14' },
      { code: '948', name: '74948', subCat: 'Cổng Logic', title: 'Bộ chuyển đổi ADC 8-bit 16 kênh', desc: 'Bộ chuyển đổi ADC 8-bit 16 kênh (=ADC0816, xem datasheet hãng NSC)', pkg: 'DIP-14' },
      { code: '949', name: '74949', subCat: 'Cổng Logic', title: 'Bộ chuyển đổi ADC 8-bit 8 kênh', desc: 'Bộ chuyển đổi ADC 8-bit 8 kênh (=ADC0808, xem datasheet hãng NSC)', pkg: 'DIP-14' },
      { code: '2960', name: '742960', subCat: 'Cổng Logic', title: 'Mạch phát hiện và sửa lỗi', desc: 'Mạch phát hiện và sửa lỗi (EDAC)', pkg: 'DIP-14' },
      { code: '2968', name: '742968', subCat: 'Cổng Logic', title: 'Bộ điều khiển bộ nhớ động', desc: 'Bộ điều khiển bộ nhớ động (DRAM)', pkg: 'DIP-14' },
      { code: '2969', name: '742969', subCat: 'Cổng Logic', title: 'Bộ điều khiển định thời bộ nhớ dùng kèm...', desc: 'Bộ điều khiển định thời bộ nhớ dùng kèm mạch sửa lỗi EDAC', pkg: 'DIP-14' },
      { code: '2970', name: '742970', subCat: 'Cổng Logic', title: 'Bộ điều khiển định thời bộ nhớ không...', desc: 'Bộ điều khiển định thời bộ nhớ không dùng EDAC', pkg: 'DIP-14' },
      { code: '4002', name: '744002', subCat: 'Cổng Logic', title: '2 cổng NOR 4 ngõ vào', desc: '2 cổng NOR 4 ngõ vào', pkg: 'DIP-14' },
      { code: '4016', name: '744016', subCat: 'Cổng Logic', title: '4 công tắc song công', desc: '4 công tắc song công (Bilateral Switch)', pkg: 'DIP-14' },
      { code: '4066', name: '744066', subCat: 'Cổng Logic', title: '4 công tắc song công', desc: '4 công tắc song công (Bilateral Switch)', pkg: 'DIP-14' },
      { code: '4075', name: '744075', subCat: 'Cổng Logic', title: '3 cổng OR 3 ngõ vào', desc: '3 cổng OR 3 ngõ vào', pkg: 'DIP-14' },
      { code: '4078', name: '744078', subCat: 'Cổng Logic', title: '1 cổng OR/NOR 8 ngõ vào', desc: '1 cổng OR/NOR 8 ngõ vào', pkg: 'DIP-14' },
      { code: '4316', name: '744316', subCat: 'Cổng Logic', title: '4 công tắc Analog', desc: '4 công tắc Analog', pkg: 'DIP-14' },
      { code: '7266', name: '747266', subCat: 'Cổng Logic', title: '4 cổng XNOR 2 ngõ vào', desc: '4 cổng XNOR 2 ngõ vào', pkg: 'DIP-14' },

      // --- BỘ NHỚ & CHỐT ---
      { code: '70', name: '7470', subCat: 'Bộ Nhớ & Chốt', title: 'Flip-Flop J-K kích cạnh lên cổng AND có...', desc: 'Flip-Flop J-K kích cạnh lên cổng AND có Preset và Clear', pkg: 'DIP-14' },
      { code: '72', name: '7472', subCat: 'Bộ Nhớ & Chốt', title: 'Flip-Flop J-K master-slave cổng AND có...', desc: 'Flip-Flop J-K master-slave cổng AND có Preset và Clear', pkg: 'DIP-14' },
      { code: '73', name: '7473', subCat: 'Bộ Nhớ & Chốt', title: 'JK Flip-Flop kép có Reset', desc: 'JK Flip-Flop kép có Reset', pkg: 'DIP-14' },
      { code: '74', name: '7474', subCat: 'Bộ Nhớ & Chốt', title: 'D Flip-Flop kép có Set/Reset', desc: 'D Flip-Flop kép có Set/Reset', pkg: 'DIP-14' },
      { code: '75', name: '7475', subCat: 'Bộ Nhớ & Chốt', title: '4 chốt dữ liệu D hai trạng thái', desc: '4 chốt dữ liệu D hai trạng thái', pkg: 'DIP-16' },
      { code: '76', name: '7476', subCat: 'Bộ Nhớ & Chốt', title: 'JK Flip-Flop kép có Preset & Clear', desc: 'JK Flip-Flop kép có Preset & Clear', pkg: 'DIP-16' },
      { code: '77', name: '7477', subCat: 'Bộ Nhớ & Chốt', title: 'Bộ chốt lưỡng ổn 4-bit', desc: 'Bộ chốt lưỡng ổn 4-bit', pkg: 'DIP-16' },
      { code: '79', name: '7479', subCat: 'Bộ Nhớ & Chốt', title: '2 Flip-Flop kiểu D', desc: '2 Flip-Flop kiểu D', pkg: 'DIP-14' },
      { code: '98', name: '7498', subCat: 'Bộ Nhớ & Chốt', title: 'Bộ chọn dữ liệu / thanh ghi lưu trữ 4-bit', desc: 'Bộ chọn dữ liệu / thanh ghi lưu trữ 4-bit', pkg: 'DIP-16' },
      { code: '100', name: '74100', subCat: 'Bộ Nhớ & Chốt', title: '2 bộ chốt lưỡng ổn 4-bit', desc: '2 bộ chốt lưỡng ổn 4-bit', pkg: 'DIP-16' },
      { code: '101', name: '74101', subCat: 'Bộ Nhớ & Chốt', title: 'Flip-Flop J-K kích cạnh xuống cổng...', desc: 'Flip-Flop J-K kích cạnh xuống cổng AND-OR có Preset', pkg: 'DIP-14' },
      { code: '102', name: '74102', subCat: 'Bộ Nhớ & Chốt', title: 'Flip-Flop J-K kích cạnh xuống cổng AND...', desc: 'Flip-Flop J-K kích cạnh xuống cổng AND có Preset và Clear', pkg: 'DIP-14' },
      { code: '103', name: '74103', subCat: 'Bộ Nhớ & Chốt', title: '2 Flip-Flop J-K kích cạnh xuống', desc: '2 Flip-Flop J-K kích cạnh xuống, có chân xóa Clear', pkg: 'DIP-14' },
      { code: '104', name: '74104', subCat: 'Bộ Nhớ & Chốt', title: 'Flip-Flop J-K master-slave', desc: 'Flip-Flop J-K master-slave', pkg: 'DIP-14' },
      { code: '105', name: '74105', subCat: 'Bộ Nhớ & Chốt', title: 'Flip-Flop J-K master-slave', desc: 'Flip-Flop J-K master-slave', pkg: 'DIP-14' },
      { code: '106', name: '74106', subCat: 'Bộ Nhớ & Chốt', title: '2 Flip-Flop J-K kích cạnh xuống', desc: '2 Flip-Flop J-K kích cạnh xuống, có Preset và Clear', pkg: 'DIP-14' },
      { code: '107', name: '74107', subCat: 'Bộ Nhớ & Chốt', title: 'JK Flip-Flop kép ngõ vào Clear', desc: 'JK Flip-Flop kép ngõ vào Clear', pkg: 'DIP-14' },
      { code: '108', name: '74108', subCat: 'Bộ Nhớ & Chốt', title: '2 Flip-Flop J-K kích cạnh xuống có Preset', desc: '2 Flip-Flop J-K kích cạnh xuống có Preset, Clear chung và Clock chung', pkg: 'DIP-14' },
      { code: '109', name: '74109', subCat: 'Bộ Nhớ & Chốt', title: 'J-Not-K Flip-Flop kích cạnh dương', desc: 'J-Not-K Flip-Flop kích cạnh dương', pkg: 'DIP-16' },
      { code: '110', name: '74110', subCat: 'Bộ Nhớ & Chốt', title: 'Flip-Flop J-K master-slave cổng AND có...', desc: 'Flip-Flop J-K master-slave cổng AND có khóa dữ liệu', pkg: 'DIP-14' },
      { code: '111', name: '74111', subCat: 'Bộ Nhớ & Chốt', title: '2 Flip-Flop J-K master-slave có khóa dữ liệu', desc: '2 Flip-Flop J-K master-slave có khóa dữ liệu', pkg: 'DIP-14' },
      { code: '112', name: '74112', subCat: 'Bộ Nhớ & Chốt', title: 'JK Flip-Flop kích cạnh âm', desc: 'JK Flip-Flop kích cạnh âm', pkg: 'DIP-16' },
      { code: '113', name: '74113', subCat: 'Bộ Nhớ & Chốt', title: '2 Flip-Flop J-K kích cạnh xuống', desc: '2 Flip-Flop J-K kích cạnh xuống, có chân đặt trước Preset', pkg: 'DIP-14' },
      { code: '114', name: '74114', subCat: 'Bộ Nhớ & Chốt', title: '2 Flip-Flop J-K kích cạnh xuống có Preset', desc: '2 Flip-Flop J-K kích cạnh xuống có Preset, Clock chung và Clear chung', pkg: 'DIP-14' },
      { code: '116', name: '74116', subCat: 'Bộ Nhớ & Chốt', title: '2 bộ chốt 4-bit, có chân xóa Clear', desc: '2 bộ chốt 4-bit, có chân xóa Clear', pkg: 'DIP-16' },
      { code: '118', name: '74118', subCat: 'Bộ Nhớ & Chốt', title: '6 bộ chốt Set/Reset', desc: '6 bộ chốt Set/Reset (SR)', pkg: 'DIP-14' },
      { code: '119', name: '74119', subCat: 'Bộ Nhớ & Chốt', title: '6 bộ chốt Set/Reset', desc: '6 bộ chốt Set/Reset (SR)', pkg: 'DIP-14' },
      { code: '170', name: '74170', subCat: 'Bộ Nhớ & Chốt', title: 'Tập thanh ghi 4x4, ngõ ra cực thu hở', desc: 'Tập thanh ghi 4x4, ngõ ra cực thu hở', pkg: 'DIP-14' },
      { code: '171', name: '74171', subCat: 'Bộ Nhớ & Chốt', title: '4 Flip-Flop kiểu D, có chân xóa Clear', desc: '4 Flip-Flop kiểu D, có chân xóa Clear', pkg: 'DIP-14' },
      { code: '172', name: '74172', subCat: 'Bộ Nhớ & Chốt', title: 'Tập thanh ghi đa cổng 16-bit', desc: 'Tập thanh ghi đa cổng 16-bit, ngõ ra 3 trạng thái', pkg: 'DIP-16' },
      { code: '173', name: '74173', subCat: 'Bộ Nhớ & Chốt', title: 'Thanh ghi 4 D-FF ngõ ra 3 trạng thái', desc: 'Thanh ghi 4 D-FF ngõ ra 3 trạng thái', pkg: 'DIP-16' },
      { code: '174', name: '74174', subCat: 'Bộ Nhớ & Chốt', title: 'Thanh ghi 6 D-FF có Master Reset', desc: 'Thanh ghi 6 D-FF có Master Reset', pkg: 'DIP-16' },
      { code: '175', name: '74175', subCat: 'Bộ Nhớ & Chốt', title: 'Thanh ghi 4 D-FF có ngõ ra bù đảo', desc: 'Thanh ghi 4 D-FF có ngõ ra bù đảo', pkg: 'DIP-16' },
      { code: '222', name: '74222', subCat: 'Bộ Nhớ & Chốt', title: 'Bộ nhớ đệm FIFO đồng bộ 16x4', desc: 'Bộ nhớ đệm FIFO đồng bộ 16x4, ngõ ra 3 trạng thái', pkg: 'DIP-14' },
      { code: '224', name: '74224', subCat: 'Bộ Nhớ & Chốt', title: 'Bộ nhớ đệm FIFO đồng bộ 16x4', desc: 'Bộ nhớ đệm FIFO đồng bộ 16x4, ngõ ra 3 trạng thái', pkg: 'DIP-14' },
      { code: '225', name: '74225', subCat: 'Bộ Nhớ & Chốt', title: 'Bộ nhớ đệm FIFO bất đồng bộ 16x5', desc: 'Bộ nhớ đệm FIFO bất đồng bộ 16x5', pkg: 'DIP-14' },
      { code: '227', name: '74227', subCat: 'Bộ Nhớ & Chốt', title: 'Bộ nhớ đệm FIFO 64-bit', desc: 'Bộ nhớ đệm FIFO 64-bit (16x4)', pkg: 'DIP-16' },
      { code: '228', name: '74228', subCat: 'Bộ Nhớ & Chốt', title: 'Bộ nhớ đệm FIFO 64-bit, ngõ ra cực thu hở', desc: 'Bộ nhớ đệm FIFO 64-bit (16x4), ngõ ra cực thu hở', pkg: 'DIP-16' },
      { code: '255', name: '74255', subCat: 'Bộ Nhớ & Chốt', title: '2 bộ chốt định địa chỉ 4-bit', desc: '2 bộ chốt định địa chỉ 4-bit', pkg: 'DIP-16' },
      { code: '256', name: '74256', subCat: 'Bộ Nhớ & Chốt', title: '2 bộ chốt định địa chỉ 4-bit', desc: '2 bộ chốt định địa chỉ 4-bit', pkg: 'DIP-16' },
      { code: '259', name: '74259', subCat: 'Bộ Nhớ & Chốt', title: 'Chốt dữ liệu 8-bit định địa chỉ', desc: 'Chốt dữ liệu 8-bit định địa chỉ', pkg: 'DIP-16' },
      { code: '268', name: '74268', subCat: 'Bộ Nhớ & Chốt', title: '6 chốt dữ liệu kiểu D ngõ ra 3 trạng thái', desc: '6 chốt dữ liệu kiểu D ngõ ra 3 trạng thái, điều khiển và cho phép chung', pkg: 'DIP-14' },
      { code: '273', name: '74273', subCat: 'Bộ Nhớ & Chốt', title: 'Thanh ghi 8 D-FF kích cạnh dương', desc: 'Thanh ghi 8 D-FF kích cạnh dương', pkg: 'DIP-20' },
      { code: '276', name: '74276', subCat: 'Bộ Nhớ & Chốt', title: '4 Flip-Flop J-Not-K kích cạnh có clock riêng', desc: '4 Flip-Flop J-Not-K kích cạnh có clock riêng, Preset và Clear chung', pkg: 'DIP-14' },
      { code: '278', name: '74278', subCat: 'Bộ Nhớ & Chốt', title: 'Thanh ghi ưu tiên 4-bit ghép tầng có ngõ...', desc: 'Thanh ghi ưu tiên 4-bit ghép tầng có ngõ vào dữ liệu chốt', pkg: 'DIP-16' },
      { code: '279', name: '74279', subCat: 'Bộ Nhớ & Chốt', title: '4 bộ chốt Set/Reset', desc: '4 bộ chốt Set/Reset (SR)', pkg: 'DIP-14' },
      { code: '295', name: '74295', subCat: 'Bộ Nhớ & Chốt', title: 'Thanh ghi 2 chiều 4-bit, ngõ ra 3 trạng thái', desc: 'Thanh ghi 2 chiều 4-bit, ngõ ra 3 trạng thái', pkg: 'DIP-16' },
      { code: '323', name: '74323', subCat: 'Bộ Nhớ & Chốt', title: 'Thanh ghi dịch / lưu trữ đa năng 2 chiều...', desc: 'Thanh ghi dịch / lưu trữ đa năng 2 chiều 8-bit ngõ ra 3 trạng thái', pkg: 'DIP-20' },
      { code: '363', name: '74363', subCat: 'Bộ Nhớ & Chốt', title: 'Bộ chốt D 8-bit 3 trạng thái', desc: 'Bộ chốt D 8-bit 3 trạng thái', pkg: 'DIP-20' },
      { code: '373', name: '74373', subCat: 'Bộ Nhớ & Chốt', title: 'Chốt 8-bit trong suốt 3 trạng thái', desc: 'Chốt 8-bit trong suốt 3 trạng thái', pkg: 'DIP-20' },
      { code: '374', name: '74374', subCat: 'Bộ Nhớ & Chốt', title: 'Thanh ghi 8 D-FF ngõ ra 3 trạng thái', desc: 'Thanh ghi 8 D-FF ngõ ra 3 trạng thái', pkg: 'DIP-20' },
      { code: '375', name: '74375', subCat: 'Bộ Nhớ & Chốt', title: '4 bộ chốt lưỡng ổn', desc: '4 bộ chốt lưỡng ổn', pkg: 'DIP-14' },
      { code: '376', name: '74376', subCat: 'Bộ Nhớ & Chốt', title: '4 Flip-Flop J-Not-K có Clock chung và...', desc: '4 Flip-Flop J-Not-K có Clock chung và Clear chung', pkg: 'DIP-14' },
      { code: '377', name: '74377', subCat: 'Bộ Nhớ & Chốt', title: 'Thanh ghi 8 D-FF có chân Clock Enable', desc: 'Thanh ghi 8 D-FF có chân Clock Enable', pkg: 'DIP-20' },
      { code: '378', name: '74378', subCat: 'Bộ Nhớ & Chốt', title: 'Thanh ghi 6-bit, chân cho phép Clock', desc: 'Thanh ghi 6-bit, chân cho phép Clock (Clock Enable)', pkg: 'DIP-14' },
      { code: '379', name: '74379', subCat: 'Bộ Nhớ & Chốt', title: 'Thanh ghi 4-bit', desc: 'Thanh ghi 4-bit, chân Clock Enable và ngõ ra bù', pkg: 'DIP-16' },
      { code: '380', name: '74380', subCat: 'Bộ Nhớ & Chốt', title: 'Thanh ghi đa chức năng 8-bit', desc: 'Thanh ghi đa chức năng 8-bit', pkg: 'DIP-20' },
      { code: '388', name: '74388', subCat: 'Bộ Nhớ & Chốt', title: 'Thanh ghi 4-bit có ngõ ra tiêu chuẩn và...', desc: 'Thanh ghi 4-bit có ngõ ra tiêu chuẩn và ngõ ra 3 trạng thái', pkg: 'DIP-16' },
      { code: '396', name: '74396', subCat: 'Bộ Nhớ & Chốt', title: 'Thanh ghi lưu trữ 8-bit truy cập song song', desc: 'Thanh ghi lưu trữ 8-bit truy cập song song', pkg: 'DIP-20' },
      { code: '531', name: '74531', subCat: 'Bộ Nhớ & Chốt', title: 'Chốt trong suốt 8-bit ngõ ra 3 trạng...', desc: 'Chốt trong suốt 8-bit ngõ ra 3 trạng thái dòng 32mA', pkg: 'DIP-20' },
      { code: '532', name: '74532', subCat: 'Bộ Nhớ & Chốt', title: 'Thanh ghi 8-bit ngõ ra 3 trạng thái dòng...', desc: 'Thanh ghi 8-bit ngõ ra 3 trạng thái dòng 32mA', pkg: 'DIP-20' },
      { code: '533', name: '74533', subCat: 'Bộ Nhớ & Chốt', title: 'Bộ chốt trong suốt 8-bit', desc: 'Bộ chốt trong suốt 8-bit, ngõ ra đảo 3 trạng thái', pkg: 'DIP-20' },
      { code: '534', name: '74534', subCat: 'Bộ Nhớ & Chốt', title: 'Thanh ghi 8-bit, ngõ ra đảo 3 trạng thái', desc: 'Thanh ghi 8-bit, ngõ ra đảo 3 trạng thái', pkg: 'DIP-20' },
      { code: '535', name: '74535', subCat: 'Bộ Nhớ & Chốt', title: 'Bộ chốt trong suốt 8-bit', desc: 'Bộ chốt trong suốt 8-bit, ngõ ra đảo 3 trạng thái', pkg: 'DIP-20' },
      { code: '536', name: '74536', subCat: 'Bộ Nhớ & Chốt', title: 'Thanh ghi 8-bit ngõ ra đảo 3 trạng thái...', desc: 'Thanh ghi 8-bit ngõ ra đảo 3 trạng thái dòng 32mA', pkg: 'DIP-20' },
      { code: '563', name: '74563', subCat: 'Bộ Nhớ & Chốt', title: 'Bộ chốt trong suốt kiểu D 8-bit', desc: 'Bộ chốt trong suốt kiểu D 8-bit, ngõ ra đảo 3 trạng thái', pkg: 'DIP-20' },
      { code: '564', name: '74564', subCat: 'Bộ Nhớ & Chốt', title: 'Thanh ghi kiểu D kích cạnh 8-bit', desc: 'Thanh ghi kiểu D kích cạnh 8-bit, ngõ ra đảo 3 trạng thái', pkg: 'DIP-20' },
      { code: '573', name: '74573', subCat: 'Bộ Nhớ & Chốt', title: 'Chốt 8-bit chân thẳng hàng dễ layout', desc: 'Chốt 8-bit chân thẳng hàng dễ layout', pkg: 'DIP-20' },
      { code: '574', name: '74574', subCat: 'Bộ Nhớ & Chốt', title: 'Thanh ghi 8 D-FF chân thẳng hàng', desc: 'Thanh ghi 8 D-FF chân thẳng hàng', pkg: 'DIP-20' },
      { code: '575', name: '74575', subCat: 'Bộ Nhớ & Chốt', title: '8 Flip-Flop kiểu D, xóa đồng bộ', desc: '8 Flip-Flop kiểu D, xóa đồng bộ, ngõ ra 3 trạng thái', pkg: 'DIP-20' },
      { code: '576', name: '74576', subCat: 'Bộ Nhớ & Chốt', title: '8 Flip-Flop kiểu D, ngõ ra đảo 3 trạng thái', desc: '8 Flip-Flop kiểu D, ngõ ra đảo 3 trạng thái', pkg: 'DIP-20' },
      { code: '577', name: '74577', subCat: 'Bộ Nhớ & Chốt', title: '8 Flip-Flop kiểu D, xóa đồng bộ', desc: '8 Flip-Flop kiểu D, xóa đồng bộ, ngõ ra đảo 3 trạng thái', pkg: 'DIP-20' },
      { code: '605', name: '74605', subCat: 'Bộ Nhớ & Chốt', title: 'Bộ chốt tốc độ cao, ngõ ra cực thu hở', desc: 'Bộ chốt tốc độ cao, ngõ ra cực thu hở', pkg: 'DIP-14' },
      { code: '610', name: '74610', subCat: 'Bộ Nhớ & Chốt', title: 'Bộ ánh xạ địa chỉ bộ nhớ có chốt', desc: 'Bộ ánh xạ địa chỉ bộ nhớ có chốt, ngõ ra 3 trạng thái', pkg: 'DIP-14' },
      { code: '611', name: '74611', subCat: 'Bộ Nhớ & Chốt', title: 'Bộ ánh xạ địa chỉ bộ nhớ có chốt', desc: 'Bộ ánh xạ địa chỉ bộ nhớ có chốt, ngõ ra cực thu hở', pkg: 'DIP-14' },
      { code: '670', name: '74670', subCat: 'Bộ Nhớ & Chốt', title: 'Tập thanh ghi 4x4, ngõ ra 3 trạng thái', desc: 'Tập thanh ghi 4x4, ngõ ra 3 trạng thái', pkg: 'DIP-14' },
      { code: '794', name: '74794', subCat: 'Bộ Nhớ & Chốt', title: 'Thanh ghi 8-bit, có khả năng đọc lại', desc: 'Thanh ghi 8-bit, có khả năng đọc lại (readback)', pkg: 'DIP-20' },
      { code: '822', name: '74822', subCat: 'Bộ Nhớ & Chốt', title: 'Flip-Flop giao tiếp bus 10-bit', desc: 'Flip-Flop giao tiếp bus 10-bit, ngõ ra 3 trạng thái', pkg: 'DIP-14' },
      { code: '873', name: '74873', subCat: 'Bộ Nhớ & Chốt', title: 'Bộ chốt trong suốt 8-bit', desc: 'Bộ chốt trong suốt 8-bit', pkg: 'DIP-20' },
      { code: '874', name: '74874', subCat: 'Bộ Nhớ & Chốt', title: '8 Flip-Flop kiểu D', desc: '8 Flip-Flop kiểu D', pkg: 'DIP-20' },
      { code: '876', name: '74876', subCat: 'Bộ Nhớ & Chốt', title: '8 Flip-Flop kiểu D, ngõ ra đảo', desc: '8 Flip-Flop kiểu D, ngõ ra đảo', pkg: 'DIP-20' },
      { code: '878', name: '74878', subCat: 'Bộ Nhớ & Chốt', title: '2 Flip-Flop kiểu D 4-bit xóa đồng bộ', desc: '2 Flip-Flop kiểu D 4-bit xóa đồng bộ, ngõ ra không đảo 3 trạng thái', pkg: 'DIP-16' },
      { code: '879', name: '74879', subCat: 'Bộ Nhớ & Chốt', title: '2 Flip-Flop kiểu D 4-bit xóa đồng bộ', desc: '2 Flip-Flop kiểu D 4-bit xóa đồng bộ, ngõ ra đảo 3 trạng thái', pkg: 'DIP-16' },
      { code: '880', name: '74880', subCat: 'Bộ Nhớ & Chốt', title: 'Bộ chốt trong suốt 8-bit, ngõ ra đảo', desc: 'Bộ chốt trong suốt 8-bit, ngõ ra đảo', pkg: 'DIP-20' },
      { code: '905', name: '74905', subCat: 'Bộ Nhớ & Chốt', title: 'Thanh ghi xấp xỉ liên tiếp 12-bit', desc: 'Thanh ghi xấp xỉ liên tiếp (SAR) 12-bit', pkg: 'DIP-14' },

      // --- BỘ ĐẾM & CHIA TẦN ---
      { code: '56', name: '7456', subCat: 'Bộ Đếm & Chia Tần', title: 'Bộ chia tần số 50:1', desc: 'Bộ chia tần số 50:1', pkg: 'DIP-14' },
      { code: '57', name: '7457', subCat: 'Bộ Đếm & Chia Tần', title: 'Bộ chia tần số 60:1', desc: 'Bộ chia tần số 60:1', pkg: 'DIP-14' },
      { code: '68', name: '7468', subCat: 'Bộ Đếm & Chia Tần', title: '2 bộ đếm thập phân 4-bit', desc: '2 bộ đếm thập phân (BCD) 4-bit', pkg: 'DIP-16' },
      { code: '69', name: '7469', subCat: 'Bộ Đếm & Chia Tần', title: '2 bộ đếm nhị phân 4-bit', desc: '2 bộ đếm nhị phân 4-bit', pkg: 'DIP-16' },
      { code: '90', name: '7490', subCat: 'Bộ Đếm & Chia Tần', title: 'Bộ đếm thập phân chia 10 bất đồng bộ', desc: 'Bộ đếm thập phân chia 10 bất đồng bộ', pkg: 'DIP-14' },
      { code: '92', name: '7492', subCat: 'Bộ Đếm & Chia Tần', title: 'Bộ đếm chia 12 / chia 6', desc: 'Bộ đếm chia 12 / chia 6', pkg: 'DIP-14' },
      { code: '93', name: '7493', subCat: 'Bộ Đếm & Chia Tần', title: 'Bộ đếm nhị phân 4-bit chia 16', desc: 'Bộ đếm nhị phân 4-bit chia 16', pkg: 'DIP-14' },
      { code: '142', name: '74142', subCat: 'Bộ Đếm & Chia Tần', title: 'Bộ đếm thập phân / chốt / giải mã / lái...', desc: 'Bộ đếm thập phân / chốt / giải mã / lái đèn Nixie', pkg: 'DIP-16' },
      { code: '143', name: '74143', subCat: 'Bộ Đếm & Chia Tần', title: 'Bộ đếm thập phân / chốt / giải mã / lái...', desc: 'Bộ đếm thập phân / chốt / giải mã / lái LED 7 đoạn dòng hằng 15mA', pkg: 'DIP-16' },
      { code: '144', name: '74144', subCat: 'Bộ Đếm & Chia Tần', title: 'Bộ đếm thập phân / chốt / giải mã / lái...', desc: 'Bộ đếm thập phân / chốt / giải mã / lái LED 7 đoạn, ngõ ra cực thu hở 15V', pkg: 'DIP-16' },
      { code: '160', name: '74160', subCat: 'Bộ Đếm & Chia Tần', title: 'Bộ đếm BCD đồng bộ nạp song song', desc: 'Bộ đếm BCD đồng bộ nạp song song', pkg: 'DIP-16' },
      { code: '161', name: '74161', subCat: 'Bộ Đếm & Chia Tần', title: 'Bộ đếm nhị phân 4-bit đồng bộ', desc: 'Bộ đếm nhị phân 4-bit đồng bộ', pkg: 'DIP-16' },
      { code: '162', name: '74162', subCat: 'Bộ Đếm & Chia Tần', title: 'Bộ đếm BCD đồng bộ xóa đồng bộ', desc: 'Bộ đếm BCD đồng bộ xóa đồng bộ', pkg: 'DIP-16' },
      { code: '163', name: '74163', subCat: 'Bộ Đếm & Chia Tần', title: 'Bộ đếm nhị phân 4-bit xóa đồng bộ', desc: 'Bộ đếm nhị phân 4-bit xóa đồng bộ', pkg: 'DIP-16' },
      { code: '168', name: '74168', subCat: 'Bộ Đếm & Chia Tần', title: 'Bộ đếm thập phân lên/xuống 4-bit đồng bộ', desc: 'Bộ đếm thập phân (BCD) lên/xuống 4-bit đồng bộ', pkg: 'DIP-16' },
      { code: '169', name: '74169', subCat: 'Bộ Đếm & Chia Tần', title: 'Bộ đếm nhị phân lên/xuống 4-bit đồng bộ', desc: 'Bộ đếm nhị phân lên/xuống 4-bit đồng bộ', pkg: 'DIP-16' },
      { code: '176', name: '74176', subCat: 'Bộ Đếm & Chia Tần', title: 'Bộ đếm thập phân/chốt đặt trước được', desc: 'Bộ đếm thập phân (nhị-ngũ phân)/chốt đặt trước được', pkg: 'DIP-14' },
      { code: '177', name: '74177', subCat: 'Bộ Đếm & Chia Tần', title: 'Bộ đếm nhị phân/chốt đặt trước được', desc: 'Bộ đếm nhị phân/chốt đặt trước được', pkg: 'DIP-14' },
      { code: '190', name: '74190', subCat: 'Bộ Đếm & Chia Tần', title: 'Bộ đếm lên/xuống BCD đồng bộ', desc: 'Bộ đếm lên/xuống BCD đồng bộ', pkg: 'DIP-16' },
      { code: '191', name: '74191', subCat: 'Bộ Đếm & Chia Tần', title: 'Bộ đếm lên/xuống nhị phân đồng bộ', desc: 'Bộ đếm lên/xuống nhị phân đồng bộ', pkg: 'DIP-16' },
      { code: '192', name: '74192', subCat: 'Bộ Đếm & Chia Tần', title: 'Đếm lên/xuống BCD 2 chân clock', desc: 'Đếm lên/xuống BCD 2 chân clock', pkg: 'DIP-16' },
      { code: '193', name: '74193', subCat: 'Bộ Đếm & Chia Tần', title: 'Đếm lên/xuống nhị phân 2 chân clock', desc: 'Đếm lên/xuống nhị phân 2 chân clock', pkg: 'DIP-16' },
      { code: '196', name: '74196', subCat: 'Bộ Đếm & Chia Tần', title: 'Bộ đếm thập phân/chốt đặt trước được', desc: 'Bộ đếm thập phân/chốt đặt trước được', pkg: 'DIP-14' },
      { code: '197', name: '74197', subCat: 'Bộ Đếm & Chia Tần', title: 'Bộ đếm nhị phân/chốt đặt trước được', desc: 'Bộ đếm nhị phân/chốt đặt trước được', pkg: 'DIP-14' },
      { code: '290', name: '74290', subCat: 'Bộ Đếm & Chia Tần', title: 'Bộ đếm thập phân', desc: 'Bộ đếm thập phân (tách riêng khối chia 2 và chia 5)', pkg: 'DIP-14' },
      { code: '292', name: '74292', subCat: 'Bộ Đếm & Chia Tần', title: 'Bộ chia tần / định thời số lập trình được', desc: 'Bộ chia tần / định thời số lập trình được', pkg: 'DIP-14' },
      { code: '293', name: '74293', subCat: 'Bộ Đếm & Chia Tần', title: 'Bộ đếm nhị phân 4-bit', desc: 'Bộ đếm nhị phân 4-bit (tách riêng khối chia 2 và chia 8)', pkg: 'DIP-16' },
      { code: '294', name: '74294', subCat: 'Bộ Đếm & Chia Tần', title: 'Bộ chia tần / định thời số lập trình được', desc: 'Bộ chia tần / định thời số lập trình được', pkg: 'DIP-14' },
      { code: '390', name: '74390', subCat: 'Bộ Đếm & Chia Tần', title: 'Bộ đếm thập phân kép', desc: 'Bộ đếm thập phân kép (2 trong 1)', pkg: 'DIP-16' },
      { code: '393', name: '74393', subCat: 'Bộ Đếm & Chia Tần', title: 'Bộ đếm nhị phân kép 4-bit độc lập', desc: 'Bộ đếm nhị phân kép 4-bit độc lập', pkg: 'DIP-14' },
      { code: '452', name: '74452', subCat: 'Bộ Đếm & Chia Tần', title: '2 bộ đếm thập phân, đồng bộ', desc: '2 bộ đếm thập phân (BCD), đồng bộ', pkg: 'DIP-14' },
      { code: '454', name: '74454', subCat: 'Bộ Đếm & Chia Tần', title: '2 bộ đếm thập phân lên/xuống đồng bộ có...', desc: '2 bộ đếm thập phân lên/xuống đồng bộ có ngõ vào đặt trước', pkg: 'DIP-14' },
      { code: '455', name: '74455', subCat: 'Bộ Đếm & Chia Tần', title: '2 bộ đếm nhị phân lên/xuống đồng bộ có...', desc: '2 bộ đếm nhị phân lên/xuống đồng bộ có ngõ vào đặt trước', pkg: 'DIP-14' },
      { code: '461', name: '74461', subCat: 'Bộ Đếm & Chia Tần', title: 'Bộ đếm nhị phân 8-bit đặt trước được', desc: 'Bộ đếm nhị phân 8-bit đặt trước được, ngõ ra 3 trạng thái', pkg: 'DIP-20' },
      { code: '469', name: '74469', subCat: 'Bộ Đếm & Chia Tần', title: 'Bộ đếm lên/xuống đồng bộ 8-bit có nạp...', desc: 'Bộ đếm lên/xuống đồng bộ 8-bit có nạp song song và giữ trạng thái', pkg: 'DIP-20' },
      { code: '490', name: '74490', subCat: 'Bộ Đếm & Chia Tần', title: '2 bộ đếm thập phân', desc: '2 bộ đếm thập phân (BCD)', pkg: 'DIP-14' },
      { code: '491', name: '74491', subCat: 'Bộ Đếm & Chia Tần', title: 'Bộ đếm nhị phân 10-bit lên/xuống', desc: 'Bộ đếm nhị phân 10-bit lên/xuống, có Preset giới hạn và ngõ ra 3 trạng thái', pkg: 'DIP-14' },
      { code: '508', name: '74508', subCat: 'Bộ Đếm & Chia Tần', title: 'Bộ nhân/chia 8-bit', desc: 'Bộ nhân/chia 8-bit', pkg: 'DIP-20' },
      { code: '560', name: '74560', subCat: 'Bộ Đếm & Chia Tần', title: 'Bộ đếm thập phân 4-bit, ngõ ra 3 trạng thái', desc: 'Bộ đếm thập phân (BCD) 4-bit, ngõ ra 3 trạng thái', pkg: 'DIP-16' },
      { code: '561', name: '74561', subCat: 'Bộ Đếm & Chia Tần', title: 'Bộ đếm nhị phân 4-bit, ngõ ra 3 trạng thái', desc: 'Bộ đếm nhị phân 4-bit, ngõ ra 3 trạng thái', pkg: 'DIP-16' },
      { code: '568', name: '74568', subCat: 'Bộ Đếm & Chia Tần', title: 'Bộ đếm thập phân lên/xuống', desc: 'Bộ đếm thập phân (BCD) lên/xuống, ngõ ra 3 trạng thái', pkg: 'DIP-14' },
      { code: '569', name: '74569', subCat: 'Bộ Đếm & Chia Tần', title: 'Bộ đếm nhị phân lên/xuống', desc: 'Bộ đếm nhị phân lên/xuống, ngõ ra 3 trạng thái', pkg: 'DIP-14' },
      { code: '590', name: '74590', subCat: 'Bộ Đếm & Chia Tần', title: 'Bộ đếm nhị phân 8-bit', desc: 'Bộ đếm nhị phân 8-bit, có thanh ghi ngõ ra và ngõ ra 3 trạng thái', pkg: 'DIP-20' },
      { code: '591', name: '74591', subCat: 'Bộ Đếm & Chia Tần', title: 'Bộ đếm nhị phân 8-bit, có thanh ghi ngõ ra', desc: 'Bộ đếm nhị phân 8-bit, có thanh ghi ngõ ra, ngõ ra cực thu hở', pkg: 'DIP-20' },
      { code: '592', name: '74592', subCat: 'Bộ Đếm & Chia Tần', title: 'Bộ đếm nhị phân 8-bit, có thanh ghi ngõ vào', desc: 'Bộ đếm nhị phân 8-bit, có thanh ghi ngõ vào', pkg: 'DIP-20' },
      { code: '593', name: '74593', subCat: 'Bộ Đếm & Chia Tần', title: 'Bộ đếm nhị phân 8-bit', desc: 'Bộ đếm nhị phân 8-bit, có thanh ghi ngõ vào và ngõ ra 3 trạng thái', pkg: 'DIP-20' },
      { code: '668', name: '74668', subCat: 'Bộ Đếm & Chia Tần', title: 'Bộ đếm thập phân 4-bit lên/xuống đồng bộ', desc: 'Bộ đếm thập phân (BCD) 4-bit lên/xuống đồng bộ', pkg: 'DIP-16' },
      { code: '669', name: '74669', subCat: 'Bộ Đếm & Chia Tần', title: 'Bộ đếm nhị phân 4-bit lên/xuống đồng bộ', desc: 'Bộ đếm nhị phân 4-bit lên/xuống đồng bộ', pkg: 'DIP-16' },
      { code: '690', name: '74690', subCat: 'Bộ Đếm & Chia Tần', title: 'Bộ đếm thập phân / chốt / dồn kênh 4-bit...', desc: 'Bộ đếm thập phân / chốt / dồn kênh 4-bit xóa bất đồng bộ, ngõ ra 3 trạng thái', pkg: 'DIP-16' },
      { code: '691', name: '74691', subCat: 'Bộ Đếm & Chia Tần', title: 'Bộ đếm nhị phân / chốt / dồn kênh 4-bit...', desc: 'Bộ đếm nhị phân / chốt / dồn kênh 4-bit xóa bất đồng bộ, ngõ ra 3 trạng thái', pkg: 'DIP-16' },
      { code: '692', name: '74692', subCat: 'Bộ Đếm & Chia Tần', title: 'Bộ đếm thập phân / chốt / dồn kênh 4-bit...', desc: 'Bộ đếm thập phân / chốt / dồn kênh 4-bit xóa đồng bộ, ngõ ra 3 trạng thái', pkg: 'DIP-16' },
      { code: '693', name: '74693', subCat: 'Bộ Đếm & Chia Tần', title: 'Bộ đếm nhị phân / chốt / dồn kênh 4-bit...', desc: 'Bộ đếm nhị phân / chốt / dồn kênh 4-bit xóa đồng bộ, ngõ ra 3 trạng thái', pkg: 'DIP-16' },
      { code: '694', name: '74694', subCat: 'Bộ Đếm & Chia Tần', title: 'Bộ đếm thập phân / chốt / dồn kênh 4-bit...', desc: 'Bộ đếm thập phân / chốt / dồn kênh 4-bit xóa đồng bộ và bất đồng bộ, ngõ ra 3 trạng thái', pkg: 'DIP-16' },
      { code: '695', name: '74695', subCat: 'Bộ Đếm & Chia Tần', title: 'Bộ đếm nhị phân / chốt / dồn kênh 4-bit...', desc: 'Bộ đếm nhị phân / chốt / dồn kênh 4-bit xóa đồng bộ và bất đồng bộ, ngõ ra 3 trạng thái', pkg: 'DIP-16' },
      { code: '696', name: '74696', subCat: 'Bộ Đếm & Chia Tần', title: 'Bộ đếm thập phân / thanh ghi / dồn kênh...', desc: 'Bộ đếm thập phân / thanh ghi / dồn kênh 4-bit xóa bất đồng bộ, ngõ ra 3 trạng thái', pkg: 'DIP-16' },
      { code: '697', name: '74697', subCat: 'Bộ Đếm & Chia Tần', title: 'Bộ đếm nhị phân / thanh ghi / dồn kênh...', desc: 'Bộ đếm nhị phân / thanh ghi / dồn kênh 4-bit xóa bất đồng bộ, ngõ ra 3 trạng thái', pkg: 'DIP-16' },
      { code: '698', name: '74698', subCat: 'Bộ Đếm & Chia Tần', title: 'Bộ đếm thập phân / thanh ghi / dồn kênh...', desc: 'Bộ đếm thập phân / thanh ghi / dồn kênh 4-bit xóa đồng bộ, ngõ ra 3 trạng thái', pkg: 'DIP-16' },
      { code: '699', name: '74699', subCat: 'Bộ Đếm & Chia Tần', title: 'Bộ đếm nhị phân / thanh ghi / dồn kênh...', desc: 'Bộ đếm nhị phân / thanh ghi / dồn kênh 4-bit xóa đồng bộ, ngõ ra 3 trạng thái', pkg: 'DIP-16' },
      { code: '716', name: '74716', subCat: 'Bộ Đếm & Chia Tần', title: 'Bộ đếm thập phân lập trình được', desc: 'Bộ đếm thập phân lập trình được', pkg: 'DIP-14' },
      { code: '718', name: '74718', subCat: 'Bộ Đếm & Chia Tần', title: 'Bộ đếm nhị phân lập trình được', desc: 'Bộ đếm nhị phân lập trình được', pkg: 'DIP-14' },
      { code: '779', name: '74779', subCat: 'Bộ Đếm & Chia Tần', title: 'Bộ đếm nhị phân 2 chiều 8-bit', desc: 'Bộ đếm nhị phân 2 chiều 8-bit (3 trạng thái)', pkg: 'DIP-20' },
      { code: '925', name: '74925', subCat: 'Bộ Đếm & Chia Tần', title: 'Bộ đếm / mạch lái hiển thị 4 chữ số', desc: 'Bộ đếm / mạch lái hiển thị 4 chữ số', pkg: 'DIP-14' },
      { code: '926', name: '74926', subCat: 'Bộ Đếm & Chia Tần', title: 'Bộ đếm thập phân / lái hiển thị 4 chữ số...', desc: 'Bộ đếm thập phân / lái hiển thị 4 chữ số có nhớ và chốt (đến 9999)', pkg: 'DIP-14' },
      { code: '927', name: '74927', subCat: 'Bộ Đếm & Chia Tần', title: 'Bộ đếm định thời / lái hiển thị 4 chữ số', desc: 'Bộ đếm định thời / lái hiển thị 4 chữ số (đếm tới 9599, đo thời gian)', pkg: 'DIP-14' },
      { code: '928', name: '74928', subCat: 'Bộ Đếm & Chia Tần', title: 'Bộ đếm / điều khiển hiển thị 4 chữ số', desc: 'Bộ đếm / điều khiển hiển thị 4 chữ số (đếm tới 1999)', pkg: 'DIP-14' },
      { code: '945', name: '74945', subCat: 'Bộ Đếm & Chia Tần', title: 'Bộ đếm lên/xuống 4 chữ số kèm giải mã và...', desc: 'Bộ đếm lên/xuống 4 chữ số kèm giải mã và mạch lái', pkg: 'DIP-16' },
      { code: '947', name: '74947', subCat: 'Bộ Đếm & Chia Tần', title: 'Bộ đếm lên/xuống 4 chữ số kèm giải mã và...', desc: 'Bộ đếm lên/xuống 4 chữ số kèm giải mã và mạch lái', pkg: 'DIP-16' },
      { code: '4017', name: '74HC4017', subCat: 'Bộ Đếm & Chia Tần', title: 'Bộ đếm 10 ngõ ra dạng giải mã', desc: 'Bộ đếm 10 ngõ ra dạng giải mã', pkg: 'DIP-16' },
      { code: '4020', name: '74HC4020', subCat: 'Bộ Đếm & Chia Tần', title: 'Bộ đếm gợn nhị phân 14 tầng', desc: 'Bộ đếm gợn nhị phân 14 tầng', pkg: 'DIP-16' },
      { code: '4024', name: '744024', subCat: 'Bộ Đếm & Chia Tần', title: 'Bộ đếm nhị phân gợn 7 tầng', desc: 'Bộ đếm nhị phân gợn 7 tầng', pkg: 'DIP-14' },
      { code: '4040', name: '74HC4040', subCat: 'Bộ Đếm & Chia Tần', title: 'Bộ đếm gợn nhị phân 12 tầng', desc: 'Bộ đếm gợn nhị phân 12 tầng', pkg: 'DIP-16' },
      { code: '4059', name: '744059', subCat: 'Bộ Đếm & Chia Tần', title: 'Bộ đếm chia N lập trình được', desc: 'Bộ đếm chia N lập trình được', pkg: 'DIP-14' },
      { code: '4060', name: '744060', subCat: 'Bộ Đếm & Chia Tần', title: 'Bộ đếm nhị phân gợn 14 tầng', desc: 'Bộ đếm nhị phân gợn 14 tầng, tích hợp bộ dao động', pkg: 'DIP-14' },
      { code: '4520', name: '744520', subCat: 'Bộ Đếm & Chia Tần', title: '2 bộ đếm nhị phân 4-bit đồng bộ', desc: '2 bộ đếm nhị phân 4-bit đồng bộ', pkg: 'DIP-16' },

      // --- THANH GHI DỊCH ---
      { code: '91', name: '7491', subCat: 'Thanh Ghi Dịch', title: 'Thanh ghi dịch 8-bit vào nối tiếp', desc: 'Thanh ghi dịch 8-bit vào nối tiếp, ra nối tiếp, ngõ vào có cổng điều khiển', pkg: 'DIP-20' },
      { code: '94', name: '7494', subCat: 'Thanh Ghi Dịch', title: 'Thanh ghi dịch 4-bit có 2 ngõ vào đặt...', desc: 'Thanh ghi dịch 4-bit có 2 ngõ vào đặt trước bất đồng bộ', pkg: 'DIP-16' },
      { code: '95', name: '7495', subCat: 'Thanh Ghi Dịch', title: 'Thanh ghi dịch 4-bit vào song song', desc: 'Thanh ghi dịch 4-bit vào song song, ra song song, có ngõ vào nối tiếp', pkg: 'DIP-16' },
      { code: '96', name: '7496', subCat: 'Thanh Ghi Dịch', title: 'Thanh ghi dịch 5-bit vào song song / ra...', desc: 'Thanh ghi dịch 5-bit vào song song / ra song song, đặt trước bất đồng bộ', pkg: 'DIP-14' },
      { code: '99', name: '7499', subCat: 'Thanh Ghi Dịch', title: 'Thanh ghi dịch đa năng 2 chiều 4-bit', desc: 'Thanh ghi dịch đa năng 2 chiều 4-bit', pkg: 'DIP-16' },
      { code: '164', name: '74164', subCat: 'Thanh Ghi Dịch', title: 'Dịch nối tiếp sang song song 8-bit', desc: 'Dịch nối tiếp sang song song 8-bit', pkg: 'DIP-14' },
      { code: '165', name: '74165', subCat: 'Thanh Ghi Dịch', title: 'Dịch song song sang nối tiếp 8-bit', desc: 'Dịch song song sang nối tiếp 8-bit', pkg: 'DIP-16' },
      { code: '166', name: '74166', subCat: 'Thanh Ghi Dịch', title: 'Dịch song song sang nối tiếp đồng bộ', desc: 'Dịch song song sang nối tiếp đồng bộ', pkg: 'DIP-16' },
      { code: '178', name: '74178', subCat: 'Thanh Ghi Dịch', title: 'Thanh ghi dịch 4-bit truy cập song song', desc: 'Thanh ghi dịch 4-bit truy cập song song', pkg: 'DIP-16' },
      { code: '179', name: '74179', subCat: 'Thanh Ghi Dịch', title: 'Thanh ghi dịch 4-bit truy cập song song', desc: 'Thanh ghi dịch 4-bit truy cập song song, xóa bất đồng bộ và ngõ ra bù Qd', pkg: 'DIP-16' },
      { code: '194', name: '74194', subCat: 'Thanh Ghi Dịch', title: 'Thanh ghi dịch đa năng 2 chiều 4-bit', desc: 'Thanh ghi dịch đa năng 2 chiều 4-bit', pkg: 'DIP-16' },
      { code: '195', name: '74195', subCat: 'Thanh Ghi Dịch', title: 'Thanh ghi dịch 4-bit truy cập song song', desc: 'Thanh ghi dịch 4-bit truy cập song song', pkg: 'DIP-16' },
      { code: '198', name: '74198', subCat: 'Thanh Ghi Dịch', title: 'Thanh ghi dịch đa năng 2 chiều 8-bit', desc: 'Thanh ghi dịch đa năng 2 chiều 8-bit', pkg: 'DIP-20' },
      { code: '199', name: '74199', subCat: 'Thanh Ghi Dịch', title: 'Thanh ghi dịch đa năng 2 chiều 8-bit có...', desc: 'Thanh ghi dịch đa năng 2 chiều 8-bit có ngõ vào nối tiếp J-Not-K', pkg: 'DIP-20' },
      { code: '291', name: '74291', subCat: 'Thanh Ghi Dịch', title: 'Thanh ghi dịch đa năng 4-bit / bộ đếm...', desc: 'Thanh ghi dịch đa năng 4-bit / bộ đếm nhị phân lên/xuống đồng bộ', pkg: 'DIP-16' },
      { code: '299', name: '74299', subCat: 'Thanh Ghi Dịch', title: 'Thanh ghi dịch đa năng 8-bit 3S', desc: 'Thanh ghi dịch đa năng 8-bit 3S', pkg: 'DIP-20' },
      { code: '322', name: '74322', subCat: 'Thanh Ghi Dịch', title: 'Thanh ghi dịch 8-bit mở rộng dấu', desc: 'Thanh ghi dịch 8-bit mở rộng dấu, ngõ ra 3 trạng thái', pkg: 'DIP-20' },
      { code: '395', name: '74395', subCat: 'Thanh Ghi Dịch', title: 'Thanh ghi dịch đa năng 4-bit', desc: 'Thanh ghi dịch đa năng 4-bit, ngõ ra 3 trạng thái', pkg: 'DIP-16' },
      { code: '498', name: '74498', subCat: 'Thanh Ghi Dịch', title: 'Thanh ghi dịch 2 chiều 8-bit', desc: 'Thanh ghi dịch 2 chiều 8-bit, có ngõ vào song song và ngõ ra 3 trạng thái', pkg: 'DIP-20' },
      { code: '589', name: '74589', subCat: 'Thanh Ghi Dịch', title: 'Thanh ghi dịch 8-bit, có chốt ngõ vào', desc: 'Thanh ghi dịch 8-bit, có chốt ngõ vào, ngõ ra 3 trạng thái', pkg: 'DIP-20' },
      { code: '594', name: '74594', subCat: 'Thanh Ghi Dịch', title: 'Thanh ghi dịch 8-bit, có chốt ngõ ra', desc: 'Thanh ghi dịch 8-bit, có chốt ngõ ra', pkg: 'DIP-20' },
      { code: '595', name: '74595', subCat: 'Thanh Ghi Dịch', title: 'Thanh ghi dịch 8-bit có chốt 3 trạng thái', desc: 'Thanh ghi dịch 8-bit có chốt 3 trạng thái', pkg: 'DIP-16' },
      { code: '596', name: '74596', subCat: 'Thanh Ghi Dịch', title: 'Thanh ghi dịch 8-bit, có chốt ngõ ra', desc: 'Thanh ghi dịch 8-bit, có chốt ngõ ra, ngõ ra song song cực thu hở', pkg: 'DIP-20' },
      { code: '597', name: '74597', subCat: 'Thanh Ghi Dịch', title: 'Thanh ghi dịch 8-bit có chốt đầu vào', desc: 'Thanh ghi dịch 8-bit có chốt đầu vào', pkg: 'DIP-16' },
      { code: '598', name: '74598', subCat: 'Thanh Ghi Dịch', title: 'Thanh ghi dịch 8-bit, có chốt ngõ vào', desc: 'Thanh ghi dịch 8-bit, có chốt ngõ vào', pkg: 'DIP-20' },
      { code: '599', name: '74599', subCat: 'Thanh Ghi Dịch', title: 'Thanh ghi dịch 8-bit, có chốt ngõ ra', desc: 'Thanh ghi dịch 8-bit, có chốt ngõ ra, ngõ ra cực thu hở', pkg: 'DIP-20' },
      { code: '671', name: '74671', subCat: 'Thanh Ghi Dịch', title: 'Thanh ghi dịch 2 chiều / chốt / dồn kênh...', desc: 'Thanh ghi dịch 2 chiều / chốt / dồn kênh 4-bit ngõ ra 3 trạng thái', pkg: 'DIP-16' },
      { code: '672', name: '74672', subCat: 'Thanh Ghi Dịch', title: 'Thanh ghi dịch 2 chiều / chốt / dồn kênh...', desc: 'Thanh ghi dịch 2 chiều / chốt / dồn kênh 4-bit ngõ ra 3 trạng thái', pkg: 'DIP-16' },
      { code: '673', name: '74673', subCat: 'Thanh Ghi Dịch', title: 'Thanh ghi dịch 16-bit vào nối tiếp ra...', desc: 'Thanh ghi dịch 16-bit vào nối tiếp ra nối tiếp (SISO), có thanh ghi lưu trữ ngõ ra, ngõ ra 3 trạng thái', pkg: 'DIP-16' },
      { code: '674', name: '74674', subCat: 'Thanh Ghi Dịch', title: 'Thanh ghi dịch 16-bit vào song song ra...', desc: 'Thanh ghi dịch 16-bit vào song song ra nối tiếp (PISO), ngõ ra 3 trạng thái', pkg: 'DIP-16' },
      { code: '4015', name: '744015', subCat: 'Thanh Ghi Dịch', title: '2 thanh ghi dịch 4-bit', desc: '2 thanh ghi dịch 4-bit', pkg: 'DIP-16' },
      { code: '4094', name: '744094', subCat: 'Thanh Ghi Dịch', title: 'Thanh ghi dịch / chốt 8-bit 3 trạng thái', desc: 'Thanh ghi dịch / chốt 8-bit 3 trạng thái', pkg: 'DIP-20' },

      // --- BỘ CHỌN & GIẢI MÃ ---
      { code: '41', name: '7441', subCat: 'Bộ Chọn & Giải Mã', title: 'Bộ giải mã BCD sang thập phân / lái đèn...', desc: 'Bộ giải mã BCD sang thập phân / lái đèn Nixie', pkg: 'DIP-16' },
      { code: '42', name: '7442', subCat: 'Bộ Chọn & Giải Mã', title: 'Giải mã BCD sang thập phân 10 đường', desc: 'Giải mã BCD sang thập phân 10 đường', pkg: 'DIP-16' },
      { code: '43', name: '7443', subCat: 'Bộ Chọn & Giải Mã', title: 'Bộ giải mã mã quá-3 sang thập phân', desc: 'Bộ giải mã mã quá-3 (Excess-3) sang thập phân', pkg: 'DIP-16' },
      { code: '44', name: '7444', subCat: 'Bộ Chọn & Giải Mã', title: 'Bộ giải mã mã Excess-3 Gray sang thập phân', desc: 'Bộ giải mã mã Excess-3 Gray sang thập phân', pkg: 'DIP-16' },
      { code: '45', name: '7445', subCat: 'Bộ Chọn & Giải Mã', title: 'Bộ giải mã / lái BCD sang thập phân', desc: 'Bộ giải mã / lái BCD sang thập phân', pkg: 'DIP-16' },
      { code: '46', name: '7446', subCat: 'Bộ Chọn & Giải Mã', title: 'Bộ giải mã/lái hiển thị LED 7 đoạn BCD...', desc: 'Bộ giải mã/lái hiển thị LED 7 đoạn BCD ngõ ra cực thu hở chịu áp 30V', pkg: 'DIP-16' },
      { code: '47', name: '7447', subCat: 'Bộ Chọn & Giải Mã', title: 'Giải mã BCD sang LED 7 đoạn Anode chung', desc: 'Giải mã BCD sang LED 7 đoạn Anode chung', pkg: 'DIP-16' },
      { code: '48', name: '7448', subCat: 'Bộ Chọn & Giải Mã', title: 'Giải mã BCD sang LED 7 đoạn Cathode chung', desc: 'Giải mã BCD sang LED 7 đoạn Cathode chung', pkg: 'DIP-16' },
      { code: '49', name: '7449', subCat: 'Bộ Chọn & Giải Mã', title: 'Bộ giải mã / lái LED 7 đoạn BCD', desc: 'Bộ giải mã / lái LED 7 đoạn BCD, ngõ ra cực thu hở', pkg: 'DIP-16' },
      { code: '137', name: '74137', subCat: 'Bộ Chọn & Giải Mã', title: 'Bộ giải mã / tách kênh 3-sang-8', desc: 'Bộ giải mã / tách kênh 3-sang-8, có chốt địa chỉ', pkg: 'DIP-16' },
      { code: '138', name: '74138', subCat: 'Bộ Chọn & Giải Mã', title: 'Giải mã 3-sang-8 đường / Demultiplexer', desc: 'Giải mã 3-sang-8 đường / Demultiplexer', pkg: 'DIP-16' },
      { code: '139', name: '74139', subCat: 'Bộ Chọn & Giải Mã', title: 'Bộ giải mã 2-sang-4 kép', desc: 'Bộ giải mã 2-sang-4 kép', pkg: 'DIP-16' },
      { code: '141', name: '74141', subCat: 'Bộ Chọn & Giải Mã', title: 'Bộ giải mã/lái BCD sang thập phân cho...', desc: 'Bộ giải mã/lái BCD sang thập phân cho đèn chỉ thị catốt lạnh / đèn Nixie', pkg: 'DIP-16' },
      { code: '145', name: '74145', subCat: 'Bộ Chọn & Giải Mã', title: 'Bộ giải mã / lái BCD sang thập phân', desc: 'Bộ giải mã / lái BCD sang thập phân', pkg: 'DIP-16' },
      { code: '147', name: '74147', subCat: 'Bộ Chọn & Giải Mã', title: 'Bộ mã hóa ưu tiên 10-sang-4 BCD', desc: 'Bộ mã hóa ưu tiên 10-sang-4 BCD', pkg: 'DIP-16' },
      { code: '148', name: '74148', subCat: 'Bộ Chọn & Giải Mã', title: 'Bộ mã hóa ưu tiên 8-sang-3 đường', desc: 'Bộ mã hóa ưu tiên 8-sang-3 đường', pkg: 'DIP-16' },
      { code: '150', name: '74150', subCat: 'Bộ Chọn & Giải Mã', title: 'Bộ chọn dữ liệu / dồn kênh 16-sang-1', desc: 'Bộ chọn dữ liệu / dồn kênh (MUX) 16-sang-1', pkg: 'DIP-16' },
      { code: '151', name: '74151', subCat: 'Bộ Chọn & Giải Mã', title: 'Bộ chọn dữ liệu / dồn kênh 8-sang-1', desc: 'Bộ chọn dữ liệu / dồn kênh 8-sang-1', pkg: 'DIP-16' },
      { code: '152', name: '74152', subCat: 'Bộ Chọn & Giải Mã', title: 'Bộ chọn dữ liệu / dồn kênh 8-sang-1', desc: 'Bộ chọn dữ liệu / dồn kênh (MUX) 8-sang-1', pkg: 'DIP-16' },
      { code: '153', name: '74153', subCat: 'Bộ Chọn & Giải Mã', title: 'Bộ dồn kênh 4-sang-1 kép', desc: 'Bộ dồn kênh 4-sang-1 kép', pkg: 'DIP-16' },
      { code: '154', name: '74154', subCat: 'Bộ Chọn & Giải Mã', title: 'Giải mã 4-sang-16 đường / Demux', desc: 'Giải mã 4-sang-16 đường / Demux', pkg: 'DIP-24' },
      { code: '155', name: '74155', subCat: 'Bộ Chọn & Giải Mã', title: '2 bộ giải mã / tách kênh 2-sang-4', desc: '2 bộ giải mã / tách kênh 2-sang-4', pkg: 'DIP-16' },
      { code: '156', name: '74156', subCat: 'Bộ Chọn & Giải Mã', title: '2 bộ giải mã / tách kênh 2-sang-4', desc: '2 bộ giải mã / tách kênh 2-sang-4, ngõ ra cực thu hở', pkg: 'DIP-16' },
      { code: '157', name: '74157', subCat: 'Bộ Chọn & Giải Mã', title: 'Bộ chọn 2-sang-1 4-kênh không đảo', desc: 'Bộ chọn 2-sang-1 4-kênh không đảo', pkg: 'DIP-16' },
      { code: '158', name: '74158', subCat: 'Bộ Chọn & Giải Mã', title: '4 bộ chọn dữ liệu / dồn kênh 2-sang-1, đảo', desc: '4 bộ chọn dữ liệu / dồn kênh (MUX) 2-sang-1, đảo', pkg: 'DIP-16' },
      { code: '159', name: '74159', subCat: 'Bộ Chọn & Giải Mã', title: 'Bộ giải mã / tách kênh 4-sang-16', desc: 'Bộ giải mã / tách kênh 4-sang-16, ngõ ra cực thu hở', pkg: 'DIP-16' },
      { code: '237', name: '74237', subCat: 'Bộ Chọn & Giải Mã', title: 'Bộ giải mã / tách kênh 3-sang-8 có chốt...', desc: 'Bộ giải mã / tách kênh 3-sang-8 có chốt địa chỉ, ngõ ra tích cực mức cao', pkg: 'DIP-16' },
      { code: '238', name: '74238', subCat: 'Bộ Chọn & Giải Mã', title: 'Bộ giải mã / tách kênh 3-sang-8', desc: 'Bộ giải mã / tách kênh 3-sang-8, ngõ ra tích cực mức cao', pkg: 'DIP-16' },
      { code: '239', name: '74239', subCat: 'Bộ Chọn & Giải Mã', title: '2 bộ giải mã / tách kênh 2-sang-4', desc: '2 bộ giải mã / tách kênh 2-sang-4, ngõ ra tích cực mức cao', pkg: 'DIP-16' },
      { code: '246', name: '74246', subCat: 'Bộ Chọn & Giải Mã', title: 'Bộ giải mã/lái LED 7 đoạn BCD ngõ ra cực...', desc: 'Bộ giải mã/lái LED 7 đoạn BCD ngõ ra cực thu hở chịu áp 30V', pkg: 'DIP-16' },
      { code: '247', name: '74247', subCat: 'Bộ Chọn & Giải Mã', title: 'Bộ giải mã/lái LED 7 đoạn BCD ngõ ra cực...', desc: 'Bộ giải mã/lái LED 7 đoạn BCD ngõ ra cực thu hở chịu áp 15V', pkg: 'DIP-16' },
      { code: '248', name: '74248', subCat: 'Bộ Chọn & Giải Mã', title: 'Bộ giải mã/lái LED 7 đoạn BCD có điện...', desc: 'Bộ giải mã/lái LED 7 đoạn BCD có điện trở kéo lên (Pull-up) nội', pkg: 'DIP-16' },
      { code: '249', name: '74249', subCat: 'Bộ Chọn & Giải Mã', title: 'Bộ giải mã / lái LED 7 đoạn BCD', desc: 'Bộ giải mã / lái LED 7 đoạn BCD, ngõ ra cực thu hở', pkg: 'DIP-16' },
      { code: '250', name: '74250', subCat: 'Bộ Chọn & Giải Mã', title: 'Bộ chọn dữ liệu / dồn kênh 1-sang-16', desc: 'Bộ chọn dữ liệu / dồn kênh (MUX) 1-sang-16', pkg: 'DIP-16' },
      { code: '251', name: '74251', subCat: 'Bộ Chọn & Giải Mã', title: 'Bộ chọn 8-sang-1 ngõ ra 3 trạng thái', desc: 'Bộ chọn 8-sang-1 ngõ ra 3 trạng thái', pkg: 'DIP-16' },
      { code: '253', name: '74253', subCat: 'Bộ Chọn & Giải Mã', title: '2 bộ chọn dữ liệu / dồn kênh 4-sang-1', desc: '2 bộ chọn dữ liệu / dồn kênh (MUX) 4-sang-1, ngõ ra 3 trạng thái', pkg: 'DIP-16' },
      { code: '257', name: '74257', subCat: 'Bộ Chọn & Giải Mã', title: 'Bộ chọn 2-sang-1 4-kênh 3 trạng thái', desc: 'Bộ chọn 2-sang-1 4-kênh 3 trạng thái', pkg: 'DIP-16' },
      { code: '258', name: '74258', subCat: 'Bộ Chọn & Giải Mã', title: '4 bộ chọn dữ liệu / dồn kênh 2-sang-1', desc: '4 bộ chọn dữ liệu / dồn kênh (MUX) 2-sang-1, ngõ ra đảo 3 trạng thái', pkg: 'DIP-16' },
      { code: '298', name: '74298', subCat: 'Bộ Chọn & Giải Mã', title: '4 bộ dồn kênh 2 ngõ vào có thanh ghi lưu trữ', desc: '4 bộ dồn kênh (MUX) 2 ngõ vào có thanh ghi lưu trữ', pkg: 'DIP-16' },
      { code: '347', name: '74347', subCat: 'Bộ Chọn & Giải Mã', title: 'Bộ giải mã/lái LED 7 đoạn BCD ngõ ra cực...', desc: 'Bộ giải mã/lái LED 7 đoạn BCD ngõ ra cực thu hở (bản áp thấp của 7447)', pkg: 'DIP-16' },
      { code: '348', name: '74348', subCat: 'Bộ Chọn & Giải Mã', title: 'Bộ mã hóa ưu tiên 8-sang-3', desc: 'Bộ mã hóa ưu tiên 8-sang-3, ngõ ra 3 trạng thái', pkg: 'DIP-14' },
      { code: '351', name: '74351', subCat: 'Bộ Chọn & Giải Mã', title: '2 bộ chọn dữ liệu / dồn kênh 8-sang-1...', desc: '2 bộ chọn dữ liệu / dồn kênh 8-sang-1 ngõ ra 3 trạng thái và 4 ngõ vào chung', pkg: 'DIP-16' },
      { code: '352', name: '74352', subCat: 'Bộ Chọn & Giải Mã', title: '2 bộ chọn dữ liệu / dồn kênh 4-sang-1', desc: '2 bộ chọn dữ liệu / dồn kênh (MUX) 4-sang-1, ngõ ra đảo', pkg: 'DIP-16' },
      { code: '353', name: '74353', subCat: 'Bộ Chọn & Giải Mã', title: '2 bộ chọn dữ liệu / dồn kênh 4-sang-1', desc: '2 bộ chọn dữ liệu / dồn kênh (MUX) 4-sang-1, ngõ ra đảo 3 trạng thái', pkg: 'DIP-16' },
      { code: '354', name: '74354', subCat: 'Bộ Chọn & Giải Mã', title: 'Bộ chọn dữ liệu / dồn kênh 8-sang-1 kèm...', desc: 'Bộ chọn dữ liệu / dồn kênh 8-sang-1 kèm chốt trong suốt, ngõ ra 3 trạng thái', pkg: 'DIP-16' },
      { code: '355', name: '74355', subCat: 'Bộ Chọn & Giải Mã', title: 'Bộ chọn dữ liệu / dồn kênh 8-sang-1 có...', desc: 'Bộ chọn dữ liệu / dồn kênh 8-sang-1 có thanh ghi trong suốt, ngõ ra cực thu hở', pkg: 'DIP-16' },
      { code: '356', name: '74356', subCat: 'Bộ Chọn & Giải Mã', title: 'Bộ chọn dữ liệu / dồn kênh 8-sang-1 kèm...', desc: 'Bộ chọn dữ liệu / dồn kênh 8-sang-1 kèm thanh ghi kích cạnh, ngõ ra 3 trạng thái', pkg: 'DIP-16' },
      { code: '357', name: '74357', subCat: 'Bộ Chọn & Giải Mã', title: 'Bộ chọn dữ liệu / dồn kênh 8-sang-1 kèm...', desc: 'Bộ chọn dữ liệu / dồn kênh 8-sang-1 kèm thanh ghi kích cạnh, ngõ ra cực thu hở', pkg: 'DIP-16' },
      { code: '398', name: '74398', subCat: 'Bộ Chọn & Giải Mã', title: '4 bộ dồn kênh 2 ngõ vào có lưu trữ và...', desc: '4 bộ dồn kênh (MUX) 2 ngõ vào có lưu trữ và ngõ ra bù', pkg: 'DIP-16' },
      { code: '399', name: '74399', subCat: 'Bộ Chọn & Giải Mã', title: '4 bộ dồn kênh 2 ngõ vào có thanh ghi lưu trữ', desc: '4 bộ dồn kênh (MUX) 2 ngõ vào có thanh ghi lưu trữ', pkg: 'DIP-16' },
      { code: '405', name: '74405', subCat: 'Bộ Chọn & Giải Mã', title: 'Bộ giải mã 1-sang-8', desc: 'Bộ giải mã 1-sang-8 (tương đương Intel 8205, mã UCY74S405)', pkg: 'DIP-16' },
      { code: '445', name: '74445', subCat: 'Bộ Chọn & Giải Mã', title: 'Bộ giải mã / lái BCD sang thập phân', desc: 'Bộ giải mã / lái BCD sang thập phân', pkg: 'DIP-16' },
      { code: '447', name: '74447', subCat: 'Bộ Chọn & Giải Mã', title: 'Bộ giải mã/lái LED 7 đoạn BCD', desc: 'Bộ giải mã/lái LED 7 đoạn BCD (bản áp thấp của 74247)', pkg: 'DIP-16' },
      { code: '450', name: '74450', subCat: 'Bộ Chọn & Giải Mã', title: 'Bộ chọn dữ liệu / dồn kênh 16-sang-1', desc: 'Bộ chọn dữ liệu / dồn kênh (MUX) 16-sang-1, ngõ ra bù', pkg: 'DIP-16' },
      { code: '451', name: '74451', subCat: 'Bộ Chọn & Giải Mã', title: '2 bộ chọn dữ liệu / dồn kênh 8-sang-1', desc: '2 bộ chọn dữ liệu / dồn kênh (MUX) 8-sang-1', pkg: 'DIP-16' },
      { code: '453', name: '74453', subCat: 'Bộ Chọn & Giải Mã', title: '4 bộ chọn dữ liệu / dồn kênh 4-sang-1', desc: '4 bộ chọn dữ liệu / dồn kênh (MUX) 4-sang-1', pkg: 'DIP-16' },
      { code: '537', name: '74537', subCat: 'Bộ Chọn & Giải Mã', title: 'Bộ giải mã BCD sang thập phân', desc: 'Bộ giải mã BCD sang thập phân, ngõ ra 3 trạng thái', pkg: 'DIP-16' },
      { code: '538', name: '74538', subCat: 'Bộ Chọn & Giải Mã', title: 'Bộ giải mã 1-sang-8, ngõ ra 3 trạng thái', desc: 'Bộ giải mã 1-sang-8, ngõ ra 3 trạng thái', pkg: 'DIP-16' },
      { code: '539', name: '74539', subCat: 'Bộ Chọn & Giải Mã', title: '2 bộ giải mã 1-sang-4, ngõ ra 3 trạng thái', desc: '2 bộ giải mã 1-sang-4, ngõ ra 3 trạng thái', pkg: 'DIP-16' },
      { code: '604', name: '74604', subCat: 'Bộ Chọn & Giải Mã', title: 'Bộ dồn kênh 8x2 ngõ vào có chốt, tốc độ cao', desc: 'Bộ dồn kênh 8x2 ngõ vào có chốt, tốc độ cao, ngõ ra 3 trạng thái', pkg: 'DIP-20' },
      { code: '606', name: '74606', subCat: 'Bộ Chọn & Giải Mã', title: 'Bộ dồn kênh 8x2 ngõ vào có chốt', desc: 'Bộ dồn kênh 8x2 ngõ vào có chốt, chống nhiễu xung (glitch-free), ngõ ra 3 trạng thái', pkg: 'DIP-20' },
      { code: '607', name: '74607', subCat: 'Bộ Chọn & Giải Mã', title: 'Bộ dồn kênh 8x2 ngõ vào có chốt', desc: 'Bộ dồn kênh 8x2 ngõ vào có chốt, chống nhiễu xung (glitch-free), ngõ ra cực thu hở', pkg: 'DIP-20' },
      { code: '646', name: '74646', subCat: 'Bộ Chọn & Giải Mã', title: 'Bộ thu phát bus / chốt / dồn kênh 8-bit', desc: 'Bộ thu phát bus / chốt / dồn kênh 8-bit, ngõ ra không đảo 3 trạng thái', pkg: 'DIP-20' },
      { code: '647', name: '74647', subCat: 'Bộ Chọn & Giải Mã', title: 'Bộ thu phát bus / chốt / dồn kênh 8-bit', desc: 'Bộ thu phát bus / chốt / dồn kênh 8-bit, ngõ ra không đảo cực thu hở', pkg: 'DIP-20' },
      { code: '648', name: '74648', subCat: 'Bộ Chọn & Giải Mã', title: 'Bộ thu phát bus / chốt / dồn kênh 8-bit', desc: 'Bộ thu phát bus / chốt / dồn kênh 8-bit, ngõ ra đảo 3 trạng thái', pkg: 'DIP-20' },
      { code: '649', name: '74649', subCat: 'Bộ Chọn & Giải Mã', title: 'Bộ thu phát bus / chốt / dồn kênh 8-bit', desc: 'Bộ thu phát bus / chốt / dồn kênh 8-bit, ngõ ra đảo cực thu hở', pkg: 'DIP-20' },
      { code: '748', name: '74748', subCat: 'Bộ Chọn & Giải Mã', title: 'Bộ mã hóa ưu tiên 8-sang-3', desc: 'Bộ mã hóa ưu tiên 8-sang-3', pkg: 'DIP-14' },
      { code: '783', name: '74783', subCat: 'Bộ Chọn & Giải Mã', title: 'Bộ dồn kênh địa chỉ đồng bộ', desc: 'Bộ dồn kênh địa chỉ đồng bộ', pkg: 'DIP-16' },
      { code: '848', name: '74848', subCat: 'Bộ Chọn & Giải Mã', title: 'Bộ mã hóa ưu tiên 8-sang-3', desc: 'Bộ mã hóa ưu tiên 8-sang-3, ngõ ra 3 trạng thái', pkg: 'DIP-14' },
      { code: '857', name: '74857', subCat: 'Bộ Chọn & Giải Mã', title: '6 bộ chọn dữ liệu / dồn kênh 2-sang-1', desc: '6 bộ chọn dữ liệu / dồn kênh (MUX) 2-sang-1, ngõ ra 3 trạng thái', pkg: 'DIP-16' },
      { code: '915', name: '74915', subCat: 'Bộ Chọn & Giải Mã', title: 'Bộ giải mã LED 7 đoạn sang BCD', desc: 'Bộ giải mã LED 7 đoạn sang BCD', pkg: 'DIP-16' },
      { code: '922', name: '74922', subCat: 'Bộ Chọn & Giải Mã', title: 'Bộ mã hóa bàn phím 16 phím', desc: 'Bộ mã hóa bàn phím 16 phím', pkg: 'DIP-16' },
      { code: '923', name: '74923', subCat: 'Bộ Chọn & Giải Mã', title: 'Bộ mã hóa bàn phím 20 phím', desc: 'Bộ mã hóa bàn phím 20 phím', pkg: 'DIP-20' },
      { code: '4028', name: '744028', subCat: 'Bộ Chọn & Giải Mã', title: 'Bộ giải mã BCD sang thập phân', desc: 'Bộ giải mã BCD sang thập phân', pkg: 'DIP-16' },
      { code: '4051', name: '744051', subCat: 'Bộ Chọn & Giải Mã', title: 'Bộ dồn/tách kênh analog CMOS tốc độ cao...', desc: 'Bộ dồn/tách kênh analog CMOS tốc độ cao 8 kênh', pkg: 'DIP-16' },
      { code: '4052', name: '744052', subCat: 'Bộ Chọn & Giải Mã', title: '2 bộ dồn/tách kênh Analog 4 kênh', desc: '2 bộ dồn/tách kênh Analog 4 kênh', pkg: 'DIP-16' },
      { code: '4053', name: '744053', subCat: 'Bộ Chọn & Giải Mã', title: '3 bộ dồn/tách kênh Analog 2 kênh', desc: '3 bộ dồn/tách kênh Analog 2 kênh', pkg: 'DIP-16' },
      { code: '4067', name: '744067', subCat: 'Bộ Chọn & Giải Mã', title: 'Bộ dồn/tách kênh Analog 16 kênh', desc: 'Bộ dồn/tách kênh Analog 16 kênh', pkg: 'DIP-16' },
      { code: '4351', name: '744351', subCat: 'Bộ Chọn & Giải Mã', title: 'Bộ dồn/tách kênh Analog 8 kênh, có mạch chốt', desc: 'Bộ dồn/tách kênh Analog 8 kênh, có mạch chốt', pkg: 'DIP-16' },
      { code: '4353', name: '744353', subCat: 'Bộ Chọn & Giải Mã', title: '3 bộ dồn/tách kênh Analog 2 kênh', desc: '3 bộ dồn/tách kênh Analog 2 kênh, có mạch chốt', pkg: 'DIP-16' },
      { code: '4511', name: '744511', subCat: 'Bộ Chọn & Giải Mã', title: 'Bộ giải mã BCD sang LED 7 đoạn', desc: 'Bộ giải mã BCD sang LED 7 đoạn', pkg: 'DIP-16' },
      { code: '4514', name: '744514', subCat: 'Bộ Chọn & Giải Mã', title: 'Bộ giải mã / tách kênh 4-sang-16 có chốt...', desc: 'Bộ giải mã / tách kênh 4-sang-16 có chốt ngõ vào', pkg: 'DIP-24' },

      // --- BỘ ĐỆM & BUS ---
      { code: '06', name: '7406', subCat: 'Bộ Đệm & Bus', title: '6 bộ đệm đảo cực thu hở áp cao 30V', desc: '6 bộ đệm đảo cực thu hở áp cao 30V', pkg: 'DIP-14' },
      { code: '07', name: '7407', subCat: 'Bộ Đệm & Bus', title: '6 bộ đệm không đảo cực thu hở 30V', desc: '6 bộ đệm không đảo cực thu hở 30V', pkg: 'DIP-14' },
      { code: '16', name: '7416', subCat: 'Bộ Đệm & Bus', title: '6 bộ đệm đảo / mạch lái', desc: '6 bộ đệm đảo / mạch lái, ngõ ra cực thu hở chịu áp 15V', pkg: 'DIP-14' },
      { code: '17', name: '7417', subCat: 'Bộ Đệm & Bus', title: '6 bộ đệm / mạch lái', desc: '6 bộ đệm / mạch lái, ngõ ra cực thu hở chịu áp 15V', pkg: 'DIP-14' },
      { code: '28', name: '7428', subCat: 'Bộ Đệm & Bus', title: '4 bộ đệm NOR 2 ngõ vào', desc: '4 bộ đệm NOR 2 ngõ vào', pkg: 'DIP-14' },
      { code: '33', name: '7433', subCat: 'Bộ Đệm & Bus', title: '4 bộ đệm NOR 2 ngõ vào, ngõ ra cực thu hở', desc: '4 bộ đệm NOR 2 ngõ vào, ngõ ra cực thu hở', pkg: 'DIP-14' },
      { code: '37', name: '7437', subCat: 'Bộ Đệm & Bus', title: '4 bộ đệm NAND 2 ngõ vào', desc: '4 bộ đệm NAND 2 ngõ vào', pkg: 'DIP-14' },
      { code: '38', name: '7438', subCat: 'Bộ Đệm & Bus', title: '4 bộ đệm NAND 2 ngõ vào, ngõ ra cực thu hở', desc: '4 bộ đệm NAND 2 ngõ vào, ngõ ra cực thu hở', pkg: 'DIP-14' },
      { code: '39', name: '7439', subCat: 'Bộ Đệm & Bus', title: '4 bộ đệm NAND 2 ngõ vào cực thu hở', desc: '4 bộ đệm NAND 2 ngõ vào cực thu hở (đảo chân vào/ra, chức năng giống 7438)', pkg: 'DIP-14' },
      { code: '40', name: '7440', subCat: 'Bộ Đệm & Bus', title: '2 bộ đệm NAND 4 ngõ vào', desc: '2 bộ đệm NAND 4 ngõ vào', pkg: 'DIP-14' },
      { code: '125', name: '74125', subCat: 'Bộ Đệm & Bus', title: '4 bộ đệm 3 trạng thái kích mức thấp', desc: '4 bộ đệm 3 trạng thái kích mức thấp', pkg: 'DIP-14' },
      { code: '126', name: '74126', subCat: 'Bộ Đệm & Bus', title: '4 bộ đệm 3 trạng thái kích mức cao', desc: '4 bộ đệm 3 trạng thái kích mức cao', pkg: 'DIP-14' },
      { code: '128', name: '74128', subCat: 'Bộ Đệm & Bus', title: '4 mạch lái đường truyền NOR 2 ngõ vào', desc: '4 mạch lái đường truyền NOR 2 ngõ vào', pkg: 'DIP-14' },
      { code: '130', name: '74130', subCat: 'Bộ Đệm & Bus', title: '4 cổng đệm AND 2 ngõ vào', desc: '4 cổng đệm AND 2 ngõ vào, ngõ ra cực thu hở chịu áp 30V', pkg: 'DIP-14' },
      { code: '131', name: '74131', subCat: 'Bộ Đệm & Bus', title: '4 cổng đệm AND 2 ngõ vào', desc: '4 cổng đệm AND 2 ngõ vào, ngõ ra cực thu hở chịu áp 15V', pkg: 'DIP-14' },
      { code: '140', name: '74140', subCat: 'Bộ Đệm & Bus', title: '2 mạch lái đường truyền NAND 4 ngõ vào', desc: '2 mạch lái đường truyền NAND 4 ngõ vào', pkg: 'DIP-14' },
      { code: '210', name: '74210', subCat: 'Bộ Đệm & Bus', title: 'Bộ đệm 8-bit', desc: 'Bộ đệm 8-bit', pkg: 'DIP-20' },
      { code: '226', name: '74226', subCat: 'Bộ Đệm & Bus', title: 'Bộ thu phát bus 4-bit song song có chốt', desc: 'Bộ thu phát bus 4-bit song song có chốt, ngõ ra 3 trạng thái', pkg: 'DIP-20' },
      { code: '230', name: '74230', subCat: 'Bộ Đệm & Bus', title: 'Bộ đệm/lái 8-bit ngõ ra 3 trạng thái', desc: 'Bộ đệm/lái 8-bit ngõ ra 3 trạng thái, ngõ vào thuận và bù', pkg: 'DIP-20' },
      { code: '231', name: '74231', subCat: 'Bộ Đệm & Bus', title: 'Bộ đệm và lái đường truyền 8-bit ngõ ra...', desc: 'Bộ đệm và lái đường truyền 8-bit ngõ ra 3 trạng thái, ngõ vào cho phép bù G và /G', pkg: 'DIP-20' },
      { code: '240', name: '74240', subCat: 'Bộ Đệm & Bus', title: 'Bộ đệm Bus 8 đường đảo 3 trạng thái', desc: 'Bộ đệm Bus 8 đường đảo 3 trạng thái', pkg: 'DIP-20' },
      { code: '241', name: '74241', subCat: 'Bộ Đệm & Bus', title: 'Bộ đệm Bus 8 đường 3 trạng thái', desc: 'Bộ đệm Bus 8 đường 3 trạng thái', pkg: 'DIP-20' },
      { code: '242', name: '74242', subCat: 'Bộ Đệm & Bus', title: 'Bộ thu phát bus 4-bit', desc: 'Bộ thu phát bus 4-bit, ngõ ra đảo 3 trạng thái', pkg: 'DIP-20' },
      { code: '243', name: '74243', subCat: 'Bộ Đệm & Bus', title: 'Bộ thu phát bus 4-bit', desc: 'Bộ thu phát bus 4-bit, ngõ ra không đảo 3 trạng thái', pkg: 'DIP-20' },
      { code: '244', name: '74244', subCat: 'Bộ Đệm & Bus', title: 'Bộ đệm Bus 8 đường không đảo 3S', desc: 'Bộ đệm Bus 8 đường không đảo 3S', pkg: 'DIP-20' },
      { code: '245', name: '74245', subCat: 'Bộ Đệm & Bus', title: 'Bộ thu phát Bus 8-bit 2 chiều', desc: 'Bộ thu phát Bus 8-bit 2 chiều', pkg: 'DIP-20' },
      { code: '310', name: '74310', subCat: 'Bộ Đệm & Bus', title: 'Bộ đệm 8-bit ngõ vào kích Schmitt Trigger', desc: 'Bộ đệm 8-bit ngõ vào kích Schmitt Trigger', pkg: 'DIP-20' },
      { code: '340', name: '74340', subCat: 'Bộ Đệm & Bus', title: 'Bộ đệm 8-bit ngõ vào Schmitt Trigger', desc: 'Bộ đệm 8-bit ngõ vào Schmitt Trigger, ngõ ra đảo 3 trạng thái', pkg: 'DIP-20' },
      { code: '341', name: '74341', subCat: 'Bộ Đệm & Bus', title: 'Bộ đệm 8-bit ngõ vào Schmitt Trigger', desc: 'Bộ đệm 8-bit ngõ vào Schmitt Trigger, ngõ ra không đảo 3 trạng thái', pkg: 'DIP-20' },
      { code: '344', name: '74344', subCat: 'Bộ Đệm & Bus', title: 'Bộ đệm 8-bit ngõ vào Schmitt Trigger', desc: 'Bộ đệm 8-bit ngõ vào Schmitt Trigger, ngõ ra không đảo 3 trạng thái', pkg: 'DIP-20' },
      { code: '365', name: '74365', subCat: 'Bộ Đệm & Bus', title: '6 bộ đệm, ngõ ra không đảo 3 trạng thái', desc: '6 bộ đệm, ngõ ra không đảo 3 trạng thái', pkg: 'DIP-14' },
      { code: '366', name: '74366', subCat: 'Bộ Đệm & Bus', title: '6 bộ đệm, ngõ ra đảo 3 trạng thái', desc: '6 bộ đệm, ngõ ra đảo 3 trạng thái', pkg: 'DIP-14' },
      { code: '367', name: '74367', subCat: 'Bộ Đệm & Bus', title: '6 bộ đệm, ngõ ra không đảo 3 trạng thái', desc: '6 bộ đệm, ngõ ra không đảo 3 trạng thái', pkg: 'DIP-14' },
      { code: '368', name: '74368', subCat: 'Bộ Đệm & Bus', title: '6 bộ đệm, ngõ ra đảo 3 trạng thái', desc: '6 bộ đệm, ngõ ra đảo 3 trạng thái', pkg: 'DIP-14' },
      { code: '412', name: '74412', subCat: 'Bộ Đệm & Bus', title: 'Chốt 8-bit có đệm đa chế độ', desc: 'Chốt 8-bit có đệm đa chế độ, ngõ ra 3 trạng thái và chân xóa Clear', pkg: 'DIP-20' },
      { code: '436', name: '74436', subCat: 'Bộ Đệm & Bus', title: 'Mạch lái đường truyền / bộ nhớ giao tiếp...', desc: 'Mạch lái đường truyền / bộ nhớ giao tiếp MOS có trở giảm chấn ngõ ra', pkg: 'DIP-14' },
      { code: '437', name: '74437', subCat: 'Bộ Đệm & Bus', title: 'Mạch lái đường truyền / lái bộ nhớ giao...', desc: 'Mạch lái đường truyền / lái bộ nhớ giao tiếp RAM MOS', pkg: 'DIP-14' },
      { code: '440', name: '74440', subCat: 'Bộ Đệm & Bus', title: 'Bộ thu phát bus 3 hướng 4-bit', desc: 'Bộ thu phát bus 3 hướng 4-bit, ngõ ra không đảo cực thu hở', pkg: 'DIP-20' },
      { code: '441', name: '74441', subCat: 'Bộ Đệm & Bus', title: 'Bộ thu phát bus 3 hướng 4-bit', desc: 'Bộ thu phát bus 3 hướng 4-bit, ngõ ra đảo cực thu hở', pkg: 'DIP-20' },
      { code: '442', name: '74442', subCat: 'Bộ Đệm & Bus', title: 'Bộ thu phát bus 3 hướng 4-bit', desc: 'Bộ thu phát bus 3 hướng 4-bit, ngõ ra không đảo 3 trạng thái', pkg: 'DIP-20' },
      { code: '443', name: '74443', subCat: 'Bộ Đệm & Bus', title: 'Bộ thu phát bus 3 hướng 4-bit', desc: 'Bộ thu phát bus 3 hướng 4-bit, ngõ ra đảo 3 trạng thái', pkg: 'DIP-20' },
      { code: '444', name: '74444', subCat: 'Bộ Đệm & Bus', title: 'Bộ thu phát bus 3 hướng 4-bit ngõ ra 3...', desc: 'Bộ thu phát bus 3 hướng 4-bit ngõ ra 3 trạng thái đảo và không đảo', pkg: 'DIP-20' },
      { code: '446', name: '74446', subCat: 'Bộ Đệm & Bus', title: '4 bộ thu phát bus có chân điều khiển hướng', desc: '4 bộ thu phát bus có chân điều khiển hướng', pkg: 'DIP-20' },
      { code: '448', name: '74448', subCat: 'Bộ Đệm & Bus', title: 'Bộ thu phát bus 3 hướng 4-bit ngõ ra cực...', desc: 'Bộ thu phát bus 3 hướng 4-bit ngõ ra cực thu hở đảo và không đảo', pkg: 'DIP-20' },
      { code: '449', name: '74449', subCat: 'Bộ Đệm & Bus', title: '4 bộ thu phát bus có chân điều khiển hướng', desc: '4 bộ thu phát bus có chân điều khiển hướng, ngõ ra thuận', pkg: 'DIP-20' },
      { code: '465', name: '74465', subCat: 'Bộ Đệm & Bus', title: 'Bộ đệm 8-bit, ngõ ra thuận 3 trạng thái', desc: 'Bộ đệm 8-bit, ngõ ra thuận 3 trạng thái', pkg: 'DIP-20' },
      { code: '466', name: '74466', subCat: 'Bộ Đệm & Bus', title: 'Bộ đệm 8-bit, ngõ ra đảo 3 trạng thái', desc: 'Bộ đệm 8-bit, ngõ ra đảo 3 trạng thái', pkg: 'DIP-20' },
      { code: '467', name: '74467', subCat: 'Bộ Đệm & Bus', title: 'Bộ đệm 8-bit, ngõ ra thuận 3 trạng thái', desc: 'Bộ đệm 8-bit, ngõ ra thuận 3 trạng thái', pkg: 'DIP-20' },
      { code: '468', name: '74468', subCat: 'Bộ Đệm & Bus', title: 'Bộ đệm 8-bit, ngõ ra đảo 3 trạng thái', desc: 'Bộ đệm 8-bit, ngõ ra đảo 3 trạng thái', pkg: 'DIP-20' },
      { code: '540', name: '74540', subCat: 'Bộ Đệm & Bus', title: 'Bộ đệm 8-bit đảo, ngõ ra 3 trạng thái', desc: 'Bộ đệm 8-bit đảo, ngõ ra 3 trạng thái', pkg: 'DIP-20' },
      { code: '541', name: '74541', subCat: 'Bộ Đệm & Bus', title: 'Bộ đệm Bus 8 đường chân thẳng hàng', desc: 'Bộ đệm Bus 8 đường chân thẳng hàng', pkg: 'DIP-20' },
      { code: '544', name: '74544', subCat: 'Bộ Đệm & Bus', title: 'Bộ thu phát bus có thanh ghi', desc: 'Bộ thu phát bus có thanh ghi, ngõ ra 3 trạng thái', pkg: 'DIP-20' },
      { code: '580', name: '74580', subCat: 'Bộ Đệm & Bus', title: 'Bộ thu phát bus / chốt 8-bit', desc: 'Bộ thu phát bus / chốt 8-bit, ngõ ra đảo 3 trạng thái', pkg: 'DIP-20' },
      { code: '620', name: '74620', subCat: 'Bộ Đệm & Bus', title: 'Bộ thu phát bus 8-bit, đảo', desc: 'Bộ thu phát bus 8-bit, đảo, ngõ ra 3 trạng thái', pkg: 'DIP-20' },
      { code: '621', name: '74621', subCat: 'Bộ Đệm & Bus', title: 'Bộ thu phát bus 8-bit, không đảo', desc: 'Bộ thu phát bus 8-bit, không đảo, ngõ ra cực thu hở', pkg: 'DIP-20' },
      { code: '622', name: '74622', subCat: 'Bộ Đệm & Bus', title: 'Bộ thu phát bus 8-bit, đảo', desc: 'Bộ thu phát bus 8-bit, đảo, ngõ ra cực thu hở', pkg: 'DIP-20' },
      { code: '623', name: '74623', subCat: 'Bộ Đệm & Bus', title: 'Bộ thu phát bus 8-bit, không đảo', desc: 'Bộ thu phát bus 8-bit, không đảo, ngõ ra 3 trạng thái', pkg: 'DIP-20' },
      { code: '638', name: '74638', subCat: 'Bộ Đệm & Bus', title: 'Bộ thu phát bus 8-bit', desc: 'Bộ thu phát bus 8-bit, ngõ ra đảo 3 trạng thái', pkg: 'DIP-20' },
      { code: '639', name: '74639', subCat: 'Bộ Đệm & Bus', title: 'Bộ thu phát bus 8-bit', desc: 'Bộ thu phát bus 8-bit, ngõ ra không đảo 3 trạng thái', pkg: 'DIP-20' },
      { code: '640', name: '74640', subCat: 'Bộ Đệm & Bus', title: 'Bộ thu phát Bus 8-bit đảo 2 chiều', desc: 'Bộ thu phát Bus 8-bit đảo 2 chiều', pkg: 'DIP-20' },
      { code: '641', name: '74641', subCat: 'Bộ Đệm & Bus', title: 'Bộ thu phát bus 8-bit', desc: 'Bộ thu phát bus 8-bit, ngõ ra không đảo cực thu hở', pkg: 'DIP-20' },
      { code: '642', name: '74642', subCat: 'Bộ Đệm & Bus', title: 'Bộ thu phát bus 8-bit, ngõ ra đảo cực thu hở', desc: 'Bộ thu phát bus 8-bit, ngõ ra đảo cực thu hở', pkg: 'DIP-20' },
      { code: '643', name: '74643', subCat: 'Bộ Đệm & Bus', title: 'Bộ thu phát bus 8-bit ngõ ra 3 trạng...', desc: 'Bộ thu phát bus 8-bit ngõ ra 3 trạng thái kết hợp đảo và không đảo', pkg: 'DIP-20' },
      { code: '644', name: '74644', subCat: 'Bộ Đệm & Bus', title: 'Bộ thu phát bus 8-bit ngõ ra cực thu hở...', desc: 'Bộ thu phát bus 8-bit ngõ ra cực thu hở kết hợp đảo và không đảo', pkg: 'DIP-20' },
      { code: '645', name: '74645', subCat: 'Bộ Đệm & Bus', title: 'Bộ thu phát Bus 8-bit không đảo 2 chiều', desc: 'Bộ thu phát Bus 8-bit không đảo 2 chiều', pkg: 'DIP-20' },
      { code: '651', name: '74651', subCat: 'Bộ Đệm & Bus', title: 'Bộ thu phát bus / thanh ghi 8-bit', desc: 'Bộ thu phát bus / thanh ghi 8-bit, ngõ ra đảo 3 trạng thái', pkg: 'DIP-20' },
      { code: '652', name: '74652', subCat: 'Bộ Đệm & Bus', title: 'Bộ thu phát bus / thanh ghi 8-bit', desc: 'Bộ thu phát bus / thanh ghi 8-bit, ngõ ra không đảo 3 trạng thái', pkg: 'DIP-20' },
      { code: '653', name: '74653', subCat: 'Bộ Đệm & Bus', title: 'Bộ thu phát bus / thanh ghi 8-bit', desc: 'Bộ thu phát bus / thanh ghi 8-bit, ngõ ra đảo 3 trạng thái và cực thu hở', pkg: 'DIP-20' },
      { code: '654', name: '74654', subCat: 'Bộ Đệm & Bus', title: 'Bộ thu phát bus / thanh ghi 8-bit', desc: 'Bộ thu phát bus / thanh ghi 8-bit, ngõ ra không đảo 3 trạng thái và cực thu hở', pkg: 'DIP-20' },
      { code: '658', name: '74658', subCat: 'Bộ Đệm & Bus', title: 'Bộ thu phát bus 8-bit có bit chẵn lẻ', desc: 'Bộ thu phát bus 8-bit có bit chẵn lẻ, ngõ ra đảo', pkg: 'DIP-20' },
      { code: '659', name: '74659', subCat: 'Bộ Đệm & Bus', title: 'Bộ thu phát bus 8-bit có bit chẵn lẻ', desc: 'Bộ thu phát bus 8-bit có bit chẵn lẻ, ngõ ra không đảo', pkg: 'DIP-20' },
      { code: '664', name: '74664', subCat: 'Bộ Đệm & Bus', title: 'Bộ thu phát bus 8-bit có bit chẵn lẻ', desc: 'Bộ thu phát bus 8-bit có bit chẵn lẻ, ngõ ra đảo', pkg: 'DIP-20' },
      { code: '665', name: '74665', subCat: 'Bộ Đệm & Bus', title: 'Bộ thu phát bus 8-bit có bit chẵn lẻ', desc: 'Bộ thu phát bus 8-bit có bit chẵn lẻ, ngõ ra không đảo', pkg: 'DIP-20' },
      { code: '740', name: '74740', subCat: 'Bộ Đệm & Bus', title: 'Bộ đệm / lái đường truyền 8-bit, đảo', desc: 'Bộ đệm / lái đường truyền 8-bit, đảo, ngõ ra 3 trạng thái', pkg: 'DIP-20' },
      { code: '741', name: '74741', subCat: 'Bộ Đệm & Bus', title: 'Bộ đệm/lái đường truyền 8-bit không đảo...', desc: 'Bộ đệm/lái đường truyền 8-bit không đảo ngõ ra 3 trạng thái, chân cho phép hỗn hợp', pkg: 'DIP-20' },
      { code: '744', name: '74744', subCat: 'Bộ Đệm & Bus', title: 'Bộ đệm / lái đường truyền 8-bit, không đảo', desc: 'Bộ đệm / lái đường truyền 8-bit, không đảo, ngõ ra 3 trạng thái', pkg: 'DIP-20' },
      { code: '795', name: '74795', subCat: 'Bộ Đệm & Bus', title: 'Bộ đệm 8-bit, ngõ ra 3 trạng thái', desc: 'Bộ đệm 8-bit, ngõ ra 3 trạng thái', pkg: 'DIP-20' },
      { code: '796', name: '74796', subCat: 'Bộ Đệm & Bus', title: 'Bộ đệm 8-bit, ngõ ra 3 trạng thái', desc: 'Bộ đệm 8-bit, ngõ ra 3 trạng thái', pkg: 'DIP-20' },
      { code: '797', name: '74797', subCat: 'Bộ Đệm & Bus', title: 'Bộ đệm 8-bit, ngõ ra 3 trạng thái', desc: 'Bộ đệm 8-bit, ngõ ra 3 trạng thái', pkg: 'DIP-20' },
      { code: '798', name: '74798', subCat: 'Bộ Đệm & Bus', title: 'Bộ đệm 8-bit, ngõ ra 3 trạng thái', desc: 'Bộ đệm 8-bit, ngõ ra 3 trạng thái', pkg: 'DIP-20' },
      { code: '901', name: '74901', subCat: 'Bộ Đệm & Bus', title: '6 bộ đệm đảo TTL', desc: '6 bộ đệm đảo TTL', pkg: 'DIP-14' },
      { code: '902', name: '74902', subCat: 'Bộ Đệm & Bus', title: '6 bộ đệm không đảo TTL', desc: '6 bộ đệm không đảo TTL', pkg: 'DIP-14' },
      { code: '903', name: '74903', subCat: 'Bộ Đệm & Bus', title: '6 bộ đệm đảo CMOS', desc: '6 bộ đệm đảo CMOS', pkg: 'DIP-14' },
      { code: '904', name: '74904', subCat: 'Bộ Đệm & Bus', title: '6 bộ đệm không đảo CMOS', desc: '6 bộ đệm không đảo CMOS', pkg: 'DIP-14' },
      { code: '906', name: '74906', subCat: 'Bộ Đệm & Bus', title: '6 bộ đệm kênh N cực máng hở', desc: '6 bộ đệm kênh N cực máng hở (open-drain)', pkg: 'DIP-14' },
      { code: '907', name: '74907', subCat: 'Bộ Đệm & Bus', title: '6 bộ đệm kênh P cực máng hở', desc: '6 bộ đệm kênh P cực máng hở (open-drain)', pkg: 'DIP-14' },
      { code: '941', name: '74941', subCat: 'Bộ Đệm & Bus', title: 'Bộ đệm thu/phát và lái đường truyền bus...', desc: 'Bộ đệm thu/phát và lái đường truyền bus 8-bit', pkg: 'DIP-20' },
      { code: '1005', name: '741005', subCat: 'Bộ Đệm & Bus', title: '6 bộ đệm đảo, ngõ ra cực thu hở', desc: '6 bộ đệm đảo, ngõ ra cực thu hở', pkg: 'DIP-14' },
      { code: '1035', name: '741035', subCat: 'Bộ Đệm & Bus', title: '6 bộ đệm không đảo, ngõ ra cực thu hở', desc: '6 bộ đệm không đảo, ngõ ra cực thu hở', pkg: 'DIP-14' },
      { code: '2961', name: '742961', subCat: 'Bộ Đệm & Bus', title: 'Bộ đệm bus sửa lỗi EDAC, ngõ ra đảo', desc: 'Bộ đệm bus sửa lỗi EDAC, ngõ ra đảo', pkg: 'DIP-14' },
      { code: '2962', name: '742962', subCat: 'Bộ Đệm & Bus', title: 'Bộ đệm bus sửa lỗi EDAC, ngõ ra không đảo', desc: 'Bộ đệm bus sửa lỗi EDAC, ngõ ra không đảo', pkg: 'DIP-14' },
      { code: '4049', name: '744049', subCat: 'Bộ Đệm & Bus', title: '6 bộ đệm đảo', desc: '6 bộ đệm đảo', pkg: 'DIP-14' },
      { code: '4050', name: '744050', subCat: 'Bộ Đệm & Bus', title: '6 bộ đệm / chuyển mức logic', desc: '6 bộ đệm / chuyển mức logic (không đảo)', pkg: 'DIP-14' },
      { code: '7007', name: '747007', subCat: 'Bộ Đệm & Bus', title: '6 bộ đệm', desc: '6 bộ đệm', pkg: 'DIP-14' },
      { code: '7014', name: '747014', subCat: 'Bộ Đệm & Bus', title: '6 bộ đệm không đảo Schmitt Trigger', desc: '6 bộ đệm không đảo Schmitt Trigger', pkg: 'DIP-14' },

      // --- SỐ HỌC & SO SÁNH ---
      { code: '80', name: '7480', subCat: 'Số Học & So Sánh', title: 'Bộ cộng đầy đủ có cổng điều khiển', desc: 'Bộ cộng đầy đủ có cổng điều khiển', pkg: 'DIP-14' },
      { code: '82', name: '7482', subCat: 'Số Học & So Sánh', title: 'Bộ cộng đầy đủ nhị phân 2-bit', desc: 'Bộ cộng đầy đủ nhị phân 2-bit', pkg: 'DIP-14' },
      { code: '83', name: '7483', subCat: 'Số Học & So Sánh', title: 'Bộ cộng nhị phân 4-bit có nhớ', desc: 'Bộ cộng nhị phân 4-bit có nhớ', pkg: 'DIP-16' },
      { code: '85', name: '7485', subCat: 'Số Học & So Sánh', title: 'Bộ so sánh độ lớn nhị phân 4-bit', desc: 'Bộ so sánh độ lớn nhị phân 4-bit', pkg: 'DIP-16' },
      { code: '97', name: '7497', subCat: 'Số Học & So Sánh', title: 'Bộ nhân tần số xung nhị phân 6-bit đồng bộ', desc: 'Bộ nhân tần số xung nhị phân 6-bit đồng bộ', pkg: 'DIP-14' },
      { code: '167', name: '74167', subCat: 'Số Học & So Sánh', title: 'Bộ nhân tần số xung thập phân đồng bộ', desc: 'Bộ nhân tần số xung thập phân đồng bộ', pkg: 'DIP-14' },
      { code: '180', name: '74180', subCat: 'Số Học & So Sánh', title: 'Bộ tạo / kiểm tra bit chẵn lẻ 9-bit', desc: 'Bộ tạo / kiểm tra bit chẵn lẻ 9-bit', pkg: 'DIP-14' },
      { code: '181', name: '74181', subCat: 'Số Học & So Sánh', title: 'Khối số học logic ALU 4-bit', desc: 'Khối số học logic ALU 4-bit', pkg: 'DIP-24' },
      { code: '183', name: '74183', subCat: 'Số Học & So Sánh', title: 'Bộ cộng đầy đủ lưu bit nhớ kép', desc: 'Bộ cộng đầy đủ lưu bit nhớ kép (Carry-Save)', pkg: 'DIP-14' },
      { code: '261', name: '74261', subCat: 'Số Học & So Sánh', title: 'Bộ nhân nhị phân song song 2-bit x 4-bit', desc: 'Bộ nhân nhị phân song song 2-bit x 4-bit', pkg: 'DIP-16' },
      { code: '274', name: '74274', subCat: 'Số Học & So Sánh', title: 'Bộ nhân nhị phân 4-bit x 4-bit', desc: 'Bộ nhân nhị phân 4-bit x 4-bit', pkg: 'DIP-16' },
      { code: '280', name: '74280', subCat: 'Số Học & So Sánh', title: 'Bộ kiểm tra / tạo bit chẵn lẻ 9-bit', desc: 'Bộ kiểm tra / tạo bit chẵn lẻ 9-bit', pkg: 'DIP-14' },
      { code: '283', name: '74283', subCat: 'Số Học & So Sánh', title: 'Bộ cộng nhị phân 4-bit tốc độ cao', desc: 'Bộ cộng nhị phân 4-bit tốc độ cao', pkg: 'DIP-16' },
      { code: '284', name: '74284', subCat: 'Số Học & So Sánh', title: 'Bộ nhân nhị phân song song 4-bit x 4-bit', desc: 'Bộ nhân nhị phân song song 4-bit x 4-bit (4 bit thấp của tích)', pkg: 'DIP-16' },
      { code: '285', name: '74285', subCat: 'Số Học & So Sánh', title: 'Bộ nhân nhị phân song song 4-bit x 4-bit', desc: 'Bộ nhân nhị phân song song 4-bit x 4-bit (4 bit cao của tích)', pkg: 'DIP-16' },
      { code: '286', name: '74286', subCat: 'Số Học & So Sánh', title: 'Bộ tạo/kiểm tra bit chẵn lẻ 9-bit kèm...', desc: 'Bộ tạo/kiểm tra bit chẵn lẻ 9-bit kèm cổng I/O đệm bus', pkg: 'DIP-14' },
      { code: '381', name: '74381', subCat: 'Số Học & So Sánh', title: 'Khối số học logic / tạo hàm 4-bit có ngõ...', desc: 'Khối số học logic (ALU) / tạo hàm 4-bit có ngõ ra Generate và Propagate', pkg: 'DIP-16' },
      { code: '382', name: '74382', subCat: 'Số Học & So Sánh', title: 'Khối số học logic / tạo hàm 4-bit có ngõ...', desc: 'Khối số học logic (ALU) / tạo hàm 4-bit có ngõ ra nhớ gợn và tràn số', pkg: 'DIP-16' },
      { code: '384', name: '74384', subCat: 'Số Học & So Sánh', title: 'Bộ nhân bù hai 8-bit x 1-bit', desc: 'Bộ nhân bù hai 8-bit x 1-bit', pkg: 'DIP-20' },
      { code: '385', name: '74385', subCat: 'Số Học & So Sánh', title: '4 bộ cộng/trừ 4-bit', desc: '4 bộ cộng/trừ 4-bit', pkg: 'DIP-16' },
      { code: '408', name: '74408', subCat: 'Số Học & So Sánh', title: 'Mạng kiểm tra chẵn lẻ 8-bit', desc: 'Mạng kiểm tra chẵn lẻ 8-bit', pkg: 'DIP-20' },
      { code: '456', name: '74456', subCat: 'Số Học & So Sánh', title: 'Bộ cộng số thập phân mã nhị phân tự nhiên', desc: 'Bộ cộng số thập phân mã nhị phân tự nhiên (NBCD)', pkg: 'DIP-16' },
      { code: '518', name: '74518', subCat: 'Số Học & So Sánh', title: 'Bộ so sánh 8-bit ngõ ra cực thu hở', desc: 'Bộ so sánh 8-bit ngõ ra cực thu hở, có trở kéo lên ngõ vào', pkg: 'DIP-20' },
      { code: '519', name: '74519', subCat: 'Số Học & So Sánh', title: 'Bộ so sánh 8-bit, ngõ ra cực thu hở', desc: 'Bộ so sánh 8-bit, ngõ ra cực thu hở', pkg: 'DIP-20' },
      { code: '520', name: '74520', subCat: 'Số Học & So Sánh', title: 'Bộ so sánh 8-bit ngõ ra đẩy kéo đảo', desc: 'Bộ so sánh 8-bit ngõ ra đẩy kéo (totem-pole) đảo, có trở kéo lên ngõ vào', pkg: 'DIP-20' },
      { code: '521', name: '74521', subCat: 'Số Học & So Sánh', title: 'Bộ so sánh 8-bit ngõ ra đẩy kéo đảo', desc: 'Bộ so sánh 8-bit ngõ ra đẩy kéo (totem-pole) đảo', pkg: 'DIP-20' },
      { code: '522', name: '74522', subCat: 'Số Học & So Sánh', title: 'Bộ so sánh 8-bit ngõ ra cực thu hở đảo', desc: 'Bộ so sánh 8-bit ngõ ra cực thu hở đảo, có trở kéo lên ở ngõ vào', pkg: 'DIP-20' },
      { code: '526', name: '74526', subCat: 'Số Học & So Sánh', title: 'Bộ so sánh đồng nhất lập trình bằng cầu...', desc: 'Bộ so sánh đồng nhất lập trình bằng cầu chì 16-bit', pkg: 'DIP-16' },
      { code: '527', name: '74527', subCat: 'Số Học & So Sánh', title: 'Bộ so sánh đồng nhất lập trình cầu chì...', desc: 'Bộ so sánh đồng nhất lập trình cầu chì 8-bit + bộ so sánh 4-bit thông thường', pkg: 'DIP-20' },
      { code: '528', name: '74528', subCat: 'Số Học & So Sánh', title: 'Bộ so sánh đồng nhất lập trình bằng cầu...', desc: 'Bộ so sánh đồng nhất lập trình bằng cầu chì 12-bit', pkg: 'DIP-14' },
      { code: '558', name: '74558', subCat: 'Số Học & So Sánh', title: 'Bộ nhân 8-bit x 8-bit, ngõ ra 3 trạng thái', desc: 'Bộ nhân 8-bit x 8-bit, ngõ ra 3 trạng thái', pkg: 'DIP-20' },
      { code: '677', name: '74677', subCat: 'Số Học & So Sánh', title: 'Bộ so sánh địa chỉ 16-bit, có chân cho phép', desc: 'Bộ so sánh địa chỉ 16-bit, có chân cho phép (Enable)', pkg: 'DIP-16' },
      { code: '678', name: '74678', subCat: 'Số Học & So Sánh', title: 'Bộ so sánh địa chỉ 16-bit, có mạch chốt', desc: 'Bộ so sánh địa chỉ 16-bit, có mạch chốt', pkg: 'DIP-16' },
      { code: '679', name: '74679', subCat: 'Số Học & So Sánh', title: 'Bộ so sánh địa chỉ 12-bit, có mạch chốt', desc: 'Bộ so sánh địa chỉ 12-bit, có mạch chốt', pkg: 'DIP-14' },
      { code: '680', name: '74680', subCat: 'Số Học & So Sánh', title: 'Bộ so sánh địa chỉ 12-bit, có chân cho phép', desc: 'Bộ so sánh địa chỉ 12-bit, có chân cho phép (Enable)', pkg: 'DIP-14' },
      { code: '682', name: '74682', subCat: 'Số Học & So Sánh', title: 'Bộ so sánh độ lớn 8-bit', desc: 'Bộ so sánh độ lớn 8-bit', pkg: 'DIP-20' },
      { code: '683', name: '74683', subCat: 'Số Học & So Sánh', title: 'Bộ so sánh độ lớn 8-bit, ngõ ra cực thu hở', desc: 'Bộ so sánh độ lớn 8-bit, ngõ ra cực thu hở', pkg: 'DIP-20' },
      { code: '684', name: '74684', subCat: 'Số Học & So Sánh', title: 'Bộ so sánh độ lớn 8-bit', desc: 'Bộ so sánh độ lớn 8-bit', pkg: 'DIP-20' },
      { code: '685', name: '74685', subCat: 'Số Học & So Sánh', title: 'Bộ so sánh độ lớn 8-bit, ngõ ra cực thu hở', desc: 'Bộ so sánh độ lớn 8-bit, ngõ ra cực thu hở', pkg: 'DIP-20' },
      { code: '686', name: '74686', subCat: 'Số Học & So Sánh', title: 'Bộ so sánh độ lớn 8-bit, có chân cho phép', desc: 'Bộ so sánh độ lớn 8-bit, có chân cho phép (Enable)', pkg: 'DIP-20' },
      { code: '687', name: '74687', subCat: 'Số Học & So Sánh', title: 'Bộ so sánh độ lớn 8-bit, có chân cho phép', desc: 'Bộ so sánh độ lớn 8-bit, có chân cho phép (Enable)', pkg: 'DIP-20' },
      { code: '688', name: '74688', subCat: 'Số Học & So Sánh', title: 'Bộ so sánh đẳng thức 8-bit', desc: 'Bộ so sánh đẳng thức (bằng nhau) 8-bit', pkg: 'DIP-20' },
      { code: '689', name: '74689', subCat: 'Số Học & So Sánh', title: 'Bộ so sánh độ lớn 8-bit, ngõ ra cực thu hở', desc: 'Bộ so sánh độ lớn 8-bit, ngõ ra cực thu hở', pkg: 'DIP-20' },
      { code: '881', name: '74881', subCat: 'Số Học & So Sánh', title: 'Khối số học logic', desc: 'Khối số học logic (ALU)', pkg: 'DIP-14' },
      { code: '909', name: '74909', subCat: 'Số Học & So Sánh', title: 'Bộ so sánh điện áp 4 kênh', desc: 'Bộ so sánh điện áp 4 kênh', pkg: 'DIP-14' },
      { code: '932', name: '74932', subCat: 'Số Học & So Sánh', title: 'Bộ so sánh pha', desc: 'Bộ so sánh pha', pkg: 'DIP-14' },
      { code: '933', name: '74933', subCat: 'Số Học & So Sánh', title: 'Bộ so sánh bus địa chỉ', desc: 'Bộ so sánh bus địa chỉ', pkg: 'DIP-14' },

      // --- SCHMITT & TẠO XUNG ---
      { code: '13', name: '7413', subCat: 'Schmitt & Tạo Xung', title: '2 cổng NAND 4 ngõ vào kích Schmitt', desc: '2 cổng NAND 4 ngõ vào kích Schmitt', pkg: 'DIP-14' },
      { code: '14', name: '7414', subCat: 'Schmitt & Tạo Xung', title: '6 cổng đảo Schmitt Trigger lọc nhiễu', desc: '6 cổng đảo Schmitt Trigger lọc nhiễu', pkg: 'DIP-14' },
      { code: '18', name: '7418', subCat: 'Schmitt & Tạo Xung', title: '2 cổng NAND 4 ngõ vào kích Schmitt Trigger', desc: '2 cổng NAND 4 ngõ vào kích Schmitt Trigger', pkg: 'DIP-14' },
      { code: '19', name: '7419', subCat: 'Schmitt & Tạo Xung', title: '6 cổng đảo Schmitt Trigger', desc: '6 cổng đảo Schmitt Trigger', pkg: 'DIP-14' },
      { code: '24', name: '7424', subCat: 'Schmitt & Tạo Xung', title: '4 cổng NAND 2 ngõ vào có ngõ vào thu...', desc: '4 cổng NAND 2 ngõ vào có ngõ vào thu đường truyền kích Schmitt Trigger', pkg: 'DIP-14' },
      { code: '121', name: '74121', subCat: 'Schmitt & Tạo Xung', title: 'Bộ tạo xung đơn ổn', desc: 'Bộ tạo xung đơn ổn (One-Shot Timer)', pkg: 'DIP-14' },
      { code: '122', name: '74122', subCat: 'Schmitt & Tạo Xung', title: 'Bộ tạo xung đơn ổn kích lại được có Clear', desc: 'Bộ tạo xung đơn ổn kích lại được có Clear', pkg: 'DIP-14' },
      { code: '123', name: '74123', subCat: 'Schmitt & Tạo Xung', title: 'Bộ tạo xung đơn ổn kép kích lại được', desc: 'Bộ tạo xung đơn ổn kép kích lại được', pkg: 'DIP-16' },
      { code: '124', name: '74124', subCat: 'Schmitt & Tạo Xung', title: '2 bộ dao động điều khiển bằng điện áp', desc: '2 bộ dao động điều khiển bằng điện áp (VCO)', pkg: 'DIP-14' },
      { code: '132', name: '74132', subCat: 'Schmitt & Tạo Xung', title: '4 cổng NAND 2 ngõ vào Schmitt Trigger', desc: '4 cổng NAND 2 ngõ vào Schmitt Trigger', pkg: 'DIP-14' },
      { code: '221', name: '74221', subCat: 'Schmitt & Tạo Xung', title: 'Bộ tạo xung đơn ổn kép ngõ vào Schmitt', desc: 'Bộ tạo xung đơn ổn kép ngõ vào Schmitt', pkg: 'DIP-16' },
      { code: '232', name: '74232', subCat: 'Schmitt & Tạo Xung', title: '4 cổng NOR kích Schmitt Trigger', desc: '4 cổng NOR kích Schmitt Trigger', pkg: 'DIP-14' },
      { code: '320', name: '74320', subCat: 'Schmitt & Tạo Xung', title: 'Bộ dao động điều khiển bằng thạch anh', desc: 'Bộ dao động điều khiển bằng thạch anh', pkg: 'DIP-14' },
      { code: '321', name: '74321', subCat: 'Schmitt & Tạo Xung', title: 'Bộ dao động thạch anh có ngõ ra chia tần...', desc: 'Bộ dao động thạch anh có ngõ ra chia tần F/2 và F/4', pkg: 'DIP-14' },
      { code: '324', name: '74324', subCat: 'Schmitt & Tạo Xung', title: 'Bộ dao động điều khiển điện áp hoặc điều...', desc: 'Bộ dao động điều khiển điện áp (VCO) hoặc điều khiển thạch anh', pkg: 'DIP-14' },
      { code: '422', name: '74422', subCat: 'Schmitt & Tạo Xung', title: 'Mạch đơn ổn kích lại được 2 ngõ vào', desc: 'Mạch đơn ổn kích lại được (monostable) 2 ngõ vào', pkg: 'DIP-14' },
      { code: '423', name: '74423', subCat: 'Schmitt & Tạo Xung', title: '2 mạch đa hài đơn ổn kích lại được', desc: '2 mạch đa hài đơn ổn kích lại được', pkg: 'DIP-14' },
      { code: '618', name: '74618', subCat: 'Schmitt & Tạo Xung', title: 'Cổng NAND kích Schmitt Trigger ngõ ra...', desc: 'Cổng NAND kích Schmitt Trigger ngõ ra đẩy kéo (totem-pole)', pkg: 'DIP-14' },
      { code: '619', name: '74619', subCat: 'Schmitt & Tạo Xung', title: 'Cổng đảo Schmitt Trigger ngõ ra đẩy kéo', desc: 'Cổng đảo Schmitt Trigger ngõ ra đẩy kéo (totem-pole)', pkg: 'DIP-14' },
      { code: '624', name: '74624', subCat: 'Schmitt & Tạo Xung', title: 'Bộ dao động VCO có chân cho phép', desc: 'Bộ dao động VCO có chân cho phép, chỉnh dải tần và ngõ ra 2 pha', pkg: 'DIP-14' },
      { code: '625', name: '74625', subCat: 'Schmitt & Tạo Xung', title: '2 bộ dao động điều khiển điện áp có ngõ...', desc: '2 bộ dao động điều khiển điện áp (VCO) có ngõ ra 2 pha', pkg: 'DIP-14' },
      { code: '626', name: '74626', subCat: 'Schmitt & Tạo Xung', title: '2 bộ dao động điều khiển điện áp có chân...', desc: '2 bộ dao động điều khiển điện áp (VCO) có chân cho phép, ngõ ra 2 pha', pkg: 'DIP-14' },
      { code: '627', name: '74627', subCat: 'Schmitt & Tạo Xung', title: '2 bộ dao động điều khiển bằng điện áp', desc: '2 bộ dao động điều khiển bằng điện áp (VCO)', pkg: 'DIP-14' },
      { code: '628', name: '74628', subCat: 'Schmitt & Tạo Xung', title: 'Bộ dao động VCO có chân cho phép, chỉnh dải', desc: 'Bộ dao động VCO có chân cho phép, chỉnh dải, bù nhiệt ngoài và ngõ ra 2 pha', pkg: 'DIP-14' },
      { code: '629', name: '74629', subCat: 'Schmitt & Tạo Xung', title: '2 bộ dao động điều khiển bằng điện áp có...', desc: '2 bộ dao động điều khiển bằng điện áp (VCO) có chân cho phép và chỉnh dải tần', pkg: 'DIP-14' },
      { code: '724', name: '74724', subCat: 'Schmitt & Tạo Xung', title: 'Mạch đa hài điều khiển bằng điện áp', desc: 'Mạch đa hài điều khiển bằng điện áp', pkg: 'DIP-14' },
      { code: '914', name: '74914', subCat: 'Schmitt & Tạo Xung', title: '6 cổng Schmitt Trigger mở rộng dải điện...', desc: '6 cổng Schmitt Trigger mở rộng dải điện áp ngõ vào', pkg: 'DIP-14' },
      { code: '4046', name: '744046', subCat: 'Schmitt & Tạo Xung', title: 'Vòng khóa pha và bộ dao động VCO', desc: 'Vòng khóa pha (PLL) và bộ dao động VCO', pkg: 'DIP-14' },
      { code: '4538', name: '744538', subCat: 'Schmitt & Tạo Xung', title: '2 mạch đa hài đơn ổn chính xác cao kích...', desc: '2 mạch đa hài đơn ổn chính xác cao kích lại được', pkg: 'DIP-14' }
    ];

    let currentAchievStatusFilter = 'all';
    let currentAchievSubCatFilter = 'Tất cả';
    let currentAchievSearch = '';

    function set74AchievementSearch(q) {
      currentAchievSearch = (q || '').trim().toLowerCase();
      render74AchievementGrid();
    }

    function open74AchievementModal() {
      currentAchievSearch = '';
      const sInput = document.getElementById('achievSearchInput');
      if (sInput) sInput.value = '';
      render74Achievement();
      document.getElementById('achievement74Modal').classList.remove('hidden');
      lucide.createIcons();
    }

    function close74AchievementModal() {
      document.getElementById('achievement74Modal').classList.add('hidden');
    }

    function set74AchievementStatusFilter(status) {
      currentAchievStatusFilter = status;
      ['all', 'owned', 'missing'].forEach(s => {
        const btn = document.getElementById('achievFilterBtn_' + s);
        if (!btn) return;
        if (s === status) {
          btn.className = 'px-3 py-1 rounded-lg text-xs font-semibold transition bg-indigo-600 text-white shadow-sm';
        } else {
          btn.className = 'px-3 py-1 rounded-lg text-xs font-medium transition bg-slate-800 text-slate-400 hover:bg-slate-700 hover:text-white border border-slate-700';
        }
      });
      render74AchievementGrid();
    }

    function set74AchievementSubCatFilter(subCat) {
      currentAchievSubCatFilter = subCat;
      render74AchievementSubCatTabs();
      render74AchievementGrid();
    }

    function render74Achievement() {
      let ownedChipsCount = 0;
      let totalOwnedQuantity = 0;

      STANDARD_74_CATALOG.forEach(item => {
        const matches = getPartsMatching74Code(item.code);
        const qtySum = matches.reduce((s, p) => s + Number(p.qty || 0) + Number(p.inUse || 0), 0);
        if (qtySum > 0) {
          ownedChipsCount++;
          totalOwnedQuantity += qtySum;
        }
      });

      const totalCatalog = STANDARD_74_CATALOG.length;
      const percent = Math.round((ownedChipsCount / totalCatalog) * 100);

      document.getElementById('achievementProgressPercent').innerText = `${percent}%`;
      document.getElementById('achievementProgressBar').style.width = `${percent}%`;
      document.getElementById('achievementOwnedCount').innerText = ownedChipsCount;
      document.getElementById('achievementTotalCatalogCount').innerText = totalCatalog;
      const allFilterBtn = document.getElementById('achievFilterBtn_all');
      if (allFilterBtn) allFilterBtn.innerText = `Tất cả (${totalCatalog})`;
      document.getElementById('achievementTotalQuantity').innerText = totalOwnedQuantity;
      document.getElementById('achievementStatLit').innerText = `${ownedChipsCount} IC`;
      document.getElementById('achievementStatDimmed').innerText = `${totalCatalog - ownedChipsCount} IC`;

      let rankTitle = 'Tập Sự Breadboard 🥉';
      if (ownedChipsCount >= 45) rankTitle = 'Huyền Thoại 74xx IC Master 👑';
      else if (ownedChipsCount >= 30) rankTitle = 'Kỹ Sư Kiến Trúc Máy Tính 💎';
      else if (ownedChipsCount >= 20) rankTitle = 'Chuyên Gia Họ 74 🥇';
      else if (ownedChipsCount >= 10) rankTitle = 'Thợ Mạch Số TTL 🥈';
      else if (ownedChipsCount >= 3) rankTitle = 'Học Viên Mạch Số 🥉';

      document.getElementById('achievementRankText').innerText = rankTitle;
      document.getElementById('achievBadgeOwned').innerText = ownedChipsCount;
      document.getElementById('achievBadgeMissing').innerText = totalCatalog - ownedChipsCount;

      render74AchievementSubCatTabs();
      render74AchievementGrid();
      update74AchievementHeaderBadge();
    }

    function update74AchievementHeaderBadge() {
      const badge = document.getElementById('header74Badge');
      const badgeMobile = document.getElementById('header74BadgeMobile');
      if (!badge && !badgeMobile) return;
      let ownedCount = 0;
      STANDARD_74_CATALOG.forEach(item => {
        const matches = getPartsMatching74Code(item.code);
        const qty = matches.reduce((s, p) => s + Number(p.qty || 0) + Number(p.inUse || 0), 0);
        if (qty > 0) ownedCount++;
      });
      const pct = Math.round((ownedCount / STANDARD_74_CATALOG.length) * 100);
      const txt = `${pct}% (${ownedCount})`;
      const cls = pct > 0 
        ? 'text-[10px] px-1.5 py-0.2 rounded-full bg-emerald-950 text-emerald-300 border border-emerald-800 font-mono font-bold'
        : 'text-[10px] px-1.5 py-0.2 rounded-full bg-indigo-950 text-indigo-300 border border-indigo-800 font-mono';

      if (badge) {
        badge.innerText = txt;
        badge.className = cls;
      }
      if (badgeMobile) {
        badgeMobile.innerText = txt;
        badgeMobile.className = cls;
      }
    }

    function render74AchievementSubCatTabs() {
      const container = document.getElementById('achievSubCatFilterBar');
      if (!container) return;

      const allActive = currentAchievSubCatFilter === 'Tất cả';
      let html = `
        <button type="button" onclick="set74AchievementSubCatFilter('Tất cả')" class="whitespace-nowrap px-2.5 py-1 rounded-lg text-xs font-medium transition ${allActive ? 'bg-indigo-600 text-white font-semibold shadow-sm' : 'bg-slate-800/80 text-slate-400 hover:text-white border border-slate-700/80'}">
          Tất cả chức năng
        </button>
      `;

      LOGIC_SUBCAT_LIST.forEach(sub => {
        const isActive = currentAchievSubCatFilter === sub.id;
        const esc = sub.id.replace(/'/g, "\\'");
        html += `
          <button type="button" onclick="set74AchievementSubCatFilter('${esc}')" class="whitespace-nowrap px-2.5 py-1 rounded-lg text-xs font-medium transition ${isActive ? 'bg-indigo-600 text-white font-semibold shadow-sm' : 'bg-slate-800/80 text-slate-400 hover:text-white border border-slate-700/80'}">
            ${sub.label}
          </button>
        `;
      });

      container.innerHTML = html;
    }

    function render74AchievementGrid() {
      const grid = document.getElementById('achievement74Grid');
      if (!grid) return;

      const filtered = STANDARD_74_CATALOG.filter(item => {
        const matches = getPartsMatching74Code(item.code);
        const qtySum = matches.reduce((s, p) => s + Number(p.qty || 0) + Number(p.inUse || 0), 0);
        const isOwned = qtySum > 0;

        if (currentAchievStatusFilter === 'owned' && !isOwned) return false;
        if (currentAchievStatusFilter === 'missing' && isOwned) return false;
        if (currentAchievSubCatFilter !== 'Tất cả' && item.subCat !== currentAchievSubCatFilter) return false;
        if (currentAchievSearch) {
          const s = currentAchievSearch;
          const match = item.code.toLowerCase().includes(s) ||
                        item.name.toLowerCase().includes(s) ||
                        (item.title && item.title.toLowerCase().includes(s)) ||
                        (item.desc && item.desc.toLowerCase().includes(s));
          if (!match) return false;
        }

        return true;
      });

      if (filtered.length === 0) {
        grid.innerHTML = `
          <div class="col-span-full py-12 text-center text-slate-500 text-xs bg-slate-950/40 rounded-xl border border-slate-800">
            Không có IC họ 74 nào phù hợp với bộ lọc đã chọn.
          </div>
        `;
        return;
      }

      grid.innerHTML = filtered.map(item => {
        const matches = getPartsMatching74Code(item.code);
        const inBox = matches.reduce((s, p) => s + Number(p.qty || 0), 0);
        const inUse = matches.reduce((s, p) => s + Number(p.inUse || 0), 0);
        const totalQty = inBox + inUse;
        const isOwned = totalQty > 0;

        if (isOwned) {
          return `
          <div class="bg-gradient-to-b from-emerald-950/40 to-slate-900 border border-emerald-500/60 rounded-xl p-3 flex flex-col justify-between shadow-lg shadow-emerald-950/30 hover:border-emerald-400 transition relative overflow-hidden group">
            <div class="absolute -top-3 -right-3 w-16 h-16 bg-emerald-500/15 blur-xl rounded-full pointer-events-none"></div>

            <div>
              <div class="flex items-center justify-between gap-1 mb-1.5">
                <span class="text-xs font-mono font-bold text-white bg-slate-800/90 px-2 py-0.5 rounded border border-slate-700/80">74xx${item.code}</span>
                <span class="inline-flex items-center gap-1 text-[10px] font-bold text-emerald-300 bg-emerald-500/20 px-2 py-0.5 rounded-full border border-emerald-500/30">
                  <span class="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse"></span>
                  ${totalQty} con
                </span>
              </div>
              <h4 class="font-bold text-sm text-emerald-300 truncate" title="${item.title}">${item.title}</h4>
              <p class="text-[11px] text-slate-300 line-clamp-2 mt-0.5 leading-snug">${item.desc}</p>

              <div class="mt-2.5 pt-2 border-t border-slate-800/80 flex flex-col gap-1 text-[10px]">
                ${matches.map(m => `
                  <div class="flex items-center justify-between text-slate-400 bg-slate-900/60 px-1.5 py-0.5 rounded">
                    <span class="font-mono text-emerald-200 font-semibold truncate">${escapeHtml(m.name)}</span>
                    <span class="text-slate-300 shrink-0 ml-1">x${Number(m.qty) + Number(m.inUse || 0)}</span>
                  </div>
                `).join('')}
              </div>
            </div>

            <div class="mt-3 pt-2 border-t border-slate-800 flex items-center justify-between text-[11px]">
              <span class="text-[10px] text-indigo-300 bg-indigo-950/40 px-1.5 py-0.2 rounded border border-indigo-900/60">${item.subCat}</span>
              <button onclick="filterPartsBy74Code('${item.code}')" class="text-emerald-400 hover:text-emerald-200 underline font-medium text-xs">
                Xem trong kho →
              </button>
            </div>
          </div>
          `;
        } else {
          return `
          <div class="bg-slate-900/50 border border-slate-800/80 rounded-xl p-3 flex flex-col justify-between opacity-75 hover:opacity-100 hover:border-slate-700 transition group">
            <div>
              <div class="flex items-center justify-between gap-1 mb-1.5">
                <span class="text-xs font-mono font-medium text-slate-400 bg-slate-900 px-2 py-0.5 rounded border border-slate-800">74xx${item.code}</span>
                <span class="inline-flex items-center gap-1 text-[10px] text-slate-500 bg-slate-800/60 px-2 py-0.5 rounded-full border border-slate-700/50">
                  <span class="w-1.5 h-1.5 rounded-full bg-slate-600"></span>
                  Chưa có
                </span>
              </div>
              <h4 class="font-bold text-sm text-slate-300 truncate" title="${item.title}">${item.title}</h4>
              <p class="text-[11px] text-slate-400 line-clamp-2 mt-0.5 leading-snug">${item.desc}</p>
            </div>

            <div class="mt-3 pt-2 border-t border-slate-800/60 flex items-center justify-between text-[11px]">
              <span class="text-[10px] text-slate-500 font-mono">${item.pkg}</span>
              <div class="flex items-center gap-1.5">
                <button data-code="${escapeHtml(item.code)}" data-name="${escapeHtml(item.name)}" data-desc="${escapeHtml(item.desc)}" data-pkg="${escapeHtml(item.pkg)}" data-sub="${escapeHtml(item.subCat)}" onclick="quickAdd74ToInventory(this.dataset.code, this.dataset.name, this.dataset.desc, this.dataset.pkg, this.dataset.sub)" class="px-2 py-1 rounded bg-slate-800 hover:bg-emerald-600 hover:text-white text-slate-300 text-[10px] font-medium transition flex items-center gap-1" title="Thêm linh kiện này vào kho">
                  <i data-lucide="plus" class="w-3 h-3"></i> Thêm
                </button>
                <button data-name="${escapeHtml(item.name)}" onclick="openBuyModalForExternal(this.dataset.name)" class="px-2 py-1 rounded bg-rose-500/15 hover:bg-rose-500/25 text-rose-300 border border-rose-500/30 text-[10px] font-medium transition flex items-center gap-1" title="Tìm mua từ 4 shop">
                  <i data-lucide="shopping-bag" class="w-3 h-3 text-rose-400"></i> Mua
                </button>
              </div>
            </div>
          </div>
          `;
        }
      }).join('');

      lucide.createIcons();
    }

    function filterPartsBy74Code(code) {
      close74AchievementModal();
      const targetLogicCat = categories.find(c => isLogicCategory(c)) || 'Logic IC';
      setCategory(targetLogicCat);
      const input = document.getElementById('searchInput');
      if (input) {
        input.value = `74xx` + code;
      }
      renderParts();
    }

    function quickAdd74ToInventory(code, name, desc, pkg, subCat) {
      const chipPref = prompt(`Thêm IC họ 74 vào kho:\nBạn muốn thêm mã nào? (Ví dụ: 74LS${code}, 74HC${code}, 74HCT${code}):`, `74LS${code}`);
      if (!chipPref) return;

      const newId = 'p_74_' + Date.now();
      const targetLogicCat = categories.find(c => isLogicCategory(c)) || 'Logic IC';
      const newPart = {
        id: newId,
        name: chipPref.trim().toUpperCase(),
        package: pkg || 'DIP-14',
        category: targetLogicCat,
        subCategory: subCat || 'Cổng Logic',
        desc: desc,
        qty: 5,
        inUse: 0,
        minQty: 2,
        project: '',
        boxId: boxes[0]?.id || '',
        cell: 'A1',
        subCell: '',
        location: boxes[0]?.name ? `${boxes[0].name} • Ô A1` : 'Chưa xếp ô',
        pinout: LOGIC_74_MAP[code]?.pinout || '',
        buyShops: generateShopLinksForPart(chipPref.trim().toUpperCase(), pkg || 'DIP-14')
      };

      parts.push(newPart);
      saveData();
      renderParts();
      render74Achievement();
      alert(`Đã thêm thành công "${newPart.name}" vào kho!`);
    }
