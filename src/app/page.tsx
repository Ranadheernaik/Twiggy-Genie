import { publicProfile } from "@/auth/accounts";
import { currentUser } from "@/auth/session";
import { getDb } from "@/db/client";
import { loadHistory } from "@/genie/history";
import { currentWeather, describeMoment, hourInIndia } from "@/genie/moment";
import { viewSharedCart } from "@/shop/group";
import { findUsualOrder } from "@/shop/usual";
import { Genie } from "./ui/genie";
import { SignIn } from "./ui/sign-in";

export default async function HomePage() {
  const user = await currentUser();
  if (!user) return <SignIn />;
  const db = getDb();
  const [history, cart, usual, weather] = await Promise.all([
    loadHistory(db, user.id),
    viewSharedCart(db, user),
    findUsualOrder(db, user.id),
    currentWeather(user.city),
  ]);
  const moment = describeMoment({ city: user.city, hasUsual: usual !== null }, hourInIndia(), weather);
  return <Genie key={user.id} profile={publicProfile(user)} history={history} cart={cart} moment={moment} />;
}
