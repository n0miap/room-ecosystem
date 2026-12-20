import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function createRoomBrainSandbox(initialWorkspaceState = {}) {
  const rbPath = path.join(rootDir, 'js', 'room_brain.js');
  const rbSrc = fs.readFileSync(rbPath, 'utf8');

  const store = new Map();
  let saveCount = 0;

  const sandbox = {
    console,
    Math,
    Number,
    String,
    Array,
    Object,
    JSON,
    URL,
    Date,
    RegExp,
    Error,
    Set,
    Map,
    NaN,
    Infinity,
    isNaN,
    isFinite,
    parseInt,
    parseFloat,
    encodeURIComponent,
    decodeURIComponent,
    setTimeout,
    clearTimeout,
    localStorage: {
      getItem: (k) => (store.has(k) ? store.get(k) : null),
      setItem: (k, v) => { store.set(k, String(v)); },
      removeItem: (k) => { store.delete(k); }
    },
    document: {
      getElementById: () => null,
      addEventListener: () => {}
    },
    window: {
      location: { protocol: 'https:' },
      addEventListener: () => {}
    },
    projectWorkspaceState: initialWorkspaceState,
    saveData: () => { saveCount += 1; },
    blCurrentApp: 'inventory',
    blLastStatus: null
  };
  sandbox.window.localStorage = sandbox.localStorage;
  sandbox.window.projectWorkspaceState = sandbox.projectWorkspaceState;

  vm.createContext(sandbox);
  vm.runInContext(
    rbSrc + '\n;this.ROOM_BRAIN_BLUEPRINT = window.ROOM_BRAIN_BLUEPRINT; Object.defineProperty(this, "rbRuntime", { get: () => rbRuntime, set: (v) => { rbRuntime = v; } });',
    sandbox,
    { filename: 'room_brain.js' }
  );

  return {
    sb: sandbox,
    store,
    getSaveCount: () => saveCount
  };
}

test('rbGetState initializes default roadmap, dual-batch BOM, and isolates Bearer token from workspace state', () => {
  const { sb, store } = createRoomBrainSandbox({});
  const state = sb.rbGetState();

  assert.ok(state && typeof state === 'object');
  assert.equal(state.config.brainUrl, 'http://localhost:8080');
  assert.equal(state.config.ttsUrl, 'http://localhost:8090');
  assert.equal(state.config.annaLang, 'vi');
  assert.equal(Object.prototype.hasOwnProperty.call(state.config, 'token'), false);
  assert.equal(sb.rbGetToken(), '');

  // Legacy token + legacy ports migrate cleanly
  const legacyWs = {
    room_brain: {
      config: { brainUrl: 'http://localhost:8000', ttsUrl: 'http://localhost:8001', token: 'secret-abc' }
    }
  };
  const { sb: sb2, store: store2 } = createRoomBrainSandbox(legacyWs);
  const st2 = sb2.rbGetState();
  assert.equal(st2.config.brainUrl, 'http://localhost:8080');
  assert.equal(st2.config.ttsUrl, 'http://localhost:8090');
  assert.equal(Object.prototype.hasOwnProperty.call(st2.config, 'token'), false);
  assert.equal(sb2.rbGetToken(), 'secret-abc');
  assert.equal(store2.get('ee_room_brain_token'), 'secret-abc');
  assert.equal(store.get('ee_room_brain_token'), undefined);

  // GĐ 0/1/2 completed; GĐ 3.2 in progress pending live E2E FFT smoke
  assert.equal(state.taskStatus['0.1'], 'Hoàn thành');
  assert.equal(state.stepChecks['0.1_1'], true);
  assert.equal(state.taskStatus['1.1'], 'Hoàn thành');
  assert.equal(state.taskStatus['1.2'], 'Hoàn thành');
  assert.equal(state.stepChecks['1.2_1'], true);
  assert.equal(state.stepChecks['1.2_2'], true);
  assert.equal(state.taskStatus['3.2'], 'Đang làm');

  assert.ok(Array.isArray(state.bomItems) && state.bomItems.length >= 6);
  const batches = new Set(state.bomItems.map((it) => Number(it.batch)));
  assert.equal(batches.has(1), true);
  assert.equal(batches.has(2), true);
});

test('rbComputeProgress accurately calculates step, task, custom task, and phase progress', () => {
  const { sb } = createRoomBrainSandbox({});
  const state = sb.rbGetState();

  const p0 = sb.rbComputeProgress(state);
  assert.ok(p0.totalTasks >= 8);
  assert.ok(p0.doneTasks >= 2);
  assert.ok(p0.inProgressTasks >= 1);
  assert.ok(p0.totalSteps > p0.doneSteps);
  assert.ok(p0.pct > 0 && p0.pct < 100);
  assert.ok(Array.isArray(p0.byPhase) && p0.byPhase.length >= 5);

  // Add a custom task and complete it
  state.customTasks.push({ id: 'c1', text: 'Test loa USB EMEET', phase: 'GĐ 3: Brain Orchestrator', done: false });
  const p1 = sb.rbComputeProgress(state);
  assert.equal(p1.totalTasks, p0.totalTasks + 1);
  assert.equal(p1.totalSteps, p0.totalSteps + 1);
  assert.equal(p1.doneTasks, p0.doneTasks);

  state.customTasks[0].done = true;
  const p2 = sb.rbComputeProgress(state);
  assert.equal(p2.doneTasks, p0.doneTasks + 1);
  assert.equal(p2.doneSteps, p0.doneSteps + 1);
});

test('rbComputeBomTotals splits Batch 1 and Batch 2 budgets accurately', () => {
  const { sb } = createRoomBrainSandbox({});
  const state = sb.rbGetState();

  const initialTotals = sb.rbComputeBomTotals(state);
  assert.ok(initialTotals.batch1.toBuyTotal > 0);
  assert.ok(initialTotals.batch2.toBuyTotal > 0);
  assert.equal(initialTotals.batch1.remaining + initialTotals.batch1.spent, initialTotals.batch1.toBuyTotal);

  const miniPc = state.bomItems.find((x) => x.id === 'bom_n100');
  assert.ok(miniPc);
  miniPc.bought = true;
  miniPc.priceVnd = 3500000;

  state.bomItems.push({
    id: 'bom_custom_1',
    batch: 1,
    name: 'Dây nguồn DC dự phòng',
    category: 'Phụ kiện',
    priceVnd: 120000,
    qty: 2,
    bought: false,
    owned: false,
    isCustom: true,
    note: ''
  });

  const updatedTotals = sb.rbComputeBomTotals(state);
  assert.ok(updatedTotals.batch1.spent >= 3500000);
  assert.equal(updatedTotals.batch1.toBuyTotal, initialTotals.batch1.toBuyTotal - (miniPc.defaultPriceVnd - 3500000) + 240000);
});

test('rbInspectEndpointUrl rejects unsafe schemes, allows localhost/HTTPS, and flags HTTPS mixed-content', () => {
  const { sb } = createRoomBrainSandbox({});

  assert.equal(sb.rbInspectEndpointUrl('', 'https:').empty, true);
  assert.equal(sb.rbInspectEndpointUrl('javascript:alert(1)', 'https:').valid, false);
  assert.equal(sb.rbInspectEndpointUrl('file:///C:/secret.txt', 'https:').valid, false);

  const httpsTunnel = sb.rbInspectEndpointUrl('https://brain.example.trycloudflare.com/', 'https:');
  assert.equal(httpsTunnel.valid, true);
  assert.equal(httpsTunnel.mixedContent, false);
  assert.equal(httpsTunnel.normalized, 'https://brain.example.trycloudflare.com');

  const localHttp = sb.rbInspectEndpointUrl('http://localhost:8000/', 'https:');
  assert.equal(localHttp.valid, true);
  assert.equal(localHttp.mixedContent, false);
  assert.equal(localHttp.normalized, 'http://localhost:8000');

  const lanHttp = sb.rbInspectEndpointUrl('http://192.168.1.50:8000', 'https:');
  assert.equal(lanHttp.valid, true);
  assert.equal(lanHttp.mixedContent, true);
});

test('rbBuildMarkdownReport outputs readable progress and BOM summary', () => {
  const { sb } = createRoomBrainSandbox({});
  const state = sb.rbGetState();
  const md = sb.rbBuildMarkdownReport(state);

  assert.ok(md.includes('# Room Brain & Anna Yanami Waifu'));
  assert.ok(md.includes('Tiến độ tổng'));
  assert.ok(md.includes('Đợt 1'));
  assert.ok(md.includes('Mini PC'));
});

test('rbRenderControlTab consumes one-shot ttsAutoplayPending, preserves drafts, and rbResetSessionCache revokes audio URL', () => {
  const { sb } = createRoomBrainSandbox({});
  const revoked = [];
  sb.URL.revokeObjectURL = (u) => revoked.push(u);

  const st = sb.rbGetState();
  sb.rbRuntime.chatDraft = 'bat den giup t';
  sb.rbRuntime.chatEmergency = true;
  sb.rbRuntime.ttsDraft = 'xin chao chu nhan';
  sb.rbRuntime.ttsPreset = 'playful';
  sb.rbRuntime.ttsAudioUrl = 'blob:https://example.test/123';
  sb.rbRuntime.ttsAudioInfo = 'Preset: playful • 12.3 KB WAV';
  sb.rbRuntime.ttsAutoplayPending = true;

  const html1 = sb.rbRenderControlTab(st);
  assert.ok(html1.includes('bat den giup t'));
  assert.ok(html1.includes('xin chao chu nhan'));
  assert.ok(html1.includes('<option value="playful" selected'));
  assert.ok(html1.includes('<audio controls autoplay src="blob:https://example.test/123"'));
  assert.equal(sb.rbRuntime.ttsAutoplayPending, false);

  const html2 = sb.rbRenderControlTab(st);
  assert.ok(html2.includes('<audio controls  src="blob:https://example.test/123"'));

  sb.rbResetSessionCache();
  assert.deepEqual(revoked, ['blob:https://example.test/123']);
  assert.equal(sb.rbRuntime.ttsAudioUrl, '');
  assert.equal(sb.rbRuntime.chatDraft, '');
});

test('rbRenderControlTab supports VI/JA toggle, renders JP + Vietsub reply, and shows Mic button', () => {
  const { sb } = createRoomBrainSandbox({});
  const st = sb.rbGetState();
  st.config.annaLang = 'ja';
  sb.rbRuntime.lastChatResp = {
    route: 'llm_fallback',
    action: 'gemini.chat',
    language: 'ja',
    speak_text: 'おかえりなさい！',
    subtitle_text: 'Mừng bạn về nhà!',
    reply_text: 'Mừng bạn về nhà!'
  };
  const html = sb.rbRenderControlTab(st);
  assert.ok(html.includes('rbMicBtn'));
  assert.ok(html.includes("rbSetAnnaLang('ja')"));
  assert.ok(html.includes('おかえりなさい！'));
  assert.ok(html.includes('Mừng bạn về nhà!'));
  assert.ok(html.includes('Phát tiếng Nhật (Nanami)'));

  sb.rbRuntime.chatHistory = [
    { role: 'user', text: 'Tối quá', action: 'bedlight.power' },
    { role: 'assistant', text: 'Mình bật đèn lên cho bạn nha.', action: 'bedlight.power' }
  ];
  sb.rbRuntime.memories = [{ id: 7, fact: 'nomiap thích uống matcha' }];
  sb.rbRuntime.memoryPanelOpen = true;
  const htmlMem = sb.rbRenderControlTab(st);
  assert.ok(htmlMem.includes('Chat mới'));
  assert.ok(htmlMem.includes('Ký ức (1)'));
  assert.ok(htmlMem.includes('nomiap thích uống matcha'));
  assert.ok(htmlMem.includes('Mình bật đèn lên cho bạn nha.'));
  assert.ok(htmlMem.includes('bedlight.power'));

  // micAutoSend defaults false (review before send) and persists cleanly when toggled
  assert.equal(st.config.micAutoSend, false);
  assert.ok(htmlMem.includes('rbMicAutoSend'));
  assert.ok(htmlMem.includes('Tự gửi sau khi nói'));
  assert.ok(htmlMem.includes('id="rbChatScroll"'));
  assert.ok(htmlMem.includes('id="rbMemoryScroll"'));
  sb.rbSetMicAutoSend(true);
  assert.equal(sb.rbGetState().config.micAutoSend, true);
  sb.rbSetMicAutoSend(false);
  assert.equal(sb.rbGetState().config.micAutoSend, false);
});

test('rbBuildCleanInventorySnapshot resolves box names, drops temp/secrets, and includes room_brain progress', () => {
  const { sb } = createRoomBrainSandbox({});
  sb.boxes = [{ id: 'box_ic', name: 'Hộp IC Số', note: 'ngăn trên' }];
  sb.parts = [
    { id: 'p1', name: '74HC595N', category: 'Logic IC', boxId: 'box_ic', cell: 'A1', subCell: '2', qty: 6, inUse: 2, minQty: 3, project: 'LED Matrix', notes: 'token=leakme' },
    { id: '__ext_tmp', name: 'IgnoreMe', qty: 1 },
    { id: '__temp_form__', name: 'IgnoreMe2', qty: 1 }
  ];
  sb.projects = [{ id: 'pr1', name: 'Bedlight', status: 'Đang làm', note: 'ESP32-S3' }];
  const st = sb.rbGetState();
  assert.equal(st.config.autoSyncInventory, true);

  const snap = sb.rbBuildCleanInventorySnapshot();
  assert.equal(snap.parts.length, 1);
  assert.equal(snap.parts[0].box_name, 'Hộp IC Số');
  assert.ok(snap.parts[0].location.includes('A1'));
  assert.equal(snap.boxes.length, 1);
  assert.equal(snap.projects.length, 1);
  assert.ok(snap.room_brain_progress && typeof snap.room_brain_progress.pct === 'number');
  const raw = JSON.stringify(snap);
  assert.equal(raw.includes('ee_room_brain_token'), false);
  assert.equal(raw.includes('secrets'), false);
});

test('rbRenderControlTab displays pending approval banner and permissions panel safely (XSS-escaped)', () => {
  const { sb } = createRoomBrainSandbox({});
  const st = sb.rbGetState();
  sb.rbRuntime.pendingApprovals = [
    {
      id: 'ap123',
      action: 'pc.run_script',
      label: 'Chạy <script>alert(1)</script>',
      details: 'Chạy test_pwa',
      expires_in_sec: 48
    }
  ];
  sb.rbRuntime.pcTools = {
    permissions: {
      inventory_read: true,
      workspace_read: true,
      sleep_history_read: true,
      pc_stats_read: true,
      pc_media_control: true,
      pc_open_app: true,
      pc_power_control: true,
      pc_run_script: true,
      pc_notes_read: true,
      pc_clipboard_read: false
    },
    apps: [{ id: 'vscode', label: 'VS Code', kind: 'command', target: 'code.cmd' }],
    scripts: [{ id: 'test_pwa', label: 'Test PWA', description: 'node --test', cwd: 'C:\\x', timeout_sec: 45 }],
    config_path: 'C:\\Projects\\room-ecosystem\\room-brain\\data\\pc_tools.json'
  };
  sb.rbRuntime.inventoryStatus = { synced: true, updated_at: '2026-12-20T16:00:00', counts: { parts: 12, boxes: 3, projects: 2, unbought_bom: 4 } };

  const html = sb.rbRenderControlTab(st);
  assert.ok(html.includes('id="rbPendingApprovalsHost"'));
  assert.ok(html.includes('Duyệt & Chạy'));
  assert.ok(html.includes('data-ap-id="ap123"'));
  assert.ok(html.includes('rbApprovePendingAction(this.dataset.apId)'));
  assert.ok(html.includes('48s'));
  sb.rbRuntime.approvingId = 'ap123';
  const busyHtml = sb.rbBuildPendingApprovalsHtml();
  assert.ok(busyHtml.includes('Đang chạy...'));
  assert.ok(busyHtml.includes('disabled'));
  sb.rbRuntime.approvingId = '';
  assert.equal(html.includes('<script>alert(1)</script>'), false);
  assert.ok(html.includes('&lt;script&gt;alert(1)&lt;/script&gt;'));
  assert.ok(html.includes('Quyền & Kết nối của Anna'));
  assert.ok(html.includes('Đồng bộ kho ngay cho Anna'));
  assert.ok(html.includes('Đọc Clipboard'));
  assert.ok(html.includes('12 linh kiện'));
});

test('rbSetModelMode persists Auto/Fast/Smart selection and renders active pill plus model_used badge', () => {
  const { sb } = createRoomBrainSandbox({});
  const st = sb.rbGetState();
  assert.equal(st.config.modelMode, 'auto');

  sb.rbSetModelMode('smart');
  assert.equal(sb.rbGetState().config.modelMode, 'smart');
  sb.rbSetModelMode('invalid');
  assert.equal(sb.rbGetState().config.modelMode, 'auto');

  sb.rbRuntime.lastChatResp = {
    route: 'llm_fallback',
    action: 'gemini.chat',
    language: 'vi',
    model_used: 'gemini-4-helium',
    model_tier: 'smart',
    reply_text: 'Đã phân tích mạch op-amp!'
  };
  const html = sb.rbRenderControlTab(sb.rbGetState());
  assert.ok(html.includes("rbSetModelMode('auto')"));
  assert.ok(html.includes("rbSetModelMode('fast')"));
  assert.ok(html.includes("rbSetModelMode('smart')"));
  assert.ok(html.includes('gemini-4-helium'));
});
