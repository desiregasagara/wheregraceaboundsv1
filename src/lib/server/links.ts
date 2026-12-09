// Signed links in guest emails: "cancel my place" and "bring a friend".
//
// A link carries an id and a signature made with the LINK_SECRET secret, so any
// email (the confirmation, the address 48 hours before, a waitlist promotion)
// can rebuild it at any time, and nobody can forge one for someone else's place.
// Cancel links also carry the place's link_version, which goes up when someone
// comes back after cancelling, so their old links stop working.

/** The secret, or a fixed one for local development; never missing in production. */
export function linkSecret(secret: string | undefined, dev: boolean): string {
  if (secret) return secret;
  if (dev) return "local-development-only";
  throw new Error("The LINK_SECRET secret isn't set.");
}

async function sign(secret: string, message: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const mac = await crypto.subtle.sign(
    "HMAC",
    key,
    new TextEncoder().encode(message),
  );
  // 128 bits is plenty for a link, and keeps it short.
  return [...new Uint8Array(mac).slice(0, 16)]
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

/** Compares two strings in constant time, so timing can't reveal a signature. */
function sameText(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

/** The token for a place's cancel link: "<rsvp id>-<version>-<signature>". */
export async function cancelToken(
  secret: string,
  rsvpId: number,
  linkVersion: number,
): Promise<string> {
  return `${rsvpId}-${linkVersion}-${await sign(secret, `cancel:${rsvpId}:${linkVersion}`)}`;
}

/** The place a cancel token names, if its signature is genuine. */
export async function readCancelToken(
  secret: string,
  token: string,
): Promise<{ rsvpId: number; linkVersion: number } | null> {
  const match = /^(\d{1,12})-(\d{1,6})-([0-9a-f]{32})$/.exec(token.trim());
  if (!match) return null;
  const [, id, version, signature] = match as unknown as [
    string,
    string,
    string,
    string,
  ];
  const expected = await sign(secret, `cancel:${id}:${version}`);
  if (!sameText(signature, expected)) return null;
  return { rsvpId: Number(id), linkVersion: Number(version) };
}

/** The token for a guest's "bring a friend" link to one gathering. */
export async function friendToken(
  secret: string,
  personId: number,
  gatheringId: string,
): Promise<string> {
  return `${personId}-${await sign(secret, `friend:${personId}:${gatheringId}`)}`;
}

/** Who sent a friend link, if it's genuine for this gathering. */
export async function readFriendToken(
  secret: string,
  token: string,
  gatheringId: string,
): Promise<number | null> {
  const match = /^(\d{1,12})-([0-9a-f]{32})$/.exec(token.trim());
  if (!match) return null;
  const expected = await sign(secret, `friend:${match[1]}:${gatheringId}`);
  return sameText(match[2]!, expected) ? Number(match[1]) : null;
}

/**
 * The "yes, send me updates" link in a guest's email, for one person: it
 * leads to a page whose button adds them to the mailing list (updates.astro).
 */
export async function updatesToken(
  secret: string,
  personId: number,
): Promise<string> {
  return `${personId}-${await sign(secret, `updates:${personId}`)}`;
}

export async function readUpdatesToken(
  secret: string,
  token: string,
): Promise<number | null> {
  const match = /^(\d{1,12})-([0-9a-f]{32})$/.exec(token.trim());
  if (!match) return null;
  const expected = await sign(secret, `updates:${match[1]}`);
  return sameText(match[2]!, expected) ? Number(match[1]) : null;
}

/** What a host can tap in their emails (src/pages/host.astro). */
export const HOST_ACTIONS = ["ok", "again", "rest"] as const;
export type HostAction = (typeof HOST_ACTIONS)[number];

/** A host's one-tap link for one gathering and one answer. */
export async function hostToken(
  secret: string,
  gatheringId: string,
  action: HostAction,
): Promise<string> {
  return `${action}~${gatheringId}~${await sign(secret, `host:${action}:${gatheringId}`)}`;
}

export async function readHostToken(
  secret: string,
  token: string,
): Promise<{ gatheringId: string; action: HostAction } | null> {
  const match = /^(ok|again|rest)~([a-z0-9-]{1,100})~([0-9a-f]{32})$/.exec(
    token.trim(),
  );
  if (!match) return null;
  const [, action, gatheringId] = match as unknown as [
    string,
    HostAction,
    string,
  ];
  const expected = await sign(secret, `host:${action}:${gatheringId}`);
  return sameText(match[3]!, expected) ? { gatheringId, action } : null;
}
