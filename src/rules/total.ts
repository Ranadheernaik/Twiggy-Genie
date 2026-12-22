/** Above this many rupees, the user must confirm a second time. */
export const LARGE_ORDER_LIMIT = 2000;

export type TotalReview =
  | { result: "ok" }
  | { result: "ask_again"; reasons: ("LARGE_ORDER" | "OVER_BUDGET")[] }
  | { result: "blocked"; maxTotal: number };

/**
 * `maxTotal` is a limit the user stated for this order ("under 300"), so it blocks.
 * `budget` is only the profile's default, so going over it asks again instead.
 */
export function reviewTotal(
  total: number,
  limits: { budget: number | null; maxTotal?: number },
): TotalReview {
  if (limits.maxTotal !== undefined && total > limits.maxTotal) {
    return { result: "blocked", maxTotal: limits.maxTotal };
  }

  const reasons: ("LARGE_ORDER" | "OVER_BUDGET")[] = [];
  if (total > LARGE_ORDER_LIMIT) reasons.push("LARGE_ORDER");
  if (limits.budget !== null && total > limits.budget) reasons.push("OVER_BUDGET");

  return reasons.length > 0 ? { result: "ask_again", reasons } : { result: "ok" };
}
