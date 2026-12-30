"use client";

import Link from "next/link";
import { FormEvent, useEffect, useMemo, useState } from "react";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";

type Barber = { id: string; name: string; shop_name: string; city: string };
type Service = { id: string; barber_id: string | null; name: string; price: number; duration_minutes: number };

const berlinDateTime = () => {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Europe/Berlin", year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", hourCycle: "h23"
  }).formatToParts(new Date());
  const part = (type: string) => parts.find(item => item.type === type)?.value ?? "";
  return `${part("year")}-${part("month")}-${part("day")}T${part("hour")}:${part("minute")}`;
};

const berlinToday = () => berlinDateTime().slice(0, 10);

// Resolve a Berlin wall-clock time without silently shifting DST gaps or
// choosing one of the two repeated times during the autumn clock change.
function berlinDateToIso(date: string, time: string): string {
  const [year, month, day] = date.split("-").map(Number);
  const [hour, minute] = time.split(":").map(Number);
  const desired = Date.UTC(year, month - 1, day, hour, minute);
  const formatter = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Europe/Berlin", year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", hourCycle: "h23"
  });
  const candidates = new Set<number>();

  // Berlin's UTC offset is either +01:00 or +02:00. Sample both sides of
  // the target date, derive each observed offset, then verify the round trip.
  for (let hours = -36; hours <= 36; hours += 6) {
    const sample = desired + hours * 60 * 60 * 1000;
    const parts = formatter.formatToParts(new Date(sample));
    const value = (type: string) => Number(parts.find(part => part.type === type)?.value ?? 0);
    const represented = Date.UTC(
      value("year"), value("month") - 1, value("day"), value("hour"), value("minute")
    );
    const offset = represented - sample;
    const candidate = desired - offset;
    const check = formatter.formatToParts(new Date(candidate));
    const actual = (type: string) => check.find(part => part.type === type)?.value ?? "";
    if (
      actual("year") === String(year).padStart(4, "0") &&
      actual("month") === String(month).padStart(2, "0") &&
      actual("day") === String(day).padStart(2, "0") &&
      actual("hour") === String(hour).padStart(2, "0") &&
      actual("minute") === String(minute).padStart(2, "0")
    ) candidates.add(candidate);
  }

  if (candidates.size === 0) {
    throw new Error("BERLIN_DST_GAP");
  }
  if (candidates.size > 1) {
    throw new Error("BERLIN_DST_AMBIGUOUS");
  }
  return new Date([...candidates][0]).toISOString();
}

export default function BookingForm() {
  const supabase = useMemo(() => getSupabaseBrowserClient(), []);
  const [barbers, setBarbers] = useState<Barber[]>([]);
  const [services, setServices] = useState<Service[]>([]);
  const [barberId, setBarberId] = useState("");
  const [serviceId, setServiceId] = useState("");
  const [date, setDate] = useState(berlinToday());
  const [time, setTime] = useState("10:00");
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [notice, setNotice] = useState("");
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState("");

  useEffect(() => {
    let active = true;
    async function load() {
      if (!supabase) {
        setLoadError("Die Supabase-Verbindung ist noch nicht eingerichtet.");
        return;
      }
      const [barberResult, serviceResult] = await Promise.all([
        supabase.from("barbers").select("id,name,shop_name,city").eq("is_active", true).order("name"),
        supabase.from("services").select("id,barber_id,name,price,duration_minutes").order("name")
      ]);
      if (!active) return;
      if (barberResult.error || serviceResult.error) {
        setLoadError("Barbers oder Services konnten nicht geladen werden. Bitte prüfe Verbindung und Tabellenrechte.");
        return;
      }
      setBarbers(barberResult.data ?? []);
      setServices(serviceResult.data ?? []);
    }
    void load();
    return () => { active = false; };
  }, [supabase]);

  const availableServices = services.filter(service => !service.barber_id || service.barber_id === barberId);
  const selectedService = availableServices.find(service => service.id === serviceId);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setNotice("");
    if (!supabase || !barberId || !serviceId || `${date}T${time}` <= berlinDateTime()) {
      setNotice("Bitte prüfe Barber, Service und wähle eine zukünftige Uhrzeit.");
      return;
    }

    let appointmentTime: string;
    try {
      appointmentTime = berlinDateToIso(date, time);
    } catch (error) {
      const code = error instanceof Error ? error.message : "";
      setNotice(code === "BERLIN_DST_GAP"
        ? "Diese Uhrzeit existiert wegen der Zeitumstellung in Deutschland nicht. Bitte wähle eine andere Uhrzeit."
        : "Diese Uhrzeit kommt wegen der Zeitumstellung zweimal vor. Bitte wähle eine andere Uhrzeit.");
      return;
    }

    setLoading(true);
    try {
      const { data: authData, error: authError } = await supabase.auth.getUser();
      if (authError || !authData.user) {
        setNotice("Für eine sichere Terminanfrage musst du dich zuerst anmelden oder ein Kundenkonto erstellen.");
        return;
      }

      const userId = authData.user.id;
      const { data: existingCustomer, error: customerLookupError } = await supabase
        .from("customers").select("id").eq("user_id", userId).limit(1).maybeSingle();

      if (customerLookupError) {
        setNotice("Dein Kundenprofil konnte nicht geladen werden. Bitte melde dich erneut an.");
        return;
      }

      let customerId = existingCustomer?.id;
      if (!customerId) {
        const { data: newCustomer, error: customerInsertError } = await supabase
          .from("customers")
          .insert({ user_id: userId, name: name.trim(), phone: phone.trim(), email: authData.user.email ?? null })
          .select("id").single();
        if (customerInsertError || !newCustomer) {
          setNotice("Dein Kundenprofil konnte nicht angelegt werden. Bitte versuche es erneut.");
          return;
        }
        customerId = newCustomer.id;
      } else {
        const { error: customerUpdateError } = await supabase
          .from("customers").update({ name: name.trim(), phone: phone.trim() }).eq("id", customerId);
        if (customerUpdateError) {
          setNotice("Deine Kontaktdaten konnten nicht aktualisiert werden. Bitte versuche es erneut.");
          return;
        }
      }

      const { error } = await supabase.from("appointments").insert({
        customer_id: customerId,
        barber_id: barberId,
        service_id: serviceId,
        appointment_time: appointmentTime,
        status: "pending"
      });

      if (error) {
        if (error.code === "23P01" || error.message.toLowerCase().includes("overlap")) {
          setNotice("Diese Uhrzeit überschneidet sich mit einem anderen Termin. Bitte wähle eine andere Uhrzeit.");
        } else if (error.code === "23514") {
          setNotice("Der Barber oder Service ist nicht verfügbar. Bitte lade die Seite neu und wähle erneut.");
        } else {
          setNotice("Die Anfrage konnte nicht gespeichert werden. Bitte prüfe deine Anmeldung und versuche es erneut.");
        }
        return;
      }

      setNotice("Deine Terminanfrage wurde gesendet. Sie ist noch nicht bestätigt; warte bitte auf die Rückmeldung des Shops.");
      setName("");
      setPhone("");
      setServiceId("");
    } finally {
      setLoading(false);
    }
  }

  return (
    <form className="booking-form" onSubmit={submit}>
      {loadError && <p className="form-notice error" role="alert">{loadError}</p>}
      {!loadError && barbers.length === 0 && <p className="form-notice error" role="status">Aktuell sind noch keine freigegebenen Barbershops verfügbar. Sobald ein Shop registriert und freigegeben wurde, kannst du hier einen Barber auswählen.</p>}
      <label>Barber / Barbershop
        <select required value={barberId} onChange={event => { setBarberId(event.target.value); setServiceId(""); }}>
          <option value="">{barbers.length === 0 ? "Noch keine Barbershops verfügbar" : "Barber auswählen"}</option>
          {barbers.map(barber => <option key={barber.id} value={barber.id}>{barber.name} · {barber.shop_name} · {barber.city}</option>)}
        </select>
      </label>
      <label>Service
        <select required value={serviceId} onChange={event => setServiceId(event.target.value)} disabled={!barberId || availableServices.length === 0}>
          <option value="">{!barberId ? "Bitte zuerst Barber auswählen" : availableServices.length === 0 ? "Für diesen Barber noch keine Services" : "Service auswählen"}</option>
          {availableServices.map(service => <option key={service.id} value={service.id}>{service.name} · {Number(service.price).toFixed(2)} € · {service.duration_minutes} Min.</option>)}
        </select>
      </label>
      {selectedService && <p className="selected-service">{selectedService.name} · {Number(selectedService.price).toFixed(2)} € · {selectedService.duration_minutes} Minuten</p>}
      <div className="form-row">
        <label>Wunschdatum<input type="date" required min={berlinToday()} value={date} onChange={event => setDate(event.target.value)} /></label>
        <label>Wunschzeit<input type="time" required value={time} onChange={event => setTime(event.target.value)} /></label>
      </div>
      <label>Dein Name<input required minLength={2} maxLength={100} autoComplete="name" value={name} onChange={event => setName(event.target.value)} placeholder="Vor- und Nachname" /></label>
      <label>Telefonnummer<input required minLength={6} maxLength={30} autoComplete="tel" type="tel" value={phone} onChange={event => setPhone(event.target.value)} placeholder="+49 ..." /></label>
      <p className="form-small">Mit dem Absenden stellst du eine Terminanfrage. Der Termin gilt erst nach Bestätigung durch den Barbershop als gebucht.</p>
      <p className="form-small">Du hast noch kein Kundenkonto? <Link className="text-link" href="/customer/login">Hier anmelden oder registrieren.</Link></p>
      {notice && <p className="form-notice" role="status">{notice}</p>}
      <button className="button button-gold submit-button" type="submit" disabled={loading || Boolean(loadError) || barbers.length === 0 || services.length === 0}>
        {loading ? "Wird gesendet ..." : "Terminanfrage senden →"}
      </button>
    </form>
  );
}
