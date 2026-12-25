import type { AnswerUsage } from "@/genie/chat";
import type { Intent } from "./cases";

export type ToolCall = { name: string; output?: Record<string, unknown>; error?: string };

/** One message to Genie and everything that came back. */
export type Turn = {
  said: string;
  reply: string;
  tools: ToolCall[];
  seconds: number;
  usage: AnswerUsage;
};

const BUSY = "too many messages";
const BUSY_WAIT_MS = 60_000;
const MAX_TRIES = 5;

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** The JSON events of a streamed answer. */
async function readEvents(response: Response): Promise<Record<string, unknown>[]> {
  return (await response.text())
    .split("\n")
    .filter((line) => line.startsWith("data: {"))
    .map((line) => JSON.parse(line.slice("data: ".length)));
}

/** Creates a fresh test user on the site and returns a function that talks to Genie as them. */
export async function startConversation(site: string, profile: Intent["profile"]) {
  const post = async (path: string, body: object, token?: string) => {
    const response = await fetch(`${site}/api/${path}`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify(body),
    });
    if (!response.ok) throw new Error(`${path}: ${response.status} ${await response.text()}`);
    return response;
  };
  const { token } = await (await post("eval/token", profile)).json();

  return async function say(said: string): Promise<Turn> {
    for (let attempt = 1; ; attempt++) {
      const start = performance.now();
      const events = await readEvents(await post("chat", { text: said }, token));
      const seconds = (performance.now() - start) / 1000;

      const failure = events.find(({ type }) => type === "error");
      if (failure) {
        const message = String(failure.errorText);
        if (!message.includes(BUSY) || attempt === MAX_TRIES) throw new Error(message);
        await wait(BUSY_WAIT_MS); // the free limit counts requests per minute
        continue;
      }
      return { said, seconds, ...readAnswer(events) };
    }
  };
}

function readAnswer(events: Record<string, unknown>[]): Pick<Turn, "reply" | "tools" | "usage"> {
  const tools = new Map<unknown, ToolCall>();
  let reply = "";
  let usage: AnswerUsage = { inputTokens: 0, outputTokens: 0 };
  for (const event of events) {
    const tool = tools.get(event.toolCallId);
    if (event.type === "text-delta") reply += event.delta;
    if (event.type === "tool-input-available") {
      tools.set(event.toolCallId, { name: String(event.toolName) });
    }
    if (event.type === "tool-output-available" && tool) {
      tool.output = event.output as ToolCall["output"];
    }
    if (event.type === "tool-output-error" && tool) tool.error = String(event.errorText);
    if (event.messageMetadata) usage = event.messageMetadata as AnswerUsage;
  }
  return { reply: reply.trim(), tools: [...tools.values()], usage };
}
