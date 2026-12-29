"use client";

import { FormEvent, useEffect, useMemo, useState } from "react";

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
      const { data: shop, error: shopLookupError } = await supabase
        .from("shops")
        .select("id,approval_status")
        .eq("owner_user_id", data.user.id)
        .limit(1)
        .maybeSingle();

      if (!active) return;
      if (shopLookupError) {
        setNotice("Dein Shop-Antrag konnte nicht geprüft werden. Bitte lade die Seite erneut.");
        return;
      }

      if (shop) {
        setExistingApplication(true);
        setNotice(shop.approval_status === "approved"
          ? "Dein Barbershop ist bereits freigegeben. Du kannst dich im Barber-Bereich anmelden."
          : "Dein Konto hat bereits einen Shop-Antrag. Der Antrag bleibt bis zur Prüfung unveröffentlicht.");
        return;
      }

      // Supabase may require email confirmation before issuing a session.
      // The confirmation link returns here with confirmed=1. Complete the
      // pending shop application from the metadata captured at sign-up.
      const confirmed = new URLSearchParams(window.location.search).get("confirmed") === "1";
      if (confirmed) {
        const ownerName = String(metadata.owner_name ?? metadata.full_name ?? "").trim();
        const shopName = String(metadata.shop_name ?? "").trim();
        const city = String(metadata.city ?? "").trim();
        const address = String(metadata.address ?? "").trim();
        const phone = String(metadata.phone ?? "").trim();
        const country = String(metadata.country ?? "Deutschland").trim();

        const { error: applicationError } = await supabase.rpc("submit_shop_application", {
          p_owner_name: ownerName,
          p_shop_name: shopName,
          p_city: city,
          p_address: address + ", " + country,
          p_phone: phone
        });

        if (!active) return;
        if (applicationError) {
          if (applicationError.code === "23505" || applicationError.message.includes("shop_application_exists")) {
            setExistingApplication(true);
            setNotice("Für dieses Konto besteht bereits ein Shop-Antrag. Der Shop bleibt bis zur Prüfung unveröffentlicht.");
          } else {
            setNotice("Deine E-Mail wurde bestätigt, aber der Shop-Antrag konnte noch nicht gespeichert werden. Bitte versuche es erneut.");
          }
          return;
        }

        setExistingApplication(true);
        setNotice("Deine E-Mail wurde bestätigt und dein Shop-Antrag wurde gespeichert. Der Shop wartet jetzt auf die Prüfung durch das Plattformteam.");
      }
    }
    void restore();
    return () => { active = false; };
  }, [supabase]);

  function update(field: keyof Registration, value: string) {
    setForm(current => ({ ...current, [field]: value }));
  }

  async function createShop() {
    if (!supabase) throw new Error("SUPABASE_MISSING");
    const { error } = await supabase.rpc("submit_shop_application", {
      p_owner_name: form.owner_name.trim(),
      p_shop_name: form.shop_name.trim(),
      p_city: form.city.trim(),
      p_address: form.address.trim() + ", " + form.country.trim(),
      p_phone: form.phone.trim()
    });

    if (error) {
      if (error.code === "23505" || error.message.includes("shop_application_exists")) {
        setExistingApplication(true);
        setNotice("Für dieses Konto besteht bereits ein Shop-Antrag. Der Shop bleibt bis zur Prüfung unveröffentlicht.");
        return;
      }
      if (error.code === "28000") throw new Error("SESSION");
      throw new Error("SHOP_CREATE");
    }

    setExistingApplication(true);
    setNotice("Dein Konto und der Shop-Antrag wurden gemeinsam gespeichert. Der Shop ist noch nicht öffentlich sichtbar und wartet auf die Prüfung durch das Plattformteam.");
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
        await createShop();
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
          await createShop();
        } else {
          setNotice("Fast geschafft: Bitte bestätige deine E-Mail über den zugesandten Link. Danach wirst du zur Shop-Registrierung zurückgeleitet, um den Antrag abzuschließen.");
        }
      }
    } catch (error) {
      const code = error instanceof Error ? error.message : "";
      setNotice(code === "SHOP_CREATE"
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
