import { requireUser } from "@/auth/session";
import { getDb } from "@/db/client";
import { cartChangeSchema, changeCart, clearCart } from "@/shop/cart";
import { viewSharedCart } from "@/shop/group";
import { readBody, respond } from "../respond";

export function GET() {
  return respond(async () => viewSharedCart(getDb(), await requireUser()));
}

export function POST(request: Request) {
  return respond(async () => {
    const user = await requireUser();
    await changeCart(getDb(), user, await readBody(request, cartChangeSchema));
    return viewSharedCart(getDb(), user);
  });
}

export function DELETE() {
  return respond(async () => {
    const user = await requireUser();
    await clearCart(getDb(), user);
    return viewSharedCart(getDb(), user);
  });
}
