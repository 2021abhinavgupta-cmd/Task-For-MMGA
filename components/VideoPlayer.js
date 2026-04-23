"use client";

import { useState, useRef, useEffect, useCallback } from "react";
import styles from "./VideoPlayer.module.css";

function wrapTextCanvas(ctx, text, x, y, maxWidth, lineHeight) {
  const words = text.split(" ");
  let line = "";
  const lines = [];
  for (const word of words) {
    const test = line + word + " ";
    if (ctx.measureText(test).width > maxWidth && line !== "") {
      lines.push(line.trim());
      line = word + " ";
    } else {
      line = test;
    }
  }
  if (line.trim()) lines.push(line.trim());
  lines.forEach((l, i) => ctx.fillText(l, x, y + i * lineHeight));
}

export default function VideoPlayer({ draftData, mediaData }) {
  const [currentSceneIndex, setCurrentSceneIndex] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [progress, setProgress] = useState(0);
  const [imageLoaded, setImageLoaded] = useState({});
  const [isExporting, setIsExporting] = useState(false);
  const [exportProgress, setExportProgress] = useState(0);

  const progressTimerRef = useRef(null);
  const sceneTimerRef = useRef(null);
  const utteranceRef = useRef(null);
  const audioRef = useRef(null);
  // Refs to the background <video> elements, keyed by scene index
  const videoRefs = useRef({});

  const stopAll = useCallback(() => {
    window.speechSynthesis.cancel();
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.currentTime = 0;
    }
    clearInterval(progressTimerRef.current);
    clearTimeout(sceneTimerRef.current);
  }, []);

  const advanceScene = useCallback((nextIndex, total) => {
    if (nextIndex < total) {
      setCurrentSceneIndex(nextIndex);
      setProgress(0);
    } else {
      setIsPlaying(false);
      setCurrentSceneIndex(0);
      setProgress(0);
    }
  }, []);

  const playScene = useCallback((sceneIndex) => {
    stopAll();
    const scene = draftData.scenes[sceneIndex];
    const totalScenes = draftData.scenes.length;
    let sceneDurationMs = (scene.durationSeconds || 5) * 1000;
    const currentMedia = mediaData?.[sceneIndex];
    const text = scene.voiceover || "";

    const finishScene = () => {
      clearInterval(progressTimerRef.current);
      setProgress(100);
      sceneTimerRef.current = setTimeout(() => advanceScene(sceneIndex + 1, totalScenes), 300);
    };

    if (currentMedia?.audioUrls?.length > 0) {
      const audio = new Audio(currentMedia.audioUrls[0]);
      audioRef.current = audio;
      let timerDuration = Math.max(sceneDurationMs, 2000);
      audio.onloadedmetadata = () => {
        sceneDurationMs = audio.duration * 1000;
        timerDuration = Math.max(sceneDurationMs, 2000);
      };
      let elapsed = 0;
      progressTimerRef.current = setInterval(() => {
        elapsed += 100;
        setProgress(Math.min((elapsed / timerDuration) * 100, 99));
      }, 100);
      audio.onended = finishScene;
      audio.onerror = finishScene;
      audio.play().catch(() => finishScene());
      return;
    }

    if (!text || !window.speechSynthesis) {
      let elapsed = 0;
      progressTimerRef.current = setInterval(() => {
        elapsed += 100;
        setProgress((elapsed / sceneDurationMs) * 100);
        if (elapsed >= sceneDurationMs) finishScene();
      }, 100);
      return;
    }

    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = "en-US";
    utterance.rate = 1.05;
    utterance.pitch = 1.0;
    utterance.volume = 1.0;
    const voices = window.speechSynthesis.getVoices();
    const preferred = voices.find(
      (v) =>
        v.lang.startsWith("en") &&
        (v.name.includes("Google") || v.name.includes("Samantha") || v.name.includes("Alex") || v.name.includes("Microsoft"))
    );
    if (preferred) utterance.voice = preferred;
    let elapsed = 0;
    const timerDuration = Math.max(sceneDurationMs, 4000);
    progressTimerRef.current = setInterval(() => {
      elapsed += 100;
      setProgress(Math.min((elapsed / timerDuration) * 100, 99));
    }, 100);
    utterance.onend = finishScene;
    utterance.onerror = finishScene;
    utteranceRef.current = utterance;
    window.speechSynthesis.speak(utterance);
  }, [draftData, mediaData, stopAll, advanceScene]);

  useEffect(() => {
    if (isPlaying) playScene(currentSceneIndex);
  }, [isPlaying, currentSceneIndex, playScene]);

  useEffect(() => () => stopAll(), [stopAll]);

  const togglePlay = () => {
    if (isPlaying) { stopAll(); setIsPlaying(false); }
    else setIsPlaying(true);
  };

  const handleSceneClick = (index) => {
    stopAll();
    setCurrentSceneIndex(index);
    setProgress(0);
  };

  // ── Canvas + MediaRecorder video export ──
  const exportVideoFile = async () => {
    if (isExporting || !draftData?.scenes?.length) return;
    setIsExporting(true);
    setExportProgress(0);

    const CANVAS_W = 1080;
    const CANVAS_H = 1920;
    const FPS = 24;
    const FRAME_MS = 1000 / FPS;

    const canvas = document.createElement("canvas");
    canvas.width = CANVAS_W;
    canvas.height = CANVAS_H;
    const ctx = canvas.getContext("2d");

    // Pre-load all media into drawable elements
    const loadedMedia = await Promise.all(
      (mediaData || []).map(
        (m) =>
          new Promise((resolve) => {
            if (m?.videoUrl) {
              const v = document.createElement("video");
              v.crossOrigin = "anonymous";
              v.src = m.videoUrl;
              v.muted = true;
              v.loop = true;
              v.playsInline = true;
              v.oncanplay = () => {
                v.play().catch(() => {});
                resolve({ type: "video", el: v });
              };
              v.onerror = () => {
                if (m?.imageUrl) {
                  const img = new Image();
                  img.crossOrigin = "anonymous";
                  img.onload = () => resolve({ type: "image", el: img });
                  img.onerror = () => resolve(null);
                  img.src = m.imageUrl;
                } else resolve(null);
              };
              v.load();
              setTimeout(() => resolve(null), 10000);
            } else if (m?.imageUrl) {
              const img = new Image();
              img.crossOrigin = "anonymous";
              img.onload = () => resolve({ type: "image", el: img });
              img.onerror = () => resolve(null);
              img.src = m.imageUrl;
              setTimeout(() => resolve(null), 30000);
            } else {
              resolve(null);
            }
          })
      )
    );

    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    const audioCtx = new AudioCtx();
    const audioDest = audioCtx.createMediaStreamDestination();
    const hasAudio = (mediaData || []).some((m) => m?.audioUrls?.length > 0);

    const videoStream = canvas.captureStream(FPS);
    const allTracks = [...videoStream.getVideoTracks()];
    if (hasAudio) allTracks.push(...audioDest.stream.getAudioTracks());

    const mimeType =
      MediaRecorder.isTypeSupported("video/webm;codecs=vp9,opus")
        ? "video/webm;codecs=vp9,opus"
        : MediaRecorder.isTypeSupported("video/webm;codecs=vp8,opus")
        ? "video/webm;codecs=vp8,opus"
        : "video/webm";

    const recorder = new MediaRecorder(new MediaStream(allTracks), {
      mimeType,
      videoBitsPerSecond: 2_500_000,
    });
    const chunks = [];
    recorder.ondataavailable = (e) => { if (e.data.size > 0) chunks.push(e.data); };
    recorder.start(100);

    const totalMs = draftData.scenes.reduce((s, sc) => s + (sc.durationSeconds || 5) * 1000, 0);
    let globalElapsed = 0;

    const drawCover = (el) => {
      if (!el) {
        ctx.fillStyle = "#0d0d12";
        ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);
        return;
      }
      const naturalW = el.naturalWidth || el.videoWidth || CANVAS_W;
      const naturalH = el.naturalHeight || el.videoHeight || CANVAS_H;
      if (!naturalW || !naturalH) {
        ctx.fillStyle = "#0d0d12";
        ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);
        return;
      }
      const ir = naturalW / naturalH;
      const cr = CANVAS_W / CANVAS_H;
      let dw, dh, dx, dy;
      if (ir > cr) { dh = CANVAS_H; dw = dh * ir; dx = (CANVAS_W - dw) / 2; dy = 0; }
      else { dw = CANVAS_W; dh = dw / ir; dx = 0; dy = (CANVAS_H - dh) / 2; }
      try { ctx.drawImage(el, dx, dy, dw, dh); } catch (_) {
        ctx.fillStyle = "#0d0d12";
        ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);
      }
    };

    for (let i = 0; i < draftData.scenes.length; i++) {
      const scene = draftData.scenes[i];
      const sceneMs = (scene.durationSeconds || 5) * 1000;
      const media = loadedMedia[i] || null;
      const currentMedia = (mediaData || [])[i];

      if (currentMedia?.audioUrls?.[0]) {
        try {
          const resp = await fetch(currentMedia.audioUrls[0]);
          const buf = await resp.arrayBuffer();
          const audioBuf = await audioCtx.decodeAudioData(buf);
          const src = audioCtx.createBufferSource();
          src.buffer = audioBuf;
          src.connect(audioDest);
          src.start();
        } catch (e) {
          console.warn(`Scene ${i + 1} audio decode failed:`, e.message);
        }
      }

      const totalFrames = Math.ceil(sceneMs / FRAME_MS);
      for (let f = 0; f < totalFrames; f++) {
        // Draw background
        if (media) drawCover(media.el);
        else { ctx.fillStyle = "#0d0d12"; ctx.fillRect(0, 0, CANVAS_W, CANVAS_H); }

        // Gradient overlay
        const grad = ctx.createLinearGradient(0, CANVAS_H * 0.42, 0, CANVAS_H);
        grad.addColorStop(0, "rgba(0,0,0,0)");
        grad.addColorStop(1, "rgba(0,0,0,0.72)");
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);

        if (scene.textOverlay) {
          ctx.save();
          ctx.font = "bold 64px Arial, sans-serif";
          ctx.fillStyle = "#FFFFFF";
          ctx.textAlign = "center";
          ctx.textBaseline = "top";
          ctx.shadowColor = "rgba(0,0,0,0.85)";
          ctx.shadowBlur = 14;
          ctx.fillText(scene.textOverlay, CANVAS_W / 2, 280);
          ctx.restore();
        }

        if (scene.voiceover) {
          ctx.save();
          ctx.font = "44px Arial, sans-serif";
          ctx.fillStyle = "rgba(255,255,255,0.95)";
          ctx.textAlign = "center";
          ctx.textBaseline = "top";
          ctx.shadowColor = "rgba(0,0,0,0.9)";
          ctx.shadowBlur = 10;
          wrapTextCanvas(ctx, scene.voiceover, CANVAS_W / 2 - (CANVAS_W - 120) / 2, CANVAS_H - 300, CANVAS_W - 120, 54);
          ctx.restore();
        }

        globalElapsed += FRAME_MS;
        setExportProgress(Math.min(Math.round((globalElapsed / totalMs) * 100), 99));
        await new Promise((res) => setTimeout(res, FRAME_MS));
      }
    }

    await new Promise((res) => setTimeout(res, 300));
    recorder.stop();
    await new Promise((res) => { recorder.onstop = res; });

    // Stop any pre-loaded videos
    loadedMedia.forEach((m) => { if (m?.type === "video") m.el.pause(); });

    const blob = new Blob(chunks, { type: mimeType });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `sceneflow-${Date.now()}.webm`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 30_000);

    audioCtx.close();
    setExportProgress(100);
    setTimeout(() => { setIsExporting(false); setExportProgress(0); }, 1500);
  };

  if (!draftData?.scenes?.length) return null;

  const currentScene = draftData.scenes[currentSceneIndex];
  const currentMedia = mediaData[currentSceneIndex];
  const hasVideoClip = !!currentMedia?.videoUrl;

  return (
    <div className={styles.wrapper}>
      {/* ---- Main Phone Frame ---- */}
      <div className={styles.playerContainer}>
        <div className={styles.imagePlaceholder} />

        {/* Video background (Pexels clips) */}
        {hasVideoClip && (
          <video
            key={currentMedia.videoUrl}
            ref={(el) => { if (el) videoRefs.current[currentSceneIndex] = el; }}
            className={styles.sceneVideo}
            src={currentMedia.videoUrl}
            autoPlay
            muted
            loop
            playsInline
          />
        )}

        {/* Static image background (AI-generated) */}
        {!hasVideoClip && currentMedia?.imageUrl && (
          <div
            className={styles.sceneImage}
            style={{
              backgroundImage: imageLoaded[currentSceneIndex]
                ? `url(${currentMedia.imageUrl})`
                : "none",
              opacity: imageLoaded[currentSceneIndex] ? 1 : 0,
            }}
          />
        )}

        {/* Pre-load ALL scene images in parallel so switching scenes is instant */}
        {(mediaData || []).map((m, i) =>
          !m?.videoUrl && m?.imageUrl ? (
            <img
              key={`preload-${i}`}
              src={m.imageUrl}
              alt=""
              crossOrigin="anonymous"
              style={{ display: "none" }}
              onLoad={() => setImageLoaded((prev) => ({ ...prev, [i]: true }))}
              onError={() => console.warn(`Scene ${i + 1} image failed to load`)}
            />
          ) : null
        )}

        <div className={styles.sceneInfo}>
          Scene {currentSceneIndex + 1} / {draftData.scenes.length}
          {hasVideoClip && <span style={{ marginLeft: "0.4rem", fontSize: "0.62rem", opacity: 0.7 }}>▶ video</span>}
        </div>

        {currentScene.mood && <div className={styles.moodBadge}>{currentScene.mood}</div>}

        <div className={styles.overlay} />

        {currentScene.textOverlay && (
          <div className={styles.textOverlay}>{currentScene.textOverlay}</div>
        )}

        <div className={styles.captions}>{currentScene.voiceover}</div>

        <div className={styles.controls}>
          <button className={styles.playButton} onClick={togglePlay} id="play-pause-btn">
            {isPlaying ? "⏸" : "▶"}
          </button>
          <div className={styles.progressBar}>
            <div className={styles.progressFill} style={{ width: `${progress}%` }} />
          </div>
          <span className={styles.timeLabel}>{currentScene.durationSeconds || 5}s</span>
        </div>
      </div>

      {/* ---- Scene Thumbnails strip ---- */}
      <div className={styles.sceneStrip}>
        {draftData.scenes.map((scene, i) => {
          const m = mediaData[i];
          return (
            <button
              key={i}
              className={`${styles.sceneThumbnail} ${i === currentSceneIndex ? styles.activeThumbnail : ""}`}
              onClick={() => handleSceneClick(i)}
              title={`Scene ${i + 1}`}
            >
              {m?.videoUrl ? (
                <div className={styles.thumbVideo}>▶</div>
              ) : m?.imageUrl ? (
                <div
                  className={styles.thumbImage}
                  style={{
                    backgroundImage: imageLoaded[i] ? `url(${m.imageUrl})` : "none",
                    backgroundColor: imageLoaded[i] ? "transparent" : "#1e2128",
                  }}
                />
              ) : (
                <div className={styles.thumbPlaceholder}>{i + 1}</div>
              )}
              <span className={styles.thumbLabel}>S{i + 1}</span>
            </button>
          );
        })}
      </div>

      {/* ---- Export Button ---- */}
      <div className={styles.exportSection}>
        {isExporting ? (
          <div className={styles.exportProgress}>
            <div className={styles.exportProgressLabel}>Rendering video… {exportProgress}%</div>
            <div className={styles.exportProgressTrack}>
              <div className={styles.exportProgressFill} style={{ width: `${exportProgress}%` }} />
            </div>
            <p className={styles.exportNote}>Keep this tab open — renders in real time.</p>
          </div>
        ) : (
          <button className={styles.exportBtn} onClick={exportVideoFile} id="export-video-btn">
            ⬇ Download as Video (.webm)
          </button>
        )}
      </div>
    </div>
  );
}
