import { requireUser } from "@/auth/session";
import { getDb } from "@/db/client";
import { getMenu } from "@/shop/menu";
import { respond } from "../../../respond";

export function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  return respond(async () => getMenu(getDb(), await requireUser(), (await params).id));
}
