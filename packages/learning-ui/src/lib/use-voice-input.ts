/// <reference path="../types/speech-recognition.d.ts" />

"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useHydrated } from "./use-browser-storage";

type SpeechRecognitionCtor = new () => SpeechRecognition;

export type VoiceAudioTranscriber = (audio: Blob) => Promise<string>;

function getSpeechRecognition(): SpeechRecognitionCtor | null {
  if (typeof window === "undefined") return null;
  const w = window as Window & {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

function hasMediaRecorder(): boolean {
  return (
    typeof window !== "undefined" &&
    typeof MediaRecorder !== "undefined" &&
    typeof navigator !== "undefined" &&
    Boolean(navigator.mediaDevices?.getUserMedia)
  );
}

function pickAudioMimeType(): string {
  if (typeof MediaRecorder === "undefined" || typeof MediaRecorder.isTypeSupported !== "function") {
    return "audio/webm";
  }
  const candidates = [
    "audio/webm;codecs=opus",
    "audio/webm",
    "audio/ogg;codecs=opus",
    "audio/mp4",
  ];
  for (const candidate of candidates) {
    if (MediaRecorder.isTypeSupported(candidate)) return candidate;
  }
  return "";
}

export type UseVoiceInputOptions = {
  /** When true, commits and calls onFinalCommit automatically after silenceMs of pause. */
  handsFree?: boolean;
  silenceMs?: number;
  onFinalCommit?: (text: string) => void;
  /** Optional server-side ephemeral audio transcriber (higher accuracy across browsers and accents). */
  transcribeAudio?: VoiceAudioTranscriber;
};

const SPEECH_THRESHOLD = 0.012;

export function useVoiceInput(options: UseVoiceInputOptions = {}) {
  const { handsFree = false, silenceMs = 2400, onFinalCommit, transcribeAudio } = options;
  const hydrated = useHydrated();
  const canRecord = hydrated && Boolean(transcribeAudio) && hasMediaRecorder();
  const canSpeech = hydrated && Boolean(getSpeechRecognition());
  const supported = canRecord || canSpeech;

  const [listening, setListening] = useState(false);
  const [transcribing, setTranscribing] = useState(false);
  const [audioLevel, setAudioLevel] = useState(0);
  const [finalText, setFinalText] = useState("");
  const [interimText, setInterimText] = useState("");
  const [error, setError] = useState<string | null>(null);

  // Refs shared across both engines
  const modeRef = useRef<"recorder" | "speech" | null>(null);
  const wantListeningRef = useRef(false);
  const onCommitRef = useRef(onFinalCommit);
  const handsFreeRef = useRef(handsFree);
  const transcribeRef = useRef(transcribeAudio);

  // SpeechRecognition refs (also used as live preview + fallback in recorder mode)
  const recognitionRef = useRef<SpeechRecognition | null>(null);
  const baseTextRef = useRef("");
  const finalRef = useRef("");
  const interimRef = useRef("");
  const silenceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const stopResolveRef = useRef<((text: string) => void) | null>(null);

  // MediaRecorder + level meter refs
  const streamRef = useRef<MediaStream | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const meterFrameRef = useRef<number | null>(null);
  const heardSpeechRef = useRef(false);
  const lastSpeechAtRef = useRef(0);
  const recordingStartedAtRef = useRef(0);

  useEffect(() => {
    onCommitRef.current = onFinalCommit;
    handsFreeRef.current = handsFree;
    transcribeRef.current = transcribeAudio;
  }, [onFinalCommit, handsFree, transcribeAudio]);

  const clearTimer = useCallback(() => {
    if (silenceTimerRef.current) {
      clearTimeout(silenceTimerRef.current);
      silenceTimerRef.current = null;
    }
  }, []);

  const stopPreviewRecognition = useCallback((): string => {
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
    return [baseTextRef.current, finalRef.current, interimRef.current].filter(Boolean).join(" ").trim();
  }, []);

  const cleanupMedia = useCallback(() => {
    if (meterFrameRef.current !== null) {
      cancelAnimationFrame(meterFrameRef.current);
      meterFrameRef.current = null;
    }
    if (audioCtxRef.current) {
      void audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }
    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) {
        track.stop();
      }
      streamRef.current = null;
    }
    setAudioLevel(0);
  }, []);

  const clear = useCallback(() => {
    clearTimer();
    baseTextRef.current = "";
    finalRef.current = "";
    interimRef.current = "";
    setFinalText("");
    setInterimText("");
    setError(null);
  }, [clearTimer]);

  const startLivePreviewSpeech = useCallback(() => {
    const Ctor = getSpeechRecognition();
    if (!Ctor) return;

    const spawnPreview = () => {
      if (!wantListeningRef.current) return;
      const recognition = new Ctor();
      recognition.continuous = true;
      recognition.interimResults = true;
      recognition.lang = typeof navigator !== "undefined" ? navigator.language || "en-US" : "en-US";

      recognition.onresult = (event: SpeechRecognitionEvent) => {
        let sessionFinal = "";
        let sessionInterim = "";
        for (let i = 0; i < event.results.length; i += 1) {
          const result = event.results[i];
          const piece = result[0]?.transcript ?? "";
          if (result.isFinal) sessionFinal += piece;
          else sessionInterim += piece;
        }
        finalRef.current = sessionFinal.trim();
        interimRef.current = sessionInterim.trim();
        setFinalText([baseTextRef.current, finalRef.current].filter(Boolean).join(" ").trim());
        setInterimText(interimRef.current);
      };

      recognition.onerror = () => {
        // Preview is best-effort; MediaRecorder remains primary.
      };

      recognition.onend = () => {
        const carried = [baseTextRef.current, finalRef.current].filter(Boolean).join(" ").trim();
        if (wantListeningRef.current && modeRef.current === "recorder") {
          baseTextRef.current = carried;
          finalRef.current = "";
          interimRef.current = "";
          setFinalText(carried);
          setInterimText("");
          try {
            spawnPreview();
          } catch {
            // Best-effort live preview only.
          }
        }
      };

      recognitionRef.current = recognition;
      try {
        recognition.start();
      } catch {
        // Ignore if browser refuses concurrent recognition.
      }
    };

    spawnPreview();
  }, []);

  const stopRecorderAndTranscribe = useCallback(
    async (cancelOnly: boolean): Promise<string> => {
      wantListeningRef.current = false;
      const previewTranscript = stopPreviewRecognition();
      const recorder = recorderRef.current;
      recorderRef.current = null;
      modeRef.current = null;
      setListening(false);

      if (!recorder || recorder.state === "inactive") {
        cleanupMedia();
        return cancelOnly ? "" : previewTranscript;
      }

      const blob = await new Promise<Blob>((resolve) => {
        const mimeType = recorder.mimeType || "audio/webm";
        recorder.onstop = () => {
          resolve(new Blob(chunksRef.current, { type: mimeType }));
        };
        try {
          recorder.stop();
        } catch {
          resolve(new Blob(chunksRef.current, { type: mimeType }));
        }
      });

      const hadSpeech = heardSpeechRef.current;
      const elapsedMs = Date.now() - recordingStartedAtRef.current;
      chunksRef.current = [];
      cleanupMedia();

      if (cancelOnly) return "";
      if (blob.size < 400 || elapsedMs < 250) {
        if (previewTranscript) return previewTranscript;
        setError("Recording was too short. Tap the mic, speak your answer, then tap again to send.");
        return "";
      }
      if (!hadSpeech && !previewTranscript && blob.size < 2000) {
        setError("No voice was detected on your microphone. Check your system mic input or type below.");
        return "";
      }

      const transcriber = transcribeRef.current;
      if (!transcriber) return previewTranscript;

      setTranscribing(true);
      setError(null);
      try {
        const serverText = (await transcriber(blob)).trim();
        const chosen = serverText || previewTranscript;
        if (!chosen) {
          setError("Could not recognize clear words from that recording. Speak closer to the mic or type below.");
          return "";
        }
        finalRef.current = chosen;
        setFinalText(chosen);
        setInterimText("");
        return chosen;
      } catch (caught) {
        // Fall back to live browser transcript if server STT had a transient hiccup.
        if (previewTranscript) {
          finalRef.current = previewTranscript;
          setFinalText(previewTranscript);
          setInterimText("");
          return previewTranscript;
        }
        const msg =
          caught instanceof Error && caught.message
            ? caught.message
            : "Could not transcribe your recording. Try again or type below.";
        setError(msg);
        return "";
      } finally {
        setTranscribing(false);
      }
    },
    [cleanupMedia, stopPreviewRecognition]
  );

  const stopSpeech = useCallback(async (cancelOnly: boolean): Promise<string> => {
    wantListeningRef.current = false;
    clearTimer();
    const recognition = recognitionRef.current;
    recognitionRef.current = null;
    modeRef.current = null;
    setListening(false);

    if (recognition && !cancelOnly) {
      await new Promise<void>((resolve) => {
        const timer = setTimeout(() => {
          stopResolveRef.current = null;
          resolve();
        }, 350);
        stopResolveRef.current = () => {
          clearTimeout(timer);
          stopResolveRef.current = null;
          resolve();
        };
        try {
          recognition.stop();
        } catch {
          clearTimeout(timer);
          stopResolveRef.current = null;
          resolve();
        }
      });
    } else if (recognition) {
      try {
        recognition.onend = null;
        recognition.stop();
      } catch {
        // Ignore already-stopped recognition errors.
      }
    }

    const combined = [baseTextRef.current, finalRef.current, interimRef.current].filter(Boolean).join(" ").trim();
    baseTextRef.current = "";
    finalRef.current = cancelOnly ? "" : combined;
    interimRef.current = "";
    setFinalText(cancelOnly ? "" : combined);
    setInterimText("");
    return cancelOnly ? "" : combined;
  }, [clearTimer]);

  const stop = useCallback(async (): Promise<string> => {
    if (modeRef.current === "recorder") {
      return stopRecorderAndTranscribe(false);
    }
    if (modeRef.current === "speech") {
      return stopSpeech(false);
    }
    wantListeningRef.current = false;
    setListening(false);
    cleanupMedia();
    return "";
  }, [cleanupMedia, stopRecorderAndTranscribe, stopSpeech]);

  const cancel = useCallback(() => {
    if (modeRef.current === "recorder") {
      void stopRecorderAndTranscribe(true);
      return;
    }
    if (modeRef.current === "speech") {
      void stopSpeech(true);
      return;
    }
    wantListeningRef.current = false;
    setListening(false);
    cleanupMedia();
  }, [cleanupMedia, stopRecorderAndTranscribe, stopSpeech]);

  const startRecorder = useCallback(async (): Promise<boolean> => {
    clear();
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
      streamRef.current = stream;

      const mimeType = pickAudioMimeType();
      const recorder = mimeType
        ? new MediaRecorder(stream, { mimeType, audioBitsPerSecond: 24_000 })
        : new MediaRecorder(stream, { audioBitsPerSecond: 24_000 });
      chunksRef.current = [];
      recorder.ondataavailable = (event) => {
        if (event.data && event.data.size > 0) {
          chunksRef.current.push(event.data);
        }
      };

      const AudioCtx = window.AudioContext || (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      heardSpeechRef.current = false;
      lastSpeechAtRef.current = Date.now();
      recordingStartedAtRef.current = Date.now();

      if (AudioCtx) {
        const ctx = new AudioCtx();
        audioCtxRef.current = ctx;
        const source = ctx.createMediaStreamSource(stream);
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 1024;
        source.connect(analyser);
        const samples = new Uint8Array(analyser.fftSize);

        const tick = () => {
          if (!wantListeningRef.current) return;
          analyser.getByteTimeDomainData(samples);
          let sumSq = 0;
          for (let i = 0; i < samples.length; i += 1) {
            const norm = (samples[i] - 128) / 128;
            sumSq += norm * norm;
          }
          const rms = Math.sqrt(sumSq / samples.length);
          const scaled = Math.min(1, rms * 8);
          setAudioLevel(scaled);

          const now = Date.now();
          if (rms >= SPEECH_THRESHOLD) {
            heardSpeechRef.current = true;
            lastSpeechAtRef.current = now;
          } else if (handsFreeRef.current && heardSpeechRef.current && now - lastSpeechAtRef.current >= silenceMs) {
            void stopRecorderAndTranscribe(false).then((committed) => {
              if (committed) {
                clear();
                onCommitRef.current?.(committed);
              }
            });
            return;
          }

          if (now - recordingStartedAtRef.current >= 60_000) {
            void stopRecorderAndTranscribe(false).then((committed) => {
              if (committed) {
                clear();
                onCommitRef.current?.(committed);
              }
            });
            return;
          }

          meterFrameRef.current = requestAnimationFrame(tick);
        };
        meterFrameRef.current = requestAnimationFrame(tick);
      } else {
        heardSpeechRef.current = true;
      }

      recorderRef.current = recorder;
      modeRef.current = "recorder";
      wantListeningRef.current = true;
      recorder.start(250);
      setListening(true);

      // Run browser SpeechRecognition in parallel for instant live captions while speaking.
      startLivePreviewSpeech();
      return true;
    } catch {
      cleanupMedia();
      setError("Microphone access was blocked or unavailable. Allow mic permission in your browser or type below.");
      setListening(false);
      return false;
    }
  }, [cleanupMedia, clear, silenceMs, startLivePreviewSpeech, stopRecorderAndTranscribe]);

  const startSpeech = useCallback((): boolean => {
    const Ctor = getSpeechRecognition();
    if (!Ctor) {
      setError("Microphone dictation is not supported in this browser. Type your answer below.");
      return false;
    }
    clear();
    wantListeningRef.current = true;
    modeRef.current = "speech";

    const spawn = () => {
      const recognition = new Ctor();
      recognition.continuous = true;
      recognition.interimResults = true;
      recognition.lang = typeof navigator !== "undefined" ? navigator.language || "en-US" : "en-US";

      recognition.onresult = (event: SpeechRecognitionEvent) => {
        let sessionFinal = "";
        let sessionInterim = "";
        for (let i = 0; i < event.results.length; i += 1) {
          const result = event.results[i];
          const piece = result[0]?.transcript ?? "";
          if (result.isFinal) sessionFinal += piece;
          else sessionInterim += piece;
        }
        finalRef.current = sessionFinal.trim();
        interimRef.current = sessionInterim.trim();
        setFinalText([baseTextRef.current, finalRef.current].filter(Boolean).join(" ").trim());
        setInterimText(interimRef.current);

        if (handsFreeRef.current) {
          clearTimer();
          const candidate = [baseTextRef.current, finalRef.current, interimRef.current].filter(Boolean).join(" ").trim();
          if (candidate) {
            silenceTimerRef.current = setTimeout(() => {
              void stopSpeech(false).then((committedText) => {
                if (committedText) {
                  clear();
                  onCommitRef.current?.(committedText);
                }
              });
            }, silenceMs);
          }
        }
      };

      recognition.onerror = (event: Event) => {
        const code = (event as Event & { error?: string }).error;
        if (code === "no-speech" || code === "aborted") {
          return;
        }
        clearTimer();
        wantListeningRef.current = false;
        setError("Could not hear the microphone. Check browser permissions or type instead.");
        setListening(false);
      };

      recognition.onend = () => {
        const carried = [baseTextRef.current, finalRef.current].filter(Boolean).join(" ").trim();
        if (wantListeningRef.current) {
          baseTextRef.current = carried;
          finalRef.current = "";
          interimRef.current = "";
          setFinalText(carried);
          setInterimText("");
          try {
            spawn();
            return;
          } catch {
            // Fall through to clean stop if restart fails.
          }
        }
        clearTimer();
        setListening(false);
        stopResolveRef.current?.(carried);
      };

      recognitionRef.current = recognition;
      recognition.start();
    };

    try {
      spawn();
      setListening(true);
      return true;
    } catch {
      wantListeningRef.current = false;
      modeRef.current = null;
      setError("Could not start the microphone. Try again or type instead.");
      setListening(false);
      return false;
    }
  }, [clear, clearTimer, silenceMs, stopSpeech]);

  const start = useCallback(async (): Promise<boolean> => {
    if (transcribeRef.current && hasMediaRecorder()) {
      return startRecorder();
    }
    return startSpeech();
  }, [startRecorder, startSpeech]);

  useEffect(() => {
    return () => {
      wantListeningRef.current = false;
      clearTimer();
      cleanupMedia();
      try {
        recorderRef.current?.stop();
      } catch {
        // Ignore cleanup errors.
      }
      try {
        recognitionRef.current?.stop();
      } catch {
        // Ignore cleanup errors.
      }
    };
  }, [cleanupMedia, clearTimer]);

  const liveTranscript = [finalText, interimText].filter(Boolean).join(" ").trim();

  return {
    supported,
    listening,
    transcribing,
    audioLevel,
    usingRecorder: canRecord,
    finalText,
    interimText,
    liveTranscript,
    error,
    start,
    stop,
    cancel,
    clear,
  };
}
