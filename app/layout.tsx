import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Dois Ingressos — nosso cinema particular",
  description: "174 filmes e um histórico de sessões compartilhado pelo casal.",
  icons: {
    icon: "/favicon.svg",
    shortcut: "/favicon.svg",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="pt-BR">
      <body className="antialiased">{children}</body>
    </html>
  );
}
