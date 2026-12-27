import type { DynamicToolUIPart } from "ai";
import type { z } from "zod";
import type { searchOutput } from "@/mcp/outputs";
import { rupees } from "./api";

const MOST_CARDS = 6;
const HOTTEST = 5;

/** The square mark that Indian menus use: green for veg, red for non-veg, amber for egg. */
export function VegMark({ type }: { type: "veg" | "egg" | "nonveg" }) {
  const name = { veg: "Veg", egg: "Contains egg", nonveg: "Non-veg" }[type];
  return <span className={`veg-mark ${type}`} role="img" aria-label={name} title={name} />;
}

export function DishFacts({ spiceLevel, minutes }: { spiceLevel: number; minutes?: number }) {
  return (
    <p className="facts">
      <span className="spice" role="img" aria-label={`Spice ${spiceLevel} of ${HOTTEST}`}>
        {Array.from({ length: HOTTEST }, (_, index) => (
          <i key={index} className={index < spiceLevel ? "on" : undefined} />
        ))}
      </span>
      {minutes !== undefined && `${minutes} min`}
    </p>
  );
}

type Found = z.infer<typeof searchOutput>["restaurants"][number];
export type AddDish = (dish: Found["dishes"][number], restaurant: Found) => void;

/** The dishes that a search found, best restaurant first. */
export function DishCards({ part, onAdd }: { part: DynamicToolUIPart; onAdd?: AddDish }) {
  if (part.state !== "output-available") return null;
  const { restaurants } = part.output as z.infer<typeof searchOutput>;
  // The best dish of every restaurant first, then the second best, so that one place can't fill the row.
  const cards = restaurants
    .flatMap((restaurant) => restaurant.dishes.map((dish, rank) => ({ dish, rank, restaurant })))
    .sort((a, b) => a.rank - b.rank)
    .slice(0, MOST_CARDS);
  if (cards.length === 0) return null;

  return (
    <ul className="dishes" aria-label="Dishes found">
      {cards.map(({ dish, restaurant }) => (
        <li key={dish.id}>
          <h3>
            <VegMark type={dish.veg_type} /> {dish.name}
          </h3>
          <p className="muted">{restaurant.name}</p>
          <DishFacts spiceLevel={dish.spice_level} minutes={dish.eta_minutes} />
          <p className="buy">
            <strong className="price">{rupees(dish.price)}</strong>
            {onAdd && (
              <button onClick={() => onAdd(dish, restaurant)} aria-label={`Add ${dish.name}`}>
                Add
              </button>
            )}
          </p>
        </li>
      ))}
    </ul>
  );
}
