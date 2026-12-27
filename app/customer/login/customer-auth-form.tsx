"use client";

import { FormEvent, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";

export default function CustomerAuthForm() {
  const supabase = useMemo(() => getSupabaseBrowserClient(), []);
  const router = useRouter();
  const [mode, setMode] = useState<"login" | "signup">("signup");
  const [name, setName] = useState("");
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
    try {
      if (mode === "signup") {
        const { data, error } = await supabase.auth.signUp({
          email: email.trim(),
          password,
          options: {
            data: { display_name: name.trim() },
            emailRedirectTo: `${window.location.origin}/customer/login`
          }
        });
        if (error) {
          setNotice("Die Registrierung war nicht möglich. Bitte prüfe deine Angaben oder versuche eine andere E-Mail-Adresse.");
          return;
        }
        if (data.session) {
          router.replace("/book");
          router.refresh();
          return;
        }
        setMode("login");
        setNotice("Fast geschafft: Bitte bestätige deine E-Mail über den zugesandten Link. Danach kannst du dich hier anmelden.");
        return;
      }

      const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
      if (error) {
        setNotice("Anmeldung nicht möglich. Bitte prüfe E-Mail-Adresse, Passwort und die E-Mail-Bestätigung.");
        return;
      }
      router.replace("/book");
      router.refresh();
    } finally {
      setLoading(false);
    }
  }

  return (
    <form className="booking-form auth-form" onSubmit={submit}>
      {mode === "signup" && <label>Dein Name
        <input required minLength={2} maxLength={100} autoComplete="name" value={name} onChange={event => setName(event.target.value)} placeholder="Vor- und Nachname" />
      </label>}
      <label>E-Mail-Adresse
        <input type="email" required autoComplete="email" maxLength={254} value={email} onChange={event => setEmail(event.target.value)} placeholder="name@example.com" />
      </label>
      <label>Passwort
        <input type="password" required minLength={8} maxLength={128} autoComplete={mode === "signup" ? "new-password" : "current-password"} value={password} onChange={event => setPassword(event.target.value)} placeholder="Mindestens 8 Zeichen" />
      </label>
      {notice && <p className="form-notice" role="status">{notice}</p>}
      <button className="button button-gold submit-button" type="submit" disabled={loading}>
        {loading ? "Einen Moment ..." : mode === "signup" ? "Kundenkonto erstellen →" : "Sicher anmelden →"}
      </button>
      <p className="form-small">
        {mode === "signup" ? "Du hast bereits ein Konto?" : "Du bist neu bei Barber Booking?"}{" "}
        <button type="button" className="text-link auth-mode-toggle" onClick={() => { setMode(mode === "signup" ? "login" : "signup"); setNotice(""); }}>
          {mode === "signup" ? "Jetzt anmelden" : "Konto erstellen"}
        </button>
      </p>
      <p className="form-small">Deine Zugangsdaten werden sicher über Supabase Auth verarbeitet. Teile dein Passwort niemals mit anderen.</p>
    </form>
  );
}
