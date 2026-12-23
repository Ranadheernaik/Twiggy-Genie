import { profileSchema, publicProfile, updateProfile } from "@/auth/accounts";
import { requireUser } from "@/auth/session";
import { getDb } from "@/db/client";
import { readBody, respond } from "../respond";

export function GET() {
  return respond(async () => publicProfile(await requireUser()));
}

export function PUT(request: Request) {
  return respond(async () => {
    const user = await requireUser();
    return publicProfile(await updateProfile(getDb(), user.id, await readBody(request, profileSchema)));
  });
}
