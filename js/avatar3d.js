/**
 * Maya 3D AI — 3D Avatar & Universal Audio-Driven Lip-Sync Controller
 * Uses Three.js r186 + TalkingHead v1.8 + HeadAudio AudioWorklet (when supported)
 * paired with a smooth multi-band Web Audio AnalyserNode formant-to-viseme engine
 * that works universally across Sinhala, English, and Singlish speech.
 */

import { TalkingHead } from "talkinghead";

const HEADAUDIO_WORKLET_URL =
  "https://cdn.jsdelivr.net/gh/met4citizen/HeadAudio@latest/modules/headworklet.mjs";
const HEADAUDIO_MODEL_URL =
  "https://cdn.jsdelivr.net/gh/met4citizen/HeadAudio@latest/dist/model-en-mixed.bin";

const OCULUS_VISEMES = [
  "viseme_aa",
  "viseme_E",
  "viseme_I",
  "viseme_O",
  "viseme_U",
  "viseme_PP",
  "viseme_SS",
  "viseme_TH",
  "viseme_DD",
  "viseme_FF",
  "viseme_kk",
  "viseme_nn",
  "viseme_RR",
  "viseme_CH",
  "viseme_sil",
];

const ALL_LIPSYNC_KEYS = [...OCULUS_VISEMES, "jawOpen", "mouthOpen"];

export class AvatarController {
  /**
   * @param {HTMLElement} containerEl
   * @param {object} callbacks
   */
  constructor(containerEl, callbacks = {}) {
    this.containerEl = containerEl;
    this.onAmplitude = callbacks.onAmplitude || null;

    this.head = null;
    this.isLoaded = false;
    this.currentAvatarUrl = "./avatars/maya.glb";
    this.cameraView = "upper";
    this.lipsyncMode = "auto"; // "auto" (HeadAudio + Analyser) | "analyser"
    this.presenceState = "idle"; // "idle" | "listening" | "thinking" | "speaking"
    this.currentMood = "neutral";

    // Web Audio nodes
    this.audioCtx = null;
    this.speechGain = null;
    this.analyser = null;
    this.delayNode = null;
    this.activeSource = null;
    this.freqData = null;
    this.timeData = null;

    // HeadAudio state
    this.headAudio = null;
    this.headAudioReady = false;
    this.headAudioLoading = false;
    this.headAudioValues = Object.create(null);

    // Multi-band analyser smoothed viseme state
    this.smoothed = Object.create(null);
    for (const k of ALL_LIPSYNC_KEYS) {
      this.smoothed[k] = 0;
    }
    this.prevEnergy = 0;
    this.isAudioPlaying = false;

    // Procedural fallback lip-sync (for Browser speechSynthesis)
    this.synthLipSyncActive = false;
    this.synthCues = [];
    this.synthCueIndex = 0;
    this.synthElapsedMs = 0;
    this.synthPulse = 0;

    // Subtle expression overlay (for "smile" and "thinking" moods)
    this.expressionTargets = Object.create(null);
    this.expressionCurrent = Object.create(null);
    this.presenceTimer = 0;
    this._onSpeakEnded = null;
  }

  /**
   * Initialize TalkingHead + studio lighting + initial avatar
   */
  async init({ avatarUrl = "./avatars/maya.glb", cameraView = "upper", lipsyncMode = "auto", onProgress = null } = {}) {
    this.currentAvatarUrl = avatarUrl;
    this.cameraView = cameraView;
    this.lipsyncMode = lipsyncMode;

    // Create shared AudioContext (resumed cleanly on first user interaction)
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    this.audioCtx = new AudioCtx();

    this.head = new TalkingHead(this.containerEl, {
      audioCtx: this.audioCtx,
      lipsyncModules: [],
      cameraView: this.cameraView,
      cameraDistance: 0,
      cameraX: 0,
      cameraY: 0,
      cameraRotateEnable: true,
      cameraPanEnable: false,
      cameraZoomEnable: false,
      modelPixelRatio: Math.min(window.devicePixelRatio || 1, 2),
      modelFPS: 60,
      lightAmbientColor: 0xeaf0ff,
      lightAmbientIntensity: 2.3,
      lightDirectColor: 0xfff0e4,
      lightDirectIntensity: 24,
      lightDirectPhi: 0.75,
      lightDirectTheta: 2.05,
      lightSpotColor: 0x6366f1,
      lightSpotIntensity: 14,
      lightSpotPhi: 0.18,
      lightSpotTheta: 3.7,
      lightSpotDispersion: 1.25,
      avatarMood: "neutral",
      avatarIdleEyeContact: 0.6,
      avatarIdleHeadMove: 0.45,
      avatarSpeakingEyeContact: 0.85,
      avatarSpeakingHeadMove: 0.65,
      update: (dt) => this._onFrame(dt),
    });

    this._setupAudioGraph();

    await this.loadAvatar(avatarUrl, onProgress);

    // Load HeadAudio AudioWorklet lazily in the background (non-blocking)
    this._initHeadAudio().catch((err) => {
      console.info("[Maya Avatar] HeadAudio unavailable, using multi-band analyser:", err?.message || err);
    });
  }

  /**
   * Build Web Audio graph: source -> speechGain -> analyser -> destination
   */
  _setupAudioGraph() {
    this.speechGain = this.audioCtx.createGain();
    this.speechGain.gain.value = 1.0;

    this.analyser = this.audioCtx.createAnalyser();
    this.analyser.fftSize = 512;
    this.analyser.smoothingTimeConstant = 0.42;

    this.freqData = new Uint8Array(this.analyser.frequencyBinCount);
    this.timeData = new Float32Array(this.analyser.fftSize);

    this.speechGain.connect(this.analyser);
    this.analyser.connect(this.audioCtx.destination);
  }

  /**
   * Attempt to initialize met4citizen/HeadAudio AudioWorklet via same-origin Blob URL
   * so cross-origin worklet restrictions never break lip-sync on GitHub Pages.
   */
  async _initHeadAudio() {
    if (this.headAudioReady || this.headAudioLoading) return;
    if (!this.audioCtx || !this.audioCtx.audioWorklet) return;

    this.headAudioLoading = true;
    try {
      const [{ HeadAudio }, workletRes] = await Promise.all([
        import("headaudio"),
        fetch(HEADAUDIO_WORKLET_URL, { mode: "cors" }),
      ]);

      if (!workletRes.ok) {
        throw new Error(`Worklet HTTP ${workletRes.status}`);
      }

      const workletCode = await workletRes.text();
      const blobUrl = URL.createObjectURL(
        new Blob([workletCode], { type: "application/javascript" })
      );

      try {
        await this.audioCtx.audioWorklet.addModule(blobUrl);
      } finally {
        URL.revokeObjectURL(blobUrl);
      }

      const node = new HeadAudio(this.audioCtx, {
        visemeMinMs: 85,
        visemeRampMs: 70,
        parameterData: {
          vadMode: 1,
          vadGateActiveDb: -42,
          vadGateInactiveDb: -54,
        },
      });

      await node.loadModel(HEADAUDIO_MODEL_URL);

      node.onvalue = (key, value) => {
        this.headAudioValues[key] = value;
      };

      // Feed speechGain into HeadAudio (HeadAudio has no audio output)
      this.speechGain.connect(node);

      this.headAudio = node;
      this.headAudioReady = true;
      console.info("[Maya Avatar] HeadAudio AudioWorklet ready.");
    } catch (err) {
      this.headAudioReady = false;
      throw err;
    } finally {
      this.headAudioLoading = false;
    }
  }

  /**
   * Resume Web Audio AudioContext cleanly on first user gesture (required on iOS Safari & Chrome)
   */
  async ensureAudioContext() {
    if (!this.audioCtx) return null;
    if (this.audioCtx.state === "suspended") {
      try {
        await Promise.race([
          this.audioCtx.resume(),
          new Promise((resolve) => setTimeout(resolve, 350)),
        ]);
      } catch (err) {
        console.warn("[Maya Avatar] AudioContext resume warning:", err);
      }
    }
    return this.audioCtx;
  }

  /**
   * Load or switch 3D .glb avatar model
   */
  async loadAvatar(url, onProgress = null) {
    if (!this.head) return;
    this.isLoaded = false;
    this.currentAvatarUrl = url;

    await this.head.showAvatar(
      {
        url,
        body: "F",
        avatarMood: "neutral",
        lipsyncLang: "en",
      },
      (ev) => {
        if (onProgress && ev && ev.lengthComputable && ev.total > 0) {
          const pct = Math.min(100, Math.round((ev.loaded / ev.total) * 100));
          onProgress(pct);
        }
      }
    );

    this.head.setView(this.cameraView);
    this.isLoaded = true;
    this.setMood(this.currentMood);
  }

  setCameraView(view) {
    this.cameraView = view === "head" ? "head" : "upper";
    if (this.head && this.isLoaded) {
      this.head.setView(this.cameraView);
    }
  }

  setLipsyncMode(mode) {
    this.lipsyncMode = mode === "analyser" ? "analyser" : "auto";
  }

  /**
   * Sync avatar facial expression with AI mood: "happy" | "smile" | "neutral" | "thinking"
   */
  setMood(mood = "neutral") {
    const normalized = ["happy", "smile", "neutral", "thinking"].includes(mood)
      ? mood
      : "neutral";
    this.currentMood = normalized;

    if (!this.head || !this.isLoaded) return;

    // Reset custom expression overlays
    this.expressionTargets = {
      mouthSmileLeft: 0,
      mouthSmileRight: 0,
      cheekSquintLeft: 0,
      cheekSquintRight: 0,
      browInnerUp: 0,
      browDownLeft: 0,
      eyeSquintLeft: 0,
      eyeSquintRight: 0,
    };

    if (normalized === "happy") {
      this.head.setMood("happy");
      this.expressionTargets.mouthSmileLeft = 0.28;
      this.expressionTargets.mouthSmileRight = 0.28;
      this.expressionTargets.cheekSquintLeft = 0.18;
      this.expressionTargets.cheekSquintRight = 0.18;
    } else if (normalized === "smile") {
      this.head.setMood("neutral");
      this.expressionTargets.mouthSmileLeft = 0.38;
      this.expressionTargets.mouthSmileRight = 0.38;
      this.expressionTargets.cheekSquintLeft = 0.22;
      this.expressionTargets.cheekSquintRight = 0.22;
      this.expressionTargets.eyeSquintLeft = 0.14;
      this.expressionTargets.eyeSquintRight = 0.14;
    } else if (normalized === "thinking") {
      this.head.setMood("neutral");
      this.expressionTargets.browInnerUp = 0.35;
      this.expressionTargets.browDownLeft = 0.18;
    } else {
      this.head.setMood("neutral");
    }
  }

  /**
   * Update lifelike posture/eye-contact cues based on conversation state
   */
  setPresenceState(state) {
    this.presenceState = state;
    if (!this.head || !this.isLoaded) return;

    if (state === "listening") {
      try {
        this.head.lookAtCamera(1200);
      } catch (_) {}
      this.setMood("smile");
    } else if (state === "thinking") {
      this.setMood("thinking");
    } else if (state === "speaking") {
      try {
        this.head.lookAtCamera(800);
        if (typeof this.head.speakWithHands === "function") {
          this.head.speakWithHands();
        }
      } catch (_) {}
    } else if (state === "idle") {
      this._resetLipSyncTargets();
    }
  }

  /**
   * Play a decoded Web Audio AudioBuffer with real-time audio-driven 3D lip-sync
   */
  async playAudioBuffer(audioBuffer, { onEnded = null } = {}) {
    await this.ensureAudioContext();
    this.stopSpeaking();

    const source = this.audioCtx.createBufferSource();
    source.buffer = audioBuffer;
    source.connect(this.speechGain);

    this.activeSource = source;
    this.isAudioPlaying = true;
    this.synthLipSyncActive = false;
    this._onSpeakEnded = onEnded;
    this.setPresenceState("speaking");

    return new Promise((resolve) => {
      source.onended = () => {
        if (this.activeSource === source) {
          this.activeSource = null;
          this.isAudioPlaying = false;
          this._resetLipSyncTargets();
          this.setPresenceState("idle");
          if (this.onAmplitude) this.onAmplitude(0);
          if (this._onSpeakEnded) {
            const cb = this._onSpeakEnded;
            this._onSpeakEnded = null;
            cb();
          }
        }
        resolve();
      };
      source.start(0);
    });
  }

  /**
   * Start procedural syllable-synced lip animation when Browser speechSynthesis is used
   * (since browser speechSynthesis does not expose a Web Audio node).
   */
  startBrowserSpeechLipSync(text) {
    this.stopSpeaking();
    this.synthCues = this._buildProceduralCues(text);
    this.synthCueIndex = 0;
    this.synthElapsedMs = 0;
    this.synthPulse = 0.85;
    this.synthLipSyncActive = true;
    this.setPresenceState("speaking");
  }

  /**
   * Boost mouth articulation on each speechSynthesis boundary event
   */
  pulseBrowserSpeechBoundary() {
    if (!this.synthLipSyncActive) return;
    this.synthPulse = 1.0;
    if (this.synthCues.length > 0) {
      this.synthCueIndex = (this.synthCueIndex + 1) % this.synthCues.length;
    }
  }

  /**
   * Stop any active audio playback or procedural lip-sync immediately (Interrupt)
   */
  stopSpeaking() {
    if (this.activeSource) {
      try {
        this.activeSource.onended = null;
        this.activeSource.stop();
        this.activeSource.disconnect();
      } catch (_) {}
      this.activeSource = null;
    }
    this.isAudioPlaying = false;
    this.synthLipSyncActive = false;
    this._onSpeakEnded = null;
    this._resetLipSyncTargets();
    if (this.onAmplitude) this.onAmplitude(0);
  }

  _resetLipSyncTargets() {
    for (const k of OCULUS_VISEMES) {
      this.headAudioValues[k] = 0;
    }
  }

  /**
   * TalkingHead per-frame animation hook (dt in milliseconds)
   */
  _onFrame(dt) {
    if (!this.head || !this.isLoaded || !this.head.mtAvatar) return;

    const clampedDt = Math.min(Math.max(dt || 16, 1), 100);
    this.presenceTimer += clampedDt;

    // 1. Update HeadAudio node if available and active
    const useHeadAudio =
      this.lipsyncMode === "auto" &&
      this.headAudioReady &&
      this.headAudio &&
      this.isAudioPlaying;

    if (useHeadAudio) {
      try {
        this.headAudio.update(clampedDt);
      } catch (_) {}
    }

    // 2. Compute lip-sync morph targets
    if (this.isAudioPlaying && this.analyser) {
      this._updateAudioDrivenLipSync(clampedDt, useHeadAudio);
    } else if (this.synthLipSyncActive) {
      this._updateProceduralLipSync(clampedDt);
    } else {
      this._decayLipSync(clampedDt);
    }

    // 3. Smoothly apply mood expression overlays (smile / thinking)
    this._updateExpressionOverlay(clampedDt);
  }

  /**
   * Universal Real-Time Multi-Band Frequency-to-Viseme Engine
   * Works identically for Sinhala, English, and Singlish syllables.
   */
  _updateAudioDrivenLipSync(dt, useHeadAudio) {
    this.analyser.getFloatTimeDomainData(this.timeData);
    this.analyser.getByteFrequencyData(this.freqData);

    // Compute RMS amplitude from waveform
    let sumSq = 0;
    for (let i = 0; i < this.timeData.length; i++) {
      const s = this.timeData[i];
      sumSq += s * s;
    }
    const rms = Math.sqrt(sumSq / this.timeData.length);
    // Noise gate + perceptual compression
    const gated = Math.max(0, rms - 0.012);
    const energy = Math.min(1, Math.pow(gated * 5.2, 0.78));

    if (this.onAmplitude) {
      this.onAmplitude(energy);
    }

    const nyquist = (this.audioCtx?.sampleRate || 48000) / 2;
    const binHz = nyquist / this.freqData.length;

    const bandAvg = (minHz, maxHz) => {
      const start = Math.max(1, Math.floor(minHz / binHz));
      const end = Math.min(this.freqData.length - 1, Math.ceil(maxHz / binHz));
      if (end <= start) return 0;
      let sum = 0;
      for (let i = start; i <= end; i++) sum += this.freqData[i];
      return sum / ((end - start + 1) * 255);
    };

    // Vocal tract formant bands (calibrated for female voice 200-260Hz fundamental)
    const lowBack = bandAvg(190, 560);     // Rounded / closed vowels (u, o)
    const openMid = bandAvg(560, 1200);    // Open vowels (aa, ah, අ, ආ)
    const midSpread = bandAvg(1200, 2350); // Mid vowels (E, O, එ, ඔ)
    const highFront = bandAvg(2350, 4200); // Front close vowels (I, ඉ, ඊ)
    const sibilant = bandAvg(4200, 8200);  // Fricatives / sibilants (s, sh, f)

    const bandSum = lowBack + openMid + midSpread + highFront + sibilant + 0.001;
    const rLow = lowBack / bandSum;
    const rOpen = openMid / bandSum;
    const rMid = midSpread / bandSum;
    const rHigh = highFront / bandSum;
    const rSib = sibilant / bandSum;

    // Detect brief bilabial closure on sudden energy dip/onset
    const energyDelta = energy - this.prevEnergy;
    this.prevEnergy = energy;
    const bilabialDip = energy > 0.04 && energy < 0.16 && Math.abs(energyDelta) > 0.035 ? 0.52 : 0;

    const targets = Object.create(null);
    for (const k of ALL_LIPSYNC_KEYS) targets[k] = 0;

    if (useHeadAudio) {
      // HeadAudio drives 15 Oculus visemes; our spectral engine adds gentle jawOpen/mouthOpen
      let haSum = 0;
      for (const k of OCULUS_VISEMES) {
        const v = this.headAudioValues[k] || 0;
        targets[k] = Math.min(0.85, v);
        haSum += v;
      }

      // If HeadAudio hasn't fired yet on a Sinhala phoneme, smoothly blend analyser visemes
      if (haSum < 0.08 && energy > 0.06) {
        targets.viseme_aa = Math.min(0.75, energy * (0.45 + rOpen * 1.4));
        targets.viseme_O = Math.min(0.65, energy * rLow * 1.6);
        targets.viseme_E = Math.min(0.65, energy * rMid * 1.5);
        targets.viseme_I = Math.min(0.6, energy * rHigh * 1.5);
        targets.viseme_U = Math.min(0.55, energy * rLow * 1.1);
        targets.viseme_PP = bilabialDip;
      }

      targets.jawOpen = Math.min(0.46, energy * (0.34 + rOpen * 0.45));
      targets.mouthOpen = Math.min(0.32, energy * (0.22 + rOpen * 0.35));
    } else {
      // Full Multi-Band Spectral Formant-to-Viseme Engine
      if (energy > 0.03) {
        targets.jawOpen = Math.min(0.64, energy * (0.38 + rOpen * 0.72));
        targets.mouthOpen = Math.min(0.42, energy * (0.24 + rOpen * 0.45));

        targets.viseme_aa = Math.min(0.82, energy * Math.pow(rOpen * 2.2, 1.05));
        targets.viseme_O = Math.min(0.72, energy * Math.pow((rLow * 0.65 + rMid * 0.45) * 2.0, 1.05));
        targets.viseme_E = Math.min(0.72, energy * Math.pow(rMid * 2.1, 1.05));
        targets.viseme_I = Math.min(0.66, energy * Math.pow(rHigh * 2.2, 1.05));
        targets.viseme_U = Math.min(0.62, energy * Math.pow(rLow * 2.1, 1.1));
        targets.viseme_SS = Math.min(0.55, energy * Math.pow(rSib * 2.4, 1.1));
        targets.viseme_PP = bilabialDip;
      }
    }

    const attackAlpha = 1 - Math.exp(-dt / 32);
    const releaseAlpha = 1 - Math.exp(-dt / 78);

    for (const key of ALL_LIPSYNC_KEYS) {
      const target = targets[key] || 0;
      const cur = this.smoothed[key] || 0;
      const alpha = target > cur ? attackAlpha : releaseAlpha;
      const next = cur + (target - cur) * alpha;
      this.smoothed[key] = next < 0.004 ? 0 : next;
      this._applyMorphTarget(key, this.smoothed[key]);
    }
  }

  /**
   * Procedural syllable lip-sync for unlimited Browser speechSynthesis fallback
   */
  _updateProceduralLipSync(dt) {
    this.synthElapsedMs += dt;
    this.synthPulse = Math.max(0.32, this.synthPulse - dt * 0.0018);

    // Advance roughly every ~135ms per syllable when boundary events are sparse (e.g. Sinhala)
    if (this.synthElapsedMs >= 135) {
      this.synthElapsedMs = 0;
      if (this.synthCues.length > 0) {
        this.synthCueIndex = (this.synthCueIndex + 1) % this.synthCues.length;
      }
      this.synthPulse = 0.72 + Math.random() * 0.24;
    }

    const activeCue = this.synthCues[this.synthCueIndex] || "viseme_aa";
    const wave = 0.55 + 0.45 * Math.sin(this.presenceTimer * 0.022);
    const amp = activeCue === "viseme_sil" ? 0.04 : this.synthPulse * wave;

    if (this.onAmplitude) {
      this.onAmplitude(amp * 0.75);
    }

    const targets = Object.create(null);
    for (const k of ALL_LIPSYNC_KEYS) targets[k] = 0;

    if (activeCue !== "viseme_sil") {
      targets[activeCue] = Math.min(0.74, amp * 0.76);
      targets.jawOpen = activeCue === "viseme_PP" ? 0.06 : Math.min(0.48, amp * 0.45);
      targets.mouthOpen = activeCue === "viseme_PP" ? 0.04 : Math.min(0.28, amp * 0.25);
    }

    const alpha = 1 - Math.exp(-dt / 45);
    for (const key of ALL_LIPSYNC_KEYS) {
      const cur = this.smoothed[key] || 0;
      const next = cur + ((targets[key] || 0) - cur) * alpha;
      this.smoothed[key] = next < 0.004 ? 0 : next;
      this._applyMorphTarget(key, this.smoothed[key]);
    }
  }

  /**
   * Smoothly close mouth back to resting pose when not speaking
   */
  _decayLipSync(dt) {
    const alpha = 1 - Math.exp(-dt / 85);
    for (const key of ALL_LIPSYNC_KEYS) {
      const cur = this.smoothed[key] || 0;
      if (cur > 0.001) {
        const next = cur * (1 - alpha);
        this.smoothed[key] = next < 0.004 ? 0 : next;
        this._applyMorphTarget(key, this.smoothed[key]);
      }
    }
  }

  /**
   * Smoothly apply mood expression blendshapes (smile / thinking)
   */
  _updateExpressionOverlay(dt) {
    const alpha = 1 - Math.exp(-dt / 220);
    for (const [key, target] of Object.entries(this.expressionTargets)) {
      const cur = this.expressionCurrent[key] || 0;
      const diff = target - cur;
      if (Math.abs(diff) > 0.002) {
        const next = cur + diff * alpha;
        this.expressionCurrent[key] = next;
        this._applyMorphTarget(key, next);
      }
    }
  }

  /**
   * Safely write a morph target value into TalkingHead's mtAvatar map
   */
  _applyMorphTarget(key, value) {
    const mt = this.head?.mtAvatar?.[key];
    if (!mt) return;
    mt.newvalue = value;
    mt.needsUpdate = true;
  }

  /**
   * Parse English, Sinhala, or Singlish text into natural viseme cues for browser TTS
   */
  _buildProceduralCues(text = "") {
    const cues = [];
    for (const ch of text.toLowerCase()) {
      if (" .,!?;:\n".includes(ch)) {
        cues.push("viseme_sil");
      } else if ("aඅආඇඈාැෑ".includes(ch)) {
        cues.push("viseme_aa");
      } else if ("eඑඒෙේ".includes(ch)) {
        cues.push("viseme_E");
      } else if ("iyඉඊිී".includes(ch)) {
        cues.push("viseme_I");
      } else if ("oඔඕොෝ".includes(ch)) {
        cues.push("viseme_O");
      } else if ("uwඋඌුූ".includes(ch)) {
        cues.push("viseme_U");
      } else if ("pbmපබම".includes(ch)) {
        cues.push("viseme_PP");
      } else if ("szfvසශෂ".includes(ch)) {
        cues.push("viseme_SS");
      } else if (/[\u0D80-\u0DFFa-z]/.test(ch)) {
        // Consonants in Sinhala carry inherent 'a' vowel unless muted with al-lakuna (්)
        cues.push(ch === "\u0DCA" ? "viseme_PP" : "viseme_aa");
      }
    }
    return cues.length > 0 ? cues : ["viseme_aa", "viseme_E", "viseme_O", "viseme_I"];
  }
}
