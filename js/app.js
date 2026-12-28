/**
 * MAYA // AI CORE — Main Application Controller
 * Coordinates:
 * - Procedural 3D Holographic AI Mastermind Head (Three.js, 60fps, instant boot)
 * - Ultra-Low-Latency SSE Streaming + Sentence-by-Sentence Voice Pipelining
 * - Two Voice Modes: ⚡ Turbo Live Voice (~0ms Browser TTS) & 🎙️ Studio AI Voice (Pipelined Gemini TTS)
 * - Tighter VAD Live Call Mode (750ms default, configurable 650/750/850/1200ms) + 24kbps Audio + Sci-Fi Blip
 * - Lightweight Webcam PiP Vision (<=320px JPEG q=0.6) & Hybrid API Key / Proxy Routing
 */

import { HologramHeadController } from "./hologramHead.js";
import {
  DEFAULT_CHAT_MODEL,
  DEFAULT_DAILY_DEMO_LIMIT,
  MODE_META,
  resolveApiRoute,
  streamTurnToGemini,
  synthesizeGeminiTTS,
  speakWithBrowserTTS,
  cancelBrowserTTS,
} from "./gemini.js";

const STORAGE_KEY = "maya3d_settings_v2";
const LEGACY_STORAGE_KEY = "maya3d_settings_v1";
const DEMO_USAGE_KEY = "maya3d_demo_usage_v1";

// Low-Latency Live Mode VAD Constants
const VAD_CALIBRATION_MS = 380;
const VAD_MIN_SPEECH_MS = 320;     // Filter quick clicks/noise < 320ms
const VAD_ECHO_RESUME_MS = 320;    // Fast echo-safe resume after Maya finishes speaking
const RECORDING_BITRATE_BPS = 24000;

const DEFAULT_SETTINGS = {
  apiKey: "",
  chatModel: DEFAULT_CHAT_MODEL,
  proxyUrl: "",
  voiceMode: "turbo",    // "turbo" (⚡ ~0ms Browser TTS) | "studio" (🎙️ Pipelined Gemini TTS)
  geminiVoice: "Kore",   // "Kore" | "Aoede" | "Leda" | "Zephyr"
  vadSilenceMs: 750,     // 650 (Fast) | 750 (Snappy Default) | 850 (Balanced) | 1200 (Relaxed)
  cameraView: "upper",   // "upper" | "head"
  speechRate: 1.04,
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

  btnVoiceToggle: document.getElementById("btn-voice-toggle"),
  voiceToggleIcon: document.getElementById("voice-toggle-icon"),
  voiceToggleLabel: document.getElementById("voice-toggle-label"),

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
  selectVoiceMode: document.getElementById("select-voice-mode"),
  selectVadSilence: document.getElementById("select-vad-silence"),
  selectGeminiVoice: document.getElementById("select-gemini-voice"),
  selectCameraView: document.getElementById("select-camera-view"),
  rangeSpeechRate: document.getElementById("range-speech-rate"),
  speechRateVal: document.getElementById("speech-rate-val"),
  btnTestVoice: document.getElementById("btn-test-voice"),
  btnResetSettings: document.getElementById("btn-reset-settings"),
  btnSaveSettings: document.getElementById("btn-save-settings"),

  toastContainer: document.getElementById("toast-container"),
};

// Reusable offscreen canvas for lightweight webcam JPEG capture (max 320px width)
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
  activeTurnId: 0,
  activeAbortController: null,
  activePipeline: null,

  // Manual MediaRecorder voice capture state (+ live mic meter for hologram reactivity)
  mediaRecorder: null,
  mediaStream: null,
  manualMicSource: null,
  manualMicAnalyser: null,
  manualMicData: null,
  manualMicRaf: null,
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
    startThreshold: 0.03,
    silenceThreshold: 0.019,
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

let hologram = null;

/* ==========================================================================
   Sentence-by-Sentence Ordered Voice Pipeline (Turbo Live & Studio AI)
   ========================================================================== */

class SpeechPipeline {
  constructor({ turnId, voiceMode, abortSignal }) {
    this.turnId = turnId;
    this.voiceMode = voiceMode; // "turbo" | "studio"
    this.abortSignal = abortSignal;
    this.queue = [];
    this.streamDone = false;
    this.running = false;
    this.cancelled = false;
    this.quotaFallbackActive = false;
    this.hasSpokenAnything = false;
    this._resolveDone = null;
    this._donePromise = new Promise((resolve) => {
      this._resolveDone = resolve;
    });
  }

  enqueue(sentence) {
    const clean = (sentence || "").trim();
    if (!clean || this.cancelled) return;

    const useStudio =
      this.voiceMode === "studio" && !this.quotaFallbackActive && hasApiAccess();

    const item = {
      text: clean,
      useStudio,
      audioPromise: null,
    };

    // In Studio AI Voice mode, kick off Gemini TTS IMMEDIATELY in parallel
    // so Sentence 2 downloads while Sentence 1 is playing!
    if (useStudio) {
      item.audioPromise = synthesizeGeminiTTS({
        text: clean,
        apiKey: state.settings.apiKey,
        proxyUrl: state.settings.proxyUrl,
        voiceName: state.settings.geminiVoice || "Kore",
        audioCtx: hologram?.audioCtx,
        signal: this.abortSignal,
      }).catch((err) => {
        if (err?.quotaHit && !this.quotaFallbackActive) {
          this.quotaFallbackActive = true;
          showToast("Studio Voice quota reached — switching to Turbo Voice.", "info");
        }
        return { fallbackError: err };
      });
    }

    this.queue.push(item);
    this._pump();
  }

  markStreamComplete() {
    this.streamDone = true;
    if (!this.running && this.queue.length === 0) {
      this._finish();
    }
  }

  cancel() {
    this.cancelled = true;
    this.queue = [];
    this._finish();
  }

  waitUntilComplete() {
    return this._donePromise;
  }

  async _pump() {
    if (this.running || this.cancelled) return;
    this.running = true;

    try {
      while (this.queue.length > 0 && !this.cancelled) {
        if (this.turnId !== state.activeTurnId) {
          this.cancelled = true;
          break;
        }

        const item = this.queue.shift();
        await this._playItem(item);
      }
    } finally {
      this.running = false;
      if (this.cancelled || (this.streamDone && this.queue.length === 0)) {
        this._finish();
      }
    }
  }

  async _playItem(item) {
    if (this.cancelled || this.turnId !== state.activeTurnId) return;

    if (item.useStudio && item.audioPromise) {
      const result = await item.audioPromise;
      if (this.cancelled || this.turnId !== state.activeTurnId) return;

      if (result && result.audioBuffer) {
        this.hasSpokenAnything = true;
        setUIState("speaking", state.live.active ? "Live: Maya speaking…" : "Speaking…");
        await hologram.playAudioBuffer(result.audioBuffer);
        return;
      }
    }

    // Turbo Live Voice (~0ms delay) OR automatic fallback if Studio TTS failed
    if (this.cancelled || this.turnId !== state.activeTurnId) return;
    this.hasSpokenAnything = true;
    setUIState("speaking", state.live.active ? "Live: Maya speaking…" : "Speaking…");
    if (hologram) {
      hologram.startBrowserSpeechLipSync(item.text);
    }

    await speakWithBrowserTTS(item.text, {
      rate: state.settings.speechRate || 1.04,
      interruptPrevious: false,
      onBoundary: () => {
        if (hologram && !this.cancelled && this.turnId === state.activeTurnId) {
          hologram.pulseBrowserSpeechBoundary();
        }
      },
      onEnd: () => {
        if (hologram && this.queue.length === 0) {
          hologram.stopAudioOnly();
        }
      },
    });
  }

  _finish() {
    if (this._resolveDone) {
      const r = this._resolveDone;
      this._resolveDone = null;
      r();
    }
  }
}

/* ==========================================================================
   Initialization (< 0.5s Instant Boot)
   ========================================================================== */

async function bootstrap() {
  bindUIEvents();
  syncSettingsUI();
  updateVoiceToggleUI();
  updateConnectionUI();
  preloadBrowserVoices();

  hologram = new HologramHeadController(el.avatarCanvas, {
    onAmplitude: (amp) => {
      if (state.uiState === "speaking") {
        const scale = 0.96 + amp * 0.24;
        el.presenceAura.style.transform = `translate(-50%, -50%) scale(${scale.toFixed(3)})`;
      }
    },
  });

  try {
    el.loaderStatus.textContent = "Initializing MAYA // AI CORE…";
    await hologram.init({
      cameraView: state.settings.cameraView,
      onProgress: (pct) => {
        el.loaderBarFill.style.width = `${Math.max(25, pct)}%`;
      },
    });
    el.loaderBarFill.style.width = "100%";
    el.loaderStatus.textContent = "AI Core Online";
    requestAnimationFrame(() => {
      el.avatarLoader.classList.add("fade-out");
    });
  } catch (err) {
    console.error("[MAYA] Failed to initialize 3D Hologram Core:", err);
    el.loaderStatus.textContent = "WebGL failed to initialize. Please refresh.";
    showToast("WebGL initialization failed.", "error");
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
    const rawV2 = localStorage.getItem(STORAGE_KEY);
    if (rawV2) {
      const parsed = JSON.parse(rawV2);
      const merged = { ...DEFAULT_SETTINGS, ...parsed };
      if (!merged.chatModel || merged.chatModel.trim() === "gemini-2.5-flash") {
        merged.chatModel = DEFAULT_CHAT_MODEL;
      }
      return merged;
    }

    // Seamless migration from v1 settings (preserves user's API key & proxy URL!)
    const rawV1 = localStorage.getItem(LEGACY_STORAGE_KEY);
    if (rawV1) {
      const v1 = JSON.parse(rawV1);
      return {
        ...DEFAULT_SETTINGS,
        apiKey: v1.apiKey || "",
        proxyUrl: v1.proxyUrl || "",
        chatModel:
          v1.chatModel && v1.chatModel !== "gemini-2.5-flash"
            ? v1.chatModel
            : DEFAULT_CHAT_MODEL,
        geminiVoice: v1.geminiVoice || "Kore",
        cameraView: v1.cameraView || "upper",
        speechRate: v1.speechRate || 1.04,
      };
    }

    return { ...DEFAULT_SETTINGS };
  } catch (_) {
    return { ...DEFAULT_SETTINGS };
  }
}

function saveSettings() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state.settings));
  } catch (err) {
    console.warn("[MAYA] localStorage save failed:", err);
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

function updateVoiceToggleUI() {
  const isTurbo = state.settings.voiceMode !== "studio";
  if (el.btnVoiceToggle) {
    el.btnVoiceToggle.dataset.voice = isTurbo ? "turbo" : "studio";
    el.btnVoiceToggle.title = isTurbo
      ? "Voice: ⚡ Turbo Live Voice (~0ms delay) — Click to switch to Studio AI Voice"
      : "Voice: 🎙️ Studio AI Voice (Pipelined Gemini TTS) — Click to switch to Turbo Live Voice";
  }
  if (el.voiceToggleIcon) {
    el.voiceToggleIcon.textContent = isTurbo ? "⚡" : "🎙️";
  }
  if (el.voiceToggleLabel) {
    el.voiceToggleLabel.textContent = isTurbo ? "Turbo" : "Studio";
  }
}

function updateConnectionUI(previewSettings = null) {
  const route = getActiveRoute(previewSettings);
  const remaining = getRemainingDemoTurns();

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

  el.connectionStatusCard.dataset.mode = route.mode;
  if (route.mode === "personal") {
    el.connTitle.textContent = "Personal Gemini API Key (Unlimited)";
    el.connDesc.textContent =
      "Streaming directly from Google Gemini with your personal key stored in this browser.";
  } else if (route.mode === "proxy") {
    el.connTitle.textContent = `Free Demo Mode (${remaining} turns left today)`;
    el.connDesc.textContent =
      "Routing through the proxy server — no API key needed. Add your own free key anytime for unlimited use.";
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
  el.selectVoiceMode.value = state.settings.voiceMode || "turbo";
  el.selectVadSilence.value = String(state.settings.vadSilenceMs || 750);
  el.selectGeminiVoice.value = state.settings.geminiVoice || "Kore";
  el.selectCameraView.value = state.settings.cameraView || "upper";
  el.rangeSpeechRate.value = String(state.settings.speechRate || 1.04);
  el.speechRateVal.textContent = `${Number(state.settings.speechRate || 1.04)
    .toFixed(2)
    .replace(/\.00$/, ".0")}x`;
  updateVoiceToggleUI();
  updateConnectionUI();
}

/* ==========================================================================
   UI State & Hologram Visual State Sync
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
        thinking: "Live: Scanning…",
        speaking: "Live: Maya speaking…",
      }
    : {
        idle: "Core Ready",
        listening: "Listening…",
        thinking: "Processing…",
        speaking: "Speaking…",
      };

  el.statusText.textContent = customLabel || defaultLabels[nextState] || "Ready";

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
      el.micHint.textContent = "Streaming…";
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
      el.micHint.textContent = "Streaming…";
    } else {
      el.micHint.textContent = "Tap or Hold";
    }
  }

  if (hologram && hologram.isLoaded) {
    const holoState =
      nextState === "live-idle"
        ? "listening"
        : nextState === "live-muted"
          ? "idle"
          : nextState;
    hologram.setPresenceState(holoState);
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
  }, 3600);
}

/* ==========================================================================
   Chat Drawer Rendering (Supports Live Streaming Updates)
   ========================================================================== */

function appendChatMessage({ sender, text, grammarTip = null, withVision = false }) {
  const emptyState = el.chatMessages.querySelector(".chat-empty-state");
  if (emptyState) emptyState.remove();

  const bubble = document.createElement("div");
  bubble.className = `msg-bubble ${sender} sinhala-text`;

  const meta = document.createElement("div");
  meta.className = "msg-meta";
  const who = document.createElement("span");
  who.textContent = sender === "user" ? (withVision ? "You 📷" : "You") : "MAYA";
  meta.appendChild(who);

  let replayBtn = null;
  if (sender === "maya") {
    replayBtn = document.createElement("button");
    replayBtn.type = "button";
    replayBtn.className = "msg-replay-btn";
    replayBtn.textContent = "🔊 Replay";
    replayBtn.addEventListener("click", () => {
      const currentText = body.textContent.trim();
      if (currentText) speakSingleText(currentText);
    });
    meta.appendChild(replayBtn);
  }

  const body = document.createElement("div");
  body.className = "msg-body";
  body.textContent = text;

  bubble.appendChild(meta);
  bubble.appendChild(body);

  if (grammarTip && grammarTip.betterEnglish) {
    attachTipToBubble(bubble, grammarTip);
  }

  el.chatMessages.appendChild(bubble);
  el.chatMessages.scrollTop = el.chatMessages.scrollHeight;

  if (!state.drawerOpen && sender === "maya") {
    el.chatBadge.classList.remove("hidden");
  }

  return { bubble, body };
}

function attachTipToBubble(bubble, grammarTip) {
  if (!bubble || !grammarTip?.betterEnglish) return;
  if (bubble.querySelector(".msg-inline-tip")) return;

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
  el.chatMessages.scrollTop = el.chatMessages.scrollHeight;
}

function clearConversation() {
  state.history = [];
  hideGrammarCard();
  hideSubtitle();
  el.chatMessages.innerHTML = `
    <div class="chat-empty-state">
      <p class="chat-empty-title">Speak naturally in English, සිංහල, or Singlish</p>
      <p class="chat-empty-hint">Zero language switching — use Live Call, hold/tap the mic, or type below.</p>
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
   User Webcam + Draggable PiP + Ultra-Light JPEG Capture (<= 320px, q=0.6)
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
        width: { ideal: 480 },
        height: { ideal: 360 },
      },
      audio: false,
    });

    state.webcam.stream = stream;
    state.webcam.active = true;

    el.webcamPip.classList.remove("hidden");
    el.btnWebcamToggle.classList.add("active");
    el.btnWebcamToggle.setAttribute("aria-pressed", "true");
    el.iconCamOn.classList.remove("hidden");
    el.iconCamOff.classList.add("hidden");

    el.webcamVideo.srcObject = stream;
    el.webcamVideo.play().catch(() => {});

    showToast("Camera ON — Maya sees your expressions (fast 320px vision).", "success");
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
 * Downscale webcam snapshot to max 320px width (JPEG quality 0.6) for near-zero upload latency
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
  const maxWidth = 320;
  const scale = vw > maxWidth ? maxWidth / vw : 1;
  const targetW = Math.max(1, Math.round(vw * scale));
  const targetH = Math.max(1, Math.round(vh * scale));

  captureCanvas.width = targetW;
  captureCanvas.height = targetH;
  captureCtx.drawImage(el.webcamVideo, 0, 0, targetW, targetH);

  try {
    const dataUrl = captureCanvas.toDataURL("image/jpeg", 0.6);
    const commaIdx = dataUrl.indexOf(",");
    if (commaIdx < 0) return null;
    return {
      imageBase64: dataUrl.slice(commaIdx + 1),
      imageMimeType: "image/jpeg",
    };
  } catch (err) {
    console.warn("[MAYA Vision] Frame capture failed:", err);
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
   Hands-Free Live Call Mode (Tighter 750ms VAD + 24kbps Audio + Sci-Fi Blip)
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
  if (hologram) await hologram.ensureAudioContext();

  if (!hasApiAccess()) {
    openSettingsModal();
    showToast("Add your free Gemini API key or proxy to start Live Call Mode.", "info");
    return;
  }

  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    showToast("Microphone access is not supported in this browser.", "error");
    return;
  }

  stopRecording();
  interruptSpeaking(false);

  try {
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true,
      },
    });

    const audioCtx =
      hologram?.audioCtx || new (window.AudioContext || window.webkitAudioContext)();
    if (audioCtx.state === "suspended") {
      await Promise.race([
        audioCtx.resume().catch(() => {}),
        new Promise((resolve) => setTimeout(resolve, 250)),
      ]);
    }

    const sourceNode = audioCtx.createMediaStreamSource(stream);
    const analyser = audioCtx.createAnalyser();
    analyser.fftSize = 1024;
    analyser.smoothingTimeConstant = 0.22;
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
    live.startThreshold = 0.03;
    live.silenceThreshold = 0.019;
    live.isCapturingSpeech = false;
    live.discardCurrentCapture = false;
    live.speechActiveMs = 0;
    live.silenceStartMs = 0;
    live.echoCooldown = false;
    live.lastFrameMs = performance.now();

    el.btnLiveMode.classList.add("active");
    el.btnLiveMode.setAttribute("aria-pressed", "true");
    el.liveBtnLabel.textContent = "Stop Live";

    const cutoffMs = Number(state.settings.vadSilenceMs) || 750;
    const modeTag = state.settings.voiceMode === "studio" ? "Studio Voice" : "⚡ Turbo Voice";
    setUIState("live-idle", "Live: Listening…");
    showToast(`Live Call ON (${modeTag} • ${cutoffMs}ms cutoff) — speak naturally!`, "success");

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

  if (hologram) hologram.setMicLevel(0);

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
    if (hologram) hologram.setMicLevel(0);
    setUIState("live-muted", "Live: Muted");
    showToast("Live mic muted.", "info");
  } else {
    live.calibratingUntil = performance.now() + 240;
    live.calibSamples = [];
    setUIState("live-idle", "Live: Listening…");
    showToast("Live mic unmuted.", "info");
  }
}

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

function createLightweightRecorder(stream) {
  const mimeType = pickBestRecorderMimeType();
  const options = { audioBitsPerSecond: RECORDING_BITRATE_BPS };
  if (mimeType) options.mimeType = mimeType;

  try {
    return new MediaRecorder(stream, options);
  } catch (_) {
    // Fallback if a browser rejects audioBitsPerSecond option
    return mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);
  }
}

function startLiveUtteranceCapture() {
  const live = state.live;
  if (!live.stream || live.isCapturingSpeech) return;

  try {
    const recorder = createLightweightRecorder(live.stream);
    live.recorder = recorder;
    live.chunks = [];
    live.mimeType = recorder.mimeType || pickBestRecorderMimeType() || "audio/webm";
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

      if (shouldDiscard) return;

      const blob = new Blob(chunks, { type: mime });

      if (speechMs < VAD_MIN_SPEECH_MS || blob.size < 350) {
        if (live.active && !live.muted) {
          setUIState("live-idle", "Live: Listening…");
        }
        return;
      }

      // Instant audio + visual feedback: crisp sci-fi acknowledge blip + Thinking scan beam
      if (hologram) hologram.playAcknowledgeBlip();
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

    recorder.start(80);
    setUIState("listening", "Live: Hearing you…");
  } catch (err) {
    console.error("[MAYA VAD] Failed to start MediaRecorder:", err);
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
    if (hologram) hologram.setMicLevel(rms);

    const silenceStopMs = Number(state.settings.vadSilenceMs) || 750;

    if (now < live.calibratingUntil) {
      live.calibSamples.push(rms);
    } else if (live.calibSamples.length > 0) {
      const sorted = [...live.calibSamples].sort((a, b) => a - b);
      const median = sorted[Math.floor(sorted.length * 0.6)] || 0.012;
      live.noiseFloor = Math.min(0.055, Math.max(0.007, median));
      live.startThreshold = Math.max(0.022, live.noiseFloor * 2.35);
      live.silenceThreshold = Math.max(0.015, live.noiseFloor * 1.6);
      live.calibSamples = [];
    } else if (!live.isCapturingSpeech) {
      if (rms < live.startThreshold) {
        live.noiseFloor = live.noiseFloor * 0.985 + rms * 0.015;
        live.noiseFloor = Math.min(0.055, Math.max(0.007, live.noiseFloor));
        live.startThreshold = Math.max(0.022, live.noiseFloor * 2.35);
        live.silenceThreshold = Math.max(0.015, live.noiseFloor * 1.6);
      } else {
        startLiveUtteranceCapture();
        live.speechActiveMs = dt;
        live.silenceStartMs = 0;
      }
    } else {
      if (rms >= live.silenceThreshold) {
        live.speechActiveMs += dt;
        live.silenceStartMs = 0;
      } else {
        if (live.silenceStartMs === 0) {
          live.silenceStartMs = now;
        } else if (now - live.silenceStartMs >= silenceStopMs) {
          stopLiveUtteranceCapture(false);
        }
      }
    }
  }

  live.rafId = requestAnimationFrame(vadLoop);
}

/* ==========================================================================
   Manual Voice Recording (Low-Bitrate 24kbps + Live Hologram Mic Metering)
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

  if (hologram) await hologram.ensureAudioContext();

  if (state.uiState === "speaking") {
    interruptSpeaking(false);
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

    const recorder = createLightweightRecorder(stream);

    state.mediaStream = stream;
    state.mediaRecorder = recorder;
    state.audioChunks = [];
    state.recordingMimeType = recorder.mimeType || pickBestRecorderMimeType() || "audio/webm";
    state.recordingStartMs = Date.now();

    // Feed live mic volume to the 3D hologram while recording manually too
    startManualMicMeter(stream);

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

      if (durationMs < 320 || blob.size < 350) {
        setUIState("idle");
        showToast("Hold a bit longer or tap once to speak.", "info");
        return;
      }

      if (hologram) hologram.playAcknowledgeBlip();

      const webcamFrame = captureWebcamFrame();
      const base64 = await blobToBase64(blob);
      await handleUserTurn({
        audioBase64: base64,
        audioMimeType: state.recordingMimeType,
        imageBase64: webcamFrame?.imageBase64 || null,
        imageMimeType: webcamFrame?.imageMimeType || "image/jpeg",
      });
    };

    recorder.start(80);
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

function startManualMicMeter(stream) {
  stopManualMicMeter();
  if (!hologram?.audioCtx) return;
  try {
    const src = hologram.audioCtx.createMediaStreamSource(stream);
    const analyser = hologram.audioCtx.createAnalyser();
    analyser.fftSize = 512;
    src.connect(analyser);
    state.manualMicSource = src;
    state.manualMicAnalyser = analyser;
    state.manualMicData = new Float32Array(analyser.fftSize);

    const tick = () => {
      if (!state.manualMicAnalyser) return;
      state.manualMicAnalyser.getFloatTimeDomainData(state.manualMicData);
      let sumSq = 0;
      for (let i = 0; i < state.manualMicData.length; i++) {
        const s = state.manualMicData[i];
        sumSq += s * s;
      }
      const rms = Math.sqrt(sumSq / state.manualMicData.length);
      if (hologram) hologram.setMicLevel(rms);
      state.manualMicRaf = requestAnimationFrame(tick);
    };
    state.manualMicRaf = requestAnimationFrame(tick);
  } catch (_) {}
}

function stopManualMicMeter() {
  if (state.manualMicRaf) {
    cancelAnimationFrame(state.manualMicRaf);
    state.manualMicRaf = null;
  }
  if (state.manualMicSource) {
    try {
      state.manualMicSource.disconnect();
    } catch (_) {}
    state.manualMicSource = null;
  }
  state.manualMicAnalyser = null;
  state.manualMicData = null;
  if (hologram) hologram.setMicLevel(0);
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
  stopManualMicMeter();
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
   Ultra-Low-Latency Streaming AI Turn Pipeline
   ========================================================================== */

async function handleUserTurn({
  text = null,
  audioBase64 = null,
  audioMimeType = "audio/webm",
  imageBase64 = null,
  imageMimeType = "image/jpeg",
}) {
  if (hologram) await hologram.ensureAudioContext();

  if (!hasApiAccess()) {
    setUIState(state.live.active ? "live-idle" : "idle");
    openSettingsModal();
    showToast(
      "Add your free Gemini API key or proxy in Settings to talk with Maya.",
      "info"
    );
    return;
  }

  if (!imageBase64 && state.webcam.active) {
    const frame = captureWebcamFrame();
    if (frame) {
      imageBase64 = frame.imageBase64;
      imageMimeType = frame.imageMimeType;
    }
  }

  // Cancel any prior speech/stream cleanly
  interruptSpeaking(false);
  const turnId = ++state.activeTurnId;
  const abortController = new AbortController();
  state.activeAbortController = abortController;

  if (state.live.active) {
    state.live.echoCooldown = true;
  }

  setUIState("thinking", state.live.active ? "Live: Scanning…" : "Streaming reply…");

  let userBubbleShown = false;
  if (text) {
    appendChatMessage({
      sender: "user",
      text,
      withVision: Boolean(imageBase64),
    });
    userBubbleShown = true;
  }

  // Prepare ordered sentence-by-sentence voice pipeline
  const pipeline = new SpeechPipeline({
    turnId,
    voiceMode: state.settings.voiceMode || "turbo",
    abortSignal: abortController.signal,
  });
  state.activePipeline = pipeline;

  // Prepare streaming chat bubble for Maya (created lazily on first spoken words)
  let mayaChatRef = null;
  let capturedTip = null;

  try {
    const result = await streamTurnToGemini({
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
      isLiveMode: state.live.active,
      signal: abortController.signal,
      onUserTranscript: (transcript) => {
        if (turnId !== state.activeTurnId) return;
        if (!userBubbleShown && transcript) {
          userBubbleShown = true;
          appendChatMessage({
            sender: "user",
            text: transcript,
            withVision: Boolean(imageBase64),
          });
        }
      },
      onPartialReply: (partialText) => {
        if (turnId !== state.activeTurnId) return;
        showSubtitle(partialText);
        if (!mayaChatRef) {
          mayaChatRef = appendChatMessage({ sender: "maya", text: partialText });
        } else {
          mayaChatRef.body.textContent = partialText;
          el.chatMessages.scrollTop = el.chatMessages.scrollHeight;
        }
      },
      onSentence: (sentence) => {
        if (turnId !== state.activeTurnId) return;
        // Start speaking Sentence 1 immediately while Sentence 2 is still streaming!
        pipeline.enqueue(sentence);
      },
      onGrammarTip: (tip) => {
        if (turnId !== state.activeTurnId) return;
        capturedTip = tip;
        showGrammarCard(tip);
        if (mayaChatRef) {
          attachTipToBubble(mayaChatRef.bubble, tip);
        }
      },
    });

    if (turnId !== state.activeTurnId) return;

    if (result.routeMode === "proxy") {
      recordDemoTurn(result.serverDemoRemaining);
    }

    // Ensure user transcript appeared if audio turn lacked [USER]: prefix
    if (!userBubbleShown && audioBase64) {
      appendChatMessage({
        sender: "user",
        text: result.userTranscript,
        withVision: Boolean(imageBase64),
      });
    }

    // Ensure Maya's full text is finalized in chat & subtitle
    if (result.replySpoken) {
      showSubtitle(result.replySpoken);
      if (!mayaChatRef) {
        mayaChatRef = appendChatMessage({
          sender: "maya",
          text: result.replySpoken,
          grammarTip: capturedTip || result.grammarTip,
        });
      } else {
        mayaChatRef.body.textContent = result.replySpoken;
        if (capturedTip || result.grammarTip) {
          attachTipToBubble(mayaChatRef.bubble, capturedTip || result.grammarTip);
        }
      }
    }

    if (!capturedTip && !result.grammarTip && (state.mode === "friend" || state.mode === "singlish")) {
      hideGrammarCard();
    }

    // Update lightweight conversation memory (keep max 12 locally, send last 6)
    state.history.push({ role: "user", text: result.userTranscript });
    state.history.push({ role: "model", text: result.replySpoken });
    if (state.history.length > 12) {
      state.history = state.history.slice(-12);
    }

    // Wait for pipelined voice queue to finish speaking its last sentence
    pipeline.markStreamComplete();
    await pipeline.waitUntilComplete();

    if (turnId === state.activeTurnId) {
      finishSpeakingState();
      scheduleSubtitleHide(turnId);
    }
  } catch (err) {
    if (err?.name === "AbortError" || turnId !== state.activeTurnId) {
      return;
    }
    console.error("[MAYA] Conversation error:", err);
    pipeline.cancel();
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
 * Speak a single line (used for Replay buttons, Grammar Tip replay, and Voice Demo)
 */
async function speakSingleText(text) {
  if (!text) return;
  if (hologram) await hologram.ensureAudioContext();

  interruptSpeaking(false);
  const turnId = ++state.activeTurnId;
  const abortController = new AbortController();
  state.activeAbortController = abortController;

  if (state.live.active) {
    state.live.echoCooldown = true;
  }

  showSubtitle(text);

  const pipeline = new SpeechPipeline({
    turnId,
    voiceMode: state.settings.voiceMode || "turbo",
    abortSignal: abortController.signal,
  });
  state.activePipeline = pipeline;

  // Split into sentences so even demo / replay showcases pipelining
  const sentences = text
    .split(/(?<=[.!?।])\s+/)
    .map((s) => s.trim())
    .filter(Boolean);

  for (const s of sentences.length ? sentences : [text]) {
    pipeline.enqueue(s);
  }
  pipeline.markStreamComplete();

  await pipeline.waitUntilComplete();
  if (turnId === state.activeTurnId) {
    finishSpeakingState();
    scheduleSubtitleHide(turnId);
  }
}

function finishSpeakingState() {
  if (hologram) hologram.stopSpeaking();
  if (state.live.active) {
    setUIState(state.live.muted ? "live-muted" : "live-idle");
    scheduleLiveResume();
  } else {
    setUIState("idle");
  }
}

function scheduleSubtitleHide(turnId) {
  setTimeout(() => {
    if (
      turnId === state.activeTurnId &&
      (state.uiState === "idle" || state.uiState === "live-idle")
    ) {
      hideSubtitle();
    }
  }, 4500);
}

function interruptSpeaking(resumeLiveIfActive = true) {
  state.activeTurnId++;
  if (state.activeAbortController) {
    try {
      state.activeAbortController.abort();
    } catch (_) {}
    state.activeAbortController = null;
  }
  if (state.activePipeline) {
    state.activePipeline.cancel();
    state.activePipeline = null;
  }
  cancelBrowserTTS();
  if (hologram) {
    hologram.stopSpeaking();
  }
  if (state.uiState === "speaking" || state.uiState === "thinking") {
    if (resumeLiveIfActive && state.live.active) {
      setUIState(state.live.muted ? "live-muted" : "live-idle");
      scheduleLiveResume();
    } else if (!state.live.active) {
      setUIState("idle");
    }
  }
}

/* ==========================================================================
   Voice Demo (Works immediately with zero API key)
   ========================================================================== */

async function playDemoGreeting() {
  closeSettingsModal();
  if (hologram) {
    await hologram.ensureAudioContext();
    hologram.playAcknowledgeBlip();
  }
  const demoLine =
    "Systems online! I am Maya, your holographic AI mastermind. Speak to me anytime in English, Sinhala, or Singlish for instant live conversation.";
  showGrammarCard({
    original: "I want practice English with you.",
    betterEnglish: "I want to practice English with you.",
    sinhalaNote:
      "'want' වලට පස්සේ ක්‍රියාපදයක් යොදනකොට 'to' එකතු කරන්න ඕනේ (want to practice).",
  });
  await speakSingleText(demoLine);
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
  const unlockOnce = () => {
    if (hologram) hologram.ensureAudioContext();
  };
  window.addEventListener("pointerdown", unlockOnce, { once: true, passive: true });
  window.addEventListener("keydown", unlockOnce, { once: true, passive: true });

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

  // Quick Voice Mode Toggle (⚡ Turbo Live Voice <-> 🎙️ Studio AI Voice)
  if (el.btnVoiceToggle) {
    el.btnVoiceToggle.addEventListener("click", () => {
      const nextMode = state.settings.voiceMode === "studio" ? "turbo" : "studio";
      state.settings.voiceMode = nextMode;
      saveSettings();
      updateVoiceToggleUI();
      showToast(
        nextMode === "turbo"
          ? "⚡ Turbo Live Voice ON (~0ms instant speech)"
          : "🎙️ Studio AI Voice ON (Pipelined Gemini TTS)",
        "success"
      );
    });
  }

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
    if (hologram) hologram.setCameraView(nextView);
    el.btnCameraToggle.classList.toggle("active", nextView === "head");
    showToast(
      nextView === "head" ? "Oracle Close-Up framing" : "Full Hologram Bust framing",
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
      speakSingleText(state.lastGrammarTip.betterEnglish);
    }
  });

  // Text Input Submit
  el.textForm.addEventListener("submit", (e) => {
    e.preventDefault();
    const val = el.textInput.value.trim();
    if (!val) return;
    el.textInput.value = "";
    handleUserTurn({ text: val });
  });

  // Hands-Free Live Call Mode Toggle
  el.btnLiveMode.addEventListener("click", toggleLiveMode);

  // Mic Button (Interrupt / Live Mute / Tap-or-Hold Manual Capture)
  el.btnMic.addEventListener("pointerdown", (e) => {
    e.preventDefault();

    if (state.uiState === "speaking" || state.uiState === "thinking") {
      interruptSpeaking(true);
      showToast("Interrupted Maya.", "info");
      return;
    }

    if (state.live.active) {
      toggleLiveMute();
      return;
    }

    if (state.uiState === "listening") {
      stopRecording();
      return;
    }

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

  el.btnTestVoice.addEventListener("click", playDemoGreeting);

  el.btnResetSettings.addEventListener("click", () => {
    state.settings.apiKey = "";
    state.settings.proxyUrl = "";
    saveSettings();
    syncSettingsUI();
    updateConnectionUI();
    showToast("Personal key & custom proxy cleared from browser storage.", "info");
  });

  el.btnSaveSettings.addEventListener("click", () => {
    const prevCamera = state.settings.cameraView;

    state.settings.apiKey = el.inputApiKey.value.trim();
    state.settings.chatModel = el.inputChatModel.value.trim() || DEFAULT_CHAT_MODEL;
    state.settings.proxyUrl = el.inputProxyUrl.value.trim();
    state.settings.voiceMode = el.selectVoiceMode.value === "studio" ? "studio" : "turbo";
    state.settings.vadSilenceMs = parseInt(el.selectVadSilence.value, 10) || 750;
    state.settings.geminiVoice = el.selectGeminiVoice.value;
    state.settings.cameraView = el.selectCameraView.value === "head" ? "head" : "upper";
    state.settings.speechRate = parseFloat(el.rangeSpeechRate.value) || 1.04;

    saveSettings();
    updateVoiceToggleUI();
    updateConnectionUI();
    closeSettingsModal();

    if (hologram && state.settings.cameraView !== prevCamera) {
      hologram.setCameraView(state.settings.cameraView);
      el.btnCameraToggle.classList.toggle("active", state.settings.cameraView === "head");
    }

    showToast("Settings saved!", "success");
  });

  window.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      if (!el.settingsModal.classList.contains("hidden")) {
        closeSettingsModal();
      } else if (state.drawerOpen) {
        toggleChatDrawer(false);
      }
    }
  });

  window.addEventListener("beforeunload", () => {
    stopLiveMode();
    stopWebcam();
    if (hologram) hologram.dispose();
  });
}

// Boot MAYA // AI CORE
bootstrap();
