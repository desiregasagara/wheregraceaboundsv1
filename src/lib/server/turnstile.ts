// Cloudflare Turnstile: checks a form was sent by a person, not a bot, without
// puzzles for most people. The page shows the widget (src/lib/turnstile-site-key.ts);
// the token it adds to the form is checked here with TURNSTILE_SECRET_KEY.
//
// Locally, .dev.vars uses Cloudflare's official test keys, which always pass.

const VERIFY_URL = "https://challenges.cloudflare.com/turnstile/v0/siteverify";

export async function verifyTurnstile(
  secret: string | undefined,
  token: string,
  ip: string | undefined,
): Promise<boolean> {
  if (!secret) {
    console.error("Turnstile check failed: TURNSTILE_SECRET_KEY isn't set.");
    return false;
  }
  if (!token) return false;
  const body = new FormData();
  body.set("secret", secret);
  body.set("response", token);
  if (ip) body.set("remoteip", ip);
  try {
    const res = await fetch(VERIFY_URL, { method: "POST", body });
    const data = (await res.json()) as { success?: boolean };
    return data.success === true;
  } catch (err) {
    console.error("Turnstile check failed", err);
    return false;
  }
}
