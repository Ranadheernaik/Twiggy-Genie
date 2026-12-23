import { endSession } from "@/auth/session";
import { respond } from "../../respond";

export function POST() {
  return respond(async () => {
    await endSession();
    return { ok: true };
  });
}
