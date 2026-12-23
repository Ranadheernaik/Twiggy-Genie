import { z } from "zod";

/** Accepts one of the given values in any letter case: "pune" becomes "Pune". */
export function anyCase<const Values extends readonly [string, ...string[]]>(values: Values) {
  return z
    .string()
    .transform(
      (input) =>
        values.find((value) => value.toLowerCase() === input.trim().toLowerCase()) ?? input,
    )
    .pipe(z.enum(values));
}
