import type { Metadata } from "next";
import { JetBrains_Mono, Plus_Jakarta_Sans } from "next/font/google";
import "./globals.css";

const plusJakartaSans = Plus_Jakarta_Sans({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700", "800"],
  variable: "--font-sans",
  display: "swap",
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ["latin"],
  variable: "--font-mono",
  display: "swap",
});

export const metadata: Metadata = {
  title: "FAULTLINE · Live Systems & Chaos Simulator (OpenUI 1.0)",
  description:
    "Design it. Break it. Patch it live. Describe any backend or paste a GitHub repo and OpenUI Lang 1.0 compiles a live 60fps architecture, latency, cost & chaos simulator.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className={`${plusJakartaSans.variable} ${jetbrainsMono.variable}`}>
      <body className="antialiased selection:bg-violet-500/25 selection:text-inherit">
        {children}
      </body>
    </html>
  );
}
