import type { Metadata } from "next";
import BarberLoginForm from "./login-form";

export const metadata: Metadata = {
  title: "Barber Login | Barber Booking Deutschland",
  robots: { index: false, follow: false }
};

export default function BarberLoginPage() {
  return (
    <main className="inner-page">
      <a className="back-link" href="/">← Zurück zur Startseite</a>
      <div className="inner-heading">
        <p className="eyebrow">BARBER-BEREICH</p>
        <h1>Willkommen <em>zurück.</em></h1>
        <p>Melde dich an, um die Terminanfragen deines Barbershops sicher zu verwalten.</p>
      </div>
      <BarberLoginForm />
    </main>
  );
}
