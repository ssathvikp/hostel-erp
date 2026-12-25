import type { MetadataRoute } from "next";

/** Lets a phone keep the app on its home screen, opening without browser bars. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Hostel ERP",
    short_name: "Hostel ERP",
    description: "Rooms, residents, fees and complaints for hostels and PGs.",
    id: "/dashboard",
    start_url: "/dashboard",
    display: "standalone",
    background_color: "#f8fafc",
    theme_color: "#ffffff",
    icons: [
      { src: "/icon/192", sizes: "192x192", type: "image/png" },
      { src: "/icon/512", sizes: "512x512", type: "image/png" },
      { src: "/icon/512", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
    shortcuts: [
      { name: "Fees", url: "/fees" },
      { name: "Register resident", url: "/residents/new" },
      { name: "Report a complaint", url: "/complaints/new" },
    ],
  };
}
