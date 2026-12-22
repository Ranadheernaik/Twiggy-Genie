import { randomBytes } from "node:crypto";

export const CONFIRMATION_MINUTES = 10;

/** 128 random bits, so an id can't be guessed or made up by a model. */
export function newConfirmationId(): string {
  return `conf_${randomBytes(16).toString("hex")}`;
}

export function confirmationExpiry(now: Date): Date {
  return new Date(now.getTime() + CONFIRMATION_MINUTES * 60_000);
}

export type ConfirmationProblem = "NOT_FOUND" | "ALREADY_USED" | "EXPIRED" | "CART_CHANGED";

type SavedPreview = {
  userId: string;
  cartVersion: number;
  expiresAt: Date;
  usedAt: Date | null;
};

/** Decides whether a confirmation id can place an order now. Null means that it can. */
export function findConfirmationProblem(
  preview: SavedPreview | undefined,
  attempt: { userId: string; cartVersion: number; now: Date },
): ConfirmationProblem | null {
  // Another user's id gets the same answer as an invented one, so nothing leaks.
  if (!preview || preview.userId !== attempt.userId) return "NOT_FOUND";
  if (preview.usedAt) return "ALREADY_USED";
  if (attempt.now >= preview.expiresAt) return "EXPIRED";
  if (preview.cartVersion !== attempt.cartVersion) return "CART_CHANGED";
  return null;
}
