import { NextResponse } from "next/server";
import { getAllAudioBase64 } from "google-tts-api";

// Wraps raw 16-bit PCM bytes into a WAV file buffer so browsers can play it
function pcmToWav(pcmBase64, sampleRate = 24000, channels = 1, bitDepth = 16) {
  const pcm = Buffer.from(pcmBase64, "base64");
  const wav = Buffer.alloc(44 + pcm.length);
  wav.write("RIFF", 0);
  wav.writeUInt32LE(36 + pcm.length, 4);
  wav.write("WAVE", 8);
  wav.write("fmt ", 12);
  wav.writeUInt32LE(16, 16);
  wav.writeUInt16LE(1, 20);                                      // PCM
  wav.writeUInt16LE(channels, 22);
  wav.writeUInt32LE(sampleRate, 24);
  wav.writeUInt32LE(sampleRate * channels * (bitDepth / 8), 28); // byte rate
  wav.writeUInt16LE(channels * (bitDepth / 8), 32);              // block align
  wav.writeUInt16LE(bitDepth, 34);
  wav.write("data", 36);
  wav.writeUInt32LE(pcm.length, 40);
  pcm.copy(wav, 44);
  return wav;
}

export async function POST(request) {
  try {
    const { text } = await request.json();
    if (!text) return NextResponse.json({ error: "Text is required" }, { status: 400 });

    const provider = request.headers.get("x-provider") || "gemini-tts";
    const apiKey   = request.headers.get("x-api-key");
    const voiceId  = request.headers.get("x-voice-id") || "21m00Tcm4TlvDq8ikWAM";

    // ── ElevenLabs ──
    if (provider === "elevenlabs" && apiKey) {
      const res = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${voiceId}`, {
        method: "POST",
        headers: { Accept: "audio/mpeg", "Content-Type": "application/json", "xi-api-key": apiKey },
        body: JSON.stringify({
          text,
          model_id: "eleven_turbo_v2",
          voice_settings: { stability: 0.5, similarity_boost: 0.75, style: 0.4, use_speaker_boost: true },
        }),
      });
      if (!res.ok) {
        const err = await res.text();
        return NextResponse.json({ error: `ElevenLabs error: ${err}` }, { status: 500 });
      }
      const base64 = Buffer.from(await res.arrayBuffer()).toString("base64");
      return NextResponse.json({ audioUrls: [`data:audio/mpeg;base64,${base64}`], provider: "elevenlabs" });
    }

    // ── OpenAI TTS HD ──
    if (provider === "openai-tts" && apiKey) {
      const res = await fetch("https://api.openai.com/v1/audio/speech", {
        method: "POST",
        headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
        body: JSON.stringify({ model: "tts-1-hd", input: text, voice: "nova", speed: 1.0 }),
      });
      if (!res.ok) {
        const err = await res.text();
        return NextResponse.json({ error: `OpenAI TTS error: ${err}` }, { status: 500 });
      }
      const base64 = Buffer.from(await res.arrayBuffer()).toString("base64");
      return NextResponse.json({ audioUrls: [`data:audio/mpeg;base64,${base64}`], provider: "openai-tts" });
    }

    // ── Gemini TTS (free, uses GEMINI_API_KEY from .env.local) ──
    // Works out of the box — no user key required
    if (provider === "gemini-tts" || provider === "browser") {
      const geminiKey = process.env.GEMINI_API_KEY;
      if (geminiKey) {
        try {
          const res = await fetch(
            `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash-preview-tts:generateContent?key=${geminiKey}`,
            {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                contents: [{ role: "user", parts: [{ text }] }],
                generationConfig: {
                  responseModalities: ["AUDIO"],
                  speechConfig: {
                    voiceConfig: {
                      prebuiltVoiceConfig: { voiceName: "Aoede" },
                    },
                  },
                },
              }),
              signal: AbortSignal.timeout(20_000),
            }
          );

          if (res.ok) {
            const data = await res.json();
            const part = data.candidates?.[0]?.content?.parts?.[0];
            const pcmBase64 = part?.inlineData?.data;

            if (pcmBase64) {
              // Convert PCM → WAV so the browser can play it natively
              const wavBuf = pcmToWav(pcmBase64);
              const wavBase64 = wavBuf.toString("base64");
              return NextResponse.json({
                audioUrls: [`data:audio/wav;base64,${wavBase64}`],
                provider: "gemini-tts",
              });
            }
          } else {
            console.warn("Gemini TTS HTTP error:", res.status, await res.text());
          }
        } catch (geminiErr) {
          console.warn("Gemini TTS failed, falling back:", geminiErr.message);
        }
      }
    }

    // ── Google TTS fallback (still free, no key needed) ──
    try {
      const results = await getAllAudioBase64(text, {
        lang: "en",
        slow: false,
        host: "https://translate.google.com",
        timeout: 10000,
      });
      const combined = Buffer.concat(results.map((r) => Buffer.from(r.base64, "base64")));
      return NextResponse.json({
        audioUrls: [`data:audio/mp3;base64,${combined.toString("base64")}`],
        provider: "google-tts",
      });
    } catch (gttsErr) {
      console.warn("Google TTS failed:", gttsErr.message);
    }

    // ── Browser TTS last resort ──
    return NextResponse.json({ audioUrls: [], provider: "browser", useBrowserTTS: true });

  } catch (error) {
    console.error("TTS Error:", error);
    return NextResponse.json({ error: "Failed to generate audio: " + error.message }, { status: 500 });
  }
}
