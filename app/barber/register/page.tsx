import type { Metadata } from "next";
import BarberRegisterForm from "./register-form";

export const metadata: Metadata = {
  title: "Barbershop registrieren | Barber Booking Deutschland",
  robots: { index: false, follow: false }
};

export default function BarberRegisterPage() {
  return (
    <main className="inner-page">
      <a className="back-link" href="/">← Zurück zur Startseite</a>
      <div className="inner-heading">
        <p className="eyebrow">FÜR BARBIERE & BARBERSHOPS</p>
        <h1>Dein Shop.<br /><em>Dein nächster Schritt.</em></h1>
        <p>Erstelle ein Inhaberkonto und reiche deinen Barbershop zur Prüfung ein. Dein Shop wird erst nach Freigabe veröffentlicht.</p>
      </div>
      <BarberRegisterForm />
    </main>
  );
}
