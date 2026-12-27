import Link from "next/link";

const benefits = [
  {
    number: "01",
    title: "Barbershops entdecken",
    description: "Finde Barbershops in deiner Stadt und vergleiche Leistungen."
  },
  {
    number: "02",
    title: "Service auswählen",
    description: "Sieh dir Preise und Dauer an, bevor du dich entscheidest."
  },
  {
    number: "03",
    title: "Termin anfragen",
    description: "Wähle deinen Wunschtermin und sende deine Buchungsanfrage."
  }
];

export default function HomePage() {
  return (
    <main>
      <header className="site-header">
        <Link className="brand" href="/" aria-label="Barber Booking Startseite">
          <span className="brand-mark">B</span>
          <span>BARBER <strong>BOOKING</strong></span>
        </Link>
        <nav className="desktop-nav" aria-label="Hauptnavigation">
          <a href="#how-it-works">So funktioniert&apos;s</a>
          <a href="#for-barbers">Für Barbiere</a>
        </nav>
        <a className="header-cta" href="/book">Barber finden <span>↗</span></a>
      </header>

      <section className="hero">
        <div className="hero-content">
          <p className="eyebrow"><span /> DEIN NÄCHSTER TERMIN BEGINNT HIER</p>
          <h1>Guter Schnitt.<br /><em>Guter Auftritt.</em></h1>
          <p className="hero-copy">
            Entdecke Barbershops in Deutschland, vergleiche Services und frage
            deinen Wunschtermin online an.
          </p>
          <div className="hero-actions">
            <a className="button button-gold" href="/book">Barber entdecken <span>→</span></a>
            <a className="button button-outline" href="#how-it-works">So funktioniert&apos;s</a>
          </div>
          <div className="hero-note">
            <span className="note-star">✦</span>
            <span>Einfach. Direkt. Für deinen Style.</span>
          </div>
        </div>
        <div className="hero-art" aria-label="Barbershop Illustration">
          <div className="art-ring art-ring-one" />
          <div className="art-ring art-ring-two" />
          <div className="art-card">
            <span className="art-label">THE BARBER STANDARD</span>
            <div className="pole"><i /><i /><i /><i /><i /></div>
            <span className="art-caption">STYLE STARTS HERE</span>
          </div>
          <span className="art-spark spark-one">✦</span>
          <span className="art-spark spark-two">✧</span>
        </div>
      </section>

      <section className="trust-strip" aria-label="Plattformvorteile">
        <div><strong>DE</strong><span>Für Barbershops in Deutschland</span></div>
        <div><strong>24/7</strong><span>Online Termine anfragen</span></div>
        <div><strong>01</strong><span>Ein Ort für deinen nächsten Schnitt</span></div>
      </section>

      <section className="section how-section" id="how-it-works">
        <div className="section-heading">
          <p className="eyebrow">IN DREI SCHRITTEN</p>
          <h2>Dein Termin. <em>Dein Style.</em></h2>
        </div>
        <div className="steps-grid">
          {benefits.map((item) => (
            <article className="step-card" key={item.number}>
              <span className="step-number">{item.number}</span>
              <h3>{item.title}</h3>
              <p>{item.description}</p>
            </article>
          ))}
        </div>
      </section>

      <section className="find-section" id="find-barber">
        <div>
          <p className="eyebrow">JETZT TERMIN ANFRAGEN</p>
          <h2>Finde deinen Barbershop<br /><em>und frage deinen Termin an.</em></h2>
          <p>Wähle einen Barbershop, vergleiche Services und sende deine Terminanfrage online. Der Shop bestätigt deinen Termin anschließend.</p>
        </div>
        <a className="button button-gold" href="/book">Barber finden <span>→</span></a>
      </section>

      <section className="section barber-section" id="for-barbers">
        <p className="eyebrow">FÜR BARBIERE & BARBERSHOPS</p>
        <h2>Mehr Überblick.<br /><em>Weniger Aufwand.</em></h2>
        <p>Verwalte deine Services und Preise und behalte Terminanfragen an einem Ort im Blick.</p>
        <a className="text-link" href="/barber/register">Barbershop registrieren <span>↗</span></a><br /><a className="text-link" href="/barber/login">Zum Barber Login <span>↗</span></a>
        <span className="text-link" aria-hidden="true"> · </span>
        <a className="text-link" href="mailto:kontakt@barber-booking.de">Interesse? Schreib uns <span>↗</span></a>
      </section>

      <footer className="site-footer">
        <Link className="brand" href="/"><span className="brand-mark">B</span><span>BARBER <strong>BOOKING</strong></span></Link>
        <span>© {new Date().getFullYear()} Barber Booking Deutschland</span>
        <span><a href="/legal/impressum">Impressum</a> · <a href="/legal/datenschutz">Datenschutz</a></span>
      </footer>
    </main>
  );
}