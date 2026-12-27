import {
  APICallError,
  consumeStream,
  createUIMessageStreamResponse,
  RetryError,
  toUIMessageStream,
  type LanguageModel,
} from "ai";
import type { User } from "@/auth/tokens";
import type { Database } from "@/db/client";
import { runGenie } from "./agent";
import { deleteMessage, loadHistory, saveMessage } from "./history";
import type { Weather } from "./moment";
import { ToolRefusal } from "./tools";

export type AnswerUsage = { inputTokens: number; outputTokens: number };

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
  weather?: Weather | null;
  /** Keeps the server running until the answer is saved, even if the user closes the page. */
  keepRunning?: (work: Promise<void>) => void;
}): Promise<Response> {
  const { db, user, model, text, weather = null, keepRunning = () => {} } = options;
  const history = await loadHistory(db, user.id);
  const question = await saveMessage(db, user.id, { role: "user", parts: [{ type: "text", text }] });
  history.push(question);

  const result = await runGenie({ db, user, model, history, weather });
  return createUIMessageStreamResponse({
    // A second reader. Without it, the answer would stop and be lost when the page closes.
    consumeSseStream: ({ stream }) => keepRunning(consumeStream({ stream })),
    stream: toUIMessageStream({
      stream: result.stream,
      onError: describeFailure,
      // Sent with the answer, so that the evals can report its cost.
      messageMetadata: ({ part }): AnswerUsage | undefined =>
        part.type === "finish"
          ? {
              inputTokens: part.totalUsage.inputTokens ?? 0,
              outputTokens: part.totalUsage.outputTokens ?? 0,
            }
          : undefined,
      onEnd: async ({ responseMessage: { parts } }) => {
        // Without an answer, forget the question too. A "yes" sent again must still follow the preview.
        if (parts.every(({ type }) => type === "step-start")) await deleteMessage(db, question.id);
        else await saveMessage(db, user.id, { role: "assistant", parts });
      },
    }),
  });
}
