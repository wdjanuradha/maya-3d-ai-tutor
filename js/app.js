/**
 * Maya 3D AI — Main Application Controller
 * Coordinates:
 * - 3D Lip-Synced Avatar stage (TalkingHead + HeadAudio / Multi-Band Analyser)
 * - Manual Voice Capture (Tap or Hold to Talk) + Hands-Free Live Call Mode (Web Audio VAD)
 * - Optional User Webcam PiP + Multimodal Vision Frame Capture (<=512px JPEG)
 * - Hybrid Access: Personal Gemini API Key (Direct Unlimited) or Free Demo Proxy Mode
 * - Persona Modes, Structured Gemini 3.5 Flash-Lite JSON Brain, Gemini TTS + Browser Fallback
 */

import { AvatarController } from "./avatar3d.js";
import {
  DEFAULT_CHAT_MODEL,
  DEFAULT_DAILY_DEMO_LIMIT,
  MODE_META,
  resolveApiRoute,
  sendTurnToGemini,
  synthesizeGeminiTTS,
  speakWithBrowserTTS,
  cancelBrowserTTS,
} from "./gemini.js";

const STORAGE_KEY = "maya3d_settings_v1";
const DEMO_USAGE_KEY = "maya3d_demo_usage_v1";

// Live Mode VAD Tuning Constants
const VAD_CALIBRATION_MS = 450;
const VAD_MIN_SPEECH_MS = 400;     // Ignore short background noise spikes < 400ms
const VAD_SILENCE_STOP_MS = 1500;  // Auto-stop & send after ~1.5s continuous silence
const VAD_ECHO_RESUME_MS = 400;    // Auto-resume listening ~400ms after Maya finishes speaking

const DEFAULT_SETTINGS = {
  apiKey: "",
  chatModel: DEFAULT_CHAT_MODEL,
  proxyUrl: "",
  voiceEngine: "gemini", // "gemini" | "browser"
  geminiVoice: "Kore",   // "Kore" | "Aoede" | "Leda" | "Zephyr"
  avatarModel: "./avatars/maya.glb",
  cameraView: "upper",   // "upper" | "head"
  lipsyncMode: "auto",   // "auto" | "analyser"
  speechRate: 1.0,
};

// DOM References
const el = {
  avatarCanvas: document.getElementById("avatar-canvas"),
  presenceAura: document.getElementById("presence-aura"),
  avatarLoader: document.getElementById("avatar-loader"),
  loaderStatus: document.getElementById("loader-status"),
  loaderBarFill: document.getElementById("loader-bar-fill"),

  setupBanner: document.getElementById("setup-banner"),
  btnBannerSetup: document.getElementById("btn-banner-setup"),
  btnBannerDemo: document.getElementById("btn-banner-demo"),

  demoModeBadge: document.getElementById("demo-mode-badge"),
  demoBadgeText: document.getElementById("demo-badge-text"),

  statusPill: document.getElementById("status-pill"),
  statusText: document.getElementById("status-text"),
  statusAudioBars: document.getElementById("status-audio-bars"),

  modeBtns: document.querySelectorAll(".mode-btn"),
  roleplayBar: document.getElementById("roleplay-bar"),
  scenarioPills: document.querySelectorAll(".scenario-pill"),

  btnWebcamToggle: document.getElementById("btn-webcam-toggle"),
  iconCamOn: document.querySelector("#btn-webcam-toggle .icon-cam-on"),
  iconCamOff: document.querySelector("#btn-webcam-toggle .icon-cam-off"),
  webcamPip: document.getElementById("webcam-pip"),
  webcamVideo: document.getElementById("webcam-video"),
  btnClosePip: document.getElementById("btn-close-pip"),

  btnCameraToggle: document.getElementById("btn-camera-toggle"),
  btnChatToggle: document.getElementById("btn-chat-toggle"),
  chatBadge: document.getElementById("chat-badge"),
  btnSettings: document.getElementById("btn-settings"),

  grammarCard: document.getElementById("grammar-card"),
  grammarOriginalRow: document.getElementById("grammar-original-row"),
  grammarOriginal: document.getElementById("grammar-original"),
  grammarBetter: document.getElementById("grammar-better"),
  grammarSinhalaRow: document.getElementById("grammar-sinhala-row"),
  grammarSinhala: document.getElementById("grammar-sinhala"),
  btnReplayTip: document.getElementById("btn-replay-tip"),
  btnCloseGrammar: document.getElementById("btn-close-grammar"),

  subtitleOverlay: document.getElementById("subtitle-overlay"),
  subtitleText: document.getElementById("subtitle-text"),

  chatDrawer: document.getElementById("chat-drawer"),
  drawerModeSubtitle: document.getElementById("drawer-mode-subtitle"),
  chatMessages: document.getElementById("chat-messages"),
  btnClearChat: document.getElementById("btn-clear-chat"),
  btnCloseDrawer: document.getElementById("btn-close-drawer"),

  btnSubtitlesToggle: document.getElementById("btn-subtitles-toggle"),
  textForm: document.getElementById("text-form"),
  textInput: document.getElementById("text-input"),
  btnSend: document.getElementById("btn-send"),

  btnLiveMode: document.getElementById("btn-live-mode"),
  liveBtnLabel: document.getElementById("live-btn-label"),

  btnMic: document.getElementById("btn-mic"),
  micHint: document.getElementById("mic-hint"),
  iconMic: document.querySelector("#btn-mic .icon-mic"),
  iconMicOff: document.querySelector("#btn-mic .icon-mic-off"),
  iconStop: document.querySelector("#btn-mic .icon-stop"),

  settingsModal: document.getElementById("settings-modal"),
  btnCloseSettings: document.getElementById("btn-close-settings"),
  connectionStatusCard: document.getElementById("connection-status-card"),
  connTitle: document.getElementById("conn-title"),
  connDesc: document.getElementById("conn-desc"),
  inputApiKey: document.getElementById("input-api-key"),
  btnToggleKeyVis: document.getElementById("btn-toggle-key-vis"),
  inputChatModel: document.getElementById("input-chat-model"),
  inputProxyUrl: document.getElementById("input-proxy-url"),
  selectVoiceEngine: document.getElementById("select-voice-engine"),
  selectGeminiVoice: document.getElementById("select-gemini-voice"),
  selectAvatarModel: document.getElementById("select-avatar-model"),
  selectCameraView: document.getElementById("select-camera-view"),
  selectLipsyncMode: document.getElementById("select-lipsync-mode"),
  rangeSpeechRate: document.getElementById("range-speech-rate"),
  speechRateVal: document.getElementById("speech-rate-val"),
  inputCustomGlb: document.getElementById("input-custom-glb"),
  customGlbName: document.getElementById("custom-glb-name"),
  btnTestVoice: document.getElementById("btn-test-voice"),
  btnResetSettings: document.getElementById("btn-reset-settings"),
  btnSaveSettings: document.getElementById("btn-save-settings"),

  toastContainer: document.getElementById("toast-container"),
};

// Reusable offscreen canvas for webcam JPEG capture
const captureCanvas = document.createElement("canvas");
const captureCtx = captureCanvas.getContext("2d");

// Application State
const state = {
  settings: loadSettings(),
  mode: "teacher",
  scenario: "Job Interview",
  uiState: "idle", // "idle" | "listening" | "thinking" | "speaking" | "live-idle" | "live-muted"
  subtitlesEnabled: true,
  drawerOpen: false,
  history: [], // { role: 'user' | 'model', text: string }
  lastGrammarTip: null,
  customGlbBlobUrl: null,
  customGlbFilename: "",
  activeSpeechId: 0,

  // Manual MediaRecorder voice capture state
  mediaRecorder: null,
  mediaStream: null,
  audioChunks: [],
  recordingStartMs: 0,
  recordingMimeType: "audio/webm",
  isHoldMode: false,
  pointerDownMs: 0,
  pointerActive: false,
  holdTimer: null,

  // Hands-Free Live Call Mode (Web Audio VAD) state
  live: {
    active: false,
    muted: false,
    stream: null,
    sourceNode: null,
    analyser: null,
    timeData: null,
    rafId: null,
    calibratingUntil: 0,
    calibSamples: [],
    noiseFloor: 0.014,
    startThreshold: 0.032,
    silenceThreshold: 0.02,
    recorder: null,
    chunks: [],
    mimeType: "audio/webm",
    isCapturingSpeech: false,
    discardCurrentCapture: false,
    speechActiveMs: 0,
    lastFrameMs: 0,
    silenceStartMs: 0,
    echoCooldown: false,
    echoResumeTimer: null,
  },

  // User Webcam Vision state
  webcam: {
    active: false,
    stream: null,
    dragging: false,
    dragOffsetX: 0,
    dragOffsetY: 0,
  },
};

let avatar = null;

/* ==========================================================================
   Initialization
   ========================================================================== */

async function bootstrap() {
  bindUIEvents();
  syncSettingsUI();
  updateConnectionUI();
  preloadBrowserVoices();

  // Initialize 3D Avatar
  avatar = new AvatarController(el.avatarCanvas, {
    onAmplitude: (amp) => {
      if (state.uiState === "speaking") {
        const scale = 0.96 + amp * 0.22;
        el.presenceAura.style.transform = `translate(-50%, -50%) scale(${scale.toFixed(3)})`;
      }
    },
  });

  const initialModel =
    state.settings.avatarModel === "custom"
      ? "./avatars/maya.glb"
      : state.settings.avatarModel;

  try {
    el.loaderStatus.textContent = "Loading Maya 3D studio avatar…";
    await avatar.init({
      avatarUrl: initialModel,
      cameraView: state.settings.cameraView,
      lipsyncMode: state.settings.lipsyncMode,
      onProgress: (pct) => {
        el.loaderBarFill.style.width = `${Math.max(12, pct)}%`;
        el.loaderStatus.textContent = `Loading 3D avatar… ${pct}%`;
      },
    });
    el.loaderBarFill.style.width = "100%";
    el.loaderStatus.textContent = "Maya is ready!";
    setTimeout(() => {
      el.avatarLoader.classList.add("fade-out");
    }, 260);
  } catch (err) {
    console.error("[Maya] Failed to initialize 3D avatar:", err);
    el.loaderStatus.textContent =
      "Could not load 3D avatar. Check console or refresh.";
    showToast("Failed to load 3D avatar model.", "error");
  }
}

function preloadBrowserVoices() {
  if ("speechSynthesis" in window) {
    window.speechSynthesis.getVoices();
    window.speechSynthesis.onvoiceschanged = () => {
      window.speechSynthesis.getVoices();
    };
  }
}

/* ==========================================================================
   Settings & Hybrid Connection / Demo Quota Management
   ========================================================================== */

function loadSettings() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_SETTINGS };
    const parsed = JSON.parse(raw);
    const merged = { ...DEFAULT_SETTINGS, ...parsed };
    // Migrate deprecated gemini-2.5-flash or empty value cleanly
    if (!merged.chatModel || merged.chatModel.trim() === "gemini-2.5-flash") {
      merged.chatModel = DEFAULT_CHAT_MODEL;
    }
    return merged;
  } catch (_) {
    return { ...DEFAULT_SETTINGS };
  }
}

function saveSettings() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state.settings));
  } catch (err) {
    console.warn("[Maya] localStorage save failed:", err);
  }
}

function getTodayKey() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(
    now.getDate()
  ).padStart(2, "0")}`;
}

function getDemoUsage() {
  const today = getTodayKey();
  try {
    const raw = localStorage.getItem(DEMO_USAGE_KEY);
    if (!raw) return { date: today, used: 0, serverRemaining: null };
    const parsed = JSON.parse(raw);
    if (parsed.date !== today) {
      return { date: today, used: 0, serverRemaining: null };
    }
    return {
      date: today,
      used: Number(parsed.used) || 0,
      serverRemaining:
        typeof parsed.serverRemaining === "number" ? parsed.serverRemaining : null,
    };
  } catch (_) {
    return { date: today, used: 0, serverRemaining: null };
  }
}

function recordDemoTurn(serverDemoRemaining = null) {
  const usage = getDemoUsage();
  usage.used += 1;
  if (typeof serverDemoRemaining === "number") {
    usage.serverRemaining = serverDemoRemaining;
  }
  try {
    localStorage.setItem(DEMO_USAGE_KEY, JSON.stringify(usage));
  } catch (_) {}
  updateConnectionUI();
}

function getRemainingDemoTurns() {
  const usage = getDemoUsage();
  if (typeof usage.serverRemaining === "number") {
    return Math.max(0, usage.serverRemaining);
  }
  return Math.max(0, DEFAULT_DAILY_DEMO_LIMIT - usage.used);
}

function getActiveRoute(overrideSettings = null) {
  const cfg = overrideSettings || state.settings;
  return resolveApiRoute({ apiKey: cfg.apiKey, proxyUrl: cfg.proxyUrl });
}

function hasApiAccess() {
  return getActiveRoute().mode !== "none";
}

function updateConnectionUI(previewSettings = null) {
  const route = getActiveRoute(previewSettings);
  const remaining = getRemainingDemoTurns();

  // Top banner & demo badge reflect saved settings
  const liveRoute = getActiveRoute();
  if (liveRoute.mode === "none") {
    el.setupBanner.classList.remove("hidden");
    el.demoModeBadge.classList.add("hidden");
  } else if (liveRoute.mode === "proxy") {
    el.setupBanner.classList.add("hidden");
    el.demoModeBadge.classList.remove("hidden");
    el.demoBadgeText.textContent = `Free Demo Mode • ${remaining} left today`;
  } else {
    el.setupBanner.classList.add("hidden");
    el.demoModeBadge.classList.add("hidden");
  }

  // Settings Modal Connection Status Card (supports live preview while typing)
  el.connectionStatusCard.dataset.mode = route.mode;
  if (route.mode === "personal") {
    el.connTitle.textContent = "Personal Gemini API Key (Unlimited)";
    el.connDesc.textContent =
      "Calling Google Gemini directly with your personal key stored in this browser.";
  } else if (route.mode === "proxy") {
    el.connTitle.textContent = `Free Demo Mode (${remaining} turns left today)`;
    el.connDesc.textContent =
      "Routing through the proxy server — no API key needed. Add your own free key below anytime for unlimited use.";
  } else {
    el.connTitle.textContent = "Not Connected";
    el.connDesc.textContent =
      "Paste your own free Google Gemini API key below (recommended) or enter a Cloudflare Worker Proxy URL.";
  }
}

function syncSettingsUI() {
  el.inputApiKey.value = state.settings.apiKey || "";
  el.inputChatModel.value = state.settings.chatModel || DEFAULT_CHAT_MODEL;
  el.inputProxyUrl.value = state.settings.proxyUrl || "";
  el.selectVoiceEngine.value = state.settings.voiceEngine || "gemini";
  el.selectGeminiVoice.value = state.settings.geminiVoice || "Kore";
  el.selectAvatarModel.value =
    state.settings.avatarModel === "custom" && state.customGlbBlobUrl
      ? "custom"
      : state.settings.avatarModel || "./avatars/maya.glb";
  el.selectCameraView.value = state.settings.cameraView || "upper";
  el.selectLipsyncMode.value = state.settings.lipsyncMode || "auto";
  el.rangeSpeechRate.value = String(state.settings.speechRate || 1.0);
  el.speechRateVal.textContent = `${Number(state.settings.speechRate || 1.0)
    .toFixed(2)
    .replace(/\.00$/, ".0")}x`;
  el.customGlbName.textContent =
    state.customGlbFilename || "No custom file loaded";
  updateConnectionUI();
}

/* ==========================================================================
   UI State & Visual Indicators
   ========================================================================== */

function setUIState(nextState, customLabel = null) {
  state.uiState = nextState;
  el.statusPill.dataset.state = nextState;
  el.presenceAura.dataset.state =
    nextState === "live-idle" ? "listening" : nextState === "live-muted" ? "idle" : nextState;
  el.btnMic.dataset.state = nextState;

  if (nextState !== "speaking") {
    el.presenceAura.style.transform = "";
  }

  // Toggle live reactive bar heights vs CSS wave animation
  const useVadBars = state.live.active && (nextState === "live-idle" || nextState === "listening");
  el.statusPill.classList.toggle("vad-reactive", useVadBars);
  if (!useVadBars) {
    resetAudioBarHeights();
  }

  const defaultLabels = state.live.active
    ? {
        idle: "Live: Listening…",
        "live-idle": "Live: Listening…",
        "live-muted": "Live: Muted",
        listening: "Live: Hearing you…",
        thinking: "Live: Maya is replying…",
        speaking: "Live: Maya is replying…",
      }
    : {
        idle: "Ready to talk",
        listening: "Listening…",
        thinking: "Thinking…",
        speaking: "Speaking…",
      };

  el.statusText.textContent = customLabel || defaultLabels[nextState] || "Ready";

  // Update Mic Button icons & hint cleanly for Live Mode vs Manual Mode
  if (state.live.active) {
    const isSpeaking = nextState === "speaking";
    const isMuted = state.live.muted && !isSpeaking;
    el.iconStop.classList.toggle("hidden", !isSpeaking);
    el.iconMicOff.classList.toggle("hidden", !isMuted);
    el.iconMic.classList.toggle("hidden", isSpeaking || isMuted);

    if (isSpeaking) {
      el.micHint.textContent = "Tap to interrupt";
    } else if (isMuted) {
      el.micHint.textContent = "Muted (Tap)";
    } else if (nextState === "thinking") {
      el.micHint.textContent = "Replying…";
    } else {
      el.micHint.textContent = "Tap to mute";
    }
  } else {
    const showStopIcon = nextState === "listening" || nextState === "speaking";
    el.iconMicOff.classList.add("hidden");
    el.iconMic.classList.toggle("hidden", showStopIcon);
    el.iconStop.classList.toggle("hidden", !showStopIcon);

    if (nextState === "listening") {
      el.micHint.textContent = state.isHoldMode ? "Release to send" : "Tap to send";
    } else if (nextState === "speaking") {
      el.micHint.textContent = "Tap to interrupt";
    } else if (nextState === "thinking") {
      el.micHint.textContent = "Thinking…";
    } else {
      el.micHint.textContent = "Tap or Hold";
    }
  }

  if (avatar && avatar.isLoaded) {
    const avatarState =
      nextState === "live-idle"
        ? "listening"
        : nextState === "live-muted"
          ? "idle"
          : nextState;
    avatar.setPresenceState(avatarState);
  }
}

function updateAudioBarsFromRms(rms) {
  if (!el.statusAudioBars) return;
  const spans = el.statusAudioBars.children;
  const norm = Math.min(1, Math.max(0, (rms - 0.006) * 14));
  const weights = [0.65, 1.0, 0.85, 0.55];
  for (let i = 0; i < spans.length; i++) {
    const jitter = 0.85 + Math.random() * 0.3;
    const h = Math.round(3 + norm * weights[i] * jitter * 11);
    spans[i].style.height = `${Math.min(14, Math.max(3, h))}px`;
    spans[i].style.opacity = `${(0.45 + norm * 0.55).toFixed(2)}`;
  }
}

function resetAudioBarHeights() {
  if (!el.statusAudioBars) return;
  for (const span of el.statusAudioBars.children) {
    span.style.height = "";
    span.style.opacity = "";
  }
}

function showSubtitle(text) {
  if (!state.subtitlesEnabled || !text) {
    el.subtitleOverlay.classList.add("hidden");
    return;
  }
  el.subtitleText.textContent = text;
  el.subtitleOverlay.classList.remove("hidden");
}

function hideSubtitle() {
  el.subtitleOverlay.classList.add("hidden");
}

function showGrammarCard(tip) {
  if (!tip || !tip.betterEnglish) return;
  state.lastGrammarTip = tip;

  if (tip.original) {
    el.grammarOriginal.textContent = tip.original;
    el.grammarOriginalRow.classList.remove("hidden");
  } else {
    el.grammarOriginalRow.classList.add("hidden");
  }

  el.grammarBetter.textContent = tip.betterEnglish;

  if (tip.sinhalaNote) {
    el.grammarSinhala.textContent = tip.sinhalaNote;
    el.grammarSinhalaRow.classList.remove("hidden");
  } else {
    el.grammarSinhalaRow.classList.add("hidden");
  }

  el.grammarCard.classList.remove("hidden");
}

function hideGrammarCard() {
  el.grammarCard.classList.add("hidden");
}

function showToast(message, type = "info") {
  const toast = document.createElement("div");
  toast.className = `toast ${type}`;
  toast.textContent = message;
  el.toastContainer.appendChild(toast);
  setTimeout(() => {
    toast.style.opacity = "0";
    toast.style.transition = "opacity 0.25s ease";
    setTimeout(() => toast.remove(), 260);
  }, 3800);
}

/* ==========================================================================
   Chat Drawer Rendering
   ========================================================================== */

function appendChatMessage({ sender, text, grammarTip = null, withVision = false }) {
  const emptyState = el.chatMessages.querySelector(".chat-empty-state");
  if (emptyState) emptyState.remove();

  const bubble = document.createElement("div");
  bubble.className = `msg-bubble ${sender} sinhala-text`;

  const meta = document.createElement("div");
  meta.className = "msg-meta";
  const who = document.createElement("span");
  who.textContent = sender === "user" ? (withVision ? "You 📷" : "You") : "Maya";
  meta.appendChild(who);

  if (sender === "maya") {
    const replayBtn = document.createElement("button");
    replayBtn.type = "button";
    replayBtn.className = "msg-replay-btn";
    replayBtn.textContent = "🔊 Replay";
    replayBtn.addEventListener("click", () => {
      speakText(text, "smile");
    });
    meta.appendChild(replayBtn);
  }

  const body = document.createElement("div");
  body.textContent = text;

  bubble.appendChild(meta);
  bubble.appendChild(body);

  if (grammarTip && grammarTip.betterEnglish) {
    const tipBox = document.createElement("div");
    tipBox.className = "msg-inline-tip";

    const better = document.createElement("span");
    better.className = "tip-better";
    better.textContent = `✨ ${grammarTip.betterEnglish}`;
    tipBox.appendChild(better);

    if (grammarTip.sinhalaNote) {
      const note = document.createElement("span");
      note.className = "tip-note sinhala-text";
      note.textContent = grammarTip.sinhalaNote;
      tipBox.appendChild(note);
    }
    bubble.appendChild(tipBox);
  }

  el.chatMessages.appendChild(bubble);
  el.chatMessages.scrollTop = el.chatMessages.scrollHeight;

  if (!state.drawerOpen && sender === "maya") {
    el.chatBadge.classList.remove("hidden");
  }
}

function clearConversation() {
  state.history = [];
  hideGrammarCard();
  hideSubtitle();
  el.chatMessages.innerHTML = `
    <div class="chat-empty-state">
      <p class="chat-empty-title">Speak naturally in English, සිංහල, or Singlish</p>
      <p class="chat-empty-hint">No language switch needed — use Live Call, hold/tap the mic, or type below.</p>
      <div class="quick-prompts">
        <button class="quick-prompt-chip" type="button" data-prompt="Hi Maya! Can we practice English speaking together?">Hi Maya! Let's practice English</button>
        <button class="quick-prompt-chip sinhala-text" type="button" data-prompt="මට office meeting එකකදී polite විදිහට කතා කරන හැටි කියලා දෙන්න">මට office meeting එකකදී polite විදිහට කතා කරන හැටි කියලා දෙන්න</button>
        <button class="quick-prompt-chip" type="button" data-prompt="Yesterday I go to office late because rain was very heavy.">Correct my sentence (Yesterday I go…)</button>
      </div>
    </div>
  `;
  bindQuickPromptChips();
  showToast("Conversation cleared.", "info");
}

/* ==========================================================================
   User Webcam + Draggable PiP + Lightweight JPEG Vision Capture
   ========================================================================== */

async function toggleWebcam() {
  if (state.webcam.active) {
    stopWebcam();
    showToast("Camera turned off.", "info");
    return;
  }
  await startWebcam();
}

async function startWebcam() {
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    showToast("Webcam is not supported in this browser.", "error");
    return;
  }

  try {
    const stream = await navigator.mediaDevices.getUserMedia({
      video: {
        facingMode: "user",
        width: { ideal: 640 },
        height: { ideal: 480 },
      },
      audio: false,
    });

    state.webcam.stream = stream;
    state.webcam.active = true;

    // Show PiP container BEFORE calling video.play() (prevents hidden-video stall on Safari/Chrome)
    el.webcamPip.classList.remove("hidden");
    el.btnWebcamToggle.classList.add("active");
    el.btnWebcamToggle.setAttribute("aria-pressed", "true");
    el.iconCamOn.classList.remove("hidden");
    el.iconCamOff.classList.add("hidden");

    el.webcamVideo.srcObject = stream;
    el.webcamVideo.play().catch(() => {});

    showToast("Camera on — Maya can now notice your expressions!", "success");
  } catch (err) {
    stopWebcam();
    if (err.name === "NotAllowedError" || err.name === "PermissionDeniedError") {
      showToast("Camera permission denied. Allow camera access to use Vision.", "error");
    } else if (err.name === "NotFoundError") {
      showToast("No webcam found on this device.", "error");
    } else {
      showToast(`Camera error: ${err.message || err}`, "error");
    }
  }
}

function stopWebcam() {
  if (state.webcam.stream) {
    state.webcam.stream.getTracks().forEach((t) => t.stop());
    state.webcam.stream = null;
  }
  state.webcam.active = false;
  el.webcamVideo.srcObject = null;
  el.webcamPip.classList.add("hidden");
  el.btnWebcamToggle.classList.remove("active");
  el.btnWebcamToggle.setAttribute("aria-pressed", "false");
  el.iconCamOn.classList.add("hidden");
  el.iconCamOff.classList.remove("hidden");
}

/**
 * Capture a lightweight JPEG snapshot (max width 512px, quality 0.7) from the webcam
 * right when a voice or text turn is sent.
 */
function captureWebcamFrame() {
  if (
    !state.webcam.active ||
    !el.webcamVideo ||
    el.webcamVideo.readyState < 2 ||
    !el.webcamVideo.videoWidth ||
    !el.webcamVideo.videoHeight ||
    !captureCtx
  ) {
    return null;
  }

  const vw = el.webcamVideo.videoWidth;
  const vh = el.webcamVideo.videoHeight;
  const maxWidth = 512;
  const scale = vw > maxWidth ? maxWidth / vw : 1;
  const targetW = Math.max(1, Math.round(vw * scale));
  const targetH = Math.max(1, Math.round(vh * scale));

  captureCanvas.width = targetW;
  captureCanvas.height = targetH;
  captureCtx.drawImage(el.webcamVideo, 0, 0, targetW, targetH);

  try {
    const dataUrl = captureCanvas.toDataURL("image/jpeg", 0.7);
    const commaIdx = dataUrl.indexOf(",");
    if (commaIdx < 0) return null;
    return {
      imageBase64: dataUrl.slice(commaIdx + 1),
      imageMimeType: "image/jpeg",
    };
  } catch (err) {
    console.warn("[Maya Vision] Frame capture failed:", err);
    return null;
  }
}

function initWebcamPipDrag() {
  const pip = el.webcamPip;
  if (!pip) return;

  pip.addEventListener("pointerdown", (e) => {
    if (e.target.closest("#btn-close-pip")) return;
    e.preventDefault();
    const rect = pip.getBoundingClientRect();
    state.webcam.dragging = true;
    state.webcam.dragOffsetX = e.clientX - rect.left;
    state.webcam.dragOffsetY = e.clientY - rect.top;

    pip.style.left = `${rect.left}px`;
    pip.style.top = `${rect.top}px`;
    pip.style.right = "auto";
    pip.style.bottom = "auto";
    pip.classList.add("dragging");
    try {
      pip.setPointerCapture?.(e.pointerId);
    } catch (_) {}
  });

  pip.addEventListener("pointermove", (e) => {
    if (!state.webcam.dragging) return;
    const rect = pip.getBoundingClientRect();
    const pad = 12;
    const maxLeft = Math.max(pad, window.innerWidth - rect.width - pad);
    const maxTop = Math.max(pad, window.innerHeight - rect.height - pad);
    const nextLeft = Math.min(maxLeft, Math.max(pad, e.clientX - state.webcam.dragOffsetX));
    const nextTop = Math.min(maxTop, Math.max(pad, e.clientY - state.webcam.dragOffsetY));
    pip.style.left = `${nextLeft}px`;
    pip.style.top = `${nextTop}px`;
  });

  const endDrag = () => {
    if (!state.webcam.dragging) return;
    state.webcam.dragging = false;
    pip.classList.remove("dragging");
  };

  pip.addEventListener("pointerup", endDrag);
  pip.addEventListener("pointercancel", endDrag);
}

/* ==========================================================================
   Hands-Free Live Conversation Mode (Web Audio VAD Auto-Listen)
   ========================================================================== */

async function toggleLiveMode() {
  if (state.live.active) {
    stopLiveMode();
    showToast("Live Call Mode stopped.", "info");
    return;
  }
  await startLiveMode();
}

async function startLiveMode() {
  if (avatar) await avatar.ensureAudioContext();

  if (!hasApiAccess()) {
    openSettingsModal();
    showToast("Add your free Gemini API key or proxy to start Live Call Mode.", "info");
    return;
  }

  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    showToast("Microphone access is not supported in this browser.", "error");
    return;
  }

  // Stop any manual recording or playback first
  stopRecording();
  interruptSpeaking();

  try {
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true,
      },
    });

    const audioCtx = avatar?.audioCtx || new (window.AudioContext || window.webkitAudioContext)();
    if (audioCtx.state === "suspended") {
      await Promise.race([
        audioCtx.resume().catch(() => {}),
        new Promise((resolve) => setTimeout(resolve, 350)),
      ]);
    }

    const sourceNode = audioCtx.createMediaStreamSource(stream);
    const analyser = audioCtx.createAnalyser();
    analyser.fftSize = 1024;
    analyser.smoothingTimeConstant = 0.25;
    sourceNode.connect(analyser);

    const live = state.live;
    live.active = true;
    live.muted = false;
    live.stream = stream;
    live.sourceNode = sourceNode;
    live.analyser = analyser;
    live.timeData = new Float32Array(analyser.fftSize);
    live.calibratingUntil = performance.now() + VAD_CALIBRATION_MS;
    live.calibSamples = [];
    live.noiseFloor = 0.014;
    live.startThreshold = 0.032;
    live.silenceThreshold = 0.02;
    live.isCapturingSpeech = false;
    live.discardCurrentCapture = false;
    live.speechActiveMs = 0;
    live.silenceStartMs = 0;
    live.echoCooldown = false;
    live.lastFrameMs = performance.now();

    el.btnLiveMode.classList.add("active");
    el.btnLiveMode.setAttribute("aria-pressed", "true");
    el.liveBtnLabel.textContent = "Stop Live";

    setUIState("live-idle", "Live: Listening…");
    showToast("Live Call Mode ON — speak naturally, pause to send!", "success");

    live.rafId = requestAnimationFrame(vadLoop);
  } catch (err) {
    stopLiveMode();
    if (err.name === "NotAllowedError" || err.name === "PermissionDeniedError") {
      showToast("Microphone permission denied. Allow mic access for Live Mode.", "error");
    } else {
      showToast(`Live Mode mic error: ${err.message || err}`, "error");
    }
  }
}

function stopLiveMode() {
  const live = state.live;
  live.active = false;
  live.muted = false;
  live.echoCooldown = false;

  clearTimeout(live.echoResumeTimer);
  live.echoResumeTimer = null;

  if (live.rafId) {
    cancelAnimationFrame(live.rafId);
    live.rafId = null;
  }

  if (live.recorder && live.recorder.state !== "inactive") {
    live.discardCurrentCapture = true;
    try {
      live.recorder.stop();
    } catch (_) {}
  }
  live.recorder = null;
  live.chunks = [];
  live.isCapturingSpeech = false;

  if (live.sourceNode) {
    try {
      live.sourceNode.disconnect();
    } catch (_) {}
    live.sourceNode = null;
  }
  live.analyser = null;
  live.timeData = null;

  if (live.stream) {
    live.stream.getTracks().forEach((t) => t.stop());
    live.stream = null;
  }

  el.btnLiveMode.classList.remove("active");
  el.btnLiveMode.setAttribute("aria-pressed", "false");
  el.liveBtnLabel.textContent = "Live Call";

  if (state.uiState !== "thinking" && state.uiState !== "speaking") {
    setUIState("idle");
  }
}

function toggleLiveMute() {
  const live = state.live;
  if (!live.active) return;

  live.muted = !live.muted;
  if (live.muted) {
    if (live.recorder && live.recorder.state !== "inactive") {
      live.discardCurrentCapture = true;
      try {
        live.recorder.stop();
      } catch (_) {}
    }
    live.isCapturingSpeech = false;
    setUIState("live-muted", "Live: Muted");
    showToast("Live mic muted.", "info");
  } else {
    live.calibratingUntil = performance.now() + 250;
    live.calibSamples = [];
    setUIState("live-idle", "Live: Listening…");
    showToast("Live mic unmuted.", "info");
  }
}

/**
 * Resume Live VAD listening cleanly ~400ms after Maya stops speaking (echo prevention)
 */
function scheduleLiveResume() {
  const live = state.live;
  if (!live.active) return;

  clearTimeout(live.echoResumeTimer);
  live.echoCooldown = true;

  live.echoResumeTimer = setTimeout(() => {
    if (!live.active) return;
    live.echoCooldown = false;
    live.isCapturingSpeech = false;
    live.speechActiveMs = 0;
    live.silenceStartMs = 0;
    live.lastFrameMs = performance.now();

    if (live.muted) {
      setUIState("live-muted", "Live: Muted");
    } else if (state.uiState !== "thinking" && state.uiState !== "speaking") {
      setUIState("live-idle", "Live: Listening…");
    }
  }, VAD_ECHO_RESUME_MS);
}

function startLiveUtteranceCapture() {
  const live = state.live;
  if (!live.stream || live.isCapturingSpeech) return;

  const mimeType = pickBestRecorderMimeType();
  const options = mimeType ? { mimeType } : undefined;

  try {
    const recorder = new MediaRecorder(live.stream, options);
    live.recorder = recorder;
    live.chunks = [];
    live.mimeType = recorder.mimeType || mimeType || "audio/webm";
    live.isCapturingSpeech = true;
    live.discardCurrentCapture = false;
    live.speechActiveMs = 0;
    live.silenceStartMs = 0;

    recorder.ondataavailable = (ev) => {
      if (ev.data && ev.data.size > 0) {
        live.chunks.push(ev.data);
      }
    };

    recorder.onstop = async () => {
      const shouldDiscard = live.discardCurrentCapture || !live.active;
      const speechMs = live.speechActiveMs;
      const chunks = live.chunks;
      const mime = live.mimeType;

      live.recorder = null;
      live.chunks = [];
      live.isCapturingSpeech = false;
      live.speechActiveMs = 0;
      live.silenceStartMs = 0;

      if (shouldDiscard) {
        return;
      }

      const blob = new Blob(chunks, { type: mime });

      // Ignore short background noise spikes (< 400ms active speech)
      if (speechMs < VAD_MIN_SPEECH_MS || blob.size < 450) {
        if (live.active && !live.muted) {
          setUIState("live-idle", "Live: Listening…");
        }
        return;
      }

      // Echo prevention: pause VAD immediately while Maya thinks & speaks
      live.echoCooldown = true;
      const webcamFrame = captureWebcamFrame();
      const base64 = await blobToBase64(blob);

      await handleUserTurn({
        audioBase64: base64,
        audioMimeType: mime,
        imageBase64: webcamFrame?.imageBase64 || null,
        imageMimeType: webcamFrame?.imageMimeType || "image/jpeg",
      });
    };

    recorder.start(100);
    setUIState("listening", "Live: Hearing you…");
  } catch (err) {
    console.error("[Maya VAD] Failed to start MediaRecorder:", err);
    live.isCapturingSpeech = false;
  }
}

function stopLiveUtteranceCapture(discard = false) {
  const live = state.live;
  if (!live.recorder || live.recorder.state === "inactive") return;
  live.discardCurrentCapture = discard;
  try {
    live.recorder.stop();
  } catch (_) {
    live.isCapturingSpeech = false;
  }
}

function vadLoop(now) {
  const live = state.live;
  if (!live.active || !live.analyser) return;

  const dt = Math.min(100, Math.max(8, now - (live.lastFrameMs || now)));
  live.lastFrameMs = now;

  // Strictly pause VAD while muted, thinking, speaking, or in post-speech echo cooldown
  const paused =
    live.muted ||
    live.echoCooldown ||
    state.uiState === "thinking" ||
    state.uiState === "speaking";

  if (!paused) {
    live.analyser.getFloatTimeDomainData(live.timeData);
    let sumSq = 0;
    for (let i = 0; i < live.timeData.length; i++) {
      const s = live.timeData[i];
      sumSq += s * s;
    }
    const rms = Math.sqrt(sumSq / live.timeData.length);

    updateAudioBarsFromRms(rms);

    // Initial ambient noise floor calibration
    if (now < live.calibratingUntil) {
      live.calibSamples.push(rms);
    } else if (live.calibSamples.length > 0) {
      const sorted = [...live.calibSamples].sort((a, b) => a - b);
      const median = sorted[Math.floor(sorted.length * 0.6)] || 0.012;
      live.noiseFloor = Math.min(0.055, Math.max(0.007, median));
      live.startThreshold = Math.max(0.024, live.noiseFloor * 2.45);
      live.silenceThreshold = Math.max(0.016, live.noiseFloor * 1.65);
      live.calibSamples = [];
    } else if (!live.isCapturingSpeech) {
      // Gently adapt ambient noise floor when idle
      if (rms < live.startThreshold) {
        live.noiseFloor = live.noiseFloor * 0.985 + rms * 0.015;
        live.noiseFloor = Math.min(0.055, Math.max(0.007, live.noiseFloor));
        live.startThreshold = Math.max(0.024, live.noiseFloor * 2.45);
        live.silenceThreshold = Math.max(0.016, live.noiseFloor * 1.65);
      } else {
        // User started speaking -> begin capturing immediately
        startLiveUtteranceCapture();
        live.speechActiveMs = dt;
        live.silenceStartMs = 0;
      }
    } else {
      // Currently capturing an utterance
      if (rms >= live.silenceThreshold) {
        live.speechActiveMs += dt;
        live.silenceStartMs = 0;
      } else {
        if (live.silenceStartMs === 0) {
          live.silenceStartMs = now;
        } else if (now - live.silenceStartMs >= VAD_SILENCE_STOP_MS) {
          // ~1.5s of continuous silence -> stop and process turn
          stopLiveUtteranceCapture(false);
        }
      }
    }
  }

  live.rafId = requestAnimationFrame(vadLoop);
}

/* ==========================================================================
   Manual Voice Recording (MediaRecorder: Auto-detect WebM/MP4 + Tap/Hold)
   ========================================================================== */

function pickBestRecorderMimeType() {
  if (typeof MediaRecorder === "undefined") return "";
  const candidates = [
    "audio/webm;codecs=opus",
    "audio/webm",
    "audio/mp4",
    "audio/ogg;codecs=opus",
    "audio/aac",
  ];
  for (const mime of candidates) {
    if (MediaRecorder.isTypeSupported(mime)) {
      return mime;
    }
  }
  return "";
}

async function startRecording() {
  if (state.uiState === "thinking") return;

  // Unlock Web Audio on gesture
  if (avatar) await avatar.ensureAudioContext();

  // Interrupt Maya if currently speaking
  if (state.uiState === "speaking") {
    interruptSpeaking();
  }

  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    showToast("Microphone recording is not supported in this browser.", "error");
    return;
  }

  try {
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true,
      },
    });

    const mimeType = pickBestRecorderMimeType();
    const options = mimeType ? { mimeType } : undefined;
    const recorder = new MediaRecorder(stream, options);

    state.mediaStream = stream;
    state.mediaRecorder = recorder;
    state.audioChunks = [];
    state.recordingMimeType = recorder.mimeType || mimeType || "audio/webm";
    state.recordingStartMs = Date.now();

    recorder.ondataavailable = (ev) => {
      if (ev.data && ev.data.size > 0) {
        state.audioChunks.push(ev.data);
      }
    };

    recorder.onstop = async () => {
      cleanupStream();
      const durationMs = Date.now() - state.recordingStartMs;
      const blob = new Blob(state.audioChunks, { type: state.recordingMimeType });
      state.audioChunks = [];

      if (durationMs < 350 || blob.size < 400) {
        setUIState("idle");
        showToast("Hold a bit longer or tap once to speak.", "info");
        return;
      }

      const webcamFrame = captureWebcamFrame();
      const base64 = await blobToBase64(blob);
      await handleUserTurn({
        audioBase64: base64,
        audioMimeType: state.recordingMimeType,
        imageBase64: webcamFrame?.imageBase64 || null,
        imageMimeType: webcamFrame?.imageMimeType || "image/jpeg",
      });
    };

    recorder.start(100);
    setUIState("listening");
  } catch (err) {
    cleanupStream();
    setUIState("idle");
    if (err.name === "NotAllowedError" || err.name === "PermissionDeniedError") {
      showToast("Microphone permission denied. Please allow mic access.", "error");
    } else {
      showToast(`Mic error: ${err.message || err}`, "error");
    }
  }
}

function stopRecording() {
  if (state.mediaRecorder && state.mediaRecorder.state !== "inactive") {
    try {
      state.mediaRecorder.stop();
    } catch (_) {
      cleanupStream();
      setUIState("idle");
    }
  }
}

function cleanupStream() {
  if (state.mediaStream) {
    state.mediaStream.getTracks().forEach((t) => t.stop());
    state.mediaStream = null;
  }
  state.mediaRecorder = null;
}

function blobToBase64(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = String(reader.result || "");
      const idx = result.indexOf(",");
      resolve(idx >= 0 ? result.slice(idx + 1) : result);
    };
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  });
}

/* ==========================================================================
   AI Turn Pipeline (Audio/Text + Optional Webcam Frame -> Gemini -> TTS)
   ========================================================================== */

async function handleUserTurn({
  text = null,
  audioBase64 = null,
  audioMimeType = "audio/webm",
  imageBase64 = null,
  imageMimeType = "image/jpeg",
}) {
  if (avatar) await avatar.ensureAudioContext();

  if (!hasApiAccess()) {
    setUIState(state.live.active ? "live-idle" : "idle");
    openSettingsModal();
    showToast(
      "Add your free Gemini API key or proxy in Settings to talk with Maya.",
      "info"
    );
    return;
  }

  // Capture webcam frame automatically for text turns too if not already captured
  if (!imageBase64 && state.webcam.active) {
    const frame = captureWebcamFrame();
    if (frame) {
      imageBase64 = frame.imageBase64;
      imageMimeType = frame.imageMimeType;
    }
  }

  interruptSpeaking(false);
  if (state.live.active) {
    state.live.echoCooldown = true;
  }
  setUIState("thinking", state.live.active ? "Live: Maya is replying…" : "Thinking…");

  // For typed messages, show immediately in chat drawer
  if (text) {
    appendChatMessage({
      sender: "user",
      text,
      withVision: Boolean(imageBase64),
    });
  }

  try {
    const result = await sendTurnToGemini({
      apiKey: state.settings.apiKey,
      proxyUrl: state.settings.proxyUrl,
      chatModel: state.settings.chatModel || DEFAULT_CHAT_MODEL,
      mode: state.mode,
      scenario: state.scenario,
      history: state.history,
      text,
      audioBase64,
      audioMimeType,
      imageBase64,
      imageMimeType,
    });

    if (result.routeMode === "proxy") {
      recordDemoTurn(result.serverDemoRemaining);
    }

    // For voice messages, show Gemini's accurate Singlish/Sinhala/English transcription
    if (audioBase64) {
      appendChatMessage({
        sender: "user",
        text: result.userTranscript,
        withVision: Boolean(imageBase64),
      });
    }

    // Update rolling conversation memory
    state.history.push({ role: "user", text: result.userTranscript });
    state.history.push({ role: "model", text: result.replySpoken });
    if (state.history.length > 24) {
      state.history = state.history.slice(-24);
    }

    appendChatMessage({
      sender: "maya",
      text: result.replySpoken,
      grammarTip: result.grammarTip,
    });

    if (result.grammarTip) {
      showGrammarCard(result.grammarTip);
    } else if (state.mode === "friend" || state.mode === "singlish") {
      hideGrammarCard();
    }

    await speakText(result.replySpoken, result.mood);
  } catch (err) {
    console.error("[Maya] Conversation error:", err);
    if (state.live.active) {
      setUIState("live-idle", "Live: Listening…");
      scheduleLiveResume();
    } else {
      setUIState("idle");
    }
    showToast(err.message || "Something went wrong. Please try again.", "error");
  }
}

/**
 * Speak text using Gemini Neural TTS (with automatic fallback to Browser speechSynthesis)
 * and synchronize Maya's 3D avatar lips and facial mood in real time.
 */
async function speakText(text, mood = "smile") {
  if (!text) {
    finishSpeakingState();
    return;
  }

  interruptSpeaking(false);
  const speechId = ++state.activeSpeechId;

  if (state.live.active) {
    state.live.echoCooldown = true;
  }

  if (avatar) {
    await avatar.ensureAudioContext();
    avatar.setMood(mood);
  }

  showSubtitle(text);

  const useGeminiVoice =
    state.settings.voiceEngine === "gemini" && hasApiAccess();

  if (useGeminiVoice) {
    setUIState(
      "thinking",
      state.live.active ? "Live: Maya is replying…" : "Generating voice…"
    );
    try {
      const { audioBuffer } = await synthesizeGeminiTTS({
        text,
        apiKey: state.settings.apiKey,
        proxyUrl: state.settings.proxyUrl,
        voiceName: state.settings.geminiVoice || "Kore",
        audioCtx: avatar.audioCtx,
      });

      if (speechId !== state.activeSpeechId) return;

      setUIState("speaking");
      await avatar.playAudioBuffer(audioBuffer);

      if (speechId === state.activeSpeechId) {
        finishSpeakingState();
        scheduleSubtitleHide(speechId);
      }
      return;
    } catch (err) {
      if (speechId !== state.activeSpeechId) return;
      console.warn(
        "[Maya TTS] Falling back to browser speechSynthesis:",
        err?.message || err
      );
      if (err?.quotaHit) {
        showToast("Gemini voice quota reached — using Browser Voice fallback.", "info");
      }
    }
  }

  // Fallback: Unlimited Browser speechSynthesis + procedural syllable 3D lip-sync
  if (speechId !== state.activeSpeechId) return;
  setUIState("speaking");
  if (avatar) {
    avatar.startBrowserSpeechLipSync(text);
  }

  await speakWithBrowserTTS(text, {
    rate: state.settings.speechRate || 1.0,
    onBoundary: () => {
      if (avatar && speechId === state.activeSpeechId) {
        avatar.pulseBrowserSpeechBoundary();
      }
    },
    onEnd: () => {
      if (speechId === state.activeSpeechId) {
        if (avatar) avatar.stopSpeaking();
        finishSpeakingState();
        scheduleSubtitleHide(speechId);
      }
    },
  });
}

function finishSpeakingState() {
  if (state.live.active) {
    setUIState(state.live.muted ? "live-muted" : "live-idle");
    scheduleLiveResume();
  } else {
    setUIState("idle");
  }
}

function scheduleSubtitleHide(speechId) {
  setTimeout(() => {
    if (
      speechId === state.activeSpeechId &&
      (state.uiState === "idle" || state.uiState === "live-idle")
    ) {
      hideSubtitle();
    }
  }, 4500);
}

function interruptSpeaking(resumeLiveIfActive = true) {
  state.activeSpeechId++;
  cancelBrowserTTS();
  if (avatar) {
    avatar.stopSpeaking();
  }
  if (state.uiState === "speaking") {
    if (resumeLiveIfActive && state.live.active) {
      setUIState(state.live.muted ? "live-muted" : "live-idle");
      scheduleLiveResume();
    } else if (!state.live.active) {
      setUIState("idle");
    }
  }
}

/* ==========================================================================
   Voice Demo (Works with or without API key)
   ========================================================================== */

async function playDemoGreeting() {
  closeSettingsModal();
  const demoLine =
    "Hi! I'm Maya, your 3D AI companion. You can speak to me naturally in English, Sinhala, or Singlish anytime, and I will help you practice!";
  showGrammarCard({
    original: "I want practice English with you.",
    betterEnglish: "I want to practice English with you.",
    sinhalaNote:
      "'want' වලට පස්සේ ක්‍රියාපදයක් යොදනකොට 'to' එකතු කරන්න ඕනේ (want to practice).",
  });
  await speakText(demoLine, "happy");
}

/* ==========================================================================
   Modal & Event Bindings
   ========================================================================== */

function openSettingsModal() {
  syncSettingsUI();
  el.settingsModal.classList.remove("hidden");
}

function closeSettingsModal() {
  el.settingsModal.classList.add("hidden");
}

function toggleChatDrawer(forceState = null) {
  state.drawerOpen = forceState !== null ? forceState : !state.drawerOpen;
  el.chatDrawer.classList.toggle("open", state.drawerOpen);
  el.chatDrawer.setAttribute("aria-hidden", String(!state.drawerOpen));
  el.btnChatToggle.classList.toggle("active", state.drawerOpen);
  if (state.drawerOpen) {
    el.chatBadge.classList.add("hidden");
  }
}

function bindQuickPromptChips() {
  el.chatMessages.querySelectorAll(".quick-prompt-chip").forEach((chip) => {
    chip.addEventListener("click", () => {
      const prompt = chip.dataset.prompt;
      if (prompt) {
        handleUserTurn({ text: prompt });
      }
    });
  });
}

function bindUIEvents() {
  // First user interaction unlocks AudioContext cleanly (iOS Safari / mobile Chrome)
  const unlockOnce = () => {
    if (avatar) avatar.ensureAudioContext();
  };
  window.addEventListener("pointerdown", unlockOnce, { once: true, passive: true });
  window.addEventListener("keydown", unlockOnce, { once: true, passive: true });

  // Draggable Webcam PiP
  initWebcamPipDrag();

  // Persona Mode Selector
  el.modeBtns.forEach((btn) => {
    btn.addEventListener("click", () => {
      const nextMode = btn.dataset.mode;
      if (!nextMode || nextMode === state.mode) return;

      state.mode = nextMode;
      el.modeBtns.forEach((b) => {
        const active = b.dataset.mode === nextMode;
        b.classList.toggle("active", active);
        b.setAttribute("aria-selected", String(active));
      });

      const isRoleplay = nextMode === "roleplay";
      el.roleplayBar.classList.toggle("hidden", !isRoleplay);
      document.body.classList.toggle("roleplay-active", isRoleplay);

      const meta = MODE_META[nextMode];
      el.drawerModeSubtitle.textContent = isRoleplay
        ? `${meta.label} — ${state.scenario}`
        : meta.label;

      if (nextMode === "friend" || nextMode === "singlish") {
        hideGrammarCard();
      }
      showToast(`Switched to ${meta.short} mode.`, "info");
    });
  });

  // Roleplay Scenario Pills
  el.scenarioPills.forEach((pill) => {
    pill.addEventListener("click", () => {
      state.scenario = pill.dataset.scenario || "Job Interview";
      el.scenarioPills.forEach((p) => p.classList.toggle("active", p === pill));
      el.drawerModeSubtitle.textContent = `Roleplay Practice — ${state.scenario}`;
      showToast(`Roleplay scenario: ${state.scenario}`, "info");
    });
  });

  // Top Header Action Buttons
  el.demoModeBadge.addEventListener("click", openSettingsModal);
  el.btnWebcamToggle.addEventListener("click", toggleWebcam);
  el.btnClosePip.addEventListener("click", () => {
    stopWebcam();
    showToast("Camera turned off.", "info");
  });

  el.btnCameraToggle.addEventListener("click", () => {
    const nextView = state.settings.cameraView === "upper" ? "head" : "upper";
    state.settings.cameraView = nextView;
    saveSettings();
    if (avatar) avatar.setCameraView(nextView);
    el.btnCameraToggle.classList.toggle("active", nextView === "head");
    showToast(
      nextView === "head" ? "Portrait close-up view" : "Upper-body video call view",
      "info"
    );
  });

  el.btnChatToggle.addEventListener("click", () => toggleChatDrawer());
  el.btnCloseDrawer.addEventListener("click", () => toggleChatDrawer(false));
  el.btnClearChat.addEventListener("click", clearConversation);
  el.btnSettings.addEventListener("click", openSettingsModal);

  // Setup Banner Buttons
  el.btnBannerSetup.addEventListener("click", openSettingsModal);
  el.btnBannerDemo.addEventListener("click", playDemoGreeting);

  // Subtitles Toggle
  el.btnSubtitlesToggle.addEventListener("click", () => {
    state.subtitlesEnabled = !state.subtitlesEnabled;
    el.btnSubtitlesToggle.classList.toggle("active", state.subtitlesEnabled);
    el.btnSubtitlesToggle.setAttribute("aria-pressed", String(state.subtitlesEnabled));
    if (!state.subtitlesEnabled) hideSubtitle();
  });

  // Grammar Card Actions
  el.btnCloseGrammar.addEventListener("click", hideGrammarCard);
  el.btnReplayTip.addEventListener("click", () => {
    if (state.lastGrammarTip?.betterEnglish) {
      speakText(state.lastGrammarTip.betterEnglish, "smile");
    }
  });

  // Text Input Submit
  el.textForm.addEventListener("submit", (e) => {
    e.preventDefault();
    const val = el.textInput.value.trim();
    if (!val || state.uiState === "thinking") return;
    el.textInput.value = "";
    handleUserTurn({ text: val });
  });

  // Hands-Free Live Call Mode Toggle
  el.btnLiveMode.addEventListener("click", toggleLiveMode);

  // Mic Button:
  // - When Live Mode is ON: taps interrupt Maya (if speaking) or toggle Mute/Unmute
  // - When Live Mode is OFF: supports BOTH "Hold to Talk" AND "Tap to Start/Stop" + "Interrupt"
  el.btnMic.addEventListener("pointerdown", (e) => {
    e.preventDefault();
    if (state.uiState === "thinking") return;

    // If Maya is speaking -> instant interrupt
    if (state.uiState === "speaking") {
      interruptSpeaking(true);
      showToast("Interrupted Maya.", "info");
      return;
    }

    // Live Mode ON -> quick mute / unmute
    if (state.live.active) {
      toggleLiveMute();
      return;
    }

    // Manual Mode: if already listening (in tap-toggle mode) -> stop and send
    if (state.uiState === "listening") {
      stopRecording();
      return;
    }

    // Start manual recording; holding > 350ms becomes Hold-to-Talk
    state.pointerActive = true;
    state.pointerDownMs = Date.now();
    state.isHoldMode = false;
    try {
      el.btnMic.setPointerCapture?.(e.pointerId);
    } catch (_) {}

    clearTimeout(state.holdTimer);
    state.holdTimer = setTimeout(() => {
      if (state.pointerActive && state.uiState === "listening") {
        state.isHoldMode = true;
        el.micHint.textContent = "Release to send";
      }
    }, 350);

    startRecording();
  });

  const handleMicRelease = () => {
    if (!state.pointerActive) return;
    state.pointerActive = false;
    clearTimeout(state.holdTimer);

    const heldDuration = Date.now() - state.pointerDownMs;
    if (heldDuration >= 350 && state.uiState === "listening") {
      stopRecording();
    }
  };

  el.btnMic.addEventListener("pointerup", handleMicRelease);
  el.btnMic.addEventListener("pointercancel", handleMicRelease);

  // Quick prompt chips
  bindQuickPromptChips();

  // Settings Modal Controls
  el.btnCloseSettings.addEventListener("click", closeSettingsModal);
  el.settingsModal.addEventListener("click", (e) => {
    if (e.target === el.settingsModal) closeSettingsModal();
  });

  const previewConnection = () => {
    updateConnectionUI({
      apiKey: el.inputApiKey.value,
      proxyUrl: el.inputProxyUrl.value,
    });
  };
  el.inputApiKey.addEventListener("input", previewConnection);
  el.inputProxyUrl.addEventListener("input", previewConnection);

  el.btnToggleKeyVis.addEventListener("click", () => {
    const isPass = el.inputApiKey.type === "password";
    el.inputApiKey.type = isPass ? "text" : "password";
    el.btnToggleKeyVis.textContent = isPass ? "Hide" : "Show";
  });

  el.rangeSpeechRate.addEventListener("input", () => {
    el.speechRateVal.textContent = `${Number(el.rangeSpeechRate.value)
      .toFixed(2)
      .replace(/\.00$/, ".0")}x`;
  });

  el.inputCustomGlb.addEventListener("change", (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.name.toLowerCase().endsWith(".glb")) {
      showToast("Please select a valid .glb 3D avatar file.", "error");
      return;
    }
    if (state.customGlbBlobUrl) {
      URL.revokeObjectURL(state.customGlbBlobUrl);
    }
    state.customGlbBlobUrl = URL.createObjectURL(file);
    state.customGlbFilename = file.name;
    el.customGlbName.textContent = file.name;
    el.selectAvatarModel.value = "custom";
    showToast(`Loaded custom avatar: ${file.name}`, "success");
  });

  el.btnTestVoice.addEventListener("click", playDemoGreeting);

  el.btnResetSettings.addEventListener("click", () => {
    state.settings.apiKey = "";
    state.settings.proxyUrl = "";
    saveSettings();
    syncSettingsUI();
    updateConnectionUI();
    showToast("Personal key & custom proxy cleared from browser storage.", "info");
  });

  el.btnSaveSettings.addEventListener("click", async () => {
    const prevAvatar = state.settings.avatarModel;
    const prevCamera = state.settings.cameraView;

    state.settings.apiKey = el.inputApiKey.value.trim();
    state.settings.chatModel = el.inputChatModel.value.trim() || DEFAULT_CHAT_MODEL;
    state.settings.proxyUrl = el.inputProxyUrl.value.trim();
    state.settings.voiceEngine = el.selectVoiceEngine.value;
    state.settings.geminiVoice = el.selectGeminiVoice.value;
    state.settings.avatarModel = el.selectAvatarModel.value;
    state.settings.cameraView = el.selectCameraView.value;
    state.settings.lipsyncMode = el.selectLipsyncMode.value;
    state.settings.speechRate = parseFloat(el.rangeSpeechRate.value) || 1.0;

    saveSettings();
    updateConnectionUI();
    closeSettingsModal();

    if (avatar) {
      avatar.setLipsyncMode(state.settings.lipsyncMode);

      if (state.settings.cameraView !== prevCamera) {
        avatar.setCameraView(state.settings.cameraView);
      }

      const desiredAvatarUrl =
        state.settings.avatarModel === "custom"
          ? state.customGlbBlobUrl || "./avatars/maya.glb"
          : state.settings.avatarModel;

      if (
        state.settings.avatarModel !== prevAvatar ||
        (state.settings.avatarModel === "custom" &&
          desiredAvatarUrl !== avatar.currentAvatarUrl)
      ) {
        el.avatarLoader.classList.remove("fade-out");
        el.loaderBarFill.style.width = "15%";
        el.loaderStatus.textContent = "Switching 3D avatar…";
        try {
          await avatar.loadAvatar(desiredAvatarUrl, (pct) => {
            el.loaderBarFill.style.width = `${Math.max(15, pct)}%`;
            el.loaderStatus.textContent = `Loading 3D avatar… ${pct}%`;
          });
          el.loaderBarFill.style.width = "100%";
          setTimeout(() => el.avatarLoader.classList.add("fade-out"), 220);
        } catch (err) {
          el.avatarLoader.classList.add("fade-out");
          showToast("Failed to load selected avatar.", "error");
        }
      }
    }

    showToast("Settings saved!", "success");
  });

  // Escape closes modals / drawer
  window.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      if (!el.settingsModal.classList.contains("hidden")) {
        closeSettingsModal();
      } else if (state.drawerOpen) {
        toggleChatDrawer(false);
      }
    }
  });

  // Clean up media streams on unload
  window.addEventListener("beforeunload", () => {
    stopLiveMode();
    stopWebcam();
  });
}

// Start Maya 3D AI
bootstrap();
