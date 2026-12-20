// =========================================================================
// MODULE: MINI-PROTEUS IC PROPERTIES, DATASHEET & PINOUT MODAL
// Double-click any IC/component on the Mini-Proteus canvas to inspect its
// pinout, physical package, operating principle, truth table / formula,
// live pin voltages/logic states, and warehouse inventory availability.
// =========================================================================

const PH_PROTEUS_IC_DOCS = {
  // ---------- POWER RAILS, PULL RESISTORS, SOURCES & PROBES ----------
  VCC_5V: {
    pkg: 'Nguồn chuẩn TTL', vcc: '+5.00V cố định (Logic 1)',
    role: 'Đường nguồn dương +5V chuẩn cho toàn bộ họ IC số 74LS / CMOS và mạch logic.',
    how: 'Cung cấp nguồn áp lý tưởng +5.00V trở kháng thấp (driver mạnh). Khi nối trực tiếp với GND hoặc nguồn có mức áp lệch >0.5V sẽ kích hoạt cảnh báo ngắn mạch.',
    truth: 'Vout = +5.00V  |  Logic = HIGH (1)  |  Trở kháng: Mạnh (Strong)',
    tips: 'Dùng để kéo cố định các chân điều khiển tích cực thấp không dùng (~CLR, ~PRE, ~LD, ~OE) hoặc chân tích cực cao (CE2, G1). Trên mạch thật luôn gắn thêm tụ lọc 100nF sát chân Vcc–GND mỗi IC.',
    pins: { OUT: 'Ngõ ra nguồn +5.00V (Logic 1).' }
  },
  GND: {
    pkg: 'Mass chuẩn 0V', vcc: '0.00V cố định (Logic 0)',
    role: 'Điểm tham chiếu 0V chung (Ground) cho cả mạch số Digital và mạch tương tự Analog.',
    how: 'Kéo điện áp nút mạch về đúng 0.00V (trở kháng thấp). Mọi mức điện áp khác (+5V, ±12V, tín hiệu vào/ra) đều được đo so với GND này.',
    truth: 'Vout = 0.00V  |  Logic = LOW (0)  |  Trở kháng: Mạnh (Strong)',
    tips: 'Dùng để nối các chân bật tích cực thấp (~OE, ~CE1, ~G2A/B, ~EN) hoặc làm đầu vào tham chiếu 0V cho Op-Amp / Comparator.',
    pins: { OUT: 'Điểm Mass tham chiếu 0.00V (Logic 0).' }
  },
  VCC_12V: {
    pkg: 'Nguồn Analog Dương', vcc: '+12.0V cố định',
    role: 'Đường nguồn dương +12V cho Op-Amp nguồn đôi (TL074, LM741), bộ nhân AD633JN, và đầu vào Vin của ổn áp LM7805/LM317.',
    how: 'Xuất áp mạnh +12.0V. Tuyệt đối không cấp vào IC 5V/3.3V như MCP602 hay CD4066 (bộ mô phỏng sẽ báo cảnh báo quá áp cháy chip).',
    truth: 'Vout = +12.00V  |  Dùng cho: TL074, LM741, AD633JN, DG412DJ, LM7805, LM317',
    tips: 'Nối vào Vin của LM7805 để hạ xuống +5V sạch, hoặc cấp vào Vref của DAC0808 để xuất thang điện áp 0–12V.',
    pins: { OUT: 'Ngõ ra nguồn dương +12.0V.' }
  },
  VEE_N12V: {
    pkg: 'Nguồn Analog Âm', vcc: '-12.0V cố định',
    role: 'Đường nguồn âm -12V dùng trong mạch tương tự nguồn đôi ±12V (Op-Amp, bộ nhân, bộ lọc, mạch tích phân).',
    how: 'Xuất áp mạnh -12.0V, cho phép tín hiệu xoay chiều dao động đối xứng quanh 0V (từ -11.8V đến +11.8V).',
    truth: 'Vout = -12.00V  |  Nguồn đôi chuẩn Lab: ±12V',
    tips: 'Không nối trực tiếp -12V vào ngõ vào IC TTL 5V hoặc GND vì sẽ gây ngắn mạch nặng.',
    pins: { OUT: 'Ngõ ra nguồn âm -12.0V.' }
  },
  PULL_UP: {
    pkg: 'Điện trở kéo lên (0.5–100kΩ)', vcc: 'Kéo yếu lên +5.00V',
    role: 'Điện trở kéo lên (Pull-up Resistor) dùng cho ngõ ra cực thu hở (LM311, LM393), bus chung và nút nhấn.',
    how: 'Hoạt động như nguồn yếu (weak driver) có điện trở R chỉnh được (0.5kΩ–100kΩ). Khi không có IC nào kéo xuống, nút mạch lên +5V; khi IC mạnh kéo xuống 0V thì nút xuống 0V mà KHÔNG bị ngắn mạch. Nếu nối cùng R_PD sẽ tạo cầu phân áp thực sự: V = 5V × R_PD / (R_PU + R_PD).',
    truth: 'Không tải: +5.0V (HIGH)  |  Có driver mạnh 0V: 0.0V (an toàn)  |  Chia áp với R_PD: 5 × Rpd / (Rpu + Rpd)',
    tips: 'Bắt buộc gắn vào chân OUT của LM311 / LM393 (Open-Collector). Giá trị phổ biến nhất ngoài thực tế là 4.7kΩ hoặc 10kΩ.',
    pins: { OUT: 'Đầu điện trở kéo yếu lên +5V (đổi giá trị R ở thanh Inspector).' }
  },
  PULL_DOWN: {
    pkg: 'Điện trở kéo xuống (0.5–100kΩ)', vcc: 'Kéo yếu xuống 0.00V',
    role: 'Điện trở kéo xuống (Pull-down Resistor) giữ mức Logic 0 xác định khi ngõ vào bị thả nổi (Hi-Z).',
    how: 'Kéo yếu nút mạch về 0V với điện trở R tùy chỉnh (0.5kΩ–100kΩ). Nhường quyền điều khiển hoàn toàn cho bất kỳ nguồn/ngõ ra mạnh nào mà không gây xung đột bus.',
    truth: 'Không tải: 0.0V (LOW)  |  Có driver mạnh 5V: +5.0V (an toàn)',
    tips: 'Rất hữu ích cho ngõ vào Reset/Enable CMOS (như CD4017, CD4511) để tránh nhiễu khi hở mạch.',
    pins: { OUT: 'Đầu điện trở kéo yếu về 0V (GND).' }
  },
  INPUT_BIT: {
    pkg: 'Công tắc 1-Bit', vcc: '0V (0) / +5V (1)',
    role: 'Công tắc bật/tắt logic 1 bit dùng cấp mức 0 hoặc 1 trực tiếp vào cổng logic và chân điều khiển.',
    how: 'Bấm trực tiếp vào ô số 0/1 trên khối để đảo trạng thái ngay lập tức.',
    truth: 'Trạng thái 0 → 0.0V (LOW)  |  Trạng thái 1 → +5.0V (HIGH)',
    tips: 'Dùng thay cho nút nhấn hoặc Jumper nối cố định mức logic trong quá trình test mạch.',
    pins: { OUT: 'Ngõ ra mức logic 0 hoặc 1.' }
  },
  INPUT_4BIT: {
    pkg: 'DIP Switch 4-Bit', vcc: '4 đường TTL (0x0–0xF)',
    role: 'Cụm 4 công tắc nhị phân xuất cùng lúc 4 bit dữ liệu D0..D3 (giá trị 0 đến 15 / 0x0–0xF).',
    how: 'Bấm -1 / +1 trực tiếp trên khối để tăng/giảm giá trị nhị phân 4 bit, D0 là bit trọng số thấp nhất (LSB), D3 là bit cao nhất (MSB).',
    truth: 'Giá trị = D3×8 + D2×4 + D1×2 + D0  (0..15)',
    tips: 'Cực kỳ tiện để test bộ cộng 74LS283, so sánh 74LS85, giải mã 74LS47/CD4511 hoặc DAC0808.',
    pins: { D0: 'Bit 0 (LSB, trọng số 1).', D1: 'Bit 1 (trọng số 2).', D2: 'Bit 2 (trọng số 4).', D3: 'Bit 3 (MSB, trọng số 8).' }
  },
  CLOCK_GEN: {
    pkg: 'Bộ tạo xung Clock', vcc: 'Xung vuông TTL 0↔5V',
    role: 'Tạo xung cạnh lên (Rising Edge 0→1→0) để kích các mạch tuần tự: Flip-Flop, bộ đếm, thanh ghi dịch.',
    how: 'Bấm ⚡ CLK↑ trên khối hoặc trên thanh công cụ để phát 1 xung duy nhất, hoặc bật ▶ Auto CLK để phát xung liên tục.',
    truth: 'Mỗi lần kích: 0 → 1 (cạnh lên kích IC) → 0',
    tips: 'Giúp bạn bước từng nhịp (single-step) để quan sát rõ từng trạng thái chuyển đổi của 74LS161, 74LS74, 74LS595, CD4017.',
    pins: { CLK: 'Ngõ ra xung nhịp đồng bộ (Clock Pulse).' }
  },
  LED_PROBE: {
    pkg: 'Đèn báo Logic LED', vcc: 'Ngưỡng TTL ≥ 2.4V sáng',
    role: 'Đầu dò hiển thị trạng thái logic 1 bit trực quan (Xanh = HIGH, Tối = LOW, Vàng = Hi-Z, Đỏ = Ngắn mạch).',
    how: 'Đo trạng thái của mạng dây nối vào chân IN mà không làm ảnh hưởng tải (trở kháng vào vô cùng lớn).',
    truth: 'HIGH (≥2.4V): Sáng xanh  |  LOW: Tắt  |  Z: Vàng (Thả nổi)  |  ERR: Đỏ (Chập)',
    tips: 'Trên mạch thật luôn nối tiếp điện trở hạn dòng 220Ω–1kΩ với LED để tránh cháy LED và quá dòng chân IC.',
    pins: { IN: 'Ngõ vào đo trạng thái logic.' }
  },
  HEX_DISPLAY: {
    pkg: 'Màn hình Hex 7 đoạn', vcc: '4-bit vào (0–9, A–F)',
    role: 'Hiển thị giá trị thập lục phân 0–F của 4 đường dữ liệu số D0..D3 (như module TIL311).',
    how: 'Tự giải mã 4 bit nhị phân D3..D0 thành ký tự 0–9, A–F; nếu có đường bị thả nổi (Hi-Z) sẽ báo "Z", nếu ngắn mạch sẽ báo "E".',
    truth: '0000→0 ... 1001→9, 1010→A ... 1111→F',
    tips: 'Nối vào ngõ ra bộ đếm, thanh ghi, bộ cộng hoặc ADC0804 để đọc nhanh kết quả 4 bit.',
    pins: { D0: 'Bit 0 (LSB).', D1: 'Bit 1.', D2: 'Bit 2.', D3: 'Bit 3 (MSB).' }
  },
  DC_SOURCE: {
    pkg: 'Nguồn DC biến đổi', vcc: '-12.0V đến +12.0V',
    role: 'Biến trở / Nguồn áp DC điều chỉnh mượt từ -12V đến +12V cho mạch Analog & Mixed-Signal.',
    how: 'Bấm -1V / +1V trực tiếp trên khối (giữ Shift để chỉnh bước 0.1V) hoặc kéo thanh trượt trong Inspector.',
    truth: 'Vout ∈ [-12.0V, +12.0V], bước 0.1V',
    tips: 'Rất tiện để quét điện áp vào test ngưỡng trễ Schmitt Trigger 74LS14, điểm lật LM311/LM393 hoặc giải ADC0804.',
    pins: { VOUT: 'Ngõ ra điện áp DC điều chỉnh được.' }
  },
  VOLTMETER: {
    pkg: 'Đồng hồ Vôn kế số (DMM)', vcc: 'Dải đo ±12.5V',
    role: 'Đo điện áp tức thời tại bất kỳ nút mạch nào với độ chính xác 0.01V.',
    how: 'Trở kháng vào lý tưởng (không hút dòng). Tự nhận biết trạng thái Hi-Z (hở mạch) và ERR (ngắn mạch).',
    truth: 'Hiển thị V (V) | Hi-Z | ERR!',
    tips: 'Cắm song song vào ngõ ra Op-Amp, LM7805/LM317, cầu phân áp R_PU/R_PD hoặc DAC0808 để kiểm tra chính xác điện áp.',
    pins: { VIN: 'Que đo dương (đo so với Mass 0V).' }
  },
  WAVE_GEN: {
    pkg: 'Máy phát sóng (Function Gen)', vcc: 'Sin / Tam giác / Vuông',
    role: 'Phát tín hiệu tuần hoàn dạng Sin, Tam giác hoặc Vuông với biên độ 1–10V và bước pha tùy chỉnh.',
    how: 'Mỗi xung CLK (hoặc Auto CLK) sẽ tiến pha thêm stepDeg độ và xuất điện áp tức thời tương ứng.',
    truth: 'Sin: A·sin(θ)  |  Tam giác: tuyến tính ±A  |  Vuông: ±A',
    tips: 'Nối vào 74LS14 để xem tạo sóng vuông chống nhiễu, hoặc nối vào TL074/LM358/LM324 + SCOPE_MINI để xem dạng sóng ngõ ra.',
    pins: { VOUT: 'Ngõ ra tín hiệu sóng tương tự.' }
  },
  SCOPE_MINI: {
    pkg: 'Dao động ký Mini (40 mẫu)', vcc: 'Dải hiển thị ±12V',
    role: 'Vẽ đồ thị biến thiên điện áp theo từng bước xung nhịp (tối đa 40 mẫu gần nhất).',
    how: 'Mỗi lần bấm Xung CLK↑ hoặc chạy Auto CLK, Scope ghi lại 1 điểm điện áp tại chân VIN và cuộn biểu đồ sóng theo thời gian.',
    truth: 'Trục ngang: 40 nhịp mẫu  |  Trục dọc: -12V đến +12V',
    tips: 'Bật ▶ Auto CLK để xem sóng chạy trực tiếp trên màn hình Scope (ví dụ thang bậc DAC0808 hoặc sóng vuông 74LS14).',
    pins: { VIN: 'Ngõ vào kênh đo tín hiệu sóng.' }
  },

  // ---------- DIGITAL TTL & CMOS ICs ----------
  '74LS00': {
    pkg: 'DIP-14', vcc: '+5V (Vcc=14, GND=7)',
    role: '4 cổng NAND 2 ngõ vào độc lập (Cổng vạn năng — có thể dựng mọi cổng logic khác).',
    how: 'Ngõ ra Y chỉ xuống mức 0 khi TẤT CẢ các ngõ vào cùng ở mức 1; chỉ cần 1 ngõ vào bằng 0 thì Y = 1.',
    truth: 'Y = ~(A · B)\n0,0→1 | 0,1→1 | 1,0→1 | 1,1→0',
    tips: 'Hai cổng NAND nối chéo nhau tạo thành mạch chốt SR Latch chống dội phím (Debounce) cực kỳ kinh điển.',
    pins: { '1A': 'Ngõ vào A cổng 1.', '1B': 'Ngõ vào B cổng 1.', '1Y': 'Ngõ ra ~(1A·1B).', '2A': 'Ngõ vào A cổng 2.', '2B': 'Ngõ vào B cổng 2.', '2Y': 'Ngõ ra ~(2A·2B).' }
  },
  '74LS02': {
    pkg: 'DIP-14', vcc: '+5V (Vcc=14, GND=7)',
    role: '4 cổng NOR 2 ngõ vào độc lập (Cổng vạn năng thứ hai bên cạnh NAND).',
    how: 'Ngõ ra Y chỉ lên mức 1 khi TẤT CẢ các ngõ vào đều bằng 0; chỉ cần 1 ngõ vào bằng 1 thì Y = 0.',
    truth: 'Y = ~(A + B)\n0,0→1 | 0,1→0 | 1,0→0 | 1,1→0',
    tips: 'Chú ý pinout thật của 74LS02 ngược với 74LS00/08/32: chân 1 là ngõ RA (1Y), còn chân 2, 3 mới là ngõ VÀO (1A, 1B)!',
    pins: { '1A': 'Ngõ vào A cổng 1 (chân 2).', '1B': 'Ngõ vào B cổng 1 (chân 3).', '1Y': 'Ngõ ra ~(1A+1B) (chân 1).', '2A': 'Ngõ vào A cổng 2 (chân 5).', '2B': 'Ngõ vào B cổng 2 (chân 6).', '2Y': 'Ngõ ra ~(2A+2B) (chân 4).' }
  },
  '74LS04': {
    pkg: 'DIP-14', vcc: '+5V (Vcc=14, GND=7)',
    role: '6 cổng đảo logic NOT (Hex Inverter).',
    how: 'Đảo mức logic ngõ vào: vào 0 ra 1, vào 1 ra 0. Dùng chuyển đổi tín hiệu tích cực cao ↔ tích cực thấp.',
    truth: 'Y = ~A\n0 → 1  |  1 → 0',
    tips: 'Nếu tín hiệu vào biến thiên chậm hoặc nhiễu (sóng RC, nút nhấn), hãy dùng 74LS14 (Schmitt Trigger) thay cho 74LS04 để tránh dao động giả.',
    pins: { '1A': 'Ngõ vào cổng đảo 1.', '1Y': 'Ngõ ra đảo ~1A.', '2A': 'Ngõ vào cổng đảo 2.', '2Y': 'Ngõ ra đảo ~2A.', '3A': 'Ngõ vào cổng đảo 3.', '3Y': 'Ngõ ra đảo ~3A.' }
  },
  '74LS08': {
    pkg: 'DIP-14', vcc: '+5V (Vcc=14, GND=7)',
    role: '4 cổng AND 2 ngõ vào (Cổng nhân logic / Cổng cho phép tín hiệu).',
    how: 'Ngõ ra Y lên mức 1 chỉ khi cả A và B đều bằng 1. Thường dùng làm cổng "khóa" (Gating) cho xung Clock hoặc tín hiệu điều khiển.',
    truth: 'Y = A · B\n0,0→0 | 0,1→0 | 1,0→0 | 1,1→1',
    tips: 'Trong CPU SAP-1, 74LS08 kết hợp với 74LS04 dùng để chặn xung Clock khi tín hiệu HLT (Halt) kích hoạt.',
    pins: { '1A': 'Ngõ vào A cổng 1.', '1B': 'Ngõ vào B cổng 1.', '1Y': 'Ngõ ra 1A·1B.', '2A': 'Ngõ vào A cổng 2.', '2B': 'Ngõ vào B cổng 2.', '2Y': 'Ngõ ra 2A·2B.' }
  },
  '74LS10': {
    pkg: 'DIP-14', vcc: '+5V (Vcc=14, GND=7)',
    role: '3 cổng NAND 3 ngõ vào độc lập (Triple 3-Input NAND).',
    how: 'Ngõ ra Y chỉ xuống 0 khi CẢ 3 ngõ vào A, B, C cùng bằng 1. Rất hay dùng trong giải mã địa chỉ, mạch phát hiện trạng thái 3 bit và tổ hợp điều khiển.',
    truth: 'Y = ~(A · B · C)\nChỉ (1,1,1) → 0; mọi tổ hợp khác → 1',
    tips: 'Ngõ vào bỏ trống trên họ TTL 74LS có xu hướng nổi lên mức 1, nhưng ngoài thực tế nên nối chân thừa lên +5V (hoặc chập với 1 chân vào khác).',
    pins: { '1A': 'Ngõ vào 1A (chân 1).', '1B': 'Ngõ vào 1B (chân 2).', '1C': 'Ngõ vào 1C (chân 13).', '1Y': 'Ngõ ra ~(1A·1B·1C) (chân 12).', '2A': 'Ngõ vào 2A (chân 3).', '2B': 'Ngõ vào 2B (chân 4).', '2C': 'Ngõ vào 2C (chân 5).', '2Y': 'Ngõ ra ~(2A·2B·2C) (chân 6).' }
  },
  '74LS11': {
    pkg: 'DIP-14', vcc: '+5V (Vcc=14, GND=7)',
    role: '3 cổng AND 3 ngõ vào độc lập (Triple 3-Input AND).',
    how: 'Ngõ ra Y chỉ lên 1 khi đồng thời cả 3 điều kiện A = 1, B = 1 và C = 1 thỏa mãn.',
    truth: 'Y = A · B · C\nChỉ (1,1,1) → 1; còn lại → 0',
    tips: 'Giúp giảm số tầng trễ cổng so với việc ghép nối tiếp hai cổng AND 2 ngõ vào (74LS08).',
    pins: { '1A': 'Ngõ vào 1A (chân 1).', '1B': 'Ngõ vào 1B (chân 2).', '1C': 'Ngõ vào 1C (chân 13).', '1Y': 'Ngõ ra 1A·1B·1C (chân 12).', '2A': 'Ngõ vào 2A (chân 3).', '2B': 'Ngõ vào 2B (chân 4).', '2C': 'Ngõ vào 2C (chân 5).', '2Y': 'Ngõ ra 2A·2B·2C (chân 6).' }
  },
  '74LS14': {
    pkg: 'DIP-14', vcc: '+5V (Vcc=14, GND=7)',
    role: '6 cổng đảo có trễ Schmitt Trigger (Hex Schmitt-Trigger Inverter) — chuyên chống nhiễu và tạo sóng vuông.',
    how: 'Khác 74LS04 có 1 ngưỡng lật duy nhất, 74LS14 có 2 ngưỡng trễ (Hysteresis): điện áp vào phải TĂNG vượt VT+ ≈ 1.7V ngõ ra mới lật xuống 0, và phải GIẢM dưới VT− ≈ 0.9V ngõ ra mới lật lại lên 1. Trong vùng 0.9V–1.7V, IC giữ nguyên trạng thái cũ nên miễn nhiễm nhiễu gợn.',
    truth: 'Vin ≥ 1.7V → Y = 0 (LOW)\nVin ≤ 0.9V → Y = 1 (HIGH)\n0.9V < Vin < 1.7V → Giữ nguyên trạng thái (Trễ ΔV ≈ 0.8V)',
    tips: 'Thử nối WAVE_GEN (sóng sin) hoặc DC_SOURCE quét chậm vào chân 1A của 74LS14 và xem ngõ ra trên SCOPE_MINI: bạn sẽ thấy sóng vuông cực sắc nét!',
    pins: { '1A': 'Ngõ vào Schmitt 1 (nhận áp tương tự/số).', '1Y': 'Ngõ ra sóng vuông đảo 1.', '2A': 'Ngõ vào Schmitt 2.', '2Y': 'Ngõ ra sóng vuông đảo 2.', '3A': 'Ngõ vào Schmitt 3.', '3Y': 'Ngõ ra sóng vuông đảo 3.' }
  },
  '74LS20': {
    pkg: 'DIP-14', vcc: '+5V (Vcc=14, GND=7)',
    role: '2 cổng NAND 4 ngõ vào độc lập (Dual 4-Input NAND).',
    how: 'Ngõ ra Y chỉ xuống 0 khi cả 4 ngõ vào A, B, C, D cùng bằng 1. Lý tưởng để giải mã 1 giá trị 4-bit cụ thể (ví dụ phát hiện số 15 = 1111 hoặc reset bộ đếm Mod-N).',
    truth: 'Y = ~(A · B · C · D)\nChỉ (1,1,1,1) → 0; còn lại → 1',
    tips: 'Lưu ý chân 3 và chân 11 trên vỏ DIP-14 thật của 74LS20 là NC (không kết nối).',
    pins: { '1A': 'Ngõ vào 1A.', '1B': 'Ngõ vào 1B.', '1C': 'Ngõ vào 1C.', '1D': 'Ngõ vào 1D.', '1Y': 'Ngõ ra NAND 4 ngõ vào cổng 1.', '2A': 'Ngõ vào 2A.', '2B': 'Ngõ vào 2B.', '2C': 'Ngõ vào 2C.', '2D': 'Ngõ vào 2D.', '2Y': 'Ngõ ra NAND 4 ngõ vào cổng 2.' }
  },
  '74LS21': {
    pkg: 'DIP-14', vcc: '+5V (Vcc=14, GND=7)',
    role: '2 cổng AND 4 ngõ vào độc lập (Dual 4-Input AND).',
    how: 'Ngõ ra Y lên mức 1 chỉ khi tất cả 4 ngõ vào A, B, C, D đồng thời ở mức 1.',
    truth: 'Y = A · B · C · D\nChỉ (1,1,1,1) → 1; còn lại → 0',
    tips: 'Dùng nhiều trong mạch kiểm tra điều kiện đồng thời 4 tín hiệu (ví dụ giải mã bus 4-bit hay mạch liên động an toàn).',
    pins: { '1A': 'Ngõ vào 1A.', '1B': 'Ngõ vào 1B.', '1C': 'Ngõ vào 1C.', '1D': 'Ngõ vào 1D.', '1Y': 'Ngõ ra AND 4 ngõ vào cổng 1.', '2A': 'Ngõ vào 2A.', '2B': 'Ngõ vào 2B.', '2C': 'Ngõ vào 2C.', '2D': 'Ngõ vào 2D.', '2Y': 'Ngõ ra AND 4 ngõ vào cổng 2.' }
  },
  '74LS27': {
    pkg: 'DIP-14', vcc: '+5V (Vcc=14, GND=7)',
    role: '3 cổng NOR 3 ngõ vào độc lập (Triple 3-Input NOR).',
    how: 'Ngõ ra Y chỉ lên mức 1 khi TẤT CẢ 3 ngõ vào A, B, C cùng bằng 0. Rất hay dùng để phát hiện trạng thái bằng 0 (Zero Flag) của bus 3 bit.',
    truth: 'Y = ~(A + B + C)\nChỉ (0,0,0) → 1; còn lại → 0',
    tips: 'Chân không dùng trên cổng NOR bắt buộc nối GND (0), nếu để hở mức 1 sẽ khóa ngõ ra luôn bằng 0.',
    pins: { '1A': 'Ngõ vào 1A.', '1B': 'Ngõ vào 1B.', '1C': 'Ngõ vào 1C.', '1Y': 'Ngõ ra ~(1A+1B+1C).', '2A': 'Ngõ vào 2A.', '2B': 'Ngõ vào 2B.', '2C': 'Ngõ vào 2C.', '2Y': 'Ngõ ra ~(2A+2B+2C).' }
  },
  '74LS30': {
    pkg: 'DIP-14', vcc: '+5V (Vcc=14, GND=7)',
    role: '1 cổng NAND 8 ngõ vào (Single 8-Input NAND) — chuyên giải mã địa chỉ 8-bit và chọn chip ROM/RAM.',
    how: 'Nhận cùng lúc 8 tín hiệu A..H. Ngõ ra Y chỉ kéo xuống mức 0 (tích cực thấp, nối thẳng vào ~CS của RAM/ROM) khi toàn bộ 8 bit đều bằng 1.',
    truth: 'Y = ~(A · B · C · D · E · F · G · H)\n8/8 ngõ vào = 1 → Y = 0; bất kỳ bit nào = 0 → Y = 1',
    tips: 'Kết hợp 74LS04 ở vài ngõ vào tùy chọn + 74LS30 giúp bạn giải mã chính xác 1 địa chỉ 8-bit bất kỳ trong 256 địa chỉ (0x00–0xFF).',
    pins: { A: 'Bit vào 1 (chân 1).', B: 'Bit vào 2 (chân 2).', C: 'Bit vào 3 (chân 3).', D: 'Bit vào 4 (chân 4).', E: 'Bit vào 5 (chân 5).', F: 'Bit vào 6 (chân 6).', G: 'Bit vào 7 (chân 11).', H: 'Bit vào 8 (chân 12).', Y: 'Ngõ ra tích cực thấp khi đủ 8 bit = 1 (chân 8).' }
  },
  '74LS32': {
    pkg: 'DIP-14', vcc: '+5V (Vcc=14, GND=7)',
    role: '4 cổng OR 2 ngõ vào độc lập.',
    how: 'Ngõ ra Y lên mức 1 khi ít nhất 1 trong 2 ngõ vào bằng 1; chỉ xuống 0 khi cả hai bằng 0.',
    truth: 'Y = A + B\n0,0→0 | 0,1→1 | 1,0→1 | 1,1→1',
    tips: 'Dùng gộp nhiều nguồn yêu cầu Reset/Ngắt (Interrupt) hoặc gom cờ trạng thái.',
    pins: { '1A': 'Ngõ vào A cổng 1.', '1B': 'Ngõ vào B cổng 1.', '1Y': 'Ngõ ra 1A+1B.', '2A': 'Ngõ vào A cổng 2.', '2B': 'Ngõ vào B cổng 2.', '2Y': 'Ngõ ra 2A+2B.' }
  },
  '74LS47': {
    pkg: 'DIP-16', vcc: '+5V (Vcc=16, GND=8)',
    role: 'IC giải mã BCD (0–9) sang LED 7 đoạn Anode chung (ngõ ra tích cực thấp).',
    how: 'Nhận 4 bit BCD (A3..A0) và kéo mức 0 ở các chân a..g tương ứng để làm sáng LED 7 đoạn Anode chung. Mô phỏng tích hợp sẵn màn LED đỏ hiển thị ngay trên thân IC.',
    truth: 'BCD 0..9 → sáng chữ số 0..9 | ~LT=0 → sáng cả 7 thanh (8) | ~BI=0 → tắt hết',
    tips: '74LS47 chỉ giải mã chuẩn cho BCD 0–9; giá trị 10–15 sẽ hiện ký hiệu lạ. Nếu muốn tự tắt trắng (blank) khi >9 hãy dùng CD4511.',
    pins: { A0: 'Bit BCD A (LSB, chân 7).', A1: 'Bit BCD B (chân 1).', A2: 'Bit BCD C (chân 2).', A3: 'Bit BCD D (MSB, chân 6).', LT: '~LT Lamp Test (kéo 0 để test sáng cả 7 thanh).', BI: '~BI Blanking (kéo 0 để tắt màn hình).', a: 'Thanh a (tích cực thấp).', b: 'Thanh b (tích cực thấp).', c: 'Thanh c (tích cực thấp).', d: 'Thanh d (tích cực thấp).', e: 'Thanh e (tích cực thấp).', f: 'Thanh f (tích cực thấp).', g: 'Thanh g (tích cực thấp).' }
  },
  '74LS74': {
    pkg: 'DIP-14', vcc: '+5V (Vcc=14, GND=7)',
    role: '2 Flip-Flop loại D kích cạnh lên (Dual D-Type Flip-Flop) kèm chân ~PRE và ~CLR bất đồng bộ.',
    how: 'Tại mỗi cạnh lên xung CLK (0→1), dữ liệu tại chân D được chốt sang ngõ ra Q (và ~Q = đảo của Q). Chân ~PRE=0 ép Q=1 ngay lập tức; ~CLR=0 ép Q=0 không cần chờ CLK.',
    truth: '~PRE=0,~CLR=1 → Q=1 | ~PRE=1,~CLR=0 → Q=0\n~PRE=1,~CLR=1, CLK↑ → Q = D',
    tips: 'Nối ~Q vòng ngược lại chân D sẽ biến 74LS74 thành mạch chia tần số đôi (÷2 / Toggle Flip-Flop)!',
    pins: { D: 'Ngõ vào dữ liệu D (chân 2).', CLK: 'Xung đồng bộ kích cạnh lên 0→1 (chân 3).', PRE: '~PRE Preset bất đồng bộ (tích cực thấp, bình thường nối +5V).', CLR: '~CLR Clear bất đồng bộ (tích cực thấp, bình thường nối +5V).', Q: 'Ngõ ra Q (chân 5).', NQ: 'Ngõ ra đảo ~Q (chân 6).' }
  },
  '74LS76': {
    pkg: 'DIP-16', vcc: '+5V (Vcc=5, GND=13 — đặc biệt!)',
    role: '2 Flip-Flop loại JK đầy đủ 4 chế độ (Giữ, Reset, Set, Đảo trạng thái Toggle).',
    how: 'Khi nhận xung nhịp (kích xung CLK): J=0,K=0 giữ nguyên Q; J=0,K=1 xóa Q=0; J=1,K=0 đặt Q=1; J=1,K=1 đảo Q = ~Q (chia đôi tần số).',
    truth: 'J=0,K=0 → Giữ Q | J=0,K=1 → Q=0 | J=1,K=0 → Q=1 | J=1,K=1 → Đảo Q (Toggle)',
    tips: 'CẨN THẬN KHI HÀN MẠCH THẬT: 74LS76 có chân nguồn nằm ở giữa (Vcc = chân 5, GND = chân 13), KHÔNG phải góc 16–8 như các IC 74LS khác!',
    pins: { J: 'Ngõ vào đặt J (Set).', K: 'Ngõ vào xóa K (Reset).', CLK: 'Xung Clock kích chuyển trạng thái.', PRE: '~PRE đặt Q=1 bất đồng bộ (tích cực thấp).', CLR: '~CLR xóa Q=0 bất đồng bộ (tích cực thấp).', Q: 'Ngõ ra Q.', NQ: 'Ngõ ra đảo ~Q.' }
  },
  '74LS85': {
    pkg: 'DIP-16', vcc: '+5V (Vcc=16, GND=8)',
    role: 'Bộ so sánh độ lớn 2 số nhị phân 4-bit (A3..A0 so với B3..B0).',
    how: 'So sánh giá trị không dấu A (0–15) với B (0–15) và bật đúng 1 trong 3 cờ ngõ ra: A>B, A=B, hoặc A<B. Có thể ghép tầng 2 con để so sánh 8-bit.',
    truth: 'A > B → AGB=1 | A == B → AEB=1 | A < B → ALB=1',
    tips: 'Rất hữu ích làm bộ so sánh ngưỡng số cho bộ đếm (tự reset khi đạt mốc) hoặc kiểm tra mã khóa số.',
    pins: { A0: 'Bit A0 (LSB).', A1: 'Bit A1.', A2: 'Bit A2.', A3: 'Bit A3 (MSB).', B0: 'Bit B0 (LSB).', B1: 'Bit B1.', B2: 'Bit B2.', B3: 'Bit B3 (MSB).', AGB: 'Cờ A > B (HIGH khi A lớn hơn B).', AEB: 'Cờ A = B (HIGH khi A bằng B).', ALB: 'Cờ A < B (HIGH khi A nhỏ hơn B).' }
  },
  '74LS86': {
    pkg: 'DIP-14', vcc: '+5V (Vcc=14, GND=7)',
    role: '4 cổng XOR 2 ngõ vào — trên sandbox đấu sẵn thành Bộ đảo bù 1 có điều khiển 4-bit (SU) cho mạch Cộng/Trừ SAP-1.',
    how: 'Ngõ ra Yi = Ai ⊕ SU: khi SU = 0 thì truyền thẳng A0..A3 ra Y0..Y3 (phép Cộng); khi SU = 1 thì đảo toàn bộ 4 bit A0..A3 thành bù 1 (kết hợp C0 = 1 của 74LS283 để làm phép Trừ bù 2).',
    truth: 'Yi = Ai ⊕ SU\nSU=0 → Y = A (Truyền thẳng)  |  SU=1 → Y = ~A (Đảo 4 bit)',
    tips: 'Trong ALU SAP-1, nối chân SU chung với chân C0 của 74LS283: SU=0 tính A + B, SU=1 tính A − B.',
    pins: { SU: 'Chân điều khiển Cộng/Trừ (0=giữ nguyên A, 1=đảo bit ~A).', A0: 'Bit vào A0.', A1: 'Bit vào A1.', A2: 'Bit vào A2.', A3: 'Bit vào A3.', Y0: 'Ngõ ra A0 ⊕ SU.', Y1: 'Ngõ ra A1 ⊕ SU.', Y2: 'Ngõ ra A2 ⊕ SU.', Y3: 'Ngõ ra A3 ⊕ SU.' }
  },
  '74LS90': {
    pkg: 'DIP-14', vcc: '+5V (Vcc=5, GND=10 — đặc biệt!)',
    role: 'Bộ đếm thập phân BCD (Mod-10: đếm 0 → 9 rồi quay về 0).',
    how: 'Bên trong gồm 1 tầng chia 2 và 1 tầng chia 5 nối tiếp thành bộ đếm thập phân 0..9. Nối thẳng QA..QD vào 74LS47 hoặc CD4511 để làm đồng hồ số / bộ đếm sản phẩm.',
    truth: 'CLK → 0,1,2,3,4,5,6,7,8,9 → 0 | R0=1 → Reset về 0 | R9=1 → Đặt về 9',
    tips: 'LƯU Ý MẠCH THẬT: Chân nguồn của 74LS90 nằm ở chân 5 (Vcc) và chân 10 (GND), và phải nối QA (chân 12) sang CKB (chân 1) để đếm đủ 0–9.',
    pins: { CLK: 'Ngõ vào xung đếm CKA (chân 14).', R0: 'Reset về 0 (tích cực cao).', R9: 'Set về 9 (tích cực cao).', QA: 'Bit BCD QA (LSB, chân 12).', QB: 'Bit BCD QB (chân 9).', QC: 'Bit BCD QC (chân 8).', QD: 'Bit BCD QD (MSB, chân 11).' }
  },
  '74LS125': {
    pkg: 'DIP-14', vcc: '+5V (Vcc=14, GND=7)',
    role: '4 bộ đệm 3 trạng thái (Quad Tri-State Buffer) có chân cho phép tích cực thấp ~OE riêng từng kênh.',
    how: 'Khi ~OE = 0, bộ đệm truyền thẳng A sang Y (Y = A). Khi ~OE = 1, ngõ ra Y ngắt hoàn toàn sang trạng thái trở kháng cao (Hi-Z) để nhường bus chung cho IC khác.',
    truth: '~OE = 0 → Y = A  |  ~OE = 1 → Y = Hi-Z (ngắt khỏi bus)',
    tips: 'Dùng cực nhiều khi muốn nhiều thiết bị/cảm biến/thanh ghi cùng đấu chung vào 1 đường dây dữ liệu (Bus) mà không bị ngắn mạch.',
    pins: { '1OE': '~1OE cho phép kênh 1 (0=mở, 1=Hi-Z).', '1A': 'Dữ liệu vào kênh 1.', '1Y': 'Ngõ ra 3 trạng thái kênh 1.', '2OE': '~2OE cho phép kênh 2 (0=mở, 1=Hi-Z).', '2A': 'Dữ liệu vào kênh 2.', '2Y': 'Ngõ ra 3 trạng thái kênh 2.' }
  },
  '74LS138': {
    pkg: 'DIP-16', vcc: '+5V (Vcc=16, GND=8)',
    role: 'Bộ giải mã nhị phân 3 sang 8 đường (3-to-8 Line Decoder) ngõ ra tích cực thấp.',
    how: 'Khi đủ điều kiện bật (G1=1 và ~G2=0), mã 3 bit C,B,A (0..7) sẽ kéo duy nhất ngõ ra ~Yk tương ứng xuống mức 0; 7 ngõ còn lại giữ mức 1.',
    truth: 'Bật (G1=1,~G2=0): ~Y[CBA] = 0, các chân khác = 1\nTắt: tất cả ~Y0..~Y7 = 1',
    tips: 'Là IC giải mã địa chỉ chọn chip (Chip Select) phổ biến nhất trong các hệ vi xử lý 8086, Z80, 8051 và máy tính SAP-1.',
    pins: { A: 'Bit chọn A (LSB, chân 1).', B: 'Bit chọn B (chân 2).', C: 'Bit chọn C (MSB, chân 3).', G1: 'Chân cho phép tích cực cao (nối +5V).', G2: '~G2A/B cho phép tích cực thấp (nối GND).', Y0: '~Y0 tích cực thấp khi CBA=000.', Y1: '~Y1 khi CBA=001.', Y2: '~Y2 khi CBA=010.', Y3: '~Y3 khi CBA=011.', Y4: '~Y4 khi CBA=100.', Y5: '~Y5 khi CBA=101.', Y6: '~Y6 khi CBA=110.', Y7: '~Y7 khi CBA=111.' }
  },
  '74LS139': {
    pkg: 'DIP-16', vcc: '+5V (Vcc=16, GND=8)',
    role: 'Bộ giải mã 2 sang 4 đường kép (Dual 2-to-4 Decoder) ngõ ra tích cực thấp.',
    how: 'Khi ~G = 0, 2 bit địa chỉ B,A (0..3) chọn đúng 1 chân ~Y0..~Y3 xuống mức 0; khi ~G = 1, cả 4 ngõ ra đều bằng 1.',
    truth: '~G=0: BA=00→~Y0=0 | 01→~Y1=0 | 10→~Y2=0 | 11→~Y3=0',
    tips: 'Gọn hơn 74LS138 khi chỉ cần chọn 4 vùng bộ nhớ hoặc 4 thiết bị ngoại vi (và 1 chip DIP-16 có tới 2 bộ độc lập).',
    pins: { G: '~G cho phép giải mã (0=bật, 1=tắt).', A: 'Bit địa chỉ A (LSB).', B: 'Bit địa chỉ B (MSB).', Y0: '~Y0 (BA=00).', Y1: '~Y1 (BA=01).', Y2: '~Y2 (BA=10).', Y3: '~Y3 (BA=11).' }
  },
  '74LS148': {
    pkg: 'DIP-16', vcc: '+5V (Vcc=16, GND=8)',
    role: 'Bộ mã hóa ưu tiên 8 sang 3 bit (8-to-3 Priority Encoder, tích cực thấp).',
    how: 'Theo dõi 8 ngõ vào ~I0..~I7 (tích cực mức 0). Nếu nhiều ngõ cùng kéo xuống 0, IC chỉ mã hóa ngõ có chỉ số CAO NHẤT thành mã bù 3 bit ~A2..~A0 và kéo ~GS=0 báo có tín hiệu.',
    truth: 'Ưu tiên ~I7 cao nhất → ~I0 thấp nhất\n~A2..~A0 = ~(chỉ số ưu tiên) | ~GS=0 khi có ≥1 ngõ vào=0',
    tips: 'Dùng cực nhiều để xây dựng bộ ưu tiên ngắt (Interrupt Priority Controller) hoặc bàn phím 8 phím chỉ tốn 3 dây về MCU.',
    pins: { I0: 'Ngõ vào ưu tiên 0 (thấp nhất, tích cực 0).', I1: 'Ngõ vào 1.', I2: 'Ngõ vào 2.', I3: 'Ngõ vào 3.', I4: 'Ngõ vào 4.', I5: 'Ngõ vào 5.', I6: 'Ngõ vào 6.', I7: 'Ngõ vào ưu tiên 7 (cao nhất, tích cực 0).', A0: 'Bit mã bù ~A0.', A1: 'Bit mã bù ~A1.', A2: 'Bit mã bù ~A2.', GS: '~GS Group Signal (=0 khi có ít nhất 1 ngõ vào kích hoạt).' }
  },
  '74LS151': {
    pkg: 'DIP-16', vcc: '+5V (Vcc=16, GND=8)',
    role: 'Bộ dồn kênh 8 sang 1 (8-to-1 Multiplexer) — công cụ tổng hợp mọi hàm logic 3–4 biến bằng 1 IC.',
    how: 'Khi ~G = 0, mã chọn 3 bit S2..S0 (0..7) nối thẳng ngõ vào Dk tương ứng ra chân Y (và đảo ra ~W).',
    truth: '~G=0: Y = D[S2 S1 S0],  ~W = ~Y\n~G=1: Y = 0,  ~W = 1',
    tips: 'Trong môn Kỹ thuật Số, bạn có thể thực hiện BẤT KỲ bảng chân lý 3 biến (hoặc 4 biến) nào chỉ bằng 1 con 74LS151 mà không cần ghép hàng loạt cổng AND/OR!',
    pins: { D0: 'Kênh dữ liệu D0.', D1: 'Kênh D1.', D2: 'Kênh D2.', D3: 'Kênh D3.', D4: 'Kênh D4.', D5: 'Kênh D5.', D6: 'Kênh D6.', D7: 'Kênh D7.', S0: 'Bit chọn S0 (LSB).', S1: 'Bit chọn S1.', S2: 'Bit chọn S2 (MSB).', G: '~G cho phép (tích cực thấp, nối GND).', Y: 'Ngõ ra đã chọn Y.', W: 'Ngõ ra đảo ~W.' }
  },
  '74LS153': {
    pkg: 'DIP-16', vcc: '+5V (Vcc=16, GND=8)',
    role: 'Bộ dồn kênh 4 sang 1 kép (Dual 4-to-1 Multiplexer).',
    how: 'Dùng chung 2 chân chọn S1, S0 để chọn 1 trong 4 nguồn (C0..C3) xuất ra ngõ Y khi chân cho phép ~G = 0.',
    truth: '~G=0: Y = C[S1 S0]  |  ~G=1: Y = 0',
    tips: 'Dùng trong bộ dịch bit hoặc mạch chọn 1 trong 4 nguồn cờ/địa chỉ.',
    pins: { I0: 'Kênh vào I0 (chân 6).', I1: 'Kênh vào I1 (chân 5).', I2: 'Kênh vào I2 (chân 4).', I3: 'Kênh vào I3 (chân 3).', S0: 'Bit chọn S0 (chân 14).', S1: 'Bit chọn S1 (chân 2).', Y: 'Ngõ ra Y đã chọn (chân 7).' }
  },
  '74LS157': {
    pkg: 'DIP-16', vcc: '+5V (Vcc=16, GND=8)',
    role: 'Bộ chọn bus 4 bit 2-sang-1 (Quad 2-to-1 Multiplexer).',
    how: 'Chuyển đổi nguyên cả nhóm 4 dây dữ liệu giữa nguồn A (khi S=0) và nguồn B (khi S=1) khi chân cho phép ~G=0.',
    truth: '~G=0, S=0 → Y=A | ~G=0, S=1 → Y=B | ~G=1 → Y=0',
    tips: 'Trong SAP-1 dùng để chuyển nguồn địa chỉ RAM giữa chế độ Nạp tay (DIP Switch) và chế độ Tự chạy (Program Counter).',
    pins: { S: 'Chân chọn nguồn (0=A, 1=B, chân 1).', G: '~G Strobe cho phép xuất (0=bật, 1=tắt, chân 15).', A0: 'Nguồn A bit 0.', A1: 'Nguồn A bit 1.', B0: 'Nguồn B bit 0.', B1: 'Nguồn B bit 1.', Y0: 'Ngõ ra bit 0.', Y1: 'Ngõ ra bit 1.' }
  },
  '74LS161': {
    pkg: 'DIP-16', vcc: '+5V (Vcc=16, GND=8)',
    role: 'Bộ đếm nhị phân 4-bit đồng bộ (0–15) có nạp song song ~LD và cờ tràn RCO.',
    how: 'Ở cạnh lên CLK: nếu ~LD=0 sẽ nạp trực tiếp P0..P3 vào Q; nếu ~LD=1 và EN=1 sẽ đếm tăng Q = (Q+1) mod 16. ~CLR=0 xóa Q=0 ngay lập tức.',
    truth: '~CLR=0 → Q=0 | CLK↑ & ~LD=0 → Q=P | CLK↑ & EN=1 → Q++\nRCO = 1 khi Q=15 và EN=1',
    tips: 'Để ghép thành bộ đếm 8-bit, nối chân RCO của IC 4-bit thấp sang chân EN (ENP/ENT) của IC 4-bit cao và cấp chung 1 xung CLK.',
    pins: { CLK: 'Xung nhịp đồng bộ cạnh lên (chân 2).', CLR: '~CLR xóa bất đồng bộ (tích cực thấp, chân 1).', LOAD: '~LD nạp song song P0..P3 (tích cực thấp, chân 9).', EN: 'ENP/ENT cho phép đếm (tích cực cao).', P0: 'Bit nạp P0 (chân 3).', P1: 'Bit nạp P1 (chân 4).', P2: 'Bit nạp P2 (chân 5).', P3: 'Bit nạp P3 (chân 6).', Q0: 'Bit đếm Q0 (LSB).', Q1: 'Bit đếm Q1.', Q2: 'Bit đếm Q2.', Q3: 'Bit đếm Q3 (MSB).', RCO: 'Ripple Carry Out (=1 khi Q=15 & EN=1).' }
  },
  '74LS173': {
    pkg: 'DIP-16', vcc: '+5V (Vcc=16, GND=8)',
    role: 'Thanh ghi 4-bit D Flip-Flop có ngõ ra 3 trạng thái (Tri-State Register).',
    how: 'Tại cạnh lên CLK: nếu ~IE (EN)=0 thì chốt dữ liệu D0..D3 vào thanh ghi. Chân ~OE=0 xuất dữ liệu ra bus, ~OE=1 đưa Q0..Q3 về Hi-Z.',
    truth: 'CLR=1 → Q=0 | CLK↑ & ~IE=0 → Q=D | ~OE=1 → Q=Hi-Z',
    tips: 'Là khối thanh ghi cốt lõi (Thanh ghi A, B, MAR, IR) trong máy tính 8-bit Ben Eater / SAP-1.',
    pins: { CLK: 'Xung Clock cạnh lên (chân 7).', CLR: 'Clear tích cực CAO (CLR=1 xóa Q=0, chân 15).', EN: '~IE cho phép nạp dữ liệu (tích cực thấp, chân 9/10).', OE: '~OE cho phép xuất bus (0=xuất, 1=Hi-Z, chân 1/2).', D0: 'Dữ liệu vào D0.', D1: 'D1.', D2: 'D2.', D3: 'D3.', Q0: 'Ngõ ra 3 trạng thái Q0.', Q1: 'Q1.', Q2: 'Q2.', Q3: 'Q3.' }
  },
  '74LS181': {
    pkg: 'DIP-24', vcc: '+5V (Vcc=24, GND=12)',
    role: 'Đơn vị số học & logic 4-bit kinh điển (4-Bit ALU) — bộ não tính toán của nhiều máy tính mini cổ điển (PDP-11, VAX).',
    how: 'Thực hiện phép toán số học (ADD, SUB, INC, DEC khi M=0) và logic từng bit (AND, OR, XOR, NOT khi M=1 hoặc chọn trực tiếp chế độ ở Inspector) trên hai toán hạng 4-bit A và B.',
    truth: 'F = op(A, B, Cn)  |  A=B = 1 khi A == B  |  Cout = cờ nhớ/mượn tràn 4-bit',
    tips: 'Bấm chọn phép toán ADD / SUB / AND / OR / XOR / NOT ngay ở thanh Inspector bên trên khi chọn khối 74LS181.',
    pins: { A0: 'Toán hạng A bit 0.', A1: 'A bit 1.', A2: 'A bit 2.', A3: 'A bit 3.', B0: 'Toán hạng B bit 0.', B1: 'B bit 1.', B2: 'B bit 2.', B3: 'B bit 3.', M: 'Chế độ (0=Số học, 1=Logic).', CN: 'Carry In (cờ nhớ vào).', F0: 'Kết quả F bit 0.', F1: 'F bit 1.', F2: 'F bit 2.', F3: 'F bit 3.', AEB: 'Cờ so sánh A = B.', COUT: 'Carry Out (cờ tràn 4-bit).' }
  },
  '74LS193': {
    pkg: 'DIP-16', vcc: '+5V (Vcc=16, GND=8)',
    role: 'Bộ đếm nhị phân 4-bit ĐẾM LÊN & ĐẾM XUỐNG đồng bộ (Sync Up/Down Counter) với 2 chân xung riêng UP và DN.',
    how: 'Cạnh lên trên UP đếm tăng (0→15); cạnh lên trên DN đếm giảm (15→0). MR=1 xóa về 0 ngay lập tức; ~PL=0 nạp ngay giá trị D0..D3. Khi tràn lên sẽ kéo ~TCU=0, tràn xuống kéo ~TCD=0 để nối tầng.',
    truth: 'MR=1 → Q=0 | ~PL=0 → Q=D | UP↑ → Q=(Q+1)&15 | DN↑ → Q=(Q-1)&15',
    tips: 'Khi dùng 1 chân UP để đếm lên thì chân DN nên giữ mức 1 (hoặc bỏ trống); tương tự khi đếm xuống bằng DN thì giữ UP mức 1.',
    pins: { UP: 'Xung đếm LÊN cạnh lên (chân 5).', DN: 'Xung đếm XUỐNG cạnh lên (chân 4).', PL: '~PL nạp song song bất đồng bộ (tích cực thấp).', MR: 'Master Reset (tích cực CAO: 1=xóa về 0).', D0: 'Bit nạp D0.', D1: 'D1.', D2: 'D2.', D3: 'D3.', Q0: 'Bit đếm Q0.', Q1: 'Q1.', Q2: 'Q2.', Q3: 'Q3.', TCU: '~TCU Carry đếm lên (tích cực thấp khi Q=15).', TCD: '~TCD Borrow đếm xuống (tích cực thấp khi Q=0).' }
  },
  '74LS195': {
    pkg: 'DIP-16', vcc: '+5V (Vcc=16, GND=8)',
    role: 'Thanh ghi dịch 4-bit đa năng (Nạp song song & Dịch phải nối tiếp với ngõ vào J, ~K).',
    how: 'Khi ~SH/LD=0: nạp song song 4 bit A..D ở cạnh lên CLK. Khi ~SH/LD=1: dịch phải QA→QB→QC→QD và đưa bit mới vào QA theo logic J, ~K (cạm bẫy hay gặp: J=1, ~K=1 đẩy 1; J=0, ~K=0 đẩy 0; J=1, ~K=0 đảo QA).',
    truth: '~SH/LD=0, CLK↑ → Nạp song song | ~SH/LD=1, CLK↑ → Dịch phải QA→QD',
    tips: 'Chú ý chân ~K có dấu đảo (ngược với JK Flip-Flop thường): muốn nạp bit 0 liên tiếp thì phải nối CẢ J=0 và ~K=0!',
    pins: { CLK: 'Xung Clock cạnh lên.', SHLD: '~SH/LD (0=Nạp song song, 1=Dịch phải).', J: 'Ngõ vào nối tiếp J.', K: 'Ngõ vào nối tiếp ~K (đảo).', CLR: '~CLR xóa bất đồng bộ (tích cực thấp).', QA: 'Ngõ ra bit đầu QA.', QB: 'Bit QB.', QC: 'Bit QC.', QD: 'Bit cuối QD.', NQD: 'Ngõ ra đảo ~QD.' }
  },
  '74LS245': {
    pkg: 'DIP-20', vcc: '+5V (Vcc=20, GND=10)',
    role: 'IC đệm Bus 2 chiều 8-bit (Octal Bus Transceiver) có 3 trạng thái Hi-Z.',
    how: 'Khi ~OE=0 và DIR=1: đẩy dữ liệu từ phía A sang B (cách ly dòng cho Bus chính CPU). Khi ~OE=1: ngắt Hi-Z để nhường Bus.',
    truth: '~OE=0, DIR=1 → B = A  |  ~OE=1 → B = Hi-Z',
    tips: 'Đặt 74LS245 trước mọi module nối vào Bus chung giúp tránh xung đột tải và kiểm soát luồng dữ liệu sạch sẽ.',
    pins: { OE: '~OE cho phép xuất bus (0=mở, 1=Hi-Z).', DIR: 'Hướng truyền (1: A→B, 0: B→A).', A0: 'Phía A bit 0.', A1: 'A1.', A2: 'A2.', A3: 'A3.', B0: 'Phía B bit 0.', B1: 'B1.', B2: 'B2.', B3: 'B3.' }
  },
  '74LS257': {
    pkg: 'DIP-16', vcc: '+5V (Vcc=16, GND=8)',
    role: 'Bộ chọn bus 4-bit 2-sang-1 có ngõ ra 3 trạng thái Hi-Z (bản nâng cấp của 74LS157).',
    how: 'Giống 74LS157 nhưng có thêm chân ~OE: khi ~OE=1 toàn bộ 4 ngõ ra Y0..Y3 chuyển sang Hi-Z.',
    truth: '~OE=0, SEL=0→A | ~OE=0, SEL=1→B | ~OE=1 → Hi-Z',
    tips: 'Gộp 2 chức năng Chọn nguồn (MUX) + Cổng đệm Bus (Tri-state) trong cùng 1 con IC.',
    pins: { S: 'Chọn nguồn A(0) / B(1) (chân 1).', OE: '~OE (0=xuất, 1=Hi-Z, chân 15).', A0: 'Nguồn A bit 0.', A1: 'Nguồn A bit 1.', B0: 'Nguồn B bit 0.', B1: 'Nguồn B bit 1.', Y0: 'Ngõ ra Y0.', Y1: 'Ngõ ra Y1.' }
  },
  '74LS266': {
    pkg: 'DIP-14', vcc: '+5V (Vcc=14, GND=7)',
    role: '4 cổng XNOR 2 ngõ vào (Cổng so sánh bằng / Equality Gate).',
    how: 'Là đảo của XOR: ngõ ra Y = 1 khi hai ngõ vào BẰNG nhau (cùng 0 hoặc cùng 1), và Y = 0 khi chúng khác nhau.',
    truth: 'Y = ~(A ⊕ B)\n0,0→1 | 0,1→0 | 1,0→0 | 1,1→1',
    tips: 'Cực kỳ tiện để dựng bộ so sánh bằng N-bit: ghép N cổng XNOR rồi AND tất cả ngõ ra lại (ví dụ bằng 74LS21). Lưu ý bản 74LS266 thật có ngõ ra Open-Collector nên mạch thật cần R kéo lên!',
    pins: { '1A': 'Ngõ vào A cổng 1.', '1B': 'Ngõ vào B cổng 1.', '1Y': 'Ngõ ra XNOR cổng 1.', '2A': 'Ngõ vào A cổng 2.', '2B': 'Ngõ vào B cổng 2.', '2Y': 'Ngõ ra XNOR cổng 2.' }
  },
  '74LS283': {
    pkg: 'DIP-16', vcc: '+5V (Vcc=16, GND=8)',
    role: 'Bộ cộng nhị phân toàn phần 4-bit tốc độ cao (Fast Carry Lookahead Adder).',
    how: 'Tính tổng S = A + B + C0 và xuất 4 bit tổng Σ0..Σ3 kèm cờ nhớ tràn C4. Kết hợp 74LS86 đảo bit B và đặt C0=1 để làm phép Trừ bù 2 (A − B).',
    truth: '{C4, Σ3..Σ0} = A[3:0] + B[3:0] + C0',
    tips: 'Nối chân C4 của IC thấp sang C0 của IC cao để mở rộng thành bộ cộng 8-bit ngay lập tức.',
    pins: { A0: 'Bit A0.', A1: 'A1.', A2: 'A2.', A3: 'A3.', B0: 'Bit B0.', B1: 'B1.', B2: 'B2.', B3: 'B3.', C0: 'Carry In (cờ nhớ vào).', S0: 'Tổng Σ0.', S1: 'Σ1.', S2: 'Σ2.', S3: 'Σ3.', C4: 'Carry Out (cờ nhớ ra).' }
  },
  '74LS373': {
    pkg: 'DIP-20', vcc: '+5V (Vcc=20, GND=10)',
    role: 'Thanh ghi chốt 8-bit trong suốt (Octal Transparent D-Latch) có ngõ ra 3 trạng thái.',
    how: 'Khi LE = 1 (trong suốt): dữ liệu D0..D7 đi thẳng ra Q0..Q7 theo thời gian thực. Khi LE = 0 (chốt): IC giữ cứng giá trị cuối cùng bất chấp D thay đổi. ~OE = 1 đưa ngõ ra về Hi-Z.',
    truth: 'LE=1 → Q theo D (Trong suốt) | LE=0 → Giữ nguyên Q (Chốt) | ~OE=1 → Hi-Z',
    tips: 'Cực kỳ nổi tiếng trong hệ 8051 / 8086 để tách Bus địa chỉ/dữ liệu đa hợp (chân ALE của vi điều khiển nối thẳng vào LE của 74LS373)!',
    pins: { LE: 'Latch Enable (1=Trong suốt, 0=Chốt giữ).', OE: '~OE Output Enable (0=Xuất, 1=Hi-Z).' }
  },
  '74LS374': {
    pkg: 'DIP-20', vcc: '+5V (Vcc=20, GND=10)',
    role: 'Thanh ghi 8-bit kích cạnh lên (Octal Edge-Triggered D Flip-Flop) có ngõ ra 3 trạng thái.',
    how: 'Khác 74LS373 chốt theo mức, 74LS374 chỉ bắt giữ 8 bit D0..D7 đúng tại khoảnh khắc cạnh lên xung CLK (0→1), sau đó giữ ổn định đến xung kế tiếp. ~OE=1 ngắt Hi-Z.',
    truth: 'CLK↑ → Q[7:0] = D[7:0]  |  ~OE=1 → Hi-Z',
    tips: 'Rất an toàn cho thiết kế mạch đồng bộ tốc độ cao, mở rộng cổng ra 8-bit (Output Port) cho vi điều khiển và CPU tự chế.',
    pins: { CLK: 'Xung đồng bộ kích cạnh lên (chân 11).', OE: '~OE Output Enable (0=Xuất, 1=Hi-Z, chân 1).' }
  },
  '74LS595': {
    pkg: 'DIP-16', vcc: '+5V (Vcc=16, GND=8)',
    role: 'Thanh ghi dịch 8-bit nối tiếp → song song (SIPO) kèm thanh ghi chốt ngõ ra — IC mở rộng chân số 1 cho Arduino/ESP32.',
    how: 'Mỗi cạnh lên SRCLK đẩy bit tại SER vào thanh ghi dịch (Q0→Q1→...→Q7). Cạnh lên RCLK chép đồng loạt thanh ghi dịch ra ngõ ra để LED không bị nhấp nháy khi đang dịch. Chân QH\' dùng nối nối tiếp nhiều con 595.',
    truth: 'SRCLK↑ → dịch SER vào | RCLK↑ → chốt ra Q | ~CLR=0 → xóa | ~OE=1 → Hi-Z',
    tips: 'Chỉ cần 3 chân MCU (SER, SRCLK, RCLK) có thể điều khiển 8, 16, 32... LED bằng cách nối QH\' của con trước sang SER của con sau!',
    pins: { SER: 'Dữ liệu nối tiếp vào (DS, chân 14).', CLK: 'SRCLK xung dịch bit (chân 11).', RCLK: 'RCLK xung chốt ngõ ra (STCP, chân 12).', CLR: '~SRCLR xóa thanh ghi dịch (tích cực thấp).', OE: '~OE cho phép ngõ ra (0=mở, 1=Hi-Z).', QH: 'QH\' bit tràn nối tầng sang con 595 tiếp theo.' }
  },
  CD4017: {
    pkg: 'DIP-16 (CMOS)', vcc: '3V – 15V (Vcc=16, GND=8)',
    role: 'Bộ đếm thập phân Johnson 10 ngõ ra (Q0–Q9) — huyền thoại làm mạch LED chạy đuổi & chia tần ÷10.',
    how: 'Tại mỗi cạnh lên CLK (khi ~INH=0), đúng 1 ngõ ra Q0→Q1→...→Q9 lần lượt lên mức 1 trong khi 9 ngõ còn lại bằng 0. Chân CO (Carry Out) là sóng vuông tần số = f_CLK / 10.',
    truth: 'RST=1 → về Q0 | CLK↑ & ~INH=0 → bước kế tiếp Q0..Q9 | CO = 1 khi Q0..Q4',
    tips: 'Muốn làm mạch chạy N bước (ví dụ 6 LED từ Q0..Q5), chỉ cần nối chân Q6 vòng ngược về chân RST!',
    pins: { CLK: 'Xung nhịp cạnh lên (chân 14).', EN: '~INH / Clock Inhibit (0=chạy, 1=tạm dừng).', RST: 'Reset về Q0 (tích cực CAO, bình thường nối GND).', CO: 'Carry Out chia 10 (dùng nối tầng nhiều CD4017).' }
  },
  CD4511: {
    pkg: 'DIP-16 (CMOS)', vcc: '3V – 15V (Vcc=16, GND=8)',
    role: 'IC giải mã BCD → LED 7 đoạn Cathode chung tích cực CAO, tích hợp sẵn bộ chốt (Latch) và tự xóa trắng khi >9.',
    how: 'Khi LE=0: giải mã trực tiếp BCD (A..D) ra 7 thanh a..g tích cực mức 1 (tự tắt trắng khi mã 10..15). Khi kéo LE=1: khóa giữ số hiện tại trên màn hình ngay cả khi dữ liệu BCD thay đổi.',
    truth: 'LE=0: hiện BCD 0..9 (10..15 tắt) | LE=1: chốt giữ số | ~LT=0: hiện 8 | ~BI=0: tắt',
    tips: 'Khác 74LS47 (Anode chung, mức 0 sáng), CD4511 xuất mức 1 sáng (Cathode chung) và chịu dòng trực tiếp tới 25mA/thanh rất khỏe.',
    pins: { A0: 'Bit BCD A (LSB).', A1: 'Bit BCD B.', A2: 'Bit BCD C.', A3: 'Bit BCD D (MSB).', LE: 'Latch Enable (0=theo dõi, 1=chốt giữ số).', BI: '~BI Blanking (0=tắt màn hình).', LT: '~LT Lamp Test (0=sáng cả 7 thanh).' }
  },
  '6264': {
    pkg: 'DIP-28', vcc: '+5V (Vcc=28, GND=14)',
    role: 'Bộ nhớ RAM tĩnh 8KB (6264 SRAM) — mô phỏng 16 ô nhớ 4-bit đầu tiên kèm trình sửa trực tiếp từng ô nhớ.',
    how: 'Chip chỉ bật khi ~CE1=0 VÀ CE2=1. Khi ~WE=0: ghi dữ liệu vào ô nhớ tại địa chỉ A0..A3. Khi ~WE=1 và ~OE=0: đọc dữ liệu từ ô nhớ ra D0..D3. Nếu không chọn chip hoặc ~OE=1: ngõ ra về Hi-Z.',
    truth: '~CE1=0 & CE2=1:\n~WE=0 → Ghi ô[Addr] | ~WE=1 & ~OE=0 → Đọc ô[Addr] | Còn lại → Hi-Z',
    tips: 'Bấm chọn khối 6264 để thấy bảng 16 ô nhớ trên Inspector — bạn có thể bấm trực tiếp vào từng ô nhớ để nạp mã máy bằng tay!',
    pins: { A0: 'Địa chỉ A0.', A1: 'A1.', A2: 'A2.', A3: 'A3.', CE1: '~CE1 Chip Enable 1 (tích cực thấp, nối GND).', CE2: 'CE2 Chip Enable 2 (tích cực cao, nối +5V).', OE: '~OE Output Enable (0=đọc ra bus).', WE: '~WE Write Enable (0=ghi, 1=đọc).', DIN0: 'Dữ liệu ghi vào bit 0 (khi ~WE=0).', DIN1: 'Dữ liệu ghi vào bit 1.', DIN2: 'Dữ liệu ghi vào bit 2.', DIN3: 'Dữ liệu ghi vào bit 3.', D0: 'Dữ liệu đọc ra D0.', D1: 'D1.', D2: 'D2.', D3: 'D3.' }
  },

  // ---------- ANALOG & MIXED-SIGNAL ICs ----------
  NE555: {
    pkg: 'DIP-8', vcc: '4.5V – 16V (Vcc=8, GND=1)',
    role: 'IC định thời kinh điển NE555 — tạo xung dao động (Astable), tạo xung đơn chống dội phím (Monostable) và mạch trễ.',
    how: 'So sánh điện áp với 2 ngưỡng nội 1/3 Vcc (≈1.67V) và 2/3 Vcc (≈3.33V): TRIG < 1.67V bật OUT=1 (ngắt DISCH); THRES > 3.33V tắt OUT=0 (DISCH kéo về 0V xả tụ). ~RST=0 ép OUT=0 ngay lập tức.',
    truth: '~RST=0 → OUT=0 | TRIG<1.67V → OUT=1 | THRES>3.33V → OUT=0\n(Thả nổi TRIG & THRES: chạy chế độ tạo xung khi bấm CLK)',
    tips: 'Nối chập chân 2 (TRIG) và chân 6 (THRES) là bạn biến NE555 thành mạch Schmitt Trigger cực khỏe với ngưỡng 1/3 và 2/3 Vcc!',
    pins: { TRIG: 'Trigger (chân 2, <1/3 Vcc bật OUT=1).', THRES: 'Threshold (chân 6, >2/3 Vcc tắt OUT=0).', RST: '~Reset (chân 4, kéo 0 ép tắt, thường nối +5V).', OUT: 'Ngõ ra xung (chân 3).', DISCH: 'Discharge cực thu hở xả tụ (chân 7).' }
  },
  TL074: {
    pkg: 'DIP-14', vcc: '±12V (Vcc+=4, Vee−=11)',
    role: '4 Op-Amp đầu vào JFET nhiễu thấp, băng thông rộng — xương sống của mạch Analog Computer, bộ lọc tích cực và khuếch đại âm thanh.',
    how: 'Trong sandbox mô phỏng tầng cộng/trừ đảo chuẩn Analog Computer với ngưỡng bão hòa rail thực tế ±11.8V.',
    truth: 'Vout = clamp(3·NonInv(+) − (In1 + In2), −11.8V, +11.8V)',
    tips: 'Chú ý chân nguồn TL074 nằm ở giữa (chân 4 là +Vcc, chân 11 là −Vee). Nếu ngõ ra chạm ±11.8V, mô phỏng sẽ báo bão hòa (clipping).',
    pins: { V1: 'Ngõ vào đảo 1 qua R=10k.', V2: 'Ngõ vào đảo 2 qua R=10k.', VP: 'Ngõ vào không đảo (+).', OUT: 'Ngõ ra Op-Amp (bão hòa ±11.8V).' }
  },
  LM358: {
    pkg: 'DIP-8', vcc: 'Nguồn đơn 3V–32V (Vcc=8, GND=4)',
    role: '2 Op-Amp nguồn đơn phổ biến nhất phòng Lab — hoạt động tốt ngay từ 0V (Ground-sensing) chỉ với 1 nguồn +5V hoặc +12V.',
    how: 'Hỗ trợ 4 cấu hình ngay trong Inspector: Khuếch đại không đảo (+), Đảo (−), Đệm điện áp 1× (Voltage Follower), và Khuếch đại vi sai (Diff). Giới hạn ngõ ra thực tế: 0V đến Vcc − 1.5V.',
    truth: 'Không đảo: G·V+ | Đảo: −G·V− | Đệm: V+ | Vi sai: G·(V+ − V−)\nDải ra: 0V → (Vcc − 1.5V)',
    tips: 'LM358 KHÔNG phải Rail-to-Rail ở đỉnh dương: cấp 5V thì Vout tối đa chỉ đạt ~3.5V! Nếu cần sát 5V hãy dùng MCP602.',
    pins: { VP: 'Ngõ vào không đảo IN+ (chân 3).', VN: 'Ngõ vào đảo IN− (chân 2).', OUT: 'Ngõ ra Op-Amp (chân 1).' }
  },
  LM741: {
    pkg: 'DIP-8', vcc: 'Nguồn đôi ±12V (V+=7, V−=4)',
    role: 'Op-Amp huyền thoại kinh điển trong mọi giáo trình Điện tử Tương tự.',
    how: 'Hoạt động với nguồn đôi ±12V (bão hòa ở ±10.5V thực tế). Có thể chuyển nhanh giữa chế độ Khuếch đại hồi tiếp kín (chỉnh Gain 0.5–20×) và Vòng hở (Comparator ±10.5V) trên Inspector.',
    truth: 'Kín: clamp(Gain·(IN+ − IN−), ±10.5V)\nVòng hở: IN+ ≥ IN− → +10.5V | IN+ < IN− → −10.5V',
    tips: 'LM741 có khoảng hụt rail ~1.5V ở cả hai cực nên không phù hợp dùng với nguồn đơn +5V — dùng nguồn ±12V là chuẩn giáo trình.',
    pins: { VP: 'Ngõ vào không đảo IN+ (chân 3).', VN: 'Ngõ vào đảo IN− (chân 2).', OUT: 'Ngõ ra Op-Amp (chân 6).' }
  },
  LM324: {
    pkg: 'DIP-14', vcc: 'Nguồn đơn 3V–32V (Vcc=4, GND=11)',
    role: '4 Op-Amp nguồn đơn (phiên bản 4 kênh của LM358) — cực phổ biến cho mạch cảm biến, chỉnh lưu chính xác và cộng trung bình.',
    how: 'Cho phép chọn nhanh 3 ứng dụng kinh điển trên Inspector: Chỉnh lưu nửa chu kỳ chính xác (Precision Rectifier ≥0V), Cộng trung bình (V1+V2)/2, hoặc Bộ trừ vi sai (V1−V2).',
    truth: 'Chỉnh lưu: max(0, V1) | Trung bình: (V1+V2)/2 | Hiệu: V1 − V2 (giới hạn 0..10.5V)',
    tips: 'Pinout nguồn giống TL074 (Vcc = chân 4, GND = chân 11), rất tiện thay thế thử nghiệm mạch nguồn đơn.',
    pins: { V1: 'Ngõ vào tín hiệu 1.', V2: 'Ngõ vào tín hiệu 2.', OUT: 'Ngõ ra Op-Amp nguồn đơn.' }
  },
  LM393: {
    pkg: 'DIP-8', vcc: 'Nguồn đơn 2V–36V (Vcc=8, GND=4)',
    role: '2 Bộ so sánh điện áp ngõ ra cực thu hở (Dual Open-Collector Comparator) — lõi của hầu hết module cảm biến ánh sáng/nhiệt độ/dò line.',
    how: 'So sánh IN+ với IN−: khi IN+ < IN−, transistor ngõ ra dẫn mạnh kéo OUT xuống 0.0V (LOW); khi IN+ ≥ IN−, transistor ngắt (Hi-Z) và CẦN điện trở kéo lên R_PU bên ngoài để đưa OUT lên +5V.',
    truth: 'IN+ < IN− → OUT = 0V (Kéo xuống)\nIN+ ≥ IN− → OUT = Hi-Z (Lên +5V nếu có R_PU!)',
    tips: 'Lỗi kinh điển của sinh viên: quên gắn điện trở kéo lên R_PU vào chân OUT của LM393/LM311 khiến ngõ ra luôn thả nổi không lên được mức 1!',
    pins: { VP: 'Ngõ vào dương IN+ (chân 3).', VN: 'Ngõ vào âm IN− / Ngưỡng tham chiếu (chân 2).', OUT: 'Ngõ ra cực thu hở (chân 1 — cần nối thêm R_PU).' }
  },
  LM311: {
    pkg: 'DIP-8', vcc: '±12V hoặc +5V',
    role: 'Bộ so sánh điện áp tốc độ cao (High-Speed Comparator) cực thu hở, chuyên làm bộ cắt ngưỡng chính xác.',
    how: 'Khi VP < VN: kéo OUT xuống 0V. Khi VP ≥ VN: nhả cực thu hở (lên +5V nếu bật Pull-Up nội hoặc nối thêm khối R_PU ngoài; nếu không sẽ báo lỗi thả nổi Hi-Z).',
    truth: 'VP < VN → 0V | VP ≥ VN → +5V (có Pull-up) hoặc Hi-Z (quên Pull-up)',
    tips: 'Dùng chân PU=1 để thử có điện trở kéo nội, hoặc đặt PU=0 rồi nối khối R_PU ngoài như mạch thật.',
    pins: { VP: 'Ngõ vào không đảo IN+.', VN: 'Ngõ vào đảo IN−.', PU: 'Bật/tắt giả lập điện trở kéo nội (0=dùng R_PU ngoài).', OUT: 'Ngõ ra so sánh cực thu hở.' }
  },
  AD633JN: {
    pkg: 'DIP-8', vcc: '±12V (Vs+=7, Vs−=4)',
    role: 'IC nhân điện áp tương tự 4 góc phần tư (Analog Multiplier) — dùng tạo hệ hỗn loạn Lorenz/Chua, điều biến AM và bình phương tín hiệu.',
    how: 'Thực hiện chính xác công thức toán học phần cứng W = (X1 − X2)·(Y1 − Y2)/10V + Z với hệ số chia chuẩn 10V nội bộ.',
    truth: 'W = ((X1 − X2) · (Y1 − Y2)) / 10 + Z   (giới hạn ±11.5V)',
    tips: 'Nối X1=Y1 và X2=Y2=0V sẽ tạo thành mạch bình phương tín hiệu V²/10!',
    pins: { X1: 'Đầu vào vi sai X+ (chân 1).', X2: 'Đầu vào vi sai X− (chân 2).', Y1: 'Đầu vào vi sai Y+ (chân 3).', Z: 'Ngõ cộng bù Z (chân 6).', W: 'Ngõ ra kết quả phép nhân (chân 7).' }
  },
  DG412DJ: {
    pkg: 'DIP-16', vcc: '±12V & +5V Logic',
    role: '4 khóa chuyển mạch tương tự tốc độ cao (Quad Analog Switch ±12V) điều khiển bằng tín hiệu số.',
    how: 'Truyền trực tiếp tín hiệu tương tự (kể cả điện áp âm ±12V) qua công tắc với điện trở đóng Ron ≈ 35Ω khi chân điều khiển IN ở mức 1.',
    truth: 'IN=1 → D = S (Đóng khóa)  |  IN=0 → D = Hi-Z (Mở khóa)',
    tips: 'Dùng làm công tắc Reset tụ tích phân (chuyển chế độ IC / OP / HOLD) trong Analog Computer.',
    pins: { IN1: 'Điều khiển khóa 1 (0=mở, 1=đóng).', S1: 'Nguồn tín hiệu khóa 1.', IN2: 'Điều khiển khóa 2.', S2: 'Nguồn tín hiệu khóa 2.', D1: 'Ngõ ra khóa 1.', D2: 'Ngõ ra khóa 2.' }
  },
  TL431: {
    pkg: 'TO-92', vcc: 'Shunt Reference 2.495V – 36V',
    role: 'Đi-ốt Zener lập trình siêu chính xác (Programmable Shunt Reference, Vref = 2.495V ±0.5%).',
    how: 'Dùng cầu phân áp R1, R2 ngoài để đặt chính xác điện áp chuẩn Vka = 2.495 × (1 + R1 / R2). Kéo thanh R1 trên Inspector để chỉnh áp chuẩn.',
    truth: 'Vka = 2.495V × (1 + R1 / 10kΩ)   |   R1=30.06kΩ → +10.00V chuẩn!',
    tips: 'Thay thế hoàn hảo cho Zener thường khi cần nguồn chuẩn +10.00V hoặc +5.00V cực kỳ ít trôi nhiệt.',
    pins: { R1: 'Cầu điện trở đặt áp (chỉnh trong Inspector).', VK: 'Ngõ ra điện áp chuẩn ổn định Vka (Cathode).' }
  },
  MCP602: {
    pkg: 'DIP-8', vcc: 'CHỈ 2.7V – 5.5V (Cấm ±12V!)',
    role: '2 Op-Amp CMOS Rail-to-Rail đơn nguồn 5V — ngõ ra chạm sát 0.00V và +5.00V.',
    how: 'Lý tưởng để đệm tín hiệu đưa vào ADC của vi điều khiển 5V/3.3V vì không bị mất 1.5V đỉnh trên như LM358. Cấp áp >5.5V sẽ làm cháy chip!',
    truth: 'Vout = clamp(Vin, 0V, +5.0V)  |  Cảnh báo cháy nếu |Vin| > 5.5V',
    tips: 'Tuyệt đối không đấu nhầm nguồn ±12V vào MCP602 (cảm biến trong mô phỏng sẽ bật cảnh báo đỏ ngay).',
    pins: { VIN: 'Ngõ vào tín hiệu 0–5V.', OUT: 'Ngõ ra đệm Rail-to-Rail 0–5V.' }
  },
  CD4066: {
    pkg: 'DIP-14 (CMOS)', vcc: '3V – 15V (Đơn nguồn)',
    role: '4 khóa chuyển mạch tương tự hai chiều CMOS (Quad Bilateral Switch).',
    how: 'Khi chân điều khiển CTRL = 1, khóa nối thông chân IN sang OUT cho tín hiệu dương 0–5V; khi CTRL = 0, khóa hở hoàn toàn (Hi-Z).',
    truth: 'CTRL=1 → OUT = IN  |  CTRL=0 → OUT = Hi-Z  |  Cấm áp âm <0V!',
    tips: 'Khác DG412DJ chịu được ±12V, CD4066 chạy nguồn đơn không truyền được điện áp âm (sẽ bị kẹp diode bảo vệ).',
    pins: { CTRL: 'Chân điều khiển đóng/mở khóa (0=mở, 1=đóng).', IN: 'Đầu vào tín hiệu.', OUT: 'Đầu ra tín hiệu (hoặc Hi-Z).' }
  },
  LM7805: {
    pkg: 'TO-220', vcc: 'Vin: 7V–24V → Vout: +5.00V',
    role: 'IC ổn áp tuyến tính cố định +5.00V (dòng tối đa 1A) — nguồn cấp chuẩn cho mọi mạch TTL 74LS.',
    how: 'Hạ áp từ nguồn đầu vào ≥7V xuống đúng +5.00V ổn định. Nếu Vin < 7V sẽ rơi vào vùng Dropout (Vout ≈ Vin − 2V); nếu cấp ngược cực (<0V) sẽ báo cháy chip!',
    truth: 'Vin ≥ 7V → Vout = +5.00V | 2V < Vin < 7V → Dropout (Vin − 2V) | Vin < 0V → Lỗi ngược cực!',
    tips: 'Thứ tự chân thực tế nhìn mặt chữ TO-220 từ trái sang phải: 1 = IN, 2 = GND (vỏ lưng), 3 = OUT. Cần tụ lọc 0.33µF đầu vào và 0.1µF đầu ra.',
    pins: { VIN: 'Đầu vào nguồn dương 7V–24V (chân 1).', VOUT: 'Đầu ra ổn áp +5.00V (chân 3).' }
  },
  LM317: {
    pkg: 'TO-220', vcc: 'Vin: (Vout+2V)..37V → Vout: 1.25V–37V',
    role: 'IC ổn áp tuyến tính điều chỉnh được — đặt bất kỳ mức áp nào (3.3V, 5V, 9V...) bằng 2 điện trở R1, R2.',
    how: 'Giữ chênh áp chuẩn Vref = 1.25V giữa chân OUT và ADJ: Vout = 1.25 × (1 + R2/R1). Yêu cầu Vin ≥ Vout + 2.0V để tránh sụt áp Dropout.',
    truth: 'Vout = 1.25V × (1 + R2/R1)  |  Chỉnh trực tiếp Vset 1.25–10V ở Inspector',
    tips: 'CHÚ Ý PINOUT KHÁC 7805! Mặt chữ TO-220 từ trái sang phải của LM317 là: 1 = ADJ, 2 = VOUT (vỏ lưng), 3 = VIN!',
    pins: { VIN: 'Đầu vào nguồn dương (chân 3 — cẩn thận khác 7805!).', VOUT: 'Đầu ra ổn áp tùy chỉnh (chân 2).' }
  },
  DAC0808: {
    pkg: 'DIP-16', vcc: 'Vref chuẩn +5V hoặc +12V',
    role: 'Bộ chuyển đổi Số sang Tương tự (DAC thang điện trở R-2R) — biến mã nhị phân D3..D0 thành điện áp tương tự.',
    how: 'Chuyển giá trị 4-bit (0..15) thành điện áp tỉ lệ tuyến tính theo Vref: Vout = (D / 15) × Vref. Nếu bỏ trống Vref, mặc định dùng +5.0V.',
    truth: 'Vout = (D3·8 + D2·4 + D1·2 + D0) / 15 × Vref',
    tips: 'Nối ngõ ra bộ đếm 74LS161 vào DAC0808 và xem trên SCOPE_MINI để tạo sóng răng cưa / bậc thang (Preset #11)!',
    pins: { D0: 'Bit số vào D0 (LSB).', D1: 'D1.', D2: 'D2.', D3: 'D3 (MSB).', VREF: 'Điện áp tham chiếu toàn thang (mặc định +5V).', VOUT: 'Ngõ ra điện áp tương tự 0..Vref.' }
  },
  ADC0804: {
    pkg: 'DIP-20', vcc: '+5V (Vref mặc định +5V)',
    role: 'Bộ chuyển đổi Tương tự sang Số (ADC xấp xỉ liên tiếp SAR) — số hóa điện áp cảm biến thành mã nhị phân.',
    how: 'Lượng tử hóa điện áp đầu vào Vin trong dải 0..Vref thành số nguyên 4-bit (0..15) trên các chân D0..D3.',
    truth: 'Code = clamp(round((Vin / Vref) × 15), 0, 15) → D3..D0',
    tips: 'Nối thử LM7805 → Vref, DC_SOURCE → Vin, và D0..D3 → HEX_DISPLAY / 74LS47 để dựng vôn kế số (Preset #11)!',
    pins: { VIN: 'Ngõ vào điện áp tương tự cần đo (0..Vref).', VREF: 'Áp chuẩn toàn thang (mặc định +5V).', D0: 'Bit số ra D0 (LSB).', D1: 'D1.', D2: 'D2.', D3: 'D3 (MSB).' }
  }
};

function phProteusInferPinDesc(model, pin) {
  const doc = PH_PROTEUS_IC_DOCS[model?.code] || PH_PROTEUS_IC_DOCS[Object.keys(PH_PROTEUS_MODELS || {}).find(k => PH_PROTEUS_MODELS[k] === model)];
  if (doc && doc.pins && doc.pins[pin.id]) return doc.pins[pin.id];
  const id = String(pin.id || '');
  if (/^D(\d+)$/.test(id)) return `Đường dữ liệu bit ${id.slice(1)} (${pin.dir === 'in' ? 'ngõ vào' : 'ngõ ra'}).`;
  if (/^Q(\d+)$/.test(id)) return `Ngõ ra bit / bước ${id}.`;
  if (/^A(\d+)$/.test(id)) return `Ngõ vào bit A${id.slice(1)}.`;
  if (/^B(\d+)$/.test(id)) return `Ngõ vào bit B${id.slice(1)}.`;
  if (/^F(\d+)$/.test(id)) return `Ngõ ra kết quả bit ${id.slice(1)}.`;
  if (/^S([A-G])$/.test(id)) return `Đường điều khiển thanh LED ${id.slice(1).toLowerCase()} (7 đoạn).`;
  if (pin.dir === 'in') return `Ngõ vào tín hiệu ${pin.label}.`;
  if (pin.dir === 'out') return `Ngõ ra tín hiệu ${pin.label}.`;
  return `Chân kết nối ${pin.label}.`;
}

function phProteusGetDocForType(typeKey, model) {
  const m = model || (typeof PH_PROTEUS_MODELS !== 'undefined' ? PH_PROTEUS_MODELS[typeKey] : null);
  const direct = PH_PROTEUS_IC_DOCS[typeKey] || (m && PH_PROTEUS_IC_DOCS[m.code]);
  if (direct) return direct;
  return {
    pkg: m?.kind === 'digital' ? 'DIP TTL/CMOS' : m?.kind === 'analog' ? 'Analog IC' : 'Module ảo',
    vcc: m?.kind === 'analog' ? '±12V / Nguồn đơn' : '+5V chuẩn TTL',
    role: m ? m.label : typeKey,
    how: 'Linh kiện mô phỏng tương tác thời gian thực trên Mini-Proteus Sandbox.',
    truth: 'Quan sát trạng thái trực tiếp trên bảng chân bên dưới.',
    tips: 'Bấm vào từng chân trên mạch để nối dây; giữ Shift khi chọn nhiều IC để di chuyển cả cụm.',
    pins: {}
  };
}

function phProteusFindWarehouseInfo(typeKey, model) {
  try {
    const code = (model && model.code) ? model.code : typeKey;
    if (!code || ['+5V', 'GND', '+12V', '-12V', 'R_PU', 'R_PD', 'DOT', 'SW_BIT', 'DIP_4B', 'CLK_GEN', 'LED', 'HEX_7S', 'DC_POT', 'DMM_V', 'WAVE_GEN', 'SCOPE_M'].includes(code)) {
      return null;
    }
    const resolveBoxLoc = (p) => {
      if (!p) return '';
      const boxList = (typeof boxes !== 'undefined' && Array.isArray(boxes)) ? boxes : [];
      const bObj = p.boxId ? boxList.find(b => b.id === p.boxId) : null;
      const bName = bObj ? bObj.name : '';
      const loc = String(p.location || '').trim();
      if (bName && loc) return `${bName} (${loc})`;
      return bName || loc || '';
    };
    if (typeof phMatchCodesToWarehouse === 'function') {
      const m = phMatchCodesToWarehouse([code]);
      if (!m || !m.found) return null;
      const locs = Array.from(new Set((m.matchedParts || []).map(resolveBoxLoc).filter(Boolean)));
      return {
        count: m.totalAvailable,
        inBox: m.totalInBox,
        inUse: m.totalInUse,
        variantOnly: !!m.variantOnly,
        partId: m.primaryPart ? m.primaryPart.id : null,
        boxes: locs.join(', ')
      };
    }
    const list = (typeof parts !== 'undefined' && Array.isArray(parts)) ? parts : [];
    if (!list.length) return null;
    const norm = code.toLowerCase().replace(/[^a-z0-9]/g, '');
    const core74 = norm.replace(/^74[a-z]{1,3}(\d+)/, '74$1');
    const matched = list.filter(p => {
      const pName = String(p.name || '').toLowerCase().replace(/[^a-z0-9]/g, '');
      const pCore74 = pName.replace(/^74[a-z]{1,3}(\d+)/, '74$1');
      return pName === norm || (norm.length >= 4 && pName.startsWith(norm)) || (core74.startsWith('74') && core74.length >= 4 && pCore74.startsWith(core74));
    });
    if (!matched.length) return null;
    const totalQty = matched.reduce((s, p) => s + Number(p.qty || 0) + Number(p.inUse || 0), 0);
    const locs = Array.from(new Set(matched.map(resolveBoxLoc).filter(Boolean)));
    return { count: totalQty, partId: matched[0].id, boxes: locs.join(', '), variantOnly: false };
  } catch (_) {
    return null;
  }
}

function phProteusRenderPropChipSvg(node, model, circuit) {
  const leftPins = model.pins.filter(p => p.side === 'L');
  const rightPins = model.pins.filter(p => p.side === 'R');
  const rows = Math.max(leftPins.length, rightPins.length, 2);
  const h = Math.max(96, rows * 24 + 34);
  const w = 260;
  const bx = 56, bw = 148, by = 14, bh = h - 28;

  const drawSide = (pins, isLeft) => pins.map((p, idx) => {
    const py = pins.length === 1 ? (by + bh / 2) : (by + 24 + (idx / (pins.length - 1)) * (bh - 40));
    const pk = `${node.id}:${p.id}`;
    const val = circuit?.pinValues?.[pk];
    const meta = circuit?.pinMeta?.[pk];
    const col = typeof phProteusWireColor === 'function' ? phProteusWireColor(val, meta) : '#94a3b8';
    const x1 = isLeft ? bx - 22 : bx + bw;
    const x2 = isLeft ? bx : bx + bw + 22;
    const tx = isLeft ? bx + 8 : bx + bw - 8;
    const anchor = isLeft ? 'start' : 'end';
    const cx = isLeft ? x1 : x2;
    return `
      <line x1="${x1}" y1="${py.toFixed(1)}" x2="${x2}" y2="${py.toFixed(1)}" stroke="${col}" stroke-width="2.4" stroke-linecap="round"/>
      <circle cx="${cx}" cy="${py.toFixed(1)}" r="4.5" fill="${col}" stroke="#0f172a" stroke-width="1.3"/>
      <text x="${tx}" y="${(py + 3.5).toFixed(1)}" text-anchor="${anchor}" fill="#e2e8f0" font-size="10" font-family="monospace">${phPrEsc(p.label)}</text>
    `;
  }).join('');

  return `
    <svg viewBox="0 0 ${w} ${h}" class="w-full max-w-[270px] mx-auto block">
      <rect x="${bx}" y="${by}" width="${bw}" height="${bh}" rx="10" fill="#0f172a" stroke="#38bdf8" stroke-width="1.8"/>
      <path d="M ${bx + bw / 2 - 12} ${by} A 12 12 0 0 0 ${bx + bw / 2 + 12} ${by}" fill="#020617" stroke="#38bdf8" stroke-width="1.4"/>
      <text x="${bx + bw / 2}" y="${by + 22}" text-anchor="middle" fill="#7dd3fc" font-size="12" font-weight="bold" font-family="monospace">${phPrEsc(model.code)}</text>
      ${drawSide(leftPins, true)}
      ${drawSide(rightPins, false)}
    </svg>
  `;
}

let _phPrOpenPropNodeId = null;

function phProteusClosePropModal() {
  _phPrOpenPropNodeId = null;
  const modal = document.getElementById('phPrPropModal');
  if (modal) modal.classList.add('hidden');
}

function phProteusRenderPropPinRowsHtml(node, model, circuit) {
  return model.pins.map((p, idx) => {
    const pk = `${node.id}:${p.id}`;
    const val = circuit?.pinValues?.[pk];
    const meta = circuit?.pinMeta?.[pk];
    const fmt = typeof phProteusFormatVal === 'function' ? phProteusFormatVal(val, meta) : String(val ?? 'Z');
    const col = typeof phProteusWireColor === 'function' ? phProteusWireColor(val, meta) : '#94a3b8';
    const numMatch = String(p.label || '').match(/\((\d+)\)/);
    const physNum = numMatch ? `#${numMatch[1]}` : `${p.side}${idx + 1}`;
    const dirBadge = p.dir === 'in'
      ? '<span class="px-1.5 py-0.5 rounded bg-sky-950 text-sky-300 border border-sky-500/30 text-[10px] font-mono">IN</span>'
      : p.dir === 'out'
        ? '<span class="px-1.5 py-0.5 rounded bg-emerald-950 text-emerald-300 border border-emerald-500/30 text-[10px] font-mono">OUT</span>'
        : '<span class="px-1.5 py-0.5 rounded bg-amber-950 text-amber-300 border border-amber-500/30 text-[10px] font-mono">BI</span>';
    return `
      <tr class="border-t border-slate-800/80 hover:bg-slate-800/40">
        <td class="py-1.5 px-2 font-mono text-[11px] text-slate-400 whitespace-nowrap">${phPrEsc(physNum)}</td>
        <td class="py-1.5 px-2 font-mono text-xs font-bold text-white whitespace-nowrap">${phPrEsc(p.label)}</td>
        <td class="py-1.5 px-2 whitespace-nowrap">${dirBadge}</td>
        <td class="py-1.5 px-2 font-mono text-[11px] whitespace-nowrap">
          <span class="inline-flex items-center gap-1.5 px-1.5 py-0.5 rounded bg-slate-950 border border-slate-700" style="color:${col}">
            <span class="w-2 h-2 rounded-full inline-block" style="background:${col}"></span>${phPrEsc(fmt)}
          </span>
        </td>
        <td class="py-1.5 px-2 text-[11px] text-slate-300">${phPrEsc(phProteusInferPinDesc(model, p))}</td>
      </tr>
    `;
  }).join('');
}

function phProteusRefreshOpenPropModal() {
  if (!_phPrOpenPropNodeId || typeof document === 'undefined') return;
  const modal = document.getElementById('phPrPropModal');
  if (!modal || modal.classList.contains('hidden')) {
    _phPrOpenPropNodeId = null;
    return;
  }
  const c = typeof phProteusGetCircuit === 'function' ? phProteusGetCircuit() : null;
  if (!c) return;
  const node = c.nodes.find(n => n.id === _phPrOpenPropNodeId);
  if (!node || node.type === 'JUNCTION') {
    phProteusClosePropModal();
    return;
  }
  const model = typeof PH_PROTEUS_MODELS !== 'undefined' ? PH_PROTEUS_MODELS[node.type] : null;
  if (!model) return;
  const noteEl = document.getElementById('phPrPropLiveNote');
  if (noteEl) {
    const note = c.nodeNotes?.[node.id] || '';
    if (note) {
      noteEl.textContent = `Live: ${note}`;
      noteEl.classList.remove('hidden');
    } else {
      noteEl.textContent = '';
      noteEl.classList.add('hidden');
    }
  }
  const svgWrap = document.getElementById('phPrPropChipSvgWrap');
  if (svgWrap) svgWrap.innerHTML = phProteusRenderPropChipSvg(node, model, c);
  const tbody = document.getElementById('phPrPropPinTbody');
  if (tbody) tbody.innerHTML = phProteusRenderPropPinRowsHtml(node, model, c);
}

function phProteusOpenPropModal(nodeId) {
  if (typeof document === 'undefined') return;
  const c = typeof phProteusGetCircuit === 'function' ? phProteusGetCircuit() : null;
  if (!c) return;
  const node = c.nodes.find(n => n.id === nodeId);
  if (!node || node.type === 'JUNCTION') return;
  const model = typeof PH_PROTEUS_MODELS !== 'undefined' ? PH_PROTEUS_MODELS[node.type] : null;
  if (!model) return;
  _phPrOpenPropNodeId = nodeId;

  const doc = phProteusGetDocForType(node.type, model);
  const note = c.nodeNotes?.[node.id] || '';
  const stock = phProteusFindWarehouseInfo(node.type, model);
  const allBps = typeof phGetBlueprints === 'function' ? phGetBlueprints() : [];
  const hasBlueprintPinout = allBps.some(bp => (bp.icProfiles || []).some(ic => ic.id === node.type || ic.code === model.code));
  const isSeqIc = ['74LS161', '74LS173', '74LS193', '74LS195', '74LS74', '74LS76', '74LS90', '74LS373', '74LS374', '74LS595', 'CD4017', 'CD4511'].includes(node.type);

  const kindBadge = model.kind === 'digital'
    ? '<span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-sky-500/20 text-sky-300 border border-sky-400/40">Digital TTL / CMOS</span>'
    : (model.kind === 'analog' || model.kind === 'mixed')
      ? '<span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-violet-500/20 text-violet-300 border border-violet-400/40">Analog &amp; Mixed-Signal</span>'
      : '<span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-500/20 text-amber-300 border border-amber-400/40">Nguồn &amp; Thiết bị đo</span>';

  const pinRows = phProteusRenderPropPinRowsHtml(node, model, c);

  let modal = document.getElementById('phPrPropModal');
  if (!modal) {
    modal = document.createElement('div');
    modal.id = 'phPrPropModal';
    modal.className = 'fixed inset-0 z-50 hidden flex items-center justify-center bg-slate-950/80 backdrop-blur-sm p-3 sm:p-5';
    modal.onclick = (e) => { if (e.target === modal) phProteusClosePropModal(); };
    document.body.appendChild(modal);
  }

  modal.innerHTML = `
    <div class="bg-slate-900 border border-sky-500/40 rounded-2xl shadow-2xl max-w-3xl w-full max-h-[88vh] flex flex-col overflow-hidden" onclick="event.stopPropagation()">
      <!-- Header -->
      <div class="px-5 py-3.5 bg-slate-950/90 border-b border-slate-800 flex items-start justify-between gap-3">
        <div class="min-w-0">
          <div class="flex items-center gap-2 flex-wrap">
            <span class="text-lg font-mono font-extrabold text-sky-300">${phPrEsc(model.code)}</span>
            ${kindBadge}
            <span class="px-2 py-0.5 rounded-full text-[10px] font-mono bg-slate-800 text-slate-300 border border-slate-700">${phPrEsc(doc.pkg)}</span>
            <span id="phPrPropLiveNote" class="${note ? '' : 'hidden '}px-2 py-0.5 rounded-full text-[10px] font-mono bg-emerald-950/70 text-emerald-300 border border-emerald-500/40">${note ? `Live: ${phPrEsc(note)}` : ''}</span>
          </div>
          <p class="text-xs text-slate-300 mt-1">${phPrEsc(model.label)} <span class="text-slate-500 font-mono">(${phPrEsc(node.id)})</span></p>
          <div class="flex flex-wrap items-center gap-2 mt-1.5 text-[11px]">
            <span class="text-amber-300 font-mono">⚡ Nguồn: ${phPrEsc(doc.vcc)}</span>
            ${stock ? `<span class="px-2 py-0.5 rounded bg-emerald-950/60 border border-emerald-500/40 text-emerald-300 font-semibold">📦 Trong kho: ${stock.count} con${stock.variantOnly ? ' (họ tương đương)' : ''}${stock.boxes ? ` • ${phPrEsc(stock.boxes)}` : ''}</span>` : ''}
          </div>
        </div>
        <button type="button" onclick="phProteusClosePropModal()" class="w-8 h-8 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white font-bold text-base shrink-0" title="Đóng (Esc)">✕</button>
      </div>

      <!-- Body -->
      <div class="p-5 overflow-y-auto space-y-4 text-xs">
        <div class="grid grid-cols-1 md:grid-cols-3 gap-4 items-start">
          <div class="md:col-span-2 space-y-3">
            <div class="p-3 rounded-xl bg-slate-950/80 border border-slate-800">
              <div class="text-[11px] font-bold uppercase tracking-wide text-sky-400 mb-1">Chức năng chính</div>
              <p class="text-slate-200 leading-relaxed">${phPrEsc(doc.role)}</p>
            </div>
            <div class="p-3 rounded-xl bg-slate-950/80 border border-slate-800">
              <div class="text-[11px] font-bold uppercase tracking-wide text-emerald-400 mb-1">Nguyên lý &amp; Cách hoạt động</div>
              <p class="text-slate-200 leading-relaxed">${phPrEsc(doc.how)}</p>
            </div>
            <div class="p-3 rounded-xl bg-slate-950/90 border border-cyan-500/30">
              <div class="text-[11px] font-bold uppercase tracking-wide text-cyan-300 mb-1">Bảng chân lý / Công thức</div>
              <pre class="font-mono text-[11px] text-cyan-100 whitespace-pre-wrap leading-relaxed">${phPrEsc(doc.truth)}</pre>
            </div>
          </div>

          <div class="p-3 rounded-xl bg-slate-950/80 border border-slate-800 flex flex-col items-center gap-2">
            <div class="text-[11px] font-bold uppercase tracking-wide text-slate-400">Sơ đồ chân (Live)</div>
            <div id="phPrPropChipSvgWrap" class="w-full">${phProteusRenderPropChipSvg(node, model, c)}</div>
            <div class="text-[10px] text-slate-400 text-center">Màu chân tự động cập nhật theo mức điện áp / logic đang chạy.</div>
          </div>
        </div>

        ${doc.tips ? `
          <div class="p-3 rounded-xl bg-amber-950/25 border border-amber-500/35 text-amber-100">
            <span class="font-bold text-amber-300">💡 Lưu ý thực hành phòng Lab: </span>${phPrEsc(doc.tips)}
          </div>
        ` : ''}

        <!-- Detailed Pinout Table -->
        <div class="rounded-xl bg-slate-950/80 border border-slate-800 overflow-hidden">
          <div class="px-3 py-2 bg-slate-900/90 border-b border-slate-800 flex items-center justify-between">
            <span class="font-bold text-white text-xs">Bảng Pinout &amp; Trạng thái chân (${model.pins.length} chân)</span>
            <span class="text-[10px] text-slate-400 font-mono">Ký hiệu ~ nghĩa là tích cực mức thấp (Active-Low)</span>
          </div>
          <div class="overflow-x-auto">
            <table class="w-full text-left border-collapse">
              <thead class="bg-slate-900/60 text-[10px] uppercase text-slate-400">
                <tr>
                  <th class="py-1.5 px-2">Chân</th>
                  <th class="py-1.5 px-2">Ký hiệu</th>
                  <th class="py-1.5 px-2">Chiều</th>
                  <th class="py-1.5 px-2">Trạng thái Live</th>
                  <th class="py-1.5 px-2">Chức năng chi tiết</th>
                </tr>
              </thead>
              <tbody id="phPrPropPinTbody">${pinRows}</tbody>
            </table>
          </div>
        </div>
      </div>

      <!-- Footer -->
      <div class="px-5 py-3 bg-slate-950/90 border-t border-slate-800 flex flex-wrap items-center justify-between gap-2 text-xs">
        <div class="flex items-center gap-2 flex-wrap">
          <button type="button" onclick="if(typeof phProteusToolbarAction==='function') phProteusToolbarAction('pulseAll')" class="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-bold" title="Bắn 1 xung nhịp toàn mạch và xem chân đổi trạng thái ngay">⚡ Xung CLK ↑</button>
          ${isSeqIc ? `<button type="button" onclick="if(typeof phProteusInspectorAction==='function') phProteusInspectorAction('${phPrEsc(node.id)}','resetReg')" class="px-2.5 py-1.5 rounded-lg bg-amber-600/25 hover:bg-amber-600/40 text-amber-200 border border-amber-500/40 font-mono font-bold">↺ Reset Q = 0</button>` : ''}
          ${hasBlueprintPinout ? `<button type="button" onclick="phProteusClosePropModal();phJumpToIc('${phPrEsc(node.type)}')" class="px-3 py-1.5 rounded-lg bg-violet-600/25 hover:bg-violet-600/40 text-violet-200 border border-violet-500/40 font-semibold">🔍 Mở Sổ Tay Dự Án</button>` : ''}
          ${(stock && typeof openPinoutModal === 'function') ? `<button type="button" onclick="phProteusClosePropModal();openPinoutModal('${phPrEsc(stock.partId)}')" class="px-3 py-1.5 rounded-lg bg-emerald-600/25 hover:bg-emerald-600/40 text-emerald-200 border border-emerald-500/40 font-semibold">📦 Mở Pinout trong Kho</button>` : ''}
        </div>
        <button type="button" onclick="phProteusClosePropModal()" class="px-4 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-500 text-white font-bold">Đóng (Esc)</button>
      </div>
    </div>
  `;

  modal.classList.remove('hidden');
}
