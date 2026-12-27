"use client";

import { useRouter } from "next/navigation";
import { useRef, useState, type FormEvent } from "react";
import { api, errorText } from "./api";
import { ProfileFields, readProfileFields, type Profile } from "./profile-fields";

export function ProfileDialog({ profile, onSaved }: { profile: Profile; onSaved: () => void }) {
  const router = useRouter();
  const dialog = useRef<HTMLDialogElement>(null);
  const [error, setError] = useState("");
  const [timesOpened, setTimesOpened] = useState(0);

  function open() {
    setTimesOpened(timesOpened + 1); // new fields, without edits that were never saved
    setError("");
    dialog.current?.showModal();
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    try {
      await api("profile", "PUT", readProfileFields(new FormData(event.currentTarget)));
      setError("");
      dialog.current?.close();
      router.refresh();
      onSaved(); // the cart may now hold a dish that this profile rules out
    } catch (problem) {
      setError(errorText(problem));
    }
  }

  async function logOut() {
    try {
      await api("auth/logout", "POST");
      router.refresh();
    } catch (problem) {
      setError(errorText(problem));
    }
  }

  return (
    <>
      <button onClick={open}>Profile</button>
      <dialog ref={dialog} aria-label="Your profile">
        <form onSubmit={save}>
          <h2>Your profile</h2>
          <ProfileFields key={timesOpened} profile={profile} />
          {error && (
            <p className="error" role="alert">
              {error}
            </p>
          )}
          <div className="actions">
            <button className="primary">Save</button>
            <button type="button" onClick={() => dialog.current?.close()}>
              Close
            </button>
            <button type="button" className="link" onClick={logOut}>
              Log out
            </button>
          </div>
        </form>
      </dialog>
    </>
  );
}
