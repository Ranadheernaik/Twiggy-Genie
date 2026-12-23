import type { DishProblem, Eater } from "@/rules/dish";
import { uncheckableAllergens } from "@/rules/dish";

/** One plain sentence for each reason that a dish is refused. */
export function explainProblem(problem: DishProblem): string {
  switch (problem.code) {
    case "ALLERGEN":
      return `It contains ${problem.allergens.join(" and ")}, which this user is allergic to.`;
    case "DIET":
      return `It does not fit this user's ${problem.diet} diet.`;
    case "RESTAURANT_CLOSED":
      return "The restaurant is closed.";
  }
}

export function explainProblems(problems: DishProblem[]): string {
  return problems.map(explainProblem).join(" ");
}

/** Things the user should know before ordering, although they don't block the order. */
export function eaterWarnings(eater: Eater): string[] {
  const unknown = uncheckableAllergens(eater);
  return unknown.length > 0
    ? [`The menu data has no labels for ${unknown.join(" or ")}, so we can't check for it.`]
    : [];
}
