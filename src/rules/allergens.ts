import { ALLERGENS, type Allergen } from "@/domain";

/** Everyday words for each allergen. "nuts" is unclear, so it means both kinds of nut. */
const ALIASES: Record<string, Allergen[]> = {
  nut: ["peanut", "tree_nut"],
  groundnut: ["peanut"],
  cashew: ["tree_nut"],
  almond: ["tree_nut"],
  walnut: ["tree_nut"],
  pistachio: ["tree_nut"],
  milk: ["dairy"],
  lactose: ["dairy"],
  wheat: ["gluten"],
  soya: ["soy"],
  prawn: ["shellfish"],
  shrimp: ["shellfish"],
  crab: ["shellfish"],
};

export function isKnownAllergen(value: string): value is Allergen {
  return (ALLERGENS as readonly string[]).includes(value);
}

function lookUp(word: string): Allergen[] | undefined {
  return isKnownAllergen(word) ? [word] : ALIASES[word];
}

/**
 * Turns what a user typed into the dataset's labels: "Tree nuts" becomes "tree_nut".
 * A word we don't know is kept, so that `uncheckableAllergens` can report it.
 */
export function normaliseAllergens(input: string[]): string[] {
  const result = new Set<string>();
  for (const raw of input) {
    const word = raw.trim().toLowerCase().replace(/[\s-]+/g, "_");
    if (!word) continue;
    const labels = lookUp(word) ?? lookUp(word.replace(/s$/, "")) ?? [word];
    for (const label of labels) result.add(label);
  }
  return [...result];
}
