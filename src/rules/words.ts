/** Lower-case words without a plural "s", so that "biryanis" finds "Biryani". */
const toWords = (text: string) =>
  (text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []).map((word) =>
    word.length > 3 ? word.replace(/s$/, "") : word,
  );

/**
 * True when every word of the search starts a word of the text. So "mas dos" finds "Masala Dosa",
 * also while it is still being typed. A number must match fully: "Hub 1" is not "Hub 10".
 */
export function matchesSearch(search: string, text: string): boolean {
  const words = toWords(text);
  return toWords(search).every((wanted) =>
    words.some((word) => word === wanted || (!/^\d/.test(wanted) && word.startsWith(wanted))),
  );
}
