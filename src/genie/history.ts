import type { UIMessage } from "ai";
import { asc, eq } from "drizzle-orm";
import type { Database } from "@/db/client";
import { chatMessages } from "@/db/schema";

/** The user's whole conversation. It is read from our database, never taken from the browser. */
export async function loadHistory(db: Database, userId: string): Promise<UIMessage[]> {
  const rows = await db
    .select()
    .from(chatMessages)
    .where(eq(chatMessages.userId, userId))
    .orderBy(asc(chatMessages.createdAt));
  return rows.map(({ id, role, content }) => ({ id, role, parts: content as UIMessage["parts"] }));
}

export async function saveMessage(
  db: Database,
  userId: string,
  message: { role: "user" | "assistant"; parts: UIMessage["parts"] },
): Promise<UIMessage> {
  const [row] = await db
    .insert(chatMessages)
    // The app's clock keeps the order exact. now() would repeat inside a transaction.
    .values({ userId, role: message.role, content: message.parts, createdAt: new Date() })
    .returning();
  return { id: row!.id, ...message };
}

export async function deleteMessage(db: Database, id: string): Promise<void> {
  await db.delete(chatMessages).where(eq(chatMessages.id, id));
}

export async function clearHistory(db: Database, userId: string): Promise<void> {
  await db.delete(chatMessages).where(eq(chatMessages.userId, userId));
}
