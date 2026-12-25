"use client";

import { FormEvent, useEffect, useMemo, useState } from "react";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";

type Barber = { id: string; name: string; shop_name: string; city: string };
type Service = { id: string; barber_id: string | null; name: string; price: number; duration_minutes: number };

const today = () => {
  const d = new Date();
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
};

export default function BookingForm() {
  const supabase = useMemo(() => getSupabaseBrowserClient(), []);
  const [barbers, setBarbers] = useState<Barber[]>([]);
  const [services, setServices] = useState<Service[]>([]);
  const [barberId, setBarberId] = useState("");
  const [serviceId, setServiceId] = useState("");
  const [date, setDate] = useState(today());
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

  const availableServices = services.filter(s => !s.barber_id || s.barber_id === barberId);
  const selectedService = availableServices.find(s => s.id === serviceId);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setNotice("");
    if (!supabase || !barberId || !serviceId || date < today()) {
      setNotice("Bitte prüfe Barber, Service und Wunschdatum.");
      return;
    }
    setLoading(true);
    const { error } = await supabase.from("bookings").insert({
      barber_id: barberId,
      service_id: serviceId,
      customer_name: name.trim(),
      customer_phone: phone.trim(),
      booking_date: date,
      booking_time: time,
      status: "pending"
    });
    setLoading(false);
    if (error) {
      setNotice("Die Anfrage konnte nicht gespeichert werden. Bitte versuche es später erneut.");
      return;
    }
    setNotice("Deine Terminanfrage wurde gesendet. Sie ist noch nicht bestätigt; warte bitte auf die Rückmeldung des Shops.");
    setName("");
    setPhone("");
    setServiceId("");
  }

  return (
    <form className="booking-form" onSubmit={submit}>
      {loadError && <p className="form-notice error" role="alert">{loadError}</p>}
      <label>Barber / Barbershop
        <select required value={barberId} onChange={e => { setBarberId(e.target.value); setServiceId(""); }}>
          <option value="">Barber auswählen</option>
          {barbers.map(b => <option key={b.id} value={b.id}>{b.name} · {b.shop_name} · {b.city}</option>)}
        </select>
      </label>
      <label>Service
        <select required value={serviceId} onChange={e => setServiceId(e.target.value)} disabled={!barberId}>
          <option value="">Service auswählen</option>
          {availableServices.map(s => <option key={s.id} value={s.id}>{s.name} · {Number(s.price).toFixed(2)} € · {s.duration_minutes} Min.</option>)}
        </select>
      </label>
      {selectedService && <p className="selected-service">{selectedService.name} · {Number(selectedService.price).toFixed(2)} € · {selectedService.duration_minutes} Minuten</p>}
      <div className="form-row">
        <label>Wunschdatum<input type="date" required min={today()} value={date} onChange={e => setDate(e.target.value)} /></label>
        <label>Wunschzeit<input type="time" required value={time} onChange={e => setTime(e.target.value)} /></label>
      </div>
      <label>Dein Name<input required minLength={2} maxLength={100} autoComplete="name" value={name} onChange={e => setName(e.target.value)} placeholder="Vor- und Nachname" /></label>
      <label>Telefonnummer<input required minLength={6} maxLength={30} autoComplete="tel" type="tel" value={phone} onChange={e => setPhone(e.target.value)} placeholder="+49 ..." /></label>
      <p className="form-small">Mit dem Absenden stellst du eine Terminanfrage. Der Termin gilt erst nach Bestätigung durch den Barbershop als gebucht.</p>
      {notice && <p className="form-notice" role="status">{notice}</p>}
      <button className="button button-gold submit-button" type="submit" disabled={loading || Boolean(loadError) || barbers.length === 0 || services.length === 0}>
        {loading ? "Wird gesendet ..." : "Terminanfrage senden →"}
      </button>
    </form>
  );
}