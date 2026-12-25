import { cookies, headers } from "next/headers";
import { getDb } from "@/db/client";
import { AppError } from "@/errors";
import { findUserByToken, issueToken, readBearerToken, revokeToken, TOKEN_LIFETIME_SECONDS, type User } from "./tokens";

const COOKIE_NAME = "twiggy_session";

export async function startSession(userId: string): Promise<void> {
  const token = await issueToken(getDb(), userId, "session");
  (await cookies()).set(COOKIE_NAME, token, {
    httpOnly: true, // page scripts can't read it
    sameSite: "lax", // other sites can't send it with a POST
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: TOKEN_LIFETIME_SECONDS,
  });
}

export async function endSession(): Promise<void> {
  const jar = await cookies();
  const token = jar.get(COOKIE_NAME)?.value;
  if (token) await revokeToken(getDb(), token);
  jar.delete(COOKIE_NAME);
}

/** The web page sends a cookie. A script can send an MCP token instead, for the same account. */
export async function currentUser(): Promise<User | null> {
  const bearer = readBearerToken((await headers()).get("authorization"));
  if (bearer) return findUserByToken(getDb(), bearer, "mcp");
  const token = (await cookies()).get(COOKIE_NAME)?.value;
  return token ? findUserByToken(getDb(), token, "session") : null;
}

export async function requireUser(): Promise<User> {
  const user = await currentUser();
  if (!user) throw new AppError("NOT_SIGNED_IN", "Log in first.");
  return user;
}
