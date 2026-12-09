// Adding someone to the mailing list in Kit from the server, once they've
// confirmed through the link in our own email (src/pages/updates.astro), so
// Kit doesn't send a second, confirm-your-email message of its own. Needs the
// Worker secret KIT_API_KEY (Kit → Settings → Developer → API keys, v4);
// KIT_TAG_ID, if set, tags them so they can be found as website sign-ups.

const API = "https://api.kit.com/v4";

export type KitSettings = { apiKey: string; tagId?: string | undefined };

export const kitSettings = (env: {
  KIT_API_KEY?: string;
  KIT_TAG_ID?: string;
}): KitSettings | null =>
  env.KIT_API_KEY ? { apiKey: env.KIT_API_KEY, tagId: env.KIT_TAG_ID } : null;

/** Adds (or updates) a confirmed subscriber. Throws if Kit refuses. */
export async function subscribe(
  kit: KitSettings,
  person: { email: string; firstName: string; city: string | null },
  fetcher: typeof fetch = fetch,
): Promise<void> {
  const post = async (path: string, body: unknown) => {
    const res = await fetcher(`${API}${path}`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Kit-Api-Key": kit.apiKey,
      },
      body: JSON.stringify(body),
    });
    if (!res.ok) throw new Error(`Kit refused (status ${res.status})`);
  };
  // "active": they've confirmed through our email already.
  await post("/subscribers", {
    email_address: person.email,
    first_name: person.firstName,
    state: "active",
    ...(person.city && { fields: { city: person.city } }),
  });
  if (kit.tagId)
    await post(`/tags/${kit.tagId}/subscribers`, {
      email_address: person.email,
    });
}
