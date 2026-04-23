"use client";
import { useState } from "react";
import styles from "./SettingsDrawer.module.css";

export default function SettingsDrawer({ keys, updateKey, resetAll, onClose }) {
  const [saved, setSaved] = useState(false);

  const handleSave = () => {
    setSaved(true);
    setTimeout(() => { setSaved(false); onClose(); }, 800);
  };

  return (
    <>
      <div className={styles.overlay} onClick={onClose} />
      <div className={styles.drawer}>
        <div className={styles.drawerHead}>
          <div className={styles.drawerTitle}>⚙️ API Settings</div>
          <button className={styles.drawerClose} onClick={onClose}>✕</button>
        </div>

        <div className={styles.drawerBody}>
          {/* ── Script AI ── */}
          <div className={styles.section}>
            <div className={styles.sectionHead}>
              <div className={styles.sectionIcon}>✍️</div>
              <div>
                <div className={styles.sectionTitle}>Script Generation</div>
                <div className={styles.sectionSub}>Choose your AI model</div>
              </div>
            </div>

            <div className={styles.providerTabs}>
              {[
                { id: "gemini", label: "Gemini (Free)" },
                { id: "openai", label: "OpenAI GPT-4" },
              ].map((p) => (
                <button
                  key={p.id}
                  className={`${styles.providerTab} ${keys.scriptProvider === p.id ? styles.providerTabActive : ""}`}
                  onClick={() => updateKey("scriptProvider", p.id)}
                >
                  {p.label}
                </button>
              ))}
            </div>

            {keys.scriptProvider === "gemini" && (
              <div>
                <div className={styles.keyLabel}>
                  Gemini API Key <span className={styles.freeBadge}>Free Tier</span>
                </div>
                <input
                  className={styles.keyInput}
                  type="password"
                  placeholder="AIza..."
                  value={keys.geminiKey}
                  onChange={(e) => updateKey("geminiKey", e.target.value)}
                />
                <div className={styles.keyHint}>
                  Get a free key at{" "}
                  <a href="https://aistudio.google.com/app/apikey" target="_blank" rel="noreferrer">
                    aistudio.google.com
                  </a>
                </div>
              </div>
            )}

            {keys.scriptProvider === "openai" && (
              <div>
                <div className={styles.keyLabel}>
                  OpenAI API Key <span className={styles.premiumBadge}>GPT-4o</span>
                </div>
                <input
                  className={styles.keyInput}
                  type="password"
                  placeholder="sk-..."
                  value={keys.openaiKey}
                  onChange={(e) => updateKey("openaiKey", e.target.value)}
                />
                <div className={styles.keyHint}>
                  Get a key at{" "}
                  <a href="https://platform.openai.com/api-keys" target="_blank" rel="noreferrer">
                    platform.openai.com
                  </a>
                </div>
              </div>
            )}
          </div>

          <div className={styles.divider} />

          {/* ── Audio ── */}
          <div className={styles.section}>
            <div className={styles.sectionHead}>
              <div className={styles.sectionIcon}>🎙️</div>
              <div>
                <div className={styles.sectionTitle}>Voiceover / Audio</div>
                <div className={styles.sectionSub}>Text-to-speech provider</div>
              </div>
            </div>

            <div className={styles.providerTabs}>
              {[
                { id: "gemini-tts", label: "Gemini TTS (Free)" },
                { id: "elevenlabs", label: "ElevenLabs" },
                { id: "openai-tts", label: "OpenAI TTS" },
                { id: "browser", label: "Browser" },
              ].map((p) => (
                <button
                  key={p.id}
                  className={`${styles.providerTab} ${keys.audioProvider === p.id ? styles.providerTabActive : ""}`}
                  onClick={() => updateKey("audioProvider", p.id)}
                >
                  {p.label}
                </button>
              ))}
            </div>

            {keys.audioProvider === "gemini-tts" && (
              <div className={styles.keyHint} style={{ padding: "0.6rem 0.8rem", background: "#F0FDF4", borderRadius: "8px", border: "1px solid #BBF7D0" }}>
                ✅ Gemini 2.5 Flash TTS — natural AI voice, completely free. Uses your <strong>GEMINI_API_KEY</strong> from .env.local automatically. No extra setup needed.
              </div>
            )}

            {keys.audioProvider === "browser" && (
              <div className={styles.keyHint} style={{ padding: "0.6rem 0.8rem", background: "#FEF3C7", borderRadius: "8px", border: "1px solid #FCD34D" }}>
                ⚠️ Browser speech synthesis — robotic quality, varies by OS. Gemini TTS is better and still free.
              </div>
            )}

            {keys.audioProvider === "elevenlabs" && (
              <div>
                <div className={styles.keyLabel}>
                  ElevenLabs API Key <span className={styles.premiumBadge}>Ultra-Realistic</span>
                </div>
                <input
                  className={styles.keyInput}
                  type="password"
                  placeholder="sk_..."
                  value={keys.elevenlabsKey}
                  onChange={(e) => updateKey("elevenlabsKey", e.target.value)}
                />
                <div className={styles.keyLabel} style={{ marginTop: "0.75rem" }}>
                  Voice ID <span style={{ color: "var(--text-3)", fontWeight: 400 }}>optional</span>
                </div>
                <input
                  className={styles.keyInput}
                  type="text"
                  placeholder="21m00Tcm4TlvDq8ikWAM (Rachel)"
                  value={keys.elevenlabsVoiceId}
                  onChange={(e) => updateKey("elevenlabsVoiceId", e.target.value)}
                />
                <div className={styles.keyHint}>
                  Get a key at{" "}
                  <a href="https://elevenlabs.io" target="_blank" rel="noreferrer">elevenlabs.io</a>. Free tier: 10,000 chars/mo.
                </div>
              </div>
            )}

            {keys.audioProvider === "openai-tts" && (
              <div>
                <div className={styles.keyLabel}>
                  OpenAI API Key <span className={styles.premiumBadge}>HD Voice</span>
                </div>
                <input
                  className={styles.keyInput}
                  type="password"
                  placeholder="sk-..."
                  value={keys.openaiTtsKey}
                  onChange={(e) => updateKey("openaiTtsKey", e.target.value)}
                />
                <div className={styles.keyHint}>Uses the OpenAI TTS-1 model (Alloy voice).</div>
              </div>
            )}
          </div>

          <div className={styles.divider} />

          {/* ── Images ── */}
          <div className={styles.section}>
            <div className={styles.sectionHead}>
              <div className={styles.sectionIcon}>🖼️</div>
              <div>
                <div className={styles.sectionTitle}>Scene Visuals</div>
                <div className={styles.sectionSub}>AI images (default) or stock video clips</div>
              </div>
            </div>

            <div className={styles.providerTabs}>
              {[
                { id: "pollinations", label: "Pollinations (Free)" },
                { id: "falai", label: "fal.ai" },
              ].map((p) => (
                <button
                  key={p.id}
                  className={`${styles.providerTab} ${keys.imageProvider === p.id ? styles.providerTabActive : ""}`}
                  onClick={() => updateKey("imageProvider", p.id)}
                >
                  {p.label}
                </button>
              ))}
            </div>

            {keys.imageProvider === "pollinations" && (
              <div className={styles.keyHint} style={{ padding: "0.6rem 0.8rem", background: "#F0FDF4", borderRadius: "8px", border: "1px solid #BBF7D0" }}>
                ✅ Using Pollinations.ai — completely free, no key needed.
              </div>
            )}

            {keys.imageProvider === "falai" && (
              <div>
                <div className={styles.keyLabel}>
                  fal.ai API Key <span className={styles.premiumBadge}>HD · Fast</span>
                </div>
                <input
                  className={styles.keyInput}
                  type="password"
                  placeholder="fal-..."
                  value={keys.falaiKey}
                  onChange={(e) => updateKey("falaiKey", e.target.value)}
                />
                <div className={styles.keyHint}>
                  Get a key at{" "}
                  <a href="https://fal.ai/dashboard/keys" target="_blank" rel="noreferrer">fal.ai/dashboard</a>.
                  New accounts get $10 free credit.
                </div>
              </div>
            )}

            {/* WaveSpeed AI video generation */}
            <div className={styles.divider} style={{ margin: "0.9rem 0" }} />
            <label className={styles.videoModeRow}>
              <input
                type="checkbox"
                className={styles.videoModeCheck}
                checked={!!keys.videoMode}
                onChange={(e) => updateKey("videoMode", e.target.checked)}
              />
              <div style={{ flex: 1 }}>
                <div className={styles.keyLabel} style={{ marginBottom: "0.3rem" }}>
                  🎬 AI Video Clips per scene{" "}
                  <span className={styles.premiumBadge}>WaveSpeed · MiniMax Hailuo-02</span>
                  {keys.videoMode && keys.wavespeedKey && (
                    <span style={{ marginLeft: "0.4rem", color: "#16a34a", fontWeight: 600, fontSize: "0.7rem" }}>● Active</span>
                  )}
                </div>
                {keys.videoMode && (
                  <>
                    <input
                      className={styles.keyInput}
                      type="password"
                      placeholder="WaveSpeed API key…"
                      value={keys.wavespeedKey}
                      onChange={(e) => updateKey("wavespeedKey", e.target.value)}
                      style={{ marginBottom: "0.4rem" }}
                    />
                    <div className={styles.keyHint} style={{ marginBottom: 0 }}>
                      Generates a 6-second AI video clip from each scene&apos;s description using{" "}
                      <strong>minimax/hailuo-02/t2v-standard</strong>. Each clip takes 1–3 minutes.
                      Get a key at{" "}
                      <a href="https://www.wavespeed.ai" target="_blank" rel="noreferrer">wavespeed.ai</a>.
                      {!keys.wavespeedKey && (
                        <span style={{ color: "#dc2626" }}> ⚠ Key required.</span>
                      )}
                    </div>
                  </>
                )}
                {!keys.videoMode && (
                  <div className={styles.keyHint} style={{ marginBottom: 0 }}>
                    When enabled, each scene gets a real AI-generated video clip instead of a static image.
                  </div>
                )}
              </div>
            </label>
          </div>
        </div>

        <div className={styles.drawerFoot}>
          <button className={styles.resetBtn} onClick={resetAll}>Reset All</button>
          <button className={styles.saveBtn} onClick={handleSave}>
            {saved ? "✓ Saved!" : "Save Settings"}
          </button>
        </div>
      </div>
    </>
  );
}
