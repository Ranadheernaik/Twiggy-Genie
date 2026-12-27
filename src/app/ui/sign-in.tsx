"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { api, errorText } from "./api";
import { Logo } from "./icons";
import { ProfileFields, readProfileFields } from "./profile-fields";

export function SignIn() {
  const router = useRouter();
  const [isNew, setIsNew] = useState(true);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function enter(path: string, body?: unknown) {
    setBusy(true);
    setError("");
    try {
      await api(`auth/${path}`, "POST", body);
      router.refresh(); // the server now finds the session and shows the chat
    } catch (problem) {
      setError(errorText(problem));
      setBusy(false);
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const account = { email: form.get("email"), password: form.get("password") };
    void (isNew ? enter("signup", { ...account, ...readProfileFields(form) }) : enter("login", account));
  }

  return (
    <main className="welcome">
      <section>
        <p className="brand">
          <Logo /> Twiggy Genie
        </p>
        <h1>Say what you’re craving.</h1>
        <p>
          Genie finds it nearby, keeps to your diet and allergies, and shows you the total. Nothing is
          ordered until you say yes.
        </p>
        <button className="primary" onClick={() => enter("guest")} disabled={busy}>
          Try it as a guest
        </button>
      </section>
      <form className="card" onSubmit={submit}>
        <h2>{isNew ? "Create your account" : "Welcome back"}</h2>
        <div className="field-row">
          <label>
            Email
            <input name="email" type="email" required autoComplete="email" />
          </label>
          <label>
            Password
            <input
              name="password"
              type="password"
              required
              minLength={isNew ? 8 : undefined}
              autoComplete={isNew ? "new-password" : "current-password"}
            />
          </label>
        </div>
        {isNew && <ProfileFields />}
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        <button className="primary" disabled={busy}>
          {isNew ? "Create account" : "Log in"}
        </button>
        <button type="button" className="link" onClick={() => setIsNew(!isNew)}>
          {isNew ? "I already have an account" : "I’m new here"}
        </button>
      </form>
    </main>
  );
}
