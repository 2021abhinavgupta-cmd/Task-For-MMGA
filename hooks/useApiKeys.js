"use client";
import { useState, useEffect } from "react";

const DEFAULTS = {
  scriptProvider: "gemini",
  openaiKey: "",
  geminiKey: "",
  audioProvider: "gemini-tts",   // Gemini TTS is the free default now
  elevenlabsKey: "",
  elevenlabsVoiceId: "21m00Tcm4TlvDq8ikWAM",
  openaiTtsKey: "",
  imageProvider: "pollinations",
  falaiKey: "",
  wavespeedKey: "",
  videoMode: false,
};

export function useApiKeys() {
  const [keys, setKeys] = useState(DEFAULTS);

  useEffect(() => {
    try {
      const stored = localStorage.getItem("sceneflow_api_keys");
      if (stored) setKeys({ ...DEFAULTS, ...JSON.parse(stored) });
    } catch (_) {}
  }, []);

  const updateKey = (field, value) => {
    setKeys((prev) => {
      const next = { ...prev, [field]: value };
      localStorage.setItem("sceneflow_api_keys", JSON.stringify(next));
      return next;
    });
  };

  const resetAll = () => {
    localStorage.removeItem("sceneflow_api_keys");
    setKeys(DEFAULTS);
  };

  const getScriptHeaders = () => {
    if (keys.scriptProvider === "openai" && keys.openaiKey) {
      return { "x-provider": "openai", "x-api-key": keys.openaiKey };
    }
    return { "x-provider": "gemini" };
  };

  const getAudioHeaders = () => {
    if (keys.audioProvider === "elevenlabs" && keys.elevenlabsKey) {
      return {
        "x-provider": "elevenlabs",
        "x-api-key": keys.elevenlabsKey,
        "x-voice-id": keys.elevenlabsVoiceId,
      };
    }
    if (keys.audioProvider === "openai-tts" && keys.openaiTtsKey) {
      return { "x-provider": "openai-tts", "x-api-key": keys.openaiTtsKey };
    }
    // gemini-tts and browser both handled server-side; no key sent
    return { "x-provider": keys.audioProvider || "gemini-tts" };
  };

  const getImageHeaders = () => {
    if (keys.imageProvider === "falai" && keys.falaiKey) {
      return { "x-provider": "falai", "x-api-key": keys.falaiKey };
    }
    return { "x-provider": "pollinations" };
  };

  // Returns WaveSpeed headers when video mode is on, otherwise null → image fallback
  const getVideoHeaders = () => {
    if (keys.videoMode && keys.wavespeedKey) {
      return { "x-api-key": keys.wavespeedKey };
    }
    return null;
  };

  return { keys, updateKey, resetAll, getScriptHeaders, getAudioHeaders, getImageHeaders, getVideoHeaders };
}
