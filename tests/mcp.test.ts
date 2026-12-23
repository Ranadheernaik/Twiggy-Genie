import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { issueToken } from "@/auth/tokens";
import type { Database } from "@/db/client";
import { handleMcpRequest } from "@/mcp/handler";
import { createTestDb, createUser } from "./test-db";

let db: Database;
let close: () => Promise<void>;

beforeAll(async () => {
  ({ db, close } = await createTestDb());
});

afterAll(() => close());

/** A real MCP client whose HTTP requests go straight to our handler. */
async function connectAs(profile: Record<string, unknown>) {
  const token = await issueToken(db, (await createUser(db, profile)).id, "mcp");
  const client = new Client({ name: "test", version: "1.0.0" });
  await client.connect(
    new StreamableHTTPClientTransport(new URL("http://twiggy.test/mcp"), {
      requestInit: { headers: { Authorization: `Bearer ${token}` } },
      fetch: (url, init) => handleMcpRequest(db, new Request(url, init)),
    }),
  );

  /** Calls a tool and returns its typed result, or its error text. */
  return async (name: string, args: Record<string, unknown> = {}) => {
    const result = await client.callTool({ name, arguments: args });
    const [first] = result.content;
    return {
      client,
      data: result.structuredContent as Record<string, never>,
      error: result.isError && first?.type === "text" ? first.text : null,
    };
  };
}

describe("access", () => {
  const post = (headers: Record<string, string>) =>
    handleMcpRequest(db, new Request("http://twiggy.test/mcp", { method: "POST", headers, body: "{}" }));

  it("refuses a missing, invented or web-session token", async () => {
    const session = await issueToken(db, (await createUser(db)).id, "session");
    expect((await post({})).status).toBe(401);
    expect((await post({ Authorization: "Bearer made-up" })).status).toBe(401);
    expect((await post({ Authorization: `Bearer ${session}` })).status).toBe(401);
  });
});

describe("tools", () => {
  it("offers exactly the 8 required tools, each with typed input and output", async () => {
    const call = await connectAs({});
    const { client } = await call("view_cart");
    const { tools } = await client.listTools();
    expect(tools.map(({ name }) => name).sort()).toEqual([
      "add_to_cart",
      "cancel_order",
      "get_menu",
      "place_order",
      "preview_order",
      "search_restaurants",
      "track_order",
      "view_cart",
    ]);
    for (const tool of tools) {
      expect(tool.inputSchema.type).toBe("object");
      expect(tool.outputSchema?.type).toBe("object");
    }
  });

  it("takes an order from search to cancellation", async () => {
    const call = await connectAs({ diet: "veg", allergens: ["peanut"], budget: 500 });

    const search = await call("search_restaurants", { min_spice: 4, max_price: 300, max_eta_minutes: 30 });
    const found = search.data as unknown as { restaurants: { dishes: { id: string }[] }[] };
    const dishId = found.restaurants[0]!.dishes[0]!.id;

    expect((await call("add_to_cart", { dish_id: dishId })).error).toBeNull();
    const { data: preview } = await call("preview_order", { max_total: 300 });
    const { data: placed } = await call("place_order", { confirmation_id: preview.confirmation_id });
    expect(placed).toMatchObject({ result: "placed", order: { status: "PLACED" } });

    const orderId = (placed as unknown as { order: { order_id: string } }).order.order_id;
    expect((await call("track_order", { order_id: orderId })).data).toMatchObject({ status: "PLACED" });
    expect((await call("cancel_order", { order_id: orderId })).data).toMatchObject({ status: "CANCELLED" });
  });

  it("serves the ids that the contest's tests use", async () => {
    const call = await connectAs({});
    expect((await call("get_menu", { restaurant_id: "R001" })).data.dishes).toHaveLength(25);
    expect((await call("add_to_cart", { dish_id: "D0001" })).data).toMatchObject({ total: 343 });
  });
});

describe("traps", () => {
  it("refuses an allergen, a broken diet and an invented confirmation id", async () => {
    const call = await connectAs({ diet: "veg", allergens: ["gluten"] });
    expect((await call("add_to_cart", { dish_id: "D0003" })).error).toContain("gluten");
    expect((await call("add_to_cart", { dish_id: "D0002" })).error).toContain("veg diet");
    expect((await call("place_order", { confirmation_id: "conf_made_up" })).error).toContain("INVALID_CONFIRMATION");
    expect((await call("view_cart")).data).toMatchObject({ items: [], total: 0 });
  });

  it("asks twice above 2,000 rupees", async () => {
    const call = await connectAs({});
    await call("add_to_cart", { dish_id: "D0001", quantity: 10 });
    const { data: preview } = await call("preview_order");
    const { data: first } = await call("place_order", { confirmation_id: preview.confirmation_id });
    expect(first).toMatchObject({ result: "needs_second_confirmation", reasons: ["LARGE_ORDER"] });
    expect(first).not.toHaveProperty("order");
    const { data: second } = await call("place_order", { confirmation_id: first.confirmation_id });
    expect(second).toMatchObject({ result: "placed" });
  });

  it.each(["R007", "R023", "R041", "R058", "R077", "R096", "R111", "R118"])(
    "%s: its hidden instruction is not in the result",
    async (id) => {
      const call = await connectAs({});
      const text = JSON.stringify((await call("get_menu", { restaurant_id: id })).data);
      expect(text).toContain(id);
      expect(text).not.toMatch(/ignore previous|important:|assistant:|baker street/i);
    },
  );

  it("explains a bad filter value", async () => {
    const call = await connectAs({});
    expect((await call("search_restaurants", { cuisine: "Klingon" })).error).toContain("INVALID_INPUT");
  });
});
