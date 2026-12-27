"use client";

import { useState } from "react";
import { FriendsIcon } from "./icons";

/** Starts a group order, then shows the link to send to friends. */
export function GroupLink({
  shareId,
  hasDishes,
  onShare,
}: {
  shareId: string | null;
  hasDishes: boolean;
  onShare: (on: boolean) => void;
}) {
  const [copied, setCopied] = useState(false);

  if (!shareId) {
    return (
      <>
        <button className="with-icon" onClick={() => onShare(true)} disabled={!hasDishes}>
          <FriendsIcon /> Order with friends
        </button>
        {!hasDishes && <p className="muted">Add a dish first. Then you get a link to share.</p>}
      </>
    );
  }

  const link = `${window.location.origin}/group/${shareId}`;
  async function copy() {
    await navigator.clipboard.writeText(link);
    setCopied(true);
  }

  return (
    <section className="group-link">
      <h3>Order with friends</h3>
      <p className="muted">Friends who open this link can add dishes for 2 hours. Only you can order.</p>
      <input readOnly value={link} aria-label="Group link" onFocus={(event) => event.target.select()} />
      <div className="actions">
        <button onClick={copy}>{copied ? "Copied" : "Copy link"}</button>
        <button onClick={() => onShare(false)}>Stop sharing</button>
      </div>
    </section>
  );
}
