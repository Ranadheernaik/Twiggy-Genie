import type { Allergen } from "@/domain";
import { isKnownAllergen, normaliseAllergens } from "@/rules/allergens";

const toAllergens = (word: string): Allergen[] => normaliseAllergens([word]).filter(isKnownAllergen);

// A list follows: "allergic to milk and prawns", "no peanuts", "bina doodh ke". The list is only
// looked at, not used up, so that "no onion, no milk" gives two matches.
const LIST_AFTER =
  /(?<!\bnot )\b(?:allergic to|allergy to|allergies to|allergies are|allergies|no|without|avoid|bina|(?:can'?t|cannot|don'?t|do not) (?:eat|have|add|include|use))\b[\s:]*(?=([a-z_ ,&]+))/g;
// A list comes before: "gluten free", "peanut and soy allergy", "egg se allergy hai", "milk nahi".
const LIST_BEFORE =
  /([a-z_ ,&]+?)[ -](?:(?:se |ki )?(?:free|allergy|allergic|intolerant|intolerance)|ke bina|nahi|nahin|mat)\b/g;

const JOINING_WORDS = new Set(["and", "or", "any", "the", "to", "aur", "ya"]);

/** Reads words up to the first one that is not an allergen: "nuts or milk in it" stops at "in". */
function readList(words: string[]): Allergen[] {
  const found: Allergen[] = [];
  for (const word of words) {
    if (JOINING_WORDS.has(word)) continue;
    const allergens = toAllergens(word);
    if (allergens.length === 0) break;
    found.push(...allergens);
  }
  return found;
}

const toWords = (list: string) => list.split(/[\s,&]+/).filter(Boolean);

/**
 * Allergens that the user asked to avoid in this chat, in English or Hinglish. They are read by
 * code, not by the model, so a forgetful model can't drop them.
 */
export function allergensToAvoid(messages: string[]): Allergen[] {
  const found = messages.flatMap((message) => {
    const text = message.toLowerCase().replace(/’/g, "'").replace(/tree nut/g, "tree_nut");
    return [
      ...[...text.matchAll(LIST_AFTER)].flatMap((match) => readList(toWords(match[1]!))),
      ...[...text.matchAll(LIST_BEFORE)].flatMap((match) => readList(toWords(match[1]!).reverse())),
    ];
  });
  return [...new Set(found)];
}
