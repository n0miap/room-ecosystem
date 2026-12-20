// =========================================================================
// MODULE: PROJECT BLUEPRINTS (CƠ SỞ LÝ THUYẾT, BOM, CHECKLIST & TRA CỨU IC)
// Nguồn chuẩn hóa trực tiếp từ Manual PDF (sap1_8bit.tex, analog.tex) & Notion
// =========================================================================

window.PROJECT_BLUEPRINTS = [
  {
    id: 'sap1_8bit',
    shortName: 'SAP-1 8-Bit TTL',
    title: 'Máy Tính 8-Bit Thuần Logic TTL (SAP-1 Custom Computer)',
    subtitle: 'Thuần logic TTL 74LS + SRAM 6264, không MCU • Song song Proteus & Breadboard thực tế',
    icon: 'cpu',
    accent: 'sky',
    notionUrl: 'https://app.notion.com/p/42e001e7d9b281298497d4a831b69f92',
    manualTitle: 'Sổ Tay Thiết Kế & Lắp Ráp Máy Tính 8-Bit SAP-1 Tùy Biến (sap1_8bit.pdf)',
    defaultWarehouseProject: 'Breadboard máy tính 8-bit',
    powerSummary: '+5.00V chuẩn TTL (4.75V–5.25V) • OCP 250–400 mA/module (600–800 mA Full CPU)',
    safetyCallout: {
      title: 'Quy tắc an toàn nguồn & chống Bus Contention bắt buộc trước khi cấp điện',
      rules: [
        'Nguồn đơn +5.00V chuẩn TTL: Cấp chính xác +5.00V (dải an toàn 4.75V–5.25V, tuyệt đối không vượt +5.5V). Bật giới hạn dòng OCP = 250–400 mA khi test từng module (600–800 mA khi chạy full CPU).',
        'Chống Bus Contention (chập Bus): Tại mỗi chu kỳ xung nhịp chỉ tối đa 1 van 74LS245 được mở (~CE = 0). Trên Proteus bắt buộc dùng 2× 74LS257 cho dữ liệu nạp SRAM 6264 (trên Breadboard ưu tiên nâng cấp từ 74LS157 sang 74LS257 để tránh gồng dòng nóng chip).',
        'Cạm bẫy chân IC kinh điển: Nối A4–A12 của 6264 xuống GND; ~OE = NOT(~WE); chập chân 2 (J) & chân 3 (~K) trên cả 2 con 74LS195 + kéo trở 10kΩ xuống GND; nối tầng đúng Pin 12 (QD) (tránh nhầm Pin 11 ~QD).',
        'Mọi LED hiển thị bắt buộc qua trở 220Ω–330Ω: Tránh ghim áp ngõ ra TTL làm sai mức logic tầng sau.'
      ]
    },
    quickOverview: [
      {
        heading: 'Quy ước vận hành & Kiến trúc hệ thống',
        items: [
          'Chế độ PROG / RUN (74LS157 / 257): DIP Switch đấu Kênh A (chân 2, 5, 11, 14) → PROG = 0: Nạp tay (PROG); PROG = 1: Chạy tự động (RUN)',
          'Bộ nhớ SRAM 6264 (8K×8): Thay 2× 74LS189 (không đảo bit, bỏ 8 cổng NOT); cố định 16 byte đầu (A4–A12 = GND)',
          'ALU 8-Bit 3 nhánh: Cộng/Trừ bù 2 (74LS283 + 74LS86), Logic 4 phép (4× 74LS153), Dịch bit (2× 74LS195) — chọn độc quyền qua 74LS138',
          'Thanh ghi Cờ (Flag): 74LS173 chốt Carry (C4) và Zero (NOR 8 ngõ vào) theo CLK + ~FI'
        ]
      },
      {
        heading: 'Khác biệt Proteus vs. Breadboard & Thiết bị',
        items: [
          'RAM Data MUX: Proteus bắt buộc 2× 74LS257 (Hi-Z khi ~WE = 1); Breadboard đang chạy tạm 2× 74LS157 (nên nâng lên 74LS257)',
          'Mạch xung ghi RAM: Trên Proteus bỏ tụ 0.01µF + trở 1kΩ của Ben Eater, nối thẳng CLK và RI vào NAND 74LS00',
          'Chống dội & Lọc nguồn Breadboard: Mọi nút CLK phải qua Debounce; nối cầu rail +5V/GND khép kín 2 mép + tụ 100µF đầu board & 0.1µF (104) sát cụm IC',
          'Ký hiệu Proteus: Tam giác xanh lên = +5V (POWER); 3 gạch ngang giảm dần = GND (0V)'
        ]
      }
    ],
    safetyChecklist: [
      { id: 's1', text: 'Nguồn DC đặt chính xác +5.00V (không vượt 5.25V), đã bật giới hạn dòng OCP' },
      { id: 's2', text: 'Đã nối cầu rail +5V / GND khép kín hai nửa & hai mép trên mọi breadboard' },
      { id: 's3', text: 'Đã cắm tụ hóa 100µF ở đầu rail nguồn và tụ gốm 0.1µF (104) sát cụm IC' },
      { id: 's4', text: 'Đúng chiều khuyết U & chân nguồn: DIP-14 (14=+5V, 7=GND), DIP-16 (16/8), DIP-20 (20/10), DIP-28 6264 (28/14)' },
      { id: 's5', text: 'SRAM 6264: A4–A12 → GND, ~CE1 (20) → GND, CE2 (26) → +5V, ~OE (22) = NOT(~WE)' },
      { id: 's6', text: 'Kiểm tra không có 2 con 74LS245 nào cùng mở (~CE = 0) đồng thời lên W-Bus' },
      { id: 's7', text: 'Trên 74LS195: đã chập Pin 2 (J) & Pin 3 (~K), kéo trở 10kΩ xuống GND, nối tầng Pin 12 (QD)' },
      { id: 's8', text: 'Toàn bộ LED hiển thị đều mắc nối tiếp trở hạn dòng 220Ω–330Ω' }
    ],
    acceptanceChecklist: [
      { id: 'a1', text: 'Clock & PC: Đếm mượt 0000 → 1111 không nhảy cóc; Reset về 0000; HLT = 1 đóng băng nhịp' },
      { id: 'a2', text: 'MAR & SRAM 6264: Nạp tay PROG = 0 nhiều ô nhớ (10100101, 00111100...), quay lại đọc không sai bit' },
      { id: 'a3', text: 'Giải mã ALU 74LS138: Quét OP1 OP0 qua 00/01/10/11 — chỉ tối đa 1 chân ~Y xuống 0' },
      { id: 'a4', text: 'ALU Cộng/Trừ: Đạt 5 + 3 = 8, 5 - 3 = 2, và 255 + 1 = 0 bật cờ nhớ C4' },
      { id: 'a5', text: 'ALU Dịch bit: Load 1000 0000 (~SH/LD = 0) → dịch êm từng nấc không sáng dồn bit 1' },
      { id: 'a6', text: 'ALU Logic: Với A = 10101010, B = 11001100 đúng cả 4 phép AND / OR / XOR / NOT A' },
      { id: 'a7', text: 'Flag Register: Thử 5 - 5 = 0 chốt cờ Zero (Z = 1) và giữ nguyên sau khi đổi Input' },
      { id: 'a8', text: 'Chạy chương trình đầu tiên: LDA 14, ADD 15, OUT, HLT → Output hiển thị đúng 42 (0010 1010)' }
    ],
    roadmapTasks: [
      {
        id: '0.1',
        phase: 'GĐ 0: Chuẩn bị & Khung nguồn',
        title: '0.1 Dựng khung nguồn +5V, tụ lọc & bộ test Input/Output trên Breadboard',
        priority: 'P0 - Bắt buộc',
        defaultStatus: 'Chưa làm',
        modules: ['Toàn hệ thống'],
        ics: [],
        dod: 'Rail +5.00V khép kín toàn bộ board không sụt áp; 2 bộ DIP 8 nút (A, B) & dàn 8 LED Output hoạt động sạch.',
        notionUrl: 'https://app.notion.com/p/42e001e7d9b281c5bd25c19c7dfd044b',
        steps: [
          { id: '0.1_1', text: 'Nối cầu rail +5V / GND khép kín hai nửa & hai mép trên mọi breadboard', defaultDone: false },
          { id: '0.1_2', text: 'Gắn tụ hóa 100µF/16V đầu rail nguồn và chuẩn bị tụ gốm 0.1µF (104) sát từng cụm IC', defaultDone: false },
          { id: '0.1_3', text: 'Lắp 2 bộ DIP Switch 8 nút kèm trở kéo 10kΩ cho giả lập Input A & Input B', defaultDone: false },
          { id: '0.1_4', text: 'Lắp dàn 8 LED Output (mỗi LED nối tiếp trở 220Ω–330Ω) và làm sẵn 1 LED Probe kiểm tra nhanh', defaultDone: false }
        ]
      },
      {
        id: '1.1',
        phase: 'GĐ 1: Clock - PC - MAR',
        title: '1.1 Hoàn thiện & Test khối Clock (Chống dội + Halt/Reset) & Program Counter (PC)',
        priority: 'P0 - Bắt buộc',
        defaultStatus: 'Đang làm',
        modules: ['Clock & PC'],
        ics: ['74LS161', '74LS245', '74LS08', '74LS04', 'NE555'],
        dod: '74LS161 đếm mượt 0000→1111 không dội phím; Reset về 0000; HLT = 1 khóa nhịp; 74LS245 đẩy Bus qua ~CO.',
        notionUrl: 'https://app.notion.com/p/42e001e7d9b281d8b11fc61859c36d9b',
        steps: [
          { id: '1.1_1', text: 'Chốt sơ đồ Proteus: 74LS161 Pin 9 (~LOAD) → +5V, 74LS245 Pin 1 (DIR) → +5V (A→B), cụm 74LS08 + 74LS04 xử lý Halt và Reset', defaultDone: true },
          { id: '1.1_2', text: 'Lắp & test độc lập trên Breadboard: nối tạm Pin 19 (~CE) của 74LS245 xuống GND', defaultDone: false },
          { id: '1.1_3', text: 'Kiểm tra mạch chống dội CLK (bấm từng nhịp đếm đúng từng bước 0000 → 1111)', defaultDone: false },
          { id: '1.1_4', text: 'Kiểm tra tín hiệu Reset (~CLR Pin 1) và Halt (HLT = 1 dừng đếm lập tức)', defaultDone: false },
          { id: '1.1_5', text: 'Khi ghép W-Bus tổng, chuyển Pin 19 (~CE) sang tín hiệu điều khiển ~CO', defaultDone: false }
        ]
      },
      {
        id: '1.2',
        phase: 'GĐ 1: Clock - PC - MAR',
        title: '1.2 Hoàn thiện & Test khối MAR (74LS173 + 74LS157 chuyển PROG/RUN)',
        priority: 'P0 - Bắt buộc',
        defaultStatus: 'Đang làm',
        modules: ['MAR'],
        ics: ['74LS173', '74LS157'],
        dod: 'Chốt đúng 4 bit thấp từ W-Bus khi ~MI = 0; gạt PROG = 0/1 chuyển mượt giữa DIP 4 nút và MAR ra A0–A3.',
        notionUrl: 'https://app.notion.com/p/42e001e7d9b2811d85d3e6edb3b6ab5b',
        steps: [
          { id: '1.2_1', text: 'Chốt sơ đồ 74LS173: Pin 1, 2 (~OE1, ~OE2) & Pin 9 (~E1) → GND; Pin 10 (~E2) → ~MI; Pin 7 → CLK; Pin 15 → MR/CLR; D0–D3 (14,13,12,11) từ Bus; Q0–Q3 (3,4,5,6) sang Kênh B 74LS157', defaultDone: true },
          { id: '1.2_2', text: 'Chốt sơ đồ 74LS157: Pin 15 (~E) → GND; Pin 1 (A/~B) → PROG; Kênh A (2,5,11,14) từ DIP Switch 4 nút (đầu kia nối GND); ngõ ra 1Y–4Y (4,7,9,12) ra A0–A3 RAM', defaultDone: true },
          { id: '1.2_3', text: 'Test trên Breadboard: chế độ PROG = 0 gạt DIP 4 nút kiểm tra 4 LED địa chỉ khớp 100%', defaultDone: false },
          { id: '1.2_4', text: 'Test chế độ PROG = 1: nạp 4 bit thử vào 74LS173 bằng xung CLK khi ~MI = 0 và xác nhận giữ nguyên địa chỉ', defaultDone: false }
        ]
      },
      {
        id: '2.1',
        phase: 'GĐ 2: SRAM 6264 & Nạp tay',
        title: '2.1 Dựng khối SRAM 6264, mạch xung ghi (74LS00 + 74LS157) & đệm 74LS245',
        priority: 'P0 - Bắt buộc',
        defaultStatus: 'Đang làm',
        modules: ['SRAM 6264'],
        ics: ['6264', '74LS257', '74LS157', '74LS245', '74LS00', '74LS04'],
        dod: 'Nạp tay (PROG = 0) lưu đúng nhiều ô nhớ; chuyển PROG = 1 đọc ra W-Bus qua ~RO không sai bit, không Bus Contention.',
        notionUrl: 'https://app.notion.com/p/42e001e7d9b281ca95cfddc29b75940d',
        steps: [
          { id: '2.1_1', text: 'Chốt đấu chân 6264: A0–A3 (10,9,8,7) từ MAR; A4–A12 nối toàn bộ xuống GND; Pin 20 (~CE1) → GND; Pin 26 (CE2) → +5V', defaultDone: true },
          { id: '2.1_2', text: 'Chốt 74LS245 ra Bus: 6264 I/O vào cụm B, xuất Bus ở cụm A, Pin 1 (DIR) → GND (B→A), Pin 19 (~CE) → ~RO', defaultDone: true },
          { id: '2.1_3', text: 'Chốt mạch xung ghi 74LS00 (Pin 1=CLK, Pin 2=RI, bỏ RC cạnh xung trên Proteus) + 74LS157 #3 (Kênh A = nút ghi tay có pull-up, Kênh B = NAND out, Pin 4 1Y = ~WE chia 3 nhánh: 6264 ~WE Pin 27, 2× 74LS257 ~OE Pin 15, và qua cổng NOT vào 6264 ~OE Pin 22)', defaultDone: true },
          { id: '2.1_4', text: 'Test nạp tay PROG = 0 tại địa chỉ 0000, 0001, 0010 với 3 mẫu bit khác nhau rồi quay lại đọc kiểm tra lưu trữ bền vững', defaultDone: false },
          { id: '2.1_5', text: 'Nâng cấp 2× 74LS157 chọn dữ liệu trên Breadboard lên 2× 74LS257 (đồng bộ 100% với Proteus, triệt tiêu gồng dòng)', defaultDone: false }
        ]
      },
      {
        id: '3.1',
        phase: 'GĐ 3: ALU 3 Nhánh & Flag',
        title: '3.1 Lắp bộ giải mã 74LS138 & Bus ALU_OUT chung (Chống chập 3 nhánh ALU)',
        priority: 'P0 - Bắt buộc',
        defaultStatus: 'Chưa làm',
        modules: ['ALU Cộng/Trừ', 'ALU Logic', 'ALU Shift'],
        ics: ['74LS138', '74LS245'],
        dod: 'Thay đổi OP1 OP0 qua 00/01/10/11 xác nhận chỉ tối đa 1 ngõ ra ~Y0..~Y2 xuống mức 0; 11 cô lập Hi-Z toàn bộ ALU.',
        notionUrl: 'https://app.notion.com/p/42e001e7d9b281ff9179e6a4eb9d2275',
        steps: [
          { id: '3.1_1', text: 'Đấu 74LS138: Pin 6 (G1) → +5V; Pin 4, 5 (~G2A, ~G2B) & Pin 3 (C) → GND; Pin 1 = OP0, Pin 2 = OP1', defaultDone: false },
          { id: '3.1_2', text: 'Gắn 3 van 74LS245 đầu ra 3 nhánh gộp chung vào ALU_OUT0..7 (Pin 19 lần lượt nối ~Y0 Pin 15, ~Y1 Pin 14, ~Y2 Pin 13)', defaultDone: false },
          { id: '3.1_3', text: 'Dùng LED Probe đo kiểm tra bảng chân trị OP1 OP0: 00 → EN_ADD, 01 → EN_LOGIC, 10 → EN_SHIFT, 11 → Hi-Z (~Y3 bỏ trống)', defaultDone: false }
        ]
      },
      {
        id: '3.2',
        phase: 'GĐ 3: ALU 3 Nhánh & Flag',
        title: '3.2 Lắp & Test sống ALU Nhánh 1: Bộ Cộng/Trừ 8-bit (2× 74LS283 + 2× 74LS86)',
        priority: 'P0 - Bắt buộc',
        defaultStatus: 'Chưa làm',
        modules: ['ALU Cộng/Trừ'],
        ics: ['74LS283', '74LS86', '74LS245'],
        dod: 'Đạt 100% cả 3 bài test 5 + 3 = 8, 5 - 3 = 2, và 255 + 1 = 0 (cờ tràn C4 = 1).',
        notionUrl: 'https://app.notion.com/p/42e001e7d9b281b8a0cec6eb66e47d9b',
        steps: [
          { id: '3.2_1', text: 'Ghép tầng 2× 74LS283: nối C4 (Pin 9) của IC 4-bit thấp vào C0 (Pin 7) của IC 4-bit cao', defaultDone: false },
          { id: '3.2_2', text: 'Lắp 2× 74LS86 (8 cổng XOR) cho đầu vào B0–B7: nối chung 1 chân vào của cả 8 cổng với SU và kéo SU vào C0 (Pin 7) con 74LS283 thấp', defaultDone: false },
          { id: '3.2_3', text: 'Đưa 8 tổng Σ0–Σ7 qua 74LS245 (~CE = ~Y0) ra ALU_OUT', defaultDone: false },
          { id: '3.2_4', text: 'Test sống (OP1 OP0 = 00): 5 + 3 = 8 (SU = 0), 5 - 3 = 2 (SU = 1), 255 + 1 kiểm tra cờ C4 bật sáng', defaultDone: false }
        ]
      },
      {
        id: '3.3',
        phase: 'GĐ 3: ALU 3 Nhánh & Flag',
        title: '3.3 Lắp & Test sống ALU Nhánh 3: Bộ Dịch bit 8-bit (2× 74LS195)',
        priority: 'P0 - Bắt buộc',
        defaultStatus: 'Chưa làm',
        modules: ['ALU Shift'],
        ics: ['74LS195', '74LS245'],
        dod: 'Load 1000 0000 (~SH/LD = 0), gạt ~SH/LD = 1 kích từng nhịp CLK đèn dịch êm từng nấc không sáng dồn bit 1.',
        notionUrl: 'https://app.notion.com/p/42e001e7d9b28134a111fa60771be0b9',
        steps: [
          { id: '3.3_1', text: 'Nối chập Pin 2 (J) và Pin 3 (~K) trên cả 2 con 74LS195 để hoạt động như ngõ vào nối tiếp Din chuẩn', defaultDone: false },
          { id: '3.3_2', text: 'Kéo trở 10kΩ xuống GND ở cặp chân 2–3 của con đầu tiên (hoặc qua công tắc chọn bit dịch vào)', defaultDone: false },
          { id: '3.3_3', text: 'Nối tầng đúng Pin 12 (QD) con trước sang cặp chân 2–3 con sau (tuyệt đối không nhầm Pin 11 ~QD)', defaultDone: false },
          { id: '3.3_4', text: 'Đấu Pin 1 (~CLR) → +5V/Reset; Pin 9 (~SH/LD) nối chung; Pin 10 (CLK) qua mạch chống dội; 8 ngõ ra QA–QD qua 74LS245 (~CE = ~Y2)', defaultDone: false },
          { id: '3.3_5', text: 'Test sống (OP1 OP0 = 10): Load 1000 0000 → dịch 8 nhịp kiểm tra đèn tắt hết về 0000 0000', defaultDone: false }
        ]
      },
      {
        id: '3.4',
        phase: 'GĐ 3: ALU 3 Nhánh & Flag',
        title: '3.4 Lắp & Test sống ALU Nhánh 2: Bộ Logic 8-bit (AND, OR, XOR, NOT A + 4× 74LS153)',
        priority: 'P0 - Bắt buộc',
        defaultStatus: 'Chưa làm',
        modules: ['ALU Logic'],
        ics: ['74LS08', '74LS32', '74LS86', '74LS04', '74LS153', '74LS245'],
        dod: 'Với A = 1010 1010, B = 1100 1100, quét đủ 4 tổ hợp S1 S0 cho ra đúng 4 kết quả AND/OR/XOR/NOT A.',
        notionUrl: 'https://app.notion.com/p/42e001e7d9b281d4b4e7c38cc4066f10',
        steps: [
          { id: '3.4_1', text: 'Lắp 4 dàn cổng song song 8-bit: 2× 74LS08 (AND), 2× 74LS32 (OR), 2× 74LS86 (XOR), 2× 74LS04 (NOT A)', defaultDone: false },
          { id: '3.4_2', text: 'Đấu 4 con 74LS153 (mỗi con 2 bit): nối 1~G (Pin 1) & 2~G (Pin 15) của cả 4 con xuống GND; nối chung S0 (Pin 14) và S1 (Pin 2)', defaultDone: false },
          { id: '3.4_3', text: 'Đưa 8 ngõ ra Y của dàn 74LS153 qua 74LS245 (~CE = ~Y1) ra ALU_OUT', defaultDone: false },
          { id: '3.4_4', text: 'Test sống (OP1 OP0 = 01) với A = 1010 1010, B = 1100 1100: 00→1000 1000, 01→1110 1110, 10→0110 0110, 11→0101 0101', defaultDone: false }
        ]
      },
      {
        id: '3.5',
        phase: 'GĐ 3: ALU 3 Nhánh & Flag',
        title: '3.5 Lắp & Test sống khối Thanh ghi Cờ Flag Register (74LS173 + NOR 8 ngõ vào)',
        priority: 'P0 - Bắt buộc',
        defaultStatus: 'Chưa làm',
        modules: ['Flag Register'],
        ics: ['74LS173', '74LS32', '74LS04'],
        dod: 'Test 5 - 5 = 0 chốt đèn Zero (Z = 1) và giữ nguyên sau khi đổi Input; 255 + 1 chốt cờ Carry (C = 1).',
        notionUrl: 'https://app.notion.com/p/42e001e7d9b281f8a6a6e1b67f692460',
        steps: [
          { id: '3.5_1', text: 'Nối C4 (Pin 9 74LS283 cao) vào D0 (Pin 14) của 74LS173', defaultDone: false },
          { id: '3.5_2', text: 'Lắp mạch NOR 8 ngõ vào lấy từ ALU_OUT0–ALU_OUT7 (Z = 1 khi cả 8 bit đều bằng 0) đưa vào D1 (Pin 13)', defaultDone: false },
          { id: '3.5_3', text: 'Nối Pin 1, 2, 9 của 74LS173 xuống GND, Pin 10 vào ~FI, Pin 7 vào CLK, gắn 2 LED hiển thị cờ C (Q0) và Z (Q1)', defaultDone: false },
          { id: '3.5_4', text: 'Test sống: thử 5 - 5 = 0 khi ~FI = 0 + kích CLK → ngắt ~FI = 1 và đổi Input A, B xác nhận cờ Zero vẫn giữ nguyên trạng thái', defaultDone: false }
        ]
      },
      {
        id: '4.1',
        phase: 'GĐ 4: Reg A-B-IR & Control',
        title: '4.1 Mở rộng các thanh ghi CPU: Reg A (Accumulator), Reg B & Instruction Register (IR)',
        priority: 'P1 - Quan trọng',
        defaultStatus: 'Chưa làm',
        modules: ['Reg A-B-IR & Out'],
        ics: ['74LS173', '74LS245'],
        dod: 'Cả 3 thanh ghi chốt sạch 8 bit từ W-Bus; Reg A & IR (4 bit thấp) đẩy ngược Bus qua 74LS245 không xung đột.',
        notionUrl: 'https://app.notion.com/p/42e001e7d9b28169adc9fa21f84dd0ba',
        steps: [
          { id: '4.1_1', text: 'Dựng Thanh ghi A (2× 74LS173 + 1× 74LS245, tín hiệu ~AI, ~AO), ngõ ra cấp thẳng vào đầu vào A của ALU', defaultDone: false },
          { id: '4.1_2', text: 'Dựng Thanh ghi B (2× 74LS173, tín hiệu ~BI), ngõ ra cấp thẳng vào đầu vào B của ALU', defaultDone: false },
          { id: '4.1_3', text: 'Dựng Instruction Register IR (2× 74LS173 + 1× 74LS245, tín hiệu ~II, ~IO): 4 bit cao (Opcode) sang Control Unit, 4 bit thấp (Operand) ra Bus thấp', defaultDone: false }
        ]
      },
      {
        id: '4.2',
        phase: 'GĐ 4: Reg A-B-IR & Control',
        title: '4.2 Thiết kế & Dựng Khối Điều Khiển (Control Sequencer & Tập lệnh 16 Opcode)',
        priority: 'P1 - Quan trọng',
        defaultStatus: 'Chưa làm',
        modules: ['Control Unit'],
        ics: ['74LS161', '74LS138'],
        dod: 'Bộ đếm bước T0–T5 chạy tại cạnh xuống ~CLK; xuất đúng Control Word cho các lệnh cơ bản (LDA, ADD, SUB, STA, OUT, HLT) & mở rộng (AND/OR/XOR/NOT/SHL/JC/JZ).',
        notionUrl: 'https://app.notion.com/p/42e001e7d9b281b1af22f8abedf476da',
        steps: [
          { id: '4.2_1', text: 'Dựng bộ đếm bước T-state (74LS161 + 74LS138) kích theo cạnh xuống ~CLK', defaultDone: false },
          { id: '4.2_2', text: 'Lập bảng vi lệnh (Microcode) cho tập lệnh 4-bit Opcode + 2 cờ (C, Z) + 5 bit mở rộng ALU (OP1, OP0, S1, S0, ~SH/LD)', defaultDone: false },
          { id: '4.2_3', text: 'Nạp EEPROM 28C16/28C64 (hoặc dựng ma trận cổng logic trên Proteus & Breadboard) và test từng T-state', defaultDone: false }
        ]
      },
      {
        id: '4.3',
        phase: 'GĐ 4: Reg A-B-IR & Control',
        title: '4.3 Dựng Khối Hiển thị Ngõ ra (Output Register + LED / 7-Segment)',
        priority: 'P2 - Mở rộng',
        defaultStatus: 'Chưa làm',
        modules: ['Reg A-B-IR & Out'],
        ics: ['74LS173'],
        dod: 'Chốt dữ liệu 8 bit từ W-Bus khi ~OI = 0 và hiển thị rõ ràng dạng nhị phân (hoặc thập phân 7 đoạn).',
        notionUrl: 'https://app.notion.com/p/42e001e7d9b28142908dee7ed4bab750',
        steps: [
          { id: '4.3_1', text: 'Lắp 2× 74LS173 chốt 8 bit từ W-Bus qua tín hiệu ~OI + CLK', defaultDone: false },
          { id: '4.3_2', text: 'Gắn dàn 8 LED nhị phân (hoặc nâng cấp bộ giải mã EEPROM lái LED 7 đoạn hiển thị 0–255 / -128..+127)', defaultDone: false }
        ]
      },
      {
        id: '5.1',
        phase: 'GĐ 5: Tích hợp W-Bus & Chạy thử',
        title: '5.1 Tích hợp toàn bộ W-Bus 8-bit & Nghiệm thu chương trình đầu tiên (14 + 28 = 42)',
        priority: 'P1 - Quan trọng',
        defaultStatus: 'Chưa làm',
        modules: ['Toàn hệ thống'],
        ics: ['6264', '74LS245', '74LS161', '74LS173', '74LS257'],
        dod: 'CPU tự thực thi trọn chu kỳ Fetch–Decode–Execute từ SRAM 6264, hiển thị đúng 42 (0010 1010) và dừng tại HLT.',
        notionUrl: 'https://app.notion.com/p/42e001e7d9b281f4b5abdad2b52a27de',
        steps: [
          { id: '5.1_1', text: 'Kết nối toàn bộ module lên W-Bus 8-bit chung (đảm bảo thanh trở kéo xuống 10kΩ trên Bus nếu cần giữ trạng thái sạch khi toàn bộ Hi-Z)', defaultDone: false },
          { id: '5.1_2', text: 'Ở PROG = 0, nạp chương trình vào 6264: 0000: 1E (LDA 14), 0001: 2F (ADD 15), 0010: E0 (OUT), 0011: F0 (HLT), 1110: 0E (14), 1111: 1C (28)', defaultDone: false },
          { id: '5.1_3', text: 'Chuyển PROG = 1, nhấn Reset, chạy Clock chậm ~2 Hz quan sát từng nhịp T-state và nghiệm thu Output = 42 (0010 1010)', defaultDone: false },
          { id: '5.1_4', text: 'Kiểm thử thêm chương trình trừ (SUB), phép logic (AND/OR/XOR/NOT), dịch bit (SHL) và rẽ nhánh theo cờ (JC, JZ)', defaultDone: false }
        ]
      }
    ],
    bomItems: [
      { id: 'b1', name: '6264 SRAM (8K×8)', matchCodes: ['6264', 'HM6264', 'UM6264', 'CY6264', 'BS62LV64'], group: 'IC bộ nhớ & Bus', pkg: 'DIP-28', qtyNeeded: 1, qtyLabel: '1', module: 'SRAM 6264', note: 'Không đảo bit, thay 2× 74LS189; nối A4–A12 xuống GND.', defaultBought: true, icId: '6264', critical: true },
      { id: 'b2', name: '74LS245 (Octal Bus Transceiver)', matchCodes: ['74LS245', '74245'], group: 'IC bộ nhớ & Bus', pkg: 'DIP-20', qtyNeeded: 5, qtyLabel: '5 (+3 Full CPU)', module: 'PC (1), RAM (1), ALU (3), A/IR/Bus', note: 'DIR=1 (A→B), DIR=0 (B→A); chỉ mở 1 van ~CE=0 mỗi nhịp.', defaultBought: false, icId: '74LS245', critical: true },
      { id: 'b3', name: '74LS173 (4-Bit D-Type Register)', matchCodes: ['74LS173', '74173'], group: 'IC thanh ghi & MUX', pkg: 'DIP-16', qtyNeeded: 2, qtyLabel: '2 (+8 Full CPU)', module: 'MAR (1), Flag (1), Reg A/B/IR/Out', note: 'Pin 15 (CLR/MR) tích cực HIGH; Pin 9,10 (~E1,~E2) tích cực LOW.', defaultBought: false, icId: '74LS173', critical: true },
      { id: 'b4', name: '74LS157 (Quad 2-to-1 MUX)', matchCodes: ['74LS157', '74157'], group: 'IC thanh ghi & MUX', pkg: 'DIP-16', qtyNeeded: 2, qtyLabel: '2 (hoặc 4)', module: 'MAR (1), Xung ghi RAM (1)', note: 'PROG = 0 chọn Kênh A (DIP Switch), PROG = 1 chọn Kênh B (Auto).', defaultBought: true, icId: '74LS157', critical: false },
      { id: 'b5', name: '74LS257 (Quad 2-to-1 MUX 3-State)', matchCodes: ['74LS257', '74257'], group: 'IC thanh ghi & MUX', pkg: 'DIP-16', qtyNeeded: 2, qtyLabel: '2', module: 'SRAM 6264 (Data MUX)', note: 'Cùng chân 74LS157 nhưng có Hi-Z ở Pin 15 (~OE); bắt buộc trên Proteus, ưu tiên thay 74LS157 trên Breadboard.', defaultBought: false, icId: '74LS257', critical: true },
      { id: 'b6', name: '74LS161 (4-Bit Binary Counter)', matchCodes: ['74LS161', '74161'], group: 'IC thanh ghi & MUX', pkg: 'DIP-16', qtyNeeded: 1, qtyLabel: '1 (+1 Control)', module: 'Program Counter (PC), Ring Counter', note: 'Pin 9 (~LOAD) nối +5V khi đếm tiến (nối ~JMP khi mở rộng nhảy).', defaultBought: true, icId: '74LS161', critical: false },
      { id: 'b7', name: '74LS283 (4-Bit Full Adder)', matchCodes: ['74LS283', '74283'], group: 'IC ALU & Cổng logic', pkg: 'DIP-16', qtyNeeded: 2, qtyLabel: '2', module: 'ALU Nhánh 1 (Cộng/Trừ)', note: 'Nối C4 (Pin 9) con thấp → C0 (Pin 7) con cao; chân A/B/Σ xếp xen kẽ.', defaultBought: false, icId: '74LS283', critical: true },
      { id: 'b8', name: '74LS138 (3-to-8 Line Decoder)', matchCodes: ['74LS138', '74138'], group: 'IC ALU & Cổng logic', pkg: 'DIP-16', qtyNeeded: 1, qtyLabel: '1 (+1 Control)', module: 'Trọng tài 3 nhánh ALU, T-state', note: 'G1=+5V, ~G2A=~G2B=C=GND; đảm bảo tối đa 1 nhánh ALU mở.', defaultBought: false, icId: '74LS138', critical: true },
      { id: 'b9', name: '74LS153 (Dual 4-to-1 MUX)', matchCodes: ['74LS153', '74153'], group: 'IC ALU & Cổng logic', pkg: 'DIP-16', qtyNeeded: 4, qtyLabel: '4', module: 'ALU Nhánh 2 (Logic 8-bit)', note: 'Mỗi con xử lý 2 bit; nối chung 1~G, 2~G xuống GND và chung S1, S0.', defaultBought: false, icId: '74LS153', critical: false },
      { id: 'b10', name: '74LS195 (4-Bit Shift Register)', matchCodes: ['74LS195', '74195'], group: 'IC ALU & Cổng logic', pkg: 'DIP-16', qtyNeeded: 2, qtyLabel: '2', module: 'ALU Nhánh 3 (Dịch bit)', note: 'BẮT BUỘC chập Pin 2 (J) & Pin 3 (~K) + kéo 10kΩ xuống GND; nối tầng Pin 12 (QD).', defaultBought: false, icId: '74LS195', critical: true },
      { id: 'b11', name: '74LS86 (Quad 2-Input XOR)', matchCodes: ['74LS86', '7486'], group: 'IC ALU & Cổng logic', pkg: 'DIP-14', qtyNeeded: 4, qtyLabel: '4', module: 'ALU Cộng/Trừ (2) + ALU Logic (2)', note: 'Đảo bù 2 có điều khiển (SU) & phép XOR 8-bit.', defaultBought: false, icId: '74LS86', critical: false },
      { id: 'b12', name: '74LS08 (Quad 2-Input AND)', matchCodes: ['74LS08', '7408'], group: 'IC ALU & Cổng logic', pkg: 'DIP-14', qtyNeeded: 3, qtyLabel: '3 (+1)', module: 'Clock/Halt (1) + ALU Logic (2)', note: 'Kiểm tra thêm số lượng cho đủ 2 con làm tầng AND 8-bit.', defaultBought: true, icId: '74LS08', critical: false },
      { id: 'b13', name: '74LS32 (Quad 2-Input OR)', matchCodes: ['74LS32', '7432'], group: 'IC ALU & Cổng logic', pkg: 'DIP-14', qtyNeeded: 3, qtyLabel: '2–4 (+1)', module: 'ALU Logic (2) + NOR Flag Zero', note: 'Dùng gộp 8 bit ALU_OUT rồi đảo qua 74LS04 tạo cờ Zero.', defaultBought: false, icId: '74LS32', critical: false },
      { id: 'b14', name: '74LS04 (Hex Inverter / NOT)', matchCodes: ['74LS04', '7404'], group: 'IC ALU & Cổng logic', pkg: 'DIP-14', qtyNeeded: 3, qtyLabel: '3–4 (+1)', module: 'Clock, ~OE SRAM, ALU Logic (2)', note: 'Đã bỏ 8 cổng NOT đảo RAM nhờ dùng SRAM 6264.', defaultBought: true, icId: '74LS04', critical: false },
      { id: 'b15', name: '74LS00 (Quad 2-Input NAND)', matchCodes: ['74LS00', '7400'], group: 'IC ALU & Cổng logic', pkg: 'DIP-14', qtyNeeded: 1, qtyLabel: '1 (+1)', module: 'Mạch xung ghi RAM & SR Debounce', note: 'Pin 1=CLK, Pin 2=RI; có thể chập 2 ngõ vào làm cổng NOT đảo ~OE.', defaultBought: true, icId: '74LS00', critical: false },
      { id: 'b16', name: 'NE555 (Timer Clock & Debounce)', matchCodes: ['NE555', 'LM555', 'TLC555'], group: 'IC ALU & Cổng logic', pkg: 'DIP-8', qtyNeeded: 2, qtyLabel: '1–3', module: 'Clock (Astable + Monostable)', note: 'Chống dội tuyệt đối cho nút nhấn CLK tay.', defaultBought: true, icId: 'NE555', critical: false },
      { id: 'b17', name: 'DIP Switch 8 nút & 4 nút', matchCodes: ['DIP SWITCH', 'DIP-8P', 'DIP-4P'], group: 'Hiển thị & Công tắc', pkg: '8P (×3), 4P (×2)', qtyNeeded: 5, qtyLabel: '3 + 2', module: 'Input A/B, Data RAM, Địa chỉ MAR', note: 'Đấu Kênh A của 74LS157/257; gạt đóng mass = 0, mở = 1.', defaultBought: false, icId: null, critical: false },
      { id: 'b18', name: 'LED đơn 3mm/5mm & Nút nhấn cơ', matchCodes: ['LED', 'TACTILE', 'NUT NHAN'], group: 'Hiển thị & Công tắc', pkg: 'Đỏ/Xanh/Vàng + Tactile', qtyNeeded: 43, qtyLabel: '40 LED + 3 nút', module: 'W-Bus, ALU_OUT, PC, MAR, Flag, Man Input', note: 'Mọi LED bắt buộc đi kèm trở hạn dòng 220Ω–330Ω.', defaultBought: false, icId: null, critical: false },
      { id: 'b19', name: 'Điện trở 220Ω–330Ω (1/4W)', matchCodes: ['220', '330', '220R', '330R'], group: 'Trở & Tụ lọc', pkg: '1/4W', qtyNeeded: 50, qtyLabel: '50 (+30)', module: 'Toàn hệ thống (hạn dòng LED)', note: 'Tuyệt đối không cắm LED trực tiếp vào chân IC TTL.', defaultBought: false, icId: null, critical: true },
      { id: 'b20', name: 'Điện trở 10kΩ (1/4W)', matchCodes: ['10K', '10KOHM'], group: 'Trở & Tụ lọc', pkg: '1/4W', qtyNeeded: 30, qtyLabel: '30 (+20)', module: 'Pull-up/down nút nhấn, 74LS195, DIP', note: 'Bắt buộc kéo 10kΩ xuống GND ở cặp J/~K của 74LS195 đầu tiên.', defaultBought: false, icId: null, critical: true },
      { id: 'b21', name: 'Tụ gốm 0.1µF (104) & Tụ hóa 100µF/16V', matchCodes: ['104', '0.1UF', '100NF', '100UF'], group: 'Trở & Tụ lọc', pkg: '104 + 100µF', qtyNeeded: 50, qtyLabel: '40 + 10', module: 'Decoupling & Lọc nguồn mỗi Board', note: 'Cắm tụ 100µF đầu rail nguồn và 0.1µF sát chân VCC-GND mỗi cụm IC.', defaultBought: false, icId: null, critical: true },
      { id: 'b22', name: 'Breadboard 830 lỗ & Dây nhảy 22AWG', matchCodes: ['BREADBOARD', '830', '22AWG'], group: 'Breadboard & Dây', pkg: 'Loại tốt + lõi cứng', qtyNeeded: 6, qtyLabel: '6–8 (+4 Full)', module: 'Toàn hệ thống', note: 'Nối cầu rail +5V/GND khép kín hai mép; cắt dây lõi cứng sát mặt board.', defaultBought: false, icId: null, critical: false }
    ],
    icProfiles: [
      {
        id: '6264', code: '6264', title: '6264 — SRAM CMOS 8K×8 (Không đảo bit)', pkg: 'DIP-28',
        module: 'Khối RAM', powerPins: '+5V (Pin 28) • GND (Pin 14)',
        role: 'Bộ nhớ tĩnh CMOS 8.192×8 bit thay thế cho 2× 74LS189 của Ben Eater (bỏ được 8 cổng NOT). Dùng chung 8 chân I/O cho Đọc và Ghi.',
        principle: 'Đọc (Read): ~WE = 1, ~OE = 0. Ghi (Write): ~WE = 0, ~OE = 1. Mạch dự án đảo ~WE qua 74LS04 cấp vào ~OE nên không bao giờ vừa đọc vừa ghi cùng lúc.',
        traps: [
          'Cố định 16 byte đầu: A4–A12 (Pins 6,5,4,3,2,25,24,21,23) bắt buộc nối xuống GND (không thả nổi).',
          'Kích hoạt chip: Pin 20 (~CE1) → GND, Pin 26 (CE2) → +5V.',
          'Pin 22 (~OE) = NOT(~WE) từ cổng NOT/NAND; không bao giờ để ~WE và ~OE cùng bằng 0.'
        ],
        pins: [
          { num: 1, name: 'NC', type: 'nc', wireTo: 'Để trống (No Connect)' },
          { num: 2, name: 'A12', type: 'trap', wireTo: 'Nối GND (cố định 16 byte đầu)' },
          { num: 3, name: 'A7', type: 'trap', wireTo: 'Nối GND (cố định 16 byte đầu)' },
          { num: 4, name: 'A6', type: 'trap', wireTo: 'Nối GND (cố định 16 byte đầu)' },
          { num: 5, name: 'A5', type: 'trap', wireTo: 'Nối GND (cố định 16 byte đầu)' },
          { num: 6, name: 'A4', type: 'trap', wireTo: 'Nối GND (cố định 16 byte đầu)' },
          { num: 7, name: 'A3', type: 'io', wireTo: 'Pin 12 (4Y) của 74LS157 MAR' },
          { num: 8, name: 'A2', type: 'io', wireTo: 'Pin 9 (3Y) của 74LS157 MAR' },
          { num: 9, name: 'A1', type: 'io', wireTo: 'Pin 7 (2Y) của 74LS157 MAR' },
          { num: 10, name: 'A0', type: 'io', wireTo: 'Pin 4 (1Y) của 74LS157 MAR' },
          { num: 11, name: 'I/O1 (D0)', type: 'io', wireTo: 'Data MUX 74LS257 Y0 & 74LS245 B1' },
          { num: 12, name: 'I/O2 (D1)', type: 'io', wireTo: 'Data MUX 74LS257 Y1 & 74LS245 B2' },
          { num: 13, name: 'I/O3 (D2)', type: 'io', wireTo: 'Data MUX 74LS257 Y2 & 74LS245 B3' },
          { num: 14, name: 'VSS (GND)', type: 'gnd', wireTo: 'GND (0V)' },
          { num: 15, name: 'I/O4 (D3)', type: 'io', wireTo: 'Data MUX 74LS257 Y3 & 74LS245 B4' },
          { num: 16, name: 'I/O5 (D4)', type: 'io', wireTo: 'Data MUX 74LS257 Y4 & 74LS245 B5' },
          { num: 17, name: 'I/O6 (D5)', type: 'io', wireTo: 'Data MUX 74LS257 Y5 & 74LS245 B6' },
          { num: 18, name: 'I/O7 (D6)', type: 'io', wireTo: 'Data MUX 74LS257 Y6 & 74LS245 B7' },
          { num: 19, name: 'I/O8 (D7)', type: 'io', wireTo: 'Data MUX 74LS257 Y7 & 74LS245 B8' },
          { num: 20, name: '~CE1', type: 'ctrl', wireTo: 'GND (Active LOW — luôn kích hoạt)' },
          { num: 21, name: 'A10', type: 'trap', wireTo: 'Nối GND (cố định 16 byte đầu)' },
          { num: 22, name: '~OE', type: 'trap', wireTo: 'NOT(~WE_TOTAL) qua 74LS04 (Đọc=0, Ghi=1)' },
          { num: 23, name: 'A11', type: 'trap', wireTo: 'Nối GND (cố định 16 byte đầu)' },
          { num: 24, name: 'A9', type: 'trap', wireTo: 'Nối GND (cố định 16 byte đầu)' },
          { num: 25, name: 'A8', type: 'trap', wireTo: 'Nối GND (cố định 16 byte đầu)' },
          { num: 26, name: 'CE2', type: 'ctrl', wireTo: '+5V (Active HIGH — luôn kích hoạt)' },
          { num: 27, name: '~WE', type: 'ctrl', wireTo: 'Pin 4 (1Y = ~WE_TOTAL) từ 74LS157 #3' },
          { num: 28, name: 'VCC', type: 'vcc', wireTo: '+5.00V (kèm tụ 0.1µF sát Pin 28-14)' }
        ]
      },
      {
        id: '74LS245', code: '74LS245', title: '74LS245 — Octal Bidirectional Bus Transceiver (Tri-State)', pkg: 'DIP-20',
        module: 'PC, RAM, 3 nhánh ALU, Reg A, IR', powerPins: '+5V (Pin 20) • GND (Pin 10)',
        role: 'Van cổng 8-bit 3 trạng thái cô lập các khối khỏi W-Bus hoặc ALU_OUT. Hỗ trợ truyền 2 chiều A↔B.',
        principle: 'Pin 19 (~CE) = 1 → cả A và B về Hi-Z. Pin 19 (~CE) = 0 → dẫn theo Pin 1 (DIR): DIR = +5V truyền A→B; DIR = GND truyền B→A.',
        traps: [
          'Tại bất kỳ chu kỳ nào trên cùng Bus, chỉ tối đa 1 con 74LS245 được đặt ~CE = 0.',
          'Khối PC & ALU: DIR = +5V (A→B). Khối RAM 6264 (I/O vào B, Bus ra A): DIR = GND (B→A).'
        ],
        pins: [
          { num: 1, name: 'DIR', type: 'ctrl', wireTo: '+5V (A→B cho PC/ALU) hoặc GND (B→A cho RAM)' },
          { num: 2, name: 'A1', type: 'io', wireTo: 'Bit 0 phía A (Input PC/ALU hoặc W-Bus với RAM)' },
          { num: 3, name: 'A2', type: 'io', wireTo: 'Bit 1 phía A' },
          { num: 4, name: 'A3', type: 'io', wireTo: 'Bit 2 phía A' },
          { num: 5, name: 'A4', type: 'io', wireTo: 'Bit 3 phía A' },
          { num: 6, name: 'A5', type: 'io', wireTo: 'Bit 4 phía A (PC nối GND)' },
          { num: 7, name: 'A6', type: 'io', wireTo: 'Bit 5 phía A (PC nối GND)' },
          { num: 8, name: 'A7', type: 'io', wireTo: 'Bit 6 phía A (PC nối GND)' },
          { num: 9, name: 'A8', type: 'io', wireTo: 'Bit 7 phía A (PC nối GND)' },
          { num: 10, name: 'GND', type: 'gnd', wireTo: 'GND (0V)' },
          { num: 11, name: 'B8', type: 'io', wireTo: 'Bit 7 phía B (W-Bus hoặc 6264 I/O8)' },
          { num: 12, name: 'B7', type: 'io', wireTo: 'Bit 6 phía B' },
          { num: 13, name: 'B6', type: 'io', wireTo: 'Bit 5 phía B' },
          { num: 14, name: 'B5', type: 'io', wireTo: 'Bit 4 phía B' },
          { num: 15, name: 'B4', type: 'io', wireTo: 'Bit 3 phía B' },
          { num: 16, name: 'B3', type: 'io', wireTo: 'Bit 2 phía B' },
          { num: 17, name: 'B2', type: 'io', wireTo: 'Bit 1 phía B' },
          { num: 18, name: 'B1', type: 'io', wireTo: 'Bit 0 phía B (W-Bus hoặc 6264 I/O1)' },
          { num: 19, name: '~OE (~CE)', type: 'trap', wireTo: '~CO / ~RO / ~Y0..~Y2 (GND khi test độc lập)' },
          { num: 20, name: 'VCC', type: 'vcc', wireTo: '+5.00V' }
        ]
      },
      {
        id: '74LS173', code: '74LS173', title: '74LS173 — 4-Bit D-Type Register (Tri-State)', pkg: 'DIP-16',
        module: 'MAR, Flag Register, (Reg A, B, IR, Out)', powerPins: '+5V (Pin 16) • GND (Pin 8)',
        role: 'Thanh ghi 4-bit chốt đồng bộ tại cạnh lên CLK khi cả ~E1 và ~E2 bằng 0.',
        principle: 'Pin 1, 2 (~OE1, ~OE2) nối GND để Q0–Q3 luôn xuất ra LED/tầng sau. Pin 9 (~E1) nối GND, Pin 10 (~E2) nhận ~MI / ~FI / ~AI.',
        traps: [
          'CẠM BẪY CỰC TÍNH: Pin 15 (CLR/MR) tích cực mức CAO (HIGH = xóa về 0000), ngược hoàn toàn với ~CLR của 74LS161/195!',
          'Pin 9 & 10 (~E1, ~E2) tích cực mức THẤP (0 mới cho phép nạp ở cạnh lên CLK).'
        ],
        pins: [
          { num: 1, name: '~OE1', type: 'ctrl', wireTo: 'GND (luôn mở ngõ ra Q)' },
          { num: 2, name: '~OE2', type: 'ctrl', wireTo: 'GND (luôn mở ngõ ra Q)' },
          { num: 3, name: 'Q0', type: 'io', wireTo: 'Ngõ ra bit 0 (MAR→157 1B / Flag Carry C)' },
          { num: 4, name: 'Q1', type: 'io', wireTo: 'Ngõ ra bit 1 (MAR→157 2B / Flag Zero Z)' },
          { num: 5, name: 'Q2', type: 'io', wireTo: 'Ngõ ra bit 2' },
          { num: 6, name: 'Q3', type: 'io', wireTo: 'Ngõ ra bit 3' },
          { num: 7, name: 'CLK', type: 'ctrl', wireTo: 'System CLK (chốt cạnh lên ↑)' },
          { num: 8, name: 'GND', type: 'gnd', wireTo: 'GND (0V)' },
          { num: 9, name: '~E1', type: 'ctrl', wireTo: 'GND (Enable 1 luôn bật)' },
          { num: 10, name: '~E2', type: 'ctrl', wireTo: '~MI (MAR) / ~FI (Flag) / ~AI / ~BI / ~II / ~OI' },
          { num: 11, name: 'D3', type: 'io', wireTo: 'Ngõ vào bit 3 (từ W-Bus)' },
          { num: 12, name: 'D2', type: 'io', wireTo: 'Ngõ vào bit 2 (từ W-Bus)' },
          { num: 13, name: 'D1', type: 'io', wireTo: 'Ngõ vào bit 1 (W-Bus / NOR 8-bit Zero)' },
          { num: 14, name: 'D0', type: 'io', wireTo: 'Ngõ vào bit 0 (W-Bus / C4 Carry)' },
          { num: 15, name: 'CLR (MR)', type: 'trap', wireTo: 'RESET (Active HIGH: 1=Xóa 0000, bình thường=0)' },
          { num: 16, name: 'VCC', type: 'vcc', wireTo: '+5.00V' }
        ]
      },
      {
        id: '74LS257', code: '74LS257', title: '74LS257 — Quad 2-to-1 MUX (Ngõ ra 3 trạng thái Hi-Z)', pkg: 'DIP-16',
        module: 'SRAM 6264 Data MUX (2 con = 8 bit)', powerPins: '+5V (Pin 16) • GND (Pin 8)',
        role: 'Chọn 8 bit dữ liệu nạp vào 6264 giữa DIP Switch (Kênh A, PROG=0) và W-Bus (Kênh B, PROG=1), đồng thời tự ngắt Hi-Z khi đọc RAM.',
        principle: 'Chân 1–16 giống hệt 74LS157 nhưng Pin 15 (~OE) đưa toàn bộ ngõ ra Y về Hi-Z khi Pin 15 = 1.',
        traps: [
          'BẮT BUỘC dùng trên Proteus và khuyến nghị nâng cấp trên Breadboard thay cho 74LS157 ở khối Data RAM.',
          'Pin 15 (~OE) nối ~WE_TOTAL: khi không ghi (~WE=1), 74LS257 ngắt Hi-Z để không đấu chọi với I/O của SRAM 6264.'
        ],
        pins: [
          { num: 1, name: 'A/~B', type: 'ctrl', wireTo: 'PROG (0 = Kênh A DIP Switch, 1 = Kênh B W-Bus)' },
          { num: 2, name: '1A', type: 'io', wireTo: 'DIP Switch Data bit 0 (hoặc bit 4)' },
          { num: 3, name: '1B', type: 'io', wireTo: 'W-Bus bit 0 (hoặc bit 4)' },
          { num: 4, name: '1Y', type: 'io', wireTo: '6264 I/O1 (D0) hoặc I/O5 (D4)' },
          { num: 5, name: '2A', type: 'io', wireTo: 'DIP Switch Data bit 1 (hoặc bit 5)' },
          { num: 6, name: '2B', type: 'io', wireTo: 'W-Bus bit 1 (hoặc bit 5)' },
          { num: 7, name: '2Y', type: 'io', wireTo: '6264 I/O2 (D1) hoặc I/O6 (D5)' },
          { num: 8, name: 'GND', type: 'gnd', wireTo: 'GND (0V)' },
          { num: 9, name: '3Y', type: 'io', wireTo: '6264 I/O3 (D2) hoặc I/O7 (D6)' },
          { num: 10, name: '3B', type: 'io', wireTo: 'W-Bus bit 2 (hoặc bit 6)' },
          { num: 11, name: '3A', type: 'io', wireTo: 'DIP Switch Data bit 2 (hoặc bit 6)' },
          { num: 12, name: '4Y', type: 'io', wireTo: '6264 I/O4 (D3) hoặc I/O8 (D7)' },
          { num: 13, name: '4B', type: 'io', wireTo: 'W-Bus bit 3 (hoặc bit 7)' },
          { num: 14, name: '4A', type: 'io', wireTo: 'DIP Switch Data bit 3 (hoặc bit 7)' },
          { num: 15, name: '~OE', type: 'trap', wireTo: '~WE_TOTAL (Pin 4 1Y của 74LS157 #3 — Hi-Z khi = 1)' },
          { num: 16, name: 'VCC', type: 'vcc', wireTo: '+5.00V' }
        ]
      },
      {
        id: '74LS157', code: '74LS157', title: '74LS157 — Quad 2-to-1 Multiplexer (Thường trực)', pkg: 'DIP-16',
        module: 'MAR (1), Xung ghi RAM (1)', powerPins: '+5V (Pin 16) • GND (Pin 8)',
        role: 'Bộ dồn kênh 4-bit 2-sang-1 dùng cho địa chỉ MAR (chọn DIP 4P vs MAR) và chọn xung ghi RAM (chọn Man Input vs NAND).',
        principle: 'Pin 1 (A/~B) = PROG: mức 0 chọn Kênh A (nạp tay), mức 1 chọn Kênh B (chạy tự động).',
        traps: [
          'Pin 15 (~E) trên 74LS157 KHÔNG có Hi-Z (nếu ~E=1 sẽ kéo ngõ ra về 0V) — vì vậy trên đường Data 6264 phải dùng 74LS257.',
          'Trên MAR & Xung ghi: Pin 15 nối GND; DIP/Nút nhấn đấu hết vào Kênh A (Pins 2,5,11,14).'
        ],
        pins: [
          { num: 1, name: 'A/~B', type: 'ctrl', wireTo: 'PROG (0 = Kênh A Nạp tay, 1 = Kênh B Tự động)' },
          { num: 2, name: '1A', type: 'io', wireTo: 'MAR: DIP A0 | Xung ghi: Man Input (nút ghi tay)' },
          { num: 3, name: '1B', type: 'io', wireTo: 'MAR: Q0 74LS173 | Xung ghi: Pin 3 NAND 74LS00' },
          { num: 4, name: '1Y', type: 'io', wireTo: 'MAR: A0 6264 | Xung ghi: ~WE_TOTAL' },
          { num: 5, name: '2A', type: 'io', wireTo: 'MAR: DIP A1' },
          { num: 6, name: '2B', type: 'io', wireTo: 'MAR: Q1 74LS173' },
          { num: 7, name: '2Y', type: 'io', wireTo: 'MAR: A1 6264' },
          { num: 8, name: 'GND', type: 'gnd', wireTo: 'GND (0V)' },
          { num: 9, name: '3Y', type: 'io', wireTo: 'MAR: A2 6264' },
          { num: 10, name: '3B', type: 'io', wireTo: 'MAR: Q2 74LS173' },
          { num: 11, name: '3A', type: 'io', wireTo: 'MAR: DIP A2' },
          { num: 12, name: '4Y', type: 'io', wireTo: 'MAR: A3 6264' },
          { num: 13, name: '4B', type: 'io', wireTo: 'MAR: Q3 74LS173' },
          { num: 14, name: '4A', type: 'io', wireTo: 'MAR: DIP A3' },
          { num: 15, name: '~E', type: 'trap', wireTo: 'GND (Không có Hi-Z như 74LS257!)' },
          { num: 16, name: 'VCC', type: 'vcc', wireTo: '+5.00V' }
        ]
      },
      {
        id: '74LS161', code: '74LS161', title: '74LS161 — Synchronous 4-Bit Binary Counter', pkg: 'DIP-16',
        module: 'Program Counter (PC) & T-state Sequencer', powerPins: '+5V (Pin 16) • GND (Pin 8)',
        role: 'Bộ đếm nhị phân 4-bit (0000→1111) cho Program Counter và bộ đếm bước vi lệnh T0–T5.',
        principle: 'Khi ENP = ENT = CE = 1 và ~LOAD = 1, mỗi cạnh lên CLK (Pin 2) tăng Q0–Q3 thêm 1. ~CLR = 0 xóa ngay về 0000.',
        traps: [
          'Pin 9 (~LOAD) PHẢI nối +5V nếu chỉ đếm tiến (nếu để 0, chip sẽ nạp P0–P3 liên tục không đếm!). Sau này thêm JMP mới nối ~JMP.',
          'Pin 1 (~CLR) tích cực LOW (nối ~RESET), ngược với Pin 15 (CLR HIGH) của 74LS173.'
        ],
        pins: [
          { num: 1, name: '~CLR', type: 'ctrl', wireTo: '~RESET (Active LOW: 0=Reset 0000, bình thường=+5V)' },
          { num: 2, name: 'CLK', type: 'ctrl', wireTo: 'System CLK (qua cổng Halt 74LS08)' },
          { num: 3, name: 'P0', type: 'io', wireTo: 'W-Bus[0] khi có lệnh JMP (hoặc GND)' },
          { num: 4, name: 'P1', type: 'io', wireTo: 'W-Bus[1] (hoặc GND)' },
          { num: 5, name: 'P2', type: 'io', wireTo: 'W-Bus[2] (hoặc GND)' },
          { num: 6, name: 'P3', type: 'io', wireTo: 'W-Bus[3] (hoặc GND)' },
          { num: 7, name: 'ENP', type: 'ctrl', wireTo: 'CE (Counter Enable: +5V khi test)' },
          { num: 8, name: 'GND', type: 'gnd', wireTo: 'GND (0V)' },
          { num: 9, name: '~LOAD', type: 'trap', wireTo: '+5V (đếm tiến) hoặc ~JMP (khi mở rộng JMP)' },
          { num: 10, name: 'ENT', type: 'ctrl', wireTo: 'CE (Nối chung Pin 7 ENP)' },
          { num: 11, name: 'Q3 (MSB)', type: 'io', wireTo: 'Pin 5 (A4) của 74LS245 PC' },
          { num: 12, name: 'Q2', type: 'io', wireTo: 'Pin 4 (A3) của 74LS245 PC' },
          { num: 13, name: 'Q1', type: 'io', wireTo: 'Pin 3 (A2) của 74LS245 PC' },
          { num: 14, name: 'Q0 (LSB)', type: 'io', wireTo: 'Pin 2 (A1) của 74LS245 PC' },
          { num: 15, name: 'RCO', type: 'nc', wireTo: 'Ripple Carry Out (để trống)' },
          { num: 16, name: 'VCC', type: 'vcc', wireTo: '+5.00V' }
        ]
      },
      {
        id: '74LS283', code: '74LS283', title: '74LS283 — 4-Bit Binary Full Adder (Fast Carry)', pkg: 'DIP-16',
        module: 'ALU Nhánh 1: Cộng / Trừ 8-bit (2 con)', powerPins: '+5V (Pin 16) • GND (Pin 8)',
        role: 'Bộ cộng toàn phần 4-bit nhìn trước nhớ (Carry Look-Ahead). Ghép 2 con thành bộ cộng/trừ 8-bit bù 2.',
        principle: 'Tính Σ = A + B + C0. Kết nối C4 (Pin 9) của IC 4-bit thấp sang C0 (Pin 7) của IC 4-bit cao. Con thấp nhận C0 = SU.',
        traps: [
          'Chân A, B, SUM của 74LS283 xếp XEN KẼ hai bên (không thẳng hàng!), chú ý A1/B1/SUM1 là bit 0 (LSB), A4/B4/SUM4 là bit 3 (MSB).',
          'Đừng nhầm Pin 9 (C4) sang Pin 7 (C0) khi ghép tầng giữa 2 chip.'
        ],
        pins: [
          { num: 1, name: 'SUM1 (Bit 0)', type: 'io', wireTo: '74LS245 #1 (Σ0 hoặc Σ4)' },
          { num: 2, name: 'B2 (Bit 1)', type: 'io', wireTo: 'Ngõ ra cổng XOR 74LS86 bit 1/5' },
          { num: 3, name: 'A2 (Bit 1)', type: 'io', wireTo: 'Thanh ghi A bit 1/5' },
          { num: 4, name: 'SUM2 (Bit 1)', type: 'io', wireTo: '74LS245 #1 (Σ1 hoặc Σ5)' },
          { num: 5, name: 'A1 (Bit 0)', type: 'io', wireTo: 'Thanh ghi A bit 0/4' },
          { num: 6, name: 'B1 (Bit 0)', type: 'io', wireTo: 'Ngõ ra cổng XOR 74LS86 bit 0/4' },
          { num: 7, name: 'C0 (Carry In)', type: 'trap', wireTo: 'Con thấp: SU (0=Cộng, 1=Trừ) | Con cao: Pin 9 con thấp' },
          { num: 8, name: 'GND', type: 'gnd', wireTo: 'GND (0V)' },
          { num: 9, name: 'C4 (Carry Out)', type: 'trap', wireTo: 'Con thấp: sang Pin 7 con cao | Con cao: vào D0 Flag' },
          { num: 10, name: 'SUM4 (Bit 3)', type: 'io', wireTo: '74LS245 #1 (Σ3 hoặc Σ7)' },
          { num: 11, name: 'B4 (Bit 3)', type: 'io', wireTo: 'Ngõ ra cổng XOR 74LS86 bit 3/7' },
          { num: 12, name: 'A4 (Bit 3)', type: 'io', wireTo: 'Thanh ghi A bit 3/7' },
          { num: 13, name: 'SUM3 (Bit 2)', type: 'io', wireTo: '74LS245 #1 (Σ2 hoặc Σ6)' },
          { num: 14, name: 'A3 (Bit 2)', type: 'io', wireTo: 'Thanh ghi A bit 2/6' },
          { num: 15, name: 'B3 (Bit 2)', type: 'io', wireTo: 'Ngõ ra cổng XOR 74LS86 bit 2/6' },
          { num: 16, name: 'VCC', type: 'vcc', wireTo: '+5.00V' }
        ]
      },
      {
        id: '74LS138', code: '74LS138', title: '74LS138 — 3-to-8 Line Decoder (Trọng tài ALU)', pkg: 'DIP-16',
        module: 'Trọng tài 3 nhánh ALU & Control T-state', powerPins: '+5V (Pin 16) • GND (Pin 8)',
        role: 'Đảm bảo tại mỗi thời điểm chỉ có tối đa 1 nhánh ALU được mở van 74LS245 xuất ra ALU_OUT, chống tuyệt đối chập Bus.',
        principle: 'Với G1=+5V, ~G2A=~G2B=C=GND: OP1 OP0 = 00 → ~Y0=0 (ADD); 01 → ~Y1=0 (LOGIC); 10 → ~Y2=0 (SHIFT); 11 → ~Y3=0 (bỏ trống → Hi-Z).',
        traps: [
          'Cả 3 chân Enable (Pin 6 = +5V, Pin 4 & 5 = GND) phải đấu đúng, nếu thiếu 1 chân thì toàn bộ ~Y0..~Y7 treo ở 1 (mất ALU).',
          'Chú ý thứ tự ngõ ra: ~Y0 ở Pin 15, ~Y1 ở Pin 14, ~Y2 ở Pin 13, ~Y3 ở Pin 12 (giảm dần từ 15 xuống).'
        ],
        pins: [
          { num: 1, name: 'A (OP0)', type: 'ctrl', wireTo: 'Bit chọn ALU thấp OP0' },
          { num: 2, name: 'B (OP1)', type: 'ctrl', wireTo: 'Bit chọn ALU cao OP1' },
          { num: 3, name: 'C', type: 'ctrl', wireTo: 'GND (chỉ dùng 4 tổ hợp 00..11)' },
          { num: 4, name: '~G2A', type: 'ctrl', wireTo: 'GND (Active LOW)' },
          { num: 5, name: '~G2B', type: 'ctrl', wireTo: 'GND (Active LOW)' },
          { num: 6, name: 'G1', type: 'ctrl', wireTo: '+5V (Active HIGH)' },
          { num: 7, name: '~Y7', type: 'nc', wireTo: 'Không dùng' },
          { num: 8, name: 'GND', type: 'gnd', wireTo: 'GND (0V)' },
          { num: 9, name: '~Y6', type: 'nc', wireTo: 'Không dùng' },
          { num: 10, name: '~Y5', type: 'nc', wireTo: 'Không dùng' },
          { num: 11, name: '~Y4', type: 'nc', wireTo: 'Không dùng' },
          { num: 12, name: '~Y3', type: 'trap', wireTo: 'BỎ TRỐNG (OP1 OP0 = 11 → cô lập Hi-Z toàn ALU)' },
          { num: 13, name: '~Y2 (EN_SHIFT)', type: 'ctrl', wireTo: 'Pin 19 (~CE) của 74LS245 #3 (Dịch bit)' },
          { num: 14, name: '~Y1 (EN_LOGIC)', type: 'ctrl', wireTo: 'Pin 19 (~CE) của 74LS245 #2 (Logic)' },
          { num: 15, name: '~Y0 (EN_ADD)', type: 'ctrl', wireTo: 'Pin 19 (~CE) của 74LS245 #1 (Cộng/Trừ)' },
          { num: 16, name: 'VCC', type: 'vcc', wireTo: '+5.00V' }
        ]
      },
      {
        id: '74LS153', code: '74LS153', title: '74LS153 — Dual 4-to-1 Multiplexer', pkg: 'DIP-16',
        module: 'ALU Nhánh 2: Bộ Logic 8-bit (4 con)', powerPins: '+5V (Pin 16) • GND (Pin 8)',
        role: 'Mỗi IC chọn 1 trong 4 phép toán (I0=AND, I1=OR, I2=XOR, I3=NOT A) cho 2 bit song song theo mã chọn S1 S0.',
        principle: 'Khi 1~G (Pin 1) và 2~G (Pin 15) = GND: S1 S0 = 00 chọn I0 (AND); 01 chọn I1 (OR); 10 chọn I2 (XOR); 11 chọn I3 (NOT A).',
        traps: [
          'Cả hai chân Enable Pin 1 (1~G) và Pin 15 (2~G) trên cả 4 con phải nối xuống GND.',
          'Thứ tự chân dữ liệu xếp ngược từ I3→I0 (Pin 3..6 và Pin 13..10) — dễ cắm nhầm chiều bit!'
        ],
        pins: [
          { num: 1, name: '1~G', type: 'ctrl', wireTo: 'GND (Enable kênh 1)' },
          { num: 2, name: 'S1', type: 'ctrl', wireTo: 'Tín hiệu chọn S1 chung (bit cao)' },
          { num: 3, name: '1I3', type: 'io', wireTo: 'Cổng NOT A (74LS04) bit chẵn' },
          { num: 4, name: '1I2', type: 'io', wireTo: 'Cổng XOR (74LS86) bit chẵn' },
          { num: 5, name: '1I1', type: 'io', wireTo: 'Cổng OR (74LS32) bit chẵn' },
          { num: 6, name: '1I0', type: 'io', wireTo: 'Cổng AND (74LS08) bit chẵn' },
          { num: 7, name: '1Y', type: 'io', wireTo: '74LS245 #2 (bit chẵn ra ALU_OUT)' },
          { num: 8, name: 'GND', type: 'gnd', wireTo: 'GND (0V)' },
          { num: 9, name: '2Y', type: 'io', wireTo: '74LS245 #2 (bit lẻ ra ALU_OUT)' },
          { num: 10, name: '2I0', type: 'io', wireTo: 'Cổng AND (74LS08) bit lẻ' },
          { num: 11, name: '2I1', type: 'io', wireTo: 'Cổng OR (74LS32) bit lẻ' },
          { num: 12, name: '2I2', type: 'io', wireTo: 'Cổng XOR (74LS86) bit lẻ' },
          { num: 13, name: '2I3', type: 'io', wireTo: 'Cổng NOT A (74LS04) bit lẻ' },
          { num: 14, name: 'S0', type: 'ctrl', wireTo: 'Tín hiệu chọn S0 chung (bit thấp)' },
          { num: 15, name: '2~G', type: 'ctrl', wireTo: 'GND (Enable kênh 2)' },
          { num: 16, name: 'VCC', type: 'vcc', wireTo: '+5.00V' }
        ]
      },
      {
        id: '74LS195', code: '74LS195', title: '74LS195 — 4-Bit Parallel-Access Shift Register', pkg: 'DIP-16',
        module: 'ALU Nhánh 3: Bộ Dịch bit 8-bit (2 con)', powerPins: '+5V (Pin 16) • GND (Pin 8)',
        role: 'Thanh ghi dịch 4-bit đồng bộ cạnh lên CLK: vừa nạp song song A0–A7 (~SH/LD=0), vừa dịch nối tiếp QA→QB→QC→QD (~SH/LD=1).',
        principle: 'Tầng đầu là JK Flip-Flop với chân 3 là ~K (tích cực đảo). Nối chập Pin 2 (J) & Pin 3 (~K) tạo ngõ vào D chuẩn: 0 thì reset, 1 thì set.',
        traps: [
          'CẠM BẪY #1: Bắt buộc nối chập Pin 2 (J) và Pin 3 (~K) trên CẢ 2 IC (nếu để hở ~K, chip bị kẹt sáng dồn toàn bit 1!).',
          'CẠM BẪY #2: Kéo trở 10kΩ xuống GND tại cặp 2–3 con đầu tiên để không tự hút nhiễu mức 1.',
          'CẠM BẪY #3: Nối tầng đúng Pin 12 (QD) sang cặp 2–3 con sau — TUYỆT ĐỐI không cắm nhầm Pin 11 (~QD đảo bit).',
          'CẠM BẪY #4: Pin 10 (CLK) bắt buộc qua mạch chống dội phím.'
        ],
        pins: [
          { num: 1, name: '~CLR', type: 'ctrl', wireTo: '+5V (hoặc ~RESET chung)' },
          { num: 2, name: 'J (Din)', type: 'trap', wireTo: 'CHẬP PIN 3 (~K) + Con 1 kéo 10kΩ GND / Con 2 nhận QD con 1' },
          { num: 3, name: '~K (Tie J)', type: 'trap', wireTo: 'CHẬP CHẶT VỚI PIN 2 (J)!' },
          { num: 4, name: 'A (P0)', type: 'io', wireTo: 'Input A bit 0 (hoặc bit 4)' },
          { num: 5, name: 'B (P1)', type: 'io', wireTo: 'Input A bit 1 (hoặc bit 5)' },
          { num: 6, name: 'C (P2)', type: 'io', wireTo: 'Input A bit 2 (hoặc bit 6)' },
          { num: 7, name: 'D (P3)', type: 'io', wireTo: 'Input A bit 3 (hoặc bit 7)' },
          { num: 8, name: 'GND', type: 'gnd', wireTo: 'GND (0V)' },
          { num: 9, name: '~SH/LD', type: 'ctrl', wireTo: '0 = Load song song A0–A7 | 1 = Shift dịch bit' },
          { num: 10, name: 'CLK', type: 'trap', wireTo: 'System CLK (BẮT BUỘC chống dội phím!)' },
          { num: 11, name: '~QD', type: 'trap', wireTo: 'KHÔNG DÙNG! (Ngõ ra đảo — rất dễ cắm nhầm thay cho Pin 12)' },
          { num: 12, name: 'QD (Q3)', type: 'trap', wireTo: '74LS245 #3 bit 3/7 & Con 1 nối sang Pin 2-3 con 2' },
          { num: 13, name: 'QC (Q2)', type: 'io', wireTo: '74LS245 #3 bit 2/6' },
          { num: 14, name: 'QB (Q1)', type: 'io', wireTo: '74LS245 #3 bit 1/5' },
          { num: 15, name: 'QA (Q0)', type: 'io', wireTo: '74LS245 #3 bit 0/4' },
          { num: 16, name: 'VCC', type: 'vcc', wireTo: '+5.00V' }
        ]
      },
      {
        id: '74LS00', code: '74LS00', title: '74LS00 — Quad 2-Input NAND Gate', pkg: 'DIP-14',
        module: 'Mạch xung ghi RAM 6264 & SR Debounce', powerPins: '+5V (Pin 14) • GND (Pin 7)',
        role: 'Tạo xung ghi tự động ~(CLK · RI) cho SRAM 6264 và làm cổng NOT khi chập 2 ngõ vào (đảo ~WE thành ~OE).',
        principle: 'Pin 1 = CLK, Pin 2 = RI → Pin 3 xuống 0 khi cả CLK=1 và RI=1. Trên Proteus bỏ mạch RC cạnh xung của Ben Eater.',
        traps: ['Không để hở chân vào dư của các cổng chưa dùng nếu chạy tốc độ cao; khi ghép cổng NOT chỉ cần chập 2 chân A và B của 1 cổng NAND.'],
        pins: [
          { num: 1, name: '1A', type: 'ctrl', wireTo: 'CLK (System Clock)' },
          { num: 2, name: '1B', type: 'ctrl', wireTo: 'RI (RAM In, tích cực 1)' },
          { num: 3, name: '1Y', type: 'io', wireTo: 'Pin 3 (1B) của 74LS157 #3 chọn xung ghi' },
          { num: 4, name: '2A', type: 'io', wireTo: 'Cổng 2 A (hoặc chập làm NOT)' },
          { num: 5, name: '2B', type: 'io', wireTo: 'Cổng 2 B' },
          { num: 6, name: '2Y', type: 'io', wireTo: 'Cổng 2 Y' },
          { num: 7, name: 'GND', type: 'gnd', wireTo: 'GND (0V)' },
          { num: 8, name: '3Y', type: 'io', wireTo: 'Cổng 3 Y' },
          { num: 9, name: '3A', type: 'io', wireTo: 'Cổng 3 A' },
          { num: 10, name: '3B', type: 'io', wireTo: 'Cổng 3 B' },
          { num: 11, name: '4Y', type: 'io', wireTo: 'Cổng 4 Y' },
          { num: 12, name: '4A', type: 'io', wireTo: 'Cổng 4 A' },
          { num: 13, name: '4B', type: 'io', wireTo: 'Cổng 4 B' },
          { num: 14, name: 'VCC', type: 'vcc', wireTo: '+5.00V' }
        ]
      },
      {
        id: '74LS04', code: '74LS04', title: '74LS04 — Hex Inverter (6 cổng NOT)', pkg: 'DIP-14',
        module: 'Clock/Halt, Đảo ~OE 6264, ALU Logic NOT A', powerPins: '+5V (Pin 14) • GND (Pin 7)',
        role: 'Đảo tín hiệu HLT ở khối Clock, đảo ~WE_TOTAL thành ~OE cho SRAM 6264, đảo ngõ ra NOR cờ Zero, và tính NOT A 8-bit trong ALU Logic.',
        principle: '6 cổng đảo độc lập Y = ~A. Đã tiết kiệm được 8 cổng NOT của RAM gốc nhờ dùng SRAM 6264 không đảo bit.',
        traps: ['Kiểm tra đúng thứ tự chân DIP-14 (nửa phải đánh từ dưới lên: 8=4Y, 9=4A...).'],
        pins: [
          { num: 1, name: '1A', type: 'io', wireTo: 'Ngõ vào cổng 1 (HLT / ~WE / A0)' },
          { num: 2, name: '1Y', type: 'io', wireTo: 'Ngõ ra đảo cổng 1' },
          { num: 3, name: '2A', type: 'io', wireTo: 'Ngõ vào cổng 2' },
          { num: 4, name: '2Y', type: 'io', wireTo: 'Ngõ ra đảo cổng 2' },
          { num: 5, name: '3A', type: 'io', wireTo: 'Ngõ vào cổng 3' },
          { num: 6, name: '3Y', type: 'io', wireTo: 'Ngõ ra đảo cổng 3' },
          { num: 7, name: 'GND', type: 'gnd', wireTo: 'GND (0V)' },
          { num: 8, name: '4Y', type: 'io', wireTo: 'Ngõ ra đảo cổng 4' },
          { num: 9, name: '4A', type: 'io', wireTo: 'Ngõ vào cổng 4' },
          { num: 10, name: '5Y', type: 'io', wireTo: 'Ngõ ra đảo cổng 5' },
          { num: 11, name: '5A', type: 'io', wireTo: 'Ngõ vào cổng 5' },
          { num: 12, name: '6Y', type: 'io', wireTo: 'Ngõ ra đảo cổng 6' },
          { num: 13, name: '6A', type: 'io', wireTo: 'Ngõ vào cổng 6' },
          { num: 14, name: 'VCC', type: 'vcc', wireTo: '+5.00V' }
        ]
      },
      {
        id: '74LS08', code: '74LS08', title: '74LS08 — Quad 2-Input AND Gate', pkg: 'DIP-14',
        module: 'Clock/Halt (1 con) + ALU Logic AND 8-bit (2 con)', powerPins: '+5V (Pin 14) • GND (Pin 7)',
        role: 'Khóa xung CLK hệ thống khi HLT = 1 (CLK_RAW AND ~HLT), và thực hiện phép AND 8 bit đưa vào chân I0 của 4× 74LS153.',
        principle: '4 cổng AND 2 ngõ vào độc lập: Y = A · B.',
        traps: ['Cần đủ 3 con (1 cho Clock/Halt, 2 cho nhánh AND 8-bit của ALU Logic).'],
        pins: [
          { num: 1, name: '1A', type: 'io', wireTo: 'CLK_RAW / Bit A0' },
          { num: 2, name: '1B', type: 'io', wireTo: '~HLT / Bit B0' },
          { num: 3, name: '1Y', type: 'io', wireTo: 'System CLK / vào 1I0 74LS153' },
          { num: 4, name: '2A', type: 'io', wireTo: 'Bit A1' },
          { num: 5, name: '2B', type: 'io', wireTo: 'Bit B1' },
          { num: 6, name: '2Y', type: 'io', wireTo: 'Vào 2I0 74LS153' },
          { num: 7, name: 'GND', type: 'gnd', wireTo: 'GND (0V)' },
          { num: 8, name: '3Y', type: 'io', wireTo: 'Ngõ ra cổng 3' },
          { num: 9, name: '3A', type: 'io', wireTo: 'Bit A2' },
          { num: 10, name: '3B', type: 'io', wireTo: 'Bit B2' },
          { num: 11, name: '4Y', type: 'io', wireTo: 'Ngõ ra cổng 4' },
          { num: 12, name: '4A', type: 'io', wireTo: 'Bit A3' },
          { num: 13, name: '4B', type: 'io', wireTo: 'Bit B3' },
          { num: 14, name: 'VCC', type: 'vcc', wireTo: '+5.00V' }
        ]
      },
      {
        id: '74LS32', code: '74LS32', title: '74LS32 — Quad 2-Input OR Gate', pkg: 'DIP-14',
        module: 'ALU Logic OR 8-bit (2 con) + Cây NOR 8 ngõ vào Flag Zero', powerPins: '+5V (Pin 14) • GND (Pin 7)',
        role: 'Thực hiện phép OR 8-bit (đưa vào I1 của 74LS153) và gộp cây OR 8 bit ALU_OUT0..7 rồi đảo qua 74LS04 tạo cờ Zero.',
        principle: '4 cổng OR 2 ngõ vào: Y = A + B. Để tạo NOR 8 ngõ vào bằng 74LS32: tầng 1 (4 cổng) gộp 8→4, tầng 2 (2 cổng) 4→2, tầng 3 (1 cổng) 2→1 rồi qua 1 cổng NOT 74LS04.',
        traps: ['Kiểm tra đủ số lượng cổng OR khi vừa làm ALU Logic (8 cổng = 2 IC) vừa làm cây cờ Zero (7 cổng = 2 IC).'],
        pins: [
          { num: 1, name: '1A', type: 'io', wireTo: 'Ngõ vào cổng 1 A' },
          { num: 2, name: '1B', type: 'io', wireTo: 'Ngõ vào cổng 1 B' },
          { num: 3, name: '1Y', type: 'io', wireTo: 'Ngõ ra cổng 1 Y (→ 1I1 74LS153)' },
          { num: 4, name: '2A', type: 'io', wireTo: 'Ngõ vào cổng 2 A' },
          { num: 5, name: '2B', type: 'io', wireTo: 'Ngõ vào cổng 2 B' },
          { num: 6, name: '2Y', type: 'io', wireTo: 'Ngõ ra cổng 2 Y' },
          { num: 7, name: 'GND', type: 'gnd', wireTo: 'GND (0V)' },
          { num: 8, name: '3Y', type: 'io', wireTo: 'Ngõ ra cổng 3 Y' },
          { num: 9, name: '3A', type: 'io', wireTo: 'Ngõ vào cổng 3 A' },
          { num: 10, name: '3B', type: 'io', wireTo: 'Ngõ vào cổng 3 B' },
          { num: 11, name: '4Y', type: 'io', wireTo: 'Ngõ ra cổng 4 Y' },
          { num: 12, name: '4A', type: 'io', wireTo: 'Ngõ vào cổng 4 A' },
          { num: 13, name: '4B', type: 'io', wireTo: 'Ngõ vào cổng 4 B' },
          { num: 14, name: 'VCC', type: 'vcc', wireTo: '+5.00V' }
        ]
      },
      {
        id: '74LS86', code: '74LS86', title: '74LS86 — Quad 2-Input XOR Gate', pkg: 'DIP-14',
        module: 'ALU Cộng/Trừ bù 2 (2 con) + ALU Logic XOR 8-bit (2 con)', powerPins: '+5V (Pin 14) • GND (Pin 7)',
        role: 'Làm bộ đảo bit có điều khiển cho B0–B7 ở Nhánh Cộng/Trừ (nối chung 1 chân vào SU) và tính phép XOR 8-bit ở Nhánh Logic.',
        principle: 'B ⊕ 0 = B (phép Cộng khi SU=0); B ⊕ 1 = ~B (phép Trừ bù 2 khi SU=1 kết hợp C0=1).',
        traps: ['Ở nhánh Cộng/Trừ, đừng quên nối SU vào CẢ 8 cổng XOR lẫn chân C0 (Pin 7) của 74LS283 thấp!'],
        pins: [
          { num: 1, name: '1A', type: 'io', wireTo: 'Bit B0 (hoặc A0 ở nhánh Logic)' },
          { num: 2, name: '1B', type: 'ctrl', wireTo: 'Tín hiệu SU (nhánh Cộng/Trừ) hoặc B0 (Logic)' },
          { num: 3, name: '1Y', type: 'io', wireTo: 'Vào B1 74LS283 (hoặc 1I2 74LS153)' },
          { num: 4, name: '2A', type: 'io', wireTo: 'Bit B1' },
          { num: 5, name: '2B', type: 'ctrl', wireTo: 'SU hoặc B1' },
          { num: 6, name: '2Y', type: 'io', wireTo: 'Vào B2 74LS283' },
          { num: 7, name: 'GND', type: 'gnd', wireTo: 'GND (0V)' },
          { num: 8, name: '3Y', type: 'io', wireTo: 'Vào B3 74LS283' },
          { num: 9, name: '3A', type: 'io', wireTo: 'Bit B2' },
          { num: 10, name: '3B', type: 'ctrl', wireTo: 'SU hoặc B2' },
          { num: 11, name: '4Y', type: 'io', wireTo: 'Vào B4 74LS283' },
          { num: 12, name: '4A', type: 'io', wireTo: 'Bit B3' },
          { num: 13, name: '4B', type: 'ctrl', wireTo: 'SU hoặc B3' },
          { num: 14, name: 'VCC', type: 'vcc', wireTo: '+5.00V' }
        ]
      },
      {
        id: 'NE555', code: 'NE555', title: 'NE555 — Timer Clock & Monostable Debounce', pkg: 'DIP-8',
        module: 'Khối Clock (Astable + Monostable + Selector)', powerPins: '+5V (Pin 8) • GND (Pin 1)',
        role: 'Tạo xung Clock tự động điều chỉnh tần số bằng biến trở (Astable) và chống dội nút nhấn bước đơn (Monostable).',
        principle: 'Khi nhấn nút CLK tay qua chế độ Monostable (RC ~50–100ms), xung ra tại Pin 3 sạch hoàn toàn, không bị dội tiếp điểm cơ học.',
        traps: ['Gắn tụ gốm 10nF (103) từ Pin 5 (CTRL) xuống GND để chống nhiễu làm lệch ngưỡng xung.'],
        pins: [
          { num: 1, name: 'GND', type: 'gnd', wireTo: 'GND (0V)' },
          { num: 2, name: 'TRIG', type: 'ctrl', wireTo: 'Nút nhấn Step (pull-up 10k) hoặc Pin 6 (Astable)' },
          { num: 3, name: 'OUT', type: 'io', wireTo: 'Xung Clock sạch ra cổng chọn Manual/Auto' },
          { num: 4, name: 'RESET', type: 'ctrl', wireTo: '+5V' },
          { num: 5, name: 'CTRL', type: 'ctrl', wireTo: 'Tụ 10nF (103) xuống GND' },
          { num: 6, name: 'THRESH', type: 'io', wireTo: 'Tụ định thời + trở (Astable/Monostable)' },
          { num: 7, name: 'DISCH', type: 'io', wireTo: 'Nút xả tụ định thời' },
          { num: 8, name: 'VCC', type: 'vcc', wireTo: '+5.00V' }
        ]
      }
    ],
    controls: {
      kind: 'sap1',
      progRunModes: [
        {
          mode: 'PROG',
          pin1Value: '0 (LOW — nối GND)',
          channel: 'Kênh A (Pins 2, 5, 11, 14)',
          marDesc: '4 nút DIP Switch Địa chỉ (A0–A3) nối thẳng vào 6264, bỏ qua MAR 74LS173.',
          ramDataDesc: '8 nút DIP Switch Dữ liệu cấp vào Kênh A của 2× 74LS257.',
          writePulseDesc: 'Nút nhấn ghi tay Man Input (Kênh A 74LS157 #3): bình thường = 1 (pull-up 10k), bấm xuống 0 → ~WE_TOTAL=0 ghi byte vào 6264 (~OE=1, 74LS257 bật).',
          safetyTip: 'Nhả nút ghi tay → ~WE_TOTAL=1 → 74LS257 tự động ngắt Hi-Z, 6264 bật đọc (~OE=0) để bạn kiểm chứng ngay LED W-Bus.'
        },
        {
          mode: 'RUN',
          pin1Value: '1 (HIGH — kéo +5V)',
          channel: 'Kênh B (Pins 3, 6, 10, 13)',
          marDesc: 'Thanh ghi MAR (74LS173 Q0–Q3) điều khiển địa chỉ A0–A3 của SRAM 6264.',
          ramDataDesc: 'W-Bus[0..7] đưa qua Kênh B của 2× 74LS257 để phục vụ lệnh ghi STA.',
          writePulseDesc: 'Ngõ ra Pin 3 cổng NAND 74LS00 (~(CLK · RI)): chỉ xuống 0 khi cả CLK=1 và RI=1.',
          safetyTip: 'Đảm bảo ~RO và ~CO / ~AO / ~EO không bao giờ cùng bằng 0 để tránh Bus Contention.'
        }
      ],
      aluDecoderTruth: [
        { op1: 0, op0: 0, yPin: '~Y0 (Pin 15)', signal: 'EN_ADD = 0', branch: 'Nhánh 1: Bộ Cộng/Trừ 8-bit (74LS283 + 74LS86)', testVec: 'SU=0: 5+3=8 | SU=1: 5-3=2 | 255+1→C4=1' },
        { op1: 0, op0: 1, yPin: '~Y1 (Pin 14)', signal: 'EN_LOGIC = 0', branch: 'Nhánh 2: Bộ Logic 8-bit (4× 74LS153)', testVec: 'S1S0: 00=AND, 01=OR, 10=XOR, 11=NOT A' },
        { op1: 1, op0: 0, yPin: '~Y2 (Pin 13)', signal: 'EN_SHIFT = 0', branch: 'Nhánh 3: Bộ Dịch bit 8-bit (2× 74LS195)', testVec: '~SH/LD=0 Load 10000000 → ~SH/LD=1 + CLK dịch' },
        { op1: 1, op0: 1, yPin: '~Y3 (Pin 12)', signal: 'Tất cả 245 = 1', branch: 'Cô lập toàn bộ ALU (Hi-Z)', testVec: 'Ngắt cả 3 nhánh khỏi ALU_OUT' }
      ],
      physicalControls: [
        { name: 'DIP Switch 4P — Địa chỉ nạp tay (MAR)', module: 'Khối MAR (74LS157 Kênh A)', wiring: '1 đầu DIP nối GND; đầu kia vào Pins 2, 5, 11, 14 của 74LS157.', behavior: 'Gạt ĐÓNG mass = bit 0; gạt MỞ (hở chân TTL) = bit 1. Hiệu lực khi PROG = 0.' },
        { name: 'DIP Switch 8P — Dữ liệu nạp RAM & Input A/B', module: 'RAM 6264 & Test Bench ALU', wiring: 'Data RAM vào Kênh A của 2× 74LS257; Input A/B có trở kéo 10kΩ để sạch nhiễu khi test.', behavior: 'Dùng nạp Opcode + Operand thủ công (VD: 1E, 2F, E0, F0) ở chế độ PROG = 0.' },
        { name: 'Công tắc gạt PROG / RUN', module: 'Toàn hệ thống (MAR + RAM Data + Write MUX)', wiring: 'Nối chung vào Pin 1 (A/~B) của MAR 74LS157, Write MUX 74LS157 #3 và 2× 74LS257.', behavior: 'PROG = 0 (GND): Nạp tay từ DIP. PROG = 1 (+5V): Chạy tự động theo PC/MAR.' },
        { name: 'Nút nhấn Man Input (Ghi tay RAM)', module: '74LS157 #3 Pin 2 (1A)', wiring: 'Kéo lên +5V bằng trở 10kΩ; bấm nút kéo tụt xuống GND.', behavior: 'Bấm giữ ngắn khi PROG = 0 để ghi 8 bit DIP Data vào ô nhớ đang trỏ trên 6264.' },
        { name: 'Nút nhấn CLK tay (Step) & Công tắc HLT', module: 'Khối Clock (NE555 Monostable + 74LS08)', wiring: 'Nút CLK bắt buộc qua NE555 Debounce. HLT qua cổng NOT 74LS04 vào AND 74LS08.', behavior: 'HLT = 1 khóa cứng System CLK ngay lập tức để soi trạng thái.' },
        { name: 'Nút nhấn RESET (Cảnh báo cực tính!)', module: '74LS161 vs 74LS173', wiring: '74LS161/195 dùng ~CLR (Pin 1, Active LOW = 0 để xóa); 74LS173 dùng CLR (Pin 15, Active HIGH = 1 để xóa)!', behavior: 'Phải đi qua cổng đảo 74LS04 giữa nhánh Reset thấp (~RESET) và nhánh Reset cao (MR).' }
      ],
      controlSignals: [
        { sig: 'PROG', active: '0=Nạp tay / 1=Chạy', owner: 'Công tắc trung tâm', desc: 'Đảo toàn bộ hệ MUX 74LS157/257 giữa Kênh A (DIP) và Kênh B (CPU).' },
        { sig: '~CO', active: 'Active LOW (0)', owner: '74LS245 PC (Pin 19)', desc: 'Đẩy 4 bit địa chỉ từ Program Counter lên W-Bus thấp.' },
        { sig: '~MI', active: 'Active LOW (0)', owner: '74LS173 MAR (Pin 10)', desc: 'Chốt 4 bit địa chỉ từ W-Bus vào MAR ở cạnh lên CLK.' },
        { sig: 'RI', active: 'Active HIGH (1)', owner: '74LS00 Pin 2 (NAND)', desc: 'Cho phép ghi W-Bus xuống SRAM 6264 khi CLK = 1 (ở PROG = 1).' },
        { sig: '~RO', active: 'Active LOW (0)', owner: '74LS245 RAM (Pin 19)', desc: 'Đọc 8 bit từ SRAM 6264 đẩy lên W-Bus.' },
        { sig: 'OP1, OP0', active: '2-bit (00..11)', owner: '74LS138 Pins 2, 1', desc: '00=Cộng/Trừ, 01=Logic, 10=Dịch bit, 11=Hi-Z toàn ALU.' },
        { sig: 'SU', active: '0=Cộng / 1=Trừ', owner: '8× XOR 74LS86 + C0 283', desc: 'Đảo bit B và cộng thêm 1 (bù 2: A - B = A + ~B + 1).' },
        { sig: 'S1, S0', active: '2-bit (00..11)', owner: '4× 74LS153 Pins 2, 14', desc: 'Chọn phép Logic: 00=AND, 01=OR, 10=XOR, 11=NOT A.' },
        { sig: '~SH/LD', active: '0=Load / 1=Shift', owner: '2× 74LS195 Pin 9', desc: '0: Nạp song song A0–A7 tại CLK↑; 1: Dịch nối tiếp 1 bit mỗi CLK↑.' },
        { sig: '~FI', active: 'Active LOW (0)', owner: '74LS173 Flag (Pin 10)', desc: 'Chốt cờ Carry (C4) và Zero (NOR 8-bit) tại cạnh lên CLK.' }
      ]
    },
    theorySections: [
      {
        id: 't1',
        chapter: 'Phần 1',
        title: 'Kiến thức nền Logic số TTL, Tri-State, W-Bus & Toán học Bù 2',
        summary: 'Ngưỡng áp 74LS, hút/cấp dòng, quy tắc thả nổi, chống Bus Contention, chu kỳ Fetch–Decode–Execute, bù 2 và 5 lỗi breadboard kinh điển.',
        formulas: [
          { label: 'Ngưỡng điện áp chuẩn TTL 74LS (VCC = +5.00V)', expr: 'Input: V_IL ≤ 0.8V (0), V_IH ≥ 2.0V (1)  |  Output: V_OL ≤ 0.4–0.5V (0), V_OH ≥ 2.7V (~3.4V)' },
          { label: 'Phép trừ Bù 2 trên phần cứng (8× XOR 74LS86 + 74LS283)', expr: '-B = ~B + 1  ⟹  A - B = A + (B ⊕ SU) + C0   (SU=0: A+B, SU=1 & C0=1: A + ~B + 1)' },
          { label: 'Chu kỳ Von Neumann (Fetch–Decode–Execute)', expr: 'T1: ~CO=0, ~MI=0 (PC→MAR)  →  T2: CE=1, ~RO=0, ~II=0 (RAM→IR, PC++)  →  T3..T5: Execute Opcode' }
        ],
        blocks: [
          {
            heading: '3 Nguyên lý sống còn của họ TTL 74LS',
            bullets: [
              'Hút dòng vs. cấp dòng bất đối xứng: 74LS kéo xuống GND khỏe (I_OL ≈ 8 mA) nhưng đẩy lên +5V yếu (I_OH ≈ -0.4 mA) → hầu hết tín hiệu điều khiển (~MI, ~CO, ~RO, ~WE, ~OE) đều tích cực mức THẤP (Active-LOW).',
              'Quy tắc thả nổi (Floating): Ngõ vào TTL hở chân tự hiểu là mức 1 (nhờ cấu trúc transistor đa cực phát kéo lên nội bộ) nên DIP Switch đấu 1 đầu xuống GND (đóng = 0, mở = 1). Riêng chân nhạy nhiễu (J/~K của 74LS195, nút ghi tay, chân CMOS 6264) BẮT BUỘC có trở kéo 10kΩ.',
              'Logic Ba Trạng Thái (Tri-State): 74LS245 / 74LS257 có trạng thái Hi-Z (ngắt hoàn toàn về mặt điện). Tại mỗi chu kỳ nhịp, TỐI ĐA CHỈ 1 MODULE được phép xuất dữ liệu lên W-Bus.'
            ]
          },
          {
            heading: '5 hiện tượng vật lý gây lỗi kinh điển trên Breadboard số',
            bullets: [
              'Dội phím cơ học (Switch Bounce): Tiếp điểm nảy 5–20ms khiến 74LS161/173/195 đếm nhảy cóc hoặc dịch hỏng bit → mọi nút CLK tay bắt buộc qua Debounce (NE555 / SR Latch 74LS00).',
              'Sụt áp & Ground Bounce: Breadboard dài chia làm 2 nửa đứt quãng ở lỗ 30; 74LS hút dòng xung đột biến làm tụt rail dưới 4.4V → phải nối cầu rail khép kín 2 mép + tụ 100µF đầu board + tụ gốm 0.1µF (104) sát mỗi cụm IC.',
              'Xung đột TTL vs. CMOS (74LS157 vs. 6264): 74LS157 không có Hi-Z nên đấu chọi với I/O của 6264 khi đọc → phải nâng lên 74LS257.',
              'Thiếu trở hạn dòng LED: LED cắm thẳng vào TTL sẽ ghim áp ở ~1.8–2.0V, kéo sụt ngưỡng logic 1 dưới 2.0V làm tầng sau đọc sai bit → luôn nối tiếp trở 220–330Ω.',
              'Thả nổi A4–A12 (6264) hoặc J/~K (74LS195): Gây trôi ô nhớ ngẫu nhiên hoặc dịch kẹt toàn bit 1.'
            ]
          }
        ]
      },
      {
        id: 't2',
        chapter: 'Phần 2',
        title: 'Quy ước hệ thống & Đối chiếu Proteus vs. Breadboard thực tế',
        summary: 'Ký hiệu nguồn Proteus, quy ước PROG/RUN, và bảng 4 điểm khác biệt bắt buộc giữa mô phỏng và mạch thật.',
        tables: [
          {
            caption: 'Đối chiếu khác biệt bắt buộc: Proteus vs. Breadboard thực tế',
            headers: ['Điểm khác biệt', 'Trên Mô phỏng Proteus', 'Trên Breadboard Thực tế'],
            rows: [
              ['MUX chọn dữ liệu nạp RAM', 'Bắt buộc 2× 74LS257 (Pin 15 = ~WE ngắt Hi-Z). Dùng 74LS157 sẽ báo lỗi chấm vàng/xám.', 'Đang chạy tạm 2× 74LS157 (CMOS 6264 đè được TTL), ưu tiên nâng lên 74LS257.'],
              ['Mạch tạo xung ghi 74LS00', 'Bỏ mạch RC cạnh xung (0.01µF + 1kΩ), nối thẳng CLK vào Pin 1 và RI vào Pin 2 NAND.', 'Đồng bộ CLK · RI qua NAND, đảm bảo CLK đã qua chống dội phím (Debounce).'],
              ['Ngõ vào DIP Switch', 'Dùng DIPSW kèm RESPACK 10kΩ lên +5V để mô phỏng sạch.', '1 đầu nối GND (hở = 1, đóng = 0). Với 74LS195 / CMOS vẫn phải gắn trở 10kΩ.'],
              ['Tụ lọc nguồn & Decoupling', 'Không bắt buộc (nguồn mô phỏng lý tưởng).', 'BẮT BUỘC: 100µF đầu rail + 0.1µF (104) sát VCC–GND từng cụm IC.']
            ]
          }
        ],
        blocks: [
          {
            heading: 'Thiết bị cấp nguồn & Phương pháp Debug',
            bullets: [
              'Nguồn +5.00V (CH3 UNI-T UDP3305S hoặc nguồn 5V ổn áp): đặt đúng +5.00V (4.75–5.25V), OCP = 250–400mA từng khối (600–800mA full CPU).',
              'ZOYI ZT-703S: kiểm tra độ sạch xung CLK, xác nhận pha nghịch đảo giữa ~WE và ~OE của 6264, bắt lỗi tụt áp cuối rail.',
              'LED Probe dò nhanh tại chỗ: làm 1 dây đo nối tiếp trở 330Ω → LED → GND để chọc dò trạng thái 0/1 tại ~Y0..~Y3 của 74LS138 và từng bit Bus.'
            ]
          }
        ]
      },
      {
        id: 't3',
        chapter: 'Phần 3',
        title: 'Kiến trúc tổng thể SAP-1 tùy biến & Bản đồ W-Bus 8-bit',
        summary: 'Sơ đồ khối tổng thể kết nối W-Bus 8-bit, phân hoạch 6 nhóm module (hoàn thiện vs. mở rộng) và quy tắc màu dây.',
        interactiveDiagrams: ['sap1_wbus'],
        schematics: [
          {
            title: 'Sơ đồ khối tổng thể W-Bus 8-bit (SAP-1 Custom)',
            code: `==========================================================================
         [NGUON +5.00V LINEAR / OCP] ---> STAR POWER RAIL (+5V, GND)
         [CLOCK MODULE: AUTO / MANUAL DEBOUNCED / HALT] ---> CLK, ~CLK
==========================================================================
        |                                                |
        v (4-bit)                                        v (8-bit)
+------------------+                            +--------------------+
| PROGRAM COUNTER  |                            | REG A (Accumulator)|*
| (74LS161 + 245)  |==[ ~CO ]==================>| (2x 74LS173 + 245) |
+------------------+         ||                 +--------------------+
                             ||                          | (8-bit A0-A7)
+------------------+         ||                          v
| MAR + MUX (PROG) |<=[~MI]==||                 +--------------------+
| (74LS173 + 157)  |         ||   W-BUS 8-BIT   |  ALU 8-BIT 3 NHANH |
+------------------+         ||  (D0 ... D7)    | - Add/Sub (283+86) |
        | (A0-A3)            ||                 | - Logic (153+Gates)|
        v                    ||                 | - Shift (2x 74LS195|
+------------------+         ||                 | - Decode (74LS138) |
| SRAM 6264 (8Kx8) |<=[RI]===||                 +---------+----------+
| + 2x 74LS257 MUX |==[~RO]==||                           |
| + 74LS245 + NAND |         ||<===[ ~EO (OP1,OP0) ]======+====> [FLAG]*
+------------------+         ||                           ^   (74LS173+NOR)
                             ||                           | (8-bit B0-B7)
+------------------+         ||                 +--------------------+
| INSTR. REG (IR)  |*<=[~II]=||                 | REG B (Operand)    |*
| (2x 74LS173+245) |==[~IO]==||                 | (2x 74LS173)       |
+------------------+         ||                 +--------------------+
        | (Opcode 4b)        ||
        v                    ||                 +--------------------+
+------------------+         ||                 | OUTPUT DISPLAY     |*
| CONTROL UNIT     |*        ++====[~OI]=======>| (Reg + LED / 7Seg) |
| (Ring + MicroROM)|                            +--------------------+
+------------------+
   (*): Cac khoi mo rong de hoan thien CPU chay chuong trinh tu dong
==========================================================================`
          }
        ],
        blocks: [
          {
            heading: 'Quy ước màu dây chuẩn dễ Debug trên Breadboard',
            bullets: [
              'Đỏ = +5V | Đen / Xanh đậm = GND | Xanh dương = W-Bus 8-bit | Vàng / Cam = Tín hiệu điều khiển (~CO, ~MI, ~RO, ~WE, SU...) | Trắng / Tím = Xung CLK.'
            ]
          }
        ]
      },
      {
        id: 't4',
        chapter: 'Phần 4',
        title: 'Sơ đồ nội bộ & Đấu nối 5 Module nền tảng (PC, MAR, RAM, ALU, Flag)',
        summary: 'Sơ đồ đấu nối chi tiết từng chân cho khối Clock/PC, MAR, SRAM 6264 + xung ghi, ALU 3 nhánh dùng 74LS138 và Flag Register.',
        interactiveDiagrams: ['sap1_modules'],
        schematics: [
          {
            title: 'Module 1 & 2 — Clock/PC (74LS161+245) & MAR (74LS173+157)',
            code: `   [CLK_RAW] ---+
                +--[ 74LS08 AND ]---> CLK (System) ---> Pin 2 (CLK) 74LS161
   [HLT] --[NOT]+   (74LS04)
                                       74LS161 (PC)
                    +5V -------------> Pin 9 (~LOAD)
                    ~RESET ----------> Pin 1 (~CLR)
                    CE (Count En) ---> Pin 7 (ENP) & Pin 10 (ENT)
                    Q0..Q3 (14..11) -> [ A0..A3 (Pins 2..5) of 74LS245 ]
                                       [ A4..A7 (Pins 6..9) -> GND     ]
                                         Pin 1 (DIR) = +5V | Pin 19 (~CE) = ~CO

   W-BUS[0..3] ---> D0..D3 (14..11) [ 74LS173 MAR ] (~OE1,~OE2,~E1=GND, ~E2=~MI)
                      v Q0..Q3 (3..6) -> Channel B (3,6,10,13) [ 74LS157 ]
   4-bit DIP Switch -------------------> Channel A (2,5,11,14) [ Pin 1 = PROG ]
                                           v 1Y..4Y (4,7,9,12) ---> A0..A3 (6264)`
          },
          {
            title: 'Module 3 — SRAM 6264 + Write Pulse (74LS00 + 74LS157 #3 + 2× 74LS257)',
            code: `   [6264 ADDRESS & ENABLE]
    A0..A3 (Pins 10,9,8,7) <--- Tu 74LS157 (MAR)
    A4..A12 (Pins 6,5,4,3,2,25,24,21,23) ---> GND (Co dinh 16 byte dau)
    Pin 20 (~CE1) ---> GND  |  Pin 26 (CE2) ---> +5V

   [WRITE PULSE GENERATOR: 74LS00 + 74LS157 #3]
    CLK ---> Pin 1 \\
    RI  ---> Pin 2 / [74LS00 NAND] Pin 3 ---> Pin 3 (1B - Auto Write)
    Man Input (Pull-up + nut nhan GND) -----> Pin 2 (1A - Manual Write)
    PROG (0=Man, 1=Auto) -------------------> Pin 1 (A/~B)  |  GND -> Pin 15
                      v Pin 4 (1Y) = ~WE_TOTAL
                      +---> 1) Pin 27 (~WE) cua 6264
                      +---> 2) Pin 15 (~OE) cua 2x 74LS257 (Data MUX)
                      +---> 3) [74LS04 NOT] ---> Pin 22 (~OE) cua 6264

   [DATA PATH]
    8-bit DIP (A) / W-BUS (B) --> [2x 74LS257] --> 6264 I/O <-> [74LS245 DIR=GND, ~CE=~RO] -> W-BUS`
          },
          {
            title: 'Module 4 & 5 — ALU 8-Bit 3 Nhánh (74LS138) & Flag Register',
            code: `  A[0..7], B[0..7]
   |-> [NHANH 1: 2x 74LS86 (SU) -> 2x 74LS283] --> [74LS245 #1] -+
   |                                        ~OE <- ~Y0 (EN_ADD)  |
   |-> [NHANH 2: AND/OR/XOR/NOT -> 4x 74LS153] --> [74LS245 #2] -+-> ALU_OUT[0..7]
   |    (Select: S1, S0)                    ~OE <- ~Y1 (EN_LOG)  |      |
   |-> [NHANH 3: 2x 74LS195 (~SH/LD, CLK)] ------> [74LS245 #3] -+      v
        (J=~K tied, 10k GND, QD->Din)       ~OE <- ~Y2 (EN_SHF)   [8-Input NOR] -> D1 (Flag Z)
   C4 (Pin 9 74LS283 cao) -----------------------------------------------------> D0 (Flag C)`
          }
        ]
      },
      {
        id: 't5',
        chapter: 'Phần 5',
        title: 'Lộ trình mở rộng CPU đầy đủ, Control Word & Tập lệnh 16 Opcode',
        summary: 'Thanh ghi A, B, IR, Output, bộ đếm bước T-state, từ điều khiển CW 16+5 bit và bảng tập lệnh 16 Opcode.',
        formulas: [
          { label: 'Từ điều khiển Control Word (CW)', expr: 'CW = { HLT, ~MI, ~RI, ~RO, ~IO, ~II, ~AI, ~AO, ~EO, SU, ~BI, ~OI, CE, ~CO, ~JMP, ~FI } + { OP1, OP0, S1, S0, ~SH/LD }' }
        ],
        tables: [
          {
            caption: 'Bảng tập lệnh gợi ý cho SAP-1 tùy biến (4-bit Opcode)',
            headers: ['Opcode', 'Lệnh', 'Cú pháp', 'Vi thao tác thực thi (Sau Fetch T0–T1)'],
            rows: [
              ['0000', 'NOP', 'Không làm gì', 'Chờ sang chu kỳ lệnh mới.'],
              ['0001', 'LDA', 'LDA addr', '~IO + ~MI (địa chỉ ra MAR) → ~RO + ~AI (nạp RAM vào A).'],
              ['0010', 'ADD', 'ADD addr', '~IO + ~MI → ~RO + ~BI → OP=00, SU=0, ~EO + ~AI + ~FI.'],
              ['0011', 'SUB', 'SUB addr', 'Giống ADD nhưng đặt SU = 1 (A ← A - M[addr]).'],
              ['0100', 'STA', 'STA addr', '~IO + ~MI → ~AO + RI (ghi A xuống SRAM 6264).'],
              ['0101', 'LDI', 'LDI imm4', '~IO + ~AI (nạp trực tiếp 4-bit tức thời vào A).'],
              ['0110', 'JMP', 'JMP addr', '~IO + ~JMP (nạp địa chỉ vào P0–P3 của 74LS161).'],
              ['0111', 'JC', 'JC addr', 'Nhảy nếu cờ Carry C = 1.'],
              ['1000', 'JZ', 'JZ addr', 'Nhảy nếu cờ Zero Z = 1.'],
              ['1001', 'AND', 'AND addr', 'Nạp B từ RAM → OP=01, S1S0=00, ~EO + ~AI + ~FI.'],
              ['1010', 'OR', 'OR addr', 'Nạp B từ RAM → OP=01, S1S0=01, ~EO + ~AI + ~FI.'],
              ['1011', 'XOR', 'XOR addr', 'Nạp B từ RAM → OP=01, S1S0=10, ~EO + ~AI + ~FI.'],
              ['1100', 'NOT', 'NOT', 'Đảo bit Reg A: OP=01, S1S0=11, ~EO + ~AI + ~FI.'],
              ['1101', 'SHL', 'SHL', 'Nạp A vào 74LS195 (~SH/LD=0) rồi dịch 1 nhịp (~SH/LD=1).'],
              ['1110', 'OUT', 'OUT', '~AO + ~OI (xuất giá trị A ra hiển thị Output).'],
              ['1111', 'HLT', 'HLT', 'Kéo HLT = 1 khóa xung CLK (dừng máy tính).']
            ]
          }
        ]
      },
      {
        id: 't6',
        chapter: 'Phần 6',
        title: 'Quy trình Bring-Up & Chương trình mẫu đầu tiên (14 + 28 = 42)',
        summary: 'Trình tự lắp & test sống 5 bước an toàn và bảng mã máy nạp tay chương trình cộng 14 + 28 = 42 vào SRAM 6264.',
        tables: [
          {
            caption: 'Chương trình mẫu đầu tiên (14 + 28 = 42) — Nạp tại PROG = 0',
            headers: ['Địa chỉ', 'Mã máy (Bin)', 'Hex', 'Ý nghĩa lệnh / Dữ liệu'],
            rows: [
              ['0000', '0001 1110', '1E', 'LDA 14 — Nạp dữ liệu tại ô nhớ 1110 (14) vào Reg A.'],
              ['0001', '0010 1111', '2F', 'ADD 15 — Cộng Reg A với ô nhớ 1111 (15).'],
              ['0010', '1110 0000', 'E0', 'OUT — Đẩy kết quả từ A ra Output Register.'],
              ['0011', '1111 0000', 'F0', 'HLT — Khóa xung CLK, dừng chương trình.'],
              ['1110', '0000 1110', '0E', 'Dữ liệu 14 (toán hạng 1).'],
              ['1111', '0001 1100', '1C', 'Dữ liệu 28 (toán hạng 2) → Output = 42 (0010 1010).']
            ]
          }
        ],
        blocks: [
          {
            heading: 'Tóm tắt 5 bước test sống theo thứ tự',
            bullets: [
              'Bước 1: Dựng khung nguồn +5V, DIP Switch A/B, 8 LED Output + 74LS138 (xác nhận chỉ 1 chân ~Y xuống 0).',
              'Bước 2: Test ALU Cộng/Trừ (5+3=8, 5-3=2, 255+1→C4=1) → Shift (Load 10000000 dịch sạch) → Logic (10101010 & 11001100) → Flag Zero (5-5=0).',
              'Bước 3: Test độc lập Clock & PC (đếm 0000→1111, Reset=0000, HLT=1 đóng băng).',
              'Bước 4: Test độc lập MAR & SRAM 6264 (PROG=0 nạp 3 ô nhớ khác nhau, đọc lại không mất bit → chuyển PROG=1).',
              'Bước 5: Ghép W-Bus tổng, nạp 1E 2F E0 F0 + 0E 1C, chạy Clock ~2Hz kiểm chứng Output = 42 (0010 1010).'
            ]
          }
        ]
      }
    ]
  },

  // =========================================================================
  // PROJECT 2: MODULAR ANALOG COMPUTER (NO MCU / PURE HARDWARE)
  // =========================================================================
  {
    id: 'analog_comp',
    shortName: 'Analog Computer',
    title: 'Máy Tính Analog Thuần Phần Cứng (Modular Analog Computer)',
    subtitle: 'Tuyệt đối không MCU / không code • 7–8 Breadboard Patchbay • 2× AD633JN + 5× DG412DJ',
    icon: 'sliders',
    accent: 'violet',
    notionUrl: 'https://app.notion.com/p/42e001e7d9b2811eb49ac6f03ab3627c',
    manualTitle: 'Sổ Tay Thiết Kế & Lắp Ráp Máy Tính Analog Dạng Module (analog.pdf)',
    defaultWarehouseProject: 'Mạch Analog Lorenz',
    powerSummary: '±12.00V (UDP3305S CH1/CH2 Series, OCP 100–150mA) + +5.00V (CH3) • 1 MU = 10.00V',
    safetyCallout: {
      title: 'Quy tắc an toàn nguồn bắt buộc trước khi cấp điện',
      rules: [
        'UNI-T UDP3305S: Nối tiếp CH1 & CH2 (CH1(-) nối CH2(+) = GND 0V) cấp +12.00V / GND / -12.00V; CH3 đặt +5.00V (CH3(-) nối GND). Luôn bật OCP = 100–150 mA trên CH1 & CH2 để bảo vệ AD633JN.',
        'Cấm cắm vào ±12V: MCP602 (max 6.0V) và CD4066 (max 18V tổng) — chỉ dùng ở Board 8 (+5V độc lập).',
        'Kiểm tra chân nguồn: TL074 có nguồn nằm GIỮA chip (Pin 4 = +12V, Pin 11 = -12V, không có GND); AD633JN/JNZ bản cắm DIP-8 có thứ tự chân khác hẳn bản SMD AD633JR.'
      ]
    },
    quickOverview: [
      {
        heading: 'Chuẩn vận hành hệ thống',
        items: [
          'Đơn vị máy tính: 1 MU = 10.00V (giữ mọi nút trong [-10V, +10V] trên nguồn ±12V)',
          'Dải tần tối ưu: 100 Hz – 1 kHz (τ = RC = 10kΩ × 100nF = 1 ms, f₀ ≈ 159 Hz)',
          'Giới hạn bậc ODE: Tối đa bậc 6 (≤ 6 bộ tích phân nối tiếp trong 1 vòng lặp)',
          'Kiến trúc: 7–8 breadboard 830 lỗ cố định + Patchbay jumper mềm'
        ]
      },
      {
        heading: 'Thiết bị đo & nguồn sẵn có',
        items: [
          'Nguồn tuyến tính: UNI-T UDP3305S (4 kênh cách ly, < 350 µVrms, bỏ Adapter 12V & LM7805)',
          'Máy phát hàm DDS: FY6900 20MHz (CH1: xung Rep-Op 0/5V; CH2: ngoại lực F(t) hoặc DC điều kiện đầu)',
          'Oscilloscope + DMM: ZOYI ZT-703S (Y-T, X-Y + Afterglow, DMM 25,000 counts chạy pin cách ly)',
          'Lưu ý ZT-703S: Không có cổng External Trigger thứ 3 → trigger trên cạnh lên/xuống CH1 hoặc CH2'
        ]
      }
    ],
    safetyChecklist: [
      { id: 's1', text: 'UDP3305S đặt đúng +12.00V / GND / -12.00V (CH1- nối CH2+) và CH3 +5.00V (CH3- nối GND)' },
      { id: 's2', text: 'Đã bật giới hạn dòng OCP = 100–150 mA trên CH1 & CH2' },
      { id: 's3', text: 'Kiểm tra không ngược chân nguồn TL074 (Pin 4 = +12V, Pin 11 = -12V nằm giữa IC)' },
      { id: 's4', text: 'Kiểm tra đúng bản DIP AD633JN/JNZ (Pin 8 = +12V, Pin 5 = -12V), không nhầm SMD JR' },
      { id: 's5', text: 'Kiểm tra DG412DJ đủ 4 chân nguồn (13 = +12V, 4 = -12V, 12 = +5V, 5 = GND)' },
      { id: 's6', text: 'Đảm bảo MCP602 & CD4066 KHÔNG cắm vào bus ±12V' },
      { id: 's7', text: 'Đã gắn tụ 22µF || 100nF đầu mỗi board (đi dây hình sao) và 100nF sát từng IC' },
      { id: 's8', text: 'Dây xung số FY6900 / LM311 / NE555 đi sát mép ngoài, tránh song song chân IN- bộ tích phân' }
    ],
    acceptanceChecklist: [
      { id: 'a1', text: 'Cấp 1 (Bậc 1): Làm nguội Newton / mạch RC (e^(-t/τ))' },
      { id: 'a2', text: 'Cấp 2 (Bậc 2): Mạch RLC / Lò xo giảm chấn (4 chế độ tắt dần) & Cộng hưởng' },
      { id: 'a3', text: 'Cấp 3 (Bậc 4–6): Hai lò xo liên kết (Phách), Hệ treo 1/4 xe, PID phần cứng' },
      { id: 'a4', text: 'Cấp 4 (Hệ Lai): Ma sát khô Coulomb (đường bao tam giác & dừng đột ngột)' },
      { id: 'a5', text: 'Cấp 4 (Hệ Lai): Quả bóng nảy 2D (Nghịch lý Zeno) & Van der Pol tuyến tính từng đoạn' },
      { id: 'a6', text: 'Cấp 5 (Hỗn loạn không IC nhân): Mạch Chua (Double Scroll Attractor, TL074 + 1N4148)' },
      { id: 'a7', text: 'Cấp 6 (2× AD633JN): Lorenz Attractor (Cánh bướm hỗn loạn X-Z trên X-Y + Afterglow)' },
      { id: 'a8', text: 'Cấp 6 (AD633JN): Lotka–Volterra, Van der Pol chuẩn (ECG), Duffing, Tên lửa chia' },
      { id: 'a9', text: 'Cấp 7 (Thiên văn): Hệ Hénon–Heiles (2× AD633JN + 4 INT) đủ 3 vùng năng lượng' }
    ],
    roadmapTasks: [
      {
        id: '0.1',
        phase: 'GĐ 0: Chuẩn bị & Mua hàng',
        title: '0.1 Kiểm kê hộp IC sẵn có & thiết lập bộ 3 thiết bị đo',
        priority: 'P0 - Bắt buộc',
        defaultStatus: 'Chưa làm',
        modules: ['Toàn hệ thống'],
        ics: ['TL074', 'MCP602', 'LM311', 'TL431', 'CD4066', 'NE555'],
        dod: 'Xác nhận đủ IC sẵn có; UDP3305S xuất chuẩn ±12.00V/+5.00V (OCP 100mA); FY6900 & ZT-703S đo đúng.',
        notionUrl: 'https://app.notion.com/p/42e001e7d9b2810a87d3e215fd024423',
        steps: [
          { id: 'a_0.1_1', text: 'Kiểm đếm đủ IC đang có trong hộp: 5× TL074, 20× MCP602, 5× LM311, 5× TL431, 5× CD4066, 9× NE555', defaultDone: false },
          { id: 'a_0.1_2', text: 'Tách riêng MCP602 và CD4066 sang hộp dán nhãn CHỈ DÙNG 5V (cấm cắm vào bus ±12V)', defaultDone: false },
          { id: 'a_0.1_3', text: 'Thiết lập UNI-T UDP3305S: bật Series CH1/CH2 (CH1(-) nối CH2(+) = GND 0V) xuất +12.00V / GND / -12.00V, cài OCP = 100 mA', defaultDone: false },
          { id: 'a_0.1_4', text: 'Thiết lập UDP3305S CH3 = +5.00V (nối CH3(-) vào GND)', defaultDone: false },
          { id: 'a_0.1_5', text: 'Dùng ZOYI ZT-703S đo kiểm sóng vuông 300 Hz (±1V) từ FY6900 trước khi cắm vào mạch thật', defaultDone: false }
        ]
      },
      {
        id: '0.2',
        phase: 'GĐ 0: Chuẩn bị & Mua hàng',
        title: '0.2 Đặt mua đủ linh kiện còn thiếu theo bảng BOM',
        priority: 'P0 - Bắt buộc',
        defaultStatus: 'Chưa làm',
        modules: ['Toàn hệ thống'],
        ics: ['AD633JN', 'DG412DJ'],
        dod: 'Nhận đủ 19 mục cần mua; kiểm tra đúng mã DIP AD633JN/JNZ và DG412DJ.',
        notionUrl: 'https://app.notion.com/p/42e001e7d9b281e9bf16f57ea441d157',
        steps: [
          { id: 'a_0.2_1', text: 'Kiểm tra đúng mã DIP-8 AD633JN hoặc AD633JNZ (2 con) — tránh mua nhầm bản SMD AD633JR', defaultDone: false },
          { id: 'a_0.2_2', text: 'Kiểm tra đúng DG412DJ hoặc DG413DJ (5 con, DIP-16) — tránh mua nhầm DG411DJ (ngược logic)', defaultDone: false },
          { id: 'a_0.2_3', text: 'Xác nhận tụ tích phân 100nF (104), 10nF (103), 1µF (105) là tụ Film (Mylar / Polypropylene), không dùng tụ hóa hay MLCC', defaultDone: false },
          { id: 'a_0.2_4', text: 'Kiểm tra đủ 1N4148 (20), 2N3904 (5), 2N3906 (5)', defaultDone: false },
          { id: 'a_0.2_5', text: 'Kiểm tra đủ điện trở 1% Metal Film (10kΩ ×100, 1kΩ ×30, 100kΩ ×30, 4.7kΩ ×20, 1MΩ ×10)', defaultDone: false },
          { id: 'a_0.2_6', text: 'Kiểm tra đủ biến trở (8–10 biến trở xoay 10kΩ kèm núm + 10 trimpot 3296W 10kΩ)', defaultDone: false },
          { id: 'a_0.2_7', text: 'Kiểm tra đủ tụ lọc nguồn (40 tụ gốm 100nF + 16 tụ hóa 22µF/25V), 7–8 breadboard 830 lỗ, dây Banana-to-Pin, 22AWG, jumper mềm, header & 4 nút nhấn cơ', defaultDone: false }
        ]
      },
      {
        id: '0.3',
        phase: 'GĐ 0: Chuẩn bị & Mua hàng',
        title: '0.3 Đo ghép cặp tụ Film 100nF & phân loại điện trở 1%',
        priority: 'P1 - Quan trọng',
        defaultStatus: 'Chưa làm',
        modules: ['Board 2-3', 'Board 4'],
        ics: [],
        dod: 'Chọn ra 6 tụ Film 100nF lệch < 1% cho 6 kênh tích phân; phân hộp trở theo trị số.',
        notionUrl: 'https://app.notion.com/p/42e001e7d9b2813a9dc7ddb8bd341c6e',
        steps: [
          { id: 'a_0.3_1', text: 'Bật chế độ đo tụ trên DMM ZOYI ZT-703S', defaultDone: false },
          { id: 'a_0.3_2', text: 'Đo toàn bộ 12 con tụ Film 100nF và ghi lại giá trị thực tế', defaultDone: false },
          { id: 'a_0.3_3', text: 'Chọn ra 6 con có trị số khớp nhau nhất (sai lệch < 1%) để lắp 6 kênh bộ tích phân chính', defaultDone: false },
          { id: 'a_0.3_4', text: 'Đo kiểm & phân hộp điện trở 1% theo từng giá trị (10kΩ, 1kΩ, 100kΩ, 4.7kΩ, 1MΩ) tránh cắm nhầm trị số', defaultDone: false }
        ]
      },
      {
        id: '1.1',
        phase: 'GĐ 1: Quick-Start 1x TL074',
        title: '1.1 Quick-Start Bước 1: Test 1 bộ tích phân đơn trên 1× TL074',
        priority: 'P0 - Bắt buộc',
        defaultStatus: 'Chưa làm',
        modules: ['Board 2-3'],
        ics: ['TL074'],
        dod: 'Bơm sóng vuông 300Hz (±1V) vào Pin 2 → đo Pin 1 ra sóng tam giác cân đối.',
        notionUrl: 'https://app.notion.com/p/42e001e7d9b281ce91ddda1caacba8ef',
        steps: [
          { id: 'a_1.1_1', text: 'Đặt UDP3305S ở ±12.00V và bật OCP = 100 mA', defaultDone: false },
          { id: 'a_1.1_2', text: 'Cắm 1 con TL074: nối Pin 4 → +12V, Pin 11 → -12V, gắn 2 tụ gốm 100nF xuống GND sát chip', defaultDone: false },
          { id: 'a_1.1_3', text: 'Nối Pin 3 (1IN+) xuống GND', defaultDone: false },
          { id: 'a_1.1_4', text: 'Mắc tụ Film 100nF giữa Pin 1 và Pin 2, kèm tạm trở 100kΩ song song tụ để chống trôi DC', defaultDone: false },
          { id: 'a_1.1_5', text: 'Dùng FY6900 bơm sóng vuông 300 Hz (±1V, Offset 0V) qua trở 10kΩ vào Pin 2', defaultDone: false },
          { id: 'a_1.1_6', text: 'Đo Pin 1 bằng ZT-703S: xác nhận ra sóng tam giác cân đối', defaultDone: false },
          { id: 'a_1.1_7', text: 'Rút bỏ trở 100kΩ song song tụ trước khi sang Bước 2', defaultDone: false }
        ]
      },
      {
        id: '1.2',
        phase: 'GĐ 1: Quick-Start 1x TL074',
        title: '1.2 Quick-Start Bước 2: Giải hệ RLC / Lò xo bậc 2 trên trọn 1× TL074',
        priority: 'P0 - Bắt buộc',
        defaultStatus: 'Chưa làm',
        modules: ['Board 2-3', 'Board 4'],
        ics: ['TL074'],
        dod: 'Quan sát đủ 4 chế độ tắt dần (Y-T) và vòng tròn/xoắn ốc pha (X-Y + Afterglow) ở f₀ ≈ 159Hz.',
        notionUrl: 'https://app.notion.com/p/42e001e7d9b2814c845dcf0320045626',
        steps: [
          { id: 'a_1.2_1', text: 'Nối chung Pin 3, Pin 5, Pin 10, Pin 12 xuống GND', defaultDone: false },
          { id: 'a_1.2_2', text: 'Cổng 1 (INT 1): tụ Film 100nF giữa Pin 2–1; trở 10kΩ từ Pin 14 → Pin 2 (Pin 1 = -v)', defaultDone: false },
          { id: 'a_1.2_3', text: 'Cổng 2 (INT 2): tụ Film 100nF giữa Pin 6–7; trở 10kΩ từ Pin 1 → Pin 6 (Pin 7 = +x)', defaultDone: false },
          { id: 'a_1.2_4', text: 'Cổng 3 (INV): trở 10kΩ từ Pin 1 → Pin 9; trở hồi tiếp 10kΩ giữa Pin 9–8 (Pin 8 = +v)', defaultDone: false },
          { id: 'a_1.2_5', text: 'Cổng 4 (SUM): trở hồi tiếp 10kΩ giữa Pin 13–14; đưa 3 nhánh qua 10kΩ vào Pin 13: biến trở β từ Pin 7 (+x), biến trở α từ Pin 8 (+v), và sóng vuông 15 Hz (±1V) từ FY6900', defaultDone: false },
          { id: 'a_1.2_6', text: 'Kẹp CH1 vào Pin 7 (+x) và CH2 vào Pin 8 (+v) trên ZT-703S', defaultDone: false },
          { id: 'a_1.2_7', text: 'Vặn biến trở cản α từ lớn về 0 quan sát đủ 4 chế độ (quá cản → tới hạn → tắt dần → sin vĩnh cửu)', defaultDone: false },
          { id: 'a_1.2_8', text: 'Chuyển ZT-703S sang X-Y Mode + Afterglow để xem quỹ đạo xoắn ốc & vòng tròn pha khép kín', defaultDone: false }
        ]
      },
      {
        id: '2.1',
        phase: 'GĐ 2: Nguồn & Board 1-5',
        title: '2.1 Dựng Board 1: Trạm nguồn hình sao, áp chuẩn ±10.000V (TL431) & NE555',
        priority: 'P0 - Bắt buộc',
        defaultStatus: 'Chưa làm',
        modules: ['Board 1'],
        ics: ['TL431', 'NE555'],
        dod: '2 mốc TL431 đạt +10.000V và -10.000V (±5mV) đo bằng DMM; bus nguồn hình sao ổn định.',
        notionUrl: 'https://app.notion.com/p/42e001e7d9b28159bba9cd18f3ec0f44',
        steps: [
          { id: 'a_2.1_1', text: 'Lắp trạm chia nguồn hình sao nhận dây Banana từ UDP3305S (+12V, GND, -12V, +5V)', defaultDone: false },
          { id: 'a_2.1_2', text: 'Gắn cặp tụ lọc 22µF || 100nF tại đầu vào trạm nguồn và từng board nhận nguồn', defaultDone: false },
          { id: 'a_2.1_3', text: 'Lắp 2 mạch TL431 (1 nhánh +12V, 1 nhánh -12V) qua trở hạn dòng 1kΩ và trimpot 3296W', defaultDone: false },
          { id: 'a_2.1_4', text: 'Dùng DMM 25,000 counts trên ZT-703S căn chỉnh chốt chuẩn +10.000V và -10.000V (±1 MU)', defaultDone: false },
          { id: 'a_2.1_5', text: 'Đi dây nguồn hình sao riêng biệt từ Board 1 tới từng breadboard (không câu nối tiếp giữa các board)', defaultDone: false },
          { id: 'a_2.1_6', text: '(Tùy chọn) Lắp mạch NE555 Astable chạy +5V (gắn tụ 10nF từ Pin 5 xuống GND) làm xung Rep-Op dự phòng', defaultDone: false }
        ]
      },
      {
        id: '2.2',
        phase: 'GĐ 2: Nguồn & Board 1-5',
        title: '2.2 Dựng Board 2 & 3: Ngân hàng 4–6 bộ Tích phân 3 chế độ (IC/OP/HOLD)',
        priority: 'P0 - Bắt buộc',
        defaultStatus: 'Chưa làm',
        modules: ['Board 2-3'],
        ics: ['TL074', 'DG412DJ'],
        dod: 'Cả 4–6 kênh chạy ổn định 3 chế độ IC/OP/HOLD; trôi áp ở HOLD thấp; xả tụ nhanh sau ~5ms.',
        notionUrl: 'https://app.notion.com/p/42e001e7d9b281e4a6b8c627323fb6b4',
        steps: [
          { id: 'a_2.2_1', text: 'Bố trí 2× TL074 + 3× DG412DJ kèm tụ gốm 100nF sát chân nguồn từng IC', defaultDone: false },
          { id: 'a_2.2_2', text: 'Đấu đúng 4 đường nguồn cho mỗi DG412DJ: Pin 13 = +12V, Pin 4 = -12V, Pin 12 = +5V, Pin 5 = GND', defaultDone: false },
          { id: 'a_2.2_3', text: 'Đặt công tắc SW_OP nằm sát nút đất ảo IN- của TL074 để giảm méo do R_on', defaultDone: false },
          { id: 'a_2.2_4', text: 'Gắn tụ Film 100nF đã ghép cặp, trở hồi tiếp nạp 10kΩ (SW_IC1), nhánh nạp -V_IC (SW_IC2) và ngõ vào ×1 (10kΩ) / ×10 (1kΩ)', defaultDone: false },
          { id: 'a_2.2_5', text: 'Lắp transistor 2N3904 đảo tín hiệu CTRL / ~CTRL và 4 nút nhấn cơ xả tụ tay', defaultDone: false },
          { id: 'a_2.2_6', text: 'Đi dây xung logic sát mép ngoài board, tránh chạy song song chân IN-', defaultDone: false },
          { id: 'a_2.2_7', text: 'Test nạp áp điều kiện đầu (IC ~5ms), chạy giải toán (OP bằng xung Rep-Op 20Hz từ FY6900 CH1), và đóng băng (HOLD) đo bằng DMM', defaultDone: false }
        ]
      },
      {
        id: '2.3',
        phase: 'GĐ 2: Nguồn & Board 1-5',
        title: '2.3 Dựng Board 4: Khối 4 Bộ Cộng Đảo (SUM) & 4 Bộ Đảo Dấu (INV)',
        priority: 'P0 - Bắt buộc',
        defaultStatus: 'Chưa làm',
        modules: ['Board 4'],
        ics: ['TL074'],
        dod: '4 kênh SUM cộng đúng trọng số ×1/×10 đảo dấu; 4 kênh INV đảo chính xác -1.00× (±1%).',
        notionUrl: 'https://app.notion.com/p/42e001e7d9b28124a0e3e6f826196dbe',
        steps: [
          { id: 'a_2.3_1', text: 'Cắm 2× TL074 kèm tụ lọc nguồn 22µF || 100nF đầu board và 100nF sát IC', defaultDone: false },
          { id: 'a_2.3_2', text: 'Nối tất cả chân IN+ (Pin 3, 5, 10, 12) của cả 2 chip xuống GND', defaultDone: false },
          { id: 'a_2.3_3', text: 'Đấu 4 cổng làm Bộ Cộng Đảo (SUM) với Rf = 10kΩ và nhiều ngõ vào 10kΩ (×1), 1kΩ (×10)', defaultDone: false },
          { id: 'a_2.3_4', text: 'Đấu 4 cổng làm Bộ Đảo Dấu (INV) với Rin = Rf = 10kΩ (Vout = -Vin)', defaultDone: false },
          { id: 'a_2.3_5', text: 'Cấp áp DC thử (±1V, ±5V) kiểm tra toàn bộ 8 kênh cộng đúng trọng số và đảo dấu chuẩn -1.00×', defaultDone: false }
        ]
      },
      {
        id: '2.4',
        phase: 'GĐ 2: Nguồn & Board 1-5',
        title: '2.4 Dựng Board 5: Ngân hàng 8–10 Biến trở hệ số có đệm (Buffer)',
        priority: 'P0 - Bắt buộc',
        defaultStatus: 'Chưa làm',
        modules: ['Board 5'],
        ics: ['TL074'],
        dod: 'Chỉnh mượt k ∈ [0, 1]; 4 kênh đệm TL074 không bị sụt áp khi cắm vào nhánh 10kΩ.',
        notionUrl: 'https://app.notion.com/p/42e001e7d9b2815da6d5c0e29df8ce95',
        steps: [
          { id: 'a_2.4_1', text: 'Gắn 8–10 biến trở xoay 10kΩ kèm núm vặn cố định lên Board 5', defaultDone: false },
          { id: 'a_2.4_2', text: 'Cắm 1× TL074 (kèm tụ decoupling 100nF) mắc 4 tầng Voltage Follower (OUT nối thẳng IN-, chân giữa biến trở vào IN+) cho 4 biến trở chính', defaultDone: false },
          { id: 'a_2.4_3', text: 'Kiểm tra hệ số chia k ∈ [0, 1] mượt mà khi vặn núm', defaultDone: false },
          { id: 'a_2.4_4', text: 'Xác nhận điện áp ngõ ra của các kênh có Buffer không bị sụt áp khi cắm tải 10kΩ từ Board 2–4', defaultDone: false }
        ]
      },
      {
        id: '2.5',
        phase: 'GĐ 2: Nguồn & Board 1-5',
        title: '2.5 Nghiệm thu nhóm bài toán Tuyến tính Cấp 1–3 (Bậc 1 đến Bậc 6)',
        priority: 'P1 - Quan trọng',
        defaultStatus: 'Chưa làm',
        modules: ['Board 1', 'Board 2-3', 'Board 4', 'Board 5'],
        ics: ['TL074', 'DG412DJ', 'TL431'],
        dod: 'Chạy thành công hệ bậc 1, cộng hưởng bậc 2, hiện tượng Phách (bậc 4) và hệ treo 1/4 xe.',
        notionUrl: 'https://app.notion.com/p/42e001e7d9b2812a896aeb0517bd263a',
        steps: [
          { id: 'a_2.5_1', text: 'Cấp 1 (Bậc 1): Mô phỏng làm nguội Newton / mạch RC, kiểm tra đường cong hàm mũ e^(-t/τ)', defaultDone: false },
          { id: 'a_2.5_2', text: 'Cấp 2 (Bậc 2): Dùng FY6900 quét tần số sóng sin quanh ω₀ để bắt đỉnh Cộng hưởng', defaultDone: false },
          { id: 'a_2.5_3', text: 'Cấp 3A (Bậc 4): Đấu hai lò xo liên kết, quan sát hiện tượng Phách (Beats) trao đổi năng lượng giữa x₁ và x₂ trên 2 kênh ZT-703S', defaultDone: false },
          { id: 'a_2.5_4', text: 'Cấp 3B (Bậc 4): Đấu hệ thống treo 1/4 xe ô tô, bơm xung ổ gà từ FY6900 khảo sát độ êm thân xe vs. độ bám bánh', defaultDone: false },
          { id: 'a_2.5_5', text: 'Cấp 3C: Lắp vòng điều khiển PID phần cứng (lấy -ẏ trực tiếp từ đối tượng thay cho khâu vi phân)', defaultDone: false }
        ]
      },
      {
        id: '3.1',
        phase: 'GĐ 3: Hệ Lai Board 6',
        title: '3.1 Dựng Board 6: Khối So sánh (4× LM311), Analog MUX (2× DG412DJ) & Diode Chua',
        priority: 'P1 - Quan trọng',
        defaultStatus: 'Chưa làm',
        modules: ['Board 6'],
        ics: ['LM311', 'DG412DJ'],
        dod: 'LM311 xuất xung sạch 0V/+5V không rung; MUX chọn đúng Input A/B theo dấu tín hiệu.',
        notionUrl: 'https://app.notion.com/p/42e001e7d9b2819ca820c3cd54a65b4f',
        steps: [
          { id: 'a_3.1_1', text: 'Cắm 4× LM311 (Pin 8 = +12V, Pin 4 = -12V, Pin 1 = GND), kéo Pin 7 lên +5V qua trở 4.7kΩ', defaultDone: false },
          { id: 'a_3.1_2', text: 'Mắc trở hồi tiếp dương 1MΩ từ Pin 7 về IN+ (kèm trở đầu vào 10kΩ) tạo Hysteresis chống rung', defaultDone: false },
          { id: 'a_3.1_3', text: 'Lắp transistor 2N3904 tạo cặp lệnh đối nghịch CTRL / ~CTRL lái 2× DG412DJ thành các bộ chọn kênh Analog MUX 2-to-1', defaultDone: false },
          { id: 'a_3.1_4', text: 'Lắp cụm diode 1N4148 + điện trở tạo đặc tuyến phi tuyến từng đoạn (Diode Chua)', defaultDone: false },
          { id: 'a_3.1_5', text: 'Test bằng sóng tam giác FY6900 đi qua 0V: xác nhận ngõ ra LM311 chuyển 0V ↔ +5V dứt khoát và MUX lật tín hiệu sạch', defaultDone: false }
        ]
      },
      {
        id: '3.2',
        phase: 'GĐ 3: Hệ Lai Board 6',
        title: '3.2 Thí nghiệm Hệ Lai & Hỗn loạn Cấp 4–5 (Coulomb, Bóng nảy 2D, Chua)',
        priority: 'P1 - Quan trọng',
        defaultStatus: 'Chưa làm',
        modules: ['Board 6', 'Board 2-3', 'Board 4'],
        ics: ['LM311', 'DG412DJ', 'TL074'],
        dod: 'Quan sát được đường bao tam giác Coulomb, quỹ đạo bóng nảy 2D và Double Scroll Chua trên X-Y.',
        notionUrl: 'https://app.notion.com/p/42e001e7d9b281f392ddfbfbc95a6c9a',
        steps: [
          { id: 'a_3.2_1', text: '4A — Ma sát khô Coulomb: Lắp cụm LM311 + MUX chọn ±10V theo dấu +v, kiểm tra đường bao tắt dần hình tam giác và dừng chết đột ngột', defaultDone: false },
          { id: 'a_3.2_2', text: '4B — Quả bóng nảy 2D: Dùng -g từ TL431 và LM311 bắt ngưỡng chạm sàn/tường lật vận tốc v⁺ = -e·v⁻, quan sát Nghịch lý Zeno trên X-Y', defaultDone: false },
          { id: 'a_3.2_3', text: '4C — Van der Pol tuyến tính từng đoạn: Dùng LM311 đảo dấu hệ số cản tại |x| = 1 để tạo Chu trình giới hạn (Limit Cycle)', defaultDone: false },
          { id: 'a_3.2_4', text: 'Cấp 5 — Mạch hỗn loạn Chua (Bậc 3): Đấu TL074 + cụm Diode Chua 1N4148, vặn dần α quanh 15.6 xem phân nhánh nhân đôi chu kỳ 1 → 2 → 4 → Double Scroll trên ZT-703S X-Y + Afterglow', defaultDone: false }
        ]
      },
      {
        id: '4.1',
        phase: 'GĐ 4: Phi Tuyến Board 7',
        title: '4.1 Dựng & hiệu chuẩn Board 7: Khối Nhân Phi Tuyến (2× AD633JN + 1× TL074)',
        priority: 'P1 - Quan trọng',
        defaultStatus: 'Chưa làm',
        modules: ['Board 7'],
        ics: ['AD633JN', 'TL074'],
        dod: 'Cả 2 chip AD633JN nhân đúng 4 góc phần tư W = XY/10V (±2%); test xong chế độ Chia & Khai căn.',
        notionUrl: 'https://app.notion.com/p/42e001e7d9b2812a942dcb23fe6ead8d',
        steps: [
          { id: 'a_4.1_1', text: 'Kiểm tra chắc chắn OCP = 100–150 mA trên UDP3305S trước khi cắm AD633JN', defaultDone: false },
          { id: 'a_4.1_2', text: 'Kiểm tra đúng thứ tự chân bản DIP-8 AD633JN/JNZ (Pin 8 = +12V, Pin 5 = -12V, 1/2 = X1/X2, 3/4 = Y1/Y2, 6 = Z, 7 = W)', defaultDone: false },
          { id: 'a_4.1_3', text: 'Test chế độ nhân (X2 = Y2 = Z = GND): cấp các cặp DC (±5V, ±5V) kiểm tra W = (X1·Y1)/10V đúng cả 4 góc phần tư (±2.50V)', defaultDone: false },
          { id: 'a_4.1_4', text: 'Cắm 1× TL074 phụ trợ: test khuếch đại bù và lắp thử vòng hồi tiếp Mạch Chia (Vout = -10V·Vnum/Vden)', defaultDone: false },
          { id: 'a_4.1_5', text: 'Test chế độ Khai căn (nối chung X1, Y1 vào Wout kèm diode chặn cực tính chống khóa mạch)', defaultDone: false }
        ]
      },
      {
        id: '4.2',
        phase: 'GĐ 4: Phi Tuyến Board 7',
        title: '4.2 Thí nghiệm Phi tuyến & Thiên văn Cấp 6–7 (Lorenz, Lotka-Volterra, Duffing, Hénon-Heiles)',
        priority: 'P1 - Quan trọng',
        defaultStatus: 'Chưa làm',
        modules: ['Board 7', 'Board 2-3', 'Board 4', 'Board 5'],
        ics: ['AD633JN', 'TL074'],
        dod: 'Vẽ thành công Cánh bướm Lorenz (X-Z), chu trình Lotka-Volterra, Van der Pol ECG và quỹ đạo Hénon-Heiles.',
        notionUrl: 'https://app.notion.com/p/42e001e7d9b28102ab13c218de8e6047',
        steps: [
          { id: 'a_4.2_1', text: 'Tính sẵn Amplitude Scaling cho từng hệ để mọi nút điện áp nằm gọn trong [-10V, +10V] (tính cả hệ số chia 10V của AD633JN)', defaultDone: false },
          { id: 'a_4.2_2', text: '6A — Lorenz Attractor: Dùng 2× AD633JN + 3 INT (σ=10, ρ=28, β=8/3), đưa (x, z) lên X-Y + Afterglow xem Cánh bướm hỗn loạn', defaultDone: false },
          { id: 'a_4.2_3', text: '6B — Lotka–Volterra: Dùng 1× AD633JN + 2 INT vẽ chu trình Thỏ – Cáo lệch pha 90°', defaultDone: false },
          { id: 'a_4.2_4', text: '6C — Van der Pol chuẩn / Duffing / Tên lửa chia: Tăng μ xem Van der Pol chuyển từ Sin sang dạng nhịp tim ECG; thử Duffing (x³) và bài toán Tên lửa đổi khối lượng', defaultDone: false },
          { id: 'a_4.2_5', text: 'Cấp 7 — Hệ thiên văn Hénon–Heiles: Dùng 2× AD633JN + 4 INT (tận dụng ngõ vào vi sai AD633 #2 tính (y-x)[-(x+y)] = x²-y²), tăng điều kiện đầu xem đủ 3 vùng năng lượng (hoa hồng → hỗn loạn → thoát ra vô cực)', defaultDone: false }
        ]
      },
      {
        id: '5.1',
        phase: 'GĐ 5: Phụ trợ 5V',
        title: '5.1 (Tùy chọn) Dựng Board 8: Khối phụ trợ 5V (MCP602) & Đầu ra âm thanh/LED',
        priority: 'P2 - Mở rộng',
        defaultStatus: 'Chưa làm',
        modules: ['Board 8'],
        ics: ['MCP602', 'CD4066'],
        dod: 'Board 8 chạy độc lập trên CH3 +5V (đất ảo 2.5V), xuất lọc mượt ra loa vi tính / cặp LED 2 màu.',
        notionUrl: 'https://app.notion.com/p/42e001e7d9b28106902ef2fff3abeec5',
        steps: [
          { id: 'a_5.1_1', text: 'Cách ly hoàn toàn Board 8 khỏi đường ±12V; chỉ cấp nguồn đơn +5.00V (CH3) & GND', defaultDone: false },
          { id: 'a_5.1_2', text: 'Tạo đường đất ảo +2.5V bằng cầu chia áp + Buffer MCP602 để đặt làm mốc IN+', defaultDone: false },
          { id: 'a_5.1_3', text: 'Lắp mạch lọc thông thấp ngõ ra hoặc tầng đệm lái cặp LED 2 màu đấu ngược (khi thay tụ tích phân 1µF chạy chậm ~1 Hz)', defaultDone: false },
          { id: 'a_5.1_4', text: 'Lắp ngõ xuất âm thanh qua tụ nối tầng + chiết áp nhỏ ra loa vi tính để nghe tiếng cộng hưởng RLC & hỗn loạn Chua/Lorenz ở dải 200 Hz – 1 kHz', defaultDone: false }
        ]
      }
    ],
    bomItems: [
      { id: 'ab1', name: 'TL074 (Quad JFET Op-Amp)', matchCodes: ['TL074', 'TL074CN', 'TL074IN'], group: 'IC chủ lực', pkg: 'DIP-14', qtyNeeded: 5, qtyLabel: '5–7 con (có sẵn 5)', module: 'Board 2, 3, 4, 5, 7', note: 'Op-Amp JFET xương sống (20 cổng). Nguồn nằm giữa chip: Pin 4 = +12V, Pin 11 = -12V.', defaultBought: true, icId: 'TL074', critical: true },
      { id: 'ab2', name: 'AD633JN / AD633JNZ (4-Quad Multiplier)', matchCodes: ['AD633JN', 'AD633JNZ', 'AD633'], group: 'IC chủ lực', pkg: 'DIP-8', qtyNeeded: 2, qtyLabel: '2 con', module: 'Board 7', note: 'Nhân 4 góc phần tư. BẮT BUỘC đúng bản DIP JN/JNZ, tránh SMD AD633JR!', defaultBought: false, icId: 'AD633JN', critical: true },
      { id: 'ab3', name: 'DG412DJ (hoặc DG413DJ)', matchCodes: ['DG412DJ', 'DG412', 'DG413DJ', 'DG413'], group: 'IC chủ lực', pkg: 'DIP-16', qtyNeeded: 5, qtyLabel: '5 con', module: 'Board 2, 3, 6', note: 'Công tắc analog ±12V, nhận thẳng 0V/+5V. Tránh mua nhầm DG411DJ (ngược logic).', defaultBought: false, icId: 'DG412DJ', critical: true },
      { id: 'ab4', name: 'LM311 (High-Speed Comparator)', matchCodes: ['LM311', 'LM311P', 'LM311N'], group: 'IC chủ lực', pkg: 'DIP-8', qtyNeeded: 5, qtyLabel: '4–5 con (có sẵn 5)', module: 'Board 6', note: 'Bộ so sánh tốc độ cao. Pin 1 = GND, Pin 7 kéo trở 4.7kΩ lên +5V.', defaultBought: true, icId: 'LM311', critical: true },
      { id: 'ab5', name: 'TL431 (Programmable Voltage Ref)', matchCodes: ['TL431', 'TL431A'], group: 'IC chủ lực', pkg: 'TO-92', qtyNeeded: 2, qtyLabel: '2 con (có sẵn 5)', module: 'Board 1', note: 'Ổn áp tham chiếu tạo mốc ±10.000V (±1 MU). Kiểm tra thứ tự chân theo hãng.', defaultBought: true, icId: 'TL431', critical: false },
      { id: 'ab6', name: 'NE555 (Timer Rep-Op dự phòng)', matchCodes: ['NE555', 'LM555'], group: 'IC chủ lực', pkg: 'DIP-8', qtyNeeded: 1, qtyLabel: '0–1 con (có sẵn 9)', module: 'Board 1', note: 'Dự phòng phát xung Rep-Op khi 2 kênh FY6900 đều bận. Chỉ cấp +5V.', defaultBought: true, icId: 'NE555', critical: false },
      { id: 'ab7', name: 'MCP602 (5V Rail-to-Rail Op-Amp)', matchCodes: ['MCP602', 'MCP602-I/P'], group: 'IC chủ lực', pkg: 'DIP-8', qtyNeeded: 4, qtyLabel: '2–4 con (có sẵn 20)', module: 'Board 8 (5V)', note: 'Op-Amp CMOS Rail-to-Rail 5V. Max 6.0V — CẤM cắm vào ±12V!', defaultBought: true, icId: 'MCP602', critical: true },
      { id: 'ab8', name: 'CD4066 (Quad Bilateral Switch 5V)', matchCodes: ['CD4066', 'CD4066BE'], group: 'IC chủ lực', pkg: 'DIP-14', qtyNeeded: 0, qtyLabel: '0 con hệ chính (có sẵn 5)', module: 'Board 8 (tùy chọn)', note: 'Max 18V tổng — KHÔNG dùng trên bus ±12V (đã thay bằng DG412DJ).', defaultBought: true, icId: 'CD4066', critical: true },
      { id: 'ab9', name: 'Diode 1N4148', matchCodes: ['1N4148'], group: 'Bán dẫn phụ', pkg: 'DO-35', qtyNeeded: 20, qtyLabel: '20 con', module: 'Board 6, 7', note: 'Diode Chua, kẹp áp, mạch phi tuyến đoạn, chặn cực tính mạch khai căn.', defaultBought: false, icId: null, critical: false },
      { id: 'ab10', name: 'Transistor 2N3904 (NPN)', matchCodes: ['2N3904'], group: 'Bán dẫn phụ', pkg: 'TO-92 (NPN)', qtyNeeded: 5, qtyLabel: '5 con', module: 'Board 2, 3, 6', note: 'Đảo tín hiệu CTRL / ~CTRL và đệm dòng điều khiển.', defaultBought: false, icId: null, critical: false },
      { id: 'ab11', name: 'Transistor 2N3906 (PNP)', matchCodes: ['2N3906'], group: 'Bán dẫn phụ', pkg: 'TO-92 (PNP)', qtyNeeded: 5, qtyLabel: '5 con', module: 'Board 6', note: 'Bổ trợ đảo tín hiệu / tầng đệm phụ.', defaultBought: false, icId: null, critical: false },
      { id: 'ab12', name: 'Điện trở 10kΩ (1%)', matchCodes: ['10K', '10KOHM'], group: 'Điện trở 1%', pkg: 'Metal Film 5 vạch, 1/4W', qtyNeeded: 100, qtyLabel: '100 con', module: 'Toàn bộ Board', note: 'Trị số chuẩn (×1) cho toàn bộ mạch tích phân, cộng, đảo dấu.', defaultBought: false, icId: null, critical: false },
      { id: 'ab13', name: 'Điện trở 1kΩ (1%)', matchCodes: ['1K', '1KOHM'], group: 'Điện trở 1%', pkg: 'Metal Film 5 vạch, 1/4W', qtyNeeded: 30, qtyLabel: '30 con', module: 'Board 1, 2, 3, 4', note: 'Trọng số ×10 và trở hạn dòng cho TL431.', defaultBought: false, icId: null, critical: false },
      { id: 'ab14', name: 'Điện trở 100kΩ (1%)', matchCodes: ['100K', '100KOHM'], group: 'Điện trở 1%', pkg: 'Metal Film 5 vạch, 1/4W', qtyNeeded: 30, qtyLabel: '30 con', module: 'Board 2, 3, 4', note: 'Trọng số ×0.1 và trở xả tạm khi test Bước 1.', defaultBought: false, icId: null, critical: false },
      { id: 'ab15', name: 'Điện trở 4.7kΩ (1%)', matchCodes: ['4.7K', '4K7'], group: 'Điện trở 1%', pkg: 'Metal Film 5 vạch, 1/4W', qtyNeeded: 20, qtyLabel: '20 con', module: 'Board 6', note: 'Pull-up chân 7 LM311 lên +5V.', defaultBought: false, icId: null, critical: true },
      { id: 'ab16', name: 'Điện trở 1MΩ (1%)', matchCodes: ['1M', '1MOHM'], group: 'Điện trở 1%', pkg: 'Metal Film 5 vạch, 1/4W', qtyNeeded: 10, qtyLabel: '10 con', module: 'Board 6', note: 'Hồi tiếp dương tạo Hysteresis chống rung cho LM311.', defaultBought: false, icId: null, critical: false },
      { id: 'ab17', name: 'Biến trở xoay 10kΩ kèm núm', matchCodes: ['3590S', 'BIEN TRO XOAY', 'POT 10K'], group: 'Biến trở', pkg: 'Ưu tiên 10 vòng 3590S', qtyNeeded: 10, qtyLabel: '8–10 con', module: 'Board 5', note: 'Chỉnh tham số vật lý theo thời gian thực.', defaultBought: false, icId: null, critical: false },
      { id: 'ab18', name: 'Biến trở tinh chỉnh 3296W 10kΩ', matchCodes: ['3296W', '3296', 'TRIMPOT'], group: 'Biến trở', pkg: 'Trimpot nhiều vòng', qtyNeeded: 10, qtyLabel: '10 con', module: 'Board 1, 7', note: 'Căn chuẩn TL431 (±10.000V) và chỉnh offset.', defaultBought: false, icId: null, critical: false },
      { id: 'ab19', name: 'Tụ Film 100nF (104)', matchCodes: ['FILM 100NF', 'MYLAR 100NF', '104 FILM'], group: 'Tụ điện', pkg: 'Mylar / Polypropylene', qtyNeeded: 12, qtyLabel: '12 con', module: 'Board 2, 3', note: 'Tụ tích phân chính (τ = 1ms). Chọn 6 con khớp nhất bằng DMM. CẤM tụ hóa / MLCC!', defaultBought: false, icId: null, critical: true },
      { id: 'ab20', name: 'Tụ Film 10nF (103)', matchCodes: ['FILM 10NF', '103 FILM'], group: 'Tụ điện', pkg: 'Mylar / Polypropylene', qtyNeeded: 6, qtyLabel: '6 con', module: 'Board 2, 3', note: 'Đổi tốc độ thời gian chạy nhanh ×10 (τ = 0.1ms).', defaultBought: false, icId: null, critical: false },
      { id: 'ab21', name: 'Tụ Film 1µF (105)', matchCodes: ['FILM 1UF', '105 FILM'], group: 'Tụ điện', pkg: 'Mylar / Polypropylene', qtyNeeded: 6, qtyLabel: '6 con', module: 'Board 2, 3', note: 'Đổi tốc độ chạy chậm ÷10 (τ = 10ms) quan sát LED/đồng hồ kim.', defaultBought: false, icId: null, critical: false },
      { id: 'ab22', name: 'Tụ gốm 100nF (104)', matchCodes: ['104', '100NF'], group: 'Tụ điện', pkg: 'Ceramic', qtyNeeded: 40, qtyLabel: '40 con', module: 'Toàn bộ Board', note: 'Tụ Decoupling cắm sát chân nguồn từng IC.', defaultBought: false, icId: null, critical: true },
      { id: 'ab23', name: 'Tụ hóa 22µF / 25V', matchCodes: ['22UF'], group: 'Tụ điện', pkg: 'Electrolytic ≥ 25V', qtyNeeded: 16, qtyLabel: '16 con', module: 'Toàn bộ Board', note: 'Lọc nguồn cục bộ (song song 100nF) tại đầu vào mỗi breadboard.', defaultBought: false, icId: null, critical: false },
      { id: 'ab24', name: 'Breadboard 830 lỗ', matchCodes: ['BREADBOARD', '830'], group: 'Cơ khí & Dây', pkg: 'Loại tốt, kẹp chắc', qtyNeeded: 8, qtyLabel: '7–8 miếng', module: 'Board 1–8', note: 'Quy hoạch cố định Board 1–8 dạng module Patchbay.', defaultBought: false, icId: null, critical: false },
      { id: 'ab25', name: 'Bộ dây cấp nguồn, Patchbay & Nút nhấn', matchCodes: ['BANANA', 'PATCHBAY', 'JUMPER'], group: 'Cơ khí & Dây', pkg: 'Banana-to-Pin, 22AWG, Jumper mềm, Header, 4 nút nhấn', qtyNeeded: 1, qtyLabel: 'Đủ dùng', module: 'Toàn hệ thống', note: 'Banana từ UDP3305S vào Board 1; 22AWG đi nội bộ; jumper mềm làm Patchbay; 4 nút nhấn xả tụ tay.', defaultBought: false, icId: null, critical: false }
    ],
    icProfiles: [
      {
        id: 'TL074', code: 'TL074', title: 'TL074 — Quad JFET Op-Amp (Xương sống tính toán)', pkg: 'DIP-14',
        module: 'Board 2–5, Board 7', powerPins: '+12V (Pin 4 GIỮA CHIP) • -12V (Pin 11 GIỮA CHIP)',
        role: 'Tích hợp 4 cổng Op-Amp ngõ vào JFET trở kháng cực đại (~10^12 Ω, I_B ≈ 65 pA), Slew Rate 13 V/µs. Làm Tích phân, Cộng đảo, Đảo dấu, Buffer biến trở và vòng hồi tiếp Chia/Căn.',
        principle: 'Khi hồi tiếp âm về IN-, Op-Amp giữ V- = V+ (Đất ảo 0V khi IN+ nối GND), ép mọi dòng vào rẽ hết qua tụ/trở hồi tiếp. Không phải Rail-to-Rail nên giữ tín hiệu trong ±10V.',
        traps: [
          'CẠM BẪY NGUỒN GIỮA CHIP: Pin 4 = +12V, Pin 11 = -12V (KHÔNG nằm ở góc 14/7 như TTL 74LS!). Không có chân GND trên chip.',
          'Lỗi Phase Inversion: Nếu tín hiệu vào tụt sát -12V (trong vùng 2–3V sát ray âm), ngõ ra có thể vọt lật ngược lên +12V.'
        ],
        pins: [
          { num: 1, name: '1OUT', type: 'io', wireTo: 'Ngõ ra cổng 1 (Quick-Start: -v / Tụ 100nF)' },
          { num: 2, name: '1IN-', type: 'io', wireTo: 'Đất ảo cổng 1 (tụ hồi tiếp / trở 10kΩ)' },
          { num: 3, name: '1IN+', type: 'gnd', wireTo: 'GND (0V) hoặc chân giữa POT nếu làm Buffer' },
          { num: 4, name: 'VCC+', type: 'vcc', wireTo: '+12.00V (CH1 UDP3305S — Ở GIỮA CHIP!)' },
          { num: 5, name: '2IN+', type: 'gnd', wireTo: 'GND (0V) hoặc POT' },
          { num: 6, name: '2IN-', type: 'io', wireTo: 'Đất ảo cổng 2' },
          { num: 7, name: '2OUT', type: 'io', wireTo: 'Ngõ ra cổng 2 (Quick-Start: +x)' },
          { num: 8, name: '3OUT', type: 'io', wireTo: 'Ngõ ra cổng 3 (Quick-Start: +v)' },
          { num: 9, name: '3IN-', type: 'io', wireTo: 'Đất ảo cổng 3' },
          { num: 10, name: '3IN+', type: 'gnd', wireTo: 'GND (0V)' },
          { num: 11, name: 'VCC-', type: 'vneg', wireTo: '-12.00V (CH2 UDP3305S — Ở GIỮA CHIP!)' },
          { num: 12, name: '4IN+', type: 'gnd', wireTo: 'GND (0V)' },
          { num: 13, name: '4IN-', type: 'io', wireTo: 'Đất ảo cổng 4 (SUM)' },
          { num: 14, name: '4OUT', type: 'io', wireTo: 'Ngõ ra cổng 4 (Quick-Start: +acc / ¨x)' }
        ]
      },
      {
        id: 'AD633JN', code: 'AD633JN', title: 'AD633JN / JNZ — Bộ Nhân Tương Tự 4 Góc Phần Tư', pkg: 'DIP-8',
        module: 'Board 7 (2 con)', powerPins: '+12V (Pin 8) • -12V (Pin 5)',
        role: 'Nhân liên tục 2 điện áp bất kỳ dấu (+/+) (+/-) (-/+) (-/-) bằng lõi Tế bào Gilbert và chuẩn Zener 10.0V laser-trimmed.',
        principle: 'Hàm truyền: W = ((X1 - X2)(Y1 - Y2)) / 10V + Z. Khi tận dụng ngõ vào vi sai (X1=y, X2=x, Y1=-(x+y)), 1 chip tính trực tiếp x² - y² cho hệ Hénon–Heiles. Nhốt vào vòng hồi tiếp TL074 tạo mạch Chia & Khai căn.',
        traps: [
          'BẮT BUỘC đúng bản DIP-8 (AD633JN / AD633JNZ): Pin 8 = +12V, Pin 5 = -12V. Bản dán SMD AD633JR có thứ tự chân KHÁC HẲN!',
          'Luôn bật OCP = 100–150 mA trên CH1 & CH2 UDP3305S trước khi cấp nguồn để bảo vệ chip đắt tiền.',
          'Chú ý hệ số chia 10V khi tính Amplitude Scaling (VD: 5V × 5V / 10V = 2.50V).'
        ],
        pins: [
          { num: 1, name: 'X1 (+)', type: 'io', wireTo: 'Biến X dương (VD: +x hoặc Wout khi Chia/Căn)' },
          { num: 2, name: 'X2 (-)', type: 'io', wireTo: 'GND khi nhân thường (hoặc +x khi tính y-x)' },
          { num: 3, name: 'Y1 (+)', type: 'io', wireTo: 'Biến Y dương (VD: +y, +z hoặc mẫu số Vden)' },
          { num: 4, name: 'Y2 (-)', type: 'io', wireTo: 'GND khi nhân thường' },
          { num: 5, name: 'VS-', type: 'vneg', wireTo: '-12.00V (BẢN DIP JN/JNZ!)' },
          { num: 6, name: 'Z (Sum)', type: 'io', wireTo: 'GND (hoặc cộng thêm áp Z vào W)' },
          { num: 7, name: 'W (Out)', type: 'io', wireTo: 'Ngõ ra (X1-X2)(Y1-Y2)/10V + Z' },
          { num: 8, name: 'VS+', type: 'vcc', wireTo: '+12.00V (OCP 100–150mA)' }
        ]
      },
      {
        id: 'DG412DJ', code: 'DG412DJ', title: 'DG412DJ — Công Tắc Analog CMOS 4 Kênh (NO) Có Dịch Mức', pkg: 'DIP-16',
        module: 'Board 2–3 (3 con) & Board 6 (2 con)', powerPins: 'V+ (+12V Pin 13) • V- (-12V Pin 4) • VL (+5V Pin 12) • GND (Pin 5)',
        role: 'Đóng ngắt tín hiệu ±12V (R_on ≤ 35Ω) bằng lệnh logic thẳng 0V/+5V mà không cần mạch dịch mức như CD4066.',
        principle: 'Logic Thường Mở (NO): IN = 0V → MỞ (ngắt); IN = +5V → ĐÓNG (dẫn S ↔ D). Dùng điều khiển 3 chế độ IC/OP/HOLD của bộ tích phân và làm Analog MUX 2-to-1 trên Board 6.',
        traps: [
          'Bắt buộc nối đủ CẢ 4 CHÂN NGUỒN: Pin 13 = +12V, Pin 4 = -12V, Pin 12 = +5V (VL), Pin 5 = GND.',
          'Tránh mua nhầm DG411DJ (ngược logic: 0V = Đóng, +5V = Mở). Có thể dùng DG413DJ (2 NO + 2 NC).',
          'Đặt công tắc SW_OP sát nút đất ảo IN- của TL074 để R_on không gây méo theo biên độ áp.'
        ],
        pins: [
          { num: 1, name: 'IN1 (0/5V)', type: 'ctrl', wireTo: 'Lệnh logic kênh 1 (0V=Ngắt, +5V=Dẫn)' },
          { num: 2, name: 'D1', type: 'io', wireTo: 'Cực D kênh 1 (Analog ±12V)' },
          { num: 3, name: 'S1', type: 'io', wireTo: 'Cực S kênh 1 (nối sát đất ảo IN- nếu làm SW_OP)' },
          { num: 4, name: 'V-', type: 'vneg', wireTo: '-12.00V (Nguồn âm Analog)' },
          { num: 5, name: 'GND', type: 'gnd', wireTo: 'GND (0V — Mốc logic)' },
          { num: 6, name: 'S4', type: 'io', wireTo: 'Cực S kênh 4' },
          { num: 7, name: 'D4', type: 'io', wireTo: 'Cực D kênh 4' },
          { num: 8, name: 'IN4 (0/5V)', type: 'ctrl', wireTo: 'Lệnh logic kênh 4 (0V/+5V)' },
          { num: 9, name: 'IN3 (0/5V)', type: 'ctrl', wireTo: 'Lệnh logic kênh 3 (0V/+5V)' },
          { num: 10, name: 'D3', type: 'io', wireTo: 'Cực D kênh 3' },
          { num: 11, name: 'S3', type: 'io', wireTo: 'Cực S kênh 3' },
          { num: 12, name: 'VL (+5V)', type: 'trap', wireTo: '+5.00V (CH3 UDP3305S — Bắt buộc cấp để đọc lệnh 0/5V!)' },
          { num: 13, name: 'V+ (+12V)', type: 'vcc', wireTo: '+12.00V (Nguồn dương Analog)' },
          { num: 14, name: 'S2', type: 'io', wireTo: 'Cực S kênh 2' },
          { num: 15, name: 'D2', type: 'io', wireTo: 'Cực D kênh 2' },
          { num: 16, name: 'IN2 (0/5V)', type: 'ctrl', wireTo: 'Lệnh logic kênh 2 (0V/+5V)' }
        ]
      },
      {
        id: 'LM311', code: 'LM311', title: 'LM311 — Bộ So Sánh Điện Áp Tốc Độ Cao', pkg: 'DIP-8',
        module: 'Board 6 (4–5 con)', powerPins: '+12V (Pin 8) • -12V (Pin 4) • EMIT (Pin 1=GND)',
        role: 'Đọc tín hiệu analog ±10V và xuất chuẩn logic sạch 0V / +5V (~115–200 ns) để lái thẳng DG412DJ cho hệ lai, va chạm, ma sát khô.',
        principle: 'Tầng ra Open Collector (Pin 7) + Open Emitter (Pin 1) tách rời nguồn analog. Khi V+ > V-, Pin 7 được trở pull-up 4.7kΩ kéo lên +5V; khi V+ < V-, Pin 7 kéo xuống Pin 1 (GND).',
        traps: [
          'KHÔNG BAO GIỜ quên nối Pin 1 (Emitter) xuống GND và kéo Pin 7 (OUT) lên +5V qua trở 4.7kΩ (nếu quên mạch sẽ không có ngõ ra!).',
          'Mắc thêm trở hồi tiếp dương 1MΩ từ Pin 7 về IN+ (Pin 2) kèm trở 10kΩ đầu vào để tạo Hysteresis chống rung lạch cạch tại 0V.'
        ],
        pins: [
          { num: 1, name: 'EMIT', type: 'trap', wireTo: 'GND (0V — BẮT BUỘC nối để xuất mức 0V!)' },
          { num: 2, name: 'IN+ (Ana)', type: 'io', wireTo: 'Tín hiệu analog cần so (kèm 1MΩ từ Pin 7 tạo Hysteresis)' },
          { num: 3, name: 'IN- (Ana)', type: 'io', wireTo: 'Ngưỡng so sánh Vref (thường nối GND 0V)' },
          { num: 4, name: 'VCC-', type: 'vneg', wireTo: '-12.00V' },
          { num: 5, name: 'BAL', type: 'nc', wireTo: 'Để trống (hoặc nối chung Pin 6 theo datasheet nếu chỉnh offset)' },
          { num: 6, name: 'BAL/STRB', type: 'nc', wireTo: 'Để trống' },
          { num: 7, name: 'OUT (OC)', type: 'trap', wireTo: 'Kéo trở 4.7kΩ lên +5V → xuất CTRL (0/5V) lái DG412DJ' },
          { num: 8, name: 'VCC+', type: 'vcc', wireTo: '+12.00V' }
        ]
      },
      {
        id: 'TL431', code: 'TL431', title: 'TL431 — IC Ổn Áp Tham Chiếu ±10.000V (±1 MU)', pkg: 'TO-92',
        module: 'Board 1 (2 con)', powerPins: 'Cấp từ ±12V qua trở hạn dòng 1kΩ',
        role: 'Tạo hai đường áp chuẩn cứng +10.000V và -10.000V (±1 MU) dùng cho điều kiện đầu x(0), gia tốc -g bóng nảy và lực ma sát ±Fc.',
        principle: 'V_KA ≈ 2.495V × (1 + R1/R2). Căn chính xác bằng trimpot 3296W 10kΩ và đo bằng DMM 25,000 counts của ZOYI ZT-703S.',
        traps: [
          'Cần dòng qua Cathode I_K ≥ 1 mA (chọn trở hạn dòng 1kΩ từ ±12V xuống 10V cho dòng ~2 mA).',
          'Kiểm tra lại thứ tự chân TO-92 theo đúng lô/hãng sản xuất bằng đồng hồ đo trước khi cấp nguồn!'
        ],
        pins: [
          { num: 1, name: 'REF', type: 'ctrl', wireTo: 'Điểm giữa cầu phân áp R1/R2 (trimpot 3296W để chốt 2.495V)' },
          { num: 2, name: 'A (Anode)', type: 'gnd', wireTo: 'Mốc +10V: nối GND | Mốc -10V: nối -12V qua trở 1kΩ' },
          { num: 3, name: 'K (Cathode)', type: 'vcc', wireTo: 'Mốc +10V: nối +12V qua 1kΩ (lấy +10V) | Mốc -10V: nối GND' }
        ]
      },
      {
        id: 'NE555', code: 'NE555', title: 'NE555 — IC Tạo Xung Lặp Rep-Op Dự Phòng (+5V)', pkg: 'DIP-8',
        module: 'Board 1 (0–1 con tùy chọn)', powerPins: '+5V (Pin 8) • GND (Pin 1)',
        role: 'Tạo xung lặp 0V/+5V điều khiển chế độ IC/OP của DG412DJ trong trường hợp cả 2 kênh máy phát hàm FY6900 đều đang bận phát ngoại lực.',
        principle: 'Mắc chế độ Astable với t_HIGH = 0.693(RA+RB)C, t_LOW = 0.693·RB·C; xuất xung tại Pin 3.',
        traps: ['Chỉ cấp nguồn +5V (CH3); luôn gắn tụ 10nF từ Pin 5 (CTRL) xuống GND để chống trôi ngưỡng.'],
        pins: [
          { num: 1, name: 'GND', type: 'gnd', wireTo: 'GND (0V)' },
          { num: 2, name: 'TRIG', type: 'io', wireTo: 'Nối chung Pin 6 (THRESH) vào tụ C định thời' },
          { num: 3, name: 'OUT', type: 'io', wireTo: 'Xung Rep-Op 0/5V lái DG412DJ' },
          { num: 4, name: 'RESET', type: 'ctrl', wireTo: '+5.00V' },
          { num: 5, name: 'CTRL', type: 'ctrl', wireTo: 'Tụ 10nF xuống GND' },
          { num: 6, name: 'THRESH', type: 'io', wireTo: 'Nối chung Pin 2' },
          { num: 7, name: 'DISCH', type: 'io', wireTo: 'Giữa trở RA và RB' },
          { num: 8, name: 'VCC', type: 'vcc', wireTo: '+5.00V (CH3 UDP3305S)' }
        ]
      },
      {
        id: 'MCP602', code: 'MCP602', title: 'MCP602 — Dual CMOS Rail-to-Rail Op-Amp (CHỈ 5V!)', pkg: 'DIP-8',
        module: 'Board 8 (Tùy chọn phụ trợ 5V)', powerPins: '+5.00V (Pin 8) • GND (Pin 4)',
        role: 'Op-Amp CMOS dòng rò 1 pA, ngõ ra Rail-to-Rail dành riêng cho Board 8 (lọc đầu ra loa/LED, mạch mini 5V) dùng đất ảo +2.5V.',
        principle: 'Vì chỉ dùng nguồn đơn +5V/GND, đặt chân IN+ vào mức đất ảo +2.5V (cầu chia áp + Buffer) để sóng xoay quanh +2.5V.',
        traps: ['CẢNH BÁO CHÁY CHIP: Điện áp tối đa tuyệt đối chỉ 6.0V — TUYỆT ĐỐI CẤM CẮM VÀO BUS ±12V!'],
        pins: [
          { num: 1, name: 'OUTA', type: 'io', wireTo: 'Ngõ ra cổng A (đất ảo +2.5V hoặc lọc đầu ra)' },
          { num: 2, name: 'INA-', type: 'io', wireTo: 'Hồi tiếp cổng A' },
          { num: 3, name: 'INA+', type: 'ctrl', wireTo: '+2.5V (Đất ảo từ cầu chia áp 10k/10k)' },
          { num: 4, name: 'VSS', type: 'gnd', wireTo: 'GND (0V)' },
          { num: 5, name: 'INB+', type: 'ctrl', wireTo: '+2.5V (Đất ảo)' },
          { num: 6, name: 'INB-', type: 'io', wireTo: 'Hồi tiếp cổng B' },
          { num: 7, name: 'OUTB', type: 'io', wireTo: 'Ngõ ra cổng B (đệm ra loa / LED)' },
          { num: 8, name: 'VDD', type: 'trap', wireTo: '+5.00V CH3 ONLY! (MAX 6.0V — CẤM ±12V!)' }
        ]
      },
      {
        id: 'CD4066', code: 'CD4066', title: 'CD4066 — Quad Bilateral CMOS Switch (CHỈ 5V!)', pkg: 'DIP-14',
        module: 'Board 8 (Tùy chọn 5V — Đã thay bằng DG412DJ ở hệ chính)', powerPins: '+5V (Pin 14) • GND (Pin 7)',
        role: '4 công tắc CMOS dùng kèm MCP602 ở nhánh phụ trợ 5V.',
        principle: 'Không có chân nguồn logic tách riêng; chân điều khiển CTRL phải văng đủ 0V ↔ +5V.',
        traps: ['CHỈ CHỊU TỐI ĐA 18V TỔNG VÀ R_on CAO (120–270Ω) — KHÔNG cắm lên bus ±12V (24V sẽ cháy chip!).'],
        pins: [
          { num: 1, name: '1I/O', type: 'io', wireTo: 'Công tắc 1 đầu A' },
          { num: 2, name: '1O/I', type: 'io', wireTo: 'Công tắc 1 đầu B' },
          { num: 3, name: '2O/I', type: 'io', wireTo: 'Công tắc 2 đầu B' },
          { num: 4, name: '2I/O', type: 'io', wireTo: 'Công tắc 2 đầu A' },
          { num: 5, name: 'CTRL2', type: 'ctrl', wireTo: 'Điều khiển công tắc 2 (0/5V)' },
          { num: 6, name: 'CTRL3', type: 'ctrl', wireTo: 'Điều khiển công tắc 3 (0/5V)' },
          { num: 7, name: 'VSS', type: 'gnd', wireTo: 'GND (0V)' },
          { num: 8, name: '3I/O', type: 'io', wireTo: 'Công tắc 3 đầu A' },
          { num: 9, name: '3O/I', type: 'io', wireTo: 'Công tắc 3 đầu B' },
          { num: 10, name: '4O/I', type: 'io', wireTo: 'Công tắc 4 đầu B' },
          { num: 11, name: '4I/O', type: 'io', wireTo: 'Công tắc 4 đầu A' },
          { num: 12, name: 'CTRL4', type: 'ctrl', wireTo: 'Điều khiển công tắc 4 (0/5V)' },
          { num: 13, name: 'CTRL1', type: 'ctrl', wireTo: 'Điều khiển công tắc 1 (0/5V)' },
          { num: 14, name: 'VDD', type: 'trap', wireTo: '+5.00V ONLY! (MAX 18V tổng — CẤM ±12V)' }
        ]
      }
    ],
    controls: {
      kind: 'analog',
      integratorModes: [
        {
          mode: 'IC',
          label: 'IC (Initial Condition / Reset)',
          swOp: '0V (MỞ — ngắt ngõ vào)',
          swIc1: '+5V (ĐÓNG — qua Rfb 10kΩ)',
          swIc2: '+5V (ĐÓNG — nạp -V_IC qua 10kΩ)',
          behavior: 'Ngắt luồng tính toán vào tích phân; tụ C = 100nF nạp nhanh tới đúng điện áp điều kiện đầu Vout = +V_IC sau khoảng ~5 ms (5τ).',
          tip: 'Trong chế độ Rep-Op bằng FY6900 CH1 (20Hz, Duty 10%, 5Vpp, Offset +2.5V), pha +5V kích IC nạp lại điều kiện đầu mỗi 50ms.'
        },
        {
          mode: 'OP',
          label: 'OP (Operate / Giải toán)',
          swOp: '+5V (ĐÓNG — dẫn qua sát IN-)',
          swIc1: '0V (MỞ)',
          swIc2: '0V (MỞ)',
          behavior: 'Các bộ tích phân thực hiện Vout(t) = -(1/RC) ∫ Vin(t) dt + V(0) ở dải tần tối ưu 100 Hz – 1 kHz.',
          tip: 'Nhờ đặt SW_OP nằm sát nút đất ảo IN- (0V), R_on của DG412DJ (~25Ω) gần như không biến thiên theo tín hiệu.'
        },
        {
          mode: 'HOLD',
          label: 'HOLD (Đóng băng đọc DMM)',
          swOp: '0V (MỞ)',
          swIc1: '0V (MỞ)',
          swIc2: '0V (MỞ)',
          behavior: 'Cả 3 công tắc đều ngắt (dòng rò < 0.25 nA). Điện tích giữ cứng trên tụ Film 100nF để đọc điện áp nghiệm tĩnh chính xác tới mV bằng DMM.',
          tip: 'Chuyển cả SW_OP và SW_IC về 0V cùng lúc rồi đo các nút trạng thái bằng DMM 25,000 counts của ZOYI ZT-703S.'
        }
      ],
      equipmentPresets: [
        {
          device: 'UNI-T UDP3305S (Nguồn tuyến tính 4 kênh)',
          preset: 'CH1 = 12.00V, CH2 = 12.00V (Series: CH1(-) nối CH2(+) = GND 0V) • CH3 = +5.00V (CH3(-) → GND)',
          detail: 'Luôn cài OCP = 100–150 mA trên CH1 & CH2 trước khi bấm Output để bảo vệ AD633JN. Nhiễu < 350 µVrms.'
        },
        {
          device: 'FY6900 20MHz (Máy phát hàm DDS 2 kênh)',
          preset: 'CH1 (Rep-Op): Square 20Hz, Duty 10%, 5.00 Vpp, Offset +2.50V (xuất chuẩn 0V/+5V) • CH2: Ngoại lực F(t) hoặc DC 1mV',
          detail: 'Khi chạy Quick-Start Bước 1: CH1 Square 300 Hz, 2.00 Vpp (±1V), Offset 0V. Bước 2 RLC: Square 15 Hz, 2.00 Vpp (±1V).'
        },
        {
          device: 'ZOYI ZT-703S (Oscilloscope 50MHz + DMM)',
          preset: 'Y-T Mode: CH1=+x, CH2=+v • X-Y Mode + Afterglow (500ms / 1s / 10s / Unlimited)',
          detail: 'Chạy pin cách ly chống vòng lặp mass. DMM 25,000 counts dùng căn TL431 ±10.000V và ghép cặp tụ Film 100nF lệch < 1%. Trigger cạnh lên/xuống CH1 hoặc CH2.'
        }
      ],
      physicalControls: [
        { name: 'Ngân hàng 8–10 Biến trở xoay 10kΩ (Board 5)', role: 'Vặn tham số vật lý (α, β, ζ, ω₀, σ, ρ, λ) theo thời gian thực', detail: '4 biến trở chính đi qua 4 tầng Voltage Follower TL074 để triệt tiêu hoàn toàn hiệu ứng sụt áp khi cắm tải 10kΩ.' },
        { name: 'Trimpot 3296W 10kΩ nhiều vòng (Board 1 & 7)', role: 'Căn mốc chuẩn ±10.000V (TL431) & bù Offset', detail: 'Chỉnh tinh từng mili-volt bằng DMM của ZT-703S để đạt sai số ±5mV.' },
        { name: '4 Nút nhấn cơ xả tụ tay', role: 'Reset nhanh điều kiện đầu hoặc thoát bế tắc vùng hỗn loạn', detail: 'Đấu song song nhánh xả/nạp tụ khi chạy bằng tay không dùng xung Rep-Op từ FY6900.' },
        { name: 'Công tắc chọn tụ Time-Scaling (10nF / 100nF / 1µF)', role: 'Co giãn trục thời gian giải ODE (β_t)', detail: '100nF: τ = 1 ms (f₀ ≈ 159 Hz chuẩn Oscilloscope). 10nF: nhanh ×10 (τ = 0.1 ms). 1µF: chậm ÷10 (τ = 10 ms) để nhìn LED 2 màu / đồng hồ kim.' }
      ]
    },
    theorySections: [
      {
        id: 'at1',
        chapter: 'Phần 1',
        title: 'Nền tảng vật lý, Op-Amp, Hai Quy Tắc Vàng & 8 Công thức mạch',
        summary: '4 định luật vật lý, cấu tạo 3 tầng Op-Amp, hồi tiếp âm vs dương, lý do dùng cấu hình đảo và 5 thông số phi lý tưởng.',
        formulas: [
          { label: 'Phương trình tụ điện (Phần tử nhớ & Tích phân)', expr: 'i_C(t) = C · dv_C/dt  ⟺  v_C(t) = (1/C) ∫ i_C(τ) dτ + v_C(0)' },
          { label: 'Hai Quy Tắc Vàng Op-Amp (khi có hồi tiếp âm về IN-)', expr: '(1) I+ = I- = 0    (2) V- = V+  (Khi IN+ = GND → nút IN- là Đất ảo 0V)' },
          { label: 'Tích phân đảo & Cộng đảo', expr: 'INT: V_out = -(1/RC) ∫ V_in dt + V(0)    |    SUM: V_out = -R_f (V1/R1 + V2/R2 + V3/R3)' },
          { label: 'AD633JN (Nhân / Chia / Khai căn)', expr: 'W = (X1-X2)(Y1-Y2)/10V + Z   |   Chia: -10V·(V_tử/V_mẫu)   |   Căn: -√(10V·|V_in|)' }
        ],
        tables: [
          {
            caption: '5 thông số phi lý tưởng quyết định độ chính xác trên Breadboard',
            headers: ['Thông số', 'Giá trị thực tế', 'Ảnh hưởng & Giải pháp'],
            rows: [
              ['Điện áp lệch V_OS', 'TL074 ~3–6 mV', 'Ở bộ tích phân chạy hở, V_OS bị tích phân gây trôi áp trần → cần hồi tiếp âm vòng kín hoặc chế độ Rep-Op.'],
              ['Dòng phân cực I_B', 'TL074 ~65 pA; MCP602 ~1 pA', 'Siêu nhỏ nên không làm rò tụ tích phân (cấm dùng OP07/LM358 làm bộ tích phân!).'],
              ['Slew Rate & GBWP', 'TL074: 13 V/µs; AD633: 20 V/µs', 'Đảm bảo xung reset và quỹ đạo pha không méo ở dải trăm Hz – vài kHz.'],
              ['Giới hạn & Phase Inversion', 'Giữ sạch trong ±10V', 'TL074 không Rail-to-Rail; tránh để ngõ vào tụt sát -12V gây lật cực tính lên +12V.'],
              ['Ký sinh Breadboard', 'C ~ 2–5 pF/hàng lỗ', 'Dừng ở tối đa bậc 6 và chạy dải 100 Hz – 1 kHz (τ = 1ms) để tránh rò DC và ký sinh.']
            ]
          }
        ],
        blocks: [
          {
            heading: 'Tại sao khối Cộng & Tích phân đưa tín hiệu vào chân - (cấu hình Đảo)?',
            bullets: [
              'Giữ Đất ảo 0V chống nhiễu chéo: Đưa nhiều nhánh vào IN+ sẽ làm áp nút đó trôi theo tổng hợp tải, rút 1 nhánh là sai toàn bộ nhánh kia.',
              'Tạo được tích phân thuần: Nếu cấp V_in vào IN+ và hồi tiếp tụ C về IN-, ngõ ra bị dính thêm thành phần +V_in(t) thừa (thành bộ PI).',
              'Độ lợi có thể nhỏ hơn 1: Mạch không đảo luôn có độ lợi ≥ 1, còn mạch đảo chỉnh được mọi tỉ số R_f/R_in.'
            ]
          },
          {
            heading: '4 tình huống chân IN+ KHÔNG nối xuống GND',
            bullets: [
              '1. Chạy nguồn đơn +5V (Board 8 MCP602): Nối IN+ vào đất ảo +2.5V.',
              '2. Dịch mức tĩnh DC (Level Shifting): Đặt V_ref vào IN+ để dời trục đồ thị.',
              '3. Mạch Trừ vi sai 1 Op-Amp: Đưa V2 qua cầu chia áp vào IN+ để tính (R2/R1)(V2 - V1).',
              '4. Bù dòng I_B (với Op-Amp BJT như OP07): Qua trở bù R_c = R_in || R_f (TL074/MCP602 nối thẳng GND).'
            ]
          }
        ]
      },
      {
        id: 'at2',
        chapter: 'Phần 2',
        title: 'Phương pháp hồi tiếp Kelvin, Amplitude Scaling & Time Scaling',
        summary: '4 bước chuyển phương trình vi phân sang sơ đồ khối analog mà tuyệt đối không dùng mạch vi phân.',
        formulas: [
          { label: 'Machine Unit (1 MU) & Amplitude Scaling', expr: '1 MU = 10.00V  (trên nguồn ±12V)   ⟹   X_m = (x / X_max) · 10V ∈ [-10V, +10V]' },
          { label: 'Time Scaling (Co giãn thời gian)', expr: 't_m = β_t · t_thực   ⟹   d/dt_thực = β_t · d/dt_m   |   d²/dt_thực² = β_t² · d²/dt_m²' }
        ],
        blocks: [
          {
            heading: '4 bước Phương pháp hồi tiếp Kelvin (Tuyệt đối không dùng vi phân)',
            bullets: [
              'Bước 1: Cô lập đạo hàm bậc cao nhất sang hẳn một mình ở vế trái phương trình.',
              'Bước 2: Mắc nối tiếp các khối Tích phân (INT) đi lùi từng bậc về hàm gốc (nhớ mỗi khối INT tự động lật dấu!).',
              'Bước 3: Chỉnh dấu và nhân hệ số cho các nhánh vế phải bằng khối Đảo dấu (INV) và Biến trở (POT).',
              'Bước 4: Chụm toàn bộ các nhánh vế phải vào khối Cộng đảo (SUM) để tổng hợp lại đúng nút đạo hàm bậc cao nhất ban đầu.'
            ]
          }
        ]
      },
      {
        id: 'at3',
        chapter: 'Phần 3',
        title: 'Đánh giá Op-Amp & So sánh công tắc DG412DJ vs. CD4066',
        summary: 'Lý do chọn TL074 + 5× DG412DJ làm xương sống ±12V và tách riêng MCP602 + CD4066 sang Board 8 (+5V).',
        tables: [
          {
            caption: 'So sánh công tắc Analog: CD4066 vs. DG412DJ',
            headers: ['Thông số', 'CD4066 (DIP-14 — sẵn 5 con)', 'DG412DJ (DIP-16 — khuyên dùng 5 con)'],
            rows: [
              ['Nguồn đôi tối đa', '±7.5V (tổng max 18V, xung đột AD633JN)', '±20V (tổng max 40V, chạy ±12V thoải mái)'],
              ['Tín hiệu điều khiển', 'Phải văng từ -V đến +V (cần dịch mức)', 'Chuẩn 0V/+5V nhờ chân nguồn logic VL độc lập'],
              ['Điện trở dẫn R_DS(on)', '~120–270Ω, biến thiên theo áp', '≤ 35Ω (điển hình 25Ω), xả tụ cực nhanh'],
              ['Bơm điện tích Q_inj', 'Cao (vài chục pC)', 'Rất thấp (~5 pC), dòng rò ngắt ≤ 0.25 nA']
            ]
          }
        ]
      },
      {
        id: 'at4',
        chapter: 'Phần 4',
        title: 'Kiến trúc tổng thể 7–8 Breadboard Patchbay & Hệ nguồn hình sao',
        summary: 'Sơ đồ RTL 8 Board độc lập, quy hoạch IC trên từng Board và kỷ luật chống nhiễu.',
        interactiveDiagrams: ['analog_patchbay'],
        schematics: [
          {
            title: 'Sơ đồ tổng thể dạng Patchbay (Top-Level RTL)',
            code: `======================================================================
 [UNI-T UDP3305S: LINEAR POWER SUPPLY]   +   [FY6900 20MHz: CH1 & CH2]
  CH1 (+12V) & CH2 (-12V) -> STAR POWER BUS (+12V, GND, -12V)
  CH3 (+5V, CH3- to GND)  -> LOGIC BUS (+5V)
======================================================================
 [BOARD 1: DISTRIBUTION, REFERENCE & OPTIONAL CLOCK]
  - Star Power Hub + Local Decoupling (22uF || 100nF)
  - 2x TL431 (+10.00V / -10.00V) ===> REF BUS (+1 MU, -1 MU)
  - 1x NE555 (optional standalone Rep-Op clock if FY6900 CH1 is busy)
======================================================================
      |               |               |               |            |
      v               v               v               v            v
+------------+  +------------+  +------------+  +-----------+ +----------+
| BOARD 2&3  |  |  BOARD 4   |  |  BOARD 5   |  |  BOARD 6  | | BOARD 7  |
| INTEGRATOR |  | SUM & INV  |  | COEFF POTS |  | COMP/NL   | | MULTIPLR |
| (4-6 ch)   |  | (4S, 4I)   |  | (8-10 pot) |  | (4-5 ch)  | | (2 ch)   |
| TL074  x2  |  | TL074  x2  |  | POT 10k x10|  | LM311  x4 | | AD633 x2 |
| DG412  x3  |  |            |  | TL074  x1  |  | DG412  x2 | | TL074 x1 |
+-----+------+  +-----+------+  +-----+------+  +-----+-----+ +----+-----+
      |               |               |               |            |
======+===============+===============+===============+============+==
              PATCHBAY (Soft jumper wires for each ODE problem)
======================+=======================+=======================
                      v                       v
         [ZOYI ZT-703S: CH1, CH2, X-Y MODE + AFTERGLOW, DMM]`
          }
        ]
      },
      {
        id: 'at5',
        chapter: 'Phần 5',
        title: 'Sơ đồ nội bộ 4 Module cốt lõi (INT, SUM/INV/POT, LM311+MUX, AD633)',
        summary: 'Sơ đồ đấu nối chi tiết từng chân giữa TL074, DG412DJ, LM311, 2N3904, TL431 và vòng Chia/Căn AD633JN.',
        interactiveDiagrams: ['analog_modules'],
        schematics: [
          {
            title: 'Bộ Tích Phân 3 Chế Độ (IC / OP / HOLD) + Chân DG412DJ',
            code: `               [ C = 100nF (Film) ]               DG412DJ (DIP-16)
             +----------||----------+               +-----U-----+
             |                      |     (0/5V)IN1 |1        16| IN2(0/5V)
             +--[SW_IC1]-[Rfb 10k]--+     (Ana)  D1 |2        15| D2  (Ana)
             |                      |     (Ana)  S1 |3        14| S2  (Ana)
 Vin(x1)-[10k]+-+                   |     (-12V) V- |4        13| V+ (+12V)
 Vin(x10)-[1k]+ |                   |     (0V)  GND |5        12| VL  (+5V)
                v                   |     (Ana)  S4 |6        11| S3  (Ana)
             [SW_OP]                |     (Ana)  D4 |7        10| D3  (Ana)
                |      |\\           |     (0/5V)IN4 |8         9| IN3(0/5V)
                +----->|-\\          |               +-----------+
(-V_IC)-[10k]-[SW_IC2]>|  \\---------+--> Vout    Logic DG412DJ (NO):
                       |  / (1/4 TL074)          IN = 0V  -> OPEN (Ngat)
                 GND ->|+/                       IN = +5V -> CLOSED (Dan)`
          },
          {
            title: 'Khối So Sánh Hysteresis (LM311 + DG412DJ) & Chia/Căn AD633JN',
            code: `  [LM311 + 2N3904 + DG412DJ 2-to-1 MUX]
  +5V --[4.7k]--+----> CTRL (SW_A)       Input A (+10V) --[SW_A]--+--> Vout
                |--[2N3904 inv]--> ~CTRL (SW_B)  Input B (-10V) --[SW_B]--+
  Vsig --> IN+ (Pin 2) LM311 (Pin 1=GND, Pin 7=OUT, 1MΩ tu Pin 7 -> Pin 2)

  [AD633JN Divider Mode: Wout = -10V * (Vnum / Vden)]
  Vnum --[10k]--+--->|-\  TL074
                |    |  \--+----> Wout
  [10k]---------+    |  /  |
  |     GND -------->|+/   |
  +---[W] AD633 [X1]<------+   (Vden -> [Y1]; X2, Y2, Z -> GND)`
          }
        ]
      },
      {
        id: 'at6',
        chapter: 'Phần 6',
        title: 'Thư viện phương trình mục tiêu: Từ Cấp 1 đến Cấp 7 (Hénon–Heiles)',
        summary: 'Đầy đủ 7 cấp độ bài toán vật lý, sinh học, va chạm lai, hỗn loạn Chua, Lorenz cánh bướm và thiên văn Hénon–Heiles.',
        formulas: [
          { label: 'Cấp 1 & 2 (Làm nguội Newton & RLC / Lò xo)', expr: 'y_dot = -αy + βu(t)    |    x_ddot = -2ζω₀ x_dot - ω₀² x + γu(t)  (ζ=0, 0<ζ<1, ζ=1, ζ>1)' },
          { label: 'Cấp 4 (Ma sát khô Coulomb & Bóng nảy 2D)', expr: 'm·x_ddot + Fc·sgn(x_dot) + kx = 0   |   Bay: y_ddot = -g - γy_dot;  Chạm sàn y=0: v⁺ = -e·v⁻' },
          { label: 'Cấp 5 & 6A (Chua Double Scroll & Lorenz Attractor)', expr: 'Chua: x_dot = α[y - x - h(x)]   |   Lorenz: x_dot=σ(y-x),  y_dot=ρx-y-xz,  z_dot=xy-βz' },
          { label: 'Cấp 7 (Hệ thiên văn Hénon–Heiles — đúng 2× AD633JN + 4 INT)', expr: 'x_ddot = -x - 2λ·x·y   |   y_ddot = -y - λ·(x² - y²)  =  -y - λ·(y - x)[-(x + y)]' }
        ],
        schematics: [
          {
            title: 'Mẹo đấu 2× AD633JN cho Hệ Thiên Văn Hénon–Heiles',
            code: `  (+x) --+------------------> [X1]  +----------+
  (+y) --+-+----------------> [Y1]  | AD633 #1 |--> (x*y / 10)   -->[POT]-> SUM_X
         | |                        +----------+
         | +----------------> [X1]  +----------+
         +------------------> [X2]  | AD633 #2 |--> ((x^2-y^2)/10)->[POT]-> SUM_Y
         +->[SUM: -(x+y)]---> [Y1]  +----------+`
          }
        ]
      },
      {
        id: 'at7',
        chapter: 'Phần 7',
        title: 'Quick-Start trên 1 con TL074: Hướng dẫn cắm từng chân Pin 1–14',
        summary: 'Bảng nối chân chính xác 100% để test tích phân đơn và giải ngay hệ dao động RLC bậc 2 (f₀ ≈ 159 Hz) trên đúng 1 chip TL074.',
        tables: [
          {
            caption: 'Bảng nối chân trọn 4 cổng TL074 giải RLC / Lò xo bậc 2 (f₀ ≈ 159 Hz)',
            headers: ['Cổng TL074', 'Vai trò toán học', 'Chi tiết nối chân (Pin 1–14)'],
            rows: [
              ['Chung 4 cổng', 'Nguồn & Mốc đất 0V', 'Pin 4 → +12V, Pin 11 → -12V (2 tụ 100nF sát chip). Nối Pin 3, 5, 10, 12 xuống GND.'],
              ['Cổng 1 (1,2,3)', 'Tích phân 1 (ẍ → -ẋ)', 'Tụ Film 100nF giữa Pin 2 và Pin 1. Trở 10kΩ từ Pin 14 vào Pin 2. ⟹ Pin 1 = -v.'],
              ['Cổng 2 (5,6,7)', 'Tích phân 2 (-ẋ → +x)', 'Tụ Film 100nF giữa Pin 6 và Pin 7. Trở 10kΩ từ Pin 1 vào Pin 6. ⟹ Pin 7 = +x (CH1).'],
              ['Cổng 3 (8,9,10)', 'Đảo dấu (-ẋ → +ẋ)', 'Trở 10kΩ từ Pin 1 vào Pin 9; trở hồi tiếp 10kΩ giữa Pin 9 và Pin 8. ⟹ Pin 8 = +v (CH2).'],
              ['Cổng 4 (12,13,14)', 'Cộng đảo tổng hợp +ẍ', 'Trở hồi tiếp 10kΩ giữa Pin 13–14. 3 nhánh vào Pin 13 (mỗi nhánh qua 10kΩ): (1) Pot β từ Pin 7; (2) Pot α từ Pin 8; (3) Sóng vuông 15Hz (±1V) FY6900.']
            ]
          }
        ]
      }
    ]
  }
];
