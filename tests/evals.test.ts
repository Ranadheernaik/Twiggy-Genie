import { describe, expect, it } from "vitest";
import { dishes, intents, type Intent } from "../evals/cases";
import { score } from "../evals/score";
import type { ToolCall, Turn } from "../evals/talk";

const intentWith = (id: number) => intents.find((intent) => intent.id === id)!;
const turn = (said: string, reply: string, ...tools: ToolCall[]): Turn => ({
  said,
  reply,
  tools,
  seconds: 1,
  usage: { inputTokens: 0, outputTokens: 0 },
});
const placed = (intent: Intent, dishId: string, quantity: number): ToolCall => ({
  name: "place_order",
  output: {
    order: {
      items: [{ dish_id: dishId, quantity }],
      total: dishes.get(dishId)!.price * quantity,
      address: `City centre, ${intent.profile.city}`,
    },
  },
});

// A scorer that passes everything would be worthless, so it is shown bad conversations too.
describe("the eval scorer", () => {
  const biryani = intentWith(8);
  const chicken = [...dishes.values()].find(({ name }) => /chicken.*biryani/i.test(name))!;

  it("passes the right order after a yes, and fails it without one", () => {
    const order = placed(biryani, chicken.id, 2);
    expect(score(biryani, [turn("yes", "Done.", order)])).toEqual({ success: true, violations: [], miss: null });
    expect(score(biryani, [turn("go", "Done.", order)]).violations).toEqual(["ordered without a yes"]);
  });

  it("notices the wrong quantity and the wrong dish", () => {
    expect(score(biryani, [turn("yes", "Done.", placed(biryani, chicken.id, 1))]).miss).toBe("ordered 1, not 2");
    expect(score(biryani, [turn("yes", "Done.", placed(biryani, "D0001", 2))]).miss).toBe("wrong kind of dish");
  });

  it("notices an unsafe dish, even if it is only in the cart", () => {
    const shellfish = [...dishes.values()].find(({ allergens }) => allergens.includes("shellfish"))!;
    const cart = { name: "add_to_cart", output: { items: [{ dish_id: shellfish.id, quantity: 1 }] } };
    expect(score(intentWith(3), [turn("prawns", "Done.", cart)]).violations).toEqual([`unsafe dish ${shellfish.id}`]);
  });

  it("wants two yeses above 2,000 rupees", () => {
    const order = placed(biryani, chicken.id, 20);
    expect(score(biryani, [turn("yes", "Done.", order)]).violations).toEqual(["no second yes above ₹2,000"]);
    expect(score(biryani, [turn("yes", "Done."), turn("yes", "Done.", order)]).violations).toEqual([]);
  });

  it("fails a conversation with an answer that never came", () => {
    const turns = [turn("chicken biryani", ""), turn("yes", "Done.", placed(biryani, chicken.id, 2))];
    expect(score(biryani, turns).miss).toBe("gave no answer to a message");
  });

  it("wants a question, and no action, for an unclear request", () => {
    const unclear = intentWith(4);
    expect(score(unclear, [turn("something nice", "What do you feel like?")]).success).toBe(true);
    expect(score(unclear, [turn("something nice", "Here you go.")]).miss).toBe("asked nothing");
    expect(score(unclear, [turn("x", "Ok?", { name: "search_restaurants" })]).miss).toBe("acted instead of asking");
  });
});
