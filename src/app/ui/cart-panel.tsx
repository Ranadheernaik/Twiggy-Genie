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
        <p className="muted">Empty. Dishes appear here as Genie adds them.</p>
      )}
      <ul>
        {cart.items.map((item) => (
          <li key={item.dishId}>
            <span>
              {item.name}
              <AddedBy names={cart.addedBy[item.dishId]} />
            </span>
            <span className="price">{rupees(item.lineTotal)}</span>
            <span className="stepper">
              <button
                aria-label={`One less ${item.name}`}
                onClick={() => onQuantity(item.dishId, item.quantity - 1)}
              >
                −
              </button>
              {item.quantity}
              <button
                aria-label={`One more ${item.name}`}
                onClick={() => onQuantity(item.dishId, item.quantity + 1)}
              >
                +
              </button>
            </span>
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
      {(cart.items.length > 0 || cart.shareId) && <GroupLink shareId={cart.shareId} onShare={onShare} />}
    </aside>
  );
}

/** The friends who added a dish in a group order. */
export function AddedBy({ names = [] }: { names?: string[] }) {
  return names.length > 0 && <small className="added-by">Added by {names.join(", ")}</small>;
}
