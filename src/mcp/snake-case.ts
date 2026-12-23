type SnakeCase<Text extends string> = Text extends `${infer First}${infer Rest}`
  ? `${First extends Lowercase<First> ? First : `_${Lowercase<First>}`}${SnakeCase<Rest>}`
  : Text;

export type Snake<Value> = Value extends readonly (infer Item)[]
  ? Snake<Item>[]
  : Value extends object
    ? { [Key in keyof Value & string as SnakeCase<Key>]: Snake<Value[Key]> }
    : Value;

/** Renames keys at every level: `{ etaMinutes: 30 }` becomes `{ eta_minutes: 30 }`. */
export function toSnakeCase<Value>(value: Value): Snake<Value> {
  const convert = (input: unknown): unknown => {
    if (Array.isArray(input)) return input.map(convert);
    if (input === null || typeof input !== "object") return input;
    return Object.fromEntries(
      Object.entries(input).map(([key, inner]) => [
        key.replace(/[A-Z]/g, (letter) => `_${letter.toLowerCase()}`),
        convert(inner),
      ]),
    );
  };
  return convert(value) as Snake<Value>;
}
