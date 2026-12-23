import { createEvalUser, evalProfileSchema } from "@/auth/accounts";
import { issueToken } from "@/auth/tokens";
import { getDb } from "@/db/client";
import { readBody, respond } from "../../respond";

/**
 * Required by the contest's tests, so it is open to anyone. It can only create a new,
 * empty user. It never returns a token for an existing one.
 */
export function POST(request: Request) {
  return respond(async () => {
    const user = await createEvalUser(getDb(), await readBody(request, evalProfileSchema));
    return { token: await issueToken(getDb(), user.id, "mcp") };
  });
}
