/**
 * Maya 3D AI — Main Application Controller
 * Coordinates 3D Avatar stage, MediaRecorder voice capture (Tap or Hold to Talk),
 * Persona Modes, Structured Gemini AI brain, Gemini TTS + Browser fallback,
 * Live Subtitles, Grammar Tip cards, Chat Drawer, and localStorage Settings.
 */

import { AvatarController } from "./avatar3d.js";
import {
  DEFAULT_CHAT_MODEL,
  MODE_META,
  sendTurnToGemini,
  synthesizeGeminiTTS,
  speakWithBrowserTTS,
  cancelBrowserTTS,
} from "./gemini.js";

const STORAGE_KEY = "maya3d_settings_v1";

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

  statusPill: document.getElementById("status-pill"),
  statusText: document.getElementById("status-text"),

  modeBtns: document.querySelectorAll(".mode-btn"),
  roleplayBar: document.getElementById("roleplay-bar"),
  scenarioPills: document.querySelectorAll(".scenario-pill"),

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
  btnMic: document.getElementById("btn-mic"),
  micHint: document.getElementById("mic-hint"),
  iconMic: document.querySelector("#btn-mic .icon-mic"),
  iconStop: document.querySelector("#btn-mic .icon-stop"),

  settingsModal: document.getElementById("settings-modal"),
  btnCloseSettings: document.getElementById("btn-close-settings"),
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

// Application State
const state = {
  settings: loadSettings(),
  mode: "teacher",
  scenario: "Job Interview",
  uiState: "idle", // "idle" | "listening" | "thinking" | "speaking"
  subtitlesEnabled: true,
  drawerOpen: false,
  history: [], // { role: 'user' | 'model', text: string }
  lastGrammarTip: null,
  customGlbBlobUrl: null,
  customGlbFilename: "",
  activeSpeechId: 0,

  // MediaRecorder voice capture state
  mediaRecorder: null,
  mediaStream: null,
  audioChunks: [],
  recordingStartMs: 0,
  recordingMimeType: "audio/webm",
  isHoldMode: false,
  pointerDownMs: 0,
  pointerActive: false,
  holdTimer: null,
};

let avatar = null;

/* ==========================================================================
   Initialization
   ========================================================================== */

async function bootstrap() {
  bindUIEvents();
  syncSettingsUI();
  updateSetupBanner();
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
   Settings Management (localStorage only — zero hardcoded keys)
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

function hasApiAccess() {
  return Boolean(
    (state.settings.apiKey && state.settings.apiKey.trim()) ||
      (state.settings.proxyUrl && state.settings.proxyUrl.trim())
  );
}

function updateSetupBanner() {
  if (hasApiAccess()) {
    el.setupBanner.classList.add("hidden");
  } else {
    el.setupBanner.classList.remove("hidden");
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
  el.speechRateVal.textContent = `${Number(state.settings.speechRate || 1.0).toFixed(2).replace(/\.00$/, ".0")}x`;
  el.customGlbName.textContent = state.customGlbFilename || "No custom file loaded";
}

/* ==========================================================================
   UI State & Visual Indicators
   ========================================================================== */

function setUIState(nextState, customLabel = null) {
  state.uiState = nextState;
  el.statusPill.dataset.state = nextState;
  el.presenceAura.dataset.state = nextState;
  el.btnMic.dataset.state = nextState;

  if (nextState !== "speaking") {
    el.presenceAura.style.transform = "";
  }

  const defaultLabels = {
    idle: "Ready to talk",
    listening: "Listening…",
    thinking: "Thinking…",
    speaking: "Speaking…",
  };
  el.statusText.textContent = customLabel || defaultLabels[nextState] || "Ready";

  const showStopIcon = nextState === "listening" || nextState === "speaking";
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

  if (avatar && avatar.isLoaded) {
    avatar.setPresenceState(nextState);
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
  if (!tip || !tip.betterEnglish) {
    return;
  }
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

function appendChatMessage({ sender, text, grammarTip = null }) {
  const emptyState = el.chatMessages.querySelector(".chat-empty-state");
  if (emptyState) emptyState.remove();

  const bubble = document.createElement("div");
  bubble.className = `msg-bubble ${sender} sinhala-text`;

  const meta = document.createElement("div");
  meta.className = "msg-meta";
  const who = document.createElement("span");
  who.textContent = sender === "user" ? "You" : "Maya";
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
      <p class="chat-empty-hint">No language switch needed — hold or tap the mic, or type below.</p>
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
   Voice Recording (MediaRecorder: Auto-detect WebM/MP4 + Tap or Hold to Talk)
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

      const base64 = await blobToBase64(blob);
      await handleUserTurn({
        audioBase64: base64,
        audioMimeType: state.recordingMimeType,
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
   AI Turn Pipeline (Audio/Text -> Gemini JSON -> Avatar Mood + Voice Lip-Sync)
   ========================================================================== */

async function handleUserTurn({ text = null, audioBase64 = null, audioMimeType = "audio/webm" }) {
  if (avatar) await avatar.ensureAudioContext();

  if (!hasApiAccess()) {
    setUIState("idle");
    openSettingsModal();
    showToast("Add your free Gemini API key to start talking with Maya.", "info");
    return;
  }

  interruptSpeaking();
  setUIState("thinking");

  // For typed messages, show immediately in chat drawer
  if (text) {
    appendChatMessage({ sender: "user", text });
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
    });

    // For voice messages, show Gemini's accurate Singlish/Sinhala/English transcription
    if (audioBase64) {
      appendChatMessage({ sender: "user", text: result.userTranscript });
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
    setUIState("idle");
    showToast(err.message || "Something went wrong. Please try again.", "error");
  }
}

/**
 * Speak text using Gemini Neural TTS (with automatic fallback to Browser speechSynthesis)
 * and synchronize Maya's 3D avatar lips and facial mood in real time.
 */
async function speakText(text, mood = "smile") {
  if (!text) {
    setUIState("idle");
    return;
  }

  interruptSpeaking();
  const speechId = ++state.activeSpeechId;

  if (avatar) {
    await avatar.ensureAudioContext();
    avatar.setMood(mood);
  }

  showSubtitle(text);

  const useGeminiVoice =
    state.settings.voiceEngine === "gemini" && hasApiAccess();

  if (useGeminiVoice) {
    setUIState("thinking", "Generating voice…");
    try {
      const { audioBuffer } = await synthesizeGeminiTTS({
        text,
        apiKey: state.settings.apiKey,
        proxyUrl: state.settings.proxyUrl,
        voiceName: state.settings.geminiVoice || "Kore",
        audioCtx: avatar.audioCtx,
      });

      // Check if user interrupted while TTS was generating
      if (speechId !== state.activeSpeechId) return;

      setUIState("speaking");
      await avatar.playAudioBuffer(audioBuffer);

      if (speechId === state.activeSpeechId) {
        setUIState("idle");
        scheduleSubtitleHide(speechId);
      }
      return;
    } catch (err) {
      if (speechId !== state.activeSpeechId) return;
      console.warn("[Maya TTS] Falling back to browser speechSynthesis:", err?.message || err);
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
        setUIState("idle");
        scheduleSubtitleHide(speechId);
      }
    },
  });
}

function scheduleSubtitleHide(speechId) {
  setTimeout(() => {
    if (speechId === state.activeSpeechId && state.uiState === "idle") {
      hideSubtitle();
    }
  }, 4500);
}

function interruptSpeaking() {
  state.activeSpeechId++;
  cancelBrowserTTS();
  if (avatar) {
    avatar.stopSpeaking();
  }
  if (state.uiState === "speaking") {
    setUIState("idle");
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
    sinhalaNote: "'want' වලට පස්සේ ක්‍රියාපදයක් යොදනකොට 'to' එකතු කරන්න ඕනේ (want to practice).",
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
      el.scenarioPills.forEach((p) =>
        p.classList.toggle("active", p === pill)
      );
      el.drawerModeSubtitle.textContent = `Roleplay Practice — ${state.scenario}`;
      showToast(`Roleplay scenario: ${state.scenario}`, "info");
    });
  });

  // Top Header Action Buttons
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

  // Mic Button: Supports BOTH "Hold to Talk" AND "Tap to Start/Stop" + "Interrupt"
  el.btnMic.addEventListener("pointerdown", (e) => {
    e.preventDefault();
    if (state.uiState === "thinking") return;

    // If Maya is speaking -> instant interrupt
    if (state.uiState === "speaking") {
      interruptSpeaking();
      showToast("Interrupted Maya.", "info");
      return;
    }

    // If already listening (in tap-toggle mode) -> stop and send
    if (state.uiState === "listening") {
      stopRecording();
      return;
    }

    // Start recording; if pointer stays down > 350ms it becomes Hold-to-Talk
    state.pointerActive = true;
    state.pointerDownMs = Date.now();
    state.isHoldMode = false;
    el.btnMic.setPointerCapture?.(e.pointerId);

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
      // User held the button -> release sends audio immediately
      stopRecording();
    }
    // Otherwise (< 350ms quick tap) -> stay in Tap-to-Toggle listening mode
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

  el.btnToggleKeyVis.addEventListener("click", () => {
    const isPass = el.inputApiKey.type === "password";
    el.inputApiKey.type = isPass ? "text" : "password";
    el.btnToggleKeyVis.textContent = isPass ? "Hide" : "Show";
  });

  el.rangeSpeechRate.addEventListener("input", () => {
    el.speechRateVal.textContent = `${Number(el.rangeSpeechRate.value).toFixed(2).replace(/\.00$/, ".0")}x`;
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
    updateSetupBanner();
    showToast("API key cleared from browser storage.", "info");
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
    updateSetupBanner();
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
}

// Start Maya 3D AI
bootstrap();
