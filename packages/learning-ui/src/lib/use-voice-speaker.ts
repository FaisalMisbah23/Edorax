"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useHydrated } from "./use-browser-storage";

export type VoiceTtsFetcher = (sentence: string, signal: AbortSignal) => Promise<Blob | null>;

type QueuedItem = {
  sentence: string;
  controller: AbortController;
  audioPromise: Promise<Blob | null> | null;
};

function hasSpeechSynthesis(): boolean {
  return (
    typeof window !== "undefined" &&
    typeof window.speechSynthesis !== "undefined" &&
    typeof SpeechSynthesisUtterance !== "undefined"
  );
}

const PREFERRED_VOICE_PATTERNS = [
  /google us english/i,
  /google uk english/i,
  /natural/i,
  /neural/i,
  /aria|jenny|guy|samantha|daniel|karen|serena/i,
  /^en[-_]us/i,
  /^en/i,
];

function pickBestBrowserVoice(): SpeechSynthesisVoice | null {
  if (!hasSpeechSynthesis()) return null;
  const voices = window.speechSynthesis.getVoices();
  if (!voices.length) return null;
  for (const pattern of PREFERRED_VOICE_PATTERNS) {
    const match = voices.find((v) => pattern.test(v.name) || pattern.test(v.lang));
    if (match) return match;
  }
  return voices[0] ?? null;
}

export function useVoiceSpeaker(options: { fetchAudio?: VoiceTtsFetcher } = {}) {
  const hydrated = useHydrated();
  const [muted, setMutedState] = useState(false);
  const [speaking, setSpeaking] = useState(false);

  const mutedRef = useRef(false);
  const queueRef = useRef<QueuedItem[]>([]);
  const processingRef = useRef(false);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const activeControllerRef = useRef<AbortController | null>(null);
  const fetchAudioRef = useRef(options.fetchAudio);

  useEffect(() => {
    fetchAudioRef.current = options.fetchAudio;
  }, [options.fetchAudio]);

  const supported = hydrated && (Boolean(options.fetchAudio) || hasSpeechSynthesis());

  const stop = useCallback(() => {
    for (const item of queueRef.current) {
      item.controller.abort();
    }
    queueRef.current = [];
    processingRef.current = false;
    activeControllerRef.current?.abort();
    activeControllerRef.current = null;
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.src = "";
      audioRef.current = null;
    }
    if (hasSpeechSynthesis()) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // Ignore synthesis cancel errors.
      }
    }
    setSpeaking(false);
  }, []);

  const setMuted = useCallback(
    (next: boolean) => {
      mutedRef.current = next;
      setMutedState(next);
      if (next) stop();
    },
    [stop]
  );

  const speakWithBrowser = useCallback((sentence: string): Promise<void> => {
    return new Promise((resolve) => {
      if (!hasSpeechSynthesis() || mutedRef.current) {
        resolve();
        return;
      }
      const utterance = new SpeechSynthesisUtterance(sentence);
      const bestVoice = pickBestBrowserVoice();
      if (bestVoice) utterance.voice = bestVoice;
      utterance.lang = bestVoice?.lang ?? "en-US";
      utterance.rate = 1.02;
      utterance.pitch = 1.0;
      utterance.onend = () => resolve();
      utterance.onerror = () => resolve();
      try {
        window.speechSynthesis.speak(utterance);
      } catch {
        resolve();
      }
    });
  }, []);

  const playBlob = useCallback((blob: Blob, signal: AbortSignal): Promise<void> => {
    return new Promise((resolve) => {
      if (signal.aborted || mutedRef.current) {
        resolve();
        return;
      }
      const url = URL.createObjectURL(blob);
      const audio = new Audio(url);
      audioRef.current = audio;

      const finish = () => {
        URL.revokeObjectURL(url);
        if (audioRef.current === audio) audioRef.current = null;
        resolve();
      };

      signal.addEventListener(
        "abort",
        () => {
          audio.pause();
          finish();
        },
        { once: true }
      );

      audio.onended = finish;
      audio.onerror = finish;
      void audio.play().catch(finish);
    });
  }, []);

  const drainQueue = useCallback(async () => {
    if (processingRef.current) return;
    processingRef.current = true;
    setSpeaking(true);

    while (queueRef.current.length > 0 && !mutedRef.current) {
      const item = queueRef.current.shift();
      if (!item || item.controller.signal.aborted) continue;

      activeControllerRef.current = item.controller;
      let spokenViaServer = false;

      if (item.audioPromise) {
        try {
          const blob = await item.audioPromise;
          if (blob && !item.controller.signal.aborted && !mutedRef.current) {
            await playBlob(blob, item.controller.signal);
            spokenViaServer = true;
          }
        } catch {
          // Do not mix robotic browser speech mid-session when server TTS is configured.
        }
      }

      if (!item.audioPromise && !spokenViaServer && !item.controller.signal.aborted && !mutedRef.current) {
        await speakWithBrowser(item.sentence);
      }
    }

    activeControllerRef.current = null;
    processingRef.current = false;
    setSpeaking(false);
  }, [playBlob, speakWithBrowser]);

  const makeItem = useCallback((cleaned: string): QueuedItem => {
    const controller = new AbortController();
    const fetcher = fetchAudioRef.current;
    // Prefetch neural audio immediately so consecutive sentences play without gaps.
    const audioPromise = fetcher ? fetcher(cleaned, controller.signal).catch(() => null) : null;
    return { sentence: cleaned, controller, audioPromise };
  }, []);

  const enqueue = useCallback(
    (sentence: string) => {
      const cleaned = sentence.trim();
      if (!cleaned || mutedRef.current) return;
      queueRef.current.push(makeItem(cleaned));
      void drainQueue();
    },
    [drainQueue, makeItem]
  );

  const speakNow = useCallback(
    (text: string) => {
      stop();
      if (mutedRef.current) return;
      const cleaned = text.trim();
      if (!cleaned) return;
      queueRef.current.push(makeItem(cleaned));
      void drainQueue();
    },
    [drainQueue, makeItem, stop]
  );

  useEffect(() => stop, [stop]);

  return useMemo(
    () => ({
      supported,
      speaking,
      muted,
      setMuted,
      enqueue,
      speakNow,
      stop,
    }),
    [enqueue, muted, setMuted, speakNow, speaking, stop, supported]
  );
}
