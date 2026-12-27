import { google } from "@ai-sdk/google";
import { defaultSettingsMiddleware, wrapLanguageModel, type LanguageModel } from "ai";
import { AppError } from "@/errors";

type Model = ReturnType<typeof google>;

/**
 * Tried in this order. Google counts the free limits of the first three separately. The last name
 * always points to a current model, in case the others are retired.
 */
const DEFAULT_MODELS =
  "gemini-3.5-flash-lite,gemini-3.1-flash-lite,gemma-4-26b-a4b-it,gemini-flash-lite-latest";

type StreamOptions = Parameters<Model["doStream"]>[0];

/** A free model sometimes accepts a call and then never answers. */
const FIRST_WORD_MS = 8_000;
/** The last model has nobody to pass the call to, so it gets longer. */
const LAST_CHANCE_MS = 20_000;

const NOT_YET_AN_ANSWER = new Set(["stream-start", "response-metadata", "raw"]);

/** Starts an answer, and gives up if its first words or tool call take too long. */
async function startAnswer(model: Model, options: StreamOptions, limitMs: number) {
  const giveUp = new AbortController();
  const timer = setTimeout(() => giveUp.abort(), limitMs);
  const signals = [giveUp.signal, options.abortSignal].filter((signal) => signal !== undefined);
  try {
    const answer = await model.doStream({ ...options, abortSignal: AbortSignal.any(signals) });
    const [preview, stream] = answer.stream.tee();
    const reader = preview.getReader();
    let next = await reader.read();
    while (next.value && NOT_YET_AN_ANSWER.has(next.value.type)) next = await reader.read();
    void reader.cancel(); // only this copy: the caller reads the other one from the start
    return { ...answer, stream };
  } catch (error) {
    if (giveUp.signal.aborted) throw new Error(`${model.modelId} did not start to answer`);
    throw error;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * A model that passes a call on to the next one when the one before fails or stays silent. The
 * reason doesn't matter: a model can be busy, over its limit or retired, and the next may work.
 * It goes through the list twice, because a limit per minute may be over by the second time.
 */
export function firstAvailable(models: [Model, ...Model[]], limitMs = FIRST_WORD_MS): Model {
  const [first] = models;
  const turns = [...models, ...models];

  async function doStream(options: StreamOptions) {
    for (const [index, model] of turns.slice(0, -1).entries()) {
      try {
        return await startAnswer(model, options, limitMs);
      } catch (error) {
        if (options.abortSignal?.aborted) throw error; // nobody waits for an answer any more
        console.warn(`${model.modelId} failed, trying ${turns[index + 1]!.modelId}:`, (error as Error).message);
      }
    }
    return startAnswer(turns.at(-1)!, options, LAST_CHANCE_MS);
  }

  const { specificationVersion, provider, modelId, supportedUrls } = first;
  return {
    specificationVersion,
    provider,
    modelId,
    supportedUrls,
    doGenerate: (options) => first.doGenerate(options), // Genie only streams
    doStream,
  };
}

/** Gemma thinks for about 10 seconds unless told not to. The others already think very little. */
const withoutThinking = defaultSettingsMiddleware({
  settings: { providerOptions: { google: { thinkingConfig: { thinkingLevel: "minimal" } } } },
});

function modelNamed(name: string): Model {
  const model = google(name);
  return name.startsWith("gemma") ? wrapLanguageModel({ model, middleware: withoutThinking }) : model;
}

/** The language model behind Genie. GENIE_MODELS changes the list without a code change. */
export function genieModel(): LanguageModel {
  if (!process.env.GOOGLE_GENERATIVE_AI_API_KEY) {
    throw new AppError("GENIE_UNAVAILABLE", "Genie is not switched on yet: the AI key is missing.");
  }
  const names = (process.env.GENIE_MODELS || DEFAULT_MODELS).split(",").map((name) => name.trim());
  const [first, ...others] = names.map(modelNamed);
  return firstAvailable([first!, ...others]);
}
