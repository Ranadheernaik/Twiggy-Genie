import { logIn, logInSchema, publicProfile } from "@/auth/accounts";
import { startSession } from "@/auth/session";
import { getDb } from "@/db/client";
import { readBody, respond } from "../../respond";

export function POST(request: Request) {
  return respond(async () => {
    const user = await logIn(getDb(), await readBody(request, logInSchema));
    await startSession(user.id);
    return publicProfile(user);
  });
}
