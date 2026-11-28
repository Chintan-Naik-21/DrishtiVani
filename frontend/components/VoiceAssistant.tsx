"use client";

import { useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import { speakText } from "@/lib/speech";

interface SpeechRecognitionAlternativeLike {
  transcript: string;
}

interface SpeechRecognitionResultLike {
  readonly length: number;
  [index: number]: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionEventLike {
  readonly results: {
    readonly length: number;
    [index: number]: SpeechRecognitionResultLike;
  };
}

interface SpeechRecognitionErrorEventLike {
  readonly error: string;
}

interface SpeechRecognitionInstance {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  continuous: boolean;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: SpeechRecognitionErrorEventLike) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
}

type SpeechRecognitionConstructor = new () => SpeechRecognitionInstance;

declare global {
  interface Window {
    SpeechRecognition?: SpeechRecognitionConstructor;
    webkitSpeechRecognition?: SpeechRecognitionConstructor;
  }
}

const ACTIVATION_MESSAGE =
  "Voice Assistant activated. Listening for commands.";
const TRIPLE_SPACE_WINDOW_MS = 500;

export default function VoiceAssistant() {
  const router = useRouter();
  const spaceTimestampsRef = useRef<number[]>([]);
  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);
  const cancelSpeechRef = useRef<(() => void) | null>(null);
  const liveRegionRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const liveRegion = document.createElement("div");
    liveRegion.setAttribute("aria-live", "assertive");
    liveRegion.setAttribute("aria-atomic", "true");
    liveRegion.className = "sr-only";
    document.body.appendChild(liveRegion);
    liveRegionRef.current = liveRegion;

    const announceToScreenReader = (message: string) => {
      const region = liveRegionRef.current;
      if (!region) return;
      region.textContent = "";
      window.setTimeout(() => {
        if (liveRegionRef.current) {
          liveRegionRef.current.textContent = message;
        }
      }, 30);
    };

    const startListening = () => {
      const RecognitionCtor =
        window.SpeechRecognition ?? window.webkitSpeechRecognition;

      if (!RecognitionCtor) {
        speakText("Speech recognition is not supported in this browser.");
        return;
      }

      if (recognitionRef.current) {
        try {
          recognitionRef.current.abort();
        } catch {
          // Ignore abort errors on inactive instances
        }
      }

      const recognition = new RecognitionCtor();
      recognition.lang = "en-US";
      recognition.interimResults = false;
      recognition.maxAlternatives = 1;
      recognition.continuous = false;

      recognition.onresult = async (event) => {
        const transcript = Array.from(
          { length: event.results.length },
          (_, idx) => event.results[idx]?.[0]?.transcript ?? "",
        )
          .join(" ")
          .toLowerCase()
          .trim();

        try {
          recognition.stop();
        } catch {
          // Ignore stop errors if recognition already ended
        }

        if (!transcript) {
          return;
        }

        if (transcript.includes("teacher")) {
          router.push("/teacher");
          cancelSpeechRef.current = speakText("Opening teacher dashboard.");
        } else if (
          transcript.includes("student") ||
          transcript.includes("home")
        ) {
          router.push("/student");
          cancelSpeechRef.current = speakText("Opening student dashboard.");
        } else if (transcript.includes("upload")) {
          cancelSpeechRef.current = speakText("Ready to upload.");
        } else if (
          transcript.includes("go back") ||
          transcript.includes("previous page")
        ) {
          router.back();
          cancelSpeechRef.current = speakText("Going back.");
        } else if (
          transcript.includes("stop") ||
          transcript.includes("cancel")
        ) {
          cancelSpeechRef.current?.();
          if (typeof window !== "undefined" && "speechSynthesis" in window) {
            window.speechSynthesis.cancel();
          }
          cancelSpeechRef.current = speakText("Cancelled.");
        } else if (transcript.includes("help")) {
          cancelSpeechRef.current = speakText(
            "You can say Open teacher, Open student, Upload, Go back, Stop, or ask any question.",
          );
        } else {
          cancelSpeechRef.current = speakText("Thinking...");
          try {
            const response = await fetch(
              "http://127.0.0.1:8000/api/v1/chat/ask",
              {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ question: transcript }),
              },
            );

            if (!response.ok) {
              throw new Error(`Request failed with status ${response.status}`);
            }

            const data = (await response.json()) as { answer?: string };
            cancelSpeechRef.current?.();
            if (typeof window !== "undefined" && "speechSynthesis" in window) {
              window.speechSynthesis.cancel();
            }
            if (data.answer) {
              cancelSpeechRef.current = speakText(data.answer);
            }
          } catch {
            cancelSpeechRef.current?.();
            if (typeof window !== "undefined" && "speechSynthesis" in window) {
              window.speechSynthesis.cancel();
            }
            cancelSpeechRef.current = speakText(
              "AI service is currently offline. But you can still say 'Open student' or 'Open teacher' to navigate.",
            );
          }
        }
      };

      recognition.onerror = (event) => {
        if (
          event.error === "not-allowed" ||
          event.error === "service-not-allowed"
        ) {
          cancelSpeechRef.current = speakText("Microphone access denied.");
        }
      };

      recognition.onend = () => {
        if (recognitionRef.current === recognition) {
          recognitionRef.current = null;
        }
      };

      recognitionRef.current = recognition;
      try {
        recognition.start();
      } catch {
        cancelSpeechRef.current = speakText("Microphone access denied.");
      }
    };

    const activateAssistant = () => {
      cancelSpeechRef.current?.();
      announceToScreenReader(ACTIVATION_MESSAGE);
      cancelSpeechRef.current = speakText(ACTIVATION_MESSAGE, {
        onComplete: startListening,
        onError: startListening,
      });
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.code !== "Space" && event.key !== " ") {
        return;
      }
      if (event.repeat) {
        return;
      }

      const target = event.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.isContentEditable)
      ) {
        return;
      }

      const now = Date.now();
      const recent = spaceTimestampsRef.current.filter(
        (ts) => now - ts <= TRIPLE_SPACE_WINDOW_MS,
      );
      recent.push(now);
      spaceTimestampsRef.current = recent;

      if (recent.length >= 3) {
        event.preventDefault();
        spaceTimestampsRef.current = [];
        activateAssistant();
      }
    };

    document.addEventListener("keydown", handleKeyDown);

    return () => {
      document.removeEventListener("keydown", handleKeyDown);
      cancelSpeechRef.current?.();
      if (recognitionRef.current) {
        try {
          recognitionRef.current.abort();
        } catch {
          // Ignore cleanup abort errors
        }
        recognitionRef.current = null;
      }
      liveRegion.remove();
      liveRegionRef.current = null;
    };
  }, [router]);

  return null;
}
