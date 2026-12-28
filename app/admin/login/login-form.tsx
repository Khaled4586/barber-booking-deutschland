"use client";

import { FormEvent, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";

export default function AdminLoginForm() {
  const supabase = useMemo(() => getSupabaseBrowserClient(), []);
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [notice, setNotice] = useState("");
  const [loading, setLoading] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setNotice("");
    if (!supabase) {
      setNotice("Die Verbindung zum Anmeldesystem ist nicht eingerichtet.");
      return;
    }
    setLoading(true);
    const { error } = await supabase.auth.signInWithPassword({
      email: email.trim(),
      password
    });
    if (error) {
      setLoading(false);
      setNotice("Anmeldung nicht möglich. Bitte Zugangsdaten prüfen.");
      return;
    }

    const { data: isAdmin, error: roleError } = await supabase.rpc("is_platform_admin");
    if (roleError || isAdmin !== true) {
      await supabase.auth.signOut({ scope: "local" });
      setLoading(false);
      setNotice("Dieses Konto besitzt keine Administratorberechtigung.");
      return;
    }

    router.replace("/admin");
    router.refresh();
  }

  return (
    <form className="booking-form auth-form" onSubmit={submit}>
      <label>E-Mail-Adresse
        <input
          type="email"
          required
          autoComplete="username"
          maxLength={254}
          value={email}
          onChange={event => setEmail(event.target.value)}
          placeholder="admin@example.com"
        />
      </label>
      <label>Passwort
        <input
          type="password"
          required
          autoComplete="current-password"
          minLength={8}
          value={password}
          onChange={event => setPassword(event.target.value)}
          placeholder="Administrator-Passwort"
        />
      </label>
      {notice && <p className="form-notice error" role="alert">{notice}</p>}
      <button className="button button-gold submit-button" type="submit" disabled={loading}>
        {loading ? "Anmeldung läuft ..." : "Als Administrator anmelden →"}
      </button>
      <p className="form-small">Der Administratorzugang wird ausschließlich durch eine sichere, manuelle Freischaltung eingerichtet.</p>
    </form>
  );
}
