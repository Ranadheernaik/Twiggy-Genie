import type { Diet } from "@/domain";

/** From the least to the most strict. A stricter diet allows only dishes that the others allow too. */
const STRICTNESS: Diet[] = ["nonveg", "eggetarian", "veg", "jain"];

const I_AM = /\b(?:i am|i'?m|we are|we'?re)\s+(?:an? |pure |strictly )*(vegetarian|veg|vegan|jain|eggetarian)\b/g;

/** The diet to apply: the profile's, or a stricter one that the user stated in this chat. */
export function strictestDiet(profile: Diet, messages: string[]): Diet {
  const stated = messages
    .flatMap((message) => [...message.toLowerCase().replace(/’/g, "'").matchAll(I_AM)])
    .map(([, word]) => (word === "jain" || word === "eggetarian" ? word : "veg"));
  return [profile, ...stated].reduce((strictest, diet) =>
    STRICTNESS.indexOf(diet) > STRICTNESS.indexOf(strictest) ? diet : strictest,
  );
}
