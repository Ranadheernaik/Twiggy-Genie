import { afterEach, describe, expect, it, vi } from "vitest";
import { currentWeather, describeMoment, hourInIndia } from "@/genie/moment";

const bengaluru = { city: "Bengaluru", hasUsual: false } as const;
const ideasAt = (hour: number, weather: Parameters<typeof describeMoment>[2] = null) =>
  describeMoment(bengaluru, hour, weather).ideas.map(({ label }) => label);

describe("ideas for the moment", () => {
  it("fit the meal of the hour in India", () => {
    expect(hourInIndia(new Date("2026-12-27T18:30:00Z"))).toBe(0); // midnight, never 24
    expect([1, 8, 13, 17, 20, 23].map((hour) => ideasAt(hour)[0])).toEqual([
      "Late night",
      "Breakfast",
      "Lunch",
      "Evening snack",
      "Dinner",
      "Late night",
    ]);
  });

  it("fit the weather, and do without it", () => {
    expect(ideasAt(13, { temperature: 24, isRaining: true })[1]).toBe("It’s raining");
    expect(ideasAt(13, { temperature: 34, isRaining: false })[1]).toBe("Hot day");
    expect(ideasAt(13, { temperature: 14, isRaining: false })[1]).toBe("Cool out");
    expect(ideasAt(13)[1]).toBe("Quick");
    expect(describeMoment(bengaluru, 13, null).place).toBe("Bengaluru");
  });

  it("offer the usual only to someone who has one", () => {
    const { ideas } = describeMoment({ ...bengaluru, hasUsual: true }, 13, null);
    expect(ideas.at(-1)?.text).toBe("The usual, please");
    expect(ideasAt(13)).not.toContain("Your usual");
  });
});

describe("the weather service", () => {
  afterEach(() => vi.unstubAllGlobals());
  const answerWith = (answer: () => Promise<Response>) => vi.stubGlobal("fetch", vi.fn(answer));

  it("is read as whole degrees", async () => {
    answerWith(async () => Response.json({ current: { temperature_2m: 23.6, precipitation: 0.2 } }));
    expect(await currentWeather("Pune")).toEqual({ temperature: 24, isRaining: true });
  });

  it("never breaks Genie", async () => {
    answerWith(async () => new Response("busy", { status: 503 }));
    expect(await currentWeather("Pune")).toBeNull();
    answerWith(async () => Response.json({ error: true }));
    expect(await currentWeather("Pune")).toBeNull();
    answerWith(async () => Promise.reject(new Error("offline")));
    expect(await currentWeather("Pune")).toBeNull();
  });
});
