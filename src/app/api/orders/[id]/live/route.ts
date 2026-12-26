import { Readable } from "node:stream";
import { requireUser } from "@/auth/session";
import { getDb } from "@/db/client";
import { watchOrder } from "@/shop/live";
import { getOrder } from "@/shop/orders";
import { respondWith } from "../../../respond";

export const maxDuration = 60;
/** Ends before the limit above. The browser then connects again. */
const LISTEN_MS = 50_000;

/** Pushes the order's changes to the page as server-sent events. */
export function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return respondWith(async () => {
    const [user, { id }] = [await requireUser(), await params];
    await getOrder(getDb(), user, id); // an unknown order gets a normal 404
    const signal = AbortSignal.any([request.signal, AbortSignal.timeout(LISTEN_MS)]);

    async function* events() {
      for await (const order of watchOrder(getDb(), user, id, signal)) {
        yield new TextEncoder().encode(`data: ${JSON.stringify(order)}\n\n`);
      }
    }
    return new Response(Readable.toWeb(Readable.from(events())) as ReadableStream, {
      headers: { "Content-Type": "text/event-stream", "Cache-Control": "no-cache, no-transform" },
    });
  });
}
