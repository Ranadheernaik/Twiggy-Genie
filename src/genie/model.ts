import { google } from "@ai-sdk/google";
import type { LanguageModel } from "ai";
import { AppError } from "@/errors";

const DEFAULT_MODEL = "gemini-3.5-flash-lite";

/** The language model behind Genie. GENIE_MODEL picks another Gemini model without a code change. */
export function genieModel(): LanguageModel {
  if (!process.env.GOOGLE_GENERATIVE_AI_API_KEY) {
    throw new AppError("GENIE_UNAVAILABLE", "Genie is not switched on yet: the AI key is missing.");
  }
  return google(process.env.GENIE_MODEL || DEFAULT_MODEL);
}
