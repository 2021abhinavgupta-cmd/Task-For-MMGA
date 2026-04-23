import { GoogleGenerativeAI } from "@google/generative-ai";
import { NextResponse } from "next/server";

export async function POST(request) {
  try {
    const { topic, reference, tone = "Inspirational", duration = 30, platform = "Reels" } = await request.json();

    if (!topic && !reference) {
      return NextResponse.json({ error: "Please provide a topic or reference" }, { status: 400 });
    }

    const provider = request.headers.get("x-provider") || "gemini";
    const customApiKey = request.headers.get("x-api-key");

    // ── OpenAI GPT-4o ──
    if (provider === "openai" && customApiKey) {
      const scenes = duration <= 15 ? 3 : duration <= 30 ? 5 : 8;
      const sysPrompt = `You are a world-class short-form video scriptwriter for ${platform}. Always respond with a single valid JSON object, no markdown.`;
      const userPrompt = buildPrompt(topic, reference, tone, duration, platform, scenes);

      const res = await fetch("https://api.openai.com/v1/chat/completions", {
        method: "POST",
        headers: { "Authorization": `Bearer ${customApiKey}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          model: "gpt-4o-mini",
          messages: [{ role: "system", content: sysPrompt }, { role: "user", content: userPrompt }],
          response_format: { type: "json_object" },
          temperature: 0.85,
        }),
      });

      if (!res.ok) {
        const err = await res.text();
        return NextResponse.json({ error: `OpenAI error: ${err}` }, { status: 500 });
      }

      const data = await res.json();
      const parsed = JSON.parse(data.choices[0].message.content);
      return NextResponse.json({ ...parsed, _provider: "openai-gpt4o-mini" });
    }

    // ── Gemini (free default) ──
    const apiKey = customApiKey || process.env.GEMINI_API_KEY;
    if (!apiKey) {
      return NextResponse.json({ error: "Gemini API key not configured. Add GEMINI_API_KEY to .env.local, or provide an OpenAI key in Settings." }, { status: 500 });
    }

    // Dynamically fetch the correct model names (handles deprecations/upgrades)
    let validModelNames = ["gemini-pro"]; // Safe fallback
    try {
      const modelsRes = await fetch(`https://generativelanguage.googleapis.com/v1beta/models?key=${apiKey}`);
      if (modelsRes.ok) {
        const data = await modelsRes.json();
        const validModels = data.models.filter(m => 
          m.supportedGenerationMethods.includes("generateContent") &&
          !m.name.includes("tts") &&
          !m.name.includes("vision") &&
          !m.name.includes("preview") &&
          !m.name.includes("embedding")
        );
        
        if (validModels.length > 0) {
          // Keep all valid models as fallbacks, but prefer flash
          validModelNames = validModels.map(m => m.name.replace("models/", "")).sort((a, b) => {
              if (a.includes("flash") && !b.includes("flash")) return -1;
              if (!a.includes("flash") && b.includes("flash")) return 1;
              return 0;
          });
        }
      }
    } catch (e) {
      console.error("Failed to dynamically fetch models, falling back to default.", e);
    }

    const genAI = new GoogleGenerativeAI(apiKey);

    const scenes = duration <= 15 ? 3 : duration <= 30 ? 5 : 8;
    const promptText = `
You are a world-class short-form video scriptwriter for ${platform} (vertical 9:16 format).
Create a complete, ready-to-produce ${duration}-second video script on: ${topic ? `"${topic}"` : `the following reference: "${reference}"`}.

REQUIREMENTS:
- Tone: ${tone} — the entire script must consistently reflect this tone.
- Platform: ${platform} — write for the ${platform} audience and style.
- Total duration: EXACTLY ${duration} seconds, split into exactly ${scenes} scenes.
- Each scene voiceover must be naturally speakable in its allotted time at a normal talking pace.
- Visual descriptions must be extremely cinematic and specific: camera movement, colors, on-screen elements.
- The hook (first 2–3 seconds) must stop the scroll immediately.
- Do NOT use jargon or academic language. Be punchy, human, and conversational.

OUTPUT: Respond ONLY with a single valid JSON object. No markdown, no explanation. Exactly this format:
{
  "title": "Viral, punchy title for the video",
  "hook": "The exact opening line that hooks viewers in 2-3 seconds",
  "duration": "${duration} seconds",
  "scenes": [
    {
      "sceneNumber": 1,
      "durationSeconds": ${Math.floor(duration / scenes)},
      "visualDescription": "Highly cinematic and specific: e.g. 'Extreme close-up of hands typing at 2am, screen glow only light source, warm amber tones. BOLD TEXT OVERLAY: THE WORLD DOESN'T WAIT. Slow dolly pull-back.'",
      "voiceover": "Exact words spoken. Must be appropriately sized for ${Math.floor(duration / scenes)} seconds at normal pace.",
      "textOverlay": "Short bold text shown on screen (optional, can be empty string)",
      "mood": "One-word mood: e.g. Urgent"
    }
  ],
  "callToAction": "The final line that makes viewers comment, share, or follow"
}
`;

    let responseText = "";
    let success = false;
    let lastError = null;

    // Try all available models until one succeeds
    for (const modelName of validModelNames) {
      try {
        console.log(`Attempting generation with model: ${modelName}`);
        const model = genAI.getGenerativeModel({ model: modelName });
        const result = await model.generateContent(promptText);
        responseText = result.response.text();
        success = true;
        break; // Success!
      } catch (error) {
        console.error(`Model ${modelName} failed:`, error.message);
        lastError = error;
        // Continue to the next model in the list
      }
    }

    if (!success) {
       throw lastError || new Error("All available AI models failed to generate content.");
    }
    
    // Extract JSON from response
    let rawJson = responseText;
    const jsonMatch = responseText.match(/```json\n([\s\S]*?)\n```/);
    if (jsonMatch) {
      rawJson = jsonMatch[1];
    } else {
      const start = responseText.indexOf('{');
      const end = responseText.lastIndexOf('}');
      if (start !== -1 && end !== -1) {
          rawJson = responseText.substring(start, end + 1);
      }
    }
    
    const parsedData = JSON.parse(rawJson);

    return NextResponse.json({ ...parsedData, _provider: "gemini" });
  } catch (error) {
    console.error("Error generating content:", error);
    return NextResponse.json({ error: "Failed to generate video draft: " + error.message }, { status: 500 });
  }
}

function buildPrompt(topic, reference, tone, duration, platform, scenes) {
  return `You are a world-class short-form video scriptwriter for ${platform} (vertical 9:16 format).
Create a complete, ready-to-produce ${duration}-second video script on: ${topic ? `"${topic}"` : `the following reference: "${reference}"`}.

REQUIREMENTS:
- Tone: ${tone} — the entire script must consistently reflect this tone.
- Platform: ${platform} — write for the ${platform} audience and style.
- Total duration: EXACTLY ${duration} seconds, split into exactly ${scenes} scenes.
- Each scene voiceover must be naturally speakable in its allotted time at a normal talking pace.
- Visual descriptions must be extremely cinematic and specific: camera movement, colors, on-screen elements.
- The hook (first 2–3 seconds) must stop the scroll immediately.
- Do NOT use jargon or academic language. Be punchy, human, and conversational.

OUTPUT: Respond ONLY with a single valid JSON object. No markdown, no explanation. Exactly this format:
{
  "title": "Viral, punchy title for the video",
  "hook": "The exact opening line that hooks viewers in 2-3 seconds",
  "duration": "${duration} seconds",
  "scenes": [
    {
      "sceneNumber": 1,
      "durationSeconds": ${Math.floor(duration / scenes)},
      "visualDescription": "Highly cinematic and specific description of what the viewer sees.",
      "voiceover": "Exact words spoken. Must be appropriately sized for ${Math.floor(duration / scenes)} seconds.",
      "textOverlay": "Short bold text shown on screen (empty string if none)",
      "mood": "One-word mood: e.g. Urgent"
    }
  ],
  "callToAction": "The final line that makes viewers comment, share, or follow"
}`;
}
