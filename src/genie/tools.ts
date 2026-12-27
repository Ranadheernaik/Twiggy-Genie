import { Client } from "@modelcontextprotocol/client";
import { InMemoryTransport } from "@modelcontextprotocol/server";
import { dynamicTool, isToolUIPart, jsonSchema, type JSONSchema7, type ToolSet, type UIMessage } from "ai";
import type { User } from "@/auth/tokens";
import type { Database } from "@/db/client";
import { createMcpServer } from "@/mcp/server";

/** A tool said no. The message was written for the user and the model to read. */
export class ToolRefusal extends Error {}

/** The model never sees a confirmation id, so it has nothing to copy, reuse or invent. */
function hideConfirmationId(output: unknown) {
  const visible = { ...(output as Record<string, unknown>) };
  delete visible.confirmation_id;
  return visible;
}

/** The same for earlier messages, whose tool results are sent to the model again. */
export function withoutConfirmationIds(history: UIMessage[]): UIMessage[] {
  return history.map((message) => ({
    ...message,
    parts: message.parts.map((part) =>
      isToolUIPart(part) && part.state === "output-available"
        ? { ...part, output: hideConfirmationId(part.output) }
        : part,
    ),
  }));
}

/**
 * Genie's tools are the ones on our MCP server, reached by a real MCP client. The two ends
 * are joined in memory, because both run in this process.
 *
 * `place_order` exists only when `approvedId` is set, and takes no input: this code, not
 * the model, supplies the id that the user approved. In the same way, a limit found by code
 * replaces whatever limit the model passes to `preview_order`.
 */
export async function connectTools(
  db: Database,
  user: User,
  { approvedId, limit }: { approvedId: string | null; limit: number | null | undefined },
): Promise<ToolSet> {
  const [clientEnd, serverEnd] = InMemoryTransport.createLinkedPair();
  await createMcpServer(db, user).connect(serverEnd);
  const client = new Client({ name: "genie", version: "1.0.0" });
  await client.connect(clientEnd);

  /** Runs a tool. A refusal is thrown, so that the model and the page both see it as an error. */
  const call = async (name: string, args: Record<string, unknown>) => {
    const result = await client.callTool({ name, arguments: args });
    if (!result.isError) return result.structuredContent;
    const [first] = result.content;
    throw new ToolRefusal(first?.type === "text" ? first.text : "The tool failed.");
  };

  const tools: ToolSet = {};
  for (const { name, description, inputSchema } of (await client.listTools()).tools) {
    if (name === "place_order") continue;
    tools[name] = dynamicTool({
      description,
      inputSchema: jsonSchema(inputSchema as JSONSchema7),
      execute: (input) => {
        const args = input as Record<string, unknown>;
        const knowsLimit = name === "preview_order" && limit !== undefined;
        return call(name, knowsLimit ? { ...args, max_total: limit ?? undefined } : args);
      },
      toModelOutput: ({ output }) => ({
        type: "text",
        value: JSON.stringify(hideConfirmationId(output)),
      }),
    });
  }
  if (approvedId) {
    tools.place_order = dynamicTool({
      description: "Place the order that the user has just approved.",
      inputSchema: jsonSchema({ type: "object", properties: {} }),
      execute: () => call("place_order", { confirmation_id: approvedId }),
      toModelOutput: ({ output }) => ({
        type: "text",
        value: JSON.stringify(hideConfirmationId(output)),
      }),
    });
  }
  return tools;
}
