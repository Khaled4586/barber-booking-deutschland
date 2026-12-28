import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Barber Booking Deutschland | Finde deinen Barber",
  description:
    "Finde Barbershops in deiner Nähe und buche deinen nächsten Termin einfach online.",
  applicationName: "Barber Booking Deutschland",
  manifest: "/manifest.webmanifest"
};

export const viewport: Viewport = {
  themeColor: "#090909",
  width: "device-width",
  initialScale: 1
};

export default function RootLayout({
  children
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="de">
      <body>{children}</body>
    </html>
  );
}