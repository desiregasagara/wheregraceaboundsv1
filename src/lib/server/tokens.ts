// Random secrets for links (sign-in, cancelling a place) and their
// fingerprints. Only the fingerprint is ever stored, so a copy of the database
// can't be used to sign in or cancel someone's place.

/** 32 random bytes as URL-safe text. */
export function randomToken(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return btoa(String.fromCharCode(...bytes))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
}

/** The SHA-256 fingerprint of a secret, as hex: what the database stores. */
export async function fingerprint(token: string): Promise<string> {
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(token),
  );
  return [...new Uint8Array(digest)]
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}
