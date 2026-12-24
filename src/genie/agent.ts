import {
  convertToModelMessages,
  isStepCount,
  streamText,
  type LanguageModel,
  type UIMessage,
} from "ai";
import type { User } from "@/auth/tokens";
import type { Database } from "@/db/client";
import { viewCart } from "@/shop/cart";
import { allergensToAvoid } from "./allergies";
import { approvedConfirmation, messageText } from "./consent";
import { instructionsFor } from "./instructions";
import { connectTools } from "./tools";

/** Older messages are saved and shown, but not sent to the model. */
const MESSAGES_FOR_MODEL = 20;
const MAX_STEPS = 10;

/** The profile plus every allergy mentioned in this chat, so all the rules apply to both. */
function withMentionedAllergies(user: User, history: UIMessage[]): User {
  const said = history.filter(({ role }) => role === "user").map(messageText);
  return { ...user, allergens: [...new Set([...user.allergens, ...allergensToAvoid(said)])] };
}

/** Answers the last message in the history. The model decides what to do; code decides what is allowed. */
export async function runGenie(options: {
  db: Database;
  user: User;
  model: LanguageModel;
  history: UIMessage[];
}) {
  const { db, model, history } = options;
  const user = withMentionedAllergies(options.user, history);
  const approvedId = approvedConfirmation(history);
  const tools = await connectTools(db, user, approvedId);
  const recent = history.slice(-MESSAGES_FOR_MODEL);
  const firstQuestion = recent.findIndex(({ role }) => role === "user");

  return streamText({
    model,
    instructions: instructionsFor(user, await viewCart(db, user), approvedId !== null),
    messages: await convertToModelMessages(recent.slice(firstQuestion), { tools }),
    tools,
    stopWhen: isStepCount(MAX_STEPS),
    // After a clear yes, the first step must be to place the order.
    prepareStep: ({ stepNumber }) =>
      approvedId && stepNumber === 0
        ? { toolChoice: { type: "tool", toolName: "place_order" } }
        : { toolChoice: "auto" },
  });
}
