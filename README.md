# Maya 3D AI — Interactive 3D Companion & English / Sinhala / Singlish Tutor

**Maya 3D AI** is a 100% free, zero-build-step static web application designed for GitHub Pages. It features a real-time 3D lip-synced female avatar powered by **Three.js (`r186`)**, **TalkingHead (`v1.8`)**, **HeadAudio AudioWorklet** + a **universal multi-band Web Audio `AnalyserNode` lip-sync engine**, and the **Google Gemini API** (multimodal audio/text chat + neural female TTS with automatic browser voice fallback).

---

## Features

- **Real 3D Lip-Synced Female Avatar**
  - Local open-source `.glb` models (`./avatars/maya.glb` default & `./avatars/avaturn.glb` optional) with ARKit & Oculus viseme blendshapes — zero dependency on Ready Player Me.
  - Upload your own local `.glb` avatar directly in Settings.
  - Studio lighting, portrait / upper-body video-call camera framing, natural breathing, eye blinking, listening eye contact, and dynamic facial expressions (`happy`, `smile`, `neutral`, `thinking`).
- **Universal Audio-Driven Lip-Sync (Sinhala, English & Singlish)**
  - Uses `met4citizen/HeadAudio` AudioWorklet when supported alongside a smooth real-time Web Audio `AnalyserNode` multi-band formant-to-viseme engine (`jawOpen`, `mouthOpen`, `viseme_aa`, `viseme_O`, `viseme_E`, `viseme_I`, `viseme_U`, `viseme_PP`, `viseme_SS`) so Maya's lips move naturally across every Sinhala, English, and Singlish syllable.
- **Hands-Free Live Call Mode (VAD Auto-Listen) & Manual Mic**
  - Toggle **Live Call** next to the mic button for true hands-free conversation using Web Audio API `AnalyserNode` Voice Activity Detection (auto-calibrates ambient noise, ignores noise spikes `< 400ms`, auto-sends after `~1.5s` silence, pauses while Maya speaks to prevent echo, and auto-resumes `~400ms` after she finishes).
  - Manual Tap-to-Start/Stop **or** Hold-to-Talk microphone capture (`MediaRecorder` auto-detecting `audio/webm;codecs=opus` or `audio/mp4` for desktop, Android Chrome, and iOS Safari) when Live Mode is OFF.
  - Sends recorded audio directly to `gemini-3.5-flash-lite` (customizable anytime in Settings) so you can speak naturally in English, සිංහල, or mixed Singlish.
  - One-tap **Interrupt / Stop Speaking** while Maya is talking.
- **User Webcam + Facial Expression Awareness (Multimodal Vision)**
  - Toggle your webcam from the top bar to show a sleek, draggable mirrored Picture-in-Picture (PiP) preview.
  - Automatically attaches a lightweight JPEG frame (max width `512px`, quality `0.7`) to each voice or text turn so Maya subtly notices your expressions, mood, or objects shown to the camera like a real video call friend/teacher.
- **4 Conversation Persona Modes**
  1. **👩‍🏫 English Teacher (Sinhala Tips)** — Natural spoken English replies + floating Grammar Tip card with simple Sinhala explanations (`සිංහල පැහැදිලි කිරීම`).
  2. **💬 English Friend** — Casual, encouraging spoken English practice.
  3. **🇱🇰 Singlish Buddy** — Natural Sri Lankan companion mixing Sinhala and English smoothly.
  4. **🎯 Roleplay Practice** — Instant presets: *Job Interview*, *Office Meeting*, *Coffee Shop*, *Travel/Airport*, and *Daily Small Talk*.
- **Natural Female Voice Output**
  - Uses your single free Gemini API key with `gemini-3.8-flash-tts` (automatic fallback to `gemini-2.5-flash-tts` / `gemini-2.5-flash-preview-tts`) and selectable female voices (`Kore`, `Aoede`, `Leda`, `Zephyr`).
  - Decodes raw 24kHz 16-bit mono PCM (`audio/L16`) or WAV natively into Web Audio.
  - Automatic fallback to **Unlimited Browser Voice** (`speechSynthesis`, preferring Microsoft Edge *Thilini* for Sinhala and *Aria / Jenny* for English).
- **Zero-Setup Hybrid Access & Security**
  - Zero hardcoded `AIza...` API keys anywhere in the codebase.
  - Configure `DEFAULT_PROXY_URL` at the top of `js/gemini.js` with your free Cloudflare Worker URL to enable zero-setup **Free Demo Mode** (with daily turn badge) for new visitors, while anyone who saves their own free Gemini API key in Settings automatically switches to direct unlimited personal usage.

---

## Quick Start (Local)

ES modules require an HTTP server (browsers block `importmap` over `file://`). Run any static server from the project root:

```bash
# Using Python 3
python -m http.server 8080

# OR using Node.js
npx serve . -p 8080
```

Then open **http://localhost:8080** in Chrome, Edge, or Safari:

1. Click **Add Free API Key** (or the gear ⚙️ icon in the top-right).
2. Get a free Google Gemini API key from [Google AI Studio](https://aistudio.google.com/apikey).
3. Paste the key and click **Save & Apply**.
4. Tap or hold the microphone button (or type below) and speak in English, Sinhala, or Singlish!

> Tip: Click **Try Voice Demo** to test Maya's 3D lip-sync and voice immediately even before adding an API key.

---

## Deploying to GitHub Pages (100% Free)

1. Push this repository to GitHub (including `./avatars/maya.glb` and `./avatars/avaturn.glb`).
2. Go to **Repository Settings → Pages**.
3. Under **Build and deployment**, select **Source: Deploy from a branch**, pick `main` and `/ (root)`, and click **Save**.
4. Wait ~1 minute and open `https://<your-username>.github.io/<repo-name>/`.

---

## Optional: Cloudflare Worker Proxy (For Public Sharing)

To share Maya publicly without asking visitors for an API key, deploy a minimal Cloudflare Worker that injects your `GEMINI_API_KEY` secret and forwards `/v1beta/...` requests to `https://generativelanguage.googleapis.com`, then paste your Worker URL into **Settings → Optional Cloudflare Worker Proxy URL**.

---

## Project Structure

```text
maya-3d-ai-tutor/
├── index.html          # App shell, importmap (Three.js r186 + TalkingHead v1.8 + HeadAudio)
├── css/
│   └── styles.css      # Dark glassmorphism mobile-first video-call UI
├── js/
│   ├── app.js          # Main UI, MediaRecorder, modes, chat drawer, settings
│   ├── avatar3d.js     # TalkingHead 3D stage + HeadAudio & Multi-Band Analyser lip-sync
│   └── gemini.js       # Gemini JSON chat pipeline, Gemini TTS PCM decoder & browser fallback
├── avatars/
│   ├── maya.glb        # Default 3D female studio avatar (open-source brunette.glb)
│   └── avaturn.glb     # Secondary selectable 3D female avatar
├── .gitignore
└── README.md
```
