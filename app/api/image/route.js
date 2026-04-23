import { NextResponse } from "next/server";

export async function GET(request) {
  const { searchParams } = new URL(request.url);
  const prompt = searchParams.get("prompt");
  if (!prompt) return NextResponse.json({ error: "Prompt is required" }, { status: 400 });

  const provider = request.headers.get("x-provider") || "pollinations";
  const falaiKey = request.headers.get("x-api-key");

  // ── fal.ai (Flux / SDXL) ──
  if (provider === "falai" && falaiKey) {
    try {
      const res = await fetch("https://fal.run/fal-ai/flux/schnell", {
        method: "POST",
        headers: {
          "Authorization": `Key ${falaiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          prompt: prompt,
          image_size: "portrait_16_9",
          num_inference_steps: 4,
          num_images: 1,
          enable_safety_checker: false,
        }),
      });

      if (res.ok) {
        const data = await res.json();
        const imageUrl = data?.images?.[0]?.url;
        if (imageUrl) {
          // Proxy the image back
          const imgRes = await fetch(imageUrl);
          const buf = Buffer.from(await imgRes.arrayBuffer());
          return new NextResponse(buf, {
            headers: { "Content-Type": "image/jpeg", "Cache-Control": "public, max-age=3600" },
          });
        }
      }
    } catch (e) {
      console.error("fal.ai error, falling back to Pollinations:", e.message);
    }
  }

  // ── Pollinations.ai (free fallback) ──
  try {
    const fetchUrl = `https://image.pollinations.ai/prompt/${encodeURIComponent(prompt)}?width=1080&height=1920&nologo=true&model=flux`;
    const response = await fetch(fetchUrl, { signal: AbortSignal.timeout(30000) });

    if (!response.ok) throw new Error(`Pollinations responded ${response.status}`);

    const buf = Buffer.from(await response.arrayBuffer());
    return new NextResponse(buf, {
      headers: { "Content-Type": "image/jpeg", "Cache-Control": "public, max-age=31536000" },
    });
  } catch (error) {
    console.error("Image proxy error:", error);
    return NextResponse.json({ error: "Failed to generate image" }, { status: 500 });
  }
}
