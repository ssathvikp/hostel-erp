/**
 * The push services of the browsers people use. The address of a phone comes
 * from its browser, so without this list anyone could make the server send
 * requests to an address of their choosing.
 */
const EXACT = ["fcm.googleapis.com", "updates.push.services.mozilla.com"];
const SUFFIXES = [".push.apple.com", ".notify.windows.com"];

export function isPushEndpoint(value: string): boolean {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return false;
  }
  return (
    url.protocol === "https:" &&
    url.port === "" &&
    url.username === "" &&
    url.password === "" &&
    (EXACT.includes(url.hostname) || SUFFIXES.some((suffix) => url.hostname.endsWith(suffix)))
  );
}
