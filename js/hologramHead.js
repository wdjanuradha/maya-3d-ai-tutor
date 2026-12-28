/**
 * MAYA // AI CORE — Procedural 3D Holographic Digital AI Mastermind Head
 * Pure Three.js (zero .glb downloads, <0.5s instant boot, locked 60fps desktop & mobile)
 *
 * Inspired by classic sci-fi holographic AI oracles (Spellbinder Oracle):
 * - Sculpted translucent holographic head & bust with custom GLSL scanline + Fresnel + scan-beam shader
 * - Fine glowing holographic wireframe overlay & facial contour traces
 * - Expressive glowing digital eyes with periodic blinking, gaze drift & speaking boost
 * - Audio-reactive 3D mouth waveform matrix + articulated lower jaw driven by Web Audio FFT or speech cadence
 * - Concentric gyroscopic holographic data rings & 48-bar circular audio equalizer halo
 * - Orbiting 3D neural particle cloud
 * - Dynamic AI State Visuals: Idle (cyan/blue), Listening (emerald/aqua mic-reactive),
 *   Thinking (violet/cyan fast rings + face scan beam), Speaking (bright neon cyan energy surge)
 */

import * as THREE from "three";

const STATE_PALETTES = {
  idle: {
    primary: new THREE.Color(0x00f0ff),
    secondary: new THREE.Color(0x2563eb),
    accent: new THREE.Color(0x38bdf8),
    intensity: 1.0,
    ringSpeed: 1.0,
  },
  listening: {
    primary: new THREE.Color(0x00f5d4),
    secondary: new THREE.Color(0x10b981),
    accent: new THREE.Color(0x34d399),
    intensity: 1.25,
    ringSpeed: 1.55,
  },
  thinking: {
    primary: new THREE.Color(0xa855f7),
    secondary: new THREE.Color(0x00f0ff),
    accent: new THREE.Color(0xc084fc),
    intensity: 1.38,
    ringSpeed: 3.6,
  },
  speaking: {
    primary: new THREE.Color(0x00f7ff),
    secondary: new THREE.Color(0x3b82f6),
    accent: new THREE.Color(0x93c5fd),
    intensity: 1.48,
    ringSpeed: 2.0,
  },
};

const HOLO_VERTEX_SHADER = /* glsl */ `
  varying vec3 vNormal;
  varying vec3 vViewPos;
  varying vec3 vWorldPos;
  varying vec3 vLocalPos;

  void main() {
    vLocalPos = position;
    vec4 worldPosition = modelMatrix * vec4(position, 1.0);
    vWorldPos = worldPosition.xyz;
    vec4 mvPosition = viewMatrix * worldPosition;
    vViewPos = -mvPosition.xyz;
    vNormal = normalize(normalMatrix * normal);
    gl_Position = projectionMatrix * mvPosition;
  }
`;

const HOLO_FRAGMENT_SHADER = /* glsl */ `
  uniform float uTime;
  uniform vec3 uPrimaryColor;
  uniform vec3 uSecondaryColor;
  uniform float uIntensity;
  uniform float uSpeakEnergy;
  uniform float uMicEnergy;
  uniform float uScanBeamMix;
  uniform float uScanBeamY;
  uniform float uFadeBottom;

  varying vec3 vNormal;
  varying vec3 vViewPos;
  varying vec3 vWorldPos;
  varying vec3 vLocalPos;

  void main() {
    vec3 N = normalize(vNormal);
    vec3 V = normalize(vViewPos);

    // Fresnel edge rim glow
    float ndotv = clamp(abs(dot(N, V)), 0.0, 1.0);
    float fresnel = pow(1.0 - ndotv, 2.15);

    // Subtle facial lighting cue so nose, cheekbones, and brow sculpt read crisply
    vec3 keyLight = normalize(vec3(0.25, 0.55, 0.85));
    float lambert = clamp(dot(N, keyLight), 0.0, 1.0);

    // Fine holographic horizontal scanlines + slow upward drift
    float scanFine = 0.5 + 0.5 * sin(vLocalPos.y * 86.0 - uTime * 3.8);
    float scanWide = 0.5 + 0.5 * sin(vLocalPos.y * 16.0 + uTime * 1.4);
    float scanFactor = mix(0.74, 1.08, scanFine) * mix(0.92, 1.05, scanWide);

    // Subtle vertical holographic grid shimmer
    float gridX = smoothstep(0.94, 1.0, abs(sin(vLocalPos.x * 26.0)));
    float gridY = smoothstep(0.95, 1.0, abs(sin(vLocalPos.y * 26.0)));
    float techGrid = max(gridX, gridY) * 0.14;

    // Thinking laser scan beam sweeping vertically across the face
    float beamDist = abs(vLocalPos.y - uScanBeamY);
    float scanBeam = exp(-beamDist * beamDist * 58.0) * uScanBeamMix;

    // Base holographic color mix
    vec3 baseCol = mix(uSecondaryColor, uPrimaryColor, fresnel * 0.82 + lambert * 0.28);
    baseCol += uPrimaryColor * techGrid;
    baseCol += vec3(0.75, 0.96, 1.0) * scanBeam * 1.15;

    // Audio / mic energy surge
    float energyBoost = 1.0 + uSpeakEnergy * 0.42 + uMicEnergy * 0.3;
    vec3 finalCol = baseCol * scanFactor * uIntensity * energyBoost;

    // Bottom projection fade (for shoulders / collar dissolution)
    float bottomMask = smoothstep(uFadeBottom, uFadeBottom + 0.48, vLocalPos.y);

    // Translucent holographic alpha (brighter on silhouette edges & scan beam)
    float alpha = (0.14 + fresnel * 0.68 + lambert * 0.12 + techGrid * 0.3 + scanBeam * 0.55);
    alpha *= bottomMask * scanFactor;
    alpha = clamp(alpha, 0.0, 0.92);

    gl_FragColor = vec4(finalCol, alpha);
  }
`;

export class HologramHeadController {
  /**
   * @param {HTMLElement} containerEl
   * @param {object} callbacks
   */
  constructor(containerEl, callbacks = {}) {
    this.containerEl = containerEl;
    this.onAmplitude = callbacks.onAmplitude || null;

    this.isLoaded = false;
    this.cameraView = "upper"; // "upper" | "head"
    this.presenceState = "idle"; // "idle" | "listening" | "thinking" | "speaking"
    this.currentMood = "neutral";

    // Three.js scene graph
    this.scene = null;
    this.camera = null;
    this.renderer = null;
    this.rootGroup = null;
    this.headGroup = null;
    this.jawGroup = null;
    this.eyeLeft = null;
    this.eyeRight = null;
    this.mouthBars = [];
    this.mouthUpperArc = null;
    this.mouthLowerArc = null;
    this.ringsGroup = null;
    this.gyroRings = [];
    this.eqBars = [];
    this.particleCloud = null;
    this.particleBasePos = null;

    // Shared uniforms & materials for smooth state color transitions
    this.holoUniforms = null;
    this.wireframeMat = null;
    this.contourMat = null;
    this.eyeGlowMat = null;
    this.eyeCoreMat = null;
    this.mouthBarMat = null;
    this.mouthArcMat = null;
    this.ringMatPrimary = null;
    this.ringMatSecondary = null;
    this.eqBarMat = null;
    this.particleMat = null;

    // Color interpolation state
    this.curPrimary = STATE_PALETTES.idle.primary.clone();
    this.curSecondary = STATE_PALETTES.idle.secondary.clone();
    this.curAccent = STATE_PALETTES.idle.accent.clone();
    this.curIntensity = 1.0;
    this.curRingSpeed = 1.0;
    this.scanBeamMix = 0;

    // Animation & interaction timers
    this.clock = new THREE.Clock();
    this.elapsed = 0;
    this.rafId = null;
    this.pointerTarget = { x: 0, y: 0 };
    this.dragYaw = 0;
    this.isDragging = false;
    this.dragStartX = 0;
    this.dragStartYaw = 0;

    // Eye blinking & gaze
    this.blinkTimer = 2.6;
    this.blinkProgress = 0; // 0 = open, 1 = closed
    this.isBlinking = false;
    this.gazeTarget = { x: 0, y: 0 };
    this.gazeCurrent = { x: 0, y: 0 };
    this.nextGazeShift = 2.0;

    // Camera smooth target
    this.cameraTargetZ = 4.35;
    this.cameraTargetY = -0.05;

    // Web Audio engine
    this.audioCtx = null;
    this.speechGain = null;
    this.analyser = null;
    this.freqData = null;
    this.timeData = null;
    this.activeSource = null;
    this.isAudioPlaying = false;

    // Audio / Mic / Speech reactivity levels
    this.micLevel = 0;
    this.smoothedMic = 0;
    this.speakEnergy = 0;
    this.jawOpen = 0;
    this.mouthBands = new Float32Array(13);

    // Procedural syllable envelope for Turbo Live Browser TTS
    this.synthLipSyncActive = false;
    this.synthSyllables = [];
    this.synthIndex = 0;
    this.synthElapsed = 0;
    this.synthPulse = 0;

    // Bound listeners for cleanup
    this._onResizeBound = () => this._handleResize();
    this._resizeObserver = null;
  }

  /**
   * Instant synchronous-feel boot (< 0.2s)
   */
  async init({ cameraView = "upper", onProgress = null } = {}) {
    this.cameraView = cameraView === "head" ? "head" : "upper";
    this._applyCameraTargets();

    if (onProgress) onProgress(30);

    // Initialize shared Web AudioContext
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    this.audioCtx = new AudioCtx();
    this._setupAudioGraph();

    // Initialize Three.js WebGLRenderer
    const width = Math.max(1, this.containerEl.clientWidth || window.innerWidth);
    const height = Math.max(1, this.containerEl.clientHeight || window.innerHeight);

    this.scene = new THREE.Scene();

    this.camera = new THREE.PerspectiveCamera(36, width / height, 0.1, 40);
    this.camera.position.set(0, this.cameraTargetY, this.cameraTargetZ);

    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: true,
      powerPreference: "high-performance",
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(width, height);
    this.renderer.setClearColor(0x000000, 0);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.15;

    this.containerEl.innerHTML = "";
    this.containerEl.appendChild(this.renderer.domElement);

    if (onProgress) onProgress(65);

    this._buildHologramScene();
    this._bindInteractions();

    window.addEventListener("resize", this._onResizeBound);
    if (typeof ResizeObserver !== "undefined") {
      this._resizeObserver = new ResizeObserver(this._onResizeBound);
      this._resizeObserver.observe(this.containerEl);
    }

    this.isLoaded = true;
    if (onProgress) onProgress(100);

    this.clock.start();
    this._animate();
  }

  /* ========================================================================
     Web Audio Graph & Sci-Fi Acknowledge Blip
     ======================================================================== */

  _setupAudioGraph() {
    this.speechGain = this.audioCtx.createGain();
    this.speechGain.gain.value = 1.0;

    this.analyser = this.audioCtx.createAnalyser();
    this.analyser.fftSize = 256;
    this.analyser.smoothingTimeConstant = 0.45;

    this.freqData = new Uint8Array(this.analyser.frequencyBinCount);
    this.timeData = new Float32Array(this.analyser.fftSize);

    this.speechGain.connect(this.analyser);
    this.analyser.connect(this.audioCtx.destination);
  }

  async ensureAudioContext() {
    if (!this.audioCtx) return null;
    if (this.audioCtx.state === "suspended") {
      try {
        await Promise.race([
          this.audioCtx.resume(),
          new Promise((resolve) => setTimeout(resolve, 250)),
        ]);
      } catch (err) {
        console.warn("[HologramHead] AudioContext resume warning:", err);
      }
    }
    return this.audioCtx;
  }

  /**
   * Subtle, crisp sci-fi dual-tone "acknowledge blip" when user finishes speaking
   * Eliminates dead-air feeling before the first streamed words arrive.
   */
  playAcknowledgeBlip() {
    if (!this.audioCtx || this.audioCtx.state !== "running") return;
    try {
      const now = this.audioCtx.currentTime;
      const master = this.audioCtx.createGain();
      master.gain.setValueAtTime(0.0001, now);
      master.gain.linearRampToValueAtTime(0.065, now + 0.012);
      master.gain.exponentialRampToValueAtTime(0.0001, now + 0.14);
      master.connect(this.audioCtx.destination);

      const osc1 = this.audioCtx.createOscillator();
      osc1.type = "sine";
      osc1.frequency.setValueAtTime(740, now);
      osc1.frequency.exponentialRampToValueAtTime(1180, now + 0.095);
      osc1.connect(master);
      osc1.start(now);
      osc1.stop(now + 0.145);

      const osc2 = this.audioCtx.createOscillator();
      osc2.type = "triangle";
      osc2.frequency.setValueAtTime(1480, now + 0.03);
      osc2.frequency.exponentialRampToValueAtTime(1760, now + 0.11);
      const subGain = this.audioCtx.createGain();
      subGain.gain.value = 0.35;
      osc2.connect(subGain);
      subGain.connect(master);
      osc2.start(now + 0.03);
      osc2.stop(now + 0.145);
    } catch (_) {}
  }

  /* ========================================================================
     Procedural 3D Holographic Mastermind Head Construction
     ======================================================================== */

  _buildHologramScene() {
    this.rootGroup = new THREE.Group();
    this.scene.add(this.rootGroup);

    this.headGroup = new THREE.Group();
    this.headGroup.position.set(0, 0.18, 0);
    this.rootGroup.add(this.headGroup);

    // Shared custom GLSL shader uniforms
    this.holoUniforms = {
      uTime: { value: 0 },
      uPrimaryColor: { value: this.curPrimary.clone() },
      uSecondaryColor: { value: this.curSecondary.clone() },
      uIntensity: { value: 1.0 },
      uSpeakEnergy: { value: 0 },
      uMicEnergy: { value: 0 },
      uScanBeamMix: { value: 0 },
      uScanBeamY: { value: 0 },
      uFadeBottom: { value: -1.85 },
    };

    const holoFaceMaterial = new THREE.ShaderMaterial({
      uniforms: this.holoUniforms,
      vertexShader: HOLO_VERTEX_SHADER,
      fragmentShader: HOLO_FRAGMENT_SHADER,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.FrontSide,
    });

    // 1. Sculpted Futuristic Head Geometry
    const headGeo = this._createSculptedHeadGeometry(64, 52);

    // Subtle dark-blue core occluder inside head so front features have clean 3D depth
    const coreMat = new THREE.MeshBasicMaterial({
      color: 0x030c1f,
      transparent: true,
      opacity: 0.52,
      depthWrite: true,
    });
    const coreMesh = new THREE.Mesh(headGeo, coreMat);
    coreMesh.scale.setScalar(0.985);
    this.headGroup.add(coreMesh);

    // Translucent holographic glowing face mesh
    const faceMesh = new THREE.Mesh(headGeo, holoFaceMaterial);
    this.headGroup.add(faceMesh);

    // 2. Fine Glowing Wireframe Overlay (lower segment mesh for clean sci-fi facets)
    const wireGeo = this._createSculptedHeadGeometry(28, 22);
    this.wireframeMat = new THREE.MeshBasicMaterial({
      color: this.curPrimary.clone(),
      wireframe: true,
      transparent: true,
      opacity: 0.24,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const wireMesh = new THREE.Mesh(wireGeo, this.wireframeMat);
    wireMesh.scale.setScalar(1.008);
    this.headGroup.add(wireMesh);

    // Cybernetic facial meridian / contour traces
    this._buildFacialContours();

    // 3. Sculpted Holographic Neck & Shoulders Silhouette
    this._buildNeckAndShoulders(holoFaceMaterial);

    // 4. Expressive Glowing Digital Eyes
    this._buildDigitalEyes();

    // 5. Audio-Reactive Digital Mouth Waveform Matrix & Articulated Lower Jaw
    this._buildMouthAndJaw();

    // 6. Concentric Holographic Data Rings & Circular Audio Equalizer Halo
    this._buildRingsAndEqualizer();

    // 7. Orbiting 3D Neural Particle Cloud
    this._buildNeuralParticles();
  }

  /**
   * Mathematically sculpts a sleek, feminine-futuristic AI oracle head & face mask
   */
  _createSculptedHeadGeometry(widthSegs, heightSegs) {
    const geo = new THREE.SphereGeometry(1, widthSegs, heightSegs);
    const pos = geo.attributes.position;
    const v = new THREE.Vector3();

    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i);

      // Base oval cranial proportions
      let x = v.x * 0.78;
      let y = v.y * 1.07;
      let z = v.z * 0.87;

      const absX = Math.abs(x);
      const isFront = z > 0.05;

      // Cranium & temple shaping (slightly fuller upper-back skull, sleeker lower face)
      if (y > 0.15) {
        const crownFactor = Math.min(1, (y - 0.15) / 0.9);
        z -= crownFactor * 0.05 * (isFront ? 1 : -0.6);
        x *= 1.0 + Math.sin(crownFactor * Math.PI) * 0.05;
      }

      // Taper jawline and chin gracefully below cheekbones
      if (y < -0.08) {
        const lowerT = Math.min(1, (-0.08 - y) / 0.99);
        const taper = 1.0 - lowerT * lowerT * 0.42;
        x *= taper;
        if (isFront) {
          // Subtle chin prominence
          const chinMask = Math.exp(-Math.pow((y + 0.84) / 0.22, 2)) * Math.exp(-Math.pow(x / 0.26, 2));
          z += chinMask * 0.1;
          // Trim back of lower jaw slightly
        } else {
          z *= 1.0 - lowerT * 0.34;
        }
      }

      if (isFront) {
        // Slightly flatten front face plane for clean sculptural mask feel
        const frontMask = Math.max(0, z / 0.87);

        // Brow ridge
        const brow =
          Math.exp(-Math.pow((y - 0.29) / 0.09, 2)) *
          Math.exp(-Math.pow(absX / 0.55, 2)) *
          frontMask;
        z += brow * 0.065;

        // Recessed eye sockets (left & right)
        const eyeDistL = Math.hypot((x + 0.265) / 0.16, (y - 0.13) / 0.105);
        const eyeDistR = Math.hypot((x - 0.265) / 0.16, (y - 0.13) / 0.105);
        const eyeRecess =
          (Math.exp(-eyeDistL * eyeDistL * 1.6) + Math.exp(-eyeDistR * eyeDistR * 1.6)) *
          frontMask;
        z -= eyeRecess * 0.115;

        // Sculpted cheekbones
        const cheekL = Math.hypot((x + 0.41) / 0.2, (y + 0.05) / 0.15);
        const cheekR = Math.hypot((x - 0.41) / 0.2, (y + 0.05) / 0.15);
        const cheekBoost =
          (Math.exp(-cheekL * cheekL) + Math.exp(-cheekR * cheekR)) * frontMask;
        z += cheekBoost * 0.085;
        x += Math.sign(x) * cheekBoost * 0.032;

        // Sleek sculpted nose bridge & tip
        const noseBridge =
          Math.exp(-Math.pow(x / 0.085, 2)) *
          Math.exp(-Math.pow((y + 0.01) / 0.21, 2)) *
          frontMask;
        const noseTip =
          Math.exp(-Math.pow(x / 0.075, 2)) *
          Math.exp(-Math.pow((y + 0.16) / 0.085, 2)) *
          frontMask;
        z += noseBridge * 0.115 + noseTip * 0.095;

        // Slight mouth/lip aperture shelf for the waveform matrix
        const mouthRecess =
          Math.exp(-Math.pow(x / 0.24, 2)) *
          Math.exp(-Math.pow((y + 0.44) / 0.095, 2)) *
          frontMask;
        z -= mouthRecess * 0.04;
      }

      pos.setXYZ(i, x, y, z);
    }

    geo.computeVertexNormals();
    return geo;
  }

  _buildFacialContours() {
    this.contourMat = new THREE.LineBasicMaterial({
      color: this.curAccent.clone(),
      transparent: true,
      opacity: 0.45,
      blending: THREE.AdditiveBlending,
    });

    // Subtle futuristic center-forehead telemetry ridge
    const foreheadPts = [];
    for (let i = 0; i <= 18; i++) {
      const t = i / 18;
      const y = 0.34 + t * 0.62;
      const z = Math.sqrt(Math.max(0.01, 1 - Math.pow(y / 1.07, 2))) * 0.87 + 0.015;
      foreheadPts.push(new THREE.Vector3(0, y, z));
    }
    const foreheadGeo = new THREE.BufferGeometry().setFromPoints(foreheadPts);
    this.headGroup.add(new THREE.Line(foreheadGeo, this.contourMat));

    // Futuristic temple-to-cheek cybernetic traces (symmetrical)
    for (const side of [-1, 1]) {
      const pts = [
        new THREE.Vector3(side * 0.64, 0.34, 0.34),
        new THREE.Vector3(side * 0.56, 0.14, 0.55),
        new THREE.Vector3(side * 0.47, -0.07, 0.64),
        new THREE.Vector3(side * 0.35, -0.44, 0.62),
      ];
      const curve = new THREE.CatmullRomCurve3(pts);
      const lineGeo = new THREE.BufferGeometry().setFromPoints(curve.getPoints(24));
      this.headGroup.add(new THREE.Line(lineGeo, this.contourMat));
    }
  }

  _buildNeckAndShoulders(holoMaterial) {
    // Sculpted neck + flared collar silhouette using LatheGeometry
    const profile = [
      new THREE.Vector2(1.18, -1.78),
      new THREE.Vector2(1.06, -1.56),
      new THREE.Vector2(0.76, -1.36),
      new THREE.Vector2(0.37, -1.2),
      new THREE.Vector2(0.31, -0.96),
      new THREE.Vector2(0.34, -0.78),
    ];
    const bustGeo = new THREE.LatheGeometry(profile, 44);
    // Flatten front-to-back so shoulders are wider than chest depth
    bustGeo.scale(1.0, 1.0, 0.58);

    const bustMesh = new THREE.Mesh(bustGeo, holoMaterial);
    this.headGroup.add(bustMesh);

    const bustWireGeo = new THREE.LatheGeometry(profile, 24);
    bustWireGeo.scale(1.008, 1.0, 0.588);
    const bustWire = new THREE.Mesh(bustWireGeo, this.wireframeMat);
    this.headGroup.add(bustWire);
  }

  _buildDigitalEyes() {
    this.eyeGlowMat = new THREE.MeshBasicMaterial({
      color: 0x00f7ff,
      transparent: true,
      opacity: 0.95,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });

    this.eyeCoreMat = new THREE.MeshBasicMaterial({
      color: 0xe0ffff,
      transparent: true,
      opacity: 0.98,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });

    const createEye = (side) => {
      const eyeRoot = new THREE.Group();
      eyeRoot.position.set(side * 0.265, 0.132, 0.735);
      eyeRoot.rotation.y = side * 0.24;

      // Blink container scales on Y during natural blinks
      const blinkGroup = new THREE.Group();
      eyeRoot.add(blinkGroup);

      // Almond holographic eye frame (upper & lower arcs)
      const upperPts = [];
      const lowerPts = [];
      for (let i = 0; i <= 20; i++) {
        const u = (i / 20) * 2 - 1; // -1..1
        const px = u * 0.125;
        const arch = Math.cos(u * Math.PI * 0.5);
        upperPts.push(new THREE.Vector3(px, arch * 0.056, 0));
        lowerPts.push(new THREE.Vector3(px, -arch * 0.04, 0));
      }
      const rimMat = this.eyeGlowMat;
      const upperRim = new THREE.Line(
        new THREE.BufferGeometry().setFromPoints(upperPts),
        new THREE.LineBasicMaterial({
          color: 0x00f7ff,
          transparent: true,
          opacity: 0.85,
          blending: THREE.AdditiveBlending,
        })
      );
      const lowerRim = new THREE.Line(
        new THREE.BufferGeometry().setFromPoints(lowerPts),
        new THREE.LineBasicMaterial({
          color: 0x00f7ff,
          transparent: true,
          opacity: 0.55,
          blending: THREE.AdditiveBlending,
        })
      );
      blinkGroup.add(upperRim, lowerRim);

      // Gaze group moves iris + pupil smoothly
      const gazeGroup = new THREE.Group();
      blinkGroup.add(gazeGroup);

      // Outer digital iris ring
      const irisRing = new THREE.Mesh(new THREE.RingGeometry(0.032, 0.048, 28), rimMat);
      gazeGroup.add(irisRing);

      // Segmented inner reticle ring
      const reticleGeo = new THREE.RingGeometry(0.053, 0.058, 24, 1, 0, Math.PI * 1.35);
      const reticle = new THREE.Mesh(reticleGeo, rimMat);
      reticle.position.z = 0.002;
      gazeGroup.add(reticle);

      // Bright luminous pupil core
      const pupil = new THREE.Mesh(new THREE.CircleGeometry(0.02, 20), this.eyeCoreMat);
      pupil.position.z = 0.004;
      gazeGroup.add(pupil);

      // Specular cyber-glint
      const glint = new THREE.Mesh(new THREE.CircleGeometry(0.007, 12), this.eyeCoreMat);
      glint.position.set(0.015, 0.014, 0.006);
      gazeGroup.add(glint);

      eyeRoot.userData = { blinkGroup, gazeGroup, reticle, upperRim, lowerRim };
      return eyeRoot;
    };

    this.eyeLeft = createEye(-1);
    this.eyeRight = createEye(1);
    this.headGroup.add(this.eyeLeft, this.eyeRight);
  }

  /**
   * Articulated holographic mouth waveform matrix + sculpted lower jaw contour
   */
  _buildMouthAndJaw() {
    const mouthCenterY = -0.43;
    const mouthZ = 0.775;

    this.mouthBarMat = new THREE.MeshBasicMaterial({
      color: 0x00f7ff,
      transparent: true,
      opacity: 0.92,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });

    this.mouthArcMat = new THREE.LineBasicMaterial({
      color: 0x67e8f9,
      transparent: true,
      opacity: 0.82,
      blending: THREE.AdditiveBlending,
    });

    // 13-bar curved holographic mouth waveform matrix
    const barCount = 13;
    const barGeo = new THREE.BoxGeometry(0.018, 0.024, 0.014);
    this.mouthBars = [];

    for (let i = 0; i < barCount; i++) {
      const norm = (i / (barCount - 1)) * 2 - 1; // -1..1
      const x = norm * 0.21;
      const curveZ = mouthZ - norm * norm * 0.075;
      const bar = new THREE.Mesh(barGeo, this.mouthBarMat);
      bar.position.set(x, mouthCenterY, curveZ);
      bar.rotation.y = norm * 0.35;
      // Weight envelope so center lips open wider than mouth corners
      bar.userData.envelope = Math.cos(norm * Math.PI * 0.46);
      this.headGroup.add(bar);
      this.mouthBars.push(bar);
    }

    // Upper holographic lip curve
    const upperLipPts = [];
    for (let i = 0; i <= 20; i++) {
      const u = (i / 20) * 2 - 1;
      const x = u * 0.235;
      const y = mouthCenterY + 0.025 + Math.cos(u * Math.PI * 0.5) * 0.018 - Math.abs(u) * 0.008;
      const z = mouthZ + 0.008 - u * u * 0.082;
      upperLipPts.push(new THREE.Vector3(x, y, z));
    }
    this.mouthUpperArc = new THREE.Line(
      new THREE.BufferGeometry().setFromPoints(upperLipPts),
      this.mouthArcMat
    );
    this.headGroup.add(this.mouthUpperArc);

    // Articulated Lower Jaw Group (pivots near jaw hinge for crisp speaking articulation)
    this.jawGroup = new THREE.Group();
    this.jawGroup.position.set(0, -0.24, 0.14);
    this.headGroup.add(this.jawGroup);

    // Lower holographic lip curve (moves with jaw)
    const lowerLipPts = [];
    for (let i = 0; i <= 20; i++) {
      const u = (i / 20) * 2 - 1;
      const x = u * 0.22;
      const y = (mouthCenterY - 0.026 - Math.cos(u * Math.PI * 0.5) * 0.02) - this.jawGroup.position.y;
      const z = (mouthZ + 0.005 - u * u * 0.078) - this.jawGroup.position.z;
      lowerLipPts.push(new THREE.Vector3(x, y, z));
    }
    this.mouthLowerArc = new THREE.Line(
      new THREE.BufferGeometry().setFromPoints(lowerLipPts),
      this.mouthArcMat
    );
    this.jawGroup.add(this.mouthLowerArc);

    // Sculpted holographic lower jaw/chin contour ribs
    const jawOutlinePts = [];
    for (let i = 0; i <= 24; i++) {
      const u = (i / 24) * 2 - 1;
      const x = u * 0.44;
      const y = (-0.64 - Math.cos(u * Math.PI * 0.5) * 0.28) - this.jawGroup.position.y;
      const z = (0.42 + Math.cos(u * Math.PI * 0.5) * 0.34) - this.jawGroup.position.z;
      jawOutlinePts.push(new THREE.Vector3(x, y, z));
    }
    const jawOutline = new THREE.Line(
      new THREE.BufferGeometry().setFromPoints(jawOutlinePts),
      new THREE.LineBasicMaterial({
        color: 0x00f0ff,
        transparent: true,
        opacity: 0.65,
        blending: THREE.AdditiveBlending,
      })
    );
    this.jawGroup.add(jawOutline);
    this.jawOutlineMat = jawOutline.material;

    // Secondary chin-plate accent arc
    const chinArcPts = [];
    for (let i = 0; i <= 16; i++) {
      const u = (i / 16) * 2 - 1;
      const x = u * 0.23;
      const y = (-0.75 - Math.cos(u * Math.PI * 0.5) * 0.09) - this.jawGroup.position.y;
      const z = (0.64 + Math.cos(u * Math.PI * 0.5) * 0.14) - this.jawGroup.position.z;
      chinArcPts.push(new THREE.Vector3(x, y, z));
    }
    const chinArc = new THREE.Line(
      new THREE.BufferGeometry().setFromPoints(chinArcPts),
      this.jawOutlineMat
    );
    this.jawGroup.add(chinArc);
  }

  /**
   * Concentric holographic data rings & circular 48-bar audio equalizer halo
   */
  _buildRingsAndEqualizer() {
    this.ringsGroup = new THREE.Group();
    this.ringsGroup.position.set(0, 0.08, -0.35);
    this.rootGroup.add(this.ringsGroup);

    this.ringMatPrimary = new THREE.MeshBasicMaterial({
      color: this.curPrimary.clone(),
      transparent: true,
      opacity: 0.42,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });

    this.ringMatSecondary = new THREE.MeshBasicMaterial({
      color: this.curSecondary.clone(),
      transparent: true,
      opacity: 0.36,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });

    // Ring 1: Outer segmented oracle data ring
    const ring1 = new THREE.Group();
    const segCount = 4;
    for (let s = 0; s < segCount; s++) {
      const start = (s * Math.PI * 2) / segCount + 0.14;
      const arc = new THREE.Mesh(
        new THREE.RingGeometry(1.74, 1.775, 40, 1, start, (Math.PI * 2) / segCount - 0.28),
        this.ringMatPrimary
      );
      ring1.add(arc);
    }
    ring1.rotation.set(0.18, -0.1, 0);
    ring1.userData = { speedZ: 0.22, speedY: 0.06 };
    this.ringsGroup.add(ring1);
    this.gyroRings.push(ring1);

    // Ring 2: Inner orbital tech gyro ring
    const ring2 = new THREE.Group();
    const arcA = new THREE.Mesh(
      new THREE.RingGeometry(1.42, 1.445, 56, 1, 0, Math.PI * 1.15),
      this.ringMatSecondary
    );
    const arcB = new THREE.Mesh(
      new THREE.RingGeometry(1.42, 1.445, 56, 1, Math.PI * 1.32, Math.PI * 0.52),
      this.ringMatPrimary
    );
    ring2.add(arcA, arcB);
    ring2.rotation.set(0.42, 0.32, 0.2);
    ring2.userData = { speedZ: -0.34, speedY: -0.12 };
    this.ringsGroup.add(ring2);
    this.gyroRings.push(ring2);

    // Ring 3: Base emitter projection halo under shoulders
    const emitterGroup = new THREE.Group();
    emitterGroup.position.set(0, -1.62, 0.35);
    emitterGroup.rotation.x = Math.PI * 0.48;
    const baseOuter = new THREE.Mesh(
      new THREE.RingGeometry(1.18, 1.22, 64),
      this.ringMatPrimary
    );
    const baseInner = new THREE.Mesh(
      new THREE.RingGeometry(0.84, 0.87, 48, 1, 0, Math.PI * 1.65),
      this.ringMatSecondary
    );
    emitterGroup.add(baseOuter, baseInner);
    emitterGroup.userData = { speedZ: 0.45, speedY: 0 };
    this.ringsGroup.add(emitterGroup);
    this.gyroRings.push(emitterGroup);

    // Circular 48-Bar Audio Equalizer Halo behind the floating head
    const eqGroup = new THREE.Group();
    eqGroup.position.set(0, 0.08, -0.2);
    this.ringsGroup.add(eqGroup);
    this.eqGroup = eqGroup;

    this.eqBarMat = new THREE.MeshBasicMaterial({
      color: this.curPrimary.clone(),
      transparent: true,
      opacity: 0.65,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });

    const eqCount = 48;
    const eqRadius = 1.56;
    const eqGeo = new THREE.BoxGeometry(0.022, 0.09, 0.012);
    this.eqBars = [];

    for (let i = 0; i < eqCount; i++) {
      const angle = (i / eqCount) * Math.PI * 2;
      const bar = new THREE.Mesh(eqGeo, this.eqBarMat);
      bar.position.set(Math.cos(angle) * eqRadius, Math.sin(angle) * eqRadius, 0);
      bar.rotation.z = angle - Math.PI / 2;
      bar.userData = { angle, radius: eqRadius, phase: i * 0.35 };
      eqGroup.add(bar);
      this.eqBars.push(bar);
    }
  }

  /**
   * Orbiting 3D neural particle cloud framing the head & shoulders
   */
  _buildNeuralParticles() {
    const count = 240;
    const positions = new Float32Array(count * 3);
    const basePositions = new Float32Array(count * 3);

    for (let i = 0; i < count; i++) {
      // Distribute in an organic halo shell around the head & shoulders
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(2 * Math.random() - 1);
      const r = 1.28 + Math.random() * 1.25;
      const x = r * Math.sin(phi) * Math.cos(theta) * 1.05;
      const y = r * Math.cos(phi) * 1.15 - 0.15;
      const z = r * Math.sin(phi) * Math.sin(theta) * 0.9 - 0.1;

      positions[i * 3] = x;
      positions[i * 3 + 1] = y;
      positions[i * 3 + 2] = z;

      basePositions[i * 3] = x;
      basePositions[i * 3 + 1] = y;
      basePositions[i * 3 + 2] = z;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));

    const spriteTex = this._createGlowDotTexture();
    this.particleMat = new THREE.PointsMaterial({
      color: this.curPrimary.clone(),
      size: 0.072,
      map: spriteTex,
      transparent: true,
      opacity: 0.72,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      sizeAttenuation: true,
    });

    this.particleCloud = new THREE.Points(geo, this.particleMat);
    this.particleBasePos = basePositions;
    this.rootGroup.add(this.particleCloud);
  }

  _createGlowDotTexture() {
    const c = document.createElement("canvas");
    c.width = 64;
    c.height = 64;
    const ctx = c.getContext("2d");
    const grad = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
    grad.addColorStop(0, "rgba(255, 255, 255, 1)");
    grad.addColorStop(0.28, "rgba(180, 245, 255, 0.85)");
    grad.addColorStop(0.65, "rgba(0, 220, 255, 0.22)");
    grad.addColorStop(1, "rgba(0, 0, 0, 0)");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 64, 64);
    const tex = new THREE.CanvasTexture(c);
    tex.needsUpdate = true;
    return tex;
  }

  /* ========================================================================
     Public Controls (State, Mood, Camera, Mic Level, Speech Playback)
     ======================================================================== */

  setCameraView(view) {
    this.cameraView = view === "head" ? "head" : "upper";
    this._applyCameraTargets();
  }

  _applyCameraTargets() {
    const isNarrow = (this.containerEl?.clientWidth || window.innerWidth) < 620;
    if (this.cameraView === "head") {
      this.cameraTargetZ = isNarrow ? 3.55 : 3.05;
      this.cameraTargetY = 0.22;
    } else {
      this.cameraTargetZ = isNarrow ? 5.15 : 4.35;
      this.cameraTargetY = -0.04;
    }
  }

  setMood(mood = "neutral") {
    this.currentMood = mood || "neutral";
  }

  setPresenceState(state) {
    if (["idle", "listening", "thinking", "speaking"].includes(state)) {
      this.presenceState = state;
    } else {
      this.presenceState = "idle";
    }
  }

  /**
   * Feed live microphone RMS amplitude (0..1) while Listening so hologram reacts immediately
   */
  setMicLevel(rms) {
    this.micLevel = Math.min(1, Math.max(0, rms * 9.5));
  }

  /**
   * Play a decoded Web Audio AudioBuffer through the live FFT analyzer driving mouth & halo
   */
  async playAudioBuffer(audioBuffer, { onEnded = null } = {}) {
    await this.ensureAudioContext();
    this.stopAudioOnly();

    const source = this.audioCtx.createBufferSource();
    source.buffer = audioBuffer;
    source.connect(this.speechGain);

    this.activeSource = source;
    this.isAudioPlaying = true;
    this.synthLipSyncActive = false;
    this.setPresenceState("speaking");

    return new Promise((resolve) => {
      source.onended = () => {
        if (this.activeSource === source) {
          this.activeSource = null;
          this.isAudioPlaying = false;
          if (this.onAmplitude) this.onAmplitude(0);
          if (onEnded) onEnded();
        }
        resolve();
      };
      source.start(0);
    });
  }

  /**
   * Start synthesized syllable cadence envelope driving mouth & jaw during Turbo Browser TTS
   */
  startBrowserSpeechLipSync(text = "") {
    this.stopAudioOnly();
    this.synthSyllables = this._buildSyllableWeights(text);
    this.synthIndex = 0;
    this.synthElapsed = 0;
    this.synthPulse = 0.85;
    this.synthLipSyncActive = true;
    this.setPresenceState("speaking");
  }

  pulseBrowserSpeechBoundary() {
    if (!this.synthLipSyncActive) return;
    this.synthPulse = 1.0;
    if (this.synthSyllables.length > 0) {
      this.synthIndex = (this.synthIndex + 1) % this.synthSyllables.length;
    }
  }

  stopAudioOnly() {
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
  }

  stopSpeaking() {
    this.stopAudioOnly();
    if (this.onAmplitude) this.onAmplitude(0);
  }

  _buildSyllableWeights(text) {
    const weights = [];
    for (const ch of text.toLowerCase()) {
      if (" .,!?;:\n".includes(ch)) {
        weights.push(0.06);
      } else if ("aඅආඇඈාැෑoඔඕොෝ".includes(ch)) {
        weights.push(0.95);
      } else if ("eඑඒෙේuඋඌුූ".includes(ch)) {
        weights.push(0.75);
      } else if ("iyඉඊිී".includes(ch)) {
        weights.push(0.6);
      } else if ("pbmපබම".includes(ch)) {
        weights.push(0.16);
      } else if (/[\u0D80-\u0DFFa-z]/.test(ch)) {
        weights.push(ch === "\u0DCA" ? 0.15 : 0.72);
      }
    }
    return weights.length > 0 ? weights : [0.75, 0.45, 0.9, 0.55];
  }

  /* ========================================================================
     Pointer Parallax & Drag-to-Orbit Interaction
     ======================================================================== */

  _bindInteractions() {
    const dom = this.renderer.domElement;

    dom.addEventListener("pointermove", (e) => {
      const nx = (e.clientX / window.innerWidth) * 2 - 1;
      const ny = -(e.clientY / window.innerHeight) * 2 + 1;
      this.pointerTarget.x = nx;
      this.pointerTarget.y = ny;

      if (this.isDragging) {
        const dx = e.clientX - this.dragStartX;
        this.dragYaw = Math.max(-0.85, Math.min(0.85, this.dragStartYaw + dx * 0.006));
      }
    });

    dom.addEventListener("pointerdown", (e) => {
      this.isDragging = true;
      this.dragStartX = e.clientX;
      this.dragStartYaw = this.dragYaw;
    });

    const endDrag = () => {
      this.isDragging = false;
    };
    window.addEventListener("pointerup", endDrag);
    window.addEventListener("pointercancel", endDrag);
  }

  _handleResize() {
    if (!this.renderer || !this.camera || !this.containerEl) return;
    const w = Math.max(1, this.containerEl.clientWidth || window.innerWidth);
    const h = Math.max(1, this.containerEl.clientHeight || window.innerHeight);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
    this._applyCameraTargets();
  }

  /* ========================================================================
     60fps Render & Animation Loop
     ======================================================================== */

  _animate() {
    this.rafId = requestAnimationFrame(() => this._animate());

    const dt = Math.min(0.05, this.clock.getDelta() || 0.016);
    this.elapsed += dt;

    // 1. Smoothly transition AI State color palette & speed
    const targetPalette = STATE_PALETTES[this.presenceState] || STATE_PALETTES.idle;
    const colorAlpha = 1 - Math.exp(-dt * 5.2);

    this.curPrimary.lerp(targetPalette.primary, colorAlpha);
    this.curSecondary.lerp(targetPalette.secondary, colorAlpha);
    this.curAccent.lerp(targetPalette.accent, colorAlpha);
    this.curIntensity += (targetPalette.intensity - this.curIntensity) * colorAlpha;
    this.curRingSpeed += (targetPalette.ringSpeed - this.curRingSpeed) * (1 - Math.exp(-dt * 4.5));

    // Smooth mic level decay when not listening
    const targetMic = this.presenceState === "listening" ? this.micLevel : 0;
    this.smoothedMic += (targetMic - this.smoothedMic) * (1 - Math.exp(-dt * 14));
    this.micLevel *= Math.exp(-dt * 6);

    // 2. Compute audio speech energy & mouth bands
    this._updateAudioReactivity(dt);

    // 3. Thinking scanning beam sweep
    const wantBeam = this.presenceState === "thinking" ? 1.0 : 0.0;
    this.scanBeamMix += (wantBeam - this.scanBeamMix) * (1 - Math.exp(-dt * 7));
    const beamY = Math.sin(this.elapsed * 3.6) * 1.05;

    // 4. Push uniforms & colors
    this.holoUniforms.uTime.value = this.elapsed;
    this.holoUniforms.uPrimaryColor.value.copy(this.curPrimary);
    this.holoUniforms.uSecondaryColor.value.copy(this.curSecondary);
    this.holoUniforms.uIntensity.value = this.curIntensity;
    this.holoUniforms.uSpeakEnergy.value = this.speakEnergy;
    this.holoUniforms.uMicEnergy.value = this.smoothedMic;
    this.holoUniforms.uScanBeamMix.value = this.scanBeamMix;
    this.holoUniforms.uScanBeamY.value = beamY;

    this.wireframeMat.color.copy(this.curPrimary);
    this.wireframeMat.opacity = 0.2 + this.speakEnergy * 0.16 + this.smoothedMic * 0.12;
    this.contourMat.color.copy(this.curAccent);
    this.contourMat.opacity = 0.36 + this.speakEnergy * 0.35;
    this.ringMatPrimary.color.copy(this.curPrimary);
    this.ringMatSecondary.color.copy(this.curSecondary);
    this.eqBarMat.color.copy(this.curPrimary);
    this.particleMat.color.copy(this.curAccent);
    this.mouthBarMat.color.copy(this.curPrimary);
    this.mouthArcMat.color.copy(this.curAccent);
    this.jawOutlineMat.color.copy(this.curPrimary);

    // 5. Floating bob, gentle breathing, pointer parallax & spring return
    if (!this.isDragging) {
      this.dragYaw *= Math.exp(-dt * 2.8);
    }
    const floatY = Math.sin(this.elapsed * 1.45) * 0.065;
    const breathScale = 1 + Math.sin(this.elapsed * 1.9) * 0.008 + this.smoothedMic * 0.025 + this.speakEnergy * 0.018;

    this.headGroup.position.y = 0.18 + floatY;
    this.headGroup.scale.setScalar(breathScale);

    const idleYaw = Math.sin(this.elapsed * 0.55) * 0.065;
    const idlePitch = Math.cos(this.elapsed * 0.42) * 0.032;
    const talkNod = this.speakEnergy * Math.sin(this.elapsed * 6.5) * 0.045;
    const targetYaw = this.dragYaw + idleYaw + this.pointerTarget.x * 0.14;
    const targetPitch = idlePitch - this.pointerTarget.y * 0.09 + talkNod;

    const rotAlpha = 1 - Math.exp(-dt * 6);
    this.headGroup.rotation.y += (targetYaw - this.headGroup.rotation.y) * rotAlpha;
    this.headGroup.rotation.x += (targetPitch - this.headGroup.rotation.x) * rotAlpha;

    // 6. Update digital eyes (blinking, gaze drift, speaking brightness boost)
    this._updateEyes(dt);

    // 7. Update mouth waveform matrix & articulated lower jaw
    this._updateMouthAndJaw(dt);

    // 8. Update concentric data rings, equalizer halo & neural particle cloud
    this._updateRingsAndParticles(dt);

    // 9. Smooth camera framing interpolation
    const camAlpha = 1 - Math.exp(-dt * 4.5);
    this.camera.position.z += (this.cameraTargetZ - this.camera.position.z) * camAlpha;
    this.camera.position.y += (this.cameraTargetY - this.camera.position.y) * camAlpha;
    this.camera.lookAt(0, 0.06, 0);

    this.renderer.render(this.scene, this.camera);
  }

  _updateAudioReactivity(dt) {
    let targetEnergy = 0;

    if (this.isAudioPlaying && this.analyser) {
      this.analyser.getFloatTimeDomainData(this.timeData);
      this.analyser.getByteFrequencyData(this.freqData);

      let sumSq = 0;
      for (let i = 0; i < this.timeData.length; i++) {
        const s = this.timeData[i];
        sumSq += s * s;
      }
      const rms = Math.sqrt(sumSq / this.timeData.length);
      const gated = Math.max(0, rms - 0.01);
      targetEnergy = Math.min(1, Math.pow(gated * 5.6, 0.76));

      // Map FFT spectrum across the 13 mouth matrix columns (symmetrical formant response)
      const count = this.mouthBars.length;
      const mid = (count - 1) / 2;
      for (let i = 0; i < count; i++) {
        const distFromCenter = Math.abs(i - mid);
        const binIdx = Math.min(this.freqData.length - 1, 2 + Math.floor(distFromCenter * 4.5));
        const val = (this.freqData[binIdx] || 0) / 255;
        const shaped = Math.min(1, val * 1.45) * this.mouthBars[i].userData.envelope;
        this.mouthBands[i] += (shaped - this.mouthBands[i]) * (1 - Math.exp(-dt * 26));
      }
    } else if (this.synthLipSyncActive) {
      this.synthElapsed += dt * 1000;
      this.synthPulse = Math.max(0.3, this.synthPulse - dt * 1.6);

      if (this.synthElapsed >= 120) {
        this.synthElapsed = 0;
        if (this.synthSyllables.length > 0) {
          this.synthIndex = (this.synthIndex + 1) % this.synthSyllables.length;
        }
        this.synthPulse = 0.74 + Math.random() * 0.26;
      }

      const syllableWeight = this.synthSyllables[this.synthIndex] ?? 0.65;
      const wave = 0.58 + 0.42 * Math.sin(this.elapsed * 22);
      targetEnergy = Math.min(1, syllableWeight * this.synthPulse * wave);

      const count = this.mouthBars.length;
      for (let i = 0; i < count; i++) {
        const ripple = 0.65 + 0.35 * Math.sin(this.elapsed * 19 + i * 0.9);
        const shaped = targetEnergy * ripple * this.mouthBars[i].userData.envelope;
        this.mouthBands[i] += (shaped - this.mouthBands[i]) * (1 - Math.exp(-dt * 22));
      }
    } else {
      // Smooth idle decay
      for (let i = 0; i < this.mouthBands.length; i++) {
        this.mouthBands[i] *= Math.exp(-dt * 12);
      }
    }

    const attackRelease = targetEnergy > this.speakEnergy ? 24 : 11;
    this.speakEnergy += (targetEnergy - this.speakEnergy) * (1 - Math.exp(-dt * attackRelease));

    if (this.onAmplitude && (this.isAudioPlaying || this.synthLipSyncActive)) {
      this.onAmplitude(this.speakEnergy);
    }
  }

  _updateEyes(dt) {
    // Periodic natural blink
    this.blinkTimer -= dt;
    if (this.blinkTimer <= 0 && !this.isBlinking) {
      this.isBlinking = true;
      this.blinkProgress = 0;
    }

    let eyeScaleY = 1.0;
    if (this.isBlinking) {
      this.blinkProgress += dt * 11.5;
      if (this.blinkProgress >= Math.PI) {
        this.isBlinking = false;
        this.blinkTimer = 2.6 + Math.random() * 3.4;
        eyeScaleY = 1.0;
      } else {
        eyeScaleY = Math.max(0.06, 1.0 - Math.sin(this.blinkProgress) * 0.94);
      }
    }

    // Subtle gaze drift
    this.nextGazeShift -= dt;
    if (this.nextGazeShift <= 0) {
      this.nextGazeShift = 1.8 + Math.random() * 2.5;
      if (this.presenceState === "speaking" || this.presenceState === "listening") {
        this.gazeTarget.x = (Math.random() - 0.5) * 0.012;
        this.gazeTarget.y = (Math.random() - 0.5) * 0.008;
      } else if (this.presenceState === "thinking") {
        this.gazeTarget.x = (Math.random() > 0.5 ? 1 : -1) * 0.024;
        this.gazeTarget.y = 0.014;
      } else {
        this.gazeTarget.x = (Math.random() - 0.5) * 0.028;
        this.gazeTarget.y = (Math.random() - 0.5) * 0.016;
      }
    }

    const gazeAlpha = 1 - Math.exp(-dt * 5);
    this.gazeCurrent.x += (this.gazeTarget.x + this.pointerTarget.x * 0.016 - this.gazeCurrent.x) * gazeAlpha;
    this.gazeCurrent.y += (this.gazeTarget.y + this.pointerTarget.y * 0.012 - this.gazeCurrent.y) * gazeAlpha;

    // Eye brightness boost while speaking or listening
    const boost = 1 + this.speakEnergy * 0.65 + this.smoothedMic * 0.35;
    this.eyeGlowMat.color.copy(this.curPrimary).multiplyScalar(Math.min(1.6, boost));
    this.eyeGlowMat.opacity = Math.min(1, 0.78 + this.speakEnergy * 0.22);

    for (const eye of [this.eyeLeft, this.eyeRight]) {
      if (!eye) continue;
      const { blinkGroup, gazeGroup, reticle, upperRim, lowerRim } = eye.userData;
      blinkGroup.scale.y = eyeScaleY;
      gazeGroup.position.x = THREE.MathUtils.clamp(this.gazeCurrent.x, -0.028, 0.028);
      gazeGroup.position.y = THREE.MathUtils.clamp(this.gazeCurrent.y, -0.016, 0.016);
      reticle.rotation.z += dt * (this.presenceState === "thinking" ? 2.8 : 0.65);
      upperRim.material.color.copy(this.curPrimary);
      lowerRim.material.color.copy(this.curAccent);
    }
  }

  _updateMouthAndJaw(dt) {
    // Smooth jaw opening angle & downward shift synced to speech energy
    const targetJaw = this.speakEnergy;
    this.jawOpen += (targetJaw - this.jawOpen) * (1 - Math.exp(-dt * 20));

    if (this.jawGroup) {
      this.jawGroup.rotation.x = this.jawOpen * 0.19;
      this.jawGroup.position.y = -0.24 - this.jawOpen * 0.055;
    }

    // Update 13-bar holographic mouth waveform matrix
    const mouthBaseY = -0.43;
    for (let i = 0; i < this.mouthBars.length; i++) {
      const bar = this.mouthBars[i];
      const level = this.mouthBands[i];
      const idleHum = 0.12 + 0.08 * Math.sin(this.elapsed * 3.2 + i * 0.55) * bar.userData.envelope;
      const scaleY = 0.28 + idleHum + level * 5.2;
      bar.scale.y = scaleY;
      bar.position.y = mouthBaseY - this.jawOpen * 0.024;
    }

    this.mouthBarMat.opacity = 0.42 + this.speakEnergy * 0.58;
  }

  _updateRingsAndParticles(dt) {
    // Concentric gyro rings
    for (const ring of this.gyroRings) {
      ring.rotation.z += dt * ring.userData.speedZ * this.curRingSpeed;
      ring.rotation.y += dt * ring.userData.speedY * this.curRingSpeed;
    }

    // Rotate equalizer halo gently
    if (this.eqGroup) {
      this.eqGroup.rotation.z += dt * 0.12 * this.curRingSpeed;
    }

    // Circular 48-bar equalizer halo reactivity
    const eqCount = this.eqBars.length;
    for (let i = 0; i < eqCount; i++) {
      const bar = this.eqBars[i];
      const { angle, radius, phase } = bar.userData;

      let amp = 0;
      if (this.isAudioPlaying && this.freqData) {
        const bin = (i * 2) % Math.max(1, this.freqData.length - 8);
        amp = ((this.freqData[bin + 2] || 0) / 255) * 1.25;
      } else if (this.synthLipSyncActive) {
        amp = this.speakEnergy * (0.55 + 0.45 * Math.sin(this.elapsed * 14 + phase));
      } else if (this.presenceState === "listening") {
        amp = this.smoothedMic * (0.65 + 0.45 * Math.sin(this.elapsed * 10 + phase));
      } else if (this.presenceState === "thinking") {
        amp = 0.25 + 0.35 * (0.5 + 0.5 * Math.sin(this.elapsed * 6.5 - phase * 1.4));
      } else {
        amp = 0.06 + 0.07 * (0.5 + 0.5 * Math.sin(this.elapsed * 2.2 + phase));
      }

      const scaleY = 0.45 + amp * 3.1;
      bar.scale.y = scaleY;
      const pushOut = radius + amp * 0.14;
      bar.position.x = Math.cos(angle) * pushOut;
      bar.position.y = Math.sin(angle) * pushOut;
    }

    // Orbiting neural particle cloud
    if (this.particleCloud) {
      this.particleCloud.rotation.y += dt * 0.11 * this.curRingSpeed;
      this.particleCloud.rotation.x = Math.sin(this.elapsed * 0.35) * 0.08;
      const pScale = 1 + this.speakEnergy * 0.055 + this.smoothedMic * 0.04;
      this.particleCloud.scale.setScalar(pScale);
      this.particleMat.opacity = 0.52 + this.speakEnergy * 0.32 + this.smoothedMic * 0.2;
    }
  }

  dispose() {
    if (this.rafId) cancelAnimationFrame(this.rafId);
    window.removeEventListener("resize", this._onResizeBound);
    if (this._resizeObserver) this._resizeObserver.disconnect();
    this.stopSpeaking();
    if (this.renderer) {
      this.renderer.dispose();
    }
  }
}
