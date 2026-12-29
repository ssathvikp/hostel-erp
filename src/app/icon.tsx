import { ImageResponse } from "next/og";

const SIZES = [192, 512];

export function generateImageMetadata() {
  return SIZES.map((size) => ({
    id: String(size),
    size: { width: size, height: size },
    contentType: "image/png",
  }));
}

/** The home-screen icon. The letter stays inside the area a round mask keeps. */
export default function Icon({ id }: { id: string }) {
  const size = Number(id);
  return new ImageResponse(
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        background: "#0c4534",
        color: "white",
        fontSize: size * 0.5,
        fontWeight: 700,
      }}
    >
      H
    </div>,
    { width: size, height: size },
  );
}
