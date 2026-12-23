import { publicProfile, signUp, signUpSchema } from "@/auth/accounts";
import { startSession } from "@/auth/session";
import { getDb } from "@/db/client";
import { readBody, respond } from "../../respond";

export function POST(request: Request) {
  return respond(async () => {
    const user = await signUp(getDb(), await readBody(request, signUpSchema));
    await startSession(user.id);
    return publicProfile(user);
  }, 201);
}
