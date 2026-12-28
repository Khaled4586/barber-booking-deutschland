import type { Metadata } from "next";
import AdminLoginForm from "./login-form";

export const metadata: Metadata = {
  title: "Admin Login | Barber Booking Deutschland",
  robots: { index: false, follow: false }
};

export default function AdminLoginPage() {
  return (
    <main className="inner-page">
      <a className="back-link" href="/">← Zurück zur Startseite</a>
      <div className="inner-heading">
        <p className="eyebrow">PLATTFORMVERWALTUNG</p>
        <h1>Admin <em>Login.</em></h1>
        <p>Geschützter Zugang für die Verwaltung von Barber Booking Deutschland.</p>
      </div>
      <AdminLoginForm />
    </main>
  );
}
