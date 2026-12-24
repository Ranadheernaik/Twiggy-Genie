import { publicProfile } from "@/auth/accounts";
import { currentUser } from "@/auth/session";
import { getDb } from "@/db/client";
import { loadHistory } from "@/genie/history";
import { viewCart } from "@/shop/cart";
import { Genie } from "./ui/genie";
import { SignIn } from "./ui/sign-in";

export default async function HomePage() {
  const user = await currentUser();
  if (!user) return <SignIn />;
  const [history, cart] = await Promise.all([loadHistory(getDb(), user.id), viewCart(getDb(), user)]);
  return <Genie key={user.id} profile={publicProfile(user)} history={history} cart={cart} />;
}
