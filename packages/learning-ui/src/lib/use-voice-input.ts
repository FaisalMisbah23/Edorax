/// <reference path="../types/speech-recognition.d.ts" />

"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useHydrated } from "./use-browser-storage";

type SpeechRecognitionCtor = new () => SpeechRecognition;

function getSpeechRecognition(): SpeechRecognitionCtor | null {
  if (typeof window === "undefined") return null;
  const w = window as Window & {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

export type UseVoiceInputOptions = {
  /** When true, commits and calls onFinalCommit automatically after silenceMs of pause. */
  handsFree?: boolean;
  silenceMs?: number;
  onFinalCommit?: (text: string) => void;
};

export function useVoiceInput(options: UseVoiceInputOptions = {}) {
  const { handsFree = false, silenceMs = 1800, onFinalCommit } = options;
  const hydrated = useHydrated();
  const supported = hydrated && Boolean(getSpeechRecognition());

  const [listening, setListening] = useState(false);
  const [finalText, setFinalText] = useState("");
  const [interimText, setInterimText] = useState("");
  const [error, setError] = useState<string | null>(null);

  const recognitionRef = useRef<SpeechRecognition | null>(null);
  const finalRef = useRef("");
  const interimRef = useRef("");
  const silenceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const onCommitRef = useRef(onFinalCommit);
  const handsFreeRef = useRef(handsFree);

  useEffect(() => {
    onCommitRef.current = onFinalCommit;
    handsFreeRef.current = handsFree;
  }, [onFinalCommit, handsFree]);

  const clearTimer = useCallback(() => {
    if (silenceTimerRef.current) {
      clearTimeout(silenceTimerRef.current);
      silenceTimerRef.current = null;
    }
  }, []);

  const clear = useCallback(() => {
    clearTimer();
    finalRef.current = "";
    interimRef.current = "";
    setFinalText("");
    setInterimText("");
    setError(null);
  }, [clearTimer]);

  const stop = useCallback((): string => {
    clearTimer();
    const recognition = recognitionRef.current;
    recognitionRef.current = null;
    if (recognition) {
      try {
        recognition.onend = null;
        recognition.stop();
      } catch {
        // Ignore already-stopped recognition errors.
      }
    }
    setListening(false);
    const combined = [finalRef.current, interimRef.current].filter(Boolean).join(" ").trim();
    finalRef.current = combined;
    interimRef.current = "";
    setFinalText(combined);
    setInterimText("");
    return combined;
  }, [clearTimer]);

  const start = useCallback(() => {
    const Ctor = getSpeechRecognition();
    if (!Ctor) {
      setError("Microphone dictation is not supported in this browser. Type your answer below.");
      return false;
    }
    clear();
    const recognition = new Ctor();
    recognition.continuous = true;
    recognition.interimResults = true;
    recognition.lang = typeof navigator !== "undefined" ? navigator.language : "en-US";

    recognition.onresult = (event: SpeechRecognitionEvent) => {
      let interim = "";
      let committed = "";
      for (let i = event.resultIndex; i < event.results.length; i += 1) {
        const result = event.results[i];
        const piece = result[0]?.transcript ?? "";
        if (result.isFinal) committed += piece;
        else interim += piece;
      }
      if (committed.trim()) {
        finalRef.current = [finalRef.current, committed.trim()].filter(Boolean).join(" ").trim();
        setFinalText(finalRef.current);
      }
      interimRef.current = interim.trim();
      setInterimText(interimRef.current);

      if (handsFreeRef.current) {
        clearTimer();
        const candidate = [finalRef.current, interimRef.current].filter(Boolean).join(" ").trim();
        if (candidate) {
          silenceTimerRef.current = setTimeout(() => {
            const committedText = stop();
            if (committedText) {
              clear();
              onCommitRef.current?.(committedText);
            }
          }, silenceMs);
        }
      }
    };

    recognition.onerror = () => {
      clearTimer();
      setError("Could not hear the microphone. Check browser permissions or type instead.");
      setListening(false);
    };

    recognition.onend = () => {
      clearTimer();
      setListening(false);
    };

    recognitionRef.current = recognition;
    try {
      recognition.start();
      setListening(true);
      return true;
    } catch {
      setError("Could not start the microphone. Try again or type instead.");
      setListening(false);
      return false;
    }
  }, [clear, clearTimer, silenceMs, stop]);

  useEffect(() => {
    return () => {
      clearTimer();
      try {
        recognitionRef.current?.stop();
      } catch {
        // Ignore cleanup errors.
      }
    };
  }, [clearTimer]);

  const liveTranscript = [finalText, interimText].filter(Boolean).join(" ").trim();

  return {
    supported,
    listening,
    finalText,
    interimText,
    liveTranscript,
    error,
    start,
    stop,
    clear,
  };
}
