import { getToolName, isToolUIPart, type UIMessage } from "ai";
import { isClearYes, messageText } from "./consent";

const AMOUNT = String.raw`(?:₹|rs\.?|inr)?\s*(\d[\d,]*)(?!\s*(?:min|minutes|hour|hr|km|%)|\d)`;
const BEFORE = String.raw`(?:under|below|less than|within|up ?to|at most|not more than|max(?:imum)?(?: of)?)`;
// "under ₹300", and the Hinglish "150 ke andar" or "200 se kam".
const LIMIT = new RegExp(String.raw`\b${BEFORE}\s*${AMOUNT}|${AMOUNT}\s*(?:rupees|rupaye|rs)?\s*(?:ke andar|se kam|tak)\b`, "gi");
const NO_LIMIT = /\b(?:no (?:price |budget )?limit|any price|price (?:doesn'?t|does not) matter)\b/i;

/** The last limit in a message, in rupees. */
export function limitIn(text: string): number | null {
  const match = [...text.matchAll(LIMIT)].at(-1);
  return match ? Number((match[1] ?? match[2])!.replaceAll(",", "")) : null;
}

type Finding = "over limit" | "placed" | null;

/** What Genie's message says about the limit: an order that went above it, or one that was placed. */
function findingIn(message: UIMessage): Finding {
  let finding: Finding = null;
  for (const part of message.parts) {
    if (!isToolUIPart(part)) continue;
    if (part.state === "output-error" && part.errorText.startsWith("OVER_MAX_TOTAL")) finding = "over limit";
    if (part.state !== "output-available") continue;
    if (getToolName(part) === "preview_order") finding = null;
    if (getToolName(part) === "place_order" && (part.output as { order?: object }).order) finding = "placed";
  }
  return finding;
}

/**
 * The limit that the user stated for the current order. Undefined means that they never
 * stated one. Null means that it no longer applies: they lifted it, or said yes when told that
 * the order is above it, or the order was placed.
 */
export function statedLimit(history: UIMessage[]): number | null | undefined {
  let limit: number | null | undefined;
  let last: Finding = null;
  for (const message of history) {
    if (message.role === "assistant") {
      last = findingIn(message);
      if (last === "placed" && limit) limit = null;
      continue;
    }
    const text = messageText(message);
    if (NO_LIMIT.test(text) || (last === "over limit" && isClearYes(text))) limit = null;
    limit = limitIn(text) ?? limit;
  }
  return limit;
}
