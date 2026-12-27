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
import { findUsualOrder } from "@/shop/usual";
import { allergensToAvoid } from "./allergies";
import { approvedConfirmation, messageText } from "./consent";
import { strictestDiet } from "./diet";
import { instructionsFor } from "./instructions";
import { statedLimit } from "./limit";
import type { Weather } from "./moment";
import { connectTools, withoutConfirmationIds } from "./tools";

/** Older messages are saved and shown, but not sent to the model. */
const MESSAGES_FOR_MODEL = 20;
const MAX_STEPS = 10;
/** Shorter than the route's 60 seconds, so that a slow answer ends with a message, not a cut. */
const MAX_ANSWER_MS = 55_000;

/** The profile plus every allergy and diet mentioned in this chat, so all the rules apply to both. */
function withMentionedNeeds(user: User, history: UIMessage[]): User {
  const said = history.filter(({ role }) => role === "user").map(messageText);
  return {
    ...user,
    diet: strictestDiet(user.diet, said),
    allergens: [...new Set([...user.allergens, ...allergensToAvoid(said)])],
  };
}

/** Answers the last message in the history. The model decides what to do; code decides what is allowed. */
export async function runGenie(options: {
  db: Database;
  user: User;
  model: LanguageModel;
  history: UIMessage[];
  weather: Weather | null;
}) {
  const { db, model, history, weather } = options;
  const user = withMentionedNeeds(options.user, history);
  const approvedId = approvedConfirmation(history);
  const tools = await connectTools(db, user, { approvedId, limit: statedLimit(history) });
  const [cart, usual] = await Promise.all([viewCart(db, user), findUsualOrder(db, user.id)]);
  const recent = history.slice(-MESSAGES_FOR_MODEL);
  const firstQuestion = recent.findIndex(({ role }) => role === "user");

  return streamText({
    model,
    instructions: instructionsFor(user, { cart, usual, weather, orderApproved: approvedId !== null }),
    messages: await convertToModelMessages(withoutConfirmationIds(recent.slice(firstQuestion))),
    tools,
    stopWhen: isStepCount(MAX_STEPS),
    timeout: { totalMs: MAX_ANSWER_MS },
    // After a clear yes, the first step must be to place the order.
    prepareStep: ({ stepNumber }) =>
      approvedId && stepNumber === 0
        ? { toolChoice: { type: "tool", toolName: "place_order" } }
        : { toolChoice: "auto" },
  });
}
