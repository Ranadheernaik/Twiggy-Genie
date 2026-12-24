import type { CartView } from "@/shop/cart";
import { rupees } from "./api";

/** The live cart. The buttons use the same rules as Genie, through the REST API. */
export function CartPanel({
  cart,
  error,
  onQuantity,
}: {
  cart: CartView;
  error: string;
  onQuantity: (dishId: string, quantity: number) => void;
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
            <span>{item.name}</span>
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
          Total <strong>{rupees(cart.total)}</strong>
        </p>
      )}
    </aside>
  );
}
