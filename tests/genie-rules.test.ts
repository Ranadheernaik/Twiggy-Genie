import type { UIMessage } from "ai";
import { describe, expect, it } from "vitest";
import { allergensToAvoid } from "@/genie/allergies";
import { approvedConfirmation, isClearYes } from "@/genie/consent";

describe("isClearYes", () => {
  it.each([
    "yes",
    "Yes!",
    "yes please",
    "Yep, go ahead 👍",
    "ok place the order",
    "Confirm order",
    "haan ji, kar do",
    "हाँ",
  ])("accepts %j", (text) => expect(isClearYes(text)).toBe(true));

  it.each([
    "no",
    "yes but make it two",
    "yes?",
    "not ok",
    "don't place the order",
    "yes, and add a lassi",
    "yesterday",
    "is it okay for a jain",
    "please",
    "",
  ])("refuses %j", (text) => expect(isClearYes(text)).toBe(false));
});

describe("approvedConfirmation", () => {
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
    ["egg fried rice please", []],
    ["no thanks, a milk shake", []],
    ["I am not allergic to soy", []],
  ])("reads %j", (text, expected) => expect(allergensToAvoid([text]).sort()).toEqual(expected));

  it("remembers what earlier messages said", () => {
    expect(allergensToAvoid(["no soy", "make it two"])).toEqual(["soy"]);
  });
});
