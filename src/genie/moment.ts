import type { City } from "@/domain";
import { CITY_CENTRES } from "@/rules/delivery";

export type Weather = { temperature: number; isRaining: boolean };

const WEATHER_URL = "https://api.open-meteo.com/v1/forecast";
const HALF_AN_HOUR = 30 * 60;

/** The weather now, or null. It only shapes suggestions, so a slow or broken service is ignored. */
export async function currentWeather(city: City): Promise<Weather | null> {
  const { lat, lng } = CITY_CENTRES[city];
  try {
    const response = await fetch(
      `${WEATHER_URL}?latitude=${lat}&longitude=${lng}&current=temperature_2m,precipitation`,
      { next: { revalidate: HALF_AN_HOUR }, signal: AbortSignal.timeout(1500) },
    );
    const { current } = await response.json();
    return { temperature: Math.round(current.temperature_2m), isRaining: current.precipitation > 0 };
  } catch {
    return null;
  }
}

export const describeWeather = ({ temperature, isRaining }: Weather) =>
  `${temperature}°C${isRaining ? " and raining" : ""}`;

/** The hour in India, 0 to 23. The server's own clock is in another time zone. */
export const hourInIndia = (now = new Date()) =>
  Number(now.toLocaleString("en-US", { timeZone: "Asia/Kolkata", hour: "numeric", hourCycle: "h23" }));

function mealIdea(hour: number) {
  if (hour < 5) return { label: "Late night", text: "Something quick for a late-night craving" };
  if (hour < 11) return { label: "Breakfast", text: "A South Indian breakfast for one" };
  if (hour < 16) return { label: "Lunch", text: "A light lunch for one" };
  if (hour < 19) return { label: "Evening snack", text: "An evening snack under ₹200" };
  if (hour < 23) return { label: "Dinner", text: "Dinner for two under ₹700" };
  return { label: "Late night", text: "Something quick for a late-night craving" };
}

function weatherIdea(weather: Weather | null) {
  if (weather?.isRaining) return { label: "It’s raining", text: "Something hot and spicy for this rain" };
  if (weather && weather.temperature >= 30) return { label: "Hot day", text: "Something light and mild for this heat" };
  if (weather && weather.temperature <= 20) return { label: "Cool out", text: "Something hot to warm me up" };
  return { label: "Quick", text: "Something spicy under ₹300, in 30 minutes" };
}

/** What the empty chat shows: a greeting and ideas that fit the time of day and the weather. */
export function describeMoment(
  { city, hasUsual }: { city: City; hasUsual: boolean },
  hour: number,
  weather: Weather | null,
) {
  const partOfDay = hour < 5 || hour >= 17 ? "evening" : hour < 12 ? "morning" : "afternoon";
  return {
    greeting: `Good ${partOfDay}`,
    place: weather ? `${city}, ${describeWeather(weather)}` : city,
    hasWeather: weather !== null, // the service asks to be named wherever its data is shown
    ideas: [
      mealIdea(hour),
      weatherIdea(weather),
      { label: "Hinglish", text: "Kuch meetha khana hai" },
      hasUsual
        ? { label: "Your usual", text: "The usual, please" }
        : { label: "Allergy safe", text: "A snack with no peanuts or dairy" },
    ],
  };
}

export type Moment = ReturnType<typeof describeMoment>;
