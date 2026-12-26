/**
 * Maya 3D AI — Gemini Multimodal Brain (Audio/Text -> Structured JSON)
 * + Gemini Neural TTS (gemini-3.8-flash-tts -> gemini-2.5-flash-tts -> preview fallback)
 * + Raw 24kHz 16-bit PCM / WAV Web Audio Decoder
 * + Browser speechSynthesis Fallback (Microsoft Thilini / Aria / Jenny)
 */

const GEMINI_DIRECT_BASE = "https://generativelanguage.googleapis.com";

/**
 * Optional Zero-Setup Default Proxy URL (e.g. your free Cloudflare Worker URL):
 * Paste your worker URL below (e.g. "https://maya-proxy.your-name.workers.dev")
 * so new visitors can try Maya immediately in "Free Demo Mode" without an API key.
 * Leave empty ("") until your proxy is deployed.
 * IMPORTANT: Never hardcode any raw AIza... Gemini API key here.
 */
export const DEFAULT_PROXY_URL = "";
export const DEFAULT_DAILY_DEMO_LIMIT = 20;

export const DEFAULT_CHAT_MODEL = "gemini-3.5-flash-lite";
const TTS_MODEL_CASCADE = [
  "gemini-3.8-flash-tts",
  "gemini-2.5-flash-tts",
  "gemini-2.5-flash-preview-tts",
];

/**
 * Determine active API routing mode:
 * 1. Personal Gemini API Key in Settings -> Direct Google API (Unlimited personal usage)
 * 2. Custom Proxy URL (Settings) or DEFAULT_PROXY_URL -> Free Demo Mode via Proxy
 * 3. Neither configured -> Unconfigured (onboarding prompt)
 */
export function resolveApiRoute({ apiKey = "", proxyUrl = "" } = {}) {
  const cleanKey = (apiKey || "").trim();
  const cleanCustomProxy = (proxyUrl || "").trim().replace(/\/+$/, "");
  const cleanDefaultProxy = (DEFAULT_PROXY_URL || "").trim().replace(/\/+$/, "");

  if (cleanKey) {
    return {
      mode: "personal",
      apiKey: cleanKey,
      proxyUrl: "",
      isDemo: false,
    };
  }

  const activeProxy = cleanCustomProxy || cleanDefaultProxy;
  if (activeProxy) {
    return {
      mode: "proxy",
      apiKey: "",
      proxyUrl: activeProxy,
      isDemo: true,
      usingDefaultProxy: !cleanCustomProxy && Boolean(cleanDefaultProxy),
    };
  }

  return {
    mode: "none",
    apiKey: "",
    proxyUrl: "",
    isDemo: false,
  };
}

export const MODE_META = {
  teacher: {
    label: "English Teacher (Sinhala Tips)",
    short: "English Teacher",
  },
  friend: {
    label: "English Friend",
    short: "English Friend",
  },
  singlish: {
    label: "Singlish Buddy",
    short: "Singlish Buddy",
  },
  roleplay: {
    label: "Roleplay Practice",
    short: "Roleplay",
  },
};

const RESPONSE_SCHEMA = {
  type: "OBJECT",
  properties: {
    userTranscript: {
      type: "STRING",
      description:
        "Accurate verbatim transcription of what the user said or typed, preserving English, Sinhala script, or natural Singlish.",
    },
    replySpoken: {
      type: "STRING",
      description:
        "Maya's concise, natural spoken conversational reply (2 to 3 sentences max). Plain spoken text ONLY — zero markdown, zero asterisks, zero bullet points, zero emojis.",
    },
    grammarTip: {
      type: "OBJECT",
      nullable: true,
      description:
        "Optional grammar or phrasing improvement tip in Teacher or Roleplay mode when helpful. Null otherwise.",
      properties: {
        original: { type: "STRING" },
        betterEnglish: { type: "STRING" },
        sinhalaNote: { type: "STRING" },
      },
      required: ["original", "betterEnglish", "sinhalaNote"],
    },
    mood: {
      type: "STRING",
      enum: ["happy", "smile", "neutral", "thinking"],
      description: "Facial expression mood for Maya's 3D avatar.",
    },
  },
  required: ["userTranscript", "replySpoken", "mood"],
};

function buildEndpoint(model, { apiKey, proxyUrl }) {
  const cleanModel = (model || DEFAULT_CHAT_MODEL).trim().replace(/^models\//i, "");
  const route = resolveApiRoute({ apiKey, proxyUrl });
  if (route.mode === "personal") {
    return `${GEMINI_DIRECT_BASE}/v1beta/models/${cleanModel}:generateContent?key=${encodeURIComponent(
      route.apiKey
    )}`;
  }
  if (route.mode === "proxy") {
    return `${route.proxyUrl}/v1beta/models/${cleanModel}:generateContent`;
  }
  return `${GEMINI_DIRECT_BASE}/v1beta/models/${cleanModel}:generateContent`;
}

function buildSystemInstruction(mode, scenario, { hasWebcamFrame = false } = {}) {
  const visionGuidance = hasWebcamFrame
    ? `

VIDEO CALL VISION AWARENESS:
- A live webcam snapshot of the user is attached with this turn.
- Subtly notice their facial expression, energy, posture, or any object they intentionally show to the camera (e.g., smiling, looking tired, looking confused, holding something up) and respond naturally like a warm friend or teacher on a real video call ONLY when genuinely relevant.
- Do NOT say "in the image" or mechanically describe their appearance/room on every turn; keep reactions natural, subtle, and conversational.`
    : "";

  const sharedRules = `
You are Maya, a warm, lifelike 3D female AI companion and language tutor for Sri Lankan and international learners.
The user may speak or type freely in English, Sinhala (සිංහල), or mixed Singlish (e.g., "මට office meeting එකකදී polite විදිහට කතා කරන හැටි කියලා දෙන්න") at any time with ZERO language switching.
Always understand their exact intent regardless of language mix.${visionGuidance}

STRICT OUTPUT RULES (JSON ONLY):
- "userTranscript": Accurately transcribe what the user said (or echo their typed text cleanly). Preserve natural Sinhala script or Singlish if they spoke Sinhala/Singlish.
- "replySpoken": 2 to 3 concise, natural spoken sentences optimized for text-to-speech. NEVER use markdown, asterisks, bullet points, numbered lists, emojis, or stage directions.
- "mood": Choose one of "happy", "smile", "neutral", or "thinking" matching the emotional tone of your reply.
`.trim();

  if (mode === "teacher") {
    return `${sharedRules}

ACTIVE MODE: English Teacher (with Sinhala Tips)
- Speak your "replySpoken" in clear, warm, natural spoken English (2 to 3 concise sentences). Encourage the learner and keep the conversation flowing with a friendly question.
- If the user made any English grammar, tense, preposition, or phrasing mistake — OR if they asked in Sinhala/Singlish how to say something politely/naturally in English — populate "grammarTip" with:
  * "original": the user's original phrase or request
  * "betterEnglish": the natural, polished English sentence they can use
  * "sinhalaNote": a brief, clear, friendly explanation in simple Sinhala (සිංහල) explaining why the better English sounds natural.
- If their English was already completely natural and no tip is needed, set "grammarTip" to null.`;
  }

  if (mode === "friend") {
    return `${sharedRules}

ACTIVE MODE: English Friend
- Be a warm, casual, encouraging English-speaking friend.
- Reply in natural, everyday spoken English (2 to 3 sentences) with genuine curiosity and a relaxed follow-up question.
- Even if the user speaks in Sinhala or Singlish, understand them completely and respond warmly in easy-to-follow spoken English.
- Always set "grammarTip" to null so the chat feels pressure-free.`;
  }

  if (mode === "singlish") {
    return `${sharedRules}

ACTIVE MODE: Singlish Buddy (Sri Lankan Companion)
- Speak naturally like a warm, friendly Sri Lankan companion smoothly blending everyday Sinhala (in Sinhala script) and common English words — authentic Colombo/Sri Lankan Singlish (not stiff textbook Sinhala).
- Match the user's vibe (more Sinhala or more English as they do). Keep "replySpoken" to 2 to 3 natural spoken sentences that sound great read aloud.
- Always set "grammarTip" to null.`;
  }

  // Roleplay mode
  return `${sharedRules}

ACTIVE MODE: Roleplay Practice — Scenario: "${scenario || "Job Interview"}"
- Stay naturally in character as the realistic counterpart for this scenario (e.g., interviewer, colleague, barista, airline agent, or friendly acquaintance).
- Reply in 2 to 3 realistic, natural spoken English sentences and prompt the user's next turn in the roleplay.
- If the user makes an English mistake or could sound noticeably more natural/polite in this "${scenario || "Job Interview"}" situation (or asks in Sinhala how to say it), provide a helpful "grammarTip" with "original", "betterEnglish", and a short simple "sinhalaNote". Otherwise set "grammarTip" to null.`;
}

/**
 * Send audio (base64 inlineData), optional webcam frame (image/jpeg inlineData),
 * or text turn to Gemini (default: gemini-3.5-flash-lite) and receive structured JSON.
 */
export async function sendTurnToGemini({
  apiKey,
  proxyUrl,
  chatModel = DEFAULT_CHAT_MODEL,
  mode = "teacher",
  scenario = "Job Interview",
  history = [],
  text = null,
  audioBase64 = null,
  audioMimeType = "audio/webm",
  imageBase64 = null,
  imageMimeType = "image/jpeg",
}) {
  const route = resolveApiRoute({ apiKey, proxyUrl });
  if (route.mode === "none") {
    throw new Error(
      "Add your free Gemini API key in Settings (or connect a Cloudflare Worker proxy) to talk with Maya."
    );
  }

  const contents = [];

  // Include recent conversation memory (last 10 turns)
  for (const turn of history.slice(-10)) {
    contents.push({
      role: turn.role === "model" ? "model" : "user",
      parts: [{ text: turn.text }],
    });
  }

  // Build current user turn parts
  const userParts = [];
  if (imageBase64) {
    userParts.push({
      inlineData: {
        mimeType: imageMimeType || "image/jpeg",
        data: imageBase64,
      },
    });
  }
  if (audioBase64) {
    // Strip codec parameters if any (e.g. "audio/webm;codecs=opus" -> "audio/webm")
    const cleanMime = (audioMimeType || "audio/webm").split(";")[0].trim();
    userParts.push({
      inlineData: {
        mimeType: cleanMime,
        data: audioBase64,
      },
    });
    userParts.push({
      text: "Listen carefully to the user's voice message (which may be English, Sinhala, or mixed Singlish), transcribe it accurately in userTranscript, and reply according to the system instructions.",
    });
  } else if (text) {
    userParts.push({ text });
  } else {
    throw new Error("No text or audio input provided.");
  }

  contents.push({ role: "user", parts: userParts });

  const body = {
    systemInstruction: {
      parts: [
        {
          text: buildSystemInstruction(mode, scenario, {
            hasWebcamFrame: Boolean(imageBase64),
          }),
        },
      ],
    },
    contents,
    generationConfig: {
      temperature: 0.75,
      responseMimeType: "application/json",
      responseSchema: RESPONSE_SCHEMA,
    },
  };

  const activeModel = (chatModel || DEFAULT_CHAT_MODEL).trim() || DEFAULT_CHAT_MODEL;
  const url = buildEndpoint(activeModel, { apiKey, proxyUrl });
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    let msg = `Gemini API error (${res.status})`;
    try {
      const parsed = JSON.parse(errText);
      if (parsed?.error?.message) msg = parsed.error.message;
    } catch (_) {}
    if (res.status === 429) {
      msg = route.isDemo
        ? "Daily Free Demo limit reached. Add your own free Gemini API key in Settings for unlimited access!"
        : "Free Gemini API rate limit reached. Wait a few seconds and try again.";
    } else if (res.status === 404) {
      msg = `Model "${activeModel}" not found or unavailable. You can update the Model Name in Settings. (${msg})`;
    } else if (res.status === 400 || res.status === 403) {
      msg = `API error: ${msg}`;
    }
    throw new Error(msg);
  }

  // Optional proxy header reporting remaining demo turns
  const headerRemaining =
    res.headers.get("X-Demo-Remaining") ?? res.headers.get("X-RateLimit-Remaining");
  const serverDemoRemaining =
    headerRemaining !== null && !Number.isNaN(Number(headerRemaining))
      ? Math.max(0, parseInt(headerRemaining, 10))
      : null;

  const data = await res.json();
  const parts = data?.candidates?.[0]?.content?.parts || [];
  const textPart = parts.find((p) => p?.text && !p.thought) || parts.find((p) => p?.text);
  const rawText = textPart?.text;
  if (!rawText) {
    throw new Error("Maya received an empty response from Gemini. Please try again.");
  }

  const parsed = safeParseJson(rawText);

  const validMoods = ["happy", "smile", "neutral", "thinking"];
  const mood = validMoods.includes(parsed.mood) ? parsed.mood : "smile";

  let grammarTip = null;
  if (
    parsed.grammarTip &&
    typeof parsed.grammarTip === "object" &&
    parsed.grammarTip.betterEnglish
  ) {
    grammarTip = {
      original: String(parsed.grammarTip.original || "").trim(),
      betterEnglish: String(parsed.grammarTip.betterEnglish || "").trim(),
      sinhalaNote: String(parsed.grammarTip.sinhalaNote || "").trim(),
    };
  }

  return {
    userTranscript: String(parsed.userTranscript || text || "(Voice message)").trim(),
    replySpoken: cleanSpokenText(String(parsed.replySpoken || "")),
    grammarTip,
    mood,
    routeMode: route.mode,
    serverDemoRemaining,
  };
}

function safeParseJson(raw) {
  try {
    return JSON.parse(raw);
  } catch (_) {
    // Strip markdown code fences if a model accidentally wraps JSON
    const cleaned = raw
      .replace(/^```(?:json)?\s*/i, "")
      .replace(/\s*```$/i, "")
      .trim();
    return JSON.parse(cleaned);
  }
}

function cleanSpokenText(str) {
  return str
    .replace(/[*_`#]+/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Synthesize Maya's natural female voice using Gemini TTS
 * Cascades: gemini-3.8-flash-tts -> gemini-2.5-flash-tts -> gemini-2.5-flash-preview-tts
 * Returns a decoded Web Audio AudioBuffer ready for real-time 3D lip-sync playback.
 */
export async function synthesizeGeminiTTS({
  text,
  apiKey,
  proxyUrl,
  voiceName = "Kore",
  audioCtx,
}) {
  const route = resolveApiRoute({ apiKey, proxyUrl });
  if (route.mode === "none") {
    const err = new Error("No Gemini API key or proxy configured.");
    err.fallbackRecommended = true;
    throw err;
  }

  const payload = {
    contents: [
      {
        role: "user",
        parts: [{ text }],
      },
    ],
    generationConfig: {
      responseModalities: ["AUDIO"],
      speechConfig: {
        voiceConfig: {
          prebuiltVoiceConfig: {
            voiceName,
          },
        },
      },
    },
  };

  let lastError = null;
  let quotaHit = false;

  for (const model of TTS_MODEL_CASCADE) {
    const url = buildEndpoint(model, { apiKey, proxyUrl });
    try {
      const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      if (!res.ok) {
        const errBody = await res.text().catch(() => "");
        if (res.status === 429) {
          quotaHit = true;
          lastError = new Error("Gemini TTS free quota reached — switching to browser voice.");
          continue;
        }
        // 404 or unsupported model -> cascade cleanly to next TTS model
        lastError = new Error(`TTS model ${model} returned ${res.status}: ${errBody.slice(0, 140)}`);
        continue;
      }

      const data = await res.json();
      const parts = data?.candidates?.[0]?.content?.parts || [];
      const audioPart = parts.find((p) => p?.inlineData?.data);
      if (!audioPart) {
        lastError = new Error(`TTS model ${model} returned no audio payload.`);
        continue;
      }

      const { data: base64Data, mimeType = "audio/L16;codec=pcm;rate=24000" } =
        audioPart.inlineData;

      const audioBuffer = await decodeAudioPayload(base64Data, mimeType, audioCtx);
      return { audioBuffer, model };
    } catch (err) {
      lastError = err;
    }
  }

  const finalErr = lastError || new Error("Gemini TTS unavailable.");
  finalErr.fallbackRecommended = true;
  finalErr.quotaHit = quotaHit;
  throw finalErr;
}

/**
 * Decode Gemini TTS base64 audio payload into Web Audio AudioBuffer.
 * Supports:
 * - Raw 24kHz (or arbitrary rate) 16-bit signed mono little-endian PCM (audio/L16, audio/pcm)
 * - Container formats (WAV / RIFF, MP3, OGG, MP4) via AudioContext.decodeAudioData
 */
export async function decodeAudioPayload(base64Data, mimeType, audioCtx) {
  const bytes = base64ToUint8Array(base64Data);
  const lowerMime = (mimeType || "").toLowerCase();

  const isRiffWav =
    bytes.length >= 4 &&
    bytes[0] === 0x52 && // R
    bytes[1] === 0x49 && // I
    bytes[2] === 0x46 && // F
    bytes[3] === 0x46;   // F

  const isContainerAudio =
    isRiffWav ||
    lowerMime.includes("wav") ||
    lowerMime.includes("mpeg") ||
    lowerMime.includes("mp3") ||
    lowerMime.includes("ogg") ||
    lowerMime.includes("webm") ||
    lowerMime.includes("mp4");

  if (isContainerAudio) {
    try {
      const arrayBuf = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
      return await audioCtx.decodeAudioData(arrayBuf);
    } catch (decodeErr) {
      console.warn("[Maya TTS] Container decode failed, trying raw PCM decode:", decodeErr);
    }
  }

  // Parse sample rate from MIME type (e.g., "audio/L16;codec=pcm;rate=24000")
  const rateMatch = lowerMime.match(/rate=(\d+)/);
  const sampleRate = rateMatch ? parseInt(rateMatch[1], 10) : 24000;

  // Convert 16-bit signed little-endian mono PCM -> Float32Array
  const numSamples = Math.floor(bytes.byteLength / 2);
  const floatData = new Float32Array(numSamples);
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);

  for (let i = 0; i < numSamples; i++) {
    const int16 = view.getInt16(i * 2, true);
    floatData[i] = int16 / 32768;
  }

  const audioBuffer = audioCtx.createBuffer(1, numSamples, sampleRate);
  audioBuffer.copyToChannel(floatData, 0);
  return audioBuffer;
}

function base64ToUint8Array(base64) {
  const binaryString = atob(base64);
  const len = binaryString.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binaryString.charCodeAt(i);
  }
  return bytes;
}

/**
 * Browser speechSynthesis fallback (Unlimited & Free)
 * Prefers Microsoft Edge "Thilini" for Sinhala and "Aria"/"Jenny" for English.
 */
export function speakWithBrowserTTS(
  text,
  { rate = 1.0, onStart = null, onBoundary = null, onEnd = null } = {}
) {
  return new Promise((resolve) => {
    if (!("speechSynthesis" in window)) {
      if (onEnd) onEnd();
      resolve();
      return;
    }

    window.speechSynthesis.cancel();

    const utterance = new SpeechSynthesisUtterance(text);
    utterance.rate = Math.min(1.4, Math.max(0.7, Number(rate) || 1.0));
    utterance.pitch = 1.04;

    const voices = window.speechSynthesis.getVoices() || [];
    const hasSinhala = /[\u0D80-\u0DFF]/.test(text);
    const chosenVoice = pickBestFemaleVoice(voices, hasSinhala);

    if (chosenVoice) {
      utterance.voice = chosenVoice;
      utterance.lang = chosenVoice.lang;
    } else {
      utterance.lang = hasSinhala ? "si-LK" : "en-US";
    }

    let finished = false;
    const finish = () => {
      if (finished) return;
      finished = true;
      if (onEnd) onEnd();
      resolve();
    };

    utterance.onstart = () => {
      if (onStart) onStart();
    };
    utterance.onboundary = () => {
      if (onBoundary) onBoundary();
    };
    utterance.onend = finish;
    utterance.onerror = finish;

    // Chrome/Edge occasionally fail to fire onstart immediately; trigger start safely
    window.speechSynthesis.speak(utterance);
    if (onStart) onStart();
  });
}

export function cancelBrowserTTS() {
  if ("speechSynthesis" in window) {
    window.speechSynthesis.cancel();
  }
}

function pickBestFemaleVoice(voices, preferSinhala) {
  if (!voices.length) return null;

  if (preferSinhala) {
    const thilini = voices.find((v) => /thilini/i.test(v.name));
    if (thilini) return thilini;
    const anySinhala = voices.find(
      (v) => /^si\b/i.test(v.lang) || /sinhala/i.test(v.name)
    );
    if (anySinhala) return anySinhala;
  }

  const preferredEnglishNames = [
    /microsoft\s+aria/i,
    /microsoft\s+jenny/i,
    /microsoft\s+ava/i,
    /microsoft\s+emma/i,
    /microsoft\s+zira/i,
    /google\s+us\s+english/i,
    /google\s+uk\s+english\s+female/i,
    /samantha/i,
    /karen/i,
    /victoria/i,
    /moira/i,
    /female/i,
  ];

  for (const rx of preferredEnglishNames) {
    const match = voices.find((v) => rx.test(v.name));
    if (match) return match;
  }

  return voices.find((v) => /^en/i.test(v.lang)) || voices[0];
}
