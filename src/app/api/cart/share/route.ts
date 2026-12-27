import { requireUser } from "@/auth/session";
import { getDb } from "@/db/client";
import { startGroup, stopGroup } from "@/shop/group";
import { respond } from "../../respond";

export function POST() {
  return respond(async () => startGroup(getDb(), await requireUser()));
}

export function DELETE() {
  return respond(async () => stopGroup(getDb(), await requireUser()));
}
