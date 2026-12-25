import { createMcpHandler } from "@modelcontextprotocol/server";
import { findUserByToken, readBearerToken } from "@/auth/tokens";
import type { Database } from "@/db/client";
import { createMcpServer } from "./server";

/**
 * Serves one MCP request over Streamable HTTP. The bearer token decides who the user is,
 * and the server built for this request can act only for that user.
 */
export async function handleMcpRequest(db: Database, request: Request): Promise<Response> {
  const token = readBearerToken(request.headers.get("authorization"));
  const user = token ? await findUserByToken(db, token, "mcp") : null;
  if (!user) {
    return Response.json(
      { error: "Send a valid token in the Authorization header: Bearer <token>." },
      { status: 401, headers: { "WWW-Authenticate": "Bearer" } },
    );
  }
  return createMcpHandler(() => createMcpServer(db, user)).fetch(request);
}
