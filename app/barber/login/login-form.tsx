"use client";

import { FormEvent, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";

export default function BarberLoginForm() {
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
      setNotice("Die Verbindung zum Anmeldesystem ist noch nicht eingerichtet.");
      return;
    }
    setLoading(true);
    const { error } = await supabase.auth.signInWithPassword({
      email: email.trim(),
      password
    });
    setLoading(false);
    if (error) {
      setNotice("Anmeldung nicht möglich. Bitte prüfe E-Mail-Adresse und Passwort.");
      return;
    }
    router.replace("/barber/dashboard");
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
          placeholder="name@barbershop.de"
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
          placeholder="Dein Passwort"
        />
      </label>
      {notice && <p className="form-notice error" role="alert">{notice}</p>}
      <button className="button button-gold submit-button" type="submit" disabled={loading}>
        {loading ? "Anmeldung läuft ..." : "Sicher anmelden →"}
      </button>
      <p className="form-small">
        Der Zugang wird vom Plattformteam freigeschaltet und einem Barbershop zugeordnet.
        Noch kein Zugang? <a className="text-link" href="mailto:kontakt@barber-booking.de">Kontaktiere uns.</a>
      </p>
    </form>
  );
}
