"use client";

import { useState, useSyncExternalStore } from "react";

/** The part of the browser's speech recognition that we use. TypeScript doesn't know it yet. */
type Recognition = {
  lang: string;
  onresult: (event: { results: { transcript: string }[][] }) => void;
  onend: () => void;
  start: () => void;
};
type SpeechWindow = { webkitSpeechRecognition?: new () => Recognition };

const canListen = () => "webkitSpeechRecognition" in window;

/** Writes what the user says into the message box. They still press Send, so they can fix it first. */
export function VoiceButton({ onHeard }: { onHeard: (text: string) => void }) {
  const isSupported = useSyncExternalStore(() => () => {}, canListen, () => false);
  const [listening, setListening] = useState(false);
  if (!isSupported) return null;

  function listen() {
    const recognition = new (window as unknown as Required<SpeechWindow>).webkitSpeechRecognition();
    recognition.lang = "en-IN"; // also understands common Hinglish words
    recognition.onresult = ({ results }) => onHeard(results[0]?.[0]?.transcript ?? "");
    recognition.onend = () => setListening(false);
    recognition.start();
    setListening(true);
  }

  return (
    <button type="button" onClick={listen} disabled={listening}>
      {listening ? "Listening…" : "Speak"}
    </button>
  );
}
