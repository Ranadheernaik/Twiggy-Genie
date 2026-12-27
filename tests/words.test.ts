import { describe, expect, it } from "vitest";
import { matchesSearch } from "@/rules/words";

describe("matchesSearch", () => {
  it.each([
    ["dos", "Masala Dosa"],
    ["MAS dos", "Mysore Masala Dosa (Large)"],
    ["biryanis", "Veg Dum Biryani"],
    ["gulab-jamun", "Gulab Jamun"],
    ["chaat hub 1", "Chaat Hub 1"],
    ["", "Anything"],
  ])("finds %j in %j", (search, text) => expect(matchesSearch(search, text)).toBe(true));

  it.each([
    ["pizza", "Masala Dosa"],
    ["osa", "Masala Dosa"],
    ["dosa paneer", "Masala Dosa"],
    ["chaat hub 1", "Chaat Hub 10"],
  ])("does not find %j in %j", (search, text) => expect(matchesSearch(search, text)).toBe(false));
});
