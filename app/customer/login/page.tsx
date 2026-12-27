import CustomerAuthForm from "./customer-auth-form";

export const metadata = {
  title: "Kundenkonto | Barber Booking Deutschland",
  description: "Melde dich an oder erstelle dein Kundenkonto für Terminanfragen."
};

export default function CustomerLoginPage() {
  return (
    <main className="inner-page">
      <a className="back-link" href="/book">← Zurück zur Terminanfrage</a>
      <div className="inner-heading">
        <p className="eyebrow">DEIN BARBER-KONTO</p>
        <h1>Willkommen <em>zurück.</em></h1>
        <p>Mit deinem Kundenkonto kannst du Terminanfragen sicher senden und deine Termine später einsehen.</p>
      </div>
      <CustomerAuthForm />
    </main>
  );
}
