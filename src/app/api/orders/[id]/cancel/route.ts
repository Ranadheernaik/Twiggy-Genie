import { requireUser } from "@/auth/session";
import { getDb } from "@/db/client";
import { cancelOrder } from "@/shop/orders";
import { respond } from "../../../respond";

export function POST(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  return respond(async () => cancelOrder(getDb(), await requireUser(), (await params).id));
}
