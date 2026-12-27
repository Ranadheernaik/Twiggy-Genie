"use client";

import { useState, useSyncExternalStore } from "react";
import { MicIcon } from "./icons";

/** The part of the browser's speech recognition that we use. TypeScript doesn't know it yet. */
type Recognition = {
  lang: string;
  onresult: (event: { results: { transcript: string }[][] }) => void;
  onerror: (event: { error: string }) => void;
  onend: () => void;
  start: () => void;
};
type SpeechWindow = { webkitSpeechRecognition?: new () => Recognition };

const neverChanges = () => () => {};
const useBrowserHas = (feature: string) => useSyncExternalStore(neverChanges, () => feature in window, () => false);
export const useCanSpeak = () => useBrowserHas("speechSynthesis");

/** Reads Genie's answer aloud, in a Hindi voice when it is written in Hindi. */
export function speak(text: string) {
  const speech = new SpeechSynthesisUtterance(text.replace(/₹\s?([\d,]+)/g, "$1 rupees"));
  speech.lang = /[\u0900-\u097F]/.test(text) ? "hi-IN" : "en-IN";
  stopSpeaking();
  window.speechSynthesis.speak(speech);
}

export const stopSpeaking = () => window.speechSynthesis?.cancel();

/** Listens to one sentence. A spoken "yes" goes through the same check as a typed one. */
export function VoiceButton({
  onHeard,
  onProblem,
  disabled,
}: {
  onHeard: (text: string) => void;
  onProblem: (problem: string) => void;
  disabled: boolean;
}) {
  const isSupported = useBrowserHas("webkitSpeechRecognition");
  const [listening, setListening] = useState(false);
  if (!isSupported) return null;

  function listen() {
    stopSpeaking(); // or it would hear Genie
    const recognition = new (window as unknown as Required<SpeechWindow>).webkitSpeechRecognition();
    recognition.lang = "en-IN"; // also understands common Hinglish words
    recognition.onresult = ({ results }) => onHeard(results[0]?.[0]?.transcript ?? "");
    recognition.onerror = ({ error }) =>
      onProblem(
        error === "not-allowed"
          ? "Genie can’t hear you. Allow the microphone for this page in your browser."
          : "Genie didn’t catch that. Press the microphone and try again.",
      );
    recognition.onend = () => setListening(false);
    recognition.start();
    setListening(true);
  }

  return (
    <button
      type="button"
      className={listening ? "icon listening" : "icon"}
      onClick={listen}
      disabled={disabled || listening}
      aria-label={listening ? "Listening" : "Speak your order"}
      title="Speak your order"
    >
      <MicIcon />
    </button>
  );
}
