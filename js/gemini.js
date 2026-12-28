/**
 * MAYA // AI CORE — Ultra-Low-Latency Streaming Gemini Multimodal Engine
 * - SSE Streaming (:streamGenerateContent?alt=sse) with real-time chunk & sentence pipelining
 * - Automatic non-streaming (:generateContent) fallback for proxies without SSE support
 * - Lightweight streaming text format ([USER]: / spoken reply / [TIP]:)
 * - Pipelined Gemini Neural TTS (gemini-3.8-flash-tts -> gemini-2.5-flash-tts -> preview)
 * - Turbo Live Browser speechSynthesis (auto-selecting Edge Thilini / Aria / Jenny)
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

function buildEndpoint(model, { apiKey, proxyUrl }, { stream = false } = {}) {
  const cleanModel = (model || DEFAULT_CHAT_MODEL).trim().replace(/^models\//i, "");
  const route = resolveApiRoute({ apiKey, proxyUrl });
  const action = stream ? "streamGenerateContent" : "generateContent";
  const sseParam = stream ? "alt=sse" : "";

  if (route.mode === "personal") {
    const query = sseParam
      ? `${sseParam}&key=${encodeURIComponent(route.apiKey)}`
      : `key=${encodeURIComponent(route.apiKey)}`;
    return `${GEMINI_DIRECT_BASE}/v1beta/models/${cleanModel}:${action}?${query}`;
  }
  if (route.mode === "proxy") {
    const query = sseParam ? `?${sseParam}` : "";
    return `${route.proxyUrl}/v1beta/models/${cleanModel}:${action}${query}`;
  }
  const query = sseParam ? `?${sseParam}` : "";
  return `${GEMINI_DIRECT_BASE}/v1beta/models/${cleanModel}:${action}${query}`;
}

function buildStreamingSystemInstruction(
  mode,
  scenario,
  { hasAudio = false, hasWebcamFrame = false, isLiveMode = false } = {}
) {
  const visionGuidance = hasWebcamFrame
    ? `
VISION AWARENESS:
- A live webcam snapshot of the user is attached. Subtly notice their expression, mood, or any object shown ONLY when relevant. Do not describe the room or say "in the image".`
    : "";

  const lengthRule = isLiveMode
    ? "Keep your spoken reply ultra-snappy: 1 to 2 short, punchy conversational sentences so live voice replies feel instant."
    : "Keep your spoken reply natural and concise: 1 to 2 short conversational sentences.";

  const userLineRule = hasAudio
    ? `- LINE 1 (REQUIRED for audio input): Output exactly "[USER]: <short accurate transcript of what the user said, preserving English, Sinhala script, or natural Singlish>" followed by a newline.`
    : `- Do NOT output a [USER]: line since the user typed text.`;

  const tipRule =
    mode === "teacher" || mode === "roleplay"
      ? `- OPTIONAL FINAL LINE (ONLY if the user made an English grammar/phrasing mistake OR asked in Sinhala/Singlish how to say something politely/naturally in English): On a new line at the very end, output:
[TIP]: <short corrected natural English sentence> | <brief friendly explanation in simple Sinhala script>
If no correction is needed, omit the [TIP]: line completely.`
      : `- NEVER output a [TIP]: line in this mode.`;

  const sharedRules = `You are MAYA, a sharp, warm, futuristic holographic AI companion and language tutor for Sri Lankan and international learners.
The user may speak or type freely in English, Sinhala (සිංහල), or mixed Singlish at any time with ZERO language switching. Always understand their exact intent.${visionGuidance}

STRICT STREAMING OUTPUT FORMAT (PLAIN TEXT ONLY — NO JSON, NO MARKDOWN, NO ASTERISKS, NO BULLETS, NO EMOJIS):
${userLineRule}
- NEXT: Write your natural spoken reply directly. ${lengthRule}
${tipRule}`;

  if (mode === "teacher") {
    return `${sharedRules}

ACTIVE MODE: English Teacher (with Sinhala Tips)
- Speak your reply in clear, warm, natural spoken English and keep the conversation flowing with a brief encouraging question.
- Provide the optional [TIP]: line whenever a grammar/phrasing upgrade or Sinhala-to-English tip helps.`;
  }

  if (mode === "friend") {
    return `${sharedRules}

ACTIVE MODE: English Friend
- Be a warm, casual, encouraging English-speaking friend.
- Reply in natural everyday spoken English even if the user speaks Sinhala or Singlish. Keep it relaxed and engaging.`;
  }

  if (mode === "singlish") {
    return `${sharedRules}

ACTIVE MODE: Singlish Buddy (Sri Lankan Companion)
- Speak naturally like a friendly Sri Lankan companion smoothly blending everyday Sinhala (in Sinhala script) and common English words — authentic Colombo/Sri Lankan Singlish (not stiff textbook Sinhala).
- Match the user's vibe and keep sentences punchy for fast voice playback.`;
  }

  // Roleplay mode
  return `${sharedRules}

ACTIVE MODE: Roleplay Practice — Scenario: "${scenario || "Job Interview"}"
- Stay naturally in character as the realistic counterpart (interviewer, colleague, barista, airline agent, or acquaintance).
- Reply in natural spoken English and prompt the user's next turn.
- Add the optional [TIP]: line only when a noticeably better English phrasing helps for this scenario.`;
}

/**
 * Incremental parser for the lightweight streaming format:
 *   [USER]: <optional transcript>
 *   <spoken reply sentences...>
 *   [TIP]: <better English> | <brief Sinhala note>
 *
 * Emits:
 * - onUserTranscript(transcript) as soon as Line 1 finishes
 * - onPartialReply(fullSpokenSoFar) on every chunk for instant live subtitles
 * - onSentence(sentence) the exact millisecond a sentence completes
 * - onGrammarTip(tipObj) when [TIP]: finishes
 */
class StreamTurnParser {
  constructor({
    expectUserLine = false,
    fallbackUserText = "",
    onUserTranscript = null,
    onPartialReply = null,
    onSentence = null,
    onGrammarTip = null,
  } = {}) {
    this.expectUserLine = expectUserLine;
    this.userLineResolved = !expectUserLine;
    this.userTranscript = fallbackUserText || "";
    this.onUserTranscript = onUserTranscript;
    this.onPartialReply = onPartialReply;
    this.onSentence = onSentence;
    this.onGrammarTip = onGrammarTip;

    this.pending = "";
    this.spokenBuffer = "";
    this.spokenRaw = "";
    this.spokenFull = "";
    this.inTipSection = false;
    this.tipRaw = "";
    this.grammarTip = null;
  }

  push(chunk) {
    if (!chunk) return;
    this.pending += chunk;

    // Phase 1: Resolve optional [USER]: line first
    if (!this.userLineResolved) {
      const nlIdx = this.pending.indexOf("\n");
      const trimmedStart = this.pending.trimStart();

      if (nlIdx !== -1) {
        const firstLine = this.pending.slice(0, nlIdx).trim();
        const userMatch = firstLine.match(/^\[USER\]\s*:\s*(.*)$/i);
        if (userMatch) {
          this.userTranscript = userMatch[1].trim() || "(Voice message)";
          this.pending = this.pending.slice(nlIdx + 1).replace(/^\s+/, "");
          this.userLineResolved = true;
          if (this.onUserTranscript) this.onUserTranscript(this.userTranscript);
        } else {
          // Model skipped [USER]: header -> treat everything as spoken reply
          this.userLineResolved = true;
          if (this.onUserTranscript && !this.userTranscript) {
            this.userTranscript = "(Voice message)";
            this.onUserTranscript(this.userTranscript);
          }
        }
      } else if (
        trimmedStart.length >= 8 &&
        !/^\[u(?:s(?:e(?:r(?:\](?:\s*:)?)?)?)?)?$/i.test(trimmedStart.slice(0, 8)) &&
        !/^\[USER\]\s*:/i.test(trimmedStart)
      ) {
        // Definitely not starting with [USER]: -> proceed immediately without waiting
        this.userLineResolved = true;
        if (this.onUserTranscript && !this.userTranscript) {
          this.userTranscript = "(Voice message)";
          this.onUserTranscript(this.userTranscript);
        }
      } else {
        // Wait for more bytes of line 1
        return;
      }
    }

    // Phase 2: If already inside [TIP]: block, accumulate silently
    if (this.inTipSection) {
      this.tipRaw += this.pending;
      this.pending = "";
      return;
    }

    // Phase 3: Check for [TIP]: marker in pending text
    const tipIdx = this.pending.search(/\[TIP\]\s*:/i);
    if (tipIdx !== -1) {
      const beforeTip = this.pending.slice(0, tipIdx);
      const afterTip = this.pending.slice(tipIdx).replace(/^\[TIP\]\s*:/i, "");
      this.pending = "";
      this.inTipSection = true;
      this.tipRaw += afterTip;
      this._consumeSpoken(beforeTip, true);
      return;
    }

    // Hold back a potential partial "[TIP]:" prefix at the very end of the chunk
    // so "[TIP]" never flashes into subtitles or speech
    const guardMatch = this.pending.match(/(\[(?:T(?:I(?:P(?:\]\s*:?)?)?)?)?)$/i);
    let safeText = this.pending;
    if (guardMatch) {
      safeText = this.pending.slice(0, this.pending.length - guardMatch[1].length);
      this.pending = guardMatch[1];
    } else {
      this.pending = "";
    }

    if (safeText) {
      this._consumeSpoken(safeText, false);
    }
  }

  _consumeSpoken(text, forceFlushSentences = false) {
    if (!text) {
      if (forceFlushSentences) this._flushRemainingSpoken();
      return;
    }

    const cleanedChunk = text.replace(/[*_`#]+/g, "");
    this.spokenBuffer += cleanedChunk;
    this.spokenRaw += cleanedChunk;
    this.spokenFull = cleanSpokenText(this.spokenRaw);

    if (this.onPartialReply && this.spokenFull) {
      this.onPartialReply(this.spokenFull);
    }

    // Extract complete sentences immediately on `.`, `?`, `!`, or newline
    this._extractCompleteSentences();

    if (forceFlushSentences) {
      this._flushRemainingSpoken();
    }
  }

  _extractCompleteSentences() {
    // Match sentence ending with ., ?, !, । followed by whitespace/newline, OR an explicit newline
    const boundaryRegex = /([\s\S]*?(?:[.!?।]+(?=\s)|(?:\r?\n)))/;

    while (true) {
      const match = this.spokenBuffer.match(boundaryRegex);
      if (!match) break;

      const candidateRaw = match[1];
      const remainder = this.spokenBuffer.slice(candidateRaw.length);

      // Avoid splitting common abbreviations like "Mr.", "Mrs.", "Dr.", "e.g."
      if (/(?:^|\s)(?:Mr|Mrs|Ms|Dr|Prof|Sr|Jr|St|vs|e\.g|i\.e)\.$/i.test(candidateRaw.trim())) {
        // Look ahead for a later boundary
        const nextMatch = remainder.match(boundaryRegex);
        if (!nextMatch) break;
        const combined = candidateRaw + nextMatch[1];
        this.spokenBuffer = this.spokenBuffer.slice(combined.length).replace(/^\s+/, "");
        const cleanSent = cleanSpokenText(combined);
        if (cleanSent && this.onSentence) this.onSentence(cleanSent);
        continue;
      }

      this.spokenBuffer = remainder.replace(/^\s+/, "");
      const cleanSent = cleanSpokenText(candidateRaw);
      if (cleanSent && this.onSentence) {
        this.onSentence(cleanSent);
      }
    }
  }

  _flushRemainingSpoken() {
    const leftover = cleanSpokenText(this.spokenBuffer);
    this.spokenBuffer = "";
    if (leftover && this.onSentence) {
      this.onSentence(leftover);
    }
  }

  finish() {
    // If stream ended before newline on line 1
    if (!this.userLineResolved && this.pending) {
      const userMatch = this.pending.trim().match(/^\[USER\]\s*:\s*(.*)$/i);
      this.userLineResolved = true;
      if (userMatch) {
        this.userTranscript = userMatch[1].trim() || "(Voice message)";
        this.pending = "";
        if (this.onUserTranscript) this.onUserTranscript(this.userTranscript);
      }
    }

    if (!this.inTipSection && this.pending) {
      const tipIdx = this.pending.search(/\[TIP\]\s*:/i);
      if (tipIdx !== -1) {
        this._consumeSpoken(this.pending.slice(0, tipIdx), true);
        this.tipRaw += this.pending.slice(tipIdx).replace(/^\[TIP\]\s*:/i, "");
        this.inTipSection = true;
      } else {
        this._consumeSpoken(this.pending, true);
      }
      this.pending = "";
    } else if (!this.inTipSection) {
      this._flushRemainingSpoken();
    }

    // Parse [TIP]: <corrected English> | <brief Sinhala explanation>
    if (this.tipRaw.trim()) {
      const cleanTip = this.tipRaw
        .replace(/[*_`#]+/g, "")
        .replace(/\r?\n/g, " ")
        .trim();
      const pipeIdx = cleanTip.indexOf("|");
      let betterEnglish = "";
      let sinhalaNote = "";
      if (pipeIdx !== -1) {
        betterEnglish = cleanTip.slice(0, pipeIdx).trim();
        sinhalaNote = cleanTip.slice(pipeIdx + 1).trim();
      } else {
        betterEnglish = cleanTip;
      }

      if (betterEnglish) {
        this.grammarTip = {
          original: this.userTranscript || "",
          betterEnglish,
          sinhalaNote,
        };
        if (this.onGrammarTip) this.onGrammarTip(this.grammarTip);
      }
    }

    return {
      userTranscript: this.userTranscript || "(Voice message)",
      replySpoken: cleanSpokenText(this.spokenFull),
      grammarTip: this.grammarTip,
    };
  }
}

/**
 * Stream a conversation turn from Gemini using SSE (:streamGenerateContent?alt=sse)
 * with automatic fallback to :generateContent if a proxy does not support SSE streaming.
 */
export async function streamTurnToGemini({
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
  isLiveMode = false,
  signal = null,
  onUserTranscript = null,
  onPartialReply = null,
  onSentence = null,
  onGrammarTip = null,
}) {
  const route = resolveApiRoute({ apiKey, proxyUrl });
  if (route.mode === "none") {
    throw new Error(
      "Add your free Gemini API key in Settings (or connect a Cloudflare Worker proxy) to talk with Maya."
    );
  }

  // Keep context ultra-lightweight: only the last 6 conversation turns
  const contents = [];
  for (const turn of history.slice(-6)) {
    contents.push({
      role: turn.role === "model" ? "model" : "user",
      parts: [{ text: turn.text }],
    });
  }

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
    const cleanMime = (audioMimeType || "audio/webm").split(";")[0].trim();
    userParts.push({
      inlineData: {
        mimeType: cleanMime,
        data: audioBase64,
      },
    });
    userParts.push({
      text: "Transcribe briefly on line 1 with [USER]: then reply immediately following the format.",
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
          text: buildStreamingSystemInstruction(mode, scenario, {
            hasAudio: Boolean(audioBase64),
            hasWebcamFrame: Boolean(imageBase64),
            isLiveMode,
          }),
        },
      ],
    },
    contents,
    generationConfig: {
      temperature: 0.72,
      maxOutputTokens: isLiveMode ? 220 : 320,
    },
  };

  const activeModel = (chatModel || DEFAULT_CHAT_MODEL).trim() || DEFAULT_CHAT_MODEL;
  const parser = new StreamTurnParser({
    expectUserLine: Boolean(audioBase64),
    fallbackUserText: text || "",
    onUserTranscript,
    onPartialReply,
    onSentence,
    onGrammarTip,
  });

  // Try SSE streaming first
  const streamUrl = buildEndpoint(activeModel, { apiKey, proxyUrl }, { stream: true });
  let res = null;
  let shouldFallbackNonStream = false;

  try {
    res = await fetch(streamUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal,
    });

    // If a proxy doesn't implement :streamGenerateContent, fall back cleanly
    if (
      !res.ok &&
      route.mode === "proxy" &&
      (res.status === 404 || res.status === 405 || res.status === 501 || res.status === 400)
    ) {
      shouldFallbackNonStream = true;
    }
  } catch (err) {
    if (err.name === "AbortError") throw err;
    if (route.mode === "proxy") {
      shouldFallbackNonStream = true;
    } else {
      throw err;
    }
  }

  if (shouldFallbackNonStream) {
    console.info("[Maya Stream] Proxy SSE unsupported; falling back to :generateContent.");
    return await executeNonStreamingFallback({
      activeModel,
      apiKey,
      proxyUrl,
      body,
      route,
      parser,
      signal,
    });
  }

  if (!res.ok) {
    await throwFormattedApiError(res, route, activeModel);
  }

  const serverDemoRemaining = extractDemoRemaining(res);
  const contentType = (res.headers.get("content-type") || "").toLowerCase();

  // Some proxies return regular JSON instead of text/event-stream even on stream URL
  if (!res.body || contentType.includes("application/json")) {
    const rawData = await res.json();
    const fullText = extractTextFromCandidate(rawData);
    if (fullText) parser.push(fullText);
    const finalResult = parser.finish();
    return {
      ...finalResult,
      routeMode: route.mode,
      serverDemoRemaining,
      streamed: false,
    };
  }

  // Parse SSE stream chunk-by-chunk in real time
  const reader = res.body.getReader();
  const decoder = new TextDecoder("utf-8");
  let sseBuffer = "";
  let receivedAnyDelta = false;

  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;

      sseBuffer += decoder.decode(value, { stream: true });
      const lines = sseBuffer.split(/\r?\n/);
      sseBuffer = lines.pop() || "";

      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed || !trimmed.startsWith("data:")) continue;
        const payloadStr = trimmed.slice(5).trim();
        if (!payloadStr || payloadStr === "[DONE]") continue;

        try {
          const jsonChunk = JSON.parse(payloadStr);
          const delta = extractTextFromCandidate(jsonChunk);
          if (delta) {
            receivedAnyDelta = true;
            parser.push(delta);
          }
        } catch (_) {
          // Ignore malformed keepalive fragments
        }
      }
    }

    // Flush trailing decoder / SSE buffer
    sseBuffer += decoder.decode();
    if (sseBuffer.trim().startsWith("data:")) {
      const payloadStr = sseBuffer.trim().slice(5).trim();
      if (payloadStr && payloadStr !== "[DONE]") {
        try {
          const jsonChunk = JSON.parse(payloadStr);
          const delta = extractTextFromCandidate(jsonChunk);
          if (delta) {
            receivedAnyDelta = true;
            parser.push(delta);
          }
        } catch (_) {}
      }
    }
  } finally {
    try {
      reader.releaseLock();
    } catch (_) {}
  }

  // If SSE returned empty body (e.g. misconfigured proxy), automatically retry non-streaming
  if (!receivedAnyDelta) {
    console.warn("[Maya Stream] Empty SSE stream; retrying via :generateContent.");
    return await executeNonStreamingFallback({
      activeModel,
      apiKey,
      proxyUrl,
      body,
      route,
      parser,
      signal,
    });
  }

  const finalResult = parser.finish();
  if (!finalResult.replySpoken) {
    throw new Error("Maya received an empty response from Gemini. Please try again.");
  }

  return {
    ...finalResult,
    routeMode: route.mode,
    serverDemoRemaining,
    streamed: true,
  };
}

async function executeNonStreamingFallback({
  activeModel,
  apiKey,
  proxyUrl,
  body,
  route,
  parser,
  signal,
}) {
  const url = buildEndpoint(activeModel, { apiKey, proxyUrl }, { stream: false });
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    signal,
  });

  if (!res.ok) {
    await throwFormattedApiError(res, route, activeModel);
  }

  const serverDemoRemaining = extractDemoRemaining(res);
  const data = await res.json();
  const fullText = extractTextFromCandidate(data);
  if (!fullText) {
    throw new Error("Maya received an empty response from Gemini. Please try again.");
  }

  parser.push(fullText);
  const finalResult = parser.finish();
  return {
    ...finalResult,
    routeMode: route.mode,
    serverDemoRemaining,
    streamed: false,
  };
}

function extractTextFromCandidate(data) {
  // Handle single SSE object or array-wrapped fallback
  const payload = Array.isArray(data) ? data[0] : data;
  const parts = payload?.candidates?.[0]?.content?.parts || [];
  let text = "";
  for (const p of parts) {
    if (p?.text && !p.thought) {
      text += p.text;
    }
  }
  return text;
}

function extractDemoRemaining(res) {
  const headerRemaining =
    res.headers.get("X-Demo-Remaining") ?? res.headers.get("X-RateLimit-Remaining");
  return headerRemaining !== null && !Number.isNaN(Number(headerRemaining))
    ? Math.max(0, parseInt(headerRemaining, 10))
    : null;
}

async function throwFormattedApiError(res, route, activeModel) {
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
    msg = `Model "${activeModel}" not found or unavailable. Update the Model Name in Settings. (${msg})`;
  } else if (res.status === 400 || res.status === 403) {
    msg = `API error: ${msg}`;
  }
  throw new Error(msg);
}

export function cleanSpokenText(str) {
  return String(str || "")
    .replace(/[*_`#]+/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

/* ==========================================================================
   Studio AI Voice: Pipelined Gemini Neural TTS
   ========================================================================== */

/**
 * Synthesize a sentence using Gemini TTS:
 * Cascades: gemini-3.8-flash-tts -> gemini-2.5-flash-tts -> gemini-2.5-flash-preview-tts
 * Returns a decoded Web Audio AudioBuffer ready for real-time holographic mouth sync.
 */
export async function synthesizeGeminiTTS({
  text,
  apiKey,
  proxyUrl,
  voiceName = "Kore",
  audioCtx,
  signal = null,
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
    if (signal?.aborted) {
      const abortErr = new DOMException("Aborted", "AbortError");
      throw abortErr;
    }

    const url = buildEndpoint(model, { apiKey, proxyUrl }, { stream: false });
    try {
      const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
        signal,
      });

      if (!res.ok) {
        const errBody = await res.text().catch(() => "");
        if (res.status === 429) {
          quotaHit = true;
          lastError = new Error("Gemini TTS free quota reached — switching to Turbo Voice.");
          continue;
        }
        lastError = new Error(
          `TTS model ${model} returned ${res.status}: ${errBody.slice(0, 140)}`
        );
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
      if (err.name === "AbortError") throw err;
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
 * Supports raw 24kHz 16-bit signed mono PCM (audio/L16) & container formats (WAV/MP3/OGG).
 */
export async function decodeAudioPayload(base64Data, mimeType, audioCtx) {
  const bytes = base64ToUint8Array(base64Data);
  const lowerMime = (mimeType || "").toLowerCase();

  const isRiffWav =
    bytes.length >= 4 &&
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46;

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

  const rateMatch = lowerMime.match(/rate=(\d+)/);
  const sampleRate = rateMatch ? parseInt(rateMatch[1], 10) : 24000;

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

/* ==========================================================================
   Turbo Live Voice: ~0ms Delay Browser speechSynthesis (Thilini / Aria / Jenny)
   ========================================================================== */

export function speakWithBrowserTTS(
  text,
  {
    rate = 1.0,
    interruptPrevious = false,
    onStart = null,
    onBoundary = null,
    onEnd = null,
  } = {}
) {
  return new Promise((resolve) => {
    if (!("speechSynthesis" in window) || !text) {
      if (onEnd) onEnd();
      resolve();
      return;
    }

    if (interruptPrevious) {
      window.speechSynthesis.cancel();
    }

    const utterance = new SpeechSynthesisUtterance(text);
    utterance.rate = Math.min(1.4, Math.max(0.7, Number(rate) || 1.0));
    utterance.pitch = 1.03;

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
    let started = false;
    const finish = () => {
      if (finished) return;
      finished = true;
      clearTimeout(safetyTimer);
      if (onEnd) onEnd();
      resolve();
    };

    // Safety timer prevents rare Chrome/Safari speechSynthesis hang from wedging Live Mode
    const maxExpectedMs = Math.max(4500, Math.min(28000, text.length * 170 + 3500));
    const safetyTimer = setTimeout(finish, maxExpectedMs);

    utterance.onstart = () => {
      if (started) return;
      started = true;
      if (onStart) onStart();
    };
    utterance.onboundary = () => {
      if (onBoundary) onBoundary();
    };
    utterance.onend = finish;
    utterance.onerror = finish;

    window.speechSynthesis.speak(utterance);
    // Fallback onStart trigger for browsers where onstart fires late
    setTimeout(() => {
      if (!started && !finished) {
        started = true;
        if (onStart) onStart();
      }
    }, 60);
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
