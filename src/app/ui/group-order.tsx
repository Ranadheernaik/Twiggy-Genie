"use client";

import { useCallback, useState } from "react";
import { ALLERGENS, type Allergen } from "@/domain";
import type { GroupView } from "@/shop/group";
import { api, errorText, rupees } from "./api";
import { AddedBy } from "./cart-panel";
import { DishFacts, VegMark } from "./dish-cards";
import { Logo } from "./icons";
import { useRefresh } from "./use-refresh";

/** The page behind a group link. A friend picks a name and adds dishes; the host does the rest. */
export function GroupOrder(props: { id: string; group: GroupView | string }) {
  const [group, setGroup] = useState(props.group);
  const [name, setName] = useState("");
  const [avoid, setAvoid] = useState<Allergen[]>([]);
  const [notice, setNotice] = useState({ text: "", isError: false });

  const load = useCallback(() => {
    // An error here means that the host has ordered or stopped sharing.
    api<GroupView>(`group/${props.id}`).then(setGroup, (problem) => setGroup(errorText(problem)));
  }, [props.id]);
  useRefresh(load, typeof group !== "string");

  async function add(dish: GroupView["dishes"][number]) {
    try {
      setGroup(
        await api<GroupView>(`group/${props.id}`, "POST", { name, dishId: dish.id, avoidAllergens: avoid }),
      );
      setNotice({ text: `Added ${dish.name}.`, isError: false });
    } catch (problem) {
      setNotice({ text: errorText(problem), isError: true });
    }
  }

  if (typeof group === "string") {
    return (
      <main className="group">
        <h1>Group order</h1>
        <p>{group}</p>
      </main>
    );
  }

  const dishes = group.dishes.filter(({ allergens }) => !allergens.some((name) => avoid.includes(name)));
  return (
    <main className="group">
      <p className="brand">
        <Logo /> Twiggy Genie
      </p>
      <h1>{group.restaurantName ? `Add your dish from ${group.restaurantName}` : "The cart is empty"}</h1>
      <p>Your friend sees what you add, then checks and places the order.</p>

      <div className="card">
        <label>
          Your name
          <input value={name} maxLength={20} onChange={(event) => setName(event.target.value)} />
        </label>
        <fieldset>
          <legend>Your allergies</legend>
          <div className="checks">
            {ALLERGENS.map((allergen) => (
              <label key={allergen}>
                <input
                  type="checkbox"
                  checked={avoid.includes(allergen)}
                  onChange={({ target }) =>
                    setAvoid(target.checked ? [...avoid, allergen] : avoid.filter((other) => other !== allergen))
                  }
                />
                {allergen.replace("_", " ")}
              </label>
            ))}
          </div>
        </fieldset>
      </div>

      <section className="receipt ticket">
        <h2>In the cart</h2>
        <ul>
          {group.items.map((item) => (
            <li key={item.dishId}>
              <span>
                {item.quantity} × {item.name}
                <AddedBy names={item.addedBy} />
              </span>
              <span className="price">{rupees(item.lineTotal)}</span>
            </li>
          ))}
        </ul>
        <p className="total">
          Total <strong className="price">{rupees(group.total)}</strong>
        </p>
      </section>

      <ul className="dishes menu" aria-label="Menu">
        {dishes.map((dish) => (
          <li key={dish.id}>
            <h2>
              <VegMark type={dish.vegType} /> {dish.name}
            </h2>
            <DishFacts spiceLevel={dish.spiceLevel} />
            <p className="buy">
              <strong className="price">{rupees(dish.price)}</strong>
              <button onClick={() => add(dish)} disabled={!name.trim()} aria-label={`Add ${dish.name}`}>
                Add
              </button>
            </p>
          </li>
        ))}
      </ul>

      <p className={notice.isError ? "notice error" : "notice"} role="status">
        {notice.text || (name.trim() ? "Now pick your dish." : "Type your name to add a dish.")}
      </p>
    </main>
  );
}
