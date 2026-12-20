// =========================================================================
// MODULE: DATA & KNOWLEDGE BASE (DỮ LIỆU GỐC & TỪ ĐIỂN LINH KIỆN)
// =========================================================================

    function escapeHtml(str) {
      return String(str ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
    }

    function safeHttpUrl(url) {
      const s = String(url ?? '').trim();
      if (!s) return '';
      if (/^https?:\/\//i.test(s) || /^data:image\/(png|jpeg|jpg|webp|gif);base64,/i.test(s)) return s;
      return '';
    }

    function safeParseLocalJson(key, fallback) {
      try {
        const raw = localStorage.getItem(key);
        if (!raw) return fallback;
        const parsed = JSON.parse(raw);
        return (parsed === null || parsed === undefined) ? fallback : parsed;
      } catch (_) {
        return fallback;
      }
    }


    // 1. DỮ LIỆU MẪU KHỞI TẠO (HỘP NHỰA + LINH KIỆN)
    const DEFAULT_BOXES = [
      { id: 'box_logic', name: 'Hộp IC Số & Vi Điều Khiển', rows: 4, cols: 6, note: 'Hộp nhựa 24 ngăn nắp trong (Ngăn trên cùng)', dividedCells: ['A1'] },
      { id: 'box_analog', name: 'Hộp Analog & Công Suất', rows: 3, cols: 5, note: 'Hộp nhựa 15 ngăn (Để cạnh máy hiện sóng)', dividedCells: [] },
      { id: 'box_sensor', name: 'Kệ Module & Cảm Biến', rows: 3, cols: 4, note: 'Kệ ngăn kéo 12 hộc', dividedCells: [] }
    ];

    const DEFAULT_PARTS = [
      {
        id: 'p1',
        name: '74HC595N',
        favorite: true,
        category: 'Logic IC',
        package: 'DIP-16',
        boxId: 'box_logic',
        cell: 'A1',
        subCell: '1',
        location: 'Hộp IC Số & Vi Điều Khiển • A1 (Ngăn 1)',
        qty: 6,
        inUse: 2,
        minQty: 3,
        project: 'Mạch LED Matrix / Breadboard số 1',
        desc: 'Thanh ghi dịch 8-bit (Shift Register)',
        pinout: 'https://upload.wikimedia.org/wikipedia/commons/thumb/e/e1/74HC595_pinout.svg/500px-74HC595_pinout.svg.png',
        datasheet: 'https://www.ti.com/lit/ds/symlink/sn74hc595.pdf',
        buyUrl: '',
        notes: 'VCC: Chân 16 | GND: Chân 8\nDS (Data): 14 | SHCP (Clock): 11 | STCP (Latch): 12'
      },
      {
        id: 'p2',
        name: 'AT28C64B',
        favorite: false,
        category: 'Logic IC',
        package: 'DIP-28',
        boxId: 'box_logic',
        cell: 'A1',
        subCell: '2',
        location: 'Hộp IC Số & Vi Điều Khiển • A1 (Ngăn 2)',
        qty: 1,
        inUse: 1,
        minQty: 2,
        project: 'Breadboard Game Logic',
        desc: 'Bộ nhớ EEPROM song song 64K (8K x 8-bit)',
        pinout: '',
        datasheet: 'https://ww1.microchip.com/downloads/en/DeviceDoc/doc0270.pdf',
        buyUrl: '',
        notes: 'Nhớ mở khóa SDP nếu bật chống ghi. Thời gian ghi trang ~5-10ms.'
      },
      {
        id: 'p3',
        name: 'MCP602-I/P',
        favorite: false,
        category: 'Analog / Op-Amp',
        package: 'DIP-8',
        boxId: 'box_analog',
        cell: 'A1',
        subCell: '',
        location: 'Hộp Analog & Công Suất • A1',
        qty: 4,
        inUse: 2,
        minQty: 2,
        project: 'Mạch tính tích phân Analog',
        desc: 'Op-Amp kép Rail-to-Rail nguồn đơn (2.7V - 6.0V)',
        pinout: '',
        datasheet: 'https://ww1.microchip.com/downloads/en/DeviceDoc/21314g.pdf',
        buyUrl: '',
        notes: 'CẢNH BÁO: Áp tối đa 6V (Không cấp 12V!).\nChân 8: VDD | Chân 4: VSS | Out A: 1 | Out B: 7.'
      },
      {
        id: 'p4',
        name: 'IRLB3034PBF',
        favorite: false,
        category: 'Công suất',
        package: 'TO-220',
        boxId: 'box_analog',
        cell: 'B3',
        subCell: '',
        location: 'Hộp Analog & Công Suất • B3',
        qty: 1,
        inUse: 0,
        minQty: 2,
        project: '',
        desc: 'MOSFET kênh N Logic-Level (Kích mở trực tiếp 3.3V/5V)',
        pinout: '',
        datasheet: 'https://www.infineon.com/dgdl/irlb3034pbf.pdf?fileId=5546d462533600a40153566027b22585',
        buyUrl: '',
        notes: 'Thứ tự chân nhìn mặt chữ: 1. Gate - 2. Drain - 3. Source. Rds(on) siêu thấp.'
      }
    ];

    const DEFAULT_CATEGORIES = [
      'Logic IC',
      'Analog / Op-Amp',
      'MCU / Board',
      'Cảm biến / Module',
      'Công suất',
      'Điện trở',
      'Tụ điện',
      'Diode / Transistor',
      'Thụ động / Khác'
    ];
    let categories = safeParseLocalJson('ee_inventory_categories', null) || DEFAULT_CATEGORIES;
    const DEFAULT_PROJECTS = [
      { id: 'proj_1', name: 'Breadboard máy tính 8-bit', note: 'Đang lắp khối ALU & thanh ghi' },
      { id: 'proj_2', name: 'Mạch Analog Lorenz', note: 'Mạch hỗn loạn Lorenz Attractor' }
    ];
    let projects = safeParseLocalJson('ee_inventory_projects', null) || DEFAULT_PROJECTS;
    let projectWorkspaceState = (() => {
      const raw = safeParseLocalJson('ee_project_workspace_state', null);
      return (raw && typeof raw === 'object' && !Array.isArray(raw)) ? raw : {};
    })();
    let selectedInUseProject = 'all';
    let currentCategory = 'Tất cả';
    let currentViewMode = 'all'; // 'all' | 'favorite' | 'inuse' | 'shopping'
    let activePreviewBoxId = null;
    let activeHighlightCell = null;
    let activeHighlightSubCell = null;

    // Load dữ liệu (Tương thích ngược với cả bản v1.0 & v2.0)
    let boxes = safeParseLocalJson('ee_inventory_boxes', null) || DEFAULT_BOXES;
    let parts = safeParseLocalJson('ee_inventory_parts', null) || DEFAULT_PARTS;
    const DEFAULT_CLOUD_URL = 'https://nomiap-fe6e5-default-rtdb.asia-southeast1.firebasedatabase.app/ee_lab_v2.json';
    let cloudUrl = localStorage.getItem('ee_inventory_cloud_url') || DEFAULT_CLOUD_URL;

    // KIỂM TRA PHÂN LOẠI CÓ PHẢI NHÓM LOGIC IC KHÔNG (Hỗ trợ cả tên tùy chỉnh như 'Logic IC (74HC, CD40...)')
    function isLogicCategory(cat) {
      if (!cat) return false;
      const c = String(cat).toLowerCase().trim();
      return c === 'logic ic' || c.includes('logic') || c.includes('74hc') || c.includes('cd40');
    }

    // KIỂM TRA PHÂN LOẠI CÓ PHẢI NHÓM ANALOG / OP-AMP KHÔNG
    function isAnalogCategory(cat) {
      if (!cat) return false;
      const c = String(cat).toLowerCase().trim();
      return c === 'analog / op-amp' || c.includes('analog') || c.includes('op-amp') || c.includes('opamp') || c.includes('khuếch đại');
    }

    // TÌM PHÂN LOẠI PHÙ HỢP TRONG DANH SÁCH CATEGORIES HIỆN CÓ CỦA NGƯỜI DÙNG
    function findCategoryMatch(targetCat) {
      if (!targetCat) return '';
      if (categories.includes(targetCat)) return targetCat;
      if (isLogicCategory(targetCat)) {
        const found = categories.find(c => isLogicCategory(c));
        if (found) return found;
      }
      if (isAnalogCategory(targetCat)) {
        const found = categories.find(c => isAnalogCategory(c));
        if (found) return found;
      }
      const tLower = targetCat.toLowerCase().trim();
      const partial = categories.find(c => {
        const cl = c.toLowerCase().trim();
        return cl === tLower || cl.includes(tLower) || tLower.includes(cl);
      });
      if (partial) return partial;
      return categories[0] || targetCat;
    }

    // TRÍCH XUẤT MÃ SỐ CHIP HỌ 74 VỚI WHITELIST CHUẨN XÁC (CHỈ CHẤP NHẬN 74HC, 74LS, 74HCT, 74ALS, 74F, 74...)
    function extract74ChipNumber(rawName) {
      if (!rawName) return null;
      // Bỏ ghi chú kiểu chân trong ngoặc và bỏ hậu tố đóng gói như DIP-14, SOP-16 để không bị dính số chân vào mã chip
      let s = String(rawName).trim().replace(/\(.*?\)/g, '').replace(/\[.*?\]/g, '');
      s = s.replace(/(?:DIP|SOP|SOIC|TSSOP|QFP|QFN|PDIP|CDIP)[\s\-_0-9]*/gi, '');
      const tokens = s.split(/[\s,/]+/);
      let targetToken = tokens.find(t => /74/i.test(t)) || tokens[0] || '';
      let clean = targetToken.toUpperCase().replace(/^(?:IC|CHIP)/i, '').replace(/[\s\-_]/g, '');

      // Whitelist họ 74 chuẩn:
      // Tiền tố hãng: SN, HD, DM, MC, TC, MM, TI, GD, KS, UT... (hoặc rỗng)
      // Base: 74 hoặc 54
      // Family whitelist: HC, HCT, LS, ALS, F, ACT, AC, AHC, AHCT, LVC, LV, VHC, VHCT, S, C, L (hoặc rỗng cho chuẩn 74xx TTL gốc)
      // Số chip: 2 đến 4 chữ số (\d{2,4})
      // Hậu tố vỏ / package: chỉ chữ cái ([A-Z]*), TUYỆT ĐỐI KHÔNG ĐƯỢC CHỨA SỐ
      const m = clean.match(/^(?:SN|HD|DM|MC|TC|MM|TI|GD|KS|UT)?(?:74|54)(HC|HCT|LS|ALS|F|ACT|AC|AHC|AHCT|LVC|LV|VHC|VHCT|S|C|L)?(\d{2,4})([A-Z]*)$/i);
      if (!m) return null;
      return m[2];
    }

    // KIỂM TRA CHIP CÓ KHỚP ĐÚNG SỐ CODE 74 HAY KHÔNG (Tránh 74HC138 bị ăn nhầm vào 74xx13)
    function isMatching74Code(partName, code) {
      const chipNum = extract74ChipNumber(partName);
      if (!chipNum) return false;

      // 1. So khớp chính xác số (exact match)
      if (chipNum === code) return true;

      // 2. So khớp trường hợp có / không có số 0 ở đầu (VD: '4' vs '04')
      if (parseInt(chipNum, 10) === parseInt(code, 10)) {
        if (chipNum.length >= 2 && code.length >= 2) {
          return chipNum === code;
        }
        return (code === '0' + chipNum) || (chipNum === '0' + code);
      }

      return false;
    }

    function getPartsMatching74Code(code) {
      return parts.filter(p => isMatching74Code(p.name, code));
    }



    // ================= TỰ ĐỘNG TRA CỨU CHỨC NĂNG IC (KNOWLEDGE BASE) =================
    const LOGIC_74_MAP = {
      '00': { desc: '4 cổng NAND 2 ngõ vào', pkg: 'DIP-14' },
      '01': { desc: '4 cổng NAND 2 ngõ vào, ngõ ra cực thu hở', pkg: 'DIP-14' },
      '02': { desc: '4 cổng NOR 2 ngõ vào', pkg: 'DIP-14' },
      '03': { desc: '4 cổng NAND 2 ngõ vào, ngõ ra cực thu hở', pkg: 'DIP-14' },
      '04': { desc: '6 cổng đảo NOT độc lập', pkg: 'DIP-14' },
      '05': { desc: '6 cổng đảo NOT, ngõ ra cực thu hở', pkg: 'DIP-14' },
      '08': { desc: '4 cổng AND 2 ngõ vào', pkg: 'DIP-14' },
      '09': { desc: '4 cổng AND 2 ngõ vào, ngõ ra cực thu hở', pkg: 'DIP-14' },
      '10': { desc: '3 cổng NAND 3 ngõ vào', pkg: 'DIP-14' },
      '11': { desc: '3 cổng AND 3 ngõ vào', pkg: 'DIP-14' },
      '12': { desc: '3 cổng NAND 3 ngõ vào, ngõ ra cực thu hở', pkg: 'DIP-14' },
      '15': { desc: '3 cổng AND 3 ngõ vào, ngõ ra cực thu hở', pkg: 'DIP-14' },
      '20': { desc: '2 cổng NAND 4 ngõ vào', pkg: 'DIP-14' },
      '21': { desc: '2 cổng AND 4 ngõ vào', pkg: 'DIP-14' },
      '22': { desc: '2 cổng NAND 4 ngõ vào, ngõ ra cực thu hở', pkg: 'DIP-14' },
      '23': { desc: '2 cổng NOR 4 ngõ vào mở rộng được, có chân Strobe', pkg: 'DIP-14' },
      '25': { desc: '2 cổng NOR 4 ngõ vào, có chân Strobe', pkg: 'DIP-14' },
      '26': { desc: '4 cổng NAND 2 ngõ vào, ngõ ra cực thu hở chịu áp 15V', pkg: 'DIP-14' },
      '27': { desc: '3 cổng NOR 3 ngõ vào', pkg: 'DIP-14' },
      '30': { desc: '1 cổng NAND 8 ngõ vào', pkg: 'DIP-14' },
      '31': { desc: '6 phần tử tạo trễ', pkg: 'DIP-14' },
      '32': { desc: '4 cổng OR 2 ngõ vào', pkg: 'DIP-14' },
      '34': { desc: '6 bộ đệm không đảo', pkg: 'DIP-14' },
      '35': { desc: '6 bộ đệm không đảo, ngõ ra cực thu hở', pkg: 'DIP-14' },
      '36': { desc: '4 cổng NOR 2 ngõ vào (sơ đồ chân khác 7402)', pkg: 'DIP-14' },
      '50': { desc: '2 cổng AND-OR-NOT 2-nhánh 2 ngõ vào (1 cổng mở rộng được)', pkg: 'DIP-14' },
      '51': { desc: '2 cổng AND-OR-NOT 2-nhánh 2 ngõ vào', pkg: 'DIP-14' },
      '52': { desc: 'Cổng AND-OR 4-nhánh 2 ngõ vào (mở rộng được)', pkg: 'DIP-14' },
      '53': { desc: 'Cổng AND-OR-NOT 4-nhánh 2 ngõ vào (mở rộng được)', pkg: 'DIP-14' },
      '54': { desc: 'Cổng logic AND-OR-NOT 3-2-2-3 ngõ vào', pkg: 'DIP-14' },
      '55': { desc: 'Cổng AND-OR-NOT 2-nhánh 4 ngõ vào (bản 74H mở rộng được)', pkg: 'DIP-14' },
      '58': { desc: 'Cổng logic kết hợp AND-OR 2 và 3 ngõ vào', pkg: 'DIP-14' },
      '59': { desc: 'Cổng logic kết hợp AND-OR-NOT 2 và 3 ngõ vào', pkg: 'DIP-14' },
      '60': { desc: '2 mạch mở rộng 4 ngõ vào', pkg: 'DIP-14' },
      '61': { desc: '3 mạch mở rộng 3 ngõ vào', pkg: 'DIP-14' },
      '62': { desc: 'Cổng mở rộng AND-OR 3-2-2-3 ngõ vào', pkg: 'DIP-14' },
      '63': { desc: '6 cổng giao tiếp cảm biến dòng điện', pkg: 'DIP-14' },
      '64': { desc: 'Cổng logic AND-OR-NOT 4-2-3-2 ngõ vào', pkg: 'DIP-14' },
      '65': { desc: 'Cổng AND-OR-NOT 4-2-3-2 ngõ vào, ngõ ra cực thu hở', pkg: 'DIP-14' },
      '81': { desc: 'Bộ nhớ RAM 16-bit', pkg: 'DIP-16' },
      '84': { desc: 'Bộ nhớ RAM 16-bit', pkg: 'DIP-16' },
      '86': { desc: '4 cổng XOR 2 ngõ vào', pkg: 'DIP-14' },
      '87': { desc: 'Phần tử 4-bit xuất thật / bù / mức 0 / mức 1', pkg: 'DIP-16' },
      '88': { desc: 'Bộ nhớ chỉ đọc (ROM) 256-bit', pkg: 'DIP-14' },
      '89': { desc: 'Bộ nhớ RAM 64-bit', pkg: 'DIP-16' },
      '120': { desc: 'Bộ đồng bộ hóa / lái xung kép', pkg: 'DIP-14' },
      '133': { desc: '1 cổng NAND 13 ngõ vào', pkg: 'DIP-14' },
      '134': { desc: '1 cổng NAND 12 ngõ vào, ngõ ra 3 trạng thái', pkg: 'DIP-14' },
      '135': { desc: '4 cổng logic XOR/NOR', pkg: 'DIP-14' },
      '136': { desc: '4 cổng XOR 2 ngõ vào, ngõ ra cực thu hở', pkg: 'DIP-14' },
      '182': { desc: 'Bộ tạo bit nhớ truyền nhanh (Look-Ahead Carry)', pkg: 'DIP-14' },
      '184': { desc: 'Bộ chuyển đổi BCD sang nhị phân', pkg: 'DIP-16' },
      '185': { desc: 'Bộ chuyển đổi nhị phân 6-bit sang BCD', pkg: 'DIP-16' },
      '186': { desc: 'Bộ nhớ chỉ đọc (ROM) 512-bit (64x8), ngõ ra cực thu hở', pkg: 'DIP-14' },
      '187': { desc: 'Bộ nhớ chỉ đọc (ROM) 1024-bit (256x4), ngõ ra cực thu hở', pkg: 'DIP-24' },
      '188': { desc: 'Bộ nhớ chỉ đọc lập trình được (PROM) 256-bit (32x8), ngõ ra cực thu hở', pkg: 'DIP-14' },
      '189': { desc: 'Bộ nhớ RAM 64-bit (16x4), ngõ ra đảo 3 trạng thái', pkg: 'DIP-16' },
      '200': { desc: 'Bộ nhớ RAM 256-bit, ngõ ra 3 trạng thái', pkg: 'DIP-14' },
      '201': { desc: 'Bộ nhớ RAM 256-bit (256x1), ngõ ra 3 trạng thái', pkg: 'DIP-14' },
      '206': { desc: 'Bộ nhớ RAM 256-bit, ngõ ra cực thu hở', pkg: 'DIP-14' },
      '209': { desc: 'Bộ nhớ RAM 1024-bit (1024x1), ngõ ra 3 trạng thái', pkg: 'DIP-24' },
      '219': { desc: 'Bộ nhớ RAM 64-bit (16x4), ngõ ra không đảo 3 trạng thái', pkg: 'DIP-16' },
      '260': { desc: '2 cổng NOR 5 ngõ vào', pkg: 'DIP-14' },
      '264': { desc: 'Bộ tạo bit nhớ truyền nhanh (Look-Ahead Carry)', pkg: 'DIP-14' },
      '265': { desc: '4 phần tử ngõ ra bù', pkg: 'DIP-14' },
      '266': { desc: '4 cổng XNOR 2 ngõ vào, ngõ ra cực thu hở', pkg: 'DIP-14' },
      '270': { desc: 'Bộ nhớ chỉ đọc (ROM) 2048-bit (512x4), ngõ ra cực thu hở', pkg: 'DIP-20' },
      '271': { desc: 'Bộ nhớ chỉ đọc (ROM) 2048-bit (256x8), ngõ ra cực thu hở', pkg: 'DIP-20' },
      '275': { desc: 'Mạch cây Wallace 7-bit', pkg: 'DIP-14' },
      '281': { desc: 'Bộ tích lũy nhị phân song song 4-bit', pkg: 'DIP-16' },
      '282': { desc: 'Bộ tạo bit nhớ truyền nhanh có chọn ngõ vào nhớ', pkg: 'DIP-14' },
      '287': { desc: 'Bộ nhớ chỉ đọc lập trình được (PROM) 1024-bit (256x4), ngõ ra 3 trạng thái', pkg: 'DIP-24' },
      '288': { desc: 'Bộ nhớ chỉ đọc lập trình được (PROM) 256-bit (32x8), ngõ ra 3 trạng thái', pkg: 'DIP-14' },
      '289': { desc: 'Bộ nhớ RAM 64-bit (16x4), ngõ ra cực thu hở', pkg: 'DIP-16' },
      '297': { desc: 'Bộ lọc vòng khóa pha (PLL) kỹ thuật số', pkg: 'DIP-14' },
      '301': { desc: 'Bộ nhớ RAM 256-bit (256x1), ngõ ra cực thu hở', pkg: 'DIP-14' },
      '309': { desc: 'Bộ nhớ RAM 1024-bit (1024x1), ngõ ra cực thu hở', pkg: 'DIP-24' },
      '314': { desc: 'Bộ nhớ RAM 1024-bit', pkg: 'DIP-24' },
      '319': { desc: 'Bộ nhớ RAM 64-bit (16x4), ngõ ra cực thu hở', pkg: 'DIP-16' },
      '350': { desc: 'Bộ dịch bit 4-bit, ngõ ra 3 trạng thái', pkg: 'DIP-16' },
      '361': { desc: 'Bộ tạo xung định thời chức năng cho bộ nhớ từ bọt (bubble memory)', pkg: 'DIP-14' },
      '362': { desc: 'Bộ tạo / lái xung clock 4 pha', pkg: 'DIP-14' },
      '370': { desc: 'Bộ nhớ chỉ đọc (ROM) 2048-bit (512x4), ngõ ra 3 trạng thái', pkg: 'DIP-20' },
      '371': { desc: 'Bộ nhớ chỉ đọc (ROM) 2048-bit (256x8), ngõ ra 3 trạng thái', pkg: 'DIP-20' },
      '386': { desc: '4 cổng XOR 2 ngõ vào', pkg: 'DIP-14' },
      '387': { desc: 'Bộ nhớ chỉ đọc lập trình được (PROM) 1024-bit (256x4), ngõ ra cực thu hở', pkg: 'DIP-24' },
      '424': { desc: 'Bộ tạo / lái xung clock 2 pha', pkg: 'DIP-14' },
      '425': { desc: '4 cổng logic ngõ ra 3 trạng thái, chân cho phép tích cực mức thấp', pkg: 'DIP-14' },
      '426': { desc: '4 cổng logic ngõ ra 3 trạng thái, chân cho phép tích cực mức cao', pkg: 'DIP-14' },
      '428': { desc: 'IC điều khiển hệ thống cho CPU 8080A', pkg: 'DIP-14' },
      '438': { desc: 'IC điều khiển hệ thống cho CPU 8080A', pkg: 'DIP-14' },
      '460': { desc: 'Công tắc chuyển mạch truyền bus', pkg: 'DIP-14' },
      '462': { desc: 'Bộ phát liên kết cáp quang', pkg: 'DIP-14' },
      '463': { desc: 'Bộ thu liên kết cáp quang', pkg: 'DIP-14' },
      '470': { desc: 'Bộ nhớ chỉ đọc lập trình được (PROM) 2048-bit (256x8), ngõ ra cực thu hở', pkg: 'DIP-20' },
      '471': { desc: 'Bộ nhớ chỉ đọc lập trình được (PROM) 2048-bit (256x8), ngõ ra 3 trạng thái', pkg: 'DIP-20' },
      '472': { desc: 'Bộ nhớ chỉ đọc lập trình được (PROM), ngõ ra cực thu hở', pkg: 'DIP-14' },
      '473': { desc: 'Bộ nhớ chỉ đọc lập trình được (PROM), ngõ ra 3 trạng thái', pkg: 'DIP-14' },
      '474': { desc: 'Bộ nhớ chỉ đọc lập trình được (PROM), ngõ ra cực thu hở', pkg: 'DIP-14' },
      '475': { desc: 'Bộ nhớ chỉ đọc lập trình được (PROM), ngõ ra 3 trạng thái', pkg: 'DIP-14' },
      '481': { desc: 'Phần tử xử lý lát cắt (bit-slice) 4-bit ghép tầng được', pkg: 'DIP-16' },
      '482': { desc: 'Phần tử điều khiển lát cắt 4-bit mở rộng được', pkg: 'DIP-16' },
      '484': { desc: 'Bộ chuyển đổi BCD sang nhị phân', pkg: 'DIP-16' },
      '485': { desc: 'Bộ chuyển đổi nhị phân sang BCD', pkg: 'DIP-16' },
      '600': { desc: 'Bộ điều khiển làm tươi DRAM (chế độ trong suốt và burst) cho DRAM 4K/16K', pkg: 'DIP-14' },
      '601': { desc: 'Bộ điều khiển làm tươi DRAM (chế độ trong suốt và burst) cho DRAM 64K', pkg: 'DIP-14' },
      '602': { desc: 'Bộ điều khiển làm tươi DRAM (chế độ cycle steal và burst) cho DRAM 4K/16K', pkg: 'DIP-14' },
      '603': { desc: 'Bộ điều khiển làm tươi DRAM (chế độ cycle steal và burst) cho DRAM 64K', pkg: 'DIP-14' },
      '608': { desc: 'Bộ điều khiển chu kỳ bộ nhớ', pkg: 'DIP-14' },
      '612': { desc: 'Bộ ánh xạ địa chỉ bộ nhớ, ngõ ra 3 trạng thái', pkg: 'DIP-14' },
      '613': { desc: 'Bộ ánh xạ địa chỉ bộ nhớ, ngõ ra cực thu hở', pkg: 'DIP-14' },
      '630': { desc: 'Bộ phát hiện và sửa lỗi (EDAC) 16-bit, ngõ ra 3 trạng thái', pkg: 'DIP-16' },
      '631': { desc: 'Bộ phát hiện và sửa lỗi (EDAC) 16-bit, ngõ ra cực thu hở', pkg: 'DIP-16' },
      '632': { desc: 'Mạch phát hiện và sửa lỗi song song 32-bit, ngõ ra 3 trạng thái, ghi theo byte', pkg: 'DIP-14' },
      '633': { desc: 'Mạch phát hiện và sửa lỗi song song 32-bit, ngõ ra cực thu hở, ghi theo byte', pkg: 'DIP-14' },
      '634': { desc: 'Mạch phát hiện và sửa lỗi song song 32-bit, ngõ ra 3 trạng thái', pkg: 'DIP-14' },
      '635': { desc: 'Mạch phát hiện và sửa lỗi song song 32-bit, ngõ ra cực thu hở', pkg: 'DIP-14' },
      '681': { desc: 'Bộ tích lũy nhị phân song song 4-bit', pkg: 'DIP-16' },
      '790': { desc: 'Mạch phát hiện và sửa lỗi (EDAC)', pkg: 'DIP-14' },
      '804': { desc: '6 mạch lái NAND 2 ngõ vào', pkg: 'DIP-14' },
      '805': { desc: '6 mạch lái NOR 2 ngõ vào', pkg: 'DIP-14' },
      '808': { desc: '6 mạch lái AND 2 ngõ vào', pkg: 'DIP-14' },
      '832': { desc: '6 mạch lái OR 2 ngõ vào', pkg: 'DIP-14' },
      '882': { desc: 'Bộ tạo bit nhớ truyền nhanh 32-bit (Look-Ahead Carry)', pkg: 'DIP-14' },
      '888': { desc: 'Bộ xử lý lát cắt (bit-slice) 8-bit', pkg: 'DIP-20' },
      '908': { desc: 'Bộ lái relay CMOS kép chịu áp 30V', pkg: 'DIP-14' },
      '910': { desc: 'Bộ nhớ RAM tĩnh CMOS (SRAM) 256x1', pkg: 'DIP-14' },
      '911': { desc: 'Bộ điều khiển hiển thị 4 chữ số mở rộng được', pkg: 'DIP-14' },
      '912': { desc: 'Bộ điều khiển và lái hiển thị BCD 6 chữ số', pkg: 'DIP-16' },
      '917': { desc: 'Bộ điều khiển và lái hiển thị Hex 6 chữ số', pkg: 'DIP-14' },
      '918': { desc: 'Bộ lái relay CMOS kép chịu áp 30V', pkg: 'DIP-14' },
      '920': { desc: 'Bộ nhớ RAM tĩnh CMOS (SRAM) 256x4', pkg: 'DIP-14' },
      '921': { desc: 'Bộ nhớ RAM tĩnh CMOS (SRAM) 256x4', pkg: 'DIP-14' },
      '929': { desc: 'Bộ nhớ RAM tĩnh CMOS (SRAM) 1024x1', pkg: 'DIP-14' },
      '930': { desc: 'Bộ nhớ RAM tĩnh CMOS (SRAM) 1024x1', pkg: 'DIP-14' },
      '934': { desc: 'Bộ chuyển đổi ADC (=ADC0829, xem datasheet hãng NSC)', pkg: 'DIP-14' },
      '935': { desc: 'IC hỗ trợ vôn kế số (DVM) 3.5 chữ số cho LED 7 đoạn quét đa hợp', pkg: 'DIP-14' },
      '936': { desc: 'IC hỗ trợ vôn kế số (DVM) 3.75 chữ số cho LED 7 đoạn quét đa hợp', pkg: 'DIP-14' },
      '937': { desc: 'Bộ chuyển đổi ADC (=ADC3511, xem datasheet hãng NSC)', pkg: 'DIP-14' },
      '938': { desc: 'Bộ chuyển đổi ADC (=ADC3711, xem datasheet hãng NSC)', pkg: 'DIP-14' },
      '948': { desc: 'Bộ chuyển đổi ADC 8-bit 16 kênh (=ADC0816, xem datasheet hãng NSC)', pkg: 'DIP-14' },
      '949': { desc: 'Bộ chuyển đổi ADC 8-bit 8 kênh (=ADC0808, xem datasheet hãng NSC)', pkg: 'DIP-14' },
      '2960': { desc: 'Mạch phát hiện và sửa lỗi (EDAC)', pkg: 'DIP-14' },
      '2968': { desc: 'Bộ điều khiển bộ nhớ động (DRAM)', pkg: 'DIP-14' },
      '2969': { desc: 'Bộ điều khiển định thời bộ nhớ dùng kèm mạch sửa lỗi EDAC', pkg: 'DIP-14' },
      '2970': { desc: 'Bộ điều khiển định thời bộ nhớ không dùng EDAC', pkg: 'DIP-14' },
      '4002': { desc: '2 cổng NOR 4 ngõ vào', pkg: 'DIP-14' },
      '4016': { desc: '4 công tắc song công (Bilateral Switch)', pkg: 'DIP-14' },
      '4066': { desc: '4 công tắc song công (Bilateral Switch)', pkg: 'DIP-14' },
      '4075': { desc: '3 cổng OR 3 ngõ vào', pkg: 'DIP-14' },
      '4078': { desc: '1 cổng OR/NOR 8 ngõ vào', pkg: 'DIP-14' },
      '4316': { desc: '4 công tắc Analog', pkg: 'DIP-14' },
      '7266': { desc: '4 cổng XNOR 2 ngõ vào', pkg: 'DIP-14' },
      '70': { desc: 'Flip-Flop J-K kích cạnh lên cổng AND có Preset và Clear', pkg: 'DIP-14' },
      '72': { desc: 'Flip-Flop J-K master-slave cổng AND có Preset và Clear', pkg: 'DIP-14' },
      '73': { desc: 'JK Flip-Flop kép có Reset', pkg: 'DIP-14' },
      '74': { desc: 'D Flip-Flop kép có Set/Reset', pkg: 'DIP-14' },
      '75': { desc: '4 chốt dữ liệu D hai trạng thái', pkg: 'DIP-16' },
      '76': { desc: 'JK Flip-Flop kép có Preset & Clear', pkg: 'DIP-16' },
      '77': { desc: 'Bộ chốt lưỡng ổn 4-bit', pkg: 'DIP-16' },
      '79': { desc: '2 Flip-Flop kiểu D', pkg: 'DIP-14' },
      '98': { desc: 'Bộ chọn dữ liệu / thanh ghi lưu trữ 4-bit', pkg: 'DIP-16' },
      '100': { desc: '2 bộ chốt lưỡng ổn 4-bit', pkg: 'DIP-16' },
      '101': { desc: 'Flip-Flop J-K kích cạnh xuống cổng AND-OR có Preset', pkg: 'DIP-14' },
      '102': { desc: 'Flip-Flop J-K kích cạnh xuống cổng AND có Preset và Clear', pkg: 'DIP-14' },
      '103': { desc: '2 Flip-Flop J-K kích cạnh xuống, có chân xóa Clear', pkg: 'DIP-14' },
      '104': { desc: 'Flip-Flop J-K master-slave', pkg: 'DIP-14' },
      '105': { desc: 'Flip-Flop J-K master-slave', pkg: 'DIP-14' },
      '106': { desc: '2 Flip-Flop J-K kích cạnh xuống, có Preset và Clear', pkg: 'DIP-14' },
      '107': { desc: 'JK Flip-Flop kép ngõ vào Clear', pkg: 'DIP-14' },
      '108': { desc: '2 Flip-Flop J-K kích cạnh xuống có Preset, Clear chung và Clock chung', pkg: 'DIP-14' },
      '109': { desc: 'J-Not-K Flip-Flop kích cạnh dương', pkg: 'DIP-16' },
      '110': { desc: 'Flip-Flop J-K master-slave cổng AND có khóa dữ liệu', pkg: 'DIP-14' },
      '111': { desc: '2 Flip-Flop J-K master-slave có khóa dữ liệu', pkg: 'DIP-14' },
      '112': { desc: 'JK Flip-Flop kích cạnh âm', pkg: 'DIP-16' },
      '113': { desc: '2 Flip-Flop J-K kích cạnh xuống, có chân đặt trước Preset', pkg: 'DIP-14' },
      '114': { desc: '2 Flip-Flop J-K kích cạnh xuống có Preset, Clock chung và Clear chung', pkg: 'DIP-14' },
      '116': { desc: '2 bộ chốt 4-bit, có chân xóa Clear', pkg: 'DIP-16' },
      '118': { desc: '6 bộ chốt Set/Reset (SR)', pkg: 'DIP-14' },
      '119': { desc: '6 bộ chốt Set/Reset (SR)', pkg: 'DIP-14' },
      '170': { desc: 'Tập thanh ghi 4x4, ngõ ra cực thu hở', pkg: 'DIP-14' },
      '171': { desc: '4 Flip-Flop kiểu D, có chân xóa Clear', pkg: 'DIP-14' },
      '172': { desc: 'Tập thanh ghi đa cổng 16-bit, ngõ ra 3 trạng thái', pkg: 'DIP-16' },
      '173': { desc: 'Thanh ghi 4 D-FF ngõ ra 3 trạng thái', pkg: 'DIP-16' },
      '174': { desc: 'Thanh ghi 6 D-FF có Master Reset', pkg: 'DIP-16' },
      '175': { desc: 'Thanh ghi 4 D-FF có ngõ ra bù đảo', pkg: 'DIP-16' },
      '222': { desc: 'Bộ nhớ đệm FIFO đồng bộ 16x4, ngõ ra 3 trạng thái', pkg: 'DIP-14' },
      '224': { desc: 'Bộ nhớ đệm FIFO đồng bộ 16x4, ngõ ra 3 trạng thái', pkg: 'DIP-14' },
      '225': { desc: 'Bộ nhớ đệm FIFO bất đồng bộ 16x5', pkg: 'DIP-14' },
      '227': { desc: 'Bộ nhớ đệm FIFO 64-bit (16x4)', pkg: 'DIP-16' },
      '228': { desc: 'Bộ nhớ đệm FIFO 64-bit (16x4), ngõ ra cực thu hở', pkg: 'DIP-16' },
      '255': { desc: '2 bộ chốt định địa chỉ 4-bit', pkg: 'DIP-16' },
      '256': { desc: '2 bộ chốt định địa chỉ 4-bit', pkg: 'DIP-16' },
      '259': { desc: 'Chốt dữ liệu 8-bit định địa chỉ', pkg: 'DIP-16' },
      '268': { desc: '6 chốt dữ liệu kiểu D ngõ ra 3 trạng thái, điều khiển và cho phép chung', pkg: 'DIP-14' },
      '273': { desc: 'Thanh ghi 8 D-FF kích cạnh dương', pkg: 'DIP-20' },
      '276': { desc: '4 Flip-Flop J-Not-K kích cạnh có clock riêng, Preset và Clear chung', pkg: 'DIP-14' },
      '278': { desc: 'Thanh ghi ưu tiên 4-bit ghép tầng có ngõ vào dữ liệu chốt', pkg: 'DIP-16' },
      '279': { desc: '4 bộ chốt Set/Reset (SR)', pkg: 'DIP-14' },
      '295': { desc: 'Thanh ghi 2 chiều 4-bit, ngõ ra 3 trạng thái', pkg: 'DIP-16' },
      '323': { desc: 'Thanh ghi dịch / lưu trữ đa năng 2 chiều 8-bit ngõ ra 3 trạng thái', pkg: 'DIP-20' },
      '363': { desc: 'Bộ chốt D 8-bit 3 trạng thái', pkg: 'DIP-20' },
      '373': { desc: 'Chốt 8-bit trong suốt 3 trạng thái', pkg: 'DIP-20' },
      '374': { desc: 'Thanh ghi 8 D-FF ngõ ra 3 trạng thái', pkg: 'DIP-20' },
      '375': { desc: '4 bộ chốt lưỡng ổn', pkg: 'DIP-14' },
      '376': { desc: '4 Flip-Flop J-Not-K có Clock chung và Clear chung', pkg: 'DIP-14' },
      '377': { desc: 'Thanh ghi 8 D-FF có chân Clock Enable', pkg: 'DIP-20' },
      '378': { desc: 'Thanh ghi 6-bit, chân cho phép Clock (Clock Enable)', pkg: 'DIP-14' },
      '379': { desc: 'Thanh ghi 4-bit, chân Clock Enable và ngõ ra bù', pkg: 'DIP-16' },
      '380': { desc: 'Thanh ghi đa chức năng 8-bit', pkg: 'DIP-20' },
      '388': { desc: 'Thanh ghi 4-bit có ngõ ra tiêu chuẩn và ngõ ra 3 trạng thái', pkg: 'DIP-16' },
      '396': { desc: 'Thanh ghi lưu trữ 8-bit truy cập song song', pkg: 'DIP-20' },
      '531': { desc: 'Chốt trong suốt 8-bit ngõ ra 3 trạng thái dòng 32mA', pkg: 'DIP-20' },
      '532': { desc: 'Thanh ghi 8-bit ngõ ra 3 trạng thái dòng 32mA', pkg: 'DIP-20' },
      '533': { desc: 'Bộ chốt trong suốt 8-bit, ngõ ra đảo 3 trạng thái', pkg: 'DIP-20' },
      '534': { desc: 'Thanh ghi 8-bit, ngõ ra đảo 3 trạng thái', pkg: 'DIP-20' },
      '535': { desc: 'Bộ chốt trong suốt 8-bit, ngõ ra đảo 3 trạng thái', pkg: 'DIP-20' },
      '536': { desc: 'Thanh ghi 8-bit ngõ ra đảo 3 trạng thái dòng 32mA', pkg: 'DIP-20' },
      '563': { desc: 'Bộ chốt trong suốt kiểu D 8-bit, ngõ ra đảo 3 trạng thái', pkg: 'DIP-20' },
      '564': { desc: 'Thanh ghi kiểu D kích cạnh 8-bit, ngõ ra đảo 3 trạng thái', pkg: 'DIP-20' },
      '573': { desc: 'Chốt 8-bit chân thẳng hàng dễ layout', pkg: 'DIP-20' },
      '574': { desc: 'Thanh ghi 8 D-FF chân thẳng hàng', pkg: 'DIP-20' },
      '575': { desc: '8 Flip-Flop kiểu D, xóa đồng bộ, ngõ ra 3 trạng thái', pkg: 'DIP-20' },
      '576': { desc: '8 Flip-Flop kiểu D, ngõ ra đảo 3 trạng thái', pkg: 'DIP-20' },
      '577': { desc: '8 Flip-Flop kiểu D, xóa đồng bộ, ngõ ra đảo 3 trạng thái', pkg: 'DIP-20' },
      '605': { desc: 'Bộ chốt tốc độ cao, ngõ ra cực thu hở', pkg: 'DIP-14' },
      '610': { desc: 'Bộ ánh xạ địa chỉ bộ nhớ có chốt, ngõ ra 3 trạng thái', pkg: 'DIP-14' },
      '611': { desc: 'Bộ ánh xạ địa chỉ bộ nhớ có chốt, ngõ ra cực thu hở', pkg: 'DIP-14' },
      '670': { desc: 'Tập thanh ghi 4x4, ngõ ra 3 trạng thái', pkg: 'DIP-14' },
      '794': { desc: 'Thanh ghi 8-bit, có khả năng đọc lại (readback)', pkg: 'DIP-20' },
      '822': { desc: 'Flip-Flop giao tiếp bus 10-bit, ngõ ra 3 trạng thái', pkg: 'DIP-14' },
      '873': { desc: 'Bộ chốt trong suốt 8-bit', pkg: 'DIP-20' },
      '874': { desc: '8 Flip-Flop kiểu D', pkg: 'DIP-20' },
      '876': { desc: '8 Flip-Flop kiểu D, ngõ ra đảo', pkg: 'DIP-20' },
      '878': { desc: '2 Flip-Flop kiểu D 4-bit xóa đồng bộ, ngõ ra không đảo 3 trạng thái', pkg: 'DIP-16' },
      '879': { desc: '2 Flip-Flop kiểu D 4-bit xóa đồng bộ, ngõ ra đảo 3 trạng thái', pkg: 'DIP-16' },
      '880': { desc: 'Bộ chốt trong suốt 8-bit, ngõ ra đảo', pkg: 'DIP-20' },
      '905': { desc: 'Thanh ghi xấp xỉ liên tiếp (SAR) 12-bit', pkg: 'DIP-14' },
      '56': { desc: 'Bộ chia tần số 50:1', pkg: 'DIP-14' },
      '57': { desc: 'Bộ chia tần số 60:1', pkg: 'DIP-14' },
      '68': { desc: '2 bộ đếm thập phân (BCD) 4-bit', pkg: 'DIP-16' },
      '69': { desc: '2 bộ đếm nhị phân 4-bit', pkg: 'DIP-16' },
      '90': { desc: 'Bộ đếm thập phân chia 10 bất đồng bộ', pkg: 'DIP-14' },
      '92': { desc: 'Bộ đếm chia 12 / chia 6', pkg: 'DIP-14' },
      '93': { desc: 'Bộ đếm nhị phân 4-bit chia 16', pkg: 'DIP-14' },
      '142': { desc: 'Bộ đếm thập phân / chốt / giải mã / lái đèn Nixie', pkg: 'DIP-16' },
      '143': { desc: 'Bộ đếm thập phân / chốt / giải mã / lái LED 7 đoạn dòng hằng 15mA', pkg: 'DIP-16' },
      '144': { desc: 'Bộ đếm thập phân / chốt / giải mã / lái LED 7 đoạn, ngõ ra cực thu hở 15V', pkg: 'DIP-16' },
      '160': { desc: 'Bộ đếm BCD đồng bộ nạp song song', pkg: 'DIP-16' },
      '161': { desc: 'Bộ đếm nhị phân 4-bit đồng bộ', pkg: 'DIP-16' },
      '162': { desc: 'Bộ đếm BCD đồng bộ xóa đồng bộ', pkg: 'DIP-16' },
      '163': { desc: 'Bộ đếm nhị phân 4-bit xóa đồng bộ', pkg: 'DIP-16' },
      '168': { desc: 'Bộ đếm thập phân (BCD) lên/xuống 4-bit đồng bộ', pkg: 'DIP-16' },
      '169': { desc: 'Bộ đếm nhị phân lên/xuống 4-bit đồng bộ', pkg: 'DIP-16' },
      '176': { desc: 'Bộ đếm thập phân (nhị-ngũ phân)/chốt đặt trước được', pkg: 'DIP-14' },
      '177': { desc: 'Bộ đếm nhị phân/chốt đặt trước được', pkg: 'DIP-14' },
      '190': { desc: 'Bộ đếm lên/xuống BCD đồng bộ', pkg: 'DIP-16' },
      '191': { desc: 'Bộ đếm lên/xuống nhị phân đồng bộ', pkg: 'DIP-16' },
      '192': { desc: 'Đếm lên/xuống BCD 2 chân clock', pkg: 'DIP-16' },
      '193': { desc: 'Đếm lên/xuống nhị phân 2 chân clock', pkg: 'DIP-16' },
      '196': { desc: 'Bộ đếm thập phân/chốt đặt trước được', pkg: 'DIP-14' },
      '197': { desc: 'Bộ đếm nhị phân/chốt đặt trước được', pkg: 'DIP-14' },
      '290': { desc: 'Bộ đếm thập phân (tách riêng khối chia 2 và chia 5)', pkg: 'DIP-14' },
      '292': { desc: 'Bộ chia tần / định thời số lập trình được', pkg: 'DIP-14' },
      '293': { desc: 'Bộ đếm nhị phân 4-bit (tách riêng khối chia 2 và chia 8)', pkg: 'DIP-16' },
      '294': { desc: 'Bộ chia tần / định thời số lập trình được', pkg: 'DIP-14' },
      '390': { desc: 'Bộ đếm thập phân kép (2 trong 1)', pkg: 'DIP-16' },
      '393': { desc: 'Bộ đếm nhị phân kép 4-bit độc lập', pkg: 'DIP-14' },
      '452': { desc: '2 bộ đếm thập phân (BCD), đồng bộ', pkg: 'DIP-14' },
      '454': { desc: '2 bộ đếm thập phân lên/xuống đồng bộ có ngõ vào đặt trước', pkg: 'DIP-14' },
      '455': { desc: '2 bộ đếm nhị phân lên/xuống đồng bộ có ngõ vào đặt trước', pkg: 'DIP-14' },
      '461': { desc: 'Bộ đếm nhị phân 8-bit đặt trước được, ngõ ra 3 trạng thái', pkg: 'DIP-20' },
      '469': { desc: 'Bộ đếm lên/xuống đồng bộ 8-bit có nạp song song và giữ trạng thái', pkg: 'DIP-20' },
      '490': { desc: '2 bộ đếm thập phân (BCD)', pkg: 'DIP-14' },
      '491': { desc: 'Bộ đếm nhị phân 10-bit lên/xuống, có Preset giới hạn và ngõ ra 3 trạng thái', pkg: 'DIP-14' },
      '508': { desc: 'Bộ nhân/chia 8-bit', pkg: 'DIP-20' },
      '560': { desc: 'Bộ đếm thập phân (BCD) 4-bit, ngõ ra 3 trạng thái', pkg: 'DIP-16' },
      '561': { desc: 'Bộ đếm nhị phân 4-bit, ngõ ra 3 trạng thái', pkg: 'DIP-16' },
      '568': { desc: 'Bộ đếm thập phân (BCD) lên/xuống, ngõ ra 3 trạng thái', pkg: 'DIP-14' },
      '569': { desc: 'Bộ đếm nhị phân lên/xuống, ngõ ra 3 trạng thái', pkg: 'DIP-14' },
      '590': { desc: 'Bộ đếm nhị phân 8-bit, có thanh ghi ngõ ra và ngõ ra 3 trạng thái', pkg: 'DIP-20' },
      '591': { desc: 'Bộ đếm nhị phân 8-bit, có thanh ghi ngõ ra, ngõ ra cực thu hở', pkg: 'DIP-20' },
      '592': { desc: 'Bộ đếm nhị phân 8-bit, có thanh ghi ngõ vào', pkg: 'DIP-20' },
      '593': { desc: 'Bộ đếm nhị phân 8-bit, có thanh ghi ngõ vào và ngõ ra 3 trạng thái', pkg: 'DIP-20' },
      '668': { desc: 'Bộ đếm thập phân (BCD) 4-bit lên/xuống đồng bộ', pkg: 'DIP-16' },
      '669': { desc: 'Bộ đếm nhị phân 4-bit lên/xuống đồng bộ', pkg: 'DIP-16' },
      '690': { desc: 'Bộ đếm thập phân / chốt / dồn kênh 4-bit xóa bất đồng bộ, ngõ ra 3 trạng thái', pkg: 'DIP-16' },
      '691': { desc: 'Bộ đếm nhị phân / chốt / dồn kênh 4-bit xóa bất đồng bộ, ngõ ra 3 trạng thái', pkg: 'DIP-16' },
      '692': { desc: 'Bộ đếm thập phân / chốt / dồn kênh 4-bit xóa đồng bộ, ngõ ra 3 trạng thái', pkg: 'DIP-16' },
      '693': { desc: 'Bộ đếm nhị phân / chốt / dồn kênh 4-bit xóa đồng bộ, ngõ ra 3 trạng thái', pkg: 'DIP-16' },
      '694': { desc: 'Bộ đếm thập phân / chốt / dồn kênh 4-bit xóa đồng bộ và bất đồng bộ, ngõ ra 3 trạng thái', pkg: 'DIP-16' },
      '695': { desc: 'Bộ đếm nhị phân / chốt / dồn kênh 4-bit xóa đồng bộ và bất đồng bộ, ngõ ra 3 trạng thái', pkg: 'DIP-16' },
      '696': { desc: 'Bộ đếm thập phân / thanh ghi / dồn kênh 4-bit xóa bất đồng bộ, ngõ ra 3 trạng thái', pkg: 'DIP-16' },
      '697': { desc: 'Bộ đếm nhị phân / thanh ghi / dồn kênh 4-bit xóa bất đồng bộ, ngõ ra 3 trạng thái', pkg: 'DIP-16' },
      '698': { desc: 'Bộ đếm thập phân / thanh ghi / dồn kênh 4-bit xóa đồng bộ, ngõ ra 3 trạng thái', pkg: 'DIP-16' },
      '699': { desc: 'Bộ đếm nhị phân / thanh ghi / dồn kênh 4-bit xóa đồng bộ, ngõ ra 3 trạng thái', pkg: 'DIP-16' },
      '716': { desc: 'Bộ đếm thập phân lập trình được', pkg: 'DIP-14' },
      '718': { desc: 'Bộ đếm nhị phân lập trình được', pkg: 'DIP-14' },
      '779': { desc: 'Bộ đếm nhị phân 2 chiều 8-bit (3 trạng thái)', pkg: 'DIP-20' },
      '925': { desc: 'Bộ đếm / mạch lái hiển thị 4 chữ số', pkg: 'DIP-14' },
      '926': { desc: 'Bộ đếm thập phân / lái hiển thị 4 chữ số có nhớ và chốt (đến 9999)', pkg: 'DIP-14' },
      '927': { desc: 'Bộ đếm định thời / lái hiển thị 4 chữ số (đếm tới 9599, đo thời gian)', pkg: 'DIP-14' },
      '928': { desc: 'Bộ đếm / điều khiển hiển thị 4 chữ số (đếm tới 1999)', pkg: 'DIP-14' },
      '945': { desc: 'Bộ đếm lên/xuống 4 chữ số kèm giải mã và mạch lái', pkg: 'DIP-16' },
      '947': { desc: 'Bộ đếm lên/xuống 4 chữ số kèm giải mã và mạch lái', pkg: 'DIP-16' },
      '4017': { desc: 'Bộ đếm 10 ngõ ra dạng giải mã', pkg: 'DIP-16' },
      '4020': { desc: 'Bộ đếm gợn nhị phân 14 tầng', pkg: 'DIP-16' },
      '4024': { desc: 'Bộ đếm nhị phân gợn 7 tầng', pkg: 'DIP-14' },
      '4040': { desc: 'Bộ đếm gợn nhị phân 12 tầng', pkg: 'DIP-16' },
      '4059': { desc: 'Bộ đếm chia N lập trình được', pkg: 'DIP-14' },
      '4060': { desc: 'Bộ đếm nhị phân gợn 14 tầng, tích hợp bộ dao động', pkg: 'DIP-14' },
      '4520': { desc: '2 bộ đếm nhị phân 4-bit đồng bộ', pkg: 'DIP-16' },
      '91': { desc: 'Thanh ghi dịch 8-bit vào nối tiếp, ra nối tiếp, ngõ vào có cổng điều khiển', pkg: 'DIP-20' },
      '94': { desc: 'Thanh ghi dịch 4-bit có 2 ngõ vào đặt trước bất đồng bộ', pkg: 'DIP-16' },
      '95': { desc: 'Thanh ghi dịch 4-bit vào song song, ra song song, có ngõ vào nối tiếp', pkg: 'DIP-16' },
      '96': { desc: 'Thanh ghi dịch 5-bit vào song song / ra song song, đặt trước bất đồng bộ', pkg: 'DIP-14' },
      '99': { desc: 'Thanh ghi dịch đa năng 2 chiều 4-bit', pkg: 'DIP-16' },
      '164': { desc: 'Dịch nối tiếp sang song song 8-bit', pkg: 'DIP-14' },
      '165': { desc: 'Dịch song song sang nối tiếp 8-bit', pkg: 'DIP-16' },
      '166': { desc: 'Dịch song song sang nối tiếp đồng bộ', pkg: 'DIP-16' },
      '178': { desc: 'Thanh ghi dịch 4-bit truy cập song song', pkg: 'DIP-16' },
      '179': { desc: 'Thanh ghi dịch 4-bit truy cập song song, xóa bất đồng bộ và ngõ ra bù Qd', pkg: 'DIP-16' },
      '194': { desc: 'Thanh ghi dịch đa năng 2 chiều 4-bit', pkg: 'DIP-16' },
      '195': { desc: 'Thanh ghi dịch 4-bit truy cập song song', pkg: 'DIP-16' },
      '198': { desc: 'Thanh ghi dịch đa năng 2 chiều 8-bit', pkg: 'DIP-20' },
      '199': { desc: 'Thanh ghi dịch đa năng 2 chiều 8-bit có ngõ vào nối tiếp J-Not-K', pkg: 'DIP-20' },
      '291': { desc: 'Thanh ghi dịch đa năng 4-bit / bộ đếm nhị phân lên/xuống đồng bộ', pkg: 'DIP-16' },
      '299': { desc: 'Thanh ghi dịch đa năng 8-bit 3S', pkg: 'DIP-20' },
      '322': { desc: 'Thanh ghi dịch 8-bit mở rộng dấu, ngõ ra 3 trạng thái', pkg: 'DIP-20' },
      '395': { desc: 'Thanh ghi dịch đa năng 4-bit, ngõ ra 3 trạng thái', pkg: 'DIP-16' },
      '498': { desc: 'Thanh ghi dịch 2 chiều 8-bit, có ngõ vào song song và ngõ ra 3 trạng thái', pkg: 'DIP-20' },
      '589': { desc: 'Thanh ghi dịch 8-bit, có chốt ngõ vào, ngõ ra 3 trạng thái', pkg: 'DIP-20' },
      '594': { desc: 'Thanh ghi dịch 8-bit, có chốt ngõ ra', pkg: 'DIP-20' },
      '595': { desc: 'Thanh ghi dịch 8-bit có chốt 3 trạng thái', pkg: 'DIP-16' },
      '596': { desc: 'Thanh ghi dịch 8-bit, có chốt ngõ ra, ngõ ra song song cực thu hở', pkg: 'DIP-20' },
      '597': { desc: 'Thanh ghi dịch 8-bit có chốt đầu vào', pkg: 'DIP-16' },
      '598': { desc: 'Thanh ghi dịch 8-bit, có chốt ngõ vào', pkg: 'DIP-20' },
      '599': { desc: 'Thanh ghi dịch 8-bit, có chốt ngõ ra, ngõ ra cực thu hở', pkg: 'DIP-20' },
      '671': { desc: 'Thanh ghi dịch 2 chiều / chốt / dồn kênh 4-bit ngõ ra 3 trạng thái', pkg: 'DIP-16' },
      '672': { desc: 'Thanh ghi dịch 2 chiều / chốt / dồn kênh 4-bit ngõ ra 3 trạng thái', pkg: 'DIP-16' },
      '673': { desc: 'Thanh ghi dịch 16-bit vào nối tiếp ra nối tiếp (SISO), có thanh ghi lưu trữ ngõ ra, ngõ ra 3 trạng thái', pkg: 'DIP-16' },
      '674': { desc: 'Thanh ghi dịch 16-bit vào song song ra nối tiếp (PISO), ngõ ra 3 trạng thái', pkg: 'DIP-16' },
      '4015': { desc: '2 thanh ghi dịch 4-bit', pkg: 'DIP-16' },
      '4094': { desc: 'Thanh ghi dịch / chốt 8-bit 3 trạng thái', pkg: 'DIP-20' },
      '41': { desc: 'Bộ giải mã BCD sang thập phân / lái đèn Nixie', pkg: 'DIP-16' },
      '42': { desc: 'Giải mã BCD sang thập phân 10 đường', pkg: 'DIP-16' },
      '43': { desc: 'Bộ giải mã mã quá-3 (Excess-3) sang thập phân', pkg: 'DIP-16' },
      '44': { desc: 'Bộ giải mã mã Excess-3 Gray sang thập phân', pkg: 'DIP-16' },
      '45': { desc: 'Bộ giải mã / lái BCD sang thập phân', pkg: 'DIP-16' },
      '46': { desc: 'Bộ giải mã/lái hiển thị LED 7 đoạn BCD ngõ ra cực thu hở chịu áp 30V', pkg: 'DIP-16' },
      '47': { desc: 'Giải mã BCD sang LED 7 đoạn Anode chung', pkg: 'DIP-16' },
      '48': { desc: 'Giải mã BCD sang LED 7 đoạn Cathode chung', pkg: 'DIP-16' },
      '49': { desc: 'Bộ giải mã / lái LED 7 đoạn BCD, ngõ ra cực thu hở', pkg: 'DIP-16' },
      '137': { desc: 'Bộ giải mã / tách kênh 3-sang-8, có chốt địa chỉ', pkg: 'DIP-16' },
      '138': { desc: 'Giải mã 3-sang-8 đường / Demultiplexer', pkg: 'DIP-16' },
      '139': { desc: 'Bộ giải mã 2-sang-4 kép', pkg: 'DIP-16' },
      '141': { desc: 'Bộ giải mã/lái BCD sang thập phân cho đèn chỉ thị catốt lạnh / đèn Nixie', pkg: 'DIP-16' },
      '145': { desc: 'Bộ giải mã / lái BCD sang thập phân', pkg: 'DIP-16' },
      '147': { desc: 'Bộ mã hóa ưu tiên 10-sang-4 BCD', pkg: 'DIP-16' },
      '148': { desc: 'Bộ mã hóa ưu tiên 8-sang-3 đường', pkg: 'DIP-16' },
      '150': { desc: 'Bộ chọn dữ liệu / dồn kênh (MUX) 16-sang-1', pkg: 'DIP-16' },
      '151': { desc: 'Bộ chọn dữ liệu / dồn kênh 8-sang-1', pkg: 'DIP-16' },
      '152': { desc: 'Bộ chọn dữ liệu / dồn kênh (MUX) 8-sang-1', pkg: 'DIP-16' },
      '153': { desc: 'Bộ dồn kênh 4-sang-1 kép', pkg: 'DIP-16' },
      '154': { desc: 'Giải mã 4-sang-16 đường / Demux', pkg: 'DIP-24' },
      '155': { desc: '2 bộ giải mã / tách kênh 2-sang-4', pkg: 'DIP-16' },
      '156': { desc: '2 bộ giải mã / tách kênh 2-sang-4, ngõ ra cực thu hở', pkg: 'DIP-16' },
      '157': { desc: 'Bộ chọn 2-sang-1 4-kênh không đảo', pkg: 'DIP-16' },
      '158': { desc: '4 bộ chọn dữ liệu / dồn kênh (MUX) 2-sang-1, đảo', pkg: 'DIP-16' },
      '159': { desc: 'Bộ giải mã / tách kênh 4-sang-16, ngõ ra cực thu hở', pkg: 'DIP-16' },
      '237': { desc: 'Bộ giải mã / tách kênh 3-sang-8 có chốt địa chỉ, ngõ ra tích cực mức cao', pkg: 'DIP-16' },
      '238': { desc: 'Bộ giải mã / tách kênh 3-sang-8, ngõ ra tích cực mức cao', pkg: 'DIP-16' },
      '239': { desc: '2 bộ giải mã / tách kênh 2-sang-4, ngõ ra tích cực mức cao', pkg: 'DIP-16' },
      '246': { desc: 'Bộ giải mã/lái LED 7 đoạn BCD ngõ ra cực thu hở chịu áp 30V', pkg: 'DIP-16' },
      '247': { desc: 'Bộ giải mã/lái LED 7 đoạn BCD ngõ ra cực thu hở chịu áp 15V', pkg: 'DIP-16' },
      '248': { desc: 'Bộ giải mã/lái LED 7 đoạn BCD có điện trở kéo lên (Pull-up) nội', pkg: 'DIP-16' },
      '249': { desc: 'Bộ giải mã / lái LED 7 đoạn BCD, ngõ ra cực thu hở', pkg: 'DIP-16' },
      '250': { desc: 'Bộ chọn dữ liệu / dồn kênh (MUX) 1-sang-16', pkg: 'DIP-16' },
      '251': { desc: 'Bộ chọn 8-sang-1 ngõ ra 3 trạng thái', pkg: 'DIP-16' },
      '253': { desc: '2 bộ chọn dữ liệu / dồn kênh (MUX) 4-sang-1, ngõ ra 3 trạng thái', pkg: 'DIP-16' },
      '257': { desc: 'Bộ chọn 2-sang-1 4-kênh 3 trạng thái', pkg: 'DIP-16' },
      '258': { desc: '4 bộ chọn dữ liệu / dồn kênh (MUX) 2-sang-1, ngõ ra đảo 3 trạng thái', pkg: 'DIP-16' },
      '298': { desc: '4 bộ dồn kênh (MUX) 2 ngõ vào có thanh ghi lưu trữ', pkg: 'DIP-16' },
      '347': { desc: 'Bộ giải mã/lái LED 7 đoạn BCD ngõ ra cực thu hở (bản áp thấp của 7447)', pkg: 'DIP-16' },
      '348': { desc: 'Bộ mã hóa ưu tiên 8-sang-3, ngõ ra 3 trạng thái', pkg: 'DIP-14' },
      '351': { desc: '2 bộ chọn dữ liệu / dồn kênh 8-sang-1 ngõ ra 3 trạng thái và 4 ngõ vào chung', pkg: 'DIP-16' },
      '352': { desc: '2 bộ chọn dữ liệu / dồn kênh (MUX) 4-sang-1, ngõ ra đảo', pkg: 'DIP-16' },
      '353': { desc: '2 bộ chọn dữ liệu / dồn kênh (MUX) 4-sang-1, ngõ ra đảo 3 trạng thái', pkg: 'DIP-16' },
      '354': { desc: 'Bộ chọn dữ liệu / dồn kênh 8-sang-1 kèm chốt trong suốt, ngõ ra 3 trạng thái', pkg: 'DIP-16' },
      '355': { desc: 'Bộ chọn dữ liệu / dồn kênh 8-sang-1 có thanh ghi trong suốt, ngõ ra cực thu hở', pkg: 'DIP-16' },
      '356': { desc: 'Bộ chọn dữ liệu / dồn kênh 8-sang-1 kèm thanh ghi kích cạnh, ngõ ra 3 trạng thái', pkg: 'DIP-16' },
      '357': { desc: 'Bộ chọn dữ liệu / dồn kênh 8-sang-1 kèm thanh ghi kích cạnh, ngõ ra cực thu hở', pkg: 'DIP-16' },
      '398': { desc: '4 bộ dồn kênh (MUX) 2 ngõ vào có lưu trữ và ngõ ra bù', pkg: 'DIP-16' },
      '399': { desc: '4 bộ dồn kênh (MUX) 2 ngõ vào có thanh ghi lưu trữ', pkg: 'DIP-16' },
      '405': { desc: 'Bộ giải mã 1-sang-8 (tương đương Intel 8205, mã UCY74S405)', pkg: 'DIP-16' },
      '445': { desc: 'Bộ giải mã / lái BCD sang thập phân', pkg: 'DIP-16' },
      '447': { desc: 'Bộ giải mã/lái LED 7 đoạn BCD (bản áp thấp của 74247)', pkg: 'DIP-16' },
      '450': { desc: 'Bộ chọn dữ liệu / dồn kênh (MUX) 16-sang-1, ngõ ra bù', pkg: 'DIP-16' },
      '451': { desc: '2 bộ chọn dữ liệu / dồn kênh (MUX) 8-sang-1', pkg: 'DIP-16' },
      '453': { desc: '4 bộ chọn dữ liệu / dồn kênh (MUX) 4-sang-1', pkg: 'DIP-16' },
      '537': { desc: 'Bộ giải mã BCD sang thập phân, ngõ ra 3 trạng thái', pkg: 'DIP-16' },
      '538': { desc: 'Bộ giải mã 1-sang-8, ngõ ra 3 trạng thái', pkg: 'DIP-16' },
      '539': { desc: '2 bộ giải mã 1-sang-4, ngõ ra 3 trạng thái', pkg: 'DIP-16' },
      '604': { desc: 'Bộ dồn kênh 8x2 ngõ vào có chốt, tốc độ cao, ngõ ra 3 trạng thái', pkg: 'DIP-20' },
      '606': { desc: 'Bộ dồn kênh 8x2 ngõ vào có chốt, chống nhiễu xung (glitch-free), ngõ ra 3 trạng thái', pkg: 'DIP-20' },
      '607': { desc: 'Bộ dồn kênh 8x2 ngõ vào có chốt, chống nhiễu xung (glitch-free), ngõ ra cực thu hở', pkg: 'DIP-20' },
      '646': { desc: 'Bộ thu phát bus / chốt / dồn kênh 8-bit, ngõ ra không đảo 3 trạng thái', pkg: 'DIP-20' },
      '647': { desc: 'Bộ thu phát bus / chốt / dồn kênh 8-bit, ngõ ra không đảo cực thu hở', pkg: 'DIP-20' },
      '648': { desc: 'Bộ thu phát bus / chốt / dồn kênh 8-bit, ngõ ra đảo 3 trạng thái', pkg: 'DIP-20' },
      '649': { desc: 'Bộ thu phát bus / chốt / dồn kênh 8-bit, ngõ ra đảo cực thu hở', pkg: 'DIP-20' },
      '748': { desc: 'Bộ mã hóa ưu tiên 8-sang-3', pkg: 'DIP-14' },
      '783': { desc: 'Bộ dồn kênh địa chỉ đồng bộ', pkg: 'DIP-16' },
      '848': { desc: 'Bộ mã hóa ưu tiên 8-sang-3, ngõ ra 3 trạng thái', pkg: 'DIP-14' },
      '857': { desc: '6 bộ chọn dữ liệu / dồn kênh (MUX) 2-sang-1, ngõ ra 3 trạng thái', pkg: 'DIP-16' },
      '915': { desc: 'Bộ giải mã LED 7 đoạn sang BCD', pkg: 'DIP-16' },
      '922': { desc: 'Bộ mã hóa bàn phím 16 phím', pkg: 'DIP-16' },
      '923': { desc: 'Bộ mã hóa bàn phím 20 phím', pkg: 'DIP-20' },
      '4028': { desc: 'Bộ giải mã BCD sang thập phân', pkg: 'DIP-16' },
      '4051': { desc: 'Bộ dồn/tách kênh analog CMOS tốc độ cao 8 kênh', pkg: 'DIP-16' },
      '4052': { desc: '2 bộ dồn/tách kênh Analog 4 kênh', pkg: 'DIP-16' },
      '4053': { desc: '3 bộ dồn/tách kênh Analog 2 kênh', pkg: 'DIP-16' },
      '4067': { desc: 'Bộ dồn/tách kênh Analog 16 kênh', pkg: 'DIP-16' },
      '4351': { desc: 'Bộ dồn/tách kênh Analog 8 kênh, có mạch chốt', pkg: 'DIP-16' },
      '4353': { desc: '3 bộ dồn/tách kênh Analog 2 kênh, có mạch chốt', pkg: 'DIP-16' },
      '4511': { desc: 'Bộ giải mã BCD sang LED 7 đoạn', pkg: 'DIP-16' },
      '4514': { desc: 'Bộ giải mã / tách kênh 4-sang-16 có chốt ngõ vào', pkg: 'DIP-24' },
      '06': { desc: '6 bộ đệm đảo cực thu hở áp cao 30V', pkg: 'DIP-14' },
      '07': { desc: '6 bộ đệm không đảo cực thu hở 30V', pkg: 'DIP-14' },
      '16': { desc: '6 bộ đệm đảo / mạch lái, ngõ ra cực thu hở chịu áp 15V', pkg: 'DIP-14' },
      '17': { desc: '6 bộ đệm / mạch lái, ngõ ra cực thu hở chịu áp 15V', pkg: 'DIP-14' },
      '28': { desc: '4 bộ đệm NOR 2 ngõ vào', pkg: 'DIP-14' },
      '33': { desc: '4 bộ đệm NOR 2 ngõ vào, ngõ ra cực thu hở', pkg: 'DIP-14' },
      '37': { desc: '4 bộ đệm NAND 2 ngõ vào', pkg: 'DIP-14' },
      '38': { desc: '4 bộ đệm NAND 2 ngõ vào, ngõ ra cực thu hở', pkg: 'DIP-14' },
      '39': { desc: '4 bộ đệm NAND 2 ngõ vào cực thu hở (đảo chân vào/ra, chức năng giống 7438)', pkg: 'DIP-14' },
      '40': { desc: '2 bộ đệm NAND 4 ngõ vào', pkg: 'DIP-14' },
      '125': { desc: '4 bộ đệm 3 trạng thái kích mức thấp', pkg: 'DIP-14' },
      '126': { desc: '4 bộ đệm 3 trạng thái kích mức cao', pkg: 'DIP-14' },
      '128': { desc: '4 mạch lái đường truyền NOR 2 ngõ vào', pkg: 'DIP-14' },
      '130': { desc: '4 cổng đệm AND 2 ngõ vào, ngõ ra cực thu hở chịu áp 30V', pkg: 'DIP-14' },
      '131': { desc: '4 cổng đệm AND 2 ngõ vào, ngõ ra cực thu hở chịu áp 15V', pkg: 'DIP-14' },
      '140': { desc: '2 mạch lái đường truyền NAND 4 ngõ vào', pkg: 'DIP-14' },
      '210': { desc: 'Bộ đệm 8-bit', pkg: 'DIP-20' },
      '226': { desc: 'Bộ thu phát bus 4-bit song song có chốt, ngõ ra 3 trạng thái', pkg: 'DIP-20' },
      '230': { desc: 'Bộ đệm/lái 8-bit ngõ ra 3 trạng thái, ngõ vào thuận và bù', pkg: 'DIP-20' },
      '231': { desc: 'Bộ đệm và lái đường truyền 8-bit ngõ ra 3 trạng thái, ngõ vào cho phép bù G và /G', pkg: 'DIP-20' },
      '240': { desc: 'Bộ đệm Bus 8 đường đảo 3 trạng thái', pkg: 'DIP-20' },
      '241': { desc: 'Bộ đệm Bus 8 đường 3 trạng thái', pkg: 'DIP-20' },
      '242': { desc: 'Bộ thu phát bus 4-bit, ngõ ra đảo 3 trạng thái', pkg: 'DIP-20' },
      '243': { desc: 'Bộ thu phát bus 4-bit, ngõ ra không đảo 3 trạng thái', pkg: 'DIP-20' },
      '244': { desc: 'Bộ đệm Bus 8 đường không đảo 3S', pkg: 'DIP-20' },
      '245': { desc: 'Bộ thu phát Bus 8-bit 2 chiều', pkg: 'DIP-20' },
      '310': { desc: 'Bộ đệm 8-bit ngõ vào kích Schmitt Trigger', pkg: 'DIP-20' },
      '340': { desc: 'Bộ đệm 8-bit ngõ vào Schmitt Trigger, ngõ ra đảo 3 trạng thái', pkg: 'DIP-20' },
      '341': { desc: 'Bộ đệm 8-bit ngõ vào Schmitt Trigger, ngõ ra không đảo 3 trạng thái', pkg: 'DIP-20' },
      '344': { desc: 'Bộ đệm 8-bit ngõ vào Schmitt Trigger, ngõ ra không đảo 3 trạng thái', pkg: 'DIP-20' },
      '365': { desc: '6 bộ đệm, ngõ ra không đảo 3 trạng thái', pkg: 'DIP-14' },
      '366': { desc: '6 bộ đệm, ngõ ra đảo 3 trạng thái', pkg: 'DIP-14' },
      '367': { desc: '6 bộ đệm, ngõ ra không đảo 3 trạng thái', pkg: 'DIP-14' },
      '368': { desc: '6 bộ đệm, ngõ ra đảo 3 trạng thái', pkg: 'DIP-14' },
      '412': { desc: 'Chốt 8-bit có đệm đa chế độ, ngõ ra 3 trạng thái và chân xóa Clear', pkg: 'DIP-20' },
      '436': { desc: 'Mạch lái đường truyền / bộ nhớ giao tiếp MOS có trở giảm chấn ngõ ra', pkg: 'DIP-14' },
      '437': { desc: 'Mạch lái đường truyền / lái bộ nhớ giao tiếp RAM MOS', pkg: 'DIP-14' },
      '440': { desc: 'Bộ thu phát bus 3 hướng 4-bit, ngõ ra không đảo cực thu hở', pkg: 'DIP-20' },
      '441': { desc: 'Bộ thu phát bus 3 hướng 4-bit, ngõ ra đảo cực thu hở', pkg: 'DIP-20' },
      '442': { desc: 'Bộ thu phát bus 3 hướng 4-bit, ngõ ra không đảo 3 trạng thái', pkg: 'DIP-20' },
      '443': { desc: 'Bộ thu phát bus 3 hướng 4-bit, ngõ ra đảo 3 trạng thái', pkg: 'DIP-20' },
      '444': { desc: 'Bộ thu phát bus 3 hướng 4-bit ngõ ra 3 trạng thái đảo và không đảo', pkg: 'DIP-20' },
      '446': { desc: '4 bộ thu phát bus có chân điều khiển hướng', pkg: 'DIP-20' },
      '448': { desc: 'Bộ thu phát bus 3 hướng 4-bit ngõ ra cực thu hở đảo và không đảo', pkg: 'DIP-20' },
      '449': { desc: '4 bộ thu phát bus có chân điều khiển hướng, ngõ ra thuận', pkg: 'DIP-20' },
      '465': { desc: 'Bộ đệm 8-bit, ngõ ra thuận 3 trạng thái', pkg: 'DIP-20' },
      '466': { desc: 'Bộ đệm 8-bit, ngõ ra đảo 3 trạng thái', pkg: 'DIP-20' },
      '467': { desc: 'Bộ đệm 8-bit, ngõ ra thuận 3 trạng thái', pkg: 'DIP-20' },
      '468': { desc: 'Bộ đệm 8-bit, ngõ ra đảo 3 trạng thái', pkg: 'DIP-20' },
      '540': { desc: 'Bộ đệm 8-bit đảo, ngõ ra 3 trạng thái', pkg: 'DIP-20' },
      '541': { desc: 'Bộ đệm Bus 8 đường chân thẳng hàng', pkg: 'DIP-20' },
      '544': { desc: 'Bộ thu phát bus có thanh ghi, ngõ ra 3 trạng thái', pkg: 'DIP-20' },
      '580': { desc: 'Bộ thu phát bus / chốt 8-bit, ngõ ra đảo 3 trạng thái', pkg: 'DIP-20' },
      '620': { desc: 'Bộ thu phát bus 8-bit, đảo, ngõ ra 3 trạng thái', pkg: 'DIP-20' },
      '621': { desc: 'Bộ thu phát bus 8-bit, không đảo, ngõ ra cực thu hở', pkg: 'DIP-20' },
      '622': { desc: 'Bộ thu phát bus 8-bit, đảo, ngõ ra cực thu hở', pkg: 'DIP-20' },
      '623': { desc: 'Bộ thu phát bus 8-bit, không đảo, ngõ ra 3 trạng thái', pkg: 'DIP-20' },
      '638': { desc: 'Bộ thu phát bus 8-bit, ngõ ra đảo 3 trạng thái', pkg: 'DIP-20' },
      '639': { desc: 'Bộ thu phát bus 8-bit, ngõ ra không đảo 3 trạng thái', pkg: 'DIP-20' },
      '640': { desc: 'Bộ thu phát Bus 8-bit đảo 2 chiều', pkg: 'DIP-20' },
      '641': { desc: 'Bộ thu phát bus 8-bit, ngõ ra không đảo cực thu hở', pkg: 'DIP-20' },
      '642': { desc: 'Bộ thu phát bus 8-bit, ngõ ra đảo cực thu hở', pkg: 'DIP-20' },
      '643': { desc: 'Bộ thu phát bus 8-bit ngõ ra 3 trạng thái kết hợp đảo và không đảo', pkg: 'DIP-20' },
      '644': { desc: 'Bộ thu phát bus 8-bit ngõ ra cực thu hở kết hợp đảo và không đảo', pkg: 'DIP-20' },
      '645': { desc: 'Bộ thu phát Bus 8-bit không đảo 2 chiều', pkg: 'DIP-20' },
      '651': { desc: 'Bộ thu phát bus / thanh ghi 8-bit, ngõ ra đảo 3 trạng thái', pkg: 'DIP-20' },
      '652': { desc: 'Bộ thu phát bus / thanh ghi 8-bit, ngõ ra không đảo 3 trạng thái', pkg: 'DIP-20' },
      '653': { desc: 'Bộ thu phát bus / thanh ghi 8-bit, ngõ ra đảo 3 trạng thái và cực thu hở', pkg: 'DIP-20' },
      '654': { desc: 'Bộ thu phát bus / thanh ghi 8-bit, ngõ ra không đảo 3 trạng thái và cực thu hở', pkg: 'DIP-20' },
      '658': { desc: 'Bộ thu phát bus 8-bit có bit chẵn lẻ, ngõ ra đảo', pkg: 'DIP-20' },
      '659': { desc: 'Bộ thu phát bus 8-bit có bit chẵn lẻ, ngõ ra không đảo', pkg: 'DIP-20' },
      '664': { desc: 'Bộ thu phát bus 8-bit có bit chẵn lẻ, ngõ ra đảo', pkg: 'DIP-20' },
      '665': { desc: 'Bộ thu phát bus 8-bit có bit chẵn lẻ, ngõ ra không đảo', pkg: 'DIP-20' },
      '740': { desc: 'Bộ đệm / lái đường truyền 8-bit, đảo, ngõ ra 3 trạng thái', pkg: 'DIP-20' },
      '741': { desc: 'Bộ đệm/lái đường truyền 8-bit không đảo ngõ ra 3 trạng thái, chân cho phép hỗn hợp', pkg: 'DIP-20' },
      '744': { desc: 'Bộ đệm / lái đường truyền 8-bit, không đảo, ngõ ra 3 trạng thái', pkg: 'DIP-20' },
      '795': { desc: 'Bộ đệm 8-bit, ngõ ra 3 trạng thái', pkg: 'DIP-20' },
      '796': { desc: 'Bộ đệm 8-bit, ngõ ra 3 trạng thái', pkg: 'DIP-20' },
      '797': { desc: 'Bộ đệm 8-bit, ngõ ra 3 trạng thái', pkg: 'DIP-20' },
      '798': { desc: 'Bộ đệm 8-bit, ngõ ra 3 trạng thái', pkg: 'DIP-20' },
      '901': { desc: '6 bộ đệm đảo TTL', pkg: 'DIP-14' },
      '902': { desc: '6 bộ đệm không đảo TTL', pkg: 'DIP-14' },
      '903': { desc: '6 bộ đệm đảo CMOS', pkg: 'DIP-14' },
      '904': { desc: '6 bộ đệm không đảo CMOS', pkg: 'DIP-14' },
      '906': { desc: '6 bộ đệm kênh N cực máng hở (open-drain)', pkg: 'DIP-14' },
      '907': { desc: '6 bộ đệm kênh P cực máng hở (open-drain)', pkg: 'DIP-14' },
      '941': { desc: 'Bộ đệm thu/phát và lái đường truyền bus 8-bit', pkg: 'DIP-20' },
      '1005': { desc: '6 bộ đệm đảo, ngõ ra cực thu hở', pkg: 'DIP-14' },
      '1035': { desc: '6 bộ đệm không đảo, ngõ ra cực thu hở', pkg: 'DIP-14' },
      '2961': { desc: 'Bộ đệm bus sửa lỗi EDAC, ngõ ra đảo', pkg: 'DIP-14' },
      '2962': { desc: 'Bộ đệm bus sửa lỗi EDAC, ngõ ra không đảo', pkg: 'DIP-14' },
      '4049': { desc: '6 bộ đệm đảo', pkg: 'DIP-14' },
      '4050': { desc: '6 bộ đệm / chuyển mức logic (không đảo)', pkg: 'DIP-14' },
      '7007': { desc: '6 bộ đệm', pkg: 'DIP-14' },
      '7014': { desc: '6 bộ đệm không đảo Schmitt Trigger', pkg: 'DIP-14' },
      '80': { desc: 'Bộ cộng đầy đủ có cổng điều khiển', pkg: 'DIP-14' },
      '82': { desc: 'Bộ cộng đầy đủ nhị phân 2-bit', pkg: 'DIP-14' },
      '83': { desc: 'Bộ cộng nhị phân 4-bit có nhớ', pkg: 'DIP-16' },
      '85': { desc: 'Bộ so sánh độ lớn nhị phân 4-bit', pkg: 'DIP-16' },
      '97': { desc: 'Bộ nhân tần số xung nhị phân 6-bit đồng bộ', pkg: 'DIP-14' },
      '167': { desc: 'Bộ nhân tần số xung thập phân đồng bộ', pkg: 'DIP-14' },
      '180': { desc: 'Bộ tạo / kiểm tra bit chẵn lẻ 9-bit', pkg: 'DIP-14' },
      '181': { desc: 'Khối số học logic ALU 4-bit', pkg: 'DIP-24' },
      '183': { desc: 'Bộ cộng đầy đủ lưu bit nhớ kép (Carry-Save)', pkg: 'DIP-14' },
      '261': { desc: 'Bộ nhân nhị phân song song 2-bit x 4-bit', pkg: 'DIP-16' },
      '274': { desc: 'Bộ nhân nhị phân 4-bit x 4-bit', pkg: 'DIP-16' },
      '280': { desc: 'Bộ kiểm tra / tạo bit chẵn lẻ 9-bit', pkg: 'DIP-14' },
      '283': { desc: 'Bộ cộng nhị phân 4-bit tốc độ cao', pkg: 'DIP-16' },
      '284': { desc: 'Bộ nhân nhị phân song song 4-bit x 4-bit (4 bit thấp của tích)', pkg: 'DIP-16' },
      '285': { desc: 'Bộ nhân nhị phân song song 4-bit x 4-bit (4 bit cao của tích)', pkg: 'DIP-16' },
      '286': { desc: 'Bộ tạo/kiểm tra bit chẵn lẻ 9-bit kèm cổng I/O đệm bus', pkg: 'DIP-14' },
      '381': { desc: 'Khối số học logic (ALU) / tạo hàm 4-bit có ngõ ra Generate và Propagate', pkg: 'DIP-16' },
      '382': { desc: 'Khối số học logic (ALU) / tạo hàm 4-bit có ngõ ra nhớ gợn và tràn số', pkg: 'DIP-16' },
      '384': { desc: 'Bộ nhân bù hai 8-bit x 1-bit', pkg: 'DIP-20' },
      '385': { desc: '4 bộ cộng/trừ 4-bit', pkg: 'DIP-16' },
      '408': { desc: 'Mạng kiểm tra chẵn lẻ 8-bit', pkg: 'DIP-20' },
      '456': { desc: 'Bộ cộng số thập phân mã nhị phân tự nhiên (NBCD)', pkg: 'DIP-16' },
      '518': { desc: 'Bộ so sánh 8-bit ngõ ra cực thu hở, có trở kéo lên ngõ vào', pkg: 'DIP-20' },
      '519': { desc: 'Bộ so sánh 8-bit, ngõ ra cực thu hở', pkg: 'DIP-20' },
      '520': { desc: 'Bộ so sánh 8-bit ngõ ra đẩy kéo (totem-pole) đảo, có trở kéo lên ngõ vào', pkg: 'DIP-20' },
      '521': { desc: 'Bộ so sánh 8-bit ngõ ra đẩy kéo (totem-pole) đảo', pkg: 'DIP-20' },
      '522': { desc: 'Bộ so sánh 8-bit ngõ ra cực thu hở đảo, có trở kéo lên ở ngõ vào', pkg: 'DIP-20' },
      '526': { desc: 'Bộ so sánh đồng nhất lập trình bằng cầu chì 16-bit', pkg: 'DIP-16' },
      '527': { desc: 'Bộ so sánh đồng nhất lập trình cầu chì 8-bit + bộ so sánh 4-bit thông thường', pkg: 'DIP-20' },
      '528': { desc: 'Bộ so sánh đồng nhất lập trình bằng cầu chì 12-bit', pkg: 'DIP-14' },
      '558': { desc: 'Bộ nhân 8-bit x 8-bit, ngõ ra 3 trạng thái', pkg: 'DIP-20' },
      '677': { desc: 'Bộ so sánh địa chỉ 16-bit, có chân cho phép (Enable)', pkg: 'DIP-16' },
      '678': { desc: 'Bộ so sánh địa chỉ 16-bit, có mạch chốt', pkg: 'DIP-16' },
      '679': { desc: 'Bộ so sánh địa chỉ 12-bit, có mạch chốt', pkg: 'DIP-14' },
      '680': { desc: 'Bộ so sánh địa chỉ 12-bit, có chân cho phép (Enable)', pkg: 'DIP-14' },
      '682': { desc: 'Bộ so sánh độ lớn 8-bit', pkg: 'DIP-20' },
      '683': { desc: 'Bộ so sánh độ lớn 8-bit, ngõ ra cực thu hở', pkg: 'DIP-20' },
      '684': { desc: 'Bộ so sánh độ lớn 8-bit', pkg: 'DIP-20' },
      '685': { desc: 'Bộ so sánh độ lớn 8-bit, ngõ ra cực thu hở', pkg: 'DIP-20' },
      '686': { desc: 'Bộ so sánh độ lớn 8-bit, có chân cho phép (Enable)', pkg: 'DIP-20' },
      '687': { desc: 'Bộ so sánh độ lớn 8-bit, có chân cho phép (Enable)', pkg: 'DIP-20' },
      '688': { desc: 'Bộ so sánh đẳng thức (bằng nhau) 8-bit', pkg: 'DIP-20' },
      '689': { desc: 'Bộ so sánh độ lớn 8-bit, ngõ ra cực thu hở', pkg: 'DIP-20' },
      '881': { desc: 'Khối số học logic (ALU)', pkg: 'DIP-14' },
      '909': { desc: 'Bộ so sánh điện áp 4 kênh', pkg: 'DIP-14' },
      '932': { desc: 'Bộ so sánh pha', pkg: 'DIP-14' },
      '933': { desc: 'Bộ so sánh bus địa chỉ', pkg: 'DIP-14' },
      '13': { desc: '2 cổng NAND 4 ngõ vào kích Schmitt', pkg: 'DIP-14' },
      '14': { desc: '6 cổng đảo Schmitt Trigger lọc nhiễu', pkg: 'DIP-14' },
      '18': { desc: '2 cổng NAND 4 ngõ vào kích Schmitt Trigger', pkg: 'DIP-14' },
      '19': { desc: '6 cổng đảo Schmitt Trigger', pkg: 'DIP-14' },
      '24': { desc: '4 cổng NAND 2 ngõ vào có ngõ vào thu đường truyền kích Schmitt Trigger', pkg: 'DIP-14' },
      '121': { desc: 'Bộ tạo xung đơn ổn (One-Shot Timer)', pkg: 'DIP-14' },
      '122': { desc: 'Bộ tạo xung đơn ổn kích lại được có Clear', pkg: 'DIP-14' },
      '123': { desc: 'Bộ tạo xung đơn ổn kép kích lại được', pkg: 'DIP-16' },
      '124': { desc: '2 bộ dao động điều khiển bằng điện áp (VCO)', pkg: 'DIP-14' },
      '132': { desc: '4 cổng NAND 2 ngõ vào Schmitt Trigger', pkg: 'DIP-14' },
      '221': { desc: 'Bộ tạo xung đơn ổn kép ngõ vào Schmitt', pkg: 'DIP-16' },
      '232': { desc: '4 cổng NOR kích Schmitt Trigger', pkg: 'DIP-14' },
      '320': { desc: 'Bộ dao động điều khiển bằng thạch anh', pkg: 'DIP-14' },
      '321': { desc: 'Bộ dao động thạch anh có ngõ ra chia tần F/2 và F/4', pkg: 'DIP-14' },
      '324': { desc: 'Bộ dao động điều khiển điện áp (VCO) hoặc điều khiển thạch anh', pkg: 'DIP-14' },
      '422': { desc: 'Mạch đơn ổn kích lại được (monostable) 2 ngõ vào', pkg: 'DIP-14' },
      '423': { desc: '2 mạch đa hài đơn ổn kích lại được', pkg: 'DIP-14' },
      '618': { desc: 'Cổng NAND kích Schmitt Trigger ngõ ra đẩy kéo (totem-pole)', pkg: 'DIP-14' },
      '619': { desc: 'Cổng đảo Schmitt Trigger ngõ ra đẩy kéo (totem-pole)', pkg: 'DIP-14' },
      '624': { desc: 'Bộ dao động VCO có chân cho phép, chỉnh dải tần và ngõ ra 2 pha', pkg: 'DIP-14' },
      '625': { desc: '2 bộ dao động điều khiển điện áp (VCO) có ngõ ra 2 pha', pkg: 'DIP-14' },
      '626': { desc: '2 bộ dao động điều khiển điện áp (VCO) có chân cho phép, ngõ ra 2 pha', pkg: 'DIP-14' },
      '627': { desc: '2 bộ dao động điều khiển bằng điện áp (VCO)', pkg: 'DIP-14' },
      '628': { desc: 'Bộ dao động VCO có chân cho phép, chỉnh dải, bù nhiệt ngoài và ngõ ra 2 pha', pkg: 'DIP-14' },
      '629': { desc: '2 bộ dao động điều khiển bằng điện áp (VCO) có chân cho phép và chỉnh dải tần', pkg: 'DIP-14' },
      '724': { desc: 'Mạch đa hài điều khiển bằng điện áp', pkg: 'DIP-14' },
      '914': { desc: '6 cổng Schmitt Trigger mở rộng dải điện áp ngõ vào', pkg: 'DIP-14' },
      '4046': { desc: 'Vòng khóa pha (PLL) và bộ dao động VCO', pkg: 'DIP-14' },
      '4538': { desc: '2 mạch đa hài đơn ổn chính xác cao kích lại được', pkg: 'DIP-14' }
    };

    const EXACT_IC_KNOWLEDGE = {
      // Drivers & Transistor Arrays
      'ULN2803': { desc: 'Mảng 8 transistor Darlington công suất kéo relay/động cơ 50V 500mA', pkg: 'DIP-18', cat: 'Công suất', pinout: 'https://upload.wikimedia.org/wikipedia/commons/thumb/5/5e/ULN2803_pinout.svg/500px-ULN2803_pinout.svg.png' },
      'ULN2003': { desc: 'Mảng 7 transistor Darlington công suất kéo relay/stepper 50V 500mA', pkg: 'DIP-16', cat: 'Công suất', pinout: 'https://upload.wikimedia.org/wikipedia/commons/thumb/6/60/ULN2003A_Pinout.svg/500px-ULN2003A_Pinout.svg.png' },
      'L293D': { desc: 'IC cầu H đôi điều khiển động cơ DC / Stepper có diode dập xung', pkg: 'DIP-16', cat: 'Công suất', pinout: 'https://upload.wikimedia.org/wikipedia/commons/thumb/9/91/L293D_Pinout.svg/500px-L293D_Pinout.svg.png' },
      'L298N': { desc: 'IC cầu H đôi công suất lớn điều khiển 2 động cơ DC (Dual Full-Bridge 2A)', pkg: 'Multiwatt-15', cat: 'Công suất' },
      'A4988': { desc: 'Module điều khiển động cơ bước vi bước vi sai (Microstepping Driver)', pkg: 'Module', cat: 'Công suất' },
      'DRV8825': { desc: 'Module điều khiển động cơ bước dòng cao tới 2.5A vi bước 1/32', pkg: 'Module', cat: 'Công suất' },

      // Comprehensive Analog / Op-Amp IC Knowledge Base (120+ ICs with Sub-Catalogs)
      'LM358': {"desc": "Bộ khuếch đại thuật toán kép nguồn đơn 3V-32V (Dual Op-Amp)", "pkg": "DIP-8", "cat": "Analog / Op-Amp", "subCat": "Op-Amp Đa Dụng", "pinout": "https://upload.wikimedia.org/wikipedia/commons/thumb/5/5a/LM358_pinout.svg/500px-LM358_pinout.svg.png"},
      'LM358N': {"desc": "Bộ khuếch đại thuật toán kép nguồn đơn 3V-32V (Dual Op-Amp DIP-8)", "pkg": "DIP-8", "cat": "Analog / Op-Amp", "subCat": "Op-Amp Đa Dụng", "pinout": "https://upload.wikimedia.org/wikipedia/commons/thumb/5/5a/LM358_pinout.svg/500px-LM358_pinout.svg.png"},
      'LM358P': {"desc": "Op-Amp kép đa dụng chuẩn Texas Instruments (DIP-8)", "pkg": "DIP-8", "cat": "Analog / Op-Amp", "subCat": "Op-Amp Đa Dụng", "pinout": "https://upload.wikimedia.org/wikipedia/commons/thumb/5/5a/LM358_pinout.svg/500px-LM358_pinout.svg.png"},
      'LM324': {"desc": "Bộ khuếch đại thuật toán 4 kênh nguồn đơn đa dụng (Quad Op-Amp)", "pkg": "DIP-14", "cat": "Analog / Op-Amp", "subCat": "Op-Amp Đa Dụng", "pinout": "https://upload.wikimedia.org/wikipedia/commons/thumb/0/01/LM324_pinout.svg/500px-LM324_pinout.svg.png"},
      'LM324N': {"desc": "Op-Amp 4 kênh công suất thấp nguồn đơn 3V-32V", "pkg": "DIP-14", "cat": "Analog / Op-Amp", "subCat": "Op-Amp Đa Dụng", "pinout": "https://upload.wikimedia.org/wikipedia/commons/thumb/0/01/LM324_pinout.svg/500px-LM324_pinout.svg.png"},
      'UA741': {"desc": "Op-Amp kinh điển 1 kênh đa dụng có chân bù điện áp Offset (Single Op-Amp)", "pkg": "DIP-8", "cat": "Analog / Op-Amp", "subCat": "Op-Amp Đa Dụng", "pinout": "https://upload.wikimedia.org/wikipedia/commons/thumb/6/67/741_Op-amp_pinout.svg/500px-741_Op-amp_pinout.svg.png"},
      'LM741': {"desc": "Op-Amp kinh điển 1 kênh bảo vệ quá tải ngõ vào và ngõ ra (Single Op-Amp)", "pkg": "DIP-8", "cat": "Analog / Op-Amp", "subCat": "Op-Amp Đa Dụng", "pinout": "https://upload.wikimedia.org/wikipedia/commons/thumb/6/67/741_Op-amp_pinout.svg/500px-741_Op-amp_pinout.svg.png"},
      'RC4558': {"desc": "Op-Amp kép tiền khuếch đại âm thanh và tín hiệu đa dụng băng thông 3MHz", "pkg": "DIP-8", "cat": "Analog / Op-Amp", "subCat": "Op-Amp Đa Dụng"},
      'MC1458': {"desc": "Op-Amp kép đa dụng tích hợp bù tần số nội chống dao động tự kích", "pkg": "DIP-8", "cat": "Analog / Op-Amp", "subCat": "Op-Amp Đa Dụng"},
      'NJM4558': {"desc": "Op-Amp kép độ lợi cao xử lý âm thanh và tín hiệu analog phổ biến", "pkg": "DIP-8", "cat": "Analog / Op-Amp", "subCat": "Op-Amp Đa Dụng"},
      'LM301': {"desc": "Op-Amp đa dụng có chân bù tần số rời cho phép tùy biến tốc độ đáp ứng", "pkg": "DIP-8", "cat": "Analog / Op-Amp", "subCat": "Op-Amp Đa Dụng"},
      'LM301A': {"desc": "Op-Amp đa dụng chính xác dải áp hoạt động tới ±18V", "pkg": "DIP-8", "cat": "Analog / Op-Amp", "subCat": "Op-Amp Đa Dụng"},
      'LF351': {"desc": "Op-Amp đơn ngõ vào JFET tốc độ cao băng thông rộng trở kháng vào 10^12 Ω", "pkg": "DIP-8", "cat": "Analog / Op-Amp", "subCat": "Op-Amp Đa Dụng"},
      'LF353': {"desc": "Op-Amp kép ngõ vào JFET băng thông 4MHz tốc độ quét 13V/µs", "pkg": "DIP-8", "cat": "Analog / Op-Amp", "subCat": "Op-Amp Đa Dụng"},
      'LF356': {"desc": "Op-Amp ngõ vào JFET đáp ứng cực nhanh, thời gian xác lập siêu ngắn", "pkg": "DIP-8", "cat": "Analog / Op-Amp", "subCat": "Op-Amp Đa Dụng"},
      'CA3140': {"desc": "Op-Amp ngõ vào BiMOS MOSFET trở kháng siêu cao 1.5TΩ dòng vào cực nhỏ 10pA", "pkg": "DIP-8", "cat": "Analog / Op-Amp", "subCat": "Op-Amp Đa Dụng"},
      'CA3140E': {"desc": "Op-Amp BiMOS kết hợp ngõ vào MOSFET và ngõ ra Bipolar", "pkg": "DIP-8", "cat": "Analog / Op-Amp", "subCat": "Op-Amp Đa Dụng"},
      'CA3130': {"desc": "Op-Amp ngõ vào BiMOS ngõ ra CMOS Rail-to-Rail kéo áp sát nguồn", "pkg": "DIP-8", "cat": "Analog / Op-Amp", "subCat": "Op-Amp Đa Dụng"},
      'LM258': {"desc": "Op-Amp kép tiêu chuẩn công nghiệp dải nhiệt -25°C đến 85°C", "pkg": "DIP-8", "cat": "Analog / Op-Amp", "subCat": "Op-Amp Đa Dụng"},
      'LM2902': {"desc": "Op-Amp 4 kênh chuẩn công nghiệp và ô tô nhiệt độ -40°C đến 125°C", "pkg": "DIP-14", "cat": "Analog / Op-Amp", "subCat": "Op-Amp Đa Dụng"},
      'TL071': {"desc": "Op-Amp đơn ngõ vào JFET âm thanh độ nhiễu thấp (Low-Noise JFET Op-Amp)", "pkg": "DIP-8", "cat": "Analog / Op-Amp", "subCat": "Op-Amp JFET & Âm Thanh"},
      'TL072': {"desc": "Op-Amp kép ngõ vào JFET âm thanh độ méo hài thấp (Dual Low-Noise Audio Op-Amp)", "pkg": "DIP-8", "cat": "Analog / Op-Amp", "subCat": "Op-Amp JFET & Âm Thanh", "pinout": "https://upload.wikimedia.org/wikipedia/commons/thumb/5/5a/LM358_pinout.svg/500px-LM358_pinout.svg.png"},
      'TL072CP': {"desc": "Op-Amp kép âm thanh ngõ vào JFET độ nhiễu thấp đa dụng (DIP-8)", "pkg": "DIP-8", "cat": "Analog / Op-Amp", "subCat": "Op-Amp JFET & Âm Thanh"},
      'TL074': {"desc": "Op-Amp 4 kênh ngõ vào JFET âm thanh chất lượng cao (Quad Low-Noise Audio Op-Amp)", "pkg": "DIP-14", "cat": "Analog / Op-Amp", "subCat": "Op-Amp JFET & Âm Thanh", "pinout": "https://upload.wikimedia.org/wikipedia/commons/thumb/0/01/LM324_pinout.svg/500px-LM324_pinout.svg.png"},
      'TL074CN': {"desc": "Op-Amp 4 kênh âm thanh ngõ vào JFET độ nhiễu thấp, trung thực cao", "pkg": "DIP-14", "cat": "Analog / Op-Amp", "subCat": "Op-Amp JFET & Âm Thanh"},
      'TL081': {"desc": "Op-Amp đơn JFET tốc độ cao trở kháng vào cao (Wide Bandwidth JFET Op-Amp)", "pkg": "DIP-8", "cat": "Analog / Op-Amp", "subCat": "Op-Amp JFET & Âm Thanh"},
      'TL082': {"desc": "Op-Amp kép ngõ vào JFET tốc độ đáp ứng cao 13V/µs (Dual JFET Op-Amp)", "pkg": "DIP-8", "cat": "Analog / Op-Amp", "subCat": "Op-Amp JFET & Âm Thanh", "pinout": "https://upload.wikimedia.org/wikipedia/commons/thumb/5/5a/LM358_pinout.svg/500px-LM358_pinout.svg.png"},
      'TL084': {"desc": "Op-Amp 4 kênh ngõ vào JFET đa dụng chất lượng cao (Quad JFET Op-Amp)", "pkg": "DIP-14", "cat": "Analog / Op-Amp", "subCat": "Op-Amp JFET & Âm Thanh"},
      'TL061': {"desc": "Op-Amp đơn ngõ vào JFET tiêu thụ dòng siêu thấp Low-Power 200µA", "pkg": "DIP-8", "cat": "Analog / Op-Amp", "subCat": "Op-Amp JFET & Âm Thanh"},
      'TL062': {"desc": "Op-Amp kép JFET tiêu thụ dòng siêu thấp Low-Power cho thiết bị dùng pin", "pkg": "DIP-8", "cat": "Analog / Op-Amp", "subCat": "Op-Amp JFET & Âm Thanh"},
      'TL064': {"desc": "Op-Amp 4 kênh JFET tiêu thụ dòng siêu thấp Low-Power", "pkg": "DIP-14", "cat": "Analog / Op-Amp", "subCat": "Op-Amp JFET & Âm Thanh"},
      'NE5532': {"desc": "Op-Amp kép âm thanh Hi-Fi độ ồn siêu thấp 5nV/√Hz chuyên mạch Pre-Amp (Dual Audio Op-Amp)", "pkg": "DIP-8", "cat": "Analog / Op-Amp", "subCat": "Op-Amp JFET & Âm Thanh", "pinout": "https://upload.wikimedia.org/wikipedia/commons/thumb/5/5a/LM358_pinout.svg/500px-LM358_pinout.svg.png"},
      'NE5532P': {"desc": "Op-Amp kép âm thanh hiệu năng cao độ ồn thấp chuyên pre-amp Hi-Fi", "pkg": "DIP-8", "cat": "Analog / Op-Amp", "subCat": "Op-Amp JFET & Âm Thanh"},
      'NE5534': {"desc": "Op-Amp đơn âm thanh chất lượng phòng thu băng thông 10MHz độ ồn cực thấp 3.5nV/√Hz", "pkg": "DIP-8", "cat": "Analog / Op-Amp", "subCat": "Op-Amp JFET & Âm Thanh"},
      'OPA2134': {"desc": "Op-Amp kép âm thanh cao cấp SoundPlus méo hài cực thấp 0.00008% (Burr-Brown)", "pkg": "DIP-8", "cat": "Analog / Op-Amp", "subCat": "Op-Amp JFET & Âm Thanh"},
      'OPA2134PA': {"desc": "Op-Amp âm thanh hiệu năng cao ngõ vào FET của Burr-Brown", "pkg": "DIP-8", "cat": "Analog / Op-Amp", "subCat": "Op-Amp JFET & Âm Thanh"},
      'OPA134': {"desc": "Op-Amp đơn âm thanh cao cấp SoundPlus méo cực thấp ngõ vào FET (Burr-Brown)", "pkg": "DIP-8", "cat": "Analog / Op-Amp", "subCat": "Op-Amp JFET & Âm Thanh"},
      'OPA2604': {"desc": "Op-Amp kép âm thanh FET-Input điện áp cao ±24V chất âm analog ấm áp", "pkg": "DIP-8", "cat": "Analog / Op-Amp", "subCat": "Op-Amp JFET & Âm Thanh"},
      'LM833': {"desc": "Op-Amp kép âm thanh độ ồn thấp tối ưu cho tiền khuếch đại và mixer", "pkg": "DIP-8", "cat": "Analog / Op-Amp", "subCat": "Op-Amp JFET & Âm Thanh"},
      'LM833N': {"desc": "Op-Amp kép âm thanh băng thông 15MHz tốc độ quét 7V/µs", "pkg": "DIP-8", "cat": "Analog / Op-Amp", "subCat": "Op-Amp JFET & Âm Thanh"},
      'MUSES02': {"desc": "Op-Amp kép âm thanh Hi-End cao cấp cấu trúc đồng khử oxy OFC của hãng JRC", "pkg": "DIP-8", "cat": "Analog / Op-Amp", "subCat": "Op-Amp JFET & Âm Thanh"},
      'AD712': {"desc": "Op-Amp kép BiFET tốc độ cao chính xác cho âm thanh băng thông 4MHz", "pkg": "DIP-8", "cat": "Analog / Op-Amp", "subCat": "Op-Amp JFET & Âm Thanh"},
      'OPA1612': {"desc": "Op-Amp kép âm thanh Bipolar SoundPlus siêu tĩnh, độ méo siêu nhỏ cho DAC/Audio", "pkg": "SOIC-8 / Module", "cat": "Analog / Op-Amp", "subCat": "Op-Amp JFET & Âm Thanh"},
      'OPA627': {"desc": "Op-Amp đơn High-Speed Difet âm thanh đỉnh cao băng thông 16MHz tốc độ 55V/µs", "pkg": "DIP-8", "cat": "Analog / Op-Amp", "subCat": "Op-Amp JFET & Âm Thanh"},
      'OP07': {"desc": "Op-Amp độ chính xác cao bù điện áp siêu thấp 75µV trôi nhiệt cực nhỏ (Ultra-Low Offset)", "pkg": "DIP-8", "cat": "Analog / Op-Amp", "subCat": "Op-Amp Chính Xác & Đo Lường"},
      'OP07CP': {"desc": "Op-Amp chính xác điện áp lệch (Offset) cực thấp 75µV, độ ổn định cao", "pkg": "DIP-8", "cat": "Analog / Op-Amp", "subCat": "Op-Amp Chính Xác & Đo Lường"},
      'OP27': {"desc": "Op-Amp chính xác tốc độ cao độ ồn siêu thấp 3nV/√Hz cho đo lường chuẩn", "pkg": "DIP-8", "cat": "Analog / Op-Amp", "subCat": "Op-Amp Chính Xác & Đo Lường"},
      'OP37': {"desc": "Op-Amp chính xác tốc độ quét cực nhanh 17V/µs băng thông 63MHz (độ lợi > 5)", "pkg": "DIP-8", "cat": "Analog / Op-Amp", "subCat": "Op-Amp Chính Xác & Đo Lường"},
      'OP77': {"desc": "Op-Amp đo lường độ chính xác cao trôi nhiệt cực thấp 0.3µV/°C CMRR 120dB", "pkg": "DIP-8", "cat": "Analog / Op-Amp", "subCat": "Op-Amp Chính Xác & Đo Lường"},
      'OP177': {"desc": "Op-Amp đo lường chuẩn tham chiếu Offset cực đại 10µV trôi nhiệt 0.1µV/°C", "pkg": "DIP-8", "cat": "Analog / Op-Amp", "subCat": "Op-Amp Chính Xác & Đo Lường"},
      'AD620': {"desc": "IC khuếch đại đo lường Instrumentation Amp chỉnh độ lợi 1-10000 bằng 1 điện trở Rg", "pkg": "DIP-8", "cat": "Analog / Op-Amp", "subCat": "Op-Amp Chính Xác & Đo Lường"},
      'AD620AN': {"desc": "IC khuếch đại đo lường tiết kiệm điện đo cảm biến Loadcell/Y tế", "pkg": "DIP-8", "cat": "Analog / Op-Amp", "subCat": "Op-Amp Chính Xác & Đo Lường"},
      'INA128': {"desc": "IC khuếch đại đo lường độ chính xác cao CMRR 120dB của Burr-Brown", "pkg": "DIP-8", "cat": "Analog / Op-Amp", "subCat": "Op-Amp Chính Xác & Đo Lường"},
      'INA128P': {"desc": "IC khuếch đại đo lường chính xác công suất thấp chỉnh độ lợi 1 đến 10000", "pkg": "DIP-8", "cat": "Analog / Op-Amp", "subCat": "Op-Amp Chính Xác & Đo Lường"},
      'INA129': {"desc": "IC khuếch đại đo lường cảm biến cầu biến dạng Loadcell/Cặp nhiệt điện", "pkg": "DIP-8", "cat": "Analog / Op-Amp", "subCat": "Op-Amp Chính Xác & Đo Lường"},
      'INA126': {"desc": "IC khuếch đại đo lường nguồn đơn vi công suất 175µA dải áp 2.7V - 36V", "pkg": "DIP-8", "cat": "Analog / Op-Amp", "subCat": "Op-Amp Chính Xác & Đo Lường"},
      'ICL7650': {"desc": "Op-Amp tự động triệt tiêu điện áp lệch Chopper-Stabilized không trôi áp theo nhiệt", "pkg": "DIP-8", "cat": "Analog / Op-Amp", "subCat": "Op-Amp Chính Xác & Đo Lường"},
      'LTC1050': {"desc": "Op-Amp chính xác không trôi nhiệt (Zero-Drift) ổn định băm xung tích hợp tụ nội", "pkg": "DIP-8", "cat": "Analog / Op-Amp", "subCat": "Op-Amp Chính Xác & Đo Lường"},
      'LT1028': {"desc": "Op-Amp độ ồn nhỏ nhất thế giới 0.85nV/√Hz cho máy đo siêu âm và hạt nhân", "pkg": "DIP-8", "cat": "Analog / Op-Amp", "subCat": "Op-Amp Chính Xác & Đo Lường"},
      'AD524': {"desc": "IC khuếch đại đo lường lập trình được hệ số khuếch đại G=1, 10, 100, 1000 bằng chân ghim", "pkg": "DIP-16", "cat": "Analog / Op-Amp", "subCat": "Op-Amp Chính Xác & Đo Lường"},
      'MCP6001': {"desc": "Op-Amp đơn Rail-to-Rail nguồn thấp 1.8V-6V dòng tiêu thụ 100µA (SOT-23-5)", "pkg": "SOT-23-5", "cat": "Analog / Op-Amp", "subCat": "Op-Amp Rail-to-Rail & Nguồn Đơn"},
      'MCP6002': {"desc": "Op-Amp kép Rail-to-Rail ngõ vào & ngõ ra nguồn thấp 1.8V-6.0V tiết kiệm điện", "pkg": "DIP-8", "cat": "Analog / Op-Amp", "subCat": "Op-Amp Rail-to-Rail & Nguồn Đơn"},
      'MCP6002-I/P': {"desc": "Op-Amp kép đa dụng Rail-to-Rail vào/ra nguồn 1.8V-6V (DIP-8)", "pkg": "DIP-8", "cat": "Analog / Op-Amp", "subCat": "Op-Amp Rail-to-Rail & Nguồn Đơn"},
      'MCP6004': {"desc": "Op-Amp 4 kênh Rail-to-Rail nguồn đơn tối ưu cho Vi điều khiển/Arduino 3.3V/5V", "pkg": "DIP-14", "cat": "Analog / Op-Amp", "subCat": "Op-Amp Rail-to-Rail & Nguồn Đơn"},
      'MCP601': {"desc": "Op-Amp đơn Rail-to-Rail ngõ ra 2.8MHz có chân bù áp Offset", "pkg": "DIP-8", "cat": "Analog / Op-Amp", "subCat": "Op-Amp Rail-to-Rail & Nguồn Đơn"},
      'MCP602': {"desc": "Op-Amp kép Rail-to-Rail tốc độ cao 2.8MHz nguồn đơn (2.7V - 6.0V)", "pkg": "DIP-8", "cat": "Analog / Op-Amp", "subCat": "Op-Amp Rail-to-Rail & Nguồn Đơn"},
      'LMC6482': {"desc": "Op-Amp CMOS kép Rail-to-Rail vào/ra dải áp rộng 3V - 15V", "pkg": "DIP-8", "cat": "Analog / Op-Amp", "subCat": "Op-Amp Rail-to-Rail & Nguồn Đơn"},
      'LMC6484': {"desc": "Op-Amp CMOS 4 kênh Rail-to-Rail vào/ra hoạt động từ nguồn 3V", "pkg": "DIP-14", "cat": "Analog / Op-Amp", "subCat": "Op-Amp Rail-to-Rail & Nguồn Đơn"},
      'LMC662': {"desc": "Op-Amp CMOS kép dòng vào siêu nhỏ cỡ pA, trở kháng 10^12 Ω", "pkg": "DIP-8", "cat": "Analog / Op-Amp", "subCat": "Op-Amp Rail-to-Rail & Nguồn Đơn"},
      'OPA340': {"desc": "Op-Amp đơn MicroAmplifier Rail-to-Rail tốc độ cao 5.5MHz nguồn đơn 2.5V-5.5V", "pkg": "DIP-8", "cat": "Analog / Op-Amp", "subCat": "Op-Amp Rail-to-Rail & Nguồn Đơn"},
      'OPA2340': {"desc": "Op-Amp CMOS kép Rail-to-Rail tốc độ cao 5.5MHz tối ưu cho ADC vi điều khiển", "pkg": "DIP-8", "cat": "Analog / Op-Amp", "subCat": "Op-Amp Rail-to-Rail & Nguồn Đơn"},
      'AD822': {"desc": "Op-Amp kép ngõ vào FET Rail-to-Rail chính xác cao nguồn đơn 5V hoặc đôi ±15V", "pkg": "DIP-8", "cat": "Analog / Op-Amp", "subCat": "Op-Amp Rail-to-Rail & Nguồn Đơn"},
      'AD823': {"desc": "Op-Amp kép FET Rail-to-Rail 16MHz tốc độ cao kéo tải điện dung lớn", "pkg": "DIP-8", "cat": "Analog / Op-Amp", "subCat": "Op-Amp Rail-to-Rail & Nguồn Đơn"},
      'AD8606': {"desc": "Op-Amp chính xác độ ồn thấp Rail-to-Rail vào/ra nguồn 2.7V - 5.5V", "pkg": "SOP-8", "cat": "Analog / Op-Amp", "subCat": "Op-Amp Rail-to-Rail & Nguồn Đơn"},
      'TS922': {"desc": "Op-Amp kép Rail-to-Rail dòng ra lớn 80mA kéo loa nhỏ/tai nghe trực tiếp", "pkg": "DIP-8", "cat": "Analog / Op-Amp", "subCat": "Op-Amp Rail-to-Rail & Nguồn Đơn"},
      'LM393': {"desc": "Bộ so sánh điện áp kép nguồn đơn ngõ ra cực thu hở (Dual Voltage Comparator)", "pkg": "DIP-8", "cat": "Analog / Op-Amp", "subCat": "Bộ So Sánh Điện Áp", "pinout": "https://upload.wikimedia.org/wikipedia/commons/thumb/5/5a/LM358_pinout.svg/500px-LM358_pinout.svg.png"},
      'LM393P': {"desc": "Bộ so sánh vi sai kép ngõ ra cực thu hở kéo mức logic dễ dàng", "pkg": "DIP-8", "cat": "Analog / Op-Amp", "subCat": "Bộ So Sánh Điện Áp"},
      'LM339': {"desc": "Bộ so sánh điện áp 4 kênh nguồn đơn ngõ ra cực thu hở (Quad Comparator)", "pkg": "DIP-14", "cat": "Analog / Op-Amp", "subCat": "Bộ So Sánh Điện Áp", "pinout": "https://upload.wikimedia.org/wikipedia/commons/thumb/0/01/LM324_pinout.svg/500px-LM324_pinout.svg.png"},
      'LM339N': {"desc": "Bộ so sánh vi sai 4 kênh độc lập dải áp 2V đến 36V", "pkg": "DIP-14", "cat": "Analog / Op-Amp", "subCat": "Bộ So Sánh Điện Áp"},
      'LM311': {"desc": "Bộ so sánh điện áp tốc độ cao có ngõ ra kéo tải trực tiếp 50mA kèm chân Strobe", "pkg": "DIP-8", "cat": "Analog / Op-Amp", "subCat": "Bộ So Sánh Điện Áp"},
      'LM311P': {"desc": "Bộ so sánh điện áp tốc độ cao ngõ ra transistor hở kéo tải relay/LED trực tiếp", "pkg": "DIP-8", "cat": "Analog / Op-Amp", "subCat": "Bộ So Sánh Điện Áp"},
      'LM2903': {"desc": "Bộ so sánh điện áp kép chuẩn nhiệt độ công nghiệp -40°C đến 125°C", "pkg": "DIP-8", "cat": "Analog / Op-Amp", "subCat": "Bộ So Sánh Điện Áp"},
      'LM2901': {"desc": "Bộ so sánh điện áp 4 kênh chuẩn nhiệt độ công nghiệp và ô tô", "pkg": "DIP-14", "cat": "Analog / Op-Amp", "subCat": "Bộ So Sánh Điện Áp"},
      'TLC3702': {"desc": "Bộ so sánh LinCMOS kép vi công suất ngõ ra kéo đẩy (Push-Pull) không cần trở kéo lên", "pkg": "DIP-8", "cat": "Analog / Op-Amp", "subCat": "Bộ So Sánh Điện Áp"},
      'TLC3704': {"desc": "Bộ so sánh điện áp LinCMOS 4 kênh ngõ ra kéo đẩy (Push-Pull) tốc độ cao", "pkg": "DIP-14", "cat": "Analog / Op-Amp", "subCat": "Bộ So Sánh Điện Áp"},
      'LM319': {"desc": "Bộ so sánh điện áp kép tốc độ cực cao độ trễ 80ns hoạt động từ nguồn đơn 5V hoặc ±15V", "pkg": "DIP-14", "cat": "Analog / Op-Amp", "subCat": "Bộ So Sánh Điện Áp"},
      'MAX902': {"desc": "Bộ so sánh điện áp kép tốc độ cao độ trễ thấp 8ns tương thích TTL", "pkg": "DIP-14", "cat": "Analog / Op-Amp", "subCat": "Bộ So Sánh Điện Áp"},
      'MAX9140': {"desc": "Bộ so sánh điện áp Rail-to-Rail tốc độ cao 40ns nguồn đơn 2.7V - 5.5V", "pkg": "SOT-23-5", "cat": "Analog / Op-Amp", "subCat": "Bộ So Sánh Điện Áp"},
      'NE555': {"desc": "IC định thời / tạo dao động xung vuông kinh điển (Precision Timer)", "pkg": "DIP-8", "cat": "Analog / Op-Amp", "subCat": "Định Thời & Tạo Sóng", "pinout": "https://upload.wikimedia.org/wikipedia/commons/thumb/1/11/NE555_Pinout.svg/500px-NE555_Pinout.svg.png"},
      'LM555': {"desc": "IC định thời / tạo dao động xung vuông kinh điển (Precision Timer)", "pkg": "DIP-8", "cat": "Analog / Op-Amp", "subCat": "Định Thời & Tạo Sóng", "pinout": "https://upload.wikimedia.org/wikipedia/commons/thumb/1/11/NE555_Pinout.svg/500px-NE555_Pinout.svg.png"},
      'TLC555': {"desc": "IC 555 công nghệ CMOS tốc độ cao 2MHz tiêu thụ điện năng cực thấp", "pkg": "DIP-8", "cat": "Analog / Op-Amp", "subCat": "Định Thời & Tạo Sóng"},
      'ICM7555': {"desc": "Phiên bản CMOS của 555 hoạt động từ 2V dòng tiêu thụ chỉ 60µA không sụt nguồn", "pkg": "DIP-8", "cat": "Analog / Op-Amp", "subCat": "Định Thời & Tạo Sóng"},
      'NE556': {"desc": "IC định thời kép tích hợp 2 bộ 555 hoạt động độc lập (Dual Timer)", "pkg": "DIP-14", "cat": "Analog / Op-Amp", "subCat": "Định Thời & Tạo Sóng"},
      'ICL8038': {"desc": "IC tạo sóng sin, tam giác, vuông chính xác chỉnh được tần số và độ rộng xung", "pkg": "DIP-14", "cat": "Analog / Op-Amp", "subCat": "Định Thời & Tạo Sóng"},
      'XR2206': {"desc": "IC tạo hàm phát sóng sin, tam giác, răng cưa chất lượng cao điều chế AM/FM", "pkg": "DIP-16", "cat": "Analog / Op-Amp", "subCat": "Định Thời & Tạo Sóng"},
      'CD4046': {"desc": "IC vòng khóa pha số / tương tự (Phase-Locked Loop PLL kèm bộ dao động VCO)", "pkg": "DIP-16", "cat": "Analog / Op-Amp", "subCat": "Định Thời & Tạo Sóng"},
      'MAX038': {"desc": "IC phát hàm sóng tần số siêu cao tới 20MHz điều khiển bằng dòng điện", "pkg": "DIP-20", "cat": "Analog / Op-Amp", "subCat": "Định Thời & Tạo Sóng"},
      'NE567': {"desc": "IC giải mã âm tần Tone Decoder kèm vòng khóa pha PLL chống nhiễu", "pkg": "DIP-8", "cat": "Analog / Op-Amp", "subCat": "Định Thời & Tạo Sóng"},
      'LM567': {"desc": "IC giải mã âm tần / vòng khóa pha PLL lọc và phát hiện đúng tần số mục tiêu", "pkg": "DIP-8", "cat": "Analog / Op-Amp", "subCat": "Định Thời & Tạo Sóng"},
      'LM386': {"desc": "IC khuếch đại âm thanh nguồn thấp công suất 325mW - 1W (Low Voltage Audio Amp)", "pkg": "DIP-8", "cat": "Analog / Op-Amp", "subCat": "Khuếch Đại Công Suất Âm Thanh", "pinout": "https://upload.wikimedia.org/wikipedia/commons/thumb/5/54/LM386_Pinout.svg/500px-LM386_Pinout.svg.png"},
      'TDA2030': {"desc": "IC khuếch đại âm thanh Hi-Fi công suất 14W - 18W class AB (Audio Power Amp)", "pkg": "TO-220-5", "cat": "Analog / Op-Amp", "subCat": "Khuếch Đại Công Suất Âm Thanh"},
      'TDA2030A': {"desc": "IC khuếch đại âm thanh Hi-Fi 18W class AB hoạt động nguồn đơn hoặc đôi ±18V", "pkg": "TO-220-5", "cat": "Analog / Op-Amp", "subCat": "Khuếch Đại Công Suất Âm Thanh"},
      'TDA2050': {"desc": "IC khuếch đại âm thanh Hi-Fi công suất 32W cho loa thùng 4Ω - 8Ω", "pkg": "TO-220-5", "cat": "Analog / Op-Amp", "subCat": "Khuếch Đại Công Suất Âm Thanh"},
      'TDA7297': {"desc": "IC khuếch đại âm thanh 2 kênh Dual Bridge 2x15W nguồn đơn 12V tiện dụng", "pkg": "MultiWatt-15", "cat": "Analog / Op-Amp", "subCat": "Khuếch Đại Công Suất Âm Thanh"},
      'TDA7294': {"desc": "IC công suất âm thanh DMOS Hi-Fi 100V 100W độ méo tiếng cực thấp class AB", "pkg": "MultiWatt-15", "cat": "Analog / Op-Amp", "subCat": "Khuếch Đại Công Suất Âm Thanh"},
      'TDA2822': {"desc": "IC khuếch đại âm thanh stereo 2 kênh nguồn thấp cho máy nghe nhạc/tai nghe", "pkg": "DIP-8", "cat": "Analog / Op-Amp", "subCat": "Khuếch Đại Công Suất Âm Thanh"},
      'TDA2822M': {"desc": "IC khuếch đại công suất kép nguồn thấp từ 1.8V chuyên tai nghe/loa mini", "pkg": "DIP-8", "cat": "Analog / Op-Amp", "subCat": "Khuếch Đại Công Suất Âm Thanh"},
      'PAM8403': {"desc": "IC/Module khuếch đại âm thanh Stereo kỹ thuật số Class D 2x3W hiệu suất 90%", "pkg": "SOP-16 / Module", "cat": "Analog / Op-Amp", "subCat": "Khuếch Đại Công Suất Âm Thanh"},
      'PAM8406': {"desc": "IC khuếch đại âm thanh Class D / Class AB kép 2x5W chuyển đổi linh hoạt", "pkg": "SOP-16 / Module", "cat": "Analog / Op-Amp", "subCat": "Khuếch Đại Công Suất Âm Thanh"},
      'TEA2025B': {"desc": "IC khuếch đại âm thanh Stereo 2.3W x 2 hoặc cầu BTL 4.7W cho loa vi tính", "pkg": "DIP-16", "cat": "Analog / Op-Amp", "subCat": "Khuếch Đại Công Suất Âm Thanh"},
      'LM1875': {"desc": "IC công suất âm thanh Hi-Fi 20W độ méo tiếng siêu nhỏ 0.015% (TO-220-5)", "pkg": "TO-220-5", "cat": "Analog / Op-Amp", "subCat": "Khuếch Đại Công Suất Âm Thanh"},
      'LM3886': {"desc": "IC công suất âm thanh cao cấp Overture 68W bảo vệ mạch an toàn SPIKe", "pkg": "TO-220-11", "cat": "Analog / Op-Amp", "subCat": "Khuếch Đại Công Suất Âm Thanh"},
      'TPA3116D2': {"desc": "IC khuếch đại công suất Class D Stereo 2x50W hoặc Mono 100W tần số quét cao", "pkg": "HTSSOP-32 / Module", "cat": "Analog / Op-Amp", "subCat": "Khuếch Đại Công Suất Âm Thanh"},
      'TL431': {"desc": "IC tham chiếu điện áp điều chỉnh được 2.5V-36V độ ổn định cao (Programmable Shunt)", "pkg": "TO-92 / SOT-23", "cat": "Analog / Op-Amp", "subCat": "Tham Chiếu Áp & Mux/Switch Analog"},
      'TL431A': {"desc": "IC tham chiếu điện áp lập trình chính xác dung sai 0.5%, dải áp 2.5V-36V", "pkg": "TO-92", "cat": "Analog / Op-Amp", "subCat": "Tham Chiếu Áp & Mux/Switch Analog"},
      'TL432': {"desc": "IC tham chiếu điện áp đổi chân cho nguồn xung flyback/adapter", "pkg": "TO-92 / SOT-23", "cat": "Analog / Op-Amp", "subCat": "Tham Chiếu Áp & Mux/Switch Analog"},
      'LM385': {"desc": "Diode Zener tham chiếu vi công suất 1.2V / 2.5V dòng tối thiểu chỉ 10µA", "pkg": "TO-92", "cat": "Analog / Op-Amp", "subCat": "Tham Chiếu Áp & Mux/Switch Analog"},
      'LM336': {"desc": "IC tham chiếu điện áp chính xác 2.5V / 5.0V có chân chỉnh trôi nhiệt độ", "pkg": "TO-92", "cat": "Analog / Op-Amp", "subCat": "Tham Chiếu Áp & Mux/Switch Analog"},
      'AD584': {"desc": "IC chuẩn tham chiếu điện áp phòng thí nghiệm 4 mức: 10.0V, 7.5V, 5.0V, 2.5V", "pkg": "TO-99 / DIP-8", "cat": "Analog / Op-Amp", "subCat": "Tham Chiếu Áp & Mux/Switch Analog"},
      'REF02': {"desc": "IC tham chiếu điện áp chuẩn chính xác 5.0V kèm ngõ ra đo nhiệt độ 2.1mV/°C", "pkg": "DIP-8", "cat": "Analog / Op-Amp", "subCat": "Tham Chiếu Áp & Mux/Switch Analog"},
      'CD4051': {"desc": "Bộ dồn/giải dồn kênh Analog 8 kênh (8-Channel Analog Multiplexer/Demultiplexer)", "pkg": "DIP-16", "cat": "Analog / Op-Amp", "subCat": "Tham Chiếu Áp & Mux/Switch Analog"},
      'CD4052': {"desc": "Bộ dồn kênh Analog 4 kênh đôi kép (Dual 4-Channel Analog Multiplexer/Demux)", "pkg": "DIP-16", "cat": "Analog / Op-Amp", "subCat": "Tham Chiếu Áp & Mux/Switch Analog"},
      'CD4053': {"desc": "Bộ chuyển mạch Analog 2 kênh 3 cụm (Triple 2-Channel Analog MUX/DEMUX)", "pkg": "DIP-16", "cat": "Analog / Op-Amp", "subCat": "Tham Chiếu Áp & Mux/Switch Analog"},
      'CD4066': {"desc": "4 công tắc song công Analog/Digital độc lập trở kháng thấp (Quad Bilateral Switch)", "pkg": "DIP-14", "cat": "Analog / Op-Amp", "subCat": "Tham Chiếu Áp & Mux/Switch Analog"},
      'DG408': {"desc": "Bộ dồn kênh Analog 8 kênh CMOS điện áp cao ±15V nội trở bật cực thấp 100Ω", "pkg": "DIP-16", "cat": "Analog / Op-Amp", "subCat": "Tham Chiếu Áp & Mux/Switch Analog"},
      'DG412': {"desc": "4 công tắc Analog CMOS ±20V Thường Mở nhận thẳng lệnh logic 0V/+5V (Quad SPST NO)", "pkg": "DIP-16", "cat": "Analog / Op-Amp", "subCat": "Tham Chiếu Áp & Mux/Switch Analog"},
      'DG412DJ': {"desc": "4 công tắc Analog CMOS ±20V Thường Mở nhận thẳng 0V/+5V (R_on ≤ 35Ω)", "pkg": "DIP-16", "cat": "Analog / Op-Amp", "subCat": "Tham Chiếu Áp & Mux/Switch Analog"},
      'DG413DJ': {"desc": "4 công tắc Analog CMOS ±20V (2 NO + 2 NC) nhận thẳng logic 0V/+5V", "pkg": "DIP-16", "cat": "Analog / Op-Amp", "subCat": "Tham Chiếu Áp & Mux/Switch Analog"},
      'AD633': {"desc": "IC nhân tương tự 4 góc phần tư độ chính xác cao (W = XY/10V + Z)", "pkg": "DIP-8", "cat": "Analog / Op-Amp", "subCat": "Tham Chiếu Áp & Mux/Switch Analog"},
      'AD633JN': {"desc": "IC nhân tương tự 4 góc phần tư bản DIP-8 (Pin 8=+12V, Pin 5=-12V)", "pkg": "DIP-8", "cat": "Analog / Op-Amp", "subCat": "Tham Chiếu Áp & Mux/Switch Analog"},
      'AD633JNZ': {"desc": "IC nhân tương tự 4 góc phần tư bản DIP-8 không chì (Pin 8=+12V, Pin 5=-12V)", "pkg": "DIP-8", "cat": "Analog / Op-Amp", "subCat": "Tham Chiếu Áp & Mux/Switch Analog"},
      'MAX318': {"desc": "Công tắc Analog CMOS tốc độ cao nội trở cực thấp thời gian trễ dưới 10ns", "pkg": "DIP-8", "cat": "Analog / Op-Amp", "subCat": "Tham Chiếu Áp & Mux/Switch Analog"},

      // Voltage Regulators & Power
      'LM7805': { desc: 'IC ổn áp tuyến tính ngõ ra +5V 1.5A', pkg: 'TO-220', cat: 'Công suất', pinout: 'https://upload.wikimedia.org/wikipedia/commons/thumb/2/22/7805_Pinout.svg/500px-7805_Pinout.svg.png' },
      '7805': { desc: 'IC ổn áp tuyến tính ngõ ra +5V 1.5A', pkg: 'TO-220', cat: 'Công suất', pinout: 'https://upload.wikimedia.org/wikipedia/commons/thumb/2/22/7805_Pinout.svg/500px-7805_Pinout.svg.png' },
      'LM7809': { desc: 'IC ổn áp tuyến tính ngõ ra +9V 1.5A', pkg: 'TO-220', cat: 'Công suất' },
      'LM7812': { desc: 'IC ổn áp tuyến tính ngõ ra +12V 1.5A', pkg: 'TO-220', cat: 'Công suất' },
      '7812': { desc: 'IC ổn áp tuyến tính ngõ ra +12V 1.5A', pkg: 'TO-220', cat: 'Công suất' },
      'LM7905': { desc: 'IC ổn áp tuyến tính ngõ ra nguồn âm -5V 1.5A', pkg: 'TO-220', cat: 'Công suất' },
      'LM7912': { desc: 'IC ổn áp tuyến tính ngõ ra nguồn âm -12V 1.5A', pkg: 'TO-220', cat: 'Công suất' },
      'LM317': { desc: 'IC ổn áp tuyến tính điều chỉnh điện áp dương (1.2V - 37V 1.5A)', pkg: 'TO-220', cat: 'Công suất' },
      'LM337': { desc: 'IC ổn áp tuyến tính điều chỉnh điện áp âm (-1.2V - -37V 1.5A)', pkg: 'TO-220', cat: 'Công suất' },
      'AMS1117-3.3': { desc: 'IC ổn áp LDO 3.3V 800mA (Low-Dropout Voltage Regulator)', pkg: 'SOT-223', cat: 'Công suất' },
      'AMS1117-5.0': { desc: 'IC ổn áp LDO 5V 800mA (Low-Dropout Voltage Regulator)', pkg: 'SOT-223', cat: 'Công suất' },
      'AMS1117-ADJ': { desc: 'IC ổn áp LDO điều chỉnh điện áp ngõ ra (Adjustable LDO)', pkg: 'SOT-223', cat: 'Công suất' },
      'LM2596': { desc: 'IC/Module hạ áp xung Buck DC-DC 3A tần số 150kHz', pkg: 'TO-263 / Module', cat: 'Công suất' },
      'XL4015': { desc: 'Module hạ áp xung Buck DC-DC 5A hiệu suất cao', pkg: 'Module', cat: 'Công suất' },
      'MT3608': { desc: 'IC/Module tăng áp xung Boost DC-DC 2A', pkg: 'SOT23-6 / Module', cat: 'Công suất' },
      'TP4056': { desc: 'IC/Module sạc pin Lithium-ion 1S 1A kèm bảo vệ ngắt sạc', pkg: 'SOP-8 / Module', cat: 'Công suất' },

      // Memory & Microcontrollers
      'AT28C64': { desc: 'Bộ nhớ EEPROM song song 64K (8K x 8-bit Parallel EEPROM)', pkg: 'DIP-28', cat: 'Logic IC' },
      'AT28C64B': { desc: 'Bộ nhớ EEPROM song song 64K (8K x 8-bit Parallel EEPROM)', pkg: 'DIP-28', cat: 'Logic IC' },
      'AT28C256': { desc: 'Bộ nhớ EEPROM song song 256K (32K x 8-bit Parallel EEPROM)', pkg: 'DIP-28', cat: 'Logic IC' },
      'HM62256': { desc: 'Bộ nhớ RAM tĩnh SRAM 32K x 8-bit tốc độ cao (Static RAM)', pkg: 'DIP-28', cat: 'Logic IC' },
      '6264': { desc: 'Bộ nhớ RAM tĩnh SRAM CMOS 8K x 8-bit không đảo bit (Static RAM)', pkg: 'DIP-28', cat: 'Logic IC', subCat: 'Bộ Nhớ & Thanh Ghi' },
      'HM6264': { desc: 'Bộ nhớ RAM tĩnh SRAM CMOS 8K x 8-bit không đảo bit (Hitachi)', pkg: 'DIP-28', cat: 'Logic IC', subCat: 'Bộ Nhớ & Thanh Ghi' },
      'UM6264': { desc: 'Bộ nhớ RAM tĩnh SRAM CMOS 8K x 8-bit không đảo bit (UMC)', pkg: 'DIP-28', cat: 'Logic IC', subCat: 'Bộ Nhớ & Thanh Ghi' },
      '24C02': { desc: 'Bộ nhớ EEPROM nối tiếp I2C 2Kbit', pkg: 'DIP-8 / SOP-8', cat: 'Logic IC' },
      '24C08': { desc: 'Bộ nhớ EEPROM nối tiếp I2C 8Kbit', pkg: 'DIP-8 / SOP-8', cat: 'Logic IC' },
      '24C32': { desc: 'Bộ nhớ EEPROM nối tiếp I2C 32Kbit', pkg: 'DIP-8 / SOP-8', cat: 'Logic IC' },
      '24C256': { desc: 'Bộ nhớ EEPROM nối tiếp I2C 256Kbit (32KB)', pkg: 'DIP-8 / SOP-8', cat: 'Logic IC' },
      'W25Q32': { desc: 'Bộ nhớ Flash SPI dung lượng 32Mbit (4MB SPI Flash)', pkg: 'SOP-8', cat: 'Logic IC' },
      'W25Q64': { desc: 'Bộ nhớ Flash SPI dung lượng 64Mbit (8MB SPI Flash)', pkg: 'SOP-8', cat: 'Logic IC' },
      'ESP32': { desc: 'Vi điều khiển Wi-Fi + Bluetooth BLE lõi kép 240MHz (NodeMCU ESP-32S)', pkg: 'Module / DIP-30', cat: 'MCU / Board' },
      'ESP8266': { desc: 'Vi điều khiển tích hợp Wi-Fi 80MHz (NodeMCU Lua, ESP-12F, D1 Mini)', pkg: 'Module', cat: 'MCU / Board' },
      'STM32F103C8T6': { desc: 'Vi điều khiển ARM Cortex-M3 32-bit 72MHz 64KB Flash (Blue Pill)', pkg: 'LQFP-48 / Module', cat: 'MCU / Board' },
      'ATMEGA328P': { desc: 'Vi điều khiển AVR 8-bit 32KB Flash 16MHz (Chip Arduino Uno/Nano)', pkg: 'DIP-28 / TQFP-32', cat: 'MCU / Board' },
      'ATTINY85': { desc: 'Vi điều khiển AVR 8 chân nhỏ gọn 8KB Flash 20MHz', pkg: 'DIP-8', cat: 'MCU / Board' },
      'RP2040': { desc: 'Vi điều khiển Raspberry Pi lõi kép ARM Cortex-M0+ 133MHz', pkg: 'QFN-56 / Module', cat: 'MCU / Board' },

      // Opto & Interface
      'PC817': { desc: 'Cách ly quang 1 kênh (Optocoupler Phototransistor 5kV)', pkg: 'DIP-4', cat: 'Công suất', pinout: 'https://upload.wikimedia.org/wikipedia/commons/thumb/1/1a/PC817_Pinout.svg/500px-PC817_Pinout.svg.png' },
      '4N35': { desc: 'Cách ly quang ngõ ra Phototransistor có chân cực Base', pkg: 'DIP-6', cat: 'Công suất' },
      'MAX232': { desc: 'IC chuyển đổi mức tín hiệu RS-232 sang TTL (kèm bơm điện tích)', pkg: 'DIP-16', cat: 'Logic IC', pinout: 'https://upload.wikimedia.org/wikipedia/commons/thumb/8/87/MAX232_Pinout.svg/500px-MAX232_Pinout.svg.png' },
      'MAX485': { desc: 'IC thu phát truyền thông vi sai RS-485 / Modbus công nghiệp', pkg: 'DIP-8', cat: 'Logic IC' },
      'CH340G': { desc: 'IC chuyển đổi giao tiếp USB sang UART / Serial', pkg: 'SOP-16', cat: 'Logic IC' },
      'CP2102': { desc: 'IC cầu USB sang UART tốc độ cao độ ổn định cao', pkg: 'QFN-28', cat: 'Logic IC' },
      'MAX7219': { desc: 'IC điều khiển ma trận LED 8x8 hoặc 8 LED 7 đoạn qua SPI', pkg: 'DIP-24 / SOP-24', cat: 'Logic IC' },
      'DS1307': { desc: 'IC đồng hồ thời gian thực RTC đếm giây/phút/ngày qua I2C', pkg: 'DIP-8', cat: 'Logic IC' },
      'DS3231': { desc: 'IC đồng hồ thời gian thực RTC chính xác cao bù nhiệt TCXO', pkg: 'SO-16', cat: 'Logic IC' },
      'PCF8574': { desc: 'IC mở rộng 8 ngõ I/O qua giao tiếp 2 dây I2C (cho LCD 1602/2004)', pkg: 'DIP-16', cat: 'Logic IC' },
      'MCP2515': { desc: 'IC điều khiển mạng CAN Bus qua giao tiếp SPI', pkg: 'DIP-18', cat: 'Logic IC' },
      'ADS1115': { desc: 'Bộ chuyển đổi tương tự sang số ADC 16-bit 4 kênh I2C', pkg: 'MSOP-10 / Module', cat: 'Cảm biến / Module' },
      'HX711': { desc: 'Module khuếch đại cảm biến tải trọng Loadcell 24-bit ADC', pkg: 'Module', cat: 'Cảm biến / Module' },

      // Sensors & Displays
      'BME280': { desc: 'Cảm biến nhiệt độ, độ ẩm và áp suất khí quyển chính xác cao I2C/SPI', pkg: 'Module', cat: 'Cảm biến / Module' },
      'BMP280': { desc: 'Cảm biến nhiệt độ và áp suất khí quyển I2C/SPI', pkg: 'Module', cat: 'Cảm biến / Module' },
      'DHT11': { desc: 'Cảm biến nhiệt độ và độ ẩm kỹ thuật số 1 dây giá rẻ', pkg: 'Module / 4-pin', cat: 'Cảm biến / Module' },
      'DHT22': { desc: 'Cảm biến nhiệt độ và độ ẩm kỹ thuật số độ chính xác cao', pkg: 'Module / 4-pin', cat: 'Cảm biến / Module' },
      'DS18B20': { desc: 'Cảm biến nhiệt độ kỹ thuật số chống nước 1-Wire Bus', pkg: 'TO-92 / Dây cáp', cat: 'Cảm biến / Module' },
      'MPU6050': { desc: 'Cảm biến con quay hồi chuyển & gia tốc kế 6 trục (6-DoF IMU I2C)', pkg: 'Module', cat: 'Cảm biến / Module' },
      'HC-SR04': { desc: 'Cảm biến khoảng cách bằng sóng siêu âm (2cm - 400cm)', pkg: 'Module', cat: 'Cảm biến / Module' },
      'SSD1306': { desc: 'Màn hình OLED 0.96 inch 128x64 giao tiếp I2C/SPI', pkg: 'Module', cat: 'Cảm biến / Module' },

      // Transistors & Diodes
      '2N2222': { desc: 'Transistor NPN đa dụng chuyển mạch & khuếch đại 800mA 40V', pkg: 'TO-92', cat: 'Diode / Transistor' },
      '2N3904': { desc: 'Transistor NPN đa dụng tín hiệu nhỏ 200mA 40V', pkg: 'TO-92', cat: 'Diode / Transistor' },
      '2N3906': { desc: 'Transistor PNP đa dụng tín hiệu nhỏ 200mA 40V', pkg: 'TO-92', cat: 'Diode / Transistor' },
      'BC547': { desc: 'Transistor NPN khuếch đại âm thanh và tín hiệu nhỏ độ nhiễu thấp', pkg: 'TO-92', cat: 'Diode / Transistor' },
      'BC557': { desc: 'Transistor PNP khuếch đại âm thanh và tín hiệu nhỏ độ nhiễu thấp', pkg: 'TO-92', cat: 'Diode / Transistor' },
      'TIP120': { desc: 'Transistor Darlington NPN công suất kéo relay/động cơ 5A 60V', pkg: 'TO-220', cat: 'Công suất' },
      'TIP122': { desc: 'Transistor Darlington NPN công suất 5A 100V', pkg: 'TO-220', cat: 'Công suất' },
      'TIP127': { desc: 'Transistor Darlington PNP công suất 5A 100V', pkg: 'TO-220', cat: 'Công suất' },
      'IRFZ44N': { desc: 'MOSFET kênh N công suất 55V 49A Rds(on) 17.5mΩ', pkg: 'TO-220', cat: 'Công suất' },
      'IRF540N': { desc: 'MOSFET kênh N công suất 100V 33A Rds(on) 44mΩ', pkg: 'TO-220', cat: 'Công suất' },
      'IRLB3034': { desc: 'MOSFET kênh N Logic-Level kích mở trực tiếp 3.3V/5V 40V 195A Rds 1.4mΩ', pkg: 'TO-220', cat: 'Công suất' },
      'IRF9540N': { desc: 'MOSFET kênh P công suất -100V -23A Rds(on) 117mΩ', pkg: 'TO-220', cat: 'Công suất' },
      '1N4007': { desc: 'Diode chỉnh lưu điện áp cao 1A 1000V', pkg: 'DO-41', cat: 'Diode / Transistor' },
      '1N4001': { desc: 'Diode chỉnh lưu 1A 50V', pkg: 'DO-41', cat: 'Diode / Transistor' },
      '1N4148': { desc: 'Diode chuyển mạch tốc độ cao tín hiệu nhỏ (High-speed Switching Diode)', pkg: 'DO-35', cat: 'Diode / Transistor' },
      '1N5819': { desc: 'Diode Schottky sụt áp thấp tốc độ cao 1A 40V', pkg: 'DO-41', cat: 'Diode / Transistor' },
      '1N5822': { desc: 'Diode Schottky dòng lớn sụt áp thấp 3A 40V', pkg: 'DO-201AD', cat: 'Diode / Transistor' },
      'SS14': { desc: 'Diode Schottky dán SMD sụt áp thấp 1A 40V', pkg: 'SMA', cat: 'Diode / Transistor' },
      'SS34': { desc: 'Diode Schottky dán SMD sụt áp thấp 3A 40V', pkg: 'SMC', cat: 'Diode / Transistor' }
    };

    function lookupComponentKnowledge(rawName) {
      if (!rawName) return null;
      let clean = rawName.trim().toUpperCase();

      // 0. Tra cứu từ bộ nhớ Cache AI (js/ai_cache.js & localStorage - Tiết kiệm 100% token)
      if (typeof lookupAiCache === 'function') {
        const cached = lookupAiCache(rawName);
        if (cached && cached.desc) {
          return {
            desc: cached.desc,
            pkg: cached.pkg || '',
            cat: cached.cat || cached.category || '',
            subCat: cached.subCat || cached.subCategory || '',
            pinout: cached.pinout || null
          };
        }
      } else if (typeof AI_CACHE !== 'undefined' && AI_CACHE) {
        const key = clean.replace(/^(SN|MC|HD|DM|TC|HCF|HEF|MM|TI)/i, '').replace(/(?:[NPD]|CN|CP|DR|CDR|IDR|EP|IP|AP|DT|PW)$/i, '');
        const item = AI_CACHE[clean] || AI_CACHE[key];
        if (item && item.desc) {
          return {
            desc: item.desc,
            pkg: item.pkg || '',
            cat: item.cat || item.category || '',
            subCat: item.subCat || item.subCategory || '',
            pinout: item.pinout || null
          };
        }
      }

      if (EXACT_IC_KNOWLEDGE[clean]) {
        return EXACT_IC_KNOWLEDGE[clean];
      }

      let stripped = clean.replace(/^(SN|MC|HD|DM|TC|HCF|HEF|MM|TI)/i, '');
      if (EXACT_IC_KNOWLEDGE[stripped]) {
        return EXACT_IC_KNOWLEDGE[stripped];
      }

      // Tra cứu thông minh: Loại bỏ hậu tố đóng gói & dải nhiệt độ (VD: LM358N, LM358P, TL072CP, NE5532P, OP07CP, LM386N-1, MCP6002-I/P)
      let suffixStripped = clean.replace(/[\-\/][A-Z0-9\/]+$/i, '').replace(/(?:[NPD]|CN|CP|DR|CDR|IDR|EP|IP|AP|DT|PW)$/i, '');
      if (EXACT_IC_KNOWLEDGE[suffixStripped]) {
        return EXACT_IC_KNOWLEDGE[suffixStripped];
      }
      let strippedSuffix = stripped.replace(/[\-\/][A-Z0-9\/]+$/i, '').replace(/(?:[NPD]|CN|CP|DR|CDR|IDR|EP|IP|AP|DT|PW)$/i, '');
      if (EXACT_IC_KNOWLEDGE[strippedSuffix]) {
        return EXACT_IC_KNOWLEDGE[strippedSuffix];
      }

      const m74 = clean.match(/^74([A-Z]{0,4})?(\d{2,3})([A-Z0-9]*)$/i) || stripped.match(/^74([A-Z]{0,4})?(\d{2,3})([A-Z0-9]*)$/i);
      if (m74) {
        const code = m74[2];
        if (LOGIC_74_MAP[code]) {
          const item = LOGIC_74_MAP[code];
          return {
            desc: item.desc,
            pkg: item.pkg,
            pinout: item.pinout || null,
            cat: 'Logic IC'
          };
        }
      }

      const m40 = clean.match(/^(?:CD)?40(\d{2,3})([A-Z0-9]*)$/i) || stripped.match(/^(?:CD)?40(\d{2,3})([A-Z0-9]*)$/i);
      if (m40) {
        const full40 = 'CD40' + m40[1];
        if (EXACT_IC_KNOWLEDGE[full40]) return EXACT_IC_KNOWLEDGE[full40];
        const map40 = {
          '01': { desc: '4 cổng NOR CMOS 2 ngõ vào (Quad 2-Input NOR)', pkg: 'DIP-14' },
          '11': { desc: '4 cổng NAND CMOS 2 ngõ vào (Quad 2-Input NAND)', pkg: 'DIP-14' },
          '13': { desc: 'Dual D-Type Flip-Flop CMOS kép', pkg: 'DIP-14' },
          '17': { desc: 'Bộ đếm thập phân Johnson 10 ngõ ra (Decade Counter)', pkg: 'DIP-16', pinout: 'https://upload.wikimedia.org/wikipedia/commons/thumb/c/ca/CD4017_Pinout.svg/500px-CD4017_Pinout.svg.png' },
          '26': { desc: 'Bộ đếm thập phân giải mã trực tiếp ra LED 7 đoạn', pkg: 'DIP-16' },
          '49': { desc: '6 bộ đệm đảo mức tín hiệu logic cao xuống thấp', pkg: 'DIP-16' },
          '51': { desc: 'Bộ dồn/giải dồn kênh Analog 8 kênh (8-Channel Analog Mux)', pkg: 'DIP-16' },
          '60': { desc: 'Bộ dao động kèm bộ đếm nhị phân 14 giai đoạn', pkg: 'DIP-16' },
          '66': { desc: '4 công tắc song công Analog/Digital (Quad Bilateral Switch)', pkg: 'DIP-14' },
          '69': { desc: '6 cổng đảo NOT CMOS (Hex Inverter)', pkg: 'DIP-14' },
          '71': { desc: '4 cổng OR CMOS 2 ngõ vào (Quad 2-Input OR)', pkg: 'DIP-14' },
          '81': { desc: '4 cổng AND CMOS 2 ngõ vào (Quad 2-Input AND)', pkg: 'DIP-14' },
          '106': { desc: '6 cổng đảo Schmitt Trigger CMOS (Hex Schmitt Inverter)', pkg: 'DIP-14' }
        };
        if (map40[m40[1]]) {
          return {
            desc: map40[m40[1]].desc,
            pkg: map40[m40[1]].pkg || 'DIP-14',
            pinout: map40[m40[1]].pinout || null,
            cat: 'Logic IC'
          };
        }
      }

      const mReg = clean.match(/^LM7([89])(\d{2})/i) || clean.match(/^7([89])(\d{2})/i);
      if (mReg) {
        const sign = mReg[1] === '8' ? '+' : '-';
        const volt = parseInt(mReg[2], 10);
        return {
          desc: `IC ổn áp tuyến tính ngõ ra ${sign}${volt}V 1.5A`,
          pkg: 'TO-220',
          cat: 'Công suất'
        };
      }

      return null;
    }

    let lastAutoFilledDesc = '';


    // =========================================================================
    // FEATURE 3: TRA CỨU IC THAY THẾ TƯƠNG ĐƯƠNG (CROSS-REFERENCE & DROP-IN IC)
    // =========================================================================

    const EQUIVALENT_IC_DB = {
      // --- OP-AMP & COMPARATOR (CHUẨN CHÂN SO-8 / DIP-8) ---
      'LM358': [
        { name: 'LM2904', type: 'Drop-in 100%', note: 'Phiên bản công nghiệp, dải nhiệt độ rộng (-40°C đến 125°C), cùng sơ đồ chân.' },
        { name: 'NE5532', type: 'Thay thế âm thanh Hi-Fi', note: 'Op-amp âm thanh low noise, méo tiếng siêu thấp (khuyên dùng nguồn đôi ±5V~±15V).' },
        { name: 'TL072', type: 'Thay thế JFET Input', note: 'Trở kháng vào siêu cao (10¹² Ω), tốc độ đáp ứng nhanh (13V/µs), tối ưu tiền khuếch đại âm thanh / cảm biến.' },
        { name: 'TL082', type: 'Thay thế JFET Input', note: 'Cùng họ TL072, chuyên dùng tiền khuếch đại JFET.' },
        { name: 'RC4558', type: 'Drop-in Dual Op-Amp', note: 'Op-amp kép phổ biến, hoạt động ổn định trong các mạch âm thanh và lọc tần số.' },
        { name: 'MCP6002', type: 'Drop-in Rail-to-Rail 3.3V/5V', note: 'Op-amp Rail-to-Rail nguồn đơn 1.8V - 6V, tối ưu tuyệt đối cho Arduino/ESP32.' }
      ],
      'LM324': [
        { name: 'LM2902', type: 'Drop-in 100%', note: 'Quad Op-Amp công nghiệp (-40°C đến 125°C), cùng sơ đồ chân DIP-14.' },
        { name: 'TL074', type: 'Thay thế JFET Quad', note: '4 cổng Op-Amp JFET trở kháng vào cao, chuyên tiền khuếch đại.' },
        { name: 'TL084', type: 'Thay thế JFET Quad', note: 'Tương đương TL074, tốc độ cao (13V/µs).' },
        { name: 'MCP6004', type: 'Drop-in Rail-to-Rail 3.3V/5V', note: 'Quad Op-Amp Rail-to-Rail 1.8V - 6V, tín hiệu ngõ ra đạt sát 0V và VCC.' }
      ],
      'LM741': [
        { name: 'TL071', type: 'Thay thế JFET cao cấp', note: 'Single Op-Amp ngõ vào JFET, méo tiếng thấp, nhanh hơn LM741 nhiều lần.' },
        { name: 'TL081', type: 'Thay thế JFET', note: 'Single Op-Amp tương đương TL071.' },
        { name: 'NE5534', type: 'Thay thế Audio Low-Noise', note: 'Op-amp đơn âm thanh độ ồn cực thấp, cần nguồn đôi ±5V~±15V.' },
        { name: 'OP07', type: 'Thay thế Đo lường chính xác', note: 'Điện áp bù (Offset voltage) cực thấp chỉ vài chục µV, siêu chuẩn cho mạch đo lường/cảm biến.' }
      ],
      'LM393': [
        { name: 'LM2903', type: 'Drop-in 100%', note: 'Dual Comparator công nghiệp (-40°C đến 125°C), ngõ ra Open-Collector, cần trở kéo lên (pull-up).' },
        { name: 'LM393B', type: 'Drop-in Nâng cấp', note: 'Phiên bản cải tiến của TI, chống nhiễu ESD cao hơn.' }
      ],
      'LM339': [
        { name: 'LM2901', type: 'Drop-in 100%', note: 'Quad Comparator công nghiệp, 4 bộ so sánh Open-Collector độc lập.' }
      ],

      // --- TIMER 555 ---
      'NE555': [
        { name: 'LM555', type: 'Drop-in 100%', note: 'IC định thời 555 kinh điển của TI/National Semiconductor (4.5V - 16V).' },
        { name: 'SE555 / SA555', type: 'Drop-in Chuẩn quân sự / Công nghiệp', note: 'Dải nhiệt độ hoạt động chịu nhiệt cao hơn.' },
        { name: 'ICM7555', type: 'Thay thế CMOS Tiết kiệm điện', note: 'Bản CMOS tiêu thụ dòng chỉ ~60µA, chạy được từ 2V - 18V, không bị sụt áp nguồn nhọn lúc đổi trạng thái.' },
        { name: 'TLC555', type: 'Thay thế LinCMOS (TI)', note: 'Bản LinCMOS tốc độ cao lên đến 2.1MHz, ngõ ra Rail-to-Rail, chạy từ 2V.' }
      ],

      // --- REGULATOR (ỔN ÁP TUYẾN TÍNH & LDO) ---
      'LM7805': [
        { name: 'L7805CV', type: 'Drop-in 100%', note: 'Ổn áp 5V 1.5A hãng STMicroelectronics, chân 1=IN, 2=GND, 3=OUT (TO-220).' },
        { name: 'KA7805', type: 'Drop-in 100%', note: 'Ổn áp 5V 1.5A Fairchild/ON Semiconductor.' },
        { name: 'MC7805', type: 'Drop-in 100%', note: 'Ổn áp 5V 1.5A Motorola/ON Semi.' },
        { name: 'LM2940CT-5.0', type: 'Thay thế LDO (Độ sụt áp thấp)', note: 'Cùng sơ đồ chân TO-220, nhưng chỉ cần chênh áp ~0.5V (thay vì 2V như 7805) để ra đủ 5V.' }
      ],
      'LM7812': [
        { name: 'L7812CV', type: 'Drop-in 100%', note: 'Ổn áp 12V 1.5A TO-220.' },
        { name: 'KA7812', type: 'Drop-in 100%', note: 'Ổn áp 12V 1.5A Fairchild.' }
      ],
      'LM317': [
        { name: 'LM317T', type: 'Drop-in 100%', note: 'Ổn áp tuyến tính điều chỉnh điện áp ngõ ra (1.2V - 37V, 1.5A, TO-220: 1=ADJ, 2=OUT, 3=IN).' },
        { name: 'LM117 / LM217', type: 'Drop-in Công nghiệp / Quân sự', note: 'Độ ổn định nhiệt và độ bền chuẩn công nghiệp cao cấp.' }
      ],
      'AMS1117-3.3': [
        { name: 'LM1117-3.3', type: 'Drop-in 100%', note: 'LDO 3.3V 800mA - 1A, cùng sơ đồ chân (1=GND, 2=VOUT, 3=VIN).' },
        { name: 'LD1117V33', type: 'Tương đương', note: 'Phiên bản TO-220 hoặc SOT-223 của STMicro.' }
      ],
      'AMS1117-5.0': [
        { name: 'LM1117-5.0', type: 'Drop-in 100%', note: 'LDO 5V 800mA - 1A.' },
        { name: 'LD1117V50', type: 'Tương đương', note: 'Phiên bản của STMicro.' }
      ],

      // --- DRIVER & OPTOCOUPLER ---
      'ULN2003': [
        { name: 'ULN2003A', type: 'Drop-in 100%', note: 'Mảng 7 transistor Darlington kéo dòng 500mA/kênh, tích hợp diode dập xung ngược.' },
        { name: 'MC1413', type: 'Drop-in 100%', note: 'Tương đương 100% ULN2003 của Motorola.' },
        { name: 'ULN2004', type: 'Tương đương cho CMOS 6-15V', note: 'Tương thích chân, tối ưu kích mở với mức logic CMOS 6V - 15V.' },
        { name: 'ULN2803', type: 'Thay thế 8 kênh (DIP-18)', note: 'Có 8 kênh thay vì 7 kênh, lưu ý lệch chân do vỏ DIP-18.' }
      ],
      'L293D': [
        { name: 'SN754410', type: 'Drop-in Pin-to-Pin Dòng cao hơn', note: 'Cùng sơ đồ chân 16 chân, dòng định mức 1A/kênh (so với 600mA của L293D). Cần thêm diode nếu kéo động cơ công suất lớn.' },
        { name: 'L293', type: 'Tương đương chân', note: 'Dòng 1A nhưng không có sẵn diode kẹp dập xung ngược bên trong ruột chip.' }
      ],
      'PC817': [
        { name: 'EL817', type: 'Drop-in 100%', note: 'Opto cách ly quang 4 chân của Everlight, cùng chân 1=Anode, 2=Cathode, 3=Emitter, 4=Collector.' },
        { name: 'LTV-817', type: 'Drop-in 100%', note: 'Opto của Lite-On, tương thích 100% pin-to-pin.' },
        { name: 'PS2501-1', type: 'Drop-in 100%', note: 'Opto của Renesas / NEC, tốc độ và độ bền cao.' },
        { name: 'TLP521-1', type: 'Drop-in 100%', note: 'Opto của Toshiba 4 chân.' }
      ],

      // --- CMOS 4000 LOGIC SERIES ---
      'CD4017': [
        { name: 'HEF4017B', type: 'Drop-in 100%', note: 'Bộ đếm thập phân 10 ngõ ra (Decade Counter) của Nexperia/Philips (3V - 15V).' },
        { name: 'MC14017B', type: 'Drop-in 100%', note: 'Phiên bản Motorola/ON Semi.' },
        { name: 'HCF4017BE', type: 'Drop-in 100%', note: 'Phiên bản STMicroelectronics.' },
        { name: '74HC4017', type: 'Thay thế CMOS Tốc độ cao', note: 'Chạy điện áp chuẩn 2V - 6V, tốc độ chuyển mạch cao hơn nhiều so với CD4000 cổ điển.' }
      ],
      'CD4011': [
        { name: 'HEF4011B', type: 'Drop-in 100%', note: 'Quad 2-Input NAND gate họ CMOS (3V - 15V).' },
        { name: 'MC14011B', type: 'Drop-in 100%', note: 'Tương đương 100% pin-to-pin.' }
      ],
      'CD4001': [
        { name: 'HEF4001B', type: 'Drop-in 100%', note: 'Quad 2-Input NOR gate họ CMOS (3V - 15V).' },
        { name: 'MC14001B', type: 'Drop-in 100%', note: 'Tương đương 100% pin-to-pin.' }
      ],
      'CD4069': [
        { name: 'HEF4069UB', type: 'Drop-in 100%', note: 'Hex Inverter họ CMOS (3V - 15V).' },
        { name: 'MC14069UB', type: 'Drop-in 100%', note: 'Tương đương 100% pin-to-pin.' }
      ],
      'CD4066': [
        { name: '74HC4066', type: 'Thay thế Tốc độ cao & Ron nhỏ', note: 'Quad Bilateral Analog Switch, điện trở dẫn Ron nhỏ hơn nhiều, tốc độ đóng cắt cao.' },
        { name: 'HEF4066B', type: 'Drop-in 100%', note: 'Tương đương 100% pin-to-pin họ CMOS.' }
      ],

      // --- TRANSISTOR & MOSFET ---
      '2N3904': [
        { name: '2N2222 / PN2222', type: 'Cùng sơ đồ chân (E-B-C), dòng mạnh hơn', note: 'TO-92 chân 1=E, 2=B, 3=C. Dòng Ic chịu được 600mA - 800mA (so với 200mA của 2N3904).' },
        { name: 'BC547 / BC548', type: 'Tương đương NPN (LƯU Ý ĐẢO CHÂN)', note: 'TO-92 thứ tự chân ngược lại: 1=C, 2=B, 3=E! Khi cắm mạch breadboard cần quay ngược 180°.' },
        { name: 'C1815 (2SC1815)', type: 'Tương đương NPN (LƯU Ý CHÂN)', note: 'TO-92 thứ tự chân: 1=E, 2=C, 3=B. Cần chú ý cắm đúng chân Base ở giữa.' }
      ],
      '2N3906': [
        { name: '2N2907', type: 'Cùng sơ đồ chân (E-B-C), dòng mạnh hơn', note: 'PNP TO-92 chân 1=E, 2=B, 3=C. Dòng Ic chịu được 600mA.' },
        { name: 'BC557 / BC558', type: 'Tương đương PNP (LƯU Ý ĐẢO CHÂN)', note: 'PNP TO-92 thứ tự chân ngược lại: 1=C, 2=B, 3=E! Khi cắm cần xoay 180°.' },
        { name: 'A1015 (2SA1015)', type: 'Tương đương PNP (LƯU Ý CHÂN)', note: 'PNP TO-92 thứ tự chân: 1=E, 2=C, 3=B.' }
      ],
      'IRFZ44N': [
        { name: 'IRF3205', type: 'Drop-in Dòng khủng 110A', note: 'N-MOSFET 55V 110A, Rds(on) siêu thấp 8mΩ, chạy mát hơn khi gánh tải nặng.' },
        { name: 'IRF540N', type: 'Drop-in Chịu áp cao 100V', note: 'N-MOSFET 100V 33A, phù hợp mạch nguồn hoặc tải điện áp 24V - 48V.' },
        { name: 'IRLB8721', type: 'Thay thế Logic-Level (3.3V / 5V)', note: 'Kích mở trực tiếp hoàn toàn từ chân GPIO vi điều khiển mà không cần tầng kích Gate 10V!' },
        { name: 'STP55NF06', type: 'Drop-in 100%', note: 'N-MOSFET 60V 50A TO-220 của STMicroelectronics.' }
      ]
    };

    function getEquivalentChips(partName) {
      if (!partName) return [];
      const clean = partName.toUpperCase().trim();
      const results = [];

      // 1. Kiểm tra họ 74xx
      const match74 = clean.match(/^(?:SN|HD|DM|MC|TC)?74([A-Z]{0,4})(\d{2,4})([A-Z0-9]*)$/);
      if (match74) {
        const currentFamily = match74[1] || ''; // 'LS', 'HC', 'HCT', etc.
        const code = match74[2]; // '04', '00', '138', '595'
        
        const subFamilies = [
          {
            fam: 'HCT',
            type: currentFamily === 'LS' ? 'Khuyên dùng thay cho 74LS' : 'Tương đương Pin-to-Pin',
            note: 'Tương thích 100% pin-to-pin. Ngõ vào nhận mức logic TTL 5V chuẩn xác giống 74LS, ngõ ra CMOS tiết kiệm điện.'
          },
          {
            fam: 'HC',
            type: 'Tương thích Pin-to-Pin',
            note: 'Họ High-speed CMOS (2V - 6V), tiêu thụ dòng tĩnh cực nhỏ. Tương thích chân 100%.'
          },
          {
            fam: 'LS',
            type: 'Chuẩn TTL cổ điển',
            note: 'Họ Low-power Schottky phổ biến, ngõ vào chuẩn TTL 5V.'
          },
          {
            fam: 'ALS',
            type: 'Nâng cấp Tốc độ cao',
            note: 'Advanced Low-power Schottky: Nhanh hơn 74LS, tiêu thụ điện năng ít hơn.'
          },
          {
            fam: 'F',
            type: 'Tốc độ cực nhanh (Fast)',
            note: 'Họ Fast Schottky (Fairchild/TI), kéo tải mạnh và tần số hoạt động cao.'
          },
          {
            fam: 'AHC',
            type: 'Advanced High-Speed',
            note: 'Thế hệ CMOS tiên tiến hơn họ HC, tốc độ tăng gấp 3 lần và giảm nhiễu.'
          }
        ];

        subFamilies.forEach(sf => {
          if (sf.fam !== currentFamily) {
            results.push({
              name: `74${sf.fam}${code}`,
              type: sf.type,
              note: sf.note,
              compatibility: '100% Pin-to-pin'
            });
          }
        });

        // Một số mã đặc biệt có chip tương đương chức năng
        if (code === '04') {
          results.push({
            name: '74HC14 / 74LS14',
            type: 'Nâng cấp có Schmitt Trigger',
            note: 'Cùng sơ đồ 6 cổng đảo NOT 14 chân, nhưng có mạch kích Schmitt Trigger giúp chống dội phím và lọc nhiễu ngõ vào cực tốt.',
            compatibility: '100% Pin-to-pin'
          });
        } else if (code === '00') {
          results.push({
            name: '74HC132 / 74LS132',
            type: 'Nâng cấp có Schmitt Trigger',
            note: 'Cùng sơ đồ 4 cổng NAND 2 ngõ vào, có Schmitt Trigger chống dội xung.',
            compatibility: '100% Pin-to-pin'
          });
        } else if (code === '595') {
          results.push({
            name: 'TPIC6B595',
            type: 'Thay thế Kéo Tải Dòng Cao',
            note: 'Power Logic 8-bit Shift Register: Kéo tải trực tiếp lên đến 150mA/kênh cho Relay/LED công suất cao.',
            compatibility: 'Khác chân một số ngõ ra (Cần xem Pinout)'
          });
        }
      }

      // 2. Tra cứu trong cơ sở dữ liệu mẫu EXACT_EQUIVALENT_DB (khớp ranh giới mã IC, tránh LM35 khớp nhầm LM358)
      const _escIcRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      let matchedKey = null;
      for (const key in EQUIVALENT_IC_DB) {
        if (clean === key) {
          matchedKey = key;
          break;
        }
        const tokRe = new RegExp(`(?:^|[^A-Z0-9])${_escIcRe(key)}(?:$|[^A-Z0-9]|[A-Z]{1,3}$)`, 'i');
        if (tokRe.test(clean)) {
          matchedKey = key;
          break;
        }
      }

      if (matchedKey) {
        EQUIVALENT_IC_DB[matchedKey].forEach(item => {
          if (!results.some(r => r.name.toLowerCase() === item.name.toLowerCase())) {
            results.push({
              name: item.name,
              type: item.type,
              note: item.note,
              compatibility: item.type.includes('Drop-in') ? '100% Pin-to-pin' : 'Tương đương chức năng'
            });
          }
        });
      }

      return results;
    }

    function findInStockReplacements(partName, currentPartId = null) {
      const candidates = getEquivalentChips(partName);
      if (candidates.length === 0) return [];

      const inStockMatches = [];

      candidates.forEach(cand => {
        const subNames = cand.name.split('/').map(s => s.trim().toUpperCase());

        parts.forEach(p => {
          if (currentPartId && p.id === currentPartId) return;
          if (Number(p.qty || 0) <= 0) return;

          const pClean = p.name.toUpperCase().trim();
          const pBase = pClean.replace(/[^A-Z0-9]/g, '');
          const isMatch = subNames.some(sn => {
            const snBase = sn.replace(/[^A-Z0-9]/g, '');
            if (!snBase || !pBase) return false;
            if (pBase === snBase) return true;
            const snPkgRe = new RegExp(`^${snBase}[A-Z]{0,3}$`);
            const pPkgRe = new RegExp(`^${pBase}[A-Z]{0,3}$`);
            return snPkgRe.test(pBase) || pPkgRe.test(snBase);
          });

          if (isMatch && !inStockMatches.some(m => m.id === p.id)) {
            inStockMatches.push({
              id: p.id,
              name: p.name,
              package: p.package || '',
              qty: Number(p.qty),
              location: p.location || 'Chưa xếp ô',
              boxId: p.boxId,
              cell: p.cell,
              subCell: p.subCell,
              type: cand.type,
              note: cand.note,
              compatibility: cand.compatibility
            });
          }
        });
      });

      return inStockMatches;
    }

    let currentReplacePartId = null;



    // =========================================================================
    // FEATURE 1: SUB-CATALOG PHÂN LOẠI CHỨC NĂNG SÂU CHO LOGIC IC
    // =========================================================================

    const LOGIC_SUBCAT_LIST = [
      { id: 'Cổng Logic', label: 'Cổng Logic', icon: 'square', desc: 'NAND, NOR, AND, OR, NOT, XOR, XNOR' },
      { id: 'Bộ Nhớ & Chốt', label: 'Bộ Nhớ & Chốt', icon: 'database', desc: 'D Flip-Flop, JK Flip-Flop, D Latch, SRAM, EEPROM' },
      { id: 'Bộ Đếm & Chia Tần', label: 'Bộ Đếm & Chia Tần', icon: 'timer', desc: 'Binary Counter, Decade/BCD Counter, Up/Down Counter' },
      { id: 'Thanh Ghi Dịch', label: 'Thanh Ghi Dịch', icon: 'arrow-right-left', desc: 'Shift Register: SIPO (74595, 74164), PISO (74165)' },
      { id: 'Bộ Chọn & Giải Mã', label: 'Bộ Chọn & Giải Mã', icon: 'git-merge', desc: 'MUX 8-to-1, Demux, 3-to-8 Decoder (74138), LED 7 đoạn (7447)' },
      { id: 'Bộ Đệm & Bus', label: 'Bộ Đệm & Bus', icon: 'binary', desc: 'Octal Buffer (74244, 74541), Bus Transceiver 2 chiều (74245)' },
      { id: 'Số Học & So Sánh', label: 'Số Học & So Sánh', icon: 'calculator', desc: 'Khối ALU (74181), Bộ cộng Full Adder (7483/74283), So sánh (7485)' },
      { id: 'Schmitt & Tạo Xung', label: 'Schmitt & Tạo Xung', icon: 'zap', desc: 'Cổng Schmitt Trigger (7414, 74132), Đơn ổn Monostable (74123)' }
    ];

    let currentLogicSubCategory = 'Tất cả';

    function determineLogicSubcategory(rawName, rawDesc = '') {
      if (!rawName) return '';
      const clean = rawName.toUpperCase().trim();
      const desc = (rawDesc || '').toLowerCase();

      // 1. Kiểm tra theo mã chip họ 74xx
      const m74 = clean.match(/^(?:SN|HD|DM|MC|TC)?74[A-Z]{0,4}(\d{2,4})[A-Z0-9]*$/i) || clean.match(/^74(\d{2,4})/i);
      if (m74) {
        const code = m74[1];

        // Cổng Logic
        if (['00', '01', '02', '03', '04', '05', '08', '09', '10', '11', '12', '20', '21', '27', '30', '32', '86', '260'].includes(code)) {
          return 'Cổng Logic';
        }
        // Schmitt & Tạo xung
        if (['13', '14', '121', '122', '123', '132', '221'].includes(code)) {
          return 'Schmitt & Tạo Xung';
        }
        // Bộ Nhớ & Chốt (Flip-Flop, Latch)
        if (['73', '74', '75', '76', '107', '109', '112', '173', '174', '175', '259', '273', '373', '374', '377', '573', '574'].includes(code)) {
          return 'Bộ Nhớ & Chốt';
        }
        // Bộ Đếm & Chia Tần
        if (['90', '92', '93', '160', '161', '162', '163', '190', '191', '192', '193', '390', '393', '4017', '4020', '4040'].includes(code)) {
          return 'Bộ Đếm & Chia Tần';
        }
        // Thanh Ghi Dịch
        if (['164', '165', '166', '194', '195', '299', '595', '597'].includes(code)) {
          return 'Thanh Ghi Dịch';
        }
        // Bộ Chọn & Giải Mã
        if (['42', '47', '48', '138', '139', '147', '148', '151', '153', '154', '157', '158', '251', '257'].includes(code)) {
          return 'Bộ Chọn & Giải Mã';
        }
        // Bộ Đệm & Bus
        if (['06', '07', '125', '126', '240', '241', '244', '245', '541', '640', '645'].includes(code)) {
          return 'Bộ Đệm & Bus';
        }
        // Số Học & So Sánh
        if (['83', '85', '181', '280', '283', '688'].includes(code)) {
          return 'Số Học & So Sánh';
        }
      }

      // 2. Kiểm tra các chip CMOS 4000
      if (clean.includes('4017') || clean.includes('4020') || clean.includes('4040') || clean.includes('4026') || clean.includes('4033') || clean.includes('4060')) {
        return 'Bộ Đếm & Chia Tần';
      }
      if (clean.includes('4011') || clean.includes('4001') || clean.includes('4069') || clean.includes('4071') || clean.includes('4081') || clean.includes('4070') || clean.includes('4077')) {
        return 'Cổng Logic';
      }
      if (clean.includes('4013') || clean.includes('4027') || clean.includes('4042') || clean.includes('4043') || clean.includes('4044')) {
        return 'Bộ Nhớ & Chốt';
      }
      if (clean.includes('4014') || clean.includes('4015') || clean.includes('4021') || clean.includes('4094')) {
        return 'Thanh Ghi Dịch';
      }
      if (clean.includes('4051') || clean.includes('4052') || clean.includes('4053') || clean.includes('4066') || clean.includes('4067') || clean.includes('4028')) {
        return 'Bộ Chọn & Giải Mã';
      }
      if (clean.includes('4093') || clean.includes('4046') || clean.includes('555') || clean.includes('556')) {
        return 'Schmitt & Tạo Xung';
      }

      // 3. Kiểm tra các bộ nhớ song song & I2C/SPI
      if (clean.includes('28C') || clean.includes('62256') || clean.includes('24C') || clean.includes('W25Q') || desc.includes('eeprom') || desc.includes('sram') || desc.includes('bộ nhớ')) {
        return 'Bộ Nhớ & Chốt';
      }

      // 4. Kiểm tra giao tiếp & Bus driver
      if (clean.includes('MAX232') || clean.includes('MAX485') || clean.includes('CH340') || clean.includes('CP2102') || clean.includes('ULN2803') || clean.includes('ULN2003')) {
        return 'Bộ Đệm & Bus';
      }

      // 5. Kiểm tra theo từ khóa trong mô tả (Description Keyword matching)
      if (desc.includes('cổng đảo') || desc.includes('inverter') || desc.includes('nand') || desc.includes('nor') || desc.includes('xor') || desc.includes('xnor') || desc.includes('cổng and') || desc.includes('cổng or') || desc.includes('and-or')) {
        return 'Cổng Logic';
      }
      if (desc.includes('flip-flop') || desc.includes('latch') || desc.includes('chốt') || desc.includes('thanh ghi dữ liệu') || desc.includes('thanh ghi lưu trữ') || desc.includes('tập thanh ghi')) {
        return 'Bộ Nhớ & Chốt';
      }
      if (desc.includes('bộ đếm') || desc.includes('counter') || desc.includes('chia tần')) {
        return 'Bộ Đếm & Chia Tần';
      }
      if (desc.includes('thanh ghi dịch') || desc.includes('shift register') || desc.includes('sipo') || desc.includes('piso') || desc.includes('siso') || desc.includes('bộ dịch bit')) {
        return 'Thanh Ghi Dịch';
      }
      if (desc.includes('giải mã') || desc.includes('mã hóa') || desc.includes('chọn kênh') || desc.includes('dồn kênh') || desc.includes('tách kênh') || desc.includes('chọn dữ liệu') || desc.includes('multiplexer') || desc.includes('decoder') || desc.includes('7 đoạn') || desc.includes('7-segment')) {
        return 'Bộ Chọn & Giải Mã';
      }
      if (desc.includes('bộ đệm') || desc.includes('mạch lái') || desc.includes('bộ lái') || desc.includes('buffer') || desc.includes('transceiver') || desc.includes('thu phát bus') || desc.includes('line driver')) {
        return 'Bộ Đệm & Bus';
      }
      if (desc.includes('alu') || desc.includes('số học logic') || desc.includes('bộ cộng') || desc.includes('bộ nhân') || desc.includes('chẵn lẻ') || desc.includes('so sánh') || desc.includes('full adder') || desc.includes('comparator')) {
        return 'Số Học & So Sánh';
      }
      if (desc.includes('schmitt') || desc.includes('dao động') || desc.includes('tạo xung') || desc.includes('đơn ổn') || desc.includes('đa hài') || desc.includes('multivibrator') || desc.includes('timer')) {
        return 'Schmitt & Tạo Xung';
      }

      return 'Cổng Logic';
    }

    // =========================================================================
    // FEATURE 1.1: SUB-CATALOG PHÂN LOẠI CHỨC NĂNG SÂU CHO ANALOG / OP-AMP
    // =========================================================================

    const ANALOG_SUBCAT_LIST = [
      { id: 'Op-Amp Đa Dụng', label: 'Op-Amp Đa Dụng', icon: 'activity', desc: 'LM358, LM324, UA741, RC4558, MC1458, LF351/353/356, CA3140' },
      { id: 'Op-Amp JFET & Âm Thanh', label: 'JFET & Âm Thanh Hi-Fi', icon: 'volume-2', desc: 'TL071/072/074, TL082, NE5532, NE5534, OPA2134, LM833, MUSES' },
      { id: 'Op-Amp Chính Xác & Đo Lường', label: 'Chính Xác & Đo Lường', icon: 'gauge', desc: 'OP07, OP27/37/77, AD620, INA128/129, ICL7650, Zero-Drift, LTC1050' },
      { id: 'Op-Amp Rail-to-Rail & Nguồn Đơn', label: 'Rail-to-Rail & Nguồn Đơn', icon: 'sliders', desc: 'MCP6001/6002/6004, MCP601/602, LMC6482/6484, OPA340, AD822' },
      { id: 'Bộ So Sánh Điện Áp', label: 'So Sánh Điện Áp', icon: 'git-commit', desc: 'LM393, LM339, LM311, LM2903, TLC3702, LM319 (Comparators)' },
      { id: 'Định Thời & Tạo Sóng', label: 'Định Thời & Tạo Sóng', icon: 'clock', desc: 'NE555, LM555, TLC555, NE556, ICL8038, XR2206, CD4046 PLL, MAX038' },
      { id: 'Khuếch Đại Công Suất Âm Thanh', label: 'Công Suất Âm Thanh', icon: 'speaker', desc: 'LM386, TDA2030, TDA2050, TDA7297, TDA7294, TDA2822, PAM8403, LM1875' },
      { id: 'Tham Chiếu Áp & Mux/Switch Analog', label: 'Tham Chiếu & Switch Analog', icon: 'cpu', desc: 'TL431, TL432, LM385, LM336, AD584, CD4051, CD4052, CD4053, CD4066' }
    ];

    let currentAnalogSubCategory = 'Tất cả';

    function determineAnalogSubcategory(rawName, rawDesc = '') {
      if (!rawName) return 'Op-Amp Đa Dụng';
      const clean = String(rawName).toUpperCase().trim();
      const d = String(rawDesc || '').toLowerCase();

      // 1. Rail-to-Rail & Low Voltage Single-Supply
      if (/MCP600[124]|MCP60[12]|LMC648[24]|LMC662|OPA[23]?340|AD82[23]|AD860[65]|TS922|TLV237[124]/i.test(clean) || d.includes('rail-to-rail') || d.includes('rail to rail') || (d.includes('nguồn thấp') && d.includes('nguồn đơn'))) {
        return 'Op-Amp Rail-to-Rail & Nguồn Đơn';
      }

      // 2. Precision & Instrumentation
      if (/^(?:OP07|OP27|OP37|OP77|OP177|AD620|AD8421|INA12[896]|INA11[48]|INA13[28]|ICL7650|LTC1050|LT1028|AD524)/i.test(clean) || d.includes('instrumentation') || d.includes('đo lường') || d.includes('chính xác cao') || d.includes('zero-drift') || d.includes('chopper') || d.includes('ultra-low offset')) {
        return 'Op-Amp Chính Xác & Đo Lường';
      }

      // 3. JFET & Hi-Fi Audio Op-Amps
      if (/^(?:TL07[124]|TL08[124]|TL06[124]|NE553[24]|OPA2134|OPA134|OPA2604|OPA1612|OPA627|OPA2107|LM833|MUSES|AD712)/i.test(clean) || d.includes('jfet') || d.includes('âm thanh hi-fi') || d.includes('audio op-amp') || d.includes('low-noise audio') || d.includes('độ ồn siêu thấp') || d.includes('tiền khuếch đại âm thanh')) {
        return 'Op-Amp JFET & Âm Thanh';
      }

      // 4. Comparators
      if (/^(?:LM393|LM339|LM311|LM2903|LM2901|TLC370[24]|MAX902|MAX9140|CMP01|LM319)/i.test(clean) || d.includes('so sánh') || d.includes('comparator')) {
        return 'Bộ So Sánh Điện Áp';
      }

      // 5. Timers, Function Generators & PLL
      if (/^(?:NE555|LM555|TLC555|ICM7555|NE556|ICL8038|XR2206|CD4046|MAX038|NE567)/i.test(clean) || /(?:^|\D)555(?:\D|$)/.test(clean) || /(?:^|\D)556(?:\D|$)/.test(clean) || d.includes('định thời') || d.includes('timer') || d.includes('phát sóng') || d.includes('khóa pha') || d.includes('function generator') || d.includes('tạo xung')) {
        return 'Định Thời & Tạo Sóng';
      }

      // 6. Power Audio Amplifiers
      if (/^(?:LM386|TDA2030|TDA2050|TDA729[47]|TDA2822|PAM840[36]|TEA2025|LM1875|LM3886|TPA3116)/i.test(clean) || d.includes('công suất âm thanh') || d.includes('audio amp') || d.includes('class d') || d.includes('class ab') || d.includes('khuếch đại âm thanh') || d.includes('bridge amp')) {
        return 'Khuếch Đại Công Suất Âm Thanh';
      }

      // 7. Voltage References & Analog Switches/Mux
      if (/^(?:TL431|TL432|LM385|LM336|AD584|REF02|CD405[123]|CD4066|DG408|MAX318)/i.test(clean) || clean.includes('4051') || clean.includes('4052') || clean.includes('4053') || clean.includes('4066') || d.includes('tham chiếu') || d.includes('reference') || d.includes('bilateral switch') || d.includes('analog mux') || d.includes('công tắc analog') || d.includes('shunt regulator')) {
        return 'Tham Chiếu Áp & Mux/Switch Analog';
      }

      // 8. General Purpose Op-Amps
      if (/^(?:LM358|LM324|UA741|LM741|741|RC4558|MC1458|NJM4558|LM301|LF35[136]|CA3140|CA3130|LM258|LM2902)/i.test(clean) || d.includes('op-amp') || d.includes('opamp') || d.includes('thuật toán') || d.includes('operational amplifier')) {
        return 'Op-Amp Đa Dụng';
      }

      return 'Op-Amp Đa Dụng';
    }

