import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "YeziMimo — Draf notulen rapat",
  description:
    "Ubah rekaman rapat menjadi transkrip dan draf notulen yang bisa ditinjau dan diedit.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="id">
      <body>{children}</body>
    </html>
  );
}
