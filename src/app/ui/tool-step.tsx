import type { DynamicToolUIPart } from "ai";
import type { z } from "zod";
import type { orderOutput, placeOutput, previewOutput, searchOutput } from "@/mcp/outputs";
import { rupees } from "./api";
import { OrderCard } from "./order-card";

type Search = z.infer<typeof searchOutput>;
type Preview = z.infer<typeof previewOutput>;
type Placed = z.infer<typeof placeOutput>;

const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? "" : "s"}`;

const RUNNING: Record<string, string> = {
  search_restaurants: "Searching nearby kitchens",
  get_menu: "Reading the menu",
  add_to_cart: "Updating your cart",
  view_cart: "Checking your cart",
  preview_order: "Preparing the preview",
  place_order: "Placing your order",
  track_order: "Checking your order",
  cancel_order: "Cancelling your order",
};

/** One line that says what a finished tool call did. */
function describe(name: string, output: unknown): string {
  switch (name) {
    case "search_restaurants": {
      const { total_restaurants, excluded } = output as Search;
      const unsafe = excluded.allergen + excluded.diet;
      const found = `Found ${plural(total_restaurants, "restaurant")}`;
      return unsafe > 0 ? `${found}, left out ${plural(unsafe, "dish").replace("dishs", "dishes")} you can’t have` : found;
    }
    case "get_menu":
      return "Read the menu";
    case "add_to_cart":
      return "Updated your cart";
    case "view_cart":
      return "Checked your cart";
    case "preview_order":
      return "Prepared the preview";
    case "place_order":
      return (output as Placed).result === "placed" ? "Placed your order" : "Needs one more yes from you";
    case "cancel_order":
      return "Cancelled your order";
    default:
      return "Checked your order";
  }
}

/** What Genie asked the tool for, such as "cuisine Chinese, max price 300". */
function describeInput(input: unknown): string {
  return Object.entries((input ?? {}) as Record<string, unknown>)
    .filter(([key, value]) => !key.endsWith("_id") && value !== "" && !(Array.isArray(value) && value.length === 0))
    .map(([key, value]) => `${key.replaceAll("_", " ")} ${Array.isArray(value) ? value.join(", ") : value}`)
    .join(", ");
}

export function ToolStep({ part }: { part: DynamicToolUIPart }) {
  if (part.state === "output-error") {
    // "DISH_NOT_ALLOWED: Paneer Tikka was not added." The code is for the model.
    return <li className="refused">{part.errorText.replace(/^[A-Z_]+: /, "")}</li>;
  }
  const details = describeInput(part.input);
  const isDone = part.state === "output-available";
  return (
    <li className={isDone ? "done" : "running"}>
      {isDone ? describe(part.toolName, part.output) : `${RUNNING[part.toolName] ?? "Working"}…`}
      {details && <span className="muted"> ({details})</span>}
    </li>
  );
}

/** The card below Genie's message: the order to confirm, or the order just placed. */
export function ToolCard({
  part,
  onAnswer,
}: {
  part: DynamicToolUIPart;
  /** Missing when it is too late to answer, because the conversation moved on. */
  onAnswer?: (text: string) => void;
}) {
  if (part.state !== "output-available") return null;

  if (part.toolName === "preview_order") {
    const preview = part.output as Preview;
    return (
      <section className="receipt ticket">
        <h3>{preview.restaurant.name}</h3>
        <ul>
          {preview.items.map((item) => (
            <li key={item.dish_id}>
              {item.quantity} × {item.name}
              <span className="price">{rupees(item.unit_price * item.quantity)}</span>
            </li>
          ))}
        </ul>
        <p className="total">
          Total <strong className="price">{rupees(preview.total)}</strong>
        </p>
        <p className="muted">
          To {preview.address}, about {preview.eta_minutes} min
        </p>
        {preview.warnings.map((warning) => (
          <p className="error" key={warning}>
            {warning}
          </p>
        ))}
        {onAnswer && <Answers onAnswer={onAnswer} yes="Yes, place the order" />}
      </section>
    );
  }

  if (part.toolName === "track_order") {
    return <OrderCard orderId={(part.output as z.infer<typeof orderOutput>).order_id} />;
  }

  if (part.toolName === "place_order") {
    const placed = part.output as Placed;
    if (placed.order) return <OrderCard orderId={placed.order.order_id} />;
    return (
      <section className="receipt">
        <h3>
          Please confirm again <span className="price">{rupees(placed.total ?? 0)}</span>
        </h3>
        <p>
          {placed.reasons?.includes("LARGE_ORDER")
            ? "This order is above ₹2,000."
            : "This order is above your usual budget."}
        </p>
        {onAnswer && <Answers onAnswer={onAnswer} yes="Yes, place the order" />}
      </section>
    );
  }
  return null;
}

function Answers({ onAnswer, yes }: { onAnswer: (text: string) => void; yes: string }) {
  return (
    <div className="actions">
      <button className="primary" onClick={() => onAnswer(yes)}>
        {yes}
      </button>
      <button onClick={() => onAnswer("No, not yet")}>Not yet</button>
    </div>
  );
}
