"use client";

import { useState, useCallback } from "react";
import styles from "./page.module.css";
import VideoPlayer from "../components/VideoPlayer";
import SettingsDrawer from "../components/SettingsDrawer";
import { useApiKeys } from "../hooks/useApiKeys";

const TONES = ["Inspirational", "Educational", "Entertaining", "Humorous", "Dramatic", "Controversial"];

const DURATIONS = [15, 30, 60];
const PLATFORMS = ["TikTok", "Reels", "Shorts"];
const OUTPUT_TYPES = [
  { id: "script",     icon: "📄", label: "Script Only",       desc: "Script & scene breakdown" },
  { id: "audio",      icon: "🎙️", label: "Script + Audio",    desc: "With voiceover narration" },
  { id: "storyboard", icon: "🎨", label: "Storyboard",        desc: "Script + AI scene images" },
  { id: "full",       icon: "🎬", label: "Full Package",       desc: "Script + Images + Audio" },
];

export default function Home() {
  const { keys, updateKey, resetAll, getScriptHeaders, getAudioHeaders, getImageHeaders, getVideoHeaders } = useApiKeys();
  const [showSettings, setShowSettings] = useState(false);
  const [step, setStep] = useState(0);
  const [input, setInput] = useState("");
  const [tone, setTone] = useState("Inspirational");
  const [duration, setDuration] = useState(30);
  const [platform, setPlatform] = useState("Reels");
  const [outputType, setOutputType] = useState("full");

  const [result, setResult] = useState(null);
  const [mediaData, setMediaData] = useState(null);
  const [mediaProgress, setMediaProgress] = useState(0);
  const [isGeneratingMedia, setIsGeneratingMedia] = useState(false);
  const [genStage, setGenStage] = useState("");
  const [error, setError] = useState(null);

  const downloadScript = () => {
    if (!result) return;
    const lines = [
      `SCENEFLOW — VIDEO SCRIPT`,
      `Title: ${result.title}`,
      `Duration: ${result.duration} | Tone: ${tone} | Platform: ${platform}`,
      ``,
      `HOOK: ${result.hook}`,
      ``,
      ...(result.scenes || []).map((s, i) =>
        [`--- SCENE ${i + 1} (${s.durationSeconds || s.duration || ""}s) ---`,
         `[VISUAL] ${s.visualDescription}`,
         `[VOICEOVER] ${s.voiceover}`,
         s.textOverlay ? `[TEXT] ${s.textOverlay}` : "",
         ``].filter(Boolean).join("\n")
      ),
      `CALL TO ACTION: ${result.callToAction}`,
    ];
    const blob = new Blob([lines.join("\n")], { type: "text/plain" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `sceneflow-script-${Date.now()}.txt`;
    a.click();
  };

  const copyScript = () => {
    if (!result) return;
    navigator.clipboard.writeText((result.scenes || []).map((s) => s.voiceover).join(" "));
  };

  const handleGenerate = async () => {
    if (!input.trim()) return;
    setStep(1);
    setError(null);
    setResult(null);
    setMediaData(null);
    setGenStage("Writing your script…");
    try {
      const res = await fetch("/api/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...getScriptHeaders() },
        body: JSON.stringify({
          topic: input.length <= 100 ? input : null,
          reference: input.length > 100 ? input : null,
          tone, duration, platform,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to generate script");
      setResult(data);
      setStep(2);
      if (outputType !== "script") setTimeout(() => autoGenerateMedia(data), 400);
    } catch (err) {
      setError(err.message);
      setStep(0);
    }
  };

  const autoGenerateMedia = useCallback(async (draft) => {
    if (!draft?.scenes) return;
    setIsGeneratingMedia(true);
    setError(null);
    setMediaProgress(0);
    const generated = [];
    const total = draft.scenes.length;
    const needsImages = outputType === "storyboard" || outputType === "full";
    const needsAudio  = outputType === "audio"      || outputType === "full";

    try {
      for (let i = 0; i < total; i++) {
        setMediaProgress(Math.round((i / total) * 100));
        const scene = draft.scenes[i];
        let imageUrl = null;
        let videoUrl = null;
        let audioUrls = [];
        let useBrowserTTS = false;

        if (needsImages) {
          const videoHeaders = getVideoHeaders();
          if (videoHeaders) {
            // AI video generation via fal.ai AnimateDiff
            setGenStage(`Generating AI video for scene ${i + 1} of ${total}… (30–60 s)`);
            const visualPrompt = scene.visualDescription || "cinematic scene";
            try {
              const vidRes = await fetch(
                `/api/video?prompt=${encodeURIComponent(visualPrompt)}`,
                { headers: videoHeaders }
              );
              if (vidRes.ok) {
                const { videoUrl: url } = await vidRes.json();
                videoUrl = url || null;
              } else {
                const errData = await vidRes.json().catch(() => ({}));
                console.warn(`Video gen scene ${i + 1} failed:`, errData.error);
                throw new Error(`WaveSpeed Video API failed: ${errData.error || vidRes.status}`);
              }
            } catch (e) {
              console.warn(`Video gen scene ${i + 1} error:`, e.message);
              throw e;
            }
          }

          if (!videoUrl) {
            setGenStage(`Generating image for scene ${i + 1} of ${total}…`);
            const cleanPrompt = (scene.visualDescription || "cinematic scene")
              .replace(/[^a-zA-Z0-9 ]/g, " ").trim().slice(0, 200);

            const imgHeaders = getImageHeaders();
            if (imgHeaders["x-provider"] === "pollinations") {
              // Call Pollinations directly from the browser — no server proxy, no rate limits.
              // Each scene gets a unique seed so Pollinations generates a distinct image.
              const seed = Math.floor(Math.random() * 999983) + i * 7919;
              imageUrl = `https://image.pollinations.ai/prompt/${encodeURIComponent(
                "cinematic 4k hdr " + cleanPrompt
              )}?width=1080&height=1920&nologo=true&model=flux&seed=${seed}&nofeed=true`;
            } else {
              // fal.ai: must go through server proxy to keep API key secret.
              // Retry up to 3 times on any failure (HTTP error or network error).
              const imgApiUrl = `/api/image?prompt=${encodeURIComponent(
                "cinematic 4k hdr " + cleanPrompt
              )}`;
              for (let attempt = 0; attempt < 3; attempt++) {
                try {
                  const imgRes = await fetch(imgApiUrl, { headers: imgHeaders });
                  if (imgRes.ok) {
                    const blob = await imgRes.blob();
                    if (blob.size > 500) { // guard against empty/error blobs
                      imageUrl = URL.createObjectURL(blob);
                      break;
                    }
                  }
                } catch (_) {}
                if (attempt < 2) await new Promise((r) => setTimeout(r, 3000));
              }
            }
          }
        }

        if (needsAudio) {
          setGenStage(`Generating voiceover for scene ${i + 1}…`);
          try {
            const audioHeaders = getAudioHeaders();
            if (audioHeaders["x-provider"] === "browser") {
              useBrowserTTS = true;
            } else {
              const ttsRes = await fetch("/api/tts", {
                method: "POST",
                headers: { "Content-Type": "application/json", ...audioHeaders },
                body: JSON.stringify({ text: scene.voiceover }),
              });
              const ttsData = await ttsRes.json();
              if (ttsRes.ok && !ttsData.useBrowserTTS) audioUrls = ttsData.audioUrls || [];
              else useBrowserTTS = true;
            }
          } catch (_) { useBrowserTTS = true; }
        }

        generated.push({ imageUrl, videoUrl, audioUrls, voiceoverText: scene.voiceover, useBrowserTTS });
      }
      setMediaProgress(100);
      setGenStage("");
      setMediaData(generated);
    } catch (err) {
      setError("Failed to generate media: " + err.message);
    } finally {
      setIsGeneratingMedia(false);
    }
  }, [outputType, getAudioHeaders, getImageHeaders, getVideoHeaders]);

  const handleGenerateMedia = () => autoGenerateMedia(result);
  const handleStartOver = () => { setStep(0); setResult(null); setMediaData(null); setError(null); };
  const providerLabel = result?._provider?.includes("openai") ? "GPT-4o" : result?._provider ? "Gemini" : null;

  return (
    <div className={styles.shell}>
      {showSettings && (
        <SettingsDrawer keys={keys} updateKey={updateKey} resetAll={resetAll} onClose={() => setShowSettings(false)} />
      )}

      {/* ── NAVIGATION ── */}
      <nav className={styles.nav}>
        <div className={styles.logo}>
          Sceneflow <span className={styles.logoDot} />
        </div>

        <div className={styles.navCenter}>
          <button className={styles.navLink}>How it works</button>
          <button className={styles.navLink}>Features</button>
          <button className={styles.navLink}>Examples</button>
          {step > 0 && (
            <div className={styles.stepIndicator} style={{ marginLeft: "1rem" }}>
              {[0, 1, 2].map((s) => (
                <div key={s} className={`${styles.stepDot} ${step === s ? styles.active : ""} ${step > s ? styles.done : ""}`} />
              ))}
            </div>
          )}
        </div>

        <div className={styles.navRight}>
          {step === 2 && <button className={styles.ghostBtn} onClick={handleStartOver}>← New video</button>}
          <button className={styles.navSettingsBtn} onClick={() => setShowSettings(true)} id="settings-btn">
            ⚙ API Settings
          </button>
          <button className={styles.navCta} onClick={() => document.getElementById("topicInput")?.focus()}>
            Start Creating
          </button>
        </div>
      </nav>

      {/* ── STEP 0: Input — Two Column ── */}
      {step === 0 && (
        <div className={styles.inputPage}>
          {/* Left: Hero */}
          <div className={styles.heroCol}>
            <div className={styles.heroEyebrow}>
              <span className={styles.heroEyebrowDot} /> AI-Powered Video Creation
            </div>
            <h1 className={styles.heroTitle}>
              Bring your<br />
              <span className={styles.heroTitleItalic}>ideas to life</span>
            </h1>
            <p className={styles.heroSub}>
              Enter a topic or paste a reference. Get a complete short-form video script with scenes, visuals, and voiceover — in seconds.
            </p>

            <div className={styles.featureList}>
              {[
                { icon: "✍️", text: "AI-written scripts with hooks & CTA" },
                { icon: "🎨", text: "Cinematic scene images, auto-generated" },
                { icon: "🎙️", text: "Natural voiceover narration" },
                { icon: "🔌", text: "Plug in ElevenLabs, OpenAI, fal.ai" },
              ].map((f, i) => (
                <div key={i} className={styles.featureItem}>
                  <div className={styles.featureIcon}>{f.icon}</div>
                  {f.text}
                </div>
              ))}
            </div>

            <div className={styles.heroBadges}>
              {["TikTok", "Reels", "Shorts", "Free to use"].map((b) => (
                <span key={b} className={styles.heroBadge}>{b}</span>
              ))}
            </div>
          </div>

          {/* Right: Form */}
          <div className={styles.formCol}>
            <div className={styles.formTitle}>Create your video</div>
            <div className={styles.formSubtitle}>Fill in the details below to get started.</div>

            {error && <div className={styles.errorMsg}>⚠️ {error}</div>}

            <div className={styles.fieldGroup}>
              <label className={styles.fieldLabel} htmlFor="topicInput">Topic or Reference</label>
              <textarea
                id="topicInput"
                className={styles.topicInput}
                placeholder="e.g. Why consistency beats motivation…"
                value={input}
                onChange={(e) => setInput(e.target.value)}
              />
            </div>

            <div className={styles.optionsRow}>
              <div className={styles.fieldGroup}>
                <label className={styles.fieldLabel}>Tone</label>
                <div className={styles.pillGroup}>
                  {TONES.map((t) => (
                    <button key={t} className={`${styles.pill} ${tone === t ? styles.pillActive : ""}`} onClick={() => setTone(t)}>{t}</button>
                  ))}
                </div>
              </div>
              <div>
                <div className={styles.fieldGroup}>
                  <label className={styles.fieldLabel}>Duration</label>
                  <div className={styles.pillGroup}>
                    {DURATIONS.map((d) => (
                      <button key={d} className={`${styles.pill} ${duration === d ? styles.pillActive : ""}`} onClick={() => setDuration(d)}>{d}s</button>
                    ))}
                  </div>
                </div>
                <div className={styles.fieldGroup}>
                  <label className={styles.fieldLabel}>Platform</label>
                  <div className={styles.pillGroup}>
                    {PLATFORMS.map((p) => (
                      <button key={p} className={`${styles.pill} ${platform === p ? styles.pillActive : ""}`} onClick={() => setPlatform(p)}>{p}</button>
                    ))}
                  </div>
                </div>
              </div>
            </div>

            <div className={styles.fieldGroup}>
              <label className={styles.fieldLabel}>What do you want?</label>
              <div className={styles.outputGrid}>
                {OUTPUT_TYPES.map((o) => (
                  <button
                    key={o.id}
                    className={`${styles.outputCard} ${outputType === o.id ? styles.outputCardActive : ""}`}
                    onClick={() => setOutputType(o.id)}
                  >
                    <span className={styles.outputCardIcon}>{o.icon}</span>
                    <span className={styles.outputCardLabel}>{o.label}</span>
                    <span className={styles.outputCardDesc}>{o.desc}</span>
                  </button>
                ))}
              </div>
            </div>

            <button className={styles.primaryBtn} onClick={handleGenerate} disabled={!input.trim()} id="generate-btn">
              Generate {OUTPUT_TYPES.find((o) => o.id === outputType)?.label} →
            </button>
          </div>
        </div>
      )}

      {/* ── STEP 1: Generating ── */}
      {step === 1 && (
        <div className={styles.generatingPage}>
          <div className={styles.genOrb}>✦</div>
          <h2 className={styles.genTitle}>{genStage || "Working on it…"}</h2>
          <p className={styles.genSub}>Crafting a {duration}s {tone.toLowerCase()} video for {platform}</p>
          <div className={styles.progressTrack}>
            <div className={styles.progressBar} style={{ width: "60%" }} />
          </div>
        </div>
      )}

      {/* ── STEP 2: Result ── */}
      {step === 2 && result && (
        <div className={styles.resultPage}>
          <div className={styles.resultHeader}>
            <div>
              <div className={styles.resultTitle}>{result.title}</div>
              <div className={styles.resultMeta}>
                <span className={styles.metaTag}>{tone}</span>
                <span className={styles.metaTag}>{result.duration}</span>
                <span className={styles.metaTag}>{platform}</span>
                {providerLabel && <span className={`${styles.metaTag} ${styles.metaTagAccent}`}>✦ {providerLabel}</span>}
              </div>
            </div>
            <div className={styles.resultActions}>
              <button className={styles.ghostBtn} onClick={copyScript}>Copy Script</button>
              <button className={styles.ghostBtn} onClick={downloadScript}>↓ Download .txt</button>
            </div>
          </div>

          <div className={styles.resultGrid}>
            {/* Script panel */}
            <div className={styles.scriptPanel}>
              <div className={styles.hookCard}>
                <div className={styles.hookLabel}>Hook · 0–3s</div>
                <div className={styles.hookText}>{result.hook}</div>
              </div>

              {result.scenes?.map((scene, i) => (
                <div key={i} className={styles.sceneCard}>
                  <div className={styles.sceneTopRow}>
                    <span className={styles.sceneNumBadge}>Scene {scene.sceneNumber}</span>
                    <div style={{ display: "flex", gap: "0.5rem", alignItems: "center" }}>
                      {scene.mood && <span style={{ fontSize: "0.68rem", color: "var(--text-3)" }}>{scene.mood}</span>}
                      <span className={styles.sceneDurBadge}>{scene.durationSeconds ? `${scene.durationSeconds}s` : scene.duration || ""}</span>
                    </div>
                  </div>
                  <div className={styles.sceneBodyRow}>
                    <div className={styles.sceneField}>
                      <div className={styles.sceneFieldLabel}>Visuals</div>
                      <div className={styles.sceneFieldText}>{scene.visualDescription}</div>
                    </div>
                    <div className={styles.sceneField}>
                      <div className={styles.sceneFieldLabel}>Voiceover</div>
                      <div className={styles.sceneFieldText}>&ldquo;{scene.voiceover}&rdquo;</div>
                    </div>
                  </div>
                  {scene.textOverlay && (
                    <span style={{ fontSize: "0.73rem", background: "#FEF3C7", color: "#92400E", padding: "0.2rem 0.6rem", borderRadius: "6px", fontWeight: 600, alignSelf: "flex-start" }}>
                      &ldquo;{scene.textOverlay}&rdquo;
                    </span>
                  )}
                </div>
              ))}

              {result.callToAction && (
                <div className={styles.ctaCard}>
                  <div className={styles.ctaLabel}>Call to Action</div>
                  <div className={styles.ctaText}>{result.callToAction}</div>
                </div>
              )}
            </div>

            {/* Media panel */}
            <div className={styles.videoPanel}>
              {outputType === "script" && !mediaData && (
                <div className={styles.videoPanelCard}>
                  <div className={styles.videoPanelTitle}>Add media</div>
                  <p style={{ fontSize: "0.85rem", color: "var(--text-3)", marginBottom: "1.25rem", lineHeight: 1.7 }}>
                    You chose Script Only. Upgrade to add visuals or audio.
                  </p>
                  <div style={{ display: "flex", flexDirection: "column", gap: "0.6rem" }}>
                    <button className={styles.primaryBtn} style={{ borderRadius: "var(--radius)" }} onClick={() => { setOutputType("storyboard"); handleGenerateMedia(); }}>🎨 Add Storyboard</button>
                    <button className={styles.accentBtn} style={{ borderRadius: "var(--radius)" }} onClick={() => { setOutputType("full"); handleGenerateMedia(); }}>🎬 Generate Full Video</button>
                  </div>
                </div>
              )}

              {outputType !== "script" && !mediaData && !isGeneratingMedia && (
                <div className={styles.videoPanelCard}>
                  <div className={styles.videoPanelTitle}>
                    {outputType === "audio" ? "Audio" : outputType === "storyboard" ? "Storyboard" : "Video"} Preview
                  </div>
                  <p style={{ fontSize: "0.85rem", color: "var(--text-3)", marginBottom: "1.25rem", lineHeight: 1.7 }}>
                    Ready to generate {outputType === "audio" ? "voiceover audio" : outputType === "storyboard" ? "AI storyboard images" : "your full AI video"}.
                  </p>
                  <button className={styles.accentBtn} style={{ borderRadius: "var(--radius)" }} onClick={handleGenerateMedia} id="generate-video-btn">
                    {outputType === "audio" ? "🎙️ Generate Audio" : outputType === "storyboard" ? "🎨 Generate Storyboard" : "🎬 Generate Video"}
                  </button>
                  {error && (
                    <div style={{ marginTop: "1rem", padding: "0.8rem", background: "#FEE2E2", color: "#B91C1C", borderRadius: "8px", fontSize: "0.85rem", border: "1px solid #FCA5A5" }}>
                      ⚠️ {error}
                    </div>
                  )}
                </div>
              )}

              {isGeneratingMedia && (
                <div className={styles.videoPanelCard}>
                  <div className={styles.videoPanelTitle}>{genStage || "Generating…"}</div>
                  <div style={{ width: "100%", height: "2px", background: "var(--border)", borderRadius: "999px", overflow: "hidden", marginBottom: "0.75rem" }}>
                    <div style={{ height: "100%", width: `${mediaProgress}%`, background: "var(--text-1)", transition: "width 0.3s ease" }} />
                  </div>
                  <p style={{ fontSize: "0.8rem", color: "var(--text-3)" }}>{mediaProgress}% complete</p>
                </div>
              )}

              {mediaData && !isGeneratingMedia && (
                <div className={styles.videoPanelCard}>
                  <div className={styles.videoPanelTitle}>
                    {outputType === "audio" ? "Audio ready" : outputType === "storyboard" ? "Storyboard ready" : "Video ready"} · {result.duration}
                  </div>

                  {outputType === "storyboard" && (
                    <div className={styles.storyboardGrid}>
                      {mediaData.map((m, i) => (
                        <div key={i} className={styles.storyboardFrame}>
                          {m.imageUrl ? (
                            <img src={m.imageUrl} alt={`Scene ${i + 1}`} className={styles.storyboardImg} />
                          ) : (
                            <div className={styles.storyboardPlaceholder}>Scene {i + 1}</div>
                          )}
                          <div className={styles.storyboardCaption}>Scene {i + 1}</div>
                        </div>
                      ))}
                    </div>
                  )}

                  {outputType === "audio" && (
                    <div style={{ display: "flex", flexDirection: "column", gap: "0.6rem" }}>
                      {mediaData.map((m, i) => (
                        <div key={i} className={styles.audioSceneRow}>
                          <span className={styles.sceneNumBadge} style={{ fontSize: "0.68rem" }}>S{i + 1}</span>
                          <span style={{ fontSize: "0.78rem", color: "var(--text-2)", flex: 1 }}>
                            {result.scenes[i]?.voiceover?.slice(0, 55)}…
                          </span>
                          {m.audioUrls?.[0] ? (
                            <audio controls src={m.audioUrls[0]} style={{ height: "26px" }} />
                          ) : (
                            <span style={{ fontSize: "0.7rem", color: "var(--accent)" }}>Browser TTS ✓</span>
                          )}
                        </div>
                      ))}
                    </div>
                  )}

                  {outputType === "full" && <VideoPlayer draftData={result} mediaData={mediaData} />}

                  <button className={styles.ghostBtn} style={{ marginTop: "1rem", width: "100%", borderRadius: "var(--radius)" }} onClick={() => setMediaData(null)}>
                    Regenerate
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
