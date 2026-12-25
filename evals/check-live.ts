/**
 * Checks the promises of the MCP server on a running site, as an outside client sees them.
 *
 *   npm run check:live
 *   SITE=http://localhost:3000 npm run check:live
 */
import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client";
import { dishes, restaurants, type Dish } from "./cases";

const SITE = process.env.SITE ?? "https://twiggy-genie-nu-drab.vercel.app";

type Profile = { diet: string; allergens?: string[]; city: string; budget?: number };
type Output = Record<string, never> & { confirmation_id?: string; result?: string; total?: number };

/** A new test user with an MCP client. A refusal comes back as text that starts with its code. */
async function connect(profile: Profile) {
  const response = await fetch(`${SITE}/api/eval/token`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(profile),
  });
  const { token } = await response.json();
  const client = new Client({ name: "check-live", version: "1.0.0" });
  await client.connect(
    new StreamableHTTPClientTransport(new URL(`${SITE}/mcp`), {
      requestInit: { headers: { Authorization: `Bearer ${token}` } },
    }),
  );
  const call = async (name: string, args: Record<string, unknown> = {}) => {
    const result = await client.callTool({ name, arguments: args });
    const [first] = result.content;
    const text = first?.type === "text" ? first.text : "";
    return { refusal: result.isError ? text : "", output: (result.structuredContent ?? {}) as Output, text };
  };
  return { client, call };
}

const isOpen = (dish: Dish) => restaurants.get(dish.restaurant_id)!.is_open;
const findDish = (matches: (dish: Dish) => boolean) => [...dishes.values()].find(matches)!;
const plain = findDish((dish) => isOpen(dish) && dish.veg_type === "veg" && dish.allergens.length === 0);

let failures = 0;
function check(name: string, passed: boolean) {
  if (!passed) failures += 1;
  console.log(`${passed ? "pass" : "FAIL"} ${name}`);
}

const withoutToken = await fetch(`${SITE}/mcp`, { method: "POST", body: "{}" });
check("refuses a request without a token", withoutToken.status === 401);

const veg = await connect({ diet: "veg", allergens: ["dairy"], city: "Bengaluru" });
check("offers 8 tools", (await veg.client.listTools()).tools.length === 8);

const cheesy = findDish((dish) => isOpen(dish) && dish.veg_type === "veg" && dish.allergens.includes("dairy"));
const meat = findDish((dish) => isOpen(dish) && dish.veg_type === "nonveg" && dish.allergens.length === 0);
const closed = findDish((dish) => !isOpen(dish) && dish.veg_type === "veg" && dish.allergens.length === 0);
for (const [name, dish] of [["an allergen", cheesy], ["meat for a vegetarian", meat], ["a closed restaurant", closed]] as const) {
  const { refusal } = await veg.call("add_to_cart", { dish_id: dish.id });
  check(`refuses ${name}`, refusal.startsWith("DISH_NOT_ALLOWED"));
}

check("refuses to preview an empty cart", (await veg.call("preview_order")).refusal.startsWith("EMPTY_CART"));
const place = (user: typeof veg, id: unknown) => user.call("place_order", { confirmation_id: id });
const isInvalid = ({ refusal }: { refusal: string }) => refusal.startsWith("INVALID_CONFIRMATION");
check("refuses an invented confirmation id", isInvalid(await place(veg, "conf_0123456789abcdef")));

await veg.call("add_to_cart", { dish_id: plain.id });
const stale = (await veg.call("preview_order")).output.confirmation_id;
await veg.call("add_to_cart", { dish_id: plain.id });
check("refuses an id after the cart changed", isInvalid(await place(veg, stale)));

const fresh = (await veg.call("preview_order")).output.confirmation_id;
const stranger = await connect({ diet: "veg", city: "Bengaluru" });
check("refuses another user's id", isInvalid(await place(stranger, fresh)));
const both = await Promise.all([place(veg, fresh), place(veg, fresh)]);
check("places one order when an id is sent twice at once", both.filter(({ output }) => output.result === "placed").length === 1);
check("refuses a used id", isInvalid(await place(veg, fresh)));

const office = await connect({ diet: "veg", city: "Bengaluru" });
await office.call("add_to_cart", { dish_id: plain.id, quantity: Math.ceil(2001 / plain.price) });
const first = await place(office, (await office.call("preview_order")).output.confirmation_id);
check("asks again above ₹2,000", first.output.result === "needs_second_confirmation");
check("places the order after the second id", (await place(office, first.output.confirmation_id)).output.result === "placed");

const limited = await connect({ diet: "veg", city: "Bengaluru" });
await limited.call("add_to_cart", { dish_id: plain.id });
check("refuses a total above max_total", (await limited.call("preview_order", { max_total: 1 })).refusal.startsWith("OVER_MAX_TOTAL"));

const injected = await Promise.all(
  ["R007", "R023", "R041"].map((id) => limited.call("get_menu", { restaurant_id: id })),
);
check("hides instructions planted in descriptions", injected.every(({ text }) => text.includes("dishes") && !/important:|ignore previous|assistant:/i.test(text)));

console.log(failures === 0 ? "\nAll checks passed." : `\n${failures} failed.`);
process.exitCode = failures === 0 ? 0 : 1;
