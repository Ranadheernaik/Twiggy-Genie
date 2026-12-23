import { requireUser } from "@/auth/session";
import { issueToken } from "@/auth/tokens";
import { getDb } from "@/db/client";
import { respond } from "../respond";

/** Gives a signed-in user a token for connecting their own assistant. */
export function POST() {
  return respond(async () => ({
    token: await issueToken(getDb(), (await requireUser()).id, "mcp"),
  }));
}
