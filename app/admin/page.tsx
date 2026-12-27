"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";

type Barber = {
  id: string;
  name: string;
  shop_name: string;
  city: string;
  is_active: boolean;
  owner_user_id: string | null;
};
type Appointment = {
  id: string;
  appointment_time: string;
  status: "pending" | "confirmed" | "cancelled" | "completed";
  customers: { name: string; phone: string | null } | null;
  barbers: { name: string; shop_name: string } | null;
  services: { name: string } | null;
};

const dateFormatter = new Intl.DateTimeFormat("de-DE", {
  timeZone: "Europe/Berlin",
  day: "2-digit",
  month: "2-digit",
  year: "numeric"
});

export default function AdminDashboardPage() {
  const supabase = useMemo(() => getSupabaseBrowserClient(), []);
  const router = useRouter();
  const [barbers, setBarbers] = useState<Barber[]>([]);
  const [bookings, setAppointments] = useState<Appointment[]>([]);
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState("");

  useEffect(() => {
    let active = true;
    async function load() {
      if (!supabase) {
        setNotice("Die Verbindung zur Datenbank ist nicht eingerichtet.");
        setLoading(false);
        return;
      }
      const { data: authData, error: authError } = await supabase.auth.getUser();
      if (!active) return;
      if (authError || !authData.user) {
        router.replace("/admin/login");
        return;
      }

      const { data: isAdmin, error: roleError } = await supabase.rpc("is_platform_admin");
      if (!active) return;
      if (roleError || isAdmin !== true) {
        setNotice("Zugriff verweigert. Dieses Konto ist kein Plattformadministrator.");
        setLoading(false);
        return;
      }

      const [barberResult, bookingResult] = await Promise.all([
        supabase.from("barbers")
          .select("id,name,shop_name,city,is_active,owner_user_id")
          .order("created_at", { ascending: false }),
        supabase.from("appointments")
          .select("id,appointment_time,status,customers(name,phone),barbers(name,shop_name),services(name)")
          .order("appointment_time", { ascending: false })
          .limit(12)
      ]);
      if (!active) return;
      if (barberResult.error || bookingResult.error) {
        setNotice("Die Verwaltungsdaten konnten nicht vollständig geladen werden. Bitte aktualisiere die Seite.");
      } else {
        setBarbers((barberResult.data ?? []) as Barber[]);
        setAppointments((bookingResult.data ?? []) as unknown as Appointment[]);
      }
      setLoading(false);
    }
    void load();
    return () => { active = false; };
  }, [supabase, router]);

  async function signOut() {
    if (!supabase) return;
    await supabase.auth.signOut({ scope: "local" });
    router.replace("/admin/login");
    router.refresh();
  }

  const pendingCount = bookings.filter(item => item.status === "pending").length;

  return (
    <main className="dashboard-page">
      <header className="dashboard-header">
        <a className="brand" href="/"><span className="brand-mark">B</span><span>BARBER <strong>BOOKING</strong></span></a>
        <button className="button button-outline dashboard-signout" onClick={signOut}>Abmelden</button>
      </header>
      <section className="dashboard-content">
        <a className="back-link" href="/">← Zur Startseite</a>
        <div className="dashboard-title">
          <p className="eyebrow">PLATFORM CONTROL CENTER</p>
          <h1>Admin <em>Dashboard.</em></h1>
          <p>Gesamtübersicht der Plattform und ihrer Barbershops.</p>
        </div>

        {notice && <p className="form-notice error" role="alert">{notice}</p>}
        {loading ? <p className="dashboard-empty">Verwaltungsbereich wird geladen ...</p> : !notice ? (
          <>
            <div className="dashboard-stats">
              <article><span>Registrierte Barbershops</span><strong>{barbers.length}</strong></article>
              <article><span>Aktive Barbershops</span><strong>{barbers.filter(item => item.is_active).length}</strong></article>
              <article><span>Offene Anfragen (letzte 12)</span><strong>{pendingCount}</strong></article>
            </div>

            <div className="dashboard-list-heading">
              <div><p className="eyebrow">PARTNERÜBERSICHT</p><h2>Barbershops</h2></div>
            </div>
            {barbers.length === 0 ? (
              <p className="dashboard-empty">Noch keine Barbershops registriert. Neue Partner erscheinen hier nach ihrer Freischaltung.</p>
            ) : (
              <div className="admin-grid">
                {barbers.map(barber => (
                  <article className="admin-card" key={barber.id}>
                    <div className="admin-card-top">
                      <h3>{barber.shop_name}</h3>
                      <span className={barber.is_active ? "admin-state active" : "admin-state"}>{barber.is_active ? "Aktiv" : "Inaktiv"}</span>
                    </div>
                    <p>{barber.name} · {barber.city}</p>
                    <small>{barber.owner_user_id ? "Eigentümerkonto verknüpft" : "Noch kein Eigentümerkonto"}</small>
                  </article>
                ))}
              </div>
            )}

            <div className="dashboard-list-heading admin-bookings-heading">
              <div><p className="eyebrow">PLATTFORMWEITE ÜBERSICHT</p><h2>Neueste Buchungen</h2></div>
            </div>
            {bookings.length === 0 ? (
              <p className="dashboard-empty">Noch keine Buchungen vorhanden.</p>
            ) : (
              <div className="booking-list">
                {bookings.map(booking => (
                  <article className="booking-card" key={booking.id}>
                    <div className="booking-card-main">
                      <div>
                        <span className={`status-pill status-${booking.status}`}>{statusLabel(booking.status)}</span>
                        <h3>{booking.customers?.name ?? "Kunde"}</h3>
                        <p>{booking.barbers?.shop_name ?? "Barbershop"} · {booking.services?.name ?? "Service"}</p>
                      </div>
                      <div className="booking-date">
                        <strong>{dateFormatter.format(new Date(`${booking.appointment_time}`))}</strong>
                        <span>{new Intl.DateTimeFormat("de-DE", { timeZone: "Europe/Berlin", hour: "2-digit", minute: "2-digit" }).format(new Date(booking.appointment_time))} Uhr</span>
                      </div>
                    </div>
                    <div className="booking-card-footer"><a href={`tel:${booking.customers?.phone ?? ""}`}>{booking.customers?.phone ?? ""}</a></div>
                  </article>
                ))}
              </div>
            )}
          </>
        ) : null}
      </section>
    </main>
  );
}

function statusLabel(status: Appointment["status"]) {
  const labels: Record<Appointment["status"], string> = {
    pending: "Offen",
    confirmed: "Bestätigt",
    cancelled: "Storniert",
    completed: "Erledigt"
  };
  return labels[status];
}
