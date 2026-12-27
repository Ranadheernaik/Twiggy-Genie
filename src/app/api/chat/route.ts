import { after } from "next/server";
import { z } from "zod";
import { requireUser } from "@/auth/session";
import { getDb } from "@/db/client";
import { answerInChat } from "@/genie/chat";
import { clearHistory, loadHistory } from "@/genie/history";
import { genieModel } from "@/genie/model";
import { currentWeather } from "@/genie/moment";
import { readBody, respond, respondWith } from "../respond";

/** Seconds that one answer may take, tool calls included. */
export const maxDuration = 60;

const chatSchema = z.object({ text: z.string().trim().min(1).max(1000) });

export function GET() {
  return respond(async () => loadHistory(getDb(), (await requireUser()).id));
}

/** The browser sends only the new text. Everything else comes from the database. */
export function POST(request: Request) {
  return respondWith(async () => {
    const user = await requireUser();
    const { text } = await readBody(request, chatSchema);
    const weather = await currentWeather(user.city);
    return answerInChat({ db: getDb(), user, model: genieModel(), text, weather, keepRunning: after });
  });
}

/** Starts a new conversation. */
export function DELETE() {
  return respond(async () => {
    await clearHistory(getDb(), (await requireUser()).id);
    return [];
  });
}
