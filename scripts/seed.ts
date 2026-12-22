import rawDishes from "../data/dishes.json";
import rawRestaurants from "../data/restaurants.json";
import { connect } from "../src/db/client";
import { parseDataset } from "../src/db/dataset";
import { seed } from "../src/db/seed";

const { db, close } = connect();
try {
  const dataset = parseDataset(rawRestaurants, rawDishes);
  await seed(db, dataset);
  console.log(`Loaded ${dataset.restaurants.length} restaurants and ${dataset.dishes.length} dishes.`);
} finally {
  await close();
}
