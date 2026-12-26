"use client";

import { useEffect, useState } from "react";
import type { getOrder } from "@/shop/orders";
import { api, errorText, rupees } from "./api";

type Order = Awaited<ReturnType<typeof getOrder>>;

const STAGES = [
  ["PLACED", "Placed"],
  ["ACCEPTED", "Accepted"],
  ["PREPARING", "Preparing"],
  ["OUT_FOR_DELIVERY", "On the way"],
  ["DELIVERED", "Delivered"],
] as const;

/** A placed order. The server pushes each change until it is delivered or cancelled. */
export function OrderCard({ orderId }: { orderId: string }) {
  const [order, setOrder] = useState<Order | null>(null);
  const [error, setError] = useState("");
  const isOver = order?.status === "DELIVERED" || order?.status === "CANCELLED";

  useEffect(() => {
    if (isOver) return;
    // The browser connects again by itself when the server ends a long connection.
    const changes = new EventSource(`/api/orders/${orderId}/live`);
    changes.onmessage = ({ data }) => setOrder(JSON.parse(data));
    return () => changes.close();
  }, [orderId, isOver]);

  async function cancel() {
    try {
      setOrder(await api<Order>(`orders/${orderId}/cancel`, "POST"));
      setError("");
    } catch (problem) {
      setError(errorText(problem));
    }
  }

  if (!order) return null;
  const reached = STAGES.findIndex(([status]) => status === order.status);

  return (
    <section className="receipt" aria-live="polite">
      <h3>
        {order.restaurant.name} <span className="price">{rupees(order.total)}</span>
      </h3>
      {order.status === "CANCELLED" ? (
        <p>This order was cancelled.</p>
      ) : (
        <ol className="stages">
          {STAGES.map(([status, name], index) => (
            <li
              key={status}
              className={index <= reached ? "reached" : undefined}
              aria-current={index === reached ? "step" : undefined}
            >
              {name}
            </li>
          ))}
        </ol>
      )}
      {!isOver && <p className="muted">About {order.minutesLeft} min left</p>}
      {order.canCancel && <button onClick={cancel}>Cancel order</button>}
      {error && <p className="error">{error}</p>}
    </section>
  );
}
