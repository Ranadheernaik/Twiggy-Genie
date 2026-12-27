import type { ReactNode } from "react";

/** Line icons. They are decoration: every button that uses one also has a text label. */
const icon = (shape: ReactNode) =>
  function Icon() {
    return (
      <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        {shape}
      </svg>
    );
  };

export const MicIcon = icon(
  <>
    <rect x="9" y="3" width="6" height="11" rx="3" />
    <path d="M5 11a7 7 0 0 0 14 0M12 18v3" />
  </>,
);
export const SendIcon = icon(<path d="M5 12h14M13 6l6 6-6 6" />);
export const SpeakerIcon = icon(<path d="M4 9v6h4l5 4V5L8 9H4zM16.5 8.5a5 5 0 0 1 0 7M19 6a9 9 0 0 1 0 12" />);
export const SpeakerOffIcon = icon(<path d="M4 9v6h4l5 4V5L8 9H4zM17 9.5l5 5M22 9.5l-5 5" />);
export const FriendsIcon = icon(
  <>
    <circle cx="9" cy="8" r="3.5" />
    <path d="M2.5 20a6.5 6.5 0 0 1 13 0M19 8v6M16 11h6" />
  </>,
);

/** The mark of the app: a bowl with a wisp of steam. */
export function Logo() {
  return (
    <svg className="logo" viewBox="0 0 32 32" width="32" height="32" aria-hidden="true">
      <path d="M4 17h24a12 10.5 0 0 1-8 9.9V29h-8v-2.1A12 10.5 0 0 1 4 17z" fill="currentColor" />
      <path d="M16 14c-4-3 3.5-4.5 0-9M21.5 14c-2-1.8 1.8-3 0-5.5" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" />
    </svg>
  );
}
