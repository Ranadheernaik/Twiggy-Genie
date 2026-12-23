import { getDb } from "@/db/client";
import { handleMcpRequest } from "@/mcp/handler";

const handler = (request: Request) => handleMcpRequest(getDb(), request);

export { handler as DELETE, handler as GET, handler as POST };
