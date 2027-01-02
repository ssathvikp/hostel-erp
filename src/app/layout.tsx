import type { Metadata, Viewport } from "next";
import {
  Anek_Bangla,
  Anek_Devanagari,
  Anek_Kannada,
  Anek_Latin,
  Anek_Malayalam,
  Anek_Odia,
  Anek_Tamil,
  Anek_Telugu,
} from "next/font/google";
import "./globals.css";

// next/font needs every option written out as a literal.
const latin = Anek_Latin({
  variable: "--font-latin",
  subsets: ["latin", "latin-ext"],
  axes: ["wdth"],
});
const devanagari = Anek_Devanagari({
  variable: "--font-devanagari",
  subsets: ["devanagari"],
  preload: false,
});
const telugu = Anek_Telugu({ variable: "--font-telugu", subsets: ["telugu"], preload: false });
const tamil = Anek_Tamil({ variable: "--font-tamil", subsets: ["tamil"], preload: false });
const kannada = Anek_Kannada({ variable: "--font-kannada", subsets: ["kannada"], preload: false });
const malayalam = Anek_Malayalam({
  variable: "--font-malayalam",
  subsets: ["malayalam"],
  preload: false,
});
const bangla = Anek_Bangla({ variable: "--font-bangla", subsets: ["bengali"], preload: false });
const odia = Anek_Odia({ variable: "--font-odia", subsets: ["oriya"], preload: false });

const fonts = [latin, devanagari, telugu, tamil, kannada, malayalam, bangla, odia]
  .map((font) => font.variable)
  .join(" ");

export const metadata: Metadata = {
  title: { default: "Hostel ERP", template: "%s · Hostel ERP" },
  description: "Hostel and PG management: rooms, residents, occupancy and fees.",
  manifest: "/manifest.webmanifest",
  appleWebApp: { capable: true, title: "Hostel ERP" },
};

export const viewport: Viewport = {
  themeColor: "#242424",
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
      <body className={`${fonts} antialiased`}>{children}</body>
    </html>
  );
}
