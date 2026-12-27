import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  evalProfileSchema,
  logIn,
  publicProfile,
  signUp,
  signUpSchema,
  updateProfile,
  profileSchema,
} from "@/auth/accounts";
import { findUserByToken, issueToken, revokeToken } from "@/auth/tokens";
import type { Database } from "@/db/client";
import { accessTokens, users } from "@/db/schema";
import { createTestDb, createUser } from "./test-db";

let db: Database;
let close: () => Promise<void>;

beforeAll(async () => {
  ({ db, close } = await createTestDb());
});

afterAll(() => close());

const asha = {
  email: "Asha@Example.com",
  password: "correct horse",
  address: "12 MG Road",
  city: "bengaluru",
  diet: "veg",
  allergens: ["Peanuts"],
  budget: 500,
};

describe("accounts", () => {
  it("signs up, logs in and never stores or returns the password", async () => {
    const user = await signUp(db, signUpSchema.parse(asha));
    expect(user).toMatchObject({
      email: "asha@example.com",
      city: "Bengaluru",
      allergens: ["peanut"],
    });
    expect(user.passwordHash).not.toContain(asha.password);
    expect(publicProfile(user)).not.toHaveProperty("passwordHash");

    const loggedIn = await logIn(db, { email: "asha@example.com", password: asha.password });
    expect(loggedIn.id).toBe(user.id);
  });

  it("gives the same answer for a wrong password and an unknown email", async () => {
    const wrong = { code: "WRONG_LOGIN", message: "The email or password is wrong." };
    await expect(logIn(db, { email: "asha@example.com", password: "nope" })).rejects.toMatchObject(wrong);
    await expect(logIn(db, { email: "who@example.com", password: "nope" })).rejects.toMatchObject(wrong);
  });

  it("refuses a second account with the same email", async () => {
    await expect(signUp(db, signUpSchema.parse(asha))).rejects.toMatchObject({ code: "EMAIL_TAKEN" });
  });

  it("refuses a location outside the chosen city", async () => {
    const user = await createUser(db);
    const profile = profileSchema.parse({ ...asha, location: { lat: 28.6, lng: 77.2 } });
    await expect(updateProfile(db, user, profile)).rejects.toMatchObject({ code: "INVALID_INPUT" });
  });

  it("keeps an exact location until the user moves to another city", async () => {
    const here = { lat: 12.93, lng: 77.61 };
    const user = await updateProfile(db, await createUser(db), profileSchema.parse({ ...asha, location: here }));
    expect(await updateProfile(db, user, profileSchema.parse({ ...asha, diet: "jain" }))).toMatchObject(here);
    const moved = await updateProfile(db, user, profileSchema.parse({ ...asha, city: "Pune" }));
    expect(moved.lat).toBeCloseTo(18.52);
  });
});

describe("evaluation profile", () => {
  it.each(["veg", "jain", "eggetarian", "nonveg"])("accepts the diet %s", (diet) => {
    expect(evalProfileSchema.safeParse({ diet, allergens: [], city: "Pune", budget: 500 }).success).toBe(true);
  });

  it("creates a different user each time", async () => {
    expect((await createUser(db)).id).not.toBe((await createUser(db)).id);
  });

  it("refuses an unknown diet or city", () => {
    expect(evalProfileSchema.safeParse({ diet: "keto", city: "Pune" }).success).toBe(false);
    expect(evalProfileSchema.safeParse({ diet: "veg", city: "Paris" }).success).toBe(false);
  });
});

describe("tokens", () => {
  it("finds its own user, and only for its own kind", async () => {
    const user = await createUser(db);
    const token = await issueToken(db, user.id, "mcp");
    expect((await findUserByToken(db, token, "mcp"))?.id).toBe(user.id);
    expect(await findUserByToken(db, token, "session")).toBeNull();
    expect(await findUserByToken(db, "made-up", "mcp")).toBeNull();
  });

  it("stores only a hash", async () => {
    const user = await createUser(db);
    const token = await issueToken(db, user.id, "mcp");
    const rows = await db.select().from(accessTokens).where(eq(accessTokens.userId, user.id));
    expect(JSON.stringify(rows)).not.toContain(token);
  });

  it("stops working when it is revoked or has expired", async () => {
    const user = await createUser(db);
    const revoked = await issueToken(db, user.id, "session");
    await revokeToken(db, revoked);
    expect(await findUserByToken(db, revoked, "session")).toBeNull();

    const expired = await issueToken(db, user.id, "session");
    await db
      .update(accessTokens)
      .set({ expiresAt: new Date(Date.now() - 1000) })
      .where(eq(accessTokens.userId, user.id));
    expect(await findUserByToken(db, expired, "session")).toBeNull();
  });

  it("is deleted with its user", async () => {
    const user = await createUser(db);
    await issueToken(db, user.id, "mcp");
    await db.delete(users).where(eq(users.id, user.id));
    expect(await db.select().from(accessTokens).where(eq(accessTokens.userId, user.id))).toEqual([]);
  });
});
