import type { City } from "@/domain";

export type Point = { lat: number; lng: number };

/** Used when a profile has a city but no exact address, as evaluation users do. */
export const CITY_CENTRES: Record<City, Point> = {
  Bengaluru: { lat: 12.9716, lng: 77.5946 },
  Mumbai: { lat: 19.076, lng: 72.8777 },
  Delhi: { lat: 28.6139, lng: 77.209 },
  Hyderabad: { lat: 17.385, lng: 78.4867 },
  Chennai: { lat: 13.0827, lng: 80.2707 },
  Pune: { lat: 18.5204, lng: 73.8567 },
};

const EARTH_RADIUS_KM = 6371;
const RIDER_SPEED_KMH = 20;

const radians = (degrees: number) => (degrees * Math.PI) / 180;

/** Straight-line distance over the earth's surface (the haversine formula). */
export function distanceKm(from: Point, to: Point): number {
  const halfLat = Math.sin(radians(to.lat - from.lat) / 2);
  const halfLng = Math.sin(radians(to.lng - from.lng) / 2);
  const a =
    halfLat ** 2 + Math.cos(radians(from.lat)) * Math.cos(radians(to.lat)) * halfLng ** 2;
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.sqrt(a));
}

/** Preparation plus travel, rounded up so that we never promise too early. */
export function etaMinutes(prepMinutes: number, restaurant: Point, address: Point): number {
  const travelMinutes = (distanceKm(restaurant, address) / RIDER_SPEED_KMH) * 60;
  return Math.ceil(prepMinutes + travelMinutes);
}
