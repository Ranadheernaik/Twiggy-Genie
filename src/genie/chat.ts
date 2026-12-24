import {
  APICallError,
  createUIMessageStreamResponse,
  RetryError,
  toUIMessageStream,
  type LanguageModel,
} from "ai";
import type { User } from "@/auth/tokens";
import type { Database } from "@/db/client";
import { runGenie } from "./agent";
import { loadHistory, saveMessage } from "./history";
import { ToolRefusal } from "./tools";

/** What the person sees when a step fails. Unexpected details stay in the server log. */
export function describeFailure(error: unknown): string {
  if (error instanceof ToolRefusal) return error.message;
  const cause = RetryError.isInstance(error) ? error.lastError : error;
  if (APICallError.isInstance(cause) && cause.statusCode === 429) {
    return "Genie is getting too many messages right now. Wait a minute and try again.";
  }
  console.error(error);
  return "Genie could not answer. Please try again.";
}

/** Saves the user's message, streams Genie's answer, and saves that too when it ends. */
export async function answerInChat(options: {
  db: Database;
  user: User;
  model: LanguageModel;
  text: string;
}): Promise<Response> {
  const { db, user, model, text } = options;
  const history = await loadHistory(db, user.id);
  history.push(await saveMessage(db, user.id, { role: "user", parts: [{ type: "text", text }] }));

  const result = await runGenie({ db, user, model, history });
  return createUIMessageStreamResponse({
    stream: toUIMessageStream({
      stream: result.stream,
      onError: describeFailure,
      onEnd: async ({ responseMessage }) => {
        if (responseMessage.parts.length === 0) return;
        await saveMessage(db, user.id, { role: "assistant", parts: responseMessage.parts });
      },
    }),
  });
}
