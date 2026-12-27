"use client";

import { FormEvent, useEffect, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";

type Registration = {
  owner_name: string;
  shop_name: string;
  city: string;
  address: string;
  phone: string;
  country: string;
};

const empty: Registration = {
  owner_name: "", shop_name: "", city: "", address: "", phone: "", country: "Deutschland"
};

export default function BarberRegisterForm() {
  const supabase = useMemo(() => getSupabaseBrowserClient(), []);
  const router = useRouter();
  const search = useSearchParams();
  const [form, setForm] = useState<Registration>(empty);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [notice, setNotice] = useState("");
  const [loading, setLoading] = useState(false);
  const [authenticated, setAuthenticated] = useState(false);
  const [existingApplication, setExistingApplication] = useState(false);

  useEffect(() => {
    let active = true;
    async function restore() {
      if (!supabase) return;
      const { data } = await supabase.auth.getUser();
      if (!active || !data.user) return;
      setAuthenticated(true);
      setEmail(data.user.email ?? "");
      const metadata = data.user.user_metadata ?? {};
      setForm({
        owner_name: String(metadata.owner_name ?? metadata.full_name ?? ""),
        shop_name: String(metadata.shop_name ?? ""),
        city: String(metadata.city ?? ""),
        address: String(metadata.address ?? ""),
        phone: String(metadata.phone ?? ""),
        country: String(metadata.country ?? "Deutschland")
      });
      const { data: shop } = await supabase.from("shops").select("id,approval_status").eq("owner_user_id", data.user.id).limit(1).maybeSingle();
      if (active && shop) {
        setExistingApplication(true);
        setNotice(shop.approval_status === "approved"
          ? "Dein Barbershop ist bereits freigegeben. Du kannst dich im Barber-Bereich anmelden."
          : "Dein Konto hat bereits einen Shop-Antrag. Der Antrag bleibt bis zur Prüfung unveröffentlicht.");
      }
    }
    void restore();
    return () => { active = false; };
  }, [supabase]);

  function update(field: keyof Registration, value: string) {
    setForm(current => ({ ...current, [field]: value }));
  }

  async function createShop(userId: string) {
    if (!supabase) throw new Error("SUPABASE_MISSING");
    const { error: profileError } = await supabase.from("profiles")
      .update({ role: "shop_owner", display_name: form.owner_name.trim() })
      .eq("id", userId);
    if (profileError) throw new Error("PROFILE_UPDATE");

    const { data: shop, error: shopError } = await supabase.from("shops").insert({
      name: form.shop_name.trim(),
      address: form.address.trim() + ", " + form.country.trim(),
      city: form.city.trim(),
      phone: form.phone.trim(),
      owner_user_id: userId,
      approval_status: "pending"
    }).select("id").single();
    if (shopError || !shop) throw new Error("SHOP_CREATE");

    const { error: barberError } = await supabase.from("barbers").insert({
      name: form.owner_name.trim(),
      shop_name: form.shop_name.trim(),
      city: form.city.trim(),
      address: form.address.trim() + ", " + form.country.trim(),
      phone: form.phone.trim(),
      description: "Shop-Antrag eingereicht. Freigabe durch die Plattform ausstehend.",
      owner_user_id: userId,
      shop_id: shop.id,
      is_active: false
    });
    if (barberError) throw new Error("BARBER_PROFILE_CREATE");
    setExistingApplication(true);
    setNotice("Dein Konto und der Shop-Antrag wurden erstellt. Der Shop ist noch nicht öffentlich sichtbar und wartet auf die Prüfung durch das Plattformteam.");
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setNotice("");
    if (!supabase) {
      setNotice("Die Verbindung zur Datenbank ist noch nicht eingerichtet.");
      return;
    }
    setLoading(true);
    try {
      if (authenticated) {
        const { data, error } = await supabase.auth.getUser();
        if (error || !data.user) throw new Error("SESSION");
        await createShop(data.user.id);
      } else {
        const { data, error } = await supabase.auth.signUp({
          email: email.trim(),
          password,
          options: {
            emailRedirectTo: window.location.origin + "/barber/register?confirmed=1",
            data: {
              role: "shop_owner",
              owner_name: form.owner_name.trim(),
              full_name: form.owner_name.trim(),
              shop_name: form.shop_name.trim(),
              city: form.city.trim(),
              address: form.address.trim(),
              phone: form.phone.trim(),
              country: form.country.trim()
            }
          }
        });
        if (error) {
          setNotice(error.message.toLowerCase().includes("already")
            ? "Diese E-Mail-Adresse ist bereits registriert. Bitte melde dich über den Barber Login an und öffne danach die Shop-Registrierung erneut."
            : "Das Konto konnte nicht erstellt werden. Bitte prüfe deine Angaben und versuche es erneut.");
          return;
        }
        if (data.session && data.user) {
          setAuthenticated(true);
          await createShop(data.user.id);
        } else {
          setNotice("Fast geschafft: Bitte bestätige deine E-Mail über den zugesandten Link. Danach wirst du zur Shop-Registrierung zurückgeleitet, um den Antrag abzuschließen.");
        }
      }
    } catch (error) {
      const code = error instanceof Error ? error.message : "";
      setNotice(code === "PROFILE_UPDATE"
        ? "Das Inhaberprofil konnte nicht eingerichtet werden. Es wurde kein Shop-Antrag angelegt."
        : code === "SHOP_CREATE"
          ? "Der Shop-Antrag konnte nicht gespeichert werden. Bitte melde dich an und versuche es erneut."
          : code === "BARBER_PROFILE_CREATE"
            ? "Der Shop-Antrag wurde gespeichert, aber das Barber-Profil konnte nicht angelegt werden. Bitte kontaktiere den Support, bevor du erneut registrierst."
            : "Die Anmeldung ist abgelaufen. Bitte melde dich erneut an und versuche es noch einmal.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <form className="booking-form auth-form" onSubmit={submit}>
      {notice && <p className="form-notice" role="status">{notice}</p>}
      {existingApplication ? (
        <a className="button button-gold submit-button" href="/barber/login">Zum Barber Login →</a>
      ) : (
        <>
          <label>Name des Inhabers
            <input required minLength={2} maxLength={100} autoComplete="name" value={form.owner_name} onChange={e => update("owner_name", e.target.value)} />
          </label>
          <label>Name des Barbershops
            <input required minLength={2} maxLength={120} value={form.shop_name} onChange={e => update("shop_name", e.target.value)} />
          </label>
          <div className="form-row">
            <label>Land
              <select required value={form.country} onChange={e => update("country", e.target.value)}>
                <option>Deutschland</option><option>Algerien</option><option>Frankreich</option><option>Österreich</option><option>Schweiz</option><option>Anderes Land</option>
              </select>
            </label>
            <label>Stadt
              <input required maxLength={100} value={form.city} onChange={e => update("city", e.target.value)} />
            </label>
          </div>
          <label>Adresse / Stadtteil
            <input required maxLength={200} value={form.address} onChange={e => update("address", e.target.value)} />
          </label>
          <label>Telefonnummer
            <input required type="tel" minLength={6} maxLength={30} autoComplete="tel" value={form.phone} onChange={e => update("phone", e.target.value)} />
          </label>
          {!authenticated && <>
            <label>E-Mail-Adresse
              <input required type="email" maxLength={254} autoComplete="email" value={email} onChange={e => setEmail(e.target.value)} />
            </label>
            <label>Passwort (mindestens 8 Zeichen)
              <input required type="password" minLength={8} autoComplete="new-password" value={password} onChange={e => setPassword(e.target.value)} />
            </label>
          </>}
          <p className="form-small">Deine Angaben werden zur Kontoerstellung und Prüfung des Shop-Antrags verwendet. Der Shop wird nicht automatisch veröffentlicht. Preise und Services werden nach Freigabe eingerichtet.</p>
          <button className="button button-gold submit-button" type="submit" disabled={loading}>
            {loading ? "Wird verarbeitet ..." : authenticated ? "Shop-Antrag einreichen →" : "Konto erstellen & Shop anmelden →"}
          </button>
        </>
      )}
      <p className="form-small">Du hast bereits ein Konto? <a className="text-link" href="/barber/login">Zum Barber Login.</a></p>
    </form>
  );
}
