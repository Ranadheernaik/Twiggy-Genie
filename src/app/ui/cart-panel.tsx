import type { SharedCart } from "@/shop/group";
import { rupees } from "./api";
import { GroupLink } from "./group-link";

/** The live cart. The buttons use the same rules as Genie, through the REST API. */
export function CartPanel({
  cart,
  error,
  busy,
  onQuantity,
  onShare,
  onCheckOut,
}: {
  cart: SharedCart;
  error: string;
  busy: boolean;
  onQuantity: (dishId: string, quantity: number) => void;
  onShare: (on: boolean) => void;
  /** Genie shows the preview, so the same yes is needed as for an order made by chatting. */
  onCheckOut: () => void;
}) {
  return (
    <aside className="cart" aria-label="Your cart">
      <h2>Your cart</h2>
      {cart.restaurant ? (
        <p className="muted">
          {cart.restaurant.name}, about {cart.etaMinutes} min
        </p>
      ) : (
        <p className="muted">Empty. Add a dish from a menu, or ask Genie.</p>
      )}
      <ul>
        {cart.items.map((item) => (
          <li key={item.dishId}>
            <span>
              {item.name}
              <AddedBy names={cart.addedBy[item.dishId]} />
            </span>
            <span className="price">{rupees(item.lineTotal)}</span>
            <Stepper
              name={item.name}
              quantity={item.quantity}
              onChange={(quantity) => onQuantity(item.dishId, quantity)}
            />
            {item.problems.map((problem) => (
              <p className="error" key={problem}>
                {problem}
              </p>
            ))}
          </li>
        ))}
      </ul>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {cart.items.length > 0 && (
        <p className="total">
          Total <strong className="price">{rupees(cart.total)}</strong>
        </p>
      )}
      {cart.items.length > 0 && (
        <button className="primary" onClick={onCheckOut} disabled={busy}>
          Review order
        </button>
      )}
      <GroupLink shareId={cart.shareId} hasDishes={cart.items.length > 0} onShare={onShare} />
    </aside>
  );
}

export function Stepper({
  name,
  quantity,
  onChange,
}: {
  name: string;
  quantity: number;
  onChange: (quantity: number) => void;
}) {
  return (
    <span className="stepper">
      <button aria-label={`One less ${name}`} onClick={() => onChange(quantity - 1)}>
        −
      </button>
      {quantity}
      <button aria-label={`One more ${name}`} onClick={() => onChange(quantity + 1)}>
        +
      </button>
    </span>
  );
}

/** The friends who added a dish in a group order. */
export function AddedBy({ names = [] }: { names?: string[] }) {
  return names.length > 0 && <small className="added-by">Added by {names.join(", ")}</small>;
}
