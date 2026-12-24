import type { Allergen } from "@/domain";
import { isKnownAllergen, normaliseAllergens } from "@/rules/allergens";

const toAllergens = (word: string): Allergen[] => normaliseAllergens([word]).filter(isKnownAllergen);

// What follows is a list of things to leave out: "allergic to milk and prawns", "no peanuts".
const LEAVE_OUT = /(?<!\bnot )\b(?:allergic to|allergy to|allergies to|no|without|avoid|can'?t (?:eat|have))\s+([a-z ,&]+)/g;
// What comes before is a thing to leave out: "gluten free", "nut allergy".
const FREE_FROM = /\b((?:tree )?[a-z]+)[ -](?:free|allergy)\b/g;

/** Reads a list up to the first word that is not an allergen: "nuts or milk in it" stops at "in". */
function readList(text: string): Allergen[] {
  const found: Allergen[] = [];
  const words = text.replace(/tree nut/g, "tree_nut").split(/[\s,&]+/).filter(Boolean);
  for (const word of words) {
    if (["and", "or", "any", "the", "to"].includes(word)) continue;
    const allergens = toAllergens(word);
    if (allergens.length === 0) break;
    found.push(...allergens);
  }
  return found;
}

/**
 * Allergens that the user asked to avoid in this chat. They are read by code, not by the
 * model, so a forgetful model can't drop them.
 */
export function allergensToAvoid(messages: string[]): Allergen[] {
  const found = messages.flatMap((message) => {
    const text = message.toLowerCase().replace(/’/g, "'");
    return [
      ...[...text.matchAll(LEAVE_OUT)].flatMap((match) => readList(match[1]!)),
      ...[...text.matchAll(FREE_FROM)].flatMap((match) => readList(match[1]!)),
    ];
  });
  return [...new Set(found)];
}
