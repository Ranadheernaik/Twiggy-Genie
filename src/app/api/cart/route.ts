import { requireUser } from "@/auth/session";
import { getDb } from "@/db/client";
import { cartChangeSchema, changeCart, clearCart, viewCart } from "@/shop/cart";
import { readBody, respond } from "../respond";

export function GET() {
  return respond(async () => viewCart(getDb(), await requireUser()));
}

export function POST(request: Request) {
  return respond(async () =>
    changeCart(getDb(), await requireUser(), await readBody(request, cartChangeSchema)),
  );
}

export function DELETE() {
  return respond(async () => clearCart(getDb(), await requireUser()));
}
