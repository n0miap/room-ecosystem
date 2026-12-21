// =========================================================================
// MODULE: ROOM BRAIN & ANNA WAIFU WORKSPACE (LỘ TRÌNH, ĐIỀU KHIỂN, SƠ ĐỒ, BOM & LỆNH)
// Lưu trữ đồng bộ vào projectWorkspaceState.room_brain (AES-256 Vault + localStorage)
// =========================================================================

window.ROOM_BRAIN_BLUEPRINT = {
  id: 'room_brain',
  title: 'Room Brain & Anna Yanami Waifu',
  subtitle: 'Kiến trúc Hybrid: Mini PC N100 (Não 24/7) + Laptop RTX 5050 (Giọng Anna Tiếng Việt) + Hệ sinh thái ESP32-S3',
  phases: [
    'GĐ 0: Chuẩn bị & Khung hệ thống',
    'GĐ 1: Giọng Anna Yanami (RVC v2 + VieNeu)',
    'GĐ 2: TTS Server & Caching',
    'GĐ 3: Brain Orchestrator (FastAPI + Mosquitto + Gemini)',
    'GĐ 4: Triển khai 24/7 Mini PC N100 & Loa EMEET',
    'GĐ 5: Mở rộng Tương Lai (Hologram S31 & PC 9800X3D)'
  ],
  roadmapTasks: [
    {
      id: '0.1',
      phase: 'GĐ 0: Chuẩn bị & Khung hệ thống',
      title: '0.1 Chốt kiến trúc Hybrid & dựng khung repo room-brain',
      priority: 'P0 - Nền tảng',
      defaultStatus: 'Hoàn thành',
      dod: 'Chuyển hướng từ Pi 5 sang Laptop RTX 5050 + Mini PC N100; có đủ khung FastAPI, Mosquitto, Docker & unit tests.',
      steps: [
        { id: '0.1_1', text: 'Chốt phân vai: Laptop RTX 5050 lo TTS + RVC, Mini PC N100 chạy 24/7 lo Brain + MQTT', defaultDone: true },
        { id: '0.1_2', text: 'Cài PyTorch CUDA 12.8 (cu128) cho Blackwell sm_120 trên .venv và applio/.venv', defaultDone: true },
        { id: '0.1_3', text: 'Dựng khung brain/app/ (main.py, intent_router.py, storage.py) + 3 test core đạt PASS', defaultDone: true }
      ]
    },
    {
      id: '1.1',
      phase: 'GĐ 1: Giọng Anna Yanami (RVC v2 + VieNeu)',
      title: '1.1 Tách & kiểm duyệt bộ giọng Blu-ray Makeine 12 tập',
      priority: 'P0 - Bắt buộc',
      defaultStatus: 'Hoàn thành',
      dod: 'Đạt bộ 396 WAV 48kHz mono sạch BGM/SFX (~29.52 phút), kiểm nghe & cắt thủ công các đoạn xen giọng.',
      steps: [
        { id: '1.1_1', text: 'Parse phụ đề ASS động & lọc solo Anna (tránh commentary, cắt sát câu không overlap)', defaultDone: true },
        { id: '1.1_2', text: 'Chạy GPU BS-Roformer + MelBand De-Reverb + WavLM speaker verification (12 tập Blu-ray)', defaultDone: true },
        { id: '1.1_3', text: 'Kiểm nghe, xóa clip lẫn giọng/SFX & cắt chuẩn ep01_seg0040 (2.40s) -> còn 396 WAVs', defaultDone: true }
      ]
    },
    {
      id: '1.2',
      phase: 'GĐ 1: Giọng Anna Yanami (RVC v2 + VieNeu)',
      title: '1.2 Train song song RVC v2 48kHz (contentvec + spin-v2) & Test A/B',
      priority: 'P0 - Đã xong',
      defaultStatus: 'Hoàn thành',
      dod: 'Hoàn tất 400 epochs cả 2 model, xuất index & chọn được 1 cặp giọng nền VieNeu-TTS + checkpoint mượt nhất.',
      steps: [
        { id: '1.2_1', text: 'Khởi chạy RoomBrainAnnaV2DualTrain (Batch=8, --cache-data-in-gpu, xuất checkpoint mỗi 25e)', defaultDone: true },
        { id: '1.2_2', text: 'Hoàn tất cả 2 model (anna_yanami_v2_cv & anna_yanami_v2_spinv2) + build FAISS .index', defaultDone: true },
        { id: '1.2_3', text: 'Chạy tts_worker/benchmark_anna_v2.py test chéo mốc 200..400e với Trúc Ly / Đoan Trang / Mỹ Duyên', defaultDone: true },
        { id: '1.2_4', text: 'Nghe A/B chọn 1 checkpoint & 1 giọng nền VieNeu chốt cho Anna (cv e250 myduyen)', defaultDone: true }
      ]
    },
    {
      id: '2.1',
      phase: 'GĐ 2: TTS Server & Caching',
      title: '2.1 Nâng cấp TTS Worker chạy nóng trên RTX 5050 (<1s/câu)',
      priority: 'P0 - Đã xong',
      defaultStatus: 'Hoàn thành',
      dod: 'Gọi POST /tts trên server.py trả WAV giọng Anna dưới 1 giây và speak_anna.ps1 dùng pipeline mới.',
      steps: [
        { id: '2.1_1', text: 'Cập nhật cấu hình preset (anna_preset.json) & pipeline VieNeu/Edge-TTS + RVC v2 + .index', defaultDone: true },
        { id: '2.1_2', text: 'Nâng cấp tts_worker/server.py giữ VieNeu-TTS & RVC nóng trên VRAM GPU (/health, /tts, /tuner)', defaultDone: true },
        { id: '2.1_3', text: 'Bổ sung SSD voice cache cho các câu chào / nhắc ngủ / phản hồi nhanh hay lặp lại', defaultDone: true }
      ]
    },
    {
      id: '3.1',
      phase: 'GĐ 3: Brain Orchestrator (FastAPI + Mosquitto + Gemini)',
      title: '3.1 Nối Intent Router cục bộ (<0.5s) & Gemini API nhân cách Anna (VI/JA)',
      priority: 'P1 - Đã xong',
      defaultStatus: 'Hoàn thành',
      dod: 'Ra lệnh nhanh không cần chờ LLM; hỏi đáp dài tự gọi Gemini song ngữ Việt / Nhật + Vietsub.',
      steps: [
        { id: '3.1_1', text: 'Hoàn thiện từ điển lệnh nhanh trong brain/app/intent_router.py (đèn, quạt, cảnh, cảm biến)', defaultDone: true },
        { id: '3.1_2', text: 'Tích hợp Gemini API vào /api/voice/text với nhân cách Anna song ngữ Việt / Nhật + Vietsub', defaultDone: true },
        { id: '3.1_3', text: 'Nối Brain gọi sang TTS Worker (server.py :8090) khi Laptop online và fallback text khi offline', defaultDone: true }
      ]
    },
    {
      id: '3.2',
      phase: 'GĐ 3: Brain Orchestrator (FastAPI + Mosquitto + Gemini)',
      title: '3.2 Kết nối Bedlight ESP32-S3, Sleep Gate & FFT Matrix UDP :12345',
      priority: 'P1 - Quan trọng',
      defaultStatus: 'Đang làm',
      dod: 'Brain điều khiển Bedlight qua LAN/MQTT, tự tắt tiếng theo SleepDetectState & đẩy audio FFT xuống LED Matrix.',
      steps: [
        { id: '3.2_1', text: 'Nối action executor từ Brain sang Bedlight HTTP/MQTT (bật/tắt đèn, dimmer, quạt SSR, đổi scene)', defaultDone: true },
        { id: '3.2_2', text: 'Đồng bộ trạng thái ngủ (SleepDetectState) từ Bedlight để khóa loa tự động ban đêm trừ khẩn cấp', defaultDone: true },
        { id: '3.2_3', text: 'Stream gói 256-sample float qua UDP :12345 sang esp32s3-fft để LED nháy theo giọng Anna', defaultDone: false }
      ]
    },
    {
      id: '4.1',
      phase: 'GĐ 4: Triển khai 24/7 Mini PC N100 & Loa EMEET',
      title: '4.1 Dựng Mini PC N100 chạy 24/7 + Loa Mic EMEET + Cloudflare Tunnel',
      priority: 'P1 - Phần cứng',
      defaultStatus: 'Chưa làm',
      dod: 'Mini PC chạy Docker Compose ổn định cả ngày, nghe Wake Word/Mic EMEET và điều khiển được từ PWA ngoài mạng.',
      steps: [
        { id: '4.1_1', text: 'Mua & cài Ubuntu Server + Docker Engine trên Mini PC T8Plus N100 (16GB/512GB)', defaultDone: false },
        { id: '4.1_2', text: 'Cắm loa mic hội nghị EMEET (M1A / M0 Plus), test thu âm & phát tiếng qua Mosquitto/Brain', defaultDone: false },
        { id: '4.1_3', text: 'Mở Cloudflare Tunnel HTTPS trỏ về Brain để tab PWA "Room Brain & Anna" gọi được từ mọi nơi', defaultDone: false }
      ]
    },
    {
      id: '5.1',
      phase: 'GĐ 5: Mở rộng Tương Lai (Hologram S31 & PC 9800X3D)',
      title: '5.1 Ghép màn hình Hologram S31 & nâng cấp máy trạm (khi có)',
      priority: 'P2 - Tương lai',
      defaultStatus: 'Chưa làm',
      dod: 'Hologram S31 đổi biểu cảm Anna theo tâm trạng câu trả lời; sẵn sàng chuyển TTS sang PC mới nếu lắp.',
      steps: [
        { id: '5.1_1', text: 'Đồng bộ trạng thái cảm xúc từ Room Brain sang aerial-hologram-s31 (ESP32-S31 AIRR)', defaultDone: false },
        { id: '5.1_2', text: 'Chuẩn bị migration chuyển tts_worker sang dàn PC 9800X3D + RTX 5080 nếu nâng cấp về sau', defaultDone: false }
      ]
    }
  ],
  bomItems: [
    {
      id: 'bom_n100',
      batch: 1,
      name: 'Mini PC T8Plus Intel N100 (16GB RAM / 512GB SSD)',
      category: 'Máy chủ 24/7',
      defaultPriceVnd: 3800000,
      qty: 1,
      defaultBought: false,
      owned: false,
      note: 'Chạy Docker FastAPI + Mosquitto + SQLite 24/7 thay cho Pi 5 hỏng'
    },
    {
      id: 'bom_emeet',
      batch: 1,
      name: 'Loa & Mic Hội Nghị USB EMEET M1A / M0 Plus',
      category: 'Âm thanh',
      defaultPriceVnd: 950000,
      qty: 1,
      defaultBought: false,
      owned: false,
      note: 'Thu mic định hướng rõ + loa phát giọng Anna gắn bàn/giường'
    },
    {
      id: 'bom_acc',
      batch: 1,
      name: 'Phụ kiện đấu nối (Dây LAN Cat6, HDMI, giá đỡ/tản nhiệt)',
      category: 'Phụ kiện',
      defaultPriceVnd: 250000,
      qty: 1,
      defaultBought: false,
      owned: false,
      note: 'Cấp mạng dây ổn định cho Mini PC tránh trễ MQTT/UDP'
    },
    {
      id: 'bom_laptop',
      batch: 1,
      name: 'Laptop RTX 5050 8GB VRAM / 16GB RAM',
      category: 'Đã có',
      defaultPriceVnd: 0,
      qty: 1,
      defaultBought: true,
      owned: true,
      note: 'Đã có sẵn — chạy train RVC v2 & TTS Worker (VieNeu + RVC)'
    },
    {
      id: 'bom_bedlight',
      batch: 1,
      name: 'Bedlight Hub ESP32-S3 N16R8 + Radar LD2410C + TFT',
      category: 'Đã có',
      defaultPriceVnd: 0,
      qty: 1,
      defaultBought: true,
      owned: true,
      note: 'Đã có sẵn — host esp32-s3-bedlight.local'
    },
    {
      id: 'bom_fft',
      batch: 1,
      name: 'LED Matrix Node ESP32-S3 + 512 WS2812B (32x16)',
      category: 'Đã có',
      defaultPriceVnd: 0,
      qty: 1,
      defaultBought: true,
      owned: true,
      note: 'Đã có sẵn — nhận UDP :12345 audio visualizer & cảm biến SHT45/SCD40'
    },
    {
      id: 'bom_s31',
      batch: 2,
      name: 'Cụm Hologram Phân Cực aerial-hologram-s31 (ESP32-S31)',
      category: 'Mở rộng Đợt 2',
      defaultPriceVnd: 1500000,
      qty: 1,
      defaultBought: false,
      owned: false,
      note: 'Hiển thị biểu cảm / hoạt ảnh nhân vật Anna nổi AIRR'
    },
    {
      id: 'bom_pc5080',
      batch: 2,
      name: 'Dàn PC Máy Trạm (Ryzen 7 9800X3D + RTX 5080 + 32GB + 1TB)',
      category: 'Mở rộng Đợt 2',
      defaultPriceVnd: 55000000,
      qty: 1,
      defaultBought: false,
      owned: false,
      note: 'Kế hoạch dài hạn: chơi game + gánh TTS/LLM cục bộ siêu mượt thay laptop'
    }
  ],
  commands: [
    {
      id: 'cmd_check_train',
      group: '1. Theo dõi Train RVC v2 (PowerShell)',
      title: 'Kiểm tra trạng thái 1 lần (Task, Log, Checkpoint, GPU)',
      desc: 'Chạy nhanh để biết đang tới model/epoch nào và đã lưu được file .pth nào.',
      code: `$o = "C:\\Projects\\room-ecosystem\\room-brain\\tts_worker\\outputs"\nschtasks /Query /TN RoomBrainAnnaV2DualTrain /FO LIST | Select-String "Status"\nGet-Content -LiteralPath "$o\\rvc_v2_dual.log" -Tail 10\nGet-ChildItem -Path "C:\\Projects\\room-ecosystem\\room-brain\\tts_worker\\applio\\logs\\anna_yanami_v2_*" -File -ErrorAction SilentlyContinue | Where-Object { $_.Extension -in '.pth', '.index' } | Select-Object Name, LastWriteTime\nnvidia-smi --query-gpu=utilization.gpu,memory.used,memory.total,temperature.gpu --format=csv,noheader`
    },
    {
      id: 'cmd_watch_out',
      group: '1. Theo dõi Train RVC v2 (PowerShell)',
      title: 'Đọc bảng thời gian & loss thật từng epoch (cv)',
      desc: 'Lọc sạch dòng null/rác để xem tốc độ từng epoch và chỉ số lowest_value.',
      code: `& "C:\\Projects\\room-ecosystem\\room-brain\\tts_worker\\applio\\.venv\\Scripts\\python.exe" -c "raw=open(r'C:\\Projects\\room-ecosystem\\room-brain\\tts_worker\\outputs\\rvc_v2_anna_yanami_v2_cv_train_400e_out.log','rb').read().replace(b'\\x00',b'').decode('utf-8','replace'); print('\\n'.join([l.strip() for l in raw.splitlines() if 'epoch=' in l][-8:]))"`
    },
    {
      id: 'cmd_benchmark',
      group: '2. Test Giọng Anna & Benchmark A/B',
      title: 'Chạy Benchmark A/B (cv vs spin-v2 x 3 giọng VieNeu-TTS)',
      desc: 'Chạy sau khi cả 2 model train xong để xuất loạt file WAV test các mốc 200..400e.',
      code: `& "C:\\Projects\\room-ecosystem\\room-brain\\tts_worker\\.venv\\Scripts\\python.exe" "C:\\Projects\\room-ecosystem\\room-brain\\tts_worker\\benchmark_anna_v2.py"`
    },
    {
      id: 'cmd_speak',
      group: '2. Test Giọng Anna & Benchmark A/B',
      title: 'Cho Anna nói nhanh 1 câu tiếng Việt (CLI)',
      desc: 'Gọi script speak_anna.ps1 test nhanh câu thoại trực tiếp trên máy.',
      code: `powershell -NoProfile -ExecutionPolicy Bypass -File "C:\\Projects\\room-ecosystem\\room-brain\\tts_worker\\speak_anna.ps1" -Text "Chào mừng chủ nhân về phòng ạ!"`
    },
    {
      id: 'cmd_start_all',
      group: '3. Khởi chạy Server & Tests (room-brain)',
      title: 'Chạy nhanh Brain (:8080) + TTS Worker (:8090) trên Windows',
      desc: 'Launcher 1-click mở cả Anna TTS Worker và Room Brain Orchestrator trên laptop RTX 5050.',
      code: `C:\\Projects\\room-ecosystem\\room-brain\\start_room_brain.bat`
    },
    {
      id: 'cmd_tts_server',
      group: '3. Khởi chạy Server & Tests (room-brain)',
      title: 'Bật Anna TTS Worker FastAPI (:8090)',
      desc: 'Chạy trên Laptop RTX 5050 để giữ model nóng trên VRAM và nhận request từ PWA / Brain.',
      code: `Set-Location -LiteralPath "C:\\Projects\\room-ecosystem\\room-brain\\tts_worker"\n& ".\\.venv\\Scripts\\python.exe" -m uvicorn server:app --host 127.0.0.1 --port 8090`
    },
    {
      id: 'cmd_brain_docker',
      group: '3. Khởi chạy Server & Tests (room-brain)',
      title: 'Khởi chạy Brain + Mosquitto (Docker Compose)',
      desc: 'Dựng FastAPI Orchestrator (:8080) và Mosquitto MQTT (:1883 / :9001).',
      code: `Set-Location -LiteralPath "C:\\Projects\\room-ecosystem\\room-brain"\ndocker compose up -d --build`
    },
    {
      id: 'cmd_unittest',
      group: '3. Khởi chạy Server & Tests (room-brain)',
      title: 'Chạy toàn bộ Unit Test room-brain',
      desc: 'Kiểm tra logic Intent Router, song ngữ VI/JA, SQLite WAL, Quiet Hours và Discord Voice.',
      code: `Set-Location -LiteralPath "C:\\Projects\\room-ecosystem\\room-brain"\n& ".\\tts_worker\\.venv\\Scripts\\python.exe" -m unittest discover -s tests -p "test_*.py" -v`
    }
  ],
  nodes: [
    { id: 'brain', label: 'Room Brain (Laptop / N100)', role: 'FastAPI :8080 • Mosquitto :1883', hw: 'Intent + Gemini VI/JA', accent: 'sky' },
    { id: 'tts', label: 'Laptop RTX 5050 (Anna)', role: 'TTS Worker :8090', hw: 'VieNeu / Nanami + RVC v2', accent: 'rose' },
    { id: 'bedlight', label: 'Bedlight Hub (ESP32-S3)', role: 'esp32-s3-bedlight.local', hw: 'Đèn PWM, Quạt SSR, Radar, LCD', accent: 'cyan' },
    { id: 'fft', label: 'FFT Matrix (ESP32-S3)', role: 'esp32-s3-fft.local • UDP :12345', hw: '512 WS2812B + SHT45 + SCD40', accent: 'emerald' },
    { id: 's31', label: 'Hologram Node (S31)', role: 'Đợt 2 • AIRR Display', hw: 'Biểu cảm Anna nổi 3D', accent: 'violet' }
  ]
};

let rbSubTab = (typeof localStorage !== 'undefined' && localStorage.getItem('ee_rb_active_subtab')) || 'checklist';
let rbPhaseFilter = 'all';
let rbStatusFilter = 'all';
let rbTaskDetailsOpen = {};
let rbRuntime = {
  brainStatus: 'idle',
  brainData: null,
  brainError: '',
  ttsStatus: 'idle',
  ttsData: null,
  ttsError: '',
  lastChatResp: null,
  lastChatError: '',
  chatAudioUrl: '',
  chatAudioAutoplay: false,
  ttsAudioUrl: '',
  ttsAudioInfo: '',
  ttsSpeakError: '',
  ttsAutoplayPending: false,
  chatDraft: '',
  chatEmergency: false,
  chatHistory: [],
  memories: [],
  memoryDraft: '',
  memoryPanelOpen: false,
  ttsDraft: '',
  ttsPreset: 'butler',
  micListening: false,
  micTranscribing: false,
  sendingChat: false,
  sendingTts: false,
  pcTools: null,
  pcToolsError: '',
  pendingApprovals: [],
  inventoryStatus: null,
  syncingInventory: false,
  pcWhitelistOpen: false,
  approvingId: ''
};
let _rbSaveTimer = null;
let _rbAutoSyncTimer = null;
let _rbApprovalPollTimer = null;
let _rbAutoSyncedOnPing = false;
let _rbChatSeq = 0;
let _rbHistorySeq = 0;
let _rbLastChatLen = 0;
let _rbMicSeq = 0;
let _rbSpeechRec = null;
let _rbMediaRecorder = null;
let _rbMicStream = null;
let _rbMicTimer = null;

function rbGetToken() {
  if (typeof localStorage === 'undefined') return '';
  try { return localStorage.getItem('ee_room_brain_token') || ''; } catch (_) { return ''; }
}

function rbSetToken(val) {
  if (typeof localStorage === 'undefined') return;
  const clean = String(val ?? '').trim();
  try {
    if (clean) localStorage.setItem('ee_room_brain_token', clean);
    else localStorage.removeItem('ee_room_brain_token');
  } catch (_) {}
}

function rbCleanupMicResources() {
  if (_rbMicTimer) {
    clearTimeout(_rbMicTimer);
    _rbMicTimer = null;
  }
  if (_rbSpeechRec) {
    const rec = _rbSpeechRec;
    _rbSpeechRec = null;
    try { rec.abort(); } catch (_) {}
  }
  if (_rbMediaRecorder) {
    const mr = _rbMediaRecorder;
    _rbMediaRecorder = null;
    try {
      if (mr.state !== 'inactive') mr.stop();
    } catch (_) {}
  }
  if (_rbMicStream) {
    try { _rbMicStream.getTracks().forEach((t) => t.stop()); } catch (_) {}
    _rbMicStream = null;
  }
}

function rbResetSessionCache() {
  _rbMicSeq += 1;
  _rbLastChatLen = 0;
  _rbAutoSyncedOnPing = false;
  if (_rbAutoSyncTimer) {
    clearTimeout(_rbAutoSyncTimer);
    _rbAutoSyncTimer = null;
  }
  if (_rbApprovalPollTimer) {
    clearInterval(_rbApprovalPollTimer);
    _rbApprovalPollTimer = null;
  }
  rbCleanupMicResources();
  if (typeof URL !== 'undefined' && URL.revokeObjectURL) {
    if (rbRuntime.ttsAudioUrl) {
      try { URL.revokeObjectURL(rbRuntime.ttsAudioUrl); } catch (_) {}
    }
    if (rbRuntime.chatAudioUrl) {
      try { URL.revokeObjectURL(rbRuntime.chatAudioUrl); } catch (_) {}
    }
  }
  rbRuntime = {
    brainStatus: 'idle',
    brainData: null,
    brainError: '',
    ttsStatus: 'idle',
    ttsData: null,
    ttsError: '',
    lastChatResp: null,
    lastChatError: '',
    chatAudioUrl: '',
    chatAudioAutoplay: false,
    ttsAudioUrl: '',
    ttsAudioInfo: '',
    ttsSpeakError: '',
    ttsAutoplayPending: false,
    chatDraft: '',
    chatEmergency: false,
    chatHistory: [],
    memories: [],
    memoryDraft: '',
    memoryPanelOpen: false,
    ttsDraft: '',
    ttsPreset: 'butler',
    micListening: false,
    micTranscribing: false,
    sendingChat: false,
    sendingTts: false,
    pcTools: null,
    pcToolsError: '',
    pendingApprovals: [],
    inventoryStatus: null,
    syncingInventory: false,
    pcWhitelistOpen: false,
    approvingId: ''
  };
}

function rbEsc(str) {
  if (typeof escapeHtml === 'function') return escapeHtml(str);
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function rbSafeHttpUrl(url) {
  const s = String(url ?? '').trim();
  return /^https?:\/\//i.test(s) ? s : '';
}

function rbFormatVnd(amount) {
  const n = Math.round(Number(amount) || 0);
  if (n <= 0) return '0 đ';
  return n.toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.') + ' đ';
}

function rbInspectEndpointUrl(rawUrl, pageProtocol) {
  const trimmed = String(rawUrl ?? '').trim().replace(/\/+$/, '');
  if (!trimmed) {
    return { valid: false, empty: true, normalized: '', mixedContent: false, isLocal: false, reason: 'Chưa nhập URL' };
  }
  let parsed;
  try {
    parsed = new URL(trimmed);
  } catch (_) {
    return { valid: false, empty: false, normalized: '', mixedContent: false, isLocal: false, reason: 'URL không đúng định dạng (cần http:// hoặc https://)' };
  }
  const proto = String(parsed.protocol || '').toLowerCase();
  if (proto !== 'http:' && proto !== 'https:') {
    return { valid: false, empty: false, normalized: '', mixedContent: false, isLocal: false, reason: 'Chỉ chấp nhận giao thức http:// hoặc https://' };
  }
  const host = String(parsed.hostname || '').toLowerCase();
  const isLocal = host === 'localhost' || host === '127.0.0.1' || host === '[::1]';
  const curProto = String(
    pageProtocol || (typeof window !== 'undefined' && window.location ? window.location.protocol : 'https:')
  ).toLowerCase();
  const mixedContent = curProto === 'https:' && proto === 'http:' && !isLocal;
  const normalized = parsed.origin + (parsed.pathname === '/' ? '' : parsed.pathname.replace(/\/+$/, ''));
  return {
    valid: true,
    empty: false,
    normalized,
    mixedContent,
    isLocal,
    reason: mixedContent ? 'Trang đang chạy HTTPS nên trình duyệt sẽ chặn gọi http:// LAN; hãy dùng Cloudflare Tunnel HTTPS hoặc mở qua localhost.' : ''
  };
}

function rbCloneDefaultBom() {
  return (window.ROOM_BRAIN_BLUEPRINT.bomItems || []).map((b) => ({
    id: b.id,
    batch: Number(b.batch) === 2 ? 2 : 1,
    name: b.name,
    category: b.category || '',
    defaultPriceVnd: Number(b.defaultPriceVnd) || 0,
    priceVnd: Number(b.defaultPriceVnd) || 0,
    qty: Math.max(1, Number(b.qty) || 1),
    bought: !!b.defaultBought,
    owned: !!b.owned,
    isCustom: false,
    note: b.note || ''
  }));
}

function rbGetState() {
  if (typeof projectWorkspaceState === 'undefined' || !projectWorkspaceState || typeof projectWorkspaceState !== 'object') {
    if (typeof window !== 'undefined') window.projectWorkspaceState = {};
  }
  const root = (typeof projectWorkspaceState !== 'undefined' && projectWorkspaceState)
    ? projectWorkspaceState
    : (window.projectWorkspaceState = {});

  const bp = window.ROOM_BRAIN_BLUEPRINT;
  if (!root[bp.id] || typeof root[bp.id] !== 'object') {
    const taskStatus = {};
    const stepChecks = {};
    const taskNotes = {};
    (bp.roadmapTasks || []).forEach((t) => {
      taskStatus[t.id] = t.defaultStatus || 'Chưa làm';
      taskNotes[t.id] = '';
      (t.steps || []).forEach((s) => { stepChecks[s.id] = !!s.defaultDone; });
    });
    root[bp.id] = {
      taskStatus,
      stepChecks,
      taskNotes,
      customTasks: [],
      bomItems: rbCloneDefaultBom(),
      config: {
        brainUrl: 'http://localhost:8080',
        ttsUrl: 'http://localhost:8090',
        annaLang: 'vi',
        micAutoSend: false,
        autoSyncInventory: true,
        modelMode: 'auto'
      }
    };
  }

  const st = root[bp.id];
  if (!st.taskStatus || typeof st.taskStatus !== 'object') st.taskStatus = {};
  if (!st.stepChecks || typeof st.stepChecks !== 'object') st.stepChecks = {};
  if (!st.taskNotes || typeof st.taskNotes !== 'object') st.taskNotes = {};
  if (!Array.isArray(st.customTasks)) st.customTasks = [];
  if (!Array.isArray(st.bomItems) || st.bomItems.length === 0) st.bomItems = rbCloneDefaultBom();
  if (!st.config || typeof st.config !== 'object') st.config = {};
  if (typeof st.config.brainUrl !== 'string' || !st.config.brainUrl.trim()) st.config.brainUrl = 'http://localhost:8080';
  else if (st.config.brainUrl.trim() === 'http://localhost:8000') st.config.brainUrl = 'http://localhost:8080';
  else if (st.config.brainUrl.trim() === 'http://127.0.0.1:8000') st.config.brainUrl = 'http://127.0.0.1:8080';
  if (typeof st.config.ttsUrl !== 'string' || !st.config.ttsUrl.trim()) st.config.ttsUrl = 'http://localhost:8090';
  else if (st.config.ttsUrl.trim() === 'http://localhost:8001') st.config.ttsUrl = 'http://localhost:8090';
  else if (st.config.ttsUrl.trim() === 'http://127.0.0.1:8001') st.config.ttsUrl = 'http://127.0.0.1:8090';
  st.config.annaLang = st.config.annaLang === 'ja' ? 'ja' : 'vi';
  st.config.micAutoSend = !!st.config.micAutoSend;
  st.config.autoSyncInventory = st.config.autoSyncInventory !== false;
  st.config.modelMode = (st.config.modelMode === 'fast' || st.config.modelMode === 'smart') ? st.config.modelMode : 'auto';
  if (Object.prototype.hasOwnProperty.call(st.config, 'token')) {
    const legacyTok = String(st.config.token || '').trim();
    if (legacyTok && !rbGetToken()) rbSetToken(legacyTok);
    delete st.config.token;
  }

  // Ensure any newly added blueprint tasks exist cleanly without overwriting saved progress
  (bp.roadmapTasks || []).forEach((t) => {
    if (!st.taskStatus[t.id]) st.taskStatus[t.id] = t.defaultStatus || 'Chưa làm';
    if (typeof st.taskNotes[t.id] !== 'string') st.taskNotes[t.id] = '';
    (t.steps || []).forEach((s) => {
      if (typeof st.stepChecks[s.id] !== 'boolean') st.stepChecks[s.id] = !!s.defaultDone;
    });
  });

  // Ensure newly added default BOM items appear cleanly
  const existingBomIds = new Set(st.bomItems.map((x) => x.id));
  rbCloneDefaultBom().forEach((defItem) => {
    if (!existingBomIds.has(defItem.id)) st.bomItems.push(defItem);
  });

  return st;
}

function rbPersistState(debounced = false) {
  const root = (typeof projectWorkspaceState !== 'undefined' && projectWorkspaceState)
    ? projectWorkspaceState
    : (typeof window !== 'undefined' ? window.projectWorkspaceState : null);
  if (root && typeof localStorage !== 'undefined') {
    try { localStorage.setItem('ee_project_workspace_state', JSON.stringify(root)); } catch (_) {}
  }
  rbUpdateHeaderBadge();
  if (debounced) {
    clearTimeout(_rbSaveTimer);
    _rbSaveTimer = setTimeout(() => {
      if (typeof saveData === 'function') saveData();
    }, 550);
  } else if (typeof saveData === 'function') {
    saveData();
  }
}

function rbComputeProgress(state = rbGetState()) {
  const bp = window.ROOM_BRAIN_BLUEPRINT;
  const tasks = bp.roadmapTasks || [];
  const customTasks = Array.isArray(state.customTasks) ? state.customTasks : [];

  let totalTasks = tasks.length + customTasks.length;
  let doneTasks = 0;
  let inProgressTasks = 0;
  let totalSteps = 0;
  let doneSteps = 0;

  const phaseMap = {};
  (bp.phases || []).forEach((p) => {
    phaseMap[p] = { phase: p, doneTasks: 0, totalTasks: 0, doneSteps: 0, totalSteps: 0 };
  });

  tasks.forEach((t) => {
    const status = state.taskStatus?.[t.id] || t.defaultStatus || 'Chưa làm';
    if (status === 'Hoàn thành') doneTasks += 1;
    else if (status === 'Đang làm') inProgressTasks += 1;

    if (!phaseMap[t.phase]) phaseMap[t.phase] = { phase: t.phase, doneTasks: 0, totalTasks: 0, doneSteps: 0, totalSteps: 0 };
    phaseMap[t.phase].totalTasks += 1;
    if (status === 'Hoàn thành') phaseMap[t.phase].doneTasks += 1;

    (t.steps || []).forEach((s) => {
      totalSteps += 1;
      phaseMap[t.phase].totalSteps += 1;
      if (state.stepChecks?.[s.id]) {
        doneSteps += 1;
        phaseMap[t.phase].doneSteps += 1;
      }
    });
  });

  customTasks.forEach((ct) => {
    const phase = ct.phase || bp.phases[0];
    if (!phaseMap[phase]) phaseMap[phase] = { phase, doneTasks: 0, totalTasks: 0, doneSteps: 0, totalSteps: 0 };
    phaseMap[phase].totalTasks += 1;
    phaseMap[phase].totalSteps += 1;
    totalSteps += 1;
    if (ct.done) {
      doneTasks += 1;
      doneSteps += 1;
      phaseMap[phase].doneTasks += 1;
      phaseMap[phase].doneSteps += 1;
    }
  });

  const pct = totalSteps > 0 ? Math.round((doneSteps / totalSteps) * 100) : (totalTasks > 0 ? Math.round((doneTasks / totalTasks) * 100) : 0);
  return {
    totalTasks,
    doneTasks,
    inProgressTasks,
    totalSteps,
    doneSteps,
    pct,
    byPhase: Object.values(phaseMap)
  };
}

function rbComputeBomTotals(state = rbGetState()) {
  const mk = () => ({ count: 0, toBuyCount: 0, boughtCount: 0, ownedCount: 0, toBuyTotal: 0, spent: 0, remaining: 0 });
  const batch1 = mk();
  const batch2 = mk();

  (state.bomItems || []).forEach((item) => {
    const b = Number(item.batch) === 2 ? batch2 : batch1;
    const qty = Math.max(1, Number(item.qty) || 1);
    const price = Math.max(0, Number(item.priceVnd) || 0);
    const lineTotal = price * qty;
    b.count += 1;
    if (item.owned) {
      b.ownedCount += 1;
      return;
    }
    b.toBuyCount += 1;
    b.toBuyTotal += lineTotal;
    if (item.bought) {
      b.boughtCount += 1;
      b.spent += lineTotal;
    } else {
      b.remaining += lineTotal;
    }
  });

  return {
    batch1,
    batch2,
    grandToBuyTotal: batch1.toBuyTotal + batch2.toBuyTotal,
    grandSpent: batch1.spent + batch2.spent,
    grandRemaining: batch1.remaining + batch2.remaining
  };
}

function rbBuildMarkdownReport(state = rbGetState()) {
  const bp = window.ROOM_BRAIN_BLUEPRINT;
  const prog = rbComputeProgress(state);
  const bom = rbComputeBomTotals(state);
  const lines = [];
  lines.push(`# ${bp.title}`);
  lines.push(`- **Tiến độ tổng**: ${prog.doneSteps}/${prog.totalSteps} bước (${prog.pct}%) • ${prog.doneTasks}/${prog.totalTasks} hạng mục`);
  lines.push(`- **Ngân sách Đợt 1 (Thiết yếu)**: Đã chi ${rbFormatVnd(bom.batch1.spent)} / ${rbFormatVnd(bom.batch1.toBuyTotal)} (Còn lại: ${rbFormatVnd(bom.batch1.remaining)})`);
  lines.push(`- **Ngân sách Đợt 2 (Mở rộng)**: Dự kiến ${rbFormatVnd(bom.batch2.toBuyTotal)}`);
  lines.push('');
  lines.push('## Lộ trình theo từng bước');
  (bp.roadmapTasks || []).forEach((t) => {
    const st = state.taskStatus?.[t.id] || t.defaultStatus || 'Chưa làm';
    const note = String(state.taskNotes?.[t.id] || '').trim();
    lines.push(`### [${st}] ${t.title}`);
    (t.steps || []).forEach((s) => {
      const mark = state.stepChecks?.[s.id] ? 'x' : ' ';
      lines.push(`- [${mark}] ${s.text}`);
    });
    if (note) lines.push(`> Ghi chú: ${note}`);
    lines.push('');
  });
  if ((state.customTasks || []).length > 0) {
    lines.push('## Việc tự thêm');
    state.customTasks.forEach((ct) => {
      lines.push(`- [${ct.done ? 'x' : ' '}] (${ct.phase || 'Chung'}) ${ct.text}`);
    });
    lines.push('');
  }
  lines.push('## Bảng mua sắm (Đợt 1)');
  (state.bomItems || []).filter((it) => Number(it.batch) === 1 && !it.owned).forEach((it) => {
    lines.push(`- [${it.bought ? 'x' : ' '}] ${it.name} — ${rbFormatVnd((Number(it.priceVnd) || 0) * (Number(it.qty) || 1))}`);
  });
  return lines.join('\n');
}

function rbShowToast(msg) {
  if (typeof phShowToast === 'function') {
    phShowToast(msg);
    return;
  }
  if (typeof showKdbToast === 'function') {
    showKdbToast(msg);
    return;
  }
  if (typeof document === 'undefined' || !document.body) return;
  let el = document.getElementById('rbTransientToast');
  if (!el) {
    el = document.createElement('div');
    el.id = 'rbTransientToast';
    el.className = 'fixed bottom-5 right-5 z-[90] max-w-sm px-4 py-2.5 rounded-xl bg-slate-900/95 border border-rose-500/50 text-rose-200 text-xs font-semibold shadow-2xl backdrop-blur';
    document.body.appendChild(el);
  }
  el.textContent = String(msg || '');
  el.style.display = 'block';
  setTimeout(() => { if (el) el.style.display = 'none'; }, 3000);
}

function rbUpdateHeaderBadge() {
  const prog = rbComputeProgress(rbGetState());
  if (typeof localStorage !== 'undefined') {
    try { localStorage.setItem('ee_rb_progress_pct', String(prog.pct)); } catch (_) {}
  }
  if (typeof document === 'undefined') return;
  const badge = document.getElementById('rbHeaderBadge');
  if (!badge) return;
  badge.textContent = `${prog.pct}%`;
  badge.classList.remove('hidden');
}

function rbSelectSubTab(tabId) {
  const allowed = ['checklist', 'control', 'arch', 'bom', 'commands'];
  rbSubTab = allowed.includes(tabId) ? tabId : 'checklist';
  if (typeof localStorage !== 'undefined') {
    try { localStorage.setItem('ee_rb_active_subtab', rbSubTab); } catch (_) {}
  }
  renderRoomBrainWorkspace();
}

function rbStatusBadgeClass(status) {
  if (status === 'Hoàn thành') return 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40';
  if (status === 'Đang làm') return 'bg-amber-500/15 text-amber-300 border-amber-500/40';
  if (status === 'Tạm dừng') return 'bg-rose-500/15 text-rose-300 border-rose-500/40';
  return 'bg-slate-800 text-slate-300 border-slate-700';
}

function rbRenderChecklistTab(st, prog) {
  const bp = window.ROOM_BRAIN_BLUEPRINT;
  const phaseOpts = ['all', ...(bp.phases || [])].map((p) => (
    `<option value="${rbEsc(p)}" ${rbPhaseFilter === p ? 'selected' : ''}>${p === 'all' ? 'Tất cả giai đoạn' : rbEsc(p)}</option>`
  )).join('');

  const statusOpts = ['all', 'Chưa làm', 'Đang làm', 'Hoàn thành', 'Tạm dừng'].map((s) => (
    `<option value="${rbEsc(s)}" ${rbStatusFilter === s ? 'selected' : ''}>${s === 'all' ? 'Mọi trạng thái' : rbEsc(s)}</option>`
  )).join('');

  const phaseChips = prog.byPhase.map((ph) => {
    const pct = ph.totalSteps > 0 ? Math.round((ph.doneSteps / ph.totalSteps) * 100) : 0;
    const isSel = rbPhaseFilter === ph.phase;
    return `
      <button type="button" data-phase="${rbEsc(ph.phase)}" onclick="rbSetPhaseFilter(this.dataset.phase)"
        class="text-left p-2.5 rounded-xl border transition ${isSel ? 'bg-rose-500/15 border-rose-500/50 text-white' : 'bg-slate-900/70 border-slate-800 hover:border-slate-700 text-slate-300'}">
        <div class="flex items-center justify-between gap-2 text-[11px] font-semibold">
          <span class="truncate">${rbEsc(ph.phase)}</span>
          <span class="font-mono text-rose-300 shrink-0">${ph.doneSteps}/${ph.totalSteps}</span>
        </div>
        <div class="mt-1.5 h-1.5 rounded-full bg-slate-800 overflow-hidden">
          <div class="h-full rounded-full ${pct === 100 ? 'bg-emerald-500' : 'bg-rose-500'}" style="width:${pct}%"></div>
        </div>
      </button>
    `;
  }).join('');

  const filteredTasks = (bp.roadmapTasks || []).filter((t) => {
    if (rbPhaseFilter !== 'all' && t.phase !== rbPhaseFilter) return false;
    const curSt = st.taskStatus?.[t.id] || t.defaultStatus || 'Chưa làm';
    if (rbStatusFilter !== 'all' && curSt !== rbStatusFilter) return false;
    return true;
  });

  const tasksHtml = filteredTasks.length === 0
    ? '<div class="p-6 text-center text-xs text-slate-400 bg-slate-900/60 border border-slate-800 rounded-xl">Không có hạng mục nào khớp bộ lọc hiện tại.</div>'
    : filteredTasks.map((t) => {
      const curSt = st.taskStatus?.[t.id] || t.defaultStatus || 'Chưa làm';
      const steps = t.steps || [];
      const doneCnt = steps.filter((s) => !!st.stepChecks?.[s.id]).length;
      const isOpen = rbTaskDetailsOpen[t.id] !== undefined ? !!rbTaskDetailsOpen[t.id] : (curSt === 'Đang làm' || curSt === 'Chưa làm');
      const noteVal = st.taskNotes?.[t.id] || '';
      const stepsHtml = steps.map((s) => {
        const checked = !!st.stepChecks?.[s.id];
        return `
          <label class="flex items-start gap-2.5 p-2 rounded-lg border cursor-pointer transition ${checked ? 'bg-emerald-950/20 border-emerald-500/30 text-slate-400' : 'bg-slate-950/60 border-slate-800 hover:border-slate-700 text-slate-200'}">
            <input type="checkbox" data-task-id="${rbEsc(t.id)}" data-step-id="${rbEsc(s.id)}" onchange="rbToggleStep(this.dataset.taskId, this.dataset.stepId, this.checked)" ${checked ? 'checked' : ''} class="mt-0.5 accent-rose-500 w-4 h-4 shrink-0">
            <span class="text-xs leading-relaxed ${checked ? 'line-through' : ''}">${rbEsc(s.text)}</span>
          </label>
        `;
      }).join('');

      const statusSelHtml = ['Chưa làm', 'Đang làm', 'Hoàn thành', 'Tạm dừng'].map((opt) => (
        `<option value="${rbEsc(opt)}" ${curSt === opt ? 'selected' : ''}>${rbEsc(opt)}</option>`
      )).join('');

      return `
        <div class="bg-slate-900/85 border ${curSt === 'Đang làm' ? 'border-amber-500/40' : curSt === 'Hoàn thành' ? 'border-emerald-500/30' : 'border-slate-800'} rounded-2xl p-3.5 flex flex-col gap-2.5">
          <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <button type="button" data-task-id="${rbEsc(t.id)}" onclick="rbToggleTaskAccordion(this.dataset.taskId)" class="text-left flex items-center gap-2 min-w-0">
              <i data-lucide="${isOpen ? 'chevron-down' : 'chevron-right'}" class="w-4 h-4 text-slate-400 shrink-0"></i>
              <div class="min-w-0">
                <div class="flex items-center gap-2 flex-wrap">
                  <span class="text-[10px] font-mono px-2 py-0.5 rounded-full bg-slate-800 text-slate-300 border border-slate-700">${rbEsc(t.phase)}</span>
                  <span class="text-[10px] font-mono px-2 py-0.5 rounded-full border ${rbStatusBadgeClass(curSt)}">${doneCnt}/${steps.length} bước</span>
                </div>
                <h4 class="font-bold text-sm text-white mt-1">${rbEsc(t.title)}</h4>
              </div>
            </button>
            <div class="flex items-center gap-2 shrink-0">
              <select data-task-id="${rbEsc(t.id)}" onchange="rbSetTaskStatus(this.dataset.taskId, this.value)" aria-label="Trạng thái ${rbEsc(t.title)}"
                class="bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-slate-200 focus:border-rose-500 focus:outline-none">
                ${statusSelHtml}
              </select>
            </div>
          </div>
          ${isOpen ? `
            <p class="text-[11px] text-slate-400 bg-slate-950/60 border border-slate-800/80 rounded-lg px-3 py-1.5">
              <span class="text-rose-300 font-semibold">Tiêu chí xong (DoD):</span> ${rbEsc(t.dod)}
            </p>
            <div class="grid grid-cols-1 gap-1.5">${stepsHtml}</div>
            <div class="pt-1">
              <input type="text" data-task-id="${rbEsc(t.id)}" value="${rbEsc(noteVal)}" oninput="rbUpdateTaskNote(this.dataset.taskId, this.value)"
                placeholder="Ghi chú riêng (VD: chọn checkpoint 250e, cổng COM, link Shopee...)"
                class="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-1.5 text-xs text-slate-200 placeholder-slate-500 focus:border-rose-500 focus:outline-none">
            </div>
          ` : ''}
        </div>
      `;
    }).join('');

  const customList = (st.customTasks || []).filter((ct) => {
    if (rbPhaseFilter !== 'all' && ct.phase !== rbPhaseFilter) return false;
    if (rbStatusFilter === 'Hoàn thành' && !ct.done) return false;
    if (rbStatusFilter === 'Chưa làm' && ct.done) return false;
    return true;
  });

  const customHtml = customList.map((ct) => `
    <div class="flex items-center justify-between gap-2 p-2.5 rounded-xl border ${ct.done ? 'bg-emerald-950/20 border-emerald-500/30 text-slate-400' : 'bg-slate-950/70 border-slate-800 text-slate-200'}">
      <label class="flex items-center gap-2.5 flex-1 min-w-0 cursor-pointer">
        <input type="checkbox" data-custom-id="${rbEsc(ct.id)}" onchange="rbToggleCustomTask(this.dataset.customId, this.checked)" ${ct.done ? 'checked' : ''} class="accent-rose-500 w-4 h-4 shrink-0">
        <span class="text-xs truncate ${ct.done ? 'line-through' : ''}">${rbEsc(ct.text)}</span>
        <span class="text-[10px] font-mono px-1.5 py-0.5 rounded bg-slate-800 text-slate-400 shrink-0 hidden sm:inline">${rbEsc(ct.phase || '')}</span>
      </label>
      <button type="button" data-custom-id="${rbEsc(ct.id)}" onclick="rbDeleteCustomTask(this.dataset.customId)" class="p-1 rounded hover:bg-rose-500/20 text-slate-400 hover:text-rose-300" title="Xóa việc tự thêm">
        <i data-lucide="trash-2" class="w-3.5 h-3.5"></i>
      </button>
    </div>
  `).join('');

  const customPhaseOpts = (bp.phases || []).map((p) => `<option value="${rbEsc(p)}">${rbEsc(p)}</option>`).join('');

  return `
    <div class="flex flex-col gap-4">
      <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">${phaseChips}</div>

      <div class="bg-slate-900/80 border border-slate-800 rounded-xl p-3 flex flex-wrap items-center justify-between gap-2">
        <div class="flex flex-wrap items-center gap-2">
          <select onchange="rbSetPhaseFilter(this.value)" class="bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-slate-200 focus:border-rose-500 focus:outline-none">
            ${phaseOpts}
          </select>
          <select onchange="rbSetStatusFilter(this.value)" class="bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-slate-200 focus:border-rose-500 focus:outline-none">
            ${statusOpts}
          </select>
        </div>
        <div class="flex items-center gap-2">
          <button type="button" onclick="rbCopyMarkdownReport()" class="px-3 py-1.5 rounded-lg bg-emerald-600/20 hover:bg-emerald-600/30 text-emerald-300 border border-emerald-500/35 text-xs font-semibold flex items-center gap-1.5 transition">
            <i data-lucide="copy" class="w-3.5 h-3.5"></i> Copy Báo Cáo
          </button>
          <button type="button" onclick="rbResetDefaults()" class="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700 text-xs font-medium transition">
            Khôi phục mặc định
          </button>
        </div>
      </div>

      <div class="flex flex-col gap-3">${tasksHtml}</div>

      <div class="bg-slate-900/80 border border-slate-800 rounded-2xl p-4 flex flex-col gap-3">
        <h4 class="text-xs font-bold uppercase tracking-wider text-rose-300 flex items-center gap-1.5">
          <i data-lucide="plus-circle" class="w-4 h-4"></i> Việc tự thêm (${(st.customTasks || []).length})
        </h4>
        <form onsubmit="rbAddCustomTask(event)" class="flex flex-col sm:flex-row gap-2">
          <input id="rbCustomTaskInput" type="text" required placeholder="Thêm việc cần làm (VD: Test mic EMEET ở khoảng cách 2m)..."
            class="flex-1 bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-xs text-white placeholder-slate-500 focus:border-rose-500 focus:outline-none">
          <select id="rbCustomTaskPhase" class="bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-2 text-xs text-slate-200 focus:border-rose-500 focus:outline-none">
            ${customPhaseOpts}
          </select>
          <button type="submit" class="px-3.5 py-2 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-xs font-semibold transition shrink-0">
            + Thêm việc
          </button>
        </form>
        ${customHtml ? `<div class="flex flex-col gap-1.5">${customHtml}</div>` : '<p class="text-[11px] text-slate-500">Chưa có việc tự thêm.</p>'}
      </div>
    </div>
  `;
}

function rbBuildPendingApprovalsHtml() {
  const pendingApprovals = Array.isArray(rbRuntime.pendingApprovals) ? rbRuntime.pendingApprovals : [];
  if (pendingApprovals.length === 0) return '';
  return `
    <div class="bg-amber-950/40 border border-amber-400/60 rounded-2xl p-4 flex flex-col gap-2.5">
      <div class="flex items-center justify-between gap-2 flex-wrap">
        <span class="text-xs font-bold uppercase tracking-wider text-amber-200 flex items-center gap-1.5">
          <i data-lucide="shield-alert" class="w-4 h-4"></i> Lệnh PC nhạy cảm đang chờ bạn duyệt (${pendingApprovals.length})
        </span>
        <span class="text-[10px] text-amber-200/80">Chỉ thực thi khi bấm nút trên PWA (không duyệt bằng giọng nói).</span>
      </div>
      <div class="flex flex-col gap-2">
        ${pendingApprovals.map((ap) => {
          const isBusy = rbRuntime.approvingId === ap.id;
          return `
          <div class="bg-slate-950/80 border border-amber-500/40 rounded-xl p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
            <div class="min-w-0">
              <div class="flex items-center gap-2 flex-wrap">
                <span class="text-xs font-bold text-white">${rbEsc(ap.label || ap.action || '')}</span>
                <span class="text-[10px] font-mono px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-200 border border-amber-500/40">${rbEsc(ap.action || '')}</span>
                <span class="text-[10px] font-mono text-amber-300">Còn ${rbEsc(ap.expires_in_sec ?? 60)}s</span>
              </div>
              <p class="text-[11px] text-slate-300 mt-0.5 break-words">${rbEsc(ap.details || '')}</p>
            </div>
            <div class="flex items-center gap-2 shrink-0">
              <button type="button" data-ap-id="${rbEsc(ap.id || '')}" ${isBusy ? 'disabled' : ''} onclick="rbApprovePendingAction(this.dataset.apId)" class="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-xs font-semibold transition">
                ${isBusy ? 'Đang chạy...' : '✓ Duyệt & Chạy'}
              </button>
              <button type="button" data-ap-id="${rbEsc(ap.id || '')}" ${isBusy ? 'disabled' : ''} onclick="rbRejectPendingAction(this.dataset.apId)" class="px-3 py-1.5 rounded-lg bg-rose-950/60 hover:bg-rose-900/70 disabled:opacity-50 border border-rose-500/50 text-rose-200 text-xs font-semibold transition">
                ✕ Hủy
              </button>
            </div>
          </div>
          `;
        }).join('')}
      </div>
    </div>
  `;
}

function rbPatchPendingApprovalsHost() {
  if (typeof document === 'undefined') return false;
  const host = document.getElementById('rbPendingApprovalsHost');
  if (!host) return false;
  host.innerHTML = rbBuildPendingApprovalsHtml();
  if (typeof lucide !== 'undefined' && typeof lucide.createIcons === 'function') {
    try { lucide.createIcons({ nodes: [host] }); } catch (_) {}
  }
  return true;
}

function rbRenderControlTab(st) {
  const cfg = st.config || {};
  const proto = typeof window !== 'undefined' && window.location ? window.location.protocol : 'https:';
  const brainCheck = rbInspectEndpointUrl(cfg.brainUrl, proto);
  const ttsCheck = rbInspectEndpointUrl(cfg.ttsUrl, proto);

  const bedStatus = (typeof blLastStatus !== 'undefined' && blLastStatus) ? blLastStatus : null;
  const bedOnline = !!bedStatus;
  const bedSummary = bedStatus
    ? `Đèn ${bedStatus.bri ?? '--'}% • ${bedStatus.temp != null ? bedStatus.temp + '°C' : ''} • Sleep: ${bedStatus.sleepState || '--'}`
    : 'Mở tab Bedlight & FFT để lấy telemetry';
  const fftOnline = !!(bedStatus && bedStatus.fftAlive);

  const annaLang = cfg.annaLang === 'ja' ? 'ja' : 'vi';
  const modelMode = (cfg.modelMode === 'fast' || cfg.modelMode === 'smart') ? cfg.modelMode : 'auto';
  const nodeCards = [
    {
      name: 'Room Brain (Laptop / N100)',
      sub: rbRuntime.brainStatus === 'online' ? 'Online (/health OK)' : (rbRuntime.brainStatus === 'error' ? 'Offline / Chưa bật' : 'Chưa ping'),
      detail: rbRuntime.brainData ? `SleepGate: ${rbRuntime.brainData.sleep_state || 'AWAKE'} • Gemini: ${rbRuntime.brainData.gemini_configured ? 'OK' : 'Chưa gắn key'}` : (rbRuntime.brainError || 'Chạy FastAPI :8080 + Mosquitto :1883'),
      online: rbRuntime.brainStatus === 'online'
    },
    {
      name: 'Laptop RTX 5050 (Anna TTS)',
      sub: rbRuntime.ttsStatus === 'online' ? 'Online (/health OK)' : (rbRuntime.ttsStatus === 'error' ? 'Offline / Chưa bật' : 'Chưa ping'),
      detail: rbRuntime.ttsData ? `Backend: ${rbRuntime.ttsData.backend || 'ok'} • GPU: ${rbRuntime.ttsData.gpu?.device || 'CPU'}` : (rbRuntime.ttsError || 'VieNeu / Nanami + RVC v2 (:8090)'),
      online: rbRuntime.ttsStatus === 'online'
    },
    {
      name: 'Bedlight Hub (ESP32-S3)',
      sub: bedOnline ? 'Đang kết nối (PWA)' : 'Chờ dữ liệu Bedlight',
      detail: bedSummary,
      online: bedOnline
    },
    {
      name: 'FFT LED Matrix (ESP32-S3)',
      sub: fftOnline ? 'Online qua Bedlight ESP-NOW' : 'Chưa thấy telemetry FFT',
      detail: fftOnline ? `CO2: ${bedStatus.co2 ?? '--'} ppm • Hum: ${bedStatus.hum ?? '--'}%` : 'UDP :12345 + SHT45 + SCD40',
      online: fftOnline
    },
    {
      name: 'Hologram Node (ESP32-S31)',
      sub: 'Kế hoạch Đợt 2',
      detail: 'Hiển thị biểu cảm Anna AIRR',
      online: false
    }
  ].map((n) => `
    <div class="bg-slate-900/80 border ${n.online ? 'border-emerald-500/40' : 'border-slate-800'} rounded-xl p-3 flex flex-col gap-1">
      <div class="flex items-center justify-between gap-2">
        <span class="text-xs font-bold text-white truncate">${rbEsc(n.name)}</span>
        <span class="w-2 h-2 rounded-full shrink-0 ${n.online ? 'bg-emerald-400' : 'bg-slate-500'}"></span>
      </div>
      <span class="text-[11px] font-semibold ${n.online ? 'text-emerald-300' : 'text-slate-400'}">${rbEsc(n.sub)}</span>
      <span class="text-[10px] text-slate-400 truncate">${rbEsc(n.detail)}</span>
    </div>
  `).join('');

  const mixedWarnings = [
    brainCheck.mixedContent ? `Brain URL (${brainCheck.normalized}): ${brainCheck.reason}` : '',
    ttsCheck.mixedContent ? `TTS URL (${ttsCheck.normalized}): ${ttsCheck.reason}` : ''
  ].filter(Boolean);

  const pendingHtml = `<div id="rbPendingApprovalsHost">${rbBuildPendingApprovalsHtml()}</div>`;

  const invSt = rbRuntime.inventoryStatus || rbRuntime.pcTools?.inventory_status || null;
  const invText = (invSt && invSt.synced)
    ? `${invSt.counts?.parts ?? 0} linh kiện • ${invSt.counts?.boxes ?? 0} hộp • ${invSt.counts?.projects ?? 0} dự án${invSt.updated_at ? ` • ${invSt.updated_at}` : ''}`
    : 'Chưa đồng bộ kho sang Room Brain';
  const permDefs = [
    { key: 'inventory_read', label: 'Đọc Kho linh kiện & Dự án', desc: 'Tra tồn kho, vị trí hộp, BOM chưa mua', badge: 'Chỉ đọc' },
    { key: 'workspace_read', label: 'Đọc Workspace Code', desc: 'git status, commit gần nhất, README/TODO', badge: 'Chỉ đọc' },
    { key: 'sleep_history_read', label: 'Đọc Lịch sử giấc ngủ', desc: '5 phiên ngủ gần nhất từ Bedlight SD', badge: 'Chỉ đọc' },
    { key: 'pc_stats_read', label: 'Xem thông số PC', desc: 'CPU, RAM, GPU RTX, pin, ổ đĩa, top app', badge: 'Chỉ đọc' },
    { key: 'pc_media_control', label: 'Điều khiển Media & Âm lượng', desc: 'Play/pause, next/prev, mute, vol +/-', badge: 'Chạy luôn' },
    { key: 'pc_open_app', label: 'Mở App/URL trong Whitelist', desc: 'VS Code, Discord, Chrome, YouTube, PWA...', badge: 'Chạy luôn' },
    { key: 'pc_power_control', label: 'Khóa / Sleep / Hẹn tắt máy', desc: 'Hủy tắt chạy luôn; Lock/Sleep/Tắt cần duyệt', badge: 'Cần bấm Duyệt', warn: true },
    { key: 'pc_run_script', label: 'Chạy Preset Script', desc: 'Chỉ script trong pc_tools.json, không shell tự do', badge: 'Cần bấm Duyệt', warn: true },
    { key: 'pc_notes_read', label: 'Đọc Ghi chú cục bộ', desc: 'File .md/.txt trong data/notes (chặn secret)', badge: 'Chỉ đọc' },
    { key: 'pc_clipboard_read', label: 'Đọc Clipboard', desc: 'TẮT mặc định • tự ẩn chuỗi giống key/token', badge: 'Riêng tư', warn: true }
  ];
  const curPerms = rbRuntime.pcTools?.permissions || null;
  const pcApps = Array.isArray(rbRuntime.pcTools?.apps) ? rbRuntime.pcTools.apps : [];
  const pcScripts = Array.isArray(rbRuntime.pcTools?.scripts) ? rbRuntime.pcTools.scripts : [];
  const pcCfgPath = rbRuntime.pcTools?.config_path || 'room-brain/data/pc_tools.json';

  const toolsPanelHtml = `
    <div class="bg-slate-900/85 border border-slate-800 rounded-2xl p-4 flex flex-col gap-3">
      <div class="flex items-center justify-between gap-2 flex-wrap">
        <div class="min-w-0">
          <h4 class="text-xs font-bold uppercase tracking-wider text-emerald-300 flex items-center gap-1.5">
            <i data-lucide="shield-check" class="w-4 h-4"></i> Quyền & Kết nối của Anna (Kho EE Lab + PC Agent)
          </h4>
          <p class="text-[11px] text-slate-400 mt-0.5">Kho đọc-only: <span class="${invSt?.synced ? 'text-emerald-300' : 'text-amber-300'} font-medium">${rbEsc(invText)}</span></p>
        </div>
        <div class="flex items-center gap-2 flex-wrap">
          <label class="flex items-center gap-1.5 text-[11px] text-slate-300 cursor-pointer bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5">
            <input type="checkbox" ${cfg.autoSyncInventory !== false ? 'checked' : ''} onchange="rbSetAutoSyncInventory(this.checked)" class="accent-emerald-500 w-3.5 h-3.5">
            <span>Tự đồng bộ kho sạch</span>
          </label>
          <button type="button" onclick="rbSyncInventoryToBrain(false)" ${rbRuntime.syncingInventory ? 'disabled' : ''} class="px-3 py-1.5 rounded-lg bg-emerald-600/20 hover:bg-emerald-600/30 border border-emerald-500/40 text-emerald-200 text-xs font-semibold disabled:opacity-50 transition">
            ${rbRuntime.syncingInventory ? 'Đang đồng bộ...' : 'Đồng bộ kho ngay cho Anna'}
          </button>
          <button type="button" onclick="rbLoadPcTools(false)" class="px-2.5 py-1.5 rounded-lg bg-slate-950 hover:bg-slate-800 border border-slate-700 text-xs text-slate-300 transition">
            Tải lại quyền
          </button>
        </div>
      </div>
      ${rbRuntime.pcToolsError ? `<div class="text-xs text-amber-200 bg-amber-950/30 border border-amber-500/40 rounded-lg p-2.5">${rbEsc(rbRuntime.pcToolsError)}</div>` : ''}
      ${!curPerms ? `
        <p class="text-xs text-slate-400">Chưa tải được cấu hình từ Room Brain (:8080). Bấm "Ping /health cả 2 server" hoặc "Tải lại quyền" khi server đã bật.</p>
      ` : `
        <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2">
          ${permDefs.map((p) => {
            const on = !!curPerms[p.key];
            return `
              <label class="flex flex-col gap-1 p-2.5 rounded-xl border cursor-pointer transition ${on ? 'bg-slate-950/90 border-emerald-500/40' : 'bg-slate-950/40 border-slate-800 opacity-75'}">
                <div class="flex items-start justify-between gap-2">
                  <span class="text-[11px] font-semibold text-white leading-snug">${rbEsc(p.label)}</span>
                  <input type="checkbox" ${on ? 'checked' : ''} data-perm-key="${rbEsc(p.key)}" onchange="rbTogglePcPermission(this.dataset.permKey, this.checked)" class="accent-emerald-500 w-3.5 h-3.5 mt-0.5 shrink-0">
                </div>
                <span class="text-[10px] text-slate-400 leading-tight">${rbEsc(p.desc)}</span>
                <span class="self-start text-[9px] px-1.5 py-0.5 rounded border ${p.warn ? 'bg-amber-500/15 text-amber-200 border-amber-500/35' : 'bg-slate-800 text-slate-300 border-slate-700'}">${rbEsc(p.badge)}</span>
              </label>
            `;
          }).join('')}
        </div>
        <div class="pt-1 border-t border-slate-800/80 flex flex-col gap-2">
          <div class="flex items-center justify-between gap-2 flex-wrap">
            <button type="button" onclick="rbTogglePcWhitelist()" class="text-[11px] font-semibold text-sky-300 hover:text-sky-200 transition">
              ${rbRuntime.pcWhitelistOpen ? '▾ Ẩn Whitelist App & Script' : `▸ Xem Whitelist (${pcApps.length} app • ${pcScripts.length} script)`}
            </button>
            <span class="text-[10px] text-slate-400 font-mono truncate max-w-full" title="${rbEsc(pcCfgPath)}">Cấu hình tay: ${rbEsc(pcCfgPath)}</span>
          </div>
          ${rbRuntime.pcWhitelistOpen ? `
            <div class="grid grid-cols-1 md:grid-cols-2 gap-3 text-[11px]">
              <div class="bg-slate-950/70 border border-slate-800 rounded-xl p-2.5 flex flex-col gap-1">
                <span class="font-semibold text-slate-200">Apps / URL cho phép mở (${pcApps.length})</span>
                ${pcApps.map((a) => `<div class="flex items-center justify-between gap-2 text-slate-300"><span class="font-mono text-emerald-300">${rbEsc(a.id)}</span><span class="truncate text-slate-400">${rbEsc(a.label)} (${rbEsc(a.kind)})</span></div>`).join('')}
              </div>
              <div class="bg-slate-950/70 border border-slate-800 rounded-xl p-2.5 flex flex-col gap-1">
                <span class="font-semibold text-slate-200">Preset Scripts cần duyệt (${pcScripts.length})</span>
                ${pcScripts.map((s) => `<div class="flex flex-col border-b border-slate-800/70 last:border-0 pb-1"><span class="font-mono text-amber-300">${rbEsc(s.id)} — ${rbEsc(s.label)}</span><span class="text-[10px] text-slate-400">${rbEsc(s.description || s.cwd)}</span></div>`).join('')}
              </div>
            </div>
          ` : ''}
        </div>
      `}
    </div>
  `;

  return `
    <div class="flex flex-col gap-4">
      <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">${nodeCards}</div>
      ${pendingHtml}

      <div class="bg-slate-900/85 border border-slate-800 rounded-2xl p-4 flex flex-col gap-3">
        <div class="flex items-center justify-between gap-2 flex-wrap">
          <h4 class="text-xs font-bold uppercase tracking-wider text-rose-300 flex items-center gap-1.5">
            <i data-lucide="plug" class="w-4 h-4"></i> Cấu hình kết nối (Lưu mã hóa AES-256 trong Vault)
          </h4>
          <div class="flex items-center gap-2 flex-wrap">
            ${ttsCheck.valid && !ttsCheck.mixedContent ? `<a href="${rbEsc(ttsCheck.normalized)}/tuner" target="_blank" rel="noopener" class="px-3 py-1.5 rounded-lg bg-rose-600/20 hover:bg-rose-600/30 text-rose-300 border border-rose-500/35 text-xs font-semibold flex items-center gap-1.5 transition"><i data-lucide="sliders" class="w-3.5 h-3.5"></i> Mở Voice Tuner (/tuner)</a>` : ''}
            <button type="button" onclick="rbPingEndpoints()" class="px-3 py-1.5 rounded-lg bg-sky-600/20 hover:bg-sky-600/30 text-sky-300 border border-sky-500/35 text-xs font-semibold flex items-center gap-1.5 transition">
              <i data-lucide="activity" class="w-3.5 h-3.5"></i> Ping /health cả 2 server
            </button>
          </div>
        </div>

        <form onsubmit="rbSaveConfig(event)" class="grid grid-cols-1 md:grid-cols-3 gap-2.5">
          <div>
            <label class="block text-[11px] text-slate-400 mb-1">Brain API URL (FastAPI :8080 / Tunnel HTTPS)</label>
            <input id="rbCfgBrainUrl" type="text" value="${rbEsc(cfg.brainUrl || '')}" placeholder="https://brain.your-domain.com hoặc http://localhost:8080"
              class="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-xs text-white focus:border-rose-500 focus:outline-none">
          </div>
          <div>
            <label class="block text-[11px] text-slate-400 mb-1">TTS Worker URL (RTX 5050 :8090 / Tunnel HTTPS)</label>
            <input id="rbCfgTtsUrl" type="text" value="${rbEsc(cfg.ttsUrl || '')}" placeholder="https://tts.your-domain.com hoặc http://localhost:8090"
              class="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-xs text-white focus:border-rose-500 focus:outline-none">
          </div>
          <div>
            <label class="block text-[11px] text-slate-400 mb-1">Bearer Token (tùy chọn)</label>
            <div class="flex gap-2">
              <input id="rbCfgToken" type="password" value="${rbEsc(rbGetToken())}" placeholder="Để trống nếu local"
                class="flex-1 bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-xs text-white focus:border-rose-500 focus:outline-none">
              <button type="submit" class="px-3.5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold transition shrink-0">
                Lưu
              </button>
            </div>
          </div>
        </form>

        <div class="flex items-center justify-between gap-2 flex-wrap pt-1 border-t border-slate-800/80">
          <div class="flex items-center gap-2 flex-wrap">
            <span class="text-[11px] font-semibold text-slate-300">Ngôn ngữ giọng Anna:</span>
            <button type="button" onclick="rbSetAnnaLang('vi')"
              class="px-2.5 py-1 rounded-lg text-xs font-semibold border transition ${annaLang === 'vi' ? 'bg-rose-500/20 text-rose-200 border-rose-500/50' : 'bg-slate-950 text-slate-400 border-slate-700 hover:text-slate-200'}">
              🇻🇳 Tiếng Việt (Mỹ Duyên)
            </button>
            <button type="button" onclick="rbSetAnnaLang('ja')"
              class="px-2.5 py-1 rounded-lg text-xs font-semibold border transition ${annaLang === 'ja' ? 'bg-sky-500/20 text-sky-200 border-sky-500/50' : 'bg-slate-950 text-slate-400 border-slate-700 hover:text-slate-200'}">
              🇯🇵 日本語 + Vietsub (Nanami)
            </button>
          </div>
          <span class="text-[10px] text-slate-400">${annaLang === 'ja' ? 'Anna nói tiếng Nhật tự nhiên, hiển thị phụ đề tiếng Việt.' : 'Dùng preset /tuner tiếng Việt đã lưu (anna_preset.json).'}</span>
        </div>

        ${mixedWarnings.length > 0 ? `
          <div class="p-3 rounded-xl bg-amber-950/30 border border-amber-500/40 text-amber-200 text-xs flex flex-col gap-1">
            ${mixedWarnings.map((w) => `<span>• ${rbEsc(w)}</span>`).join('')}
          </div>
        ` : ''}
      </div>

      <div class="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div class="bg-slate-900/85 border border-slate-800 rounded-2xl p-4 flex flex-col gap-3">
          <div class="flex items-center justify-between gap-2 flex-wrap">
            <h4 class="text-xs font-bold uppercase tracking-wider text-sky-300 flex items-center gap-1.5">
              <i data-lucide="message-square" class="w-4 h-4"></i> Trò chuyện với Anna (/api/voice/text)
            </h4>
            <div class="flex items-center gap-1.5">
              <button type="button" onclick="rbLoadChatAndMemories()" class="px-2 py-1 rounded-lg bg-slate-950 hover:bg-slate-800 border border-slate-700 text-[11px] text-slate-300 transition" title="Tải lại lịch sử & ký ức">
                Tải lại
              </button>
              <button type="button" onclick="rbToggleMemoryPanel()" class="px-2 py-1 rounded-lg border text-[11px] font-semibold transition ${rbRuntime.memoryPanelOpen ? 'bg-violet-500/20 border-violet-500/50 text-violet-200' : 'bg-slate-950 hover:bg-slate-800 border-slate-700 text-slate-300'}">
                Ký ức (${(rbRuntime.memories || []).length})
              </button>
              <button type="button" onclick="rbClearChatHistory()" class="px-2 py-1 rounded-lg bg-rose-950/30 hover:bg-rose-900/40 border border-rose-500/40 text-[11px] text-rose-200 transition">
                Chat mới
              </button>
            </div>
          </div>
          ${rbRuntime.memoryPanelOpen ? `
            <div class="bg-slate-950 border border-violet-500/30 rounded-xl p-3 flex flex-col gap-2">
              <div class="flex items-center justify-between gap-2">
                <span class="text-[11px] font-semibold text-violet-300">Ký ức dài hạn của Anna (giữ lại cả khi bấm Chat mới)</span>
              </div>
              <form onsubmit="rbAddMemoryManual(event)" class="flex gap-2">
                <input id="rbMemoryInput" type="text" value="${rbEsc(rbRuntime.memoryDraft || '')}" oninput="rbRuntime.memoryDraft = this.value" placeholder="VD: nomiap thích ngủ trước 12h đêm / hay học môn mạch điện tử..."
                  class="flex-1 bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-white placeholder-slate-500 focus:border-violet-400 focus:outline-none">
                <button type="submit" class="px-2.5 py-1.5 rounded-lg bg-violet-600 hover:bg-violet-500 text-white text-xs font-semibold shrink-0">+ Lưu</button>
              </form>
              ${(rbRuntime.memories || []).length === 0
                ? '<p class="text-[11px] text-slate-500">Chưa có ký ức dài hạn nào.</p>'
                : `<div id="rbMemoryScroll" class="max-h-36 overflow-y-auto flex flex-col gap-1 pr-1">
                    ${(rbRuntime.memories || []).map((m) => `
                      <div class="flex items-center justify-between gap-2 bg-slate-900/90 border border-slate-800 rounded-lg px-2.5 py-1.5 text-[11px]">
                        <span class="text-slate-200 min-w-0 break-words">${rbEsc(m.fact || '')}</span>
                        <button type="button" data-mem-id="${rbEsc(m.id)}" onclick="rbDeleteMemory(Number(this.dataset.memId))" class="text-slate-400 hover:text-rose-300 shrink-0 px-1" title="Xóa ký ức này">✕</button>
                      </div>
                    `).join('')}
                  </div>`
              }
            </div>
          ` : ''}
          ${(rbRuntime.chatHistory || []).length > 0 ? `
            <div id="rbChatScroll" class="max-h-56 overflow-y-auto bg-slate-950/70 border border-slate-800/90 rounded-xl p-2.5 flex flex-col gap-2">
              ${(rbRuntime.chatHistory || []).map((turn) => {
                const isUser = turn.role === 'user';
                const actTag = (!isUser && turn.action && turn.action !== 'gemini.chat')
                  ? `<span class="text-[9px] font-mono px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">${rbEsc(turn.action)}</span>`
                  : '';
                return `
                  <div class="flex ${isUser ? 'justify-end' : 'justify-start'}">
                    <div class="max-w-[85%] rounded-xl px-2.5 py-1.5 text-xs ${isUser ? 'bg-sky-600/25 border border-sky-500/35 text-sky-100' : 'bg-slate-900 border border-slate-700/80 text-slate-200'}">
                      <div class="flex items-center gap-1.5 mb-0.5 text-[10px] ${isUser ? 'text-sky-300 justify-end' : 'text-rose-300'}">
                        <span>${isUser ? 'Bạn' : 'Anna'}</span>${actTag}
                      </div>
                      <p class="leading-relaxed break-words">${rbEsc(turn.text || '')}</p>
                    </div>
                  </div>
                `;
              }).join('')}
            </div>
          ` : ''}
          <div class="flex flex-wrap gap-1.5">
            ${['Bật đèn 30%', 'Nhiệt độ phòng?', 'Chế độ chill', 'Chế độ ngủ', 'Anna ơi nhắc ngủ sớm đi']
              .map((q) => `<button type="button" data-q="${rbEsc(q)}" onclick="rbQuickBrainCommand(this.dataset.q)" class="px-2.5 py-1 rounded-full bg-slate-950 hover:bg-slate-800 border border-slate-700 text-[11px] text-slate-300 transition">${rbEsc(q)}</button>`)
              .join('')}
          </div>
          <form onsubmit="rbSendBrainText(event)" class="flex flex-col gap-2.5">
            <textarea id="rbBrainCommandText" rows="2" required oninput="rbRuntime.chatDraft = this.value" placeholder="VD: Bật đèn ngủ 30% / Nhiệt độ phòng bao nhiêu? / Anna ơi nhắc tớ đi ngủ sớm..."
              class="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-xs text-white placeholder-slate-500 focus:border-sky-500 focus:outline-none">${rbEsc(rbRuntime.chatDraft)}</textarea>
            <div class="flex items-center justify-between gap-2 flex-wrap">
              <div class="flex items-center gap-3 flex-wrap">
                <label class="flex items-center gap-1.5 text-xs text-slate-300 cursor-pointer">
                  <input id="rbBrainEmergency" type="checkbox" ${rbRuntime.chatEmergency ? 'checked' : ''} onchange="rbRuntime.chatEmergency = this.checked" class="accent-rose-500 w-3.5 h-3.5">
                  <span>Bỏ qua Quiet Hours</span>
                </label>
                <label class="flex items-center gap-1.5 text-xs text-slate-300 cursor-pointer" title="Tắt = điền chữ vào ô chat để xem/sửa trước khi gửi">
                  <input id="rbMicAutoSend" type="checkbox" ${cfg.micAutoSend ? 'checked' : ''} onchange="rbSetMicAutoSend(this.checked)" class="accent-sky-500 w-3.5 h-3.5">
                  <span>Tự gửi sau khi nói</span>
                </label>
                <div class="flex items-center gap-1 bg-slate-950 border border-slate-700/90 rounded-lg p-0.5" title="Auto: câu thường dùng 3.5-flash-lite, câu khó/kỹ thuật tự lên gemini-4-helium">
                  ${[
                    { id: 'auto', label: 'Auto' },
                    { id: 'fast', label: 'Fast' },
                    { id: 'smart', label: 'Smart' }
                  ].map((m) => `<button type="button" onclick="rbSetModelMode('${m.id}')" class="px-2 py-0.5 rounded text-[10px] font-semibold transition ${modelMode === m.id ? (m.id === 'smart' ? 'bg-violet-600 text-white' : 'bg-sky-600 text-white') : 'text-slate-400 hover:text-slate-200'}">${m.label}</button>`).join('')}
                </div>
              </div>
              <div class="flex items-center gap-2">
                <button type="button" id="rbMicBtn" onclick="rbToggleVoiceMic()" ${rbRuntime.micTranscribing ? 'disabled' : ''}
                  class="px-3 py-2 rounded-lg border text-xs font-semibold flex items-center gap-1.5 transition disabled:opacity-60 ${rbRuntime.micListening ? 'bg-rose-600/30 border-rose-400 text-rose-100 animate-pulse' : 'bg-slate-950 hover:bg-slate-800 border-slate-700 text-slate-200'}">
                  <i data-lucide="mic" class="w-3.5 h-3.5"></i> ${rbRuntime.micTranscribing ? 'Đang chuyển chữ...' : (rbRuntime.micListening ? 'Dừng ghi' : 'Nói (Mic)')}
                </button>
                <button type="submit" ${rbRuntime.sendingChat ? 'disabled' : ''} class="px-3.5 py-2 rounded-lg bg-sky-600 hover:bg-sky-500 disabled:opacity-50 text-white text-xs font-semibold transition">
                  ${rbRuntime.sendingChat ? 'Đang gửi...' : 'Gửi tới Brain'}
                </button>
              </div>
            </div>
          </form>
          ${rbRuntime.lastChatError ? `<div class="text-xs text-rose-300 bg-rose-950/30 border border-rose-500/40 rounded-lg p-2.5">${rbEsc(rbRuntime.lastChatError)}</div>` : ''}
          ${rbRuntime.lastChatResp ? `
            <div class="text-xs bg-slate-950 border border-slate-800 rounded-xl p-3 flex flex-col gap-1.5">
              <div class="flex items-center justify-between gap-2 flex-wrap">
                <span class="font-semibold text-emerald-300">Route: ${rbEsc(rbRuntime.lastChatResp.route || '')} • Action: ${rbEsc(rbRuntime.lastChatResp.action || '')} • ${rbRuntime.lastChatResp.language === 'ja' ? '🇯🇵 JA' : '🇻🇳 VI'}${rbRuntime.lastChatResp.model_used ? ` • <span class="${rbRuntime.lastChatResp.model_tier === 'smart' ? 'text-violet-300' : 'text-sky-300'} font-mono text-[10px]">${rbEsc(rbRuntime.lastChatResp.model_used)}</span>` : ''}</span>
                ${rbRuntime.lastChatResp.audio_muted ? '<span class="text-[10px] px-2 py-0.5 rounded bg-amber-500/20 text-amber-300">Muted by Quiet Hours</span>' : ''}
              </div>
              ${rbRuntime.lastChatResp.language === 'ja' && rbRuntime.lastChatResp.speak_text ? `
                <p class="text-sky-200 font-medium">🇯🇵 ${rbEsc(rbRuntime.lastChatResp.speak_text)}</p>
                <p class="text-slate-200">🇻🇳 ${rbEsc(rbRuntime.lastChatResp.subtitle_text || rbRuntime.lastChatResp.reply_text || '')}</p>
              ` : `<p class="text-slate-200">${rbEsc(rbRuntime.lastChatResp.reply_text || '')}</p>`}
              ${rbRuntime.chatAudioUrl ? (() => {
                const autoPlayChat = !!rbRuntime.chatAudioAutoplay;
                rbRuntime.chatAudioAutoplay = false;
                return `<audio controls ${autoPlayChat ? 'autoplay' : ''} src="${rbEsc(rbRuntime.chatAudioUrl)}" class="w-full h-9 mt-1"></audio>`;
              })() : ''}
            </div>
          ` : ''}
        </div>

        <div class="bg-slate-900/85 border border-slate-800 rounded-2xl p-4 flex flex-col gap-3">
          <h4 class="text-xs font-bold uppercase tracking-wider text-rose-300 flex items-center gap-1.5">
            <i data-lucide="volume-2" class="w-4 h-4"></i> Test Giọng Anna trực tiếp (/tts)
          </h4>
          <form onsubmit="rbTestAnnaTts(event)" class="flex flex-col gap-2.5">
            <textarea id="rbTtsInputText" rows="2" required oninput="rbRuntime.ttsDraft = this.value" placeholder="${annaLang === 'ja' ? 'おかえりなさい！今日もがんばったね。' : 'Chào mừng chủ nhân về phòng ạ! Đèn giường đang bật dịu rồi nha.'}"
              class="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-xs text-white placeholder-slate-500 focus:border-rose-500 focus:outline-none">${rbEsc(rbRuntime.ttsDraft)}</textarea>
            <div class="flex items-center justify-between gap-2 flex-wrap">
              <select id="rbTtsPreset" onchange="rbRuntime.ttsPreset = this.value" class="bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-2 text-xs text-slate-200 focus:border-rose-500 focus:outline-none">
                <option value="butler" ${rbRuntime.ttsPreset === 'butler' ? 'selected' : ''}>Preset: Butler (Quản gia nhẹ nhàng)</option>
                <option value="playful" ${rbRuntime.ttsPreset === 'playful' ? 'selected' : ''}>Preset: Playful (Nhí nhảnh / cà khịa)</option>
                <option value="night" ${rbRuntime.ttsPreset === 'night' ? 'selected' : ''}>Preset: Night (Thì thầm ban đêm)</option>
              </select>
              <button type="submit" ${rbRuntime.sendingTts ? 'disabled' : ''} class="px-3.5 py-2 rounded-lg bg-rose-600 hover:bg-rose-500 disabled:opacity-50 text-white text-xs font-semibold transition">
                ${rbRuntime.sendingTts ? 'Đang tạo WAV...' : (annaLang === 'ja' ? 'Phát tiếng Nhật (Nanami)' : 'Phát giọng Anna (VI)')}
              </button>
            </div>
          </form>
          ${rbRuntime.ttsSpeakError ? `<div class="text-xs text-rose-300 bg-rose-950/30 border border-rose-500/40 rounded-lg p-2.5">${rbEsc(rbRuntime.ttsSpeakError)}</div>` : ''}
          ${rbRuntime.ttsAudioUrl ? (() => {
            const shouldAutoplay = !!rbRuntime.ttsAutoplayPending;
            rbRuntime.ttsAutoplayPending = false;
            return `
              <div class="bg-slate-950 border border-slate-800 rounded-xl p-3 flex flex-col gap-2">
                <span class="text-[11px] text-emerald-300 font-semibold">${rbEsc(rbRuntime.ttsAudioInfo)}</span>
                <audio controls ${shouldAutoplay ? 'autoplay' : ''} src="${rbEsc(rbRuntime.ttsAudioUrl)}" class="w-full h-9"></audio>
              </div>
            `;
          })() : ''}
        </div>
      </div>
      ${toolsPanelHtml}
    </div>
  `;
}

function rbRenderArchTab() {
  const nodesHtml = (window.ROOM_BRAIN_BLUEPRINT.nodes || []).map((n) => `
    <div class="bg-slate-900/80 border border-slate-800 rounded-xl p-3 flex flex-col gap-1">
      <div class="text-xs font-bold text-white">${rbEsc(n.label)}</div>
      <div class="text-[11px] font-mono text-rose-300">${rbEsc(n.role)}</div>
      <div class="text-[11px] text-slate-400">${rbEsc(n.hw)}</div>
    </div>
  `).join('');

  return `
    <div class="flex flex-col gap-4">
      <div class="bg-slate-900/85 border border-slate-800 rounded-2xl p-4 overflow-x-auto">
        <div class="flex items-center justify-between gap-2 mb-3">
          <h4 class="text-xs font-bold uppercase tracking-wider text-rose-300">Sơ đồ Kết nối & Giao thức Hệ Sinh Thái Phòng</h4>
          <span class="text-[11px] text-slate-400">ESP-NOW fallback tự động khi Brain tắt</span>
        </div>
        <svg viewBox="0 0 860 290" class="w-full min-w-[640px] h-auto" role="img" aria-label="Sơ đồ hệ sinh thái Room Brain và Anna">
          <defs>
            <marker id="rbArrow" markerWidth="8" markerHeight="8" refX="7" refY="4" orient="auto">
              <path d="M0,1 L7,4 L0,7 Z" fill="#94a3b8"></path>
            </marker>
          </defs>
          <!-- Links -->
          <line x1="210" y1="65" x2="325" y2="115" stroke="#38bdf8" stroke-width="2" marker-end="url(#rbArrow)" />
          <text x="235" y="75" fill="#7dd3fc" font-size="10" font-family="monospace">HTTPS Tunnel</text>

          <line x1="535" y1="115" x2="645" y2="65" stroke="#fb7185" stroke-width="2" marker-end="url(#rbArrow)" />
          <text x="550" y="75" fill="#fda4af" font-size="10" font-family="monospace">POST /tts :8090</text>

          <line x1="360" y1="165" x2="215" y2="220" stroke="#22d3ee" stroke-width="2" marker-end="url(#rbArrow)" />
          <text x="225" y="185" fill="#67e8f9" font-size="10" font-family="monospace">HTTP / MQTT</text>

          <line x1="500" y1="165" x2="645" y2="220" stroke="#34d399" stroke-width="2" marker-end="url(#rbArrow)" />
          <text x="555" y="185" fill="#6ee7b7" font-size="10" font-family="monospace">UDP :12345 FFT</text>

          <line x1="230" y1="245" x2="635" y2="245" stroke="#f59e0b" stroke-width="2" stroke-dasharray="5,4" />
          <text x="345" y="238" fill="#fcd34d" font-size="10" font-family="monospace">ESP-NOW Binary (EspNowLink.h)</text>

          <line x1="430" y1="165" x2="430" y2="210" stroke="#a78bfa" stroke-width="1.5" stroke-dasharray="4,3" />

          <!-- Nodes -->
          <rect x="20" y="20" width="190" height="65" rx="12" fill="#0f172a" stroke="#10b981" stroke-width="1.5" />
          <text x="115" y="45" text-anchor="middle" fill="#ffffff" font-size="12" font-weight="bold">EE Lab PWA</text>
          <text x="115" y="64" text-anchor="middle" fill="#6ee7b7" font-size="10">Control + Vault AES-256</text>

          <rect x="325" y="85" width="210" height="80" rx="14" fill="#0f172a" stroke="#38bdf8" stroke-width="2" />
          <text x="430" y="112" text-anchor="middle" fill="#ffffff" font-size="13" font-weight="bold">Room Brain (Laptop / N100)</text>
          <text x="430" y="131" text-anchor="middle" fill="#7dd3fc" font-size="10">FastAPI :8080 • Mosquitto :1883</text>
          <text x="430" y="148" text-anchor="middle" fill="#94a3b8" font-size="10">Intent Router + Gemini VI/JA</text>

          <rect x="645" y="20" width="195" height="65" rx="12" fill="#0f172a" stroke="#fb7185" stroke-width="1.5" />
          <text x="742" y="45" text-anchor="middle" fill="#ffffff" font-size="12" font-weight="bold">Laptop RTX 5050 (TTS)</text>
          <text x="742" y="64" text-anchor="middle" fill="#fda4af" font-size="10">VieNeu-TTS + Anna RVC v2</text>

          <rect x="20" y="210" width="210" height="65" rx="12" fill="#0f172a" stroke="#22d3ee" stroke-width="1.5" />
          <text x="125" y="235" text-anchor="middle" fill="#ffffff" font-size="12" font-weight="bold">Bedlight Hub (S3)</text>
          <text x="125" y="254" text-anchor="middle" fill="#67e8f9" font-size="10">esp32-s3-bedlight.local</text>

          <rect x="335" y="210" width="190" height="65" rx="12" fill="#0f172a" stroke="#a78bfa" stroke-width="1.5" stroke-dasharray="4,3" />
          <text x="430" y="235" text-anchor="middle" fill="#ffffff" font-size="12" font-weight="bold">Hologram S31 (Đợt 2)</text>
          <text x="430" y="254" text-anchor="middle" fill="#c4b5fd" font-size="10">Biểu cảm Anna AIRR</text>

          <rect x="635" y="210" width="205" height="65" rx="12" fill="#0f172a" stroke="#34d399" stroke-width="1.5" />
          <text x="737" y="235" text-anchor="middle" fill="#ffffff" font-size="12" font-weight="bold">FFT Matrix 32x16 (S3)</text>
          <text x="737" y="254" text-anchor="middle" fill="#6ee7b7" font-size="10">esp32-s3-fft.local</text>
        </svg>
      </div>

      <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">${nodesHtml}</div>

      <div class="bg-slate-900/80 border border-slate-800 rounded-2xl p-4 text-xs text-slate-300 flex flex-col gap-1.5">
        <span class="font-bold text-amber-300">Nguyên tắc an toàn hệ thống cần giữ nguyên:</span>
        <span>• <strong class="text-white">Sleep Gate:</strong> Brain đọc SleepDetectState & Quiet Hours từ Bedlight để khóa loa tự động ban đêm.</span>
        <span>• <strong class="text-white">LED Guardrail:</strong> Giữ giới hạn công suất mặc định trên node FFT (Day 80 / Night 18 / 1800 mA) qua hàm clamp an toàn.</span>
        <span>• <strong class="text-white">RAM Hygiene 16GB:</strong> Laptop RTX 5050 chỉ chạy TTS + RVC (~2–4GB VRAM), không load thêm LLM 7B+ local cùng lúc.</span>
      </div>
    </div>
  `;
}

function rbRenderBomBatchHtml(st, batchNum, title, subtitle) {
  const items = (st.bomItems || []).filter((it) => Number(it.batch) === batchNum);
  const rows = items.map((it) => {
    const qty = Math.max(1, Number(it.qty) || 1);
    const price = Math.max(0, Number(it.priceVnd) || 0);
    const totalLine = qty * price;
    return `
      <div class="bg-slate-950/75 border ${it.owned ? 'border-emerald-500/25' : it.bought ? 'border-sky-500/35' : 'border-slate-800'} rounded-xl p-3 flex flex-col gap-2">
        <div class="flex items-start justify-between gap-2">
          <label class="flex items-start gap-2.5 flex-1 min-w-0 cursor-pointer">
            <input type="checkbox" data-bom-id="${rbEsc(it.id)}" onchange="rbToggleBomItem(this.dataset.bomId, this.checked)"
              ${it.bought || it.owned ? 'checked' : ''} ${it.owned ? 'disabled' : ''} class="mt-0.5 accent-emerald-500 w-4 h-4 shrink-0">
            <div class="min-w-0">
              <div class="flex items-center gap-2 flex-wrap">
                <span class="text-xs font-bold ${it.bought && !it.owned ? 'line-through text-slate-400' : 'text-white'}">${rbEsc(it.name)}</span>
                <span class="text-[10px] px-1.5 py-0.5 rounded bg-slate-800 text-slate-300 border border-slate-700">${rbEsc(it.category || '')}</span>
                ${it.owned ? '<span class="text-[10px] px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">Đã có sẵn</span>' : ''}
              </div>
            </div>
          </label>
          ${it.isCustom ? `
            <button type="button" data-bom-id="${rbEsc(it.id)}" onclick="rbDeleteCustomBomItem(this.dataset.bomId)" class="p-1 rounded hover:bg-rose-500/20 text-slate-400 hover:text-rose-300 shrink-0" title="Xóa món tự thêm">
              <i data-lucide="trash-2" class="w-3.5 h-3.5"></i>
            </button>
          ` : ''}
        </div>
        ${!it.owned ? `
          <div class="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center pl-6">
            <div class="sm:col-span-4 flex items-center gap-1.5">
              <span class="text-[11px] text-slate-400 shrink-0">Giá (VNĐ):</span>
              <input type="number" min="0" step="10000" data-bom-id="${rbEsc(it.id)}" value="${price}" onchange="rbUpdateBomPrice(this.dataset.bomId, this.value)"
                class="w-full bg-slate-900 border border-slate-700 rounded-lg px-2 py-1 text-xs font-mono text-amber-300 focus:border-rose-500 focus:outline-none">
            </div>
            <div class="sm:col-span-2 text-[11px] font-mono text-slate-300">SL: ${qty} • ${rbFormatVnd(totalLine)}</div>
            <div class="sm:col-span-6">
              <input type="text" data-bom-id="${rbEsc(it.id)}" value="${rbEsc(it.note || '')}" oninput="rbUpdateBomNote(this.dataset.bomId, this.value)"
                placeholder="Ghi chú link shop / cấu hình thực tế..."
                class="w-full bg-slate-900 border border-slate-800 rounded-lg px-2.5 py-1 text-xs text-slate-200 placeholder-slate-500 focus:border-rose-500 focus:outline-none">
            </div>
          </div>
        ` : `<p class="text-[11px] text-slate-400 pl-6">${rbEsc(it.note || '')}</p>`}
      </div>
    `;
  }).join('');

  return `
    <div class="bg-slate-900/85 border border-slate-800 rounded-2xl p-4 flex flex-col gap-3">
      <div>
        <h4 class="text-sm font-bold text-white">${rbEsc(title)}</h4>
        <p class="text-xs text-slate-400">${rbEsc(subtitle)}</p>
      </div>
      <div class="flex flex-col gap-2">${rows}</div>
    </div>
  `;
}

function rbRenderBomTab(st) {
  const bom = rbComputeBomTotals(st);
  return `
    <div class="flex flex-col gap-4">
      <div class="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
        <div class="bg-slate-900/85 border border-slate-800 rounded-xl p-3">
          <div class="text-[11px] text-slate-400">Đợt 1 Thiết yếu (Mini PC + EMEET + PK)</div>
          <div class="text-base font-bold text-emerald-300 font-mono mt-0.5">${rbFormatVnd(bom.batch1.toBuyTotal)}</div>
          <div class="text-[11px] text-slate-400 mt-0.5">Đã chi: ${rbFormatVnd(bom.batch1.spent)} • Còn: ${rbFormatVnd(bom.batch1.remaining)}</div>
        </div>
        <div class="bg-slate-900/85 border border-slate-800 rounded-xl p-3">
          <div class="text-[11px] text-slate-400">Đợt 2 Mở rộng (Hologram S31 + PC 5080)</div>
          <div class="text-base font-bold text-violet-300 font-mono mt-0.5">${rbFormatVnd(bom.batch2.toBuyTotal)}</div>
          <div class="text-[11px] text-slate-400 mt-0.5">Đã chi: ${rbFormatVnd(bom.batch2.spent)} • Còn: ${rbFormatVnd(bom.batch2.remaining)}</div>
        </div>
        <div class="bg-slate-900/85 border border-slate-800 rounded-xl p-3">
          <div class="text-[11px] text-slate-400">Tổng dự kiến cả 2 đợt</div>
          <div class="text-base font-bold text-amber-300 font-mono mt-0.5">${rbFormatVnd(bom.grandToBuyTotal)}</div>
          <div class="text-[11px] text-slate-400 mt-0.5">Còn phải mua: ${rbFormatVnd(bom.grandRemaining)}</div>
        </div>
      </div>

      ${rbRenderBomBatchHtml(st, 1, 'Đợt 1 — Phần cứng Thiết yếu & Đang dùng', 'Ngân sách nhỏ ưu tiên chạy Room Brain 24/7 + Loa Mic EMEET tại phòng')}
      ${rbRenderBomBatchHtml(st, 2, 'Đợt 2 — Nâng cấp & Mở rộng Tương Lai', 'Ghép Hologram S31 & dàn PC 9800X3D + RTX 5080 khi sẵn sàng')}

      <div class="bg-slate-900/85 border border-slate-800 rounded-2xl p-4 flex flex-col gap-3">
        <h4 class="text-xs font-bold uppercase tracking-wider text-rose-300 flex items-center gap-1.5">
          <i data-lucide="shopping-bag" class="w-4 h-4"></i> Thêm thiết bị / phụ kiện cần mua
        </h4>
        <form onsubmit="rbAddCustomBomItem(event)" class="grid grid-cols-1 sm:grid-cols-12 gap-2">
          <input id="rbBomName" type="text" required placeholder="Tên thiết bị (VD: Dây nối dài USB 2m)..."
            class="sm:col-span-5 bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-xs text-white focus:border-rose-500 focus:outline-none">
          <input id="rbBomPrice" type="number" min="0" step="10000" value="100000" placeholder="Giá VNĐ"
            class="sm:col-span-3 bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-xs font-mono text-amber-300 focus:border-rose-500 focus:outline-none">
          <select id="rbBomBatch" class="sm:col-span-2 bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-2 text-xs text-slate-200 focus:border-rose-500 focus:outline-none">
            <option value="1">Đợt 1</option>
            <option value="2">Đợt 2</option>
          </select>
          <button type="submit" class="sm:col-span-2 px-3 py-2 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-xs font-semibold transition">
            + Thêm món
          </button>
        </form>
      </div>
    </div>
  `;
}

function rbRenderCommandsTab() {
  const cmds = window.ROOM_BRAIN_BLUEPRINT.commands || [];
  const groups = {};
  cmds.forEach((c) => {
    if (!groups[c.group]) groups[c.group] = [];
    groups[c.group].push(c);
  });

  const sectionsHtml = Object.entries(groups).map(([groupName, list]) => {
    const cardsHtml = list.map((c) => `
      <div class="bg-slate-950/80 border border-slate-800 rounded-xl p-3.5 flex flex-col gap-2">
        <div class="flex items-start justify-between gap-2">
          <div>
            <h5 class="text-xs font-bold text-white">${rbEsc(c.title)}</h5>
            <p class="text-[11px] text-slate-400 mt-0.5">${rbEsc(c.desc)}</p>
          </div>
          <button type="button" data-cmd-id="${rbEsc(c.id)}" onclick="rbCopyCommand(this.dataset.cmdId)"
            class="px-3 py-1.5 rounded-lg bg-rose-600/20 hover:bg-rose-600/35 text-rose-300 border border-rose-500/40 text-xs font-semibold flex items-center gap-1.5 shrink-0 transition">
            <i data-lucide="copy" class="w-3.5 h-3.5"></i> Copy lệnh
          </button>
        </div>
        <pre class="bg-slate-900 border border-slate-800 rounded-lg p-2.5 text-[11px] font-mono text-emerald-300 overflow-x-auto whitespace-pre">${rbEsc(c.code)}</pre>
      </div>
    `).join('');

    return `
      <div class="bg-slate-900/85 border border-slate-800 rounded-2xl p-4 flex flex-col gap-3">
        <h4 class="text-xs font-bold uppercase tracking-wider text-rose-300">${rbEsc(groupName)}</h4>
        <div class="flex flex-col gap-2.5">${cardsHtml}</div>
      </div>
    `;
  }).join('');

  return `<div class="flex flex-col gap-4">${sectionsHtml}</div>`;
}

function renderRoomBrainWorkspace() {
  if (typeof document === 'undefined') return;
  const container = document.getElementById('roomBrainAppView');
  if (!container) return;

  const winX = typeof window.scrollX === 'number' ? window.scrollX : 0;
  const winY = typeof window.scrollY === 'number' ? window.scrollY : 0;
  const hadContent = container.innerHTML.trim().length > 0;
  const prevChatEl = document.getElementById('rbChatScroll');
  const prevChatTop = prevChatEl ? prevChatEl.scrollTop : 0;
  const prevChatNearBottom = prevChatEl
    ? (prevChatEl.scrollHeight - prevChatEl.scrollTop - prevChatEl.clientHeight) <= 32
    : true;
  const prevMemEl = document.getElementById('rbMemoryScroll');
  const prevMemTop = prevMemEl ? prevMemEl.scrollTop : 0;
  const curChatLen = Array.isArray(rbRuntime.chatHistory) ? rbRuntime.chatHistory.length : 0;
  const chatGrew = curChatLen > _rbLastChatLen;
  _rbLastChatLen = curChatLen;

  const st = rbGetState();
  const prog = rbComputeProgress(st);
  const bp = window.ROOM_BRAIN_BLUEPRINT;
  rbUpdateHeaderBadge();

  const tabs = [
    { id: 'checklist', label: 'Lộ trình & Checklist', icon: 'check-square' },
    { id: 'control', label: 'Điều khiển & Test Anna', icon: 'mic' },
    { id: 'arch', label: 'Sơ đồ Hệ Sinh Thái', icon: 'network' },
    { id: 'bom', label: 'Mua sắm & Ngân sách', icon: 'shopping-cart' },
    { id: 'commands', label: 'Sổ tay Lệnh', icon: 'terminal' }
  ];

  const tabsHtml = tabs.map((t) => {
    const active = rbSubTab === t.id;
    return `
      <button type="button" data-subtab="${t.id}" onclick="rbSelectSubTab(this.dataset.subtab)"
        class="flex items-center gap-1.5 px-3 py-2 rounded-t-lg text-xs font-semibold border-b-2 transition whitespace-nowrap ${active ? 'border-rose-400 text-white bg-slate-800/70' : 'border-transparent text-slate-400 hover:text-slate-200'}">
        <i data-lucide="${t.icon}" class="w-3.5 h-3.5 ${active ? 'text-rose-400' : ''}"></i>
        <span>${rbEsc(t.label)}</span>
      </button>
    `;
  }).join('');

  let panelHtml = '';
  if (rbSubTab === 'control') panelHtml = rbRenderControlTab(st);
  else if (rbSubTab === 'arch') panelHtml = rbRenderArchTab();
  else if (rbSubTab === 'bom') panelHtml = rbRenderBomTab(st);
  else if (rbSubTab === 'commands') panelHtml = rbRenderCommandsTab();
  else panelHtml = rbRenderChecklistTab(st, prog);

  container.innerHTML = `
    <div class="flex flex-col gap-4">
      <div class="bg-slate-900/90 border border-slate-800 rounded-2xl p-4 flex flex-col gap-3">
        <div class="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div class="min-w-0">
            <div class="flex items-center gap-2 flex-wrap">
              <h2 class="font-bold text-base sm:text-lg text-white flex items-center gap-2">
                <i data-lucide="bot" class="w-5 h-5 text-rose-400"></i> ${rbEsc(bp.title)}
              </h2>
              <span class="text-[11px] font-mono px-2.5 py-0.5 rounded-full bg-rose-500/15 text-rose-300 border border-rose-500/35">
                ${prog.doneSteps}/${prog.totalSteps} bước (${prog.pct}%)
              </span>
              <span class="text-[11px] font-mono px-2 py-0.5 rounded-full bg-slate-800 text-slate-300 border border-slate-700">
                ${prog.doneTasks}/${prog.totalTasks} hạng mục
              </span>
            </div>
            <p class="text-xs text-slate-400 mt-1">${rbEsc(bp.subtitle)}</p>
          </div>
          <div class="w-full lg:w-56">
            <div class="flex items-center justify-between text-[11px] text-slate-400 mb-1">
              <span>Tiến độ hoàn thiện</span>
              <span class="font-mono text-rose-300">${prog.pct}%</span>
            </div>
            <div class="h-2 rounded-full bg-slate-800 overflow-hidden">
              <div class="h-full rounded-full bg-rose-500 transition-all" style="width:${prog.pct}%"></div>
            </div>
          </div>
        </div>
        <div class="flex items-center gap-1 overflow-x-auto no-scrollbar border-b border-slate-800 -mx-1 px-1">
          ${tabsHtml}
        </div>
      </div>

      <div>${panelHtml}</div>
    </div>
  `;

  if (typeof lucide !== 'undefined') lucide.createIcons();
  const nextChatEl = document.getElementById('rbChatScroll');
  if (nextChatEl) {
    if (!prevChatEl || prevChatNearBottom || chatGrew) {
      nextChatEl.scrollTop = nextChatEl.scrollHeight;
    } else {
      nextChatEl.scrollTop = prevChatTop;
    }
  }
  const nextMemEl = document.getElementById('rbMemoryScroll');
  if (nextMemEl && prevMemEl) {
    nextMemEl.scrollTop = prevMemTop;
  }
  if (hadContent && typeof window.scrollTo === 'function') window.scrollTo(winX, winY);
}

function refreshRoomBrainIfOpen() {
  rbUpdateHeaderBadge();
  if (typeof blCurrentApp !== 'undefined' && blCurrentApp === 'room_brain') {
    renderRoomBrainWorkspace();
  }
}

function rbSetPhaseFilter(val) {
  rbPhaseFilter = val || 'all';
  renderRoomBrainWorkspace();
}

function rbSetStatusFilter(val) {
  rbStatusFilter = val || 'all';
  renderRoomBrainWorkspace();
}

function rbToggleTaskAccordion(taskId) {
  const st = rbGetState();
  const bpTask = (window.ROOM_BRAIN_BLUEPRINT.roadmapTasks || []).find((x) => x.id === taskId);
  const curSt = st.taskStatus?.[taskId] || bpTask?.defaultStatus || 'Chưa làm';
  const curOpen = rbTaskDetailsOpen[taskId] !== undefined ? !!rbTaskDetailsOpen[taskId] : (curSt === 'Đang làm' || curSt === 'Chưa làm');
  rbTaskDetailsOpen[taskId] = !curOpen;
  renderRoomBrainWorkspace();
}

function rbToggleStep(taskId, stepId, checked) {
  const st = rbGetState();
  st.stepChecks[stepId] = !!checked;
  const bpTask = (window.ROOM_BRAIN_BLUEPRINT.roadmapTasks || []).find((x) => x.id === taskId);
  if (bpTask && Array.isArray(bpTask.steps) && bpTask.steps.length > 0) {
    const doneCnt = bpTask.steps.filter((s) => !!st.stepChecks[s.id]).length;
    if (doneCnt === bpTask.steps.length) st.taskStatus[taskId] = 'Hoàn thành';
    else if (doneCnt > 0 && st.taskStatus[taskId] === 'Chưa làm') st.taskStatus[taskId] = 'Đang làm';
    else if (doneCnt === 0 && st.taskStatus[taskId] === 'Hoàn thành') st.taskStatus[taskId] = 'Chưa làm';
  }
  rbPersistState(false);
  renderRoomBrainWorkspace();
}

function rbSetTaskStatus(taskId, newStatus) {
  const st = rbGetState();
  st.taskStatus[taskId] = newStatus;
  rbPersistState(false);
  renderRoomBrainWorkspace();
}

function rbUpdateTaskNote(taskId, text) {
  const st = rbGetState();
  st.taskNotes[taskId] = String(text ?? '');
  rbPersistState(true);
}

function rbAddCustomTask(event) {
  if (event && event.preventDefault) event.preventDefault();
  const input = document.getElementById('rbCustomTaskInput');
  const phaseEl = document.getElementById('rbCustomTaskPhase');
  const text = String(input?.value || '').trim();
  if (!text) return;
  const st = rbGetState();
  st.customTasks.push({
    id: 'rbc_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
    text,
    phase: phaseEl?.value || window.ROOM_BRAIN_BLUEPRINT.phases[0],
    done: false
  });
  rbPersistState(false);
  renderRoomBrainWorkspace();
}

function rbToggleCustomTask(customId, checked) {
  const st = rbGetState();
  const item = (st.customTasks || []).find((c) => c.id === customId);
  if (item) {
    item.done = !!checked;
    rbPersistState(false);
    renderRoomBrainWorkspace();
  }
}

function rbDeleteCustomTask(customId) {
  const st = rbGetState();
  st.customTasks = (st.customTasks || []).filter((c) => c.id !== customId);
  rbPersistState(false);
  renderRoomBrainWorkspace();
}

function rbResetDefaults() {
  if (typeof confirm === 'function' && !confirm('Khôi phục toàn bộ checklist, ghi chú và BOM Room Brain về trạng thái khởi tạo mặc định?')) {
    return;
  }
  const root = typeof projectWorkspaceState !== 'undefined' ? projectWorkspaceState : window.projectWorkspaceState;
  if (root) delete root.room_brain;
  rbTaskDetailsOpen = {};
  rbGetState();
  rbPersistState(false);
  renderRoomBrainWorkspace();
  rbShowToast('Đã khôi phục checklist & BOM mặc định.');
}

async function rbCopyText(text, okMsg) {
  try {
    if (navigator?.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      rbShowToast(okMsg || 'Đã sao chép!');
      return;
    }
  } catch (_) {}
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.left = '-9999px';
    document.body.appendChild(ta);
    ta.select();
    document.execCommand('copy');
    document.body.removeChild(ta);
    rbShowToast(okMsg || 'Đã sao chép!');
  } catch (_) {
    rbShowToast('Không thể truy cập clipboard.');
  }
}

function rbCopyMarkdownReport() {
  const md = rbBuildMarkdownReport(rbGetState());
  rbCopyText(md, 'Đã sao chép báo cáo Markdown Room Brain!');
}

function rbCopyCommand(cmdId) {
  const cmd = (window.ROOM_BRAIN_BLUEPRINT.commands || []).find((c) => c.id === cmdId);
  if (!cmd) return;
  rbCopyText(cmd.code, `Đã copy lệnh: ${cmd.title}`);
}

function rbSetAnnaLang(lang) {
  const st = rbGetState();
  st.config.annaLang = lang === 'ja' ? 'ja' : 'vi';
  rbPersistState(false);
  renderRoomBrainWorkspace();
  rbShowToast(st.config.annaLang === 'ja' ? 'Đã chuyển giọng Anna sang Tiếng Nhật + Vietsub.' : 'Đã chuyển giọng Anna sang Tiếng Việt (Mỹ Duyên).');
}

function rbSetModelMode(mode) {
  const st = rbGetState();
  const clean = (mode === 'fast' || mode === 'smart') ? mode : 'auto';
  st.config.modelMode = clean;
  rbPersistState(false);
  renderRoomBrainWorkspace();
  const label = clean === 'smart' ? 'Smart (gemini-4-helium)' : (clean === 'fast' ? 'Fast (gemini-3.5-flash-lite)' : 'Auto (tự chọn lite ↔ helium)');
  rbShowToast(`Đã chuyển chế độ model sang: ${label}.`);
}

function rbSetMicAutoSend(enabled) {
  const st = rbGetState();
  st.config.micAutoSend = !!enabled;
  rbPersistState(false);
}

function rbSetAutoSyncInventory(enabled) {
  const st = rbGetState();
  st.config.autoSyncInventory = !!enabled;
  rbPersistState(false);
  if (enabled) rbScheduleAutoInventorySync();
}

function rbBuildCleanInventorySnapshot() {
  const rawBoxes = (typeof boxes !== 'undefined' && Array.isArray(boxes))
    ? boxes
    : (typeof window !== 'undefined' && Array.isArray(window.boxes) ? window.boxes : []);
  const rawParts = (typeof parts !== 'undefined' && Array.isArray(parts))
    ? parts
    : (typeof window !== 'undefined' && Array.isArray(window.parts) ? window.parts : []);
  const rawProjects = (typeof projects !== 'undefined' && Array.isArray(projects))
    ? projects
    : (typeof window !== 'undefined' && Array.isArray(window.projects) ? window.projects : []);

  const cleanBoxes = rawBoxes.slice(0, 100).map((b) => ({
    id: String(b?.id || ''),
    name: String(b?.name || ''),
    note: String(b?.note || '')
  })).filter((b) => b.id || b.name);

  const boxMap = new Map(cleanBoxes.map((b) => [b.id, b.name]));

  const cleanParts = rawParts
    .filter((p) => p && !String(p.id || '').startsWith('__ext_') && p.id !== '__temp_form__' && p.name)
    .slice(0, 2000)
    .map((p) => {
      const boxId = String(p.boxId || '');
      const boxName = boxMap.get(boxId) || '';
      const cell = String(p.cell || '');
      const subCell = String(p.subCell || '');
      const fallbackLoc = [boxName, cell, subCell ? `Ngăn ${subCell}` : ''].filter(Boolean).join(' • ');
      return {
        id: String(p.id || ''),
        name: String(p.name || ''),
        category: String(p.category || ''),
        package: String(p.package || ''),
        qty: Math.max(0, Number(p.qty) || 0),
        inUse: Math.max(0, Number(p.inUse) || 0),
        minQty: Math.max(0, Number(p.minQty) || 0),
        box_name: boxName,
        location: String(p.location || fallbackLoc),
        project: String(p.project || ''),
        desc: String(p.desc || ''),
        notes: String(p.notes || '')
      };
    });

  const cleanProjects = rawProjects.slice(0, 200).map((pr) => ({
    id: String(pr?.id || ''),
    name: String(pr?.name || pr?.title || ''),
    status: String(pr?.status || ''),
    note: String(pr?.note || pr?.desc || '')
  })).filter((pr) => pr.name);

  const st = rbGetState();
  const prog = rbComputeProgress(st);
  const bpTasks = (typeof window !== 'undefined' && window.ROOM_BRAIN_BLUEPRINT?.roadmapTasks) || [];
  const activeTasks = bpTasks
    .filter((t) => (st.taskStatus?.[t.id] || t.defaultStatus) === 'Đang làm')
    .map((t) => `${t.id} ${t.title || ''}`.trim())
    .slice(0, 10);
  const unboughtBom = (st.bomItems || [])
    .filter((it) => it && !it.owned && !it.bought)
    .slice(0, 20)
    .map((it) => ({
      name: String(it.name || ''),
      price_vnd: Math.max(0, Number(it.priceVnd) || 0),
      qty: Math.max(1, Number(it.qty) || 1),
      batch: Number(it.batch) === 2 ? 2 : 1
    }));

  return {
    updated_at: new Date().toISOString().slice(0, 19),
    boxes: cleanBoxes,
    parts: cleanParts,
    projects: cleanProjects,
    room_brain_progress: {
      done_steps: prog.doneSteps,
      total_steps: prog.totalSteps,
      pct: prog.pct,
      active_tasks: activeTasks,
      unbought_bom: unboughtBom
    }
  };
}

async function rbSyncInventoryToBrain(silent = false) {
  const st = rbGetState();
  const bCheck = rbInspectEndpointUrl(st.config.brainUrl, typeof window !== 'undefined' ? window.location?.protocol : 'https:');
  if (!bCheck.valid || bCheck.mixedContent) {
    if (!silent) rbShowToast(bCheck.reason || 'Brain URL chưa hợp lệ.');
    return false;
  }
  rbRuntime.syncingInventory = true;
  if (!silent) renderRoomBrainWorkspace();
  try {
    const payload = rbBuildCleanInventorySnapshot();
    const data = await rbFetchJsonTimeout(
      `${bCheck.normalized}/api/inventory/sync`,
      {
        method: 'POST',
        headers: rbAuthHeaders(rbGetToken()),
        body: JSON.stringify(payload)
      },
      6000
    );
    rbRuntime.inventoryStatus = {
      synced: !!data?.synced,
      updated_at: data?.updated_at || payload.updated_at,
      counts: data?.counts || { parts: payload.parts.length, boxes: payload.boxes.length, projects: payload.projects.length, unbought_bom: payload.room_brain_progress.unbought_bom.length }
    };
    if (!silent) {
      rbShowToast(`Đã đồng bộ ${payload.parts.length} linh kiện & ${payload.projects.length} dự án cho Anna.`);
    }
    return true;
  } catch (err) {
    if (!silent) rbShowToast(`Đồng bộ kho lỗi: ${err?.message || 'Offline'}`);
    return false;
  } finally {
    rbRuntime.syncingInventory = false;
    if (typeof blCurrentApp === 'undefined' || blCurrentApp === 'room_brain') {
      renderRoomBrainWorkspace();
    }
  }
}

function rbScheduleAutoInventorySync() {
  const st = rbGetState();
  if (st.config.autoSyncInventory === false) return;
  const bCheck = rbInspectEndpointUrl(st.config.brainUrl, typeof window !== 'undefined' ? window.location?.protocol : 'https:');
  if (!bCheck.valid || bCheck.mixedContent) return;
  if (_rbAutoSyncTimer) clearTimeout(_rbAutoSyncTimer);
  _rbAutoSyncTimer = setTimeout(() => {
    _rbAutoSyncTimer = null;
    rbSyncInventoryToBrain(true).catch(() => {});
  }, 1500);
}

function _rbEnsureApprovalPolling() {
  const hasItems = Array.isArray(rbRuntime.pendingApprovals) && rbRuntime.pendingApprovals.length > 0;
  if (!hasItems) {
    if (_rbApprovalPollTimer) {
      clearInterval(_rbApprovalPollTimer);
      _rbApprovalPollTimer = null;
    }
    return;
  }
  if (_rbApprovalPollTimer) return;
  _rbApprovalPollTimer = setInterval(async () => {
    if (typeof blCurrentApp !== 'undefined' && blCurrentApp !== 'room_brain') return;
    const st = rbGetState();
    const bCheck = rbInspectEndpointUrl(st.config.brainUrl, typeof window !== 'undefined' ? window.location?.protocol : 'https:');
    if (!bCheck.valid) return;
    try {
      const tok = rbGetToken();
      const hdrs = tok ? { Authorization: `Bearer ${tok}` } : {};
      const data = await rbFetchJsonTimeout(`${bCheck.normalized}/api/pc/approvals`, { headers: hdrs }, 3500);
      rbRuntime.pendingApprovals = Array.isArray(data?.pending_approvals) ? data.pending_approvals : [];
      if (rbRuntime.pendingApprovals.length === 0) _rbEnsureApprovalPolling();
      if (!rbPatchPendingApprovalsHost() && (typeof blCurrentApp === 'undefined' || blCurrentApp === 'room_brain')) {
        renderRoomBrainWorkspace();
      }
    } catch (_) {}
  }, 5000);
}

async function rbLoadPcTools(silent = true) {
  const st = rbGetState();
  const bCheck = rbInspectEndpointUrl(st.config.brainUrl, typeof window !== 'undefined' ? window.location?.protocol : 'https:');
  if (!bCheck.valid) return;
  try {
    const tok = rbGetToken();
    const hdrs = tok ? { Authorization: `Bearer ${tok}` } : {};
    const data = await rbFetchJsonTimeout(`${bCheck.normalized}/api/pc/tools`, { headers: hdrs }, 4000);
    rbRuntime.pcTools = data;
    rbRuntime.pcToolsError = '';
    rbRuntime.pendingApprovals = Array.isArray(data?.pending_approvals) ? data.pending_approvals : [];
    if (data?.inventory_status) rbRuntime.inventoryStatus = data.inventory_status;
    _rbEnsureApprovalPolling();
    renderRoomBrainWorkspace();
  } catch (err) {
    rbRuntime.pcToolsError = `Không tải được cấu hình PC Tools: ${err?.message || 'Offline'}`;
    if (!silent) rbShowToast(rbRuntime.pcToolsError);
    renderRoomBrainWorkspace();
  }
}

function rbTogglePcWhitelist() {
  rbRuntime.pcWhitelistOpen = !rbRuntime.pcWhitelistOpen;
  renderRoomBrainWorkspace();
}

async function rbTogglePcPermission(permKey, enabled) {
  const st = rbGetState();
  const bCheck = rbInspectEndpointUrl(st.config.brainUrl, typeof window !== 'undefined' ? window.location?.protocol : 'https:');
  if (!bCheck.valid || !permKey) return;
  try {
    const data = await rbFetchJsonTimeout(
      `${bCheck.normalized}/api/pc/permissions`,
      {
        method: 'POST',
        headers: rbAuthHeaders(rbGetToken()),
        body: JSON.stringify({ permissions: { [permKey]: !!enabled } })
      },
      4500
    );
    if (rbRuntime.pcTools && data?.permissions) {
      rbRuntime.pcTools.permissions = data.permissions;
    }
    rbShowToast(`Đã ${enabled ? 'bật' : 'tắt'} quyền ${permKey}.`);
    renderRoomBrainWorkspace();
  } catch (err) {
    rbShowToast(`Không cập nhật được quyền: ${err?.message || 'Offline'}`);
    renderRoomBrainWorkspace();
  }
}

async function rbApprovePendingAction(approvalId) {
  if (!approvalId || rbRuntime.approvingId === approvalId) return;
  const st = rbGetState();
  const bCheck = rbInspectEndpointUrl(st.config.brainUrl, typeof window !== 'undefined' ? window.location?.protocol : 'https:');
  if (!bCheck.valid) return;
  rbRuntime.approvingId = approvalId;
  if (!rbPatchPendingApprovalsHost()) renderRoomBrainWorkspace();
  try {
    const data = await rbFetchJsonTimeout(
      `${bCheck.normalized}/api/pc/approvals/${encodeURIComponent(approvalId)}/approve`,
      { method: 'POST', headers: rbAuthHeaders(rbGetToken()) },
      50000
    );
    rbRuntime.pendingApprovals = (rbRuntime.pendingApprovals || []).filter((a) => a.id !== approvalId);
    _rbEnsureApprovalPolling();
    const out = data?.result?.stdout || data?.result?.output || data?.result?.reason || '';
    rbShowToast(data?.ok ? `Đã thực thi ${data.action}${out ? ': ' + String(out).slice(0, 80) : ''}` : `Thực thi lỗi: ${out || 'Unknown'}`);
    if (!rbPatchPendingApprovalsHost()) renderRoomBrainWorkspace();
  } catch (err) {
    rbShowToast(`Không duyệt được lệnh: ${err?.message || 'Expired/Offline'}`);
    rbLoadPcTools(true).catch(() => {});
  } finally {
    if (rbRuntime.approvingId === approvalId) {
      rbRuntime.approvingId = '';
      if (!rbPatchPendingApprovalsHost()) renderRoomBrainWorkspace();
    }
  }
}

async function rbRejectPendingAction(approvalId) {
  const st = rbGetState();
  const bCheck = rbInspectEndpointUrl(st.config.brainUrl, typeof window !== 'undefined' ? window.location?.protocol : 'https:');
  if (!bCheck.valid || !approvalId) return;
  try {
    await rbFetchJsonTimeout(
      `${bCheck.normalized}/api/pc/approvals/${encodeURIComponent(approvalId)}/reject`,
      { method: 'POST', headers: rbAuthHeaders(rbGetToken()) },
      4500
    );
    rbRuntime.pendingApprovals = (rbRuntime.pendingApprovals || []).filter((a) => a.id !== approvalId);
    _rbEnsureApprovalPolling();
    rbShowToast('Đã hủy lệnh PC đang chờ duyệt.');
    renderRoomBrainWorkspace();
  } catch (err) {
    rbShowToast(`Không hủy được lệnh: ${err?.message || 'Offline'}`);
    rbLoadPcTools(true).catch(() => {});
  }
}

function _rbApplyTranscript(transcript) {
  const text = String(transcript || '').trim();
  if (!text) {
    rbShowToast('Không nghe rõ câu nào — thử nói lại nhé.');
    renderRoomBrainWorkspace();
    return;
  }
  rbRuntime.chatDraft = text;
  const el = document.getElementById('rbBrainCommandText');
  if (el) el.value = text;
  const st = rbGetState();
  if (st.config.micAutoSend) {
    if (rbRuntime.sendingChat) {
      rbShowToast('Đã chép câu nói vào ô nhập — chờ lệnh hiện tại xong rồi bấm Gửi.');
      renderRoomBrainWorkspace();
      return;
    }
    rbSendBrainText();
  } else {
    renderRoomBrainWorkspace();
    const el2 = document.getElementById('rbBrainCommandText');
    if (el2 && typeof el2.focus === 'function') {
      try { el2.focus(); } catch (_) {}
    }
    rbShowToast('Đã chuyển giọng nói — xem lại/sửa rồi bấm Gửi.');
  }
}

function _rbStartWebSpeechFallback(mySeq) {
  const Rec = (typeof window !== 'undefined') && (window.SpeechRecognition || window.webkitSpeechRecognition);
  if (!Rec) {
    rbRuntime.lastChatError = 'Trình duyệt không hỗ trợ ghi âm / Web Speech API (dùng Chrome/Edge).';
    renderRoomBrainWorkspace();
    return;
  }
  try {
    const rec = new Rec();
    rec.lang = 'vi-VN';
    rec.interimResults = false;
    rec.maxAlternatives = 1;
    _rbSpeechRec = rec;
    rbRuntime.micListening = true;
    rbRuntime.lastChatError = '';
    rec.onresult = (evt) => {
      if (_rbSpeechRec !== rec || mySeq !== _rbMicSeq) return;
      const transcript = String(evt?.results?.[0]?.[0]?.transcript || '').trim();
      rbRuntime.micListening = false;
      _rbSpeechRec = null;
      _rbApplyTranscript(transcript);
    };
    rec.onerror = (evt) => {
      if (_rbSpeechRec !== rec || mySeq !== _rbMicSeq) return;
      rbRuntime.micListening = false;
      _rbSpeechRec = null;
      const code = evt?.error || 'unknown';
      if (code !== 'aborted') {
        rbRuntime.lastChatError = `Lỗi mic trình duyệt: ${code}`;
      }
      renderRoomBrainWorkspace();
    };
    rec.onend = () => {
      if (_rbSpeechRec !== rec || mySeq !== _rbMicSeq) return;
      if (rbRuntime.micListening) {
        rbRuntime.micListening = false;
        _rbSpeechRec = null;
        renderRoomBrainWorkspace();
      }
    };
    renderRoomBrainWorkspace();
    rec.start();
  } catch (err) {
    if (mySeq !== _rbMicSeq) return;
    rbRuntime.micListening = false;
    _rbSpeechRec = null;
    rbRuntime.lastChatError = `Không mở được mic: ${err?.message || err}`;
    renderRoomBrainWorkspace();
  }
}

async function rbToggleVoiceMic() {
  if (rbRuntime.micTranscribing) return;
  if (rbRuntime.micListening) {
    if (_rbMediaRecorder) {
      if (_rbMediaRecorder.state !== 'inactive') {
        if (_rbMicTimer) {
          clearTimeout(_rbMicTimer);
          _rbMicTimer = null;
        }
        try { _rbMediaRecorder.stop(); } catch (_) {}
      }
      return;
    }
    if (_rbSpeechRec) {
      const prevRec = _rbSpeechRec;
      _rbSpeechRec = null;
      rbRuntime.micListening = false;
      try { prevRec.stop(); } catch (_) {}
      renderRoomBrainWorkspace();
      return;
    }
    rbRuntime.micListening = false;
    renderRoomBrainWorkspace();
    return;
  }

  const st = rbGetState();
  const bCheck = rbInspectEndpointUrl(st.config.brainUrl, window.location?.protocol);
  const mySeq = ++_rbMicSeq;
  const canRecord = (
    typeof navigator !== 'undefined'
    && navigator.mediaDevices
    && typeof navigator.mediaDevices.getUserMedia === 'function'
    && typeof MediaRecorder !== 'undefined'
    && bCheck.valid
  );
  if (!canRecord) {
    _rbStartWebSpeechFallback(mySeq);
    return;
  }

  rbRuntime.lastChatError = '';
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    if (mySeq !== _rbMicSeq) {
      try { stream.getTracks().forEach((t) => t.stop()); } catch (_) {}
      return;
    }
    _rbMicStream = stream;
    const candidates = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg;codecs=opus'];
    let pickedMime = '';
    if (typeof MediaRecorder.isTypeSupported === 'function') {
      pickedMime = candidates.find((m) => MediaRecorder.isTypeSupported(m)) || '';
    }
    const mr = pickedMime ? new MediaRecorder(stream, { mimeType: pickedMime }) : new MediaRecorder(stream);
    const chunks = [];
    _rbMediaRecorder = mr;
    rbRuntime.micListening = true;
    mr.ondataavailable = (ev) => {
      if (ev.data && ev.data.size > 0) chunks.push(ev.data);
    };
    mr.onstop = async () => {
      if (_rbMicTimer) {
        clearTimeout(_rbMicTimer);
        _rbMicTimer = null;
      }
      if (_rbMicStream) {
        try { _rbMicStream.getTracks().forEach((t) => t.stop()); } catch (_) {}
        _rbMicStream = null;
      }
      _rbMediaRecorder = null;
      if (mySeq !== _rbMicSeq) return;
      rbRuntime.micListening = false;
      const mime = pickedMime || mr.mimeType || 'audio/webm';
      const blob = new Blob(chunks, { type: mime });
      if (blob.size < 256) {
        rbShowToast('Đoạn ghi âm quá ngắn — thử bấm nói lại nhé.');
        renderRoomBrainWorkspace();
        return;
      }
      rbRuntime.micTranscribing = true;
      renderRoomBrainWorkspace();
      try {
        const tok = rbGetToken();
        const hdrs = { 'Content-Type': mime };
        if (tok) hdrs.Authorization = `Bearer ${tok}`;
        const langParam = st.config.annaLang === 'ja' ? 'ja' : 'vi';
        const data = await rbFetchJsonTimeout(
          `${bCheck.normalized}/api/voice/transcribe?lang=${langParam}`,
          { method: 'POST', headers: hdrs, body: blob },
          25000
        );
        if (mySeq !== _rbMicSeq) return;
        rbRuntime.micTranscribing = false;
        _rbApplyTranscript(data?.text || '');
      } catch (err) {
        if (mySeq !== _rbMicSeq) return;
        rbRuntime.micTranscribing = false;
        rbRuntime.lastChatError = `Gemini Transcribe lỗi (${err?.message || 'Offline'}) — bạn có thể thử gõ hoặc bật lại sau.`;
        renderRoomBrainWorkspace();
      }
    };
    mr.start();
    _rbMicTimer = setTimeout(() => {
      if (_rbMediaRecorder === mr && mr.state !== 'inactive') {
        try { mr.stop(); } catch (_) {}
      }
    }, 20000);
    renderRoomBrainWorkspace();
  } catch (err) {
    if (mySeq !== _rbMicSeq) return;
    rbCleanupMicResources();
    rbRuntime.micListening = false;
    rbRuntime.micTranscribing = false;
    rbShowToast('Không mở được ghi âm — chuyển sang Web Speech dự phòng.');
    _rbStartWebSpeechFallback(mySeq);
  }
}

function rbSaveConfig(event) {
  if (event && event.preventDefault) event.preventDefault();
  const brainInput = document.getElementById('rbCfgBrainUrl');
  const ttsInput = document.getElementById('rbCfgTtsUrl');
  const tokenInput = document.getElementById('rbCfgToken');
  const proto = typeof window !== 'undefined' && window.location ? window.location.protocol : 'https:';
  const bCheck = rbInspectEndpointUrl(brainInput?.value || '', proto);
  const tCheck = rbInspectEndpointUrl(ttsInput?.value || '', proto);
  if (!bCheck.empty && !bCheck.valid) {
    rbShowToast(`Brain URL không hợp lệ: ${bCheck.reason}`);
    return;
  }
  if (!tCheck.empty && !tCheck.valid) {
    rbShowToast(`TTS URL không hợp lệ: ${tCheck.reason}`);
    return;
  }
  const st = rbGetState();
  st.config.brainUrl = bCheck.normalized || String(brainInput?.value || '').trim();
  st.config.ttsUrl = tCheck.normalized || String(ttsInput?.value || '').trim();
  rbSetToken(tokenInput?.value || '');
  rbPersistState(false);
  renderRoomBrainWorkspace();
  rbShowToast('Đã lưu cấu hình kết nối (token lưu riêng trong Vault AES-256).');
}

async function rbFetchJsonTimeout(url, opts = {}, timeoutMs = 4500) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, { ...opts, signal: ctrl.signal });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

function rbAuthHeaders(token) {
  const h = { 'Content-Type': 'application/json' };
  if (token) h.Authorization = `Bearer ${token}`;
  return h;
}

async function rbPingEndpoints() {
  const st = rbGetState();
  const proto = typeof window !== 'undefined' && window.location ? window.location.protocol : 'https:';
  const bCheck = rbInspectEndpointUrl(st.config.brainUrl, proto);
  const tCheck = rbInspectEndpointUrl(st.config.ttsUrl, proto);
  const token = rbGetToken();
  const hdrs = token ? { Authorization: `Bearer ${token}` } : {};

  await Promise.all([
    (async () => {
      if (!bCheck.valid) {
        rbRuntime.brainStatus = 'error';
        rbRuntime.brainError = bCheck.reason;
        rbRuntime.brainData = null;
        return;
      }
      try {
        const data = await rbFetchJsonTimeout(`${bCheck.normalized}/health`, { headers: hdrs }, 4000);
        rbRuntime.brainStatus = 'online';
        rbRuntime.brainData = data;
        rbRuntime.brainError = '';
        rbLoadChatAndMemories(true).catch(() => {});
        rbLoadPcTools(true).catch(() => {});
        if (!_rbAutoSyncedOnPing && st.config.autoSyncInventory !== false) {
          _rbAutoSyncedOnPing = true;
          rbScheduleAutoInventorySync();
        }
      } catch (err) {
        rbRuntime.brainStatus = 'error';
        rbRuntime.brainData = null;
        rbRuntime.brainError = err?.name === 'AbortError' ? 'Timeout (>4s)' : (err?.message || 'Không kết nối được');
      }
    })(),
    (async () => {
      if (!tCheck.valid) {
        rbRuntime.ttsStatus = 'error';
        rbRuntime.ttsError = tCheck.reason;
        rbRuntime.ttsData = null;
        return;
      }
      try {
        const data = await rbFetchJsonTimeout(`${tCheck.normalized}/health`, { headers: hdrs }, 4000);
        rbRuntime.ttsStatus = 'online';
        rbRuntime.ttsData = data;
        rbRuntime.ttsError = '';
      } catch (err) {
        rbRuntime.ttsStatus = 'error';
        rbRuntime.ttsData = null;
        rbRuntime.ttsError = err?.name === 'AbortError' ? 'Timeout (>4s)' : (err?.message || 'Không kết nối được');
      }
    })()
  ]);

  renderRoomBrainWorkspace();
}

function rbToggleMemoryPanel() {
  rbRuntime.memoryPanelOpen = !rbRuntime.memoryPanelOpen;
  renderRoomBrainWorkspace();
  if (rbRuntime.memoryPanelOpen && (rbRuntime.memories || []).length === 0) {
    rbLoadChatAndMemories(true).catch(() => {});
  }
}

async function rbLoadChatAndMemories(silent = false, skipRender = false) {
  const st = rbGetState();
  const bCheck = rbInspectEndpointUrl(st.config.brainUrl, window.location?.protocol);
  if (!bCheck.valid) return;
  const tok = rbGetToken();
  const hdrs = tok ? { Authorization: `Bearer ${tok}` } : {};
  const histSeq = ++_rbHistorySeq;
  try {
    const [hData, mData] = await Promise.all([
      rbFetchJsonTimeout(`${bCheck.normalized}/api/voice/history?limit=24`, { headers: hdrs }, 4500),
      rbFetchJsonTimeout(`${bCheck.normalized}/api/memories`, { headers: hdrs }, 4500)
    ]);
    if (histSeq !== _rbHistorySeq) return;
    rbRuntime.chatHistory = Array.isArray(hData?.turns) ? hData.turns : [];
    rbRuntime.memories = Array.isArray(mData?.memories) ? mData.memories : [];
    if (!skipRender) renderRoomBrainWorkspace();
  } catch (err) {
    if (histSeq !== _rbHistorySeq) return;
    if (!silent) rbShowToast(`Không tải được lịch sử/ký ức: ${err?.message || 'Offline'}`);
  }
}

async function rbClearChatHistory() {
  const st = rbGetState();
  const bCheck = rbInspectEndpointUrl(st.config.brainUrl, window.location?.protocol);
  if (!bCheck.valid) {
    rbShowToast('Brain URL chưa hợp lệ.');
    return;
  }
  const clearSeq = ++_rbHistorySeq;
  _rbChatSeq += 1;
  rbRuntime.sendingChat = false;
  try {
    const tok = rbGetToken();
    const hdrs = tok ? { Authorization: `Bearer ${tok}` } : {};
    await rbFetchJsonTimeout(`${bCheck.normalized}/api/voice/history`, { method: 'DELETE', headers: hdrs }, 4500);
    if (clearSeq !== _rbHistorySeq) return;
    rbRuntime.chatHistory = [];
    _rbLastChatLen = 0;
    rbRuntime.lastChatResp = null;
    rbRuntime.lastChatError = '';
    if (rbRuntime.chatAudioUrl && typeof URL !== 'undefined' && URL.revokeObjectURL) {
      try { URL.revokeObjectURL(rbRuntime.chatAudioUrl); } catch (_) {}
    }
    rbRuntime.chatAudioUrl = '';
    rbShowToast('Đã bắt đầu cuộc trò chuyện mới (ký ức dài hạn vẫn giữ nguyên).');
    renderRoomBrainWorkspace();
  } catch (err) {
    if (clearSeq !== _rbHistorySeq) return;
    rbShowToast(`Không xóa được chat cũ: ${err?.message || 'Offline'}`);
  }
}

async function rbAddMemoryManual(event) {
  if (event && event.preventDefault) event.preventDefault();
  const el = document.getElementById('rbMemoryInput');
  const fact = String(el ? el.value : rbRuntime.memoryDraft).trim();
  if (fact.length < 3) return;
  const st = rbGetState();
  const bCheck = rbInspectEndpointUrl(st.config.brainUrl, window.location?.protocol);
  if (!bCheck.valid) return;
  try {
    const data = await rbFetchJsonTimeout(
      `${bCheck.normalized}/api/memories`,
      {
        method: 'POST',
        headers: rbAuthHeaders(rbGetToken()),
        body: JSON.stringify({ fact })
      },
      4500
    );
    rbRuntime.memories = Array.isArray(data?.memories) ? data.memories : rbRuntime.memories;
    rbRuntime.memoryDraft = '';
    rbShowToast(data?.saved ? 'Đã lưu ký ức mới cho Anna.' : 'Ký ức này đã có sẵn rồi.');
    renderRoomBrainWorkspace();
  } catch (err) {
    rbShowToast(`Không lưu được ký ức: ${err?.message || 'Offline'}`);
  }
}

async function rbDeleteMemory(memId) {
  if (!Number.isFinite(memId)) return;
  const st = rbGetState();
  const bCheck = rbInspectEndpointUrl(st.config.brainUrl, window.location?.protocol);
  if (!bCheck.valid) return;
  try {
    const tok = rbGetToken();
    const hdrs = tok ? { Authorization: `Bearer ${tok}` } : {};
    await rbFetchJsonTimeout(`${bCheck.normalized}/api/memories/${memId}`, { method: 'DELETE', headers: hdrs }, 4500);
    rbRuntime.memories = (rbRuntime.memories || []).filter((m) => Number(m.id) !== Number(memId));
    renderRoomBrainWorkspace();
  } catch (err) {
    rbShowToast(`Không xóa được ký ức: ${err?.message || 'Offline'}`);
  }
}

function rbQuickBrainCommand(text) {
  rbRuntime.chatDraft = text;
  const el = document.getElementById('rbBrainCommandText');
  if (el) el.value = text;
  return rbSendBrainText();
}

async function rbSendBrainText(event) {
  if (event && event.preventDefault) event.preventDefault();
  if (rbRuntime.sendingChat) return;
  const txtEl = document.getElementById('rbBrainCommandText');
  const emEl = document.getElementById('rbBrainEmergency');
  const text = String(txtEl ? txtEl.value : rbRuntime.chatDraft).trim();
  rbRuntime.chatDraft = txtEl ? txtEl.value : rbRuntime.chatDraft;
  rbRuntime.chatEmergency = emEl ? !!emEl.checked : !!rbRuntime.chatEmergency;
  if (!text) return;

  const st = rbGetState();
  const bCheck = rbInspectEndpointUrl(st.config.brainUrl, window.location?.protocol);
  if (!bCheck.valid) {
    rbRuntime.lastChatError = bCheck.reason || 'Brain URL chưa hợp lệ.';
    renderRoomBrainWorkspace();
    return;
  }

  const reqSeq = ++_rbChatSeq;
  rbRuntime.sendingChat = true;
  rbRuntime.lastChatError = '';
  if (rbRuntime.chatAudioUrl && typeof URL !== 'undefined' && URL.revokeObjectURL) {
    try { URL.revokeObjectURL(rbRuntime.chatAudioUrl); } catch (_) {}
  }
  rbRuntime.chatAudioUrl = '';
  rbRuntime.chatAudioAutoplay = false;
  renderRoomBrainWorkspace();

  try {
    const tok = rbGetToken();
    const data = await rbFetchJsonTimeout(
      `${bCheck.normalized}/api/voice/text`,
      {
        method: 'POST',
        headers: rbAuthHeaders(tok),
        body: JSON.stringify({
          text,
          emergency_override: rbRuntime.chatEmergency,
          language: st.config.annaLang === 'ja' ? 'ja' : 'vi',
          model_mode: (st.config.modelMode === 'fast' || st.config.modelMode === 'smart') ? st.config.modelMode : 'auto'
        })
      },
      65000
    );
    if (reqSeq !== _rbChatSeq) return;
    rbRuntime.lastChatResp = data;
    rbRuntime.brainStatus = 'online';
    if (data?.remembered_fact) {
      rbShowToast(`Anna vừa nhớ thêm: "${data.remembered_fact}"`);
    }
    if (data?.pending_approval && data.pending_approval.id) {
      const existing = (rbRuntime.pendingApprovals || []).filter((a) => a.id !== data.pending_approval.id);
      rbRuntime.pendingApprovals = [data.pending_approval, ...existing];
      _rbEnsureApprovalPolling();
      rbShowToast(`Anna đang chờ bạn bấm Duyệt lệnh: ${data.pending_approval.label || data.pending_approval.action}`);
    }
    await rbLoadChatAndMemories(true, true);
    if (reqSeq !== _rbChatSeq) return;
    if (data && data.audio_url && !data.audio_muted) {
      try {
        const hdrs = tok ? { Authorization: `Bearer ${tok}` } : {};
        const aRes = await fetch(`${bCheck.normalized}${data.audio_url}`, { headers: hdrs });
        if (aRes.ok) {
          const blob = await aRes.blob();
          const url = URL.createObjectURL(blob);
          if (reqSeq !== _rbChatSeq) {
            try { URL.revokeObjectURL(url); } catch (_) {}
            return;
          }
          rbRuntime.chatAudioUrl = url;
          rbRuntime.chatAudioAutoplay = true;
        }
      } catch (_) {}
    }
  } catch (err) {
    if (reqSeq === _rbChatSeq) {
      rbRuntime.lastChatError = err?.name === 'AbortError' ? 'Quá thời gian chờ Brain (>65s).' : `Lỗi gọi Brain: ${err?.message || 'Offline'}`;
    }
  } finally {
    if (reqSeq === _rbChatSeq) {
      rbRuntime.sendingChat = false;
      renderRoomBrainWorkspace();
    }
  }
}

async function rbTestAnnaTts(event) {
  if (event && event.preventDefault) event.preventDefault();
  const txtEl = document.getElementById('rbTtsInputText');
  const presetEl = document.getElementById('rbTtsPreset');
  const text = String(txtEl ? txtEl.value : rbRuntime.ttsDraft).trim();
  const preset = String(presetEl ? presetEl.value : (rbRuntime.ttsPreset || 'butler'));
  rbRuntime.ttsDraft = txtEl ? txtEl.value : rbRuntime.ttsDraft;
  rbRuntime.ttsPreset = preset;
  if (!text) return;

  const st = rbGetState();
  const tCheck = rbInspectEndpointUrl(st.config.ttsUrl, window.location?.protocol);
  if (!tCheck.valid) {
    rbRuntime.ttsSpeakError = tCheck.reason || 'TTS URL chưa hợp lệ.';
    renderRoomBrainWorkspace();
    return;
  }

  rbRuntime.sendingTts = true;
  rbRuntime.ttsSpeakError = '';
  renderRoomBrainWorkspace();

  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 30000);
  try {
    const isJa = st.config.annaLang === 'ja';
    const ttsBody = isJa
      ? {
        text,
        preset,
        language: 'japanese',
        base_voice: 'edge_ja_nanami',
        pitch: 0,
        index_rate: 0.75,
        protect: 0.25,
        volume_envelope: 0.25,
        eq_preset: 'balanced'
      }
      : { text, preset, language: 'vietnamese' };
    const res = await fetch(`${tCheck.normalized}/tts`, {
      method: 'POST',
      headers: rbAuthHeaders(rbGetToken()),
      body: JSON.stringify(ttsBody),
      signal: ctrl.signal
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const blob = await res.blob();
    if (rbRuntime.ttsAudioUrl && typeof URL !== 'undefined' && URL.revokeObjectURL) {
      try { URL.revokeObjectURL(rbRuntime.ttsAudioUrl); } catch (_) {}
    }
    rbRuntime.ttsAudioUrl = URL.createObjectURL(blob);
    rbRuntime.ttsAutoplayPending = true;
    const ms = res.headers.get('X-TTS-Elapsed-Sec');
    rbRuntime.ttsAudioInfo = `${isJa ? '🇯🇵 JA' : '🇻🇳 VI'} • Preset: ${preset}${ms ? ` • ${ms}s` : ''} • ${(blob.size / 1024).toFixed(1)} KB WAV`;
    rbRuntime.ttsStatus = 'online';
  } catch (err) {
    rbRuntime.ttsSpeakError = err?.name === 'AbortError' ? 'Timeout (>30s).' : `Không gọi được TTS Worker: ${err?.message || 'Offline'}`;
  } finally {
    clearTimeout(timer);
    rbRuntime.sendingTts = false;
    renderRoomBrainWorkspace();
  }
}

function rbToggleBomItem(bomId, checked) {
  const st = rbGetState();
  const item = (st.bomItems || []).find((x) => x.id === bomId);
  if (!item || item.owned) return;
  item.bought = !!checked;
  rbPersistState(false);
  renderRoomBrainWorkspace();
}

function rbUpdateBomPrice(bomId, val) {
  const st = rbGetState();
  const item = (st.bomItems || []).find((x) => x.id === bomId);
  if (!item) return;
  item.priceVnd = Math.max(0, Number(val) || 0);
  rbPersistState(false);
  renderRoomBrainWorkspace();
}

function rbUpdateBomNote(bomId, val) {
  const st = rbGetState();
  const item = (st.bomItems || []).find((x) => x.id === bomId);
  if (!item) return;
  item.note = String(val ?? '');
  rbPersistState(true);
}

function rbAddCustomBomItem(event) {
  if (event && event.preventDefault) event.preventDefault();
  const nameEl = document.getElementById('rbBomName');
  const priceEl = document.getElementById('rbBomPrice');
  const batchEl = document.getElementById('rbBomBatch');
  const name = String(nameEl?.value || '').trim();
  if (!name) return;
  const st = rbGetState();
  st.bomItems.push({
    id: 'bom_c_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
    batch: Number(batchEl?.value) === 2 ? 2 : 1,
    name,
    category: 'Tự thêm',
    defaultPriceVnd: Math.max(0, Number(priceEl?.value) || 0),
    priceVnd: Math.max(0, Number(priceEl?.value) || 0),
    qty: 1,
    bought: false,
    owned: false,
    isCustom: true,
    note: ''
  });
  rbPersistState(false);
  renderRoomBrainWorkspace();
}

function rbDeleteCustomBomItem(bomId) {
  const st = rbGetState();
  st.bomItems = (st.bomItems || []).filter((x) => !(x.id === bomId && x.isCustom));
  rbPersistState(false);
  renderRoomBrainWorkspace();
}

function rbInitEmbeddedDesktopAuthBridge() {
  if (typeof window === 'undefined' || !window.addEventListener) return;
  if (window.self === window.top) return;
  const loopbackRe = /^https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/i;
  window.addEventListener('message', (event) => {
    if (!event || !event.data || typeof event.data !== 'object') return;
    if (event.source !== window.parent) return;
    if (!loopbackRe.test(String(event.origin || ''))) return;
    if (event.data.type !== 'anna-pwa-auth') return;
    const tok = String(event.data.token || '').trim();
    if (tok) {
      rbSetToken(tok);
      const tokEl = typeof document !== 'undefined' ? document.getElementById('rbCfgToken') : null;
      if (tokEl && !tokEl.value) tokEl.value = tok;
    }
    const bUrl = String(event.data.brainUrl || '').trim().replace(/\/+$/, '');
    if (bUrl && loopbackRe.test(bUrl)) {
      const st = rbGetState();
      if (st && st.config && (!st.config.brainUrl || st.config.brainUrl === 'http://localhost:8080' || st.config.brainUrl === 'http://127.0.0.1:8080')) {
        st.config.brainUrl = bUrl;
      }
    }
  });
  try {
    const refOrigin = (typeof document !== 'undefined' && document.referrer)
      ? new URL(document.referrer).origin
      : (window.location ? window.location.origin : '');
    if (refOrigin && loopbackRe.test(refOrigin)) {
      window.parent.postMessage({ type: 'anna-pwa-request-auth' }, refOrigin);
    }
  } catch (_) {}
}

rbInitEmbeddedDesktopAuthBridge();
rbUpdateHeaderBadge();
