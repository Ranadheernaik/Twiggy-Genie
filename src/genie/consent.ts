import { isToolUIPart, getToolName, type UIMessage } from "ai";

/** The only phrases that count as a yes, in English and Hinglish. */
const YES =
  /(?<![\p{L}\p{M}])((place|order|book|confirm) (it|this|that|the order|my order|order)|((that|it) (s|is) )?(fine|okay|ok)( with me| by me)?|works for me|yes|yep|yeah|yup|sure|done|confirm|confirmed|go ahead|go for it|sounds good|looks good|do it|haan|haa|han|ha(?! ha\b)|bilkul|chalega|theek hai|thik hai|kar do|kardo|kar dijiye|manga do|mangwa do|हाँ|हां|ठीक है|कर दो)(?![\p{L}\p{M}])/gu;

/** Polite words that may surround a yes without changing it. */
const FILLER = /(?<![\p{L}\p{M}])(please|thanks|thank you|now|order|ji|bhai|yaar|genie|जी|ऑर्डर)(?![\p{L}\p{M}])/gu;

/**
 * True only when the whole message is a yes. "Yes, but make it two" is a change to the
 * order, so it is not a yes. Anything we don't recognise counts as no.
 */
export function isClearYes(text: string): boolean {
  if (text.includes("?")) return false;
  const words = text.toLowerCase().replace(/[^\p{L}\p{M}\p{N}\s]/gu, " ").replace(/\s+/g, " ");
  const withoutYes = words.replace(YES, " ");
  return withoutYes !== words && withoutYes.replace(FILLER, " ").trim() === "";
}

export function messageText(message: UIMessage): string {
  return message.parts.map((part) => (part.type === "text" ? part.text : "")).join("");
}

/** The confirmation id at the end of Genie's message, if that message showed an order to confirm. */
function offeredConfirmation(message: UIMessage | undefined): string | null {
  if (message?.role !== "assistant") return null;
  let offered: string | null = null;
  for (const part of message.parts) {
    if (!isToolUIPart(part) || part.state !== "output-available") continue;
    const name = getToolName(part);
    if (name !== "preview_order" && name !== "place_order") continue;
    offered = (part.output as { confirmation_id?: string }).confirmation_id ?? null;
  }
  return offered;
}

/**
 * The id that the user has just approved, or null. It takes two separate messages: Genie
 * showed the order in its last one, and the user's next one is a clear yes. The model takes
 * no part in this decision.
 */
export function approvedConfirmation(history: UIMessage[]): string | null {
  const answer = history.at(-1);
  if (answer?.role !== "user" || !isClearYes(messageText(answer))) return null;
  return offeredConfirmation(history.at(-2));
}
