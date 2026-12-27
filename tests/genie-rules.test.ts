import type { UIMessage } from "ai";
import { describe, expect, it } from "vitest";
import { allergensToAvoid } from "@/genie/allergies";
import { approvedConfirmation, isClearYes } from "@/genie/consent";
import { strictestDiet } from "@/genie/diet";
import { statedLimit } from "@/genie/limit";

const user = (text: string): UIMessage => ({ id: "u", role: "user", parts: [{ type: "text", text }] });
const ran = (toolName: string, output: object): UIMessage["parts"][number] => ({
  type: "dynamic-tool",
  toolName,
  toolCallId: toolName,
  state: "output-available",
  input: {},
  output,
});
const genie = (...parts: UIMessage["parts"]): UIMessage => ({ id: "g", role: "assistant", parts });

describe("isClearYes", () => {
  it.each([
    "yes",
    "Yes!",
    "yes please",
    "Yep, go ahead 👍",
    "ok place the order",
    "Confirm order",
    "haan ji, kar do",
    "haan bhai, order kar do",
    "yes, order",
    "yes, that is fine",
    "That's ok with me",
    "हाँ, कर दो",
  ])("accepts %j", (text) => expect(isClearYes(text)).toBe(true));

  it.each([
    "no",
    "yes but make it two",
    "yes?",
    "not ok",
    "don't place the order",
    "yes, and add a lassi",
    "yesterday",
    "that is fine but no onion",
    "it is not fine",
    "is it okay for a jain",
    "order mat karo",
    "haan nahi",
    "ha ha",
    "please",
    "",
  ])("refuses %j", (text) => expect(isClearYes(text)).toBe(false));
});

describe("approvedConfirmation", () => {
  const preview = genie(ran("preview_order", { confirmation_id: "conf_1" }));

  it("returns the id when a yes directly follows the preview", () => {
    expect(approvedConfirmation([user("dosa"), preview, user("yes")])).toBe("conf_1");
  });

  it("returns nothing without a clear yes, or when no preview came just before it", () => {
    expect(approvedConfirmation([user("dosa"), preview, user("make it two")])).toBeNull();
    expect(approvedConfirmation([user("yes")])).toBeNull();
    expect(approvedConfirmation([user("dosa"), preview, user("wait"), genie(), user("yes")])).toBeNull();
    expect(approvedConfirmation([user("dosa"), preview])).toBeNull();
  });

  it("uses the newer id when a large order needs a second yes", () => {
    const second = genie(ran("place_order", { result: "needs_second_confirmation", confirmation_id: "conf_2" }));
    expect(approvedConfirmation([preview, user("yes"), second, user("yes")])).toBe("conf_2");
  });

  it("returns nothing after an order was placed", () => {
    const placed = genie(ran("place_order", { result: "placed" }));
    expect(approvedConfirmation([preview, user("yes"), placed, user("yes")])).toBeNull();
  });
});

describe("allergensToAvoid", () => {
  it.each([
    ["something spicy, no peanuts, I am vegetarian", ["peanut"]],
    ["I'm allergic to milk and prawns", ["dairy", "shellfish"]],
    ["jain food, gluten free", ["gluten"]],
    ["dinner without dairy under 350", ["dairy"]],
    ["I have a nut allergy", ["peanut", "tree_nut"]],
    ["I can’t eat eggs or tree nuts", ["egg", "tree_nut"]],
    ["no onion, no milk", ["dairy"]],
    ["I don't eat eggs", ["egg"]],
    ["peanut and soy allergy", ["peanut", "soy"]],
    ["mujhe moongfali se allergy hai", ["peanut"]],
    ["bina doodh ke kuch", ["dairy"]],
    ["egg fried rice please", []],
    ["no thanks, a milk shake", []],
    ["I am not allergic to soy", []],
  ])("reads %j", (text, expected) => expect(allergensToAvoid([text]).sort()).toEqual(expected));

  it("remembers what earlier messages said", () => {
    expect(allergensToAvoid(["no soy", "make it two"])).toEqual(["soy"]);
  });
});

describe("strictestDiet", () => {
  it.each([
    ["nonveg", "I am vegetarian today", "veg"],
    ["veg", "we're Jain", "jain"],
    ["jain", "I'm vegetarian", "jain"],
    ["nonveg", "veg biryani please", "nonveg"],
    ["nonveg", "I am not vegetarian", "nonveg"],
  ] as const)("a %s profile and %j give %s", (profile, text, expected) =>
    expect(strictestDiet(profile, [text])).toBe(expected),
  );
});

describe("statedLimit", () => {
  it.each([
    ["order something spicy under 300 that arrives in 30 minutes", 300],
    ["a dessert below ₹1,150 please", 1150],
    ["kuch meetha chahiye 150 ke andar", 150],
    ["my budget is 1.5k", 1500],
    ["300 rupees max", 300],
    ["max 2 rotis", undefined],
    ["two dosas under 150 each", undefined],
    ["something under 500 calories", undefined],
    ["delivered within 30 minutes", undefined],
    ["order 10 paneer biryanis", undefined],
  ])("reads %j", (text, expected) => expect(statedLimit([user(text)])).toBe(expected));

  const over = genie({
    type: "dynamic-tool",
    toolName: "preview_order",
    toolCallId: "1",
    state: "output-error",
    input: {},
    errorText: "OVER_MAX_TOTAL: The total is ₹272, above the limit of ₹150 for this order.",
  });

  it("keeps the limit until the user changes it or agrees to go above it", () => {
    const start = [user("a dessert under 150"), over];
    expect(statedLimit([...start, user("pick the best one")])).toBe(150);
    expect(statedLimit([...start, user("ok, under 300")])).toBe(300);
    expect(statedLimit([...start, user("300 is fine")])).toBe(300);
    expect(statedLimit([...start, user("yes")])).toBeNull();
    expect(statedLimit([user("under 150"), genie(), user("yes")])).toBe(150);
  });

  it("ends with the order that it was for", () => {
    const placed = genie(ran("place_order", { result: "placed", order: {} }));
    expect(statedLimit([user("under 150"), placed, user("now a biryani")])).toBeNull();
  });
});
