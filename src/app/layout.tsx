import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: { default: "Hostel ERP", template: "%s · Hostel ERP" },
  description: "Hostel and PG management: rooms, residents, occupancy and fees.",
  appleWebApp: { capable: true, title: "Hostel ERP" },
};

export const viewport: Viewport = {
  themeColor: "#ffffff",
  // Lets the tab bar reach the bottom edge; it pads itself with the safe area.
  viewportFit: "cover",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className={`${geistSans.variable} ${geistMono.variable} antialiased`}>{children}</body>
    </html>
  );
}
