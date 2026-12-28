import BookingForm from "./booking-form";

export const metadata = {
  title: "Termin anfragen | Barber Booking Deutschland",
  description: "Sende eine unverbindliche Terminanfrage an deinen Barbershop."
};

export default function BookPage() {
  return (
    <main className="inner-page">
      <a className="back-link" href="/">← Zurück zur Startseite</a>
      <div className="inner-heading">
        <p className="eyebrow">DEIN NÄCHSTER SCHNITT</p>
        <h1>Termin <em>anfragen.</em></h1>
        <p>Wähle Barber, Service und Wunschzeit. Deine Anfrage wird zunächst als offen übermittelt. Der Shop bestätigt den Termin anschließend.</p>
      </div>
      <BookingForm />
    </main>
  );
}