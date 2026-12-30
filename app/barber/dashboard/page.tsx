"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";

type Barber = { id: string; name: string; shop_name: string; city: string };
type Appointment = {
  id: string;
  appointment_time: string;
  status: "pending" | "confirmed" | "cancelled" | "completed";
  customers: { name: string; phone: string | null } | null;
  services: { name: string; duration_minutes: number; price: number } | null;
};

const dateFormatter = new Intl.DateTimeFormat("de-DE", {
  timeZone: "Europe/Berlin",
  day: "2-digit",
  month: "2-digit",
  year: "numeric"
});

export default function BarberDashboardPage() {
  const supabase = useMemo(() => getSupabaseBrowserClient(), []);
  const router = useRouter();
  const [barber, setBarber] = useState<Barber | null>(null);
  const [bookings, setAppointments] = useState<Appointment[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState("");
  const [notice, setNotice] = useState("");

  const loadAppointments = useCallback(async (barberId: string) => {
    if (!supabase) return;
    const { data, error } = await supabase
       .from("appointments")
      .select("id,appointment_time,status,customers(name,phone),services(name,duration_minutes,price)")
      .eq("barber_id", barberId)
      .order("appointment_time", { ascending: true });

    if (error) {
      setNotice("Die Terminanfragen konnten nicht geladen werden. Bitte versuche es erneut.");
      return;
    }
    setAppointments((data ?? []) as unknown as Appointment[]);
    setNotice("");
  }, [supabase]);

  useEffect(() => {
    let active = true;
    async function initialise() {
      if (!supabase) {
        if (active) {
          setNotice("Die Verbindung zum Anmeldesystem ist nicht eingerichtet.");
          setLoading(false);
        }
        return;
      }
      const { data: authData, error: authError } = await supabase.auth.getUser();
      if (!active) return;
      if (authError || !authData.user) {
        router.replace("/barber/login");
        return;
      }
      const { data: barberData, error: barberError } = await supabase
        .from("barbers")
        .select("id,name,shop_name,city")
        .eq("owner_user_id", authData.user.id)
        .maybeSingle();
      if (!active) return;
      if (barberError || !barberData) {
        setNotice("Dein Konto ist noch keinem Barbershop zugeordnet. Du kannst hier einen neuen Shop-Antrag einreichen.");
        setLoading(false);
        return;
      }
      setBarber(barberData as Barber);
      await loadAppointments(barberData.id);
      if (active) setLoading(false);
    }
    void initialise();
    return () => { active = false; };
  }, [supabase, router, loadAppointments]);

  async function updateStatus(booking: Appointment, status: Appointment["status"]) {
    if (!supabase || !barber || busyId) return;
    setBusyId(booking.id);
    setNotice("");
    const { error } = await supabase
       .from("appointments")
      .update({ status })
      .eq("id", booking.id)
      .eq("barber_id", barber.id);
    setBusyId("");
    if (error) {
      setNotice("Der Status konnte nicht geändert werden. Bitte aktualisiere die Seite und versuche es erneut.");
      return;
    }
    await loadAppointments(barber.id);
  }

  async function signOut() {
    if (!supabase) return;
    await supabase.auth.signOut({ scope: "local" });
    router.replace("/barber/login");
    router.refresh();
  }

  const pendingCount = bookings.filter(item => item.status === "pending").length;
  const confirmedCount = bookings.filter(item => item.status === "confirmed").length;

  return (
    <main className="dashboard-page">
      <header className="dashboard-header">
        <a className="brand" href="/"><span className="brand-mark">B</span><span>BARBER <strong>BOOKING</strong></span></a>
        <button className="button button-outline dashboard-signout" onClick={signOut}>Abmelden</button>
      </header>

      <section className="dashboard-content">
        <a className="back-link" href="/">← Zur Startseite</a>
        <div className="dashboard-title">
          <p className="eyebrow">BARBER CONTROL CENTER</p>
          <h1>{barber ? <>{barber.shop_name} <em>Dashboard</em></> : <>Dein <em>Dashboard.</em></>}</h1>
          {barber && <p>{barber.name} · {barber.city}</p>}
        </div>

        {loading ? (
          <p className="dashboard-empty">Dashboard wird geladen ...</p>
        ) : barber ? (
          <>
            <div className="dashboard-stats">
              <article><span>Offene Anfragen</span><strong>{pendingCount}</strong></article>
              <article><span>Bestätigte Termine</span><strong>{confirmedCount}</strong></article>
              <article><span>Alle Anfragen</span><strong>{bookings.length}</strong></article>
            </div>
            {notice && <p className="form-notice error" role="alert">{notice}</p>}
            <div className="dashboard-list-heading">
              <div><p className="eyebrow">TERMINÜBERSICHT</p><h2>Terminanfragen</h2></div>
              <button className="button button-outline" onClick={() => loadAppointments(barber.id)}>Aktualisieren ↻</button>
            </div>
            {bookings.length === 0 ? (
              <p className="dashboard-empty">Noch keine Terminanfragen vorhanden.</p>
            ) : (
              <div className="booking-list">
                {bookings.map(booking => (
                  <article className="booking-card" key={booking.id}>
                    <div className="booking-card-main">
                      <div>
                        <span className={`status-pill status-${booking.status}`}>{statusLabel(booking.status)}</span>
                        <h3>{booking.customers?.name ?? "Kunde"}</h3>
                        <p>{booking.services?.name ?? "Service"} · {booking.services?.duration_minutes ?? "–"} Min.</p>
                      </div>
                      <div className="booking-date">
                        <strong>{dateFormatter.format(new Date(`${booking.appointment_time}`))}</strong>
                        <span>{new Intl.DateTimeFormat("de-DE", { timeZone: "Europe/Berlin", hour: "2-digit", minute: "2-digit" }).format(new Date(booking.appointment_time))} Uhr</span>
                      </div>
                    </div>
                    <div className="booking-card-footer">
                      <a href={`tel:${booking.customers?.phone ?? ""}`}>{booking.customers?.phone ?? ""}</a>
                      <div className="booking-actions">
                        {booking.status === "pending" && (
                          <>
                            <button className="button button-gold" disabled={busyId === booking.id} onClick={() => updateStatus(booking, "confirmed")}>Bestätigen</button>
                            <button className="button button-outline" disabled={busyId === booking.id} onClick={() => updateStatus(booking, "cancelled")}>Ablehnen</button>
                          </>
                        )}
                        {booking.status === "confirmed" && (
                          <button className="button button-outline" disabled={busyId === booking.id} onClick={() => updateStatus(booking, "completed")}>Als erledigt markieren</button>
                        )}
                      </div>
                    </div>
                  </article>
                ))}
              </div>
            )}
          </>
        ) : (
          <><p className="form-notice">{notice || "Kein Barbershop-Konto zugeordnet."}</p><p><a className="text-link" href="/barber/register">Barbershop registrieren →</a></p></>
        )}
      </section>
    </main>
  );
}

function statusLabel(status: Appointment["status"]) {
  const labels: Record<Appointment["status"], string> = {
    pending: "Offen",
    confirmed: "Bestätigt",
    cancelled: "Abgelehnt",
    completed: "Erledigt"
  };
  return labels[status];
}
