// Image to 3D Studio — Created by Arpit (https://github.com/arpitdev99)
const APP_VERSION = "25";
const QUALITY_PROFILES = {
  Fast:     { mesh_res: 512,  remesh_res: 384, uv_res: 1024, tex_res: 1024, target_faces: 10000,  steps: 8,  shape_steps: 12, bake_normal: true, bake_ao: false, ao_samples: 12, eta: "~35s" },
  Balanced: { mesh_res: 1024, remesh_res: 512, uv_res: 1024, tex_res: 2048, target_faces: 35000,  steps: 12, shape_steps: 16, bake_normal: true, bake_ao: true,  ao_samples: 16, eta: "~75s" },
  High:     { mesh_res: 1024, remesh_res: 640, uv_res: 2048, tex_res: 2048, target_faces: 65000,  steps: 12, shape_steps: 18, bake_normal: true, bake_ao: true,  ao_samples: 20, eta: "~105s" },
  Ultra:    { mesh_res: 1536, remesh_res: 768, uv_res: 2048, tex_res: 4096, target_faces: 150000, steps: 12, shape_steps: 20, bake_normal: true, bake_ao: true,  ao_samples: 24, eta: "~180s" },
};

const FALLBACK_PRESETS = {
  game_prop:        { label: "Game Prop (PBR)",              model: "trellis2",    quality: "Balanced", bg_remover: "birefnet",         formats: ["glb", "obj_zip"],                overrides: { delight_input: true, delight_strength: 0.45, target_faces: 20000, bake_normal: true, bake_ao: true } },
  character_mixamo: { label: "Character (Mixamo Ready)",     model: "trellis2",    quality: "Balanced", bg_remover: "birefnet",         formats: ["glb", "mixamo_zip"],             overrides: { delight_input: true, delight_strength: 0.5, mixamo_height_m: 1.75, target_faces: 35000, bake_normal: true } },
  hero_product:     { label: "Hero Product / AR",            model: "pixal3d",     quality: "High",     bg_remover: "birefnet",         formats: ["glb", "usdz"],                   overrides: { auto_fov: true, delight_input: true, delight_strength: 0.4, bake_normal: true, bake_ao: true } },
  game_quad_ready:  { label: "Quad Retopo (Blender / Maya)", model: "pixal3d",     quality: "Balanced", bg_remover: "birefnet",         formats: ["glb", "quad_obj", "quad_glb"],   overrides: { auto_fov: true, delight_input: true, delight_strength: 0.45, quad_target_faces: 8000, quad_sharp_angle: 45 } },
  print_sharp:      { label: "3D Print (Ultra-Sharp)",       model: "direct3d_v3", quality: "Balanced", bg_remover: "birefnet",         formats: ["stl", "3mf", "glb"],             overrides: { print_height_mm: 100, direct3d_upsample: false } },
  print_mit_only:   { label: "3D Print (MIT-Only)",          model: "triposg",     quality: "Balanced", bg_remover: "birefnet",         formats: ["stl", "3mf", "glb"],             overrides: { print_height_mm: 100 } },
  fast_draft:       { label: "Fast Draft (Low VRAM)",        model: "triposplat",  quality: "Fast",     bg_remover: "birefnet",         formats: ["glb"],                           overrides: { triposplat_num_gaussians: 131072 } },
};

const QUICK_FMT_KEYS = new Set(["glb", "mixamo_zip", "stl", "usdz"]);
const FMT_LABELS = {
  glb: [".GLB", true],
  quad_glb: ["Quad .GLB", true],
  quad_obj: ["Quad .OBJ", false],
  mixamo_zip: ["Mixamo .ZIP", true],
  obj_zip: ["OBJ .ZIP", false],
  stl: [".STL Print", false],
  "3mf": [".3MF Print", false],
  ply: [".PLY", false],
  usdz: [".USDZ AR", false],
  fbx_blender: [".FBX", true],
  bundle_zip: ["Bundle .ZIP", true],
};

const MAX_BATCH_IMAGES = 16;
const MAX_IMAGE_MB = 25;
const STORAGE_KEY = "st3d_backend_v1";
const COLAB_NOTEBOOK_URL =
  "https://colab.research.google.com/github/arpitdev99/image-to-3d-studio-colab/blob/main/image_to_3d_studio_colab_connector.ipynb";

const RETRYABLE_STATUSES = new Set([429, 503, 504, 507]);
const TERMINAL_STATUSES = new Set(["succeeded", "partial", "failed", "cancelled"]);

const state = {
  imageFiles: [],       // File[] (1 = single job, 2..16 = batch)
  imageUrl: "",         // Optional remote image_url mode
  imageName: "",
  imageObjectUrl: "",
  origImageFile: null,  // Kept for Undo / Before-After preprocess
  preprocessedFile: null,
  showingOriginal: false,
  backend: { mode: "colab", url: "", key: "", remember: false, online: false, authError: false, streamMode: "sse" },
  capabilities: null,
  presets: { ...FALLBACK_PRESETS },
  presetModified: false,
  suppressModTrack: false,
  serverDefaults: null,
  usage: null,
  sysStatus: null,
  activeJobId: null,
  activeBatchId: null,
  activeResultJobId: null,
  activeCutoutUrl: "",
  batchJobs: [],
  cancelRequested: false,
  submitAbort: null,
  busy: false,
  sseAbort: null,
  previewAbort: null,
  preprocessAbort: null,
  reexportAbort: null,
  progressHideTimer: null,
  overlayHideTimer: null,
  cutoutBlobUrl: "",
  batchBundleUrl: "",
  viewer: null,
  viewerMod: null,
  activeSnippet: "prompt",
  maskAgentKey: true,
  activeRightTab: "preview",
  currentArtifacts: [],
  oldestExpiresAt: null,
};

const $ = (id) => document.getElementById(id);
const els = {
  // Header & GPU
  gpuBtn: $("btn-gpu-status"),
  gpuDot: $("gpu-dot"),
  gpuText: $("gpu-badge-text"),
  settingsBtn: $("btn-settings"),
  settingsDialog: $("settings-dialog"),
  settingsClose: $("btn-settings-close"),
  backendForm: $("backend-form"),
  backendHint: $("backend-mode-hint"),
  cfgUrl: $("cfg-api-url"),
  cfgKey: $("cfg-api-key"),
  btnToggleCfgKey: $("btn-toggle-cfg-key"),
  cfgRemember: $("cfg-remember"),
  btnDisconnect: $("btn-disconnect-backend"),
  settingsStatus: $("settings-status"),
  // Settings: Session Defaults
  defaultsOfflineNote: $("defaults-offline-note"),
  defaultsControls: $("defaults-controls"),
  cfgDefModel: $("cfg-def-model"),
  cfgDefQuality: $("cfg-def-quality"),
  cfgDefBg: $("cfg-def-bg"),
  cfgIdleMin: $("cfg-idle-min"),
  cfgTtlMin: $("cfg-ttl-min"),
  cfgRateLimit: $("cfg-rate-limit"),
  cfgEnableFbx: $("cfg-enable-fbx"),
  idleCountdownNote: $("idle-countdown-note"),
  btnApplyConfig: $("btn-apply-config"),
  btnResetConfig: $("btn-reset-config"),
  // Settings: GPU & System Telemetry
  sysOfflineNote: $("sys-offline-note"),
  runtimeControls: $("runtime-controls"),
  teleVram: $("tele-vram"),
  teleGpu: $("tele-gpu"),
  teleRam: $("tele-ram"),
  teleUtil: $("tele-util"),
  teleDisk: $("tele-disk"),
  teleStorage: $("tele-storage"),
  teleQueue: $("tele-queue"),
  teleUptime: $("tele-uptime"),
  teleDetails: $("tele-details"),
  btnSysStatus: $("btn-sys-status"),
  btnSysVram: $("btn-sys-vram"),
  btnSysPrune: $("btn-sys-prune"),
  btnSysCleanup: $("btn-sys-cleanup"),
  btnSysDisconnect: $("btn-sys-disconnect"),
  // Upload & URL
  btnToggleImgUrl: $("btn-toggle-img-url"),
  imgUrlRow: $("img-url-row"),
  inImageUrl: $("in-image-url"),
  btnUseImgUrl: $("btn-use-img-url"),
  uploadDrop: $("upload-dropzone"),
  fileInput: $("image-file-input"),
  uploadEmpty: $("upload-empty"),
  uploadWrap: $("upload-preview-wrap"),
  uploadImg: $("upload-preview-img"),
  uploadName: $("upload-filename"),
  comparePreprocessBtn: $("btn-compare-preprocess"),
  undoPreprocessBtn: $("btn-undo-preprocess"),
  preprocessBtn: $("btn-preprocess"),
  clearImgBtn: $("btn-clear-image"),
  // Presets & Simple Controls
  presetSelect: $("in-preset"),
  presetModChip: $("preset-modified-chip"),
  simpleControls: $("simple-controls"),
  advPanel: $("adv-panel"),
  advOpenBtn: $("btn-adv-open"),
  advBackBtn: $("btn-adv-back"),
  advResetBtn: $("btn-adv-reset"),
  // Advanced Shape & Color (all 26 override keys covered)
  targetFaces: $("adv-target-faces"),
  outFaces: $("out-target-faces"),
  steps: $("adv-steps"),
  shapeSteps: $("adv-shape-steps"),
  remeshRes: $("adv-remesh-res"),
  uvRes: $("adv-uv-res"),
  bakeNormal: $("adv-bake-normal"),
  bakeAo: $("adv-bake-ao"),
  aoSamples: $("adv-ao-samples"),
  maxInputSide: $("adv-max-input-side"),
  randSeed: $("adv-rand-seed"),
  seedInput: $("adv-seed"),
  shuffleBtn: $("btn-shuffle-seed"),
  delightInput: $("adv-delight"),
  delightStrength: $("adv-delight-strength"),
  outDelightStrength: $("out-delight-strength"),
  // Contextual Model Cards
  cardPixal3d: $("adv-card-pixal3d"),
  cardDirect3d: $("adv-card-direct3d"),
  cardTriposplat: $("adv-card-triposplat"),
  autoFov: $("adv-auto-fov"),
  cameraFov: $("adv-camera-fov"),
  d3dUpsample: $("adv-d3d-upsample"),
  gaussians: $("adv-gaussians"),
  // Contextual Export Cards
  cardMixamo: $("adv-card-mixamo"),
  cardPrint: $("adv-card-print"),
  cardQuad: $("adv-card-quad"),
  mixamoH: $("adv-mixamo-h"),
  mixamoMaxFaces: $("adv-mixamo-max-faces"),
  mixamoYaw: $("adv-mixamo-yaw"),
  outYaw: $("out-mixamo-yaw"),
  printMm: $("adv-print-mm"),
  quadFaces: $("adv-quad-faces"),
  quadAngle: $("adv-quad-angle"),
  maxExportTex: $("adv-max-export-tex"),
  blenderFbx: $("adv-blender-fbx"),
  tagFbxAvail: $("tag-fbx-avail"),
  qfmtUsdzLbl: $("qfmt-usdz-lbl"),
  afmtUsdzLbl: $("afmt-usdz-lbl"),
  // Action Row
  createBtn: $("btn-create"),
  stopBtn: $("btn-stop"),
  // Right Column Tabs & Views
  cntHistory: $("cnt-history"),
  cntFiles: $("cnt-files"),
  ttlBadge: $("ttl-badge"),
  historyList: $("history-list"),
  filesList: $("files-list"),
  btnHistoryRefresh: $("btn-history-refresh"),
  btnHistoryCleanup: $("btn-history-cleanup"),
  btnFilesRefresh: $("btn-files-refresh"),
  btnFilesPrune: $("btn-files-prune"),
  // Preview & Viewer
  stageText: $("stage-text"),
  progressTrack: $("progress-track"),
  progressBar: $("progress-bar"),
  emptyBox: $("empty-box"),
  glbDrop: $("glb-dropzone"),
  localGlbInput: $("local-glb-input"),
  openGpuSetupBtn: $("btn-open-gpu-setup"),
  resultBox: $("result-box"),
  viewerBox: $("viewer-box"),
  viewerMount: $("viewer-mount"),
  viewerStatus: $("viewer-status"),
  viewerHud: $("viewer-hud"),
  batchStrip: $("batch-strip"),
  dlPills: $("dl-pills"),
  reexportBar: $("reexport-bar"),
  reexportFormat: $("reexport-format"),
  rexPrintMm: $("rex-print-mm"),
  rexMixamoH: $("rex-mixamo-h"),
  rexMixamoYaw: $("rex-mixamo-yaw"),
  rexQuadFaces: $("rex-quad-faces"),
  rexQuadAngle: $("rex-quad-angle"),
  reexportBtn: $("btn-reexport"),
  chkDeleteAfterDl: $("chk-delete-after-dl"),
  resultStats: $("result-stats"),
  btnShowCutout: $("btn-show-cutout"),
  cutoutBox: $("cutout-box"),
  cutoutImg: $("cutout-img"),
  warnBanner: $("warn-banner"),
  // Connect Agent Popover
  agentPopover: $("agent-popover"),
  agentCode: $("agent-code"),
  agentPanel: $("agent-code-panel"),
  agentStatusBadge: $("agent-status-badge"),
  agentStatusText: $("agent-status-text"),
  agentOfflineCta: $("agent-offline-cta"),
  agentOpenSettings: $("btn-agent-open-settings"),
  agentMeta: $("agent-snippet-meta"),
  agentToggleKey: $("btn-toggle-key"),
  agentCopyUrl: $("btn-copy-url"),
  agentCopyBtn: $("btn-copy-snippet"),
  docLlms: $("doc-llms"),
  docLlmsFull: $("doc-llms-full"),
  docCaps: $("doc-caps"),
  docHelp: $("doc-help"),
  // Colab Overlay
  connectOverlay: $("colab-connect-overlay"),
  connectTitle: $("connect-title"),
  connectSub: $("connect-sub"),
  connectBarFill: $("connect-bar-fill"),
  connectSteps: $("connect-steps"),
  connectActions: $("connect-actions"),
  btnConnectSettings: $("btn-connect-settings"),
  btnConnectDismiss: $("btn-connect-dismiss"),
};

// ---------------------------------------------------------------------------
// Helpers: UI feedback, range fill, storage, TTL, idempotency
// ---------------------------------------------------------------------------
function makeIdempotencyKey() {
  if (crypto?.randomUUID) return `st3d_${crypto.randomUUID()}`;
  return `st3d_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}

function setStage(msg, progress = null, activeStep = -1) {
  els.stageText.textContent = msg;
  if (progress === null) {
    els.progressTrack.hidden = true;
    els.progressBar.style.width = "0%";
  } else {
    els.progressTrack.hidden = false;
    els.progressBar.style.width = `${Math.max(0, Math.min(100, Math.round(progress * 100)))}%`;
  }
  document.querySelectorAll(".st-step-pill").forEach((pill) => {
    const idx = Number(pill.dataset.step);
    pill.classList.toggle("is-active", idx === activeStep);
    pill.classList.toggle("is-done", activeStep >= 0 && idx < activeStep);
  });
}

function setWarning(msg = "") {
  if (!msg) {
    els.warnBanner.hidden = true;
    els.warnBanner.textContent = "";
  } else {
    els.warnBanner.textContent = msg;
    els.warnBanner.hidden = false;
  }
}

function setModalStatus(msg, isError = false) {
  els.settingsStatus.hidden = false;
  els.settingsStatus.classList.toggle("is-err", isError);
  els.settingsStatus.textContent = msg;
}

function updateRangeFill(input) {
  const min = Number(input.min);
  const max = Number(input.max);
  const val = Number(input.value);
  const pct = max > min ? ((val - min) / (max - min)) * 100 : 0;
  input.style.setProperty("--pct", `${pct}%`);
}

function formatExpiry(isoOrSec) {
  if (!isoOrSec) return "";
  let ms = 0;
  if (typeof isoOrSec === "number") {
    ms = isoOrSec > 1e12 ? isoOrSec - Date.now() : isoOrSec * 1000 - Date.now();
  } else {
    const t = Date.parse(isoOrSec);
    if (!Number.isFinite(t)) return "";
    ms = t - Date.now();
  }
  if (ms <= 0) return "expired";
  const mins = Math.ceil(ms / 60000);
  if (mins >= 60) return `${Math.floor(mins / 60)}h ${mins % 60}m left`;
  return `${mins}m left`;
}

function formatDuration(sec) {
  const s = Math.max(0, Math.round(Number(sec || 0)));
  if (s >= 3600) return `${Math.floor(s / 3600)}h ${Math.floor((s % 3600) / 60)}m`;
  if (s >= 60) return `${Math.floor(s / 60)}m ${s % 60}s`;
  return `${s}s`;
}

function updateTtlBadge() {
  const txt = formatExpiry(state.oldestExpiresAt);
  if (!txt || !state.backend.online) {
    els.ttlBadge.hidden = true;
    return;
  }
  els.ttlBadge.textContent = `TTL: ${txt}`;
  els.ttlBadge.hidden = false;
}
setInterval(updateTtlBadge, 30000);

function getRadio(name, fallback) {
  const checked = document.querySelector(`input[name="${name}"]:checked`);
  return checked ? checked.value : fallback;
}

function setRadio(name, value) {
  const el = document.querySelector(`input[name="${name}"][value="${CSS.escape(String(value))}"]`);
  if (el) el.checked = true;
}

function getSelectedFormats() {
  const vals = [...document.querySelectorAll('input[name="afmt"]:checked')].map((el) => el.value);
  return vals.length ? vals : ["glb", "mixamo_zip"];
}

function syncQuickFromAdv() {
  const advVals = new Set(getSelectedFormats());
  document.querySelectorAll('input[name="qfmt"]').forEach((el) => {
    el.checked = advVals.has(el.value);
  });
  updateContextualVisibility();
}

function syncAdvFromQuick() {
  const qChecked = new Set([...document.querySelectorAll('input[name="qfmt"]:checked')].map((el) => el.value));
  document.querySelectorAll('input[name="afmt"]').forEach((el) => {
    if (QUICK_FMT_KEYS.has(el.value)) el.checked = qChecked.has(el.value);
  });
  updateContextualVisibility();
}

function markPresetModified() {
  if (state.suppressModTrack || !els.presetSelect.value) return;
  state.presetModified = true;
  els.presetModChip.hidden = false;
}

function clearPresetModified() {
  state.presetModified = false;
  els.presetModChip.hidden = true;
}

function updateContextualVisibility() {
  const model = getRadio("model", "trellis2");
  els.cardPixal3d.hidden = model !== "pixal3d";
  els.cardDirect3d.hidden = model !== "direct3d_v3";
  els.cardTriposplat.hidden = model !== "triposplat";

  const fmts = new Set(getSelectedFormats());
  if (els.blenderFbx.checked) fmts.add("fbx_blender");
  els.cardMixamo.hidden = !fmts.has("mixamo_zip") && !fmts.has("fbx_blender");
  els.cardPrint.hidden = !fmts.has("stl") && !fmts.has("3mf");
  els.cardQuad.hidden = !fmts.has("quad_glb") && !fmts.has("quad_obj");
}

function updateReexportOptionsVisibility() {
  const fmt = els.reexportFormat.value;
  els.rexPrintMm.hidden = fmt !== "stl" && fmt !== "3mf";
  els.rexMixamoH.hidden = fmt !== "mixamo_zip" && fmt !== "fbx_blender";
  els.rexMixamoYaw.hidden = fmt !== "mixamo_zip" && fmt !== "fbx_blender";
  els.rexQuadFaces.hidden = fmt !== "quad_glb" && fmt !== "quad_obj";
  els.rexQuadAngle.hidden = fmt !== "quad_glb" && fmt !== "quad_obj";
}

function loadSavedBackend() {
  try {
    const raw = sessionStorage.getItem(STORAGE_KEY) || localStorage.getItem(STORAGE_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === "object") {
      state.backend.mode = parsed.mode === "local" ? "local" : "colab";
      state.backend.url = String(parsed.url || "").replace(/\/+$/, "");
      state.backend.key = String(parsed.key || "");
      state.backend.remember = Boolean(localStorage.getItem(STORAGE_KEY));
    }
  } catch {
    // ignore storage errors
  }
}

function persistBackend() {
  const payload = JSON.stringify({
    mode: state.backend.mode,
    url: state.backend.url,
    key: state.backend.key,
  });
  try {
    sessionStorage.setItem(STORAGE_KEY, payload);
    if (state.backend.remember) localStorage.setItem(STORAGE_KEY, payload);
    else localStorage.removeItem(STORAGE_KEY);
  } catch {
    // ignore
  }
}

function clearBackend() {
  state.backend = { mode: "colab", url: "", key: "", remember: false, online: false, authError: false, streamMode: "sse" };
  state.capabilities = null;
  state.serverDefaults = null;
  state.usage = null;
  state.sysStatus = null;
  state.oldestExpiresAt = null;
  state.batchBundleUrl = "";
  if (state.cutoutBlobUrl) {
    URL.revokeObjectURL(state.cutoutBlobUrl);
    state.cutoutBlobUrl = "";
  }
  updateTtlBadge();
  syncBackendDependentUI();
  try {
    sessionStorage.removeItem(STORAGE_KEY);
    localStorage.removeItem(STORAGE_KEY);
  } catch {
    // ignore
  }
  updateGpuBadge(null);
  els.cntHistory.hidden = true;
  els.cntFiles.hidden = true;
  els.historyList.innerHTML = '<div class="st-list-empty">Connect a GPU backend to inspect your recent jobs and batches.</div>';
  els.filesList.innerHTML = '<div class="st-list-empty">Connect a GPU backend to browse, preview, download, or delete stored files.</div>';
}

function syncBackendDependentUI() {
  const connected = Boolean(state.backend.url && state.backend.online);
  els.defaultsOfflineNote.hidden = connected;
  els.defaultsControls.hidden = !connected;
  els.sysOfflineNote.hidden = connected;
  els.runtimeControls.hidden = !connected;
  const launchBtn = $("btn-launch-colab");
  if (launchBtn) launchBtn.hidden = connected;
  if (els.openGpuSetupBtn) els.openGpuSetupBtn.hidden = connected;
  const descOff = $("empty-desc-offline");
  const descOn = $("empty-desc-online");
  if (descOff) descOff.hidden = connected;
  if (descOn) descOn.hidden = !connected;
}

function updateCreateButtonLabel() {
  const model = getRadio("model", "trellis2");
  const q = getRadio("quality", "Balanced");
  const avg = state.usage?.avg_elapsed_s_by_model?.[model];
  const eta = avg ? `~${Math.round(avg)}s` : (QUALITY_PROFILES[q] || QUALITY_PROFILES.Balanced).eta;
  const count = state.imageFiles.length;
  els.createBtn.textContent = count > 1
    ? `Create Batch (${count} images)`
    : `Create 3D Model (${eta})`;
}

function updateGpuBadge(health, errMsg = "") {
  els.gpuBtn.classList.remove("is-online", "is-busy");
  if (!state.backend.url) {
    els.gpuText.textContent = "No GPU Connected · Setup";
    syncBackendDependentUI();
    renderAgentSnippet();
    return;
  }
  if (health) {
    const shortGpu = String(health.gpu || "GPU").replace("NVIDIA ", "").replace("Tesla ", "");
    if (state.backend.authError) {
      els.gpuBtn.classList.add("is-busy");
      els.gpuText.textContent = `${shortGpu} · Key Rejected`;
      syncBackendDependentUI();
      renderAgentSnippet();
      return;
    }
    const vram = health.vram_total_gb ? `${Number(health.vram_used_gb || 0).toFixed(1)}/${Number(health.vram_total_gb).toFixed(1)} GB` : "";
    const status = health.busy ? "Busy" : (health.exporting_count > 0 ? "Exporting" : "Idle");
    els.gpuBtn.classList.add("is-online");
    if (health.busy || health.exporting_count > 0) els.gpuBtn.classList.add("is-busy");
    els.gpuText.textContent = [shortGpu, vram, status].filter(Boolean).join(" · ");
    syncBackendDependentUI();
    if (health.tunnel_alive === false) {
      setWarning("Backend reports tunnel_alive: false. The public URL may drop soon.");
    }
    renderAgentSnippet();
    return;
  }
  els.gpuText.textContent = errMsg ? "GPU Offline · Check Settings" : "Connecting GPU...";
  syncBackendDependentUI();
  renderAgentSnippet();
}

function applyQualityProfile(qKey) {
  const prof = QUALITY_PROFILES[qKey] || QUALITY_PROFILES.Balanced;
  state.suppressModTrack = true;
  setRadio("mesh_res", prof.mesh_res);
  setRadio("tex_res", prof.tex_res);
  els.remeshRes.value = String(prof.remesh_res);
  els.uvRes.value = String(prof.uv_res);
  els.steps.value = String(prof.steps);
  els.shapeSteps.value = String(prof.shape_steps);
  els.bakeNormal.checked = Boolean(prof.bake_normal);
  els.bakeAo.checked = Boolean(prof.bake_ao);
  els.aoSamples.value = String(prof.ao_samples);
  els.targetFaces.value = String(prof.target_faces);
  els.outFaces.textContent = prof.target_faces.toLocaleString();
  updateRangeFill(els.targetFaces);
  state.suppressModTrack = false;
  updateCreateButtonLabel();
}

function applyOverrideValue(k, v) {
  if (k === "mesh_res") setRadio("mesh_res", v);
  else if (k === "tex_res") setRadio("tex_res", v);
  else if (k === "target_faces") { els.targetFaces.value = String(v); els.outFaces.textContent = Number(v).toLocaleString(); updateRangeFill(els.targetFaces); }
  else if (k === "steps") els.steps.value = String(v);
  else if (k === "shape_steps") els.shapeSteps.value = String(v);
  else if (k === "remesh_res") els.remeshRes.value = String(v);
  else if (k === "uv_res") els.uvRes.value = String(v);
  else if (k === "bake_normal") els.bakeNormal.checked = Boolean(v);
  else if (k === "bake_ao") els.bakeAo.checked = Boolean(v);
  else if (k === "ao_samples") els.aoSamples.value = String(v);
  else if (k === "max_input_side") els.maxInputSide.value = String(v);
  else if (k === "max_export_texture") els.maxExportTex.value = String(v);
  else if (k === "randomize_seed") { els.randSeed.checked = Boolean(v); els.seedInput.disabled = Boolean(v); }
  else if (k === "seed") els.seedInput.value = String(v);
  else if (k === "delight_input") els.delightInput.checked = Boolean(v);
  else if (k === "delight_strength") { els.delightStrength.value = String(v); els.outDelightStrength.textContent = Number(v).toFixed(2); updateRangeFill(els.delightStrength); }
  else if (k === "auto_fov") els.autoFov.checked = Boolean(v);
  else if (k === "camera_fov_deg") els.cameraFov.value = v == null ? "" : String(v);
  else if (k === "direct3d_upsample") els.d3dUpsample.checked = Boolean(v);
  else if (k === "triposplat_num_gaussians") els.gaussians.value = String(v);
  else if (k === "mixamo_height_m") { els.mixamoH.value = String(v); els.rexMixamoH.value = String(v); }
  else if (k === "mixamo_max_faces") els.mixamoMaxFaces.value = String(v);
  else if (k === "mixamo_rotate_y_deg") { els.mixamoYaw.value = String(v); els.outYaw.textContent = `${v}°`; els.rexMixamoYaw.value = String(v); updateRangeFill(els.mixamoYaw); }
  else if (k === "print_height_mm") { els.printMm.value = String(v); els.rexPrintMm.value = String(v); }
  else if (k === "quad_target_faces") { els.quadFaces.value = String(v); els.rexQuadFaces.value = String(v); }
  else if (k === "quad_sharp_angle") { els.quadAngle.value = String(v); els.rexQuadAngle.value = String(v); }
}

function applyPresetById(presetId) {
  const p = state.presets[presetId];
  if (!p) return;
  if (els.presetSelect) els.presetSelect.value = presetId;
  state.suppressModTrack = true;
  if (p.model) setRadio("model", p.model);
  if (p.quality) { setRadio("quality", p.quality); applyQualityProfile(p.quality); }
  if (p.bg_remover) setRadio("bg_remover", p.bg_remover);
  if (Array.isArray(p.formats) && p.formats.length) {
    const fset = new Set(p.formats);
    document.querySelectorAll('input[name="afmt"]').forEach((el) => { el.checked = fset.has(el.value); });
    syncQuickFromAdv();
  }
  if (p.overrides && typeof p.overrides === "object") {
    for (const [k, v] of Object.entries(p.overrides)) applyOverrideValue(k, v);
  }
  state.suppressModTrack = false;
  clearPresetModified();
  updateContextualVisibility();
  updateCreateButtonLabel();
  setStage(`Preset selected: ${p.label || presetId}`, null, 0);
}

// ---------------------------------------------------------------------------
// Authenticated fetch with Retry-After backoff (429/503/504/507) & 401 stop
// ---------------------------------------------------------------------------
function tunnelBypassHeaders(targetUrl = "") {
  const raw = String(targetUrl || state.backend.url || "");
  if (!raw) return {};
  try {
    const host = new URL(raw).hostname.toLowerCase();
    if (host.endsWith(".pinggy.link") || host.endsWith(".pinggy-free.link") || host.endsWith(".pinggy.io") || host.endsWith(".pinggy.online") || host.endsWith(".pinggy.net")) {
      return { "X-Pinggy-No-Screen": "1" };
    }
    if (host.endsWith(".tunnl.gg")) {
      return { "tunnl-skip-browser-warning": "1" };
    }
    if (host.endsWith(".serveousercontent.com") || host.endsWith(".serveo.net")) {
      return { "serveo-skip-browser-warning": "1" };
    }
  } catch (_) {}
  return {};
}

function normalizeApiUrl(rawUrl) {
  const s = String(rawUrl || "");
  if (!s) return "";
  if (!s.startsWith("http")) return `${state.backend.url}${s}`;
  if (!state.backend.url || !state.backend.url.startsWith("https://")) return s;
  try {
    const parsed = new URL(s);
    if (parsed.protocol === "http:" && (parsed.hostname === "127.0.0.1" || parsed.hostname === "localhost")) {
      return `${state.backend.url}${parsed.pathname}${parsed.search}${parsed.hash}`;
    }
  } catch (_) {}
  return s;
}

function authHeaders(extra = {}, targetUrl = "") {
  const h = { ...tunnelBypassHeaders(targetUrl), ...extra };
  if (state.backend.key) {
    h.Authorization = `Bearer ${state.backend.key}`;
    h["X-API-Key"] = state.backend.key;
  }
  return h;
}

function parseRetryAfterMs(headerVal) {
  if (!headerVal) return 0;
  const trimmed = String(headerVal).trim();
  const secs = Number(trimmed);
  if (Number.isFinite(secs) && secs >= 0) return Math.min(15000, Math.round(secs * 1000));
  const dt = Date.parse(trimmed);
  if (Number.isFinite(dt)) return Math.min(15000, Math.max(0, dt - Date.now()));
  return 0;
}

function abortableSleep(ms, signal) {
  if (ms <= 0) return Promise.resolve();
  if (signal?.aborted) return Promise.reject(new DOMException("Request cancelled", "AbortError"));
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => {
      signal?.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    function onAbort() {
      clearTimeout(t);
      reject(new DOMException("Request cancelled", "AbortError"));
    }
    signal?.addEventListener("abort", onAbort, { once: true });
  });
}

async function readJsonSafe(resp) {
  try {
    return await resp.json();
  } catch {
    return null;
  }
}

function isIdempotentRequest(options = {}) {
  const m = String(options.method || "GET").toUpperCase();
  if (m === "GET" || m === "HEAD" || m === "OPTIONS") return true;
  const hdrs = options.headers || {};
  return Object.keys(hdrs).some((k) => k.toLowerCase() === "idempotency-key");
}

function mergeTimeoutSignal(callerSignal, timeoutMs) {
  const ctrl = new AbortController();
  let timedOut = false;
  const onCallerAbort = () => ctrl.abort(callerSignal.reason || new DOMException("Request cancelled", "AbortError"));
  if (callerSignal) {
    if (callerSignal.aborted) {
      ctrl.abort(callerSignal.reason || new DOMException("Request cancelled", "AbortError"));
    } else {
      callerSignal.addEventListener("abort", onCallerAbort, { once: true });
    }
  }
  const timer = timeoutMs > 0 ? setTimeout(() => {
    timedOut = true;
    ctrl.abort(new DOMException("Request timed out", "TimeoutError"));
  }, timeoutMs) : null;
  return {
    signal: ctrl.signal,
    wasTimeout: () => timedOut,
    cleanup: () => {
      if (timer) clearTimeout(timer);
      callerSignal?.removeEventListener("abort", onCallerAbort);
    },
  };
}

async function apiFetch(path, options = {}, maxRetries = 2) {
  const url = normalizeApiUrl(path);
  let sameOrigin = !String(path || "").startsWith("http");
  if (!sameOrigin && state.backend.url) {
    try {
      sameOrigin = new URL(url).origin === new URL(state.backend.url).origin;
    } catch {
      sameOrigin = false;
    }
  }
  const timeoutMs = options.timeoutMs ?? 20000;
  const canRetryNet = isIdempotentRequest(options);
  let lastErr = null;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    if (options.signal?.aborted) {
      throw new DOMException("Request cancelled", "AbortError");
    }
    const merged = mergeTimeoutSignal(options.signal, timeoutMs);
    let resp;
    try {
      const { timeoutMs: _t, signal: _s, ...fetchOpts } = options;
      resp = await fetch(url, {
        ...fetchOpts,
        signal: merged.signal,
        headers: sameOrigin ? authHeaders(options.headers || {}, url) : { ...(options.headers || {}) },
      });
    } catch (err) {
      lastErr = err;
      if (options.signal?.aborted) {
        throw new DOMException("Request cancelled", "AbortError");
      }
      if (canRetryNet && attempt < maxRetries && (err.name === "TypeError" || merged.wasTimeout())) {
        const waitMs = Math.min(8000, 750 * 2 ** attempt) + Math.round(Math.random() * 250);
        await abortableSleep(waitMs, options.signal);
        continue;
      }
      if (merged.wasTimeout()) {
        throw new Error(`Request timed out after ${Math.round(timeoutMs / 1000)}s.`);
      }
      throw err;
    } finally {
      merged.cleanup();
    }
    if (resp.status === 401) {
      resp.body?.cancel?.().catch(() => {});
      const err = new Error("Session key expired or invalid (HTTP 401). Open Settings to enter a fresh key.");
      err.status = 401;
      throw err;
    }
    if (RETRYABLE_STATUSES.has(resp.status) && attempt < maxRetries) {
      const raMs = parseRetryAfterMs(resp.headers.get("Retry-After"));
      resp.body?.cancel?.().catch(() => {});
      const waitMs = raMs > 0 ? raMs : Math.min(8000, 1000 * 2 ** attempt) + Math.round(Math.random() * 250);
      await abortableSleep(waitMs, options.signal);
      continue;
    }
    return resp;
  }
  throw lastErr || new Error("Request failed after retries.");
}

// ---------------------------------------------------------------------------
// Image Input (single, 2-16 batch, remote URL) + Preprocess Before/After/Undo
// ---------------------------------------------------------------------------
function showPreviewObject(srcUrl, label, isBatch = false) {
  els.uploadImg.src = srcUrl;
  els.uploadName.textContent = label;
  els.preprocessBtn.hidden = isBatch || Boolean(state.imageUrl && !state.imageFiles.length);
  els.uploadEmpty.hidden = true;
  els.uploadWrap.hidden = false;
}

function setInputFiles(files, nameHint, keepPreprocessHistory = false) {
  const valid = [...files].filter((f) => {
    if (!f || f.size > MAX_IMAGE_MB * 1024 * 1024) return false;
    if (f.type) return f.type.startsWith("image/");
    return /\.(png|jpe?g|webp|avif|heic|bmp|tiff?)$/i.test(f.name || "");
  }).slice(0, MAX_BATCH_IMAGES);
  if (!valid.length) {
    setWarning(`No valid images selected (max ${MAX_IMAGE_MB} MB each, up to ${MAX_BATCH_IMAGES} images).`);
    return;
  }
  if (state.imageObjectUrl) URL.revokeObjectURL(state.imageObjectUrl);
  state.imageUrl = "";
  state.imageFiles = valid;
  state.imageName = nameHint || valid[0].name || "photo.png";
  if (!keepPreprocessHistory) {
    state.origImageFile = valid.length === 1 ? valid[0] : null;
    state.preprocessedFile = null;
    state.showingOriginal = false;
    els.comparePreprocessBtn.hidden = true;
    els.undoPreprocessBtn.hidden = true;
  }
  state.imageObjectUrl = URL.createObjectURL(valid[0]);
  showPreviewObject(
    state.imageObjectUrl,
    valid.length > 1 ? `${valid.length} images (batch)` : state.imageName,
    valid.length > 1,
  );
  setWarning("");
  updateCreateButtonLabel();
  setStage(
    valid.length > 1
      ? `Queued ${valid.length} images for batch. Click Create Batch when ready.`
      : `Loaded ${state.imageName}. Click Create 3D Model (or Preprocess first).`,
    null,
    0,
  );
}

function setInputImageUrl(url) {
  const clean = url.trim();
  if (!/^https?:\/\//i.test(clean)) {
    setWarning("Enter a valid http:// or https:// image URL.");
    return;
  }
  if (state.imageObjectUrl) URL.revokeObjectURL(state.imageObjectUrl);
  state.imageObjectUrl = "";
  state.imageFiles = [];
  state.origImageFile = null;
  state.preprocessedFile = null;
  state.showingOriginal = false;
  state.imageUrl = clean;
  try {
    state.imageName = new URL(clean).pathname.split("/").pop() || "remote_image.png";
  } catch {
    state.imageName = "remote_image.png";
  }
  els.comparePreprocessBtn.hidden = true;
  els.undoPreprocessBtn.hidden = true;
  showPreviewObject(clean, `URL: ${state.imageName}`, false);
  els.imgUrlRow.hidden = true;
  els.btnToggleImgUrl.setAttribute("aria-expanded", "false");
  setWarning("");
  updateCreateButtonLabel();
  setStage(`Loaded remote image URL (${state.imageName}). Click Create 3D Model.`, null, 0);
}

function clearInputFile() {
  if (state.imageObjectUrl) URL.revokeObjectURL(state.imageObjectUrl);
  state.imageFiles = [];
  state.imageUrl = "";
  state.imageName = "";
  state.imageObjectUrl = "";
  state.origImageFile = null;
  state.preprocessedFile = null;
  state.showingOriginal = false;
  els.fileInput.value = "";
  els.inImageUrl.value = "";
  els.uploadImg.removeAttribute("src");
  els.comparePreprocessBtn.hidden = true;
  els.undoPreprocessBtn.hidden = true;
  els.uploadWrap.hidden = true;
  els.uploadEmpty.hidden = false;
  updateCreateButtonLabel();
}

async function optimizeImageForUpload(file, maxSide = 2048, sizeThresholdBytes = 1.5 * 1024 * 1024) {
  if (!file || file.size <= sizeThresholdBytes) return file;
  if (!/^image\/(jpeg|jpg|webp|bmp|png)$/i.test(file.type || "")) return file;
  try {
    const bmp = await createImageBitmap(file);
    const scale = Math.min(1, maxSide / Math.max(bmp.width, bmp.height));
    const tw = Math.max(1, Math.round(bmp.width * scale));
    const th = Math.max(1, Math.round(bmp.height * scale));
    if (scale === 1 && file.type === "image/webp") {
      bmp.close();
      return file;
    }
    const canvas = document.createElement("canvas");
    canvas.width = tw;
    canvas.height = th;
    const ctx = canvas.getContext("2d");
    ctx.drawImage(bmp, 0, 0, tw, th);
    bmp.close();
    const outBlob = await new Promise((resolve) => canvas.toBlob(resolve, "image/webp", 0.92));
    if (!outBlob || outBlob.size >= file.size) return file;
    const nextName = (file.name || "input.webp").replace(/\.[a-z0-9]+$/i, "") + ".webp";
    return new File([outBlob], nextName, { type: "image/webp" });
  } catch {
    return file;
  }
}

async function makeSampleBlob(kind) {
  const safe = ["character", "sword", "chest", "helmet"].includes(kind) ? kind : "character";
  const resp = await fetch(`./samples/${safe}.webp`);
  if (!resp.ok) throw new Error(`Sample image failed to load (HTTP ${resp.status}).`);
  return await resp.blob();
}

// ---------------------------------------------------------------------------
// Lazy Three.js Viewer Mount & Cutout Preview
// ---------------------------------------------------------------------------
async function ensureViewer() {
  try {
    if (!state.viewerMod) {
      els.viewerStatus.textContent = "Loading 3D engine...";
      els.viewerStatus.hidden = false;
      state.viewerMod = await import(`./viewer.js?v=${APP_VERSION}`);
    }
    if (!state.viewer) {
      state.viewer = state.viewerMod.createViewer({
        mountEl: els.viewerMount,
        statusEl: els.viewerStatus,
        hudEl: els.viewerHud,
      });
    }
    return state.viewer;
  } catch (err) {
    console.error("Failed to initialize 3D viewer:", err);
    els.viewerStatus.textContent = "Could not load the 3D viewer engine. Check your connection or retry.";
    els.viewerStatus.hidden = false;
    throw err;
  }
}

function renderDownloadPills(artifacts, localBuffer = null, localMeta = null) {
  state.currentArtifacts = [...artifacts];
  els.dlPills.replaceChildren();
  for (const art of artifacts) {
    const [label, isPri] = FMT_LABELS[art.format] || [String(art.format || "FILE").toUpperCase(), false];
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = isPri ? "st-dl-pill pri" : "st-dl-pill";
    btn.textContent = `↓ ${label}${art.size_mb ? ` · ${Number(art.size_mb).toFixed(1)} MB` : ""}`;
    btn.addEventListener("click", () => downloadProtectedFile(art.url, art.filename, art.format !== "bundle_zip"));
    els.dlPills.appendChild(btn);
  }
  if (localBuffer && localMeta?.localDownload) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "st-dl-pill pri";
    btn.textContent = `↓ .GLB · ${localMeta.size_mb} MB`;
    btn.addEventListener("click", () => {
      const a = document.createElement("a");
      const url = URL.createObjectURL(new Blob([localBuffer], { type: "model/gltf-binary" }));
      a.href = url;
      a.download = localMeta.filename || `${localMeta.stem}.glb`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 5000);
    });
    els.dlPills.appendChild(btn);
  }
}

async function openGlbPreview(arrayBuffer, meta = {}, artifacts = [], bundleUrl = "", cutoutUrl = "") {
  switchRightTab("preview");
  els.emptyBox.hidden = true;
  els.resultBox.hidden = false;
  const viewer = await ensureViewer();
  viewer.setActive?.(true);
  viewer.loadBuffer(arrayBuffer, meta);

  const allArts = [...artifacts];
  if (bundleUrl && !allArts.some((a) => a.format === "bundle_zip")) {
    allArts.push({ format: "bundle_zip", filename: `${meta.stem || "model"}_bundle.zip`, url: bundleUrl });
  }
  if (state.batchBundleUrl && !allArts.some((a) => a.url === state.batchBundleUrl)) {
    allArts.push({ format: "bundle_zip", filename: "batch_bundle.zip", url: state.batchBundleUrl });
  }
  renderDownloadPills(allArts, arrayBuffer, meta);

  state.activeCutoutUrl = cutoutUrl || "";
  if (state.cutoutBlobUrl) {
    URL.revokeObjectURL(state.cutoutBlobUrl);
    state.cutoutBlobUrl = "";
  }
  els.cutoutBox.hidden = true;
  els.cutoutImg.removeAttribute("src");
  els.btnShowCutout.hidden = !state.activeCutoutUrl;
  els.btnShowCutout.textContent = "View Cutout";

  els.reexportBar.hidden = !state.activeResultJobId || !state.backend.url;
  updateReexportOptionsVisibility();

  const parts = [meta.stem || "model"];
  if (meta.faces) parts.push(`${Number(meta.faces).toLocaleString()} tris`);
  if (meta.size_mb) parts.push(`${Number(meta.size_mb).toFixed(2)} MB`);
  if (meta.elapsed_s) parts.push(`${meta.elapsed_s}s`);
  els.resultStats.textContent = parts.join(" · ");
}

function closePreview() {
  state.viewer?.setActive?.(false);
  if (state.cutoutBlobUrl) {
    URL.revokeObjectURL(state.cutoutBlobUrl);
    state.cutoutBlobUrl = "";
  }
  els.cutoutImg.removeAttribute("src");
  els.resultBox.hidden = true;
  els.cutoutBox.hidden = true;
  els.emptyBox.hidden = false;
}

// ---------------------------------------------------------------------------
// Live Capabilities, Presets, Config, Telemetry & Usage Sync
// ---------------------------------------------------------------------------
function applyServerCapabilities(cap) {
  state.capabilities = cap;

  // 1. Live presets
  if (cap?.presets && typeof cap.presets === "object" && !Array.isArray(cap.presets)) {
    state.presets = { ...FALLBACK_PRESETS, ...cap.presets };
  }

  // 2. Model VRAM / lazy badges + rich tooltips
  if (Array.isArray(cap?.models)) {
    for (const m of cap.models) {
      const card = document.querySelector(`[data-model-card="${CSS.escape(m.id)}"]`);
      const tag = document.querySelector(`[data-mtag="${CSS.escape(m.id)}"]`);
      if (tag) {
        const vram = m.min_vram_gb ? `${Math.round(m.min_vram_gb)}G` : "";
        tag.textContent = `${vram}${m.lazy_install ? "↓" : ""}`;
      }
      if (card) {
        const parts = [m.label, m.best_for].filter(Boolean);
        if (m.download_size_gb) parts.push(`Download: ${m.download_size_gb} GB${m.lazy_install ? " (lazy)" : ""}`);
        if (m.license) parts.push(`License: ${m.license}`);
        card.title = parts.join("\n");
      }
    }
  }

  // 3. Re-export formats dropdown
  const fmts = cap?.formats;
  if (fmts && typeof fmts === "object") {
    const keys = Array.isArray(fmts) ? fmts.map((f) => f.id || f) : Object.keys(fmts);
    if (keys.length) {
      const prev = els.reexportFormat.value;
      els.reexportFormat.replaceChildren();
      for (const k of keys) {
        if (k === "glb") continue;
        const opt = document.createElement("option");
        opt.value = k;
        opt.textContent = (FMT_LABELS[k] || [k.toUpperCase()])[0];
        els.reexportFormat.appendChild(opt);
      }
      if (keys.includes(prev)) els.reexportFormat.value = prev;
      updateReexportOptionsVisibility();
    }
  }

  // 4. Availability badges
  const avail = cap?.availability || {};
  const quadInstalled = Boolean(avail.quad_remesh?.primary?.installed || avail.quad_remesh?.fallback?.downloaded);
  document.querySelectorAll('[data-avail="quad"]').forEach((el) => {
    el.textContent = quadInstalled ? "ready" : "lazy";
  });
  els.tagFbxAvail.textContent = avail.blender_fbx ? "ready" : "~350M";
  const usdzOk = avail.usdz !== false;
  [els.qfmtUsdzLbl, els.afmtUsdzLbl].forEach((lbl) => {
    lbl.classList.toggle("is-unavailable", !usdzOk);
    lbl.title = usdzOk ? "iOS AR Quick Look (.USDZ)" : "OpenUSD unavailable on this backend";
  });
}

function applyServerConfigToUI(cfg, syncWorkspace = false) {
  if (!cfg || typeof cfg !== "object") return;
  state.serverDefaults = cfg;
  if (cfg.default_model) els.cfgDefModel.value = cfg.default_model;
  if (cfg.default_quality) els.cfgDefQuality.value = cfg.default_quality;
  if (cfg.default_bg_remover) els.cfgDefBg.value = cfg.default_bg_remover;
  if (cfg.idle_shutdown_minutes !== undefined) els.cfgIdleMin.value = String(cfg.idle_shutdown_minutes);
  if (cfg.file_ttl_minutes !== undefined) els.cfgTtlMin.value = String(cfg.file_ttl_minutes);
  if (cfg.rate_limit_per_min !== undefined) els.cfgRateLimit.value = String(cfg.rate_limit_per_min);
  if (cfg.enable_blender_fbx !== undefined) els.cfgEnableFbx.checked = Boolean(cfg.enable_blender_fbx);

  // Sync GPU-safe defaults into the workspace on initial connect (e.g. Fast & 45k Mixamo on T4)
  if (syncWorkspace && !els.presetSelect.value) {
    state.suppressModTrack = true;
    if (cfg.default_model) setRadio("model", cfg.default_model);
    if (cfg.default_quality) { setRadio("quality", cfg.default_quality); applyQualityProfile(cfg.default_quality); }
    if (cfg.default_bg_remover) setRadio("bg_remover", cfg.default_bg_remover);
    if (cfg.mixamo_max_faces !== undefined) els.mixamoMaxFaces.value = String(cfg.mixamo_max_faces);
    if (cfg.max_input_side !== undefined) els.maxInputSide.value = String(cfg.max_input_side);
    if (cfg.max_export_texture !== undefined) els.maxExportTex.value = String(cfg.max_export_texture);
    if (Array.isArray(cfg.default_formats) && cfg.default_formats.length) {
      const fset = new Set(cfg.default_formats);
      document.querySelectorAll('input[name="afmt"]').forEach((el) => { el.checked = fset.has(el.value); });
      syncQuickFromAdv();
    }
    state.suppressModTrack = false;
    updateContextualVisibility();
    updateCreateButtonLabel();
  }
}

function renderTelemetry(sys) {
  state.sysStatus = sys;
  if (!sys) return;
  const u = sys.usage || {};
  state.usage = u;
  els.teleVram.textContent = sys.vram_total_gb ? `${Number(sys.vram_used_gb || 0).toFixed(1)} / ${Number(sys.vram_total_gb).toFixed(1)} GB` : "—";
  els.teleGpu.textContent = String(sys.gpu || "GPU").replace("NVIDIA ", "");
  els.teleRam.textContent = sys.ram_total_gb ? `${Number(sys.ram_avail_gb || 0).toFixed(1)} GB free` : "—";
  els.teleUtil.textContent = `GPU util ${sys.gpu_util_pct ?? 0}%`;
  els.teleDisk.textContent = sys.disk_free_gb != null ? `${Number(sys.disk_free_gb).toFixed(1)} GB` : "—";
  const outMb = Number(u.outputs?.size_mb || 0) + Number(u.previews?.size_mb || 0);
  els.teleStorage.textContent = `${(u.outputs?.count || 0) + (u.previews?.count || 0)} files · ${outMb.toFixed(1)} MB`;
  els.teleQueue.textContent = `${sys.queue_depth ?? 0} queued · ${sys.exporting_count ?? 0} exp`;
  els.teleUptime.textContent = `Up ${formatDuration(sys.uptime_s)} · ${u.total_jobs ?? 0} jobs`;

  const loaded = Array.isArray(sys.loaded_standalone_models) && sys.loaded_standalone_models.length
    ? sys.loaded_standalone_models.join(", ")
    : "none";
  const avgKeys = Object.entries(u.avg_elapsed_s_by_model || {}).map(([m, s]) => `${m}: ${Math.round(s)}s`).join(", ");
  els.teleDetails.textContent = `Tunnel: ${sys.tunnel_alive ? "alive" : "down"} · Loaded lazy models: ${loaded}${avgKeys ? ` · Avg speed: ${avgKeys}` : ""}`;

  if (sys.idle_shutdown_remaining_s != null && sys.idle_shutdown_minutes > 0) {
    els.idleCountdownNote.hidden = false;
    els.idleCountdownNote.textContent = `Auto-shutdown armed: runtime will disconnect in ${formatDuration(sys.idle_shutdown_remaining_s)} if idle.`;
  } else {
    els.idleCountdownNote.hidden = true;
  }

  state.oldestExpiresAt = u.outputs?.oldest_expires_at || u.previews?.oldest_expires_at || null;
  updateTtlBadge();
  updateCreateButtonLabel();
}

async function fetchCapabilitiesAndConfig(syncWorkspace = false) {
  if (!state.backend.url) return { authOk: false, authStatus: 0 };
  let authOk = true;
  let authStatus = 200;
  try {
    const capResp = await apiFetch("/api/v1/capabilities", {}, 0);
    if (capResp.ok) applyServerCapabilities(await capResp.json());
  } catch (err) {
    if (err?.status === 401) { authOk = false; authStatus = 401; }
  }
  try {
    const cfgResp = await apiFetch("/api/v1/config", {}, 0);
    if (cfgResp.ok) {
      const cfg = await cfgResp.json();
      applyServerConfigToUI(cfg.defaults || cfg, syncWorkspace);
    } else if (cfgResp.status === 401) {
      authOk = false;
      authStatus = 401;
    }
  } catch (err) {
    if (err?.status === 401) { authOk = false; authStatus = 401; }
  }
  if (!authOk) {
    state.backend.authError = true;
    return { authOk: false, authStatus };
  }
  state.backend.authError = false;
  try {
    const sysResp = await apiFetch("/api/v1/system/status", {}, 0);
    if (sysResp.ok) renderTelemetry(await sysResp.json());
  } catch (err) {
    if (err?.status === 401) {
      state.backend.authError = true;
      return { authOk: false, authStatus: 401 };
    }
  }
  refreshCountsOnly();
  return { authOk: true, authStatus: 200 };
}

async function refreshCountsOnly() {
  if (!state.backend.url || !state.backend.online) return;
  try {
    const [jr, fr, pr] = await Promise.all([
      apiFetch("/api/v1/jobs", {}, 0).then((r) => (r.ok ? r.json() : null)).catch(() => null),
      apiFetch("/api/v1/files", {}, 0).then((r) => (r.ok ? r.json() : null)).catch(() => null),
      apiFetch("/api/v1/previews", {}, 0).then((r) => (r.ok ? r.json() : null)).catch(() => null),
    ]);
    const jCount = Array.isArray(jr?.jobs) ? jr.jobs.length : 0;
    const fCount = (Array.isArray(fr?.files) ? fr.files.length : 0) + (Array.isArray(pr?.previews) ? pr.previews.length : 0);
    els.cntHistory.textContent = String(jCount);
    els.cntHistory.hidden = jCount === 0;
    els.cntFiles.textContent = String(fCount);
    els.cntFiles.hidden = fCount === 0;
  } catch { /* ignore */ }
}

async function checkHealth(showInModal = false, syncWorkspace = false) {
  const url = state.backend.url;
  if (!url) {
    state.backend.authError = false;
    updateGpuBadge(null);
    return false;
  }
  const t0 = performance.now();
  try {
    const resp = await fetch(`${url}/health`, { headers: authHeaders({}, url), signal: AbortSignal.timeout(8000) });
    if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
    const data = await resp.json();
    const ms = Math.round(performance.now() - t0);
    state.backend.online = true;
    state.backend.authError = false;
    state.backend.streamMode = data.streaming_hint === "poll" ? "poll" : "sse";
    const syncRes = await fetchCapabilitiesAndConfig(syncWorkspace);
    if (!syncRes.authOk && syncRes.authStatus === 401) {
      state.backend.authError = true;
      updateGpuBadge(data);
      const authMsg = "GPU is reachable, but the session key was rejected (HTTP 401). Open Settings to update your key.";
      setWarning(authMsg);
      if (showInModal) setModalStatus(authMsg, true);
      return false;
    }
    updateGpuBadge(data);
    if (showInModal) {
      const tunnelNote = data.tunnel_alive === false ? " (⚠ tunnel_alive: false)" : "";
      const prov = data.tunnel_provider ? ` via ${data.tunnel_provider}` : "";
      setModalStatus(`Connected to ${data.gpu || "GPU"}${prov} (${ms} ms) · Queue: ${data.queue_depth ?? 0}${tunnelNote}`);
    }
    return true;
  } catch (err) {
    state.backend.online = false;
    state.backend.authError = false;
    updateGpuBadge(null, err.message);
    if (showInModal) {
      const mixed = location.protocol === "https:" && url.startsWith("http://");
      setModalStatus(
        mixed
          ? "Blocked: HTTPS page cannot call an http:// local URL directly. Use an HTTPS endpoint for your local GPU server."
          : `Connection failed: ${err.message}. Check URL and confirm the server is running.`,
        true,
      );
    }
    return false;
  }
}

// ---------------------------------------------------------------------------
// History & Files Tabs (GET /jobs, /batches, /files, /previews)
// ---------------------------------------------------------------------------
function statusPillClass(st) {
  if (st === "succeeded" || st === "partial") return "st-status-pill is-ok";
  if (st === "failed" || st === "cancelled") return "st-status-pill is-err";
  return "st-status-pill is-run";
}

async function refreshHistoryTab() {
  if (!state.backend.url || !state.backend.online) {
    els.historyList.innerHTML = '<div class="st-list-empty">Connect a GPU backend to inspect your recent jobs and batches.</div>';
    return;
  }
  els.historyList.innerHTML = '<div class="st-list-empty">Loading history...</div>';
  try {
    const [jr, br] = await Promise.all([
      apiFetch("/api/v1/jobs", {}, 0).then((r) => (r.ok ? r.json() : { jobs: [] })),
      apiFetch("/api/v1/batches", {}, 0).then((r) => (r.ok ? r.json() : { batches: [] })).catch(() => ({ batches: [] })),
    ]);
    const jobs = Array.isArray(jr.jobs) ? jr.jobs : [];
    const batches = Array.isArray(br.batches) ? br.batches : [];
    els.cntHistory.textContent = String(jobs.length);
    els.cntHistory.hidden = jobs.length === 0;

    if (!jobs.length && !batches.length) {
      els.historyList.innerHTML = '<div class="st-list-empty">No jobs yet in this session. Upload an image and click <strong>Create 3D Model</strong>.</div>';
      return;
    }
    els.historyList.replaceChildren();

    for (const b of batches) {
      const row = document.createElement("div");
      row.className = "st-list-row";
      const meta = document.createElement("div");
      meta.className = "st-list-meta";
      const nameEl = document.createElement("div");
      nameEl.className = "st-list-name";
      nameEl.textContent = `Batch ${String(b.batch_id || "").slice(0, 8)} `;
      const pillEl = document.createElement("span");
      pillEl.className = statusPillClass(b.status);
      pillEl.textContent = String(b.status || "");
      nameEl.appendChild(pillEl);
      meta.appendChild(nameEl);
      const sub = document.createElement("div");
      sub.className = "st-list-sub";
      sub.textContent = `${(b.jobs || b.job_ids || []).length} items · ${b.model || ""}`;
      meta.appendChild(sub);
      const acts = document.createElement("div");
      acts.className = "st-list-actions";
      const dl = document.createElement("button");
      dl.type = "button"; dl.className = "st-mini-btn st-ca-connect-btn"; dl.textContent = "Bundle ZIP";
      dl.addEventListener("click", () => downloadProtectedFile(`${state.backend.url}/api/v1/batches/${b.batch_id}/bundle.zip`, `batch_${b.batch_id}.zip`, false));
      acts.appendChild(dl);
      if (!TERMINAL_STATUSES.has(b.status)) {
        const c = document.createElement("button");
        c.type = "button"; c.className = "st-mini-btn is-danger"; c.textContent = "Cancel";
        c.addEventListener("click", async () => {
          await apiFetch(`/api/v1/batches/${b.batch_id}`, { method: "DELETE" }, 0).catch(() => {});
          refreshHistoryTab();
        });
        acts.appendChild(c);
      }
      row.append(meta, acts);
      els.historyList.appendChild(row);
    }

    for (const j of jobs) {
      const row = document.createElement("div");
      row.className = "st-list-row";
      const meta = document.createElement("div");
      meta.className = "st-list-meta";
      const nameDiv = document.createElement("div");
      nameDiv.className = "st-list-name";
      const stem = j.result?.stem || j.filename || j.job_id.slice(0, 8);
      const titleSpan = document.createElement("span");
      titleSpan.textContent = stem;
      const pill = document.createElement("span");
      pill.className = statusPillClass(j.status);
      pill.textContent = j.status;
      nameDiv.append(titleSpan, pill);
      const sub = document.createElement("div");
      sub.className = "st-list-sub";
      const parts = [j.preset || j.model || "trellis2", j.quality || ""];
      if (j.result?.faces) parts.push(`${Number(j.result.faces).toLocaleString()} tris`);
      if (j.result?.elapsed_s) parts.push(`${j.result.elapsed_s}s`);
      if (j.expires_at) parts.push(formatExpiry(j.expires_at));
      sub.textContent = parts.filter(Boolean).join(" · ");
      meta.append(nameDiv, sub);

      const acts = document.createElement("div");
      acts.className = "st-list-actions";
      if (j.status === "succeeded" || j.status === "partial") {
        const viewBtn = document.createElement("button");
        viewBtn.type = "button"; viewBtn.className = "st-mini-btn st-ca-connect-btn"; viewBtn.textContent = "Preview";
        viewBtn.addEventListener("click", () => showJobResult(j).catch((e) => setWarning(e.message)));
        const zipBtn = document.createElement("button");
        zipBtn.type = "button"; zipBtn.className = "st-mini-btn"; zipBtn.textContent = "ZIP";
        zipBtn.addEventListener("click", () => {
          const url = j.result?.bundle_url || `${state.backend.url}/api/v1/jobs/${j.job_id}/bundle.zip`;
          downloadProtectedFile(url, `${stem}_bundle.zip`, false);
        });
        acts.append(viewBtn, zipBtn);
      } else if (!TERMINAL_STATUSES.has(j.status)) {
        const cancelBtn = document.createElement("button");
        cancelBtn.type = "button"; cancelBtn.className = "st-mini-btn is-danger"; cancelBtn.textContent = "Cancel";
        cancelBtn.addEventListener("click", async () => {
          await apiFetch(`/api/v1/jobs/${j.job_id}`, { method: "DELETE" }, 0).catch(() => {});
          refreshHistoryTab();
        });
        acts.appendChild(cancelBtn);
      }
      row.append(meta, acts);
      els.historyList.appendChild(row);
    }
  } catch (err) {
    els.historyList.textContent = "";
    const errEl = document.createElement("div");
    errEl.className = "st-list-empty";
    errEl.textContent = `Could not load history: ${err.message}`;
    els.historyList.appendChild(errEl);
  }
}

async function refreshFilesTab() {
  if (!state.backend.url || !state.backend.online) {
    els.filesList.innerHTML = '<div class="st-list-empty">Connect a GPU backend to browse, preview, download, or delete stored files.</div>';
    return;
  }
  els.filesList.innerHTML = '<div class="st-list-empty">Loading stored files...</div>';
  try {
    const [fr, pr] = await Promise.all([
      apiFetch("/api/v1/files", {}, 0).then((r) => (r.ok ? r.json() : { files: [] })),
      apiFetch("/api/v1/previews", {}, 0).then((r) => (r.ok ? r.json() : { previews: [] })).catch(() => ({ previews: [] })),
    ]);
    const files = (fr.files || []).map((f) => ({ ...f, kind: "file" }));
    const previews = (pr.previews || []).map((p) => ({ ...p, kind: "preview" }));
    const all = [...files, ...previews];
    els.cntFiles.textContent = String(all.length);
    els.cntFiles.hidden = all.length === 0;

    if (!all.length) {
      els.filesList.innerHTML = '<div class="st-list-empty">No generated files stored right now. Outputs expire automatically after your TTL (default 60 min).</div>';
      return;
    }
    els.filesList.replaceChildren();

    for (const item of all) {
      const row = document.createElement("div");
      row.className = "st-list-row";
      const meta = document.createElement("div");
      meta.className = "st-list-meta";
      const nameDiv = document.createElement("div");
      nameDiv.className = "st-list-name";
      const nameSpan = document.createElement("span");
      nameSpan.textContent = item.filename || item.name || "file";
      const tag = document.createElement("span");
      tag.className = "st-status-pill";
      tag.textContent = item.kind === "preview" ? "preview" : (item.format || "output");
      nameDiv.append(nameSpan, tag);
      const sub = document.createElement("div");
      sub.className = "st-list-sub";
      const parts = [];
      if (item.size_mb != null) parts.push(`${Number(item.size_mb).toFixed(2)} MB`);
      if (item.expires_at) parts.push(formatExpiry(item.expires_at));
      sub.textContent = parts.join(" · ") || "stored on GPU";
      meta.append(nameDiv, sub);

      const acts = document.createElement("div");
      acts.className = "st-list-actions";
      const dlUrl = item.url || `${state.backend.url}/api/v1/${item.kind === "preview" ? "previews" : "files"}/${encodeURIComponent(item.filename)}`;
      if (/\.glb$/i.test(item.filename || "")) {
        const pv = document.createElement("button");
        pv.type = "button"; pv.className = "st-mini-btn st-ca-connect-btn"; pv.textContent = "3D View";
        pv.addEventListener("click", async () => {
          try {
            const ab = await _fetchPreviewArrayBuffer(dlUrl, 30000);
            state.activeResultJobId = null;
            await openGlbPreview(ab, { stem: item.filename.replace(/\.glb$/i, ""), size_mb: item.size_mb }, [{ format: "glb", filename: item.filename, url: dlUrl }]);
          } catch (e) { setWarning(e.message); }
        });
        acts.appendChild(pv);
      }
      const dl = document.createElement("button");
      dl.type = "button"; dl.className = "st-mini-btn"; dl.textContent = "Download";
      dl.addEventListener("click", () => downloadProtectedFile(dlUrl, item.filename, false));
      const del = document.createElement("button");
      del.type = "button"; del.className = "st-mini-btn is-danger"; del.textContent = "Delete";
      del.addEventListener("click", async () => {
        const ep = item.kind === "preview"
          ? `/api/v1/previews/${encodeURIComponent(item.filename)}`
          : `/api/v1/files/${encodeURIComponent(item.filename)}`;
        await apiFetch(ep, { method: "DELETE" }, 0).catch(() => {});
        refreshFilesTab();
      });
      acts.append(dl, del);
      row.append(meta, acts);
      els.filesList.appendChild(row);
    }
  } catch (err) {
    els.filesList.textContent = "";
    const errEl = document.createElement("div");
    errEl.className = "st-list-empty";
    errEl.textContent = `Could not load files: ${err.message}`;
    els.filesList.appendChild(errEl);
  }
}

// ---------------------------------------------------------------------------
// Zero-GPU Preprocess (with Before/After & Undo), Downloads & Re-Export
// ---------------------------------------------------------------------------
async function runPreprocessPreview() {
  if (state.preprocessAbort) {
    state.preprocessAbort.abort();
    return;
  }
  if (!state.imageFiles.length) return;
  if (!state.backend.url) {
    setWarning("Connect a Colab or Local GPU first to use zero-GPU preprocessing.");
    openSettingsDialog();
    return;
  }
  const sourceFile = state.origImageFile || state.imageFiles[0];
  const controller = new AbortController();
  state.preprocessAbort = controller;
  setWarning("");
  els.preprocessBtn.textContent = "Cancel";
  els.preprocessBtn.classList.add("is-danger");
  setStage("Running zero-GPU preprocessing preview...", null, 0);
  try {
    const fd = new FormData();
    fd.append("file", sourceFile, state.imageName || "input.png");
    fd.append("processor", "delight");
    fd.append("strength", String(Number(els.delightStrength.value || 0.55)));
    const resp = await apiFetch("/api/v1/preprocess?response=png", { method: "POST", body: fd, signal: controller.signal }, 1);
    if (!resp.ok) {
      const errData = await resp.json().catch(() => ({}));
      throw new Error(errData?.error?.message || `HTTP ${resp.status}`);
    }
    let blob = null;
    const ctype = (resp.headers.get("content-type") || "").toLowerCase();
    if (ctype.startsWith("image/")) {
      blob = await resp.blob();
    } else {
      const data = await resp.json();
      const previewUrl = data.preview_url || data.url || data.image_url;
      if (previewUrl) blob = await (await apiFetch(previewUrl, { signal: controller.signal }, 1)).blob();
    }
    if (blob) {
      state.origImageFile = sourceFile;
      state.preprocessedFile = new File([blob], state.imageName || "preprocessed.png", { type: blob.type || "image/png" });
      state.showingOriginal = false;
      setInputFiles([state.preprocessedFile], state.imageName, true);
      els.comparePreprocessBtn.hidden = false;
      els.comparePreprocessBtn.textContent = "Before";
      els.undoPreprocessBtn.hidden = false;
      setStage("Zero-GPU delighting applied — toggle Before/After or click Undo.", null, 0);
    } else {
      setStage("Preprocess completed.", null, 0);
    }
  } catch (err) {
    if (err.name === "AbortError") setStage("Preprocessing cancelled.", null, 0);
    else setWarning(`Preprocess failed: ${err.message}`);
  } finally {
    state.preprocessAbort = null;
    els.preprocessBtn.classList.remove("is-danger");
    els.preprocessBtn.textContent = "Preprocess";
  }
}

async function streamWithResume(url, { stallMs = 20000, maxAttempts = 3, signal = null, onProgress = null } = {}) {
  const chunks = [];
  let received = 0;
  let total = 0;
  let etag = "";
  let mimeType = "application/octet-stream";

  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    if (signal?.aborted) throw new DOMException("Download cancelled", "AbortError");
    const ctrl = new AbortController();
    let stalled = false;
    let stallTimer = null;
    const resetStall = () => {
      if (stallTimer) clearTimeout(stallTimer);
      stallTimer = setTimeout(() => {
        stalled = true;
        ctrl.abort(new DOMException("Download stalled", "TimeoutError"));
      }, stallMs);
    };
    const onCallerAbort = () => ctrl.abort(signal.reason || new DOMException("Download cancelled", "AbortError"));
    if (signal) signal.addEventListener("abort", onCallerAbort, { once: true });

    try {
      const headers = {};
      if (received > 0) {
        headers.Range = `bytes=${received}-`;
        if (etag) headers["If-Range"] = etag;
      }
      resetStall();
      const resp = await apiFetch(url, { headers, signal: ctrl.signal, timeoutMs: 0 }, 0);
      if (!resp.ok && resp.status !== 206) {
        throw new Error(`HTTP ${resp.status}`);
      }
      if (resp.status === 200 && received > 0) {
        // Server ignored Range or ETag changed: restart cleanly from byte 0
        chunks.length = 0;
        received = 0;
      }
      mimeType = resp.headers.get("content-type") || mimeType;
      const newEtag = resp.headers.get("etag") || "";
      if (newEtag) etag = newEtag;
      if (resp.status === 206) {
        const cr = resp.headers.get("content-range") || "";
        const m = cr.match(/\/(\d+)$/);
        if (m) total = Number(m[1]);
      } else {
        const cl = Number(resp.headers.get("content-length") || 0);
        if (cl > 0) total = cl;
      }
      if (!resp.body || !resp.body.getReader) {
        const buf = await resp.arrayBuffer();
        chunks.push(new Uint8Array(buf));
        received += buf.byteLength;
        onProgress?.(received, total || received);
        break;
      }
      const reader = resp.body.getReader();
      try {
        while (true) {
          resetStall();
          const { done, value } = await reader.read();
          if (done) break;
          chunks.push(value);
          received += value.byteLength;
          onProgress?.(received, total);
        }
      } finally {
        reader.cancel?.().catch(() => {});
      }
      if (total === 0 || received >= total) break;
    } catch (err) {
      if (signal?.aborted) throw new DOMException("Download cancelled", "AbortError");
      if (err.status === 401 || attempt >= maxAttempts - 1) throw err;
      if (!stalled && err.name === "AbortError") throw err;
      await abortableSleep(Math.min(4000, 600 * 2 ** attempt), signal);
    } finally {
      if (stallTimer) clearTimeout(stallTimer);
      signal?.removeEventListener("abort", onCallerAbort);
    }
  }

  const out = new Uint8Array(received);
  let offset = 0;
  for (const c of chunks) {
    out.set(c, offset);
    offset += c.byteLength;
  }
  return { buffer: out.buffer, mimeType };
}

async function downloadProtectedFile(fileUrl, filename, canDeleteSingle = true) {
  try {
    setStage(`Downloading ${filename || "file"}...`, 0.94, 3);
    const { buffer, mimeType } = await streamWithResume(fileUrl, {
      stallMs: 25000,
      maxAttempts: 3,
      onProgress: (got, tot) => {
        if (tot > 0) {
          const pct = Math.min(99, Math.round((got / tot) * 100));
          setStage(`Downloading ${filename || "file"} (${(got / 1048576).toFixed(1)}/${(tot / 1048576).toFixed(1)} MB · ${pct}%)...`, 0.94, 3);
        }
      },
    });
    const blob = new Blob([buffer], { type: mimeType });
    const a = document.createElement("a");
    const objUrl = URL.createObjectURL(blob);
    a.href = objUrl;
    a.download = filename || "model";
    a.click();
    setTimeout(() => URL.revokeObjectURL(objUrl), 5000);
    // Only delete individual output files (never bundle.zip!)
    if (canDeleteSingle && els.chkDeleteAfterDl.checked && filename && !/bundle\.zip$/i.test(filename)) {
      apiFetch(`/api/v1/files/${encodeURIComponent(filename)}`, { method: "DELETE" }, 0)
        .then(() => refreshCountsOnly())
        .catch(() => {});
    }
  } catch (err) {
    setWarning(`Download failed: ${err.message}`);
  }
}

async function runReexport() {
  if (state.reexportAbort) {
    state.reexportAbort.abort();
    return;
  }
  if (!state.activeResultJobId || !state.backend.url) return;
  const format = els.reexportFormat.value;
  const controller = new AbortController();
  state.reexportAbort = controller;
  els.reexportBtn.textContent = "Cancel";
  els.reexportBtn.classList.add("is-danger");
  setStage(`Re-exporting ${format} (no GPU re-run)...`, null, 3);
  try {
    const body = {
      formats: [format],
      overrides: {
        mixamo_height_m: Number(els.rexMixamoH.value || els.mixamoH.value || 1.75),
        mixamo_rotate_y_deg: Number(els.rexMixamoYaw.value || els.mixamoYaw.value || 0),
        print_height_mm: Number(els.rexPrintMm.value || els.printMm.value || 100),
        quad_target_faces: Number(els.rexQuadFaces.value || els.quadFaces.value || 8000),
        quad_sharp_angle: Number(els.rexQuadAngle.value || els.quadAngle.value || 45),
      },
    };
    const resp = await apiFetch(`/api/v1/jobs/${state.activeResultJobId}/export`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: controller.signal,
    }, 1);
    const data = await resp.json();
    if (!resp.ok) throw new Error(data?.error?.message || `HTTP ${resp.status}`);
    const added = Array.isArray(data.files) ? data.files : (data.file ? [data.file] : (data.url ? [data] : []));
    if (added.length) {
      const merged = [...state.currentArtifacts];
      for (const f of added) {
        if (f.url && !merged.some((m) => m.url === f.url)) merged.push(f);
      }
      renderDownloadPills(merged);
      setStage(`Exported ${format} without re-running the GPU!`, null, 3);
      refreshCountsOnly();
    } else {
      setStage(`Re-export finished (${format}).`, null, 3);
    }
  } catch (err) {
    if (err.name === "AbortError") setStage("Re-export cancelled.", null, 3);
    else setWarning(`Re-export failed: ${err.message}`);
  } finally {
    state.reexportAbort = null;
    els.reexportBtn.classList.remove("is-danger");
    els.reexportBtn.textContent = "Export";
  }
}

// ---------------------------------------------------------------------------
// SSE Progress Stream + Polling Fallback
// ---------------------------------------------------------------------------
async function waitForJobWithSSE(jobId) {
  const controller = new AbortController();
  state.sseAbort = controller;

  const onSnapshot = (snap) => {
    const p = Number(snap.progress || 0.08);
    const stepIdx = p < 0.15 ? 0 : p < 0.55 ? 1 : p < 0.88 ? 2 : 3;
    const eta = snap.eta_s ? ` · ~${snap.eta_s}s left` : "";
    setStage(`${snap.stage || "Running"}: ${snap.message || "Working..."}${eta}`, p, stepIdx);
  };

  const shouldSkipSse = (() => {
    if (state.backend.streamMode === "poll") return true;
    try {
      const h = new URL(state.backend.url).hostname.toLowerCase();
      if (h.endsWith(".colab.dev") || h.endsWith(".googleusercontent.com")) return true;
    } catch (_) {}
    return false;
  })();

  if (!shouldSkipSse) {
    let connectTimer = null;
    let stallTimer = null;
    let reader = null;
    let gotFirstEvent = false;
    try {
      connectTimer = setTimeout(() => controller.abort(new DOMException("SSE connect timeout", "TimeoutError")), 8000);
      const sseResp = await fetch(`${state.backend.url}/api/v1/jobs/${jobId}/events`, {
        headers: authHeaders({ Accept: "text/event-stream" }, state.backend.url),
        signal: controller.signal,
      });
      clearTimeout(connectTimer);
      connectTimer = null;
      if (sseResp.status === 401) {
        const err = new Error("Session key expired or invalid (HTTP 401). Open Settings to enter a fresh key.");
        err.status = 401;
        throw err;
      }
      if (sseResp.ok && sseResp.body) {
        reader = sseResp.body.getReader();
        const decoder = new TextDecoder();
        let buf = "";
        const resetStall = () => {
          if (stallTimer) clearTimeout(stallTimer);
          const ms = gotFirstEvent ? 25000 : 6000;
          stallTimer = setTimeout(() => controller.abort(new DOMException("SSE stalled", "TimeoutError")), ms);
        };
        while (!state.cancelRequested) {
          resetStall();
          const { done, value } = await reader.read();
          if (done) break;
          buf += decoder.decode(value, { stream: true });
          const chunks = buf.split(/\r?\n\r?\n/);
          buf = chunks.pop() || "";
          for (const chunk of chunks) {
            const dataLine = chunk.split(/\r?\n/).find((l) => l.startsWith("data:"));
            if (!dataLine) continue;
            try {
              const payload = JSON.parse(dataLine.slice(5).trim());
              gotFirstEvent = true;
              onSnapshot(payload);
              if (TERMINAL_STATUSES.has(payload.status)) return payload;
            } catch { /* ignore keepalive */ }
          }
        }
      }
    } catch (err) {
      if (err?.status === 401) throw err;
      if (state.cancelRequested) {
        return { job_id: jobId, status: "cancelled" };
      }
    } finally {
      if (connectTimer) clearTimeout(connectTimer);
      if (stallTimer) clearTimeout(stallTimer);
      reader?.cancel?.().catch(() => {});
      state.sseAbort = null;
    }
  }

  const pollCtrl = new AbortController();
  state.sseAbort = pollCtrl;
  let transientErrs = 0;
  try {
    while (!state.cancelRequested) {
      try {
        const pollResp = await apiFetch(`/api/v1/jobs/${jobId}`, { signal: pollCtrl.signal }, 1);
        if (!pollResp.ok) throw new Error(`Poll failed (HTTP ${pollResp.status})`);
        const snap = await pollResp.json();
        transientErrs = 0;
        onSnapshot(snap);
        if (TERMINAL_STATUSES.has(snap.status)) return snap;
      } catch (err) {
        if (state.cancelRequested || err?.status === 401 || err?.name === "AbortError") throw err;
        transientErrs++;
        if (transientErrs >= 5) throw err;
        setStage(`Connection hiccup — retrying (${transientErrs}/5)...`, null, -1);
      }
      await abortableSleep(2000, pollCtrl.signal);
    }
  } catch (err) {
    if (state.cancelRequested || err.name === "AbortError") {
      return { job_id: jobId, status: "cancelled" };
    }
    throw err;
  } finally {
    state.sseAbort = null;
  }
  return { job_id: jobId, status: "cancelled" };
}

// ---------------------------------------------------------------------------
// Single Job & Batch Generation (preserves presets cleanly!)
// ---------------------------------------------------------------------------
function buildAllOverrides() {
  return {
    mesh_res: Number(getRadio("mesh_res", 1024)),
    remesh_res: Number(els.remeshRes.value || 512),
    uv_res: Number(els.uvRes.value || 1024),
    tex_res: Number(getRadio("tex_res", 2048)),
    target_faces: Number(els.targetFaces.value || 35000),
    steps: Number(els.steps.value || 12),
    shape_steps: Number(els.shapeSteps.value || 16),
    bake_normal: Boolean(els.bakeNormal.checked),
    bake_ao: Boolean(els.bakeAo.checked),
    ao_samples: Number(els.aoSamples.value || 16),
    randomize_seed: Boolean(els.randSeed.checked),
    seed: Number(els.seedInput.value || 42),
    mixamo_height_m: Number(els.mixamoH.value || 1.75),
    mixamo_rotate_y_deg: Number(els.mixamoYaw.value || 0),
    mixamo_max_faces: Number(els.mixamoMaxFaces.value || 45000),
    print_height_mm: Number(els.printMm.value || 100),
    delight_input: Boolean(els.delightInput.checked),
    delight_strength: Number(els.delightStrength.value || 0.55),
    quad_target_faces: Number(els.quadFaces.value || 8000),
    quad_sharp_angle: Number(els.quadAngle.value || 45),
    auto_fov: Boolean(els.autoFov.checked),
    direct3d_upsample: Boolean(els.d3dUpsample.checked),
    ...(els.cameraFov.value !== "" ? { camera_fov_deg: Number(els.cameraFov.value) } : {}),
    triposplat_num_gaussians: Number(els.gaussians.value || 131072),
    max_input_side: Number(els.maxInputSide.value || 1024),
    max_export_texture: Number(els.maxExportTex.value || 2048),
  };
}

async function _fetchPreviewArrayBuffer(url, stallMs = 20000) {
  const ctrl = new AbortController();
  state.previewAbort = ctrl;
  try {
    const { buffer } = await streamWithResume(url, {
      stallMs,
      maxAttempts: 3,
      signal: ctrl.signal,
      onProgress: (received, total) => {
        if (total > 0) {
          const pct = Math.min(99, Math.round((received / total) * 100));
          setStage(`Downloading 3D preview (${(received / 1048576).toFixed(1)} / ${(total / 1048576).toFixed(1)} MB · ${pct}%)...`, 0.94, 3);
        } else {
          setStage(`Downloading 3D preview (${(received / 1048576).toFixed(1)} MB)...`, 0.94, 3);
        }
      },
    });
    return buffer;
  } finally {
    if (state.previewAbort === ctrl) state.previewAbort = null;
  }
}

async function showJobResult(job) {
  const res = job.result || {};
  state.activeResultJobId = job.job_id;
  setStage("Downloading lightweight 3D preview...", 0.94, 3);
  const candidates = [...new Set([res.preview_glb_url, res.glb_url].filter(Boolean))];
  if (!candidates.length) throw new Error("Job completed without a preview or GLB URL.");
  let ab = null;
  let lastErr = null;
  for (const candidateUrl of candidates) {
    try {
      ab = await _fetchPreviewArrayBuffer(candidateUrl, 30000);
      break;
    } catch (err) {
      lastErr = err;
    }
  }
  if (!ab) {
    throw new Error(
      `Preview download failed (${lastErr?.name === "AbortError" ? "timed out after 30s" : lastErr?.message || "connection dropped"}). Your tunnel may be slow or disconnected — retry or download from the Files tab.`
    );
  }
  const bundleUrl = res.bundle_url || `${state.backend.url}/api/v1/jobs/${job.job_id}/bundle.zip`;
  await openGlbPreview(
    ab,
    { stem: res.stem, faces: res.faces, size_mb: res.size_mb, elapsed_s: res.elapsed_s },
    res.files || [],
    bundleUrl,
    res.bg_preview_url || "",
  );
  if (Array.isArray(res.warnings) && res.warnings.length) {
    setWarning(res.warnings.join(" · "));
  }
  const tag = job.status === "partial" ? "Partial result ready" : "Ready";
  const took = res.elapsed_s != null ? ` in ${res.elapsed_s}s` : "";
  setStage(`${tag}${took} — ${(res.files || []).length} file(s) available`, 1, 3);
  if (state.progressHideTimer) clearTimeout(state.progressHideTimer);
  state.progressHideTimer = setTimeout(() => { els.progressTrack.hidden = true; }, 1200);
  refreshCountsOnly();
}

function renderBatchStrip(jobs, activeId = "") {
  if (!jobs || jobs.length <= 1) {
    els.batchStrip.hidden = true;
    els.batchStrip.replaceChildren();
    return;
  }
  els.batchStrip.hidden = false;
  els.batchStrip.replaceChildren();
  jobs.forEach((j, idx) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "st-batch-chip";
    if (j.job_id === activeId) btn.classList.add("is-active");
    if (j.status === "failed") btn.classList.add("is-failed");
    btn.textContent = `#${idx + 1} · ${j.status}`;
    btn.addEventListener("click", () => {
      if (j.status === "succeeded" || j.status === "partial") {
        els.batchStrip.querySelectorAll(".st-batch-chip").forEach((c) => c.classList.remove("is-active"));
        btn.classList.add("is-active");
        showJobResult(j).catch((e) => setWarning(e.message));
      }
    });
    els.batchStrip.appendChild(btn);
  });
}

async function runGeneration() {
  if (state.busy) return;
  if (!state.imageFiles.length && !state.imageUrl) {
    setWarning("Add an image (or 2–16 for batch), paste an image URL, or click an example first.");
    return;
  }
  if (!state.backend.url) {
    setWarning("No GPU backend connected yet. Click 'Connect with Google Colab' or paste a GPU URL in Settings.");
    openSettingsDialog();
    return;
  }

  state.busy = true;
  state.batchBundleUrl = "";
  if (state.progressHideTimer) {
    clearTimeout(state.progressHideTimer);
    state.progressHideTimer = null;
  }
  setWarning("");
  state.cancelRequested = false;
  const submitCtrl = new AbortController();
  state.submitAbort = submitCtrl;
  els.createBtn.disabled = true;
  els.createBtn.textContent = "Creating...";
  els.stopBtn.disabled = false;
  els.stopBtn.hidden = false;
  els.batchStrip.hidden = true;
  setStage("Preparing & submitting job to GPU...", 0.04, 0);

  try {
    const presetId = els.presetSelect.value;
    const cleanPreset = Boolean(presetId && !state.presetModified);
    const model = getRadio("model", "trellis2");
    const quality = getRadio("quality", "Balanced");
    const bg_remover = getRadio("bg_remover", "birefnet");
    const formats = getSelectedFormats();
    if (els.blenderFbx.checked && !formats.includes("fbx_blender")) formats.push("fbx_blender");
    const overrides = buildAllOverrides();
    const idemKey = makeIdempotencyKey();

    if (state.imageFiles.length > 1) {
      // Batch mode via POST /api/v1/batches (passes preset cleanly + supports instant cancel!)
      const fd = new FormData();
      for (const f of state.imageFiles) {
        const optF = await optimizeImageForUpload(f);
        fd.append("files", optF, optF.name);
      }
      if (presetId) fd.append("preset", presetId);
      if (!cleanPreset) {
        fd.append("model", model);
        fd.append("quality", quality);
        fd.append("bg_remover", bg_remover);
        fd.append("formats", formats.join(","));
        if (!overrides.randomize_seed) fd.append("seed", String(overrides.seed));
        fd.append("overrides", JSON.stringify(overrides));
      }
      const batchResp = await apiFetch("/api/v1/batches", {
        method: "POST",
        headers: { "Idempotency-Key": idemKey },
        body: fd,
        signal: submitCtrl.signal,
        timeoutMs: 60000,
      }, 2);
      const batch = await readJsonSafe(batchResp);
      if (!batchResp.ok) throw new Error(batch?.error?.message || `HTTP ${batchResp.status}`);
      const batchId = batch.batch_id || "";
      state.activeBatchId = batchId;
      state.submitAbort = null;
      if (state.cancelRequested && batchId) {
        apiFetch(`/api/v1/batches/${batchId}`, { method: "DELETE" }, 0).catch(() => {});
        setStage("Batch cancelled.", null, -1);
        return;
      }
      const jobIds = (batch.jobs || []).map((j) => j.job_id || j).filter(Boolean);
      const finished = [];
      if (batchId) state.batchBundleUrl = `${state.backend.url}/api/v1/batches/${batchId}/bundle.zip`;
      let previewedJobId = "";
      for (let i = 0; i < jobIds.length; i++) {
        if (state.cancelRequested) break;
        state.activeJobId = jobIds[i];
        setStage(`Batch ${i + 1}/${jobIds.length}: streaming progress...`, i / jobIds.length, 1);
        const snap = await waitForJobWithSSE(jobIds[i]);
        finished.push(snap);
        if (!previewedJobId && (snap.status === "succeeded" || snap.status === "partial")) {
          previewedJobId = snap.job_id;
          await showJobResult(snap).catch((err) => setWarning(`Preview skipped for item #${i + 1}: ${err.message}`));
        }
        renderBatchStrip(finished, previewedJobId || snap.job_id);
      }
      state.batchJobs = finished;
      if (batchId && !state.cancelRequested && !els.dlPills.querySelector("[data-batch-zip]")) {
        const bBtn = document.createElement("button");
        bBtn.type = "button";
        bBtn.dataset.batchZip = "1";
        bBtn.className = "st-dl-pill pri";
        bBtn.textContent = "↓ Batch Bundle .ZIP";
        bBtn.addEventListener("click", () => downloadProtectedFile(state.batchBundleUrl, `batch_${batchId}.zip`, false));
        els.dlPills.appendChild(bBtn);
      }
      setStage(
        state.cancelRequested
          ? "Batch cancelled."
          : `Batch finished: ${finished.filter((j) => j.status === "succeeded" || j.status === "partial").length}/${jobIds.length} ready.`,
        state.cancelRequested ? null : 1,
        state.cancelRequested ? -1 : 3,
      );
      refreshCountsOnly();
      return;
    }

    // Single image: multipart FormData for local files (~25% smaller than Base64 JSON), JSON for image_url
    let submitResp;
    if (state.imageUrl && !state.imageFiles.length) {
      const payload = {
        filename: state.imageName || "input.png",
        image_url: state.imageUrl,
        ...(presetId ? { preset: presetId } : {}),
      };
      if (!cleanPreset) {
        payload.model = model;
        payload.quality = quality;
        payload.bg_remover = bg_remover;
        payload.formats = formats;
        payload.seed = overrides.randomize_seed ? null : overrides.seed;
        payload.overrides = overrides;
      }
      submitResp = await apiFetch("/api/v1/jobs", {
        method: "POST",
        headers: { "Content-Type": "application/json", "Idempotency-Key": idemKey },
        body: JSON.stringify(payload),
        signal: submitCtrl.signal,
      }, 2);
    } else {
      const fd = new FormData();
      const optSingle = await optimizeImageForUpload(state.imageFiles[0]);
      fd.append("file", optSingle, optSingle.name || state.imageName || "input.webp");
      if (presetId) fd.append("preset", presetId);
      if (!cleanPreset) {
        fd.append("model", model);
        fd.append("quality", quality);
        fd.append("bg_remover", bg_remover);
        fd.append("formats", JSON.stringify(formats));
        if (!overrides.randomize_seed && overrides.seed != null) fd.append("seed", String(overrides.seed));
        fd.append("overrides", JSON.stringify(overrides));
      }
      submitResp = await apiFetch("/api/v1/jobs", {
        method: "POST",
        headers: { "Idempotency-Key": idemKey },
        body: fd,
        signal: submitCtrl.signal,
        timeoutMs: 60000,
      }, 2);
    }
    const job = await readJsonSafe(submitResp);
    if (!submitResp.ok) throw new Error(job?.error?.message || `HTTP ${submitResp.status}`);

    state.activeJobId = job.job_id;
    state.submitAbort = null;
    if (state.cancelRequested && job.job_id) {
      apiFetch(`/api/v1/jobs/${job.job_id}`, { method: "DELETE" }, 0).catch(() => {});
      setStage("Generation cancelled.", null, -1);
      return;
    }
    const finalSnap = await waitForJobWithSSE(job.job_id);

    if (state.cancelRequested || finalSnap.status === "cancelled") {
      setStage("Generation cancelled.", null, -1);
      return;
    }
    if (finalSnap.status === "failed") {
      throw new Error(finalSnap?.error?.message || finalSnap.message || "Generation failed.");
    }
    await showJobResult(finalSnap);
  } catch (err) {
    if (state.cancelRequested || err.name === "AbortError") {
      setStage("Generation cancelled.", null, -1);
    } else {
      setWarning(String(err.message || err));
      setStage(err.status === 401 ? "Auth error — update your key in Settings." : "Stopped. Check settings or try Fast quality.", null, -1);
      if (err.status === 401) openSettingsDialog("conn", String(err.message || "Session key rejected (HTTP 401)."), true);
    }
  } finally {
    state.busy = false;
    state.submitAbort = null;
    state.activeJobId = null;
    state.activeBatchId = null;
    els.stopBtn.disabled = false;
    els.createBtn.disabled = false;
    els.stopBtn.hidden = true;
    updateCreateButtonLabel();
  }
}

async function stopGeneration() {
  if (els.stopBtn.disabled) return;
  els.stopBtn.disabled = true;
  state.cancelRequested = true;
  state.submitAbort?.abort();
  state.sseAbort?.abort();
  state.previewAbort?.abort();
  const batchId = state.activeBatchId;
  const jobId = state.activeJobId;
  state.activeJobId = null;
  state.activeBatchId = null;
  if (batchId && state.backend.url) {
    apiFetch(`/api/v1/batches/${batchId}`, { method: "DELETE" }, 0).catch(() => {});
  } else if (jobId && state.backend.url) {
    apiFetch(`/api/v1/jobs/${jobId}`, { method: "DELETE" }, 0).catch(() => {});
  }
  setStage("Cancelling request...", null, -1);
}

// ---------------------------------------------------------------------------
// Live Runtime Config & System Actions (Settings modal)
// ---------------------------------------------------------------------------
async function applyLiveConfig() {
  const idleRaw = Number(els.cfgIdleMin.value || 0);
  const idleMins = idleRaw === 0 ? 0 : Math.max(5, Math.min(240, idleRaw));
  const payload = {
    default_model: els.cfgDefModel.value,
    default_quality: els.cfgDefQuality.value,
    default_bg_remover: els.cfgDefBg.value,
    idle_shutdown_minutes: idleMins,
    file_ttl_minutes: Math.max(5, Math.min(1440, Number(els.cfgTtlMin.value || 60))),
    rate_limit_per_min: Math.max(0, Math.min(600, Number(els.cfgRateLimit.value || 6))),
    enable_blender_fbx: Boolean(els.cfgEnableFbx.checked),
  };
  try {
    const resp = await apiFetch("/api/v1/config", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }, 0);
    const data = await resp.json().catch(() => ({}));
    if (!resp.ok) throw new Error(data?.error?.message || `HTTP ${resp.status}`);
    applyServerConfigToUI(data.defaults || payload, false);
    setModalStatus("Live session defaults updated.");
    fetchCapabilitiesAndConfig(false);
  } catch (err) {
    setModalStatus(`Config update failed: ${err.message}`, true);
  }
}

async function resetLiveConfig() {
  try {
    const resp = await apiFetch("/api/v1/config/reset", { method: "POST" }, 0);
    const data = await resp.json().catch(() => ({}));
    if (!resp.ok) throw new Error(data?.error?.message || `HTTP ${resp.status}`);
    applyServerConfigToUI(data.defaults || data, false);
    setModalStatus("Session defaults reset to notebook startup values.");
  } catch (err) {
    setModalStatus(`Reset failed: ${err.message}`, true);
  }
}

async function runSystemAction(kind) {
  try {
    if (kind === "status") {
      const r = await apiFetch("/api/v1/system/status", {}, 0);
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      const d = await r.json();
      renderTelemetry(d);
      setModalStatus(`Refreshed: ${d.gpu || "GPU"} · VRAM ${d.vram_used_gb ?? "?"}/${d.vram_total_gb ?? "?"} GB · Disk ${d.disk_free_gb ?? "?"} GB free`);
    } else if (kind === "vram") {
      const r = await apiFetch("/api/v1/system/free-vram", { method: "POST" }, 0);
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      setModalStatus("GPU VRAM cleared.");
      fetchCapabilitiesAndConfig(false);
    } else if (kind === "prune") {
      const r = await apiFetch("/api/v1/system/prune", { method: "POST" }, 0);
      const d = await r.json().catch(() => ({}));
      setModalStatus(`Pruned ${d.removed_files ?? 0} expired file(s).`);
      refreshFilesTab();
    } else if (kind === "cleanup") {
      const r = await apiFetch("/api/v1/jobs/cleanup", { method: "POST" }, 0);
      const d = await r.json().catch(() => ({}));
      setModalStatus(`Cleaned up ${d.removed_jobs ?? d.removed ?? 0} finished job(s).`);
      refreshHistoryTab();
    } else if (kind === "disconnect") {
      if (!window.confirm("Shut down the remote Colab GPU runtime now?")) return;
      const r = await apiFetch("/api/v1/system/disconnect", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ confirm: true }),
      }, 0);
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      clearBackend();
      setModalStatus("GPU disconnect requested.");
    }
  } catch (err) {
    setModalStatus(`Action failed: ${err.message}`, true);
  }
}

// ---------------------------------------------------------------------------
// Connect Agent Snippets (REST + llms.txt)
// ---------------------------------------------------------------------------
const AGENT_TAB_META = {
  prompt: { label: "Agent Prompt", meta: "REST · 7 presets · 6 models · 26 overrides" },
  curl:   { label: "cURL",         meta: "Shell · capabilities + job + re-export" },
  python: { label: "Python",       meta: "requests · submit + poll + bundle ZIP" },
  js:     { label: "JS / Fetch",   meta: "Node 18+ / Browser · async REST flow" },
};

function maskBearerKey(key) {
  if (!key) return "st3d_YOUR_KEY";
  if (key.length <= 9) return "••••••••";
  return `${key.slice(0, 6)}••••••${key.slice(-3)}`;
}

function buildAgentSnippet(kind, masked = false) {
  const base = state.backend.url || "https://YOUR-GPU-ENDPOINT";
  const rawKey = state.backend.key || "st3d_YOUR_KEY";
  const key = masked && state.backend.key ? maskBearerKey(rawKey) : rawKey;
  const map = {
    prompt: [
      "You have access to a temporary, headless Image to 3D Studio REST API (by Arpit · https://github.com/arpitdev99).",
      `Base URL: ${base}`,
      `Auth Header: Authorization: Bearer ${key}`,
      `Quick docs: ${base}/llms.txt  |  Full: ${base}/llms-full.txt`,
      `Capabilities: ${base}/api/v1/capabilities  |  Presets: ${base}/api/v1/presets  |  Help: ${base}/api/v1/help`,
      "Limits: max 25 MB/image, max 16 images/batch, files expire after 60 min.",
      "Presets (7): game_prop, character_mixamo, hero_product, game_quad_ready, print_sharp, print_mit_only, fast_draft",
      "Models (6): trellis2, pixal3d, triposplat, direct3d_v3, triposg, triposr",
      "Workflow (26 override keys supported):",
      `1. GET  ${base}/health  (confirm GPU ready & tunnel_alive=true)`,
      `2. Zero-GPU preview: POST ${base}/api/v1/preprocess?response=png (processor=delight, strength=0..1)`,
      `3. Single: POST ${base}/api/v1/jobs (pass 'preset' + optional 'overrides' + Idempotency-Key)`,
      `4. Batch (<=16): POST ${base}/api/v1/batches (GPU + CPU exports overlap in parallel)`,
      `5. Stream SSE GET ${base}/api/v1/jobs/{job_id}/events (or poll /jobs/{id} /batches/{id})`,
      `6. Re-export (no GPU): POST ${base}/api/v1/jobs/{job_id}/export (incl. quad_glb / quad_obj)`,
      `7. Download preview_glb_url / files[].url / /jobs/{id}/bundle.zip / /batches/{id}/bundle.zip`,
      `8. Live config/runtime: GET/PATCH ${base}/api/v1/config | GET ${base}/api/v1/system/status | POST free-vram / prune / disconnect`,
      "Retry 429/503/504/507 honoring Retry-After; on 401 stop and ask for a fresh key.",
    ].join("\n"),
    curl: [
      `# 1. Discover all 7 presets, 6 models, and 26 override keys`,
      `curl -sS -H "Authorization: Bearer ${key}" "${base}/api/v1/capabilities"`,
      "",
      `# 2. Submit single job using a workflow preset`,
      `curl -sS -X POST "${base}/api/v1/jobs" \\`,
      `  -H "Authorization: Bearer ${key}" -H "Idempotency-Key: req_001" \\`,
      `  -F "file=@photo.png" -F "preset=character_mixamo"`,
      "",
      `# 3. Re-export quad topology without re-running the GPU`,
      `curl -sS -X POST "${base}/api/v1/jobs/<job_id>/export" \\`,
      `  -H "Authorization: Bearer ${key}" -H "Content-Type: application/json" \\`,
      `  -d '{"formats":["quad_glb","quad_obj"]}'`,
    ].join("\n"),
    python: [
      "import time, requests",
      "",
      `BASE = "${base}"`,
      `HEADERS = {"Authorization": "Bearer ${key}"}`,
      "",
      'with open("photo.png", "rb") as f:',
      "    r = requests.post(",
      '        f"{BASE}/api/v1/jobs",',
      '        headers={**HEADERS, "Idempotency-Key": "py_001"},',
      '        files={"file": f},',
      '        data={"preset": "game_prop"},',
      "        timeout=60,",
      "    )",
      "r.raise_for_status()",
      'job_id = r.json()["job_id"]',
      "",
      "while True:",
      '    j = requests.get(f"{BASE}/api/v1/jobs/{job_id}", headers=HEADERS, timeout=30).json()',
      '    if j["status"] in ("succeeded", "partial", "failed", "cancelled"):',
      "        break",
      "    time.sleep(4)",
      "",
      'print("Bundle ZIP:", f"{BASE}/api/v1/jobs/{job_id}/bundle.zip")',
    ].join("\n"),
    js: [
      `const BASE = "${base}";`,
      `const HEADERS = { Authorization: "Bearer ${key}" };`,
      "",
      "const fd = new FormData();",
      'fd.append("file", fileInput.files[0]);',
      'fd.append("preset", "game_prop");',
      "",
      'const sub = await fetch(`${BASE}/api/v1/jobs`, {',
      '  method: "POST",',
      '  headers: { ...HEADERS, "Idempotency-Key": crypto.randomUUID() },',
      "  body: fd,",
      "});",
      "const { job_id } = await sub.json();",
      "",
      "let job;",
      "do {",
      "  await new Promise((r) => setTimeout(r, 4000));",
      "  job = await fetch(`${BASE}/api/v1/jobs/${job_id}`, { headers: HEADERS }).then((r) => r.json());",
      '} while (!["succeeded", "partial", "failed", "cancelled"].includes(job.status));',
      "",
      'console.log("Bundle ZIP:", `${BASE}/api/v1/jobs/${job_id}/bundle.zip`, job.result?.files);',
    ].join("\n"),
  };
  return map[kind] || map.prompt;
}

function setDocLink(el, url) {
  if (!el) return;
  if (url) {
    el.href = url;
    el.removeAttribute("aria-disabled");
    el.tabIndex = 0;
  } else {
    el.href = "#";
    el.setAttribute("aria-disabled", "true");
    el.tabIndex = -1;
  }
}

function renderAgentSnippet() {
  const hasUrl = Boolean(state.backend.url);
  const hasKey = Boolean(state.backend.key);
  const info = AGENT_TAB_META[state.activeSnippet] || AGENT_TAB_META.prompt;

  els.agentCode.textContent = buildAgentSnippet(state.activeSnippet, state.maskAgentKey);
  els.agentMeta.textContent = info.meta;
  const copyLbl = els.agentCopyBtn.querySelector("span");
  if (copyLbl) copyLbl.textContent = `Copy ${info.label}`;

  els.agentStatusBadge.classList.remove("is-live", "is-saved");
  if (hasUrl && state.backend.online) {
    els.agentStatusBadge.classList.add("is-live");
    els.agentStatusText.textContent = "Live GPU · real key ready";
  } else if (hasUrl) {
    els.agentStatusBadge.classList.add("is-saved");
    els.agentStatusText.textContent = "Saved URL · offline";
  } else {
    els.agentStatusText.textContent = "Placeholder values";
  }

  els.agentOfflineCta.hidden = hasUrl;
  els.agentToggleKey.hidden = !hasKey;
  els.agentToggleKey.textContent = state.maskAgentKey ? "Show key" : "Hide key";
  els.agentToggleKey.setAttribute("aria-pressed", String(!state.maskAgentKey));
  els.agentCopyUrl.hidden = !hasUrl;

  const base = state.backend.url;
  setDocLink(els.docLlms, base ? `${base}/llms.txt` : "");
  setDocLink(els.docLlmsFull, base ? `${base}/llms-full.txt` : "");
  setDocLink(els.docCaps, base ? `${base}/api/v1/capabilities` : "");
  setDocLink(els.docHelp, base ? `${base}/api/v1/help` : "");
}

// ---------------------------------------------------------------------------
// Clipboard Helper
// ---------------------------------------------------------------------------
let lastCopyMsg = "";
const copyTimers = new WeakMap();

function legacyCopy(text) {
  const prev = document.activeElement;
  const ta = Object.assign(document.createElement("textarea"), { value: text });
  ta.setAttribute("readonly", "");
  ta.style.cssText = "position:fixed;inset-block-start:0;opacity:0";
  document.body.append(ta);
  ta.select();
  try { return document.execCommand("copy"); }
  finally { ta.remove(); prev?.focus?.({ preventScroll: true }); }
}

function reportCopy(button, ok) {
  const tip = button.nextElementSibling;
  if (!tip) return;
  clearTimeout(copyTimers.get(button));
  button.removeAttribute("data-copied");
  button.removeAttribute("data-failed");
  let msg = ok ? "Copied" : "Copy failed";
  if (msg === lastCopyMsg) msg += "\u00A0";
  lastCopyMsg = msg;
  tip.textContent = "";
  void button.offsetWidth;
  button.setAttribute(ok ? "data-copied" : "data-failed", "");
  requestAnimationFrame(() => { tip.textContent = msg; });
  copyTimers.set(button, setTimeout(() => {
    button.removeAttribute("data-copied");
    button.removeAttribute("data-failed");
    tip.textContent = "";
  }, 2000));
}

// ---------------------------------------------------------------------------
// Tab Switchers (Right Column + Settings Modal)
// ---------------------------------------------------------------------------
function switchRightTab(name) {
  state.activeRightTab = name;
  document.querySelectorAll(".st-r-tab").forEach((t) => {
    const active = t.dataset.rview === name;
    t.classList.toggle("is-active", active);
    t.setAttribute("aria-selected", String(active));
    t.tabIndex = active ? 0 : -1;
    $(t.getAttribute("aria-controls")).hidden = !active;
  });
  if (name === "history") refreshHistoryTab();
  else if (name === "files") refreshFilesTab();
}

function switchSettingsTab(name) {
  document.querySelectorAll(".st-set-tab").forEach((t) => {
    const active = t.dataset.stab === name;
    t.classList.toggle("is-active", active);
    t.setAttribute("aria-selected", String(active));
    t.tabIndex = active ? 0 : -1;
    $(t.getAttribute("aria-controls")).hidden = !active;
  });
  if (name === "system" && state.backend.online) runSystemAction("status").catch(() => {});
}

// ---------------------------------------------------------------------------
// Dialog, #hash Auto-Connect & Events
// ---------------------------------------------------------------------------
function openSettingsDialog(tabName = "conn", statusMsg = "", isError = false) {
  setRadio("backend_mode", state.backend.mode);
  updateBackendModeHint();
  els.cfgUrl.value = state.backend.url;
  els.cfgKey.value = state.backend.key;
  els.cfgKey.type = "password";
  els.btnToggleCfgKey.textContent = "Show";
  els.cfgRemember.checked = state.backend.remember;
  if (statusMsg) setModalStatus(statusMsg, isError);
  else els.settingsStatus.hidden = true;
  switchSettingsTab(tabName);
  if (!els.settingsDialog.open) els.settingsDialog.showModal();
}

function updateBackendModeHint() {
  const mode = getRadio("backend_mode", "colab");
  if (mode === "local") {
    els.cfgUrl.placeholder = "http://127.0.0.1:8000";
    els.backendHint.innerHTML = 'Run your local server on <code>http://127.0.0.1:8000</code> (expose over HTTPS when opening this studio over HTTPS).';
  } else {
    els.cfgUrl.placeholder = "https://your-gpu-endpoint.example.com";
    els.backendHint.innerHTML = `Open the <a href="${COLAB_NOTEBOOK_URL}" target="_blank" rel="noopener noreferrer" style="color:var(--acc-fg)">Colab Connector notebook</a>, click <strong>Run all</strong>, then click <strong>Open Image to 3D Studio</strong> — or paste your public HTTPS GPU URL above.`;
  }
}

function setConnectStep(stepIndex, pct) {
  els.connectBarFill.style.width = `${pct}%`;
  els.connectSteps.querySelectorAll("li").forEach((li) => {
    const idx = Number(li.dataset.cstep);
    li.classList.toggle("is-done", idx < stepIndex);
    li.classList.toggle("is-active", idx === stepIndex);
  });
}

function hideConnectOverlay() {
  if (state.overlayHideTimer) {
    clearTimeout(state.overlayHideTimer);
    state.overlayHideTimer = null;
  }
  els.connectOverlay.classList.add("is-leaving");
  state.overlayHideTimer = setTimeout(() => {
    state.overlayHideTimer = null;
    els.connectOverlay.hidden = true;
    els.connectOverlay.classList.remove("is-leaving", "is-success", "is-error");
  }, 380);
}

function applyColabHashConnect() {
  const raw = location.hash.replace(/^#/, "");
  if (!raw || !raw.includes("colab=")) return false;
  const params = new URLSearchParams(raw);
  const colabUrl = (params.get("colab") || "").trim().replace(/\/+$/, "");
  const key = (params.get("key") || "").trim();
  history.replaceState(null, "", location.pathname + location.search);
  try {
    const parsed = new URL(colabUrl);
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return false;
  } catch {
    return false;
  }

  els.connectOverlay.classList.remove("is-leaving", "is-success", "is-error");
  els.connectActions.hidden = true;
  els.connectTitle.textContent = "Connecting to Google Colab GPU";
  els.connectSub.textContent = "Securing your session key inside the browser...";
  setConnectStep(1, 42);
  els.connectOverlay.hidden = false;

  state.backend = { mode: "colab", url: colabUrl, key, remember: false, online: false, authError: false };
  persistBackend();
  renderAgentSnippet();
  setStage("Auto-connecting to your Google Colab GPU...", null, -1);

  const startedAt = performance.now();
  checkHealth(false, true).then(async (ok) => {
    if (ok) {
      setConnectStep(2, 82);
      els.connectSub.textContent = "Loading live models & capabilities...";
      const waitMin = Math.max(0, 700 - (performance.now() - startedAt));
      await new Promise((r) => setTimeout(r, waitMin));
      setConnectStep(3, 100);
      els.connectOverlay.classList.add("is-success");
      els.connectTitle.textContent = "Colab GPU Connected!";
      els.connectSub.textContent = els.gpuText.textContent;
      setStage("Connected to your Google Colab GPU! Upload 1–16 images to start.", null, 0);
      if (state.overlayHideTimer) clearTimeout(state.overlayHideTimer);
      state.overlayHideTimer = setTimeout(hideConnectOverlay, 1050);
    } else if (state.backend.authError) {
      els.connectOverlay.classList.add("is-error");
      els.connectTitle.textContent = "Session Key Rejected (HTTP 401)";
      els.connectSub.textContent = "The GPU is reachable, but the session key was rejected or stripped. Open Settings to paste the current key.";
      els.connectActions.hidden = false;
      setWarning("GPU is reachable, but the session key was rejected (HTTP 401). Open Settings to update your key.");
    } else {
      els.connectOverlay.classList.add("is-error");
      els.connectTitle.textContent = "Could Not Reach Colab GPU";
      els.connectSub.textContent = "Make sure the Colab cell is still running and the URL has not expired.";
      els.connectActions.hidden = false;
      setWarning("Could not reach the Colab GPU link. Make sure the Colab cell is still running.");
    }
  });
  return true;
}

els.btnConnectDismiss.addEventListener("click", hideConnectOverlay);
els.btnConnectSettings.addEventListener("click", () => { hideConnectOverlay(); openSettingsDialog("conn"); });

if (!("closedBy" in HTMLDialogElement.prototype)) {
  const isOutside = (e, d) => {
    const r = d.getBoundingClientRect();
    return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
  };
  let pressedOutside = false;
  els.settingsDialog.addEventListener("pointerdown", (e) => { pressedOutside = isOutside(e, els.settingsDialog); });
  els.settingsDialog.addEventListener("pointerup", (e) => { if (pressedOutside && isOutside(e, els.settingsDialog)) els.settingsDialog.close(); });
}

// Init
loadSavedBackend();
updateRangeFill(els.targetFaces);
updateRangeFill(els.mixamoYaw);
updateRangeFill(els.delightStrength);
updateContextualVisibility();
renderAgentSnippet();
if (!applyColabHashConnect() && state.backend.url) checkHealth(false, true);
window.addEventListener("hashchange", applyColabHashConnect);

// Header & Settings
els.gpuBtn.addEventListener("click", () => openSettingsDialog("system"));
els.settingsBtn.addEventListener("click", () => openSettingsDialog("conn"));
els.openGpuSetupBtn.addEventListener("click", () => openSettingsDialog("conn"));
els.settingsClose.addEventListener("click", () => els.settingsDialog.close());
els.btnToggleCfgKey.addEventListener("click", () => {
  const hidden = els.cfgKey.type === "password";
  els.cfgKey.type = hidden ? "text" : "password";
  els.btnToggleCfgKey.textContent = hidden ? "Hide" : "Show";
  els.btnToggleCfgKey.setAttribute("aria-pressed", String(hidden));
});
els.btnDisconnect.addEventListener("click", () => {
  clearBackend();
  els.cfgUrl.value = "";
  els.cfgKey.value = "";
  setModalStatus("Disconnected. Local .GLB preview remains available.");
});
document.querySelectorAll('input[name="backend_mode"]').forEach((r) => r.addEventListener("change", updateBackendModeHint));

els.backendForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  const cleanUrl = els.cfgUrl.value.trim().replace(/\/+$/, "");
  const cleanKey = els.cfgKey.value.trim();
  const mode = getRadio("backend_mode", "colab");
  const remember = els.cfgRemember.checked;
  if (!cleanUrl) {
    setModalStatus("Enter your Colab or Local GPU API URL first.", true);
    return;
  }
  try {
    const u = new URL(cleanUrl);
    if (u.protocol !== "https:" && u.protocol !== "http:") throw new Error("Unsupported protocol");
  } catch {
    setModalStatus("Enter a valid https:// or http:// GPU URL.", true);
    return;
  }
  const saveBtn = els.backendForm.querySelector('button[type="submit"]');
  if (saveBtn) saveBtn.disabled = true;
  setModalStatus("Testing connection...");
  try {
    const testHeaders = { ...tunnelBypassHeaders(cleanUrl) };
    if (cleanKey) {
      testHeaders.Authorization = `Bearer ${cleanKey}`;
      testHeaders["X-API-Key"] = cleanKey;
    }
    const testResp = await fetch(`${cleanUrl}/health`, { headers: testHeaders, signal: AbortSignal.timeout(8000) });
    if (testResp.status === 401) {
      setModalStatus("Connection rejected (HTTP 401): invalid or expired session key.", true);
      return;
    }
    if (!testResp.ok) {
      setModalStatus(`Connection failed (HTTP ${testResp.status}). Check URL and try again.`, true);
      return;
    }
    const cfgResp = await fetch(`${cleanUrl}/api/v1/config`, { headers: testHeaders, signal: AbortSignal.timeout(8000) }).catch(() => null);
    if (cfgResp && cfgResp.status === 401) {
      setModalStatus("Connection rejected (HTTP 401): invalid or expired session key.", true);
      return;
    }
    state.backend.mode = mode;
    state.backend.url = cleanUrl;
    state.backend.key = cleanKey;
    state.backend.remember = remember;
    state.backend.authError = false;
    persistBackend();
    renderAgentSnippet();
    await checkHealth(true, true);
  } catch (err) {
    const mixed = location.protocol === "https:" && cleanUrl.startsWith("http://");
    setModalStatus(
      mixed
        ? "Blocked: HTTPS page cannot call an http:// local URL directly. Use an HTTPS endpoint."
        : `Could not reach ${cleanUrl}: ${err.message}. Previous settings were kept.`,
      true,
    );
  } finally {
    if (saveBtn) saveBtn.disabled = false;
  }
});

els.btnApplyConfig.addEventListener("click", applyLiveConfig);
els.btnResetConfig.addEventListener("click", resetLiveConfig);
els.btnSysStatus.addEventListener("click", () => runSystemAction("status"));
els.btnSysVram.addEventListener("click", () => runSystemAction("vram"));
els.btnSysPrune.addEventListener("click", () => runSystemAction("prune"));
els.btnSysCleanup.addEventListener("click", () => runSystemAction("cleanup"));
els.btnSysDisconnect.addEventListener("click", () => runSystemAction("disconnect"));

// Settings tabs keyboard nav
const setTabs = [...document.querySelectorAll(".st-set-tab")];
setTabs.forEach((tab, idx) => {
  tab.addEventListener("click", () => switchSettingsTab(tab.dataset.stab));
  tab.addEventListener("keydown", (e) => {
    if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
    e.preventDefault();
    const next = (idx + (e.key === "ArrowRight" ? 1 : -1) + setTabs.length) % setTabs.length;
    setTabs[next].focus();
    switchSettingsTab(setTabs[next].dataset.stab);
  });
});

// Right-column tabs (Preview / History / Files)
const rightTabs = [...document.querySelectorAll(".st-r-tab")];
rightTabs.forEach((tab, idx) => {
  tab.addEventListener("click", () => switchRightTab(tab.dataset.rview));
  tab.addEventListener("keydown", (e) => {
    if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
    e.preventDefault();
    const next = (idx + (e.key === "ArrowRight" ? 1 : -1) + rightTabs.length) % rightTabs.length;
    rightTabs[next].focus();
    switchRightTab(rightTabs[next].dataset.rview);
  });
});
els.btnHistoryRefresh.addEventListener("click", refreshHistoryTab);
els.btnHistoryCleanup.addEventListener("click", async () => {
  await apiFetch("/api/v1/jobs/cleanup", { method: "POST" }, 0).catch(() => {});
  refreshHistoryTab();
});
els.btnFilesRefresh.addEventListener("click", refreshFilesTab);
els.btnFilesPrune.addEventListener("click", async () => {
  await apiFetch("/api/v1/system/prune", { method: "POST" }, 0).catch(() => {});
  refreshFilesTab();
});

// Upload, URL, Preprocess Before/After/Undo & Paste
els.btnToggleImgUrl.addEventListener("click", () => {
  const show = els.imgUrlRow.hidden;
  els.imgUrlRow.hidden = !show;
  els.btnToggleImgUrl.setAttribute("aria-expanded", String(show));
  if (show) els.inImageUrl.focus();
});
els.btnUseImgUrl.addEventListener("click", () => setInputImageUrl(els.inImageUrl.value));
els.inImageUrl.addEventListener("keydown", (e) => {
  if (e.key === "Enter") { e.preventDefault(); setInputImageUrl(els.inImageUrl.value); }
});

els.uploadDrop.addEventListener("click", (e) => {
  if (e.target.closest(".st-upload-btns")) return;
  els.fileInput.click();
});
els.uploadDrop.addEventListener("keydown", (e) => {
  if (e.key === "Enter" || e.key === " ") { e.preventDefault(); els.fileInput.click(); }
});
els.fileInput.addEventListener("change", () => {
  if (els.fileInput.files?.length) setInputFiles(els.fileInput.files);
});
els.preprocessBtn.addEventListener("click", (e) => { e.stopPropagation(); runPreprocessPreview(); });
els.comparePreprocessBtn.addEventListener("click", (e) => {
  e.stopPropagation();
  if (!state.origImageFile || !state.preprocessedFile) return;
  state.showingOriginal = !state.showingOriginal;
  const f = state.showingOriginal ? state.origImageFile : state.preprocessedFile;
  if (state.imageObjectUrl) URL.revokeObjectURL(state.imageObjectUrl);
  state.imageObjectUrl = URL.createObjectURL(f);
  els.uploadImg.src = state.imageObjectUrl;
  els.comparePreprocessBtn.textContent = state.showingOriginal ? "After" : "Before";
});
els.undoPreprocessBtn.addEventListener("click", (e) => {
  e.stopPropagation();
  if (!state.origImageFile) return;
  setInputFiles([state.origImageFile], state.imageName, false);
  setStage("Reverted to original uploaded image.", null, 0);
});
els.clearImgBtn.addEventListener("click", (e) => { e.stopPropagation(); clearInputFile(); });

["dragenter", "dragover"].forEach((evt) => {
  els.uploadDrop.addEventListener(evt, (e) => { e.preventDefault(); els.uploadDrop.classList.add("is-drag"); });
  els.glbDrop.addEventListener(evt, (e) => { e.preventDefault(); els.glbDrop.classList.add("is-drag"); });
});
["dragleave", "drop"].forEach((evt) => {
  els.uploadDrop.addEventListener(evt, () => els.uploadDrop.classList.remove("is-drag"));
  els.glbDrop.addEventListener(evt, () => els.glbDrop.classList.remove("is-drag"));
});
els.uploadDrop.addEventListener("drop", (e) => {
  e.preventDefault();
  if (e.dataTransfer?.files?.length) setInputFiles(e.dataTransfer.files);
});
window.addEventListener("paste", (e) => {
  const item = [...(e.clipboardData?.items || [])].find((i) => i.type.startsWith("image/"));
  const f = item?.getAsFile?.();
  if (f) setInputFiles([f], "pasted.png");
});
window.addEventListener("online", () => {
  if (state.backend.url && !state.backend.online) checkHealth(false, false);
});
window.addEventListener("offline", () => {
  setWarning("Browser is offline. Downloads and GPU requests will resume when reconnected.");
});

// Cutout Preview toggle
els.btnShowCutout.addEventListener("click", async () => {
  if (!state.activeCutoutUrl) return;
  if (!els.cutoutBox.hidden) {
    els.cutoutBox.hidden = true;
    els.btnShowCutout.textContent = "View Cutout";
    return;
  }
  try {
    if (!els.cutoutImg.getAttribute("src")) {
      const r = await apiFetch(state.activeCutoutUrl, {}, 1);
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      const blob = await r.blob();
      if (state.cutoutBlobUrl) URL.revokeObjectURL(state.cutoutBlobUrl);
      state.cutoutBlobUrl = URL.createObjectURL(blob);
      els.cutoutImg.src = state.cutoutBlobUrl;
    }
    els.cutoutBox.hidden = false;
    els.btnShowCutout.textContent = "Hide Cutout";
  } catch (e) {
    setWarning(`Cutout preview failed: ${e.message}`);
  }
});

// Local GLB Preview
async function handleLocalGlbFile(file) {
  if (!file) return;
  try {
    state.activeResultJobId = null;
    const ab = await file.arrayBuffer();
    const stem = file.name.replace(/\.(glb|gltf)$/i, "") || "local_model";
    await openGlbPreview(ab, { stem, filename: file.name, size_mb: (file.size / (1024 * 1024)).toFixed(2), localDownload: true });
    setStage(`Previewing local file: ${file.name}`, null, 3);
  } catch (err) {
    setWarning(`Could not open local 3D file: ${err.message}`);
  } finally {
    els.localGlbInput.value = "";
  }
}
els.localGlbInput.addEventListener("change", () => handleLocalGlbFile(els.localGlbInput.files?.[0]));
els.glbDrop.addEventListener("drop", (e) => {
  e.preventDefault();
  const f = e.dataTransfer?.files?.[0];
  if (f && /\.(glb|gltf)$/i.test(f.name)) handleLocalGlbFile(f);
});

// Examples
document.querySelectorAll("[data-sample]").forEach((btn) => {
  btn.addEventListener("click", async () => {
    const kind = btn.dataset.sample;
    const preset = btn.dataset.preset;
    try {
      const blob = await makeSampleBlob(kind);
      if (blob) {
        setInputFiles([new File([blob], `sample_${kind}.webp`, { type: "image/webp" })], `sample_${kind}.webp`);
        if (preset) applyPresetById(preset);
      }
    } catch (err) {
      setWarning(err.message || "Could not load sample image.");
    }
  });
});

// Presets, Models, Quality, Formats, Contextual Advanced Settings
els.presetSelect.addEventListener("change", () => {
  if (!els.presetSelect.value) { clearPresetModified(); return; }
  applyPresetById(els.presetSelect.value);
});
document.querySelectorAll('input[name="model"]').forEach((r) => r.addEventListener("change", () => {
  markPresetModified();
  updateContextualVisibility();
  updateCreateButtonLabel();
}));
document.querySelectorAll('input[name="quality"]').forEach((r) => r.addEventListener("change", () => {
  applyQualityProfile(r.value);
  markPresetModified();
}));
document.querySelectorAll('input[name="qfmt"]').forEach((c) => c.addEventListener("change", () => { syncAdvFromQuick(); markPresetModified(); }));
document.querySelectorAll('input[name="afmt"]').forEach((c) => c.addEventListener("change", () => { syncQuickFromAdv(); markPresetModified(); }));
document.querySelectorAll('input[name="bg_remover"], input[name="mesh_res"], input[name="tex_res"]').forEach((r) => {
  r.addEventListener("change", markPresetModified);
});
[
  els.steps, els.shapeSteps, els.remeshRes, els.uvRes, els.bakeNormal, els.bakeAo, els.aoSamples,
  els.maxInputSide, els.randSeed, els.seedInput, els.delightInput, els.autoFov, els.cameraFov,
  els.d3dUpsample, els.gaussians, els.mixamoH, els.mixamoMaxFaces, els.printMm, els.quadFaces,
  els.quadAngle, els.maxExportTex, els.blenderFbx,
].forEach((el) => {
  el?.addEventListener("change", () => { markPresetModified(); updateContextualVisibility(); });
});

els.advOpenBtn.addEventListener("click", () => { els.simpleControls.hidden = true; els.advPanel.hidden = false; });
els.advBackBtn.addEventListener("click", () => { els.advPanel.hidden = true; els.simpleControls.hidden = false; });
els.advResetBtn.addEventListener("click", () => {
  state.suppressModTrack = true;
  els.presetSelect.value = "";
  clearPresetModified();
  const defQ = state.serverDefaults?.default_quality || "Balanced";
  setRadio("model", state.serverDefaults?.default_model || "trellis2");
  setRadio("quality", defQ);
  applyQualityProfile(defQ);
  setRadio("bg_remover", state.serverDefaults?.default_bg_remover || "birefnet");
  const defFmts = new Set(state.serverDefaults?.default_formats || ["glb", "mixamo_zip"]);
  document.querySelectorAll('input[name="afmt"]').forEach((el) => { el.checked = defFmts.has(el.value); });
  syncQuickFromAdv();
  els.randSeed.checked = false;
  els.seedInput.disabled = false;
  els.seedInput.value = "42";
  els.mixamoH.value = "1.75";
  els.mixamoMaxFaces.value = String(state.serverDefaults?.mixamo_max_faces || 45000);
  els.printMm.value = "100";
  els.mixamoYaw.value = "0";
  els.outYaw.textContent = "0°";
  updateRangeFill(els.mixamoYaw);
  els.blenderFbx.checked = false;
  els.delightInput.checked = false;
  els.delightStrength.value = "0.55";
  els.outDelightStrength.textContent = "0.55";
  updateRangeFill(els.delightStrength);
  els.quadFaces.value = "8000";
  els.quadAngle.value = "45";
  els.autoFov.checked = false;
  els.d3dUpsample.checked = false;
  els.cameraFov.value = "";
  els.gaussians.value = "131072";
  els.maxInputSide.value = String(state.serverDefaults?.max_input_side || 1024);
  els.maxExportTex.value = String(state.serverDefaults?.max_export_texture || 2048);
  state.suppressModTrack = false;
  updateContextualVisibility();
});

document.querySelectorAll('[role="tab"].st-tab').forEach((tab) => {
  tab.addEventListener("click", () => {
    const targetId = tab.getAttribute("aria-controls");
    document.querySelectorAll('[role="tab"].st-tab').forEach((t) => {
      const active = t === tab;
      t.classList.toggle("is-active", active);
      t.setAttribute("aria-selected", String(active));
      $(t.getAttribute("aria-controls")).hidden = !active;
    });
    $(targetId).hidden = false;
  });
});

els.targetFaces.addEventListener("input", () => {
  els.outFaces.textContent = Number(els.targetFaces.value).toLocaleString();
  updateRangeFill(els.targetFaces);
  markPresetModified();
});
els.mixamoYaw.addEventListener("input", () => {
  els.outYaw.textContent = `${els.mixamoYaw.value}°`;
  updateRangeFill(els.mixamoYaw);
  markPresetModified();
});
els.delightStrength.addEventListener("input", () => {
  els.outDelightStrength.textContent = Number(els.delightStrength.value).toFixed(2);
  updateRangeFill(els.delightStrength);
  markPresetModified();
});
els.randSeed.addEventListener("change", () => { els.seedInput.disabled = els.randSeed.checked; });
els.shuffleBtn.addEventListener("click", () => {
  els.randSeed.checked = false;
  els.seedInput.disabled = false;
  els.seedInput.value = String(Math.floor(Math.random() * 999999) + 1);
  markPresetModified();
});
els.reexportFormat.addEventListener("change", updateReexportOptionsVisibility);

// Connect Agent tabs & controls
const agentTabs = [...document.querySelectorAll(".st-ca-tab")];
function activateAgentTab(tab, focusTab = false) {
  state.activeSnippet = tab.dataset.snippet;
  agentTabs.forEach((t) => {
    const active = t === tab;
    t.classList.toggle("is-active", active);
    t.setAttribute("aria-selected", String(active));
    t.tabIndex = active ? 0 : -1;
  });
  els.agentPanel?.setAttribute("aria-labelledby", tab.id);
  if (focusTab) tab.focus();
  renderAgentSnippet();
}
agentTabs.forEach((tab, idx) => {
  tab.addEventListener("click", () => activateAgentTab(tab, false));
  tab.addEventListener("keydown", (e) => {
    let next = -1;
    if (e.key === "ArrowRight") next = (idx + 1) % agentTabs.length;
    else if (e.key === "ArrowLeft") next = (idx - 1 + agentTabs.length) % agentTabs.length;
    else if (e.key === "Home") next = 0;
    else if (e.key === "End") next = agentTabs.length - 1;
    if (next >= 0) {
      e.preventDefault();
      activateAgentTab(agentTabs[next], true);
    }
  });
});

els.agentToggleKey?.addEventListener("click", () => {
  state.maskAgentKey = !state.maskAgentKey;
  renderAgentSnippet();
});
els.agentCopyUrl?.addEventListener("click", async () => {
  if (!state.backend.url) return;
  const orig = els.agentCopyUrl.textContent;
  try {
    await navigator.clipboard.writeText(state.backend.url);
    els.agentCopyUrl.textContent = "Copied!";
  } catch {
    els.agentCopyUrl.textContent = legacyCopy(state.backend.url) ? "Copied!" : "Failed";
  }
  setTimeout(() => { els.agentCopyUrl.textContent = orig; }, 1600);
});
els.agentCopyBtn?.addEventListener("click", async () => {
  const raw = buildAgentSnippet(state.activeSnippet, false);
  try {
    await navigator.clipboard.writeText(raw);
    reportCopy(els.agentCopyBtn, true);
  } catch {
    reportCopy(els.agentCopyBtn, legacyCopy(raw));
  }
});
els.agentOpenSettings?.addEventListener("click", () => {
  els.agentPopover?.hidePopover?.();
  openSettingsDialog("conn");
});

// Viewer toolbar controls (with aria-pressed sync)
document.querySelectorAll("[data-cam]").forEach((b) => b.addEventListener("click", () => state.viewer?.moveCamera(b.dataset.cam)));
document.querySelectorAll("[data-mode]").forEach((b) => b.addEventListener("click", () => {
  state.viewer?.setMode(b.dataset.mode);
  document.querySelectorAll("[data-mode]").forEach((x) => {
    const on = x === b;
    x.classList.toggle("is-on", on);
    x.setAttribute("aria-pressed", String(on));
  });
}));
document.querySelectorAll("[data-light]").forEach((b) => b.addEventListener("click", () => {
  state.viewer?.setLight(b.dataset.light);
  document.querySelectorAll("[data-light]").forEach((x) => {
    const on = x === b;
    x.classList.toggle("is-on", on);
    x.setAttribute("aria-pressed", String(on));
  });
}));
$("btn-v-spin").addEventListener("click", (e) => {
  const on = e.currentTarget.classList.toggle("is-on");
  e.currentTarget.setAttribute("aria-pressed", String(on));
  state.viewer?.setSpin(on);
});
$("btn-v-grid").addEventListener("click", (e) => {
  const on = e.currentTarget.classList.toggle("is-on");
  e.currentTarget.setAttribute("aria-pressed", String(on));
  state.viewer?.setGrid(on);
});
$("btn-v-shot").addEventListener("click", () => state.viewer?.screenshot());
$("btn-v-fs").addEventListener("click", () => {
  document.fullscreenElement ? document.exitFullscreen() : els.viewerBox.requestFullscreen?.();
});
$("btn-v-close").addEventListener("click", closePreview);

// Create, Re-export & Stop
els.createBtn.addEventListener("click", runGeneration);
els.reexportBtn.addEventListener("click", runReexport);
els.stopBtn.addEventListener("click", stopGeneration);

// ---------------------------------------------------------------------------
// Version Check & Safe Force-Update (preserves saved GPU URL/key)
// ---------------------------------------------------------------------------
const UPDATE_PARAM = "_cb";
let _pendingUpdateVersion = "";
let _lastUpdateCheck = 0;

(function cleanCacheBustParam() {
  try {
    const url = new URL(window.location.href);
    if (url.searchParams.has(UPDATE_PARAM)) {
      url.searchParams.delete(UPDATE_PARAM);
      window.history.replaceState(null, "", url.pathname + url.search + url.hash);
    }
  } catch (_) {}
})();

async function forceHardRefresh(targetVersion) {
  if (state.busy && !window.confirm("A 3D job is currently running. Reload and update now?")) {
    return;
  }
  try {
    if ("caches" in window) {
      const keys = await window.caches.keys();
      await Promise.all(keys.map((k) => window.caches.delete(k)));
    }
    if ("serviceWorker" in navigator) {
      const regs = await navigator.serviceWorker.getRegistrations();
      await Promise.all(regs.map((r) => r.unregister()));
    }
  } catch (_) {}
  const url = new URL(window.location.href);
  url.searchParams.set(UPDATE_PARAM, String(targetVersion || Date.now()));
  window.location.replace(url.toString());
}

async function checkForUpdate(manual = false) {
  try {
    const resp = await fetch(`./version.json?t=${Date.now()}`, { cache: "no-store", signal: AbortSignal.timeout(8000) });
    if (!resp.ok) {
      if (manual) await forceHardRefresh(Date.now());
      return false;
    }
    const data = await resp.json();
    const remoteVer = String(data?.version || "");
    if (remoteVer && remoteVer !== APP_VERSION) {
      _pendingUpdateVersion = remoteVer;
      const banner = $("update-banner");
      const txt = $("update-banner-text");
      if (txt) txt.textContent = `New version (v${remoteVer}) available.`;
      if (banner) banner.hidden = false;
      if (manual) await forceHardRefresh(remoteVer);
      return true;
    }
    if (manual) await forceHardRefresh(Date.now());
    return false;
  } catch (_) {
    if (manual) await forceHardRefresh(Date.now());
    return false;
  }
}

$("btn-force-update")?.addEventListener("click", () => checkForUpdate(true));
$("btn-apply-update")?.addEventListener("click", () => forceHardRefresh(_pendingUpdateVersion || Date.now()));
$("btn-dismiss-update")?.addEventListener("click", () => {
  const banner = $("update-banner");
  if (banner) banner.hidden = true;
});

window.addEventListener("load", () => {
  _lastUpdateCheck = Date.now();
  checkForUpdate(false);
});
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible" && Date.now() - _lastUpdateCheck > 60000) {
    _lastUpdateCheck = Date.now();
    checkForUpdate(false);
  }
});
