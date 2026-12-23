import { z } from "zod";
import { requireUser } from "@/auth/session";
import { getDb } from "@/db/client";
import { listOrders, placeOrder } from "@/shop/orders";
import { readBody, respond } from "../respond";

export function GET() {
  return respond(async () => listOrders(getDb(), await requireUser()));
}

export function POST(request: Request) {
  return respond(async () => {
    const user = await requireUser();
    const { confirmationId } = await readBody(request, z.object({ confirmationId: z.string() }));
    return placeOrder(getDb(), user, confirmationId);
  });
}
