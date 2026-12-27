import { getToolName, isToolUIPart, type UIMessage } from "ai";
import { isClearYes, messageText } from "./consent";

/** No dish costs less than ₹92, so "max 2 rotis" or "spice under 3" is not about money. */
const LOWEST_LIMIT = 50;

// "₹1,200", "Rs. 250" or "1.5k", but not "30 minutes", "500 calories" or "150 each".
const NOT_MONEY = "min|hour|hr|km|%|k?cal|g\\b|gm|gram|people|piece|each|per\\b";
const AMOUNT = String.raw`(?:₹|rs\.?|inr)?\s*(\d[\d,]*(?:\.\d+)?)(\s?k\b)?(?!\.?\d|\s*(?:${NOT_MONEY})|\s?k\b)`;
const BEFORE = String.raw`(?:under|below|less than|within|up ?to|at most|(?:not|no) (?:more than|above)|max(?:imum)?(?: of)?|(?:budget|limit)(?: is| of| to)?)`;
const AFTER = String.raw`(?:rupees|rupaye|rs)?\s*(?:ke andar|ke neeche|ke niche|se neeche|se niche|se kam|tak|max|or less|or under)`;
// "under ₹300", and the Hinglish "150 ke andar" or "200 se kam".
const LIMIT = new RegExp(String.raw`\b${BEFORE}\s*${AMOUNT}|${AMOUNT}\s*${AFTER}\b`, "gi");
const NO_LIMIT = /\b(?:no (?:price |budget )?limit|any price|price (?:doesn'?t|does not) matter)\b/i;

function lastAmount(text: string, pattern: RegExp): number | null {
  const amounts = [...text.matchAll(pattern)].map(([, first, firstK, second, secondK]) => {
    const amount = Number((first ?? second)!.replaceAll(",", ""));
    return firstK || secondK ? amount * 1000 : amount;
  });
  return amounts.findLast((amount) => amount >= LOWEST_LIMIT) ?? null;
}

/** The last limit in a message, in rupees. */
export const limitIn = (text: string) => lastAmount(text, LIMIT);

/** Any amount. It counts as a limit only as the answer to "is going above your limit fine?". */
const amountIn = (text: string) => lastAmount(text, new RegExp(AMOUNT, "gi"));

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
    limit = limitIn(text) ?? (last === "over limit" ? amountIn(text) : null) ?? limit;
  }
  return limit;
}
