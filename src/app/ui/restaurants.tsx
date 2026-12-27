"use client";

import { useEffect, useRef, useState } from "react";
import { CUISINES, type Cuisine } from "@/domain";
import type { SharedCart } from "@/shop/group";
import type { getMenu } from "@/shop/menu";
import type { searchRestaurants } from "@/shop/search";
import { api, errorText, rupees } from "./api";
import { Stepper } from "./cart-panel";
import { DishFacts, VegMark } from "./dish-cards";

type Results = Awaited<ReturnType<typeof searchRestaurants>>;
type Menu = Awaited<ReturnType<typeof getMenu>>;

/** The dataset has no photos, so each cuisine gets a picture of its own. */
const PICTURES: Record<Cuisine, string> = {
  Biryani: "🍛",
  Chinese: "🥡",
  Desserts: "🍨",
  Healthy: "🥗",
  "North Indian": "🍲",
  Seafood: "🦐",
  "South Indian": "🥥",
  "Street Food": "🥟",
};

const TYPING_PAUSE_MS = 250;

/** One switch for the list and the menus. Egg counts as not veg, as on Indian menus. */
type VegFilter = { vegOnly: boolean; onVegOnly: (on: boolean) => void };

const VegOnlyButton = ({ vegOnly, onVegOnly }: VegFilter) => (
  <button aria-pressed={vegOnly} onClick={() => onVegOnly(!vegOnly)}>
    <VegMark type="veg" /> Veg only
  </button>
);

/** Every open restaurant in the user's city. It uses the same search as Genie, so the same dishes are left out. */
export function RestaurantList({
  vegOnly,
  onVegOnly,
  onOpen,
  onAskGenie,
}: VegFilter & { onOpen: (id: string) => void; onAskGenie: () => void }) {
  const [query, setQuery] = useState("");
  const [cuisine, setCuisine] = useState<Cuisine | "">("");
  const [results, setResults] = useState<Results>();
  const [problem, setProblem] = useState("");

  useEffect(() => {
    let isLatest = true; // an older, slower answer must not replace a newer one
    const timer = setTimeout(async () => {
      const filters = new URLSearchParams({ limit: "20", query });
      if (cuisine) filters.set("cuisine", cuisine);
      if (vegOnly) filters.set("vegOnly", "true");
      try {
        const found = await api<Results>(`restaurants?${filters}`);
        if (isLatest) setResults(found);
        if (isLatest) setProblem("");
      } catch (failure) {
        if (isLatest) setProblem(errorText(failure));
      }
    }, TYPING_PAUSE_MS);
    return () => {
      isLatest = false;
      clearTimeout(timer);
    };
  }, [query, cuisine, vegOnly]);

  const hidden = results ? results.excluded.diet + results.excluded.allergen : 0;
  return (
    <>
      <div className="filters">
        <input
          type="search"
          aria-label="Search restaurants and dishes"
          placeholder="Search for a dish or a restaurant"
          maxLength={100}
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
        <VegOnlyButton vegOnly={vegOnly} onVegOnly={onVegOnly} />
      </div>

      <ul className="cuisines" aria-label="Cuisines">
        {CUISINES.map((name) => (
          <li key={name}>
            <button aria-pressed={cuisine === name} onClick={() => setCuisine(cuisine === name ? "" : name)}>
              <span aria-hidden="true">{PICTURES[name]}</span>
              {name}
            </button>
          </li>
        ))}
      </ul>

      {problem && (
        <p className="error" role="alert">
          {problem}
        </p>
      )}
      {results && (
        <p className="muted" role="status">
          {results.totalRestaurants} open {results.totalRestaurants === 1 ? "restaurant" : "restaurants"} near you
          {hidden > 0 && `. ${hidden} dishes are left out because of your diet or allergies`}.{" "}
          <button className="link" onClick={onAskGenie}>
            Can’t decide? Ask Genie
          </button>
        </p>
      )}

      <ul className="restaurants" aria-label="Restaurants">
        {results?.restaurants.map((restaurant) => (
          <li key={restaurant.id}>
            <button onClick={() => onOpen(restaurant.id)}>
              <span className="picture" aria-hidden="true">
                {PICTURES[restaurant.cuisine]}
              </span>
              <strong>{restaurant.name}</strong>
              <Rating value={restaurant.rating} />
              <span className="muted">
                {restaurant.cuisine}, {"₹".repeat(restaurant.priceBand)}
              </span>
              <span className="muted">{Math.min(...restaurant.dishes.map((dish) => dish.etaMinutes))} min</span>
              <span className="best">
                {restaurant.matchingDishCount} {vegOnly && "veg "}
                {restaurant.matchingDishCount === 1 ? "dish" : "dishes"}
              </span>
              <span className="muted best">
                {[...new Set(restaurant.dishes.map((dish) => dish.name.replace(/ \(.*/, "")))].slice(0, 3).join(", ")}
              </span>
            </button>
          </li>
        ))}
      </ul>
    </>
  );
}

const Rating = ({ value }: { value: number }) => (
  <span className="rating" aria-label={`Rated ${value} of 5`}>
    ★ {value.toFixed(1)}
  </span>
);

/** One restaurant's menu. Dishes that the user can't have are shown last, with the reason. */
export function RestaurantMenu({
  id,
  cart,
  vegOnly,
  onVegOnly,
  onQuantity,
  onNewCart,
  onBack,
}: VegFilter & {
  id: string;
  cart: SharedCart;
  onQuantity: (dishId: string, quantity: number) => void;
  onNewCart: (dishId: string) => void;
  onBack: () => void;
}) {
  const [menu, setMenu] = useState<Menu>();
  const [problem, setProblem] = useState("");
  /** The dish that would replace a cart from another restaurant. The user has to agree first. */
  const [asking, setAsking] = useState("");
  const top = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    top.current?.scrollIntoView(); // the list may have been scrolled down
    api<Menu>(`restaurants/${id}/menu`).then(setMenu, (failure) => setProblem(errorText(failure)));
  }, [id]);

  const isElsewhere = cart.restaurant !== null && cart.restaurant.id !== id;
  const quantityOf = (dishId: string) => cart.items.find((item) => item.dishId === dishId)?.quantity ?? 0;

  return (
    <>
      <div className="menu-bar">
        <button ref={top} onClick={onBack}>
          ← All restaurants
        </button>
        <VegOnlyButton vegOnly={vegOnly} onVegOnly={onVegOnly} />
      </div>
      {problem && (
        <p className="error" role="alert">
          {problem}
        </p>
      )}
      {menu && (
        <>
          <div className="menu-head">
            <span className="picture" aria-hidden="true">
              {PICTURES[menu.restaurant.cuisine]}
            </span>
            <div>
              <h2>{menu.restaurant.name}</h2>
              <p>
                <Rating value={menu.restaurant.rating} /> {menu.restaurant.cuisine},{" "}
                {"₹".repeat(menu.restaurant.priceBand)}
              </p>
              <p className="muted">Open {menu.restaurant.openHours}</p>
            </div>
          </div>
          <ul className="dishes menu" aria-label="Menu">
            {menu.dishes
              .filter((dish) => !vegOnly || dish.vegType === "veg")
              .sort((a, b) => Number(b.canOrder) - Number(a.canOrder) || b.rating - a.rating)
              .map((dish) => (
                <li key={dish.id} className={dish.canOrder ? undefined : "unavailable"}>
                  <h3>
                    <VegMark type={dish.vegType} /> {dish.name}
                  </h3>
                  <DishFacts spiceLevel={dish.spiceLevel} minutes={dish.etaMinutes} />
                  {dish.reasons.map((reason) => (
                    <p className="error" key={reason}>
                      {reason}
                    </p>
                  ))}
                  {asking === dish.id && (
                    <p className="muted">Your cart has dishes from {cart.restaurant?.name}. Start a new cart?</p>
                  )}
                  <div className="buy">
                    <strong className="price">{rupees(dish.price)}</strong>
                    {!dish.canOrder ? null : asking === dish.id ? (
                      <span className="answers">
                        <button onClick={() => setAsking("")}>No</button>
                        <button
                          className="primary"
                          onClick={() => {
                            setAsking("");
                            onNewCart(dish.id);
                          }}
                        >
                          Yes
                        </button>
                      </span>
                    ) : quantityOf(dish.id) > 0 ? (
                      <Stepper
                        name={dish.name}
                        quantity={quantityOf(dish.id)}
                        onChange={(quantity) => onQuantity(dish.id, quantity)}
                      />
                    ) : (
                      <button
                        onClick={() => (isElsewhere ? setAsking(dish.id) : onQuantity(dish.id, 1))}
                        aria-label={`Add ${dish.name}`}
                      >
                        Add
                      </button>
                    )}
                  </div>
                </li>
              ))}
          </ul>
        </>
      )}
    </>
  );
}
