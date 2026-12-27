import { getDb } from "@/db/client";
import { addForFriend, friendDishSchema, viewGroup } from "@/shop/group";
import { readBody, respond } from "../../respond";

type Context = { params: Promise<{ id: string }> };

/** Friends have no account. The long random id in the link is what lets them in. */
export function GET(_request: Request, { params }: Context) {
  return respond(async () => viewGroup(getDb(), (await params).id));
}

export function POST(request: Request, { params }: Context) {
  return respond(async () =>
    addForFriend(getDb(), (await params).id, await readBody(request, friendDishSchema)),
  );
}
