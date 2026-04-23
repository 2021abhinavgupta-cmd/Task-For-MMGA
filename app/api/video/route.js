import { NextResponse } from "next/server";

function cleanVideoPrompt(raw) {
  return (raw || "cinematic scene")
    .replace(/\bBOLD TEXT[^.!?]*[.!?]/gi, "")
    .replace(/\bTEXT OVERLAY[^.!?]*[.!?]/gi, "")
    .replace(/\btext overlay[^,.)]*/gi, "")
    .replace(/\bOVERLAY[^.!?]*[.!?]/gi, "")
    .replace(/\s{2,}/g, " ")
    .trim()
    .slice(0, 300);
}

const WAVESPEED_BASE = "https://api.wavespeed.ai/api/v3";
const MODEL = "minimax/hailuo-02/t2v-standard";
const POLL_INTERVAL_MS = 4000;
const MAX_POLLS = 75; // ~5 minutes max

export async function GET(request) {
  const { searchParams } = new URL(request.url);
  const rawPrompt = searchParams.get("prompt");
  const apiKey = request.headers.get("x-api-key");

  if (!rawPrompt) return NextResponse.json({ error: "prompt is required" }, { status: 400 });
  if (!apiKey)    return NextResponse.json({ error: "WaveSpeed API key required" }, { status: 400 });

  const videoPrompt =
    cleanVideoPrompt(rawPrompt) +
    ", cinematic, smooth motion, high quality, vertical portrait video";

  // ── 1. Submit generation request ──
  let predictionId;
  try {
    const submitRes = await fetch(`${WAVESPEED_BASE}/${MODEL}`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        prompt: videoPrompt,
        duration: 6,
        enable_prompt_expansion: true,
      }),
      signal: AbortSignal.timeout(30_000),
    });

    const submitData = await submitRes.json();
    console.log("WaveSpeed submit response:", JSON.stringify(submitData));

    if (!submitRes.ok || submitData.code !== 200) {
      return NextResponse.json(
        { error: "WaveSpeed submit failed: " + (submitData.message || submitRes.status) },
        { status: 500 }
      );
    }

    predictionId = submitData.data?.task_id || submitData.data?.id || submitData.task_id || submitData.id;
    if (!predictionId) {
      return NextResponse.json({ error: "WaveSpeed returned no task ID" }, { status: 500 });
    }
  } catch (err) {
    return NextResponse.json({ error: "WaveSpeed submit error: " + err.message }, { status: 500 });
  }

  // ── 2. Poll for result ──
  const pollUrl = `${WAVESPEED_BASE}/predictions/${predictionId}/result`;

  for (let i = 0; i < MAX_POLLS; i++) {
    await new Promise((r) => setTimeout(r, POLL_INTERVAL_MS));

    try {
      const pollRes = await fetch(pollUrl, {
        headers: { Authorization: `Bearer ${apiKey}` },
        signal: AbortSignal.timeout(15_000),
      });

      const pollData = await pollRes.json();
      const status = pollData.data?.status;

      if (status === "completed") {
        const videoUrl = pollData.data?.outputs?.[0];
        if (!videoUrl) {
          return NextResponse.json({ error: "WaveSpeed completed but no video URL" }, { status: 500 });
        }
        return NextResponse.json({ videoUrl, duration: 6 });
      }

      if (status === "failed") {
        return NextResponse.json(
          { error: "WaveSpeed generation failed: " + (pollData.data?.error || "unknown") },
          { status: 500 }
        );
      }

      // "processing" or "starting" — keep polling
      console.log(`WaveSpeed poll ${i + 1}/${MAX_POLLS}: status=${status}`);
    } catch (pollErr) {
      console.warn(`WaveSpeed poll ${i + 1} error:`, pollErr.message);
    }
  }

  return NextResponse.json({ error: "WaveSpeed timed out after 5 minutes" }, { status: 504 });
}
