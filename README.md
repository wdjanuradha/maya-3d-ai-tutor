# MAYA // AI CORE — 3D Holographic AI Mastermind & Language Tutor

**MAYA // AI CORE** is a 100% free, zero-build-step static web application built for GitHub Pages. It pairs an instant-booting (<0.5s), 60fps procedural **3D Holographic Digital AI Mastermind Head** (pure **Three.js** + custom GLSL scanline/Fresnel shaders) with an **ultra-low-latency SSE streaming Gemini conversation engine** supporting English, සිංහල (Sinhala), and Singlish.

---

## Key Features

- **Procedural 3D Holographic Digital AI Head (`js/hologramHead.js`)**
  - Zero `.glb` downloads and zero heavy avatar runtimes — boots in under **0.5 seconds** at locked 60fps on desktop and mobile.
  - Sculpted translucent holographic head & bust with custom GLSL horizontal scanlines, Fresnel edge glow (`#00f0ff` electric cyan & `#2563eb` neon blue), glowing wireframe overlay, and orbiting neural particle cloud.
  - Expressive digital eyes with natural periodic blinking, subtle gaze drift, and speaking brightness surge.
  - Audio-reactive **13-bar holographic mouth waveform matrix + articulated lower jaw** + **48-bar circular audio equalizer halo** + concentric gyroscopic data rings.
  - **Dynamic AI State Visuals:**
    - `Idle`: Calm cyan/blue holographic breathing and gentle floating bob.
    - `Listening`: Vibrant emerald/aqua pulse reacting live to microphone volume.
    - `Thinking`: Fast-spinning violet/cyan gyro rings + vertical laser scan beam sweeping across the face.
    - `Speaking`: Bright neon cyan energy surge tightly synced to voice amplitude and mouth articulation.
- **Ultra-Low-Latency Streaming Live Conversation (~1–1.5s first speech)**
  - **SSE Streaming (`:streamGenerateContent?alt=sse`)**: Streams replies chunk-by-chunk using a lightweight plain-text format (`[USER]:`, spoken reply, optional `[TIP]:`) with automatic fallback to `:generateContent` for non-SSE proxies.
  - **Sentence-by-Sentence Voice Pipelining**: Begins speaking Sentence 1 the exact millisecond it completes while Sentence 2 is still streaming.
  - **Tighter Live VAD & Low-Bitrate Capture**: Default **750ms** silence cutoff (configurable in Settings: Fast `650ms`, Snappy `750ms`, Balanced `850ms`, Relaxed `1200ms`), `24kbps` audio recording, and a crisp Web Audio sci-fi "acknowledge blip" the instant you finish speaking.
  - **Two Speed-Focused Voice Output Modes** (quick toggle in the top bar + Settings):
    1. **⚡ Turbo Live Voice (Default — ~0ms TTS delay)**: Browser `speechSynthesis` (auto-selecting Edge *Thilini* for Sinhala and *Aria / Jenny* for English) with syllable-synced holographic mouth envelopes.
    2. **🎙️ Studio AI Voice (Pipelined Gemini TTS)**: Fires parallel `gemini-3.8-flash-tts` (fallback `gemini-2.5-flash-tts`) requests per sentence into an ordered Web Audio playback queue driving live FFT mouth & halo visualization.
- **Lightweight Context & Multimodal Vision**
  - Keeps request history lean (last 6 turns) for minimal prompt latency.
  - Optional draggable **Webcam PiP** downscales snapshots to max `320px` width (`image/jpeg`, quality `0.6`) for near-zero-latency expression awareness.
- **4 Conversation Personas & Hybrid Access**
  - **English Teacher (Sinhala Tips)**, **English Friend**, **Singlish Buddy**, and **Roleplay Practice** (5 scenarios).
  - Supports both a personal Google Gemini API key (stored strictly in `localStorage`) and a Cloudflare Worker `DEFAULT_PROXY_URL`.

---

## Quick Start (Local)

```bash
python -m http.server 8080
```

Open **http://localhost:8080**, click **Try Voice Demo** to preview the 3D hologram immediately, or add your free Gemini API key from [Google AI Studio](https://aistudio.google.com/apikey) in Settings.

---

## Project Structure

```text
maya-3d-ai-tutor/
├── index.html          # App shell & lightweight Three.js importmap
├── css/
│   └── styles.css      # Holographic dark glassmorphism responsive UI
├── js/
│   ├── app.js          # Streaming UI, VAD Live Mode, SpeechPipeline, settings
│   ├── hologramHead.js # Procedural Three.js 3D Holographic AI Head & GLSL shaders
│   └── gemini.js       # SSE streaming Gemini client, parser & pipelined TTS
├── .gitignore
└── README.md
```
