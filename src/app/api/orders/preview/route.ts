import { requireUser } from "@/auth/session";
import { getDb } from "@/db/client";
import { previewOrder, previewSchema } from "@/shop/orders";
import { readBody, respond } from "../../respond";

export function POST(request: Request) {
  return respond(async () =>
    previewOrder(getDb(), await requireUser(), await readBody(request, previewSchema)),
  );
}
