import { createHash, randomBytes } from "node:crypto";
import { and, eq, getTableColumns, gt } from "drizzle-orm";
import type { Database } from "@/db/client";
import { accessTokens, users } from "@/db/schema";

export type User = typeof users.$inferSelect;
type TokenKind = "session" | "mcp";

const LIFETIME_DAYS = 7;
export const TOKEN_LIFETIME_SECONDS = LIFETIME_DAYS * 24 * 60 * 60;

const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");

/** Makes a random token and stores only its hash. The token itself is returned once. */
export async function issueToken(db: Database, userId: string, kind: TokenKind): Promise<string> {
  const token = randomBytes(32).toString("base64url");
  await db.insert(accessTokens).values({
    tokenHash: hashToken(token),
    userId,
    kind,
    expiresAt: new Date(Date.now() + TOKEN_LIFETIME_SECONDS * 1000),
  });
  return token;
}

/** The user that a token belongs to, or null if it is unknown, expired or of another kind. */
export async function findUserByToken(
  db: Database,
  token: string,
  kind: TokenKind,
): Promise<User | null> {
  const [user] = await db
    .select(getTableColumns(users))
    .from(accessTokens)
    .innerJoin(users, eq(users.id, accessTokens.userId))
    .where(
      and(
        eq(accessTokens.tokenHash, hashToken(token)),
        eq(accessTokens.kind, kind),
        gt(accessTokens.expiresAt, new Date()),
      ),
    );
  return user ?? null;
}

export async function revokeToken(db: Database, token: string): Promise<void> {
  await db.delete(accessTokens).where(eq(accessTokens.tokenHash, hashToken(token)));
}

/** The token in "Authorization: Bearer <token>", if there is one. */
export function readBearerToken(header: string | null): string | undefined {
  return header?.match(/^Bearer (\S+)$/i)?.[1];
}
