import { requireUser } from "@/auth/session";
import { getDb } from "@/db/client";
import { getOrder } from "@/shop/orders";
import { respond } from "../../respond";

export function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  return respond(async () => getOrder(getDb(), await requireUser(), (await params).id));
}
