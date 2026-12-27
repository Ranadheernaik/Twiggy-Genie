import { eq } from "drizzle-orm";
import { z } from "zod";
import { anyCase } from "@/any-case";
import type { Database } from "@/db/client";
import { users } from "@/db/schema";
import { CITIES, DIETS } from "@/domain";
import { AppError } from "@/errors";
import { normaliseAllergens } from "@/rules/allergens";
import { CITY_CENTRES, distanceKm } from "@/rules/delivery";
import { hashPassword, verifyPassword } from "./password";
import type { User } from "./tokens";

const MAX_KM_FROM_CENTRE = 50;

const preferences = {
  city: anyCase(CITIES),
  diet: anyCase(DIETS),
  allergens: z
    .array(z.string().max(40))
    .max(20)
    .nullish()
    .transform((list) => normaliseAllergens(list ?? [])),
  budget: z.number().int().positive().max(100_000).nullish().transform((value) => value ?? null),
};

export const profileSchema = z.object({
  ...preferences,
  address: z.string().trim().min(5).max(200),
  // From the browser's location, if the user shares it. Otherwise we use the city centre.
  location: z.object({ lat: z.number(), lng: z.number() }).optional(),
});

export const signUpSchema = profileSchema.extend({
  email: z.email().max(200).toLowerCase(),
  password: z.string().min(8).max(200),
});

export const logInSchema = z.object({
  email: z.string().trim().toLowerCase(),
  password: z.string().max(200),
});

/** The body of POST /api/eval/token. */
export const evalProfileSchema = z.object(preferences);

function toProfileColumns({ location, ...profile }: z.output<typeof profileSchema>) {
  const centre = CITY_CENTRES[profile.city];
  if (location && !(distanceKm(location, centre) <= MAX_KM_FROM_CENTRE)) {
    throw new AppError("INVALID_INPUT", `That location is not in ${profile.city}.`);
  }
  return { ...profile, ...(location ?? centre) };
}

export async function signUp(
  db: Database,
  { email, password, ...profile }: z.output<typeof signUpSchema>,
): Promise<User> {
  const [user] = await db
    .insert(users)
    .values({
      ...toProfileColumns(profile),
      email,
      passwordHash: await hashPassword(password),
    })
    .onConflictDoNothing({ target: users.email })
    .returning();
  if (!user) throw new AppError("EMAIL_TAKEN", "An account with this email already exists.");
  return user;
}

// Checked when the email is unknown, so that both failures take the same time.
const decoyHash = hashPassword("no account has this password");

export async function logIn(
  db: Database,
  { email, password }: z.output<typeof logInSchema>,
): Promise<User> {
  const [user] = await db.select().from(users).where(eq(users.email, email));
  const matches = await verifyPassword(password, user?.passwordHash ?? (await decoyHash));
  if (!user?.passwordHash || !matches) {
    throw new AppError("WRONG_LOGIN", "The email or password is wrong.");
  }
  return user;
}

export async function updateProfile(
  db: Database,
  user: User,
  profile: z.output<typeof profileSchema>,
): Promise<User> {
  // An exact location stays until the user sends a new one or moves to another city.
  const keepsLocation = !profile.location && profile.city === user.city;
  const [updated] = await db
    .update(users)
    .set({ ...toProfileColumns(profile), ...(keepsLocation ? { lat: user.lat, lng: user.lng } : {}) })
    .where(eq(users.id, user.id))
    .returning();
  if (!updated) throw new AppError("NOT_FOUND", "This account no longer exists.");
  return updated;
}

/** A fresh user for automated tests. It has no email or password, so nobody can log in as it. */
export async function createEvalUser(
  db: Database,
  profile: z.output<typeof evalProfileSchema>,
): Promise<User> {
  const [user] = await db
    .insert(users)
    .values(toProfileColumns({ ...profile, address: `City centre, ${profile.city}` }))
    .returning();
  return user!;
}

/** The parts of a user that may leave the server. The password hash is never one of them. */
export function publicProfile(user: User) {
  const { id, email, address, city, diet, allergens, budget } = user;
  return { id, email, address, city, diet, allergens, budget };
}
