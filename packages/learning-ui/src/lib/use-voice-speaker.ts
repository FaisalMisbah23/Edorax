"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useHydrated } from "./use-browser-storage";

export type VoiceTtsFetcher = (sentence: string, signal: AbortSignal) => Promise<Blob | null>;

function hasSpeechSynthesis(): boolean {
  return typeof window !== "undefined" && typeof window.speechSynthesis !== "undefined" && typeof SpeechSynthesisUtterance !== "undefined";
}

export function useVoiceSpeaker(options: { fetchAudio?: VoiceTtsFetcher } = {}) {
  const hydrated = useHydrated();
  const [muted, setMutedState] = useState(false);
  const [speaking, setSpeaking] = useState(false);

  const mutedRef = useRef(false);
  const queueRef = useRef<string[]>([]);
  const processingRef = useRef(false);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const fetchAudioRef = useRef(options.fetchAudio);

  useEffect(() => {
    fetchAudioRef.current = options.fetchAudio;
  }, [options.fetchAudio]);

  const supported = hydrated && (Boolean(options.fetchAudio) || hasSpeechSynthesis());

  const stop = useCallback(() => {
    queueRef.current = [];
    processingRef.current = false;
    abortRef.current?.abort();
    abortRef.current = null;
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
      utterance.rate = 1.0;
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

      signal.addEventListener("abort", () => {
        audio.pause();
        finish();
      }, { once: true });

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
      const sentence = queueRef.current.shift();
      if (!sentence) continue;

      const controller = new AbortController();
      abortRef.current = controller;

      let spokenViaServer = false;
      const fetcher = fetchAudioRef.current;
      if (fetcher) {
        try {
          const blob = await fetcher(sentence, controller.signal);
          if (blob && !controller.signal.aborted && !mutedRef.current) {
            await playBlob(blob, controller.signal);
            spokenViaServer = true;
          }
        } catch {
          // Fall back silently to browser SpeechSynthesis.
        }
      }

      if (!spokenViaServer && !controller.signal.aborted && !mutedRef.current) {
        await speakWithBrowser(sentence);
      }
    }

    abortRef.current = null;
    processingRef.current = false;
    setSpeaking(false);
  }, [playBlob, speakWithBrowser]);

  const enqueue = useCallback(
    (sentence: string) => {
      const cleaned = sentence.trim();
      if (!cleaned || mutedRef.current) return;
      queueRef.current.push(cleaned);
      void drainQueue();
    },
    [drainQueue]
  );

  const speakNow = useCallback(
    (text: string) => {
      stop();
      if (mutedRef.current) return;
      const cleaned = text.trim();
      if (!cleaned) return;
      queueRef.current.push(cleaned);
      void drainQueue();
    },
    [drainQueue, stop]
  );

  useEffect(() => stop, [stop]);

  return {
    supported,
    speaking,
    muted,
    setMuted,
    enqueue,
    speakNow,
    stop,
  };
}
