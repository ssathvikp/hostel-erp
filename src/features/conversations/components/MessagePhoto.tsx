"use client";

import { useState } from "react";

/**
 * A photo in a conversation. Its link is signed again each time the page
 * refreshes; the picture keeps the first one, or the browser would download
 * it again every time.
 */
export function MessagePhoto({ url, alt }: { url: string; alt: string }) {
  const [shown, setShown] = useState(url);
  return (
    <a href={url} target="_blank" rel="noreferrer" className="block">
      {/* A short-lived signed link, so the image optimiser cannot cache it. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={shown} alt={alt} onError={() => setShown(url)} className="max-h-64 rounded-md" />
    </a>
  );
}
