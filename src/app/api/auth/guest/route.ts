import { createEvalUser, evalProfileSchema, publicProfile } from "@/auth/accounts";
import { startSession } from "@/auth/session";
import { getDb } from "@/db/client";
import { respond } from "../../respond";

/** A new, empty account without an email, for looking around. It ends with its session. */
export function POST() {
  return respond(async () => {
    const guest = await createEvalUser(getDb(), evalProfileSchema.parse({ diet: "nonveg", city: "Bengaluru" }));
    await startSession(guest.id);
    return publicProfile(guest);
  }, 201);
}
