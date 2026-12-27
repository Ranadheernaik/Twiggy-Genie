import { APICallError, simulateReadableStream } from "ai";
import { MockLanguageModelV4 } from "ai/test";
import { describe, expect, it } from "vitest";
import { firstAvailable } from "@/genie/model";

const failing = (statusCode: number) =>
  new MockLanguageModelV4({
    doStream: async () => {
      throw new APICallError({ message: "failed", url: "", requestBodyValues: {}, statusCode });
    },
  });
const working = () =>
  new MockLanguageModelV4({
    doStream: async () => ({
      stream: simulateReadableStream({ chunks: [{ type: "text-start" as const, id: "text" }] }),
    }),
  });
const options = { prompt: [] };

describe("firstAvailable", () => {
  it("moves on when a model is over its limit, overloaded or retired", async () => {
    const last = working();
    await firstAvailable([failing(429), failing(503), failing(404), last]).doStream(options);
    expect(last.doStreamCalls).toHaveLength(1);
  });

  it("uses only the first model while it works", async () => {
    const spare = working();
    await firstAvailable([working(), spare]).doStream(options);
    expect(spare.doStreamCalls).toHaveLength(0);
  });

  it("moves on when a model accepts the call but never starts to answer", async () => {
    const silent = new MockLanguageModelV4({
      doStream: async ({ abortSignal }) => ({
        stream: new ReadableStream({
          start: (controller) => {
            controller.enqueue({ type: "stream-start", warnings: [] });
            abortSignal?.addEventListener("abort", () => controller.error(new Error("aborted")));
          },
        }),
      }),
    });
    const { stream } = await firstAvailable([silent, working()], 20).doStream(options);
    const first = await stream.getReader().read();
    expect(first.value).toMatchObject({ type: "text-start" }); // peeking at it lost nothing
  });

  it("tries the first model again when the others fail too", async () => {
    let calls = 0;
    const freeAgain = new MockLanguageModelV4({
      doStream: async (options) => (++calls === 1 ? failing(429) : working()).doStream(options),
    });
    const spare = failing(503);
    await firstAvailable([freeAgain, spare]).doStream(options);
    expect([calls, spare.doStreamCalls.length]).toEqual([2, 1]);
  });

  it("shows the error when every model fails", async () => {
    await expect(firstAvailable([failing(404), failing(429)]).doStream(options)).rejects.toMatchObject({
      statusCode: 429,
    });
  });

  it("stops when nobody waits for the answer any more", async () => {
    const spare = working();
    const call = firstAvailable([failing(429), spare]).doStream({ ...options, abortSignal: AbortSignal.abort() });
    await expect(call).rejects.toThrow("failed");
    expect(spare.doStreamCalls).toHaveLength(0);
  });
});
