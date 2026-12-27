"use client";

import { useEffect, useRef, useState } from "react";
import { CUISINES, type Cuisine } from "@/domain";
import { matchesSearch } from "@/rules/words";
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

/** What the user is looking for. The list and the open menu share it. Egg counts as not veg. */
type Filters = { query: string; cuisine: Cuisine | ""; vegOnly: boolean };
const NO_FILTERS: Filters = { query: "", cuisine: "", vegOnly: false };

type CartActions = {
  cart: SharedCart;
  onQuantity: (dishId: string, quantity: number) => void;
  onNewCart: (dishId: string) => void;
};

/** The Restaurants tab: the list, or the menu of the restaurant that is open. */
export function Restaurants({
  city,
  openId,
  onOpen,
  onAskGenie,
  ...cartActions
}: CartActions & {
  city: string;
  openId: string | null;
  onOpen: (id: string | null) => void;
  onAskGenie: (question?: string) => void;
}) {
  const [filters, setFilters] = useState(NO_FILTERS);
  const change = (part: Partial<Filters>) => setFilters({ ...filters, ...part });
  return (
    <>
      {/* The list stays behind an open menu, so that going back is instant. */}
      <div className="restaurant-list" hidden={openId !== null}>
        <RestaurantList city={city} filters={filters} onChange={change} onOpen={onOpen} onAskGenie={onAskGenie} />
      </div>
      {openId && (
        <RestaurantMenu
          key={openId}
          id={openId}
          filters={filters}
          onChange={change}
          onBack={() => onOpen(null)}
          {...cartActions}
        />
      )}
    </>
  );
}

function SearchBar({
  label,
  query,
  onQuery,
  vegOnly,
  onVegOnly,
}: {
  label: string;
  query: string;
  onQuery: (query: string) => void;
  vegOnly: boolean;
  onVegOnly: (on: boolean) => void;
}) {
  return (
    <div className="filters">
      <input
        type="search"
        aria-label={label}
        placeholder={label}
        maxLength={100}
        value={query}
        onChange={(event) => onQuery(event.target.value)}
      />
      <button aria-pressed={vegOnly} onClick={() => onVegOnly(!vegOnly)}>
        <VegMark type="veg" /> Veg only
      </button>
    </div>
  );
}

/** Every open restaurant in the user's city. It uses the same search as Genie, so the same dishes are left out. */
function RestaurantList({
  city,
  filters,
  onChange,
  onOpen,
  onAskGenie,
}: {
  city: string;
  filters: Filters;
  onChange: (part: Partial<Filters>) => void;
  onOpen: (id: string) => void;
  onAskGenie: (question?: string) => void;
}) {
  const { query, cuisine, vegOnly } = filters;
  const [results, setResults] = useState<Results>();
  const [problem, setProblem] = useState("");

  useEffect(() => {
    let isLatest = true; // an older, slower answer must not replace a newer one
    const timer = setTimeout(async () => {
      const wanted = new URLSearchParams({ limit: "20", query });
      if (cuisine) wanted.set("cuisine", cuisine);
      if (vegOnly) wanted.set("vegOnly", "true");
      try {
        const found = await api<Results>(`restaurants?${wanted}`);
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
      <SearchBar
        label="Search for a dish or a restaurant"
        query={query}
        onQuery={(text) => onChange({ query: text })}
        vegOnly={vegOnly}
        onVegOnly={(on) => onChange({ vegOnly: on })}
      />

      <ul className="cuisines" aria-label="Cuisines">
        {CUISINES.map((name) => (
          <li key={name}>
            <button aria-pressed={cuisine === name} onClick={() => onChange({ cuisine: cuisine === name ? "" : name })}>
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
          {results.totalRestaurants} open {results.totalRestaurants === 1 ? "restaurant" : "restaurants"} in {city}
          {hidden > 0 && `. ${hidden} dishes are left out because of your diet or allergies`}.{" "}
          <button className="link" onClick={() => onAskGenie()}>
            Can’t decide? Ask Genie
          </button>
        </p>
      )}

      {results?.openCuisines && (
        <section className="card nothing">
          <h2>Nothing open in {city} matches this</h2>
          {results.excluded.closed > 0 && <p>Some dishes match, but their restaurants are closed now.</p>}
          <p>Open now: {results.openCuisines.join(", ") || "no restaurants"}.</p>
          <div className="actions">
            <button className="primary" onClick={() => onChange(NO_FILTERS)}>
              Show all restaurants
            </button>
            {query.trim() && (
              <button onClick={() => onAskGenie(`I want ${query.trim()}`)}>Ask Genie for “{query.trim()}”</button>
            )}
          </div>
        </section>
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
function RestaurantMenu({
  id,
  filters: { query, vegOnly },
  onChange,
  cart,
  onQuantity,
  onNewCart,
  onBack,
}: CartActions & {
  id: string;
  filters: Filters;
  onChange: (part: Partial<Filters>) => void;
  onBack: () => void;
}) {
  const [menu, setMenu] = useState<Menu>();
  const [problem, setProblem] = useState("");
  /** The dish that would replace a cart from another restaurant. The user has to agree first. */
  const [asking, setAsking] = useState("");
  const [search, setSearch] = useState("");
  const top = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    top.current?.scrollIntoView(); // the list may have been scrolled down
    api<Menu>(`restaurants/${id}/menu`).then(
      (loaded) => {
        setMenu(loaded);
        // A search for a dish goes on inside the menu. A search for the restaurant's name is done.
        if (loaded.dishes.some(({ name }) => matchesSearch(query, name))) setSearch(query);
      },
      (failure) => setProblem(errorText(failure)),
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the query can't change while a menu is open
  }, [id]);

  const dishes = (menu?.dishes ?? [])
    .filter((dish) => matchesSearch(search, dish.name) && (!vegOnly || dish.vegType === "veg"))
    .sort((a, b) => Number(b.canOrder) - Number(a.canOrder) || b.rating - a.rating);

  const isElsewhere = cart.restaurant !== null && cart.restaurant.id !== id;
  const quantityOf = (dishId: string) => cart.items.find((item) => item.dishId === dishId)?.quantity ?? 0;

  return (
    <>
      <button ref={top} onClick={onBack}>
        ← All restaurants
      </button>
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
          <SearchBar
            label="Search this menu"
            query={search}
            onQuery={setSearch}
            vegOnly={vegOnly}
            onVegOnly={(on) => onChange({ vegOnly: on })}
          />
          <p className="muted" role="status">
            {dishes.length} of {menu.dishes.length} dishes
          </p>
          <ul className="dishes menu" aria-label="Menu">
            {dishes.map((dish) => (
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
