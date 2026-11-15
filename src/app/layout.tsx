import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "MeasureAI | Nesne ölçüm sistemi",
  description: "A4 referansı ile telefon kamerasından nesne ölçümü ve sınıflandırma.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="tr">
      <body>{children}</body>
    </html>
  );
}
