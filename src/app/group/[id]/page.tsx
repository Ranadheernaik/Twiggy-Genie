import type { Metadata } from "next";
import { GroupOrder } from "@/app/ui/group-order";
import { getDb } from "@/db/client";
import { AppError } from "@/errors";
import { viewGroup } from "@/shop/group";

export const metadata: Metadata = {
  title: "Join a group order on Twiggy Genie",
  robots: { index: false },
  referrer: "no-referrer", // the address of this page is the secret
};

export default async function GroupPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const group = await viewGroup(getDb(), id).catch((error: unknown) => {
    if (error instanceof AppError) return error.message;
    throw error;
  });
  return <GroupOrder id={id} group={group} />;
}
