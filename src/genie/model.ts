import { google } from "@ai-sdk/google";
import { APICallError, type LanguageModel } from "ai";
import { AppError } from "@/errors";

type Model = ReturnType<typeof google>;

/** Tried in this order. Google counts the free limit of each model separately. */
const DEFAULT_MODELS = "gemini-3.5-flash-lite,gemini-3.1-flash-lite,gemini-3.6-flash";

/** 429: over the free limit. 503: Google's servers are full. Another model may still answer. */
const isBusy = (error: unknown) =>
  APICallError.isInstance(error) && (error.statusCode === 429 || error.statusCode === 503);

/** A model that passes a call on to the next one when the one before is busy. */
export function firstAvailable(models: [Model, ...Model[]]): Model {
  const [first, ...others] = models;

  async function attempt<Result>(call: (model: Model) => PromiseLike<Result>): Promise<Result> {
    let current = first;
    for (const next of others) {
      try {
        return await call(current);
      } catch (error) {
        if (!isBusy(error)) throw error;
        console.warn(`${current.modelId} is busy, trying ${next.modelId}:`, (error as Error).message);
        current = next;
      }
    }
    return call(current);
  }

  return {
    specificationVersion: first.specificationVersion,
    provider: first.provider,
    modelId: first.modelId,
    supportedUrls: first.supportedUrls,
    doGenerate: (options) => attempt((model) => model.doGenerate(options)),
    doStream: (options) => attempt((model) => model.doStream(options)),
  };
}

/** The language model behind Genie. GENIE_MODELS changes the list without a code change. */
export function genieModel(): LanguageModel {
  if (!process.env.GOOGLE_GENERATIVE_AI_API_KEY) {
    throw new AppError("GENIE_UNAVAILABLE", "Genie is not switched on yet: the AI key is missing.");
  }
  const [first, ...others] = (process.env.GENIE_MODELS || DEFAULT_MODELS).split(",");
  return firstAvailable([google(first!.trim()), ...others.map((name) => google(name.trim()))]);
}
